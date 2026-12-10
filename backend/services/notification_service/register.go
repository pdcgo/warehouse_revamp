package notification_service

import (
	"net/http"

	"connectrpc.com/connect"

	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1/notificationv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// NewRegister mounts notification_service's NotificationService — the teams' notification feeds
// (the-bell-is-a-teams-notification-feed) — under the shared interceptor chain and reports it for reflection. The write
// is not an RPC: it is the in-process Notify its push handlers call, mounted below as one route per subscription.
func NewRegister(
	mux *http.ServeMux,
	notifications *notification_v1.Service,
	lookups Lookups,
	pushes notification_v1.PushTransport,
	opts connect.HandlerOption,
) san_grpc.RegisterHandler {
	return func() san_grpc.ServiceReflectNames {
		mux.Handle(notificationv1connect.NewNotificationServiceHandler(notifications, opts))

		// THE FAKE PUSH'S RECORD (dev and e2e — the-notifications-are-pushed-through-fcm, *dev and e2e*): mounted only when
		// the fake is the transport, so a deploy pushing through FCM has no such route. Read one device's pushes by its
		// token — notification_v1.FakePushesPath.
		if record, ok := pushes.(http.Handler); ok {
			mux.Handle(notification_v1.FakePushesPath, record)
		}

		// THE LISTENERS — /event/<sub_id>/push, one route per notifying topic (push_handler.go), all to the one handler,
		// which dispatches on the event's variant. Plain HTTP routes, not Connect RPCs, so the roling ACL does not reach
		// them (the-event-webhook-is-open): the broker's door, restricted at the ingress to Pub/Sub's push. Without a
		// route the emulator's pushes 404 and dead-letter — register_test.go pins that every one answers.
		push := event_source.NewMuxPushHandler(NewNotificationPushHandler(notifications, lookups))
		for _, subscription := range Subscriptions {
			mux.Handle("/event/"+subscription+"/push", push)
		}

		return san_grpc.ServiceReflectNames{
			notificationv1connect.NotificationServiceName,
		}
	}
}
