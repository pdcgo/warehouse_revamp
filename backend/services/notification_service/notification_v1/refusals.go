package notification_v1

import (
	"fmt"

	"connectrpc.com/connect"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW NotificationService REFUSES — one helper per NotificationServiceError case
// (each-service-declares-its-refusals-as-one-error-oneof; docs/faq/contract.md#how-does-a-service-refuse-a-request).
// Each keeps the Connect code and the English sentence the refusal had before, and adds its case as the error's detail;
// the frontend says it from `serviceError.notification.<case>`. A refusal sent any other way fails san_refusal's guard
// test.

func refuse(code connect.Code, sentence error, err *notificationv1.NotificationServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// notificationInvalid is Notify refusing `item` — missing its event id, receiving team, kind, record, acting team or
// time. errors.Is(err, errNotificationInvalid) still answers through the Connect error.
func notificationInvalid(item NewNotification) error {
	sentence := fmt.Errorf("%w (event %q, team %d)", errNotificationInvalid, item.EventID, item.TeamID)

	return refuse(connect.CodeInvalidArgument, sentence, &notificationv1.NotificationServiceError{
		Err: &notificationv1.NotificationServiceError_NotificationInvalid{
			NotificationInvalid: &notificationv1.NotificationInvalidError{EventId: item.EventID, TeamId: item.TeamID},
		},
	})
}
