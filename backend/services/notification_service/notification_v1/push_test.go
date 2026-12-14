package notification_v1_test

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/encoding/protojson"
	"gorm.io/gorm"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_service_models"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// PUSH (the-notifications-are-pushed-through-fcm, backlog #334): a person's devices and switch, the PushSender's fan-out
// to the receiving team's members, a dead token deleted at once, a failed push never failing the notification, and the
// devices' 3-month sweep (notifications-and-device-tokens-are-cleaned-up-after-three-months).

const (
	web     = notificationv1.NotificationDevicePlatform_NOTIFICATION_DEVICE_PLATFORM_WEB
	android = notificationv1.NotificationDevicePlatform_NOTIFICATION_DEVICE_PLATFORM_ANDROID
	ios     = notificationv1.NotificationDevicePlatform_NOTIFICATION_DEVICE_PLATFORM_IOS

	dewi uint64 = 331_014 // the selling team's owner — a member of the selling team only
)

// person is a signed-in person calling the push RPCs — no team scope.
func person(userID uint64) context.Context {
	return san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: userID})
}

func register(t *testing.T, svc *notification_v1.Service, userID uint64, token string, platform notificationv1.NotificationDevicePlatform) {
	t.Helper()

	_, err := svc.NotificationDeviceRegister(person(userID), connect.NewRequest(&notificationv1.NotificationDeviceRegisterRequest{
		Token: token, Platform: platform,
	}))
	if err != nil {
		t.Fatalf("NotificationDeviceRegister(%d, %s): %v", userID, token, err)
	}
}

func unregister(t *testing.T, svc *notification_v1.Service, userID uint64, token string) {
	t.Helper()

	_, err := svc.NotificationDeviceUnregister(person(userID), connect.NewRequest(&notificationv1.NotificationDeviceUnregisterRequest{Token: token}))
	if err != nil {
		t.Fatalf("NotificationDeviceUnregister(%d, %s): %v", userID, token, err)
	}
}

func setPush(t *testing.T, svc *notification_v1.Service, userID uint64, on bool) {
	t.Helper()

	_, err := svc.NotificationPushSettingSet(person(userID), connect.NewRequest(&notificationv1.NotificationPushSettingSetRequest{PushOn: on}))
	if err != nil {
		t.Fatalf("NotificationPushSettingSet(%d, %v): %v", userID, on, err)
	}
}

func pushOn(t *testing.T, svc *notification_v1.Service, userID uint64) bool {
	t.Helper()

	res, err := svc.NotificationPushSettingGet(person(userID), connect.NewRequest(&notificationv1.NotificationPushSettingGetRequest{}))
	if err != nil {
		t.Fatalf("NotificationPushSettingGet(%d): %v", userID, err)
	}

	return res.Msg.GetPushOn()
}

// device is a token's row — found=false when no row has it.
func device(t *testing.T, db *gorm.DB, token string) (notification_service_models.NotificationDevice, bool) {
	t.Helper()

	var rows []notification_service_models.NotificationDevice

	err := db.Where("token = ?", token).Find(&rows).Error
	if err != nil {
		t.Fatalf("read the device %s: %v", token, err)
	}

	if len(rows) == 0 {
		return notification_service_models.NotificationDevice{}, false
	}

	return rows[0], true
}

// emptyDevices deletes the test people's devices and switches (inside the test's transaction).
func emptyDevices(t *testing.T, db *gorm.DB) {
	t.Helper()

	people := []uint64{ani, budi, citra, dewi, rootUser}

	for _, sql := range []string{
		`DELETE FROM notification_devices WHERE user_id IN ? OR token LIKE 't334-%'`,
		`DELETE FROM notification_push_settings WHERE user_id IN ?`,
	} {
		err := db.Exec(sql, people).Error
		if err != nil {
			t.Fatalf("emptying the devices: %v", err)
		}
	}
}

// ── The fakes ──────────────────────────────────────────────────────────────────────────────────

