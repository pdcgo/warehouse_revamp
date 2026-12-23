package inventory_v1_test

import (
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// THE RE-FOLD (inventory 00072, the-restock-metric-is-the-owners-fourteen-fields: "re-fold the report rows from the
// restocks"), run for real inside the test's transaction: the migration's Down, then its Up — which deletes Restock's
// door rows and rebuilds them, and the transaction marks, from the restocks as they stand.
//
// The restock's accept stamps `accepted_at` with the wall clock, not the stock transaction's (a test walks the
// transaction's clock back to October); in production the two are one moment. Each accepted restock's `accepted_at` is
// set to its accept day here, as production has it.

// refold runs 00072's Down, then its Up.
func refold(t *testing.T, db *gorm.DB) {
	t.Helper()

	raw, err := os.ReadFile("../db_migrations/00072_restock_metric_fourteen_fields.sql")
	if err != nil {
		t.Fatalf("the migration: %v", err)
	}

	parts := strings.SplitN(string(raw), "-- +goose Down", 2)
	if len(parts) != 2 {
		t.Fatal("the migration has no Down")
	}

	for _, sql := range []string{parts[1], parts[0]} {
		err = db.Exec(sql).Error
		if err != nil {
			t.Fatalf("run the migration: %v", err)
		}
	}
}

// stampAccepted puts the accept of the restock raised on October `created` on October `accepted`, at noon Jakarta.
func stampAccepted(t *testing.T, db *gorm.DB, created, accepted int) {
	t.Helper()

	at := time.Date(2026, time.October, accepted, 12, 0, 0, 0, metricWIB)

	res := db.Exec(`UPDATE restocks SET accepted_at = ?
		WHERE accepted_at IS NOT NULL AND (created_at AT TIME ZONE 'Asia/Jakarta')::date = CAST(? AS date)`, at, octDay(created))
	if res.Error != nil || res.RowsAffected != 1 {
		t.Fatalf("stamp the accept of the restock raised on %s: %v (%d rows)", octDay(created), res.Error, res.RowsAffected)
	}
}

// restockReportRows is every Restock door row and every transaction mark, one line each, sorted — money to 4 places
// (san_money's rule), so a sum taken in another order reads the same.
func restockReportRows(t *testing.T, db *gorm.DB) []string {
	t.Helper()

	var rows []string

	err := db.Raw(`
SELECT format('door %s w%s t%s p%s s%s · broken %s %s · missing %s %s · created %s %s · cancel %s %s · cod %s',
              day, warehouse_id, team_id, product_id, supplier_id, broken_count, round(broken_value::numeric, 4),
              missing_count, round(missing_value::numeric, 4), ordered_count, round(ordered_value::numeric, 4),
              cancel_count, round(cancel_value::numeric, 4), round(cod_amount::numeric, 4))
FROM inventory_door_daily_reports WHERE source = 'restock'
UNION ALL
SELECT format('mark %s r%s w%s t%s p%s s%s · %s %s %s', day, ref_id, warehouse_id, team_id, product_id, supplier_id,
              created, accepted, cancelled)
FROM inventory_metric_transactions
WHERE created <> 0 OR accepted <> 0 OR cancelled <> 0
ORDER BY 1`).Scan(&rows).Error
	if err != nil {
		t.Fatalf("the report rows: %v", err)
	}

	return rows
}

// A BOOK WITH NO EDIT re-folds to exactly what its writes folded, row by row: R5 raised and cancelled, R6 lost, turned
// up and accepted with a COD, R3 lost, and R1 raised as it was counted in (30 Kaos + 10 Kemeja), accepted with broken,
// missing and a COD, then a received-count correction on the 12th (Kaos 28 → 27: one more missing).
func TestRestockMetricRefold_ABookWithNoEditRefoldsToWhatItsWritesFolded(t *testing.T) {
	b := newOctBook(t)
	b.r5(t)
	b.r6(t)
	b.r3(t)

	r1 := b.create(t, 6, octPusat, 30_000, octLine{octKaos, 30}, octLine{octKemeja, 10})
	b.accept(t, 10, r1.GetId(), 20_000, octCount{octKaos, 28, 0}, octCount{octKemeja, 10, 1})

	var kaos struct{ ID uint64 }

	err := b.db.Raw(`SELECT id FROM restock_items WHERE restock_id = ? AND product_id = ?`, r1.GetId(), octKaos.id).
		Scan(&kaos).Error
	if err != nil || kaos.ID == 0 {
		t.Fatalf("R1's Kaos line: %v", err)
	}

	owner := octOn(ctxAs(70, octPusat, role_basev1.Role_ROLE_WAREHOUSE_OWNER), 12)

	_, err = b.svc.RestockReceivedCountCorrect(owner, connect.NewRequest(&inventoryv1.RestockReceivedCountCorrectRequest{
		TeamId: octPusat, RequestId: r1.GetId(), Reason: "Salah ketik saat terima",
		Lines: []*inventoryv1.ReceivedCountLine{{
			ItemId: kaos.ID, ExpectedReceivedCount: 28, ReceivedCount: 27, PlacementId: b.rack,
		}},
	}))
	if err != nil {
		t.Fatalf("correct R1's Kaos 28 → 27 on the 12th: %v", err)
	}

	stampAccepted(t, b.db, 1, 19)
	stampAccepted(t, b.db, 6, 10)

	folded := restockReportRows(t, b.db)
	if len(folded) < 10 {
		t.Fatalf("the writes folded %d rows — the book is not what this test means", len(folded))
	}

	refold(t, b.db)

	refolded := restockReportRows(t, b.db)
	if strings.Join(refolded, "\n") != strings.Join(folded, "\n") {
		t.Fatalf("the re-fold differs from the fold:\nfolded:\n  %s\nre-folded:\n  %s",
			strings.Join(folded, "\n  "), strings.Join(refolded, "\n  "))
	}
}

// THE WHOLE OCTOBER BOOK re-folds to the same window in every field: an edit's difference and R2's move to Pusat land
// on the create day instead of their own (the restock as it stands now), so the days differ but the window does not —
// and R2 is Pusat's alone.
func TestRestockMetricRefold_TheWholeBookKeepsItsWindow(t *testing.T) {
	b := octAll(t)

	for created, accepted := range map[int]int{1: 19, 2: 12, 6: 10, 12: 16, 15: 20} {
		stampAccepted(t, b.db, created, accepted)
	}

	headline := func() *inventoryv1.InventoryRestockMetric {
		return mustRead(t, b.svc, octSellerCtx, octSeller, restockMetricID, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
			nil, octWindow()).GetRestockSummary()
	}

	before, _ := figsOf(headline())

	refold(t, b.db)

	wantFigs(t, "the window after the re-fold", headline(), before)
	wantFigs(t, "the window after the re-fold", headline(), octTotals)

	cabang := mustRead(t, b.svc, octSellerCtx, octSeller, restockMetricID, analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE,
		ids(octCabang), octWindow()).GetRestockById().GetItems()[octCabang]
	wantFigs(t, fmt.Sprintf("Gudang Cabang (%d) after the re-fold", octCabang), cabang, octFigs{})
}
