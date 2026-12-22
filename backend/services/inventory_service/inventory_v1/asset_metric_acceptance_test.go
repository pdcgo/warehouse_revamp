package inventory_v1_test

import (
	"testing"
	"time"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// THE ASSETS ▸ ONGOING STOCK `unittest` ACCEPTANCE GIVENS — docs/acceptances/analytic/asset_metric.md 2–7 and 10–18,
// one test per id (TestAssetMetricAcceptance_<id>_…), one subtest per role the given names (`selling:all` = the
// selling owner, admin and CS; `warehouse:all` = the warehouse owner, admin and staff), each on a fresh fixture
// (asset_metric_fixture_test.go). The WHEN is InventoryAnalyticService/MetricData as the app serves it — the validator
// and the REAL access interceptor (imServe), so each role's run proves the request_policy admits it and reads as the
// reader the interceptor resolved. Givens 1 and 19 are screens (#518), 8–9 the write side's integration test.

const (
	ogDaily   = analytic_basev1.GroupType_GROUP_TYPE_DAILY
	ogWeekly  = analytic_basev1.GroupType_GROUP_TYPE_WEEKLY
	ogMonthly = analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
	ogYearly  = analytic_basev1.GroupType_GROUP_TYPE_YEARLY
	ogProduct = analytic_basev1.GroupType_GROUP_TYPE_PRODUCT
	ogSupply  = analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER
	ogTeam    = analytic_basev1.GroupType_GROUP_TYPE_TEAM
	ogHouse   = analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE
	ogSummary = analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
)

func ogLastDays() *analytic_basev1.FilterItem {
	return windowOf(dayOf(3), dayOf(0))
}

// ═════ restock ═════════════════════════════════════════════════════════════════════════════════════════════════

// 2 — selling:all (daily; restock of 10 Product 1 made yesterday, accepted today), call MetricData → yesterday's
// ongoing count 10 · today's ongoing count 0.
func TestAssetMetricAcceptance_2_AcceptedTodayLeavesYesterdayOnTheWay(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		r := b.restock(t, daysAgo(1), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})
		b.accept(t, r, daysAgo(0))

		items := b.ogRead(t, role, ogDaily, dayKeys(dayOf(1), dayOf(0)), ogLastDays()).GetOngoingByDay().GetItems()
		imCount(t, "yesterday's ongoing count 10", items[dayOf(1)].GetOngoingCount(), 10)
		imCount(t, "today's ongoing count 0", items[dayOf(0)].GetOngoingCount(), 0)
	})
}

// 3 — selling:all (daily; restock of 10 Product 1 arrived today, not yet accepted), call MetricData → today's ongoing
// count 10. Raised yesterday, signed for at Warehouse 1 today.
func TestAssetMetricAcceptance_3_ArrivedNotAcceptedStillOnTheWay(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		r := b.restock(t, daysAgo(1), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})
		b.arrive(t, r, daysAgo(0))

		imCount(t, "today's ongoing count 10", b.today(t, role).GetOngoingCount(), 10)
	})
}

// 4 — selling:all (daily; restock of 10 Product 1 cancelled today), call MetricData → today's ongoing count 0. Raised
// yesterday — on the way then.
func TestAssetMetricAcceptance_4_CancelledToday(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		r := b.restock(t, daysAgo(1), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})
		b.cancel(t, r, daysAgo(0))

		items := b.ogRead(t, role, ogDaily, dayKeys(dayOf(1), dayOf(0)), ogLastDays()).GetOngoingByDay().GetItems()
		imCount(t, "on the way yesterday, before the cancel", items[dayOf(1)].GetOngoingCount(), 10)
		imCount(t, "today's ongoing count 0", items[dayOf(0)].GetOngoingCount(), 0)
	})
}

