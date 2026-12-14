package notification_service_models

import "time"

// NotificationDevice is a row of `notification_devices` — one FCM registration token a person's pushes go to
// (the-notifications-are-pushed-through-fcm), its own record with its last-used time
// (notifications-and-device-tokens-are-cleaned-up-after-three-months). Schema owned by goose (db_migrations).
type NotificationDevice struct {
	ID uint64 `gorm:"primaryKey"`

	// The person who holds the token. A token belongs to ONE person: registering it as another moves the row.
	UserID uint64

	// The FCM registration token. UNIQUE.
	Token string

	// warehouse.notification.v1.NotificationDevicePlatform — never UNSPECIFIED (CHECK notification_devices_platform_set).
	Platform int16

	CreatedAt time.Time

	// The last time the app registered the token — it does on every open. Unused for 3 months: swept.
	LastUsedAt time.Time
}

func (NotificationDevice) TableName() string {
	return "notification_devices"
}

// NotificationPushSetting is a row of `notification_push_settings` — one person's *Notifikasi push* switch. No row = ON.
type NotificationPushSetting struct {
	UserID    uint64 `gorm:"primaryKey"`
	PushOn    bool
	UpdatedAt time.Time
}

func (NotificationPushSetting) TableName() string {
	return "notification_push_settings"
}
