package stock_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
)

func TestRestockCreate(t *testing.T) {
	svc, db := setup(t)

	tx := mustRestock(t, svc, "JNE-001")

	got := detail(t, svc, seller, tx)
	if got.GetRestock().GetStatus() != stockv1.RestockStatus_RESTOCK_STATUS_ONGOING || got.GetLogs()[0].GetCreatedBy() != cs {
		t.Fatalf("an ongoing restock logged by the caller: %+v", got.GetRestock())
	}

	if s := statement(t, db, 701); s.StockOngoing != 10 || s.StockReady != 0 {
		t.Fatalf("701 is 10 on the way: %+v", s)
	}

	t.Run("kunci resi: a receipt in use is refused, case-blind", func(t *testing.T) {
		_, err := svc.RestockCreate(as(cs), connect.NewRequest(restockReq("jne-001")))
		if codeOf(t, err) != connect.CodeAlreadyExists {
			t.Fatalf("got %v", err)
		}
	})

	t.Run("a cancelled restock frees its receipt", func(t *testing.T) {
		_, err := svc.RestockCancel(as(cs), connect.NewRequest(&stockv1.RestockCancelRequest{TeamId: seller, TxId: tx}))
		if err != nil {
			t.Fatal(err)
		}

		mustRestock(t, svc, "JNE-001")
	})

	t.Run("one product of another team refuses the whole restock", func(t *testing.T) {
		req := restockReq("JNE-002")
		req.Items = append(req.Items, &stockv1.RestockCreateItem{SkuId: 703, SupplierId: 31, Count: 1})

		_, err := svc.RestockCreate(as(cs), connect.NewRequest(req))
		if codeOf(t, err) != connect.CodeInvalidArgument {
			t.Fatalf("got %v", err)
		}
	})

	t.Run("dibayar-dari-rekening-operasional-tim: only an active operational account of the team pays", func(t *testing.T) {
		for _, id := range []uint64{2, 3, 99} {
			req := restockReq("JNE-PAY")
			req.PaymentId = id

			_, err := svc.RestockCreate(as(cs), connect.NewRequest(req))
			if codeOf(t, err) != connect.CodeFailedPrecondition {
				t.Fatalf("account %d: got %v", id, err)
			}
		}
	})

	t.Run("a line keeps its store and the restock its receipt photo", func(t *testing.T) {
		req := restockReq("JNE-STORE")
		store, photo := uint64(51), "doc-receipt-1"
		req.Items[0].SupplierChannelId = &store
		req.ReceiptImageUrl = &photo

		res, err := svc.RestockCreate(as(cs), connect.NewRequest(req))
		if err != nil {
			t.Fatal(err)
		}

		got := detail(t, svc, seller, res.Msg.GetTxId())
		if got.GetItems()[0].GetSupplierChannelId() != 51 || got.GetItems()[1].SupplierChannelId != nil {
			t.Fatalf("store 51 on the first line only: %+v", got.GetItems())
		}

		if got.GetRestock().GetReceiptImageUrl() != photo {
			t.Fatalf("the receipt photo is kept: %+v", got.GetRestock())
		}
	})

	t.Run("a store of another supplier, or an unknown one, refuses the restock", func(t *testing.T) {
		for _, store := range []uint64{52, 99} {
			req := restockReq("JNE-BADSTORE")
			req.Items[0].SupplierChannelId = &store

			_, err := svc.RestockCreate(as(cs), connect.NewRequest(req))
			if codeOf(t, err) != connect.CodeInvalidArgument {
				t.Fatalf("store %d: got %v", store, err)
			}
		}
	})

	t.Run("an unknown product is refused", func(t *testing.T) {
		req := restockReq("JNE-003")
		req.Items[0].SkuId = 799

		_, err := svc.RestockCreate(as(cs), connect.NewRequest(req))
		if codeOf(t, err) != connect.CodeInvalidArgument {
			t.Fatalf("got %v", err)
		}
	})

	t.Run("the destination must be a warehouse", func(t *testing.T) {
		req := restockReq("JNE-004")
		req.WarehouseId = otherSeller

		_, err := svc.RestockCreate(as(cs), connect.NewRequest(req))
		if codeOf(t, err) != connect.CodeInvalidArgument {
			t.Fatalf("got %v", err)
		}
	})
}
