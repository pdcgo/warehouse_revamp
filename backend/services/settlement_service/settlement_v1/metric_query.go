package settlement_v1

import (
	"context"
	"time"

	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1/settlementv1metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
)

// THE SETTLEMENT SERVICE'S SIDE OF THE GENERATED METRIC READS (settlementv1metric): one query per metric and request —
// its reader rule, its filters, the table its group reads (a shop with a person refused), the position at each key's
// end and the figures (metric_shared.go). Everything else — the request checks, the sort with `take_rate`'s minimum
// sample, the page, the zero-fill and the answer — is generated (the-answer-side-is-generated-too,
// the-sort-is-generated-whole).

// settlementMetricQueries makes the queries, the reader rule inside each (the-build-defaults-are-confirmed, item 4).
type settlementMetricQueries struct {
	db *gorm.DB
}

var _ settlementv1metric.SettlementAnalyticServiceQueries = settlementMetricQueries{}

// NewSettlementMetricQuery reads `metrics/settlement`: the headline — sales, received, withdrawn, gap, take rate,
// position to date.
func (q settlementMetricQueries) NewSettlementMetricQuery(
	ctx context.Context,
	teamID uint64,
) (settlementv1metric.SettlementMetricQueryIface, error) {
	return &headlineQuery{settlementQuery: newSettlementQuery(q.db.WithContext(ctx), teamID)}, nil
}

// NewSettlementTypeMetricQuery reads `metrics/settlement/types`: the ten types that make up `received`.
func (q settlementMetricQueries) NewSettlementTypeMetricQuery(
	ctx context.Context,
	teamID uint64,
) (settlementv1metric.SettlementTypeMetricQueryIface, error) {
	return &typesQuery{settlementQuery: newSettlementQuery(q.db.WithContext(ctx), teamID)}, nil
}

// settlementQuery is what the two metrics share: the reader, the filters and the group — one report table, one base.
type settlementQuery struct {
	db      *gorm.DB
	teamID  uint64
	filters metricFilters
	group   analytic_basev1.GroupType
}

func newSettlementQuery(db *gorm.DB, teamID uint64) *settlementQuery {
	return &settlementQuery{db: db, teamID: teamID}
}

func (q *settlementQuery) FilterDateRange(start time.Time, end time.Time) {
	q.filters.start, q.filters.end = start, end
}

func (q *settlementQuery) FilterTeam(filter *analytic_basev1.TeamFilter) {
	q.filters.teamID = filter.GetTeamId()
}

func (q *settlementQuery) FilterShop(filter *analytic_basev1.ShopFilter) {
	q.filters.shopID = filter.GetShopId()
}

func (q *settlementQuery) FilterUser(filter *analytic_basev1.UserFilter) {
	q.filters.userID = filter.GetUserId()
}

func (q *settlementQuery) GroupBySummary() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
}

func (q *settlementQuery) GroupByDaily() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_DAILY
}

func (q *settlementQuery) GroupByWeekly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_WEEKLY
}

func (q *settlementQuery) GroupByMonthly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
}

func (q *settlementQuery) GroupByYearly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_YEARLY
}

func (q *settlementQuery) GroupByTeam() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_TEAM
}

func (q *settlementQuery) GroupByShop() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_SHOP
}

func (q *settlementQuery) GroupByUser() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_USER
}

// AsOf is when this service last folded an event — the newest claim in `settlement_event_logs`; the unix epoch (0)
// before the first (a-money-metric-says-as-of-when). One time for the service: both metrics are folded by the same fold.
func (q *settlementQuery) AsOf(ctx context.Context) (time.Time, error) {
	var unix int64

	err := q.db.WithContext(ctx).
		Raw(`SELECT COALESCE(EXTRACT(EPOCH FROM MAX(created_at))::bigint, 0) FROM settlement_event_logs`).
		Scan(&unix).
		Error
	if err != nil {
		return time.Time{}, dbError(err)
	}

	return time.Unix(unix, 0), nil
}

// read is the metric's query over `fields`: the table the request reads, the reader and the filters, a `key` per id or
// period (none for the headline) and each field's definition named after it.
//
//   - An id group holds every key with a row up to the window's END: a shop quiet in the window still carries its
//     position in. A time group holds every period of the window, a quiet one included. The headline is the whole
//     window as one period.
//   - The movement fields are summed over the key's window; `position_to_date` is the position at its END — never a
//     sum over time (a-position-is-its-own-stat-type).
//   - A shop and a person together is refused (one-settlement-metric-reads-both-tables) — InvalidArgument.
func (q *settlementQuery) read(fields []string) *gorm.DB {
	grain, err := tableOf(q.group, q.filters)
	if err != nil {
		return san_metric.Refuse(q.db, err)
	}

	scope := scopeOf(q.teamID, q.filters)
	measures := measuresSelect(fields)
	position := readsPosition(fields)

	switch san_metric.KeyOf(q.group) {
	case san_metric.KeyNone:
		whole := bucket{at: q.filters.start, from: q.filters.start, to: q.filters.end}

		return q.db.Raw(timeBase(grain, scope, []bucket{whole}, position) + "\nSELECT " + measures + " FROM base b")
	case san_metric.KeyDay:
		buckets := windowBuckets(q.group, q.filters)

		return q.db.Raw(timeBase(grain, scope, buckets, position) + "\nSELECT b.k AS key, " + measures + " FROM base b")
	default:
		column, ok := idColumnOf(q.group)
		if !ok {
			return san_metric.Refuse(q.db, san_metric.Invalidf("%s is not a group this service reads", q.group))
		}

		return q.db.Raw(idBase(grain, column, scope, q.filters) + "\nSELECT b.k AS key, " + measures + " FROM base b")
	}
}

// headlineQuery is `metrics/settlement`: its six fields, or the ones Select names — a search ranking by take rate
// builds the rate and its sample, sales (a-metric-loads-every-field-unless-select-narrows-it).
type headlineQuery struct {
	*settlementQuery
	fields []settlementv1metric.SettlementMetricField
}

func (q *headlineQuery) Select(fields []settlementv1metric.SettlementMetricField) {
	q.fields = fields
}

// ZeroFilled — an asked key with nothing in the window has no sales, so no take rate: `take_rate` stays UNSET, as the
// query answers a key whose sales are 0 (a-rate-ranks-only-above-its-minimum-sample). Its one optional field.
func (q *headlineQuery) ZeroFilled() []settlementv1metric.SettlementMetricField {
	return nil
}

func (q *headlineQuery) Query() *gorm.DB {
	fields := q.fields
	if fields == nil {
		fields = settlementv1metric.SettlementMetricFields
	}

	return q.read(fieldNames(fields))
}

// typesQuery is `metrics/settlement/types`: its ten fields, or the ones Select names.
type typesQuery struct {
	*settlementQuery
	fields []settlementv1metric.SettlementTypeMetricField
}

func (q *typesQuery) Select(fields []settlementv1metric.SettlementTypeMetricField) {
	q.fields = fields
}

func (q *typesQuery) Query() *gorm.DB {
	fields := q.fields
	if fields == nil {
		fields = settlementv1metric.SettlementTypeMetricFields
	}

	return q.read(fieldNames(fields))
}
