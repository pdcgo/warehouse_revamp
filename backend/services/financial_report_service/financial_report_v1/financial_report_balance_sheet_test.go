package financial_report_v1_test

import (
	"context"
	"errors"
	"slices"
	"testing"

	"connectrpc.com/connect"

	frv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	fr "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
)

const (
	endOfMarch    = "2026-03-31"
	endOfFebruary = "2026-02-28"
)

// THE ROWS PER TEAM TYPE — sample.ts's SELLING_NERACA and WAREHOUSE_NERACA exactly; the root team takes the
// warehouse's, every other type the selling team's. The Selisih is always sent.
func TestBalanceSheet_RowsPerTeamType(t *testing.T) {
	equity := lines(modal, labaDitahan, labaPeriodeIni, jumlahEkuitas, selisih, jumlahKewajibanEkuitas)
	selling := append(lines(kasBank, saldoMarketplace, piutangAntarTim, piutangMarketplace, persediaan, jumlahAset,
		utangAntarTim, utangPemasok, jumlahKewajiban), equity...)
	warehouse := append(lines(kasBank, piutangAntarTim, jumlahAset, utangAntarTimBarang, jumlahKewajiban), equity...)

	cases := []struct {
		name     string
		team     uint64
		rows     []frv1.FinancialReportLine
		noSource []frv1.FinancialReportLine
	}{
		{"a selling team", sellingTeam, selling, lines(saldoMarketplace, utangPemasok)},
		{"a warehouse", warehouseTeam, warehouse, nil},
		{"the root team takes the warehouse's", rootTeam, warehouse, nil},
		{"the admin team takes the selling rows", adminTeam, selling, lines(saldoMarketplace, utangPemasok)},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			res := balanceSheet(t, newBook(), tc.team, monthly, "2026-03-01")

			for _, p := range []*frv1.FinancialReportPeriod{res.GetCurrent(), res.GetPrevious()} {
				if got := linesOf(p); !slices.Equal(got, tc.rows) {
					t.Errorf("rows %v\nwant %v", got, tc.rows)
				}

				if got := noSourceOf(p); !slices.Equal(got, tc.noSource) {
					t.Errorf("no_source on %v, want %v", got, tc.noSource)
				}
			}
		})
	}
}

