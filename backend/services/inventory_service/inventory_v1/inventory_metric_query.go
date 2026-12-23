package inventory_v1

import (
	"context"
	"fmt"
	"strings"
	"time"

	"google.golang.org/protobuf/reflect/protoreflect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
)

// THE INVENTORY SERVICE'S SIDE OF THE GENERATED METRIC READS (inventoryv1metric): one query per metric and request —
// its reader rule, its filters, its group, its key-0 rule and its SQL. Everything else — the request checks, the sort,
// the page, the zero-fill and the answer — is generated (the-answer-side-is-generated-too, the-sort-is-generated-whole).
//
// Lost stock reads `inventory_lost_daily_reports` (lost_metric_shared.go); Restock and Ready stock read the stock
// reports, each its own SQL (inventory_metric_restock.go, _ready.go); Return Stock and Warehouse Transfer each their own
// report, one row per return or transfer and key (inventory_metric_return.go, _transfer.go); Ongoing stock reads the restocks, transfers and returns on
// the way (inventory_metric_ongoing.go).

// inventoryMetricQueries makes the queries of one request. Nothing is looked up before the read: the reader is the
// team and the caller's role, both in the request.
type inventoryMetricQueries struct {
	s *Service
}

var _ inventoryv1metric.InventoryAnalyticServiceQueries = inventoryMetricQueries{}

// NewInventoryLostMetricQuery reads `metrics/inventory/lost`.
func (q inventoryMetricQueries) NewInventoryLostMetricQuery(
	ctx context.Context,
	teamID uint64,
) (inventoryv1metric.InventoryLostMetricQueryIface, error) {
	return &lostQuery{db: q.s.db.WithContext(ctx), reader: lostReaderOf(teamID)}, nil
}

// NewInventoryRestockMetricQuery reads `metrics/inventory/restock`.
func (q inventoryMetricQueries) NewInventoryRestockMetricQuery(
	ctx context.Context,
	teamID uint64,
) (inventoryv1metric.InventoryRestockMetricQueryIface, error) {
	return stockQueryOf[inventoryv1metric.InventoryRestockMetricField]{q.newStockQuery(ctx, teamID, restockMetric)}, nil
}

// NewInventoryTransferMetricQuery reads `metrics/inventory/transfer`.
func (q inventoryMetricQueries) NewInventoryTransferMetricQuery(
	ctx context.Context,
	teamID uint64,
) (inventoryv1metric.InventoryTransferMetricQueryIface, error) {
	return stockQueryOf[inventoryv1metric.InventoryTransferMetricField]{q.newStockQuery(ctx, teamID, transferMetric)}, nil
}

// NewInventoryReturnMetricQuery reads `metrics/inventory/return`.
func (q inventoryMetricQueries) NewInventoryReturnMetricQuery(
	ctx context.Context,
	teamID uint64,
) (inventoryv1metric.InventoryReturnMetricQueryIface, error) {
	return stockQueryOf[inventoryv1metric.InventoryReturnMetricField]{q.newStockQuery(ctx, teamID, returnMetric)}, nil
}

// NewInventoryReadyMetricQuery reads `metrics/inventory/ready`.
func (q inventoryMetricQueries) NewInventoryReadyMetricQuery(
	ctx context.Context,
	teamID uint64,
) (inventoryv1metric.InventoryReadyMetricQueryIface, error) {
	return stockQueryOf[inventoryv1metric.InventoryReadyMetricField]{q.newStockQuery(ctx, teamID, readyMetric)}, nil
}

// NewInventoryOngoingMetricQuery reads `metrics/inventory/ongoing` (inventory_metric_ongoing.go).
func (q inventoryMetricQueries) NewInventoryOngoingMetricQuery(
	ctx context.Context,
	teamID uint64,
) (inventoryv1metric.InventoryOngoingMetricQueryIface, error) {
	return stockQueryOf[inventoryv1metric.InventoryOngoingMetricField]{q.newStockQuery(ctx, teamID, ongoingMetric)}, nil
}

