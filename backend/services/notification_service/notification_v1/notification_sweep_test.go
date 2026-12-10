package notification_v1_test

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"time"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// The sweep's clock: 3 months before it is the cutoff.
var (
	sweepNow    = time.Date(2026, 12, 9, 10, 0, 0, 0, time.UTC)
	sweepCutoff = time.Date(2026, 9, 9, 10, 0, 0, 0, time.UTC)
)

// sweepWorld is a world whose table holds ONLY this test's notifications (inside its transaction), so a run's count is
// exactly what this test wrote.
func sweepWorld(t *testing.T) *world {
	t.Helper()

	db := san_testdb.DB(t)

	err := db.Exec(`DELETE FROM notifications`).Error
	if err != nil {
		t.Fatalf("emptying notifications: %v", err)
	}

	return newWorld(t, db)
}

// happenedAt writes one notification for warehouse A that happened at `when`, read by ani, and answers its id.
func (w *world) happenedAt(t *testing.T, n int, when time.Time) uint64 {
	t.Helper()

	id := w.notify(t, restockTo(eventID("restock-created", 5000+n), warehouseA, uint64(5000+n), when))[0].ID
	w.markRead(t, member(ani), id)

	return id
}

func (w *world) sweep(t *testing.T, ctx context.Context, limit int) notification_v1.NotificationSweepResult {
	t.Helper()

	result, err := w.svc.SweepNotifications(ctx, notification_v1.NotificationSweepInput{Now: sweepNow, Limit: limit})
	if err != nil {
		t.Fatalf("SweepNotifications: %v", err)
	}

	return result
}

func exists(t *testing.T, db *gorm.DB, id uint64) bool {
	t.Helper()

	return count(t, db, `SELECT count(*) FROM notifications WHERE id = ?`, id) == 1
}

// notifications-and-device-tokens-are-cleaned-up-after-three-months: a notification that happened more than 3 months
// ago goes, read or unread, its read rows with it; one exactly 3 months old and the one a day younger stay.
func TestSweepNotifications_DeletesAtThreeMonthsAndKeepsTheDayBefore(t *testing.T) {
	w := sweepWorld(t)

	old := w.happenedAt(t, 1, sweepCutoff.Add(-time.Second))
	oldUnread := w.notify(t, restockTo("restock-created:5002", warehouseB, 5002, sweepCutoff.AddDate(0, 0, -20)))[0].ID
	exactly := w.happenedAt(t, 3, sweepCutoff)
	dayBefore := w.happenedAt(t, 4, sweepCutoff.AddDate(0, 0, 1))

	result := w.sweep(t, context.Background(), 0)

	if !result.Cutoff.Equal(sweepCutoff) || result.Swept != 2 || result.More {
		t.Fatalf("the run %+v, want cutoff %v, 2 swept, nothing more", result, sweepCutoff)
	}

	if exists(t, w.db, old) || exists(t, w.db, oldUnread) {
		t.Fatal("a notification over 3 months old is still there")
	}

	if !exists(t, w.db, exactly) || !exists(t, w.db, dayBefore) {
		t.Fatal("a notification 3 months old or younger was swept")
	}

	if n := count(t, w.db, `SELECT count(*) FROM notification_reads WHERE notification_id = ?`, old); n != 0 {
		t.Fatalf("the swept notification left %d read rows", n)
	}

	if n := count(t, w.db, `SELECT count(*) FROM notification_reads WHERE notification_id IN ?`, []uint64{exactly, dayBefore}); n != 2 {
		t.Fatalf("the kept notifications have %d read rows, want 2", n)
	}

	// The list no longer has it: it simply left.
	if read := w.readOf(t, member(ani)); len(read) != 2 {
		t.Fatalf("the list holds %d items after the sweep, want 2", len(read))
	}
}

// A second run the same day finds nothing and touches nothing.
func TestSweepNotifications_ASecondRunIsANoOp(t *testing.T) {
	w := sweepWorld(t)

	w.happenedAt(t, 1, sweepCutoff.AddDate(0, -1, 0))
	kept := w.happenedAt(t, 2, sweepNow)

	w.sweep(t, context.Background(), 0)

	if again := w.sweep(t, context.Background(), 0); again.Swept != 0 || again.More {
		t.Fatalf("the second run %+v, want nothing", again)
	}

	if !exists(t, w.db, kept) {
		t.Fatal("the second run swept a fresh notification")
	}
}

