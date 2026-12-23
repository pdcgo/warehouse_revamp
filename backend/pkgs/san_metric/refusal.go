package san_metric

import (
	"errors"
	"fmt"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// WHAT A METRIC READ REFUSES (each-service-declares-its-refusals-as-one-error-oneof,
// docs/technical/architecture/context_decision.md, its ⚠ (2) — san_metric keeps its errors, and a service that passes
// one on wraps it in its own <Service>Error). Every request check the generated MetricSearch / MetricData share — here
// and in the code metric_generate writes — refuses through one constructor below: InvalidArgument, the English sentence
// of before as the message, and a MetricRefusal (proto/warehouse/analytic_base/v1/metric_refusal.proto) naming the
// reason and the facts the sentence uses. The generated handler passes every error it returns through Wrap, which
// swaps that MetricRefusal for the service's own `<Service>Error` and its `metric_refused` case — what the screen says
// in id / en (frontend/src/api/serviceError/metricRefusal.ts).
//
// A refusal a service's OWN query makes (Refuse — a group its tables do not read) is the service's own typed case, and
// Wrap passes it on untouched.

// Refusal is a metric request san_metric's checks refuse: its sentence as the message, what it refused as Detail. It
// rides inside the *connect.Error a constructor returns (errors.As finds it there), and unwraps to the sentence — so
// errors.Is still answers ErrNotSortable, ErrRangeBackwards and ErrRangeTooLong.
type Refusal struct {
	sentence error
	// Detail is the refusal's reason and facts.
	Detail *analytic_basev1.MetricRefusal
}

// Error is the refusal's English sentence.
func (r *Refusal) Error() string {
	return r.sentence.Error()
}

// Unwrap is the sentence, so a sentinel it wraps still answers errors.Is.
func (r *Refusal) Unwrap() error {
	return r.sentence
}

// Wrap is how a generated MetricSearch / MetricData passes an error on: a san_metric Refusal goes out as the service's
// own `<Service>Error` — wrap builds it around the MetricRefusal, its `metric_refused` case — with the same code and
// sentence; any other error (a service's own typed refusal through Refuse, a fault, nil) is returned as it is.
func Wrap[E proto.Message](err error, wrap func(*analytic_basev1.MetricRefusal) E) error {
	var refusal *Refusal

	if !errors.As(err, &refusal) {
		return err
	}

	return san_refusal.New(connect.CodeInvalidArgument, refusal, wrap(refusal.Detail))
}

// refuse is a refusal: InvalidArgument, `sentence` as its message, `detail` as the error's detail until the service's
// Wrap swaps in its own wrapper — a refusal that never meets Wrap still reads as before.
func refuse(sentence error, detail *analytic_basev1.MetricRefusal) *connect.Error {
	return san_refusal.New(connect.CodeInvalidArgument, &Refusal{sentence: sentence, Detail: detail}, detail)
}

func reason(r analytic_basev1.MetricRefusalReason) *analytic_basev1.MetricRefusal {
	return &analytic_basev1.MetricRefusal{Reason: r}
}

// ── what the generated code refuses ─────────────────────────────────────────────────────────────────────────────────

// FilterEmpty is a filter item carrying no filter.
func FilterEmpty() error {
	return refuse(errors.New("a filter item carries no filter"),
		reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_FILTER_EMPTY))
}

// FilterUnsupported is a filter the metric `metricID` does not support.
func FilterUnsupported(metricID string, filter analytic_basev1.FilterType) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_FILTER_UNSUPPORTED)
	detail.MetricId = metricID
	detail.Filter = filter

	return refuse(fmt.Errorf("%s does not support %s", metricID, filter), detail)
}

// FilterTwice is a filter sent twice.
func FilterTwice(filter analytic_basev1.FilterType) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_FILTER_TWICE)
	detail.Filter = filter

	return refuse(fmt.Errorf("%s is sent twice", filter), detail)
}

// FilterRequired is a filter the metric `metricID` requires, missing.
func FilterRequired(metricID string, filter analytic_basev1.FilterType) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_FILTER_REQUIRED)
	detail.MetricId = metricID
	detail.Filter = filter

	return refuse(fmt.Errorf("%s requires %s", metricID, filter), detail)
}

