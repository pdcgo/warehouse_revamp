package expense_v1_test

import (
	"context"
	"slices"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_service_models"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
)

// Biaya's list shape (the-expenses-list-takes-the-list-shape, backlog #460): ExpenseList's paying-account filter, its
// note search, its totals over every filter but Jenis, and skip_totals. Helpers here are prefixed `lf` — the package's
// test files share one namespace.

// lfTeamB is another selling team — its rows must never reach team A's list, whatever they match.
const lfTeamB uint64 = 3

// lfRecord enters one typed expense of a team, paid from an account, with a note.
func lfRecord(
	t *testing.T,
	svc *expense_v1.Service,
	team uint64,
	typ expensev1.ExpenseType,
	amount float64,
	on string,
	account uint64,
	note string,
) uint64 {
	t.Helper()

	kind := kindOfType(typ)

	res, err := svc.ExpenseCreate(context.Background(), connect.NewRequest(&expensev1.ExpenseCreateRequest{
		TeamId: team, Kind: kind, Type: typ, Amount: amount, OccurredAt: on, ShopId: shopFor(kind),
		FinanceAccountId: account, Note: note,
	}))
	if err != nil {
		t.Fatalf("ExpenseCreate(%v, %v, %s): %v", typ, amount, on, err)
	}

	return res.Msg.GetExpense().GetId()
}

// kindOfType is the group a helper's type sits under — only the few types these tests use.
func kindOfType(typ expensev1.ExpenseType) expensev1.ExpenseKind {
	switch typ {
	case expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE:
		return expensev1.ExpenseKind_EXPENSE_KIND_ADS
	case expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY:
		return expensev1.ExpenseKind_EXPENSE_KIND_PAYROLL
	case expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, expensev1.ExpenseType_EXPENSE_TYPE_INTERNET:
		return expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL
	default:
		return expensev1.ExpenseKind_EXPENSE_KIND_OTHER
	}
}

// lfAdjust corrects one of team A's expenses by a signed amount, with the corrector's own note.
func lfAdjust(t *testing.T, svc *expense_v1.Service, expenseID uint64, amount float64, note string) uint64 {
	t.Helper()

	res, err := svc.ExpenseAdjust(context.Background(), connect.NewRequest(&expensev1.ExpenseAdjustRequest{
		TeamId: teamA, ExpenseId: expenseID, Amount: amount, Note: note,
	}))
	if err != nil {
		t.Fatalf("ExpenseAdjust(%v, %v): %v", expenseID, amount, err)
	}

	return res.Msg.GetAdjustment().GetId()
}

// lfOld writes an expense from before *Paid from* — no account (finance_account_id 0), as the old rows hold.
func lfOld(t *testing.T, db *gorm.DB, amount float64, on, note string) uint64 {
	t.Helper()

	old := expense_service_models.ExpenseRecord{
		TeamID: teamA, Kind: int32(expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL), Amount: amount,
		OccurredAt: mustDay(on), Note: note,
	}

	err := db.Create(&old).Error
	if err != nil {
		t.Fatal(err)
	}

	return old.ID
}

// lfJuly is team A's July with a filter's own fields on top.
func lfJuly(f *expensev1.ExpenseListFilter) *expensev1.ExpenseListFilter {
	f.From = "2026-07-01"
	f.To = "2026-07-31"

	return f
}

// lfList is ExpenseList over team A with a filter, one page of 50.
func lfList(t *testing.T, svc *expense_v1.Service, f *expensev1.ExpenseListFilter) *expensev1.ExpenseListResponse {
	t.Helper()

	return list(t, svc, &expensev1.ExpenseListRequest{TeamId: teamA, Filter: f, Page: page1()})
}

// lfIDs is a response's row ids, sorted — the set the filter chose.
func lfIDs(res *expensev1.ExpenseListResponse) []uint64 {
	ids := slices.Clone(res.GetIds())
	slices.Sort(ids)

	return ids
}

