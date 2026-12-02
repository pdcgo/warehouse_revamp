package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	documentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1/documentv1connect"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1connect"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1/productv1connect"
	shipmentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/shipment/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/shipment/v1/shipmentv1connect"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1/supplierv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// THE ROOT TEAM'S RESTOCK FORM NEEDS NO SERVER CHANGE (backlog #199, a-root-restock-picks-the-selling-team).
//
// From the root team, Root and the System Administrator pick a selling team on `/inventories/restock/new` and the form
// sends every request with the PICKED team's id (pages/restock-form, its `teamId` prop) — the same requests the form
// sends inside that team. These tests make those calls the way the app does — a bearer token, through the REAL access
// interceptor — as Root and as the Administrator, each a member of the root team ONLY (the people, the interceptor and
// the probe are root_team_products_test.go's):
//
//   - every RPC the form and its pickers call is let in with the picked team as its scope, and marked an override there;
//   - the create itself, served by the REAL inventory service on a database, lands in the picked team, and its trail's
//     first row and its note are stamped as the override; the team's own Owner raising one stamps neither;
//   - another selling team's Owner sending the same requests is refused before any handler, and creates nothing.
//
// A refusal here would be a policy change, which is the owner's — the form sends nothing a policy has to be bent for.

const (
	rsWarehouse uint64 = 9_000_130 // the warehouse the restock goes to
	rsProduct   uint64 = 9_000_131 // the picked team's own product
	rsAccount   uint64 = 9_000_132 // the picked team's operational account
)

