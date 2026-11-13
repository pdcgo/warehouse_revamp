package stock_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
)

func TestRestockArrive(t *testing.T) {
	svc, db := setup(t)

	tx := mustRestock(t, svc, "R-1")

	t.Run("another warehouse may not mark it", func(t *testing.T) {
		_, err := svc.RestockArrive(as(staff), connect.NewRequest(&stockv1.RestockArriveRequest{WarehouseId: otherWh, TxId: tx}))
		if codeOf(t, err) != connect.CodePermissionDenied {
			t.Fatalf("got %v", err)
		}
	})

	slip := "https://example.test/slip.jpg"

	_, err := svc.RestockArrive(as(staff), connect.NewRequest(&stockv1.RestockArriveRequest{
		WarehouseId: warehouse, TxId: tx,
		AdditionalShippingFee: &stockv1.AdditionalShippingFee{Value: 5000, ImageOfProofUrl: &slip},
	}))
	if err != nil {
		t.Fatal(err)
	}

	got := detail(t, svc, warehouse, tx).GetRestock()
	if got.GetStatus() != stockv1.RestockStatus_RESTOCK_STATUS_ARRIVED || got.GetAdditionalShippingFee() != 5000 ||
		got.GetAdditionalShippingProofUrl() != slip {
		t.Fatalf("got %+v", got)
	}

	if s := statement(t, db, 701); s.StockOngoing != 10 {
		t.Fatalf("arriving moves no statement: %+v", s)
	}

	t.Run("only an ongoing restock arrives", func(t *testing.T) {
		_, err := svc.RestockArrive(as(staff), connect.NewRequest(&stockv1.RestockArriveRequest{WarehouseId: warehouse, TxId: tx}))
		if codeOf(t, err) != connect.CodeFailedPrecondition {
			t.Fatalf("got %v", err)
		}
	})

	t.Run("an unknown restock is not found", func(t *testing.T) {
		_, err := svc.RestockArrive(as(staff), connect.NewRequest(&stockv1.RestockArriveRequest{WarehouseId: warehouse, TxId: 999999}))
		if codeOf(t, err) != connect.CodeNotFound {
			t.Fatalf("got %v", err)
		}
	})
}
