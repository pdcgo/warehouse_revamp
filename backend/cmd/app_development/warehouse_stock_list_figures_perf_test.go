//go:build perfaudit

// Performance audit for WarehouseStockList's figures, owner filter and totals (backlog #446 phase B — the-warehouse-
// product-pages-take-the-selling-shape): the screen's request (PRODUCT, STOCK, FIGURES, TOTALS, REPRINT_WAITING, a page
// of 20) against today's (PRODUCT, STOCK, REPRINT_WAITING), through the REAL wiring — inventory's reads, product_service's
// SearchAmong through the composition root's reader — on one probed database.
//
//	go test -tags perfaudit -p 1 -run TestPerf_WarehouseStockListFigures -v ./backend/cmd/app_development/
package main

import (
	"context"
	"database/sql"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
)

const (
	// Holds 20 000 products, five batches each — the measured warehouse.
	perfFigWarehouse uint64 = 9_300_001
	// Holds 5 000 others, five batches each, its own counts — the fence.
	perfFigOther uint64 = 9_300_002
	// The owner filter's team: one of the twenty owners, 1 000 of the held products.
	perfFigOwner uint64 = 9_400_007
)

// perfFigVolume seeds the measured warehouse:
//
//	products              25 000   20 owner teams; names from 10 garments × 10 colours, so "kaos" matches one in ten
//	batches              125 000   W 20 000 × 5 at five prices (one product in ten emptied) · W2 5 000 × 5
//	product_placements    50 000   every held product on two of its warehouse's 40 racks
//	product_placement_logs 54 000  a restock row per shelf row, and a recount (adjustment) on one product in five at W
//	opname                10 000   one FINISHED count at W over five owners' products (2 racks each) · 10 000 at W2
//	product_tag_links      1 000   one tag on one held product in twenty
//
// Set-based SQL, every row marked so its dependents find it.
func perfFigVolume(t *testing.T, db *gorm.DB) uint64 {
	t.Helper()

	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	statements := []string{
		`INSERT INTO products (team_id, product_code, name, archived)
		 SELECT 9400000 + g % 20, 'PFX-' || g,
		        (ARRAY['Kaos','Kemeja','Celana','Jaket','Topi','Sepatu','Tas','Sarung','Hijab','Rok'])[1 + g % 10] || ' ' ||
		        (ARRAY['Polos','Hitam','Putih','Merah','Biru','Hijau','Kuning','Abu','Navy','Coklat'])[1 + (g / 10) % 10] ||
		        ' ' || g,
		        g % 50 = 0
		 FROM generate_series(1, 25000) g`,

		`INSERT INTO inventory_transactions (warehouse_id, team_id, tx_type, create_by_user_id, description)
		 VALUES (9300001, 9400000, 'restock', 1, 'perf-fig')`,

		// Five batches per product, at five prices; one product in ten emptied to 0.
		`INSERT INTO batches (warehouse_id, team_id, product_id, transaction_id, price_unit, stock_count, stock_valuation,
		                      init_stock_count, init_stock_valuation)
		 SELECT CASE WHEN p.n <= 20000 THEN 9300001 ELSE 9300002 END, p.team_id, p.id, t.id, 1000 + k * 100,
		        CASE WHEN p.n % 10 = 0 THEN 0 ELSE 4 END,
		        CASE WHEN p.n % 10 = 0 THEN 0 ELSE 4 * (1000 + k * 100) END, 4, 4 * (1000 + k * 100)
		 FROM (SELECT id, team_id, row_number() OVER (ORDER BY id) AS n FROM products WHERE product_code LIKE 'PFX-%') p
		 CROSS JOIN generate_series(1, 5) k
		 CROSS JOIN (SELECT id FROM inventory_transactions WHERE description = 'perf-fig') t`,

		`INSERT INTO placements (warehouse_id, code, name)
		 SELECT w, 'perf-fig-' || w || '-' || g, 'Rak'
		 FROM generate_series(1, 40) g CROSS JOIN (VALUES (9300001), (9300002)) AS ws(w)`,

		// Every held product on two racks, its 20 units (0 when emptied) split 10 + 10.
		`INSERT INTO product_placements (team_id, warehouse_id, product_id, placement_id, stock_count)
		 SELECT h.team_id, h.warehouse_id, h.product_id, r.id, CASE WHEN h.units = 0 THEN 0 ELSE 10 END
		 FROM (SELECT warehouse_id, team_id, product_id, SUM(stock_count) AS units FROM batches
		       WHERE warehouse_id IN (9300001, 9300002) GROUP BY warehouse_id, team_id, product_id) h
		 CROSS JOIN LATERAL (
		   SELECT id FROM placements p
		   WHERE p.warehouse_id = h.warehouse_id AND p.code LIKE 'perf-fig-%'
		   ORDER BY (p.id + h.product_id) % 40
		   LIMIT 2
		 ) r`,

		// The ledger: a restock row per shelf row, 30 days ago; a recount on one product in five at W, 3 days ago.
		`INSERT INTO product_placement_logs (warehouse_id, team_id, product_id, placement_id, transaction_id, change_type,
		                                     stock_change, stock_after, created_at)
		 SELECT pp.warehouse_id, pp.team_id, pp.product_id, pp.placement_id, t.id, 'restock', 10, 10, NOW() - INTERVAL '30 days'
		 FROM product_placements pp
		 CROSS JOIN (SELECT id FROM inventory_transactions WHERE description = 'perf-fig') t
		 WHERE pp.warehouse_id IN (9300001, 9300002)`,

		`INSERT INTO product_placement_logs (warehouse_id, team_id, product_id, placement_id, transaction_id, change_type,
		                                     stock_change, stock_after, created_at)
		 SELECT DISTINCT ON (pp.product_id) pp.warehouse_id, pp.team_id, pp.product_id, pp.placement_id, t.id, 'adjustment', 0,
		        pp.stock_count, NOW() - INTERVAL '3 days'
		 FROM product_placements pp
		 CROSS JOIN (SELECT id FROM inventory_transactions WHERE description = 'perf-fig') t
		 WHERE pp.warehouse_id = 9300001 AND pp.product_id % 5 = 0
		 ORDER BY pp.product_id, pp.placement_id`,

		// One FINISHED count at each warehouse, ten days ago, over five owners' products.
		`INSERT INTO opname_sessions (warehouse_id, status, plan, created_by_id, finalized_by_id, finalized_at, created_at)
		 SELECT w, 'finish', 'team', 1, 1, NOW() - INTERVAL '10 days', NOW() - INTERVAL '11 days'
		 FROM (VALUES (9300001), (9300002)) AS ws(w)`,

		`INSERT INTO opname_session_snapshots (warehouse_id, team_id, product_id, placement_id, opname_session_id, status,
		                                       system_stock_count, recounted_stock_count, recounted, released_at, created_at)
		 SELECT pp.warehouse_id, pp.team_id, pp.product_id, pp.placement_id, o.id, 'counted', pp.stock_count, pp.stock_count,
		        TRUE, NOW() - INTERVAL '10 days', NOW() - INTERVAL '11 days'
		 FROM product_placements pp
		 JOIN opname_sessions o ON o.warehouse_id = pp.warehouse_id AND o.status = 'finish' AND o.created_by_id = 1
		 WHERE pp.warehouse_id IN (9300001, 9300002) AND (pp.team_id % 20 < 5 OR pp.warehouse_id = 9300002)`,

		`INSERT INTO product_tags (name, type) VALUES ('perf-fig-tag', 'custom')`,

		`INSERT INTO product_tag_links (product_id, tag_id)
		 SELECT b.product_id, t.id
		 FROM (SELECT DISTINCT product_id FROM batches WHERE warehouse_id = 9300001) b
		 CROSS JOIN (SELECT id FROM product_tags WHERE name = 'perf-fig-tag') t
		 WHERE b.product_id % 20 = 3`,
	}

	for _, statement := range statements {
		err := quiet.Exec(statement).Error
		if err != nil {
			t.Fatalf("figures seed: %v\n%s", err, statement)
		}
	}

	for _, table := range []string{
		"products", "inventory_transactions", "batches", "placements", "product_placements", "product_placement_logs",
		"opname_sessions", "opname_session_snapshots", "product_tags", "product_tag_links",
	} {
		err := quiet.Exec("ANALYZE " + table).Error
		if err != nil {
			t.Fatalf("analyze %s: %v", table, err)
		}
	}

	var tag uint64

	err := quiet.Raw(`SELECT id FROM product_tags WHERE name = 'perf-fig-tag'`).Scan(&tag).Error
	if err != nil {
		t.Fatalf("the tag: %v", err)
	}

	return tag
}

