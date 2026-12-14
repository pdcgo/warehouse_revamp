package main

import (
	"context"
	"testing"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// ADJUST STOCK'S `integration` ACCEPTANCE GIVENS — docs/acceptances/inventory/adjustment.md 4, 8, 11 (backlog #196), on
// the inventory counts' integration harness (inventory_opname_acceptance_test.go): StockAdjust through the validator and
// the real access interceptor as the warehouse owner and admin; the debt read from liability's ledger and the stock
// loss from the warehouse's daily statement (ExpenseDaily, as the role).
//
// THE CASE every given shares: Rack 1 holds 5 of Product 1 — 1 in an older batch at Rp 10.000, 4 in batch #12 at
// Rp 12.000.

// iaxStocked is the case; it answers batch #12.
func (w *icxWorld) iaxStocked(t *testing.T) uint64 {
	t.Helper()

	w.receive(t, 1, 10_000)

	return w.receive(t, 4, 12_000)
}

// iaxAdjust is the WHEN: StockAdjust on Rack 1 through the interceptor, as the role.
func (w *icxWorld) iaxAdjust(t *testing.T, role role_basev1.Role, req *inventoryv1.StockAdjustRequest) {
	t.Helper()

	req.WarehouseId = icxWarehouse1
	req.ProductId = w.product1
	req.Place = &inventoryv1.StockAdjustRequest_RackId{RackId: w.rack1}

	_, err := w.stockC.StockAdjust(context.Background(), icxAs(t, w, icxPerson(icxWarehouse1, role), req))
	icxMust(t, role, "StockAdjust", err)
}

// 4 · warehouse:owner warehouse:admin (… · counted 3) · StockAdjust → the warehouse owes the selling team for the 2
// units · stock loss on the warehouse's daily statement. The 2 leave oldest first: 1 at Rp 10.000 and 1 of batch #12 at
// Rp 12.000.
func TestAdjustmentAcceptance_4_ARecountShortIsOwedAndOnTheStatement(t *testing.T) {
	icxEach(t, func(t *testing.T, role role_basev1.Role) {
		w := icxSeed(t)
		w.iaxStocked(t)

		w.iaxAdjust(t, role, &inventoryv1.StockAdjustRequest{OnHand: 3, Reason: "recount"})

		icxMoney(t, "the warehouse owes the selling team for the 2 units", w.warehouseOwes(t), 22_000)
		icxMoney(t, "stock loss on the warehouse's daily statement", w.stockLossToday(t, role), 22_000)
	})
}

// 8 · warehouse:owner warehouse:admin (… · 1 damaged from batch #12 · note) · StockAdjust → the warehouse owes the
// selling team for it · stock loss on the warehouse's daily statement.
func TestAdjustmentAcceptance_8_ADamagedUnitIsOwedAndOnTheStatement(t *testing.T) {
	icxEach(t, func(t *testing.T, role role_basev1.Role) {
		w := icxSeed(t)
		batch12 := w.iaxStocked(t)

		w.iaxAdjust(t, role, &inventoryv1.StockAdjustRequest{
			ReasonType: inventoryv1.StockAdjustReason_STOCK_ADJUST_REASON_DAMAGED, BatchId: batch12, Quantity: 1, Reason: "dropped",
		})

		icxMoney(t, "the warehouse owes the selling team for it", w.warehouseOwes(t), 12_000)
		icxMoney(t, "stock loss on the warehouse's daily statement", w.stockLossToday(t, role), 12_000)
	})
}

// 11 · warehouse:owner warehouse:admin (… · 1 lost from batch #12 · note) · StockAdjust → the warehouse owes the
// selling team for it · stock loss on the warehouse's daily statement.
func TestAdjustmentAcceptance_11_ALostUnitIsOwedAndOnTheStatement(t *testing.T) {
	icxEach(t, func(t *testing.T, role role_basev1.Role) {
		w := icxSeed(t)
		batch12 := w.iaxStocked(t)

		w.iaxAdjust(t, role, &inventoryv1.StockAdjustRequest{
			ReasonType: inventoryv1.StockAdjustReason_STOCK_ADJUST_REASON_LOST, BatchId: batch12, Quantity: 1, Reason: "not on the shelf",
		})

		icxMoney(t, "the warehouse owes the selling team for it", w.warehouseOwes(t), 12_000)
		icxMoney(t, "stock loss on the warehouse's daily statement", w.stockLossToday(t, role), 12_000)
	})
}