// fakePushTeams is the teams' members and names — the composition root's answer in production.
type fakePushTeams struct {
	mu      sync.Mutex
	members map[uint64][]uint64
	names   map[uint64]string
	err     error
	// onMembers runs after the members are answered — for the race of a member removed mid-push.
	onMembers func()
	nameCalls int
}

func newFakePushTeams() *fakePushTeams {
	return &fakePushTeams{
		members: map[uint64][]uint64{
			warehouseA:  {ani, budi, citra},
			sellingTeam: {ani, dewi}, // ani is in two teams
		},
		names: map[uint64]string{warehouseA: "Gudang Cempaka", sellingTeam: "Toko Melati"},
	}
}

func (f *fakePushTeams) TeamMembers(_ context.Context, teamID uint64) ([]uint64, error) {
	f.mu.Lock()
	members := append([]uint64(nil), f.members[teamID]...)
	err := f.err
	hook := f.onMembers
	f.mu.Unlock()

	if hook != nil {
		hook()
	}

	return members, err
}

func (f *fakePushTeams) TeamName(_ context.Context, teamID uint64) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()

	f.nameCalls++

	return f.names[teamID], nil
}

// pushWorld is a service whose Notify pushes through the real PushSender, onto the fake transport.
type pushWorld struct {
	db        *gorm.DB
	svc       *notification_v1.Service
	teams     *fakePushTeams
	transport *notification_v1.FakePushTransport
}

func newPushWorld(t *testing.T, db *gorm.DB) *pushWorld {
	t.Helper()

	emptyTeams(t, db)
	emptyDevices(t, db)

	w := &pushWorld{db: db, teams: newFakePushTeams(), transport: notification_v1.NewFakePushTransport()}
	w.svc = notification_v1.NewService(db, newFakeMembers(), notification_v1.NewPushSender(db, w.teams, w.transport))

	return w
}

// sent decodes what the fake recorded for the token.
func (w *pushWorld) sent(t *testing.T, token string) []*notificationv1.NotificationPush {
	t.Helper()

	out := []*notificationv1.NotificationPush{}

	for _, sent := range w.transport.Sent(token) {
		push := &notificationv1.NotificationPush{}

		err := protojson.Unmarshal(sent.Push, push)
		if err != nil {
			t.Fatalf("decode a push: %v", err)
		}

		out = append(out, push)
	}

	return out
}

// ── The device RPCs ────────────────────────────────────────────────────────────────────────────

// A TOKEN IS ONE ROW, ITS PERSON'S: registering it again refreshes its last-used time and platform; registering it as
// another person moves it; an unregister naming another person's token removes nothing; the holder's own removes it.
func TestNotificationDevice_RegisterRefreshesMovesAndUnregisters(t *testing.T) {
	db := san_testdb.DB(t)
	w := newPushWorld(t, db)

	register(t, w.svc, ani, "t334-laptop", web)

	first, found := device(t, db, "t334-laptop")
	if !found || first.UserID != ani || first.Platform != int16(web) {
		t.Fatalf("after the register: %+v (found %v), want ani's web device", first, found)
	}

	register(t, w.svc, ani, "t334-laptop", android)

	again, _ := device(t, db, "t334-laptop")
	if again.ID != first.ID || !again.LastUsedAt.After(first.LastUsedAt) || again.Platform != int16(android) {
		t.Fatalf("registering again: %+v, want the same row with a later last-used time and the new platform (was %+v)", again, first)
	}

	if n := count(t, db, `SELECT count(*) FROM notification_devices WHERE token = 't334-laptop'`); n != 1 {
		t.Fatalf("%d rows for one token, want 1", n)
	}

	// budi signs in on ani's laptop: the token moves to budi.
	register(t, w.svc, budi, "t334-laptop", web)

	moved, _ := device(t, db, "t334-laptop")
	if moved.ID != first.ID || moved.UserID != budi {
		t.Fatalf("after budi's register: %+v, want the same row now budi's", moved)
	}

	// ani's sign-out no longer reaches it — it is budi's.
	unregister(t, w.svc, ani, "t334-laptop")

	if _, found = device(t, db, "t334-laptop"); !found {
		t.Fatal("ani's unregister removed budi's token")
	}

	// A token nobody holds: answered, nothing to remove.
	unregister(t, w.svc, ani, "t334-never-registered")

	unregister(t, w.svc, budi, "t334-laptop")

	if _, found = device(t, db, "t334-laptop"); found {
		t.Fatal("budi's own unregister left the token")
	}
}

