package selling_v1

import (
	"context"
	"log/slog"
	"strings"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// moveRefusal is why one order did not move — a sentence for the person who asked, never a code.
type moveRefusal string

// OrderStatusChange makes one plain move for many orders (one-status-change-for-every-plain-move): the
// warehouse's confirm, pick, hand back and handover, and customer service's shipped, completed, problem,
// lost and forced return. The table of who may make which move is orderMoves.
//
// EACH ORDER HAS ITS OWN RESULT. A handover scan of 30 parcels where 2 were never packed moves the 28 and
// says why the 2 did not — one refusal never blocks the rest, which is what a crew at a van needs.
//
// The scope is either end of the order, and WHICH end the caller is decides the moves it may make: the
// order's warehouse makes the warehouse's, its selling team makes customer service's.
func (s *Service) OrderStatusChange(
	ctx context.Context,
	req *connect.Request[sellingv1.OrderStatusChangeRequest],
) (*connect.Response[sellingv1.OrderStatusChangeResponse], error) {
	teamID := req.Msg.GetTeamId()
	orderIDs := req.Msg.GetOrderIds()
	to := orderStatusToText(req.Msg.GetTo())
	note := strings.TrimSpace(req.Msg.GetNote())
	// Paksa Dikemas — the move without the item scan; refused per order on any move but a warehouse's into packed.
	forced := req.Msg.GetForced()
	seen := req.Msg.GetSeenStatuses()

	results, moved, err := s.moveOrders(ctx, teamID, orderIDs, to, note, forced, seen)
	if err != nil {
		// The DATABASE failed, not a rule: the whole batch rolled back, so nothing moved, and every order says
		// so. The crew scans again — a whole-batch retry is the natural one for a scan.
		slog.ErrorContext(ctx, "a batch status move could not be saved",
			"team_id", teamID,
			"to", to,
			"orders", len(orderIDs),
			"error", err,
		)

		results = make([]*sellingv1.OrderStatusChangeResult, 0, len(orderIDs))
		for _, orderID := range orderIDs {
			results = append(results, &sellingv1.OrderStatusChangeResult{
				OrderId:       orderID,
				RefusedReason: "could not be saved — try again",
			})
		}
	}

	// THE BATCH IS COMMITTED. Each move is announced (the-status-changes-publish-nothing) — after the commit and
	// non-fatal, as OrderCancelled is: a report must never fail a move.
	s.publishMoves(ctx, moved)

	return connect.NewResponse(&sellingv1.OrderStatusChangeResponse{Results: results}), nil
}

// moveOrders moves the batch in ONE transaction (a-batch-move-saves-in-one-transaction): lock, decide, write.
// Four statements whatever the batch size, six when some of it is confirmed on the way — the per-order transactions it
// replaced cost four round trips per order, a quarter of a second for 200.
//
// ⚠ FOR UPDATE IN ID ORDER, then the checks, then the writes. Two crew scanning the same parcels in the same
// second is the normal case here: the second waits on the first's locks, then reads the statuses the first
// wrote and is refused as "already shipping" instead of writing the move twice. Locking in ID order — never in
// the order the ids were scanned — is what lets two batches over the same orders queue instead of deadlocking.
//
// A refusal is decided in Go, from the locked row, before anything is written, so it still touches only its
// own order. Only an error from the database fails the batch.
//
// It returns, beside the results, each move it wrote — the order, the status it left and its timeline row — for the
// events published once the batch commits.
//
// `forced` (Paksa Dikemas, a-warehouse-may-force-an-order-to-picked-without-scanning) marks every timeline row the batch
// writes; refuseMove has already refused it on any order whose move is not a warehouse's into packed.
//
// CONFIRMED ON THE WAY (orderMoveRule.confirms): an order leaving pending past the confirm is moved into processed first —
// its own timeline row, by the same person, and its own event — so who is in charge of it and how many were confirmed read
// the same whichever way it went. A forced move marks only its own row: a confirm is never forced.
//
// `seen` is the status the caller read each order at; an order no longer there is refused (refuseMove).
func (s *Service) moveOrders(
	ctx context.Context,
	teamID uint64,
	orderIDs []uint64,
	to, note string,
	forced bool,
	seen map[uint64]sellingv1.OrderStatus,
) ([]*sellingv1.OrderStatusChangeResult, []statusMove, error) {
	var (
		results []*sellingv1.OrderStatusChangeResult
		moved   []statusMove
	)

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var orders []selling_service_models.Order

		err := tx.
			Clauses(clause.Locking{Strength: "UPDATE"}).
			Where("id IN ? AND (team_id = ? OR warehouse_id = ?)", orderIDs, teamID, teamID).
			Order("id").
			Find(&orders).
			Error
		if err != nil {
			return err
		}

		byID := make(map[uint64]*selling_service_models.Order, len(orders))
		for i := range orders {
			byID[orders[i].ID] = &orders[i]
		}

		results = make([]*sellingv1.OrderStatusChangeResult, 0, len(orderIDs))
		moving := make([]timelineMove, 0, len(orders))
		left := make([]string, 0, len(orders))
		confirming := make([]timelineMove, 0, len(orders))

		for _, orderID := range orderIDs {
			result := &sellingv1.OrderStatusChangeResult{OrderId: orderID}
			results = append(results, result)

			order, ok := byID[orderID]
			if !ok {
				// NotFound and "another team's order" read the same, so a caller cannot probe for which ids exist.
				result.RefusedReason = "not one of this team's orders"

				continue
			}

			refusal := refuseMove(order, teamID, to, note, forced, seen[orderID])
			if refusal != "" {
				result.Status = orderStatusFromText(order.Status)
				result.RefusedReason = string(refusal)

				continue
			}

			// The side is read before the status changes in memory: it depends on the move, from → to.
			from := moveFrom(order, teamID, to)

			if orderMoves[orderMove{from: order.Status, to: to}].confirms {
				confirming = append(confirming, timelineMove{order: order, from: from})
				left = append(left, orderStatusProcessed)
			} else {
				left = append(left, order.Status)
			}

			// Moved in memory now, so an id sent twice reads "already <to>" the second time rather than being
			// written twice. The proto refuses duplicates; a direct caller gets the same answer.
			order.Status = to
			result.Moved = true
			result.Status = orderStatusFromText(to)
			moving = append(moving, timelineMove{order: order, from: from, forced: forced})
		}

		confirms, err := setOrdersStatus(tx, confirming, orderStatusProcessed, eventActor(ctx), eventOverride(ctx), "")
		if err != nil {
			return err
		}

		// Copied while each still reads processed: its event names the status it moved into then, not the one after it.
		moved = make([]statusMove, 0, len(confirms)+len(moving))
		for i := range confirms {
			moved = append(moved, statusMove{order: *confirming[i].order, from: orderStatusPending, log: confirms[i]})
		}

		logs, err := setOrdersStatus(tx, moving, to, eventActor(ctx), eventOverride(ctx), note)
		if err != nil {
			return err
		}

		for i := range logs {
			moved = append(moved, statusMove{order: *moving[i].order, from: left[i], log: logs[i]})
		}

		return nil
	})
	if err != nil {
		return results, nil, err
	}

	return results, moved, nil
}

