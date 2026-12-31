package inventory_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// AN ARCHIVED SUPPLIER OR STORE (a-supplier-and-its-store-can-be-archived, *work in flight*): a restock already naming
// it goes on — edited, signed for, accepted, cancelled; a NEW one naming it is refused, FailedPrecondition with its own
// case, and nothing is written. An edit is judged as for a deleted one: only a CHANGED supplier and a NEWLY named store —
// and a store newly named under an archived supplier is refused as the supplier's archive (*a supplier's stores*:
// archiving the supplier hides its stores with it).

const acMelatiMall uint64 = 314 // Melati's second store, live

// archivedSuppliers is supplier_service with archive flags: the live suppliers and their stores (fakeSupplierService),
// and the suppliers archived — SupplierByIds' answer for an archived one. Its maps are read at each question, so a test
// archives after a restock was raised by writing to them.
type archivedSuppliers struct {
	fakeSupplierService
	archived map[uint64]bool
}

func (f archivedSuppliers) SupplierState(ctx context.Context, teamID, supplierID uint64) (inventory_v1.SupplierState, error) {
	if f.archived[supplierID] {
		return inventory_v1.SupplierArchived, nil
	}

	return f.fakeSupplierService.SupplierState(ctx, teamID, supplierID)
}

// acWorld is Melati and Sinar live, with Melati's two stores and Sinar's one — nothing archived yet.
type acWorld struct {
	db       *gorm.DB
	svc      *inventory_v1.Service
	stores   map[uint64]inventory_v1.SupplierStore
	archived map[uint64]bool
}

func acSeed(t *testing.T) *acWorld {
	t.Helper()

	w := &acWorld{
		db: san_testdb.DB(t),
		stores: map[uint64]inventory_v1.SupplierStore{
			stMelatiShopee: {SupplierID: arrMelati, Live: true},
			acMelatiMall:   {SupplierID: arrMelati, Live: true},
			stSinarShop:    {SupplierID: arrSinar, Live: true},
		},
		archived: map[uint64]bool{},
	}

	suppliers := archivedSuppliers{
		fakeSupplierService: fakeSupplierService{
			fakeSuppliers: fakeSuppliers{arrMelati: true, arrSinar: true},
			stores:        w.stores,
		},
		archived: w.archived,
	}

	w.svc = inventory_v1.NewService(w.db, nil, nil, suppliers, nil, nil, nil, nil, nil, nil)

	return w
}

// archiveStore marks a store archived, as SupplierChannelArchive does.
func (w *acWorld) archiveStore(id uint64) {
	store := w.stores[id]
	store.Archived = true
	w.stores[id] = store
}

// restocks counts the selling team's restocks — a refused create writes none.
func (w *acWorld) restocks(t *testing.T) int64 {
	t.Helper()

	var n int64

	err := w.db.
		Table("restocks").
		Where("team_id = ?", arrSellingTeam).
		Count(&n).
		Error
	if err != nil {
		t.Fatalf("count restocks: %v", err)
	}

	return n
}

// edit is the form re-opened and saved: its one line, Kaos, at `count` units, naming `supplier` and `store`.
func (w *acWorld) edit(requestID, supplier, store uint64, count int64) error {
	_, err := w.svc.RestockRequestUpdate(ctxUser(arrBuyer), connect.NewRequest(&inventoryv1.RestockRequestUpdateRequest{
		TeamId: arrSellingTeam, RequestId: requestID, WarehouseId: arrWarehouse, FinanceAccountId: arrAccount,
		Items: []*inventoryv1.RestockRequestItem{
			{
				ProductId: 100, ProductCode: "SKU-KAOS", Name: "Kaos", Count: count, Total: float64(count) * 10000,
				SupplierId: supplier, SupplierChannelId: store,
			},
		},
	}))

	return err
}

// acLine is the restock's one line as Detail reads it back.
func acLine(t *testing.T, w *acWorld, requestID uint64) *inventoryv1.RestockRequestItem {
	t.Helper()

	items := arrDetail(t, w.svc, requestID).GetItems()
	if len(items) != 1 {
		t.Fatalf("the restock reads %d lines, want 1", len(items))
	}

	return items[0]
}

