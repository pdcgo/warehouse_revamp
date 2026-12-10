package notification_v1

import (
	"context"

	"connectrpc.com/connect"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
)

// markReadSQL writes the caller's read row for each named item OF THE TEAM — an id that is not one of its items
// (another team's, one already swept) matches nothing and is never written. ON CONFLICT: an item already read stays
// read, so the mark is idempotent. Its parameters: person, team, ids.
const markReadSQL = `INSERT INTO notification_reads (notification_id, user_id)
	SELECT n.id, ? FROM notifications n
	WHERE n.team_id = ? AND n.id IN ?
	ON CONFLICT (notification_id, user_id) DO NOTHING`

// markReadTries: a second try when the sweep deleted a named item between the statement's read and its write (the read
// row's foreign key refuses it) — the retry's snapshot no longer sees the item, so it is skipped like any other id.
const markReadTries = 2

// NotificationMarkRead marks items read for the CALLER only (the tap on an item) — one member's read never clears it for
// the others. Idempotent. An id that is not one of THIS team's items is skipped, never written, and never refuses the
// batch — as a batch of orders moves what it can (OrderStatusChange).
func (s *Service) NotificationMarkRead(
	ctx context.Context,
	req *connect.Request[notificationv1.NotificationMarkReadRequest],
) (*connect.Response[notificationv1.NotificationMarkReadResponse], error) {
	userID, err := callerID(ctx)
	if err != nil {
		return nil, err
	}

	for try := 1; try <= markReadTries; try++ {
		err = s.db.
			WithContext(ctx).
			Exec(markReadSQL, userID, req.Msg.GetTeamId(), req.Msg.GetNotificationIds()).
			Error
		if err == nil || !isForeignKeyViolation(err) {
			break
		}
	}

	if err != nil {
		return nil, internal(err)
	}

	return connect.NewResponse(&notificationv1.NotificationMarkReadResponse{}), nil
}
