package inventory_v1

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// warehouseStockListMinQ is the shortest term the Stock screen searches, after trimming. Only the screen's search: the
// product PICKER over the same set has no minimum (a-product-picker-needs-no-two-letters).
const warehouseStockListMinQ = 2

var errWarehouseStockListShort = errors.New("type at least 2 characters of a product's name or code, or clear the search")

// WarehouseStockList is the warehouse's PRODUCT LIST (a-warehouses-product-list-is-its-links): every product LINKED to
// THIS warehouse in `warehouse_products` — any team's, at 0 today or not (one only asked for, never received, too),
// archived ones flagged — each with its owner team and its units on hand here, by name, searched by name or product code
// on the server, paged.
//
// Three steps, each over its own rows (HARD RULE 3):
//   - which products this warehouse handles — its links (linkedProductIDs), inventory's: a restock's create and edit,
//     a transfer's create (for the receiver), a return's accept and the data migration link a product; nothing unlinks
//     by itself, so a product emptied to 0 — or a cancelled restock's, never received — stays listed, and can still be
//     found and adjusted. The product PICKER (WarehouseProductSearch, a-warehouse-picks-only-what-it-has-held) keeps the
//     narrower set: what has had a batch here (heldProductIDs);
//   - which of them are on this page — product_service names, searches (or, with no term, lists) and orders them among
//     the linked ids, in-process, so the page, its order and its total come from one statement there — narrowed by the
//     Tag filter (`tag_ids`, ANY of) in that same statement, and each row with its product tags
//     (products-have-their-own-tag-list, its 🔄 *who sees*);
//   - how many of each are here — the placement ledger summed per product, StockList's formula (warehouseOnHand), read
//     for the page's products only. A linked product with no shelf row — never received, or emptied — reads 0.
//
// The warehouse's product list in the selling shape (the-warehouse-product-pages-take-the-selling-shape, backlog #446)
// asks more of the same read: each row's picture (PRODUCT, from the row product_service already reads), the owner-team
// filter (`owner_team_id`, narrowed in product_service's one statement as the tags are), FIGURES — each page row's stock
// value and last count here, the product page's rules (warehouse_held_figures.go) — and TOTALS, the summary cards over
// the WHOLE narrowed list: summed over the warehouse's linked products when nothing narrows, else over every match's id
// product_service hands back (ProductSearch.AllIDs, the page's own narrowing). The default answer stays PRODUCT + STOCK.
//
// A warehouse owns no products, so the old screen — the warehouse team's own catalogue — was always empty for a real
// warehouse. Nothing here is the warehouse's catalogue, and no product name is mirrored into inventory.
func (s *Service) WarehouseStockList(
	ctx context.Context,
	req *connect.Request[inventoryv1.WarehouseStockListRequest],
) (*connect.Response[inventoryv1.WarehouseStockListResponse], error) {
	msg := req.Msg
	warehouseID := msg.GetWarehouseId()
	page := msg.GetPage()
	q := strings.TrimSpace(msg.GetFilter().GetQ())

	// No term lists every product linked here; a term is at least 2 characters — the screen sends none until a second is
	// typed.
	if q != "" && utf8.RuneCountInString(q) < warehouseStockListMinQ {
		return nil, stockSearchTooShort(errWarehouseStockListShort)
	}

	db := s.db.WithContext(ctx)
	filter := msg.GetFilter()
	types := msg.GetDataRequest()
	asksFigures := asksStockListType(types, inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_FIGURES)
	asksTotals := asksStockListType(types, inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_TOTALS)

	// Nothing narrows the list — no term, no tag, no owner: it IS every product linked here, so its totals are summed over
	// the warehouse's links and need no id list from product_service.
	narrows := q != "" || len(filter.GetTagIds()) > 0 || filter.GetOwnerTeamId() > 0

	linked, err := linkedProductIDs(db, warehouseID)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	// *Cetak ulang kode (N)* rides on this read when the screen asks for it (backlog #151) — product_service's count of
	// this warehouse's waits, whatever the search, the tags or the owner narrow.
	waiting, err := s.reprintWaitingFor(ctx, warehouseID, types)
	if err != nil {
		return nil, connect.NewError(connect.CodeUnavailable, fmt.Errorf("count the products waiting for the reprint: %w", err))
	}

	// Nothing is linked here: an empty list, and no question for product_service.
	if len(linked) == 0 {
		items, ids := warehouseStockListItems(warehouseID, stockListPage{}, types)

		out := &inventoryv1.WarehouseStockListResponse{
			Items:          items,
			Ids:            ids,
			PageInfo:       pageInfo(page, 0),
			ReprintWaiting: waiting,
		}
		if asksTotals {
			out.Totals = heldTotalsRow{}.proto(0)
		}

		return connect.NewResponse(out), nil
	}

	found, err := s.products.Search(ctx, warehouseID, ProductSearch{
		ProductIDs:  linked,
		Q:           q,
		TagIDs:      filter.GetTagIds(),
		OwnerTeamID: filter.GetOwnerTeamId(),
		WithTags:    asksProductSlice(types),
		// The totals over a narrowed list need every match, narrowed as the page is; over the whole warehouse, none.
		AllIDs: asksTotals && narrows,
		Offset: pageOffset(page),
		Limit:  int(page.GetLimit()),
	})
	if err != nil {
		return nil, connect.NewError(connect.CodeUnavailable, fmt.Errorf("list the products linked here: %w", err))
	}

	rows := stockListPage{products: found.Products}

	rows.onHand, err = onHandOf(db, warehouseID, found.Products)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	// Each row's stock value and last count here — the product page's rules, for the page's products only.
	if asksFigures {
		ids := matchIDs(found.Products)

		rows.values, err = stockValueOf(db, warehouseID, ids)
		if err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}

		rows.counted, err = lastCountedOf(db, warehouseID, ids)
		if err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
	}

	items, ids := warehouseStockListItems(warehouseID, rows, types)

	out := &inventoryv1.WarehouseStockListResponse{
		Items:          items,
		Ids:            ids,
		PageInfo:       pageInfo(page, found.Total),
		ReprintWaiting: waiting,
	}

	// The summary cards over the WHOLE narrowed list: its size is the page's total; its sums are inventory's.
	if asksTotals {
		var totals heldTotalsRow

		totals, err = heldTotalsOf(db, warehouseID, found.AllIDs, !narrows, found.Total)
		if err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}

		out.Totals = totals.proto(found.Total)
	}

	return connect.NewResponse(out), nil
}

