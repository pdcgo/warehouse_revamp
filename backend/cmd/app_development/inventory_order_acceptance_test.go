package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"github.com/xuri/excelize/v2"
	"google.golang.org/protobuf/encoding/protojson"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1connect"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1/liabilityv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1/settlementv1connect"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1/settlement_importerv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	financial_account_service "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	inventory_service "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	liability_service "github.com/pdcgo/warehouse_revamp/backend/services/liability_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	selling_service "github.com/pdcgo/warehouse_revamp/backend/services/selling_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	settlement_importer_service "github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service"
	settlement_importer_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_v1"
	settlement_service "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
	supplier_service "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE ORDER'S `unittest` ACCEPTANCE GIVENS WHOSE THENS CROSS INTO INVENTORY — docs/acceptances/inventory/order.md
// (backlog #196). They live here, in the composition root, because selling and inventory talk with no event between
// them: an order's create takes its stock through NewStockPicker, a cancel asks inventory whether a count holds the take,
// a return's accept puts the units back through inventory's OrderTransactionReturn, and a found parcel's report reads the
// order through NewInventoryReturnOrders. Thens on selling alone are in
// services/selling_service/selling_v1/order_acceptance_test.go.
//
// Every WHEN is called as the app serves it: inventory's and selling's registers behind the validator and the REAL access
// interceptor on one server, the services wired as wire_gen.go wires them for these RPCs; each caller's role resolved in
// their own team, one subtest per role of the given, each in its own database. The given's SETUP (stock received, an
// order made and walked to its status) is done in-process, as the earlier steps of the story it is; the then is read
// from inventory's own tables — the batches (ready stock), the rack placements and the batch log (the product's
// history, what StockHistory reads).
//
// The `integration` givens (4, 6, 9, 25, 27, 28, 29, 44, 117) need OTHER services' consumers: liability, settlement,
// supplier_service and financial_account are registered on the same server, the importer too, and every event selling
// and liability publish is POSTed as an event_source.PushRequest to each consumer's own /event/<sub>/push route
// (deliver), as the broker does. Liability asks financial_account for a payment's accounts, and the importer asks
// selling and settlement, over the API under the caller's bearer, as wire_gen.go's clients do.

// THE SEED (## seed): Selling 1, Selling 2, Warehouse 1, Warehouse 2; Rack 1 and Rack 2 in Warehouse 1; Product 1 of
// Selling 1, Product 2 of Selling 2 (borrowed at a 20 % markup). Ids far from every other test's.
const (
	ioiSelling1   uint64 = 9_196_961
	ioiSelling2   uint64 = 9_196_962
	ioiWarehouse1 uint64 = 9_196_963
	ioiWarehouse2 uint64 = 9_196_964
	ioiSupplier1  uint64 = 9_196_965
)

var (
	ioiSellingAll   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	ioiWarehouseAll = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}
	ioiTeamOffset   = map[uint64]uint64{ioiSelling1: 919_696_100, ioiSelling2: 919_696_200, ioiWarehouse1: 919_696_300, ioiWarehouse2: 919_696_400}
)

func ioiPerson(team uint64, role role_basev1.Role) uint64 {
	return ioiTeamOffset[team] + uint64(role)
}

func ioiIsWarehouse(team uint64) bool {
	return team == ioiWarehouse1 || team == ioiWarehouse2
}

// ioiSeedRoles is the access interceptor's role lookup over the seed: each person holds their one role in their own
// team, and none anywhere else.
type ioiSeedRoles struct{}

func (ioiSeedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{}

	offset, ok := ioiTeamOffset[team]
	if !ok || user <= offset || user-offset > 100 {
		return access, nil
	}

	role := role_basev1.Role(user - offset)

	inTeam := slices.Contains(ioiSellingAll, role)
	if ioiIsWarehouse(team) {
		inTeam = slices.Contains(ioiWarehouseAll, role)
	}

	if inTeam {
		access.Role = role
	}

	return access, nil
}

func (ioiSeedRoles) Invalidate(context.Context, uint64) error { return nil }

type ioiCaller struct {
	name   string
	team   uint64
	person uint64
	role   role_basev1.Role
}

func ioiOwnerOf(team uint64) ioiCaller {
	role := role_basev1.Role_ROLE_SELLING_OWNER
	if ioiIsWarehouse(team) {
		role = role_basev1.Role_ROLE_WAREHOUSE_OWNER
	}

	return ioiCaller{name: role.String(), team: team, person: ioiPerson(team, role), role: role}
}

// ioiTeamCodes answers the team code a product code is composed from, read from the teams table.
type ioiTeamCodes struct{ db *gorm.DB }

func (c ioiTeamCodes) TeamCode(ctx context.Context, teamID uint64) (string, error) {
	var code string

	err := c.db.
		WithContext(ctx).
		Raw(`SELECT team_code FROM teams WHERE id = ?`, teamID).
		Scan(&code).
		Error

	return code, err
}

type ioiWorld struct {
	db     *gorm.DB
	signer *san_auth.Signer

	inventory *inventory_v1.Service
	selling   *selling_v1.Service
	accounts  *financial_account_v1.Service

	ordersC   sellingv1connect.OrderServiceClient
	takesC    inventoryv1connect.OrderTransactionServiceClient
	stockC    inventoryv1connect.InventoryServiceClient
	foundC    inventoryv1connect.FoundRequestServiceClient
	paymentsC liabilityv1connect.LiabilityPaymentServiceClient
	salesC    settlementv1connect.SettlementServiceClient
	importC   settlement_importerv1connect.SettlementImporterServiceClient
	analyticC inventoryv1connect.InventoryAnalyticServiceClient

	ledger *ioiLedger // every stock damage inventory posted to the ledger

	// The app's mux (every push route on it), and every event selling and liability published, oldest first; deliver()
	// pushes the new ones to the subscriptions that consume them, as the broker does.
	mux       *http.ServeMux
	events    []*eventsv1.Event
	delivered int

	product1, product2 uint64
	rack1, rack2       uint64
	shop1              uint64
}

