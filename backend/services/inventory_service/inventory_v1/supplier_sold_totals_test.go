package inventory_v1_test

// THE SUPPLIER'S RUNNING SOLD TOTALS (inventory 00066, inventory_ledgers/sold_totals.go —
// docs/business/supplier/context_decision.md a-supplier-keeps-running-sold-totals: "The figures stay exactly today's:
// an equality test keeps the old queries verbatim"). The totals are kept by the REAL take and rollback (#116), and since
// #132 the three reads answer from them: SupplierGoods' sold (Terjual, *dari N transaksi*, *Pesanan terakhir*) at the
// supplier, store and warehouse grain, under every warehouse chip; the Produk tab's per store × product
// (SupplierStoreProductGoods); the Terjual band (SupplierIDsByFigure). The reads they replaced are kept here VERBATIM —
// supplier_goods.go `sold` and supplier_store_product_goods.go as they read the ledger before #132, and the band's fold
// query (supplier_ids_by_figure.go before #132; ledgerSoldIDs, the ledger query before the fold, sits in
// supplier_ids_by_figure_fold_test.go) — and production must answer exactly what they answer, field for field and row
// for row, on every fixture here. SupplierGoods is also run whole with its old sold read put back
// (inventory_v1.WithSupplierGoodsSold): the two answers must be the same message.

import (
	"context"
	"fmt"
	"maps"
	"math/rand/v2"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// ── The OLD reads, VERBATIM ──────────────────────────────────────────────────────────────────────────────────────

type sstSold struct {
	SupplierID uint64
	K          uint64
	Sold       int64
	Orders     int64
	LastOrder  *time.Time
}

// sstOldKey is supplierGoodsKey, verbatim.
func sstOldKey(group inventoryv1.SupplierGoodsGroup) string {
	switch group {
	case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_SUPPLIER:
		return "0"
	case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_STORE:
		return "b.supplier_channel_id"
	case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_WAREHOUSE:
		return "b.warehouse_id"
	}

	return ""
}

// sstOldSold is supplierGoodsRows.sold (supplier_goods.go) as it read the ledger before #132, verbatim — the receiver's
// warehouse a parameter.
func sstOldSold(db *gorm.DB, key string, warehouseID uint64, ids []uint64) ([]sstSold, error) {
	var scans []sstSold

	inWarehouse := ""
	args := []any{string(inventory_service_models.TxOrder), ids}

	if warehouseID > 0 {
		inWarehouse = " AND b.warehouse_id = ?"
		args = append(args, warehouseID)
	}

	err := db.
		Raw(`
			SELECT supplier_id, k,
			       -SUM(net) AS sold,
			       COUNT(*) FILTER (WHERE net < 0) AS orders,
			       MAX(taken_at) FILTER (WHERE net < 0) AS last_order
			FROM (
				SELECT b.supplier_id, `+key+` AS k, l.transaction_id,
				       SUM(l.change_count) AS net,
				       MAX(l.created_at) FILTER (WHERE l.change_count < 0) AS taken_at
				FROM batches b
				CROSS JOIN LATERAL (
					SELECT transaction_id, change_count, created_at
					FROM batch_logs
					WHERE batch_id = b.id AND change_type = ?
					OFFSET 0
				) l
				WHERE b.supplier_id IN ?`+inWarehouse+`
				GROUP BY b.supplier_id, k, l.transaction_id
			) per_order
			GROUP BY supplier_id, k
			ORDER BY supplier_id, k`, args...).
		Scan(&scans).
		Error
	if err != nil {
		return nil, fmt.Errorf("supplier goods sold: %w", err)
	}

	return scans, nil
}

// sstOldStoreProductGoods is SupplierStoreProductGoods (supplier_store_product_goods.go) as it read the ledger before
// #132, verbatim.
func sstOldStoreProductGoods(
	ctx context.Context,
	db *gorm.DB,
	supplierID uint64,
	warehouseID uint64,
	pairs []inventory_v1.StoreProduct,
) ([]inventory_v1.StoreProductGoods, error) {
	if supplierID == 0 || len(pairs) == 0 {
		return nil, nil
	}

	stores := make([]string, 0, len(pairs))
	products := make([]string, 0, len(pairs))

	for _, pair := range pairs {
		stores = append(stores, strconv.FormatUint(pair.StoreID, 10))
		products = append(products, strconv.FormatUint(pair.ProductID, 10))
	}

	storeArray := "{" + strings.Join(stores, ",") + "}"
	productArray := "{" + strings.Join(products, ",") + "}"

	inWarehouse := ""
	args := []any{storeArray, productArray, supplierID}

	if warehouseID > 0 {
		inWarehouse = " AND b.warehouse_id = ?"
		args = append(args, warehouseID)
	}

	args = append(args, string(inventory_service_models.TxOrder))

	var scans []struct {
		StoreID   uint64
		ProductID uint64
		Ready     int64
		Sold      int64
		Orders    int64
		LastOrder *time.Time
	}

	err := db.
		WithContext(ctx).
		Raw(`
			WITH pairs AS (
				SELECT * FROM unnest(CAST(? AS bigint[]), CAST(? AS bigint[])) AS p(store_id, product_id)
			),
			page_batches AS MATERIALIZED (
				SELECT b.id, p.store_id, p.product_id, b.stock_count
				FROM pairs p
				CROSS JOIN LATERAL (
					SELECT b.id, b.stock_count
					FROM batches b
					WHERE b.supplier_id = ? AND b.product_id = p.product_id AND b.supplier_channel_id = p.store_id`+inWarehouse+`
					OFFSET 0
				) b
			),
			per_order AS (
				SELECT pb.store_id, pb.product_id, l.transaction_id,
				       SUM(l.change_count) AS net,
				       MAX(l.created_at) FILTER (WHERE l.change_count < 0) AS taken_at
				FROM page_batches pb
				CROSS JOIN LATERAL (
					SELECT transaction_id, change_count, created_at
					FROM batch_logs
					WHERE batch_id = pb.id AND change_type = ?
					OFFSET 0
				) l
				GROUP BY pb.store_id, pb.product_id, l.transaction_id
			),
			parts AS (
				SELECT store_id, product_id, GREATEST(stock_count, 0) AS ready,
				       0::bigint AS sold, 0::bigint AS orders, NULL::timestamptz AS last_order
				FROM page_batches
				UNION ALL
				SELECT store_id, product_id, 0, -net, CASE WHEN net < 0 THEN 1 ELSE 0 END,
				       CASE WHEN net < 0 THEN taken_at END
				FROM per_order
			)
			SELECT store_id, product_id,
			       SUM(ready) AS ready, SUM(sold) AS sold, SUM(orders) AS orders, MAX(last_order) AS last_order
			FROM parts
			GROUP BY store_id, product_id
			ORDER BY store_id, product_id`,
			args...,
		).
		Scan(&scans).
		Error
	if err != nil {
		return nil, fmt.Errorf("supplier %d goods per store and product: %w", supplierID, err)
	}

	out := make([]inventory_v1.StoreProductGoods, 0, len(scans))
	for _, sc := range scans {
		out = append(out, inventory_v1.StoreProductGoods{
			StoreProduct: inventory_v1.StoreProduct{StoreID: sc.StoreID, ProductID: sc.ProductID},
			Sold:         sc.Sold,
			Orders:       sc.Orders,
			LastOrder:    sc.LastOrder,
			Ready:        sc.Ready,
		})
	}

	return out, nil
}

// sstOldSoldRead is sstOldSold in the shape SupplierGoods' sold read takes — the old read put back into the real handler.
func sstOldSoldRead(
	db *gorm.DB,
	group inventoryv1.SupplierGoodsGroup,
	warehouseID uint64,
	ids []uint64,
) ([]inventory_v1.SupplierSoldScan, error) {
	rows, err := sstOldSold(db, sstOldKey(group), warehouseID, ids)
	if err != nil {
		return nil, err
	}

	out := make([]inventory_v1.SupplierSoldScan, 0, len(rows))
	for _, r := range rows {
		out = append(out, inventory_v1.SupplierSoldScan(r))
	}

	return out, nil
}

// sstOldFoldBand is SupplierIDsByFigure's Sold branch as it read inventory's daily stock fold before #132
// (the-terjual-band-reads-the-daily-sold-fold), verbatim — the switch and the shared tail of the statement. The band
// before the fold is ledgerSoldIDs (supplier_ids_by_figure_fold_test.go), verbatim there.
func sstOldFoldBand(db *gorm.DB, lo, hi int64) ([]uint64, error) {
	var (
		query    *gorm.DB
		sum      string
		supplier string
	)

	sum = "-SUM(d.change_count)"
	supplier = "d.supplier_id"
	query = db.
		Table("inventory_stock_daily_changes AS d").
		Where("d.change_type = ?", string(inventory_service_models.TxOrder))

	query = query.
		Select(supplier).
		Where(supplier+" <> 0").
		Group(supplier).
		Having(sum+" >= ?", lo)

	if hi > 0 {
		query = query.Having(sum+" < ?", hi)
	}

	var ids []uint64

	err := query.
		Order(supplier).
		Pluck(supplier, &ids).
		Error
	if err != nil {
		return nil, fmt.Errorf("supplier ids by figure: %w", err)
	}

	return ids, nil
}

// ── The same figures, read from the totals ───────────────────────────────────────────────────────────────────────

// sstTotalsSold is SupplierGoods' sold read from the totals: per supplier and group key, the units summed and the orders
// of the group's grain — orders_supplier for the supplier and the warehouse (a take draws in one warehouse),
// orders_store for the store.
func sstTotalsSold(db *gorm.DB, group inventoryv1.SupplierGoodsGroup, warehouseID uint64, ids []uint64) ([]sstSold, error) {
	key, orders := "0", "orders_supplier"

	switch group {
	case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_STORE:
		key, orders = "store_id", "orders_store"
	case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_WAREHOUSE:
		key = "warehouse_id"
	}

	query := db.
		Model(&inventory_service_models.SupplierSoldTotal{}).
		Select("supplier_id, "+key+" AS k, SUM(sold_units) AS sold, SUM("+orders+") AS orders, MAX(last_order_at) AS last_order").
		Where("supplier_id IN ?", ids)

	if warehouseID > 0 {
		query = query.Where("warehouse_id = ?", warehouseID)
	}

	var scans []sstSold

	err := query.
		Group("supplier_id, k").
		Order("supplier_id, k").
		Scan(&scans).
		Error
	if err != nil {
		return nil, fmt.Errorf("totals sold: %w", err)
	}

	return scans, nil
}

// sstTotalsPairs is the Produk tab's sold half from the totals: per (store, product) of the page, the key rows summed
// over the warehouses (or the chip's alone).
func sstTotalsPairs(db *gorm.DB, supplierID, warehouseID uint64, pairs []inventory_v1.StoreProduct) (map[inventory_v1.StoreProduct]sstSold, error) {
	out := map[inventory_v1.StoreProduct]sstSold{}

	for _, pair := range pairs {
		query := db.
			Model(&inventory_service_models.SupplierSoldTotal{}).
			Select("supplier_id, 0 AS k, SUM(sold_units) AS sold, SUM(orders) AS orders, MAX(last_order_at) AS last_order").
			Where("supplier_id = ? AND store_id = ? AND product_id = ?", supplierID, pair.StoreID, pair.ProductID)

		if warehouseID > 0 {
			query = query.Where("warehouse_id = ?", warehouseID)
		}

		var rows []sstSold

		err := query.
			Group("supplier_id").
			Scan(&rows).
			Error
		if err != nil {
			return nil, err
		}

		if len(rows) == 1 {
			out[pair] = rows[0]
		}
	}

	return out, nil
}

// sstTotalsBand is the Terjual band from the totals.
func sstTotalsBand(t testing.TB, db *gorm.DB, lo, hi int64) []uint64 {
	t.Helper()

	query := db.
		Model(&inventory_service_models.SupplierSoldTotal{}).
		Select("supplier_id").
		Group("supplier_id").
		Having("SUM(sold_units) >= ?", lo)

	if hi > 0 {
		query = query.Having("SUM(sold_units) < ?", hi)
	}

	var ids []uint64

	err := query.
		Order("supplier_id").
		Pluck("supplier_id", &ids).
		Error
	if err != nil {
		t.Fatalf("totals Terjual [%d, %d): %v", lo, hi, err)
	}

	return ids
}

// ── Comparing ────────────────────────────────────────────────────────────────────────────────────────────────────

func sstSameTime(a, b *time.Time) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}

	return a.Equal(*b)
}

