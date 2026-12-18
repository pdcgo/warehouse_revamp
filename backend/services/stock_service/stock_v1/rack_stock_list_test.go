package stock_v1_test

import (
	"context"
	"fmt"
	"slices"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
)

func rackStock(t *testing.T, svc *stock_v1.Service, req *stockv1.RackStockListRequest) *stockv1.RackStockListResponse {
	t.Helper()

	resp, err := svc.RackStockList(context.Background(), connect.NewRequest(req))
	if err != nil {
		t.Fatalf("rack stock: %v", err)
	}

	return resp.Msg
}

func TestRackStockList(t *testing.T) {
	svc, _ := setup(t)
	b, a, foreign := mustRack(t, svc, warehouse, "b-02"), mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, otherWh, "X-01")
	placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement {
		return []*stockv1.Placement{slot(i, 6, a), broken(i, 1, a), slot(i, 3, b), broken(j, 5, a)}
	})
	// A second slot of 701 on A-01 is summed; its emptied slot on b-02 must not show.
	mustMove(t, svc, b, a, &stockv1.RackMoveItem{SkuId: 701, Good: 3})
	placed(t, svc, "R-2", func(i, j uint64) []*stockv1.Placement { return []*stockv1.Placement{slot(i, 10, b), slot(j, 5, a)} })

	page := func(n, limit uint32) *commonv1.CommonPagination {
		return &commonv1.CommonPagination{Page: n, Limit: limit}
	}

	cases := map[string]struct {
		req   *stockv1.RackStockListRequest
		want  []string
		total uint64
	}{
		"one rack, by product": {
			&stockv1.RackStockListRequest{WarehouseId: warehouse, RackId: a, Page: page(1, 50)},
			[]string{"A-01 P701 9/1", "A-01 P702 5/5"}, 2,
		},
		"one product, by rack": {
			&stockv1.RackStockListRequest{WarehouseId: warehouse, SkuId: 701, Page: page(1, 50)},
			[]string{"A-01 P701 9/1", "b-02 P701 10/0"}, 2,
		},
		"both": {
			&stockv1.RackStockListRequest{WarehouseId: warehouse, RackId: b, SkuId: 701, Page: page(1, 50)},
			[]string{"b-02 P701 10/0"}, 1,
		},
		"searched": {
			&stockv1.RackStockListRequest{WarehouseId: warehouse, RackId: a, Q: "702", Page: page(1, 50)},
			[]string{"A-01 P702 5/5"}, 1,
		},
		"the second page":    {&stockv1.RackStockListRequest{WarehouseId: warehouse, SkuId: 701, Page: page(2, 1)}, []string{"b-02 P701 10/0"}, 2},
		"past the last page": {&stockv1.RackStockListRequest{WarehouseId: warehouse, SkuId: 701, Page: page(9, 50)}, []string{}, 2},
		"an empty rack":      {&stockv1.RackStockListRequest{WarehouseId: otherWh, RackId: foreign, Page: page(1, 50)}, []string{}, 0},
		"another warehouse's rack": {
			&stockv1.RackStockListRequest{WarehouseId: otherWh, RackId: a, Page: page(1, 50)}, []string{}, 0,
		},
	}

	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			resp := rackStock(t, svc, c.req)
			got := []string{}

			for _, r := range resp.GetRows() {
				got = append(got, fmt.Sprintf("%s %s %d/%d", r.GetRackName(), r.GetName(), r.GetGood(), r.GetBroken()))
			}

			if !slices.Equal(got, c.want) || resp.GetPageInfo().GetTotalItems() != c.total {
				t.Fatalf("got %v (%d), want %v (%d)", got, resp.GetPageInfo().GetTotalItems(), c.want, c.total)
			}
		})
	}
}