// rsFormRPCs is EVERY RPC the restock form calls on `/inventories/restock/new` — grepped from the page and every part it
// draws, case-insensitively — each as the form sends it, the picked team's id in its scope field.
func rsFormRPCs(base string) []rpRPC {
	team := rpMelati

	scoped := func(procedure string, call func(token string) error) rpRPC {
		return rpRPC{procedure: procedure, scoped: true, call: call}
	}
	open := func(procedure string, call func(token string) error) rpRPC {
		return rpRPC{procedure: procedure, scoped: false, call: call}
	}

	return []rpRPC{
		// Buat Restok (useSaveRestockRequest), and the resi / Order ID check over the team's restocks (useRestockRefInUse).
		scoped(inventoryv1connect.RestockRequestServiceRestockRequestCreateProcedure, func(token string) error {
			return rpCall[inventoryv1.RestockRequestCreateRequest, inventoryv1.RestockRequestCreateResponse](base, inventoryv1connect.RestockRequestServiceRestockRequestCreateProcedure, token,
				rsCreateRequest(team, "JNE-RS-PROBE"))
		}),
		scoped(inventoryv1connect.RestockRequestServiceRestockRequestListProcedure, func(token string) error {
			return rpCall[inventoryv1.RestockRequestListRequest, inventoryv1.RestockRequestListResponse](base, inventoryv1connect.RestockRequestServiceRestockRequestListProcedure, token,
				&inventoryv1.RestockRequestListRequest{TeamId: team, Filter: &inventoryv1.RestockRequestListFilter{Q: "JNE-RS-PROBE"}, Page: rpPage()})
		}),
		// The product a product page preset (usePresetProduct) and the picker's seed (productPickerSeedQuery); the
		// picker's rows (OwnProductPicker) and their Ready / Ongoing badges (catalogueBadges).
		scoped(productv1connect.ProductServiceProductByIdsProcedure, func(token string) error {
			return rpCall[productv1.ProductByIdsRequest, productv1.ProductByIdsResponse](base, productv1connect.ProductServiceProductByIdsProcedure, token,
				&productv1.ProductByIdsRequest{TeamId: team, Filter: &productv1.ProductByIdsFilter{Ids: []uint64{rsProduct}}})
		}),
		scoped(productv1connect.ProductServiceProductListProcedure, func(token string) error {
			return rpCall[productv1.ProductListRequest, productv1.ProductListResponse](base, productv1connect.ProductServiceProductListProcedure, token,
				&productv1.ProductListRequest{TeamId: team, Page: rpPage()})
		}),
		scoped(inventoryv1connect.InventoryServiceOwnerStockByIdsProcedure, func(token string) error {
			return rpCall[inventoryv1.OwnerStockByIdsRequest, inventoryv1.OwnerStockByIdsResponse](base, inventoryv1connect.InventoryServiceOwnerStockByIdsProcedure, token,
				&inventoryv1.OwnerStockByIdsRequest{TeamId: team, Filter: &inventoryv1.OwnerStockByIdsFilter{ProductIds: []uint64{rsProduct}, WarehouseId: rsWarehouse}})
		}),
		// The supplier popup's two tabs (useDiscoverSuppliers: My Supplier, Other Supplier), its seeded pick
		// (useDiscoverSupplier), a supplier's stores (useSupplierChannels), and the lines' suppliers and stores by id
		// (useLineSuppliers).
		scoped(supplierv1connect.SupplierServiceSupplierListProcedure, func(token string) error {
			return rpCall[supplierv1.SupplierListRequest, supplierv1.SupplierListResponse](base, supplierv1connect.SupplierServiceSupplierListProcedure, token,
				&supplierv1.SupplierListRequest{TeamId: team, Filter: &supplierv1.SupplierListFilter{Scope: supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_OWN}, Page: rpPage()})
		}),
		scoped(supplierv1connect.SupplierServiceSupplierListProcedure, func(token string) error {
			return rpCall[supplierv1.SupplierListRequest, supplierv1.SupplierListResponse](base, supplierv1connect.SupplierServiceSupplierListProcedure, token,
				&supplierv1.SupplierListRequest{TeamId: team, Filter: &supplierv1.SupplierListFilter{Scope: supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_OTHER_TEAMS}, Page: rpPage()})
		}),
		scoped(supplierv1connect.SupplierServiceSupplierDetailProcedure, func(token string) error {
			return rpCall[supplierv1.SupplierDetailRequest, supplierv1.SupplierDetailResponse](base, supplierv1connect.SupplierServiceSupplierDetailProcedure, token,
				&supplierv1.SupplierDetailRequest{TeamId: team, SupplierId: 7})
		}),
		scoped(supplierv1connect.SupplierServiceSupplierByIdsProcedure, func(token string) error {
			return rpCall[supplierv1.SupplierByIdsRequest, supplierv1.SupplierByIdsResponse](base, supplierv1connect.SupplierServiceSupplierByIdsProcedure, token,
				&supplierv1.SupplierByIdsRequest{TeamId: team})
		}),
		scoped(supplierv1connect.SupplierChannelServiceSupplierChannelListProcedure, func(token string) error {
			return rpCall[supplierv1.SupplierChannelListRequest, supplierv1.SupplierChannelListResponse](base, supplierv1connect.SupplierChannelServiceSupplierChannelListProcedure, token,
				&supplierv1.SupplierChannelListRequest{TeamId: team, Filter: &supplierv1.SupplierChannelListFilter{SupplierId: 7}, Page: rpPage()})
		}),
		scoped(supplierv1connect.SupplierChannelServiceSupplierChannelByIdsProcedure, func(token string) error {
			return rpCall[supplierv1.SupplierChannelByIdsRequest, supplierv1.SupplierChannelByIdsResponse](base, supplierv1connect.SupplierChannelServiceSupplierChannelByIdsProcedure, token,
				&supplierv1.SupplierChannelByIdsRequest{TeamId: team, Ids: []uint64{8}})
		}),
		// *Dibayar dari* — the operational accounts (FinancialAccountSelect), and every account when there is none to
		// pick (useAccountHelp).
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountListProcedure, func(token string) error {
			return rpCall[financial_accountv1.FinancialAccountListRequest, financial_accountv1.FinancialAccountListResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountListProcedure, token,
				&financial_accountv1.FinancialAccountListRequest{TeamId: team, Filter: &financial_accountv1.FinancialAccountListFilter{OperationalOnly: true}, Page: rpPage()})
		}),
		// The label photo (ReceiptUpload): the upload is asked for the team, then confirmed by its token.
		scoped(documentv1connect.DocumentServiceRequestUploadProcedure, func(token string) error {
			return rpCall[documentv1.RequestUploadRequest, documentv1.RequestUploadResponse](base, documentv1connect.DocumentServiceRequestUploadProcedure, token,
				&documentv1.RequestUploadRequest{TeamId: team, ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_ORDER_RECEIPT, ContentType: "image/jpeg", SizeBytes: 10, Filename: "resi.jpg"})
		}),
		open(documentv1connect.DocumentServiceConfirmUploadProcedure, func(token string) error {
			return rpCall[documentv1.ConfirmUploadRequest, documentv1.ConfirmUploadResponse](base, documentv1connect.DocumentServiceConfirmUploadProcedure, token,
				&documentv1.ConfirmUploadRequest{UploadToken: "t"})
		}),
		// The courier (ShipmentChannelSelect), the warehouses and the selling teams (TeamSelect — the form's warehouse and
		// the root team's *Tim penjual*), and the teams' names beside suppliers and picker rows (teamsByIdsQuery).
		open(shipmentv1connect.ShipmentChannelServiceShipmentChannelListProcedure, func(token string) error {
			return rpCall[shipmentv1.ShipmentChannelListRequest, shipmentv1.ShipmentChannelListResponse](base, shipmentv1connect.ShipmentChannelServiceShipmentChannelListProcedure, token,
				&shipmentv1.ShipmentChannelListRequest{Page: rpPage()})
		}),
		open(teamv1connect.TeamServiceTeamListProcedure, func(token string) error {
			return rpCall[teamv1.TeamListRequest, teamv1.TeamListResponse](base, teamv1connect.TeamServiceTeamListProcedure, token,
				&teamv1.TeamListRequest{Filter: &teamv1.TeamListFilter{TeamType: teamv1.TeamType_TEAM_TYPE_SELLING}, Page: rpPage()})
		}),
		open(teamv1connect.TeamServiceTeamByIdsProcedure, func(token string) error {
			return rpCall[teamv1.TeamByIdsRequest, teamv1.TeamByIdsResponse](base, teamv1connect.TeamServiceTeamByIdsProcedure, token,
				&teamv1.TeamByIdsRequest{Filter: &teamv1.TeamByIdsFilter{Ids: []uint64{team}}})
		}),
	}
}

