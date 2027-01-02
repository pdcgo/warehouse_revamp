package sideload

import (
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/config"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/old_model"
	"github.com/wargasipil/san_btree"
	"gorm.io/gorm"
)

// ProductCategoriesSQL is an old product's category path: the categories it is filed under, top level first. A var
// only so a test can point it at scratch tables.
var ProductCategoriesSQL = `select
	c.level,
	c.name,
	c.parent_id is null as top_level
from product_category pc
join categories c on c.id = pc.category_id
where
	pc.product_id = ?
order by c.level`

type ProductCategorySideload interface {
	GetByProductID(id uint) ([]*old_model.ProductCategory, error)
}

type productCategorySideload struct {
	db    *gorm.DB
	index *san_btree.Index[uint, []*old_model.ProductCategory]
}

// GetByProductID implements [ProductCategorySideload]: the index on disk first; on a miss, the old database's path,
// put into the index so the next call (this run or a later one) reads it from disk. A product filed under no category
// has an empty path, and that is put in the index too: it is the old database's answer, not a miss.
func (p *productCategorySideload) GetByProductID(id uint) ([]*old_model.ProductCategory, error) {
	path, found, err := p.index.Get(id)
	if err != nil {
		return nil, err
	}

	if found {
		return path, nil
	}

	path = []*old_model.ProductCategory{}

	err = p.db.Raw(ProductCategoriesSQL, id).Scan(&path).Error
	if err != nil {
		return nil, err
	}

	err = p.index.Put(id, path)
	if err != nil {
		return nil, err
	}

	return path, nil
}

// NewProductCategorySideload opens the index; the cleanup closes it at the end of the run.
func NewProductCategorySideload(cfg *config.Config, migrationDB *database.MigrationDatabase) (ProductCategorySideload, func(), error) {
	index, err := san_btree.NewIndex[uint, []*old_model.ProductCategory](cfg.Cache.SideloadFile("product_category"))
	if err != nil {
		return nil, nil, err
	}

	return &productCategorySideload{
		db:    migrationDB.Old(),
		index: index,
	}, func() { _ = index.Close() }, nil
}
