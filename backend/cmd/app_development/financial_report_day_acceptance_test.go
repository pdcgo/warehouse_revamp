package main

import (
	"context"
	"testing"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	financial_reportv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
)

// LAPORAN KEUANGAN ON A DAY — Harian (backlog #455, harian-is-a-period-beside-bulanan-and-tahunan) through the same real
// seams and the same seed as financial_report_acceptance_test.go (THE SEED there): one Jakarta day's Laba Rugi beside
// the day before, its Neraca at the day's end beside the day before's, read by the same owning services' windows and
// as-of reads a month takes — no new read. The days of a month sum to its Bulanan figure; an empty day stands as the day
// before; today is the day so far; tomorrow is refused.

const frDaily = analytic_basev1.GroupType_GROUP_TYPE_DAILY

// fraToday is this Jakarta day.
func fraToday() time.Time {
	now := time.Now().In(xaWIB)

	return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, xaWIB)
}

// frGrain is a period the report is asked for: this month (Bulanan) or today (Harian).
type frGrain struct {
	name  string
	group analytic_basev1.GroupType
	from  string
}

func frGrains() []frGrain {
	return []frGrain{
		{"MONTHLY", frMonthly, fraDay(fraMonth(0))},
		{"DAILY", frDaily, fraDay(fraToday())},
	}
}

// fraSellingThisMonth is S's Laba Rugi for this month — every line of it dated today (THE SEED).
func fraSellingThisMonth() map[fraLine]float64 {
	return map[fraLine]float64{
		fl("PENJUALAN"): 500_000, fl("PENDAPATAN_LAIN"): 33_000, fl("JUMLAH_PENDAPATAN"): 533_000, fl("HPP"): 300_000,
		fl("LABA_KOTOR"): 233_000, fl("BIAYA_MARKETPLACE"): 20_000, fl("ADMIN_KOMISI"): 0, fl("IKLAN"): 162_000,
		fl("ONGKOS_KIRIM"): 7_000, fl("BIAYA_GUDANG"): 1_000, fl("GAJI"): 200_000, fl("OPERASIONAL"): 50_000,
		fl("LAINNYA"): 30_000, fl("JUMLAH_BEBAN"): 470_000, fl("LABA_BERSIH"): -237_000,
	}
}

// fraIsDay checks a column is exactly the one day.
func fraIsDay(t *testing.T, what string, p *financial_reportv1.FinancialReportPeriod, day time.Time) {
	t.Helper()

	if p.GetFrom() != fraDay(day) || p.GetTo() != fraDay(day) {
		t.Errorf("%s = %s..%s, want the day %s", what, p.GetFrom(), p.GetTo(), fraDay(day))
	}
}

