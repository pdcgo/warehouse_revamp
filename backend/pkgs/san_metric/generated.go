package san_metric

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
)

// THE RUNTIME OF THE GENERATED METRIC CODE — backend/gen/<path>/<name>v1metric/, written by san_analytic's
// `metric_generate` (docs/technical/packages/san_analytic/context_decision.md). The generated code holds each metric's
// own switches — its filters, its groups, its fields, its answer cases; the steps every metric shares live here, once:
// reading a date range, a page of keys, the ORDER BY of a search, and the scan that refuses a missing column.
//
// The service behind a metric writes only its query: a `key` column (none for the summary) and one column per selected
// field, named after the field's proto name (the-answer-side-is-generated-too). A request the service's tables cannot
// answer (settlement's shop with a person) is refused by the query itself — Refuse — never by a hand-written check.

// DateLayout is a metric's day: a Jakarta date, `YYYY-MM-DD` (a-day-is-a-jakarta-date-string).
const DateLayout = time.DateOnly

// ErrRangeBackwards is a date range whose first day is after its last.
var ErrRangeBackwards = errors.New("date_min must not be after date_max")

// Invalidf is a request a metric cannot answer — InvalidArgument.
func Invalidf(format string, args ...any) error {
	return connect.NewError(connect.CodeInvalidArgument, fmt.Errorf(format, args...))
}

// NotSortable is a sort naming a field the metric does not offer to sort by — InvalidArgument, as SortField's.
func NotSortable(metric string, field string) error {
	return connect.NewError(connect.CodeInvalidArgument,
		fmt.Errorf("%w: %s has no field %q that carries can_sort", ErrNotSortable, metric, field))
}

// readError is a read that failed — Internal; but a refusal the metric's query carries (Refuse) comes back as it is.
func readError(err error) error {
	var refused *connect.Error

	if errors.As(err, &refused) {
		return refused
	}

	return connect.NewError(connect.CodeInternal, err)
}

// Refuse is the query a metric returns for a request its tables cannot answer — a combination of filters and group no
// table holds (settlement's shop with a person, one-settlement-metric-reads-both-tables). No SQL runs: the generated
// search or fill returns err as it is, so `Refuse(db, Invalidf(…))` answers InvalidArgument, never Internal.
func Refuse(db *gorm.DB, err error) *gorm.DB {
	tx := db.Session(&gorm.Session{NewDB: true})

	_ = tx.AddError(err)

	return tx
}

// Key is what a row of a grouped read is keyed by.
type Key int

const (
	// KeyNone is the summary — the headline, one row, no key column.
	KeyNone Key = iota
	// KeyID is an id group: the `key` column is an id — of a shop, a team, a user … or an enum's number.
	KeyID
	// KeyDay is a time group: the `key` column is the period's first day.
	KeyDay
)

// KeyOf is the key a group's rows carry.
func KeyOf(group analytic_basev1.GroupType) Key {
	switch group {
	case analytic_basev1.GroupType_GROUP_TYPE_SUMMARY:
		return KeyNone
	case analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		analytic_basev1.GroupType_GROUP_TYPE_WEEKLY,
		analytic_basev1.GroupType_GROUP_TYPE_MONTHLY,
		analytic_basev1.GroupType_GROUP_TYPE_YEARLY:
		return KeyDay
	default:
		return KeyID
	}
}

// FilterTypeOf is the FilterType of the case a filter item carries — each case's number IS its type's
// (a-filter-names-one-id-and-shares-its-types-number). UNSPECIFIED when it carries none.
func FilterTypeOf(item *analytic_basev1.FilterItem) analytic_basev1.FilterType {
	reflected := item.ProtoReflect()

	set := reflected.WhichOneof(reflected.Descriptor().Oneofs().ByName("f"))
	if set == nil {
		return analytic_basev1.FilterType_FILTER_TYPE_UNSPECIFIED
	}

	return analytic_basev1.FilterType(set.Number())
}

