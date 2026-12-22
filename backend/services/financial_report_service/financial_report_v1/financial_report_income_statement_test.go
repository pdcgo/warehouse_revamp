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

// THE ROWS PER TEAM TYPE — the accepted prototype's statementRows (sample.ts) exactly: a warehouse its own, the root
// team the warehouse's without Jasa gudang (the accept's ⚠ not-drawn row), every other type the selling team's.
func TestIncomeStatement_RowsPerTeamType(t *testing.T) {
	selling := lines(penjualan, pendapatanLain, jumlahPendapatan, hpp, labaKotor, biayaMarketplace, adminKomisi, iklan,
		ongkosKirim, biayaGudang, gaji, operasional, lainnya, jumlahBeban, labaBersih)
	warehouse := lines(jasaGudang, pendapatanLain, jumlahPendapatan, gaji, operasional, lainnya, stokHilang, jumlahBeban,
		labaBersih)
	root := lines(pendapatanLain, jumlahPendapatan, gaji, operasional, lainnya, stokHilang, jumlahBeban, labaBersih)

	cases := []struct {
		name     string
		team     uint64
		teamType teamv1.TeamType
		rows     []frv1.FinancialReportLine
		noSource []frv1.FinancialReportLine
	}{
		{"a selling team", sellingTeam, teamv1.TeamType_TEAM_TYPE_SELLING, selling, lines(adminKomisi)},
		{"a warehouse", warehouseTeam, teamv1.TeamType_TEAM_TYPE_WAREHOUSE, warehouse, nil},
		{"the root team: the warehouse's without Jasa gudang", rootTeam, teamv1.TeamType_TEAM_TYPE_ROOT, root, nil},
		{"the admin team takes the selling rows", adminTeam, teamv1.TeamType_TEAM_TYPE_ADMIN, selling, lines(adminKomisi)},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			res := incomeStatement(t, newBook(), tc.team, monthly, "2026-03-01")

			if res.GetTeamType() != tc.teamType {
				t.Errorf("team_type = %s, want %s", res.GetTeamType(), tc.teamType)
			}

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

// EACH LINE FROM ITS SOURCE — a figure set on ONE field of ONE port lands on its line with the right sign, and on no
// other line. Every sign flip of the design's §3 is a row here — each run by month and by DAY (grainsOfMarch).
func TestIncomeStatement_EachLineFromItsSource(t *testing.T) {
	cases := []struct {
		name string
		team uint64
		set  func(b *fakeBook, w fr.Window)
		line frv1.FinancialReportLine
		want float64
	}{
		// ── a selling team ──
		{"Penjualan is settlement's sales", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.settlement[w] = fr.SettlementSummary{Sales: 1000} }, penjualan, 1000},
		{"Pendapatan lain-lain takes Biaya's money in", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.expense[w] = fr.ExpenseTotals{MoneyIn: 1000} }, pendapatanLain, 1000},
		{"…and the logistic reimbursement, as signed", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.settlement[w] = fr.SettlementSummary{LogisticReimbursement: 1000} }, pendapatanLain, 1000},
		{"…and the platform reimbursement, as signed", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.settlement[w] = fr.SettlementSummary{PlatformReimbursement: 1000} }, pendapatanLain, 1000},
		{"…and the marketplace program, as signed", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.settlement[w] = fr.SettlementSummary{MarketplaceProgram: -1000} }, pendapatanLain, -1000},
		{"HPP is the GOODS cost of the orders placed", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.orders[w] = fr.OrderGoods{Created: 1000} }, hpp, 1000},
		{"…less the cancelled orders' goods", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.orders[w] = fr.OrderGoods{Cancelled: 1000} }, hpp, -1000},
		{"…less the returned orders' goods", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.orders[w] = fr.OrderGoods{ReturnArrived: 1000} }, hpp, -1000},
		{"Biaya marketplace: an affiliate fee kept (negative) is a positive cost", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.settlement[w] = fr.SettlementSummary{AffiliateFee: -1000} }, biayaMarketplace, 1000},
		{"…a marketplace adjustment", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.settlement[w] = fr.SettlementSummary{MarketplaceAdjustment: -1000} }, biayaMarketplace, 1000},
		{"…a shipment adjustment", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.settlement[w] = fr.SettlementSummary{ShipmentAdjustment: -1000} }, biayaMarketplace, 1000},
		{"…other", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.settlement[w] = fr.SettlementSummary{Other: -1000} }, biayaMarketplace, 1000},
		{"…a system adjustment", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.settlement[w] = fr.SettlementSummary{SystemAdjustment: -1000} }, biayaMarketplace, 1000},
		{"…the order-create deductions, kept (negative in the marketplace's sign) — a positive cost (#504)", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.settlement[w] = fr.SettlementSummary{OrderCreateDeduction: -1000} }, biayaMarketplace, 1000},
		{"…a deduction that pays the team (a subsidy outweighing the fees) lowers it", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.settlement[w] = fr.SettlementSummary{OrderCreateDeduction: 1000} }, biayaMarketplace, -1000},
		{"Iklan is Biaya's Iklan group", sellingTeam,
			func(b *fakeBook, w fr.Window) {
				b.expense[w] = fr.ExpenseTotals{ByKind: map[int32]float64{kindAds: 1000}}
			}, iklan, 1000},
		{"…and the platform's ads fee (negative) as a positive cost", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.settlement[w] = fr.SettlementSummary{ExternalAdsFee: -1000} }, iklan, 1000},
		{"Ongkos kirim is the account-only shipping (positive = a cost)", sellingTeam,
			func(b *fakeBook, w fr.Window) { b.shipping[w] = fr.AccountShipping{Amount: 1000} }, ongkosKirim, 1000},
		{"…and a return's courier ask owed (negative) as a positive cost", sellingTeam,
			func(b *fakeBook, w fr.Window) {
				b.liability[w] = fr.LiabilityTotals{BySource: map[int32]float64{sourceReturnAsk: -1000}}
			}, ongkosKirim, 1000},
		{"…and a transfer's", sellingTeam,
			func(b *fakeBook, w fr.Window) {
				b.liability[w] = fr.LiabilityTotals{BySource: map[int32]float64{sourceTransferAsk: -1000}}
			}, ongkosKirim, 1000},
		{"…and a Gudang bayar parcel's", sellingTeam,
			func(b *fakeBook, w fr.Window) {
				b.liability[w] = fr.LiabilityTotals{BySource: map[int32]float64{sourceCustomShipFee: -1000}}
			}, ongkosKirim, 1000},
		{"Biaya gudang is the order fee owed (negative) as a positive cost", sellingTeam,
			func(b *fakeBook, w fr.Window) {
				b.liability[w] = fr.LiabilityTotals{BySource: map[int32]float64{sourceOrderFee: -1000}}
			}, biayaGudang, 1000},
		{"Gaji is Biaya's Gaji group", sellingTeam,
			func(b *fakeBook, w fr.Window) {
				b.expense[w] = fr.ExpenseTotals{ByKind: map[int32]float64{kindPayroll: 1000}}
			}, gaji, 1000},
		{"Operasional is Biaya's Operasional group", sellingTeam,
			func(b *fakeBook, w fr.Window) {
				b.expense[w] = fr.ExpenseTotals{ByKind: map[int32]float64{kindOperational: 1000}}
			}, operasional, 1000},
		{"Lainnya is Biaya's Lainnya group", sellingTeam,
			func(b *fakeBook, w fr.Window) {
				b.expense[w] = fr.ExpenseTotals{ByKind: map[int32]float64{kindOther: 1000}}
			}, lainnya, 1000},
		{"Lainnya leaves out Prive, Setoran modal and the money-in types", sellingTeam,
			func(b *fakeBook, w fr.Window) {
				// The group's net as expense signs it: spending 1000 (an outside debt paid 600, Uang keluar lain 400) +
				// Prive 500 − Setoran modal 300 − Uang masuk lain 200 − Piutang luar diterima 100 = 900.
				b.expense[w] = fr.ExpenseTotals{
					ByKind: map[int32]float64{kindOther: 900},
					ByType: map[int32]float64{
						typeOutsideDebtPaid: 600, typeOtherOut: 400,
						typePrive: 500, typeCapitalDeposit: -300, typeOtherIn: -200, typeReceivableIn: -100,
					},
				}
			}, lainnya, 1000},
		{"a product fee (one selling team owing another) is no line", sellingTeam,
			func(b *fakeBook, w fr.Window) {
				b.liability[w] = fr.LiabilityTotals{BySource: map[int32]float64{sourceProductFee: -1000}}
			}, penjualan, 0},

		// ── a warehouse ──
		{"Jasa gudang is the order fee EARNED (positive)", warehouseTeam,
			func(b *fakeBook, w fr.Window) {
				b.liability[w] = fr.LiabilityTotals{BySource: map[int32]float64{sourceOrderFee: 1000}}
			}, jasaGudang, 1000},
		{"a warehouse's Pendapatan lain-lain is Biaya's money in", warehouseTeam,
			func(b *fakeBook, w fr.Window) { b.expense[w] = fr.ExpenseTotals{MoneyIn: 1000} }, pendapatanLain, 1000},
		{"Stok hilang is Biaya's stock loss", warehouseTeam,
			func(b *fakeBook, w fr.Window) {
				b.expense[w] = fr.ExpenseTotals{ByKind: map[int32]float64{kindStockLoss: 1000}}
			}, stokHilang, 1000},
		{"a warehouse's Gaji", warehouseTeam,
			func(b *fakeBook, w fr.Window) {
				b.expense[w] = fr.ExpenseTotals{ByKind: map[int32]float64{kindPayroll: 1000}}
			}, gaji, 1000},
		{"a warehouse reads no settlement", warehouseTeam,
			func(b *fakeBook, w fr.Window) {
				b.settlement[w] = fr.SettlementSummary{Sales: 1000, LogisticReimbursement: 1000, OrderCreateDeduction: -1000}
			}, pendapatanLain, 0},

		// ── the root team ──
		{"the root team has no Jasa gudang — its order fee lands nowhere", rootTeam,
			func(b *fakeBook, w fr.Window) {
				b.liability[w] = fr.LiabilityTotals{BySource: map[int32]float64{sourceOrderFee: 1000}}
			}, pendapatanLain, 0},
		{"the root team's Stok hilang", rootTeam,
			func(b *fakeBook, w fr.Window) {
				b.expense[w] = fr.ExpenseTotals{ByKind: map[int32]float64{kindStockLoss: 1000}}
			}, stokHilang, 1000},
	}

	for _, g := range grainsOfMarch {
		for _, tc := range cases {
			t.Run(g.name+"/"+tc.name, func(t *testing.T) {
				b := newBook()
				tc.set(b, g.w)

				res := incomeStatement(t, b, tc.team, g.group, g.from)
				onlyLine(t, res.GetCurrent(), tc.line, tc.want)

				// The previous column read its own window — nothing was set there.
				for l, v := range amounts(res.GetPrevious()) {
					if v != 0 {
						t.Errorf("previous %s = %v, want 0 — %s's figure leaked into the period before", l, v, g.name)
					}
				}
			})
		}
	}
}

