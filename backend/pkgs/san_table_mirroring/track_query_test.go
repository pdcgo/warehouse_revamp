package san_table_mirroring

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"

	"gorm.io/gorm"
)

// Tracked queries (a-query-is-tracked-like-a-table and the five entries after it). Same harness as
// track_table_test.go: real Postgres, each test in its own stm_<random> schema, committed and dropped
// at the end.

// activeUser maps the active_users query's columns; a query's T needs no ID.
type activeUser struct {
	Name     string
	Username string
}

func activeUsers(schema string) *TrackedQuery {
	return &TrackedQuery{
		Name:            schema + ".active_users",
		Query:           `SELECT id, name, username FROM ` + schema + `.users WHERE deleted_at IS NULL`,
		IdentifierField: []string{"id"},
	}
}

// trackQuery runs TrackWithQuery once, collecting every change; ack decides whether each is acknowledged.
func trackQuery[T any](t *testing.T, db *gorm.DB, q *TrackedQuery, ack bool) ([]Change[T], error) {
	t.Helper()

	var got []Change[T]

	err := TrackWithQuery[T](context.Background(), db, q, func(ctx context.Context, c Change[T]) error {
		got = append(got, c)
		if !ack {
			return nil
		}

		return c.Ack(db)
	})

	return got, err
}

func mustTrackQuery[T any](t *testing.T, db *gorm.DB, q *TrackedQuery) []Change[T] {
	t.Helper()

	got, err := trackQuery[T](t, db, q, true)
	if err != nil {
		t.Fatalf("TrackWithQuery(%s): %v", q.Name, err)
	}

	return got
}

// keyed is summary for a query's changes: "new:[1] modified:[1 2]".
func keyed[T any](changes []Change[T]) string {
	parts := make([]string, 0, len(changes))
	for _, c := range changes {
		parts = append(parts, fmt.Sprintf("%s:%v", c.Change, c.Key))
	}

	return strings.Join(parts, " ")
}

func trackSchemaExists(t *testing.T, db *gorm.DB, schema string) bool {
	t.Helper()

	return scalar[int64](t, db, `SELECT count(*) FROM pg_namespace WHERE nspname = ?`, schema+"_track") > 0
}

func TestAQueryFirstRunSendsEveryRowNewThenNothing(t *testing.T) {
	db, schema := scratch(t)
	usersTable(t, db, schema, 3)

	q := activeUsers(schema)
	got := mustTrackQuery[activeUser](t, db, q)

	if s := keyed(got); s != "new:[1] new:[2] new:[3]" {
		t.Fatalf("first run = %q, want every row new in identifier order", s)
	}

	c := got[1]
	if c.ID != 0 || len(c.Key) != 1 || c.Key[0] != int64(2) || c.Data.Name != "name 2" || c.Data.Username != "user2" || c.LastHash != 0 || c.CurrentHash == 0 {
		t.Fatalf("change 2 = %+v, want ID 0, Key [2] (int64), the row now, LastHash 0", c)
	}

	if again := mustTrackQuery[activeUser](t, db, q); len(again) != 0 {
		t.Fatalf("second run = %q, want nothing — every row was acked", keyed(again))
	}

	// a-tracked-query-is-a-stored-view: the view and its track table, both in <schema>_track.
	if n := scalar[int64](t, db, `SELECT count(*) FROM pg_views WHERE schemaname = ? AND viewname = 'active_users_view'`, schema+"_track"); n != 1 {
		t.Fatal("no view active_users_view in the track schema")
	}

	if n := scalar[int64](t, db, `SELECT count(*) FROM `+schema+`_track.active_users_view_track`); n != 3 {
		t.Fatalf("active_users_view_track rows = %d, want 3", n)
	}

	if h := scalar[string](t, db, `SELECT query_hash FROM `+schema+`_track.tracked_tables WHERE name = 'active_users' AND type = 'view'`); len(h) != 64 {
		t.Fatalf("tracked_tables row for active_users: query_hash %q, want a view with a sha256 hex", h)
	}

	// Keyed on the identifier, with its type in the view.
	if k := scalar[string](t, db, primaryKeyOf, schema+"_track.active_users_view_track"); k != "id bigint" {
		t.Fatalf("the track table's key = %q, want id bigint", k)
	}
}

// primaryKeyOf lists a table's primary key columns with their types.
const primaryKeyOf = `SELECT string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' ORDER BY array_position(i.indkey, a.attnum))
	FROM pg_index i
	JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
	WHERE i.indrelid = to_regclass(?) AND i.indisprimary`

