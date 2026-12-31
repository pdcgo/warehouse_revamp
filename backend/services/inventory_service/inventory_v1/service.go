// Package inventory_v1 implements inventory_service's RPCs — on-hand stock, restocks, racks, orders' takes and
// warehouse transfers.
//
// Stock lives in the decided ledgers (inventory_ledgers): every change is one inventory transaction, written through a
// mutation (inventory_mutations) into the batch ledger and the placement ledger together. Every RPC is scoped by its
// team (use_scope); product_id is an opaque product_service id.
package inventory_v1

import (
	"context"
	"errors"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
)

type Service struct {
	db *gorm.DB
	// Where the COD obligation goes when a restock is accepted (#184) — an interface this service
	// owns, so inventory never imports liability_service. See liability_poster.go.
	liability LiabilityPoster
	// Where the value of written-off stock goes when a batch is adjusted DAMAGED/LOST (#211) — an
	// interface this service owns, so inventory never imports expense_service. See expense_poster.go.
	expense ExpensePoster
	// Whether a restock's supplier and store are live, archived or missing — asked of supplier_service, which owns
	// suppliers since the-supplier-gets-its-own-service. See supplier_deps.go in the composition root.
	suppliers SupplierChecker
	// What inventory must know of a product — its owner, lock, reserve, markup, product code and name — asked of product_service. A
	// restock and a transfer carry only the team's own products, and the order take checks the rest. See product_reader.go
	// in the composition root.
	products ProductReader
	// Where an accepted restock is announced (`RestockAccepted`) — supplier_service folds it into a supplier's figures
	// (the-report-is-processed-like-settlement). Inventory does not know who listens.
	events event_source.EventSender
	// Who signs the link to a restock's label photo for its warehouse — document_service, in-process
	// (the-restocks-warehouse-opens-its-label-photo). See restock_photo_linker.go in the composition root. Nil answers
	// RestockReceiptPhoto Unimplemented.
	photos ReceiptPhotoLinker
	// Whether the account a restock names is one of the team's ACTIVE accounts, never `unknown` — asked of
	// financial_account_service in-process (a-restock-names-its-paying-account, any-active-account-pays). See paying_accounts.go here and
	// restock_accounts.go in the composition root.
	accounts PayingAccounts
	// What inventory asks selling_service about orders, in-process: which order each `return` transaction put back on the
	// shelf, so a batch a return minted reads *Retur · order #<id>* (a-returns-batch-opens-its-order); and the lost order a
	// found report names, with the note on its timeline (a-found-lost-parcel-is-a-found-stock-in). See return_orders.go
	// here and in the composition root.
	orders SellingOrders
	// Where the selling restock list's file goes, and the names its rows need — document_service for the file, the
	// supplier, team, shipment and user services for the names, AS THE CALLER
	// (the-restock-list-exports-and-filters-by-courier). See export_store.go here and restock_exports.go in the
	// composition root. Nil answers RestockRequestExport Unimplemented.
	exports ExportStore
}

// SupplierChecker answers what a restock line may name: a supplier — any selling team's
// (a-team-restocks-from-another-teams-supplier) — and its stores. teamID is the CALLER's scope for the question, not the
// supplier's team. Asked of supplier_service under the caller's token.
type SupplierChecker interface {
	// SupplierState answers whether a supplier is live, archived, or missing — deleted, or no supplier at all.
	SupplierState(ctx context.Context, teamID, supplierID uint64) (SupplierState, error)
	// Stores answers, for each store (supplier channel) id, the supplier it belongs to, whether it is live and whether it
	// is archived — deleted stores included, marked. An id that exists nowhere is absent from the map.
	Stores(ctx context.Context, teamID uint64, storeIDs []uint64) (map[uint64]SupplierStore, error)
}

// SupplierState is supplier_service's answer about one supplier a restock line names.
type SupplierState int

const (
	// SupplierMissing — deleted, or no supplier at all: refused alike, as NotFound. The zero value, so a question that was
	// never answered names nothing.
	SupplierMissing SupplierState = iota
	// SupplierLive — there, and not archived: a line may name it.
	SupplierLive
	// SupplierArchived — there, but archived (a-supplier-and-its-store-can-be-archived, *work in flight*): a line already
	// naming it goes on, a line naming it ANEW is refused. A deleted supplier is missing, archived or not.
	SupplierArchived
)

