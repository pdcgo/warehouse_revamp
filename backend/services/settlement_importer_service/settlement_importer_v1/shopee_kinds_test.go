package settlement_importer_v1_test

import (
	"bytes"
	"testing"
	"time"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_excel_readers"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	settlement_importer_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_v1"
)

// A-SHOPEE-ROW-BOOKS-THE-KIND-ITS-TYPE-NAMES, the sync: each transaction posts the kind its own transaction_type names —
// an affiliate charge affiliate_fee, an ads charge external_ads_fee, a lost parcel logistic_reimbursement, a Shopee
// compensation platform_reimbursement, a campaign package marketplace_program, a shipping-fee pass-through
// shipment_adjustment — and 501 502 503 the ads top-up only when the note says so; every other type its group's kind. The
// record's line still names the file's Tipe Transaksi and the number. All data is made up.
func TestShopeeWalletSync_EachTypeBooksTheKindItNames(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	at := wib("2026-09-08", "09:00:00")
	step := func(i int) time.Time { return at.Add(time.Duration(i) * time.Minute) }

	topUp := walletTx("K-501-ADS", 501, 3, outFlow, 25_000, step(8), "")
	topUp.Description = "Isi Ulang Saldo Iklan/Koin Penjual"
	topUp503 := walletTx("K-503-ADS", 503, 3, outFlow, 8_000, step(12), "")
	topUp503.Description = "Isi Ulang Saldo Iklan/Koin Penjual"

	txs := []*settlement_importerv1.ShopeeWalletTransaction{
		walletTx("K-412", 412, 3, inFlow, 3_000, step(0), ""),
		walletTx("K-460", 460, 3, outFlow, 7_000, step(1), ""),
		walletTx("K-461", 461, 3, inFlow, 45_000, step(2), ""),
		walletTx("K-408", 408, 3, outFlow, 4_000, step(3), ""),
		walletTx("K-468", 468, 3, inFlow, 6_000, step(4), ""),
		walletTx("K-415", 415, 3, inFlow, 12_000, step(5), ""),
		walletTx("K-416", 416, 3, outFlow, 20_000, step(6), ""),
		walletTx("K-450", 450, 3, outFlow, 40_000, step(7), ""),
		topUp,
		walletTx("K-501-OTHER", 501, 3, outFlow, 15_000, step(9), ""),
		walletTx("K-502", 502, 3, outFlow, 5_000, step(10), ""),
		walletTx("K-401", 401, 3, inFlow, 1_000, step(11), ""),
		topUp503,
	}

	res := w.sync(t, shopeeShop, txs...)

	for i, outcome := range outcomes(res) {
		if outcome != settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_POSTED {
			t.Fatalf("transaction %d (%s) = %v, want POSTED", i+1, txs[i].GetTransactionId(), outcome)
		}
	}

	posts := postedKeys(w)
	for _, want := range []struct {
		id     string
		kind   settlementv1.SettlementType
		change float64
	}{
		{"K-412", settlementv1.SettlementType_SETTLEMENT_TYPE_AFFILIATE_FEE, 3_000},
		{"K-460", settlementv1.SettlementType_SETTLEMENT_TYPE_AFFILIATE_FEE, -7_000},
		{"K-461", settlementv1.SettlementType_SETTLEMENT_TYPE_LOGISTIC_REIMBURSEMENT, 45_000},
		{"K-408", settlementv1.SettlementType_SETTLEMENT_TYPE_SHIPMENT_ADJUSTMENT, -4_000},
		{"K-468", settlementv1.SettlementType_SETTLEMENT_TYPE_SHIPMENT_ADJUSTMENT, 6_000},
		{"K-415", settlementv1.SettlementType_SETTLEMENT_TYPE_PLATFORM_REIMBURSEMENT, 12_000},
		{"K-416", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_PROGRAM, -20_000},
		{"K-450", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, -40_000},
		{"K-501-ADS", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, -25_000},
		{"K-501-OTHER", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, -15_000},
		{"K-502", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, -5_000},
		{"K-401", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, 1_000},
		{"K-503-ADS", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, -8_000},
	} {
		got, posted := posts["shopee:wallet:"+want.id]
		if !posted || got.SettlementType != want.kind || got.Change != want.change ||
			got.Source != settlementv1.SourceType_SOURCE_TYPE_EXTENSION {
			t.Errorf("%s posted as %+v (posted %v) — want %v, %.0f", want.id, got, posted, want.kind, want.change)
		}
	}

	// THE RECORD — each line keeps its file type and number, and carries the kind it posted.
	lines := lineRows(t, db, fileRows(t, db)[0].ID)
	if len(lines) != len(txs) {
		t.Fatalf("%d lines, want %d", len(lines), len(txs))
	}

	for i, want := range []struct{ platformType, kind string }{
		{"Penyesuaian (412)", "affiliate_fee"},
		{"Penyesuaian (460)", "affiliate_fee"},
		{"Penyesuaian (461)", "logistic_reimbursement"},
		{"Penyesuaian (408)", "shipment_adjustment"},
		{"Penyesuaian (468)", "shipment_adjustment"},
		{"Penyesuaian (415)", "platform_reimbursement"},
		{"Penyesuaian (416)", "marketplace_program"},
		{"Pembayaran dengan Saldo Penjual (450)", "external_ads_fee"},
		{"Pembayaran dengan Saldo Penjual (501)", "external_ads_fee"},
		{"Pembayaran dengan Saldo Penjual (501)", "marketplace_adjustment"},
		{"Pembayaran dengan Saldo Penjual (502)", "marketplace_adjustment"},
		{"Penyesuaian (401)", "marketplace_adjustment"},
	} {
		if lines[i].PlatformType != want.platformType || lines[i].SettlementType != want.kind || lines[i].Outcome != "posted" {
			t.Errorf("line %d = %q %q %s, want %q %q posted", i+1, lines[i].PlatformType, lines[i].SettlementType,
				lines[i].Outcome, want.platformType, want.kind)
		}
	}
}