// 5 — selling:all (daily; restock of 10 Product 1 lost today), call MetricData → today's ongoing count 0. Raised
// yesterday — on the way then.
func TestAssetMetricAcceptance_5_LostToday(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		r := b.restock(t, daysAgo(1), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})
		b.markLost(t, r, daysAgo(0))

		items := b.ogRead(t, role, ogDaily, dayKeys(dayOf(1), dayOf(0)), ogLastDays()).GetOngoingByDay().GetItems()
		imCount(t, "on the way yesterday, before the loss", items[dayOf(1)].GetOngoingCount(), 10)
		imCount(t, "today's ongoing count 0", items[dayOf(0)].GetOngoingCount(), 0)
	})
}

// ═════ transfer ════════════════════════════════════════════════════════════════════════════════════════════════

// 6 — selling:all (daily; transfer of 5 Product 1 from Warehouse 1 to Warehouse 2, not yet accepted), call MetricData
// → ongoing transaction count 1 · ongoing count 5 · ongoing amount Rp 50.000 (5 at the Rp 10.000 batch).
func TestAssetMetricAcceptance_6_ATransferOnTheWay(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		b.stock(t, ogProduct1, 10)
		b.transfer(t, daysAgo(0), 5)

		row := b.today(t, role)
		imCount(t, "ongoing transaction count 1", row.GetOngoingTransactionCount(), 1)
		imCount(t, "ongoing count 5", row.GetOngoingCount(), 5)
		imMoney(t, "ongoing amount Rp 50.000", row.OngoingAmount, 50_000)
	})
}

// 7 — selling:all (daily; transfer of 5 Product 1 made yesterday, accepted at Warehouse 2 today), call MetricData →
// today's ongoing count 0.
func TestAssetMetricAcceptance_7_ATransferAcceptedToday(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		b.stock(t, ogProduct1, 10)
		tr := b.transfer(t, daysAgo(1), 5)
		b.transferAccept(t, tr, daysAgo(0))

		items := b.ogRead(t, role, ogDaily, dayKeys(dayOf(1), dayOf(0)), ogLastDays()).GetOngoingByDay().GetItems()
		imCount(t, "on the way yesterday, before the accept", items[dayOf(1)].GetOngoingCount(), 5)
		imCount(t, "today's ongoing count 0", items[dayOf(0)].GetOngoingCount(), 0)
	})
}

// ═════ the three kinds together ════════════════════════════════════════════════════════════════════════════════

// 10 — selling:all (daily; one restock, one transfer and one return ongoing), call MetricData → ongoing transaction
// count 3.
func TestAssetMetricAcceptance_10_ARestockATransferAndAReturn(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		b.stock(t, ogProduct1, 10)
		b.stock(t, ogProduct2, 5)

		b.restock(t, daysAgo(1), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})
		b.transfer(t, daysAgo(0), 5)
		b.returning(t, 9001, b.take(t, ogProduct2, 2), ogTime(daysAgo(0)), nil)

		imCount(t, "ongoing transaction count 3", b.today(t, role).GetOngoingTransactionCount(), 3)
	})
}

// ═════ positions per period ════════════════════════════════════════════════════════════════════════════════════

// 11 — selling:all (monthly; restock of 10 Product 1 ongoing at November's end, accepted on 5 December), call
// MetricData → November's ongoing count 10 · December's ongoing count 0, never a sum of its days (on the way 1–4
// December, a sum would read 40). Last year's November and December, so both months are whole.
func TestAssetMetricAcceptance_11_AMonthReadsItsEnd(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		y := time.Now().In(metricWIB).Year() - 1
		nov, dec := ogAt(y, time.November, 1).Format("2006-01-02"), ogAt(y, time.December, 1).Format("2006-01-02")

		b := newOgBook(t)
		r := b.restock(t, ogAt(y, time.November, 20), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})
		b.accept(t, r, ogAt(y, time.December, 5))

		items := b.ogRead(t, role, ogMonthly, dayKeys(nov, dec),
			windowOf(nov, ogAt(y, time.December, 31).Format("2006-01-02"))).GetOngoingByDay().GetItems()
		imCount(t, "November's ongoing count 10", items[nov].GetOngoingCount(), 10)
		imCount(t, "December's ongoing count 0, never a sum of its days", items[dec].GetOngoingCount(), 0)
	})
}

