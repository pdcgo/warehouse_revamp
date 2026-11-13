package stock_v1_test

import (
	"slices"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
)

func TestRestockCreatorList(t *testing.T) {
	svc, _ := setup(t)

	mustRestock(t, svc, "R-1") // raised by cs

	_, err := svc.RestockCreate(as(staff), connect.NewRequest(restockReq("R-2")))
	if err != nil {
		t.Fatal(err)
	}

	mustRestock(t, svc, "R-3") // cs again — still one row for cs

	creators := func(team uint64) []uint64 {
		resp, err := svc.RestockCreatorList(as(staff), connect.NewRequest(&stockv1.RestockCreatorListRequest{
			TeamId: team, Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
		}))
		if err != nil {
			t.Fatal(err)
		}

		if resp.Msg.GetPageInfo().GetTotalItems() != uint64(len(resp.Msg.GetUserIds())) {
			t.Fatalf("total %d for %v", resp.Msg.GetPageInfo().GetTotalItems(), resp.Msg.GetUserIds())
		}

		return resp.Msg.GetUserIds()
	}

	// cs raised R-3, the latest restock, so cs comes first — once, though cs raised two.
	for _, team := range []uint64{seller, warehouse} {
		if got := creators(team); !slices.Equal(got, []uint64{cs, staff}) {
			t.Fatalf("team %d: %v", team, got)
		}
	}

	if got := creators(otherSeller); len(got) != 0 {
		t.Fatalf("other team: %v", got)
	}
}
