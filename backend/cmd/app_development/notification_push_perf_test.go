//go:build perfaudit

// Performance probe for notification_service's push handlers through the REAL seams (the audit-rpc-performance skill):
// one event in, the lookups (a cancelled restock's or transfer's warehouses from inventory's rows, the names through
// TeamByIds), then Notify. Seeded beside 20,000 restocks and 20,000 transfers so the lookups' plans are chosen among
// real neighbours; Notify's own reads and writes at 10,000 items a team are part A's probe
// (notification_v1/notification_perf_test.go).
//
//	go test -tags perfaudit -p 1 -count=1 -run TestPerf_NotificationPush -v ./backend/cmd/app_development/
package main

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
	team_v1 "github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
)

const perfPushRecords = 20_000

func TestPerf_NotificationPush(t *testing.T) {
	db := san_testdb.DB(t)
	selling, whA, whB, _ := notificationTeams(t, db)

	// The neighbours: 20,000 restocks and 20,000 transfers of other teams, and 2,000 other teams.
	for _, sql := range []string{
		`INSERT INTO restocks (team_id, warehouse_id, status, receipt)
			SELECT 9000000 + (g % 50), 9100000 + (g % 7), 'ongoing', '' FROM generate_series(1, ?) g`,
		`INSERT INTO warehouse_transfers (team_id, from_warehouse_id, to_warehouse_id, status)
			SELECT 9000000 + (g % 50), 9100000 + (g % 7), 9100100 + (g % 7), 'created' FROM generate_series(1, ?) g`,
		`INSERT INTO teams (type, name, team_code)
			SELECT CASE WHEN g % 2 = 0 THEN 'selling' ELSE 'warehouse' END, 'Perf team ' || g, 'PRF331X' || g
			FROM generate_series(1, ? / 10) g`,
	} {
		err := db.Exec(sql, perfPushRecords).Error
		if err != nil {
			t.Fatalf("seed: %v", err)
		}
	}

	for _, table := range []string{"restocks", "warehouse_transfers", "teams"} {
		err := db.Exec(`ANALYZE ` + table).Error
		if err != nil {
			t.Fatalf("analyze %s: %v", table, err)
		}
	}

	restockID := notificationRestock(t, db, selling.ID, whA.ID, "JNE-NOTIF-PERF-1")
	transferID := notificationTransfer(t, db, selling.ID, whA.ID, whB.ID, "JNE-NOTIF-PERF-2")

	probed, probe := san_perf.Wrap(db)

	mux := http.NewServeMux()
	records := NewNotificationRecords(probed)
	lookups := notification_service.Lookups{
		Teams:     NewNotificationTeamNamer(team_v1.NewService(probed, nil, nil)),
		Restocks:  records,
		Transfers: records,
	}
	notification_service.NewRegister(mux, notification_v1.NewService(probed, nil, notification_v1.NewNoopSender()), lookups,
		notification_v1.NewFakePushTransport(), connect.WithInterceptors())()

	at := timestamppb.New(time.Date(2026, 12, 9, 9, 0, 0, 0, time.UTC))

	cases := []struct {
		name  string
		sub   string
		event func(n int) *eventsv1.Event
	}{
		{"restock-created (no lookup, one team)", notification_service.RestockCreatedSubscription, func(n int) *eventsv1.Event {
			id := fmt.Sprintf("restock-created:perf-%d", n)

			return &eventsv1.Event{EventId: id, AggregateId: id, OccurredAt: at,
				Message: &eventsv1.Event_RestockCreated{RestockCreated: &eventsv1.RestockCreated{
					RestockId: restockID, TeamId: selling.ID, WarehouseId: whA.ID,
				}}}
		}},
		{"restock-cancelled (the restock's warehouse, one team)", notification_service.RestockCancelledSubscription, func(n int) *eventsv1.Event {
			id := fmt.Sprintf("restock-cancelled:perf-%d", n)

			return &eventsv1.Event{EventId: id, AggregateId: id, OccurredAt: at,
				Message: &eventsv1.Event_RestockCancelled{RestockCancelled: &eventsv1.RestockCancelled{
					RestockId: restockID, TeamId: selling.ID,
				}}}
		}},
		{"warehouse-transfer-cancelled (the transfer's A and B, two teams)", notification_service.WarehouseTransferCancelledSubscription, func(n int) *eventsv1.Event {
			id := fmt.Sprintf("warehouse-transfer-cancelled:perf-%d", n)

			return &eventsv1.Event{EventId: id, AggregateId: id, OccurredAt: at,
				Message: &eventsv1.Event_WarehouseTransferCancelled{WarehouseTransferCancelled: &eventsv1.WarehouseTransferCancelled{
					TransferId: transferID, TeamId: selling.ID,
				}}}
		}},
	}

	const runs = 20

	for _, c := range cases {
		// Warm-up, then the timed runs — each a NEW event, so every run writes.
		pushEvent(t, mux, c.sub, c.event(-1))

		walls := make([]time.Duration, 0, runs)
		dbs := make([]time.Duration, 0, runs)
		queries := 0

		for n := range runs {
			probe.Reset()

			wall, dbTime := probe.Measure(func() {
				pushEvent(t, mux, c.sub, c.event(n))
			})

			walls = append(walls, wall)
			dbs = append(dbs, dbTime)
			queries = probe.Count()
		}

		t.Logf("PERF %s: median wall=%v db=%v queries=%d", c.name,
			san_perf.Median(walls).Round(time.Microsecond), san_perf.Median(dbs).Round(time.Microsecond), queries)

		for _, q := range probe.Queries() {
			t.Logf("    %8v  %s", q.Duration.Round(time.Microsecond), perfShape(q.SQL))
		}

		// EXPLAIN the SELECTs the handler adds — the lookups; Notify's own statements are part A's probe.
		for _, q := range probe.Queries() {
			if !strings.Contains(q.SQL, `FROM "restocks"`) && !strings.Contains(q.SQL, `FROM "warehouse_transfers"`) &&
				!strings.Contains(q.SQL, `FROM "teams"`) {
				continue
			}

			plan := san_perf.Explain(t, db, q.SQL)
			t.Logf("    EXPLAIN %s\n%s", perfShape(q.SQL), plan)

			if strings.Contains(plan, "Seq Scan") {
				t.Errorf("%s: a Seq Scan in %s", c.name, perfShape(q.SQL))
			}
		}
	}
}

// perfShape is a statement on one line, cut to fit a log line.
func perfShape(sql string) string {
	one := strings.Join(strings.Fields(sql), " ")
	if len(one) > 140 {
		return one[:140] + "…"
	}

	return one
}
