//go:build perfaudit

// Performance audit for WAREHOUSE TRANSFER (warehouse-transfer-is-the-owners-sixteen-fields, backlog #524): the metric
// now reads its own report, `inventory_transfer_reports`, instead of the transfer rows of `inventory_stock_daily_changes`
// (1.46 M rows in TestPerf_InventoryMetrics' busy year) plus the transfers and their out-legs for in transit. A busy year
// of transfers:
//
//	inventory_transfer_reports   ≈ 146 000   400 rows a day × 365 — 50 transfers a day of 2 products, each a created row
//	                                         on both sides on its day and an accepted row on both sides three days later
//	                                         (one in ten cancelled the next day instead), over 20 warehouses × 30
//	                                         sellers × 10 000 products
//
// The reads are the calls TestPerf_InventoryMetrics makes of Transfer (in transit's search now by missing), plus root's
// ranking by a transaction and a warehouse's month.
//
//	go test -tags perfaudit -p 1 -run TestPerf_WarehouseTransferMetric -v ./backend/services/inventory_service/inventory_v1/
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

// perfTransferYear seeds the busy year — transfer (d, r) of products k = 0, 1 from warehouse 5 + r % 20 to the next,
// seller 100 + r % 30: 2–5 units a line at Rp 15.000, created on day d (both sides, a transaction each), accepted three
// days later with a fifth of the lines one unit missing and a seventh one broken — or, one in ten, cancelled the next day.
func perfTransferYear(t *testing.T, db *gorm.DB) {
	t.Helper()

	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	err := quiet.Exec(`
INSERT INTO inventory_transfer_reports
    (day, transfer_id, warehouse_id, product_id, team_id,
     out_created_count, out_created_value, in_created_count, in_created_value,
     out_accepted_count, out_accepted_value, in_accepted_count, in_accepted_value,
     missing_count, missing_value, broken_count, broken_value,
     out_created, in_created, out_accepted, in_accepted)
SELECT CURRENT_DATE - d + a.shift, 1 + d * 1000 + r,
       CASE WHEN a.is_out THEN 5 + r % 20 ELSE 5 + (r + 1) % 20 END, 1000 + ((r * 13 + d * 7 + k) % 10000), 100 + r % 30,
       CASE WHEN a.is_out AND a.act <> 'accepted' THEN a.sign * n.u ELSE 0 END,
       CASE WHEN a.is_out AND a.act <> 'accepted' THEN a.sign * n.u * 15000.0 ELSE 0 END,
       CASE WHEN NOT a.is_out AND a.act <> 'accepted' THEN a.sign * n.u ELSE 0 END,
       CASE WHEN NOT a.is_out AND a.act <> 'accepted' THEN a.sign * n.u * 15000.0 ELSE 0 END,
       CASE WHEN a.is_out AND a.act = 'accepted' THEN n.u - n.miss - n.brk ELSE 0 END,
       CASE WHEN a.is_out AND a.act = 'accepted' THEN (n.u - n.miss - n.brk) * 15000.0 ELSE 0 END,
       CASE WHEN NOT a.is_out AND a.act = 'accepted' THEN n.u - n.miss - n.brk ELSE 0 END,
       CASE WHEN NOT a.is_out AND a.act = 'accepted' THEN (n.u - n.miss - n.brk) * 15000.0 ELSE 0 END,
       CASE WHEN NOT a.is_out AND a.act = 'accepted' THEN n.miss ELSE 0 END,
       CASE WHEN NOT a.is_out AND a.act = 'accepted' THEN n.miss * 15000.0 ELSE 0 END,
       CASE WHEN NOT a.is_out AND a.act = 'accepted' THEN n.brk ELSE 0 END,
       CASE WHEN NOT a.is_out AND a.act = 'accepted' THEN n.brk * 15000.0 ELSE 0 END,
       CASE WHEN a.is_out AND a.act <> 'accepted' THEN a.sign ELSE 0 END,
       CASE WHEN NOT a.is_out AND a.act <> 'accepted' THEN a.sign ELSE 0 END,
       CASE WHEN a.is_out AND a.act = 'accepted' THEN 1 ELSE 0 END,
       CASE WHEN NOT a.is_out AND a.act = 'accepted' THEN 1 ELSE 0 END
FROM generate_series(0, 364) d CROSS JOIN generate_series(0, 49) r CROSS JOIN generate_series(0, 1) k
CROSS JOIN LATERAL (SELECT 2 + (r + k) % 4 AS u, (r % 5 = 0)::int AS miss, (r % 7 = 0)::int AS brk) n
CROSS JOIN LATERAL (VALUES ('created', 0, TRUE, 1), ('created', 0, FALSE, 1), ('accepted', 3, TRUE, 1),
                           ('accepted', 3, FALSE, 1), ('cancel', 1, TRUE, -1), ('cancel', 1, FALSE, -1))
    AS a(act, shift, is_out, sign)
WHERE a.act = 'created' OR (a.act = 'accepted' AND r % 10 <> 0 AND d >= 3) OR (a.act = 'cancel' AND r % 10 = 0 AND d >= 1)
ON CONFLICT DO NOTHING`).Error
	if err != nil {
		t.Fatalf("seed a year of transfers: %v", err)
	}

	err = quiet.Exec(`ANALYZE inventory_transfer_reports`).Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}
}

