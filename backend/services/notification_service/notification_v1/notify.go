package notification_v1

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_service_models"
)

// NewNotification is one notification to write: ONE receiving team of ONE domain event (a transfer's created event is
// two — warehouse A and warehouse B). What it carries is frozen as written: the names as they are now, never re-read.
type NewNotification struct {
	// The domain event's envelope id (warehouse.events.v1.Event.event_id) — with TeamID, the write's dedup key.
	EventID string
	// The team that RECEIVES it. Equal to ActorTeamID: skipped, never written (an act never notifies its own team).
	TeamID uint64
	Kind   notificationv1.NotificationKind
	// The record the act was on — the restock, transfer, parcel, order or payment.
	RecordID uint64
	// The team whose act it was, and its name now.
	ActorTeamID   uint64
	ActorTeamName string
	// A transfer's OTHER warehouse (for A the receiving one, for B the sending one, for the selling team told of B's
	// accept the sending one) and its name now; 0 and "" otherwise.
	OtherTeamID   uint64
	OtherTeamName string
	// When the act happened — the event's occurred_at.
	OccurredAt time.Time
}

var errNotificationInvalid = errors.New("a notification needs an event id, a receiving team, a kind, a record, an acting team and a time")

// valid answers whether the item can be written at all — a caller's bug otherwise, never a fact of the world.
func (n NewNotification) valid() bool {
	return n.EventID != "" &&
		n.TeamID > 0 &&
		n.Kind != notificationv1.NotificationKind_NOTIFICATION_KIND_UNSPECIFIED &&
		n.RecordID > 0 &&
		n.ActorTeamID > 0 &&
		!n.OccurredAt.IsZero()
}

// The write's statements, in the order one team's turn runs them.
const (
	// notifyHeadLockSQL takes the team's head row FOR UPDATE and reads its last number. THE LOCK the mark-all rule
	// stands on: a second write to the team waits here until this one COMMITS, so one team's numbers are handed out
	// in commit order — and a Tandai semua dibaca that reads the committed head never covers a number whose item is
	// not committed yet.
	notifyHeadLockSQL = `SELECT last_seq FROM notification_heads WHERE team_id = ? FOR UPDATE`

	// notifyHeadEnsureSQL makes the team's head row — only for its FIRST notification (no row to lock yet). Two first
	// writes at once: the second waits on the first's insert, then finds the row and locks it.
	notifyHeadEnsureSQL = `INSERT INTO notification_heads (team_id) VALUES (?) ON CONFLICT (team_id) DO NOTHING`

	// notifyInsertSQL writes one item numbered seq. ON CONFLICT (event_id, team_id) DO NOTHING: a redelivered event —
	// or the same event twice at once, which waited on the head lock above — writes nothing and returns no row.
	notifyInsertSQL = `INSERT INTO notifications
		(team_id, seq, kind, event_id, record_id, actor_team_id, actor_team_name, other_team_id, other_team_name, occurred_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (event_id, team_id) DO NOTHING
		RETURNING id, team_id, seq, kind, event_id, record_id, actor_team_id, actor_team_name, other_team_id,
			other_team_name, occurred_at, created_at`

	// notifyHeadMoveSQL moves the head to the last number this turn wrote.
	notifyHeadMoveSQL = `UPDATE notification_heads SET last_seq = ? WHERE team_id = ?`
)

