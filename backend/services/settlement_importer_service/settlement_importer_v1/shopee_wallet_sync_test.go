package settlement_importer_v1_test

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_excel_readers"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	settlement_importer_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_v1"
)

// THE EXTENSION'S SYNC (the-extension-syncs-shopee-wallet-transactions) — every outcome, the key, the record, and the
// two sources' date line both ways. All data is made up.

// A second Shopee shop of the team — its file line and its syncs must never move shop 21's.
const secondShopee uint64 = 23

const (
	inFlow  = settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_IN
	outFlow = settlement_importerv1.ShopeeWalletFlow_SHOPEE_WALLET_FLOW_OUT
)

func wib(day string, clock string) time.Time {
	at, err := time.ParseInLocation("2006-01-02 15:04:05", day+" "+clock, san_excel_readers.WIB)
	if err != nil {
		panic(err)
	}

	return at
}

func walletTx(id string, txType int32, status int32, flow settlement_importerv1.ShopeeWalletFlow, amount float64, at time.Time, orderSn string) *settlement_importerv1.ShopeeWalletTransaction {
	return &settlement_importerv1.ShopeeWalletTransaction{
		TransactionId:   id,
		TransactionType: txType,
		Status:          status,
		Flow:            flow,
		Amount:          amount,
		CreatedAt:       at.Unix(),
		OrderSn:         orderSn,
		Description:     "catatan contoh " + id,
	}
}

func asCS() context.Context {
	ctx := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: uploader})

	return san_auth.WithBearer(ctx, "uploader-token")
}

func (w *world) sync(t *testing.T, shopID uint64, txs ...*settlement_importerv1.ShopeeWalletTransaction) *settlement_importerv1.ShopeeWalletSyncResponse {
	t.Helper()

	res, err := w.svc.ShopeeWalletSync(asCS(), connect.NewRequest(&settlement_importerv1.ShopeeWalletSyncRequest{
		TeamId: team, ShopId: shopID, Transactions: txs,
	}))
	if err != nil {
		t.Fatalf("ShopeeWalletSync: %v", err)
	}

	return res.Msg
}

func (w *world) syncState(t *testing.T, shopID uint64, rows ...*settlement_importerv1.ShopeeWalletSyncStateRow) *settlement_importerv1.ShopeeWalletSyncStateResponse {
	t.Helper()

	res, err := w.svc.ShopeeWalletSyncState(asCS(), connect.NewRequest(&settlement_importerv1.ShopeeWalletSyncStateRequest{
		TeamId: team, ShopId: shopID, Rows: rows,
	}))
	if err != nil {
		t.Fatalf("ShopeeWalletSyncState: %v", err)
	}

	return res.Msg
}

func stateRow(tx *settlement_importerv1.ShopeeWalletTransaction) *settlement_importerv1.ShopeeWalletSyncStateRow {
	return &settlement_importerv1.ShopeeWalletSyncStateRow{
		TransactionId:   tx.GetTransactionId(),
		TransactionType: tx.GetTransactionType(),
		Status:          tx.GetStatus(),
		Flow:            tx.GetFlow(),
		CreatedAt:       tx.GetCreatedAt(),
	}
}

func withSecondShopee(w *world) {
	w.shops.shops[secondShopee] = settlement_importer_v1.ShopCheck{
		ID: secondShopee, Name: "Melati Kedua", Marketplace: marketplacev1.Marketplace_MARKETPLACE_SHOPEE, PrimaryUserID: primaryCS, HasAccess: true,
	}
}

func outcomes(res *settlement_importerv1.ShopeeWalletSyncResponse) []settlement_importerv1.ShopeeWalletSyncOutcome {
	out := []settlement_importerv1.ShopeeWalletSyncOutcome{}
	for _, r := range res.GetResults() {
		out = append(out, r.GetOutcome())
	}

	return out
}

func postedKeys(w *world) map[string]settlement_importer_v1.LedgerPost {
	out := map[string]settlement_importer_v1.LedgerPost{}
	for _, p := range w.ledger.posted() {
		out[p.UniqueID] = p
	}

	return out
}

