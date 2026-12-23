//go:build perfaudit

// Performance audit for RETURN STOCK (return-stock-is-the-owners-fourteen-fields, backlog #522): the metric now reads
// its own report, `inventory_return_reports`, instead of the return rows of `inventory_stock_daily_changes` (1.46 M rows
// in TestPerf_InventoryMetrics' busy year, where the root headline took ≈ 310 ms — MetricData.md finding 2). A busy year
// of returns:
//
//	inventory_return_reports   ≈ 146 000   400 rows a day × 365 — 200 returns a day of 2 products, each a created row
//	                                        on its mark day and a door row on its accept day (a tenth cancelled), over
//	                                        20 warehouses × 30 sellers × 4 shops × 6 creators × 10 000 products
//
// The reads are the same calls TestPerf_InventoryMetrics makes of Returned stock, plus the new groups (shop, user).
//
//	go test -tags perfaudit -p 1 -run TestPerf_ReturnStock -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"context"
	"testing"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// perfReturnStockYear seeds the busy year — g's pair (g / 2) is one return; even g its first product, odd its second.
// Rows by kind (g / 2) % 10: created on its mark day (every return), and a door row 3 days later — accepted with now and
// then a broken or missing unit and a courier's ask, or (one in ten) cancelled.
func perfReturnStockYear(t *testing.T, db *gorm.DB) {
	t.Helper()

	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	err := quiet.Exec(`
INSERT INTO inventory_return_reports
    (day, take_transaction_id, warehouse_id, product_id, team_id, shop_id, user_id,
     created_count, created_value, accepted_count, accepted_value, cod_amount, missing_count, missing_value,
     broken_count, broken_value, cancel_count, cancel_value, created, accepted, cancelled)
SELECT CURRENT_DATE - d - CASE WHEN door THEN 0 ELSE 3 END, 1 + d * 1000 + r, 5 + (r % 20), 1000 + ((g * 13 + d) % 10000),
       100 + (r % 30), (100 + (r % 30)) * 10 + r % 4, (100 + (r % 30)) * 100 + r % 6,
       CASE WHEN door THEN 0 ELSE 2 END, CASE WHEN door THEN 0 ELSE 31000.0 END,
       CASE WHEN door AND NOT lost THEN 2 - (r % 7 = 0)::int ELSE 0 END,
       CASE WHEN door AND NOT lost THEN (2 - (r % 7 = 0)::int) * 15500.0 ELSE 0 END,
       CASE WHEN door AND NOT lost AND r % 3 = 0 THEN 4000.0 ELSE 0 END,
       CASE WHEN door AND NOT lost AND r % 7 = 0 THEN 1 ELSE 0 END,
       CASE WHEN door AND NOT lost AND r % 7 = 0 THEN 15500.0 ELSE 0 END,
       0, 0,
       CASE WHEN door AND lost THEN 2 ELSE 0 END, CASE WHEN door AND lost THEN 31000.0 ELSE 0 END,
       (NOT door)::int, (door AND NOT lost)::int, (door AND lost)::int
FROM generate_series(0, 364) d CROSS JOIN generate_series(0, 399) g
CROSS JOIN LATERAL (SELECT g / 2 AS r) rr
CROSS JOIN LATERAL (SELECT g % 4 >= 2 AS door, (g / 2) % 10 = 0 AS lost) k
ON CONFLICT DO NOTHING`).Error
	if err != nil {
		t.Fatalf("seed a year of returns: %v", err)
	}

	err = quiet.Exec(`ANALYZE inventory_return_reports`).Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}
}

func TestPerf_ReturnStock(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	perfReturnStockYear(t, db)

	var rows int64
	db.Raw(`SELECT count(*) FROM inventory_return_reports`).Scan(&rows)
	t.Logf("return report rows: %d", rows)

	svc := inventory_v1.NewService(db, nil, nil, nil, (&sentEvents{}).send, perfFacts(20), nil, nil, nil, nil)

	today := time.Now().In(metricWIB)
	window := func(from, to int) []*analytic_basev1.FilterItem {
		return []*analytic_basev1.FilterItem{windowOf(today.AddDate(0, 0, -from).Format("2006-01-02"),
			today.AddDate(0, 0, -to).Format("2006-01-02"))}
	}

	warehouse := asRole(1, role_basev1.Role_ROLE_WAREHOUSE_ADMIN)
	seller := asRole(1, role_basev1.Role_ROLE_SELLING_OWNER)
	root := asRole(1, role_basev1.Role_ROLE_ROOT)

	ctxOf := func(team uint64) context.Context {
		switch team {
		case otWarehouse:
			return warehouse
		case 1:
			return root
		default:
			return seller
		}
	}

	search := func(field string, team uint64, group analytic_basev1.GroupType, from, to int) func(int) error {
		return func(int) error {
			_, err := searchMetric(svc, ctxOf(team), team, returnMetricID, group, field,
				analytic_basev1.SortType_SORT_TYPE_DESC, 0, 20, window(from, to)...)

			return err
		}
	}

	data := func(team uint64, group analytic_basev1.GroupType, from, to int, keys *analytic_basev1.MetricKeys) func(int) error {
		return func(int) error {
			_, err := readMetric(svc, ctxOf(team), team, returnMetricID, group, keys, window(from, to)...)

			return err
		}
	}

	products := make([]uint64, 0, 20)
	for i := range 20 {
		products = append(products, 1000+uint64(i*37))
	}

	days := make([]string, 0, 30)
	for d := range 30 {
		days = append(days, today.AddDate(0, 0, -d).Format("2006-01-02"))
	}

	const (
		summary = analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
		product = analytic_basev1.GroupType_GROUP_TYPE_PRODUCT
		daily   = analytic_basev1.GroupType_GROUP_TYPE_DAILY
		shop    = analytic_basev1.GroupType_GROUP_TYPE_SHOP
		user    = analytic_basev1.GroupType_GROUP_TYPE_USER
	)

	// TestPerf_InventoryMetrics' four Returned stock calls, on the new report.
	perfRun(t, db, probe, "return search warehouse product-365d", 20, search("back_count", otWarehouse, product, 364, 0))
	perfRun(t, db, probe, "return search seller daily-30d", 30, search("back_count", 100, daily, 29, 0))
	perfRun(t, db, probe, "return data seller product-365d", 20, data(100, product, 364, 0, ids(products...)))
	perfRun(t, db, probe, "return data root summary-365d", 1, data(1, summary, 364, 0, nil))

	// The fourteen's new ways in.
	perfRun(t, db, probe, "return search seller shop-365d by created", 4, search("created_count", 100, shop, 364, 0))
	perfRun(t, db, probe, "return search seller user-365d by cancel tx", 6, search("cancel_transaction_count", 100, user, 364, 0))
	perfRun(t, db, probe, "return search root product-365d by created tx", 20,
		search("created_transaction_count", 1, product, 364, 0))
	perfRun(t, db, probe, "return data warehouse daily-30d", 30, data(otWarehouse, daily, 29, 0, dayKeys(days...)))
	perfRun(t, db, probe, "return data warehouse summary-365d", 1, data(otWarehouse, summary, 364, 0, nil))
}