func TestARowThatLeavesTheQuerysWhereIsSentDeleted(t *testing.T) {
	db, schema := scratch(t)
	table := usersTable(t, db, schema, 3)

	q := activeUsers(schema)
	first := mustTrackQuery[activeUser](t, db, q)

	exec(t, db, `UPDATE `+table+` SET name = 'renamed' WHERE id = 2`)
	exec(t, db, `UPDATE `+table+` SET deleted_at = now() WHERE id = 3`)

	got := mustTrackQuery[activeUser](t, db, q)

	if s := keyed(got); s != "modified:[2] deleted:[3]" {
		t.Fatalf("after an edit and a row leaving the WHERE = %q, want modified:[2] deleted:[3]", s)
	}

	if got[0].Data.Name != "renamed" || got[0].LastHash != first[1].CurrentHash || got[0].CurrentHash == got[0].LastHash {
		t.Fatalf("modified 2 = %+v, want the new name and LastHash = the acked hash %d", got[0], first[1].CurrentHash)
	}

	if d := got[1]; d.Data != (activeUser{}) || d.ID != 0 || d.CurrentHash != 0 || d.LastHash != first[2].CurrentHash {
		t.Fatalf("deleted 3 = %+v, want Key only: zero Data, ID 0, CurrentHash 0, LastHash = the acked hash", d)
	}

	if n := scalar[int64](t, db, `SELECT count(*) FROM `+schema+`_track.active_users_view_track WHERE id = 3`); n != 0 {
		t.Fatal("the ack of a deleted change left its track row")
	}

	// Back in the WHERE: new again. A hard delete in the source: deleted.
	exec(t, db, `UPDATE `+table+` SET deleted_at = NULL WHERE id = 3`)
	exec(t, db, `DELETE FROM `+table+` WHERE id = 1`)

	if s := keyed(mustTrackQuery[activeUser](t, db, q)); s != "new:[3] deleted:[1]" {
		t.Fatalf("a row back in the WHERE and a hard delete = %q, want new:[3] deleted:[1]", s)
	}
}

type membership struct {
	UserID int64
	TeamID int64
	Role   string
}

func TestAQueryWithATwoColumnIdentifierOverAJoinTable(t *testing.T) {
	db, schema := scratch(t)

	// A join table, which TrackTable refuses (only-single-column-keys-are-supported).
	table := schema + ".user_teams"
	exec(t, db, `CREATE TABLE `+table+` (user_id bigint, team_id bigint, role text NOT NULL, PRIMARY KEY (user_id, team_id))`)
	exec(t, db, `INSERT INTO `+table+` VALUES (2, 1, 'a'), (1, 2, 'b'), (1, 1, 'c')`)

	q := &TrackedQuery{
		Name:            schema + ".memberships",
		Query:           `SELECT user_id, team_id, role FROM ` + table,
		IdentifierField: []string{"user_id", "team_id"},
	}

	got, err := trackQuery[membership](t, db, q, false)
	if err != nil {
		t.Fatal(err)
	}

	if s := keyed(got); s != "new:[1 1] new:[1 2] new:[2 1]" {
		t.Fatalf("first run = %q, want every row new in identifier order", s)
	}

	if got[1].Data != (membership{UserID: 1, TeamID: 2, Role: "b"}) {
		t.Fatalf("change [1 2] = %+v", got[1].Data)
	}

	if k := scalar[string](t, db, primaryKeyOf, schema+"_track.memberships_view_track"); k != "user_id bigint, team_id bigint" {
		t.Fatalf("the track table's key = %q, want user_id bigint, team_id bigint", k)
	}

	// AckAll of a query's changes, one listed twice.
	err = AckAll(db, append(got, got[0]))
	if err != nil {
		t.Fatalf("AckAll: %v", err)
	}

	if again := mustTrackQuery[membership](t, db, q); len(again) != 0 {
		t.Fatalf("after AckAll = %q, want nothing", keyed(again))
	}

	exec(t, db, `UPDATE `+table+` SET role = 'edited' WHERE user_id = 1 AND team_id = 2`)
	exec(t, db, `DELETE FROM `+table+` WHERE user_id = 2 AND team_id = 1`)
	exec(t, db, `INSERT INTO `+table+` VALUES (3, 1, 'new')`)

	mixed, err := trackQuery[membership](t, db, q, false)
	if err != nil {
		t.Fatal(err)
	}

	if s := keyed(mixed); s != "modified:[1 2] new:[3 1] deleted:[2 1]" {
		t.Fatalf("mixed = %q", s)
	}

	err = AckAll(db, mixed)
	if err != nil {
		t.Fatalf("AckAll mixed: %v", err)
	}

	if again := mustTrackQuery[membership](t, db, q); len(again) != 0 {
		t.Fatalf("after AckAll mixed = %q, want nothing", keyed(again))
	}

	if n := scalar[int64](t, db, `SELECT count(*) FROM `+schema+`_track.memberships_view_track`); n != 3 {
		t.Fatalf("memberships_view_track rows = %d, want 3", n)
	}
}

