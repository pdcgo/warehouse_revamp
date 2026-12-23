package san_metric

import (
	"errors"
	"fmt"
	"time"
)

// MaxRangeDays is how long a metric's date range may be, BOTH days counted — 366, so a leap year fits
// (a-metric-reads-at-most-a-year). A ranking reads every daily row in its window, so a range without a ceiling is one
// that gets slower every day the business runs; *which supplier was best over two years* is two one-year rankings.
const MaxRangeDays = 366

// ErrRangeTooLong is a date range past MaxRangeDays. Each service answers it as InvalidArgument, beside its own
// "range backwards" check.
var ErrRangeTooLong = errors.New("a metric reads at most a year")

// CheckRange refuses a range of more than MaxRangeDays, counting both ends — 2024-01-01 to 2024-12-31 is 366 and fits.
// The days are calendar days of the two dates as given, so no timezone enters the count.
func CheckRange(start, end time.Time) error {
	days := rangeDays(start, end)
	if days > MaxRangeDays {
		return fmt.Errorf("%w: %s to %s is %d days, and a metric reads at most %d — pick a year at most",
			ErrRangeTooLong, calendarDay(start).Format(time.DateOnly), calendarDay(end).Format(time.DateOnly), days,
			MaxRangeDays)
	}

	return nil
}

// rangeDays is how many calendar days start to end covers, both counted.
func rangeDays(start, end time.Time) int {
	return int(calendarDay(end).Sub(calendarDay(start)).Hours()/24) + 1
}

// calendarDay is the date of t as given, at midnight UTC — so no timezone enters a count.
func calendarDay(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}
