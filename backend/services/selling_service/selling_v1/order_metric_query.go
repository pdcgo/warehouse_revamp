package selling_v1

import (
	"context"
	"strings"
	"time"

	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
)

// THE SELLING SERVICE'S SIDE OF THE GENERATED METRIC READS (sellingv1metric): one query per metric and request over
// `order_daily_reports` — its reader rule, its filters, its group, its key-0 rule and its sums. Everything else — the
// request checks, the sort, the page, the zero-fill and the answer — is generated (the-answer-side-is-generated-too,
// the-sort-is-generated-whole).

// orderMetricQueries makes the queries of ONE request (Analytic.metrics builds a fresh one per call). The reader — a
// team-type lookup — and the as-of — one index read — are read once and shared by every asked metric's query: a
// MetricData asking all seven looks the team up once and reads the fold's time once, as the hand-written read did.
type orderMetricQueries struct {
	a       *Analytic
	readers map[uint64]metricReader
	asOf    *time.Time
}

var _ sellingv1metric.OrderAnalyticServiceQueries = (*orderMetricQueries)(nil)

// reader is the request's reader (readerOf), looked up once.
func (q *orderMetricQueries) reader(ctx context.Context, teamID uint64) (metricReader, error) {
	reader, ok := q.readers[teamID]
	if ok {
		return reader, nil
	}

	reader, err := q.a.readerOf(ctx, teamID)
	if err != nil {
		return metricReader{}, err
	}

	if q.readers == nil {
		q.readers = map[uint64]metricReader{}
	}

	q.readers[teamID] = reader

	return reader, nil
}

// foldedAt is when this service last folded an event — the newest claim in `order_event_logs`; the unix epoch (0) before
// the first (a-money-metric-says-as-of-when). One time for the service: every metric it serves is folded by the same
// fold, so it is read once per request. Indexed on created_at (migration 00031), so it is one index read.
func (q *orderMetricQueries) foldedAt(ctx context.Context) (time.Time, error) {
	if q.asOf != nil {
		return *q.asOf, nil
	}

	var unix int64

	err := q.a.db.WithContext(ctx).
		Raw(`SELECT COALESCE(EXTRACT(EPOCH FROM MAX(created_at))::bigint, 0) FROM order_event_logs`).
		Scan(&unix).
		Error
	if err != nil {
		return time.Time{}, dbError(err)
	}

	at := time.Unix(unix, 0)
	q.asOf = &at

	return at, nil
}

// newQuery is `metric`'s query for the reader of `teamID` (the-build-defaults-are-confirmed, item 4).
func (q *orderMetricQueries) newQuery(ctx context.Context, teamID uint64, metric *orderMetric) (*orderQuery, error) {
	reader, err := q.reader(ctx, teamID)
	if err != nil {
		return nil, err
	}

	return &orderQuery{db: q.a.db.WithContext(ctx), queries: q, reader: reader, metric: metric}, nil
}

// NewOrderCreatedMetricQuery reads `metrics/orders/created`.
func (q *orderMetricQueries) NewOrderCreatedMetricQuery(
	ctx context.Context,
	teamID uint64,
) (sellingv1metric.OrderCreatedMetricQueryIface, error) {
	query, err := q.newQuery(ctx, teamID, orderCreatedMetric)
	if err != nil {
		return nil, err
	}

	return orderQueryOf[sellingv1metric.OrderCreatedMetricField]{query}, nil
}

// NewOrderCancelMetricQuery reads `metrics/orders/cancelled`.
func (q *orderMetricQueries) NewOrderCancelMetricQuery(
	ctx context.Context,
	teamID uint64,
) (sellingv1metric.OrderCancelMetricQueryIface, error) {
	query, err := q.newQuery(ctx, teamID, orderCancelMetric)
	if err != nil {
		return nil, err
	}

	return orderQueryOf[sellingv1metric.OrderCancelMetricField]{query}, nil
}

// NewOrderReturnCreatedMetricQuery reads `metrics/orders/return_created`.
func (q *orderMetricQueries) NewOrderReturnCreatedMetricQuery(
	ctx context.Context,
	teamID uint64,
) (sellingv1metric.OrderReturnCreatedMetricQueryIface, error) {
	query, err := q.newQuery(ctx, teamID, orderReturnCreatedMetric)
	if err != nil {
		return nil, err
	}

	return orderQueryOf[sellingv1metric.OrderReturnCreatedMetricField]{query}, nil
}

