package financial_report_v1

import (
	financial_reportv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
)

// THE ROWS of each statement, in the order drawn — the accepted prototype's `statementRows` (frontend
// `pages/financial-report/sample.ts`, the-financial-report-prototype-is-accepted) — and THE ONE RULE every subtotal,
// result and the Selisih is computed by (`statementTotals`). No total is typed anywhere: a total is its signed terms,
// each a row above it. A heading (PENDAPATAN, BEBAN, ASET, KEWAJIBAN, EKUITAS) carries no figure and is not a row here.

// line is a statement row's key — the proto enum, named for the prototype's key.
type line = financial_reportv1.FinancialReportLine

const (
	penjualan              = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_PENJUALAN
	pendapatanLain         = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_PENDAPATAN_LAIN
	jumlahPendapatan       = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_PENDAPATAN
	hpp                    = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_HPP
	labaKotor              = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_LABA_KOTOR
	biayaMarketplace       = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_BIAYA_MARKETPLACE
	adminKomisi            = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_ADMIN_KOMISI
	iklan                  = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_IKLAN
	ongkosKirim            = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_ONGKOS_KIRIM
	biayaGudang            = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_BIAYA_GUDANG
	gaji                   = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_GAJI
	operasional            = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_OPERASIONAL
	lainnya                = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_LAINNYA
	jumlahBeban            = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_BEBAN
	labaBersih             = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_LABA_BERSIH
	jasaGudang             = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JASA_GUDANG
	stokHilang             = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_STOK_HILANG
	kasBank                = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_KAS_BANK
	saldoMarketplace       = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_SALDO_MARKETPLACE
	piutangAntarTim        = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_PIUTANG_ANTAR_TIM
	piutangMarketplace     = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_PIUTANG_MARKETPLACE
	persediaan             = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_PERSEDIAAN
	jumlahAset             = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_ASET
	utangAntarTim          = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_UTANG_ANTAR_TIM
	utangPemasok           = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_UTANG_PEMASOK
	utangAntarTimBarang    = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_UTANG_ANTAR_TIM_BARANG
	jumlahKewajiban        = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_KEWAJIBAN
	modal                  = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_MODAL
	labaDitahan            = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_LABA_DITAHAN
	labaPeriodeIni         = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_LABA_PERIODE_INI
	jumlahEkuitas          = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_EKUITAS
	selisih                = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_SELISIH
	jumlahKewajibanEkuitas = financial_reportv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_KEWAJIBAN_EKUITAS
)

// statementKind is which statement — the page's two tabs.
type statementKind int

const (
	labaRugi statementKind = iota
	neraca
)

// rowKind is the prototype's row kind, less the heading.
type rowKind int

const (
	rowLine     rowKind = iota // a figure read through a port (lines.go); 0 when `noSource`
	rowSubtotal                // a section's sum — Jumlah Pendapatan, Jumlah Aset
	rowResult                  // a step of the statement — Laba Kotor, Laba Bersih, Jumlah Kewajiban dan Ekuitas
	rowSelisih                 // what Aset exceeds Kewajiban + Ekuitas by
)

// term is one term of a computed row: another row's figure, added or taken away.
type term struct {
	line line
	sign float64
}

type row struct {
	kind rowKind
	line line
	// noSource: nothing in the app records this line yet — sent with `no_source`, counted 0 in every total.
	noSource bool
	sum      []term
}

func plus(l line) term  { return term{line: l, sign: 1} }
func minus(l line) term { return term{line: l, sign: -1} }

func figureRow(l line) row                { return row{kind: rowLine, line: l} }
func noSourceRow(l line) row              { return row{kind: rowLine, line: l, noSource: true} }
func subtotalRow(l line, sum ...term) row { return row{kind: rowSubtotal, line: l, sum: sum} }
func resultRow(l line, sum ...term) row   { return row{kind: rowResult, line: l, sum: sum} }

// sellingLabaRugi — SAK EMKM's order: Pendapatan − HPP = Laba Kotor; − Beban = Laba Bersih.
var sellingLabaRugi = []row{
	figureRow(penjualan),
	figureRow(pendapatanLain),
	subtotalRow(jumlahPendapatan, plus(penjualan), plus(pendapatanLain)),
	figureRow(hpp),
	resultRow(labaKotor, plus(jumlahPendapatan), minus(hpp)),
	figureRow(biayaMarketplace),
	// Admin and commission stay inside the platform's balance, unnamed — no source yet.
	noSourceRow(adminKomisi),
	figureRow(iklan),
	figureRow(ongkosKirim),
	figureRow(biayaGudang),
	figureRow(gaji),
	figureRow(operasional),
	figureRow(lainnya),
	subtotalRow(jumlahBeban,
		plus(biayaMarketplace), plus(adminKomisi), plus(iklan), plus(ongkosKirim), plus(biayaGudang),
		plus(gaji), plus(operasional), plus(lainnya),
	),
	resultRow(labaBersih, plus(labaKotor), minus(jumlahBeban)),
}

// warehouseLabaRugi — it sells no goods: no HPP, no Laba Kotor. Its income is the handling fees it charged.
var warehouseLabaRugi = []row{
	figureRow(jasaGudang),
	figureRow(pendapatanLain),
	subtotalRow(jumlahPendapatan, plus(jasaGudang), plus(pendapatanLain)),
	figureRow(gaji),
	figureRow(operasional),
	figureRow(lainnya),
	figureRow(stokHilang),
	subtotalRow(jumlahBeban, plus(gaji), plus(operasional), plus(lainnya), plus(stokHilang)),
	resultRow(labaBersih, plus(jumlahPendapatan), minus(jumlahBeban)),
}

