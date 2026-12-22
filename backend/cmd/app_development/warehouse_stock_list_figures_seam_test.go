package main

import (
	"context"
	"slices"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
)

// THE WAREHOUSE'S PRODUCT LIST IN THE SELLING SHAPE through the REAL reader (backlog #446 phase B —
// the-warehouse-product-pages-take-the-selling-shape): inventory's WarehouseStockList → the composition root's reader →
// product_service's SearchAmong / SearchAmongIDs. Each row carries its product's picture (the picker's does not); the
// owner-team filter narrows in product_service's one statement, AND with the term and the tags; the summary cards sum
// over every match product_service hands back — never the page.
func TestWarehouseStockList_PictureOwnerAndTotalsThroughTheRealReader(t *testing.T) {
	const (
		melati    uint64 = 9_000_060
		sinar     uint64 = 9_000_061
		warehouse uint64 = 9_000_062
		elsewhere uint64 = 9_000_063
		picture          = "https://img.example/e8-kaos.jpg"
	)

	db := san_testdb.DB(t)
	products := product_v1.NewService(db, nil, nil, nil, nil, nil)
	inventory := inventory_v1.NewService(db, nil, nil, nil, nil, NewInventoryProductReader(products), nil, nil, nil, nil)
	ctx := context.Background()

	kaosMelati := insertCatalogue(t, db, melati, "E8-KAOS-01", "Kaos Temuan", false)
	kemeja := insertCatalogue(t, db, melati, "E8-KMJ-01", "Kemeja Lama", false)
	kaosSinar := insertCatalogue(t, db, sinar, "E9-KAOS-01", "Kaos Temuan", false)
	polos := insertCatalogue(t, db, sinar, "E9-POLOS-01", "Kaos Polos", false)
	away := insertCatalogue(t, db, melati, "E8-KAOS-09", "Kaos Cabang", false)

	err := db.Exec(`UPDATE products SET default_image_url = ?, default_image_thumbnail_url = ? WHERE id = ?`,
		picture, picture+"?thumb", kaosMelati).Error
	if err != nil {
		t.Fatalf("picture: %v", err)
	}

	stockHeld(t, inventory, melati, warehouse, kaosMelati, 3)
	stockHeld(t, inventory, melati, warehouse, kemeja, 2)
	stockHeld(t, inventory, sinar, warehouse, kaosSinar, 4)
	stockHeld(t, inventory, sinar, warehouse, polos, 1)
	stockHeld(t, inventory, melati, elsewhere, away, 5)

	// Kaos Polos is emptied: held here, at 0 units and 0 value.
	for _, statement := range []string{
		`UPDATE product_placements SET stock_count = 0 WHERE product_id = ?`,
		`UPDATE batches SET stock_count = 0, stock_valuation = 0 WHERE product_id = ?`,
	} {
		err = db.Exec(statement, polos).Error
		if err != nil {
			t.Fatalf("empty Kaos Polos: %v", err)
		}
	}

	laris := seamTag(t, db, products, melati, kaosMelati, "Laris")

	list := func(filter *inventoryv1.WarehouseStockListFilter, limit uint32, types ...inventoryv1.WarehouseStockListDataType) *inventoryv1.WarehouseStockListResponse {
		t.Helper()

		res, listErr := inventory.WarehouseStockList(ctx, connect.NewRequest(&inventoryv1.WarehouseStockListRequest{
			WarehouseId: warehouse,
			Filter:      filter,
			DataRequest: types,
			Page:        &commonv1.CommonPagination{Page: 1, Limit: limit},
		}))
		if listErr != nil {
			t.Fatalf("WarehouseStockList %v: %v", filter, listErr)
		}

		return res.Msg
	}

	// THE PICTURE on the row; none on the product without one.
	rows := map[uint64]*inventoryv1.WarehouseProductSearchItem{}

	for _, item := range list(&inventoryv1.WarehouseStockListFilter{}, 10).GetItems() {
		if p := item.GetProduct(); p != nil {
			rows = p.GetMapData()
		}
	}

	if p := rows[kaosMelati]; p.GetDefaultImageUrl() != picture || p.GetDefaultImageThumbnailUrl() != picture+"?thumb" {
		t.Fatalf("Melati's Kaos Temuan picture = %q / %q", p.GetDefaultImageUrl(), p.GetDefaultImageThumbnailUrl())
	}

	if rows[kaosSinar].GetDefaultImageUrl() != "" {
		t.Fatalf("Sinar's Kaos Temuan has no picture, reads %q", rows[kaosSinar].GetDefaultImageUrl())
	}

	// ...and none on the picker over the same set.
	picked, err := inventory.WarehouseProductSearch(ctx, connect.NewRequest(&inventoryv1.WarehouseProductSearchRequest{
		WarehouseId: warehouse,
		Filter:      &inventoryv1.WarehouseProductSearchFilter{Q: "kaos"},
		Page:        &commonv1.CommonPagination{Page: 1, Limit: 10},
	}))
	if err != nil {
		t.Fatalf("WarehouseProductSearch: %v", err)
	}

	for _, item := range picked.Msg.GetItems() {
		for id, p := range item.GetProduct().GetMapData() {
			if p.GetDefaultImageUrl() != "" || p.GetDefaultImageThumbnailUrl() != "" {
				t.Fatalf("the picker's %d carries a picture", id)
			}
		}
	}

	totals := inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_TOTALS
	product := inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_PRODUCT

	// THE OWNER FILTER and the totals it narrows — a page of one, so a page's sums would differ.
	cases := []struct {
		name   string
		filter *inventoryv1.WarehouseStockListFilter
		page   []uint64
		want   *inventoryv1.WarehouseStockListTotals
	}{
		{"every team", &inventoryv1.WarehouseStockListFilter{},
			[]uint64{polos}, &inventoryv1.WarehouseStockListTotals{Products: 4, AtZero: 1, Units: 9, Value: 90000}},
		{"Melati", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: melati},
			[]uint64{kaosMelati}, &inventoryv1.WarehouseStockListTotals{Products: 2, Units: 5, Value: 50000}},
		{"Sinar", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: sinar},
			[]uint64{polos}, &inventoryv1.WarehouseStockListTotals{Products: 2, AtZero: 1, Units: 4, Value: 40000}},
		{"Sinar + temuan", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: sinar, Q: "temuan"},
			[]uint64{kaosSinar}, &inventoryv1.WarehouseStockListTotals{Products: 1, Units: 4, Value: 40000}},
		{"Melati + Laris", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: melati, TagIds: []uint64{laris}},
			[]uint64{kaosMelati}, &inventoryv1.WarehouseStockListTotals{Products: 1, Units: 3, Value: 30000}},
		{"Sinar + Laris", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: sinar, TagIds: []uint64{laris}},
			nil, &inventoryv1.WarehouseStockListTotals{}},
	}

	for _, c := range cases {
		res := list(c.filter, 1, product, totals)

		if !slices.Equal(res.GetIds(), c.page) || res.GetPageInfo().GetTotalItems() != c.want.GetProducts() {
			t.Errorf("%s: page %v of %d, want %v of %d", c.name, res.GetIds(), res.GetPageInfo().GetTotalItems(),
				c.page, c.want.GetProducts())
		}

		got := res.GetTotals()
		if got.GetProducts() != c.want.GetProducts() || got.GetAtZero() != c.want.GetAtZero() ||
			got.GetUnits() != c.want.GetUnits() || got.GetValue() != c.want.GetValue() {
			t.Errorf("%s: totals %v, want %v", c.name, got, c.want)
		}
	}
}
