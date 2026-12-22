package settlement_importer_v1_test

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	settlement_importer_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_v1"
)

// THE EXTENSION'S TIKTOK SYNC (the-extension-syncs-tiktok-statement-transactions) — every outcome, the key, the
// commission split, the record, and the two sources' date line BY JAKARTA DAY both ways. All data is made up.

// A second TikTok shop of the team — its file line and its syncs must never move shop 25's.
const secondTiktok uint64 = 27

const (
	ttPosted   = settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_POSTED
	ttExisting = settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_ALREADY_THERE
	ttBefore   = settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_BEFORE_FILE_LINE
	ttUnmapped = settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_NOT_MAPPED
	ttOther    = settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_REFUSED_OTHER_SHOP
	ttFailed   = settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_FAILED
)

func withSecondTiktok(w *world) {
	w.shops.shops[secondTiktok] = settlement_importer_v1.ShopCheck{
		ID: secondTiktok, Name: "Melati TikTok Kedua", Marketplace: marketplacev1.Marketplace_MARKETPLACE_TIKTOK, PrimaryUserID: primaryCS, HasAccess: true,
	}
}

func commissionOf(v float64) *float64 {
	return &v
}

// ttRow is one settled TikTok row as the extension sends it — an order's reference is its number, an adjustment's its
// own id. commission nil = not sent.
func ttRow(id string, trade, fee int32, amount float64, at time.Time, orderID string, commission *float64) *settlement_importerv1.TiktokStatementTransaction {
	reference := id
	if trade == 1 {
		reference = orderID
	}

	return &settlement_importerv1.TiktokStatementTransaction{
		StatementDetailId:   id,
		TradeType:           trade,
		OtherFeeType:        fee,
		SettlementStatus:    2,
		Amount:              amount,
		SettledAt:           at.Unix(),
		OrderId:             orderID,
		ReferenceId:         reference,
		AffiliateCommission: commission,
	}
}

func ttStateRow(tx *settlement_importerv1.TiktokStatementTransaction) *settlement_importerv1.TiktokStatementSyncStateRow {
	return &settlement_importerv1.TiktokStatementSyncStateRow{
		StatementDetailId: tx.GetStatementDetailId(),
		TradeType:         tx.GetTradeType(),
		OtherFeeType:      tx.GetOtherFeeType(),
		SettlementStatus:  tx.GetSettlementStatus(),
		SettledAt:         tx.GetSettledAt(),
	}
}