// NewOrderReturnArrivedMetricQuery reads `metrics/orders/return_arrived`.
func (q *orderMetricQueries) NewOrderReturnArrivedMetricQuery(
	ctx context.Context,
	teamID uint64,
) (sellingv1metric.OrderReturnArrivedMetricQueryIface, error) {
	query, err := q.newQuery(ctx, teamID, orderReturnArrivedMetric)
	if err != nil {
		return nil, err
	}

	return orderQueryOf[sellingv1metric.OrderReturnArrivedMetricField]{query}, nil
}

// NewOrderLostCreatedMetricQuery reads `metrics/orders/lost_created`.
func (q *orderMetricQueries) NewOrderLostCreatedMetricQuery(
	ctx context.Context,
	teamID uint64,
) (sellingv1metric.OrderLostCreatedMetricQueryIface, error) {
	query, err := q.newQuery(ctx, teamID, orderLostCreatedMetric)
	if err != nil {
		return nil, err
	}

	return orderQueryOf[sellingv1metric.OrderLostCreatedMetricField]{query}, nil
}

// NewOrderMovesMetricQuery reads `metrics/orders/moves` — eight counts, one report value each.
func (q *orderMetricQueries) NewOrderMovesMetricQuery(
	ctx context.Context,
	teamID uint64,
) (sellingv1metric.OrderMovesMetricQueryIface, error) {
	query, err := q.newQuery(ctx, teamID, orderMovesMetric)
	if err != nil {
		return nil, err
	}

	return orderQueryOf[sellingv1metric.OrderMovesMetricField]{query}, nil
}

// NewWarehouseFeeMetricQuery reads `metrics/warehouse_fee`.
func (q *orderMetricQueries) NewWarehouseFeeMetricQuery(
	ctx context.Context,
	teamID uint64,
) (sellingv1metric.WarehouseFeeMetricQueryIface, error) {
	query, err := q.newQuery(ctx, teamID, warehouseFeeMetric)
	if err != nil {
		return nil, err
	}

	return orderQueryOf[sellingv1metric.WarehouseFeeMetricField]{query}, nil
}

// orderQuery is what the seven metrics share: the reader, the filters, the group and the fields Select named — one
// report table, read the same way for each.
type orderQuery struct {
	db      *gorm.DB
	queries *orderMetricQueries
	reader  metricReader
	metric  *orderMetric
	filters metricFilters
	group   analytic_basev1.GroupType
	// selected are the fields Select named, by proto name; nil — Select never called — is every field.
	selected []string
}

func (q *orderQuery) FilterDateRange(start time.Time, end time.Time) {
	q.filters.start, q.filters.end = start, end
}

func (q *orderQuery) FilterTeam(filter *analytic_basev1.TeamFilter) {
	q.filters.teamID = filter.GetTeamId()
}

func (q *orderQuery) FilterShop(filter *analytic_basev1.ShopFilter) {
	q.filters.shopID = filter.GetShopId()
}

func (q *orderQuery) FilterWarehouse(filter *analytic_basev1.WarehouseFilter) {
	q.filters.warehouseID = filter.GetWarehouseId()
}

func (q *orderQuery) FilterUser(filter *analytic_basev1.UserFilter) {
	q.filters.userID = filter.GetUserId()
}

func (q *orderQuery) GroupBySummary() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
}

func (q *orderQuery) GroupByDaily() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_DAILY
}

func (q *orderQuery) GroupByWeekly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_WEEKLY
}

func (q *orderQuery) GroupByMonthly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
}

func (q *orderQuery) GroupByYearly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_YEARLY
}

func (q *orderQuery) GroupByTeam() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_TEAM
}

func (q *orderQuery) GroupByShop() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_SHOP
}

func (q *orderQuery) GroupByWarehouse() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE
}

func (q *orderQuery) GroupByUser() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_USER
}

// AsOf is how far the fold has read (foldedAt) — the same for every metric of the request.
func (q *orderQuery) AsOf(ctx context.Context) (time.Time, error) {
	return q.queries.foldedAt(ctx)
}

