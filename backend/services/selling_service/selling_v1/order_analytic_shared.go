package selling_v1

import (
	"context"
	"fmt"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
)

// metricDateLayout is a Jakarta day as the analytic contract writes it (a-day-is-a-jakarta-date-string).
const metricDateLayout = "2006-01-02"

// orderMetric is one of the seven metrics this service serves — the five order metrics, Order status moves and Warehouse
// Fee: the report rows it reads and where each of its fields is read, mapped off the proto's own fields at startup.
// The request checks, the sort and the answer are generated (sellingv1metric); its query is order_metric_query.go.
type orderMetric struct {
	// The report's `metric` values it reads: one for the five and Warehouse Fee, one per count for Order status moves.
	reports []string
	// Each number field, in the proto's order, and the report column it reads.
	fields []metricField
	// Whether a WAREHOUSE reads this metric's money too. False for the five order metrics — their money is the seller's
	// (a-warehouse-sees-no-seller-money); true for Warehouse Fee, whose amount is the warehouse's own income
	// (a-warehouse-sees-its-own-fee-amount). Order status moves has no money.
	warehouseMoney bool
}

// metricField is one number field of a metric and where it is read: the column of one report value's rows. `name` is
// its proto name — the column the query names it by (the-answer-side-is-generated-too). `money` is whether it is a
// CURRENCY field — one a warehouse sees only where the metric says so (showsMoney); `optional` whether a key may answer
// it unset — the five order metrics' money, which a warehouse is never sent.
type metricField struct {
	name     string
	report   string
	column   string
	money    bool
	optional bool
}

// sumSQL is the grouped read's sum of one field — its column over its own report value's rows. A metric of one report
// value sums the column as it is (its rows are its value's alone); Order status moves picks each count's rows out.
// ⚠ The report value is a LITERAL from this package's own constants, never a request's text.
func (m *orderMetric) sumSQL(field metricField) string {
	if len(m.reports) == 1 {
		return fmt.Sprintf("COALESCE(SUM(r.%s), 0)", field.column)
	}

	return fmt.Sprintf("COALESCE(SUM(r.%s) FILTER (WHERE r.metric = '%s'), 0)", field.column, field.report)
}

// showsMoney is whether `reader` is shown this metric's money fields.
func (m *orderMetric) showsMoney(reader metricReader) bool {
	return reader.money || m.warehouseMoney
}

// The report's columns a field sums.
const (
	columnOrderCount = "order_count"
	columnTotal      = "total"
	columnMpTotal    = "mp_total"
)

// The numbers the five order metrics and Warehouse Fee carry, by FIELD NUMBER — the same on all six messages, so a field
// is mapped to its report column without a table per metric. Warehouse Fee has the first two only: its transactions and
// its amount. Order status moves maps each of its counts to its own report value instead (ordersMovesMetric).
const (
	fieldCount   = 1 // *_count            → order_count
	fieldTotal   = 2 // *_total            → total      (money)
	fieldMpTotal = 3 // *_mp_total, mp_total → mp_total (money, a double like total since selling 00041)
)

var reportColumn = map[protoreflect.FieldNumber]string{
	fieldCount:   columnOrderCount,
	fieldTotal:   columnTotal,
	fieldMpTotal: columnMpTotal,
}

// numberField is a number field of `desc` as a metricField reading `column` of `report`'s rows.
func numberField(desc protoreflect.MessageDescriptor, number san_metric.Field, report, column string) metricField {
	field := desc.Fields().ByName(protoreflect.Name(number.Name))
	if field == nil {
		panic(fmt.Sprintf("order metrics: %s has no field %s", desc.FullName(), number.Name))
	}

	return metricField{
		name:     number.Name,
		report:   report,
		column:   column,
		money:    number.StatType == analytic_basev1.FieldStatType_FIELD_STAT_TYPE_CURRENCY,
		optional: field.HasPresence(),
	}
}

// newOrderMetric is a metric of ONE report value, its fields mapped by number (reportColumn).
func newOrderMetric(report string, message proto.Message) *orderMetric {
	desc := message.ProtoReflect().Descriptor()
	metric := &orderMetric{reports: []string{report}}

	for _, number := range san_metric.Fields(desc) {
		field := desc.Fields().ByName(protoreflect.Name(number.Name))

		column, ok := reportColumn[field.Number()]
		if !ok {
			panic(fmt.Sprintf("order metrics: %s.%s maps to no report column", desc.FullName(), number.Name))
		}

		metric.fields = append(metric.fields, numberField(desc, number, report, column))
	}

	return metric
}

