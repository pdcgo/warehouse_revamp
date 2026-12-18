package expense_v1

import (
	"fmt"
	"slices"
	"strings"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1/expensev1connect"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1/expensev1metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
)

// THE EXPENSE METRICS — `metrics/ads` (Ads expense) and `metrics/expenses` (Expenses) on the Analytic composer
// (docs/business/analytic/rpc_provide_decision.md — expense-has-ads-and-expenses, stock-loss-stays-out-of-analytic-expenses,
// the-expense-metrics-follow-the-decisions-already-made, the-expense-prototype-is-accepted), read from
// `expense_metric_daily_reports`, which foldMetric writes in the expense row's own transaction.
//
// MetricSearch and MetricData are GENERATED (expensev1metric — docs/technical/packages/san_analytic/context_decision.md,
// the pilot of san-analytic-generates-the-metric-code-from-the-proto): the request checks, the sort, the page and the
// answer. This service writes only each metric's query (metric_query.go), its reader rule and its key-0 rule.

var _ expensev1connect.ExpenseAnalyticServiceHandler = (*Service)(nil)

// expenseMetric is one of the two metrics this service serves, read off its message so the id is stated once, in the
// proto — what ExpensePersonList names its metrics by.
type expenseMetric struct {
	option *analytic_basev1.MetricOption
	// Ads expense counts the ADS kind only; Expenses every typed kind.
	adsOnly bool
}

var (
	adsMetric = expenseMetric{
		option:  san_metric.OptionOf((&expensev1.AdsExpenseMetric{}).ProtoReflect().Descriptor()),
		adsOnly: true,
	}
	expensesMetric = expenseMetric{
		option: san_metric.OptionOf((&expensev1.ExpensesMetric{}).ProtoReflect().Descriptor()),
	}
)

func (m expenseMetric) id() string {
	return m.option.GetMetricId()
}

func invalidMetric(format string, args ...any) error {
	return connect.NewError(connect.CodeInvalidArgument, fmt.Errorf(format, args...))
}

func metricDBError(err error) error {
	return connect.NewError(connect.CodeInternal, err)
}

// metricOf reads a metric id this service serves; any other is InvalidArgument.
func metricOf(id string) (expenseMetric, error) {
	switch id {
	case adsMetric.id():
		return adsMetric, nil
	case expensesMetric.id():
		return expensesMetric, nil
	default:
		return expenseMetric{}, invalidMetric("this service does not serve %q", id)
	}
}

// metricReader is WHO reads: every member of a team its own team's expenses, CS included
// (every-member-reads-every-metric-of-their-team); the root team every team's (the-expense-metrics-follow-the-decisions-
// already-made). Any other team's expense matches no row.
type metricReader struct {
	all    bool
	teamID uint64
}

func metricReaderOf(teamID uint64) metricReader {
	return metricReader{all: teamID == san_auth.RootTeamID, teamID: teamID}
}

// metricFilters is what the filters narrow the figures to — each a dimension, never the scope.
type metricFilters struct {
	start, end time.Time
	sellerID   uint64 // TEAM — the seller (the-team-group-is-the-seller)
	shopID     uint64 // SHOP — Ads expense only
	userID     uint64 // USER — who made the entry
}

// metricRows is the report narrowed to the reader and every filter — and, for Ads expense, to the ADS kind, so its keys
// are the ads' own.
//
// ⚠ THE TWO DATES ARE LITERALS, NOT PARAMETERS, for the reason supplier's window gives
// (audits/services/supplier_service/performances/AnalyticGroupSearch.md, finding 2): a prepared statement may be planned
// once for any window. Safe: both are formatted here from a parsed time — only digits and dashes reach SQL.
func metricRows(db *gorm.DB, reader metricReader, filters metricFilters, adsOnly bool) *gorm.DB {
	query := db.
		Table("expense_metric_daily_reports AS r").
		Where(fmt.Sprintf("r.day BETWEEN DATE '%s' AND DATE '%s'",
			filters.start.Format(dateLayout), filters.end.Format(dateLayout)))

	if !reader.all {
		query = query.Where("r.team_id = ?", reader.teamID)
	}

	if adsOnly {
		query = query.Where("r.kind = ?", int32(expensev1.ExpenseKind_EXPENSE_KIND_ADS))
	}

	if filters.sellerID != 0 {
		query = query.Where("r.seller_id = ?", filters.sellerID)
	}

	if filters.shopID != 0 {
		query = query.Where("r.shop_id = ?", filters.shopID)
	}

	if filters.userID != 0 {
		query = query.Where("r.user_id = ?", filters.userID)
	}

	return query
}