func (w *world) tiktokSyncCall(shopID uint64, txs ...*settlement_importerv1.TiktokStatementTransaction) (*settlement_importerv1.TiktokStatementSyncResponse, error) {
	res, err := w.svc.TiktokStatementSync(asCS(), connect.NewRequest(&settlement_importerv1.TiktokStatementSyncRequest{
		TeamId: team, ShopId: shopID, Transactions: txs,
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg, nil
}

func (w *world) tiktokSync(t *testing.T, shopID uint64, txs ...*settlement_importerv1.TiktokStatementTransaction) *settlement_importerv1.TiktokStatementSyncResponse {
	t.Helper()

	res, err := w.tiktokSyncCall(shopID, txs...)
	if err != nil {
		t.Fatalf("TiktokStatementSync: %v", err)
	}

	return res
}

func (w *world) tiktokState(t *testing.T, shopID uint64, rows ...*settlement_importerv1.TiktokStatementSyncStateRow) *settlement_importerv1.TiktokStatementSyncStateResponse {
	t.Helper()

	res, err := w.svc.TiktokStatementSyncState(asCS(), connect.NewRequest(&settlement_importerv1.TiktokStatementSyncStateRequest{
		TeamId: team, ShopId: shopID, Rows: rows,
	}))
	if err != nil {
		t.Fatalf("TiktokStatementSyncState: %v", err)
	}

	return res.Msg
}

func ttOutcomes(res *settlement_importerv1.TiktokStatementSyncResponse) []settlement_importerv1.TiktokStatementSyncOutcome {
	out := []settlement_importerv1.TiktokStatementSyncOutcome{}
	for _, r := range res.GetResults() {
		out = append(out, r.GetOutcome())
	}

	return out
}

func wantOutcomes(t *testing.T, res *settlement_importerv1.TiktokStatementSyncResponse, want ...settlement_importerv1.TiktokStatementSyncOutcome) {
	t.Helper()

	got := ttOutcomes(res)
	if len(got) != len(want) {
		t.Fatalf("outcomes = %v, want %v", got, want)
	}

	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("outcomes = %v, want %v", got, want)
		}
	}
}

// An order (with its commission), a logistics reimbursement and a GMV payment for ads — each POSTED under
// tiktok:statement:<id> with the kind its file row books, to its order under the order's creator or to the shop, its
// Jakarta day, source EXTENSION and the panel's label as its note (none sent: the file import's own words). The call is
// kept like an upload of platform TikTok, the import list shows it, and a RE-SYNC answers ALREADY_THERE posting nothing.
func TestTiktokStatementSync_PostsThenAnswersAlreadyThere(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	w.orders.byRef["580000000000000001"] = []settlement_importer_v1.OrderRef{{OrderID: 801, ShopID: tiktokShop, CreatedByUserID: orderMaker}}

	at := wib("2026-09-06", "10:00:00")
	order := ttRow("7600000000000000001", 1, 0, 97_000, at, "580000000000000001", commissionOf(-3_000))
	order.Title = "  Pesanan  "
	logistics := ttRow("7600000000000000002", 2, 11, 8_000, at.Add(time.Hour), "580000000000000001", nil)
	logistics.Title = "Penyesuaian · Penggantian Biaya Logistik"
	gmv := ttRow("7600000000000000003", 9, 0, -25_000, at.Add(2*time.Hour), "", nil)

	res := w.tiktokSync(t, tiktokShop, order, logistics, gmv)
	wantOutcomes(t, res, ttPosted, ttPosted, ttPosted)

	if res.GetResults()[0].GetOrderId() != 801 || res.GetResults()[1].GetOrderId() != 801 || res.GetResults()[2].GetOrderId() != 0 {
		t.Errorf("order ids = %d %d %d — want 801, 801 and 0 (the shop)",
			res.GetResults()[0].GetOrderId(), res.GetResults()[1].GetOrderId(), res.GetResults()[2].GetOrderId())
	}

	if res.GetFileLineDay() != "" || res.GetUploadedFileId() == 0 {
		t.Errorf("file_line_day %q, uploaded_file_id %d — want none and the call's record", res.GetFileLineDay(), res.GetUploadedFileId())
	}

	posts := postedKeys(w)
	if len(posts) != 4 {
		t.Fatalf("the ledger got %d posts, want 4 (fund, its commission, logistics, GMV): %v", len(posts), posts)
	}

	fund := posts["tiktok:statement:7600000000000000001"]
	if fund.Source != settlementv1.SourceType_SOURCE_TYPE_EXTENSION || fund.SettlementType != settlementv1.SettlementType_SETTLEMENT_TYPE_FUND ||
		fund.Change != 100_000 || fund.OrderID != 801 || fund.CreatedByUserID != orderMaker || fund.OccurredOn != "2026-09-06" ||
		fund.ShopID != tiktokShop || fund.Note != "Pesanan" {
		t.Errorf("the order's fund posted as %+v", fund)
	}

	if l := posts["tiktok:statement:7600000000000000002"]; l.SettlementType != settlementv1.SettlementType_SETTLEMENT_TYPE_LOGISTIC_REIMBURSEMENT ||
		l.Change != 8_000 || l.OrderID != 801 || l.Note != "Penyesuaian · Penggantian Biaya Logistik" {
		t.Errorf("the logistics reimbursement posted as %+v", l)
	}

	if g := posts["tiktok:statement:7600000000000000003"]; g.SettlementType != settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE ||
		g.Change != -25_000 || g.OrderID != 0 || g.CreatedByUserID != 0 || g.Note != "GMV Payment for TikTok Ads — 7600000000000000003" {
		t.Errorf("the GMV payment posted as %+v — want external_ads_fee −25.000 to the shop, the file import's words", g)
	}

	// THE RECORD — an upload of kind extension, platform TikTok, no document, its lines on sheet Transaksi.
	files := fileRows(t, db)
	if len(files) != 1 {
		t.Fatalf("%d uploaded_files rows, want 1", len(files))
	}

	file := files[0]
	if file.Kind != "extension" || file.Platform != "tiktok" || file.DocumentID != "" || file.Status != "done" ||
		file.RowsTotal != 4 || file.RowsPosted != 4 || file.RowsPostedToShop != 0 ||
		file.PeriodFrom == nil || file.PeriodFrom.Format("2006-01-02") != "2026-09-06" {
		t.Errorf("the record = %+v", file)
	}

	lines := lineRows(t, db, file.ID)
	if len(lines) != 4 || lines[0].Sheet != "Transaksi" || lines[0].OccurredAt == nil || !lines[0].OccurredAt.Equal(at) ||
		lines[0].PlatformType != "Order (1)" || lines[2].PlatformType != "Logistics reimbursement (2/11)" ||
		lines[0].Description != "Pesanan" {
		t.Errorf("lines = %+v", lines)
	}

	// The import list reads it as a TikTok extension sync — the web app's list draws platform and kind from these.
	list, err := w.client(t).UploadedFileList(context.Background(), connect.NewRequest(&settlement_importerv1.UploadedFileListRequest{
		TeamId: team,
		Page:   pageOne(),
	}))
	if err != nil {
		t.Fatalf("UploadedFileList: %v", err)
	}

	listed := 0

	for _, item := range list.Msg.GetItems() {
		for _, f := range item.GetFile().GetMapData() {
			listed++

			if f.GetKind() != settlement_importerv1.UploadedFileKind_UPLOADED_FILE_KIND_EXTENSION ||
				f.GetPlatform() != marketplacev1.Marketplace_MARKETPLACE_TIKTOK {
				t.Errorf("the list answers kind %v platform %v — want EXTENSION, TIKTOK", f.GetKind(), f.GetPlatform())
			}
		}
	}

	if listed != 1 {
		t.Errorf("the list holds %d rows, want the sync's one", listed)
	}

	// A RE-SYNC answers ALREADY_THERE, and posts nothing new.
	again := w.tiktokSync(t, tiktokShop, order, logistics, gmv)
	wantOutcomes(t, again, ttExisting, ttExisting, ttExisting)

	if n := len(w.ledger.posted()); n != 4 {
		t.Errorf("a re-sync created ledger rows: %d", n)
	}
}

// THE COMMISSION (tiktok-affiliate-commission-posts-as-affiliate-fee): an order with a commission is TWO lines — the
// fund (TikTok's settlement − the commission) under the key and the affiliate_fee (the commission) under the key plus
// :affiliate_fee, summing to TikTok's settlement; a commission of 0 is the fund alone. An order row sent WITHOUT its
// commission refuses the whole call (InvalidArgument, naming the row) with nothing recorded — an adjustment needs none.
func TestTiktokStatementSync_AnOrderSplitsOffItsCommission(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	at := wib("2026-09-06", "10:00:00")

	// REFUSED first — nothing recorded, nothing posted.
	_, err := w.tiktokSyncCall(tiktokShop,
		ttRow("7600000000000000010", 2, 5, 1_000, at, "", nil),
		ttRow("7600000000000000011", 1, 0, 50_000, at, "580000000000000011", nil),
	)
	if connect.CodeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), "7600000000000000011") {
		t.Fatalf("an order row without its commission = %v — want InvalidArgument naming the row", err)
	}

	if got := refusalOf(t, err).GetRowWithoutCommission().GetRowId(); got != "7600000000000000011" {
		t.Fatalf("an order row without its commission: case row %q, want 7600000000000000011 (%v)", got, err)
	}

	if n := len(fileRows(t, db)); n != 0 || len(w.ledger.posted()) != 0 {
		t.Fatalf("a refused call left %d records, %d posts", n, len(w.ledger.posted()))
	}

	res := w.tiktokSync(t, tiktokShop,
		ttRow("7600000000000000012", 1, 0, 187_500, at, "580000000000000012", commissionOf(-12_500)),
		ttRow("7600000000000000013", 1, 0, 50_000, at, "580000000000000013", commissionOf(0)),
		ttRow("7600000000000000014", 2, 5, -2_000, at, "", nil), // an adjustment needs no commission
	)
	wantOutcomes(t, res, ttPosted, ttPosted, ttPosted)

	posts := postedKeys(w)
	fund, fee := posts["tiktok:statement:7600000000000000012"], posts["tiktok:statement:7600000000000000012:affiliate_fee"]

	if fund.SettlementType != settlementv1.SettlementType_SETTLEMENT_TYPE_FUND || fund.Change != 200_000 {
		t.Errorf("the fund = %+v, want 200.000 — the payout before the commission", fund)
	}

	if fee.SettlementType != settlementv1.SettlementType_SETTLEMENT_TYPE_AFFILIATE_FEE || fee.Change != -12_500 ||
		fee.OccurredOn != fund.OccurredOn || fee.Note != "Affiliate commission — 580000000000000012" {
		t.Errorf("the commission = %+v, want affiliate_fee −12.500 beside its fund", fee)
	}

	if fund.Change+fee.Change != 187_500 {
		t.Errorf("fund %v + commission %v ≠ TikTok's settlement 187.500", fund.Change, fee.Change)
	}

	if _, split := posts["tiktok:statement:7600000000000000013:affiliate_fee"]; split || posts["tiktok:statement:7600000000000000013"].Change != 50_000 {
		t.Errorf("an order with a commission of 0 must post its fund alone, whole")
	}

	if len(posts) != 4 {
		t.Errorf("%d posts, want 4", len(posts))
	}

	lines := lineRows(t, db, res.GetUploadedFileId())
	if len(lines) != 4 || lines[1].UniqueID != "tiktok:statement:7600000000000000012:affiliate_fee" || lines[1].Sheet != "Transaksi" ||
		lines[1].SettlementType != "affiliate_fee" || lines[1].Change != -12_500 {
		t.Errorf("lines = %+v — want the commission as line 2, on Transaksi", lines)
	}
}