// WHICH SOURCES A TEAM TYPE READS, over which windows: the selling team all five, a warehouse expense and the ledger,
// the root team expense alone — each over the asked month and the month before.
func TestIncomeStatement_ReadsItsTeamTypesSources(t *testing.T) {
	both := []string{spanOf(february), spanOf(march)}

	cases := []struct {
		name  string
		team  uint64
		reads map[string][]string
	}{
		{"a selling team", sellingTeam, map[string][]string{
			"expense": both, "liability": both, "settlement": both, "orders": both, "shipping": both,
		}},
		{"a warehouse", warehouseTeam, map[string][]string{"expense": both, "liability": both}},
		{"the root team", rootTeam, map[string][]string{"expense": both}},
		{"the admin team reads as a selling team", adminTeam, map[string][]string{
			"expense": both, "liability": both, "settlement": both, "orders": both, "shipping": both,
		}},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			b := newBook()
			incomeStatement(t, b, tc.team, monthly, "2026-03-01")

			for _, source := range []string{"expense", "liability", "settlement", "orders", "shipping"} {
				if got := b.called(source); !slices.Equal(got, tc.reads[source]) {
					t.Errorf("%s read %v, want %v", source, got, tc.reads[source])
				}
			}

			// The accounts' summary from the books' start to each period's end — for `recorded`.
			wantAccounts := []string{spanOf(accountsToFebruary), spanOf(accountsToMarch)}
			if got := b.called("accounts"); !slices.Equal(got, wantAccounts) {
				t.Errorf("accounts read %v, want %v", got, wantAccounts)
			}

			// A Laba Rugi reads no position.
			for _, source := range []string{"positions", "awaiting", "stock"} {
				if got := b.called(source); len(got) != 0 {
					t.Errorf("%s read %v — a Laba Rugi reads no position", source, got)
				}
			}
		})
	}
}

