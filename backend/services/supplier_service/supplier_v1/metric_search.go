package supplier_v1

import (
	"context"

	"connectrpc.com/connect"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1/supplierv1metric"
)

// MetricSearch RANKS the keys of one page of a report table by a field of `metrics/suppliers` — suppliers for the
// Supplier Report, products for the Statistics tab's By Product, or periods
// (docs/business/analytic/rpc_provide.md, the-pattern-replaces-the-shipped-analytics). GENERATED
// (supplierv1metric.SupplierAnalyticServiceMetrics); this service's part is the query (metric_query.go):
//
//   - Only keys with figures in the scope — a row in either report — are the rows this search sends
//     (the-rows-are-the-keys-step-one-sends).
//   - Any team may read any supplier's figures, a deleted supplier's too (every-selling-team-sees-every-teams-figures,
//     a-deleted-supplier-is-kept-for-its-figures) — so nothing here checks a supplier exists.
//   - The broken rate ranks only the keys with the proto's minimum of units; the rest follow, in key order
//     (a-rate-ranks-only-above-its-minimum-sample).
//   - No total: it reads limit + 1 and says whether another page follows (a-page-says-whether-another-follows).
//
// ONE statement: each report grouped by the key, the two grouped reads summed per key — only the sorted field (Select)
// — ordered, a page plus one.
func (s *Service) MetricSearch(
	ctx context.Context,
	req *connect.Request[supplierv1.MetricSearchRequest],
) (*connect.Response[supplierv1.MetricSearchResponse], error) {
	return s.metrics().MetricSearch(ctx, req)
}

// metrics is the generated MetricSearch / MetricData over this service's query.
func (s *Service) metrics() supplierv1metric.SupplierAnalyticServiceMetrics {
	return supplierv1metric.SupplierAnalyticServiceMetrics{Queries: supplierMetricQueries{db: s.db}}
}
