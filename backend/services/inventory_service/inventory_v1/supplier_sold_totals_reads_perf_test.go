//go:build perfaudit

// #132 — THE SOLD READS ON THE RUNNING SOLD TOTALS, BEFORE AND AFTER (a-supplier-keeps-running-sold-totals: "keep it only
// if faster"). On ONE seed in ONE process — backlog #116's probe volume (p116Background: SupplierGoods.md's 200 000
// batches, supplier 7 holding a tenth of them and 3 000 others, 500 000 orders × 2 rows on batches of the order's own
// warehouse, one in fifty really rolled back; supplier 8's two hot keys of 10 000 and 100 000 orders — 1.13M `order`
// rows), folded into inventory_stock_daily_changes (00042) and into inventory_supplier_sold_totals (00066's own
// backfill) — every switched read is first proven EQUAL at volume (the old read kept verbatim in
// supplier_sold_totals_test.go against production), then timed old → new → new → old, each a median of several runs
// after a warm-up (enough for pgx's prepared statements to go generic, as production runs them):
//
//	SupplierGoods            the whole RPC, its sold read swapped back to the ledger's (inventory_v1.WithSupplierGoodsSold)
//	SupplierStoreProductGoods the Produk tab's page, sstOldStoreProductGoods against production
//	SupplierIDsByFigure      the Terjual band, the fold query (sstOldFoldBand) against production
//
// Lines to quote: `S132 PAIR <case> | before <median> · <median> | after <median> · <median>`.
//
//	go test -tags perfaudit -p 1 -timeout 20m -run TestPerf_SoldTotals_Reads -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// s132Time is the median wall time of `runs` calls of fn after one warm-up, logged with its spread.
func s132Time(t *testing.T, name string, runs int, fn func() error) time.Duration {
	t.Helper()

	err := fn()
	if err != nil {
		t.Fatalf("%s warm-up: %v", name, err)
	}

	walls := make([]time.Duration, 0, runs)

	for range runs {
		start := time.Now()

		err = fn()
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}

		walls = append(walls, time.Since(start))
	}

	slices.Sort(walls)

	t.Logf("S132 TIME %s runs=%d median=%v min=%v max=%v", name, runs, walls[len(walls)/2], walls[0], walls[len(walls)-1])

	return walls[len(walls)/2]
}

// s132Pair times old → new → new → old on the seed and logs both medians of each.
func s132Pair(t *testing.T, name string, runs int, old, now func() error) {
	t.Helper()

	o1 := s132Time(t, "BEFORE "+name, runs, old)
	n1 := s132Time(t, "AFTER "+name, runs, now)
	n2 := s132Time(t, "AFTER "+name, runs, now)
	o2 := s132Time(t, "BEFORE "+name, runs, old)

	t.Logf("S132 PAIR %s | before %v · %v | after %v · %v", name, o1, o2, n1, n2)
}

func s132Explain(t *testing.T, db *gorm.DB, name, sql string, args ...any) {
	t.Helper()

	var plan []string

	err := db.Raw("EXPLAIN (ANALYZE, BUFFERS) "+sql, args...).Scan(&plan).Error
	if err != nil {
		t.Fatalf("explain %s: %v", name, err)
	}

	t.Logf("S132 PLAN %s:\n%s", name, strings.Join(plan, "\n"))
}