func TestAQueryIdentifierCanBeTextTimeAndUUID(t *testing.T) {
	db, schema := scratch(t)

	table := schema + ".codes"
	exec(t, db, `CREATE TABLE `+table+` (code text, at timestamptz, ref uuid NOT NULL UNIQUE, v int NOT NULL, PRIMARY KEY (code, at))`)
	exec(t, db, `INSERT INTO `+table+` VALUES
		('a', '2026-12-26 10:00+07', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 1),
		('a', '2026-12-27 10:00+07', 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12', 2),
		('b', '2026-12-26 10:00+07', 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a13', 3)`)

	type code struct {
		V int
	}

	byCodeAt := &TrackedQuery{Name: schema + ".by_code_at", Query: `SELECT code, at, v FROM ` + table, IdentifierField: []string{"code", "at"}}
	byRef := &TrackedQuery{Name: schema + ".by_ref", Query: `SELECT ref, v FROM ` + table, IdentifierField: []string{"ref"}}

	// by_code_at acked one by one, by_ref with AckAll.
	first := mustTrackQuery[code](t, db, byCodeAt)
	if len(first) != 3 {
		t.Fatalf("by_code_at first run = %q", keyed(first))
	}

	if _, ok := first[0].Key[0].(string); !ok {
		t.Fatalf("a text identifier came as %T, want string", first[0].Key[0])
	}

	if _, ok := first[0].Key[1].(time.Time); !ok {
		t.Fatalf("a timestamptz identifier came as %T, want time.Time", first[0].Key[1])
	}

	refs, err := trackQuery[code](t, db, byRef, false)
	if err != nil || len(refs) != 3 {
		t.Fatalf("by_ref first run = %q, err %v", keyed(refs), err)
	}

	err = AckAll(db, refs)
	if err != nil {
		t.Fatalf("AckAll by uuid: %v", err)
	}

	exec(t, db, `UPDATE `+table+` SET v = 20 WHERE v = 2`)
	exec(t, db, `DELETE FROM `+table+` WHERE v = 3`)

	if s := keyed(mustTrackQuery[code](t, db, byCodeAt)); !strings.HasPrefix(s, "modified:[a ") || !strings.Contains(s, " deleted:[b ") {
		t.Fatalf("by_code_at after an edit and a delete = %q, want one modified [a …] and one deleted [b …]", s)
	}

	changed, err := trackQuery[code](t, db, byRef, false)
	if err != nil || len(changed) != 2 || changed[0].Change != ChangeTypeModified || changed[1].Change != ChangeTypeDeleted {
		t.Fatalf("by_ref after an edit and a delete = %q, err %v", keyed(changed), err)
	}

	err = AckAll(db, changed)
	if err != nil {
		t.Fatalf("AckAll by uuid, mixed: %v", err)
	}

	for _, q := range []*TrackedQuery{byCodeAt, byRef} {
		if again := mustTrackQuery[code](t, db, q); len(again) != 0 {
			t.Fatalf("%s after its acks = %q, want nothing — every key round-tripped", q.Name, keyed(again))
		}
	}
}

func TestAChangedQueryStartsOverFresh(t *testing.T) {
	db, schema := scratch(t)
	usersTable(t, db, schema, 4)

	hashOf := func() string {
		return scalar[string](t, db, `SELECT query_hash FROM `+schema+`_track.tracked_tables WHERE name = 'some_users'`)
	}

	q := &TrackedQuery{Name: schema + ".some_users", Query: `SELECT id, name FROM ` + schema + `.users WHERE id <= 3`, IdentifierField: []string{"id"}}
	if s := keyed(mustTrackQuery[activeUser](t, db, q)); s != "new:[1] new:[2] new:[3]" {
		t.Fatalf("first run = %q", s)
	}

	before := hashOf()

	// A stricter WHERE on one side, a wider one on the other: every row of the new query comes new, and
	// row 1, which the new query no longer returns, is NOT sent as deleted.
	q.Query = `SELECT id, name FROM ` + schema + `.users WHERE id >= 2`
	if s := keyed(mustTrackQuery[activeUser](t, db, q)); s != "new:[2] new:[3] new:[4]" {
		t.Fatalf("after the query changed = %q, want new:[2] new:[3] new:[4] and no deleted:[1]", s)
	}

	if after := hashOf(); after == before {
		t.Fatal("the query changed but its query_hash did not")
	}

	if def := scalar[string](t, db, `SELECT pg_get_viewdef(?::regclass)`, schema+"_track.some_users_view"); !strings.Contains(def, ">= 2") {
		t.Fatalf("the view was not made again from the new query: %s", def)
	}

	if again := mustTrackQuery[activeUser](t, db, q); len(again) != 0 {
		t.Fatalf("the same query again = %q, want nothing", keyed(again))
	}

	// The hash is over the text as given: spacing alone starts over too.
	q.Query += " "
	if s := keyed(mustTrackQuery[activeUser](t, db, q)); s != "new:[2] new:[3] new:[4]" {
		t.Fatalf("after a spacing change = %q, want every row new", s)
	}

	// ...and over IdentifierField.
	q.IdentifierField = []string{"id", "name"}
	if s := keyed(mustTrackQuery[activeUser](t, db, q)); s != "new:[2 name 2] new:[3 name 3] new:[4 name 4]" {
		t.Fatalf("after IdentifierField changed = %q, want every row new under the new key", s)
	}
}