// linkedProductIDs is the warehouse's PRODUCT LIST's set — every product linked to it in `warehouse_products`
// (a-warehouses-product-list-is-its-links), any team's, received or not. Read off the table's (warehouse_id, product_id)
// rows, never the batches: the picker's narrower set, what has had a batch here, is heldProductIDs.
func linkedProductIDs(db *gorm.DB, warehouseID uint64) ([]uint64, error) {
	var ids []uint64

	err := warehouseLinks(db, warehouseID).
		Pluck("product_id", &ids).
		Error

	return ids, err
}

// warehouseLinks is the warehouse's rows of `warehouse_products` — one per product it handles.
func warehouseLinks(db *gorm.DB, warehouseID uint64) *gorm.DB {
	return db.
		Model(&models.WarehouseProduct{}).
		Where("warehouse_id = ?", warehouseID)
}

// reprintWaitingFor is how many products wait for this warehouse's reprint of changed codes — asked of product_service
// only when the read asks for it (WAREHOUSE_STOCK_LIST_DATA_TYPE_REPRINT_WAITING: the warehouse's own Products list),
// else 0 and no question.
func (s *Service) reprintWaitingFor(ctx context.Context, warehouseID uint64, types []inventoryv1.WarehouseStockListDataType) (uint32, error) {
	asked := false

	for _, t := range types {
		if t == inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_REPRINT_WAITING {
			asked = true
		}
	}

	if !asked {
		return 0, nil
	}

	total, err := s.products.ReprintWaitingCount(ctx, warehouseID)
	if err != nil {
		return 0, err
	}

	return uint32(total), nil
}

// onHandOf is the units on hand here of the page's products, by product id — warehouseOnHand narrowed to them. A product
// with no shelf row is absent, and reads 0.
func onHandOf(db *gorm.DB, warehouseID uint64, products []ProductMatch) (map[uint64]int64, error) {
	onHand := make(map[uint64]int64, len(products))
	if len(products) == 0 {
		return onHand, nil
	}

	ids := make([]uint64, 0, len(products))
	for _, p := range products {
		ids = append(ids, p.ID)
	}

	var levels []stockLevelRow

	err := warehouseOnHand(db, warehouseID).
		Where("product_id IN ?", ids).
		Find(&levels).
		Error
	if err != nil {
		return nil, err
	}

	for _, level := range levels {
		onHand[level.ProductID] = level.OnHand
	}

	return onHand, nil
}

