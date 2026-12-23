package main

import (
	"context"
	"testing"
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
)

// RETURN STOCK'S `integration` GIVENS — docs/acceptances/analytic/inventory_metric.md givens 24, 25 and 27 (backlog
// #522, return-stock-is-the-owners-fourteen-fields): the order's mark into `return`, its accept and its move to `lost`
// are selling's; Return Stock is inventory's own report, kept from selling's OrderStatusChanged (the mark names the
// take, the return warehouse, the shop and the creator) and OrderReturnAccepted (the courier's ask), and from the
// accept's own stock half. Every WHEN is the app's RPC on the real mux behind the validator and the access interceptor,
// and every event selling publishes is pushed to its consumers' routes as the broker does (ioiWorld, deliver —
// inventory_order_acceptance_test.go). The seed is that file's: Selling 1 (Shop 1) returns to Warehouse 1; Product 1 is
// taken from a Rp 10.000 batch.

const returnMetricID = "metrics/inventory/return"

// returnByDay is Return Stock grouped daily over `days` (oldest first), read through InventoryAnalyticService/MetricData
// as `who`.
func (w *ioiWorld) returnByDay(t *testing.T, who ioiCaller, days ...string) map[string]*inventoryv1.InventoryReturnMetric {
	t.Helper()

	res, err := w.analyticC.MetricData(context.Background(), ioiAs(t, w, who.person, &inventoryv1.MetricDataRequest{
		TeamId:  who.team,
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
			DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: days[0], DateMax: days[len(days)-1]},
		}}},
		Keys:      &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Days{Days: &analytic_basev1.DayList{Days: days}}},
		MetricIds: []string{returnMetricID},
	}))
	if err != nil {
		t.Fatalf("%s's MetricData %s: %v", who.name, returnMetricID, err)
	}

	datas := res.Msg.GetMetricDatas()
	if len(datas) != 1 || datas[0].GetReturnByDay() == nil {
		t.Fatalf("MetricData answered %v — want Return Stock by day", datas)
	}

	return datas[0].GetReturnByDay().GetItems()
}

// shippedOrderOf3 is an order from Shop 1 of 3 Product 1, taken from a Rp 10.000 batch, walked to `shipped`.
func (w *ioiWorld) shippedOrderOf3(t *testing.T) *sellingv1.Order {
	t.Helper()

	w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})
	order := w.place(t, w.product1, 3)
	w.walk(t, order.GetId(), sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, sellingv1.OrderStatus_ORDER_STATUS_PACKED,
		sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, sellingv1.OrderStatus_ORDER_STATUS_SHIPPED)
	w.deliver(t)

	return order
}

// markedYesterday moves the order into `return` and delivers its event as the broker would a day late — the move's
// instant a day back.
func (w *ioiWorld) markedYesterday(t *testing.T, orderID uint64) {
	t.Helper()

	w.walk(t, orderID, sellingv1.OrderStatus_ORDER_STATUS_RETURN)

	marked := 0

	for _, event := range w.events[w.delivered:] {
		moved := event.GetOrderStatusChanged()
		if moved != nil && moved.GetToStatus() == "return" {
			event.OccurredAt = timestamppb.New(time.Now().Add(-24 * time.Hour))
			marked++
		}
	}

	if marked != 1 {
		t.Fatalf("%d moves into return published, want the order's one", marked)
	}

	w.deliver(t)
}

// 24 · selling:owner wants to see statistics — group daily, type return stock; an order from Shop 1 with 3 Product 1
// marked return today, Rp 10.000 a unit (the price the order took) → call API OrderService/OrderStatusChange → created
// count 3 · created amount Rp 30.000 · created transaction 1.
func TestReturnStockAcceptance_24_AReturnMarkedTodayIsCreated(t *testing.T) {
	w := ioiSeed(t)
	owner := ioiOwnerOf(ioiSelling1)
	order := w.shippedOrderOf3(t)

	res, err := w.ordersC.OrderStatusChange(context.Background(), ioiAs(t, w, owner.person, &sellingv1.OrderStatusChangeRequest{
		TeamId: ioiSelling1, OrderIds: []uint64{order.GetId()}, To: sellingv1.OrderStatus_ORDER_STATUS_RETURN,
	}))
	if err != nil || !res.Msg.GetResults()[0].GetMoved() {
		t.Fatalf("%s's OrderStatusChange into return: %v %v", owner.name, err, res)
	}

	w.deliver(t)

	today := jakartaDay(0)
	got := w.returnByDay(t, owner, today)[today]

	if got.GetCreatedCount() != 3 {
		t.Errorf("created count = %d, want 3 — the order's 3 units (%+v)", got.GetCreatedCount(), got)
	}

	if got.CreatedValue == nil || !san_money.Equal(got.GetCreatedValue(), 30_000) {
		t.Errorf("created amount = %v, want Rp 30.000 — 3 at the Rp 10.000 batch the order took (%+v)", got.CreatedValue, got)
	}

	if got.GetCreatedTransactionCount() != 1 {
		t.Errorf("created transaction = %d, want 1 — the returned order (%+v)", got.GetCreatedTransactionCount(), got)
	}
}

