package product_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_service_models"
)

// #138 — a warehouse must be able to name the box on its own shelf, even when the box belongs to
// somebody else's catalogue. That is the whole reason this RPC exists: a selling team's restock puts
// its product on a warehouse's rack, so "what is on this rack" reads ids the warehouse does not own.
func TestProductByIds_ResolvesAcrossTeams(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	mine := insertProduct(t, db, 2, "A-1", "Alpha")
	theirs := insertProduct(t, db, 3, "B-1", "Beta")

	// The caller is team 2 and gets team 3's product back — team_id authorizes, it does not filter.
	resp, err := svc.ProductByIds(context.Background(), connect.NewRequest(&productv1.ProductByIdsRequest{
		TeamId: 2,
		Filter: &productv1.ProductByIdsFilter{Ids: []uint64{mine, theirs}},
	}))
	if err != nil {
		t.Fatalf("ProductByIds: %v", err)
	}

	byID := byIdsRows(resp.Msg.GetItems())

	if len(byID) != 2 {
		t.Fatalf("resolved %d products, want 2: %+v", len(byID), resp.Msg.GetItems())
	}

	// Each carries its OWNING team, which is how a caller can tell whose goods it is holding.
	if got := byID[theirs].GetTeamId(); got != 3 {
		t.Fatalf("another team's product came back with team_id %d, want 3", got)
	}
	if got := byID[theirs].GetName(); got != "Beta" {
		t.Fatalf("name = %q, want Beta", got)
	}
}

// An id that resolves to nothing is ABSENT, not an error: a caller holding a stock row for a product
// that has since gone is asking a reasonable question, and failing the whole lookup would blank a rack
// over one dead id.
func TestProductByIds_UnknownIdIsAbsentNotAnError(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	real := insertProduct(t, db, 2, "A-1", "Alpha")

	resp, err := svc.ProductByIds(context.Background(), connect.NewRequest(&productv1.ProductByIdsRequest{
		TeamId: 2,
		Filter: &productv1.ProductByIdsFilter{Ids: []uint64{real, 999999}},
	}))
	if err != nil {
		t.Fatalf("an unknown id must not fail the lookup: %v", err)
	}

	rows := byIdsRows(resp.Msg.GetItems())
	if len(rows) != 1 || rows[real] == nil {
		t.Fatalf("want just the real product, got %+v", resp.Msg.GetItems())
	}
}

// Stock outlives a catalogue entry: a shelf can hold a product someone deleted from the catalogue, and
// the rack page must still be able to name it rather than show a blank. `deleted` rides the wire so a
// caller that cares can tell.
func TestProductByIds_ResolvesADeletedProduct(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := insertProduct(t, db, 2, "A-1", "Alpha")

	_, err := svc.ProductArchive(context.Background(), connect.NewRequest(&productv1.ProductArchiveRequest{
		TeamId: 2, ProductId: id,
	}))
	if err != nil {
		t.Fatalf("delete: %v", err)
	}

	resp, err := svc.ProductByIds(context.Background(), connect.NewRequest(&productv1.ProductByIdsRequest{
		TeamId: 2,
		Filter: &productv1.ProductByIdsFilter{Ids: []uint64{id}},
	}))
	if err != nil {
		t.Fatalf("ProductByIds: %v", err)
	}

	rows := byIdsRows(resp.Msg.GetItems())
	if len(rows) != 1 {
		t.Fatalf("a deleted product must still resolve — stock outlives the catalogue entry, got %+v",
			resp.Msg.GetItems())
	}
	if !rows[id].GetArchived() {
		t.Fatal("a deleted product must come back marked deleted, so a caller can tell")
	}
}

// THE PRODUCT'S OWN RISET SWITCH ON ITS ROW (a-research-team-marks-its-research-products): the by-ids PRODUCT row answers
// the mark as stored, both ways — the discover detail derives its badges from it with the owning team's marks, so a row
// that read false for a marked product would hide its Riset badge, and one that read true for every product would invent
// it. The row mapper is the one every row read shares (ProductList, ProductDiscover, ProductByIds).
func TestProductByIds_TheRowCarriesTheResearchMark(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	marked := insertProduct(t, db, 3, "R-1", "Riset")
	plain := insertProduct(t, db, 3, "R-2", "Biasa")

	err := db.
		Model(&product_service_models.Product{}).
		Where("id = ?", marked).
		Update("research", true).
		Error
	if err != nil {
		t.Fatalf("mark the product: %v", err)
	}

	resp, err := svc.ProductByIds(context.Background(), connect.NewRequest(&productv1.ProductByIdsRequest{
		TeamId: 2,
		Filter: &productv1.ProductByIdsFilter{Ids: []uint64{marked, plain}},
	}))
	if err != nil {
		t.Fatalf("ProductByIds: %v", err)
	}

	rows := byIdsRows(resp.Msg.GetItems())
	if len(rows) != 2 {
		t.Fatalf("resolved %d products, want 2: %+v", len(rows), resp.Msg.GetItems())
	}
	if !rows[marked].GetResearch() {
		t.Error("the marked product's row reads research false — want true, as stored")
	}
	if rows[plain].GetResearch() {
		t.Error("the unmarked product's row reads research true — want false, as stored")
	}
}
