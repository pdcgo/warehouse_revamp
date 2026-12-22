package liability_v1_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
)

// LiabilityAnalyticService/MetricData's own rules beyond the acceptance givens (liability_metric_acceptance_test.go):
// the per-pair split, the Jakarta edges at their exact instants, the twin with the tiles, the key set, the headline as
// the sum of its rows, and the narrowed fill.

var lmSummary = analytic_basev1.GroupType_GROUP_TYPE_SUMMARY

// A PAIR COUNTS ON ONE SIDE ONLY, BY ITS NET (the-grain-is-the-team-pair): Selling 1 owes Warehouse 1 Rp 300.000 and is
// owed Rp 200.000 by Warehouse 2 — Hutang Rp 300.000 and Piutang Rp 200.000, in the headline and in a day's row; never
// the Rp 100.000 the two net to.
func TestLiabilityMetric_PositionsAreSplitPerPairNeverNetted(t *testing.T) {
	w := lmSeed(t)

	w.oweAt(t, balSelling1, balWarehouse1, 300_000, wibAt("2026-03-10", 10, 0))
	w.oweAt(t, lmWarehouse2, balSelling1, 200_000, wibAt("2026-03-10", 11, 0))

	window := lmWindow("2026-03-10", "2026-03-10")

	headline := w.data(t, lmRequest(balSelling1, lmSummary, window, nil, lmPayable, lmReceivable))
	wantFigures(t, "the Hutang headline", summaryOf(headline, 0), 0, 300_000, 300_000)
	wantFigures(t, "the Piutang headline", summaryOf(headline, 1), 0, 200_000, 200_000)

	day := w.data(t, lmRequest(balSelling1, lmDaily, window, lmDays("2026-03-10"), lmPayable, lmReceivable))
	wantFigures(t, "10 March's Hutang", byDay(t, day, 0, "2026-03-10"), 0, 300_000, 300_000)
	wantFigures(t, "10 March's Piutang", byDay(t, day, 1, "2026-03-10"), 0, 200_000, 200_000)

	// And on the next day, carried in: the opening total is split per pair too.
	next := w.data(t, lmRequest(balSelling1, lmDaily, lmWindow("2026-03-11", "2026-03-11"), lmDays("2026-03-11"), lmPayable, lmReceivable))
	wantFigures(t, "11 March's Hutang", byDay(t, next, 0, "2026-03-11"), 300_000, 300_000, 0)
	wantFigures(t, "11 March's Piutang", byDay(t, next, 1, "2026-03-11"), 200_000, 200_000, 0)
}

// A LEG IS ITS JAKARTA DAY'S (the-liability-day-is-the-jakarta-day): one posted at 06:00 WIB on 16 March — 23:00 UTC on
// the 15th — is the 16th's, never the UTC day before.
func TestLiabilityMetric_AMorningLegIsItsJakartaDays(t *testing.T) {
	w := lmSeed(t)

	w.oweAt(t, balSelling1, balWarehouse1, 50_000, wibAt("2026-03-16", 6, 0))

	res := w.data(t, lmRequest(balSelling1, lmDaily, lmWindow("2026-03-15", "2026-03-16"), lmDays("2026-03-15", "2026-03-16"), lmPayable))

	wantFigures(t, "15 March", byDay(t, res, 0, "2026-03-15"), 0, 0, 0)
	wantFigures(t, "16 March", byDay(t, res, 0, "2026-03-16"), 0, 50_000, 50_000)
}

