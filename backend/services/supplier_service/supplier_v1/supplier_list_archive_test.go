package supplier_v1_test

import (
	"slices"
	"testing"

	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_service_models"
)

// SupplierList and THE ARCHIVE (a-supplier-and-its-store-can-be-archived): live by default under every scope — every
// picker, Discover and the restock popup send no status — and the archive only when asked (the Arsip Pemasok page).

var (
	scopeOwn    = supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_OWN
	scopeEvery  = supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_EVERY_TEAM
	scopeOthers = supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_OTHER_TEAMS

	statusActive   = supplierv1.SupplierStatus_SUPPLIER_STATUS_ACTIVE
	statusArchived = supplierv1.SupplierStatus_SUPPLIER_STATUS_ARCHIVED
)

// archiveWorld is two teams' suppliers, a live and an archived one each, plus a deleted archived one (never listed).
type archiveWorld struct {
	mine, mineArchived, theirs, theirsArchived supplier_service_models.Supplier
}

func archiveWorldOf(t *testing.T) (archiveWorld, func(*supplierv1.SupplierListFilter) *supplierv1.SupplierListResponse) {
	t.Helper()

	db := san_testdb.DB(t)
	svc := newService(t, db)

	w := archiveWorld{
		mine:           insertSupplier(t, db, sellingA, "Mine"),
		mineArchived:   insertSupplier(t, db, sellingA, "Mine archived"),
		theirs:         insertSupplier(t, db, sellingB, "Theirs"),
		theirsArchived: insertSupplier(t, db, sellingB, "Theirs archived"),
	}
	markArchived(t, db, &supplier_service_models.Supplier{}, w.mineArchived.ID)
	markArchived(t, db, &supplier_service_models.Supplier{}, w.theirsArchived.ID)

	gone := insertSupplier(t, db, sellingA, "Archived then deleted")
	markArchived(t, db, &supplier_service_models.Supplier{}, gone.ID)
	softDelete(t, db, &supplier_service_models.Supplier{}, gone.ID)

	return w, func(filter *supplierv1.SupplierListFilter) *supplierv1.SupplierListResponse {
		return list(t, svc, filter, supplierv1.SupplierListDataType_SUPPLIER_LIST_DATA_TYPE_SUPPLIER)
	}
}

// Every scope, no status (and ACTIVE, the same): the archived suppliers are left out — My Supplier, Discover and the
// restock popup's Other Supplier tab never offer one.
func TestSupplierList_AnArchivedSupplierIsOutOfEveryScopeByDefault(t *testing.T) {
	w, read := archiveWorldOf(t)

	for _, c := range []struct {
		name  string
		scope supplierv1.SupplierListScope
		want  []uint64
	}{
		{"own", scopeOwn, []uint64{w.mine.ID}},
		{"every team", scopeEvery, []uint64{w.theirs.ID, w.mine.ID}},
		{"other teams", scopeOthers, []uint64{w.theirs.ID}},
	} {
		for _, status := range []supplierv1.SupplierStatus{supplierv1.SupplierStatus_SUPPLIER_STATUS_UNSPECIFIED, statusActive} {
			got := read(&supplierv1.SupplierListFilter{Scope: c.scope, Status: status})
			if !slices.Equal(got.GetIds(), c.want) || got.GetPageInfo().GetTotalItems() != uint64(len(c.want)) {
				t.Errorf("%s / %s: ids %v (total %d), want %v", c.name, status, got.GetIds(), got.GetPageInfo().GetTotalItems(), c.want)
			}
		}
	}
}

