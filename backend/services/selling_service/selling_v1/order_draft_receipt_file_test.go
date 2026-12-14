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

// THE DRAFT CARRIES THE LABEL FILE (san_warehouse_extension_decision.md#the-panel-uploads-the-label-file, owner A,
// 2026-12-09): `order_drafts.receipt_document_id` + its two labels (selling 00062), the order's own shape. OrderDraftPush
// and OrderDraftUpdate take an optional `OrderReceipt receipt` under the resi's rules (#300) — absent keeps the draft's,
// set overwrites, an empty `document_id` clears (its labels with it), a person's edit marks it touched and later pushes
// leave it; OrderDraft (Detail, List) and OrderDraftRefItem (ByExternalRefs) carry it. Not verified, as
// OrderCreateRequest.receipt is not.

// The label the side panel uploads in these tests, and a later one.
var (
	panelLabel = &sellingv1.OrderReceipt{DocumentId: "doc-label-1", Filename: "label-SHP-100.pdf", MimeType: "application/pdf"}
	laterLabel = &sellingv1.OrderReceipt{DocumentId: "doc-label-2", Filename: "label-baru.jpg", MimeType: "image/jpeg"}
)

// storedLabel reads the three columns themselves, so a write that only reached the response's copy fails here.
func storedLabel(t *testing.T, db *gorm.DB, draftID uint64) [3]string {
	t.Helper()

	var rows []selling_service_models.OrderDraft

	err := db.
		Select("receipt_document_id", "receipt_filename", "receipt_mime_type").
		Where("id = ?", draftID).
		Find(&rows).
		Error
	if err != nil {
		t.Fatalf("read order_drafts' label file: %v", err)
	}

	if len(rows) != 1 {
		t.Fatalf("draft %d: %d rows, want 1", draftID, len(rows))
	}

	return [3]string{rows[0].ReceiptDocumentID, rows[0].ReceiptFilename, rows[0].ReceiptMimeType}
}

func labelOf(r *sellingv1.OrderReceipt) [3]string {
	return [3]string{r.GetDocumentId(), r.GetFilename(), r.GetMimeType()}
}

var noLabel = [3]string{"", "", ""}

// labelScrape is the app's push carrying the label it uploaded; nil = the push sent no file this time (absent).
func labelScrape(label *sellingv1.OrderReceipt) *sellingv1.OrderDraftPushRequest {
	msg := scrape()
	msg.Receipt = label

	return msg
}

// A new draft takes the file the panel uploaded, as sent; a push with none makes a draft with none — and so does a sent
// file with no document id, whose labels name nothing.
func TestOrderDraftPush_ANewDraftTakesTheLabelFile(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	msg := push(t, svc, 7, labelScrape(panelLabel))
	if !msg.GetCreated() {
		t.Fatal("first push reported created=false")
	}

	if got := labelOf(msg.GetDraft().GetReceipt()); got != labelOf(panelLabel) {
		t.Fatalf("response label = %v, want %v", got, labelOf(panelLabel))
	}

	if got := storedLabel(t, db, msg.GetDraft().GetId()); got != labelOf(panelLabel) {
		t.Fatalf("stored label = %v, want %v", got, labelOf(panelLabel))
	}

	none := scrape()
	none.ExternalId = "SHP-101"

	bare := push(t, svc, 7, none)
	if got := storedLabel(t, db, bare.GetDraft().GetId()); got != noLabel {
		t.Fatalf("a push without a file stored %v, want none", got)
	}

	if bare.GetDraft().GetReceipt() == nil {
		t.Fatal("a draft with no file must still answer a receipt message, its document id empty (the order's shape)")
	}

	orphan := labelScrape(&sellingv1.OrderReceipt{Filename: "x.pdf", MimeType: "application/pdf"})
	orphan.ExternalId = "SHP-102"

	if got := storedLabel(t, db, push(t, svc, 7, orphan).GetDraft().GetId()); got != noLabel {
		t.Fatalf("a file with no document id stored %v, want none — no labels naming nothing", got)
	}
}

// ABSENT KEEPS: the app re-pushes the same order without a file and the file it sent before stays; every other
// untouched field still takes the app's latest reading.
func TestOrderDraftPush_ARepushWithoutAFileKeepsIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	first := push(t, svc, 7, labelScrape(panelLabel))

	again := labelScrape(nil)
	again.CustomerName = "Budi Santoso"

	second := push(t, svc, 7, again)
	if second.GetCreated() || second.GetDraft().GetId() != first.GetDraft().GetId() {
		t.Fatalf("re-push answered draft %d (created %t), want draft %d updated",
			second.GetDraft().GetId(), second.GetCreated(), first.GetDraft().GetId())
	}

	if got := storedLabel(t, db, first.GetDraft().GetId()); got != labelOf(panelLabel) {
		t.Fatalf("a re-push without a file left %v, want the earlier %v kept", got, labelOf(panelLabel))
	}

	if got := labelOf(second.GetDraft().GetReceipt()); got != labelOf(panelLabel) {
		t.Fatalf("re-push response label = %v, want %v", got, labelOf(panelLabel))
	}

	if got := second.GetDraft().GetCustomerName(); got != "Budi Santoso" {
		t.Fatalf("customer = %q — the re-push must still update the other untouched fields", got)
	}
}