// NOT MAPPED: a code Seller Center names that the file's Type table does not — an adjustment of an unlisted kind (2/6
// platform compensation, 2/0 unknown), a rebate (3), a package purchase (16) — is HELD unmapped, nothing posted.
func TestTiktokStatementSync_AnUnmappedTypeIsHeld(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	at := wib("2026-09-06", "10:00:00")
	res := w.tiktokSync(t, tiktokShop,
		ttRow("7600000000000000020", 2, 6, 5_000, at, "", nil),
		ttRow("7600000000000000021", 2, 0, 5_000, at, "", nil),
		ttRow("7600000000000000022", 3, 0, 1_000, at, "", nil),
		ttRow("7600000000000000023", 16, 0, -9_000, at, "", nil),
		ttRow("7600000000000000024", 2, 5, 1_000, at, "", nil), // mapped — the control
	)
	wantOutcomes(t, res, ttUnmapped, ttUnmapped, ttUnmapped, ttUnmapped, ttPosted)

	if n := len(w.ledger.posted()); n != 1 {
		t.Errorf("%d posts, want only the mapped row's", n)
	}

	lines := lineRows(t, db, res.GetUploadedFileId())
	if lines[0].Outcome != "held" || lines[0].Reason != "unmapped_type" || lines[0].PlatformType != "TikTok type 2/6" ||
		lines[2].PlatformType != "TikTok type 3" {
		t.Errorf("held lines = %+v", lines[:4])
	}
}

