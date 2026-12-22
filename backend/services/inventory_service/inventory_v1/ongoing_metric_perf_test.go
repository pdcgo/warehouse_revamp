//go:build perfaudit

// Performance audit for ONGOING STOCK (`metrics/inventory/ongoing`, the audit-rpc-performance skill): MetricSearch and
// MetricData read straight from the restocks, transfers and returns on the way, over a busy year — on top of the four
// stock metrics' seed (perfStockReportBackground: 200 000 batches, 2 000 transfers with their out-legs):
//
//	restocks                       20 000   over the year — 30 sellers (100…129) × 20 warehouses (5…24), ≈ 55 a day:
//	                                        5 % of the last month's still on the way, 5 % cancelled, 5 % lost, 5 % lost
//	                                        then signed for and accepted, the rest accepted 2–6 days after
//	restock_items                  60 000   3 lines each (a sixth naming no supplier)
//	inventory_ongoing_returns       5 000   one order take each (2 batch_logs rows), on the way 3–8 days, a tenth not
//	                                        ended yet
//	batch_logs                   ≈ 624 000  600 000 background order rows besides the takes' and the out-legs'
//
// Seller 100 is one of thirty, Gudang 5 one warehouse of twenty, root every team's.
//
//	go test -tags perfaudit -p 1 -run TestPerf_OngoingMetric -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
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

func perfOngoingBackground(t *testing.T, db *gorm.DB) {
	t.Helper()

	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	statements := []string{
		// The ledger's bulk, so a return's take rows are found by index among many, as in a busy year: 600 000 order
		// rows on the background's batches.
		`INSERT INTO batch_logs (warehouse_id, team_id, batch_id, transaction_id, change_type, change_count, change_valuation,
		                         stock_count_after, stock_valuation_after, price_unit_after, created_at)
		 SELECT b.warehouse_id, b.team_id, b.id, b.transaction_id, 'order', -1, -15000, 0, 0, 15000,
		        NOW() - (((b.id + k) % 365) || ' days')::interval
		 FROM batches b CROSS JOIN generate_series(1, 3) k`,
		`INSERT INTO restocks (team_id, warehouse_id, status, created_at, accepted_at, cancelled_at, lost_at, arrived_at)
		 SELECT 100 + (g % 30), 5 + (g % 20),
		        CASE WHEN k = 0 AND d < 30 THEN 'ongoing' WHEN k = 1 THEN 'cancelled' WHEN k = 2 THEN 'lost' ELSE 'accepted' END,
		        c,
		        CASE WHEN k = 0 AND d < 30 THEN NULL WHEN k IN (1, 2) THEN NULL WHEN k = 3 THEN c + interval '7 days'
		             ELSE c + ((2 + g % 5) || ' days')::interval END,
		        CASE WHEN k = 1 THEN c + interval '1 day' END,
		        CASE WHEN k IN (2, 3) THEN c + interval '3 days' END,
		        CASE WHEN k = 3 THEN c + interval '6 days' WHEN k > 3 THEN c + ((2 + g % 5) || ' days')::interval END
		 FROM generate_series(1, 20000) g
		 CROSS JOIN LATERAL (SELECT g % 20 AS k, g % 365 AS d,
		     NOW() - ((g % 365) || ' days')::interval - ((g % 24) || ' hours')::interval AS c) x`,

		`INSERT INTO restock_items (restock_id, product_id, product_code, name, count, total, supplier_id)
		 SELECT r.id, 1000 + ((r.id * 3 + k) % 10000), 'PERF', 'Perf product', 5 + k, (5 + k) * 15000.0,
		        NULLIF((r.id + k) % 25, 0)
		 FROM restocks r CROSS JOIN generate_series(0, 2) k WHERE r.team_id >= 100`,

		`INSERT INTO inventory_transactions (warehouse_id, team_id, tx_type, description, created_at)
		 SELECT 5 + (g % 20), 100 + (g % 30), 'order', 'perf-take-' || g, NOW() - ((g % 365) || ' days')::interval
		 FROM generate_series(1, 5000) g`,

		`INSERT INTO batch_logs (warehouse_id, team_id, batch_id, transaction_id, change_type, change_count, change_valuation,
		                         stock_count_after, stock_valuation_after, price_unit_after, created_at)
		 SELECT t.warehouse_id, t.team_id, b.id, t.id, 'order', -1, -15000, 0, 0, 15000, t.created_at
		 FROM inventory_transactions t
		 CROSS JOIN LATERAL (SELECT id FROM batches WHERE warehouse_id = t.warehouse_id ORDER BY id OFFSET (t.id % 50) LIMIT 2) b
		 WHERE t.description LIKE 'perf-take-%'`,

		`INSERT INTO inventory_ongoing_returns (order_id, team_id, warehouse_id, take_transaction_id, marked_at, ended_at)
		 SELECT 500000 + n.g, t.team_id, 5 + ((n.g + 3) % 20), t.id, t.created_at + interval '2 days',
		        CASE WHEN n.g % 10 <> 0 THEN t.created_at + ((5 + n.g % 6) || ' days')::interval END
		 FROM inventory_transactions t CROSS JOIN LATERAL (SELECT substring(t.description from 11)::int AS g) n
		 WHERE t.description LIKE 'perf-take-%'`,
	}

	for _, statement := range statements {
		err := quiet.Exec(statement).Error
		if err != nil {
			t.Fatalf("ongoing background: %v\n%s", err, statement)
		}
	}

	for _, table := range []string{"restocks", "restock_items", "inventory_transactions", "batch_logs", "inventory_ongoing_returns"} {
		err := quiet.Exec("ANALYZE " + table).Error
		if err != nil {
			t.Fatalf("analyze %s: %v", table, err)
		}
	}

	var counts struct {
		Restocks, Items, Returns, Ongoing int64
	}

	err := quiet.Raw(`SELECT (SELECT count(*) FROM restocks) AS restocks, (SELECT count(*) FROM restock_items) AS items,
	                         (SELECT count(*) FROM inventory_ongoing_returns) AS returns,
	                         (SELECT count(*) FROM restocks WHERE status IN ('ongoing', 'arrived')) AS ongoing`).Scan(&counts).Error
	if err != nil {
		t.Fatalf("count the seed: %v", err)
	}

	t.Logf("seed: %d restocks (%d on the way now), %d restock lines, %d returns", counts.Restocks, counts.Ongoing,
		counts.Items, counts.Returns)
}

