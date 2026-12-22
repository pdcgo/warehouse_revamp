package liability_v1_test

import (
	"slices"
	"testing"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
)

// THE HUTANG & PIUTANG METRICS' `unittest` ACCEPTANCE GIVENS — docs/acceptances/analytic/liability_metric.md 2, 3, 4,
// 5, 7, 8, 9, 10, 11, 13, one test per id (TestLiabilityMetricAcceptance_<id>_…), one subtest per role the given names,
// each from a fresh seed (liability_metric_seed_test.go). The when is LiabilityAnalyticService/MetricData as the app
// serves it, called by the role's person. Given 1 is e2e; given 6 is `integration`
// (backend/cmd/app_development/liability_metric_acceptance_test.go); given 12 is the frontend's.

var (
	lmDaily        = analytic_basev1.GroupType_GROUP_TYPE_DAILY
	lmCounterparty = analytic_basev1.GroupType_GROUP_TYPE_COUNTERPARTY
)

// 2 — warehouse:owner and warehouse:admin want to see statistics (group daily, type piutang; Selling 1 owes Warehouse 1
// Rp 1.000.000 at yesterday's end · a warehouse fee Rp 200.000 posts today), call MetricData → Piutang Awal
// Rp 1.000.000 · Piutang Akhir Rp 1.200.000 · Perubahan Piutang +Rp 200.000.
func TestLiabilityMetricAcceptance_2_AWarehousesPiutangToday(t *testing.T) {
	lmEachRole(t, balWarehouseOwnerAdmin, func(t *testing.T, w *lmWorld, role role_basev1.Role) {
		w.oweAt(t, balSelling1, balWarehouse1, 1_000_000, lmYesterdayAt())
		w.oweAt(t, balSelling1, balWarehouse1, 200_000, zeroTime)

		today := lmDay(0)
		res := w.dataAs(t, role, lmRequest(balWarehouse1, lmDaily, lmWindow(today, today), lmDays(today), lmReceivable))

		wantFigures(t, "today's Piutang", byDay(t, res, 0, today), 1_000_000, 1_200_000, 200_000)
	})
}

// 3 — selling:owner and selling:admin (group team, type hutang; Selling 1 owes Warehouse 1 Rp 1.000.000 · Warehouse 2
// Rp 500.000), call MetricData → one row per warehouse: Warehouse 1 Hutang Akhir Rp 1.000.000, Warehouse 2 Hutang Akhir
// Rp 500.000.
func TestLiabilityMetricAcceptance_3_OneRowPerWarehouse(t *testing.T) {
	lmEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *lmWorld, role role_basev1.Role) {
		w.oweAt(t, balSelling1, balWarehouse1, 1_000_000, zeroTime)
		w.oweAt(t, balSelling1, lmWarehouse2, 500_000, zeroTime)

		today := lmDay(0)
		window := lmWindow(today, today)

		keys := searchedIDs(w.searchAs(t, role, lmSearchRequest(balSelling1, lmCounterparty, window, lmPayable, "payable_closing", false, 20)))
		if !slices.Equal(keys, []uint64{balWarehouse1, lmWarehouse2}) {
			t.Fatalf("rows %v — want one per warehouse, Warehouse 1 then Warehouse 2", keys)
		}

		res := w.dataAs(t, role, lmRequest(balSelling1, lmCounterparty, window, lmIDs(keys...), lmPayable))

		wantFigures(t, "Warehouse 1", byID(t, res, 0, balWarehouse1), 0, 1_000_000, 1_000_000)
		wantFigures(t, "Warehouse 2", byID(t, res, 0, lmWarehouse2), 0, 500_000, 500_000)
	})
}

