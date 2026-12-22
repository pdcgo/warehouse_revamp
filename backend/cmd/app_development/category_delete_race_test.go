//go:build raceaudit

// Concurrency audit for CategoryDelete's products check (the audit-sql skill,
// a-category-holding-products-is-not-deleted) — two transactions in a written-down order, through the real wiring:
// category_service's delete asks product_service's table inside its own transaction, and product_service's create asks
// category_service's row inside its own (backlog #318).
//
//	go test -tags raceaudit -p 1 -count=1 -run 'TestInterleave_CategoryDelete' -v ./backend/cmd/app_development/
//
// The finding is audits/services/category_service/concurrency/CategoryDelete.md.
package main

import (
	"context"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/services/category_service/category_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
)

// raceCategoryWorld seeds ONE committed top-level category and removes it — and every product the test files under it —
// afterwards. No table is wiped: the harness is given none, and cleans only what this test wrote.
func raceCategoryWorld(t *testing.T, name string) (*san_race.Harness, uint64) {
	t.Helper()

	h := san_race.New(t)
	db := h.DB()

	var id uint64

	err := db.Raw(`INSERT INTO categories (name) VALUES (?) RETURNING id`, name).Scan(&id).Error
	if err != nil {
		t.Fatalf("category %s: %v", name, err)
	}

	t.Cleanup(func() {
		db.Exec(`DELETE FROM products WHERE category_id = ? AND team_id = ?`, id, cfpTeam)
		db.Exec(`DELETE FROM categories WHERE id = ?`, id)
	})

	return h, id
}

// raceFile files a product on the category through the REAL ProductCreate on the step's transaction — product_service
// asking category_service's row through the composition root's seam (productCategoryTree.LockLive), as the server does.
func raceFile(categoryID uint64, part string) func(tx *gorm.DB) error {
	return func(tx *gorm.DB) error {
		_, err := product_v1.NewService(tx, nil, rpTeamCodes{}, nil, NewProductCategoryTree(tx), nil).ProductCreate(
			context.Background(),
			connect.NewRequest(&productv1.ProductCreateRequest{
				TeamId: cfpTeam, ProductCodePart: part, Name: part, CategoryId: categoryID,
			}),
		)

		return err
	}
}

func raceDelete(categoryID uint64) func(tx *gorm.DB) error {
	return func(tx *gorm.DB) error {
		_, err := category_v1.NewService(tx, NewCategoryFiledProducts()).CategoryDelete(
			context.Background(),
			connect.NewRequest(&categoryv1.CategoryDeleteRequest{CategoryId: categoryID}),
		)

		return err
	}
}

type raceOutcome struct {
	Deleted bool
	Live    int64
}

func raceRead(t *testing.T, db *gorm.DB, categoryID uint64) raceOutcome {
	t.Helper()

	var out raceOutcome

	err := db.Raw(`SELECT c.deleted,
       (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND NOT p.archived) AS live
FROM categories c WHERE c.id = ?`, categoryID).Scan(&out).Error
	if err != nil {
		t.Fatalf("read the outcome: %v", err)
	}

	return out
}

