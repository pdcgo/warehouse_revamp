package settlement_importer_v1

import (
	"fmt"
	"strings"
	"time"

	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_excel_readers"
)

// A SHOPEE WALLET TRANSACTION, READ AS A FILE LINE WOULD BE (the-extension-syncs-shopee-wallet-transactions). The
// extension hands over Shopee's numeric `transaction_type`; the file names the same money by its *Tipe Transaksi*
// words. The sync maps the number to those words — the group, and the record's platform type — and a type that names
// its OWN kind books that kind (a-shopee-row-books-the-kind-its-type-names): an affiliate charge affiliate_fee, an ads
// charge external_ads_fee. Every other type books its group's kind through the reader's own table
// (shopeeSettlementTypes, via ShopeeSettlementItem.SettlementType). The file reaches the same kinds from the row's
// Deskripsi (the reader's shopeeDescriptionKinds); TestWalletKinds_AgreeWithTheFileReader pins the two. The two groups
// the file has NO *Tipe Transaksi* for — refunds from orders and SPinjam — book on the sync only, each type its own kind
// (*The held refunds and SPinjam book too, on the sync*); their file lines stay held.

const (
	// The sheet a synced line names — Seller Centre's wallet page, where the extension reads it.
	walletSheet = "Saldo Saya"
	// THE KEY — settlement's global unique_id for a synced transaction (⚠ my spec in the decision).
	walletKeyPrefix = "shopee:wallet:"

	// Shopee's wallet `status` for a completed transaction — *Transaksi Selesai*. Read from the wallet page's bundle
	// (its transaction status enum: 1 Initial, 2 Processing, 3 Completed, 4 Failed, 100 PartiallyCompleted; its list
	// shows 3 as `sp_sw_txn_status_completed`), and 3 on every real row seen.
	walletStatusCompleted = 3

	// 501 PAID_BY_WALLET, 502 SPM_DEDUCT and 503 APM_DEDUCT are the ads top-up — external_ads_fee — when the synced
	// text says so, matched case-folded (a-shopee-row-books-the-kind-its-type-names and its 2026-12-07 🔄 line: the extension's
	// labels name the top-up on 502 / 503, so all three read their note; the file's own words are *Isi Ulang Saldo
	// Iklan/Koin Penjual*). The text read is the row's title and note joined (a-synced-row-reads-as-the-panel-shows-it):
	// the top-up's words are its TITLE, while Shopee's comment is often empty.
	walletAdsTopUpWords = "saldo iklan"

	// The two Shopee groups the FILE reader has no *Tipe Transaksi* for — Shopee's own tab names (tab 4
	// wallet_refund_from_order, tab 8 seller_loan). They name a synced line, "Pengembalian Dana atas Pesanan (301)",
	// and nothing else: never a file type, since the file's words for these groups are unknown.
	walletRefundGroup = "Pengembalian Dana atas Pesanan"
	walletLoanGroup   = "SPinjam"
)

// walletType is one Shopee wallet type: the file's *Tipe Transaksi* it belongs to and, when the type names a kind of
// its own (a-shopee-row-books-the-kind-its-type-names), that kind — none books the group's kind, from the reader's
// table. adsTopUp marks 501, 502 and 503, whose kind their note decides (walletAdsTopUpWords). A type of a group the file has no
// *Tipe Transaksi* for has no file: group names its synced line, and it always carries its own kind.
type walletType struct {
	file     san_excel_readers.ShopeeSettlementType
	group    string
	kind     san_excel_readers.SettlementType
	adsTopUp bool
}

// groupName is the words a synced line's type names: the file's *Tipe Transaksi*, else the Shopee group the file has
// none for.
func (w walletType) groupName() string {
	if w.file != "" {
		return string(w.file)
	}

	return w.group
}

