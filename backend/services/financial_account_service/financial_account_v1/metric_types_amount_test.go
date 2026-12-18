package financial_account_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
)

// CHANGE TYPES IS THE KEY'S NET CHANGE under every group but CHANGE_TYPE (financial_account_analytic.proto,
// AccountChangeTypeMetric): asked beside Account changes, its `amount` for every key — the headline, each period, each
// account, each provider — is that key's `change`. Each metric is its own query since one-interface-per-metric; the
// Change types read sums the window alone, never the balance before it.
func TestMetricData_ChangeTypesIsTheKeysNetChange(t *testing.T) {
	b := book(t)

	both := func(group analytic_basev1.GroupType, keys *analytic_basev1.MetricKeys) []*financial_accountv1.MetricData {
		t.Helper()

		resp, err := b.svc.MetricData(asAni(), connect.NewRequest(&financial_accountv1.MetricDataRequest{
			TeamId: teamA, GroupBy: group, Filters: []*analytic_basev1.FilterItem{window(10, 0)}, Keys: keys,
			MetricIds: []string{metricChanges, metricTypes},
		}))
		if err != nil {
			t.Fatalf("%s: %v", group, err)
		}

		return resp.Msg.GetMetricDatas()
	}

	head := both(analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil)
	if change, amount := head[0].GetChangesSummary().GetChange(), head[1].GetTypesSummary().GetAmount(); change != amount || change != 1_550_000 {
		t.Fatalf("headline: change %v, amount %v — want both the window's 1.550.000", change, amount)
	}

	for _, group := range []analytic_basev1.GroupType{
		analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		analytic_basev1.GroupType_GROUP_TYPE_WEEKLY,
		analytic_basev1.GroupType_GROUP_TYPE_MONTHLY,
		analytic_basev1.GroupType_GROUP_TYPE_YEARLY,
	} {
		days := search(t, b.svc, teamA, group, metricChanges, "change", analytic_basev1.SortType_SORT_TYPE_DESC, window(10, 0)).
			GetKeys().
			GetDays().
			GetDays()

		datas := both(group, dayKeys(days...))
		changes, amounts := datas[0].GetChangesByDay().GetItems(), datas[1].GetTypesByDay().GetItems()

		total := 0.0

		for _, day := range days {
			if changes[day].GetChange() != amounts[day].GetAmount() {
				t.Fatalf("%s %s: change %v, amount %v", group, day, changes[day].GetChange(), amounts[day].GetAmount())
			}

			total += amounts[day].GetAmount()
		}

		if total != 1_550_000 {
			t.Fatalf("%s: the periods' amounts sum to %v, want the window's 1.550.000", group, total)
		}
	}

	for _, group := range []analytic_basev1.GroupType{
		analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT,
		analytic_basev1.GroupType_GROUP_TYPE_PROVIDER,
	} {
		ids := search(t, b.svc, teamA, group, metricChanges, "change", analytic_basev1.SortType_SORT_TYPE_DESC, window(10, 0)).
			GetKeys().
			GetIds().
			GetIds()

		datas := both(group, idKeys(ids...))
		changes, amounts := datas[0].GetChangesById().GetItems(), datas[1].GetTypesById().GetItems()

		for _, id := range ids {
			if changes[id].GetChange() != amounts[id].GetAmount() {
				t.Fatalf("%s %d: change %v, amount %v", group, id, changes[id].GetChange(), amounts[id].GetAmount())
			}
		}
	}
}