// A-SHOPEE-ROW-BOOKS-THE-KIND-ITS-TYPE-NAMES, the file: inside Penyesuaian and Pembayaran dengan Saldo Penjual a known
// Deskripsi books its own kind — the AMS commission deduction affiliate_fee, the lost-parcel compensation
// logistic_reimbursement, the ads top-up external_ads_fee — and an unknown one its group's marketplace_adjustment, posted
// as ever. The descriptions are the sample workbooks' own words; the rest of the data is made up.
func TestShopeeSettlementImport_ADescriptionBooksTheKindItNames(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	content := shopeeStatement(t,
		shopeeRow{"2026-09-02 10:00:00", "Penyesuaian", "Pemotongan biaya komisi AMS untuk Pesanan 2509AMS001", "-", "Transaksi Keluar", "-1500.00", "Transaksi Selesai", "98500.00"},
		shopeeRow{"2026-09-03 10:00:00", "Penyesuaian", "Kompensasi kehilangan untuk paket #SPXID00000000001A pada pesanan #2509LOST01. Untuk Penjual yang mengaktifkan Asuransi Pengiriman Shopee, pengajuan klaim sedang diproses. Mohon ditunggu", "-", "Transaksi Masuk", "45000.00", "Transaksi Selesai", "143500.00"},
		shopeeRow{"2026-09-04 10:00:00", "Penyesuaian", "Penyesuaian Saldo Penjual untuk biaya premi Pesanan yang Gagal Terkirim: 2509PREM01", "-", "Transaksi Masuk", "2000.00", "Transaksi Selesai", "145500.00"},
		shopeeRow{"2026-09-05 10:00:00", "Pembayaran dengan Saldo Penjual", "Isi Ulang Saldo Iklan/Koin Penjual", "-", "Transaksi Keluar", "-25000.00", "Transaksi Selesai", "120500.00"},
		shopeeRow{"2026-09-06 10:00:00", "Pembayaran dengan Saldo Penjual", "Pembayaran dengan Saldo Penjual", "-", "Transaksi Keluar", "-10000.00", "Transaksi Selesai", "110500.00"},
	)

	w.importShopee(t, shopeeShop, content)

	posted := w.ledger.posted()
	want := []struct {
		kind   settlementv1.SettlementType
		change float64
	}{
		{settlementv1.SettlementType_SETTLEMENT_TYPE_AFFILIATE_FEE, -1_500},
		{settlementv1.SettlementType_SETTLEMENT_TYPE_LOGISTIC_REIMBURSEMENT, 45_000},
		{settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, 2_000},
		{settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, -25_000},
		{settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, -10_000},
	}

	if len(posted) != len(want) {
		t.Fatalf("the ledger got %d posts, want %d: %+v", len(posted), len(want), posted)
	}

	for i := range want {
		if posted[i].SettlementType != want[i].kind || posted[i].Change != want[i].change {
			t.Errorf("row %d posted as %v %.0f, want %v %.0f", i+1, posted[i].SettlementType, posted[i].Change,
				want[i].kind, want[i].change)
		}
	}

	// THE RECORD — the line keeps the file's Tipe Transaksi and carries the kind it posted.
	lines := lineRows(t, db, fileRows(t, db)[0].ID)
	for i, kind := range []string{"affiliate_fee", "logistic_reimbursement", "marketplace_adjustment", "external_ads_fee", "marketplace_adjustment"} {
		if i >= len(lines) || lines[i].SettlementType != kind || lines[i].Outcome != "posted" {
			t.Fatalf("lines = %+v — line %d want %q posted", lines, i+1, kind)
		}
	}
}