// A NEW restock naming an archived supplier is refused — alone or with one of its live stores — and nothing is written.
// Another supplier, live, still restocks.
func TestRestockRequestCreate_RefusesAnArchivedSupplier(t *testing.T) {
	w := acSeed(t)
	w.archived[arrMelati] = true

	for name, store := range map[string]uint64{"the supplier alone": 0, "the supplier with its live store": stMelatiShopee} {
		_, err := stCreate(w.svc, arrMelati, store)
		if connect.CodeOf(err) != connect.CodeFailedPrecondition {
			t.Fatalf("%s: a new restock naming an archived supplier = %v, want FailedPrecondition", name, err)
		}
		wantCase(t, err, "restock_supplier_archived")
	}

	if n := w.restocks(t); n != 0 {
		t.Fatalf("a refused create wrote %d restock(s), want none", n)
	}

	_, err := stCreate(w.svc, arrSinar, stSinarShop)
	if err != nil {
		t.Fatalf("a live supplier's restock: %v", err)
	}
}

// A NEW restock naming an archived store is refused, and nothing is written. Whose the store is is judged first — another
// supplier's archived store stays InvalidArgument, since unarchiving it would not make it this line's — and a deleted
// store is missing, archived or not. The supplier itself is not archived by its store: its line without a store passes.
func TestRestockRequestCreate_RefusesAnArchivedStore(t *testing.T) {
	w := acSeed(t)
	w.archiveStore(stMelatiShopee)

	_, err := stCreate(w.svc, arrMelati, stMelatiShopee)
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("a new restock naming an archived store = %v, want FailedPrecondition", err)
	}
	wantCase(t, err, "restock_store_archived")

	w.archiveStore(stSinarShop)

	_, err = stCreate(w.svc, arrMelati, stSinarShop)
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("another supplier's archived store = %v, want InvalidArgument", err)
	}
	wantCase(t, err, "restock_store_not_the_suppliers")

	w.stores[acMelatiMall] = inventory_v1.SupplierStore{SupplierID: arrMelati, Live: false, Archived: true}

	_, err = stCreate(w.svc, arrMelati, acMelatiMall)
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("a deleted archived store = %v, want NotFound", err)
	}
	wantCase(t, err, "store_not_found")

	if n := w.restocks(t); n != 0 {
		t.Fatalf("a refused create wrote %d restock(s), want none", n)
	}

	_, err = stCreate(w.svc, arrMelati, 0)
	if err != nil {
		t.Fatalf("the supplier of an archived store, named alone: %v", err)
	}
}

// An edit pointing a line at an archived supplier it did not have is refused, and the line keeps what it had.
func TestRestockRequestUpdate_RefusesAnArchivedSupplierNamedAnew(t *testing.T) {
	w := acSeed(t)

	raised, err := stCreate(w.svc, arrSinar, stSinarShop)
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	w.archived[arrMelati] = true

	err = w.edit(raised.GetId(), arrMelati, 0, 12)
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("re-pointing the line at an archived supplier = %v, want FailedPrecondition", err)
	}
	wantCase(t, err, "restock_supplier_archived")

	line := acLine(t, w, raised.GetId())
	if line.GetSupplierId() != arrSinar || line.GetSupplierChannelId() != stSinarShop || line.GetCount() != 10 {
		t.Fatalf("after the refused edit the line reads supplier %d store %d count %d, want Sinar, her store, 10",
			line.GetSupplierId(), line.GetSupplierChannelId(), line.GetCount())
	}
}