// THE EDGES ARE HALF-OPEN JAKARTA MIDNIGHTS: a leg posted at exactly 00:00 WIB on 16 March is the 16th's — it is not in
// the 15th's Akhir, and it IS in the 16th's movement, not in its Awal. Read on the headline and by counterparty, whose
// figures are the two probes of the window's edges.
func TestLiabilityMetric_ALegAtMidnightIsTheNewDays(t *testing.T) {
	w := lmSeed(t)

	w.oweAt(t, balSelling1, balWarehouse1, 80_000, wibAt("2026-03-16", 0, 0))

	fifteenth := lmWindow("2026-03-15", "2026-03-15")

	wantFigures(t, "15 March's headline", summaryOf(w.data(t, lmRequest(balSelling1, lmSummary, fifteenth, nil, lmPayable)), 0), 0, 0, 0)

	keys := searchedIDs(w.search(t, lmSearchRequest(balSelling1, lmCounterparty, fifteenth, lmPayable, "payable_closing", false, 20)))
	if len(keys) != 0 {
		t.Errorf("15 March's rows %v — want none: the pair's first leg is the 16th's", keys)
	}

	sixteenth := lmWindow("2026-03-16", "2026-03-16")

	wantFigures(t, "16 March's headline", summaryOf(w.data(t, lmRequest(balSelling1, lmSummary, sixteenth, nil, lmPayable)), 0), 0, 80_000, 80_000)
	wantFigures(t, "16 March's Warehouse 1",
		byID(t, w.data(t, lmRequest(balSelling1, lmCounterparty, sixteenth, lmIDs(balWarehouse1), lmPayable)), 0, balWarehouse1), 0, 80_000, 80_000)

	// The daily rows put it on the 16th as well — its Awal 0, its Akhir the leg.
	days := w.data(t, lmRequest(balSelling1, lmDaily, lmWindow("2026-03-15", "2026-03-16"), lmDays("2026-03-15", "2026-03-16"), lmPayable))
	wantFigures(t, "15 March's row", byDay(t, days, 0, "2026-03-15"), 0, 0, 0)
	wantFigures(t, "16 March's row", byDay(t, days, 0, "2026-03-16"), 0, 80_000, 80_000)
}

// THE TWIN (position_as_of.go): a window ending today reads exactly LiabilityPositionAsOf's tiles for today — which are
// LiabilityPositionList's — for every team of a ledger with debts both ways and a squared pair.
func TestLiabilityMetric_TodayIsThePositionTilesTotals(t *testing.T) {
	w := lmSeed(t)

	w.oweAt(t, balSelling1, balWarehouse1, 300_000, wibAt("2026-03-10", 10, 0))
	w.oweAt(t, balSelling1, lmWarehouse2, 120_000, lmYesterdayAt())
	w.oweAt(t, lmOther, balSelling1, 45_000.5, zeroTime)
	w.oweAt(t, balWarehouse1, balSelling2, 60_000, zeroTime)

	// A squared pair: Selling 2 owed Warehouse 2 and paid it in full.
	w.oweAt(t, balSelling2, lmWarehouse2, 70_000, lmYesterdayAt())
	paid := w.recorded(t, balSelling2, lmWarehouse2, 70_000)
	w.confirmed(t, lmWarehouse2, paid.GetId())

	today := lmDay(0)

	for _, team := range []uint64{balSelling1, balSelling2, balWarehouse1, lmWarehouse2, lmOther} {
		tiles := positionAsOf(t, w.svc, team, today)
		res := w.data(t, lmRequest(team, lmSummary, lmWindow(lmDay(-30), today), nil, lmPayable, lmReceivable))

		if !san_money.Equal(summaryOf(res, 0).closing, tiles.GetTotalPayable()) ||
			!san_money.Equal(summaryOf(res, 1).closing, tiles.GetTotalReceivable()) {
			t.Errorf("team %d: Hutang Akhir %v · Piutang Akhir %v — the tiles read %v · %v",
				team, summaryOf(res, 0).closing, summaryOf(res, 1).closing, tiles.GetTotalPayable(), tiles.GetTotalReceivable())
		}

		day := w.data(t, lmRequest(team, lmDaily, lmWindow(today, today), lmDays(today), lmPayable, lmReceivable))
		if !san_money.Equal(byDay(t, day, 0, today).closing, tiles.GetTotalPayable()) ||
			!san_money.Equal(byDay(t, day, 1, today).closing, tiles.GetTotalReceivable()) {
			t.Errorf("team %d: today's row %v · %v — the tiles read %v · %v",
				team, byDay(t, day, 0, today), byDay(t, day, 1, today), tiles.GetTotalPayable(), tiles.GetTotalReceivable())
		}
	}
}

