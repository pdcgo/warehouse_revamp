package notification_service

import (
	"context"
	"log/slog"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// The push subscriptions that feed the teams' notification feeds (the-bell-is-a-teams-notification-feed, its ⚠ topic →
// team table): ONE per notifying topic, each its own route /event/<sub>/push and its own delivery state — the same
// topics other services consume, each of them through a subscription of its own (Pub/Sub's fan-out), so a notification
// falling behind never delays a ledger post and vice versa.
//
// Declared here, beside the handler that serves them; `tools/san/pubsub.go` `declaredSubscriptions()` mirrors each with
// a filter on event_type (a subscription's filter is IMMUTABLE, so it is right at creation). The handler dispatches on
// the event's VARIANT, never on the subscription — a real push carries the full subscription path.
//
// The decision's other 14 topics (the *not notified* table) get NO subscription: an order is the warehouse's daily
// queue, a money edit is the selling team's own, and the rest stay inside one team.
const (
	RestockCreatedSubscription                = "notification-restock-created"
	RestockCancelledSubscription              = "notification-restock-cancelled"
	RestockAcceptedSubscription               = "notification-restock-accepted"
	RestockReceivedCountCorrectedSubscription = "notification-restock-received-count-corrected"
	WarehouseTransferCreatedSubscription      = "notification-warehouse-transfer-created"
	WarehouseTransferCancelledSubscription    = "notification-warehouse-transfer-cancelled"
	WarehouseTransferAcceptedSubscription     = "notification-warehouse-transfer-accepted"
	CustomShipmentCreatedSubscription         = "notification-custom-shipment-created"
	CustomShipmentCancelledSubscription       = "notification-custom-shipment-cancelled"
	CustomShipmentHandedOverSubscription      = "notification-custom-shipment-handed-over"
	CustomShipmentReceivedSubscription        = "notification-custom-shipment-received"
	OrderReturnAcceptedSubscription           = "notification-order-return-accepted"
	LiabilityPaymentAcceptedSubscription      = "notification-liability-payment-accepted"
)

// Subscriptions is every subscription above, in the decision's table order — what register.go mounts and what its test
// and `san`'s declared list are checked against.
var Subscriptions = []string{
	RestockCreatedSubscription,
	RestockCancelledSubscription,
	RestockAcceptedSubscription,
	RestockReceivedCountCorrectedSubscription,
	WarehouseTransferCreatedSubscription,
	WarehouseTransferCancelledSubscription,
	WarehouseTransferAcceptedSubscription,
	CustomShipmentCreatedSubscription,
	CustomShipmentCancelledSubscription,
	CustomShipmentHandedOverSubscription,
	CustomShipmentReceivedSubscription,
	OrderReturnAcceptedSubscription,
	LiabilityPaymentAcceptedSubscription,
}

// TeamNamer answers teams' names as they are NOW — frozen into the item at write time (*the text*). A team that no
// longer exists is ABSENT from the answer, never an error: its item is still written, with an empty name.
type TeamNamer interface {
	TeamNames(ctx context.Context, ids []uint64) (map[uint64]string, error)
}

// RestockWarehouses answers the warehouse a restock goes to — *Restock Cancelled* names none. found=false: there is no
// such restock.
type RestockWarehouses interface {
	RestockWarehouse(ctx context.Context, restockID uint64) (warehouseID uint64, found bool, err error)
}

// TransferWarehouses answers a transfer's sending (A) and receiving (B) warehouse — *Warehouse Transfer Cancelled*
// names neither. found=false: there is no such transfer.
type TransferWarehouses interface {
	TransferWarehouses(ctx context.Context, transferID uint64) (fromID, toID uint64, found bool, err error)
}

// Lookups are the push handler's questions to other services — teams and inventory own the answers, so each is an
// interface answered in-process at the composition root (backend/cmd/app_development/notification_lookups.go).
type Lookups struct {
	Teams     TeamNamer
	Restocks  RestockWarehouses
	Transfers TransferWarehouses
}

// act is one domain event read as a hand-off between teams: what was done, to which record, by which team, and who is
// told.
type act struct {
	kind     notificationv1.NotificationKind
	recordID uint64
	actor    uint64
	told     []toldTeam
}

// toldTeam is one receiving team and, for a transfer, the transfer's other warehouse it names (0 when none).
type toldTeam struct {
	team  uint64
	other uint64
}

// NewNotificationPushHandler writes the notifications of one domain event: it maps the event per the decision's topic →
// team table, asks the lookups what the event does not carry, and writes one item per receiving team through Notify.
//
// THE ANSWER, per the Notify contract:
//   - written, or nothing new (a redelivery: Notify writes nothing and sends nothing) → nil → 2xx, ACKed.
//   - a lookup or Notify ERROR → non-nil → non-2xx, and Pub/Sub redelivers (dead-lettering it in the end).
//   - a restock or transfer that cannot be found → nothing written, logged, nil → 2xx: a redelivery would not find it
//     either.
//   - a variant that notifies nobody → nil, ACKed — each subscription's filter stops one arriving at all.
//
// `actor_is_override` is never read: Root or the Administrator acting from outside is still the acting side's act, and
// the other side is told as usual. An item for the acting team itself is dropped by Notify.
func NewNotificationPushHandler(notifications *notification_v1.Service, lookups Lookups) event_source.PushHandler {
	return func(ctx context.Context, event *eventsv1.Event) error {
		done, ok, err := lookups.actOf(ctx, event)
		if err != nil {
			return err
		}

		if !ok {
			return nil
		}

		names, err := lookups.Teams.TeamNames(ctx, done.namedTeams())
		if err != nil {
			return err
		}

		items := make([]notification_v1.NewNotification, 0, len(done.told))
		for _, told := range done.told {
			item := notification_v1.NewNotification{
				EventID:       event.GetEventId(),
				TeamID:        told.team,
				Kind:          done.kind,
				RecordID:      done.recordID,
				ActorTeamID:   done.actor,
				ActorTeamName: names[done.actor],
				OccurredAt:    event.GetOccurredAt().AsTime(),
			}

			if told.other != 0 {
				item.OtherTeamID = told.other
				item.OtherTeamName = names[told.other]
			}

			items = append(items, item)
		}

		_, err = notifications.Notify(ctx, items)

		return err
	}
}

// namedTeams is every team an item names — the actor and each other warehouse — for ONE name lookup per event.
func (a act) namedTeams() []uint64 {
	ids := []uint64{a.actor}

	for _, told := range a.told {
		if told.other != 0 {
			ids = append(ids, told.other)
		}
	}

	return ids
}

// actOf reads an event per the decision's topic → team table. ok=false: nothing to write — a variant that notifies
// nobody, or a restock / transfer that cannot be found (logged).
func (l Lookups) actOf(ctx context.Context, event *eventsv1.Event) (act, bool, error) {
	switch variant := event.GetMessage().(type) {
	// ── Restocks ── the selling team sends a box to a warehouse; the warehouse counts it in.
	case *eventsv1.Event_RestockCreated:
		created := variant.RestockCreated

		return act{
			kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CREATED,
			recordID: created.GetRestockId(),
			actor:    created.GetTeamId(),
			told:     []toldTeam{{team: created.GetWarehouseId()}},
		}, true, nil

	case *eventsv1.Event_RestockCancelled:
		cancelled := variant.RestockCancelled

		// The event names no warehouse: the restock does.
		warehouseID, found, err := l.Restocks.RestockWarehouse(ctx, cancelled.GetRestockId())
		if err != nil {
			return act{}, false, err
		}

		if !found {
			notFound(ctx, event, "restock", cancelled.GetRestockId())

			return act{}, false, nil
		}

		return act{
			kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CANCELLED,
			recordID: cancelled.GetRestockId(),
			actor:    cancelled.GetTeamId(),
			told:     []toldTeam{{team: warehouseID}},
		}, true, nil

	case *eventsv1.Event_RestockAccepted:
		accepted := variant.RestockAccepted

		return act{
			kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_ACCEPTED,
			recordID: accepted.GetRestockId(),
			actor:    accepted.GetWarehouseId(),
			told:     []toldTeam{{team: accepted.GetTeamId()}},
		}, true, nil

	case *eventsv1.Event_RestockReceivedCountCorrected:
		corrected := variant.RestockReceivedCountCorrected

		return act{
			kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_RECEIVED_COUNT_CORRECTED,
			recordID: corrected.GetRestockId(),
			actor:    corrected.GetWarehouseId(),
			told:     []toldTeam{{team: corrected.GetTeamId()}},
		}, true, nil

	// ── Warehouse transfers ── the selling team moves its goods from A to B: both are told, each naming the other.
	case *eventsv1.Event_WarehouseTransferCreated:
		created := variant.WarehouseTransferCreated

		return act{
			kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED,
			recordID: created.GetTransferId(),
			actor:    created.GetTeamId(),
			told:     bothWarehouses(created.GetFromWarehouseId(), created.GetToWarehouseId()),
		}, true, nil

	case *eventsv1.Event_WarehouseTransferCancelled:
		cancelled := variant.WarehouseTransferCancelled

		// The event names neither warehouse: the transfer does.
		fromID, toID, found, err := l.Transfers.TransferWarehouses(ctx, cancelled.GetTransferId())
		if err != nil {
			return act{}, false, err
		}

		if !found {
			notFound(ctx, event, "warehouse transfer", cancelled.GetTransferId())

			return act{}, false, nil
		}

		return act{
			kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CANCELLED,
			recordID: cancelled.GetTransferId(),
			actor:    cancelled.GetTeamId(),
			told:     bothWarehouses(fromID, toID),
		}, true, nil

	case *eventsv1.Event_WarehouseTransferAccepted:
		accepted := variant.WarehouseTransferAccepted

		// B counted it in; the selling team is told, the item naming the transfer's other warehouse — A, the sender.
		return act{
			kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_ACCEPTED,
			recordID: accepted.GetTransferId(),
			actor:    accepted.GetToWarehouseId(),
			told:     []toldTeam{{team: accepted.GetTeamId(), other: accepted.GetFromWarehouseId()}},
		}, true, nil

	// ── Custom shipments ── a parcel the warehouse sends (or, a supplier's reship, receives) for the selling team.
	case *eventsv1.Event_CustomShipmentCreated:
		created := variant.CustomShipmentCreated

		return act{
			kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_CUSTOM_SHIPMENT_CREATED,
			recordID: created.GetCustomShipmentId(),
			actor:    created.GetTeamId(),
			told:     []toldTeam{{team: created.GetWarehouseId()}},
		}, true, nil

	case *eventsv1.Event_CustomShipmentCancelled:
		cancelled := variant.CustomShipmentCancelled

		return act{
			kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_CUSTOM_SHIPMENT_CANCELLED,
			recordID: cancelled.GetCustomShipmentId(),
			actor:    cancelled.GetTeamId(),
			told:     []toldTeam{{team: cancelled.GetWarehouseId()}},
		}, true, nil

	case *eventsv1.Event_CustomShipmentHandedOver:
		handed := variant.CustomShipmentHandedOver

		return act{
			kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_CUSTOM_SHIPMENT_HANDED_OVER,
			recordID: handed.GetCustomShipmentId(),
			actor:    handed.GetWarehouseId(),
			told:     []toldTeam{{team: handed.GetTeamId()}},
		}, true, nil

	case *eventsv1.Event_CustomShipmentReceived:
		received := variant.CustomShipmentReceived

		return act{
			kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_CUSTOM_SHIPMENT_RECEIVED,
			recordID: received.GetCustomShipmentId(),
			actor:    received.GetWarehouseId(),
			told:     []toldTeam{{team: received.GetTeamId()}},
		}, true, nil

	// ── A return, a payment ── the warehouse takes a returned parcel back into stock; the creditor confirms a payment.
	case *eventsv1.Event_OrderReturnAccepted:
		accepted := variant.OrderReturnAccepted

		return act{
			kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_ORDER_RETURN_ACCEPTED,
			recordID: accepted.GetOrderId(),
			actor:    accepted.GetWarehouseId(),
			told:     []toldTeam{{team: accepted.GetTeamId()}},
		}, true, nil

	case *eventsv1.Event_LiabilityPaymentAccepted:
		accepted := variant.LiabilityPaymentAccepted

		return act{
			kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_LIABILITY_PAYMENT_ACCEPTED,
			recordID: accepted.GetPaymentId(),
			actor:    accepted.GetCreditorTeamId(),
			told:     []toldTeam{{team: accepted.GetPayerTeamId()}},
		}, true, nil

	default:
		// A variant that notifies nobody (the decision's *not notified* table). ACKed: redelivering it would be a loop,
		// not a retry.
		return act{}, false, nil
	}
}

// bothWarehouses is a transfer's two told teams — A naming B, B naming A.
func bothWarehouses(fromID, toID uint64) []toldTeam {
	return []toldTeam{
		{team: fromID, other: toID},
		{team: toID, other: fromID},
	}
}

// notFound logs an event whose record cannot be found — nothing is written, and the event is ACKed.
func notFound(ctx context.Context, event *eventsv1.Event, record string, id uint64) {
	slog.WarnContext(ctx, "notification skipped — its record cannot be found",
		slog.String("event_id", event.GetEventId()),
		slog.String("record", record),
		slog.Uint64("record_id", id))
}
