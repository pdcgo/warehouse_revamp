package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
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
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_service "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	product_service "github.com/pdcgo/warehouse_revamp/backend/services/product_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	selling_service "github.com/pdcgo/warehouse_revamp/backend/services/selling_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE PRODUCT AREA'S `unittest` ACCEPTANCE WORLD — shared by catalogue_acceptance_test.go, bundle_acceptance_test.go,
// cross_acceptance_test.go and pricing_acceptance_test.go (docs/acceptances/product/*.md, backlog #196).
//
// They live here, in the composition root, because their thens cross services with no event between them: a product
// created or edited in product_service is found by another team's Discover (product_service asking inventory's shelves
// through productStockNarrower) and ordered through inventory's take (which reads the product through
// NewInventoryProductReader), a bundle's orders are selling's, a price is set by inventory's accept and frozen by
// selling's OrderCreate through NewStockPicker.
//
// Every WHEN — and every read a then makes — is called as the app serves it: product_service's, inventory's and
// selling's registers behind the validator and the REAL access interceptor on one server, the services wired as
// wire_gen.go wires them for these RPCs; each caller's role resolved in their own team. So a role's run proves the
// request_policy lets it in as well as the answer. The given's SETUP (stock received, an order already made) is done
// in-process, as the earlier step of the story it is.

// THE SEED (each file's ## seed): Selling 1 (owner, admin, CS), Selling 2 (owner, admin, CS), Warehouse 1 and
// Warehouse 2 (owner, admin, staff each). Ids far from every other test's.
const (
	paSelling1   uint64 = 9_196_901
	paSelling2   uint64 = 9_196_902
	paWarehouse1 uint64 = 9_196_903
	paWarehouse2 uint64 = 9_196_904
	paSelling3   uint64 = 9_196_905 // a third selling team, only where a given says "several teams"

	paCodeSelling1 = "ABC" // "team code ABC"
	paCodeSelling2 = "DEF"
	paCodeSelling3 = "GHI"
)

var (
	paSellingAll       = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	paSellingManagers  = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN}
	paWarehouseAll     = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}
	paTeamPersonOffset = map[uint64]uint64{
		paSelling1: 9_196_100, paSelling2: 9_196_200, paWarehouse1: 9_196_300, paWarehouse2: 9_196_400, paSelling3: 9_196_500,
	}
)

// paPerson is the seed person holding `role` in `team` — one per role a team.
func paPerson(team uint64, role role_basev1.Role) uint64 {
	return paTeamPersonOffset[team] + uint64(role)
}

// paSeedRoles is the access interceptor's role lookup over the seed: each person holds their one role in their own team,
// and none anywhere else.
type paSeedRoles struct{}

func (paSeedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{}

	offset, ok := paTeamPersonOffset[team]
	if !ok || user <= offset || user-offset > 100 {
		return access, nil
	}

	role := role_basev1.Role(user - offset)

	inTeam := slices.Contains(paSellingAll, role)
	if team == paWarehouse1 || team == paWarehouse2 {
		inTeam = slices.Contains(paWarehouseAll, role)
	}

	if inTeam {
		access.Role = role
	}

	return access, nil
}

func (paSeedRoles) Invalidate(context.Context, uint64) error { return nil }

// paCaller is one role's person in one team — the given's actor.
type paCaller struct {
	name   string
	team   uint64
	person uint64
}

func paCallers(team uint64, roles []role_basev1.Role) []paCaller {
	out := make([]paCaller, 0, len(roles))
	for _, role := range roles {
		out = append(out, paCaller{name: role.String(), team: team, person: paPerson(team, role)})
	}

	return out
}

// paTeamCodes is the team code each product code is composed from, read from the teams table — what team_service
// answers the root's productTeamCodes over the wire.
type paTeamCodes struct{ db *gorm.DB }

func (c paTeamCodes) TeamCode(ctx context.Context, teamID uint64) (string, error) {
	var code string

	err := c.db.
		WithContext(ctx).
		Raw(`SELECT team_code FROM teams WHERE id = ?`, teamID).
		Scan(&code).
		Error

	return code, err
}