// asksProductSlice is whether the list's answer carries the PRODUCT slice (the default, a row of the screen) — the one
// slice that draws a product's tags, so the only time they are read.
func asksProductSlice(types []inventoryv1.WarehouseStockListDataType) bool {
	if len(types) == 0 {
		return true
	}

	return asksStockListType(types, inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_PRODUCT)
}

// asksStockListType is whether the list's request names this data type — FIGURES and TOTALS are never in the default
// answer, so an empty request asks neither.
func asksStockListType(types []inventoryv1.WarehouseStockListDataType, asked inventoryv1.WarehouseStockListDataType) bool {
	for _, t := range types {
		if t == asked {
			return true
		}
	}

	return false
}

// matchIDs is the page's product ids, in its order.
func matchIDs(products []ProductMatch) []uint64 {
	ids := make([]uint64, 0, len(products))
	for _, p := range products {
		ids = append(ids, p.ID)
	}

	return ids
}

// stockListPage is one page of the list and what was read for it: its products in order, their units on hand here, and —
// when FIGURES is asked — their stock value and their last count here.
type stockListPage struct {
	products []ProductMatch
	onHand   map[uint64]int64
	values   map[uint64]float64
	counted  map[uint64]time.Time
}

// warehouseStockListItems builds the requested slices — a row of the screen, PRODUCT and STOCK, by default — and the ids
// in the list's order.
func warehouseStockListItems(
	warehouseID uint64,
	page stockListPage,
	types []inventoryv1.WarehouseStockListDataType,
) ([]*inventoryv1.WarehouseStockListResponseItem, []uint64) {
	if len(types) == 0 {
		types = []inventoryv1.WarehouseStockListDataType{
			inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_PRODUCT,
			inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_STOCK,
		}
	}

	products := page.products
	ids := matchIDs(products)

	items := make([]*inventoryv1.WarehouseStockListResponseItem, 0, len(types))

	for _, t := range types {
		switch t {
		case inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_GENERAL:
			m := make(map[uint64]*commonv1.GeneralItem, len(products))
			for _, p := range products {
				m[p.ID] = &commonv1.GeneralItem{Id: p.ID, Name: p.Name}
			}

			items = append(items, &inventoryv1.WarehouseStockListResponseItem{
				D: &inventoryv1.WarehouseStockListResponseItem_General{General: &commonv1.GeneralMapItem{MapData: m}},
			})
		case inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_PRODUCT:
			m := make(map[uint64]*inventoryv1.WarehouseProductSearchItem, len(products))
			for _, p := range products {
				m[p.ID] = &inventoryv1.WarehouseProductSearchItem{
					Id:                       p.ID,
					TeamId:                   p.TeamID,
					ProductCode:              p.ProductCode,
					Name:                     p.Name,
					Archived:                 p.Archived,
					Tags:                     p.Tags,
					DefaultImageUrl:          p.DefaultImageURL,
					DefaultImageThumbnailUrl: p.DefaultImageThumbnailURL,
				}
			}

			items = append(items, &inventoryv1.WarehouseStockListResponseItem{
				D: &inventoryv1.WarehouseStockListResponseItem_Product{
					Product: &inventoryv1.WarehouseProductSearchMapItem{MapData: m},
				},
			})
		case inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_STOCK:
			m := make(map[uint64]*inventoryv1.StockLevel, len(products))
			for _, p := range products {
				m[p.ID] = stockLevelRow{WarehouseID: warehouseID, ProductID: p.ID, OnHand: page.onHand[p.ID]}.proto()
			}

			items = append(items, &inventoryv1.WarehouseStockListResponseItem{
				D: &inventoryv1.WarehouseStockListResponseItem_Stock{Stock: &inventoryv1.StockLevelMapItem{MapData: m}},
			})
		case inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_FIGURES:
			m := make(map[uint64]*inventoryv1.WarehouseHeldFigures, len(products))
			for _, p := range products {
				figures := &inventoryv1.WarehouseHeldFigures{ProductId: p.ID, StockValue: page.values[p.ID]}

				// Never counted here: 0.
				at, counted := page.counted[p.ID]
				if counted {
					figures.LastCountedUnix = at.Unix()
				}

				m[p.ID] = figures
			}

			items = append(items, &inventoryv1.WarehouseStockListResponseItem{
				D: &inventoryv1.WarehouseStockListResponseItem_Figures{
					Figures: &inventoryv1.WarehouseHeldFiguresMapItem{MapData: m},
				},
			})
		}
	}

	return items, ids
}
