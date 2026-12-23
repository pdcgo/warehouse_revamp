package inventory_v1_test

import (
	"os"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// THE RE-FOLD (inventory 00073, return-stock-is-the-owners-fourteen-fields: "re-fold from existing rows"), run for real
// inside the test's transaction: the migration's RE-FOLD block — which reads every end without a lost mark as lost when
// its take was never accepted, deletes Return Stock's rows and rebuilds them from the returns on the way, the takes, the
// accepts and their door rows — must give back, row by row, what the writes folded.
//
// The accept's day is its stock transaction's clock in the writes (a test walks it back) and its return transaction's
// created_at in the re-fold; in production the two are one moment. Each accept's transaction is stamped with its day
// here, as production has it.

// refoldReturns runs 00073's RE-FOLD block.
func refoldReturns(t *testing.T, db *gorm.DB) {
	t.Helper()

	raw, err := os.ReadFile("../db_migrations/00073_return_stock_fourteen_fields.sql")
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

// stampReturned puts the accept whose return transaction is `returned` on its day, `n` days ago at noon Jakarta.
func stampReturned(t *testing.T, db *gorm.DB, returned uint64, n int) {
	t.Helper()

	res := db.Exec(`UPDATE inventory_transactions SET created_at = ? WHERE id = ?`, daysAgo(n), returned)
	if res.Error != nil || res.RowsAffected != 1 {
		t.Fatalf("stamp the return transaction %d: %v (%d rows)", returned, res.Error, res.RowsAffected)
	}
}

// returnReportRows is every Return Stock row, one line each, sorted — money to 4 places (san_money's rule), so a sum
// taken in another order reads the same.
func returnReportRows(t *testing.T, db *gorm.DB) []string {
	t.Helper()

	var rows []string

	err := db.Raw(`
SELECT format('%s take%s w%s p%s · t%s s%s u%s · created %s %s · accepted %s %s cod %s · missing %s %s · broken %s %s · cancel %s %s · marks %s %s %s',
              day, take_transaction_id, warehouse_id, product_id, team_id, shop_id, user_id,
              created_count, round(created_value::numeric, 4), accepted_count, round(accepted_value::numeric, 4),
              round(cod_amount::numeric, 4), missing_count, round(missing_value::numeric, 4), broken_count,
              round(broken_value::numeric, 4), cancel_count, round(cancel_value::numeric, 4), created, accepted, cancelled)
FROM inventory_return_reports
ORDER BY 1`).Scan(&rows).Error
	if err != nil {
		t.Fatalf("the report rows: %v", err)
	}

	return rows
}

// A BOOK OF FOUR RETURNS re-folds to exactly what its writes folded: A — Kaos Hitam ×3 and a BORROWED Kaos Polos ×3
// (back as Melati's own 711, the markup paid), marked three days ago, accepted yesterday with broken and missing, the
// courier asking Rp 7.000; B — marked two days ago, lost today; C — accepted yesterday, its event and its COD BEFORE its
// mark (two days ago); D — lost today BEFORE its mark (yesterday).
func TestReturnMetricRefold_ABookRefoldsToWhatItsWritesFolded(t *testing.T) {
	f := rtStocked(t)
	b := &rsmBook{svc: f.svc, db: f.db, rack: f.rakR1, n: 50}

	otRestock(t, f.svc, otMelati, otKaosHitam, 6, 60_000, []*inventoryv1.RestockPlacement{{PlacementId: f.rakA, Quantity: 6}})

	a := uint64(9_522_001)
	b.markAt(t, a, f.take, rtReturnWarehouse, rsmShop1, rsmCS, 3)
	returnedA := b.accept(t, f.take, 1,
		rtLine(otKaosHitam, otKaosHitam, 0, 2, 1, 0, f.rakR1),
		rtLine(otKaosPolos, rtOwnPolos, 0.2, 1, 1, 1, f.rakR2))
	b.accepted(t, a, 7_000, 1)

	orderB, takeB := b.order(t, line(otKaosHitam, 2))
	b.markAt(t, orderB, takeB, rtReturnWarehouse, rsmShop2, rsmOwner, 2)
	b.lost(t, orderB, 0)

	orderC, takeC := b.order(t, line(otKaosHitam, 2))
	returnedC := b.accept(t, takeC, 1, rtLine(otKaosHitam, otKaosHitam, 0, 2, 0, 0, f.rakR1))
	b.accepted(t, orderC, 3_000, 1)
	b.markAt(t, orderC, takeC, rtReturnWarehouse, rsmShop1, rsmOwner, 2)

	orderD, takeD := b.order(t, line(otKaosHitam, 1))
	b.lost(t, orderD, 0)
	b.markAt(t, orderD, takeD, rtReturnWarehouse, rsmShop2, rsmCS, 1)

	stampReturned(t, f.db, returnedA, 1)
	stampReturned(t, f.db, returnedC, 1)

	folded := returnReportRows(t, f.db)
	if len(folded) < 8 {
		t.Fatalf("the writes folded %d rows — the book is not what this test means:\n  %s", len(folded),
			strings.Join(folded, "\n  "))
	}

	refoldReturns(t, f.db)

	refolded := returnReportRows(t, f.db)
	if strings.Join(refolded, "\n") != strings.Join(folded, "\n") {
		t.Fatalf("the re-fold differs from the fold:\nfolded:\n  %s\nre-folded:\n  %s",
			strings.Join(folded, "\n  "), strings.Join(refolded, "\n  "))
	}
}

// AN END RECORDED BEFORE 00073 carries no lost mark: the re-fold reads it as LOST when its take was never accepted, and
// as the accept otherwise — a return marked and ended before the migration lands in cancel, never in both.
func TestReturnMetricRefold_AnOldEndIsLostOnlyWhenNeverAccepted(t *testing.T) {
	b := rsmStocked(t)

	lostOrder, lostTake := b.order(t, line(otKaosHitam, 2))
	b.mark(t, lostOrder, lostTake, 2)
	b.lost(t, lostOrder, 0)

	backOrder, backTake := b.order(t, line(otKaosHitam, 3))
	b.mark(t, backOrder, backTake, 2)
	returned := b.accept(t, backTake, 0, rtLine(otKaosHitam, otKaosHitam, 0, 3, 0, 0, b.rack))
	b.accepted(t, backOrder, 0, 0)
	stampReturned(t, b.db, returned, 0)

	// As 00071 left them: an end, no lost mark.
	err := b.db.Exec(`UPDATE inventory_ongoing_returns SET lost_at = NULL`).Error
	if err != nil {
		t.Fatalf("forget the lost marks: %v", err)
	}

	refoldReturns(t, b.db)

	var lost []struct {
		OrderID uint64
		LostAt  *time.Time
	}

	err = b.db.Raw(`SELECT order_id, lost_at FROM inventory_ongoing_returns ORDER BY order_id`).Scan(&lost).Error
	if err != nil {
		t.Fatalf("the rows: %v", err)
	}

	if len(lost) != 2 || lost[0].OrderID != lostOrder || lost[0].LostAt == nil || lost[1].LostAt != nil {
		t.Fatalf("lost marks after the re-fold = %+v — want order %d lost, order %d not", lost, lostOrder, backOrder)
	}

	wantFourteen(t, "the week after the re-fold", b.headline(t),
		"created 5 50000.0000 2 · accepted 3 30000.0000 cod 0.0000 1 · missing 0 0.0000 · broken 0 0.0000 · cancel 2 20000.0000 1")
}
