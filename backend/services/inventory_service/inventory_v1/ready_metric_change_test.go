package inventory_v1_test

import (
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
)

// READY STOCK'S CHANGE (ready-stock-moves-to-assets-with-its-change) — the position at a period's END minus at its
// START, the sum of its days' change rows: from its first day, cut by the window's start, through its edge, cut by the
// window's end and never after today. A MOVEMENT, so it adds up over periods. On readyBook's week (ready_metric_data_test.go)
// the days' changes are readySeries' differences:
//
//	7 ago      nothing
//	6 ago      +10 · +10.000   the restock
//	5 ago       −3 ·  −3.000   the take
//	4 ago        0 ·  +3.500   the price correction — the value moves, no unit
//	3 ago       −2 ·  −3.000   the transfer leaves A (in transit — in nobody's stock)
//	2 ago       +2 ·  +3.000   B accepts it
//	yesterday   −1 ·  −1.500   1 lost at A
//	today       +3 ·  +3.000   the take released

// readyAt is the hand-computed position `back` days ago: the series, nothing before it, today's for a day to come.
func readyAt(back int) readyWant {
	return readySeries[max(back, 0)]
}

// readyChangeOver is the change from `from` days ago through `to` days ago: the position at `to`'s end minus at the
// end of the day before `from` — nothing when the span is empty.
func readyChangeOver(from, to int) readyWant {
	if from < to {
		return readyWant{}
	}

	end, start := readyAt(to), readyAt(from+1)

	return readyWant{end.units - start.units, end.value - start.value}
}

func wantChange(t *testing.T, what string, got *inventoryv1.InventoryReadyMetric, want readyWant) {
	t.Helper()

	if got.GetChangeCount() != want.units || !san_money.Equal(got.GetChangeAmount(), want.value) {
		t.Fatalf("%s changed %d, Rp %v — want %d, Rp %v", what, got.GetChangeCount(), got.GetChangeAmount(), want.units, want.value)
	}
}

func readySummary(t *testing.T, f *wtFixture, from, to int) *inventoryv1.InventoryReadyMetric {
	t.Helper()

	return mustRead(t, f.svc, readySeller, otMelati, readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil,
		windowOf(dayOf(from), dayOf(to))).GetReadySummary()
}

// Each day's change is its own difference; the headline's is the window's end minus the day before its start — never
// the positions' sum; an id row's the same per key, and the keys add up to the headline. Every reader is given it: a
// warehouse its own, root everything, another seller nothing.
func TestReadyMetric_TheChangeIsTheEndMinusTheStart(t *testing.T) {
	f := readyBook(t)

	keys := make([]string, 0, len(readySeries))
	for back := range readySeries {
		keys = append(keys, dayOf(back))
	}

	byDay := mustRead(t, f.svc, readySeller, otMelati, readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		dayKeys(keys...)).GetReadyByDay().GetItems()

	for back := range readySeries {
		wantChange(t, dayOf(back), byDay[dayOf(back)], readyChangeOver(back, back))
	}

	wantChange(t, "the week's headline (+9, +Rp 12.000)", readySummary(t, f, 7, 0), readyChangeOver(7, 0))
	wantChange(t, "a window ending 3 days ago (+5, +Rp 7.500)", readySummary(t, f, 7, 3), readyChangeOver(7, 3))
	wantChange(t, "4 ago to yesterday — the correction's value without a unit (−1, +Rp 2.000)", readySummary(t, f, 4, 1),
		readyChangeOver(4, 1))

	// By warehouse over 4 ago to yesterday: A 7 · 7.000 → 4 · 6.000, B 0 → 2 · 3.000 — the headline's −1 · +2.000.
	byWarehouse := mustRead(t, f.svc, readySeller, otMelati, readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE,
		ids(wtA, wtB), windowOf(dayOf(4), dayOf(1))).GetReadyById().GetItems()
	wantChange(t, "A from 4 ago to yesterday", byWarehouse[wtA], readyWant{-3, -1_000})
	wantChange(t, "B from 4 ago to yesterday", byWarehouse[wtB], readyWant{2, 3_000})

	whole := readyChangeOver(4, 1)
	if byWarehouse[wtA].GetChangeCount()+byWarehouse[wtB].GetChangeCount() != whole.units ||
		!san_money.Equal(byWarehouse[wtA].GetChangeAmount()+byWarehouse[wtB].GetChangeAmount(), whole.value) {
		t.Fatalf("the warehouses' changes do not add up to the headline's %+v", whole)
	}

	week := []*analytic_basev1.FilterItem{windowOf(dayOf(7), dayOf(0))}

	wantChange(t, "Gudang A, its own change", mustRead(t, f.svc, asRole(1, role_basev1.Role_ROLE_WAREHOUSE_STAFF), wtA,
		readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil, week...).GetReadySummary(), readyWant{7, 9_000})
	wantChange(t, "root", mustRead(t, f.svc, asRole(1, role_basev1.Role_ROLE_ROOT), 1,
		readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil, week...).GetReadySummary(), readyWant{9, 12_000})
	wantChange(t, "Sinar", mustRead(t, f.svc, asRole(1, role_basev1.Role_ROLE_SELLING_OWNER), otSinar,
		readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil, week...).GetReadySummary(), readyWant{})
}