func sstShow(rows []sstSold) string {
	parts := make([]string, 0, len(rows))
	for _, r := range rows {
		last := "-"
		if r.LastOrder != nil {
			last = r.LastOrder.UTC().Format(time.RFC3339Nano)
		}

		parts = append(parts, fmt.Sprintf("{s%d k%d sold %d orders %d last %s}", r.SupplierID, r.K, r.Sold, r.Orders, last))
	}

	return strings.Join(parts, " ")
}

func sstDiff(old, now []sstSold) string {
	if len(old) != len(now) {
		return fmt.Sprintf("%d rows vs %d rows: %s vs %s", len(old), len(now), sstShow(old), sstShow(now))
	}

	for i := range old {
		o, n := old[i], now[i]
		if o.SupplierID != n.SupplierID || o.K != n.K || o.Sold != n.Sold || o.Orders != n.Orders || !sstSameTime(o.LastOrder, n.LastOrder) {
			return fmt.Sprintf("row %d: %s vs %s", i, sstShow(old[i:i+1]), sstShow(now[i:i+1]))
		}
	}

	return ""
}

func sstWithin(ids, suppliers []uint64) []uint64 {
	out := []uint64{}

	for _, id := range ids {
		if slices.Contains(suppliers, id) {
			out = append(out, id)
		}
	}

	return out
}

var sstGroups = []inventoryv1.SupplierGoodsGroup{
	inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_SUPPLIER,
	inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_STORE,
	inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_WAREHOUSE,
}

// sstGrains is every grain a sold figure is read at, as the old netting groups it (per order transaction at the grain)
// against the totals summed with that grain's counter.
var sstGrains = []struct{ name, cols, orders string }{
	{"supplier", "b.supplier_id", "orders_supplier"},
	{"supplier × store", "b.supplier_id, b.supplier_channel_id", "orders_store"},
	{"supplier × warehouse", "b.supplier_id, b.warehouse_id", "orders_supplier"},
	{"supplier × store × warehouse", "b.supplier_id, b.supplier_channel_id, b.warehouse_id", "orders_store"},
	{"supplier × store × product", "b.supplier_id, b.supplier_channel_id, b.product_id", "orders"},
	{"supplier × store × product × warehouse", "b.supplier_id, b.supplier_channel_id, b.product_id, b.warehouse_id", "orders"},
}