// EACH LINE FROM ITS SOURCE, as of the period's last day — and on no other line; by month and by DAY (grainsOfMarch).
func TestBalanceSheet_EachLineFromItsSource(t *testing.T) {
	cases := []struct {
		name string
		team uint64
		set  func(b *fakeBook, g grainCase)
		line frv1.FinancialReportLine
		want float64
	}{
		{"Kas & Bank is the accounts' closing balance at the day", sellingTeam,
			func(b *fakeBook, g grainCase) { b.accounts[g.accounts] = fr.AccountSummary{ClosingBalance: 1000} }, kasBank, 1000},
		{"Piutang antar tim is the ledger's receivable at the day", sellingTeam,
			func(b *fakeBook, g grainCase) { b.positions[g.end] = fr.LiabilityPosition{TotalReceivable: 1000} }, piutangAntarTim, 1000},
		{"Piutang marketplace is Belum cair at the day", sellingTeam,
			func(b *fakeBook, g grainCase) { b.awaiting[g.end] = fr.SettlementAwaiting{TotalInitialTotal: 1000} }, piutangMarketplace, 1000},
		// #505 (an-order-carries-its-marketplace-deductions): what the marketplace will pay — Order C, its subtotal
		// 100.000 and its deductions −12.000 in the marketplace's sign, reads 88.000.
		{"…less the awaiting orders' create deductions", sellingTeam,
			func(b *fakeBook, g grainCase) {
				b.awaiting[g.end] = fr.SettlementAwaiting{TotalInitialTotal: 100_000, TotalDeductionTotal: -12_000}
			}, piutangMarketplace, 88_000},
		{"Persediaan is the stock on hand", sellingTeam,
			func(b *fakeBook, g grainCase) { b.stock[g.end] = fr.InventoryValue{OnHandValue: 1000} }, persediaan, 1000},
		{"…and the stock in transit", sellingTeam,
			func(b *fakeBook, g grainCase) { b.stock[g.end] = fr.InventoryValue{InTransitValue: 1000} }, persediaan, 1000},
		{"Utang antar tim is the ledger's payable at the day", sellingTeam,
			func(b *fakeBook, g grainCase) { b.positions[g.end] = fr.LiabilityPosition{TotalPayable: 1000} }, utangAntarTim, 1000},
		{"Modal is the accounts' capital — a prive lowers it", sellingTeam,
			func(b *fakeBook, g grainCase) { b.accounts[g.accounts] = fr.AccountSummary{Capital: -1000} }, modal, -1000},
		{"…and their opening balances", sellingTeam,
			func(b *fakeBook, g grainCase) { b.accounts[g.accounts] = fr.AccountSummary{AccountOpening: 1000} }, modal, 1000},
		// #560 (the-selling-owner-creates-a-batch, point 3): goods the Owner brought in, at their value at Terima.
		{"…and the created batches at their Terima — never Persediaan's", sellingTeam,
			func(b *fakeBook, g grainCase) { b.stock[g.end] = fr.InventoryValue{CreatedBatchValue: 1000} }, modal, 1000},
		{"a warehouse's Utang antar tim (barang) is the ledger's payable", warehouseTeam,
			func(b *fakeBook, g grainCase) { b.positions[g.end] = fr.LiabilityPosition{TotalPayable: 1000} }, utangAntarTimBarang, 1000},
		{"a warehouse's Piutang antar tim", warehouseTeam,
			func(b *fakeBook, g grainCase) { b.positions[g.end] = fr.LiabilityPosition{TotalReceivable: 1000} }, piutangAntarTim, 1000},
		{"a warehouse reads no stock and no Belum cair", warehouseTeam,
			func(b *fakeBook, g grainCase) {
				b.stock[g.end] = fr.InventoryValue{OnHandValue: 1000}
				b.awaiting[g.end] = fr.SettlementAwaiting{TotalInitialTotal: 1000, TotalDeductionTotal: -100}
			}, kasBank, 0},
		{"the root team's Utang antar tim (barang)", rootTeam,
			func(b *fakeBook, g grainCase) { b.positions[g.end] = fr.LiabilityPosition{TotalPayable: 1000} }, utangAntarTimBarang, 1000},
	}

	for _, g := range grainsOfMarch {
		for _, tc := range cases {
			t.Run(g.name+"/"+tc.name, func(t *testing.T) {
				b := newBook()
				tc.set(b, g)

				res := balanceSheet(t, b, tc.team, g.group, g.from)
				onlyLine(t, res.GetCurrent(), tc.line, tc.want)

				for l, v := range amounts(res.GetPrevious()) {
					if v != 0 {
						t.Errorf("previous %s = %v, want 0 — %s's position leaked into the period before's", l, v, g.name)
					}
				}
			})
		}
	}
}

// WHICH POSITIONS A TEAM TYPE READS, at each period's last day.
func TestBalanceSheet_ReadsItsTeamTypesPositions(t *testing.T) {
	days := []string{endOfFebruary, endOfMarch}

	cases := []struct {
		name  string
		team  uint64
		reads map[string][]string
	}{
		{"a selling team", sellingTeam, map[string][]string{"positions": days, "awaiting": days, "stock": days}},
		{"a warehouse", warehouseTeam, map[string][]string{"positions": days}},
		{"the root team", rootTeam, map[string][]string{"positions": days}},
		{"the admin team reads as a selling team", adminTeam, map[string][]string{"positions": days, "awaiting": days, "stock": days}},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			b := newBook()
			balanceSheet(t, b, tc.team, monthly, "2026-03-01")

			for _, source := range []string{"positions", "awaiting", "stock"} {
				if got := b.called(source); !slices.Equal(got, tc.reads[source]) {
					t.Errorf("%s read %v, want %v", source, got, tc.reads[source])
				}
			}

			wantAccounts := []string{spanOf(accountsToFebruary), spanOf(accountsToMarch)}
			if got := b.called("accounts"); !slices.Equal(got, wantAccounts) {
				t.Errorf("accounts read %v, want %v", got, wantAccounts)
			}
		})
	}
}

