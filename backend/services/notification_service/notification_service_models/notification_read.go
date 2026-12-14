package notification_service_models

import "time"

// NotificationRead is a row of `notification_reads` — one person read one item (NotificationMarkRead, the tap). Read
// is per PERSON: another member's row never makes it read for you. Deleted with its notification (ON DELETE CASCADE).
type NotificationRead struct {
	NotificationID uint64 `gorm:"primaryKey"`
	UserID         uint64 `gorm:"primaryKey"`
	ReadAt         time.Time
}

func (NotificationRead) TableName() string {
	return "notification_reads"
}