// sstCompareAll proves the totals equal the old reads for `suppliers`, on every grain, under every chip, through every
// read; `svc` answers production's reads — the totals since #132 — which must answer what the verbatim old reads do.
func sstCompareAll(t *testing.T, db *gorm.DB, svc *inventory_v1.Service, suppliers, chips []uint64) {
	t.Helper()

	// 1. Every grain, every key: the old netting against the totals.
	sstCompareGrains(t, db, suppliers)

	// 2. SupplierGoods: every group × chip × id list — production's sold figures = the old read's, the whole answer = the
	// handler's with the old read put back, and the reference totals read = the old read.
	idLists := [][]uint64{suppliers, {99}}
	for _, s := range suppliers {
		idLists = append(idLists, []uint64{s}, []uint64{s, 99})
	}

	cases := 0

	for _, group := range sstGroups {
		for _, chip := range chips {
			for _, ids := range idLists {
				old, err := sstOldSold(db, sstOldKey(group), chip, ids)
				if err != nil {
					t.Fatal(err)
				}

				res, err := svc.SupplierGoods(context.Background(), connect.NewRequest(&inventoryv1.SupplierGoodsRequest{
					TeamId: 2, SupplierIds: ids, Group: group, WarehouseId: chip,
				}))
				if err != nil {
					t.Fatalf("SupplierGoods %v chip %d ids %v: %v", group, chip, ids, err)
				}

				if diff := sstProductionDiff(res.Msg.GetRows(), group, old); diff != "" {
					t.Fatalf("SupplierGoods %v chip %d ids %v: production (the totals) vs the old ledger read: %s", group, chip, ids, diff)
				}

				var before *connect.Response[inventoryv1.SupplierGoodsResponse]

				inventory_v1.WithSupplierGoodsSold(sstOldSoldRead, func() {
					before, err = svc.SupplierGoods(context.Background(), connect.NewRequest(&inventoryv1.SupplierGoodsRequest{
						TeamId: 2, SupplierIds: ids, Group: group, WarehouseId: chip,
					}))
				})
				if err != nil {
					t.Fatalf("SupplierGoods %v chip %d ids %v, the old read: %v", group, chip, ids, err)
				}

				if !proto.Equal(before.Msg, res.Msg) {
					t.Fatalf("SupplierGoods %v chip %d ids %v: the whole answer moved — old read %v, totals %v", group, chip, ids,
						before.Msg.GetRows(), res.Msg.GetRows())
				}

				now, err := sstTotalsSold(db, group, chip, ids)
				if err != nil {
					t.Fatal(err)
				}

				if diff := sstDiff(old, now); diff != "" {
					t.Fatalf("sold %v chip %d ids %v: old vs totals: %s", group, chip, ids, diff)
				}

				cases++
			}
		}
	}

	// 3. The Produk tab: every pair of every supplier × chip — production = the old read (every field, Siap too, row for
	// row), and the reference totals read = the old read.
	for _, supplier := range suppliers {
		pairs := sstPairs(t, db, supplier)

		for _, chip := range chips {
			prod, err := inventory_v1.SupplierStoreProductGoods(context.Background(), db, supplier, chip, pairs)
			if err != nil {
				t.Fatal(err)
			}

			old, err := sstOldStoreProductGoods(context.Background(), db, supplier, chip, pairs)
			if err != nil {
				t.Fatal(err)
			}

			if len(prod) != len(old) {
				t.Fatalf("store products %d chip %d: the old read answers %d pairs, production (the totals) %d", supplier, chip,
					len(old), len(prod))
			}

			now, err := sstTotalsPairs(db, supplier, chip, pairs)
			if err != nil {
				t.Fatal(err)
			}

			for i, o := range old {
				p := prod[i]
				if p.StoreProduct != o.StoreProduct || p.Sold != o.Sold || p.Orders != o.Orders || p.Ready != o.Ready ||
					!sstSameTime(p.LastOrder, o.LastOrder) {
					t.Fatalf("store products %d chip %d: old read %+v, production (the totals) %+v", supplier, chip, o, p)
				}

				n := now[o.StoreProduct]
				if n.Sold != o.Sold || n.Orders != o.Orders || !sstSameTime(n.LastOrder, o.LastOrder) {
					t.Fatalf("store products %d chip %d pair %+v: old sold %d orders %d last %v, totals sold %d orders %d last %v",
						supplier, chip, o.StoreProduct, o.Sold, o.Orders, o.LastOrder, n.Sold, n.Orders, n.LastOrder)
				}
			}

			cases++
		}
	}

	// 4. The Terjual band: every edge on, under and over each supplier's total — the ledger (before the fold), the fold
	// (before #132), production (the totals) and the reference totals read, within the suppliers compared.
	whole, err := sstOldSold(db, "0", 0, suppliers)
	if err != nil {
		t.Fatal(err)
	}

	edges := []int64{0, 1, 500, 1000, 2500, 5000}
	for _, r := range whole {
		edges = append(edges, r.Sold-1, r.Sold, r.Sold+1)
	}

	for _, lo := range edges {
		for _, hi := range append([]int64{0}, edges...) {
			if lo < 0 || (hi != 0 && hi <= lo) {
				continue
			}

			ledger := sstWithin(ledgerSoldIDs(t, db, lo, hi), suppliers)

			fold, err := sstOldFoldBand(db, lo, hi)
			if err != nil {
				t.Fatal(err)
			}

			prod, err := svc.SupplierIDsByFigure(context.Background(), inventory_v1.SupplierFigureSold, lo, hi)
			if err != nil {
				t.Fatal(err)
			}

			fold, prod = sstWithin(fold, suppliers), sstWithin(prod, suppliers)

			now := sstWithin(sstTotalsBand(t, db, lo, hi), suppliers)
			if !slices.Equal(ledger, fold) || !slices.Equal(fold, prod) || !slices.Equal(prod, now) {
				t.Fatalf("band [%d, %d): ledger %v, fold %v, production %v, totals %v", lo, hi, ledger, fold, prod, now)
			}

			cases++
		}
	}

	t.Logf("EQUAL: %d grains × every key, and %d read cases (SupplierGoods groups × chips × id lists, the Produk tab, the band) — "+
		"production (the totals) answers the old reads", len(sstGrains), cases)
}

// sstCompareGrains proves, for `suppliers`, every key of every grain the old netting gives (per order transaction at
// the grain) equals the totals summed with that grain's counter — sold units, orders and the last order.
func sstCompareGrains(t *testing.T, db *gorm.DB, suppliers []uint64) {
	t.Helper()

	for _, g := range sstGrains {
		names := strings.NewReplacer("b.supplier_channel_id", "store_id", "b.", "").Replace(g.cols)

		var differ, keys int64

		err := db.Raw(`
			WITH per_tx AS (
			    SELECT `+g.cols+`, l.transaction_id, SUM(l.change_count) AS net,
			           MAX(l.created_at) FILTER (WHERE l.change_count < 0) AS taken_at
			    FROM batch_logs l JOIN batches b ON b.id = l.batch_id
			    WHERE l.change_type = 'order' AND b.supplier_id IN ?
			    GROUP BY `+g.cols+`, l.transaction_id
			), old AS (
			    SELECT `+strings.ReplaceAll(names, "store_id", "supplier_channel_id AS store_id")+`, -SUM(net) AS sold,
			           COUNT(*) FILTER (WHERE net < 0) AS orders, MAX(taken_at) FILTER (WHERE net < 0) AS last_order
			    FROM per_tx GROUP BY `+strings.ReplaceAll(names, "store_id", "supplier_channel_id")+`
			), now AS (
			    SELECT `+names+`, SUM(sold_units) AS sold, SUM(`+g.orders+`) AS orders, MAX(last_order_at) AS last_order
			    FROM inventory_supplier_sold_totals WHERE supplier_id IN ? GROUP BY `+names+`
			)
			SELECT COUNT(*) FILTER (WHERE old.sold IS DISTINCT FROM now.sold OR old.orders IS DISTINCT FROM now.orders
			                           OR old.last_order IS DISTINCT FROM now.last_order),
			       COUNT(*)
			FROM old FULL JOIN now USING (`+names+`)`, suppliers, suppliers).Row().Scan(&differ, &keys)
		if err != nil {
			t.Fatalf("grain %s: %v", g.name, err)
		}

		if differ != 0 || keys == 0 {
			t.Fatalf("per %s: %d of %d keys differ from the old netting", g.name, differ, keys)
		}
	}
}

