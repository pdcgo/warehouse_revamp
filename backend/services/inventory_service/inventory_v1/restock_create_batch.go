package inventory_v1

import (
	"context"
	"errors"
	"fmt"

	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_mutations"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// A CREATED BATCH (docs/business/inventory/batch_decision.md#the-selling-owner-creates-a-batch) is a restock of its own
// kind, `restocks.kind = 'create_batch'`: the selling team's Owner and up bring goods in at the unit price they type.
// It names no paying account and has no parcel — no resi, label photo, courier, shipping or Order ID (00076's CHECK
// keeps those columns empty) — and moves no money: nothing is posted to the financial account at its create, edit or
// cancel, and nothing is written onto Analytic's Restock. It is created straight at ARRIVED (point 1, straight to
// Terima), so the warehouse's restock list shows it ready to receive.
//
// What differs from a restock, act by act:
//
//	create   the Owner and up only (mayCreateBatch); the lines' typed price_unit, total = price_unit × count
//	         (restockKindItemModels, restockTotals); arrived at once, by the creator; no account asked, no money event,
//	         no restock facts or marks.
//	edit     the arrived path (lines only), the Owner and up only; no restock facts, no money event.
//	cancel   while arrived (a restock cancels only while ongoing — the decision's ⚠ cancel row), the Owner and up only;
//	         no facts, no money event, `money_returned` ignored — the trail says cancelled with no money word.
//	refused  Tandai Tiba, give up as lost, and a resolution (refund / return / reshipping): restock_is_created_batch.
var (
	// The Owner and up (the decision's 🔄 *selling owner and up*): never the selling Admin or CS, nor the warehouse.
	errCreateBatchOwnerOnly = errors.New(
		"a created batch is created, edited and cancelled by the selling team's Owner, Root or the Administrator only")
	// A created batch has no parcel: nothing to sign for, give up or resolve against a supplier.
	errRestockIsCreatedBatch = errors.New("a created batch has no parcel")
	// Edited or cancelled only until the warehouse receives it.
	errCreatedBatchNotOpen = errors.New("a created batch is edited or cancelled only until the warehouse receives it")
	// No courier brought it (point 1), so its Terima takes no courier's charge — refused here, before 00076's CHECK
	// would answer it as an Internal error.
	errCreatedBatchNoCourier = errors.New("a created batch has no courier, so its Terima takes no courier's charge")
	// KOREKSI JUMLAH TERIMA of a created batch's line that claimed a loss at its Terima, or of a raise beside an open loss
	// of its product here (createdBatchCorrectionHold) — Sesuaikan Stok is the way.
	errCreatedBatchCorrectionClaims = errors.New(
		"this created batch's line meets a lost unit here — its received count is not corrected; use Sesuaikan Stok")
)

// restockKindToText is the wire's kind as stored: CREATE_BATCH is a created batch; UNSPECIFIED and RESTOCK are a
// restock, exactly as before the kind existed — every caller that names no kind raises a restock.
func restockKindToText(kind inventoryv1.RestockKind) string {
	if kind == inventoryv1.RestockKind_RESTOCK_KIND_CREATE_BATCH {
		return restockKindCreateBatch
	}

	return restockKindRestock
}

// restockKindFromText is the stored kind on the wire — never UNSPECIFIED for a row that has one.
func restockKindFromText(text string) inventoryv1.RestockKind {
	switch text {
	case restockKindRestock:
		return inventoryv1.RestockKind_RESTOCK_KIND_RESTOCK
	case restockKindCreateBatch:
		return inventoryv1.RestockKind_RESTOCK_KIND_CREATE_BATCH
	default:
		return inventoryv1.RestockKind_RESTOCK_KIND_UNSPECIFIED
	}
}

// isCreatedBatch is whether the stored restock is a created batch.
func isCreatedBatch(rr *inventory_service_models.Restock) bool {
	return rr.Kind == restockKindCreateBatch
}

// mayCreateBatch NARROWS a created batch's create, edit and cancel to the selling team's Owner and up — the role the
// access interceptor resolved for this request's scope (san_auth.GetCallerRole, *THE ONE OTHER USE*, as
// product_v1.mayChangeBundle narrows a bundle). The proto policy lets the selling Admin and CS raise and edit a
// RESTOCK; it cannot say "not this kind", so the handler says it.
//
// ROLE_SELLING_OWNER passes. Root or the Administrator in through the root-team bypass hold no role in the team — that
// is san_auth.IsOverride's own reading (a person, a scoped request, ROLE_UNSPECIFIED, not a monitor) — and pass too:
// they reach every Owner act of a team (the decision's 🔄 *selling owner and up*). Everything else is refused: the
// selling Admin and CS, a warehouse role, an unscoped call. ⚠ One edge, accepted as on a bundle: a person who is Root
// AND an Admin of this team reads as the Admin here.
func mayCreateBatch(ctx context.Context) error {
	if san_auth.GetCallerRole(ctx) == role_basev1.Role_ROLE_SELLING_OWNER {
		return nil
	}

	if san_auth.IsOverride(ctx) {
		return nil
	}

	return errCreateBatchOwnerOnly
}

// createdBatchNotOpen is the refusal of an edit or cancel of a created batch past arrived — received or cancelled.
func createdBatchNotOpenErr(rr *inventory_service_models.Restock) error {
	return withFacts(fmt.Errorf("%w: this one is %s", errCreatedBatchNotOpen, rr.Status),
		&inventoryv1.CreatedBatchNotOpenError{RestockStatus: restockStatusFromText(rr.Status)})
}

// createdBatchHasNoParcel is the refusal of a parcel's act — `act` says which — on a created batch.
func createdBatchHasNoParcel(act string) error {
	return fmt.Errorf("%w: %s", errRestockIsCreatedBatch, act)
}

// createdBatchEdit is a created batch's edit with each line's total worked out from its typed unit price — what the line
// will store — so the trail's before/after (restockEditChanges) and the arrived path read it as they read a restock's
// totals. A copy: the caller's message is never changed.
func createdBatchEdit(msg *inventoryv1.RestockRequestUpdateRequest) *inventoryv1.RestockRequestUpdateRequest {
	out := proto.Clone(msg).(*inventoryv1.RestockRequestUpdateRequest)

	for _, item := range out.GetItems() {
		item.Total = item.GetPriceUnit() * float64(item.GetCount())
	}

	return out
}

// createdBatchCorrectionHold refuses KOREKSI JUMLAH TERIMA of a created batch's line where the count would meet a lost
// unit (the spec's ⚠ correction row, the-selling-owner-creates-a-batch point 7): a line whose good units claimed any
// lost unit at its Terima — they went back into the losses' old batches, so the line has no batch of its own to correct
// and which claim a unit out would undo is nobody's decision — and a RAISE while the owning team has an open `lost` row
// of that product in this warehouse, whose extra units would have to claim it first. *Sesuaikan Stok* (a found or a loss
// on the rack) is the way for both. Opening stock never meets a loss, so the usual correction runs as a restock line's.
//
// Read after the restock row's lock and before any batch (lock-order.md): the Terima's claims (one statement, by its
// transaction), then — only when a line is raised — the open losses of the raised products (the claim's own read,
// unlocked: it claims nothing). A plain restock never comes here.
func createdBatchCorrectionHold(
	tx *gorm.DB,
	rr *inventory_service_models.Restock,
	items map[uint64]*inventory_service_models.RestockItem,
	lines []*inventoryv1.ReceivedCountLine,
) error {
	claimed, err := inventory_mutations.ClaimedProducts(tx, rr.TransactionID)
	if err != nil {
		return err
	}

	var raised []inventory_ledgers.ProductOwner

	for _, line := range lines {
		item := items[line.GetItemId()]

		if claimed[item.ProductID] > 0 {
			return createdBatchCorrectionClaimsErr(item)
		}

		if line.GetReceivedCount() > item.ReceivedCount {
			raised = append(raised, inventory_ledgers.ProductOwner{TeamID: rr.TeamID, ProductID: item.ProductID})
		}
	}

	if len(raised) == 0 {
		return nil
	}

	open, err := inventory_mutations.OpenLossProducts(tx, rr.WarehouseID, raised)
	if err != nil {
		return err
	}

	for _, line := range lines {
		item := items[line.GetItemId()]
		owner := inventory_ledgers.ProductOwner{TeamID: rr.TeamID, ProductID: item.ProductID}

		if line.GetReceivedCount() > item.ReceivedCount && open[owner] {
			return createdBatchCorrectionClaimsErr(item)
		}
	}

	return nil
}

// createdBatchCorrectionClaimsErr is createdBatchCorrectionHold's refusal, naming the line's product.
func createdBatchCorrectionClaimsErr(item *inventory_service_models.RestockItem) error {
	return &inventory_mutations.NamedError{
		Err:         errCreatedBatchCorrectionClaims,
		ProductID:   item.ProductID,
		ProductName: item.Name,
	}
}
