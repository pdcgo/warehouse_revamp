package supplier_v1_test

import (
	"context"
	"slices"
	"testing"

	"connectrpc.com/connect"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_service_models"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
)

// *Keluarkan dari Arsip* on a supplier (a-supplier-and-its-store-can-be-archived).

func unarchiveSupplier(t *testing.T, svc *supplier_v1.Service, team, supplierID uint64) (*supplierv1.Supplier, error) {
	t.Helper()

	resp, err := svc.SupplierUnarchive(context.Background(), connect.NewRequest(&supplierv1.SupplierUnarchiveRequest{
		TeamId: team, SupplierId: supplierID,
	}))
	if err != nil {
		return nil, err
	}

	return resp.Msg.GetSupplier(), nil
}

// liveStoreIDs is a supplier's stores as SupplierList's CHANNELS slice serves them (My Supplier's badges), and whether
// the supplier is on the live list at all.
func liveStoreIDs(t *testing.T, svc *supplier_v1.Service, supplierID uint64) ([]uint64, bool) {
	t.Helper()

	got := list(t, svc, nil,
		supplierv1.SupplierListDataType_SUPPLIER_LIST_DATA_TYPE_SUPPLIER,
		supplierv1.SupplierListDataType_SUPPLIER_LIST_DATA_TYPE_CHANNELS,
	)

	if !slices.Contains(got.GetIds(), supplierID) {
		return nil, false
	}

	var ids []uint64

	for _, item := range got.GetItems() {
		for _, c := range item.GetChannels().GetMapData()[supplierID].GetChannels() {
			ids = append(ids, c.GetId())
		}
	}

	return ids, true
}

// An archived supplier comes back — the row and the answer say so.
func TestSupplierUnarchive_BringsItBack(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	sup := insertSupplier(t, db, sellingA, "Sumber")
	markArchived(t, db, &supplier_service_models.Supplier{}, sup.ID)

	got, err := unarchiveSupplier(t, svc, sellingA, sup.ID)
	if err != nil {
		t.Fatalf("SupplierUnarchive: %v", err)
	}

	if got.GetId() != sup.ID || got.GetArchived() || got.GetDeleted() {
		t.Fatalf("answer = %+v, want Sumber live", got)
	}

	if loadSupplier(t, db, sup.ID).Archived {
		t.Fatal("the row is still archived")
	}
}

// Archive a supplier with one live and one archived store, then unarchive it: EXACTLY the store that was live is live
// again — the archived store stays in the archive, because no store row moved either way.
func TestSupplierUnarchive_BringsBackExactlyTheStoresThatWereLive(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	sup := insertSupplier(t, db, sellingA, "Sumber")
	live := insertChannel(t, db, sup.ID, "shopee", "Live")
	shelved := insertChannel(t, db, sup.ID, "tokopedia", "Shelved")
	markArchived(t, db, &supplier_service_models.SupplierChannel{}, shelved.ID)

	_, err := archiveSupplier(t, svc, sellingA, sup.ID)
	if err != nil {
		t.Fatalf("SupplierArchive: %v", err)
	}

	_, listed := liveStoreIDs(t, svc, sup.ID)
	if listed {
		t.Fatal("an archived supplier is still on My Supplier's live list")
	}

	_, err = unarchiveSupplier(t, svc, sellingA, sup.ID)
	if err != nil {
		t.Fatalf("SupplierUnarchive: %v", err)
	}

	stores, listed := liveStoreIDs(t, svc, sup.ID)
	if !listed || !slices.Equal(stores, []uint64{live.ID}) {
		t.Fatalf("after unarchive: listed=%v stores=%v, want listed with exactly [%d]", listed, stores, live.ID)
	}

	if !loadChannel(t, db, shelved.ID).Archived {
		t.Fatal("unarchiving the supplier unarchived its archived store")
	}
}

// A LIVE supplier was never away: NotFound, as ProductUnarchive. So are another team's archived one, a deleted archived
// one and an unknown id — and nothing is written.
func TestSupplierUnarchive_LiveAnotherTeamsDeletedOrUnknownIsNotFound(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	live := insertSupplier(t, db, sellingA, "Live")
	theirs := insertSupplier(t, db, sellingB, "Theirs")
	markArchived(t, db, &supplier_service_models.Supplier{}, theirs.ID)
	gone := insertSupplier(t, db, sellingA, "Gone")
	markArchived(t, db, &supplier_service_models.Supplier{}, gone.ID)
	softDelete(t, db, &supplier_service_models.Supplier{}, gone.ID)

	for name, id := range map[string]uint64{"live": live.ID, "another team's": theirs.ID, "deleted": gone.ID, "unknown": 987_654} {
		t.Run(name, func(t *testing.T) {
			_, err := unarchiveSupplier(t, svc, sellingA, id)
			wantNotFound(t, err, "supplier_not_found")
		})
	}

	if loadSupplier(t, db, live.ID).Archived || !loadSupplier(t, db, theirs.ID).Archived || !loadSupplier(t, db, gone.ID).Archived {
		t.Fatal("a refused unarchive wrote the flag")
	}
}
