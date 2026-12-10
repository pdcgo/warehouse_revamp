//go:build perfaudit

// Performance audit for the push (backlog #334, the-notifications-are-pushed-through-fcm), at a volume past any real
// day: 30,000 people holding ~75,000 devices, one in six with push off; the receiving team has 200 members. It times
// one notification's fan-out (the members' devices, read once), a device register (the app calls it on every open) and
// the daily devices' sweep.
//
//	go test -tags perfaudit -p 1 -count=1 -run TestPerf_Push -v ./backend/services/notification_service/notification_v1/
package notification_v1_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_service_models"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

const (
	pushPerfPeople  = 30_000
	pushPerfMembers = 200
	pushPerfFirst   = 400_000 // the people's ids start here; the team's members are the first 200
)

func pushPerfSetup(t *testing.T) (*perfWorld, *notification_v1.FakePushTransport) {
	t.Helper()

	db := san_testdb.DB(t)

	seed := []string{
		`DELETE FROM notification_devices`,
		`DELETE FROM notification_push_settings`,
		// 2 or 3 devices each, last used over the past 120 days.
		`INSERT INTO notification_devices (user_id, token, platform, last_used_at)
			SELECT 400000 + g, 'perf-' || g || '-' || d, 1 + d % 3, now() - make_interval(days => g % 120)
			FROM generate_series(0, 29999) AS g CROSS JOIN generate_series(0, 2) AS d
			WHERE d < 2 + g % 2`,
		`INSERT INTO notification_push_settings (user_id, push_on) SELECT 400000 + g, false FROM generate_series(0, 29999, 6) AS g`,
		`ANALYZE notification_devices`,
		`ANALYZE notification_push_settings`,
	}

	for _, sql := range seed {
		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("seed: %v\n%s", err, sql)
		}
	}

	transport := notification_v1.NewFakePushTransport()

	w := &perfWorld{}
	w.db, w.probe = san_perf.Wrap(db)
	w.svc = notification_v1.NewService(w.db, newFakeMembers(), notification_v1.NewPushSender(w.db, newPushPerfTeams(), transport))

	t.Logf("seeded: %d devices, %d switched off", count(t, db, `SELECT count(*) FROM notification_devices`),
		count(t, db, `SELECT count(*) FROM notification_push_settings`))

	return w, transport
}

func TestPerf_Push(t *testing.T) {
	w, transport := pushPerfSetup(t)

	// ONE NOTIFICATION'S FAN-OUT: the 200 members' devices with push on, then one push each.
	sender := notification_v1.NewPushSender(w.db, newPushPerfTeams(), transport)
	row := &notification_service_models.Notification{
		ID: 1, TeamID: warehouseA, Kind: int16(notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CREATED),
		RecordID: 1, ActorTeamID: sellingTeam, ActorTeamName: "Toko Melati", OccurredAt: base,
	}

	wall, queries := perfRun(t, w, "PushSender.Send (200 members)", func() error {
		return sender.Send(context.Background(), row)
	})
	if wall > perfBar || queries > 2 {
		t.Errorf("the fan-out: %v over %d queries — heavy", wall, queries)
	}

	for _, plan := range explainLast(t, w) {
		if strings.Contains(plan, "Seq Scan on notification_devices") {
			t.Errorf("the members' devices are read by a Seq Scan:\n%s", plan)
		}

		t.Logf("PLAN\n%s", plan)
	}

	sent := 0
	for i := range pushPerfMembers {
		g := i

		devices := 2 + g%2
		if g%6 == 0 {
			devices = 0
		}

		sent += devices
	}

	t.Logf("pushes per notification: %d (devices of the 200 members with push on)", sent)

	// A DEVICE REGISTER — on every open: the upsert and the per-person cap.
	ctx := person(pushPerfFirst + 7)
	register := func() error {
		_, err := w.svc.NotificationDeviceRegister(ctx, connect.NewRequest(&notificationv1.NotificationDeviceRegisterRequest{
			Token: "perf-7-0", Platform: notificationv1.NotificationDevicePlatform_NOTIFICATION_DEVICE_PLATFORM_WEB,
		}))

		return err
	}

	wall, queries = perfRun(t, w, "NotificationDeviceRegister", register)
	if wall > perfBar {
		t.Errorf("a register: %v over %d queries — heavy", wall, queries)
	}

	// THE DAILY SWEEP: about a quarter of the devices are past 3 months.
	w.probe.Reset()

	var result notification_v1.DeviceSweepResult

	start := time.Now()
	wallSweep, dbSweep := w.probe.Measure(func() {
		var err error

		result, err = w.svc.SweepDevices(context.Background(), notification_v1.DeviceSweepInput{})
		if err != nil {
			t.Fatalf("SweepDevices: %v", err)
		}
	})

	t.Logf("PERF SweepDevices swept=%d wall=%v db=%v statements=%d (%v)", result.Swept, wallSweep.Round(time.Millisecond),
		dbSweep.Round(time.Millisecond), w.probe.Count(), time.Since(start).Round(time.Millisecond))

	if result.Swept == 0 {
		t.Fatal("the sweep removed nothing — the seed has devices past 3 months")
	}
}

// newPushPerfTeams answers the 200 members — a fresh fake, so the timing holds no hook.
func newPushPerfTeams() *fakePushTeams {
	teams := newFakePushTeams()
	members := make([]uint64, 0, pushPerfMembers)

	for i := range pushPerfMembers {
		members = append(members, pushPerfFirst+uint64(i))
	}

	teams.members[warehouseA] = members

	return teams
}
