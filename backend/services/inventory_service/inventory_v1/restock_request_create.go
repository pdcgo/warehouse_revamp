package inventory_v1

import (
	"context"
	"strings"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// RestockRequestCreate records a selling team's restock (status ONGOING) with its priced lines. It does NOT touch stock
// — the warehouse does that when it accepts.
//
// Each line may name a supplier, which must be a LIVE one — any selling team's, since team B restocks from team A's
// supplier on its own restock (a-team-restocks-from-another-teams-supplier). It is asked of supplier_service, which
// owns suppliers (the-supplier-gets-its-own-service); a deleted or unknown one is NotFound. A product appears once
// (a-product-appears-once-per-restock).
func (s *Service) RestockRequestCreate(
	ctx context.Context,
	req *connect.Request[inventoryv1.RestockRequestCreateRequest],
) (*connect.Response[inventoryv1.RestockRequestCreateResponse], error) {
	teamID := req.Msg.GetTeamId()

	err := productsOnce(req.Msg.GetItems())
	if err != nil {
		return nil, restockErr(err)
	}

	// Only the team's own products (a-restock-carries-only-the-teams-own-products) — asked before any transaction.
	err = s.ownProductsOnly(ctx, teamID, req.Msg.GetItems())
	if err != nil {
		return nil, restockErr(err)
	}

	// Asked BEFORE the transaction, never inside one: a call to another service would hold a pooled connection — and
	// any lock already taken — for a network round-trip (audits/services/inventory_service/concurrency/lock-order.md).
	// A supplier deleted between this answer and the commit leaves the same state as "restock first, then delete",
	// which is kept on purpose.
	err = s.liveLineSuppliers(ctx, teamID, req.Msg.GetItems())
	if err != nil {
		return nil, restockErr(err)
	}

	stores := s.askLineStores(ctx, teamID, req.Msg.GetItems())

	// The account that paid must be one of the team's ACTIVE accounts, never an `unknown` one
	// (a-restock-names-its-paying-account, any-active-account-pays) — asked of financial_account_service before the
	// transaction, like the suppliers. An account archived between this answer and the commit is the same state as
	// "restock first, then archive", which is kept.
	err = s.askPayingAccount(ctx, teamID, req.Msg.GetFinanceAccountId()).checkActive()
	if err != nil {
		return nil, restockErr(err)
	}

	for _, item := range req.Msg.GetItems() {
		err = stores.check(item)
		if err != nil {
			return nil, restockErr(err)
		}
	}

	rr := inventory_service_models.Restock{
		TeamID:           teamID,
		WarehouseID:      req.Msg.GetWarehouseId(),
		Status:           restockStatusOngoing,
		InvoiceRefID:     req.Msg.GetInvoiceRefId(),
		Receipt:          req.Msg.GetReceipt(),
		ReceiptFile:      req.Msg.GetReceiptFile(),
		ShipmentID:       req.Msg.GetShipmentId(),
		FinanceAccountID: req.Msg.GetFinanceAccountId(),
		ShipmentCost:     req.Msg.GetShipmentCost(),
		Items:            restockItemModels(req.Msg.GetItems()),
		// WHO RAISED IT, from the caller's identity rather than the request body — a client that could nominate its
		// own author could file somebody else's name against a delivery.
		CreatedByUserID: actorFrom(ctx),
	}

	// Subtotal, total and each line's unit price, from the lines as typed — stored with them (restockTotals).
	restockTotals(&rr)

	// The raise's note, as the timeline's first note would carry it.
	note := strings.TrimSpace(req.Msg.GetNote())

	// A STOCK TRANSACTION, though no stock moves: its report writes what the restock ORDERED onto Analytic's Restock as
	// its last statement, on its own day (the-restock-before-the-accept-prototype-is-accepted, restock_metric_fold.go).
	err = inventory_ledgers.StockTransaction(s.db.WithContext(ctx), func(tx *gorm.DB) error {
		// CreatedAt is set here rather than by GORM so the row, the trail's first row, the first note and the ordered on
		// Analytic carry one moment — the transaction's.
		raisedAt := inventory_ledgers.TxNow(tx)
		rr.CreatedAt = raisedAt

		// GORM inserts the restock and its lines in this transaction, stamping their RestockID — a restock
		// without its lines is not a restock.
		createErr := tx.Create(&rr).Error
		if createErr != nil {
			return createErr
		}

		// THE FIRST ROW OF ITS TRAIL (every-status-change-is-logged). `rr.CreatedAt` rather than a fresh time.Now():
		// the log must carry the same instant the row does, or the trail and the created-date filter disagree about
		// which second the restock was raised.
		logErr := recordRestockLog(tx, rr.ID, "", restockStatusOngoing, rr.CreatedByUserID, overrideFrom(ctx), restockLogCreated, rr.CreatedAt)
		if logErr != nil {
			return logErr
		}

		// A NOTE AT THE RAISE IS THE TIMELINE'S FIRST (a-restocks-notes-are-a-timeline-added-to-never-edited — *the raise*):
		// the selling team's, by the raiser, at the raise's instant, in this transaction — trimmed, as an added note is.
		// A raise with no note, or a blank one, adds none. The restock row keeps no note of its own (backlog #218).
		if note != "" {
			_, noteErr := addRestockNote(tx, rr.ID, inventory_service_models.RestockNoteSideSelling, note, rr.CreatedByUserID, overrideFrom(ctx), raisedAt)
			if noteErr != nil {
				return noteErr
			}
		}

		// Asking a warehouse to stock a product is what makes that product VISIBLE to it (#142). In the same
		// transaction, because a restock whose products the warehouse cannot see is one nobody there can act on. Under
		// the restock's team — its lines are that team's own products (the-warehouse-link-names-its-owner-team).
		linkErr := linkWarehouseProducts(tx, rr.WarehouseID, rr.TeamID, rr.Items)
		if linkErr != nil {
			return linkErr
		}

		// CREATED on the create day: every line's units and its share of the total, under the warehouse it goes to —
		// and its transaction, once per key (the-restock-metric-is-the-owners-fourteen-fields).
		factsErr := inventory_ledgers.NoteRestockFacts(tx, restockShareFacts(&rr, rr.Items, restockOrdered, 1)...)
		if factsErr != nil {
			return factsErr
		}

		return inventory_ledgers.NoteMetricTransactions(tx,
			restockMarks(&rr, rr.Items, inventory_ledgers.MetricTransactionSum{Created: 1})...)
	})
	if err != nil {
		// A resi or an Order ID another restock of the team holds (a-reference-in-use-stops-the-restock-form): 00048's
		// unique index refused the INSERT — named once the transaction is gone (restock_reference_in_use.go).
		if isUniqueViolation(err) {
			return nil, s.referenceRefusal(ctx, teamID, 0, rr.Receipt, rr.InvoiceRefID, err)
		}

		return nil, restockErr(err)
	}

	// AFTER the commit: the paying account hears the money left it (a-created-restock-tells-the-financial-account).
	s.publishRestockMoney(ctx, restockCreatedEvent(&rr))

	return connect.NewResponse(&inventoryv1.RestockRequestCreateResponse{
		Request: restockRequestToProto(&rr),
	}), nil
}

// productsOnce refuses a restock that lists a product twice (a-product-appears-once-per-restock). The database refuses
// it too (00024's unique index); this says so as InvalidArgument instead of an internal constraint error.
func productsOnce(items []*inventoryv1.RestockRequestItem) error {
	seen := make(map[uint64]struct{}, len(items))

	for _, item := range items {
		if _, dup := seen[item.GetProductId()]; dup {
			return errRestockProductTwice
		}

		seen[item.GetProductId()] = struct{}{}
	}

	return nil
}

// liveLineSuppliers asks supplier_service once per distinct supplier the lines name, and refuses the first that is
// not live.
func (s *Service) liveLineSuppliers(ctx context.Context, teamID uint64, items []*inventoryv1.RestockRequestItem) error {
	asked := make(map[uint64]struct{}, len(items))

	for _, item := range items {
		id := item.GetSupplierId()
		if id == 0 {
			continue
		}

		if _, done := asked[id]; done {
			continue
		}

		asked[id] = struct{}{}

		live, err := s.suppliers.SupplierIsLive(ctx, teamID, id)
		if err != nil {
			return err
		}

		if !live {
			return errRestockSupplierMissing
		}
	}

	return nil
}
