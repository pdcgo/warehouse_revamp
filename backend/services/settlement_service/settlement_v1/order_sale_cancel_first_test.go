package settlement_v1_test

import (
	"context"
	"testing"
	"time"

	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// ordering-is-each-services-job (docs/technical/event_architecture/context_decision.md), backlog #549 — the order's
// placement and its cancel ride two topics with no ordering key, so the cancel can arrive FIRST. Settlement keeps every
// cancel (order_settlement_cancels) before it reads the live sale, and a placement that arrives after it opens its sale
// and closes it at once: the same rows, days, actors and keys as when the two arrive in order.

// cfCancelledAt is the cancel's act, two hours after the placement — the same Jakarta day, 2026-08-29.
var cfCancelledAt = placedAt.Add(2 * time.Hour)

// cfFor is `event` re-addressed to `orderID` (both variants carry the order on their own message).
func cfFor(event *eventsv1.Event, orderID uint64) *eventsv1.Event {
	switch variant := event.GetMessage().(type) {
	case *eventsv1.Event_OrderPlaced:
		variant.OrderPlaced.OrderId = orderID
	case *eventsv1.Event_OrderCancelled:
		variant.OrderCancelled.OrderId = orderID
	}

	return event
}

// cfRow is what a reader sees of one ledger row — everything but its id, its key and its timestamps.
type cfRow struct {
	Type         string
	Source       string
	Change       float64
	OrderBalance float64
	ShopBalance  float64
	Day          string
	ActorID      uint64
	IsOverride   bool
	Note         string
	Reverses     bool
}

// cfRowsOf is the order's rows in the order they were posted.
func cfRowsOf(t *testing.T, db *gorm.DB, orderID uint64) []cfRow {
	t.Helper()

	var rows []settlement_service_models.SettlementLog

	err := db.Where("order_id = ?", orderID).Order("id").Find(&rows).Error
	if err != nil {
		t.Fatalf("order %d: read the rows: %v", orderID, err)
	}

	out := make([]cfRow, 0, len(rows))
	for _, row := range rows {
		balance := 0.0
		if row.OrderBalance != nil {
			balance = *row.OrderBalance
		}

		out = append(out, cfRow{
			Type:         row.SettlementType,
			Source:       row.SourceType,
			Change:       row.Change,
			OrderBalance: balance,
			ShopBalance:  row.ShopBalance,
			Day:          row.OccurredOn.Format(time.DateOnly),
			ActorID:      row.ActorID,
			IsOverride:   row.IsOverride,
			Note:         row.Note,
			Reverses:     row.ReversesID != nil,
		})
	}

	return out
}

func cfAccountOf(t *testing.T, db *gorm.DB, orderID uint64) settlement_service_models.OrderSettlement {
	t.Helper()

	var state settlement_service_models.OrderSettlement

	err := db.Where("order_id = ?", orderID).Take(&state).Error
	if err != nil {
		t.Fatalf("order %d: read the account: %v", orderID, err)
	}

	return state
}

func cfLogCount(t *testing.T, db *gorm.DB, orderID uint64) int64 {
	t.Helper()

	var n int64

	err := db.Model(&settlement_service_models.SettlementLog{}).Where("order_id = ?", orderID).Count(&n).Error
	if err != nil {
		t.Fatalf("order %d: count rows: %v", orderID, err)
	}

	return n
}

// cfWantClosed fails unless the order's account is closed: no live sale, no live deduction, the position back at 0.
func cfWantClosed(t *testing.T, db *gorm.DB, orderID uint64, what string) {
	t.Helper()

	state := cfAccountOf(t, db, orderID)
	if !san_money.IsZero(state.InitialTotal) || !san_money.IsZero(state.DeductionTotal) ||
		!san_money.IsZero(state.LastBalance) {
		t.Fatalf("%s: the account %+v, want the sale, its deductions and the position closed at 0", what, state)
	}
}

// A CANCEL FIRST IS KEPT, AND THE LATE PLACEMENT OPENS ITS SALE CLOSED — the sale on the placement's day by the person
// who placed it, its cancel on the cancel's day by the person who cancelled, the live sale 0. Redelivering the cancel
// afterwards writes nothing: the row the placement posted carries the cancel's own key.
func TestOrderSaleCancelFirst_TheLatePlacementOpensTheSaleClosed(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, cancelledEvent(cfCancelledAt))

	if n := cfLogCount(t, db, order); n != 0 {
		t.Fatalf("the cancel alone wrote %d rows, want none — there is no sale yet", n)
	}

	deliver(t, svc, placedEvent(sale))

	sales := orderRows(t, db, "initial_total")
	if len(sales) != 1 || !san_money.Equal(sales[0].Change, -sale) || sales[0].ActorID != 42 ||
		sales[0].UniqueID != "order-placed:5001" || sales[0].OccurredOn.Format(time.DateOnly) != "2026-08-29" {
		t.Fatalf("sale rows %+v, want the one opening row by 42", sales)
	}

	cancels := orderRows(t, db, "initial_total_cancel")
	if len(cancels) != 1 || !san_money.Equal(cancels[0].Change, sale) || cancels[0].ActorID != 43 ||
		cancels[0].OccurredOn.Format(time.DateOnly) != "2026-08-29" {
		t.Fatalf("cancel rows %+v, want one of %v by 43 on the cancel's day", cancels, sale)
	}

	cfWantClosed(t, db, order, "cancel, then placed")

	rows := cfLogCount(t, db, order)

	deliver(t, svc, cancelledEvent(cfCancelledAt))
	deliver(t, svc, placedEvent(sale))

	if n := cfLogCount(t, db, order); n != rows {
		t.Fatalf("redelivering both wrote %d rows — the late placement's cancel row is not under the cancel's key", n-rows)
	}
}

