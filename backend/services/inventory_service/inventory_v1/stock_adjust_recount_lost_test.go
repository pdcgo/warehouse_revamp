package inventory_v1_test

import (
	"testing"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// A RECOUNT'S SHORTFALL IS A COUNT'S SHORTAGE IN THE REGISTER (backlog #226): StockAdjust's recount writes the same `lost`
// warehouse_stock_problems rows a stock count's finalize writes — one per batch it took, at that batch's price, claimable
// for all its units (a-recount-shortfall-is-written-off-and-owed, a-shortage-writes-a-row-per-batch,
// an-adjustment-writes-the-same-problem-row) — and folds them into Lost stock. A recount at or above the shelf writes none.

// recountProblems is every register row of the product, oldest first.
func recountProblems(t *testing.T, db *gorm.DB, product uint64) []models.WarehouseStockProblem {
	t.Helper()

	var out []models.WarehouseStockProblem

	err := db.Where("product_id = ?", product).Order("id").Find(&out).Error
	if err != nil {
		t.Fatalf("problems: %v", err)
	}

	return out
}

// recountLostReport is the Lost stock report's units and value, summed over its rows.
func recountLostReport(t *testing.T, db *gorm.DB) (count int64, amount float64) {
	t.Helper()

	err := db.Raw(`SELECT COALESCE(SUM(lost_count), 0) FROM inventory_lost_daily_reports`).Scan(&count).Error
	if err != nil {
		t.Fatalf("lost report count: %v", err)
	}

	err = db.Raw(`SELECT COALESCE(SUM(lost_amount), 0)::float8 FROM inventory_lost_daily_reports`).Scan(&amount).Error
	if err != nil {
		t.Fatalf("lost report amount: %v", err)
	}

	return count, amount
}

// ONE ROW PER BATCH TAKEN: the rack holds 100 at Rp 40.000 then 50 at Rp 50.000 and is recounted at 30 — 120 short,
// oldest first: all 100 of the first batch and 20 of the second. Two lost rows, each at its own batch's price and
// claimable for its units, on the counted rack under the recount's note and in the recount's own transaction; the Lost
// stock report holds the same 120 and Rp 5.000.000.
func TestStockAdjust_ARecountShortWritesALostRowPerBatch(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newServiceWithLiability(t, db, &recordingPoster{})

	const warehouse uint64 = 5

	rackID, older, product := damageFixture(t, db, svc, warehouse)
	acceptOne(t, svc, warehouse, rackID, product, 50, 2500000) // 50.000/pc, the newer batch

	res := recount(t, svc, warehouse, product, rackID, 30)

	ps := recountProblems(t, db, product)
	if len(ps) != 2 {
		t.Fatalf("%d register rows %+v — want 2, one per batch the 120 short took", len(ps), ps)
	}

	want := []struct {
		units int64
		price float64
	}{{100, 40_000}, {20, 50_000}}

	for i, p := range ps {
		if p.ProblemType != models.ProblemLost || p.ProblemStockCount != want[i].units ||
			p.ClaimableStockCount != want[i].units || p.ClaimedStockCount != 0 || !san_money.Equal(p.PriceUnit, want[i].price) {
			t.Fatalf("row %d: %+v — want lost %d at Rp %v, claimable %d", i, p, want[i].units, want[i].price, want[i].units)
		}

		if p.WarehouseID != warehouse || p.TeamID != damageOwnerTeam || p.ProductID != product {
			t.Fatalf("row %d: %+v — want warehouse %d, owner %d, product %d", i, p, warehouse, damageOwnerTeam, product)
		}

		if p.PlacementID == nil || *p.PlacementID != rackID || p.Note != "shelf recount" {
			t.Fatalf("row %d: rack %v note %q — want the counted rack %d and the recount's note", i, p.PlacementID, p.Note, rackID)
		}

		if p.TransactionID != res.GetMovement().GetId() {
			t.Fatalf("row %d: transaction %d — want the recount's %d", i, p.TransactionID, res.GetMovement().GetId())
		}
	}

	if ps[0].BatchID != older || ps[1].BatchID == older {
		t.Fatalf("batches %d, %d — want the older batch %d first, then the newer", ps[0].BatchID, ps[1].BatchID, older)
	}

	count, amount := recountLostReport(t, db)
	if count != 120 || !san_money.Equal(amount, 5_000_000) {
		t.Fatalf("lost report %d units, Rp %v — want 120 and Rp 5.000.000 (100 × 40.000 + 20 × 50.000)", count, amount)
	}
}

// AT OR ABOVE THE SHELF, NO ROW: an exact recount and a surplus lose nothing, so they write no register row and nothing
// reaches Lost stock.
func TestStockAdjust_ARecountAtOrAboveTheShelfWritesNoRow(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newServiceWithLiability(t, db, &recordingPoster{})

	const warehouse uint64 = 5

	rackID, _, product := damageFixture(t, db, svc, warehouse)

	for _, counted := range []int64{100, 104} {
		recount(t, svc, warehouse, product, rackID, counted)

		if ps := recountProblems(t, db, product); len(ps) != 0 {
			t.Fatalf("a recount at %d of 100 wrote %+v — want no register row", counted, ps)
		}

		if count, amount := recountLostReport(t, db); count != 0 || amount != 0 {
			t.Fatalf("a recount at %d of 100: lost report %d units, Rp %v — want nothing", counted, count, amount)
		}
	}
}

// A FOUND CLAIMS A RECOUNT'S LOSS as it claims a count's (a-surplus-claims-the-oldest-loss-first): 5 short at Rp 40.000,
// then 5 found and approved — the found claims the recount's row back into its batch (no new batch), gives the debt
// back as a reversal of the same amount, and Lost stock keeps the 5 (inventory-lost-is-gross).
func TestStockAdjust_AFoundClaimsARecountsLoss(t *testing.T) {
	db := san_testdb.DB(t)
	poster := &recordingPoster{}
	svc := inventory_v1.NewService(db, poster, nil, nil, nil, damageFacts(), nil, nil, nil, nil)

	const warehouse uint64 = 5

	rackID, batchID, product := damageFixture(t, db, svc, warehouse)

	recount(t, svc, warehouse, product, rackID, 95)
	foundTx := approveFound(t, svc, warehouse, product, rackID, 5)

	ps := recountProblems(t, db, product)
	if len(ps) != 1 || ps[0].ClaimedStockCount != 5 || ps[0].BatchID != batchID {
		t.Fatalf("register %+v — want the recount's one lost row, all 5 claimed back into batch %d", ps, batchID)
	}

	var claims []models.ProblemClaimedTransaction

	err := db.Where("problem_id = ?", ps[0].ID).Find(&claims).Error
	if err != nil {
		t.Fatalf("claims: %v", err)
	}

	if len(claims) != 1 || claims[0].TransactionID != foundTx || claims[0].ClaimedStockCount != 5 {
		t.Fatalf("claims %+v — want one claim of 5 by the found's transaction %d", claims, foundTx)
	}

	var batches []models.Batch

	err = db.Where("product_id = ?", product).Order("id").Find(&batches).Error
	if err != nil {
		t.Fatalf("batches: %v", err)
	}

	if len(batches) != 1 || batches[0].StockCount != 100 {
		t.Fatalf("batches %+v — want the one batch back at 100, nothing minted", batches)
	}

	if len(poster.damaged) != 2 || poster.damaged[0].kind != inventory_v1.StockDamageLost || !poster.damaged[1].reversal() ||
		poster.damaged[1].amount != poster.damaged[0].amount || poster.damaged[0].amount != 200000 {
		t.Fatalf("debts %+v — want the recount's lost Rp 200.000, then the found's reversal of it", poster.damaged)
	}

	if count, _ := recountLostReport(t, db); count != 5 {
		t.Fatalf("lost report %d units — want the 5 lost kept: a found never lowers it", count)
	}
}
