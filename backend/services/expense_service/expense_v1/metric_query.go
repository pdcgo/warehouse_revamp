package expense_v1

import (
	"context"
	"strings"
	"time"

	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1/expensev1metric"
)

// THE EXPENSE SERVICE'S SIDE OF THE GENERATED METRIC READS (expensev1metric): one query per metric and request — its
// reader rule, its filters, its group, its key-0 rule and its sums. Everything else — the request checks, the sort, the
// page, the zero-fill and the answer — is generated (the-answer-side-is-generated-too, the-sort-is-generated-whole).

// expenseMetricQueries makes the queries, the reader rule inside each (the-build-defaults-are-confirmed, item 4).
type expenseMetricQueries struct {
	db *gorm.DB
}

var _ expensev1metric.ExpenseAnalyticServiceQueries = expenseMetricQueries{}

// NewAdsExpenseMetricQuery reads `metrics/ads`: the ADS kind's rows only, so its keys are the ads' own.
func (q expenseMetricQueries) NewAdsExpenseMetricQuery(
	ctx context.Context,
	teamID uint64,
) (expensev1metric.AdsExpenseMetricQueryIface, error) {
	return &adsQuery{expenseQuery: newExpenseQuery(q.db.WithContext(ctx), teamID, true)}, nil
}

// NewExpensesMetricQuery reads `metrics/expenses`: every typed kind's rows.
func (q expenseMetricQueries) NewExpensesMetricQuery(
	ctx context.Context,
	teamID uint64,
) (expensev1metric.ExpensesMetricQueryIface, error) {
	return &expensesQuery{expenseQuery: newExpenseQuery(q.db.WithContext(ctx), teamID, false)}, nil
}

// expenseQuery is what the two metrics share: the reader, the filters and the group.
type expenseQuery struct {
	db      *gorm.DB
	reader  metricReader
	adsOnly bool
	filters metricFilters
	// group is the table's group; rowsGroup the headline's `rows_group` (SUMMARY only).
	group     analytic_basev1.GroupType
	rowsGroup analytic_basev1.GroupType
}

func newExpenseQuery(db *gorm.DB, teamID uint64, adsOnly bool) *expenseQuery {
	return &expenseQuery{db: db, reader: metricReaderOf(teamID), adsOnly: adsOnly}
}

func (q *expenseQuery) FilterDateRange(start time.Time, end time.Time) {
	q.filters.start, q.filters.end = start, end
}

func (q *expenseQuery) FilterTeam(filter *analytic_basev1.TeamFilter) {
	q.filters.sellerID = filter.GetTeamId()
}

func (q *expenseQuery) FilterUser(filter *analytic_basev1.UserFilter) {
	q.filters.userID = filter.GetUserId()
}

func (q *expenseQuery) GroupBySummary() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
}

func (q *expenseQuery) GroupByTeam() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_TEAM
}

func (q *expenseQuery) GroupByWarehouse() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE
}

func (q *expenseQuery) GroupByUser() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_USER
}

func (q *expenseQuery) GroupByDaily() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_DAILY
}

func (q *expenseQuery) GroupByWeekly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_WEEKLY
}

func (q *expenseQuery) GroupByMonthly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
}

func (q *expenseQuery) GroupByYearly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_YEARLY
}

// RowsGroup — THE HEADLINE EQUALS THE ROWS (the-expense-prototype-is-accepted, the-headline-is-the-sum-of-its-rows):
// under an id group the headline counts only the entries that group has a key for — by Seller only sellers' expenses,
// by Warehouse only warehouses'; by Shop every ad, those naming no shop being key 0's row (zeroIsARow).
func (q *expenseQuery) RowsGroup(group analytic_basev1.GroupType) {
	q.rowsGroup = group
}

// AsOf is the read's own time: the report is written in the expense's own transaction, so it never lags.
func (q *expenseQuery) AsOf(_ context.Context) (time.Time, error) {
	return time.Now(), nil
}

// read is the report narrowed to the reader and the filters, grouped by the table's key, each figure named as `sums`
// names it.
//
// KEY 0: under an id group a row of key 0 — no seller, no warehouse, no known person — is no row and matches nothing,
// so an asked 0 answers all zero, never every expense; by SHOP it is the ads naming no shop, a row of its own
// (zeroIsARow). The headline applies the same rule for its `rows_group`.
func (q *expenseQuery) read(sums string) *gorm.DB {
	rows := metricRows(q.db, q.reader, q.filters, q.adsOnly)

	keyed := q.group
	if keyed == analytic_basev1.GroupType_GROUP_TYPE_SUMMARY {
		keyed = q.rowsGroup
	}

	key, ok := metricKeys[keyed]
	if ok && !key.isDay && !zeroIsARow(keyed) {
		rows = rows.Where(key.sql + " <> 0")
	}

	if q.group == analytic_basev1.GroupType_GROUP_TYPE_SUMMARY {
		return metricGrouped(rows, "", sums)
	}

	return metricGrouped(rows, metricKeys[q.group].sql, sums)
}

// adsQuery is `metrics/ads` — the only metric with a shop.
type adsQuery struct {
	*expenseQuery
}

func (q *adsQuery) FilterShop(filter *analytic_basev1.ShopFilter) {
	q.filters.shopID = filter.GetShopId()
}

func (q *adsQuery) GroupByShop() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_SHOP
}

// Select — Ads expense has one field, `amount`: there is nothing to narrow.
func (q *adsQuery) Select(_ []expensev1metric.AdsExpenseMetricField) {}

func (q *adsQuery) Query() *gorm.DB {
	return q.read(adsSpent + " AS " + string(expensev1metric.AdsExpenseMetric_Amount))
}

// expensesQuery is `metrics/expenses`: thirty-one sums, or the ones Select names — a search ranking by Payroll builds
// Payroll alone (a-metric-loads-every-field-unless-select-narrows-it).
type expensesQuery struct {
	*expenseQuery
	fields []expensev1metric.ExpensesMetricField
}

func (q *expensesQuery) Select(fields []expensev1metric.ExpensesMetricField) {
	q.fields = fields
}

func (q *expensesQuery) Query() *gorm.DB {
	fields := q.fields
	if fields == nil {
		fields = expensev1metric.ExpensesMetricFields
	}

	parts := make([]string, 0, len(fields))
	for _, field := range fields {
		parts = append(parts, expensesSums[field]+" AS "+string(field))
	}

	return q.read(strings.Join(parts, ", "))
}
