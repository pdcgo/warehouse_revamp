package selling_v1_test

import (
	"os"
	"strings"
	"testing"
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// THE ORDER STATUS `picked` (picked-stands-between-confirmed-and-packed): selling 00066 run for real inside this test's
// transaction — its Down with orders written the new way, then its Up again.
//
//	Up    no stored order moves; the reprint index's predicate takes `picked`, or the planner stops using it
//	Down  a picked order is processed again (its goods still have to be packed), its `picked` timeline row becomes a note
//	      so who and when stay readable, and every other order and row keeps its status
//
// All of it rolls back with the test.
func TestPickedMigration_TheDownLeavesNoPickedOrder(t *testing.T) {
	db := san_testdb.DB(t)

	raw, err := os.ReadFile("../db_migrations/00066_order_status_picked.sql")
	if err != nil {
		t.Fatalf("the migration: %v", err)
	}

	parts := strings.SplitN(string(raw), "-- +goose Down", 2)
	if len(parts) != 2 {
		t.Fatal("the migration has no Down")
	}

	up, down := parts[0], parts[1]

	if def := reprintIndexDef(t, db); !strings.Contains(def, "'picked'") || !strings.Contains(def, "'packed'") {
		t.Errorf("orders_reprint_label_idx is %q — want its predicate to name both picked and packed", def)
	}

	shop := insertShop(t, db, 2, "Toko Ambil", "TOKO-AMBIL", "shopee")
	at := time.Date(2026, time.December, 30, 9, 0, 0, 0, time.UTC)

	picked := seedImportOrder(t, db, shop, "MIG66-PICKED", "picked")
	timelineRow(t, db, picked, "processed", at)
	timelineRow(t, db, picked, "picked", at.Add(time.Hour))

	packed := seedImportOrder(t, db, shop, "MIG66-PACKED", "packed")
	timelineRow(t, db, packed, "processed", at)
	timelineRow(t, db, packed, "packed", at.Add(time.Hour))

	err = db.Exec(down).Error
	if err != nil {
		t.Fatalf("run the migration's Down: %v", err)
	}

	if got := statusOf(t, db, picked); got != "processed" {
		t.Errorf("the picked order reads %q after the Down, want processed", got)
	}

	if got := timelineStatuses(t, db, picked); got != "processed," {
		t.Errorf("the picked order's timeline reads %q after the Down, want processed, and a note", got)
	}

	rows := timelineRows(t, db, picked)
	if last := rows[len(rows)-1]; last.Note != "picked" || !last.CreatedAt.Equal(at.Add(time.Hour)) {
		t.Errorf("the pick's row is %q at %v after the Down, want the note picked at its own time", last.Note, last.CreatedAt)
	}

	if got := statusOf(t, db, packed); got != "packed" {
		t.Errorf("the packed order reads %q after the Down, want it untouched", got)
	}

	if got := timelineStatuses(t, db, packed); got != "processed,packed" {
		t.Errorf("the packed order's timeline reads %q after the Down, want processed,packed", got)
	}

	if def := reprintIndexDef(t, db); strings.Contains(def, "picked") {
		t.Errorf("orders_reprint_label_idx after the Down is %q — want picked gone from its predicate", def)
	}

	err = db.Exec(up).Error
	if err != nil {
		t.Fatalf("run the migration's Up again: %v", err)
	}

	if def := reprintIndexDef(t, db); !strings.Contains(def, "'picked'") {
		t.Errorf("orders_reprint_label_idx after the Up is %q — want its predicate to name picked", def)
	}

	if got := statusOf(t, db, packed); got != "packed" {
		t.Errorf("the packed order reads %q after the Up, want it untouched", got)
	}
}
