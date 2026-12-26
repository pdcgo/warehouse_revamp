package san_table_mirroring

import (
	"context"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"
)

// the-tracked-list-is-read-with-tracktablelist, and default 1 of the-tracked-query-build-defaults-are-confirmed
// (a track schema made before is brought up to today's shape). Same harness as track_table_test.go.

func TestTrackTableListShowsTablesAndQueries(t *testing.T) {
	db, schema := scratch(t)
	ctx := context.Background()

	users := usersTable(t, db, schema, 3)
	exec(t, db, `CREATE TABLE `+schema+`.teams (id bigint PRIMARY KEY, name text NOT NULL)`)
	exec(t, db, `INSERT INTO `+schema+`.teams VALUES (1, 'a'), (2, 'b')`)

	mustTrack[*user](t, db, users)

	// teams is tracked but nothing of it acknowledged yet.
	_, err := track[*user](t, db, schema+".teams", false)
	if err != nil {
		t.Fatal(err)
	}

	q := activeUsers(schema)
	mustTrackQuery[activeUser](t, db, q)
	exec(t, db, `UPDATE `+users+` SET deleted_at = now() WHERE id = 3`)
	mustTrackQuery[activeUser](t, db, q)

	list, err := TrackTableList(ctx, db, schema)
	if err != nil {
		t.Fatalf("TrackTableList: %v", err)
	}

	var got []string
	for _, e := range list {
		got = append(got, string(e.Type)+":"+e.Name)
	}

	if s := strings.Join(got, " "); s != "view:active_users table:teams table:users" {
		t.Fatalf("list = %q, want the query and both tables, ordered by name", s)
	}

	hash := scalar[string](t, db, `SELECT query_hash FROM `+schema+`_track.tracked_tables WHERE name = 'active_users'`)
	lastUsers := scalar[time.Time](t, db, `SELECT max(last_change) FROM `+schema+`_track.users_track`)

	view, teams, usersEntry := list[0], list[1], list[2]

	if view.QueryHash != hash || len(hash) != 64 || view.Rows != 2 || view.LastAck.IsZero() {
		t.Fatalf("active_users = %+v, want its hash, 2 rows (one left the WHERE and was acked away) and an ack time", view)
	}

	if teams.QueryHash != "" || teams.Rows != 0 || !teams.LastAck.IsZero() {
		t.Fatalf("teams = %+v, want no hash, 0 rows and a zero LastAck — nothing acknowledged", teams)
	}

	if usersEntry.Rows != 3 || !usersEntry.LastAck.Equal(lastUsers) {
		t.Fatalf("users = %+v, want 3 rows and LastAck %v, the newest last_change", usersEntry, lastUsers)
	}

	// A track table dropped by hand (README, the by-hand fallback) lists with no rows.
	exec(t, db, `DROP TABLE `+schema+`_track.users_track`)

	list, err = TrackTableList(ctx, db, schema)
	if err != nil || len(list) != 3 || list[2].Rows != 0 || !list[2].LastAck.IsZero() {
		t.Fatalf("after users_track was dropped: %+v, err %v — want users listed with 0 rows", list, err)
	}

	// A schema never tracked, existing or not: an empty list, and nothing created.
	other := schema + "_other"
	exec(t, db, `CREATE SCHEMA `+other)

	t.Cleanup(func() {
		db.Exec(`DROP SCHEMA IF EXISTS ` + other + ` CASCADE`)
	})

	for _, s := range []string{other, schema + "_never"} {
		list, err = TrackTableList(ctx, db, s)
		if err != nil || list == nil || len(list) != 0 {
			t.Fatalf("schema %s never tracked: %+v, err %v — want an empty list", s, list, err)
		}

		if trackSchemaExists(t, db, s) {
			t.Fatalf("TrackTableList created %s_track", s)
		}
	}
}

