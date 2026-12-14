package notification_service_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"connectrpc.com/connect"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// EVERY NOTIFYING ROUTE IS MOUNTED: `san pubsub ensure` declares one subscription per notifying topic, pushing to
// /event/<sub>/push — a route NewRegister did not mount 404s, and the emulator dead-letters every event of that topic
// while each handler test (which calls the route by hand) stays green. Through the REAL register, as the composition
// root mounts it: each of the 13 answers its own topic's event with an ACK and writes its item, and a route nobody
// mounted (a not-notified topic) answers 404 — so the check above can fail.
func TestRegister_EveryNotifyingRouteAnswers(t *testing.T) {
	if len(notification_service.Subscriptions) != 13 {
		t.Fatalf("%d subscriptions, want the 13 notifying topics of the decision's table", len(notification_service.Subscriptions))
	}

	w := newWorld(t, san_testdb.DB(t))

	for _, subscription := range notification_service.Subscriptions {
		event := caseOf(t, subscription).event(false)

		code := w.push(t, subscription, event)
		if code != http.StatusOK {
			t.Fatalf("push to /event/%s/push = %d, want 200", subscription, code)
		}

		var written int64

		err := w.db.
			Table("notifications").
			Where("event_id = ?", event.GetEventId()).
			Count(&written).
			Error
		if err != nil {
			t.Fatalf("count: %v", err)
		}

		if written == 0 {
			t.Fatalf("/event/%s/push answered but wrote nothing", subscription)
		}
	}

	unmounted := stamped("order-placed:7981", &eventsv1.Event{Message: &eventsv1.Event_OrderPlaced{
		OrderPlaced: &eventsv1.OrderPlaced{TeamId: sellingTeam, OrderId: 7_981, WarehouseId: warehouseA},
	}})

	code := w.push(t, "notification-order-placed", unmounted)
	if code != http.StatusNotFound {
		t.Fatalf("an unmounted route answered %d, want 404", code)
	}
}

// notTheFake is a transport that is not the fake — FCM's place in a deploy.
type notTheFake struct{}

func (notTheFake) Push(_ context.Context, messages []notification_v1.PushMessage) []error {
	return make([]error, len(messages))
}

// THE FAKE PUSH'S RECORD IS MOUNTED ONLY WITH THE FAKE: /dev/notification-pushes answers when the fake is the transport
// (400 with no token), and is absent (404) when it is not — a deploy pushing through FCM has no such route.
func TestRegister_TheFakePushRecordIsMountedOnlyWithTheFake(t *testing.T) {
	for _, c := range []struct {
		what      string
		transport notification_v1.PushTransport
		want      int
	}{
		{"the fake", notification_v1.NewFakePushTransport(), http.StatusBadRequest},
		{"not the fake", notTheFake{}, http.StatusNotFound},
	} {
		mux := http.NewServeMux()
		notification_service.NewRegister(mux, notification_v1.NewService(nil, nil, notification_v1.NewNoopSender()),
			notification_service.Lookups{}, c.transport, connect.WithInterceptors())()

		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, notification_v1.FakePushesPath, nil))

		if rec.Code != c.want {
			t.Fatalf("%s: GET %s = %d, want %d", c.what, notification_v1.FakePushesPath, rec.Code, c.want)
		}
	}
}