// rsCreateRequest is the restock the form sends: one line of the team's own product, a warehouse, the paying account,
// a courier and a resi.
func rsCreateRequest(team uint64, resi string) *inventoryv1.RestockRequestCreateRequest {
	return &inventoryv1.RestockRequestCreateRequest{
		TeamId:           team,
		WarehouseId:      rsWarehouse,
		Items:            []*inventoryv1.RestockRequestItem{{ProductId: rsProduct, ProductCode: "RP-BERAS", Name: "Beras Pandan Wangi 5kg", Count: 3, Total: 195_000}},
		Receipt:          resi,
		ShipmentId:       1,
		FinanceAccountId: rsAccount,
		Note:             "Raised from the root team",
	}
}

// rsServeTheContract serves every service the form reaches as its generated Unimplemented handler behind the real access
// interceptor and the probe — a request the interceptor lets in reaches the handler and answers Unimplemented.
func rsServeTheContract(t *testing.T, probe *rpProbe) string {
	t.Helper()

	opts := connect.WithInterceptors(rpInterceptor(), probe.interceptor())

	mux := http.NewServeMux()
	mux.Handle(inventoryv1connect.NewRestockRequestServiceHandler(inventoryv1connect.UnimplementedRestockRequestServiceHandler{}, opts))
	mux.Handle(inventoryv1connect.NewInventoryServiceHandler(inventoryv1connect.UnimplementedInventoryServiceHandler{}, opts))
	mux.Handle(productv1connect.NewProductServiceHandler(productv1connect.UnimplementedProductServiceHandler{}, opts))
	mux.Handle(supplierv1connect.NewSupplierServiceHandler(supplierv1connect.UnimplementedSupplierServiceHandler{}, opts))
	mux.Handle(supplierv1connect.NewSupplierChannelServiceHandler(supplierv1connect.UnimplementedSupplierChannelServiceHandler{}, opts))
	mux.Handle(financial_accountv1connect.NewFinancialAccountServiceHandler(financial_accountv1connect.UnimplementedFinancialAccountServiceHandler{}, opts))
	mux.Handle(documentv1connect.NewDocumentServiceHandler(documentv1connect.UnimplementedDocumentServiceHandler{}, opts))
	mux.Handle(shipmentv1connect.NewShipmentChannelServiceHandler(shipmentv1connect.UnimplementedShipmentChannelServiceHandler{}, opts))
	mux.Handle(teamv1connect.NewTeamServiceHandler(teamv1connect.UnimplementedTeamServiceHandler{}, opts))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return server.URL
}

