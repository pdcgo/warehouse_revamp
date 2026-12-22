package selling_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

func listUsers(t *testing.T, svc interface {
	ShopUserList(context.Context, *connect.Request[sellingv1.ShopUserListRequest]) (*connect.Response[sellingv1.ShopUserListResponse], error)
}, teamID, shopID uint64) []uint64 {
	t.Helper()

	resp, err := svc.ShopUserList(context.Background(), connect.NewRequest(&sellingv1.ShopUserListRequest{
		TeamId: teamID,
		Filter: &sellingv1.ShopUserListFilter{ShopId: shopID},
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("ShopUserList: %v", err)
	}

	// The user ids now live in the guideline `ids` channel.
	return resp.Msg.GetIds()
}

func TestShopUser_AddListRemove(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	ctx := context.Background()

	shopID := insertShop(t, db, 2, "Shop", "S1", "shopee")

	for _, uid := range []uint64{10, 11} {
		_, err := svc.ShopUserAdd(ctx, connect.NewRequest(&sellingv1.ShopUserAddRequest{
			TeamId: 2, ShopId: shopID, UserId: uid,
		}))
		if err != nil {
			t.Fatalf("ShopUserAdd %d: %v", uid, err)
		}
	}

	// Idempotent: adding an existing grant is a no-op success.
	_, err := svc.ShopUserAdd(ctx, connect.NewRequest(&sellingv1.ShopUserAddRequest{TeamId: 2, ShopId: shopID, UserId: 10}))
	if err != nil {
		t.Fatalf("re-add: %v", err)
	}

	if got := listUsers(t, svc, 2, shopID); len(got) != 2 {
		t.Fatalf("users = %v, want 2", got)
	}

	// Remove one; the other stays.
	_, err = svc.ShopUserRemove(ctx, connect.NewRequest(&sellingv1.ShopUserRemoveRequest{TeamId: 2, ShopId: shopID, UserId: 10}))
	if err != nil {
		t.Fatalf("ShopUserRemove: %v", err)
	}

	got := listUsers(t, svc, 2, shopID)
	if len(got) != 1 || got[0] != 11 {
		t.Fatalf("after remove: %v, want [11]", got)
	}
}

// A shop belongs to team 2; team 3 must not touch its access list.
func TestShopUser_CrossTeamIsolation(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	ctx := context.Background()

	shopID := insertShop(t, db, 2, "Shop", "S2", "shopee")

	_, err := svc.ShopUserAdd(ctx, connect.NewRequest(&sellingv1.ShopUserAddRequest{TeamId: 3, ShopId: shopID, UserId: 10}))
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("cross-team add code = %v, want NotFound", connect.CodeOf(err))
	}
	wantRefusal(t, err, "shop_not_found")

	_, err = svc.ShopUserList(ctx, connect.NewRequest(&sellingv1.ShopUserListRequest{
		TeamId: 3,
		Filter: &sellingv1.ShopUserListFilter{ShopId: shopID},
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("cross-team list code = %v, want NotFound", connect.CodeOf(err))
	}
	wantRefusal(t, err, "shop_not_found")
}

// A CLOSED shop keeps its grants and its primary CS EDITABLE (a-closed-shop-locks-all-but-its-grants) — so someone can
// still import its last statements: grants are added, listed and removed, and Make primary moves the primary, all on
// the closed shop.
func TestShopUser_AClosedShopsGrantsStayEditable(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	ctx := context.Background()

	shopID := insertShop(t, db, 2, "Closed Shop", "CL1", "shopee")
	closeShop(t, svc, 2, shopID)

	for _, uid := range []uint64{10, 11} {
		_, err := svc.ShopUserAdd(ctx, connect.NewRequest(&sellingv1.ShopUserAddRequest{
			TeamId: 2, ShopId: shopID, UserId: uid,
		}))
		if err != nil {
			t.Fatalf("ShopUserAdd %d on a closed shop: %v", uid, err)
		}
	}

	if got := listUsers(t, svc, 2, shopID); len(got) != 2 {
		t.Fatalf("users on the closed shop = %v, want 2", got)
	}

	resp, err := svc.ShopUserSetPrimary(ctx, connect.NewRequest(&sellingv1.ShopUserSetPrimaryRequest{
		TeamId: 2, ShopId: shopID, UserId: 11,
	}))
	if err != nil {
		t.Fatalf("Make primary on a closed shop: %v", err)
	}

	if resp.Msg.GetShop().GetPrimaryUserId() != 11 || resp.Msg.GetShop().GetStatus() != sellingv1.ShopStatus_SHOP_STATUS_CLOSED {
		t.Fatalf("after Make primary: %+v, want primary 11 on the still-closed shop", resp.Msg.GetShop())
	}

	_, err = svc.ShopUserRemove(ctx, connect.NewRequest(&sellingv1.ShopUserRemoveRequest{TeamId: 2, ShopId: shopID, UserId: 10}))
	if err != nil {
		t.Fatalf("ShopUserRemove on a closed shop: %v", err)
	}

	if got := listUsers(t, svc, 2, shopID); len(got) != 1 || got[0] != 11 {
		t.Fatalf("after remove on the closed shop: %v, want [11]", got)
	}
}