func ioiSeed(t *testing.T) *ioiWorld {
	t.Helper()

	db := san_testdb.DB(t)
	w := &ioiWorld{db: db, ledger: &ioiLedger{}}
	send := func(_ context.Context, _ *role_basev1.Identity, event *eventsv1.Event) error {
		w.events = append(w.events, event)

		return nil
	}

	// The server first: liability asks financial_account for a payment's accounts, and the importer asks selling and
	// settlement, over the API under the caller's bearer — as wire_gen.go's clients do.
	w.mux = http.NewServeMux()
	server := httptest.NewServer(w.mux)
	t.Cleanup(server.Close)

	forward := connect.WithInterceptors(san_auth.ForwardBearer())

	products := product_v1.NewService(db, NewProductHistory(db), ioiTeamCodes{db: db}, NewProductStockNarrower(db), NewProductCategoryTree(db), nil)
	w.inventory = inventory_v1.NewService(db, w.ledger, nil, ioiSuppliers{}, nil, NewInventoryProductReader(products), nil, nil, NewInventoryReturnOrders(db), ioiPeople{})
	w.selling = selling_v1.NewService(db, NewStockPicker(w.inventory), send, NewProductCatalog(products), nil, runsEveryShop{}, nil,
		ioiFee{}, nil, nil, ioiNames{})
	w.accounts = financial_account_v1.NewService(db, nil, nil, nil)
	liability := liability_v1.NewService(db, send,
		NewLiabilityAccountChecker(financial_accountv1connect.NewFinancialAccountServiceClient(server.Client(), server.URL, forward),
			w.accounts), nil)
	settlement := settlement_v1.NewService(db, nil, nil, nil, NewSettlementOpenedMarker(w.selling), nil, nil)
	supplier := supplier_v1.NewService(db, nil, nil, NewSupplierGoodsReader(w.inventory, db), nil, nil)
	importer := settlement_importer_v1.NewService(db,
		NewImporterShopChecker(sellingv1connect.NewShopServiceClient(server.Client(), server.URL, forward)),
		NewImporterOrderFinder(sellingv1connect.NewOrderServiceClient(server.Client(), server.URL, forward)),
		ioiStatements{},
		NewImporterLedger(settlementv1connect.NewSettlementWriteServiceClient(server.Client(), server.URL, forward)))

	w.signer = san_auth.NewSigner("inventory-order-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(w.signer, ioiSeedRoles{}))

	inventory_service.NewRegister(w.mux, w.inventory, chain)()
	selling_service.NewRegister(w.mux, w.selling, selling_v1.NewAnalytic(db, nil), chain)()
	liability_service.NewRegister(w.mux, liability, chain)()
	financial_account_service.NewRegister(w.mux, w.accounts, chain)()
	settlement_service.NewRegister(w.mux, settlement, chain)()
	settlement_importer_service.NewRegister(w.mux, importer, chain)()
	supplier_service.NewRegister(w.mux, supplier, chain)()

	for _, team := range []team_service_models.Team{
		{ID: ioiSelling1, Type: "selling", Name: "Selling 1", TeamCode: "IOA"},
		{ID: ioiSelling2, Type: "selling", Name: "Selling 2", TeamCode: "IOB"},
		{ID: ioiWarehouse1, Type: "warehouse", Name: "Warehouse 1", TeamCode: "IOW"},
		{ID: ioiWarehouse2, Type: "warehouse", Name: "Warehouse 2", TeamCode: "IOX"},
	} {
		err := db.Create(&team).Error
		if err != nil {
			t.Fatalf("seed %s: %v", team.Name, err)
		}
	}

	w.ordersC = sellingv1connect.NewOrderServiceClient(server.Client(), server.URL)
	w.takesC = inventoryv1connect.NewOrderTransactionServiceClient(server.Client(), server.URL)
	w.stockC = inventoryv1connect.NewInventoryServiceClient(server.Client(), server.URL)
	w.foundC = inventoryv1connect.NewFoundRequestServiceClient(server.Client(), server.URL)
	w.paymentsC = liabilityv1connect.NewLiabilityPaymentServiceClient(server.Client(), server.URL)
	w.salesC = settlementv1connect.NewSettlementServiceClient(server.Client(), server.URL)
	w.importC = settlement_importerv1connect.NewSettlementImporterServiceClient(server.Client(), server.URL)
	w.analyticC = inventoryv1connect.NewInventoryAnalyticServiceClient(server.Client(), server.URL)

	w.product1 = insertCatalogue(t, db, ioiSelling1, "IOA-P1", "Product 1", false)
	w.product2 = insertCatalogue(t, db, ioiSelling2, "IOB-P2", "Product 2", false)

	err := db.Exec(`UPDATE products SET cross_markup_bps = 2000 WHERE id = ?`, w.product2).Error
	if err != nil {
		t.Fatalf("Product 2's markup: %v", err)
	}

	w.rack1 = rackAt(t, w.inventory, ioiWarehouse1, "IOI-R1")
	w.rack2 = rackAt(t, w.inventory, ioiWarehouse1, "IOI-R2")

	shop := selling_service_models.Shop{TeamID: ioiSelling1, Name: "Shop 1", ShopCode: "IOI-S1", Marketplace: "shopee"}

	err = db.Create(&shop).Error
	if err == nil {
		err = returnsTo(db, ioiSelling1, ioiWarehouse1)
	}

	if err != nil {
		t.Fatalf("seed Shop 1: %v", err)
	}

	w.shop1 = shop.ID

	return w
}

// ioiSuppliers is supplier_service for the seed: Supplier 1 is live.
type ioiSuppliers struct{}

func (ioiSuppliers) SupplierState(_ context.Context, _, supplierID uint64) (inventory_v1.SupplierState, error) {
	if supplierID == ioiSupplier1 {
		return inventory_v1.SupplierLive, nil
	}

	return inventory_v1.SupplierMissing, nil
}

func (ioiSuppliers) Stores(context.Context, uint64, []uint64) (map[uint64]inventory_v1.SupplierStore, error) {
	return map[uint64]inventory_v1.SupplierStore{}, nil
}

// ioiLedger is liability_service as inventory posts a stock damage to it: each post recorded — the warehouse's debt
// for a unit lost in its care.
type ioiLedger struct {
	posts []float64
}

func (l *ioiLedger) PostStockDamage(_ context.Context, _ *gorm.DB, _, _, _, _ uint64, amount float64, _ inventory_v1.StockDamageKind) error {
	l.posts = append(l.posts, amount)

	return nil
}

// ioiPeople is the by-id user read inventory names a person with (UserByIDs at the composition root): Warehouse 1's
// admin is Ani. Its other reads are never asked here.
type ioiPeople struct{}

func (ioiPeople) Store(context.Context, uint64, string, []byte) (string, error) { return "", nil }

func (ioiPeople) SupplierNames(context.Context, uint64, []uint64) (map[uint64]string, error) {
	return map[uint64]string{}, nil
}

func (ioiPeople) StoreNames(context.Context, uint64, []uint64) (map[uint64]string, error) {
	return map[uint64]string{}, nil
}

func (ioiPeople) TeamNames(context.Context, []uint64) (map[uint64]string, error) {
	return map[uint64]string{}, nil
}

func (ioiPeople) ChannelNames(context.Context, []uint64) (map[uint64]string, error) {
	return map[uint64]string{}, nil
}

func (ioiPeople) UserNames(_ context.Context, ids []uint64) (map[uint64]string, error) {
	out := map[uint64]string{}
	for _, id := range ids {
		if id == ioiPerson(ioiWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_ADMIN) {
			out[id] = "Ani"
		}
	}

	return out, nil
}

// ioiFee is warehouse_service's fee for Warehouse 1 in the cases: "Warehouse 1 fee Rp 1.000".
type ioiFee struct{}

func (ioiFee) Price(context.Context, uint64, uint64, float64) (float64, error) { return 1_000, nil }

// deliver pushes every event published since the last delivery to the subscriptions that consume it — liability's
// ledger, inventory's release and its returns on the way, settlement's order account, the supplier's Penjualan fold and
// the financial accounts' team payment — through the app's own push routes.
func (w *ioiWorld) deliver(t *testing.T) {
	t.Helper()

	for _, event := range w.events[w.delivered:] {
		var subs []string

		switch {
		case event.GetOrderPlaced() != nil:
			subs = []string{liability_service.OrderPlacedSubscription, settlement_service.OrderPlacedSubscription,
				supplier_service.SalesPlacedSubscription}
		case event.GetOrderCancelled() != nil:
			subs = []string{liability_service.OrderCancelledSubscription, inventory_service.InventoryOrderCancelledSubscription,
				settlement_service.OrderCancelledSubscription, supplier_service.SalesCancelledSubscription}
		case event.GetOrderReturnAccepted() != nil:
			subs = []string{liability_service.OrderReturnAcceptedSubscription,
				inventory_service.InventoryOrderReturnAcceptedSubscription}
		case event.GetOrderStatusChanged() != nil:
			// Inventory's returns on the way: a move into return marks one, return → lost ends it, the rest ACK.
			subs = []string{inventory_service.InventoryOrderMovedSubscription}
		case event.GetOrderShopChanged() != nil:
			subs = []string{settlement_service.OrderShopChangedSubscription}
		case event.GetLiabilityPaymentAccepted() != nil:
			subs = []string{financial_account_service.TeamPaymentSubscription}
		}

		if event.GetAggregateId() == "" {
			event.AggregateId = event.GetEventId()
		}

		data, err := protojson.Marshal(event)
		if err != nil {
			t.Fatalf("marshal %s: %v", event.GetEventId(), err)
		}

		for _, sub := range subs {
			body, err := json.Marshal(event_source.PushRequest{
				Subscription: "projects/p/subscriptions/" + sub,
				Message:      event_source.PushMessage{Data: data, MessageID: sub + "-" + event.GetEventId()},
			})
			if err != nil {
				t.Fatalf("marshal the push: %v", err)
			}

			rec := httptest.NewRecorder()
			w.mux.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/event/"+sub+"/push", strings.NewReader(string(body))))

			if rec.Code/100 != 2 {
				t.Fatalf("push %s to %s = %d %q, want an ACK", event.GetEventId(), sub, rec.Code, rec.Body.String())
			}
		}
	}

	w.delivered = len(w.events)
}

// owes is what `debtor` owes `creditor` on the ledger — the creditor's balance toward the debtor (0 when none).
func (w *ioiWorld) owes(t *testing.T, debtor, creditor uint64) float64 {
	t.Helper()

	var balance float64

	err := w.db.Raw(`SELECT COALESCE(SUM(balance), 0) FROM liability_balances WHERE team_id = ? AND counterparty_id = ?`,
		creditor, debtor).Scan(&balance).Error
	if err != nil {
		t.Fatalf("read the ledger: %v", err)
	}

	return balance
}

// ioiNames is the team names a refusal names.
type ioiNames struct{}

func (ioiNames) TeamNames(_ context.Context, ids []uint64) (map[uint64]string, error) {
	names := map[uint64]string{ioiSelling1: "Selling 1", ioiSelling2: "Selling 2", ioiWarehouse1: "Warehouse 1", ioiWarehouse2: "Warehouse 2"}
	out := map[uint64]string{}

	for _, id := range ids {
		if name, ok := names[id]; ok {
			out[id] = name
		}
	}

	return out, nil
}

func ioiEach(t *testing.T, team uint64, roles []role_basev1.Role, run func(t *testing.T, w *ioiWorld, who ioiCaller)) {
	t.Helper()

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			w := ioiSeed(t)
			run(t, w, ioiCaller{name: role.String(), team: team, person: ioiPerson(team, role), role: role})
		})
	}
}

func ioiAs[T any](t *testing.T, w *ioiWorld, person uint64, msg *T) *connect.Request[T] {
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

// ioiInProcess is a context as the interceptor leaves it for the person — for the given's setup.
func ioiInProcess(who ioiCaller) context.Context {
	ctx := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: who.person})

	return san_auth.WithCallerRole(ctx, who.role)
}

// ── the given's setup ──────────────────────────────────────────────────────────────────────────────────────────────

// ioiLine is one restock line: `count` units of `product` at `unit` each onto `rack`, expiring `expires` (or never).
type ioiLine struct {
	product uint64
	count   int64
	unit    float64
	rack    uint64
	expires string
}

// restock is `team`'s goods received into Warehouse 1 from Supplier 1, one batch per line.
func (w *ioiWorld) restock(t *testing.T, team uint64, lines ...ioiLine) {
	t.Helper()

	req := &inventoryv1.RestockRequestCreateRequest{TeamId: team, WarehouseId: ioiWarehouse1, FinanceAccountId: 1}
	for _, l := range lines {
		req.Items = append(req.Items, &inventoryv1.RestockRequestItem{
			ProductId: l.product, ProductCode: fmt.Sprintf("LINE-%d", l.product), Name: "Barang", Count: l.count,
			Total: float64(l.count) * l.unit, SupplierId: ioiSupplier1,
		})
	}

	created, err := w.inventory.RestockRequestCreate(context.Background(), connect.NewRequest(req))
	if err != nil {
		t.Fatalf("restock create: %v", err)
	}

	accept := &inventoryv1.RestockRequestAcceptRequest{TeamId: ioiWarehouse1, RequestId: created.Msg.GetRequest().GetId()}
	for i, item := range created.Msg.GetRequest().GetItems() {
		accept.Lines = append(accept.Lines, &inventoryv1.RestockRequestReceivedLine{
			ItemId: item.GetId(), ReceivedCount: lines[i].count, ExpiresOn: lines[i].expires,
			Placements: []*inventoryv1.RestockPlacement{spot(lines[i].rack, lines[i].count)},
		})
	}

	_, err = w.inventory.RestockRequestAccept(context.Background(), connect.NewRequest(accept))
	if err != nil {
		t.Fatalf("restock accept: %v", err)
	}
}

