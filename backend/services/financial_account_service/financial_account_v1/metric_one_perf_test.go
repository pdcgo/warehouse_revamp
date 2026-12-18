//go:build perfaudit

// go test -tags perfaudit -run TestPerf_FinanceMetricOneMetric -v ./backend/services/financial_account_service/financial_account_v1/
package financial_account_v1_test

import (
	"context"
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	fa "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
)

// The reads the Financial Account Report asks — ONE metric per MetricData (features/financialAccount/analytics.ts):
// Account changes for the headline and a page of periods, Change types for the by-type breakdown — on TestPerf_
// FinanceMetric's seed (50 accounts × 365 days for the team). TestPerf_FinanceMetric asks both metrics in one call,
// which is two queries since one-interface-per-metric; these are one each.
func TestPerf_FinanceMetricOneMetric(t *testing.T) {
	b := perfSetup(t)

	today := time.Now().UTC()
	span := func(from int) []*analytic_basev1.FilterItem {
		return []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{DateRangeFilter: &analytic_basev1.DateRangeFilter{
			DateMin: today.AddDate(0, 0, -from).Format("2006-01-02"), DateMax: today.Format("2006-01-02"),
		}}}}
	}

	// A page of period keys, newest first.
	page := func(from, limit int, group analytic_basev1.GroupType) []string {
		days := []string{}

		for d := 0; d <= from && len(days) < limit; d++ {
			day := today.AddDate(0, 0, -d)
			if group == analytic_basev1.GroupType_GROUP_TYPE_MONTHLY {
				day = time.Date(day.Year(), day.Month(), 1, 0, 0, 0, 0, time.UTC)
			}

			key := day.Format("2006-01-02")
			if len(days) == 0 || days[len(days)-1] != key {
				days = append(days, key)
			}
		}

		return days
	}

	data := func(name string, req *fa.MetricDataRequest) {
		perfRun(t, b, "MetricData/one/"+name, func(int) error {
			_, err := b.svc.MetricData(context.Background(), connect.NewRequest(req))

			return err
		})
	}

	changes := []string{metricChanges}

	data("summary-365d", &fa.MetricDataRequest{
		TeamId: b.team, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, Filters: span(364), MetricIds: changes,
	})
	data("daily-30d", &fa.MetricDataRequest{
		TeamId: b.team, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_DAILY, Filters: span(29),
		Keys: dayKeys(page(29, 20, analytic_basev1.GroupType_GROUP_TYPE_DAILY)...), MetricIds: changes,
	})
	data("daily-365d/limit=20", &fa.MetricDataRequest{
		TeamId: b.team, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_DAILY, Filters: span(364),
		Keys: dayKeys(page(364, 20, analytic_basev1.GroupType_GROUP_TYPE_DAILY)...), MetricIds: changes,
	})
	data("monthly-365d", &fa.MetricDataRequest{
		TeamId: b.team, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_MONTHLY, Filters: span(364),
		Keys: dayKeys(page(364, 20, analytic_basev1.GroupType_GROUP_TYPE_MONTHLY)...), MetricIds: changes,
	})

	types := []uint64{}
	for _, v := range fa.FinancialAccountChangeType_value {
		if v != 0 {
			types = append(types, uint64(v))
		}
	}

	slices.Sort(types)

	data("change-type-365d", &fa.MetricDataRequest{
		TeamId: b.team, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_CHANGE_TYPE, Filters: span(364),
		Keys: idKeys(types...), MetricIds: []string{metricTypes},
	})
	data("account-365d", &fa.MetricDataRequest{
		TeamId: b.team, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT, Filters: span(364),
		Keys: idKeys(b.accounts[0].ID, b.accounts[1].ID, b.accounts[2].ID), MetricIds: changes,
	})
}
