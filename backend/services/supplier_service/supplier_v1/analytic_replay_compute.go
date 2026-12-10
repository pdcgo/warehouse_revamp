package supplier_v1

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_service_models"
)

// ReplayBroker is what a replay needs from the message broker, in this service's own terms. The implementation lives
// in the composition root, which knows the subscription and the project.
type ReplayBroker interface {
	// ReplayWindow is how far back the fold's subscription can still redeliver, read from Pub/Sub's own configuration.
	ReplayWindow(ctx context.Context) (time.Duration, error)

	// Seek redelivers every message published at or after `to` through the normal webhook.
	Seek(ctx context.Context, to time.Time) error

	// CanSeek is nil when a seek can redeliver at all, else why not — the local Pub/Sub emulator cannot (backlog #341).
	// Asked last, right before the delete: the replay is REFUSED with its figures untouched rather than cleared and
	// never refilled.
	CanSeek(ctx context.Context) error
}

var errNoReplayBroker = errors.New("no message broker is configured for replay")

// noReplayBroker is what a Service built without a broker uses: every replay is REFUSED. Never a silent success — a
// replay that deletes and cannot rebuild is the worst thing this RPC can do.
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

// AnalyticReplayCompute rebuilds every figure row from `start_date` onward — settlement's replay, read for the
// supplier (the-report-is-processed-like-settlement), on BOTH of the supplier's reports: the restock figures and
// PENJUALAN (penjualan-is-the-selling-value-on-the-order-day):
//
//	refuse outside the retention, or into the backfilled past → lock → refuse a broker that cannot seek → delete both
//	reports and their claims from the day, in one transaction → seek every subscription feeding them → unlock
//
// PENJUALAN'S CLAIM IS THE ORDER'S ROW (supplier_sale_orders), not a dedup row per event, so the range is cleared by
// what the seek will bring back — every event published from the day's Jakarta midnight on:
//   - an order PLACED in the range: its row and its parts are deleted — the placement is redelivered, and with it
//     the cancel if there was one (a cancel is never before its placement);
//   - an order placed BEFORE the range but CANCELLED in it: only its cancel is redelivered, so its row keeps the
//     placement and its parts and loses the cancel's day — the redelivered cancel then takes the parts back again;
//   - a cancel that came FIRST, its placement not folded yet, in the range: the row is deleted — the cancel comes back.
//
// ⚠ THE BACKFILLED PAST CANNOT BE REPLAYED. Figures folded by `san supplier backfill-figures`
// (past-accepts-are-backfilled-once) were never on the broker, so a seek would not bring them back. A replay must
// therefore start AFTER the live fold's first day (`figures_live_since`) — every row from then on came off the broker.
//
// ⚠ IT REPORTS "started", NEVER "done". The seek is asynchronous.
//
// The links (supplier_channel_products) are NOT deleted: a redelivered accept re-upserts its links, and the upsert keeps
// the earliest and latest accept, so the replay leaves them exactly as they were.
func (s *Service) AnalyticReplayCompute(
	ctx context.Context,
	req *connect.Request[supplierv1.AnalyticReplayComputeRequest],
) (*connect.Response[supplierv1.AnalyticReplayComputeResponse], error) {
	start, err := parseDate(req.Msg.GetStartDate())
	if err != nil {
		return nil, err
	}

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
			"the replay can reach back to %s — %s is outside the subscription's retention; correct older figures with an adjustment",
			earliest.Format(dateLayout), start.Format(dateLayout)))
	}

	liveSince, err := s.metadataValue(s.db.WithContext(ctx), supplier_service_models.MetadataFiguresLiveSince)
	if err != nil {
		return nil, internal(err)
	}

	err = refuseBackfilledPast(start, liveSince)
	if err != nil {
		return nil, err
	}

	// A lock on for longer than its lease is a dead replay's, and is taken over
	// (a-dead-replays-lock-expires-after-a-minute).
	takenAt, acquired, err := s.takeEventLock(ctx)
	if errors.Is(err, errEventLockUnreadable) {
		return nil, connect.NewError(connect.CodeFailedPrecondition, err)
	}

	if err != nil {
		return nil, internal(err)
	}

	if !acquired {
		return nil, errReplayLockHeld
	}

	// Released whatever happens below, on a context the caller's cancellation cannot abandon — a lock left held stops
	// every figure from updating.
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
	// emulator answers a seek with Unimplemented, and figures cleared there would never come back. Asked last, under the
	// lock, because the broker learns it by a probe seek to now — which only the seek below may follow.
	err = s.broker.CanSeek(ctx)
	if err != nil {
		return nil, connect.NewError(connect.CodeFailedPrecondition,
			fmt.Errorf("the replay is refused before deleting anything — the figures are as they were: %w", err))
	}

	day := start.Format(dateLayout)

	var (
		reportRows, eventLogs int64
		sales                 saleReplayCleared
	)

	// ⚠ ONE DAY, BOTH REPORTS AND THEIR CLAIMS, ONE TRANSACTION. If a claim delete failed while a figure delete
	// committed, the seek would redeliver into a claim that still says "already folded" and the range would stay empty.
	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		report := tx.Exec(`DELETE FROM supplier_product_daily_reports WHERE day >= CAST(? AS date)`, day)
		if report.Error != nil {
			return report.Error
		}

		logs := tx.Exec(`DELETE FROM supplier_event_logs WHERE day >= CAST(? AS date)`, day)
		if logs.Error != nil {
			return logs.Error
		}

		reportRows = report.RowsAffected
		eventLogs = logs.RowsAffected

		var err error

		sales, err = clearSalesFrom(tx, day)

		return err
	})
	if err != nil {
		return nil, internal(err)
	}

	// The response's counts are the restock report's, as its proto has them; Penjualan's are logged.
	slog.InfoContext(ctx, "replay cleared Penjualan from its day",
		"start_date", day,
		"sale_rows", sales.reportRows,
		"sale_orders", sales.orders,
		"sale_cancels_reopened", sales.reopened,
	)

	// The seek boundary is the Jakarta midnight the delete cut at — one calendar for both. The broker seeks every
	// subscription feeding the two reports: the accepts, the received-count corrections, the placements, the cancels.
	err = s.broker.Seek(ctx, time.Date(start.Year(), start.Month(), start.Day(), 0, 0, 0, 0, jakarta))
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, fmt.Errorf(
			"the figures from %s were cleared but the seek failed — run the replay again: %w", day, err))
	}

	return connect.NewResponse(&supplierv1.AnalyticReplayComputeResponse{
		Status:            "started",
		DeletedReportRows: reportRows,
		DeletedEventLogs:  eventLogs,
		EarliestStartDate: earliest.Format(dateLayout),
	}), nil
}

