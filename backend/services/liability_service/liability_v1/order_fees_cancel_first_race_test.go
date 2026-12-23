//go:build raceaudit

// Concurrency audit for a cancel that arrives before its placement (the audit-sql skill) — ordering-is-each-services-job,
// backlog #549.
//
// The order's placement and its cancel reach liability on two topics with no ordering key. The cancel KEEPS itself
// (liability_order_cancels, its own committed statement) BEFORE it reads the charged fees; the placement reads the kept
// cancel AFTER posting its fees (each its own transaction). So whatever the timing, one side sees each fee — the cancel
// finds it and reverses it, or the placement finds the kept cancel and reverses it — and a cancelled order always ends
// with every fee reversed once and both balances at 0.
//
//	go test -tags raceaudit -count=1 -run 'TestRace_OrderFeesCancelFirst|TestInterleave_OrderFeesCancelFirst' -v ./backend/services/liability_service/liability_v1/
package liability_v1_test

import (
	"context"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

var orderCancelTables = []string{"liability_logs", "liability_balances", "liability_order_cancels"}

// ocEnd is how the order ended on the selling team's side: fees and reversals by kind, and both balances.
type ocEnd struct {
	Fees      int
	Reversals int
	Warehouse float64
	Owner     float64
}

func ocEndOf(t *testing.T, db *gorm.DB, orderID uint64) ocEnd {
	t.Helper()

	var end ocEnd

	err := db.Raw(`
SELECT COUNT(*) FILTER (WHERE NOT reversal) AS fees,
       COUNT(*) FILTER (WHERE reversal) AS reversals
FROM liability_logs
WHERE team_id = ? AND source_id = ? AND source_type IN ('order_fee', 'product_fee')`, selling, orderID).
		Scan(&end).
		Error
	if err != nil {
		t.Fatalf("order %d: the legs: %v", orderID, err)
	}

	end.Warehouse = ocBalance(t, db, warehouse)
	end.Owner = ocBalance(t, db, productOwner)

	return end
}

func ocBalance(t *testing.T, db *gorm.DB, creditor uint64) float64 {
	t.Helper()

	var balance float64

	err := db.Raw(`SELECT COALESCE(SUM(balance), 0) FROM liability_balances WHERE team_id = ? AND counterparty_id = ?`,
		creditor, selling).Scan(&balance).Error
	if err != nil {
		t.Fatalf("read the balance of %d: %v", creditor, err)
	}

	return balance
}

func ocWantRefunded(t *testing.T, end ocEnd, what string) {
	t.Helper()

	if end.Fees != 2 || end.Reversals != 2 || !san_money.IsZero(end.Warehouse) || !san_money.IsZero(end.Owner) {
		t.Fatalf("%s: the order ends %+v — want both fees charged once and reversed once, both balances 0", what, end)
	}
}

// ocHook runs `competitor` once, at the first statement of the code under test that `match` picks (before it runs) —
// and waits for it up to a second. It reports whether the competitor was still BLOCKED when the call went on.
type ocHook struct {
	armed   atomic.Bool
	blocked atomic.Bool
	done    chan error
}

func ocRegister(
	t *testing.T,
	name string,
	register func(name string, fn func(*gorm.DB)) error,
	remove func(name string) error,
	match func(tx *gorm.DB) bool,
	competitor func() error,
) *ocHook {
	t.Helper()

	hook := &ocHook{done: make(chan error, 1)}
	hook.armed.Store(true)

	err := register(name, func(tx *gorm.DB) {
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
	})
	if err != nil {
		t.Fatalf("register %s: %v", name, err)
	}

	t.Cleanup(func() {
		_ = remove(name)
	})

	return hook
}

func (h *ocHook) wait(t *testing.T) error {
	t.Helper()

	select {
	case err := <-h.done:
		return err
	case <-time.After(15 * time.Second):
		t.Fatal("the competitor never finished")

		return nil
	}
}

// THE PLACEMENT CHARGES AS THE CANCEL IS BEING KEPT — the cancel has read nothing yet when the whole placement (both
// fees, its read of the kept cancel) runs: it finds no cancel and leaves both fees charged. The cancel, kept next, must
// then FIND them — it reads after keeping — and reverse them. Keeping after the read instead (read nothing → the
// placement charges and finds no cancel → keep) leaves the cancelled order charged for good.
func TestInterleave_OrderFeesCancelFirst_ThePlacementChargesAsTheCancelIsKept(t *testing.T) {
	h := san_race.New(t, orderCancelTables...)
	db := h.DB()
	svc := liability_v1.NewService(db, nil, nil, nil)

	hook := ocRegister(t, "s549:before-the-keep",
		func(name string, fn func(*gorm.DB)) error {
			return db.Callback().Create().Before("gorm:create").Register(name, fn)
		},
		func(name string) error {
			return db.Callback().Create().Remove(name)
		},
		func(tx *gorm.DB) bool {
			return tx.Statement.Table == "liability_order_cancels"
		},
		func() error {
			return svc.ChargeOrder(context.Background(), placedBy(412))
		})

	err := svc.ReverseOrder(context.Background(), selling, 412, canceller, false)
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

	ocWantRefunded(t, ocEndOf(t, db, 412), "the placement before the keep")
}

// THE CANCEL LANDS BETWEEN THE TWO FEES — the warehouse fee committed, the product fee's own transaction just begun (its
// group id drawn, no balance row touched). The whole cancel runs: it reverses the warehouse fee and finds no product
// fee. The placement then posts the product fee and must read the kept cancel AFTER it and reverse it — without that
// read the product owner stays owed for a cancelled order.
func TestInterleave_OrderFeesCancelFirst_TheCancelLandsBetweenTheFees(t *testing.T) {
	h := san_race.New(t, orderCancelTables...)
	db := h.DB()
	svc := liability_v1.NewService(db, nil, nil, nil)

	// Every posting opens by drawing its group id: the warehouse fee's is the first, the product fee's the second.
	var draws atomic.Int32

	hook := ocRegister(t, "s549:before-the-product-fee",
		func(name string, fn func(*gorm.DB)) error {
			return db.Callback().Row().Before("gorm:row").Register(name, fn)
		},
		func(name string) error {
			return db.Callback().Row().Remove(name)
		},
		func(tx *gorm.DB) bool {
			return strings.Contains(tx.Statement.SQL.String(), "liability_group_seq") && draws.Add(1) == 2
		},
		func() error {
			return svc.ReverseOrder(context.Background(), selling, 412, canceller, false)
		})

	err := svc.ChargeOrder(context.Background(), placedBy(412))
	if err != nil {
		t.Fatalf("the placement: %v", err)
	}

	err = hook.wait(t)
	if err != nil {
		t.Fatalf("the cancel: %v", err)
	}

	if hook.blocked.Load() {
		t.Fatal("the cancel waited on the placement — the product fee held a lock before its first balance row")
	}

	ocWantRefunded(t, ocEndOf(t, db, 412), "the cancel between the fees")
}

// THE PLACEMENT (DELIVERED TWICE) AND THE CANCEL AT ONCE, × 20 rounds — a sleep of round%10 ms on one side, alternating,
// so both arrival orders are hit; the rounds taking each are counted (the cancel kept before the first fee was posted,
// or after) and both must occur. Every round: no call fails, no deadlock, every fee reversed once.
func TestRace_OrderFeesCancelFirst_ThePlacementAndTheCancelAtOnce(t *testing.T) {
	h := san_race.New(t, orderCancelTables...)
	db := h.DB()
	svc := liability_v1.NewService(db, nil, nil, nil)

	cancelFirst, placementFirst := 0, 0

	for round := range 20 {
		orderID := uint64(9000 + round)
		pause := time.Duration(round%10) * time.Millisecond

		res := h.Race(t, 3, func(i int) error {
			if i == 0 {
				if round%2 == 0 {
					time.Sleep(pause)
				}

				return svc.ReverseOrder(context.Background(), selling, orderID, canceller, false)
			}

			if round%2 == 1 {
				time.Sleep(pause)
			}

			return svc.ChargeOrder(context.Background(), placedBy(orderID))
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() > 0 {
			t.Fatalf("round %d: %d calls failed — deadlocks %d", round, res.Failed(), res.Count(san_race.Deadlock))
		}

		end := ocEndOf(t, db, orderID)
		if end.Fees != 2 || end.Reversals != 2 {
			t.Fatalf("round %d: %+v — want both fees charged once and reversed once", round, end)
		}

		var keptFirst bool

		err := db.Raw(`SELECT c.created_at < (SELECT MIN(l.created_at) FROM liability_logs l
WHERE l.source_id = c.order_id AND NOT l.reversal AND l.source_type IN ('order_fee', 'product_fee'))
FROM liability_order_cancels c WHERE c.order_id = ?`, orderID).Scan(&keptFirst).Error
		if err != nil {
			t.Fatalf("round %d: which came first: %v", round, err)
		}

		if keptFirst {
			cancelFirst++
		} else {
			placementFirst++
		}
	}

	// Every order of the rounds is refunded: both balances back at 0 across all twenty.
	ocWantRefunded(t, ocEnd{Fees: 2, Reversals: 2, Warehouse: ocBalance(t, db, warehouse),
		Owner: ocBalance(t, db, productOwner)}, "after 20 rounds")

	t.Logf("the cancel kept before the first fee in %d rounds, after it in %d", cancelFirst, placementFirst)

	if cancelFirst == 0 || placementFirst == 0 {
		t.Fatalf("only one arrival order ran (%d cancel first, %d placement first) — the race proves nothing about the "+
			"other", cancelFirst, placementFirst)
	}
}
