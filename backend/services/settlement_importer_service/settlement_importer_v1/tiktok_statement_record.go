package settlement_importer_v1

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"connectrpc.com/connect"

	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_excel_readers"
)

// A TIKTOK STATEMENT ROW, READ AS A FILE ROW WOULD BE (the-extension-syncs-tiktok-statement-transactions). The
// extension hands over a settled row of Seller Center's *Transaksi* page — TikTok's numeric `trade_type` and, on an
// adjustment, `other_fee.type`; the TikTok FILE names the same money by its *Type* words on the *Order details* sheet.
// The sync maps the numbers to those words (tiktokStatementFileTypes) and books the KIND the reader's own table gives
// that word (TiktokSettlementItem.SettlementType) — never a second kind table — so a synced row books exactly as its
// file row; an order's affiliate commission splits off as its own affiliate_fee through the file's own withCommission.

const (
	// The sheet a synced TikTok line names — Seller Center's *Transaksi* page (Keuangan ▸ Transaksi), where the
	// extension reads it.
	tiktokStatementSheet = "Transaksi"
	// THE KEY — settlement's global unique_id for a synced TikTok row (⚠ my spec in the decision). Its commission's
	// row is the same key plus affiliateKeySuffix, as the file's.
	tiktokStatementKeyPrefix = "tiktok:statement:"

	// TikTok's `settlement_status` for a settled row — *Selesai* (the page's enum: 1 to settle, 2 settled). Only a
	// settled row syncs: an *Untuk Dibayar* row is TikTok's estimate, no money has moved and no file holds it.
	tiktokStatementSettled = 2

	// `trade_type` 1 — an order (*Pesanan*): the only row carrying an affiliate commission, and the one that must
	// bring it. 2 — an adjustment (*Penyesuaian*), its kind in `other_fee.type`.
	tiktokTradeOrder      = 1
	tiktokTradeAdjustment = 2

	// Any `other_fee.type` — a trade type whose file word does not depend on it.
	tiktokAnyFee int32 = -1
)

// tiktokStatementType is TikTok's own code for a row: its trade_type and, for an adjustment, its other_fee.type.
type tiktokStatementType struct {
	tradeType    int32
	otherFeeType int32
}

// tiktokStatementFileTypes maps TikTok's codes to the TikTok FILE's *Type* word — a key of the reader's
// tiktokSettlementTypes — and nothing else: the kind always comes from the reader's table. A code absent here is HELD
// as unmapped (NOT_MAPPED), exactly as a file row whose *Type* the table does not know. Mapped only where Seller
// Center's own code name says the file's words (the decision's *the type* row); a code that shows up in real data is
// mapped by its file word once a real one is seen.
//
// WHERE IT CAME FROM — Seller Center's *Transaksi* page read on 2026-12-11 (san_warehouse_extension_decision.md,
// the-panel-also-reads-tiktok-shop, *Step 5's probe*): `trade_type` is the page's own code, an adjustment's kind its
// `other_fee.type`. The name beside each entry is Seller Center's code name, then the file word.
var tiktokStatementFileTypes = map[tiktokStatementType]string{
	// trade_type 1 order (*Pesanan*) → "Order" — all 98 of the owner's rows read.
	{tradeType: tiktokTradeOrder, otherFeeType: tiktokAnyFee}: "Order",
	// trade_type 9 GMV payment for ads → "GMV Payment for TikTok Ads".
	{tradeType: 9, otherFeeType: tiktokAnyFee}: "GMV Payment for TikTok Ads",
	// trade_type 2 adjustment, other_fee.type 11 logistic compensation (*Penggantian Biaya Logistik*) → "Logistics
	// reimbursement".
	{tradeType: tiktokTradeAdjustment, otherFeeType: 11}: "Logistics reimbursement",
	// trade_type 2 adjustment, other_fee.type 20 platform commission adjustment → "Platform commission adjustment".
	{tradeType: tiktokTradeAdjustment, otherFeeType: 20}: "Platform commission adjustment",
	// trade_type 2 adjustment, other_fee.type 5 other adjustment → "Other adjustment".
	{tradeType: tiktokTradeAdjustment, otherFeeType: 5}: "Other adjustment",
}

// tiktokStatementFileType is the file word TikTok's codes map to — the exact code first, then the trade type with any
// other_fee.type.
func tiktokStatementFileType(tradeType, otherFeeType int32) (string, bool) {
	word, mapped := tiktokStatementFileTypes[tiktokStatementType{tradeType: tradeType, otherFeeType: otherFeeType}]
	if mapped {
		return word, true
	}

	word, mapped = tiktokStatementFileTypes[tiktokStatementType{tradeType: tradeType, otherFeeType: tiktokAnyFee}]

	return word, mapped
}

// tiktokStatementRow is one picked TikTok row, whichever RPC brought it (the state's rows carry no money).
type tiktokStatementRow struct {
	id           string
	tradeType    int32
	otherFeeType int32
	status       int32
	amount       float64
	settledAt    time.Time
	orderID      string
	referenceID  string
	// nil = not sent — an order row is refused without it.
	commission *float64
	title      string
}

