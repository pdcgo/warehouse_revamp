package financial_account_v1_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
)

// THE FINANCE METRICS' ACCEPTANCE GIVENS ON financial_account's OWN SIDE — docs/acceptances/analytic/finance_metric.md:
// the `unittest` givens on its own writes (4 reconcile, 10 an account opened, 11 a transfer, 14 capital) and the
// `integration` givens whose act is ANOTHER service's event delivered to financial_account's REAL consumer, built as the
// producer publishes it (5 settlement's imported withdrawal, 6–9 inventory's restock payment, edit, move and cancel) —
// one test per id (TestFinanceMetricAcceptance_<id>_…), one subtest per role the given names (`selling:all` = the
// selling owner, admin and CS), each from the file's `## seed` (account_acceptance_test.go's seed: Selling 1 and
// Warehouse 1, both holding Account 1–4 at Rp 0) in a database of its own, the case set up in the role's own team. The
// givens whose act is expense's ExpenseCreate (2, 3) or liability's LiabilityPaymentConfirm (12, 13) run at the
// composition root: backend/cmd/app_development/finance_metric_acceptance_test.go.
//
// The WHEN is FinancialAccountAnalyticService/MetricData as the app serves it — behind the validator and the REAL access
// interceptor, the caller's role resolved for their own team — read as the given asks it: grouped by account, Account
// changes, over the act's day.

const fmMetricChanges = "metrics/financial_accounts"

// fmByAccount is Account changes grouped by account for the asked accounts, over [from, to], read as the role.
func (w *seedWorld) fmByAccount(t *testing.T, from, to string, accounts ...uint64) map[uint64]*financial_accountv1.AccountChangeMetric {
	t.Helper()

	res := mustCall(t, w, w.analytic.MetricData, &financial_accountv1.MetricDataRequest{
		TeamId:  w.team,
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT,
		Keys:    &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: accounts}}},
		Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
			DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: from, DateMax: to},
		}}},
		MetricIds: []string{fmMetricChanges},
	})

	return res.GetMetricDatas()[0].GetChangesById().GetItems()
}

// fmToday is Account changes grouped by account over today alone.
func (w *seedWorld) fmToday(t *testing.T, accounts ...uint64) map[uint64]*financial_accountv1.AccountChangeMetric {
	t.Helper()

	return w.fmByAccount(t, day(0), day(0), accounts...)
}

func fmWant(t *testing.T, then string, got, want float64) {
	t.Helper()

	if got != want {
		t.Errorf("%s: %v — want %v", then, got, want)
	}
}

// fmEachSeller runs a selling:all given: MetricData's request_policy must admit each role, each from a fresh seed.
func fmEachSeller(t *testing.T, given func(t *testing.T, w *seedWorld)) {
	t.Helper()

	eachRole(t, &financial_accountv1.MetricDataRequest{}, sellingAll, func(t *testing.T, role role_basev1.Role) {
		given(t, seed(t, role))
	})
}

// ═════ unittest — financial_account's own writes ════════════════════════════════════════════════════════════════

// 4 — selling:all want to see statistics (group account, account changes; reconcile finds Account 1 Rp 10.000 short),
// call MetricData → adjustment −Rp 10.000 on Account 1. Account 1 holds Rp 100.000; the bank reads Rp 90.000.
func TestFinanceMetricAcceptance_4_ReconcileShortIsAnAdjustment(t *testing.T) {
	eachRole(t, &financial_accountv1.MetricDataRequest{}, sellingAll, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 100_000})

		_, err := reconcile(w.svc, w.team, w.id("Account 1"), 90_000, "bank statement")
		if err != nil {
			t.Fatalf("reconcile: %v", err)
		}

		row := w.fmToday(t, w.id("Account 1"))[w.id("Account 1")]
		fmWant(t, "adjustment −Rp 10.000 on Account 1", row.GetAdjustment(), -10_000)
	})
}

// 10 — selling:all (new account opened with Rp 1.000.000), call MetricData → account opened +Rp 1.000.000.
func TestFinanceMetricAcceptance_10_AnAccountOpened(t *testing.T) {
	fmEachSeller(t, func(t *testing.T, w *seedWorld) {
		created, err := w.svc.FinancialAccountCreate(asAni(), connect.NewRequest(&financial_accountv1.FinancialAccountCreateRequest{
			TeamId:         w.team,
			Type:           financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT,
			Provider:       financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA,
			Name:           "New account",
			AccountNumber:  fmt.Sprintf("%d77", w.team),
			OpeningBalance: 1_000_000,
			OpeningOn:      day(0),
		}))
		if err != nil {
			t.Fatalf("open the new account: %v", err)
		}

		id := created.Msg.GetAccount().GetId()
		fmWant(t, "account opened +Rp 1.000.000", w.fmToday(t, id)[id].GetAccountOpening(), 1_000_000)
	})
}