// newStockQuery is one of the four stock metrics' query for the reader of `teamID` (the-build-defaults-are-confirmed,
// item 4) — its role read off the request (stockReaderOf), today's Jakarta day off its clock.
func (q inventoryMetricQueries) newStockQuery(ctx context.Context, teamID uint64, metric *stockMetric) *stockQuery {
	return &stockQuery{
		db:     q.s.db.WithContext(ctx),
		metric: metric,
		reader: stockReaderOf(ctx, teamID),
		today:  readToday(ctx),
	}
}

// inventoryQuery is what every inventory metric's query takes from the request: the filters and the group — the five
// metrics share both sets (the-four-inventory-metrics-filter-like-lost-stock).
type inventoryQuery struct {
	filters lostFilters
	group   analytic_basev1.GroupType
}

func (q *inventoryQuery) FilterDateRange(start time.Time, end time.Time) {
	q.filters.start, q.filters.end = start, end
}

func (q *inventoryQuery) FilterTeam(filter *analytic_basev1.TeamFilter) {
	q.filters.teamID = filter.GetTeamId()
}

func (q *inventoryQuery) FilterWarehouse(filter *analytic_basev1.WarehouseFilter) {
	q.filters.warehouseID = filter.GetWarehouseId()
}

func (q *inventoryQuery) FilterProduct(filter *analytic_basev1.ProductFilter) {
	q.filters.productID = filter.GetProductId()
}

func (q *inventoryQuery) FilterSupplier(filter *analytic_basev1.SupplierFilter) {
	q.filters.supplierID = filter.GetSupplierId()
}

// FilterShop — Return Stock's only (return-stock-is-the-owners-fourteen-fields): the order's shop.
func (q *inventoryQuery) FilterShop(filter *analytic_basev1.ShopFilter) {
	q.filters.shopID = filter.GetShopId()
}

// FilterUser — Return Stock's only: the order's creator (a-metrics-user-is-the-orders-creator).
func (q *inventoryQuery) FilterUser(filter *analytic_basev1.UserFilter) {
	q.filters.userID = filter.GetUserId()
}

func (q *inventoryQuery) GroupBySummary() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
}

func (q *inventoryQuery) GroupByDaily() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_DAILY
}

func (q *inventoryQuery) GroupByWeekly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_WEEKLY
}

func (q *inventoryQuery) GroupByMonthly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
}

func (q *inventoryQuery) GroupByYearly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_YEARLY
}

func (q *inventoryQuery) GroupByProduct() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_PRODUCT
}

func (q *inventoryQuery) GroupBySupplier() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER
}

func (q *inventoryQuery) GroupByTeam() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_TEAM
}

func (q *inventoryQuery) GroupByShop() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_SHOP
}

func (q *inventoryQuery) GroupByUser() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_USER
}

func (q *inventoryQuery) GroupByWarehouse() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE
}

func (q *inventoryQuery) summary() bool {
	return q.group == analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
}

// AsOf is the read's own time: every inventory report is written in its stock change's own transaction
// (inventory_ledgers.StockTransaction, inventory_mutations.foldLost), so it never lags.
func (q *inventoryQuery) AsOf(context.Context) (time.Time, error) {
	return time.Now(), nil
}

// lostQuery is `metrics/inventory/lost`: its two sums over the lost report, or the one Select names.
type lostQuery struct {
	inventoryQuery
	db     *gorm.DB
	reader lostReader
	// selected are the fields Select named; nil — Select never called — is both.
	selected []protoreflect.Name
}

var lostFields = []protoreflect.Name{"lost_count", "lost_amount"}

func (q *lostQuery) Select(fields []inventoryv1metric.InventoryLostMetricField) {
	q.selected = make([]protoreflect.Name, 0, len(fields))

	for _, field := range fields {
		q.selected = append(q.selected, protoreflect.Name(field))
	}
}

