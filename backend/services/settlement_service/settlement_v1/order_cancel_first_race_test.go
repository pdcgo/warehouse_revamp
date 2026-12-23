//go:build raceaudit

// Concurrency audit for a cancel that arrives before its placement (the audit-sql skill) — ordering-is-each-services-job,
// backlog #549.
//
// The order's placement and its cancel reach settlement on two topics with no ordering key. The cancel KEEPS itself
// (order_settlement_cancels, its own committed statement) BEFORE it reads the live sale and the deductions; the
// placement reads the kept cancel AFTER posting its rows. So whatever the timing, one side sees the other — the cancel
// finds the placement's rows and closes them, or the placement finds the kept cancel and closes them itself — and the
// order always ends closed: no live sale, no live deduction, the position at 0.
//
//	go test -tags raceaudit -count=1 -run 'TestRace_CancelFirst|TestInterleave_CancelFirst' -v ./backend/services/settlement_service/settlement_v1/
package settlement_v1_test

import (
	"context"
	"strconv"
	"sync/atomic"
	"testing"
	"time"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

var cancelFirstTables = []string{
	"settlement_logs",
	"order_settlements",
	"shop_settlements",
	"order_settlement_shop_moves",
	"order_settlement_cancels",
}

// cfPlace is the order's placement with the marketplace's breakdown — a sale and three deductions — for `orderID`.
func cfPlace(svc *settlement_v1.Service, orderID uint64) error {
	return svc.OrderSaleHandler()(context.Background(), cfFor(placedWithBreakdown(), orderID))
}

// cfCancel is the order's cancel, two hours after the placement, for `orderID`.
func cfCancel(svc *settlement_v1.Service, orderID uint64) error {
	return svc.OrderSaleHandler()(context.Background(), cfFor(cancelledEvent(cfCancelledAt), orderID))
}

// cfEnd is how the order ended: its account, and its rows by kind.
type cfEnd struct {
	Initial   float64
	Deduction float64
	Balance   float64
	LogSum    float64
	Sales     int
	Cancels   int
	Deds      int
	Opposites int
}

func cfEndOf(t *testing.T, db *gorm.DB, orderID uint64) cfEnd {
	t.Helper()

	var account struct {
		Initial   float64
		Deduction float64
		Balance   float64
	}

	err := db.Raw(`SELECT initial_total AS initial, deduction_total AS deduction, last_balance AS balance
FROM order_settlements WHERE order_id = ?`, orderID).Scan(&account).Error
	if err != nil {
		t.Fatalf("order %d: the account: %v", orderID, err)
	}

	var end cfEnd

	err = db.Raw(`
SELECT COALESCE(SUM(change), 0) AS log_sum,
       COUNT(*) FILTER (WHERE settlement_type = 'initial_total') AS sales,
       COUNT(*) FILTER (WHERE settlement_type = 'initial_total_cancel') AS cancels,
       COUNT(*) FILTER (WHERE settlement_type = 'deduction' AND reverses_id IS NULL) AS deds,
       COUNT(*) FILTER (WHERE settlement_type = 'deduction' AND reverses_id IS NOT NULL) AS opposites
FROM settlement_logs WHERE order_id = ?`, orderID).Scan(&end).Error
	if err != nil {
		t.Fatalf("order %d: the rows: %v", orderID, err)
	}

	end.Initial = account.Initial
	end.Deduction = account.Deduction
	end.Balance = account.Balance

	return end
}

// cfWantClosedEnd fails unless the order ended as both arrival orders end: one sale, its cancel, every deduction and
// its opposite once, the account closed and equal to its rows' sum.
func cfWantClosedEnd(t *testing.T, end cfEnd, what string) {
	t.Helper()

	if end.Sales != 1 || end.Cancels != 1 || end.Deds != len(dedWant) || end.Opposites != len(dedWant) ||
		!san_money.IsZero(end.Initial) || !san_money.IsZero(end.Deduction) || !san_money.IsZero(end.Balance) ||
		!san_money.IsZero(end.LogSum) {
		t.Fatalf("%s: the order ends %+v — want one sale, one cancel, %d deductions and %d opposites, all at 0",
			what, end, len(dedWant), len(dedWant))
	}
}

// cfHook runs `competitor` once, at the first statement of the code under test that `match` picks (before it runs) —
// and waits for it up to a second. It reports whether the competitor was still BLOCKED when the call went on.
type cfHook struct {
	armed   atomic.Bool
	blocked atomic.Bool
	done    chan error
}

func cfRegister(
	t *testing.T,
	db *gorm.DB,
	name string,
	match func(tx *gorm.DB) bool,
	competitor func() error,
) *cfHook {
	t.Helper()

	hook := &cfHook{done: make(chan error, 1)}
	hook.armed.Store(true)

	fire := func(tx *gorm.DB) {
		if !hook.armed.Load() || !match(tx) || !hook.armed.CompareAndSwap(true, false) {
			return
		}

		go func() {
			hook.done <- competitor()
		}()

		select {
		case err := <-hook.done:
			hook.done <- err
		case <-time.After(time.Second):
			hook.blocked.Store(true)
		}
	}

	err := db.Callback().Create().Before("gorm:create").Register(name, fire)
	if err != nil {
		t.Fatalf("register %s: %v", name, err)
	}

	t.Cleanup(func() {
		_ = db.Callback().Create().Remove(name)
	})

	return hook
}

func (h *cfHook) wait(t *testing.T) error {
	t.Helper()

	select {
	case err := <-h.done:
		return err
	case <-time.After(15 * time.Second):
		t.Fatal("the competitor never finished")

		return nil
	}
}

// THE PLACEMENT LANDS AS THE CANCEL IS BEING KEPT — the cancel has read nothing yet when the whole placement (its sale,
// its three deductions, its read of the kept cancel) runs: it finds no cancel and leaves its rows open. The cancel,
// kept next, must then FIND them — it reads after keeping — and close them. Keeping the cancel after its read instead
// (read nothing → the placement opens and finds no cancel → keep) leaves the sale live for good.
func TestInterleave_CancelFirst_ThePlacementLandsAsTheCancelIsKept(t *testing.T) {
	h := san_race.New(t, cancelFirstTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	hook := cfRegister(t, db, "s549:before-the-keep",
		func(tx *gorm.DB) bool {
			return tx.Statement.Table == "order_settlement_cancels"
		},
		func() error {
			return cfPlace(svc, order)
		})

	err := cfCancel(svc, order)
	if err != nil {
		t.Fatalf("the cancel: %v", err)
	}

	err = hook.wait(t)
	if err != nil {
		t.Fatalf("the placement: %v", err)
	}

	if hook.blocked.Load() {
		t.Fatal("the placement waited on the cancel — nothing of the cancel should hold a lock before it is kept")
	}

	cfWantClosedEnd(t, cfEndOf(t, db, order), "the placement before the keep")
}

// THE CANCEL LANDS BETWEEN THE PLACEMENT'S SALE AND ITS DEDUCTIONS — the sale committed, the first deduction's post just
// begun (no lock held). The whole cancel runs: it closes the sale and finds no deduction to reverse. The placement then
// posts its three deductions and must read the kept cancel AFTER them and reverse each — without that read they stay
// live on a cancelled order.
func TestInterleave_CancelFirst_TheCancelLandsBetweenTheSaleAndItsDeductions(t *testing.T) {
	h := san_race.New(t, cancelFirstTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	// Every post of the order opens with its account's insert-if-absent: the sale's is the first, the first
	// deduction's the second.
	var accountInserts atomic.Int32

	hook := cfRegister(t, db, "s549:before-the-first-deduction",
		func(tx *gorm.DB) bool {
			return tx.Statement.Table == "order_settlements" && accountInserts.Add(1) == 2
		},
		func() error {
			return cfCancel(svc, order)
		})

	err := cfPlace(svc, order)
	if err != nil {
		t.Fatalf("the placement: %v", err)
	}

	err = hook.wait(t)
	if err != nil {
		t.Fatalf("the cancel: %v", err)
	}

	if hook.blocked.Load() {
		t.Fatal("the cancel waited on the placement — the deduction's post held a lock before its first statement")
	}

	cfWantClosedEnd(t, cfEndOf(t, db, order), "the cancel between the sale and its deductions")
}

// THE PLACEMENT (DELIVERED TWICE) AND THE CANCEL AT ONCE, × 20 rounds — a sleep of round%10 ms on one side,
// alternating, so both arrival orders are hit; the rounds taking each are counted (the cancel kept before the sale was
// posted, or after) and both must occur. Every round: no call fails, no deadlock, the order ends closed.
func TestRace_CancelFirst_ThePlacementAndTheCancelAtOnce(t *testing.T) {
	h := san_race.New(t, cancelFirstTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	cancelFirst, placementFirst := 0, 0

	for round := range 20 {
		orderID := order + uint64(round)*10
		pause := time.Duration(round%10) * time.Millisecond

		res := h.Race(t, 3, func(i int) error {
			if i == 0 {
				if round%2 == 0 {
					time.Sleep(pause)
				}

				return cfCancel(svc, orderID)
			}

			if round%2 == 1 {
				time.Sleep(pause)
			}

			return cfPlace(svc, orderID)
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() > 0 {
			t.Fatalf("round %d: %d calls failed — deadlocks %d", round, res.Failed(), res.Count(san_race.Deadlock))
		}

		cfWantClosedEnd(t, cfEndOf(t, db, orderID), "round "+strconv.Itoa(round))

		var keptFirst bool

		err := db.Raw(`SELECT c.created_at < l.created_at FROM order_settlement_cancels c
JOIN settlement_logs l ON l.order_id = c.order_id AND l.settlement_type = 'initial_total'
WHERE c.order_id = ?`, orderID).Scan(&keptFirst).Error
		if err != nil {
			t.Fatalf("round %d: which came first: %v", round, err)
		}

		if keptFirst {
			cancelFirst++
		} else {
			placementFirst++
		}
	}

	t.Logf("the cancel kept before the sale in %d rounds, after it in %d", cancelFirst, placementFirst)

	if cancelFirst == 0 || placementFirst == 0 {
		t.Fatalf("only one arrival order ran (%d cancel first, %d placement first) — the race proves nothing about the "+
			"other", cancelFirst, placementFirst)
	}
}
