package selling_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

func TestShopDetail_Returns(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := insertShop(t, db, 2, "Detail Shop", "D1", "tiktok")

	resp, err := svc.ShopDetail(context.Background(), connect.NewRequest(&sellingv1.ShopDetailRequest{
		TeamId: 2, ShopId: id,
	}))
	if err != nil {
		t.Fatalf("ShopDetail: %v", err)
	}

	got := resp.Msg.GetShop()
	if got.GetName() != "Detail Shop" || got.GetMarketplace() != marketplacev1.Marketplace_MARKETPLACE_TIKTOK {
		t.Fatalf("unexpected shop: %+v", got)
	}
}

// A shop belongs to team 2; team 3 must not read it via its own scope.
func TestShopDetail_CrossTeamIsolation(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := insertShop(t, db, 2, "Team 2 shop", "T2", "shopee")

	_, err := svc.ShopDetail(context.Background(), connect.NewRequest(&sellingv1.ShopDetailRequest{
		TeamId: 3, ShopId: id,
	}))
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("cross-team detail code = %v, want NotFound", connect.CodeOf(err))
	}
	wantRefusal(t, err, "shop_not_found")
}

// A CLOSED shop's page still reads — its status, its close date, its primary CS (a-closed-shop-locks-all-but-its-grants).
func TestShopDetail_AClosedShopReads(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := insertShop(t, db, 2, "Closed Shop", "CL1", "shopee")
	grantShop(t, db, id, 10, true)
	closed := closeShop(t, svc, 2, id)

	resp, err := svc.ShopDetail(context.Background(), connect.NewRequest(&sellingv1.ShopDetailRequest{
		TeamId: 2, ShopId: id,
	}))
	if err != nil {
		t.Fatalf("ShopDetail of a closed shop: %v", err)
	}

	got := resp.Msg.GetShop()
	if got.GetStatus() != sellingv1.ShopStatus_SHOP_STATUS_CLOSED || got.GetClosedAtUnix() != closed.GetClosedAtUnix() ||
		got.GetPrimaryUserId() != 10 {
		t.Fatalf("closed shop read as status %v, closed at %d, primary %d — want CLOSED, %d, 10",
			got.GetStatus(), got.GetClosedAtUnix(), got.GetPrimaryUserId(), closed.GetClosedAtUnix())
	}
}
