package supplier_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_service_models"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
)

// *Arsipkan* on a store (a-supplier-and-its-store-can-be-archived).

func archiveChannel(t *testing.T, svc *supplier_v1.Service, team, channelID uint64) (*supplierv1.SupplierChannel, error) {
	t.Helper()

	resp, err := svc.SupplierChannelArchive(context.Background(), connect.NewRequest(&supplierv1.SupplierChannelArchiveRequest{
		TeamId: team, ChannelId: channelID,
	}))
	if err != nil {
		return nil, err
	}

	return resp.Msg.GetChannel(), nil
}

// A live store of the team's supplier is archived — the row and the answer say so — and only the store's own flag
// moves: its supplier stays live, its sibling store stays live.
func TestSupplierChannelArchive_ArchivesOnlyTheStore(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	sup := insertSupplier(t, db, sellingA, "Sumber")
	store := insertChannel(t, db, sup.ID, "shopee", "Store")
	sibling := insertChannel(t, db, sup.ID, "tokopedia", "Sibling")

	got, err := archiveChannel(t, svc, sellingA, store.ID)
	if err != nil {
		t.Fatalf("SupplierChannelArchive: %v", err)
	}

	if got.GetId() != store.ID || got.GetName() != "Store" || !got.GetArchived() || got.GetDeleted() {
		t.Fatalf("answer = %+v, want Store archived", got)
	}

	if !loadChannel(t, db, store.ID).Archived {
		t.Fatal("the store's row is not archived")
	}

	if loadSupplier(t, db, sup.ID).Archived || loadChannel(t, db, sibling.ID).Archived {
		t.Fatal("archiving a store moved its supplier's or a sibling's flag")
	}
}

// The supplier MAY be archived — its Toko tab is unchanged, its stores still archived and brought back. One already
// archived answers as archived again.
func TestSupplierChannelArchive_AnArchivedSuppliersStoreAndAgain(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	sup := insertSupplier(t, db, sellingA, "Sumber")
	store := insertChannel(t, db, sup.ID, "shopee", "Store")
	markArchived(t, db, &supplier_service_models.Supplier{}, sup.ID)

	for _, round := range []string{"first", "again"} {
		got, err := archiveChannel(t, svc, sellingA, store.ID)
		if err != nil {
			t.Fatalf("%s archive of an archived supplier's store: %v", round, err)
		}

		if !got.GetArchived() {
			t.Fatalf("%s archive answered a live store", round)
		}
	}

	if !loadChannel(t, db, store.ID).Archived || !loadSupplier(t, db, sup.ID).Archived {
		t.Fatal("want the store archived and its supplier still archived")
	}
}

// Another team's store, a deleted store, a store of a deleted supplier and an unknown id are the typed NotFound, and
// nothing is written.
func TestSupplierChannelArchive_AnotherTeamsDeletedOrUnknownIsNotFound(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	theirs := insertChannel(t, db, insertSupplier(t, db, sellingB, "Theirs").ID, "shopee", "Theirs")
	mine := insertSupplier(t, db, sellingA, "Mine")
	gone := insertChannel(t, db, mine.ID, "shopee", "Gone")
	softDelete(t, db, &supplier_service_models.SupplierChannel{}, gone.ID)
	orphanSupplier := insertSupplier(t, db, sellingA, "Deleted supplier")
	orphan := insertChannel(t, db, orphanSupplier.ID, "shopee", "Orphan")
	softDelete(t, db, &supplier_service_models.Supplier{}, orphanSupplier.ID)

	for name, id := range map[string]uint64{
		"another team's":     theirs.ID,
		"deleted store":      gone.ID,
		"deleted supplier's": orphan.ID,
		"unknown":            987_654,
	} {
		t.Run(name, func(t *testing.T) {
			_, err := archiveChannel(t, svc, sellingA, id)
			wantNotFound(t, err, "channel_not_found")
		})
	}

	for _, id := range []uint64{theirs.ID, gone.ID, orphan.ID} {
		if loadChannel(t, db, id).Archived {
			t.Fatalf("a refused archive wrote store %d's flag", id)
		}
	}
}
