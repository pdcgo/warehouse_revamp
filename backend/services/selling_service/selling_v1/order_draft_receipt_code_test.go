package selling_v1_test

import (
	"strings"
	"testing"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect"
	"gorm.io/gorm"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// THE DRAFT CARRIES THE RESI (san_warehouse_extension_decision.md#its-parts-talk-through-connectrpc-service-worker, the
// 2026-12-08 line, owner A): `order_drafts.receipt_code` (selling 00061). OrderDraftPush and OrderDraftUpdate take an
// `optional receipt_code` — unset leaves the draft's resi, a value overwrites it — trimmed and up to 64 characters, the
// order's own rule; OrderDraft (Detail, List) and OrderDraftRefItem (ByExternalRefs) carry it.

// storedResi reads the column itself, so a write that only reached the response's copy of the draft fails here.
func storedResi(t *testing.T, db *gorm.DB, draftID uint64) string {
	t.Helper()

	var codes []string

	err := db.
		Model(&selling_service_models.OrderDraft{}).
		Where("id = ?", draftID).
		Pluck("receipt_code", &codes).
		Error
	if err != nil {
		t.Fatalf("read order_drafts.receipt_code: %v", err)
	}

	if len(codes) != 1 {
		t.Fatalf("draft %d: %d rows, want 1", draftID, len(codes))
	}

	return codes[0]
}

// resiScrape is the app's push carrying the resi it read; nil = the app read none this time (the field absent).
func resiScrape(resi *string) *sellingv1.OrderDraftPushRequest {
	msg := scrape()
	msg.ReceiptCode = resi

	return msg
}

// A new draft takes the resi the app read, trimmed — spaces around a copied number are no part of it; a push with no
// resi makes a draft with none.
func TestOrderDraftPush_ANewDraftTakesTheResiTrimmed(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	msg := push(t, svc, 7, resiScrape(str("  JX0123456789  ")))
	if !msg.GetCreated() {
		t.Fatal("first push reported created=false")
	}

	if got := msg.GetDraft().GetReceiptCode(); got != "JX0123456789" {
		t.Fatalf("response resi = %q, want the trimmed JX0123456789", got)
	}

	if got := storedResi(t, db, msg.GetDraft().GetId()); got != "JX0123456789" {
		t.Fatalf("stored resi = %q, want JX0123456789", got)
	}

	none := scrape()
	none.ExternalId = "SHP-101"

	bare := push(t, svc, 7, none)
	if got := storedResi(t, db, bare.GetDraft().GetId()); got != "" {
		t.Fatalf("a push without a resi stored %q, want none", got)
	}
}

// ABSENT KEEPS (owner A: *"absent leaves the draft's value"*): the app re-pushes the same order without a resi — it read
// none this time — and the resi it sent before stays. Every other untouched field still takes the app's latest reading.
func TestOrderDraftPush_ARepushWithoutAResiKeepsIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	first := push(t, svc, 7, resiScrape(str("JX0123456789")))

	again := resiScrape(nil)
	again.CustomerName = "Budi Santoso"

	second := push(t, svc, 7, again)
	if second.GetCreated() {
		t.Fatal("the re-push made a second draft")
	}

	if second.GetDraft().GetId() != first.GetDraft().GetId() {
		t.Fatalf("re-push answered draft %d, want %d", second.GetDraft().GetId(), first.GetDraft().GetId())
	}

	if got := storedResi(t, db, first.GetDraft().GetId()); got != "JX0123456789" {
		t.Fatalf("a re-push without a resi left %q, want the earlier JX0123456789 kept", got)
	}

	if got := second.GetDraft().GetReceiptCode(); got != "JX0123456789" {
		t.Fatalf("re-push response resi = %q, want JX0123456789", got)
	}

	if got := second.GetDraft().GetCustomerName(); got != "Budi Santoso" {
		t.Fatalf("customer = %q — the re-push must still update the other untouched fields", got)
	}
}

