package product_v1_test

import (
	"context"
	"errors"
	"slices"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	product_v1 "github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
)

// A PRODUCT IS NEVER FILED ON A DELETED CATEGORY (a-category-holding-products-is-not-deleted, backlog #318): a create, or
// an edit that MOVES a product, asks the category reader and refuses a deleted (or unknown) category — FailedPrecondition
// carrying ProductServiceError.category_deleted, which the form recognises. The category the product already has is not a move, and
// is not asked. The real reader, its lock and the race with CategoryDelete are cmd/app_development's
// (product_category_live_test.go, category_delete_race_test.go).

const (
	liveCategory uint64 = 31_801
	goneCategory uint64 = 31_802
)

func categoryWorld(t *testing.T) (*gorm.DB, *product_v1.Service, *fakeLiveCategories) {
	t.Helper()

	db := san_testdb.DB(t)
	cats := &fakeLiveCategories{deleted: map[uint64]bool{goneCategory: true}}

	return db, product_v1.NewService(db, history, teamCodes, nil, cats, nil), cats
}

// requireCategoryGone fails unless err is the refusal: FailedPrecondition, its detail naming the category.
func requireCategoryGone(t *testing.T, err error, categoryID uint64) {
	t.Helper()

	if codeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("err = %v, want FailedPrecondition", err)
	}

	var connectErr *connect.Error
	if !errors.As(err, &connectErr) {
		t.Fatalf("err = %T, want a *connect.Error", err)
	}

	for _, d := range connectErr.Details() {
		msg, valueErr := d.Value()
		if valueErr != nil {
			continue
		}

		typed, ok := msg.(*productv1.ProductServiceError)
		if ok {
			gone := typed.GetCategoryDeleted()
			if gone == nil {
				t.Fatalf("detail is %v, want category_deleted", typed)
			}

			if gone.GetCategoryId() != categoryID {
				t.Fatalf("detail names category %d, want %d", gone.GetCategoryId(), categoryID)
			}

			return
		}
	}

	t.Fatalf("err %v carries no ProductServiceError detail", err)
}

func countProducts(t *testing.T, db *gorm.DB, teamID uint64) int64 {
	t.Helper()

	var n int64

	err := db.Raw(`SELECT COUNT(*) FROM products WHERE team_id = ?`, teamID).Scan(&n).Error
	if err != nil {
		t.Fatalf("count products: %v", err)
	}

	return n
}

func categoryOfRow(t *testing.T, db *gorm.DB, id uint64) uint64 {
	t.Helper()

	var category uint64

	err := db.Raw(`SELECT category_id FROM products WHERE id = ?`, id).Scan(&category).Error
	if err != nil {
		t.Fatalf("read product %d: %v", id, err)
	}

	return category
}

func TestProductCreate_ADeletedCategoryIsRefused(t *testing.T) {
	db, svc, cats := categoryWorld(t)
	before := countProducts(t, db, 2)

	_, err := svc.ProductCreate(context.Background(), connect.NewRequest(&productv1.ProductCreateRequest{
		TeamId: 2, ProductCodePart: "GONE-1", Name: "Filed on a deleted category", CategoryId: goneCategory,
	}))
	requireCategoryGone(t, err, goneCategory)

	if after := countProducts(t, db, 2); after != before {
		t.Fatalf("products of team 2 = %d after the refusal, want %d — nothing is created", after, before)
	}

	if !slices.Contains(cats.askedSoFar(), goneCategory) {
		t.Fatalf("asked %v, want the category asked", cats.askedSoFar())
	}
}

func TestProductCreate_ALiveCategoryIsAskedAndFiled(t *testing.T) {
	db, svc, cats := categoryWorld(t)

	resp, err := svc.ProductCreate(context.Background(), connect.NewRequest(&productv1.ProductCreateRequest{
		TeamId: 2, ProductCodePart: "LIVE-1", Name: "Filed on a live category", CategoryId: liveCategory,
	}))
	if err != nil {
		t.Fatalf("ProductCreate: %v", err)
	}

	if got := categoryOfRow(t, db, resp.Msg.GetProduct().GetId()); got != liveCategory {
		t.Fatalf("category = %d, want %d", got, liveCategory)
	}

	if got := cats.askedSoFar(); !slices.Equal(got, []uint64{liveCategory}) {
		t.Fatalf("asked %v, want [%d]", got, liveCategory)
	}
}