// TODAY, A SELLING TEAM: every line of the month is dated today, so today's Laba Rugi is the month's line by line, beside
// a yesterday with no movement (recorded — the account held rows); today's Neraca is the month's, beside yesterday's
// end. Today is the day SO FAR: a row recorded later today is in the next read.
func TestFinancialReportDay_SellingTeamToday(t *testing.T) {
	w := fraSeed(t)
	w.seedSelling(t)

	today := fraToday()
	yesterday := today.AddDate(0, 0, -1)

	income := w.incomeAs(t, amSellOwner, fraSelling, frDaily, today)
	fraIsDay(t, "Laba Rugi current", income.GetCurrent(), today)
	fraIsDay(t, "Laba Rugi previous", income.GetPrevious(), yesterday)
	fraExpect(t, "Laba Rugi, today", income.GetCurrent(), fraSellingThisMonth())

	for _, f := range income.GetCurrent().GetFigures() {
		if f.GetNoSource() != (f.GetLine() == fl("ADMIN_KOMISI")) {
			t.Errorf("%s no_source = %v", f.GetLine(), f.GetNoSource())
		}
	}

	if !income.GetCurrent().GetRecorded() || !income.GetPrevious().GetRecorded() {
		t.Errorf("recorded = %v / %v, want both", income.GetCurrent().GetRecorded(), income.GetPrevious().GetRecorded())
	}

	for _, f := range income.GetPrevious().GetFigures() {
		if f.GetAmount() != 0 {
			t.Errorf("yesterday's %s = %v, want 0 — nothing of the seed is dated yesterday", f.GetLine(), f.GetAmount())
		}
	}

	balance := w.balanceAs(t, amSellOwner, fraSelling, frDaily, today)
	fraIsDay(t, "Neraca current", balance.GetCurrent(), today)
	fraIsDay(t, "Neraca previous", balance.GetPrevious(), yesterday)

	fraExpect(t, "Neraca, today's end", balance.GetCurrent(), map[fraLine]float64{
		fl("KAS_BANK"): 671_000, fl("SALDO_MARKETPLACE"): 0, fl("PIUTANG_ANTAR_TIM"): 500, fl("PIUTANG_MARKETPLACE"): 500_000,
		fl("PERSEDIAAN"): 200_000, fl("JUMLAH_ASET"): 1_371_500, fl("UTANG_ANTAR_TIM"): 6_000, fl("JUMLAH_KEWAJIBAN"): 6_000,
		fl("MODAL"):            1_060_000,
		fl("LABA_DITAHAN"):     20_000,   // every day before: M−3's 70.000 + M−1's −50.000
		fl("LABA_PERIODE_INI"): -237_000, // today's own Laba Bersih
		fl("JUMLAH_EKUITAS"):   843_000, fl("SELISIH"): 522_500, fl("JUMLAH_KEWAJIBAN_EKUITAS"): 1_371_500,
	})

	// Yesterday's end: the account, Modal and the earlier profit — nothing today brought.
	fraExpect(t, "Neraca, yesterday's end", balance.GetPrevious(), map[fraLine]float64{
		fl("KAS_BANK"): 1_020_000, fl("PIUTANG_ANTAR_TIM"): 0, fl("PIUTANG_MARKETPLACE"): 0, fl("PERSEDIAAN"): 0,
		fl("UTANG_ANTAR_TIM"): 0, fl("MODAL"): 1_000_000, fl("LABA_DITAHAN"): 20_000, fl("LABA_PERIODE_INI"): 0,
		fl("SELISIH"): 0,
	})

	// The day so far: a row recorded now is in the next read of today.
	w.spend(t, fraSelling, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_IN, 1_000, today)

	again := w.incomeAs(t, amSellOwner, fraSelling, frDaily, today)
	fraExpect(t, "Laba Rugi, today a moment later", again.GetCurrent(), map[fraLine]float64{
		fl("PENDAPATAN_LAIN"): 34_000, fl("LABA_BERSIH"): -236_000,
	})
}

// A WAREHOUSE ON A DAY: today's Jasa gudang, Pendapatan lain-lain and Stok hilang, its Neraca beside yesterday's end —
// and 1 January beside 31 December of the year before, across the year boundary.
func TestFinancialReportDay_Warehouse(t *testing.T) {
	w := fraSeed(t)
	w.seedSelling(t)
	w.seedWarehouse(t)

	today := fraToday()
	january := fraJanuary()

	income := w.incomeAs(t, amWhOwner, fraWarehouse, frDaily, today)
	fraExpect(t, "W's Laba Rugi, today", income.GetCurrent(), map[fraLine]float64{
		fl("JASA_GUDANG"): 1_000, fl("PENDAPATAN_LAIN"): 5_000, fl("STOK_HILANG"): 9_000, fl("LAINNYA"): 0,
	})

	balance := w.balanceAs(t, amWhOwner, fraWarehouse, frDaily, today)
	fraExpect(t, "W's Neraca, today's end", balance.GetCurrent(), map[fraLine]float64{
		fl("KAS_BANK"): 472_000, fl("PIUTANG_ANTAR_TIM"): 6_000, fl("UTANG_ANTAR_TIM_BARANG"): 0, fl("MODAL"): 500_000,
	})

	// Yesterday's end lacks today's money in (5.000) — and, on 1 January, today's Gaji (22.000) too.
	kasYesterday := 467_000.0
	if today.Equal(january) {
		kasYesterday = 489_000
	}

	fraExpect(t, "W's Neraca, yesterday's end", balance.GetPrevious(), map[fraLine]float64{
		fl("KAS_BANK"): kasYesterday, fl("PIUTANG_ANTAR_TIM"): 0, fl("MODAL"): 500_000,
	})

	newYear := w.incomeAs(t, amWhOwner, fraWarehouse, frDaily, january)
	fraIsDay(t, "1 January's previous", newYear.GetPrevious(), january.AddDate(0, 0, -1))
	fraExpect(t, "W, 1 January", newYear.GetCurrent(), map[fraLine]float64{fl("GAJI"): 22_000, fl("OPERASIONAL"): 0})
	fraExpect(t, "W, 31 December", newYear.GetPrevious(), map[fraLine]float64{
		fl("OPERASIONAL"): 11_000, fl("GAJI"): 0, fl("JASA_GUDANG"): 0, fl("LABA_BERSIH"): -11_000,
	})

	newYearSheet := w.balanceAs(t, amWhOwner, fraWarehouse, frDaily, january)
	fraExpect(t, "W's Neraca at 31 December's end", newYearSheet.GetPrevious(), map[fraLine]float64{
		fl("KAS_BANK"): 489_000, fl("MODAL"): 500_000, fl("LABA_PERIODE_INI"): -11_000, fl("LABA_DITAHAN"): 0,
	})
	fraExpect(t, "W's Neraca at 1 January's end", newYearSheet.GetCurrent(), map[fraLine]float64{
		fl("LABA_DITAHAN"):     -11_000,
		fl("LABA_PERIODE_INI"): fraFigures(newYear.GetCurrent())[fl("LABA_BERSIH")],
	})
}

