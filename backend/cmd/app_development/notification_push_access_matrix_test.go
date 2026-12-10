package main

import (
	"context"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/encoding/protojson"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/user_service_models"
)

// THE PUSH'S ACCESS MATRIX AND FAN-OUT THROUGH THE REAL INTERCEPTOR (the-notifications-are-pushed-through-fcm, backlog
// #334) — the matrix world of notification_access_matrix_test.go, whose Notify now pushes through the REAL PushSender:
// the members read from the seeded `user_team_roles` (notificationPushTeams), the team's name through TeamByIds, the
// fake transport recording each push.
//
//   - Every caller — each selling and warehouse role, the admin team's owner, Root, the Administrator — registers and
//     unregisters THEIR OWN device and reads and sets THEIR OWN switch (any signed-in person, no team scope). No token:
//     refused. Another person's token named in an unregister: nothing removed.
//   - A notification reaches each device of every member of the receiving team with push on — a member with two devices
//     twice, a member with push off never, a member of the other team, the monitor and Root never — naming the team; a
//     person in two teams hears from both, each push naming its team; a token registered by another person moves to
//     them.

// nmPushReq is a person's call; userID 0 sends it with no token.
func nmPushReq[T any](t *testing.T, userID uint64, msg *T) *connect.Request[T] {
	t.Helper()

	if userID == 0 {
		return connect.NewRequest(msg)
	}

	return nmReq(t, userID, msg)
}

func (w *nmWorld) register(t *testing.T, userID uint64, token string, platform notificationv1.NotificationDevicePlatform) error {
	t.Helper()

	_, err := w.client.NotificationDeviceRegister(context.Background(), nmPushReq(t, userID, &notificationv1.NotificationDeviceRegisterRequest{
		Token: token, Platform: platform,
	}))

	return err
}

func (w *nmWorld) unregister(t *testing.T, userID uint64, token string) error {
	t.Helper()

	_, err := w.client.NotificationDeviceUnregister(context.Background(), nmPushReq(t, userID, &notificationv1.NotificationDeviceUnregisterRequest{Token: token}))

	return err
}

func (w *nmWorld) pushOn(t *testing.T, userID uint64) (bool, error) {
	t.Helper()

	res, err := w.client.NotificationPushSettingGet(context.Background(), nmPushReq(t, userID, &notificationv1.NotificationPushSettingGetRequest{}))
	if err != nil {
		return false, err
	}

	return res.Msg.GetPushOn(), nil
}

func (w *nmWorld) setPush(t *testing.T, userID uint64, on bool) error {
	t.Helper()

	_, err := w.client.NotificationPushSettingSet(context.Background(), nmPushReq(t, userID, &notificationv1.NotificationPushSettingSetRequest{PushOn: on}))

	return err
}

// holder is who holds the token now — 0 when no row has it.
func (w *nmWorld) holder(t *testing.T, token string) uint64 {
	t.Helper()

	var holders []uint64

	err := w.db.Raw(`SELECT user_id FROM notification_devices WHERE token = ?`, token).Scan(&holders).Error
	if err != nil {
		t.Fatalf("read the token's holder: %v", err)
	}

	if len(holders) == 0 {
		return 0
	}

	return holders[0]
}

// pushesTo is what the fake recorded for the token, decoded.
func (w *nmWorld) pushesTo(t *testing.T, token string) []*notificationv1.NotificationPush {
	t.Helper()

	out := []*notificationv1.NotificationPush{}

	for _, sent := range w.pushes.Sent(token) {
		push := &notificationv1.NotificationPush{}

		err := protojson.Unmarshal(sent.Push, push)
		if err != nil {
			t.Fatalf("decode a push to %s: %v", token, err)
		}

		out = append(out, push)
	}

	return out
}

// notify writes one restock item for the team, acted by the other side, and answers its id.
func (w *nmWorld) notify(t *testing.T, event string, team, actor uint64) uint64 {
	t.Helper()

	written, err := w.svc.Notify(context.Background(), []notification_v1.NewNotification{{
		EventID: event, TeamID: team, Kind: notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CREATED, RecordID: 41,
		ActorTeamID: actor, ActorTeamName: "the actor", OccurredAt: time.Now(),
	}})
	if err != nil || len(written) != 1 {
		t.Fatalf("Notify %s: %v (%d written)", event, err, len(written))
	}

	return written[0].ID
}

