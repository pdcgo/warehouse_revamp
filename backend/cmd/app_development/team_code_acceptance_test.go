package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1/productv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_service "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	product_service "github.com/pdcgo/warehouse_revamp/backend/services/product_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	selling_service "github.com/pdcgo/warehouse_revamp/backend/services/selling_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	team_service "github.com/pdcgo/warehouse_revamp/backend/services/team_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE TEAM CODE'S `unittest` AND `integration` ACCEPTANCE GIVENS — docs/acceptances/teams/team_code.md, one test per id
// (TestTeamCodeAcceptance_<id>_…), one subtest per role the given names.
//
// They live here, beside the team code edit's other cross-service tests (product_code_recomposer_test.go,
// product_reprint_test.go), because this composition root is the one place team_service's TeamCodeUpdate reaches
// product_service (productCodeRecomposer) and inventory reaches the catalogue (NewInventoryProductReader) — the
// `integration` thens ARE that hop (a-team-code-change-recomposes-its-product-codes, products-have-their-own-tag-list).
//
// Every WHEN — and the code change the given makes — is called as the app serves it: team_service's, product_service's,
// inventory's and selling's registers behind the validator and the REAL access interceptor, on one server, the services
// wired as wire_gen.go wires them for these RPCs; each caller's role resolved in their own team (Root's System
// Administrator in the root team only). So a role's run proves the request_policy lets it in as well as the answer.

// THE SEED (the file's ## seed): Selling 1 (owner, admin, CS; Shop 1) owns Product 1 and Product 2, Selling 2 owns
// Product 3; Warehouse 1 (owner, admin, staff; Rack 1, Rack 2) holds their stock, Warehouse 2 (owner, admin, staff) is
// the other warehouse. Team codes ABC → XYZ are the case's, suffixed so no other test's rows ever collide with them.
const (
	tcaSelling1   uint64 = 9_196_201
	tcaSelling2   uint64 = 9_196_202
	tcaWarehouse1 uint64 = 9_196_203
	tcaWarehouse2 uint64 = 9_196_204

	tcaRootAdmin     uint64 = 9_196_213 // root:administrator — the System Administrator, in the root team only
	tcaSelling2Owner uint64 = 9_196_250 // a member of another team, reading Discover Product

	tcaOld = "ABC196" // "team code ABC"
	tcaNew = "XYZ196" // "changed to XYZ"
)

var (
	tcaSellingRoles   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN}
	tcaWarehouseRoles = []role_basev1.Role{
		role_basev1.Role_ROLE_WAREHOUSE_OWNER,
		role_basev1.Role_ROLE_WAREHOUSE_ADMIN,
		role_basev1.Role_ROLE_WAREHOUSE_STAFF,
	}
)

// tcaSellingPerson is the seed person holding a selling role in Selling 1 — one per role.
func tcaSellingPerson(role role_basev1.Role) uint64 {
	return 9_196_220 + uint64(role)
}

// tcaWarehousePerson is the seed person holding a warehouse role in Warehouse 1 or Warehouse 2 — one per role a warehouse.
func tcaWarehousePerson(warehouse uint64, role role_basev1.Role) uint64 {
	if warehouse == tcaWarehouse2 {
		return 9_196_280 + uint64(role)
	}

	return 9_196_260 + uint64(role)
}

// tcaSeedRoles is the access interceptor's role lookup over the seed: each person holds their one role in their own
// team; the System Administrator holds theirs in the root team alone.
type tcaSeedRoles struct{}

func (tcaSeedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{}

	if user == tcaRootAdmin {
		access.RootRole = role_basev1.Role_ROLE_ADMINISTRATOR
		if team == san_auth.RootTeamID {
			access.Role = role_basev1.Role_ROLE_ADMINISTRATOR
		}
	}

	if user == tcaSelling2Owner && team == tcaSelling2 {
		access.Role = role_basev1.Role_ROLE_SELLING_OWNER
	}

	for _, role := range []role_basev1.Role{
		role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS,
	} {
		if tcaSellingPerson(role) == user && team == tcaSelling1 {
			access.Role = role
		}
	}

	for _, role := range tcaWarehouseRoles {
		for _, warehouse := range []uint64{tcaWarehouse1, tcaWarehouse2} {
			if tcaWarehousePerson(warehouse, role) == user && team == warehouse {
				access.Role = role
			}
		}
	}

	return access, nil
}

