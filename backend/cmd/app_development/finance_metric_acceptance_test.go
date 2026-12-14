package main

import (
	"testing"
	"time"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// THE FINANCE METRICS' `integration` ACCEPTANCE GIVENS WHOSE ACT IS ANOTHER SERVICE'S RPC — docs/acceptances/analytic/
// finance_metric.md 2, 3 (ExpenseService/ExpenseCreate, on expense_acceptance_test.go's world) and 12, 13
// (LiabilityPaymentService/LiabilityPaymentConfirm, on credit_limit_acceptance_test.go's balanceWorld), one test per id
// (TestFinanceMetricAcceptance_<id>_…), one subtest per role the given names, each from a fresh seed. The file's other
// givens are financial_account's own: backend/services/financial_account_service/financial_account_v1/
// finance_metric_acceptance_test.go.
//
// The act goes through the producer's RPC behind the validator and the REAL access interceptor; its event is pushed to
// financial_account's REAL consumer; then the given's role reads Analytic's Account changes grouped by account
// (FinancialAccountAnalyticService/MetricData) for its own team, over today. ExpenseCreate's request_policy leaves
// `selling:cs` out, and LiabilityPaymentConfirm is the warehouse owner's and admin's: the act is done by the owner, and
// every role the given names reads.

// fmxWindow is today alone, Jakarta.
func fmxWindow() *analytic_basev1.FilterItem {
	today := time.Now().In(xaWIB).Format("2006-01-02")

	return &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_DateRangeFilter{
		DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: today, DateMax: today},
	}}
}

// fmxByAccount is the Account changes request of one account, grouped by account, over today.
func fmxByAccount(team, account uint64) *financial_accountv1.MetricDataRequest {
	return &financial_accountv1.MetricDataRequest{
		TeamId:    team,
		GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT,
		Keys:      &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: []uint64{account}}}},
		Filters:   []*analytic_basev1.FilterItem{fmxWindow()},
		MetricIds: []string{"metrics/financial_accounts"},
	}
}

// fmxRecorded is an expense given: Selling 1's owner records `typ` from Account 1 today (ExpenseCreate), its event
// delivered; each role of `selling:all` then reads Account 1's row.
func fmxRecorded(t *testing.T, typ expensev1.ExpenseType, amount float64, shop uint64, then func(t *testing.T, row *financial_accountv1.AccountChangeMetric)) {
	t.Helper()

	xaEachRole(t, xaSellingAll, func(t *testing.T, w *xaWorld, role role_basev1.Role) {
		w.operational(t, "Account 1")
		w.record(t, role_basev1.Role_ROLE_SELLING_OWNER, typ, amount, xaDay(0), shop, "Account 1")

		account := w.account("Account 1")
		res := xaMust(t, w, role, w.reports.MetricData, fmxByAccount(xaTeamOf(role), account))

		then(t, res.GetMetricDatas()[0].GetChangesById().GetItems()[account])
	})
}

// 2 — selling:all want to see statistics (group account, account changes; expense Rp 200.000 from Account 1), call
// ExpenseService/ExpenseCreate → expense −Rp 200.000 on Account 1. An operational expense (electricity).
func TestFinanceMetricAcceptance_2_AnExpenseOnTheAccount(t *testing.T) {
	fmxRecorded(t, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 200_000, 0, func(t *testing.T, row *financial_accountv1.AccountChangeMetric) {
		if row.GetExpense() != -200_000 {
			t.Errorf("expense −Rp 200.000 on Account 1: %v", row.GetExpense())
		}
	})
}

// 3 — selling:all (ads expense Rp 150.000 from Account 1), call ExpenseCreate → ads expense −Rp 150.000 on Account 1.
// Marketplace ads for Shop 1, in the ads column, not in expense.
func TestFinanceMetricAcceptance_3_AnAdsExpenseOnTheAccount(t *testing.T) {
	fmxRecorded(t, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, 150_000, xaShop1, func(t *testing.T, row *financial_accountv1.AccountChangeMetric) {
		if row.GetAdsExpense() != -150_000 || row.GetExpense() != 0 {
			t.Errorf("ads expense −Rp 150.000 on Account 1: ads %v, expense %v — want −150000 and 0", row.GetAdsExpense(), row.GetExpense())
		}
	})
}

// fmxAccepted is a team payment given: Selling 1 owes Warehouse 1 Rp 500.000 and pays it from its Account 1; Warehouse
// 1's owner accepts it into its Account 1 (LiabilityPaymentConfirm), the accepted payment delivered to
// financial_account; each role then reads its own team's Account 1.
func fmxAccepted(t *testing.T, roles []role_basev1.Role, then func(t *testing.T, row *financial_accountv1.AccountChangeMetric)) {
	t.Helper()

	baEachRole(t, roles, func(t *testing.T, w *balanceWorld, role role_basev1.Role) {
		w.owes(t, 500_000)
		paid := w.pays(t, 500_000)

		w.accepts(t, role_basev1.Role_ROLE_WAREHOUSE_OWNER, paid.GetId())

		if n := w.deliverAccepted(t); n != 1 {
			t.Fatalf("liability published %d accepted payments, want the one", n)
		}

		account := w.account1[baTeamOf(role)]
		res := baMust(t, w, role, w.moneyMetrics.MetricData, fmxByAccount(baTeamOf(role), account))

		then(t, res.GetMetricDatas()[0].GetChangesById().GetItems()[account])
	})
}

// 12 — selling:all (payment Rp 500.000 accepted by Warehouse 1), call LiabilityPaymentConfirm → team payment
// −Rp 500.000 on the paying account (Selling 1's Account 1).
func TestFinanceMetricAcceptance_12_TheTeamPaymentLeavesThePayingAccount(t *testing.T) {
	fmxAccepted(t, baSellingAll, func(t *testing.T, row *financial_accountv1.AccountChangeMetric) {
		if row.GetTeamPayment() != -500_000 {
			t.Errorf("team payment −Rp 500.000 on the paying account: %v", row.GetTeamPayment())
		}
	})
}

// 13 — warehouse:all (payment Rp 500.000 from Selling 1 accepted), call LiabilityPaymentConfirm → team payment
// +Rp 500.000 on the receiving account (Warehouse 1's Account 1).
func TestFinanceMetricAcceptance_13_TheTeamPaymentEntersTheReceivingAccount(t *testing.T) {
	fmxAccepted(t, []role_basev1.Role{
		role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF,
	}, func(t *testing.T, row *financial_accountv1.AccountChangeMetric) {
		if row.GetTeamPayment() != 500_000 {
			t.Errorf("team payment +Rp 500.000 on the receiving account: %v", row.GetTeamPayment())
		}
	})
}
