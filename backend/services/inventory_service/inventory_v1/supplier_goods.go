package inventory_v1

import (
	"context"
	"fmt"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// SupplierGoods answers what a supplier's goods did, all time: the units sold and on how many orders, the units ready,
// how many restocks brought them and when the last order and the last restock were — per supplier, per store or per
// warehouse (the-supplier-list-shows-sales-and-ready-stock, sales-are-all-time-with-their-last-dates,
// the-detail-tabs-show-sold-and-ready, the-summary-is-sold-and-ready-with-their-counts).
//
// ── Whose goods ─────────────────────────────────────────────────────────────────────────────────
//
// A supplier's goods are the batches minted with its id — a restock line copies it onto its batch at accept, and a
// transfer copies it onto the batch it mints (a-batch-keeps-its-supplier). So a product bought from two suppliers
// splits by batch, and a unit counts for the supplier it was bought from. EVERY team's batches count: a supplier's
// figures are not private to the team that bought (every-selling-team-sees-every-teams-figures), so the caller's
// team_id authorizes and never narrows.
//
// ── What each figure is ─────────────────────────────────────────────────────────────────────────
//
//	sold    -Σ change_count of the batches' ORDER rows. A cancel rolls the take back with flipped rows of the same
//	        type (a-rollback-reverses-its-log-rows), so a cancelled order nets to 0 — it never left the shelf.
//	orders  the order transactions whose rows on them still net below 0 — a rolled-back take nets to 0; the newest
//	        take row of one is the last order.
//	ready   Σ stock_count of the batches — OwnerStockByIds' ready.
//	restock the distinct RESTOCK transactions that minted them; the newest batch is the last restock. A transfer-in
//	        mints a batch with the supplier too, and is not a restock.
//
// Three aggregates keyed by (supplier, group key), merged here. Ready and restocks are plain GROUP BYs over the
// supplier's batches (`batches_supplier_idx`); the sold figures are read from the supplier's RUNNING SOLD TOTALS
// (`inventory_supplier_sold_totals`, a-supplier-keeps-running-sold-totals) — the same three figures, kept by every take
// and every rollback in its own stock transaction, so a read no longer re-adds every order line (soldFromTotals).
//
// ── One warehouse ───────────────────────────────────────────────────────────────────────────────
//
// `warehouse_id` is a supplier page's Gudang terkait chip (a-supplier-page-is-scoped-by-its-warehouses): every aggregate
// then counts only the batches IN that warehouse — the Toko tab's figures per store under the chip. 0 = every warehouse.
func (s *Service) SupplierGoods(
	ctx context.Context,
	req *connect.Request[inventoryv1.SupplierGoodsRequest],
) (*connect.Response[inventoryv1.SupplierGoodsResponse], error) {
	key, err := supplierGoodsKey(req.Msg.GetGroup())
	if err != nil {
		return nil, supplierGoodsGroupUnknown(err)
	}

	ids := req.Msg.GetSupplierIds()
	db := s.db.WithContext(ctx)
	rows := supplierGoodsRows{group: req.Msg.GetGroup(), warehouseID: req.Msg.GetWarehouseId()}

	err = rows.ready(db, key, ids)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	err = rows.restocks(db, key, ids)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	err = rows.sold(db, ids)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&inventoryv1.SupplierGoodsResponse{Rows: rows.list}), nil
}

// supplierGoodsKey is the batch column a group keys by — a constant per group, never caller text, so it is safe to
// splice into the SELECT.
func supplierGoodsKey(group inventoryv1.SupplierGoodsGroup) (string, error) {
	switch group {
	case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_SUPPLIER:
		return "0", nil
	case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_STORE:
		return "b.supplier_channel_id", nil
	case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_WAREHOUSE:
		return "b.warehouse_id", nil
	}

	return "", withFacts(fmt.Errorf("unknown group %v", group), &inventoryv1.SupplierGoodsGroupUnknownError{Group: group})
}

type supplierGoodsKeyOf struct {
	supplierID uint64
	key        uint64
}

// supplierGoodsRows collects the rows in first-touch order; a key seen by any of the three aggregates gets one row.
type supplierGoodsRows struct {
	group inventoryv1.SupplierGoodsGroup
	// The chip's warehouse; 0 = every warehouse.
	warehouseID uint64
	byKey       map[supplierGoodsKeyOf]*inventoryv1.SupplierGoods
	list        []*inventoryv1.SupplierGoods
}

// inWarehouse narrows a query over `batches AS b` to the chip's warehouse, when one is picked.
func (r *supplierGoodsRows) inWarehouse(query *gorm.DB) *gorm.DB {
	if r.warehouseID == 0 {
		return query
	}

	return query.Where("b.warehouse_id = ?", r.warehouseID)
}

func (r *supplierGoodsRows) at(supplierID, key uint64) *inventoryv1.SupplierGoods {
	if r.byKey == nil {
		r.byKey = map[supplierGoodsKeyOf]*inventoryv1.SupplierGoods{}
	}

	k := supplierGoodsKeyOf{supplierID: supplierID, key: key}
	row, ok := r.byKey[k]
	if ok {
		return row
	}

	row = &inventoryv1.SupplierGoods{SupplierId: supplierID}
	switch r.group {
	case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_STORE:
		row.StoreId = key
	case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_WAREHOUSE:
		row.WarehouseId = key
	}

	r.byKey[k] = row
	r.list = append(r.list, row)

	return row
}

func unixOf(t *time.Time) int64 {
	if t == nil {
		return 0
	}

	return t.Unix()
}