// Every outcome in one call, each transaction on its own: POSTED (to its order, under its creator; to the shop when its
// order_sn finds none), SKIPPED (a failed withdrawal AND its refund), NOT_MAPPED, REFUSED_OTHER_SHOP (that row only),
// FAILED (settlement refused it; a fraction of a rupiah) — and the call kept like an upload.
func TestShopeeWalletSync_EveryOutcome(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	w.orders.byRef["2509AAA"] = []settlement_importer_v1.OrderRef{{OrderID: 501, ShopID: shopeeShop, CreatedByUserID: orderMaker}}
	w.orders.byRef["2509BBB"] = []settlement_importer_v1.OrderRef{{OrderID: 777, ShopID: otherShop, CreatedByUserID: orderMaker}}
	w.ledger.refuse["shopee:wallet:T-REFUSED"] = connect.NewError(connect.CodeFailedPrecondition, errors.New("contoh: ditolak"))

	at := wib("2026-09-06", "10:00:00")
	res := w.sync(t, shopeeShop,
		walletTx("T-INCOME", 101, 3, inFlow, 185_000, at, "2509AAA"),
		walletTx("T-NOORDER", 101, 3, inFlow, 77_000, at, "2509ZZZ"),
		walletTx("T-WD", 4000, 3, outFlow, 150_000, at, ""),
		walletTx("T-WDFAIL", 4000, 4, outFlow, 50_000, at, ""),
		walletTx("T-WDBACK", 4001, 3, inFlow, 50_000, at, ""),
		walletTx("T-UNMAPPED", 999, 3, inFlow, 20_000, at, "2509AAA"), // a made-up type no Shopee tab lists
		walletTx("T-OTHER", 101, 3, inFlow, 10_000, at, "2509BBB"),
		walletTx("T-REFUSED", 401, 3, inFlow, 5_000, at, ""),
		walletTx("T-FRACTION", 401, 3, inFlow, 1_250.5, at, ""),
		walletTx("T-TOPUP", 502, 3, outFlow, 25_000, at, ""),
	)

	const (
		posted  = settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_POSTED
		skipped = settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_SKIPPED
		held    = settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_NOT_MAPPED
		refused = settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_REFUSED_OTHER_SHOP
		failed  = settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_FAILED
	)

	want := []settlement_importerv1.ShopeeWalletSyncOutcome{posted, posted, posted, skipped, skipped, held, refused, failed, failed, posted}
	got := outcomes(res)

	for i := range want {
		if i >= len(got) || got[i] != want[i] {
			t.Fatalf("outcomes = %v, want %v", got, want)
		}
	}

	if res.GetResults()[0].GetOrderId() != 501 || res.GetResults()[1].GetOrderId() != 0 {
		t.Errorf("order ids = %d, %d — want 501 (found) and 0 (the shop)", res.GetResults()[0].GetOrderId(), res.GetResults()[1].GetOrderId())
	}

	if !strings.Contains(res.GetResults()[6].GetMessage(), "Melati Store") {
		t.Errorf("the other-shop refusal says %q — it must name the shop the order belongs to", res.GetResults()[6].GetMessage())
	}

	// THE KEY, THE SOURCE, THE TYPE, THE SIGNED AMOUNT, THE DAY, THE PERSON.
	posts := postedKeys(w)
	if len(posts) != 4 {
		t.Fatalf("the ledger got %d posts, want 4 (income, no-order income, withdrawal, top-up): %v", len(posts), posts)
	}

	income := posts["shopee:wallet:T-INCOME"]
	if income.Source != settlementv1.SourceType_SOURCE_TYPE_EXTENSION ||
		income.SettlementType != settlementv1.SettlementType_SETTLEMENT_TYPE_FUND ||
		income.Change != 185_000 || income.OrderID != 501 || income.CreatedByUserID != orderMaker ||
		income.OccurredOn != "2026-09-06" || income.ShopID != shopeeShop {
		t.Errorf("the income posted as %+v", income)
	}

	withdrawal := posts["shopee:wallet:T-WD"]
	if withdrawal.SettlementType != settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL || withdrawal.Change != -150_000 || withdrawal.OrderID != 0 {
		t.Errorf("the withdrawal posted as %+v — want withdrawal, −150.000, to the shop", withdrawal)
	}

	topUp := posts["shopee:wallet:T-TOPUP"]
	if topUp.SettlementType != settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT || topUp.Change != -25_000 {
		t.Errorf("the balance payment posted as %+v — want marketplace_adjustment, −25.000", topUp)
	}

	if posts["shopee:wallet:T-NOORDER"].OrderID != 0 {
		t.Errorf("an order_sn that finds no order must post to the shop")
	}

	// THE RECORD — an upload of kind extension, no document, its lines and tallies.
	files := fileRows(t, db)
	if len(files) != 1 {
		t.Fatalf("%d uploaded_files rows, want 1", len(files))
	}

	file := files[0]
	if file.Kind != "extension" || file.DocumentID != "" || file.ContentSha256 != "" || file.Status != "done" ||
		file.Platform != "shopee" || file.ShopID != shopeeShop || file.CreatedByUserID != uploader {
		t.Errorf("the record = %+v", file)
	}

	if file.RowsTotal != 10 || file.RowsPosted != 4 || file.RowsHeld != 4 || file.RowsSkipped != 2 || file.RowsPostedToShop != 1 {
		t.Errorf("tallies = total %d posted %d held %d skipped %d to-shop %d — want 10/4/4/2/1",
			file.RowsTotal, file.RowsPosted, file.RowsHeld, file.RowsSkipped, file.RowsPostedToShop)
	}

	if file.PeriodFrom == nil || file.PeriodFrom.Format("2006-01-02") != "2026-09-06" {
		t.Errorf("period_from = %v, want the transactions' Jakarta day", file.PeriodFrom)
	}

	lines := lineRows(t, db, file.ID)
	if len(lines) != 10 {
		t.Fatalf("%d lines, want 10", len(lines))
	}

	if lines[0].UniqueID != "shopee:wallet:T-INCOME" || lines[0].Sheet != "Saldo Saya" || lines[0].OccurredAt == nil ||
		!lines[0].OccurredAt.Equal(at) || lines[0].OrderID != 501 {
		t.Errorf("line 1 = %+v", lines[0])
	}

	if lines[6].Outcome != "held" || lines[6].Reason != "other_shop" || lines[6].Detail != "Melati Store" {
		t.Errorf("line 7 = %s/%s/%q — want held/other_shop naming the shop", lines[6].Outcome, lines[6].Reason, lines[6].Detail)
	}

	if lines[3].Reason != "failed_withdrawal" || lines[4].Reason != "failed_withdrawal" || lines[5].Reason != "unmapped_type" {
		t.Errorf("lines 4–6 reasons = %q %q %q", lines[3].Reason, lines[4].Reason, lines[5].Reason)
	}

	// The list reads it as an extension sync.
	list, err := w.client(t).UploadedFileList(context.Background(), connect.NewRequest(&settlement_importerv1.UploadedFileListRequest{
		TeamId: team,
		Page:   pageOne(),
	}))
	if err != nil {
		t.Fatalf("UploadedFileList: %v", err)
	}

	for _, item := range list.Msg.GetItems() {
		for _, f := range item.GetFile().GetMapData() {
			if f.GetKind() != settlement_importerv1.UploadedFileKind_UPLOADED_FILE_KIND_EXTENSION || f.GetDocumentId() != "" {
				t.Errorf("the list answers kind %v document %q — want EXTENSION and none", f.GetKind(), f.GetDocumentId())
			}
		}
	}

	// A RE-SYNC answers ALREADY_THERE, and posts nothing new.
	again := w.sync(t, shopeeShop,
		walletTx("T-INCOME", 101, 3, inFlow, 185_000, at, "2509AAA"),
		walletTx("T-WD", 4000, 3, outFlow, 150_000, at, ""),
	)

	for _, r := range again.GetResults() {
		if r.GetOutcome() != settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_ALREADY_THERE {
			t.Errorf("re-sync of %s = %v, want ALREADY_THERE", r.GetTransactionId(), r.GetOutcome())
		}
	}

	if len(w.ledger.posted()) != 4 {
		t.Errorf("a re-sync created ledger rows: %d", len(w.ledger.posted()))
	}
}