func TestTrackWithQueryDropRemovesTheQuery(t *testing.T) {
	db, schema := scratch(t)
	table := usersTable(t, db, schema, 3)
	ctx := context.Background()

	q := activeUsers(schema)
	mustTrackQuery[activeUser](t, db, q)

	// While the view exists the old system cannot drop a column it reads (README, Operations).
	err := db.Exec(`ALTER TABLE ` + table + ` DROP COLUMN username`).Error
	if err == nil {
		t.Fatal("control: dropping a column the view reads went through — the view should hold it")
	}

	err = TrackWithQueryDrop(ctx, db, q.Name)
	if err != nil {
		t.Fatalf("TrackWithQueryDrop: %v", err)
	}

	if n := scalar[int64](t, db, `SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = ? AND c.relname IN ('active_users_view', 'active_users_view_track')`, schema+"_track"); n != 0 {
		t.Fatalf("%d of the view and its track table left after the drop", n)
	}

	if n := scalar[int64](t, db, `SELECT count(*) FROM `+schema+`_track.tracked_tables WHERE name = 'active_users'`); n != 0 {
		t.Fatal("the tracked_tables row is still there after the drop")
	}

	exec(t, db, `ALTER TABLE `+table+` DROP COLUMN username`)

	// Tracked again under the same name: it starts over, every row new.
	q.Query = `SELECT id, name FROM ` + schema + `.users WHERE deleted_at IS NULL`
	if s := keyed(mustTrackQuery[activeUser](t, db, q)); s != "new:[1] new:[2] new:[3]" {
		t.Fatalf("tracked again after the drop = %q, want every row new", s)
	}

	// A name nothing tracks: nil, nothing touched — also in a schema never tracked at all.
	err = TrackWithQueryDrop(ctx, db, schema+".nothing_here")
	if err != nil {
		t.Fatalf("an unknown name: err = %v, want nil", err)
	}

	untracked := schema + "_other"
	exec(t, db, `CREATE SCHEMA `+untracked)

	t.Cleanup(func() {
		db.Exec(`DROP SCHEMA IF EXISTS ` + untracked + ` CASCADE`)
	})

	err = TrackWithQueryDrop(ctx, db, untracked+".anything")
	if err != nil || trackSchemaExists(t, db, untracked) {
		t.Fatalf("a schema never tracked: err = %v, track schema made = %v — want nil and nothing created", err, trackSchemaExists(t, db, untracked))
	}

	// A tracked TABLE's name is not dropped through it.
	mustTrack[*user](t, db, table)

	err = TrackWithQueryDrop(ctx, db, table)
	if !errors.Is(err, ErrUnsupportedQuery) {
		t.Fatalf("TrackWithQueryDrop of a tracked table: err = %v, want ErrUnsupportedQuery", err)
	}

	if n := scalar[int64](t, db, `SELECT count(*) FROM `+schema+`_track.users_track`); n != 3 {
		t.Fatalf("users_track rows after a refused drop = %d, want 3", n)
	}
}