func (tcaSeedRoles) Invalidate(context.Context, uint64) error { return nil }

// tcaCaller is one role's person — the given's actor.
type tcaCaller struct {
	name   string
	person uint64
}

func tcaSellingCallers() []tcaCaller {
	out := make([]tcaCaller, 0, len(tcaSellingRoles))
	for _, role := range tcaSellingRoles {
		out = append(out, tcaCaller{role.String(), tcaSellingPerson(role)})
	}

	return out
}

var tcaRootCallers = []tcaCaller{{"ROOT_ADMINISTRATOR", tcaRootAdmin}}

// tcaWorld is one run: the seed in its own database, the services in-process (for the seed only), the app's handler
// chain on a server, and the seed's ids.
type tcaWorld struct {
	db     *gorm.DB
	local  codeEditWorld
	signer *san_auth.Signer

	teams     teamv1connect.TeamServiceClient
	products  productv1connect.ProductServiceClient
	inventory inventoryv1connect.InventoryServiceClient
	restocks  inventoryv1connect.RestockRequestServiceClient
	orders    sellingv1connect.OrderServiceClient

	product1, product2, product3 uint64
	rack1, rack2                 uint64
	restock1, restock2           uint64 // the past restocks of Product 1 and Product 2, into Warehouse 1
	order                        uint64 // the past order of Product 1 and Product 2, on Shop 1
}

