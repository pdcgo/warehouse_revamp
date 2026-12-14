//go:build perfaudit

// Performance audit (the audit-rpc-performance skill) for OrderGoodsCostTotal — the financial report's HPP read straight
// off `orders` and `order_timeline_logs` through the order metrics' move rule (teamMovesSQL), over a busy seller's year.
//
//	go test -tags perfaudit -run TestPerf_OrderGoodsCostTotal -v ./backend/services/selling_service/selling_v1/
package selling_v1_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// perfGoodsYear is a busy seller's orders in a year, sized from the order metrics' busiest fixture
// (order_analytic_perf_test.go, perfReportRows): seller 2 holds 11 of its 55 keys a day, each 1 + (d+k)%9 orders
// created — Σ over 365 days.
func perfGoodsYear() int {
	n := 0

	for d := range 365 {
		for k := 0; k < 55; k += 5 {
			n += 1 + (d+k)%9
		}
	}

	return n
}

// seedGoodsOrders copies team 2's placed order `template` into a year of orders for each of the five sellers of the
// metric fixture (teams 2–6, 2026) and a second, earlier year for seller 2 (2025) — the history a window leaves out —
// each with its timeline: 8 in 10 run placed → processed → packed → shipping → shipped → completed, 1 in 10 is
// cancelled an hour after it is placed, 1 in 10 is shipped, returned and arrives back six days after (the class is
// read off each seller's own sequence number, so every seller gets the same spread). Goods vary per order; 1 in 4 has
// no fee. It answers how many orders and timeline rows the tables hold.
func seedGoodsOrders(t *testing.T, db *gorm.DB, template uint64, perYear int) (int64, int64) {
	t.Helper()

	var cols []string

	err := db.Raw(`SELECT column_name FROM information_schema.columns
WHERE table_schema = current_schema() AND table_name = 'orders'
  AND column_name NOT IN ('id', 'idempotency_key', 'created_at', 'team_id', 'goods_cost', 'warehouse_fee', 'total_cost')
ORDER BY ordinal_position`).Scan(&cols).Error
	if err != nil {
		t.Fatalf("orders' columns: %v", err)
	}

	list := strings.Join(cols, ", ")
	insert := `INSERT INTO orders (` + list + `, team_id, goods_cost, warehouse_fee, total_cost, idempotency_key, created_at)
SELECT ` + list + `, s.team, s.goods, s.fee, s.goods + COALESCE(s.fee, 0), 'perf450-' || s.year || '-' || s.team || '-' || s.g,
       CAST(? AS timestamptz) + (s.g - 1) * (interval '365 days' / ?)
FROM orders o, (
    SELECT team, g, CAST(? AS int) AS year, 10000 + (g % 50) * 1000.0 AS goods,
           CASE WHEN g % 4 = 0 THEN NULL ELSE (10000 + (g % 50) * 1000.0) * 0.025 END AS fee
    FROM generate_series(CAST(? AS bigint), CAST(? AS bigint)) team, generate_series(1, ?) g
) s
WHERE o.id = ?`

	year2026 := time.Date(2026, 1, 1, 0, 0, 0, 0, wibZone)
	year2025 := time.Date(2025, 1, 1, 0, 0, 0, 0, wibZone)

	for _, step := range []struct {
		name string
		sql  string
		args []any
	}{
		{"2026, five sellers", insert, []any{year2026, perYear, 2026, 2, 6, perYear, template}},
		{"2025, seller 2", insert, []any{year2025, perYear, 2025, 2, 2, perYear, template}},
		{"timeline", `INSERT INTO order_timeline_logs (order_id, status, note, "from", actor_id, created_at)
SELECT o.id, m.status, '', 'selling', 7, o.created_at + m.after
FROM orders o
JOIN (VALUES
    (0, 'pending', interval '0'), (0, 'processed', interval '1 hour'), (0, 'packed', interval '2 hours'),
    (0, 'shipping', interval '3 hours'), (0, 'shipped', interval '1 day'), (0, 'completed', interval '4 days'),
    (1, 'pending', interval '0'), (1, 'cancel', interval '1 hour'),
    (2, 'pending', interval '0'), (2, 'processed', interval '1 hour'), (2, 'packed', interval '2 hours'),
    (2, 'shipping', interval '3 hours'), (2, 'shipped', interval '1 day'), (2, 'return', interval '3 days'),
    (2, 'return_completed', interval '6 days')
) m(class, status, after) ON m.class = CASE CAST(split_part(o.idempotency_key, '-', 4) AS int) % 10 WHEN 0 THEN 1 WHEN 1 THEN 2 ELSE 0 END
WHERE o.idempotency_key LIKE 'perf450-%'`, nil},
		{"analyze", `ANALYZE orders, order_timeline_logs`, nil},
	} {
		err = db.Exec(step.sql, step.args...).Error
		if err != nil {
			t.Fatalf("seed %s: %v", step.name, err)
		}
	}

	var orders, logs int64

	err = db.Raw(`SELECT count(*) FROM orders`).Scan(&orders).Error
	if err != nil {
		t.Fatal(err)
	}

	err = db.Raw(`SELECT count(*) FROM order_timeline_logs`).Scan(&logs).Error
	if err != nil {
		t.Fatal(err)
	}

	return orders, logs
}

