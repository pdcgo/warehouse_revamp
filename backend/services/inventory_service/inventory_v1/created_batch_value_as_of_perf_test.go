//go:build perfaudit

// Performance audit for CreatedBatchValueAsOf (the audit-rpc-performance skill — #560 phase C, the selling Neraca's
// Modal): a seller's created batches received by a day's end, over inventory_metric_perf_test.go's busy year
// (perfStockReportBackground: 20 000 restock transactions, 200 000 batches, 2 000 transfers) plus, over the same year:
//
//	inventory_transactions  + 1 200 create_batch (40 per seller × 30 sellers) + 20 000 order transactions
//	batches                 + 12 000 minted (10 per created batch, 60 units each)
//	batch_logs              + 12 000 mint rows + 2 400 claim rows on OLD batches (create_batch, 2 per Terima)
//	                        + 600 000 sale rows (each minted batch sold one unit at a time, 50 rows)
//
// The sale rows are the read's risk: a minted batch's mint row sits among every later row of that batch, so a plan
// walking batch_logs by batch would read all of them; by transaction it reads the Terima's rows alone. Beside it, the
// two reads the Neraca's inventory source already made (Ready stock at the day, the transfers in transit) on the same
// seed: the BEFORE of InventoryValueAsOf, which now makes all three.
//
//	go test -tags perfaudit -p 1 -run TestPerf_CreatedBatchValueAsOf -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// perfCreatedBatchYear is a year of created batches, their claims and their sales (see the file's head).
func perfCreatedBatchYear(t *testing.T, db *gorm.DB) {
	t.Helper()

	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	statements := []string{
		`INSERT INTO inventory_transactions (warehouse_id, team_id, tx_type, description, created_at)
		 SELECT 5 + (g % 20), 100 + (g % 30), 'create_batch', 'perf-created-' || g, NOW() - ((g % 365) || ' days')::interval
		 FROM generate_series(1, 1200) g`,

		`INSERT INTO batches (warehouse_id, team_id, product_id, transaction_id, supplier_id, price_unit, stock_count,
		                      stock_valuation, init_stock_count, init_stock_valuation, created_at)
		 SELECT t.warehouse_id, t.team_id, 1000 + ((t.id * 10 + k) % 10000), t.id, k % 25, 12500, 10, 125000, 60,
		        750000, t.created_at
		 FROM inventory_transactions t CROSS JOIN generate_series(0, 9) k WHERE t.description LIKE 'perf-created-%'`,

		// The mint row of each minted batch, on the Terima's clock.
		`INSERT INTO batch_logs (warehouse_id, team_id, batch_id, transaction_id, change_type, change_count,
		                         change_valuation, stock_count_after, stock_valuation_after, price_unit_after, created_at)
		 SELECT b.warehouse_id, b.team_id, b.id, b.transaction_id, 'create_batch', 60, 750000, 60, 750000, 12500,
		        t.created_at
		 FROM batches b JOIN inventory_transactions t ON t.id = b.transaction_id
		 WHERE t.description LIKE 'perf-created-%'`,

		// Each Terima claimed 1 unit back into each of 2 OLD batches of its seller here — create_batch rows the read must
		// leave out.
		`INSERT INTO batch_logs (warehouse_id, team_id, batch_id, transaction_id, change_type, change_count,
		                         change_valuation, stock_count_after, stock_valuation_after, price_unit_after, created_at)
		 SELECT t.warehouse_id, t.team_id, o.id, t.id, 'create_batch', 1, 15000, 2, 30000, 15000, t.created_at
		 FROM inventory_transactions t
		 CROSS JOIN LATERAL (SELECT id FROM batches
		                     WHERE warehouse_id = t.warehouse_id AND team_id = t.team_id AND transaction_id <> t.id
		                     ORDER BY id LIMIT 2) o
		 WHERE t.description LIKE 'perf-created-%'`,

		`INSERT INTO inventory_transactions (warehouse_id, team_id, tx_type, description, created_at)
		 SELECT 5 + (g % 20), 100 + (g % 30), 'order', 'perf-sale-' || g, NOW() - ((g % 365) || ' days')::interval
		 FROM generate_series(1, 20000) g`,

		// 50 sales of one unit from each minted batch.
		`WITH s AS (SELECT MIN(id) AS lo FROM inventory_transactions WHERE description LIKE 'perf-sale-%')
		 INSERT INTO batch_logs (warehouse_id, team_id, batch_id, transaction_id, change_type, change_count,
		                         change_valuation, stock_count_after, stock_valuation_after, price_unit_after, created_at)
		 SELECT b.warehouse_id, b.team_id, b.id, s.lo + ((b.id * 50 + k) % 20000), 'order', -1, -12500, 59 - k,
		        (59 - k) * 12500.0, 12500, NOW() - ((k % 300) || ' days')::interval
		 FROM batches b JOIN inventory_transactions t ON t.id = b.transaction_id AND t.description LIKE 'perf-created-%'
		 CROSS JOIN generate_series(0, 49) k CROSS JOIN s`,
	}

	for _, statement := range statements {
		err := quiet.Exec(statement).Error
		if err != nil {
			t.Fatalf("created batches' year: %v\n%s", err, statement)
		}
	}

	for _, table := range []string{"inventory_transactions", "batches", "batch_logs"} {
		err := quiet.Exec("ANALYZE " + table).Error
		if err != nil {
			t.Fatalf("analyze %s: %v", table, err)
		}
	}
}