// THE SELISIH — Aset − (Kewajiban + Ekuitas), both ways, 0 when the sides meet; Jumlah Kewajiban dan Ekuitas = Kewajiban
// + Ekuitas + Selisih, so it always equals Jumlah Aset. Modal is read as it is, never stretched to close the gap.
func TestBalanceSheet_Selisih(t *testing.T) {
	cases := []struct {
		name                  string
		team                  uint64
		kas, payable, capital float64
		selisih               float64
	}{
		{"Aset over: a positive Selisih", warehouseTeam, 1000, 100, 600, 300},
		{"Aset short: a negative Selisih", warehouseTeam, 500, 100, 800, -400},
		{"the sides meet: Selisih 0", warehouseTeam, 700, 100, 600, 0},
		{"a selling team, Aset over", sellingTeam, 1000, 100, 600, 300},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			b := newBook()
			b.accounts[accountsToMarch] = fr.AccountSummary{ClosingBalance: tc.kas, Capital: tc.capital}
			b.positions[endOfMarch] = fr.LiabilityPosition{TotalPayable: tc.payable}

			got := amounts(balanceSheet(t, b, tc.team, monthly, "2026-03-01").GetCurrent())

			if got[jumlahAset] != tc.kas || got[jumlahKewajiban] != tc.payable || got[jumlahEkuitas] != tc.capital {
				t.Errorf("Aset %v, Kewajiban %v, Ekuitas %v — want %v, %v, %v",
					got[jumlahAset], got[jumlahKewajiban], got[jumlahEkuitas], tc.kas, tc.payable, tc.capital)
			}

			if got[modal] != tc.capital {
				t.Errorf("Modal %v, want %v as read — never stretched to close the gap", got[modal], tc.capital)
			}

			if got[selisih] != tc.selisih {
				t.Errorf("Selisih %v, want %v", got[selisih], tc.selisih)
			}

			if got[jumlahKewajibanEkuitas] != got[jumlahAset] {
				t.Errorf("Jumlah Kewajiban dan Ekuitas %v ≠ Jumlah Aset %v", got[jumlahKewajibanEkuitas], got[jumlahAset])
			}
		})
	}
}

// A CREATED BATCH ON THE SELLING NERACA (#560 — the-selling-owner-creates-a-batch, point 3; the 🔄 Modal line of
// a-neraca-that-does-not-balance-shows-its-selisih): goods the Owner brings in move no account, so Modal holds their
// value at Terima and the Selisih stays 0. Each moment as inventory and liability answer it — Account 1 opened with Rp
// 1.000.000, then:
//
//	before Terima   the created batch waits at Tiba: on hand, in transit and created all 0 — Persediaan, Modal unchanged
//	after Terima    10 at Rp 10.000 minted: on hand 100.000, created 100.000 — Persediaan + v, Modal + v
//	a loss          the warehouse loses 2 of them: on hand 80.000, Piutang antar tim 20.000 (it owes them)
//	with a claim    a second created batch of 5 at Rp 15.000: 2 claim the loss back (+20.000 on hand, the debt given
//	                back), 3 mint (+45.000 on hand, created + 45.000 — the minted part ONLY)
func TestBalanceSheet_ACreatedBatch(t *testing.T) {
	cases := []struct {
		name       string
		stock      fr.InventoryValue
		receivable float64
		persediaan float64
		modal      float64
	}{
		{"before Terima: Persediaan and Modal unchanged", fr.InventoryValue{}, 0, 0, 1_000_000},
		{"after Terima: Persediaan + v and Modal + v",
			fr.InventoryValue{OnHandValue: 100_000, CreatedBatchValue: 100_000}, 0, 100_000, 1_100_000},
		{"2 of it lost: Persediaan to Piutang antar tim, Modal unchanged",
			fr.InventoryValue{OnHandValue: 80_000, CreatedBatchValue: 100_000}, 20_000, 80_000, 1_100_000},
		{"a second created batch claims the loss: Modal + the minted part only",
			fr.InventoryValue{OnHandValue: 145_000, CreatedBatchValue: 145_000}, 0, 145_000, 1_145_000},
	}

	for _, g := range grainsOfMarch {
		for _, tc := range cases {
			t.Run(g.name+"/"+tc.name, func(t *testing.T) {
				b := newBook()
				b.accounts[g.accounts] = fr.AccountSummary{ClosingBalance: 1_000_000, AccountOpening: 1_000_000, HeldRows: true}
				b.stock[g.end] = tc.stock
				b.positions[g.end] = fr.LiabilityPosition{TotalReceivable: tc.receivable}

				got := amounts(balanceSheet(t, b, sellingTeam, g.group, g.from).GetCurrent())

				if got[persediaan] != tc.persediaan || got[modal] != tc.modal || got[piutangAntarTim] != tc.receivable {
					t.Errorf("Persediaan %v, Modal %v, Piutang antar tim %v — want %v, %v, %v",
						got[persediaan], got[modal], got[piutangAntarTim], tc.persediaan, tc.modal, tc.receivable)
				}

				if got[selisih] != 0 || got[jumlahAset] != got[jumlahKewajibanEkuitas] || got[jumlahAset] != tc.modal {
					t.Errorf("Selisih %v, Aset %v, Kewajiban dan Ekuitas %v — want 0 and both %v",
						got[selisih], got[jumlahAset], got[jumlahKewajibanEkuitas], tc.modal)
				}
			})
		}
	}
}