// returnMap is Selling 1's map of Product 2 back to Product 1.
func (w *ioiWorld) returnMap(t *testing.T) {
	t.Helper()

	now := time.Now()

	err := w.db.Create(&selling_service_models.ProductReturnMap{
		TeamID: ioiSelling1, SharedProductID: w.product2, OwnProductID: w.product1, CreatedAt: now, UpdatedAt: now,
	}).Error
	if err != nil {
		t.Fatalf("seed the return map: %v", err)
	}
}

func (w *ioiWorld) orderReq(product uint64, qty uint32) *sellingv1.OrderCreateRequest {
	return &sellingv1.OrderCreateRequest{
		ShipmentChannelId:  testShipmentChannelID,
		IdempotencyKey:     newOrderKey(),
		OrderExternalRefId: "IOI-" + newOrderKey(),
		TeamId:             ioiSelling1, ShopId: w.shop1, WarehouseId: ioiWarehouse1, CustomerName: "Budi",
		PlatformCreatedAtUnix: 1_790_000_000, PlatformTotal: 100_000, Note: "tolong bungkus rapi",
		Items: []*sellingv1.OrderItem{{ProductId: product, ProductCode: fmt.Sprintf("ITEM-%d", product), Name: "Barang", Quantity: qty}},
	}
}

// place is an order made earlier in the story, by Selling 1's owner.
func (w *ioiWorld) place(t *testing.T, product uint64, qty uint32) *sellingv1.Order {
	t.Helper()

	res, err := w.selling.OrderCreate(ioiInProcess(ioiOwnerOf(ioiSelling1)), connect.NewRequest(w.orderReq(product, qty)))
	if err != nil {
		t.Fatalf("place: %v", err)
	}

	return res.Msg.GetOrder()
}

// walk moves the order, each move by the end that makes it.
func (w *ioiWorld) walk(t *testing.T, orderID uint64, path ...sellingv1.OrderStatus) {
	t.Helper()

	for _, to := range path {
		who := ioiOwnerOf(ioiSelling1)

		switch to {
		case sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, sellingv1.OrderStatus_ORDER_STATUS_PACKED, sellingv1.OrderStatus_ORDER_STATUS_SHIPPING:
			who = ioiOwnerOf(ioiWarehouse1)
		}

		res, err := w.selling.OrderStatusChange(ioiInProcess(who), connect.NewRequest(&sellingv1.OrderStatusChangeRequest{
			TeamId: who.team, OrderIds: []uint64{orderID}, To: to,
		}))
		if err != nil || !res.Msg.GetResults()[0].GetMoved() {
			t.Fatalf("walk order %d → %v: %v %v", orderID, to, err, res.Msg.GetResults())
		}
	}
}

var ioiToReturn = []sellingv1.OrderStatus{
	sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, sellingv1.OrderStatus_ORDER_STATUS_PACKED,
	sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, sellingv1.OrderStatus_ORDER_STATUS_SHIPPED, sellingv1.OrderStatus_ORDER_STATUS_RETURN,
}

// takeOf is the transaction the order's take is filed under.
func (w *ioiWorld) takeOf(t *testing.T, orderID uint64) uint64 {
	t.Helper()

	var tx uint64

	err := w.db.Raw(`SELECT transaction_id FROM orders WHERE id = ?`, orderID).Scan(&tx).Error
	if err != nil || tx == 0 {
		t.Fatalf("order %d's take: %d, %v", orderID, tx, err)
	}

	return tx
}

// opname starts a count of Rack 1 in Warehouse 1, by its admin.
func (w *ioiWorld) opname(t *testing.T) *inventoryv1.OpnameSession {
	t.Helper()

	admin := ioiCaller{team: ioiWarehouse1, person: ioiPerson(ioiWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_ADMIN), role: role_basev1.Role_ROLE_WAREHOUSE_ADMIN}

	res, err := w.inventory.OpnameSessionCreate(ioiInProcess(admin), connect.NewRequest(&inventoryv1.OpnameSessionCreateRequest{
		TeamId: ioiWarehouse1, Plan: inventoryv1.OpnamePlan_OPNAME_PLAN_PLACEMENT, FilterPlacementId: w.rack1,
	}))
	if err != nil {
		t.Fatalf("start the count of Rack 1: %v", err)
	}

	return res.Msg.GetSession()
}

// ── the reads a then makes: inventory's own tables ─────────────────────────────────────────────────────────────────

// ready is `team`'s ready stock of `product` in Warehouse 1 — the sum of its batches.
func (w *ioiWorld) ready(t *testing.T, team, product uint64) int64 {
	t.Helper()

	var n int64

	err := w.db.Raw(`SELECT COALESCE(SUM(stock_count), 0) FROM batches WHERE warehouse_id = ? AND team_id = ? AND product_id = ?`,
		ioiWarehouse1, team, product).Scan(&n).Error
	if err != nil {
		t.Fatalf("read the batches: %v", err)
	}

	return n
}

// onRack is the units of `product` on `rack`.
func (w *ioiWorld) onRack(t *testing.T, rack, product uint64) int64 {
	t.Helper()

	var n int64

	err := w.db.Raw(`SELECT COALESCE(SUM(stock_count), 0) FROM product_placements WHERE placement_id = ? AND product_id = ?`,
		rack, product).Scan(&n).Error
	if err != nil {
		t.Fatalf("read the placements: %v", err)
	}

	return n
}

// onTheList is whether Warehouse 1's product list lists `product`, and its units on hand there
// (a-warehouses-product-list-is-its-links) — inventory's WarehouseStockList through the real product reader, nothing
// typed, as Warehouse 1's staff read it.
func (w *ioiWorld) onTheList(t *testing.T, product uint64) (bool, int64) {
	t.Helper()

	staff := ioiCaller{team: ioiWarehouse1, person: ioiPerson(ioiWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_STAFF), role: role_basev1.Role_ROLE_WAREHOUSE_STAFF}

	res, err := w.inventory.WarehouseStockList(ioiInProcess(staff), connect.NewRequest(&inventoryv1.WarehouseStockListRequest{
		WarehouseId: ioiWarehouse1,
		Page:        &commonv1.CommonPagination{Page: 1, Limit: 100},
	}))
	if err != nil {
		t.Fatalf("Warehouse 1's product list: %v", err)
	}

	if !slices.Contains(res.Msg.GetIds(), product) {
		return false, 0
	}

	for _, item := range res.Msg.GetItems() {
		if level, ok := item.GetStock().GetMapData()[product]; ok {
			return true, level.GetOnHand()
		}
	}

	t.Fatalf("Warehouse 1's product list lists %d with no stock slice", product)

	return true, 0
}

// history is the product's history rows a transaction wrote — the batch log StockHistory reads — as (change count) per
// row.
func (w *ioiWorld) history(t *testing.T, product, transaction uint64) []int64 {
	t.Helper()

	var changes []int64

	err := w.db.Raw(`SELECT l.change_count FROM batch_logs l JOIN batches b ON b.id = l.batch_id
		WHERE b.product_id = ? AND (l.transaction_id = ? OR ? = 0) ORDER BY l.id`, product, transaction, transaction).Scan(&changes).Error
	if err != nil {
		t.Fatalf("read the batch log: %v", err)
	}

	return changes
}

func ioiSum(xs []int64) int64 {
	var s int64
	for _, x := range xs {
		s += x
	}

	return s
}

// ── create ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// 3 (and 8) · selling:all creates an order of Product 1, 1 unit, from Warehouse 1 → ready stock of 1 product decreases at
// 1 warehouse · recorded in product history. 8 is the same create from a draft.
func TestInventoryOrderAcceptance_3_TheCreateTakesTheStockAndWritesTheHistory(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.ioiCreateTakes(t, who, w.orderReq(w.product1, 1))
	})
}

func TestInventoryOrderAcceptance_8_TheCreateFromADraftTakesTheStockAndWritesTheHistory(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		pushed, err := w.selling.OrderDraftPush(ioiInProcess(who), connect.NewRequest(&sellingv1.OrderDraftPushRequest{
			TeamId: ioiSelling1, Source: "scraper-app", ExternalId: "SHP-IOI-8", CustomerName: "Budi",
			Address: &sellingv1.OrderAddress{ProvinsiName: "Jawa Barat", AddressLine: "Jl. Merdeka 1"},
			Items:   []*sellingv1.OrderDraftItem{{ExternalSku: "MP-1", ExternalName: "Kaos", Quantity: 1, UnitPrice: 50_000}},
		}))
		if err != nil {
			t.Fatalf("push the draft: %v", err)
		}

		req := w.orderReq(w.product1, 1)
		req.OrderDraftId = pushed.Msg.GetDraft().GetId()

		w.ioiCreateTakes(t, who, req)

		var left int64

		err = w.db.Model(&selling_service_models.OrderDraft{}).Where("id = ?", req.GetOrderDraftId()).Count(&left).Error
		if err != nil || left != 0 {
			t.Fatalf("the draft is still there (%d, %v)", left, err)
		}
	})
}

func (w *ioiWorld) ioiCreateTakes(t *testing.T, who ioiCaller, req *sellingv1.OrderCreateRequest) {
	t.Helper()

	w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})

	res, err := w.ordersC.OrderCreate(context.Background(), ioiAs(t, w, who.person, req))
	if err != nil {
		t.Fatalf("%s's OrderCreate: %v", who.name, err)
	}

	if got := w.ready(t, ioiSelling1, w.product1); got != 4 {
		t.Fatalf("Product 1's ready stock at Warehouse 1 = %d, want 4 (5 less the 1 ordered)", got)
	}

	if rows := w.history(t, w.product1, w.takeOf(t, res.Msg.GetOrder().GetId())); ioiSum(rows) != -1 {
		t.Fatalf("Product 1's history rows of the order = %v, want the 1 unit taken", rows)
	}
}