// shopeeWalletFileTypes maps Shopee's numeric wallet type to the Shopee FILE's *Tipe Transaksi* (the reader's
// ShopeeSettlementType constants) — or, for the two groups the file has none for, to the Shopee group that names the
// synced line — and, for a type the decision lists, its own kind. A type absent here is HELD as unmapped, exactly as a
// file line with an unknown type.
//
// ITS OWN KIND (a-shopee-row-books-the-kind-its-type-names, the spec table): affiliate_fee — 412 460 462 463 464;
// external_ads_fee — 450, 451 (the ads charge coming back), and 501 502 503 when the note is the ads top-up;
// shipment_adjustment — 408 468; logistic_reimbursement — 461; platform_reimbursement (Shopee compensating the seller)
// — 415 465 471 474 477; marketplace_program — 416 417; marketplace_adjustment — the refunds 301 302 504 505; other —
// SPinjam 801 802 (a loan is never income or cost, while the shop's balance still matches Shopee's). Every other type
// keeps its group's kind, as before.
//
// WHERE IT CAME FROM — Shopee's OWN grouping (the-extension-syncs-shopee-wallet-transactions, *The type table is
// Shopee's own grouping*): the wallet page's *Tipe Transaksi* filter reads its groups from
// `GET /api/v4/seller/local_wallet/get_wallet_transaction_types_meta?client_type=1` → `transaction_tabs[]` (tab_type,
// tab_type_name, transaction_types, and per money_flow each type's NAME), read in a seller's Seller Centre on
// 2026-12-07. Each tab is one file *Tipe Transaksi*, so every type of a tab books as its file line would:
//
//	tab 1 wallet_order_income       → Penghasilan dari Pesanan          (fund)
//	tab 2 wallet_adjustment_filter  → Penyesuaian                       (marketplace_adjustment)
//	tab 3 wallet_wallet_payment     → Pembayaran dengan Saldo Penjual   (marketplace_adjustment)
//	tab 5 wallet_withdrawals        → Penarikan Dana                    (withdrawal — only a completed one, money out)
//
// ON THE SYNC ONLY — tab 4 wallet_refund_from_order (*Pengembalian Dana atas Pesanan* — 301 REFUND_VERIFIED_ADD, 302
// AUTO_REFUND_ADD, 451 PAID_ADS_REFUND, 504 SPM_REFUND_ADD, 505 APM_REFUND_ADD) and tab 8 seller_loan (SPinjam — 801
// AUTO_DEDUCT_SELLER, 802 DISBURSEMENT_LOAN_SELLER) book their own kind here (*The held refunds and SPinjam book too, on
// the sync*). The file reader has no *Tipe Transaksi* for either group, so the FILE side still holds their lines until
// a real *Saldo Saya* file shows Shopee's words for them — no file type is guessed. A type outside Shopee's 54, or one
// Shopee adds to a tab later, is held until a line here maps it. The NAME beside each number is Shopee's own; one
// marked selling_regions is listed by Shopee for those regions only, and is mapped with its tab all the same.
var shopeeWalletFileTypes = map[int32]walletType{
	// tab 1 wallet_order_income → Penghasilan dari Pesanan
	101:  {file: san_excel_readers.ShopeeOrderIncome}, // ESCROW_VERIFIED_ADD
	102:  {file: san_excel_readers.ShopeeOrderIncome}, // ESCROW_VERIFIED_MINUS
	2101: {file: san_excel_readers.ShopeeOrderIncome}, // DIRECT_SELLING_INCOME_ADD (selling_regions MY)
	2102: {file: san_excel_readers.ShopeeOrderIncome}, // DIRECT_SELLING_INCOME_DEDUCT (selling_regions MY)

	// tab 2 wallet_adjustment_filter → Penyesuaian
	401:  {file: san_excel_readers.ShopeeAdjustment},                                                          // ADJUSTMENT_ADD
	402:  {file: san_excel_readers.ShopeeAdjustment},                                                          // ADJUSTMENT_MINUS
	404:  {file: san_excel_readers.ShopeeAdjustment},                                                          // FBS_ADJUSTMENT_ADD
	405:  {file: san_excel_readers.ShopeeAdjustment},                                                          // FBS_ADJUSTMENT_MINUS
	406:  {file: san_excel_readers.ShopeeAdjustment},                                                          // ADJUSTMENT_CENTER_ADD
	407:  {file: san_excel_readers.ShopeeAdjustment},                                                          // ADJUSTMENT_CENTER_DEDUCT
	408:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementShipmentAdjustment},    // FSF_COST_PASSING_DEDUCT
	411:  {file: san_excel_readers.ShopeeAdjustment},                                                          // ADJUSTMENT_FOR_RR_AFTER_ESCROW_VERIFIED
	412:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementAffiliateFee},          // AFFILIATE_COMMISSION_FEE_ADD
	413:  {file: san_excel_readers.ShopeeAdjustment},                                                          // CROSS_MERCHANT_ADJUSTMENT_ADD
	414:  {file: san_excel_readers.ShopeeAdjustment},                                                          // CROSS_MERCHANT_ADJUSTMENT_DEDUCT
	415:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementPlatformReimbursement}, // SELLER_COMPENSATE_ADD
	416:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementMarketplaceProgram},    // CAMPAIGN_PACKAGE_ADD
	417:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementMarketplaceProgram},    // CAMPAIGN_PACKAGE_MINUS
	418:  {file: san_excel_readers.ShopeeAdjustment},                                                          // FBS_FEE_CHARGE_ADD
	419:  {file: san_excel_readers.ShopeeAdjustment},                                                          // FBS_FEE_CHARGE_MINUS
	460:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementAffiliateFee},          // AFFILIATE_FEE_DEDUCT
	461:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementLogisticReimbursement}, // LOST_PARCEL_SELLER_ADD
	462:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementAffiliateFee},          // AMS_COMMISSION_FEE_ADD
	463:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementAffiliateFee},          // AMS_COMMISSION_FEE_DEDUCT
	464:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementAffiliateFee},          // AFFILIATE_SAMPLE_SHIPPING_FEE_DEDUCT
	465:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementPlatformReimbursement}, // NON_RECEIPT_RR_SELLER_COMPENSATE_ADD
	468:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementShipmentAdjustment},    // SHIPPING_FEE_CLAIM_ADD
	469:  {file: san_excel_readers.ShopeeAdjustment},                                                          // INACTIVE_SELLER_FEE_DEDUCT
	471:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementPlatformReimbursement}, // INSTANT_CANCELLATION_SELLER_COMPENSATE_ADD
	472:  {file: san_excel_readers.ShopeeAdjustment},                                                          // SCS_SUPPLIER_WALLET_PAYMENT_REQUEST_ADD
	473:  {file: san_excel_readers.ShopeeAdjustment},                                                          // SCS_SUPPLIER_WALLET_PAYMENT_REQUEST_DEDUCT
	474:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementPlatformReimbursement}, // FULFILMENT_COMPENSATE_ADD
	477:  {file: san_excel_readers.ShopeeAdjustment, kind: san_excel_readers.SettlementPlatformReimbursement}, // RETURN_COMPENSATION_SERVICE_ADD
	478:  {file: san_excel_readers.ShopeeAdjustment},                                                          // SIP_REALTIME_TOPUP_ADD
	479:  {file: san_excel_readers.ShopeeAdjustment},                                                          // SIP_REALTIME_REFUND_DEDUCT
	483:  {file: san_excel_readers.ShopeeAdjustment},                                                          // REALTIME_OFFSET_ADD
	484:  {file: san_excel_readers.ShopeeAdjustment},                                                          // REALTIME_OFFSET_DEDUCT
	2406: {file: san_excel_readers.ShopeeAdjustment},                                                          // DIRECT_SELLING_ADJUSTMENT_ADD (selling_regions MY)
	2407: {file: san_excel_readers.ShopeeAdjustment},                                                          // DIRECT_SELLING_ADJUSTMENT_DEDUCT (selling_regions MY)

	// tab 3 wallet_wallet_payment → Pembayaran dengan Saldo Penjual
	450: {file: san_excel_readers.ShopeeBalancePayment, kind: san_excel_readers.SettlementExternalAdsFee}, // PAID_ADS_CHARGE
	501: {file: san_excel_readers.ShopeeBalancePayment, adsTopUp: true},                                   // PAID_BY_WALLET
	502: {file: san_excel_readers.ShopeeBalancePayment, adsTopUp: true},                                   // SPM_DEDUCT
	503: {file: san_excel_readers.ShopeeBalancePayment, adsTopUp: true},                                   // APM_DEDUCT

	// tab 4 wallet_refund_from_order → Pengembalian Dana atas Pesanan — no file Tipe Transaksi: the sync only
	301: {group: walletRefundGroup, kind: san_excel_readers.SettlementMarketplaceAdjustment}, // REFUND_VERIFIED_ADD
	302: {group: walletRefundGroup, kind: san_excel_readers.SettlementMarketplaceAdjustment}, // AUTO_REFUND_ADD
	451: {group: walletRefundGroup, kind: san_excel_readers.SettlementExternalAdsFee},        // PAID_ADS_REFUND
	504: {group: walletRefundGroup, kind: san_excel_readers.SettlementMarketplaceAdjustment}, // SPM_REFUND_ADD
	505: {group: walletRefundGroup, kind: san_excel_readers.SettlementMarketplaceAdjustment}, // APM_REFUND_ADD

	// tab 5 wallet_withdrawals → Penarikan Dana
	201:  {file: san_excel_readers.ShopeeWithdrawal}, // WITHDRAWAL_CREATED
	203:  {file: san_excel_readers.ShopeeWithdrawal}, // WITHDRAWAL_CANCELLED
	4000: {file: san_excel_readers.ShopeeWithdrawal}, // WITHDRAWAL
	4001: {file: san_excel_readers.ShopeeWithdrawal}, // WITHDRAWAL_SPLIT

	// tab 8 seller_loan → SPinjam — no file Tipe Transaksi: the sync only
	801: {group: walletLoanGroup, kind: san_excel_readers.SettlementOther}, // AUTO_DEDUCT_SELLER
	802: {group: walletLoanGroup, kind: san_excel_readers.SettlementOther}, // DISBURSEMENT_LOAN_SELLER
}