// Query is the metric's read: the report narrowed to the reader and the filters, a `key` per id or period (none for the
// headline), and each field its column summed over its own report value's rows (sumSQL), named after the field.
//
//   - Only keys with figures in the scope (the-rows-are-the-keys-step-one-sends). Order status moves keeps every one of
//     its eight report values in the scan whichever count is selected, so its keys are every key with ANY move.
//   - ⚠ KEY 0 — a row with no creator, or none of the others recorded — is no row of an id group: it is never ranked,
//     and an asked 0 matches nothing and answers all zero (the-headline-is-the-sum-of-its-rows, owner 2026-11-30 —
//     only a metric whose doc names key 0 as its own row serves one, and no order metric does). The headline sums
//     every row of the scope.
//   - A WAREHOUSE's money fields on an order metric are NULL — answered UNSET, never 0 (a-warehouse-sees-no-seller-money);
//     Warehouse Fee's amount it is shown (a-warehouse-sees-its-own-fee-amount). A money field it is not shown that
//     Select names — only the generated search selects, the sorted field — is refused: a warehouse may not rank by
//     figures it is not shown.
func (q *orderQuery) Query() *gorm.DB {
	fields, err := q.fields()
	if err != nil {
		return san_metric.Refuse(q.db, err)
	}

	shows := q.metric.showsMoney(q.reader)
	sums := make([]string, 0, len(fields))

	for _, field := range fields {
		if field.money && !shows {
			if q.selected != nil {
				return san_metric.Refuse(q.db,
					invalidMetric("a warehouse reads the orders it ships without their money — %s cannot be sorted by",
						field.name))
			}

			sums = append(sums, "NULL::float8 AS "+field.name)

			continue
		}

		sums = append(sums, q.metric.sumSQL(field)+" AS "+field.name)
	}

	rows := reportRows(q.db, q.reader, q.filters, q.metric.reports)

	if q.group == analytic_basev1.GroupType_GROUP_TYPE_SUMMARY {
		return rows.Select(strings.Join(sums, ", "))
	}

	key := metricKeys[q.group]
	if san_metric.KeyOf(q.group) == san_metric.KeyID {
		rows = rows.Where(key + " <> 0")
	}

	return rows.
		Select(key + " AS key, " + strings.Join(sums, ", ")).
		Group(key)
}

// fields are the metric's fields the query builds: the ones Select named, in that order, or every one.
func (q *orderQuery) fields() ([]metricField, error) {
	if q.selected == nil {
		return q.metric.fields, nil
	}

	fields := make([]metricField, 0, len(q.selected))

	for _, name := range q.selected {
		field, ok := q.metric.field(name)
		if !ok {
			return nil, invalidMetric("%s is read from no report column", name)
		}

		fields = append(fields, field)
	}

	return fields, nil
}

// zeroFilled are the optional fields an asked key with no row answers at 0: the money a reader is shown — a seller's,
// root's, a warehouse's own fee — set at 0, so the table reads Rp 0, never "—"; a warehouse's view of a seller's money
// stays UNSET on every key alike (a-warehouse-sees-no-seller-money).
func (q *orderQuery) zeroFilled() []string {
	if !q.metric.showsMoney(q.reader) {
		return nil
	}

	var names []string

	for _, field := range q.metric.fields {
		if field.optional {
			names = append(names, field.name)
		}
	}

	return names
}

// field is the metric's field named `name`.
func (m *orderMetric) field(name string) (metricField, bool) {
	for _, field := range m.fields {
		if field.name == name {
			return field, true
		}
	}

	return metricField{}, false
}

// orderQueryOf is one metric's query, typed by its generated field type F: Select and ZeroFilled speak F, everything
// else is orderQuery's — so one type answers all seven interfaces.
type orderQueryOf[F ~string] struct {
	*orderQuery
}

// Select narrows the query to `fields` (a-metric-loads-every-field-unless-select-narrows-it): a search ranking by one
// count sums that count alone.
func (q orderQueryOf[F]) Select(fields []F) {
	q.selected = make([]string, 0, len(fields))

	for _, field := range fields {
		q.selected = append(q.selected, string(field))
	}
}

// ZeroFilled — see zeroFilled. Part of the five order metrics' interfaces only: Order status moves and Warehouse Fee
// have no optional field, so every field of an empty key answers 0.
func (q orderQueryOf[F]) ZeroFilled() []F {
	names := q.zeroFilled()
	fields := make([]F, 0, len(names))

	for _, name := range names {
		fields = append(fields, F(name))
	}

	return fields
}