// THE TOTALS RULE over a whole statement: every subtotal and result is its signed terms.
func TestIncomeStatement_Totals(t *testing.T) {
	t.Run("a selling team", func(t *testing.T) {
		b := newBook()
		b.settlement[march] = fr.SettlementSummary{Sales: 100_000, LogisticReimbursement: 1_000, AffiliateFee: -2_000, ExternalAdsFee: -500, OrderCreateDeduction: -3_000}
		b.expense[march] = fr.ExpenseTotals{MoneyIn: 3_000, ByKind: map[int32]float64{kindAds: 4_000, kindPayroll: 10_000, kindOperational: 5_000, kindOther: 700}}
		b.orders[march] = fr.OrderGoods{Created: 60_000, Cancelled: 5_000}
		b.liability[march] = fr.LiabilityTotals{BySource: map[int32]float64{sourceOrderFee: -1_500, sourceReturnAsk: -200}}
		b.shipping[march] = fr.AccountShipping{Amount: 300}

		got := amounts(incomeStatement(t, b, sellingTeam, monthly, "2026-03-01").GetCurrent())

		want := map[frv1.FinancialReportLine]float64{
			penjualan:        100_000,
			pendapatanLain:   4_000, // 3.000 money in + 1.000 reimbursement
			jumlahPendapatan: 104_000,
			hpp:              55_000,
			labaKotor:        49_000,
			biayaMarketplace: 5_000, // the affiliate fee 2.000 + the order-create deductions 3.000
			adminKomisi:      0,
			iklan:            4_500,
			ongkosKirim:      500,
			biayaGudang:      1_500,
			gaji:             10_000,
			operasional:      5_000,
			lainnya:          700,
			jumlahBeban:      27_200,
			labaBersih:       21_800,
		}
		if !maps(got, want) {
			t.Errorf("figures %v\nwant    %v", got, want)
		}
	})

	t.Run("a warehouse — and a loss reads negative", func(t *testing.T) {
		b := newBook()
		b.liability[march] = fr.LiabilityTotals{BySource: map[int32]float64{sourceOrderFee: 28_000}}
		b.expense[march] = fr.ExpenseTotals{MoneyIn: 500, ByKind: map[int32]float64{kindPayroll: 16_500, kindOperational: 6_800, kindOther: 400, kindStockLoss: 14_750}}

		got := amounts(incomeStatement(t, b, warehouseTeam, monthly, "2026-03-01").GetCurrent())

		want := map[frv1.FinancialReportLine]float64{
			jasaGudang:       28_000,
			pendapatanLain:   500,
			jumlahPendapatan: 28_500,
			gaji:             16_500,
			operasional:      6_800,
			lainnya:          400,
			stokHilang:       14_750,
			jumlahBeban:      38_450,
			labaBersih:       -9_950,
		}
		if !maps(got, want) {
			t.Errorf("figures %v\nwant    %v", got, want)
		}
	})

	t.Run("the root team: Jumlah Pendapatan is Pendapatan lain-lain", func(t *testing.T) {
		b := newBook()
		b.expense[march] = fr.ExpenseTotals{MoneyIn: 2_000, ByKind: map[int32]float64{kindOperational: 500}}

		got := amounts(incomeStatement(t, b, rootTeam, monthly, "2026-03-01").GetCurrent())

		if got[jumlahPendapatan] != 2_000 || got[jumlahBeban] != 500 || got[labaBersih] != 1_500 {
			t.Errorf("Jumlah Pendapatan %v, Jumlah Beban %v, Laba Bersih %v — want 2000, 500, 1500",
				got[jumlahPendapatan], got[jumlahBeban], got[labaBersih])
		}
	})
}

