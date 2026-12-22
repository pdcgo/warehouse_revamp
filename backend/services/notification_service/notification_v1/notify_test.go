package notification_v1_test

import (
	"context"
	"testing"
	"time"

	"connectrpc.com/connect"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_service_models"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// The write keeps what the item shows, frozen — kind, record, the acting team's id and name, a transfer's other
// warehouse, when it happened — numbers the team's items one after another from its head, and hands each written row
// to the Sender.
func TestNotify_WritesNumbersAndSends(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	transferA := notification_v1.NewNotification{
		EventID: "warehouse-transfer-created:7", TeamID: warehouseA,
		Kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED,
		RecordID: 7, ActorTeamID: sellingTeam, ActorTeamName: "Toko Melati",
		OtherTeamID: warehouseB, OtherTeamName: "Gudang Bekasi", OccurredAt: at(5),
	}
	transferB := transferA
	transferB.TeamID, transferB.OtherTeamID, transferB.OtherTeamName = warehouseB, warehouseA, "Gudang Cikarang"

	first := w.notify(t, restockTo("restock-created:41", warehouseA, 41, at(1)))
	both := w.notify(t, transferB, transferA)

	if len(first) != 1 || len(both) != 2 {
		t.Fatalf("wrote %d then %d rows, want 1 then 2 (one event, two warehouses)", len(first), len(both))
	}

	// One lock order: by receiving team, whatever order they were given in.
	if both[0].TeamID != warehouseA || both[1].TeamID != warehouseB {
		t.Fatalf("written teams %d, %d — want A then B", both[0].TeamID, both[1].TeamID)
	}

	// Each team's own running number: A's restock 1 then its transfer 2; B's transfer 1.
	if first[0].Seq != 1 || both[0].Seq != 2 || both[1].Seq != 1 {
		t.Fatalf("seqs %d, %d, %d — want 1, 2, 1", first[0].Seq, both[0].Seq, both[1].Seq)
	}

	if heads := count(t, w.db, `SELECT last_seq FROM notification_heads WHERE team_id = ?`, warehouseA); heads != 2 {
		t.Fatalf("warehouse A's head %d, want 2", heads)
	}

	got := both[1]
	if got.Kind != int16(notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED) ||
		got.RecordID != 7 || got.ActorTeamID != sellingTeam || got.ActorTeamName != "Toko Melati" ||
		got.OtherTeamID != warehouseA || got.OtherTeamName != "Gudang Cikarang" || !got.OccurredAt.Equal(at(5)) ||
		got.EventID != "warehouse-transfer-created:7" || got.ID == 0 {
		t.Fatalf("B's row %+v", got)
	}

	if w.sender.count() != 3 {
		t.Fatalf("the Sender was handed %d rows, want 3", w.sender.count())
	}
}

// A redelivered event writes NOTHING: no row, no number used, nothing sent — keyed on (event id, receiving team).
func TestNotify_ARedeliveryWritesNothing(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	item := restockTo("restock-created:42", warehouseA, 42, at(1))

	w.notify(t, item)

	again := w.notify(t, item)
	if len(again) != 0 {
		t.Fatalf("the redelivery wrote %d rows", len(again))
	}

	if n := count(t, w.db, `SELECT count(*) FROM notifications WHERE team_id = ?`, warehouseA); n != 1 {
		t.Fatalf("%d rows for warehouse A, want 1", n)
	}

	if heads := count(t, w.db, `SELECT last_seq FROM notification_heads WHERE team_id = ?`, warehouseA); heads != 1 {
		t.Fatalf("the redelivery moved the head to %d", heads)
	}

	if w.sender.count() != 1 {
		t.Fatalf("the Sender was handed %d rows, want 1 — the redelivery sent again", w.sender.count())
	}

	// The next event is numbered right after: the redelivery used no number.
	next := w.notify(t, restockTo("restock-created:43", warehouseA, 43, at(2)))
	if len(next) != 1 || next[0].Seq != 2 {
		t.Fatalf("the next event %+v, want seq 2", next)
	}
}

// An act never notifies its own team: an item whose receiving team IS the acting team is skipped — not an error, not
// written, not sent.
func TestNotify_TheActorsOwnTeamIsSkipped(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	own := restockTo("restock-created:44", sellingTeam, 44, at(1))

	written := w.notify(t, own, restockTo("restock-created:44", warehouseA, 44, at(1)))
	if len(written) != 1 || written[0].TeamID != warehouseA {
		t.Fatalf("wrote %+v, want warehouse A's only", written)
	}

	if n := count(t, w.db, `SELECT count(*) FROM notifications WHERE team_id = ?`, sellingTeam); n != 0 {
		t.Fatalf("the acting team got %d rows", n)
	}

	if w.sender.count() != 1 {
		t.Fatalf("sent %d, want 1", w.sender.count())
	}
}

// An item the write cannot keep — no event id, no team, no kind, no record, no acting team, no time — refuses the WHOLE
// call with InvalidArgument, the valid items beside it unwritten: the caller's bug, which a redelivery will not fix.
func TestNotify_AnIncompleteItemRefusesTheCall(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	good := restockTo("restock-created:45", warehouseA, 45, at(1))

	broken := map[string]func(n *notification_v1.NewNotification){
		"no event id":    func(n *notification_v1.NewNotification) { n.EventID = "" },
		"no team":        func(n *notification_v1.NewNotification) { n.TeamID = 0 },
		"no kind":        func(n *notification_v1.NewNotification) { n.Kind = 0 },
		"no record":      func(n *notification_v1.NewNotification) { n.RecordID = 0 },
		"no acting team": func(n *notification_v1.NewNotification) { n.ActorTeamID = 0 },
		"no time":        func(n *notification_v1.NewNotification) { n.OccurredAt = time.Time{} },
	}

	for what, breakIt := range broken {
		bad := restockTo("restock-created:46", warehouseB, 46, at(1))
		breakIt(&bad)

		_, err := w.svc.Notify(context.Background(), []notification_v1.NewNotification{good, bad})
		wantCode(t, what, err, connect.CodeInvalidArgument)

		refused := refusalOf(t, err).GetNotificationInvalid()
		if refused == nil || refused.GetEventId() != bad.EventID || refused.GetTeamId() != bad.TeamID {
			t.Fatalf("%s: case %v, want notification_invalid naming event %q, team %d", what, refused, bad.EventID, bad.TeamID)
		}
	}

	if n := count(t, w.db, `SELECT count(*) FROM notifications WHERE team_id IN ?`, testTeams); n != 0 {
		t.Fatalf("%d rows written beside a refused item", n)
	}

	if w.sender.count() != 0 {
		t.Fatalf("sent %d for a refused call", w.sender.count())
	}
}

// A failed push never loses the notification (the-notifications-are-pushed-through-fcm, *sending*): Notify succeeds,
// the row is saved, and the bell has it.
func TestNotify_ASenderErrorKeepsTheNotification(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))
	w.sender.fail = errPushDown

	written, err := w.svc.Notify(context.Background(), []notification_v1.NewNotification{restockTo("restock-created:47", warehouseA, 47, at(1))})
	if err != nil {
		t.Fatalf("Notify failed with the push: %v", err)
	}

	if len(written) != 1 || w.sender.count() != 1 {
		t.Fatalf("wrote %d, sent %d — want 1 and 1", len(written), w.sender.count())
	}

	if got := w.unread(t, member(ani)); got != 1 {
		t.Fatalf("the bell counts %d, want 1 — the failed push lost the notification", got)
	}
}