// refuseMove is why this caller may not move this order to `to`, or "" when it may. `seen` is the status the caller read it
// at, UNSPECIFIED when they did not say.
func refuseMove(
	order *selling_service_models.Order,
	teamID uint64,
	to, note string,
	forced bool,
	seen sellingv1.OrderStatus,
) moveRefusal {
	from := order.Status

	switch {
	case from == to:
		return moveRefusal("already " + to)
	case to == orderStatusCancel:
		return "a cancel is its own action: Cancel Order, by the selling team"
	case to == orderStatusReturnCompleted:
		return "a return is completed by the warehouse's accept"
	}

	// SOMEBODY ELSE MOVED IT SINCE — read from the LOCKED row, so of two crew picking one order the second is told, instead
	// of packing it from where the first left it with the goods taken off the racks twice.
	if seen != sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED && orderStatusFromText(from) != seen {
		return moveRefusal("it is " + from + " now, not " + orderStatusToText(seen) + " as when it was opened")
	}

	rule, ok := orderMoves[orderMove{from: from, to: to}]
	if !ok {
		return moveRefusal(from + " cannot move to " + to)
	}

	if rule.by&callerSide(order, teamID) == 0 {
		if rule.by == sideWarehouse {
			return moveRefusal("only the warehouse moves " + from + " to " + to)
		}

		return moveRefusal("only the selling team moves " + from + " to " + to)
	}

	// PAKSA DIKEMAS IS A MOVE INTO PACKED ONLY (a-warehouse-may-force-an-order-to-picked-without-scanning, 🔄 *Stored as a
	// mark*): an order whose goods were not scanned yet, pending or processed, to packed without the item scan — the
	// warehouse's, which the edge's rule above already requires.
	// Any other move sent as forced is refused, so the history's *dipaksa, tanpa scan* never lands on a row it does not
	// describe.
	if forced && (to != orderStatusPacked || (from != orderStatusPending && from != orderStatusProcessed)) {
		return moveRefusal("only a pending or processed order moving to packed can be forced, not " + from + " to " + to)
	}

	if rule.needsNote && note == "" {
		return moveRefusal("a note is required to move " + from + " back to " + to)
	}

	// A PARCEL MARKED CETAK ULANG LABEL IS NOT HANDED OVER (a-parcel-marked-for-reprint-is-not-handed-over): its label
	// changed after it was printed, so the box still carries the old one. Read from the LOCKED row, so an Edit Resi that
	// committed first marks it here, and every door — the scan, the bar's Serah Kurir, the pick page — gets this answer.
	if to == orderStatusShipping && needsReprint(order) {
		return reprintRefusal
	}

	return ""
}

// moveFrom is the side a move's timeline row is written from: the end of the order that made it. A team that is
// both ends, making a move either may make (a forced return), writes it as the warehouse.
func moveFrom(order *selling_service_models.Order, teamID uint64, to string) string {
	rule := orderMoves[orderMove{from: order.Status, to: to}]

	if rule.by&callerSide(order, teamID)&sideWarehouse != 0 {
		return timelineFromWarehouse
	}

	return timelineFromSelling
}

// callerSide is which end of the order the caller is. Both, for a team that is its own warehouse.
func callerSide(order *selling_service_models.Order, teamID uint64) moveSide {
	var side moveSide

	if order.WarehouseID == teamID {
		side |= sideWarehouse
	}

	if order.TeamID == teamID {
		side |= sideSelling
	}

	return side
}