// A MOVE to a deleted category is refused, and nothing in the same edit lands — the name sent beside it included.
func TestProductUpdate_AMoveToADeletedCategoryIsRefused(t *testing.T) {
	db, svc, _ := categoryWorld(t)

	id := insertProduct(t, db, 2, "T2-MOVE-1", "Before")
	err := db.Exec(`UPDATE products SET category_id = ? WHERE id = ?`, liveCategory, id).Error
	if err != nil {
		t.Fatalf("file: %v", err)
	}

	_, err = svc.ProductUpdate(context.Background(), connect.NewRequest(&productv1.ProductUpdateRequest{
		TeamId: 2, ProductId: id, Name: proto.String("After"), CategoryId: proto.Uint64(goneCategory),
	}))
	requireCategoryGone(t, err, goneCategory)

	if got := categoryOfRow(t, db, id); got != liveCategory {
		t.Fatalf("category = %d after the refusal, want it kept at %d", got, liveCategory)
	}

	var name string

	err = db.Raw(`SELECT name FROM products WHERE id = ?`, id).Scan(&name).Error
	if err != nil || name != "Before" {
		t.Fatalf("name = %q (%v), want it kept as Before", name, err)
	}
}

// The category the product ALREADY HAS is not a move: a product left on a category deleted before deletes were refused
// still saves its name — the form always sends the category — and the reader is not asked.
func TestProductUpdate_ItsOwnCategoryIsNotAMove(t *testing.T) {
	db, svc, cats := categoryWorld(t)

	id := insertProduct(t, db, 2, "T2-STAY-1", "Before")
	err := db.Exec(`UPDATE products SET category_id = ? WHERE id = ?`, goneCategory, id).Error
	if err != nil {
		t.Fatalf("file: %v", err)
	}

	resp, err := svc.ProductUpdate(context.Background(), connect.NewRequest(&productv1.ProductUpdateRequest{
		TeamId: 2, ProductId: id, Name: proto.String("After"), CategoryId: proto.Uint64(goneCategory),
	}))
	if err != nil {
		t.Fatalf("ProductUpdate keeping its own category: %v", err)
	}

	if resp.Msg.GetProduct().GetName() != "After" {
		t.Fatalf("name = %q, want After", resp.Msg.GetProduct().GetName())
	}

	if got := cats.askedSoFar(); len(got) != 0 {
		t.Fatalf("asked %v, want nothing — the category it has is not a move", got)
	}
}

func TestProductUpdate_AMoveToALiveCategoryIsFiled(t *testing.T) {
	db, svc, cats := categoryWorld(t)

	id := insertProduct(t, db, 2, "T2-MOVE-2", "Moving")

	_, err := svc.ProductUpdate(context.Background(), connect.NewRequest(&productv1.ProductUpdateRequest{
		TeamId: 2, ProductId: id, CategoryId: proto.Uint64(liveCategory),
	}))
	if err != nil {
		t.Fatalf("ProductUpdate: %v", err)
	}

	if got := categoryOfRow(t, db, id); got != liveCategory {
		t.Fatalf("category = %d, want %d", got, liveCategory)
	}

	if got := cats.askedSoFar(); !slices.Equal(got, []uint64{liveCategory}) {
		t.Fatalf("asked %v, want [%d]", got, liveCategory)
	}
}

// Without a category reader nothing can be told live, so nothing is filed anywhere (Unavailable) — an edit that does not
// touch the category still saves.
func TestProductCategory_NoReaderRefusesFiling(t *testing.T) {
	db := san_testdb.DB(t)
	svc := product_v1.NewService(db, history, teamCodes, nil, nil, nil)

	_, err := svc.ProductCreate(context.Background(), connect.NewRequest(&productv1.ProductCreateRequest{
		TeamId: 2, ProductCodePart: "NOREADER-1", Name: "Nowhere", CategoryId: liveCategory,
	}))
	if codeOf(err) != connect.CodeUnavailable {
		t.Fatalf("create without a reader = %v, want Unavailable", err)
	}

	id := insertProduct(t, db, 2, "T2-NOREADER-2", "Before")

	_, err = svc.ProductUpdate(context.Background(), connect.NewRequest(&productv1.ProductUpdateRequest{
		TeamId: 2, ProductId: id, CategoryId: proto.Uint64(liveCategory),
	}))
	if codeOf(err) != connect.CodeUnavailable {
		t.Fatalf("move without a reader = %v, want Unavailable", err)
	}

	_, err = svc.ProductUpdate(context.Background(), connect.NewRequest(&productv1.ProductUpdateRequest{
		TeamId: 2, ProductId: id, Name: proto.String("After"),
	}))
	if err != nil {
		t.Fatalf("an edit leaving the category alone, without a reader: %v", err)
	}
}
