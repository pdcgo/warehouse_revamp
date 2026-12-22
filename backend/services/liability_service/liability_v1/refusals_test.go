package liability_v1_test

import (
	"context"
	"errors"
	"testing"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_period"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// refusal is the LiabilityServiceError a refusal carries as its detail
// (each-service-declares-its-refusals-as-one-error-oneof) — what the screen says. It fails the test when the error
// carries none.
func refusal(t *testing.T, err error) *liabilityv1.LiabilityServiceError {
	t.Helper()

	var connectErr *connect.Error
	if !errors.As(err, &connectErr) {
		t.Fatalf("%v is not a Connect error", err)
	}

	for _, detail := range connectErr.Details() {
		msg, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		typed, ok := msg.(*liabilityv1.LiabilityServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no LiabilityServiceError detail", err)

	return nil
}

// refusalCase is the case the refusal's LiabilityServiceError sets — its field name, `nothing_to_pay`.
func refusalCase(t *testing.T, err error) string {
	t.Helper()

	typed := refusal(t, err).ProtoReflect()

	set := typed.WhichOneof(typed.Descriptor().Oneofs().ByName("err"))
	if set == nil {
		t.Fatalf("%v: its LiabilityServiceError sets no case", err)
	}

	return string(set.Name())
}

// wantRefusal fails unless err is a refusal with this case.
func wantRefusal(t *testing.T, err error, want string) {
	t.Helper()

	got := refusalCase(t, err)
	if got != want {
		t.Fatalf("%v: case %s, want %s", err, got, want)
	}
}

// THE DAYS AND PERIODS, every refusal of the two pure readers — a series' required, bounded period (parsePeriod) and a
// list's optional one (listPeriod) — each its own case, the code and the English sentence as before.
func TestRefusals_ThePeriodsAndDays(t *testing.T) {
	day, month, year := san_period.Day, san_period.Month, san_period.Year

	for _, c := range []struct {
		name     string
		from, to string
		grain    san_period.Grain
		want     string
		sentence string
	}{
		{"no from", "", "2026-07-31", day, "period_required", "a daily series needs both a from and a to date"},
		{"no to", "2026-07-01", "", day, "period_required", "a daily series needs both a from and a to date"},
		{"a from that is not a day", "2026-02-31", "2026-03-01", day, "bad_date", "a date must be YYYY-MM-DD"},
		{"a to that is not a day", "2026-02-01", "2026-13-01", month, "bad_date", "a date must be YYYY-MM-DD"},
		{"the ends the wrong way round", "2026-07-31", "2026-07-01", day, "period_inverted",
			"the period's from date is after its to date"},
		{"367 days", "2025-01-01", "2026-01-02", day, "period_too_long",
			"the period is longer than its grain allows: a daily series covers at most 366 days"},
		{"61 months", "2021-01-01", "2026-01-31", month, "period_too_long",
			"the period is longer than its grain allows: a monthly series covers at most 60 months"},
		{"21 years", "2006-01-01", "2026-12-31", year, "period_too_long",
			"the period is longer than its grain allows: a yearly series covers at most 20 years"},
	} {
		t.Run(c.name, func(t *testing.T) {
			_, _, err := liability_v1.ParsePeriod(c.from, c.to, c.grain)
			if connect.CodeOf(err) != connect.CodeInvalidArgument {
				t.Fatalf("%v, want InvalidArgument", err)
			}

			var connectErr *connect.Error
			if !errors.As(err, &connectErr) || connectErr.Message() != c.sentence {
				t.Fatalf("message %q, want %q", connectErr.Message(), c.sentence)
			}

			wantRefusal(t, err, c.want)

			if c.want != "period_too_long" {
				return
			}

			tooLong := refusal(t, err).GetPeriodTooLong()
			if !errors.Is(err, san_period.ErrSpanTooLong) {
				t.Errorf("%v no longer answers errors.Is(san_period.ErrSpanTooLong)", err)
			}

			wantGroup := map[san_period.Grain]analytic_basev1.GroupType{
				day:   analytic_basev1.GroupType_GROUP_TYPE_DAILY,
				month: analytic_basev1.GroupType_GROUP_TYPE_MONTHLY,
				year:  analytic_basev1.GroupType_GROUP_TYPE_YEARLY,
			}[c.grain]
			if tooLong.GetGroup() != wantGroup || tooLong.GetMaxBuckets() != uint32(c.grain.MaxBuckets()) {
				t.Errorf("period_too_long says %v at most %d, want %v at most %d", tooLong.GetGroup(),
					tooLong.GetMaxBuckets(), wantGroup, c.grain.MaxBuckets())
			}
		})
	}

	for _, c := range []struct {
		name     string
		from, to string
		want     string
		sentence string
	}{
		{"a from that is not a day", "2026-02-31", "", "list_bad_date", "a date must be a real day, as YYYY-MM-DD"},
		{"a to that is not a day", "", "2026-13-01", "list_bad_date", "a date must be a real day, as YYYY-MM-DD"},
		{"a period ending before it starts", "2026-11-05", "2026-11-04", "list_period_inverted",
			"the period ends before it starts"},
	} {
		t.Run("list: "+c.name, func(t *testing.T) {
			_, _, err := liability_v1.ListPeriod(c.from, c.to)
			if connect.CodeOf(err) != connect.CodeInvalidArgument {
				t.Fatalf("%v, want InvalidArgument", err)
			}

			var connectErr *connect.Error
			if !errors.As(err, &connectErr) || connectErr.Message() != c.sentence {
				t.Fatalf("message %q, want %q", connectErr.Message(), c.sentence)
			}

			wantRefusal(t, err, c.want)
		})
	}

	// A grain no series is read by — refused before any read, so no database is asked.
	_, err := liability_v1.NewService(nil, nil, nil, nil).LiabilityDaily(context.Background(),
		connect.NewRequest(&liabilityv1.LiabilityDailyRequest{
			TeamId:  1,
			Filter:  &liabilityv1.LiabilityDailyFilter{From: "2026-11-01", To: "2026-11-30"},
			GroupBy: analytic_basev1.GroupType_GROUP_TYPE_WEEKLY,
		}))
	if connect.CodeOf(err) != connect.CodeInvalidArgument || !errors.Is(err, san_period.ErrGrain) {
		t.Fatalf("a weekly series: %v, want InvalidArgument answering errors.Is(san_period.ErrGrain)", err)
	}

	wantRefusal(t, err, "period_grain")

	got := refusal(t, err).GetPeriodGrain().GetGroup()
	if got != analytic_basev1.GroupType_GROUP_TYPE_WEEKLY {
		t.Errorf("period_grain names %v, want WEEKLY", got)
	}
}
