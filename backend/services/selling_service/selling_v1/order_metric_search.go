package selling_v1

import (
	"context"

	"connectrpc.com/connect"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1metric"
)

// MetricSearch RANKS the keys of one page of a report table by a field of ONE order metric — sellers, shops,
// warehouses, creators or periods (docs/business/analytic/rpc_provide.md). GENERATED
// (sellingv1metric.OrderAnalyticServiceMetrics); this service's part is the query (order_metric_query.go):
//
//   - Only keys with figures in the scope — the rows are the keys this search sends
//     (the-rows-are-the-keys-step-one-sends).
//   - ⚠ An id of 0 — a row with no creator, or none of the others recorded — is LEFT OUT of an id group, and an asked 0
//     fills nothing (MetricData): only a metric whose doc names key 0 as its own row serves one
//     (the-headline-is-the-sum-of-its-rows, owner 2026-11-30 — every other metric keeps its answers as before).
//   - A warehouse may not sort an order metric by money (a-warehouse-sees-no-seller-money): a sort that would rank by
//     figures it is not shown is refused. Warehouse Fee's amount it is shown, and may sort by
//     (a-warehouse-sees-its-own-fee-amount); Order status moves has only counts, each sortable by every reader.
//   - Order status moves ranks by ONE of its counts, and lists every key with any move in the scope.
//   - No total: it reads limit + 1 and says whether another page follows (a-page-says-whether-another-follows).
//
// ONE statement, after the reader's team type: the scope grouped by the key, only the sorted field summed (Select),
// ordered, a page plus one.
func (a *Analytic) MetricSearch(
	ctx context.Context,
	req *connect.Request[sellingv1.MetricSearchRequest],
) (*connect.Response[sellingv1.MetricSearchResponse], error) {
	return a.metrics().MetricSearch(ctx, req)
}

// metrics is the generated MetricSearch / MetricData over this service's queries — a fresh set per call, so the reader
// and the as-of are read once per request (orderMetricQueries).
func (a *Analytic) metrics() sellingv1metric.OrderAnalyticServiceMetrics {
	return sellingv1metric.OrderAnalyticServiceMetrics{Queries: &orderMetricQueries{a: a}}
}
