package san_metric

import (
	"errors"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
)

// EVERY REFUSAL OF THE METRIC CHECKS IS TYPED (each-service-declares-its-refusals-as-one-error-oneof, ⚠ (2)): the code
// and the English sentence of before, byte for byte — the sentences below are the old `Invalidf` / `NotSortable` /
// DateRange / ReadKeys texts — and a MetricRefusal naming the reason and the facts the sentence uses.

func readKeysErr(group analytic_basev1.GroupType, keys *analytic_basev1.MetricKeys) error {
	_, err := ReadKeys(group, keys)

	return err
}

func dateRangeErr(dateMin, dateMax string) error {
	_, _, err := DateRange(&analytic_basev1.DateRangeFilter{DateMin: dateMin, DateMax: dateMax})

	return err
}

func days(list ...string) *analytic_basev1.MetricKeys {
	return &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Days{Days: &analytic_basev1.DayList{Days: list}}}
}

func ids(list ...uint64) *analytic_basev1.MetricKeys {
	return &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: list}}}
}

type R = analytic_basev1.MetricRefusal

func TestEveryRefusalIsTyped(t *testing.T) {
	const metricID = "metrics/suppliers"

	shop := analytic_basev1.FilterType_FILTER_TYPE_SHOP
	dateRange := analytic_basev1.FilterType_FILTER_TYPE_DATE_RANGE
	daily := analytic_basev1.GroupType_GROUP_TYPE_DAILY
	weekly := analytic_basev1.GroupType_GROUP_TYPE_WEEKLY
	monthly := analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
	summary := analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
	product := analytic_basev1.GroupType_GROUP_TYPE_PRODUCT

	cases := []struct {
		name     string
		err      error
		sentence string
		want     *R
	}{
		{"a filter item carrying none", FilterEmpty(), "a filter item carries no filter",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_FILTER_EMPTY}},
		{"a filter the metric lacks", FilterUnsupported(metricID, shop),
			"metrics/suppliers does not support FILTER_TYPE_SHOP",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_FILTER_UNSUPPORTED, MetricId: metricID, Filter: shop}},
		{"a filter sent twice", FilterTwice(shop), "FILTER_TYPE_SHOP is sent twice",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_FILTER_TWICE, Filter: shop}},
		{"a required filter missing", FilterRequired(metricID, dateRange),
			"metrics/suppliers requires FILTER_TYPE_DATE_RANGE",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_FILTER_REQUIRED, MetricId: metricID, Filter: dateRange}},
		{"a group the metric lacks", GroupUnsupported(metricID, product),
			"metrics/suppliers cannot be grouped by GROUP_TYPE_PRODUCT",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_GROUP_UNSUPPORTED, MetricId: metricID, Group: product}},
		{"a search of the summary", SummarySearched(summary),
			"GROUP_TYPE_SUMMARY has no key — a summary is read, never searched",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_SUMMARY_SEARCHED, Group: summary}},
		{"a sort the metric does not offer", NotSortable(metricID, "warehouse.supplier.v1.SupplierMetric", "contact"),
			`san_metric: the field cannot be sorted by: warehouse.supplier.v1.SupplierMetric has no field "contact" that carries can_sort`,
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_NOT_SORTABLE, MetricId: metricID, Field: "contact"}},
		{"a metric the service does not serve", MetricNotServed("metrics/elsewhere"),
			`this service does not serve "metrics/elsewhere"`,
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_METRIC_NOT_SERVED, MetricId: "metrics/elsewhere"}},
		{"no metric asked", NoMetric(), "no metric asked",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_NO_METRIC}},
		{"a rows_group beside rows", RowsGroupNotSummary(daily),
			"rows_group is the headline's — a GROUP_TYPE_DAILY read is the rows themselves",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_ROWS_GROUP_NOT_SUMMARY, Group: daily}},

		// DateRange's own steps.
		{"a first day that is no day", dateRangeErr("2026-13-01", "2026-12-01"), `date_min is not a day: "2026-13-01"`,
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_DATE_MIN_NOT_A_DAY, DateMin: "2026-13-01"}},
		{"a last day that is no day", dateRangeErr("2026-12-01", "tomorrow"), `date_max is not a day: "tomorrow"`,
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_DATE_MAX_NOT_A_DAY, DateMax: "tomorrow"}},
		{"a range backwards", dateRangeErr("2026-10-02", "2026-10-01"), "date_min must not be after date_max",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_RANGE_BACKWARDS, DateMin: "2026-10-02", DateMax: "2026-10-01"}},
		{"a range over a year", dateRangeErr("2025-01-01", "2026-01-05"),
			"a metric reads at most a year: 2025-01-01 to 2026-01-05 is 370 days, and a metric reads at most 366 — pick a year at most",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_RANGE_TOO_LONG, DateMin: "2025-01-01",
				DateMax: "2026-01-05", Days: 370, MaxDays: MaxRangeDays}},

		// ReadKeys' own steps.
		{"a summary sent keys", readKeysErr(summary, ids(1)), "a summary takes no keys",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_SUMMARY_KEYED}},
		{"a time group sent no days", readKeysErr(monthly, ids(1)), "GROUP_TYPE_MONTHLY is keyed by days",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_KEYED_BY_DAYS, Group: monthly}},
		{"an id group sent no ids", readKeysErr(product, days("2026-12-01")), "GROUP_TYPE_PRODUCT is keyed by ids",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_KEYED_BY_IDS, Group: product}},
		{"a key that is no day", readKeysErr(daily, days("12/01")), `"12/01" is not a day`,
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_KEY_NOT_A_DAY, Day: "12/01"}},
		{"a key that starts no period", readKeysErr(weekly, days("2026-12-02")),
			"2026-12-02 is not the first day of its GROUP_TYPE_WEEKLY period",
			&R{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_KEY_NOT_PERIOD_START, Day: "2026-12-02", Group: weekly}},
	}

	reasons := map[analytic_basev1.MetricRefusalReason]bool{}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var refused *connect.Error
			if !errors.As(c.err, &refused) {
				t.Fatalf("want a connect error, got %T %v", c.err, c.err)
			}

			if refused.Code() != connect.CodeInvalidArgument || refused.Message() != c.sentence {
				t.Fatalf("want InvalidArgument %q, got %s %q", c.sentence, refused.Code(), refused.Message())
			}

			var refusal *Refusal
			if !errors.As(c.err, &refusal) || !proto.Equal(refusal.Detail, c.want) {
				t.Fatalf("want the refusal %v, got %v", c.want, refusal)
			}

			// Before a service wraps it, the MetricRefusal itself is the detail.
			details := refused.Details()
			if len(details) != 1 {
				t.Fatalf("want one detail, got %d", len(details))
			}

			value, err := details[0].Value()
			if err != nil || !proto.Equal(value, c.want) {
				t.Fatalf("want the detail %v, got %v %v", c.want, value, err)
			}
		})

		reasons[c.want.GetReason()] = true
	}

	// Every reason the proto declares has its check above — a reason added there and never sent fails here.
	values := analytic_basev1.MetricRefusalReason(0).Descriptor().Values()
	for i := range values.Len() {
		r := analytic_basev1.MetricRefusalReason(values.Get(i).Number())
		if r != analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_UNSPECIFIED && !reasons[r] {
			t.Errorf("%s: no check here refuses with it", r)
		}
	}
}

