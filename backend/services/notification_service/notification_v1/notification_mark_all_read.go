package notification_v1

import (
	"context"

	"connectrpc.com/connect"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
)

// markAllReadSQL stores the team's COMMITTED head as the caller's read-through mark — never moving it back. One
// statement, so it reads the head as of its own start: an item whose write has not committed yet is numbered past that
// head (its write holds the head row until it commits — Notify), so it stays unread. No lock here: the mark waits for no
// write and no write waits for it. No head row (the team was never notified) writes nothing — there is nothing to mark.
// Its parameters: person, team.
const markAllReadSQL = `INSERT INTO notification_read_marks (team_id, user_id, read_through_seq, updated_at)
	SELECT h.team_id, ?, h.last_seq, now() FROM notification_heads h
	WHERE h.team_id = ?
	ON CONFLICT (team_id, user_id) DO UPDATE
	SET read_through_seq = GREATEST(notification_read_marks.read_through_seq, EXCLUDED.read_through_seq),
	    updated_at = EXCLUDED.updated_at`

// NotificationMarkAllRead is Tandai semua dibaca, for the CALLER only: every item the team has when it runs reads as
// read; an item still being written at that instant stays unread — the mark never reaches an item that did not exist
// yet (the decision's ⚠ line). Idempotent.
func (s *Service) NotificationMarkAllRead(
	ctx context.Context,
	req *connect.Request[notificationv1.NotificationMarkAllReadRequest],
) (*connect.Response[notificationv1.NotificationMarkAllReadResponse], error) {
	userID, err := callerID(ctx)
	if err != nil {
		return nil, err
	}

	err = s.db.
		WithContext(ctx).
		Exec(markAllReadSQL, userID, req.Msg.GetTeamId()).
		Error
	if err != nil {
		return nil, internal(err)
	}

	return connect.NewResponse(&notificationv1.NotificationMarkAllReadResponse{}), nil
}