// SupplierStore is what inventory needs to know about a store a restock line names: whose it is, and whether it may be
// newly named (a-line-may-name-a-supplier-without-a-channel, a-supplier-and-its-store-can-be-archived).
type SupplierStore struct {
	SupplierID uint64
	// Live — not deleted.
	Live bool
	// Archived — the store's OWN archive flag: a line already naming it goes on, a line naming it ANEW is refused.
	Archived bool
}

// noSuppliers refuses every supplier — with nothing to ask, a restock naming one is not trusted.
type noSuppliers struct{}

func (noSuppliers) SupplierState(context.Context, uint64, uint64) (SupplierState, error) {
	return SupplierMissing, errors.New("no supplier service to ask")
}

func (noSuppliers) Stores(context.Context, uint64, []uint64) (map[uint64]SupplierStore, error) {
	return nil, errors.New("no supplier service to ask")
}

// compile-time proof Service satisfies the generated handler interfaces it serves.
var (
	_ inventoryv1connect.InventoryServiceHandler         = (*Service)(nil)
	_ inventoryv1connect.RestockRequestServiceHandler    = (*Service)(nil)
	_ inventoryv1connect.RackServiceHandler              = (*Service)(nil)
	_ inventoryv1connect.OrderTransactionServiceHandler  = (*Service)(nil)
	_ inventoryv1connect.WarehouseTransferServiceHandler = (*Service)(nil)
	_ inventoryv1connect.OpnameServiceHandler            = (*Service)(nil)
	// A found at the shelf waiting for the warehouse Owner or Admin (found_request_*.go).
	_ inventoryv1connect.FoundRequestServiceHandler = (*Service)(nil)
)

func NewService(
	db *gorm.DB,
	liability LiabilityPoster,
	expense ExpensePoster,
	suppliers SupplierChecker,
	events event_source.EventSender,
	products ProductReader,
	photos ReceiptPhotoLinker,
	accounts PayingAccounts,
	orders SellingOrders,
	exports ExportStore,
) *Service {
	// A nil poster drops COD obligations silently, which is the right default for a test receiving a
	// box and the wrong one for production — the composition root always wires the real thing, and
	// the reconciliation report (#187) is what would catch it if it ever did not.
	if liability == nil {
		liability = noLiability{}
	}

	// Likewise a nil expense poster drops the loss VALUE (not the stock movement) — fine for a test
	// that only cares about quantities, wired for real in production (#211).
	if expense == nil {
		expense = noExpense{}
	}

	// A nil supplier checker refuses every supplier rather than trusting one — a test that names no
	// supplier never asks.
	if suppliers == nil {
		suppliers = noSuppliers{}
	}

	// A nil sender would panic on the first accept. EmptySender still VALIDATES the event, so a malformed one is
	// caught with no broker in sight — the right default for a test receiving a box.
	if events == nil {
		events = event_source.EmptySender
	}

	// A nil product reader counts every product as the asking team's own — a test raising its own restock has no
	// product_service; the composition root always wires the real one.
	if products == nil {
		products = factsUnchecked{}
	}

	// A nil account seam counts every account as one of the team's active ones — a test raising its own restock has no
	// financial_account_service; the composition root always wires the real one.
	if accounts == nil {
		accounts = accountsUnchecked{}
	}

	// A nil order seam names no return's order and finds no lost order — a test reading batches has no selling_service;
	// the composition root always wires the real one.
	if orders == nil {
		orders = noSellingOrders{}
	}

	return &Service{
		accounts:  accounts,
		db:        db,
		liability: liability,
		expense:   expense,
		suppliers: suppliers,
		events:    events,
		products:  products,
		photos:    photos,

		orders:  orders,
		exports: exports,
	}
}

// actorFrom pulls the acting user's id from the request identity (0 if somehow absent — the ledger records who, but a
// missing actor must not fail a stock change).
func actorFrom(ctx context.Context) uint64 {
	identity, err := san_auth.GetIdentity(ctx)
	if err != nil {
		return 0
	}

	return identity.GetIdentityId()
}

// overrideFrom answers whether the actor is Root or the Administrator writing in a team they hold no role in
// (an-override-is-stamped-in-every-service). It travels beside actorFrom's id onto every row that records who acted:
// the ledger transaction, a restock's trail row, a transfer's trail row. A call with no person in ctx reads false.
func overrideFrom(ctx context.Context) bool {
	return san_auth.IsOverride(ctx)
}