// The sentinels a caller tests for still answer errors.Is, before and after a service wraps the refusal.
func TestARefusalKeepsItsSentinel(t *testing.T) {
	cases := []struct {
		err      error
		sentinel error
	}{
		{NotSortable("metrics/suppliers", "warehouse.supplier.v1.SupplierMetric", "contact"), ErrNotSortable},
		{dateRangeErr("2026-10-02", "2026-10-01"), ErrRangeBackwards},
		{dateRangeErr("2025-01-01", "2026-01-05"), ErrRangeTooLong},
	}

	for _, c := range cases {
		if !errors.Is(c.err, c.sentinel) {
			t.Errorf("%v: want errors.Is %v", c.err, c.sentinel)
		}

		if !errors.Is(Wrap(c.err, supplierRefused), c.sentinel) {
			t.Errorf("%v wrapped: want errors.Is %v", c.err, c.sentinel)
		}
	}
}

func supplierRefused(refusal *analytic_basev1.MetricRefusal) *supplierv1.SupplierServiceError {
	return &supplierv1.SupplierServiceError{Err: &supplierv1.SupplierServiceError_MetricRefused{MetricRefused: refusal}}
}

// Wrap sends a refusal as the service's own error — its code and sentence unchanged, the service's wrapper the ONE
// detail — and passes anything else on as it is.
func TestWrap(t *testing.T) {
	err := Wrap(FilterTwice(analytic_basev1.FilterType_FILTER_TYPE_TEAM), supplierRefused)

	var wrapped *connect.Error
	if !errors.As(err, &wrapped) {
		t.Fatalf("want a connect error, got %T", err)
	}

	if wrapped.Code() != connect.CodeInvalidArgument || wrapped.Message() != "FILTER_TYPE_TEAM is sent twice" {
		t.Fatalf("want the code and sentence kept, got %s %q", wrapped.Code(), wrapped.Message())
	}

	details := wrapped.Details()
	if len(details) != 1 {
		t.Fatalf("want the service's wrapper as the one detail, got %d details", len(details))
	}

	value, err := details[0].Value()
	if err != nil {
		t.Fatal(err)
	}

	want := supplierRefused(&analytic_basev1.MetricRefusal{
		Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_FILTER_TWICE,
		Filter: analytic_basev1.FilterType_FILTER_TYPE_TEAM,
	})
	if !proto.Equal(value, want) {
		t.Fatalf("want %v, got %v", want, value)
	}

	// A service's own refusal, a fault and nil go on as they are.
	own := connect.NewError(connect.CodeFailedPrecondition, errors.New("a shop and a person cannot be read together"))
	fault := errors.New("the database is gone")

	if Wrap(own, supplierRefused) != error(own) {
		t.Errorf("a service's own refusal: want it untouched")
	}

	if Wrap(fault, supplierRefused) != fault {
		t.Errorf("a fault: want it untouched")
	}

	if Wrap(nil, supplierRefused) != nil {
		t.Errorf("nil: want nil")
	}
}