// DateRange reads a date range filter: two days, the first never after the last, a year at most, both days counted
// (a-metric-reads-at-most-a-year).
func DateRange(filter *analytic_basev1.DateRangeFilter) (time.Time, time.Time, error) {
	start, err := time.Parse(DateLayout, filter.GetDateMin())
	if err != nil {
		return time.Time{}, time.Time{}, Invalidf("date_min is not a day: %q", filter.GetDateMin())
	}

	end, err := time.Parse(DateLayout, filter.GetDateMax())
	if err != nil {
		return time.Time{}, time.Time{}, Invalidf("date_max is not a day: %q", filter.GetDateMax())
	}

	if start.After(end) {
		return time.Time{}, time.Time{}, connect.NewError(connect.CodeInvalidArgument, ErrRangeBackwards)
	}

	err = CheckRange(start, end)
	if err != nil {
		return time.Time{}, time.Time{}, connect.NewError(connect.CodeInvalidArgument, err)
	}

	return start, end, nil
}

// PeriodStart is the first day of the period `day` falls in under a time group — what that period's key must be. A week
// runs Monday to Sunday (a-week-is-monday-to-sunday-jakarta).
func PeriodStart(group analytic_basev1.GroupType, day time.Time) time.Time {
	switch group {
	case analytic_basev1.GroupType_GROUP_TYPE_WEEKLY:
		back := (int(day.Weekday()) + 6) % 7 // Monday is 0 days back, Sunday 6

		return day.AddDate(0, 0, -back)
	case analytic_basev1.GroupType_GROUP_TYPE_MONTHLY:
		return time.Date(day.Year(), day.Month(), 1, 0, 0, 0, 0, time.UTC)
	case analytic_basev1.GroupType_GROUP_TYPE_YEARLY:
		return time.Date(day.Year(), time.January, 1, 0, 0, 0, 0, time.UTC)
	default:
		return day
	}
}

// Keys are the rows a MetricData request asks for: ids under an id group, days under a time group, none for the
// summary.
type Keys struct {
	IDs  []uint64
	Days []string
}

// ReadKeys checks a MetricData request's keys against its group. A summary takes none; a time group's every day must be
// the FIRST day of its period — any other names no row and would come back a quiet zero.
func ReadKeys(group analytic_basev1.GroupType, keys *analytic_basev1.MetricKeys) (Keys, error) {
	switch KeyOf(group) {
	case KeyNone:
		if keys.GetK() != nil {
			return Keys{}, Invalidf("a summary takes no keys")
		}

		return Keys{}, nil
	case KeyDay:
		if keys.GetDays() == nil {
			return Keys{}, Invalidf("%s is keyed by days", group)
		}

		days := keys.GetDays().GetDays()

		for _, raw := range days {
			day, err := time.Parse(DateLayout, raw)
			if err != nil {
				return Keys{}, Invalidf("%q is not a day", raw)
			}

			if !PeriodStart(group, day).Equal(day) {
				return Keys{}, Invalidf("%s is not the first day of its %s period", raw, group)
			}
		}

		return Keys{Days: days}, nil
	default:
		if keys.GetIds() == nil {
			return Keys{}, Invalidf("%s is keyed by ids", group)
		}

		return Keys{IDs: keys.GetIds().GetIds()}, nil
	}
}

// Asker is a metric query that is told the keys a MetricData fill asks for, before its ZeroFilled and Query — for a
// read whose COST hangs on them beyond the generated `key IN`: a position read backwards from today needs the changes
// after the EARLIEST asked period, never the window's first (inventory's Ready stock — the gap #468 found: `key IN`
// narrows the periods, but cannot move that bound, and a year by day read a year of changes for a page of 20 days).
// Optional: a query that is no Asker reads as before. A search is never told keys — it ranks every key of the scope.
type Asker interface {
	Asked(keys Keys)
}

// Ask tells a metric query that is an Asker the keys a fill asks for. The generated MetricData calls it first in
// every read.
func Ask(query any, keys Keys) {
	asker, ok := query.(Asker)
	if ok {
		asker.Asked(keys)
	}
}

// Sort is how a search orders a metric's rows (the-sort-is-generated-whole): by the sorted field's column, then the
// key. A rate with a minimum (`rank_min_sample`) ranks only the rows whose sample — `rank_sample_field`'s column —
// reaches it; the rest follow, in key order (a-rate-ranks-only-above-its-minimum-sample).
type Sort struct {
	Column    string
	Sample    string
	MinSample int64
}