// Notify writes notifications — the in-process write notification_service's own push handlers call, one call per domain
// event (the-bell-is-a-teams-notification-feed). It is NOT an RPC: no browser can write a notification.
//
// THE CONTRACT:
//   - ONE transaction for the whole call. Each receiving team's turn takes its head row FOR UPDATE (teams in ascending
//     id, so two calls naming the same two teams never deadlock), numbers each new item from it, writes it with
//     `ON CONFLICT (event_id, team_id) DO NOTHING`, and moves the head past what it wrote.
//   - IDEMPOTENT: an item whose (event id, receiving team) is already written — a redelivery, a replay, the same event
//     twice at once — writes nothing, moves nothing and is never sent. `written` holds only the rows THIS call wrote.
//   - An item whose receiving team IS its acting team is skipped (an act never notifies its own team) — not an error.
//   - An item missing its event id, receiving team, kind, record, acting team or time refuses the WHOLE call with
//     CodeInvalidArgument, nothing written — the caller's bug, which a redelivery will not fix.
//   - Any other error: the transaction rolled back, nothing written; the push handler answers non-2xx and Pub/Sub
//     redelivers (and dead-letters it in the end).
//   - AFTER the commit — never inside it — each written row is handed to the Sender (the push). A Sender error is
//     logged and never fails or undoes the write (the-notifications-are-pushed-through-fcm, *sending*).
func (s *Service) Notify(ctx context.Context, items []NewNotification) ([]notification_service_models.Notification, error) {
	todo := make([]NewNotification, 0, len(items))

	for _, item := range items {
		if !item.valid() {
			return nil, connect.NewError(connect.CodeInvalidArgument, fmt.Errorf("%w (event %q, team %d)", errNotificationInvalid, item.EventID, item.TeamID))
		}

		if item.TeamID == item.ActorTeamID {
			continue
		}

		todo = append(todo, item)
	}

	if len(todo) == 0 {
		return []notification_service_models.Notification{}, nil
	}

	// One lock order for every call: by receiving team, then as given.
	slices.SortStableFunc(todo, func(a, b NewNotification) int {
		switch {
		case a.TeamID < b.TeamID:
			return -1
		case a.TeamID > b.TeamID:
			return 1
		}

		return 0
	})

	written := []notification_service_models.Notification{}

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		written = written[:0]

		for start := 0; start < len(todo); {
			end := start + 1
			for end < len(todo) && todo[end].TeamID == todo[start].TeamID {
				end++
			}

			rows, err := notifyTeam(tx, todo[start].TeamID, todo[start:end])
			if err != nil {
				return err
			}

			written = append(written, rows...)
			start = end
		}

		return nil
	})
	if err != nil {
		return nil, internal(err)
	}

	s.send(ctx, written)

	return written, nil
}

// notifyTeam is one receiving team's turn inside Notify's transaction: lock its head, write each item numbered from it,
// move the head past what was written.
func notifyTeam(tx *gorm.DB, teamID uint64, items []NewNotification) ([]notification_service_models.Notification, error) {
	last, err := lockHead(tx, teamID)
	if err != nil {
		return nil, err
	}

	written := []notification_service_models.Notification{}
	next := last

	for _, item := range items {
		var rows []notification_service_models.Notification

		err = tx.
			Raw(notifyInsertSQL,
				teamID, next+1, int16(item.Kind), item.EventID, item.RecordID,
				item.ActorTeamID, item.ActorTeamName, item.OtherTeamID, item.OtherTeamName, item.OccurredAt).
			Scan(&rows).
			Error
		if err != nil {
			return nil, err
		}

		// No row: this event already notified this team — nothing written, no number used.
		if len(rows) == 0 {
			continue
		}

		next++
		written = append(written, rows[0])
	}

	if next == last {
		return written, nil
	}

	err = tx.
		Exec(notifyHeadMoveSQL, next, teamID).
		Error
	if err != nil {
		return nil, err
	}

	return written, nil
}

var errNoHead = errors.New("the team's notification head is missing after it was made")

// lockHead takes the team's head row FOR UPDATE and answers its last number, making the row first when the team was
// never notified.
func lockHead(tx *gorm.DB, teamID uint64) (uint64, error) {
	var heads []uint64

	err := tx.
		Raw(notifyHeadLockSQL, teamID).
		Scan(&heads).
		Error
	if err != nil {
		return 0, err
	}

	if len(heads) == 1 {
		return heads[0], nil
	}

	err = tx.
		Exec(notifyHeadEnsureSQL, teamID).
		Error
	if err != nil {
		return 0, err
	}

	heads = nil

	err = tx.
		Raw(notifyHeadLockSQL, teamID).
		Scan(&heads).
		Error
	if err != nil {
		return 0, err
	}

	if len(heads) != 1 {
		return 0, errNoHead
	}

	return heads[0], nil
}

// send hands each written row to the Sender, after the commit. A failure is logged — the notification is saved and the
// bell has it; the push is lost for that row.
func (s *Service) send(ctx context.Context, written []notification_service_models.Notification) {
	for i := range written {
		row := &written[i]

		err := s.sender.Send(ctx, row)
		if err != nil {
			slog.Warn("notification push failed — the notification is saved, its push is lost",
				slog.Uint64("notification_id", row.ID),
				slog.Uint64("team_id", row.TeamID),
				slog.String("event_id", row.EventID),
				slog.String("err", err.Error()))
		}
	}
}
