//go:build perfaudit

// Performance audit for notification_service's reads and its write (the audit-rpc-performance skill), at the volume the
// brief names: one team with ~10,000 notifications over 3 months, ~50 members holding read rows, beside 10 other teams
// of the same size (110,000 notifications, ~170,000 read rows) so every plan is chosen among real neighbours.
//
//	go test -tags perfaudit -p 1 -count=1 -run TestPerf_Notification -v ./backend/services/notification_service/notification_v1/
package notification_v1_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// The pass bar (the skill's *heavy*): a median over 150 ms, a query over 50 ms or more than 5 queries per call is heavy.
const perfBar = 150 * time.Millisecond

const (
	perfItems   = 10_000
	perfMembers = 50
	perfOthers  = 10
	perfMarked  = 331_500 // a member whose Tandai semua dibaca covers the first 9,000
)

type perfWorld struct {
	db    *gorm.DB
	probe *san_perf.Probe
	svc   *notification_v1.Service
}

// perfSetup seeds warehouse A's 10,000 notifications over 90 days (and 10 other teams' alike), 50 members of it each
// holding read rows on a third of its items, and one member's mark at 9,000 — in the test's transaction — then ANALYZEs.
func perfSetup(t *testing.T) *perfWorld {
	t.Helper()

	db := san_testdb.DB(t)

	members := newFakeMembers()
	for i := range perfMembers {
		members.since[[2]uint64{warehouseA, 331_400 + uint64(i)}] = base.AddDate(-1, 0, 0)
	}

	members.since[[2]uint64{warehouseA, perfMarked}] = base.AddDate(-1, 0, 0)

	teams := []uint64{warehouseA}
	for i := range perfOthers {
		teams = append(teams, 9_331_500+uint64(i))
	}

	seed := []string{
		`DELETE FROM notifications`,
		`DELETE FROM notification_heads`,
		`DELETE FROM notification_read_marks`,
		fmt.Sprintf(`INSERT INTO notifications
			(team_id, seq, kind, event_id, record_id, actor_team_id, actor_team_name, occurred_at)
			SELECT t.team, i, 1 + i %% 13, 'perf:' || t.team || ':' || i, i, %d, 'Toko Melati',
			       '%s'::timestamptz - make_interval(secs => (%d - i) * 777)
			FROM unnest(ARRAY[%s]::bigint[]) AS t(team) CROSS JOIN generate_series(1, %d) AS i`,
			sellingTeam, base.Format(time.RFC3339), perfItems, joinIDs(teams), perfItems),
		fmt.Sprintf(`INSERT INTO notification_heads (team_id, last_seq) SELECT unnest(ARRAY[%s]::bigint[]), %d`, joinIDs(teams), perfItems),
		// 50 members of warehouse A, each with read rows on a third of its items (ani among them, with no mark).
		fmt.Sprintf(`INSERT INTO notification_reads (notification_id, user_id)
			SELECT n.id, u.id FROM notifications n
			CROSS JOIN (SELECT 331_400 + g AS id FROM generate_series(0, %d) AS g UNION ALL SELECT %d) AS u
			WHERE n.team_id = %d AND (n.seq + u.id) %% 3 = 0`, perfMembers-1, ani, warehouseA),
		fmt.Sprintf(`INSERT INTO notification_read_marks (team_id, user_id, read_through_seq) VALUES (%d, %d, 9000)`, warehouseA, perfMarked),
		`ANALYZE notifications`,
		`ANALYZE notification_reads`,
		`ANALYZE notification_read_marks`,
		`ANALYZE notification_heads`,
	}

	for _, sql := range seed {
		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("seed: %v\n%s", err, sql)
		}
	}

	w := &perfWorld{}
	w.db, w.probe = san_perf.Wrap(db)
	w.svc = notification_v1.NewService(w.db, members, &recordingSender{})

	t.Logf("seeded: %d notifications, %d read rows",
		count(t, db, `SELECT count(*) FROM notifications`), count(t, db, `SELECT count(*) FROM notification_reads`))

	return w
}

func joinIDs(ids []uint64) string {
	parts := make([]string, 0, len(ids))
	for _, id := range ids {
		parts = append(parts, fmt.Sprint(id))
	}

	return strings.Join(parts, ",")
}

// perfRun warms up, then takes the median of 5 runs: wall, db time, query count.
func perfRun(t *testing.T, w *perfWorld, name string, call func() error) (time.Duration, int) {
	t.Helper()

	err := call()
	if err != nil {
		t.Fatalf("%s warm-up: %v", name, err)
	}

	walls := make([]time.Duration, 0, 5)
	dbs := make([]time.Duration, 0, 5)
	queries := 0

	for i := range 5 {
		w.probe.Reset()

		var runErr error

		wall, dbTime := w.probe.Measure(func() {
			runErr = call()
		})
		if runErr != nil {
			t.Fatalf("%s run %d: %v", name, i, runErr)
		}

		walls = append(walls, wall)
		dbs = append(dbs, dbTime)
		queries = w.probe.Count()
	}

	wall := san_perf.Median(walls)

	t.Logf("PERF %s median=%v db=%v queries=%d", name, wall.Round(time.Microsecond), san_perf.Median(dbs).Round(time.Microsecond), queries)

	for _, q := range w.probe.Queries() {
		if q.Duration > 50*time.Millisecond {
			t.Errorf("%s: a query took %v — heavy: %s", name, q.Duration, q.SQL)
		}
	}

	return wall, queries
}

