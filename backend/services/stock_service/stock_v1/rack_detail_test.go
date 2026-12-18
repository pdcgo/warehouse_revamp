package stock_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
)

func rackDetail(svc *stock_v1.Service, wh, rack uint64) (*stockv1.RackDetailResponse, error) {
	resp, err := svc.RackDetail(context.Background(), connect.NewRequest(&stockv1.RackDetailRequest{WarehouseId: wh, RackId: rack}))
	if err != nil {
		return nil, err
	}

	return resp.Msg, nil
}

func TestRackDetail(t *testing.T) {
	svc, _ := setup(t)
	a, b := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02")
	placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement {
		return []*stockv1.Placement{slot(i, 6, a), broken(i, 1, a), lost(i, 3), slot(j, 5, a)}
	})
	// 702 has left the rack, its emptied slot stays behind and must not count.
	mustMove(t, svc, a, b, &stockv1.RackMoveItem{SkuId: 702, Good: 5})

	got, err := rackDetail(svc, warehouse, a)
	if err != nil {
		t.Fatal(err)
	}

	r := got.GetRack()
	if r.GetId() != a || r.GetName() != "A-01" || r.GetWarehouseId() != warehouse || r.GetCreatedAt() == nil ||
		r.GetSkuCount() != 1 || r.GetSkuSum() != 7 || got.GetGood() != 6 || got.GetBroken() != 1 {
		t.Fatalf("got %+v", got)
	}

	empty, err := rackDetail(svc, warehouse, mustRack(t, svc, warehouse, "C-03"))
	if err != nil || empty.GetRack().GetSkuSum() != 0 || empty.GetGood() != 0 {
		t.Fatalf("an empty rack: %+v, %v", empty, err)
	}

	for name, at := range map[string][2]uint64{"another warehouse's": {otherWh, a}, "unknown": {warehouse, 999_999_999}} {
		if _, err := rackDetail(svc, at[0], at[1]); codeOf(t, err) != connect.CodeNotFound {
			t.Fatalf("%s rack: %v", name, err)
		}
	}
}
