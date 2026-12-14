package settlement_v1_test

import (
	"context"
	"testing"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// THE SETTLEMENT REPORT'S `unittest` ACCEPTANCE GIVENS ON THE SETTLEMENT METRIC — docs/acceptances/settlement/report.md,
// one test per id (TestSettlementReportAcceptance_<id>_…), one subtest per role the given names (selling:owner,
// selling:admin). MetricData is called as the app serves it — settlement_service's register behind the validator and the
// REAL access interceptor (order_settlement_acceptance_test.go's world) — over the rows the ledger folded.
//
// Its `integration` givens (4, 8) cross services and live in backend/cmd/app_development; its importer given (9) beside
// the importer's tests.

var sraRoles = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN}

// 3 — selling:owner and selling:admin want to see how much of the sales reached us (sales Rp 1.000.000 · received
// Rp 900.000 · withdrawn Rp 500.000), call MetricData → withdrawal counted in position, not in received: received stays
// the 900.000 that arrived, the gap the 100.000 that never did, and the position carries the gap AND the 500.000 taken
// out of the wallet.
func TestSettlementReportAcceptance_3_AWithdrawalCountsInThePositionNotReceived(t *testing.T) {
	for _, role := range sraRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := osaSeedShops(t, role, seaShops{})

			sale, err := w.svc.PostEntry(context.Background(), settlement_v1.PostInput{
				TeamID:         osaSelling1,
				ShopID:         osaShop1,
				OrderID:        osaOrder,
				UniqueID:       "order-placed:9451",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
				SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER,
				Change:         -1_000_000,
				OccurredOn:     osaDay,
			})
			if err != nil {
				t.Fatalf("the sale: %v", err)
			}

			_, err = w.svc.PostEntry(context.Background(), settlement_v1.PostInput{
				TeamID:         osaSelling1,
				ShopID:         osaShop1,
				OrderID:        osaOrder,
				UniqueID:       "shopee:rincian_transaksi:report-3",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
				SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
				Change:         900_000,
				OccurredOn:     osaDay,
			})
			if err != nil {
				t.Fatalf("the payout: %v", err)
			}

			w.shopRow(t, osaShop1, "shopee:penarikan_dana:report-3", settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL, -500_000)
			w.fold(t)

			got := w.summary(t, w.postedDay(t, sale.Entry.ID))

			if got.GetSales() != 1_000_000 || got.GetWithdrawn() != 500_000 {
				t.Fatalf("the headline = %+v, want sales 1.000.000 and withdrawn 500.000", got)
			}

			if got.GetReceived() != 900_000 || got.GetGap() != 100_000 {
				t.Fatalf("received %v, gap %v — the withdrawal must not count as money received (want 900.000 and 100.000)",
					got.GetReceived(), got.GetGap())
			}

			if got.GetPositionToDate() != 600_000 {
				t.Fatalf("the position is %v, want the 100.000 gap and the 500.000 withdrawn: 600.000", got.GetPositionToDate())
			}
		})
	}
}
