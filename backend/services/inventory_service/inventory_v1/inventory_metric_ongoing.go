package inventory_v1

import (
	"fmt"
	"strings"
	"time"
)

// ONGOING STOCK — `metrics/inventory/ongoing`, Analitik's Assets ▸ Ongoing Stock
// (docs/business/analytic/rpc_provide_decision.md — analytic-gains-an-assets-category): a selling team's stock ON THE
// WAY at the end of a Jakarta day. Every figure is a POSITION at an edge (a-position-is-its-own-stat-type) — a period's
// last day cut by the window and never after today, the headline and an id row the window's last day
// (stockQuery.edges, windowEdge, periodEdge) — never a sum across periods.
//
// ONE source of on-the-way rows, a UNION ALL of three kinds; each row is one stretch of one transaction's line on the
// way: its kind and id, the warehouse it HEADS to, the seller owning it, its product and supplier (0 = none), the
// Jakarta day it started and the day it ended (none yet), and its units and value. A row is on the way at an edge day E
// when it started on or before E and had not ended by E's end.
//
//	restock   `restocks` + `restock_items`: from the create until the FIRST of accepted / cancelled / lost (LEAST over
//	          the ones set — arrived and not yet accepted still counts); ⚠ a lost box later signed for as arrived
//	          (arrived_at after lost_at — the sign keeps lost_at) is on the way AGAIN, a second stretch from the sign until
//	          the accept. Under the restock's warehouse and team, the line's product and supplier; the line's count and its
//	          total — the product page's *Dikirim* (ProductStockSummaryResponse.ongoing_value_est: Σ line totals, no
//	          shipping). ⚠ An edited ongoing restock: a past day reads it as it stands now (its lines and its warehouse).
//	transfer  `warehouse_transfers` + the out-leg's take rows: from the out-leg until the FIRST of
//	          accepted / cancelled / lost — unlike the Neraca's in transit (WarehouseTransferInTransitAsOf), which keeps
//	          a lost box — and again from a lost
//	          box's sign as arrived until the accept, as a restock. Under the RECEIVING warehouse, the transfer's team (the
//	          owner of every unit sent, so the batch's), the batch's product and supplier; the out-leg's units and value
//	          (the transfer's total).
//	return    `inventory_ongoing_returns` (00071, kept from selling's events): from the order's `return` mark until its
//	          end (the return warehouse's accept, or the parcel marked lost); a row whose mark has not arrived counts
//	          nowhere. Under the row's return warehouse and ordering team; the take's own `batch_logs` NETTED per batch
//	          (00066's netting — a rolled-back take nets to nothing) and negated, under each batch's product and supplier:
//	          the batch price the order took. ⚠ Inventory records no markup at the take, so a borrowed line reads its
//	          lender's batch price without it, under the product the order took (it is relabelled only at the accept).
//
// ongoing_transaction_count is the DISTINCT (kind, id) on the way per key — a transaction counts once in each row it
// touches, so by product, supplier or warehouse the rows need not add up to the headline; ongoing_count the units,
// ongoing_amount the value. The reader is the stock metrics' (scopeSQL over the warehouse it heads to and the seller);
// a WAREHOUSE is not given the amount (a-warehouse-sees-no-seller-money — stockQuery.Query answers it UNSET).

// ongoingSums are the three fields over the on-the-way rows `r` on the edge.
const ongoingSums = "COUNT(DISTINCT (r.kind, r.id))::float8 AS ongoing_transaction_count, " +
	"COALESCE(SUM(r.units), 0)::float8 AS ongoing_count, " +
	"COALESCE(SUM(r.value), 0)::float8 AS ongoing_amount"

// ongoingStretch is one kind's stretch on the way, over its own tables. Every string is a constant of this file, never
// a request's.
type ongoingStretch struct {
	kind string
	// id is the transaction's id column; keys the four dimensions.
	id   string
	keys keyColumns
	// units and value are the row's figures; started and ended its timestamps (ended NULL = still on the way).
	units   string
	value   string
	started string
	ended   string
	from    string
	where   string
	// groupAndHaving nets a kind's rows (the return's take), or is empty.
	groupAndHaving string
}

// The restock's join — each line under its restock.
const ongoingRestockFrom = "restocks rs JOIN restock_items i ON i.restock_id = rs.id"

// The transfer's join — the out-leg's take rows and their batches (WarehouseTransferInTransitAsOf's).
const ongoingTransferFrom = "warehouse_transfers t " +
	"JOIN batch_logs l ON l.transaction_id = t.outbound_transaction_id AND l.change_count < 0 " +
	"JOIN batches b ON b.id = l.batch_id"

