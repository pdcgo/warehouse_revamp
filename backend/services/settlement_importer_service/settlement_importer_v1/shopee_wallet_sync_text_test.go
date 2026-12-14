package settlement_importer_v1_test

import (
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// A-SYNCED-ROW-READS-AS-THE-PANEL-SHOWS-IT — a synced transaction is stored in the words the side panel shows it: the
// row's title and its readable note, `title · note`. Both the ledger row's note and the statement line's description
// carry it; the ads top-up rule reads it; an older extension's raw comment is stored as sent. All data is made up.

// titled is a wallet transaction as the extension sends it now: the panel's title and its readable note.
func titled(tx *settlement_importerv1.ShopeeWalletTransaction, title, note string) *settlement_importerv1.ShopeeWalletTransaction {
	tx.Title = title
	tx.Description = note

	return tx
}

// The stored text for a title + a note made from a JSON comment, a title only, a note only, neither (""), each part
// trimmed — the same text on the ledger row's note and on the statement line; a long one cut to 500 on the note only,
// as before.
func TestShopeeWalletSync_StoresTheTitleAndTheReadableNote(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	at := wib("2026-09-09", "08:00:00")
	step := func(i int) time.Time { return at.Add(time.Duration(i) * time.Minute) }
	longTitle := strings.Repeat("Judul panjang ", 30)
	longNote := strings.Repeat("Catatan panjang ", 30)

	txs := []*settlement_importerv1.ShopeeWalletTransaction{
		titled(walletTx("X-BOTH", 464, 3, outFlow, 9_500, step(0), ""),
			"Adjustment for Affiliate Free Sample Shipping Fee", "Free Sample Order ID: 1700000000000000001"),
		titled(walletTx("X-TITLE", 401, 3, inFlow, 1_000, step(1), ""), "Penyesuaian oleh Shopee", ""),
		titled(walletTx("X-NOTE", 401, 3, inFlow, 2_000, step(2), ""), "", "Catatan contoh dari Shopee"),
		titled(walletTx("X-NONE", 401, 3, inFlow, 3_000, step(3), ""), "", ""),
		titled(walletTx("X-TRIM", 401, 3, inFlow, 4_000, step(4), ""), "  Penyesuaian oleh Shopee  ", "  No. Resi: SPXID000000000001  "),
		titled(walletTx("X-LONG", 401, 3, inFlow, 5_000, step(5), ""), longTitle, longNote),
	}

	res := w.sync(t, shopeeShop, txs...)
	for i, outcome := range outcomes(res) {
		if outcome != settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_POSTED {
			t.Fatalf("transaction %d (%s) = %v, want POSTED", i+1, txs[i].GetTransactionId(), outcome)
		}
	}

	long := strings.TrimSpace(longTitle) + " · " + strings.TrimSpace(longNote)
	wants := []string{
		"Adjustment for Affiliate Free Sample Shipping Fee · Free Sample Order ID: 1700000000000000001",
		"Penyesuaian oleh Shopee",
		"Catatan contoh dari Shopee",
		"",
		"Penyesuaian oleh Shopee · No. Resi: SPXID000000000001",
		long,
	}

	posts := postedKeys(w)
	lines := lineRows(t, db, fileRows(t, db)[0].ID)
	if len(lines) != len(txs) {
		t.Fatalf("%d lines, want %d", len(lines), len(txs))
	}

	for i, want := range wants {
		id := txs[i].GetTransactionId()

		wantNote := want
		if utf8.RuneCountInString(want) > 500 {
			wantNote = string([]rune(want)[:500])
		}

		post, posted := posts["shopee:wallet:"+id]
		if !posted || post.Note != wantNote {
			t.Errorf("%s ledger note = %q (posted %v), want %q", id, post.Note, posted, wantNote)
		}

		if lines[i].Description != want {
			t.Errorf("%s statement line description = %q, want %q", id, lines[i].Description, want)
		}
	}

	if utf8.RuneCountInString(long) <= 500 {
		t.Fatalf("the long case is %d runes — it must pass 500 to pin the cut", utf8.RuneCountInString(long))
	}
}

// The ads top-up rule reads the stored text: a 501, 502 or 503 TITLED "Isi Ulang Saldo Iklan/Koin Penjual" with an empty
// comment books external_ads_fee; a 501 titled otherwise, with an empty comment, books marketplace_adjustment.
func TestShopeeWalletSync_TheAdsTopUpReadsItsTitle(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	at := wib("2026-09-09", "09:00:00")
	step := func(i int) time.Time { return at.Add(time.Duration(i) * time.Minute) }
	const topUp = "Isi Ulang Saldo Iklan/Koin Penjual"

	txs := []*settlement_importerv1.ShopeeWalletTransaction{
		titled(walletTx("Y-501", 501, 3, outFlow, 25_000, step(0), ""), topUp, ""),
		titled(walletTx("Y-502", 502, 3, outFlow, 5_000, step(1), ""), topUp, ""),
		titled(walletTx("Y-503", 503, 3, outFlow, 8_000, step(2), ""), topUp, ""),
		titled(walletTx("Y-501-OTHER", 501, 3, outFlow, 15_000, step(3), ""), "Pembayaran dengan Saldo Penjual", ""),
	}

	res := w.sync(t, shopeeShop, txs...)
	for i, outcome := range outcomes(res) {
		if outcome != settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_POSTED {
			t.Fatalf("transaction %d (%s) = %v, want POSTED", i+1, txs[i].GetTransactionId(), outcome)
		}
	}

	posts := postedKeys(w)
	for _, want := range []struct {
		id   string
		kind settlementv1.SettlementType
		note string
	}{
		{"Y-501", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, topUp},
		{"Y-502", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, topUp},
		{"Y-503", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, topUp},
		{"Y-501-OTHER", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, "Pembayaran dengan Saldo Penjual"},
	} {
		got, posted := posts["shopee:wallet:"+want.id]
		if !posted || got.SettlementType != want.kind || got.Note != want.note {
			t.Errorf("%s posted as %v %q (posted %v) — want %v %q", want.id, got.SettlementType, got.Note, posted, want.kind, want.note)
		}
	}

	lines := lineRows(t, db, fileRows(t, db)[0].ID)
	for i, kind := range []string{"external_ads_fee", "external_ads_fee", "external_ads_fee", "marketplace_adjustment"} {
		if lines[i].SettlementType != kind {
			t.Errorf("line %d kind = %q, want %q", i+1, lines[i].SettlementType, kind)
		}
	}
}

// An OLDER extension sends no title and Shopee's raw comment as description: it is recorded as it sends it, the raw
// JSON included — the server formats no JSON note — and its top-up words in the comment still book the ads top-up.
func TestShopeeWalletSync_AnOlderExtensionIsStoredAsSent(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	at := wib("2026-09-09", "10:00:00")
	const raw = `{"free_sample_order_id":"1700000000000000001"}`

	txs := []*settlement_importerv1.ShopeeWalletTransaction{
		titled(walletTx("Z-RAW", 464, 3, outFlow, 9_500, at, ""), "", raw),
		titled(walletTx("Z-ADS", 501, 3, outFlow, 25_000, at.Add(time.Minute), ""), "", "Isi Ulang Saldo Iklan/Koin Penjual"),
	}

	w.sync(t, shopeeShop, txs...)

	posts := postedKeys(w)
	lines := lineRows(t, db, fileRows(t, db)[0].ID)

	rawPost := posts["shopee:wallet:Z-RAW"]
	if rawPost.Note != raw || lines[0].Description != raw {
		t.Errorf("an older extension's raw comment = note %q, line %q — want both %q", rawPost.Note, lines[0].Description, raw)
	}

	adsPost := posts["shopee:wallet:Z-ADS"]
	if adsPost.SettlementType != settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE {
		t.Errorf("an older extension's top-up comment booked %v, want external_ads_fee", adsPost.SettlementType)
	}
}
