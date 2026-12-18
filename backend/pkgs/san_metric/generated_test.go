package san_metric

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// The runtime of the generated metric code (generated.go). The DB cases read VALUES lists — no table — so each is the
// shape a service's query returns: a `key` and one column per field.

func TestSortOrder(t *testing.T) {
	cases := []struct {
		name string
		sort Sort
		dir  analytic_basev1.SortType
		want string
	}{
		{"unset is DESC", Sort{Column: "payroll"}, analytic_basev1.SortType_SORT_TYPE_UNSPECIFIED,
			`g."payroll" DESC NULLS LAST, g.key DESC`},
		{"ASC", Sort{Column: "payroll"}, analytic_basev1.SortType_SORT_TYPE_ASC,
			`g."payroll" ASC NULLS LAST, g.key DESC`},
		{"a rate ranks its sample first", Sort{Column: "take_rate", Sample: "sales", MinSample: 1000000},
			analytic_basev1.SortType_SORT_TYPE_DESC,
			`(g."sales" >= 1000000) DESC, CASE WHEN g."sales" >= 1000000 THEN g."take_rate" END DESC NULLS LAST, g.key DESC`},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := tc.sort.Order(tc.dir)
			if got != tc.want {
				t.Fatalf("want %s, got %s", tc.want, got)
			}
		})
	}
}

func TestPeriodStart(t *testing.T) {
	day := time.Date(2026, 10, 15, 0, 0, 0, 0, time.UTC) // a Thursday

	cases := map[analytic_basev1.GroupType]string{
		analytic_basev1.GroupType_GROUP_TYPE_DAILY:   "2026-10-15",
		analytic_basev1.GroupType_GROUP_TYPE_WEEKLY:  "2026-10-12",
		analytic_basev1.GroupType_GROUP_TYPE_MONTHLY: "2026-10-01",
		analytic_basev1.GroupType_GROUP_TYPE_YEARLY:  "2026-01-01",
	}

	for group, want := range cases {
		got := PeriodStart(group, day).Format(DateLayout)
		if got != want {
			t.Fatalf("%s: want %s, got %s", group, want, got)
		}
	}
}

func dayKeys(days ...string) *analytic_basev1.MetricKeys {
	return &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Days{Days: &analytic_basev1.DayList{Days: days}}}
}

func idKeys(ids ...uint64) *analytic_basev1.MetricKeys {
	return &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: ids}}}
}

func TestReadKeys(t *testing.T) {
	cases := []struct {
		name    string
		group   analytic_basev1.GroupType
		keys    *analytic_basev1.MetricKeys
		wantErr string
	}{
		{"a summary with no keys", analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil, ""},
		{"a summary takes none", analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, idKeys(1), "a summary takes no keys"},
		{"weeks by their Mondays", analytic_basev1.GroupType_GROUP_TYPE_WEEKLY, dayKeys("2026-10-12"), ""},
		{"a week by its Thursday", analytic_basev1.GroupType_GROUP_TYPE_WEEKLY, dayKeys("2026-10-15"),
			"is not the first day of its GROUP_TYPE_WEEKLY period"},
		{"a day that is no day", analytic_basev1.GroupType_GROUP_TYPE_DAILY, dayKeys("2026-13-01"), "is not a day"},
		{"a time group keyed by ids", analytic_basev1.GroupType_GROUP_TYPE_DAILY, idKeys(1), "is keyed by days"},
		{"an id group keyed by days", analytic_basev1.GroupType_GROUP_TYPE_SHOP, dayKeys("2026-10-12"), "is keyed by ids"},
		{"shops", analytic_basev1.GroupType_GROUP_TYPE_SHOP, idKeys(0, 7), ""},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := ReadKeys(tc.group, tc.keys)

			if tc.wantErr == "" {
				if err != nil {
					t.Fatalf("want no error, got %v", err)
				}

				return
			}

			if connect.CodeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("want InvalidArgument containing %q, got %v", tc.wantErr, err)
			}
		})
	}
}