func lfSorted(ids ...uint64) []uint64 {
	out := slices.Clone(ids)
	slices.Sort(out)

	return out
}

// RULE 1 — DIBAYAR DARI (the paying account): an account picked lists the rows it paid, and a correction carries its
// expense's account (a-correction-follows-the-expenses-account), so the mistake and its correction come together. No
// account (0) is every row — an old expense from before *Paid from* holds none and is found ONLY then. The totals follow
// the account (it is not Jenis), and another team's row paid from the same account id never leaks.
func TestExpenseList_FinanceAccountFilterListsWhatItPaidWithItsCorrections(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	electricity := lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 1_000_000, "2026-07-03", payingAccount, "PLN")
	correction := lfAdjust(t, svc, electricity, -200_000, "the invoice says 800.000")
	salary := lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, 3_000_000, "2026-07-05", plainAccount, "July salary")
	old := lfOld(t, db, 500_000, "2026-07-07", "before Paid from")

	// Another team's expense, paid from an account the fake answers with the same id — the team scope keeps it out.
	lfRecord(t, svc, lfTeamB, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 9_000_000, "2026-07-03", payingAccount, "PLN")

	cases := []struct {
		name    string
		account uint64
		rows    []uint64
		total   float64
	}{
		{"the account that paid the electricity: the expense and its correction", payingAccount, lfSorted(electricity, correction), 800_000},
		{"the account that paid the salary", plainAccount, lfSorted(salary), 3_000_000},
		{"no account: every row, the account-less old one included", 0, lfSorted(electricity, correction, salary, old), 4_300_000},
		{"an account that paid nothing", archivedAccount, []uint64{}, 0},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			res := lfList(t, svc, lfJuly(&expensev1.ExpenseListFilter{FinanceAccountId: c.account}))

			if got := lfIDs(res); !slices.Equal(got, c.rows) {
				t.Fatalf("rows %v, want %v", got, c.rows)
			}

			if n := res.GetPageInfo().GetTotalItems(); n != uint64(len(c.rows)) {
				t.Fatalf("page_info total = %d, want %d", n, len(c.rows))
			}

			if got := res.GetTotals().GetTotal(); got != c.total {
				t.Fatalf("totals = %v, want %v — the account moves the card strip", got, c.total)
			}
		})
	}

	// The old account-less expense is never under an account — any account picked leaves it out.
	for _, account := range []uint64{payingAccount, plainAccount} {
		res := lfList(t, svc, lfJuly(&expensev1.ExpenseListFilter{FinanceAccountId: account}))
		if slices.Contains(res.GetIds(), old) {
			t.Fatalf("the old expense with no account was listed under account %d", account)
		}
	}
}