// THE DAYS OF A MONTH SUM TO IT, on the same seed: every Laba Rugi line of every day of the month, summed, is the
// month's Bulanan figure — last month whole (with rows on its first and last day, so a day's window holds its edges and
// no day reads its neighbour's), this month up to today; a selling team and a warehouse. The Neraca at the last day's
// end is the month's: every position, and Laba ditahan + Laba periode ini together (the day splits them differently).
func TestFinancialReportDay_TheDaysOfAMonthSumToIt(t *testing.T) {
	w := fraSeed(t)
	w.seedSelling(t)
	w.seedWarehouse(t)

	lastMonth := fraMonth(1)
	lastMonthsEnd := fraMonth(0).AddDate(0, 0, -1)

	w.spend(t, fraSelling, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, 11_000, lastMonth)
	w.spend(t, fraSelling, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_OUT, 3_000, lastMonthsEnd)
	w.spend(t, fraSelling, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_IN, 2_000, lastMonthsEnd)

	cases := []struct {
		name          string
		person, team  uint64
		first, last   time.Time
		wantLabaBersh float64 // the month's Laba Bersih, so a sum of zeros cannot pass
	}{
		{"S, last month", amSellOwner, fraSelling, lastMonth, lastMonthsEnd, -62_000},
		{"S, this month to today", amSellOwner, fraSelling, fraMonth(0), fraToday(), -237_000},
		{"W, this month to today", amWhOwner, fraWarehouse, fraMonth(0), fraToday(), -3_000},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			month := w.incomeAs(t, tc.person, tc.team, frMonthly, tc.first).GetCurrent()

			// W's this month is −3.000 (1.000 + 5.000 − 9.000) — and its 1 January Gaji (22.000) when this month is January.
			want := tc.wantLabaBersh
			if tc.team == fraWarehouse && fraMonth(0).Equal(fraJanuary()) {
				want -= 22_000
			}

			if got := fraFigures(month)[fl("LABA_BERSIH")]; got != want {
				t.Fatalf("the month's Laba Bersih %v, want %v — the seed is not what this test sums", got, want)
			}

			sum := map[fraLine]float64{}
			days := 0

			for day := tc.first; !day.After(tc.last); day = day.AddDate(0, 0, 1) {
				p := w.incomeAs(t, tc.person, tc.team, frDaily, day).GetCurrent()
				days++

				if len(p.GetFigures()) != len(month.GetFigures()) {
					t.Fatalf("%s: %d rows, the month %d", fraDay(day), len(p.GetFigures()), len(month.GetFigures()))
				}

				for _, f := range p.GetFigures() {
					sum[f.GetLine()] += f.GetAmount()
				}
			}

			for _, f := range month.GetFigures() {
				if sum[f.GetLine()] != f.GetAmount() {
					t.Errorf("%s: Σ of %d days = %v, the month %v", f.GetLine(), days, sum[f.GetLine()], f.GetAmount())
				}
			}

			monthSheet := fraFigures(w.balanceAs(t, tc.person, tc.team, frMonthly, tc.first).GetCurrent())
			daySheet := fraFigures(w.balanceAs(t, tc.person, tc.team, frDaily, tc.last).GetCurrent())

			for line, amount := range monthSheet {
				if line == fl("LABA_DITAHAN") || line == fl("LABA_PERIODE_INI") {
					continue
				}

				if daySheet[line] != amount {
					t.Errorf("Neraca %s at %s's end = %v, the month's %v", line, fraDay(tc.last), daySheet[line], amount)
				}
			}

			monthEquity := monthSheet[fl("LABA_DITAHAN")] + monthSheet[fl("LABA_PERIODE_INI")]
			dayEquity := daySheet[fl("LABA_DITAHAN")] + daySheet[fl("LABA_PERIODE_INI")]

			if dayEquity != monthEquity {
				t.Errorf("Laba ditahan + Laba periode ini at %s's end = %v, the month's %v", fraDay(tc.last), dayEquity, monthEquity)
			}
		})
	}
}