// readyDay is `back` days ago as a calendar day at UTC midnight, like every parsed key.
func readyDay(back int) time.Time {
	d := daysAgo(back)

	return time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, time.UTC)
}

// readyPeriod is the first and last day of the `group` period holding `day`.
func readyPeriod(group analytic_basev1.GroupType, day time.Time) (time.Time, time.Time) {
	switch group {
	case analytic_basev1.GroupType_GROUP_TYPE_WEEKLY:
		start := day.AddDate(0, 0, -((int(day.Weekday()) + 6) % 7))
		return start, start.AddDate(0, 0, 6)
	case analytic_basev1.GroupType_GROUP_TYPE_MONTHLY:
		start := time.Date(day.Year(), day.Month(), 1, 0, 0, 0, 0, time.UTC)
		return start, start.AddDate(0, 1, -1)
	default:
		start := time.Date(day.Year(), time.January, 1, 0, 0, 0, 0, time.UTC)
		return start, start.AddDate(1, 0, -1)
	}
}

// A week's, a month's and a year's change over a window starting 4 days ago: each period's first day CUT BY THE
// WINDOW'S START — its change is from that day, never the period's own first day — through its edge, and the sum of its
// days'. Asked again with the period before the window's first: that period is wholly before the window, so it changed
// nothing in it, and the first period still starts at the window's start.
func TestReadyMetric_APeriodsChangeIsCutByTheWindowsStart(t *testing.T) {
	f := readyBook(t)

	const from = 4

	window := windowOf(dayOf(from), dayOf(0))
	today := readyDay(0)

	days := make([]string, 0, from+1)
	for back := from; back >= 0; back-- {
		days = append(days, dayOf(back))
	}

	byDay := mustRead(t, f.svc, readySeller, otMelati, readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		dayKeys(days...), window).GetReadyByDay().GetItems()

	for _, group := range []analytic_basev1.GroupType{
		analytic_basev1.GroupType_GROUP_TYPE_WEEKLY,
		analytic_basev1.GroupType_GROUP_TYPE_MONTHLY,
		analytic_basev1.GroupType_GROUP_TYPE_YEARLY,
	} {
		// Each period's in-window days: the earliest (its start, cut) and the latest (its edge), as `back`s.
		type span struct{ start, edge int }

		periods := map[string]span{}

		for back := from; back >= 0; back-- {
			start, _ := readyPeriod(group, readyDay(back))
			key := start.Format("2006-01-02")

			s, ok := periods[key]
			if !ok {
				s.start = back
			}

			s.edge = back
			periods[key] = s
		}

		keys := make([]string, 0, len(periods)+1)
		for key := range periods {
			keys = append(keys, key)
		}

		slices.Sort(keys)

		rows := mustRead(t, f.svc, readySeller, otMelati, readyMetricID, group, dayKeys(keys...), window).GetReadyByDay().GetItems()

		for key, s := range periods {
			what := group.String() + " " + key
			wantChange(t, what, rows[key], readyChangeOver(s.start, s.edge))
			wantReady(t, what, rows[key], readyAt(s.edge))

			var sum readyWant
			for back := s.start; back >= s.edge; back-- {
				sum.units += byDay[dayOf(back)].GetChangeCount()
				sum.value += byDay[dayOf(back)].GetChangeAmount()
			}

			wantChange(t, what+", the sum of its days'", rows[key], sum)
		}

		// The period before the window's first: wholly before the window.
		first, _ := time.Parse("2006-01-02", keys[0])
		before, beforeEnd := readyPeriod(group, first.AddDate(0, 0, -1))
		beforeKey := before.Format("2006-01-02")

		rows = mustRead(t, f.svc, readySeller, otMelati, readyMetricID, group, dayKeys(append(keys, beforeKey)...), window).
			GetReadyByDay().GetItems()

		wantChange(t, group.String()+" "+beforeKey+", before the window", rows[beforeKey], readyWant{})
		wantReady(t, group.String()+" "+beforeKey+", its own end", rows[beforeKey],
			readyAt(int(today.Sub(beforeEnd).Hours()/24)))

		for key, s := range periods {
			wantChange(t, group.String()+" "+key+" beside an earlier period", rows[key], readyChangeOver(s.start, s.edge))
		}
	}
}

