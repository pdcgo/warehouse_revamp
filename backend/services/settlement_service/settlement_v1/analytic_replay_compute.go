package settlement_v1

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
)

// ReplayBroker is what a replay needs from the message broker, in this service's own terms. The
// implementation lives in the composition root, which knows the subscription and the project.
type ReplayBroker interface {
	// ReplayWindow is how far back the fold's subscription can still redeliver, read from Pub/Sub's own
	// configuration (#the-replay-is-bounded-by-the-subscription-retention).
	ReplayWindow(ctx context.Context) (time.Duration, error)

	// Seek redelivers every message published at or after `to` through the normal webhook
	// (#the-replay-seeks-the-broker).
	Seek(ctx context.Context, to time.Time) error

	// CanSeek is nil when a seek can redeliver at all, else why not — the local Pub/Sub emulator cannot (backlog #341).
	// Asked last, right before the delete: the replay is REFUSED with its range untouched rather than cleared and
	// never refilled.
	CanSeek(ctx context.Context) error
}

var errNoReplayBroker = errors.New("no message broker is configured for replay")

// noReplayBroker is what a Service built without a broker uses: every replay is REFUSED. Never a silent
// success — a replay that deletes and cannot rebuild is the worst thing this RPC can do.
type noReplayBroker struct{}

func (noReplayBroker) ReplayWindow(context.Context) (time.Duration, error) {
	return 0, errNoReplayBroker
}

func (noReplayBroker) Seek(context.Context, time.Time) error {
	return errNoReplayBroker
}

func (noReplayBroker) CanSeek(context.Context) error {
	return errNoReplayBroker
}

var errReplayLockHeld = connect.NewError(
	connect.CodeFailedPrecondition,
	errors.New("process_event_lock is already held — another replay or a developer's maintenance is in progress"),
)

