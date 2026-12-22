package liability_service_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1/liabilityv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// THE HUTANG & PIUTANG METRICS ARE MOUNTED (analytic-gains-a-hutang-and-piutang-category): a handler unit test calls the
// handler directly, so an unmounted LiabilityAnalyticService would pass every one while Analitik read 404. Through the
// REAL mux: the route answers, and reflection names it.
func TestRegister_TheLiabilityMetricsAnswer(t *testing.T) {
	db := san_testdb.DB(t)
	mux := http.NewServeMux()

	names := liability_service.NewRegister(mux, liability_v1.NewService(db, nil, nil, nil), connect.WithInterceptors())()
	if !slices.Contains(names, liabilityv1connect.LiabilityAnalyticServiceName) {
		t.Fatalf("reflection names %v, want %s too", names, liabilityv1connect.LiabilityAnalyticServiceName)
	}

	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)

	client := liabilityv1connect.NewLiabilityAnalyticServiceClient(srv.Client(), srv.URL)

	res, err := client.MetricData(context.Background(), connect.NewRequest(&liabilityv1.MetricDataRequest{
		TeamId:  2,
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
		Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
			DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: "2026-03-01", DateMax: "2026-03-31"},
		}}},
		MetricIds: []string{"metrics/liabilities/payable", "metrics/liabilities/receivable"},
	}))
	if err != nil {
		t.Fatalf("MetricData through the mux: %v", err)
	}

	if len(res.Msg.GetMetricDatas()) != 2 || res.Msg.GetMetricDatas()[0].GetPayableSummary() == nil ||
		res.Msg.GetMetricDatas()[1].GetReceivableSummary() == nil {
		t.Fatalf("answers %v — want the Hutang then the Piutang headline", res.Msg.GetMetricDatas())
	}
}