// paTeamMarks is which teams are Prioritas and which are research teams, read from the teams table — what team_service
// answers the root's productTeamMarks over the wire (team_marks_test.go runs that wire itself).
type paTeamMarks struct{ db *gorm.DB }

func (m paTeamMarks) MarkedTeams(ctx context.Context) (product_v1.MarkedTeams, error) {
	marks := product_v1.MarkedTeams{}

	err := m.db.
		WithContext(ctx).
		Raw(`SELECT id FROM teams WHERE priority_product AND NOT deleted ORDER BY id`).
		Scan(&marks.Priority).
		Error
	if err != nil {
		return marks, err
	}

	err = m.db.
		WithContext(ctx).
		Raw(`SELECT id FROM teams WHERE research AND NOT deleted ORDER BY id`).
		Scan(&marks.Research).
		Error

	return marks, err
}

// paWorld is one run: the seed in its own database, the services in-process (for the setup), the app's handler chain
// on a server, and its clients.
type paWorld struct {
	db     *gorm.DB
	signer *san_auth.Signer

	products  *product_v1.Service
	inventory *inventory_v1.Service

	productsC  productv1connect.ProductServiceClient
	bundlesC   productv1connect.BundleServiceClient
	inventoryC inventoryv1connect.InventoryServiceClient
	restocksC  inventoryv1connect.RestockRequestServiceClient
	takesC     inventoryv1connect.OrderTransactionServiceClient
	ordersC    sellingv1connect.OrderServiceClient
	returnsC   sellingv1connect.TeamReturnConfigurationServiceClient

	// racks is one shelf spot per warehouse, made on first use (stockOf).
	racks map[uint64]uint64
}

