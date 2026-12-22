package selling_v1_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// THE GOODS COST OF THE MOVES (OrderGoodsCostTotal) — the financial report's HPP (#450): Σ the frozen goods_cost of the
// team's own orders placed / cancelled / return-arrived in a window, by the order metrics' own move rule (teamMovesSQL,
// the re-fold's). Never the warehouse fee.

var wibZone = time.FixedZone("WIB", 7*60*60)

// wibAt is a WIB clock time in 2026, as an instant.
func wibAt(month time.Month, day, hour, minute int) time.Time {
	return time.Date(2026, month, day, hour, minute, 0, 0, wibZone)
}

// goodsOrder places team `teamID`'s order through `svc` by person 7, at `at`: 4.000 × quantity + 6.000 of goods —
// a goods cost of its own per quantity, so a sum names the orders it took. A pricer on `svc` freezes 2.5% of it as the
// fee; none, and the order has no fee.
func goodsOrder(t *testing.T, db *gorm.DB, svc *selling_v1.Service, teamID, shopID uint64, quantity uint32, at time.Time) uint64 {
	t.Helper()

	req := feeOrderReq(shopID)
	req.TeamId = teamID
	req.Items[0].Quantity = quantity

	created, err := svc.OrderCreate(asUser(7), connect.NewRequest(req))
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	id := created.Msg.GetOrder().GetId()
	backdateOrder(t, db, id, at)

	return id
}

func goodsOf(quantity uint32) float64 {
	return 4000*float64(quantity) + 6000
}

// readGoods is OrderGoodsCostTotal as `teamID` reads it over [from, to].
func readGoods(t *testing.T, analytic *selling_v1.Analytic, teamID uint64, from, to string) *sellingv1.OrderGoodsCostTotalResponse {
	t.Helper()

	res, err := analytic.OrderGoodsCostTotal(context.Background(), connect.NewRequest(&sellingv1.OrderGoodsCostTotalRequest{
		TeamId: teamID, From: from, To: to,
	}))
	if err != nil {
		t.Fatalf("OrderGoodsCostTotal %d %s..%s: %v", teamID, from, to, err)
	}

	return res.Msg
}

// metricSummaryOver is the order metrics' headline over [from, to] — Orders created, Order cancel, Return arrived.
func metricSummaryOver(t *testing.T, analytic *selling_v1.Analytic, teamID uint64, from, to string) (
	*sellingv1.OrderCreatedMetric, *sellingv1.OrderCancelMetric, *sellingv1.OrderReturnArrivedMetric,
) {
	t.Helper()

	res, err := analytic.MetricData(context.Background(), connect.NewRequest(&sellingv1.MetricDataRequest{
		TeamId: teamID, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
		Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
			DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: from, DateMax: to},
		}}},
		MetricIds: []string{metricCreated, metricCancelled, metricReturnArrived},
	}))
	if err != nil {
		t.Fatalf("MetricData %s..%s: %v", from, to, err)
	}

	datas := res.Msg.GetMetricDatas()

	return datas[0].GetCreatedSummary(), datas[1].GetCancelSummary(), datas[2].GetReturnArrivedSummary()
}

// feesOf is Σ the frozen warehouse_fee of the orders (none = 0).
func feesOf(t *testing.T, db *gorm.DB, ids ...uint64) float64 {
	t.Helper()

	var fees float64

	err := db.Raw(`SELECT COALESCE(SUM(COALESCE(warehouse_fee, 0)), 0) FROM orders WHERE id IN ?`, ids).Scan(&fees).Error
	if err != nil {
		t.Fatalf("fees: %v", err)
	}

	return fees
}

// cancelOrder writes the order's row INTO cancel at `at` and folds its OrderCancelled at the same instant.
func cancelOrder(t *testing.T, db *gorm.DB, analytic *selling_v1.Analytic, orderID uint64, at time.Time) {
	t.Helper()

	timelineMove(t, db, orderID, "cancel", at)
	foldEvent(t, analytic, cancelledEvent(orderID, at))
}

