package category_v1_test

import (
	"context"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	category_v1 "github.com/pdcgo/warehouse_revamp/backend/services/category_service/category_v1"
)

// Soft delete: the category drops out of the list, and its name becomes reusable.
func TestCategoryDelete_SoftDeletesAndFreesName(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := insertCategory(t, db, "Temporary", nil)

	_, err := svc.CategoryDelete(context.Background(), connect.NewRequest(&categoryv1.CategoryDeleteRequest{
		CategoryId: id,
	}))
	if err != nil {
		t.Fatalf("CategoryDelete: %v", err)
	}

	list, err := svc.CategoryList(context.Background(), connect.NewRequest(&categoryv1.CategoryListRequest{}))
	if err != nil {
		t.Fatalf("CategoryList: %v", err)
	}
	if len(list.Msg.GetCategories()) != 0 {
		t.Fatalf("deleted category still listed (%d)", len(list.Msg.GetCategories()))
	}

	// Name is free again after the soft delete.
	_, err = svc.CategoryCreate(context.Background(), connect.NewRequest(&categoryv1.CategoryCreateRequest{
		Name: "Temporary",
	}))
	if err != nil {
		t.Fatalf("recreate with freed name: %v", err)
	}
}

// A category with active children cannot be deleted — that would orphan them.
func TestCategoryDelete_WithChildrenRejected(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	parent := insertCategory(t, db, "Parent", nil)
	insertCategory(t, db, "Child", &parent)

	_, err := svc.CategoryDelete(context.Background(), connect.NewRequest(&categoryv1.CategoryDeleteRequest{
		CategoryId: parent,
	}))
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("delete-with-children code = %v, want FailedPrecondition", connect.CodeOf(err))
	}

	children := refusalOf(t, err).GetHasChildren()
	if children.GetCategoryId() != parent || children.GetChildren() != 1 {
		t.Fatalf("refusal %v, want has_children naming category %d and 1 sub-category", refusalOf(t, err), parent)
	}
}

func TestCategoryDelete_UnknownIsNotFound(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	_, err := svc.CategoryDelete(context.Background(), connect.NewRequest(&categoryv1.CategoryDeleteRequest{
		CategoryId: 9999,
	}))
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("code = %v, want NotFound", connect.CodeOf(err))
	}

	if refusalOf(t, err).GetCategoryNotFound() == nil {
		t.Fatalf("refusal %v, want category_not_found", refusalOf(t, err))
	}
}

// stillListed reports whether the category is still in the tree — a refused delete leaves it there.
func stillListed(t *testing.T, svc *category_v1.Service, id uint64) bool {
	t.Helper()

	list, err := svc.CategoryList(context.Background(), connect.NewRequest(&categoryv1.CategoryListRequest{}))
	if err != nil {
		t.Fatalf("CategoryList: %v", err)
	}

	for _, c := range list.Msg.GetCategories() {
		if c.GetId() == id {
			return true
		}
	}

	return false
}

// A CATEGORY STILL HOLDING LIVE PRODUCTS IS NOT DELETED (a-category-holding-products-is-not-deleted): FailedPrecondition,
// naming how many, and the category stays in the tree. The reader is asked once, for that category.
func TestCategoryDelete_HoldingLiveProductsRefused(t *testing.T) {
	db := san_testdb.DB(t)

	leaf := insertCategory(t, db, "Keripik", nil)

	var asked []*gorm.DB
	svc := category_v1.NewService(db, filedProducts{live: map[uint64]int64{leaf: 3}, asked: &asked})

	_, err := svc.CategoryDelete(context.Background(), connect.NewRequest(&categoryv1.CategoryDeleteRequest{
		CategoryId: leaf,
	}))
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("code = %v, want FailedPrecondition (%v)", connect.CodeOf(err), err)
	}

	holds := refusalOf(t, err).GetHasProducts()
	if holds.GetCategoryId() != leaf || holds.GetProducts() != 3 {
		t.Fatalf("refusal %v, want has_products naming category %d and 3 products", refusalOf(t, err), leaf)
	}

	if !strings.Contains(err.Error(), "still holds products (3)") {
		t.Fatalf("refusal = %q, want it to name the 3 products", err.Error())
	}

	if len(asked) != 1 || asked[0] == nil {
		t.Fatalf("the filed-products reader was asked %d times, want once on the delete's db", len(asked))
	}

	if !stillListed(t, svc, leaf) {
		t.Fatal("a refused delete removed the category anyway")
	}
}

// An EMPTY category — no live product on it (archived ones are not counted by the reader) — still deletes.
func TestCategoryDelete_NoLiveProductsDeletes(t *testing.T) {
	db := san_testdb.DB(t)

	leaf := insertCategory(t, db, "Kosong", nil)
	other := insertCategory(t, db, "Penuh", nil)
	svc := category_v1.NewService(db, filedProducts{live: map[uint64]int64{other: 5}})

	_, err := svc.CategoryDelete(context.Background(), connect.NewRequest(&categoryv1.CategoryDeleteRequest{
		CategoryId: leaf,
	}))
	if err != nil {
		t.Fatalf("CategoryDelete of an empty category: %v", err)
	}

	if stillListed(t, svc, leaf) {
		t.Fatal("the empty category is still listed after its delete")
	}
}

// BOTH REASONS — sub-categories win: the refusal names them, and product_service is not even asked.
func TestCategoryDelete_SubCategoriesWinOverProducts(t *testing.T) {
	db := san_testdb.DB(t)

	parent := insertCategory(t, db, "Makanan", nil)
	insertCategory(t, db, "Snack", &parent)

	var asked []*gorm.DB
	svc := category_v1.NewService(db, filedProducts{live: map[uint64]int64{parent: 8}, asked: &asked})

	_, err := svc.CategoryDelete(context.Background(), connect.NewRequest(&categoryv1.CategoryDeleteRequest{
		CategoryId: parent,
	}))
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("code = %v, want FailedPrecondition", connect.CodeOf(err))
	}

	if !strings.Contains(err.Error(), "sub-categories") {
		t.Fatalf("refusal = %q, want the sub-categories named first", err.Error())
	}

	if len(asked) != 0 {
		t.Fatalf("the filed-products reader was asked %d times after the sub-categories already refused", len(asked))
	}
}

// A service built without its reader cannot tell an empty category from a full one, so it deletes none.
func TestCategoryDelete_NoReaderRefusesEveryDelete(t *testing.T) {
	db := san_testdb.DB(t)

	leaf := insertCategory(t, db, "Tanpa Pembaca", nil)
	svc := category_v1.NewService(db, nil)

	_, err := svc.CategoryDelete(context.Background(), connect.NewRequest(&categoryv1.CategoryDeleteRequest{
		CategoryId: leaf,
	}))
	if connect.CodeOf(err) != connect.CodeUnavailable {
		t.Fatalf("code = %v, want Unavailable", connect.CodeOf(err))
	}

	if !stillListed(t, svc, leaf) {
		t.Fatal("a delete with no reader removed the category")
	}
}