// THE HEADLINE IS THE SUM OF THE COUNTERPARTY ROWS for a team (positions add up across keys, a-position-is-its-own-
// stat-type): Selling 1's pairs — owed both ways, one turning over inside the window, one square — summed row by row
// equal its SUMMARY, Awal, Akhir and Perubahan alike.
func TestLiabilityMetric_TheHeadlineIsTheSumOfTheCounterpartyRows(t *testing.T) {
	w := lmSeed(t)

	w.oweAt(t, balSelling1, balWarehouse1, 300_000, wibAt("2026-03-01", 10, 0))
	w.oweAt(t, lmWarehouse2, balSelling1, 90_000, wibAt("2026-03-02", 10, 0))
	w.oweAt(t, balWarehouse1, balSelling1, 500_000, wibAt("2026-03-12", 10, 0)) // Warehouse 1's pair turns over
	w.oweAt(t, balSelling1, lmOther, 40_000, wibAt("2026-03-14", 10, 0))
	w.oweAt(t, lmOther, balSelling1, 40_000, wibAt("2026-03-20", 10, 0)) // square again

	window := lmWindow("2026-03-10", "2026-03-31")

	for i, metric := range []string{lmPayable, lmReceivable} {
		field := map[string]string{lmPayable: "payable_closing", lmReceivable: "receivable_closing"}[metric]

		keys := searchedIDs(w.search(t, lmSearchRequest(balSelling1, lmCounterparty, window, metric, field, false, 20)))
		if len(keys) != 3 {
			t.Fatalf("%s rows %v — want the three pairs, the square one included", metric, keys)
		}

		rows := w.data(t, lmRequest(balSelling1, lmCounterparty, window, lmIDs(keys...), metric))

		var sum figures
		for _, key := range keys {
			row := byID(t, rows, 0, key)
			sum = figures{sum.opening + row.opening, sum.closing + row.closing, sum.change + row.change}
		}

		headline := summaryOf(w.data(t, lmRequest(balSelling1, lmSummary, window, nil, metric)), 0)
		wantFigures(t, fmt.Sprintf("%s headline (%d)", metric, i), headline, sum.opening, sum.closing, sum.change)
	}

	// And the figures themselves, so the sum cannot pass by both reading nothing.
	headline := w.data(t, lmRequest(balSelling1, lmSummary, window, nil, lmPayable, lmReceivable))
	wantFigures(t, "the Hutang headline", summaryOf(headline, 0), 300_000, 0, -300_000)
	wantFigures(t, "the Piutang headline", summaryOf(headline, 1), 90_000, 290_000, 200_000)
}

// THE KEYS: a pair with a leg before the window's END is a key — a square one too, shown at 0 — and one whose first leg
// came after it is not. Every period of the window is a row, a quiet one carrying its positions.
func TestLiabilityMetric_TheKeysAreThePairsAndEveryPeriod(t *testing.T) {
	w := lmSeed(t)

	w.oweAt(t, balSelling1, balWarehouse1, 100_000, wibAt("2026-03-02", 10, 0))
	w.oweAt(t, balWarehouse1, balSelling1, 100_000, wibAt("2026-03-03", 10, 0)) // square from the 3rd
	w.oweAt(t, balSelling1, lmWarehouse2, 25_000, wibAt("2026-03-04", 10, 0))
	w.oweAt(t, balSelling1, lmOther, 10_000, wibAt("2026-03-09", 10, 0)) // after the window

	window := lmWindow("2026-03-05", "2026-03-07")

	keys := searchedIDs(w.search(t, lmSearchRequest(balSelling1, lmCounterparty, window, lmPayable, "payable_closing", false, 20)))
	if len(keys) != 2 || keys[0] != lmWarehouse2 || keys[1] != balWarehouse1 {
		t.Fatalf("rows %v — want Warehouse 2 (owed) then the square Warehouse 1, and not the pair that began after", keys)
	}

	days := searchedDays(w.search(t, lmSearchRequest(balSelling1, lmDaily, window, lmPayable, "payable_change", false, 20)))
	if len(days) != 3 {
		t.Fatalf("days %v — want every day of the window, quiet ones included", days)
	}

	res := w.data(t, lmRequest(balSelling1, lmDaily, window, lmDays(days...), lmPayable))
	for _, day := range days {
		wantFigures(t, day, byDay(t, res, 0, day), 25_000, 25_000, 0)
	}
}

