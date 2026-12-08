package settlement_importer_v1

import (
	"errors"
	"strconv"
	"testing"
	"time"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_excel_readers"
)

// shopeeWalletTabs is Shopee's own grouping as `get_wallet_transaction_types_meta` answered it on 2026-12-07 — each
// tab's transaction_types in Shopee's order, copied by hand apart from shopeeWalletFileTypes so a slip in either shows.
// file "" = a group the file reader has no *Tipe Transaksi* for: it books on the sync only, its line named by group.
var shopeeWalletTabs = []struct {
	tab   int
	name  string
	types []int32
	file  san_excel_readers.ShopeeSettlementType
	group string
	books settlementv1.SettlementType
}{
	{1, "wallet_order_income", []int32{101, 102, 2102, 2101},
		san_excel_readers.ShopeeOrderIncome, "", settlementv1.SettlementType_SETTLEMENT_TYPE_FUND},
	{2, "wallet_adjustment_filter", []int32{
		402, 401, 404, 405, 460, 406, 407, 408, 412, 415, 416, 417, 411, 461, 413, 414, 418, 419,
		464, 462, 463, 465, 468, 469, 471, 472, 473, 477, 474, 478, 479, 2406, 2407, 483, 484,
	}, san_excel_readers.ShopeeAdjustment, "", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT},
	{3, "wallet_wallet_payment", []int32{502, 501, 503, 450},
		san_excel_readers.ShopeeBalancePayment, "", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT},
	{4, "wallet_refund_from_order", []int32{301, 504, 505, 302, 451},
		"", "Pengembalian Dana atas Pesanan", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT},
	{5, "wallet_withdrawals", []int32{203, 201, 4001, 4000},
		san_excel_readers.ShopeeWithdrawal, "", settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL},
	{8, "seller_loan", []int32{801, 802},
		"", "SPinjam", settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER},
}

// shopeeWalletTypeCount is how many types Shopee's tabs list — every one of them syncs (*The held refunds and SPinjam
// book too, on the sync*).
const shopeeWalletTypeCount = 54

// THE TYPE TABLE IS SHOPEE'S OWN GROUPING (the-extension-syncs-shopee-wallet-transactions): every type of tabs 1, 2,
// 3 and 5 maps to its tab's file *Tipe Transaksi*; every type of tabs 4 and 8 maps to NO file type, named by its
// Shopee group and carrying a kind of its own (the file side still holds them); the table maps nothing else — all 54.
func TestShopeeWalletFileTypes_AreShopeesOwnGrouping(t *testing.T) {
	listed := 0

	for _, tab := range shopeeWalletTabs {
		for _, n := range tab.types {
			listed++

			got, mapped := shopeeWalletFileTypes[n]
			if !mapped {
				t.Errorf("tab %d %s: type %d is not mapped — every one of Shopee's types syncs", tab.tab, tab.name, n)

				continue
			}

			if got.file != tab.file || got.groupName() != string(tab.file)+tab.group {
				t.Errorf("tab %d %s: type %d maps to file %q, group %q — want file %q, group %q", tab.tab, tab.name, n,
					got.file, got.groupName(), tab.file, string(tab.file)+tab.group)
			}

			if tab.file == "" && got.kind == "" {
				t.Errorf("tab %d %s: type %d has no file type and no kind of its own — it could only be held", tab.tab, tab.name, n)
			}
		}
	}

	if listed != shopeeWalletTypeCount {
		t.Fatalf("the tabs list %d types, want Shopee's %d", listed, shopeeWalletTypeCount)
	}

	if len(shopeeWalletFileTypes) != listed {
		t.Errorf("the table maps %d types, want exactly Shopee's %d", len(shopeeWalletFileTypes), listed)
	}
}

