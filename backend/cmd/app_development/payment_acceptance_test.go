package main

import (
	"strings"
	"testing"
	"time"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	financial_account_service "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service"
)

// THE PAYMENT'S `integration` ACCEPTANCE GIVENS — docs/acceptances/balance/payment.md 13, 16, 28, 30, one test per id
// (TestPaymentAcceptance_<id>_…), one subtest per role the given names, on credit_limit_acceptance_test.go's world
// (balanceSeed: the services behind the validator and the real access interceptor). Its `unittest` givens are
// liability's own: backend/services/liability_service/liability_v1/payment_acceptance_test.go.
//
// 13's thens need ANOTHER SERVICE'S EVENT: the accept publishes LiabilityPaymentAccepted, and financial_account's real
// consumer — its /event/financial-account-team-payment/push route, as Pub/Sub's push calls it — moves both accounts and
// the finance metric. 16, 28 and 30 are the selling team's next order through NewCreditChecker, as credit_limit's.

// deliverAccepted pushes every LiabilityPaymentAccepted liability published to financial_account's consumer, and
// says how many it delivered.
func (w *balanceWorld) deliverAccepted(t *testing.T) int {
	t.Helper()

	n := 0

	for _, event := range w.sent.sent {
		if event.GetLiabilityPaymentAccepted() == nil {
			continue
		}

		pushEvent(t, w.mux, financial_account_service.TeamPaymentSubscription, event)
		n++
	}

	return n
}

// accountRows is an account's history, newest first, as the role reads it.
func (w *balanceWorld) accountRows(t *testing.T, role role_basev1.Role, account uint64) []*financial_accountv1.FinancialAccountLog {
	t.Helper()

	res := baMust(t, w, role, w.moneyClients.FinancialAccountLogList, &financial_accountv1.FinancialAccountLogListRequest{
		TeamId: baTeamOf(role),
		Filter: &financial_accountv1.FinancialAccountLogListFilter{AccountId: account},
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
	})

	out := []*financial_accountv1.FinancialAccountLog{}
	for _, item := range res.GetItems() {
		for _, id := range res.GetIds() {
			if row := item.GetLog().GetMapData()[id]; row != nil {
				out = append(out, row)
			}
		}
	}

	return out
}

// teamPaymentToday is the finance metric's team-payment figure for the role's team, today (Jakarta).
func (w *balanceWorld) teamPaymentToday(t *testing.T, role role_basev1.Role) float64 {
	t.Helper()

	today := time.Now().In(time.FixedZone("WIB", 7*60*60)).Format("2006-01-02")

	res := baMust(t, w, role, w.moneyMetrics.MetricData, &financial_accountv1.MetricDataRequest{
		TeamId:  baTeamOf(role),
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
		Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
			DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: today, DateMax: today},
		}}},
		MetricIds: []string{"metrics/financial_accounts"},
	})

	if len(res.GetMetricDatas()) == 0 {
		t.Fatalf("the finance metric answered nothing for %s", role)
	}

	return res.GetMetricDatas()[0].GetChangesSummary().GetTeamPayment()
}

// 13 — warehouse:owner and warehouse:admin want to accept a payment (Selling 1 owes us Rp 50.000 · pending payment
// Rp 50.000, amount equals debt · into Account 1 operational), call LiabilityPaymentConfirm → selling team's account
// decreases by payment · warehouse's operational account increases by payment · payment recorded in both accounts'
// history · recorded in finance analytic metric. Selling 1's side is read as its owner.
func TestPaymentAcceptance_13_TheAcceptMovesBothAccountsAndTheMetric(t *testing.T) {
	baEachRole(t, baWarehouseOwnerAdmin, func(t *testing.T, w *balanceWorld, role role_basev1.Role) {
		w.owes(t, 50_000)
		paid := w.pays(t, 50_000)

		w.accepts(t, role, paid.GetId())

		if n := w.deliverAccepted(t); n != 1 {
			t.Fatalf("liability published %d accepted payments, want the one", n)
		}

		sellingOwner := role_basev1.Role_ROLE_SELLING_OWNER

		for _, side := range []struct {
			name    string
			role    role_basev1.Role
			account uint64
			change  float64
		}{
			{"Selling 1's Account 1", sellingOwner, w.account1[baSelling1], -50_000},
			{"Warehouse 1's operational Account 1", role, w.account1[baWarehouse1], 50_000},
		} {
			rows := w.accountRows(t, side.role, side.account)

			var payment *financial_accountv1.FinancialAccountLog
			for _, row := range rows {
				if row.GetChangeType() == financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_TEAM_PAYMENT {
					payment = row
				}
			}

			if payment == nil {
				t.Errorf("%s: no team payment in its history (%d rows)", side.name, len(rows))

				continue
			}

			if payment.GetChange() != side.change || payment.GetBalanceAfter() != side.change {
				t.Errorf("%s: the payment moved it %v to %v — want %v from Rp 0", side.name, payment.GetChange(),
					payment.GetBalanceAfter(), side.change)
			}

			if !strings.Contains(payment.GetDescription(), "Team payment #") {
				t.Errorf("%s: the row reads %q, want it to name the team payment", side.name, payment.GetDescription())
			}

			if got := w.teamPaymentToday(t, side.role); got != side.change {
				t.Errorf("%s: the finance metric's team payment today reads %v, want %v", side.name, got, side.change)
			}
		}
	})
}