// THE DATE LINE, sync side: the newest moment among the shop's Shopee FILE lines that POSTED or were ALREADY THERE —
// not a held line after it, not another shop's file, not a synced line. A transaction AT it is refused; one second
// later posts.
func TestShopeeWalletSync_RefusesAtOrBeforeTheShopsFileLine(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	withSecondShopee(w)
	w.orders.byRef["2509AAA"] = []settlement_importer_v1.OrderRef{{OrderID: 501, ShopID: shopeeShop, CreatedByUserID: orderMaker}}

	w.importShopee(t, shopeeShop, shopeeStatement(t,
		shopeeRow{"2026-09-02 10:00:00", "Penghasilan dari Pesanan", "Penghasilan dari Pesanan #2509AAA", "2509AAA", "Transaksi Masuk", "185000.00", "Transaksi Selesai", "185000.00"},
		shopeeRow{"2026-09-03 09:00:00", "Penarikan Dana", "Penarikan Dana", "-", "Transaksi Keluar", "-150000.00", "Transaksi Selesai", "35000.00"},
		// HELD, later than every posted line — it must not move the line.
		shopeeRow{"2026-09-05 10:00:00", "Biaya Program Baru", "Biaya Program Baru", "-", "Transaksi Keluar", "-15000.00", "Transaksi Selesai", "20000.00"},
	))
	w.svc.Wait()

	// Another Shopee shop's file, later still — it must not move shop 21's line either.
	w.importShopee(t, secondShopee, shopeeStatement(t,
		shopeeRow{"2026-09-06 12:00:00", "Penghasilan dari Pesanan", "Penghasilan dari Pesanan #2509CCC", "2509CCC", "Transaksi Masuk", "50000.00", "Transaksi Selesai", "50000.00"},
	))
	w.svc.Wait()

	line := wib("2026-09-03", "09:00:00")

	res := w.sync(t, shopeeShop,
		walletTx("T-AT", 101, 3, inFlow, 10_000, line, ""),
		walletTx("T-BEFORE", 101, 3, inFlow, 10_000, line.Add(-time.Hour), ""),
		walletTx("T-AFTER", 101, 3, inFlow, 10_000, line.Add(time.Second), ""),
	)

	before := settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_BEFORE_FILE_LINE
	posted := settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_POSTED

	if got := outcomes(res); got[0] != before || got[1] != before || got[2] != posted {
		t.Fatalf("outcomes = %v, want BEFORE_FILE_LINE, BEFORE_FILE_LINE, POSTED", got)
	}

	if res.GetFileLineAt() != line.Unix() {
		t.Errorf("file_line_at = %d, want %d (the newest POSTED file line, 2026-09-03 09:00:00 WIB)", res.GetFileLineAt(), line.Unix())
	}

	if _, ok := postedKeys(w)["shopee:wallet:T-AT"]; ok {
		t.Errorf("a transaction at the file line was posted")
	}

	// A synced line never moves the FILE line: another transaction in the same second as T-AFTER still posts.
	again := w.sync(t, shopeeShop, walletTx("T-AFTER-2", 101, 3, inFlow, 10_000, line.Add(time.Second), ""))
	if again.GetResults()[0].GetOutcome() != posted || again.GetFileLineAt() != line.Unix() {
		t.Errorf("after a sync, the file line read %d and T-AFTER-2 %v — a synced line moved the file line",
			again.GetFileLineAt(), again.GetResults()[0].GetOutcome())
	}

	// The other shop has its own line.
	other := w.sync(t, secondShopee, walletTx("T-SECOND", 101, 3, inFlow, 10_000, line.Add(time.Hour), ""))
	if other.GetResults()[0].GetOutcome() != before {
		t.Errorf("shop 23's transaction before its own file line = %v, want BEFORE_FILE_LINE", other.GetResults()[0].GetOutcome())
	}
}

