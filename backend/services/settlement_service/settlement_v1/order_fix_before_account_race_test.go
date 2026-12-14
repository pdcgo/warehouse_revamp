//go:build raceaudit

// Concurrency audit for a fix that comes before the account (the audit-sql skill) —
// an-orders-shop-is-fixed-and-counted-on-the-day, backlog #222.
//
// A fix of the order's shop (A → B) and the order's placement (naming A) reach settlement at the same moment, with no
// account yet. There is no committed account row for the two to lock, so the fix finding no account and the placement
// whose insert created it take the order's opening lock (lockAccountOpening). Either the fix's claim commits first and
// the placement opens the account under B, or the placement opens it under A first and the fix then moves it to B —
// the same figures per shop and type, the same balance, never the account left on A, no deadlock.
//
//	go test -tags raceaudit -count=1 -run 'TestRace_FixBeforeAccount|TestInterleave_FixBeforeAccount' -v ./backend/services/settlement_service/settlement_v1/
package settlement_v1_test

import (
	"context"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// fbaPlacement is the order's placement event for `orderID`, naming `shop`.
func fbaPlacement(svc *settlement_v1.Service, orderID uint64) error {
	event := placedEvent(sale)
	event.GetOrderPlaced().OrderId = orderID

	return svc.OrderSaleHandler()(context.Background(), event)
}

// fbaFix is the fix A → B of `orderID`, as selling publishes it.
func fbaFix(svc *settlement_v1.Service, orderID, changeID uint64) error {
	_, err := svc.MoveOrderShop(context.Background(), settlement_v1.ShopMoveInput{
		TeamID: team, OrderID: orderID, FromShopID: shop, ToShopID: newShop, ChangeID: changeID, OccurredOn: "2026-11-18",
	})

	return err
}

// fbaEnd is how the order ended: the account, its figures per shop and type (0s dropped), and the moving rows posted.
type fbaEnd struct {
	shopID  uint64
	balance float64
	sums    map[uint64]map[string]float64
	placed  int
	moving  int
}

func fbaEndOf(t *testing.T, db *gorm.DB, orderID uint64) fbaEnd {
	t.Helper()

	var state struct {
		ShopID      uint64
		LastBalance float64
	}

	err := db.Raw(`SELECT shop_id, last_balance FROM order_settlements WHERE order_id = ?`, orderID).Scan(&state).Error
	if err != nil {
		t.Fatalf("order %d: the account: %v", orderID, err)
	}

	var rows []struct {
		ShopID         uint64
		SettlementType string
		Total          float64
		Placed         int
		Moving         int
	}

	err = db.Raw(`
SELECT shop_id, settlement_type, SUM(change) AS total,
       COUNT(*) FILTER (WHERE unique_id LIKE 'order-placed:%') AS placed,
       COUNT(*) FILTER (WHERE unique_id LIKE 'order-shop-moved:%') AS moving
FROM settlement_logs WHERE order_id = ? GROUP BY shop_id, settlement_type`, orderID).Scan(&rows).Error
	if err != nil {
		t.Fatalf("order %d: the sums: %v", orderID, err)
	}

	end := fbaEnd{shopID: state.ShopID, balance: state.LastBalance, sums: map[uint64]map[string]float64{}}

	for _, row := range rows {
		end.placed += row.Placed
		end.moving += row.Moving

		if san_money.IsZero(row.Total) {
			continue
		}

		if end.sums[row.ShopID] == nil {
			end.sums[row.ShopID] = map[string]float64{}
		}

		end.sums[row.ShopID][row.SettlementType] = row.Total
	}

	return end
}

// fbaWant fails unless the order ended as the fix and the placement end in either order: the account on B with the
// sale open, the one placement row, every figure under B and the balance its sum.
func fbaWant(t *testing.T, end fbaEnd, what string) {
	t.Helper()

	if end.shopID != newShop || end.placed != 1 || len(end.sums) != 1 || len(end.sums[newShop]) != 1 ||
		!san_money.Equal(end.sums[newShop]["initial_total"], -sale) || !san_money.Equal(end.balance, -sale) {
		t.Fatalf("%s: the order ends %+v — want the account on %d holding the sale (%v), one placement row", what, end,
			newShop, -sale)
	}
}

// THE FIX AND THE PLACEMENT AT ONCE, × 20 rounds — the placement delivered twice beside the fix (Pub/Sub delivers at
// least once). A sleep of round%10 ms on one side, alternating, so both arrival orders are hit; the rounds taking each
// are counted (opened under B: no moving rows; opened under A and moved: moving rows) and both must occur. Every round:
// no call fails, no deadlock, the order ends the same.
func TestRace_FixBeforeAccount_TheFixAndThePlacementAtOnce(t *testing.T) {
	h := san_race.New(t, shopMoveTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	openedUnderFix, movedAfter := 0, 0

	for round := range 20 {
		orderID := order + uint64(round)*10
		pause := time.Duration(round%10) * time.Millisecond

		res := h.Race(t, 3, func(i int) error {
			if i == 0 {
				if round%2 == 0 {
					time.Sleep(pause)
				}

				return fbaFix(svc, orderID, uint64(round+1))
			}

			if round%2 == 1 {
				time.Sleep(pause)
			}

			return fbaPlacement(svc, orderID)
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() > 0 {
			t.Fatalf("round %d: %d calls failed — deadlocks %d", round, res.Failed(), res.Count(san_race.Deadlock))
		}

		end := fbaEndOf(t, db, orderID)
		fbaWant(t, end, "round "+strconv.Itoa(round))

		if end.moving == 0 {
			openedUnderFix++
		} else {
			movedAfter++
		}
	}

	t.Logf("the fix's claim first in %d rounds (opened under B), the placement first in %d (opened under A, moved)",
		openedUnderFix, movedAfter)

	if openedUnderFix == 0 || movedAfter == 0 {
		t.Fatalf("only one arrival order ran (%d fix first, %d placement first) — the race proves nothing about the other",
			openedUnderFix, movedAfter)
	}
}

// fbaHook runs `competitor` once, in its own transaction, at the moment `at` matches a statement of the call under
// test — and waits for it up to a second. It reports whether the competitor was still BLOCKED when the call went on
// (the lock the call holds, proven held) and hands back the competitor's end.
type fbaHook struct {
	armed   atomic.Bool
	blocked atomic.Bool
	done    chan error
}

func fbaRegister(
	t *testing.T,
	db *gorm.DB,
	name string,
	register func(name string, fn func(*gorm.DB)) error,
	remove func(name string) error,
	at func(sql string) bool,
	competitor func() error,
) *fbaHook {
	t.Helper()

	hook := &fbaHook{done: make(chan error, 1)}
	hook.armed.Store(true)

	err := register(name, func(tx *gorm.DB) {
		if !at(tx.Statement.SQL.String()) || !hook.armed.CompareAndSwap(true, false) {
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

// wait is the competitor's end, once it finished.
func (h *fbaHook) wait(t *testing.T) error {
	t.Helper()

	select {
	case err := <-h.done:
		return err
	case <-time.After(15 * time.Second):
		t.Fatal("the competitor never finished")

		return nil
	}
}

// THE FIX LANDS WHILE THE PLACEMENT IS OPENING — the placement has created the account and read the fixes (none yet)
// when the fix arrives. The fix finds no committed account; it must WAIT on the order's opening lock (the placement
// holds it) and, once the placement committed, read the account again and move it to B. Without the lock it claims
// 0 → 0 at once and the placement commits the account under A for good; without the second read it waits and still
// claims 0 → 0.
func TestInterleave_FixBeforeAccount_TheFixLandsWhileThePlacementOpens(t *testing.T) {
	h := san_race.New(t, shopMoveTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	hook := fbaRegister(t, db, "s222:after-the-opening-read",
		func(name string, fn func(*gorm.DB)) error {
			return db.Callback().Query().After("gorm:query").Register(name, fn)
		},
		func(name string) error {
			return db.Callback().Query().Remove(name)
		},
		func(sql string) bool {
			return strings.Contains(sql, "order_settlement_shop_moves") && strings.Contains(sql, "order_to_shop_id")
		},
		func() error {
			return fbaFix(svc, order, 77)
		})

	err := fbaPlacement(svc, order)
	if err != nil {
		t.Fatalf("the placement: %v", err)
	}

	err = hook.wait(t)
	if err != nil {
		t.Fatalf("the fix: %v", err)
	}

	if !hook.blocked.Load() {
		t.Fatal("the fix finished while the placement was still opening the account — it took no lock the opening holds")
	}

	end := fbaEndOf(t, db, order)
	fbaWant(t, end, "the fix after the opening")

	if end.moving == 0 {
		t.Fatalf("no moving rows: the fix never moved the account the placement opened (%+v)", end)
	}
}

// THE PLACEMENT OPENS WHILE THE FIX IS BEING CLAIMED — the fix found no account and wrote its claim (not committed yet)
// when the placement arrives. The placement creates the account and must WAIT on the order's opening lock before it
// reads the fixes, so it sees the claim once the fix committed and opens the account under B. Without the lock it reads
// no fix, opens under A, and the fix — which saw no account — moves nothing.
func TestInterleave_FixBeforeAccount_ThePlacementOpensWhileTheFixIsClaimed(t *testing.T) {
	h := san_race.New(t, shopMoveTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	hook := fbaRegister(t, db, "s222:after-the-claim",
		func(name string, fn func(*gorm.DB)) error {
			return db.Callback().Raw().After("gorm:raw").Register(name, fn)
		},
		func(name string) error {
			return db.Callback().Raw().Remove(name)
		},
		func(sql string) bool {
			return strings.Contains(sql, "INSERT INTO order_settlement_shop_moves")
		},
		func() error {
			return fbaPlacement(svc, order)
		})

	err := fbaFix(svc, order, 77)
	if err != nil {
		t.Fatalf("the fix: %v", err)
	}

	err = hook.wait(t)
	if err != nil {
		t.Fatalf("the placement: %v", err)
	}

	if !hook.blocked.Load() {
		t.Fatal("the placement finished while the fix's claim was uncommitted — it read the fixes under no lock")
	}

	end := fbaEndOf(t, db, order)
	fbaWant(t, end, "the placement after the claim")

	if end.moving != 0 {
		t.Fatalf("%d moving rows: the account should have opened under the fix's shop, not moved (%+v)", end.moving, end)
	}
}
