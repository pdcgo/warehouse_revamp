package notification_v1

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"gorm.io/gorm"
)

// NotificationKeepMonths is how long a notification is kept (notifications-and-device-tokens-are-cleaned-up-after-three-
// months): deleted 3 months after it HAPPENED, read or unread — a person sees nothing of it, the item simply leaves the
// list.
const NotificationKeepMonths = 3

// NotificationSweepLimit is the most notifications ONE run deletes unless told otherwise — the sweep is bounded per run,
// and a run that hits it says so (More) and leaves the rest to the next one.
const NotificationSweepLimit = 50_000

// notificationSweepBatch is how many notifications one transaction deletes (their read rows with them): its row locks
// are held only for the one statement, and a run in flight at shutdown rolls back one batch at most.
const notificationSweepBatch = 1000

// ErrNotificationSweepRunning is the sweep's answer while another sweep (another instance's daily run) holds its lock:
// this one stops without deleting anything — the other one is doing the work.
var ErrNotificationSweepRunning = errors.New("another notification sweep is running — this one stopped, the other one is doing the work")

// NotificationSweepInput is one run of the sweep.
type NotificationSweepInput struct {
	// Now is the clock the 3 months are counted back from; zero is the current time.
	Now time.Time
	// Limit is the most notifications this run deletes; 0 is NotificationSweepLimit.
	Limit int
}

// NotificationSweepResult is what one run did.
type NotificationSweepResult struct {
	// Cutoff: a notification that happened before it is deleted.
	Cutoff time.Time
	// Swept is how many notifications were deleted (their read rows went with them).
	Swept int
	// More: the run stopped at its limit with older notifications still left — the next run takes them.
	More bool
}

// The sweep's statements, in the order one batch runs them.
const (
	// notificationSweepLockSQL: ONE sweep at a time, across instances — held to the end of the batch's transaction.
	notificationSweepLockSQL = `SELECT pg_try_advisory_xact_lock(hashtext('notification_service'), hashtext('notification-sweep'))`

	// notificationSweepDeleteSQL deletes the oldest notifications that happened before the cutoff — their read rows go
	// with them (notification_reads ON DELETE CASCADE). The pick LOCKS its rows SKIP LOCKED: a row another transaction
	// holds (a read row being written for it locks it for its foreign key) is left for the next run, never waited on.
	notificationSweepDeleteSQL = `DELETE FROM notifications WHERE id IN (
		SELECT id FROM notifications
		WHERE occurred_at < ?
		ORDER BY occurred_at, id
		LIMIT ?
		FOR UPDATE SKIP LOCKED)`

	notificationSweepMoreSQL = `SELECT EXISTS (SELECT 1 FROM notifications WHERE occurred_at < ?)`
)

// SweepNotifications deletes every notification that happened more than 3 months ago, read or unread, with its read rows
// (notifications-and-device-tokens-are-cleaned-up-after-three-months). A Go method, NOT an RPC: the daily ticker in the
// server (SweepNotificationsEvery) calls it; no browser can.
//
// Idempotent and bounded: oldest first, at most Limit notifications, in transactions of notificationSweepBatch. Each
// transaction first takes the sweep's advisory lock (two instances never sweep at once — the second stops with
// ErrNotificationSweepRunning), then deletes its batch. A person reading the feed while it runs sees an item either
// still there or gone — both what a list a moment later shows. The device tokens' own clean-up is SweepDevices.
func (s *Service) SweepNotifications(ctx context.Context, in NotificationSweepInput) (NotificationSweepResult, error) {
	now := in.Now
	if now.IsZero() {
		now = time.Now()
	}

	limit := in.Limit
	if limit <= 0 {
		limit = NotificationSweepLimit
	}

	result := NotificationSweepResult{Cutoff: now.AddDate(0, -NotificationKeepMonths, 0)}

	for result.Swept < limit {
		size := min(notificationSweepBatch, limit-result.Swept)

		n, err := s.sweepBatch(ctx, result.Cutoff, size)
		if errors.Is(err, ErrNotificationSweepRunning) && result.Swept > 0 {
			// Another sweep took the lock between two of this run's batches: it carries on from here.
			result.More = true

			return result, nil
		}

		if err != nil {
			return result, err
		}

		result.Swept += n

		if n < size {
			return result, nil
		}
	}

	// The run stopped at its limit: say whether anything is left for the next one.
	err := s.db.
		WithContext(ctx).
		Raw(notificationSweepMoreSQL, result.Cutoff).
		Scan(&result.More).
		Error
	if err != nil {
		return result, err
	}

	return result, nil
}

// sweepBatch deletes up to size notifications older than the cutoff in ONE transaction, under the sweep's lock.
func (s *Service) sweepBatch(ctx context.Context, cutoff time.Time, size int) (int, error) {
	var swept int64

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var locked bool

		err := tx.
			Raw(notificationSweepLockSQL).
			Scan(&locked).
			Error
		if err != nil {
			return err
		}

		if !locked {
			return ErrNotificationSweepRunning
		}

		deleted := tx.Exec(notificationSweepDeleteSQL, cutoff, size)
		if deleted.Error != nil {
			return deleted.Error
		}

		swept = deleted.RowsAffected

		return nil
	})
	if err != nil {
		return 0, err
	}

	return int(swept), nil
}

// SweepNotificationsEvery is the DAILY clean-up: it runs the sweep once after `first`, then every `every`, until ctx
// ends — in the server's own process, as the generated-file sweep is (there is no cron). Two instances each run it; the
// sweep's lock keeps them from sweeping at once, and a second run the same day finds nothing to do. A failed run is
// logged and tried again at the next tick; a run in flight when ctx ends rolls its batch back.
func (s *Service) SweepNotificationsEvery(ctx context.Context, first, every time.Duration) {
	runEvery(ctx, first, every, s.sweepAndLog)
}

// sweepAndLog is one scheduled run: the notifications' sweep and the devices' sweep with their defaults, and a log line
// of what each did.
func (s *Service) sweepAndLog(ctx context.Context) {
	s.sweepDevicesAndLog(ctx)

	result, err := s.SweepNotifications(ctx, NotificationSweepInput{})

	switch {
	case errors.Is(err, ErrNotificationSweepRunning):
		slog.Info("notification sweep: another instance is sweeping")
	case err != nil && ctx.Err() == nil:
		slog.Warn("notification sweep failed", slog.String("err", err.Error()), slog.Int("swept", result.Swept))
	case err == nil:
		slog.Info("notification sweep",
			slog.Int("swept", result.Swept),
			slog.Bool("more", result.More),
			slog.Time("cutoff", result.Cutoff))
	}
}

// runEvery calls run once after first, then every `every` after the previous run ENDED (a slow run never overlaps the
// next), until ctx ends.
func runEvery(ctx context.Context, first, every time.Duration, run func(context.Context)) {
	timer := time.NewTimer(first)
	defer timer.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		}

		run(ctx)

		timer.Reset(every)
	}
}
