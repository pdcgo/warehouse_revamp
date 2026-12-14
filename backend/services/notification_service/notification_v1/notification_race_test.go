//go:build raceaudit

// Concurrency audit for notification_service's write and its mark-all (the audit-sql skill). Notify numbers each team's
// items from the team's head row, taken FOR UPDATE (teams in ascending id); NotificationMarkAllRead stores the COMMITTED
// head as the person's mark, in one statement, taking no lock.
//
//	go test -tags raceaudit -p 1 -count=1 -run 'TestRace_|TestInterleave_' -v ./backend/services/notification_service/notification_v1/
package notification_v1_test

import (
	"context"
	"fmt"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// raceTables are the service's tables, children first — the harness empties them before and after.
var raceTables = []string{"notification_reads", "notification_read_marks", "notifications", "notification_heads"}

func raceWorld(t *testing.T) (*san_race.Harness, *notification_v1.Service, *recordingSender) {
	t.Helper()

	h := san_race.New(t, raceTables...)
	sender := &recordingSender{}

	return h, notification_v1.NewService(h.DB(), newFakeMembers(), sender), sender
}

// (a) THE SAME EVENT NOTIFIED TWICE AT THE SAME INSTANT — a redelivery racing the first delivery, eight ways: one row,
// one number, the Sender called once, and every caller answered without an error.
func TestRace_TheSameEventTwiceWritesOnce(t *testing.T) {
	h, svc, sender := raceWorld(t)

	item := restockTo("restock-created:race-a", warehouseA, 1, at(1))

	res := h.Race(t, 8, func(int) error {
		_, err := svc.Notify(context.Background(), []notification_v1.NewNotification{item})

		return err
	})
	res.Report(t)

	if res.Failed() != 0 {
		t.Fatalf("%d of 8 deliveries failed", res.Failed())
	}

	if n := count(t, h.DB(), `SELECT count(*) FROM notifications WHERE team_id = ?`, warehouseA); n != 1 {
		t.Fatalf("%d rows for one event", n)
	}

	if head := count(t, h.DB(), `SELECT last_seq FROM notification_heads WHERE team_id = ?`, warehouseA); head != 1 {
		t.Fatalf("the head moved to %d for one row", head)
	}

	if sender.count() != 1 {
		t.Fatalf("the Sender was called %d times for one row", sender.count())
	}
}

// (b) TANDAI SEMUA DIBACA BESIDE TWO WRITES, many rounds: each round releases two Notifies for one team and one member's
// mark-all at once. Every call succeeds; the team's numbers stay one per item, 1..N in a row, the head at N; and the
// member's read state is exactly "numbered up to the mark" — an item numbered past it (one still being written when the
// mark read the head) is unread. Without the head row's lock two writes take the same number and one fails.
func TestRace_MarkAllBesideNotify(t *testing.T) {
	h, svc, _ := raceWorld(t)

	const rounds = 40

	for round := range rounds {
		res := h.Race(t, 3, func(i int) error {
			if i == 2 {
				_, err := svc.NotificationMarkAllRead(member(ani), connect.NewRequest(&notificationv1.NotificationMarkAllReadRequest{TeamId: warehouseA}))

				return err
			}

			_, err := svc.Notify(context.Background(), []notification_v1.NewNotification{
				restockTo(fmt.Sprintf("restock-created:race-b-%d-%d", round, i), warehouseA, uint64(round*2+i+1), at(round)),
			})

			return err
		})
		if res.Failed() != 0 {
			res.Report(t)
			t.Fatalf("round %d: %d calls failed", round, res.Failed())
		}

		assertNumbering(t, h.DB(), warehouseA, int64((round+1)*2))
	}

	mark := count(t, h.DB(), `SELECT read_through_seq FROM notification_read_marks WHERE team_id = ? AND user_id = ?`, warehouseA, ani)

	unread := count(t, h.DB(), `SELECT count(*) FROM notifications WHERE team_id = ? AND seq > ?`, warehouseA, mark)
	if got := countUnread(t, svc); int64(got) != unread {
		t.Fatalf("ani's count %d, want %d — exactly the items numbered past her mark %d", got, unread, mark)
	}
}

// assertNumbering checks one team's numbers are one per item, 1..want in a row, and its head is want.
func assertNumbering(t *testing.T, db *gorm.DB, team uint64, want int64) {
	t.Helper()

	var got struct {
		N    int64
		Uniq int64
		Low  int64
		High int64
		Head int64
	}

	err := db.Raw(`SELECT count(*) AS n, count(DISTINCT seq) AS uniq, COALESCE(min(seq), 0) AS low, COALESCE(max(seq), 0) AS high,
			(SELECT last_seq FROM notification_heads WHERE team_id = ?) AS head
		FROM notifications WHERE team_id = ?`, team, team).
		Scan(&got).
		Error
	if err != nil {
		t.Fatalf("numbering: %v", err)
	}

	if got.N != want || got.Uniq != want || got.Low != 1 || got.High != want || got.Head != want {
		t.Fatalf("team %d numbering %+v, want %d items numbered 1..%d, head %d", team, got, want, want, want)
	}
}

func countUnread(t *testing.T, svc *notification_v1.Service) uint64 {
	t.Helper()

	res, err := svc.NotificationUnreadCount(member(ani), connect.NewRequest(&notificationv1.NotificationUnreadCountRequest{TeamId: warehouseA}))
	if err != nil {
		t.Fatalf("NotificationUnreadCount: %v", err)
	}

	return res.Msg.GetCount()
}

// (d) TWO TRANSFERS NAMING THE SAME TWO WAREHOUSES, given in opposite orders, many rounds: the write locks the heads in
// ONE order (by team id), so the two never deadlock — every call succeeds and each warehouse's numbers stay 1..N.
func TestRace_TwoTransfersNeverDeadlock(t *testing.T) {
	h, svc, _ := raceWorld(t)

	transfer := func(event string, receiving, other uint64) notification_v1.NewNotification {
		return notification_v1.NewNotification{
			EventID: event, TeamID: receiving,
			Kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED,
			RecordID: 7, ActorTeamID: sellingTeam, ActorTeamName: "Toko Melati",
			OtherTeamID: other, OtherTeamName: "the other", OccurredAt: at(1),
		}
	}

	const rounds = 30

	for round := range rounds {
		res := h.Race(t, 2, func(i int) error {
			event := fmt.Sprintf("warehouse-transfer-created:race-d-%d-%d", round, i)

			items := []notification_v1.NewNotification{transfer(event, warehouseA, warehouseB), transfer(event, warehouseB, warehouseA)}
			if i == 1 {
				items[0], items[1] = items[1], items[0]
			}

			_, err := svc.Notify(context.Background(), items)

			return err
		})
		if res.Count(san_race.Deadlock) != 0 || res.Failed() != 0 {
			res.Report(t)
			t.Fatalf("round %d: %d deadlocks, %d failed", round, res.Count(san_race.Deadlock), res.Failed())
		}
	}

	assertNumbering(t, h.DB(), warehouseA, rounds*2)
	assertNumbering(t, h.DB(), warehouseB, rounds*2)
}
