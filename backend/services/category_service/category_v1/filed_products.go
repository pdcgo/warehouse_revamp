package category_v1

import (
	"context"
	"errors"

	"gorm.io/gorm"
)

// FiledProducts is how a delete asks whether live products are still filed on a category
// (a-category-holding-products-is-not-deleted) — an interface THIS service owns, in its own terms: category_service never
// imports product_service, and the composition root (cmd/app_development/category_filed_products.go) is the whole
// dependency between them.
//
// It takes the CALLER'S TRANSACTION, so the count is read inside the delete, beside its sub-category check: a product
// committed since the Kategori page read its figures meets the refusal, as a sub-category added elsewhere does.
type FiledProducts interface {
	// LiveProductsFiled is how many live (not archived) products — every team's — are filed directly on the category.
	LiveProductsFiled(ctx context.Context, tx *gorm.DB, categoryID uint64) (int64, error)
}

// errNoFiledProducts is a service built without its FiledProducts reader: it cannot tell whether a category is empty,
// so it deletes none.
var errNoFiledProducts = errors.New("the products filed on this category cannot be checked — try again later")