// Every RPC the restock form sends with the picked team's id is let in for Root and the Administrator — neither holds a
// role in that team — with that team as the request's scope, and marked an override there.
func TestRootTeamRestock_EveryFormRPCLetsRootInAsThePickedTeam(t *testing.T) {
	probe := &rpProbe{}
	base := rsServeTheContract(t, probe)

	for _, caller := range rpCallers {
		t.Run(caller.name, func(t *testing.T) {
			token := rpBearer(t, caller.user)

			for _, rpc := range rsFormRPCs(base) {
				probe.reset()

				err := rpc.call(token)
				if connect.CodeOf(err) != connect.CodeUnimplemented {
					t.Errorf("%s: refused before the handler — %v", rpc.procedure, err)

					continue
				}

				seen, reached := probe.at(rpc.procedure)
				if !reached {
					t.Errorf("%s: the handler was not reached", rpc.procedure)

					continue
				}

				if !rpc.scoped {
					continue
				}

				if seen.scope != rpMelati {
					t.Errorf("%s: scope = %d, want the picked team %d", rpc.procedure, seen.scope, rpMelati)
				}

				if !seen.override {
					t.Errorf("%s: not an override — Root holds no role in the picked team", rpc.procedure)
				}
			}
		})
	}
}

// The gate is live, not open: another selling team's Owner sending the same scoped requests is refused before any
// handler, and the picked team's own Owner is let in WITHOUT the override mark.
func TestRootTeamRestock_TheSameRequestsHoldEveryoneElseToTheirTeam(t *testing.T) {
	probe := &rpProbe{}
	base := rsServeTheContract(t, probe)

	outsider := rpBearer(t, rpOutside)
	owner := rpBearer(t, rpOwner)

	for _, rpc := range rsFormRPCs(base) {
		if !rpc.scoped {
			continue
		}

		probe.reset()

		err := rpc.call(outsider)
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Errorf("%s: another team's Owner got %v, want PermissionDenied", rpc.procedure, err)
		}

		if _, reached := probe.at(rpc.procedure); reached {
			t.Errorf("%s: another team's Owner reached the handler", rpc.procedure)
		}

		probe.reset()

		err = rpc.call(owner)
		if connect.CodeOf(err) != connect.CodeUnimplemented {
			t.Errorf("%s: the team's own Owner got %v, want the handler", rpc.procedure, err)

			continue
		}

		seen, reached := probe.at(rpc.procedure)
		if reached && seen.override {
			t.Errorf("%s: the team's own Owner was marked an override", rpc.procedure)
		}
	}
}

// ── the create, on a database ─────────────────────────────────────────────────────────────────────────────────────

func rsRestockClient(t *testing.T, db *gorm.DB) inventoryv1connect.RestockRequestServiceClient {
	t.Helper()

	// No product, account or supplier service: a nil seam counts the product as the asking team's own and the account
	// as its active operational one, and the line names no supplier — the access and the stamp are this test's question.
	restocks := inventory_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil, nil)

	mux := http.NewServeMux()
	mux.Handle(inventoryv1connect.NewRestockRequestServiceHandler(restocks, connect.WithInterceptors(rpInterceptor())))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return inventoryv1connect.NewRestockRequestServiceClient(server.Client(), server.URL)
}

// rsStamps reads who the created restock belongs to and how its create was stamped: the restock's team, its trail's
// first row's override flag and actor, and the override flag of its note — the timeline's first, `restock_notes`
// (a-restocks-notes-are-a-timeline-added-to-never-edited; the restock row keeps no note since backlog #218).
type rsStamp struct {
	TeamID           uint64
	CreatedByUserID  uint64
	NoteByIsOverride bool
	LogIsOverride    bool
	LogActorUserID   uint64
	Logs             int64
}

func rsStampsOf(t *testing.T, db *gorm.DB, restockID uint64) rsStamp {
	t.Helper()

	var stamp rsStamp

	err := db.
		Raw(`SELECT r.team_id, r.created_by_user_id,
		        COALESCE((SELECT n.is_override FROM restock_notes n WHERE n.restock_id = r.id ORDER BY n.id LIMIT 1), false)
		            AS note_by_is_override,
		        l.is_override AS log_is_override, l.actor_user_id AS log_actor_user_id,
		        (SELECT count(*) FROM restock_logs WHERE restock_id = r.id) AS logs
		     FROM restocks r
		     JOIN restock_logs l ON l.restock_id = r.id AND l.from_status = ''
		     WHERE r.id = ?`, restockID).
		Scan(&stamp).
		Error
	if err != nil {
		t.Fatalf("read restock %d: %v", restockID, err)
	}

	return stamp
}