// rootLabaRugi — the warehouse's Laba Rugi WITHOUT Jasa gudang (the accept's ⚠ not-drawn row): Jumlah Pendapatan =
// Pendapatan lain-lain. Derived from the warehouse's table, so the two cannot drift.
var rootLabaRugi = without(warehouseLabaRugi, jasaGudang)

// equity — Ekuitas, the Selisih and the bottom line, the same for every team type. Modal is READ, never derived
// (a-neraca-that-does-not-balance-shows-its-selisih: never stretched to hide the gap).
var equity = []row{
	figureRow(modal),
	figureRow(labaDitahan),
	figureRow(labaPeriodeIni),
	subtotalRow(jumlahEkuitas, plus(modal), plus(labaDitahan), plus(labaPeriodeIni)),
	{kind: rowSelisih, line: selisih, sum: []term{plus(jumlahAset), minus(jumlahKewajiban), minus(jumlahEkuitas)}},
	resultRow(jumlahKewajibanEkuitas, plus(jumlahKewajiban), plus(jumlahEkuitas), plus(selisih)),
}

// sellingNeraca — at a period's last day.
var sellingNeraca = append([]row{
	figureRow(kasBank),
	noSourceRow(saldoMarketplace),
	figureRow(piutangAntarTim),
	figureRow(piutangMarketplace),
	figureRow(persediaan),
	subtotalRow(jumlahAset,
		plus(kasBank), plus(saldoMarketplace), plus(piutangAntarTim), plus(piutangMarketplace), plus(persediaan),
	),
	figureRow(utangAntarTim),
	noSourceRow(utangPemasok),
	subtotalRow(jumlahKewajiban, plus(utangAntarTim), plus(utangPemasok)),
}, equity...)

// warehouseNeraca — no Persediaan: the goods it holds are other teams'. Its Utang is the goods it broke or lost.
var warehouseNeraca = append([]row{
	figureRow(kasBank),
	figureRow(piutangAntarTim),
	subtotalRow(jumlahAset, plus(kasBank), plus(piutangAntarTim)),
	figureRow(utangAntarTimBarang),
	subtotalRow(jumlahKewajiban, plus(utangAntarTimBarang)),
}, equity...)

// statementRows picks a team type's rows: a warehouse its own; the root team the warehouse's Laba Rugi without Jasa
// gudang and the warehouse's Neraca; every other type (a selling team, the admin team) the selling team's.
func statementRows(teamType teamv1.TeamType, kind statementKind) []row {
	switch teamType {
	case teamv1.TeamType_TEAM_TYPE_WAREHOUSE:
		if kind == labaRugi {
			return warehouseLabaRugi
		}

		return warehouseNeraca
	case teamv1.TeamType_TEAM_TYPE_ROOT:
		if kind == labaRugi {
			return rootLabaRugi
		}

		return warehouseNeraca
	}

	if kind == labaRugi {
		return sellingLabaRugi
	}

	return sellingNeraca
}

// isSelling: the team takes the selling rows — and so reads the selling-only sources.
func isSelling(teamType teamv1.TeamType) bool {
	return teamType != teamv1.TeamType_TEAM_TYPE_WAREHOUSE && teamType != teamv1.TeamType_TEAM_TYPE_ROOT
}

// without drops a line's row and every term naming it.
func without(rows []row, drop line) []row {
	out := make([]row, 0, len(rows))

	for _, r := range rows {
		if r.line == drop {
			continue
		}

		kept := r
		kept.sum = nil

		for _, t := range r.sum {
			if t.line != drop {
				kept.sum = append(kept.sum, t)
			}
		}

		out = append(out, kept)
	}

	return out
}

// statementTotals is THE ONE RULE — the prototype's `statementTotals`, mirrored. Every line takes its figure (0 with no
// source, whatever the figures say); every subtotal, result and the Selisih adds its signed terms, in the order drawn,
// so a term is always a row above. Pure: the same rows and figures give the same totals.
func statementTotals(rows []row, figures map[line]float64) map[line]float64 {
	totals := make(map[line]float64, len(rows))

	for _, r := range rows {
		if r.kind != rowLine {
			continue
		}

		if r.noSource {
			totals[r.line] = 0
		} else {
			totals[r.line] = figures[r.line]
		}
	}

	for _, r := range rows {
		if r.kind == rowLine {
			continue
		}

		var sum float64
		for _, t := range r.sum {
			sum += t.sign * totals[t.line]
		}

		totals[r.line] = sum
	}

	return totals
}

// statementPeriod is one column: every row's figure in the order drawn, and whether the team had recorded anything by
// its `to` — a figure that is not 0, or an account that held a row by then (`held`).
func statementPeriod(p period, rows []row, figures map[line]float64, held bool) *financial_reportv1.FinancialReportPeriod {
	totals := statementTotals(rows, figures)
	out := &financial_reportv1.FinancialReportPeriod{
		From:     p.window().From,
		To:       p.window().To,
		Recorded: held,
		Figures:  make([]*financial_reportv1.FinancialReportFigure, 0, len(rows)),
	}

	for _, r := range rows {
		amount := totals[r.line]
		if amount != 0 {
			out.Recorded = true
		}

		out.Figures = append(out.Figures, &financial_reportv1.FinancialReportFigure{
			Line:     r.line,
			Amount:   amount,
			NoSource: r.noSource,
		})
	}

	return out
}
