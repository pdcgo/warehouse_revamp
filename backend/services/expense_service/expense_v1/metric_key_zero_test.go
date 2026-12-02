package expense_v1_test

import (
	"slices"
	"testing"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
)

// KEY 0 IS A GROUP'S OWN ROW FOR "NONE" (the-headline-is-the-sum-of-its-rows, owner 2026-11-30;
// an-expense-names-a-shop-only-for-ads, backlog #178): Ads expense by SHOP keeps the ads that name no shop as ONE row
// keyed 0 — the screen's *Tanpa toko* — ranked like any shop and counted in the headline, which stays exactly the sum
// of the rows. Every other group keeps 0 out: an asked 0 matches nothing.
//
// On metricBook's October (Toko Sinar nets Rp 50.000, shop 77 Rp 100.000) Toko Melati adds two ads naming no shop —
// an Iklan marketplace of Rp 300.000 on 18 Oct sent without one, by Ani, and a Konten · endorse of Rp 80.000 on
// 22 Oct, by Budi, which never names one — so its key 0 reads Rp 380.000. Toko Kenanga adds Rp 40.000 of ads naming
// no shop on 5 Oct, and Toko Melati Rp 25.000 in November, outside October.

const (
	noShop uint64 = 0

	noShopMelati  = 300_000 + 80_000
	noShopKenanga = 40_000
)

// THE CONTRACT TAKES KEY 0: analytic_base's IDList has no `gt: 0` any more — a by-shop fill asking [0, Sinar] passes the
// request's validation (the interceptor's), while a repeated key and more than a page are still refused.
func TestMetricKeyZero_TheContractTakesKeyZero(t *testing.T) {
	read := func(ids ...uint64) error {
		return protovalidate.Validate(&expensev1.MetricDataRequest{
			TeamId: teamA, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SHOP, Filters: []*analytic_basev1.FilterItem{october()},
			Keys: idKeys(ids...), MetricIds: []string{metricAds},
		})
	}

	err := read(noShop, shopSinar)
	if err != nil {
		t.Fatalf("keys [0, Sinar] refused: %v", err)
	}

	err = read(noShop, noShop)
	if err == nil {
		t.Fatalf("keys [0, 0] taken — a key is asked once")
	}

	page := make([]uint64, 201)
	for i := range page {
		page[i] = uint64(i)
	}

	err = read(page...)
	if err == nil {
		t.Fatalf("201 keys taken — at most a page")
	}
}

// adWithNoShop records an ADS expense of `typ` naming no shop, as `user` of `team`.
func adWithNoShop(t *testing.T, svc *expense_v1.Service, user, team uint64, typ expensev1.ExpenseType, amount float64, on string) {
	t.Helper()

	_, err := svc.ExpenseCreate(asCaller(user, team, role_basev1.Role_ROLE_SELLING_OWNER), connect.NewRequest(&expensev1.ExpenseCreateRequest{
		TeamId: team, Kind: expensev1.ExpenseKind_EXPENSE_KIND_ADS, Type: typ, Amount: amount, OccurredAt: on,
		FinanceAccountId: payingAccount,
	}))
	if err != nil {
		t.Fatalf("ExpenseCreate(%v %v on %s, no shop): %v", typ, amount, on, err)
	}
}

func noShopBook(t *testing.T) *metricFixture {
	t.Helper()

	f := metricBook(t)

	adWithNoShop(t, f.svc, userAni, teamA, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, 300_000, "2026-10-18")
	adWithNoShop(t, f.svc, userBudi, teamA, expensev1.ExpenseType_EXPENSE_TYPE_CONTENT_ENDORSE, 80_000, "2026-10-22")
	adWithNoShop(t, f.svc, 68, teamB, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, 40_000, "2026-10-05")
	adWithNoShop(t, f.svc, userAni, teamA, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, 25_000, "2026-11-03")

	return f
}

func shopFilter(id uint64) *analytic_basev1.FilterItem {
	return &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_ShopFilter{ShopFilter: &analytic_basev1.ShopFilter{ShopId: id}}}
}

func sellerFilter(id uint64) *analytic_basev1.FilterItem {
	return &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_TeamFilter{TeamFilter: &analytic_basev1.TeamFilter{TeamId: id}}}
}

