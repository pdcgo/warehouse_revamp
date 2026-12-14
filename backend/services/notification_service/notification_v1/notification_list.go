package notification_v1

import (
	"context"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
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

// listUnreadPageSQL is one page of the items the CALLER has not read — the Notifikasi page's *Belum dibaca*
// (notifications-open-from-a-menu-item-and-their-page): the unread count's own conditions (unreadCountSQL), so the page,
// its total and the menu's figure can never disagree; newest first, as the whole feed. Its parameters: team, team +
// person (the mark), since, person (the read row), limit, offset.
const listUnreadPageSQL = `SELECT n.id, n.kind, n.record_id, n.actor_team_id, n.actor_team_name, n.other_team_id,
		n.other_team_name, n.occurred_at, FALSE AS read
	FROM notifications n
	WHERE n.team_id = ?
	  AND n.seq > ` + readThroughSQL + `
	  AND n.occurred_at >= ?
	  AND NOT ` + readRowSQL + `
	ORDER BY n.occurred_at DESC, n.id DESC
	LIMIT ? OFFSET ?`

// NotificationList pages the team's notifications, newest first (by when the act happened, then the newest written),
// each read or unread for the CALLER (the-bell-is-a-teams-notification-feed). A caller who is not a member of the team
// — Root acting inside it, the admin team's monitor — reads every item as read.
//
// `unread_only` pages the caller's unread alone (the Notifikasi page's *Belum dibaca*) — none for a non-member.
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

	if req.Msg.GetUnreadOnly() {
		return s.listUnread(ctx, who, teamID, page)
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

// listUnread is `unread_only`'s page: the caller's unread, counted by the unread count's own statement. A non-member
// has none (every item reads as read for them), so nothing is asked of the database.
func (s *Service) listUnread(
	ctx context.Context,
	who reader,
	teamID uint64,
	page *commonv1.CommonPagination,
) (*connect.Response[notificationv1.NotificationListResponse], error) {
	items := []*notificationv1.Notification{}

	if !who.member {
		return connect.NewResponse(&notificationv1.NotificationListResponse{
			Items:    items,
			PageInfo: pageInfo(page, 0),
		}), nil
	}

	db := s.db.WithContext(ctx)

	var total int64

	err := db.
		Raw(unreadCountSQL, teamID, teamID, who.userID, who.since, who.userID).
		Scan(&total).
		Error
	if err != nil {
		return nil, internal(err)
	}

	rows := []*itemRow{}

	if total > 0 {
		err = db.
			Raw(listUnreadPageSQL, teamID, teamID, who.userID, who.since, who.userID, page.GetLimit(), pageOffset(page)).
			Scan(&rows).
			Error
		if err != nil {
			return nil, internal(err)
		}
	}

	for _, row := range rows {
		items = append(items, itemToProto(row))
	}

	return connect.NewResponse(&notificationv1.NotificationListResponse{
		Items:    items,
		PageInfo: pageInfo(page, total),
	}), nil
}
