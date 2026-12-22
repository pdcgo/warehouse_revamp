package liability_v1

import (
	"context"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1/liabilityv1metric"
)

// MetricSearch RANKS the keys of one page of a report table by a field of ONE Hutang & Piutang metric — the other teams
// of the reader's pairs (the root team: every team with a pair) or periods (docs/business/analytic/rpc_provide.md).
// GENERATED (liabilityv1metric.LiabilityAnalyticServiceMetrics); this service's part is the query (metric_query.go):
//
//   - A COUNTERPARTY group holds every pair of the reader with a leg before the window's END, a quiet or square one
//     included; a time group every period of the window.
//   - It ranks by the SAME definition the fill answers with (measureSQL), so the order and the numbers agree; the key
//     breaks every tie (the-key-breaks-every-tie).
//   - No total: it reads limit + 1 and says whether another page follows (a-page-says-whether-another-follows).
//
// ONE statement: the keys' figures — only the sorted field (Select) — ordered, a page plus one.
func (s *Service) MetricSearch(
	ctx context.Context,
	req *connect.Request[liabilityv1.MetricSearchRequest],
) (*connect.Response[liabilityv1.MetricSearchResponse], error) {
	return s.metrics().MetricSearch(ctx, req)
}

// metrics is the generated MetricSearch / MetricData over this service's queries.
func (s *Service) metrics() liabilityv1metric.LiabilityAnalyticServiceMetrics {
	return metricsOn(s.db)
}

// metricsOn is the same over `db` — MetricData's snapshot transaction.
func metricsOn(db *gorm.DB) liabilityv1metric.LiabilityAnalyticServiceMetrics {
	return liabilityv1metric.LiabilityAnalyticServiceMetrics{
		Queries: liabilityMetricQueries{db: db, now: time.Now},
	}
}
