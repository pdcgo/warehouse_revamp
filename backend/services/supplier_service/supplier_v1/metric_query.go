package supplier_v1

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1/supplierv1metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
)

// THE SUPPLIER SERVICE'S SIDE OF THE GENERATED METRIC READ (supplierv1metric): one query per request — its filters, the
// key its group reads and the figures over both daily reports, the restocks and Penjualan. Everything else — the request
// checks, the sort with `broken_rate`'s minimum sample, the page, the zero-fill and the answer — is generated
// (the-answer-side-is-generated-too, the-sort-is-generated-whole).

// supplierMetricQueries makes the queries (the-build-defaults-are-confirmed, item 4).
type supplierMetricQueries struct {
	db *gorm.DB
}

var _ supplierv1metric.SupplierAnalyticServiceQueries = supplierMetricQueries{}

// NewSupplierMetricQuery reads `metrics/suppliers`. Its reader rule reads no team: any team may read any supplier's
// figures, a deleted supplier's too (every-selling-team-sees-every-teams-figures,
// a-deleted-supplier-is-kept-for-its-figures) — the TEAM filter picks whose restocks, a dimension, never the reader.
func (q supplierMetricQueries) NewSupplierMetricQuery(
	ctx context.Context,
	_ uint64,
) (supplierv1metric.SupplierMetricQueryIface, error) {
	return &supplierQuery{db: q.db.WithContext(ctx)}, nil
}

// supplierQuery is one read of `metrics/suppliers`: the scope its filters narrow, the group, the selected fields, and
// — for a fill — the keys it asks (Asked).
type supplierQuery struct {
	db     *gorm.DB
	scope  metricScope
	group  analytic_basev1.GroupType
	fields []supplierv1metric.SupplierMetricField
	asked  *san_metric.Keys
}

var (
	_ supplierv1metric.SupplierMetricQueryIface = (*supplierQuery)(nil)
	_ san_metric.Asker                          = (*supplierQuery)(nil)
)

func (q *supplierQuery) FilterDateRange(start time.Time, end time.Time) {
	q.scope.start, q.scope.end = start, end
}

func (q *supplierQuery) FilterTeam(filter *analytic_basev1.TeamFilter) {
	q.scope.restockTeamID = filter.GetTeamId()
}

func (q *supplierQuery) FilterSupplier(filter *analytic_basev1.SupplierFilter) {
	q.scope.supplierID = filter.GetSupplierId()
}

// FilterSupplierKeyword is the Supplier Report's search (the-supplier-report-keeps-its-search) — metricScope.narrow.
func (q *supplierQuery) FilterSupplierKeyword(filter *analytic_basev1.SupplierKeywordFilter) {
	q.scope.keyword = filter.GetQ()
}

func (q *supplierQuery) FilterWarehouse(filter *analytic_basev1.WarehouseFilter) {
	q.scope.warehouseID = filter.GetWarehouseId()
}

func (q *supplierQuery) GroupBySummary() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
}

func (q *supplierQuery) GroupByDaily() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_DAILY
}

func (q *supplierQuery) GroupByWeekly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_WEEKLY
}

func (q *supplierQuery) GroupByMonthly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
}

func (q *supplierQuery) GroupByYearly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_YEARLY
}

func (q *supplierQuery) GroupBySupplier() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER
}

func (q *supplierQuery) GroupByProduct() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_PRODUCT
}

// Select narrows the read to these fields: a search ranking by restocked value sums that one figure in each report,
// by broken rate the two it is computed from (a-metric-loads-every-field-unless-select-narrows-it).
func (q *supplierQuery) Select(fields []supplierv1metric.SupplierMetricField) {
	q.fields = fields
}

// Asked narrows a fill to the asked keys INSIDE each report's grouped read, as the hand-written fill read them — the
// generated `key IN` cannot reach the reports' scans itself: it stops above the join of the two reads (read()). A
// search is never told keys: it reads every key of the scope.
func (q *supplierQuery) Asked(keys san_metric.Keys) {
	q.asked = &keys
}

// AsOf is when this service last folded an event — the newest claim in `supplier_event_logs` or the newest order the
// sales fold touched (`supplier_sale_orders`); the unix epoch (0) before the first (a-money-metric-says-as-of-when).
// One time for the service: its one metric is read from both folds.
func (q *supplierQuery) AsOf(ctx context.Context) (time.Time, error) {
	var unix int64

	err := q.db.WithContext(ctx).
		Raw(`SELECT COALESCE(EXTRACT(EPOCH FROM GREATEST(
    (SELECT MAX(created_at) FROM supplier_event_logs),
    (SELECT MAX(updated_at) FROM supplier_sale_orders)
))::bigint, 0)`).
		Scan(&unix).
		Error
	if err != nil {
		return time.Time{}, internal(err)
	}

	return time.Unix(unix, 0), nil
}

