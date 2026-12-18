package selling_v1

import (
	"context"

	"connectrpc.com/connect"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
)

// MetricData FILLS the keys a search returned with every asked order metric — or, grouped by SUMMARY with no keys,
// reads the headline: the same figures over the whole scope (the-headline-is-the-metric-grouped-by-summary). GENERATED
// (sellingv1metric.OrderAnalyticServiceMetrics); this service's part is the query (order_metric_query.go):
//
//   - The filters scope the numbers, never the keys (the-fill-step-scopes-its-numbers-by-the-filters): every asked key
//     comes back for every asked metric, one with nothing in the scope all zero — never missing. An asked 0 matches
//     nothing (the-headline-is-the-sum-of-its-rows, owner 2026-11-30): it comes back all zero.
//   - One answer per asked metric, in the asked order (one-call-answers-every-asked-metric).
//   - A warehouse's money fields on an order metric are UNSET, never 0 (a-warehouse-sees-no-seller-money) — on a key
//     with nothing too; a seller's are SET, at 0 on a key with nothing (ZeroFilled). Warehouse Fee's amount is set for
//     a warehouse (a-warehouse-sees-its-own-fee-amount). Order status moves is counts only, every one set for a
//     warehouse.
//   - Order status moves reads one report value per count (ordersMovesMetric).
//   - `as_of_unix` is when the fold last claimed an event (a-money-metric-says-as-of-when); 0 before the first.
//
// ONE statement per asked metric (one-interface-per-metric), after the reader's team type: the metric's report rows
// grouped by the key (or not at all, for the headline), the asked keys picked out.
func (a *Analytic) MetricData(
	ctx context.Context,
	req *connect.Request[sellingv1.MetricDataRequest],
) (*connect.Response[sellingv1.MetricDataResponse], error) {
	return a.metrics().MetricData(ctx, req)
}
