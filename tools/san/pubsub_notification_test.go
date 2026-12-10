package main

import (
	"maps"
	"slices"
	"strings"
	"testing"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service"
)

// The decision's ⚠ topic → team table (the-bell-is-a-teams-notification-feed): the 13 topics that notify, each with the
// subscription notification_service consumes it through. Hand-copied — never derived from the list under test.
var notifyingTopics = map[string]string{
	"restock-created":                  "notification-restock-created",
	"restock-cancelled":                "notification-restock-cancelled",
	"restock-accepted":                 "notification-restock-accepted",
	"restock-received-count-corrected": "notification-restock-received-count-corrected",
	"warehouse-transfer-created":       "notification-warehouse-transfer-created",
	"warehouse-transfer-cancelled":     "notification-warehouse-transfer-cancelled",
	"warehouse-transfer-accepted":      "notification-warehouse-transfer-accepted",
	"custom-shipment-created":          "notification-custom-shipment-created",
	"custom-shipment-cancelled":        "notification-custom-shipment-cancelled",
	"custom-shipment-handed-over":      "notification-custom-shipment-handed-over",
	"custom-shipment-received":         "notification-custom-shipment-received",
	"order-return-accepted":            "notification-order-return-accepted",
	"liability-payment-accepted":       "notification-liability-payment-accepted",
}

// The decision's *not notified* table: 14 topics, no notification subscription.
var notNotifiedTopics = []string{
	"order-placed", "order-cancelled", "order-status-changed",
	"restock-updated", "warehouse-transfer-updated", "custom-shipment-cost-updated",
	"restock-refunded",
	"member-removed", "settlement-log-posted", "inventory-tx-cancel", "order-shop-changed", "expense-created",
	"expense-adjusted", "financial-account-capital-recorded",
}

// `san pubsub ensure` — and so `dev run`, `dev setup` and the e2e setup, which all ensure from this one list — declares
// notification_service's subscriptions exactly per the decision: one on each of the 13 notifying topics, with the
// filter on that topic's event type and the id notification_service mounts its route under; NONE on the 14 topics that
// notify nobody. The two tables together are every topic the proto declares, so a topic added later fails here until
// the table says whether it notifies.
func TestDeclaredSubscriptions_NotificationsListenToTheNotifyingTopicsOnly(t *testing.T) {
	if len(notifyingTopics) != 13 || len(notNotifiedTopics) != 14 {
		t.Fatalf("%d notifying + %d not-notified topics, want the decision's 13 + 14", len(notifyingTopics), len(notNotifiedTopics))
	}

	declared, err := event_source.DeclaredTopics()
	if err != nil {
		t.Fatalf("DeclaredTopics: %v", err)
	}

	tabled := slices.Collect(maps.Keys(notifyingTopics))
	tabled = append(tabled, notNotifiedTopics...)
	slices.Sort(tabled)

	if !slices.Equal(tabled, declared) {
		t.Fatalf("the decision's two tables hold %v,\nthe proto declares %v", tabled, declared)
	}

	// Each topic's event type, read off the proto as the publisher stamps it.
	eventType := map[string]string{}

	oneof := (&eventsv1.Event{}).ProtoReflect().Descriptor().Oneofs().ByName("message")
	for i := range oneof.Fields().Len() {
		variant := oneof.Fields().Get(i).Message()

		topic, err := event_source.TopicOfDescriptor(variant)
		if err != nil {
			t.Fatalf("topic of %s: %v", variant.FullName(), err)
		}

		eventType[topic] = string(variant.FullName())
	}

	ours := map[string]event_source.Subscription{}

	for _, sub := range declaredSubscriptions() {
		if !strings.HasPrefix(sub.ID, "notification-") {
			continue
		}

		if slices.Contains(notNotifiedTopics, sub.Topic) {
			t.Fatalf("%s listens to %s, a topic that notifies nobody", sub.ID, sub.Topic)
		}

		_, twice := ours[sub.Topic]
		if twice {
			t.Fatalf("two notification subscriptions on %s", sub.Topic)
		}

		ours[sub.Topic] = sub
	}

	for topic, id := range notifyingTopics {
		sub, ok := ours[topic]
		if !ok {
			t.Fatalf("no notification subscription on %s", topic)
		}

		want := `attributes.event_type = "` + eventType[topic] + `"`
		if sub.ID != id || sub.Filter != want {
			t.Fatalf("%s = %s filtered %q, want %s filtered %q", topic, sub.ID, sub.Filter, id, want)
		}
	}

	// The ids mirror the constants notification_service mounts its routes under — a subscription without a route
	// dead-letters every event.
	ids := make([]string, 0, len(ours))
	for _, sub := range ours {
		ids = append(ids, sub.ID)
	}

	mounted := slices.Clone(notification_service.Subscriptions)

	slices.Sort(ids)
	slices.Sort(mounted)

	if !slices.Equal(ids, mounted) {
		t.Fatalf("declared %v,\nnotification_service mounts %v", ids, mounted)
	}
}
