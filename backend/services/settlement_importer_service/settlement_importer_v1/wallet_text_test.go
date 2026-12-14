package settlement_importer_v1

import (
	"testing"
	"time"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
)

// A-SYNCED-ROW-READS-AS-THE-PANEL-SHOWS-IT: the stored text of a synced transaction is the row's title and its readable
// note, `title · note`, each trimmed — either alone when the other is empty, "" when both are. All data is made up.
func TestWalletStoredText_TitleAndNoteJoined(t *testing.T) {
	for _, c := range []struct {
		title, note, want string
	}{
		{"Adjustment for Affiliate Free Sample Shipping Fee", "Free Sample Order ID: 1700000000000000001",
			"Adjustment for Affiliate Free Sample Shipping Fee · Free Sample Order ID: 1700000000000000001"},
		{"Isi Ulang Saldo Iklan/Koin Penjual", "", "Isi Ulang Saldo Iklan/Koin Penjual"},
		{"", "Catatan contoh dari Shopee", "Catatan contoh dari Shopee"},
		{"", "", ""},
		{"  Penarikan Dana  ", "  No. Pembayaran: 900001  ", "Penarikan Dana · No. Pembayaran: 900001"},
		{"   ", " Catatan contoh ", "Catatan contoh"},
		{" Penarikan Dana ", "   ", "Penarikan Dana"},
	} {
		got := walletStoredText(c.title, c.note)
		if got != c.want {
			t.Errorf("walletStoredText(%q, %q) = %q, want %q", c.title, c.note, got, c.want)
		}
	}
}

// The sync reads the request's title beside its description — and an OLDER extension (no title, Shopee's raw comment
// as description) is recorded as it sends it, raw JSON included; no JSON note is formatted on the server.
func TestWalletTransactionsOf_ReadsTheTitle(t *testing.T) {
	const raw = `{"free_sample_order_id":"1700000000000000001"}`

	txs := walletTransactionsOf([]*settlement_importerv1.ShopeeWalletTransaction{
		{TransactionId: "N-1", Title: "Adjustment for Affiliate Free Sample Shipping Fee", Description: "Free Sample Order ID: 1700000000000000001"},
		{TransactionId: "N-2", Title: "Adjustment for Affiliate Free Sample Shipping Fee"},
		{TransactionId: "N-3", Description: raw},
		{TransactionId: "N-4"},
	})

	for i, want := range []string{
		"Adjustment for Affiliate Free Sample Shipping Fee · Free Sample Order ID: 1700000000000000001",
		"Adjustment for Affiliate Free Sample Shipping Fee",
		raw,
		"",
	} {
		if txs[i].note != want {
			t.Errorf("transaction %s note = %q, want %q", txs[i].id, txs[i].note, want)
		}

		rec := walletRecord(txs[i], time.Time{})
		if rec.description != want {
			t.Errorf("transaction %s record description = %q, want %q", txs[i].id, rec.description, want)
		}
	}
}

// The ads top-up rule (501 502 503) reads the stored text, so it fires on a TITLE "Isi Ulang Saldo Iklan/Koin Penjual"
// whose comment is empty — and a 501 titled otherwise, with an empty comment, stays marketplace_adjustment.
func TestClassifyWallet_AdsTopUpByItsTitle(t *testing.T) {
	const (
		ads        = settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE
		adjustment = settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT
	)

	for _, c := range []struct {
		txType int32
		title  string
		books  settlementv1.SettlementType
	}{
		{501, "Isi Ulang Saldo Iklan/Koin Penjual", ads},
		{502, "Isi Ulang Saldo Iklan/Koin Penjual", ads},
		{503, "Isi Ulang Saldo Iklan/Koin Penjual", ads},
		{501, "Pembayaran dengan Saldo Penjual", adjustment},
		{402, "Isi Ulang Saldo Iklan/Koin Penjual", adjustment},
	} {
		txs := walletTransactionsOf([]*settlement_importerv1.ShopeeWalletTransaction{{
			TransactionId: "A-1", TransactionType: c.txType, Status: walletStatusCompleted,
			Flow: settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_OUT, Amount: 25_000,
			CreatedAt: time.Date(2026, 9, 8, 7, 30, 0, 0, time.UTC).Unix(), Title: c.title,
		}})
		rec := walletRecord(txs[0], time.Time{})
		classifyWallet(&rec, txs[0])

		if rec.outcome != "" || rec.settlementType != c.books {
			t.Errorf("type %d title %q = outcome %q, %v — want posted as %v", c.txType, c.title, rec.outcome, rec.settlementType, c.books)
		}
	}
}