// sstProductionDiff compares production's SupplierGoods answer with the old sold rows both ways: every old row is in the
// answer with its figures, and every answer row's sold figures are an old row's (or nothing sold, where none is).
func sstProductionDiff(rows []*inventoryv1.SupplierGoods, group inventoryv1.SupplierGoodsGroup, old []sstSold) string {
	byKey := map[[2]uint64]sstSold{}
	for _, o := range old {
		byKey[[2]uint64{o.SupplierID, o.K}] = o
	}

	seen := 0

	for _, row := range rows {
		k := uint64(0)

		switch group {
		case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_STORE:
			k = row.GetStoreId()
		case inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_WAREHOUSE:
			k = row.GetWarehouseId()
		}

		o, ok := byKey[[2]uint64{row.GetSupplierId(), k}]
		if ok {
			seen++
		}

		last := int64(0)
		if o.LastOrder != nil {
			last = o.LastOrder.Unix()
		}

		if row.GetSoldUnits() != o.Sold || row.GetOrders() != o.Orders || row.GetLastOrderUnix() != last {
			return fmt.Sprintf("supplier %d key %d: production sold %d orders %d last %d, old %s", row.GetSupplierId(), k,
				row.GetSoldUnits(), row.GetOrders(), row.GetLastOrderUnix(), sstShow([]sstSold{o}))
		}
	}

	if seen != len(old) {
		return fmt.Sprintf("%d of the %d old rows are in production's answer", seen, len(old))
	}

	return ""
}

// sstPairs is every (store, product) a supplier's batches carry, plus one it has none of.
func sstPairs(t testing.TB, db *gorm.DB, supplierID uint64) []inventory_v1.StoreProduct {
	t.Helper()

	var pairs []inventory_v1.StoreProduct

	err := db.Raw(`SELECT DISTINCT supplier_channel_id AS store_id, product_id FROM batches WHERE supplier_id = ? ORDER BY 1, 2`,
		supplierID).Scan(&pairs).Error
	if err != nil {
		t.Fatalf("pairs of %d: %v", supplierID, err)
	}

	return append(pairs, inventory_v1.StoreProduct{StoreID: 999_999, ProductID: 999_999})
}

// ── Counting the writer's statements ─────────────────────────────────────────────────────────────────────────────

var (
	sstHookOnce sync.Once
	sstUpserts  atomic.Int64 // totals upserts (one per stock transaction with order rows, per thousand keys)
	sstRereads  atomic.Int64 // last-order re-reads (a rollback of some key's newest order)

	// The statement recorder (sstRecord): every statement's SQL and arguments while on.
	sstRecMu  sync.Mutex
	sstRecOn  bool
	sstRecLog []sstStatement
)

type sstStatement struct {
	SQL  string
	Vars []any
}

func sstHook(t testing.TB, db *gorm.DB) {
	t.Helper()

	var err error

	sstHookOnce.Do(func() {
		cb := db.Callback()

		record := func(tx *gorm.DB) {
			sql := tx.Statement.SQL.String()

			if strings.Contains(sql, "INSERT INTO inventory_supplier_sold_totals") {
				sstUpserts.Add(1)
			}

			if strings.Contains(sql, "UPDATE inventory_supplier_sold_totals") {
				sstRereads.Add(1)
			}

			sstRecMu.Lock()
			defer sstRecMu.Unlock()

			if sstRecOn && sql != "" {
				sstRecLog = append(sstRecLog, sstStatement{SQL: sql, Vars: slices.Clone(tx.Statement.Vars)})
			}
		}

		for _, reg := range []func() error{
			func() error { return cb.Create().After("gorm:create").Register("sst:create", record) },
			func() error { return cb.Query().After("gorm:query").Register("sst:query", record) },
			func() error { return cb.Update().After("gorm:update").Register("sst:update", record) },
			func() error { return cb.Row().After("gorm:row").Register("sst:row", record) },
			func() error { return cb.Raw().After("gorm:raw").Register("sst:raw", record) },
		} {
			err = reg()
			if err != nil {
				return
			}
		}
	})
	if err != nil {
		t.Fatalf("hook the totals' statements: %v", err)
	}
}

// sstRecord records every statement fn runs.
func sstRecord(fn func()) []sstStatement {
	sstRecMu.Lock()
	sstRecOn, sstRecLog = true, nil
	sstRecMu.Unlock()

	fn()

	sstRecMu.Lock()
	defer sstRecMu.Unlock()

	sstRecOn = false

	out := sstRecLog
	sstRecLog = nil

	return out
}

// ── The fixture: every kind of write, through the real handlers ─────────────────────────────────────────────────

const (
	sstA uint64 = 61 // stores 611 and 612 — one product bought at both, an order across both
	sstB uint64 = 62 // no store — a market stall
	sstC uint64 = 63 // store 631 — its goods transferred to Gudang 6 and sold there
	sstD uint64 = 64 // store 641 — sold, every unit cancelled on a later day
	sstE uint64 = 65 // restocked, never sold

	sstQ1 uint64 = 871 // Melati's: A/611 then A/612 at Gudang 5 (an order draws across both stores)
	sstQ2 uint64 = 872 // Melati's: A/611 at Gudang 5
	sstQ3 uint64 = 873 // Sinar's, 10% markup: B at Gudang 5, C/631 at Gudang 6 — Melati borrows it
	sstQ4 uint64 = 874 // Melati's: C/631 at Gudang 5, 30 transferred to Gudang 6 (sold there), 5 called back
	sstQ5 uint64 = 875 // Melati's: D/641 at Gudang 6
	sstQ6 uint64 = 876 // Melati's: from nobody
	sstQ7 uint64 = 877 // Sinar's: A/612 at Gudang 6 — 2 returned to Gudang 5
	sstQ8 uint64 = 878 // Melati's: E at Gudang 5

	sstG5 uint64 = 5
	sstG6 uint64 = 6
)

var sstSuppliers = []uint64{sstA, sstB, sstC, sstD, sstE}

var sstChips = []uint64{0, sstG5, sstG6, 98}

type sstBook struct {
	svc   *inventory_v1.Service
	db    *gorm.DB
	takes map[string]uint64
}