// EVERY CALLER OWNS THEIR DEVICES AND THEIR SWITCH: register, read the switch (on by default), set it off and on,
// unregister — each its own; no token refused; another person's token untouched by an unregister.
func TestNotificationPushAccessMatrix_EveryPersonOwnsTheirDevicesAndSwitch(t *testing.T) {
	w := nmSetup(t)

	callers := map[string]uint64{"root": nmRoot, "administrator": nmAdmin}
	for name, id := range w.people {
		callers[name] = id
	}

	web := notificationv1.NotificationDevicePlatform_NOTIFICATION_DEVICE_PLATFORM_WEB

	for name, userID := range callers {
		token := "nm-token-" + name

		err := w.register(t, userID, token, web)
		if err != nil {
			t.Fatalf("%s · NotificationDeviceRegister: %v", name, err)
		}

		if got := w.holder(t, token); got != userID {
			t.Fatalf("%s's token is held by %d, want %d", name, got, userID)
		}

		on, err := w.pushOn(t, userID)
		if err != nil || !on {
			t.Fatalf("%s · NotificationPushSettingGet = %v (%v), want on by default", name, on, err)
		}

		err = w.setPush(t, userID, false)
		if err != nil {
			t.Fatalf("%s · NotificationPushSettingSet(off): %v", name, err)
		}

		on, err = w.pushOn(t, userID)
		if err != nil || on {
			t.Fatalf("%s after switching off: %v (%v), want off", name, on, err)
		}

		err = w.setPush(t, userID, true)
		if err != nil {
			t.Fatalf("%s · NotificationPushSettingSet(on): %v", name, err)
		}
	}

	// An unregister naming ANOTHER person's token: answered, nothing removed.
	err := w.unregister(t, w.people["whStaff"], "nm-token-whOwner")
	if err != nil {
		t.Fatalf("whStaff unregistering whOwner's token: %v", err)
	}

	if got := w.holder(t, "nm-token-whOwner"); got != w.people["whOwner"] {
		t.Fatalf("whOwner's token is held by %d after another person's unregister, want still whOwner", got)
	}

	// Each one's own unregister removes it.
	for name, userID := range callers {
		err = w.unregister(t, userID, "nm-token-"+name)
		if err != nil {
			t.Fatalf("%s · NotificationDeviceUnregister: %v", name, err)
		}

		if got := w.holder(t, "nm-token-"+name); got != 0 {
			t.Fatalf("%s's token still held by %d after their unregister", name, got)
		}
	}

	// No token: every one of the four refused.
	unauthenticated := connect.CodeUnauthenticated

	err = w.register(t, 0, "nm-token-nobody", web)
	if connect.CodeOf(err) != unauthenticated {
		t.Errorf("NotificationDeviceRegister with no token: %v, want UNAUTHENTICATED", err)
	}

	err = w.unregister(t, 0, "nm-token-nobody")
	if connect.CodeOf(err) != unauthenticated {
		t.Errorf("NotificationDeviceUnregister with no token: %v, want UNAUTHENTICATED", err)
	}

	_, err = w.pushOn(t, 0)
	if connect.CodeOf(err) != unauthenticated {
		t.Errorf("NotificationPushSettingGet with no token: %v, want UNAUTHENTICATED", err)
	}

	err = w.setPush(t, 0, false)
	if connect.CodeOf(err) != unauthenticated {
		t.Errorf("NotificationPushSettingSet with no token: %v, want UNAUTHENTICATED", err)
	}

	// The contract's validation: an empty token, an unset or unknown platform.
	invalid := connect.CodeInvalidArgument
	for _, c := range []struct {
		token    string
		platform notificationv1.NotificationDevicePlatform
	}{
		{"", web},
		{"nm-token-x", notificationv1.NotificationDevicePlatform_NOTIFICATION_DEVICE_PLATFORM_UNSPECIFIED},
		{"nm-token-x", notificationv1.NotificationDevicePlatform(99)},
	} {
		err = w.register(t, w.people["whOwner"], c.token, c.platform)
		if connect.CodeOf(err) != invalid {
			t.Errorf("register(%q, %v): %v, want INVALID_ARGUMENT", c.token, c.platform, err)
		}
	}
}

