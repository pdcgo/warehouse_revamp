package selling_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// listOrders is the call under test, kept short so the assertions below read as the question they ask.
func listOrders(
	t *testing.T,
	svc *selling_v1.Service,
	teamID uint64,
	status sellingv1.OrderStatus,
) *sellingv1.OrderListResponse {
	t.Helper()

	res, err := svc.OrderList(context.Background(), connect.NewRequest(&sellingv1.OrderListRequest{
		TeamId: teamID,
		Filter: &sellingv1.OrderListFilter{Status: status},
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("OrderList(team=%d, status=%v): %v", teamID, status, err)
	}

	return res.Msg
}

// #151 — the WAREHOUSE can list the orders shipping from it. Until this, OrderList matched only the
// selling team, so a crew could not see the orders it was expected to pick: the queue had no read.
//
// The selling team and the warehouse are different teams (2 vs testWarehouse), so this passing means
// the second leg of the OR is genuinely doing the work — it cannot be the team_id clause in disguise.
func TestOrderList_TheWarehouseSeesOrdersShippingFromIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	id := processedOrder(t, svc, shop)

	got := listOrders(t, svc, testWarehouse, sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED)

	if len(orderRows(got)) != 1 {
		t.Fatalf("the warehouse sees %d orders, want 1", len(orderRows(got)))
	}
	if orderRows(got)[0].GetId() != id {
		t.Fatalf("the warehouse sees order %d, want %d", orderRows(got)[0].GetId(), id)
	}

	// The selling team still sees its own — extending the read must not have taken the original away.
	mine := listOrders(t, svc, 2, sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED)
	if len(orderRows(mine)) != 1 {
		t.Fatalf("the selling team sees %d orders, want 1", len(orderRows(mine)))
	}
}

// #151 — a team that is NEITHER end of the order sees nothing. The OR widened the read, and this is
// what pins that it widened it by exactly one leg rather than opening it up.
func TestOrderList_AnUnrelatedTeamSeesNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	processedOrder(t, svc, shop)

	const strangerTeam uint64 = 902

	got := listOrders(t, svc, strangerTeam, sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED)
	if len(orderRows(got)) != 0 {
		t.Fatalf("an unrelated team sees %d orders, want 0", len(orderRows(got)))
	}
	if got.GetPageInfo().GetTotalItems() != 0 {
		t.Fatalf("an unrelated team's total = %d, want 0", got.GetPageInfo().GetTotalItems())
	}
}

// #151 — the status filter, which is what turns the list into a PICK QUEUE: "the confirmed orders
// shipping from my warehouse", not "everything that ever shipped from here".
func TestOrderList_FiltersByStatus(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	// One left PROCESSED (waiting to be picked) and one set PACKED (already done).
	waiting := processedOrder(t, svc, shop)
	packed := processedOrder(t, svc, shop)

	moveOrder(t, svc, testWarehouse, packed, sellingv1.OrderStatus_ORDER_STATUS_PACKED, "")

	queue := listOrders(t, svc, testWarehouse, sellingv1.OrderStatus_ORDER_STATUS_PROCESSED)

	if len(orderRows(queue)) != 1 {
		t.Fatalf("the pick queue holds %d orders, want 1", len(orderRows(queue)))
	}
	if orderRows(queue)[0].GetId() != waiting {
		t.Fatalf("the queue holds order %d, want the not-yet-packed %d", orderRows(queue)[0].GetId(), waiting)
	}

	// The count must respect the filter too. It drives the pager: an unfiltered total would page a
	// one-order queue as if it held two.
	if got := queue.GetPageInfo().GetTotalItems(); got != 1 {
		t.Fatalf("the filtered total = %d, want 1", got)
	}

	// And UNSPECIFIED still means all of them.
	all := listOrders(t, svc, testWarehouse, sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED)
	if len(orderRows(all)) != 2 {
		t.Fatalf("unfiltered = %d orders, want 2", len(orderRows(all)))
	}
}