// sstFixture: restocks; takes on six days (a tie on one key); multi-line orders inside one supplier and store and
// across suppliers; a FIFO draw across two stores; a borrowed line; cancels on later days — of the newest take on a key,
// of an older one, of a multi-supplier order; a transfer accepted and sold from, one called back; a return; and a take
// timed before the key's last order (its transaction started first).
func sstFixture(t *testing.T, db *gorm.DB) sstBook {
	t.Helper()

	suppliers := fakeSupplierService{
		fakeSuppliers: fakeSuppliers{sstA: true, sstB: true, sstC: true, sstD: true, sstE: true},
		stores: map[uint64]inventory_v1.SupplierStore{
			611: {SupplierID: sstA, Live: true}, 612: {SupplierID: sstA, Live: true},
			631: {SupplierID: sstC, Live: true}, 641: {SupplierID: sstD, Live: true},
		},
	}
	facts := fakeFacts{
		sstQ1: {TeamID: sgMelati, ProductCode: "Q1", Name: "Q1"}, sstQ2: {TeamID: sgMelati, ProductCode: "Q2", Name: "Q2"},
		sstQ3: {TeamID: sgSinar, CrossMarkupBps: 1000, ProductCode: "Q3", Name: "Q3"},
		sstQ4: {TeamID: sgMelati, ProductCode: "Q4", Name: "Q4"}, sstQ5: {TeamID: sgMelati, ProductCode: "Q5", Name: "Q5"},
		sstQ6: {TeamID: sgMelati, ProductCode: "Q6", Name: "Q6"}, sstQ7: {TeamID: sgSinar, ProductCode: "Q7", Name: "Q7"},
		sstQ8: {TeamID: sgMelati, ProductCode: "Q8", Name: "Q8"},
	}
	sent := &sentEvents{}
	svc := inventory_v1.NewService(db, nil, nil, suppliers, sent.send, facts, nil, nil, nil, nil)
	book := sstBook{svc: svc, db: db, takes: map[string]uint64{}}

	r5 := newRack(t, svc, sstG5, "rak-sst-5")
	r6 := newRack(t, svc, sstG6, "rak-sst-6")

	for _, r := range []struct {
		team, warehouse, rack, product uint64
		count                          int64
		supplier, store                uint64
	}{
		{sgMelati, sstG5, r5, sstQ1, 30, sstA, 611},
		{sgMelati, sstG5, r5, sstQ1, 50, sstA, 612},
		{sgMelati, sstG5, r5, sstQ2, 40, sstA, 611},
		{sgSinar, sstG5, r5, sstQ3, 60, sstB, 0},
		{sgSinar, sstG6, r6, sstQ3, 30, sstC, 631},
		{sgMelati, sstG5, r5, sstQ4, 80, sstC, 631},
		{sgMelati, sstG6, r6, sstQ5, 20, sstD, 641},
		{sgMelati, sstG5, r5, sstQ6, 10, 0, 0},
		{sgSinar, sstG6, r6, sstQ7, 25, sstA, 612},
		{sgMelati, sstG5, r5, sstQ8, 5, sstE, 0},
	} {
		sgRestock(t, svc, r.team, r.warehouse, r.rack, r.product, r.count, r.supplier, r.store)
	}

	base := time.Date(2026, 11, 10, 10, 0, 0, 0, sgJakarta)
	at := func(day, hour int) context.Context {
		return inventory_ledgers.WithNow(ctxUser(8), base.AddDate(0, 0, day).Add(time.Duration(hour)*time.Hour))
	}

	take := func(ctx context.Context, team, warehouse uint64, key string, lines ...sstLine) {
		t.Helper()

		book.takes[key] = sstTake(t, svc, ctx, team, warehouse, key, lines...)
	}

	release := func(ctx context.Context, team uint64, key string) {
		t.Helper()

		sstRelease(t, svc, ctx, team, key)
	}

	take(at(0, 0), sgMelati, sstG5, "sst-o1", sstLine{sstQ1, 40}, sstLine{sstQ2, 5}) // Q1: 30 from A/611 + 10 from A/612
	take(at(0, 1), sgMelati, sstG5, "sst-o2", sstLine{sstQ2, 3})
	take(at(1, 0), sgMelati, sstG5, "sst-o3", sstLine{sstQ1, 2}, sstLine{sstQ3, 4}, sstLine{sstQ6, 1}) // borrowed Q3, nobody's Q6
	take(at(1, 0), sgSinar, sstG5, "sst-o4", sstLine{sstQ3, 10})                                       // the same instant as o3
	take(at(1, 2), sgMelati, sstG6, "sst-o5", sstLine{sstQ5, 20})
	take(at(1, 3), sgMelati, sstG5, "sst-o6", sstLine{sstQ4, 10})

	wt := &wtFixture{svc: svc, db: db, sent: sent}

	tr := wt.create(t, wtLine(sstQ4, 30))
	wt.ship(t, tr.GetId())

	_, err := wt.accept(tr.GetId(), 0, "", counted(itemOf(t, tr, sstQ4), 30, 0, r6))
	if err != nil {
		t.Fatalf("accept the transfer: %v", err)
	}

	back := wt.create(t, wtLine(sstQ4, 5))

	_, err = cancelTransfer(wt, sgMelati, back.GetId())
	if err != nil {
		t.Fatalf("cancel the second transfer: %v", err)
	}

	take(at(2, 1), sgMelati, sstG6, "sst-o7", sstLine{sstQ4, 12}) // from the transferred batch
	take(at(2, 2), sgSinar, sstG6, "sst-o9", sstLine{sstQ7, 5})

	_, err = svc.OrderTransactionReturn(at(2, 3), connect.NewRequest(&inventoryv1.OrderTransactionReturnRequest{
		TeamId: sstG5, SellingTeamId: sgSinar, TakeTransactionId: book.takes["sst-o9"], Description: "return of sst-o9",
		Lines: []*inventoryv1.OrderTransactionReturnLine{{
			ProductId: sstQ7, ReturnProductId: sstQ7, Sound: 2, Missing: 3,
			Placements: []*inventoryv1.OrderTransactionReturnPlacement{{PlacementId: r5, Quantity: 2}},
		}},
	}))
	if err != nil {
		t.Fatalf("return sst-o9: %v", err)
	}

	take(at(2, 4), sgMelati, sstG6, "sst-o11", sstLine{sstQ3, 3}) // borrowed Q3 at Gudang 6, from C
	release(at(2, 0), sgMelati, "sst-o5")                         // D: every unit back, a later day
	release(at(2, 5), sgSinar, "sst-o4")                          // the tie: o3 keeps the same instant as the last order
	take(at(3, 0), sgMelati, sstG5, "sst-o8", sstLine{sstQ1, 3}, sstLine{sstQ2, 2})
	release(at(3, 1), sgMelati, "sst-o8") // the newest take on its keys: the re-read finds o3 / o2
	take(at(3, 2), sgSinar, sstG5, "sst-o10", sstLine{sstQ7, 1})
	take(at(4, 0), sgMelati, sstG5, "sst-o12", sstLine{sstQ2, 1})
	take(at(4, 1), sgMelati, sstG5, "sst-o13", sstLine{sstQ2, 1})
	release(at(4, 2), sgMelati, "sst-o12") // an older take: the last order stays o13
	take(at(5, 0), sgMelati, sstG5, "sst-o14", sstLine{sstQ1, 5}, sstLine{sstQ2, 5}, sstLine{sstQ4, 5})
	release(at(5, 1), sgMelati, "sst-o14") // across two suppliers, three keys
	take(at(5, 2), sgMelati, sstG5, "sst-o15", sstLine{sstQ1, 1})
	take(at(5, 1), sgMelati, sstG5, "sst-o16", sstLine{sstQ1, 1}) // started before o15, committed after: o15 stays the last

	return book
}

type sstLine struct {
	product uint64
	qty     int64
}

func sstTakeRequest(team, warehouse uint64, key string, lines ...sstLine) *inventoryv1.OrderTransactionCreateRequest {
	req := &inventoryv1.OrderTransactionCreateRequest{TeamId: team, IdempotencyKey: key, WarehouseId: warehouse}
	for _, l := range lines {
		req.Lines = append(req.Lines, &inventoryv1.OrderTransactionLine{ProductId: l.product, Quantity: l.qty})
	}

	return req
}

func sstTake(t *testing.T, svc *inventory_v1.Service, ctx context.Context, team, warehouse uint64, key string, lines ...sstLine) uint64 {
	t.Helper()

	res, err := svc.OrderTransactionCreate(ctx, connect.NewRequest(sstTakeRequest(team, warehouse, key, lines...)))
	if err != nil {
		t.Fatalf("take %s: %v", key, err)
	}

	return res.Msg.GetTransactionId()
}