// A VALUE OVERWRITES: a resi Shopee assigned later replaces the old one, trimmed; "" (or spaces alone) clears it.
func TestOrderDraftPush_ARepushWithAResiOverwritesIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := push(t, svc, 7, resiScrape(str("JX0123456789"))).GetDraft().GetId()

	msg := push(t, svc, 7, resiScrape(str(" SPXID0099887766 ")))
	if got := storedResi(t, db, id); got != "SPXID0099887766" {
		t.Fatalf("stored resi = %q after a re-push with a new one, want SPXID0099887766", got)
	}

	if got := msg.GetDraft().GetReceiptCode(); got != "SPXID0099887766" {
		t.Fatalf("response resi = %q, want SPXID0099887766", got)
	}

	push(t, svc, 7, resiScrape(str("   ")))
	if got := storedResi(t, db, id); got != "" {
		t.Fatalf("a re-push sending spaces alone left %q, want the resi cleared", got)
	}
}

// THE PUSH YIELDS TO A PERSON (the blanks-only merge, docs/services/selling_service/rpc.md): a resi corrected through
// OrderDraftUpdate is touched, and the app's next push leaves it — as it does every field a person edited.
func TestOrderDraftPush_LeavesAResiAPersonCorrected(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := push(t, svc, 7, resiScrape(str("JX0123456789"))).GetDraft().GetId()

	updateDraft(t, svc, 7, &sellingv1.OrderDraftUpdateRequest{TeamId: 2, DraftId: id, ReceiptCode: str("JX0000000001")})

	push(t, svc, 7, resiScrape(str("JX0123456789")))

	if got := storedResi(t, db, id); got != "JX0000000001" {
		t.Fatalf("stored resi = %q, want the person's JX0000000001 kept over the app's re-push", got)
	}
}

// THE PERSON'S EDIT: a set resi is written trimmed and marked touched; an unset one is neither written nor marked; ""
// clears it and still marks it — a person who emptied a wrong resi has claimed the field.
func TestOrderDraftUpdate_WritesTheResiAndMarksItTouched(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := push(t, svc, 7, resiScrape(str("JX0123456789"))).GetDraft().GetId()

	unset := updateDraft(t, svc, 7, &sellingv1.OrderDraftUpdateRequest{TeamId: 2, DraftId: id, CustomerName: str("Budi S")})
	if got := storedResi(t, db, id); got != "JX0123456789" {
		t.Fatalf("an edit without a resi left %q, want JX0123456789 kept", got)
	}

	if hasTouched(unset, "receipt_code") {
		t.Fatalf("touched = %v — an edit that sent no resi must not claim it", unset.GetTouchedFields())
	}

	set := updateDraft(t, svc, 7, &sellingv1.OrderDraftUpdateRequest{TeamId: 2, DraftId: id, ReceiptCode: str("  JNE-777  ")})
	if got := storedResi(t, db, id); got != "JNE-777" {
		t.Fatalf("stored resi = %q, want the trimmed JNE-777", got)
	}

	if set.GetReceiptCode() != "JNE-777" || !hasTouched(set, "receipt_code") {
		t.Fatalf("response resi = %q, touched = %v — want JNE-777, receipt_code touched",
			set.GetReceiptCode(), set.GetTouchedFields())
	}

	cleared := updateDraft(t, svc, 7, &sellingv1.OrderDraftUpdateRequest{TeamId: 2, DraftId: id, ReceiptCode: str("")})
	if got := storedResi(t, db, id); got != "" {
		t.Fatalf("an edit sending \"\" left %q, want the resi cleared", got)
	}

	if !hasTouched(cleared, "receipt_code") {
		t.Fatalf("touched = %v — clearing the resi is an edit too", cleared.GetTouchedFields())
	}
}

func hasTouched(d *sellingv1.OrderDraft, field string) bool {
	for _, name := range d.GetTouchedFields() {
		if name == field {
			return true
		}
	}

	return false
}

