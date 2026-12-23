package supplier_v1

import (
	"errors"
	"fmt"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW SupplierService REFUSES — one helper per SupplierServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before, and adds its case as the error's detail; the frontend says it from `serviceError.supplier.<case>`.
// A refusal sent any other way fails san_refusal's guard test.
//
// An error a package hands back (san_metric's range and sort checks, the broker's) keeps its text as the sentence, and the
// case names what was wrong — never the passed text.

var (
	errFilterEmpty               = errors.New("a filter item carries no filter")
	errFigureExportNeedsSupplier = errors.New("the Statistik tab is one supplier's — a supplier filter is required")
	errReportOneSupplier         = errors.New("the Supplier Report ranks every supplier — one supplier's figures are its Statistik tab's export")
	errRetentionEmpty            = errors.New("the subscription retains nothing a seek could redeliver — a replay would only delete " +
		"(the local Pub/Sub emulator always reads so: it reports no topic retention, and cannot replay)")
	errNothingLiveYet = errors.New(
		"no live accept has been folded yet — every figure so far came from the backfill, and a replay could not bring them back")
)

func refuse(code connect.Code, sentence error, err *supplierv1.SupplierServiceError) error {
	return san_refusal.New(code, sentence, err)
}

func supplierNotFound() error {
	return refuse(connect.CodeNotFound, errSupplierMissing, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_SupplierNotFound{SupplierNotFound: &supplierv1.SupplierNotFoundError{}},
	})
}

func channelNotFound() error {
	return refuse(connect.CodeNotFound, errChannelMissing, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_ChannelNotFound{ChannelNotFound: &supplierv1.SupplierChannelNotFoundError{}},
	})
}

func notSellingTeam() error {
	return refuse(connect.CodeFailedPrecondition, errNotSelling, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_NotSelling{NotSelling: &supplierv1.NotSellingTeamError{}},
	})
}

func badDate() error {
	return refuse(connect.CodeInvalidArgument, errBadDate, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_BadDate{BadDate: &supplierv1.BadDateError{}},
	})
}

func rangeBackwards() error {
	return refuse(connect.CodeInvalidArgument, errRangeBackwards, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_RangeBackwards{RangeBackwards: &supplierv1.RangeBackwardsError{}},
	})
}

// rangeTooLong is san_metric.CheckRange's refusal (`err`, its sentence kept) as this service's case.
func rangeTooLong(start, end time.Time, err error) error {
	return refuse(connect.CodeInvalidArgument, err, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_RangeTooLong{RangeTooLong: &supplierv1.RangeTooLongError{
			DateMin: start.Format(dateLayout),
			DateMax: end.Format(dateLayout),
			MaxDays: san_metric.MaxRangeDays,
		}},
	})
}

func filterEmpty() error {
	return refuse(connect.CodeInvalidArgument, errFilterEmpty, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_FilterEmpty{FilterEmpty: &supplierv1.FilterEmptyError{}},
	})
}

func filterUnsupported(kind analytic_basev1.FilterType) error {
	sentence := fmt.Errorf("%s does not support %s", supplierMetricOption.GetMetricId(), kind)

	return refuse(connect.CodeInvalidArgument, sentence, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_FilterUnsupported{
			FilterUnsupported: &supplierv1.FilterUnsupportedError{Filter: kind},
		},
	})
}

func filterRepeated(kind analytic_basev1.FilterType) error {
	sentence := fmt.Errorf("%s is sent twice", kind)

	return refuse(connect.CodeInvalidArgument, sentence, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_FilterRepeated{FilterRepeated: &supplierv1.FilterRepeatedError{Filter: kind}},
	})
}

func filterRequired(kind analytic_basev1.FilterType) error {
	sentence := fmt.Errorf("%s requires %s", supplierMetricOption.GetMetricId(), kind)

	return refuse(connect.CodeInvalidArgument, sentence, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_FilterRequired{FilterRequired: &supplierv1.FilterRequiredError{Filter: kind}},
	})
}

func figureExportNeedsSupplier() error {
	return refuse(connect.CodeInvalidArgument, errFigureExportNeedsSupplier, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_FigureExportNeedsSupplier{
			FigureExportNeedsSupplier: &supplierv1.FigureExportNeedsSupplierError{},
		},
	})
}

func figureExportGroup(group analytic_basev1.GroupType) error {
	sentence := fmt.Errorf("the Statistik tab is Per Periode (a day, month or year) or Per Produk, not %s", group)

	return refuse(connect.CodeInvalidArgument, sentence, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_FigureExportGroup{
			FigureExportGroup: &supplierv1.FigureExportGroupError{Group: group},
		},
	})
}