// ownKinds is the spec table of a-shopee-row-books-the-kind-its-type-names — each type the decision gives a kind of its
// own, copied by hand apart from shopeeWalletFileTypes so a slip in either shows. 501 502 503 are not here: their note decides.
var ownKinds = map[int32]settlementv1.SettlementType{
	460: settlementv1.SettlementType_SETTLEMENT_TYPE_AFFILIATE_FEE, // AFFILIATE_FEE_DEDUCT
	412: settlementv1.SettlementType_SETTLEMENT_TYPE_AFFILIATE_FEE, // AFFILIATE_COMMISSION_FEE_ADD
	462: settlementv1.SettlementType_SETTLEMENT_TYPE_AFFILIATE_FEE, // AMS_COMMISSION_FEE_ADD
	463: settlementv1.SettlementType_SETTLEMENT_TYPE_AFFILIATE_FEE, // AMS_COMMISSION_FEE_DEDUCT
	464: settlementv1.SettlementType_SETTLEMENT_TYPE_AFFILIATE_FEE, // AFFILIATE_SAMPLE_SHIPPING_FEE_DEDUCT

	450: settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, // PAID_ADS_CHARGE

	408: settlementv1.SettlementType_SETTLEMENT_TYPE_SHIPMENT_ADJUSTMENT, // FSF_COST_PASSING_DEDUCT
	468: settlementv1.SettlementType_SETTLEMENT_TYPE_SHIPMENT_ADJUSTMENT, // SHIPPING_FEE_CLAIM_ADD

	461: settlementv1.SettlementType_SETTLEMENT_TYPE_LOGISTIC_REIMBURSEMENT, // LOST_PARCEL_SELLER_ADD

	415: settlementv1.SettlementType_SETTLEMENT_TYPE_PLATFORM_REIMBURSEMENT, // SELLER_COMPENSATE_ADD
	465: settlementv1.SettlementType_SETTLEMENT_TYPE_PLATFORM_REIMBURSEMENT, // NON_RECEIPT_RR_SELLER_COMPENSATE_ADD
	471: settlementv1.SettlementType_SETTLEMENT_TYPE_PLATFORM_REIMBURSEMENT, // INSTANT_CANCELLATION_SELLER_COMPENSATE_ADD
	474: settlementv1.SettlementType_SETTLEMENT_TYPE_PLATFORM_REIMBURSEMENT, // FULFILMENT_COMPENSATE_ADD
	477: settlementv1.SettlementType_SETTLEMENT_TYPE_PLATFORM_REIMBURSEMENT, // RETURN_COMPENSATION_SERVICE_ADD

	416: settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_PROGRAM, // CAMPAIGN_PACKAGE_ADD
	417: settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_PROGRAM, // CAMPAIGN_PACKAGE_MINUS

	// *The held refunds and SPinjam book too, on the sync* — tab 4 and tab 8, which have no file Tipe Transaksi.
	451: settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE,       // PAID_ADS_REFUND
	301: settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, // REFUND_VERIFIED_ADD
	302: settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, // AUTO_REFUND_ADD
	504: settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, // SPM_REFUND_ADD
	505: settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, // APM_REFUND_ADD
	801: settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER,                  // AUTO_DEDUCT_SELLER
	802: settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER,                  // DISBURSEMENT_LOAN_SELLER
}

// A-SHOPEE-ROW-BOOKS-THE-KIND-ITS-TYPE-NAMES, the table: exactly the decision's types carry a kind of their own, each
// the decision's kind, and only 501 502 503 are decided by their note — every other type books its group's kind.
func TestShopeeWalletFileTypes_OwnKindsAreTheDecisionsTable(t *testing.T) {
	for n, entry := range shopeeWalletFileTypes {
		want, listed := ownKinds[n]

		if !listed {
			if entry.kind != "" {
				t.Errorf("type %d books %q of its own — the decision lists no kind for it", n, entry.kind)
			}

			continue
		}

		if settlementTypeEnum[entry.kind] != want {
			t.Errorf("type %d books %q, want %v", n, entry.kind, want)
		}
	}

	for n := range ownKinds {
		_, mapped := shopeeWalletFileTypes[n]
		if !mapped {
			t.Errorf("type %d is listed by the decision but not in the table", n)
		}
	}

	for n, entry := range shopeeWalletFileTypes {
		if entry.adsTopUp != (n == 501 || n == 502 || n == 503) {
			t.Errorf("type %d: adsTopUp = %v — only 501 PAID_BY_WALLET, 502 SPM_DEDUCT and 503 APM_DEDUCT are decided by their note", n, entry.adsTopUp)
		}
	}
}

