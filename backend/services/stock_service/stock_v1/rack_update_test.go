package stock_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

func TestRackUpdate(t *testing.T) {
	svc, db := setup(t)

	a := mustRack(t, svc, warehouse, "A-01")
	mustRack(t, svc, warehouse, "A-02")

	pic := "https://example.test/a.jpg"

	_, err := svc.RackUpdate(as(staff), connect.NewRequest(&stockv1.RackUpdateRequest{
		WarehouseId: warehouse, RackId: a, Name: "A-01-ATAS", ImageUrl: &pic,
	}))
	if err != nil {
		t.Fatal(err)
	}

	var got m.Rack

	err = db.First(&got, a).Error
	if err != nil {
		t.Fatal(err)
	}

	if got.Name != "A-01-ATAS" || got.ImageURL == nil || *got.ImageURL != pic {
		t.Fatalf("got %+v", got)
	}

	t.Run("an unset picture stays", func(t *testing.T) {
		_, err := svc.RackUpdate(as(staff), connect.NewRequest(&stockv1.RackUpdateRequest{WarehouseId: warehouse, RackId: a, Name: "A-01-B"}))
		if err != nil {
			t.Fatal(err)
		}

		var again m.Rack

		err = db.First(&again, a).Error
		if err != nil || again.Name != "A-01-B" || again.ImageURL == nil || *again.ImageURL != pic {
			t.Fatalf("got %+v, %v", again, err)
		}
	})

	t.Run("an empty picture removes it", func(t *testing.T) {
		none := ""

		_, err := svc.RackUpdate(as(staff), connect.NewRequest(&stockv1.RackUpdateRequest{
			WarehouseId: warehouse, RackId: a, Name: "A-01-ATAS", ImageUrl: &none,
		}))
		if err != nil {
			t.Fatal(err)
		}

		var again m.Rack

		err = db.First(&again, a).Error
		if err != nil || again.ImageURL != nil {
			t.Fatalf("got %+v, %v", again, err)
		}
	})

	t.Run("a clash with another rack is refused", func(t *testing.T) {
		_, err := svc.RackUpdate(as(staff), connect.NewRequest(&stockv1.RackUpdateRequest{WarehouseId: warehouse, RackId: a, Name: "a-02"}))
		if codeOf(t, err) != connect.CodeAlreadyExists {
			t.Fatalf("got %v", err)
		}
	})

	t.Run("another warehouse's rack is not found", func(t *testing.T) {
		_, err := svc.RackUpdate(as(staff), connect.NewRequest(&stockv1.RackUpdateRequest{WarehouseId: otherWh, RackId: a, Name: "X"}))
		if codeOf(t, err) != connect.CodeNotFound {
			t.Fatalf("got %v", err)
		}
	})
}