func TestAQueryRunHoldsItsLockAgainstARunADropAndAChange(t *testing.T) {
	db, schema := scratch(t)
	usersTable(t, db, schema, 2)
	ctx := context.Background()

	q := activeUsers(schema)

	started := make(chan struct{})
	release := make(chan struct{})

	var (
		wg       sync.WaitGroup
		firstErr error
		once     sync.Once
	)

	wg.Add(1)

	go func() {
		defer wg.Done()

		firstErr = TrackWithQuery[activeUser](ctx, db, q, func(ctx context.Context, c Change[activeUser]) error {
			once.Do(func() { close(started) })
			<-release

			return c.Ack(db)
		})
	}()

	<-started

	got, runErr := trackQuery[activeUser](t, db, q, true)
	dropErr := TrackWithQueryDrop(ctx, db, q.Name)

	changed := *q
	changed.Query += " AND id > 0"
	_, changeErr := trackQuery[activeUser](t, db, &changed, true)

	viewLeft := scalar[int64](t, db, `SELECT count(*) FROM pg_views WHERE schemaname = ? AND viewname = 'active_users_view'`, schema+"_track")
	defLeft := scalar[string](t, db, `SELECT pg_get_viewdef(?::regclass)`, schema+"_track.active_users_view")

	close(release)
	wg.Wait()

	if !errors.Is(runErr, ErrStillRunning) || len(got) != 0 {
		t.Fatalf("a run during another: err = %v, sent %d — want ErrStillRunning and nothing sent", runErr, len(got))
	}

	if !errors.Is(dropErr, ErrStillRunning) || !strings.Contains(dropErr.Error(), schema+".active_users") {
		t.Fatalf("a drop during a run: err = %v, want ErrStillRunning naming the query", dropErr)
	}

	if !errors.Is(changeErr, ErrStillRunning) {
		t.Fatalf("a changed query during a run: err = %v, want ErrStillRunning", changeErr)
	}

	if viewLeft != 1 || strings.Contains(defLeft, "> 0") {
		t.Fatalf("during the run the view was dropped or made again: %d left, definition %s", viewLeft, defLeft)
	}

	if firstErr != nil {
		t.Fatalf("the first run: %v", firstErr)
	}

	// The lock went with the first run's transaction.
	if again := mustTrackQuery[activeUser](t, db, q); len(again) != 0 {
		t.Fatalf("after the first run = %q, want nothing left", keyed(again))
	}

	err := TrackWithQueryDrop(ctx, db, q.Name)
	if err != nil {
		t.Fatalf("a drop after the run: %v", err)
	}
}

func TestARefusedQueryCreatesAndChangesNothing(t *testing.T) {
	db, schema := scratch(t)
	usersTable(t, db, schema, 3)

	users := schema + ".users"
	long := strings.Repeat("x", 53)

	cases := []struct {
		label string
		q     *TrackedQuery
		names string // a word the error must carry
	}{
		{"no query at all", nil, "TrackedQuery"},
		{"no name", &TrackedQuery{Query: `SELECT id FROM ` + users, IdentifierField: []string{"id"}}, "Name"},
		{"a name of three parts", &TrackedQuery{Name: "a.b.c", Query: `SELECT id FROM ` + users, IdentifierField: []string{"id"}}, "a.b.c"},
		{"a schema that does not exist", &TrackedQuery{Name: schema + "_nothere.q", Query: `SELECT id FROM ` + users, IdentifierField: []string{"id"}}, "_nothere"},
		{"a name too long", &TrackedQuery{Name: schema + "." + long, Query: `SELECT id FROM ` + users, IdentifierField: []string{"id"}}, "too long"},
		{"no query text", &TrackedQuery{Name: schema + ".q", Query: " ; ", IdentifierField: []string{"id"}}, "Query"},
		{"no identifier", &TrackedQuery{Name: schema + ".q", Query: `SELECT id FROM ` + users}, "IdentifierField"},
		{"an identifier listed twice", &TrackedQuery{Name: schema + ".q", Query: `SELECT id FROM ` + users, IdentifierField: []string{"id", "id"}}, "twice"},
		{"an identifier the result lacks", &TrackedQuery{Name: schema + ".q", Query: `SELECT id, name FROM ` + users, IdentifierField: []string{"id", "user_id"}}, `"user_id"`},
		{"a column returned twice", &TrackedQuery{Name: schema + ".q", Query: `SELECT id, id FROM ` + users, IdentifierField: []string{"id"}}, "twice"},
		{"a column of the package's own", &TrackedQuery{Name: schema + ".q", Query: `SELECT id, name AS san_tm_name FROM ` + users, IdentifierField: []string{"id"}}, "san_tm_name"},
	}

	for _, c := range cases {
		_, err := trackQuery[activeUser](t, db, c.q, true)
		if !errors.Is(err, ErrUnsupportedQuery) || !strings.Contains(err.Error(), c.names) {
			t.Errorf("%s: err = %v, want ErrUnsupportedQuery naming %s", c.label, err, c.names)
		}
	}

	// SQL Postgres refuses: its error, not a refusal of the package's.
	_, err := trackQuery[activeUser](t, db, &TrackedQuery{Name: schema + ".q", Query: `SELECT id FROM ` + schema + `.nothing_here`, IdentifierField: []string{"id"}}, true)
	if err == nil || errors.Is(err, ErrUnsupportedQuery) || !strings.Contains(err.Error(), "nothing_here") {
		t.Errorf("a query on a missing table: err = %v, want Postgres's error naming it", err)
	}

	// A T that is not a struct.
	err = TrackWithQuery[int](context.Background(), db, activeUsers(schema), func(ctx context.Context, c Change[int]) error { return nil })
	if err == nil || !strings.Contains(err.Error(), "struct") {
		t.Errorf("T int: err = %v, want a struct asked for", err)
	}

	if trackSchemaExists(t, db, schema) {
		t.Fatal("a refused query still got a track schema")
	}

	// A query tracked before, sent again changed but refused: its view, hash and acks stay as they were.
	q := activeUsers(schema)
	mustTrackQuery[activeUser](t, db, q)
	hash := scalar[string](t, db, `SELECT query_hash FROM `+schema+`_track.tracked_tables WHERE name = 'active_users'`)

	bad := *q
	bad.Query = `SELECT name FROM ` + users
	_, err = trackQuery[activeUser](t, db, &bad, true)
	if !errors.Is(err, ErrUnsupportedQuery) || !strings.Contains(err.Error(), `"id"`) {
		t.Fatalf("a changed query without its identifier: err = %v, want ErrUnsupportedQuery naming id", err)
	}

	if after := scalar[string](t, db, `SELECT query_hash FROM `+schema+`_track.tracked_tables WHERE name = 'active_users'`); after != hash {
		t.Fatal("a refused change still replaced the query's hash")
	}

	if again := mustTrackQuery[activeUser](t, db, q); len(again) != 0 {
		t.Fatalf("the original query after a refused change = %q, want nothing — its acks kept", keyed(again))
	}
}