// 16 — warehouse:owner and warehouse:admin want to accept a payment (Selling 1 owes us Rp 100.000, at credit limit
// Rp 100.000 · pending payment Rp 100.000 · into Account 1 operational), call LiabilityPaymentConfirm → selling team can
// create orders again.
func TestPaymentAcceptance_16_TheAcceptLetsTheNextOrderThrough(t *testing.T) {
	baEachRole(t, baWarehouseOwnerAdmin, func(t *testing.T, w *balanceWorld, role role_basev1.Role) {
		w.owes(t, 100_000)
		w.setLimit(t, role_basev1.Role_ROLE_WAREHOUSE_OWNER, baRupiah(100_000))
		paid := w.pays(t, 100_000)
		w.orderRefusedByTheLimit(t, role_basev1.Role_ROLE_SELLING_OWNER, "before the accept", "Rp 100.000", "Rp 100.000")

		w.accepts(t, role, paid.GetId())

		w.orderPasses(t, role_basev1.Role_ROLE_SELLING_OWNER, "after the accept")
	})
}

// 28 — warehouse:owner and warehouse:admin want a team to pay its debt (Selling 1 owes us Rp 50.000 · below credit
// limit Rp 100.000), call LiabilityPaymentRequestSend → selling team can still create orders.
func TestPaymentAcceptance_28_ATellBlocksNoOrder(t *testing.T) {
	baEachRole(t, baWarehouseOwnerAdmin, func(t *testing.T, w *balanceWorld, role role_basev1.Role) {
		w.owes(t, 50_000)
		w.setLimit(t, role_basev1.Role_ROLE_WAREHOUSE_OWNER, baRupiah(100_000))

		baMust(t, w, role, w.payments.LiabilityPaymentRequestSend, &liabilityv1.LiabilityPaymentRequestSendRequest{
			TeamId:       baWarehouse1,
			DebtorTeamId: baSelling1,
		})

		w.orderPasses(t, role_basev1.Role_ROLE_SELLING_OWNER, "after the tell")
	})
}

// 30 — warehouse:owner and warehouse:admin want a team to pay its debt (Selling 1 owes us Rp 100.000 · at credit limit
// Rp 100.000), call LiabilityPaymentRequestSend → order refused by credit limit, not by the tell.
func TestPaymentAcceptance_30_TheOrderIsRefusedByTheLimitNotTheTell(t *testing.T) {
	baEachRole(t, baWarehouseOwnerAdmin, func(t *testing.T, w *balanceWorld, role role_basev1.Role) {
		w.owes(t, 100_000)
		w.setLimit(t, role_basev1.Role_ROLE_WAREHOUSE_OWNER, baRupiah(100_000))

		baMust(t, w, role, w.payments.LiabilityPaymentRequestSend, &liabilityv1.LiabilityPaymentRequestSendRequest{
			TeamId:       baWarehouse1,
			DebtorTeamId: baSelling1,
		})

		err := w.order(t, role_basev1.Role_ROLE_SELLING_OWNER)
		if err == nil {
			t.Fatal("the order was created at the limit")
		}

		for _, word := range []string{"ask", "request", "tell"} {
			if strings.Contains(strings.ToLower(err.Error()), word) {
				t.Errorf("the refusal reads %q — it names the tell (%q), want the credit limit only", err.Error(), word)
			}
		}

		w.orderRefusedByTheLimit(t, role_basev1.Role_ROLE_SELLING_OWNER, "after the tell", "Rp 100.000", "Rp 100.000")
	})
}