// ARCHIVED lists ONLY the archived ones, under every scope — a selling team's Arsip Pemasok under OWN, the admin team's
// under EVERY_TEAM with owner_team_id as its team filter — page_info counting them, each row marked archived. A deleted
// one stays out.
func TestSupplierList_ArchivedStatusListsOnlyTheArchive(t *testing.T) {
	w, read := archiveWorldOf(t)

	for _, c := range []struct {
		name   string
		filter *supplierv1.SupplierListFilter
		want   []uint64
	}{
		{"own", &supplierv1.SupplierListFilter{Scope: scopeOwn, Status: statusArchived}, []uint64{w.mineArchived.ID}},
		{"every team", &supplierv1.SupplierListFilter{Scope: scopeEvery, Status: statusArchived}, []uint64{w.theirsArchived.ID, w.mineArchived.ID}},
		{"every team, one team", &supplierv1.SupplierListFilter{Scope: scopeEvery, Status: statusArchived, OwnerTeamId: sellingB}, []uint64{w.theirsArchived.ID}},
		{"other teams", &supplierv1.SupplierListFilter{Scope: scopeOthers, Status: statusArchived}, []uint64{w.theirsArchived.ID}},
	} {
		got := read(c.filter)
		if !slices.Equal(got.GetIds(), c.want) || got.GetPageInfo().GetTotalItems() != uint64(len(c.want)) {
			t.Errorf("%s: ids %v (total %d), want %v", c.name, got.GetIds(), got.GetPageInfo().GetTotalItems(), c.want)

			continue
		}

		for _, item := range got.GetItems() {
			for id, row := range item.GetSupplier().GetMapData() {
				if !row.GetArchived() {
					t.Errorf("%s: row %d is not marked archived", c.name, id)
				}
			}
		}
	}
}

// An archived STORE is not the supplier's live store: the search does not find the supplier by its name, the type filter
// does not keep it by its type, and the CHANNELS badges leave it out — also on an archived supplier's row of the archive,
// which still shows its live stores.
func TestSupplierList_AnArchivedStoreLeavesTheSearchTheTypeAndTheBadges(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	sup := insertSupplier(t, db, sellingA, "Sumber")
	live := insertChannel(t, db, sup.ID, "shopee", "Pasar Baru")
	shelved := insertChannel(t, db, sup.ID, "tokopedia", "Batik Kencana")
	markArchived(t, db, &supplier_service_models.SupplierChannel{}, shelved.ID)

	t.Run("q", func(t *testing.T) {
		if got := list(t, svc, &supplierv1.SupplierListFilter{Q: "pasar"}); !slices.Equal(got.GetIds(), []uint64{sup.ID}) {
			t.Fatalf("q on the live store's name: %v, want [%d]", got.GetIds(), sup.ID)
		}

		if got := list(t, svc, &supplierv1.SupplierListFilter{Q: "batik"}); len(got.GetIds()) != 0 {
			t.Fatalf("q on the ARCHIVED store's name found %v, want none", got.GetIds())
		}
	})

	t.Run("channel_type", func(t *testing.T) {
		shopee := &supplierv1.SupplierListFilter{ChannelType: marketplacev1.Marketplace_MARKETPLACE_SHOPEE}
		if got := list(t, svc, shopee); !slices.Equal(got.GetIds(), []uint64{sup.ID}) {
			t.Fatalf("the live store's type: %v, want [%d]", got.GetIds(), sup.ID)
		}

		tokopedia := &supplierv1.SupplierListFilter{ChannelType: marketplacev1.Marketplace_MARKETPLACE_TOKOPEDIA}
		if got := list(t, svc, tokopedia); len(got.GetIds()) != 0 {
			t.Fatalf("the ARCHIVED store's type kept %v, want none", got.GetIds())
		}
	})

	t.Run("channels slice", func(t *testing.T) {
		stores, listed := liveStoreIDs(t, svc, sup.ID)
		if !listed || !slices.Equal(stores, []uint64{live.ID}) {
			t.Fatalf("badges %v (listed %v), want only the live store %d", stores, listed, live.ID)
		}
	})

	t.Run("an archived supplier's row on the archive", func(t *testing.T) {
		markArchived(t, db, &supplier_service_models.Supplier{}, sup.ID)

		got := list(t, svc, &supplierv1.SupplierListFilter{Status: statusArchived},
			supplierv1.SupplierListDataType_SUPPLIER_LIST_DATA_TYPE_CHANNELS)

		var stores []uint64
		for _, item := range got.GetItems() {
			for _, c := range item.GetChannels().GetMapData()[sup.ID].GetChannels() {
				stores = append(stores, c.GetId())
			}
		}

		if !slices.Equal(got.GetIds(), []uint64{sup.ID}) || !slices.Equal(stores, []uint64{live.ID}) {
			t.Fatalf("archive ids %v badges %v, want [%d] with its live store [%d]", got.GetIds(), stores, sup.ID, live.ID)
		}
	})
}