// 5 · selling:all creates an order of Product 2 of Selling 2 (cross, return map chosen), 1 unit → ready stock of 1
// product decreases at 1 warehouse · cross team's ready stock decreases · recorded in product history.
func TestInventoryOrderAcceptance_5_ACrossCreateTakesTheLendersStock(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling2, ioiLine{product: w.product2, count: 5, unit: 10_000, rack: w.rack1})
		w.returnMap(t)

		res, err := w.ordersC.OrderCreate(context.Background(), ioiAs(t, w, who.person, w.orderReq(w.product2, 1)))
		if err != nil {
			t.Fatalf("%s's OrderCreate: %v", who.name, err)
		}

		if got := w.ready(t, ioiSelling2, w.product2); got != 4 {
			t.Fatalf("Selling 2's ready stock of Product 2 = %d, want 4", got)
		}

		if rows := w.history(t, w.product2, w.takeOf(t, res.Msg.GetOrder().GetId())); ioiSum(rows) != -1 {
			t.Fatalf("Product 2's history rows of the order = %v, want the 1 unit taken", rows)
		}
	})
}

// 22 · selling:all creates an order of Product 1 with less ready stock than ordered → order refused.
func TestInventoryOrderAcceptance_22_TooLittleStockRefusesTheOrder(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 2, unit: 10_000, rack: w.rack1})

		_, err := w.ordersC.OrderCreate(context.Background(), ioiAs(t, w, who.person, w.orderReq(w.product1, 3)))
		if err == nil || connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("%s's order of 3 from 2: %v, want refused by the stock", who.name, err)
		}

		var n int64

		err = w.db.Model(&selling_service_models.Order{}).Where("team_id = ?", ioiSelling1).Count(&n).Error
		if err != nil || n != 0 || w.ready(t, ioiSelling1, w.product1) != 2 {
			t.Fatalf("%d orders stored, %d ready — want none stored, the 2 untouched", n, w.ready(t, ioiSelling1, w.product1))
		}
	})
}

// ── cancel ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// 31 · selling:all cancels a pending order of Product 1 while an opname runs on its rack Rack 1 → cancel refused ·
// message names opname, who started it and when.
func TestInventoryOrderAcceptance_31_ACountOnTheRackRefusesTheCancel(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})
		order := w.place(t, w.product1, 1)
		session := w.opname(t)

		_, err := w.ordersC.OrderCancel(context.Background(), ioiAs(t, w, who.person, &sellingv1.OrderCancelRequest{
			TeamId: ioiSelling1, OrderId: order.GetId(),
		}))
		if err == nil || connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("%s's cancel under the count: %v, want refused", who.name, err)
		}

		// The count by its number, who started it (Warehouse 1's admin, Ani) and when.
		msg := err.Error()
		started := time.Unix(session.GetCreatedAtUnix(), 0).In(time.FixedZone("WIB", 7*60*60)).Format("2006-01-02 15:04")
		for _, want := range []string{
			fmt.Sprintf("count #%d", session.GetId()),
			"started by Ani",
			"at " + started,
		} {
			if !strings.Contains(msg, want) {
				t.Fatalf("message %q — want it to say %q", msg, want)
			}
		}

		var status string

		_ = w.db.Raw(`SELECT status FROM orders WHERE id = ?`, order.GetId()).Scan(&status).Error
		if status != "pending" {
			t.Fatalf("status %q after the refused cancel, want pending", status)
		}
	})
}

// ── pick ───────────────────────────────────────────────────────────────────────────────────────────────────────────

// 66 · warehouse:all opens the pick page of a processed order of Product 1 taken from 2 racks → pick page shows 2 racks
// with quantity of each.
func TestInventoryOrderAcceptance_66_ThePickPageNamesBothRacks(t *testing.T) {
	ioiEach(t, ioiWarehouse1, ioiWarehouseAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 2, unit: 10_000, rack: w.rack1})
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 2, unit: 10_000, rack: w.rack2})

		order := w.place(t, w.product1, 3)
		w.walk(t, order.GetId(), sellingv1.OrderStatus_ORDER_STATUS_PROCESSED)

		res, err := w.stockC.StockPickLocations(context.Background(), ioiAs(t, w, who.person, &inventoryv1.StockPickLocationsRequest{
			WarehouseId: ioiWarehouse1, TransactionId: w.takeOf(t, order.GetId()),
		}))
		if err != nil {
			t.Fatalf("%s's StockPickLocations: %v", who.name, err)
		}

		got := map[uint64]int64{}
		for _, l := range res.Msg.GetLocations() {
			got[l.GetRackId()] += l.GetQuantity()
		}

		if len(got) != 2 || got[w.rack1]+got[w.rack2] != 3 || got[w.rack1] == 0 || got[w.rack2] == 0 {
			t.Fatalf("the pick page names %v, want Rack 1 and Rack 2 with the 3 units between them", got)
		}
	})
}

// ── return: OrderTransactionReturn ─────────────────────────────────────────────────────────────────────────────────

// returned is an order of `qty` of `product` walked to return; answers the order and its take.
func (w *ioiWorld) returned(t *testing.T, product uint64, qty uint32) (*sellingv1.Order, uint64) {
	t.Helper()

	order := w.place(t, product, qty)
	w.walk(t, order.GetId(), ioiToReturn...)

	return order, w.takeOf(t, order.GetId())
}

// putBack is OrderTransactionReturn as the person: the return warehouse's units back, as the accept sends them.
func (w *ioiWorld) putBack(t *testing.T, who ioiCaller, take uint64, lines ...*inventoryv1.OrderTransactionReturnLine) (*inventoryv1.OrderTransactionReturnResponse, error) {
	t.Helper()

	res, err := w.takesC.OrderTransactionReturn(context.Background(), ioiAs(t, w, who.person, &inventoryv1.OrderTransactionReturnRequest{
		TeamId: who.team, SellingTeamId: ioiSelling1, TakeTransactionId: take, Lines: lines, Description: "retur",
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg, nil
}

func ioiBack(product uint64, sound, broken, missing int64, rack uint64) *inventoryv1.OrderTransactionReturnLine {
	line := &inventoryv1.OrderTransactionReturnLine{ProductId: product, ReturnProductId: product, Sound: sound, Broken: broken, Missing: missing}
	if sound > 0 {
		line.Placements = []*inventoryv1.OrderTransactionReturnPlacement{{PlacementId: rack, Quantity: sound}}
	}

	return line
}

// 110 · warehouse:all puts back a return of 2 units of Product 1, all returned, onto Rack 1 → ready stock of 1 product
// increases at return warehouse · stock on 1 rack increases · recorded in product history · (return.md 10, its copy)
// Product 1 listed on Warehouse 1's product list, its on hand up by 2 (a-warehouses-product-list-is-its-links).
func TestInventoryOrderAcceptance_110_TheReturnIsBackOnTheShelf(t *testing.T) {
	ioiEach(t, ioiWarehouse1, ioiWarehouseAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})
		_, take := w.returned(t, w.product1, 2)

		_, before := w.onTheList(t, w.product1)

		res, err := w.putBack(t, who, take, ioiBack(w.product1, 2, 0, 0, w.rack1))
		if err != nil {
			t.Fatalf("%s's OrderTransactionReturn: %v", who.name, err)
		}

		if got := w.ready(t, ioiSelling1, w.product1); got != 5 {
			t.Fatalf("ready stock %d, want 5 again (3 + the 2 back)", got)
		}

		if got := w.onRack(t, w.rack1, w.product1); got != 5 {
			t.Fatalf("Rack 1 holds %d, want 5 again", got)
		}

		if rows := w.history(t, w.product1, res.GetTransactionId()); ioiSum(rows) != 2 {
			t.Fatalf("the return's history rows %v, want the 2 units in", rows)
		}

		if listed, after := w.onTheList(t, w.product1); !listed || after != before+2 {
			t.Fatalf("Warehouse 1's product list: Product 1 listed %v with %d on hand, want listed, %d + 2", listed, after, before)
		}
	})
}

// 112 · warehouse:all puts back a return of 3 units, 1 broken (thrown away), 1 missing → ready stock increases by good
// items only · broken items thrown away · missing items recorded.
func TestInventoryOrderAcceptance_112_OnlyTheGoodUnitsComeBack(t *testing.T) {
	ioiEach(t, ioiWarehouse1, ioiWarehouseAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})
		_, take := w.returned(t, w.product1, 3)

		res, err := w.putBack(t, who, take, ioiBack(w.product1, 1, 1, 1, w.rack1))
		if err != nil {
			t.Fatalf("%s's OrderTransactionReturn: %v", who.name, err)
		}

		if got := w.ready(t, ioiSelling1, w.product1); got != 3 {
			t.Fatalf("ready stock %d, want 3 (2 left + the 1 good unit)", got)
		}

		kinds := map[inventoryv1.OrderTransactionReturnProblemType]int64{}
		for _, p := range res.GetProblems() {
			kinds[p.GetType()] += p.GetCount()
		}

		if kinds[inventoryv1.OrderTransactionReturnProblemType_ORDER_TRANSACTION_RETURN_PROBLEM_TYPE_BROKEN] != 1 ||
			kinds[inventoryv1.OrderTransactionReturnProblemType_ORDER_TRANSACTION_RETURN_PROBLEM_TYPE_MISSING] != 1 {
			t.Fatalf("problems %v — want 1 broken thrown away and 1 missing recorded", res.GetProblems())
		}
	})
}

