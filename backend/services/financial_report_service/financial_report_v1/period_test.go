package financial_report_v1_test

import (
	"context"
	"slices"
	"testing"
	"time"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/descriptorpb"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	frv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
)

// THE PERIODS — the asked one and the one before: the day before and the month before, across a month or year boundary,
// the year before; a month's last day by the calendar (a leap February included).
func TestPeriods_TheAskedOneAndTheOneBefore(t *testing.T) {
	cases := []struct {
		name              string
		group             analytic_basev1.GroupType
		from              string
		current, previous [2]string
	}{
		{"a month, beside the one before", monthly, "2026-03-01",
			[2]string{"2026-03-01", "2026-03-31"}, [2]string{"2026-02-01", "2026-02-28"}},
		{"January, beside December of the year before", monthly, "2026-01-01",
			[2]string{"2026-01-01", "2026-01-31"}, [2]string{"2025-12-01", "2025-12-31"}},
		{"a leap February's last day", monthly, "2024-03-01",
			[2]string{"2024-03-01", "2024-03-31"}, [2]string{"2024-02-01", "2024-02-29"}},
		{"this month (its last day still to come)", monthly, "2026-12-01",
			[2]string{"2026-12-01", "2026-12-31"}, [2]string{"2026-11-01", "2026-11-30"}},
		{"a year, beside the year before", yearly, "2025-01-01",
			[2]string{"2025-01-01", "2025-12-31"}, [2]string{"2024-01-01", "2024-12-31"}},
		{"this year", yearly, "2026-01-01",
			[2]string{"2026-01-01", "2026-12-31"}, [2]string{"2025-01-01", "2025-12-31"}},
		// HARIAN — one day beside the day before.
		{"a day, beside the day before", daily, "2026-03-10",
			[2]string{"2026-03-10", "2026-03-10"}, [2]string{"2026-03-09", "2026-03-09"}},
		{"the 1st, beside the month before's last day", daily, "2026-03-01",
			[2]string{"2026-03-01", "2026-03-01"}, [2]string{"2026-02-28", "2026-02-28"}},
		{"1 January, beside 31 December of the year before", daily, "2026-01-01",
			[2]string{"2026-01-01", "2026-01-01"}, [2]string{"2025-12-31", "2025-12-31"}},
		{"1 March of a leap year, beside 29 February", daily, "2024-03-01",
			[2]string{"2024-03-01", "2024-03-01"}, [2]string{"2024-02-29", "2024-02-29"}},
		{"today (the day so far), beside yesterday", daily, "2026-12-14",
			[2]string{"2026-12-14", "2026-12-14"}, [2]string{"2026-12-13", "2026-12-13"}},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			b := newBook()
			income := incomeStatement(t, b, sellingTeam, tc.group, tc.from)
			sheet := balanceSheet(t, newBook(), sellingTeam, tc.group, tc.from)

			for _, got := range []*frv1.FinancialReportPeriod{income.GetCurrent(), sheet.GetCurrent()} {
				if [2]string{got.GetFrom(), got.GetTo()} != tc.current {
					t.Errorf("current %s..%s, want %v", got.GetFrom(), got.GetTo(), tc.current)
				}
			}

			for _, got := range []*frv1.FinancialReportPeriod{income.GetPrevious(), sheet.GetPrevious()} {
				if [2]string{got.GetFrom(), got.GetTo()} != tc.previous {
					t.Errorf("previous %s..%s, want %v", got.GetFrom(), got.GetTo(), tc.previous)
				}
			}

			// The sources were read over exactly those windows.
			want := []string{tc.previous[0] + ".." + tc.previous[1], tc.current[0] + ".." + tc.current[1]}
			if got := b.called("expense"); !slices.Equal(got, want) {
				t.Errorf("expense read %v, want %v", got, want)
			}
		})
	}
}

