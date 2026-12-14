//go:build raceaudit

// Concurrency audit for the late order event on a moved account (the audit-sql skill) —
// an-orders-shop-is-fixed-and-counted-on-the-day, backlog #217.
//
// A fix's move and the order's cancel (emitted before the fix, so naming the OLD shop) reach settlement at the same
// moment. Both take the order account's row lock: the cancel either lands first (under the old shop, and the move then
// carries it) or after the move (under the account's new shop, the chain of recorded moves proving the account left
// the shop it names). Either way nothing is refused, nothing deadlocks, and the order ends with the same figures.
//
//	go test -tags raceaudit -count=1 -run 'TestRace_LateOrderEvent' -v ./backend/services/settlement_service/settlement_v1/
package settlement_v1_test

import (
	"context"
	"strconv"
	"testing"
	"time"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// THE MOVE AND THE LATE CANCEL AT ONCE, × 20 rounds — the cancel delivered twice beside the move (Pub/Sub delivers at
// least once). A sleep of round%10 ms on one side, alternating, so both arrival orders are hit; the rounds taking each
// are counted and both must occur. Every round: no call fails (no errWrongShop, no deadlock), one cancel row, the
// account on the new shop with its sale closed and a balance equal to the log's sum, the old shop at 0 on every type
// and the new one holding the sale and its cancel.
func TestRace_LateOrderEvent_TheMoveAndTheCancelAtOnce(t *testing.T) {
	h := san_race.New(t, shopMoveTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	ctx := context.Background()

	cancelFirst, moveFirst := 0, 0

	for round := range 20 {
		orderID := order + uint64(round)*10

		_, err := svc.PostEntry(ctx, settlement_v1.PostInput{
			TeamID: team, ShopID: shop, OrderID: orderID, UniqueID: "order-placed:" + strconv.FormatUint(orderID, 10),
			SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
			SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER, Change: -sale, OccurredOn: "2026-08-29",
		})
		if err != nil {
			t.Fatalf("round %d: open: %v", round, err)
		}

		pause := time.Duration(round%10) * time.Millisecond

		res := h.Race(t, 3, func(i int) error {
			if i == 0 {
				if round%2 == 0 {
					time.Sleep(pause)
				}

				_, err := svc.MoveOrderShop(ctx, settlement_v1.ShopMoveInput{
					TeamID: team, OrderID: orderID, ToShopID: newShop, ChangeID: uint64(round + 1), OccurredOn: "2026-11-18",
				})

				return err
			}

			if round%2 == 1 {
				time.Sleep(pause)
			}

			event := cancelNaming(shop)
			event.GetOrderCancelled().OrderId = orderID

			return svc.OrderSaleHandler()(ctx, event)
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() > 0 {
			t.Fatalf("round %d: %d calls failed — deadlocks %d", round, res.Failed(), res.Count(san_race.Deadlock))
		}

		var cancels []struct {
			ShopID uint64
		}

		err = db.Raw(`SELECT shop_id FROM settlement_logs WHERE order_id = ? AND unique_id LIKE 'order-cancelled:%'`, orderID).
			Scan(&cancels).Error
		if err != nil || len(cancels) != 1 {
			t.Fatalf("round %d: %d cancel rows (err %v), want exactly 1", round, len(cancels), err)
		}

		switch cancels[0].ShopID {
		case shop:
			cancelFirst++
		case newShop:
			moveFirst++
		default:
			t.Fatalf("round %d: the cancel landed under shop %d", round, cancels[0].ShopID)
		}

		var state struct {
			ShopID       uint64
			LastBalance  float64
			InitialTotal float64
		}

		err = db.Raw(`SELECT shop_id, last_balance, initial_total FROM order_settlements WHERE order_id = ?`, orderID).
			Scan(&state).Error
		if err != nil || state.ShopID != newShop || !san_money.IsZero(state.InitialTotal) {
			t.Fatalf("round %d: the account = %+v (err %v), want shop %d with the sale closed", round, state, err, newShop)
		}

		var sums []struct {
			ShopID         uint64
			SettlementType string
			Total          float64
		}

		err = db.Raw(`SELECT shop_id, settlement_type, SUM(change) AS total FROM settlement_logs WHERE order_id = ?
GROUP BY shop_id, settlement_type`, orderID).Scan(&sums).Error
		if err != nil {
			t.Fatalf("round %d: sums: %v", round, err)
		}

		total := 0.0

		for _, sum := range sums {
			total += sum.Total

			switch {
			case sum.ShopID == shop && !san_money.IsZero(sum.Total):
				t.Fatalf("round %d: the old shop keeps %v of %s", round, sum.Total, sum.SettlementType)
			case sum.ShopID == newShop && sum.SettlementType == "initial_total" && !san_money.Equal(sum.Total, -sale):
				t.Fatalf("round %d: the new shop holds %v of the sale", round, sum.Total)
			case sum.ShopID == newShop && sum.SettlementType == "initial_total_cancel" && !san_money.Equal(sum.Total, sale):
				t.Fatalf("round %d: the new shop holds %v of the cancel", round, sum.Total)
			}
		}

		if !san_money.IsZero(total) || !san_money.Equal(total, state.LastBalance) {
			t.Fatalf("round %d: the log sums to %v, the account's balance %v — want both 0", round, total, state.LastBalance)
		}
	}

	t.Logf("the cancel landed first in %d rounds (then moved), after the move in %d (late, on the new shop)",
		cancelFirst, moveFirst)

	if cancelFirst == 0 || moveFirst == 0 {
		t.Fatalf("only one arrival order ran (%d cancel first, %d move first) — the race proves nothing about the other",
			cancelFirst, moveFirst)
	}
}
