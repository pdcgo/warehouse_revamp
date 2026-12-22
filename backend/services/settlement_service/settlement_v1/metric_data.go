package settlement_v1

import (
	"context"

	"connectrpc.com/connect"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
)

// MetricData FILLS the keys a search returned with every asked settlement metric — or, grouped by SUMMARY with no
// keys, reads the headline: the same figures over the whole window (the-headline-is-the-metric-grouped-by-summary).
// GENERATED (settlementv1metric.SettlementAnalyticServiceMetrics); this service's part is the query (metric_query.go):
//
//   - The filters scope the numbers, never the keys (the-fill-step-scopes-its-numbers-by-the-filters): every asked key
//     comes back for every asked metric — never missing. An id with no row up to the window's end is zero, and so is a
//     period outside the window. A quiet period inside it carries its position.
//   - One answer per asked metric, in the asked order (one-call-answers-every-asked-metric).
//   - The movement fields are summed over the key's window; `position_to_date` is the position at its END — never a
//     sum over time (a-position-is-its-own-stat-type).
//   - `as_of_unix` is when the fold last claimed an event (a-money-metric-says-as-of-when); 0 before the first.
//
// ONE statement per asked metric (one-interface-per-metric): the headline's six fields, the breakdown's ten.
func (s *Service) MetricData(
	ctx context.Context,
	req *connect.Request[settlementv1.MetricDataRequest],
) (*connect.Response[settlementv1.MetricDataResponse], error) {
	return s.metrics().MetricData(ctx, req)
}