// A PERSON KEEPS THEIR 20 MOST RECENTLY USED DEVICES: the 21st register removes the least recently used one — and a
// device registered again counts as just used.
func TestNotificationDevice_APersonKeepsTwentyDevices(t *testing.T) {
	db := san_testdb.DB(t)
	w := newPushWorld(t, db)

	for i := 1; i <= notification_v1.NotificationDevicesPerPerson; i++ {
		register(t, w.svc, ani, fmt.Sprintf("t334-cap-%02d", i), web)
	}

	// Device 1 is used again: device 2 is now the least recently used.
	register(t, w.svc, ani, "t334-cap-01", web)
	register(t, w.svc, ani, "t334-cap-21", web)

	if n := count(t, db, `SELECT count(*) FROM notification_devices WHERE user_id = ?`, ani); n != int64(notification_v1.NotificationDevicesPerPerson) {
		t.Fatalf("ani holds %d devices, want %d", n, notification_v1.NotificationDevicesPerPerson)
	}

	if _, found := device(t, db, "t334-cap-02"); found {
		t.Fatal("the least recently used device (02) is still there")
	}

	for _, kept := range []string{"t334-cap-01", "t334-cap-03", "t334-cap-21"} {
		if _, found := device(t, db, kept); !found {
			t.Fatalf("%s was removed, want kept", kept)
		}
	}

	// Another person's devices never count against ani's.
	register(t, w.svc, budi, "t334-cap-budi", web)

	if _, found := device(t, db, "t334-cap-03"); !found {
		t.Fatal("budi's register removed one of ani's devices")
	}
}

// THE SWITCH: on until the person turns it off; off and on again; one row per person.
func TestNotificationPushSetting_OnByDefaultThenOffThenOn(t *testing.T) {
	db := san_testdb.DB(t)
	w := newPushWorld(t, db)

	if !pushOn(t, w.svc, ani) {
		t.Fatal("a person who never set it reads push off, want on")
	}

	setPush(t, w.svc, ani, false)
	setPush(t, w.svc, ani, false)

	if pushOn(t, w.svc, ani) {
		t.Fatal("after switching off: on")
	}

	if !pushOn(t, w.svc, budi) {
		t.Fatal("ani's switch turned budi's off")
	}

	setPush(t, w.svc, ani, true)

	if !pushOn(t, w.svc, ani) {
		t.Fatal("after switching back on: off")
	}

	if n := count(t, db, `SELECT count(*) FROM notification_push_settings WHERE user_id = ?`, ani); n != 1 {
		t.Fatalf("%d switch rows for ani, want 1", n)
	}
}

// A CALLER WITH NO PERSON (a system identity, id 0) is refused all four.
func TestNotificationPush_ACallerWithNoPersonIsRefused(t *testing.T) {
	w := newPushWorld(t, san_testdb.DB(t))
	system := person(0)

	_, err := w.svc.NotificationDeviceRegister(system, connect.NewRequest(&notificationv1.NotificationDeviceRegisterRequest{Token: "t334-system", Platform: web}))
	wantCode(t, "register", err, connect.CodePermissionDenied)

	_, err = w.svc.NotificationDeviceUnregister(system, connect.NewRequest(&notificationv1.NotificationDeviceUnregisterRequest{Token: "t334-system"}))
	wantCode(t, "unregister", err, connect.CodePermissionDenied)

	_, err = w.svc.NotificationPushSettingGet(system, connect.NewRequest(&notificationv1.NotificationPushSettingGetRequest{}))
	wantCode(t, "get", err, connect.CodePermissionDenied)

	_, err = w.svc.NotificationPushSettingSet(system, connect.NewRequest(&notificationv1.NotificationPushSettingSetRequest{}))
	wantCode(t, "set", err, connect.CodePermissionDenied)

	_, err = w.svc.NotificationPushSettingGet(context.Background(), connect.NewRequest(&notificationv1.NotificationPushSettingGetRequest{}))
	wantCode(t, "no identity", err, connect.CodeUnauthenticated)
}

