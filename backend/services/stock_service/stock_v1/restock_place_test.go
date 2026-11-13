package stock_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

func TestRestockPlace(t *testing.T) {
	svc, db := setup(t)

	rack := mustRack(t, svc, warehouse, "A-01")
	foreignRack := mustRack(t, svc, otherWh, "A-01")

	tx := mustRestock(t, svc, "R-1")
	items := detail(t, svc, warehouse, tx).GetItems()
	a, b := items[0].GetId(), items[1].GetId()

	place := func(warehouseID uint64, placements ...*stockv1.Placement) error {
		_, err := svc.RestockPlace(as(staff), connect.NewRequest(&stockv1.RestockPlaceRequest{
			WarehouseId: warehouseID, TxId: tx, Placements: placements,
		}))

		return err
	}

	t.Run("an ongoing restock is not placed before it arrives", func(t *testing.T) {
		if codeOf(t, place(warehouse, slot(a, 10, rack), slot(b, 5, rack))) != connect.CodeFailedPrecondition {
			t.Fatal("placed an ongoing restock")
		}
	})

	// 16.000 shipping and 5.000 extra over 15 units: 1.066 and 333 a unit, rounded down.
	_, err := svc.RestockArrive(as(staff), connect.NewRequest(&stockv1.RestockArriveRequest{
		WarehouseId: warehouse, TxId: tx, AdditionalShippingFee: &stockv1.AdditionalShippingFee{Value: 5000},
	}))
	if err != nil {
		t.Fatal(err)
	}

	refused := map[string][]*stockv1.Placement{
		"a line short of its count":          {slot(a, 9, rack), slot(b, 5, rack)},
		"a line over its count":              {slot(a, 10, rack), lost(a, 1), slot(b, 5, rack)},
		"a line missing":                     {slot(a, 10, rack)},
		"an item of another restock":         {slot(a, 10, rack), slot(b, 5, rack), lost(999999, 1)},
		"a rack of another warehouse":        {slot(a, 10, foreignRack), slot(b, 5, rack)},
		"a broken rack of another warehouse": {slot(a, 8, rack), broken(a, 2, foreignRack), slot(b, 5, rack)},
	}

	for name, placements := range refused {
		t.Run(name+" is refused", func(t *testing.T) {
			if codeOf(t, place(warehouse, placements...)) != connect.CodeInvalidArgument {
				t.Fatal("accepted")
			}
		})
	}

	t.Run("another warehouse may not place it", func(t *testing.T) {
		if codeOf(t, place(otherWh, slot(a, 10, rack), slot(b, 5, rack))) != connect.CodePermissionDenied {
			t.Fatal("placed by another warehouse")
		}
	})

	err = place(warehouse, slot(a, 7, rack), broken(a, 2, rack), lost(a, 1), slot(b, 5, rack))
	if err != nil {
		t.Fatal(err)
	}

	var slots []m.SkuSlot

	err = db.Where("tx_id = ?", tx).Order("id").Find(&slots).Error
	if err != nil {
		t.Fatal(err)
	}

	// 701: 100.000 / 10 = 10.000. 702: 52.000 / 5 = 10.400.
	if len(slots) != 2 || slots[0].UnitPrice != 10000 || slots[1].UnitPrice != 10400 ||
		slots[0].UnitShippingCost != 1066 || slots[0].UnitAdditionalShippingCost != 333 {
		t.Fatalf("slots: %+v", slots)
	}

	if s := statement(t, db, 701); s.StockOngoing != 0 || s.StockReady != 7 || s.StockBroken != 2 || s.StockLost != 1 {
		t.Fatalf("701: %+v", s)
	}

	if s := statement(t, db, 702); s.StockOngoing != 0 || s.StockReady != 5 {
		t.Fatalf("702: %+v", s)
	}

	if got := detail(t, svc, warehouse, tx).GetRestock().GetStatus(); got != stockv1.RestockStatus_RESTOCK_STATUS_APPROVED {
		t.Fatalf("status %v", got)
	}

	t.Run("an approved restock is not placed twice", func(t *testing.T) {
		if codeOf(t, place(warehouse, slot(a, 10, rack), slot(b, 5, rack))) != connect.CodeFailedPrecondition {
			t.Fatal("placed twice")
		}
	})
}
