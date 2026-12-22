package main

import (
	"context"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
)

// A PRODUCT IS NEVER FILED ON A DELETED CATEGORY, THROUGH THE REAL WIRING (a-category-holding-products-is-not-deleted,
// backlog #318): product_service's create and category move ask category_service's own table through productCategoryTree
// (product_categories.go), on one database — the form opened before a category was deleted and saved after it. The race
// with a delete running at the same second is category_delete_race_test.go's (-tags raceaudit).

func pclService(db *gorm.DB) *product_v1.Service {
	return product_v1.NewService(db, nil, rpTeamCodes{}, nil, NewProductCategoryTree(db), nil)
}

func pclCreate(db *gorm.DB, part string, categoryID uint64) (*productv1.Product, error) {
	resp, err := pclService(db).ProductCreate(context.Background(), connect.NewRequest(&productv1.ProductCreateRequest{
		TeamId: cfpTeam, ProductCodePart: part, Name: part, CategoryId: categoryID,
	}))
	if err != nil {
		return nil, err
	}

	return resp.Msg.GetProduct(), nil
}

// pclGone fails unless err is the refusal the form recognises: FailedPrecondition, its ProductServiceError detail
// (category_deleted) naming the category.
func pclGone(t *testing.T, what string, err error, categoryID uint64) {
	t.Helper()

	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("%s = %v, want FailedPrecondition", what, err)
	}

	connectErr, ok := err.(*connect.Error)
	if !ok {
		t.Fatalf("%s = %T, want a *connect.Error", what, err)
	}

	for _, d := range connectErr.Details() {
		msg, valueErr := d.Value()
		if valueErr != nil {
			continue
		}

		typed, isTyped := msg.(*productv1.ProductServiceError)
		if isTyped && typed.GetCategoryDeleted() != nil && typed.GetCategoryDeleted().GetCategoryId() == categoryID {
			return
		}
	}

	t.Fatalf("%s = %v, want a ProductServiceError.category_deleted detail naming category %d", what, err, categoryID)
}

func TestProductCategoryTree_AProductIsFiledOnlyOnALiveCategory(t *testing.T) {
	db := san_testdb.DB(t)

	live := cfpCategory(t, db, "PCL Hidup")
	gone := cfpCategory(t, db, "PCL Dihapus")

	// Deleted through the real CategoryDelete while it was empty — the form below was opened before that.
	err := cfpDelete(db, gone)
	if err != nil {
		t.Fatalf("delete the empty category: %v", err)
	}

	t.Run("a create on a deleted category is refused", func(t *testing.T) {
		_, err := pclCreate(db, "PCL-GONE", gone)
		pclGone(t, "ProductCreate on a deleted category", err, gone)

		var filed int64

		err = db.Raw(`SELECT COUNT(*) FROM products WHERE category_id = ?`, gone).Scan(&filed).Error
		if err != nil || filed != 0 {
			t.Fatalf("products on the deleted category = %d (%v), want none", filed, err)
		}
	})

	t.Run("a create on a category that never existed is refused", func(t *testing.T) {
		_, err := pclCreate(db, "PCL-NONE", 987_654_321)
		pclGone(t, "ProductCreate on no category", err, 987_654_321)
	})

	t.Run("a create on a live category is filed, and a move to the deleted one refused", func(t *testing.T) {
		p, err := pclCreate(db, "PCL-LIVE", live)
		if err != nil {
			t.Fatalf("ProductCreate on a live category: %v", err)
		}

		if p.GetCategoryId() != live {
			t.Fatalf("category = %d, want %d", p.GetCategoryId(), live)
		}

		_, err = pclService(db).ProductUpdate(context.Background(), connect.NewRequest(&productv1.ProductUpdateRequest{
			TeamId: cfpTeam, ProductId: p.GetId(), CategoryId: proto.Uint64(gone),
		}))
		pclGone(t, "ProductUpdate moving it to a deleted category", err, gone)

		// Its own category is not a move: the form always sends it, and the name still saves.
		resp, err := pclService(db).ProductUpdate(context.Background(), connect.NewRequest(&productv1.ProductUpdateRequest{
			TeamId: cfpTeam, ProductId: p.GetId(), Name: proto.String("PCL Live, renamed"), CategoryId: proto.Uint64(live),
		}))
		if err != nil {
			t.Fatalf("ProductUpdate keeping its category: %v", err)
		}

		if resp.Msg.GetProduct().GetCategoryId() != live || resp.Msg.GetProduct().GetName() != "PCL Live, renamed" {
			t.Fatalf("after the edit: %+v, want the name saved on category %d", resp.Msg.GetProduct(), live)
		}
	})
}
