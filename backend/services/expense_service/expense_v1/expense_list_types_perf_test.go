//go:build perfaudit

// Performance audit for ExpenseList with the expense types (the audit-rpc-performance skill): the screen's month read
// with no filter, a group (kind) and one type, and the all-time type read, on a busy team three years deep — 50 rows a
// day, 2024-01-01 to 2026-12-31, the 18 types and the old untyped rows in turn — among nine more teams as deep (548 000
// rows). Then the same reads with a candidate index on (team_id, type, occurred_at DESC, id DESC), created in the test's
// transaction, to see whether a pure index would gain anything (a-pure-index-is-added-without-asking: only with a
// measured gain).
//
// Biaya's list shape (#460) adds TestPerf_ExpenseListShape — the paying account and the note search (an expense with its
// corrections) over a month and all time, under a custom and a generic plan, before and after expense 00010's index and
// beside the candidates not added — and TestPerf_ExpenseListShapeWriters, every writer of the table with and without it
// (audits/services/expense_service/performances/ExpenseList.md).
//
//	go test -tags perfaudit -p 1 -run TestPerf_ExpenseListTypes -v ./backend/services/expense_service/expense_v1/
package expense_v1_test

import (
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
)

// seedExpenseTypeVolume writes 54 800 rows per team: type g % 19 (0 = an old untyped row, kind OPERATIONAL) with its
// group as the kind — the fixed table's groups, as numbers. The notes are ten everyday phrases with a number (so a word
// matches a tenth of the rows), the paying account one of three, and every 25th expense carries a correction (its
// expense's day, kind, type, shop and account, a note of its own) — Biaya's search and account filter (#460) read them.
func seedExpenseTypeVolume(t *testing.T, db *gorm.DB) {
	t.Helper()

	for team := teamA; team < teamA+10; team++ {
		err := db.Exec(`
INSERT INTO expense_records (team_id, shop_id, kind, type, amount, occurred_at, note, created_by, finance_account_id)
SELECT ?, CASE WHEN g % 19 = 1 THEN 77 ELSE 0 END,
       CASE WHEN g % 19 = 0 THEN 3 WHEN g % 19 <= 2 THEN 1 WHEN g % 19 <= 5 THEN 2 WHEN g % 19 <= 12 THEN 3 ELSE 4 END,
       g % 19, 1000 + (g % 997) + 0.25, DATE '2024-01-01' + (g / 50),
       (ARRAY['Listrik PLN bulan ini', 'Gaji pokok karyawan', 'Iklan Shopee toko', 'Sewa gudang', 'Bensin kurir',
              'Paket data internet', 'Makan siang tim', 'Perbaikan rak', 'Biaya admin bank', 'Lakban dan kardus'])[g % 10 + 1]
         || ' ' || g,
       1, (ARRAY[?, ?, 12]::bigint[])[g % 3 + 1]
FROM generate_series(0, 54799) AS g`, team, payingAccount, plainAccount).Error
		if err != nil {
			t.Fatalf("seed: %v", err)
		}

		err = db.Exec(`
INSERT INTO expense_records (team_id, shop_id, kind, type, amount, occurred_at, note, created_by, finance_account_id, adjusts_expense_id)
SELECT team_id, shop_id, kind, type, -1, occurred_at, 'koreksi nota ' || id, 1, finance_account_id, id
FROM expense_records WHERE team_id = ? AND adjusts_expense_id = 0 AND id % 25 = 0`, team).Error
		if err != nil {
			t.Fatalf("seed corrections: %v", err)
		}
	}

	err := db.Exec(`ANALYZE expense_records`).Error
	if err != nil {
		t.Fatal(err)
	}
}

type expenseListTypeCase struct {
	name   string
	filter *expensev1.ExpenseListFilter
}

var expenseListTypeCases = []expenseListTypeCase{
	{"a month, everything", &expensev1.ExpenseListFilter{From: "2026-11-01", To: "2026-11-30"}},
	{"a month, one group", &expensev1.ExpenseListFilter{From: "2026-11-01", To: "2026-11-30", Kind: expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL}},
	{"a month, one type", &expensev1.ExpenseListFilter{
		From: "2026-11-01", To: "2026-11-30", Kind: expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL,
		Type: expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY,
	}},
	{"all time, one type", &expensev1.ExpenseListFilter{Type: expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY}},
}

// expenseListShapeCases are Biaya's list-shape reads (#460, the-expenses-list-takes-the-list-shape): the paying account
// and the note search — an expense with its corrections — over a month and over all time.
var expenseListShapeCases = []expenseListTypeCase{
	// The control — today's month read, no new filter: what the plan modes cost without the account or the search.
	{"a month, everything (control)", &expensev1.ExpenseListFilter{From: "2026-11-01", To: "2026-11-30"}},
	{"a month, one account", &expensev1.ExpenseListFilter{From: "2026-11-01", To: "2026-11-30", FinanceAccountId: plainAccount}},
	{"all time, one account", &expensev1.ExpenseListFilter{FinanceAccountId: plainAccount}},
	{"a month, a search", &expensev1.ExpenseListFilter{From: "2026-11-01", To: "2026-11-30", Search: "listrik"}},
	{"a month, a search only corrections hold", &expensev1.ExpenseListFilter{From: "2026-11-01", To: "2026-11-30", Search: "koreksi"}},
	{"a month, a search and a group", &expensev1.ExpenseListFilter{
		From: "2026-11-01", To: "2026-11-30", Search: "listrik", Kind: expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL,
	}},
	{"all time, a search", &expensev1.ExpenseListFilter{Search: "listrik"}},
	{"all time, a search nothing matches", &expensev1.ExpenseListFilter{Search: "tidak ada catatan seperti ini"}},
}

