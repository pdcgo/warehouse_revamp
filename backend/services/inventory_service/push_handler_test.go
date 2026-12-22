package inventory_service_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/types/known/timestamppb"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_service "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// A variant inventory does not handle is ACKed (nil) rather than NACKed: redelivering a message nothing here will ever
// handle is a loop, not a retry.
func TestInventoryPushHandler_AcksAnUnhandledVariant(t *testing.T) {
	handler := inventory_service.NewInventoryPushHandler(nil)

	err := handler(context.Background(), &eventsv1.Event{
		EventId: "order-placed:1",
		Message: &eventsv1.Event_OrderPlaced{OrderPlaced: &eventsv1.OrderPlaced{OrderId: 1}},
	})
	if err != nil {
		t.Fatalf("an unhandled variant should ACK (nil), got: %v", err)
	}
}

// InventoryTxCancel reaches the listener (the-compensation-event-is-inventory-tx-cancel): a key nothing was taken under
// is claimed and the push acknowledged. The listener's own outcomes are inventory_v1's tests.
func TestInventoryPushHandler_DispatchesInventoryTxCancel(t *testing.T) {
	db := san_testdb.DB(t)
	handler := inventory_service.NewInventoryPushHandler(inventory_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil, nil))

	err := handler(context.Background(), &eventsv1.Event{
		EventId: "inventory-tx-cancel:K-push",
		Message: &eventsv1.Event_InventoryTxCancel{InventoryTxCancel: &eventsv1.InventoryTxCancel{
			IdempotencyKey: "K-push", TeamId: 2, WarehouseId: 5,
		}},
	})
	if err != nil {
		t.Fatalf("InventoryTxCancel of an unseen key: %v", err)
	}

	var claimed int64
	db.Raw(`SELECT COUNT(*) FROM idempotency_order_check WHERE idempotency_key = 'K-push' AND transaction_id IS NULL`).Scan(&claimed)

	if claimed != 1 {
		t.Fatalf("the key is claimed %d times with no take, want 1 — the listener never ran the release", claimed)
	}
}

// OrderCancelled reaches the listener (inventory-returns-stock-on-order-cancelled): a key nothing was taken under is
// claimed and the push acknowledged; one with no key is acknowledged and claims nothing. The listener's own outcomes are
// inventory_v1's tests.
func TestInventoryPushHandler_DispatchesOrderCancelled(t *testing.T) {
	db := san_testdb.DB(t)
	handler := inventory_service.NewInventoryPushHandler(inventory_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil, nil))

	for _, key := range []string{"K-cancel-push", ""} {
		err := handler(context.Background(), &eventsv1.Event{
			EventId: "order-cancelled:77",
			Message: &eventsv1.Event_OrderCancelled{OrderCancelled: &eventsv1.OrderCancelled{
				TeamId: 2, OrderId: 77, ShopId: 1, IdempotencyKey: key, WarehouseId: 5,
			}},
		})
		if err != nil {
			t.Fatalf("OrderCancelled with key %q: %v", key, err)
		}
	}

	var claimed int64
	db.Raw(`SELECT COUNT(*) FROM idempotency_order_check WHERE idempotency_key IN ('K-cancel-push', '')`).Scan(&claimed)

	if claimed != 1 {
		t.Fatalf("%d keys claimed, want only K-cancel-push — the listener never ran, or claimed the empty key", claimed)
	}
}

