package category_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/category_service/category_service_models"
)

// CategoryDelete soft-deletes a category (`deleted = true`), which also frees its name for reuse
// under the same parent. It REFUSES (FailedPrecondition) to delete a category that still has active
// children rather than silently orphaning them — reparent or delete them first — and, after that,
// one that still has live products filed on it (a-category-holding-products-is-not-deleted): its
// products would read no category on Kategori while Discover's branch filter still counted them.
// The products are product_service's, asked through FiledProducts inside this transaction; an
// archived product does not hold the delete. Sub-categories are checked first, as the page's hint
// names them first.
//
// The category row is taken FOR UPDATE before either count (lockForDelete, backlog #318): a product write filing onto
// this category holds the row FOR KEY SHARE (LockLive), so a save in flight is waited for and then counted, and a save
// arriving during the delete waits and then finds the category deleted — the two can no longer both pass. A
// sub-category created or moved under this category holds the same row the same way (holdParent, backlog #319), so the
// sub-category count cannot miss one either.
func (s *Service) CategoryDelete(
	ctx context.Context,
	req *connect.Request[categoryv1.CategoryDeleteRequest],
) (*connect.Response[categoryv1.CategoryDeleteResponse], error) {
	categoryID := req.Msg.GetCategoryId()

	if s.products == nil {
		return nil, connect.NewError(connect.CodeUnavailable, errNoFiledProducts)
	}

	// How many live sub-categories and products the category has — set inside the transaction, said in the refusal.
	var children, filed int64

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		exists, err := lockForDelete(tx, categoryID)
		if err != nil {
			return err
		}

		if !exists {
			return errCategoryMissing
		}

		err = tx.
			Model(&category_service_models.Category{}).
			Where("parent_id = ? AND deleted = ?", categoryID, false).
			Count(&children).
			Error
		if err != nil {
			return err
		}

		if children > 0 {
			return errHasChildren
		}

		filed, err = s.products.LiveProductsFiled(ctx, tx, categoryID)
		if err != nil {
			return err
		}

		if filed > 0 {
			return errHasProducts
		}

		return tx.
			Model(&category_service_models.Category{}).
			Where("id = ?", categoryID).
			Updates(withUpdatedAt(map[string]any{"deleted": true})).
			Error
	})
	if err != nil {
		switch {
		case errors.Is(err, errCategoryMissing):
			return nil, categoryNotFound()
		case errors.Is(err, errHasChildren):
			return nil, categoryHasChildren(categoryID, children)
		case errors.Is(err, errHasProducts):
			return nil, categoryHasProducts(categoryID, filed)
		}

		return nil, dbError(err)
	}

	return connect.NewResponse(&categoryv1.CategoryDeleteResponse{}), nil
}