// A FILE OVERWRITES (Perbarui Draf replaces the draft's file), and an empty document id clears it, its labels with it.
func TestOrderDraftPush_ARepushWithAFileOverwritesIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := push(t, svc, 7, labelScrape(panelLabel)).GetDraft().GetId()

	msg := push(t, svc, 7, labelScrape(laterLabel))
	if got := storedLabel(t, db, id); got != labelOf(laterLabel) {
		t.Fatalf("stored label = %v after a re-push with a new file, want %v", got, labelOf(laterLabel))
	}

	if got := labelOf(msg.GetDraft().GetReceipt()); got != labelOf(laterLabel) {
		t.Fatalf("response label = %v, want %v", got, labelOf(laterLabel))
	}

	push(t, svc, 7, labelScrape(&sellingv1.OrderReceipt{Filename: "stale.pdf", MimeType: "application/pdf"}))
	if got := storedLabel(t, db, id); got != noLabel {
		t.Fatalf("a re-push with an empty document id left %v, want the file and its labels cleared", got)
	}
}

// THE PUSH YIELDS TO A PERSON: a file a person attached through OrderDraftUpdate is touched, and the panel's next push
// leaves it — and so is a file a person REMOVED: the push does not put it back.
func TestOrderDraftPush_LeavesAFileAPersonAttachedOrRemoved(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := push(t, svc, 7, labelScrape(panelLabel)).GetDraft().GetId()

	updateDraft(t, svc, 7, &sellingv1.OrderDraftUpdateRequest{TeamId: 2, DraftId: id, Receipt: laterLabel})
	push(t, svc, 7, labelScrape(panelLabel))

	if got := storedLabel(t, db, id); got != labelOf(laterLabel) {
		t.Fatalf("stored label = %v, want the person's %v kept over the panel's re-push", got, labelOf(laterLabel))
	}

	removed := labelScrape(panelLabel)
	removed.ExternalId = "SHP-103"
	other := push(t, svc, 7, removed).GetDraft().GetId()

	updateDraft(t, svc, 7, &sellingv1.OrderDraftUpdateRequest{TeamId: 2, DraftId: other, Receipt: &sellingv1.OrderReceipt{}})
	push(t, svc, 7, removed)

	if got := storedLabel(t, db, other); got != noLabel {
		t.Fatalf("stored label = %v, want none — a file a person removed stays removed", got)
	}
}

// THE PERSON'S EDIT: a set file is written and marked touched; an unset one is neither written nor marked; an empty
// document id removes it (labels too) and still marks it.
func TestOrderDraftUpdate_WritesTheFileAndMarksItTouched(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := push(t, svc, 7, labelScrape(panelLabel)).GetDraft().GetId()

	unset := updateDraft(t, svc, 7, &sellingv1.OrderDraftUpdateRequest{TeamId: 2, DraftId: id, CustomerName: str("Budi S")})
	if got := storedLabel(t, db, id); got != labelOf(panelLabel) {
		t.Fatalf("an edit without a file left %v, want %v kept", got, labelOf(panelLabel))
	}

	if hasTouched(unset, "receipt") {
		t.Fatalf("touched = %v — an edit that sent no file must not claim it", unset.GetTouchedFields())
	}

	set := updateDraft(t, svc, 7, &sellingv1.OrderDraftUpdateRequest{TeamId: 2, DraftId: id, Receipt: laterLabel})
	if got := storedLabel(t, db, id); got != labelOf(laterLabel) {
		t.Fatalf("stored label = %v, want %v", got, labelOf(laterLabel))
	}

	if labelOf(set.GetReceipt()) != labelOf(laterLabel) || !hasTouched(set, "receipt") {
		t.Fatalf("response label = %v, touched = %v — want %v, receipt touched",
			labelOf(set.GetReceipt()), set.GetTouchedFields(), labelOf(laterLabel))
	}

	if hasTouched(set, "receipt_code") {
		t.Fatalf("touched = %v — a file is not the resi; the resi stays the app's", set.GetTouchedFields())
	}

	cleared := updateDraft(t, svc, 7, &sellingv1.OrderDraftUpdateRequest{
		TeamId: 2, DraftId: id, Receipt: &sellingv1.OrderReceipt{Filename: "stale.pdf"},
	})
	if got := storedLabel(t, db, id); got != noLabel {
		t.Fatalf("an edit with an empty document id left %v, want the file and its labels cleared", got)
	}

	if !hasTouched(cleared, "receipt") {
		t.Fatalf("touched = %v — removing the file is an edit too", cleared.GetTouchedFields())
	}
}