// PERIOD VALIDATION — InvalidArgument from both reads, before any source is read: `from` not the period's first day,
// a period after this Jakarta day / month / year, a grain that is not DAILY, MONTHLY or YEARLY (unset included), a day
// that does not exist.
func TestPeriods_Validation(t *testing.T) {
	cases := []struct {
		name  string
		group analytic_basev1.GroupType
		from  string
		now   time.Time
		ok    bool
		// refusal is the FinancialReportServiceError case a refused row answers with.
		refusal string
	}{
		{"a month from its 1st", monthly, "2026-03-01", today, true, ""},
		{"a month from its 2nd", monthly, "2026-03-02", today, false, "month_not_from_first"},
		{"a month from its last day", monthly, "2026-03-31", today, false, "month_not_from_first"},
		{"this month", monthly, "2026-12-01", today, true, ""},
		{"next month", monthly, "2027-01-01", today, false, "month_after_this_month"},
		{"a year from 1 January", yearly, "2025-01-01", today, true, ""},
		{"a year from 1 March", yearly, "2025-03-01", today, false, "year_not_from_first"},
		{"a year from 2 January", yearly, "2025-01-02", today, false, "year_not_from_first"},
		{"this year", yearly, "2026-01-01", today, true, ""},
		{"next year", yearly, "2027-01-01", today, false, "year_after_this_year"},
		{"no grain", analytic_basev1.GroupType_GROUP_TYPE_UNSPECIFIED, "2026-03-01", today, false, "period_grain"},
		{"…no grain on a day that is no month's 1st", analytic_basev1.GroupType_GROUP_TYPE_UNSPECIFIED, "2026-03-10", today, false, "period_grain"},
		{"a day", daily, "2026-03-01", today, true, ""},
		{"a day mid-month", daily, "2026-03-17", today, true, ""},
		{"today, the day so far", daily, "2026-12-14", today, true, ""},
		{"tomorrow", daily, "2026-12-15", today, false, "day_after_today"},
		{"a day next year", daily, "2027-01-01", today, false, "day_after_today"},
		{"a day that does not exist", daily, "2026-02-31", today, false, "from_not_a_day"},
		{"not a day", daily, "14 Des 2026", today, false, "from_not_a_day"},
		{"a week", analytic_basev1.GroupType_GROUP_TYPE_WEEKLY, "2026-03-01", today, false, "period_grain"},
		{"a summary", analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, "2026-03-01", today, false, "period_grain"},
		{"a day that does not exist", monthly, "2026-02-31", today, false, "from_not_a_day"},
		{"a month that does not exist", monthly, "2026-13-01", today, false, "from_not_a_day"},
		{"not a day", monthly, "March", today, false, "from_not_a_day"},
		// THE JAKARTA MONTH: at 00:30 WIB on 1 January 2027 it is still 31 December in UTC — January is this month.
		{"this Jakarta month while UTC is still in the last", monthly, "2027-01-01",
			time.Date(2026, time.December, 31, 17, 30, 0, 0, time.UTC), true, ""},
		{"…and this Jakarta year", yearly, "2027-01-01",
			time.Date(2026, time.December, 31, 17, 30, 0, 0, time.UTC), true, ""},
		// THE JAKARTA DAY: at 00:30 WIB on 15 December it is still the 14th in UTC — the 15th is today, the 16th is not.
		{"today in Jakarta while UTC is still yesterday", daily, "2026-12-15",
			time.Date(2026, time.December, 14, 17, 30, 0, 0, time.UTC), true, ""},
		{"…and the next Jakarta day is still tomorrow", daily, "2026-12-16",
			time.Date(2026, time.December, 14, 17, 30, 0, 0, time.UTC), false, "day_after_today"},
		{"1 January 2027 at 00:30 WIB", daily, "2027-01-01",
			time.Date(2026, time.December, 31, 17, 30, 0, 0, time.UTC), true, ""},
		{"…at 23:30 WIB the day before, it is tomorrow", daily, "2027-01-01",
			time.Date(2026, time.December, 31, 16, 30, 0, 0, time.UTC), false, "day_after_today"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			b := newBook()
			s := serviceAt(b, tc.now)

			_, incomeErr := s.FinancialReportIncomeStatement(context.Background(), connect.NewRequest(
				&frv1.FinancialReportIncomeStatementRequest{TeamId: sellingTeam, GroupBy: tc.group, From: tc.from}))
			_, sheetErr := s.FinancialReportBalanceSheet(context.Background(), connect.NewRequest(
				&frv1.FinancialReportBalanceSheetRequest{TeamId: sellingTeam, GroupBy: tc.group, From: tc.from}))

			for name, err := range map[string]error{"Laba Rugi": incomeErr, "Neraca": sheetErr} {
				if tc.ok && err != nil {
					t.Errorf("%s refused: %v", name, err)
				}

				if !tc.ok && connect.CodeOf(err) != connect.CodeInvalidArgument {
					t.Errorf("%s answered %v, want InvalidArgument", name, err)
				}

				if !tc.ok {
					wantRefusal(t, err, tc.refusal)
				}
			}

			if !tc.ok && len(b.calls) != 0 {
				t.Errorf("refused, yet read %v", b.calls)
			}
		})
	}
}

