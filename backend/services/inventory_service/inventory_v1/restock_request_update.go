package inventory_v1

import (
	"context"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// RestockRequestUpdate lets the RAISING team edit its own restock until the warehouse accepts it. Scoped to
// team_id: another team's restock reads as NotFound, exactly as for Cancel. It is a full REPLACE — the
// edit screen is the create form re-opened — and how much of it may change depends on where the box is:
//
//	ongoing  → every field (a-restock-is-edited-only-while-ongoing).
//	arrived  → the LINES only: count, total, line note. Lines may be added, never removed
//	           (the-lines-stay-editable-until-accepted, lines-can-be-added-not-removed-while-arrived). A NEW line may
//	           name its supplier and store; a stored line keeps its own (a-line-added-after-arrival-names-its-supplier).
//	           Any other field that differs from what is stored is refused.
//	otherwise → FailedPrecondition.
//
// Every edit is a row of the trail, the status unchanged (edits-are-in-the-same-trail), with what it changed under it —
// each field before and after (restock_log_changes.go); an edit that changes nothing is still a row, with none.
//
// The restock's NOTE is not part of an edit: a restock's notes are a timeline, added to and never rewritten
// (a-restocks-notes-are-a-timeline-added-to-never-edited — RestockRequestNoteAdd); the request carries none (backlog #218).
//
// The row is loaded FOR UPDATE and the status re-checked inside the transaction: the check and the write have to be
// atomic, or an edit racing the warehouse's accept could land just after the box was counted.
//
// An edit's DIFFERENCE lands on Analytic's Restock on the edit day (the-restock-before-the-accept-prototype-is-accepted):
// the ordered as it was out, as it is in — lines, shipping, warehouse — noted on the stock transaction's report, which
// writes it as the transaction's last statement (restock_metric_fold.go).
//
// A CREATED BATCH (restock_create_batch.go) is edited by the selling Owner and up only, while arrived (the arrived path:
// lines only, the parcel fields still empty), each line at its typed unit price — and its edit writes nothing on
// Analytic's Restock and announces no money.
func (s *Service) RestockRequestUpdate(
	ctx context.Context,
	req *connect.Request[inventoryv1.RestockRequestUpdateRequest],
) (*connect.Response[inventoryv1.RestockRequestUpdateResponse], error) {
	teamID := req.Msg.GetTeamId()
	msg := req.Msg

	err := productsOnce(msg.GetItems())
	if err != nil {
		return nil, restockErr(err)
	}

	// Only the team's own products (a-restock-carries-only-the-teams-own-products) — asked before the row is locked.
	err = s.ownProductsOnly(ctx, teamID, msg.GetItems())
	if err != nil {
		return nil, restockErr(err)
	}

	// The suppliers are asked BEFORE the row is locked — a call to another service must never run while this restock
	// is held FOR UPDATE, or a warehouse accepting the delivery waits out a network round-trip
	// (audits/services/inventory_service/concurrency/RestockRequestUpdate.md). Whether an answer MATTERS — only a line
	// whose supplier changed is checked — can only be known under the lock, so it is judged there.
	answers := s.askLineSuppliers(ctx, teamID, msg.GetItems())
	stores := s.askLineStores(ctx, teamID, msg.GetItems())
	account := s.askPayingAccount(ctx, teamID, msg.GetFinanceAccountId())

	var (
		rr         inventory_service_models.Restock
		oldAccount uint64
		oldAmount  float64
		editedAt   time.Time
		editLogID  uint64
		changes    []inventory_service_models.RestockLogChange
	)

	err = inventory_ledgers.StockTransaction(s.db.WithContext(ctx), func(tx *gorm.DB) error {
		loadErr := tx.
			Clauses(clause.Locking{Strength: "UPDATE"}).
			Where("id = ? AND team_id = ?", msg.GetRequestId(), teamID).
			First(&rr).
			Error
		if loadErr != nil {
			return loadErr
		}

		// A CREATED BATCH (the-selling-owner-creates-a-batch, the decision's ⚠ edit row): the Owner and up edit it, and
		// only while it waits for Terima — its lines, as an arrived restock's are, each at its typed unit price.
		if isCreatedBatch(&rr) {
			mayErr := mayCreateBatch(ctx)
			if mayErr != nil {
				return mayErr
			}

			if rr.Status != restockStatusArrived {
				return createdBatchNotOpenErr(&rr)
			}

			msg = createdBatchEdit(msg)
		}

		var stored []inventory_service_models.RestockItem

		storedErr := tx.
			Where("restock_id = ?", rr.ID).
			Order("id").
			Find(&stored).
			Error
		if storedErr != nil {
			return storedErr
		}

		byProduct := make(map[uint64]*inventory_service_models.RestockItem, len(stored))
		for i := range stored {
			byProduct[stored[i].ProductID] = &stored[i]
		}

		// Only a CHANGED supplier is validated. A full replace re-sends the supplier the form prefilled, so an
		// unchanged one is the line PRESERVING a reference it already holds. Re-checking it would make every restock
		// that names a since-deleted — or since-archived (a-supplier-and-its-store-can-be-archived, *work in flight*) —
		// supplier un-editable, about a field nobody touched.
		for _, item := range msg.GetItems() {
			want := item.GetSupplierId()
			if want == 0 {
				continue
			}

			old, ok := byProduct[item.GetProductId()]
			if ok && idOrZero(old.SupplierID) == want {
				continue
			}

			answer := answers[want]
			if answer.err != nil {
				return answer.err
			}

			// A changed supplier is named ANEW: an archived one is refused like a deleted one
			// (a-supplier-and-its-store-can-be-archived, *work in flight*); one the line kept is never judged.
			refusal := supplierRefusal(answer.state)
			if refusal != nil {
				return refusal
			}
		}

		// The same for a store: one the line already held is kept even if it was deleted or archived since; a store newly
		// named must belong to the line's supplier, be live and not be archived.
		for _, item := range msg.GetItems() {
			old, ok := byProduct[item.GetProductId()]
			if ok && idOrZero(old.SupplierChannelID) == item.GetSupplierChannelId() &&
				idOrZero(old.SupplierID) == item.GetSupplierId() {
				continue
			}

			// Archiving a supplier hides its stores with it (a-supplier-and-its-store-can-be-archived, *a supplier's
			// stores*): a store newly named under a supplier the line kept — archived since, so not judged above — is
			// refused as the supplier's archive. A changed supplier was judged above; askLineSuppliers answered every
			// line's, so no new call.
			if item.GetSupplierChannelId() != 0 && item.GetSupplierId() != 0 {
				answer := answers[item.GetSupplierId()]
				if answer.err != nil {
					return answer.err
				}

				if answer.state == SupplierArchived {
					return errRestockSupplierArchived
				}
			}

			storeErr := stores.check(item)
			if storeErr != nil {
				return storeErr
			}
		}

		// The paying account is judged like a supplier: only a CHANGED one must be one of the team's active accounts
		// (a-restock-names-its-paying-account, any-active-account-pays). The form re-sends the account it prefilled,
		// so an unchanged one PRESERVES what the restock already holds — re-checking it would lock the lines of a
		// restock whose account was archived since. An arrived restock cannot change it at all (editArrived).
		if rr.Status == restockStatusOngoing && msg.GetFinanceAccountId() != rr.FinanceAccountID {
			accountErr := account.checkActive()
			if accountErr != nil {
				return accountErr
			}
		}

		// The money BEFORE the edit, for the difference it may make (an-edit-sends-the-difference). Read here, before
		// editArrived changes the stored lines in place.
		oldAccount = rr.FinanceAccountID
		oldAmount = rr.ShipmentCost
		for i := range stored {
			oldAmount += stored[i].Total
		}

		// WHAT THIS EDIT CHANGES, field by field (edits-are-in-the-same-trail) — read before it is applied, while `rr` and
		// `stored` still hold what was there: editOngoing overwrites the restock, editArrived the stored lines in place.
		changes = restockEditChanges(&rr, stored, msg)

		// THE CREATED AS IT WAS, taken out on the edit day — read here for the same reason: from the warehouse, the
		// shipping and the lines still stored (the-restock-before-the-accept-prototype-is-accepted).
		before := restockShareFacts(&rr, stored, restockOrdered, -1)
		oldWarehouse := rr.WarehouseID

		// The transaction's clock, so the trail's edit and its difference on Analytic share one day.
		editedAt = inventory_ledgers.TxNow(tx)

		var editErr error

		switch rr.Status {
		case restockStatusOngoing:
			editErr = s.editOngoing(tx, &rr, msg, editedAt)
		case restockStatusArrived:
			editErr = editArrived(tx, &rr, stored, byProduct, msg, editedAt)
		default:
			editErr = errRestockNotEditable
		}

		if editErr != nil {
			return editErr
		}

		// What the lines now add up to, on the restock — the same in both windows (restockTotals).
		totalsErr := tx.
			Model(&rr).
			Updates(map[string]any{"subtotal": rr.Subtotal, "total": rr.Total}).
			Error
		if totalsErr != nil {
			return totalsErr
		}

		row, logErr := recordRestockLogRow(tx, rr.ID, rr.Status, rr.Status, actorFrom(ctx), overrideFrom(ctx), restockLogEdited, editedAt)
		if logErr != nil {
			return logErr
		}

		editLogID = row.ID

		// Under the edit's own row, in the same transaction: the trail says what changed, never only that something did.
		changesErr := recordRestockLogChanges(tx, row.ID, changes)
		if changesErr != nil {
			return changesErr
		}

		// Asking a warehouse to stock a product is what makes it VISIBLE there (#142) — a product added by this edit
		// included, under the restock's team (the-warehouse-link-names-its-owner-team). ON CONFLICT DO NOTHING, so the
		// products already linked cost nothing.
		linkErr := linkWarehouseProducts(tx, rr.WarehouseID, rr.TeamID, rr.Items)
		if linkErr != nil {
			return linkErr
		}

		// A CREATED BATCH stays out of Analytic's Restock (the decision's point 2): its edit moves nothing there.
		if isCreatedBatch(&rr) {
			return nil
		}

		// THE DIFFERENCE: what was created out, what is created in — they net per key, so an unchanged line adds nothing,
		// a moved restock leaves the old warehouse and reaches the new one, and changed shipping moves every line's share.
		after := restockShareFacts(&rr, rr.Items, restockOrdered, 1)

		factsErr := inventory_ledgers.NoteRestockFacts(tx, append(before, after...)...)
		if factsErr != nil {
			return factsErr
		}

		// A WAREHOUSE CHANGE moves the created transaction with the units, on the edit day
		// (the-restock-metric-is-the-owners-fourteen-fields). Any other edit leaves it where the create put it.
		if rr.WarehouseID == oldWarehouse {
			return nil
		}

		moves, movesErr := restockCreatedMoves(tx, &rr, rr.WarehouseID)
		if movesErr != nil {
			return movesErr
		}

		return inventory_ledgers.NoteMetricTransactions(tx, moves...)
	})
	if err != nil {
		// An ongoing edit to a resi or an Order ID another restock of the team holds
		// (a-reference-in-use-stops-the-restock-form): 00048's unique index refused the UPDATE — or two edits trading
		// references deadlocked on it. This restock is never its own duplicate — named once the transaction is gone
		// (restock_reference_in_use.go).
		if isReferenceClash(err) {
			return nil, s.referenceRefusal(ctx, teamID, msg.GetRequestId(), msg.GetReceipt(), msg.GetInvoiceRefId(), err)
		}

		return nil, restockErr(err)
	}

	// AFTER the commit, and only when the edit moved money: the amount changed, or the paying account did
	// (an-edit-sends-the-difference, an-edit-may-move-the-payment-to-another-account). A tracking number changes nothing
	// the account holds. A created batch moved no money and names no account: its edit announces nothing.
	if !isCreatedBatch(&rr) && (rr.FinanceAccountID != oldAccount || !san_money.Equal(restockAmount(&rr), oldAmount)) {
		s.publishRestockMoney(ctx, restockUpdatedEvent(&rr, editLogID, oldAccount, oldAmount, actorFrom(ctx), editedAt))
	}

	return connect.NewResponse(&inventoryv1.RestockRequestUpdateResponse{
		Request: restockRequestToProto(&rr),
	}), nil
}

// editOngoing replaces every field and every line. While ongoing nothing references a line — stock moves only at
// accept — so the lines are rewritten rather than diffed.
func (s *Service) editOngoing(
	tx *gorm.DB,
	rr *inventory_service_models.Restock,
	msg *inventoryv1.RestockRequestUpdateRequest,
	editedAt time.Time,
) error {
	// Required while ongoing (a-restock-names-its-paying-account); the field is not, so a restock raised before paying
	// accounts can still have its lines fixed once it has arrived.
	if msg.GetFinanceAccountId() == 0 {
		return errRestockAccountRequired
	}

	rr.WarehouseID = msg.GetWarehouseId()
	rr.Receipt = msg.GetReceipt()
	rr.ReceiptFile = msg.GetReceiptFile()
	rr.ShipmentID = msg.GetShipmentId()
	rr.InvoiceRefID = msg.GetInvoiceRefId()
	rr.FinanceAccountID = msg.GetFinanceAccountId()
	rr.ShipmentCost = msg.GetShipmentCost()

	// A map, not the struct: GORM skips a struct's zero values, which is precisely backwards here — clearing the resi
	// or zeroing the freight IS the edit, and a struct update would silently keep the old value.
	updErr := tx.
		Model(rr).
		Updates(map[string]any{
			"warehouse_id":       rr.WarehouseID,
			"receipt":            rr.Receipt,
			"receipt_file":       rr.ReceiptFile,
			"shipment_id":        rr.ShipmentID,
			"invoice_ref_id":     rr.InvoiceRefID,
			"finance_account_id": rr.FinanceAccountID,
			"shipment_cost":      rr.ShipmentCost,
			"updated_at":         editedAt,
		}).
		Error
	if updErr != nil {
		return updErr
	}

	delErr := tx.
		Where("restock_id = ?", rr.ID).
		Delete(&inventory_service_models.RestockItem{}).
		Error
	if delErr != nil {
		return delErr
	}

	items := restockItemModels(msg.GetItems())
	for i := range items {
		items[i].RestockID = rr.ID
	}

	createErr := tx.Create(&items).Error
	if createErr != nil {
		return createErr
	}

	rr.Items = items
	restockTotals(rr)

	return nil
}

// editArrived changes the lines and nothing else. A stored line keeps its id, its product and its supplier and store;
// its count, total and note follow the request. A line the request adds is inserted whole.
func editArrived(
	tx *gorm.DB,
	rr *inventory_service_models.Restock,
	stored []inventory_service_models.RestockItem,
	byProduct map[uint64]*inventory_service_models.RestockItem,
	msg *inventoryv1.RestockRequestUpdateRequest,
	editedAt time.Time,
) error {
	if !restockFieldsUnchanged(rr, msg) {
		return errRestockArrivedLinesOnly
	}

	sent := make(map[uint64]struct{}, len(msg.GetItems()))
	for _, item := range msg.GetItems() {
		sent[item.GetProductId()] = struct{}{}
	}

	for i := range stored {
		if _, kept := sent[stored[i].ProductID]; !kept {
			return errRestockLineRemoved
		}
	}

	var added []inventory_service_models.RestockItem

	for _, item := range msg.GetItems() {
		old, ok := byProduct[item.GetProductId()]
		if !ok {
			row := restockKindItemModels(rr.Kind, []*inventoryv1.RestockRequestItem{item})[0]
			row.RestockID = rr.ID
			added = append(added, row)

			continue
		}

		if idOrZero(old.SupplierID) != item.GetSupplierId() ||
			idOrZero(old.SupplierChannelID) != item.GetSupplierChannelId() {
			return errRestockArrivedSupplierLocked
		}

		old.Count = item.GetCount()
		old.Total = item.GetTotal()
		old.PriceUnit = linePriceUnit(old.Total, old.Count)

		// A created batch's line keeps its unit price as typed; its total (createdBatchEdit's) follows it.
		if isCreatedBatch(rr) {
			old.PriceUnit = item.GetPriceUnit()
		}

		old.Note = item.GetNote()

		lineErr := tx.
			Model(old).
			Updates(map[string]any{
				"count":      old.Count,
				"total":      old.Total,
				"price_unit": old.PriceUnit,
				"note":       old.Note,
				"updated_at": editedAt,
			}).
			Error
		if lineErr != nil {
			return lineErr
		}
	}

	if len(added) > 0 {
		addErr := tx.Create(&added).Error
		if addErr != nil {
			return addErr
		}
	}

	touchErr := tx.Model(rr).Update("updated_at", editedAt).Error
	if touchErr != nil {
		return touchErr
	}

	rr.Items = append(stored, added...)
	restockTotals(rr)

	return nil
}

// restockFieldsUnchanged is true when everything but the lines is what is stored — the only edit an arrived restock
// takes.
func restockFieldsUnchanged(rr *inventory_service_models.Restock, msg *inventoryv1.RestockRequestUpdateRequest) bool {
	return rr.WarehouseID == msg.GetWarehouseId() &&
		rr.Receipt == msg.GetReceipt() &&
		rr.ReceiptFile == msg.GetReceiptFile() &&
		rr.ShipmentID == msg.GetShipmentId() &&
		rr.InvoiceRefID == msg.GetInvoiceRefId() &&
		rr.FinanceAccountID == msg.GetFinanceAccountId() &&
		san_money.Equal(rr.ShipmentCost, msg.GetShipmentCost())
}

// supplierAnswer is supplier_service's answer about one supplier, taken before any lock.
type supplierAnswer struct {
	state SupplierState
	err   error
}

// askLineSuppliers asks once per distinct supplier the lines name. A line naming none asks nothing.
func (s *Service) askLineSuppliers(
	ctx context.Context,
	teamID uint64,
	items []*inventoryv1.RestockRequestItem,
) map[uint64]supplierAnswer {
	answers := make(map[uint64]supplierAnswer, len(items))

	for _, item := range items {
		id := item.GetSupplierId()
		if id == 0 {
			continue
		}

		if _, done := answers[id]; done {
			continue
		}

		state, err := s.suppliers.SupplierState(ctx, teamID, id)
		answers[id] = supplierAnswer{state: state, err: err}
	}

	return answers
}