// AnalyticReplayCompute rebuilds every report row from `start_date` onward
// (analytic_context.md §How AnalyticReplayCompute works).
//
//	refuse outside the retention → lock → refuse a broker that cannot seek → delete three tables on one line → seek → unlock
//
// ⚠ IT REPORTS "started", NEVER "done". The seek is asynchronous: the messages come back through the
// webhook over the following minutes, and nothing here can know when the last one has.
func (s *Service) AnalyticReplayCompute(
	ctx context.Context,
	req *connect.Request[settlementv1.AnalyticReplayComputeRequest],
) (*connect.Response[settlementv1.AnalyticReplayComputeResponse], error) {
	start, err := parseDate(req.Msg.GetStartDate())
	if err != nil {
		return nil, err
	}

	// THE ONE BOUND, read and never assumed. If it cannot be read the replay is refused: a guard that
	// guesses deletes days it cannot rebuild.
	window, err := s.broker.ReplayWindow(ctx)
	if err != nil {
		return nil, connect.NewError(connect.CodeFailedPrecondition,
			fmt.Errorf("cannot read how far back the subscription can redeliver — refusing rather than guessing: %w", err))
	}

	// The local Pub/Sub emulator lands here: it reports no topic retention, so every dev fold's window reads 0
	// (measured 2026-12-09, backlog #341).
	if window <= 0 {
		return nil, connect.NewError(connect.CodeFailedPrecondition,
			errors.New("the subscription retains nothing a seek could redeliver — a replay would only delete "+
				"(the local Pub/Sub emulator always reads so: it reports no topic retention, and cannot replay)"))
	}

	earliest := earliestReplayDay(time.Now(), window)

	if start.Before(earliest) {
		return nil, connect.NewError(connect.CodeFailedPrecondition, fmt.Errorf(
			"the replay can reach back to %s — %s is outside the subscription's retention; repair older damage with a system_adjustment",
			earliest.Format(dateLayout), start.Format(dateLayout)))
	}

	// A lock on for longer than its lease is a dead replay's, and is taken over
	// (a-dead-replays-lock-expires-after-a-minute).
	takenAt, acquired, err := s.takeEventLock(ctx)
	if errors.Is(err, errEventLockUnreadable) {
		return nil, connect.NewError(connect.CodeFailedPrecondition, err)
	}

	if err != nil {
		return nil, dbError(err)
	}

	if !acquired {
		return nil, errReplayLockHeld
	}

	// Released whatever happens below, and on a context the caller's cancellation cannot abandon — a lock
	// left held stops every report in the service from updating.
	defer func() {
		released, releaseErr := s.releaseEventLock(context.WithoutCancel(ctx), takenAt)
		if releaseErr == nil && !released {
			slog.WarnContext(ctx, "replay finished after its lock's lease — another replay holds it now, so it was left to that one",
				"taken_at", takenAt)
		}

		if releaseErr != nil {
			slog.ErrorContext(ctx, "replay finished but process_event_lock was NOT released — "+
				"the fold is stopped until it is set back to {\"lock\":false}",
				"error", releaseErr,
			)
		}
	}()

	// A BROKER THAT CANNOT SEEK REFUSES THE REPLAY HERE, before anything is deleted (backlog #341): the local Pub/Sub
	// emulator answers a seek with Unimplemented, and a range cleared there would never come back. Asked last, under
	// the lock, because the broker learns it by a probe seek to now — which only the seek below may follow.
	err = s.broker.CanSeek(ctx)
	if err != nil {
		return nil, connect.NewError(connect.CodeFailedPrecondition,
			fmt.Errorf("the replay is refused before deleting anything — the reports are as they were: %w", err))
	}

	day := start.Format(dateLayout)

	var shopDays, userDays, eventLogs int64

	// ⚠ ONE PREDICATE, THREE TABLES, ONE TRANSACTION (#the-replay-cuts-three-tables-on-one-line). If the
	// dedup delete failed while the report delete committed, the seek would redeliver into a table that
	// still says "already processed" and the range would stay empty.
	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		shop := tx.Exec(`DELETE FROM shop_settlement_daily_reports WHERE day >= CAST(? AS date)`, day)
		if shop.Error != nil {
			return shop.Error
		}

		user := tx.Exec(`DELETE FROM user_settlement_daily_reports WHERE day >= CAST(? AS date)`, day)
		if user.Error != nil {
			return user.Error
		}

		logs := tx.Exec(`DELETE FROM settlement_event_logs WHERE day >= CAST(? AS date)`, day)
		if logs.Error != nil {
			return logs.Error
		}

		// THE PERSON'S LAST DAY, recomputed for every scope the cut reached
		// (#the-person-list-reads-the-last-day-from-the-user-report). The fold only raises it, so a day the replay
		// removed and the redelivery never brings back would otherwise stay on the list. MAX of the rows left — NULL
		// when none are, and the redelivery raises it again from there. Same transaction: never a list that orders
		// by days the daily table no longer has.
		lastDays := tx.Exec(`
UPDATE user_settlement_reports u
SET last_day     = (SELECT MAX(d.day) FROM user_settlement_daily_reports d
                    WHERE d.user_id = u.user_id AND d.team_id = u.team_id),
    last_updated = NOW()
WHERE u.last_day >= CAST(? AS date)`, day)
		if lastDays.Error != nil {
			return lastDays.Error
		}

		shopDays = shop.RowsAffected
		userDays = user.RowsAffected
		eventLogs = logs.RowsAffected

		return nil
	})
	if err != nil {
		return nil, dbError(err)
	}

	// The seek boundary is the Jakarta midnight the delete cut at — one calendar for both.
	err = s.broker.Seek(ctx, time.Date(start.Year(), start.Month(), start.Day(), 0, 0, 0, 0, jakarta))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, fmt.Errorf(
			"the reports from %s were cleared but the seek failed — run the replay again: %w", day, err))
	}

	return connect.NewResponse(&settlementv1.AnalyticReplayComputeResponse{
		Status:            "started",
		DeletedShopDays:   shopDays,
		DeletedUserDays:   userDays,
		DeletedEventLogs:  eventLogs,
		EarliestStartDate: earliest.Format(dateLayout),
	}), nil
}

// earliestReplayDay is the first Jakarta day the subscription can still redeliver WHOLE — the first
// Jakarta midnight at or after now − window.
func earliestReplayDay(now time.Time, window time.Duration) time.Time {
	reach := now.Add(-window).In(jakarta)

	midnight := time.Date(reach.Year(), reach.Month(), reach.Day(), 0, 0, 0, 0, jakarta)
	if midnight.Before(reach) {
		midnight = midnight.AddDate(0, 0, 1)
	}

	return time.Date(midnight.Year(), midnight.Month(), midnight.Day(), 0, 0, 0, 0, time.UTC)
}
