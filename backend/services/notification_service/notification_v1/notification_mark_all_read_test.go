package notification_v1_test

import (
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// TANDAI SEMUA DIBACA marks every item the team has, for the CALLER only, and the next item written after it stays
// unread — the mark never reaches an item that did not exist yet. Again is a no-op.
func TestNotificationMarkAllRead_MarksWhatExistsForTheCaller(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	w.seedA(t, 3)
	w.notify(t, restockTo("restock-created:920", warehouseB, 920, at(1)))

	w.markAll(t, member(ani))
	w.markAll(t, member(ani))

	if got := count(t, w.db, `SELECT read_through_seq FROM notification_read_marks WHERE team_id = ? AND user_id = ?`, warehouseA, ani); got != 3 {
		t.Fatalf("ani's mark %d, want 3 — warehouse A's head", got)
	}

	if n := count(t, w.db, `SELECT count(*) FROM notification_read_marks WHERE user_id = ? AND team_id <> ?`, ani, warehouseA); n != 0 {
		t.Fatalf("ani's mark-all in warehouse A wrote %d marks elsewhere", n)
	}

	if got := w.unread(t, member(budi)); got != 3 {
		t.Fatalf("budi's count %d after ani's mark-all, want 3", got)
	}

	newer := w.notify(t, restockTo("restock-created:921", warehouseA, 921, at(1)))[0]

	if read := w.readOf(t, member(ani)); read[newer.ID] {
		t.Fatal("an item written after the mark-all reads as read")
	}
}

// The mark only moves FORWARD: a mark-all never lowers a mark already past the head.
func TestNotificationMarkAllRead_NeverMovesBack(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	w.seedA(t, 2)

	err := w.db.Exec(`INSERT INTO notification_read_marks (team_id, user_id, read_through_seq) VALUES (?, ?, 50)`, warehouseA, ani).Error
	if err != nil {
		t.Fatalf("seed a mark: %v", err)
	}

	w.markAll(t, member(ani))

	if got := count(t, w.db, `SELECT read_through_seq FROM notification_read_marks WHERE team_id = ? AND user_id = ?`, warehouseA, ani); got != 50 {
		t.Fatalf("ani's mark %d, want it kept at 50", got)
	}
}

// A team that was never notified has nothing to mark: the call succeeds and writes nothing.
func TestNotificationMarkAllRead_ATeamNeverNotified(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	w.markAll(t, member(ani))

	if n := count(t, w.db, `SELECT count(*) FROM notification_read_marks WHERE team_id = ?`, warehouseA); n != 0 {
		t.Fatalf("%d marks written for a team with no notification", n)
	}

	// The first item after it is unread.
	w.notify(t, restockTo("restock-created:922", warehouseA, 922, at(1)))

	if got := w.unread(t, member(ani)); got != 1 {
		t.Fatalf("ani's count %d, want 1", got)
	}
}