// goodsWindow is one window the probe reads seller 2's goods over.
type goodsWindow struct{ name, from, to string }

var goodsWindows = []goodsWindow{
	{"a year", "2026-01-01", "2026-12-31"},
	{"a month", "2026-10-01", "2026-10-31"},
	{"the long window (BooksStart → a year's end)", "2020-01-01", "2026-12-31"},
}

// goodsStatement is the goods statement exactly as the read sends it — its $n text and its values, captured off the
// driver call — with what it answers.
type goodsStatement struct {
	sql   string
	vars  []any
	goods [3]float64
}

// TestPerf_OrderGoodsCostTotal times the read BEFORE and AFTER its plan was pinned (#450 B2c), in one process on one
// seed, each window on the plan production would run:
//
//   - BEFORE — the statement as the read sent it before: the same text through the same prepared statement, under the
//     plan cache's `auto` mode. Six calls in, Postgres reuses a GENERIC plan; every timed call here is past them.
//   - AS BUILT — the read itself: `SET LOCAL plan_cache_mode = force_custom_plan` and `jit = off` in its own transaction.
//   - the pin alone (JIT as configured) — the same statement under force_custom_plan only, so the JIT is weighed apart.
//
// Ordered before → as built → variants → before again (drift on this shared host can be as large as a gain). Each pinned
// pass runs inside a savepoint it rolls back: a SET LOCAL lasts to the end of the OUTER transaction, and the test's
// whole run is one transaction.
func TestPerf_OrderGoodsCostTotal(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	svc := newServiceWithFees(t, db, knownCosts(), &fakeFees{percent: 2.5})
	template := pricedOrder(t, svc, insertShop(t, db, 2, "Perf", "PF", "shopee"))

	perYear := perfGoodsYear()
	orders, logs := seedGoodsOrders(t, db, template, perYear)
	t.Logf("seed: %d orders a seller-year (the metric fixture's seller 2) — orders=%d (seller 2: %d over 2025–2026), "+
		"order_timeline_logs=%d", perYear, orders, 2*perYear, logs)

	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{})
	ctx := context.Background()

	exec := func(sql string) {
		t.Helper()

		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	read := func(w goodsWindow) ([3]float64, error) {
		res, err := analytic.OrderGoodsCostTotal(ctx, connect.NewRequest(&sellingv1.OrderGoodsCostTotalRequest{
			TeamId: 2, From: w.from, To: w.to,
		}))
		if err != nil {
			return [3]float64{}, err
		}

		return [3]float64{res.Msg.GetCreatedGoodsCost(), res.Msg.GetCancelGoodsCost(), res.Msg.GetReturnArrivedGoodsCost()}, nil
	}

	// The read's statements, captured once (inside a savepoint: the read's SET LOCAL must not outlive it).
	exec(`SAVEPOINT capture`)
	sent := captureGoodsStatements(t, db, read)
	exec(`ROLLBACK TO SAVEPOINT capture`)

	// sendRaw sends a window's statement as the read sent it before the pin: the same text on the test's connection —
	// the driver's same prepared statement, so the same plan cache.
	sendRaw := func(w goodsWindow) ([3]float64, error) {
		s := sent[w.name]

		var got [3]float64

		err := db.Statement.ConnPool.QueryRowContext(ctx, s.sql, s.vars...).Scan(&got[0], &got[1], &got[2])

		return got, err
	}

	plans := func() string {
		var counts struct {
			GenericPlans int64
			CustomPlans  int64
		}

		err := db.Raw(`SELECT COALESCE(SUM(generic_plans), 0) AS generic_plans, COALESCE(SUM(custom_plans), 0) AS custom_plans
FROM pg_prepared_statements WHERE statement = ?`, sent[goodsWindows[0].name].sql).Scan(&counts).Error
		if err != nil {
			t.Fatalf("pg_prepared_statements: %v", err)
		}

		return fmt.Sprintf("the statement's plans so far: %d generic, %d custom", counts.GenericPlans, counts.CustomPlans)
	}

	// pass warms the statement's plan cache past its five custom plans, then times five calls a window — the median,
	// the answer (it must be the captured one: every pass reads the same goods) and, for the read, its statements.
	pass := func(label string, call func(goodsWindow) ([3]float64, error), throughTheRead bool) {
		for range 6 {
			_, err := call(goodsWindows[0])
			if err != nil {
				t.Fatalf("[%s] warm-up: %v", label, err)
			}
		}

		for _, w := range goodsWindows {
			walls := make([]time.Duration, 0, 5)

			for range 5 {
				probe.Reset()

				var got [3]float64

				var err error

				wall, _ := probe.Measure(func() { got, err = call(w) })
				if err != nil {
					t.Fatalf("[%s] %s: %v", label, w.name, err)
				}

				if got != sent[w.name].goods {
					t.Fatalf("[%s] %s: %v, want %v — not the read's answer", label, w.name, got, sent[w.name].goods)
				}

				walls = append(walls, wall)
			}

			t.Logf("[%s] %s: MEDIAN wall %v (runs %v)", label, w.name, san_perf.Median(walls), walls)

			if throughTheRead {
				// HEAVY by wall time (audits/services/selling_service/performances/OrderGoodsCostTotal.md) — logged,
				// not asserted. The statements are: ONE goods read, whatever the window, beside the pin's two SET LOCALs
				// and its transaction (here a savepoint and its release).
				reads := 0

				for _, q := range probe.Queries() {
					if strings.Contains(q.SQL, "goods_cost") {
						reads++
					}
				}

				if reads != 1 || probe.Count() > 5 {
					t.Errorf("%s: %d statements, %d of them the goods read — want one read beside the pin", w.name,
						probe.Count(), reads)
				}
			}
		}

		t.Logf("[%s] %s", label, plans())
	}

	pinned := func(label string, settings []string, call func(goodsWindow) ([3]float64, error), throughTheRead bool) {
		exec(`SAVEPOINT pinned`)

		for _, setting := range settings {
			exec(setting)
		}

		pass(label, call, throughTheRead)
		exec(`ROLLBACK TO SAVEPOINT pinned`)
	}

	pass("before — no pin, plan cache auto", sendRaw, false)
	pinned("AS BUILT — the read (the pin + jit off)", nil, read, true)
	pinned("the pin alone, jit as configured", []string{`SET LOCAL plan_cache_mode = force_custom_plan`}, sendRaw, false)
	pass("before, again", sendRaw, false)

	for _, w := range []goodsWindow{goodsWindows[0], goodsWindows[2]} {
		explainGeneric(t, db, w.name, sent[w.name])
	}

	// The pinned plan — the custom one, the interpolated text — with JIT as configured and off.
	exec(`SAVEPOINT custom`)
	san_perf.Explain(t, db, interpolate(sent[goodsWindows[0].name]))
	exec(`SET LOCAL jit = off`)
	san_perf.Explain(t, db, interpolate(sent[goodsWindows[0].name]))
	exec(`ROLLBACK TO SAVEPOINT custom`)
}