// ogMonday is the Monday `weeks` weeks before this week's, a calendar day (Jakarta).
func ogMonday(weeks int) time.Time {
	today := time.Now().In(metricWIB)
	monday := time.Date(today.Year(), today.Month(), today.Day(), 12, 0, 0, 0, metricWIB)

	return monday.AddDate(0, 0, -((int(monday.Weekday())+6)%7)-7*weeks)
}

// 12 — selling:all (weekly; restock of 10 Product 1 made on a Wednesday, accepted the next Tuesday), call MetricData →
// that week's ongoing count 10, what is on the way at its Sunday's end. Five weeks ago; the next week reads 0 (its
// Sunday comes after the Tuesday).
func TestAssetMetricAcceptance_12_AWeekReadsItsSunday(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		monday := ogMonday(5)
		week, next := monday.Format("2006-01-02"), monday.AddDate(0, 0, 7).Format("2006-01-02")

		b := newOgBook(t)
		r := b.restock(t, monday.AddDate(0, 0, 2), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})
		b.accept(t, r, monday.AddDate(0, 0, 8))

		items := b.ogRead(t, role, ogWeekly, dayKeys(week, next),
			windowOf(week, monday.AddDate(0, 0, 13).Format("2006-01-02"))).GetOngoingByDay().GetItems()
		imCount(t, "that week's ongoing count 10, at its Sunday's end", items[week].GetOngoingCount(), 10)
		imCount(t, "the next week, accepted on its Tuesday", items[next].GetOngoingCount(), 0)
	})
}

// 13 — selling:all (yearly; restock of 10 Product 1 made this year, ongoing), call MetricData → this year's ongoing
// count 10, what is on the way today. Raised three days ago (this year's first day at the earliest), so a sum of the
// year's days would read more; the window is this whole year, so the year's row reads today, never a day to come.
func TestAssetMetricAcceptance_13_ThisYearReadsToday(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		today := time.Now().In(metricWIB)
		year := ogAt(today.Year(), time.January, 1).Format("2006-01-02")

		b := newOgBook(t)
		b.restock(t, daysAgo(min(3, today.YearDay()-1)), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})

		items := b.ogRead(t, role, ogYearly, dayKeys(year),
			windowOf(year, ogAt(today.Year(), time.December, 31).Format("2006-01-02"))).GetOngoingByDay().GetItems()
		imCount(t, "this year's ongoing count 10, what is on the way today", items[year].GetOngoingCount(), 10)
	})
}

// ═════ by product, supplier, team, warehouse ═══════════════════════════════════════════════════════════════════

// 14 — selling:all (product; one restock of 10 Product 1 and 5 Product 2, ongoing), call MetricData → Product 1 row:
// ongoing transaction count 1, ongoing count 10 · Product 2 row: ongoing transaction count 1, ongoing count 5.
func TestAssetMetricAcceptance_14_OneRestockInEachProductRow(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		b.restock(t, daysAgo(1), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10}, octLine{ogProduct2, 5})

		items := b.ogRead(t, role, ogProduct, ids(ogProduct1.id, ogProduct2.id), ogLastDays()).GetOngoingById().GetItems()
		imCount(t, "Product 1 row: ongoing transaction count 1", items[ogProduct1.id].GetOngoingTransactionCount(), 1)
		imCount(t, "Product 1 row: ongoing count 10", items[ogProduct1.id].GetOngoingCount(), 10)
		imCount(t, "Product 2 row: ongoing transaction count 1", items[ogProduct2.id].GetOngoingTransactionCount(), 1)
		imCount(t, "Product 2 row: ongoing count 5", items[ogProduct2.id].GetOngoingCount(), 5)
	})
}

