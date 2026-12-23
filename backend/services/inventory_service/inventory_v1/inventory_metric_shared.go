package inventory_v1

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
)

// THE FOUR INVENTORY METRICS beside Lost stock — Restock, Transfer, Returned stock, Ready stock
// (docs/business/analytic/rpc_provide_decision.md — the-four-inventory-metrics-filter-like-lost-stock,
// the-inventory-metrics-prototype-is-accepted, a-transfer-counts-each-side-on-its-own-day,
// a-warehouse-sees-ready-value-but-a-shelf-only-units, ready-stock-is-folded-in-the-stock-changes-own-step).
//
// Read from the reports every stock change writes in its own transaction (inventory_ledgers.StockTransaction):
// `inventory_stock_daily_changes` (each day's net change per key and change type) and `inventory_door_daily_reports`
// (a restock's broken / missing, created, cancel and COD) — and Restock's transactions from
// `inventory_metric_transactions`; Return Stock its own report, `inventory_return_reports` (inventory_metric_return.go);
// Warehouse Transfer its own, `inventory_transfer_reports` (inventory_metric_transfer.go).
// Lost stock's filters and groups (Return Stock: shop and user for supplier; Warehouse Transfer: no supplier); the reader
// is Lost stock's (`warehouse_id = T OR team_id = T`, root every team's) — plus, for a WAREHOUSE, Restock's, Transfer's
// and Return Stock's value fields left unset (a-warehouse-sees-no-seller-money), never Ready stock's
// (a-warehouse-sees-ready-value-but-a-shelf-only-units) nor the courier COD (the-warehouse-sees-the-cod-it-paid).
//
// Movements (Restock, Returned stock, Warehouse Transfer, Ready stock's change) are the window's sum. Positions (Ready
// stock's on hand) are read at an EDGE: a period's last day cut by the window and never after today, the headline and an
// id row the window's last day (a-position-is-its-own-stat-type).
//
// The request checks, the sort, the page and the answer are GENERATED (inventoryv1metric — the san_analytic decisions);
// this service writes each metric's query (inventory_metric_query.go), built from the SQL in this file and each metric's
// own (inventory_metric_restock.go, _transfer.go, _return.go, _ready.go).
//
// ONGOING STOCK (analytic-gains-an-assets-category) shares all of it — the reader, the filters, the groups, the edges,
// the key-0 and dust rules and the warehouse's unset value — but reads no report: its positions come from the restocks,
// transfers and returns on the way themselves (inventory_metric_ongoing.go).

// stockMetric is one of the four, read off its proto message — its number fields, in the proto's order.
type stockMetric struct {
	desc protoreflect.MessageDescriptor
	// The value fields a warehouse reader is not given (a-warehouse-sees-no-seller-money) — the message's optional
	// fields, so they stay UNSET for it.
	hidden map[protoreflect.Name]bool
}

func newStockMetric(prototype proto.Message, hidden ...protoreflect.Name) *stockMetric {
	m := &stockMetric{
		desc:   prototype.ProtoReflect().Descriptor(),
		hidden: map[protoreflect.Name]bool{},
	}

	for _, name := range hidden {
		m.hidden[name] = true
	}

	return m
}

var (
	restockMetric = newStockMetric(&inventoryv1.InventoryRestockMetric{},
		"ordered_value", "accepted_value", "missing_value", "broken_value", "cancel_value")
	transferMetric = newStockMetric(&inventoryv1.InventoryTransferMetric{},
		"sent_value", "in_created_value", "out_accepted_value", "received_value", "missing_value", "broken_value")
	returnMetric = newStockMetric(&inventoryv1.InventoryReturnMetric{},
		"created_value", "back_value", "missing_value", "broken_value", "cancel_value")
	readyMetric   = newStockMetric(&inventoryv1.InventoryReadyMetric{})
	ongoingMetric = newStockMetric(&inventoryv1.InventoryOngoingMetric{}, "ongoing_amount")
)

// fields are the metric's number fields, in the proto's order — every column its read returns.
func (m *stockMetric) fields() []protoreflect.FieldDescriptor {
	all := m.desc.Fields()
	out := make([]protoreflect.FieldDescriptor, 0, all.Len())

	for i := range all.Len() {
		out = append(out, all.Get(i))
	}

	return out
}

// stockReader is WHO reads: Lost stock's reader (a-warehouse-sees-its-lost-amount — `warehouse_id = T OR team_id = T`,
// the root team every team's, every member of the team — every-member-reads-every-metric-of-their-team) and whether
// it is a WAREHOUSE, read off the caller's role in the scoped team (a warehouse role exists only in a warehouse team).
type stockReader struct {
	all       bool
	teamID    uint64
	warehouse bool
}

func stockReaderOf(ctx context.Context, teamID uint64) stockReader {
	return stockReader{
		all:       teamID == san_auth.RootTeamID,
		teamID:    teamID,
		warehouse: isWarehouseRole(san_auth.GetCallerRole(ctx)),
	}
}

// shows is whether the reader is given the field.
func (m *stockMetric) shows(reader stockReader, field protoreflect.Name) bool {
	return !(reader.warehouse && m.hidden[field])
}

// keyColumns names a row's dimensions in one source table — shop and user only where the source has them (Return
// Stock's report); the generated request check never hands another metric a shop or user filter.
type keyColumns struct {
	warehouse, team, product, supplier string
	shop, user                         string
}