// GroupUnsupported is a group the metric `metricID` does not support — the request's group or its rows_group.
func GroupUnsupported(metricID string, group analytic_basev1.GroupType) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_GROUP_UNSUPPORTED)
	detail.MetricId = metricID
	detail.Group = group

	return refuse(fmt.Errorf("%s cannot be grouped by %s", metricID, group), detail)
}

// SummarySearched is a search grouped by the summary, which has no key to rank.
func SummarySearched(group analytic_basev1.GroupType) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_SUMMARY_SEARCHED)
	detail.Group = group

	return refuse(fmt.Errorf("%s has no key — a summary is read, never searched", group), detail)
}

// NotSortable is a sort naming a field the metric `metricID` (its message `metric`) does not offer to sort by — as
// SortField's, it answers errors.Is(err, ErrNotSortable).
func NotSortable(metricID string, metric string, field string) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_NOT_SORTABLE)
	detail.MetricId = metricID
	detail.Field = field

	return refuse(fmt.Errorf("%w: %s has no field %q that carries can_sort", ErrNotSortable, metric, field), detail)
}

// MetricNotServed is a metric the service does not serve.
func MetricNotServed(metricID string) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_METRIC_NOT_SERVED)
	detail.MetricId = metricID

	return refuse(fmt.Errorf("this service does not serve %q", metricID), detail)
}

// NoMetric is a MetricData asking for no metric.
func NoMetric() error {
	return refuse(errors.New("no metric asked"), reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_NO_METRIC))
}

// RowsGroupNotSummary is a rows_group beside a `group` that is not the summary: only the headline counts by it.
func RowsGroupNotSummary(group analytic_basev1.GroupType) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_ROWS_GROUP_NOT_SUMMARY)
	detail.Group = group

	return refuse(fmt.Errorf("rows_group is the headline's — a %s read is the rows themselves", group), detail)
}

// ── what the runtime's own steps refuse (DateRange, ReadKeys) ───────────────────────────────────────────────────────

func dateMinNotADay(raw string) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_DATE_MIN_NOT_A_DAY)
	detail.DateMin = raw

	return refuse(fmt.Errorf("date_min is not a day: %q", raw), detail)
}

func dateMaxNotADay(raw string) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_DATE_MAX_NOT_A_DAY)
	detail.DateMax = raw

	return refuse(fmt.Errorf("date_max is not a day: %q", raw), detail)
}

func rangeBackwards(dateMin string, dateMax string) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_RANGE_BACKWARDS)
	detail.DateMin = dateMin
	detail.DateMax = dateMax

	return refuse(ErrRangeBackwards, detail)
}

// rangeTooLong is CheckRange's error `err` (its sentence kept) for the range start to end.
func rangeTooLong(err error, start time.Time, end time.Time) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_RANGE_TOO_LONG)
	detail.DateMin = start.Format(DateLayout)
	detail.DateMax = end.Format(DateLayout)
	detail.Days = uint32(rangeDays(start, end))
	detail.MaxDays = MaxRangeDays

	return refuse(err, detail)
}

func summaryKeyed() error {
	return refuse(errors.New("a summary takes no keys"),
		reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_SUMMARY_KEYED))
}

func keyedByDays(group analytic_basev1.GroupType) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_KEYED_BY_DAYS)
	detail.Group = group

	return refuse(fmt.Errorf("%s is keyed by days", group), detail)
}

func keyedByIDs(group analytic_basev1.GroupType) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_KEYED_BY_IDS)
	detail.Group = group

	return refuse(fmt.Errorf("%s is keyed by ids", group), detail)
}

func keyNotADay(raw string) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_KEY_NOT_A_DAY)
	detail.Day = raw

	return refuse(fmt.Errorf("%q is not a day", raw), detail)
}

func keyNotPeriodStart(raw string, group analytic_basev1.GroupType) error {
	detail := reason(analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_KEY_NOT_PERIOD_START)
	detail.Day = raw
	detail.Group = group

	return refuse(fmt.Errorf("%s is not the first day of its %s period", raw, group), detail)
}
