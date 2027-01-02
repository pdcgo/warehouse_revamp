package migration

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
)

// newSystem is the new system's teams and members as TeamList, SearchUser and TeamUserUpdate see them.
type newSystem struct {
	teamv1connect.UnimplementedTeamServiceHandler
	userv1connect.UnimplementedUserServiceHandler

	mu      sync.Mutex
	teams   map[uint64]*teamv1.TeamRowItem
	users   map[uint64]string                      // id → username
	members map[uint64]map[uint64]role_basev1.Role // team → user → role
	adds    []string
}

func (n *newSystem) TeamList(
	_ context.Context,
	_ *connect.Request[teamv1.TeamListRequest],
) (*connect.Response[teamv1.TeamListResponse], error) {
	return connect.NewResponse(&teamv1.TeamListResponse{
		Items:    []*teamv1.TeamListResponseItem{{D: &teamv1.TeamListResponseItem_Team{Team: &teamv1.TeamRowMapItem{MapData: n.teams}}}},
		PageInfo: &commonv1.PageInfo{CurrentPage: 1, TotalPage: 1},
	}), nil
}

func (n *newSystem) SearchUser(
	_ context.Context,
	req *connect.Request[userv1.SearchUserRequest],
) (*connect.Response[userv1.SearchUserResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	res := &userv1.SearchUserResponse{RolesInTeam: map[uint64]role_basev1.Role{}}

	for id, username := range n.users {
		if strings.Contains(username, req.Msg.GetQ()) {
			res.Users = append(res.Users, &userv1.PublicUser{Id: id, Username: username})

			if role, ok := n.members[req.Msg.GetTeamId()][id]; ok {
				res.RolesInTeam[id] = role
			}
		}
	}

	return connect.NewResponse(res), nil
}

func (n *newSystem) TeamUserUpdate(
	_ context.Context,
	req *connect.Request[userv1.TeamUserUpdateRequest],
) (*connect.Response[userv1.TeamUserUpdateResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	add := req.Msg.GetAdd()
	if n.members[req.Msg.GetTeamId()] == nil {
		n.members[req.Msg.GetTeamId()] = map[uint64]role_basev1.Role{}
	}

	n.members[req.Msg.GetTeamId()][add.GetUserId()] = add.GetRole()
	n.adds = append(n.adds, n.users[add.GetUserId()]+"@"+n.teams[req.Msg.GetTeamId()].GetTeamCode()+"="+add.GetRole().String())

	return connect.NewResponse(&userv1.TeamUserUpdateResponse{}), nil
}

// Each old role becomes the member's new role in the new team, the highest when the old system gave several;
// root roles are skipped; a team, a user or a key the new system cannot place is left for the next run.
func TestMigrateTeamRoles(t *testing.T) {
	db := san_testdb.Pool(t)

	buf := make([]byte, 5)
	_, _ = rand.Read(buf)
	schema := "dmt_" + hex.EncodeToString(buf)

	t.Cleanup(func() {
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + ` CASCADE`)
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + `_track CASCADE`)
	})

	for _, sql := range []string{
		`CREATE SCHEMA ` + schema,
		`CREATE TABLE ` + schema + `.users (id bigint PRIMARY KEY, username text)`,
		`CREATE TABLE ` + schema + `.teams (id bigint PRIMARY KEY, team_code text, name text)`,
		`CREATE TABLE ` + schema + `.roles (id bigint PRIMARY KEY, key text, domain_id bigint)`,
		`CREATE TABLE ` + schema + `.user_roles (user_id bigint, role_id bigint)`,
		`INSERT INTO ` + schema + `.users VALUES (1, 'adminsuper'), (2, 'Heri_S'), (3, 'budi'), (4, 'ani'), (5, 'nobody'),
			(6, 'Siti'), (7, 'siti')`,
		`INSERT INTO ` + schema + `.teams VALUES (1, 'Root', 'Root'), (2, 'S1', 'Toko Satu'), (3, 'W1', 'Gudang'), (4, 'GONE', 'Not migrated')`,
		`INSERT INTO ` + schema + `.roles VALUES
			(1, 'root', 1),
			(2, 'owner', 2), (3, 'admin', 2), (4, 'cs', 2), (5, 'packer', 2),
			(6, 'admin', 3), (7, 'packer', 3),
			(8, 'cs', 4)`,
		`INSERT INTO ` + schema + `.user_roles VALUES
			(1, 1),
			(2, 3), (2, 2),
			(3, 6), (3, 7),
			(4, 4), (4, 5), (4, 8),
			(5, 4),
			(6, 4), (7, 4)`,
	} {
		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	query := userTeamRolesQuery
	userTeamRolesQuery = san_table_mirroring.TrackedQuery{
		Name:            schema + ".user_team_roles",
		Query:           strings.NewReplacer(" user_roles ", " "+schema+".user_roles ", " roles ", " "+schema+".roles ", " users ", " "+schema+".users ", " teams ", " "+schema+".teams ").Replace(query.Query),
		IdentifierField: query.IdentifierField,
	}
	t.Cleanup(func() { userTeamRolesQuery = query })

	usersTable = schema + ".users"
	t.Cleanup(func() { usersTable = "public.users" })

	sys := &newSystem{
		teams: map[uint64]*teamv1.TeamRowItem{
			1:  {Id: 1, TeamCode: "ROOT", Type: teamv1.TeamType_TEAM_TYPE_ROOT},
			10: {Id: 10, TeamCode: "S1", Type: teamv1.TeamType_TEAM_TYPE_SELLING},
			11: {Id: 11, TeamCode: "W1", Type: teamv1.TeamType_TEAM_TYPE_WAREHOUSE},
		},
		users:   map[uint64]string{1: "root", 20: "heri_s", 21: "budi", 22: "ani", 23: "siti"},
		members: map[uint64]map[uint64]role_basev1.Role{},
	}

	mux := http.NewServeMux()
	mux.Handle(teamv1connect.NewTeamServiceHandler(sys))
	mux.Handle(userv1connect.NewUserServiceHandler(sys))

	server := httptest.NewServer(mux)
	defer server.Close()

	migrate := NewTeamRoleMigrationAction(&database.MigrationDatabase{OldDB: db},
		userv1connect.NewUserServiceClient(server.Client(), server.URL),
		teamv1connect.NewTeamServiceClient(server.Client(), server.URL))

	err := migrate(context.Background(), &cli.Command{})
	if err != nil {
		t.Fatalf("first run: %v", err)
	}

	// heri_s: admin, then owner → owner. budi: admin, then packer → admin stays. ani: cs in S1; packer in a selling
	// team has no new role; GONE is not migrated. nobody is not a new user.
	wantAdds := []string{
		"ani@S1=ROLE_SELLING_CS",
		"budi@W1=ROLE_WAREHOUSE_ADMIN",
		"heri_s@S1=ROLE_SELLING_ADMIN",
		"heri_s@S1=ROLE_SELLING_OWNER",
	}

	// Rows arrive in identifier order (username, key, team_code); across users that order follows the collation,
	// within one user's team it is admin before owner and admin before packer.
	got := slices.Clone(sys.adds)
	slices.Sort(got)

	if strings.Join(got, " ") != strings.Join(wantAdds, " ") {
		t.Errorf("adds\n got %v\nwant %v", sys.adds, wantAdds)
	}

	if sys.members[10][20] != role_basev1.Role_ROLE_SELLING_OWNER || sys.members[11][21] != role_basev1.Role_ROLE_WAREHOUSE_ADMIN {
		t.Errorf("final roles: heri_s in S1 %v (want owner), budi in W1 %v (want admin)", sys.members[10][20], sys.members[11][21])
	}

	var acked int64

	err = db.Raw(`SELECT count(*) FROM ` + schema + `_track.user_team_roles_view_track`).Scan(&acked).Error
	if err != nil {
		t.Fatal(err)
	}

	// 11 rows: the root role, heri_s ×2, budi ×2 and ani's cs are acked; ani's packer, ani in GONE, nobody, and Siti
	// and siti — set aside, both becoming siti, so neither lands on the new siti — wait.
	if acked != 6 {
		t.Errorf("%d rows acknowledged, want 6", acked)
	}

	err = migrate(context.Background(), &cli.Command{})
	if err != nil {
		t.Fatalf("second run: %v", err)
	}

	if len(sys.adds) != len(wantAdds) {
		t.Errorf("second run added %v, want nothing new", sys.adds[len(wantAdds):])
	}
}