// The Sender runs AFTER the commit, never inside it: it sees its row from a FRESH connection. Committing — on the shared
// pool, its rows cleaned up by team.
func TestNotify_TheSenderRunsAfterTheCommit(t *testing.T) {
	pool := san_testdb.Pool(t)

	emptyTeams(t, pool)
	t.Cleanup(func() { emptyTeams(t, pool) })

	w := &world{db: pool, members: newFakeMembers(), sender: &recordingSender{}}
	w.svc = notification_v1.NewService(pool, w.members, w.sender)

	seen := map[uint64]int64{}
	w.sender.onSend = func(n *notification_service_models.Notification) {
		// The pool hands this read a connection other than the write's — it sees only what is committed. The FIRST
		// sight counts: a push made inside the write sees nothing.
		if _, again := seen[n.ID]; !again {
			seen[n.ID] = count(t, pool, `SELECT count(*) FROM notifications WHERE id = ?`, n.ID)
		}
	}

	written := w.notify(t, restockTo("restock-created:48", warehouseA, 48, at(1)))
	if len(written) != 1 {
		t.Fatalf("wrote %d rows", len(written))
	}

	if seen[written[0].ID] != 1 {
		t.Fatalf("the Sender saw %d committed rows for its notification — it ran inside the write", seen[written[0].ID])
	}
}
