//go:build raceaudit

// Concurrency audit for the order's create deductions (the audit-sql skill) —
// the-create-deductions-are-sourced-order-create-deduction. Each line is its own post under the order account's row
// lock, keyed by the order and the line's place; the cancel lists the order's live deductions and reverses each under
// the same lock. What could go wrong: two deliveries of one placement (Pub/Sub delivers at least once, and may deliver
// twice AT ONCE) posting a line twice; two deliveries of one cancel reversing a line twice; the deductions racing the
// shop's payouts and fees and the shop balance losing a step or counting an estimate row. All three are proved here.
//
//	go test -tags raceaudit -count=3 -race -run 'TestRace_OrderDeduction' -v ./backend/services/settlement_service/settlement_v1/
package settlement_v1_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

var deductionRaceTables = []string{
	"settlement_logs",
	"order_settlements",
	"shop_settlements",
	"order_settlement_shop_moves",
}

func racePlaced(orderID uint64) *eventsv1.Event {
	event := placedWithBreakdown()
	event.EventId = fmt.Sprintf("order-placed:%d", orderID)
	event.GetOrderPlaced().OrderId = orderID

	return event
}

func raceCancelled(orderID uint64) *eventsv1.Event {
	return &eventsv1.Event{
		EventId:    fmt.Sprintf("order-cancelled:%d", orderID),
		OccurredAt: timestamppb.New(placedAt.Add(time.Hour)),
		Message: &eventsv1.Event_OrderCancelled{OrderCancelled: &eventsv1.OrderCancelled{
			TeamId: team, ShopId: shop, OrderId: orderID, ActorId: 43,
		}},
	}
}

// raceRows is an order's rows by kind: the Estimasi, its cancel, the deductions and their opposites.
func raceRows(t *testing.T, db *gorm.DB, orderID uint64) (opened, cancels, deductions, opposites int) {
	t.Helper()

	var rows []settlement_service_models.SettlementLog

	err := db.Where("order_id = ?", orderID).Find(&rows).Error
	if err != nil {
		t.Fatalf("read order %d: %v", orderID, err)
	}

	for _, row := range rows {
		switch {
		case row.SettlementType == "initial_total":
			opened++
		case row.SettlementType == "initial_total_cancel":
			cancels++
		case row.SettlementType == "deduction" && row.ReversesID == nil:
			deductions++
		case row.SettlementType == "deduction":
			opposites++
		}
	}

	return opened, cancels, deductions, opposites
}

// runningSumsHold asserts every row of the shop, in id order, carries the running sums: its order's balance the order's
// Σ change so far, its shop balance the shop's Σ change so far LEAVING OUT the estimate — and the accounts end on both.
func runningSumsHold(t *testing.T, db *gorm.DB, round int) {
	t.Helper()

	var rows []settlement_service_models.SettlementLog

	err := db.Where("shop_id = ?", shop).Order("id").Find(&rows).Error
	if err != nil {
		t.Fatalf("round %d: read the shop's rows: %v", round, err)
	}

	orders := map[uint64]float64{}
	deductions := map[uint64]float64{}
	shopRunning := 0.0

	for _, row := range rows {
		if row.SettlementType != "initial_total" && row.SettlementType != "initial_total_cancel" &&
			row.SettlementType != "deduction" {
			shopRunning += row.Change
		}

		if !san_money.Equal(row.ShopBalance, shopRunning) {
			t.Fatalf("round %d: row %d (%s %v) shop balance %v, want the running %v",
				round, row.ID, row.SettlementType, row.Change, row.ShopBalance, shopRunning)
		}

		if row.OrderID == nil {
			continue
		}

		orders[*row.OrderID] += row.Change
		if row.SettlementType == "deduction" {
			deductions[*row.OrderID] += row.Change
		}

		if row.OrderBalance == nil || !san_money.Equal(*row.OrderBalance, orders[*row.OrderID]) {
			t.Fatalf("round %d: row %d order balance %v, want the running %v", round, row.ID, row.OrderBalance,
				orders[*row.OrderID])
		}
	}

	var state settlement_service_models.ShopSettlement

	err = db.Where("shop_id = ?", shop).Take(&state).Error
	if err != nil {
		t.Fatalf("round %d: read the shop's account: %v", round, err)
	}

	if !san_money.Equal(state.LastBalance, shopRunning) {
		t.Fatalf("round %d: the shop's account %v, want the log's %v", round, state.LastBalance, shopRunning)
	}

	for orderID, balance := range orders {
		var account settlement_service_models.OrderSettlement

		err = db.Where("order_id = ?", orderID).Take(&account).Error
		if err != nil {
			t.Fatalf("round %d: read order %d's account: %v", round, orderID, err)
		}

		if !san_money.Equal(account.LastBalance, balance) {
			t.Fatalf("round %d: order %d's account %v, want the log's %v", round, orderID, account.LastBalance, balance)
		}

		// The deductions' sum (00016) is the log's too — the inverse of its `deduction` rows — so what reached us,
		// `last_balance + initial_total + deduction_total`, never counts one a race posted or reversed.
		if !san_money.Equal(account.DeductionTotal, -deductions[orderID]) {
			t.Fatalf("round %d: order %d's deduction_total %v, want the log's %v", round, orderID, account.DeductionTotal,
				-deductions[orderID])
		}
	}
}

