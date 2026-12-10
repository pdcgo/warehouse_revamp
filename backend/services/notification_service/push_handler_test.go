package notification_service_test

import (
	"net/http"
	"testing"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service"
)

// THE TOPIC → TEAM TABLE (the-bell-is-a-teams-notification-feed, ⚠): each notifying topic, pushed through its own route
// as Pub/Sub pushes it, writes one item per RECEIVING team — the kind, the record, the acting team's id and its name
// now, a transfer's other warehouse — and none for the acting team. Delivered TWICE: the redelivery writes nothing and
// sends nothing (one row and one Sender call per receiving team). An override act (`actor_is_override`, where the event
// carries it) notifies exactly the same way.
func TestPush_EachTopicNotifiesTheTeamsItConcerns(t *testing.T) {
	for _, c := range topicCases() {
		overrides := []bool{false}
		if c.overridable {
			overrides = append(overrides, true)
		}

		for _, override := range overrides {
			name := c.subscription
			if override {
				name += "/override"
			}

			t.Run(name, func(t *testing.T) {
				w := newWorld(t, san_testdb.DB(t))
				event := c.event(override)

				w.deliver(t, c.subscription, event)
				w.deliver(t, c.subscription, event)

				checkRows(t, w.rows(t), event.GetEventId(), c.want)

				if w.sender.count() != len(c.want) {
					t.Fatalf("the Sender was called %d times, want once per written row (%d)", w.sender.count(), len(c.want))
				}
			})
		}
	}
}

// A receiving team that IS the acting team writes nothing, and the event is ACKed — an act never notifies its own team.
func TestPush_AnActOnItsOwnTeamWritesNothing(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	event := stamped("restock-accepted:7710", &eventsv1.Event{Message: &eventsv1.Event_RestockAccepted{
		RestockAccepted: &eventsv1.RestockAccepted{RestockId: 7_710, TeamId: warehouseA, WarehouseId: warehouseA, ActorId: 21},
	}})

	w.deliver(t, notification_service.RestockAcceptedSubscription, event)

	if rows := w.rows(t); len(rows) != 0 {
		t.Fatalf("%d rows for an act on the team's own record, want none", len(rows))
	}

	if w.sender.count() != 0 {
		t.Fatalf("the Sender was called %d times, want never", w.sender.count())
	}
}

// A team that no longer exists is answered with no name: its item is still written, the name empty — the acting team's
// and a transfer's other warehouse alike.
func TestPush_ATeamThatNoLongerExistsIsWrittenWithoutAName(t *testing.T) {
	t.Run("a transfer's other warehouse", func(t *testing.T) {
		w := newWorld(t, san_testdb.DB(t))

		event := stamped("warehouse-transfer-created:7811", &eventsv1.Event{Message: &eventsv1.Event_WarehouseTransferCreated{
			WarehouseTransferCreated: &eventsv1.WarehouseTransferCreated{
				TransferId: 7_811, TeamId: sellingTeam, FromWarehouseId: warehouseA, ToWarehouseId: goneTeam, ActorId: 11,
			},
		}})
		w.deliver(t, notification_service.WarehouseTransferCreatedSubscription, event)

		checkRows(t, w.rows(t), "warehouse-transfer-created:7811", []wantRow{
			{team: warehouseA, kind: notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED,
				record: 7_811, actor: sellingTeam, actorName: "Toko Melati", other: goneTeam, otherName: ""},
			{team: goneTeam, kind: notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED,
				record: 7_811, actor: sellingTeam, actorName: "Toko Melati", other: warehouseA, otherName: "Gudang Anggrek"},
		})
	})

	t.Run("the acting team", func(t *testing.T) {
		w := newWorld(t, san_testdb.DB(t))

		accepted := stamped("restock-accepted:7712", &eventsv1.Event{Message: &eventsv1.Event_RestockAccepted{
			RestockAccepted: &eventsv1.RestockAccepted{RestockId: 7_712, TeamId: sellingTeam, WarehouseId: goneTeam, ActorId: 21},
		}})
		w.deliver(t, notification_service.RestockAcceptedSubscription, accepted)

		checkRows(t, w.rows(t), "restock-accepted:7712", []wantRow{
			{team: sellingTeam, kind: notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_ACCEPTED,
				record: 7_712, actor: goneTeam, actorName: ""},
		})
	})
}

