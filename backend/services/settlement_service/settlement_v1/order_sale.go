package settlement_v1

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strconv"
	"time"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
)

// OrderSaleHandler opens and cancels an order's account FROM THE ORDER'S EVENTS
// (settlement-opens-the-sale-from-the-order-event). The order never calls settlement: it publishes, and
// this push handler posts `initial_total` from *Order Placed* and `initial_total_cancel` from *Order
// Cancelled* — and, for an order that carries the marketplace's breakdown, one `deduction` row per line beside the
// first and their opposites beside the second (the-create-deductions-are-sourced-order-create-deduction). A short
// settlement outage loses nothing — Pub/Sub delivers again.
//
// ⚠ A REDELIVERY IS NORMAL, NOT AN ERROR. Pub/Sub delivers at least once, and each post carries a key
// derived from the ORDER (the recipe is the caller's, #the-recipe-is-the-callers-problem), so a second
// delivery finds its own row and returns it unchanged. That is what makes ACKing it safe. Each row is its own post, so
// a delivery that fails halfway is NACKed and the next one writes only the rows still missing.
//
// Returning an error NACKs, which is right for a database that is briefly down and wrong for a
// permanently malformed payload — so the subscriptions need a dead-letter policy, and a dead-lettered
// placement is an account repaired by hand (a-missing-account-is-fixed-by-hand).
func (s *Service) OrderSaleHandler() event_source.PushHandler {
	return func(ctx context.Context, event *eventsv1.Event) error {
		switch variant := event.GetMessage().(type) {
		case *eventsv1.Event_OrderPlaced:
			return s.openSale(ctx, variant.OrderPlaced, event.GetOccurredAt().AsTime())
		case *eventsv1.Event_OrderCancelled:
			return s.cancelSale(ctx, variant.OrderCancelled, event.GetOccurredAt().AsTime())
		default:
			// A variant this handler does not consume. ACKed: redelivering a message nothing here will
			// ever handle is a loop, not a retry. The subscriptions filter on event_type, so this is rare.
			return nil
		}
	}
}

// openSale posts the order's `initial_total` — the sale with the sign flipped, because POSITIVE IS MONEY TOWARD US
// and at this moment the platform owes us the sale — then the marketplace's deductions, when the order carries them.
//
// THE SALE (Estimasi) is the platform total, what the buyer paid — or, for an order that carries the marketplace's
// breakdown (an-order-carries-its-marketplace-deductions), its `sub_total`, the order's Harga jual
// (harga-jual-is-the-subtotal-when-the-order-has-its-deductions). No breakdown: today's behaviour, exactly.
//
// ⚠ A SALE OF 0 OPENS NOTHING, as the order's own call used to skip it: 0 means "not recorded", and an account opened
// at 0 is one nothing can compute against. Placement now refuses an order without the total, on both doors
// (platform-total-is-required-at-finalize, selling 00022), and a breakdown without a positive `sub_total`
// (#495), so a new order cannot reach here with 0 — the skip stays as the guard for orders placed before that, which
// carry none and must not open an account at 0.
func (s *Service) openSale(ctx context.Context, placed *eventsv1.OrderPlaced, placedAt time.Time) error {
	income := placed.GetIncomeBreakdown()
	// A breakdown with no positive subtotal is read as none — the push refuses one (#495), so this is a guard only.
	if income != nil && !san_money.Positive(income.GetSubTotal()) {
		income = nil
	}

	sale := placed.GetPlatformTotal()
	if income != nil {
		sale = income.GetSubTotal()
	}

	// Read exact (the-backend-never-rounds-money): a sale that is not above 0 — or only float dust — opens nothing.
	if !san_money.Positive(sale) {
		return nil
	}

	day := placedAt.In(jakarta).Format(time.DateOnly)

	opened, err := s.PostEntry(ctx, PostInput{
		TeamID:  placed.GetTeamId(),
		ShopID:  placed.GetShopId(),
		OrderID: placed.GetOrderId(),
		// Derived from the order, so a redelivery collides instead of opening a second sale.
		UniqueID:       "order-placed:" + strconv.FormatUint(placed.GetOrderId(), 10),
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER,
		Change:         -sale,
		OccurredOn:     day,
		// The person who placed the order is answerable for its opening row (#actor-id-is-the-pic) — the
		// VARIANT's actor, read from the stored order, never the envelope's identity.
		ActorID:         placed.GetActorId(),
		CreatedByUserID: placed.GetActorId(),
		// ...and whether that placement was an override, as the event carries it — this push has no caller to read it
		// from (an-override-is-stamped-in-every-service).
		IsOverride: placed.GetActorIsOverride(),
	})
	if err != nil {
		return err
	}

	if income == nil {
		return nil
	}

	// ⚠ THE DEDUCTIONS FOLLOW ONLY AN ESTIMATE OPENED ON THE SUBTOTAL. A redelivered or replayed placement of an order
	// whose account opened before this build — on what the buyer paid — finds that row (an idempotent hit) and must
	// not add the deductions to it: Estimasi on the buyer's total less the marketplace's lines counts the gap between
	// the two twice. That order keeps today's account; nothing else differs.
	if !san_money.Equal(opened.Entry.Change, -sale) {
		return nil
	}

	return s.postCreateDeductions(ctx, placed, income, day)
}

