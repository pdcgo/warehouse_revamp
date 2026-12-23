package inventory_v1

import (
	"fmt"
	"strings"

	"google.golang.org/protobuf/reflect/protoreflect"
)

// RETURN STOCK — `metrics/inventory/return`, Analitik's Return Stock (Stok retur), the owner's fourteen fields in his
// order (docs/business/analytic/rpc_provide_decision.md — return-stock-is-the-owners-fourteen-fields):
//
//	created         the units the order took and their batch price, on the day the order is marked `return` — never
//	                lowered later · its transaction (+1 that day)
//	accepted        the sound units back on the shelf at the price the order took them at (the markup paid on a
//	                borrowed line, under the own product it comes back as), the courier's ask at the door (the
//	                accepted COD) · its transaction — the accept day
//	missing/broken  what the door found, the same price, the accept day
//	cancel          a return that never arrives (`return → lost`, a-return-that-never-arrives-goes-lost): the units and
//	                their batch price · its transaction, on the day it is marked
//
// under the ordering team, the order's shop and its creator (a-metrics-user-is-the-orders-creator); created and cancel
// under the return warehouse, the door's figures under the accepting one. No supplier (the owner's B).
//
// Read from ONE report, `inventory_return_reports` — a row per return (its take), day, warehouse and product, written by
// the accept in its stock transaction and by selling's events (return_metric_fold.go). A TRANSACTION counts once in each
// row it touches — the DISTINCT returns with the mark in the row: by day, team, shop, user or warehouse the rows add up to
// the headline; by product a return of two products counts in both rows (as Restock's). A warehouse reads the counts,
// the transactions and the COD it paid, never an amount (stockQuery.Query answers them UNSET).

var returnFields = []protoreflect.Name{
	"created_count", "created_value", "created_transaction_count",
	"back_count", "back_value", "accepted_cod_amount", "accepted_transaction_count",
	"missing_count", "missing_value", "broken_count", "broken_value",
	"cancel_count", "cancel_value", "cancel_transaction_count",
}

// returnReportKeys are the report's own dimension columns — shop and user where the stock reports have a supplier.
var returnReportKeys = keyColumns{
	warehouse: "r.warehouse_id",
	team:      "r.team_id",
	product:   "r.product_id",
	shop:      "r.shop_id",
	user:      "r.user_id",
}

// returnSums are the fourteen over the report rows `r`, each named after its field — a float8 each, as every stock
// metric's figures are read (the query casts a count back to a whole number).
var returnSums = strings.Join([]string{
	"COALESCE(SUM(r.created_count), 0)::float8 AS created_count",
	"COALESCE(SUM(r.created_value), 0)::float8 AS created_value",
	"COUNT(DISTINCT r.take_transaction_id) FILTER (WHERE r.created > 0)::float8 AS created_transaction_count",
	"COALESCE(SUM(r.accepted_count), 0)::float8 AS back_count",
	"COALESCE(SUM(r.accepted_value), 0)::float8 AS back_value",
	"COALESCE(SUM(r.cod_amount), 0)::float8 AS accepted_cod_amount",
	"COUNT(DISTINCT r.take_transaction_id) FILTER (WHERE r.accepted > 0)::float8 AS accepted_transaction_count",
	"COALESCE(SUM(r.missing_count), 0)::float8 AS missing_count",
	"COALESCE(SUM(r.missing_value), 0)::float8 AS missing_value",
	"COALESCE(SUM(r.broken_count), 0)::float8 AS broken_count",
	"COALESCE(SUM(r.broken_value), 0)::float8 AS broken_value",
	"COALESCE(SUM(r.cancel_count), 0)::float8 AS cancel_count",
	"COALESCE(SUM(r.cancel_value), 0)::float8 AS cancel_value",
	"COUNT(DISTINCT r.take_transaction_id) FILTER (WHERE r.cancelled > 0)::float8 AS cancel_transaction_count",
}, ", ")

// readReturn is Return Stock over the window and the scope — the headline, one row; or a row per key of the query's
// group. ONE statement over one table.
func readReturn(q *stockQuery) (string, []any) {
	scope, args := scopeSQL(returnReportKeys, q.reader, q.filters)

	from := fmt.Sprintf("FROM inventory_return_reports r WHERE %s AND %s", windowSQL("r.day", q.filters), scope)

	if q.summary() {
		return "SELECT " + returnSums + " " + from, args
	}

	return "SELECT " + metricKey(q.group).sql + " AS key, " + returnSums + " " + from + " GROUP BY 1", args
}
