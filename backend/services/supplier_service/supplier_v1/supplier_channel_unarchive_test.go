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

// *Keluarkan dari Arsip* on a store (a-supplier-and-its-store-can-be-archived).

func unarchiveChannel(t *testing.T, svc *supplier_v1.Service, team, channelID uint64) (*supplierv1.SupplierChannel, error) {
	t.Helper()

	resp, err := svc.SupplierChannelUnarchive(context.Background(), connect.NewRequest(&supplierv1.SupplierChannelUnarchiveRequest{
		TeamId: team, ChannelId: channelID,
	}))
	if err != nil {
		return nil, err
	}

	return resp.Msg.GetChannel(), nil
}

// An archived store comes back — an archived supplier's too (its Toko tab is unchanged), the supplier left archived.
func TestSupplierChannelUnarchive_BringsItBack(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	sup := insertSupplier(t, db, sellingA, "Sumber")
	store := insertChannel(t, db, sup.ID, "shopee", "Store")
	markArchived(t, db, &supplier_service_models.SupplierChannel{}, store.ID)
	markArchived(t, db, &supplier_service_models.Supplier{}, sup.ID)

	got, err := unarchiveChannel(t, svc, sellingA, store.ID)
	if err != nil {
		t.Fatalf("SupplierChannelUnarchive: %v", err)
	}

	if got.GetId() != store.ID || got.GetArchived() || got.GetDeleted() {
		t.Fatalf("answer = %+v, want Store live", got)
	}

	if loadChannel(t, db, store.ID).Archived || !loadSupplier(t, db, sup.ID).Archived {
		t.Fatal("want the store live and its supplier still archived")
	}
}

// A LIVE store was never away: NotFound. So are another team's archived store, a deleted archived store and an unknown
// id — and nothing is written.
func TestSupplierChannelUnarchive_LiveAnotherTeamsDeletedOrUnknownIsNotFound(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	mine := insertSupplier(t, db, sellingA, "Mine")
	live := insertChannel(t, db, mine.ID, "shopee", "Live")
	theirs := insertChannel(t, db, insertSupplier(t, db, sellingB, "Theirs").ID, "shopee", "Theirs")
	markArchived(t, db, &supplier_service_models.SupplierChannel{}, theirs.ID)
	gone := insertChannel(t, db, mine.ID, "shopee", "Gone")
	markArchived(t, db, &supplier_service_models.SupplierChannel{}, gone.ID)
	softDelete(t, db, &supplier_service_models.SupplierChannel{}, gone.ID)

	for name, id := range map[string]uint64{"live": live.ID, "another team's": theirs.ID, "deleted": gone.ID, "unknown": 987_654} {
		t.Run(name, func(t *testing.T) {
			_, err := unarchiveChannel(t, svc, sellingA, id)
			wantNotFound(t, err, "channel_not_found")
		})
	}

	if loadChannel(t, db, live.ID).Archived || !loadChannel(t, db, theirs.ID).Archived || !loadChannel(t, db, gone.ID).Archived {
		t.Fatal("a refused unarchive wrote a store's flag")
	}
}
