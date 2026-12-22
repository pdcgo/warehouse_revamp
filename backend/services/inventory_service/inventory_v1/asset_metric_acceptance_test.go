package inventory_v1_test

import (
	"testing"
	"time"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// THE ASSETS `unittest` ACCEPTANCE GIVENS — docs/acceptances/analytic/asset_metric.md: Ongoing Stock's 2–7 and 10–18,
// Ready Stock's 21–25 — one test per id (TestAssetMetricAcceptance_<id>_…), one subtest per role the given names
// (`selling:all` = the selling owner, admin and CS; `warehouse:all` = the warehouse owner, admin and staff), each on a
// fresh fixture (asset_metric_fixture_test.go). The WHEN is InventoryAnalyticService/MetricData as the app serves it —
// the validator and the REAL access interceptor (imServe), so each role's run proves the request_policy admits it and
// reads as the reader the interceptor resolved. Givens 1, 19, 20 and 26–27 are screens (#518), 8–9 the write side's
// integration test.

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

// ═════ ready stock ═════════════════════════════════════════════════════════════════════════════════════════════

// 21 — selling:all warehouse:all (monthly; 20 Product 1 ready at November's end · 10 accepted and 5 sold in December),
// call MetricData → December's ready count 25 · December's change count +5, the sum of its days' changes. Last year's
// November and December, so both months are whole; the 20 come in on 10 November, the 10 on 5 December, the 5 leave
// on 20 December. Read by Selling 1's people and by Warehouse 1's, where the units sit.
func TestAssetMetricAcceptance_21_AMonthsChangeIsTheSumOfItsDays(t *testing.T) {
	imEachRole(t, imEveryone, func(t *testing.T, role role_basev1.Role) {
		y := time.Now().In(metricWIB).Year() - 1
		nov, dec := ogAt(y, time.November, 1).Format("2006-01-02"), ogAt(y, time.December, 1).Format("2006-01-02")
		decEnd := ogAt(y, time.December, 31).Format("2006-01-02")

		b := newOgBook(t)
		b.stockAt(t, ogAt(y, time.November, 10), ogProduct1, 20)
		b.stockAt(t, ogAt(y, time.December, 5), ogProduct1, 10)
		b.takeAt(t, ogAt(y, time.December, 20), ogProduct1, 5)

		months := b.readyRead(t, role, ogMonthly, dayKeys(nov, dec), windowOf(nov, decEnd)).GetReadyByDay().GetItems()
		imCount(t, "November's ready count 20, the month's ground", months[nov].GetOnHandCount(), 20)
		imCount(t, "December's ready count 25", months[dec].GetOnHandCount(), 25)
		imCount(t, "December's change count +5", months[dec].GetChangeCount(), 5)

		decDays := make([]string, 0, 31)
		for d := 1; d <= 31; d++ {
			decDays = append(decDays, ogAt(y, time.December, d).Format("2006-01-02"))
		}

		days := b.readyRead(t, role, ogDaily, dayKeys(decDays...), windowOf(dec, decEnd)).GetReadyByDay().GetItems()

		var units int64

		var value float64

		for _, day := range decDays {
			units += days[day].GetChangeCount()
			value += days[day].GetChangeAmount()
		}

		imCount(t, "December's change count, the sum of its days' changes", months[dec].GetChangeCount(), units)

		amount := months[dec].GetChangeAmount()
		imMoney(t, "December's change amount, the sum of its days' (+Rp 100.000 in, Rp 50.000 sold)", &amount, value)
		imMoney(t, "December's change amount +Rp 50.000", &amount, 50_000)
	})
}

// 22 — selling:all (daily; 20 Product 1 ready · revalued from Rp 10.000 to Rp 12.000 a unit today), call MetricData →
// change count 0 · change amount +Rp 40.000. Ready since yesterday, so today's only change is the revaluation's.
func TestAssetMetricAcceptance_22_ARevaluationMovesTheAmountNotTheCount(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		b.stockAt(t, daysAgo(1), ogProduct1, 20)
		b.revalue(t, daysAgo(0), ogProduct1, 12_000)

		row := b.readyToday(t, role)
		imCount(t, "change count 0", row.GetChangeCount(), 0)

		amount := row.GetChangeAmount()
		imMoney(t, "change amount +Rp 40.000", &amount, 40_000)
	})
}

// 23 — warehouse:all (daily; restock of 10 Product 1 by Selling 1 accepted into Warehouse 1 today), call MetricData →
// change count +10 · change amount +Rp 100.000 GIVEN — on the answer the warehouse receives
// (a-warehouse-sees-ready-value-but-a-shelf-only-units), unlike Ongoing Stock's amount (given 18).
func TestAssetMetricAcceptance_23_AWarehouseIsGivenTheChangeAmount(t *testing.T) {
	imEachRole(t, imWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		b.stockAt(t, daysAgo(0), ogProduct1, 10)

		row := b.readyToday(t, role)
		imCount(t, "change count +10", row.GetChangeCount(), 10)

		amount := row.GetChangeAmount()
		imMoney(t, "change amount +Rp 100.000 given", &amount, 100_000)
	})
}

// 24 — selling:all (warehouse; 20 Product 1 ready at Warehouse 1 · transfer of 5 Product 1 from Warehouse 1 to
// Warehouse 2 made today), call MetricData → Warehouse 1 row: change count −5, the 5 now in Ongoing Stock. The 20 came
// in five days ago, before the window (the last three days); the 5 head to Warehouse 2, so Ongoing Stock shows them
// under it.
func TestAssetMetricAcceptance_24_ATransferLeavesTheSendingWarehouse(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		b.stockAt(t, daysAgo(5), ogProduct1, 20)
		b.transfer(t, daysAgo(0), 5)

		ready := b.readyRead(t, role, ogHouse, ids(ogWarehouse1, ogWarehouse2), ogLastDays()).GetReadyById().GetItems()
		imCount(t, "Warehouse 1 row: change count −5", ready[ogWarehouse1].GetChangeCount(), -5)
		imCount(t, "Warehouse 2 row: nothing ready yet", ready[ogWarehouse2].GetChangeCount(), 0)

		ongoing := b.ogRead(t, role, ogHouse, ids(ogWarehouse1, ogWarehouse2), ogLastDays()).GetOngoingById().GetItems()
		imCount(t, "the 5 now in Ongoing Stock, under Warehouse 2", ongoing[ogWarehouse2].GetOngoingCount(), 5)
	})
}

// 25 — selling:all (product; 10 Product 1 and 5 Product 2 accepted today), call MetricData → Product 1 row: change
// count +10 · Product 2 row: change count +5. One restock carrying both lines.
func TestAssetMetricAcceptance_25_EachProductRowItsOwnChange(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := newOgBook(t)
		r := b.restock(t, daysAgo(0), ogSelling1, ogWarehouse1, octLine{ogProduct1, 10}, octLine{ogProduct2, 5})
		b.accept(t, r, daysAgo(0))

		items := b.readyRead(t, role, ogProduct, ids(ogProduct1.id, ogProduct2.id), ogLastDays()).GetReadyById().GetItems()
		imCount(t, "Product 1 row: change count +10", items[ogProduct1.id].GetChangeCount(), 10)
		imCount(t, "Product 2 row: change count +5", items[ogProduct2.id].GetChangeCount(), 5)
	})
}