// captureGoodsStatements runs the read once per window and keeps the goods statement it sent, with its answer.
func captureGoodsStatements(t *testing.T, db *gorm.DB, read func(goodsWindow) ([3]float64, error)) map[string]goodsStatement {
	t.Helper()

	var last goodsStatement

	err := db.Callback().Row().After("gorm:row").Register("perf450_capture", func(tx *gorm.DB) {
		if strings.Contains(tx.Statement.SQL.String(), "goods_cost") {
			last = goodsStatement{sql: tx.Statement.SQL.String(), vars: append([]any(nil), tx.Statement.Vars...)}
		}
	})
	if err != nil {
		t.Fatal(err)
	}

	defer func() { _ = db.Callback().Row().Remove("perf450_capture") }()

	out := map[string]goodsStatement{}

	for _, w := range goodsWindows {
		last = goodsStatement{}

		goods, err := read(w)
		if err != nil {
			t.Fatalf("%s: %v", w.name, err)
		}

		if last.sql == "" {
			t.Fatalf("%s: the read's statement was not captured", w.name)
		}

		last.goods = goods
		out[w.name] = last
	}

	return out
}

// literals are a statement's values as SQL literals, in order.
func literals(s goodsStatement) []string {
	out := make([]string, 0, len(s.vars))

	for _, v := range s.vars {
		switch x := v.(type) {
		case time.Time:
			out = append(out, "'"+x.Format(time.RFC3339Nano)+"'")
		case string:
			out = append(out, "'"+strings.ReplaceAll(x, "'", "''")+"'")
		default:
			out = append(out, fmt.Sprint(x))
		}
	}

	return out
}

