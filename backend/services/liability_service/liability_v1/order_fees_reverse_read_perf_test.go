//go:build perfaudit

// THE CANCEL'S READ OF WHAT WAS CHARGED (#550) — reverseCharged's read of the selling team's order-fee legs of one order,
// run by every cancel (ReverseOrder) and by a placement that finds its cancel kept (#549):
//
//	team_id = ? AND source_id = ? AND reversal = false AND source_type IN ('order_fee', 'product_fee') ORDER BY id
//
// The indexes starting with team_id are the idempotency key (team_id, counterparty_id, source_type, source_id,
// reversal), the pair indexes (team_id, counterparty_id, id DESC [INCLUDE …]) and the period index (team_id,
// created_at): none reaches source_id without the counterparty, which this read does not know — so it walks the team's
// whole history, a cost that grows with every order the team ever placed. The candidate is a pure index
// (a-pure-index-is-added-without-asking) `liability_logs (team_id, source_id)`.
//
// Measured where production runs it, as TestPerf_LiabilityMetricCoveringIndex does: COMMITTED rows in a scratch schema
// of warehouse_test (`perf550_<pid>`: the ledger tables and the kept cancels copied, every index under its production
// name), VACUUMed as autovacuum leaves an append-only table, every call its OWN transaction on ONE pinned connection
// whose search_path puts the scratch schema first. The candidate is created and dropped COMMITTED between phases,
// WITHOUT → WITH → WITH → WITHOUT, so run order cannot pass for the index's effect.
//
// Seed: ONE busy selling team — RR_ORDERS orders (10 000 by default) over the last year, each charging a warehouse fee
// and a product fee (4 legs), every tenth cancelled (its 4 reversal legs and its kept cancel) — beside
// TestPerf_LiabilityMetric's year (seedLiabilityMetricVolume: 1 096 000 legs, 40 selling teams × 25 warehouses), the
// whole ledger then re-written in time order so a team's legs lie interleaved with everyone else's, as they do in
// production.
//
// The sections (RR_ONLY=plans,sides,siblings,reads,writers — any of them, comma separated; all by default):
//   - plans    — the read's EXPLAIN (ANALYZE, BUFFERS) per phase: the busy team's newest and oldest order, a seed team's
//     order, each under the custom and the generic plan (the driver prepares every statement).
//   - sides    — the four order-fee calls as production runs them, each call its own committed transaction (batched:
//     Windows' clock ticks in ~0.5 ms steps): the placement, the cancel after it, the cancel first, the late placement;
//     the read alone as the server times it; the generic plans pgx's statements got. Each phase's writes are deleted
//     and the ledger VACUUMed before the next, so every phase meets the same table.
//   - siblings, reads, writers — TestPerf_LiabilityMetricCoveringIndex's sections with this candidate as the index under
//     test: every other read of liability_logs (custom and generic plan), the metric reads, and every writer of
//     liability_logs (the whole call and its INSERT alone).
//
// Every figure is logged on an `RR…|` or `CV…|` line; each section's `RRIDXSCAN|` line, as the candidate is dropped, is
// how many scans it served since it was created — the proof that the siblings' and the metric reads' plans never use it.
// The scratch schema is dropped at the end, and a killed run's leftover at the next start.
//
//	go test -tags perfaudit -p 1 -timeout 60m -run TestPerf_OrderFeesReverseRead -v ./backend/services/liability_service/liability_v1/
package liability_v1_test