func sstRelease(t *testing.T, svc *inventory_v1.Service, ctx context.Context, team uint64, key string) {
	t.Helper()

	res, err := svc.OrderTransactionRelease(ctx, connect.NewRequest(&inventoryv1.OrderTransactionReleaseRequest{
		TeamId: team, IdempotencyKey: key,
	}))
	if err != nil {
		t.Fatalf("release %s: %v", key, err)
	}

	if !res.Msg.GetReleased() {
		t.Fatalf("release %s: nothing released", key)
	}
}

// ── The tests ────────────────────────────────────────────────────────────────────────────────────────────────────

// EVERY READ, OLD AGAINST THE TOTALS, on totals the writer kept through the real takes, rollbacks, transfers and a
// return — production (reading the totals since #132) against the old reads kept verbatim — and the writer really ran:
// an upsert per take and rollback, the re-read where a rollback removed a key's newest order.
func TestSoldTotals_TheTotalsEqualTheOldQueries(t *testing.T) {
	db := san_testdb.DB(t)
	sstHook(t, db)

	upserts, rereads := sstUpserts.Load(), sstRereads.Load()

	f := sstFixture(t, db)

	upserts, rereads = sstUpserts.Load()-upserts, sstRereads.Load()-rereads
	t.Logf("the writer ran %d upserts and %d last-order re-reads", upserts, rereads)

	// 16 takes naming a supplier's goods + 5 rollbacks (the fixture's), and o5's, o4's (the tie), o8's and o14's rollbacks
	// each removed some key's newest order.
	if upserts < 21 || rereads < 4 {
		t.Fatalf("the writer did not ride the takes and rollbacks: %d upserts, %d re-reads", upserts, rereads)
	}

	sstCompareAll(t, db, f.svc, sstSuppliers, sstChips)

	// The never-sold supplier has no totals row; the all-cancelled one keeps a row of zeros.
	var never, cancelled []inventory_service_models.SupplierSoldTotal

	db.Where("supplier_id = ?", sstE).Find(&never)
	db.Where("supplier_id = ?", sstD).Find(&cancelled)

	if len(never) != 0 || len(cancelled) != 1 || cancelled[0].SoldUnits != 0 || cancelled[0].Orders != 0 ||
		cancelled[0].OrdersStore != 0 || cancelled[0].OrdersSupplier != 0 || cancelled[0].LastOrderAt != nil {
		t.Fatalf("never sold %+v, all cancelled %+v — want none, and one row of zeros with no last order", never, cancelled)
	}
}

// THE MIGRATION'S BACKFILL EQUALS THE WRITER: the fixture's totals as the writer kept them, against inventory 00066's
// backfill statement — read from the migration file itself — run over the same ledger.
func TestSoldTotals_TheBackfillEqualsTheWriter(t *testing.T) {
	db := san_testdb.DB(t)

	sstFixture(t, db)

	backfill := sstBackfillStatement(t)

	err := db.Exec(`CREATE TEMP TABLE sst_writer ON COMMIT DROP AS
		SELECT * FROM inventory_supplier_sold_totals WHERE supplier_id IN ?`, sstSuppliers).Error
	if err != nil {
		t.Fatal(err)
	}

	err = db.Exec(`DELETE FROM inventory_supplier_sold_totals`).Error
	if err != nil {
		t.Fatal(err)
	}

	err = db.Exec(backfill).Error
	if err != nil {
		t.Fatalf("the migration's backfill: %v", err)
	}

	var drift, rows int64

	err = db.Raw(`SELECT
		  (SELECT COUNT(*) FROM ((SELECT * FROM inventory_supplier_sold_totals WHERE supplier_id IN ? EXCEPT TABLE sst_writer)
		                   UNION ALL (TABLE sst_writer EXCEPT SELECT * FROM inventory_supplier_sold_totals WHERE supplier_id IN ?)) d),
		  (SELECT COUNT(*) FROM sst_writer)`, sstSuppliers, sstSuppliers).Row().Scan(&drift, &rows)
	if err != nil {
		t.Fatal(err)
	}

	if drift != 0 || rows < 8 {
		t.Fatalf("writer vs the migration's backfill: %d of %d rows differ", drift, rows)
	}

	t.Logf("EQUAL writer vs backfill: %d rows, 0 differ", rows)
}

// sstBackfillStatement is inventory 00066's backfill, as the migration file holds it.
func sstBackfillStatement(t *testing.T) string {
	t.Helper()

	files, err := filepath.Glob(filepath.Join("..", "db_migrations", "*_supplier_sold_totals.sql"))
	if err != nil || len(files) != 1 {
		t.Fatalf("the totals' migration: %v %v", files, err)
	}

	raw, err := os.ReadFile(files[0])
	if err != nil {
		t.Fatal(err)
	}

	sql := strings.ReplaceAll(string(raw), "\r\n", "\n")

	start := strings.Index(sql, "WITH per_tx AS (")
	if start < 0 {
		t.Fatalf("no backfill statement in %s", files[0])
	}

	end := strings.Index(sql[start:], ";\n")
	if end < 0 || !strings.Contains(sql[start:start+end], "INSERT INTO inventory_supplier_sold_totals") {
		t.Fatalf("the backfill statement of %s does not end where expected", files[0])
	}

	return sql[start : start+end]
}

// A TAKE DRAWS IN ONE WAREHOUSE — the counters rely on it: orders_store and orders_supplier count an order once in the
// warehouse it drew in, and the store's and supplier's whole counts sum them over warehouses. Stock of one product in
// two warehouses: a take wanting more than its warehouse holds is refused (never filled from the other), and a take
// that fits writes rows of its own warehouse's batches only.
func TestSoldTotals_ATakeDrawsFromItsOwnWarehouseOnly(t *testing.T) {
	db := san_testdb.DB(t)

	suppliers := fakeSupplierService{
		fakeSuppliers: fakeSuppliers{sstA: true},
		stores:        map[uint64]inventory_v1.SupplierStore{611: {SupplierID: sstA, Live: true}},
	}
	svc := inventory_v1.NewService(db, nil, nil, suppliers, (&sentEvents{}).send,
		fakeFacts{sstQ1: {TeamID: sgMelati, ProductCode: "Q1", Name: "Q1"}}, nil, nil, nil, nil)

	sgRestock(t, svc, sgMelati, sstG5, newRack(t, svc, sstG5, "rak-one-5"), sstQ1, 3, sstA, 611)
	sgRestock(t, svc, sgMelati, sstG6, newRack(t, svc, sstG6, "rak-one-6"), sstQ1, 10, sstA, 611)

	_, err := svc.OrderTransactionCreate(ctxUser(8), connect.NewRequest(sstTakeRequest(sgMelati, sstG5, "one-wh-short", sstLine{sstQ1, 5})))
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("5 wanted at Gudang 5 holding 3 (10 at Gudang 6): %v, want refused for stock", err)
	}
	wantCase(t, err, "order_transaction_refused")

	id := sstTake(t, svc, ctxUser(8), sgMelati, sstG5, "one-wh", sstLine{sstQ1, 3})

	var rows []struct {
		LogWarehouse   uint64
		BatchWarehouse uint64
		Count          int64
	}

	err = db.Raw(`SELECT l.warehouse_id AS log_warehouse, b.warehouse_id AS batch_warehouse, l.change_count AS count
		FROM batch_logs l JOIN batches b ON b.id = l.batch_id WHERE l.transaction_id = ?`, id).Scan(&rows).Error
	if err != nil {
		t.Fatal(err)
	}

	var units int64

	for _, r := range rows {
		if r.LogWarehouse != sstG5 || r.BatchWarehouse != sstG5 {
			t.Fatalf("the take at Gudang 5 wrote a row of a Gudang %d batch (logged at %d)", r.BatchWarehouse, r.LogWarehouse)
		}

		units -= r.Count
	}

	var totals []inventory_service_models.SupplierSoldTotal

	db.Where("supplier_id = ?", sstA).Find(&totals)

	if units != 3 || len(totals) != 1 || totals[0].WarehouseID != sstG5 || totals[0].SoldUnits != 3 ||
		totals[0].Orders != 1 || totals[0].OrdersStore != 1 || totals[0].OrdersSupplier != 1 {
		t.Fatalf("took %d units; totals %+v — want 3, one Gudang 5 row counting the order once at every grain", units, totals)
	}
}