// raceCategoryGone fails unless err is the product write's refusal — FailedPrecondition with a ProductServiceError
// detail (category_deleted) naming the category.
func raceCategoryGone(t *testing.T, err error, categoryID uint64) {
	t.Helper()

	if code := connect.CodeOf(err); code != connect.CodeFailedPrecondition {
		t.Fatalf("ProductCreate = %v, want FailedPrecondition", err)
	}

	connectErr, ok := err.(*connect.Error)
	if !ok {
		t.Fatalf("ProductCreate = %T, want a *connect.Error", err)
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

	t.Fatalf("ProductCreate = %v, want a ProductServiceError.category_deleted detail naming category %d", err, categoryID)
}

// SAFE: a product COMMITTED before the delete reads its count is seen — the delete is refused and the category stays.
// This is the case the page cannot see (filed since its read), and the one the server's check exists for.
func TestInterleave_CategoryDelete_ProductCommittedFirstIsRefused(t *testing.T) {
	h, cat := raceCategoryWorld(t, "Race Kategori Terisi")

	s := h.Interleave(t,
		san_race.Do("A", "file a product on it", raceFile(cat, "RACE-CAT-FIRST")),
		san_race.Commit("A"),
		san_race.Do("B", "CategoryDelete", raceDelete(cat)),
		san_race.Commit("B"),
	)
	s.Report(t)

	if err := s.Get("file a product on it").Err; err != nil {
		t.Fatalf("ProductCreate on a live category: %v", err)
	}

	if code := connect.CodeOf(s.Get("CategoryDelete").Err); code != connect.CodeFailedPrecondition {
		t.Fatalf("CategoryDelete after a committed product: code = %v, want FailedPrecondition", code)
	}

	got := raceRead(t, h.DB(), cat)
	if got.Deleted || got.Live != 1 {
		t.Fatalf("outcome = %+v, want the category kept with its 1 live product", got)
	}
}

// FIXED (backlog #318) — the audit's finding, flipped: a product filed in a transaction still IN FLIGHT holds the
// category row FOR KEY SHARE (category_v1.LockLive), so the delete's FOR UPDATE BLOCKS until the product commits, and
// its count — read after the wait, under READ COMMITTED — sees the product: the delete is refused, the category stays.
// Before #318 the delete returned at once and the product landed live on the deleted category.
func TestInterleave_CategoryDelete_AProductInFlightHoldsTheDelete(t *testing.T) {
	h, cat := raceCategoryWorld(t, "Race Kategori Dihapus")

	s := h.Interleave(t,
		san_race.Do("A", "file a product on it (not committed)", raceFile(cat, "RACE-CAT-INFLIGHT")),
		san_race.Block("B", "CategoryDelete", raceDelete(cat)),
		san_race.Commit("A"),
		san_race.Commit("B"),
	)
	s.Report(t)

	if err := s.Get("file a product on it (not committed)").Err; err != nil {
		t.Fatalf("ProductCreate on a live category: %v", err)
	}

	del := s.Get("CategoryDelete")
	if !del.Blocked || !del.Released {
		t.Fatalf("CategoryDelete did not wait for the in-flight product (%+v) — the race is open again", del)
	}

	if code := connect.CodeOf(del.Err); code != connect.CodeFailedPrecondition {
		t.Fatalf("CategoryDelete after the in-flight product committed = %v, want FailedPrecondition", del.Err)
	}

	got := raceRead(t, h.DB(), cat)
	if got.Deleted || got.Live != 1 {
		t.Fatalf("outcome = %+v, want the category kept with its 1 live product", got)
	}
}

// SAFE (backlog #318), the other way round: a delete IN FLIGHT holds the category row FOR UPDATE, so the product write's
// KEY SHARE BLOCKS until the delete commits, and then reads the category deleted — the create is refused with the
// category_deleted detail the form says under Kategori. The category is gone and nothing was filed on it.
func TestInterleave_CategoryDelete_ADeleteInFlightRefusesTheProduct(t *testing.T) {
	h, cat := raceCategoryWorld(t, "Race Kategori Dihapus Dulu")

	s := h.Interleave(t,
		san_race.Do("B", "CategoryDelete (not committed)", raceDelete(cat)),
		san_race.Block("A", "file a product on it", raceFile(cat, "RACE-CAT-LATE")),
		san_race.Commit("B"),
		san_race.Commit("A"),
	)
	s.Report(t)

	if err := s.Get("CategoryDelete (not committed)").Err; err != nil {
		t.Fatalf("CategoryDelete of an empty category: %v", err)
	}

	file := s.Get("file a product on it")
	if !file.Blocked || !file.Released {
		t.Fatalf("ProductCreate did not wait for the in-flight delete (%+v) — the race is open again", file)
	}

	raceCategoryGone(t, file.Err, cat)

	got := raceRead(t, h.DB(), cat)
	if !got.Deleted || got.Live != 0 {
		t.Fatalf("outcome = %+v, want the category deleted with nothing filed on it", got)
	}
}