var (
	ongoingRestockKeys = keyColumns{
		warehouse: "rs.warehouse_id", team: "rs.team_id", product: "i.product_id", supplier: "COALESCE(i.supplier_id, 0)",
	}
	// A transfer's team is the transfer's own: it owns every unit sent (inventory_mutations.PostTransferOut takes only its
	// batches), so it IS the batch's — and read off the transfer, the reader's and the team filter's condition reaches the
	// transfer's own indexes before any batch row is read.
	ongoingTransferKeys = keyColumns{
		warehouse: "t.to_warehouse_id", team: "t.team_id", product: "b.product_id", supplier: "b.supplier_id",
	}
	ongoingReturnKeys = keyColumns{
		warehouse: "o.warehouse_id", team: "o.team_id", product: "b.product_id", supplier: "b.supplier_id",
	}
)

var ongoingStretches = []ongoingStretch{
	{
		// A restock, from the create until the first of accepted, cancelled or lost. A CREATED BATCH is never on the way
		// (the-selling-owner-creates-a-batch — never bought, stock only at its Terima, as the Neraca's in transit): it is
		// created at arrived and waits for its Terima on the restock lists alone. It is never given up as lost (MarkLost
		// refuses it), so the second stretch never reaches it.
		kind:    "restock",
		id:      "rs.id",
		keys:    ongoingRestockKeys,
		units:   "i.count",
		value:   "i.total",
		started: "rs.created_at",
		ended:   "LEAST(rs.accepted_at, rs.cancelled_at, rs.lost_at)",
		from:    ongoingRestockFrom,
		where:   "rs.kind <> 'create_batch'",
	},
	{
		// A lost restock signed for as arrived after all: on the way again until the accept.
		kind:    "restock",
		id:      "rs.id",
		keys:    ongoingRestockKeys,
		units:   "i.count",
		value:   "i.total",
		started: "rs.arrived_at",
		ended:   "rs.accepted_at",
		from:    ongoingRestockFrom,
		where:   "rs.lost_at IS NOT NULL AND rs.arrived_at > rs.lost_at",
	},
	{
		// A transfer, from the out-leg until the first of accepted, cancelled or lost.
		kind:    "transfer",
		id:      "t.id",
		keys:    ongoingTransferKeys,
		units:   "-l.change_count",
		value:   "-l.change_valuation",
		started: "l.created_at",
		ended:   "LEAST(t.accepted_at, t.cancelled_at, t.lost_at)",
		from:    ongoingTransferFrom,
		where:   "t.outbound_transaction_id IS NOT NULL",
	},
	{
		// A lost transfer signed for as arrived after all: on the way again until the accept.
		kind:    "transfer",
		id:      "t.id",
		keys:    ongoingTransferKeys,
		units:   "-l.change_count",
		value:   "-l.change_valuation",
		started: "t.arrived_at",
		ended:   "t.accepted_at",
		from:    ongoingTransferFrom,
		where:   "t.outbound_transaction_id IS NOT NULL AND t.lost_at IS NOT NULL AND t.arrived_at > t.lost_at",
	},
	{
		// A return, from the order's mark until its end — the take's rows netted per batch, so a rolled-back take adds
		// nothing.
		kind:    "return",
		id:      "o.order_id",
		keys:    ongoingReturnKeys,
		units:   "-SUM(l.change_count)",
		value:   "-SUM(l.change_valuation)",
		started: "o.marked_at",
		ended:   "o.ended_at",
		from: "inventory_ongoing_returns o " +
			"JOIN batch_logs l ON l.transaction_id = o.take_transaction_id " +
			"JOIN batches b ON b.id = l.batch_id",
		where: "o.marked_at IS NOT NULL",
		groupAndHaving: "GROUP BY o.order_id, o.warehouse_id, o.team_id, l.batch_id, b.product_id, b.supplier_id, " +
			"o.marked_at, o.ended_at HAVING SUM(l.change_count) < 0",
	},
}

// sql is the stretch's rows that may be on the way between the edges `first` and `last` (started by the last edge's
// end, not ended before the first edge's end), narrowed to the reader and the filters.
func (s ongoingStretch) sql(q *stockQuery, first, last time.Time) (string, []any) {
	scope, args := scopeSQL(s.keys, q.reader, q.filters)

	return fmt.Sprintf(`
SELECT '%[1]s' AS kind, %[2]s AS id, %[3]s AS warehouse_id, %[4]s AS team_id, %[5]s AS product_id, %[6]s AS supplier_id,
       (%[7]s AT TIME ZONE 'Asia/Jakarta')::date AS start_day,
       (%[8]s AT TIME ZONE 'Asia/Jakarta')::date AS end_day,
       %[9]s AS units, %[10]s AS value
FROM %[11]s
WHERE %[12]s
  AND %[7]s < (%[13]s + 1)::timestamp AT TIME ZONE 'Asia/Jakarta'
  AND (%[8]s IS NULL OR %[8]s >= (%[14]s + 1)::timestamp AT TIME ZONE 'Asia/Jakarta')
  AND %[15]s
%[16]s`,
		s.kind, s.id, s.keys.warehouse, s.keys.team, s.keys.product, s.keys.supplier,
		s.started, s.ended, s.units, s.value, s.from, s.where,
		dayLiteral(last), dayLiteral(first), scope, s.groupAndHaving), args
}