// #151 — the status filter must narrow BOTH legs of the OR, asked from the SELLING side.
//
// The warehouse-side filter test above cannot show this: if the filter ever bound to the warehouse leg
// alone — the classic precedence failure for `a OR b AND c` — that test stays green while a selling
// team's filtered list quietly returns every status. So the selling side gets its own assertion.
//
// Honest note on what this does and does not pin: removing the parentheses from the handler does NOT
// fail this test, because GORM wraps a chained OR-Where before AND-ing the next one (checked against
// the emitted SQL). This is a BEHAVIOURAL pin — "filtering works from either end" — and it would catch
// the bug if the query were ever rebuilt as hand-written SQL, which is exactly when it could return.
func TestOrderList_TheStatusFilterAppliesToTheSellingSideToo(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	ctx := context.Background()
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	// A PLACED order (never confirmed) alongside a CONFIRMED one.
	placed, err := svc.OrderCreate(ctx, connect.NewRequest(orderReq(shop)))
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	confirmed := processedOrder(t, svc, shop)

	got := listOrders(t, svc, 2, sellingv1.OrderStatus_ORDER_STATUS_PROCESSED)

	if len(orderRows(got)) != 1 {
		t.Fatalf("the selling team's CONFIRMED list holds %d orders, want 1 — if this is 2, the status "+
			"filter is not reaching the selling leg of the OR", len(orderRows(got)))
	}
	if orderRows(got)[0].GetId() != confirmed {
		t.Fatalf("filtered list holds order %d, want the confirmed %d (the placed one is %d)",
			orderRows(got)[0].GetId(), confirmed, placed.Msg.GetOrder().GetId())
	}
}

// #151 — the warehouse can OPEN an order shipping from it, lines and all. Listing the queue is useless
// without this: the pick list IS the order's lines.
func TestOrderDetail_TheWarehouseCanOpenItsOrders(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	ctx := context.Background()
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	id := processedOrder(t, svc, shop)

	got, err := svc.OrderDetail(ctx, connect.NewRequest(&sellingv1.OrderDetailRequest{
		TeamId: testWarehouse, OrderId: id,
	}))
	if err != nil {
		t.Fatalf("the warehouse opening its own order: %v", err)
	}

	if len(got.Msg.GetOrder().GetItems()) == 0 {
		t.Fatal("the warehouse got an order with no lines — there is nothing to pick from that")
	}

	// A team that is neither end still cannot: NotFound, so it cannot probe for which ids exist.
	_, err = svc.OrderDetail(ctx, connect.NewRequest(&sellingv1.OrderDetailRequest{
		TeamId: 902, OrderId: id,
	}))
	if code := connect.CodeOf(err); code != connect.CodeNotFound {
		t.Fatalf("an unrelated team opening the order = %v, want NotFound", code)
	}
}

// root-reads-every-teams-orders — a reader scoped to the ROOT team sees every team's orders: the list,
// its total, its stat and order detail. Two selling teams, neither of them root and neither of them the
// warehouse, so passing means the scope was lifted — not matched by one leg of the OR.
func TestOrderList_TheRootTeamReadsEveryTeam(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	ctx := context.Background()

	shopA := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")
	shopB := insertShop(t, db, 3, "Toko B", "TOKO-B", "tokopedia")

	_, err := svc.OrderCreate(ctx, connect.NewRequest(orderReq(shopA)))
	if err != nil {
		t.Fatalf("team 2's order: %v", err)
	}

	reqB := orderReq(shopB)
	reqB.TeamId = 3

	other, err := svc.OrderCreate(ctx, connect.NewRequest(reqB))
	if err != nil {
		t.Fatalf("team 3's order: %v", err)
	}

	got := listOrders(t, svc, san_auth.RootTeamID, sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED)
	if len(orderRows(got)) != 2 {
		t.Fatalf("the root team sees %d orders, want both teams' 2", len(orderRows(got)))
	}
	if got.GetPageInfo().GetTotalItems() != 2 {
		t.Fatalf("the root team's total = %d, want 2", got.GetPageInfo().GetTotalItems())
	}

	// The stat goes through the same scope, so its census must count both as well.
	placed, _ := statusCount(orderStat(t, svc, san_auth.RootTeamID, 0), sellingv1.OrderStatus_ORDER_STATUS_PENDING)
	if placed != 2 {
		t.Fatalf("the root team's stat counts %d placed orders, want 2", placed)
	}

	_, err = svc.OrderDetail(ctx, connect.NewRequest(&sellingv1.OrderDetailRequest{
		TeamId: san_auth.RootTeamID, OrderId: other.Msg.GetOrder().GetId(),
	}))
	if err != nil {
		t.Fatalf("the root team opening team 3's order: %v", err)
	}

	// A selling team still reads its own alone — lifting the scope for root must not lift it for anyone.
	mine := listOrders(t, svc, 3, sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED)
	if len(orderRows(mine)) != 1 {
		t.Fatalf("team 3 sees %d orders, want its own 1", len(orderRows(mine)))
	}
}