// 501 PAID_BY_WALLET, 502 SPM_DEDUCT and 503 APM_DEDUCT book external_ads_fee only when Shopee's note is the ads top-up
// (case-folded, "saldo iklan"), else marketplace_adjustment; no other type reads its note — 402 or a refund stays what
// it is whatever the note says.
func TestClassifyWallet_AdsTopUpByItsNote(t *testing.T) {
	const (
		ads        = settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE
		adjustment = settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT
	)

	for _, c := range []struct {
		txType int32
		note   string
		books  settlementv1.SettlementType
	}{
		{501, "Isi Ulang Saldo Iklan/Koin Penjual", ads},
		{501, "ISI ULANG SALDO IKLAN/KOIN PENJUAL", ads},
		{501, "Pembayaran dengan Saldo Penjual - Isi Ulang Saldo Iklan/Koin Penjual", ads},
		{501, "", adjustment},
		{501, `{"order_id":123}`, adjustment},
		{501, "Pembayaran dengan Saldo Penjual", adjustment},
		{502, "Isi Ulang Saldo Iklan/Koin Penjual", ads},
		{503, "isi ulang saldo iklan/koin penjual", ads},
		{502, "", adjustment},
		{503, "Pembayaran dengan Saldo Penjual", adjustment},
		{402, "Isi Ulang Saldo Iklan/Koin Penjual", adjustment},
	} {
		tx := walletTransaction{
			id: "A-1", txType: c.txType, status: walletStatusCompleted, note: c.note,
			flow: settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_OUT, amount: 25_000,
			createdAt: time.Date(2026, 9, 8, 7, 30, 0, 0, time.UTC),
		}
		rec := walletRecord(tx, time.Time{})
		classifyWallet(&rec, tx)

		if rec.outcome != "" || rec.settlementType != c.books {
			t.Errorf("type %d note %q = outcome %q, %v — want posted as %v", c.txType, c.note, rec.outcome, rec.settlementType, c.books)
		}
	}
}

// ONE TRANSACTION, ONE KIND (a-shopee-row-books-the-kind-its-type-names): for every (type number, description) pair with
// evidence, the sync's number and the file's Deskripsi book the same kind. The descriptions are the sample workbooks'
// own (examples/settlement_samples/shopee) and the real import's top-up; the number is the Shopee type whose NAME the
// words carry. A description the file table does not know books its group's kind — the kind every type of that tab
// WITHOUT one of its own books on the sync — so those agree for each such type too.
func TestWalletKinds_AgreeWithTheFileReader(t *testing.T) {
	syncKind := func(txType int32, note string) san_excel_readers.SettlementType {
		entry, mapped := shopeeWalletFileTypes[txType]
		if !mapped {
			t.Fatalf("type %d is not mapped", txType)
		}

		kind, err := walletKind(entry, note)
		if err != nil {
			t.Fatalf("type %d: %v", txType, err)
		}

		return kind
	}

	fileKind := func(txType int32, description string) san_excel_readers.SettlementType {
		item := san_excel_readers.ShopeeSettlementItem{Type: shopeeWalletFileTypes[txType].file, Description: description}

		kind, err := item.SettlementType()
		if err != nil {
			t.Fatalf("type %d %q: %v", txType, description, err)
		}

		return kind
	}

	evidence := []struct {
		txType      int32
		description string
		books       san_excel_readers.SettlementType
	}{
		// 463 AMS_COMMISSION_FEE_DEDUCT — awan_biaya_ams.xlsx
		{463, "Pemotongan biaya komisi AMS untuk Pesanan 260202M3QERYDU", san_excel_readers.SettlementAffiliateFee},
		// 461 LOST_PARCEL_SELLER_ADD — awan_biaya_ams.xlsx, shopee_wd_tidak_cocok.xlsx
		{461, "Kompensasi kehilangan untuk paket #SPXID05479928533C pada pesanan #25121265K0JD8D. Untuk Penjual yang mengaktifkan Asuransi Pengiriman Shopee, pengajuan klaim sedang diproses. Mohon ditunggu", san_excel_readers.SettlementLogisticReimbursement},
		{461, "Kompensasi kehilangan untuk paket #SPXID05151517266A pada pesanan #251023TC9CH4KH. Untuk Penjual yang mengaktifkan Asuransi Pengiriman Shopee, pengajuan klaim sedang diproses. Mohon ditunggu", san_excel_readers.SettlementLogisticReimbursement},
		// 501 PAID_BY_WALLET, the ads top-up — the real import shopee.go notes at ShopeeBalancePayment
		{501, "Isi Ulang Saldo Iklan/Koin Penjual", san_excel_readers.SettlementExternalAdsFee},
		// 502 / 503 — the extension's labels put the top-up words on them (walletLabels.ts)
		{502, "Isi Ulang Saldo Iklan/Koin Penjual", san_excel_readers.SettlementExternalAdsFee},
		{503, "Isi Ulang Saldo Iklan/Koin Penjual", san_excel_readers.SettlementExternalAdsFee},
	}

	for _, e := range evidence {
		sync := syncKind(e.txType, e.description)
		file := fileKind(e.txType, e.description)

		if sync != e.books || file != e.books {
			t.Errorf("type %d %q: the sync books %q, the file %q — want both %q", e.txType, e.description, sync, file, e.books)
		}
	}

	// The samples' Penyesuaian descriptions the file table does not know (shopee_wd_tidak_cocok.xlsx,
	// awan_beban_return.xlsx and the rest): the file books the group's kind, as every tab-2 type without its own does.
	unknown := []string{
		"Penyesuaian Saldo Penjual untuk biaya premi Pesanan yang Gagal Terkirim: 2512126PQE3802",
		"Penyesuaian untuk 2510168EY3K8VG",
		"[Penambahan Wallet] Penggantian Dana Sebagian Barang Hilang 2511280637SS8X",
	}

	for n, entry := range shopeeWalletFileTypes {
		if entry.kind != "" || entry.adsTopUp || entry.file != san_excel_readers.ShopeeAdjustment {
			continue
		}

		for _, description := range unknown {
			sync := syncKind(n, description)
			file := fileKind(n, description)

			if sync != file || sync != san_excel_readers.SettlementMarketplaceAdjustment {
				t.Errorf("type %d %q: the sync books %q, the file %q — want both marketplace_adjustment", n, description, sync, file)
			}
		}
	}
}

