package main

import (
	"context"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/services/category_service/category_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
)

// categoryFiledProducts answers category_service's FiledProducts from product_service's own table, IN-PROCESS: how many
// live products are still filed on a category — CategoryDelete refuses while any are
// (a-category-holding-products-is-not-deleted). category_service declares the interface in its own terms, this adapter
// is the whole dependency between the two, and it calls a DOMAIN function on the delete's own transaction, so the count
// is read inside the delete (the productCategoryTree shape, the other way round).
type categoryFiledProducts struct{}

func NewCategoryFiledProducts() category_v1.FiledProducts {
	return categoryFiledProducts{}
}

func (categoryFiledProducts) LiveProductsFiled(ctx context.Context, tx *gorm.DB, categoryID uint64) (int64, error) {
	return product_v1.LiveProductsFiled(ctx, tx, categoryID)
}