// 25 · selling:owner wants to see statistics — group daily, type return stock; a return of 3 Product 1 accepted today,
// 2 good · 1 broken, the courier asked Rp 8.000, Rp 10.000 a unit → call API OrderService/OrderReturnAccept → accepted
// count 2, accepted amount Rp 20.000 · accepted transaction 1 · accepted COD amount Rp 8.000 · broken count 1, broken
// amount Rp 10.000.
func TestReturnStockAcceptance_25_AnAcceptWithItsDoorAndTheCourier(t *testing.T) {
	w := ioiSeed(t)
	owner := ioiOwnerOf(ioiSelling1)
	order := w.shippedOrderOf3(t)

	w.markedYesterday(t, order.GetId())

	accepter := ioiOwnerOf(ioiWarehouse1)

	_, err := w.ordersC.OrderReturnAccept(context.Background(), ioiAs(t, w, accepter.person, &sellingv1.OrderReturnAcceptRequest{
		TeamId: ioiWarehouse1, OrderId: order.GetId(), CourierCharge: 8_000, CourierChargeNote: "ongkir balik",
		Lines: []*sellingv1.OrderReturnAcceptLine{{
			OrderItemId: order.GetItems()[0].GetId(), Broken: 1,
			Placements: []*sellingv1.OrderReturnPlacement{{RackId: w.rack1, Quantity: 2}},
		}},
	}))
	if err != nil {
		t.Fatalf("%s's OrderReturnAccept: %v", accepter.name, err)
	}

	w.deliver(t)

	today := jakartaDay(0)
	got := w.returnByDay(t, owner, today)[today]

	if got.GetBackCount() != 2 || got.BackValue == nil || !san_money.Equal(got.GetBackValue(), 20_000) {
		t.Errorf("accepted = %d, Rp %v — want 2, Rp 20.000 (%+v)", got.GetBackCount(), got.BackValue, got)
	}

	if got.GetAcceptedTransactionCount() != 1 {
		t.Errorf("accepted transaction = %d, want 1 (%+v)", got.GetAcceptedTransactionCount(), got)
	}

	if !san_money.Equal(got.GetAcceptedCodAmount(), 8_000) {
		t.Errorf("accepted COD amount = %v, want Rp 8.000 — the courier's ask (%+v)", got.GetAcceptedCodAmount(), got)
	}

	if got.GetBrokenCount() != 1 || got.BrokenValue == nil || !san_money.Equal(got.GetBrokenValue(), 10_000) {
		t.Errorf("broken = %d, Rp %v — want 1, Rp 10.000 (%+v)", got.GetBrokenCount(), got.BrokenValue, got)
	}
}

// 27 · selling:owner wants to see statistics — group daily, type return stock; a return of 3 Product 1 marked
// yesterday, marked lost today, Rp 10.000 a unit → call API OrderService/OrderStatusChange → cancel count 3 · cancel
// amount Rp 30.000 · cancel transaction 1 (today; yesterday's created stays 3).
func TestReturnStockAcceptance_27_AReturnThatNeverArrivesIsCancelled(t *testing.T) {
	w := ioiSeed(t)
	owner := ioiOwnerOf(ioiSelling1)
	order := w.shippedOrderOf3(t)

	w.markedYesterday(t, order.GetId())

	res, err := w.ordersC.OrderStatusChange(context.Background(), ioiAs(t, w, owner.person, &sellingv1.OrderStatusChangeRequest{
		TeamId: ioiSelling1, OrderIds: []uint64{order.GetId()}, To: sellingv1.OrderStatus_ORDER_STATUS_LOST,
	}))
	if err != nil || !res.Msg.GetResults()[0].GetMoved() {
		t.Fatalf("%s's OrderStatusChange into lost: %v %v", owner.name, err, res)
	}

	w.deliver(t)

	today, yesterday := jakartaDay(0), jakartaDay(1)
	byDay := w.returnByDay(t, owner, yesterday, today)
	got := byDay[today]

	if got.GetCancelCount() != 3 {
		t.Errorf("cancel count = %d, want 3 (%+v)", got.GetCancelCount(), got)
	}

	if got.CancelValue == nil || !san_money.Equal(got.GetCancelValue(), 30_000) {
		t.Errorf("cancel amount = %v, want Rp 30.000 (%+v)", got.CancelValue, got)
	}

	if got.GetCancelTransactionCount() != 1 {
		t.Errorf("cancel transaction = %d, want 1 (%+v)", got.GetCancelTransactionCount(), got)
	}

	if created := byDay[yesterday].GetCreatedCount(); created != 3 {
		t.Errorf("yesterday's created count = %d, want 3 — a cancel never lowers it (%+v)", created, byDay[yesterday])
	}
}
