package inventory_v1

import (
	"fmt"
	"strings"

	"google.golang.org/protobuf/reflect/protoreflect"
)

// RESTOCK — `metrics/inventory/restock`, the owner's fourteen fields in his order
// (the-restock-metric-is-the-owners-fourteen-fields; how each reads before the accept:
// the-restock-before-the-accept-prototype-is-accepted):
//
//	created        units and their share of the restock's total (goods + shipping), on the create day; an edit's
//	               difference on the edit day; never lowered by a cancel · its transaction (+1 the create day; a
//	               warehouse change moves it on the edit day)
//	accepted       the good units a restock accept put on the racks and their landed value (the batch's price —
//	               unit-price-is-line-price-plus-costs-per-unit), the courier's COD (Terima's final figure) · its
//	               transaction — all on the accept's Jakarta day
//	missing/broken what its door found and their share of the total, on the accept day
//	cancel         units and their share of the total · its transaction, on the cancel day
//
// under the restock's warehouse, the restocking team and the line's supplier. A restock lost on the way is in no field.
// Accepted is read from the accept's `restock` change rows; the rest from the `restock` door rows each restock write adds
// in its own transaction, and the transactions from its marks (restock_metric_fold.go). A warehouse reads the counts,
// the transactions and the COD it paid, never an amount.
//
// A RECEIVED-COUNT CORRECTION counts on ITS day, signed (a-received-count-correction-counts-on-its-own-day): its
// `restock_correction` change rows move accepted (−2 units and their value for 20 → 18) and its door rows move missing
// (+2, and its amount) — the accept's day never changes.
//
// A TRANSACTION counts ONCE in each row it touches: the restock's marks under a row are summed per restock and the row
// counts the sign of each sum — 1 where the restock was created (accepted, cancelled) in the row and period, −1 where a
// warehouse change took it out, 0 where it moved in and out again. By day, team or warehouse the rows add up to the
// headline; by product or supplier a restock of two lines counts in both rows.

var restockFields = []protoreflect.Name{
	"ordered_count", "ordered_value", "created_transaction_count",
	"accepted_count", "accepted_value", "cod_amount", "accepted_transaction_count",
	"missing_count", "missing_value", "broken_count", "broken_value",
	"cancel_count", "cancel_value", "cancel_transaction_count",
}

// restockDoorFields is what Restock reads off its door rows beyond broken and missing — their amounts, and the facts
// before (and beside) the accept.
var restockDoorFields = []string{
	"missing_value", "broken_value", "ordered_count", "ordered_value", "cancel_count", "cancel_value", "cod_amount",
}

// restockMarkFields is each transaction field and the mark column it counts.
var restockMarkFields = []markField{
	{"created_transaction_count", "created"},
	{"accepted_transaction_count", "accepted"},
	{"cancel_transaction_count", "cancelled"},
}

func readRestock(q *stockQuery) (string, []any) {
	src, args := doorMovementSource("restock", "'restock', 'restock_correction'", "accepted_count", "accepted_value", q,
		restockDoorFields, restockMarkFields)

	return readMovement(q, src, args, restockFields)
}

// markField is a transaction count and the `inventory_metric_transactions` column whose marks it counts.
type markField struct {
	field  string
	column string
}

// doorMovementSource is a stock-in with a door — a restock's or a return's: its change rows (units and value, one
// change type) beside its door rows (broken, missing) of the same name, each over the window and the scope, as one row
// set aliased by the caller: day, the four dimensions, then <count>, <value>, broken_count, missing_count, each of
// `doorExtra` — door columns the change rows read as 0 (Restock's created, cancel, COD and the door's amounts) — and
// each of `marks`, the transaction counts the other rows read as 0 (marksSource). `kind` (the door source), `changeTypes`
// (the change rows' quoted type list), `doorExtra` and `marks` are constants of this file's callers, never a request's.
func doorMovementSource(
	kind, changeTypes, countColumn, valueColumn string,
	q *stockQuery,
	doorExtra []string,
	marks []markField,
) (string, []any) {
	changeScope, changeArgs := scopeSQL(reportColumns("c"), q.reader, q.filters)
	doorScope, doorArgs := scopeSQL(reportColumns("d"), q.reader, q.filters)

	changeExtra, doorExtraCols, noMarks := "", "", ""
	for _, col := range doorExtra {
		changeExtra += ", 0 AS " + col
		doorExtraCols += ", d." + col
	}

	for _, m := range marks {
		noMarks += ", 0::bigint AS " + m.field
	}

	sql := fmt.Sprintf(`
SELECT c.day, c.warehouse_id, c.team_id, c.product_id, c.supplier_id,
       c.change_count AS %[1]s, c.change_value AS %[2]s, 0::bigint AS broken_count, 0::bigint AS missing_count%[9]s%[11]s
FROM inventory_stock_daily_changes c
WHERE c.change_type IN (%[8]s) AND %[4]s AND %[5]s
UNION ALL
SELECT d.day, d.warehouse_id, d.team_id, d.product_id, d.supplier_id,
       0::bigint, 0::float8, d.broken_count, d.missing_count%[10]s%[11]s
FROM inventory_door_daily_reports d
WHERE d.source = '%[3]s' AND %[6]s AND %[7]s`,
		countColumn, valueColumn, kind,
		windowSQL("c.day", q.filters), changeScope,
		windowSQL("d.day", q.filters), doorScope, changeTypes,
		changeExtra, doorExtraCols, noMarks)

	args := append(changeArgs, doorArgs...)

	if len(marks) == 0 {
		return sql, args
	}

	marksSQL, marksArgs := marksSource(kind, q, 4+len(doorExtra), marks)

	return sql + "\nUNION ALL" + marksSQL, append(args, marksArgs...)
}

// marksSource is a source's transaction marks as rows of doorMovementSource's shape: every figure column before the
// marks 0 (`zeros` of them after the four dimensions), then each mark field — ONE row per restock and key of the
// query's group, its value the sign of the restock's marks there (a restock counts once in each row it touches). The
// row carries the day and the four dimensions as their least, which the outer read's key takes back unchanged: the
// group's own column (one value per row) or the period of its days (one period per row); the headline groups by the
// restock alone and reads no key.
func marksSource(kind string, q *stockQuery, zeros int, marks []markField) (string, []any) {
	scope, args := scopeSQL(reportColumns("r"), q.reader, q.filters)

	cols := strings.Repeat(", 0", zeros)

	for _, m := range marks {
		cols += fmt.Sprintf(", SIGN(SUM(r.%s))::bigint", m.column)
	}

	group := "r.ref_id"
	if !q.summary() {
		group = metricKey(q.group).sql + ", r.ref_id"
	}

	// The figure columns are typed by the first branch of the UNION; a literal 0 takes its type.
	sql := fmt.Sprintf(`
SELECT MIN(r.day), MIN(r.warehouse_id), MIN(r.team_id), MIN(r.product_id), MIN(r.supplier_id)%[1]s
FROM inventory_metric_transactions r
WHERE r.source = '%[2]s' AND %[3]s AND %[4]s
GROUP BY %[5]s`,
		cols, kind, windowSQL("r.day", q.filters), scope, group)

	return sql, args
}
