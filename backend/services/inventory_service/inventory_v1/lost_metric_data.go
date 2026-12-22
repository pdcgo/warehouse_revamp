package inventory_v1

import (
	"context"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// MetricData FILLS the keys a search returned with every asked inventory metric — or, grouped by SUMMARY with no keys,
// reads the headline: the same figures over the whole scope (the-headline-is-the-metric-grouped-by-summary). GENERATED
// (inventoryv1metric.InventoryAnalyticServiceMetrics); this service's part is the query (inventory_metric_query.go):
//
//   - The filters scope the numbers, never the keys (the-fill-step-scopes-its-numbers-by-the-filters): every asked key
//     comes back for every asked metric, one with nothing all zero — never missing. An asked 0 matches nothing
//     (the-headline-is-the-sum-of-its-rows, owner 2026-11-30): it comes back all zero.
//   - A position is read at its period's last day, cut by the window and never after today: a period after today —
//     the screen asks the whole window's — reads today's position (a-position-is-its-own-stat-type).
//   - A warehouse's Restock, Transfer and Returned stock values are UNSET, never 0 (a-warehouse-sees-no-seller-money) —
//     on a key with nothing too; a seller's are SET, at 0 on a key with nothing (ZeroFilled). Lost stock's amount,
//     Ready stock's value and Restock's COD are every reader's.
//   - One answer per asked metric, in the asked order (one-call-answers-every-asked-metric).
//   - `as_of_unix` is the read's own time: every report is written in its stock change's own transaction, so it never
//     lags.
//
// ONE statement per asked metric (one-interface-per-metric): the metric's rows grouped by the key (or not at all, for
// the headline), the asked keys picked out.
func (s *Service) MetricData(
	ctx context.Context,
	req *connect.Request[inventoryv1.MetricDataRequest],
) (*connect.Response[inventoryv1.MetricDataResponse], error) {
	return s.metrics().MetricData(ctx, req)
}