// Root and the Administrator, holding no role in the picked selling team, raise its restock through the real inventory
// service exactly as the form does: it lands in the picked team, its creator is the caller, and the trail's first row
// and the note are stamped as their override — the *by Root team* badge reads those (an-override-is-stamped-in-every-
// service). The restock then reads back in the picked team's list, as the form's resi check reads it.
func TestRootTeamRestock_RootRaisesThePickedTeamsRestockAsAnOverride(t *testing.T) {
	db := san_testdb.DB(t)
	client := rsRestockClient(t, db)
	ctx := context.Background()

	for i, caller := range rpCallers {
		t.Run(caller.name, func(t *testing.T) {
			token := rpBearer(t, caller.user)
			resi := []string{"JNE-RS-ROOT", "JNE-RS-ADMIN"}[i]

			created, err := client.RestockRequestCreate(ctx, rpAs(token, rsCreateRequest(rpMelati, resi)))
			if err != nil {
				t.Fatalf("RestockRequestCreate: %v", err)
			}

			id := created.Msg.GetRequest().GetId()
			stamp := rsStampsOf(t, db, id)

			if stamp.TeamID != rpMelati {
				t.Errorf("restock %d raised in team %d, want the picked team %d", id, stamp.TeamID, rpMelati)
			}

			if stamp.CreatedByUserID != caller.user || stamp.LogActorUserID != caller.user {
				t.Errorf("restock %d raised by %d (trail %d), want %d", id, stamp.CreatedByUserID, stamp.LogActorUserID, caller.user)
			}

			if !stamp.LogIsOverride {
				t.Errorf("restock %d: the trail's first row is not stamped as an override", id)
			}

			if !stamp.NoteByIsOverride {
				t.Errorf("restock %d: the note is not stamped as an override", id)
			}

			if stamp.Logs != 1 {
				t.Errorf("restock %d carries %d trail rows, want the create's one", id, stamp.Logs)
			}

			listed, err := client.RestockRequestList(ctx, rpAs(token, &inventoryv1.RestockRequestListRequest{
				TeamId: rpMelati, Filter: &inventoryv1.RestockRequestListFilter{Q: resi}, Page: rpPage(),
			}))
			if err != nil {
				t.Fatalf("RestockRequestList: %v", err)
			}

			found := false
			for _, listedID := range listed.Msg.GetIds() {
				found = found || listedID == id
			}

			if !found {
				t.Errorf("RestockRequestList of the picked team does not carry restock %d", id)
			}
		})
	}
}

// The picked team's own Owner raising the same restock stamps no override — the stamp is Root's from outside, not every
// create's — and another selling team's Owner is refused, leaving no restock behind.
func TestRootTeamRestock_TheTeamsOwnRestockIsNoOverrideAndAnOutsiderRaisesNone(t *testing.T) {
	db := san_testdb.DB(t)
	client := rsRestockClient(t, db)
	ctx := context.Background()

	created, err := client.RestockRequestCreate(ctx, rpAs(rpBearer(t, rpOwner), rsCreateRequest(rpMelati, "JNE-RS-OWNER")))
	if err != nil {
		t.Fatalf("RestockRequestCreate by the team's Owner: %v", err)
	}

	stamp := rsStampsOf(t, db, created.Msg.GetRequest().GetId())
	if stamp.LogIsOverride || stamp.NoteByIsOverride {
		t.Errorf("the team's own restock stamped trail=%v note=%v, want no override", stamp.LogIsOverride, stamp.NoteByIsOverride)
	}

	_, err = client.RestockRequestCreate(ctx, rpAs(rpBearer(t, rpOutside), rsCreateRequest(rpMelati, "JNE-RS-OUTSIDER")))
	if connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Fatalf("another team's Owner raising the picked team's restock: err = %v, want PermissionDenied", err)
	}

	left := rpCount(t, db, "SELECT count(*) FROM restocks WHERE receipt = ?", "JNE-RS-OUTSIDER")
	if left != 0 {
		t.Errorf("the refused create left %d restocks behind", left)
	}
}
