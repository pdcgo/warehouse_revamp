package product_v1

import (
	"context"
	"fmt"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_service_models"
)

// LiveProductsFiled counts every team's LIVE products filed directly on one category — what category_service asks
// before it deletes a category (a-category-holding-products-is-not-deleted): a category that still holds one cannot be
// deleted. It is the same set the Kategori page's own count reads (ProductCategoryCounts) — an archived product is out of
// it, so an archived product never holds a delete — and the same index, products_category_idx.
//
// A plain function over product_service's own table, on the CALLER'S db: the composition root
// (cmd/app_development/category_filed_products.go) hands it CategoryDelete's transaction, so the count is read inside
// the delete. It is not an RPC — nothing but a category delete asks it.
func LiveProductsFiled(ctx context.Context, db *gorm.DB, categoryID uint64) (int64, error) {
	var filed int64

	err := db.WithContext(ctx).
		Model(&product_service_models.Product{}).
		Where("category_id = ?", categoryID).
		Where("archived = ?", false).
		Count(&filed).
		Error
	if err != nil {
		return 0, fmt.Errorf("live products filed on category %d: %w", categoryID, err)
	}

	return filed, nil
}
