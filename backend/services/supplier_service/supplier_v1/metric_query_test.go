package supplier_v1_test

import (
	"context"
	"slices"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// The figures read BOTH daily reports — the restocks (`supplier_product_daily_reports`) and Penjualan
// (`supplier_sale_daily_reports`) — so a key with a row in either is a key of the table, whichever field ranks it
// (the-rows-are-the-keys-step-one-sends, penjualan-is-the-selling-value-on-the-order-day). Written for #469, the move
// onto the generated code, green on the hand-written read before it: a search selects only the sorted field, and that
// must never drop the other report's keys.

// twoReports writes one supplier with restocks only (5 units, 1 broken, Rp 50.000 on 2026-10-05, product 700) and one
// with sales only (3 units, Rp 45.000 on 2026-10-06, product 701), both of team A.
func twoReports(t *testing.T, db *gorm.DB) (restocked, sold uint64) {
	t.Helper()

	restocked = insertSupplier(t, db, sellingA, "Hanya Restok").ID
	sold = insertSupplier(t, db, sellingA, "Hanya Jual").ID

	err := db.Exec(`INSERT INTO supplier_product_daily_reports
		(day, supplier_id, product_id, team_id, warehouse_id, restock_count, restock_valuation,
		 shipping_broken_count, shipping_broken_valuation)
		VALUES ('2026-10-05', ?, 700, ?, 0, 4, 40000, 1, 10000)`, restocked, sellingA).Error
	if err != nil {
		t.Fatalf("a restock row: %v", err)
	}

	err = db.Exec(`INSERT INTO supplier_sale_daily_reports
		(day, supplier_id, product_id, team_id, warehouse_id, sales_count, sales_value)
		VALUES ('2026-10-06', ?, 701, ?, 0, 3, 45000)`, sold, sellingA).Error
	if err != nil {
		t.Fatalf("a sales row: %v", err)
	}

	return restocked, sold
}

// Every sortable field, either direction, under every kind of group: the keys are the ones with a row in EITHER report.
func TestMetricSearch_EverySortRanksEveryKeyWithAFigure(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	restocked, sold := twoReports(t, db)

	fields := []string{
		"restock_count", "restock_valuation", "shipping_lost_count", "shipping_lost_valuation", "shipping_broken_count",
		"shipping_broken_valuation", "broken_rate", "sales_count", "sales_value",
	}

	for _, group := range []struct {
		name  string
		group analytic_basev1.GroupType
		ids   []uint64
		days  []string
	}{
		{"by supplier", bySupplier, []uint64{restocked, sold}, nil},
		{"by product", byProduct, []uint64{700, 701}, nil},
		{"by day", analytic_basev1.GroupType_GROUP_TYPE_DAILY, nil, []string{"2026-10-05", "2026-10-06"}},
	} {
		for _, field := range fields {
			for _, direction := range []analytic_basev1.SortType{desc, asc} {
				got := search(t, svc, &supplierv1.MetricSearchRequest{
					GroupBy: group.group, Filters: october(), Sort: sortBy(field, direction),
				})

				ids := slices.Sorted(slices.Values(got.GetKeys().GetIds().GetIds()))
				days := slices.Sorted(slices.Values(got.GetKeys().GetDays().GetDays()))

				if !slices.Equal(ids, slices.Sorted(slices.Values(group.ids))) || !slices.Equal(days, group.days) {
					t.Fatalf("%s, %s %s: keys %v %v, want %v %v — a key of either report", group.name, field, direction,
						ids, days, group.ids, group.days)
				}
			}
		}
	}
}

// A fill reads both reports for every asked key — the restocks and Penjualan of the same key, side by side — and the
// headline is their sum.
func TestMetricData_EveryKeyReadsBothReports(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	restocked, sold := twoReports(t, db)

	restock := metric(4, 40000, 0, 0, 1, 10000)
	sales := withSales(metric(0, 0, 0, 0, 0, 0), 3, 45000)

	bySupplierFill := fill(t, svc, &supplierv1.MetricDataRequest{
		GroupBy: bySupplier, Filters: october(), Keys: idKeys(restocked, sold),
	}).GetSupplierById().GetItems()
	if !proto.Equal(bySupplierFill[restocked], restock) || !proto.Equal(bySupplierFill[sold], sales) {
		t.Fatalf("by supplier = %v", bySupplierFill)
	}

	byProductFill := fill(t, svc, &supplierv1.MetricDataRequest{
		GroupBy: byProduct, Filters: october(), Keys: idKeys(700, 701),
	}).GetSupplierById().GetItems()
	if !proto.Equal(byProductFill[700], restock) || !proto.Equal(byProductFill[701], sales) {
		t.Fatalf("by product = %v", byProductFill)
	}

	byDay := fill(t, svc, &supplierv1.MetricDataRequest{
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_DAILY, Filters: october(), Keys: dayKeys("2026-10-05", "2026-10-06"),
	}).GetSupplierByDay().GetItems()
	if !proto.Equal(byDay["2026-10-05"], restock) || !proto.Equal(byDay["2026-10-06"], sales) {
		t.Fatalf("by day = %v", byDay)
	}

	headline := fill(t, svc, &supplierv1.MetricDataRequest{
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, Filters: october(),
	}).GetSupplierSummary()
	if want := withSales(metric(4, 40000, 0, 0, 1, 10000), 3, 45000); !proto.Equal(headline, want) {
		t.Fatalf("headline = %v, want %v", headline, want)
	}
}

// Ascending by broken rate still ranks only the keys with 50 units — the lowest rate first — and the ones under the
// minimum still follow, in key order, the newest id first (a-rate-ranks-only-above-its-minimum-sample).
func TestMetricSearch_ByBrokenRateAscendingKeepsTheSmallSamplesLast(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	melati, sinar, kecil, lama := seedRanking(t, db, svc)

	got := search(t, svc, &supplierv1.MetricSearchRequest{
		GroupBy: bySupplier, Filters: october(), Sort: sortBy("broken_rate", asc),
	})

	if want := []uint64{sinar.ID, melati.ID, lama.ID, kecil.ID}; !slices.Equal(got.GetKeys().GetIds().GetIds(), want) {
		t.Fatalf("by rate, lowest first = %v, want %v", got.GetKeys().GetIds().GetIds(), want)
	}
}

// A report row keyed 0 — a supplier or product the fold never names (it credits no supplier for a line naming none) —
// is no row of an id group: never ranked, and an asked 0 answers zero (TestMetricKeyZero_SupplierFillsZeroWithNothing).
// The headline still sums it. The rule every service's metric follows: key 0 is a row only where a metric's doc names
// it so (Ads expense by shop — the-headline-is-the-sum-of-its-rows). ⚠ The hand-written read ranked it, then filled it
// as zero; the move leaves it out of the ranking.
func TestMetricSearch_AReportRowKeyedZeroIsNeverRanked(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	melati, _, _, _ := seedRanking(t, db, svc)

	err := db.Exec(`INSERT INTO supplier_product_daily_reports
		(day, supplier_id, product_id, team_id, warehouse_id, restock_count, restock_valuation)
		VALUES ('2026-10-15', 0, 0, ?, 0, 5000, 99000000)`, sellingA).Error
	if err != nil {
		t.Fatalf("a report row keyed 0: %v", err)
	}

	for _, group := range []analytic_basev1.GroupType{bySupplier, byProduct} {
		got := search(t, svc, &supplierv1.MetricSearchRequest{
			GroupBy: group, Filters: october(), Sort: sortBy("restock_valuation", desc), Page: window(0, 1),
		})

		if ids := got.GetKeys().GetIds().GetIds(); len(ids) != 1 || ids[0] == 0 {
			t.Fatalf("%s: the largest = %v — key 0 ranked", group, ids)
		}
	}

	top := search(t, svc, &supplierv1.MetricSearchRequest{
		GroupBy: bySupplier, Filters: october(), Sort: sortBy("restock_valuation", desc), Page: window(0, 1),
	})
	if ids := top.GetKeys().GetIds().GetIds(); ids[0] != melati.ID {
		t.Fatalf("the largest supplier = %v, want Melati", ids)
	}

	headline, err := svc.MetricData(context.Background(), connect.NewRequest(&supplierv1.MetricDataRequest{
		TeamId: sellingA, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, Filters: october(),
		MetricIds: []string{suppliersMetric},
	}))
	if err != nil {
		t.Fatalf("MetricData: %v", err)
	}

	if got := headline.Msg.GetMetricDatas()[0].GetSupplierSummary().GetRestockCount(); got != 1088+5000 {
		t.Fatalf("headline restocked %d, want %d — the headline sums every row", got, 1088+5000)
	}
}
