package selling_v1_test

import (
	"context"
	"testing"
	"time"

	"connectrpc.com/connect"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// AN ORDER CARRIES ITS MARKETPLACE DEDUCTIONS (settlement/context_decision.md#an-order-carries-its-marketplace-deductions,
// owner, 2026-12-21) — the order's half: OrderCreate with `order_draft_id` keeps the draft's income breakdown AS THE
// DRAFT'S ROW STANDS WHEN THE ORDER'S TRANSACTION DELETES IT (DELETE … RETURNING) — the one thing an order takes from its
// draft rather than from the request —; the order's reads answer it wherever they answer platform_total; Order Placed
// carries it, and so does OrderSaleEventsOn's replay. A typed order, or a draft without one, has none.

// readyIncomeDraft is readyDraft pushed with this breakdown (nil = none): the app's push, then the person finishing it.
func readyIncomeDraft(t *testing.T, svc *selling_v1.Service, shopID uint64, ref string, b *sellingv1.OrderIncomeBreakdown) uint64 {
	t.Helper()

	draftID := push(t, svc, draftPusher, incomeScrape(ref, b)).GetDraft().GetId()

	updateDraft(t, svc, draftPusher, &sellingv1.OrderDraftUpdateRequest{
		TeamId:                2,
		DraftId:               draftID,
		ShopId:                u64(shopID),
		WarehouseId:           u64(testWarehouse),
		CustomerName:          str("Budi"),
		PlatformCreatedAtUnix: i64(testPlatformDate),
		PlatformTotal:         f64(testPlatformTotal),
	})

	return draftID
}

// orderDetail is OrderDetail's order, as the selling team reads it.
func orderDetail(t *testing.T, svc *selling_v1.Service, orderID uint64) *sellingv1.Order {
	t.Helper()

	res, err := svc.OrderDetail(context.Background(), connect.NewRequest(&sellingv1.OrderDetailRequest{TeamId: 2, OrderId: orderID}))
	if err != nil {
		t.Fatalf("OrderDetail(%d): %v", orderID, err)
	}

	return res.Msg.GetOrder()
}

// listedOrder is the order's OrderList row.
func listedOrder(t *testing.T, svc *selling_v1.Service, orderID uint64) *sellingv1.Order {
	t.Helper()

	for _, row := range orderRows(listOrders(t, svc, 2, sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED)) {
		if row.GetId() == orderID {
			return row
		}
	}

	t.Fatalf("order %d is not on the list", orderID)

	return nil
}

// eventLines is an Order Placed breakdown's lines as incomeLines.
func eventLines(b *eventsv1.OrderPlacedIncome) []incomeLine {
	lines := []incomeLine{}

	for _, d := range b.GetDeductions() {
		lines = append(lines, incomeLine{d.GetName(), d.GetCode(), d.GetAmount()})
	}

	return lines
}

// wantEvent fails unless an Order Placed carries exactly this breakdown.
func wantEvent(t *testing.T, what string, b *eventsv1.OrderPlacedIncome, subTotal, total float64, lines []incomeLine) {
	t.Helper()

	if b == nil {
		t.Fatalf("%s carries no income_breakdown, want %v / %v / %v", what, subTotal, lines, total)
	}

	if !san_money.Equal(b.GetSubTotal(), subTotal) || !san_money.Equal(b.GetTotal(), total) || !sameLines(eventLines(b), lines) {
		t.Fatalf("%s carries %v / %v / %v, want %v / %v / %v", what, b.GetSubTotal(), eventLines(b), b.GetTotal(),
			subTotal, lines, total)
	}
}

// THE ORDER KEEPS ITS DRAFT'S BREAKDOWN: Create from the draft writes it onto the order's row and answers it — exact,
// signed, its lines in order — and the order's reads (OrderDetail, the OrderList row) answer it after.
func TestOrderCreateFromDraft_TheOrderKeepsTheDraftsIncomeBreakdown(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	draftID := readyIncomeDraft(t, svc, shop, "SHP-495", shopeeIncome())

	order, err := promote(t, svc, draftPusher, 2, draftID)
	if err != nil {
		t.Fatalf("OrderCreate: %v", err)
	}

	wantStored(t, db, "orders", order.GetId(), 100_000, 89_499.75, shopeeLines())
	wantAnswered(t, "the create", order.GetIncomeBreakdown(), 100_000, 89_499.75, shopeeLines())
	wantAnswered(t, "OrderDetail", orderDetail(t, svc, order.GetId()).GetIncomeBreakdown(), 100_000, 89_499.75, shopeeLines())
	wantAnswered(t, "the OrderList row", listedOrder(t, svc, order.GetId()).GetIncomeBreakdown(), 100_000, 89_499.75,
		shopeeLines())

	// What the buyer paid is still its own figure, beside the breakdown.
	if !san_money.Equal(order.GetPlatformTotal(), testPlatformTotal) {
		t.Fatalf("platform_total = %v, want the draft's %v", order.GetPlatformTotal(), testPlatformTotal)
	}
}

// THE NEWEST PUSH IS THE ONE KEPT: the page read the draft, the app re-pushed it with another breakdown, and then the
// person pressed Create with what the page held — the order keeps the breakdown the row held when its transaction
// deleted it, not the one the page saw.
func TestOrderCreateFromDraft_KeepsTheBreakdownPushedAfterThePageReadIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	draftID := readyIncomeDraft(t, svc, shop, "SHP-495", shopeeIncome())

	page, err := draftDetail(t, svc, draftPusher, 2, draftID)
	if err != nil {
		t.Fatalf("detail: %v", err)
	}

	push(t, svc, draftPusher, incomeScrape("SHP-495", otherIncome()))

	res, err := svc.OrderCreate(asUser(draftPusher), connect.NewRequest(&sellingv1.OrderCreateRequest{
		ShipmentChannelId: testShipmentChannel, IdempotencyKey: newOrderKey(),
		TeamId: 2, ShopId: shop, WarehouseId: testWarehouse, CustomerName: page.GetCustomerName(),
		PlatformCreatedAtUnix: page.GetPlatformCreatedAtUnix(), PlatformTotal: page.GetPlatformTotal(),
		OrderExternalRefId: page.GetExternalId(), Items: mappedItems(page), OrderDraftId: draftID,
	}))
	if err != nil {
		t.Fatalf("OrderCreate: %v", err)
	}

	order := res.Msg.GetOrder()

	wantStored(t, db, "orders", order.GetId(), 250_000, 237_654.5, otherLines())
	wantAnswered(t, "the create", order.GetIncomeBreakdown(), 250_000, 237_654.5, otherLines())
}