// THE DATE LINE, file side: once the shop has synced, a Shopee file SKIPS every row at or after the shop's EARLIEST
// synced transaction (posted or already there — a held sync does not count) with reason synced_by_extension and ONE
// WARN line with the count; older rows import as today. Another shop's sync moves nothing here.
func TestShopeeSettlementImport_SkipsRowsFromTheFirstSyncedTransactionOn(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	withSecondShopee(w)
	w.orders.byRef["2509AAA"] = []settlement_importer_v1.OrderRef{{OrderID: 501, ShopID: shopeeShop, CreatedByUserID: orderMaker}}

	first := wib("2026-09-04", "09:00:00")
	w.sync(t, shopeeShop,
		walletTx("S-FIRST", 101, 3, inFlow, 40_000, first, ""),
		// HELD (a made-up type, no mapping), earlier — a sync that posted nothing draws no line.
		walletTx("S-HELD", 999, 3, inFlow, 5_000, wib("2026-09-01", "08:00:00"), ""),
	)
	// Shop 23 synced earlier still — it must not reach shop 21's file.
	w.sync(t, secondShopee, walletTx("S-OTHER", 101, 3, inFlow, 1_000, wib("2026-09-01", "07:00:00"), ""))

	messages := w.importShopee(t, shopeeShop, shopeeStatement(t,
		shopeeRow{"2026-09-02 10:00:00", "Penghasilan dari Pesanan", "Penghasilan dari Pesanan #2509AAA", "2509AAA", "Transaksi Masuk", "185000.00", "Transaksi Selesai", "185000.00"},
		shopeeRow{"2026-09-04 08:59:59", "Penarikan Dana", "Penarikan Dana", "-", "Transaksi Keluar", "-150000.00", "Transaksi Selesai", "35000.00"},
		shopeeRow{"2026-09-04 09:00:00", "Penghasilan dari Pesanan", "Penghasilan dari Pesanan #2509QQQ", "2509QQQ", "Transaksi Masuk", "40000.00", "Transaksi Selesai", "75000.00"},
		shopeeRow{"2026-09-05 10:00:00", "Penghasilan dari Pesanan", "Penghasilan dari Pesanan #2509RRR", "2509RRR", "Transaksi Masuk", "30000.00", "Transaksi Selesai", "105000.00"},
		shopeeRow{"2026-09-06 09:00:00", "Penarikan Dana", "Penarikan Dana", "-", "Transaksi Keluar", "-50000.00", "Gagal", "55000.00"},
	))
	w.svc.Wait()

	files := fileRows(t, db)
	file := files[len(files)-1]
	lines := lineRows(t, db, file.ID)

	if len(lines) != 5 {
		t.Fatalf("%d lines, want 5", len(lines))
	}

	for i, want := range []struct{ outcome, reason string }{
		{"posted", ""},
		{"posted", ""},
		{"skipped", "synced_by_extension"},
		{"skipped", "synced_by_extension"},
		{"skipped", "synced_by_extension"},
	} {
		if lines[i].Outcome != want.outcome || lines[i].Reason != want.reason {
			t.Errorf("row %d = %s/%s, want %s/%s", i+1, lines[i].Outcome, lines[i].Reason, want.outcome, want.reason)
		}
	}

	warns := 0

	for _, m := range messages {
		if m.level == settlement_importerv1.LogLevel_LOG_LEVEL_WARN && strings.Contains(m.text, "synced from the extension") {
			warns++

			if !strings.Contains(m.text, "3 rows from 2026-09-04 09:00:00 on") {
				t.Errorf("the WARN line says %q — want the count and the shop's first synced moment", m.text)
			}
		}
	}

	if warns != 1 {
		t.Errorf("%d WARN lines about synced rows, want exactly 1", warns)
	}

	if file.RowsSkipped != 3 || file.RowsPosted != 2 {
		t.Errorf("tallies posted %d skipped %d, want 2 and 3", file.RowsPosted, file.RowsSkipped)
	}

	// Nothing of the skipped rows reached the ledger.
	for _, p := range w.ledger.posted() {
		if strings.HasPrefix(p.UniqueID, "shopee:rincian_transaksi:") && p.Change == 40_000 {
			t.Errorf("a row at the shop's first synced transaction was posted from the file: %+v", p)
		}
	}
}

