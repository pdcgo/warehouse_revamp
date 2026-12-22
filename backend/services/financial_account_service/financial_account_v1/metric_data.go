package financial_account_v1

import (
	"context"

	"connectrpc.com/connect"

	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
)

// MetricData FILLS the keys a search returned with every asked Finance metric — or, grouped by SUMMARY with no keys,
// reads the headline: the same figures over the whole window (the-headline-is-the-metric-grouped-by-summary).
// GENERATED (financial_accountv1metric.FinancialAccountAnalyticServiceMetrics); this service's part is the query
// (metric_query.go):
//
//   - The filters scope the numbers, never the keys (the-fill-step-scopes-its-numbers-by-the-filters): every asked key
//     comes back for every asked metric. An id with nothing up to the window's end is zero, and so is a period outside
//     the window. A quiet period or a quiet account carries its balance.
//   - `opening_balance` and `closing_balance` are POSITIONS (a-position-is-its-own-stat-type) — read as one running sum
//     (the-balance-series-is-a-running-sum), never summed over periods. The headline's are the window's two edges.
//   - One answer per asked metric, in the asked order (one-call-answers-every-asked-metric), each through its own query
//     (one-interface-per-metric).
//   - `as_of_unix` is the read's own time: the daily rows are written in the log row's own transaction.
func (s *Service) MetricData(
	ctx context.Context,
	req *connect.Request[financial_accountv1.MetricDataRequest],
) (*connect.Response[financial_accountv1.MetricDataResponse], error) {
	return s.metrics().MetricData(ctx, req)
}
