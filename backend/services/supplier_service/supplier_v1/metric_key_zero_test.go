package supplier_v1_test

import (
	"testing"

	"google.golang.org/protobuf/proto"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// AN ASKED 0 MATCHES NOTHING (the-headline-is-the-sum-of-its-rows, owner 2026-11-30 — analytic_base's IDList takes 0
// now): the supplier metric has no row for "none" — the fold credits no supplier for a line naming none — so a fill of
// [0] answers key 0 all zero by Supplier and by Product, even over a report row keyed 0 (written here by hand: 50 units
// worth Rp 50.000); beside a real key, that key keeps its figures.
func TestMetricKeyZero_SupplierFillsZeroWithNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	melati, _, _, _ := seedRanking(t, db, svc)

	err := db.Exec(`INSERT INTO supplier_product_daily_reports
		(day, supplier_id, product_id, team_id, warehouse_id, restock_count, restock_valuation)
		VALUES ('2026-10-15', 0, 0, ?, 0, 50, 50000)`, sellingA).Error
	if err != nil {
		t.Fatalf("a report row keyed 0: %v", err)
	}

	nothing := metric(0, 0, 0, 0, 0, 0)

	for _, group := range []struct {
		name string
		req  *supplierv1.MetricDataRequest
	}{
		{"by supplier", &supplierv1.MetricDataRequest{GroupBy: bySupplier, Filters: october(), Keys: idKeys(0)}},
		{"by product", &supplierv1.MetricDataRequest{GroupBy: byProduct, Filters: october(), Keys: idKeys(0)}},
	} {
		got := fill(t, svc, group.req).GetSupplierById().GetItems()
		if len(got) != 1 || !proto.Equal(got[0], nothing) {
			t.Fatalf("%s, key [0] = %v — want key 0 alone, nothing", group.name, got)
		}
	}

	got := fill(t, svc, &supplierv1.MetricDataRequest{
		GroupBy: bySupplier, Filters: october(), Keys: idKeys(0, melati.ID),
	}).GetSupplierById().GetItems()

	if !proto.Equal(got[0], nothing) || !proto.Equal(got[melati.ID], metric(960, 960000, 0, 0, 40, 40000)) {
		t.Fatalf("[0, Melati] = %v", got)
	}
}
