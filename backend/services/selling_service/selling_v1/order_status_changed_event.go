package selling_v1

import (
	"context"
	"log/slog"
	"strconv"
	"sync"

	"google.golang.org/protobuf/types/known/timestamppb"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// statusMove is one order a batch move wrote: the order as it now is, the status it left, and its timeline row.
type statusMove struct {
	order selling_service_models.Order
	from  string
	log   selling_service_models.OrderTimelineLog
}

// publishParallel caps how many publishes wait on the broker at once. A handover scan is one call for many orders, and
// each publish waits for its acknowledgement, so one at a time would add a round trip per parcel to the scan.
const publishParallel = 16

// publishMoves announces each committed move as OrderStatusChanged (the-status-changes-publish-nothing) — one event per
// order, so a handover of 30 parcels is 30 events, each folded on its own.
//
// AFTER THE COMMIT AND NON-FATAL, for OrderCancelled's reasons: a rolled-back move that a report had already counted
// would be a figure for something that never happened, and a move refused because a report could not be told would be
// the tail wagging the dog. A lost publish leaves the report short until somebody notices
// (a-report-is-fed-by-events-only-for-now).
//
// EventId is DERIVED from the move's timeline row, so a redelivery and a replay collide on the fold's dedup; OccurredAt
// is that row's time, the day the move counts on (a-fact-counts-on-the-day-it-happened).
//
// A MOVE INTO `return` also names the order's take, the selling team's return warehouse, the order's shop and its
// creator, for inventory's returns on the way (analytic-gains-an-assets-category) and its Return Stock
// (return-stock-is-the-owners-fourteen-fields); every other move leaves all four 0 (returnFacts).
func (s *Service) publishMoves(ctx context.Context, moves []statusMove) {
	if len(moves) == 0 {
		return
	}

	identity := eventIdentity(ctx)
	returnWarehouses := s.returnWarehousesOf(ctx, moves)
	slots := make(chan struct{}, publishParallel)

	var wg sync.WaitGroup

	for _, move := range moves {
		slots <- struct{}{}

		wg.Add(1)

		go func(move statusMove) {
			defer func() {
				<-slots
				wg.Done()
			}()

			orderRef := strconv.FormatUint(move.order.ID, 10)
			changed := &eventsv1.OrderStatusChanged{
				TeamId:        move.order.TeamID,
				OrderId:       move.order.ID,
				FromStatus:    move.from,
				ToStatus:      move.order.Status,
				ActorId:       move.log.ActorID,
				TimelineLogId: move.log.ID,
			}
			returnFacts(changed, move.order, returnWarehouses)

			err := s.events(ctx, identity, &eventsv1.Event{
				EventId:     "order-status-changed:" + strconv.FormatUint(move.log.ID, 10),
				OccurredAt:  timestamppb.New(move.log.CreatedAt),
				AggregateId: "order:" + orderRef,
				Message:     &eventsv1.Event_OrderStatusChanged{OrderStatusChanged: changed},
			})
			if err != nil {
				slog.ErrorContext(ctx, "order moved but its OrderStatusChanged event was not published — "+
					"the order metrics are short of this move until it is",
					"order_id", move.order.ID,
					"to", move.order.Status,
					"timeline_log_id", move.log.ID,
					"error", err,
				)
			}
		}(move)
	}

	wg.Wait()
}

// returnWarehousesOf is each selling team's configured return warehouse, read ONCE per team that has a move into
// `return` in the batch — before the publishes fan out, so a handover-sized batch of returns is one read per team, not one
// per parcel. A batch with no move into `return` reads nothing.
//
// A failed read is LOGGED and leaves the team out (its events go out naming warehouse 0): the moves are committed, and a
// report never fails a move — the publish's own rule. A team with none configured reads 0 too.
func (s *Service) returnWarehousesOf(ctx context.Context, moves []statusMove) map[uint64]uint64 {
	warehouses := map[uint64]uint64{}

	for _, move := range moves {
		if move.order.Status != orderStatusReturn {
			continue
		}

		_, read := warehouses[move.order.TeamID]
		if read {
			continue
		}

		warehouse, err := returnWarehouseOf(s.db.WithContext(ctx), move.order.TeamID)
		if err != nil {
			slog.ErrorContext(ctx, "order moved into return but its team's return warehouse could not be read — "+
				"its OrderStatusChanged names warehouse 0, and inventory's return on the way has no warehouse",
				"team_id", move.order.TeamID,
				"order_id", move.order.ID,
				"error", err,
			)
		}

		warehouses[move.order.TeamID] = warehouse
	}

	return warehouses
}

// returnFacts fills what a move INTO `return` names beyond the move — the order's take, the selling team's return
// warehouse, the order's shop and its creator (OrderStatusChanged fields 7–10) — and leaves every other move's event as
// it was: all 0.
func returnFacts(changed *eventsv1.OrderStatusChanged, order selling_service_models.Order, warehouses map[uint64]uint64) {
	if order.Status != orderStatusReturn {
		return
	}

	if order.TransactionID != nil {
		changed.TakeTransactionId = *order.TransactionID
	}

	changed.ReturnWarehouseId = warehouses[order.TeamID]
	changed.ShopId = order.ShopID
	changed.CreatedByUserId = order.CreatedByUserID
}