// ── The PushSender ─────────────────────────────────────────────────────────────────────────────

// ONE PUSH PER DEVICE OF EVERY MEMBER WITH PUSH ON, the team named: warehouse A's three members — ani on two devices,
// budi on one, citra with push off — and dewi, a member of the selling team only. ani, in both teams, hears from both.
func TestPushSender_EveryMembersEveryDeviceWithPushOn(t *testing.T) {
	db := san_testdb.DB(t)
	w := newPushWorld(t, db)

	register(t, w.svc, ani, "t334-ani-laptop", web)
	register(t, w.svc, ani, "t334-ani-phone", ios)
	register(t, w.svc, budi, "t334-budi", android)
	register(t, w.svc, citra, "t334-citra", web)
	register(t, w.svc, dewi, "t334-dewi", web)
	setPush(t, w.svc, citra, false)

	toA := w.notify(t, restockTo("restock-created:334-1", warehouseA, 102, at(5)))[0]
	toSelling := w.notify(t, notification_v1.NewNotification{
		EventID: "restock-accepted:334-1", TeamID: sellingTeam, Kind: notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_ACCEPTED,
		RecordID: 102, ActorTeamID: warehouseA, ActorTeamName: "Gudang Cempaka", OccurredAt: at(9),
	})[0]

	type want struct {
		team uint64
		name string
		item uint64
	}

	a := want{warehouseA, "Gudang Cempaka", toA.ID}
	selling := want{sellingTeam, "Toko Melati", toSelling.ID}

	for token, wants := range map[string][]want{
		"t334-ani-laptop": {a, selling},
		"t334-ani-phone":  {a, selling},
		"t334-budi":       {a},
		"t334-citra":      {},
		"t334-dewi":       {selling},
	} {
		got := w.sent(t, token)
		if len(got) != len(wants) {
			t.Fatalf("%s got %d pushes, want %d", token, len(got), len(wants))
		}

		for i, push := range got {
			if push.GetTeamId() != wants[i].team || push.GetTeamName() != wants[i].name || push.GetNotification().GetId() != wants[i].item {
				t.Fatalf("%s push %d = %v, want team %d %q item %d", token, i, push, wants[i].team, wants[i].name, wants[i].item)
			}
		}
	}

	// What a push carries is the item as the list shows it — unread, frozen names, no money.
	first := w.sent(t, "t334-budi")[0].GetNotification()
	if first.GetRead() || first.GetKind() != notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CREATED ||
		first.GetRecordId() != 102 || first.GetActorTeamId() != sellingTeam || first.GetActorTeamName() != "Toko Melati" ||
		first.GetOccurredAtUnix() != at(5).Unix() {
		t.Fatalf("budi's push carries %v", first)
	}

	// The fake records the platform it went to.
	if sent := w.transport.Sent("t334-ani-phone"); sent[0].Platform != ios.String() || sent[0].UserID != ani {
		t.Fatalf("the phone's record: %+v", sent[0])
	}
}

// NOBODY TO PUSH TO — a team with no members, or members with no device: nothing sent, the team's name never read.
func TestPushSender_NoMembersOrNoDevicesSendNothing(t *testing.T) {
	db := san_testdb.DB(t)
	w := newPushWorld(t, db)

	w.notify(t, restockTo("restock-created:334-2", warehouseB, 1, at(1))) // warehouse B has no members
	w.notify(t, restockTo("restock-created:334-3", warehouseA, 1, at(2))) // A's members have no device

	if w.teams.nameCalls != 0 {
		t.Fatalf("the team's name was read %d times with nobody to push to", w.teams.nameCalls)
	}
}