// THE DATE LINE BY JAKARTA DAY, sync side: the day of the newest TikTok FILE line on Order details that POSTED or was
// ALREADY THERE — not a held line after it, not a Withdrawal records line after it, not another shop's file. A row
// settled on that day — at 00:00, at 15:00, at 23:59:59 — is BEFORE_FILE_LINE (its commission with it); the first second
// of the next day posts. A synced row never moves the file line.
func TestTiktokStatementSync_RefusesOnOrBeforeTheFileDay(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	withSecondTiktok(w)

	w.importTiktok(t, tiktokShop, tiktokStatement(t, "IDR", false,
		[]tiktokOrder{
			{"5810001", "Order", "5810001", "2026/09/03", "50000", "0", "0"},
			// HELD, later than every posted line — it must not move the line.
			{"7810002", "Seller shipping fee compensation", "/", "2026/09/06", "6000", "", ""},
		},
		[]tiktokWithdrawal{
			// POSTED on Withdrawal records, later still — the line is drawn from Order details only.
			{"Withdrawal", "WD9", "2026/09/07", "-20000", "Transferred"},
		},
	))
	w.svc.Wait()

	// Another TikTok shop's file, later — it must not move shop 25's line.
	w.importTiktok(t, secondTiktok, tiktokStatement(t, "IDR", false,
		[]tiktokOrder{{"5820001", "Order", "5820001", "2026/09/08", "1000", "0", "0"}}, nil))
	w.svc.Wait()

	res := w.tiktokSync(t, tiktokShop,
		ttRow("7600000000000000030", 1, 0, 97_000, wib("2026-09-03", "15:00:00"), "", commissionOf(-3_000)),
		ttRow("7600000000000000031", 2, 5, 1_000, wib("2026-09-03", "00:00:00"), "", nil),
		ttRow("7600000000000000032", 2, 5, 1_000, wib("2026-09-03", "23:59:59"), "", nil),
		ttRow("7600000000000000033", 2, 5, 1_000, wib("2026-09-02", "12:00:00"), "", nil),
		ttRow("7600000000000000034", 2, 5, 1_000, wib("2026-09-04", "00:00:00"), "", nil),
	)
	wantOutcomes(t, res, ttBefore, ttBefore, ttBefore, ttBefore, ttPosted)

	if res.GetFileLineDay() != "2026-09-03" {
		t.Errorf("file_line_day = %q, want 2026-09-03 — the newest POSTED Order details day", res.GetFileLineDay())
	}

	lines := lineRows(t, db, res.GetUploadedFileId())
	if lines[0].Reason != "before_file_line" || lines[1].UniqueID != "tiktok:statement:7600000000000000030:affiliate_fee" ||
		lines[1].Outcome != "skipped" || lines[1].Reason != "before_file_line" {
		t.Errorf("the order on the file day and its commission = %+v / %+v — want both skipped before_file_line", lines[0], lines[1])
	}

	if n := len(w.ledger.posted()); n != 4 { // the file's fund, its withdrawal, shop 27's fund, the 09-04 row
		t.Errorf("%d posts, want 4", n)
	}

	// A synced row never moves the FILE line: another row on 09-04 still posts.
	again := w.tiktokSync(t, tiktokShop, ttRow("7600000000000000035", 2, 5, 1_000, wib("2026-09-04", "08:00:00"), "", nil))
	wantOutcomes(t, again, ttPosted)

	if again.GetFileLineDay() != "2026-09-03" {
		t.Errorf("after a sync the file line reads %q — a synced line moved it", again.GetFileLineDay())
	}

	// The other shop has its own line.
	other := w.tiktokSync(t, secondTiktok, ttRow("7600000000000000036", 2, 5, 1_000, wib("2026-09-08", "21:00:00"), "", nil))
	wantOutcomes(t, other, ttBefore)
}