// ready — what is on a shelf now.
func (r *supplierGoodsRows) ready(db *gorm.DB, key string, ids []uint64) error {
	var scans []struct {
		SupplierID uint64
		K          uint64
		Ready      int64
	}

	err := r.inWarehouse(db.
		Table(inventory_service_models.Batch{}.TableName()+" AS b")).
		Select("b.supplier_id, "+key+" AS k, SUM(b.stock_count) AS ready").
		Where("b.supplier_id IN ?", ids).
		Where("b.stock_count > 0").
		Group("b.supplier_id, k").
		Order("b.supplier_id, k").
		Scan(&scans).
		Error
	if err != nil {
		return fmt.Errorf("supplier goods ready: %w", err)
	}

	for _, sc := range scans {
		r.at(sc.SupplierID, sc.K).ReadyUnits = sc.Ready
	}

	return nil
}

// restocks — the accepted restocks that minted the supplier's batches, and the newest.
func (r *supplierGoodsRows) restocks(db *gorm.DB, key string, ids []uint64) error {
	var scans []struct {
		SupplierID  uint64
		K           uint64
		Restocks    int64
		LastRestock *time.Time
	}

	err := r.inWarehouse(db.
		Table(inventory_service_models.Batch{}.TableName()+" AS b")).
		Select("b.supplier_id, "+key+" AS k, COUNT(DISTINCT b.transaction_id) AS restocks, MAX(b.created_at) AS last_restock").
		Joins("JOIN inventory_transactions t ON t.id = b.transaction_id").
		Where("b.supplier_id IN ?", ids).
		Where("t.tx_type = ?", string(inventory_service_models.TxRestock)).
		Group("b.supplier_id, k").
		Order("b.supplier_id, k").
		Scan(&scans).
		Error
	if err != nil {
		return fmt.Errorf("supplier goods restocks: %w", err)
	}

	for _, sc := range scans {
		row := r.at(sc.SupplierID, sc.K)
		row.Restocks = sc.Restocks
		row.LastRestockUnix = unixOf(sc.LastRestock)
	}

	return nil
}

// supplierSoldScan is one (supplier, group key)'s sold figures: units, orders and the newest order still standing.
type supplierSoldScan struct {
	SupplierID uint64
	K          uint64
	Sold       int64
	Orders     int64
	LastOrder  *time.Time
}

// supplierGoodsSold is the sold read SupplierGoods runs: soldFromTotals. A variable only so that the equality and
// timing tests can run the REAL handler over the old ledger read too (export_test.go WithSupplierGoodsSold).
var supplierGoodsSold = soldFromTotals

// soldTotalsGrain is the totals' column a group keys by, and the order counter of its grain. *dari N transaksi* counts
// an ORDER once per supplier (or store), however many of its products it took — so the supplier and the warehouse group
// sum `orders_supplier` (an order counted once per supplier and warehouse; a take draws in ONE warehouse, so the
// warehouses add up to the supplier's whole), the store group sums `orders_store`. Constants per group, never caller
// text, so they are safe to splice into the SELECT; the group was checked by supplierGoodsKey.
func soldTotalsGrain(group inventoryv1.SupplierGoodsGroup) (key, orders string) {
	switch group {
	case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_STORE:
		return "store_id", "orders_store"
	case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_WAREHOUSE:
		return "warehouse_id", "orders_supplier"
	}

	return "0", "orders_supplier"
}

// soldFromTotals — Terjual, *dari N transaksi* and *Pesanan terakhir* per (supplier, group key), from the running sold
// totals (inventory 00066, kept by inventory_ledgers/sold_totals.go): per supplier × store × product × warehouse the
// units the standing orders took, the orders counted at three grains, and the newest standing order. Summed over the
// group's keys — under the chip, that warehouse's rows only — by the table's primary key (supplier first): a supplier's
// few hundred rows, never its order lines. The figures are the old ledger read's exactly (it netted every order
// transaction's `order` rows on the supplier's batches; the equality tests keep it verbatim): a key whose every order
// was rolled back keeps a row of zeros, as the old read kept a row netting to 0.
func soldFromTotals(
	db *gorm.DB,
	group inventoryv1.SupplierGoodsGroup,
	warehouseID uint64,
	ids []uint64,
) ([]supplierSoldScan, error) {
	key, orders := soldTotalsGrain(group)

	query := db.
		Table(inventory_service_models.SupplierSoldTotal{}.TableName()).
		Select("supplier_id, "+key+" AS k, SUM(sold_units) AS sold, SUM("+orders+") AS orders, MAX(last_order_at) AS last_order").
		Where("supplier_id IN ?", ids)

	if warehouseID > 0 {
		query = query.Where("warehouse_id = ?", warehouseID)
	}

	var scans []supplierSoldScan

	err := query.
		Group("supplier_id, k").
		Order("supplier_id, k").
		Scan(&scans).
		Error
	if err != nil {
		return nil, fmt.Errorf("supplier goods sold: %w", err)
	}

	return scans, nil
}

// sold — the sold figures of the group's keys (supplierGoodsSold), merged into the rows.
func (r *supplierGoodsRows) sold(db *gorm.DB, ids []uint64) error {
	scans, err := supplierGoodsSold(db, r.group, r.warehouseID, ids)
	if err != nil {
		return err
	}

	for _, sc := range scans {
		row := r.at(sc.SupplierID, sc.K)
		row.SoldUnits = sc.Sold
		row.Orders = sc.Orders
		row.LastOrderUnix = unixOf(sc.LastOrder)
	}

	return nil
}