// Query is Lost stock's read: the report narrowed to the reader and the filters, a `key` per id or period (none for
// the headline). Only keys with a loss in the scope; KEY 0 — a loss naming no supplier — is no row of an id group (the
// rule above MetricSearch): never ranked, an asked 0 answers zero. Both fields are every reader's
// (a-warehouse-sees-its-lost-amount).
func (q *lostQuery) Query() *gorm.DB {
	fields := q.selected
	if fields == nil {
		fields = lostFields
	}

	rows := lostRows(q.db, q.reader, q.filters)

	if q.summary() {
		return rows.Select(lostSums(fields))
	}

	key := metricKey(q.group)
	if !key.isDay {
		rows = rows.Where(key.sql + " <> 0")
	}

	return rows.
		Select(key.sql + " AS key, " + lostSums(fields)).
		Group(key.sql)
}

// stockQuery is what the four stock metrics share: the reader, the filters, the group, the read's day, the fields
// Select named and the keys a fill asks for. Each metric's SQL reads every one of its fields (stockMetric.read); the
// query around it hides what the reader is not shown and, for a search, keeps the keys that have a figure.
type stockQuery struct {
	inventoryQuery
	db     *gorm.DB
	metric *stockMetric
	reader stockReader
	today  time.Time
	// selected are the fields Select named; nil — Select never called — is every field.
	selected []protoreflect.Name
	// asked are the keys a MetricData fill asks for (san_metric.Asker — the generated fill tells them before Query);
	// nil for a search, which is never told keys and ranks every key of the scope.
	asked *san_metric.Keys
}

var _ san_metric.Asker = (*stockQuery)(nil)

// Asked is told the keys a fill asks for: a position's time group reads its edges for the asked periods only, and
// so the changes after the earliest of them — the generated `key IN` narrows the periods but cannot move that bound
// (a year by day read a year of changes for a page of 20 days; the gap #468 found).
func (q *stockQuery) Asked(keys san_metric.Keys) {
	q.asked = &keys
}

// read is the metric's own SQL — a `key` column (none for the headline) and every field's column, named after it.
func (m *stockMetric) read(q *stockQuery) (string, []any) {
	switch m {
	case restockMetric:
		return readRestock(q)
	case returnMetric:
		return readReturn(q)
	case transferMetric:
		return readTransfer(q)
	case ongoingMetric:
		return readOngoing(q)
	default:
		return readReady(q)
	}
}

// edges is where each row of a time group reads a position, keyed by the period's first day, at its last day cut by
// the window and never after today (periodEdge): a fill's ASKED periods — a period after today, which the screen's
// time spine asks when a window runs past today, reads today's position; a search's every period of the window begun
// by today — it ranks no period still to come.
func (q *stockQuery) edges() map[string]time.Time {
	out := map[string]time.Time{}

	if q.asked != nil {
		for _, key := range q.asked.Days {
			// Each a period's first day — san_metric.ReadKeys checked it before the read.
			p, err := time.Parse(lostDateLayout, key)
			if err != nil {
				continue
			}

			out[key] = periodEdge(q.group, p, q.filters, q.today)
		}

		return out
	}

	last := earliest(q.filters.end, q.today)

	for p := san_metric.PeriodStart(q.group, q.filters.start); !p.After(last); p = periodEnd(q.group, p).AddDate(0, 0, 1) {
		out[p.Format(lostDateLayout)] = periodEdge(q.group, p, q.filters, q.today)
	}

	return out
}