// 4 — selling:owner and selling:admin (group daily, hutang and piutang; Selling 1 owes Warehouse 1 Rp 300.000 at
// yesterday's end · Warehouse 1 owes Selling 1 Rp 200.000 at today's end), call MetricData → Hutang Awal Rp 300.000,
// Akhir Rp 0, Perubahan −Rp 300.000 · Piutang Awal Rp 0, Akhir Rp 200.000, Perubahan +Rp 200.000. The pair turns over
// today — Selling 1 paid Rp 500.000 and Warehouse 1 accepted it — so it leaves Hutang and enters Piutang: Perubahan is
// Akhir − Awal, never the −Rp 500.000 the legs sum to.
func TestLiabilityMetricAcceptance_4_APairTurningOverLeavesOneSideAndEntersTheOther(t *testing.T) {
	lmEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *lmWorld, role role_basev1.Role) {
		w.oweAt(t, balSelling1, balWarehouse1, 300_000, lmYesterdayAt())

		paid := w.recorded(t, balSelling1, balWarehouse1, 500_000)
		w.confirmed(t, balWarehouse1, paid.GetId())

		today := lmDay(0)
		res := w.dataAs(t, role, lmRequest(balSelling1, lmDaily, lmWindow(today, today), lmDays(today), lmPayable, lmReceivable))

		wantFigures(t, "today's Hutang", byDay(t, res, 0, today), 300_000, 0, -300_000)
		wantFigures(t, "today's Piutang", byDay(t, res, 1, today), 0, 200_000, 200_000)
	})
}

// 5 — selling:owner and selling:admin (group monthly, hutang; Selling 1 owes Warehouse 1 Rp 1.000.000 at January's end
// · Rp 200.000 more in February), call MetricData → February's Hutang Awal Rp 1.000.000, equal to January's Hutang
// Akhir · February's Hutang Akhir Rp 1.200.000, never a sum of its days.
func TestLiabilityMetricAcceptance_5_AMonthOpensWhereTheLastClosed(t *testing.T) {
	lmEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *lmWorld, role role_basev1.Role) {
		w.oweAt(t, balSelling1, balWarehouse1, 1_000_000, wibAt("2026-01-15", 10, 0))
		w.oweAt(t, balSelling1, balWarehouse1, 200_000, wibAt("2026-02-10", 10, 0))

		window := lmWindow("2026-01-01", "2026-02-28")
		res := w.dataAs(t, role, lmRequest(balSelling1, analytic_basev1.GroupType_GROUP_TYPE_MONTHLY, window,
			lmDays("2026-01-01", "2026-02-01"), lmPayable))

		january, february := byDay(t, res, 0, "2026-01-01"), byDay(t, res, 0, "2026-02-01")

		wantFigures(t, "January", january, 0, 1_000_000, 1_000_000)
		wantFigures(t, "February", february, 1_000_000, 1_200_000, 200_000)

		if !san_money.Equal(february.opening, january.closing) {
			t.Errorf("February's Awal %v ≠ January's Akhir %v", february.opening, january.closing)
		}

		// Never a sum of its days: the month's Akhir is its LAST day's, and the days' Akhir summed is far more.
		days := w.dataAs(t, role, lmRequest(balSelling1, lmDaily, window, lmDays("2026-02-10", "2026-02-28"), lmPayable))
		if !san_money.Equal(february.closing, byDay(t, days, 0, "2026-02-28").closing) {
			t.Errorf("February's Akhir %v ≠ 28 February's Akhir %v", february.closing, byDay(t, days, 0, "2026-02-28").closing)
		}
	})
}

// 7 — selling:owner and selling:admin (group daily, hutang; Selling 1 owes Warehouse 1 Rp 1.000.000 · payment
// Rp 500.000 recorded today, still Menunggu), call MetricData → Perubahan Hutang Rp 0 today. A recorded payment moves
// nothing until it is accepted (a-team-payment-posts-on-accept).
func TestLiabilityMetricAcceptance_7_AWaitingPaymentMovesNothing(t *testing.T) {
	lmEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *lmWorld, role role_basev1.Role) {
		w.oweAt(t, balSelling1, balWarehouse1, 1_000_000, lmYesterdayAt())
		w.recorded(t, balSelling1, balWarehouse1, 500_000)

		today := lmDay(0)
		res := w.dataAs(t, role, lmRequest(balSelling1, lmDaily, lmWindow(today, today), lmDays(today), lmPayable))

		wantFigures(t, "today's Hutang", byDay(t, res, 0, today), 1_000_000, 1_000_000, 0)
	})
}

// 8 — selling:owner and selling:admin (group daily, hutang; a warehouse fee Rp 200.000 posts at 23:30 WIB), call
// MetricData → counted in that day's Perubahan Hutang, not the next day's.
func TestLiabilityMetricAcceptance_8_A2330WIBFeeIsThatDays(t *testing.T) {
	lmEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *lmWorld, role role_basev1.Role) {
		w.oweAt(t, balSelling1, balWarehouse1, 200_000, wibAt("2026-03-15", 23, 30))

		res := w.dataAs(t, role, lmRequest(balSelling1, lmDaily, lmWindow("2026-03-15", "2026-03-16"),
			lmDays("2026-03-15", "2026-03-16"), lmPayable))

		wantFigures(t, "15 March", byDay(t, res, 0, "2026-03-15"), 0, 200_000, 200_000)
		wantFigures(t, "16 March", byDay(t, res, 0, "2026-03-16"), 200_000, 200_000, 0)
	})
}