// postCreateDeductions posts one `deduction` row per non-zero line of the order's breakdown, under source
// `order_create_deduction` (the-create-deductions-are-sourced-order-create-deduction) — the marketplace's own words on
// the row's note, on the placement's day, by the placement's actor.
//
// ⚠ THE SIGN IS FLIPPED, as the Estimasi's is: a deduction is part of the estimate, and the marketplace's −8.000 fee
// narrows what it owes us — the account's position rises by 8.000 toward what the payout will bring. Estimasi
// −100.000, Biaya Platform +8.000, Biaya Layanan +4.000: the position reads −88.000, the breakdown's `total`, and the
// payout of 88.000 leaves it at 0 — no gap but a real adjustment (an-order-carries-its-marketplace-deductions).
//
// ⚠ A ZERO LINE IS NOT POSTED (Shopee shows every line, most at 0). Its index still counts in the key, so the key of
// every line stays the line's place in the marketplace's list — the same on every delivery and replay.
func (s *Service) postCreateDeductions(
	ctx context.Context,
	placed *eventsv1.OrderPlaced,
	income *eventsv1.OrderPlacedIncome,
	day string,
) error {
	for i, line := range income.GetDeductions() {
		if san_money.IsZero(line.GetAmount()) {
			continue
		}

		_, err := s.PostEntry(ctx, PostInput{
			TeamID:         placed.GetTeamId(),
			ShopID:         placed.GetShopId(),
			OrderID:        placed.GetOrderId(),
			UniqueID:       createDeductionKey(placed.GetOrderId(), i),
			SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_DEDUCTION,
			SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER_CREATE_DEDUCTION,
			Change:         -line.GetAmount(),
			OccurredOn:     day,
			Note:           line.GetName(),
			ActorID:        placed.GetActorId(),
			IsOverride:     placed.GetActorIsOverride(),
		})
		if err != nil {
			return err
		}
	}

	return nil
}

// createDeductionKey is a deduction's key: the order and the line's place in the breakdown, which the order keeps as
// it was pushed (read once, at the draft push — an-order-carries-its-marketplace-deductions).
func createDeductionKey(orderID uint64, line int) string {
	return "order-create-deduction:" + strconv.FormatUint(orderID, 10) + ":" + strconv.Itoa(line)
}