// byShopTable reads the Ads expense by-shop TABLE as the screen does — every page of the search, its keys filled, and
// the headline with rows_group SHOP — and checks the headline is exactly the rows' sum.
func (f *metricFixture) byShopTable(t *testing.T, team uint64, filters []*analytic_basev1.FilterItem) ([]uint64, map[uint64]float64, float64) {
	t.Helper()

	var keys []uint64

	for offset := int32(0); ; offset += 2 {
		page := f.mustSearch(t, metricQuery{
			team: team, group: analytic_basev1.GroupType_GROUP_TYPE_SHOP, metric: metricAds, field: "amount",
			filters: filters, offset: offset, limit: 2,
		})
		keys = append(keys, page.GetKeys().GetIds().GetIds()...)

		if !page.GetHasNext() {
			break
		}
	}

	rows := map[uint64]float64{}
	if len(keys) > 0 {
		rows = adsByID(f.mustRead(t, metricRead{
			team: team, group: analytic_basev1.GroupType_GROUP_TYPE_SHOP, filters: filters, keys: idKeys(keys...),
			metrics: []string{metricAds},
		}), 0)
	}

	headline := f.mustRead(t, metricRead{
		team: team, group: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, rowsGroup: analytic_basev1.GroupType_GROUP_TYPE_SHOP,
		filters: filters, metrics: []string{metricAds},
	}).GetMetricDatas()[0].GetAdsSummary().GetAmount()

	sum := 0.0
	for _, v := range rows {
		sum += v
	}

	if !san_money.Equal(headline, sum) {
		t.Fatalf("by shop %v: the headline %v is not the rows' sum %v (rows %v)", filters, headline, sum, rows)
	}

	return keys, rows, headline
}

// The no-shop ads are ONE row keyed 0, ranked by their sum like any shop — first here, the most spent — and the headline
// is the rows' sum, key 0 included: the month's whole Rp 530.000, the same as the ungrouped headline.
func TestMetricKeyZero_AdsByShopHasTheNoShopRowInTheHeadline(t *testing.T) {
	f := noShopBook(t)

	october := []*analytic_basev1.FilterItem{october()}

	keys, rows, headline := f.byShopTable(t, teamA, october)
	if !slices.Equal(keys, []uint64{noShop, adsShop, shopSinar}) {
		t.Fatalf("Melati's shops by ads = %v, want no shop (380.000), 77 (100.000), Sinar (50.000)", keys)
	}

	sameFigures(t, "Melati's October by shop", rows, map[uint64]float64{noShop: noShopMelati, adsShop: 100_000, shopSinar: 50_000})

	if !san_money.Equal(headline, 530_000) {
		t.Fatalf("the by-shop headline = %v, want 530.000 — the no-shop ads counted", headline)
	}

	whole := f.mustRead(t, metricRead{team: teamA, group: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, metrics: []string{metricAds}})
	if got := whole.GetMetricDatas()[0].GetAdsSummary().GetAmount(); !san_money.Equal(got, headline) {
		t.Fatalf("the ungrouped headline = %v, the by-shop one %v — every ad has a shop row now", got, headline)
	}

	// Ascending, the no-shop row last.
	asc := f.mustSearch(t, metricQuery{
		team: teamA, group: analytic_basev1.GroupType_GROUP_TYPE_SHOP, metric: metricAds, field: "amount",
		order: analytic_basev1.SortType_SORT_TYPE_ASC,
	})
	if got := asc.GetKeys().GetIds().GetIds(); !slices.Equal(got, []uint64{shopSinar, adsShop, noShop}) {
		t.Fatalf("shops by ads ASC = %v, want Sinar, 77, no shop", got)
	}
}

// The headline equals the rows under every scope: a narrower window (15–20 Oct: the endorse of the 22nd drops out of
// key 0), a whole year (November's no-shop ad joins it), and root reading every team's, narrowed to one seller or not.
// A date range is required on the expense metrics, so "no date range" is the widest window, a year.
func TestMetricKeyZero_TheHeadlineIsTheRowsSumUnderEveryScope(t *testing.T) {
	f := noShopBook(t)

	for _, c := range []struct {
		name    string
		team    uint64
		filters []*analytic_basev1.FilterItem
		want    map[uint64]float64
	}{
		{
			"15–20 Oct", teamA, []*analytic_basev1.FilterItem{dateWindow("2026-10-15", "2026-10-20")},
			map[uint64]float64{noShop: 300_000, adsShop: 100_000, shopSinar: -450_000},
		},
		{
			"the year", teamA, []*analytic_basev1.FilterItem{dateWindow("2026-01-01", "2026-12-31")},
			map[uint64]float64{noShop: noShopMelati + 25_000, adsShop: 100_000, shopSinar: 50_000},
		},
		{
			"root, October", 1, []*analytic_basev1.FilterItem{october()},
			map[uint64]float64{noShop: noShopMelati + noShopKenanga, adsShop: 100_000, shopSinar: 50_000},
		},
		{
			"root, October, Kenanga only", 1, []*analytic_basev1.FilterItem{october(), sellerFilter(teamB)},
			map[uint64]float64{noShop: noShopKenanga},
		},
		{
			"root, October, Melati only", 1, []*analytic_basev1.FilterItem{october(), sellerFilter(teamA)},
			map[uint64]float64{noShop: noShopMelati, adsShop: 100_000, shopSinar: 50_000},
		},
		{
			"Kenanga, October", teamB, []*analytic_basev1.FilterItem{october()},
			map[uint64]float64{noShop: noShopKenanga},
		},
	} {
		_, rows, _ := f.byShopTable(t, c.team, c.filters)
		sameFigures(t, c.name, rows, c.want)
	}
}