// Each tab books as its file line would: a completed transaction of tabs 1–3 is classified fund /
// marketplace_adjustment — or, for a type the decision lists (ownKinds), its own kind — and one of tabs 4 and 8, which
// the file has no Tipe Transaksi for, posts its own kind with its line named by Shopee's group (*The held refunds and
// SPinjam book too, on the sync*), money in or out.
func TestClassifyWallet_EachTabBooksAsItsFileLine(t *testing.T) {
	at := time.Date(2026, 9, 8, 7, 30, 0, 0, time.UTC)

	for _, tab := range shopeeWalletTabs {
		if tab.tab == 5 {
			continue // the withdrawal rule — its own test below
		}

		for _, n := range tab.types {
			for _, flow := range []settlement_importerv1.ShopeeWalletFlow{
				settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_OUT,
				settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_IN,
			} {
				tx := walletTransaction{
					id: "C-1", txType: n, status: walletStatusCompleted, flow: flow, amount: 1_000, createdAt: at,
				}
				rec := walletRecord(tx, time.Time{})
				classifyWallet(&rec, tx)

				books := tab.books
				own, listed := ownKinds[n]
				if listed {
					books = own
				}

				names := string(tab.file) + tab.group + " (" + itoa(n) + ")"
				if rec.outcome != "" || rec.settlementType != books || rec.platformType != names {
					t.Errorf("tab %d type %d %s = outcome %q/%s, %v, %q — want posted as %v, %q", tab.tab, n, flowWord(flow),
						rec.outcome, rec.reason, rec.settlementType, rec.platformType, books, names)
				}
			}
		}
	}
}

// THE SEVEN ONCE HELD (*The held refunds and SPinjam book too, on the sync*): 451 PAID_ADS_REFUND books
// external_ads_fee, the four order refunds marketplace_adjustment, both SPinjam types other — each with its line named
// "<Shopee's group> (<number>)" and whatever Shopee's note says; the status and the direction decide nothing (they are
// no withdrawal).
func TestClassifyWallet_TheRefundsAndSPinjamBookTheirOwnKind(t *testing.T) {
	const (
		in  = settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_IN
		out = settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_OUT
	)

	for _, c := range []struct {
		txType int32
		flow   settlement_importerv1.ShopeeWalletFlow
		note   string
		books  settlementv1.SettlementType
		names  string
	}{
		{451, in, "Pengembalian Dana Isi Saldo Iklan Otomatis", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, "Pengembalian Dana atas Pesanan (451)"},
		{301, in, "", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, "Pengembalian Dana atas Pesanan (301)"},
		{302, in, "", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, "Pengembalian Dana atas Pesanan (302)"},
		{504, in, "Isi Ulang Saldo Iklan/Koin Penjual", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, "Pengembalian Dana atas Pesanan (504)"},
		{505, in, "", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, "Pengembalian Dana atas Pesanan (505)"},
		{802, in, "Pencairan SPinjam untuk Penjual", settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER, "SPinjam (802)"},
		{801, out, "Pembayaran SPinjam untuk Penjual", settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER, "SPinjam (801)"},
	} {
		tx := walletTransaction{
			id: "H-1", txType: c.txType, status: walletStatusCompleted, flow: c.flow, amount: 10_000, note: c.note,
			createdAt: time.Date(2026, 9, 8, 7, 30, 0, 0, time.UTC),
		}
		rec := walletRecord(tx, time.Time{})
		classifyWallet(&rec, tx)

		if rec.outcome != "" || rec.settlementType != c.books || rec.platformType != c.names {
			t.Errorf("type %d = outcome %q/%s, %v, %q — want posted as %v, %q", c.txType, rec.outcome, rec.reason,
				rec.settlementType, rec.platformType, c.books, c.names)
		}
	}
}