// THE DATE LINE BY JAKARTA DAY, file side: once the shop has synced, a TikTok file SKIPS its Order details rows ON OR
// AFTER the day of the shop's EARLIEST synced row (posted or already there — a held sync draws nothing) — a row dated
// the very day the shop synced at 15:00 included, an order's commission with it — reason synced_by_extension, ONE WARN
// line with the count; older rows, and every Withdrawal records row, import as today. Another shop's sync moves nothing.
func TestTiktokSettlementImport_SkipsOrderRowsFromTheFirstSyncedDayOn(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	withSecondTiktok(w)

	w.tiktokSync(t, tiktokShop,
		ttRow("7600000000000000040", 2, 5, 1_000, wib("2026-09-04", "15:00:00"), "", nil),
		// HELD (unmapped), earlier — a sync that posted nothing draws no line.
		ttRow("7600000000000000041", 2, 6, 1_000, wib("2026-09-01", "08:00:00"), "", nil),
	)
	// Shop 27 synced earlier still — it must not reach shop 25's file.
	w.tiktokSync(t, secondTiktok, ttRow("7600000000000000042", 2, 5, 1_000, wib("2026-09-01", "07:00:00"), "", nil))

	before := len(w.ledger.posted())

	messages := w.importTiktok(t, tiktokShop, tiktokStatement(t, "IDR", false,
		[]tiktokOrder{
			{"5830001", "Order", "5830001", "2026/09/03", "50000", "0", "0"},
			{"5830002", "Order", "5830002", "2026/09/04", "40000", "0", "0"},
			{"5830003", "Order", "5830003", "2026/09/05", "30000", "-2000", "0"},
			{"7830004", "Logistics reimbursement", "5830001", "2026/09/06", "8000", "", ""},
		},
		[]tiktokWithdrawal{
			{"Withdrawal", "WD5", "2026/09/06", "-50000", "Transferred"},
			{"Earnings", "E5", "2026/09/06", "118000", "Transferred"},
		},
	))
	w.svc.Wait()

	files := fileRows(t, db)
	file := files[len(files)-1]
	lines := lineRows(t, db, file.ID)

	want := []struct{ outcome, reason string }{
		{"posted", "no_order"},
		{"skipped", "synced_by_extension"}, // dated the day the shop first synced (at 15:00)
		{"skipped", "synced_by_extension"},
		{"skipped", "synced_by_extension"}, // its commission
		{"skipped", "synced_by_extension"},
		{"posted", ""}, // a withdrawal — the panel lists none, it still comes from the file
		{"skipped", "repeats_order_details"},
	}

	if len(lines) != len(want) {
		t.Fatalf("%d lines, want %d: %+v", len(lines), len(want), lines)
	}

	for i, wl := range want {
		if lines[i].Outcome != wl.outcome || lines[i].Reason != wl.reason {
			t.Errorf("line %d (%s %s) = %s/%s, want %s/%s", i+1, lines[i].Sheet, lines[i].PlatformType,
				lines[i].Outcome, lines[i].Reason, wl.outcome, wl.reason)
		}
	}

	warns := 0

	for _, m := range messages {
		if m.level == settlement_importerv1.LogLevel_LOG_LEVEL_WARN && strings.Contains(m.text, "synced from the extension") {
			warns++

			if !strings.Contains(m.text, "4 rows from 2026-09-04 on") {
				t.Errorf("the WARN line says %q — want the count and the shop's first synced DAY", m.text)
			}
		}
	}

	if warns != 1 {
		t.Errorf("%d WARN lines about synced rows, want exactly 1", warns)
	}

	if file.RowsPosted != 2 || file.RowsSkipped != 5 {
		t.Errorf("tallies posted %d skipped %d, want 2 and 5", file.RowsPosted, file.RowsSkipped)
	}

	if n := len(w.ledger.posted()) - before; n != 2 {
		t.Errorf("the file posted %d rows, want 2 (09-03's order, the withdrawal)", n)
	}
}

// ANOTHER SHOP'S ORDER (a-file-with-another-shops-orders-is-refused, per row): refused — its commission with it — the
// message naming that shop; the call's other rows post. An order_id that finds no order posts to the shop (no_order),
// and an EMPTY order_id is the shop's own row: OrderID 0, the person left to settlement (the shop's primary CS).
func TestTiktokStatementSync_AnotherShopsOrderIsRefusedAnEmptyOneIsTheShops(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	w.orders.byRef["580000000000000050"] = []settlement_importer_v1.OrderRef{{OrderID: 777, ShopID: otherShop, CreatedByUserID: orderMaker}}

	at := wib("2026-09-06", "10:00:00")
	res := w.tiktokSync(t, tiktokShop,
		ttRow("7600000000000000050", 1, 0, 97_000, at, "580000000000000050", commissionOf(-3_000)),
		ttRow("7600000000000000051", 2, 5, -4_000, at, "", nil),
		ttRow("7600000000000000052", 1, 0, 20_000, at, "580000000000000099", commissionOf(0)),
	)
	wantOutcomes(t, res, ttOther, ttPosted, ttPosted)

	if !strings.Contains(res.GetResults()[0].GetMessage(), "Melati Store") || res.GetResults()[0].GetOrderId() != 0 {
		t.Errorf("the other-shop refusal = %+v — it must name the shop the order belongs to", res.GetResults()[0])
	}

	lines := lineRows(t, db, res.GetUploadedFileId())
	if lines[0].Outcome != "held" || lines[0].Reason != "other_shop" || lines[0].Detail != "Melati Store" ||
		lines[1].Outcome != "held" || lines[1].Reason != "other_shop" {
		t.Errorf("the refused order and its commission = %+v / %+v", lines[0], lines[1])
	}

	posts := postedKeys(w)
	if _, ok := posts["tiktok:statement:7600000000000000050"]; ok || len(posts) != 2 {
		t.Errorf("posts = %v — another shop's order posted", posts)
	}

	if p := posts["tiktok:statement:7600000000000000051"]; p.OrderID != 0 || p.CreatedByUserID != 0 || p.ShopID != tiktokShop {
		t.Errorf("an empty order_id posted as %+v — want the shop, its person left to settlement", p)
	}

	if lines[3].Reason != "no_order" || lines[3].OrderID != 0 {
		t.Errorf("an order_id with no order = %s/%d — want posted to the shop, no_order", lines[3].Reason, lines[3].OrderID)
	}
}