func TestPerf_CreatedBatchValueAsOf(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	perfStockReportBackground(t, db)
	perfCreatedBatchYear(t, db)

	svc := inventory_v1.NewService(db, nil, nil, nil, (&sentEvents{}).send, perfFacts(20), nil, nil, nil, nil)

	seller := asRole(1, role_basev1.Role_ROLE_SELLING_OWNER)
	today := time.Now().In(metricWIB)
	day := func(back int) string { return today.AddDate(0, 0, -back).Format("2006-01-02") }

	created := func(team uint64, back int) func(int) error {
		return func(int) error {
			_, err := svc.CreatedBatchValueAsOf(seller, connect.NewRequest(&inventoryv1.CreatedBatchValueAsOfRequest{
				TeamId: team, Day: day(back),
			}))

			return err
		}
	}

	// THE BEFORE — what InventoryValueAsOf read until now, on this seed: Ready stock at the day, then in transit.
	ready := func(back int) func(int) error {
		return func(int) error {
			_, err := svc.MetricData(seller, connect.NewRequest(&inventoryv1.MetricDataRequest{
				TeamId: 100, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
				Filters: []*analytic_basev1.FilterItem{windowOf(day(back), day(back)),
					{F: &analytic_basev1.FilterItem_TeamFilter{TeamFilter: &analytic_basev1.TeamFilter{TeamId: 100}}}},
				MetricIds: []string{readyMetricID},
			}))

			return err
		}
	}

	inTransit := func(back int) func(int) error {
		return func(int) error {
			_, err := svc.WarehouseTransferInTransitAsOf(seller, connect.NewRequest(&inventoryv1.WarehouseTransferInTransitAsOfRequest{
				TeamId: 100, Day: day(back),
			}))

			return err
		}
	}

	perfRun(t, db, probe, "BEFORE ready stock at today, seller", 1, ready(0))
	perfRun(t, db, probe, "BEFORE in transit as of today, seller", 1, inTransit(0))
	perfRun(t, db, probe, "NEW created batches as of today, seller (40 Terimas, 400 batches, 20 000 sale rows)", 1, created(100, 0))
	perfRun(t, db, probe, "NEW created batches as of 180 days ago, seller", 1, created(100, 180))
	perfRun(t, db, probe, "NEW created batches as of today, a seller with none", 1, created(140, 0))
	perfRun(t, db, probe, "NEW created batches as of today, a warehouse (owns none)", 1, created(otWarehouse, 0))

	// The GENERIC plan the server switches to after five runs of one prepared statement (the team bound): the same
	// SQL as the handler, PREPAREd, EXPLAINed under force_generic_plan.
	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	err := quiet.Exec(fmt.Sprintf(`PREPARE cbv_generic(bigint) AS
SELECT COALESCE(SUM(units), 0)::bigint AS units, COALESCE(SUM(value), 0)::float8 AS value
FROM (
  SELECT l.change_count AS units, l.change_valuation AS value
  FROM inventory_transactions x
  JOIN batches b ON b.transaction_id = x.id AND b.team_id = $1
  JOIN batch_logs l ON l.batch_id = b.id AND l.transaction_id = x.id
  WHERE x.team_id = $1 AND x.tx_type = 'create_batch'
    AND l.created_at < (DATE '%[1]s' + 1)::timestamp AT TIME ZONE 'Asia/Jakarta'
  UNION ALL
  SELECT l.change_count, l.change_valuation
  FROM (
    SELECT DISTINCT c.transaction_id
    FROM restocks r
    JOIN restock_count_corrections c ON c.restock_id = r.id
    WHERE r.team_id = $1 AND r.kind = 'create_batch'
    OFFSET 0) AS k
  JOIN batch_logs l ON l.transaction_id = k.transaction_id
  WHERE l.team_id = $1 AND l.change_type = 'create_batch_correction'
    AND l.created_at < (DATE '%[1]s' + 1)::timestamp AT TIME ZONE 'Asia/Jakarta'
) AS created`, day(0))).Error
	if err != nil {
		t.Fatalf("prepare: %v", err)
	}

	for _, mode := range []string{"force_generic_plan", "auto"} {
		err = quiet.Exec("SET LOCAL plan_cache_mode = " + mode).Error
		if err != nil {
			t.Fatalf("plan_cache_mode %s: %v", mode, err)
		}

		var plan []string

		err = quiet.Raw("EXPLAIN (ANALYZE, BUFFERS) EXECUTE cbv_generic(100)").Scan(&plan).Error
		if err != nil {
			t.Fatalf("explain %s: %v", mode, err)
		}

		t.Logf("\nplan_cache_mode = %s\n%s\n", mode, joinLines(plan))
	}
}

func joinLines(lines []string) string {
	out := ""
	for _, l := range lines {
		out += l + "\n"
	}

	return out
}