// returnOrder writes the order's rows INTO return (`sent`) and INTO return_completed (`arrived`) and folds both events.
func returnOrder(t *testing.T, db *gorm.DB, analytic *selling_v1.Analytic, orderID uint64, sent, arrived time.Time) {
	t.Helper()

	logID := timelineMove(t, db, orderID, "return", sent)
	foldEvent(t, analytic, movedEvent(orderID, logID, "return", sent))

	timelineMove(t, db, orderID, "return_completed", arrived)
	foldEvent(t, analytic, returnAcceptedEvent(orderID, arrived))
}

func wantGoods(t *testing.T, what string, got *sellingv1.OrderGoodsCostTotalResponse, created, cancelled, returned float64) {
	t.Helper()

	if !san_money.Equal(got.GetCreatedGoodsCost(), created) || !san_money.Equal(got.GetCancelGoodsCost(), cancelled) ||
		!san_money.Equal(got.GetReturnArrivedGoodsCost(), returned) {
		t.Fatalf("%s = created %v, cancelled %v, return arrived %v — want %v, %v, %v", what, got.GetCreatedGoodsCost(),
			got.GetCancelGoodsCost(), got.GetReturnArrivedGoodsCost(), created, cancelled, returned)
	}
}

// THE TWIN: on one fixture folded the way the order-metric tests fold it — each move's event carrying its row's own
// instant — the read's three goods sums, plus each counted order's frozen fee, ARE the order metrics' created_total,
// cancel_total and return_arrived_total over October, and the metrics count exactly the orders the read summed. So the
// read takes the same orders on the same days, and its goods never hold the fee.
//
// The fixture: orders placed with a fee and without, one before October (cancelled in it, another returned in it), one
// placed in October and cancelled after it, one after it, one with an unknown goods cost (0) and a fee, one at each
// October edge and just past each, and another team's placed and cancelled in October.
func TestOrderGoodsCostTotal_TwinOfTheOrderMetrics(t *testing.T) {
	db := san_testdb.DB(t)
	withFee := newServiceWithFees(t, db, knownCosts(), &fakeFees{percent: 2.5})
	noFee := newServiceWithFees(t, db, knownCosts(), nil)
	unknownCost := newServiceWithFees(t, db, &fakePicker{}, &fakeFees{percent: 2.5})
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{testWarehouse: true})

	shop := insertShop(t, db, 2, "Shop", "S1", "shopee")
	otherShop := insertShop(t, db, 3, "Other", "O1", "shopee")

	placed := func(svc *selling_v1.Service, teamID, shopID uint64, quantity uint32, at time.Time) uint64 {
		id := goodsOrder(t, db, svc, teamID, shopID, quantity, at)
		foldEvent(t, analytic, placedEvent(id, at))

		return id
	}

	stays := placed(withFee, 2, shop, 1, wibAt(10, 5, 10, 0))
	cancelledIn := placed(noFee, 2, shop, 2, wibAt(10, 6, 10, 0))
	cancelOrder(t, db, analytic, cancelledIn, wibAt(10, 8, 9, 0))

	placedBefore := placed(withFee, 2, shop, 3, wibAt(9, 28, 10, 0))
	cancelOrder(t, db, analytic, placedBefore, wibAt(10, 2, 9, 0))

	returnedIn := placed(withFee, 2, shop, 4, wibAt(10, 10, 10, 0))
	returnOrder(t, db, analytic, returnedIn, wibAt(10, 12, 9, 0), wibAt(10, 15, 9, 0))

	returnedFromBefore := placed(noFee, 2, shop, 5, wibAt(8, 20, 10, 0))
	returnOrder(t, db, analytic, returnedFromBefore, wibAt(9, 25, 9, 0), wibAt(10, 20, 9, 0))

	cancelledAfter := placed(withFee, 2, shop, 6, wibAt(10, 30, 10, 0))
	cancelOrder(t, db, analytic, cancelledAfter, wibAt(11, 2, 9, 0))

	placed(withFee, 2, shop, 7, wibAt(11, 3, 10, 0)) // after October

	// An unknown goods cost (0) with a fee frozen anyway — counted, as 0 of goods; its fee is the metric's alone.
	unknown := goodsOrder(t, db, unknownCost, 2, shop, 8, wibAt(10, 12, 10, 0))

	err := db.Exec(`UPDATE orders SET warehouse_fee = 300, total_cost = goods_cost + 300 WHERE id = ?`, unknown).Error
	if err != nil {
		t.Fatal(err)
	}

	foldEvent(t, analytic, placedEvent(unknown, wibAt(10, 12, 10, 0)))

	// THE EDGES: the first and last October instants count, a minute outside each does not.
	firstInstant := placed(withFee, 2, shop, 9, wibAt(10, 1, 0, 0))
	lastMinute := placed(noFee, 2, shop, 10, wibAt(10, 31, 23, 59))
	placed(withFee, 2, shop, 11, wibAt(9, 30, 23, 59))
	placed(withFee, 2, shop, 12, wibAt(11, 1, 0, 0))

	// Another team's, all inside October.
	other := placed(withFee, 3, otherShop, 13, wibAt(10, 7, 10, 0))
	cancelOrder(t, db, analytic, other, wibAt(10, 9, 9, 0))

	createdIDs := []uint64{stays, cancelledIn, returnedIn, cancelledAfter, unknown, firstInstant, lastMinute}
	cancelledIDs := []uint64{cancelledIn, placedBefore}
	returnedIDs := []uint64{returnedIn, returnedFromBefore}

	got := readGoods(t, analytic, 2, "2026-10-01", "2026-10-31")
	wantGoods(t, "October", got,
		goodsOf(1)+goodsOf(2)+goodsOf(4)+goodsOf(6)+0+goodsOf(9)+goodsOf(10),
		goodsOf(2)+goodsOf(3),
		goodsOf(4)+goodsOf(5))

	created, cancel, arrived := metricSummaryOver(t, analytic, 2, "2026-10-01", "2026-10-31")

	if created.GetCreatedCount() != int64(len(createdIDs)) || cancel.GetCancelCount() != int64(len(cancelledIDs)) ||
		arrived.GetReturnArrivedCount() != int64(len(returnedIDs)) {
		t.Fatalf("the metrics count %d created, %d cancelled, %d return arrived — want the read's %d, %d, %d",
			created.GetCreatedCount(), cancel.GetCancelCount(), arrived.GetReturnArrivedCount(),
			len(createdIDs), len(cancelledIDs), len(returnedIDs))
	}

	for _, twin := range []struct {
		what   string
		goods  float64
		ids    []uint64
		metric float64
	}{
		{"created", got.GetCreatedGoodsCost(), createdIDs, created.GetCreatedTotal()},
		{"cancelled", got.GetCancelGoodsCost(), cancelledIDs, cancel.GetCancelTotal()},
		{"return arrived", got.GetReturnArrivedGoodsCost(), returnedIDs, arrived.GetReturnArrivedTotal()},
	} {
		fees := feesOf(t, db, twin.ids...)
		if fees == 0 {
			t.Fatalf("%s: the fixture counts no fee — the twin would not tell goods from the total", twin.what)
		}

		if !san_money.Equal(twin.goods+fees, twin.metric) {
			t.Errorf("%s: goods %v + the counted orders' fees %v = %v, but the metric's total is %v — not the same orders "+
				"on the same days", twin.what, twin.goods, fees, twin.goods+fees, twin.metric)
		}
	}
}

