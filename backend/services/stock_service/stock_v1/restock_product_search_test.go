package stock_v1_test

import (
	"slices"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
)

func TestRestockProductSearch(t *testing.T) {
	svc, _ := setup(t)
	mustRestock(t, svc, "R-1") // the seller's lines: 701 and 702, going to the warehouse

	search := func(team uint64, q string, limit uint32) ([]uint64, uint64) {
		t.Helper()

		resp, err := svc.RestockProductSearch(as(staff), connect.NewRequest(&stockv1.RestockProductSearchRequest{
			TeamId: team, Q: q, Page: &commonv1.CommonPagination{Page: 1, Limit: limit},
		}))
		if err != nil {
			t.Fatal(err)
		}

		ids := []uint64{}
		for _, p := range resp.Msg.GetProducts() {
			ids = append(ids, p.GetId())
		}

		return ids, resp.Msg.GetPageInfo().GetTotalItems()
	}

	t.Run("the products on the restocks a team may list — the selling team's and the warehouse's alike", func(t *testing.T) {
		for _, team := range []uint64{seller, warehouse} {
			if ids, total := search(team, "", 20); !slices.Equal(ids, []uint64{701, 702}) || total != 2 {
				t.Fatalf("team %d: %v of %d", team, ids, total)
			}
		}
	})

	t.Run("a warehouse no restock went to finds nothing", func(t *testing.T) {
		if ids, _ := search(otherWh, "", 20); len(ids) != 0 {
			t.Fatalf("got %v", ids)
		}
	})

	t.Run("q narrows, and a page is a window of the matches", func(t *testing.T) {
		if ids, _ := search(warehouse, "702", 20); !slices.Equal(ids, []uint64{702}) {
			t.Fatalf("q: %v", ids)
		}

		if ids, total := search(warehouse, "", 1); len(ids) != 1 || total != 2 {
			t.Fatalf("page: %v of %d", ids, total)
		}
	})
}