// allAds reports whether every asked metric is Ads expense — then only ADS rows are read.
func allAds(metrics []expenseMetric) bool {
	for _, m := range metrics {
		if !m.adsOnly {
			return false
		}
	}

	return true
}

// metricKey is what a row of the table IS — the SQL a report row rolls up into.
type metricKey struct {
	sql   string
	isDay bool
}

// metricKeys are the groups' keys. A week runs Monday to Sunday (a-week-is-monday-to-sunday-jakarta) — date_trunc('week')
// is ISO, Monday — and the days are already Jakarta days. Seller is a selling team's expenses, Warehouse a warehouse
// team's (the-warehouse-is-its-own-group). SUMMARY has no key.
var metricKeys = map[analytic_basev1.GroupType]metricKey{
	analytic_basev1.GroupType_GROUP_TYPE_DAILY:     {sql: "r.day", isDay: true},
	analytic_basev1.GroupType_GROUP_TYPE_WEEKLY:    {sql: "date_trunc('week', r.day)::date", isDay: true},
	analytic_basev1.GroupType_GROUP_TYPE_MONTHLY:   {sql: "date_trunc('month', r.day)::date", isDay: true},
	analytic_basev1.GroupType_GROUP_TYPE_YEARLY:    {sql: "date_trunc('year', r.day)::date", isDay: true},
	analytic_basev1.GroupType_GROUP_TYPE_SHOP:      {sql: "r.shop_id"},
	analytic_basev1.GroupType_GROUP_TYPE_TEAM:      {sql: "r.seller_id"},
	analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE: {sql: "r.warehouse_id"},
	analytic_basev1.GroupType_GROUP_TYPE_USER:      {sql: "r.user_id"},
}

// adsSpent is Ads expense's `amount` and Expenses' `ads`: the ADS kind's SPENDING (flow 0).
const adsSpent = "COALESCE(SUM(r.amount) FILTER (WHERE r.kind = 1 AND r.flow = 0), 0)::float8"

// expensesSums is each ExpensesMetric field's sum, by its proto name — the column the generated scan reads it from:
// each typed kind's SPENDING (flow 0); THE MONTH TOTAL as Biaya's moves — spending − money in + capital out − capital in
// (the-expense-types-prototype-is-accepted, acceptance analytic/expense_metric.md givens 6–22); money in, capital out
// and capital in, positive; then ONE FIELD PER EXPENSE TYPE, its rows' net signed by the type's direction (signOf —
// money in minus), as Biaya's month card reads each type. Rows of type 0 (from before the types) are in their group and
// the total only. Exact doubles, never rounded (the-backend-never-rounds-money); a minus is written `0 - sum`, so an
// empty or netted figure is +0, never −0.
var expensesSums = buildExpensesSums()