// ongoingSource is every kind's stretches that may be on the way between `first` and `last`, as one row set.
func ongoingSource(q *stockQuery, first, last time.Time) (string, []any) {
	parts := make([]string, 0, len(ongoingStretches))
	var args []any

	for _, s := range ongoingStretches {
		sql, sArgs := s.sql(q, first, last)
		parts = append(parts, sql)
		args = append(args, sArgs...)
	}

	return strings.Join(parts, "UNION ALL"), args
}

// readOngoing is what is on the way at the edge — the window's for the headline and an id row, each period's for a time
// group (stockQuery.edges). ONE statement.
//
// The headline and an id row read the source between the edge and itself: its bounds ARE the rule — started by the
// edge's end and not ended by it — so every row it returns is on the way at the edge.
//
// A time group is read as a RUNNING SUM, not as a join of every edge to every row: each stretch once (its
// lines summed — a transaction's lines share their stretch), +1 and its figures on the day it started and −1 and its
// figures on the day it ended, summed per day; an edge's position is the days up to it. Equal to the join's rule at
// every edge (TestOngoingMetric_ATimeGroupEqualsEachDaysHeadline): a stretch is on the way at E exactly when it started
// by E and has not ended by E, and two stretches of one transaction never overlap (a lost box's second starts after the
// first ended), so the count of stretches is the DISTINCT transactions. A root year by day joined 75 000 rows to 365
// edges (27 million comparisons, ≈ 5 s); this reads each row once. The value is summed as numeric so a stretch that
// started and ended nets to exactly 0.
func readOngoing(q *stockQuery) (string, []any) {
	key := metricKey(q.group)

	if q.summary() || !key.isDay {
		edge := windowEdge(q.filters, q.today)
		src, args := ongoingSource(q, edge, edge)

		if q.summary() {
			return "SELECT " + ongoingSums + " FROM (" + src + ") AS r", args
		}

		return "SELECT " + key.sql + " AS key, " + ongoingSums + " FROM (" + src + ") AS r GROUP BY 1", args
	}

	edges := q.edges()
	if len(edges) == 0 {
		return "SELECT NULL::date AS key, 0::float8 AS ongoing_transaction_count, 0::float8 AS ongoing_count, " +
			"0::float8 AS ongoing_amount WHERE FALSE", nil
	}

	first, last := edgeBounds(edges)
	src, args := ongoingSource(q, first, last)

	return `
WITH r AS (` + src + `),
     s AS (
    SELECT r.start_day, CASE WHEN r.end_day IS NOT NULL THEN GREATEST(r.end_day, r.start_day) END AS end_day,
           SUM(r.units) AS units, SUM(r.value)::numeric AS value
    FROM r
    GROUP BY r.kind, r.id, r.start_day, r.end_day
),
     d AS (
    SELECT m.day, SUM(m.n) AS n, SUM(m.units) AS units, SUM(m.value) AS value
    FROM (
        SELECT s.start_day AS day, 1 AS n, s.units, s.value FROM s
        UNION ALL
        SELECT s.end_day, -1, -s.units, -s.value FROM s WHERE s.end_day IS NOT NULL
    ) AS m
    GROUP BY m.day
),
     e(key, edge) AS (` + edgeValues(edges) + `)
SELECT x.key,
       COALESCE(x.n, 0)::float8 AS ongoing_transaction_count,
       COALESCE(x.units, 0)::float8 AS ongoing_count,
       COALESCE(x.value, 0)::float8 AS ongoing_amount
FROM (
    SELECT u.key, u.is_edge,
           SUM(u.n) OVER w AS n, SUM(u.units) OVER w AS units, SUM(u.value) OVER w AS value
    FROM (
        SELECT NULL::date AS key, d.day, 0 AS is_edge, d.n, d.units, d.value FROM d
        UNION ALL
        SELECT e.key, e.edge, 1, 0, 0, 0 FROM e
    ) AS u
    WINDOW w AS (ORDER BY u.day, u.is_edge ROWS UNBOUNDED PRECEDING)
) AS x
WHERE x.is_edge = 1`, args
}
