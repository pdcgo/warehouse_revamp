package settlement_importer_v1

import (
	"testing"
	"time"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_excel_readers"
)

// tiktokStatementCodes is the decision's *the type* row — each code Seller Center's *Transaksi* page names, its file
// *Type* word and the kind a FILE row of that word books (the reader's tiktokSettlementTypes) — copied by hand apart
// from tiktokStatementFileTypes, so a slip in either shows.
var tiktokStatementCodes = []struct {
	tradeType, otherFeeType int32
	file                    string
	books                   settlementv1.SettlementType
}{
	{1, 0, "Order", settlementv1.SettlementType_SETTLEMENT_TYPE_FUND},                                             // order (Pesanan)
	{9, 0, "GMV Payment for TikTok Ads", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE},            // GMV payment for ads
	{2, 11, "Logistics reimbursement", settlementv1.SettlementType_SETTLEMENT_TYPE_LOGISTIC_REIMBURSEMENT},        // logistic compensation
	{2, 20, "Platform commission adjustment", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT}, // platform commission adjustment
	{2, 5, "Other adjustment", settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT},                // other adjustment
}

// THE TYPE TABLE (the-extension-syncs-tiktok-statement-transactions, *the type*): every listed code maps to its file
// word and books that word's kind; an order or a GMV payment maps whatever other_fee.type it carries; every other code
// — an adjustment of an unknown or unlisted kind, a rebate, a package purchase — is HELD unmapped, as a file row of an
// unknown Type; and the table holds exactly the five.
func TestTiktokStatementFileTypes_TheWholeTable(t *testing.T) {
	for _, c := range tiktokStatementCodes {
		word, mapped := tiktokStatementFileType(c.tradeType, c.otherFeeType)
		if !mapped || word != c.file {
			t.Errorf("code %d/%d maps to %q (mapped %v), want %q", c.tradeType, c.otherFeeType, word, mapped, c.file)
		}

		rec := record{platformType: "x"}
		classifyTiktokStatement(&rec, tiktokStatementRow{tradeType: c.tradeType, otherFeeType: c.otherFeeType})

		if rec.outcome != "" || rec.settlementType != c.books {
			t.Errorf("code %d/%d books %v (%s %s), want %v", c.tradeType, c.otherFeeType, rec.settlementType, rec.outcome, rec.reason, c.books)
		}
	}

	// An order and a GMV payment map whatever other_fee.type rides along.
	for _, c := range []struct{ tradeType, otherFeeType int32 }{{1, 7}, {9, 3}} {
		_, mapped := tiktokStatementFileType(c.tradeType, c.otherFeeType)
		if !mapped {
			t.Errorf("code %d/%d is held — its trade type maps whatever other_fee.type it carries", c.tradeType, c.otherFeeType)
		}
	}

	// Every unlisted code is HELD — never guessed.
	for _, c := range []struct{ tradeType, otherFeeType int32 }{
		{2, 0},  // an adjustment of unknown kind
		{2, 6},  // platform compensation — no file word seen
		{2, 14}, // ads (Biaya iklan)
		{3, 0},  // rebate
		{3, 5},  // a rebate is not an adjustment, whatever its other_fee.type
		{16, 0}, // package purchase deduction
		{16, 11},
		{0, 0},
	} {
		rec := record{platformType: "x"}
		classifyTiktokStatement(&rec, tiktokStatementRow{tradeType: c.tradeType, otherFeeType: c.otherFeeType})

		if rec.outcome != outcomeHeld || rec.reason != reasonUnmappedType {
			t.Errorf("code %d/%d = %s/%s (%v) — want held unmapped_type", c.tradeType, c.otherFeeType, rec.outcome, rec.reason, rec.settlementType)
		}
	}

	if len(tiktokStatementFileTypes) != len(tiktokStatementCodes) {
		t.Errorf("the table maps %d codes, want exactly the decision's %d", len(tiktokStatementFileTypes), len(tiktokStatementCodes))
	}
}

// THE SAME KIND AS THE FILE: each code books exactly what the reader gives a FILE row of its word — the table holds
// words, never kinds, so the two cannot drift.
func TestTiktokStatementKinds_AgreeWithTheFileReader(t *testing.T) {
	for _, c := range tiktokStatementCodes {
		item := san_excel_readers.TiktokSettlementItem{TransactionType: c.file}

		kind, err := item.SettlementType()
		if err != nil {
			t.Fatalf("the reader does not know %q: %v", c.file, err)
		}

		rec := record{platformType: "x"}
		classifyTiktokStatement(&rec, tiktokStatementRow{tradeType: c.tradeType, otherFeeType: c.otherFeeType})

		if rec.settlementType != settlementTypeEnum[kind] {
			t.Errorf("code %d/%d books %v, a file row of %q books %v", c.tradeType, c.otherFeeType, rec.settlementType, c.file, settlementTypeEnum[kind])
		}
	}
}

// THE DATE LINE BY JAKARTA DAY, both sides: a TikTok file row is dated D (midnight in its stated UTC+7 — as
// tiktokDate reads it); a row synced at 15:00 on D, or at 23:59:59, is the SAME day (BEFORE the file line, and skipped
// from the file once synced); the first second of D+1 is not. Shopee's line stays to the second.
func TestTiktokDateLine_IsDrawnByJakartaDay(t *testing.T) {
	utc7 := time.FixedZone("UTC+7", 7*60*60)
	fileRow := time.Date(2026, 9, 3, 0, 0, 0, 0, utc7).UTC() // as stored, occurred_at
	at := func(clock string) time.Time {
		moment, err := time.ParseInLocation("2006-01-02 15:04:05", clock, san_excel_readers.WIB)
		if err != nil {
			t.Fatal(err)
		}

		return moment.UTC()
	}

	for _, c := range []struct {
		synced string
		same   bool
	}{
		{"2026-09-03 15:00:00", true},
		{"2026-09-03 00:00:00", true},
		{"2026-09-03 23:59:59", true},
		{"2026-09-02 23:59:59", true},
		{"2026-09-04 00:00:00", false},
	} {
		if got := tiktokDateLine.onOrBefore(at(c.synced), fileRow); got != c.same {
			t.Errorf("synced %s against a file row dated 2026-09-03: on or before = %v, want %v", c.synced, got, c.same)
		}
	}

	// The file side: the shop first synced at 15:00 on D — a file row dated D is skipped, one dated D-1 is not.
	synced := at("2026-09-03 15:00:00")
	if !tiktokDateLine.onOrAfter(fileRow, synced) {
		t.Errorf("a file row dated the shop's first synced day is not skipped")
	}

	if tiktokDateLine.onOrAfter(fileRow.AddDate(0, 0, -1), synced) {
		t.Errorf("a file row dated the day before the shop's first sync is skipped")
	}

	// Shopee: to the second.
	if shopeeDateLine.onOrBefore(at("2026-09-03 15:00:01"), at("2026-09-03 15:00:00")) ||
		!shopeeDateLine.onOrBefore(at("2026-09-03 15:00:00"), at("2026-09-03 15:00:00")) {
		t.Errorf("Shopee's line is no longer drawn to the second")
	}

	if got := tiktokDateLine.text(fileRow); got != "2026-09-03" {
		t.Errorf("the TikTok line reads %q, want its Jakarta day 2026-09-03", got)
	}
}
