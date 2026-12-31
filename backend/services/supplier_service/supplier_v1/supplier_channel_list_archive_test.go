package supplier_v1_test

import (
	"slices"
	"testing"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_service_models"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
)

// SupplierChannelList and THE ARCHIVE (a-supplier-and-its-store-can-be-archived): the Toko tab's live list by default —
// every store picker sends no status — and the fold *Toko pemasok di arsip (n)* when asked, n = page_info's total.

var (
	storeActive   = supplierv1.SupplierChannelStatus_SUPPLIER_CHANNEL_STATUS_ACTIVE
	storeArchived = supplierv1.SupplierChannelStatus_SUPPLIER_CHANNEL_STATUS_ARCHIVED
)

// channelPage is one page of SupplierChannelList, failing the test on an error.
func channelPage(t *testing.T, svc *supplier_v1.Service, filter *supplierv1.SupplierChannelListFilter) *supplierv1.SupplierChannelListResponse {
	t.Helper()

	resp, err := channelList(t, svc, filter)
	if err != nil {
		t.Fatalf("SupplierChannelList: %v", err)
	}

	return resp
}

// Another team's supplier with two live stores, an archived one and a deleted archived one: the live list (no status,
// or ACTIVE) holds the two live stores; ARCHIVED holds only the archived one, counted, its row marked.
func TestSupplierChannelList_AnArchivedStoreIsOutByDefaultAndInTheFold(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	sup := insertSupplier(t, db, sellingB, "Theirs")
	first := insertChannel(t, db, sup.ID, "shopee", "First")
	second := insertChannel(t, db, sup.ID, "tokopedia", "Second")
	shelved := insertChannel(t, db, sup.ID, "tiktok", "Shelved")
	markArchived(t, db, &supplier_service_models.SupplierChannel{}, shelved.ID)
	gone := insertChannel(t, db, sup.ID, "lazada", "Gone")
	markArchived(t, db, &supplier_service_models.SupplierChannel{}, gone.ID)
	softDelete(t, db, &supplier_service_models.SupplierChannel{}, gone.ID)

	for _, status := range []supplierv1.SupplierChannelStatus{supplierv1.SupplierChannelStatus_SUPPLIER_CHANNEL_STATUS_UNSPECIFIED, storeActive} {
		resp := channelPage(t, svc, &supplierv1.SupplierChannelListFilter{SupplierId: sup.ID, Status: status})
		ids, total := resp.GetIds(), resp.GetPageInfo().GetTotalItems()
		if !slices.Equal(ids, []uint64{second.ID, first.ID}) || total != 2 {
			t.Fatalf("%s: ids %v (total %d), want the two live stores [%d %d]", status, ids, total, second.ID, first.ID)
		}
	}

	resp := channelPage(t, svc, &supplierv1.SupplierChannelListFilter{SupplierId: sup.ID, Status: storeArchived})
	ids, total := resp.GetIds(), resp.GetPageInfo().GetTotalItems()

	if !slices.Equal(ids, []uint64{shelved.ID}) || total != 1 {
		t.Fatalf("the fold: ids %v (total %d), want [%d] counted once", ids, total, shelved.ID)
	}

	for _, item := range resp.GetItems() {
		if row := item.GetSupplierChannel().GetMapData()[shelved.ID]; row != nil && !row.GetArchived() {
			t.Fatal("the fold's store is not marked archived")
		}
	}
}

// An ARCHIVED supplier's Toko tab is unchanged: its live stores still list, its archived ones still fold.
func TestSupplierChannelList_AnArchivedSuppliersTokoTabStillReads(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	sup := insertSupplier(t, db, sellingA, "Archived")
	live := insertChannel(t, db, sup.ID, "shopee", "Live")
	shelved := insertChannel(t, db, sup.ID, "tokopedia", "Shelved")
	markArchived(t, db, &supplier_service_models.SupplierChannel{}, shelved.ID)
	markArchived(t, db, &supplier_service_models.Supplier{}, sup.ID)

	ids := channelPage(t, svc, &supplierv1.SupplierChannelListFilter{SupplierId: sup.ID}).GetIds()
	if !slices.Equal(ids, []uint64{live.ID}) {
		t.Fatalf("an archived supplier's live stores = %v, want [%d]", ids, live.ID)
	}

	ids = channelPage(t, svc, &supplierv1.SupplierChannelListFilter{SupplierId: sup.ID, Status: storeArchived}).GetIds()
	if !slices.Equal(ids, []uint64{shelved.ID}) {
		t.Fatalf("an archived supplier's fold = %v, want [%d]", ids, shelved.ID)
	}
}

// SupplierChannelExport shares the list's set, so the fold's file holds the archived stores and the tab's file the live.
func TestSupplierChannelExport_TheFileFollowsTheArchive(t *testing.T) {
	db := san_testdb.DB(t)
	store := &fakeExports{}
	svc := exportService(db, &fakeGoods{}, store)

	sup := insertSupplier(t, db, sellingA, "Sumber")
	insertChannel(t, db, sup.ID, "shopee", "Live")
	shelved := insertChannel(t, db, sup.ID, "tokopedia", "Shelved")
	markArchived(t, db, &supplier_service_models.SupplierChannel{}, shelved.ID)

	for status, want := range map[supplierv1.SupplierChannelStatus][]string{
		supplierv1.SupplierChannelStatus_SUPPLIER_CHANNEL_STATUS_UNSPECIFIED: {"Live"},
		storeArchived: {"Shelved"},
	} {
		filter := &supplierv1.SupplierChannelListFilter{SupplierId: sup.ID, Status: status}

		file, err := runChannelExport(t, svc, store, &supplierv1.SupplierChannelExportRequest{TeamId: sellingA, Filter: filter})
		if err != nil {
			t.Fatalf("%s export: %v", status, err)
		}

		got := file.column(t, "Toko", "Toko pemasok")
		if !slices.Equal(got, want) || !slices.Equal(got, listedStores(t, svc, filter)) {
			t.Fatalf("%s: the file holds %v, want %v — the list's own rows", status, got, want)
		}
	}
}
