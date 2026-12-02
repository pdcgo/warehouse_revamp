package inventory_v1_test

import (
	"context"
	"testing"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// ADJUST STOCK'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/inventory/adjustment.md (backlog #196), one test per id
// (TestAdjustmentAcceptance_<id>_…), one subtest per role the given names (the warehouse owner and admin), each in a
// database of its own, on the inventory counts' harness (opname_acceptance_test.go). The WHEN is
// InventoryService/StockAdjust through the validator and the real access interceptor, as the role.
//
// THE CASE every given shares: Rack 1 holds 5 of Product 1 — 1 in an older batch at Rp 10.000, 4 in batch #12 at
// Rp 12.000.

// aacStocked is the case: the older batch, then batch #12.
func (w *icWorld) aacStocked(t *testing.T) (older, batch12 uint64) {
	t.Helper()

	older = w.receive(t, icProduct1, 10_000, icPut{w.rack1, 1})
	batch12 = w.receive(t, icProduct1, 12_000, icPut{w.rack1, 4})

	return older, batch12
}

// aacAdjust is the WHEN: StockAdjust on Rack 1 through the interceptor, as the role.
func (w *icWorld) aacAdjust(t *testing.T, role role_basev1.Role, req *inventoryv1.StockAdjustRequest) {
	t.Helper()

	req.WarehouseId = icWarehouse1
	req.ProductId = icProduct1
	req.Place = &inventoryv1.StockAdjustRequest_RackId{RackId: w.rack1}

	_, err := w.stock().StockAdjust(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), req))
	icMust(t, role, "StockAdjust", err)
}

// aacStockOf is a batch's units left.
func (w *icWorld) aacStockOf(t *testing.T, batch uint64) int64 {
	t.Helper()

	var b models.Batch

	err := w.db.Take(&b, batch).Error
	if err != nil {
		t.Fatalf("batch %d: %v", batch, err)
	}

	return b.StockCount
}

// aacProblem is the one problem row an adjust of batch #12 wrote, as (type, units, price).
func (w *icWorld) aacProblem(t *testing.T, then string, kind models.ProblemType, price float64) {
	t.Helper()

	ps := w.problems(t, icProduct1)
	if len(ps) != 1 || ps[0].ProblemType != kind || ps[0].ProblemStockCount != 1 || !san_money.Equal(ps[0].PriceUnit, price) {
		t.Fatalf("%s: recorded %+v — want %s 1 at Rp %v", then, ps, kind, price)
	}
}

// 3 · warehouse:owner warehouse:admin (Rack 1 · Product 1 5 in system: 1 in an older batch at Rp 10.000, 4 in batch #12
// at Rp 12.000 · counted 3) · StockAdjust → ready stock of Product 1 on Rack 1 decreases by 2 · taken from Product 1's
// oldest batches first · recorded in lost stock analytic metric.
func TestAdjustmentAcceptance_3_ARecountShortTakesTheOldestFirst(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		older, batch12 := w.aacStocked(t)

		w.aacAdjust(t, role, &inventoryv1.StockAdjustRequest{OnHand: 3, Reason: "recount"})

		if a := w.onRack(t, icProduct1, w.rack1); a != 3 {
			t.Fatalf("Rack 1 holds %d — want 5 − 2 = 3", a)
		}

		if o, b := w.aacStockOf(t, older), w.aacStockOf(t, batch12); o != 0 || b != 3 {
			t.Fatalf("older batch %d, batch #12 %d — want 0 and 3: the oldest taken first", o, b)
		}
	})
}

// 3, its third then — recorded in lost stock analytic metric. A recount's shortfall writes the count's `lost` rows, one
// per batch it took at that batch's price (a-recount-shortfall-is-written-off-and-owed, a-shortage-writes-a-row-per-batch
// — backlog #226), so the Lost stock metric counts the 2 short: 1 from the older batch at Rp 10.000 and 1 from batch #12
// at Rp 12.000, Rp 22.000 in all.
func TestAdjustmentAcceptance_3_ARecountShortIsInTheLostMetric(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.aacStocked(t)

		w.aacAdjust(t, role, &inventoryv1.StockAdjustRequest{OnHand: 3, Reason: "recount"})

		lost := w.lostToday(t, role)
		if lost.GetLostCount() != 2 || !san_money.Equal(lost.GetLostAmount(), 22_000) {
			t.Fatalf("lost stock metric today: %+v — want the 2 short recorded as lost, Rp 10.000 + Rp 12.000", lost)
		}
	})
}

// 5 · warehouse:owner warehouse:admin (… · counted 7) · StockAdjust → ready stock of Product 1 on Rack 1 increases by 2 ·
// a new batch at Product 1's newest price here · no debt between the warehouse and the selling team changes.
func TestAdjustmentAcceptance_5_ARecountOverIsANewBatchAtTheNewestPrice(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.aacStocked(t)

		w.aacAdjust(t, role, &inventoryv1.StockAdjustRequest{OnHand: 7, Reason: "recount"})

		if a := w.onRack(t, icProduct1, w.rack1); a != 7 {
			t.Fatalf("Rack 1 holds %d — want 5 + 2 = 7", a)
		}

		bs := w.batches(t, icProduct1)
		if len(bs) != 3 || bs[2].StockCount != 2 || !san_money.Equal(bs[2].PriceUnit, 12_000) {
			t.Fatalf("batches %+v — want a new batch of 2 at the newest Rp 12.000", bs)
		}

		w.noDebtChanges(t, "a recount over")
	})
}

// 7 · warehouse:owner warehouse:admin (… · 1 damaged from batch #12 · note) · StockAdjust → broken 1 recorded at batch
// #12's price · not counted in lost stock.
func TestAdjustmentAcceptance_7_ADamagedIsBrokenNotLost(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		_, batch12 := w.aacStocked(t)

		w.aacAdjust(t, role, &inventoryv1.StockAdjustRequest{
			ReasonType: inventoryv1.StockAdjustReason_STOCK_ADJUST_REASON_DAMAGED, BatchId: batch12, Quantity: 1, Reason: "dropped",
		})

		w.aacProblem(t, "a damaged unit", models.ProblemBroken, 12_000)

		if lost := w.lostToday(t, role); lost.GetLostCount() != 0 {
			t.Fatalf("lost stock metric today: %+v — want nothing: a damaged unit is not lost", lost)
		}
	})
}

// 10 · warehouse:owner warehouse:admin (… · 1 lost from batch #12 · note) · StockAdjust → lost 1 recorded at batch #12's
// price · recorded in lost stock analytic metric.
func TestAdjustmentAcceptance_10_ALostIsRecordedAndCounted(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		_, batch12 := w.aacStocked(t)

		w.aacAdjust(t, role, &inventoryv1.StockAdjustRequest{
			ReasonType: inventoryv1.StockAdjustReason_STOCK_ADJUST_REASON_LOST, BatchId: batch12, Quantity: 1, Reason: "not on the shelf",
		})

		w.aacProblem(t, "a lost unit", models.ProblemLost, 12_000)

		if lost := w.lostToday(t, role); lost.GetLostCount() != 1 {
			t.Fatalf("lost stock metric today: %+v — want lost 1", lost)
		}
	})
}
