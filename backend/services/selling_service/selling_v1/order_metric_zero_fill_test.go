package selling_v1_test

import (
	"testing"
	"time"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// A KEY WITH NOTHING ANSWERS WHAT ITS READER SEES (a-warehouse-sees-no-seller-money; the-rows-are-the-keys-step-one-sends):
// an asked key with no row in the scope comes back at zero — and a SELLER's money fields are SET at 0, so the table
// reads Rp 0, never "—" (ReportTable's formatFigure reads an unset field as "—"); a WAREHOUSE's stay UNSET, as on a
// key that has rows. Pinned before the order metrics moved onto the generated code (#467), whose zero-fill left every
// optional field unset.
func TestOrderMetricData_AKeyWithNothingAnswersWhatItsReaderSees(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newServiceWithFees(t, db, knownCosts(), &fakeFees{percent: 2.5})
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{testWarehouse: true})
	shop := insertShop(t, db, 2, "Shop", "S1", "shopee")

	foldEvent(t, analytic, placedEvent(pricedOrder(t, svc, shop), foldAt))

	ids := func(keys ...uint64) *analytic_basev1.MetricKeys {
		return &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: keys}}}
	}

	// The seller, by shop: its shop has an order created and none cancelled; shop 999 999 has nothing at all.
	datas, err := metricData(analytic, 2, analytic_basev1.GroupType_GROUP_TYPE_SHOP, ids(shop, 999_999),
		metricCreated, metricCancelled, metricWarehouseFee, metricMoves)
	if err != nil {
		t.Fatalf("MetricData (seller): %v", err)
	}

	created := datas[0].GetCreatedById().GetItems()
	if got := created[shop]; got.GetCreatedCount() != 1 || got.CreatedTotal == nil || got.GetCreatedTotal() != 14_350 {
		t.Fatalf("the seller's shop = %+v, want its 1 order with its money", got)
	}

	if got := created[999_999]; got == nil || got.GetCreatedCount() != 0 || got.CreatedTotal == nil || got.MpTotal == nil ||
		got.GetCreatedTotal() != 0 || got.GetMpTotal() != 0 {
		t.Fatalf("the seller's empty shop = %+v, want present, its count 0 and its money SET at 0", got)
	}

	for key, got := range datas[1].GetCancelById().GetItems() {
		if got.GetCancelCount() != 0 || got.CancelTotal == nil || got.MpTotal == nil || got.GetCancelTotal() != 0 {
			t.Fatalf("the seller's cancels of %d = %+v, want 0 orders and the money SET at 0", key, got)
		}
	}

	if fee := datas[2].GetWarehouseFeeById().GetItems()[999_999]; fee == nil || fee.GetAmount() != 0 {
		t.Fatalf("the seller's fee of the empty shop = %+v, want present at 0", fee)
	}

	if moves := datas[3].GetMovesById().GetItems()[999_999]; moves == nil || moves.GetConfirmedCount() != 0 {
		t.Fatalf("the seller's moves of the empty shop = %+v, want present at 0", moves)
	}

	// The same, by day: the 29th (Jakarta) holds nothing — the order is the 29th at 10:00 WIB, so ask the 28th.
	days := &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Days{
		Days: &analytic_basev1.DayList{Days: []string{"2026-10-28", foldAt.In(time.FixedZone("WIB", 7*3600)).Format("2006-01-02")}},
	}}

	datas, err = metricData(analytic, 2, analytic_basev1.GroupType_GROUP_TYPE_DAILY, days, metricCreated)
	if err != nil {
		t.Fatalf("MetricData (seller, by day): %v", err)
	}

	if got := datas[0].GetCreatedByDay().GetItems()["2026-10-28"]; got == nil || got.CreatedTotal == nil || got.GetCreatedTotal() != 0 {
		t.Fatalf("the seller's empty day = %+v, want present and its money SET at 0", got)
	}

	// The warehouse, by seller: team 2 has rows, team 999 999 none — neither carries money.
	datas, err = metricData(analytic, testWarehouse, analytic_basev1.GroupType_GROUP_TYPE_TEAM, ids(2, 999_999),
		metricCreated, metricWarehouseFee)
	if err != nil {
		t.Fatalf("MetricData (warehouse): %v", err)
	}

	for key, got := range datas[0].GetCreatedById().GetItems() {
		if got.CreatedTotal != nil || got.MpTotal != nil {
			t.Fatalf("the warehouse's created of team %d = %+v, want its money UNSET", key, got)
		}
	}

	if got := datas[0].GetCreatedById().GetItems()[999_999]; got == nil || got.GetCreatedCount() != 0 {
		t.Fatalf("the warehouse's empty seller = %+v, want present at 0", got)
	}

	if fee := datas[1].GetWarehouseFeeById().GetItems()[999_999]; fee == nil || fee.GetAmount() != 0 {
		t.Fatalf("the warehouse's fee of the empty seller = %+v, want present at 0 (its own income)", fee)
	}
}