// A WINDOW WITH NO MOVE reads three zeros — before the team's first order, and for a team with none.
func TestOrderGoodsCostTotal_AnEmptyWindowReadsZero(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newServiceWithFees(t, db, knownCosts(), &fakeFees{percent: 2.5})
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{})
	shop := insertShop(t, db, 2, "Shop", "S1", "shopee")

	id := goodsOrder(t, db, svc, 2, shop, 1, wibAt(10, 5, 10, 0))
	cancelOrder(t, db, analytic, id, wibAt(10, 6, 10, 0))

	wantGoods(t, "September", readGoods(t, analytic, 2, "2026-09-01", "2026-09-30"), 0, 0, 0)
	wantGoods(t, "a team with no orders", readGoods(t, analytic, 4, "2026-10-01", "2026-10-31"), 0, 0, 0)
	wantGoods(t, "October", readGoods(t, analytic, 2, "2026-10-01", "2026-10-31"), goodsOf(1), goodsOf(1), 0)
}

// THE DAY IS JAKARTA'S: a placement at 23:59 WIB counts on its own day and one at 00:00 WIB on the next — and so does a
// cancel and a return's arrival, each on its own timeline row's instant. Each single-day window agrees with the order
// metrics' count for that day.
func TestOrderGoodsCostTotal_TheDayBoundaryIsJakartaMidnight(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newServiceWithFees(t, db, knownCosts(), &fakeFees{percent: 2.5})
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{})
	shop := insertShop(t, db, 2, "Shop", "S1", "shopee")

	late := goodsOrder(t, db, svc, 2, shop, 1, wibAt(10, 20, 23, 59))
	foldEvent(t, analytic, placedEvent(late, wibAt(10, 20, 23, 59)))

	midnight := goodsOrder(t, db, svc, 2, shop, 2, wibAt(10, 21, 0, 0))
	foldEvent(t, analytic, placedEvent(midnight, wibAt(10, 21, 0, 0)))

	cancelOrder(t, db, analytic, late, wibAt(10, 21, 23, 59))
	returnOrder(t, db, analytic, midnight, wibAt(10, 21, 1, 0), wibAt(10, 22, 0, 0))

	for _, day := range []struct {
		day                         string
		created, cancelled, arrived float64
	}{
		{"2026-10-20", goodsOf(1), 0, 0},
		{"2026-10-21", goodsOf(2), goodsOf(1), 0},
		{"2026-10-22", 0, 0, goodsOf(2)},
	} {
		wantGoods(t, day.day, readGoods(t, analytic, 2, day.day, day.day), day.created, day.cancelled, day.arrived)

		created, cancel, arrived := metricSummaryOver(t, analytic, 2, day.day, day.day)
		if (created.GetCreatedCount() == 1) != (day.created != 0) || (cancel.GetCancelCount() == 1) != (day.cancelled != 0) ||
			(arrived.GetReturnArrivedCount() == 1) != (day.arrived != 0) {
			t.Errorf("%s: the metrics count %d / %d / %d — not the read's day", day.day, created.GetCreatedCount(),
				cancel.GetCancelCount(), arrived.GetReturnArrivedCount())
		}
	}
}