// A window running past today reads its change only to today: a stock change written TOMORROW (a take on the
// transaction's clock a day ahead) is no part of today's change, a day after today changes nothing and holds today's
// position, and the headline's change ends today.
func TestReadyMetric_AChangeReadsOnlyToToday(t *testing.T) {
	f := readyBook(t)

	_, err := f.svc.OrderTransactionCreate(on(ctxUser(8), -1), connect.NewRequest(&inventoryv1.OrderTransactionCreateRequest{
		TeamId: otMelati, IdempotencyKey: "key-ready-tomorrow", WarehouseId: wtA, Lines: []*inventoryv1.OrderTransactionLine{line(wtKaosHitam, 2)},
	}))
	if err != nil {
		t.Fatalf("take 2 tomorrow: %v", err)
	}

	var ahead int64

	err = f.db.Raw(`SELECT count(*) FROM inventory_stock_daily_changes WHERE day > ?`, dayOf(0)).Scan(&ahead).Error
	if err != nil || ahead == 0 {
		t.Fatalf("tomorrow's change rows = %d (%v) — the test needs one", ahead, err)
	}

	window := windowOf(dayOf(3), dayOf(-3))

	byDay := mustRead(t, f.svc, readySeller, otMelati, readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		dayKeys(dayOf(0), dayOf(-1)), window).GetReadyByDay().GetItems()
	wantChange(t, "today", byDay[dayOf(0)], readyChangeOver(0, 0))
	wantChange(t, "tomorrow — not read", byDay[dayOf(-1)], readyWant{})
	wantReady(t, "tomorrow holds today's", byDay[dayOf(-1)], readySeries[0])

	headline := mustRead(t, f.svc, readySeller, otMelati, readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil,
		window).GetReadySummary()
	wantChange(t, "the headline, 3 ago through today (+2, +Rp 1.500)", headline, readyChangeOver(3, 0))
	wantReady(t, "the headline, today's", headline, readySeries[0])

	byWarehouse := mustRead(t, f.svc, readySeller, otMelati, readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE,
		ids(wtA), window).GetReadyById().GetItems()
	wantChange(t, "A, 3 ago through today: 7 · 10.500 → 7 · 9.000", byWarehouse[wtA], readyWant{0, -1_500})
}

