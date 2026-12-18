package expense_v1

import (
	"context"

	"connectrpc.com/connect"

	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
)

// MetricData FILLS the keys a search returned with Ads expense and/or Expenses — or, grouped by SUMMARY with no keys,
// reads the headline: the same figures over the whole scope (the-headline-is-the-metric-grouped-by-summary). GENERATED
// (expensev1metric.ExpenseAnalyticServiceMetrics); this service's part is the query (metric_query.go):
//
//   - The filters scope the numbers, never the keys (the-fill-step-scopes-its-numbers-by-the-filters): every asked key
//     comes back, one with nothing all zero — never missing.
//   - THE HEADLINE EQUALS THE ROWS (the-expense-prototype-is-accepted, the-headline-is-the-sum-of-its-rows): `rows_group`
//     names the table's group, and under an id group the headline counts only the entries that group has a key for — by
//     Seller only sellers' expenses, by Warehouse only warehouses'; by Shop every ad, those naming no shop being key 0's
//     row (zeroIsARow). Unset, or a time group, every expense the reader can see.
//   - Key 0 is filled only where it is a row (by Shop: exactly the ads naming no shop, never in a real shop's row);
//     under any other id group an asked 0 matches nothing and comes back all zero — never every expense.
//   - A correction counts on the day it was made, for who made it (an-expense-correction-counts-on-the-day-it-is-made,
//     an-expense-correction-counts-for-who-made-it) — the report holds it there; this read only sums.
//   - `as_of_unix` is the read's own time: the report is written in the expense's own transaction, so it never lags.
//
// ONE statement per asked metric (one-interface-per-metric): Ads expense the ADS rows' `amount`, Expenses its thirty-one
// sums — the kinds, the total, money in, capital and every type — grouped by the key (or not at all, for the headline),
// in two steps (metricGrouped).
func (s *Service) MetricData(
	ctx context.Context,
	req *connect.Request[expensev1.MetricDataRequest],
) (*connect.Response[expensev1.MetricDataResponse], error) {
	return s.metrics().MetricData(ctx, req)
}