// 116 · warehouse:all puts back a return of Product 2 of Selling 2 (cross, mapped to Product 1) → ready stock of mapped
// own product increases · (return.md 16, its copy) mapped own product listed on Warehouse 1's product list — the accept
// links the product the units come back as (a-warehouses-product-list-is-its-links).
func TestInventoryOrderAcceptance_116_ABorrowedLineComesBackAsTheMappedProduct(t *testing.T) {
	ioiEach(t, ioiWarehouse1, ioiWarehouseAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling2, ioiLine{product: w.product2, count: 5, unit: 10_000, rack: w.rack1})
		w.returnMap(t)
		_, take := w.returned(t, w.product2, 1)

		if listed, _ := w.onTheList(t, w.product1); listed {
			t.Fatal("the given: Product 1 already on Warehouse 1's product list before the return")
		}

		line := ioiBack(w.product2, 1, 0, 0, w.rack1)
		line.ReturnProductId, line.MarkupRate = w.product1, 0.2

		_, err := w.putBack(t, who, take, line)
		if err != nil {
			t.Fatalf("%s's OrderTransactionReturn: %v", who.name, err)
		}

		if got := w.ready(t, ioiSelling1, w.product1); got != 1 {
			t.Fatalf("Selling 1's ready stock of Product 1 = %d, want the 1 unit back as its own product", got)
		}

		if listed, onHand := w.onTheList(t, w.product1); !listed || onHand != 1 {
			t.Fatalf("Warehouse 1's product list: Product 1 listed %v with %d on hand, want listed with the 1 unit", listed, onHand)
		}
	})
}

// 120 · warehouse:all puts back 3 units of Product 1 taken 2 from a Rp 10.000 batch and 1 from a Rp 12.000 batch, all
// returned → 2 batches made, each with its price, expiry and supplier · returned value Rp 32.000, the order's cost.
func TestInventoryOrderAcceptance_120_ABatchPerBatchTheTakeDrew(t *testing.T) {
	ioiEach(t, ioiWarehouse1, ioiWarehouseAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 2, unit: 10_000, rack: w.rack1, expires: "2027-03-01"})
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 1, unit: 12_000, rack: w.rack1, expires: "2027-06-01"})
		_, take := w.returned(t, w.product1, 3)

		res, err := w.putBack(t, who, take, ioiBack(w.product1, 3, 0, 0, w.rack1))
		if err != nil {
			t.Fatalf("%s's OrderTransactionReturn: %v", who.name, err)
		}

		var made []struct {
			PriceUnit  float64
			StockCount int64
			SupplierID uint64
			ExpiredAt  *time.Time
		}

		err = w.db.Raw(`SELECT price_unit, stock_count, supplier_id, expired_at FROM batches WHERE transaction_id = ? ORDER BY price_unit`,
			res.GetTransactionId()).Scan(&made).Error
		if err != nil || len(made) != 2 {
			t.Fatalf("the return made %d batches (%v), want 2", len(made), err)
		}

		if made[0].PriceUnit != 10_000 || made[0].StockCount != 2 || made[1].PriceUnit != 12_000 || made[1].StockCount != 1 {
			t.Fatalf("batches %+v — want 2 at Rp 10.000 and 1 at Rp 12.000", made)
		}

		for i, want := range []string{"2027-03-01", "2027-06-01"} {
			if made[i].SupplierID != ioiSupplier1 || made[i].ExpiredAt == nil || made[i].ExpiredAt.Format(time.DateOnly) != want {
				t.Fatalf("batch %d = %+v — want Supplier 1 and expiry %s, as the batch it came from", i, made[i], want)
			}
		}

		if value := made[0].PriceUnit*float64(made[0].StockCount) + made[1].PriceUnit*float64(made[1].StockCount); value != 32_000 {
			t.Fatalf("returned value %v, want Rp 32.000", value)
		}
	})
}

// 121 · warehouse:all puts back Product 2 of Selling 2 (cross, mapped to Product 1), borrowed at 20 % markup (Rp 10.000
// + 20 % = Rp 12.000) → made at the price the team paid, markup included · the lender's batches untouched.
func TestInventoryOrderAcceptance_121_ABorrowedLineIsMadeAtThePricePaid(t *testing.T) {
	ioiEach(t, ioiWarehouse1, ioiWarehouseAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling2, ioiLine{product: w.product2, count: 5, unit: 10_000, rack: w.rack1})
		w.returnMap(t)
		_, take := w.returned(t, w.product2, 1)
		lender := w.ready(t, ioiSelling2, w.product2)

		line := ioiBack(w.product2, 1, 0, 0, w.rack1)
		line.ReturnProductId, line.MarkupRate = w.product1, 0.2

		res, err := w.putBack(t, who, take, line)
		if err != nil {
			t.Fatalf("%s's OrderTransactionReturn: %v", who.name, err)
		}

		var price float64

		err = w.db.Raw(`SELECT price_unit FROM batches WHERE transaction_id = ? AND product_id = ? AND team_id = ?`,
			res.GetTransactionId(), w.product1, ioiSelling1).Scan(&price).Error
		if err != nil || price != 12_000 {
			t.Fatalf("Product 1 made back at %v (%v), want Rp 12.000 — the price paid, markup included", price, err)
		}

		if got := w.ready(t, ioiSelling2, w.product2); got != lender {
			t.Fatalf("Selling 2's Product 2 went %d → %d, want untouched", lender, got)
		}
	})
}

// 122 · warehouse:all puts back 3 units from 2 batches with 1 missing and 1 broken → broken and missing taken off the
// newest batches, newest first · missing and broken borne by the selling team, not the warehouse's debt · not counted in
// lost stock.
func TestInventoryOrderAcceptance_122_TheLossesComeOffTheNewestBatch(t *testing.T) {
	ioiEach(t, ioiWarehouse1, ioiWarehouseAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 2, unit: 10_000, rack: w.rack1})
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 1, unit: 12_000, rack: w.rack1})
		_, take := w.returned(t, w.product1, 3)

		res, err := w.putBack(t, who, take, ioiBack(w.product1, 1, 1, 1, w.rack1))
		if err != nil {
			t.Fatalf("%s's OrderTransactionReturn: %v", who.name, err)
		}

		// The 1 sound unit comes back on the OLDEST batch's price: the 2 lost ones came off the newest (Rp 12.000), then
		// the next newest (Rp 10.000).
		var made []float64

		err = w.db.Raw(`SELECT price_unit FROM batches WHERE transaction_id = ? AND stock_count > 0`, res.GetTransactionId()).Scan(&made).Error
		if err != nil || len(made) != 1 || made[0] != 10_000 {
			t.Fatalf("the sound unit came back as %v (%v), want one Rp 10.000 unit — the losses off the newest first", made, err)
		}

		var total float64
		for _, p := range res.GetProblems() {
			total += p.GetTotal()
		}

		if total != 22_000 {
			t.Fatalf("the losses are valued %v, want Rp 22.000 (the Rp 12.000 unit, then a Rp 10.000 one)", total)
		}

		var lost int64

		err = w.db.Raw(`SELECT count(*) FROM inventory_lost_daily_reports`).Scan(&lost).Error
		if err != nil || lost != 0 {
			t.Fatalf("%d lost-stock rows (%v), want none — a return's loss is the selling team's, not lost stock", lost, err)
		}

		if len(w.ledger.posts) != 0 {
			t.Fatalf("inventory posted %v to the ledger as the warehouse's damage, want nothing — the loss is the selling team's", w.ledger.posts)
		}
	})
}

// ── return: OrderReturnAccept ──────────────────────────────────────────────────────────────────────────────────────

// 119 · warehouse:all accepts a return of Product 1 onto Rack 1 while an opname runs on it → accept refused · message
// names opname.
func TestInventoryOrderAcceptance_119_ACountOnTheChosenRackRefusesTheAccept(t *testing.T) {
	ioiEach(t, ioiWarehouse1, ioiWarehouseAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})
		order, _ := w.returned(t, w.product1, 1)
		session := w.opname(t)

		lines := []*sellingv1.OrderReturnAcceptLine{{
			OrderItemId: order.GetItems()[0].GetId(),
			Placements:  []*sellingv1.OrderReturnPlacement{{RackId: w.rack1, Quantity: 1}},
		}}

		_, err := w.ordersC.OrderReturnAccept(context.Background(), ioiAs(t, w, who.person, &sellingv1.OrderReturnAcceptRequest{
			TeamId: ioiWarehouse1, OrderId: order.GetId(), Lines: lines,
		}))
		if err == nil || connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("%s's accept under the count: %v, want refused", who.name, err)
		}

		if msg := err.Error(); !strings.Contains(msg, "count") || !strings.Contains(msg, fmt.Sprint(session.GetId())) {
			t.Fatalf("message %q — want it to name the count #%d", msg, session.GetId())
		}

		if got := w.ready(t, ioiSelling1, w.product1); got != 4 {
			t.Fatalf("ready stock %d after the refused accept, want 4 — nothing back", got)
		}
	})
}

// ── found ──────────────────────────────────────────────────────────────────────────────────────────────────────────

// 134 · warehouse:all reports a lost order's parcel found back at Warehouse 1, Product 1 onto Rack 1 → order stays lost.
func TestInventoryOrderAcceptance_134_AFoundParcelLeavesTheOrderLost(t *testing.T) {
	ioiEach(t, ioiWarehouse1, ioiWarehouseAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})
		order := w.place(t, w.product1, 1)
		w.walk(t, order.GetId(), sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, sellingv1.OrderStatus_ORDER_STATUS_PACKED,
			sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, sellingv1.OrderStatus_ORDER_STATUS_SHIPPED, sellingv1.OrderStatus_ORDER_STATUS_LOST)

		_, err := w.foundC.FoundRequestCreate(context.Background(), ioiAs(t, w, who.person, &inventoryv1.FoundRequestCreateRequest{
			TeamId: ioiWarehouse1, ProductId: w.product1, RackId: w.rack1, Quantity: 1, Note: "paket kembali", OrderId: order.GetId(),
		}))
		if err != nil {
			t.Fatalf("%s's FoundRequestCreate: %v", who.name, err)
		}

		var status string

		err = w.db.Raw(`SELECT status FROM orders WHERE id = ?`, order.GetId()).Scan(&status).Error
		if err != nil || status != "lost" {
			t.Fatalf("status %q (%v) after the found report, want lost", status, err)
		}
	})
}

// ── integration: the events selling publishes, through their real consumers ───────────────────────────────────────

