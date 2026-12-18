package stock_v1

import (
	"context"

	"gorm.io/gorm"
)

// ProductHasHistory answers, for product_service's Delete, whether stock_service ever held a product
// (a-used-product-is-archived-never-deleted). Every restock writes the product's statement, and none is ever removed.
//
// A plain function over stock_service's own table, not an RPC: the composition root calls it (HARD RULE 3).
func ProductHasHistory(ctx context.Context, db *gorm.DB, productID uint64) (bool, error) {
	var used bool

	err := db.WithContext(ctx).
		Raw(`SELECT EXISTS (SELECT 1 FROM stock_sku_statements WHERE sku_id = ?)`, productID).
		Scan(&used).Error

	return used, err
}
