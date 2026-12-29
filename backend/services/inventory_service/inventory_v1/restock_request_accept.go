package inventory_v1

import (
	"context"
	"fmt"
	"strings"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_mutations"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// RestockRequestAccept is the receiving WAREHOUSE counting the box in (any-warehouse-member-counts-what-arrived): per
// line, what is in the box and how many of those are broken; the short units are the difference, written as MISSING
// (a-short-unit-at-the-door-is-missing). The good units become stock on the placements named, in ONE transaction with
// the status — the restock row is locked first, and only an ongoing or arrived restock is accepted
// (accept-locks-the-restock).
//
// More in the box than the line says is refused: the selling team adds the extra by an edit first
// (accept-refuses-more-than-the-line-says, extra-units-are-added-by-the-selling-teams-edit).
//
// A CREATED BATCH (kind create_batch — the-selling-owner-creates-a-batch) is received the same way, except: it has no
// courier, so a courier's charge is refused (created_batch_no_courier); each line lands at its stored price_unit, with no
// freight; its good units first claim the owning team's open losses of the product here and only the rest mint
// (inventory_mutations.PostCreatedBatch — ONE `create_batch` transaction), the warehouse's debt for the claimed units given
// back in this transaction (postCountDebts, as a found's); it writes nothing on Analytic's Restock and announces no
// RestockAccepted — supplier_service would count it as bought, and it has no courier's charge for balance to post.
func (s *Service) RestockRequestAccept(
	ctx context.Context,
	req *connect.Request[inventoryv1.RestockRequestAcceptRequest],
) (*connect.Response[inventoryv1.RestockRequestAcceptResponse], error) {
	warehouseID := req.Msg.GetTeamId()

	// THE COURIER'S CHARGE AT THE DOOR — one per restock, with its note (the-courier-is-paid-once-per-restock). The note —
	// what it was for — is OPTIONAL (the-couriers-charge-note-is-optional): an amount with no note is kept and owed as it
	// is, and a note given is kept as typed.
	courierCharge := req.Msg.GetWarehouseAdditionalCost()
	courierNote := req.Msg.GetWarehouseAdditionalCostNote()

	// THE COURIER'S SLIP, optional (the-courier-slip-has-an-optional-photo) — kept beside the charge it belongs to, so
	// only with a charge: with none there is no slip, and a photo sent anyway is dropped, never kept on its own.
	courierSlip := ""
	if courierCharge > 0 {
		courierSlip = req.Msg.GetWarehouseAdditionalCostFile()
	}

	var (
		rr        inventory_service_models.Restock
		acceptLog inventory_service_models.RestockLog
	)

	err := inventory_ledgers.StockTransaction(s.db.WithContext(ctx), func(tx *gorm.DB) error {
		loadErr := tx.
			Clauses(clause.Locking{Strength: "UPDATE"}).
			// The lock is on the restock row — the SAME lock cancel takes, so an accept and a cancel at the same
			// second queue on it and the second sees what the first did. Lines load separately (FOR UPDATE and a
			// join do not mix).
			Preload("Items", func(db *gorm.DB) *gorm.DB { return db.Order("id ASC") }).
			Where("id = ? AND warehouse_id = ?", req.Msg.GetRequestId(), warehouseID).
			First(&rr).
			Error
		if loadErr != nil {
			return loadErr
		}

		if rr.Status != restockStatusOngoing && rr.Status != restockStatusArrived {
			return errRestockNotAcceptable
		}

		// A CREATED BATCH has no courier (point 1): a charge at its Terima is refused here, before anything is written —
		// 00076's CHECK would answer it as an Internal error.
		createdBatch := isCreatedBatch(&rr)
		if createdBatch && courierCharge > 0 {
			return errCreatedBatchNoCourier
		}

		if len(rr.Items) == 0 {
			return errRestockNoItems
		}

		type placement struct {
			rack     uint64
			quantity int64
		}

		type countedLine struct {
			received    int64
			broken      int64
			brokenNote  string
			missingNote string
			// The broken units' photo, a document id; "" = none (a-broken-product-carries-a-photo).
			brokenPhoto string
			placements  []placement
			// The expiry read off the box, its Jakarta midnight; nil = none (the-warehouse-types-the-expiry-at-the-accept).
			expiredAt *time.Time
		}

		counted := make(map[uint64]countedLine, len(req.Msg.GetLines()))

		// Every rack named, checked once after the lines (ledger-writes-are-set-based).
		var named []uint64

		for _, line := range req.Msg.GetLines() {
			if _, dup := counted[line.GetItemId()]; dup {
				return errRestockCountIncomplete
			}

			cl := countedLine{
				received:    line.GetReceivedCount(),
				broken:      line.GetBrokenCount(),
				brokenNote:  line.GetBrokenNote(),
				missingNote: line.GetMissingNote(),
				brokenPhoto: line.GetBrokenPhotoFile(),
			}

			if cl.broken > cl.received {
				return errRestockBrokenOverReceived
			}

			// THE EXPIRY READ OFF THE BOX — a Jakarta day; the pattern let through only its shape, so a day that is not
			// on the calendar is refused here. A past day is not: the box says what it says.
			expiredAt, expiryErr := expiryDay(line.GetExpiresOn())
			if expiryErr != nil {
				return expiryErr
			}

			cl.expiredAt = expiredAt

			// WHERE THE GOOD UNITS WENT. Every unit in stock is on a placement (there-is-no-unplaced-pile), each named
			// once, and together they hold exactly received − broken.
			var placed int64

			seen := make(map[uint64]struct{}, len(line.GetPlacements()))

			for _, p := range line.GetPlacements() {
				id := p.GetPlacementId()

				if _, dup := seen[id]; dup {
					return errRestockPlacementDuplicate
				}

				seen[id] = struct{}{}
				named = append(named, id)

				placed += p.GetQuantity()

				cl.placements = append(cl.placements, placement{rack: id, quantity: p.GetQuantity()})
			}

			good := cl.received - cl.broken

			if good > 0 && len(cl.placements) == 0 {
				return errRestockLineNoPlace
			}

			if placed != good {
				return errRestockPlacementMismatch
			}

			counted[line.GetItemId()] = cl
		}

		// Placements of the ACCEPTING warehouse — another warehouse's reads as NotFound.
		exists, checkErr := racksExist(tx, warehouseID, named)
		if checkErr != nil {
			return checkErr
		}

		if !exists {
			return errRackMissing
		}

		if len(counted) != len(rr.Items) {
			return errRestockCountIncomplete
		}

		// Nothing above the line's count — checked against the line, which only the loaded rows know.
		for i := range rr.Items {
			line, ok := counted[rr.Items[i].ID]
			if !ok {
				return errRestockCountIncomplete
			}

			if line.received > rr.Items[i].Count {
				return errRestockOverCount
			}
		}

		actor := actorFrom(ctx)
		override := overrideFrom(ctx)

		// THE FREIGHT every unit carries: the shipping and the courier's charge — part of what the goods cost to get here
		// (the-couriers-ask-is-in-the-unit-price), outside the restock's total, inside the unit price.
		freight := rr.ShipmentCost + courierCharge

		// The landed unit price, over every unit ORDERED (all-qty-is-every-unit-ordered): the batch's price below and a
		// broken or missing unit's, FILLED BY THE SYSTEM and stored (the-problem-price-is-filled-by-the-system).
		var allQty int64
		for i := range rr.Items {
			allQty += rr.Items[i].Count
		}

		// A created batch's line lands at the unit price the Owner typed, exactly — it has no freight, and its total ÷ its
		// count need not give the typed price back in floating point.
		landedOf := func(item inventory_service_models.RestockItem) float64 {
			if createdBatch {
				return item.PriceUnit
			}

			return inventory_mutations.LandedPrice(item.Total, item.Count, freight, allQty)
		}

		itemIDs := make([]int64, 0, len(rr.Items))
		received := make([]int64, 0, len(rr.Items))
		problems := make([]inventory_service_models.RestockProblemItem, 0, len(rr.Items))

		for i := range rr.Items {
			item := rr.Items[i]
			line := counted[item.ID]

			// What was IN THE BOX, broken included (any-warehouse-member-counts-what-arrived); the good units are this
			// less the broken row below.
			rr.Items[i].ReceivedCount = line.received
			itemIDs = append(itemIDs, int64(item.ID))
			received = append(received, line.received)

			// THE PROBLEM ROWS, written before stock moves: broken as typed, missing worked out, each with the warehouse's
			// optional note (a-broken-reason-is-optional) and the landed price — the same as a good unit's
			// (all-qty-is-every-unit-ordered). Keyed by restock and product, one row per kind. The broken row also keeps
			// the units' photo (a-broken-product-carries-a-photo); a line with no broken unit has no such row, so a photo
			// sent for it is stored nowhere, and a missing row never has one.
			landed := landedOf(item)

			problem := func(kind string, count int64, note, photo string) inventory_service_models.RestockProblemItem {
				return inventory_service_models.RestockProblemItem{
					RestockID:         rr.ID,
					ProductID:         item.ProductID,
					SupplierChannelID: item.SupplierChannelID,
					ProblemType:       kind,
					Count:             count,
					PriceUnit:         landed,
					Total:             landed * float64(count),
					Note:              note,
					PhotoFile:         photo,
				}
			}

			if line.broken > 0 {
				problems = append(problems, problem(restockProblemBroken, line.broken, line.brokenNote, line.brokenPhoto))
			}

			if missing := item.Count - line.received; missing > 0 {
				problems = append(problems, problem(restockProblemMissing, missing, line.missingNote, ""))
			}

			// Where the good units went, for the answer — the ledger's rack rows below are the record.
			for _, p := range line.placements {
				rack := p.rack

				rr.Items[i].Placements = append(rr.Items[i].Placements, inventory_service_models.RestockReceivedPlacement{
					RestockItemID: item.ID,
					RackID:        &rack,
					Quantity:      p.quantity,
				})
			}
		}

		// Every line's box count in ONE statement, and every problem row in ONE insert
		// (ledger-writes-are-set-based).
		countErr := tx.Exec(`
			UPDATE restock_items AS i
			SET received_count = v.received_count, updated_at = NOW()
			FROM unnest(CAST(? AS bigint[]), CAST(? AS bigint[])) AS v(id, received_count)
			WHERE i.id = v.id`,
			int64Array(itemIDs), int64Array(received),
		).Error
		if countErr != nil {
			return countErr
		}

		if len(problems) > 0 {
			problemErr := tx.Create(&problems).Error
			if problemErr != nil {
				return problemErr
			}

			rr.Problems = append(rr.Problems, problems...)

			// THE PROBLEM IS A SYSTEM TAG, NOT A STATUS (a-restock-problem-is-a-system-tag, the owner's "A": one tag per
			// kind): missing units put *Barang kurang* on, broken units *Barang rusak* — the app puts them on, in this
			// transaction, and the restock stays accepted. Nobody puts them on or takes them off by hand.
			problemTagErr := putAppTags(tx, rr.ID, time.Now(), problemAppTasks(problems)...)
			if problemTagErr != nil {
				return problemTagErr
			}
		}

		// A created batch writes nothing on Analytic's Restock — no door, no accepted mark, no COD (point 2: its own
		// kind, which the Restock metric leaves out).
		if !createdBatch {
			// THE DOOR on Analytic's Restock (the-inventory-metrics-prototype-is-accepted: broken and missing at the door;
			// their amounts the units' share of the restock's total — the-restock-metric-is-the-owners-fourteen-fields),
			// keyed like the batch the line's good units mint — the restock's warehouse and team, the line's supplier — and
			// written as the transaction's last rows, with its stock changes (inventory_ledgers.StockTransaction).
			door := make([]inventory_ledgers.DoorRow, 0, len(rr.Items))
			for i := range rr.Items {
				item := rr.Items[i]
				line := counted[item.ID]
				missing := item.Count - line.received

				door = append(door, inventory_ledgers.DoorRow{
					WarehouseID:  rr.WarehouseID,
					TeamID:       rr.TeamID,
					ProductID:    item.ProductID,
					SupplierID:   derefID(item.SupplierID),
					Source:       inventory_ledgers.DoorRestock,
					Broken:       line.broken,
					Missing:      missing,
					BrokenValue:  restockUnitsShare(&rr, item, allQty, line.broken),
					MissingValue: restockUnitsShare(&rr, item, allQty, missing),
				})
			}

			doorErr := inventory_ledgers.NoteDoor(tx, door...)
			if doorErr != nil {
				return doorErr
			}

			// ACCEPTED TRANSACTION on the accept day, once per key.
			marksErr := inventory_ledgers.NoteMetricTransactions(tx,
				restockMarks(&rr, rr.Items, inventory_ledgers.MetricTransactionSum{Accepted: 1})...)
			if marksErr != nil {
				return marksErr
			}

			// THE COURIER'S COD on Analytic's Restock, on the accept day: Terima's final figure, spread over the lines by the
			// units ordered as the landed price spreads it (the-restock-before-the-accept-prototype-is-accepted).
			codErr := inventory_ledgers.NoteRestockFacts(tx, restockCODFacts(&rr, rr.Items, courierCharge)...)
			if codErr != nil {
				return codErr
			}
		}

		// THE DECIDED LEDGERS, in the same transaction (the-decided-ledgers-come-before-the-restock-accept): one batch per
		// line with good units at the landed price over every unit ORDERED, its units on the racks named, one item per
		// product. They are the stock record — nothing else is written for the goods.
		ledgerLines := make([]inventory_mutations.RestockLine, 0, len(rr.Items))

		for i := range rr.Items {
			item := rr.Items[i]
			line := counted[item.ID]

			placements := make([]inventory_mutations.RestockPlacement, 0, len(line.placements))
			for _, p := range line.placements {
				placements = append(placements, inventory_mutations.RestockPlacement{PlacementID: p.rack, Count: p.quantity})
			}

			ledgerLines = append(ledgerLines, inventory_mutations.RestockLine{
				ProductID:         item.ProductID,
				Good:              line.received - line.broken,
				PriceUnit:         landedOf(item),
				SupplierID:        derefID(item.SupplierID),
				SupplierChannelID: derefID(item.SupplierChannelID),
				// On the batch this line mints — none for a line with no good unit, so its date is stored nowhere.
				ExpiredAt:  line.expiredAt,
				Placements: placements,
			})
		}

		ledger := inventory_mutations.Restock{
			WarehouseID: rr.WarehouseID,
			TeamID:      rr.TeamID,
			ActorID:     actor,
			IsOverride:  override,
			Lines:       ledgerLines,
		}

		if createdBatch {
			// CLAIM FIRST, THEN MINT — one `create_batch` transaction (points 2 and 7) — and the warehouse's debt for the
			// claimed units given back, keyed by that transaction, exactly as a found's approval gives it back.
			posted, postErr := inventory_mutations.PostCreatedBatch(tx, ledger)
			if postErr != nil {
				return postErr
			}

			debtErr := s.postCountDebts(ctx, tx, rr.WarehouseID, actor, []inventory_mutations.CountTransaction{posted})
			if debtErr != nil {
				return debtErr
			}

			rr.TransactionID = posted.Transaction.ID
		} else {
			ledgerTx, ledgerErr := inventory_mutations.PostRestock(tx, ledger)
			if ledgerErr != nil {
				return ledgerErr
			}

			rr.TransactionID = ledgerTx.ID
		}

		// Accepted from ongoing or from arrived (accept-locks-the-restock); the trail says which.
		from := rr.Status
		rr.Status = restockStatusAccepted

		acceptedAt := time.Now()

		rr.AcceptedByUserID = actor
		rr.AcceptedAt = &acceptedAt

		// The courier's charge: ONE per restock, on the restock, with its note (the-courier-is-paid-once-per-restock)
		// and the photo of its slip (the-courier-slip-has-an-optional-photo) — on the row this transaction already holds.
		// FINAL: it REPLACES whatever Tandai Tiba noted, never adds to it — the page opens with Tiba's and sends what is
		// in its form (the-courier-charge-is-noted-at-tiba-and-final-at-terima).
		rr.WarehouseAdditionalCost = courierCharge
		rr.WarehouseAdditionalCostNote = courierNote
		rr.WarehouseAdditionalCostFile = courierSlip

		updates := map[string]any{
			"status":                         restockStatusAccepted,
			"accepted_by_user_id":            actor,
			"accepted_at":                    acceptedAt,
			"warehouse_additional_cost":      courierCharge,
			"warehouse_additional_cost_note": courierNote,
			"warehouse_additional_cost_file": courierSlip,
			"transaction_id":                 rr.TransactionID,
			"updated_at":                     acceptedAt,
		}

		// Counted straight from ongoing, the box arrived the moment it was counted: the same person signed for it
		// (the-restock-prototype-is-accepted — the accept screen stamps it so).
		if rr.ArrivedAt == nil {
			rr.ArrivedAt = &acceptedAt
			rr.ArrivedByUserID = actor
			updates["arrived_at"] = acceptedAt
			updates["arrived_by_user_id"] = actor
		}

		// The lines and problems are already written — without the Omit, GORM would upsert them all again from rr.
		statusErr := tx.Model(&rr).Omit(clause.Associations).Updates(updates).Error
		if statusErr != nil {
			return statusErr
		}

		var logErr error

		// Kept: the event reads the accept's override stamp from this row (an-override-is-stamped-in-every-service).
		acceptLog, logErr = recordRestockLogRow(tx, rr.ID, from, restockStatusAccepted, actor, override,
			acceptDescription(rr, courierCharge), acceptedAt)
		if logErr != nil {
			return logErr
		}

		// WHAT THE SELLING TEAM OWES THE WAREHOUSE for the charge is NOT written here: balance posts it from *Restock
		// Accepted*, which carries the charge (balance-posts-the-couriers-debt-from-the-event). The charge saved on the
		// restock above is the record a lost event can be posted again from.
		return nil
	})
	if err != nil {
		return nil, restockErr(err)
	}

	// AFTER the commit, never inside: downstream folds must not be able to fail the accept. A created batch announces
	// nothing: supplier_service folds RestockAccepted into what was BOUGHT from the supplier, and balance posts the
	// courier's charge from it — a created batch was bought from nobody and had no courier.
	if !isCreatedBatch(&rr) {
		s.publishAccepted(ctx, &rr, acceptLog)
	}

	return connect.NewResponse(&inventoryv1.RestockRequestAcceptResponse{
		Request: restockRequestToProto(&rr),
	}), nil
}

// problemAppTasks is the app tasks whose tags the problem rows call for — "restock.problem.missing" for any missing
// units, "restock.problem.broken" for any broken ones; each once.
func problemAppTasks(problems []inventory_service_models.RestockProblemItem) []string {
	var missing, broken bool

	for _, p := range problems {
		if p.Count <= 0 {
			continue
		}

		switch p.ProblemType {
		case restockProblemMissing:
			missing = true
		case restockProblemBroken:
			broken = true
		}
	}

	tasks := make([]string, 0, 2)
	if missing {
		tasks = append(tasks, appTaskProblemMissing)
	}

	if broken {
		tasks = append(tasks, appTaskProblemBroken)
	}

	return tasks
}

// acceptDescription is the accept's trail row in words: what broke, what was missing and what the courier asked at the
// door — "accepted — 1 broken, 2 missing; courier's charge Rp 5.000". The charge sits on the step that paid it, so the
// team that owes it sees it on its own timeline (#184) without a step of its own (every-status-change-is-logged).
func acceptDescription(rr inventory_service_models.Restock, courierCharge float64) string {
	var broken, missing int64

	for _, c := range problemCountsByProduct(rr.Problems) {
		broken += c.broken
		missing += c.missing
	}

	parts := []string{fmt.Sprintf("%d broken, %d missing", broken, missing)}
	if courierCharge > 0 {
		parts = append(parts, "courier's charge "+san_money.Text(courierCharge))
	}

	return restockLogAccepted + " — " + strings.Join(parts, "; ")
}

// derefID reads an optional id: 0 when the line names none.
func derefID(id *uint64) uint64 {
	if id == nil {
		return 0
	}

	return *id
}

// expiryDay is an accept line's expiry day as the batch stores it: that Jakarta day's midnight
// (the-warehouse-types-the-expiry-at-the-accept — the date alone, Jakarta's). Empty is none (nil). A string of the right
// shape that is not a day on the calendar ("2026-02-30") is refused.
func expiryDay(day string) (*time.Time, error) {
	if day == "" {
		return nil, nil
	}

	at, err := time.ParseInLocation("2006-01-02", day, jakarta)
	if err != nil {
		return nil, withFacts(fmt.Errorf("%w: %q", errRestockExpiryInvalid, day), &inventoryv1.RestockExpiryInvalidError{Expiry: day})
	}

	return &at, nil
}
