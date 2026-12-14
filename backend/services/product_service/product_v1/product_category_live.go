package product_v1

import (
	"context"
	"errors"
	"fmt"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_service_models"
)

// A PRODUCT IS NEVER FILED ON A DELETED CATEGORY (a-category-holding-products-is-not-deleted, backlog #318). A create, or
// an edit that MOVES a product, asks category_service — through CategoryTree.LockLive, on the write's own transaction —
// whether the category is live, and keeps it held until the write commits. CategoryDelete takes the same row FOR UPDATE,
// so the delete's *a category holding products is not deleted* holds under a race too: a save in flight is waited for
// and counted, a save arriving during the delete waits and then meets this refusal. A form opened before the category
// was deleted meets it the same way, minutes later.

// errCategoryGone is the refusal's sentence — FailedPrecondition, carrying a ProductCategoryDeleted detail the form
// recognises, so it can say it under its category field in the person's language.
var errCategoryGone = errors.New("this category was deleted — pick another")

// errNoCategoryCheck is a service built without its category reader: it cannot tell a live category from a deleted one,
// so it files nothing anywhere.
var errNoCategoryCheck = errors.New("the category cannot be checked — try again later")

// fileOnLiveCategory refuses a category that is deleted or never existed, and holds a live one until the transaction
// ends. 0 is no category at all — the request's validation refuses that on the wire, so it is not asked here.
func (s *Service) fileOnLiveCategory(ctx context.Context, tx *gorm.DB, categoryID uint64) error {
	if categoryID == 0 {
		return nil
	}

	if s.categories == nil {
		return connect.NewError(connect.CodeUnavailable, errNoCategoryCheck)
	}

	live, err := s.categories.LockLive(ctx, tx, categoryID)
	if err != nil {
		return err
	}

	if !live {
		return categoryGoneAnswer(categoryID)
	}

	return nil
}

// refileOnLiveCategory is the edit's half: only a MOVE asks. Sending the category the product already has is not a move —
// the form always sends it — so a product left on a category deleted before deletes were refused still saves its name;
// and nothing can be deleting that category now, because the product is already filed on it and the delete counts it.
func (s *Service) refileOnLiveCategory(ctx context.Context, tx *gorm.DB, teamID, productID, categoryID uint64) error {
	var current []uint64

	err := tx.
		Model(&product_service_models.Product{}).
		Where("id = ? AND team_id = ?", productID, teamID).
		Limit(1).
		Pluck("category_id", &current).
		Error
	if err != nil {
		return err
	}

	if len(current) > 0 && current[0] == categoryID {
		return nil
	}

	return s.fileOnLiveCategory(ctx, tx, categoryID)
}

// categoryGoneAnswer is the FailedPrecondition a deleted (or unknown) category answers, its ProductCategoryDeleted detail
// naming the category refused.
func categoryGoneAnswer(categoryID uint64) error {
	out := connect.NewError(connect.CodeFailedPrecondition, fmt.Errorf("%w (category %d)", errCategoryGone, categoryID))

	detail, detailErr := connect.NewErrorDetail(&productv1.ProductCategoryDeleted{CategoryId: categoryID})
	if detailErr == nil {
		out.AddDetail(detail)
	}

	return out
}