// EVERY READ CARRIES IT: OrderDraftDetail and OrderDraftList answer the draft's resi, and OrderDraftByExternalRefs puts
// it on the ref item — a draft with none reads "".
func TestOrderDraftReads_CarryTheResi(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	withResi := push(t, svc, 7, resiScrape(str("JX0123456789"))).GetDraft().GetId()

	bare := scrape()
	bare.ExternalId = "SHP-102"
	without := push(t, svc, 7, bare).GetDraft().GetId()

	detail, err := draftDetail(t, svc, 7, 2, withResi)
	if err != nil {
		t.Fatalf("OrderDraftDetail: %v", err)
	}

	if detail.GetReceiptCode() != "JX0123456789" {
		t.Fatalf("detail resi = %q, want JX0123456789", detail.GetReceiptCode())
	}

	listed := map[uint64]string{}

	for _, row := range draftRows(listDrafts(t, svc, 7, 2, "")) {
		listed[row.GetId()] = row.GetReceiptCode()
	}

	if listed[withResi] != "JX0123456789" {
		t.Fatalf("list resi of draft %d = %q, want JX0123456789 (listed %v)", withResi, listed[withResi], listed)
	}

	if code, ok := listed[without]; !ok || code != "" {
		t.Fatalf("list resi of draft %d = %q (listed %t), want \"\"", without, code, ok)
	}

	resp, err := svc.OrderDraftByExternalRefs(asUser(7), connect.NewRequest(&sellingv1.OrderDraftByExternalRefsRequest{
		TeamId: 2,
		Filter: &sellingv1.OrderDraftByExternalRefsFilter{Refs: []string{"SHP-100", "SHP-102"}},
	}))
	if err != nil {
		t.Fatalf("OrderDraftByExternalRefs: %v", err)
	}

	refResi := func(ref string, id uint64) string {
		list := resp.Msg.GetItems()[ref]
		if list == nil || len(list.GetItems()) != 1 {
			t.Fatalf("%s: no answer", ref)
		}

		item := list.GetItems()[0].GetDraftRef().GetMapData()[id]
		if item == nil {
			t.Fatalf("%s: draft %d not answered", ref, id)
		}

		return item.GetReceiptCode()
	}

	if got := refResi("SHP-100", withResi); got != "JX0123456789" {
		t.Fatalf("ByExternalRefs resi = %q, want JX0123456789", got)
	}

	if got := refResi("SHP-102", without); got != "" {
		t.Fatalf("ByExternalRefs resi of a draft with none = %q, want \"\"", got)
	}
}

// THE ORDER'S LENGTH RULE (OrderCreateRequest.receipt_code, max 64): both writes refuse a longer resi at validation —
// the interceptor, before the handler — and take 64.
func TestOrderDraftResi_IsBoundedLikeTheOrders(t *testing.T) {
	v, err := protovalidate.New()
	if err != nil {
		t.Fatalf("protovalidate.New: %v", err)
	}

	fits := strings.Repeat("J", 64)
	long := strings.Repeat("J", 65)

	pushOf := func(resi string) *sellingv1.OrderDraftPushRequest { return resiScrape(&resi) }
	updateOf := func(resi string) *sellingv1.OrderDraftUpdateRequest {
		return &sellingv1.OrderDraftUpdateRequest{TeamId: 2, DraftId: 1, ReceiptCode: &resi}
	}

	err = v.Validate(pushOf(fits))
	if err != nil {
		t.Fatalf("a 64-character resi must pass a push: %v", err)
	}

	err = v.Validate(updateOf(fits))
	if err != nil {
		t.Fatalf("a 64-character resi must pass an edit: %v", err)
	}

	err = v.Validate(pushOf(long))
	if err == nil {
		t.Error("a 65-character resi must be refused on a push")
	}

	err = v.Validate(updateOf(long))
	if err == nil {
		t.Error("a 65-character resi must be refused on an edit")
	}
}
