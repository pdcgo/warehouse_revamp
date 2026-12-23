package inventory_v1

import (
	"fmt"
	"strings"

	"google.golang.org/protobuf/reflect/protoreflect"
)

// WAREHOUSE TRANSFER — `metrics/inventory/transfer`, Analitik's Warehouse Transfer, the owner's sixteen fields in his
// order (docs/business/analytic/rpc_provide_decision.md — warehouse-transfer-is-the-owners-sixteen-fields; each side on
// its own day, a-transfer-counts-each-side-on-its-own-day):
//
//	out created   (sent_*)      under the SENDING warehouse, the create day: the units the out-leg took and the price
//	                            they left with · its transaction; a cancel takes all three back on the cancel day
//	in created                  the same, under the RECEIVING warehouse
//	out accepted                under the sender, the accept day: the good units the receiver accepted · its transaction
//	in accepted   (received_*)  the same, under the receiver
//	missing / broken            under the receiver, the accept day: the door's rows, at the price the units left with
//
// A received-count correction moves accepted (both sides) and missing on ITS day, signed
// (a-received-count-correction-counts-on-its-own-day). A transfer set lost moves nothing. Under the team owning the
// goods; no supplier.
//
// Read from ONE report, `inventory_transfer_reports` — a row per transfer, day, warehouse and product, written by the
// create, the cancel, the accept and a correction in their stock transactions (transfer_metric_fold.go). A TRANSACTION
// counts once in each row it touches: a transfer's marks in a row are summed and the row counts their SIGN — 1 where it
// was created (accepted) in the row and period, −1 where only its cancel falls, 0 where both do. By day, team or
// warehouse the rows add up to the headline; by product a transfer of two lines counts in both rows. A warehouse reads
// the counts and the transactions, never an amount (stockQuery.Query answers them UNSET).

var transferFields = []protoreflect.Name{
	"sent_count", "sent_value", "sent_transaction_count",
	"in_created_count", "in_created_value", "in_created_transaction_count",
	"out_accepted_count", "out_accepted_value", "out_accepted_transaction_count",
	"received_count", "received_value", "received_transaction_count",
	"missing_count", "missing_value", "broken_count", "broken_value",
}

// transferReportKeys are the report's own dimension columns — no supplier (the metric offers none).
var transferReportKeys = keyColumns{
	warehouse: "r.warehouse_id",
	team:      "r.team_id",
	product:   "r.product_id",
}

// transferAmounts are the twelve figures (counts and amounts) over the rows `r`, each under its field's name.
var transferAmounts = []string{
	"SUM(r.out_created_count) AS sent_count",
	"SUM(r.out_created_value) AS sent_value",
	"SUM(r.in_created_count) AS in_created_count",
	"SUM(r.in_created_value) AS in_created_value",
	"SUM(r.out_accepted_count) AS out_accepted_count",
	"SUM(r.out_accepted_value) AS out_accepted_value",
	"SUM(r.in_accepted_count) AS received_count",
	"SUM(r.in_accepted_value) AS received_value",
	"SUM(r.missing_count) AS missing_count",
	"SUM(r.missing_value) AS missing_value",
	"SUM(r.broken_count) AS broken_count",
	"SUM(r.broken_value) AS broken_value",
}

// transferMarks are the four transactions of ONE transfer over its rows `r` — the sign of each mark's sum.
var transferMarks = []string{
	"SIGN(SUM(r.out_created)) AS sent_transaction_count",
	"SIGN(SUM(r.in_created)) AS in_created_transaction_count",
	"SIGN(SUM(r.out_accepted)) AS out_accepted_transaction_count",
	"SIGN(SUM(r.in_accepted)) AS received_transaction_count",
}

var transferAmountFields = []protoreflect.Name{
	"sent_count", "sent_value", "in_created_count", "in_created_value", "out_accepted_count", "out_accepted_value",
	"received_count", "received_value", "missing_count", "missing_value", "broken_count", "broken_value",
}

var transferMarkFields = []protoreflect.Name{
	"sent_transaction_count", "in_created_transaction_count", "out_accepted_transaction_count",
	"received_transaction_count",
}

// readTransfer is Warehouse Transfer over the window and the scope — the headline, one row; or a row per key of the
// query's group. ONE statement over one table.
//
// The HEADLINE sums the figures straight off the rows and counts the transactions over a narrow per-transfer step (the
// four marks alone): summing every figure per transfer first sorted root's whole year by transfer, ≈ 7 MB on disk per
// worker (414 → ≈ 100 ms at 145 000 rows). A KEYED read sums per key and transfer, then per key.
func readTransfer(q *stockQuery) (string, []any) {
	scope, args := scopeSQL(transferReportKeys, q.reader, q.filters)

	where := fmt.Sprintf("FROM inventory_transfer_reports r WHERE %s AND %s", windowSQL("r.day", q.filters), scope)

	if q.summary() {
		return "SELECT f.*, m.* FROM (SELECT " + sumsSQL(transferAmountFields) + " FROM (SELECT " +
			strings.Join(transferAmounts, ", ") + " " + where + ") AS r) AS f CROSS JOIN (SELECT " +
			sumsSQL(transferMarkFields) + " FROM (SELECT " + strings.Join(transferMarks, ", ") + " " + where +
			" GROUP BY r.transfer_id) AS r) AS m", append(args, args...)
	}

	// The outer sums read each per-transfer column back under the field's own name (sumsSQL's `r` is the inner row).
	return "SELECT r.key, " + sumsSQL(transferFields) + " FROM (SELECT " + metricKey(q.group).sql + " AS key, " +
		strings.Join(append(append([]string{}, transferAmounts...), transferMarks...), ", ") + " " + where +
		" GROUP BY 1, r.transfer_id) AS r GROUP BY 1", args
}