func TestDateRange(t *testing.T) {
	_, _, err := DateRange(&analytic_basev1.DateRangeFilter{DateMin: "2026-10-02", DateMax: "2026-10-01"})
	if !errors.Is(err, ErrRangeBackwards) || connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("a backwards range: want ErrRangeBackwards as InvalidArgument, got %v", err)
	}

	_, _, err = DateRange(&analytic_basev1.DateRangeFilter{DateMin: "2025-01-01", DateMax: "2026-01-02"})
	if !errors.Is(err, ErrRangeTooLong) {
		t.Fatalf("367 days: want ErrRangeTooLong, got %v", err)
	}

	start, end, err := DateRange(&analytic_basev1.DateRangeFilter{DateMin: "2024-01-01", DateMax: "2024-12-31"})
	if err != nil || start.Format(DateLayout) != "2024-01-01" || end.Format(DateLayout) != "2024-12-31" {
		t.Fatalf("a leap year: want it read, got %v %v %v", start, end, err)
	}
}

func TestFilterTypeOf(t *testing.T) {
	item := &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_ShopFilter{ShopFilter: &analytic_basev1.ShopFilter{ShopId: 4}}}

	if got := FilterTypeOf(item); got != analytic_basev1.FilterType_FILTER_TYPE_SHOP {
		t.Fatalf("want FILTER_TYPE_SHOP, got %s", got)
	}

	if got := FilterTypeOf(&analytic_basev1.FilterItem{}); got != analytic_basev1.FilterType_FILTER_TYPE_UNSPECIFIED {
		t.Fatalf("an empty item: want UNSPECIFIED, got %s", got)
	}
}

// figures is a two-field metric's row, as a generated Row struct is.
type figures struct {
	Amount float64
	Rate   *float64
}

func (f *figures) column(name string) any {
	switch name {
	case "amount":
		return &f.Amount
	case "rate":
		return &f.Rate
	default:
		return nil
	}
}

var figureColumns = []string{"amount", "rate"}

func values(db *gorm.DB, rows string) *gorm.DB {
	return db.Table("(VALUES " + rows + ") AS v(key, amount, rate, sample)").Select("v.key, v.amount, v.rate, v.sample")
}

const fourShops = `(5::bigint, 10.5::float8, 0.2::float8, 60::bigint), (7, 30, NULL, 10), (0, 2, 0.9, 80), (9, 30, 0.5, 40)`

func TestFillIDs(t *testing.T) {
	db := san_testdb.DB(t)

	items, err := FillIDs(values(db, fourShops), []uint64{7, 0, 404}, figureColumns, (*figures).column)
	if err != nil {
		t.Fatal(err)
	}

	if len(items) != 3 || items[7].Amount != 30 || items[7].Rate != nil || items[0].Amount != 2 || *items[0].Rate != 0.9 {
		t.Fatalf("want 7 and 0 read (7's rate unset), got %+v %+v", items[7], items[0])
	}

	if items[404].Amount != 0 || items[404].Rate != nil {
		t.Fatalf("an asked key with no row: want it zero, got %+v", items[404])
	}
}

func TestFillDays(t *testing.T) {
	db := san_testdb.DB(t)

	query := db.Table("(VALUES (DATE '2026-10-12', 4::float8, 0.1::float8)) AS v(key, amount, rate)")

	items, err := FillDays(query, []string{"2026-10-12", "2026-10-19"}, figureColumns, (*figures).column)
	if err != nil {
		t.Fatal(err)
	}

	if items["2026-10-12"].Amount != 4 || items["2026-10-19"].Amount != 0 {
		t.Fatalf("want the found day read and the other zero, got %+v %+v", items["2026-10-12"], items["2026-10-19"])
	}
}

func TestScanRefusesAMissingColumn(t *testing.T) {
	db := san_testdb.DB(t)

	// The query names its figure `amt`, not after the field: a quiet 0 before san_analytic, an error now.
	query := db.Table("(VALUES (5::bigint, 10.5::float8)) AS v(key, amt)")

	_, err := FillIDs(query, []uint64{5}, []string{"amount"}, (*figures).column)
	if err == nil || !strings.Contains(err.Error(), `no "amount" column`) {
		t.Fatalf("want a missing-column error, got %v", err)
	}

	// A keyed read without its key is refused the same way.
	_, err = ScanRows(db.Table("(VALUES (10.5::float8)) AS v(amount)"), KeyID, []string{"amount"}, (*figures).column)
	if err == nil || !strings.Contains(err.Error(), `no "key" column`) {
		t.Fatalf("want a missing-key error, got %v", err)
	}
}

