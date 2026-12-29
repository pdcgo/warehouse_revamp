package inventory_mutations

import (
	"fmt"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// A CREATED BATCH RECEIVED (docs/business/inventory/batch_decision.md#the-selling-owner-creates-a-batch, points 2 and
// 7): the warehouse's Terima of a restock of kind `create_batch`. Each line's good units FIRST claim the owning team's
// open `lost` rows of that product in this warehouse, oldest first, back into each row's batch at its price — the stock
// count's OWN claim (openLosses, claimOldest, addClaims, writeClaims: a-surplus-claims-the-oldest-loss-first; there is
// no second claim) — and only the units left over mint the line's batch at the price the Owner typed, with the line's
// supplier, store and expiry, as a restock line's batch. ONE `create_batch` transaction carries both — its own kind,
// never `restock`, which Analytic's Restock and the owner's restocked stock read (point 2) — and its batch and rack rows
// say `create_batch` too. Every good unit, claimed or minted, goes on the racks the accept named
// (there-is-no-unplaced-pile); one item per product holds the claimed and the minted value.
//
// Locks, in order, after the caller's restock row (audits/services/inventory_service/concurrency/lock-order.md):
//
//	the register's open losses FOR UPDATE (oldest first) → the claimed batches, one statement in id order →
//	(the minted batches: new rows) → the racks (EnsureAndLockRacks, the count lock read under them)
//
// — the order a count's finalize and a found's approval take after their own first row, so a created batch's Terima
// and a found claiming the same loss queue on the loss row, and the second claims only what the first left open.

// PostCreatedBatch writes a created batch's Terima into the ledgers in the caller's database transaction. It hands back
// its one transaction with what the claims gave back (ClaimedValue — the warehouse's debt for those units, returned by
// the caller as a found's is) and what the mint is worth (MintedValue, the batches in line order). A created batch with
// no good unit at all still gets its transaction: the act happened (a-transaction-is-made-when-the-act-happens).
func PostCreatedBatch(tx *gorm.DB, r Restock) (CountTransaction, error) {
	owners := make([]inventory_ledgers.ProductOwner, 0, len(r.Lines))

	for _, line := range r.Lines {
		if line.Good > 0 {
			owners = append(owners, inventory_ledgers.ProductOwner{TeamID: r.TeamID, ProductID: line.ProductID})
		}
	}

	// THE REGISTER FIRST, then the batches its open losses name — whatever their units, an emptied one reopens.
	losses, claimBatches, err := openLosses(tx, r.WarehouseID, owners, true)
	if err != nil {
		return CountTransaction{}, err
	}

	batches, err := inventory_ledgers.LockBatchesWith(tx, r.WarehouseID, nil, claimBatches)
	if err != nil {
		return CountTransaction{}, err
	}

	t, err := inventory_ledgers.CreateTransaction(tx, inventory_ledgers.NewTransaction{
		WarehouseID: r.WarehouseID,
		TeamID:      r.TeamID,
		TxType:      models.TxCreateBatch,
		ActorID:     r.ActorID,
		IsOverride:  r.IsOverride,
	})
	if err != nil {
		return CountTransaction{}, err
	}

	posted := CountTransaction{Transaction: t, TxType: models.TxCreateBatch}

	var (
		batchWrites inventory_ledgers.BatchWrites
		claims      []models.ProblemClaimedTransaction
		mints       []inventory_ledgers.Mint
	)

	puts := make([]inventory_ledgers.Put, 0, len(r.Lines))
	items := make([]inventory_ledgers.ItemLine, 0, len(r.Lines))

	// The item each mint's value lands on, in mint order.
	mintItem := make([]int, 0, len(r.Lines))

	for _, line := range r.Lines {
		if line.Good <= 0 {
			continue
		}

		var placed int64
		for _, p := range line.Placements {
			placed += p.Count
			puts = append(puts, inventory_ledgers.Put{
				TeamID: r.TeamID, ProductID: line.ProductID, PlacementID: p.PlacementID, Count: p.Count,
			})
		}

		if placed != line.Good {
			return posted, fmt.Errorf("created batch of product %d: %d good units, %d placed", line.ProductID, line.Good, placed)
		}

		owner := inventory_ledgers.ProductOwner{TeamID: r.TeamID, ProductID: line.ProductID}

		// CLAIM FIRST — the oldest open losses take what they can, each back into its batch at its price.
		claimLines, left := claimOldest(losses[owner], line.Good)

		rows, values, addErr := addClaims(batches, &batchWrites, t, claimLines, models.ChangeCreateBatch, r.ActorID, "")
		if addErr != nil {
			return posted, addErr
		}

		claims = append(claims, rows...)

		var value float64

		for _, v := range values {
			posted.ClaimedValue += v
			value += v
		}

		items = append(items, inventory_ledgers.ItemLine{
			ProductID: line.ProductID, ProductTeamID: r.TeamID, Quantity: line.Good, Total: value,
		})

		// THEN MINT what is left, at the typed price.
		if left > 0 {
			mints = append(mints, inventory_ledgers.Mint{
				Transaction:       t,
				TeamID:            r.TeamID,
				ProductID:         line.ProductID,
				Count:             left,
				PriceUnit:         line.PriceUnit,
				SupplierID:        line.SupplierID,
				SupplierChannelID: line.SupplierChannelID,
				ExpiredAt:         line.ExpiredAt,
				ChangeType:        models.ChangeCreateBatch,
				ActorID:           r.ActorID,
			})
			mintItem = append(mintItem, len(items)-1)
		}
	}

	err = batchWrites.Flush(tx)
	if err != nil {
		return posted, err
	}

	minted, err := inventory_ledgers.MintBatches(tx, mints)
	if err != nil {
		return posted, err
	}

	for i, b := range minted {
		items[mintItem[i]].Total += b.InitStockValuation
		posted.MintedValue += b.InitStockValuation
		posted.MintedBatchIDs = append(posted.MintedBatchIDs, b.ID)
	}

	_, err = inventory_ledgers.PutOnPlacements(tx, t, models.ChangeCreateBatch, r.ActorID, "", puts)
	if err != nil {
		return posted, err
	}

	err = writeClaims(tx, r.WarehouseID, claims)
	if err != nil {
		return posted, err
	}

	err = inventory_ledgers.AddItems(tx, t, items)
	if err != nil {
		return posted, err
	}

	return posted, nil
}

// ClaimedProducts is the products whose good units claimed an open loss in transaction t — a created batch's Terima
// (PostCreatedBatch's claims, writeClaims' rows) — with the units each claimed. ONE statement: the claim rows by
// `problem_claimed_transactions_transaction_idx`, each loss row by its primary key. A transaction that claimed nothing
// answers an empty map.
func ClaimedProducts(tx *gorm.DB, transactionID uint64) (map[uint64]int64, error) {
	out := map[uint64]int64{}
	if transactionID == 0 {
		return out, nil
	}

	var rows []struct {
		ProductID uint64
		Units     int64
	}

	err := tx.
		Table("problem_claimed_transactions AS c").
		Select("p.product_id, SUM(c.claimed_stock_count) AS units").
		Joins("JOIN warehouse_stock_problems p ON p.id = c.problem_id").
		Where("c.transaction_id = ?", transactionID).
		Group("p.product_id").
		Scan(&rows).
		Error
	if err != nil {
		return nil, fmt.Errorf("claims of transaction %d: %w", transactionID, err)
	}

	for _, r := range rows {
		out[r.ProductID] = r.Units
	}

	return out, nil
}

// OpenLossProducts is which of the owners' products have an OPEN `lost` row in the warehouse — the claim's own read
// (openLosses: claimed below claimable, the register's partial index), unlocked: it only asks whether one is there,
// and claims nothing. A received-count correction of a created batch asks it before a raise (the extra units would have
// to claim first, so it is refused).
func OpenLossProducts(
	tx *gorm.DB,
	warehouseID uint64,
	owners []inventory_ledgers.ProductOwner,
) (map[inventory_ledgers.ProductOwner]bool, error) {
	losses, _, err := openLosses(tx, warehouseID, owners, false)
	if err != nil {
		return nil, err
	}

	out := make(map[inventory_ledgers.ProductOwner]bool, len(losses))
	for owner, rows := range losses {
		out[owner] = len(rows) > 0
	}

	return out, nil
}
