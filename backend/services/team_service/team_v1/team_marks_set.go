package team_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
)

// THE TEAM MARKS (an-administrator-marks-a-team-prioritas, a-research-team-marks-its-research-products): Root and the
// Administrator mark a SELLING team Prioritas — its whole catalogue is priority — or turn it into a research team, whose
// products alone can be marked Riset. Each mark has its own call, and neither is in TeamInfoUpdate or TeamUpdate: those
// take a team's own Owner, and a team must not grant itself a mark. Who may call is the request's policy (Root and the
// Administrator, unscoped — evaluated in the root team, as TeamDelete); this file holds the rest of the rule.

// errNotASellingTeam refuses a mark on a warehouse, admin or the root team: none owns a product to mark.
var errNotASellingTeam = errors.New("only a selling team can carry this mark — it owns the products the mark is about")

// TeamPrioritySet implements [teamv1connect.TeamServiceHandler].
func (s *Service) TeamPrioritySet(
	ctx context.Context,
	req *connect.Request[teamv1.TeamPrioritySetRequest],
) (*connect.Response[teamv1.TeamPrioritySetResponse], error) {
	team, changed, err := s.setTeamMark(ctx, req.Msg.GetTeamId(), "priority_product", req.Msg.GetPriority())
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&teamv1.TeamPrioritySetResponse{Team: teamToProto(team), Changed: changed}), nil
}

// TeamResearchSet implements [teamv1connect.TeamServiceHandler]. The team's products' own Riset marks are product_service's
// and are never touched here: switched off, they stay stored and none reads as Riset; switched back on, they read again.
func (s *Service) TeamResearchSet(
	ctx context.Context,
	req *connect.Request[teamv1.TeamResearchSetRequest],
) (*connect.Response[teamv1.TeamResearchSetResponse], error) {
	team, changed, err := s.setTeamMark(ctx, req.Msg.GetTeamId(), "research", req.Msg.GetResearch())
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&teamv1.TeamResearchSetResponse{Team: teamToProto(team), Changed: changed}), nil
}

// setTeamMark sets one mark column of a live selling team to `on`, and says whether it changed. `column` is one of the
// two mark columns, never caller text.
//
// The write is conditional — `WHERE <column> <> on` — so the mark the team has already writes nothing (its updated_at
// stays), and of two calls racing to the same value exactly one reports `changed`: Postgres re-checks the condition on
// the row the first one committed. A change moves updated_at, as every team edit does (the audit stamp teams carry).
func (s *Service) setTeamMark(
	ctx context.Context,
	teamID uint64,
	column string,
	on bool,
) (*team_service_models.Team, bool, error) {
	var (
		team    team_service_models.Team
		changed bool
	)

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		found, err := liveTeam(tx, teamID, &team)
		if err != nil {
			return err
		}

		if !found {
			return errTeamMissing
		}

		if team.Type != typeSelling {
			return errNotASellingTeam
		}

		result := tx.
			Model(&team_service_models.Team{}).
			Where("id = ? AND deleted = ?", teamID, false).
			Where(column+" <> ?", on).
			Updates(withUpdatedAt(map[string]any{column: on}))
		if result.Error != nil {
			return result.Error
		}

		changed = result.RowsAffected > 0

		return tx.
			Where("id = ?", teamID).
			First(&team).
			Error
	})
	if err != nil {
		switch {
		case errors.Is(err, errTeamMissing):
			return nil, false, notFound()
		case errors.Is(err, errNotASellingTeam):
			return nil, false, connect.NewError(connect.CodeFailedPrecondition, err)
		}

		return nil, false, dbError(err)
	}

	return &team, changed, nil
}

// liveTeam reads a non-deleted team into `team`; false when there is none. `.Find`, never `.First`: an unknown id is an
// answer here, not an error.
func liveTeam(tx *gorm.DB, teamID uint64, team *team_service_models.Team) (bool, error) {
	result := tx.
		Where("id = ? AND deleted = ?", teamID, false).
		Limit(1).
		Find(team)
	if result.Error != nil {
		return false, result.Error
	}

	return result.RowsAffected > 0, nil
}