// 9 — selling:owner and selling:admin (group team, hutang; Selling 2 owes Warehouse 1 Rp 700.000), call MetricData →
// no row and no amount from Selling 2's debt.
func TestLiabilityMetricAcceptance_9_AnotherTeamsDebtIsNeverRead(t *testing.T) {
	lmEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *lmWorld, role role_basev1.Role) {
		w.oweAt(t, balSelling2, balWarehouse1, 700_000, zeroTime)

		today := lmDay(0)
		window := lmWindow(today, today)

		// No row: Selling 1's search finds no counterparty at all.
		for _, metric := range []string{lmPayable, lmReceivable} {
			field := map[string]string{lmPayable: "payable_closing", lmReceivable: "receivable_closing"}[metric]

			keys := searchedIDs(w.searchAs(t, role, lmSearchRequest(balSelling1, lmCounterparty, window, metric, field, false, 20)))
			if len(keys) != 0 {
				t.Errorf("%s rows %v — want none: the debt is Selling 2's", metric, keys)
			}
		}

		// No amount: asked by name — Warehouse 1 and Selling 2 themselves — every figure is 0, and so is the headline.
		res := w.dataAs(t, role, lmRequest(balSelling1, lmCounterparty, window, lmIDs(balWarehouse1, balSelling2), lmPayable, lmReceivable))
		for i := range 2 {
			wantFigures(t, "Warehouse 1", byID(t, res, i, balWarehouse1), 0, 0, 0)
			wantFigures(t, "Selling 2", byID(t, res, i, balSelling2), 0, 0, 0)
		}

		headline := w.dataAs(t, role, lmRequest(balSelling1, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, window, nil, lmPayable, lmReceivable))
		wantFigures(t, "the Hutang headline", summaryOf(headline, 0), 0, 0, 0)
		wantFigures(t, "the Piutang headline", summaryOf(headline, 1), 0, 0, 0)
	})
}

// 10 — root:administrator (group team, hutang and piutang; Selling 1 owes Warehouse 1 Rp 1.000.000 · Selling 2 owes
// Warehouse 2 Rp 500.000), call MetricData → one row per team with its own total: Selling 1 Hutang Rp 1.000.000,
// Selling 2 Hutang Rp 500.000, Warehouse 1 Piutang Rp 1.000.000, Warehouse 2 Piutang Rp 500.000.
func TestLiabilityMetricAcceptance_10_RootReadsARowPerTeam(t *testing.T) {
	lmEachRole(t, []role_basev1.Role{lmRootAdmin}, func(t *testing.T, w *lmWorld, role role_basev1.Role) {
		w.oweAt(t, balSelling1, balWarehouse1, 1_000_000, zeroTime)
		w.oweAt(t, balSelling2, lmWarehouse2, 500_000, zeroTime)

		today := lmDay(0)
		window := lmWindow(today, today)
		teams := []uint64{balSelling1, balSelling2, balWarehouse1, lmWarehouse2}

		// Every team with a pair is a row — the four, whoever else the database holds.
		for _, metric := range []string{lmPayable, lmReceivable} {
			field := map[string]string{lmPayable: "payable_closing", lmReceivable: "receivable_closing"}[metric]

			keys := searchedIDs(w.searchAs(t, role, lmSearchRequest(san_auth.RootTeamID, lmCounterparty, window, metric, field, false, 200)))
			for _, team := range teams {
				if !slices.Contains(keys, team) {
					t.Errorf("%s rows %v — want team %d among them", metric, keys, team)
				}
			}
		}

		res := w.dataAs(t, role, lmRequest(san_auth.RootTeamID, lmCounterparty, window, lmIDs(teams...), lmPayable, lmReceivable))

		wantFigures(t, "Selling 1's Hutang", byID(t, res, 0, balSelling1), 0, 1_000_000, 1_000_000)
		wantFigures(t, "Selling 2's Hutang", byID(t, res, 0, balSelling2), 0, 500_000, 500_000)
		wantFigures(t, "Warehouse 1's Hutang", byID(t, res, 0, balWarehouse1), 0, 0, 0)
		wantFigures(t, "Warehouse 2's Hutang", byID(t, res, 0, lmWarehouse2), 0, 0, 0)

		wantFigures(t, "Selling 1's Piutang", byID(t, res, 1, balSelling1), 0, 0, 0)
		wantFigures(t, "Selling 2's Piutang", byID(t, res, 1, balSelling2), 0, 0, 0)
		wantFigures(t, "Warehouse 1's Piutang", byID(t, res, 1, balWarehouse1), 0, 1_000_000, 1_000_000)
		wantFigures(t, "Warehouse 2's Piutang", byID(t, res, 1, lmWarehouse2), 0, 500_000, 500_000)
	})
}

