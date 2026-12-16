package financial_report_v1_test

import (
	"slices"
	"testing"

	frv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	fr "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
)

// HARIAN — a day is a period like a month (harian-is-a-period-beside-bulanan-and-tahunan): the Laba Rugi over the window
// d..d beside d−1..d−1, the Neraca at the END of d beside the end of d−1 (the as-of reads a month's last day takes), and
// Laba ditahan every Laba Bersih from the books' start to d−2. No new source and no new read — only the windows.

// THE NERACA ON A DAY reads the positions at d−1 and d, the accounts' summary up to each, and the Laba Rugi's three
// windows — Laba ditahan's, the day before, the day — across a month and a year boundary too.
func TestDay_TheNeracaReadsItsDays(t *testing.T) {
	cases := []struct {
		name    string
		from    string
		days    []string
		windows []string
	}{
		{"10 March", "2026-03-10", []string{"2026-03-09", "2026-03-10"},
			[]string{fr.BooksStart + "..2026-03-08", "2026-03-09..2026-03-09", "2026-03-10..2026-03-10"}},
		{"1 March — the day before is February's last", "2026-03-01", []string{"2026-02-28", "2026-03-01"},
			[]string{fr.BooksStart + "..2026-02-27", "2026-02-28..2026-02-28", "2026-03-01..2026-03-01"}},
		{"1 January — the day before is last year's last", "2026-01-01", []string{"2025-12-31", "2026-01-01"},
			[]string{fr.BooksStart + "..2025-12-30", "2025-12-31..2025-12-31", "2026-01-01..2026-01-01"}},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			b := newBook()
			res := balanceSheet(t, b, sellingTeam, daily, tc.from)

			if res.GetCurrent().GetFrom() != tc.from || res.GetCurrent().GetTo() != tc.from {
				t.Errorf("current %s..%s, want the day %s", res.GetCurrent().GetFrom(), res.GetCurrent().GetTo(), tc.from)
			}

			if res.GetPrevious().GetFrom() != tc.days[0] || res.GetPrevious().GetTo() != tc.days[0] {
				t.Errorf("previous %s..%s, want the day before %s", res.GetPrevious().GetFrom(), res.GetPrevious().GetTo(), tc.days[0])
			}

			for _, source := range []string{"positions", "awaiting", "stock"} {
				if got := b.called(source); !slices.Equal(got, tc.days) {
					t.Errorf("%s read %v, want %v", source, got, tc.days)
				}
			}

			wantAccounts := []string{fr.BooksStart + ".." + tc.days[0], fr.BooksStart + ".." + tc.days[1]}
			if got := b.called("accounts"); !slices.Equal(got, wantAccounts) {
				t.Errorf("accounts read %v, want %v", got, wantAccounts)
			}

			for _, source := range []string{"expense", "liability", "settlement", "orders", "shipping"} {
				if got := b.called(source); !slices.Equal(got, tc.windows) {
					t.Errorf("%s read %v, want the three windows %v", source, got, tc.windows)
				}
			}
		})
	}
}

// LABA DITAHAN ON A DAY chains as by month: ditahan(d−1) is every Laba Bersih up to d−2, ditahan(d) adds d−1's, and
// Laba periode ini is the day's own Laba Bersih.
func TestDay_LabaDitahanChains(t *testing.T) {
	b := newBook()
	b.expense[untilEighth] = fr.ExpenseTotals{MoneyIn: 700}
	b.expense[ninthOfMarch] = fr.ExpenseTotals{MoneyIn: 50}
	b.expense[tenthOfMarch] = fr.ExpenseTotals{MoneyIn: 20}

	res := balanceSheet(t, b, warehouseTeam, daily, "2026-03-10")
	ditahanIs(t, res, 750, 20, 700, 50)

	// The Laba Rugi of the same day: the day's 20 beside the day before's 50.
	income := incomeStatement(t, b, warehouseTeam, daily, "2026-03-10")
	if got := amounts(income.GetCurrent())[labaBersih]; got != 20 {
		t.Errorf("Laba Bersih of 10 March %v, want 20 — the Neraca's Laba periode ini", got)
	}

	if got := amounts(income.GetPrevious())[labaBersih]; got != 50 {
		t.Errorf("Laba Bersih of 9 March %v, want 50", got)
	}
}

