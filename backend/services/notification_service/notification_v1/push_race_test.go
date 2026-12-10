//go:build raceaudit

// Concurrency audit for the push (backlog #334, the-notifications-are-pushed-through-fcm): one token registered twice at
// the same instant (one person, then two people), and a member removed while their team's pushes are going out.
//
//	go test -tags raceaudit -p 1 -count=1 -run 'TestRace_Push|TestInterleave_Device' -v ./backend/services/notification_service/notification_v1/
package notification_v1_test

import (
	"context"
	"fmt"
	"testing"

	"connectrpc.com/connect"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

var pushRaceTables = []string{"notification_reads", "notification_read_marks", "notifications", "notification_heads",
	"notification_devices", "notification_push_settings"}

func registerCall(svc *notification_v1.Service, userID uint64, token string) error {
	_, err := svc.NotificationDeviceRegister(person(userID), connect.NewRequest(&notificationv1.NotificationDeviceRegisterRequest{
		Token: token, Platform: web,
	}))

	return err
}

// (a) ONE TOKEN REGISTERED 8 WAYS AT ONCE BY ONE PERSON — two tabs opening together: one row, every call answered.
func TestRace_PushOneTokenRegisteredAtOnceByOnePerson(t *testing.T) {
	h := san_race.New(t, pushRaceTables...)
	svc := notification_v1.NewService(h.DB(), newFakeMembers(), notification_v1.NewNoopSender())

	res := h.Race(t, 8, func(int) error {
		return registerCall(svc, ani, "race-tab")
	})
	res.Report(t)

	if res.Failed() != 0 {
		t.Fatalf("%d of 8 registers failed", res.Failed())
	}

	if n := count(t, h.DB(), `SELECT count(*) FROM notification_devices WHERE token = 'race-tab'`); n != 1 {
		t.Fatalf("%d rows for one token, want 1", n)
	}
}

// (b) ONE TOKEN REGISTERED AT ONCE BY TWO PEOPLE — ani and budi, four ways each: one row, held by one of them, every
// call answered.
func TestRace_PushOneTokenRegisteredAtOnceByTwoPeople(t *testing.T) {
	h := san_race.New(t, pushRaceTables...)
	svc := notification_v1.NewService(h.DB(), newFakeMembers(), notification_v1.NewNoopSender())

	res := h.Race(t, 8, func(i int) error {
		return registerCall(svc, []uint64{ani, budi}[i%2], "race-shared")
	})
	res.Report(t)

	if res.Failed() != 0 {
		t.Fatalf("%d of 8 registers failed", res.Failed())
	}

	var holders []uint64

	err := h.DB().Raw(`SELECT user_id FROM notification_devices WHERE token = 'race-shared'`).Scan(&holders).Error
	if err != nil || len(holders) != 1 || (holders[0] != ani && holders[0] != budi) {
		t.Fatalf("holders %v (%v), want one row held by ani or budi", holders, err)
	}
}

// (c) A MEMBER REMOVED WHILE THE TEAM'S PUSHES GO OUT: six notifications for warehouse A pushed at once while budi
// leaves the team and signs out (his device unregistered) — every Notify answered, every row written; after he left, a
// new notification reaches ani alone.
func TestRace_PushAMemberRemovedMidSend(t *testing.T) {
	h := san_race.New(t, pushRaceTables...)

	teams := newFakePushTeams()
	transport := notification_v1.NewFakePushTransport()
	svc := notification_v1.NewService(h.DB(), newFakeMembers(), notification_v1.NewPushSender(h.DB(), teams, transport))

	for _, d := range []struct {
		user  uint64
		token string
	}{{ani, "race-ani"}, {budi, "race-budi"}} {
		err := registerCall(svc, d.user, d.token)
		if err != nil {
			t.Fatalf("register %s: %v", d.token, err)
		}
	}

	res := h.Race(t, 8, func(i int) error {
		switch i {
		case 0:
			teams.mu.Lock()
			teams.members[warehouseA] = []uint64{ani, citra}
			teams.mu.Unlock()

			return nil
		case 1:
			_, err := svc.NotificationDeviceUnregister(person(budi), connect.NewRequest(&notificationv1.NotificationDeviceUnregisterRequest{Token: "race-budi"}))

			return err
		}

		_, err := svc.Notify(context.Background(), []notification_v1.NewNotification{
			restockTo(fmt.Sprintf("restock-created:race-334-%d", i), warehouseA, uint64(i), at(i)),
		})

		return err
	})
	res.Report(t)

	if res.Failed() != 0 {
		t.Fatalf("%d of 8 calls failed", res.Failed())
	}

	if n := count(t, h.DB(), `SELECT count(*) FROM notifications WHERE event_id LIKE 'restock-created:race-334-%'`); n != 6 {
		t.Fatalf("%d notifications written, want 6 — a push's trouble never undoes a write", n)
	}

	if got := len(transport.Sent("race-ani")); got != 6 {
		t.Fatalf("ani got %d pushes, want 6", got)
	}

	before := len(transport.Sent("race-budi"))

	_, err := svc.Notify(context.Background(), []notification_v1.NewNotification{restockTo("restock-created:race-334-after", warehouseA, 99, at(99))})
	if err != nil {
		t.Fatalf("Notify after: %v", err)
	}

	if after := len(transport.Sent("race-budi")); after != before {
		t.Fatalf("budi got a push after he left the team (%d → %d)", before, after)
	}

	if got := len(transport.Sent("race-ani")); got != 7 {
		t.Fatalf("ani got %d pushes, want 7", got)
	}

	t.Logf("budi got %d of the 6 racing pushes — each read the members either before or after he left", before)
}
