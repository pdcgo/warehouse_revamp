package selling_v1_test

import (
	"os"
	"strings"
	"testing"

	"buf.build/go/protovalidate"
	"gorm.io/gorm"

	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// A DRAFT CARRIES ITS MARKETPLACE (san_warehouse_extension_decision.md#an-extension-draft-carries-its-marketplace, owner,
// 2026-12-11): `order_drafts.marketplace` (selling 00063) — the shops table's codes, '' = not known. OrderDraftPush
// takes the Marketplace enum (UNSPECIFIED = not sent, defined_only): a new draft takes what was sent, a re-push writes
// it only when sent — the resi's presence rule (#300) — and never marks it touched (the tab's fact, not a person's
// edit; OrderDraftUpdate does not take it). OrderDraft — Push, Detail and List — answers it.

// storedMarketplace reads the column itself, so a write that only reached the response's copy of the draft fails here.
func storedMarketplace(t *testing.T, db *gorm.DB, draftID uint64) string {
	t.Helper()

	var codes []string

	err := db.
		Model(&selling_service_models.OrderDraft{}).
		Where("id = ?", draftID).
		Pluck("marketplace", &codes).
		Error
	if err != nil {
		t.Fatalf("read order_drafts.marketplace: %v", err)
	}

	if len(codes) != 1 {
		t.Fatalf("draft %d: %d rows, want 1", draftID, len(codes))
	}

	return codes[0]
}

// marketplaceScrape is the app's push from a tab of this marketplace; UNSPECIFIED = an app that sends none.
func marketplaceScrape(m marketplacev1.Marketplace) *sellingv1.OrderDraftPushRequest {
	msg := scrape()
	msg.Marketplace = m

	return msg
}

// A NEW DRAFT takes the marketplace the panel sent — TikTok Shop's tab stores 'tiktok', the shops table's own code; a
// push that sends none makes a draft with none (an empty code).
func TestOrderDraftPush_ANewDraftTakesTheMarketplaceSent(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	msg := push(t, svc, 7, marketplaceScrape(marketplacev1.Marketplace_MARKETPLACE_TIKTOK))
	if !msg.GetCreated() {
		t.Fatal("first push reported created=false")
	}

	if got := msg.GetDraft().GetMarketplace(); got != marketplacev1.Marketplace_MARKETPLACE_TIKTOK {
		t.Fatalf("response marketplace = %v, want TIKTOK", got)
	}

	if got := storedMarketplace(t, db, msg.GetDraft().GetId()); got != "tiktok" {
		t.Fatalf("stored marketplace = %q, want the shops table's code tiktok", got)
	}

	none := marketplaceScrape(marketplacev1.Marketplace_MARKETPLACE_UNSPECIFIED)
	none.ExternalId = "SHP-101"

	bare := push(t, svc, 7, none)
	if got := storedMarketplace(t, db, bare.GetDraft().GetId()); got != "" {
		t.Fatalf("a push without a marketplace stored %q, want none", got)
	}

	if got := bare.GetDraft().GetMarketplace(); got != marketplacev1.Marketplace_MARKETPLACE_UNSPECIFIED {
		t.Fatalf("response marketplace of a draft with none = %v, want UNSPECIFIED", got)
	}
}

// NOT SENT KEEPS (the resi's rule, #300): a re-push from an app that sends no marketplace leaves the draft's, while the
// other untouched fields still take the app's latest reading.
func TestOrderDraftPush_ARepushWithoutAMarketplaceKeepsIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	first := push(t, svc, 7, marketplaceScrape(marketplacev1.Marketplace_MARKETPLACE_SHOPEE))

	again := marketplaceScrape(marketplacev1.Marketplace_MARKETPLACE_UNSPECIFIED)
	again.CustomerName = "Budi Santoso"

	second := push(t, svc, 7, again)
	if second.GetCreated() || second.GetDraft().GetId() != first.GetDraft().GetId() {
		t.Fatalf("the re-push answered draft %d (created %t), want %d updated",
			second.GetDraft().GetId(), second.GetCreated(), first.GetDraft().GetId())
	}

	if got := storedMarketplace(t, db, first.GetDraft().GetId()); got != "shopee" {
		t.Fatalf("a re-push without a marketplace left %q, want the earlier shopee kept", got)
	}

	if got := second.GetDraft().GetMarketplace(); got != marketplacev1.Marketplace_MARKETPLACE_SHOPEE {
		t.Fatalf("re-push response marketplace = %v, want SHOPEE", got)
	}

	if got := second.GetDraft().GetCustomerName(); got != "Budi Santoso" {
		t.Fatalf("customer = %q — the re-push must still update the other untouched fields", got)
	}
}

