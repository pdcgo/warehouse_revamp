//go:build raceaudit

// Concurrency audit for a created batch's Terima (the audit-sql skill; backlog #560 phase B): RestockRequestAccept on a
// restock of kind create_batch claims the team's open losses of the product here before it mints
// (inventory_mutations.PostCreatedBatch). Two people at one second must never receive one created batch twice, and a
// created batch's Terima and a found's approval claiming the same open loss must claim each lost unit ONCE — never past
// what is claimable — and never deadlock. Build-tagged: san_race COMMITS.
//
//	go test -tags raceaudit -p 1 -run "TestRace_CreatedBatchAccept" -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// raceLoseA writes `n` units of product A's first batch off as lost on Rak A — an open loss on the register.
func raceLoseA(t *testing.T, db *gorm.DB, svc *inventory_v1.Service, n int64) uint64 {
	t.Helper()

	var batch uint64

	err := db.
		Raw(`SELECT id FROM batches WHERE warehouse_id = ? AND product_id = ? ORDER BY id LIMIT 1`, raceWarehouse, raceProductA).
		Scan(&batch).
		Error
	if err != nil || batch == 0 {
		t.Fatalf("product A's first batch: %v", err)
	}

	_, err = svc.StockAdjust(raceAdmin(43), connect.NewRequest(&inventoryv1.StockAdjustRequest{
		WarehouseId: raceWarehouse, ProductId: raceProductA,
		Place:      &inventoryv1.StockAdjustRequest_RackId{RackId: raceRack(t, db, "rak-a")},
		ReasonType: inventoryv1.StockAdjustReason_STOCK_ADJUST_REASON_LOST, BatchId: batch, Quantity: n,
		Reason: "gone from the shelf",
	}))
	if err != nil {
		t.Fatalf("lose %d: %v", n, err)
	}

	var loss uint64

	err = db.
		Raw(`SELECT id FROM warehouse_stock_problems WHERE product_id = ? AND problem_type = 'lost' ORDER BY id DESC LIMIT 1`,
			raceProductA).
		Scan(&loss).
		Error
	if err != nil || loss == 0 {
		t.Fatalf("the loss row: %v", err)
	}

	return loss
}

// raceCreateBatchA is the selling Owner's created batch of `n` product A at Rp 2.000, and its one line.
func raceCreateBatchA(t *testing.T, svc *inventory_v1.Service, n int64) (uint64, uint64) {
	t.Helper()

	res, err := svc.RestockRequestCreate(cbOwnerCtx(), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: raceOwner, WarehouseId: raceWarehouse, Kind: cbKind,
		Items: []*inventoryv1.RestockRequestItem{{ProductId: raceProductA, ProductCode: "SKU-A", Name: "A", Count: n, PriceUnit: 2000}},
	}))
	if err != nil {
		t.Fatalf("create the batch: %v", err)
	}

	rr := res.Msg.GetRequest()

	return rr.GetId(), rr.GetItems()[0].GetId()
}

// raceReceiveCreated is warehouse staff `by` receiving the created batch in full on Rak B.
func raceReceiveCreated(svc *inventory_v1.Service, by, restockID, itemID, rackB uint64, n int64) error {
	_, err := svc.RestockRequestAccept(raceStaff(by), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
		TeamId: raceWarehouse, RequestId: restockID, Lines: []*inventoryv1.RestockRequestReceivedLine{{
			ItemId: itemID, ReceivedCount: n,
			Placements: []*inventoryv1.RestockPlacement{{PlacementId: rackB, Quantity: n}},
		}},
	}))

	return err
}

// claimedOfLoss is the units each transaction type claimed of one loss, and the loss's own claimed / claimable counts.
func claimedOfLoss(t *testing.T, db *gorm.DB, loss uint64) (byCreated, byFound, claimed, claimable int64) {
	t.Helper()

	db.Raw(`SELECT COALESCE(SUM(c.claimed_stock_count), 0) FROM problem_claimed_transactions c
		JOIN inventory_transactions x ON x.id = c.transaction_id
		WHERE c.problem_id = ? AND x.tx_type = 'create_batch'`, loss).Scan(&byCreated)
	db.Raw(`SELECT COALESCE(SUM(c.claimed_stock_count), 0) FROM problem_claimed_transactions c
		JOIN inventory_transactions x ON x.id = c.transaction_id
		WHERE c.problem_id = ? AND x.tx_type = 'found'`, loss).Scan(&byFound)
	db.Raw(`SELECT claimed_stock_count FROM warehouse_stock_problems WHERE id = ?`, loss).Scan(&claimed)
	db.Raw(`SELECT claimable_stock_count FROM warehouse_stock_problems WHERE id = ?`, loss).Scan(&claimable)

	return byCreated, byFound, claimed, claimable
}

// wipeCreatedBatchRound empties the restock tables and the ledgers, children first — a fresh warehouse for the next round.
func wipeCreatedBatchRound(t *testing.T, db *gorm.DB) {
	t.Helper()

	for _, table := range restockMetricRaceTables {
		err := db.Exec(`DELETE FROM ` + table).Error
		if err != nil {
			t.Fatalf("wipe %s: %v", table, err)
		}
	}
}

