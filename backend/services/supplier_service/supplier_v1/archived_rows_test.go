package supplier_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_service_models"
)

// UNCHANGED ON PURPOSE (a-supplier-and-its-store-can-be-archived): an archived supplier's page, its by-ids reads and
// every write it already had work on it as on a live one — only the live lists and the pickers leave it out. Delete stays
// soft and works on an archived one (the decision's *delete* row); its Toko tab is unchanged (its stores listed and
// written).

// The supplier's page opens from the archive: SupplierDetail reads an archived supplier — another team's too — marked.
func TestArchivedSupplier_TheDetailReadsIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	sup := insertSupplier(t, db, sellingB, "Archived")
	markArchived(t, db, &supplier_service_models.Supplier{}, sup.ID)

	resp, err := svc.SupplierDetail(context.Background(), connect.NewRequest(&supplierv1.SupplierDetailRequest{
		TeamId: sellingA, SupplierId: sup.ID,
	}))
	if err != nil {
		t.Fatalf("SupplierDetail of an archived supplier: %v", err)
	}

	if got := resp.Msg.GetSupplier(); got.GetId() != sup.ID || !got.GetArchived() || got.GetDeleted() {
		t.Fatalf("detail = %+v, want the supplier marked archived", got)
	}
}

// A past restock keeps its supplier and its store: SupplierByIds and SupplierChannelByIds return archived rows, marked.
func TestArchivedSupplier_ByIdsMarkIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	sup := insertSupplier(t, db, sellingB, "Archived")
	store := insertChannel(t, db, sup.ID, "shopee", "Shelved")
	markArchived(t, db, &supplier_service_models.Supplier{}, sup.ID)
	markArchived(t, db, &supplier_service_models.SupplierChannel{}, store.ID)

	byIDs, err := svc.SupplierByIds(context.Background(), connect.NewRequest(&supplierv1.SupplierByIdsRequest{
		TeamId: sellingA, Filter: &supplierv1.SupplierByIdsFilter{Ids: []uint64{sup.ID}},
	}))
	if err != nil {
		t.Fatalf("SupplierByIds: %v", err)
	}

	var row *supplierv1.Supplier
	for _, item := range byIDs.Msg.GetItems()[sup.ID].GetItems() {
		if got := item.GetSupplier().GetMapData()[sup.ID]; got != nil {
			row = got
		}
	}

	if row == nil || !row.GetArchived() {
		t.Fatalf("SupplierByIds = %+v, want the supplier marked archived", row)
	}

	stores, err := svc.SupplierChannelByIds(context.Background(), connect.NewRequest(&supplierv1.SupplierChannelByIdsRequest{
		TeamId: sellingA, Ids: []uint64{store.ID},
	}))
	if err != nil {
		t.Fatalf("SupplierChannelByIds: %v", err)
	}

	if got := stores.Msg.GetChannels()[store.ID]; got == nil || !got.GetArchived() {
		t.Fatalf("SupplierChannelByIds = %+v, want the store marked archived", got)
	}
}

// SupplierUpdate edits an archived supplier — it stays archived — and SupplierDelete deletes one, softly.
func TestArchivedSupplier_UpdateAndDeleteWork(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	ctx := context.Background()

	sup := insertSupplier(t, db, sellingA, "Archived")
	markArchived(t, db, &supplier_service_models.Supplier{}, sup.ID)

	name := "Renamed"

	updated, err := svc.SupplierUpdate(ctx, connect.NewRequest(&supplierv1.SupplierUpdateRequest{
		TeamId: sellingA, SupplierId: sup.ID, Name: &name,
	}))
	if err != nil {
		t.Fatalf("SupplierUpdate of an archived supplier: %v", err)
	}

	if got := updated.Msg.GetSupplier(); got.GetName() != name || !got.GetArchived() {
		t.Fatalf("update answered %+v, want renamed and still archived", got)
	}

	_, err = svc.SupplierDelete(ctx, connect.NewRequest(&supplierv1.SupplierDeleteRequest{TeamId: sellingA, SupplierId: sup.ID}))
	if err != nil {
		t.Fatalf("SupplierDelete of an archived supplier: %v", err)
	}

	row := loadSupplier(t, db, sup.ID)
	if row.DeletedAt == nil || !row.Archived || row.Name != name {
		t.Fatalf("after delete: deleted_at=%v archived=%v name=%q, want a soft-deleted archived row", row.DeletedAt, row.Archived, row.Name)
	}
}

// The Toko tab's writes on an archived supplier and on an archived store: a store is created on an archived supplier,
// an archived store is edited (it stays archived) and deleted softly, a live store of an archived supplier is edited.
func TestArchivedSupplier_StoreWritesWork(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	ctx := context.Background()

	sup := insertSupplier(t, db, sellingA, "Archived")
	live := insertChannel(t, db, sup.ID, "shopee", "Live")
	shelved := insertChannel(t, db, sup.ID, "tokopedia", "Shelved")
	markArchived(t, db, &supplier_service_models.Supplier{}, sup.ID)
	markArchived(t, db, &supplier_service_models.SupplierChannel{}, shelved.ID)

	created, err := svc.SupplierChannelCreate(ctx, connect.NewRequest(&supplierv1.SupplierChannelCreateRequest{
		TeamId: sellingA, SupplierId: sup.ID, ChannelType: marketplacev1.Marketplace_MARKETPLACE_TIKTOK, Name: "New",
	}))
	if err != nil {
		t.Fatalf("SupplierChannelCreate on an archived supplier: %v", err)
	}

	if created.Msg.GetChannel().GetArchived() {
		t.Fatal("a new store of an archived supplier must be created live — its own flag")
	}

	name := "Edited"

	for _, id := range []uint64{live.ID, shelved.ID} {
		_, err = svc.SupplierChannelUpdate(ctx, connect.NewRequest(&supplierv1.SupplierChannelUpdateRequest{
			TeamId: sellingA, ChannelId: id, Name: &name,
		}))
		if err != nil {
			t.Fatalf("SupplierChannelUpdate of store %d: %v", id, err)
		}
	}

	if got := loadChannel(t, db, shelved.ID); got.Name != name || !got.Archived {
		t.Fatalf("archived store after edit: name=%q archived=%v, want edited and still archived", got.Name, got.Archived)
	}

	_, err = svc.SupplierChannelDelete(ctx, connect.NewRequest(&supplierv1.SupplierChannelDeleteRequest{
		TeamId: sellingA, ChannelId: shelved.ID,
	}))
	if err != nil {
		t.Fatalf("SupplierChannelDelete of an archived store: %v", err)
	}

	if got := loadChannel(t, db, shelved.ID); got.DeletedAt == nil || !got.Archived {
		t.Fatalf("archived store after delete: deleted_at=%v archived=%v, want soft-deleted", got.DeletedAt, got.Archived)
	}

	if loadChannel(t, db, live.ID).Name != name {
		t.Fatal("the archived supplier's live store was not edited")
	}
}