// RULE 2 — THE NOTE SEARCH: trimmed, case-insensitive words in the note, `%` / `_` / `\` taken literally; an expense
// and its corrections MATCH TOGETHER — words in the expense's note OR in any correction's note bring the expense AND
// every correction of it (README row 13: *electricity* brings #503 and its correction #504, whose own note says *The
// invoice says 850.000*). Only the team's rows in the period; whitespace alone is no filter; the totals follow it.
func TestExpenseList_NoteSearchMatchesAnExpenseWithItsCorrections(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	// The expense's own note matches; its correction's does not — the correction comes anyway.
	bill := lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 900_000, "2026-07-03", payingAccount, "PLN Electricity, July")
	billFix := lfAdjust(t, svc, bill, -50_000, "The invoice says 850.000")

	// Only a correction's note matches — it brings its expense and the expense's OTHER correction.
	rent := lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_INTERNET, 2_000_000, "2026-07-04", payingAccount, "Office rent")
	rentFix := lfAdjust(t, svc, rent, -300_000, "the ELECTRICITY share taken out")
	rentTypo := lfAdjust(t, svc, rent, -100_000, "typo")

	// No match.
	lunch := lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_OUT, 150_000, "2026-07-05", payingAccount, "Team lunch")

	// Literal wildcards and a backslash.
	percent := lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_OUT, 10_000, "2026-07-06", payingAccount, "discount 100% off")
	underscore := lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_OUT, 20_000, "2026-07-06", payingAccount, "ref_no 12")
	backslash := lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_OUT, 40_000, "2026-07-06", payingAccount, `path C:\nota`)

	// Out of scope: the same words in June, and in another team's July.
	lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 700_000, "2026-06-03", payingAccount, "PLN electricity, June")
	lfRecord(t, svc, lfTeamB, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 5_000_000, "2026-07-03", payingAccount, "electricity")

	july := lfSorted(bill, billFix, rent, rentFix, rentTypo, lunch, percent, underscore, backslash)
	electricity := lfSorted(bill, billFix, rent, rentFix, rentTypo)

	cases := []struct {
		name   string
		search string
		rows   []uint64
		total  float64
	}{
		{"words in the expense's note or a correction's bring each expense with every correction", "electricity", electricity, 850_000 + 1_600_000},
		{"case-insensitive", "eLeCtRiCiTy", electricity, 2_450_000},
		{"trimmed", "  electricity \t", electricity, 2_450_000},
		{"a correction's note alone brings its expense", "invoice says", lfSorted(bill, billFix), 850_000},
		{"words in no note", "warehouse lease", []uint64{}, 0},
		{"whitespace alone is no filter", "   ", july, 2_670_000},
		{"empty is no filter", "", july, 2_670_000},
		{"a percent sign is a percent sign", "%", lfSorted(percent), 10_000},
		{"an underscore is an underscore", "_", lfSorted(underscore), 20_000},
		{"a backslash is a backslash", `\`, lfSorted(backslash), 40_000},
		{"a wildcard inside words is literal too", "100%", lfSorted(percent), 10_000},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			res := lfList(t, svc, lfJuly(&expensev1.ExpenseListFilter{Search: c.search}))

			if got := lfIDs(res); !slices.Equal(got, c.rows) {
				t.Fatalf("rows %v, want %v", got, c.rows)
			}

			if got := res.GetTotals().GetTotal(); got != c.total {
				t.Fatalf("totals = %v, want %v — the search moves the card strip", got, c.total)
			}
		})
	}

	// A page smaller than the data: the page holds one row, page_info and the totals the whole match.
	res := list(t, svc, &expensev1.ExpenseListRequest{
		TeamId: teamA,
		Filter: lfJuly(&expensev1.ExpenseListFilter{Search: "electricity"}),
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 1},
	})

	if n := len(res.GetIds()); n != 1 {
		t.Fatalf("the page holds %d rows, want 1", n)
	}

	if n := res.GetPageInfo().GetTotalItems(); n != 5 {
		t.Fatalf("page_info total = %d, want the 5 matched rows", n)
	}

	if got := res.GetTotals().GetTotal(); got != 2_450_000 {
		t.Fatalf("totals = %v, want 2.450.000 — the whole match, never the page", got)
	}

	// All time (no period): June's matching expense joins; another team's never does.
	all := lfList(t, svc, &expensev1.ExpenseListFilter{Search: "electricity"})
	if n := len(all.GetIds()); n != 6 {
		t.Fatalf("all time lists %d rows, want July's 5 and June's expense", n)
	}

	if got := all.GetTotals().GetTotal(); got != 2_450_000+700_000 {
		t.Fatalf("all-time totals = %v, want 3.150.000 — another team's 5.000.000 must not count", got)
	}
}

// RULE 3 — THE TOTALS COUNT EVERY FILTER BUT JENIS (the-expenses-list-takes-the-list-shape, README point 5): the rows and
// page_info follow the group or type picked; the card strip keeps every group's figure — the chosen group's is
// by_kind[kind], a type's by_type[type]. The period, the account, the shop and the search DO move the totals.
// ExpenseDaily's footer is unchanged: it still follows its kind.
func TestExpenseList_TotalsCountEveryFilterButJenis(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	ads := lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, 2_000_000, "2026-07-03", payingAccount, "Shopee ads")
	lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, 12_000_000, "2026-07-05", payingAccount, "July salary")
	power := lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 1_000_000, "2026-07-09", plainAccount, "electricity")
	powerFix := lfAdjust(t, svc, power, -100_000, "typo")
	lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, 11_000_000, "2026-06-05", payingAccount, "June salary")

	july := lfList(t, svc, lfJuly(&expensev1.ExpenseListFilter{}))
	if got := july.GetTotals().GetTotal(); got != 14_900_000 {
		t.Fatalf("July = %v, want 14.900.000", got)
	}

	kOps := int32(expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL)
	kAds := int32(expensev1.ExpenseKind_EXPENSE_KIND_ADS)
	kPay := int32(expensev1.ExpenseKind_EXPENSE_KIND_PAYROLL)

	// Jenis narrows the rows and page_info, never the strip: every group keeps its figure.
	jenis := []struct {
		name string
		f    *expensev1.ExpenseListFilter
		rows []uint64
		own  func(*expensev1.ExpenseTotals) float64
		want float64
	}{
		{"a group", &expensev1.ExpenseListFilter{Kind: expensev1.ExpenseKind_EXPENSE_KIND_ADS}, lfSorted(ads),
			func(x *expensev1.ExpenseTotals) float64 { return x.GetByKind()[kAds] }, 2_000_000},
		{"a group with a correction", &expensev1.ExpenseListFilter{Kind: expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL}, lfSorted(power, powerFix),
			func(x *expensev1.ExpenseTotals) float64 { return x.GetByKind()[kOps] }, 900_000},
		{"one type", &expensev1.ExpenseListFilter{
			Kind: expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL, Type: expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY,
		}, lfSorted(power, powerFix),
			func(x *expensev1.ExpenseTotals) float64 {
				return x.GetByType()[int32(expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY)]
			}, 900_000},
		{"a type with no rows", &expensev1.ExpenseListFilter{Type: expensev1.ExpenseType_EXPENSE_TYPE_INTERNET}, []uint64{},
			func(x *expensev1.ExpenseTotals) float64 {
				return x.GetByType()[int32(expensev1.ExpenseType_EXPENSE_TYPE_INTERNET)]
			}, 0},
	}

	for _, c := range jenis {
		t.Run("jenis: "+c.name, func(t *testing.T) {
			res := lfList(t, svc, lfJuly(c.f))

			if got := lfIDs(res); !slices.Equal(got, c.rows) {
				t.Fatalf("rows %v, want %v — the rows follow Jenis", got, c.rows)
			}

			if n := res.GetPageInfo().GetTotalItems(); n != uint64(len(c.rows)) {
				t.Fatalf("page_info total = %d, want %d — page_info follows Jenis", n, len(c.rows))
			}

			if !proto.Equal(res.GetTotals(), july.GetTotals()) {
				t.Fatalf("totals %v, want July's whole strip %v — Jenis never moves the cards", res.GetTotals(), july.GetTotals())
			}

			if got := c.own(res.GetTotals()); got != c.want {
				t.Fatalf("the chosen figure = %v, want %v", got, c.want)
			}
		})
	}

	// Every other filter moves the strip.
	moves := []struct {
		name  string
		f     *expensev1.ExpenseListFilter
		total float64
		kinds map[int32]float64
	}{
		{"the account", &expensev1.ExpenseListFilter{FinanceAccountId: plainAccount}, 900_000, map[int32]float64{kOps: 900_000}},
		{"the shop", &expensev1.ExpenseListFilter{ShopId: adsShop}, 2_000_000, map[int32]float64{kAds: 2_000_000}},
		{"the search", &expensev1.ExpenseListFilter{Search: "salary"}, 12_000_000, map[int32]float64{kPay: 12_000_000}},
		// Jenis beside the account: the rows are the payroll paid from it (none), the strip the account's.
		{"the account under a group", &expensev1.ExpenseListFilter{
			FinanceAccountId: plainAccount, Kind: expensev1.ExpenseKind_EXPENSE_KIND_PAYROLL,
		}, 900_000, map[int32]float64{kOps: 900_000}},
	}

	for _, c := range moves {
		t.Run("moves: "+c.name, func(t *testing.T) {
			got := lfList(t, svc, lfJuly(c.f)).GetTotals()

			if got.GetTotal() != c.total {
				t.Fatalf("total = %v, want %v", got.GetTotal(), c.total)
			}

			sameFigures(t, "by_kind", got.GetByKind(), c.kinds)
		})
	}

	// The period moves it too: all time adds June's salary.
	if got := lfList(t, svc, &expensev1.ExpenseListFilter{Kind: expensev1.ExpenseKind_EXPENSE_KIND_ADS}).GetTotals().GetTotal(); got != 25_900_000 {
		t.Fatalf("all time under Iklan = %v, want 25.900.000 — every group, every month", got)
	}

	// A page smaller than the data, under a group: one row on the page, the strip the whole month.
	res := list(t, svc, &expensev1.ExpenseListRequest{
		TeamId: teamA,
		Filter: lfJuly(&expensev1.ExpenseListFilter{Kind: expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL}),
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 1},
	})

	if len(res.GetIds()) != 1 || res.GetPageInfo().GetTotalItems() != 2 || res.GetTotals().GetTotal() != 14_900_000 {
		t.Fatalf("a 1-row page under Operasional: %d rows of %d, total %v — want 1 of 2, 14.900.000",
			len(res.GetIds()), res.GetPageInfo().GetTotalItems(), res.GetTotals().GetTotal())
	}

	// ExpenseDaily is unchanged: its footer still follows its kind (it must equal its buckets).
	days := period("2026-07-01", "2026-07-31")
	days.Kind = expensev1.ExpenseKind_EXPENSE_KIND_ADS

	if got := daily(t, svc, days).GetTotals().GetTotal(); got != 2_000_000 {
		t.Fatalf("ExpenseDaily's Iklan footer = %v, want 2.000.000 — the statement's footer follows its kind", got)
	}
}

// RULE 4 — SKIP_TOTALS: the answer carries no totals at all (nil — a phone with its statistics shut, the export walking
// the pages); the rows and page_info are the same as without it.
func TestExpenseList_SkipTotalsLeavesTheTotalsOut(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 1_000_000, "2026-07-03", payingAccount, "PLN")
	lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, 3_000_000, "2026-07-05", plainAccount, "salary")
	lfRecord(t, svc, teamA, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_OUT, 50_000, "2026-07-06", payingAccount, "stamps")

	for _, f := range []*expensev1.ExpenseListFilter{
		lfJuly(&expensev1.ExpenseListFilter{}),
		lfJuly(&expensev1.ExpenseListFilter{Kind: expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL}),
		lfJuly(&expensev1.ExpenseListFilter{Search: "nothing matches this"}),
	} {
		ask := func(skip bool) *expensev1.ExpenseListResponse {
			return list(t, svc, &expensev1.ExpenseListRequest{
				TeamId: teamA, Filter: f, SkipTotals: skip, Page: &commonv1.CommonPagination{Page: 1, Limit: 2},
			})
		}

		with := ask(false)
		without := ask(true)

		if with.GetTotals() == nil {
			t.Fatalf("%v: no totals without skip_totals", f)
		}

		if without.Totals != nil {
			t.Fatalf("%v: skip_totals still carried totals %v", f, without.GetTotals())
		}

		if !slices.Equal(with.GetIds(), without.GetIds()) || !proto.Equal(with.GetPageInfo(), without.GetPageInfo()) {
			t.Fatalf("%v: skip_totals moved the rows or the pager: %v %v vs %v %v", f,
				with.GetIds(), with.GetPageInfo(), without.GetIds(), without.GetPageInfo())
		}

		if !proto.Equal(&expensev1.ExpenseListResponse{Items: with.GetItems()}, &expensev1.ExpenseListResponse{Items: without.GetItems()}) {
			t.Fatalf("%v: skip_totals changed the rows' contents", f)
		}
	}
}
