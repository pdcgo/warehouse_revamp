package notification_v1_test

import (
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// The tap marks the item read for the CALLER, and again is a no-op (idempotent).
func TestNotificationMarkRead_MarksForTheCallerOnce(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	ids := w.seedA(t, 2)

	w.markRead(t, member(ani), ids[0])
	w.markRead(t, member(ani), ids[0], ids[1])
	w.markRead(t, member(ani), ids[0])

	if n := count(t, w.db, `SELECT count(*) FROM notification_reads WHERE user_id = ?`, ani); n != 2 {
		t.Fatalf("%d read rows for ani, want 2", n)
	}

	if n := count(t, w.db, `SELECT count(*) FROM notification_reads WHERE user_id = ?`, budi); n != 0 {
		t.Fatalf("ani's tap wrote %d read rows for budi", n)
	}

	if got := w.unread(t, member(ani)); got != 0 {
		t.Fatalf("ani's count %d after reading both", got)
	}
}

// AN ID THAT IS NOT THIS TEAM'S is never written — another team's item, an id that does not exist — and never refuses
// the batch: the team's own ids in the same call are marked (as a batch of orders moves what it can).
func TestNotificationMarkRead_AnotherTeamsIdIsNeverWritten(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	own := w.seedA(t, 1)[0]
	theirs := w.notify(t, restockTo("restock-created:910", warehouseB, 910, at(1)))[0].ID
	missing := theirs + 1_000_000

	w.markRead(t, member(ani), theirs, own, missing)

	if n := count(t, w.db, `SELECT count(*) FROM notification_reads WHERE notification_id = ?`, theirs); n != 0 {
		t.Fatalf("warehouse B's item got %d read rows from warehouse A's member", n)
	}

	if n := count(t, w.db, `SELECT count(*) FROM notification_reads WHERE notification_id = ? AND user_id = ?`, own, ani); n != 1 {
		t.Fatalf("the team's own item got %d read rows, want 1", n)
	}

	// The same id named in ANOTHER team's scope: warehouse B's member cannot mark warehouse A's item through B.
	w.markRead(t, as(budi, warehouseB, 0), own)

	if n := count(t, w.db, `SELECT count(*) FROM notification_reads WHERE notification_id = ? AND user_id = ?`, own, budi); n != 0 {
		t.Fatalf("warehouse A's item was marked through warehouse B's scope")
	}
}