// SENT WRITES, and is never a person's: a re-push from the other marketplace's tab overwrites it, nothing marks it
// touched — and a person's edit of the draft (OrderDraftUpdate, which does not take the marketplace) neither changes
// it nor stops the next push writing it.
func TestOrderDraftPush_ARepushWithAMarketplaceWritesItUntouched(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := push(t, svc, 7, marketplaceScrape(marketplacev1.Marketplace_MARKETPLACE_SHOPEE)).GetDraft().GetId()

	msg := push(t, svc, 7, marketplaceScrape(marketplacev1.Marketplace_MARKETPLACE_TIKTOK))
	if got := storedMarketplace(t, db, id); got != "tiktok" {
		t.Fatalf("stored marketplace = %q after a re-push from TikTok Shop, want tiktok", got)
	}

	if hasTouched(msg.GetDraft(), "marketplace") {
		t.Fatalf("touched = %v — the push never marks the marketplace", msg.GetDraft().GetTouchedFields())
	}

	edited := updateDraft(t, svc, 7, &sellingv1.OrderDraftUpdateRequest{TeamId: 2, DraftId: id, CustomerName: str("Budi S")})
	if edited.GetMarketplace() != marketplacev1.Marketplace_MARKETPLACE_TIKTOK || storedMarketplace(t, db, id) != "tiktok" {
		t.Fatalf("after a person's edit the marketplace reads %v (stored %q), want TIKTOK kept",
			edited.GetMarketplace(), storedMarketplace(t, db, id))
	}

	if hasTouched(edited, "marketplace") {
		t.Fatalf("touched = %v — a person's edit never claims the marketplace", edited.GetTouchedFields())
	}

	push(t, svc, 7, marketplaceScrape(marketplacev1.Marketplace_MARKETPLACE_SHOPEE))
	if got := storedMarketplace(t, db, id); got != "shopee" {
		t.Fatalf("stored marketplace = %q after the next push from Shopee, want shopee", got)
	}
}

// EVERY READ CARRIES IT: OrderDraftDetail and OrderDraftList answer the draft's marketplace — a draft with none reads
// UNSPECIFIED.
func TestOrderDraftReads_CarryTheMarketplace(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	tiktok := push(t, svc, 7, marketplaceScrape(marketplacev1.Marketplace_MARKETPLACE_TIKTOK)).GetDraft().GetId()

	bare := scrape()
	bare.ExternalId = "SHP-102"
	without := push(t, svc, 7, bare).GetDraft().GetId()

	detail, err := draftDetail(t, svc, 7, 2, tiktok)
	if err != nil {
		t.Fatalf("OrderDraftDetail: %v", err)
	}

	if detail.GetMarketplace() != marketplacev1.Marketplace_MARKETPLACE_TIKTOK {
		t.Fatalf("detail marketplace = %v, want TIKTOK", detail.GetMarketplace())
	}

	listed := map[uint64]marketplacev1.Marketplace{}

	for _, row := range draftRows(listDrafts(t, svc, 7, 2, "")) {
		listed[row.GetId()] = row.GetMarketplace()
	}

	if listed[tiktok] != marketplacev1.Marketplace_MARKETPLACE_TIKTOK {
		t.Fatalf("list marketplace of draft %d = %v, want TIKTOK (listed %v)", tiktok, listed[tiktok], listed)
	}

	if m, ok := listed[without]; !ok || m != marketplacev1.Marketplace_MARKETPLACE_UNSPECIFIED {
		t.Fatalf("list marketplace of draft %d = %v (listed %t), want UNSPECIFIED", without, m, ok)
	}
}