// A TOKEN FCM REPORTS DEAD IS DELETED AT ONCE; the others stay and are sent. A FAILED PUSH never fails the
// notification: Notify answers the written row, the device stays, the bell has it.
func TestPushSender_ADeadTokenIsDeletedAFailedPushKeepsTheNotification(t *testing.T) {
	db := san_testdb.DB(t)
	w := newPushWorld(t, db)

	dead := notification_v1.FakeDeadTokenPrefix + "t334-ani"
	failing := notification_v1.FakeFailTokenPrefix + "t334-budi"

	register(t, w.svc, ani, dead, web)
	register(t, w.svc, ani, "t334-ani-ok", web)
	register(t, w.svc, budi, failing, web)

	written, err := w.svc.Notify(context.Background(), []notification_v1.NewNotification{restockTo("restock-created:334-4", warehouseA, 7, at(3))})
	if err != nil || len(written) != 1 {
		t.Fatalf("Notify with a dead and a failing token: %v (%d written), want the row written", err, len(written))
	}

	if n := count(t, db, `SELECT count(*) FROM notifications WHERE id = ?`, written[0].ID); n != 1 {
		t.Fatal("the notification is not saved")
	}

	if _, found := device(t, db, dead); found {
		t.Fatal("the dead token is still there")
	}

	if _, found := device(t, db, failing); !found {
		t.Fatal("a token whose push failed was deleted — only a dead one is")
	}

	if len(w.sent(t, "t334-ani-ok")) != 1 {
		t.Fatal("ani's good device got no push beside the dead one")
	}

	// The Sender itself answers the failure — Notify logs it.
	sender := notification_v1.NewPushSender(db, w.teams, w.transport)

	err = sender.Send(context.Background(), &written[0])
	if err == nil || !strings.Contains(err.Error(), "1 of 2 pushes failed") {
		t.Fatalf("Send with a failing token: %v, want the one failure of two", err)
	}
}

// THE MEMBERS CANNOT BE READ: nothing is sent, the error answered — and Notify's row stays written.
func TestPushSender_TheMembersUnreadableSendsNothing(t *testing.T) {
	db := san_testdb.DB(t)
	w := newPushWorld(t, db)

	register(t, w.svc, ani, "t334-ani", web)
	w.teams.err = errors.New("user_service is down")

	written := w.notify(t, restockTo("restock-created:334-5", warehouseA, 7, at(3)))
	if len(written) != 1 {
		t.Fatalf("%d written, want 1 — the push's failure never undoes the write", len(written))
	}

	if len(w.sent(t, "t334-ani")) != 0 {
		t.Fatal("a push went out though the members could not be read")
	}

	err := notification_v1.NewPushSender(db, w.teams, w.transport).Send(context.Background(), &written[0])
	if err == nil {
		t.Fatal("Send answered no error with the members unreadable")
	}
}

// A PUSH OUTLIVES THE DELIVERY THAT CARRIED IT: the event's request cancelled after the write committed — the push
// still goes (a redelivery writes nothing, so pushes nothing).
func TestPushSender_ACancelledDeliveryStillPushes(t *testing.T) {
	db := san_testdb.DB(t)
	w := newPushWorld(t, db)

	register(t, w.svc, budi, "t334-budi", web)

	ctx, cancel := context.WithCancel(context.Background())
	w.teams.onMembers = cancel

	_, err := w.svc.Notify(ctx, []notification_v1.NewNotification{restockTo("restock-created:334-6", warehouseA, 7, at(3))})
	if err != nil {
		t.Fatalf("Notify: %v", err)
	}

	if len(w.sent(t, "t334-budi")) != 1 {
		t.Fatal("the push stopped with the delivery's request")
	}
}

// ── The devices' sweep ─────────────────────────────────────────────────────────────────────────

