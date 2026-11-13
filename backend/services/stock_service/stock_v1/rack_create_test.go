package stock_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
)

func TestRackCreate(t *testing.T) {
	svc, _ := setup(t)

	if id := mustRack(t, svc, warehouse, " A-01 "); id == 0 {
		t.Fatal("no id")
	}

	t.Run("a name is unique in its warehouse, case-blind", func(t *testing.T) {
		_, err := svc.RackCreate(as(staff), connect.NewRequest(&stockv1.RackCreateRequest{WarehouseId: warehouse, Name: "a-01"}))
		if codeOf(t, err) != connect.CodeAlreadyExists {
			t.Fatalf("got %v", err)
		}
	})

	t.Run("another warehouse may use the same name", func(t *testing.T) {
		mustRack(t, svc, otherWh, "A-01")
	})

	t.Run("a blank name is refused", func(t *testing.T) {
		_, err := svc.RackCreate(as(staff), connect.NewRequest(&stockv1.RackCreateRequest{WarehouseId: warehouse, Name: "   "}))
		if codeOf(t, err) != connect.CodeInvalidArgument {
			t.Fatalf("got %v", err)
		}
	})
}