// saleReplayCleared is what the replay's delete did to Penjualan.
type saleReplayCleared struct {
	// The day rows deleted — every supplier's, from the day on.
	reportRows int64
	// The orders' claims deleted with their parts: placed in the range, or a cancel in it with no placement folded.
	orders int64
	// The orders placed before the range whose cancel, in it, is forgotten — the seek redelivers it.
	reopened int64
}

// clearSalesFrom clears Penjualan from `day` the way the seek rebuilds it (see AnalyticReplayCompute): the day rows,
// the claims of the orders whose placement comes back, and the cancel's day of the orders whose placement does not.
// Inside the replay's ONE transaction, under process_event_lock — no sales fold runs meanwhile.
func clearSalesFrom(tx *gorm.DB, day string) (saleReplayCleared, error) {
	cleared := saleReplayCleared{}

	report := tx.Exec(`DELETE FROM supplier_sale_daily_reports WHERE day >= CAST(? AS date)`, day)
	if report.Error != nil {
		return cleared, report.Error
	}

	// The parts first — they are what the deleted claims' cancels would take back.
	parts := tx.Exec(`
DELETE FROM supplier_sale_order_parts
WHERE order_id IN (SELECT order_id FROM supplier_sale_orders WHERE placed_day >= CAST(? AS date))`, day)
	if parts.Error != nil {
		return cleared, parts.Error
	}

	orders := tx.Exec(`
DELETE FROM supplier_sale_orders
WHERE placed_day >= CAST(@day AS date)
   OR (placed_day IS NULL AND cancelled_day >= CAST(@day AS date))`, map[string]any{"day": day})
	if orders.Error != nil {
		return cleared, orders.Error
	}

	reopened := tx.Exec(`
UPDATE supplier_sale_orders
SET cancelled_day = NULL, updated_at = NOW()
WHERE placed_day < CAST(@day AS date) AND cancelled_day >= CAST(@day AS date)`, map[string]any{"day": day})
	if reopened.Error != nil {
		return cleared, reopened.Error
	}

	cleared.reportRows = report.RowsAffected
	cleared.orders = orders.RowsAffected
	cleared.reopened = reopened.RowsAffected

	return cleared, nil
}

// refuseBackfilledPast refuses a replay that would delete figures only the backfill wrote. Every row on a day AFTER the
// live fold's first accept came off the broker; that day itself may still hold a backfilled accept from earlier in it.
func refuseBackfilledPast(start time.Time, liveSince string) error {
	if liveSince == "" {
		return connect.NewError(connect.CodeFailedPrecondition, errors.New(
			"no live accept has been folded yet — every figure so far came from the backfill, and a replay could not bring them back"))
	}

	since, err := time.Parse(liveSinceLayout, liveSince)
	if err != nil {
		return internal(fmt.Errorf("%s is %q: %w", supplier_service_models.MetadataFiguresLiveSince, liveSince, err))
	}

	sinceDay := since.In(jakarta)
	firstReplayable := time.Date(sinceDay.Year(), sinceDay.Month(), sinceDay.Day(), 0, 0, 0, 0, time.UTC).AddDate(0, 0, 1)

	if start.Before(firstReplayable) {
		return connect.NewError(connect.CodeFailedPrecondition, fmt.Errorf(
			"the figures before %s came from the backfill, which the broker never carried — start the replay on %s or later",
			firstReplayable.Format(dateLayout), firstReplayable.Format(dateLayout)))
	}

	return nil
}

// earliestReplayDay is the first Jakarta day the subscription can still redeliver WHOLE — the first Jakarta midnight
// at or after now − window.
func earliestReplayDay(now time.Time, window time.Duration) time.Time {
	reach := now.Add(-window).In(jakarta)

	midnight := time.Date(reach.Year(), reach.Month(), reach.Day(), 0, 0, 0, 0, jakarta)
	if midnight.Before(reach) {
		midnight = midnight.AddDate(0, 0, 1)
	}

	return time.Date(midnight.Year(), midnight.Month(), midnight.Day(), 0, 0, 0, 0, time.UTC)
}