// ROWS ALREADY POSTED ARE NOT RE-BOOKED (a-shopee-row-books-the-kind-its-type-names): a row's key is its own (the file's
// hash of the row, the sync's transaction id) and never its kind, so a row settlement already holds under the old
// marketplace_adjustment answers *already there* — nothing posts again, nothing is moved. All data is made up.
func TestShopeeKinds_APostedRowIsNotReBooked(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	content := shopeeStatement(t,
		shopeeRow{"2026-09-02 10:00:00", "Penyesuaian", "Pemotongan biaya komisi AMS untuk Pesanan 2509AMS001", "-", "Transaksi Keluar", "-1500.00", "Transaksi Selesai", "98500.00"},
	)

	doc, err := san_excel_readers.NewShopeeSettlementDocument(bytes.NewReader(content))
	if err != nil {
		t.Fatal(err)
	}
	items, err := doc.GetItems()
	if err != nil {
		t.Fatal(err)
	}
	id, err := items[0].GenerateUniqueID()
	if err != nil {
		t.Fatal(err)
	}

	old := settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT
	fileKey := "shopee:rincian_transaksi:" + id
	syncKey := "shopee:wallet:OLD-464"

	// What settlement already holds — both posted under the group's kind, before this slice.
	for i, key := range []string{fileKey, syncKey} {
		w.ledger.byKey[key] = uint64(900 + i)
		w.ledger.posts = append(w.ledger.posts, settlement_importer_v1.LedgerPost{UniqueID: key, SettlementType: old})
	}

	w.importShopee(t, shopeeShop, content)
	res := w.sync(t, shopeeShop, walletTx("OLD-464", 464, 3, outFlow, 9_500, wib("2026-09-08", "14:30:00"), ""))

	got := outcomes(res)
	if len(got) != 1 || got[0] != settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_ALREADY_THERE {
		t.Fatalf("the synced 464 = %v, want ALREADY_THERE", got)
	}

	posted := w.ledger.posted()
	if len(posted) != 2 || posted[0].SettlementType != old || posted[1].SettlementType != old {
		t.Fatalf("the ledger holds %+v — want only the two old marketplace_adjustment posts", posted)
	}

	for _, file := range fileRows(t, db) {
		for _, line := range lineRows(t, db, file.ID) {
			if line.Outcome != "existing" {
				t.Errorf("line %q = %s, want existing (already there)", line.UniqueID, line.Outcome)
			}
		}
	}
}