// A TOKEN UNUSED FOR 3 MONTHS IS REMOVED; one used a day inside the 3 months stays.
func TestSweepDevices_RemovesTokensUnusedForThreeMonths(t *testing.T) {
	db := san_testdb.DB(t)
	w := newPushWorld(t, db)

	now := time.Date(2026, 12, 9, 3, 0, 0, 0, time.UTC)

	for token, lastUsed := range map[string]time.Time{
		"t334-stale":     now.AddDate(0, -3, -1),
		"t334-just-over": now.AddDate(0, -3, 0).Add(-time.Second),
		"t334-fresh":     now.AddDate(0, -3, 1),
		"t334-today":     now,
	} {
		register(t, w.svc, ani, token, web)

		err := db.Exec(`UPDATE notification_devices SET last_used_at = ? WHERE token = ?`, lastUsed, token).Error
		if err != nil {
			t.Fatalf("age %s: %v", token, err)
		}
	}

	result, err := w.svc.SweepDevices(context.Background(), notification_v1.DeviceSweepInput{Now: now})
	if err != nil {
		t.Fatalf("SweepDevices: %v", err)
	}

	if !result.Cutoff.Equal(now.AddDate(0, -3, 0)) || result.Swept < 2 {
		t.Fatalf("result %+v, want the cutoff 3 months back and at least the two stale tokens", result)
	}

	for token, kept := range map[string]bool{"t334-stale": false, "t334-just-over": false, "t334-fresh": true, "t334-today": true} {
		if _, found := device(t, db, token); found != kept {
			t.Fatalf("%s kept = %v, want %v", token, found, kept)
		}
	}

	again, err := w.svc.SweepDevices(context.Background(), notification_v1.DeviceSweepInput{Now: now})
	if err != nil || again.Swept != 0 {
		t.Fatalf("a second run swept %d (%v), want 0", again.Swept, err)
	}
}

// ── The fake ───────────────────────────────────────────────────────────────────────────────────

// THE FAKE'S RECORD over HTTP: one device's pushes by its token, oldest first; no token refused; nothing for an unknown
// token.
func TestFakePushTransport_ServesOneDevicesPushes(t *testing.T) {
	fake := notification_v1.NewFakePushTransport()
	push := &notificationv1.NotificationPush{TeamId: warehouseA, TeamName: "Gudang Cempaka", Notification: &notificationv1.Notification{Id: 5}}

	results := fake.Push(context.Background(), []notification_v1.PushMessage{
		{UserID: ani, Token: "t334-a", Platform: web, Push: push},
		{UserID: budi, Token: "t334-b", Platform: web, Push: push},
		{UserID: ani, Token: notification_v1.FakeDeadTokenPrefix + "x", Platform: web, Push: push},
		{UserID: ani, Token: notification_v1.FakeFailTokenPrefix + "x", Platform: web, Push: push},
	})

	if results[0] != nil || results[1] != nil || !errors.Is(results[2], notification_v1.ErrDeadToken) ||
		results[3] == nil || errors.Is(results[3], notification_v1.ErrDeadToken) {
		t.Fatalf("results %v, want sent, sent, dead, failed", results)
	}

	server := httptest.NewServer(fake)
	defer server.Close()

	get := func(query string) (int, string) {
		res, err := http.Get(server.URL + notification_v1.FakePushesPath + query)
		if err != nil {
			t.Fatalf("GET %s: %v", query, err)
		}
		defer res.Body.Close()

		body, err := io.ReadAll(res.Body)
		if err != nil {
			t.Fatalf("read %s: %v", query, err)
		}

		return res.StatusCode, string(body)
	}

	code, body := get("?token=t334-a")
	if code != http.StatusOK || !strings.Contains(body, `"user_id":331011`) || !strings.Contains(body, `"teamName":"Gudang Cempaka"`) ||
		strings.Contains(body, "331012") {
		t.Fatalf("t334-a: %d %s", code, body)
	}

	code, body = get("?token=t334-unknown")
	if code != http.StatusOK || !strings.Contains(body, `"pushes":[]`) {
		t.Fatalf("an unknown token: %d %s", code, body)
	}

	code, _ = get("")
	if code != http.StatusBadRequest {
		t.Fatalf("no token: %d, want 400", code)
	}
}