// THE PROTO'S RULES — what buf.validate can say is said there and enforced by the validation interceptor: the team,
// the grain (DAILY, MONTHLY or YEARLY, unset refused), `from`'s shape and the period's first day (the CEL — a day's
// first day is any day).
func TestPeriods_TheProtoRules(t *testing.T) {
	cases := []struct {
		name  string
		team  uint64
		group analytic_basev1.GroupType
		from  string
		ok    bool
	}{
		{"a month", 12, monthly, "2026-03-01", true},
		{"a year", 12, yearly, "2026-01-01", true},
		{"no team", 0, monthly, "2026-03-01", false},
		{"no grain", 12, analytic_basev1.GroupType_GROUP_TYPE_UNSPECIFIED, "2026-03-01", false},
		{"a day", 12, daily, "2026-03-01", true},
		{"a day mid-month", 12, daily, "2026-03-17", true},
		{"a day not YYYY-MM-DD", 12, daily, "2026-3-17", false},
		{"a week", 12, analytic_basev1.GroupType_GROUP_TYPE_WEEKLY, "2026-03-02", false},
		{"a month not from its 1st", 12, monthly, "2026-03-02", false},
		{"a year not from 1 January", 12, yearly, "2026-03-01", false},
		{"not YYYY-MM-DD", 12, monthly, "2026-3-01", false},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			for _, req := range []proto.Message{
				&frv1.FinancialReportIncomeStatementRequest{TeamId: tc.team, GroupBy: tc.group, From: tc.from},
				&frv1.FinancialReportBalanceSheetRequest{TeamId: tc.team, GroupBy: tc.group, From: tc.from},
			} {
				err := protovalidate.Validate(req)
				if tc.ok && err != nil {
					t.Errorf("%T refused: %v", req, err)
				}

				if !tc.ok && err == nil {
					t.Errorf("%T passed, want refused", req)
				}
			}
		})
	}
}

// THE POLICY — the Biaya audience (ExpenseDailyRequest's roles), scoped by team_id, and both RPCs marked READS so the
// admin team's monitor and an agent may call them. The role × team-type matrix through the real interceptor is the
// composition root's test (#450 B2).
func TestPolicy_TheBiayaAudienceReadsIt(t *testing.T) {
	want := []role_basev1.Role{
		role_basev1.Role_ROLE_ROOT,
		role_basev1.Role_ROLE_ADMINISTRATOR,
		role_basev1.Role_ROLE_SELLING_OWNER,
		role_basev1.Role_ROLE_SELLING_ADMIN,
		role_basev1.Role_ROLE_WAREHOUSE_OWNER,
		role_basev1.Role_ROLE_WAREHOUSE_ADMIN,
	}

	for _, req := range []proto.Message{
		&frv1.FinancialReportIncomeStatementRequest{TeamId: 12},
		&frv1.FinancialReportBalanceSheetRequest{TeamId: 12},
	} {
		policy := san_auth.PolicyOf(req.ProtoReflect().Descriptor())
		if policy == nil {
			t.Fatalf("%T has no request_policy — denied to everyone", req)
		}

		if got := policy.GetRoles(); !slices.Equal(got, want) {
			t.Errorf("%T roles %v, want %v", req, got, want)
		}

		scope, scoped := san_auth.ScopeOf(req)
		if !scoped || scope != 12 {
			t.Errorf("%T scope %d (scoped %v), want team_id 12", req, scope, scoped)
		}
	}

	methods := frv1.File_warehouse_financial_report_v1_financial_report_proto.Services().
		ByName("FinancialReportService").
		Methods()

	for i := range methods.Len() {
		m := methods.Get(i)

		opts, _ := m.Options().(*descriptorpb.MethodOptions)
		if opts.GetIdempotencyLevel() != descriptorpb.MethodOptions_NO_SIDE_EFFECTS {
			t.Errorf("%s is not marked NO_SIDE_EFFECTS — the monitor and an agent are refused", m.Name())
		}
	}

	if methods.Len() != 2 {
		t.Errorf("%d RPCs, want the two statements", methods.Len())
	}
}
