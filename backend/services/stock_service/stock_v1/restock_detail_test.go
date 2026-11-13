package stock_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
)

func TestRestockDetail(t *testing.T) {
	svc, _ := setup(t)

	tx := mustRestock(t, svc, "R-1")

	t.Run("a team with no part in it reads NotFound", func(t *testing.T) {
		for _, team := range []uint64{otherSeller, otherWh} {
			_, err := svc.RestockDetail(as(staff), connect.NewRequest(&stockv1.RestockDetailRequest{TeamId: team, TxId: tx}))
			if codeOf(t, err) != connect.CodeNotFound {
				t.Fatalf("team %d: %v", team, err)
			}
		}
	})

	t.Run("before placement a line has no unit costs", func(t *testing.T) {
		got := detail(t, svc, warehouse, tx)
		if len(got.GetItems()) != 2 || got.GetItems()[0].UnitPrice != nil || len(got.GetPlacements()) != 0 {
			t.Fatalf("got %+v", got)
		}
	})

	t.Run("after placement: the steps, the frozen costs, where each unit went", func(t *testing.T) {
		rack := mustRack(t, svc, warehouse, "A-01")
		mustArrive(t, svc, tx)

		items := detail(t, svc, warehouse, tx).GetItems()

		_, err := svc.RestockPlace(as(staff), connect.NewRequest(&stockv1.RestockPlaceRequest{
			WarehouseId: warehouse, TxId: tx,
			Placements: []*stockv1.Placement{slot(items[0].GetId(), 9, rack), lost(items[0].GetId(), 1), slot(items[1].GetId(), 5, rack)},
		}))
		if err != nil {
			t.Fatal(err)
		}

		got := detail(t, svc, seller, tx)
		if len(got.GetLogs()) != 3 || got.GetLogs()[2].GetStatus() != stockv1.RestockStatus_RESTOCK_STATUS_APPROVED {
			t.Fatalf("logs: %v", got.GetLogs())
		}

		if got.GetItems()[0].GetUnitPrice() != 10000 {
			t.Fatalf("unit price: %v", got.GetItems()[0])
		}

		if len(got.GetPlacements()) != 3 || got.GetPlacements()[0].GetRackName() != "A-01" ||
			got.GetPlacements()[2].GetKind() != stockv1.PlacedKind_PLACED_KIND_LOST {
			t.Fatalf("placements: %v", got.GetPlacements())
		}
	})
}
