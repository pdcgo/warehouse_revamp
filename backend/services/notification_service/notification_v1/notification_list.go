package notification_v1

import (
	"context"

	"connectrpc.com/connect"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
)

// listPageSQL is one page of the team's feed, newest first, each item's `read` decided for the caller in the same
// statement: it happened before they joined, or their Tandai semua dibaca mark covers its number, or they marked it.
// Its parameters: since, team + person (the mark), person (the read row), team, limit, offset.
const listPageSQL = `SELECT n.id, n.kind, n.record_id, n.actor_team_id, n.actor_team_name, n.other_team_id,
		n.other_team_name, n.occurred_at,
		(n.occurred_at < ? OR n.seq <= ` + readThroughSQL + ` OR ` + readRowSQL + `) AS read
	FROM notifications n
	WHERE n.team_id = ?
	ORDER BY n.occurred_at DESC, n.id DESC
	LIMIT ? OFFSET ?`

// listPageAllReadSQL is the same page for a caller who is not a member of the team: every item reads as read, and no
// read state is looked up.
const listPageAllReadSQL = `SELECT n.id, n.kind, n.record_id, n.actor_team_id, n.actor_team_name, n.other_team_id,
		n.other_team_name, n.occurred_at, TRUE AS read
	FROM notifications n
	WHERE n.team_id = ?
	ORDER BY n.occurred_at DESC, n.id DESC
	LIMIT ? OFFSET ?`

// NotificationList pages the team's notifications, newest first (by when the act happened, then the newest written),
// each read or unread for the CALLER (the-bell-is-a-teams-notification-feed). A caller who is not a member of the team
// — Root acting inside it, the admin team's monitor — reads every item as read.
func (s *Service) NotificationList(
	ctx context.Context,
	req *connect.Request[notificationv1.NotificationListRequest],
) (*connect.Response[notificationv1.NotificationListResponse], error) {
	teamID := req.Msg.GetTeamId()
	page := req.Msg.GetPage()

	who, err := s.readerOf(ctx, teamID)
	if err != nil {
		return nil, err
	}

	db := s.db.WithContext(ctx)

	var total int64

	err = db.
		Table("notifications").
		Where("team_id = ?", teamID).
		Count(&total).
		Error
	if err != nil {
		return nil, internal(err)
	}

	rows := []*itemRow{}

	if total > 0 {
		query := db.Raw(listPageAllReadSQL, teamID, page.GetLimit(), pageOffset(page))
		if who.member {
			query = db.Raw(listPageSQL, who.since, teamID, who.userID, who.userID, teamID, page.GetLimit(), pageOffset(page))
		}

		err = query.
			Scan(&rows).
			Error
		if err != nil {
			return nil, internal(err)
		}
	}

	items := make([]*notificationv1.Notification, 0, len(rows))
	for _, row := range rows {
		items = append(items, itemToProto(row))
	}

	return connect.NewResponse(&notificationv1.NotificationListResponse{
		Items:    items,
		PageInfo: pageInfo(page, total),
	}), nil
}