// A WAREHOUSE READS NONE OF THE SELLER'S MONEY: asked for the warehouse that ships every one of team 2's orders, the read
// answers the warehouse's OWN orders — none — so all three are 0 (a-warehouse-sees-no-seller-money).
func TestOrderGoodsCostTotal_AWarehouseReadsNoSellerMoney(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newServiceWithFees(t, db, knownCosts(), &fakeFees{percent: 2.5})
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{testWarehouse: true})
	shop := insertShop(t, db, 2, "Shop", "S1", "shopee")

	shipped := goodsOrder(t, db, svc, 2, shop, 1, wibAt(10, 5, 10, 0))
	cancelled := goodsOrder(t, db, svc, 2, shop, 2, wibAt(10, 5, 11, 0))
	cancelOrder(t, db, analytic, cancelled, wibAt(10, 6, 10, 0))
	returnOrder(t, db, analytic, shipped, wibAt(10, 7, 10, 0), wibAt(10, 8, 10, 0))

	wantGoods(t, "the seller", readGoods(t, analytic, 2, "2026-10-01", "2026-10-31"), goodsOf(1)+goodsOf(2), goodsOf(2),
		goodsOf(1))
	wantGoods(t, "the warehouse shipping them", readGoods(t, analytic, testWarehouse, "2026-10-01", "2026-10-31"), 0, 0, 0)
}

// A BAD WINDOW IS REFUSED: a day that does not exist, and a `to` before `from` — never swapped, never read.
func TestOrderGoodsCostTotal_RefusesABadWindow(t *testing.T) {
	db := san_testdb.DB(t)
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{})

	for _, w := range []struct{ name, from, to, refusal string }{
		{"a from that is no day", "2026-02-31", "2026-03-31", "window_from_not_a_day"},
		{"a to that is no day", "2026-03-01", "2026-13-01", "window_to_not_a_day"},
		{"to before from", "2026-10-31", "2026-10-01", "window_backwards"},
	} {
		_, err := analytic.OrderGoodsCostTotal(context.Background(), connect.NewRequest(&sellingv1.OrderGoodsCostTotalRequest{
			TeamId: 2, From: w.from, To: w.to,
		}))

		var cerr *connect.Error
		if !errors.As(err, &cerr) || cerr.Code() != connect.CodeInvalidArgument {
			t.Errorf("%s: err = %v, want InvalidArgument", w.name, err)

			continue
		}

		wantRefusal(t, err, w.refusal)
	}
}
