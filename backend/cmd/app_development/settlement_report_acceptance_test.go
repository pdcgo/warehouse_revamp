package main

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
)

// THE SETTLEMENT REPORT'S `integration` ACCEPTANCE GIVENS — docs/acceptances/settlement/report.md 4 and 8
// (TestSettlementReportAcceptance_<id>_…), one subtest per role the given names (selling:owner, selling:admin), on
// settlement_importer_acceptance_test.go's world: the services behind the real interceptor on one server, the events
// they publish handed to the consumers the app's broker pushes them to.

// 4 — selling:owner and selling:admin want to see how much of the sales reached us (1 order Rp 250.000 cancelled · 1
// order Rp 100.000 live), call OrderService/OrderCancel → cancelled order not counted in sales: the role cancels the
// 250.000 order through selling, selling's OrderCancelled reaches settlement's sale handler, the fold takes the cancel,
// and the day's headline reads the live 100.000 alone (350.000 before the cancel).
func TestSettlementReportAcceptance_4_ACancelledOrderIsNotCountedInSales(t *testing.T) {
	for _, role := range ssaOwnerAdmin {
		t.Run(role.String(), func(t *testing.T) {
			w := ssaSeed(t, ssaPerson(role_basev1.Role_ROLE_SELLING_CS))
			person := ssaPerson(role)

			cancelled := w.order(t, w.shop1, "2609SSAR4C", 250_000, person)
			w.order(t, w.shop1, "2609SSAR4L", 100_000, person)
			w.deliver(t)

			today := w.today(t)
			summary := func() float64 {
				return w.settlementMetric(t, person, today, today, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil).
					GetSettlementSummary().GetSales()
			}

			if got := summary(); got != 350_000 {
				t.Fatalf("before the cancel the day's sales read %v, want both orders' 350.000", got)
			}

			req := connect.NewRequest(&sellingv1.OrderCancelRequest{TeamId: ssaSelling1, OrderId: cancelled})
			req.Header().Set("Authorization", "Bearer "+w.tokenOf(t, person))

			_, err := w.orders.OrderCancel(context.Background(), req)
			if err != nil {
				t.Fatalf("%s's OrderCancel: %v", role, err)
			}

			w.deliver(t)

			if got := summary(); got != 100_000 {
				t.Fatalf("after the cancel the day's sales read %v, want only the live order's 100.000", got)
			}
		})
	}
}

// 8 — selling:owner and selling:admin want to know who carries the gap (order by User 1 Rp 200.000 · order by User 2
// Rp 500.000 · withdrawal Rp 400.000 imported by User 2 as a Shop 1 row · User 1 primary CS of Shop 1), call
// ShopeeSettlementImport → imported shop row counted to the shop's primary CS: the report by person reads User 1 at
// 600.000 (the 200.000 sale and the 400.000 withdrawal), User 2 at the 500.000 sale alone — the uploader carries none of it.
//
// The import is User 2's, as the given says; owner and admin are the readers — the tester's reading to confirm.
func TestSettlementReportAcceptance_8_AnImportedShopRowCountsForThePrimaryCs(t *testing.T) {
	for _, role := range ssaOwnerAdmin {
		t.Run(role.String(), func(t *testing.T) {
			w := ssaSeed(t, ssaUser1)
			person := ssaPerson(role)

			w.order(t, w.shop1, "2609SSAR8A", 200_000, ssaUser1)
			w.order(t, w.shop1, "2609SSAR8B", 500_000, ssaUser2)

			end := w.importShopee(t, ssaUser2, w.shop1, ssaStatement(t, ssaWithdrawal("2026-09-03 09:00:00", "400000.00")))
			if end != "Done — 1 posted, 0 already there, 0 held, 0 skipped" {
				t.Fatalf("User 2's import ended %q", end)
			}

			w.deliver(t)

			people := w.byID(t, person, w.today(t), analytic_basev1.GroupType_GROUP_TYPE_USER, ssaUser1, ssaUser2)

			if got := people[ssaUser1]; got.GetPositionToDate() != 600_000 || got.GetWithdrawn() != 400_000 {
				t.Fatalf("User 1 (Shop 1's primary CS) reads %+v — want the withdrawal counted: position 600.000, withdrawn 400.000", got)
			}

			if got := people[ssaUser2]; got.GetPositionToDate() != 500_000 || got.GetWithdrawn() != 0 {
				t.Fatalf("User 2 (the uploader) reads %+v — want the 500.000 sale alone, no withdrawal", got)
			}
		})
	}
}