func runExpenseListTypeCases(t *testing.T, label string, base *gorm.DB, svc *expense_v1.Service, probe *san_perf.Probe, explain bool) {
	t.Helper()

	runExpenseListCases(t, label, base, svc, probe, expenseListTypeCases, explain)
}

// runExpenseListCases times each case 7 times (the median) and, with explain, EXPLAINs the last run's SELECTs.
func runExpenseListCases(
	t *testing.T,
	label string,
	base *gorm.DB,
	svc *expense_v1.Service,
	probe *san_perf.Probe,
	cases []expenseListTypeCase,
	explain bool,
) {
	t.Helper()

	for _, c := range cases {
		walls := []time.Duration{}
		rows := 0

		for range 7 {
			probe.Reset()

			wall, _ := probe.Measure(func() {
				res, err := svc.ExpenseList(t.Context(), connect.NewRequest(&expensev1.ExpenseListRequest{
					TeamId: teamA, Filter: c.filter, Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
				}))
				if err != nil {
					t.Fatalf("%s: %v", c.name, err)
				}

				rows = len(res.Msg.GetIds())
			})

			walls = append(walls, wall)
		}

		t.Logf("PERF ExpenseList [%s] %s: median=%v queries=%d rows=%d", label, c.name, san_perf.Median(walls), probe.Count(), rows)

		if !explain {
			continue
		}

		for _, q := range probe.Queries() {
			if strings.HasPrefix(q.SQL, "SAVEPOINT") || strings.HasPrefix(q.SQL, "RELEASE") {
				continue
			}

			t.Logf("  %s  %s", q.Duration, q.SQL)
			san_perf.Explain(t, base, q.SQL)
		}
	}
}

func TestPerf_ExpenseListTypes(t *testing.T) {
	base := san_testdb.DB(t)
	seedExpenseTypeVolume(t, base)

	db, probe := san_perf.Wrap(base)
	svc := newService(t, db)

	runExpenseListTypeCases(t, "today's indexes", base, svc, probe, true)

	// The candidate — a pure index, measured, never kept by this test (the transaction rolls back).
	err := base.Exec(`CREATE INDEX perf_expense_records_team_type_idx ON expense_records (team_id, type, occurred_at DESC, id DESC)`).Error
	if err != nil {
		t.Fatal(err)
	}

	err = base.Exec(`ANALYZE expense_records`).Error
	if err != nil {
		t.Fatal(err)
	}

	runExpenseListTypeCases(t, "with (team_id, type, occurred_at)", base, svc, probe, false)
}

// The indexes Biaya's list shape could use (a-pure-index-is-added-without-asking: only with a measured gain). 00010's
// index exists in the schema, so each test DROPs it inside its transaction for the BEFORE side and creates every
// candidate there too — nothing is kept (the transaction rolls back).
const (
	// 00010 — the expense a row belongs to, per team: what the note search's `IN (…)` matches on (expenseOfRow).
	shapeExpenseIndex = `CREATE INDEX expense_records_team_expense_idx ON expense_records
		 (team_id, (CASE WHEN adjusts_expense_id > 0 THEN adjusts_expense_id ELSE id END))`
	shapeExpenseDrop = `DROP INDEX expense_records_team_expense_idx`
	// Not added: the paying account, in the list's order.
	shapeAccountIndex = `CREATE INDEX perf_expense_records_team_account_idx ON expense_records
		 (team_id, finance_account_id, occurred_at DESC, id DESC)`
	shapeAccountDrop = `DROP INDEX perf_expense_records_team_account_idx`
	// Not added: the words of the note — needs pg_trgm, which warehouse_test holds from other services' migrations.
	shapeTrigramIndex = `CREATE INDEX perf_expense_records_note_trgm_idx ON expense_records USING gin (note gin_trgm_ops)`
	shapeTrigramDrop  = `DROP INDEX perf_expense_records_note_trgm_idx`
)

type shapeCandidate struct {
	label  string
	create []string
	drop   []string
}

var shapeCandidates = []shapeCandidate{
	{"with 00010 (team_id, expense of the row)", []string{shapeExpenseIndex}, []string{shapeExpenseDrop}},
	{"with a trigram GIN on note", []string{shapeTrigramIndex}, []string{shapeTrigramDrop}},
	{"with (team_id, finance_account_id, occurred_at)", []string{shapeAccountIndex}, []string{shapeAccountDrop}},
	{"with 00010 and the account index", []string{shapeExpenseIndex, shapeAccountIndex}, []string{shapeExpenseDrop, shapeAccountDrop}},
}