// THE FILL ANSWERS EVERY ASKED KEY: a counterparty the team has no pair with, and a day outside the window, come back
// at zero — never missing (the-fill-step-scopes-its-numbers-by-the-filters).
func TestLiabilityMetric_AnAskedKeyWithNothingIsZero(t *testing.T) {
	w := lmSeed(t)

	w.oweAt(t, balSelling1, balWarehouse1, 100_000, wibAt("2026-03-02", 10, 0))

	window := lmWindow("2026-03-05", "2026-03-06")

	byTeam := w.data(t, lmRequest(balSelling1, lmCounterparty, window, lmIDs(balWarehouse1, lmOther), lmPayable))
	wantFigures(t, "Warehouse 1", byID(t, byTeam, 0, balWarehouse1), 100_000, 100_000, 0)
	wantFigures(t, "a team with no pair", byID(t, byTeam, 0, lmOther), 0, 0, 0)

	byDays := w.data(t, lmRequest(balSelling1, lmDaily, window, lmDays("2026-03-01", "2026-03-06", "2026-03-09"), lmPayable))
	wantFigures(t, "a day before the window", byDay(t, byDays, 0, "2026-03-01"), 0, 0, 0)
	wantFigures(t, "a day of the window", byDay(t, byDays, 0, "2026-03-06"), 100_000, 100_000, 0)
	wantFigures(t, "a day after the window", byDay(t, byDays, 0, "2026-03-09"), 0, 0, 0)
}

// A PERIOD CUT BY THE RANGE HAS ITS EDGES AT THE RANGE: a yearly read from 15 December 2025 to 15 January 2026 opens
// 2025 at 15 December 00:00 WIB and closes 2026 at 16 January 00:00 WIB — the legs outside the range are each edge's
// position, never the period's movement.
func TestLiabilityMetric_APeriodCutByTheRangeHasItsEdgesAtTheRange(t *testing.T) {
	w := lmSeed(t)

	w.oweAt(t, balSelling1, balWarehouse1, 100_000, wibAt("2025-06-01", 10, 0))
	w.oweAt(t, balSelling1, balWarehouse1, 20_000, wibAt("2025-12-20", 10, 0))
	w.oweAt(t, balSelling1, balWarehouse1, 3_000, wibAt("2026-01-10", 10, 0))
	w.oweAt(t, balSelling1, balWarehouse1, 400, wibAt("2026-01-20", 10, 0))

	res := w.data(t, lmRequest(balSelling1, analytic_basev1.GroupType_GROUP_TYPE_YEARLY, lmWindow("2025-12-15", "2026-01-15"),
		lmDays("2025-01-01", "2026-01-01"), lmPayable))

	wantFigures(t, "2025", byDay(t, res, 0, "2025-01-01"), 100_000, 120_000, 20_000)
	wantFigures(t, "2026", byDay(t, res, 0, "2026-01-01"), 120_000, 123_000, 3_000)
}

