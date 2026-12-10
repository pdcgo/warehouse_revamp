package notification_v1

import (
	"context"

	"connectrpc.com/connect"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
)

// unreadCountSQL counts the team's items the person has NOT read: numbered past their Tandai semua dibaca mark, happened
// since they joined, and not marked one by one. Its parameters: team, team + person (the mark), since, person.
const unreadCountSQL = `SELECT count(*) FROM notifications n
	WHERE n.team_id = ?
	  AND n.seq > ` + readThroughSQL + `
	  AND n.occurred_at >= ?
	  AND NOT ` + readRowSQL

// NotificationUnreadCount is the bell's figure: how many of the team's items the CALLER has not read — exact. 0 for a
// caller who is not a member of the team (Root acting inside it, the admin team's monitor): every item reads as read.
func (s *Service) NotificationUnreadCount(
	ctx context.Context,
	req *connect.Request[notificationv1.NotificationUnreadCountRequest],
) (*connect.Response[notificationv1.NotificationUnreadCountResponse], error) {
	teamID := req.Msg.GetTeamId()

	who, err := s.readerOf(ctx, teamID)
	if err != nil {
		return nil, err
	}

	if !who.member {
		return connect.NewResponse(&notificationv1.NotificationUnreadCountResponse{Count: 0}), nil
	}

	var count int64

	err = s.db.
		WithContext(ctx).
		Raw(unreadCountSQL, teamID, teamID, who.userID, who.since, who.userID).
		Scan(&count).
		Error
	if err != nil {
		return nil, internal(err)
	}

	return connect.NewResponse(&notificationv1.NotificationUnreadCountResponse{Count: uint64(count)}), nil
}