// walletTransaction is one picked transaction, whichever RPC brought it.
type walletTransaction struct {
	id        string
	txType    int32
	status    int32
	flow      settlement_importerv1.ShopeeWalletFlow
	amount    float64
	createdAt time.Time
	orderSn   string
	// note is the stored text — the row's title and readable note, `title · note` (walletStoredText): the ledger
	// row's note, the statement line's description, and what the ads top-up rule reads.
	note string
}

// walletRecord is the transaction as the importer's record — key, type, and every decision a file line would get,
// in the decision's order: the date line first, then the type and the withdrawal rule, then the amount. The order
// check (another shop's order) is the sync's, made between the date line and the type.
func walletRecord(tx walletTransaction, fileLine time.Time) record {
	rec := record{
		sheet:       walletSheet,
		key:         walletKeyPrefix + tx.id,
		orderRef:    tx.orderSn,
		description: tx.note,
		occurredOn:  tx.createdAt.In(san_excel_readers.WIB),
	}

	entry, mapped := shopeeWalletFileTypes[tx.txType]
	if mapped {
		rec.platformType = fmt.Sprintf("%s (%d)", entry.groupName(), tx.txType)
	} else {
		rec.platformType = fmt.Sprintf("Shopee wallet type %d", tx.txType)
	}

	// THE DATE LINE — at or before the shop's newest file line, only a file brings it in.
	if !fileLine.IsZero() && !tx.createdAt.After(fileLine) {
		rec.skip(reasonBeforeFileLine, fileLine.In(san_excel_readers.WIB).Format("2006-01-02 15:04:05"))
	}

	return rec
}