// AN EMPTY DAY — S's M−2 has no movement: a day there reads every Laba Rugi line 0 yet recorded (the account held rows),
// and its Neraca stands as the day before's. A team that never recorded anything: both columns unrecorded, all 0.
func TestFinancialReportDay_AnEmptyDay(t *testing.T) {
	w := fraSeed(t)
	w.seedSelling(t)

	day := fraMonth(2).AddDate(0, 0, 14)

	income := w.incomeAs(t, amSellOwner, fraSelling, frDaily, day)
	for _, p := range []*financial_reportv1.FinancialReportPeriod{income.GetCurrent(), income.GetPrevious()} {
		if !p.GetRecorded() {
			t.Errorf("%s recorded = false — the account held rows by then", p.GetFrom())
		}

		for _, f := range p.GetFigures() {
			if f.GetAmount() != 0 {
				t.Errorf("%s's %s = %v, want 0", p.GetFrom(), f.GetLine(), f.GetAmount())
			}
		}
	}

	balance := w.balanceAs(t, amSellOwner, fraSelling, frDaily, day)
	standing := map[fraLine]float64{
		fl("KAS_BANK"): 1_070_000, fl("MODAL"): 1_000_000, fl("LABA_DITAHAN"): 70_000, fl("LABA_PERIODE_INI"): 0,
		fl("PIUTANG_MARKETPLACE"): 0, fl("PERSEDIAAN"): 0, fl("UTANG_ANTAR_TIM"): 0, fl("SELISIH"): 0,
	}
	fraExpect(t, "the empty day's Neraca", balance.GetCurrent(), standing)
	fraExpect(t, "the day before's", balance.GetPrevious(), standing)

	today := fraToday()
	fraAllZero(t, "an empty team's Laba Rugi today", w.incomeAs(t, amRoot, fraEmpty, frDaily, today).GetCurrent())
	fraAllZero(t, "…yesterday", w.incomeAs(t, amRoot, fraEmpty, frDaily, today).GetPrevious())
	fraAllZero(t, "an empty team's Neraca today", w.balanceAs(t, amRoot, fraEmpty, frDaily, today).GetCurrent())
	fraAllZero(t, "…yesterday's end", w.balanceAs(t, amRoot, fraEmpty, frDaily, today).GetPrevious())
}

// NOTHING AFTER TODAY — tomorrow passes the proto's rules (a day is any real day) and is refused by the handler; a day
// that does not exist and a request without its grain are refused too. InvalidArgument from both reads.
func TestFinancialReportDay_TomorrowIsRefused(t *testing.T) {
	w := fraSeed(t)

	cases := []struct {
		name  string
		group analytic_basev1.GroupType
		from  string
	}{
		{"tomorrow", frDaily, fraDay(fraToday().AddDate(0, 0, 1))},
		{"a day that does not exist", frDaily, "2026-02-31"},
		{"no grain", analytic_basev1.GroupType_GROUP_TYPE_UNSPECIFIED, fraDay(fraToday())},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := w.client.FinancialReportIncomeStatement(context.Background(), amReq(t, amSellOwner,
				&financial_reportv1.FinancialReportIncomeStatementRequest{TeamId: fraSelling, GroupBy: tc.group, From: tc.from}))
			if connect.CodeOf(err) != connect.CodeInvalidArgument {
				t.Errorf("Laba Rugi: %v, want InvalidArgument", err)
			}

			_, err = w.client.FinancialReportBalanceSheet(context.Background(), amReq(t, amSellOwner,
				&financial_reportv1.FinancialReportBalanceSheetRequest{TeamId: fraSelling, GroupBy: tc.group, From: tc.from}))
			if connect.CodeOf(err) != connect.CodeInvalidArgument {
				t.Errorf("Neraca: %v, want InvalidArgument", err)
			}
		})
	}
}