// 11 — selling:all (Rp 100.000 transferred from Account 1 to Account 3), call MetricData → transfer −Rp 100.000 on
// Account 1, +Rp 100.000 on Account 3 · team's transfer total 0 (the headline, Account changes' SUMMARY).
func TestFinanceMetricAcceptance_11_ATransferNetsToZero(t *testing.T) {
	eachRole(t, &financial_accountv1.MetricDataRequest{}, sellingAll, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 100_000})
		one, three := w.id("Account 1"), w.id("Account 3")

		mustTransfer(t, w.svc, w.team, one, three, 100_000, day(0))

		rows := w.fmToday(t, one, three)
		fmWant(t, "transfer −Rp 100.000 on Account 1", rows[one].GetTransfer(), -100_000)
		fmWant(t, "transfer +Rp 100.000 on Account 3", rows[three].GetTransfer(), 100_000)

		team := mustCall(t, w, w.analytic.MetricData, &financial_accountv1.MetricDataRequest{
			TeamId:  w.team,
			GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
			Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
				DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: day(0), DateMax: day(0)},
			}}},
			MetricIds: []string{fmMetricChanges},
		}).GetMetricDatas()[0].GetChangesSummary()

		fmWant(t, "team's transfer total 0", team.GetTransfer(), 0)
	})
}

// 14 — selling:all (owner adds capital Rp 2.000.000), call MetricData → capital +Rp 2.000.000. Added into Account 1.
func TestFinanceMetricAcceptance_14_CapitalAdded(t *testing.T) {
	fmEachSeller(t, func(t *testing.T, w *seedWorld) {
		capital(t, w.svc, w.team, w.id("Account 1"), financial_accountv1.CapitalDirection_CAPITAL_DIRECTION_IN, 2_000_000, day(0))

		fmWant(t, "capital +Rp 2.000.000", w.fmToday(t, w.id("Account 1"))[w.id("Account 1")].GetCapital(), 2_000_000)
	})
}

// ═════ integration — another service's event, through financial_account's real consumer ═══════════════════════

// 5 — selling:all (withdrawal of Rp 1.000.000 from Shop 1 imported), call SettlementImporterService/
// ShopeeSettlementImport → withdrawal +Rp 1.000.000 on the shop's account. The import posts settlement's withdrawal row
// (SettlementLogPosted, −Rp 1.000.000 out of the marketplace wallet), delivered to the withdrawal consumer; the shop's
// account is the one the shop withdraws into (here the one the consumer opened for it — no account was named).
func TestFinanceMetricAcceptance_5_AnImportedWithdrawal(t *testing.T) {
	fmEachSeller(t, func(t *testing.T, w *seedWorld) {
		err := w.svc.WithdrawalHandler()(context.Background(),
			settlementEvent("evt-finance-metric-5", w.team, shop1, settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL, -1_000_000, day(0)))
		if err != nil {
			t.Fatalf("deliver the withdrawal: %v", err)
		}

		account := unknownOf(t, w.db, shop1)
		fmWant(t, "withdrawal +Rp 1.000.000 on the shop's account", w.fmToday(t, account)[account].GetWithdrawal(), 1_000_000)
	})
}

// fmRestock delivers one of inventory's restock events for the role's team to the restock payment consumer.
func (w *seedWorld) fmRestock(t *testing.T, eventID string, at time.Time, message any) {
	t.Helper()

	event := &eventsv1.Event{EventId: eventID, OccurredAt: timestamppb.New(at), AggregateId: "restock:9196"}

	switch msg := message.(type) {
	case *eventsv1.RestockCreated:
		event.Message = &eventsv1.Event_RestockCreated{RestockCreated: msg}
	case *eventsv1.RestockUpdated:
		event.Message = &eventsv1.Event_RestockUpdated{RestockUpdated: msg}
	case *eventsv1.RestockCancelled:
		event.Message = &eventsv1.Event_RestockCancelled{RestockCancelled: msg}
	}

	err := w.svc.RestockPaymentHandler()(context.Background(), event)
	if err != nil {
		t.Fatalf("deliver %s: %v", eventID, err)
	}
}