// NONE WITHOUT ONE: an order typed by hand, and an order from a draft pushed without a breakdown, have none — the three
// columns NULL, the answer and the reads unset (today's behaviour).
func TestOrderCreate_AnOrderWithoutABreakdownHasNone(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	typed := placeOrder(t, svc, 2, shop)

	fromDraft, err := promote(t, svc, draftPusher, 2, readyIncomeDraft(t, svc, shop, "SHP-496", nil))
	if err != nil {
		t.Fatalf("OrderCreate from a draft without one: %v", err)
	}

	if fromDraft.GetIncomeBreakdown() != nil {
		t.Fatalf("the create answers %v for a draft without one", fromDraft.GetIncomeBreakdown())
	}

	for _, id := range []uint64{typed, fromDraft.GetId()} {
		if has, _, _, _ := storedIncome(t, db, "orders", id); has {
			t.Fatalf("order %d stores a breakdown it never had", id)
		}

		if got := orderDetail(t, svc, id).GetIncomeBreakdown(); got != nil {
			t.Fatalf("OrderDetail of order %d answers %v, want it unset", id, got)
		}

		if got := listedOrder(t, svc, id).GetIncomeBreakdown(); got != nil {
			t.Fatalf("the OrderList row of order %d answers %v, want it unset", id, got)
		}
	}
}

// ORDER PLACED CARRIES IT to settlement (the event tests' capture): the order's breakdown, same figures, same order of
// lines; a typed order's Order Placed carries none.
func TestOrderCreateFromDraft_OrderPlacedCarriesTheIncomeBreakdown(t *testing.T) {
	db := san_testdb.DB(t)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	events := &recorder{}
	svc := newServiceWithEvents(t, db, events.send)

	order, err := promote(t, svc, draftPusher, 2, readyIncomeDraft(t, svc, shop, "SHP-495", shopeeIncome()))
	if err != nil {
		t.Fatalf("promote: %v", err)
	}

	placed := events.placed(t)
	if placed.GetOrderId() != order.GetId() {
		t.Fatalf("the event names order %d, want %d", placed.GetOrderId(), order.GetId())
	}

	wantEvent(t, "Order Placed", placed.GetIncomeBreakdown(), 100_000, 89_499.75, shopeeLines())

	typedEvents := &recorder{}
	typedSvc := newServiceWithEvents(t, db, typedEvents.send)

	placeOrder(t, typedSvc, 2, shop)

	if got := typedEvents.placed(t).GetIncomeBreakdown(); got != nil {
		t.Fatalf("a typed order's Order Placed carries %v, want none", got)
	}
}

// THE REPLAY CARRIES IT TOO (OrderSaleEventsOn): the day's Order Placed read back from the rows carries the order's
// breakdown — the figures and the order of lines it was published with —, and none for an order without one.
func TestOrderSaleEventsOn_CarriesTheIncomeBreakdown(t *testing.T) {
	db := san_testdb.DB(t)
	rec := &moveRecorder{}
	svc := newServiceWithEvents(t, db, rec.send)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	order, err := promote(t, svc, draftPusher, 2, readyIncomeDraft(t, svc, shop, "SHP-495", shopeeIncome()))
	if err != nil {
		t.Fatalf("promote: %v", err)
	}

	typed := placeOrder(t, svc, 2, shop)

	published := map[string]*eventsv1.Event{}
	for _, event := range rec.events {
		published[event.GetEventId()] = event
	}

	sent := published["order-placed:"+itoa(order.GetId())]
	if sent == nil {
		t.Fatalf("order %d published no Order Placed", order.GetId())
	}

	day := sent.GetOccurredAt().AsTime().In(time.FixedZone("WIB", 7*60*60)).Format("2006-01-02")

	events, err := selling_v1.OrderSaleEventsOn(db, day)
	if err != nil {
		t.Fatalf("OrderSaleEventsOn: %v", err)
	}

	read := map[string]*eventsv1.Event{}
	for _, event := range events {
		read[event.GetEventId()] = event
	}

	replayed := read["order-placed:"+itoa(order.GetId())].GetOrderPlaced()
	wantEvent(t, "the replay", replayed.GetIncomeBreakdown(), 100_000, 89_499.75, shopeeLines())
	wantEvent(t, "the replay vs the published", replayed.GetIncomeBreakdown(), sent.GetOrderPlaced().GetIncomeBreakdown().GetSubTotal(),
		sent.GetOrderPlaced().GetIncomeBreakdown().GetTotal(), eventLines(sent.GetOrderPlaced().GetIncomeBreakdown()))

	bare := read["order-placed:"+itoa(typed)]
	if bare == nil {
		t.Fatalf("the replay misses typed order %d", typed)
	}

	if got := bare.GetOrderPlaced().GetIncomeBreakdown(); got != nil {
		t.Fatalf("the replay of a typed order carries %v, want none", got)
	}
}