// 11 — root:administrator (group daily, hutang and piutang; Selling 1 owes Warehouse 1 Rp 1.000.000 · Selling 2 owes
// Warehouse 2 Rp 500.000), call MetricData → every team's Hutang Akhir together equals every team's Piutang Akhir
// together, Rp 1.500.000. Root reads EVERY team, so whatever the database held before the given is read too: it is read
// first and the given's Rp 1.500.000 is on top of it (on a clean database, nothing).
func TestLiabilityMetricAcceptance_11_EveryTeamsHutangIsEveryTeamsPiutang(t *testing.T) {
	lmEachRole(t, []role_basev1.Role{lmRootAdmin}, func(t *testing.T, w *lmWorld, role role_basev1.Role) {
		today := lmDay(0)
		read := func() (figures, figures) {
			res := w.dataAs(t, role, lmRequest(san_auth.RootTeamID, lmDaily, lmWindow(today, today), lmDays(today), lmPayable, lmReceivable))

			return byDay(t, res, 0, today), byDay(t, res, 1, today)
		}

		hutangBefore, piutangBefore := read()

		w.oweAt(t, balSelling1, balWarehouse1, 1_000_000, zeroTime)
		w.oweAt(t, balSelling2, lmWarehouse2, 500_000, zeroTime)

		hutang, piutang := read()

		if !san_money.Equal(hutang.closing, piutang.closing) {
			t.Errorf("every team's Hutang Akhir %v ≠ every team's Piutang Akhir %v", hutang.closing, piutang.closing)
		}

		if !san_money.Equal(hutang.closing-hutangBefore.closing, 1_500_000) || !san_money.Equal(piutang.closing-piutangBefore.closing, 1_500_000) {
			t.Errorf("Hutang Akhir %v (before %v) · Piutang Akhir %v (before %v) — want Rp 1.500.000 each on top",
				hutang.closing, hutangBefore.closing, piutang.closing, piutangBefore.closing)
		}
	})
}

// 13 — selling:owner and selling:admin (group weekly, hutang; Selling 1 owes Warehouse 1 Rp 1.000.000 at Sunday's end
// · Rp 200.000 more on Wednesday), call MetricData → this week's Hutang Awal Rp 1.000.000, equal to last week's Hutang
// Akhir. A week runs Monday to Sunday, Jakarta (a-week-is-monday-to-sunday-jakarta): the debt posted at 22:00 WIB on
// Sunday 8 March is last week's, so this week (Monday 9 March) opens owing it.
func TestLiabilityMetricAcceptance_13_AWeekOpensWhereLastSundayClosed(t *testing.T) {
	lmEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *lmWorld, role role_basev1.Role) {
		w.oweAt(t, balSelling1, balWarehouse1, 1_000_000, wibAt("2026-03-08", 22, 0))
		w.oweAt(t, balSelling1, balWarehouse1, 200_000, wibAt("2026-03-11", 10, 0))

		res := w.dataAs(t, role, lmRequest(balSelling1, analytic_basev1.GroupType_GROUP_TYPE_WEEKLY, lmWindow("2026-03-02", "2026-03-15"),
			lmDays("2026-03-02", "2026-03-09"), lmPayable))

		last, this := byDay(t, res, 0, "2026-03-02"), byDay(t, res, 0, "2026-03-09")

		wantFigures(t, "last week", last, 0, 1_000_000, 1_000_000)
		wantFigures(t, "this week", this, 1_000_000, 1_200_000, 200_000)

		if !san_money.Equal(this.opening, last.closing) {
			t.Errorf("this week's Awal %v ≠ last week's Akhir %v", this.opening, last.closing)
		}
	})
}