// describeTracked prints tracked_tables' columns and constraints, with the schema name blanked, so two
// track schemas can be compared.
func describeTracked(t *testing.T, db *gorm.DB, schema string) string {
	t.Helper()

	tracked := schema + "_track.tracked_tables"

	columns := scalar[string](t, db, `SELECT string_agg(
			a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || CASE WHEN a.attnotnull THEN ' not null' ELSE '' END
				|| COALESCE(' default ' || pg_get_expr(d.adbin, d.adrelid), ''),
			', ' ORDER BY a.attnum)
		FROM pg_attribute a
		LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
		WHERE a.attrelid = to_regclass(?) AND a.attnum > 0 AND NOT a.attisdropped`, tracked)

	constraints := scalar[string](t, db, `SELECT string_agg(conname || ' ' || pg_get_constraintdef(oid), ', ' ORDER BY conname)
		FROM pg_constraint WHERE conrelid = to_regclass(?)`, tracked)

	return strings.ReplaceAll(columns+" | "+constraints, schema, "S")
}

func TestAnEarlierTrackSchemaIsBroughtUpToToday(t *testing.T) {
	db, schema := scratch(t)
	ctx := context.Background()
	users := usersTable(t, db, schema, 3)

	// The track schema exactly as the earlier version made it, every row of users acknowledged.
	exec(t, db, `CREATE SCHEMA `+schema+`_track`)
	exec(t, db, `CREATE TABLE `+schema+`_track.configurations (id bigserial PRIMARY KEY, name text NOT NULL UNIQUE, value text NOT NULL)`)
	exec(t, db, `INSERT INTO `+schema+`_track.configurations (name, value) VALUES ('max_delete_percent', '10')`)
	exec(t, db, `CREATE TABLE `+schema+`_track.tracked_tables (id bigserial PRIMARY KEY, table_name text NOT NULL UNIQUE)`)
	exec(t, db, `CREATE TABLE `+schema+`_track.users_track (id bigint PRIMARY KEY, last_hash integer NOT NULL, last_change timestamptz NOT NULL)`)
	exec(t, db, `INSERT INTO `+schema+`_track.tracked_tables (table_name) VALUES ('users')`)
	exec(t, db, `INSERT INTO `+schema+`_track.users_track SELECT u.id, hashtext(u::text), now() FROM `+users+` AS u`)

	// The list reads it as it is, and changes nothing.
	list, err := TrackTableList(ctx, db, schema)
	if err != nil || len(list) != 1 || list[0].Name != "users" || list[0].Type != TrackedTypeTable || list[0].Rows != 3 {
		t.Fatalf("list of the earlier shape = %+v, err %v — want users, a table with 3 rows", list, err)
	}

	if n := scalar[int64](t, db, `SELECT count(*) FROM pg_attribute WHERE attrelid = to_regclass(?) AND attname = 'table_name'`, schema+"_track.tracked_tables"); n != 1 {
		t.Fatal("TrackTableList changed the earlier shape")
	}

	// The next run brings it up to today's shape and keeps every ack.
	if got := mustTrack[*user](t, db, users); len(got) != 0 {
		t.Fatalf("the first run after the upgrade = %q, want nothing — every row was acked before", summary(got))
	}

	// Alike to a track schema made today.
	fresh, freshSchema := scratch(t)
	mustTrack[*user](t, fresh, usersTable(t, fresh, freshSchema, 1))

	if upgraded, today := describeTracked(t, db, schema), describeTracked(t, db, freshSchema); upgraded != today {
		t.Fatalf("tracked_tables brought up to today:\n%s\nmade today:\n%s", upgraded, today)
	}

	if row := scalar[string](t, db, `SELECT name || ' ' || type || ' [' || query_hash || ']' FROM `+schema+`_track.tracked_tables`); row != "users table []" {
		t.Fatalf("the earlier row = %q, want users table []", row)
	}

	// And a query can be tracked in it.
	if s := keyed(mustTrackQuery[activeUser](t, db, activeUsers(schema))); s != "new:[1] new:[2] new:[3]" {
		t.Fatalf("a query in the upgraded schema = %q", s)
	}
}