// ioiDraftOrder is the order form's create over a draft pushed in for the person.
func (w *ioiWorld) ioiDraftOrder(t *testing.T, who ioiCaller, ref string) *sellingv1.OrderCreateRequest {
	t.Helper()

	pushed, err := w.selling.OrderDraftPush(ioiInProcess(who), connect.NewRequest(&sellingv1.OrderDraftPushRequest{
		TeamId: ioiSelling1, Source: "scraper-app", ExternalId: ref, CustomerName: "Budi",
		Address: &sellingv1.OrderAddress{ProvinsiName: "Jawa Barat", AddressLine: "Jl. Merdeka 1"},
		Items:   []*sellingv1.OrderDraftItem{{ExternalSku: "MP-1", ExternalName: "Kaos", Quantity: 1, UnitPrice: 50_000}},
	}))
	if err != nil {
		t.Fatalf("push the draft: %v", err)
	}

	req := w.orderReq(w.product1, 1)
	req.OrderDraftId = pushed.Msg.GetDraft().GetId()

	return req
}

// 4 (and 9) · selling:all creates an order of Product 1, Warehouse 1 fee Rp 1.000 → warehouse fee recorded in liability.
// 9 is the same create from a draft. (Sale, supplier: _4_TheSaleOpens… and _9_ADraftsOrderOpens….)
func TestInventoryOrderAcceptance_4_TheWarehouseFeeReachesTheLedger(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.ioiFeeReachesTheLedger(t, who, w.orderReq(w.product1, 1))
	})
}

func TestInventoryOrderAcceptance_9_TheWarehouseFeeOfADraftsOrderReachesTheLedger(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.ioiFeeReachesTheLedger(t, who, w.ioiDraftOrder(t, who, "SHP-IOI-9"))
	})
}

func (w *ioiWorld) ioiFeeReachesTheLedger(t *testing.T, who ioiCaller, req *sellingv1.OrderCreateRequest) {
	t.Helper()

	w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})

	_, err := w.ordersC.OrderCreate(context.Background(), ioiAs(t, w, who.person, req))
	if err != nil {
		t.Fatalf("%s's OrderCreate: %v", who.name, err)
	}

	w.deliver(t)

	if got := w.owes(t, ioiSelling1, ioiWarehouse1); got != 1_000 {
		t.Fatalf("Selling 1 owes Warehouse 1 %v, want the Rp 1.000 fee", got)
	}
}

// 6 · selling:all creates an order of Product 2 of Selling 2 (cross, Rp 12.000 with markup) → warehouse fee recorded in
// liability · product fee recorded in liability to cross team. (Sale, supplier: _6_ACrossOrdersSaleOpens….)
func TestInventoryOrderAcceptance_6_ACrossOrdersFeesReachTheLedger(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling2, ioiLine{product: w.product2, count: 5, unit: 10_000, rack: w.rack1})
		w.returnMap(t)

		_, err := w.ordersC.OrderCreate(context.Background(), ioiAs(t, w, who.person, w.orderReq(w.product2, 1)))
		if err != nil {
			t.Fatalf("%s's OrderCreate: %v", who.name, err)
		}

		w.deliver(t)

		if got := w.owes(t, ioiSelling1, ioiWarehouse1); got != 1_000 {
			t.Fatalf("Selling 1 owes Warehouse 1 %v, want the Rp 1.000 fee", got)
		}

		if got := w.owes(t, ioiSelling1, ioiSelling2); got != 12_000 {
			t.Fatalf("Selling 1 owes Selling 2 %v, want the Rp 12.000 product fee", got)
		}
	})
}

// 25 · selling:all cancels a pending order of Product 1 (1 unit, Rack 1, fee Rp 1.000) → ready stock of 1 product
// increases at 1 warehouse · stock on 1 rack increases · recorded in product history · warehouse fee reversed in
// liability. (Sale, supplier: _25_TheCancelCancelsTheSale….)
func TestInventoryOrderAcceptance_25_TheCancelGivesBackTheStockAndTheFee(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})
		order := w.place(t, w.product1, 1)
		w.deliver(t)

		before := w.history(t, w.product1, 0)

		_, err := w.ordersC.OrderCancel(context.Background(), ioiAs(t, w, who.person, &sellingv1.OrderCancelRequest{
			TeamId: ioiSelling1, OrderId: order.GetId(),
		}))
		if err != nil {
			t.Fatalf("%s's OrderCancel: %v", who.name, err)
		}

		w.deliver(t)

		if got := w.ready(t, ioiSelling1, w.product1); got != 5 {
			t.Fatalf("ready stock %d after the cancel, want all 5 back", got)
		}

		if got := w.onRack(t, w.rack1, w.product1); got != 5 {
			t.Fatalf("Rack 1 holds %d after the cancel, want 5", got)
		}

		if after := w.history(t, w.product1, 0); len(after) <= len(before) || after[len(after)-1] != 1 {
			t.Fatalf("Product 1's history %v → %v, want a row of the 1 unit back", before, after)
		}

		if got := w.owes(t, ioiSelling1, ioiWarehouse1); got != 0 {
			t.Fatalf("Selling 1 owes Warehouse 1 %v after the cancel, want the fee reversed to 0", got)
		}
	})
}

// 27 · selling:all cancels a pending order of Product 2 of Selling 2 (cross) → cross team's ready stock increases ·
// product fee reversed in liability to cross team.
func TestInventoryOrderAcceptance_27_ACrossCancelGivesTheLenderBackItsStockAndFee(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling2, ioiLine{product: w.product2, count: 5, unit: 10_000, rack: w.rack1})
		w.returnMap(t)
		order := w.place(t, w.product2, 1)
		w.deliver(t)

		_, err := w.ordersC.OrderCancel(context.Background(), ioiAs(t, w, who.person, &sellingv1.OrderCancelRequest{
			TeamId: ioiSelling1, OrderId: order.GetId(),
		}))
		if err != nil {
			t.Fatalf("%s's OrderCancel: %v", who.name, err)
		}

		w.deliver(t)

		if got := w.ready(t, ioiSelling2, w.product2); got != 5 {
			t.Fatalf("Selling 2's ready stock %d after the cancel, want all 5 back", got)
		}

		if got := w.owes(t, ioiSelling1, ioiSelling2); got != 0 {
			t.Fatalf("Selling 1 owes Selling 2 %v after the cancel, want the product fee reversed to 0", got)
		}
	})
}

// 117 · warehouse:all accepts a return of Product 1 onto Rack 1 with a courier charge Rp 10.000 and its note → courier
// charge recorded in liability to return warehouse.
func TestInventoryOrderAcceptance_117_TheCourierChargeReachesTheLedger(t *testing.T) {
	ioiEach(t, ioiWarehouse1, ioiWarehouseAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})
		order, _ := w.returned(t, w.product1, 1)
		w.deliver(t)
		fee := w.owes(t, ioiSelling1, ioiWarehouse1)

		_, err := w.ordersC.OrderReturnAccept(context.Background(), ioiAs(t, w, who.person, &sellingv1.OrderReturnAcceptRequest{
			TeamId: ioiWarehouse1, OrderId: order.GetId(), CourierCharge: 10_000, CourierChargeNote: "ongkir retur JNE",
			Lines: []*sellingv1.OrderReturnAcceptLine{{
				OrderItemId: order.GetItems()[0].GetId(),
				Placements:  []*sellingv1.OrderReturnPlacement{{RackId: w.rack1, Quantity: 1}},
			}},
		}))
		if err != nil {
			t.Fatalf("%s's OrderReturnAccept: %v", who.name, err)
		}

		w.deliver(t)

		if got := w.owes(t, ioiSelling1, ioiWarehouse1); got != fee+10_000 {
			t.Fatalf("Selling 1 owes Warehouse 1 %v after the accept, want %v + the Rp 10.000 courier charge", got, fee)
		}
	})
}

// ── the sale in settlement and Penjualan at the supplier (4, 6, 9, 25) ─────────────────────────────────────────────

// ioiStatements is document_service as the importer keeps a statement file: stored, a document id answered.
type ioiStatements struct{}

func (ioiStatements) StoreStatement(_ context.Context, _ uint64, name string, _ []byte) (string, error) {
	return "ioi-statement-" + name, nil
}

// sale is the order's account in settlement as `who` reads it — OrderSettlementDetail, the order page's panel.
func (w *ioiWorld) sale(t *testing.T, who ioiCaller, orderID uint64) *settlementv1.OrderSettlementDetailResponse {
	t.Helper()

	res, err := w.salesC.OrderSettlementDetail(context.Background(), ioiAs(t, w, who.person, &settlementv1.OrderSettlementDetailRequest{
		TeamId: ioiSelling1, OrderId: orderID,
	}))
	if err != nil {
		t.Fatalf("%s's OrderSettlementDetail of order %d: %v", who.name, orderID, err)
	}

	return res.Msg
}

// ioiEntries is the account's entries of one type, as their changes.
func ioiEntries(sale *settlementv1.OrderSettlementDetailResponse, kind settlementv1.SettlementType) []float64 {
	var changes []float64

	for _, entry := range sale.GetEntries() {
		if entry.GetSettlementType() == kind {
			changes = append(changes, entry.GetChange())
		}
	}

	return changes
}

// ioiSupplierSale is one supplier's Penjualan of the seed's products, summed over every day.
type ioiSupplierSale struct {
	SupplierID uint64
	Units      int64
	Value      float64
}

// atSuppliers is Penjualan as the supplier reports read it — supplier_sale_daily_reports, the sales fold's rows — per
// supplier, for the seed's two products.
func (w *ioiWorld) atSuppliers(t *testing.T) []ioiSupplierSale {
	t.Helper()

	var rows []ioiSupplierSale

	err := w.db.Raw(`SELECT supplier_id, SUM(sales_count) AS units, SUM(sales_value) AS value FROM supplier_sale_daily_reports
		WHERE product_id IN (?, ?) GROUP BY supplier_id ORDER BY supplier_id`, w.product1, w.product2).Scan(&rows).Error
	if err != nil {
		t.Fatalf("read Penjualan: %v", err)
	}

	return rows
}