// A shop with no sync imports as today — no row skipped, no WARN about syncs.
func TestShopeeSettlementImport_NoSyncSkipsNothing(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	messages := w.importShopee(t, shopeeShop, sevenShopeeRows(t))
	w.svc.Wait()

	for _, m := range messages {
		if strings.Contains(m.text, "synced from the extension") {
			t.Fatalf("a shop that never synced got %q", m.text)
		}
	}

	for _, line := range lineRows(t, db, fileRows(t, db)[0].ID) {
		if line.Reason == "synced_by_extension" {
			t.Fatalf("line %d skipped as synced", line.LineNo)
		}

		if line.OccurredAt == nil {
			t.Fatalf("line %d has no occurred_at — the file side's moment must be kept", line.LineNo)
		}
	}
}

// THE STATE READ — SYNCED (this shop's sync only), BEFORE_FILE_LINE, NOT_MAPPED, SKIPPED, SYNCABLE, and the file line.
func TestShopeeWalletSyncState_AnswersEachRow(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	withSecondShopee(w)

	w.importShopee(t, shopeeShop, shopeeStatement(t,
		shopeeRow{"2026-09-03 09:00:00", "Penarikan Dana", "Penarikan Dana", "-", "Transaksi Keluar", "-150000.00", "Transaksi Selesai", "35000.00"},
	))
	w.svc.Wait()

	line := wib("2026-09-03", "09:00:00")
	synced := walletTx("R-SYNCED", 101, 3, inFlow, 10_000, line.Add(time.Hour), "")
	elsewhere := walletTx("R-ELSEWHERE", 101, 3, inFlow, 10_000, line.Add(time.Hour), "")
	w.sync(t, shopeeShop, synced)
	w.sync(t, secondShopee, elsewhere)

	rows := []*settlement_importerv1.ShopeeWalletTransaction{
		synced,
		walletTx("R-BEFORE", 101, 3, inFlow, 1, line, ""),
		walletTx("R-UNMAPPED", 999, 3, outFlow, 1, line.Add(time.Hour), ""),
		walletTx("R-WDFAIL", 201, 4, outFlow, 1, line.Add(time.Hour), ""),
		walletTx("R-WDBACK", 203, 3, inFlow, 1, line.Add(time.Hour), ""),
		walletTx("R-OPEN", 4000, 3, outFlow, 1, line.Add(time.Hour), ""),
		elsewhere,
	}

	stateRows := make([]*settlement_importerv1.ShopeeWalletSyncStateRow, 0, len(rows))
	for _, r := range rows {
		stateRows = append(stateRows, stateRow(r))
	}

	res := w.syncState(t, shopeeShop, stateRows...)

	want := []settlement_importerv1.ShopeeWalletSyncState{
		settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_SYNCED,
		settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_BEFORE_FILE_LINE,
		settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_NOT_MAPPED,
		settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_SKIPPED,
		settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_SKIPPED,
		settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_SYNCABLE,
		// Synced in ANOTHER shop — not synced here.
		settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_SYNCABLE,
	}

	for i, item := range res.GetItems() {
		if item.GetTransactionId() != rows[i].GetTransactionId() || item.GetState() != want[i] {
			t.Errorf("row %d (%s) = %v, want %v", i+1, item.GetTransactionId(), item.GetState(), want[i])
		}
	}

	if res.GetFileLineAt() != line.Unix() {
		t.Errorf("file_line_at = %d, want %d", res.GetFileLineAt(), line.Unix())
	}

	// No file line at all → 0, and nothing reads before it.
	fresh := w.syncState(t, secondShopee, stateRow(walletTx("R-ANY", 101, 3, inFlow, 1, line.AddDate(-1, 0, 0), "")))
	if fresh.GetFileLineAt() != 0 ||
		fresh.GetItems()[0].GetState() != settlement_importerv1.ShopeeWalletSyncState_SHOPEE_WALLET_SYNC_STATE_SYNCABLE {
		t.Errorf("a shop with no file line answered %d / %v", fresh.GetFileLineAt(), fresh.GetItems()[0].GetState())
	}
}