// ONLY A SETTLED ROW: an *Untuk Dibayar* row (settlement_status 1) refuses the whole call — sync and state — naming it,
// with nothing recorded or posted.
func TestTiktokStatementSync_ARowNotSettledIsRefused(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	at := wib("2026-09-06", "10:00:00")
	settled := ttRow("7600000000000000060", 2, 5, 1_000, at, "", nil)
	toSettle := ttRow("7600000000000000061", 2, 5, 1_000, at, "", nil)
	toSettle.SettlementStatus = 1

	_, err := w.tiktokSyncCall(tiktokShop, settled, toSettle)
	if connect.CodeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), "7600000000000000061") {
		t.Fatalf("a to-settle row = %v — want InvalidArgument naming the row", err)
	}

	if got := refusalOf(t, err).GetRowNotSettled(); got.GetRowId() != "7600000000000000061" || got.GetStatus() != 1 {
		t.Fatalf("a to-settle row: case %v, want row 7600000000000000061 status 1", got)
	}

	_, err = w.svc.TiktokStatementSyncState(asCS(), connect.NewRequest(&settlement_importerv1.TiktokStatementSyncStateRequest{
		TeamId: team, ShopId: tiktokShop, Rows: []*settlement_importerv1.TiktokStatementSyncStateRow{ttStateRow(settled), ttStateRow(toSettle)},
	}))
	if connect.CodeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), "7600000000000000061") {
		t.Fatalf("the state of a to-settle row = %v — want InvalidArgument naming the row", err)
	}

	wantRefusal(t, err, "row_not_settled")

	if n := len(fileRows(t, db)); n != 0 || len(w.ledger.posted()) != 0 {
		t.Errorf("a refused call left %d records, %d posts", n, len(w.ledger.posted()))
	}
}

// A FRACTION OF A RUPIAH is never rounded — the row reads FAILED, held fractional_amount, as a file's line is; an order
// whose fund comes to a fraction holds its commission with it. Settlement refusing a row is FAILED too.
func TestTiktokStatementSync_AFractionFails(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	w.ledger.refuse["tiktok:statement:7600000000000000072"] = connect.NewError(connect.CodeFailedPrecondition, errors.New("contoh: ditolak"))

	at := wib("2026-09-06", "10:00:00")
	res := w.tiktokSync(t, tiktokShop,
		ttRow("7600000000000000070", 2, 5, 1_250.5, at, "", nil),
		ttRow("7600000000000000071", 1, 0, 97_000.5, at, "580000000000000071", commissionOf(-3_000)),
		ttRow("7600000000000000072", 2, 5, 1_000, at, "", nil),
		ttRow("7600000000000000073", 2, 5, 1_000, at, "", nil),
	)
	wantOutcomes(t, res, ttFailed, ttFailed, ttFailed, ttPosted)

	lines := lineRows(t, db, res.GetUploadedFileId())
	if lines[0].Reason != "fractional_amount" || lines[1].Reason != "fractional_amount" || lines[2].Outcome != "held" ||
		lines[2].Reason != "fractional_amount" || lines[3].Reason != "refused" {
		t.Errorf("lines = %+v", lines)
	}

	if n := len(w.ledger.posted()); n != 1 {
		t.Errorf("%d posts, want 1", n)
	}
}

// THE STATE READ — SYNCED (this shop's sync only), BEFORE_FILE_LINE (on or before the file's DAY, before the type), NOT_MAPPED,
// SYNCABLE, and the file's day; a shop with no file line answers "" and nothing reads before it.
func TestTiktokStatementSyncState_AnswersEachRow(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	withSecondTiktok(w)

	w.importTiktok(t, tiktokShop, tiktokStatement(t, "IDR", false,
		[]tiktokOrder{{"5840001", "Order", "5840001", "2026/09/03", "50000", "0", "0"}}, nil))
	w.svc.Wait()

	synced := ttRow("7600000000000000080", 2, 5, 1_000, wib("2026-09-05", "09:00:00"), "", nil)
	elsewhere := ttRow("7600000000000000081", 2, 5, 1_000, wib("2026-09-05", "09:00:00"), "", nil)
	w.tiktokSync(t, tiktokShop, synced)
	w.tiktokSync(t, secondTiktok, elsewhere)

	rows := []*settlement_importerv1.TiktokStatementTransaction{
		synced,
		ttRow("7600000000000000082", 1, 0, 1, wib("2026-09-03", "20:00:00"), "", commissionOf(0)),
		ttRow("7600000000000000083", 2, 6, 1, wib("2026-09-03", "20:00:00"), "", nil), // unmapped AND on the file day
		ttRow("7600000000000000084", 2, 6, 1, wib("2026-09-04", "00:00:00"), "", nil),
		ttRow("7600000000000000085", 1, 0, 1, wib("2026-09-04", "00:00:00"), "", commissionOf(0)),
		elsewhere,
	}

	stateRows := make([]*settlement_importerv1.TiktokStatementSyncStateRow, 0, len(rows))
	for _, r := range rows {
		stateRows = append(stateRows, ttStateRow(r))
	}

	res := w.tiktokState(t, tiktokShop, stateRows...)

	want := []settlement_importerv1.TiktokStatementSyncState{
		settlement_importerv1.TiktokStatementSyncState_TIKTOK_STATEMENT_SYNC_STATE_SYNCED,
		settlement_importerv1.TiktokStatementSyncState_TIKTOK_STATEMENT_SYNC_STATE_BEFORE_FILE_LINE,
		settlement_importerv1.TiktokStatementSyncState_TIKTOK_STATEMENT_SYNC_STATE_BEFORE_FILE_LINE,
		settlement_importerv1.TiktokStatementSyncState_TIKTOK_STATEMENT_SYNC_STATE_NOT_MAPPED,
		settlement_importerv1.TiktokStatementSyncState_TIKTOK_STATEMENT_SYNC_STATE_SYNCABLE,
		// Synced in ANOTHER shop — not synced here.
		settlement_importerv1.TiktokStatementSyncState_TIKTOK_STATEMENT_SYNC_STATE_SYNCABLE,
	}

	if len(res.GetItems()) != len(want) {
		t.Fatalf("%d items, want %d", len(res.GetItems()), len(want))
	}

	for i, item := range res.GetItems() {
		if item.GetStatementDetailId() != rows[i].GetStatementDetailId() || item.GetState() != want[i] {
			t.Errorf("row %d (%s) = %v, want %v", i+1, item.GetStatementDetailId(), item.GetState(), want[i])
		}
	}

	if res.GetFileLineDay() != "2026-09-03" {
		t.Errorf("file_line_day = %q, want 2026-09-03", res.GetFileLineDay())
	}

	// No file line at all → "", and nothing reads before it.
	fresh := w.tiktokState(t, secondTiktok, ttStateRow(ttRow("7600000000000000086", 2, 5, 1, wib("2025-01-01", "00:00:00"), "", nil)))
	if fresh.GetFileLineDay() != "" ||
		fresh.GetItems()[0].GetState() != settlement_importerv1.TiktokStatementSyncState_TIKTOK_STATEMENT_SYNC_STATE_SYNCABLE {
		t.Errorf("a shop with no file line answered %q / %v", fresh.GetFileLineDay(), fresh.GetItems()[0].GetState())
	}
}