// A FILL OF A FEW PERIODS READS WHAT THE WHOLE WINDOW READS (the query is an Asker: it narrows the read to the asked
// stretch): every day of a fortnight, asked one at a time and two apart, equals the same day asked with all the others.
func TestLiabilityMetric_AFewAskedDaysReadWhatTheWholeWindowReads(t *testing.T) {
	w := lmSeed(t)

	w.oweAt(t, balSelling1, balWarehouse1, 100_000, wibAt("2026-02-20", 10, 0))

	start := time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC)
	all := []string{}

	for d := range 14 {
		day := start.AddDate(0, 0, d)
		all = append(all, day.Format("2006-01-02"))

		if d%3 == 0 {
			w.oweAt(t, balSelling1, balWarehouse1, float64(1_000*(d+1)), wibAt(day.Format("2006-01-02"), 9, 0))
		}

		if d%4 == 1 {
			w.oweAt(t, balWarehouse1, balSelling1, float64(30_000*(d+1)), wibAt(day.Format("2006-01-02"), 15, 0))
		}
	}

	window := lmWindow(all[0], all[len(all)-1])
	whole := w.data(t, lmRequest(balSelling1, lmDaily, window, lmDays(all...), lmPayable, lmReceivable))

	for _, day := range all {
		one := w.data(t, lmRequest(balSelling1, lmDaily, window, lmDays(day), lmPayable, lmReceivable))

		for i := range 2 {
			got, want := byDay(t, one, i, day), byDay(t, whole, i, day)
			wantFigures(t, fmt.Sprintf("%s asked alone (%d)", day, i), got, want.opening, want.closing, want.change)
		}
	}

	pair := w.data(t, lmRequest(balSelling1, lmDaily, window, lmDays(all[3], all[11]), lmPayable, lmReceivable))
	for _, day := range []string{all[3], all[11]} {
		for i := range 2 {
			got, want := byDay(t, pair, i, day), byDay(t, whole, i, day)
			wantFigures(t, fmt.Sprintf("%s asked with another (%d)", day, i), got, want.opening, want.closing, want.change)
		}
	}
}

// AN ASKED WEEK OR MONTH, alone, reads to its LAST day: the narrowed fill keeps a Sunday's leg in its week and a 31st's
// in its month.
func TestLiabilityMetric_AnAskedWeekOrMonthReadsToItsLastDay(t *testing.T) {
	w := lmSeed(t)

	w.oweAt(t, balSelling1, balWarehouse1, 1_000, wibAt("2026-03-03", 10, 0))
	w.oweAt(t, balSelling1, balWarehouse1, 20_000, wibAt("2026-03-08", 23, 0)) // Sunday
	w.oweAt(t, balSelling1, balWarehouse1, 300_000, wibAt("2026-03-31", 22, 0))

	window := lmWindow("2026-03-01", "2026-04-30")

	week := w.data(t, lmRequest(balSelling1, analytic_basev1.GroupType_GROUP_TYPE_WEEKLY, window, lmDays("2026-03-02"), lmPayable))
	wantFigures(t, "the week of 2 March", byDay(t, week, 0, "2026-03-02"), 0, 21_000, 21_000)

	month := w.data(t, lmRequest(balSelling1, analytic_basev1.GroupType_GROUP_TYPE_MONTHLY, window, lmDays("2026-03-01"), lmPayable))
	wantFigures(t, "March", byDay(t, month, 0, "2026-03-01"), 0, 321_000, 321_000)
}

// A WINDOW OVER A YEAR, or a period key that is not its period's first day, is refused before any read.
func TestLiabilityMetric_ABadRequestIsInvalid(t *testing.T) {
	w := lmSeed(t)

	for name, req := range map[string]*liabilityv1.MetricDataRequest{
		"more than a year": lmRequest(balSelling1, lmDaily, lmWindow("2025-01-01", "2026-03-01"), lmDays("2025-01-01"), lmPayable),
		"not a week's monday": lmRequest(balSelling1, analytic_basev1.GroupType_GROUP_TYPE_WEEKLY, lmWindow("2026-03-02", "2026-03-15"),
			lmDays("2026-03-03"), lmPayable),
		"no date range": lmRequest(balSelling1, lmSummary, nil, nil, lmPayable),
	} {
		_, err := w.svc.MetricData(context.Background(), connect.NewRequest(req))
		if connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Errorf("%s: answered %v — want invalid_argument", name, err)
		}
	}
}