// A LOOKUP ERROR IS REDELIVERED: the names, a restock's warehouse or a transfer's warehouses unreadable → a non-2xx
// (Pub/Sub redelivers) and nothing written, nothing sent.
func TestPush_ALookupErrorIsRedeliveredAndWritesNothing(t *testing.T) {
	cases := []struct {
		name         string
		subscription string
		breakIt      func(w *world)
	}{
		{"names", notification_service.RestockCreatedSubscription, func(w *world) { w.teams.err = errLookupDown }},
		{"names of a transfer", notification_service.WarehouseTransferCreatedSubscription, func(w *world) { w.teams.err = errLookupDown }},
		{"restock", notification_service.RestockCancelledSubscription, func(w *world) { w.restocks.err = errLookupDown }},
		{"transfer", notification_service.WarehouseTransferCancelledSubscription, func(w *world) { w.transfers.err = errLookupDown }},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			w := newWorld(t, san_testdb.DB(t))
			c.breakIt(w)

			code := w.push(t, c.subscription, caseOf(t, c.subscription).event(false))
			if code/100 == 2 {
				t.Fatalf("push = %d, want a non-2xx so Pub/Sub redelivers", code)
			}

			if rows := w.rows(t); len(rows) != 0 {
				t.Fatalf("%d rows after a failed lookup, want none", len(rows))
			}

			if w.sender.count() != 0 {
				t.Fatalf("the Sender was called %d times, want never", w.sender.count())
			}
		})
	}
}

// A CANCEL WHOSE RECORD CANNOT BE FOUND is ACKed and writes nothing: a redelivery would not find it either.
func TestPush_ACancelWhoseRecordIsMissingIsAckedAndWritesNothing(t *testing.T) {
	cases := []struct {
		subscription string
		event        *eventsv1.Event
	}{
		{notification_service.RestockCancelledSubscription, stamped("restock-cancelled:7999", &eventsv1.Event{
			Message: &eventsv1.Event_RestockCancelled{RestockCancelled: &eventsv1.RestockCancelled{
				RestockId: lostRecord, TeamId: sellingTeam, ActorId: 11,
			}},
		})},
		{notification_service.WarehouseTransferCancelledSubscription, stamped("warehouse-transfer-cancelled:7999", &eventsv1.Event{
			Message: &eventsv1.Event_WarehouseTransferCancelled{WarehouseTransferCancelled: &eventsv1.WarehouseTransferCancelled{
				TransferId: lostRecord, TeamId: sellingTeam, ActorId: 11,
			}},
		})},
	}

	for _, c := range cases {
		t.Run(c.subscription, func(t *testing.T) {
			w := newWorld(t, san_testdb.DB(t))

			code := w.push(t, c.subscription, c.event)
			if code != http.StatusOK {
				t.Fatalf("push = %d, want 200 (ACKed)", code)
			}

			if rows := w.rows(t); len(rows) != 0 {
				t.Fatalf("%d rows for a record that cannot be found, want none", len(rows))
			}

			if w.sender.count() != 0 {
				t.Fatalf("the Sender was called %d times, want never", w.sender.count())
			}
		})
	}
}

// A variant that notifies nobody (the decision's *not notified* table) reaching a notification route — its
// subscription's filter normally stops it — is ACKed and writes nothing: redelivering it would be a loop.
func TestPush_ATopicThatNotifiesNobodyIsAckedAndWritesNothing(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	event := stamped("order-placed:7971", &eventsv1.Event{Message: &eventsv1.Event_OrderPlaced{
		OrderPlaced: &eventsv1.OrderPlaced{TeamId: sellingTeam, OrderId: 7_971, WarehouseId: warehouseA, ActorId: 11},
	}})

	code := w.push(t, notification_service.RestockCreatedSubscription, event)
	if code != http.StatusOK {
		t.Fatalf("push = %d, want 200 (ACKed)", code)
	}

	if rows := w.rows(t); len(rows) != 0 {
		t.Fatalf("%d rows for an order placed, want none", len(rows))
	}
}

// ONE name lookup per event, the actor and every other warehouse asked together.
func TestPush_OneNameLookupPerEvent(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	w.deliver(t, notification_service.WarehouseTransferCreatedSubscription,
		caseOf(t, notification_service.WarehouseTransferCreatedSubscription).event(false))

	if w.teams.asked != 1 {
		t.Fatalf("the names were asked %d times for one event, want once", w.teams.asked)
	}
}