// perfFigCase is one measured request: its filter and the slices it asks.
type perfFigCase struct {
	name   string
	filter *inventoryv1.WarehouseStockListFilter
	types  []inventoryv1.WarehouseStockListDataType
}

// perfFigToday is the list's request before the figures: a row of the screen and the reprint count.
var perfFigToday = []inventoryv1.WarehouseStockListDataType{
	inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_PRODUCT,
	inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_STOCK,
	inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_REPRINT_WAITING,
}

func TestPerf_WarehouseStockListFigures(t *testing.T) {
	raw := san_testdb.DB(t)
	tag := perfFigVolume(t, raw)
	// The list reads the links (a-warehouses-product-list-is-its-links): every held product linked, as inventory 00077 does.
	perfLinkWhatTheBatchesName(t, raw)

	db, probe := san_perf.Wrap(raw)
	inventory := inventory_v1.NewService(db, nil, nil, nil, nil, NewInventoryProductReader(product_v1.NewService(db, nil, nil, nil, nil, nil)), nil, nil, nil, nil)
	ctx := context.Background()

	list := func(filter *inventoryv1.WarehouseStockListFilter, types []inventoryv1.WarehouseStockListDataType) *inventoryv1.WarehouseStockListResponse {
		res, err := inventory.WarehouseStockList(ctx, connect.NewRequest(&inventoryv1.WarehouseStockListRequest{
			WarehouseId: perfFigWarehouse,
			Filter:      filter,
			DataRequest: types,
			Page:        &commonv1.CommonPagination{Page: 1, Limit: 20},
		}))
		if err != nil {
			t.Fatalf("list %v: %v", filter, err)
		}

		return res.Msg
	}

	cases := []perfFigCase{
		{"today · no filter", &inventoryv1.WarehouseStockListFilter{}, perfFigToday},
		{"today · q=kaos", &inventoryv1.WarehouseStockListFilter{Q: "kaos"}, perfFigToday},
		{"today · a tag", &inventoryv1.WarehouseStockListFilter{TagIds: []uint64{tag}}, perfFigToday},
	}
	cases = append(cases, perfFigScreenCases(tag)...)

	measure := func(c perfFigCase) {
		// Warm-up: schema reflection and the pool are not the RPC's cost; five more, so pgx's generic plan is in.
		first := list(c.filter, c.types)
		for range 5 {
			list(c.filter, c.types)
		}

		walls := make([]time.Duration, 0, 7)
		count := 0

		for range 7 {
			probe.Reset()

			wall, _ := probe.Measure(func() {
				list(c.filter, c.types)
			})

			walls = append(walls, wall)
			count = probe.Count()
		}

		t.Logf("RESULT %s: median wall %v, %d statements — %d rows of %d", c.name, san_perf.Median(walls), count,
			len(first.GetIds()), first.GetPageInfo().GetTotalItems())
		probe.Report(t, c.name)
	}

	for _, c := range cases {
		measure(c)
	}

	perfFigTotalsBeforeAfter(t, raw)

	perfFigExplain(t, raw, probe, list, tag)
	perfFigCandidateIndexes(t, raw, measure)
}