// THE SHOP CHECK — the import's own, refused as a whole with nothing recorded and nothing posted.
func TestShopeeWalletSync_TheShopCheckRefusesTheWholeCall(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	w.shops.shops[24] = settlement_importer_v1.ShopCheck{ID: 24, Name: "Melati Terkunci", Marketplace: marketplacev1.Marketplace_MARKETPLACE_SHOPEE, PrimaryUserID: primaryCS}
	w.shops.shops[26] = settlement_importer_v1.ShopCheck{ID: 26, Name: "Melati Tanpa CS", Marketplace: marketplacev1.Marketplace_MARKETPLACE_SHOPEE, HasAccess: true}

	tx := walletTx("X-1", 101, 3, inFlow, 10_000, wib("2026-09-06", "10:00:00"), "")

	for _, c := range []struct {
		shop    uint64
		code    connect.Code
		refusal string // its SettlementImporterServiceError case; "" = a fault, no case
	}{
		{strangerOne, connect.CodeNotFound, "shop_not_in_team"},
		{24, connect.CodePermissionDenied, ""},
		{tiktokShop, connect.CodeFailedPrecondition, "shop_wrong_marketplace"},
		{26, connect.CodeFailedPrecondition, "shop_no_primary_cs"},
	} {
		_, err := w.svc.ShopeeWalletSync(asCS(), connect.NewRequest(&settlement_importerv1.ShopeeWalletSyncRequest{
			TeamId: team, ShopId: c.shop, Transactions: []*settlement_importerv1.ShopeeWalletTransaction{tx},
		}))
		if connect.CodeOf(err) != c.code {
			t.Errorf("shop %d: %v, want %v", c.shop, err, c.code)
		}

		if c.refusal != "" {
			wantRefusal(t, err, c.refusal)
		}

		_, err = w.svc.ShopeeWalletSyncState(asCS(), connect.NewRequest(&settlement_importerv1.ShopeeWalletSyncStateRequest{
			TeamId: team, ShopId: c.shop, Rows: []*settlement_importerv1.ShopeeWalletSyncStateRow{stateRow(tx)},
		}))
		if connect.CodeOf(err) != c.code {
			t.Errorf("state, shop %d: %v, want %v", c.shop, err, c.code)
		}

		if c.refusal != "" {
			wantRefusal(t, err, c.refusal)
		}
	}

	if n := len(fileRows(t, db)); n != 0 {
		t.Errorf("%d uploaded_files rows after refusals, want 0", n)
	}

	if n := len(w.ledger.posted()); n != 0 {
		t.Errorf("%d posts after refusals, want 0", n)
	}
}

