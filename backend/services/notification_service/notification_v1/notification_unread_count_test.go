package notification_v1_test

import (
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// THE BELL'S FIGURE is exact and per person: never capped (the screen draws `9+`), one member's reads never lower
// another's, another team's items never counted.
func TestNotificationUnreadCount_ExactAndPerPerson(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	ids := w.seedA(t, 12)
	w.notify(t, restockTo("restock-created:900", warehouseB, 900, at(5)))

	if got := w.unread(t, member(ani)); got != 12 {
		t.Fatalf("ani's count %d, want 12 — exact, past nine", got)
	}

	w.markRead(t, member(ani), ids[0], ids[5])

	if got := w.unread(t, member(ani)); got != 10 {
		t.Fatalf("ani's count after two reads %d, want 10", got)
	}

	if got := w.unread(t, member(budi)); got != 12 {
		t.Fatalf("budi's count %d, want 12 — ani's reads lowered it", got)
	}
}

// A NEW MEMBER counts only what happened since they joined; an act AT the join instant is theirs.
func TestNotificationUnreadCount_SinceTheyJoined(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	w.seedA(t, 6) // minutes 10..60 — citra joined at minute 30

	if got := w.unread(t, member(citra)); got != 4 {
		t.Fatalf("citra's count %d, want 4 (minutes 30, 40, 50, 60)", got)
	}
}

// TANDAI SEMUA DIBACA brings the caller's count to 0; an item written after it counts again.
func TestNotificationUnreadCount_AfterMarkAll(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	w.seedA(t, 4)
	w.markAll(t, member(ani))

	if got := w.unread(t, member(ani)); got != 0 {
		t.Fatalf("ani's count after mark-all %d, want 0", got)
	}

	w.notify(t, restockTo("restock-created:901", warehouseA, 901, at(1)))

	if got := w.unread(t, member(ani)); got != 1 {
		t.Fatalf("ani's count after a new item %d, want 1 — the mark reached an item written after it", got)
	}
}

// A NON-MEMBER's count is 0 — Root acting inside the team, the admin team's monitor — however many are unread for its
// members; and ani's count in another team she is in is that team's own.
func TestNotificationUnreadCount_ANonMemberCountsZero(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	w.seedA(t, 3)

	if got := w.unread(t, rootIn(warehouseA)); got != 0 {
		t.Fatalf("Root inside the warehouse counts %d, want 0", got)
	}

	if got := w.unread(t, monitor(warehouseA)); got != 0 {
		t.Fatalf("the monitor counts %d, want 0", got)
	}

	if got := w.unread(t, as(ani, sellingTeam, 0)); got != 0 {
		t.Fatalf("ani's count in the selling team %d, want 0 — warehouse A's items counted there", got)
	}

	if got := w.unread(t, member(ani)); got != 3 {
		t.Fatalf("ani's count %d, want 3", got)
	}
}
