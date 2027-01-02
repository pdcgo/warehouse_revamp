package sideload

import (
	"crypto/rand"
	"encoding/hex"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/config"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
)

// A team is read from the old database once, then from the index — after its row is gone too; a team the old database
// does not have is nil, and is not cached.
func TestTeamSideloadGetByID(t *testing.T) {
	db := san_testdb.DB(t)

	buf := make([]byte, 5)
	_, _ = rand.Read(buf)
	schema := "dmt_" + hex.EncodeToString(buf)

	// The old teams in a scratch schema, first on this transaction's search path (rolled back with it).
	for _, sql := range []string{
		`CREATE SCHEMA ` + schema,
		`CREATE TABLE ` + schema + `.teams (id bigint PRIMARY KEY, type text, name text, team_code text, description text, deleted boolean)`,
		`SET LOCAL search_path TO ` + schema,
		`INSERT INTO teams VALUES (4, 'selling', 'Toko Satu', 'S1', 'lama', false)`,
	} {
		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	cfg := &config.Config{Cache: config.Cache{SideloadDir: t.TempDir()}}

	sideload, closeIndex, err := NewTeamSideload(cfg, &database.MigrationDatabase{OldDB: db})
	if err != nil {
		t.Fatalf("NewTeamSideload: %v", err)
	}

	t.Cleanup(closeIndex)

	team, err := sideload.GetByID(4)
	if err != nil || team == nil || team.Name != "Toko Satu" || team.TeamCode != "S1" || team.Type != "selling" {
		t.Fatalf("first read = %+v, %v; want Toko Satu from the database", team, err)
	}

	// Gone from the database: the index still has it.
	err = db.Exec(`DELETE FROM teams WHERE id = 4`).Error
	if err != nil {
		t.Fatal(err)
	}

	team, err = sideload.GetByID(4)
	if err != nil || team == nil || team.Name != "Toko Satu" {
		t.Fatalf("second read = %+v, %v; want Toko Satu from the index", team, err)
	}

	team, err = sideload.GetByID(999)
	if err != nil || team != nil {
		t.Fatalf("a team the old database lacks = %+v, %v; want nil, nil", team, err)
	}

	if n := sideload.(*teamSideload).index.Len(); n != 1 {
		t.Errorf("index holds %d teams, want 1 (the missing one is not cached)", n)
	}
}
