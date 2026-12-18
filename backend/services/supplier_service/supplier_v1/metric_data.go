package supplier_v1

import (
	"context"

	"connectrpc.com/connect"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
)

// MetricData FILLS the keys a search returned with `metrics/suppliers` — or, grouped by SUMMARY with no keys, reads the
// headline: the same figures over the whole scope (the-headline-is-the-metric-grouped-by-summary). GENERATED
// (supplierv1metric.SupplierAnalyticServiceMetrics); this service's part is the query (metric_query.go):
//
//   - The filters scope the numbers, never the keys (the-fill-step-scopes-its-numbers-by-the-filters): every asked key
//     comes back, one with nothing in the scope all zero — never missing (the-rows-are-the-keys-step-one-sends). An
//     asked 0 matches nothing (the-headline-is-the-sum-of-its-rows, owner 2026-11-30): it comes back all zero.
//   - A period's key is its first day — the Monday of a week, the 1st of a month, 1 January.
//   - One answer per asked metric (one-call-answers-every-asked-metric); this service has one.
//   - `as_of_unix` is when this service last folded an event (a-money-metric-says-as-of-when); 0 before the first.
//
// ONE statement: the restock report's and Penjualan's, each grouped (or summed) on its own, side by side.
func (s *Service) MetricData(
	ctx context.Context,
	req *connect.Request[supplierv1.MetricDataRequest],
) (*connect.Response[supplierv1.MetricDataResponse], error) {
	return s.metrics().MetricData(ctx, req)
}
