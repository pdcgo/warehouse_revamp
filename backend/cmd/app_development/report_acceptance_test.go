package main

import (
	"slices"
	"testing"
	"time"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// THE ACCOUNT REPORT'S `integration` ACCEPTANCE GIVENS WHOSE ACT IS ANOTHER SERVICE'S RPC — docs/acceptances/
// financial_account/report.md 5, 11, 15, 18, 19 (ExpenseService/ExpenseCreate, on expense_acceptance_test.go's world)
// and 20 (LiabilityPaymentService/LiabilityPaymentConfirm, on credit_limit_acceptance_test.go's balanceWorld), one test
// per id (TestReportAcceptance_<id>_…), one subtest per role the given names, each from a fresh seed. The report's
// `unittest` givens, and its integration givens whose act is an event built as the producer publishes it (12–14, 16,
// 17), are financial_account's own: backend/services/financial_account_service/financial_account_v1/
// report_acceptance_test.go.
//
// The act goes through the producer's RPC behind the validator and the REAL access interceptor; its event is pushed to
// financial_account's REAL consumer route; then the given's role reads the report (FinancialAccountAnalyticService/
// MetricData) for its own team. `selling:all` READS here: ExpenseCreate's request_policy leaves `selling:cs` out
// (money out is not CS's business), so the expense is recorded by Selling 1's owner in every role's run.

// xaWindow is the report's first window — the last 1 month, Jakarta days.
func xaWindow() *analytic_basev1.FilterItem {
	from := time.Now().In(xaWIB).AddDate(0, -1, 1).Format("2006-01-02")

	return &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_DateRangeFilter{
		DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: from, DateMax: xaDay(0)},
	}}
}

// headline is the report's columns over the window — Account changes' SUMMARY, read as the role.
func (w *xaWorld) headline(t *testing.T, role role_basev1.Role) *financial_accountv1.AccountChangeMetric {
	t.Helper()

	res := xaMust(t, w, role, w.reports.MetricData, &financial_accountv1.MetricDataRequest{
		TeamId:    xaTeamOf(role),
		GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
		Filters:   []*analytic_basev1.FilterItem{xaWindow()},
		MetricIds: []string{"metrics/financial_accounts"},
	})

	return res.GetMetricDatas()[0].GetChangesSummary()
}

// xaRecordedForTheReport is a report given whose act is ExpenseCreate: Selling 1's owner records the type from (into)
// Account 1, operational, today; each role of `selling:all` then reads the report.
func xaRecordedForTheReport(
	t *testing.T,
	typ expensev1.ExpenseType,
	amount float64,
	then func(t *testing.T, w *xaWorld, role role_basev1.Role),
) {
	t.Helper()

	xaEachRole(t, xaSellingAll, func(t *testing.T, w *xaWorld, role role_basev1.Role) {
		w.operational(t, "Account 1")

		w.record(t, role_basev1.Role_ROLE_SELLING_OWNER, typ, amount, xaDay(0), 0, "Account 1")

		then(t, w, role)
	})
}

// 5 — selling:all want to know what moved the money (expense Rp 250.000 from Account 1, recorded just now), call
// ExpenseCreate → the expense shows at once in today's row.
func TestReportAcceptance_5_AnExpenseShowsAtOnceInTodaysRow(t *testing.T) {
	xaRecordedForTheReport(t, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 250_000, func(t *testing.T, w *xaWorld, role role_basev1.Role) {
		today := xaDay(0)

		res := xaMust(t, w, role, w.reports.MetricData, &financial_accountv1.MetricDataRequest{
			TeamId:    xaTeamOf(role),
			GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_DAILY,
			Filters:   []*analytic_basev1.FilterItem{xaWindow()},
			Keys:      &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Days{Days: &analytic_basev1.DayList{Days: []string{today}}}},
			MetricIds: []string{"metrics/financial_accounts"},
		})

		row := res.GetMetricDatas()[0].GetChangesByDay().GetItems()[today]
		if row.GetExpense() != -250_000 || row.GetChange() != -250_000 {
			t.Errorf("the expense shows at once in today's row: expense %v, change %v — want −Rp 250.000", row.GetExpense(), row.GetChange())
		}
	})
}