// Query is the metric's read (stockMetric.read) as the answer reads it:
//
//   - a count a whole number; a value the reader is not shown NULL — answered UNSET, never 0
//     (a-warehouse-sees-no-seller-money); a field Select names that the reader is not shown is refused — a warehouse
//     may not rank by figures it is not shown;
//   - ⚠ KEY 0 — a batch naming no supplier — is no row of an id group: never ranked, an asked 0 answers zero
//     (the-headline-is-the-sum-of-its-rows, owner 2026-11-30); the headline sums every row of the scope;
//   - a search keeps only the keys with ANY figure past dust (within 4 places is 0, san_money's rule) — EVERY field
//     counts, whichever is sorted, so the search still reads every field and Select narrows only what it returns.
func (q *stockQuery) Query() *gorm.DB {
	fields, err := q.answered()
	if err != nil {
		return san_metric.Refuse(q.db, err)
	}

	inner, args := q.metric.read(q)

	cols := make([]string, 0, len(fields))

	for _, fd := range fields {
		name := fd.Name()

		switch {
		case !q.metric.shows(q.reader, name):
			cols = append(cols, "NULL::float8 AS "+string(name))
		case fd.Kind() == protoreflect.Int64Kind:
			cols = append(cols, fmt.Sprintf("g.%[1]s::bigint AS %[1]s", name))
		default:
			cols = append(cols, fmt.Sprintf("g.%[1]s AS %[1]s", name))
		}
	}

	if q.summary() {
		return q.db.Raw("SELECT "+strings.Join(cols, ", ")+" FROM ("+inner+") AS g", args...)
	}

	var where []string

	if !metricKey(q.group).isDay {
		where = append(where, "g.key <> 0")
	}

	// A search (never told keys) keeps the keys with a figure; a fill answers every asked key, one with none as zero.
	if q.asked == nil {
		figures := make([]string, 0, len(q.metric.fields()))
		for _, fd := range q.metric.fields() {
			figures = append(figures, fmt.Sprintf("abs(g.%s) >= 0.00005", fd.Name()))
		}

		where = append(where, "("+strings.Join(figures, " OR ")+")")
	}

	sql := "SELECT g.key, " + strings.Join(cols, ", ") + " FROM (" + inner + ") AS g"
	if len(where) > 0 {
		sql += " WHERE " + strings.Join(where, " AND ")
	}

	return q.db.Raw(sql, args...)
}

// answered are the fields the query returns: the ones Select named, in that order, or every one.
func (q *stockQuery) answered() ([]protoreflect.FieldDescriptor, error) {
	if q.selected == nil {
		return q.metric.fields(), nil
	}

	fields := make([]protoreflect.FieldDescriptor, 0, len(q.selected))

	for _, name := range q.selected {
		fd := q.metric.desc.Fields().ByName(name)
		if fd == nil {
			return nil, metricFieldUnknown(q.metric.desc.FullName(), name)
		}

		if !q.metric.shows(q.reader, name) {
			return nil, metricValueHidden(san_metric.OptionOf(q.metric.desc).GetMetricId(), name)
		}

		fields = append(fields, fd)
	}

	return fields, nil
}

// zeroFilled are the optional fields an asked key with no row answers at 0: the values the reader is shown — a
// seller's, root's — set at 0, as every key answered them; a warehouse's stay UNSET on every key alike
// (a-warehouse-sees-no-seller-money).
func (q *stockQuery) zeroFilled() []protoreflect.Name {
	var names []protoreflect.Name

	for _, fd := range q.metric.fields() {
		if fd.HasPresence() && q.metric.shows(q.reader, fd.Name()) {
			names = append(names, fd.Name())
		}
	}

	return names
}

// stockQueryOf is one stock metric's query, typed by its generated field type F: Select and ZeroFilled speak F,
// everything else is stockQuery's — so one type answers all four interfaces.
type stockQueryOf[F ~string] struct {
	*stockQuery
}

// Select narrows what the query returns to `fields` (a-metric-loads-every-field-unless-select-narrows-it).
func (q stockQueryOf[F]) Select(fields []F) {
	q.selected = make([]protoreflect.Name, 0, len(fields))

	for _, field := range fields {
		q.selected = append(q.selected, protoreflect.Name(field))
	}
}

// ZeroFilled — see zeroFilled. Part of Restock's, Transfer's, Returned stock's and Ongoing stock's interfaces only:
// Ready stock has no optional field, so every field of an empty key answers 0.
func (q stockQueryOf[F]) ZeroFilled() []F {
	names := q.zeroFilled()
	fields := make([]F, 0, len(names))

	for _, name := range names {
		fields = append(fields, F(name))
	}

	return fields
}