func TestATableAndAQueryNeverShareANameOrATrackTable(t *testing.T) {
	db, schema := scratch(t)
	users := usersTable(t, db, schema, 2)

	exec(t, db, `CREATE TABLE `+schema+`.teams_view (id bigint PRIMARY KEY, name text)`)
	exec(t, db, `CREATE TABLE `+schema+`.orders (id bigint PRIMARY KEY, total int)`)
	exec(t, db, `CREATE TABLE `+schema+`.shops_view (id bigint PRIMARY KEY)`)

	mustTrack[*user](t, db, users)
	mustTrack[*user](t, db, schema+".teams_view")

	// A query may not take a tracked table's name, nor a name whose track table is a table's.
	for _, name := range []string{"users", "teams"} {
		q := &TrackedQuery{Name: schema + "." + name, Query: `SELECT id FROM ` + users, IdentifierField: []string{"id"}}

		_, err := trackQuery[activeUser](t, db, q, true)
		if !errors.Is(err, ErrUnsupportedQuery) {
			t.Errorf("a query named %s: err = %v, want ErrUnsupportedQuery", name, err)
		}
	}

	// A table may not take a tracked query's name, nor have the track table a query's is.
	for _, name := range []string{"orders", "shops"} {
		q := &TrackedQuery{Name: schema + "." + name, Query: `SELECT id FROM ` + users, IdentifierField: []string{"id"}}
		mustTrackQuery[activeUser](t, db, q)
	}

	for _, table := range []string{"orders", "shops_view"} {
		_, err := track[*user](t, db, schema+"."+table, true)
		if !errors.Is(err, ErrUnsupportedTable) {
			t.Errorf("TrackTable(%s) beside the query: err = %v, want ErrUnsupportedTable", table, err)
		}
	}

	// Nothing of the refused ones was registered.
	if n := scalar[int64](t, db, `SELECT count(*) FROM `+schema+`_track.tracked_tables`); n != 4 {
		t.Fatalf("tracked_tables rows = %d, want the 2 tables and 2 queries", n)
	}
}