// 200 rows — the cap — in one call: every one posted and written down, the orders asked ONCE.
func TestShopeeWalletSync_TwoHundredRowsInOneCall(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	txs := make([]*settlement_importerv1.ShopeeWalletTransaction, 0, 200)
	start := wib("2026-09-01", "00:00:00")

	for i := range 200 {
		id := fmt.Sprintf("B-%03d", i)
		txs = append(txs, walletTx(id, 101, 3, inFlow, float64(1_000+i), start.Add(time.Duration(i)*time.Minute), "2509"+id))
	}

	res := w.sync(t, shopeeShop, txs...)

	for _, r := range res.GetResults() {
		if r.GetOutcome() != settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_POSTED {
			t.Fatalf("%s = %v", r.GetTransactionId(), r.GetOutcome())
		}
	}

	if len(res.GetResults()) != 200 || len(w.ledger.posted()) != 200 {
		t.Errorf("%d results, %d posts — want 200 each", len(res.GetResults()), len(w.ledger.posted()))
	}

	if len(w.orders.asked) != 1 || len(w.orders.asked[0]) != 200 {
		t.Errorf("the orders were asked %d times, want once with 200 refs", len(w.orders.asked))
	}

	file := fileRows(t, db)[0]
	if file.RowsPosted != 200 || len(lineRows(t, db, file.ID)) != 200 {
		t.Errorf("the record holds %d posted, %d lines", file.RowsPosted, len(lineRows(t, db, file.ID)))
	}
}

func pageOne() *commonv1.CommonPagination {
	return &commonv1.CommonPagination{Page: 1, Limit: 20}
}
