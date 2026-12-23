package inventory_v1_test

import (
	"os"
	"strings"
	"testing"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// A RETURN'S DOOR REPORT ROWS GO (inventory 00075 — audits/services/inventory_service/performances/MetricData.md
// finding 7, owner A 2026-12-23, #547), run for real inside this test's transaction: the migration's Down lets a
// return's source in again, a restock's and a return's door rows are seeded, then its Up deletes the return's rows only
// — the restock's stays, every figure as it was — and refuses a new return row. All of it rolls back with the test.
func TestReturnDoorRowsDroppedMigration_OnlyARestocksDoorStays(t *testing.T) {
	db := san_testdb.DB(t)

	raw, err := os.ReadFile("../db_migrations/00075_return_door_rows_dropped.sql")
	if err != nil {
		t.Fatalf("the migration: %v", err)
	}

	parts := strings.SplitN(string(raw), "-- +goose Down", 2)
	if len(parts) != 2 {
		t.Fatal("the migration has no Down")
	}

	err = db.Exec(parts[1]).Error
	if err != nil {
		t.Fatalf("run the migration's Down: %v", err)
	}

	door := `INSERT INTO inventory_door_daily_reports
		(day, warehouse_id, team_id, product_id, supplier_id, source, broken_count, missing_count, broken_value,
		 missing_value, ordered_count, ordered_value, cancel_count, cancel_value, cod_amount)
		VALUES ('2026-12-01', 6, 2, ?, 3, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`

	// refused runs one statement in a savepoint and says whether the database refused it.
	refused := func(sql string, args ...any) bool {
		return db.Transaction(func(tx *gorm.DB) error {
			return tx.Exec(sql, args...).Error
		}) != nil
	}

	if refused(door, 7547, "restock", 1, 2, 12000, 24000, 10, 120000, 3, 36000, 5000) {
		t.Fatal("a restock's door row was refused")
	}

	if refused(door, 7547, "return", 1, 1, 0, 0, 0, 0, 0, 0, 0) ||
		refused(door, 7548, "return", 0, 2, 0, 0, 0, 0, 0, 0, 0) {
		t.Fatal("a return's door row was refused after the Down")
	}

	// 00072's check stays through both: a return's row never carries a restock's created, cancel or COD.
	if !refused(door, 7549, "return", 1, 0, 0, 0, 1, 1000, 0, 0, 0) {
		t.Fatal("after the Down, a return's row carrying a restock's created was let in")
	}

	err = db.Exec(parts[0]).Error
	if err != nil {
		t.Fatalf("run the migration's Up: %v", err)
	}

	var rows []string

	err = db.Raw(`
SELECT format('%s p%s · broken %s %s · missing %s %s · created %s %s · cancel %s %s · cod %s', source, product_id,
              broken_count, broken_value, missing_count, missing_value, ordered_count, ordered_value, cancel_count,
              cancel_value, cod_amount)
FROM inventory_door_daily_reports WHERE product_id IN (7547, 7548, 7549) ORDER BY 1`).Scan(&rows).Error
	if err != nil {
		t.Fatalf("the door rows: %v", err)
	}

	want := "restock p7547 · broken 1 12000 · missing 2 24000 · created 10 120000 · cancel 3 36000 · cod 5000"
	if len(rows) != 1 || rows[0] != want {
		t.Fatalf("door rows after the Up %q, want only the restock's, as it was: %q", rows, want)
	}

	var returns int64

	db.Raw(`SELECT count(*) FROM inventory_door_daily_reports WHERE source <> 'restock'`).Scan(&returns)
	if returns != 0 {
		t.Fatalf("%d rows of another source left after the Up, want none", returns)
	}

	if !refused(door, 7547, "return", 1, 0, 0, 0, 0, 0, 0, 0, 0) {
		t.Fatal("a return's door row was let in after the Up")
	}

	if refused(door, 7550, "restock", 0, 1, 0, 10000, 0, 0, 0, 0, 0) {
		t.Fatal("a restock's door row was refused after the Up")
	}
}