// THE RETURNS ON THE WAY ARE MOUNTED (analytic-gains-an-assets-category): `san pubsub ensure` declares
// inventory-order-moved and inventory-order-return-accepted, so the service must serve /event/<sub>/push for both —
// through the REAL mux, as the emulator calls it, each dispatched on its variant: the move into `return` marks the order's
// row, the accept ends it, and a move along the way is acknowledged with nothing written. The listener's own outcomes are
// inventory_v1's tests.
func TestRegister_TheReturnsOnTheWayReachTheirRows(t *testing.T) {
	db := san_testdb.DB(t)
	mux := http.NewServeMux()
	inventory_service.NewRegister(mux, inventory_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil, nil),
		connect.WithInterceptors())()

	marked := time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)
	accepted := marked.Add(24 * time.Hour)

	pushTo(t, mux, inventory_service.InventoryOrderMovedSubscription, &eventsv1.Event{
		EventId: "order-status-changed:95170991", OccurredAt: timestamppb.New(marked),
		Message: &eventsv1.Event_OrderStatusChanged{OrderStatusChanged: &eventsv1.OrderStatusChanged{
			TeamId: 9_517_201, OrderId: 9_517_099, FromStatus: "shipped", ToStatus: "return", TimelineLogId: 95_170_991,
			TakeTransactionId: 9_517_202, ReturnWarehouseId: 9_517_203,
		}},
	})
	pushTo(t, mux, inventory_service.InventoryOrderMovedSubscription, &eventsv1.Event{
		EventId: "order-status-changed:95170981", OccurredAt: timestamppb.New(marked),
		Message: &eventsv1.Event_OrderStatusChanged{OrderStatusChanged: &eventsv1.OrderStatusChanged{
			TeamId: 9_517_201, OrderId: 9_517_098, FromStatus: "pending", ToStatus: "processed", TimelineLogId: 95_170_981,
		}},
	})
	pushTo(t, mux, inventory_service.InventoryOrderReturnAcceptedSubscription, &eventsv1.Event{
		EventId: "order-return-accepted:9517099", OccurredAt: timestamppb.New(accepted),
		Message: &eventsv1.Event_OrderReturnAccepted{OrderReturnAccepted: &eventsv1.OrderReturnAccepted{
			TeamId: 9_517_201, OrderId: 9_517_099, WarehouseId: 9_517_203, TimelineLogId: 95_170_992,
		}},
	})

	var rows []struct {
		OrderID           uint64
		WarehouseID       uint64
		TakeTransactionID uint64
		MarkedAt          *time.Time
		EndedAt           *time.Time
	}

	err := db.
		Raw(`SELECT order_id, warehouse_id, take_transaction_id, marked_at, ended_at FROM inventory_ongoing_returns
			WHERE order_id IN (9517098, 9517099)`).
		Scan(&rows).
		Error
	if err != nil {
		t.Fatalf("read the returns on the way: %v", err)
	}

	if len(rows) != 1 || rows[0].OrderID != 9_517_099 || rows[0].WarehouseID != 9_517_203 ||
		rows[0].TakeTransactionID != 9_517_202 || rows[0].MarkedAt == nil || !rows[0].MarkedAt.Equal(marked) ||
		rows[0].EndedAt == nil || !rows[0].EndedAt.Equal(accepted) {
		t.Fatalf("rows = %+v — want order 9517099 alone, marked on the move and ended on the accept", rows)
	}
}

// pushTo POSTs one event to /event/<sub>/push the way Pub/Sub's push does, and requires a 2xx (an ACK).
func pushTo(t *testing.T, mux *http.ServeMux, subscription string, event *eventsv1.Event) {
	t.Helper()

	// The envelope as the publisher writes it — the push route validates it (an aggregate id is required).
	event.AggregateId = event.GetEventId()

	data, err := protojson.Marshal(event)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}

	body, err := json.Marshal(event_source.PushRequest{
		Subscription: "projects/p/subscriptions/" + subscription,
		Message:      event_source.PushMessage{Data: data, MessageID: subscription + "-" + event.GetEventId()},
	})
	if err != nil {
		t.Fatalf("marshal push: %v", err)
	}

	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/event/"+subscription+"/push", strings.NewReader(string(body))))

	if rec.Code/100 != 2 {
		t.Fatalf("push to %s = %d %q, want an ACK", subscription, rec.Code, rec.Body.String())
	}
}