func tcaSeed(t *testing.T) *tcaWorld {
	t.Helper()

	db := san_testdb.DB(t)

	// As wire_gen.go wires them, for these RPCs: the recompose through the root's productCodeRecomposer, the shelves
	// through productStockNarrower, inventory's catalogue reads through NewInventoryProductReader.
	products := product_v1.NewService(db, nil, nil, NewProductStockNarrower(db), nil, nil)
	teams := team_v1.NewService(db, nil, NewProductCodeRecomposer(products))
	inventory := inventory_v1.NewService(db, nil, nil, nil, nil, NewInventoryProductReader(products), nil, nil, nil, nil)
	selling := selling_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil)

	signer := san_auth.NewSigner("team-code-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, tcaSeedRoles{}))

	mux := http.NewServeMux()
	team_service.NewRegister(mux, teams, chain)()
	product_service.NewRegister(mux, products, chain)()
	inventory_service.NewRegister(mux, inventory, chain)()
	selling_service.NewRegister(mux, selling, selling_v1.NewAnalytic(db, nil), chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w := &tcaWorld{
		db:        db,
		local:     codeEditWorld{teams: teams, products: products, inventory: inventory},
		signer:    signer,
		teams:     teamv1connect.NewTeamServiceClient(server.Client(), server.URL),
		products:  productv1connect.NewProductServiceClient(server.Client(), server.URL),
		inventory: inventoryv1connect.NewInventoryServiceClient(server.Client(), server.URL),
		restocks:  inventoryv1connect.NewRestockRequestServiceClient(server.Client(), server.URL),
		orders:    sellingv1connect.NewOrderServiceClient(server.Client(), server.URL),
	}

	for _, team := range []team_service_models.Team{
		{ID: tcaSelling1, Type: "selling", Name: "Selling 1", TeamCode: tcaOld},
		{ID: tcaSelling2, Type: "selling", Name: "Selling 2", TeamCode: "DEF196"},
	} {
		err := db.Create(&team).Error
		if err != nil {
			t.Fatalf("seed %s: %v", team.Name, err)
		}
	}

	w.product1 = insertCatalogue(t, db, tcaSelling1, tcaOld+"-P1", "Product 1", false)
	w.product2 = insertCatalogue(t, db, tcaSelling1, tcaOld+"-P2", "Product 2", false)
	w.product3 = insertCatalogue(t, db, tcaSelling2, "DEF196-P3", "Product 3", false)

	// Warehouse 1 holding stock — by past restocks, each line carrying the code of its day: Product 1 2 on Rack 1 and 3 on
	// Rack 2, Product 2 4 on Rack 1; Product 3 (Selling 2's, never tagged) 6 on Rack 1.
	w.rack1 = rackAt(t, inventory, tcaWarehouse1, "RACK-1")
	w.rack2 = rackAt(t, inventory, tcaWarehouse1, "RACK-2")
	w.restock1 = restockOnto(t, inventory, tcaSelling1, tcaWarehouse1, w.product1, tcaOld+"-P1", spot(w.rack1, 2), spot(w.rack2, 3))
	w.restock2 = restockOnto(t, inventory, tcaSelling1, tcaWarehouse1, w.product2, tcaOld+"-P2", spot(w.rack1, 4))
	restockOnto(t, inventory, tcaSelling2, tcaWarehouse1, w.product3, "DEF196-P3", spot(w.rack1, 6))

	// A past order on Shop 1, its lines snapshotting the codes of its day.
	shop := selling_service_models.Shop{TeamID: tcaSelling1, Name: "Shop 1", ShopCode: "SHOP1-196", Marketplace: "shopee"}

	err := db.Create(&shop).Error
	if err != nil {
		t.Fatalf("seed Shop 1: %v", err)
	}

	order := selling_service_models.Order{
		IdempotencyKey: newOrderKey(), TeamID: tcaSelling1, ShopID: shop.ID, WarehouseID: tcaWarehouse1, Status: "processed",
		Address: &selling_service_models.OrderAddress{CustomerName: "Budi"},
		Items: []selling_service_models.OrderItem{
			{ProductID: w.product1, ProductCode: tcaOld + "-P1", Name: "Product 1", Quantity: 1},
			{ProductID: w.product2, ProductCode: tcaOld + "-P2", Name: "Product 2", Quantity: 2},
		},
	}

	err = db.Create(&order).Error
	if err != nil {
		t.Fatalf("seed the past order: %v", err)
	}

	w.order = order.ID

	return w
}

// tcaAs is a request carrying the person's bearer, as the app's client sends it.
func tcaAs[T any](t *testing.T, w *tcaWorld, person uint64, msg *T) *connect.Request[T] {
	t.Helper()

	token, err := w.signer.Sign(&role_basev1.Identity{
		IdentityId:   person,
		Username:     fmt.Sprintf("seed-%d", person),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	return req
}

// change is TeamCodeUpdate — Selling 1's code ABC → XYZ — called by the person, as the Settings card (or root's Teams
// page) sends it.
func (w *tcaWorld) change(t *testing.T, who tcaCaller) *teamv1.TeamCodeUpdateResponse {
	t.Helper()

	res, err := w.teams.TeamCodeUpdate(context.Background(), tcaAs(t, w, who.person,
		&teamv1.TeamCodeUpdateRequest{TeamId: tcaSelling1, TeamCode: tcaNew}))
	if err != nil {
		t.Fatalf("%s's TeamCodeUpdate %s → %s: %v", who.name, tcaOld, tcaNew, err)
	}

	// The answer's own code is not one of these thens — each then reads it where its RPC does, so a mutant there fails
	// that then and not this setup.
	if !res.Msg.GetChanged() {
		t.Fatalf("%s's TeamCodeUpdate answered changed false, want the change made", who.name)
	}

	return res.Msg
}

func tcaPage() *commonv1.CommonPagination {
	return &commonv1.CommonPagination{Page: 1, Limit: 50}
}

// reprintListed is Selling 1's Products list filtered by `need_reprint_code`, as the person reads it — its ids, sorted.
func (w *tcaWorld) reprintListed(t *testing.T, who tcaCaller) []uint64 {
	t.Helper()

	res, err := w.products.ProductList(context.Background(), tcaAs(t, w, who.person, &productv1.ProductListRequest{
		TeamId: tcaSelling1,
		Filter: &productv1.ProductListFilter{TagIds: []uint64{w.local.reprintTag(t)}},
		Page:   tcaPage(),
	}))
	if err != nil {
		t.Fatalf("%s's ProductList filtered by need_reprint_code: %v", who.name, err)
	}

	ids := slices.Clone(res.Msg.GetIds())
	slices.Sort(ids)

	return ids
}

// rowCodes is the product code each row of a list answer carries, by product id.
func tcaRowCodes(items []*productv1.ProductListResponseItem) map[uint64]string {
	out := map[uint64]string{}
	for _, item := range items {
		for id, row := range item.GetProduct().GetMapData() {
			out[id] = row.GetProductCode()
		}
	}

	return out
}

// ── the edit, as Selling 1's owner and admin (2–6) and as root's administrator (8–12) ─────────────────────────────

// thenListFilteredShowsTwo — "Products list filtered by need_reprint_code shows 2 products" (2, 8).
func tcaThenListFilteredShowsTwo(t *testing.T, callers []tcaCaller) {
	for _, who := range callers {
		t.Run(who.name, func(t *testing.T) {
			w := tcaSeed(t)
			w.change(t, who)

			if got, want := w.reprintListed(t, who), []uint64{w.product1, w.product2}; !slices.Equal(got, want) {
				t.Errorf("%s's Products list filtered by need_reprint_code = %v, want Product 1 and Product 2 %v", who.name, got, want)
			}
		})
	}
}

// thenHistoryShowsOldAndNew — "product history shows old code and new code" (3, 9): each product's ProductLogList
// carries the change's line, the old code beside the new.
func tcaThenHistoryShowsOldAndNew(t *testing.T, callers []tcaCaller) {
	for _, who := range callers {
		t.Run(who.name, func(t *testing.T) {
			w := tcaSeed(t)
			w.change(t, who)

			for product, part := range map[uint64]string{w.product1: "-P1", w.product2: "-P2"} {
				res, err := w.products.ProductLogList(context.Background(), tcaAs(t, w, who.person, &productv1.ProductLogListRequest{
					TeamId: tcaSelling1, ProductId: product, Page: &commonv1.CommonPagination{Page: 1, Limit: 10},
				}))
				if err != nil {
					t.Fatalf("%s's ProductLogList(%d): %v", who.name, product, err)
				}

				found := false
				for _, line := range res.Msg.GetLogs() {
					if line.GetOldCode() == tcaOld+part && line.GetNewCode() == tcaNew+part {
						found = true
					}
				}

				if !found {
					t.Errorf("%s's history of Product%s = %+v, want a line %s → %s", who.name, part, res.Msg.GetLogs(),
						tcaOld+part, tcaNew+part)
				}
			}
		})
	}
}

// thenPastOrdersAndRestocksKeepTheOldCode — "past orders and restocks keep old code" (5, 11): OrderDetail and
// RestockRequestDetail of what was placed and restocked under ABC still read ABC — the lines' own copies.
func tcaThenPastKeepTheOldCode(t *testing.T, callers []tcaCaller) {
	for _, who := range callers {
		t.Run(who.name, func(t *testing.T) {
			w := tcaSeed(t)
			w.change(t, who)

			order, err := w.orders.OrderDetail(context.Background(), tcaAs(t, w, who.person,
				&sellingv1.OrderDetailRequest{TeamId: tcaSelling1, OrderId: w.order}))
			if err != nil {
				t.Fatalf("%s's OrderDetail: %v", who.name, err)
			}

			var orderCodes []string
			for _, line := range order.Msg.GetOrder().GetItems() {
				orderCodes = append(orderCodes, line.GetProductCode())
			}

			if want := []string{tcaOld + "-P1", tcaOld + "-P2"}; !slices.Equal(orderCodes, want) {
				t.Errorf("%s's past order reads %v, want the old codes %v", who.name, orderCodes, want)
			}

			for restock, want := range map[uint64]string{w.restock1: tcaOld + "-P1", w.restock2: tcaOld + "-P2"} {
				res, err := w.restocks.RestockRequestDetail(context.Background(), tcaAs(t, w, who.person,
					&inventoryv1.RestockRequestDetailRequest{TeamId: tcaSelling1, RequestId: restock}))
				if err != nil {
					t.Fatalf("%s's RestockRequestDetail(%d): %v", who.name, restock, err)
				}

				lines := res.Msg.GetRequest().GetItems()
				if len(lines) != 1 || lines[0].GetProductCode() != want {
					t.Errorf("%s's past restock %d reads %+v, want one line %s", who.name, restock, lines, want)
				}
			}
		})
	}
}

// thenTheChangeReachesTheOtherServices — the integration thens of 6 and 12, after the change the person makes:
// "2 products tagged need_reprint_code" · "other teams see new codes on Discover Product" (Selling 2's owner) ·
// "warehouse holding stock sees need_reprint_code" (Warehouse 1's owner, admin and staff, on their Products list).
// With `codes`, 12's first then too: "codes of 2 products start with XYZ".
func tcaThenTheChangeReachesTheOtherServices(t *testing.T, callers []tcaCaller, codes bool) {
	for _, who := range callers {
		t.Run(who.name, func(t *testing.T) {
			w := tcaSeed(t)
			answer := w.change(t, who)

			// then: codes of 2 products start with XYZ (12) — Selling 1's own list, as the person reads it.
			if codes {
				res, err := w.products.ProductList(context.Background(), tcaAs(t, w, who.person, &productv1.ProductListRequest{
					TeamId:      tcaSelling1,
					DataRequest: []productv1.ProductListDataType{productv1.ProductListDataType_PRODUCT_LIST_DATA_TYPE_PRODUCT},
					Page:        tcaPage(),
				}))
				if err != nil {
					t.Fatalf("%s's ProductList: %v", who.name, err)
				}

				got := tcaRowCodes(res.Msg.GetItems())
				if len(got) != 2 || !strings.HasPrefix(got[w.product1], tcaNew+"-") || !strings.HasPrefix(got[w.product2], tcaNew+"-") {
					t.Errorf("%s's list after the change = %v, want 2 products, both starting %s-", who.name, got, tcaNew)
				}
			}

			// then: 2 products tagged need_reprint_code — Product 1 and Product 2, held in Warehouse 1; never Product 3.
			if answer.GetProductsTagged() != 2 {
				t.Errorf("the change tagged %d products, want 2", answer.GetProductsTagged())
			}

			for product, want := range map[uint64]bool{w.product1: true, w.product2: true, w.product3: false} {
				if got := tagged(t, w.db, product); got != want {
					t.Errorf("product %d tagged need_reprint_code = %v, want %v", product, got, want)
				}
			}

			// then: other teams see new codes on Discover Product — Selling 2's owner, Selling 1's products.
			discovered, err := w.products.ProductDiscover(context.Background(), tcaAs(t, w, tcaSelling2Owner, &productv1.ProductDiscoverRequest{
				TeamId:      tcaSelling2,
				OwnerTeamId: tcaSelling1,
				DataRequest: []productv1.ProductListDataType{productv1.ProductListDataType_PRODUCT_LIST_DATA_TYPE_PRODUCT},
				Page:        tcaPage(),
			}))
			if err != nil {
				t.Fatalf("Selling 2's ProductDiscover: %v", err)
			}

			seen := tcaRowCodes(discovered.Msg.GetItems())
			if want := map[uint64]string{w.product1: tcaNew + "-P1", w.product2: tcaNew + "-P2"}; fmt.Sprint(seen) != fmt.Sprint(want) {
				t.Errorf("Selling 2 discovers Selling 1's products as %v, want the new codes %v", seen, want)
			}

			// then: warehouse holding stock sees need_reprint_code — Warehouse 1's Products list filtered by the tag answers
			// both, and its reprint entry counts them, for each of its roles.
			for _, role := range tcaWarehouseRoles {
				res, err := w.inventory.WarehouseStockList(context.Background(), tcaAs(t, w, tcaWarehousePerson(tcaWarehouse1, role),
					&inventoryv1.WarehouseStockListRequest{
						WarehouseId: tcaWarehouse1,
						Filter:      &inventoryv1.WarehouseStockListFilter{TagIds: []uint64{w.local.reprintTag(t)}},
						DataRequest: []inventoryv1.WarehouseStockListDataType{
							inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_PRODUCT,
							inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_REPRINT_WAITING,
						},
						Page: tcaPage(),
					}))
				if err != nil {
					t.Fatalf("Warehouse 1's %s WarehouseStockList: %v", role, err)
				}

				ids := slices.Clone(res.Msg.GetIds())
				slices.Sort(ids)

				if want := []uint64{w.product1, w.product2}; !slices.Equal(ids, want) || res.Msg.GetReprintWaiting() != 2 {
					t.Errorf("Warehouse 1's %s list filtered by need_reprint_code = %v (reprint waiting %d), want %v (2)",
						role, ids, res.Msg.GetReprintWaiting(), want)
				}
			}
		})
	}
}

// 2 — selling:owner and selling:admin change their team's code ABC → XYZ (Product 1 and Product 2, past orders and
// restocks, Warehouse 1 holding stock), call ProductList → the list filtered by need_reprint_code shows 2 products.
func TestTeamCodeAcceptance_2_OwnerAndAdminListTwoProductsToReprint(t *testing.T) {
	tcaThenListFilteredShowsTwo(t, tcaSellingCallers())
}

// 3 — the same given, ProductLogList → product history shows old code and new code.
func TestTeamCodeAcceptance_3_OwnerAndAdminReadOldAndNewCodeInHistory(t *testing.T) {
	tcaThenHistoryShowsOldAndNew(t, tcaSellingCallers())
}

// 4 — the same given, TeamList → the Teams list shows XYZ (any signed-in caller reads it: allow_only_authenticated).
func TestTeamCodeAcceptance_4_OwnerAndAdminSeeXYZOnTheTeamsList(t *testing.T) {
	for _, who := range tcaSellingCallers() {
		t.Run(who.name, func(t *testing.T) {
			w := tcaSeed(t)
			w.change(t, who)

			res, err := w.teams.TeamList(context.Background(), tcaAs(t, w, who.person, &teamv1.TeamListRequest{
				Filter:      &teamv1.TeamListFilter{Q: tcaNew},
				DataRequest: []teamv1.TeamListDataType{teamv1.TeamListDataType_TEAM_LIST_DATA_TYPE_TEAM},
				Page:        tcaPage(),
			}))
			if err != nil {
				t.Fatalf("%s's TeamList: %v", who.name, err)
			}

			code := ""
			for _, item := range res.Msg.GetItems() {
				if row := item.GetTeam().GetMapData()[tcaSelling1]; row != nil {
					code = row.GetTeamCode()
				}
			}

			if code != tcaNew {
				t.Errorf("%s's Teams list shows Selling 1 as %q, want %s", who.name, code, tcaNew)
			}
		})
	}
}

// 5 — the same given, OrderDetail and RestockRequestDetail → past orders and restocks keep the old code.
func TestTeamCodeAcceptance_5_OwnerAndAdminSeePastOrdersAndRestocksKeepTheOldCode(t *testing.T) {
	tcaThenPastKeepTheOldCode(t, tcaSellingCallers())
}

// 6 — the same given, TeamCodeUpdate → 2 products tagged need_reprint_code · other teams see new codes on Discover
// Product · the warehouse holding stock sees need_reprint_code.
func TestTeamCodeAcceptance_6_OwnerAndAdminChangeTheCodeAcrossServices(t *testing.T) {
	tcaThenTheChangeReachesTheOtherServices(t, tcaSellingCallers(), false)
}

// 8 — root:administrator changes Selling 1's code ABC → XYZ, ProductList → filtered by need_reprint_code, 2 products.
func TestTeamCodeAcceptance_8_RootAdministratorListsTwoProductsToReprint(t *testing.T) {
	tcaThenListFilteredShowsTwo(t, tcaRootCallers)
}

// 9 — root:administrator, ProductLogList → product history shows old code and new code.
func TestTeamCodeAcceptance_9_RootAdministratorReadsOldAndNewCodeInHistory(t *testing.T) {
	tcaThenHistoryShowsOldAndNew(t, tcaRootCallers)
}

// 10 — root:administrator, TeamDetail → the team's Settings shows XYZ (the Settings page reads its team by TeamDetail).
func TestTeamCodeAcceptance_10_RootAdministratorSeesXYZOnTheTeamsSettings(t *testing.T) {
	for _, who := range tcaRootCallers {
		t.Run(who.name, func(t *testing.T) {
			w := tcaSeed(t)
			w.change(t, who)

			res, err := w.teams.TeamDetail(context.Background(), tcaAs(t, w, who.person, &teamv1.TeamDetailRequest{TeamId: tcaSelling1}))
			if err != nil {
				t.Fatalf("%s's TeamDetail: %v", who.name, err)
			}

			if got := res.Msg.GetTeam().GetTeamCode(); got != tcaNew {
				t.Errorf("%s's TeamDetail of Selling 1 shows %q, want %s", who.name, got, tcaNew)
			}
		})
	}
}

// 11 — root:administrator, OrderDetail and RestockRequestDetail → past orders and restocks keep the old code.
func TestTeamCodeAcceptance_11_RootAdministratorSeesPastOrdersAndRestocksKeepTheOldCode(t *testing.T) {
	tcaThenPastKeepTheOldCode(t, tcaRootCallers)
}

// 12 — root:administrator, TeamCodeUpdate → codes of 2 products start with XYZ · 2 products tagged need_reprint_code ·
// other teams see new codes on Discover Product · the warehouse holding stock sees need_reprint_code.
func TestTeamCodeAcceptance_12_RootAdministratorChangesTheCodeAcrossServices(t *testing.T) {
	tcaThenTheChangeReachesTheOtherServices(t, tcaRootCallers, true)
}

// ── the reprint, as each warehouse role (14, 15) ──────────────────────────────────────────────────────────────────

// print is the reprint page's Cetak as the warehouse person sends it: ProductReprintList, then ProductReprintRecord of
// every item read, each with the code it read.
func (w *tcaWorld) print(t *testing.T, warehouse, person uint64) *inventoryv1.ProductReprintRecordResponse {
	t.Helper()

	list, err := w.inventory.ProductReprintList(context.Background(), tcaAs(t, w, person,
		&inventoryv1.ProductReprintListRequest{WarehouseId: warehouse, Page: tcaPage()}))
	if err != nil {
		t.Fatalf("ProductReprintList(%d): %v", warehouse, err)
	}

	res, err := w.inventory.ProductReprintRecord(context.Background(), tcaAs(t, w, person,
		&inventoryv1.ProductReprintRecordRequest{WarehouseId: warehouse, Items: printedOf(list.Msg)}))
	if err != nil {
		t.Fatalf("ProductReprintRecord(%d): %v", warehouse, err)
	}

	return res.Msg
}

// 14 — warehouse:all reprints (Product 1 and Product 2 tagged; stock on 3 shelf spots of Warehouse 1; Product 3 on
// Rack 1, not tagged), call ProductReprintRecord → 2 products no longer tagged need_reprint_code · the owning team's
// Products list filtered by need_reprint_code shows none.
func TestTeamCodeAcceptance_14_TheWarehousePrintsAndTheTagComesOff(t *testing.T) {
	owner := tcaCaller{"SELLING_OWNER", tcaSellingPerson(role_basev1.Role_ROLE_SELLING_OWNER)}

	for _, role := range tcaWarehouseRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := tcaSeed(t)
			w.change(t, owner)

			if got := w.reprintListed(t, owner); len(got) != 2 || tagged(t, w.db, w.product3) {
				t.Fatalf("the given: tagged %v and Product 3 tagged %v — want Product 1 and Product 2 only", got, tagged(t, w.db, w.product3))
			}

			recorded := w.print(t, tcaWarehouse1, tcaWarehousePerson(tcaWarehouse1, role))

			// then: 2 products no longer tagged need_reprint_code.
			if want := []uint64{w.product1, w.product2}; !slices.Equal(recorded.GetUntaggedIds(), want) {
				t.Errorf("%s's print untagged %v, want %v", role, recorded.GetUntaggedIds(), want)
			}

			for _, product := range []uint64{w.product1, w.product2} {
				if tagged(t, w.db, product) {
					t.Errorf("product %d still tagged need_reprint_code after %s's print", product, role)
				}
			}

			// then: owning team's Products list filtered by need_reprint_code shows none.
			if got := w.reprintListed(t, owner); len(got) != 0 {
				t.Errorf("after %s's print Selling 1's list filtered by need_reprint_code = %v, want none", role, got)
			}
		})
	}
}