// RECEIVED ONCE: eight staff receive one created batch at the same second, three rounds over. They queue on the restock
// row; the first claims the open loss of 3 and mints the other 2, the other seven find it no longer acceptable. One
// create_batch transaction, the loss claimed once, both ledgers equal at 20 − 3 + 5.
func TestRace_CreatedBatchAccept_TwoAcceptsOneWins(t *testing.T) {
	h := san_race.New(t, restockMetricRaceTables...)

	for round := range 3 {
		wipeCreatedBatchRound(t, h.DB())
		seedLedgers(t, h.DB(), 10, raceProductA)
		svc := raceService(h.DB())

		loss := raceLoseA(t, h.DB(), svc, 3)
		restockID, itemID := raceCreateBatchA(t, svc, 5)
		rackB := raceRack(t, h.DB(), "rak-b")

		var c codes

		res := h.Race(t, 8, func(i int) error {
			err := raceReceiveCreated(svc, uint64(60+i), restockID, itemID, rackB, 5)
			c.add(err)

			if connect.CodeOf(err) == connect.CodeFailedPrecondition {
				return nil
			}

			return err
		})
		res.Report(t)

		if res.Failed() != 0 || res.Count(san_race.Deadlock) != 0 {
			t.Fatalf("round %d: %d receivers failed beyond the expected refusal", round, res.Failed())
		}

		if c.got[0] != 1 || c.got[connect.CodeFailedPrecondition] != 7 {
			t.Fatalf("round %d: outcomes %v, want 1 received and 7 refused", round, c.got)
		}

		var txs int64
		h.DB().Raw(`SELECT COUNT(*) FROM inventory_transactions WHERE tx_type = 'create_batch'`).Scan(&txs)

		if txs != 1 {
			t.Fatalf("round %d: %d create_batch transactions, want 1", round, txs)
		}

		if byCreated, _, claimed, claimable := claimedOfLoss(t, h.DB(), loss); byCreated != 3 || claimed != 3 || claimable != 3 {
			t.Fatalf("round %d: the loss claimed %d by the batch, %d / %d on its row — want 3 once", round, byCreated, claimed, claimable)
		}

		if b, r := stockOf(t, h.DB(), raceProductA); b != 22 || r != 22 {
			t.Fatalf("round %d: batches %d, racks %d — want 22 each", round, b, r)
		}
	}
}

// ONE OPEN LOSS, TWO CLAIMANTS AT ONCE: a created batch of 2 is received at the second a found of 2 is approved, both
// over product A's open loss of 3. They queue on the loss row (each locks the register before the batches and the
// racks), so the first claims 2 and the second the 1 left — minting its other unit — and each lost unit is claimed
// exactly once: claimed = 3 = claimable, never past it. Neither is refused, nothing deadlocks, the ledgers end equal at
// 20 − 3 + 2 + 2. Twelve rounds — a third raced bare, a third with each side held back 60 ms — and both orders must be hit.
func TestRace_CreatedBatchAccept_AgainstAFoundApprovalOverOneLoss(t *testing.T) {
	h := san_race.New(t, restockMetricRaceTables...)

	createdFirst, foundFirst := 0, 0

	for round := range 12 {
		wipeCreatedBatchRound(t, h.DB())
		seedLedgers(t, h.DB(), 10, raceProductA)
		svc := raceService(h.DB())

		loss := raceLoseA(t, h.DB(), svc, 3)
		restockID, itemID := raceCreateBatchA(t, svc, 2)
		rackB := raceRack(t, h.DB(), "rak-b")
		found := raceReport(t, svc, 44, raceRack(t, h.DB(), "rak-a"), 2)

		// A third of the rounds race bare; a third hold the found back and a third the Terima, so both orders are hit
		// whatever the scheduler does (the Terima does more before it reaches the loss and mostly loses a bare race).
		res := h.Race(t, 2, func(i int) error {
			if i == 0 {
				if round%3 == 2 {
					time.Sleep(60 * time.Millisecond)
				}

				return raceReceiveCreated(svc, 46, restockID, itemID, rackB, 2)
			}

			if round%3 == 1 {
				time.Sleep(60 * time.Millisecond)
			}

			return raceApprove(svc, 45, found)
		})
		res.Report(t)

		if res.Failed() != 0 || res.Count(san_race.Deadlock) != 0 {
			t.Fatalf("round %d: %d callers failed — both must land", round, res.Failed())
		}

		byCreated, byFound, claimed, claimable := claimedOfLoss(t, h.DB(), loss)
		if claimed != 3 || claimable != 3 || byCreated+byFound != 3 {
			t.Fatalf("round %d: claimed %d by the batch + %d by the found, %d / %d on the row — want each of the 3 once",
				round, byCreated, byFound, claimed, claimable)
		}

		switch {
		case byCreated == 2 && byFound == 1:
			createdFirst++
		case byCreated == 1 && byFound == 2:
			foundFirst++
		default:
			t.Fatalf("round %d: the batch claimed %d, the found %d — want 2 + 1 one way round", round, byCreated, byFound)
		}

		if b, r := stockOf(t, h.DB(), raceProductA); b != 21 || r != 21 {
			t.Fatalf("round %d: batches %d, racks %d — want 21 each", round, b, r)
		}
	}

	t.Logf("12 rounds: the created batch claimed first %d times, the found %d", createdFirst, foundFirst)

	if createdFirst == 0 || foundFirst == 0 {
		t.Fatalf("only one order was hit (%d created first, %d found first) — both must be", createdFirst, foundFirst)
	}
}
