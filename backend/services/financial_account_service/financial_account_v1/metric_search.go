package financial_account_v1

import (
	"context"

	"connectrpc.com/connect"

	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1metric"
)

// MetricSearch RANKS the keys of one page of a report table by a field of ONE Finance metric — accounts, providers,
// change types or periods (docs/business/analytic/rpc_provide.md). GENERATED
// (financial_accountv1metric.FinancialAccountAnalyticServiceMetrics); this service's part is the query (metric_query.go):
//
//   - An ACCOUNT group holds every account of the team with a row up to the window's END, a quiet one included; a
//     PROVIDER group the providers of those accounts; a CHANGE_TYPE group every type that moved in the window; a time
//     group every period of the window.
//   - It ranks by the SAME definition the fill answers with (measureSQL), so the order and the numbers agree; the key
//     breaks every tie (the-key-breaks-every-tie).
//   - No total: it reads limit + 1 and says whether another page follows (a-page-says-whether-another-follows).
//
// ONE statement: the keys' figures — only the sorted field (Select) — ordered, a page plus one.
func (s *Service) MetricSearch(
	ctx context.Context,
	req *connect.Request[financial_accountv1.MetricSearchRequest],
) (*connect.Response[financial_accountv1.MetricSearchResponse], error) {
	return s.metrics().MetricSearch(ctx, req)
}

// metrics is the generated MetricSearch / MetricData over this service's queries.
func (s *Service) metrics() financial_accountv1metric.FinancialAccountAnalyticServiceMetrics {
	return financial_accountv1metric.FinancialAccountAnalyticServiceMetrics{
		Queries: financeMetricQueries{db: s.db, now: s.now},
	}
}
