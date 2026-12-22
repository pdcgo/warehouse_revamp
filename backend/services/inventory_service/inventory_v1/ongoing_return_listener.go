package inventory_v1

import (
	"context"
	"fmt"
	"log/slog"

	"google.golang.org/protobuf/types/known/timestamppb"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
)

// RETURNS ON THE WAY (docs/business/analytic/rpc_provide_decision.md — analytic-gains-an-assets-category): an order's
// returned parcel counts as Ongoing Stock from the order's `return` mark until the return warehouse accepts it, or the
// parcel is marked lost. Inventory does not own orders and reads no selling table
// (a-composite-metric-reads-another-services-metric-through-rpc): it keeps its own row per order,
// `inventory_ongoing_returns` (00071), from two of selling's events, each through its own push subscription —
//
//   - OrderStatusChanged into `return` → the MARK: team, the return warehouse, the order's take, marked_at;
//   - OrderStatusChanged `return → lost` → the END (the parcel never came back);
//   - OrderReturnAccepted → the END (the return warehouse accepted it).
//
// Events arrive in ANY order and may be redelivered (ordering-is-each-services-job), so each writer is ONE statement
// that fills only its own columns and keeps what is already there: a redelivery writes nothing at all (no new row
// version — the conflict's WHERE refuses the update), and an end that arrives before its mark leaves a row that counts
// nowhere until the mark lands, then counts from the mark to the end. Two at the same instant meet on the primary key:
// the second waits on the first's row and updates what it committed. No event_id claim: the order's row is the claim.

// markOngoingReturn is the MARK — the move into `return`. A row the end made first gets the mark's columns; a row that
// already has its mark is left alone (a redelivery). The team is the row's from whichever event made it — both name the
// order's selling team.
const markOngoingReturn = `
INSERT INTO inventory_ongoing_returns (order_id, team_id, warehouse_id, take_transaction_id, marked_at, created_at, updated_at)
VALUES (@order, @team, @warehouse, @take, @at, now(), now())
ON CONFLICT (order_id) DO UPDATE SET
    warehouse_id        = EXCLUDED.warehouse_id,
    take_transaction_id = EXCLUDED.take_transaction_id,
    marked_at           = EXCLUDED.marked_at,
    updated_at          = now()
WHERE inventory_ongoing_returns.marked_at IS NULL`

// endOngoingReturn is the END — the accept, or the move `return → lost`. A new row (the end before its mark) carries the
// team and waits for its mark; a row that already has its end keeps it (a redelivery, or the other end after the first).
const endOngoingReturn = `
INSERT INTO inventory_ongoing_returns (order_id, team_id, ended_at, created_at, updated_at)
VALUES (@order, @team, @at, now(), now())
ON CONFLICT (order_id) DO UPDATE SET
    ended_at   = EXCLUDED.ended_at,
    updated_at = now()
WHERE inventory_ongoing_returns.ended_at IS NULL`

// The statuses as selling stores them (warehouse.selling.v1.OrderStatus, by its stored name) — the two moves that
// matter here.
const (
	sellingStatusReturn = "return"
	sellingStatusLost   = "lost"
)

// OrderStatusChanged is inventory's listener of selling's plain status moves (subscription `inventory-order-moved`):
// a move INTO `return` marks the return on the way, a move `return → lost` ends it, and every other move is acknowledged
// and writes nothing. `occurredAt` is the envelope's — the move's own timeline row's time, the instant the mark or the
// end counts from (a-fact-counts-on-the-day-it-happened).
//
// A database error is returned, so the broker redelivers (NACK); everything else is acknowledged.
func (s *Service) OrderStatusChanged(
	ctx context.Context,
	occurredAt *timestamppb.Timestamp,
	moved *eventsv1.OrderStatusChanged,
) error {
	switch {
	case moved.GetToStatus() == sellingStatusReturn:
		if !knownInstant(ctx, "OrderStatusChanged", moved.GetOrderId(), occurredAt) {
			return nil
		}

		if moved.GetTakeTransactionId() == 0 {
			// Stored as 0: the row is the order's mark all the same, but it has no units to count.
			slog.WarnContext(ctx, "OrderStatusChanged into return names no take — the return on the way is kept with "+
				"no units",
				slog.Uint64("order_id", moved.GetOrderId()),
				slog.Uint64("team_id", moved.GetTeamId()),
			)
		}

		err := s.db.
			WithContext(ctx).
			Exec(markOngoingReturn, map[string]any{
				"order":     moved.GetOrderId(),
				"team":      moved.GetTeamId(),
				"warehouse": moved.GetReturnWarehouseId(),
				"take":      moved.GetTakeTransactionId(),
				"at":        occurredAt.AsTime(),
			}).
			Error
		if err != nil {
			return fmt.Errorf("OrderStatusChanged %d into return: %w", moved.GetOrderId(), err)
		}

		return nil

	case moved.GetFromStatus() == sellingStatusReturn && moved.GetToStatus() == sellingStatusLost:
		return s.endOngoingReturn(ctx, "OrderStatusChanged return → lost", moved.GetOrderId(), moved.GetTeamId(),
			occurredAt)

	default:
		// Not a return's mark or end — this subscription carries every plain move, and nothing else here reads them.
		return nil
	}
}

// OrderReturnAccepted is inventory's listener of a return's accept (subscription `inventory-order-return-accepted`): the
// return warehouse took the parcel in, so it is no longer on the way — the END, at the accept's instant.
func (s *Service) OrderReturnAccepted(
	ctx context.Context,
	occurredAt *timestamppb.Timestamp,
	accepted *eventsv1.OrderReturnAccepted,
) error {
	return s.endOngoingReturn(ctx, "OrderReturnAccepted", accepted.GetOrderId(), accepted.GetTeamId(), occurredAt)
}

// endOngoingReturn writes the END of an order's return on the way — once, whichever end and whatever came first.
func (s *Service) endOngoingReturn(
	ctx context.Context,
	what string,
	orderID, teamID uint64,
	occurredAt *timestamppb.Timestamp,
) error {
	if !knownInstant(ctx, what, orderID, occurredAt) {
		return nil
	}

	err := s.db.
		WithContext(ctx).
		Exec(endOngoingReturn, map[string]any{
			"order": orderID,
			"team":  teamID,
			"at":    occurredAt.AsTime(),
		}).
		Error
	if err != nil {
		return fmt.Errorf("%s %d: %w", what, orderID, err)
	}

	return nil
}

// knownInstant is whether the event says WHEN it happened. The envelope's occurred_at is required, so a push never
// arrives without it; a caller that built one without it is LOGGED and acknowledged rather than guessed at — the
// receipt time is not when the parcel was marked or accepted, and a wrong instant would count it on the wrong days.
func knownInstant(ctx context.Context, what string, orderID uint64, occurredAt *timestamppb.Timestamp) bool {
	if occurredAt != nil {
		return true
	}

	slog.ErrorContext(ctx, what+" carries no occurred_at — acknowledged, the return on the way is not written",
		slog.Uint64("order_id", orderID),
	)

	return false
}