// #159 — narrow the list to ONE PRODUCT, so "when did this last go out" is answerable without paging
// the whole history.
//
// The duplicate-line case is why the handler uses EXISTS rather than a join: an order listing the same
// product on two lines must appear ONCE. A join against a one-to-many returns the row per matching
// line, so it would show twice and the paginated total would be wrong with it.
func TestOrderList_FiltersByProduct(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	ctx := context.Background()
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	const wanted, other uint64 = 100, 200

	// An order for the product we are asking about, listing it TWICE.
	twice, err := svc.OrderCreate(ctx, connect.NewRequest(&sellingv1.OrderCreateRequest{
		ShipmentChannelId:     testShipmentChannel,
		IdempotencyKey:        newOrderKey(),
		PlatformCreatedAtUnix: testPlatformDate,
		PlatformTotal:         testPlatformTotal,
		TeamId:                2, ShopId: shop, WarehouseId: testWarehouse,
		CustomerName: "Budi",
		Items: []*sellingv1.OrderItem{
			{ProductId: wanted, ProductCode: "SKU1", Name: "Widget", Quantity: 1},
			{ProductId: wanted, ProductCode: "SKU1", Name: "Widget", Quantity: 1},
		},
	}))
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	// And one for a different product entirely.
	_, err = svc.OrderCreate(ctx, connect.NewRequest(&sellingv1.OrderCreateRequest{
		ShipmentChannelId:     testShipmentChannel,
		IdempotencyKey:        newOrderKey(),
		PlatformCreatedAtUnix: testPlatformDate,
		PlatformTotal:         testPlatformTotal,
		TeamId:                2, ShopId: shop, WarehouseId: testWarehouse,
		CustomerName: "Siti",
		Items: []*sellingv1.OrderItem{
			{ProductId: other, ProductCode: "SKU2", Name: "Gadget", Quantity: 1},
		},
	}))
	if err != nil {
		t.Fatalf("create other: %v", err)
	}

	res, err := svc.OrderList(ctx, connect.NewRequest(&sellingv1.OrderListRequest{
		TeamId: 2,
		// #159 — this product only.
		Filter: &sellingv1.OrderListFilter{ProductId: wanted},
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("OrderList: %v", err)
	}

	got := orderRows(res.Msg)
	if len(got) != 1 {
		t.Fatalf("filtered list holds %d orders, want exactly 1 — a JOIN would return the "+
			"two-line order twice", len(got))
	}
	if got[0].GetId() != twice.Msg.GetOrder().GetId() {
		t.Fatalf("filtered list holds order %d, want %d", got[0].GetId(), twice.Msg.GetOrder().GetId())
	}

	// The COUNT must agree with the rows — it drives the pager, and a join would have inflated it too.
	if n := res.Msg.GetPageInfo().GetTotalItems(); n != 1 {
		t.Fatalf("filtered total = %d, want 1", n)
	}

	// 0 means no filter — the filter must not become a requirement.
	all := listOrders(t, svc, 2, sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED)
	if len(orderRows(all)) != 2 {
		t.Fatalf("unfiltered list holds %d orders, want 2", len(orderRows(all)))
	}
}

// THE LIST READS THE OVERRIDE STAMP (an-override-shows-a-platform-badge): the order Root placed from outside team 2 reads
// is_override beside its creator — the "by Root team" badge on the list's Created cell — and the CS's order does not.
func TestOrderList_ReadsTheOverrideStamp(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shopID := insertShop(t, db, 2, "Shop", "S1", "shopee")

	byRoot, err := svc.OrderCreate(asScoped(1, 2, rootOutside), connect.NewRequest(orderReq(shopID)))
	if err != nil {
		t.Fatalf("OrderCreate as root: %v", err)
	}

	byCS, err := svc.OrderCreate(asScoped(7, 2, sellingCS), connect.NewRequest(orderReq(shopID)))
	if err != nil {
		t.Fatalf("OrderCreate as CS: %v", err)
	}

	want := map[uint64]bool{
		byRoot.Msg.GetOrder().GetId(): true,
		byCS.Msg.GetOrder().GetId():   false,
	}

	rows := orderRows(listOrders(t, svc, 2, sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED))
	if len(rows) != 2 {
		t.Fatalf("listed %d orders, want 2", len(rows))
	}

	for _, o := range rows {
		if o.GetIsOverride() != want[o.GetId()] {
			t.Errorf("order %d is_override = %v, want %v", o.GetId(), o.GetIsOverride(), want[o.GetId()])
		}
	}
}
