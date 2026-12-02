package selling_v1_test

import (
	"context"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// AN ORDER'S SHOP IS FIXED IN EVERY STATUS — THE ORDER METRICS (an-orders-shop-is-fixed-and-counted-on-the-day, the
// owner's "C" of 2026-12-01): a cancel counts under the shop the order was in AT the cancel — its own timeline row — in
// the fold and the re-fold alike, so a fix BEFORE the cancel files the cancel under the new shop, and a fix AFTER it
// leaves the cancel's day as it was and moves the cancelled count −1 old / +1 new on the fix's day, with every other
// count the order had. A late, redelivered or re-folded cancel never lands on a shop the order only moved to later.

// The order is cancelled on 22 Oct (it was placed on fixPlacedAt, 20 Oct); the fix is made today.
var fixCancelledAt = time.Date(2026, 10, 22, 15, 0, 0, 0, time.FixedZone("WIB", 7*60*60))

const fixCancelledDay = "2026-10-22"

// shopFixAnalytic is a service publishing into a recorder, with the fee pricer (so Warehouse Fee is counted), and the
// order metrics over the same database.
func shopFixAnalytic(t *testing.T, db *gorm.DB) (*selling_v1.Service, *moveRecorder, *selling_v1.Analytic) {
	t.Helper()

	rec := &moveRecorder{}
	svc := selling_v1.NewService(db, knownCosts(), rec.send, &fakeCatalog{}, &fakeCredit{}, everyoneMayWrite{}, nil,
		&fakeFees{percent: 2.5}, nil, nil, nil)

	return svc, rec, selling_v1.NewAnalytic(db, fakeTeamTypes{testWarehouse: true})
}

// cancelledPricedOrder is a priced order of team 2 (14.350 total cost, 12.000 platform total, 350 fee) in shopID:
// placed on fixPlacedAt and cancelled at fixCancelledAt — its status and its timeline row INTO cancel, as OrderCancel
// leaves them. It answers the order.
func cancelledPricedOrder(t *testing.T, svc *selling_v1.Service, db *gorm.DB, shopID uint64) uint64 {
	t.Helper()

	orderID := pricedOrder(t, svc, shopID)
	backdateOrder(t, db, orderID, fixPlacedAt)
	timelineMove(t, db, orderID, "cancel", fixCancelledAt)

	err := db.Exec(`UPDATE orders SET status = 'cancel' WHERE id = ?`, orderID).Error
	if err != nil {
		t.Fatalf("set cancel: %v", err)
	}

	return orderID
}

// lastEvent is the last event the recorder caught, which must be of the wanted kind.
func lastEvent(t *testing.T, rec *moveRecorder, kind string, is func(*eventsv1.Event) bool) *eventsv1.Event {
	t.Helper()

	rec.mu.Lock()
	defer rec.mu.Unlock()

	if len(rec.events) == 0 || !is(rec.events[len(rec.events)-1]) {
		t.Fatalf("the last event is not %s", kind)
	}

	return rec.events[len(rec.events)-1]
}

func isShopFix(e *eventsv1.Event) bool { return e.GetOrderShopChanged() != nil }

func isCancel(e *eventsv1.Event) bool { return e.GetOrderCancelled() != nil }

// byShop is one metric over every day, summed per shop — the count per shop.
func byShop(t *testing.T, db *gorm.DB, metric string) map[uint64]int64 {
	t.Helper()

	var rows []struct {
		ShopID     uint64
		OrderCount int64
	}

	err := db.Raw(`SELECT shop_id, SUM(order_count) AS order_count FROM order_daily_reports
WHERE team_id = 2 AND metric = ? GROUP BY shop_id`, metric).Scan(&rows).Error
	if err != nil {
		t.Fatalf("%s by shop: %v", metric, err)
	}

	out := map[uint64]int64{}
	for _, row := range rows {
		out[row.ShopID] = row.OrderCount
	}

	return out
}

// refoldAgrees re-folds each day: nothing changes and no row is rewritten — then the day wiped and re-folded from
// nothing gives back the same figures.
func refoldAgrees(t *testing.T, db *gorm.DB, analytic *selling_v1.Analytic, days ...string) {
	t.Helper()

	for _, day := range days {
		folded := dayFigures(t, db, 2, day)
		versions := dayVersions(t, db, 2, day)

		result := refoldOrders(t, analytic, 2, day, false)
		if result.Changed() {
			t.Fatalf("re-fold of %s changed rows: %+v", day, result.Rows)
		}

		wantFigures(t, "re-folded "+day, dayFigures(t, db, 2, day), folded)

		got := dayVersions(t, db, 2, day)
		if len(got) != len(versions) {
			t.Fatalf("re-fold of %s left %d rows, want %d", day, len(got), len(versions))
		}

		for k, ctid := range versions {
			if got[k] != ctid {
				t.Fatalf("re-fold of %s rewrote %s", day, k)
			}
		}

		err := db.Exec(`DELETE FROM order_daily_reports WHERE team_id = 2 AND day = CAST(? AS date)`, day).Error
		if err != nil {
			t.Fatalf("wipe %s: %v", day, err)
		}

		refoldOrders(t, analytic, 2, day, false)
		wantFigures(t, day+" re-folded from nothing", dayFigures(t, db, 2, day), folded)
	}
}

// A CANCEL, THEN A FIX: the cancel counts under the shop it was made in, on its own day — whether its event is folded
// before the fix or only after it (late). The fix takes created AND cancelled off the old shop and onto the new on the
// fix's day; Warehouse Fee's net is 0 (the cancel took it back), so no fee row moves. The cancel's day is untouched,
// the fix's redelivery counts nothing, and every day re-folds to exactly what the fold wrote.
func TestOrderMetricFold_ACancelThenAFix_MovesTheCancelledCountOnTheFixDay(t *testing.T) {
	for _, late := range []bool{false, true} {
		name := "the cancel folded before the fix"
		if late {
			name = "the cancel folded late, after the fix"
		}

		t.Run(name, func(t *testing.T) {
			db := san_testdb.DB(t)
			svc, rec, analytic := shopFixAnalytic(t, db)
			wrong := insertShop(t, db, 2, "Melati Official", "MO", "shopee")
			right := insertShop(t, db, 2, "Melati Store", "MS", "shopee")
			orderID := cancelledPricedOrder(t, svc, db, wrong)

			foldEvent(t, analytic, placedEvent(orderID, fixPlacedAt))

			if !late {
				foldEvent(t, analytic, cancelledEvent(orderID, fixCancelledAt))
			}

			cancelDayBefore := dayFigures(t, db, 2, fixCancelledDay)

			// The fix, on a CANCELLED order — taken now.
			_, err := fixShop(svc, asUser(7), 2, orderID, right)
			if err != nil {
				t.Fatalf("fix a cancelled order: %v", err)
			}

			fixEvent := lastEvent(t, rec, "OrderShopChanged", isShopFix)
			foldEvent(t, analytic, fixEvent)
			foldEvent(t, analytic, fixEvent) // the redelivery

			if late {
				foldEvent(t, analytic, cancelledEvent(orderID, fixCancelledAt))
				foldEvent(t, analytic, cancelledEvent(orderID, fixCancelledAt)) // the redelivery
			} else {
				wantFigures(t, "the cancel's day after the fix", dayFigures(t, db, 2, fixCancelledDay), cancelDayBefore)
			}

			wantFigures(t, "the placement's day", dayFigures(t, db, 2, fixPlacedDay), map[string]selling_service_models.OrderMetricColumns{
				key("created", wrong): cols(1, 14_350, 12_000), key("warehouse_fee", wrong): cols(1, 350, 0),
			})
			wantFigures(t, "the cancel's day", dayFigures(t, db, 2, fixCancelledDay), map[string]selling_service_models.OrderMetricColumns{
				key("cancelled", wrong): cols(1, 14_350, 12_000), key("warehouse_fee", wrong): cols(-1, -350, 0),
			})

			today := todayInJakarta()

			wantFigures(t, "the fix's day", dayFigures(t, db, 2, today), map[string]selling_service_models.OrderMetricColumns{
				key("created", wrong):   cols(-1, -14_350, -12_000),
				key("created", right):   cols(1, 14_350, 12_000),
				key("cancelled", wrong): cols(-1, -14_350, -12_000),
				key("cancelled", right): cols(1, 14_350, 12_000),
			})

			// Over the whole window the order is created and cancelled under the new shop only, its fee netted out.
			for metric, want := range map[string]map[uint64]int64{
				"created":       {wrong: 0, right: 1},
				"cancelled":     {wrong: 0, right: 1},
				"warehouse_fee": {wrong: 0},
			} {
				got := byShop(t, db, metric)
				for shop, n := range want {
					if got[shop] != n {
						t.Fatalf("%s by shop = %v, want %v", metric, got, want)
					}
				}

				if _, ok := got[right]; metric == "warehouse_fee" && ok {
					t.Fatalf("warehouse_fee moved to the new shop: %v — a cancelled order's fee nets to 0", got)
				}
			}

			refoldAgrees(t, db, analytic, fixPlacedDay, fixCancelledDay, today)
		})
	}
}

// A FIX, THEN A CANCEL: a pending order is fixed and then cancelled (OrderCancel, the real write) — the cancel counts
// under the NEW shop, on the cancel's day, whichever of the two events is folded first. The fix had moved created and
// the fee; the cancel takes the fee back under the new shop, so the old shop nets 0 everywhere. The re-fold agrees.
func TestOrderMetricFold_AFixThenACancel_TheCancelCountsUnderTheNewShop(t *testing.T) {
	for _, cancelFirst := range []bool{false, true} {
		name := "folded in order"
		if cancelFirst {
			name = "the cancel folded before the fix"
		}

		t.Run(name, func(t *testing.T) {
			db := san_testdb.DB(t)
			svc, rec, analytic := shopFixAnalytic(t, db)
			wrong := insertShop(t, db, 2, "Melati Official", "MO", "shopee")
			right := insertShop(t, db, 2, "Melati Store", "MS", "shopee")
			orderID := pricedOrder(t, svc, wrong)
			backdateOrder(t, db, orderID, fixPlacedAt)

			_, err := fixShop(svc, asUser(7), 2, orderID, right)
			if err != nil {
				t.Fatalf("fix a pending order: %v", err)
			}

			fixEvent := lastEvent(t, rec, "OrderShopChanged", isShopFix)

			_, err = svc.OrderCancel(asUser(7), connect.NewRequest(&sellingv1.OrderCancelRequest{TeamId: 2, OrderId: orderID}))
			if err != nil {
				t.Fatalf("cancel the fixed order: %v", err)
			}

			cancelEvent := lastEvent(t, rec, "OrderCancelled", isCancel)

			foldEvent(t, analytic, placedEvent(orderID, fixPlacedAt))

			if cancelFirst {
				foldEvent(t, analytic, cancelEvent)
				foldEvent(t, analytic, fixEvent)
			} else {
				foldEvent(t, analytic, fixEvent)
				foldEvent(t, analytic, cancelEvent)
			}

			today := todayInJakarta()

			wantFigures(t, "the placement's day", dayFigures(t, db, 2, fixPlacedDay), map[string]selling_service_models.OrderMetricColumns{
				key("created", wrong): cols(1, 14_350, 12_000), key("warehouse_fee", wrong): cols(1, 350, 0),
			})

			// The fix and the cancel share today: the fix's −1 / +1 and the cancel's +1 under the new shop, its fee
			// taken back there.
			fixDay := dayFigures(t, db, 2, today)

			for k, want := range map[string]int64{
				key("created", wrong): -1, key("created", right): 1,
				key("warehouse_fee", wrong): -1, key("warehouse_fee", right): 0,
				key("cancelled", right): 1,
			} {
				if fixDay[k].OrderCount != want {
					t.Fatalf("the fix's day: %s = %d, want %d (all: %+v)", k, fixDay[k].OrderCount, want, fixDay)
				}
			}

			if _, ok := fixDay[key("cancelled", wrong)]; ok {
				t.Fatalf("a cancel after the fix counted under the old shop: %+v", fixDay)
			}

			refoldAgrees(t, db, analytic, fixPlacedDay, today)
		})
	}
}

// A FIX AT PACKED, THEN BACK TO PENDING, THEN ON TO SHIPPED — every move through the real writes, every event the
// service published folded in order: the moves before the fix (Confirmed, Packed) and the placement are carried to the
// new shop on the fix's day; every move after it — Back to pending, Confirmed and Packed again, Handed over, Shipped —
// counts under the new shop. The fix raised no Cetak ulang label: the handover went through. The re-fold agrees.
func TestOrderMetricFold_AFixAtPackedThenBackToPendingThenShipped(t *testing.T) {
	db := san_testdb.DB(t)
	svc, rec, analytic := shopFixAnalytic(t, db)
	wrong := insertShop(t, db, 2, "Melati Official", "MO", "shopee")
	right := insertShop(t, db, 2, "Melati Store", "MS", "shopee")
	orderID := pricedOrder(t, svc, wrong)

	moveOrder(t, svc, testWarehouse, orderID, sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, "")
	moveOrder(t, svc, testWarehouse, orderID, sellingv1.OrderStatus_ORDER_STATUS_PACKED, "")

	_, err := fixShop(svc, asUser(7), 2, orderID, right)
	if err != nil {
		t.Fatalf("fix a packed order: %v", err)
	}

	moveOrder(t, svc, testWarehouse, orderID, sellingv1.OrderStatus_ORDER_STATUS_PENDING, "dibongkar, salah barang")
	moveOrder(t, svc, testWarehouse, orderID, sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, "")
	moveOrder(t, svc, testWarehouse, orderID, sellingv1.OrderStatus_ORDER_STATUS_PACKED, "")
	moveOrder(t, svc, testWarehouse, orderID, sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, "")
	moveOrder(t, svc, 2, orderID, sellingv1.OrderStatus_ORDER_STATUS_SHIPPED, "")

	rec.mu.Lock()
	events := append(rec.events[:0:0], rec.events...)
	rec.mu.Unlock()

	for _, event := range events {
		err = analytic.FoldHandler()(context.Background(), event)
		if err != nil {
			t.Fatalf("fold %s: %v", event.GetEventId(), err)
		}
	}

	today := todayInJakarta()
	folded := dayFigures(t, db, 2, today)

	for metric, want := range map[string][2]int64{
		"created":               {0, 1},
		"warehouse_fee":         {0, 1},
		"moves_confirmed":       {0, 2},
		"moves_packed":          {0, 2},
		"moves_back_to_pending": {0, 1},
		"moves_handed_over":     {0, 1},
		"moves_shipped":         {0, 1},
	} {
		got := [2]int64{folded[key(metric, wrong)].OrderCount, folded[key(metric, right)].OrderCount}
		if got != want {
			t.Fatalf("%s = %v under (old, new), want %v (all: %+v)", metric, got, want, folded)
		}
	}

	refoldAgrees(t, db, analytic, today)
}
