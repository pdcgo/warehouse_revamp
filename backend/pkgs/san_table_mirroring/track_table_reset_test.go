package san_table_mirroring

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
)

// a-table-is-started-over-with-tracktablereset. Same harness as track_table_test.go: real Postgres,
// each test in its own stm_<random> schema, committed and dropped at the end.

func TestAResetSendsEveryRowNewAndTheGuardDoesNotTrip(t *testing.T) {
	db, schema := scratch(t)
	table := usersTable(t, db, schema, 120)
	mustTrack[*user](t, db, table)

	// 60 of 120 gone and one row edited since the last run.
	exec(t, db, `DELETE FROM `+table+` WHERE id <= 60`)
	exec(t, db, `UPDATE `+table+` SET name = 'edited' WHERE id = 100`)

	// The control: without a reset the delete guard stops this run.
	_, err := track[*user](t, db, table, false)
	if !errors.Is(err, ErrTooManyDeletes) {
		t.Fatalf("control, before the reset: err = %v, want the guard to stop 60 of 120 deleted", err)
	}

	err = TrackTableReset(context.Background(), db, table)
	if err != nil {
		t.Fatalf("TrackTableReset: %v", err)
	}

	if n := scalar[int64](t, db, `SELECT count(*) FROM `+schema+`_track.users_track`); n != 0 {
		t.Fatalf("users_track rows after the reset = %d, want 0", n)
	}

	if n := scalar[int64](t, db, `SELECT count(*) FROM `+schema+`_track.tracked_tables WHERE table_name = 'users'`); n != 1 {
		t.Fatalf("tracked_tables rows for users after the reset = %d, want the row kept", n)
	}

	got, err := track[*user](t, db, table, true)
	if err != nil {
		t.Fatalf("the run after the reset: err = %v, want no guard stop — nothing counts as deleted", err)
	}

	if len(got) != 60 {
		t.Fatalf("the run after the reset sent %d changes (%q), want the 60 rows left, every one new", len(got), summary(got))
	}

	for i, c := range got {
		if c.Change != ChangeTypeNew || c.ID != uint64(61+i) || c.LastHash != 0 {
			t.Fatalf("change %d = %s:%d LastHash %d, want new:%d with LastHash 0", i, c.Change, c.ID, c.LastHash, 61+i)
		}
	}

	// The edited row comes as new too, with its data as it is now.
	if got[39].ID != 100 || got[39].Data.Name != "edited" {
		t.Fatalf("change for id 100 = %+v (data %+v), want the edited row", got[39], got[39].Data)
	}

	if again := mustTrack[*user](t, db, table); len(again) != 0 {
		t.Fatalf("the run after that = %q, want nothing — every row was acked", summary(again))
	}
}

func TestAResetDuringARunReturnsErrStillRunningAndEmptiesNothing(t *testing.T) {
	db, schema := scratch(t)
	table := usersTable(t, db, schema, 3)
	mustTrack[*user](t, db, table)

	// One edited row, so the next run calls its handler — and holds the lock — while the reset tries.
	exec(t, db, `UPDATE `+table+` SET name = 'edited' WHERE id = 2`)

	started := make(chan struct{})
	release := make(chan struct{})

	var (
		wg     sync.WaitGroup
		runErr error
		once   sync.Once
	)

	wg.Add(1)

	go func() {
		defer wg.Done()

		runErr = TrackTable[*user](context.Background(), db, table, func(ctx context.Context, c Change[*user]) error {
			once.Do(func() { close(started) })
			<-release

			return c.Ack(db)
		})
	}()

	<-started

	resetErr := TrackTableReset(context.Background(), db, table)
	kept := scalar[int64](t, db, `SELECT count(*) FROM `+schema+`_track.users_track`)

	close(release)
	wg.Wait()

	if !errors.Is(resetErr, ErrStillRunning) || !strings.Contains(resetErr.Error(), schema+".users") {
		t.Fatalf("a reset during a run: err = %v, want ErrStillRunning naming %s.users", resetErr, schema)
	}

	if kept != 3 {
		t.Fatalf("users_track rows after the refused reset = %d, want all 3 kept", kept)
	}

	if runErr != nil {
		t.Fatalf("the run: %v", runErr)
	}

	// The lock went with the run's transaction: now the reset goes through.
	err := TrackTableReset(context.Background(), db, table)
	if err != nil {
		t.Fatalf("a reset after the run: %v", err)
	}

	if s := summary(mustTrack[*user](t, db, table)); s != "new:1 new:2 new:3" {
		t.Fatalf("the run after the reset = %q, want every row new", s)
	}
}

func TestAResetRefusesWhatTrackTableRefusesAndCreatesNothing(t *testing.T) {
	db, schema := scratch(t)
	ctx := context.Background()

	exec(t, db, `CREATE TABLE `+schema+`.user_teams (user_id bigint, team_id bigint, PRIMARY KEY (user_id, team_id))`)
	exec(t, db, `CREATE TABLE `+schema+`.codes (code text PRIMARY KEY)`)

	for _, name := range []string{"user_teams", "codes"} {
		err := TrackTableReset(ctx, db, schema+"."+name)
		if !errors.Is(err, ErrUnsupportedTable) {
			t.Errorf("%s: err = %v, want ErrUnsupportedTable", name, err)
		}
	}

	err := TrackTableReset(ctx, db, schema+".nothing_here")
	if !errors.Is(err, ErrTableNotFound) {
		t.Errorf("a missing table: err = %v, want ErrTableNotFound", err)
	}

	// A supported table that was never tracked has nothing to empty.
	table := usersTable(t, db, schema, 2)

	err = TrackTableReset(ctx, db, table)
	if err != nil {
		t.Fatalf("a table never tracked: err = %v, want nil", err)
	}

	if n := scalar[int64](t, db, `SELECT count(*) FROM pg_namespace WHERE nspname = ?`, schema+"_track"); n != 0 {
		t.Fatal("a reset created a track schema")
	}

	if s := summary(mustTrack[*user](t, db, table)); s != "new:1 new:2" {
		t.Fatalf("its first run after the reset = %q, want the usual first run", s)
	}
}