// Order is the ORDER BY over the grouped rows `g`: the column in the asked direction (unset = DESC), NULLS LAST, then
// the key DESC, which breaks every tie (the-key-breaks-every-tie). The columns are proto field names — `[a-z0-9_]`,
// checked by buf lint — and quoted besides.
func (s Sort) Order(sortType analytic_basev1.SortType) string {
	direction := "DESC"
	if sortType == analytic_basev1.SortType_SORT_TYPE_ASC {
		direction = "ASC"
	}

	if s.MinSample > 0 {
		return fmt.Sprintf(`(g.%[1]q >= %[2]d) DESC, CASE WHEN g.%[1]q >= %[2]d THEN g.%[3]q END %[4]s NULLS LAST, g.key DESC`,
			s.Sample, s.MinSample, s.Column, direction)
	}

	return fmt.Sprintf(`g.%q %s NULLS LAST, g.key DESC`, s.Column, direction)
}

// Search ranks a metric's keys: its query as the subquery `g`, ordered, a page plus one — the extra row says whether
// another page follows, never how many (a-page-says-whether-another-follows).
func Search(
	query *gorm.DB,
	key Key,
	order string,
	page *analytic_basev1.PaginationFilter,
) (*analytic_basev1.MetricKeys, bool, error) {
	limit := int(page.GetLimit())

	rows, err := query.
		Session(&gorm.Session{NewDB: true}).
		Table("(?) AS g", query).
		Select("g.key").
		Order(order).
		Offset(int(page.GetOffset())).
		Limit(limit + 1).
		Rows()
	if err != nil {
		return nil, false, readError(err)
	}

	defer rows.Close()

	var (
		ids  []uint64
		days []string
	)

	for rows.Next() {
		if key == KeyDay {
			var day dayKey

			err = rows.Scan(&day)
			if err != nil {
				return nil, false, readError(err)
			}

			days = append(days, string(day))

			continue
		}

		var id uint64

		err = rows.Scan(&id)
		if err != nil {
			return nil, false, readError(err)
		}

		ids = append(ids, id)
	}

	err = rows.Err()
	if err != nil {
		return nil, false, readError(err)
	}

	hasNext := false
	keys := &analytic_basev1.MetricKeys{}

	if key == KeyDay {
		if len(days) > limit {
			days, hasNext = days[:limit], true
		}

		if days == nil {
			days = []string{}
		}

		keys.K = &analytic_basev1.MetricKeys_Days{Days: &analytic_basev1.DayList{Days: days}}
	} else {
		if len(ids) > limit {
			ids, hasNext = ids[:limit], true
		}

		if ids == nil {
			ids = []uint64{}
		}

		keys.K = &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: ids}}
	}

	return keys, hasNext, nil
}

// dayKey reads a time group's key — a date, or a `YYYY-MM-DD` text — as its `YYYY-MM-DD`.
type dayKey string

func (d *dayKey) Scan(src any) error {
	switch value := src.(type) {
	case time.Time:
		*d = dayKey(value.Format(DateLayout))
	case string:
		*d = dayKey(value)
	case []byte:
		*d = dayKey(value)
	default:
		return fmt.Errorf("san_metric: a day key read as %T", src)
	}

	return nil
}

// Row is one row of a metric's read: its key — an id or a day, per the group — and its figures.
type Row[T any] struct {
	ID      uint64
	Day     string
	Figures T
}

// ScanRows reads every row of a metric's query. `columns` are the SELECTED fields' columns: a result missing one — or,
// under a group, the `key` — is an error, never a quiet 0 (the-answer-side-is-generated-too). `column` says where a
// column scans into; a column the result carries beyond the selected ones is read and dropped.
func ScanRows[T any](query *gorm.DB, key Key, columns []string, column func(*T, string) any) ([]Row[T], error) {
	rows, err := query.Rows()
	if err != nil {
		return nil, readError(err)
	}

	defer rows.Close()

	got, err := rows.Columns()
	if err != nil {
		return nil, readError(err)
	}

	want := columns
	if key != KeyNone {
		want = append([]string{"key"}, columns...)
	}

	for _, name := range want {
		if !slices.Contains(got, name) {
			return nil, readError(fmt.Errorf("san_metric: the metric's query returns no %q column (it returns %v)", name, got))
		}
	}

	var found []Row[T]

	for rows.Next() {
		var row Row[T]

		var day dayKey

		targets := make([]any, len(got))

		for i, name := range got {
			switch {
			case name == "key" && key == KeyID:
				targets[i] = &row.ID
			case name == "key" && key == KeyDay:
				targets[i] = &day
			case slices.Contains(columns, name):
				targets[i] = column(&row.Figures, name)
			}

			if targets[i] == nil {
				targets[i] = new(any)
			}
		}

		err = rows.Scan(targets...)
		if err != nil {
			return nil, readError(err)
		}

		row.Day = string(day)
		found = append(found, row)
	}

	err = rows.Err()
	if err != nil {
		return nil, readError(err)
	}

	return found, nil
}