// WHICHEVER ARRIVES FIRST, THE SAME LEDGER — an order with the marketplace's breakdown, placed then cancelled (5001),
// beside the same order cancelled first (5002): every row alike in type, source, change, running balances, day, actor,
// override flag and note, in the same posting order, and both accounts closed.
func TestOrderSaleCancelFirst_EitherArrivalOrderEndsTheSame(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	inOrder, cancelFirst := order, order+1

	deliver(t, svc, cfFor(placedWithBreakdown(), inOrder))
	deliver(t, svc, cfFor(cancelledEvent(cfCancelledAt), inOrder))

	deliver(t, svc, cfFor(cancelledEvent(cfCancelledAt), cancelFirst))
	deliver(t, svc, cfFor(placedWithBreakdown(), cancelFirst))

	want := cfRowsOf(t, db, inOrder)
	got := cfRowsOf(t, db, cancelFirst)

	if len(want) != 1+len(dedWant)+1+len(dedWant) {
		t.Fatalf("in order: %d rows, want the sale, %d deductions, the cancel and %d opposites — %+v",
			len(want), len(dedWant), len(dedWant), want)
	}

	if len(got) != len(want) {
		t.Fatalf("cancel first: %d rows, want the %d of the in-order delivery\n got  %+v\n want %+v", len(got),
			len(want), got, want)
	}

	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("row %d: cancel first %+v, in order %+v", i, got[i], want[i])
		}
	}

	cfWantClosed(t, db, inOrder, "in order")
	cfWantClosed(t, db, cancelFirst, "cancel first")
}

// EVERY REDELIVERY IS SAFE, in any order — the cancel twice before the placement, the placement twice after, the cancel
// once more: one sale, one cancel, each deduction once and its opposite once, the account closed.
func TestOrderSaleCancelFirst_EveryRedeliveryIsSafe(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, cancelledEvent(cfCancelledAt))
	deliver(t, svc, cancelledEvent(cfCancelledAt))
	deliver(t, svc, placedWithBreakdown())
	deliver(t, svc, placedWithBreakdown())
	deliver(t, svc, cancelledEvent(cfCancelledAt))
	deliver(t, svc, placedWithBreakdown())

	if n := len(orderRows(t, db, "initial_total")); n != 1 {
		t.Fatalf("%d sale rows, want 1", n)
	}

	if n := len(orderRows(t, db, "initial_total_cancel")); n != 1 {
		t.Fatalf("%d cancel rows, want 1", n)
	}

	originals := deductionRows(t, db, false)
	opposites := deductionRows(t, db, true)

	if len(originals) != len(dedWant) || len(opposites) != len(dedWant) {
		t.Fatalf("%d deductions and %d opposites, want %d of each", len(originals), len(opposites), len(dedWant))
	}

	for _, opposite := range opposites {
		if opposite.ActorID != 43 || opposite.OccurredOn.Format(time.DateOnly) != "2026-08-29" {
			t.Fatalf("opposite %+v, want it by the canceller 43 on the cancel's day", opposite)
		}
	}

	cfWantClosed(t, db, order, "after every redelivery")
}