func TestAQueryMassDeleteStopsTheRunBeforeAnythingIsSent(t *testing.T) {
	db, schema := scratch(t)
	table := usersTable(t, db, schema, 120)

	q := activeUsers(schema)
	mustTrackQuery[activeUser](t, db, q)

	// 60 of 120 leave the query's WHERE, one is edited, one is added.
	exec(t, db, `UPDATE `+table+` SET deleted_at = now() WHERE id <= 60`)
	exec(t, db, `UPDATE `+table+` SET name = 'edited' WHERE id = 100`)
	exec(t, db, `INSERT INTO `+table+` (id, name, username) VALUES (1000, 'new', 'new')`)

	got, err := trackQuery[activeUser](t, db, q, true)

	var tooMany *TooManyDeletesError
	if !errors.As(err, &tooMany) || !errors.Is(err, ErrTooManyDeletes) {
		t.Fatalf("60 of 120 gone: err = %v, want a TooManyDeletesError", err)
	}

	if tooMany.Table != schema+".active_users" || tooMany.Deletions != 60 || tooMany.Tracked != 120 || tooMany.LimitPercent != 10 {
		t.Fatalf("error = %+v, want %s.active_users, 60 of 120 over 10", tooMany, schema)
	}

	if len(got) != 0 {
		t.Fatalf("the stopped run sent %q, want nothing at all — not even the new and modified rows", keyed(got))
	}

	exec(t, db, `UPDATE `+schema+`_track.configurations SET value = '60' WHERE name = 'max_delete_percent'`)

	got = mustTrackQuery[activeUser](t, db, q)

	var deleted, other int
	for _, c := range got {
		if c.Change == ChangeTypeDeleted {
			deleted++
		} else {
			other++
		}
	}

	if deleted != 60 || other != 2 {
		t.Fatalf("with the limit raised: %d deleted and %d others, want 60 and 2", deleted, other)
	}
}

func TestQueryFetchesCoverEveryRowOnce(t *testing.T) {
	old := pageSize
	pageSize = 2

	t.Cleanup(func() { pageSize = old })

	db, schema := scratch(t)

	table := schema + ".items"
	exec(t, db, `CREATE TABLE `+table+` (id serial PRIMARY KEY, v text NOT NULL)`)
	exec(t, db, `INSERT INTO `+table+` (v) SELECT 'v'||g FROM generate_series(1, 7) AS g`)

	type item struct {
		V string
	}

	q := &TrackedQuery{Name: schema + ".items_q", Query: `SELECT id, v FROM ` + table, IdentifierField: []string{"id"}}

	if s := keyed(mustTrackQuery[item](t, db, q)); s != "new:[1] new:[2] new:[3] new:[4] new:[5] new:[6] new:[7]" {
		t.Fatalf("first run over fetches of 2 = %q", s)
	}

	// Three deleted rows: more than one fetch of the deleted cursor, after the guard's first.
	exec(t, db, `UPDATE `+table+` SET v = 'edited' WHERE id IN (2, 6)`)
	exec(t, db, `DELETE FROM `+table+` WHERE id IN (1, 4, 7)`)

	if s := keyed(mustTrackQuery[item](t, db, q)); s != "modified:[2] modified:[6] deleted:[1] deleted:[4] deleted:[7]" {
		t.Fatalf("second run over fetches of 2 = %q", s)
	}

	if again := mustTrackQuery[item](t, db, q); len(again) != 0 {
		t.Fatalf("third run = %q, want nothing", keyed(again))
	}

	// A handler error stops the run and comes back wrapped; what was acked stays acked.
	exec(t, db, `UPDATE `+table+` SET v = 'again' WHERE id IN (2, 3, 5)`)

	boom := errors.New("boom")

	err := TrackWithQuery[item](context.Background(), db, q, func(ctx context.Context, c Change[item]) error {
		if c.Key[0] == int64(3) {
			return boom
		}

		return c.Ack(db)
	})
	if !errors.Is(err, boom) {
		t.Fatalf("err = %v, want the handler's error", err)
	}

	if s := keyed(mustTrackQuery[item](t, db, q)); s != "modified:[3] modified:[5]" {
		t.Fatalf("the run after the error = %q, want modified:[3] modified:[5] — row 2 was acked before it", s)
	}
}

func TestAQueryHashDoesNotFollowTheSessionTimeZone(t *testing.T) {
	db, schema := scratch(t)

	table := schema + ".events"
	exec(t, db, `CREATE TABLE `+table+` (id bigint PRIMARY KEY, at timestamptz NOT NULL, amount float8 NOT NULL)`)
	exec(t, db, `INSERT INTO `+table+` VALUES (1, '2026-11-04 10:00+07', 0.1), (2, '2026-01-01 00:00+00', 12.5)`)

	type event struct {
		At     time.Time
		Amount float64
	}

	q := &TrackedQuery{Name: schema + ".events_q", Query: `SELECT id, at, amount FROM ` + table, IdentifierField: []string{"id"}}

	runIn := func(zone string) []Change[event] {
		var got []Change[event]

		err := db.Connection(func(conn *gorm.DB) error {
			defer conn.Exec(`RESET TimeZone`)

			err := conn.Exec(`SELECT set_config('TimeZone', ?, false)`, zone).Error
			if err != nil {
				return err
			}

			return TrackWithQuery[event](context.Background(), conn, q, func(ctx context.Context, c Change[event]) error {
				got = append(got, c)

				return c.Ack(db)
			})
		})
		if err != nil {
			t.Fatalf("run in %s: %v", zone, err)
		}

		return got
	}

	if first := runIn("UTC"); len(first) != 2 {
		t.Fatalf("first run = %q, want 2 new", keyed(first))
	}

	if again := runIn("Asia/Jakarta"); len(again) != 0 {
		t.Fatalf("a run in Asia/Jakarta after one in UTC = %q, want nothing", keyed(again))
	}
}

