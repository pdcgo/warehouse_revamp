package stock_v1_test

import (
	"slices"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
)

func listRacks(t *testing.T, svc *stock_v1.Service, req *stockv1.RackListRequest) (ids []uint64, racks map[uint64]*stockv1.Rack) {
	t.Helper()

	req.WarehouseId = warehouse
	req.Page = &commonv1.CommonPagination{Page: 1, Limit: 50}

	resp, err := svc.RackList(as(staff), connect.NewRequest(req))
	if err != nil {
		t.Fatal(err)
	}

	for _, item := range resp.Msg.GetItems() {
		if r := item.GetRack(); r != nil {
			racks = r.GetMapData()
		}
	}

	return resp.Msg.GetIds(), racks
}

func TestRackList(t *testing.T) {
	svc, _ := setup(t)

	a := mustRack(t, svc, warehouse, "A-01")
	b := mustRack(t, svc, warehouse, "A-02")
	empty := mustRack(t, svc, warehouse, "B-01")
	mustRack(t, svc, otherWh, "A-01")

	// 701: 8 good on A-01, 2 broken on A-02. 702: 5 good on A-01.
	tx := mustRestock(t, svc, "R-1")
	mustArrive(t, svc, tx)

	items := detail(t, svc, warehouse, tx).GetItems()

	_, err := svc.RestockPlace(as(staff), connect.NewRequest(&stockv1.RestockPlaceRequest{
		WarehouseId: warehouse, TxId: tx,
		Placements: []*stockv1.Placement{slot(items[0].GetId(), 8, a), broken(items[0].GetId(), 2, b), slot(items[1].GetId(), 5, a)},
	}))
	if err != nil {
		t.Fatal(err)
	}

	ids, racks := listRacks(t, svc, &stockv1.RackListRequest{})

	if !slices.Equal(ids, []uint64{a, b, empty}) {
		t.Fatalf("default order by name: %v", ids)
	}

	if r := racks[a]; r.GetSkuCount() != 2 || r.GetSkuSum() != 13 {
		t.Fatalf("A-01 holds 2 SKUs, 13 units: %+v", r)
	}

	// isi-rak-menjumlah-baik-dan-rusak: broken units count on their rack.
	if r := racks[b]; r.GetSkuCount() != 1 || r.GetSkuSum() != 2 {
		t.Fatalf("A-02 holds 2 broken: %+v", r)
	}

	t.Run("empty only", func(t *testing.T) {
		ids, _ := listRacks(t, svc, &stockv1.RackListRequest{Filter: &stockv1.RackListFilter{EmptyOnly: true}})
		if !slices.Equal(ids, []uint64{empty}) {
			t.Fatalf("got %v", ids)
		}
	})

	t.Run("by units, fullest first", func(t *testing.T) {
		ids, _ := listRacks(t, svc, &stockv1.RackListRequest{Sort: &stockv1.RackListFilterSort{
			S: &stockv1.RackListFilterSort_Rack{Rack: stockv1.RackRowSort_RACK_ROW_SORT_SKU_SUM},
		}})
		if !slices.Equal(ids, []uint64{a, b, empty}) {
			t.Fatalf("got %v", ids)
		}
	})

	t.Run("an exact name comes first", func(t *testing.T) {
		mustRack(t, svc, warehouse, "A-1")
		mustRack(t, svc, warehouse, "A-10")

		// Name Z→A would put A-10 first; the exact match still leads.
		ids, racks := listRacks(t, svc, &stockv1.RackListRequest{
			Filter: &stockv1.RackListFilter{Q: "a-1"},
			Sort: &stockv1.RackListFilterSort{
				SortType: commonv1.CommonSortType_COMMON_SORT_TYPE_DESC,
				S:        &stockv1.RackListFilterSort_Rack{Rack: stockv1.RackRowSort_RACK_ROW_SORT_NAME},
			},
		})
		if len(ids) != 2 || racks[ids[0]].GetName() != "A-1" {
			t.Fatalf("got %v", ids)
		}
	})
}