// cancelSale posts the order's `initial_total_cancel`, then reverses each of its create deductions.
//
// ⚠ NOTHING TO CANCEL IS A NORMAL ANSWER. An order with no platform total never opened an account, and
// one whose opening was dead-lettered has nothing live — the order's own cancel has committed either way. The
// deductions are reversed all the same: a sale a person already took down by hand leaves them standing otherwise.
func (s *Service) cancelSale(ctx context.Context, cancelled *eventsv1.OrderCancelled, cancelledAt time.Time) error {
	day := cancelledAt.In(jakarta).Format(time.DateOnly)

	_, err := s.CancelSale(ctx, CancelInput{
		TeamID:     cancelled.GetTeamId(),
		ShopID:     cancelled.GetShopId(),
		OrderID:    cancelled.GetOrderId(),
		UniqueID:   saleCancelKey(cancelled.GetOrderId(), day),
		OccurredOn: day,
		ActorID:    cancelled.GetActorId(),
		// The CANCEL's flag, beside the cancel's actor — never the placement's.
		IsOverride: cancelled.GetActorIsOverride(),
	})
	if err != nil && !errors.Is(err, ErrNothingToCancel) {
		return err
	}

	return s.reverseCreateDeductions(ctx, cancelled, day)
}

// reverseCreateDeductions posts the opposite of every create deduction of the order not yet reversed — same type, same
// source, `reverses_id` naming it (a-cancel-is-an-opposite-row, the-create-deductions-are-sourced-order-create-deduction)
// — on the cancel's day, by the cancel's actor.
//
// The order's own rows are read whole and sorted in Go: a reversal of a deduction is itself a deduction of the same
// source (postEntry holds the two together), so the one read by the order — its index — finds both. Each reversal's
// key is the cancel's recipe (#the-cancel-key-is-order-plus-act-date) plus the line it undoes, so a redelivered cancel
// finds its rows — and a reversal a person or an earlier delivery already posted is left alone (a row is reversed once).
func (s *Service) reverseCreateDeductions(ctx context.Context, cancelled *eventsv1.OrderCancelled, day string) error {
	var rows []settlement_service_models.SettlementLog

	err := s.db.
		WithContext(ctx).
		Where("order_id = ? AND settlement_type = ? AND source_type = ?",
			cancelled.GetOrderId(), typeDeduction, sourceOrderCreateDeduction).
		Order("id").
		Find(&rows).
		Error
	if err != nil {
		return dbError(err)
	}

	reversed := make(map[uint64]bool, len(rows))
	for _, row := range rows {
		if row.ReversesID != nil {
			reversed[*row.ReversesID] = true
		}
	}

	for _, row := range rows {
		if row.ReversesID != nil || reversed[row.ID] {
			continue
		}

		_, err = s.PostEntry(ctx, PostInput{
			TeamID:         cancelled.GetTeamId(),
			ShopID:         cancelled.GetShopId(),
			OrderID:        cancelled.GetOrderId(),
			UniqueID:       deductionCancelKey(cancelled.GetOrderId(), day, row.UniqueID),
			SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_DEDUCTION,
			SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER_CREATE_DEDUCTION,
			Change:         -row.Change,
			OccurredOn:     day,
			ReversesID:     row.ID,
			Note:           row.Note,
			ActorID:        cancelled.GetActorId(),
			IsOverride:     cancelled.GetActorIsOverride(),
		})
		if err != nil {
			return err
		}
	}

	return nil
}

// saleCancelKey is `hash(order_id + act_date + "cancel")` (#the-cancel-key-is-order-plus-act-date).
//
// ⚠ THE DATE IS THE ACT's — the event's `occurred_at` — never the clock at delivery. A key from `now()`
// is safe only until a redelivery crosses midnight; then it is a new key, and the account is credited
// twice.
func saleCancelKey(orderID uint64, actDate string) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%d|%s|cancel", orderID, actDate)))

	return "order-cancelled:" + hex.EncodeToString(sum[:])
}

// deductionCancelKey is the cancel's recipe for one create deduction: `hash(order_id + act_date + "cancel" + the
// deduction's own key)` — the act's date, never the delivery's, as saleCancelKey.
func deductionCancelKey(orderID uint64, actDate string, deductionKey string) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%d|%s|cancel|%s", orderID, actDate, deductionKey)))

	return "order-cancelled-deduction:" + hex.EncodeToString(sum[:])
}