func paSeed(t *testing.T) *paWorld {
	t.Helper()

	db := san_testdb.DB(t)

	// As wire_gen.go wires them for these RPCs: the history the delete and a code correction ask (inventory and the
	// order side), Discover's shelves and category tree, inventory's catalogue reads, selling's take and catalogue.
	products := product_v1.NewService(db, NewProductHistory(db), paTeamCodes{db: db}, NewProductStockNarrower(db), NewProductCategoryTree(db), paTeamMarks{db: db})
	inventory := inventory_v1.NewService(db, nil, nil, nil, nil, NewInventoryProductReader(products), nil, nil, nil, nil)
	selling := selling_v1.NewService(db, NewStockPicker(inventory), nil, NewProductCatalog(products), nil, runsEveryShop{}, nil, nil, nil, nil, nil)

	signer := san_auth.NewSigner("product-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, paSeedRoles{}))

	mux := http.NewServeMux()
	product_service.NewRegister(mux, products, chain)()
	inventory_service.NewRegister(mux, inventory, chain)()
	selling_service.NewRegister(mux, selling, selling_v1.NewAnalytic(db, nil), chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	for _, team := range []team_service_models.Team{
		{ID: paSelling1, Type: "selling", Name: "Selling 1", TeamCode: paCodeSelling1},
		{ID: paSelling2, Type: "selling", Name: "Selling 2", TeamCode: paCodeSelling2},
		{ID: paSelling3, Type: "selling", Name: "Selling 3", TeamCode: paCodeSelling3},
		{ID: paWarehouse1, Type: "warehouse", Name: "Warehouse 1", TeamCode: "WHA"},
		{ID: paWarehouse2, Type: "warehouse", Name: "Warehouse 2", TeamCode: "WHB"},
	} {
		err := db.Create(&team).Error
		if err != nil {
			t.Fatalf("seed %s: %v", team.Name, err)
		}
	}

	return &paWorld{
		racks:      map[uint64]uint64{},
		db:         db,
		signer:     signer,
		products:   products,
		inventory:  inventory,
		productsC:  productv1connect.NewProductServiceClient(server.Client(), server.URL),
		bundlesC:   productv1connect.NewBundleServiceClient(server.Client(), server.URL),
		inventoryC: inventoryv1connect.NewInventoryServiceClient(server.Client(), server.URL),
		restocksC:  inventoryv1connect.NewRestockRequestServiceClient(server.Client(), server.URL),
		takesC:     inventoryv1connect.NewOrderTransactionServiceClient(server.Client(), server.URL),
		ordersC:    sellingv1connect.NewOrderServiceClient(server.Client(), server.URL),
		returnsC:   sellingv1connect.NewTeamReturnConfigurationServiceClient(server.Client(), server.URL),
	}
}

// paAs is a request carrying the person's bearer, as the app's client sends it.
func paAs[T any](t *testing.T, w *paWorld, person uint64, msg *T) *connect.Request[T] {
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

// paInProcess is a context as the interceptor leaves it for the person — for the given's setup, called in-process.
func paInProcess(person uint64, role role_basev1.Role) context.Context {
	ctx := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: person})

	return san_auth.WithCallerRole(ctx, role)
}

func paPage() *commonv1.CommonPagination {
	return &commonv1.CommonPagination{Page: 1, Limit: 50}
}

// ── the seed's things ──────────────────────────────────────────────────────────────────────────────────────────────

// product seeds a product directly, its full code stored as given; the lock, minimum, markup and category the case's.
type paProductSeed struct {
	team     uint64
	code     string
	name     string
	bps      uint32
	locked   bool
	reserved uint32
	category uint64
}

func (w *paWorld) product(t *testing.T, p paProductSeed) uint64 {
	t.Helper()

	id := insertCatalogue(t, w.db, p.team, p.code, p.name, false)

	var category any
	if p.category > 0 {
		category = p.category
	}

	err := w.db.Exec(`UPDATE products SET cross_markup_bps = ?, cross_locked = ?, reserved_stock = ?, category_id = COALESCE(?, category_id)
		WHERE id = ?`,
		p.bps, p.locked, p.reserved, category, id).Error
	if err != nil {
		t.Fatalf("seed product %s: %v", p.code, err)
	}

	return id
}

func (w *paWorld) category(t *testing.T, name string, parent uint64) uint64 {
	t.Helper()

	var parentID any
	if parent > 0 {
		parentID = parent
	}

	var id uint64

	err := w.db.Raw(`INSERT INTO categories (name, parent_id) VALUES (?, ?) RETURNING id`, name, parentID).Scan(&id).Error
	if err != nil {
		t.Fatalf("seed category %s: %v", name, err)
	}

	return id
}

func (w *paWorld) rack(t *testing.T, warehouse uint64, code string) uint64 {
	t.Helper()

	return rackAt(t, w.inventory, warehouse, code)
}

// paLine is one restock line of the given: `count` units of `product` typed as their `total`, put on `rack`.
type paLine struct {
	product uint64
	count   int64
	total   float64
	rack    uint64
}

// restock is the given's stock: the team's restock of the lines into the warehouse — `shipping` on the request, the
// courier's `door` charge at the accept — created and accepted in-process. Answers the restock's id.
func (w *paWorld) restock(t *testing.T, team, warehouse uint64, shipping, door float64, lines ...paLine) uint64 {
	t.Helper()

	created, err := w.inventory.RestockRequestCreate(context.Background(), connect.NewRequest(w.restockRequest(team, warehouse, shipping, lines...)))
	if err != nil {
		t.Fatalf("restock create: %v", err)
	}

	_, err = w.inventory.RestockRequestAccept(context.Background(), connect.NewRequest(w.acceptRequest(created.Msg.GetRequest(), warehouse, door, lines...)))
	if err != nil {
		t.Fatalf("restock accept: %v", err)
	}

	return created.Msg.GetRequest().GetId()
}

func (w *paWorld) restockRequest(team, warehouse uint64, shipping float64, lines ...paLine) *inventoryv1.RestockRequestCreateRequest {
	// The paying account the form requires; this world wires no account reader, so any id is taken.
	req := &inventoryv1.RestockRequestCreateRequest{TeamId: team, WarehouseId: warehouse, ShipmentCost: shipping, FinanceAccountId: 1}
	for _, l := range lines {
		req.Items = append(req.Items, &inventoryv1.RestockRequestItem{
			ProductId: l.product, ProductCode: fmt.Sprintf("LINE-%d", l.product), Name: "Barang", Count: l.count, Total: l.total,
		})
	}

	return req
}

func (w *paWorld) acceptRequest(r *inventoryv1.RestockRequest, warehouse uint64, door float64, lines ...paLine) *inventoryv1.RestockRequestAcceptRequest {
	req := &inventoryv1.RestockRequestAcceptRequest{TeamId: warehouse, RequestId: r.GetId(), WarehouseAdditionalCost: door}
	for i, item := range r.GetItems() {
		req.Lines = append(req.Lines, &inventoryv1.RestockRequestReceivedLine{
			ItemId: item.GetId(), ReceivedCount: lines[i].count, Placements: []*inventoryv1.RestockPlacement{spot(lines[i].rack, lines[i].count)},
		})
	}

	return req
}

// shop seeds the team's shop and gives the team `warehouse` as its return warehouse (order create refuses a team
// without one).
func (w *paWorld) shop(t *testing.T, team, warehouse uint64, name string) uint64 {
	t.Helper()

	shop := selling_service_models.Shop{TeamID: team, Name: name, ShopCode: fmt.Sprintf("S%d", team%1000), Marketplace: "shopee"}

	err := w.db.Create(&shop).Error
	if err == nil {
		err = returnsTo(w.db, team, warehouse)
	}

	if err != nil {
		t.Fatalf("seed %s: %v", name, err)
	}

	return shop.ID
}

// returnMap seeds the team's map of a borrowed product to one of its own — order create refuses a borrowed line
// without one (a-borrowed-line-needs-its-map-at-create).
func (w *paWorld) returnMap(t *testing.T, team, shared, own uint64) {
	t.Helper()

	now := time.Now()

	err := w.db.Create(&selling_service_models.ProductReturnMap{
		TeamID: team, SharedProductID: shared, OwnProductID: own, CreatedAt: now, UpdatedAt: now,
	}).Error
	if err != nil {
		t.Fatalf("seed the return map %d → %d: %v", shared, own, err)
	}
}

// ── the reads and acts a then makes, as the person ─────────────────────────────────────────────────────────────────

// take is an order's take on the product — OrderTransactionCreate, the call every order makes and the one that reads
// the owner's lock and minimum (a-lock-stops-new-orders-only) — as the person, for their team.
func (w *paWorld) take(t *testing.T, who paCaller, warehouse, product uint64, quantity int64) error {
	t.Helper()

	_, err := w.takesC.OrderTransactionCreate(context.Background(), paAs(t, w, who.person, &inventoryv1.OrderTransactionCreateRequest{
		TeamId: who.team, IdempotencyKey: newOrderKey(), WarehouseId: warehouse,
		Lines: []*inventoryv1.OrderTransactionLine{{ProductId: product, Quantity: quantity}},
	}))

	return err
}

// refusalReason is the take's refusal reason carried on the error, or UNSPECIFIED.
func refusalReason(err error) inventoryv1.OrderTransactionRefusalReason {
	var refused *connect.Error
	if !errors.As(err, &refused) {
		return inventoryv1.OrderTransactionRefusalReason_ORDER_TRANSACTION_REFUSAL_REASON_UNSPECIFIED
	}

	for _, detail := range refused.Details() {
		value, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		r, ok := value.(*inventoryv1.InventoryServiceError)
		if ok && r.GetOrderTransactionRefused() != nil {
			return r.GetOrderTransactionRefused().GetReason()
		}
	}

	return inventoryv1.OrderTransactionRefusalReason_ORDER_TRANSACTION_REFUSAL_REASON_UNSPECIFIED
}

// order is OrderCreate as the person — an order of the lines on the shop, from the warehouse.
func (w *paWorld) order(t *testing.T, who paCaller, shop, warehouse uint64, items ...*sellingv1.OrderItem) (*sellingv1.Order, error) {
	t.Helper()

	res, err := w.ordersC.OrderCreate(context.Background(), paAs(t, w, who.person, &sellingv1.OrderCreateRequest{
		ShipmentChannelId:  testShipmentChannelID,
		IdempotencyKey:     newOrderKey(),
		OrderExternalRefId: "INV-" + newOrderKey(),
		TeamId:             who.team, ShopId: shop, WarehouseId: warehouse, CustomerName: "Budi",
		PlatformCreatedAtUnix: 1_790_000_000, PlatformTotal: 100_000,
		Items: items,
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg.GetOrder(), nil
}

func paItem(product uint64, quantity uint32) *sellingv1.OrderItem {
	return &sellingv1.OrderItem{ProductId: product, ProductCode: fmt.Sprintf("ITEM-%d", product), Name: "Barang", Quantity: quantity}
}

// discover is ProductDiscover as the person, shaped by `set` — the page's ids, sorted, and the answer.
func (w *paWorld) discover(t *testing.T, who paCaller, set func(*productv1.ProductDiscoverRequest)) ([]uint64, *productv1.ProductDiscoverResponse) {
	t.Helper()

	req := &productv1.ProductDiscoverRequest{
		TeamId:      who.team,
		DataRequest: []productv1.ProductListDataType{productv1.ProductListDataType_PRODUCT_LIST_DATA_TYPE_PRODUCT},
		Page:        paPage(),
	}
	set(req)

	res, err := w.productsC.ProductDiscover(context.Background(), paAs(t, w, who.person, req))
	if err != nil {
		t.Fatalf("%s's ProductDiscover(%v): %v", who.name, req, err)
	}

	ids := slices.Clone(res.Msg.GetIds())
	slices.Sort(ids)

	return ids, res.Msg
}

// discoverPage is what Discover Product asks: every other team's product, the locked ones too, marked.
func discoverPage(r *productv1.ProductDiscoverRequest) {
	r.IncludeLocked = true
	r.ExcludeOwnTeam = true
}

// orderPicker is what the order form's product picker asks on another team's tab (AllProductPicker): other teams'
// products, the locked ones left out.
func orderPicker(r *productv1.ProductDiscoverRequest) {
	r.ExcludeOwnTeam = true
}

// rows is the PRODUCT slice of a list or discover answer, keyed by id.
func paRows(items []*productv1.ProductListResponseItem) map[uint64]*productv1.ProductRowItem {
	out := map[uint64]*productv1.ProductRowItem{}
	for _, item := range items {
		for id, row := range item.GetProduct().GetMapData() {
			out[id] = row
		}
	}

	return out
}

// list is the team's own ProductList as the person, searched by `q` — what the restock form's, the bundle form's and the
// return map's pickers ask (OwnProductPicker, AllProductPicker's own tab, ProductSelect) — its rows by id.
func (w *paWorld) list(t *testing.T, who paCaller, q string) map[uint64]*productv1.ProductRowItem {
	t.Helper()

	res, err := w.productsC.ProductList(context.Background(), paAs(t, w, who.person, &productv1.ProductListRequest{
		TeamId:      who.team,
		Filter:      &productv1.ProductListFilter{Q: q},
		DataRequest: []productv1.ProductListDataType{productv1.ProductListDataType_PRODUCT_LIST_DATA_TYPE_PRODUCT},
		Page:        paPage(),
	}))
	if err != nil {
		t.Fatalf("%s's ProductList(%q): %v", who.name, q, err)
	}

	return paRows(res.Msg.GetItems())
}

func paSorted(ids ...uint64) []uint64 {
	out := slices.Clone(ids)
	slices.Sort(out)

	return out
}
