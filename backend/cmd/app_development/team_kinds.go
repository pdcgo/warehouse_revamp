package main

import (
	"context"
	"sync"

	"gorm.io/gorm"

	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
)

// teamKinds answers what other services ask about a team they do not own, from its TYPE — a local read of
// team_service's `teams.type`, as the composition root reads across services; writes go through the owner's RPC:
//
//   - the interceptor's questions: is it a warehouse or a selling team, the kinds the admin team monitors
//     (the-admin-team-monitors-all-and-manages-its-own) — Monitorable; is it a selling team, the one kind whose
//     suppliers the admin team writes (the-admin-team-manages-every-teams-suppliers) — Selling;
//   - app_service's: which apps does the scoped team see (root-publishes-apps-and-the-teams-download-them) — TeamType.
//
// A team's type never changes (a-team-has-exactly-one-type), so an answer is kept for the life of the process, and ONE
// reader serves both questions (wire binds it to each), so a team's type is read once. Monitorable is asked only for a
// call that is otherwise a monitor's, so a member's call never pays for it.
type teamKinds struct {
	db    *gorm.DB
	known sync.Map // team id → its type, as `teams.type` holds it
}

func NewTeamKinds(db *gorm.DB) *teamKinds {
	return &teamKinds{db: db}
}

func (k *teamKinds) Monitorable(ctx context.Context, teamID uint64) (bool, error) {
	kind, err := k.kind(ctx, teamID)
	if err != nil {
		return false, err
	}

	return kind == "warehouse" || kind == "selling", nil
}

// Selling is the interceptor's step 8c: the admin team writes a supplier in a selling team only. An unknown team is no
// selling team.
func (k *teamKinds) Selling(ctx context.Context, teamID uint64) (bool, error) {
	kind, err := k.kind(ctx, teamID)
	if err != nil {
		return false, err
	}

	return kind == "selling", nil
}

// TeamType answers app_service's TeamTypes: the team's type, TEAM_TYPE_UNSPECIFIED for a team that does not exist.
func (k *teamKinds) TeamType(ctx context.Context, teamID uint64) (teamv1.TeamType, error) {
	kind, err := k.kind(ctx, teamID)
	if err != nil {
		return teamv1.TeamType_TEAM_TYPE_UNSPECIFIED, err
	}

	switch kind {
	case "root":
		return teamv1.TeamType_TEAM_TYPE_ROOT, nil
	case "admin":
		return teamv1.TeamType_TEAM_TYPE_ADMIN, nil
	case "warehouse":
		return teamv1.TeamType_TEAM_TYPE_WAREHOUSE, nil
	case "selling":
		return teamv1.TeamType_TEAM_TYPE_SELLING, nil
	}

	return teamv1.TeamType_TEAM_TYPE_UNSPECIFIED, nil
}

// kind is the team's `teams.type`; "" for a team that does not exist.
func (k *teamKinds) kind(ctx context.Context, teamID uint64) (string, error) {
	if known, ok := k.known.Load(teamID); ok {
		return known.(string), nil
	}

	var types []string

	err := k.db.WithContext(ctx).
		Table("teams").
		Where("id = ?", teamID).
		Limit(1).
		Pluck("type", &types).
		Error
	if err != nil {
		return "", err
	}

	// An unknown team has no type, and is not remembered — it may be created a moment later.
	if len(types) == 0 {
		return "", nil
	}

	k.known.Store(teamID, types[0])

	return types[0], nil
}
