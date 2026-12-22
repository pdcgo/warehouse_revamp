package settlement_v1

import (
	"context"

	"connectrpc.com/connect"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1/settlementv1metric"
)

// MetricSearch RANKS the keys of one page of a report table by a field of ONE settlement metric — teams, shops,
// people or periods (docs/business/analytic/rpc_provide.md). GENERATED (settlementv1metric.SettlementAnalyticServiceMetrics);
// this service's part is the query (metric_query.go):
//
//   - An id group holds every key with a row up to the window's END: a shop quiet in the window still ranks by the
//     position it carries in. A time group holds every period of the window, a quiet one included.
//   - It ranks by the SAME definition the fill answers with (measureSQL), so the order and the numbers agree. A take
//     rate ranks only the keys whose sales reach the proto's minimum; the rest follow, in key order
//     (a-rate-ranks-only-above-its-minimum-sample).
//   - A shop and a person together is refused (one-settlement-metric-reads-both-tables).
//   - No total: it reads limit + 1 and says whether another page follows (a-page-says-whether-another-follows).
//
// ONE statement: the keys' figures — only the sorted field and a rate's sample (Select) — ordered, a page plus one.
func (s *Service) MetricSearch(
	ctx context.Context,
	req *connect.Request[settlementv1.MetricSearchRequest],
) (*connect.Response[settlementv1.MetricSearchResponse], error) {
	return s.metrics().MetricSearch(ctx, req)
}

// metrics is the generated MetricSearch / MetricData over this service's queries.
func (s *Service) metrics() settlementv1metric.SettlementAnalyticServiceMetrics {
	return settlementv1metric.SettlementAnalyticServiceMetrics{Queries: settlementMetricQueries{db: s.db}}
}