// Query is the read over the selected fields — every field when Select is never called.
func (q *supplierQuery) Query() *gorm.DB {
	fields := q.fields
	if len(fields) == 0 {
		fields = supplierv1metric.SupplierMetricFields
	}

	return q.read(fields)
}

// groupKeys are what a row of each keyed group IS — the SQL its report rows roll up into, over the report alias `r`. A
// week runs Monday to Sunday (a-week-is-monday-to-sunday-jakarta) — Postgres' date_trunc('week') is ISO, Monday. The
// days are already Jakarta days (each-figure-is-read-at-the-accept), so no zone is applied here.
var groupKeys = map[analytic_basev1.GroupType]string{
	analytic_basev1.GroupType_GROUP_TYPE_DAILY:    "r.day",
	analytic_basev1.GroupType_GROUP_TYPE_WEEKLY:   "date_trunc('week', r.day)::date",
	analytic_basev1.GroupType_GROUP_TYPE_MONTHLY:  "date_trunc('month', r.day)::date",
	analytic_basev1.GroupType_GROUP_TYPE_YEARLY:   "date_trunc('year', r.day)::date",
	analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER: "r.supplier_id",
	analytic_basev1.GroupType_GROUP_TYPE_PRODUCT:  "r.product_id",
}

// figureColumnsOf are the report columns a read over `fields` sums: each selected figure in the report that holds it,
// and for the broken rate the broken units — its numerator; the rate itself and its denominator, `units`, are rate().
func figureColumnsOf(fields []supplierv1metric.SupplierMetricField) (restock []string, sales []string, rate bool) {
	add := func(list []string, column string) []string {
		if slices.Contains(list, column) {
			return list
		}

		return append(list, column)
	}

	for _, field := range fields {
		column := string(field)

		switch {
		case field == supplierv1metric.SupplierMetric_BrokenRate:
			rate = true
		case slices.Contains(restockColumns, column):
			restock = add(restock, column)
		case slices.Contains(salesColumns, column):
			sales = add(sales, column)
		}
	}

	if rate {
		restock = add(restock, "shipping_broken_count")
	}

	return restock, sales, rate
}

// read is the metric's query over `fields`: a `key` per id or period (none for the headline) and one column per field,
// named after it.
//
//   - BOTH REPORTS, EACH READ ON ITS OWN (window()): an id or period with a row in either is a key — whichever field is
//     sorted, so a search ranking by Penjualan still lists a supplier that only restocked. Under a group the two GROUPED
//     reads are joined on the key (FULL JOIN — a key of either); the headline is each report's one sum side by side.
//     ⚠ Never a UNION ALL of the two: Postgres plans one as a Parallel Append under a Gather — on this host the workers'
//     start-up alone took one supplier's products over 30 days from 3 to 40 ms (#469's TestPerf_MetricSearch; the
//     hand-written ranking's UNION ALL escaped it only while its counts were a numeric on one side and a bigint on the
//     other) — nor of their raw rows under one aggregate (audits/services/supplier_service/performances/SalesFold.md).
//   - A fill reads its asked keys only, each report narrowed to them (Asked): the generated `key IN` stops above the
//     join, whose key is either side's.
//   - `broken_rate` is broken ÷ units, from the key's own sums — never an average of smaller rates
//     (every-metric-has-a-summary); 0 when nothing arrived. Its row carries `units`, the sample its sort's minimum is
//     read against (rank_sample_field, a-rate-ranks-only-above-its-minimum-sample).
//   - KEY 0 — a supplier or product the fold never names — is no row of an id group: never ranked, and an asked 0
//     answers zero; the headline sums every row (the rule every service's metric follows: key 0 is a row only where a
//     metric's doc names it — the-headline-is-the-sum-of-its-rows).
func (q *supplierQuery) read(fields []supplierv1metric.SupplierMetricField) *gorm.DB {
	restock, sales, rate := figureColumnsOf(fields)

	if q.group == analytic_basev1.GroupType_GROUP_TYPE_SUMMARY {
		return q.headline(restock, sales, rate)
	}

	key, ok := groupKeys[q.group]
	if !ok {
		return san_metric.Refuse(q.db, san_metric.Invalidf("%s is not a group this metric reads", q.group))
	}

	restockRead := q.scope.rows(q.db).
		Select(strings.Join(append([]string{key + " AS key"}, reportSums(restock, rate)...), ", ")).
		Group(key)
	salesRead := q.scope.salesRows(q.db).
		Select(strings.Join(append([]string{key + " AS key"}, reportSums(sales, false)...), ", ")).
		Group(key)

	restockRead = q.narrowKeys(restockRead, key)
	salesRead = q.narrowKeys(salesRead, key)

	selects := []string{"COALESCE(a.key, b.key) AS key"}
	for _, column := range restock {
		selects = append(selects, "COALESCE(a."+column+", "+zeroOf(column)+") AS "+column)
	}

	for _, column := range sales {
		selects = append(selects, "COALESCE(b."+column+", "+zeroOf(column)+") AS "+column)
	}

	if rate {
		selects = append(selects,
			"COALESCE(a.units, 0) AS units",
			rateOf("a.shipping_broken_count", "a.units")+" AS broken_rate",
		)
	}

	return q.db.Raw(
		"SELECT "+strings.Join(selects, ", ")+" FROM (?) AS a FULL JOIN (?) AS b ON b.key = a.key",
		restockRead, salesRead,
	)
}