// interpolate is the statement with its values written in, $n by $n from the highest — what a custom plan sees.
func interpolate(s goodsStatement) string {
	sql := s.sql
	values := literals(s)

	for i := len(values); i >= 1; i-- {
		sql = strings.ReplaceAll(sql, fmt.Sprintf("$%d", i), values[i-1])
	}

	return sql
}

// explainGeneric EXPLAINs the statement as the read ran it BEFORE the pin: prepared, and under force_generic_plan —
// the plan Postgres reuses after five calls (san_perf.Explain shows the custom plan of the interpolated text only).
func explainGeneric(t *testing.T, db *gorm.DB, name string, s goodsStatement) {
	t.Helper()

	for _, sql := range []string{`SAVEPOINT generic`, `PREPARE perf450 AS ` + s.sql,
		`SET LOCAL plan_cache_mode = force_generic_plan`} {
		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%.60s: %v", sql, err)
		}
	}

	for _, jit := range []string{"on", "off"} {
		err := db.Exec(`SET LOCAL jit = ` + jit).Error
		if err != nil {
			t.Fatal(err)
		}

		var lines []string

		err = db.Raw(`EXPLAIN (ANALYZE, BUFFERS) EXECUTE perf450(` + strings.Join(literals(s), ", ") + `)`).Scan(&lines).Error
		if err != nil {
			t.Fatalf("explain the generic plan: %v", err)
		}

		t.Logf("GENERIC PLAN, %s, jit %s:\n%s", name, jit, strings.Join(lines, "\n"))
	}

	err := db.Exec(`ROLLBACK TO SAVEPOINT generic`).Error
	if err != nil {
		t.Fatal(err)
	}

	// A prepared statement is the session's, not the transaction's: the rollback leaves it.
	err = db.Exec(`DEALLOCATE perf450`).Error
	if err != nil {
		t.Fatal(err)
	}
}