func shapeExec(t *testing.T, base *gorm.DB, statements ...string) {
	t.Helper()

	for _, sql := range statements {
		err := base.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
}

// runShapeModes runs the shape cases under a custom plan and under the generic plan pgx's prepared statements reach
// after five runs (a custom plan's win can vanish there).
func runShapeModes(t *testing.T, label string, base *gorm.DB, svc *expense_v1.Service, probe *san_perf.Probe, explain bool) {
	t.Helper()

	for _, mode := range []string{"force_custom_plan", "force_generic_plan"} {
		shapeExec(t, base, "SET LOCAL plan_cache_mode = "+mode)

		runExpenseListCases(t, label+", "+mode, base, svc, probe, expenseListShapeCases, explain && mode == "force_custom_plan")
	}

	shapeExec(t, base, "SET LOCAL plan_cache_mode = auto")
}

// Biaya's list shape (#460): the account and search reads at volume — before 00010, each candidate, then before again
// (old, new, new, old on one seed: the first pass after the seed is the coldest). VACUUM expense_records on
// warehouse_test before a run you quote — every earlier run's rolled-back seed sits there as dead rows.
//
//	go test -count=1 -tags perfaudit -p 1 -run 'TestPerf_ExpenseListShape$' -v ./backend/services/expense_service/expense_v1/
func TestPerf_ExpenseListShape(t *testing.T) {
	base := san_testdb.DB(t)
	seedExpenseTypeVolume(t, base)
	shapeExec(t, base, shapeExpenseDrop, `ANALYZE expense_records`)

	db, probe := san_perf.Wrap(base)
	svc := newService(t, db)

	runShapeModes(t, "warm-up", base, svc, probe, false)
	runShapeModes(t, "before 00010", base, svc, probe, true)

	for _, c := range shapeCandidates {
		shapeExec(t, base, c.create...)
		shapeExec(t, base, `ANALYZE expense_records`)

		runShapeModes(t, c.label, base, svc, probe, true)

		shapeExec(t, base, c.drop...)
	}

	shapeExec(t, base, `ANALYZE expense_records`)
	runShapeModes(t, "before 00010, again", base, svc, probe, false)
}

// Every writer of expense_records — ExpenseCreate, ExpenseAdjust and the account page's capital (CapitalFromAccount) —
// timed without and with 00010's index, in one process on one seed (old, new, new, old): an index is weighed against
// what it costs each write.
//
//	go test -count=1 -tags perfaudit -p 1 -run TestPerf_ExpenseListShapeWriters -v ./backend/services/expense_service/expense_v1/
func TestPerf_ExpenseListShapeWriters(t *testing.T) {
	base := san_testdb.DB(t)
	seedExpenseTypeVolume(t, base)
	shapeExec(t, base, shapeExpenseDrop, `ANALYZE expense_records`)

	db, probe := san_perf.Wrap(base)
	svc := newService(t, db)
	ctx := t.Context()
	logID := uint64(9_100_000)

	writers := func(label string) {
		var last uint64

		calls := []struct {
			name string
			call func() error
		}{
			{"ExpenseCreate", func() error {
				res, err := svc.ExpenseCreate(ctx, connect.NewRequest(&expensev1.ExpenseCreateRequest{
					TeamId: teamA, Kind: expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL, Type: expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY,
					Amount: 250_000, OccurredAt: "2026-11-10", FinanceAccountId: payingAccount, Note: "Listrik PLN",
				}))
				if err == nil {
					last = res.Msg.GetExpense().GetId()
				}

				return err
			}},
			{"ExpenseAdjust", func() error {
				_, err := svc.ExpenseAdjust(ctx, connect.NewRequest(&expensev1.ExpenseAdjustRequest{
					TeamId: teamA, ExpenseId: last, Amount: -1_000, Note: "koreksi",
				}))

				return err
			}},
			{"CapitalFromAccount", func() error {
				logID++

				return svc.CapitalFromAccountHandler()(ctx, capitalEvent(logID, teamA, payingAccount, 50_000, "2026-11-10", "setor", false))
			}},
		}

		for _, c := range calls {
			walls := make([]time.Duration, 0, 15)

			for range 15 {
				probe.Reset()

				var err error

				wall, _ := probe.Measure(func() { err = c.call() })
				if err != nil {
					t.Fatalf("%s: %v", c.name, err)
				}

				walls = append(walls, wall)
			}

			t.Logf("PERF writer [%s] %s: median=%v queries=%d", label, c.name, san_perf.Median(walls), probe.Count())
		}
	}

	writers("warm-up")
	writers("without")

	shapeExec(t, base, shapeExpenseIndex, `ANALYZE expense_records`)
	writers("with 00010")
	writers("with 00010, again")

	shapeExec(t, base, shapeExpenseDrop)
	writers("without, again")

	// The account candidate too, beside 00010 — the most a write would pay if it were added.
	shapeExec(t, base, shapeExpenseIndex, shapeAccountIndex, `ANALYZE expense_records`)
	writers("with 00010 and the account index")
}