// narrowKeys narrows one report's grouped read to the keys it answers. A fill reads only its asked keys — under an id
// group every asked id but 0 (san_metric.IDsToFill), so an asked 0 answers zero, as the hand-written fill looked them up;
// a search reads every key of the scope, under an id group every key but 0. A fill drops 0 from its list rather than
// adding `<> 0` to its scan: that one extra filter tipped Postgres into a parallel plan for one team's 200 suppliers
// over a year, whose workers' start-up cost ≈ 35 ms on this host (#469's TestPerf_MetricData).
func (q *supplierQuery) narrowKeys(read *gorm.DB, key string) *gorm.DB {
	byID := san_metric.KeyOf(q.group) == san_metric.KeyID

	if q.asked == nil {
		if byID {
			return read.Where(key + " <> 0")
		}

		return read
	}

	if !byID {
		if len(q.asked.Days) == 0 {
			return read
		}

		return read.Where(key+" IN ?", q.asked.Days)
	}

	ids := san_metric.IDsToFill(q.asked.IDs)
	if len(ids) == 0 {
		// Only 0 asked: matched by nothing.
		return read.Where("false")
	}

	return read.Where(key+" IN ?", ids)
}

// headline is the summary's ONE row: each report summed over the scope on its own, the two sums side by side.
func (q *supplierQuery) headline(restock []string, sales []string, rate bool) *gorm.DB {
	var (
		cols  []string
		froms []string
		args  []any
	)

	if len(restock) > 0 {
		for _, column := range restock {
			cols = append(cols, "a."+column)
		}

		if rate {
			cols = append(cols, "a.units", rateOf("a.shipping_broken_count", "a.units")+" AS broken_rate")
		}

		froms = append(froms, "(?) AS a")
		args = append(args, q.scope.rows(q.db).Select(strings.Join(reportSums(restock, rate), ", ")))
	}

	if len(sales) > 0 {
		for _, column := range sales {
			cols = append(cols, "b."+column)
		}

		froms = append(froms, "(?) AS b")
		args = append(args, q.scope.salesRows(q.db).Select(strings.Join(reportSums(sales, false), ", ")))
	}

	if len(froms) == 0 {
		return san_metric.Refuse(q.db, errors.New("supplier metric: no column to read"))
	}

	return q.db.Raw("SELECT "+strings.Join(cols, ", ")+" FROM "+strings.Join(froms, " CROSS JOIN "), args...)
}

// reportSums are one report's sums over its rows `r`: each of its `columns` ("COALESCE(SUM(r.restock_count), 0)::bigint
// AS restock_count", …) and — the restocks', when the rate is read — `units`, every unit that came off the supplier.
func reportSums(columns []string, units bool) []string {
	sums := make([]string, 0, len(columns)+1)

	for _, column := range columns {
		sums = append(sums, countCast(column, "COALESCE(SUM(r."+column+"), 0)")+" AS "+column)
	}

	if units {
		sums = append(sums, unitsSum("r")+"::bigint AS units")
	}

	return sums
}

// countCast keeps a count a bigint — SUM over a bigint is a numeric in Postgres; a value stays a double.
func countCast(column string, sum string) string {
	if isCount(column) {
		return sum + "::bigint"
	}

	return sum
}

// zeroOf is a column's zero in its own type: a count a bigint, a value a double.
func zeroOf(column string) string {
	if isCount(column) {
		return "0::bigint"
	}

	return "0::double precision"
}

func isCount(column string) bool {
	return strings.HasSuffix(column, "_count")
}

// rateOf is broken ÷ units as a double — the same division of the same two integers the answer was computed with in Go
// (float64(broken) / float64(units)), so the figure is bit for bit the one the table always read; 0 when nothing arrived.
func rateOf(broken string, units string) string {
	return "COALESCE(" + broken + "::double precision / NULLIF(" + units + ", 0)::double precision, 0)"
}