// EVERY READ CARRIES IT: OrderDraftDetail and OrderDraftList answer the draft's file, and OrderDraftByExternalRefs puts
// it on the ref item — the panel's mark read; a draft with none reads an empty document id.
func TestOrderDraftReads_CarryTheLabelFile(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	withFile := push(t, svc, 7, labelScrape(panelLabel)).GetDraft().GetId()

	bare := scrape()
	bare.ExternalId = "SHP-102"
	without := push(t, svc, 7, bare).GetDraft().GetId()

	detail, err := draftDetail(t, svc, 7, 2, withFile)
	if err != nil {
		t.Fatalf("OrderDraftDetail: %v", err)
	}

	if got := labelOf(detail.GetReceipt()); got != labelOf(panelLabel) {
		t.Fatalf("detail label = %v, want %v", got, labelOf(panelLabel))
	}

	listed := map[uint64][3]string{}

	for _, row := range draftRows(listDrafts(t, svc, 7, 2, "")) {
		listed[row.GetId()] = labelOf(row.GetReceipt())
	}

	if listed[withFile] != labelOf(panelLabel) {
		t.Fatalf("list label of draft %d = %v, want %v (listed %v)", withFile, listed[withFile], labelOf(panelLabel), listed)
	}

	if got, ok := listed[without]; !ok || got != noLabel {
		t.Fatalf("list label of draft %d = %v (listed %t), want none", without, got, ok)
	}

	resp, err := svc.OrderDraftByExternalRefs(asUser(7), connect.NewRequest(&sellingv1.OrderDraftByExternalRefsRequest{
		TeamId: 2,
		Filter: &sellingv1.OrderDraftByExternalRefsFilter{Refs: []string{"SHP-100", "SHP-102"}},
	}))
	if err != nil {
		t.Fatalf("OrderDraftByExternalRefs: %v", err)
	}

	refLabel := func(ref string, id uint64) *sellingv1.OrderReceipt {
		list := resp.Msg.GetItems()[ref]
		if list == nil || len(list.GetItems()) != 1 {
			t.Fatalf("%s: no answer", ref)
		}

		item := list.GetItems()[0].GetDraftRef().GetMapData()[id]
		if item == nil {
			t.Fatalf("%s: draft %d not answered", ref, id)
		}

		return item.GetReceipt()
	}

	if got := labelOf(refLabel("SHP-100", withFile)); got != labelOf(panelLabel) {
		t.Fatalf("ByExternalRefs label = %v, want %v", got, labelOf(panelLabel))
	}

	none := refLabel("SHP-102", without)
	if none == nil || labelOf(none) != noLabel {
		t.Fatalf("ByExternalRefs label of a draft with none = %v, want a message with an empty document id", none)
	}
}

// THE ORDER'S BOUNDS (OrderReceipt: document id ≤ 64, filename ≤ 255, mime type ≤ 128) hold on both writes, at
// validation — the interceptor, before the handler.
func TestOrderDraftLabelFile_IsBoundedLikeTheOrders(t *testing.T) {
	v, err := protovalidate.New()
	if err != nil {
		t.Fatalf("protovalidate.New: %v", err)
	}

	fits := &sellingv1.OrderReceipt{DocumentId: strings.Repeat("d", 64), Filename: strings.Repeat("f", 255), MimeType: "application/pdf"}
	long := &sellingv1.OrderReceipt{DocumentId: "doc-1", Filename: strings.Repeat("f", 256), MimeType: "application/pdf"}

	updateOf := func(r *sellingv1.OrderReceipt) *sellingv1.OrderDraftUpdateRequest {
		return &sellingv1.OrderDraftUpdateRequest{TeamId: 2, DraftId: 1, Receipt: r}
	}

	err = v.Validate(labelScrape(fits))
	if err != nil {
		t.Fatalf("a file at the order's bounds must pass a push: %v", err)
	}

	err = v.Validate(updateOf(fits))
	if err != nil {
		t.Fatalf("a file at the order's bounds must pass an edit: %v", err)
	}

	err = v.Validate(labelScrape(long))
	if err == nil {
		t.Error("a 256-character filename must be refused on a push")
	}

	err = v.Validate(updateOf(long))
	if err == nil {
		t.Error("a 256-character filename must be refused on an edit")
	}
}