func TestPerf_OngoingMetric(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	perfStockReportBackground(t, db)
	perfOngoingBackground(t, db)

	svc := inventory_v1.NewService(db, nil, nil, nil, (&sentEvents{}).send, perfFacts(20), nil, nil, nil, nil)

	today := time.Now().In(metricWIB)
	year := []*analytic_basev1.FilterItem{windowOf(today.AddDate(0, 0, -364).Format("2006-01-02"), today.Format("2006-01-02"))}

	roleOf := func(team uint64) role_basev1.Role {
		switch team {
		case otWarehouse:
			return role_basev1.Role_ROLE_WAREHOUSE_ADMIN
		case 1:
			return role_basev1.Role_ROLE_ROOT
		default:
			return role_basev1.Role_ROLE_SELLING_OWNER
		}
	}

	search := func(team uint64, group analytic_basev1.GroupType, field string) func(int) error {
		ctx := asRole(1, roleOf(team))

		return func(int) error {
			_, err := svc.MetricSearch(ctx, connect.NewRequest(&inventoryv1.MetricSearchRequest{
				TeamId: team, GroupBy: group, Filters: year,
				Sort: &analytic_basev1.MetricSort{MetricId: ongoingMetricID, Field: field},
				Page: &analytic_basev1.PaginationFilter{Limit: 20},
			}))

			return err
		}
	}

	data := func(team uint64, group analytic_basev1.GroupType, keys *analytic_basev1.MetricKeys) func(int) error {
		ctx := asRole(1, roleOf(team))

		return func(int) error {
			_, err := svc.MetricData(ctx, connect.NewRequest(&inventoryv1.MetricDataRequest{
				TeamId: team, GroupBy: group, Filters: year, Keys: keys, MetricIds: []string{ongoingMetricID},
			}))

			return err
		}
	}

	allDays := make([]string, 0, 365)
	for d := range 365 {
		allDays = append(allDays, today.AddDate(0, 0, -d).Format("2006-01-02"))
	}

	months := make([]string, 0, 12)
	for m := range 12 {
		months = append(months, time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -m, 0).Format("2006-01-02"))
	}

	products := make([]uint64, 0, 20)
	for i := range 20 {
		products = append(products, 1000+uint64(i*37))
	}

	const (
		summary = analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
		daily   = analytic_basev1.GroupType_GROUP_TYPE_DAILY
		monthly = analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
		product = analytic_basev1.GroupType_GROUP_TYPE_PRODUCT
		supply  = analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER
	)

	// A YEAR BY DAY — the screen's time spine asks every day of the window in one MetricData.
	perfRun(t, db, probe, "ongoing data seller daily-365d (365 days)", 365, data(100, daily, dayKeys(allDays...)))
	perfRun(t, db, probe, "ongoing data warehouse daily-365d (365 days)", 365, data(otWarehouse, daily, dayKeys(allDays...)))
	perfRun(t, db, probe, "ongoing data root daily-365d (365 days)", 365, data(1, daily, dayKeys(allDays...)))
	perfRun(t, db, probe, "ongoing data seller daily-365d, the last 20 days", 20, data(100, daily, dayKeys(allDays[:20]...)))
	perfRun(t, db, probe, "ongoing data seller monthly-365d", 12, data(100, monthly, dayKeys(months...)))
	perfRun(t, db, probe, "ongoing data seller product-365d", 20, data(100, product, ids(products...)))
	perfRun(t, db, probe, "ongoing data root summary-365d", 1, data(1, summary, nil))

	// A PAGE OF 20 — MetricSearch ranks every key of the scope.
	perfRun(t, db, probe, "ongoing search seller product-365d by count", 20, search(100, product, "ongoing_count"))
	perfRun(t, db, probe, "ongoing search warehouse product-365d by count", 20, search(otWarehouse, product, "ongoing_count"))
	perfRun(t, db, probe, "ongoing search seller daily-365d by count", 20, search(100, daily, "ongoing_count"))
	perfRun(t, db, probe, "ongoing search root daily-365d by count", 20, search(1, daily, "ongoing_count"))
	perfRun(t, db, probe, "ongoing search root supplier-365d by amount", 20, search(1, supply, "ongoing_amount"))
}
