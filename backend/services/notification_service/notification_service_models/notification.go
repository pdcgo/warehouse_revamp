package notification_service_models

import "time"

// Notification is a row of `notifications` — one item of a RECEIVING team's feed (the-bell-is-a-teams-notification-feed):
// another team's act that concerns it, written once from one domain event. What it shows is frozen here at write time —
// the kind, the record's id, the acting team's id and name, a transfer's other warehouse — and NO MONEY. Schema owned by
// goose (db_migrations).
type Notification struct {
	ID uint64 `gorm:"primaryKey"`

	// The team that RECEIVES it — every member sees it in that team's workspace. Never the acting team
	// (CHECK notifications_not_the_actor).
	TeamID uint64

	// The team's own running number, taken from its head row (notification_heads) under that row's lock: one team's
	// numbers are handed out in the order their writes COMMIT, which is what Tandai semua dibaca's mark relies on.
	// UNIQUE (team_id, seq).
	Seq uint64

	// warehouse.notification.v1.NotificationKind — never UNSPECIFIED (CHECK notifications_kind_set).
	Kind int16

	// The domain event's envelope id (warehouse.events.v1.Event.event_id). UNIQUE (event_id, team_id): one event may
	// notify two teams (a transfer's A and B), and a redelivered event writes nothing.
	EventID string

	RecordID      uint64
	ActorTeamID   uint64
	ActorTeamName string
	// A transfer's other warehouse; 0 and "" otherwise.
	OtherTeamID   uint64
	OtherTeamName string

	// When the act happened — the event's occurred_at. The list's order, the member-since rule and the 3-month clean-up
	// all count from it.
	OccurredAt time.Time
	CreatedAt  time.Time
}

func (Notification) TableName() string {
	return "notifications"
}