// Both change fields sort — a search reads and ranks by each (Select narrows the answer to it) — and a warehouse may
// rank by the change AMOUNT, which it is given (unlike Ongoing stock's amount).
func TestReadyMetric_SortsByItsChange(t *testing.T) {
	f := readyBook(t)

	for _, c := range []struct {
		field string
		want  []string
	}{
		// +10, +3, +2, 0, −1, −2, −3 — 7 days ago held and changed nothing, so it is no row.
		{"change_count", []string{dayOf(6), dayOf(0), dayOf(2), dayOf(4), dayOf(1), dayOf(3), dayOf(5)}},
		// +10.000, +3.500, +3.000 twice (the later day first), −1.500, −3.000 twice.
		{"change_amount", []string{dayOf(6), dayOf(4), dayOf(0), dayOf(2), dayOf(1), dayOf(3), dayOf(5)}},
	} {
		days, err := searchMetric(f.svc, readySeller, otMelati, readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
			c.field, analytic_basev1.SortType_SORT_TYPE_DESC, 0, 10)
		if err != nil {
			t.Fatalf("search days by %s: %v", c.field, err)
		}

		if got := days.GetKeys().GetDays().GetDays(); !slices.Equal(got, c.want) {
			t.Fatalf("days by %s = %v — want %v", c.field, got, c.want)
		}
	}

	asc, err := searchMetric(f.svc, readySeller, otMelati, readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		"change_count", analytic_basev1.SortType_SORT_TYPE_ASC, 0, 2)
	if err != nil {
		t.Fatalf("search days by change_count asc: %v", err)
	}

	if got := asc.GetKeys().GetDays().GetDays(); !slices.Equal(got, []string{dayOf(5), dayOf(3)}) || !asc.GetHasNext() {
		t.Fatalf("days by change_count asc = %v (has next %v) — want 5 and 3 days ago, more after", got, asc.GetHasNext())
	}

	for _, field := range []string{"change_count", "change_amount"} {
		products, err := searchMetric(f.svc, asRole(1, role_basev1.Role_ROLE_WAREHOUSE_ADMIN), wtA, readyMetricID,
			analytic_basev1.GroupType_GROUP_TYPE_PRODUCT, field, analytic_basev1.SortType_SORT_TYPE_DESC, 0, 10)
		if err != nil {
			t.Fatalf("a warehouse ranking by %s: %v — Ready stock's change is the warehouse's to read", field, err)
		}

		if got := products.GetKeys().GetIds().GetIds(); !slices.Equal(got, []uint64{wtKaosHitam}) {
			t.Fatalf("A's products by %s = %v — want Kaos Hitam", field, got)
		}
	}
}

// A key whose only figure is a change now RANKS (the search keeps a key with any figure past dust): Product 2,
// emptied yesterday, holds nothing at the window's end but changed −5 in it — a row beside Product 1's 10.
func TestReadyMetric_AKeyWithOnlyAChangeRanks(t *testing.T) {
	b := newOgBook(t)
	b.stockAt(t, daysAgo(5), ogProduct1, 10)
	b.stockAt(t, daysAgo(5), ogProduct2, 5)
	b.takeAt(t, daysAgo(1), ogProduct2, 5)

	products, err := searchMetric(b.svc, asRole(1, role_basev1.Role_ROLE_SELLING_OWNER), ogSelling1, readyMetricID,
		analytic_basev1.GroupType_GROUP_TYPE_PRODUCT, "on_hand_count", analytic_basev1.SortType_SORT_TYPE_DESC, 0, 10,
		ogLastDays())
	if err != nil {
		t.Fatalf("search products: %v", err)
	}

	if got := products.GetKeys().GetIds().GetIds(); !slices.Equal(got, []uint64{ogProduct1.id, ogProduct2.id}) {
		t.Fatalf("products by on hand = %v — want Product 1, then Product 2 (nothing on hand, a change of −5)", got)
	}

	rows := mustRead(t, b.svc, asRole(1, role_basev1.Role_ROLE_SELLING_OWNER), ogSelling1, readyMetricID,
		analytic_basev1.GroupType_GROUP_TYPE_PRODUCT, ids(ogProduct2.id), ogLastDays()).GetReadyById().GetItems()
	wantReady(t, "Product 2 at today's end", rows[ogProduct2.id], readyWant{})
	wantChange(t, "Product 2 over the last days", rows[ogProduct2.id], readyWant{-5, -50_000})
}