// LABA DITAHAN CHAINS — one extra Laba Rugi window from the books' start to the day before the previous period:
// ditahan(previous) is its Laba Bersih, ditahan(current) = ditahan(previous) + Laba Bersih(previous); Laba periode ini is
// each period's own.
func TestBalanceSheet_LabaDitahanChains(t *testing.T) {
	t.Run("a warehouse, by month", func(t *testing.T) {
		b := newBook()
		b.expense[untilJan] = fr.ExpenseTotals{MoneyIn: 700}
		b.expense[february] = fr.ExpenseTotals{MoneyIn: 50}
		b.expense[march] = fr.ExpenseTotals{MoneyIn: 20}

		res := balanceSheet(t, b, warehouseTeam, monthly, "2026-03-01")
		ditahanIs(t, res, 750, 20, 700, 50)

		want := []string{spanOf(untilJan), spanOf(february), spanOf(march)}
		if got := b.called("expense"); !slices.Equal(got, want) {
			t.Errorf("expense read %v, want the three windows %v", got, want)
		}
	})

	t.Run("a selling team — its Laba Bersih by the selling rows, a loss carried", func(t *testing.T) {
		b := newBook()
		b.settlement[untilJan] = fr.SettlementSummary{Sales: 1000}
		b.orders[february] = fr.OrderGoods{Created: 300}
		b.liability[march] = fr.LiabilityTotals{BySource: map[int32]float64{sourceOrderFee: -40}}

		res := balanceSheet(t, b, sellingTeam, monthly, "2026-03-01")
		ditahanIs(t, res, 700, -40, 1000, -300)
	})

	t.Run("the root team — its Laba Bersih without Jasa gudang", func(t *testing.T) {
		b := newBook()
		b.expense[untilJan] = fr.ExpenseTotals{MoneyIn: 100}
		b.liability[untilJan] = fr.LiabilityTotals{BySource: map[int32]float64{sourceOrderFee: 5000}}

		res := balanceSheet(t, b, rootTeam, monthly, "2026-03-01")
		ditahanIs(t, res, 100, 0, 100, 0)
	})

	t.Run("by year: the window ends the day before the previous year", func(t *testing.T) {
		before := fr.Window{From: fr.BooksStart, To: "2024-12-31"}
		year2025 := fr.Window{From: "2025-01-01", To: "2025-12-31"}
		year2026 := fr.Window{From: "2026-01-01", To: "2026-12-31"}

		b := newBook()
		b.expense[before] = fr.ExpenseTotals{MoneyIn: 9}
		b.expense[year2025] = fr.ExpenseTotals{MoneyIn: 3}
		b.expense[year2026] = fr.ExpenseTotals{MoneyIn: 1}

		res := balanceSheet(t, b, warehouseTeam, yearly, "2026-01-01")
		ditahanIs(t, res, 12, 1, 9, 3)
	})
}

func ditahanIs(t *testing.T, res *frv1.FinancialReportBalanceSheetResponse, ditahan, periodeIni, prevDitahan, prevPeriodeIni float64) {
	t.Helper()

	current := amounts(res.GetCurrent())
	previous := amounts(res.GetPrevious())

	if current[labaDitahan] != ditahan || current[labaPeriodeIni] != periodeIni {
		t.Errorf("current Laba ditahan %v, Laba periode ini %v — want %v, %v",
			current[labaDitahan], current[labaPeriodeIni], ditahan, periodeIni)
	}

	if previous[labaDitahan] != prevDitahan || previous[labaPeriodeIni] != prevPeriodeIni {
		t.Errorf("previous Laba ditahan %v, Laba periode ini %v — want %v, %v",
			previous[labaDitahan], previous[labaPeriodeIni], prevDitahan, prevPeriodeIni)
	}
}