// THE SHOP CHECK — the import's own, refused as a whole with nothing recorded and nothing posted: a shop not the
// team's, one the caller has no access to, a Shopee shop, a shop with no primary CS.
func TestTiktokStatementSync_TheShopCheckRefusesTheWholeCall(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	w.shops.shops[28] = settlement_importer_v1.ShopCheck{ID: 28, Name: "TikTok Terkunci", Marketplace: marketplacev1.Marketplace_MARKETPLACE_TIKTOK, PrimaryUserID: primaryCS}
	w.shops.shops[29] = settlement_importer_v1.ShopCheck{ID: 29, Name: "TikTok Tanpa CS", Marketplace: marketplacev1.Marketplace_MARKETPLACE_TIKTOK, HasAccess: true}

	tx := ttRow("7600000000000000090", 2, 5, 1_000, wib("2026-09-06", "10:00:00"), "", nil)

	for _, c := range []struct {
		shop    uint64
		code    connect.Code
		refusal string // its SettlementImporterServiceError case; "" = a fault, no case
	}{
		{strangerOne, connect.CodeNotFound, "shop_not_in_team"},
		{28, connect.CodePermissionDenied, ""},
		{shopeeShop, connect.CodeFailedPrecondition, "shop_wrong_marketplace"},
		{29, connect.CodeFailedPrecondition, "shop_no_primary_cs"},
	} {
		_, err := w.tiktokSyncCall(c.shop, tx)
		if connect.CodeOf(err) != c.code {
			t.Errorf("shop %d: %v, want %v", c.shop, err, c.code)
		}

		if c.refusal != "" {
			wantRefusal(t, err, c.refusal)
		}

		_, err = w.svc.TiktokStatementSyncState(asCS(), connect.NewRequest(&settlement_importerv1.TiktokStatementSyncStateRequest{
			TeamId: team, ShopId: c.shop, Rows: []*settlement_importerv1.TiktokStatementSyncStateRow{ttStateRow(tx)},
		}))
		if connect.CodeOf(err) != c.code {
			t.Errorf("state, shop %d: %v, want %v", c.shop, err, c.code)
		}

		if c.refusal != "" {
			wantRefusal(t, err, c.refusal)
		}
	}

	if n := len(fileRows(t, db)); n != 0 || len(w.ledger.posted()) != 0 {
		t.Errorf("%d records, %d posts after refusals, want none", n, len(w.ledger.posted()))
	}
}

// BOOKED AS ITS FILE ROW: each of the five codes, synced, books the kind a TikTok FILE row of its Type books — read
// through a real file import, not the table itself.
func TestTiktokStatementSync_BooksAsTheFileRowOfItsType(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	withSecondTiktok(w)

	words := []string{"Order", "GMV Payment for TikTok Ads", "Logistics reimbursement", "Platform commission adjustment", "Other adjustment"}
	orders := make([]tiktokOrder, 0, len(words))

	for i, word := range words {
		id := fmt.Sprintf("785000%d", i)
		orders = append(orders, tiktokOrder{id, word, "/", "2026/09/03", "1000", "0", "0"})
	}

	w.importTiktok(t, tiktokShop, tiktokStatement(t, "IDR", false, orders, nil))
	w.svc.Wait()

	fileKind := map[string]settlementv1.SettlementType{}
	posted := postedKeys(w)

	for _, line := range lineRows(t, db, fileRows(t, db)[0].ID) {
		fileKind[line.PlatformType] = posted[line.UniqueID].SettlementType
	}

	at := wib("2026-09-06", "10:00:00")
	codes := []struct {
		trade, fee int32
		word       string
	}{{1, 0, "Order"}, {9, 0, "GMV Payment for TikTok Ads"}, {2, 11, "Logistics reimbursement"}, {2, 20, "Platform commission adjustment"}, {2, 5, "Other adjustment"}}

	txs := make([]*settlement_importerv1.TiktokStatementTransaction, 0, len(codes))
	for i, c := range codes {
		txs = append(txs, ttRow(fmt.Sprintf("760000000000000010%d", i), c.trade, c.fee, 1_000, at, "", commissionOf(0)))
	}

	res := w.tiktokSync(t, secondTiktok, txs...)
	posted = postedKeys(w)

	for i, c := range codes {
		got := posted[tiktokKey(txs[i])].SettlementType
		if res.GetResults()[i].GetOutcome() != ttPosted || got == settlementv1.SettlementType_SETTLEMENT_TYPE_UNSPECIFIED || got != fileKind[c.word] {
			t.Errorf("code %d/%d books %v, a file row of %q books %v", c.trade, c.fee, got, c.word, fileKind[c.word])
		}
	}
}

