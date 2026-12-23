package inventory_v1_test

import (
	"slices"
	"testing"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
)

// A WINDOW THAT RUNS PAST TODAY — this month by day, say. The screen asks every period of its window (the time spine,
// frontend features/analytic/provider.ts `timeSpine`), so a day after today is asked too. A position is read at its
// period's last day, cut by the window and never after today (a-position-is-its-own-stat-type): a day after today
// reads TODAY's position, as the hand-written read answered it; a movement has nothing there. A search ranks only the
// periods that have begun — never a day still to come.
//
// Pinned before the move onto the generated code (backlog #468) and after it: a time group's query holds the window's
// periods, and the fill picks the asked ones — the days after today among them.

// Ready stock: a day after today reads today's 9 · 12.000 (readyBook).
func TestInventoryMetric_ADayAfterTodayReadsTodaysReadyStock(t *testing.T) {
	f := readyBook(t)

	window := windowOf(dayOf(3), dayOf(-3))
	asked := []string{dayOf(-1), dayOf(-3), dayOf(0)}

	byDay := mustRead(t, f.svc, readySeller, otMelati, readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		dayKeys(asked...), window).GetReadyByDay().GetItems()

	for _, day := range asked {
		wantReady(t, day, byDay[day], readySeries[0])
	}

	days, err := searchMetric(f.svc, readySeller, otMelati, readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		"on_hand_count", analytic_basev1.SortType_SORT_TYPE_DESC, 0, 10, window)
	if err != nil {
		t.Fatalf("search the days: %v", err)
	}

	want := []string{dayOf(0), dayOf(2), dayOf(1), dayOf(3)}
	if got := days.GetKeys().GetDays().GetDays(); !slices.Equal(got, want) || days.GetHasNext() {
		t.Fatalf("days by on hand = %v (has next %v) — want %v: no day after today is ranked", got, days.GetHasNext(), want)
	}
}

// Warehouse Transfer — movements only since the owner's sixteen fields (in transit left for Ongoing Stock): a day after
// today has nothing, and no day after today is ranked.
func TestInventoryMetric_ADayAfterTodayHasNoTransfer(t *testing.T) {
	f := transferBook(t)

	window := windowOf(dayOf(3), dayOf(-3))

	byDay := mustRead(t, f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		dayKeys(dayOf(-2), dayOf(0)), window).GetTransferByDay().GetItems()

	wantTransfer(t, "today", byDay[dayOf(0)], transferDays[0])
	wantTransfer(t, "2 days ahead", byDay[dayOf(-2)], transferWant{})

	days, err := searchMetric(f.svc, transferSeller, otMelati, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		"sent_count", analytic_basev1.SortType_SORT_TYPE_DESC, 0, 10, window)
	if err != nil {
		t.Fatalf("search the days: %v", err)
	}

	// 3 ago 2 created, today 1, 2 ago its accept (none created), yesterday the cancel's -2.
	want := []string{dayOf(3), dayOf(0), dayOf(2), dayOf(1)}
	if got := days.GetKeys().GetDays().GetDays(); !slices.Equal(got, want) || days.GetHasNext() {
		t.Fatalf("days by out created = %v (has next %v) — want %v: no day after today is ranked", got, days.GetHasNext(), want)
	}
}
