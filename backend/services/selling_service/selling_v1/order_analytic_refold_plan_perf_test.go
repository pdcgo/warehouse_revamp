//go:build perfaudit

// Performance audit for #580 — the order metrics' day re-fold PLANS ITS DAY READS FRESH ON EVERY CALL
// (`plan_cache_mode = force_custom_plan` and `jit = off` around the day's moves and the day's shop fixes, as
// OrderGoodsCostTotal pins its goods read). What that costs a call: each read's PLANNING TIME under the generic plan the
// plan cache settles on after five calls (the read before #580) and under the custom plan it now builds every call,
// with each plan's execution beside it (JIT compile included) — the custom plan with the JIT as configured, too, which
// is why the pin turns it off — on the shop-fix probe's day (order_shop_fix_perf_test.go: 20 000 orders placed and
// returned on one day, 2 000 shop fixes), EXPLAIN (ANALYZE) EXECUTE of the statement exactly as the re-fold sends it.
//
//	go test -tags perfaudit -run TestPerf_OrderDayRefold_DayReadPlanning -v ./backend/services/selling_service/selling_v1/
package selling_v1_test

import (
	"context"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// The two day reads, told apart by a line of their own text.
var refoldDayReads = []struct {
	name   string
	marker string
}{
	{"the day's moves (dayMoves)", "AS event_id, 'created' AS metric"},
	{"the day's shop fixes (dayShopFixes)", "'order-shop-changed:' || c.id AS event_id"},
}

var (
	explainPlanning  = regexp.MustCompile(`Planning Time: ([0-9.]+) ms`)
	explainExecution = regexp.MustCompile(`Execution Time: ([0-9.]+) ms`)
)

func TestPerf_OrderDayRefold_DayReadPlanning(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	from := insertShop(t, db, 2, "Perf Wrong", "PF-W", "shopee")
	to := insertShop(t, db, 2, "Perf Right", "PF-R", "shopee")
	template := placeOrder(t, svc, 2, from)
	day := time.Date(2026, 10, 20, 1, 0, 0, 0, time.FixedZone("WIB", 7*60*60))

	seedShopFixDay(t, db, template, from, to, day)

	// The two reads exactly as the re-fold sends them — their $n text and their values — off one dry run.
	sent := map[string]goodsStatement{}

	err := db.Callback().Row().After("gorm:row").Register("perf580_capture", func(tx *gorm.DB) {
		for _, read := range refoldDayReads {
			if strings.Contains(tx.Statement.SQL.String(), read.marker) {
				sent[read.name] = goodsStatement{sql: tx.Statement.SQL.String(), vars: append([]any(nil), tx.Statement.Vars...)}
			}
		}
	})
	if err != nil {
		t.Fatal(err)
	}

	_, err = selling_v1.NewAnalytic(db, fakeTeamTypes{}).
		DayRefold(context.Background(), selling_v1.OrderDayRefoldInput{TeamID: 2, Day: "2026-10-20", DryRun: true})

	_ = db.Callback().Row().Remove("perf580_capture")

	if err != nil {
		t.Fatalf("DayRefold: %v", err)
	}

	exec := func(sql string) {
		t.Helper()

		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%.60s: %v", sql, err)
		}
	}

	// times reads one EXPLAIN's planning and execution, in ms, and keeps the plan.
	var lastPlan string

	times := func(sql string) (float64, float64) {
		t.Helper()

		var lines []string

		err := db.Raw(sql).Scan(&lines).Error
		if err != nil {
			t.Fatalf("explain: %v", err)
		}

		plan := strings.Join(lines, "\n")
		lastPlan = plan

		planning := explainPlanning.FindStringSubmatch(plan)
		execution := explainExecution.FindStringSubmatch(plan)
		if planning == nil || execution == nil {
			t.Fatalf("no planning or execution time in:\n%s", plan)
		}

		p, _ := strconv.ParseFloat(planning[1], 64)
		e, _ := strconv.ParseFloat(execution[1], 64)

		return p, e
	}

	for _, read := range refoldDayReads {
		s, ok := sent[read.name]
		if !ok {
			t.Fatalf("%s was not captured", read.name)
		}

		stmt := "EXPLAIN (ANALYZE) EXECUTE perf580(" + strings.Join(literals(s), ", ") + ")"

		modes := []struct {
			label    string
			settings []string
		}{
			{"before — the generic plan `auto` reuses after five calls", []string{`plan_cache_mode = force_generic_plan`}},
			{"a custom plan every call, JIT as configured", []string{`plan_cache_mode = force_custom_plan`}},
			{"as built — a custom plan every call, JIT off", []string{`plan_cache_mode = force_custom_plan`, `jit = off`}},
		}

		// Three rounds, the arms in turn and the middle round backwards, so drift on this shared host falls on each.
		planning := map[string][]float64{}
		execution := map[string][]float64{}
		plans := map[string]string{}

		for round := range 3 {
			order := slices.Clone(modes)
			if round == 1 {
				slices.Reverse(order)
			}

			for _, mode := range order {
				// A fresh prepared statement an arm, in a savepoint the SET LOCALs end with. Its first call builds
				// the plan (the generic one included), so it is left out of the medians.
				exec(`SAVEPOINT perf580`)
				exec(`PREPARE perf580 AS ` + s.sql)

				for _, setting := range mode.settings {
					exec(`SET LOCAL ` + setting)
				}

				for call := range 6 {
					p, e := times(stmt)
					if call == 0 {
						continue
					}

					planning[mode.label] = append(planning[mode.label], p)
					execution[mode.label] = append(execution[mode.label], e)
				}

				plans[mode.label] = lastPlan

				exec(`ROLLBACK TO SAVEPOINT perf580`)
				exec(`DEALLOCATE perf580`)
			}
		}

		for _, mode := range modes {
			t.Logf("%s · %s: planning median %.3f ms a call (%v) · execution median %.1f ms (%v)\n%s",
				read.name, mode.label, medianMs(planning[mode.label]), planning[mode.label],
				medianMs(execution[mode.label]), execution[mode.label], plans[mode.label])
		}
	}
}

func medianMs(xs []float64) float64 {
	sorted := slices.Clone(xs)
	slices.Sort(sorted)

	return sorted[len(sorted)/2]
}
