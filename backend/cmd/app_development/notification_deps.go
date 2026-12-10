package main

import (
	"context"
	"time"

	"gorm.io/gorm"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// notification_service's one outside question (the-bell-is-a-teams-notification-feed, *a new member*): since when is a
// person a member of a team — the team's items from before they joined read as read, and a person who holds no role in
// it (Root acting inside it, the admin team's monitor) reads every item as read.
//
// Answered in-process from user_service's own membership row — `user_team_roles.created_at`, written when the person was
// added and kept across a role change (TeamUserUpdate updates the row in place); a removal deletes the row, so a person
// added again counts from the new add. A local read, as teamKinds reads `teams`: reads cross services at the
// composition root, writes go through the owner's RPC.
type notificationMembers struct {
	db *gorm.DB
}

func NewNotificationMembers(db *gorm.DB) notification_v1.Members {
	return &notificationMembers{db: db}
}

// MemberSince answers the person's membership start in the team; member=false when they hold no role there.
//
// Find, NOT First — as the role resolver reads the same table: no row is the ordinary answer for Root acting in a team.
func (m *notificationMembers) MemberSince(ctx context.Context, teamID, userID uint64) (time.Time, bool, error) {
	var since []time.Time

	err := m.db.
		WithContext(ctx).
		Table("user_team_roles").
		Where("team_id = ? AND user_id = ? AND role <> ?", teamID, userID, int32(role_basev1.Role_ROLE_UNSPECIFIED)).
		Limit(1).
		Pluck("created_at", &since).
		Error
	if err != nil {
		return time.Time{}, false, err
	}

	if len(since) == 0 {
		return time.Time{}, false, nil
	}

	return since[0], true, nil
}

// ── The push (the-notifications-are-pushed-through-fcm) ────────────────────────────────────────────

// notificationPushTeams answers the push's two outside questions: the receiving team's members — every person holding
// a role in it, from user_service's own membership rows, as MemberSince reads them — and its name now, through the
// TeamByIds reader the item's frozen names use (NewNotificationTeamNamer).
type notificationPushTeams struct {
	db    *gorm.DB
	names notification_service.TeamNamer
}

func NewNotificationPushTeams(db *gorm.DB, names notification_service.TeamNamer) notification_v1.PushTeams {
	return &notificationPushTeams{db: db, names: names}
}

// TeamMembers answers each person holding any role in the team, once — read when the push starts, so a member removed
// after that is not told of a later item.
func (p *notificationPushTeams) TeamMembers(ctx context.Context, teamID uint64) ([]uint64, error) {
	var ids []uint64

	err := p.db.
		WithContext(ctx).
		Table("user_team_roles").
		Where("team_id = ? AND role <> ?", teamID, int32(role_basev1.Role_ROLE_UNSPECIFIED)).
		Distinct("user_id").
		Pluck("user_id", &ids).
		Error
	if err != nil {
		return nil, err
	}

	return ids, nil
}

// TeamName answers the team's name now — "" for a team that no longer exists.
func (p *notificationPushTeams) TeamName(ctx context.Context, teamID uint64) (string, error) {
	names, err := p.names.TeamNames(ctx, []uint64{teamID})
	if err != nil {
		return "", err
	}

	return names[teamID], nil
}

// NewNotificationPushTransport is how a push leaves this server: FCM when the deploy names its Firebase project
// (FIREBASE_PROJECT_ID, on the runtime's Google credentials), else the FAKE — dev and e2e — which sends nothing, logs
// each push and keeps it readable at /dev/notification-pushes (mounted by notification_service's register only then).
func NewNotificationPushTransport(cfg *Config) (notification_v1.PushTransport, error) {
	if cfg.FirebaseProjectID == "" {
		return notification_v1.NewFakePushTransport(), nil
	}

	return notification_v1.NewFcmPushTransport(context.Background(), cfg.FirebaseProjectID)
}