func TestANullIdentifierStopsTheRun(t *testing.T) {
	db, schema := scratch(t)

	table := schema + ".things"
	exec(t, db, `CREATE TABLE `+table+` (id bigint PRIMARY KEY, code text)`)
	exec(t, db, `INSERT INTO `+table+` VALUES (1, 'a'), (2, NULL)`)

	type thing struct {
		ID int64
	}

	q := &TrackedQuery{Name: schema + ".things_q", Query: `SELECT code, id FROM ` + table, IdentifierField: []string{"code"}}

	got, err := trackQuery[thing](t, db, q, true)
	if err == nil || !strings.Contains(err.Error(), "NULL") || !strings.Contains(err.Error(), `"code"`) {
		t.Fatalf("a NULL identifier: err = %v, want an error naming the column", err)
	}

	if s := keyed(got); s != "new:[a]" {
		t.Fatalf("sent before the NULL = %q, want new:[a]", s)
	}
}

func TestABareQueryNameFollowsTheSearchPath(t *testing.T) {
	db, schema := scratch(t)
	usersTable(t, db, schema, 2)

	var got []Change[activeUser]

	err := db.Connection(func(conn *gorm.DB) error {
		defer conn.Exec(`RESET search_path`)

		err := conn.Exec(`SELECT set_config('search_path', ?, false)`, schema).Error
		if err != nil {
			return err
		}

		q := &TrackedQuery{Name: "Active_Users", Query: `SELECT id, name FROM users`, IdentifierField: []string{"id"}}

		return TrackWithQuery[activeUser](context.Background(), conn, q, func(ctx context.Context, c Change[activeUser]) error {
			got = append(got, c)

			return c.Ack(db)
		})
	})
	if err != nil {
		t.Fatal(err)
	}

	if s := keyed(got); s != "new:[1] new:[2]" {
		t.Fatalf("bare name = %q, want rows 1 and 2", s)
	}

	// Read as Postgres reads a name: unquoted, it folds to lower case.
	if n := scalar[int64](t, db, `SELECT count(*) FROM `+schema+`_track.active_users_view_track`); n != 2 {
		t.Fatalf("the track table landed elsewhere: %s_track.active_users_view_track has %d rows", schema, n)
	}
}

// A view made again on the SAME connection — dropped, then tracked again after the source gained a
// column, so the same SELECT * now returns one column more — must not be read with the columns the
// driver cached for the view before (the run's FETCH carries the view's oid).
func TestAQueryMadeAgainOnOneConnectionReadsItsNewColumns(t *testing.T) {
	db, schema := scratch(t)
	table := usersTable(t, db, schema, 2)
	ctx := context.Background()

	type withNote struct {
		Name string
		Note string
	}

	q := &TrackedQuery{Name: schema + ".all_users", Query: `SELECT * FROM ` + table, IdentifierField: []string{"id"}}

	err := db.Connection(func(conn *gorm.DB) error {
		runOnce := func() ([]Change[withNote], error) {
			var got []Change[withNote]

			err := TrackWithQuery[withNote](ctx, conn, q, func(ctx context.Context, c Change[withNote]) error {
				got = append(got, c)

				return c.Ack(db)
			})

			return got, err
		}

		first, err := runOnce()
		if err != nil || len(first) != 2 {
			return fmt.Errorf("first run: %q, %w", keyed(first), err)
		}

		err = TrackWithQueryDrop(ctx, conn, q.Name)
		if err != nil {
			return err
		}

		err = conn.Exec(`ALTER TABLE ` + table + ` ADD COLUMN note text NOT NULL DEFAULT 'noted'`).Error
		if err != nil {
			return err
		}

		again, err := runOnce()
		if err != nil {
			return fmt.Errorf("the run after the view was made again: %w", err)
		}

		if keyed(again) != "new:[1] new:[2]" || again[0].Data.Note != "noted" {
			return fmt.Errorf("the run after the view was made again = %q, data %+v — want every row new with its note", keyed(again), again[0].Data)
		}

		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
