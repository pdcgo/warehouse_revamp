package liability_v1_test

import (
	"slices"
	"testing"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
)

// LiabilityAnalyticService/MetricSearch: it ranks by the field's own definition — a position (Awal, Akhir) and a
// movement (Perubahan) alike — the key DESC breaks a tie, a page reads limit + 1 for has_next, and the order is the one
// the fill's numbers give.

// lmRankSeed: Selling 1 owes Warehouse 1 Rp 300.000 since 2 March; owes Warehouse 2 Rp 100.000 since 2 March and
// Rp 200.000 more on 6 March (Akhir Rp 300.000 — a tie with Warehouse 1); owes the other team Rp 50.000 from 6 March.
// The window is 5–6 March.
func lmRankSeed(t *testing.T) (*lmWorld, []*analytic_basev1.FilterItem) {
	t.Helper()

	w := lmSeed(t)

	w.oweAt(t, balSelling1, balWarehouse1, 300_000, wibAt("2026-03-02", 10, 0))
	w.oweAt(t, balSelling1, lmWarehouse2, 100_000, wibAt("2026-03-02", 11, 0))
	w.oweAt(t, balSelling1, lmWarehouse2, 200_000, wibAt("2026-03-06", 10, 0))
	w.oweAt(t, balSelling1, lmOther, 50_000, wibAt("2026-03-06", 11, 0))

	return w, lmWindow("2026-03-05", "2026-03-06")
}

// Each field kind ranks by its own figure: Awal (a position at the window's start), Akhir (at its end), Perubahan (a
// movement), either way; the key DESC breaks the Akhir tie; a page of 2 says another follows.
func TestLiabilityMetricSearch_RanksByEachFieldTheKeyBreakingTies(t *testing.T) {
	w, window := lmRankSeed(t)

	cases := []struct {
		field string
		asc   bool
		limit int32
		want  []uint64
		next  bool
	}{
		// Akhir: Warehouse 1 and 2 both Rp 300.000 — the higher id first; the other team Rp 50.000.
		{"payable_closing", false, 20, []uint64{lmWarehouse2, balWarehouse1, lmOther}, false},
		{"payable_closing", false, 2, []uint64{lmWarehouse2, balWarehouse1}, true},
		// Awal: Warehouse 1 Rp 300.000, Warehouse 2 Rp 100.000, the other team nothing yet.
		{"payable_opening", false, 20, []uint64{balWarehouse1, lmWarehouse2, lmOther}, false},
		// Perubahan, ascending: Warehouse 1 Rp 0, the other team Rp 50.000, Warehouse 2 Rp 200.000.
		{"payable_change", true, 20, []uint64{balWarehouse1, lmOther, lmWarehouse2}, false},
	}

	for _, c := range cases {
		res := w.search(t, lmSearchRequest(balSelling1, lmCounterparty, window, lmPayable, c.field, c.asc, c.limit))

		if !slices.Equal(searchedIDs(res), c.want) || res.GetHasNext() != c.next {
			t.Errorf("by %s (asc %v, limit %d): %v has_next %v — want %v has_next %v",
				c.field, c.asc, c.limit, searchedIDs(res), res.GetHasNext(), c.want, c.next)
		}
	}

	// A time group ranks its periods the same way: 6 March closes owing Rp 650.000, 5 March Rp 400.000.
	days := searchedDays(w.search(t, lmSearchRequest(balSelling1, lmDaily, window, lmPayable, "payable_closing", false, 20)))
	if !slices.Equal(days, []string{"2026-03-06", "2026-03-05"}) {
		t.Errorf("days by Akhir: %v — want 6 then 5 March", days)
	}

	days = searchedDays(w.search(t, lmSearchRequest(balSelling1, lmDaily, window, lmPayable, "payable_change", true, 20)))
	if !slices.Equal(days, []string{"2026-03-05", "2026-03-06"}) {
		t.Errorf("days by Perubahan ascending: %v — want 5 then 6 March", days)
	}

	// The receivable side has no pair owed to Selling 1: every key is a quiet one, ranked by id.
	keys := searchedIDs(w.search(t, lmSearchRequest(balSelling1, lmCounterparty, window, lmReceivable, "receivable_closing", false, 20)))
	if !slices.Equal(keys, []uint64{lmOther, lmWarehouse2, balWarehouse1}) {
		t.Errorf("by Piutang Akhir: %v — want every pair at Rp 0, the key DESC", keys)
	}
}

// THE SEARCH AND THE FILL ARE ONE COMPUTATION (measureSQL): the order a search returns is the order of the numbers the
// fill answers for the same keys — for every field, by counterparty and by day.
func TestLiabilityMetricSearch_RanksByTheNumbersTheFillAnswers(t *testing.T) {
	w, window := lmRankSeed(t)

	for _, field := range []string{"payable_opening", "payable_closing", "payable_change"} {
		ids := searchedIDs(w.search(t, lmSearchRequest(balSelling1, lmCounterparty, window, lmPayable, field, false, 20)))
		rows := w.data(t, lmRequest(balSelling1, lmCounterparty, window, lmIDs(ids...), lmPayable))

		values := []float64{}
		for _, id := range ids {
			values = append(values, lmField(byID(t, rows, 0, id), field))
		}

		lmNonIncreasing(t, "counterparty by "+field, values)

		days := searchedDays(w.search(t, lmSearchRequest(balSelling1, lmDaily, window, lmPayable, field, false, 20)))
		dayRows := w.data(t, lmRequest(balSelling1, lmDaily, window, lmDays(days...), lmPayable))

		values = values[:0]
		for _, day := range days {
			values = append(values, lmField(byDay(t, dayRows, 0, day), field))
		}

		lmNonIncreasing(t, "day by "+field, values)
	}
}

func lmField(f figures, field string) float64 {
	switch field {
	case "payable_opening", "receivable_opening":
		return f.opening
	case "payable_closing", "receivable_closing":
		return f.closing
	}

	return f.change
}

func lmNonIncreasing(t *testing.T, label string, values []float64) {
	t.Helper()

	for i := 1; i < len(values); i++ {
		if values[i] > values[i-1] && !san_money.Equal(values[i], values[i-1]) {
			t.Errorf("%s: %v is not in the search's descending order", label, values)
		}
	}
}