// TODAY is answered as it stands so far: its sources read over today alone, beside yesterday; its Neraca as of today.
func TestDay_TodaySoFar(t *testing.T) {
	todayWindow := fr.Window{From: "2026-12-14", To: "2026-12-14"}

	b := newBook()
	b.expense[todayWindow] = fr.ExpenseTotals{MoneyIn: 5}

	income := incomeStatement(t, b, warehouseTeam, daily, "2026-12-14")
	onlyLine(t, income.GetCurrent(), pendapatanLain, 5)

	if got := b.called("expense"); !slices.Equal(got, []string{"2026-12-13..2026-12-13", "2026-12-14..2026-12-14"}) {
		t.Errorf("expense read %v, want yesterday and today", got)
	}

	b = newBook()
	b.positions["2026-12-14"] = fr.LiabilityPosition{TotalReceivable: 7}
	sheet := balanceSheet(t, b, warehouseTeam, daily, "2026-12-14")

	if got := amounts(sheet.GetCurrent())[piutangAntarTim]; got != 7 {
		t.Errorf("today's Piutang antar tim %v, want 7 — the position as it stands", got)
	}

	if got := b.called("positions"); !slices.Equal(got, []string{"2026-12-13", "2026-12-14"}) {
		t.Errorf("positions read %v, want yesterday and today", got)
	}
}

// AN EMPTY DAY — nothing recorded that day: every Laba Rugi line 0 yet recorded (the accounts held rows), and its
// Neraca the day before's.
func TestDay_AnEmptyDay(t *testing.T) {
	held := fr.AccountSummary{ClosingBalance: 900, AccountOpening: 900, HeldRows: true}

	b := newBook()
	b.accounts[accountsToNinth] = held
	b.accounts[accountsToTenth] = held
	b.positions["2026-03-09"] = fr.LiabilityPosition{TotalPayable: 40}
	b.positions["2026-03-10"] = fr.LiabilityPosition{TotalPayable: 40}
	b.expense[untilEighth] = fr.ExpenseTotals{MoneyIn: 60} // Laba ditahan, the same both days

	income := incomeStatement(t, b, warehouseTeam, daily, "2026-03-10")
	if !income.GetCurrent().GetRecorded() {
		t.Errorf("the empty day is not recorded — the accounts held rows by then")
	}

	for l, v := range amounts(income.GetCurrent()) {
		if v != 0 {
			t.Errorf("the empty day's %s = %v, want 0", l, v)
		}
	}

	sheet := balanceSheet(t, b, warehouseTeam, daily, "2026-03-10")
	current, previous := amounts(sheet.GetCurrent()), amounts(sheet.GetPrevious())

	for _, l := range []frv1.FinancialReportLine{kasBank, utangAntarTimBarang, modal, labaDitahan, jumlahAset, selisih} {
		if current[l] != previous[l] {
			t.Errorf("%s: the empty day %v, the day before %v — want the same", l, current[l], previous[l])
		}
	}

	if current[labaPeriodeIni] != 0 || current[kasBank] != 900 {
		t.Errorf("Laba periode ini %v, Kas %v — want 0, 900", current[labaPeriodeIni], current[kasBank])
	}
}

// THE BOOKS' FIRST DAY — the day before it is before the books: not read, not recorded.
func TestDay_TheBooksFirstDay(t *testing.T) {
	b := newBook()
	b.accounts[fr.Window{From: fr.BooksStart, To: fr.BooksStart}] = fr.AccountSummary{ClosingBalance: 5, HeldRows: true}

	res := balanceSheet(t, b, sellingTeam, daily, fr.BooksStart)

	if got, want := b.called("expense"), []string{fr.BooksStart + ".." + fr.BooksStart}; !slices.Equal(got, want) {
		t.Errorf("expense read %v, want only the first day %v", got, want)
	}

	if res.GetPrevious().GetRecorded() {
		t.Errorf("31 December 2019 recorded — it is before the books")
	}

	if !res.GetCurrent().GetRecorded() || amounts(res.GetCurrent())[kasBank] != 5 {
		t.Errorf("1 January 2020: recorded %v, Kas %v — want true, 5", res.GetCurrent().GetRecorded(), amounts(res.GetCurrent())[kasBank])
	}
}
