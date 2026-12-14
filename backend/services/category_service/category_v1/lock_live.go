package category_v1

import (
	"context"
	"fmt"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/pdcgo/warehouse_revamp/backend/services/category_service/category_service_models"
)

// LockLive reports whether a product may be filed on a category — it exists and is not deleted — and HOLDS that answer
// until the caller's transaction ends (a-category-holding-products-is-not-deleted, backlog #318). product_service asks it
// through the composition root's seam (cmd/app_development/product_categories.go), inside its own create or edit, on
// that write's transaction.
//
// The hold is the category row `FOR KEY SHARE`, and CategoryDelete takes the same row `FOR UPDATE` before it counts
// anything (lockForDelete), so a product write and a delete of its category serialise either way round:
//
//	product write first   the delete waits for it, then counts its product — refused (the category holds products)
//	delete first          the write waits for it, then reads the category deleted — refused here
//
// KEY SHARE conflicts with nothing else a category write takes — a rename or a move is FOR NO KEY UPDATE — so a product
// save never waits on a rename, and two saves on one category never wait on each other. An id that is no category
// answers false.
func LockLive(ctx context.Context, db *gorm.DB, categoryID uint64) (bool, error) {
	var ids []uint64

	err := db.WithContext(ctx).
		Model(&category_service_models.Category{}).
		Clauses(clause.Locking{Strength: "KEY SHARE"}).
		Where("id = ? AND deleted = ?", categoryID, false).
		Limit(1).
		Pluck("id", &ids).
		Error
	if err != nil {
		return false, fmt.Errorf("lock category %d: %w", categoryID, err)
	}

	return len(ids) > 0, nil
}

// holdParent is the parent check of CategoryCreate and of a CategoryUpdate that MOVES a category (backlog #319): the
// parent must be a live category, and it is HELD that way — its row `FOR KEY SHARE` — until the caller's transaction
// ends. CategoryDelete takes the same row `FOR UPDATE` before it counts its sub-categories (lockForDelete), so a
// sub-category added or moved under a parent at the same moment as the parent's delete serialises with it either way
// round, as a product write does with LockLive:
//
//	create / move first   the delete waits for it, then counts the new sub-category — refused (it has sub-categories)
//	delete first          the create / move waits for it, then reads the parent deleted — refused here
//
// The row is read by id alone, so a waiter re-reads the version the delete committed and can tell a deleted parent
// (errParentDeleted — FailedPrecondition: it was a category, and is gone) from an id that is no category at all
// (errParentMissing — InvalidArgument, as before). KEY SHARE waits on nothing but a delete: a rename or a move of the
// parent itself takes FOR NO KEY UPDATE, and two sub-categories added under one parent never wait on each other.
func holdParent(tx *gorm.DB, parentID uint64) error {
	var deleted []bool

	err := tx.
		Model(&category_service_models.Category{}).
		Clauses(clause.Locking{Strength: "KEY SHARE"}).
		Where("id = ?", parentID).
		Limit(1).
		Pluck("deleted", &deleted).
		Error
	if err != nil {
		return err
	}

	if len(deleted) == 0 {
		return errParentMissing
	}

	if deleted[0] {
		return errParentDeleted
	}

	return nil
}

// lockForDelete is CategoryDelete's first read: whether the category is active, under `FOR UPDATE` — the lock LockLive's
// and holdParent's KEY SHARE wait on, and wait for. Taken BEFORE the sub-category and product counts, so a product write
// or a sub-category create / move still in flight on this category has committed (and is counted) by the time they
// run: under READ COMMITTED every later statement of the delete reads what committed while it waited.
func lockForDelete(tx *gorm.DB, categoryID uint64) (bool, error) {
	var ids []uint64

	err := tx.
		Model(&category_service_models.Category{}).
		Clauses(clause.Locking{Strength: "UPDATE"}).
		Where("id = ? AND deleted = ?", categoryID, false).
		Limit(1).
		Pluck("id", &ids).
		Error

	return len(ids) > 0, err
}
