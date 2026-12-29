package inventory_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// THE OPEN LOSSES *BUAT BATCH* NAMES UNDER A LINE (docs/business/inventory/batch_decision.md
// #the-selling-owner-creates-a-batch, point 7 — the notice before the form is sent; backlog #560): per product asked,
// the team's lost units in that warehouse that no found has claimed back — what the created batch's Terima would claim
// first. On cbaStocked's Gudang 5:
//
//	Kaos   batch 2 loses 1, batch 1 loses 2           → 3 open
//	       a created batch of Kaos 2 is received      → claims the oldest 1 and 1 of the next → 1 open
//	Celana never stocked, never lost                  → absent
func TestCreatedBatchOpenLosses_TheTeamsUnclaimedLostUnitsPerProduct(t *testing.T) {
	f := cbaStocked(t)

	ask := func(products ...uint64) map[uint64]int64 {
		t.Helper()

		res, err := f.svc.CreatedBatchOpenLosses(cbOwnerCtx(), connect.NewRequest(&inventoryv1.CreatedBatchOpenLossesRequest{
			TeamId: otMelati, WarehouseId: otWarehouse, ProductIds: products,
		}))
		if err != nil {
			t.Fatalf("open losses of %v: %v", products, err)
		}

		out := map[uint64]int64{}
		for _, l := range res.Msg.GetLosses() {
			out[l.GetProductId()] = l.GetUnits()
		}

		return out
	}

	if got := ask(cbaKaos, cbaCelana); len(got) != 0 {
		t.Fatalf("before any loss: %v, want none", got)
	}

	bs := f.batches(t, cbaKaos)
	f.lose(t, bs[1], f.rakB, 1)
	f.lose(t, bs[0], f.rakA, 2)

	if got := ask(cbaKaos, cbaCelana); len(got) != 1 || got[cbaKaos] != 3 {
		t.Fatalf("after losing 1 + 2 Kaos: %v, want Kaos 3 and Celana absent", got)
	}

	// Another warehouse's register is not this one's.
	res, err := f.svc.CreatedBatchOpenLosses(cbOwnerCtx(), connect.NewRequest(&inventoryv1.CreatedBatchOpenLossesRequest{
		TeamId: otMelati, WarehouseId: otWarehouse + 1, ProductIds: []uint64{cbaKaos},
	}))
	if err != nil || len(res.Msg.GetLosses()) != 0 {
		t.Fatalf("another warehouse: %v, %v — want none", res, err)
	}

	// The created batch's Terima claims 2 of the 3; the notice then names the 1 still open.
	f.mustAccept(t, f.create(t, cbaLine(cbaKaos, 2, 15000)))

	if got := ask(cbaKaos); got[cbaKaos] != 1 {
		t.Fatalf("after a created batch of 2 claimed 2: %v, want Kaos 1", got)
	}
}