// ioiSaleOpened asserts the then pair *sale recorded in order settlement · recorded at 1 supplier* for a placed order of
// 1 unit with the platform total Rp 100.000 on Shop 1, its unit drawn from a batch of Supplier 1.
func (w *ioiWorld) ioiSaleOpened(t *testing.T, who ioiCaller, orderID uint64) {
	t.Helper()

	sale := w.sale(t, who, orderID)
	if account := sale.GetSettlement(); !san_money.Equal(account.GetInitialTotal(), 100_000) || account.GetShopId() != w.shop1 {
		t.Fatalf("the order's account = %v, want the sale of Rp 100.000 opened on Shop 1 (%d)", account, w.shop1)
	}

	if got := ioiEntries(sale, settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL); len(got) != 1 || !san_money.Equal(got[0], -100_000) {
		t.Fatalf("the account's opening entries %v, want one of −Rp 100.000 (the platform owes the sale)", got)
	}

	if got := w.atSuppliers(t); len(got) != 1 || got[0].SupplierID != ioiSupplier1 || got[0].Units != 1 || !san_money.Equal(got[0].Value, 100_000) {
		t.Fatalf("Penjualan %+v, want Supplier 1 alone: 1 unit at Rp 100.000", got)
	}
}

// 4 (and 9) · selling:all creates an order of Product 1 (own, 1 unit Rp 10.000), Warehouse 1 fee Rp 1.000, Supplier 1 →
// sale recorded in order settlement · recorded at 1 supplier. 9 is the same create from a draft. The order's events
// reach settlement's and supplier_service's own push routes, as the broker delivers them.
func TestInventoryOrderAcceptance_4_TheSaleOpensInSettlementAndCountsAtTheSupplier(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})
		w.ioiCreateOpensTheSale(t, who, w.orderReq(w.product1, 1))
	})
}

func TestInventoryOrderAcceptance_9_ADraftsOrderOpensItsSaleAndCountsAtTheSupplier(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})
		w.ioiCreateOpensTheSale(t, who, w.ioiDraftOrder(t, who, "SHP-IOI-9S"))
	})
}

// 6 · selling:all creates an order of Product 2 of Selling 2 (cross, 1 unit Rp 12.000 with markup), Supplier 1 → sale
// recorded in order settlement · recorded at 1 supplier (the lender's batch, received from Supplier 1).
func TestInventoryOrderAcceptance_6_ACrossOrdersSaleOpensAndCountsAtTheSupplier(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling2, ioiLine{product: w.product2, count: 5, unit: 10_000, rack: w.rack1})
		w.returnMap(t)
		w.ioiCreateOpensTheSale(t, who, w.orderReq(w.product2, 1))
	})
}

func (w *ioiWorld) ioiCreateOpensTheSale(t *testing.T, who ioiCaller, req *sellingv1.OrderCreateRequest) {
	t.Helper()

	res, err := w.ordersC.OrderCreate(context.Background(), ioiAs(t, w, who.person, req))
	if err != nil {
		t.Fatalf("%s's OrderCreate: %v", who.name, err)
	}

	w.deliver(t)
	w.ioiSaleOpened(t, who, res.Msg.GetOrder().GetId())
}

// 25 · selling:all cancels a pending order of Product 1 (1 unit, fee Rp 1.000, Rack 1, Supplier 1) → sale cancelled in
// order settlement · cancel recorded at 1 supplier.
func TestInventoryOrderAcceptance_25_TheCancelCancelsTheSaleAndTakesItBackAtTheSupplier(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})
		order := w.place(t, w.product1, 1)
		w.deliver(t)
		w.ioiSaleOpened(t, who, order.GetId()) // the given: the sale open, counted at Supplier 1

		_, err := w.ordersC.OrderCancel(context.Background(), ioiAs(t, w, who.person, &sellingv1.OrderCancelRequest{
			TeamId: ioiSelling1, OrderId: order.GetId(),
		}))
		if err != nil {
			t.Fatalf("%s's OrderCancel: %v", who.name, err)
		}

		w.deliver(t)

		sale := w.sale(t, who, order.GetId())
		if !san_money.IsZero(sale.GetSettlement().GetInitialTotal()) {
			t.Fatalf("the live sale after the cancel = %v, want it zeroed", sale.GetSettlement().GetInitialTotal())
		}

		if got := ioiEntries(sale, settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL_CANCEL); len(got) != 1 || !san_money.Equal(got[0], 100_000) {
			t.Fatalf("the account's cancel entries %v, want one of +Rp 100.000", got)
		}

		if got := w.atSuppliers(t); len(got) != 1 || got[0].SupplierID != ioiSupplier1 || got[0].Units != 0 || !san_money.IsZero(got[0].Value) {
			t.Fatalf("Penjualan after the cancel %+v, want Supplier 1's unit and Rp 100.000 taken back to 0", got)
		}

		var cancelled int64

		err = w.db.Raw(`SELECT COUNT(*) FROM supplier_sale_orders WHERE order_id = ? AND cancelled_day IS NOT NULL`, order.GetId()).
			Scan(&cancelled).Error
		if err != nil || cancelled != 1 {
			t.Fatalf("the supplier's claim on order %d carries the cancel's day: %d rows (err %v), want 1", order.GetId(), cancelled, err)
		}
	})
}

// ── a fee already paid, then the cancel (28, 29) ───────────────────────────────────────────────────────────────────

// ioiAccount opens `team`'s Account 1 — bank BCA, Rp 0 — in-process, as its owner set it up.
func (w *ioiWorld) ioiAccount(t *testing.T, team uint64) uint64 {
	t.Helper()

	owner := ioiInProcess(ioiOwnerOf(team))

	created, err := w.accounts.FinancialAccountCreate(owner, connect.NewRequest(&financial_accountv1.FinancialAccountCreateRequest{
		TeamId:        team,
		Type:          financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT,
		Provider:      financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA,
		Name:          "Account 1",
		AccountNumber: fmt.Sprintf("%d01", team),
		OpeningOn:     time.Now().In(time.FixedZone("WIB", 7*60*60)).Format(time.DateOnly),
	}))
	if err != nil {
		t.Fatalf("open Account 1 of %d: %v", team, err)
	}

	return created.Msg.GetAccount().GetId()
}

// ioiPaid is the given's "already paid": the payer's owner records `amount` to the creditor from `from`, the creditor's
// owner accepts it into `to` — both through the API, the accounts asked of financial_account under each one's bearer —
// and financial_account's consumer moves both accounts. Answers the payment.
func (w *ioiWorld) ioiPaid(t *testing.T, payer, creditor uint64, amount float64, from, to uint64) uint64 {
	t.Helper()

	recorded, err := w.paymentsC.LiabilityPaymentRecord(context.Background(), ioiAs(t, w, ioiOwnerOf(payer).person,
		&liabilityv1.LiabilityPaymentRecordRequest{
			TeamId: payer, CreditorTeamId: creditor, Amount: amount, Note: "BCA transfer", DocumentIds: []string{"proof-1"},
			FromAccountId: from,
		}))
	if err != nil {
		t.Fatalf("%d records its payment of %v: %v", payer, amount, err)
	}

	id := recorded.Msg.GetPayment().GetId()

	_, err = w.paymentsC.LiabilityPaymentConfirm(context.Background(), ioiAs(t, w, ioiOwnerOf(creditor).person,
		&liabilityv1.LiabilityPaymentConfirmRequest{TeamId: creditor, PaymentId: id, ToAccountId: to}))
	if err != nil {
		t.Fatalf("%d accepts payment %d: %v", creditor, id, err)
	}

	w.deliver(t)

	return id
}

// ioiAccountState is an account's balance and its number of history rows.
func (w *ioiWorld) ioiAccountState(t *testing.T, account uint64) (float64, int64) {
	t.Helper()

	var state struct {
		Balance float64
		Rows    int64
	}

	err := w.db.Raw(`SELECT a.balance, (SELECT COUNT(*) FROM financial_account_logs l WHERE l.account_id = a.id) AS rows
		FROM financial_accounts a WHERE a.id = ?`, account).Scan(&state).Error
	if err != nil {
		t.Fatalf("read account %d: %v", account, err)
	}

	return state.Balance, state.Rows
}

// ioiReversed is the reversed amount of `source` between the two teams on the ledger, from the creditor's side.
func (w *ioiWorld) ioiReversed(t *testing.T, source string, creditor, debtor uint64) float64 {
	t.Helper()

	var amount float64

	err := w.db.Raw(`SELECT COALESCE(SUM(ABS(amount)), 0) FROM liability_logs
		WHERE source_type = ? AND reversal AND team_id = ? AND counterparty_id = ?`, source, creditor, debtor).Scan(&amount).Error
	if err != nil {
		t.Fatalf("read the ledger's reversals: %v", err)
	}

	return amount
}

// ioiPaymentStatus is the payment's status as liability keeps it.
func (w *ioiWorld) ioiPaymentStatus(t *testing.T, payment uint64) string {
	t.Helper()

	var status string

	err := w.db.Raw(`SELECT status FROM liability_payments WHERE id = ?`, payment).Scan(&status).Error
	if err != nil {
		t.Fatalf("read payment %d: %v", payment, err)
	}

	return status
}