// 15 — selling:all (supplier; restock of 10 Product 1 from Supplier 1, ongoing · return of 2 Product 2 from a
// Supplier 2 batch, ongoing), call MetricData → Supplier 1 row: ongoing count 10 · Supplier 2 row: ongoing count 2.
func TestAssetMetricAcceptance_15_ARestockAndAReturnBySupplier(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		b.stock(t, ogProduct2, 5)

		b.restock(t, daysAgo(1), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})
		b.returning(t, 9001, b.take(t, ogProduct2, 2), ogTime(daysAgo(0)), nil)

		items := b.ogRead(t, role, ogSupply, ids(ogSupplier1, ogSupplier2), ogLastDays()).GetOngoingById().GetItems()
		imCount(t, "Supplier 1 row: ongoing count 10", items[ogSupplier1].GetOngoingCount(), 10)
		imCount(t, "Supplier 2 row: ongoing count 2", items[ogSupplier2].GetOngoingCount(), 2)
	})
}

// 16 — warehouse:all (team; restock of 10 Product 1 by Selling 1 into Warehouse 1, ongoing · restock of 5 Product 1 by
// Selling 2 into Warehouse 1, ongoing), call MetricData → Selling 1 row: ongoing count 10 · Selling 2 row: ongoing
// count 5. Read by Warehouse 1's people.
func TestAssetMetricAcceptance_16_TwoSellersIntoOneWarehouse(t *testing.T) {
	imEachRole(t, imWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		b.restock(t, daysAgo(1), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})
		b.restock(t, daysAgo(1), ogSelling2, ogWarehouse1, octLine{ogProduct1Of2, 5})

		items := b.ogRead(t, role, ogTeam, ids(ogSelling1, ogSelling2), ogLastDays()).GetOngoingById().GetItems()
		imCount(t, "Selling 1 row: ongoing count 10", items[ogSelling1].GetOngoingCount(), 10)
		imCount(t, "Selling 2 row: ongoing count 5", items[ogSelling2].GetOngoingCount(), 5)
	})
}

// 17 — selling:all (warehouse; restock of 10 Product 1 into Warehouse 1, ongoing · transfer of 5 Product 1 from
// Warehouse 1 to Warehouse 2, ongoing), call MetricData → Warehouse 1 row: ongoing count 10 · Warehouse 2 row: ongoing
// count 5, the warehouse it heads to.
func TestAssetMetricAcceptance_17_UnderTheWarehouseItHeadsTo(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		b.stock(t, ogProduct1, 5)

		b.restock(t, daysAgo(1), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})
		b.transfer(t, daysAgo(0), 5)

		items := b.ogRead(t, role, ogHouse, ids(ogWarehouse1, ogWarehouse2), ogLastDays()).GetOngoingById().GetItems()
		imCount(t, "Warehouse 1 row: ongoing count 10", items[ogWarehouse1].GetOngoingCount(), 10)
		imCount(t, "Warehouse 2 row: ongoing count 5, the warehouse it heads to", items[ogWarehouse2].GetOngoingCount(), 5)
	})
}

// 18 — warehouse:all (daily; restock of 10 Product 1 by Selling 1 into Warehouse 1, ongoing), call MetricData →
// ongoing count 10 · ongoing amount not given — UNSET on the answer the warehouse receives, never 0.
func TestAssetMetricAcceptance_18_AWarehouseGetsNoAmount(t *testing.T) {
	imEachRole(t, imWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		b.restock(t, daysAgo(1), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10})

		row := b.today(t, role)
		imCount(t, "ongoing count 10", row.GetOngoingCount(), 10)

		if row.OngoingAmount != nil {
			t.Errorf("ongoing amount not given: %v — want UNSET", *row.OngoingAmount)
		}
	})
}
