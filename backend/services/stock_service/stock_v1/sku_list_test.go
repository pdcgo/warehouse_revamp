package stock_v1_test

import (
	"slices"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
)

func TestSkuList(t *testing.T) {
	svc, _ := setup(t)
	mustRestock(t, svc, "R-1") // 701 and 702 on their way to the warehouse

	list := func(wh uint64, q string, limit uint32) ([]*stockv1.SkuRow, uint64) {
		t.Helper()

		resp, err := svc.SkuList(as(staff), connect.NewRequest(&stockv1.SkuListRequest{
			WarehouseId: wh, Q: q, Page: &commonv1.CommonPagination{Page: 1, Limit: limit},
		}))
		if err != nil {
			t.Fatal(err)
		}

		return resp.Msg.GetSkus(), resp.Msg.GetPageInfo().GetTotalItems()
	}

	ids := func(rows []*stockv1.SkuRow) []uint64 {
		out := []uint64{}
		for _, r := range rows {
			out = append(out, r.GetSkuId())
		}

		return out
	}

	t.Run("every SKU the warehouse has a statement for, with its figures and owner", func(t *testing.T) {
		rows, total := list(warehouse, "", 20)
		if !slices.Equal(ids(rows), []uint64{701, 702}) || total != 2 {
			t.Fatalf("%v of %d", ids(rows), total)
		}

		r := rows[0]
		if r.GetStockOngoing() <= 0 || r.GetStockReady() != 0 || r.GetTeamId() != seller || r.GetName() != "P701" {
			t.Fatalf("row: %v", r)
		}
	})

	t.Run("another warehouse holds nothing", func(t *testing.T) {
		if rows, _ := list(otherWh, "", 20); len(rows) != 0 {
			t.Fatalf("got %v", ids(rows))
		}
	})

	t.Run("q narrows, and a page is a window", func(t *testing.T) {
		if rows, _ := list(warehouse, "702", 20); !slices.Equal(ids(rows), []uint64{702}) {
			t.Fatalf("q: %v", ids(rows))
		}

		if rows, total := list(warehouse, "", 1); len(rows) != 1 || total != 2 {
			t.Fatalf("page: %v of %d", ids(rows), total)
		}
	})
}