// A NOTIFICATION REACHES EVERY MEMBER WITH PUSH ON, ON EACH DEVICE, NAMING THE TEAM.
func TestNotificationPushAccessMatrix_ANotificationReachesEveryMemberWithPushOn(t *testing.T) {
	w := nmSetup(t)

	web := notificationv1.NotificationDevicePlatform_NOTIFICATION_DEVICE_PLATFORM_WEB
	android := notificationv1.NotificationDevicePlatform_NOTIFICATION_DEVICE_PLATFORM_ANDROID

	devices := []struct {
		who      string
		userID   uint64
		token    string
		platform notificationv1.NotificationDevicePlatform
	}{
		{"whOwner's laptop", w.people["whOwner"], "nm-wh-owner-laptop", web},
		{"whOwner's phone", w.people["whOwner"], "nm-wh-owner-phone", android},
		{"whAdmin", w.people["whAdmin"], "nm-wh-admin", web},
		{"whStaff, push off", w.people["whStaff"], "nm-wh-staff", web},
		{"sellOwner", w.people["sellOwner"], "nm-sell-owner", web},
		{"sellAdmin, also warehouse staff", w.people["sellAdmin"], "nm-sell-admin", web},
		{"the monitor", w.people["monitor"], "nm-monitor", web},
		{"Root", nmRoot, "nm-root", web},
		{"another team's owner", w.people["otherOwner"], "nm-other", web},
	}

	for _, d := range devices {
		err := w.register(t, d.userID, d.token, d.platform)
		if err != nil {
			t.Fatalf("%s · register: %v", d.who, err)
		}
	}

	err := w.setPush(t, w.people["whStaff"], false)
	if err != nil {
		t.Fatalf("whStaff switching push off: %v", err)
	}

	// sellAdmin is in two teams: also the warehouse's staff.
	err = w.db.Create(&user_service_models.UserTeamRole{TeamID: w.warehouse, UserID: w.people["sellAdmin"], Role: int32(role_basev1.Role_ROLE_WAREHOUSE_STAFF)}).Error
	if err != nil {
		t.Fatalf("sellAdmin joining the warehouse: %v", err)
	}

	toWarehouse := w.notify(t, "nm-push-restock-created:1", w.warehouse, w.selling)
	toSelling := w.notify(t, "nm-push-restock-created:2", w.selling, w.warehouse)

	type got struct {
		team uint64
		item uint64
	}

	want := map[string][]got{
		"nm-wh-owner-laptop": {{w.warehouse, toWarehouse}},
		"nm-wh-owner-phone":  {{w.warehouse, toWarehouse}},
		"nm-wh-admin":        {{w.warehouse, toWarehouse}},
		"nm-wh-staff":        {},
		"nm-sell-owner":      {{w.selling, toSelling}},
		"nm-sell-admin":      {{w.warehouse, toWarehouse}, {w.selling, toSelling}},
		"nm-monitor":         {},
		"nm-root":            {},
		"nm-other":           {},
	}

	teamNames := map[uint64]string{w.warehouse: "notification matrix warehouse", w.selling: "notification matrix selling"}

	for token, items := range want {
		pushes := w.pushesTo(t, token)
		if len(pushes) != len(items) {
			t.Errorf("%s got %d pushes, want %d", token, len(pushes), len(items))

			continue
		}

		for i, push := range pushes {
			item := push.GetNotification()
			if push.GetTeamId() != items[i].team || push.GetTeamName() != teamNames[items[i].team] ||
				item.GetId() != items[i].item || item.GetRead() || item.GetRecordId() != 41 || item.GetActorTeamName() != "the actor" ||
				item.GetKind() != notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CREATED {
				t.Errorf("%s push %d = %v, want team %d (%s) item %d unread", token, i, push, items[i].team, teamNames[items[i].team], items[i].item)
			}
		}
	}

	// whAdmin's laptop is signed into as sellCS: the token moves — the next warehouse item no longer reaches it, the
	// next selling item does.
	err = w.register(t, w.people["sellCS"], "nm-wh-admin", web)
	if err != nil {
		t.Fatalf("sellCS registering whAdmin's token: %v", err)
	}

	if got := w.holder(t, "nm-wh-admin"); got != w.people["sellCS"] {
		t.Fatalf("the token is held by %d, want sellCS — registering it again moves it", got)
	}

	w.notify(t, "nm-push-restock-created:3", w.warehouse, w.selling)
	third := w.notify(t, "nm-push-restock-created:4", w.selling, w.warehouse)

	moved := w.pushesTo(t, "nm-wh-admin")
	if len(moved) != 2 || moved[1].GetTeamId() != w.selling || moved[1].GetNotification().GetId() != third {
		t.Fatalf("the moved token got %d pushes (%v), want its first warehouse push, then only the selling team's", len(moved), moved)
	}

	// Switching push back on reaches whStaff's device again.
	err = w.setPush(t, w.people["whStaff"], true)
	if err != nil {
		t.Fatalf("whStaff switching push on: %v", err)
	}

	w.notify(t, "nm-push-restock-created:5", w.warehouse, w.selling)

	if n := len(w.pushesTo(t, "nm-wh-staff")); n != 1 {
		t.Fatalf("whStaff got %d pushes after switching back on, want 1", n)
	}
}
