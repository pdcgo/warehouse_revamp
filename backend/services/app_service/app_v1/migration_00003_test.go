package app_v1_test

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"unicode/utf8"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// 00003 (the-mcp-is-a-built-in-app) re-applied in the test's own transaction from the FILE — Down, then apps that were
// there before it, then Up — so the test pins the SQL itself, not what goose applied to warehouse_test earlier, and
// proves it runs on a database that already has apps: the MCP app is made with every field the decision names, the
// apps already there become `download` apps with no key and keep their versions, the three team lists keep their
// partial index (now holding the connector), and the new CHECKs refuse what a connector may not be. Down then Up again,
// from a CRLF copy of the file (a Windows checkout), stores the same guide; and a database where an app already holds
// the name stops with a message naming what to do.
func TestMigration00003_TheMCPApp(t *testing.T) {
	db := san_testdb.DB(t)
	up, down := migration00003(t)

	run := func(label, sql string) {
		t.Helper()

		err := execRaw(db, sql)
		if err != nil {
			t.Fatalf("%s: %v", label, err)
		}
	}

	run("down", down)
	run("an earlier day's apps", `DELETE FROM apps`)
	run("an earlier day's apps", `INSERT INTO apps (name, show_selling, created_by_id) VALUES ('Kit Lama', TRUE, 1), ('Draf Lama', TRUE, 1)`)
	run("an earlier day's apps", `INSERT INTO apps (name, show_root, created_by_id, icon_document_id, icon_url)
		VALUES ('Ikon Lama', TRUE, 1, 'icon-old', 'https://x/old.png')`)
	run("an earlier day's version", `INSERT INTO app_versions (app_id, version, document_id, filename, size_bytes, created_by_id)
		SELECT id, '1.0', 'doc-old', 'kit.zip', 10, 1 FROM apps WHERE name = 'Kit Lama'`)
	run("an earlier day's version", `UPDATE apps SET (latest_version_id, latest_version_at, version_count) =
		(SELECT v.id, v.created_at, 1 FROM app_versions v WHERE v.app_id = apps.id) WHERE name = 'Kit Lama'`)

	run("up", up)

	mcpAppHolds(t, db)

	var earlier []struct {
		Name            string
		Kind            string
		Key             string
		LatestVersionID *uint64
	}

	err := db.Raw(`SELECT name, kind, key, latest_version_id FROM apps WHERE key = '' ORDER BY name`).Scan(&earlier).Error
	if err != nil || len(earlier) != 3 {
		t.Fatalf("the earlier apps after Up: %+v (%v) — want the 3 of them, no key", earlier, err)
	}

	for _, app := range earlier {
		if app.Kind != "download" || (app.Name == "Kit Lama") != (app.LatestVersionID != nil) {
			t.Fatalf("an earlier app after Up = %+v — want a download app, its version kept", app)
		}
	}

	for _, index := range []string{"apps_root_list", "apps_selling_list", "apps_warehouse_list"} {
		var def string

		err = db.Raw(`SELECT indexdef FROM pg_indexes WHERE indexname = ?`, index).Scan(&def).Error
		if err != nil || !strings.Contains(def, "(kind = 'connector'::text)") || !strings.Contains(def, "latest_version_id IS NOT NULL") {
			t.Fatalf("%s = %q (%v) — want the connector in its predicate and first in its key", index, def, err)
		}
	}

	refused := func(what, sql string) {
		t.Helper()

		if attempt(t, db, sql) == nil {
			t.Fatalf("%s was accepted", what)
		}
	}

	row := func(kind, key, name, extra string) string {
		return `INSERT INTO apps (kind, key, name, show_root, created_by_id` + extra + `) VALUES ('` + kind + `', '` + key +
			`', '` + name + `', TRUE, 0`
	}

	refused("a connector counting a version", row("connector", "other", "Satu", ", version_count")+`, 1)`)
	refused("the MCP app given a newest version", `UPDATE apps SET latest_version_id = (SELECT id FROM app_versions LIMIT 1) WHERE key = 'mcp'`)
	refused("a connector with no key", row("connector", "", "Dua", "")+`)`)
	refused("an uploaded app with a key", row("download", "kit", "Tiga", "")+`)`)
	refused("a second app keyed mcp", row("connector", "mcp", "Empat", "")+`)`)
	refused("a key that is not a plain lowercase word", row("connector", "Bad-Key", "Lima", "")+`)`)
	refused("a kind that does not exist", row("plugin", "", "Enam", "")+`)`)

	if err := attempt(t, db, row("connector", "other_one", "Tujuh", "")+`)`); err != nil {
		t.Fatalf("a second connector under its own key was refused: %v", err)
	}

	run("down again", down)

	if attempt(t, db, `SELECT kind FROM apps`) == nil {
		t.Fatal("after Down apps still has its kind column")
	}

	run("up from a CRLF copy", strings.ReplaceAll(up, "\n", "\r\n"))
	mcpAppHolds(t, db)

	run("down for the clash", down)
	run("an app already named so", `INSERT INTO apps (name, show_root, created_by_id) VALUES ('agen ai (mcp)', TRUE, 1)`)

	err = attempt(t, db, up)
	if err == nil || !strings.Contains(err.Error(), "rename it in Aplikasi") {
		t.Fatalf("Up beside an app already named Agen AI (MCP): %v — want the message naming what to do", err)
	}
}

