//go:build raceaudit

// Concurrency audit (the audit-sql skill) for a fix of an order's shop against its CANCEL — an-orders-shop-is-fixed-
// and-counted-on-the-day, the owner's "C" of 2026-12-01: the shop is fixed in every status, the cancel's included.
//
// Both writes take the order's row lock first (loadScopedOrder), so they queue: whichever commits second writes its
// timeline row after the other's. Both always land — the fix refuses no status, and the cancel finds the order still
// pending whether or not it was fixed. Then the order metrics, folded scrambled: a fix first files the cancel under the
// new shop (shopAtCancel finds no fix after the cancel's row); a cancel first keeps it under the old shop on its day and
// the fix carries it over — either way the totals are the final timeline's: created and cancelled once, under the shop
// the order is in now. The re-fold of the day gives back the same.
//
//	go test -tags raceaudit -count=1 -run TestRace_OrderShopUpdate_AgainstACancel -v ./backend/services/selling_service/selling_v1/
package selling_v1_test

import (
	"context"
	"testing"
	"time"

	"connectrpc.com/connect"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// cleanCancelFixFold empties the race team's fold dedup — the cancels' claims too — and its report, before and after.
func cleanCancelFixFold(t *testing.T, h *san_race.Harness) {
	t.Helper()

	clean := func() {
		err := h.DB().Exec(`DELETE FROM order_event_logs WHERE id IN (
		    SELECT 'order-placed:' || id FROM orders WHERE team_id = ?
		    UNION SELECT 'order-cancelled:' || id FROM orders WHERE team_id = ?
		    UNION SELECT 'order-shop-changed:' || c.id FROM order_shop_changes c WHERE c.team_id = ?
		    UNION SELECT 'order-status-changed:' || l.id FROM order_timeline_logs l
		          JOIN orders o ON o.id = l.order_id WHERE o.team_id = ?)`,
			raceOrderTeam, raceOrderTeam, raceOrderTeam, raceOrderTeam).Error
		if err != nil {
			t.Errorf("cleaning the fold's dedup: %v", err)
		}

		err = h.DB().Exec(`DELETE FROM order_daily_reports WHERE team_id = ?`, raceOrderTeam).Error
		if err != nil {
			t.Errorf("cleaning the fold's report: %v", err)
		}
	}

	clean()
	t.Cleanup(clean)
}

// raceTotals is one metric's count over every day under (the old shop, the new).
func raceTotals(t *testing.T, h *san_race.Harness, metric string, wrong, right uint64) [2]int64 {
	t.Helper()

	got := [2]int64{}

	err := h.DB().Raw(`SELECT
	    COALESCE(SUM(order_count) FILTER (WHERE shop_id = ?), 0),
	    COALESCE(SUM(order_count) FILTER (WHERE shop_id = ?), 0)
	FROM order_daily_reports WHERE team_id = ? AND metric = ?`, wrong, right, raceOrderTeam, metric).
		Row().Scan(&got[0], &got[1])
	if err != nil {
		t.Fatalf("%s totals: %v", metric, err)
	}

	return got
}

// A FIX AND A CANCEL OF ONE PENDING ORDER AT ONCE, × 20 rounds, the cancel held back a beat in every other round so
// both orders of arrival happen: both land, one change, the order cancelled in the new shop — and the metrics, folded
// scrambled and then re-folded, count it created once and cancelled once, under the new shop only.
func TestRace_OrderShopUpdate_AgainstACancel(t *testing.T) {
	h := orderRaceHarness(t)
	cleanCancelFixFold(t, h)

	rec := &moveRecorder{}
	svc := newServiceWithEvents(t, h.DB(), rec.send)
	analytic := selling_v1.NewAnalytic(h.DB(), fakeTeamTypes{})
	wrong := insertShop(t, h.DB(), raceOrderTeam, "Race Wrong", "RC-W", "shopee")
	right := insertShop(t, h.DB(), raceOrderTeam, "Race Right", "RC-R", "shopee")

	cancelFirst := 0

	for round := range 20 {
		rec.mu.Lock()
		rec.events = nil
		rec.mu.Unlock()

		orderID := raceOrder(t, svc, wrong)

		res := h.Race(t, 2, func(i int) error {
			if i == 0 {
				return raceFix(svc, orderID, right)
			}

			if round%2 == 1 {
				time.Sleep(20 * time.Millisecond)
			}

			_, err := svc.OrderCancel(asUser(7), connect.NewRequest(&sellingv1.OrderCancelRequest{
				TeamId: raceOrderTeam, OrderId: orderID,
			}))

			return err
		})

		if res.Failed() > 0 {
			t.Fatalf("round %d: %d calls failed — deadlocks %d", round, res.Failed(), res.Count(san_race.Deadlock))
		}

		changes := shopChanges(t, h.DB(), orderID)
		if len(changes) != 1 || changes[0].FromShopID != wrong || changes[0].ToShopID != right {
			t.Fatalf("round %d: changes %+v, want one %d → %d", round, changes, wrong, right)
		}

		var (
			status    string
			shopID    uint64
			cancelLog uint64
		)

		err := h.DB().Raw(`SELECT status, shop_id FROM orders WHERE id = ?`, orderID).Row().Scan(&status, &shopID)
		if err != nil {
			t.Fatalf("round %d: the order: %v", round, err)
		}

		if status != "cancel" || shopID != right {
			t.Fatalf("round %d: the order is %s in shop %d, want cancel in %d", round, status, shopID, right)
		}

		err = h.DB().Raw(`SELECT id FROM order_timeline_logs WHERE order_id = ? AND status = 'cancel'`, orderID).
			Scan(&cancelLog).Error
		if err != nil {
			t.Fatalf("round %d: the cancel's row: %v", round, err)
		}

		if cancelLog < changes[0].TimelineLogID {
			cancelFirst++
		}

		// Fold the placement and every published event, the latest first — a scrambled delivery.
		foldEvent(t, analytic, placedEvent(orderID, changes[0].CreatedAt))

		rec.mu.Lock()
		events := append(rec.events[:0:0], rec.events...)
		rec.mu.Unlock()

		for i := len(events) - 1; i >= 0; i-- {
			if events[i].GetOrderPlaced() != nil {
				continue
			}

			err = analytic.FoldHandler()(context.Background(), events[i])
			if err != nil {
				t.Fatalf("round %d: fold %s: %v", round, events[i].GetEventId(), err)
			}
		}

		for _, metric := range []string{"created", "cancelled"} {
			got := raceTotals(t, h, metric, wrong, right)
			if got != [2]int64{0, 1} {
				t.Fatalf("round %d (cancel row %d, fix note %d): %s = %v under (old, new), want [0 1]",
					round, cancelLog, changes[0].TimelineLogID, metric, got)
			}
		}

		// THE RE-FOLD of the day, from nothing: the same — over every round's order so far, each folded and claimed, each
		// cancelled in the new shop.
		day := changes[0].CreatedAt.In(time.FixedZone("WIB", 7*60*60)).Format(time.DateOnly)
		all := [2]int64{0, int64(round) + 1}

		err = h.DB().Exec(`DELETE FROM order_daily_reports WHERE team_id = ?`, raceOrderTeam).Error
		if err != nil {
			t.Fatalf("round %d: reset report: %v", round, err)
		}

		_, err = analytic.DayRefold(context.Background(), selling_v1.OrderDayRefoldInput{TeamID: raceOrderTeam, Day: day})
		if err != nil {
			t.Fatalf("round %d: re-fold %s: %v", round, day, err)
		}

		for _, metric := range []string{"created", "cancelled"} {
			got := raceTotals(t, h, metric, wrong, right)
			if got != all {
				t.Fatalf("round %d: re-folded %s = %v under (old, new), want %v", round, metric, got, all)
			}
		}

		err = h.DB().Exec(`DELETE FROM order_daily_reports WHERE team_id = ?`, raceOrderTeam).Error
		if err != nil {
			t.Fatalf("round %d: reset report: %v", round, err)
		}
	}

	t.Logf("the cancel came first in %d of 20 rounds, the fix in %d", cancelFirst, 20-cancelFirst)

	if cancelFirst == 0 || cancelFirst == 20 {
		t.Fatalf("only one order was run (the cancel first in %d of 20) — the race proves nothing about the other", cancelFirst)
	}
}