// perfFigTotalsBeforeAfter times the summary cards' nothing-narrows statement before and after #563
// (a-warehouses-product-list-is-its-links) on the same seed, in one process: the whole warehouse's shelves and batches,
// against the same sums held to the warehouse's links. The two sum the same here (every held product is linked).
func perfFigTotalsBeforeAfter(t *testing.T, raw *gorm.DB) {
	t.Helper()

	const totals = `SELECT o.stocked, o.units, v.value
		FROM (SELECT COUNT(*) FILTER (WHERE x.on_hand > 0) AS stocked, COALESCE(SUM(x.on_hand), 0) AS units
		      FROM (SELECT warehouse_id, product_id, SUM(stock_count) AS on_hand FROM product_placements
		            WHERE warehouse_id = @w %s GROUP BY warehouse_id, product_id) x) o
		CROSS JOIN (SELECT COALESCE(SUM(stock_valuation), 0) AS value FROM batches WHERE warehouse_id = @w %s) v`

	const linked = `AND product_id IN (SELECT product_id FROM warehouse_products WHERE warehouse_id = @w)`

	type sums struct {
		Stocked int64
		Units   int64
		Value   float64
	}

	var answers [2]sums

	for i, c := range []struct{ name, sql string }{
		{"before · the whole warehouse", fmt.Sprintf(totals, "", "")},
		{"after  · its links", fmt.Sprintf(totals, linked, linked)},
	} {
		walls := make([]time.Duration, 0, 7)

		for run := range 12 {
			start := time.Now()

			err := raw.Raw(c.sql, sql.Named("w", perfFigWarehouse)).Scan(&answers[i]).Error
			if err != nil {
				t.Fatalf("%s: %v", c.name, err)
			}

			// Five warm-ups, so pgx's generic plan is in, as the RPC's own measure does.
			if run >= 5 {
				walls = append(walls, time.Since(start))
			}
		}

		t.Logf("TOTALS %s: median %v — %+v", c.name, san_perf.Median(walls), answers[i])
	}

	if answers[0] != answers[1] {
		t.Fatalf("the two totals differ on a seed where every held product is linked: %+v vs %+v", answers[0], answers[1])
	}
}
