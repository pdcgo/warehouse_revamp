package notification_v1_test

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// 00001 (the-bell-is-a-teams-notification-feed) re-applied in the test's own transaction — Down, Up, Down, Up — from the
// FILE, so the test pins the SQL itself rather than what goose applied to warehouse_test earlier: after Up one event
// notifies two teams once each, a second row for the same (event, team) or the same (team, number) is refused, a row
// for the acting team itself, an unset kind or an empty event id is refused, and deleting a notification takes its
// read rows with it; after Down the tables are gone.
func TestMigration00001_TheFeedsConstraints(t *testing.T) {
	db := san_testdb.DB(t)

	raw, err := os.ReadFile(filepath.Join("..", "db_migrations", "00001_create_notifications.sql"))
	if err != nil {
		t.Fatalf("read the migration: %v", err)
	}

	upAndDown := strings.SplitN(strings.ReplaceAll(string(raw), "\r\n", "\n"), "-- +goose Down", 2)
	if len(upAndDown) != 2 {
		t.Fatal("the migration has no Down section")
	}

	up, down := sqlStatements(upAndDown[0]), sqlStatements(upAndDown[1])

	// accepts runs the statements in a savepoint, one each, and answers whether every one was taken.
	accepts := func(statements ...string) bool {
		t.Helper()

		err := db.SavePoint("probe").Error
		if err != nil {
			t.Fatalf("savepoint: %v", err)
		}

		var stmtErr error

		for _, statement := range statements {
			stmtErr = db.Exec(statement).Error
			if stmtErr != nil {
				break
			}
		}

		err = db.RollbackTo("probe").Error
		if err != nil {
			t.Fatalf("rollback to savepoint: %v", err)
		}

		return stmtErr == nil
	}

	row := func(team, seq int, kind int, event string, actor int) string {
		return fmt.Sprintf(`INSERT INTO notifications (id, team_id, seq, kind, event_id, record_id, actor_team_id, occurred_at)
			VALUES (%d, %d, %d, %d, '%s', 41, %d, now())`, team*100+seq, team, seq, kind, event, actor)
	}

	afterUp := map[string]struct {
		statements []string
		want       bool
	}{
		"one event, two teams":       {[]string{row(2, 1, 1, "transfer:7", 1), row(3, 1, 1, "transfer:7", 1)}, true},
		"the same event twice":       {[]string{row(2, 1, 1, "restock:41", 1), row(2, 2, 1, "restock:41", 1)}, false},
		"one number twice":           {[]string{row(2, 1, 1, "restock:41", 1), `INSERT INTO notifications (team_id, seq, kind, event_id, record_id, actor_team_id, occurred_at) VALUES (2, 1, 1, 'restock:42', 42, 1, now())`}, false},
		"the acting team itself":     {[]string{row(2, 1, 1, "restock:41", 2)}, false},
		"an unset kind":              {[]string{row(2, 1, 0, "restock:41", 1)}, false},
		"an empty event id":          {[]string{row(2, 1, 1, "", 1)}, false},
		"a read row for no item":     {[]string{`INSERT INTO notification_reads (notification_id, user_id) VALUES (999999999, 5)`}, false},
		"the same read twice":        {[]string{row(2, 1, 1, "restock:41", 1), `INSERT INTO notification_reads (notification_id, user_id) VALUES (201, 5)`, `INSERT INTO notification_reads (notification_id, user_id) VALUES (201, 5)`}, false},
		"two people read one item":   {[]string{row(2, 1, 1, "restock:41", 1), `INSERT INTO notification_reads (notification_id, user_id) VALUES (201, 5)`, `INSERT INTO notification_reads (notification_id, user_id) VALUES (201, 6)`}, true},
		"a mark per person and team": {[]string{`INSERT INTO notification_read_marks (team_id, user_id, read_through_seq) VALUES (2, 5, 3)`, `INSERT INTO notification_read_marks (team_id, user_id, read_through_seq) VALUES (2, 5, 4)`}, false},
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
			if accepts(`SELECT 1 FROM notifications`) {
				t.Fatalf("after %s the notifications table is still there", label)
			}

			continue
		}

		for what, c := range afterUp {
			if got := accepts(c.statements...); got != c.want {
				t.Fatalf("after %s %s accepted = %v, want %v", label, what, got, c.want)
			}
		}

		// A deleted notification takes its read rows with it (the sweep's one statement relies on it).
		cascades := accepts(
			row(2, 1, 1, "restock:41", 1),
			`INSERT INTO notification_reads (notification_id, user_id) VALUES (201, 5)`,
			`DELETE FROM notifications WHERE id = 201`,
			`DO $$ BEGIN IF EXISTS (SELECT 1 FROM notification_reads WHERE notification_id = 201) THEN RAISE EXCEPTION 'left behind'; END IF; END $$`,
		)
		if !cascades {
			t.Fatalf("after %s a deleted notification left its read rows", label)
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
