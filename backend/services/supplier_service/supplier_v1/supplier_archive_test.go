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

// *Arsipkan* on a supplier (a-supplier-and-its-store-can-be-archived).

func archiveSupplier(t *testing.T, svc *supplier_v1.Service, team, supplierID uint64) (*supplierv1.Supplier, error) {
	t.Helper()

	resp, err := svc.SupplierArchive(context.Background(), connect.NewRequest(&supplierv1.SupplierArchiveRequest{
		TeamId: team, SupplierId: supplierID,
	}))
	if err != nil {
		return nil, err
	}

	return resp.Msg.GetSupplier(), nil
}

// wantNotFound fails unless err is the typed NotFound of `refusal` (supplier_not_found / channel_not_found).
func wantNotFound(t *testing.T, err error, refusal string) {
	t.Helper()

	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("answered %v, want NotFound", err)
	}

	wantRefusal(t, err, refusal)
}

// A live supplier of the team is archived — the row and the answer say so — and NO store row moves: its live store
// stays live, its archived one stays archived (each store keeps its own flag).
func TestSupplierArchive_ArchivesTheSupplierAndNoStore(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	sup := insertSupplier(t, db, sellingA, "Sumber")
	live := insertChannel(t, db, sup.ID, "shopee", "Live")
	shelved := insertChannel(t, db, sup.ID, "tokopedia", "Shelved")
	markArchived(t, db, &supplier_service_models.SupplierChannel{}, shelved.ID)

	got, err := archiveSupplier(t, svc, sellingA, sup.ID)
	if err != nil {
		t.Fatalf("SupplierArchive: %v", err)
	}

	if got.GetId() != sup.ID || got.GetName() != "Sumber" || !got.GetArchived() || got.GetDeleted() {
		t.Fatalf("answer = %+v, want Sumber, archived, not deleted", got)
	}

	row := loadSupplier(t, db, sup.ID)
	if !row.Archived || row.DeletedAt != nil {
		t.Fatalf("row archived=%v deleted_at=%v, want archived and live", row.Archived, row.DeletedAt)
	}

	if loadChannel(t, db, live.ID).Archived || !loadChannel(t, db, shelved.ID).Archived {
		t.Fatal("archiving the supplier moved a store's own flag")
	}
}

// One already archived answers as archived again — a second click cannot fail.
func TestSupplierArchive_AgainIsStillArchived(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	sup := insertSupplier(t, db, sellingA, "Sumber")
	markArchived(t, db, &supplier_service_models.Supplier{}, sup.ID)

	got, err := archiveSupplier(t, svc, sellingA, sup.ID)
	if err != nil {
		t.Fatalf("SupplierArchive of an archived supplier: %v", err)
	}

	if !got.GetArchived() || !loadSupplier(t, db, sup.ID).Archived {
		t.Fatal("an archived supplier archived again must stay archived")
	}
}

// Another team's, a deleted and an unknown supplier are the typed NotFound, and nothing is written.
func TestSupplierArchive_AnotherTeamsDeletedOrUnknownIsNotFound(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	theirs := insertSupplier(t, db, sellingB, "Theirs")
	gone := insertSupplier(t, db, sellingA, "Gone")
	softDelete(t, db, &supplier_service_models.Supplier{}, gone.ID)

	for name, id := range map[string]uint64{"another team's": theirs.ID, "deleted": gone.ID, "unknown": 987_654} {
		t.Run(name, func(t *testing.T) {
			_, err := archiveSupplier(t, svc, sellingA, id)
			wantNotFound(t, err, "supplier_not_found")
		})
	}

	if loadSupplier(t, db, theirs.ID).Archived || loadSupplier(t, db, gone.ID).Archived {
		t.Fatal("a refused archive wrote the flag")
	}
}
