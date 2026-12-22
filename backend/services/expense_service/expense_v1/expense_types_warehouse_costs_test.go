package expense_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_service_models"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
)

// FIVE TYPES FOR A WAREHOUSE'S COSTS (five-types-for-a-warehouses-costs, backlog #175 — docs/business/financial_account/
// context_decision.md): *Sewa tempat*, *Bahan packing*, *Transport · bensin · parkir* and *Perbaikan · perawatan* under
// Operasional, *Upah harian · lembur* under Gaji. They join the ONE list, so a selling team's managers and a warehouse's
// record them alike — money out, naming no shop, never capital — and the month's totals and Analytic count each under
// its group.

// theFive is the five types, each with the group it sits under.
var theFive = []struct {
	typ   T
	group expensev1.ExpenseKind
}{
	{tRent, kOps},
	{tPacking, kOps},
	{tTransport, kOps},
	{tRepairs, kOps},
	{tDailyWages, kPay},
}

// theManagers is everyone who records on Biaya: a selling team's owner and admin, a warehouse's owner and admin.
var theManagers = []struct {
	team uint64
	role role_basev1.Role
}{
	{teamA, role_basev1.Role_ROLE_SELLING_OWNER},
	{teamA, role_basev1.Role_ROLE_SELLING_ADMIN},
	{warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_OWNER},
	{warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_ADMIN},
}

// EACH OF THE FIVE RECORDS UNDER ITS GROUP, FOR A SELLING TEAM AND A WAREHOUSE: the row's kind is the type's group, the
// type is kept, no shop; each is published to its paying account as money out (the event carries the type, so the
// account posts `expense`).
func TestExpenseCreate_TheFiveRecordUnderTheirGroupForEveryTeam(t *testing.T) {
	db := san_testdb.DB(t)
	sent := &sentEvents{}
	svc := expense_v1.NewService(db, sent.send, fakeAccounts{}, fakeSides{}, fakeShops{})

	for _, who := range theManagers {
		for _, c := range theFive {
			ctx := asCaller(80+uint64(who.role), who.team, who.role)

			res, err := svc.ExpenseCreate(ctx, connect.NewRequest(&expensev1.ExpenseCreateRequest{
				TeamId: who.team, Type: c.typ, Amount: 25_000, OccurredAt: "2026-11-30", FinanceAccountId: payingAccount,
			}))
			if err != nil {
				t.Fatalf("%v records %v: %v — want recorded", who.role, c.typ, err)
			}

			got := res.Msg.GetExpense()
			if got.GetKind() != c.group || got.GetType() != c.typ || got.GetTeamId() != who.team || got.GetShopId() != 0 {
				t.Fatalf("%v recorded %+v — want %v under %v on team %d, no shop", who.role, got, c.typ, c.group, who.team)
			}
		}
	}

	want := len(theManagers) * len(theFive)
	if len(sent.events) != want {
		t.Fatalf("%d events, want %d — each published to its paying account", len(sent.events), want)
	}

	for _, e := range sent.events {
		created := e.GetExpenseCreated()
		if created == nil || created.GetAmount() != 25_000 || created.GetFinanceAccountId() != payingAccount {
			t.Fatalf("event %v — want ExpenseCreated of 25.000 from the paying account", e)
		}
	}
}

// NONE OF THE FIVE NAMES A SHOP, AND EACH SITS UNDER ITS OWN GROUP ONLY — a shop beside one is InvalidArgument for a
// selling team and a warehouse alike (an-expense-names-a-shop-only-for-ads: only Iklan marketplace may), and so is the
// other group sent as its kind. Nothing is stored, folded into Analytic or published.
func TestExpenseCreate_TheFiveRefuseAShopAndAnotherGroup(t *testing.T) {
	db := san_testdb.DB(t)
	sent := &sentEvents{}
	svc := expense_v1.NewService(db, sent.send, fakeAccounts{}, fakeSides{}, fakeShops{})

	for _, who := range theManagers {
		for _, c := range theFive {
			ctx := asCaller(80+uint64(who.role), who.team, who.role)

			_, err := svc.ExpenseCreate(ctx, connect.NewRequest(&expensev1.ExpenseCreateRequest{
				TeamId: who.team, Type: c.typ, Amount: 25_000, OccurredAt: "2026-11-30", ShopId: adsShop, FinanceAccountId: payingAccount,
			}))
			if codeOf(err) != connect.CodeInvalidArgument {
				t.Fatalf("%v, %v with a shop: %v — want InvalidArgument", who.role, c.typ, err)
			}

			wantRefusal(t, err, "shop_is_for_ads_only")

			wrong := kPay
			if c.group == kPay {
				wrong = kOps
			}

			_, err = svc.ExpenseCreate(ctx, connect.NewRequest(&expensev1.ExpenseCreateRequest{
				TeamId: who.team, Kind: wrong, Type: c.typ, Amount: 25_000, OccurredAt: "2026-11-30", FinanceAccountId: payingAccount,
			}))
			if codeOf(err) != connect.CodeInvalidArgument {
				t.Fatalf("%v, %v sent under %v: %v — want InvalidArgument", who.role, c.typ, wrong, err)
			}

			wantRefusal(t, err, "type_not_in_group")
		}
	}

	var rows, figures int64

	err := db.Model(&expense_service_models.ExpenseRecord{}).Count(&rows).Error
	if err != nil {
		t.Fatalf("count expenses: %v", err)
	}

	err = db.Model(&expense_service_models.ExpenseMetricDailyReport{}).Count(&figures).Error
	if err != nil {
		t.Fatalf("count figures: %v", err)
	}

	if rows != 0 || figures != 0 || len(sent.events) != 0 {
		t.Fatalf("%d rows, %d Analytic figures and %d events after the refusals, want none", rows, figures, len(sent.events))
	}
}