// A TYPE OUTSIDE SHOPEE'S 54 STAYS HELD: a number no tab lists (made up here, or one Shopee adds later) is held
// unmapped_type naming its number — never booked to a guessed kind.
func TestClassifyWallet_ATypeOutsideShopeesTabsIsHeld(t *testing.T) {
	for _, n := range []int32{999, 303, 452, 803, 0} {
		tx := walletTransaction{
			id: "U-1", txType: n, status: walletStatusCompleted, amount: 1_000,
			flow: settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_IN, createdAt: time.Date(2026, 9, 8, 7, 30, 0, 0, time.UTC),
		}
		rec := walletRecord(tx, time.Time{})
		classifyWallet(&rec, tx)

		want := "Shopee wallet type " + itoa(n)
		if rec.outcome != outcomeHeld || rec.reason != reasonUnmappedType || rec.detail != want || rec.platformType != want {
			t.Errorf("type %d = %s/%s/%q, %q — want held/unmapped_type naming the type", n, rec.outcome, rec.reason, rec.detail, rec.platformType)
		}
	}
}

// THE FILE SIDE STILL HOLDS THEM: the reader has no *Tipe Transaksi* for a refund from an order or SPinjam — the words
// the sync names its lines with are not a file type, and no table entry carries one for tabs 4 and 8 — so a file row of
// either group stays held until a real file shows Shopee's words (no constant is guessed).
func TestShopeeFile_TheRefundAndLoanGroupsHaveNoFileType(t *testing.T) {
	for _, words := range []string{walletRefundGroup, walletLoanGroup} {
		item := san_excel_readers.ShopeeSettlementItem{Type: san_excel_readers.ShopeeSettlementType(words)}

		kind, err := item.SettlementType()
		if !errors.Is(err, san_excel_readers.ErrNoSettlementTypeMapping) {
			t.Errorf("the reader books a %q file row as %q (err %v) — want no mapping: the file's words are unknown", words, kind, err)
		}
	}
}

// Tab 5 under the unchanged withdrawal rule (only-a-successful-withdrawal-is-recorded): 201 WITHDRAWAL_CREATED, 4000
// and 4001 post only completed with money out; 203 WITHDRAWAL_CANCELLED — the money coming back — is skipped.
func TestClassifyWallet_WithdrawalTabKeepsTheRule(t *testing.T) {
	const (
		in  = settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_IN
		out = settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_OUT
	)

	for _, c := range []struct {
		txType int32
		status int32
		flow   settlement_importerv1.ShopeeWalletFlow
		posts  bool
	}{
		{201, 3, out, true},
		{201, 4, out, false},
		{201, 2, out, false},
		{203, 3, in, false},
		{4000, 3, out, true},
		{4001, 3, out, true},
		{4001, 3, in, false},
	} {
		tx := walletTransaction{id: "W-1", txType: c.txType, status: c.status, flow: c.flow, amount: 50_000, createdAt: time.Date(2026, 9, 8, 7, 30, 0, 0, time.UTC)}
		rec := walletRecord(tx, time.Time{})
		classifyWallet(&rec, tx)

		if c.posts {
			if rec.outcome != "" || rec.settlementType != settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL {
				t.Errorf("type %d status %d %s = %s/%s, want a posted withdrawal", c.txType, c.status, flowWord(c.flow), rec.outcome, rec.reason)
			}

			continue
		}

		if rec.outcome != outcomeSkipped || rec.reason != reasonFailedWithdrawal {
			t.Errorf("type %d status %d %s = %s/%s, want skipped/failed_withdrawal", c.txType, c.status, flowWord(c.flow), rec.outcome, rec.reason)
		}
	}
}

func itoa(n int32) string {
	return strconv.FormatInt(int64(n), 10)
}
