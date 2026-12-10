package notification_service_models

// NotificationHead is a row of `notification_heads` — one per team that has ever been notified: the last running number
// (`notifications.seq`) handed out in it. A write takes it FOR UPDATE before it numbers its rows, so one team's writes
// are numbered one after another, in commit order; Tandai semua dibaca reads its committed value as the person's
// read-through mark.
type NotificationHead struct {
	TeamID  uint64 `gorm:"primaryKey"`
	LastSeq uint64
}

func (NotificationHead) TableName() string {
	return "notification_heads"
}
