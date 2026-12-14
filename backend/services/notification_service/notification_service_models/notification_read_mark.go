package notification_service_models

import "time"

// NotificationReadMark is a row of `notification_read_marks` — one person's last Tandai semua dibaca in one team: every
// item of that team numbered up to ReadThroughSeq reads as read for them. It only ever moves forward.
type NotificationReadMark struct {
	TeamID         uint64 `gorm:"primaryKey"`
	UserID         uint64 `gorm:"primaryKey"`
	ReadThroughSeq uint64
	UpdatedAt      time.Time
}

func (NotificationReadMark) TableName() string {
	return "notification_read_marks"
}