// THE NO-SOURCE LINES are counted 0 by the totals rule — even handed a figure — on both statements.
func TestStatementTotals_NoSourceLinesCountZero(t *testing.T) {
	income := fr.StatementTotals(teamv1.TeamType_TEAM_TYPE_SELLING, false, map[frv1.FinancialReportLine]float64{
		penjualan: 1_000, adminKomisi: 999,
	})
	if income[adminKomisi] != 0 || income[jumlahBeban] != 0 || income[labaBersih] != 1_000 {
		t.Errorf("Admin & komisi %v, Jumlah Beban %v, Laba Bersih %v — want 0, 0, 1000",
			income[adminKomisi], income[jumlahBeban], income[labaBersih])
	}

	sheet := fr.StatementTotals(teamv1.TeamType_TEAM_TYPE_SELLING, true, map[frv1.FinancialReportLine]float64{
		kasBank: 1_000, saldoMarketplace: 999, utangPemasok: 999, modal: 1_000,
	})
	if sheet[saldoMarketplace] != 0 || sheet[jumlahAset] != 1_000 || sheet[utangPemasok] != 0 || sheet[jumlahKewajiban] != 0 {
		t.Errorf("Saldo marketplace %v, Jumlah Aset %v, Utang pemasok %v, Jumlah Kewajiban %v — want 0, 1000, 0, 0",
			sheet[saldoMarketplace], sheet[jumlahAset], sheet[utangPemasok], sheet[jumlahKewajiban])
	}
}

