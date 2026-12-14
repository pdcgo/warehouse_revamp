package app_v1_test

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// 00002 (apps-get-a-detail-page-an-icon-and-a-markdown-guide) re-applied in the test's own transaction — Down, Up,
// Down, Up — from the FILE, so the test pins the SQL itself rather than what goose applied to warehouse_test earlier:
// after Up a description over 300, a Cara pakai over 5000, an icon id without its URL (or a URL without its id) and a
// second app holding one icon are refused, a full row accepted; after Down a 301-character description is accepted
// again.
func TestMigration00002_IconUsageAndTheShorterDescription(t *testing.T) {
	db := san_testdb.DB(t)

	raw, err := os.ReadFile(filepath.Join("..", "db_migrations", "00002_app_icon_and_usage.sql"))
	if err != nil {
		t.Fatalf("read the migration: %v", err)
	}

	upAndDown := strings.SplitN(strings.ReplaceAll(string(raw), "\r\n", "\n"), "-- +goose Down", 2)
	if len(upAndDown) != 2 {
		t.Fatal("the migration has no Down section")
	}

	up, down := sqlStatements(upAndDown[0]), sqlStatements(upAndDown[1])

	err = db.Exec(`DELETE FROM apps`).Error
	if err != nil {
		t.Fatalf("emptying apps: %v", err)
	}

	// accepts runs the inserts in a savepoint, one statement each, and answers whether every one was taken.
	accepts := func(label string, inserts ...string) bool {
		t.Helper()

		err := db.SavePoint("probe").Error
		if err != nil {
			t.Fatalf("savepoint: %v", err)
		}

		var insertErr error

		for _, insert := range inserts {
			insertErr = db.Exec(insert).Error
			if insertErr != nil {
				break
			}
		}

		err = db.RollbackTo("probe").Error
		if err != nil {
			t.Fatalf("rollback to savepoint: %v", err)
		}

		return insertErr == nil
	}

	long := func(n int) string { return strings.Repeat("d", n) }
	row := func(name, rest string) string {
		return `INSERT INTO apps (name, show_root, created_by_id` + rest + `) VALUES ('` + name + `', TRUE, 1`
	}

	afterUp := map[string]struct {
		inserts []string
		want    bool
	}{
		"a full row":             {[]string{row("Full", ", description, usage, icon_document_id, icon_url") + `, '` + long(300) + `', '` + long(5000) + `', 'icon-a', 'https://x/a.png')`}, true},
		"a description over 300": {[]string{row("Long", ", description") + `, '` + long(301) + `')`}, false},
		"a guide over 5000":      {[]string{row("Guide", ", usage") + `, '` + long(5001) + `')`}, false},
		"an icon without a URL":  {[]string{row("NoURL", ", icon_document_id") + `, 'icon-b')`}, false},
		"a URL without an icon":  {[]string{row("NoID", ", icon_url") + `, 'https://x/b.png')`}, false},
		"one icon on two apps": {[]string{
			row("One", ", icon_document_id, icon_url") + `, 'icon-c', 'https://x/c.png')`,
			row("Two", ", icon_document_id, icon_url") + `, 'icon-c', 'https://x/c.png')`,
		}, false},
		"two icons on two apps, and two with none": {[]string{
			row("One", ", icon_document_id, icon_url") + `, 'icon-c', 'https://x/c.png')`,
			row("Two", ", icon_document_id, icon_url") + `, 'icon-d', 'https://x/d.png')`,
			row("Three", "") + `)`,
			row("Four", "") + `)`,
		}, true},
	}

	for i, step := range []struct {
		name string
		sqls []string
	}{{"down", down}, {"up", up}, {"down", down}, {"up", up}} {
		for _, sql := range step.sqls {
			err = db.Exec(sql).Error
			if err != nil {
				t.Fatalf("%s: %v", sql, err)
			}
		}

		label := fmt.Sprintf("%d-%s", i, step.name)

		if step.name == "down" {
			if !accepts(label, row("Long", ", description")+`, '`+long(301)+`')`) {
				t.Fatalf("after %s a 301-character description is refused", label)
			}

			continue
		}

		for what, c := range afterUp {
			if got := accepts(label, c.inserts...); got != c.want {
				t.Fatalf("after %s %s accepted = %v, want %v", label, what, got, c.want)
			}
		}
	}
}

// sqlStatements splits one goose section into its SQL statements, comment lines dropped.
func sqlStatements(section string) []string {
	var body strings.Builder

	for _, line := range strings.Split(section, "\n") {
		if strings.HasPrefix(strings.TrimSpace(line), "--") {
			continue
		}

		body.WriteString(line)
		body.WriteString("\n")
	}

	var out []string

	for _, sql := range strings.Split(body.String(), ";") {
		sql = strings.TrimSpace(sql)
		if sql != "" {
			out = append(out, sql)
		}
	}

	return out
}
