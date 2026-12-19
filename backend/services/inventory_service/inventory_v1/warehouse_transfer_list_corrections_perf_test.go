//go:build perfaudit

package inventory_v1_test

import (
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// THE CORRECTION UNITS ON THE TRANSFER LISTS (backlog #480, warehouse_transfer.md given 39: *missing items shown on its
// row*): ONE grouped statement per page over the page's accepted transfers, by
// `warehouse_transfer_count_corrections_transfer_idx` (transfer_id, id). The book: 20 000 transfers — five selling teams
// between three warehouses, 4 in 5 accepted (the rest shipped) — each of 3 lines (60 000 `warehouse_transfer_items`),
// a door MISSING row on one accepted transfer in seven, and a Koreksi Jumlah Terima on the first line of one accepted
// transfer in ten of each team (10 → 8), every third of those corrected again (8 → 9). The list is timed WITHOUT and
// WITH the fill on this one seed in one process — without/with, then with/without, 7 runs each — and logs per case the
// statement count, both medians, how many rows carry units, and the new statement's plan. The restock list's twin is
// restock_request_list_corrections_perf_test.go (#479).
func TestPerf_WarehouseTransferListCorrectionCounts(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	now := time.Now()
	transfers := make([]models.WarehouseTransfer, 0, 20_000)

	for i := range 20_000 {
		team := uint64(2 + i%5)
		from := uint64(900 + i%3)
		status := models.TransferAccepted

		if i%5 == 4 {
			status = models.TransferShipped
		}

		transfers = append(transfers, models.WarehouseTransfer{
			TeamID:          team,
			FromWarehouseID: from,
			ToWarehouseID:   900 + (from-900+1)%3,
			Status:          status,
			CreatedByUserID: 1000*team + uint64(i%40),
			CreatedAt:       now.Add(-time.Duration(20_000-i) * time.Minute),
			UpdatedAt:       now,
		})
	}

	san_perf.SeedRows(t, quiet, &transfers)

	const columns = `transfer_id, transfer_item_id, product_id, warehouse_id, team_id, transaction_id, batch_id,
		layer_batch_id, placement_id, from_count, to_count, units_out, price_unit, total, reason`

	const from = `FROM warehouse_transfers t
		JOIN LATERAL (SELECT id, product_id FROM warehouse_transfer_items WHERE transfer_id = t.id ORDER BY id LIMIT 1) i ON TRUE
		CROSS JOIN (SELECT id FROM inventory_transactions WHERE description = 'perf-480') a
		CROSS JOIN (SELECT b.id FROM batches b JOIN inventory_transactions x ON x.id = b.transaction_id
		            WHERE x.description = 'perf-480') b
		CROSS JOIN (SELECT id FROM placements WHERE description = 'perf-480') p
		WHERE t.status = 'accepted'`

	for _, statement := range []string{
		`INSERT INTO warehouse_transfer_items (transfer_id, product_id, product_code, name, count, price_unit, total,
		                                       arrived_count)
		 SELECT t.id, 20000 + k, 'P-' || k, 'Produk ' || k, 10, 1000, 10000,
		        CASE WHEN t.status = 'accepted' THEN 10 ELSE 0 END
		 FROM warehouse_transfers t CROSS JOIN generate_series(1, 3) k`,
		`INSERT INTO warehouse_transfer_problem_items (transfer_id, product_id, problem_type, count, price_unit, total)
		 SELECT id, 20001, 'missing', 1, 1000, 1000 FROM warehouse_transfers WHERE status = 'accepted' AND id % 7 = 0`,
		`INSERT INTO inventory_transactions (warehouse_id, team_id, tx_type, create_by_user_id, description)
		 VALUES (900, 2, 'adjustment', 1, 'perf-480')`,
		`INSERT INTO placements (warehouse_id, code, name, description) VALUES (900, 'perf-480', 'perf-480', 'perf-480')`,
		`INSERT INTO batches (warehouse_id, team_id, product_id, transaction_id, price_unit, stock_count, stock_valuation,
		                      init_stock_count, init_stock_valuation)
		 SELECT 900, 2, 20001, id, 1000, 0, 0, 10, 10000 FROM inventory_transactions WHERE description = 'perf-480'`,
		`INSERT INTO warehouse_transfer_count_corrections (` + columns + `)
		 SELECT t.id, i.id, i.product_id, t.to_warehouse_id, t.team_id, a.id, b.id, b.id, p.id, 10, 8, 2, 1000, 2000, 'perf' ` +
			from + ` AND (t.id / 5) % 10 = 0`,
		`INSERT INTO warehouse_transfer_count_corrections (` + columns + `)
		 SELECT t.id, i.id, i.product_id, t.to_warehouse_id, t.team_id, a.id, b.id, b.id, p.id, 8, 9, -1, 1000, -1000, 'perf' ` +
			from + ` AND (t.id / 5) % 30 = 0`,
		`ANALYZE warehouse_transfers`,
		`ANALYZE warehouse_transfer_items`,
		`ANALYZE warehouse_transfer_problem_items`,
		`ANALYZE warehouse_transfer_count_corrections`,
	} {
		err := quiet.Exec(statement).Error
		if err != nil {
			t.Fatalf("seed: %v\n%s", err, statement)
		}
	}

	var lines, problems, corrections int64

	err := quiet.Raw(`SELECT (SELECT COUNT(*) FROM warehouse_transfer_items),
		(SELECT COUNT(*) FROM warehouse_transfer_problem_items),
		(SELECT COUNT(*) FROM warehouse_transfer_count_corrections)`).Row().Scan(&lines, &problems, &corrections)
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	t.Logf("seeded %d transfers, %d lines, %d door rows, %d correction rows", len(transfers), lines, problems, corrections)

	svc := newService(t, db)
	ctx := ctxUser(7)

	page := func(n, limit uint32) *commonv1.CommonPagination {
		return &commonv1.CommonPagination{Page: n, Limit: limit}
	}

	accepted := &inventoryv1.WarehouseTransferListFilter{
		Status: inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_ACCEPTED,
	}
	incoming := &inventoryv1.WarehouseTransferListFilter{
		Direction: inventoryv1.WarehouseTransferDirection_WAREHOUSE_TRANSFER_DIRECTION_INCOMING,
	}

	cases := []struct {
		name string
		req  *inventoryv1.WarehouseTransferListRequest
	}{
		{"selling, 20", &inventoryv1.WarehouseTransferListRequest{TeamId: 2, Page: page(1, 20)}},
		{"selling, 200", &inventoryv1.WarehouseTransferListRequest{TeamId: 2, Page: page(1, 200)}},
		{"selling, page 100 of 20", &inventoryv1.WarehouseTransferListRequest{TeamId: 2, Page: page(100, 20)}},
		{"selling, Diterima, 20", &inventoryv1.WarehouseTransferListRequest{TeamId: 2, Filter: accepted, Page: page(1, 20)}},
		{"warehouse, 20", &inventoryv1.WarehouseTransferListRequest{TeamId: 900, Page: page(1, 20)}},
		{"warehouse, 200", &inventoryv1.WarehouseTransferListRequest{TeamId: 900, Page: page(1, 200)}},
		{"warehouse, Masuk, 20", &inventoryv1.WarehouseTransferListRequest{TeamId: 900, Filter: incoming, Page: page(1, 20)}},
	}

	for _, c := range cases {
		res, err := svc.WarehouseTransferList(ctx, connect.NewRequest(c.req))
		if err != nil {
			t.Fatalf("%s warm-up: %v", c.name, err)
		}

		corrected := 0

		for _, item := range res.Msg.GetItems() {
			for _, tr := range item.GetWarehouseTransfer().GetMapData() {
				for _, line := range tr.GetItems() {
					if line.GetMissingByCorrection() != 0 {
						corrected++

						break
					}
				}
			}
		}

		var without, with []time.Duration

		queriesWithout, queriesWith := 0, 0

		measure := func(fill bool) {
			for range 7 {
				probe.Reset()

				run := func() {
					_, err = svc.WarehouseTransferList(ctx, connect.NewRequest(c.req))
				}

				if fill {
					wall, _ := probe.Measure(run)
					with = append(with, wall)
					queriesWith = probe.Count()
				} else {
					inventory_v1.WithoutTransferListCorrectionCounts(func() {
						wall, _ := probe.Measure(run)
						without = append(without, wall)
						queriesWithout = probe.Count()
					})
				}

				if err != nil {
					t.Fatalf("%s: %v", c.name, err)
				}
			}
		}

		measure(false)
		measure(true)
		measure(true)
		measure(false)

		t.Logf("%s: %d → %d queries, MEDIAN wall %v → %v, %d of %d rows with correction units", c.name,
			queriesWithout, queriesWith, san_perf.Median(without), san_perf.Median(with), corrected, len(res.Msg.GetIds()))

		probe.Reset()

		_, err = svc.WarehouseTransferList(ctx, connect.NewRequest(c.req))
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}

		for _, q := range probe.Queries() {
			if strings.Contains(q.SQL, "warehouse_transfer_count_corrections") {
				t.Logf("%s — the correction units, %v:", c.name, q.Duration)
				san_perf.Explain(t, db, q.SQL)
			}
		}
	}
}