// EIGHT DELIVERIES OF ONE PLACEMENT AT ONCE, then eight of its cancel, × 10 rounds: one Estimasi and each line once,
// one cancel and each opposite once; nothing failed (a lost race is answered with its own row, never a NACK loop).
func TestRace_OrderDeduction_RedeliveriesPostEachRowOnce(t *testing.T) {
	h := san_race.New(t, deductionRaceTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	handler := svc.OrderSaleHandler()

	for round := range 10 {
		orderID := order + uint64(round)*10

		res := h.Race(t, 8, func(int) error {
			return handler(context.Background(), racePlaced(orderID))
		})
		if res.Failed() > 0 {
			t.Fatalf("round %d: %d placements failed — deadlocks %d", round, res.Failed(), res.Count(san_race.Deadlock))
		}

		res = h.Race(t, 8, func(int) error {
			return handler(context.Background(), raceCancelled(orderID))
		})
		if res.Failed() > 0 {
			t.Fatalf("round %d: %d cancels failed — deadlocks %d", round, res.Failed(), res.Count(san_race.Deadlock))
		}

		opened, cancels, deductions, opposites := raceRows(t, db, orderID)
		if opened != 1 || cancels != 1 || deductions != len(dedWant) || opposites != len(dedWant) {
			t.Fatalf("round %d: %d Estimasi, %d cancels, %d deductions, %d opposites — want 1, 1, %d, %d",
				round, opened, cancels, deductions, opposites, len(dedWant), len(dedWant))
		}

		runningSumsHold(t, db, round)
	}
}

// THE DEDUCTIONS RACING THE SHOP'S MONEY, × 10 rounds: a placement with its lines, another order's payout and a shop
// fee, all at once on one shop — every shop balance is the running sum of the money rows alone, and every order's
// balance its own running sum.
func TestRace_OrderDeduction_AgainstTheShopsMoney(t *testing.T) {
	h := san_race.New(t, deductionRaceTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	handler := svc.OrderSaleHandler()
	ctx := context.Background()

	for round := range 10 {
		orderID := order + uint64(round)*10
		paidOrder := orderID + 1

		_, err := svc.PostEntry(ctx, settlement_v1.PostInput{
			TeamID: team, ShopID: shop, OrderID: paidOrder, UniqueID: fmt.Sprintf("open-%d", paidOrder),
			SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
			SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER, Change: -sale, OccurredOn: "2026-08-28",
		})
		if err != nil {
			t.Fatalf("round %d: open the paid order: %v", round, err)
		}

		res := h.Race(t, 4, func(i int) error {
			switch i {
			case 0, 1:
				return handler(ctx, racePlaced(orderID))
			case 2:
				_, err := svc.PostEntry(ctx, settlement_v1.PostInput{
					TeamID: team, ShopID: shop, OrderID: paidOrder, UniqueID: fmt.Sprintf("payout-%d", paidOrder),
					SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
					SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: arrived, OccurredOn: "2026-08-29",
				})

				return err
			default:
				_, err := svc.PostEntry(ctx, settlement_v1.PostInput{
					TeamID: team, ShopID: shop, OrderID: paidOrder, UniqueID: fmt.Sprintf("ads-%d", paidOrder),
					SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE,
					SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: adsFee, OccurredOn: "2026-08-29",
				})

				return err
			}
		})
		if res.Failed() > 0 {
			t.Fatalf("round %d: %d calls failed — deadlocks %d", round, res.Failed(), res.Count(san_race.Deadlock))
		}

		runningSumsHold(t, db, round)
	}
}