// code is TikTok's code as a line names it — "1", an adjustment "2/11".
func (r tiktokStatementRow) code() string {
	if r.tradeType == tiktokTradeAdjustment || r.otherFeeType != 0 {
		return fmt.Sprintf("%d/%d", r.tradeType, r.otherFeeType)
	}

	return fmt.Sprintf("%d", r.tradeType)
}

func tiktokStatementRowsOf(in []*settlement_importerv1.TiktokStatementTransaction) []tiktokStatementRow {
	out := make([]tiktokStatementRow, 0, len(in))

	for _, tx := range in {
		row := tiktokStatementRow{
			id:           tx.GetStatementDetailId(),
			tradeType:    tx.GetTradeType(),
			otherFeeType: tx.GetOtherFeeType(),
			status:       tx.GetSettlementStatus(),
			amount:       tx.GetAmount(),
			settledAt:    time.Unix(tx.GetSettledAt(), 0).UTC(),
			orderID:      strings.TrimSpace(tx.GetOrderId()),
			referenceID:  strings.TrimSpace(tx.GetReferenceId()),
			title:        strings.TrimSpace(tx.GetTitle()),
		}

		if tx.AffiliateCommission != nil {
			commission := tx.GetAffiliateCommission()
			row.commission = &commission
		}

		out = append(out, row)
	}

	return out
}

func tiktokStatementStateRowsOf(in []*settlement_importerv1.TiktokStatementSyncStateRow) []tiktokStatementRow {
	out := make([]tiktokStatementRow, 0, len(in))

	for _, r := range in {
		out = append(out, tiktokStatementRow{
			id:           r.GetStatementDetailId(),
			tradeType:    r.GetTradeType(),
			otherFeeType: r.GetOtherFeeType(),
			status:       r.GetSettlementStatus(),
			settledAt:    time.Unix(r.GetSettledAt(), 0).UTC(),
		})
	}

	return out
}

// tiktokStatementRefusal is the first row the call cannot take, as the whole call's InvalidArgument naming it — a row
// that is not settled, or (withMoney: the sync) an order row sent without its affiliate commission, as a file with no
// Affiliate column is refused. nil when every row may be read.
func tiktokStatementRefusal(rows []tiktokStatementRow, withMoney bool) error {
	for _, row := range rows {
		if row.status != tiktokStatementSettled {
			return connect.NewError(connect.CodeInvalidArgument, fmt.Errorf(
				"row %s is not settled (settlement_status %d) — only a settled row syncs; nothing was synced", row.id, row.status))
		}

		if withMoney && row.tradeType == tiktokTradeOrder && row.commission == nil {
			return connect.NewError(connect.CodeInvalidArgument, errors.New(
				"order row "+row.id+" came without its affiliate_commission — read its detail and sync it again; nothing was synced"))
		}
	}

	return nil
}

// tiktokStatementRecord is the row's FUND as the importer's record — key, type, and the date line, the decision's first
// check. The sync then decides the other shop, the type (classifyTiktokStatement) and the money (tiktokStatementLines).
func tiktokStatementRecord(row tiktokStatementRow, fileLine time.Time) record {
	rec := record{
		sheet:      tiktokStatementSheet,
		key:        tiktokStatementKeyPrefix + row.id,
		orderRef:   row.orderID,
		occurredOn: row.settledAt.In(san_excel_readers.WIB),
	}

	word, mapped := tiktokStatementFileType(row.tradeType, row.otherFeeType)
	if mapped {
		rec.platformType = fmt.Sprintf("%s (%s)", word, row.code())
	} else {
		word = "TikTok type " + row.code()
		rec.platformType = word
	}

	// THE STORED TEXT — the row's label as the panel shows it; none sent, the file import's own words.
	rec.description = row.title
	if rec.description == "" {
		rec.description = tiktokDescription(word, row.referenceID)
	}

	// THE DATE LINE, BY JAKARTA DAY — on or before the day of the shop's newest file line, only a file brings it in.
	if !fileLine.IsZero() && tiktokDateLine.onOrBefore(row.settledAt, fileLine) {
		rec.skip(reasonBeforeFileLine, tiktokDateLine.text(fileLine))
	}

	return rec
}

// classifyTiktokStatement types the record through the reader's table, by the file word its codes map to; a code with
// no file word is HELD unmapped. A no-op on a record already decided (the first decision stands).
func classifyTiktokStatement(rec *record, row tiktokStatementRow) {
	word, mapped := tiktokStatementFileType(row.tradeType, row.otherFeeType)
	if !mapped {
		rec.hold(reasonUnmappedType, rec.platformType)

		return
	}

	item := san_excel_readers.TiktokSettlementItem{TransactionType: word}
	rec.classify(item.SettlementType())
}

// tiktokStatementLines is the row's lines, every decision made: its type, then its money — an ORDER row splits off its
// commission exactly as the file's does (withCommission), any other row is its settlement alone. The commission sent
// on a row that is not an order is ignored: the file carries one on Order rows only.
func tiktokStatementLines(rec record, row tiktokStatementRow) []record {
	classifyTiktokStatement(&rec, row)

	if row.tradeType != tiktokTradeOrder {
		rec.amount(row.amount)

		return []record{rec}
	}

	commission := 0.0
	if row.commission != nil {
		commission = *row.commission
	}

	return withCommission(rec, row.amount, commission, row.referenceID)
}