// THE LOCK ORDER (lock-order.md): the totals upsert is the stock transaction's last statement but the re-read — after
// the change report's — and its keys are in (supplier, store, product, warehouse) order, so two transactions sharing
// keys take them the same way round. A take of three keys, two suppliers, two stores; then its rollback, the newest on
// every key: the re-read follows the upsert and nothing else does.
func TestSoldTotals_TheTotalsAreTheLastLocksInKeyOrder(t *testing.T) {
	db := san_testdb.DB(t)
	sstHook(t, db)

	f := sstFixture(t, db)
	ctx := inventory_ledgers.WithNow(ctxUser(8), time.Date(2026, 11, 20, 10, 0, 0, 0, sgJakarta))

	// Q4 (C/631), Q2 (A/611), Q1 (A/612 — 611's Q1 is gone): asked in that order, written in key order.
	take := sstRecord(func() {
		sstTake(t, f.svc, ctx, sgMelati, sstG5, "sst-order", sstLine{sstQ4, 1}, sstLine{sstQ2, 1}, sstLine{sstQ1, 1})
	})

	upsert := sstAfterTheReport(t, "take", take, false)

	var keys [][4]uint64

	for i := 0; i+8 < len(upsert.Vars); i += 9 {
		keys = append(keys, [4]uint64{sstUint(t, upsert.Vars[i]), sstUint(t, upsert.Vars[i+1]), sstUint(t, upsert.Vars[i+2]),
			sstUint(t, upsert.Vars[i+3])})
	}

	want := [][4]uint64{{sstA, 611, sstQ2, sstG5}, {sstA, 612, sstQ1, sstG5}, {sstC, 631, sstQ4, sstG5}}
	if !slices.Equal(keys, want) {
		t.Fatalf("the take's totals rows in the order %v, want %v (supplier, store, product, warehouse)", keys, want)
	}

	rollback := sstRecord(func() {
		sstRelease(t, f.svc, ctx, sgMelati, "sst-order")
	})

	sstAfterTheReport(t, "rollback", rollback, true)
}

// sstAfterTheReport checks a stock transaction's statements end with the change report, then the totals upsert, then
// (a rollback of the newest orders) the re-read — and returns the upsert.
func sstAfterTheReport(t *testing.T, name string, statements []sstStatement, reread bool) sstStatement {
	t.Helper()

	var tail []sstStatement

	for _, s := range statements {
		sql := strings.TrimSpace(s.SQL)
		if strings.HasPrefix(sql, "SAVEPOINT") || strings.HasPrefix(sql, "RELEASE SAVEPOINT") {
			continue
		}

		tail = append(tail, s)
	}

	want := 2
	if reread {
		want = 3
	}

	if len(tail) < want {
		t.Fatalf("%s: %d statements", name, len(tail))
	}

	tail = tail[len(tail)-want:]

	if !strings.Contains(tail[0].SQL, "INSERT INTO inventory_stock_daily_changes") ||
		!strings.Contains(tail[1].SQL, "INSERT INTO inventory_supplier_sold_totals") ||
		(reread && !strings.Contains(tail[2].SQL, "UPDATE inventory_supplier_sold_totals")) {
		shown := make([]string, 0, len(tail))
		for _, s := range tail {
			shown = append(shown, strings.Fields(s.SQL)[0]+" "+strings.Join(strings.Fields(s.SQL)[1:4], " "))
		}

		t.Fatalf("%s's last statements: %v — want the change report, the totals upsert%s", name, shown,
			map[bool]string{true: ", the re-read", false: ""}[reread])
	}

	return tail[1]
}

func sstUint(t *testing.T, v any) uint64 {
	t.Helper()

	switch n := v.(type) {
	case uint64:
		return n
	case int64:
		return uint64(n)
	}

	t.Fatalf("a key bound as %T", v)

	return 0
}

// A RANDOM SEQUENCE — takes (one to three lines, two stores, across suppliers, a borrowed line, refusals for stock),
// cancels (often of the newest take, at the same instant as another), returns, transfers accepted and cancelled — over
// a clock that ties and crosses days: the totals equal the old reads at every grain, under every chip.
func TestSoldTotals_ARandomSequenceEqualsTheOldQueries(t *testing.T) {
	for _, seed := range []uint64{1, 7, 116} {
		t.Run(fmt.Sprintf("seed-%d", seed), func(t *testing.T) {
			sstRandomRun(t, seed, 90)
		})
	}
}

const (
	sstR1 uint64 = 4401 // Melati's: S1/711 and S1/712 at Gudang 5 (FIFO across the stores)
	sstR2 uint64 = 4402 // Melati's: S1/711 at Gudang 5; transferred to Gudang 6 now and then
	sstR3 uint64 = 4403 // Sinar's, 10% markup — S2 (no store) at Gudang 5, S3/731 at Gudang 6: Melati borrows it
	sstR4 uint64 = 4404 // Melati's: S3/731 at Gudang 5; transferred to Gudang 6 now and then
	sstR5 uint64 = 4405 // Melati's: nobody's
	sstR6 uint64 = 4406 // Sinar's: S1/712 at Gudang 6

	sstS1 uint64 = 71
	sstS2 uint64 = 72
	sstS3 uint64 = 73
)

type sstStanding struct {
	key      string
	team     uint64
	id       uint64
	lines    []sstLine
	borrowed bool
}