func tiktokKey(tx *settlement_importerv1.TiktokStatementTransaction) string {
	return "tiktok:statement:" + tx.GetStatementDetailId()
}

// A COMMISSION THAT CANNOT POST fails its row even when the fund posted — the row is not whole, and syncing it again
// retries: the fund answers already there, the commission posts, and the row reads POSTED.
func TestTiktokStatementSync_ACommissionThatCannotPostFailsTheRow(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)

	tx := ttRow("7600000000000000110", 1, 0, 97_000, wib("2026-09-06", "10:00:00"), "580000000000000110", commissionOf(-3_000))
	w.ledger.refuse[tiktokKey(tx)+":affiliate_fee"] = connect.NewError(connect.CodeFailedPrecondition, errors.New("contoh: ditolak"))

	first := w.tiktokSync(t, tiktokShop, tx)
	wantOutcomes(t, first, ttFailed)

	if !strings.Contains(first.GetResults()[0].GetMessage(), "refused by settlement") {
		t.Errorf("the message %q must say why the commission did not post", first.GetResults()[0].GetMessage())
	}

	if _, ok := postedKeys(w)[tiktokKey(tx)]; !ok {
		t.Fatalf("the fund did not post")
	}

	delete(w.ledger.refuse, tiktokKey(tx)+":affiliate_fee")

	again := w.tiktokSync(t, tiktokShop, tx)
	wantOutcomes(t, again, ttPosted)

	if n := len(w.ledger.posted()); n != 2 {
		t.Errorf("%d posts, want the fund and its commission once each", n)
	}

	// Once whole, a third sync answers ALREADY_THERE.
	wantOutcomes(t, w.tiktokSync(t, tiktokShop, tx), ttExisting)
}

// A HALF-SYNCED ROW IS NOT SYNCED (backlog #363) — the state reads every line the row's sync writes: an order whose
// fund posted while its commission could not reads SYNCABLE (syncing it again posts the commission), not SYNCED; it
// reads SYNCED once the commission landed, and stays so when a later sync answers already there. A whole order, an
// order with no commission (the fund alone) and an order whose lines were already there from its first sync here
// (another shop's sync posted them first) read SYNCED.
func TestTiktokStatementSyncState_AHalfSyncedRowIsNotSynced(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	withSecondTiktok(w)

	at := wib("2026-09-06", "10:00:00")
	half := ttRow("7600000000000000120", 1, 0, 97_000, at, "580000000000000120", commissionOf(-3_000))
	whole := ttRow("7600000000000000121", 1, 0, 97_000, at, "580000000000000121", commissionOf(-3_000))
	alone := ttRow("7600000000000000122", 1, 0, 50_000, at, "580000000000000122", commissionOf(0))
	there := ttRow("7600000000000000123", 1, 0, 97_000, at, "580000000000000123", commissionOf(-3_000))
	commissionKey := tiktokKey(half) + ":affiliate_fee"

	wantOutcomes(t, w.tiktokSync(t, secondTiktok, there), ttPosted)

	w.ledger.refuse[commissionKey] = connect.NewError(connect.CodeFailedPrecondition, errors.New("contoh: ditolak"))
	wantOutcomes(t, w.tiktokSync(t, tiktokShop, half, whole, alone, there), ttFailed, ttPosted, ttPosted, ttExisting)
	delete(w.ledger.refuse, commissionKey)

	const (
		synced   = settlement_importerv1.TiktokStatementSyncState_TIKTOK_STATEMENT_SYNC_STATE_SYNCED
		syncable = settlement_importerv1.TiktokStatementSyncState_TIKTOK_STATEMENT_SYNC_STATE_SYNCABLE
	)

	wantStates := func(step string, want ...settlement_importerv1.TiktokStatementSyncState) {
		t.Helper()

		res := w.tiktokState(t, tiktokShop, ttStateRow(half), ttStateRow(whole), ttStateRow(alone), ttStateRow(there))
		if len(res.GetItems()) != len(want) {
			t.Fatalf("%s: %d items, want %d", step, len(res.GetItems()), len(want))
		}

		for i, item := range res.GetItems() {
			if item.GetState() != want[i] {
				t.Errorf("%s: row %s = %v, want %v", step, item.GetStatementDetailId(), item.GetState(), want[i])
			}
		}
	}

	wantStates("commission refused", syncable, synced, synced, synced)

	// Synced again: the fund answers already there, the commission posts — the row is whole.
	wantOutcomes(t, w.tiktokSync(t, tiktokShop, half), ttPosted)
	wantStates("synced again", synced, synced, synced, synced)

	wantOutcomes(t, w.tiktokSync(t, tiktokShop, half), ttExisting)
	wantStates("a third sync", synced, synced, synced, synced)
}