// explainLast EXPLAINs the last run's SELECTs (never a SAVEPOINT/RELEASE, which EXPLAIN refuses).
func explainLast(t *testing.T, w *perfWorld) []string {
	t.Helper()

	plans := []string{}

	for _, q := range w.probe.Queries() {
		if !strings.HasPrefix(strings.ToUpper(strings.TrimSpace(q.SQL)), "SELECT") {
			continue
		}

		plans = append(plans, san_perf.Explain(t, w.db, q.SQL))
	}

	return plans
}

func noSeqScanOn(t *testing.T, name string, plans []string) {
	t.Helper()

	for _, plan := range plans {
		for _, table := range []string{"notifications", "notification_reads"} {
			if strings.Contains(plan, "Seq Scan on "+table+" ") || strings.Contains(plan, "Seq Scan on "+table+"\n") {
				t.Errorf("%s: a Seq Scan on %s\n%s", name, table, plan)
			}
		}
	}
}

func listCall(w *perfWorld, ctx context.Context, page uint32) func() error {
	return func() error {
		_, err := w.svc.NotificationList(ctx, connect.NewRequest(&notificationv1.NotificationListRequest{
			TeamId: warehouseA, Page: &commonv1.CommonPagination{Page: page, Limit: 20},
		}))

		return err
	}
}

// unreadListCall is the Notifikasi page's *Belum dibaca* — `unread_only` (notifications-open-from-a-menu-item-and-their-page).
func unreadListCall(w *perfWorld, ctx context.Context, page uint32) func() error {
	return func() error {
		_, err := w.svc.NotificationList(ctx, connect.NewRequest(&notificationv1.NotificationListRequest{
			TeamId: warehouseA, Page: &commonv1.CommonPagination{Page: page, Limit: 20}, UnreadOnly: true,
		}))

		return err
	}
}

func countCall(w *perfWorld, ctx context.Context) func() error {
	return func() error {
		_, err := w.svc.NotificationUnreadCount(ctx, connect.NewRequest(&notificationv1.NotificationUnreadCountRequest{TeamId: warehouseA}))

		return err
	}
}

func TestPerf_Notification(t *testing.T) {
	w := perfSetup(t)

	var itemIDs []uint64

	err := w.db.Raw(`SELECT id FROM notifications WHERE team_id = ? ORDER BY seq LIMIT 200`, warehouseA).Scan(&itemIDs).Error
	if err != nil {
		t.Fatalf("read the item ids: %v", err)
	}

	writes := 0
	taps := 0

	// measure runs every read and both writers of the measured tables, labelled — once AFTER (as migrated), then once
	// with an index dropped (BEFORE).
	measure := func(label string, assertReads bool) {
		cases := []struct {
			name string
			call func() error
		}{
			{"NotificationList page 1 (the bell's latest 20), a member with read rows", listCall(w, member(ani), 1)},
			{"NotificationList page 50 (deep), a member with read rows", listCall(w, member(ani), 50)},
			{"NotificationList page 1, a non-member (Root)", listCall(w, rootIn(warehouseA), 1)},
			{"NotificationList unread_only page 1 (Belum dibaca), a member who never marked all (worst case)", unreadListCall(w, member(ani), 1)},
			{"NotificationList unread_only page 20 (deep), a member who never marked all", unreadListCall(w, member(ani), 20)},
			{"NotificationList unread_only page 1, a member whose mark covers 9,000", unreadListCall(w, member(perfMarked), 1)},
			{"NotificationUnreadCount, a member who never marked all (worst case)", countCall(w, member(ani))},
			{"NotificationUnreadCount, a member whose mark covers 9,000", countCall(w, member(perfMarked))},
		}

		for _, c := range cases {
			wall, queries := perfRun(t, w, label+" "+c.name, c.call)

			plans := explainLast(t, w)
			if assertReads {
				noSeqScanOn(t, c.name, plans)

				if wall > perfBar || queries > 5 {
					t.Errorf("%s: HEAVY — median %v, %d queries", c.name, wall, queries)
				}
			}
		}

		// THE WRITERS: Notify (one event, one team — its statements and the transaction around them) and the tap
		// (NotificationMarkRead — one new read row, the writer of notification_reads).
		perfRun(t, w, label+" Notify (one item)", func() error {
			writes++
			_, err := w.svc.Notify(context.Background(), []notification_v1.NewNotification{
				restockTo(fmt.Sprintf("perf-write:%d", writes), warehouseA, uint64(writes), base),
			})

			return err
		})

		perfRun(t, w, label+" NotificationMarkRead (one new read row)", func() error {
			taps++
			_, err := w.svc.NotificationMarkRead(member(budi), connect.NewRequest(&notificationv1.NotificationMarkReadRequest{
				TeamId: warehouseA, NotificationIds: []uint64{itemIDs[taps]},
			}))

			return err
		})

		// The other writer of notification_reads: the daily sweep's batch deletes them with their notifications.
		perfRun(t, w, label+" SweepNotifications (the 100 oldest, their read rows with them)", func() error {
			_, err := w.svc.SweepNotifications(context.Background(), notification_v1.NotificationSweepInput{
				Now: base.AddDate(0, 0, 2), Limit: 100,
			})

			return err
		})
	}

	measure("AFTER", true)

	// BEFORE → AFTER of each index the reads rely on, dropped inside this transaction for one pass.
	for _, index := range []string{"notification_reads_user_idx", "notifications_team_list"} {
		err = w.db.Exec(`SAVEPOINT before_index`).Error
		if err != nil {
			t.Fatalf("savepoint: %v", err)
		}

		err = w.db.Exec(`DROP INDEX ` + index).Error
		if err != nil {
			t.Fatalf("drop %s: %v", index, err)
		}

		measure("BEFORE "+index+" —", false)

		err = w.db.Exec(`ROLLBACK TO SAVEPOINT before_index`).Error
		if err != nil {
			t.Fatalf("rollback to savepoint: %v", err)
		}
	}
}
