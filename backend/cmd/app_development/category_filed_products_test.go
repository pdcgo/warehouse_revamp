package main

import (
	"context"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/category_service/category_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
)

// A CATEGORY HOLDING PRODUCTS IS NOT DELETED, THROUGH THE REAL WIRING (a-category-holding-products-is-not-deleted):
// CategoryDelete asks product_service's own table through categoryFiledProducts, inside its transaction, on one database.
// The Kategori page reads the same set (ProductCategoryCounts), so what the page draws as Hapus off is what the server
// refuses — and a product filed after the page read meets the refusal.

const cfpTeam uint64 = 9_317_101

// cfpCategory adds an active top-level category straight into category_service's table.
func cfpCategory(t *testing.T, db *gorm.DB, name string) uint64 {
	t.Helper()

	var id uint64

	err := db.Raw(`INSERT INTO categories (name) VALUES (?) RETURNING id`, name).Scan(&id).Error
	if err != nil {
		t.Fatalf("category %s: %v", name, err)
	}

	return id
}

// cfpFile files a product of the test team under a category, archived or not.
func cfpFile(t *testing.T, db *gorm.DB, code string, categoryID uint64, archived bool) {
	t.Helper()

	id := insertCatalogue(t, db, cfpTeam, code, code, archived)

	err := db.Exec(`UPDATE products SET category_id = ? WHERE id = ?`, categoryID, id).Error
	if err != nil {
		t.Fatalf("file %s: %v", code, err)
	}
}

func cfpDelete(db *gorm.DB, categoryID uint64) error {
	_, err := category_v1.NewService(db, NewCategoryFiledProducts()).CategoryDelete(
		context.Background(),
		connect.NewRequest(&categoryv1.CategoryDeleteRequest{CategoryId: categoryID}),
	)

	return err
}

// cfpDeleted reads the category's own flag — the delete is soft.
func cfpDeleted(t *testing.T, db *gorm.DB, categoryID uint64) bool {
	t.Helper()

	var deleted bool

	err := db.Raw(`SELECT deleted FROM categories WHERE id = ?`, categoryID).Scan(&deleted).Error
	if err != nil {
		t.Fatalf("read category %d: %v", categoryID, err)
	}

	return deleted
}

func TestCategoryFiledProducts_TheDeleteFollowsTheLiveProducts(t *testing.T) {
	db := san_testdb.DB(t)

	live := cfpCategory(t, db, "CFP Isi")
	cfpFile(t, db, "CFP-LIVE-1", live, false)
	cfpFile(t, db, "CFP-LIVE-2", live, true)

	archivedOnly := cfpCategory(t, db, "CFP Arsip")
	cfpFile(t, db, "CFP-ARC-1", archivedOnly, true)

	empty := cfpCategory(t, db, "CFP Kosong")

	err := cfpDelete(db, live)
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("a live product: code = %v, want FailedPrecondition (%v)", connect.CodeOf(err), err)
	}

	if cfpDeleted(t, db, live) {
		t.Fatal("a live product: the refused category was deleted anyway")
	}

	err = cfpDelete(db, archivedOnly)
	if err != nil {
		t.Fatalf("only archived products: CategoryDelete = %v, want it deleted", err)
	}

	if !cfpDeleted(t, db, archivedOnly) {
		t.Fatal("only archived products: the category is not deleted")
	}

	err = cfpDelete(db, empty)
	if err != nil {
		t.Fatalf("no products: CategoryDelete = %v, want it deleted", err)
	}

	if !cfpDeleted(t, db, empty) {
		t.Fatal("no products: the category is not deleted")
	}
}

// A PRODUCT FILED BETWEEN THE PAGE'S READ AND THE DELETE: the page's count (ProductCategoryCounts) had none on the
// category, so its Hapus was on — the delete, sent after a product was filed there, is refused, and the category stays.
func TestCategoryFiledProducts_AProductFiledSinceThePageReadIsRefused(t *testing.T) {
	db := san_testdb.DB(t)
	ctx := context.Background()

	leaf := cfpCategory(t, db, "CFP Baru Terisi")

	counts, err := product_v1.NewService(db, nil, nil, nil, nil, nil).ProductCategoryCounts(
		ctx,
		connect.NewRequest(&productv1.ProductCategoryCountsRequest{}),
	)
	if err != nil {
		t.Fatalf("ProductCategoryCounts: %v", err)
	}

	for _, c := range counts.Msg.GetCounts() {
		if c.GetCategoryId() == leaf {
			t.Fatalf("the page read %d products on a category that holds none yet", c.GetProducts())
		}
	}

	// Somebody files a product there while the page still shows Hapus on.
	cfpFile(t, db, "CFP-SINCE-1", leaf, false)

	err = cfpDelete(db, leaf)
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("code = %v, want FailedPrecondition (%v)", connect.CodeOf(err), err)
	}

	if cfpDeleted(t, db, leaf) {
		t.Fatal("the category was deleted with a product filed on it")
	}
}