// keysIn narrows a metric's grouped query to the asked keys.
func keysIn(query *gorm.DB, keys any) *gorm.DB {
	return query.
		Session(&gorm.Session{NewDB: true}).
		Table("(?) AS g", query).
		Select("g.*").
		Where("g.key IN ?", keys)
}

// zeroOf is the row of an asked key the query has no row for: `zero`'s, or a zero T when the metric gives none.
func zeroOf[T any](zero func() *T) *T {
	if zero == nil {
		return new(T)
	}

	return zero()
}

// FillIDs reads the asked ids: every one comes back, an id the query has no row for as `zero` — never missing
// (the-fill-step-scopes-its-numbers-by-the-filters). Whether id 0 is a row is the query's business.
//
// `zero` is the row of a key with nothing — a fresh one per key; nil is a zero T, every optional field unset. A metric
// whose optional fields its reader is shown at 0 (selling's money to a seller) says which through its query's
// ZeroFilled, and the generated code builds `zero` from it (the-answer-side-is-generated-too, the gap #467 found).
func FillIDs[T any](
	query *gorm.DB,
	ids []uint64,
	columns []string,
	column func(*T, string) any,
	zero func() *T,
) (map[uint64]*T, error) {
	items := make(map[uint64]*T, len(ids))
	for _, id := range ids {
		items[id] = zeroOf(zero)
	}

	if len(ids) == 0 {
		return items, nil
	}

	rows, err := ScanRows(keysIn(query, ids), KeyID, columns, column)
	if err != nil {
		return nil, err
	}

	seen := make(map[uint64]bool, len(rows))

	for i := range rows {
		if seen[rows[i].ID] {
			return nil, readError(fmt.Errorf("san_metric: the metric's query returns key %d twice", rows[i].ID))
		}

		seen[rows[i].ID] = true
		items[rows[i].ID] = &rows[i].Figures
	}

	return items, nil
}

// FillDays reads the asked days, as FillIDs reads ids.
func FillDays[T any](
	query *gorm.DB,
	days []string,
	columns []string,
	column func(*T, string) any,
	zero func() *T,
) (map[string]*T, error) {
	items := make(map[string]*T, len(days))
	for _, day := range days {
		items[day] = zeroOf(zero)
	}

	if len(days) == 0 {
		return items, nil
	}

	rows, err := ScanRows(keysIn(query, days), KeyDay, columns, column)
	if err != nil {
		return nil, err
	}

	seen := make(map[string]bool, len(rows))

	for i := range rows {
		if seen[rows[i].Day] {
			return nil, readError(fmt.Errorf("san_metric: the metric's query returns day %s twice", rows[i].Day))
		}

		seen[rows[i].Day] = true
		items[rows[i].Day] = &rows[i].Figures
	}

	return items, nil
}

// FillSummary reads the headline: one row; none reads as `zero` (nil: a zero T).
func FillSummary[T any](query *gorm.DB, columns []string, column func(*T, string) any, zero func() *T) (*T, error) {
	rows, err := ScanRows(query, KeyNone, columns, column)
	if err != nil {
		return nil, err
	}

	switch len(rows) {
	case 0:
		return zeroOf(zero), nil
	case 1:
		return &rows[0].Figures, nil
	default:
		return nil, readError(fmt.Errorf("san_metric: a summary read returns %d rows, not one", len(rows)))
	}
}

// Oldest is the oldest of the asked metrics' as-of — the answer's `as_of_unix`: the figures are at least that fresh.
func Oldest(ctx context.Context, asOfs []func(context.Context) (time.Time, error)) (time.Time, error) {
	var oldest time.Time

	for i, asOf := range asOfs {
		at, err := asOf(ctx)
		if err != nil {
			return time.Time{}, err
		}

		if i == 0 || at.Before(oldest) {
			oldest = at
		}
	}

	return oldest, nil
}

// RawSql is the SQL a metric's query runs, its values inlined — for logs and tests, never to run.
func RawSql(query *gorm.DB) string {
	return query.ToSQL(func(tx *gorm.DB) *gorm.DB {
		return tx.Find(&[]map[string]any{})
	})
}