// DEFINED ONLY: a value the enum does not name is refused at validation — the interceptor, before the handler — so no
// code outside the shops table's ever reaches the column.
func TestOrderDraftPush_RefusesAnUndefinedMarketplace(t *testing.T) {
	v, err := protovalidate.New()
	if err != nil {
		t.Fatalf("protovalidate.New: %v", err)
	}

	err = v.Validate(marketplaceScrape(marketplacev1.Marketplace_MARKETPLACE_TIKTOK))
	if err != nil {
		t.Fatalf("TIKTOK must pass a push: %v", err)
	}

	err = v.Validate(marketplaceScrape(marketplacev1.Marketplace(99)))
	if err == nil {
		t.Error("an undefined marketplace (99) must be refused on a push")
	}
}

// THE MIGRATION'S FILL (selling 00063, run for real inside this test's transaction — its Down first, so the drafts are
// the old shape, then its Up, then its Down again): every draft that names a shop takes that shop's marketplace; a
// draft with no shop, or whose shop is gone, stays empty. The Down drops the column. All of it rolls back with the test.
func TestOrderDraftMarketplaceMigration_FillsFromTheShop(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	shopee := insertShop(t, db, 2, "Toko Draf Shopee", "DRAF-SHP", "shopee")
	tiktok := insertShop(t, db, 2, "Toko Draf TikTok", "DRAF-TTK", "tiktok")

	pushRef := func(ref string) uint64 {
		msg := scrape()
		msg.ExternalId = ref

		return push(t, svc, 7, msg).GetDraft().GetId()
	}

	onShopee := pushRef("MIG63-SHOPEE")
	onTiktok := pushRef("MIG63-TIKTOK")
	noShop := pushRef("MIG63-NOSHOP")
	goneShop := pushRef("MIG63-GONE")

	setShop := func(draftID, shopID uint64) {
		err := db.Exec("UPDATE order_drafts SET shop_id = ? WHERE id = ?", shopID, draftID).Error
		if err != nil {
			t.Fatalf("point draft %d at shop %d: %v", draftID, shopID, err)
		}
	}

	setShop(onShopee, shopee)
	setShop(onTiktok, tiktok)
	setShop(goneShop, 9_900_063)

	up, down := marketplaceMigration(t)

	err := db.Exec(down).Error
	if err != nil {
		t.Fatalf("run the migration's Down: %v", err)
	}

	if hasDraftColumn(t, db, "marketplace") {
		t.Fatal("order_drafts.marketplace still there after the Down")
	}

	err = db.Exec(up).Error
	if err != nil {
		t.Fatalf("run the migration's Up: %v", err)
	}

	want := map[uint64]string{onShopee: "shopee", onTiktok: "tiktok", noShop: "", goneShop: ""}
	for id, code := range want {
		if got := storedMarketplace(t, db, id); got != code {
			t.Errorf("draft %d reads %q after the Up, want %q", id, got, code)
		}
	}

	err = db.Exec(down).Error
	if err != nil {
		t.Fatalf("run the migration's Down again: %v", err)
	}

	if hasDraftColumn(t, db, "marketplace") {
		t.Fatal("order_drafts.marketplace still there after the second Down")
	}

	err = db.Exec(up).Error
	if err != nil {
		t.Fatalf("run the migration's Up again: %v", err)
	}
}

func marketplaceMigration(t *testing.T) (string, string) {
	t.Helper()

	raw, err := os.ReadFile("../db_migrations/00063_order_draft_marketplace.sql")
	if err != nil {
		t.Fatalf("the migration: %v", err)
	}

	parts := strings.SplitN(string(raw), "-- +goose Down", 2)
	if len(parts) != 2 {
		t.Fatal("the migration has no Down")
	}

	return parts[0], parts[1]
}

func hasDraftColumn(t *testing.T, db *gorm.DB, column string) bool {
	t.Helper()

	var n int64

	err := db.
		Raw(`SELECT COUNT(*) FROM information_schema.columns
			WHERE table_schema = current_schema() AND table_name = 'order_drafts' AND column_name = ?`, column).
		Scan(&n).
		Error
	if err != nil {
		t.Fatalf("read order_drafts' columns: %v", err)
	}

	return n == 1
}