func TestFillRefusesAKeyTwice(t *testing.T) {
	db := san_testdb.DB(t)

	query := db.Table("(VALUES (5::bigint, 1::float8, 0::float8), (5, 2, 0)) AS v(key, amount, rate)")

	_, err := FillIDs(query, []uint64{5}, figureColumns, (*figures).column)
	if err == nil || !strings.Contains(err.Error(), "twice") {
		t.Fatalf("want a key-twice error, got %v", err)
	}
}

func TestFillSummary(t *testing.T) {
	db := san_testdb.DB(t)

	row, err := FillSummary(db.Table("(VALUES (12::float8, NULL::float8)) AS v(amount, rate)"), figureColumns, (*figures).column)
	if err != nil || row.Amount != 12 || row.Rate != nil {
		t.Fatalf("want one row read, got %+v %v", row, err)
	}

	row, err = FillSummary(db.Table("(VALUES (12::float8, NULL::float8)) AS v(amount, rate)").Where("false"), figureColumns,
		(*figures).column)
	if err != nil || row.Amount != 0 {
		t.Fatalf("no row: want zero, got %+v %v", row, err)
	}
}

func searchIDs(t *testing.T, db *gorm.DB, sort Sort, dir analytic_basev1.SortType, limit int32) ([]uint64, bool) {
	t.Helper()

	keys, hasNext, err := Search(values(db, fourShops), KeyID, sort.Order(dir), &analytic_basev1.PaginationFilter{Limit: limit})
	if err != nil {
		t.Fatal(err)
	}

	return keys.GetIds().GetIds(), hasNext
}

func TestSearch(t *testing.T) {
	db := san_testdb.DB(t)

	// Amount DESC, the key breaking the 30–30 tie DESC; a page of 2 says another follows.
	ids, hasNext := searchIDs(t, db, Sort{Column: "amount"}, analytic_basev1.SortType_SORT_TYPE_UNSPECIFIED, 2)
	if len(ids) != 2 || ids[0] != 9 || ids[1] != 7 || !hasNext {
		t.Fatalf("want [9 7] and more, got %v %v", ids, hasNext)
	}

	// The rate ranks only keys whose sample reaches 50 (5: 0.2, 0: 0.9), highest first; 9 and 7 follow in key order
	// DESC — 7's NULL rate is no reason to rank it.
	ids, hasNext = searchIDs(t, db, Sort{Column: "rate", Sample: "sample", MinSample: 50}, analytic_basev1.SortType_SORT_TYPE_DESC, 10)
	if len(ids) != 4 || ids[0] != 0 || ids[1] != 5 || ids[2] != 9 || ids[3] != 7 || hasNext {
		t.Fatalf("want [0 5 9 7], got %v %v", ids, hasNext)
	}

	// Days come back as `YYYY-MM-DD`.
	keys, _, err := Search(db.Table("(VALUES (DATE '2026-10-12', 4::float8)) AS g0(key, amount)"), KeyDay,
		Sort{Column: "amount"}.Order(analytic_basev1.SortType_SORT_TYPE_DESC), &analytic_basev1.PaginationFilter{Limit: 5})
	if err != nil || len(keys.GetDays().GetDays()) != 1 || keys.GetDays().GetDays()[0] != "2026-10-12" {
		t.Fatalf("want the day as YYYY-MM-DD, got %v %v", keys, err)
	}
}

func TestOldest(t *testing.T) {
	early := time.Unix(1000, 0)
	late := time.Unix(2000, 0)

	at := func(t time.Time) func(context.Context) (time.Time, error) {
		return func(context.Context) (time.Time, error) { return t, nil }
	}

	got, err := Oldest(context.Background(), []func(context.Context) (time.Time, error){at(late), at(early)})
	if err != nil || !got.Equal(early) {
		t.Fatalf("want the oldest, got %v %v", got, err)
	}
}

func TestRawSql(t *testing.T) {
	db := san_testdb.DB(t)

	sql := RawSql(db.Table("expense_metric_daily_reports AS r").Select("r.day AS key").Where("r.team_id = ?", 42))
	if !strings.Contains(sql, "FROM expense_metric_daily_reports AS r") || !strings.Contains(sql, "r.team_id = 42") {
		t.Fatalf("want the query with its value inlined, got %s", sql)
	}
}