// Asked to fill key 0 by shop, the read returns exactly the no-shop ads — alone or beside a real shop, whose row never
// holds them. A shop FILTER on a real shop leaves them out of the rows and the headline alike.
func TestMetricKeyZero_KeyZeroIsExactlyTheNoShopAds(t *testing.T) {
	f := noShopBook(t)

	read := func(filters []*analytic_basev1.FilterItem, keys ...uint64) map[uint64]float64 {
		if filters == nil {
			filters = []*analytic_basev1.FilterItem{october()}
		}

		return adsByID(f.mustRead(t, metricRead{
			team: teamA, group: analytic_basev1.GroupType_GROUP_TYPE_SHOP, filters: filters, keys: idKeys(keys...),
			metrics: []string{metricAds},
		}), 0)
	}

	sameFigures(t, "key [0]", read(nil, noShop), map[uint64]float64{noShop: noShopMelati})
	sameFigures(t, "keys [0, Sinar]", read(nil, noShop, shopSinar), map[uint64]float64{noShop: noShopMelati, shopSinar: 50_000})

	sinar := []*analytic_basev1.FilterItem{october(), shopFilter(shopSinar)}
	sameFigures(t, "keys [0, Sinar] filtered to Sinar", read(sinar, noShop, shopSinar), map[uint64]float64{noShop: 0, shopSinar: 50_000})

	keys, rows, headline := f.byShopTable(t, teamA, sinar)
	if !slices.Equal(keys, []uint64{shopSinar}) || !san_money.Equal(headline, 50_000) {
		t.Fatalf("filtered to Sinar: keys %v, rows %v, headline %v — want Sinar's 50.000 alone", keys, rows, headline)
	}
}

// EVERY OTHER GROUP IS UNCHANGED: by Seller, Warehouse and Created by, 0 is no key, an asked 0 matches nothing — never
// the expenses no seller (or warehouse, or person) names — and the headline counts only the group's real keys.
func TestMetricKeyZero_EveryOtherGroupKeepsZeroOut(t *testing.T) {
	f := noShopBook(t)

	for _, c := range []struct {
		name  string
		group analytic_basev1.GroupType
	}{
		{"by Seller", analytic_basev1.GroupType_GROUP_TYPE_TEAM},
		{"by Warehouse", analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE},
		{"by Created by", analytic_basev1.GroupType_GROUP_TYPE_USER},
	} {
		for _, metric := range []string{metricAds, metricExpenses} {
			searched := f.mustSearch(t, metricQuery{team: 1, group: c.group, metric: metric, field: map[string]string{
				metricAds: "amount", metricExpenses: "total",
			}[metric]})
			if slices.Contains(searched.GetKeys().GetIds().GetIds(), noShop) {
				t.Fatalf("%s %s ranks key 0: %v", metric, c.name, searched.GetKeys().GetIds().GetIds())
			}

			res := f.mustRead(t, metricRead{team: 1, group: c.group, keys: idKeys(noShop), metrics: []string{metric}})

			var got float64
			if metric == metricAds {
				got = res.GetMetricDatas()[0].GetAdsById().GetItems()[noShop].GetAmount()
			} else {
				got = res.GetMetricDatas()[0].GetExpensesById().GetItems()[noShop].GetTotal()
			}

			if got != 0 {
				t.Fatalf("%s %s: key [0] = %v, want nothing", metric, c.name, got)
			}
		}
	}

	// By Seller, root's Expenses headline is still the two sellers' — Gudang Pusat's rent (seller 0) is no row.
	headline := f.mustRead(t, metricRead{
		team: 1, group: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, rowsGroup: analytic_basev1.GroupType_GROUP_TYPE_TEAM,
		metrics: []string{metricExpenses},
	}).GetMetricDatas()[0].GetExpensesSummary().GetTotal()
	ungrouped := f.mustRead(t, metricRead{
		team: 1, group: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, metrics: []string{metricExpenses},
	}).GetMetricDatas()[0].GetExpensesSummary().GetTotal()

	if !san_money.Equal(ungrouped-headline, 3_000_000) {
		t.Fatalf("root's Expenses: ungrouped %v, by Seller %v — want the warehouse's 3.000.000 between them", ungrouped, headline)
	}
}