// mcpAppHolds asserts the MCP app as 00003 makes it: one row, every field the decision names, its guide whole.
func mcpAppHolds(t *testing.T, db *gorm.DB) {
	t.Helper()

	var apps []struct {
		Kind            string
		Name            string
		Description     string
		ShowRoot        bool
		ShowSelling     bool
		ShowWarehouse   bool
		LatestVersionID *uint64
		VersionCount    int
		IconDocumentID  *string
		IconURL         string
		Usage           string
		CreatedByID     uint64
	}

	err := db.Raw(`SELECT kind, name, description, show_root, show_selling, show_warehouse, latest_version_id, version_count,
		icon_document_id, icon_url, usage, created_by_id FROM apps WHERE key = 'mcp'`).Scan(&apps).Error
	if err != nil || len(apps) != 1 {
		t.Fatalf("the mcp app: %d rows (%v) — want one", len(apps), err)
	}

	app := apps[0]
	if app.Kind != "connector" || app.Name != "Agen AI (MCP)" ||
		app.Description != "Hubungkan ChatGPT atau Claude ke data tim — agen hanya membaca." ||
		!app.ShowRoot || !app.ShowSelling || !app.ShowWarehouse || app.LatestVersionID != nil || app.VersionCount != 0 ||
		app.IconDocumentID != nil || app.IconURL != "" || app.CreatedByID != 0 {
		t.Fatalf("the mcp app = %+v", app)
	}

	if strings.Contains(app.Usage, "\r") || utf8.RuneCountInString(app.Usage) > 5000 {
		t.Fatalf("the guide holds a carriage return or runs over 5000 (%d)", utf8.RuneCountInString(app.Usage))
	}

	// The guide's parts (the decision's *the guide* row): both agents' steps, the five reads, reads only, buyer data whole.
	for _, part := range []string{
		"## ChatGPT", "Add custom MCP server", "Create as a plugin",
		"## Claude", "Customize › Connectors", "Add custom connector", "Automatic registration (DCR)",
		"**Metrik**", "**Cari produk**", "**Cari pesanan**", "**Posisi saldo**",
		"hanya **membaca**", "Pesanan sampai ke agen **utuh**", "**Agen saya**", "**Pengaturan › Agen AI**",
	} {
		if !strings.Contains(app.Usage, part) {
			t.Fatalf("the guide lacks %q", part)
		}
	}
}

// migration00003 reads 00003's Up and Down sections from the file.
func migration00003(t *testing.T) (up, down string) {
	t.Helper()

	raw, err := os.ReadFile(filepath.Join("..", "db_migrations", "00003_built_in_connector_app.sql"))
	if err != nil {
		t.Fatalf("read the migration: %v", err)
	}

	sections := strings.SplitN(strings.ReplaceAll(string(raw), "\r\n", "\n"), "-- +goose Down", 2)
	if len(sections) != 2 {
		t.Fatal("the migration has no Down section")
	}

	return sections[0], sections[1]
}

// execRaw runs SQL as goose does — several statements in one call, the text untouched (no placeholder parsing: the
// guide holds `@`) — on the test's transaction.
func execRaw(db *gorm.DB, sql string) error {
	_, err := db.Statement.ConnPool.ExecContext(context.Background(), sql)

	return err
}

// attempt runs SQL in a savepoint and rolls it back whatever happens, answering its error.
func attempt(t *testing.T, db *gorm.DB, sql string) error {
	t.Helper()

	err := execRaw(db, `SAVEPOINT attempt`)
	if err != nil {
		t.Fatalf("savepoint: %v", err)
	}

	runErr := execRaw(db, sql)

	err = execRaw(db, `ROLLBACK TO SAVEPOINT attempt`)
	if err != nil {
		t.Fatalf("rollback to savepoint: %v", err)
	}

	return runErr
}
