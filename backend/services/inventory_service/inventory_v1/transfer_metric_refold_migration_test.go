package inventory_v1_test

import (
	"os"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// THE RE-FOLD (inventory 00074, warehouse-transfer-is-the-owners-sixteen-fields: "re-fold from existing rows"), run for
// real inside the test's transaction: the migration's RE-FOLD block — which deletes Warehouse Transfer's rows and
// rebuilds them from the transfers, their out-legs, the in-legs, the door's rows and the received-count corrections —
// must give back, row by row, what the writes folded. Every act's day is its stock transaction's clock in both (a test
// walks it back): the batch rows and the accept's `accepted_at` are stamped with it.

// refoldTransfers runs 00074's RE-FOLD block.
func refoldTransfers(t *testing.T, db *gorm.DB) {
	t.Helper()

	raw, err := os.ReadFile("../db_migrations/00074_warehouse_transfer_sixteen_fields.sql")
	if err != nil {
		t.Fatalf("the migration: %v", err)
	}

	sql := string(raw)

	start := strings.Index(sql, "-- RE-FOLD BEGIN")
	end := strings.Index(sql, "-- RE-FOLD END")
	if start < 0 || end < start {
		t.Fatal("the migration has no RE-FOLD block")
	}

	err = db.Exec(sql[start:end]).Error
	if err != nil {
		t.Fatalf("run the re-fold: %v", err)
	}
}

// transferReportRows is every Warehouse Transfer row, one line each, sorted — money to 4 places (san_money's rule), so a
// sum taken in another order reads the same.
func transferReportRows(t *testing.T, db *gorm.DB) []string {
	t.Helper()

	var rows []string

	err := db.Raw(`
SELECT format('%s tr%s w%s p%s t%s · out created %s %s · in created %s %s · out accepted %s %s · in accepted %s %s · missing %s %s · broken %s %s · marks %s %s %s %s',
              day, transfer_id, warehouse_id, product_id, team_id,
              out_created_count, round(out_created_value::numeric, 4), in_created_count, round(in_created_value::numeric, 4),
              out_accepted_count, round(out_accepted_value::numeric, 4), in_accepted_count, round(in_accepted_value::numeric, 4),
              missing_count, round(missing_value::numeric, 4), broken_count, round(broken_value::numeric, 4),
              out_created, in_created, out_accepted, in_accepted)
FROM inventory_transfer_reports
ORDER BY 1`).Scan(&rows).Error
	if err != nil {
		t.Fatalf("the report rows: %v", err)
	}

	return rows
}

// A BOOK OF FIVE TRANSFERS re-folds to exactly what its writes folded: transferBook's three (created and accepted with
// a missing unit on other days; created and cancelled; created today), one of two products accepted today with a broken
// unit and a missing one, then corrected twice (fewer, then more — a net unit found), and one marked lost.
func TestTransferMetricRefold_ABookRefoldsToWhatItsWritesFolded(t *testing.T) {
	f := transferBook(t)

	tr := f.create(t, wtLine(wtKaosHitam, 2), wtLine(wtKaosPolos, 3))
	f.ship(t, tr.GetId())

	_, err := f.accept(tr.GetId(), 0, "",
		counted(itemOf(t, tr, wtKaosHitam), 2, 1, f.rakB1),
		counted(itemOf(t, tr, wtKaosPolos), 2, 0, f.rakB1))
	if err != nil {
		t.Fatalf("accept the two-product transfer: %v", err)
	}

	correct := func(expected, real int64) {
		_, err := f.svc.WarehouseTransferReceivedCountCorrect(ctxUser(wtStaffB), connect.NewRequest(&inventoryv1.WarehouseTransferReceivedCountCorrectRequest{
			TeamId: wtB, TransferId: tr.GetId(), Reason: rcReason,
			Lines: []*inventoryv1.ReceivedCountLine{{
				ItemId: itemOf(t, tr, wtKaosPolos).GetId(), ExpectedReceivedCount: expected, ReceivedCount: real, PlacementId: f.rakB1,
			}},
		}))
		if err != nil {
			t.Fatalf("correct %d → %d: %v", expected, real, err)
		}
	}

	correct(2, 1)
	correct(1, 3)

	lost := f.create(t, wtLine(wtKaosHitam, 1))
	f.ship(t, lost.GetId())

	_, err = markTransferLost(f, otMelati, lost.GetId())
	if err != nil {
		t.Fatalf("mark lost: %v", err)
	}

	folded := transferReportRows(t, f.db)
	if len(folded) < 12 {
		t.Fatalf("the writes folded %d rows — the book is not what this test means:\n  %s", len(folded),
			strings.Join(folded, "\n  "))
	}

	refoldTransfers(t, f.db)

	refolded := transferReportRows(t, f.db)
	if strings.Join(refolded, "\n") != strings.Join(folded, "\n") {
		t.Fatalf("the re-fold differs from the fold:\nfolded:\n  %s\nre-folded:\n  %s",
			strings.Join(folded, "\n  "), strings.Join(refolded, "\n  "))
	}
}
