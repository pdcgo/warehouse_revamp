//go:build perfaudit

// THE ROOT READ'S SPEED (#506 step 3a) — the MetricData audit's option A, the pure covering index
// `liability_logs (team_id, counterparty_id, id DESC) INCLUDE (created_at, balance_after)`, measured where it can work.
//
// An index-only scan skips the heap only on pages the VISIBILITY MAP marks all-visible, and only a VACUUM of COMMITTED
// rows sets the map. Inside TestPerf_LiabilityMetric's rolled-back transaction no leg is committed, so the covering index
// would still visit the heap for every leg and its gain cannot show there. So this test copies the ledger tables into a
// scratch schema of warehouse_test (`perf506_<pid>`, `LIKE public.<t> INCLUDING ALL`, each index renamed to its
// production name — liability_logs_pair_idx stays present in every phase, as it would in production), gives each copy
// its OWN id sequence (LIKE would share the public one), seeds TestPerf_LiabilityMetric's volume there COMMITTED
// (seedLiabilityMetricVolume itself: 1 096 000 legs, ids 1…1 096 000 in posting order), VACUUMs it as autovacuum leaves
// an append-only table, and reads it through the REAL service on ONE pinned connection whose search_path puts the
// scratch schema first. The index is created and dropped COMMITTED between phases, WITHOUT → WITH → WITH → WITHOUT, so
// run order cannot pass for the index's effect.
//
// The sections (CV_ONLY=reads,siblings,b,window,writers — any of them, comma separated; all by default):
//   - reads    — every read of TestPerf_LiabilityMetric's list, root first, and a control the index cannot touch;
//     root SUMMARY's plan per phase, which in a WITH phase must be an Index Only Scan of the covering index with its
//     heap fetches near 0. CV_QUICK=1 times root SUMMARY alone, WITHOUT → WITH.
//   - siblings — the service's other reads of liability_logs, under the custom and the generic plan, and the generic
//     plan's scans (EXPLAIN EXECUTE of the driver's own prepared statement under force_generic_plan).
//   - b        — the audit's option B as a MEASURE-ONLY probe: root SUMMARY's and monthly's statements exactly as the
//     service writes them (captured), only the probe swapped to `ORDER BY l.created_at DESC, l.id DESC` on a
//     (team_id, counterparty_id, created_at) index; its figures proven equal to the service's answer, key by key.
//   - window   — a second pure-index candidate for root's time groups, liability_logs (created_at) INCLUDE (amount,
//     balance_after), timed on root's time groups with the covering index in place.
//   - writers  — every writer of liability_logs (each leg goes through postLeg's one INSERT): the whole call, and that
//     INSERT alone as the server times it (EXPLAIN ANALYZE), each pass rolled back to a savepoint so every pass writes
//     the same rows, with a control writer and a control statement that never touch the index.
//
// CV_INDEX=window makes the second candidate the index under test in reads, siblings and writers (run them alone:
// CV_ONLY=reads,siblings,writers), with the covering index held in place throughout.
//
// Every figure is logged on a `CV…|` line. The scratch schema is dropped at the end, and a killed run's leftover at the
// next start.
//
//	go test -tags perfaudit -p 1 -timeout 60m -run TestPerf_LiabilityMetricCoveringIndex -v ./backend/services/liability_service/liability_v1/
package liability_v1_test

