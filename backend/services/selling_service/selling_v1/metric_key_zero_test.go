package selling_v1_test

import (
	"testing"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// AN ASKED 0 MATCHES NOTHING (the-headline-is-the-sum-of-its-rows, owner 2026-11-30 — analytic_base's IDList takes 0
// now): the order metrics have no row for "none", so a fill of [0] answers key 0 all zero under every id group — never
// the orders recording no shop, warehouse or creator, which still count in the headline; beside a real key, that key
// keeps its figures. Team 2 places one order in shop A, and holds 3 orders of Rp 30.000 that recorded none of the others
// (a report row keyed 0 four times over).
func TestMetricKeyZero_OrdersFillZeroWithNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newServiceWithFees(t, db, knownCosts(), &fakeFees{percent: 2.5})
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{})

	shopA := insertShop(t, db, 2, "Shop A", "SA", "shopee")
	foldEvent(t, analytic, placedEvent(pricedOrder(t, svc, shopA), foldAt))

	err := db.Exec(`INSERT INTO order_daily_reports (day, metric, team_id, shop_id, warehouse_id, user_id, order_count, total, mp_total)
		VALUES ('2026-10-29', 'created', 2, 0, 0, 0, 3, 30000, 0)`).Error
	if err != nil {
		t.Fatalf("a row recording no shop, warehouse or creator: %v", err)
	}

	zero := &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: []uint64{0}}}}

	for _, group := range []analytic_basev1.GroupType{
		analytic_basev1.GroupType_GROUP_TYPE_SHOP,
		analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE,
		analytic_basev1.GroupType_GROUP_TYPE_USER,
	} {
		datas, err := metricData(analytic, 2, group, zero, metricCreated)
		if err != nil {
			t.Fatalf("%s, key [0]: %v", group, err)
		}

		items := datas[0].GetCreatedById().GetItems()
		if got := items[0]; len(items) != 1 || got == nil || got.GetCreatedCount() != 0 || got.GetCreatedTotal() != 0 {
			t.Fatalf("%s, key [0] = %+v — want key 0 alone, nothing", group, items)
		}

		ranked, err := metricSearch(analytic, 2, group, metricCreated, "created_count")
		if err != nil {
			t.Fatalf("%s search: %v", group, err)
		}

		for _, id := range ranked.GetKeys().GetIds().GetIds() {
			if id == 0 {
				t.Fatalf("%s ranks key 0: %v", group, ranked.GetKeys().GetIds().GetIds())
			}
		}
	}

	both := &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: []uint64{0, shopA}}}}

	datas, err := metricData(analytic, 2, analytic_basev1.GroupType_GROUP_TYPE_SHOP, both, metricCreated)
	if err != nil {
		t.Fatalf("[0, shop A]: %v", err)
	}

	items := datas[0].GetCreatedById().GetItems()
	if items[0].GetCreatedCount() != 0 || items[shopA].GetCreatedCount() != 1 || items[shopA].GetCreatedTotal() != 14_350 {
		t.Fatalf("[0, shop A] = %+v — want 0 nothing, shop A its one order of 14.350", items)
	}

	// The orders recording none of them still count in the headline: 1 + 3.
	summary, err := metricData(analytic, 2, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil, metricCreated)
	if err != nil {
		t.Fatalf("headline: %v", err)
	}

	if got := summary[0].GetCreatedSummary().GetCreatedCount(); got != 4 {
		t.Fatalf("the headline = %d orders, want 4", got)
	}
}
