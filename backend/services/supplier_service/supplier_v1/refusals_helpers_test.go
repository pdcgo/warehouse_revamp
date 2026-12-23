package supplier_v1

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1/supplierv1metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
)

// Every refusal helper (refusals.go): today's Connect code, today's English sentence BYTE FOR BYTE as the message (the
// literals are copied from the refusals before they were typed — the wire text did not change), its sentinel still
// answering errors.Is, and its SupplierServiceError case with its fields. A case of the proto with no row here fails.
func TestRefusalHelpers(t *testing.T) {
	day := func(y int, m time.Month, d int) time.Time { return time.Date(y, m, d, 0, 0, 0, 0, time.UTC) }

	tooLong := san_metric.CheckRange(day(2025, 1, 1), day(2026, 1, 5))
	_, _, notSortable := san_metric.SortField(supplierMetricDesc, "contact")

	// The generated checks' refusal (metric_refused): the generated MetricData asked for no metric.
	_, noMetric := supplierv1metric.SupplierAnalyticServiceMetrics{}.MetricData(context.Background(),
		connect.NewRequest(&supplierv1.MetricDataRequest{}))

	if tooLong == nil || notSortable == nil {
		t.Fatalf("san_metric no longer refuses the fixtures: range %v, sort %v", tooLong, notSortable)
	}

	wrap := func(err proto.Message) *supplierv1.SupplierServiceError {
		out := &supplierv1.SupplierServiceError{}
		reflected := out.ProtoReflect()
		oneof := reflected.Descriptor().Oneofs().ByName("err")

		for i := 0; i < oneof.Fields().Len(); i++ {
			field := oneof.Fields().Get(i)
			if field.Message().FullName() == err.ProtoReflect().Descriptor().FullName() {
				reflected.Set(field, protoreflect.ValueOfMessage(err.ProtoReflect()))

				return out
			}
		}

		t.Fatalf("%T is no case of SupplierServiceError", err)

		return nil
	}

	cases := []struct {
		name     string
		err      error
		code     connect.Code
		sentence string
		sentinel error
		want     *supplierv1.SupplierServiceError
	}{
		{"supplier_not_found", supplierNotFound(), connect.CodeNotFound, "supplier not found", errSupplierMissing,
			wrap(&supplierv1.SupplierNotFoundError{})},
		{"channel_not_found", channelNotFound(), connect.CodeNotFound, "supplier store not found", errChannelMissing,
			wrap(&supplierv1.SupplierChannelNotFoundError{})},
		{"not_selling", notSellingTeam(), connect.CodeFailedPrecondition, "only a selling team has suppliers", errNotSelling,
			wrap(&supplierv1.NotSellingTeamError{})},
		{"bad_date", badDate(), connect.CodeInvalidArgument, "a date must be YYYY-MM-DD", errBadDate,
			wrap(&supplierv1.BadDateError{})},
		{"range_backwards", rangeBackwards(), connect.CodeInvalidArgument, "date_min must not be after date_max", errRangeBackwards,
			wrap(&supplierv1.RangeBackwardsError{})},
		{"range_too_long", rangeTooLong(day(2025, 1, 1), day(2026, 1, 5), tooLong), connect.CodeInvalidArgument,
			"a metric reads at most a year: 2025-01-01 to 2026-01-05 is 370 days, and a metric reads at most 366 — pick a year at most",
			san_metric.ErrRangeTooLong,
			wrap(&supplierv1.RangeTooLongError{DateMin: "2025-01-01", DateMax: "2026-01-05", MaxDays: 366})},
		{"filter_empty", filterEmpty(), connect.CodeInvalidArgument, "a filter item carries no filter", errFilterEmpty,
			wrap(&supplierv1.FilterEmptyError{})},
		{"filter_unsupported", filterUnsupported(analytic_basev1.FilterType_FILTER_TYPE_SHOP), connect.CodeInvalidArgument,
			"metrics/suppliers does not support FILTER_TYPE_SHOP", nil,
			wrap(&supplierv1.FilterUnsupportedError{Filter: analytic_basev1.FilterType_FILTER_TYPE_SHOP})},
		{"filter_repeated", filterRepeated(analytic_basev1.FilterType_FILTER_TYPE_TEAM), connect.CodeInvalidArgument,
			"FILTER_TYPE_TEAM is sent twice", nil,
			wrap(&supplierv1.FilterRepeatedError{Filter: analytic_basev1.FilterType_FILTER_TYPE_TEAM})},
		{"filter_required", filterRequired(analytic_basev1.FilterType_FILTER_TYPE_DATE_RANGE), connect.CodeInvalidArgument,
			"metrics/suppliers requires FILTER_TYPE_DATE_RANGE", nil,
			wrap(&supplierv1.FilterRequiredError{Filter: analytic_basev1.FilterType_FILTER_TYPE_DATE_RANGE})},
		{"figure_export_needs_supplier", figureExportNeedsSupplier(), connect.CodeInvalidArgument,
			"the Statistik tab is one supplier's — a supplier filter is required", errFigureExportNeedsSupplier,
			wrap(&supplierv1.FigureExportNeedsSupplierError{})},
		{"figure_export_group", figureExportGroup(analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER), connect.CodeInvalidArgument,
			"the Statistik tab is Per Periode (a day, month or year) or Per Produk, not GROUP_TYPE_SUPPLIER", nil,
			wrap(&supplierv1.FigureExportGroupError{Group: analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER})},
		{"report_one_supplier", reportOneSupplier(), connect.CodeInvalidArgument,
			"the Supplier Report ranks every supplier — one supplier's figures are its Statistik tab's export", errReportOneSupplier,
			wrap(&supplierv1.ReportOneSupplierError{})},
		{"report_sort_metric", reportSortMetric(), connect.CodeInvalidArgument,
			`the Supplier Report ranks by a field of "metrics/suppliers"`, nil,
			wrap(&supplierv1.ReportSortMetricError{MetricId: "metrics/suppliers"})},
		{"sort_not_sortable", sortNotSortable("contact", notSortable), connect.CodeInvalidArgument,
			`san_metric: the field cannot be sorted by: warehouse.supplier.v1.SupplierMetric has no field "contact"`,
			san_metric.ErrNotSortable,
			wrap(&supplierv1.SortNotSortableError{Field: "contact"})},
		{"replay_lock_held", replayLockHeld(), connect.CodeFailedPrecondition,
			"process_event_lock is already held — another replay or a developer's maintenance is in progress", errReplayLockHeld,
			wrap(&supplierv1.ReplayLockHeldError{})},
		{"event_lock_unreadable", eventLockUnreadable(fmt.Errorf("%w: %q", errEventLockUnreadable, "yes")), connect.CodeFailedPrecondition,
			`supplier: process_event_lock is not {"lock":true|false}: "yes"`, errEventLockUnreadable,
			wrap(&supplierv1.EventLockUnreadableError{})},
		{"retention_unreadable", retentionUnreadable(errNoReplayBroker), connect.CodeFailedPrecondition,
			"cannot read how far back the subscription can redeliver — refusing rather than guessing: no message broker is configured for replay",
			errNoReplayBroker,
			wrap(&supplierv1.RetentionUnreadableError{})},
		{"retention_empty", retentionEmpty(), connect.CodeFailedPrecondition,
			"the subscription retains nothing a seek could redeliver — a replay would only delete " +
				"(the local Pub/Sub emulator always reads so: it reports no topic retention, and cannot replay)", errRetentionEmpty,
			wrap(&supplierv1.RetentionEmptyError{})},
		{"outside_retention", outsideRetention(day(2026, 12, 1), day(2026, 11, 20)), connect.CodeFailedPrecondition,
			"the replay can reach back to 2026-12-01 — 2026-11-20 is outside the subscription's retention; correct older figures with an adjustment",
			nil,
			wrap(&supplierv1.OutsideRetentionError{Earliest: "2026-12-01", Start: "2026-11-20"})},
		{"broker_cannot_seek", brokerCannotSeek(errNoReplayBroker), connect.CodeFailedPrecondition,
			"the replay is refused before deleting anything — the figures are as they were: no message broker is configured for replay",
			errNoReplayBroker,
			wrap(&supplierv1.BrokerCannotSeekError{})},
		{"nothing_live_yet", nothingLiveYet(), connect.CodeFailedPrecondition,
			"no live accept has been folded yet — every figure so far came from the backfill, and a replay could not bring them back",
			errNothingLiveYet,
			wrap(&supplierv1.NothingLiveYetError{})},
		{"before_live_fold", beforeLiveFold(day(2026, 12, 11)), connect.CodeFailedPrecondition,
			"the figures before 2026-12-11 came from the backfill, which the broker never carried — start the replay on 2026-12-11 or later",
			nil,
			wrap(&supplierv1.BeforeLiveFoldError{FirstReplayable: "2026-12-11"})},
		{"metric_group_unread", metricGroupUnread(analytic_basev1.GroupType_GROUP_TYPE_SHOP), connect.CodeInvalidArgument,
			"GROUP_TYPE_SHOP is not a group this metric reads", nil,
			wrap(&supplierv1.MetricGroupUnreadError{})},
		{"metric_refused", noMetric, connect.CodeInvalidArgument, "no metric asked", nil,
			wrap(&analytic_basev1.MetricRefusal{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_NO_METRIC})},
	}

	seen := map[string]bool{}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var connectErr *connect.Error
			if !errors.As(c.err, &connectErr) {
				t.Fatalf("%v is not a Connect error", c.err)
			}

			if connectErr.Code() != c.code {
				t.Errorf("code %v, want %v", connectErr.Code(), c.code)
			}

			if connectErr.Message() != c.sentence {
				t.Errorf("sentence changed:\n got %q\nwant %q", connectErr.Message(), c.sentence)
			}

			if c.sentinel != nil && !errors.Is(c.err, c.sentinel) {
				t.Errorf("errors.Is(%v, %v) = false — the sentinel no longer answers", c.err, c.sentinel)
			}

			got := detailOf(t, connectErr)

			reflected := got.ProtoReflect()
			set := reflected.WhichOneof(reflected.Descriptor().Oneofs().ByName("err"))
			if set == nil || string(set.Name()) != c.name {
				t.Fatalf("case %v, want %s", set, c.name)
			}

			if !proto.Equal(got, c.want) {
				t.Errorf("detail %v, want %v", got, c.want)
			}
		})

		seen[c.name] = true
	}

	oneof := (&supplierv1.SupplierServiceError{}).ProtoReflect().Descriptor().Oneofs().ByName("err")
	for i := 0; i < oneof.Fields().Len(); i++ {
		name := string(oneof.Fields().Get(i).Name())
		if !seen[name] {
			t.Errorf("SupplierServiceError.%s has no helper row here", name)
		}
	}
}

// detailOf is the SupplierServiceError the Connect error carries — fails when it carries none.
func detailOf(t *testing.T, connectErr *connect.Error) *supplierv1.SupplierServiceError {
	t.Helper()

	for _, detail := range connectErr.Details() {
		msg, err := detail.Value()
		if err != nil {
			continue
		}

		typed, ok := msg.(*supplierv1.SupplierServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no SupplierServiceError detail", connectErr)

	return nil
}