// A run is BOUNDED: it stops at its limit, oldest first, says more are left, and the next run takes the rest.
func TestSweepNotifications_ARunStopsAtItsLimit(t *testing.T) {
	w := sweepWorld(t)

	var ids []uint64
	for i := range 5 {
		ids = append(ids, w.happenedAt(t, i, sweepCutoff.AddDate(0, 0, -10+i)))
	}

	first := w.sweep(t, context.Background(), 3)
	if first.Swept != 3 || !first.More {
		t.Fatalf("the first run %+v, want 3 swept and more left", first)
	}

	if exists(t, w.db, ids[0]) || exists(t, w.db, ids[2]) || !exists(t, w.db, ids[3]) {
		t.Fatal("the bounded run did not take the OLDEST three")
	}

	second := w.sweep(t, context.Background(), 3)
	if second.Swept != 2 || second.More {
		t.Fatalf("the second run %+v, want the last 2 and nothing more", second)
	}
}

// More than one transaction's worth in one run: every one goes, and the run ends saying nothing is left.
func TestSweepNotifications_ARunSpansSeveralBatches(t *testing.T) {
	w := sweepWorld(t)

	err := w.db.Exec(`INSERT INTO notifications
		(team_id, seq, kind, event_id, record_id, actor_team_id, actor_team_name, occurred_at)
		SELECT ?, i, 1, 'restock-created:batch-' || i, i, ?, 'Toko Melati', ?::timestamptz - make_interval(mins => i)
		FROM generate_series(1, 2500) AS i`, warehouseA, sellingTeam, sweepCutoff).Error
	if err != nil {
		t.Fatalf("seed: %v", err)
	}

	result := w.sweep(t, context.Background(), 0)
	if result.Swept != 2500 || result.More {
		t.Fatalf("the run %+v, want all 2500 over three batches", result)
	}

	if n := count(t, w.db, `SELECT count(*) FROM notifications WHERE team_id = ?`, warehouseA); n != 0 {
		t.Fatalf("%d left", n)
	}
}

// A run whose context ends (the server stopping) rolls its batch back: nothing deleted, the next start sweeps it.
func TestSweepNotifications_AStoppedRunDeletesNothing(t *testing.T) {
	w := sweepWorld(t)

	old := w.happenedAt(t, 1, sweepCutoff.AddDate(0, -1, 0))

	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	_, err := w.svc.SweepNotifications(ctx, notification_v1.NotificationSweepInput{Now: sweepNow})
	if err == nil {
		t.Fatal("a stopped run answered no error")
	}

	if !exists(t, w.db, old) {
		t.Fatal("a stopped run deleted its batch")
	}
}

// Two instances never sweep at once: while another session holds the sweep's lock, a run stops with
// ErrNotificationSweepRunning and deletes nothing.
func TestSweepNotifications_ASecondInstanceStops(t *testing.T) {
	w := sweepWorld(t)

	old := w.happenedAt(t, 1, sweepCutoff.AddDate(0, -1, 0))

	other := san_testdb.Pool(t).Begin()
	defer other.Rollback()

	err := other.Exec(`SELECT pg_advisory_xact_lock(hashtext('notification_service'), hashtext('notification-sweep'))`).Error
	if err != nil {
		t.Fatalf("the other instance's lock: %v", err)
	}

	_, err = w.svc.SweepNotifications(context.Background(), notification_v1.NotificationSweepInput{Now: sweepNow})
	if !errors.Is(err, notification_v1.ErrNotificationSweepRunning) {
		t.Fatalf("a run beside another instance's: %v, want ErrNotificationSweepRunning", err)
	}

	if !exists(t, w.db, old) {
		t.Fatal("the second instance deleted while the first held the lock")
	}
}

// The daily ticker: nothing before `first`, then a run each `every` after the last one ended, and it stops when the
// server does.
func TestSweepNotificationsEvery_RunsOnItsTicksAndStops(t *testing.T) {
	var runs atomic.Int32

	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})

	go func() {
		notification_v1.RunEvery(ctx, 20*time.Millisecond, 10*time.Millisecond, func(context.Context) {
			if runs.Add(1) == 3 {
				cancel()
			}
		})
		close(done)
	}()

	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("the ticker did not stop after its context ended")
	}

	if got := runs.Load(); got != 3 {
		t.Fatalf("%d runs, want 3", got)
	}

	// Before its first tick, it runs nothing.
	var early atomic.Int32

	ctx, cancel = context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()

	notification_v1.RunEvery(ctx, time.Hour, time.Hour, func(context.Context) { early.Add(1) })

	if early.Load() != 0 {
		t.Fatal("ran before its first tick")
	}
}