func sstRandomRun(t *testing.T, seed uint64, steps int) {
	t.Helper()

	db := san_testdb.DB(t)
	rng := rand.New(rand.NewPCG(seed, 116))

	suppliers := fakeSupplierService{
		fakeSuppliers: fakeSuppliers{sstS1: true, sstS2: true, sstS3: true},
		stores: map[uint64]inventory_v1.SupplierStore{
			711: {SupplierID: sstS1, Live: true}, 712: {SupplierID: sstS1, Live: true}, 731: {SupplierID: sstS3, Live: true},
		},
	}
	facts := fakeFacts{
		sstR1: {TeamID: sgMelati, ProductCode: "R1", Name: "R1"}, sstR2: {TeamID: sgMelati, ProductCode: "R2", Name: "R2"},
		sstR3: {TeamID: sgSinar, CrossMarkupBps: 1000, ProductCode: "R3", Name: "R3"},
		sstR4: {TeamID: sgMelati, ProductCode: "R4", Name: "R4"}, sstR5: {TeamID: sgMelati, ProductCode: "R5", Name: "R5"},
		sstR6: {TeamID: sgSinar, ProductCode: "R6", Name: "R6"},
	}
	sent := &sentEvents{}
	svc := inventory_v1.NewService(db, nil, nil, suppliers, sent.send, facts, nil, nil, nil, nil)
	wt := &wtFixture{svc: svc, db: db, sent: sent}

	r5 := newRack(t, svc, sstG5, "rak-rnd-5")
	r6 := newRack(t, svc, sstG6, "rak-rnd-6")

	for _, r := range []struct {
		team, warehouse, rack, product uint64
		count                          int64
		supplier, store                uint64
	}{
		{sgMelati, sstG5, r5, sstR1, 25, sstS1, 711},
		{sgMelati, sstG5, r5, sstR1, 40, sstS1, 712},
		{sgMelati, sstG5, r5, sstR2, 60, sstS1, 711},
		{sgSinar, sstG5, r5, sstR3, 50, sstS2, 0},
		{sgSinar, sstG6, r6, sstR3, 40, sstS3, 731},
		{sgMelati, sstG5, r5, sstR4, 70, sstS3, 731},
		{sgMelati, sstG5, r5, sstR5, 30, 0, 0},
		{sgSinar, sstG6, r6, sstR6, 40, sstS1, 712},
	} {
		sgRestock(t, svc, r.team, r.warehouse, r.rack, r.product, r.count, r.supplier, r.store)
	}

	clock := time.Date(2026, 11, 10, 22, 0, 0, 0, sgJakarta)
	tick := func() context.Context {
		if rng.IntN(100) >= 15 { // 15 in 100 steps keep the instant of the step before: ties
			clock = clock.Add(time.Duration(1+rng.IntN(240)) * time.Minute)
		}

		return inventory_ledgers.WithNow(ctxUser(8), clock)
	}

	// A take's time is its transaction's start, so one that waited commits after a later one: 1 take in 8 lands up to
	// two hours before the clock.
	takeTime := func() context.Context {
		ctx := tick()
		if rng.IntN(8) == 0 {
			return inventory_ledgers.WithNow(ctxUser(8), clock.Add(-time.Duration(1+rng.IntN(120))*time.Minute))
		}

		return ctx
	}

	held := func(warehouse, team, product uint64) int64 {
		var n int64

		db.Raw(`SELECT COALESCE(SUM(stock_count), 0) FROM batches WHERE warehouse_id = ? AND team_id = ? AND product_id = ?`,
			warehouse, team, product).Scan(&n)

		return n
	}

	// What each team may take where: its own products, and Melati borrowing Sinar's R3.
	menu := map[uint64]map[uint64][]uint64{
		sgMelati: {sstG5: {sstR1, sstR2, sstR3, sstR4, sstR5}, sstG6: {sstR2, sstR3, sstR4}},
		sgSinar:  {sstG5: {sstR3}, sstG6: {sstR3, sstR6}},
	}

	var standing []sstStanding

	counts := map[string]int{}

	for step := range steps {
		switch op := rng.IntN(100); {
		case op < 55: // a take
			team := sgMelati
			if rng.IntN(4) == 0 {
				team = sgSinar
			}

			warehouse := sstG5
			if rng.IntN(3) == 0 {
				warehouse = sstG6
			}

			choices := slices.Clone(menu[team][warehouse])
			rng.Shuffle(len(choices), func(i, j int) { choices[i], choices[j] = choices[j], choices[i] })

			lines := make([]sstLine, 0, 3)
			borrowed := false

			for _, product := range choices[:1+rng.IntN(min(3, len(choices)))] {
				lines = append(lines, sstLine{product, int64(1 + rng.IntN(4))})
				borrowed = borrowed || facts[product].TeamID != team
			}

			key := fmt.Sprintf("rnd-%d-%d", seed, step)

			res, err := svc.OrderTransactionCreate(takeTime(), connect.NewRequest(sstTakeRequest(team, warehouse, key, lines...)))
			if connect.CodeOf(err) == connect.CodeFailedPrecondition {
				counts["refused"]++
				continue
			}

			if err != nil {
				t.Fatalf("step %d take %s %v: %v", step, key, lines, err)
			}

			standing = append(standing, sstStanding{key: key, team: team, id: res.Msg.GetTransactionId(), lines: lines, borrowed: borrowed})
			counts["take"]++
		case op < 80: // a cancel — half the time of the newest standing take
			if len(standing) == 0 {
				continue
			}

			i := len(standing) - 1
			if rng.IntN(2) == 0 {
				i = rng.IntN(len(standing))
			}

			sstRelease(t, svc, tick(), standing[i].team, standing[i].key)
			standing = slices.Delete(standing, i, i+1)
			counts["cancel"]++
		case op < 90: // a return of a take of own goods — every unit back sound at Gudang 5
			i := slices.IndexFunc(standing, func(s sstStanding) bool { return !s.borrowed })
			if i < 0 {
				continue
			}

			s := standing[i]

			req := &inventoryv1.OrderTransactionReturnRequest{
				TeamId: sstG5, SellingTeamId: s.team, TakeTransactionId: s.id, Description: "return " + s.key,
			}

			units := map[uint64]int64{}
			for _, l := range s.lines {
				units[l.product] += l.qty
			}

			for _, product := range slices.Sorted(maps.Keys(units)) {
				req.Lines = append(req.Lines, &inventoryv1.OrderTransactionReturnLine{
					ProductId: product, ReturnProductId: product, Sound: units[product],
					Placements: []*inventoryv1.OrderTransactionReturnPlacement{{PlacementId: r5, Quantity: units[product]}},
				})
			}

			_, err := svc.OrderTransactionReturn(tick(), connect.NewRequest(req))
			if err != nil {
				t.Fatalf("step %d return %s: %v", step, s.key, err)
			}

			standing = slices.Delete(standing, i, i+1) // a returned order is not cancelled any more
			counts["return"]++
		default: // a transfer of Melati's R2 or R4 to Gudang 6 — accepted, or cancelled (its out-leg rolled back)
			product := sstR2
			if rng.IntN(2) == 0 {
				product = sstR4
			}

			n := min(held(sstG5, sgMelati, product), int64(2+rng.IntN(6)))
			if n == 0 {
				continue
			}

			tr := wt.create(t, wtLine(product, n))

			if rng.IntN(3) == 0 {
				_, err := cancelTransfer(wt, sgMelati, tr.GetId())
				if err != nil {
					t.Fatalf("step %d cancel the transfer: %v", step, err)
				}

				counts["transfer cancelled"]++

				continue
			}

			wt.ship(t, tr.GetId())

			_, err := wt.accept(tr.GetId(), 0, "", counted(itemOf(t, tr, product), n, 0, r6))
			if err != nil {
				t.Fatalf("step %d accept the transfer: %v", step, err)
			}

			counts["transfer"]++
		}
	}

	t.Logf("seed %d: %v, %d takes standing", seed, counts, len(standing))

	if counts["take"] < 20 || counts["cancel"] < 8 {
		t.Fatalf("seed %d moved too little to prove anything: %v", seed, counts)
	}

	sstCompareAll(t, db, svc, []uint64{sstS1, sstS2, sstS3}, sstChips)

	// And the writer's rows are the backfill's over the same ledger.
	var drift int64

	err := db.Exec(`CREATE TEMP TABLE sst_rnd ON COMMIT DROP AS SELECT * FROM inventory_supplier_sold_totals WHERE supplier_id IN ?`,
		[]uint64{sstS1, sstS2, sstS3}).Error
	if err == nil {
		err = db.Exec(`DELETE FROM inventory_supplier_sold_totals`).Error
	}

	if err == nil {
		err = db.Exec(sstBackfillStatement(t)).Error
	}

	if err == nil {
		err = db.Raw(`SELECT COUNT(*) FROM ((SELECT * FROM inventory_supplier_sold_totals WHERE supplier_id IN ? EXCEPT TABLE sst_rnd)
			UNION ALL (TABLE sst_rnd EXCEPT SELECT * FROM inventory_supplier_sold_totals WHERE supplier_id IN ?)) d`,
			[]uint64{sstS1, sstS2, sstS3}, []uint64{sstS1, sstS2, sstS3}).Scan(&drift).Error
	}

	if err != nil || drift != 0 {
		t.Fatalf("seed %d: writer vs backfill: %d rows differ (%v)", seed, drift, err)
	}
}