func TestPerf_WarehouseTransferMetric(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	perfTransferYear(t, db)

	var rows int64
	db.Raw(`SELECT count(*) FROM inventory_transfer_reports`).Scan(&rows)
	t.Logf("transfer report rows: %d", rows)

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
			_, err := searchMetric(svc, ctxOf(team), team, transferMetricID, group, field,
				analytic_basev1.SortType_SORT_TYPE_DESC, 0, 20, window(from, to)...)

			return err
		}
	}

	data := func(team uint64, group analytic_basev1.GroupType, from, to int, keys *analytic_basev1.MetricKeys) func(int) error {
		return func(int) error {
			_, err := readMetric(svc, ctxOf(team), team, transferMetricID, group, keys, window(from, to)...)

			return err
		}
	}

	days := make([]string, 0, 30)
	for d := range 30 {
		days = append(days, today.AddDate(0, 0, -d).Format("2006-01-02"))
	}

	months := make([]string, 0, 12)
	for m := range 12 {
		first := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -m, 0)
		months = append(months, first.Format("2006-01-02"))
	}

	const (
		summary = analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
		product = analytic_basev1.GroupType_GROUP_TYPE_PRODUCT
		daily   = analytic_basev1.GroupType_GROUP_TYPE_DAILY
		monthly = analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
	)

	// TestPerf_InventoryMetrics' five Transfer calls, on the new report (in transit's search now by missing).
	perfRun(t, db, probe, "transfer search warehouse daily-30d by missing", 30, search("missing_count", otWarehouse, daily, 29, 0))
	perfRun(t, db, probe, "transfer search seller product-365d", 20, search("sent_count", 100, product, 364, 0))
	perfRun(t, db, probe, "transfer search warehouse product-365d", 20, search("received_count", otWarehouse, product, 364, 0))
	perfRun(t, db, probe, "transfer data seller monthly-365d", 12, data(100, monthly, 364, 0, dayKeys(months...)))
	perfRun(t, db, probe, "transfer data root summary-365d", 1, data(1, summary, 364, 0, nil))

	// The sixteen's new ways in.
	perfRun(t, db, probe, "transfer search root product-365d by out created tx", 20,
		search("sent_transaction_count", 1, product, 364, 0))
	perfRun(t, db, probe, "transfer search seller daily-365d by in accepted tx", 20,
		search("received_transaction_count", 100, daily, 364, 0))
	perfRun(t, db, probe, "transfer data warehouse daily-30d", 30, data(otWarehouse, daily, 29, 0, dayKeys(days...)))
	perfRun(t, db, probe, "transfer data warehouse summary-365d", 1, data(otWarehouse, summary, 364, 0, nil))
}