import (
	"context"
	"fmt"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

const (
	rrSchemaPrefix = "perf550_"

	// The candidate.
	rrIndex   = "liability_logs_team_source_idx"
	rrColumns = "(team_id, source_id)"

	// The busy selling team, the warehouse that fulfils its orders and the team whose goods it sells.
	rrSelling   uint64 = 7_550_001
	rrWarehouse uint64 = 7_550_101
	rrOwner     uint64 = 7_550_201

	// The busy team's seeded orders are rrFirstOrder + 1 … + RR_ORDERS; each phase's new ones start at rrFirstNew + a
	// phase's stride.
	rrFirstOrder uint64 = 55_000_000
	rrFirstNew   uint64 = 56_000_000
	rrStride     uint64 = 100_000

	rrBatch  = 100
	rrRounds = 3
)

// rrTables are the tables copied into the scratch schema: what the order fees, the reads and the writers touch, so
// nothing this test commits lands in a public table.
var rrTables = []string{"liability_logs", "liability_balances", "liability_payments", "liability_order_cancels"}

// The read as pgx sends it — GORM's statement with its five parameters (the logger prints them interpolated).
const rrReadSQL = `SELECT * FROM "liability_logs" WHERE (team_id = $1 AND source_id = $2 AND reversal = $3) AND ` +
	`source_type IN ($4,$5) ORDER BY id`

func rrOrders() int {
	n, err := strconv.Atoi(os.Getenv("RR_ORDERS"))
	if err != nil || n <= 0 {
		return 10_000
	}

	return n
}

func rrSections() map[string]bool {
	only := os.Getenv("RR_ONLY")
	sections := map[string]bool{}

	for _, name := range []string{"plans", "sides", "siblings", "reads", "writers"} {
		sections[name] = only == "" || strings.Contains(","+only+",", ","+name+",")
	}

	return sections
}

func TestPerf_OrderFeesReverseRead(t *testing.T) {
	quiet := san_testdb.Pool(t).Session(&gorm.Session{Logger: logger.Discard})

	// A killed run's scratch schema, by its prefix.
	var stale []string

	err := quiet.
		Raw(`SELECT nspname FROM pg_namespace WHERE nspname LIKE 'perf550\_%'`).
		Scan(&stale).
		Error
	if err != nil {
		t.Fatal(err)
	}

	for _, name := range stale {
		err = quiet.Exec("DROP SCHEMA " + name + " CASCADE").Error
		if err != nil {
			t.Fatalf("drop the leftover %s: %v", name, err)
		}
	}

	schema := fmt.Sprintf("%s%d", rrSchemaPrefix, os.Getpid())

	t.Cleanup(func() {
		dropErr := quiet.Exec("DROP SCHEMA IF EXISTS " + schema + " CASCADE").Error
		if dropErr != nil {
			t.Errorf("drop %s: %v", schema, dropErr)
		}
	})

	err = quiet.Connection(func(conn *gorm.DB) error {
		pinned := conn.Session(&gorm.Session{})

		// The connection goes back to the pool: never inside a transaction, never on the scratch schema.
		defer func() {
			pinned.Exec("ROLLBACK")
			pinned.Exec("RESET search_path")
			pinned.Exec("RESET plan_cache_mode")
		}()

		db, probe := san_perf.Wrap(pinned)
		h := &cvHarness{t: t, quiet: pinned, probe: probe, schema: schema, svc: liability_v1.NewService(db, nil, nil, nil)}
		h.label = rrIndex

		// The section running — the index's scans are logged per section as it is dropped.
		section := "plans/sides"

		h.toggle = func(on bool) {
			if !on {
				rrLogScans(h, section)
			}

			h.index(rrIndex, rrColumns, on)
		}

		started := time.Now()

		rrCopySchema(h)
		rrSeed(h, rrOrders())
		h.vacuum()
		h.exec("ANALYZE " + schema + ".liability_order_cancels")

		t.Logf("RRSEED|%d busy orders|%s", rrOrders(), time.Since(started).Round(time.Second))

		sections := rrSections()
		r := &rrRun{h: h}

		if sections["plans"] || sections["sides"] {
			r.phases(sections["plans"], sections["sides"])
		}

		today := time.Now().In(wib)

		if sections["siblings"] {
			section = "siblings"
			control := cvRead{"control: a read of liability_balances only", func() error {
				var n int64

				return pinned.
					Table("liability_balances").
					Where("team_id = ?", rrSelling).
					Count(&n).
					Error
			}}

			h.siblingsSection(today, perfWarehouseBase+1, perfSellingBase+1, control)
		}

		// The metric reads: TestPerf_LiabilityMetricCoveringIndex's run builds their list, and runs only its reads
		// section under CV_ONLY=reads — with this candidate as the index under test.
		if sections["reads"] {
			section = "reads"
			t.Setenv("CV_ONLY", "reads")
			h.run()
		}

		if sections["writers"] {
			section = "writers"
			h.writersSection()
		}

		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

// rrCopySchema makes the scratch copies — columns, defaults and CHECKs, then every production index re-created under
// its own name on the copy, and each table with a serial id on its OWN sequence — and puts the scratch schema first on
// the connection's search_path.
func rrCopySchema(h *cvHarness) {
	h.t.Helper()

	h.exec("CREATE SCHEMA " + h.schema)

	for _, table := range rrTables {
		h.exec(fmt.Sprintf(`CREATE TABLE %[1]s.%[2]s (LIKE public.%[2]s INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`,
			h.schema, table))

		var serial int64

		err := h.quiet.
			Raw(`SELECT count(*) FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = ? AND column_name = 'id' AND column_default LIKE 'nextval(%'`, table).
			Scan(&serial).
			Error
		if err != nil {
			h.t.Fatal(err)
		}

		if serial == 1 {
			h.exec(fmt.Sprintf(`CREATE SEQUENCE %[1]s.%[2]s_id_seq OWNED BY %[1]s.%[2]s.id;
ALTER TABLE %[1]s.%[2]s ALTER COLUMN id SET DEFAULT nextval('%[1]s.%[2]s_id_seq')`, h.schema, table))
		}
	}

	var defs []string

	err := h.quiet.
		Raw(`SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename IN ? ORDER BY indexname`, rrTables).
		Scan(&defs).
		Error
	if err != nil {
		h.t.Fatal(err)
	}

	for _, def := range defs {
		scratch := strings.Replace(def, " ON public.", " ON "+h.schema+".", 1)
		if scratch == def {
			h.t.Fatalf("an index definition without its table's schema: %s", def)
		}

		h.exec(scratch)
	}

	h.t.Logf("RRSCHEMA|%d tables, %d indexes copied into %s", len(rrTables), len(defs), h.schema)

	h.exec("SET search_path TO " + h.schema + ", public")
}

// rrSeed writes the busy team's orders, then TestPerf_LiabilityMetric's year (whose balance rows then cover the busy
// team's pairs too), then re-writes the whole ledger in time order — ids in posting order, every team's legs interleaved.
func rrSeed(h *cvHarness, orders int) {
	h.t.Helper()

	// Each order: the warehouse fee's two legs, the product fee's two; every tenth reversed an hour later, with its cancel
	// kept. Spread evenly over the last year.
	err := h.quiet.Exec(`
WITH o AS (
    SELECT n, CAST(? AS bigint) + n AS order_id,
        now() - INTERVAL '365 days' + n * (INTERVAL '365 days' / CAST(? AS int)) AS at
    FROM generate_series(1, CAST(? AS int)) n
)
INSERT INTO liability_logs (team_id, counterparty_id, amount, source_type, source_id, reversal, group_id, balance_after,
    actor_id, created_at)
SELECT leg.team_id, leg.counterparty_id, leg.amount, leg.source_type, o.order_id, leg.reversal, o.n * 4 + leg.g, 0, 41,
    o.at + CASE WHEN leg.reversal THEN INTERVAL '1 hour' ELSE INTERVAL '0' END
FROM o
CROSS JOIN LATERAL (VALUES
    (CAST(? AS bigint), CAST(? AS bigint), 12000.0, 'order_fee', FALSE, 0),
    (?, ?, -12000.0, 'order_fee', FALSE, 0),
    (?, ?, 72000.0, 'product_fee', FALSE, 1),
    (?, ?, -72000.0, 'product_fee', FALSE, 1),
    (?, ?, -12000.0, 'order_fee', TRUE, 2),
    (?, ?, 12000.0, 'order_fee', TRUE, 2),
    (?, ?, -72000.0, 'product_fee', TRUE, 3),
    (?, ?, 72000.0, 'product_fee', TRUE, 3)
) AS leg(team_id, counterparty_id, amount, source_type, reversal, g)
WHERE NOT leg.reversal OR o.n % 10 = 0`,
		rrFirstOrder, orders, orders,
		rrWarehouse, rrSelling, rrSelling, rrWarehouse, rrOwner, rrSelling, rrSelling, rrOwner,
		rrWarehouse, rrSelling, rrSelling, rrWarehouse, rrOwner, rrSelling, rrSelling, rrOwner).Error
	if err != nil {
		h.t.Fatalf("seed the busy team: %v", err)
	}

	err = h.quiet.Exec(`
INSERT INTO liability_order_cancels (order_id, team_id, actor_id, is_override, created_at)
SELECT CAST(? AS bigint) + n, ?, 77, FALSE, now()
FROM generate_series(10, CAST(? AS int), 10) n`, rrFirstOrder, rrSelling, orders).Error
	if err != nil {
		h.t.Fatalf("seed the kept cancels: %v", err)
	}

	seedLiabilityMetricVolume(h.t, h.quiet)

	// In time order: a team's legs lie among everyone else's on the heap, as a year of postings leaves them.
	h.exec(`CREATE TEMPORARY TABLE rr_stage AS SELECT * FROM liability_logs ORDER BY created_at, id`)
	h.exec(`TRUNCATE liability_logs`)
	h.exec(`ALTER SEQUENCE ` + h.schema + `.liability_logs_id_seq RESTART`)
	h.exec(`INSERT INTO liability_logs (team_id, counterparty_id, amount, source_type, source_id, reversal, group_id,
    balance_after, actor_id, is_override, created_at)
SELECT team_id, counterparty_id, amount, source_type, source_id, reversal, group_id, balance_after, actor_id, is_override,
    created_at
FROM rr_stage ORDER BY created_at, id`)
	h.exec(`DROP TABLE rr_stage`)

	var counts struct {
		Legs, Busy int64
	}

	err = h.quiet.
		Raw(`SELECT count(*) AS legs, count(*) FILTER (WHERE team_id = ?) AS busy FROM liability_logs`, rrSelling).
		Scan(&counts).
		Error
	if err != nil {
		h.t.Fatal(err)
	}

	h.t.Logf("RRSEED|liability_logs %d legs, the busy selling team's %d", counts.Legs, counts.Busy)
}

// rrRun is the plans and sides sections.
type rrRun struct {
	h *cvHarness
}

// phases runs the plans and the sides WITHOUT → WITH → WITH → WITHOUT the candidate.
func (r *rrRun) phases(plans, sides bool) {
	h := r.h

	for i, on := range []bool{false, true, true, false} {
		phase := cvPhase(i, on, rrIndex)
		h.toggle(on)

		if plans {
			r.plans(phase)
		}

		if sides {
			r.sides(phase, rrFirstNew+uint64(i)*rrStride)
		}
	}

	h.toggle(false)
}

// plans logs the read's plan for three orders under the custom and the generic plan, with each one's execution time.
func (r *rrRun) plans(phase string) {
	h := r.h
	t := h.t

	cases := []struct {
		name        string
		team, order uint64
	}{
		{"busy team, its newest order", rrSelling, rrFirstOrder + uint64(rrOrders()) - 1},
		{"busy team, its oldest order", rrSelling, rrFirstOrder + 1},
		{"a seed selling team's order", perfSellingBase + 1, 1},
	}

	for _, mode := range []string{"custom", "generic"} {
		h.exec("SET plan_cache_mode = force_" + mode + "_plan")
		h.exec("PREPARE rr_read(bigint, bigint, boolean, text, text) AS " + rrReadSQL)

		for _, c := range cases {
			call := fmt.Sprintf("EXECUTE rr_read(%d, %d, false, 'order_fee', 'product_fee')", c.team, c.order)

			// Warm, then the plan whose figure is logged.
			h.explain(call, "ANALYZE")

			plan := h.explain(call, "ANALYZE, BUFFERS")

			t.Logf("RRPLAN|%s|%s|%s\n%s", phase, mode, c.name, plan)
			t.Logf("RRREAD|%s|%s|%s|exec=%.3f ms|%s", phase, mode, c.name, cvExecMS(t, plan), rrScans(plan))
		}

		h.exec("DEALLOCATE rr_read")
	}

	h.exec("RESET plan_cache_mode")
}

// rrScans is a plan's scan lines, one line.
func rrScans(plan string) string {
	scans := []string{}

	for _, line := range strings.Split(plan, "\n") {
		if strings.Contains(line, "Scan") {
			head, _, _ := strings.Cut(strings.TrimLeft(strings.TrimSpace(line), "-> "), "  (")
			scans = append(scans, head)
		}
	}

	return strings.Join(scans, " ; ")
}

// rrLogScans logs how many scans the candidate served since it was created — 0 in a section none of whose reads may use
// it. Nothing when it is not there.
func rrLogScans(h *cvHarness, section string) {
	h.t.Helper()

	// This backend's counts reach the shared statistics at its next report: force it, then read past the cached snapshot.
	h.exec("SELECT pg_stat_force_next_flush()")
	h.exec("SELECT pg_stat_clear_snapshot()")

	var scans []int64

	err := h.quiet.
		Raw(`SELECT idx_scan FROM pg_stat_user_indexes WHERE schemaname = ? AND indexrelname = ?`, h.schema, rrIndex).
		Scan(&scans).
		Error
	if err != nil {
		h.t.Fatal(err)
	}

	if len(scans) == 0 {
		return
	}

	h.t.Logf("RRIDXSCAN|%s|%s served %d scans since it was created", section, rrIndex, scans[0])
}

// sides times the four order-fee calls, each its own committed transaction, rrRounds rounds of rrBatch calls a side,
// interleaved; then the read alone as the server times it, and the generic plans pgx's statements got. The phase's
// writes are deleted at the end and the ledger VACUUMed, so the next phase meets the same table.
func (r *rrRun) sides(phase string, first uint64) {
	h := r.h
	t := h.t
	ctx := context.Background()
	svc := h.svc
	warehouseFee := 12000.0

	placed := func(orderID uint64) liability_v1.PlacedOrder {
		return liability_v1.PlacedOrder{
			TeamID:       rrSelling,
			WarehouseID:  rrWarehouse,
			OrderID:      orderID,
			WarehouseFee: &warehouseFee,
			Lines:        []liability_v1.OrderLine{{OwningTeamID: rrOwner, Quantity: 2, Total: 72000}},
			ActorID:      41,
		}
	}

	place := func(orderID uint64) error { return svc.ChargeOrder(ctx, placed(orderID)) }
	cancel := func(orderID uint64) error { return svc.ReverseOrder(ctx, rrSelling, orderID, 77, false) }

	// Warm-up: the pinned connection's prepared statements and the schema's reflection, on orders of their own.
	err := place(first)
	if err != nil {
		t.Fatalf("%s warm-up: %v", phase, err)
	}

	err = cancel(first)
	if err != nil {
		t.Fatalf("%s warm-up cancel: %v", phase, err)
	}

	type side struct {
		name       string
		walls      []time.Duration
		statements float64
	}

	charge := &side{name: "placement (2 fees)"}
	reverse := &side{name: "cancel after it (2 reversals)"}
	early := &side{name: "cancel first"}
	late := &side{name: "the late placement (2 fees + 2 reversals)"}

	var reads []string

	measure := func(s *side, run func(uint64) error, orders []uint64) {
		h.probe.Reset()

		started := time.Now()

		for _, orderID := range orders {
			runErr := run(orderID)
			if runErr != nil {
				t.Fatalf("%s %s %d: %v", phase, s.name, orderID, runErr)
			}
		}

		s.walls = append(s.walls, time.Since(started)/rrBatch)
		s.statements = float64(h.probe.Count()) / rrBatch

		if s == reverse {
			for _, q := range h.probe.Queries() {
				if strings.HasPrefix(q.SQL, `SELECT * FROM "liability_logs"`) {
					reads = append(reads, q.SQL)
				}
			}
		}
	}

	next := first + 1

	for range rrRounds {
		inOrder := make([]uint64, rrBatch)
		cancelFirst := make([]uint64, rrBatch)

		for i := range inOrder {
			inOrder[i] = next
			cancelFirst[i] = next + rrBatch
			next++
		}

		next += rrBatch

		measure(charge, place, inOrder)
		measure(reverse, cancel, inOrder)
		measure(early, cancel, cancelFirst)
		measure(late, place, cancelFirst)
	}

	for _, s := range []*side{charge, reverse, early, late} {
		t.Logf("RRSIDE|%s|%s|%.3f ms|walls %v|%.1f statements", phase, s.name, cvMS(san_perf.Median(s.walls)), s.walls,
			s.statements)
	}

	// The read alone, as the server times it — the cancels' own statements, a spread of 10.
	if len(reads) < 10 {
		t.Fatalf("%s: the cancels issued %d reads of what was charged", phase, len(reads))
	}

	execs := []time.Duration{}

	for i := 0; i < len(reads); i += len(reads) / 10 {
		execs = append(execs, time.Duration(h.execTime(reads[i])*float64(time.Millisecond)))
	}

	t.Logf("RRREADEXEC|%s|median %.3f ms of %d|%v", phase, cvMS(san_perf.Median(execs)), len(execs), execs)
	t.Logf("RRREADPLAN|%s|%s", phase, rrScans(h.explain(reads[0], "ANALYZE")))

	h.genericPlans(phase)

	// The phase's writes out, so every phase meets the seeded ledger. INDEX_CLEANUP ON: a VACUUM finding dead items on
	// under 2% of the pages skips the index pass and leaves those pages short of all-visible.
	h.exec(fmt.Sprintf(`DELETE FROM liability_logs WHERE source_id >= %d AND source_id < %d AND team_id IN (%d, %d, %d)`,
		first, first+rrStride, rrSelling, rrWarehouse, rrOwner))
	h.exec(fmt.Sprintf(`DELETE FROM liability_order_cancels WHERE order_id >= %d AND order_id < %d`, first, first+rrStride))
	h.exec("VACUUM (INDEX_CLEANUP ON) " + h.schema + ".liability_logs")
	h.exec("VACUUM (INDEX_CLEANUP ON, ANALYZE) " + h.schema + ".liability_order_cancels")
	h.vacuum()
}
