package inventory_v1

import (
	"context"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1metric"
)

// MetricSearch RANKS the keys of one page of an inventory table — products, suppliers, sellers, warehouses or periods —
// by a field of ONE of inventory's five metrics: Lost stock, Restock, Transfer, Returned stock, Ready stock
// (docs/business/analytic/rpc_provide.md). GENERATED (inventoryv1metric.InventoryAnalyticServiceMetrics); this
// service's part is the query (inventory_metric_query.go):
//
//   - Only keys with figures in the scope (the-rows-are-the-keys-step-one-sends): Lost stock's keys are those with a
//     loss; the other four's every key with ANY figure past dust (4 places) — whichever field is sorted.
//   - ⚠ Supplier 0 — a batch naming no supplier — is LEFT OUT of an id group, and an asked 0 fills nothing: only a
//     metric whose doc names key 0 as its own row serves one (the-headline-is-the-sum-of-its-rows, owner 2026-11-30 —
//     every other metric keeps its answers as before). Its units still count in every other group and in the headline.
//   - A position's time group ranks only the periods begun by today — never one still to come.
//   - A warehouse may not sort Restock, Transfer or Returned stock by a value it is not shown
//     (a-warehouse-sees-no-seller-money) — refused; Lost stock's amount and Ready stock's value it may
//     (a-warehouse-sees-its-lost-amount, a-warehouse-sees-ready-value-but-a-shelf-only-units).
//   - No total: it reads limit + 1 and says whether another page follows (a-page-says-whether-another-follows).
//
// ONE statement: the metric's query grouped by the key, ordered by the sorted field, a page plus one.
func (s *Service) MetricSearch(
	ctx context.Context,
	req *connect.Request[inventoryv1.MetricSearchRequest],
) (*connect.Response[inventoryv1.MetricSearchResponse], error) {
	return s.metrics().MetricSearch(ctx, req)
}

// metrics is the generated MetricSearch / MetricData over this service's queries.
func (s *Service) metrics() inventoryv1metric.InventoryAnalyticServiceMetrics {
	return inventoryv1metric.InventoryAnalyticServiceMetrics{Queries: inventoryMetricQueries{s: s}}
}
