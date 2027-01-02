package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"strings"
	"testing"

	"github.com/urfave/cli/v3"
	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
)

type trackedUser struct {
	ID       uint `gorm:"primarykey"`
	Username string
}

// runTrack runs `data_migrate track <args…>` on db the way main wires it, and returns what it printed.
func runTrack(t *testing.T, db *gorm.DB, args ...string) (string, error) {
	t.Helper()

	var out bytes.Buffer

	// The app's own command tree; the default action never runs, since every call names a subcommand.
	root := (*cli.Command)(NewDataMigrateApp(nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, NewTrackListAction(&database.MigrationDatabase{OldDB: db}), NewTrackResetAction(&database.MigrationDatabase{OldDB: db})))
	root.Writer = &out

	err := root.Run(context.Background(), append([]string{"data_migrate", "track"}, args...))

	return out.String(), err
}

// syncUsers runs one TrackTable over table, acknowledging every change, and returns how many it was sent.
func syncUsers(t *testing.T, db *gorm.DB, table string) int {
	t.Helper()

	sent := 0

	err := san_table_mirroring.TrackTable(context.Background(), db, table,
		func(_ context.Context, change san_table_mirroring.Change[*trackedUser]) error {
			sent++

			return change.Ack(db)
		})
	if err != nil {
		t.Fatalf("TrackTable: %v", err)
	}

	return sent
}

// track list shows the tracked table with its acknowledged rows; track reset empties them, so the next run
// sends every row again; reset refuses anything but one table.
func TestTrackListAndReset(t *testing.T) {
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
		`CREATE TABLE ` + schema + `.users (id bigint PRIMARY KEY, username text NOT NULL)`,
		`INSERT INTO ` + schema + `.users VALUES (1, 'heri'), (2, 'heri_s')`,
	} {
		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	table := schema + ".users"

	out, err := runTrack(t, db, "list", "--schema", schema)
	if err != nil {
		t.Fatalf("list before any run: %v", err)
	}

	if !strings.Contains(out, "nothing tracked in schema "+schema) {
		t.Errorf("list before any run printed %q", out)
	}

	if sent := syncUsers(t, db, table); sent != 2 {
		t.Fatalf("first run sent %d rows, want 2", sent)
	}

	out, err = runTrack(t, db, "list", "--schema", schema)
	if err != nil {
		t.Fatalf("list: %v", err)
	}

	if !strings.Contains(out, "NAME") || !rowReads(out, "users", "table", "2") {
		t.Errorf("list printed %q, want a users / table / 2 row", out)
	}

	_, err = runTrack(t, db, "reset", table)
	if err != nil {
		t.Fatalf("reset: %v", err)
	}

	out, err = runTrack(t, db, "list", "--schema", schema)
	if err != nil {
		t.Fatalf("list after reset: %v", err)
	}

	if !rowReads(out, "users", "table", "0") {
		t.Errorf("list after reset printed %q, want users / table / 0", out)
	}

	if sent := syncUsers(t, db, table); sent != 2 {
		t.Errorf("run after reset sent %d rows, want every row (2) again", sent)
	}

	for _, args := range [][]string{{"reset"}, {"reset", table, "extra"}} {
		_, err = runTrack(t, db, args...)
		if err == nil || !strings.Contains(err.Error(), "takes one table") {
			t.Errorf("track %v: err %v, want the one-table refusal", args, err)
		}
	}
}

// rowReads reports whether out holds a line whose first fields are want.
func rowReads(out string, want ...string) bool {
	for _, line := range strings.Split(out, "\n") {
		fields := strings.Fields(line)
		if len(fields) < len(want) {
			continue
		}

		match := true

		for i := range want {
			if fields[i] != want[i] {
				match = false

				break
			}
		}

		if match {
			return true
		}
	}

	return false
}