// 15 — warehouse:all reprints (Product 1 tagged; stock in Warehouse 1 and Warehouse 2; only Warehouse 1 has printed),
// call ProductReprintRecord → the product still tagged need_reprint_code · the other warehouse still sees it in its
// reprint (Warehouse 2's same role reads ProductReprintList).
func TestTeamCodeAcceptance_15_OneOfTwoWarehousesPrintedTheTagStays(t *testing.T) {
	owner := tcaCaller{"SELLING_OWNER", tcaSellingPerson(role_basev1.Role_ROLE_SELLING_OWNER)}

	for _, role := range tcaWarehouseRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := tcaSeed(t)

			// Product 1 held in Warehouse 2 too.
			restockOnto(t, w.local.inventory, tcaSelling1, tcaWarehouse2, w.product1, tcaOld+"-P1",
				spot(rackAt(t, w.local.inventory, tcaWarehouse2, "RACK-1"), 5))

			w.change(t, owner)

			if got := waitingAt(t, w.db, w.product1); !slices.Equal(got, []uint64{tcaWarehouse1, tcaWarehouse2}) {
				t.Fatalf("the given: Product 1 waits at %v, want both warehouses", got)
			}

			recorded := w.print(t, tcaWarehouse1, tcaWarehousePerson(tcaWarehouse1, role))

			if !slices.Contains(recorded.GetClearedIds(), w.product1) {
				t.Fatalf("%s's print cleared %v, want Product 1 among them", role, recorded.GetClearedIds())
			}

			// then: product still tagged need_reprint_code.
			if slices.Contains(recorded.GetUntaggedIds(), w.product1) || !tagged(t, w.db, w.product1) {
				t.Errorf("%s's print untagged %v, tagged now %v — want Product 1 still tagged", role,
					recorded.GetUntaggedIds(), tagged(t, w.db, w.product1))
			}

			// then: other warehouse still sees it in its reprint.
			other, err := w.inventory.ProductReprintList(context.Background(), tcaAs(t, w, tcaWarehousePerson(tcaWarehouse2, role),
				&inventoryv1.ProductReprintListRequest{WarehouseId: tcaWarehouse2, Page: tcaPage()}))
			if err != nil {
				t.Fatalf("Warehouse 2's %s ProductReprintList: %v", role, err)
			}

			items := other.Msg.GetItems()
			if len(items) != 1 || items[0].GetProductId() != w.product1 || items[0].GetProductCode() != tcaNew+"-P1" {
				t.Errorf("Warehouse 2's %s reprint = %+v, want Product 1 as %s-P1", role, items, tcaNew)
			}
		})
	}
}
