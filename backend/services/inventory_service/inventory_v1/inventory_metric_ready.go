package inventory_v1

import (
	"fmt"
	"time"

	"google.golang.org/protobuf/reflect/protoreflect"
)

// READY STOCK — `metrics/inventory/ready` (the-inventory-metrics-prototype-is-accepted,
// ready-stock-is-folded-in-the-stock-changes-own-step): units on hand and their value at the end of a Jakarta day —
// POSITIONS (a-position-is-its-own-stat-type), under the warehouse where they sit, the batch's owner and supplier. Every
// reader reads both, a warehouse included (a-warehouse-sees-ready-value-but-a-shelf-only-units).
//
// READ BACKWARDS FROM TODAY: position(edge, key) = Σ batches now (key) − Σ changes (key, day > edge). A window ending
// today reads the batches alone; a time series is one pass over the changes after its earliest edge. Never forwards
// from the start of time (the-balance-series-is-a-running-sum). Every stock writer folds its change rows in its own
// transaction (inventory_ledgers.StockTransaction), so the subtraction is exact; the migration replayed the ledger's
// changes before the build, so a past edge is exact too.
//
// THE CHANGE (ready-stock-moves-to-assets-with-its-change): the position at a period's END minus at its START — Σ the
// change rows of its days, from its first day (cut by the window's start) through its edge (the position's own edge:
// cut by the window's end, never after today). A MOVEMENT: it adds up over periods, a month's change is the sum of its
// days'. Every stock writer's change rows count — a revaluation's too, which moves the value and no unit
// (inventory_ledgers.Revalue: change_count 0, change_value Δ × the units left, on the day it is made). Every reader is
// given it, a warehouse included, as the position (a-warehouse-sees-ready-value-but-a-shelf-only-units). Read in the
// position's own statement, from the same change rows.

var readyFields = []protoreflect.Name{"on_hand_count", "on_hand_value", "change_count", "change_amount"}

func readReady(q *stockQuery) (string, []any) {
	batchScope, batchArgs := scopeSQL(reportColumns("b"), q.reader, q.filters)
	changeScope, changeArgs := scopeSQL(reportColumns("c"), q.reader, q.filters)

	args := make([]any, 0, len(batchArgs)+len(changeArgs))
	args = append(args, batchArgs...)
	args = append(args, changeArgs...)

	if q.summary() || !metricKey(q.group).isDay {
		edge := windowEdge(q.filters, q.today)
		// The change rows from the window's first day on: those after the edge take today's batches back to it, those
		// from the window's start through the edge are its change. A window starting after its edge (after today)
		// changes nothing: only the rows after the edge are read.
		from := earliest(q.filters.start, edge.AddDate(0, 0, 1))

		// Today's batches with units (an emptied batch is worth exactly 0 — an-emptying-take-takes-all-the-value), less
		// every change after the edge; and the window's changes through the edge — a key's rows from both sides,
		// summed per key.
		src := fmt.Sprintf(`
SELECT b.warehouse_id, b.team_id, b.product_id, b.supplier_id,
       b.stock_count AS on_hand_count, b.stock_valuation AS on_hand_value, 0 AS change_count, 0 AS change_amount
FROM batches b
WHERE b.stock_count > 0 AND %[1]s
UNION ALL
SELECT c.warehouse_id, c.team_id, c.product_id, c.supplier_id,
       CASE WHEN c.day > %[2]s THEN -c.change_count ELSE 0 END,
       CASE WHEN c.day > %[2]s THEN -c.change_value ELSE 0 END,
       CASE WHEN c.day > %[2]s THEN 0 ELSE c.change_count END,
       CASE WHEN c.day > %[2]s THEN 0 ELSE c.change_value END
FROM inventory_stock_daily_changes c
WHERE c.day >= %[3]s AND %[4]s`, batchScope, dayLiteral(edge), dayLiteral(from), changeScope)

		return readMovement(q, src, args, readyFields)
	}

	edges := q.edges()
	if len(edges) == 0 {
		return "SELECT NULL::date AS key, 0::float8 AS on_hand_count, 0::float8 AS on_hand_value, " +
			"0::float8 AS change_count, 0::float8 AS change_amount WHERE FALSE", nil
	}

	first, _ := edgeBounds(edges)
	start := dayLiteral(q.filters.start)

	// One total of today's batches, the day's net changes from the earliest period's start (readyFrom), and per period
	// today's total less the changes after its own edge, and its change — its days' from its start (cut by the
	// window's) through that edge.
	return fmt.Sprintf(`
WITH now AS (
    SELECT COALESCE(SUM(b.stock_count), 0)::float8 AS units, COALESCE(SUM(b.stock_valuation), 0)::float8 AS value
    FROM batches b
    WHERE b.stock_count > 0 AND %s
),
ch AS (
    SELECT c.day, SUM(c.change_count)::float8 AS units, SUM(c.change_value)::float8 AS value
    FROM inventory_stock_daily_changes c
    WHERE c.day >= %s AND %s
    GROUP BY c.day
),
e(key, edge) AS (%s)
SELECT e.key AS key,
       now.units - COALESCE((SELECT SUM(ch.units) FROM ch WHERE ch.day > e.edge), 0) AS on_hand_count,
       now.value - COALESCE((SELECT SUM(ch.value) FROM ch WHERE ch.day > e.edge), 0) AS on_hand_value,
       COALESCE((SELECT SUM(ch.units) FROM ch WHERE ch.day BETWEEN GREATEST(e.key, %[5]s) AND e.edge), 0) AS change_count,
       COALESCE((SELECT SUM(ch.value) FROM ch WHERE ch.day BETWEEN GREATEST(e.key, %[5]s) AND e.edge), 0) AS change_amount
FROM e CROSS JOIN now`, batchScope, dayLiteral(readyFrom(edges, first, q.filters)), changeScope, edgeValues(edges), start), args
}

// readyFrom is the first day a time group's change rows are read from: the earliest period's first day cut by the
// window's start — where the earliest change begins — or the day after the earliest edge, which the positions need,
// when that comes first (a period wholly after today has its edge at today and no change).
func readyFrom(edges map[string]time.Time, first time.Time, filters lostFilters) time.Time {
	from := first.AddDate(0, 0, 1)

	for key := range edges {
		// Each a period's first day — edges() parsed it.
		start, err := time.Parse(lostDateLayout, key)
		if err != nil {
			continue
		}

		if start.Before(filters.start) {
			start = filters.start
		}

		from = earliest(from, start)
	}

	return from
}
