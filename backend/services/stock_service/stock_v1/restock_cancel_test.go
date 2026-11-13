package stock_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
)

func TestRestockCancel(t *testing.T) {
	svc, db := setup(t)

	tx := mustRestock(t, svc, "R-1")

	t.Run("another team may not cancel it", func(t *testing.T) {
		_, err := svc.RestockCancel(as(cs), connect.NewRequest(&stockv1.RestockCancelRequest{TeamId: otherSeller, TxId: tx}))
		if codeOf(t, err) != connect.CodePermissionDenied {
			t.Fatalf("got %v", err)
		}
	})

	_, err := svc.RestockCancel(as(cs), connect.NewRequest(&stockv1.RestockCancelRequest{TeamId: seller, TxId: tx}))
	if err != nil {
		t.Fatal(err)
	}

	if got := detail(t, svc, seller, tx).GetRestock().GetStatus(); got != stockv1.RestockStatus_RESTOCK_STATUS_CANCELLED {
		t.Fatalf("status %v", got)
	}

	if s := statement(t, db, 701); s.StockOngoing != 0 {
		t.Fatalf("its units are off the way: %+v", s)
	}

	t.Run("only an ongoing restock is cancelled", func(t *testing.T) {
		arrived := mustRestock(t, svc, "R-2")
		mustArrive(t, svc, arrived)

		for _, id := range []uint64{tx, arrived} {
			_, err := svc.RestockCancel(as(cs), connect.NewRequest(&stockv1.RestockCancelRequest{TeamId: seller, TxId: id}))
			if codeOf(t, err) != connect.CodeFailedPrecondition {
				t.Fatalf("tx %d: %v", id, err)
			}
		}
	})
}
