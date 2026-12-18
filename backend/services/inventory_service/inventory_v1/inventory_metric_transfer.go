package inventory_v1

import (
	"fmt"
	"time"

	"google.golang.org/protobuf/reflect/protoreflect"
)

// TRANSFER — `metrics/inventory/transfer`, each side on its own day (a-transfer-counts-each-side-on-its-own-day):
//
//	sent        the out-leg's `transfer_out` change rows, negated — under the SENDING warehouse on the create day; a
//	            cancel's reversal (the same type, sign flipped) takes it back on the cancel day
//	received    the in-leg's `transfer_in` change rows — the good units, under the RECEIVING warehouse on the accept day —
//	            and a received-count correction's `transfer_correction` rows on ITS day, signed
//	            (a-received-count-correction-counts-on-its-own-day)
//	in transit  a POSITION under the RECEIVING warehouse: the out-leg's units and value of every transfer created on or
//	            before the edge and neither accepted nor cancelled by it (the-transfer-is-where-goods-in-transit-are) —
//	            every day from the create to the day before the accept. Read live from `warehouse_transfers` and the
//	            out-leg's log rows: transfers are few, and the create, the accept and the cancel each stamp their stock
//	            transaction's time, so the days agree with sent and received. ⚠ A box set LOST stays in transit — no
//	            ledger moves at a loss, the units are still the transfer's — until it turns up and is accepted.
//
// Two rows per transfer, one per side, so the warehouse filter matches either side and by warehouse each warehouse
// shows its own. A warehouse reads the units only.

var transferMoveFields = []protoreflect.Name{"sent_count", "sent_value", "received_count", "received_value"}

// readTransfer is the movements beside in transit — ONE statement: the headline, the window's movements beside in
// transit at its edge; or a row per key, the two reads' rows of a key added together (each read's own fields, the
// other's 0), so a key is any key with a movement or something in transit.
func readTransfer(q *stockQuery) (string, []any) {
	scope, scopeArgs := scopeSQL(reportColumns("c"), q.reader, q.filters)

	src := `
SELECT c.day, c.warehouse_id, c.team_id, c.product_id, c.supplier_id,
       CASE WHEN c.change_type = 'transfer_out' THEN -c.change_count ELSE 0 END AS sent_count,
       CASE WHEN c.change_type = 'transfer_out' THEN -c.change_value ELSE 0 END AS sent_value,
       CASE WHEN c.change_type IN ('transfer_in', 'transfer_correction') THEN c.change_count ELSE 0 END AS received_count,
       CASE WHEN c.change_type IN ('transfer_in', 'transfer_correction') THEN c.change_value ELSE 0 END AS received_value
FROM inventory_stock_daily_changes c
WHERE c.change_type IN ('transfer_out', 'transfer_in', 'transfer_correction') AND ` + windowSQL("c.day", q.filters) + ` AND ` + scope

	moves, moveArgs := readMovement(q, src, scopeArgs, transferMoveFields)
	transit, transitArgs := readTransit(q)

	args := make([]any, 0, len(moveArgs)+len(transitArgs))
	args = append(args, moveArgs...)
	args = append(args, transitArgs...)

	if q.summary() {
		return `
SELECT m.sent_count, m.sent_value, m.received_count, m.received_value, t.in_transit_count, t.in_transit_value
FROM (` + moves + `) AS m CROSS JOIN (` + transit + `) AS t`, args
	}

	return `
SELECT u.key,
       SUM(u.sent_count) AS sent_count, SUM(u.sent_value) AS sent_value,
       SUM(u.received_count) AS received_count, SUM(u.received_value) AS received_value,
       SUM(u.in_transit_count) AS in_transit_count, SUM(u.in_transit_value) AS in_transit_value
FROM (
    SELECT m.key, m.sent_count, m.sent_value, m.received_count, m.received_value,
           0::float8 AS in_transit_count, 0::float8 AS in_transit_value
    FROM (` + moves + `) AS m
    UNION ALL
    SELECT t.key, 0::float8, 0::float8, 0::float8, 0::float8, t.in_transit_count, t.in_transit_value
    FROM (` + transit + `) AS t
) AS u
GROUP BY u.key`, args
}

// transitSource is every out-leg take row of a transfer that may be in transit between `first` and `last` (created by
// the last edge, not ended before the first): the RECEIVING warehouse, the batch's owner, product and supplier, the day
// the units left, the day the transfer ended (accepted or cancelled; none yet), and the units and value on the road.
func transitSource(q *stockQuery, first, last time.Time) (string, []any) {
	scope, args := scopeSQL(keyColumns{
		warehouse: "t.to_warehouse_id", team: "b.team_id", product: "b.product_id", supplier: "b.supplier_id",
	}, q.reader, q.filters)

	ended := "COALESCE(t.accepted_at, t.cancelled_at)"

	sql := fmt.Sprintf(`
SELECT t.to_warehouse_id AS warehouse_id, b.team_id, b.product_id, b.supplier_id,
       (l.created_at AT TIME ZONE 'Asia/Jakarta')::date AS start_day,
       (%[1]s AT TIME ZONE 'Asia/Jakarta')::date AS end_day,
       -l.change_count AS in_transit_count, -l.change_valuation AS in_transit_value
FROM warehouse_transfers t
JOIN batch_logs l ON l.transaction_id = t.outbound_transaction_id AND l.change_count < 0
JOIN batches b ON b.id = l.batch_id
WHERE t.outbound_transaction_id IS NOT NULL
  AND l.created_at < (%[2]s + 1)::timestamp AT TIME ZONE 'Asia/Jakarta'
  AND (%[1]s IS NULL OR %[1]s >= (%[3]s + 1)::timestamp AT TIME ZONE 'Asia/Jakarta')
  AND %[4]s`, ended, dayLiteral(last), dayLiteral(first), scope)

	return sql, args
}

// readTransit is in transit at the edge — the window's for the headline and an id row, each period's for a time group
// (stockQuery.edges).
func readTransit(q *stockQuery) (string, []any) {
	sums := "COALESCE(SUM(r.in_transit_count), 0)::float8 AS in_transit_count, " +
		"COALESCE(SUM(r.in_transit_value), 0)::float8 AS in_transit_value"

	key := metricKey(q.group)

	if q.summary() || !key.isDay {
		edge := windowEdge(q.filters, q.today)
		src, args := transitSource(q, edge, edge)
		at := fmt.Sprintf("r.start_day <= %[1]s AND (r.end_day IS NULL OR r.end_day > %[1]s)", dayLiteral(edge))

		if q.summary() {
			return "SELECT " + sums + " FROM (" + src + ") AS r WHERE " + at, args
		}

		return "SELECT " + key.sql + " AS key, " + sums + " FROM (" + src + ") AS r WHERE " + at + " GROUP BY 1", args
	}

	edges := q.edges()
	if len(edges) == 0 {
		return "SELECT NULL::date AS key, 0::float8 AS in_transit_count, 0::float8 AS in_transit_value WHERE FALSE", nil
	}

	first, last := edgeBounds(edges)
	src, args := transitSource(q, first, last)

	return `
WITH r AS (` + src + `),
     e(key, edge) AS (` + edgeValues(edges) + `)
SELECT e.key AS key, ` + sums + `
FROM e
JOIN r ON r.start_day <= e.edge AND (r.end_day IS NULL OR r.end_day > e.edge)
GROUP BY e.key`, args
}