func reportOneSupplier() error {
	return refuse(connect.CodeInvalidArgument, errReportOneSupplier, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_ReportOneSupplier{ReportOneSupplier: &supplierv1.ReportOneSupplierError{}},
	})
}

func reportSortMetric() error {
	metricID := supplierMetricOption.GetMetricId()
	sentence := fmt.Errorf("the Supplier Report ranks by a field of %q", metricID)

	return refuse(connect.CodeInvalidArgument, sentence, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_ReportSortMetric{
			ReportSortMetric: &supplierv1.ReportSortMetricError{MetricId: metricID},
		},
	})
}

// sortNotSortable is san_metric.SortField's refusal (`err`, its sentence kept) of the sort's `field`.
func sortNotSortable(field string, err error) error {
	return refuse(connect.CodeInvalidArgument, err, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_SortNotSortable{SortNotSortable: &supplierv1.SortNotSortableError{Field: field}},
	})
}

// THE REPLAY'S REFUSALS — settlement_service's replay refuses with the same cases, and the screen says them alike.

func replayLockHeld() error {
	return refuse(connect.CodeFailedPrecondition, errReplayLockHeld, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_ReplayLockHeld{ReplayLockHeld: &supplierv1.ReplayLockHeldError{}},
	})
}

// eventLockUnreadable is takeEventLock's errEventLockUnreadable (`err`, its sentence kept).
func eventLockUnreadable(err error) error {
	return refuse(connect.CodeFailedPrecondition, err, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_EventLockUnreadable{EventLockUnreadable: &supplierv1.EventLockUnreadableError{}},
	})
}

// retentionUnreadable is the broker's ReplayWindow failing with `err`.
func retentionUnreadable(err error) error {
	sentence := fmt.Errorf("cannot read how far back the subscription can redeliver — refusing rather than guessing: %w", err)

	return refuse(connect.CodeFailedPrecondition, sentence, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_RetentionUnreadable{RetentionUnreadable: &supplierv1.RetentionUnreadableError{}},
	})
}

func retentionEmpty() error {
	return refuse(connect.CodeFailedPrecondition, errRetentionEmpty, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_RetentionEmpty{RetentionEmpty: &supplierv1.RetentionEmptyError{}},
	})
}

func outsideRetention(earliest, start time.Time) error {
	sentence := fmt.Errorf(
		"the replay can reach back to %s — %s is outside the subscription's retention; correct older figures with an adjustment",
		earliest.Format(dateLayout), start.Format(dateLayout))

	return refuse(connect.CodeFailedPrecondition, sentence, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_OutsideRetention{OutsideRetention: &supplierv1.OutsideRetentionError{
			Earliest: earliest.Format(dateLayout),
			Start:    start.Format(dateLayout),
		}},
	})
}

// brokerCannotSeek is the broker's CanSeek answering `err`.
func brokerCannotSeek(err error) error {
	sentence := fmt.Errorf("the replay is refused before deleting anything — the figures are as they were: %w", err)

	return refuse(connect.CodeFailedPrecondition, sentence, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_BrokerCannotSeek{BrokerCannotSeek: &supplierv1.BrokerCannotSeekError{}},
	})
}

func nothingLiveYet() error {
	return refuse(connect.CodeFailedPrecondition, errNothingLiveYet, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_NothingLiveYet{NothingLiveYet: &supplierv1.NothingLiveYetError{}},
	})
}

func beforeLiveFold(firstReplayable time.Time) error {
	day := firstReplayable.Format(dateLayout)
	sentence := fmt.Errorf(
		"the figures before %s came from the backfill, which the broker never carried — start the replay on %s or later",
		day, day)

	return refuse(connect.CodeFailedPrecondition, sentence, &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_BeforeLiveFold{BeforeLiveFold: &supplierv1.BeforeLiveFoldError{FirstReplayable: day}},
	})
}

// metricGroupUnread is a group the metric's query does not read — the generated check let it through (the metric lists
// it), and no table holds such a key. InvalidArgument, its sentence as before.
func metricGroupUnread(group analytic_basev1.GroupType) error {
	return refuse(connect.CodeInvalidArgument, fmt.Errorf("%s is not a group this metric reads", group), &supplierv1.SupplierServiceError{
		Err: &supplierv1.SupplierServiceError_MetricGroupUnread{MetricGroupUnread: &supplierv1.MetricGroupUnreadError{}},
	})
}