// `recorded` per period: a figure that is not 0, or an account that held a row by the period's end.
func TestIncomeStatement_Recorded(t *testing.T) {
	t.Run("nothing anywhere: both periods unrecorded, every figure 0", func(t *testing.T) {
		res := incomeStatement(t, newBook(), sellingTeam, monthly, "2026-03-01")

		if res.GetCurrent().GetRecorded() || res.GetPrevious().GetRecorded() {
			t.Errorf("recorded %v / %v, want false / false", res.GetCurrent().GetRecorded(), res.GetPrevious().GetRecorded())
		}
	})

	t.Run("an account held a row by February's end: both recorded, though every figure is 0", func(t *testing.T) {
		b := newBook()
		b.accounts[accountsToFebruary] = fr.AccountSummary{HeldRows: true}
		b.accounts[accountsToMarch] = fr.AccountSummary{HeldRows: true}

		res := incomeStatement(t, b, sellingTeam, monthly, "2026-03-01")

		if !res.GetCurrent().GetRecorded() || !res.GetPrevious().GetRecorded() {
			t.Errorf("recorded %v / %v, want true / true", res.GetCurrent().GetRecorded(), res.GetPrevious().GetRecorded())
		}
	})

	t.Run("a figure in March alone: March recorded, February not", func(t *testing.T) {
		b := newBook()
		b.expense[march] = fr.ExpenseTotals{ByKind: map[int32]float64{kindPayroll: 1}}

		res := incomeStatement(t, b, sellingTeam, monthly, "2026-03-01")

		if !res.GetCurrent().GetRecorded() || res.GetPrevious().GetRecorded() {
			t.Errorf("recorded %v / %v, want true / false", res.GetCurrent().GetRecorded(), res.GetPrevious().GetRecorded())
		}
	})
}

// ANY SOURCE ERROR FAILS THE READ — no half statement; the source's own code is kept.
func TestIncomeStatement_ASourceErrorFailsTheRead(t *testing.T) {
	for _, source := range []string{"team", "expense", "liability", "settlement", "orders", "shipping", "accounts"} {
		t.Run(source, func(t *testing.T) {
			b := newBook()
			b.failing = source
			b.failErr = connect.NewError(connect.CodeUnavailable, errors.New(source+" is down"))

			res, err := newService(b).FinancialReportIncomeStatement(context.Background(), connect.NewRequest(
				&frv1.FinancialReportIncomeStatementRequest{TeamId: sellingTeam, GroupBy: monthly, From: "2026-03-01"}))
			if err == nil {
				t.Fatalf("answered %v with %s failing, want an error", res.Msg, source)
			}

			if connect.CodeOf(err) != connect.CodeUnavailable {
				t.Errorf("code %s, want the source's unavailable", connect.CodeOf(err))
			}
		})
	}
}

// AN UNKNOWN TEAM has no statement.
func TestIncomeStatement_UnknownTeamIsNotFound(t *testing.T) {
	_, err := newService(newBook()).FinancialReportIncomeStatement(context.Background(), connect.NewRequest(
		&frv1.FinancialReportIncomeStatementRequest{TeamId: 404, GroupBy: monthly, From: "2026-03-01"}))
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("err %v, want NotFound", err)
	}

	wantRefusal(t, err, "team_not_found")
}

func maps(got, want map[frv1.FinancialReportLine]float64) bool {
	if len(got) != len(want) {
		return false
	}

	for l, v := range want {
		g, ok := got[l]
		if !ok || g != v {
			return false
		}
	}

	return true
}