// fiveMonth is one team's November with the five and two of the older types beside them, each its own amount.
var fiveMonth = map[T]float64{
	tSalary:      4_000_000,
	tElectricity: 255_000,
	tRent:        3_000_000,
	tPacking:     420_000,
	tTransport:   85_000,
	tRepairs:     650_000,
	tDailyWages:  1_200_000,
}

// teamList is ExpenseList of one team.
func teamList(t *testing.T, svc *expense_v1.Service, team uint64, filter *expensev1.ExpenseListFilter) *expensev1.ExpenseListResponse {
	t.Helper()

	res, err := svc.ExpenseList(context.Background(), connect.NewRequest(&expensev1.ExpenseListRequest{
		TeamId: team, Filter: filter, Page: page1(),
	}))
	if err != nil {
		t.Fatalf("ExpenseList(%d): %v", team, err)
	}

	return res.Msg
}

// THE MONTH'S TOTALS PUT THE FIVE UNDER THEIR GROUPS — for a selling team and a warehouse: Gaji = Gaji pokok + Upah
// harian · lembur, Operasional = Listrik · air + the four; each type its own figure; all of it spending (no money in, no
// capital), so the month total is their sum. The group filter lists them under their group, the type filter one alone,
// and Analytic's Expenses reads the same: the group fields, one field per type, the total.
func TestExpenseList_TheFiveTotalUnderTheirGroups(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	payroll := fiveMonth[tSalary] + fiveMonth[tDailyWages]
	operational := fiveMonth[tElectricity] + fiveMonth[tRent] + fiveMonth[tPacking] + fiveMonth[tTransport] + fiveMonth[tRepairs]

	for _, team := range []uint64{teamA, warehouseTeam} {
		for typ, amount := range fiveMonth {
			typed(t, svc, team, typ, amount, "2026-11-10", payingAccount)
		}

		totals := teamList(t, svc, team, november()).GetTotals()

		sameFigures(t, "the top line", map[string]float64{
			"spending": totals.GetSpending(), "money_in": totals.GetMoneyIn(), "capital": totals.GetCapital(), "total": totals.GetTotal(),
		}, map[string]float64{
			"spending": payroll + operational, "money_in": 0, "capital": 0, "total": payroll + operational,
		})

		sameFigures(t, "each group", totals.GetByKind(), map[int32]float64{int32(kPay): payroll, int32(kOps): operational})

		want := map[int32]float64{}
		for typ, amount := range fiveMonth {
			want[int32(typ)] = amount
		}

		sameFigures(t, "each type", totals.GetByType(), want)

		// The group filter: Operasional lists Listrik · air and the four; Gaji the salary and the day wages.
		for group, n := range map[expensev1.ExpenseKind]int{kOps: 5, kPay: 2} {
			f := november()
			f.Kind = group

			if got := len(expenseRows(teamList(t, svc, team, f))); got != n {
				t.Fatalf("team %d, %v filter listed %d rows, want %d", team, group, got, n)
			}
		}

		// One type alone: Upah harian · lembur — its row, its figure its by_type entry (the totals count every filter but
		// Jenis, the-expenses-list-takes-the-list-shape — the month's strip stays whole).
		f := november()
		f.Type = tDailyWages

		res := teamList(t, svc, team, f)
		if len(expenseRows(res)) != 1 || !san_money.Equal(res.GetTotals().GetByType()[int32(tDailyWages)], fiveMonth[tDailyWages]) {
			t.Fatalf("team %d, day wages alone: %d rows, its figure %v", team, len(expenseRows(res)), res.GetTotals().GetByType()[int32(tDailyWages)])
		}

		if !san_money.Equal(res.GetTotals().GetTotal(), totals.GetTotal()) {
			t.Fatalf("team %d, day wages alone: the strip's total %v, want the month's %v", team, res.GetTotals().GetTotal(), totals.GetTotal())
		}

		// Analytic's Expenses, the same month: the group fields, one field per type, the total.
		e := expensesSummary(t, svc, team, "2026-11-01", "2026-11-30")

		sameFigures(t, "Analytic's groups", map[string]float64{
			"ads": e.GetAds(), "payroll": e.GetPayroll(), "operational": e.GetOperational(), "other": e.GetOther(), "total": e.GetTotal(),
		}, map[string]float64{
			"ads": 0, "payroll": payroll, "operational": operational, "other": 0, "total": payroll + operational,
		})

		for typ, got := range typeFigures(t, e) {
			if !san_money.Equal(got, fiveMonth[typ]) {
				t.Fatalf("team %d, Analytic's %v = %v, want %v", team, typ, got, fiveMonth[typ])
			}
		}
	}
}