// 28 · selling:all cancels a pending order of Product 1 from Warehouse 1 whose warehouse fee Rp 1.000 was already paid
// from Account 1 → warehouse fee reversed in liability · warehouse owes the selling team the fee · payment stays accepted,
// money not returned to the account (an-accepted-payment-is-final).
func TestInventoryOrderAcceptance_28_APaidFeeIsOwedBackAfterTheCancel(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})
		order := w.place(t, w.product1, 1)
		w.deliver(t)

		account1 := w.ioiAccount(t, ioiSelling1)
		payment := w.ioiPaid(t, ioiSelling1, ioiWarehouse1, 1_000, account1, w.ioiAccount(t, ioiWarehouse1))
		balance, rows := w.ioiAccountState(t, account1)

		if !san_money.Equal(balance, -1_000) || !san_money.IsZero(w.owes(t, ioiSelling1, ioiWarehouse1)) {
			t.Fatalf("the given: Account 1 at %v and Selling 1 owing %v, want −Rp 1.000 paid out and the fee settled",
				balance, w.owes(t, ioiSelling1, ioiWarehouse1))
		}

		_, err := w.ordersC.OrderCancel(context.Background(), ioiAs(t, w, who.person, &sellingv1.OrderCancelRequest{
			TeamId: ioiSelling1, OrderId: order.GetId(),
		}))
		if err != nil {
			t.Fatalf("%s's OrderCancel: %v", who.name, err)
		}

		w.deliver(t)

		if got := w.ioiReversed(t, "order_fee", ioiWarehouse1, ioiSelling1); !san_money.Equal(got, 1_000) {
			t.Fatalf("the warehouse fee reversed on the ledger: %v, want Rp 1.000", got)
		}

		if got := w.owes(t, ioiWarehouse1, ioiSelling1); !san_money.Equal(got, 1_000) {
			t.Fatalf("Warehouse 1 owes Selling 1 %v after the cancel, want the paid Rp 1.000 fee", got)
		}

		if got := w.ioiPaymentStatus(t, payment); got != "confirmed" {
			t.Fatalf("the payment is %q after the cancel, want it still accepted (confirmed)", got)
		}

		if after, afterRows := w.ioiAccountState(t, account1); !san_money.Equal(after, balance) || afterRows != rows {
			t.Fatalf("Account 1 = %v with %d rows after the cancel, want %v with %d — no money returned", after, afterRows, balance, rows)
		}
	})
}

// 29 · selling:all cancels a pending order of Product 2 of Selling 2 (cross) from Warehouse 1 whose product fee
// Rp 12.000 was already paid → product fee reversed in liability · cross team owes the selling team the fee.
func TestInventoryOrderAcceptance_29_APaidProductFeeIsOwedBackByTheCrossTeam(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		w.restock(t, ioiSelling2, ioiLine{product: w.product2, count: 5, unit: 10_000, rack: w.rack1})
		w.returnMap(t)
		order := w.place(t, w.product2, 1)
		w.deliver(t)

		w.ioiPaid(t, ioiSelling1, ioiSelling2, 12_000, w.ioiAccount(t, ioiSelling1), w.ioiAccount(t, ioiSelling2))

		if got := w.owes(t, ioiSelling1, ioiSelling2); !san_money.IsZero(got) {
			t.Fatalf("the given: Selling 1 still owes Selling 2 %v, want the product fee paid", got)
		}

		_, err := w.ordersC.OrderCancel(context.Background(), ioiAs(t, w, who.person, &sellingv1.OrderCancelRequest{
			TeamId: ioiSelling1, OrderId: order.GetId(),
		}))
		if err != nil {
			t.Fatalf("%s's OrderCancel: %v", who.name, err)
		}

		w.deliver(t)

		if got := w.ioiReversed(t, "product_fee", ioiSelling2, ioiSelling1); !san_money.Equal(got, 12_000) {
			t.Fatalf("the product fee reversed on the ledger: %v, want Rp 12.000", got)
		}

		if got := w.owes(t, ioiSelling2, ioiSelling1); !san_money.Equal(got, 12_000) {
			t.Fatalf("Selling 2 owes Selling 1 %v after the cancel, want the paid Rp 12.000 product fee", got)
		}
	})
}

// ── a shop fix, then the statement (44) ────────────────────────────────────────────────────────────────────────────

var ioiToCompleted = []sellingv1.OrderStatus{
	sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, sellingv1.OrderStatus_ORDER_STATUS_PACKED,
	sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, sellingv1.OrderStatus_ORDER_STATUS_SHIPPED, sellingv1.OrderStatus_ORDER_STATUS_COMPLETED,
}

const ioiFixRef = "2612IOI44FIX"

// ioiShop2 is Selling 1's Shop 2 (Shopee), its primary CS Selling 1's CS — a shop with none cannot import
// (a-shop-with-no-primary-cs-cannot-import).
func (w *ioiWorld) ioiShop2(t *testing.T) uint64 {
	t.Helper()

	shop := selling_service_models.Shop{TeamID: ioiSelling1, Name: "Shop 2", ShopCode: "IOI-S2", Marketplace: "shopee"}

	err := w.db.Create(&shop).Error
	if err == nil {
		err = w.db.Create(&selling_service_models.ShopUser{
			ShopID: shop.ID, UserID: ioiPerson(ioiSelling1, role_basev1.Role_ROLE_SELLING_CS), IsPrimary: true,
		}).Error
	}

	if err != nil {
		t.Fatalf("seed Shop 2: %v", err)
	}

	return shop.ID
}

// ioiStatement is Shop 2's Shopee Transaction Report: one income line of Rp 110.000 for the order `ref`.
func ioiStatement(t *testing.T, ref string) []byte {
	t.Helper()

	file := excelize.NewFile()
	defer file.Close()

	sheet := file.GetSheetList()[0]

	for cell, value := range map[string]string{
		"A6": "Username (Penjual)", "B6": "shop.2", "A8": "Dari", "B8": "2026-11-01", "A9": "Ke", "B9": "2026-11-07",
	} {
		err := file.SetCellValue(sheet, cell, value)
		if err != nil {
			t.Fatal(err)
		}
	}

	header := []any{"Tanggal Transaksi", "Tipe Transaksi", "Deskripsi", "No. Pesanan", "Jenis Transaksi", "Jumlah", "Status", "Saldo Akhir"}

	err := file.SetSheetRow(sheet, "A18", &header)
	if err != nil {
		t.Fatal(err)
	}

	row := []any{"2026-11-03 10:00:00", "Penghasilan dari Pesanan", "Penghasilan dari Pesanan #" + ref, ref,
		"Transaksi Masuk", "110000.00", "Transaksi Selesai", "110000.00"}

	err = file.SetSheetRow(sheet, "A19", &row)
	if err != nil {
		t.Fatal(err)
	}

	var buf bytes.Buffer

	err = file.Write(&buf)
	if err != nil {
		t.Fatal(err)
	}

	return buf.Bytes()
}

// ioiImport is `who`'s Shopee statement import into `shop` through the API — the stream, authorized on its request by
// the real interceptor, its calls to selling and settlement made under `who`'s bearer — and answers its last line.
func (w *ioiWorld) ioiImport(t *testing.T, who ioiCaller, shop uint64, content []byte) string {
	t.Helper()

	stream, err := w.importC.ShopeeSettlementImport(context.Background(), ioiAs(t, w, who.person,
		&settlement_importerv1.ShopeeSettlementImportRequest{TeamId: ioiSelling1, ShopId: shop, FileContent: content}))
	if err != nil {
		t.Fatalf("%s's ShopeeSettlementImport: %v", who.name, err)
	}
	defer stream.Close()

	last := ""
	for stream.Receive() {
		last = stream.Msg().GetMessage()
	}

	if stream.Err() != nil {
		t.Fatalf("%s's import stream: %v", who.name, stream.Err())
	}

	return last
}

// 44 · selling:all fixes the shop of a completed order filed under Shop 1 that belongs to Shop 2, whose statement
// import was refused → statement import succeeds. selling's OrderShopChanged reaches settlement's own push route, which
// moves the order's account; the import is the importer's own path, over the API.
func TestInventoryOrderAcceptance_44_AFixedShopsStatementImports(t *testing.T) {
	ioiEach(t, ioiSelling1, ioiSellingAll, func(t *testing.T, w *ioiWorld, who ioiCaller) {
		shop2 := w.ioiShop2(t)
		w.restock(t, ioiSelling1, ioiLine{product: w.product1, count: 5, unit: 10_000, rack: w.rack1})

		req := w.orderReq(w.product1, 1)
		req.OrderExternalRefId = ioiFixRef

		placed, err := w.selling.OrderCreate(ioiInProcess(ioiOwnerOf(ioiSelling1)), connect.NewRequest(req))
		if err != nil {
			t.Fatalf("place: %v", err)
		}

		order := placed.Msg.GetOrder()
		w.walk(t, order.GetId(), ioiToCompleted...)
		w.deliver(t)

		statement := ioiStatement(t, ioiFixRef)

		// The given: Shop 2's statement is refused — its order sits in Shop 1.
		if refused := w.ioiImport(t, who, shop2, statement); !strings.Contains(refused, "belong to Shop 1") || !strings.Contains(refused, "nothing was posted") {
			t.Fatalf("the given's import ended %q, want it refused naming Shop 1", refused)
		}

		_, err = w.ordersC.OrderShopUpdate(context.Background(), ioiAs(t, w, who.person, &sellingv1.OrderShopUpdateRequest{
			TeamId: ioiSelling1, OrderId: order.GetId(), ShopId: shop2,
		}))
		if err != nil {
			t.Fatalf("%s's OrderShopUpdate: %v", who.name, err)
		}

		w.deliver(t)

		if done := w.ioiImport(t, who, shop2, statement); !strings.HasPrefix(done, "Done — 1 posted") {
			t.Fatalf("after the fix the import ended %q, want its one line posted", done)
		}

		sale := w.sale(t, who, order.GetId())
		if fund := ioiEntries(sale, settlementv1.SettlementType_SETTLEMENT_TYPE_FUND); len(fund) != 1 || !san_money.Equal(fund[0], 110_000) ||
			sale.GetSettlement().GetShopId() != shop2 {
			t.Fatalf("the order's account on shop %d with fund lines %v, want Shop 2 (%d) holding the statement's Rp 110.000",
				sale.GetSettlement().GetShopId(), fund, shop2)
		}
	})
}
