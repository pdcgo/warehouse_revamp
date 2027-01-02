package migration

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"

	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
)

// newAccounts is the new system's accounts as CreateUser and SearchUser see them: a taken username is refused
// the way the real service refuses it.
type newAccounts struct {
	userv1connect.UnimplementedUserServiceHandler

	mu      sync.Mutex
	names   map[string]string // username → name
	creates []string
}

func (a *newAccounts) CreateUser(
	_ context.Context,
	req *connect.Request[userv1.CreateUserRequest],
) (*connect.Response[userv1.CreateUserResponse], error) {
	a.mu.Lock()
	defer a.mu.Unlock()

	a.creates = append(a.creates, req.Msg.GetUsername())

	if _, taken := a.names[req.Msg.GetUsername()]; taken {
		return nil, san_refusal.New(connect.CodeAlreadyExists, errors.New("username, email or phone already exists"),
			&userv1.UserServiceError{Err: &userv1.UserServiceError_AccountTaken{AccountTaken: &userv1.AccountTakenError{}}})
	}

	a.names[req.Msg.GetUsername()] = req.Msg.GetName()

	return connect.NewResponse(&userv1.CreateUserResponse{}), nil
}

func (a *newAccounts) SearchUser(
	_ context.Context,
	req *connect.Request[userv1.SearchUserRequest],
) (*connect.Response[userv1.SearchUserResponse], error) {
	a.mu.Lock()
	defer a.mu.Unlock()

	res := &userv1.SearchUserResponse{}

	for username, name := range a.names {
		if strings.Contains(username, req.Msg.GetQ()) {
			res.Users = append(res.Users, &userv1.PublicUser{Username: username, Name: name})
		}
	}

	return connect.NewResponse(res), nil
}

// The users migration tracks only the columns it copies: a login does not send a user again, an edit after the
// migration is acked without a second create, an account an earlier run made is recognised by its name, someone
// else's account under the username is left alone, and a deleted user does not stop the run.
func TestMigrateUsers(t *testing.T) {
	db := san_testdb.Pool(t)

	buf := make([]byte, 5)
	_, _ = rand.Read(buf)
	schema := "dmt_" + hex.EncodeToString(buf)

	t.Cleanup(func() {
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + ` CASCADE`)
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + `_track CASCADE`)
	})

	exec := func(sql string) {
		t.Helper()

		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	exec(`CREATE SCHEMA ` + schema)
	exec(`CREATE TABLE ` + schema + `.users (id bigint PRIMARY KEY, username text, name text, email text,
		phone_number text, password text, last_created bigint)`)
	exec(`INSERT INTO ` + schema + `.users VALUES
		(1, 'adminsuper', 'Admin', '', '', 'x', 0),
		(2, 'Heri', 'Heri Santoso', 'heri@pdc.com', '', 'x', 0),
		(3, 'budi', 'Budi', '', '', 'x', 0),
		(4, 'ani', 'Ani', '', '', 'x', 0),
		(5, 'dewi', 'Dewi Lestari', '', '', 'x', 0)`)

	query := usersQuery
	usersQuery.Name = schema + ".migrate_users"
	usersQuery.Query = strings.Replace(query.Query, " from users", " from "+schema+".users", 1)
	t.Cleanup(func() { usersQuery = query })

	usersTable = schema + ".users"
	t.Cleanup(func() { usersTable = "public.users" })

	// ani: made by an earlier run (same name). dewi: someone else's account under that username.
	accounts := &newAccounts{names: map[string]string{"ani": "Ani", "dewi": "Dewi Someone Else"}}

	mux := http.NewServeMux()
	mux.Handle(userv1connect.NewUserServiceHandler(accounts))

	server := httptest.NewServer(mux)
	defer server.Close()

	migrate := NewUserMigrationAction(&database.MigrationDatabase{OldDB: db}, userv1connect.NewUserServiceClient(server.Client(), server.URL), "secret123")

	run := func() {
		t.Helper()

		err := migrate(context.Background(), &cli.Command{})
		if err != nil {
			t.Fatalf("run: %v", err)
		}
	}

	acked := func() int64 {
		t.Helper()

		var n int64

		err := db.Raw(`SELECT count(*) FROM ` + schema + `_track.migrate_users_view_track`).Scan(&n).Error
		if err != nil {
			t.Fatal(err)
		}

		return n
	}

	run()

	got := slices.Clone(accounts.creates)
	slices.Sort(got)

	if strings.Join(got, " ") != "ani budi dewi heri" {
		t.Errorf("first run tried to create %v, want ani budi dewi heri (adminsuper skipped)", got)
	}

	// heri and budi created, ani recognised; adminsuper skipped and dewi left, neither acked.
	if n := acked(); n != 3 {
		t.Errorf("%d acknowledged after the first run, want 3", n)
	}

	// A login in the old system: not a change to what is copied.
	exec(`UPDATE ` + schema + `.users SET last_created = 99 WHERE id = 2`)

	before := len(accounts.creates)

	run()

	if extra := accounts.creates[before:]; strings.Join(extra, " ") != "dewi" {
		t.Errorf("after a login the run tried %v, want only the unacked dewi again", extra)
	}

	// An edit after the migration: sent as modified, refused as taken, acked without a second account.
	exec(`UPDATE ` + schema + `.users SET name = 'Heri S.' WHERE id = 2`)
	exec(`DELETE FROM ` + schema + `.users WHERE id = 3`)

	run()

	if n := acked(); n != 2 {
		t.Errorf("%d acknowledged after the edit and the delete, want 2 (heri and ani; budi's track row gone)", n)
	}

	if accounts.names["heri"] != "Heri Santoso" {
		t.Errorf("heri's new account renamed to %q: an edit is not copied", accounts.names["heri"])
	}
}