// The seven metrics, in the doc's order: the five order metrics, then Order status moves and Warehouse Fee.
var (
	orderCreatedMetric       = newOrderMetric(reportCreated, &sellingv1.OrderCreatedMetric{})
	orderCancelMetric        = newOrderMetric(reportCancelled, &sellingv1.OrderCancelMetric{})
	orderReturnCreatedMetric = newOrderMetric(reportReturnCreated, &sellingv1.OrderReturnCreatedMetric{})
	orderReturnArrivedMetric = newOrderMetric(reportReturnArrived, &sellingv1.OrderReturnArrivedMetric{})
	orderLostCreatedMetric   = newOrderMetric(reportLostCreated, &sellingv1.OrderLostCreatedMetric{})
	orderMovesMetric         = ordersMovesMetric()
	warehouseFeeMetric       = newWarehouseFeeMetric()
)

// newWarehouseFeeMetric is Warehouse Fee (the-warehouse-fee-prototype-is-accepted): its own rows in the report, which every
// reader reads the money of (a-warehouse-sees-its-own-fee-amount).
func newWarehouseFeeMetric() *orderMetric {
	metric := newOrderMetric(reportWarehouseFee, &sellingv1.WarehouseFeeMetric{})
	metric.warehouseMoney = true

	return metric
}

func invalidMetric(format string, args ...any) error {
	return connect.NewError(connect.CodeInvalidArgument, fmt.Errorf(format, args...))
}

// metricReader is WHO is reading, from the request's scope (a-warehouse-reads-the-orders-it-ships): the root team every
// order, a warehouse the orders it ships, anyone else the orders it sold. `money` is false for a warehouse
// (a-warehouse-sees-no-seller-money).
type metricReader struct {
	all         bool
	sellerID    uint64
	warehouseID uint64
	money       bool
}

// readerOf decides the reader from the scope's TEAM TYPE — the service decides, never the screen.
func (a *Analytic) readerOf(ctx context.Context, teamID uint64) (metricReader, error) {
	if readsEveryTeam(teamID) {
		return metricReader{all: true, money: true}, nil
	}

	warehouse, err := a.teams.IsWarehouse(ctx, teamID)
	if err != nil {
		return metricReader{}, connect.NewError(connect.CodeUnavailable, fmt.Errorf("the team's type: %w", err))
	}

	if warehouse {
		return metricReader{warehouseID: teamID}, nil
	}

	return metricReader{sellerID: teamID, money: true}, nil
}

// metricFilters is what a request's filters narrow the figures to. Every one is a dimension, never the scope.
type metricFilters struct {
	start, end  time.Time
	teamID      uint64 // TEAM — the seller
	shopID      uint64
	warehouseID uint64
	userID      uint64 // USER — the creator
}

// reportRows is the report narrowed to the reader's scope, the metric's report values and every filter.
//
// ⚠ THE TWO DATES ARE LITERALS, NOT PARAMETERS, for the reason supplier's window gives
// (audits/services/supplier_service/performances/AnalyticGroupSearch.md, finding 2): a prepared statement may be
// planned once for any window. Safe: both are formatted here from a parsed time, so only digits and dashes reach SQL.
func reportRows(db *gorm.DB, reader metricReader, filters metricFilters, reports []string) *gorm.DB {
	query := db.
		Table("order_daily_reports AS r").
		Where(fmt.Sprintf("r.day BETWEEN DATE '%s' AND DATE '%s'",
			filters.start.Format(metricDateLayout), filters.end.Format(metricDateLayout))).
		Where("r.metric IN ?", reports)

	switch {
	case reader.all:
	case reader.warehouseID != 0:
		query = query.Where("r.warehouse_id = ?", reader.warehouseID)
	default:
		query = query.Where("r.team_id = ?", reader.sellerID)
	}

	if filters.teamID != 0 {
		query = query.Where("r.team_id = ?", filters.teamID)
	}

	if filters.shopID != 0 {
		query = query.Where("r.shop_id = ?", filters.shopID)
	}

	if filters.warehouseID != 0 {
		query = query.Where("r.warehouse_id = ?", filters.warehouseID)
	}

	if filters.userID != 0 {
		query = query.Where("r.user_id = ?", filters.userID)
	}

	return query
}

// metricKeys is what a row of the table IS — the SQL a report row rolls up into, per id or time group. SUMMARY has no
// key: it is the whole scope. A week runs Monday to Sunday (a-week-is-monday-to-sunday-jakarta) — date_trunc('week') is
// ISO, Monday — and the days are already Jakarta days, so no zone is applied here.
var metricKeys = map[analytic_basev1.GroupType]string{
	analytic_basev1.GroupType_GROUP_TYPE_DAILY:     "r.day",
	analytic_basev1.GroupType_GROUP_TYPE_WEEKLY:    "date_trunc('week', r.day)::date",
	analytic_basev1.GroupType_GROUP_TYPE_MONTHLY:   "date_trunc('month', r.day)::date",
	analytic_basev1.GroupType_GROUP_TYPE_YEARLY:    "date_trunc('year', r.day)::date",
	analytic_basev1.GroupType_GROUP_TYPE_TEAM:      "r.team_id",
	analytic_basev1.GroupType_GROUP_TYPE_SHOP:      "r.shop_id",
	analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE: "r.warehouse_id",
	analytic_basev1.GroupType_GROUP_TYPE_USER:      "r.user_id",
}