// ── The migration ──────────────────────────────────────────────────────────────────────────────

// 00002 (the-notifications-are-pushed-through-fcm) re-applied in the test's own transaction — Down, Up, Down, Up — from
// the FILE: one row per token, a person and a platform required, an empty token refused, one switch row per person; after
// Down both tables are gone.
func TestMigration00002_DevicesAndTheSwitch(t *testing.T) {
	db := san_testdb.DB(t)

	raw, err := os.ReadFile(filepath.Join("..", "db_migrations", "00002_create_push_devices.sql"))
	if err != nil {
		t.Fatalf("read the migration: %v", err)
	}

	upAndDown := strings.SplitN(strings.ReplaceAll(string(raw), "\r\n", "\n"), "-- +goose Down", 2)
	if len(upAndDown) != 2 {
		t.Fatal("the migration has no Down section")
	}

	up, down := sqlStatements(upAndDown[0]), sqlStatements(upAndDown[1])

	accepts := func(statements ...string) bool {
		t.Helper()

		err := db.SavePoint("probe").Error
		if err != nil {
			t.Fatalf("savepoint: %v", err)
		}

		var stmtErr error

		for _, statement := range statements {
			stmtErr = db.Exec(statement).Error
			if stmtErr != nil {
				break
			}
		}

		err = db.RollbackTo("probe").Error
		if err != nil {
			t.Fatalf("rollback to savepoint: %v", err)
		}

		return stmtErr == nil
	}

	dev := func(user int, token string, platform int) string {
		return fmt.Sprintf(`INSERT INTO notification_devices (user_id, token, platform) VALUES (%d, '%s', %d)`, user, token, platform)
	}

	afterUp := map[string]struct {
		statements []string
		want       bool
	}{
		"a device":                   {[]string{dev(5, "tok-a", 1)}, true},
		"two devices of one person":  {[]string{dev(5, "tok-a", 1), dev(5, "tok-b", 2)}, true},
		"one token twice":            {[]string{dev(5, "tok-a", 1), dev(6, "tok-a", 1)}, false},
		"no person":                  {[]string{dev(0, "tok-a", 1)}, false},
		"an empty token":             {[]string{dev(5, "", 1)}, false},
		"an unset platform":          {[]string{dev(5, "tok-a", 0)}, false},
		"a switch":                   {[]string{`INSERT INTO notification_push_settings (user_id, push_on) VALUES (5, false)`}, true},
		"two switches of one person": {[]string{`INSERT INTO notification_push_settings (user_id, push_on) VALUES (5, false)`, `INSERT INTO notification_push_settings (user_id, push_on) VALUES (5, true)`}, false},
		"a switch with no person":    {[]string{`INSERT INTO notification_push_settings (user_id, push_on) VALUES (0, true)`}, false},
		"a switch with no on-or-off": {[]string{`INSERT INTO notification_push_settings (user_id) VALUES (5)`}, false},
	}

	for i, step := range []struct {
		name string
		sqls []string
	}{{"down", down}, {"up", up}, {"down", down}, {"up", up}} {
		for _, sql := range step.sqls {
			err = db.Exec(sql).Error
			if err != nil {
				t.Fatalf("%s: %v", sql, err)
			}
		}

		label := fmt.Sprintf("%d-%s", i, step.name)

		if step.name == "down" {
			if accepts(`SELECT 1 FROM notification_devices`) || accepts(`SELECT 1 FROM notification_push_settings`) {
				t.Fatalf("after %s a table is still there", label)
			}

			continue
		}

		for what, c := range afterUp {
			if got := accepts(c.statements...); got != c.want {
				t.Fatalf("after %s %s accepted = %v, want %v", label, what, got, c.want)
			}
		}
	}
}

// notify writes items through the push world's service.
func (w *pushWorld) notify(t *testing.T, items ...notification_v1.NewNotification) []notification_service_models.Notification {
	t.Helper()

	written, err := w.svc.Notify(context.Background(), items)
	if err != nil {
		t.Fatalf("Notify: %v", err)
	}

	return written
}