func buildExpensesSums() map[expensev1metric.ExpensesMetricField]string {
	sums := map[expensev1metric.ExpensesMetricField]string{
		expensev1metric.ExpensesMetric_Ads:         adsSpent,
		expensev1metric.ExpensesMetric_Payroll:     "COALESCE(SUM(r.amount) FILTER (WHERE r.kind = 2 AND r.flow = 0), 0)::float8",
		expensev1metric.ExpensesMetric_Operational: "COALESCE(SUM(r.amount) FILTER (WHERE r.kind = 3 AND r.flow = 0), 0)::float8",
		expensev1metric.ExpensesMetric_Other:       "COALESCE(SUM(r.amount) FILTER (WHERE r.kind = 4 AND r.flow = 0), 0)::float8",
		expensev1metric.ExpensesMetric_Total: fmt.Sprintf("(COALESCE(SUM(r.amount) FILTER (WHERE r.flow IN (%d, %d)), 0) - "+
			"COALESCE(SUM(r.amount) FILTER (WHERE r.flow IN (%d, %d)), 0))::float8",
			flowSpending, flowCapitalOut, flowMoneyIn, flowCapitalIn),
		expensev1metric.ExpensesMetric_MoneyIn: fmt.Sprintf(
			"COALESCE(SUM(r.amount) FILTER (WHERE r.flow = %d), 0)::float8", flowMoneyIn),
		expensev1metric.ExpensesMetric_CapitalOut: fmt.Sprintf(
			"COALESCE(SUM(r.amount) FILTER (WHERE r.flow = %d), 0)::float8", flowCapitalOut),
		expensev1metric.ExpensesMetric_CapitalIn: fmt.Sprintf(
			"COALESCE(SUM(r.amount) FILTER (WHERE r.flow = %d), 0)::float8", flowCapitalIn),
	}

	for _, t := range expenseTypeList() {
		sum := fmt.Sprintf("COALESCE(SUM(r.amount) FILTER (WHERE r.type = %d), 0)", int32(t))
		if signOf(t) < 0 {
			sum = "0 - " + sum
		}

		sums[expensev1metric.ExpensesMetricField(typeField(t))] = fmt.Sprintf("(%s)::float8", sum)
	}

	// Every field the generated code may select has its sum — a field without one would be a query missing its column.
	for _, field := range expensev1metric.ExpensesMetricFields {
		if _, ok := sums[field]; !ok {
			panic(fmt.Sprintf("expense metrics: ExpensesMetric.%s has no sum", field))
		}
	}

	return sums
}

// metricGrouped is the report's figures per key — keySQL empty for the one headline row — each sum named as `sums`
// names it. Summed in TWO steps: first one SUM per key, kind, flow and type over the filtered report rows, then the
// figures over those partial sums — equal to the figures over the rows themselves (each FILTER reads kind, flow and type
// alone), while the FILTERed sums (thirty-one at most, since backlog #175) run over a few dozen partial rows per key
// instead of every report row. Root's year headline (~110 000 rows) read 45 ms with eight sums and 63–94 ms with the
// twenty-six on every row (TestPerf_ExpenseMetric, backlog #107).
func metricGrouped(rows *gorm.DB, keySQL string, sums string) *gorm.DB {
	const cols = "r.kind, r.flow, r.type"

	outer := rows.Session(&gorm.Session{NewDB: true})

	if keySQL == "" {
		partial := rows.
			Select(cols + ", SUM(r.amount) AS amount").
			Group(cols)

		return outer.
			Table("(?) AS r", partial).
			Select(sums)
	}

	partial := rows.
		Select(keySQL + " AS key, " + cols + ", SUM(r.amount) AS amount").
		Group(keySQL + ", " + cols)

	return outer.
		Table("(?) AS r", partial).
		Select("r.key AS key, " + sums).
		Group("r.key")
}

// expenseTypeList is every type of the fixed table (expense_types.go), in ExpenseType's order — the order of their
// fields in ExpensesMetric.
func expenseTypeList() []expensev1.ExpenseType {
	list := make([]expensev1.ExpenseType, 0, len(expenseTypes))
	for t := range expenseTypes {
		list = append(list, t)
	}

	slices.Sort(list)

	return list
}

// typeField is a type's field of ExpensesMetric — its enum name without the prefix, lower case: EXPENSE_TYPE_BANK_FEE is
// `bank_fee` (expense_analytic.proto, field 8 + the type's number). Also its column and its sort name.
func typeField(t expensev1.ExpenseType) string {
	return strings.ToLower(strings.TrimPrefix(t.String(), "EXPENSE_TYPE_"))
}