// fmPaid is the case's restock: Rp 300.000 paid from Account 1 at `at` (RestockRequestCreate's RestockCreated).
func (w *seedWorld) fmPaid(t *testing.T, at time.Time) {
	t.Helper()

	w.fmRestock(t, "evt-finance-metric-restock-created", at, &eventsv1.RestockCreated{
		RestockId: 9_196, TeamId: w.team, WarehouseId: warehouse1, FinanceAccountId: w.id("Account 1"),
		Amount: 300_000, ActorId: ani, CreatedAtUnix: at.Unix(),
	})
}

// 6 — selling:all (restock Rp 300.000 paid from Account 1), call RestockRequestService/RestockRequestCreate →
// restock −Rp 300.000 on Account 1.
func TestFinanceMetricAcceptance_6_ARestockPaid(t *testing.T) {
	fmEachSeller(t, func(t *testing.T, w *seedWorld) {
		w.fmPaid(t, time.Now())

		fmWant(t, "restock −Rp 300.000 on Account 1", w.fmToday(t, w.id("Account 1"))[w.id("Account 1")].GetRestock(), -300_000)
	})
}

// 7 — selling:all (restock shipping cost raised Rp 50.000), call RestockRequestUpdate → restock −Rp 50.000 on the edit
// day. The restock was paid (Rp 300.000 from Account 1) three days ago; the edit today raises it to Rp 350.000 — the
// edit day's Account 1 reads the difference, the payment day keeps its −Rp 300.000.
func TestFinanceMetricAcceptance_7_AShippingRaiseOnTheEditDay(t *testing.T) {
	fmEachSeller(t, func(t *testing.T, w *seedWorld) {
		one := w.id("Account 1")
		w.fmPaid(t, time.Now().AddDate(0, 0, -3))

		now := time.Now()
		w.fmRestock(t, "evt-finance-metric-restock-edited", now, &eventsv1.RestockUpdated{
			RestockId: 9_196, TeamId: w.team, OldFinanceAccountId: one, NewFinanceAccountId: one,
			OldAmount: 300_000, NewAmount: 350_000, ActorId: ani, UpdatedAtUnix: now.Unix(),
		})

		fmWant(t, "restock −Rp 50.000 on the edit day", w.fmToday(t, one)[one].GetRestock(), -50_000)
		fmWant(t, "(the payment day keeps its −Rp 300.000)", w.fmByAccount(t, day(3), day(3), one)[one].GetRestock(), -300_000)
	})
}

// 8 — selling:all (restock Rp 300.000 payment moved from Account 1 to Account 2), call RestockRequestUpdate → restock
// +Rp 300.000 on Account 1, −Rp 300.000 on Account 2 (on the edit day; paid three days ago).
func TestFinanceMetricAcceptance_8_APaymentMovedToAnotherAccount(t *testing.T) {
	fmEachSeller(t, func(t *testing.T, w *seedWorld) {
		one, two := w.id("Account 1"), w.id("Account 2")
		w.fmPaid(t, time.Now().AddDate(0, 0, -3))

		now := time.Now()
		w.fmRestock(t, "evt-finance-metric-restock-moved", now, &eventsv1.RestockUpdated{
			RestockId: 9_196, TeamId: w.team, OldFinanceAccountId: one, NewFinanceAccountId: two,
			OldAmount: 300_000, NewAmount: 300_000, ActorId: ani, UpdatedAtUnix: now.Unix(),
		})

		rows := w.fmToday(t, one, two)
		fmWant(t, "restock +Rp 300.000 on Account 1", rows[one].GetRestock(), 300_000)
		fmWant(t, "restock −Rp 300.000 on Account 2", rows[two].GetRestock(), -300_000)
	})
}

// 9 — selling:all (restock Rp 300.000 cancelled), call RestockRequestCancel → restock +Rp 300.000 on the cancel day
// (paid from Account 1 three days ago, the money returned on cancel).
func TestFinanceMetricAcceptance_9_ACancelGivesItBackOnTheCancelDay(t *testing.T) {
	fmEachSeller(t, func(t *testing.T, w *seedWorld) {
		one := w.id("Account 1")
		w.fmPaid(t, time.Now().AddDate(0, 0, -3))

		now := time.Now()
		w.fmRestock(t, "evt-finance-metric-restock-cancelled", now, &eventsv1.RestockCancelled{
			RestockId: 9_196, TeamId: w.team, FinanceAccountId: one, Amount: 300_000,
			MoneyReturned: true, ActorId: ani, CancelledAtUnix: now.Unix(),
		})

		fmWant(t, "restock +Rp 300.000 on the cancel day", w.fmToday(t, one)[one].GetRestock(), 300_000)
	})
}