// classifyWallet types the record — the type's own kind, else its group's through the reader's table — and applies
// the withdrawal rule; a no-op on a record already decided (the first decision stands).
func classifyWallet(rec *record, tx walletTransaction) {
	entry, mapped := shopeeWalletFileTypes[tx.txType]
	if !mapped {
		rec.hold(reasonUnmappedType, rec.platformType)

		return
	}

	// ONLY A COMPLETED WITHDRAWAL, MONEY GOING OUT (only-a-successful-withdrawal-is-recorded) — a failed one and the
	// refund that returns it are skipped, as a file's are. By type: 201 WITHDRAWAL_CREATED, 4000 and 4001 at status 3
	// with money out post; 203 WITHDRAWAL_CANCELLED is the money coming back (Shopee lists it as money in) — skipped.
	if entry.file == san_excel_readers.ShopeeWithdrawal &&
		(tx.status != walletStatusCompleted || tx.flow != settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_OUT) {
		rec.skip(reasonFailedWithdrawal, fmt.Sprintf("status %d, %s", tx.status, flowWord(tx.flow)))
	}

	rec.classify(walletKind(entry, tx.note))
}

// walletKind is the kind a mapped type books: its own when it names one, the ads top-up (501 502 503) by its note, else its
// group's — the reader's table, read by the group alone (the sync keys on the number; only the file reads a Deskripsi).
// A type with no file *Tipe Transaksi* always carries its own kind; one that did not would find no row in the reader's
// table and be held, never guessed.
func walletKind(entry walletType, note string) (san_excel_readers.SettlementType, error) {
	if entry.kind != "" {
		return entry.kind, nil
	}

	if entry.adsTopUp && strings.Contains(strings.ToLower(note), walletAdsTopUpWords) {
		return san_excel_readers.SettlementExternalAdsFee, nil
	}

	item := san_excel_readers.ShopeeSettlementItem{Type: entry.file}

	return item.SettlementType()
}

// signedAmount is Shopee's plain positive amount, signed by its direction.
func signedAmount(tx walletTransaction) float64 {
	if tx.flow == settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_OUT {
		return -tx.amount
	}

	return tx.amount
}

func flowWord(flow settlement_importerv1.ShopeeWalletFlow) string {
	switch flow {
	case settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_IN:
		return "money in"
	case settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_OUT:
		return "money out"
	default:
		return "no direction"
	}
}
