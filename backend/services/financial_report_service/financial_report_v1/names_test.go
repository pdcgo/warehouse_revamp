package financial_report_v1_test

import (
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	frv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
)

// The rows by their prototype keys, so a test reads like the statement.
const (
	penjualan              = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_PENJUALAN
	pendapatanLain         = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_PENDAPATAN_LAIN
	jumlahPendapatan       = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_PENDAPATAN
	hpp                    = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_HPP
	labaKotor              = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_LABA_KOTOR
	biayaMarketplace       = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_BIAYA_MARKETPLACE
	adminKomisi            = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_ADMIN_KOMISI
	iklan                  = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_IKLAN
	ongkosKirim            = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_ONGKOS_KIRIM
	biayaGudang            = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_BIAYA_GUDANG
	gaji                   = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_GAJI
	operasional            = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_OPERASIONAL
	lainnya                = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_LAINNYA
	jumlahBeban            = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_BEBAN
	labaBersih             = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_LABA_BERSIH
	jasaGudang             = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JASA_GUDANG
	stokHilang             = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_STOK_HILANG
	kasBank                = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_KAS_BANK
	saldoMarketplace       = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_SALDO_MARKETPLACE
	piutangAntarTim        = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_PIUTANG_ANTAR_TIM
	piutangMarketplace     = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_PIUTANG_MARKETPLACE
	persediaan             = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_PERSEDIAAN
	jumlahAset             = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_ASET
	utangAntarTim          = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_UTANG_ANTAR_TIM
	utangPemasok           = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_UTANG_PEMASOK
	utangAntarTimBarang    = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_UTANG_ANTAR_TIM_BARANG
	jumlahKewajiban        = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_KEWAJIBAN
	modal                  = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_MODAL
	labaDitahan            = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_LABA_DITAHAN
	labaPeriodeIni         = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_LABA_PERIODE_INI
	jumlahEkuitas          = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_EKUITAS
	selisih                = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_SELISIH
	jumlahKewajibanEkuitas = frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_KEWAJIBAN_EKUITAS
)

// The sources' enum keys, as the ports carry them.
var (
	kindAds         = int32(expensev1.ExpenseKind_EXPENSE_KIND_ADS)
	kindPayroll     = int32(expensev1.ExpenseKind_EXPENSE_KIND_PAYROLL)
	kindOperational = int32(expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL)
	kindOther       = int32(expensev1.ExpenseKind_EXPENSE_KIND_OTHER)
	kindStockLoss   = int32(expensev1.ExpenseKind_EXPENSE_KIND_STOCK_LOSS)

	typePrive           = int32(expensev1.ExpenseType_EXPENSE_TYPE_PRIVE)
	typeCapitalDeposit  = int32(expensev1.ExpenseType_EXPENSE_TYPE_CAPITAL_DEPOSIT)
	typeOtherIn         = int32(expensev1.ExpenseType_EXPENSE_TYPE_OTHER_IN)
	typeReceivableIn    = int32(expensev1.ExpenseType_EXPENSE_TYPE_OUTSIDE_RECEIVABLE_RECEIVED)
	typeOtherOut        = int32(expensev1.ExpenseType_EXPENSE_TYPE_OTHER_OUT)
	typeOutsideDebtPaid = int32(expensev1.ExpenseType_EXPENSE_TYPE_OUTSIDE_DEBT_PAID)

	sourceOrderFee      = int32(liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_ORDER_FEE)
	sourceProductFee    = int32(liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_PRODUCT_FEE)
	sourceReturnAsk     = int32(liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_RETURN_INCIDENTAL_FEE)
	sourceTransferAsk   = int32(liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_TRANSFER_FEE)
	sourceCustomShipFee = int32(liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_CUSTOM_SHIPMENT_FEE)
)
