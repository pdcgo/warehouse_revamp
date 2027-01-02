package migration

import (
	"context"
	"fmt"
	"log/slog"

	"connectrpc.com/connect"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
	"github.com/urfave/cli/v3"
)

type UserTeamRole struct {
	Username string
	Key      string // contain cs, admin, system, owner, packer
	TeamCode string
	TeamName string
}

// userTeamRolesQuery is the old system's memberships: one row per user, role key and team. A var only so the
// test can point it at a scratch copy of the old tables.
var userTeamRolesQuery = san_table_mirroring.TrackedQuery{
	Name: "public.user_team_roles",
	Query: `select
	u.username,
	r.key,
	t.team_code,
	t.name as team_name
from user_roles ur
join roles r on r.id = ur.role_id
join users u on u.id = ur.user_id
join teams t on t.id = r.domain_id`,
	IdentifierField: []string{"username", "key", "team_code"},
}

// teamRoles maps an old role key to the new role, by the new team's type (the same key is a different role per
// team type; warehouse_infra's legacyRoleToEnum). A key with no row here is not migrated.
var teamRoles = map[teamv1.TeamType]map[string]role_basev1.Role{
	teamv1.TeamType_TEAM_TYPE_SELLING: {
		"owner": role_basev1.Role_ROLE_SELLING_OWNER,
		"admin": role_basev1.Role_ROLE_SELLING_ADMIN,
		"cs":    role_basev1.Role_ROLE_SELLING_CS,
	},
	teamv1.TeamType_TEAM_TYPE_WAREHOUSE: {
		"owner":  role_basev1.Role_ROLE_WAREHOUSE_OWNER,
		"admin":  role_basev1.Role_ROLE_WAREHOUSE_ADMIN,
		"packer": role_basev1.Role_ROLE_WAREHOUSE_STAFF,
	},
	teamv1.TeamType_TEAM_TYPE_ADMIN: {
		"owner": role_basev1.Role_ROLE_ADMIN_OWNER,
		"admin": role_basev1.Role_ROLE_ADMIN_ADMINISTRATOR,
	},
}

// rootKeys are the old root team's roles. They never migrate: Root is granted only through san, and the new
// system has no team-member System role.
var rootKeys = map[string]bool{"root": true, "system": true}

// roleRank orders a team's roles, so a person the old system gave several roles in one team keeps the highest
// (the new system holds one role per person per team).
func roleRank(role role_basev1.Role) int {
	switch role {
	case role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_ADMIN_OWNER:
		return 3
	case role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_ADMIN_ADMINISTRATOR:
		return 2
	case role_basev1.Role_ROLE_UNSPECIFIED:
		return 0
	default:
		return 1
	}
}

// TeamRoleMigrationAction is `data_migrate migrate team-roles`.
type TeamRoleMigrationAction cli.ActionFunc

func NewTeamRoleMigrationAction(
	migrationDB *database.MigrationDatabase,
	userServiceClient userv1connect.UserServiceClient,
	teamServiceClient teamv1connect.TeamServiceClient,
) TeamRoleMigrationAction {
	db := migrationDB.Old()

	// ctx arrives logged in as root: `migrate`'s Before (RootLogin) did it.
	return func(ctx context.Context, c *cli.Command) error {
		// The usernames `migrate users` set aside: none of them is a new account to give a role to.
		setAside, err := readSetAside(ctx, db)
		if err != nil {
			return err
		}

		// The new teams by code, read once: a role row names its team by code.
		teams := map[string]*teamv1.TeamRowItem{}

		for page := uint32(1); ; page++ {
			res, err := teamServiceClient.TeamList(ctx, connect.NewRequest(&teamv1.TeamListRequest{
				DataRequest: []teamv1.TeamListDataType{teamv1.TeamListDataType_TEAM_LIST_DATA_TYPE_TEAM},
				Page:        &commonv1.CommonPagination{Page: page, Limit: 200},
			}))
			if err != nil {
				return fmt.Errorf("reading the new teams: %w", err)
			}

			for _, item := range res.Msg.GetItems() {
				for _, row := range item.GetTeam().GetMapData() {
					teams[row.GetTeamCode()] = row
				}
			}

			if page >= res.Msg.GetPageInfo().GetTotalPage() {
				break
			}
		}

		query := userTeamRolesQuery

		return san_table_mirroring.TrackWithQuery(ctx, db, &query, func(ctx context.Context, change san_table_mirroring.Change[*UserTeamRole]) error {
			// A role the old system took away: the new membership stays.
			if change.Change == san_table_mirroring.ChangeTypeDeleted {
				slog.Info("role removed in the old system, the new membership is kept", "key", change.Key)
				return change.Ack(db)
			}

			row := change.Data

			if rootKeys[row.Key] {
				slog.Info("skipping a root team role", "username", row.Username, "key", row.Key, "team", row.TeamCode)
				return change.Ack(db)
			}

			// Not acked, so the next run tries again: run `migrate teams` first.
			team := teams[row.TeamCode]
			if team == nil {
				slog.Warn("team not in the new system yet", "team", row.TeamCode, "username", row.Username)
				return nil
			}

			// Not acked: a key gains a row in teamRoles, and the next run migrates it.
			role, ok := teamRoles[team.GetType()][row.Key]
			if !ok {
				slog.Warn("role key has no new role in this team type", "key", row.Key, "type", team.GetType(), "team", row.TeamCode, "username", row.Username)
				return nil
			}

			// Not acked, as in `migrate users`: renamed in the old system, the next run takes it.
			if why, ok := setAside[row.Username]; ok {
				slog.Warn("username set aside, its role is not given", "username", row.Username, "team", row.TeamCode, "why", why)
				return nil
			}

			// The person, and the role they already hold in the team.
			username := newUsername(row.Username)

			found, err := userServiceClient.SearchUser(ctx, connect.NewRequest(&userv1.SearchUserRequest{
				Q:      username,
				Limit:  20,
				TeamId: team.GetId(),
			}))
			if err != nil {
				return fmt.Errorf("finding %s: %w", username, err)
			}

			var userID uint64

			for _, user := range found.Msg.GetUsers() {
				if user.GetUsername() == username {
					userID = user.GetId()
				}
			}

			// Not acked, so the next run tries again: run `migrate users` first (a suspended account is never found).
			if userID == 0 {
				// Root's search also matches any part of a name, oldest first, 20 at most: the exact username can be
				// past them.
				if len(found.Msg.GetUsers()) == 20 {
					slog.Warn("over 20 people match this username and it is not among the first 20", "username", username, "team", row.TeamCode)
					return nil
				}

				slog.Warn("user not in the new system yet", "username", username, "team", row.TeamCode)
				return nil
			}

			current := found.Msg.GetRolesInTeam()[userID]
			if roleRank(current) >= roleRank(role) {
				slog.Info("already holds this role or a higher one", "username", username, "team", row.TeamCode, "role", current)
				return change.Ack(db)
			}

			slog.Info("add team role", "username", username, "team", row.TeamCode, "role", role)
			_, err = userServiceClient.TeamUserUpdate(ctx, connect.NewRequest(&userv1.TeamUserUpdateRequest{
				TeamId: team.GetId(),
				Action: &userv1.TeamUserUpdateRequest_Add{
					Add: &userv1.AddTeamUser{UserId: userID, Role: role},
				},
			}))
			if err != nil {
				return fmt.Errorf("adding %s to %s as %v: %w", username, row.TeamCode, role, err)
			}

			return change.Ack(db)
		})
	}
}
