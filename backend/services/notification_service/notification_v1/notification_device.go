package notification_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
)

// NotificationDevicesPerPerson is how many devices one person keeps (⚠ my spec, backlog #334): a register past it removes
// that person's least recently used token — a guard on a push's fan-out, never reached by a person's real browsers.
const NotificationDevicesPerPerson = 20

// The device RPCs' statements.
const (
	// deviceRegisterSQL records the token for the person — or, when the token is already a row, refreshes its last-used
	// time and platform and MOVES it to this person (a token belongs to one person: signing in as someone else on that
	// device). One statement, so two registers of one token at once leave one row: the second waits on the first's
	// insert, then updates it. clock_timestamp(), not now(): two registers inside one transaction still order by time.
	deviceRegisterSQL = `INSERT INTO notification_devices (user_id, token, platform, created_at, last_used_at)
		VALUES (?, ?, ?, clock_timestamp(), clock_timestamp())
		ON CONFLICT (token) DO UPDATE
		SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, last_used_at = EXCLUDED.last_used_at`

	// deviceCapSQL removes the person's devices past their NotificationDevicesPerPerson most recently used ones.
	deviceCapSQL = `DELETE FROM notification_devices WHERE id IN (
		SELECT id FROM notification_devices WHERE user_id = ?
		ORDER BY last_used_at DESC, id DESC
		OFFSET ?)`

	// deviceUnregisterSQL removes the token only while the CALLER holds it — another person's token is never touched.
	deviceUnregisterSQL = `DELETE FROM notification_devices WHERE token = ? AND user_id = ?`

	// pushSettingGetSQL is the person's switch — no row reads as ON.
	pushSettingGetSQL = `SELECT push_on FROM notification_push_settings WHERE user_id = ?`

	pushSettingSetSQL = `INSERT INTO notification_push_settings (user_id, push_on, updated_at) VALUES (?, ?, now())
		ON CONFLICT (user_id) DO UPDATE SET push_on = EXCLUDED.push_on, updated_at = EXCLUDED.updated_at`
)

var errNoPerson = errors.New("pushes belong to a person — this caller is not one")

// personID is the caller as the person whose devices and switch these are — a caller with no person (a system identity)
// is refused.
func personID(ctx context.Context) (uint64, error) {
	userID, err := callerID(ctx)
	if err != nil {
		return 0, err
	}

	if userID == 0 {
		return 0, connect.NewError(connect.CodePermissionDenied, errNoPerson)
	}

	return userID, nil
}

// NotificationDeviceRegister records the caller's FCM token for this device (the-notifications-are-pushed-through-fcm,
// *devices*) — the app calls it on every open, which keeps the token's last-used time fresh
// (notifications-and-device-tokens-are-cleaned-up-after-three-months). A token another person holds moves to the caller.
func (s *Service) NotificationDeviceRegister(
	ctx context.Context,
	req *connect.Request[notificationv1.NotificationDeviceRegisterRequest],
) (*connect.Response[notificationv1.NotificationDeviceRegisterResponse], error) {
	userID, err := personID(ctx)
	if err != nil {
		return nil, err
	}

	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		err := tx.
			Exec(deviceRegisterSQL, userID, req.Msg.GetToken(), int16(req.Msg.GetPlatform())).
			Error
		if err != nil {
			return err
		}

		return tx.
			Exec(deviceCapSQL, userID, NotificationDevicesPerPerson).
			Error
	})
	if err != nil {
		return nil, internal(err)
	}

	return connect.NewResponse(&notificationv1.NotificationDeviceRegisterResponse{}), nil
}

// NotificationDeviceUnregister removes the caller's token — sign-out. A token the caller does not hold removes nothing
// and is never refused.
func (s *Service) NotificationDeviceUnregister(
	ctx context.Context,
	req *connect.Request[notificationv1.NotificationDeviceUnregisterRequest],
) (*connect.Response[notificationv1.NotificationDeviceUnregisterResponse], error) {
	userID, err := personID(ctx)
	if err != nil {
		return nil, err
	}

	err = s.db.
		WithContext(ctx).
		Exec(deviceUnregisterSQL, req.Msg.GetToken(), userID).
		Error
	if err != nil {
		return nil, internal(err)
	}

	return connect.NewResponse(&notificationv1.NotificationDeviceUnregisterResponse{}), nil
}

// NotificationPushSettingGet is the caller's *Notifikasi push* switch — ON until they turn it off.
func (s *Service) NotificationPushSettingGet(
	ctx context.Context,
	_ *connect.Request[notificationv1.NotificationPushSettingGetRequest],
) (*connect.Response[notificationv1.NotificationPushSettingGetResponse], error) {
	userID, err := personID(ctx)
	if err != nil {
		return nil, err
	}

	on, err := pushOn(ctx, s.db, userID)
	if err != nil {
		return nil, internal(err)
	}

	return connect.NewResponse(&notificationv1.NotificationPushSettingGetResponse{PushOn: on}), nil
}

// NotificationPushSettingSet turns the caller's pushes on or off — every device, every team. Their devices stay.
func (s *Service) NotificationPushSettingSet(
	ctx context.Context,
	req *connect.Request[notificationv1.NotificationPushSettingSetRequest],
) (*connect.Response[notificationv1.NotificationPushSettingSetResponse], error) {
	userID, err := personID(ctx)
	if err != nil {
		return nil, err
	}

	err = s.db.
		WithContext(ctx).
		Exec(pushSettingSetSQL, userID, req.Msg.GetPushOn()).
		Error
	if err != nil {
		return nil, internal(err)
	}

	return connect.NewResponse(&notificationv1.NotificationPushSettingSetResponse{}), nil
}

// pushOn is the person's switch: ON when they never set it.
func pushOn(ctx context.Context, db *gorm.DB, userID uint64) (bool, error) {
	var rows []bool

	err := db.
		WithContext(ctx).
		Raw(pushSettingGetSQL, userID).
		Scan(&rows).
		Error
	if err != nil {
		return false, err
	}

	if len(rows) == 0 {
		return true, nil
	}

	return rows[0], nil
}
