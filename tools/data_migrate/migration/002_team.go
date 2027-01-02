package migration

import (
	"context"
	"fmt"
	"log/slog"

	"connectrpc.com/connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/old_model"
	"github.com/urfave/cli/v3"
)

// teamTypes maps the old type to the new one. The old root team has no row here: the new system seeds its
// own team 1, and TeamCreate refuses a root team.
var teamTypes = map[string]teamv1.TeamType{
	"admin":     teamv1.TeamType_TEAM_TYPE_ADMIN,
	"warehouse": teamv1.TeamType_TEAM_TYPE_WAREHOUSE,
	"selling":   teamv1.TeamType_TEAM_TYPE_SELLING,
}

// teamsTable is the old system's teams table. A var only so the test can point it at a scratch copy: the test
// database already holds the NEW system's public.teams.
var teamsTable = "public.teams"

// TeamMigrationAction is `data_migrate migrate teams`.
type TeamMigrationAction cli.ActionFunc

func NewTeamMigrationAction(
	migrationDB *database.MigrationDatabase,
	userServiceClient userv1connect.UserServiceClient,
	teamServiceClient teamv1connect.TeamServiceClient,
) TeamMigrationAction {
	db := migrationDB.Old()

	// ctx arrives logged in as root: `migrate`'s Before (RootLogin) did it.
	return func(ctx context.Context, c *cli.Command) error {
		// Root is every migrated team's first Owner: the account this run is logged in as.
		profile, err := userServiceClient.ProfileDetail(ctx, connect.NewRequest(&userv1.ProfileDetailRequest{}))
		if err != nil {
			return fmt.Errorf("reading the root account: %w", err)
		}

		rootID := profile.Msg.GetUser().GetId()

		return san_table_mirroring.TrackTable(ctx, db, teamsTable, func(ctx context.Context, change san_table_mirroring.Change[*old_model.Team]) error {
			// A hard delete in the old system leaves nothing to read; the new team stays.
			if change.Change == san_table_mirroring.ChangeTypeDeleted {
				slog.Info("team removed from the old system, the new one is kept", "id", change.ID)
				return change.Ack(db)
			}

			team := change.Data

			if team.Type == "root" {
				slog.Info("skipping the root team", "code", team.TeamCode)
				return change.Ack(db)
			}

			if team.Deleted {
				slog.Info("skipping deleted team", "code", team.TeamCode)
				return change.Ack(db)
			}

			teamType, ok := teamTypes[team.Type]
			if !ok {
				return fmt.Errorf("team %d (%s): unknown type %q", team.ID, team.TeamCode, team.Type)
			}

			slog.Info("create team", "code", team.TeamCode, "name", team.Name, "type", team.Type)
			_, err := teamServiceClient.TeamCreate(ctx, connect.NewRequest(&teamv1.TeamCreateRequest{
				Type:        teamType,
				Name:        team.Name,
				TeamCode:    team.TeamCode,
				Description: team.Description,
				OwnerUserId: rootID,
			}))
			if err != nil {
				refusal, _ := san_refusal.Of[*teamv1.TeamServiceError](err)
				if taken := refusal.GetCodeTaken(); taken != nil {
					slog.Info("team code already taken, counted as migrated", "code", team.TeamCode, "holder", taken.GetTeamName())
					return change.Ack(db)
				}

				return fmt.Errorf("team %d (%s): %w", team.ID, team.TeamCode, err)
			}

			return change.Ack(db)
		})
	}
}