// An edit pointing a line at an archived store it did not have is refused.
func TestRestockRequestUpdate_RefusesAnArchivedStoreNamedAnew(t *testing.T) {
	w := acSeed(t)

	raised, err := stCreate(w.svc, arrMelati, stMelatiShopee)
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	w.archiveStore(acMelatiMall)

	err = w.edit(raised.GetId(), arrMelati, acMelatiMall, 12)
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("re-pointing the line at an archived store = %v, want FailedPrecondition", err)
	}
	wantCase(t, err, "restock_store_archived")

	if store := acLine(t, w, raised.GetId()).GetSupplierChannelId(); store != stMelatiShopee {
		t.Fatalf("after the refused edit the line names store %d, want %d", store, stMelatiShopee)
	}
}

// WORK IN FLIGHT GOES ON. A restock naming Melati and her store, both archived after it was raised, is still edited: the
// full replace re-sends the supplier and the store the form prefilled, and only the count changes.
func TestRestockRequestUpdate_KeepsAnArchivedSupplierAndStoreItAlreadyHad(t *testing.T) {
	w := acSeed(t)

	raised, err := stCreate(w.svc, arrMelati, stMelatiShopee)
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	w.archived[arrMelati] = true
	w.archiveStore(stMelatiShopee)

	err = w.edit(raised.GetId(), arrMelati, stMelatiShopee, 12)
	if err != nil {
		t.Fatalf("editing a restock whose supplier and store were archived since must still work, got %v", err)
	}

	line := acLine(t, w, raised.GetId())
	if line.GetSupplierId() != arrMelati || line.GetSupplierChannelId() != stMelatiShopee || line.GetCount() != 12 {
		t.Fatalf("after the edit the line reads supplier %d store %d count %d, want Melati, her store, 12",
			line.GetSupplierId(), line.GetSupplierChannelId(), line.GetCount())
	}
}

// ARCHIVING A SUPPLIER HIDES ITS STORES (*a supplier's stores*). The line keeps Melati — archived since, so not judged —
// but newly names her store, which is itself live: refused as the supplier's archive.
func TestRestockRequestUpdate_AStoreNewlyNamedUnderAnArchivedSupplierIsRefused(t *testing.T) {
	w := acSeed(t)

	raised, err := stCreate(w.svc, arrMelati, 0)
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	w.archived[arrMelati] = true

	err = w.edit(raised.GetId(), arrMelati, acMelatiMall, 10)
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("a live store newly named under an archived supplier = %v, want FailedPrecondition", err)
	}
	wantCase(t, err, "restock_supplier_archived")

	if store := acLine(t, w, raised.GetId()).GetSupplierChannelId(); store != 0 {
		t.Fatalf("after the refused edit the line names store %d, want none", store)
	}
}

// Nothing else asks: a restock whose supplier and store were archived after it was raised is signed for and accepted, and
// another one is cancelled.
func TestRestockRequestAccept_GoesOnAfterTheSupplierIsArchived(t *testing.T) {
	w := acSeed(t)

	raised, err := stCreate(w.svc, arrMelati, stMelatiShopee)
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	called, err := stCreate(w.svc, arrMelati, 0)
	if err != nil {
		t.Fatalf("create the one to cancel: %v", err)
	}

	w.archived[arrMelati] = true
	w.archiveStore(stMelatiShopee)

	_, err = arrSign(w.svc, arrWarehouse, raised.GetId())
	if err != nil {
		t.Fatalf("signing for a restock whose supplier was archived since: %v", err)
	}

	_, err = w.svc.RestockRequestAccept(ctxUser(arrCounter), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
		TeamId: arrWarehouse, RequestId: raised.GetId(), Lines: allArrived(t, w.db, raised),
	}))
	if err != nil {
		t.Fatalf("accepting a restock whose supplier was archived since: %v", err)
	}

	got := arrDetail(t, w.svc, raised.GetId())
	if got.GetStatus() != inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ACCEPTED {
		t.Fatalf("the restock reads %v, want accepted", got.GetStatus())
	}

	_, err = w.svc.RestockRequestCancel(ctxUser(arrBuyer), connect.NewRequest(&inventoryv1.RestockRequestCancelRequest{
		TeamId: arrSellingTeam, RequestId: called.GetId(),
	}))
	if err != nil {
		t.Fatalf("cancelling a restock whose supplier was archived since: %v", err)
	}
}