// THE BOOKS' START — a period before it reads no source at all; the long window is not read when it would end before
// it.
func TestBalanceSheet_BeforeTheBooksStart(t *testing.T) {
	b := newBook()
	b.accounts[fr.Window{From: fr.BooksStart, To: "2020-01-31"}] = fr.AccountSummary{ClosingBalance: 5, HeldRows: true}

	res := balanceSheet(t, b, sellingTeam, monthly, fr.BooksStart)

	if got, want := b.called("expense"), []string{fr.BooksStart + "..2020-01-31"}; !slices.Equal(got, want) {
		t.Errorf("expense read %v, want only the first month %v", got, want)
	}

	for _, source := range []string{"positions", "awaiting", "stock"} {
		if got := b.called(source); !slices.Equal(got, []string{"2020-01-31"}) {
			t.Errorf("%s read %v, want only the first month's end", source, got)
		}
	}

	if res.GetPrevious().GetRecorded() {
		t.Errorf("December 2019 recorded — it is before the books")
	}

	if !res.GetCurrent().GetRecorded() || amounts(res.GetCurrent())[kasBank] != 5 {
		t.Errorf("January 2020: recorded %v, Kas %v — want true, 5", res.GetCurrent().GetRecorded(), amounts(res.GetCurrent())[kasBank])
	}
}

// `recorded` on the Neraca: a figure that is not 0 (Laba ditahan included), or an account that held a row by the day.
func TestBalanceSheet_Recorded(t *testing.T) {
	t.Run("an empty team: both unrecorded, every figure 0", func(t *testing.T) {
		res := balanceSheet(t, newBook(), sellingTeam, monthly, "2026-03-01")

		for _, p := range []*frv1.FinancialReportPeriod{res.GetCurrent(), res.GetPrevious()} {
			if p.GetRecorded() {
				t.Errorf("%s recorded, want false", p.GetFrom())
			}

			for l, v := range amounts(p) {
				if v != 0 {
					t.Errorf("%s %s = %v, want 0", p.GetFrom(), l, v)
				}
			}
		}
	})

	t.Run("an account with rows but a 0 balance: recorded", func(t *testing.T) {
		b := newBook()
		b.accounts[accountsToMarch] = fr.AccountSummary{HeldRows: true}

		res := balanceSheet(t, b, sellingTeam, monthly, "2026-03-01")

		if !res.GetCurrent().GetRecorded() || res.GetPrevious().GetRecorded() {
			t.Errorf("recorded %v / %v, want true / false", res.GetCurrent().GetRecorded(), res.GetPrevious().GetRecorded())
		}
	})

	t.Run("an earlier Laba Bersih carried as Laba ditahan: recorded", func(t *testing.T) {
		b := newBook()
		b.expense[untilJan] = fr.ExpenseTotals{MoneyIn: 1}

		res := balanceSheet(t, b, warehouseTeam, monthly, "2026-03-01")

		if !res.GetCurrent().GetRecorded() || !res.GetPrevious().GetRecorded() {
			t.Errorf("recorded %v / %v, want true / true", res.GetCurrent().GetRecorded(), res.GetPrevious().GetRecorded())
		}
	})
}

// ANY SOURCE ERROR FAILS THE READ — the positions' sources too.
func TestBalanceSheet_ASourceErrorFailsTheRead(t *testing.T) {
	for _, source := range []string{"team", "expense", "liability", "settlement", "orders", "shipping", "accounts", "positions", "awaiting", "stock"} {
		t.Run(source, func(t *testing.T) {
			b := newBook()
			b.failing = source
			b.failErr = connect.NewError(connect.CodePermissionDenied, errors.New(source+" refused"))

			res, err := newService(b).FinancialReportBalanceSheet(context.Background(), connect.NewRequest(
				&frv1.FinancialReportBalanceSheetRequest{TeamId: sellingTeam, GroupBy: monthly, From: "2026-03-01"}))
			if err == nil {
				t.Fatalf("answered %v with %s failing, want an error", res.Msg, source)
			}

			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Errorf("code %s, want the source's permission_denied", connect.CodeOf(err))
			}
		})
	}
}

// The response says the team's type — the page picks its rows by it.
func TestBalanceSheet_SaysTheTeamType(t *testing.T) {
	res := balanceSheet(t, newBook(), rootTeam, monthly, "2026-03-01")
	if res.GetTeamType() != teamv1.TeamType_TEAM_TYPE_ROOT {
		t.Errorf("team_type %s, want ROOT", res.GetTeamType())
	}
}