// reportColumns is the two report tables' (and batches') own columns under an alias.
func reportColumns(alias string) keyColumns {
	return keyColumns{
		warehouse: alias + ".warehouse_id",
		team:      alias + ".team_id",
		product:   alias + ".product_id",
		supplier:  alias + ".supplier_id",
	}
}

// scopeSQL is the reader and every filter but the date range over one source, as one SQL condition with its args.
func scopeSQL(c keyColumns, reader stockReader, filters lostFilters) (string, []any) {
	conds := []string{"TRUE"}
	var args []any

	if !reader.all {
		// The warehouse it happened in, or the seller that owns it (a-warehouse-sees-its-lost-amount's reader).
		conds = append(conds, fmt.Sprintf("(%s = ? OR %s = ?)", c.warehouse, c.team))
		args = append(args, reader.teamID, reader.teamID)
	}

	for _, f := range []struct {
		col string
		id  uint64
	}{
		{c.team, filters.teamID},
		{c.warehouse, filters.warehouseID},
		{c.product, filters.productID},
		{c.supplier, filters.supplierID},
		{c.shop, filters.shopID},
		{c.user, filters.userID},
	} {
		if f.id == 0 {
			continue
		}

		if f.col == "" {
			// A filter the source has no column for: the metric does not offer it, so the generated check refused it
			// before the read — never ignored if it ever arrives.
			conds = append(conds, "FALSE")
			continue
		}

		conds = append(conds, f.col+" = ?")
		args = append(args, f.id)
	}

	return strings.Join(conds, " AND "), args
}

// dayLiteral is a day as an SQL literal. ⚠ A LITERAL, not a parameter, for the reason lostRows gives (a prepared
// statement may be planned once for any window); safe — formatted here from a parsed time, only digits and dashes.
func dayLiteral(day time.Time) string {
	return "DATE '" + day.Format(lostDateLayout) + "'"
}

// windowSQL is a day column inside the request's window, as literals.
func windowSQL(col string, filters lostFilters) string {
	return fmt.Sprintf("%s BETWEEN %s AND %s", col, dayLiteral(filters.start), dayLiteral(filters.end))
}

// readToday is the Jakarta day of the read (its clock: time.Now(), or a test's inventory_ledgers.WithNow), at UTC
// midnight like every parsed day.
func readToday(ctx context.Context) time.Time {
	now := inventory_ledgers.NowOf(ctx).In(jakarta)

	return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
}

// periodEnd is the last day of the period starting on `start`.
func periodEnd(group analytic_basev1.GroupType, start time.Time) time.Time {
	switch group {
	case analytic_basev1.GroupType_GROUP_TYPE_WEEKLY:
		return start.AddDate(0, 0, 6)
	case analytic_basev1.GroupType_GROUP_TYPE_MONTHLY:
		return start.AddDate(0, 1, -1)
	case analytic_basev1.GroupType_GROUP_TYPE_YEARLY:
		return start.AddDate(1, 0, -1)
	default:
		return start
	}
}

// earliest is the earliest of days.
func earliest(days ...time.Time) time.Time {
	return slices.MinFunc(days, func(a, b time.Time) int { return a.Compare(b) })
}

// windowEdge is where the headline and an id row read a position: the window's last day, never after today.
func windowEdge(filters lostFilters, today time.Time) time.Time {
	return earliest(filters.end, today)
}

// periodEdge is where a period's row reads a position: its last day, cut by the window, never after today.
func periodEdge(group analytic_basev1.GroupType, start time.Time, filters lostFilters, today time.Time) time.Time {
	return earliest(periodEnd(group, start), filters.end, today)
}

// edgeValues is `(key, edge)` rows as an SQL VALUES list of literals.
func edgeValues(edges map[string]time.Time) string {
	keys := make([]string, 0, len(edges))
	for k := range edges {
		keys = append(keys, k)
	}

	slices.Sort(keys)

	rows := make([]string, 0, len(keys))
	for _, k := range keys {
		day, _ := time.Parse(lostDateLayout, k)
		rows = append(rows, fmt.Sprintf("(%s, %s)", dayLiteral(day), dayLiteral(edges[k])))
	}

	return "VALUES " + strings.Join(rows, ", ")
}

// edgeBounds is the earliest and the latest edge.
func edgeBounds(edges map[string]time.Time) (time.Time, time.Time) {
	var first, last time.Time

	for _, e := range edges {
		if first.IsZero() || e.Before(first) {
			first = e
		}

		if last.IsZero() || e.After(last) {
			last = e
		}
	}

	return first, last
}

// sumsSQL sums each field's column of the rows `r` over the window, named after the field — a float8 each, as the
// figures were always read (a count is cast back to a whole number by the query, inventory_metric_query.go).
func sumsSQL(fields []protoreflect.Name) string {
	sums := make([]string, 0, len(fields))
	for _, f := range fields {
		sums = append(sums, fmt.Sprintf("COALESCE(SUM(r.%[1]s), 0)::float8 AS %[1]s", f))
	}

	return strings.Join(sums, ", ")
}

// readMovement is a movement metric's read over its rows `src` — the headline, one row; or a row per key of the
// query's group, `key` the group's own SQL (a day or an id). ONE statement.
func readMovement(q *stockQuery, src string, args []any, fields []protoreflect.Name) (string, []any) {
	if q.summary() {
		return "SELECT " + sumsSQL(fields) + " FROM (" + src + ") AS r", args
	}

	return "SELECT " + metricKey(q.group).sql + " AS key, " + sumsSQL(fields) + " FROM (" + src + ") AS r GROUP BY 1", args
}