func TestPerf_SoldTotals_Reads(t *testing.T) {
	p116Vacuum(t, "batches", "batch_logs", "inventory_transactions", "inventory_stock_daily_changes",
		"inventory_supplier_sold_totals")

	db := san_testdb.DB(t)
	ctx := context.Background()

	start := time.Now()

	p116Background(t, db)
	perfFoldDailyChanges(t, db)
	perfFoldSoldTotals(t, db)

	t.Logf("S132 seed: %v", time.Since(start))

	var counts struct {
		OrderRows, BigRows, HotRows, Totals, BigTotals, Fold int64
	}

	err := db.Raw(`SELECT
		  (SELECT COUNT(*) FROM batch_logs WHERE change_type = 'order') AS order_rows,
		  (SELECT COUNT(*) FROM batch_logs l JOIN batches b ON b.id = l.batch_id WHERE l.change_type = 'order' AND b.supplier_id = 7) AS big_rows,
		  (SELECT COUNT(*) FROM batch_logs l JOIN batches b ON b.id = l.batch_id WHERE l.change_type = 'order' AND b.supplier_id = 8) AS hot_rows,
		  (SELECT COUNT(*) FROM inventory_supplier_sold_totals) AS totals,
		  (SELECT COUNT(*) FROM inventory_supplier_sold_totals WHERE supplier_id = 7) AS big_totals,
		  (SELECT COUNT(*) FROM inventory_stock_daily_changes WHERE change_type = 'order') AS fold`).Scan(&counts).Error
	if err != nil {
		t.Fatal(err)
	}

	t.Logf("S132 volume: %d order rows (supplier 7: %d, supplier 8: %d), %d totals rows (supplier 7: %d), %d fold order rows",
		counts.OrderRows, counts.BigRows, counts.HotRows, counts.Totals, counts.BigTotals, counts.Fold)

	if counts.OrderRows < 1_000_000 || counts.Totals == 0 {
		t.Fatalf("the seed is not the probe's volume: %+v", counts)
	}

	svc := inventory_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil, nil)

	page := make([]uint64, 0, 50)
	for i := range 50 {
		page = append(page, 101+uint64(i)*3)
	}

	bigPage := append([]uint64{perfBigSupplier}, page[:49]...)

	var bigHouse uint64

	err = db.Raw(`SELECT warehouse_id FROM batches WHERE supplier_id = 7 GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1`).Scan(&bigHouse).Error
	if err != nil {
		t.Fatal(err)
	}

	// ── SupplierGoods: the whole RPC, old sold read against the totals ───────────────────────────────────────────────
	type goodsCase struct {
		name      string
		group     inventoryv1.SupplierGoodsGroup
		warehouse uint64
		ids       []uint64
		runs      int
	}

	supplier := inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_SUPPLIER
	store := inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_STORE
	warehouse := inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_WAREHOUSE

	goods := []goodsCase{
		{"SupplierGoods list page of 50", supplier, 0, page, 5},
		{"SupplierGoods list page with the big supplier", supplier, 0, bigPage, 5},
		{"SupplierGoods big supplier (its page's summary)", supplier, 0, []uint64{perfBigSupplier}, 5},
		{"SupplierGoods big supplier by store (Toko tab)", store, 0, []uint64{perfBigSupplier}, 5},
		{"SupplierGoods big supplier by warehouse (Gudang terkait)", warehouse, 0, []uint64{perfBigSupplier}, 5},
		{"SupplierGoods big supplier by store under its chip", store, bigHouse, []uint64{perfBigSupplier}, 5},
		{"SupplierGoods big supplier under its chip", supplier, bigHouse, []uint64{perfBigSupplier}, 5},
		{"SupplierGoods small supplier by warehouse", warehouse, 0, []uint64{101}, 5},
		{"SupplierGoods hot supplier 8 (110k orders on 2 keys) by store", store, 0, []uint64{8}, 5},
	}

	for _, c := range goods {
		read := func() (*connect.Response[inventoryv1.SupplierGoodsResponse], error) {
			return svc.SupplierGoods(ctx, connect.NewRequest(&inventoryv1.SupplierGoodsRequest{
				TeamId: 100, SupplierIds: c.ids, Group: c.group, WarehouseId: c.warehouse,
			}))
		}

		now, err := read()
		if err != nil {
			t.Fatal(err)
		}

		var before *connect.Response[inventoryv1.SupplierGoodsResponse]

		inventory_v1.WithSupplierGoodsSold(sstOldSoldRead, func() {
			before, err = read()
		})
		if err != nil {
			t.Fatal(err)
		}

		if !proto.Equal(before.Msg, now.Msg) || len(now.Msg.GetRows()) == 0 {
			t.Fatalf("%s at volume: the old read answers %d rows, the totals %d — not the same answer", c.name,
				len(before.Msg.GetRows()), len(now.Msg.GetRows()))
		}

		t.Logf("S132 EQUAL at volume, %s: %d rows, the same message", c.name, len(now.Msg.GetRows()))

		s132Pair(t, c.name, c.runs,
			func() error {
				var err error

				inventory_v1.WithSupplierGoodsSold(sstOldSoldRead, func() {
					_, err = read()
				})

				return err
			},
			func() error {
				_, err := read()

				return err
			})
	}

	// The sold statement alone, for the big supplier by store — the part the switch changed.
	s132Pair(t, "sold statement alone, big supplier by store", 5,
		func() error {
			_, err := sstOldSold(db, "b.supplier_channel_id", 0, []uint64{perfBigSupplier})

			return err
		},
		func() error {
			_, err := sstTotalsSold(db, store, 0, []uint64{perfBigSupplier})

			return err
		})

	s132Explain(t, db, "AFTER sold, big supplier by store",
		`SELECT supplier_id, store_id AS k, SUM(sold_units) AS sold, SUM(orders_store) AS orders, MAX(last_order_at) AS last_order
		 FROM inventory_supplier_sold_totals WHERE supplier_id IN (7) GROUP BY supplier_id, k ORDER BY supplier_id, k`)

	// ── The Produk tab: a page of pairs, old against production ─────────────────────────────────────────────────────
	type pairCase struct {
		name     string
		supplier uint64
		chip     uint64
		pairs    []inventory_v1.StoreProduct
	}

	produk := []pairCase{
		{"SupplierStoreProductGoods 20 pairs of the big supplier", perfBigSupplier, 0, p116PairsAt(t, db, perfBigSupplier, 0, 20)},
		{"SupplierStoreProductGoods 200 pairs of the big supplier", perfBigSupplier, 0, p116PairsAt(t, db, perfBigSupplier, 0, 200)},
		{"SupplierStoreProductGoods 200 pairs of the big supplier under its chip", perfBigSupplier, bigHouse,
			p116PairsAt(t, db, perfBigSupplier, bigHouse, 200)},
		{"SupplierStoreProductGoods hot supplier 8's pairs (10k and 100k orders)", 8, 0, p116Pairs(t, db, 8, 10)},
		{"SupplierStoreProductGoods a small supplier's pairs", 101, 0, p116Pairs(t, db, 101, 50)},
	}

	for _, c := range produk {
		old, err := sstOldStoreProductGoods(ctx, db, c.supplier, c.chip, c.pairs)
		if err != nil {
			t.Fatal(err)
		}

		now, err := inventory_v1.SupplierStoreProductGoods(ctx, db, c.supplier, c.chip, c.pairs)
		if err != nil {
			t.Fatal(err)
		}

		if diff := p116DiffPairs(old, now); diff != "" || len(now) == 0 {
			t.Fatalf("%s at volume: old vs production (the totals): %s (%d pairs)", c.name, diff, len(now))
		}

		t.Logf("S132 EQUAL at volume, %s: %d pairs", c.name, len(now))

		s132Pair(t, c.name, 5,
			func() error {
				_, err := sstOldStoreProductGoods(ctx, db, c.supplier, c.chip, c.pairs)

				return err
			},
			func() error {
				_, err := inventory_v1.SupplierStoreProductGoods(ctx, db, c.supplier, c.chip, c.pairs)

				return err
			})
	}

	// ── The Terjual band: the fold query against production, every pill's question ─────────────────────────────────
	bands := [][2]int64{{500, 0}, {500, 1_000}, {1_000, 2_500}, {2_500, 5_000}, {5_000, 0}, {100, 200}, {0, 0}}

	for _, band := range bands {
		fold, err := sstOldFoldBand(db, band[0], band[1])
		if err != nil {
			t.Fatal(err)
		}

		now, err := svc.SupplierIDsByFigure(ctx, inventory_v1.SupplierFigureSold, band[0], band[1])
		if err != nil {
			t.Fatal(err)
		}

		ledger := ledgerSoldIDs(t, db, band[0], band[1])

		if !slices.Equal(fold, now) || !slices.Equal(ledger, now) {
			t.Fatalf("Terjual %v at volume: ledger %d ids, fold %d ids, production (the totals) %d ids", band, len(ledger),
				len(fold), len(now))
		}

		t.Logf("S132 EQUAL at volume, Terjual %v: %d ids (ledger = fold = totals)", band, len(now))
	}

	for _, band := range [][2]int64{{500, 0}, {500, 1_000}, {2_500, 5_000}} {
		s132Pair(t, fmt.Sprintf("Terjual band %v", band), 5,
			func() error {
				_, err := sstOldFoldBand(db, band[0], band[1])

				return err
			},
			func() error {
				_, err := svc.SupplierIDsByFigure(ctx, inventory_v1.SupplierFigureSold, band[0], band[1])

				return err
			})
	}

	s132Explain(t, db, "AFTER Terjual ≥ 500",
		`SELECT t.supplier_id FROM inventory_supplier_sold_totals AS t WHERE t.supplier_id <> 0
		 GROUP BY t.supplier_id HAVING SUM(t.sold_units) >= 500 ORDER BY t.supplier_id`)
}
