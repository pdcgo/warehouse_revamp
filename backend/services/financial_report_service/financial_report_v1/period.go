package financial_report_v1

import (
	"errors"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_period"
)

// THE PERIOD — a day (Harian), a month (Bulanan) or a year (Tahunan), beside the one before (SAK shows two periods): the
// Laba Rugi over it, the Neraca at the END of its last day. Jakarta days throughout
// (harian-is-a-period-beside-bulanan-and-tahunan). Today is a day like any other, read as it stands so far — the page
// marks it *berjalan*.

// period is a whole day, month or year: its first and last day, Jakarta midnights (a day's are the same day).
type period struct {
	from time.Time
	to   time.Time
}

func (p period) window() Window {
	return Window{From: p.from.Format(dateLayout), To: p.to.Format(dateLayout)}
}

// periods is the asked period and the one before it.
type periods struct {
	current  period
	previous period
}

var (
	errGrain = connect.NewError(connect.CodeInvalidArgument,
		errors.New("a financial report is read by day (DAILY), by month (MONTHLY) or by year (YEARLY)"))
	errBadFrom = connect.NewError(connect.CodeInvalidArgument,
		errors.New("from must be a real day, as YYYY-MM-DD"))
	errNotFirstOfMonth = connect.NewError(connect.CodeInvalidArgument,
		errors.New("a month starts on its 1st — from must be the 1st"))
	errNotFirstOfYear = connect.NewError(connect.CodeInvalidArgument,
		errors.New("a year starts on 1 January — from must be YYYY-01-01"))
	errAfterToday = connect.NewError(connect.CodeInvalidArgument,
		errors.New("the day is after today — nothing is recorded there yet"))
	errAfterThisMonth = connect.NewError(connect.CodeInvalidArgument,
		errors.New("the month starts after this month — nothing is recorded there yet"))
	errAfterThisYear = connect.NewError(connect.CodeInvalidArgument,
		errors.New("the year starts after this year — nothing is recorded there yet"))
)

// periodsOf reads the asked period off the request: the grain (san_period's reading of the wire, narrowed to DAILY,
// MONTHLY and YEARLY — unset is refused, the page always sends it), `from` its FIRST day — the day itself (DAILY), the
// 1st (MONTHLY), 1 January (YEARLY) — never after this Jakarta day, month or year. The one before is the day before or
// the month before — each across a month or year boundary — or the year before.
//
// The proto's CEL says the first-day rule too, but a handler called in-process gets no validation interceptor, and a
// pattern is not validity ("2026-02-31" matches), so the handler holds every rule it computes from.
func periodsOf(group analytic_basev1.GroupType, from string, now time.Time) (periods, error) {
	// san_period reads unset as a day; the report does not — a request without its grain is refused, never read as
	// Harian.
	if group == analytic_basev1.GroupType_GROUP_TYPE_UNSPECIFIED {
		return periods{}, errGrain
	}

	grain, err := san_period.Of(group)
	if err != nil {
		// A week, a product, a summary.
		return periods{}, errGrain
	}

	first, err := time.ParseInLocation(dateLayout, from, jakarta)
	if err != nil {
		return periods{}, errBadFrom
	}

	today := now.In(jakarta)

	if grain == san_period.Day {
		// Today is answered as it stands so far; tomorrow holds nothing yet.
		thisDay := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, jakarta)
		if first.After(thisDay) {
			return periods{}, errAfterToday
		}

		return periods{current: dayFrom(first), previous: dayFrom(first.AddDate(0, 0, -1))}, nil
	}

	if grain == san_period.Year {
		if first.Month() != time.January || first.Day() != 1 {
			return periods{}, errNotFirstOfYear
		}

		if first.Year() > today.Year() {
			return periods{}, errAfterThisYear
		}

		return periods{current: yearFrom(first), previous: yearFrom(first.AddDate(-1, 0, 0))}, nil
	}

	if first.Day() != 1 {
		return periods{}, errNotFirstOfMonth
	}

	thisMonth := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, jakarta)
	if first.After(thisMonth) {
		return periods{}, errAfterThisMonth
	}

	// From the 1st, a month back is always the month before (no day-of-month overflow), January's being December.
	return periods{current: monthFrom(first), previous: monthFrom(first.AddDate(0, -1, 0))}, nil
}

// dayFrom is one Jakarta day — it starts and ends on itself.
func dayFrom(day time.Time) period {
	return period{from: day, to: day}
}

func monthFrom(first time.Time) period {
	return period{from: first, to: first.AddDate(0, 1, -1)}
}

func yearFrom(first time.Time) period {
	return period{from: first, to: first.AddDate(1, 0, -1)}
}

// inBooks: nothing is dated before BooksStart, so a window ending before it holds nothing — and a long window that
// starts there would run backwards — so it is not read.
func inBooks(w Window) bool {
	return w.To >= BooksStart
}

// dayBefore is the Jakarta day before a period's first day — the end of the window before it.
func dayBefore(p period) string {
	return p.from.AddDate(0, 0, -1).Format(dateLayout)
}
