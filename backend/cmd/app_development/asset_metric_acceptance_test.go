package main

import (
	"context"
	"testing"
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
)

// THE ASSET METRIC'S `integration` GIVENS — docs/acceptances/analytic/asset_metric.md givens 8 and 9 (backlog #517): a
// RETURN ON THE WAY, which inventory keeps from selling's events (analytic-gains-an-assets-category). Selling's
// OrderStatusChanged into `return` names the order's take and its return warehouse; inventory's `inventory-order-moved`
// and `inventory-order-return-accepted` subscriptions keep `inventory_ongoing_returns`; `metrics/inventory/ongoing` reads
// it with the take's own batch rows. Every WHEN is the app's RPC on the real mux behind the validator and the access
// interceptor, and every event selling publishes is pushed to its consumers' routes as the broker does (ioiWorld,
// deliver — inventory_order_acceptance_test.go). The seed is that file's: Selling 1 returns to Warehouse 1.

const ongoingMetricID = "metrics/inventory/ongoing"

// jakartaDay is the Jakarta date `back` days before now, `YYYY-MM-DD` — the day key the metric answers under
// (a-day-is-a-jakarta-date-string).
func jakartaDay(back int) string {
	return time.Now().In(time.FixedZone("WIB", 7*60*60)).AddDate(0, 0, -back).Format("2006-01-02")
}

// ongoingByDay is Ongoing Stock grouped daily over `days` (oldest first — the read's date window runs from the first to
// the last), read through InventoryAnalyticService/MetricData as `who`.
func (w *ioiWorld) ongoingByDay(t *testing.T, who ioiCaller, days ...string) map[string]*inventoryv1.InventoryOngoingMetric {
	t.Helper()

	res, err := w.analyticC.MetricData(context.Background(), ioiAs(t, w, who.person, &inventoryv1.MetricDataRequest{
		TeamId:  who.team,
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
			DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: days[0], DateMax: days[len(days)-1]},
		}}},
		Keys:      &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Days{Days: &analytic_basev1.DayList{Days: days}}},
		MetricIds: []string{ongoingMetricID},
	}))
	if err != nil {
		t.Fatalf("%s's MetricData %s: %v", who.name, ongoingMetricID, err)
	}

	datas := res.Msg.GetMetricDatas()
	if len(datas) != 1 || datas[0].GetOngoingByDay() == nil {
		t.Fatalf("MetricData answered %v — want Ongoing Stock by day", datas)
	}

	return datas[0].GetOngoingByDay().GetItems()
}

// shippedOrder is an order of 2 Product 1, taken from a Rp 10.000 batch, walked to `shipped` — the parcel the
// customer sends back.
func (w *ioiWorld) shippedOrder(t *testing.T) *sellingv1.Order {
	t.Helper()

	w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})
	order := w.place(t, w.product1, 2)
	w.walk(t, order.GetId(), sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, sellingv1.OrderStatus_ORDER_STATUS_PACKED,
		sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, sellingv1.OrderStatus_ORDER_STATUS_SHIPPED)
	w.deliver(t)

	return order
}

// 8 · selling:owner wants to see statistics — group daily, type ongoing stock; an order from Shop 1 with 2 Product 1
// taken from a Rp 10.000 batch, marked return today → call API OrderService/OrderStatusChange → ongoing transaction
// count 1 · ongoing count 2 · ongoing amount Rp 20.000.
func TestAssetMetricAcceptance_8_AReturnMarkedTodayIsOnTheWay(t *testing.T) {
	w := ioiSeed(t)
	owner := ioiOwnerOf(ioiSelling1)
	order := w.shippedOrder(t)

	res, err := w.ordersC.OrderStatusChange(context.Background(), ioiAs(t, w, owner.person, &sellingv1.OrderStatusChangeRequest{
		TeamId: ioiSelling1, OrderIds: []uint64{order.GetId()}, To: sellingv1.OrderStatus_ORDER_STATUS_RETURN,
	}))
	if err != nil || !res.Msg.GetResults()[0].GetMoved() {
		t.Fatalf("%s's OrderStatusChange into return: %v %v", owner.name, err, res)
	}

	w.deliver(t)

	today := jakartaDay(0)
	got := w.ongoingByDay(t, owner, today)[today]

	if got.GetOngoingTransactionCount() != 1 {
		t.Fatalf("today's ongoing transaction count = %d, want 1 — the returned order (%+v)",
			got.GetOngoingTransactionCount(), got)
	}

	if got.GetOngoingCount() != 2 {
		t.Fatalf("today's ongoing count = %d, want 2 — the order's 2 units (%+v)", got.GetOngoingCount(), got)
	}

	if got.OngoingAmount == nil || got.GetOngoingAmount() != 20_000 {
		t.Fatalf("today's ongoing amount = %v, want Rp 20.000 — 2 at the Rp 10.000 batch the order took (%+v)",
			got.OngoingAmount, got)
	}
}

// 9 · selling:owner wants to see statistics — group daily, type ongoing stock; an order with 2 Product 1 marked return
// yesterday, the return accepted at Warehouse 1 today → call API OrderService/OrderReturnAccept → today's ongoing count
// 0 (and yesterday's 2: it was on the way until the accept).
func TestAssetMetricAcceptance_9_AnAcceptedReturnIsNoLongerOnTheWay(t *testing.T) {
	w := ioiSeed(t)
	owner := ioiOwnerOf(ioiSelling1)
	order := w.shippedOrder(t)

	w.walk(t, order.GetId(), sellingv1.OrderStatus_ORDER_STATUS_RETURN)

	// The mark was YESTERDAY: its event as the broker delivers it, the move's instant a day back.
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

	accepter := ioiOwnerOf(ioiWarehouse1)

	_, err := w.ordersC.OrderReturnAccept(context.Background(), ioiAs(t, w, accepter.person, &sellingv1.OrderReturnAcceptRequest{
		TeamId: ioiWarehouse1, OrderId: order.GetId(), Lines: []*sellingv1.OrderReturnAcceptLine{{
			OrderItemId: order.GetItems()[0].GetId(),
			Placements:  []*sellingv1.OrderReturnPlacement{{RackId: w.rack1, Quantity: 2}},
		}},
	}))
	if err != nil {
		t.Fatalf("%s's OrderReturnAccept: %v", accepter.name, err)
	}

	w.deliver(t)

	today, yesterday := jakartaDay(0), jakartaDay(1)
	byDay := w.ongoingByDay(t, owner, yesterday, today)

	if got := byDay[today].GetOngoingCount(); got != 0 {
		t.Fatalf("today's ongoing count = %d, want 0 — the return was accepted today (%+v)", got, byDay[today])
	}

	if got := byDay[yesterday].GetOngoingCount(); got != 2 {
		t.Fatalf("yesterday's ongoing count = %d, want 2 — the return was on the way at yesterday's end (%+v)", got,
			byDay[yesterday])
	}
}