// THE CANCEL LANDS INSIDE THE PLACEMENT — after its sale, before its deductions (each is its own post). The cancel
// closes the sale and finds no deduction yet; the placement then posts them and, reading the kept cancel, reverses each.
// Without that read the deductions stay live on a cancelled order. (The same path as a placement NACKed after its sale
// and redelivered after the cancel.)
func TestOrderSaleCancelFirst_ADeductionPostedAfterTheCancelIsReversed(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	// The placement's first post, exactly as openSale makes it.
	_, err := svc.PostEntry(context.Background(), settlement_v1.PostInput{
		TeamID: team, ShopID: shop, OrderID: order, UniqueID: "order-placed:5001",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER,
		Change:         -dedSubTotal, OccurredOn: "2026-08-29", ActorID: 42, CreatedByUserID: 42,
	})
	if err != nil {
		t.Fatalf("the placement's sale: %v", err)
	}

	deliver(t, svc, cancelledEvent(cfCancelledAt))

	if n := len(deductionRows(t, db, false)); n != 0 {
		t.Fatalf("%d deductions before the placement's own posts, want 0", n)
	}

	deliver(t, svc, placedWithBreakdown())

	originals := deductionRows(t, db, false)
	opposites := deductionRows(t, db, true)

	if len(originals) != len(dedWant) || len(opposites) != len(dedWant) {
		t.Fatalf("%d deductions and %d opposites, want every deduction posted after the cancel reversed (%d)",
			len(originals), len(opposites), len(dedWant))
	}

	if n := len(orderRows(t, db, "initial_total_cancel")); n != 1 {
		t.Fatalf("%d cancel rows, want 1", n)
	}

	cfWantClosed(t, db, order, "a deduction after the cancel")
}

// THE CANCEL IS KEPT ONCE — the first delivery's day and actor; a second cancel event on another day (a replay
// re-emitting it) keeps nothing new, so the late placement closes the sale under the first cancel's key and day.
func TestOrderSaleCancelFirst_TheFirstCancelIsTheOneKept(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, cancelledEvent(cfCancelledAt))
	deliver(t, svc, cancelledEvent(cfCancelledAt.Add(48*time.Hour)))

	var kept []settlement_service_models.OrderSettlementCancel

	err := db.Where("order_id = ?", order).Find(&kept).Error
	if err != nil {
		t.Fatalf("read the kept cancel: %v", err)
	}

	if len(kept) != 1 || kept[0].TeamID != team || kept[0].ShopID != shop || kept[0].ActorID != 43 ||
		kept[0].OccurredOn.Format(time.DateOnly) != "2026-08-29" {
		t.Fatalf("kept %+v, want the first cancel only — team %d, shop %d, by 43 on 2026-08-29", kept, team, shop)
	}

	deliver(t, svc, placedEvent(sale))

	cancels := orderRows(t, db, "initial_total_cancel")
	if len(cancels) != 1 || cancels[0].OccurredOn.Format(time.DateOnly) != "2026-08-29" {
		t.Fatalf("cancel rows %+v, want one on the first cancel's day", cancels)
	}

	cfWantClosed(t, db, order, "two cancels, then placed")
}

// A CANCEL NAMING ANOTHER TEAM is not this order's cancel: the placement of the order's own team opens its sale as
// ever, and nothing is refused (refused, it would be redelivered until it dead-lettered).
func TestOrderSaleCancelFirst_ACancelOfAnotherTeamIsNotApplied(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	foreign := cancelledEvent(cfCancelledAt)
	foreign.GetOrderCancelled().TeamId = team + 100

	deliver(t, svc, foreign)
	deliver(t, svc, placedEvent(sale))

	if n := len(orderRows(t, db, "initial_total_cancel")); n != 0 {
		t.Fatalf("%d cancel rows, want none — the kept cancel is another team's", n)
	}

	if state := cfAccountOf(t, db, order); !san_money.Equal(state.InitialTotal, sale) {
		t.Fatalf("the live sale %v, want %v open", state.InitialTotal, sale)
	}
}

// IN ORDER, NOTHING CHANGES: the placement, then the cancel, then the placement redelivered (it now reads the kept
// cancel) — no row beyond the sale and its cancel.
func TestOrderSaleCancelFirst_InOrderARedeliveredPlacementWritesNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, placedEvent(sale))
	deliver(t, svc, cancelledEvent(cfCancelledAt))

	rows := cfLogCount(t, db, order)
	if rows != 2 {
		t.Fatalf("%d rows after the placement and its cancel, want 2", rows)
	}

	deliver(t, svc, placedEvent(sale))

	if n := cfLogCount(t, db, order); n != rows {
		t.Fatalf("the redelivered placement wrote %d rows", n-rows)
	}

	cfWantClosed(t, db, order, "in order")
}
