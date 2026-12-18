package expense_v1

import (
	"context"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1/expensev1metric"
)

// MetricSearch RANKS the keys of one page of an Ads expense or Expenses table — shops, sellers, warehouses, people or
// periods — by one field of the sorted metric (docs/business/analytic/rpc_provide.md). GENERATED
// (expensev1metric.ExpenseAnalyticServiceMetrics); this service's part is the query (metric_query.go):
//
//   - Only keys with an entry in the scope (the-rows-are-the-keys-step-one-sends): Ads expense's keys are the ads'
//     own, Expenses' every typed kind's. A key whose entries net to 0 (an expense and its cancel) is still a row.
//   - Seller ranks selling teams, Warehouse warehouse teams (the-warehouse-is-its-own-group): a warehouse team's
//     expense is no Seller key, and the root team's neither. Id 0 — no seller, no warehouse, no known person — is never
//     a key; but by SHOP the ads naming no shop are key 0, a row of their own (zeroIsARow).
//   - No total: it reads limit + 1 and says whether another page follows (a-page-says-whether-another-follows).
//
// ONE statement: the scope grouped by the key, only the sorted field summed (Select), ordered, a page plus one.
func (s *Service) MetricSearch(
	ctx context.Context,
	req *connect.Request[expensev1.MetricSearchRequest],
) (*connect.Response[expensev1.MetricSearchResponse], error) {
	return s.metrics().MetricSearch(ctx, req)
}

// metrics is the generated MetricSearch / MetricData over this service's queries.
func (s *Service) metrics() expensev1metric.ExpenseAnalyticServiceMetrics {
	return expensev1metric.ExpenseAnalyticServiceMetrics{Queries: expenseMetricQueries{db: s.db}}
}

// zeroIsARow reports whether id 0 is a row of its own under `group` — KEY 0 IS A GROUP'S OWN ROW FOR "NONE"
// (the-headline-is-the-sum-of-its-rows, owner 2026-11-30; an-expense-names-a-shop-only-for-ads): by SHOP the ads naming
// no shop — an Iklan marketplace sent without one, every Konten · endorse — are key 0, the screen's *Tanpa toko*, ranked,
// filled and counted in the headline like any shop. Under every other id group 0 is no row and matches nothing, as
// before: by Seller and by Warehouse it is the other side's expense (the-warehouse-is-its-own-group), by Created by an
// entry no known person made.
func zeroIsARow(group analytic_basev1.GroupType) bool {
	return group == analytic_basev1.GroupType_GROUP_TYPE_SHOP
}