import (
	"context"
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

const (
	cvSchemaPrefix = "perf506_"

	// A — the candidate this test is about.
	cvCovering = "liability_logs_pair_covering_idx"
	// B's index — measure only.
	cvByTime = "liability_logs_pair_time_idx"
	// The second candidate, for root's time groups' window scan.
	cvWindow = "liability_logs_created_covering_idx"

	// The probe as positionAt writes it, and option B's.
	cvProbeByID   = "ORDER BY l.id DESC"
	cvProbeByTime = "ORDER BY l.created_at DESC, l.id DESC"

	// The writes per writer per pass, and the passes per phase.
	cvWrites = 40
	cvPasses = 3
)

// cvTables are the tables copied into the scratch schema: the two the reads use, and the payments the payment writers
// touch — so nothing this test writes lands in a public table.
var cvTables = []string{"liability_logs", "liability_balances", "liability_payments"}

var (
	cvExecTime   = regexp.MustCompile(`Execution Time: ([0-9.]+) ms`)
	cvHeapFetch  = regexp.MustCompile(`Heap Fetches: ([0-9]+)`)
	cvIndexOnlyA = regexp.MustCompile(`Index Only Scan (Backward )?using ` + cvCovering)
)

func TestPerf_LiabilityMetricCoveringIndex(t *testing.T) {
	quiet := san_testdb.Pool(t).Session(&gorm.Session{Logger: logger.Discard})

	// A killed run's scratch schema, by its prefix.
	var stale []string

	err := quiet.
		Raw(`SELECT nspname FROM pg_namespace WHERE nspname LIKE 'perf506\_%'`).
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

	schema := fmt.Sprintf("%s%d", cvSchemaPrefix, os.Getpid())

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

		h.copySchema()
		seedLiabilityMetricVolume(t, pinned)
		h.vacuum()

		// The index under test in the reads, siblings and writers sections: A, or (CV_INDEX=window) the second
		// candidate with A held in place throughout.
		h.toggle, h.label = h.covering, cvCovering
		if os.Getenv("CV_INDEX") == "window" {
			h.covering(true)

			h.toggle, h.label = h.window, cvWindow
		}

		h.run()

		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

// cvHarness is the pinned connection, the probe on it and the service reading through it.
type cvHarness struct {
	t      *testing.T
	quiet  *gorm.DB
	probe  *san_perf.Probe
	svc    *liability_v1.Service
	schema string
	// toggle puts the index under test on or off; label names it.
	toggle func(on bool)
	label  string
}

func (h *cvHarness) exec(sql string) {
	h.t.Helper()

	err := h.quiet.Exec(sql).Error
	if err != nil {
		h.t.Fatalf("%s: %v", sql, err)
	}
}

// copySchema makes the scratch copies, each index under its production name and each table on its own sequence, and
// puts the scratch schema first on the connection's search_path.
func (h *cvHarness) copySchema() {
	h.t.Helper()

	h.exec("CREATE SCHEMA " + h.schema)

	for _, table := range cvTables {
		h.exec(fmt.Sprintf(`CREATE TABLE %[1]s.%[2]s (LIKE public.%[2]s INCLUDING ALL);
CREATE SEQUENCE %[1]s.%[2]s_id_seq OWNED BY %[1]s.%[2]s.id;
ALTER TABLE %[1]s.%[2]s ALTER COLUMN id SET DEFAULT nextval('%[1]s.%[2]s_id_seq')`, h.schema, table))
	}

	type indexDef struct {
		Schemaname, Tablename, Indexname, Indexdef string
	}

	var defs []indexDef

	err := h.quiet.
		Raw(`SELECT schemaname, tablename, indexname, indexdef FROM pg_indexes
WHERE schemaname IN ('public', ?) AND tablename IN ?`, h.schema, cvTables).
		Scan(&defs).
		Error
	if err != nil {
		h.t.Fatal(err)
	}

	// An index's definition with its name and schema taken out: "[UNIQUE ]<table> USING btree (…)".
	body := func(def indexDef) string {
		head, rest, _ := strings.Cut(def.Indexdef, "."+def.Tablename+" ")
		if strings.Contains(head, "UNIQUE") {
			return "UNIQUE " + def.Tablename + " " + rest
		}

		return def.Tablename + " " + rest
	}

	production := map[string]string{}

	for _, def := range defs {
		if def.Schemaname == "public" {
			production[body(def)] = def.Indexname
		}
	}

	renamed := 0

	for _, def := range defs {
		if def.Schemaname != h.schema {
			continue
		}

		name, ok := production[body(def)]
		if !ok {
			h.t.Fatalf("the scratch index %s has no production twin: %s", def.Indexname, def.Indexdef)
		}

		if name != def.Indexname {
			h.exec("ALTER INDEX " + h.schema + "." + def.Indexname + " RENAME TO " + name)
		}

		renamed++
	}

	if renamed != len(production) {
		h.t.Fatalf("copied %d indexes of %d", renamed, len(production))
	}

	h.exec("SET search_path TO " + h.schema + ", public")
}

// vacuum sets the visibility map, as autovacuum does on an append-only table — and checks that it did: a transaction
// open elsewhere in the database holds VACUUM back from marking the seed's pages all-visible.
func (h *cvHarness) vacuum() {
	h.t.Helper()

	for attempt := 1; ; attempt++ {
		for _, table := range cvTables {
			h.exec("VACUUM (ANALYZE) " + h.schema + "." + table)
		}

		var vm struct {
			Relpages, Relallvisible int64
		}

		err := h.quiet.
			Raw(`SELECT relpages, relallvisible FROM pg_class WHERE oid = CAST(? AS regclass)`, h.schema+".liability_logs").
			Scan(&vm).
			Error
		if err != nil {
			h.t.Fatal(err)
		}

		h.t.Logf("CVVM|attempt %d|liability_logs %d of %d pages all-visible", attempt, vm.Relallvisible, vm.Relpages)

		if vm.Relallvisible*100 >= vm.Relpages*99 {
			return
		}

		if attempt == 5 {
			h.t.Fatalf("the visibility map stays unset (%d of %d pages) — a transaction is open elsewhere",
				vm.Relallvisible, vm.Relpages)
		}

		time.Sleep(30 * time.Second)
	}
}

// index puts the named scratch index on (created COMMITTED, then ANALYZE) or off.
func (h *cvHarness) index(name, columns string, on bool) {
	h.t.Helper()

	if !on {
		h.exec("DROP INDEX IF EXISTS " + h.schema + "." + name)

		return
	}

	h.exec("CREATE INDEX IF NOT EXISTS " + name + " ON " + h.schema + ".liability_logs " + columns)
	h.exec("ANALYZE " + h.schema + ".liability_logs")
}

func (h *cvHarness) covering(on bool) {
	h.index(cvCovering, "(team_id, counterparty_id, id DESC) INCLUDE (created_at, balance_after)", on)
}

func (h *cvHarness) byTime(on bool) {
	h.index(cvByTime, "(team_id, counterparty_id, created_at)", on)
}

func (h *cvHarness) window(on bool) {
	h.index(cvWindow, "(created_at) INCLUDE (amount, balance_after)", on)
}

// explain is EXPLAIN (<options>) of sql on the pinned connection — the scratch schema.
func (h *cvHarness) explain(sql, options string) string {
	h.t.Helper()

	var lines []string

	err := h.quiet.
		Raw("EXPLAIN (" + options + ") " + sql).
		Scan(&lines).
		Error
	if err != nil {
		h.t.Fatalf("explain: %v\n%s", err, sql)
	}

	return strings.Join(lines, "\n")
}

// execTime is the statement's EXPLAIN ANALYZE execution time, ms — the server's own figure, free of the transport.
func (h *cvHarness) execTime(sql string) float64 {
	h.t.Helper()

	return cvExecMS(h.t, h.explain(sql, "ANALYZE"))
}

func cvExecMS(t *testing.T, plan string) float64 {
	t.Helper()

	found := cvExecTime.FindStringSubmatch(plan)
	if found == nil {
		t.Fatalf("no execution time in\n%s", plan)
	}

	ms, err := strconv.ParseFloat(found[1], 64)
	if err != nil {
		t.Fatal(err)
	}

	return ms
}

func cvHeapFetches(plan string) int {
	total := 0

	for _, found := range cvHeapFetch.FindAllStringSubmatch(plan, -1) {
		n, _ := strconv.Atoi(found[1])
		total += n
	}

	return total
}

// reads is the probe's statements a read issued — its SELECTs, never the savepoints around them.
func (h *cvHarness) reads() []string {
	statements := []string{}

	for _, q := range h.probe.Queries() {
		head := strings.ToUpper(strings.TrimSpace(q.SQL))
		if strings.HasPrefix(head, "SELECT") || strings.HasPrefix(head, "WITH") {
			statements = append(statements, q.SQL)
		}
	}

	return statements
}

type cvRead struct {
	name string
	call func() error
}

// measure times one read: a warm-up, then three runs (median wall), and the EXPLAIN ANALYZE execution time of each
// statement of the last run (their sum, and the slowest).
func (h *cvHarness) measure(section, phase string, read cvRead) {
	h.t.Helper()

	err := read.call()
	if err != nil {
		h.t.Fatalf("%s %s warm-up: %v", phase, read.name, err)
	}

	walls := []time.Duration{}

	for range 3 {
		h.probe.Reset()

		wall, _ := h.probe.Measure(func() {
			callErr := read.call()
			if callErr != nil {
				h.t.Fatalf("%s %s: %v", phase, read.name, callErr)
			}
		})

		walls = append(walls, wall)
	}

	statements := h.reads()
	exec, worst := 0.0, 0.0

	for _, sql := range statements {
		took := h.execTime(sql)
		exec += took
		worst = max(worst, took)
	}

	h.t.Logf("CVROW|%s|%s|%s|%.1f|%.1f|%.1f|%d", section, phase, read.name, cvMS(san_perf.Median(walls)), exec, worst,
		len(statements))
}

// measureSQL times one statement run raw on the pinned connection, the same way.
func (h *cvHarness) measureSQL(section, phase, name, sql string) {
	h.t.Helper()

	run := func() {
		var rows []map[string]any

		err := h.quiet.
			Raw(sql).
			Scan(&rows).
			Error
		if err != nil {
			h.t.Fatalf("%s: %v", name, err)
		}
	}

	run()

	walls := []time.Duration{}

	for range 3 {
		started := time.Now()

		run()

		walls = append(walls, time.Since(started))
	}

	exec := h.execTime(sql)

	h.t.Logf("CVROW|%s|%s|%s|%.1f|%.1f|%.1f|1", section, phase, name, cvMS(san_perf.Median(walls)), exec, exec)
}

func cvMS(d time.Duration) float64 {
	return float64(d.Microseconds()) / 1000
}

func cvMicros(ds []time.Duration) float64 {
	return float64(san_perf.Median(ds).Nanoseconds()) / 1000
}

func cvPhase(i int, on bool, label string) string {
	if on {
		return fmt.Sprintf("%d-WITH %s", i+1, label)
	}

	return fmt.Sprintf("%d-WITHOUT %s", i+1, label)
}

func cvSections() map[string]bool {
	only := os.Getenv("CV_ONLY")
	sections := map[string]bool{}

	for _, name := range []string{"reads", "siblings", "b", "window", "writers"} {
		sections[name] = only == "" || strings.Contains(","+only+",", ","+name+",")
	}

	return sections
}

// ── the run ──────────────────────────────────────────────────────────────────────────────────────

func (h *cvHarness) run() {
	t := h.t
	ctx := context.Background()
	svc := h.svc

	// The window: the year up to today, Jakarta — the seed's, as TestPerf_LiabilityMetric reads it.
	today := time.Now().In(wib)
	window := lmWindow(today.AddDate(0, 0, -365).Format("2006-01-02"), today.Format("2006-01-02"))

	newest := func(group analytic_basev1.GroupType, limit int) []string {
		days := []string{}

		for d := 0; d <= 365 && len(days) < limit; d++ {
			day := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC).AddDate(0, 0, -d)
			key := periodKey(group, day)

			if len(days) == 0 || days[len(days)-1] != key {
				days = append(days, key)
			}
		}

		return days
	}

	root := san_auth.RootTeamID
	warehouse := perfWarehouseBase + 1
	selling := perfSellingBase + 1
	both := []string{lmPayable, lmReceivable}
	daily := analytic_basev1.GroupType_GROUP_TYPE_DAILY
	weekly := analytic_basev1.GroupType_GROUP_TYPE_WEEKLY
	monthly := analytic_basev1.GroupType_GROUP_TYPE_MONTHLY

	data := func(team uint64, group analytic_basev1.GroupType, keys []string, ids []uint64) func() error {
		return func() error {
			var k *analytic_basev1.MetricKeys

			switch {
			case keys != nil:
				k = lmDays(keys...)
			case ids != nil:
				k = lmIDs(ids...)
			}

			_, err := svc.MetricData(ctx, connect.NewRequest(lmRequest(team, group, window, k, both...)))

			return err
		}
	}

	search := func(team uint64, group analytic_basev1.GroupType, metric, field string) func() error {
		return func() error {
			_, err := svc.MetricSearch(ctx, connect.NewRequest(lmSearchRequest(team, group, window, metric, field, false, 20)))

			return err
		}
	}

	// The control: a read the index cannot touch — the position list reads liability_balances and the payments, never a leg.
	control := cvRead{"control: warehouse LiabilityPositionList (no leg read)", func() error {
		_, err := svc.LiabilityPositionList(ctx, connect.NewRequest(&liabilityv1.LiabilityPositionListRequest{
			TeamId: warehouse,
			Page:   &commonv1.CommonPagination{Page: 1, Limit: 20},
			DataRequest: []liabilityv1.LiabilityPositionListDataType{
				liabilityv1.LiabilityPositionListDataType_LIABILITY_POSITION_LIST_DATA_TYPE_POSITION,
				liabilityv1.LiabilityPositionListDataType_LIABILITY_POSITION_LIST_DATA_TYPE_WAITING,
			},
		}))

		return err
	}}

	// The counterparty pages' keys, as the screen's search hands them to the fill — read once, the same in every phase.
	cp := searchedIDs(lmMustSearch(t, svc, lmSearchRequest(warehouse, lmCounterparty, window, lmReceivable, "receivable_closing", false, 20)))
	teams := searchedIDs(lmMustSearch(t, svc, lmSearchRequest(root, lmCounterparty, window, lmPayable, "payable_closing", false, 20)))

	// TestPerf_LiabilityMetric's list, root first.
	reads := []cvRead{
		{"root daily/page 20", data(root, daily, newest(daily, 20), nil)},
		{"root daily/page 200", data(root, daily, newest(daily, 200), nil)},
		{"root monthly/all", data(root, monthly, newest(monthly, 13), nil)},
		{"root search daily by payable_closing", search(root, daily, lmPayable, "payable_closing")},
		{"root search counterparty by payable_closing", search(root, lmCounterparty, lmPayable, "payable_closing")},
		{"root counterparty/page 20", data(root, lmCounterparty, nil, teams)},
		{"root summary", data(root, lmSummary, nil, nil)},
		{"warehouse daily/page 20", data(warehouse, daily, newest(daily, 20), nil)},
		{"warehouse daily/page 200", data(warehouse, daily, newest(daily, 200), nil)},
		{"warehouse daily/all 366", data(warehouse, daily, newest(daily, 366), nil)},
		{"warehouse weekly/all", data(warehouse, weekly, newest(weekly, 60), nil)},
		{"warehouse monthly/all", data(warehouse, monthly, newest(monthly, 13), nil)},
		{"warehouse search daily by receivable_closing", search(warehouse, daily, lmReceivable, "receivable_closing")},
		{"warehouse search counterparty by receivable_closing", search(warehouse, lmCounterparty, lmReceivable, "receivable_closing")},
		{"warehouse counterparty/page 20", data(warehouse, lmCounterparty, nil, cp)},
		{"warehouse summary", data(warehouse, lmSummary, nil, nil)},
		{"selling daily/page 20", data(selling, daily, newest(daily, 20), nil)},
		{"selling summary", data(selling, lmSummary, nil, nil)},
		control,
	}

	byName := func(names ...string) []cvRead {
		picked := []cvRead{}

		for _, name := range names {
			for _, read := range reads {
				if read.name == name {
					picked = append(picked, read)
				}
			}
		}

		return picked
	}

	sections := cvSections()

	if sections["reads"] {
		h.readsSection(reads, byName, data(root, lmSummary, nil, nil))
	}

	if sections["siblings"] {
		h.siblingsSection(today, warehouse, selling, control)
	}

	if sections["b"] {
		h.optionB(window, both, newest(monthly, 13), data)
	}

	if sections["window"] {
		h.covering(true)

		timed := byName("root daily/page 20", "root daily/page 200", "root monthly/all",
			"root search daily by payable_closing", "warehouse daily/all 366", "warehouse monthly/all", control.name)

		for i, on := range []bool{false, true, true, false} {
			phase := cvPhase(i, on, cvWindow)
			h.window(on)

			for _, read := range timed {
				h.measure("window", phase, read)
			}

			h.probe.Reset()

			err := data(root, monthly, newest(monthly, 13), nil)()
			if err != nil {
				t.Fatal(err)
			}

			t.Logf("CVPLAN|window|%s|root monthly (payable)\n%s", phase, h.explain(h.reads()[0], "ANALYZE, BUFFERS"))
		}

		h.covering(false)
	}

	if sections["writers"] {
		h.writersSection()
	}
}

// readsSection is the covering index on the service's metric reads, and root SUMMARY's plan in each phase.
func (h *cvHarness) readsSection(reads []cvRead, byName func(...string) []cvRead, rootSummary func() error) {
	t := h.t
	phases := []bool{false, true, true, false}

	if os.Getenv("CV_QUICK") != "" {
		reads = byName("root summary")
		phases = []bool{false, true}
	}

	oldWins := false

	for i, on := range phases {
		phase := cvPhase(i, on, h.label)
		h.toggle(on)

		for _, read := range reads {
			h.measure("reads", phase, read)
		}

		h.probe.Reset()

		err := rootSummary()
		if err != nil {
			t.Fatal(err)
		}

		statements := h.reads()
		if len(statements) != 2 {
			t.Fatalf("root summary ran %d statements, want 2 (one per metric)", len(statements))
		}

		// The reads hit the scratch copy, never the public tables.
		if i == 0 {
			verbose := h.explain(statements[0], "VERBOSE")
			if !strings.Contains(verbose, h.schema+".liability_logs") ||
				!strings.Contains(verbose, h.schema+".liability_balances") ||
				strings.Contains(verbose, "public.liability_") {
				t.Fatalf("root summary does not read the scratch copy %s:\n%s", h.schema, verbose)
			}

			t.Logf("CVSCHEMA|root summary reads %s.liability_logs and %s.liability_balances", h.schema, h.schema)
		}

		plan := h.explain(statements[0], "ANALYZE, BUFFERS")
		fetches := cvHeapFetches(plan)
		indexOnly := cvIndexOnlyA.MatchString(plan)

		t.Logf("CVPLAN|reads|%s|root summary (payable)\n%s", phase, plan)
		t.Logf("CVSUM|%s|index-only on %s=%v|heap fetches=%d|exec=%.1f ms", phase, cvCovering, indexOnly, fetches,
			cvExecMS(t, plan))

		if on && !indexOnly {
			oldWins = true

			t.Errorf("%s: root summary's probe is no Index Only Scan of %s:\n%s", phase, cvCovering, plan)
		}

		// Near 0: the seed walks ~740 000 legs per statement — a heap fetch per leg is what A removes.
		if on && fetches >= 2000 {
			t.Errorf("%s: %d heap fetches — the visibility map is not doing its part", phase, fetches)
		}
	}

	// The planner kept the old pair index beside the new one: the figure with the old one gone (dropping it is the
	// owner's call — never migrated).
	if oldWins {
		phase := "5-WITH, liability_logs_pair_idx dropped"
		h.covering(true)
		h.exec("DROP INDEX " + h.schema + ".liability_logs_pair_idx")

		for _, read := range reads[:min(len(reads), 7)] {
			h.measure("reads", phase, read)
		}

		h.exec("CREATE INDEX liability_logs_pair_idx ON " + h.schema + ".liability_logs (team_id, counterparty_id, id DESC)")
		h.exec("ANALYZE " + h.schema + ".liability_logs")
	}

	h.toggle(false)
}

// siblingsSection is the service's other reads of liability_logs — over (team_id, counterparty_id, …) or (team_id, …) —
// WITHOUT → WITH → WITH → WITHOUT, under the custom and the generic plan (the driver prepares each statement, so after
// five runs production may be on the generic one).
func (h *cvHarness) siblingsSection(today time.Time, warehouse, selling uint64, control cvRead) {
	ctx := context.Background()
	svc := h.svc
	yearAgo := today.AddDate(0, 0, -365).Format("2006-01-02")
	monthAgo := today.AddDate(0, 0, -30).Format("2006-01-02")
	day := today.Format("2006-01-02")

	asOf := func(team uint64, on string) func() error {
		return func() error {
			_, err := svc.LiabilityPositionAsOf(ctx, connect.NewRequest(&liabilityv1.LiabilityPositionAsOfRequest{
				TeamId: team,
				Day:    on,
			}))

			return err
		}
	}

	logs := func(page uint32, filter *liabilityv1.LiabilityLogListFilter) func() error {
		return func() error {
			_, err := svc.LiabilityLogList(ctx, connect.NewRequest(&liabilityv1.LiabilityLogListRequest{
				TeamId: warehouse,
				Filter: filter,
				Page:   &commonv1.CommonPagination{Page: page, Limit: 20},
			}))

			return err
		}
	}

	dailyOf := func(from string, counterparty uint64) func() error {
		return func() error {
			_, err := svc.LiabilityDaily(ctx, connect.NewRequest(&liabilityv1.LiabilityDailyRequest{
				TeamId:  warehouse,
				Filter:  &liabilityv1.LiabilityDailyFilter{From: from, To: day, CounterpartyId: counterparty},
				GroupBy: analytic_basev1.GroupType_GROUP_TYPE_DAILY,
			}))

			return err
		}
	}

	siblings := []cvRead{
		{"LiabilityPositionAsOf warehouse a year ago", asOf(warehouse, yearAgo)},
		{"LiabilityPositionAsOf warehouse today", asOf(warehouse, day)},
		{"LiabilityPositionAsOf selling a year ago", asOf(selling, yearAgo)},
		{"LiabilityLogList pair page 1", logs(1, &liabilityv1.LiabilityLogListFilter{CounterpartyId: selling})},
		{"LiabilityLogList pair page 30", logs(30, &liabilityv1.LiabilityLogListFilter{CounterpartyId: selling})},
		{"LiabilityLogList pair last 30 days", logs(1, &liabilityv1.LiabilityLogListFilter{
			CounterpartyId: selling, From: monthAgo, To: day,
		})},
		{"LiabilityLogList pair payable side", logs(1, &liabilityv1.LiabilityLogListFilter{
			CounterpartyId: selling, Direction: liabilityv1.LiabilityLogDirection_LIABILITY_LOG_DIRECTION_PAYABLE,
		})},
		{"LiabilityDaily warehouse a year", dailyOf(yearAgo, 0)},
		{"LiabilityDaily warehouse·pair a year", dailyOf(yearAgo, selling)},
		{"LiabilityDaily warehouse 30 days", dailyOf(monthAgo, 0)},
		control,
	}

	for i, on := range []bool{false, true, true, false} {
		h.toggle(on)

		for _, mode := range []string{"custom", "generic"} {
			h.exec("SET plan_cache_mode = force_" + mode + "_plan")

			for _, read := range siblings {
				h.measure("siblings", cvPhase(i, on, mode), read)
			}
		}

		h.exec("RESET plan_cache_mode")
		h.genericPlans(cvPhase(i, on, "generic"))
	}

	h.toggle(false)
}

// genericPlans logs the scans of the GENERIC plan of every prepared statement of liability_logs on this connection —
// the driver's own statements, as production reuses them: EXPLAIN EXECUTE under force_generic_plan, with NULL
// arguments (a forced generic plan does not depend on them).
func (h *cvHarness) genericPlans(phase string) {
	h.t.Helper()

	var prepared []struct {
		Name, Statement, Types string
	}

	err := h.quiet.
		Raw(`SELECT name, statement, CAST(parameter_types AS text) AS types FROM pg_prepared_statements
WHERE statement LIKE '%liability_logs%' AND cardinality(parameter_types) > 0 ORDER BY statement`).
		Scan(&prepared).
		Error
	if err != nil {
		h.t.Fatal(err)
	}

	h.exec("SET plan_cache_mode = force_generic_plan")

	for _, p := range prepared {
		args := []string{}

		// NULLs of each parameter's type: a forced generic plan is the same whatever the values.
		for _, kind := range strings.Split(strings.Trim(p.Types, "{}"), ",") {
			args = append(args, "CAST(NULL AS "+strings.Trim(kind, `"`)+")")
		}

		scans := []string{}

		for _, line := range strings.Split(h.explain("EXECUTE "+p.Name+"("+strings.Join(args, ", ")+")", "COSTS OFF"), "\n") {
			if strings.Contains(line, "Scan") {
				scans = append(scans, strings.TrimLeft(strings.TrimSpace(line), "-> "))
			}
		}

		h.t.Logf("CVGEN|%s|%s|%s", phase, cvOneLine(p.Statement, 110), strings.Join(scans, " ; "))
	}

	h.exec("RESET plan_cache_mode")
}

func cvOneLine(sql string, n int) string {
	flat := strings.Join(strings.Fields(sql), " ")
	if len(flat) > n {
		return flat[:n] + "…"
	}

	return flat
}

// optionB measures the audit's option B, the probe by time, with A in place: the service's statements as it writes
// them, only the probe swapped — proven to give the service's answer, key by key and field by field, then timed beside
// it.
func (h *cvHarness) optionB(
	window []*analytic_basev1.FilterItem,
	both []string,
	months []string,
	data func(uint64, analytic_basev1.GroupType, []string, []uint64) func() error,
) {
	t := h.t
	ctx := context.Background()
	phase := "A+B in place"

	h.covering(true)
	h.byTime(true)

	cases := []struct {
		name   string
		team   uint64
		group  analytic_basev1.GroupType
		keys   []string
		probes int
	}{
		{"root summary", san_auth.RootTeamID, lmSummary, nil, 2},
		{"root monthly/all", san_auth.RootTeamID, analytic_basev1.GroupType_GROUP_TYPE_MONTHLY, months, 1},
		{"warehouse summary", perfWarehouseBase + 1, lmSummary, nil, 2},
	}

	for _, c := range cases {
		var keys *analytic_basev1.MetricKeys
		if c.keys != nil {
			keys = lmDays(c.keys...)
		}

		h.probe.Reset()

		res, err := h.svc.MetricData(ctx, connect.NewRequest(lmRequest(c.team, c.group, window, keys, both...)))
		if err != nil {
			t.Fatal(err)
		}

		statements := h.reads()
		if len(statements) != 2 {
			t.Fatalf("%s ran %d statements, want 2", c.name, len(statements))
		}

		h.measure("b", phase, cvRead{"service " + c.name + " (A)", data(c.team, c.group, c.keys, nil)})

		for i, byID := range statements {
			metric := []string{"payable", "receivable"}[i]

			probes := strings.Count(byID, cvProbeByID)
			if probes != c.probes {
				t.Fatalf("%s %s: %d probes %q, want %d", c.name, metric, probes, cvProbeByID, c.probes)
			}

			byTime := strings.ReplaceAll(byID, cvProbeByID, cvProbeByTime)

			h.sameAsService(c.name+" "+metric, byTime, res.Msg, i, metric, c.keys)

			h.measureSQL("b", phase, c.name+" "+metric+" statement A (by id)", byID)
			h.measureSQL("b", phase, c.name+" "+metric+" statement B (by time)", byTime)

			if i == 0 {
				t.Logf("CVPLAN|b|%s|%s B\n%s", phase, c.name, h.explain(byTime, "ANALYZE, BUFFERS"))
			}
		}
	}

	h.byTime(false)
	h.covering(false)
}

// sameAsService proves option B's statement gives the service's answer: the same keys, and every field equal.
func (h *cvHarness) sameAsService(
	name, sql string,
	res *liabilityv1.MetricDataResponse,
	i int,
	metric string,
	keys []string,
) {
	t := h.t

	var rows []map[string]any

	err := h.quiet.
		Raw(sql).
		Scan(&rows).
		Error
	if err != nil {
		t.Fatalf("%s B: %v", name, err)
	}

	fieldsOf := func(row map[string]any) figures {
		return figures{
			opening: cvFloat(t, row[metric+"_opening"]),
			closing: cvFloat(t, row[metric+"_closing"]),
			change:  cvFloat(t, row[metric+"_change"]),
		}
	}

	compared, exact, worst := 0, 0, 0.0

	check := func(label string, got, want figures) {
		for _, pair := range [][2]float64{{got.opening, want.opening}, {got.closing, want.closing}, {got.change, want.change}} {
			compared++

			if pair[0] == pair[1] {
				exact++
			}

			worst = max(worst, cvAbs(pair[0]-pair[1]))

			if !san_money.Equal(pair[0], pair[1]) {
				t.Errorf("%s %s: B %v ≠ the service's %v", name, label, got, want)
			}
		}
	}

	if keys == nil {
		if len(rows) != 1 {
			t.Fatalf("%s B: %d rows, want the headline's 1", name, len(rows))
		}

		check("headline", fieldsOf(rows[0]), summaryOf(res, i))
	} else {
		items := len(res.GetMetricDatas()[i].GetPayableByDay().GetItems()) + len(res.GetMetricDatas()[i].GetReceivableByDay().GetItems())
		if len(rows) != items || items != len(keys) {
			t.Fatalf("%s B: %d rows, the service answered %d keys of %d asked", name, len(rows), items, len(keys))
		}

		for _, row := range rows {
			key, ok := row["key"].(time.Time)
			if !ok {
				t.Fatalf("%s B: key %T", name, row["key"])
			}

			day := key.Format("2006-01-02")
			check(day, fieldsOf(row), byDay(t, res, i, day))
		}
	}

	t.Logf("CVSAME|%s|%d rows|%d fields compared|%d bit-identical|max |Δ| %g", name, len(rows), compared, exact, worst)
}

func cvAbs(x float64) float64 {
	if x < 0 {
		return -x
	}

	return x
}

func cvFloat(t *testing.T, v any) float64 {
	t.Helper()

	switch x := v.(type) {
	case float64:
		return x
	case float32:
		return float64(x)
	case int64:
		return float64(x)
	case int32:
		return float64(x)
	case string:
		f, err := strconv.ParseFloat(x, 64)
		if err != nil {
			t.Fatal(err)
		}

		return f
	case []byte:
		f, err := strconv.ParseFloat(string(x), 64)
		if err != nil {
			t.Fatal(err)
		}

		return f
	}

	t.Fatalf("a figure of type %T", v)

	return 0
}

// ── the writers ──────────────────────────────────────────────────────────────────────────────────

// writersSection times every writer of liability_logs WITHOUT → WITH → WITH → WITHOUT the index under test (h.toggle),
// at the seeded volume: each phase one transaction, each pass a savepoint rolled back so every pass writes the same
// rows — the existing pairs' (a selling team and a warehouse of the seed), interleaved.
func (h *cvHarness) writersSection() {
	t := h.t
	ctx := context.Background()
	toggle, label := h.toggle, h.label

	sellingOf := func(k int) uint64 { return perfSellingBase + 1 + uint64(k%40) }
	warehouseOf := func(k int) uint64 { return perfWarehouseBase + 1 + uint64(k%25) }

	posting := func(k int, reversal bool) liability_v1.Posting {
		return liability_v1.Posting{
			DebtorTeamID:   sellingOf(k),
			CreditorTeamID: warehouseOf(k),
			Amount:         1000 + float64(k%97) + 0.5,
			SourceType:     liability_v1.SourceTypeIncidentalFee,
			SourceID:       950_000_000 + uint64(k),
			Reversal:       reversal,
			ActorID:        1,
		}
	}

	writers := []string{
		"PostEntry", "PostEntry reversal", "ChargeOrder (3 postings)", "ReverseOrder (a read + 3 reversals)",
		"ChargeRestockCourier", "ChargeTransferCourier", "LiabilityPaymentConfirm", "control: LiabilityPaymentRecord",
	}

	for i, on := range []bool{false, true, true, false} {
		phase := cvPhase(i, on, label)
		toggle(on)

		tx := h.quiet.Begin()
		if tx.Error != nil {
			t.Fatal(tx.Error)
		}

		db, probe := san_perf.Wrap(tx)
		svc := liability_v1.NewService(db, nil, nil, nil)

		walls := map[string][]time.Duration{}
		legs := map[string]int{}
		explained := map[string][]time.Duration{}

		// The control statement: moveBalance's upsert of liability_balances, which no index of liability_logs touches.
		const upsert = "control statement: the balance upsert"

		for range cvPasses {
			err := tx.SavePoint("cv_pass").Error
			if err != nil {
				t.Fatal(err)
			}

			sqls := map[string][]string{}

			timed := func(writer string, call func() error) {
				probe.Reset()

				started := time.Now()

				callErr := call()

				took := time.Since(started)

				if callErr != nil {
					t.Fatalf("%s %s: %v", phase, writer, callErr)
				}

				walls[writer] = append(walls[writer], took)

				// The statements, kept to be timed by the server (a sub-millisecond statement's client-side duration
				// is the host clock's tick, not the statement's).
				for _, q := range probe.Queries() {
					switch {
					case strings.HasPrefix(q.SQL, `INSERT INTO "liability_logs"`):
						legs[writer]++
						sqls[writer] = append(sqls[writer], q.SQL)
					case strings.Contains(q.SQL, "INSERT INTO liability_balances"):
						sqls[upsert] = append(sqls[upsert], q.SQL)
					}
				}
			}

			for k := range cvWrites {
				timed(writers[0], func() error {
					_, err := svc.PostEntry(ctx, nil, posting(k, false))

					return err
				})
			}

			for k := range cvWrites {
				timed(writers[1], func() error {
					_, err := svc.PostEntry(ctx, nil, posting(k, true))

					return err
				})
			}

			for k := range cvWrites {
				fee := 4500.0

				timed(writers[2], func() error {
					return svc.ChargeOrder(ctx, liability_v1.PlacedOrder{
						TeamID:      sellingOf(k),
						WarehouseID: warehouseOf(k),
						OrderID:     960_000_000 + uint64(k),
						Lines: []liability_v1.OrderLine{
							{OwningTeamID: sellingOf(k + 1), Quantity: 1, Total: 25_000},
							{OwningTeamID: sellingOf(k + 2), Quantity: 2, Total: 40_000},
						},
						WarehouseFee: &fee,
						ActorID:      1,
					})
				})
			}

			for k := range cvWrites {
				timed(writers[3], func() error {
					return svc.ReverseOrder(ctx, sellingOf(k), 960_000_000+uint64(k), 1, false)
				})
			}

			for k := range cvWrites {
				timed(writers[4], func() error {
					return svc.ChargeRestockCourier(ctx, liability_v1.CourierCharge{
						RestockID:     970_000_000 + uint64(k),
						SellingTeamID: sellingOf(k),
						WarehouseID:   warehouseOf(k),
						Amount:        15_000,
						ActorID:       1,
					})
				})
			}

			for k := range cvWrites {
				timed(writers[5], func() error {
					return svc.ChargeTransferCourier(ctx, liability_v1.TransferCourierCharge{
						TransferID:    975_000_000 + uint64(k),
						SellingTeamID: sellingOf(k),
						WarehouseID:   warehouseOf(k),
						Amount:        12_000,
						ActorID:       1,
					})
				})
			}

			for k := range cvWrites {
				// Only the team that owes records a payment: a debt first (not timed).
				_, err = svc.PostEntry(ctx, nil, liability_v1.Posting{
					DebtorTeamID:   sellingOf(k),
					CreditorTeamID: warehouseOf(k),
					Amount:         5_000_000,
					SourceType:     liability_v1.SourceTypeIncidentalFee,
					SourceID:       980_000_000 + uint64(k),
					ActorID:        1,
				})
				if err != nil {
					t.Fatal(err)
				}

				var paymentID uint64

				timed(writers[7], func() error {
					res, recordErr := svc.LiabilityPaymentRecord(ctx, connect.NewRequest(&liabilityv1.LiabilityPaymentRecordRequest{
						TeamId:         sellingOf(k),
						CreditorTeamId: warehouseOf(k),
						Amount:         1000,
					}))
					if recordErr == nil {
						paymentID = res.Msg.GetPayment().GetId()
					}

					return recordErr
				})

				timed(writers[6], func() error {
					_, confirmErr := svc.LiabilityPaymentConfirm(ctx, connect.NewRequest(&liabilityv1.LiabilityPaymentConfirmRequest{
						TeamId:    warehouseOf(k),
						PaymentId: paymentID,
					}))

					return confirmErr
				})
			}

			err = tx.RollbackTo("cv_pass").Error
			if err != nil {
				t.Fatal(err)
			}

			// The INSERT alone, as the server times it: each captured leg written again under EXPLAIN ANALYZE, inside
			// a savepoint rolled back at once — the pass's rows are gone, so it meets the same index state.
			plain := tx.Session(&gorm.Session{Logger: logger.Discard})

			for writer, statements := range sqls {
				for _, sql := range statements[:min(len(statements), 60)] {
					err = plain.SavePoint("cv_insert").Error
					if err != nil {
						t.Fatal(err)
					}

					var lines []string

					err = plain.
						Raw("EXPLAIN (ANALYZE) " + sql).
						Scan(&lines).
						Error
					if err != nil {
						t.Fatalf("explain %s: %v\n%s", writer, err, sql)
					}

					explained[writer] = append(explained[writer],
						time.Duration(cvExecMS(t, strings.Join(lines, "\n"))*float64(time.Millisecond)))

					err = plain.RollbackTo("cv_insert").Error
					if err != nil {
						t.Fatal(err)
					}
				}
			}
		}

		err := tx.Rollback().Error
		if err != nil {
			t.Fatal(err)
		}

		for _, writer := range append(writers, upsert) {
			t.Logf("CVW|%s|%s|call=%.0f|insert exec=%.1f|calls=%d|legs=%d|explained=%d", phase, writer,
				cvMicros(walls[writer]), cvMicros(explained[writer]), len(walls[writer]), legs[writer],
				len(explained[writer]))
		}
	}

	toggle(false)
}
