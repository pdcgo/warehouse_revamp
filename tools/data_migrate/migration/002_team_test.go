package migration

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"
	"google.golang.org/protobuf/types/known/timestamppb"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
)

const rootToken = "root-token"

type fakeAuth struct {
	userv1connect.UnimplementedAuthServiceHandler
}

func (fakeAuth) Login(
	_ context.Context,
	req *connect.Request[userv1.LoginRequest],
) (*connect.Response[userv1.LoginResponse], error) {
	if req.Msg.GetUsername() != "root" || req.Msg.GetPassword() != "root1234" {
		return nil, connect.NewError(connect.CodeUnauthenticated, errors.New("invalid username or password"))
	}

	return connect.NewResponse(&userv1.LoginResponse{
		Token:    rootToken,
		Identity: &role_basev1.Identity{ExpiredAt: timestamppb.New(time.Now().Add(time.Hour))},
	}), nil
}

// fakeUsers answers ProfileDetail as the root account, id 1, only to the root token.
type fakeUsers struct {
	userv1connect.UnimplementedUserServiceHandler
}

func (fakeUsers) ProfileDetail(
	_ context.Context,
	req *connect.Request[userv1.ProfileDetailRequest],
) (*connect.Response[userv1.ProfileDetailResponse], error) {
	if req.Header().Get("Authorization") != "Bearer "+rootToken {
		return nil, connect.NewError(connect.CodeUnauthenticated, errors.New("no token"))
	}

	return connect.NewResponse(&userv1.ProfileDetailResponse{User: &userv1.User{Id: 1, Username: "root"}}), nil
}

// fakeTeams records each TeamCreate; the code TAKEN is refused as the real service refuses a taken code.
type fakeTeams struct {
	teamv1connect.UnimplementedTeamServiceHandler

	mu      sync.Mutex
	created []*teamv1.TeamCreateRequest
	headers []string
}

func (f *fakeTeams) TeamCreate(
	_ context.Context,
	req *connect.Request[teamv1.TeamCreateRequest],
) (*connect.Response[teamv1.TeamCreateResponse], error) {
	f.mu.Lock()
	defer f.mu.Unlock()

	f.headers = append(f.headers, req.Header().Get("Authorization"))

	if req.Msg.GetTeamCode() == "TAKEN" {
		return nil, san_refusal.New(connect.CodeAlreadyExists, errors.New("team code TAKEN is taken"),
			&teamv1.TeamServiceError{Err: &teamv1.TeamServiceError_CodeTaken{
				CodeTaken: &teamv1.TeamCodeTakenError{TeamCode: "TAKEN", TeamName: "Admin Team"},
			}})
	}

	f.created = append(f.created, req.Msg)

	return connect.NewResponse(&teamv1.TeamCreateResponse{}), nil
}

// The old teams become new teams owned by root: the root and deleted teams are skipped, a taken code counts as
// migrated, every row is acknowledged, and a second run sends nothing.
func TestMigrateTeams(t *testing.T) {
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
		`CREATE TABLE ` + schema + `.teams (id bigint PRIMARY KEY, type text, name text, team_code text,
			description text, deleted boolean, product_count int)`,
		`INSERT INTO ` + schema + `.teams VALUES
			(1, 'root', 'Root', 'ROOT', '', false, 0),
			(2, 'selling', 'Toko Satu', 'TS1', 'the first shop', false, 4),
			(3, 'warehouse', 'Gudang Blitar', 'GDB', '', false, 0),
			(4, 'selling', 'Old Shop', 'OLD', '', true, 0),
			(5, 'admin', 'Admin Team', 'TAKEN', '', false, 0)`,
	} {
		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	teams := &fakeTeams{}

	mux := http.NewServeMux()
	mux.Handle(userv1connect.NewAuthServiceHandler(fakeAuth{}))
	mux.Handle(userv1connect.NewUserServiceHandler(fakeUsers{}))
	mux.Handle(teamv1connect.NewTeamServiceHandler(teams))

	server := httptest.NewServer(mux)
	defer server.Close()

	forward := connect.WithInterceptors(san_auth.ForwardBearer())
	rootauth := san_auth.NewAuthHelper(userv1connect.NewAuthServiceClient(server.Client(), server.URL), "root", "root1234")
	users := userv1connect.NewUserServiceClient(server.Client(), server.URL, forward)
	teamClient := teamv1connect.NewTeamServiceClient(server.Client(), server.URL, forward)

	teamsTable = schema + ".teams"
	t.Cleanup(func() { teamsTable = "public.teams" })

	migrate := NewTeamMigrationAction(&database.MigrationDatabase{OldDB: db}, users, teamClient)

	// What `migrate`'s Before (RootLogin) hands every migrate Action: a ctx logged in as root.
	rootCtx, err := rootauth.WithCredentials(context.Background())
	if err != nil {
		t.Fatalf("root login: %v", err)
	}

	err = migrate(rootCtx, &cli.Command{})
	if err != nil {
		t.Fatalf("first run: %v", err)
	}

	want := []struct {
		code     string
		name     string
		teamType teamv1.TeamType
		desc     string
	}{
		{"TS1", "Toko Satu", teamv1.TeamType_TEAM_TYPE_SELLING, "the first shop"},
		{"GDB", "Gudang Blitar", teamv1.TeamType_TEAM_TYPE_WAREHOUSE, ""},
	}

	if len(teams.created) != len(want) {
		t.Fatalf("created %d teams, want %d: %v", len(teams.created), len(want), teams.created)
	}

	for i, w := range want {
		got := teams.created[i]
		if got.GetTeamCode() != w.code || got.GetName() != w.name || got.GetType() != w.teamType ||
			got.GetDescription() != w.desc || got.GetOwnerUserId() != 1 {
			t.Errorf("team %d: got %v, want %+v owned by root (1)", i, got, w)
		}
	}

	for i, header := range teams.headers {
		if header != "Bearer "+rootToken {
			t.Errorf("TeamCreate %d carried %q, want the root token", i, header)
		}
	}

	var acked int64

	err = db.Raw(`SELECT count(*) FROM ` + schema + `_track.teams_track`).Scan(&acked).Error
	if err != nil {
		t.Fatal(err)
	}

	if acked != 5 {
		t.Errorf("%d rows acknowledged, want all 5 (root, deleted and the taken code included)", acked)
	}

	calls := len(teams.headers)

	err = migrate(rootCtx, &cli.Command{})
	if err != nil {
		t.Fatalf("second run: %v", err)
	}

	if len(teams.headers) != calls {
		t.Errorf("second run called TeamCreate %d more times, want none", len(teams.headers)-calls)
	}

	// An unknown type stops the run and names the team.
	err = db.Exec(`INSERT INTO ` + schema + `.teams VALUES (6, 'supplier', 'Pemasok', 'SUP', '', false, 0)`).Error
	if err != nil {
		t.Fatal(err)
	}

	err = migrate(rootCtx, &cli.Command{})
	if err == nil {
		t.Fatal("a team of unknown type migrated")
	}
	t.Logf("unknown type refused: %v", err)
}
