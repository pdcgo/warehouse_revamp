package notification_v1_test

import (
	"context"
	"errors"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// refusalOf is the NotificationServiceError a refusal carries as its detail
// (each-service-declares-its-refusals-as-one-error-oneof) — the case the screen says. It fails the test when the error
// carries none.
func refusalOf(t *testing.T, err error) *notificationv1.NotificationServiceError {
	t.Helper()

	var connectErr *connect.Error
	if !errors.As(err, &connectErr) {
		t.Fatalf("%v is not a Connect error", err)
	}

	for _, detail := range connectErr.Details() {
		msg, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		typed, ok := msg.(*notificationv1.NotificationServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no NotificationServiceError detail", err)

	return nil
}

// Every refusal of NotificationService (refusals.go — Notify's one today): today's Connect code, today's English
// sentence BYTE FOR BYTE as the message, its sentinel still answering errors.Is, and its case with its fields. A case of
// the proto with no row here fails.
func TestNotificationRefusals(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	noKind := restockTo("restock-created:46", warehouseB, 46, at(1))
	noKind.Kind = 0

	_, invalid := w.svc.Notify(context.Background(), []notification_v1.NewNotification{noKind})

	cases := []struct {
		name     string
		err      error
		code     connect.Code
		sentence string
		sentinel error
		want     *notificationv1.NotificationServiceError
	}{
		{"notification_invalid", invalid, connect.CodeInvalidArgument,
			`a notification needs an event id, a receiving team, a kind, a record, an acting team and a time (event "restock-created:46", team 9331003)`,
			notification_v1.ErrNotificationInvalid,
			&notificationv1.NotificationServiceError{Err: &notificationv1.NotificationServiceError_NotificationInvalid{
				NotificationInvalid: &notificationv1.NotificationInvalidError{EventId: "restock-created:46", TeamId: 9_331_003},
			}}},
	}

	seen := map[string]bool{}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var connectErr *connect.Error
			if !errors.As(c.err, &connectErr) {
				t.Fatalf("%v is not a Connect error", c.err)
			}

			if connectErr.Code() != c.code {
				t.Errorf("code %v, want %v", connectErr.Code(), c.code)
			}

			if connectErr.Message() != c.sentence {
				t.Errorf("sentence changed:\n got %q\nwant %q", connectErr.Message(), c.sentence)
			}

			if !errors.Is(c.err, c.sentinel) {
				t.Errorf("errors.Is(%v, %v) = false — the sentinel no longer answers", c.err, c.sentinel)
			}

			if got := refusalOf(t, c.err); !proto.Equal(got, c.want) {
				t.Errorf("detail %v, want %v", got, c.want)
			}
		})

		seen[c.name] = true
	}

	oneof := (&notificationv1.NotificationServiceError{}).ProtoReflect().Descriptor().Oneofs().ByName("err")
	for i := 0; i < oneof.Fields().Len(); i++ {
		name := string(oneof.Fields().Get(i).Name())
		if !seen[name] {
			t.Errorf("NotificationServiceError.%s has no row here", name)
		}
	}
}
