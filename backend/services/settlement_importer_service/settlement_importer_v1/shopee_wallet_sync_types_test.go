package settlement_importer_v1_test

import (
	"testing"
	"time"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// THE TYPE TABLE IS SHOPEE'S OWN GROUPING (the-extension-syncs-shopee-wallet-transactions) — the owner's 464
// (AFFILIATE_SAMPLE_SHIPPING_FEE_DEDUCT, *Adjustment for Affiliate Free Sample Shipping Fee*), held as not mapped
// before, reads SYNCABLE, posts — as affiliate_fee, the kind its type names (a-shopee-row-books-the-kind-its-type-names;
// #285 named this test …SyncsAsAdjustment while it posted marketplace_adjustment) — and then reads SYNCED; 450
// PAID_ADS_CHARGE (Shopee's wallet-payment tab) posts as external_ads_fee. The refunds and SPinjam, once held, book too
// (*The held refunds and SPinjam book too, on the sync*): 451 PAID_ADS_REFUND +external_ads_fee, 301 a refund from an
// order marketplace_adjustment, 802 the SPinjam disbursement other (money in) and 801 its repayment other (money out) —
// each line named by Shopee's group; a made-up type (999) is still held. All data is made up.
func TestShopeeWalletSync_AffiliateSampleShippingFeeSyncsAsAffiliateFee(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	at := wib("2026-09-08", "14:30:00")
	txs := []*settlement_importerv1.ShopeeWalletTransaction{
		walletTx("F-464", 464, 3, outFlow, 9_500, at, ""),
		walletTx("F-450", 450, 3, outFlow, 40_000, at.Add(time.Minute), ""),
		walletTx("F-451", 451, 3, inFlow, 3_000, at.Add(2*time.Minute), ""),
		walletTx("F-802", 802, 3, inFlow, 1_000_000, at.Add(3*time.Minute), ""),
		walletTx("F-301", 301, 3, inFlow, 20_000, at.Add(4*time.Minute), ""),
		walletTx("F-801", 801, 3, outFlow, 250_000, at.Add(5*time.Minute), ""),
		walletTx("F-999", 999, 3, inFlow, 1_000, at.Add(6*time.Minute), ""),
	}

	states := func() []settlement_importerv1.ShopeeWalletSyncState {
		rows := make([]*settlement_importerv1.ShopeeWalletSyncStateRow, 0, len(txs))
		for _, tx := range txs {
			rows = append(rows, stateRow(tx))
		}

		out := []settlement_importerv1.ShopeeWalletSyncState{}
		for _, item := range w.syncState(t, shopeeShop, rows...).GetItems() {
			out = append(out, item.GetState())
		}

		return out
	}

	const (
		syncable  = settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_SYNCABLE
		synced    = settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_SYNCED
		notMapped = settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_NOT_MAPPED
		posted    = settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_POSTED
		held      = settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_NOT_MAPPED
	)

	// BEFORE — every one of Shopee's types can be picked; only the made-up one cannot.
	assertStates(t, "before the sync", states(), syncable, syncable, syncable, syncable, syncable, syncable, notMapped)

	res := w.sync(t, shopeeShop, txs...)

	got := outcomes(res)
	want := []settlement_importerv1.ShopeeWalletSyncOutcome{posted, posted, posted, posted, posted, posted, held}

	for i := range want {
		if i >= len(got) || got[i] != want[i] {
			t.Fatalf("outcomes = %v, want %v", got, want)
		}
	}

	// THE POSTS — the kind each type names, signed by its direction, to the shop, under the extension source.
	posts := postedKeys(w)
	if len(posts) != 6 {
		t.Fatalf("the ledger got %d posts, want 6 (464 450 451 802 301 801): %v", len(posts), posts)
	}

	fee := posts["shopee:wallet:F-464"]
	if fee.Source != settlementv1.SourceType_SOURCE_TYPE_EXTENSION ||
		fee.SettlementType != settlementv1.SettlementType_SETTLEMENT_TYPE_AFFILIATE_FEE ||
		fee.Change != -9_500 || fee.OrderID != 0 || fee.ShopID != shopeeShop || fee.OccurredOn != "2026-09-08" {
		t.Errorf("464 posted as %+v — want affiliate_fee, −9.500, to shop %d on 2026-09-08", fee, shopeeShop)
	}

	ads := posts["shopee:wallet:F-450"]
	if ads.SettlementType != settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE || ads.Change != -40_000 {
		t.Errorf("450 posted as %+v — want external_ads_fee, −40.000", ads)
	}

	for _, c := range []struct {
		id     string
		kind   settlementv1.SettlementType
		change float64
	}{
		{"F-451", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, 3_000},
		{"F-802", settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER, 1_000_000},
		{"F-301", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, 20_000},
		{"F-801", settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER, -250_000},
	} {
		p := posts["shopee:wallet:"+c.id]
		if p.Source != settlementv1.SourceType_SOURCE_TYPE_EXTENSION || p.SettlementType != c.kind || p.Change != c.change ||
			p.OrderID != 0 || p.ShopID != shopeeShop || p.OccurredOn != "2026-09-08" {
			t.Errorf("%s posted as %+v — want %v, %.0f, to shop %d on 2026-09-08", c.id, p, c.kind, c.change, shopeeShop)
		}
	}

	// THE RECORD — each line names its file type or its Shopee group, or the number it could not place.
	lines := lineRows(t, db, fileRows(t, db)[0].ID)
	if len(lines) != 7 {
		t.Fatalf("%d lines, want 7", len(lines))
	}

	for i, want := range []struct{ platformType, outcome, reason, kind string }{
		{"Penyesuaian (464)", "posted", "", "affiliate_fee"},
		{"Pembayaran dengan Saldo Penjual (450)", "posted", "", "external_ads_fee"},
		{"Pengembalian Dana atas Pesanan (451)", "posted", "", "external_ads_fee"},
		{"SPinjam (802)", "posted", "", "other"},
		{"Pengembalian Dana atas Pesanan (301)", "posted", "", "marketplace_adjustment"},
		{"SPinjam (801)", "posted", "", "other"},
		{"Shopee wallet type 999", "held", "unmapped_type", ""},
	} {
		if lines[i].PlatformType != want.platformType || lines[i].Outcome != want.outcome || lines[i].Reason != want.reason ||
			lines[i].SettlementType != want.kind {
			t.Errorf("line %d = %q %s/%s %q, want %q %s/%s %q", i+1, lines[i].PlatformType, lines[i].Outcome, lines[i].Reason,
				lines[i].SettlementType, want.platformType, want.outcome, want.reason, want.kind)
		}
	}

	// AFTER — the six posted read SYNCED; the made-up type is still not mapped.
	assertStates(t, "after the sync", states(), synced, synced, synced, synced, synced, synced, notMapped)
}

// THE FILE IMPORT IS UNTOUCHED (*The held refunds and SPinjam book too, on the sync* — the sync only): the reader has
// no *Tipe Transaksi* for a refund from an order or SPinjam, so a Shopee file row typed with the very words the sync
// names those lines with is still HELD unmapped_type, and nothing reaches the ledger, while an order-income row of the
// same file posts as ever. All data is made up.
func TestShopeeSettlementImport_ARefundOrSPinjamRowIsStillHeld(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	w.importShopee(t, shopeeShop, shopeeStatement(t,
		shopeeRow{"2026-09-02 10:00:00", "Penghasilan dari Pesanan", "Penghasilan dari Pesanan #2509NNN", "2509NNN", "Transaksi Masuk", "50000.00", "Transaksi Selesai", "50000.00"},
		shopeeRow{"2026-09-03 10:00:00", "Pengembalian Dana atas Pesanan", "Pengembalian Dana atas Pesanan #2509NNN", "2509NNN", "Transaksi Masuk", "20000.00", "Transaksi Selesai", "70000.00"},
		shopeeRow{"2026-09-04 10:00:00", "SPinjam", "Pencairan SPinjam untuk Penjual", "-", "Transaksi Masuk", "1000000.00", "Transaksi Selesai", "1070000.00"},
	))
	w.svc.Wait()

	posted := w.ledger.posted()
	if len(posted) != 1 || posted[0].SettlementType != settlementv1.SettlementType_SETTLEMENT_TYPE_FUND {
		t.Fatalf("the ledger got %+v — want the order income only", posted)
	}

	lines := lineRows(t, db, fileRows(t, db)[0].ID)
	if len(lines) != 3 {
		t.Fatalf("%d lines, want 3", len(lines))
	}

	for i, want := range []struct{ outcome, reason string }{
		{"posted", "no_order"},
		{"held", "unmapped_type"},
		{"held", "unmapped_type"},
	} {
		if lines[i].Outcome != want.outcome || lines[i].Reason != want.reason {
			t.Errorf("row %d = %s/%s, want %s/%s", i+1, lines[i].Outcome, lines[i].Reason, want.outcome, want.reason)
		}
	}
}

func assertStates(t *testing.T, when string, got []settlement_importerv1.ShopeeWalletSyncState, want ...settlement_importerv1.ShopeeWalletSyncState) {
	t.Helper()

	if len(got) != len(want) {
		t.Fatalf("%s: %d states, want %d", when, len(got), len(want))
	}

	for i := range want {
		if got[i] != want[i] {
			t.Errorf("%s: row %d = %v, want %v", when, i+1, got[i], want[i])
		}
	}
}
