package main

import (
	"errors"
	"fmt"
	"net/http/httptest"
	"testing"
	"time"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_service_models"
)

// THE ARCHIVE THROUGH THE REAL SEAM (a-supplier-and-its-store-can-be-archived, *work in flight* — backlog #571): inventory
// wired as wire_gen.go wires it — NewInventorySupplierChecker over NewSupplierClient — asks supplier_service, served over
// HTTP behind the validator and the REAL access interceptor on restock_acceptance_test.go's world (raiSeed), under the
// selling Owner's forwarded token. The supplier and its store are archived and unarchived through the same clients, by
// the real handlers; between, a NEW restock naming them is refused with its own case, and raised once they are back.

// rasRefusal is the InventoryServiceError a refusal carries — nil when it carries none.
func rasRefusal(err error) *inventoryv1.InventoryServiceError {
	var refused *connect.Error
	if !errors.As(err, &refused) {
		return nil
	}

	for _, detail := range refused.Details() {
		value, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		if r, ok := value.(*inventoryv1.InventoryServiceError); ok {
			return r
		}
	}

	return nil
}

func TestRestockArchivedSupplierSeam_ANewRestockNamingAnArchivedSupplierOrStoreIsRefused(t *testing.T) {
	w := raiSeed(t, raiSelling1, role_basev1.Role_ROLE_SELLING_OWNER, nil)

	server := httptest.NewServer(w.mux)
	t.Cleanup(server.Close)

	// The composition root's adapter, over HTTP to supplier_service on the world's mux.
	clients := NewSupplierClient(&Config{InternalBaseURL: server.URL}, &internalHTTPClient{Client: server.Client()})
	inventory := inventory_v1.NewService(w.db, nil, nil, NewInventorySupplierChecker(clients), nil, nil, nil,
		NewRestockPayingAccounts(w.accounts), nil, nil)

	supplier := supplier_service_models.Supplier{TeamID: raiSelling1, Name: "Supplier 1"}

	err := w.db.Create(&supplier).Error
	if err != nil {
		t.Fatalf("seed Supplier 1: %v", err)
	}

	store := supplier_service_models.SupplierChannel{SupplierID: supplier.ID, ChannelType: "shopee", Name: "Toko 1"}

	err = w.db.Create(&store).Error
	if err != nil {
		t.Fatalf("seed Toko 1: %v", err)
	}

	// The selling Owner, as the access interceptor would leave the context: identity, role and the raw token the
	// supplier clients forward (san_auth.ForwardBearer).
	owner := raiPerson(raiSelling1, role_basev1.Role_ROLE_SELLING_OWNER)

	token, err := w.signer.Sign(&role_basev1.Identity{
		IdentityId:   owner,
		Username:     fmt.Sprintf("seed-%d", owner),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	ctx := san_auth.WithBearer(raiOwnerCtx(raiSelling1), token)

	raise := func(storeID uint64) error {
		_, raiseErr := inventory.RestockRequestCreate(ctx, connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
			TeamId: raiSelling1, WarehouseId: raiWarehouse1, FinanceAccountId: w.account["Account 1"],
			Items: []*inventoryv1.RestockRequestItem{{
				ProductId: raiProduct1, ProductCode: "P1", Name: "Product 1", Count: 1, Total: 10000,
				SupplierId: supplier.ID, SupplierChannelId: storeID,
			}},
		}))

		return raiseErr
	}

	refused := func(what string, err error, want func(*inventoryv1.InventoryServiceError) bool) {
		t.Helper()

		if connect.CodeOf(err) != connect.CodeFailedPrecondition {
			t.Fatalf("%s: %v, want FailedPrecondition", what, err)
		}

		if !want(rasRefusal(err)) {
			t.Fatalf("%s: the refusal carries %v, want its own case", what, rasRefusal(err))
		}
	}

	err = raise(store.ID)
	if err != nil {
		t.Fatalf("a live supplier and store through the seam: %v", err)
	}

	// THE SUPPLIER archived — *Arsipkan* — by the real handler: a new restock naming it is refused.
	_, err = clients.Suppliers.SupplierArchive(ctx, connect.NewRequest(&supplierv1.SupplierArchiveRequest{
		TeamId: raiSelling1, SupplierId: supplier.ID,
	}))
	if err != nil {
		t.Fatalf("SupplierArchive: %v", err)
	}

	err = raise(0)
	refused("a new restock naming the archived supplier", err, func(r *inventoryv1.InventoryServiceError) bool {
		return r.GetRestockSupplierArchived() != nil
	})

	_, err = clients.Suppliers.SupplierUnarchive(ctx, connect.NewRequest(&supplierv1.SupplierUnarchiveRequest{
		TeamId: raiSelling1, SupplierId: supplier.ID,
	}))
	if err != nil {
		t.Fatalf("SupplierUnarchive: %v", err)
	}

	err = raise(0)
	if err != nil {
		t.Fatalf("the same restock once the supplier is unarchived: %v", err)
	}

	// THE STORE archived: a new restock naming it is refused; the supplier alone still passes.
	_, err = clients.Channels.SupplierChannelArchive(ctx, connect.NewRequest(&supplierv1.SupplierChannelArchiveRequest{
		TeamId: raiSelling1, ChannelId: store.ID,
	}))
	if err != nil {
		t.Fatalf("SupplierChannelArchive: %v", err)
	}

	err = raise(store.ID)
	refused("a new restock naming the archived store", err, func(r *inventoryv1.InventoryServiceError) bool {
		return r.GetRestockStoreArchived() != nil
	})

	_, err = clients.Channels.SupplierChannelUnarchive(ctx, connect.NewRequest(&supplierv1.SupplierChannelUnarchiveRequest{
		TeamId: raiSelling1, ChannelId: store.ID,
	}))
	if err != nil {
		t.Fatalf("SupplierChannelUnarchive: %v", err)
	}

	err = raise(store.ID)
	if err != nil {
		t.Fatalf("the same restock once the store is unarchived: %v", err)
	}

	var raised int64

	err = w.db.
		Table("restocks").
		Where("team_id = ?", raiSelling1).
		Count(&raised).
		Error
	if err != nil {
		t.Fatalf("count restocks: %v", err)
	}

	if raised != 3 {
		t.Fatalf("%d restocks raised, want 3 — the refused ones wrote nothing", raised)
	}
}