// 11 — selling:all, from record expense: prive Rp 200.000 taken from Account 1 → counted in the capital column, not in
// expense.
func TestReportAcceptance_11_PriveInTheCapitalColumn(t *testing.T) {
	xaRecordedForTheReport(t, expensev1.ExpenseType_EXPENSE_TYPE_PRIVE, 200_000, func(t *testing.T, w *xaWorld, role role_basev1.Role) {
		h := w.headline(t, role)
		if h.GetCapital() != -200_000 || h.GetExpense() != 0 {
			t.Errorf("counted in the capital column, not in expense: capital %v, expense %v — want −Rp 200.000 and 0",
				h.GetCapital(), h.GetExpense())
		}
	})
}

// 15 — selling:all, from record expense: electricity Rp 200.000 paid from Account 1 → counted in the expense column, as
// money out.
func TestReportAcceptance_15_ElectricityInTheExpenseColumn(t *testing.T) {
	xaRecordedForTheReport(t, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 200_000, func(t *testing.T, w *xaWorld, role role_basev1.Role) {
		if got := w.headline(t, role).GetExpense(); got != -200_000 {
			t.Errorf("counted in the expense column, as money out: %v — want −Rp 200.000", got)
		}
	})
}

// 18 — selling:all, from record expense: marketplace ads Rp 150.000 paid from Account 1 → counted in the ads column, not
// in expense.
func TestReportAcceptance_18_AdsInTheAdsColumn(t *testing.T) {
	xaRecordedForTheReport(t, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, 150_000, func(t *testing.T, w *xaWorld, role role_basev1.Role) {
		h := w.headline(t, role)
		if h.GetAdsExpense() != -150_000 || h.GetExpense() != 0 {
			t.Errorf("counted in the ads column, not in expense: ads %v, expense %v — want −Rp 150.000 and 0",
				h.GetAdsExpense(), h.GetExpense())
		}
	})
}

// 19 — selling:all, from record expense: other money in Rp 100.000 into Account 1 → counted in the money in column.
func TestReportAcceptance_19_MoneyInInTheMoneyInColumn(t *testing.T) {
	xaRecordedForTheReport(t, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_IN, 100_000, func(t *testing.T, w *xaWorld, role role_basev1.Role) {
		h := w.headline(t, role)
		if h.GetMoneyIn() != 100_000 || h.GetExpense() != 0 {
			t.Errorf("counted in the money in column: money in %v, expense %v — want +Rp 100.000 and 0", h.GetMoneyIn(), h.GetExpense())
		}
	})
}

// 20 — selling:all warehouse:all, from confirm payment: Selling 1 pays Warehouse 1 Rp 500.000 from Account 1, accepted
// into Warehouse 1's Account 1 (LiabilityPaymentConfirm, by Warehouse 1's owner) → counted in the team payment column,
// out for the selling team and in for the warehouse — each role reading its own team's report.
func TestReportAcceptance_20_ATeamPaymentInTheTeamPaymentColumn(t *testing.T) {
	baEachRole(t, baSeedHeld, func(t *testing.T, w *balanceWorld, role role_basev1.Role) {
		w.owes(t, 500_000)
		paid := w.pays(t, 500_000)

		w.accepts(t, role_basev1.Role_ROLE_WAREHOUSE_OWNER, paid.GetId())

		if n := w.deliverAccepted(t); n != 1 {
			t.Fatalf("liability published %d accepted payments, want the one", n)
		}

		want := -500_000.0
		if !slices.Contains(baSellingAll, role) {
			want = 500_000
		}

		if got := w.teamPaymentToday(t, role); got != want {
			t.Errorf("counted in the team payment column (%s's team): %v — want %+v", role, got, want)
		}
	})
}
