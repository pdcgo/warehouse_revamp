package selling_v1_test

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"github.com/xuri/excelize/v2"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE ORDER'S `unittest` ACCEPTANCE GIVENS ON SELLING'S OWN RPCs — docs/acceptances/inventory/order.md (backlog #196),
// one test per id (TestInventoryOrderAcceptance_<id>_…), one subtest per role of the given, each in its own database.
//
// The WHEN is called as the app serves it: selling_service's register behind the validator and the REAL access
// interceptor, the caller's role resolved in their own team — so a role's run proves the request_policy lets it in as
// well as the handler's answer. The given's SETUP (an order placed and walked to its status) is done in-process, as the
// earlier steps of the story it is; the reads a then makes as the OTHER team (the warehouse sees …, the selling team
// sees …) go through the interceptor too, as that team's owner. The order metrics are selling's own fold of the events
// the service published — handed to the fold as the broker pushes them.
//
// Thens that cross into inventory with no event between (ready stock, racks, product history, an opname's refusal, the
// return's batches) live in backend/cmd/app_development/inventory_order_acceptance_test.go.

// THE SEED (## seed): Selling 1 is the fixtures' selling team (2, insertShop's), Warehouse 1 the fixtures' warehouse
// (testWarehouse, every fixture order ships from and returns to it). Persons far from every other test's.
const (
	ioaSelling1   uint64 = 2
	ioaSelling2   uint64 = 9_196_812
	ioaWarehouse1        = testWarehouse
	ioaWarehouse2 uint64 = 9_196_814

	ioaProduct1 uint64 = 9_196_821 // Selling 1's own product
	ioaProduct2 uint64 = 9_196_822 // Selling 2's product, a cross product to Selling 1

	ioaNote  = "tolong bungkus rapi"
	ioaLabel = "ioa-label-first"
)

var (
	ioaSellingAll   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	ioaWarehouseAll = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}
	ioaTeamOffset   = map[uint64]uint64{ioaSelling1: 91_967_100, ioaSelling2: 91_967_200, ioaWarehouse1: 91_967_300, ioaWarehouse2: 91_967_400}
)

// ioaPerson is the seed person holding `role` in `team` — one per role a team.
func ioaPerson(team uint64, role role_basev1.Role) uint64 {
	return ioaTeamOffset[team] + uint64(role)
}

func ioaIsWarehouse(team uint64) bool {
	return team == ioaWarehouse1 || team == ioaWarehouse2
}

// ioaSeedRoles is the access interceptor's role lookup over the seed: each person holds their one role in their own
// team, and none anywhere else.
type ioaSeedRoles struct{}

func (ioaSeedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{}

	offset, ok := ioaTeamOffset[team]
	if !ok || user <= offset || user-offset > 100 {
		return access, nil
	}

	role := role_basev1.Role(user - offset)

	inTeam := slices.Contains(ioaSellingAll, role)
	if ioaIsWarehouse(team) {
		inTeam = slices.Contains(ioaWarehouseAll, role)
	}

	if inTeam {
		access.Role = role
	}

	return access, nil
}

func (ioaSeedRoles) Invalidate(context.Context, uint64) error { return nil }

// ioaCaller is one role's person in one team — the given's actor.
type ioaCaller struct {
	name   string
	team   uint64
	person uint64
}

func ioaOwnerOf(team uint64) ioaCaller {
	role := role_basev1.Role_ROLE_SELLING_OWNER
	if ioaIsWarehouse(team) {
		role = role_basev1.Role_ROLE_WAREHOUSE_OWNER
	}

	return ioaCaller{name: role.String(), team: team, person: ioaPerson(team, role)}
}

// ioaFlatFee is warehouse_service's fee for Warehouse 1 in the cases: "Warehouse 1 fee Rp 1.000".
type ioaFlatFee struct{ fee float64 }

func (f ioaFlatFee) Price(context.Context, uint64, uint64, float64) (float64, error) {
	return f.fee, nil
}

// ioaWorld is one role's run: the seed in its own database, the app's handler chain on a server, and its clients.
type ioaWorld struct {
	db       *gorm.DB
	svc      *selling_v1.Service
	analytic *selling_v1.Analytic
	picker   *fakePicker
	credit   *fakeCredit
	linker   *fakeLinker
	exports  *fakeExports
	signer   *san_auth.Signer

	orders sellingv1connect.OrderServiceClient
	drafts sellingv1connect.OrderDraftServiceClient

	shop1, shop2 uint64

	// Every event the service published, oldest first; fold() hands the new ones to selling's own order fold.
	mu     sync.Mutex
	events []*eventsv1.Event
	folded int
}

func ioaSeed(t *testing.T) *ioaWorld {
	t.Helper()

	db := san_testdb.DB(t)
	w := &ioaWorld{
		db: db,
		// "Product 1 own product, 1 unit Rp 10.000" · "Product 2 of Selling 2, cross product, 1 unit Rp 12.000 with
		// markup" — Rp 10.000 at its owner, Rp 12.000 to the borrower.
		picker:  &fakePicker{costs: map[uint64]float64{ioaProduct1: 10_000, ioaProduct2: 10_000}, totals: map[uint64]float64{ioaProduct2: 12_000}},
		credit:  &fakeCredit{},
		linker:  &fakeLinker{owners: map[string]uint64{}, files: map[string]selling_v1.LabelFile{}},
		exports: &fakeExports{},
	}

	roles := fakeRoles{}
	for team := range ioaTeamOffset {
		all := ioaSellingAll
		if ioaIsWarehouse(team) {
			all = ioaWarehouseAll
		}

		for _, role := range all {
			roles[[2]uint64{ioaPerson(team, role), team}] = role
		}
	}

	send := func(_ context.Context, _ *role_basev1.Identity, event *eventsv1.Event) error {
		w.mu.Lock()
		defer w.mu.Unlock()

		w.events = append(w.events, event)

		return nil
	}

	catalog := &fakeCatalog{owners: map[uint64]uint64{ioaProduct1: ioaSelling1, ioaProduct2: ioaSelling2}}
	names := fakeNames{ioaSelling1: "Selling 1", ioaSelling2: "Selling 2", ioaWarehouse1: "Warehouse 1", ioaWarehouse2: "Warehouse 2"}

	w.svc = selling_v1.NewService(db, w.picker, send, catalog, w.credit, roles, w.exports, ioaFlatFee{fee: 1_000}, w.linker, nil, names)
	w.analytic = selling_v1.NewAnalytic(db, fakeTeamTypes{ioaWarehouse1: true, ioaWarehouse2: true})

	w.signer = san_auth.NewSigner("inventory-order-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(w.signer, ioaSeedRoles{}))

	mux := http.NewServeMux()
	selling_service.NewRegister(mux, w.svc, w.analytic, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.orders = sellingv1connect.NewOrderServiceClient(server.Client(), server.URL)
	w.drafts = sellingv1connect.NewOrderDraftServiceClient(server.Client(), server.URL)

	// Shop 1 and Shop 2 of Selling 1 (insertShop gives the team Warehouse 1 as its return warehouse); its CS may write
	// on a shop only with a grant (a-write-needs-a-grant-or-a-manager), so the seed's CS holds both.
	w.shop1 = insertShop(t, db, ioaSelling1, "Shop 1", "IOA-SHOP-1", "shopee")
	w.shop2 = insertShop(t, db, ioaSelling1, "Shop 2", "IOA-SHOP-2", "shopee")
	grantShop(t, db, w.shop1, ioaPerson(ioaSelling1, role_basev1.Role_ROLE_SELLING_CS), true)
	grantShop(t, db, w.shop2, ioaPerson(ioaSelling1, role_basev1.Role_ROLE_SELLING_CS), false)

	w.label(t, ioaLabel)

	return w
}

// ioaEach runs the given once per role, each in its own seed.
func ioaEach(t *testing.T, team uint64, roles []role_basev1.Role, run func(t *testing.T, w *ioaWorld, who ioaCaller)) {
	t.Helper()

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			w := ioaSeed(t)
			run(t, w, ioaCaller{name: role.String(), team: team, person: ioaPerson(team, role)})
		})
	}
}

// ioaAs is a request carrying the person's bearer, as the app's client sends it.
func ioaAs[T any](t *testing.T, w *ioaWorld, person uint64, msg *T) *connect.Request[T] {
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

// label stores a label document of Selling 1 — a real one-page receipt, so a print merges real pages.
func (w *ioaWorld) label(t *testing.T, documentID string) {
	t.Helper()

	content, _ := sampleLabel(t, "jnttest.pdf")
	w.linker.owners[documentID] = ioaSelling1
	w.linker.files[documentID] = selling_v1.LabelFile{Content: content, MimeType: "application/pdf"}
}

// fold hands every event published since the last fold to selling's order fold, as the broker pushes them.
func (w *ioaWorld) fold(t *testing.T) {
	t.Helper()

	w.mu.Lock()
	pending := slices.Clone(w.events[w.folded:])
	w.folded = len(w.events)
	w.mu.Unlock()

	for _, event := range pending {
		err := w.analytic.FoldHandler()(context.Background(), event)
		if err != nil {
			t.Fatalf("fold %s: %v", event.GetEventId(), err)
		}
	}
}

// ── the given's setup, in-process ──────────────────────────────────────────────────────────────────────────────────

// ioaCreate is the order form's create of `qty` units of `product` on Shop 1 from Warehouse 1 — "note", "receipt label",
// "typed in".
func (w *ioaWorld) ioaCreate(product uint64, qty uint32) *sellingv1.OrderCreateRequest {
	return &sellingv1.OrderCreateRequest{
		ShipmentChannelId:     testShipmentChannel,
		IdempotencyKey:        newOrderKey(),
		OrderExternalRefId:    "IOA-" + newOrderKey(),
		PlatformCreatedAtUnix: testPlatformDate,
		PlatformTotal:         testPlatformTotal,
		TeamId:                ioaSelling1, ShopId: w.shop1, WarehouseId: ioaWarehouse1,
		CustomerName: "Budi",
		Note:         ioaNote,
		ReceiptCode:  "JNE-" + newOrderKey(),
		Receipt:      &sellingv1.OrderReceipt{DocumentId: ioaLabel, Filename: "label.pdf", MimeType: "application/pdf"},
		Items:        []*sellingv1.OrderItem{{ProductId: product, ProductCode: fmt.Sprintf("SKU%d", product), Name: "Barang", Quantity: qty}},
	}
}

// place is an order placed earlier in the story (in-process, by Selling 1's owner) — pending.
func (w *ioaWorld) place(t *testing.T, product uint64, qty uint32) *sellingv1.Order {
	t.Helper()

	return w.placeReq(t, w.ioaCreate(product, qty))
}

// placeLabelled is a pending order whose receipt is its own label document.
func (w *ioaWorld) placeLabelled(t *testing.T, documentID string) *sellingv1.Order {
	t.Helper()

	w.label(t, documentID)

	req := w.ioaCreate(ioaProduct1, 1)
	req.Receipt.DocumentId = documentID

	return w.placeReq(t, req)
}

func (w *ioaWorld) placeReq(t *testing.T, req *sellingv1.OrderCreateRequest) *sellingv1.Order {
	t.Helper()

	res, err := w.svc.OrderCreate(asUser(ioaPerson(ioaSelling1, role_basev1.Role_ROLE_SELLING_OWNER)), connect.NewRequest(req))
	if err != nil {
		t.Fatalf("place: %v", err)
	}

	return res.Msg.GetOrder()
}

// walk moves the order through `path`, each move by the end that makes it: the warehouse to the courier (and back to
// pending), the selling team after the handover.
func (w *ioaWorld) walk(t *testing.T, orderID uint64, path ...sellingv1.OrderStatus) {
	t.Helper()

	for _, to := range path {
		team, note := ioaSelling1, ""

		switch to {
		case sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, sellingv1.OrderStatus_ORDER_STATUS_PACKED, sellingv1.OrderStatus_ORDER_STATUS_SHIPPING:
			team = ioaWarehouse1
		case sellingv1.OrderStatus_ORDER_STATUS_PENDING:
			team, note = ioaWarehouse1, "dikembalikan"
		}

		moveOrder(t, w.svc, team, orderID, to, note)
	}
}

var (
	ioaToProcessed = []sellingv1.OrderStatus{sellingv1.OrderStatus_ORDER_STATUS_PROCESSED}
	ioaToPacked    = append(slices.Clone(ioaToProcessed), sellingv1.OrderStatus_ORDER_STATUS_PACKED)
	ioaToShipping  = append(slices.Clone(ioaToPacked), sellingv1.OrderStatus_ORDER_STATUS_SHIPPING)
	ioaToShipped   = append(slices.Clone(ioaToShipping), sellingv1.OrderStatus_ORDER_STATUS_SHIPPED)
	ioaToProblem   = append(slices.Clone(ioaToShipped), sellingv1.OrderStatus_ORDER_STATUS_PROBLEM)
	ioaToCompleted = append(slices.Clone(ioaToShipped), sellingv1.OrderStatus_ORDER_STATUS_COMPLETED)
	ioaToReturn    = append(slices.Clone(ioaToShipped), sellingv1.OrderStatus_ORDER_STATUS_RETURN)
)

// placed is an order of 1 unit of Product 1 walked to the end of `path`.
func (w *ioaWorld) placed(t *testing.T, path []sellingv1.OrderStatus) *sellingv1.Order {
	t.Helper()

	order := w.place(t, ioaProduct1, 1)
	w.walk(t, order.GetId(), path...)

	return order
}

// ── the WHEN and the reads, as the person ──────────────────────────────────────────────────────────────────────────

func (w *ioaWorld) move(t *testing.T, who ioaCaller, to sellingv1.OrderStatus, note string, orderIDs ...uint64) []*sellingv1.OrderStatusChangeResult {
	t.Helper()

	res, err := w.orders.OrderStatusChange(context.Background(), ioaAs(t, w, who.person, &sellingv1.OrderStatusChangeRequest{
		TeamId: who.team, OrderIds: orderIDs, To: to, Note: note,
	}))
	if err != nil {
		t.Fatalf("%s's OrderStatusChange(→ %v): %v", who.name, to, err)
	}

	return res.Msg.GetResults()
}

// moved is a move as the person that must go through.
func (w *ioaWorld) moved(t *testing.T, who ioaCaller, to sellingv1.OrderStatus, note string, orderIDs ...uint64) {
	t.Helper()

	for _, r := range w.move(t, who, to, note, orderIDs...) {
		if !r.GetMoved() {
			t.Fatalf("%s: order %d → %v refused: %s", who.name, r.GetOrderId(), to, r.GetRefusedReason())
		}
	}
}

// detail is OrderDetail as the person, for their team.
func (w *ioaWorld) detail(t *testing.T, who ioaCaller, orderID uint64) *sellingv1.Order {
	t.Helper()

	res, err := w.orders.OrderDetail(context.Background(), ioaAs(t, w, who.person, &sellingv1.OrderDetailRequest{
		TeamId: who.team, OrderId: orderID,
	}))
	if err != nil {
		t.Fatalf("%s's OrderDetail(%d): %v", who.name, orderID, err)
	}

	return res.Msg.GetOrder()
}

// sees is the order's status as the team's owner reads it — "the warehouse sees …", "the selling team sees …".
func (w *ioaWorld) sees(t *testing.T, team, orderID uint64) sellingv1.OrderStatus {
	t.Helper()

	return w.detail(t, ioaOwnerOf(team), orderID).GetStatus()
}

// list is OrderList as the person, for their team, filtered — the ids it answers.
func (w *ioaWorld) list(t *testing.T, who ioaCaller, filter *sellingv1.OrderListFilter) map[uint64]sellingv1.OrderStatus {
	t.Helper()

	res, err := w.orders.OrderList(context.Background(), ioaAs(t, w, who.person, &sellingv1.OrderListRequest{
		TeamId: who.team, Filter: filter, Page: &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("%s's OrderList(%v): %v", who.name, filter, err)
	}

	out := map[uint64]sellingv1.OrderStatus{}
	for _, o := range orderRows(res.Msg) {
		out[o.GetId()] = o.GetStatus()
	}

	return out
}

// printable is OrderLabels as the warehouse's person for one order: whether its label came back in the print.
func (w *ioaWorld) labels(t *testing.T, who ioaCaller, warn, record bool, orderIDs ...uint64) *sellingv1.OrderLabelsResponse {
	t.Helper()

	res, err := w.orders.OrderLabels(context.Background(), ioaAs(t, w, who.person, &sellingv1.OrderLabelsRequest{
		TeamId: who.team, OrderIds: orderIDs, UnboxingWarning: warn, RecordPrint: record,
	}))
	if err != nil {
		t.Fatalf("%s's OrderLabels(%v): %v", who.name, orderIDs, err)
	}

	return res.Msg
}

func ioaIncluded(res *sellingv1.OrderLabelsResponse, orderID uint64) bool {
	for _, r := range res.GetResults() {
		if r.GetOrderId() == orderID {
			return r.GetIncluded()
		}
	}

	return false
}

// timelineHas is whether the order's timeline, as `order` carries it, holds a row of status `status` (UNSPECIFIED: a
// note) whose note contains `note`.
func ioaTimelineHas(order *sellingv1.Order, status sellingv1.OrderStatus, note string) bool {
	for _, row := range order.GetTimelineLogs() {
		if row.GetStatus() == status && strings.Contains(row.GetNote(), note) {
			return true
		}
	}

	return false
}

// movesToday is Order status moves over today, as Selling 1 reads it, after the fold.
func (w *ioaWorld) movesToday(t *testing.T) map[string]int64 {
	t.Helper()

	w.fold(t)

	return moveCounts(todaysData(t, w.analytic, ioaSelling1, metricMoves)[0].GetMovesSummary())
}

func ioaRefusal(t *testing.T, who ioaCaller, err error) string {
	t.Helper()

	if err == nil {
		t.Fatalf("%s: the call went through, want it refused", who.name)
	}

	var cerr *connect.Error
	if errors.As(err, &cerr) {
		if cerr.Code() == connect.CodePermissionDenied || cerr.Code() == connect.CodeUnauthenticated {
			t.Fatalf("%s: refused by the access check (%v), want the order's own refusal", who.name, err)
		}

		return cerr.Message()
	}

	return err.Error()
}

// ── create ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// 3 · selling:all creates an order of Product 1 (own, 1 unit Rp 10.000), Warehouse 1 fee Rp 1.000, a note, a receipt
// label, typed in → target warehouse sees order pending · target warehouse can print receipt · order recorded in analytic
// metric · warehouse fee recorded in analytic metric. (Ready stock and product history: app_development.)
func TestInventoryOrderAcceptance_3_CreateReachesTheWarehouseAndTheMetrics(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		res, err := w.orders.OrderCreate(context.Background(), ioaAs(t, w, who.person, w.ioaCreate(ioaProduct1, 1)))
		if err != nil {
			t.Fatalf("%s's OrderCreate: %v", who.name, err)
		}

		id := res.Msg.GetOrder().GetId()
		warehouse := ioaOwnerOf(ioaWarehouse1)

		if got := w.list(t, warehouse, &sellingv1.OrderListFilter{Status: sellingv1.OrderStatus_ORDER_STATUS_PENDING})[id]; got != sellingv1.OrderStatus_ORDER_STATUS_PENDING {
			t.Fatalf("Warehouse 1's pending list carries order %d as %v, want PENDING", id, got)
		}

		if !ioaIncluded(w.labels(t, warehouse, false, false, id), id) {
			t.Fatalf("Warehouse 1 could not print order %d's receipt", id)
		}

		w.fold(t)

		created := todaysData(t, w.analytic, ioaSelling1, metricCreated)[0].GetCreatedSummary()
		if created.GetCreatedCount() != 1 {
			t.Fatalf("orders created today = %+v, want the 1 order", created)
		}

		wantFee(t, "the warehouse fee today", todaysData(t, w.analytic, ioaSelling1, metricWarehouseFee)[0].GetWarehouseFeeSummary(), 1, 1_000)
	})
}

// 5 · selling:all creates an order of Product 2 of Selling 2 (cross, 1 unit Rp 12.000 with markup), return map chosen
// → order created with 1 product · note shown in order timeline · order shows items cost and warehouse fee · target
// warehouse sees order pending · target warehouse can print receipt · order recorded in analytic metric. (Both teams'
// ready stock and product history: app_development.)
func TestInventoryOrderAcceptance_5_CreateOfACrossProduct(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		ioaReturnMap(t, w.db, ioaProduct2, ioaProduct1)

		res, err := w.orders.OrderCreate(context.Background(), ioaAs(t, w, who.person, w.ioaCreate(ioaProduct2, 1)))
		if err != nil {
			t.Fatalf("%s's OrderCreate: %v", who.name, err)
		}

		order := w.detail(t, who, res.Msg.GetOrder().GetId())

		if len(order.GetItems()) != 1 || order.GetItems()[0].GetProductId() != ioaProduct2 || order.GetItems()[0].GetQuantity() != 1 {
			t.Fatalf("order items = %v, want 1 unit of Product 2", order.GetItems())
		}

		if !ioaTimelineHas(order, order.GetTimelineLogs()[0].GetStatus(), ioaNote) && !ioaTimelineHas(order, sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED, ioaNote) {
			t.Fatalf("the timeline %v does not show the note %q", order.GetTimelineLogs(), ioaNote)
		}

		if order.GetGoodsCost() != 12_000 || order.GetWarehouseFee() != 1_000 {
			t.Fatalf("items cost %v, warehouse fee %v — want Rp 12.000 (with the markup) and Rp 1.000", order.GetGoodsCost(), order.GetWarehouseFee())
		}

		warehouse := ioaOwnerOf(ioaWarehouse1)
		if w.sees(t, ioaWarehouse1, order.GetId()) != sellingv1.OrderStatus_ORDER_STATUS_PENDING {
			t.Fatalf("Warehouse 1 does not see order %d pending", order.GetId())
		}

		if !ioaIncluded(w.labels(t, warehouse, false, false, order.GetId()), order.GetId()) {
			t.Fatalf("Warehouse 1 could not print order %d's receipt", order.GetId())
		}

		w.fold(t)

		if got := todaysData(t, w.analytic, ioaSelling1, metricCreated)[0].GetCreatedSummary().GetCreatedCount(); got != 1 {
			t.Fatalf("orders created today = %d, want 1", got)
		}
	})
}

// 8 · selling:all creates an order of Product 1 from a draft → note shown in order timeline · order shows items cost and
// warehouse fee · target warehouse sees order pending · target warehouse can print receipt · order recorded in analytic
// metric. (Ready stock and product history: app_development.)
func TestInventoryOrderAcceptance_8_CreateFromADraft(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		// The draft came in from the app for this person (drafts are their pusher's), finished on the form.
		draftID := pushRef(t, w.svc, who.person, "SHP-IOA-8")
		updateDraft(t, w.svc, who.person, &sellingv1.OrderDraftUpdateRequest{
			TeamId: ioaSelling1, DraftId: draftID, ShopId: u64(w.shop1), WarehouseId: u64(ioaWarehouse1),
			CustomerName: str("Budi"), PlatformCreatedAtUnix: i64(testPlatformDate), PlatformTotal: f64(testPlatformTotal),
		})

		draft, err := draftDetail(t, w.svc, who.person, ioaSelling1, draftID)
		if err != nil {
			t.Fatalf("draft detail: %v", err)
		}

		req := w.ioaCreate(ioaProduct1, 1)
		req.OrderDraftId = draftID
		req.Items = mappedItems(draft, ioaProduct1)
		req.Items = req.Items[:1]
		req.Items[0].Quantity = 1

		res, err := w.orders.OrderCreate(context.Background(), ioaAs(t, w, who.person, req))
		if err != nil {
			t.Fatalf("%s's OrderCreate from the draft: %v", who.name, err)
		}

		order := w.detail(t, who, res.Msg.GetOrder().GetId())

		if !ioaTimelineHas(order, order.GetTimelineLogs()[0].GetStatus(), ioaNote) && !ioaTimelineHas(order, sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED, ioaNote) {
			t.Fatalf("the timeline %v does not show the note %q", order.GetTimelineLogs(), ioaNote)
		}

		if order.GetGoodsCost() != 10_000 || order.GetWarehouseFee() != 1_000 {
			t.Fatalf("items cost %v, warehouse fee %v — want Rp 10.000 and Rp 1.000", order.GetGoodsCost(), order.GetWarehouseFee())
		}

		if w.sees(t, ioaWarehouse1, order.GetId()) != sellingv1.OrderStatus_ORDER_STATUS_PENDING {
			t.Fatalf("Warehouse 1 does not see order %d pending", order.GetId())
		}

		if !ioaIncluded(w.labels(t, ioaOwnerOf(ioaWarehouse1), false, false, order.GetId()), order.GetId()) {
			t.Fatalf("Warehouse 1 could not print order %d's receipt", order.GetId())
		}

		w.fold(t)

		if got := todaysData(t, w.analytic, ioaSelling1, metricCreated)[0].GetCreatedSummary().GetCreatedCount(); got != 1 {
			t.Fatalf("orders created today = %d, want 1", got)
		}
	})
}

// 15 · selling:all creates an order of Product 2 of Selling 2 (cross, return map chosen), debt to Selling 2 Rp 100.000
// at limit Rp 100.000 → order refused · message names team, debt and limit.
func TestInventoryOrderAcceptance_15_TheCrossTeamsLimitRefusesTheOrder(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		ioaReturnMap(t, w.db, ioaProduct2, ioaProduct1)
		w.credit.block = &selling_v1.CreditBlock{CreditorTeamID: ioaSelling2, Debt: 100_000, Limit: 100_000}

		_, err := w.orders.OrderCreate(context.Background(), ioaAs(t, w, who.person, w.ioaCreate(ioaProduct2, 1)))
		msg := ioaRefusal(t, who, err)

		if !slices.Contains(w.credit.asked, ioaSelling2) {
			t.Fatalf("the ledger was asked about %v, want Selling 2 among them", w.credit.asked)
		}

		if !strings.Contains(msg, "Selling 2") || strings.Count(msg, "Rp 100.000") < 2 {
			t.Fatalf("message %q — want it to name Selling 2, the debt Rp 100.000 and the limit Rp 100.000", msg)
		}

		if ioaOrderCount(t, w.db) != 0 {
			t.Fatalf("an order was stored")
		}
	})
}

// 19 · selling:all creates an order of Product 2 of Selling 2 (cross), no return map → cannot create order.
func TestInventoryOrderAcceptance_19_ACrossLineWithNoReturnMapIsRefused(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		_, err := w.orders.OrderCreate(context.Background(), ioaAs(t, w, who.person, w.ioaCreate(ioaProduct2, 1)))
		ioaRefusal(t, who, err)

		if ioaOrderCount(t, w.db) != 0 || w.picker.calls != 0 {
			t.Fatalf("an order was stored or stock was taken (%d takes)", w.picker.calls)
		}
	})
}

// 21 · selling:all creates an order of Product 1, no return warehouse set → order refused · message says to set return
// warehouse.
func TestInventoryOrderAcceptance_21_NoReturnWarehouseRefusesTheOrder(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		takeReturnWarehouse(t, w.db, ioaSelling1)

		_, err := w.orders.OrderCreate(context.Background(), ioaAs(t, w, who.person, w.ioaCreate(ioaProduct1, 1)))
		msg := ioaRefusal(t, who, err)

		if !strings.Contains(strings.ToLower(msg), "return warehouse") || !strings.Contains(strings.ToLower(msg), "set") {
			t.Fatalf("message %q — want it to say to set the return warehouse", msg)
		}

		if ioaOrderCount(t, w.db) != 0 {
			t.Fatalf("an order was stored")
		}
	})
}

func ioaReturnMap(t *testing.T, db *gorm.DB, shared, own uint64) {
	t.Helper()

	now := time.Now()

	err := db.Create(&selling_service_models.ProductReturnMap{
		TeamID: ioaSelling1, SharedProductID: shared, OwnProductID: own, CreatedAt: now, UpdatedAt: now,
	}).Error
	if err != nil {
		t.Fatalf("seed the return map %d → %d: %v", shared, own, err)
	}
}

func ioaOrderCount(t *testing.T, db *gorm.DB) int64 {
	t.Helper()

	var n int64

	err := db.Model(&selling_service_models.Order{}).Where("team_id = ?", ioaSelling1).Count(&n).Error
	if err != nil {
		t.Fatalf("count orders: %v", err)
	}

	return n
}

// ── cancel ─────────────────────────────────────────────────────────────────────────────────────────────────────────

func (w *ioaWorld) cancel(t *testing.T, who ioaCaller, orderID uint64) error {
	t.Helper()

	_, err := w.orders.OrderCancel(context.Background(), ioaAs(t, w, who.person, &sellingv1.OrderCancelRequest{
		TeamId: who.team, OrderId: orderID,
	}))

	return err
}

// 24 · selling:all cancels a pending order of Product 1 → warehouse sees order cancelled · cancel recorded in analytic
// metric. (Stock, liability, settlement, supplier: the integration rows, app_development.)
func TestInventoryOrderAcceptance_24_CancelReachesTheWarehouseAndTheMetric(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.place(t, ioaProduct1, 1)

		err := w.cancel(t, who, order.GetId())
		if err != nil {
			t.Fatalf("%s's OrderCancel: %v", who.name, err)
		}

		if got := w.sees(t, ioaWarehouse1, order.GetId()); got != sellingv1.OrderStatus_ORDER_STATUS_CANCEL {
			t.Fatalf("Warehouse 1 sees order %d as %v, want CANCEL", order.GetId(), got)
		}

		w.fold(t)

		if got := todaysData(t, w.analytic, ioaSelling1, metricCancelled)[0].GetCancelSummary().GetCancelCount(); got != 1 {
			t.Fatalf("orders cancelled today = %d, want 1", got)
		}
	})
}

// 26 · selling:all cancels a pending order of Product 2 of Selling 2 (cross) → status changed from pending to cancelled.
func TestInventoryOrderAcceptance_26_ACrossOrderIsCancelled(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		ioaReturnMap(t, w.db, ioaProduct2, ioaProduct1)
		order := w.place(t, ioaProduct2, 1)

		if order.GetStatus() != sellingv1.OrderStatus_ORDER_STATUS_PENDING {
			t.Fatalf("the order starts %v, want PENDING", order.GetStatus())
		}

		err := w.cancel(t, who, order.GetId())
		if err != nil {
			t.Fatalf("%s's OrderCancel: %v", who.name, err)
		}

		if got := w.detail(t, who, order.GetId()).GetStatus(); got != sellingv1.OrderStatus_ORDER_STATUS_CANCEL {
			t.Fatalf("status %v, want CANCEL", got)
		}
	})
}

// 30 · selling:all cancels a processed order → cannot cancel order.
func TestInventoryOrderAcceptance_30_AProcessedOrderCannotBeCancelled(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToProcessed)

		ioaRefusal(t, who, w.cancel(t, who, order.GetId()))

		if got := w.detail(t, who, order.GetId()).GetStatus(); got != sellingv1.OrderStatus_ORDER_STATUS_PROCESSED {
			t.Fatalf("status %v after the refused cancel, want PROCESSED", got)
		}
	})
}

// ── draft ──────────────────────────────────────────────────────────────────────────────────────────────────────────

// 34 · selling:all clears 1 draft → draft removed from drafts.
func TestInventoryOrderAcceptance_34_ADeletedDraftLeavesTheDrafts(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		draftID := pushRef(t, w.svc, who.person, "SHP-IOA-34")

		_, err := w.drafts.OrderDraftDelete(context.Background(), ioaAs(t, w, who.person, &sellingv1.OrderDraftDeleteRequest{
			TeamId: ioaSelling1, DraftIds: []uint64{draftID},
		}))
		if err != nil {
			t.Fatalf("%s's OrderDraftDelete: %v", who.name, err)
		}

		res, err := w.drafts.OrderDraftList(context.Background(), ioaAs(t, w, who.person, &sellingv1.OrderDraftListRequest{
			TeamId: ioaSelling1, Page: &commonv1.CommonPagination{Page: 1, Limit: 50},
		}))
		if err != nil {
			t.Fatalf("%s's OrderDraftList: %v", who.name, err)
		}

		for _, id := range res.Msg.GetIds() {
			if id == draftID {
				t.Fatalf("draft %d is still in the drafts", draftID)
			}
		}

		_, err = draftDetail(t, w.svc, who.person, ioaSelling1, draftID)
		if connect.CodeOf(err) != connect.CodeNotFound {
			t.Fatalf("the deleted draft's detail: %v, want NotFound", err)
		}
		wantRefusal(t, err, "draft_not_found")
	})
}

// ── edit ───────────────────────────────────────────────────────────────────────────────────────────────────────────

func (w *ioaWorld) editReceipt(t *testing.T, who ioaCaller, orderID uint64, code *string, documentID string) {
	t.Helper()

	req := &sellingv1.OrderReceiptUpdateRequest{TeamId: who.team, OrderId: orderID, ReceiptCode: code}
	if documentID != "" {
		w.label(t, documentID)
		req.Receipt = &sellingv1.OrderReceipt{DocumentId: documentID, Filename: documentID + ".pdf", MimeType: "application/pdf"}
	}

	_, err := w.orders.OrderReceiptUpdate(context.Background(), ioaAs(t, w, who.person, req))
	if err != nil {
		t.Fatalf("%s's OrderReceiptUpdate: %v", who.name, err)
	}
}

// 37 · selling:all fixes a pending order's resi → warehouse sees new resi · receipt scan finds order by new resi.
func TestInventoryOrderAcceptance_37_TheWarehouseFindsTheNewResi(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.place(t, ioaProduct1, 1)
		fresh := "JNE-BARU-37"

		w.editReceipt(t, who, order.GetId(), str(fresh), "")

		warehouse := ioaOwnerOf(ioaWarehouse1)
		if got := w.detail(t, warehouse, order.GetId()).GetReceiptCode(); got != fresh {
			t.Fatalf("Warehouse 1 sees resi %q, want %q", got, fresh)
		}

		found := w.list(t, warehouse, &sellingv1.OrderListFilter{Search: fresh})
		if _, ok := found[order.GetId()]; !ok || len(found) != 1 {
			t.Fatalf("Warehouse 1's scan of %q finds %v, want order %d", fresh, found, order.GetId())
		}
	})
}

// 39 · selling:all uploads a new label file for a processed order → label change shown in order timeline · warehouse
// prints new label.
func TestInventoryOrderAcceptance_39_ANewLabelIsOnTheTimelineAndInThePrint(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToProcessed)
		before := len(w.detail(t, who, order.GetId()).GetTimelineLogs())

		w.editReceipt(t, who, order.GetId(), nil, "ioa-label-39")

		after := w.detail(t, who, order.GetId())
		rows := after.GetTimelineLogs()

		if len(rows) != before+1 || rows[len(rows)-1].GetStatus() != sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED ||
			!strings.Contains(strings.ToLower(rows[len(rows)-1].GetNote()), "label") {
			t.Fatalf("timeline after the edit %v — want one new note row about the label", rows)
		}

		w.linker.asked = nil

		if !ioaIncluded(w.labels(t, ioaOwnerOf(ioaWarehouse1), false, false, order.GetId()), order.GetId()) ||
			!slices.Contains(w.linker.asked, "ioa-label-39") || slices.Contains(w.linker.asked, ioaLabel) {
			t.Fatalf("Warehouse 1's print read %v, want the new label ioa-label-39 only", w.linker.asked)
		}
	})
}

// 40 · selling:all changes a picked order's resi and label file at once → resi and label changed.
func TestInventoryOrderAcceptance_40_ResiAndLabelInOneEdit(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToPacked)

		w.editReceipt(t, who, order.GetId(), str("JNE-BARU-40"), "ioa-label-40")

		got := w.detail(t, who, order.GetId())
		if got.GetReceiptCode() != "JNE-BARU-40" || got.GetReceipt().GetDocumentId() != "ioa-label-40" {
			t.Fatalf("resi %q, label %q — want JNE-BARU-40 and ioa-label-40", got.GetReceiptCode(), got.GetReceipt().GetDocumentId())
		}
	})
}

// 42 · selling:all uploads the right label for a picked order whose wrong label was already printed → label changed.
func TestInventoryOrderAcceptance_42_ThePrintedWrongLabelIsReplaced(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToPacked)
		w.labels(t, ioaOwnerOf(ioaWarehouse1), false, true, order.GetId())

		w.editReceipt(t, who, order.GetId(), nil, "ioa-label-42")

		if got := w.detail(t, who, order.GetId()).GetReceipt().GetDocumentId(); got != "ioa-label-42" {
			t.Fatalf("label %q, want ioa-label-42", got)
		}
	})
}

func (w *ioaWorld) note(t *testing.T, who ioaCaller, orderID uint64, note string) {
	t.Helper()

	_, err := w.orders.OrderNoteCreate(context.Background(), ioaAs(t, w, who.person, &sellingv1.OrderNoteCreateRequest{
		TeamId: who.team, OrderId: orderID, Note: note,
	}))
	if err != nil {
		t.Fatalf("%s's OrderNoteCreate: %v", who.name, err)
	}
}

// ioaNoteRow is the order's note row carrying `note`, as `order` carries it.
func ioaNoteRow(order *sellingv1.Order, note string) *sellingv1.OrderTimelineLog {
	for _, row := range order.GetTimelineLogs() {
		if row.GetStatus() == sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED && row.GetNote() == note {
			return row
		}
	}

	return nil
}

// 46 · selling:all leaves a note on a pending order → warehouse sees note.
func TestInventoryOrderAcceptance_46_TheWarehouseSeesTheSellersNote(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.place(t, ioaProduct1, 1)

		w.note(t, who, order.GetId(), "kirim sebelum jam 3")

		row := ioaNoteRow(w.detail(t, ioaOwnerOf(ioaWarehouse1), order.GetId()), "kirim sebelum jam 3")
		if row == nil || row.GetFrom() != sellingv1.OrderTimelineFrom_ORDER_TIMELINE_FROM_SELLING {
			t.Fatalf("Warehouse 1 sees the note row %v, want it, from the selling team", row)
		}
	})
}

// 47 · warehouse:all leaves a note on a processed order → note shown in order timeline · note shown as from warehouse ·
// selling team sees note.
func TestInventoryOrderAcceptance_47_TheWarehousesNoteIsMarkedAndReachesTheSeller(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToProcessed)

		w.note(t, who, order.GetId(), "stok rak 1 tinggal 1")

		if row := ioaNoteRow(w.detail(t, who, order.GetId()), "stok rak 1 tinggal 1"); row == nil ||
			row.GetFrom() != sellingv1.OrderTimelineFrom_ORDER_TIMELINE_FROM_WAREHOUSE {
			t.Fatalf("the warehouse's own timeline holds %v, want the note from the warehouse", row)
		}

		if row := ioaNoteRow(w.detail(t, ioaOwnerOf(ioaSelling1), order.GetId()), "stok rak 1 tinggal 1"); row == nil ||
			row.GetFrom() != sellingv1.OrderTimelineFrom_ORDER_TIMELINE_FROM_WAREHOUSE {
			t.Fatalf("Selling 1 sees %v, want the warehouse's note", row)
		}
	})
}

// ── print ──────────────────────────────────────────────────────────────────────────────────────────────────────────

// 49 · warehouse:all prints several pending orders' receipts, unboxing warning on → labels printed in one session ·
// unboxing video warning printed.
func TestInventoryOrderAcceptance_49_OnePrintOfSeveralWithTheWarning(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		a, b := w.placeLabelled(t, "ioa-label-a"), w.placeLabelled(t, "ioa-label-b")

		res := w.labels(t, who, true, false, a.GetId(), b.GetId())

		if res.GetUrl() == "" || len(w.linker.stored) != 1 || !ioaIncluded(res, a.GetId()) || !ioaIncluded(res, b.GetId()) {
			t.Fatalf("print = %+v, %d files stored — want both labels in one merged file", res, len(w.linker.stored))
		}

		stamped, pages := stampedLabelPages(t, w.linker.stored[0], selling_v1.UnboxingWarning)
		if pages != 2 || stamped != 2 {
			t.Fatalf("%d of %d pages carry the unboxing warning, want 2 of 2", stamped, pages)
		}
	})
}

// 50 · warehouse:all prints several pending orders' receipts, unboxing warning off → labels printed without unboxing
// warning.
func TestInventoryOrderAcceptance_50_ThePrintWithTheWarningOff(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		a, b := w.placeLabelled(t, "ioa-label-a"), w.placeLabelled(t, "ioa-label-b")

		res := w.labels(t, who, false, false, a.GetId(), b.GetId())
		if len(w.linker.stored) != 1 || !ioaIncluded(res, a.GetId()) || !ioaIncluded(res, b.GetId()) {
			t.Fatalf("print = %+v — want both labels", res)
		}

		stamped, pages := stampedLabelPages(t, w.linker.stored[0], selling_v1.UnboxingWarning)
		if pages != 2 || stamped != 0 {
			t.Fatalf("%d of %d pages carry the unboxing warning, want none", stamped, pages)
		}
	})
}

// 53 · warehouse:all reprints a processed order's receipt → label printed · status unchanged.
func TestInventoryOrderAcceptance_53_AReprintMovesNothing(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToProcessed)

		if !ioaIncluded(w.labels(t, who, false, true, order.GetId()), order.GetId()) {
			t.Fatalf("the reprint did not carry order %d's label", order.GetId())
		}

		if got := w.detail(t, who, order.GetId()).GetStatus(); got != sellingv1.OrderStatus_ORDER_STATUS_PROCESSED {
			t.Fatalf("status %v after the reprint, want PROCESSED", got)
		}
	})
}

// ── confirm, back to pending, pick ─────────────────────────────────────────────────────────────────────────────────

// 55 · warehouse:all confirms a pending order → selling team sees order processed · confirm recorded in analytic metric
// · package can be validated.
func TestInventoryOrderAcceptance_55_TheConfirm(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.place(t, ioaProduct1, 1)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, "", order.GetId())

		if got := w.sees(t, ioaSelling1, order.GetId()); got != sellingv1.OrderStatus_ORDER_STATUS_PROCESSED {
			t.Fatalf("Selling 1 sees %v, want PROCESSED", got)
		}

		if got := w.movesToday(t)["confirmed_count"]; got != 1 {
			t.Fatalf("confirmed today = %d, want 1", got)
		}

		// The next step, the package's validation (Set Picked), is now open to the warehouse.
		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_PACKED, "", order.GetId())
	})
}

// 57 · warehouse:all confirms several pending orders → confirm recorded in each order timeline · selling team sees every
// order processed.
func TestInventoryOrderAcceptance_57_AConfirmOfSeveral(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		a, b := w.place(t, ioaProduct1, 1), w.place(t, ioaProduct1, 1)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, "", a.GetId(), b.GetId())

		for _, id := range []uint64{a.GetId(), b.GetId()} {
			if !ioaTimelineHas(w.detail(t, who, id), sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, "") {
				t.Fatalf("order %d's timeline has no confirm", id)
			}

			if got := w.sees(t, ioaSelling1, id); got != sellingv1.OrderStatus_ORDER_STATUS_PROCESSED {
				t.Fatalf("Selling 1 sees order %d %v, want PROCESSED", id, got)
			}
		}
	})
}

// 59 · warehouse:all hands a processed order back to pending (goods missing on rack, a note) → selling team sees order
// pending · back to pending recorded in analytic metric · order can be cancelled.
func TestInventoryOrderAcceptance_59_BackToPendingFromProcessed(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToProcessed)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_PENDING, "barang tidak ada di rak", order.GetId())

		if got := w.sees(t, ioaSelling1, order.GetId()); got != sellingv1.OrderStatus_ORDER_STATUS_PENDING {
			t.Fatalf("Selling 1 sees %v, want PENDING", got)
		}

		if got := w.movesToday(t)["back_to_pending_count"]; got != 1 {
			t.Fatalf("back to pending today = %d, want 1", got)
		}

		err := w.cancel(t, ioaOwnerOf(ioaSelling1), order.GetId())
		if err != nil {
			t.Fatalf("the order handed back cannot be cancelled: %v", err)
		}
	})
}

// 60 · warehouse:all hands a picked order back to pending (cancelled on the platform, goods back on the rack, a note) →
// status changed from picked to pending · note shown in order timeline.
func TestInventoryOrderAcceptance_60_BackToPendingFromPicked(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToPacked)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_PENDING, "dibatalkan di platform", order.GetId())

		got := w.detail(t, who, order.GetId())
		if got.GetStatus() != sellingv1.OrderStatus_ORDER_STATUS_PENDING {
			t.Fatalf("status %v, want PENDING", got.GetStatus())
		}

		if !ioaTimelineHas(got, sellingv1.OrderStatus_ORDER_STATUS_PENDING, "dibatalkan di platform") {
			t.Fatalf("the timeline %v does not show the note on the move back", got.GetTimelineLogs())
		}
	})
}

// 62 · warehouse:all bulk-picks several processed orders (grouped by product) → order stays processed.
func TestInventoryOrderAcceptance_62_TheBulkPickReadMovesNothing(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		a, b := w.placed(t, ioaToProcessed), w.placed(t, ioaToProcessed)

		res, err := w.orders.OrderPickLines(context.Background(), ioaAs(t, w, who.person, &sellingv1.OrderPickLinesRequest{
			TeamId: who.team, OrderIds: []uint64{a.GetId(), b.GetId()},
		}))
		if err != nil || len(res.Msg.GetOrders()) != 2 {
			t.Fatalf("%s's OrderPickLines: %v (%d orders)", who.name, err, len(res.Msg.GetOrders()))
		}

		for _, id := range []uint64{a.GetId(), b.GetId()} {
			if got := w.detail(t, who, id).GetStatus(); got != sellingv1.OrderStatus_ORDER_STATUS_PROCESSED {
				t.Fatalf("order %d is %v after the pick list, want PROCESSED", id, got)
			}
		}
	})
}

// 65 · warehouse:all validates a processed order's package (all items scanned) → pick recorded in order timeline ·
// selling team sees order picked · pick recorded in analytic metric · order can be handed over.
func TestInventoryOrderAcceptance_65_SetPicked(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToProcessed)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_PACKED, "", order.GetId())

		if !ioaTimelineHas(w.detail(t, who, order.GetId()), sellingv1.OrderStatus_ORDER_STATUS_PACKED, "") {
			t.Fatalf("the timeline has no pick row")
		}

		if got := w.sees(t, ioaSelling1, order.GetId()); got != sellingv1.OrderStatus_ORDER_STATUS_PACKED {
			t.Fatalf("Selling 1 sees %v, want PACKED (picked)", got)
		}

		if got := w.movesToday(t)["packed_count"]; got != 1 {
			t.Fatalf("picked today = %d, want 1", got)
		}

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, "", order.GetId())
	})
}

// 67 · warehouse:all validates a processed order's package (2 racks, all items scanned) → status changed from processed
// to picked.
func TestInventoryOrderAcceptance_67_ProcessedToPicked(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToProcessed)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_PACKED, "", order.GetId())

		if got := w.detail(t, who, order.GetId()).GetStatus(); got != sellingv1.OrderStatus_ORDER_STATUS_PACKED {
			t.Fatalf("status %v, want PACKED (picked)", got)
		}
	})
}

// 74 · warehouse:all sets picked an order another person already set picked → set picked refused · message says already
// picked (the server's word for the status is "packed": the acceptance file's "picked").
func TestInventoryOrderAcceptance_74_AlreadyPicked(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToPacked)

		got := w.move(t, who, sellingv1.OrderStatus_ORDER_STATUS_PACKED, "", order.GetId())
		if got[0].GetMoved() || !strings.Contains(got[0].GetRefusedReason(), "already packed") {
			t.Fatalf("result %+v — want refused, saying it is already packed (picked)", got[0])
		}
	})
}

// ── hand over ──────────────────────────────────────────────────────────────────────────────────────────────────────

// 76 · warehouse:all hands a picked order to the courier (receipt scan, bulk off) → hand over recorded in order timeline
// · selling team sees order shipping · hand over recorded in analytic metric · order can be marked shipped.
func TestInventoryOrderAcceptance_76_TheHandover(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToPacked)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, "", order.GetId())

		if !ioaTimelineHas(w.detail(t, who, order.GetId()), sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, "") {
			t.Fatalf("the timeline has no handover row")
		}

		if got := w.sees(t, ioaSelling1, order.GetId()); got != sellingv1.OrderStatus_ORDER_STATUS_SHIPPING {
			t.Fatalf("Selling 1 sees %v, want SHIPPING", got)
		}

		if got := w.movesToday(t)["handed_over_count"]; got != 1 {
			t.Fatalf("handed over today = %d, want 1", got)
		}

		w.moved(t, ioaOwnerOf(ioaSelling1), sellingv1.OrderStatus_ORDER_STATUS_SHIPPED, "", order.GetId())
	})
}

// 79 · warehouse:all hands several picked orders over (receipt scans, bulk on) → hand over recorded in each order
// timeline.
func TestInventoryOrderAcceptance_79_ABulkHandoverWritesEachTimeline(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		a, b := w.placed(t, ioaToPacked), w.placed(t, ioaToPacked)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, "", a.GetId(), b.GetId())

		for _, id := range []uint64{a.GetId(), b.GetId()} {
			if !ioaTimelineHas(w.detail(t, who, id), sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, "") {
				t.Fatalf("order %d's timeline has no handover row", id)
			}
		}
	})
}

// 80 · warehouse:all hands several picked orders over, selected from the list → status of every order changed from
// picked to shipping.
func TestInventoryOrderAcceptance_80_EverySelectedOrderIsShipping(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		a, b := w.placed(t, ioaToPacked), w.placed(t, ioaToPacked)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, "", a.GetId(), b.GetId())

		for _, id := range []uint64{a.GetId(), b.GetId()} {
			if got := w.detail(t, who, id).GetStatus(); got != sellingv1.OrderStatus_ORDER_STATUS_SHIPPING {
				t.Fatalf("order %d is %v, want SHIPPING", id, got)
			}
		}
	})
}

// 90 · warehouse:all scans the OLD label of a picked order whose resi changed after its label was printed → scan marked
// not found: the receipt search finds no order by the old resi.
func TestInventoryOrderAcceptance_90_TheOldResiFindsNothing(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToPacked)
		old := w.detail(t, who, order.GetId()).GetReceiptCode()
		w.labels(t, ioaOwnerOf(ioaWarehouse1), false, true, order.GetId())

		w.editReceipt(t, ioaOwnerOf(ioaSelling1), order.GetId(), str("JNE-BARU-90"), "ioa-label-90")

		if old == "" {
			t.Fatalf("the order had no resi to change")
		}

		if found := w.list(t, who, &sellingv1.OrderListFilter{Search: old}); len(found) != 0 {
			t.Fatalf("the scan of the old resi %q finds %v, want nothing", old, found)
		}
	})
}

// ── delivery ───────────────────────────────────────────────────────────────────────────────────────────────────────

// 98 · selling:all marks a shipping order shipped → shipped recorded in order timeline · warehouse sees order shipped ·
// shipped recorded in analytic metric · order can be completed.
func TestInventoryOrderAcceptance_98_MarkShipped(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToShipping)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_SHIPPED, "", order.GetId())

		if !ioaTimelineHas(w.detail(t, who, order.GetId()), sellingv1.OrderStatus_ORDER_STATUS_SHIPPED, "") {
			t.Fatalf("the timeline has no shipped row")
		}

		if got := w.sees(t, ioaWarehouse1, order.GetId()); got != sellingv1.OrderStatus_ORDER_STATUS_SHIPPED {
			t.Fatalf("Warehouse 1 sees %v, want SHIPPED", got)
		}

		if got := w.movesToday(t)["shipped_count"]; got != 1 {
			t.Fatalf("shipped today = %d, want 1", got)
		}

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_COMPLETED, "", order.GetId())
	})
}

// 100 · selling:all completes a shipped order → warehouse sees order completed · complete recorded in analytic metric.
func TestInventoryOrderAcceptance_100_Complete(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToShipped)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_COMPLETED, "", order.GetId())

		if got := w.sees(t, ioaWarehouse1, order.GetId()); got != sellingv1.OrderStatus_ORDER_STATUS_COMPLETED {
			t.Fatalf("Warehouse 1 sees %v, want COMPLETED", got)
		}

		if got := w.movesToday(t)["completed_count"]; got != 1 {
			t.Fatalf("completed today = %d, want 1", got)
		}
	})
}

// ── return ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// acceptAll is the return warehouse's accept of every unit back on a rack (in-process, by its owner).
func (w *ioaWorld) acceptAll(t *testing.T, orderID uint64) error {
	t.Helper()

	items := w.detail(t, ioaOwnerOf(ioaWarehouse1), orderID).GetItems()
	_, err := acceptReturn(w.svc, asUser(ioaPerson(ioaWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_OWNER)), ioaWarehouse1, orderID, whole(items), nil)

	return err
}

// 102 · selling:all returns a shipped order (Warehouse 1 its return warehouse) → return warehouse sees order return ·
// return recorded in analytic metric · return can be accepted.
func TestInventoryOrderAcceptance_102_ReturnAShippedOrder(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToShipped)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_RETURN, "", order.GetId())

		listed := w.list(t, ioaOwnerOf(ioaWarehouse1), &sellingv1.OrderListFilter{Status: sellingv1.OrderStatus_ORDER_STATUS_RETURN})
		if listed[order.GetId()] != sellingv1.OrderStatus_ORDER_STATUS_RETURN {
			t.Fatalf("Warehouse 1's returns list %v, want order %d", listed, order.GetId())
		}

		w.fold(t)

		if got := todaysData(t, w.analytic, ioaSelling1, metricReturnCreated)[0].GetReturnCreatedSummary().GetReturnCreatedCount(); got != 1 {
			t.Fatalf("returns today = %d, want 1", got)
		}

		err := w.acceptAll(t, order.GetId())
		if err != nil {
			t.Fatalf("the return cannot be accepted: %v", err)
		}
	})
}

// 103, 104, 105 · selling:all returns a shipping / problem / completed order → status changed from it to return.
func TestInventoryOrderAcceptance_103_ReturnAShippingOrder(t *testing.T) {
	ioaReturnFrom(t, ioaToShipping)
}

func TestInventoryOrderAcceptance_104_ReturnAProblemOrder(t *testing.T) {
	ioaReturnFrom(t, ioaToProblem)
}

func TestInventoryOrderAcceptance_105_ReturnACompletedOrder(t *testing.T) {
	ioaReturnFrom(t, ioaToCompleted)
}

func ioaReturnFrom(t *testing.T, path []sellingv1.OrderStatus) {
	t.Helper()

	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, path)
		from := path[len(path)-1]

		if got := w.detail(t, who, order.GetId()).GetStatus(); got != from {
			t.Fatalf("the order starts %v, want %v", got, from)
		}

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_RETURN, "", order.GetId())

		if got := w.detail(t, who, order.GetId()).GetStatus(); got != sellingv1.OrderStatus_ORDER_STATUS_RETURN {
			t.Fatalf("status %v, want RETURN", got)
		}
	})
}

// 107 · warehouse:all returns a shipped order whose parcel came back to Warehouse 1 before the return was claimed →
// return recorded in order timeline · selling team sees order return · return can be accepted · stock unchanged until
// the return is accepted.
func TestInventoryOrderAcceptance_107_TheWarehouseForcesAReturn(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToShipped)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_RETURN, "paket sudah di gudang", order.GetId())

		if !ioaTimelineHas(w.detail(t, who, order.GetId()), sellingv1.OrderStatus_ORDER_STATUS_RETURN, "") {
			t.Fatalf("the timeline has no return row")
		}

		if got := w.sees(t, ioaSelling1, order.GetId()); got != sellingv1.OrderStatus_ORDER_STATUS_RETURN {
			t.Fatalf("Selling 1 sees %v, want RETURN", got)
		}

		if len(w.picker.stockReturns) != 0 || len(w.picker.returned) != 0 {
			t.Fatalf("the forced return moved stock (%d returns, %d releases), want none before the accept",
				len(w.picker.stockReturns), len(w.picker.returned))
		}

		err := w.acceptAll(t, order.GetId())
		if err != nil || len(w.picker.stockReturns) != 1 {
			t.Fatalf("the accept: %v, %d stock returns — want it taken, the stock back once", err, len(w.picker.stockReturns))
		}
	})
}

// 108 · selling:all returns a picked order → cannot return order.
func TestInventoryOrderAcceptance_108_APickedOrderCannotBeReturned(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToPacked)

		got := w.move(t, who, sellingv1.OrderStatus_ORDER_STATUS_RETURN, "", order.GetId())
		if got[0].GetMoved() || got[0].GetRefusedReason() == "" {
			t.Fatalf("result %+v — want refused, with a reason", got[0])
		}

		if s := w.detail(t, who, order.GetId()).GetStatus(); s != sellingv1.OrderStatus_ORDER_STATUS_PACKED {
			t.Fatalf("status %v after the refused return, want PACKED", s)
		}
	})
}

func (w *ioaWorld) accept(t *testing.T, who ioaCaller, orderID uint64, lines []*sellingv1.OrderReturnAcceptLine) error {
	t.Helper()

	_, err := w.orders.OrderReturnAccept(context.Background(), ioaAs(t, w, who.person, &sellingv1.OrderReturnAcceptRequest{
		TeamId: who.team, OrderId: orderID, Lines: lines,
	}))

	return err
}

// 111 · warehouse:all accepts a return of 2 units of Product 1, all returned, onto Rack 1 → selling team sees order
// return completed · return arrival recorded in analytic metric. (The stock: app_development.)
func TestInventoryOrderAcceptance_111_TheAccept(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.place(t, ioaProduct1, 2)
		w.walk(t, order.GetId(), ioaToReturn...)

		err := w.accept(t, who, order.GetId(), whole(order.GetItems()))
		if err != nil {
			t.Fatalf("%s's OrderReturnAccept: %v", who.name, err)
		}

		if got := w.sees(t, ioaSelling1, order.GetId()); got != sellingv1.OrderStatus_ORDER_STATUS_RETURN_COMPLETED {
			t.Fatalf("Selling 1 sees %v, want RETURN_COMPLETED", got)
		}

		w.fold(t)

		if got := todaysData(t, w.analytic, ioaSelling1, metricReturnArrived)[0].GetReturnArrivedSummary().GetReturnArrivedCount(); got != 1 {
			t.Fatalf("returns arrived today = %d, want 1", got)
		}
	})
}

// 113 · warehouse:all accepts a return of 3 units, 1 broken (thrown away), 1 missing → broken and missing items shown in
// order timeline.
func TestInventoryOrderAcceptance_113_BrokenAndMissingOnTheTimeline(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.place(t, ioaProduct1, 3)
		w.walk(t, order.GetId(), ioaToReturn...)

		err := w.accept(t, who, order.GetId(), []*sellingv1.OrderReturnAcceptLine{counted(order.GetItems()[0], 1, 1, "")})
		if err != nil {
			t.Fatalf("%s's OrderReturnAccept: %v", who.name, err)
		}

		var row *sellingv1.OrderTimelineLog
		for _, r := range w.detail(t, ioaOwnerOf(ioaSelling1), order.GetId()).GetTimelineLogs() {
			if strings.Contains(r.GetNote(), "Missing") && strings.Contains(r.GetNote(), "Broken") {
				row = r
			}
		}

		if row == nil || !strings.Contains(row.GetNote(), "1 × ") {
			t.Fatalf("no timeline row names the 1 broken and the 1 missing unit (%v)", row)
		}
	})
}

// 118 · warehouse:all accepts at Warehouse 1 a return whose team moved its return warehouse to Warehouse 2 after the
// order was made → cannot accept return · message names new return warehouse · message says to keep parcel aside (the
// server's words: "the parcel waits here until it is carried there").
func TestInventoryOrderAcceptance_118_TheOldReturnWarehouseIsRefused(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.place(t, ioaProduct1, 1)
		w.walk(t, order.GetId(), ioaToReturn...)
		configureReturnWarehouse(t, w.db, ioaSelling1, ioaWarehouse2)

		msg := ioaRefusal(t, who, w.accept(t, who, order.GetId(), whole(order.GetItems())))

		if !strings.Contains(msg, "Warehouse 2") {
			t.Fatalf("message %q — want it to name Warehouse 2", msg)
		}

		// "keep parcel aside": the server says the parcel waits here until it is carried to the new return warehouse.
		if !strings.Contains(msg, "the parcel waits here") {
			t.Fatalf("message %q — want it to say the parcel waits here", msg)
		}

		if got := w.sees(t, ioaSelling1, order.GetId()); got != sellingv1.OrderStatus_ORDER_STATUS_RETURN || len(w.picker.stockReturns) != 0 {
			t.Fatalf("status %v, %d stock returns — want still RETURN, nothing stocked", got, len(w.picker.stockReturns))
		}
	})
}

// 123 · warehouse:all accepts a return with 1 broken unit, note "sobek di jahitan" → note copied onto the order's
// warehouse note.
func TestInventoryOrderAcceptance_123_TheBrokenNoteIsTheWarehousesNote(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.place(t, ioaProduct1, 1)
		w.walk(t, order.GetId(), ioaToReturn...)

		err := w.accept(t, who, order.GetId(), []*sellingv1.OrderReturnAcceptLine{counted(order.GetItems()[0], 1, 0, "sobek di jahitan")})
		if err != nil {
			t.Fatalf("%s's OrderReturnAccept: %v", who.name, err)
		}

		var note *sellingv1.OrderTimelineLog
		for _, r := range w.detail(t, ioaOwnerOf(ioaSelling1), order.GetId()).GetTimelineLogs() {
			if r.GetStatus() == sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED && strings.Contains(r.GetNote(), "sobek di jahitan") {
				note = r
			}
		}

		if note == nil || note.GetFrom() != sellingv1.OrderTimelineFrom_ORDER_TIMELINE_FROM_WAREHOUSE {
			t.Fatalf("note row %v — want the broken unit's note on a warehouse note", note)
		}
	})
}

// ── problem and lost ───────────────────────────────────────────────────────────────────────────────────────────────

// 125 · selling:all marks a shipped order as problem → warehouse sees order problem · problem recorded in analytic metric
// · dispute can be resolved.
func TestInventoryOrderAcceptance_125_MarkProblem(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToShipped)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_PROBLEM, "", order.GetId())

		if got := w.sees(t, ioaWarehouse1, order.GetId()); got != sellingv1.OrderStatus_ORDER_STATUS_PROBLEM {
			t.Fatalf("Warehouse 1 sees %v, want PROBLEM", got)
		}

		if got := w.movesToday(t)["problem_count"]; got != 1 {
			t.Fatalf("problems today = %d, want 1", got)
		}

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_COMPLETED, "", order.GetId())
	})
}

// 127 · selling:all resolves a dispute (problem order) → resolve recorded in order timeline · warehouse sees order
// completed · resolve recorded in analytic metric.
func TestInventoryOrderAcceptance_127_ResolveADispute(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToProblem)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_COMPLETED, "", order.GetId())

		if !ioaTimelineHas(w.detail(t, who, order.GetId()), sellingv1.OrderStatus_ORDER_STATUS_COMPLETED, "") {
			t.Fatalf("the timeline has no resolve row")
		}

		if got := w.sees(t, ioaWarehouse1, order.GetId()); got != sellingv1.OrderStatus_ORDER_STATUS_COMPLETED {
			t.Fatalf("Warehouse 1 sees %v, want COMPLETED", got)
		}

		moves := w.movesToday(t)
		if moves["disputes_resolved_count"] != 1 || moves["completed_count"] != 1 {
			t.Fatalf("today's moves %v — want 1 dispute resolved, counted as completed too", moves)
		}
	})
}

// 130 · selling:all marks a shipped order lost → lost recorded in order timeline · warehouse sees order lost · lost
// recorded in analytic metric.
func TestInventoryOrderAcceptance_130_MarkLost(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, ioaToShipped)

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_LOST, "", order.GetId())

		if !ioaTimelineHas(w.detail(t, who, order.GetId()), sellingv1.OrderStatus_ORDER_STATUS_LOST, "") {
			t.Fatalf("the timeline has no lost row")
		}

		if got := w.sees(t, ioaWarehouse1, order.GetId()); got != sellingv1.OrderStatus_ORDER_STATUS_LOST {
			t.Fatalf("Warehouse 1 sees %v, want LOST", got)
		}

		w.fold(t)

		if got := todaysData(t, w.analytic, ioaSelling1, metricLostCreated)[0].GetLostCreatedSummary().GetLostCreatedCount(); got != 1 {
			t.Fatalf("lost today = %d, want 1", got)
		}
	})
}

// 131, 132 · selling:all marks a problem / return order lost → status changed from it to lost.
func TestInventoryOrderAcceptance_131_AProblemOrderIsLost(t *testing.T) {
	ioaLostFrom(t, ioaToProblem)
}

func TestInventoryOrderAcceptance_132_AReturnOrderIsLost(t *testing.T) {
	ioaLostFrom(t, ioaToReturn)
}

func ioaLostFrom(t *testing.T, path []sellingv1.OrderStatus) {
	t.Helper()

	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		order := w.placed(t, path)

		if got := w.detail(t, who, order.GetId()).GetStatus(); got != path[len(path)-1] {
			t.Fatalf("the order starts %v, want %v", got, path[len(path)-1])
		}

		w.moved(t, who, sellingv1.OrderStatus_ORDER_STATUS_LOST, "", order.GetId())

		if got := w.detail(t, who, order.GetId()).GetStatus(); got != sellingv1.OrderStatus_ORDER_STATUS_LOST {
			t.Fatalf("status %v, want LOST", got)
		}
	})
}

// ── export ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// exportRows is OrderExport as the person — the file's rows, the header first.
func (w *ioaWorld) exportRows(t *testing.T, who ioaCaller, req *sellingv1.OrderExportRequest) [][]string {
	t.Helper()

	stream, err := w.orders.OrderExport(context.Background(), ioaAs(t, w, who.person, req))
	if err != nil {
		t.Fatalf("%s's OrderExport: %v", who.name, err)
	}
	defer stream.Close()

	for stream.Receive() {
	}

	if stream.Err() != nil {
		t.Fatalf("%s's OrderExport stream: %v", who.name, stream.Err())
	}

	run := ioaReadExport(t, w.exports.content)

	return run
}

// ioaBulk writes `n` orders of Selling 1 on Shop 1 at `status`, each Product 1 at Rp 10.000 with Warehouse 1's Rp 1.000
// fee, their Order IDs `ref`-0…; answers their ids.
func (w *ioaWorld) bulk(t *testing.T, n int, status, ref string) []uint64 {
	t.Helper()

	fee := 1_000.0
	orders := make([]selling_service_models.Order, 0, n)

	for i := range n {
		orders = append(orders, selling_service_models.Order{
			IdempotencyKey: newOrderKey(), TeamID: ioaSelling1, ShopID: w.shop1, WarehouseID: ioaWarehouse1, Status: status,
			OrderExternalRefID: fmt.Sprintf("%s-%03d", ref, i), ShipmentChannelID: testShipmentChannel,
			GoodsCost: 10_000, TotalCost: 11_000, WarehouseFee: &fee, PlatformTotal: testPlatformTotal,
			Address: &selling_service_models.OrderAddress{CustomerName: "Budi"},
		})
	}

	err := w.db.CreateInBatches(&orders, 100).Error
	if err != nil {
		t.Fatalf("write %d orders: %v", n, err)
	}

	ids := make([]uint64, 0, n)
	for _, o := range orders {
		ids = append(ids, o.ID)
	}

	return ids
}

// 136 · selling:all exports the shipped tab over several pages, each order Product 1 Rp 10.000 with Warehouse 1's fee
// Rp 1.000 → file shows money columns.
func TestInventoryOrderAcceptance_136_TheSellersFileCarriesTheMoney(t *testing.T) {
	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		ids := w.bulk(t, 205, "shipped", "IOA-136") // past one export step of 200 rows
		w.bulk(t, 1, "pending", "IOA-136-OTHER")

		rows := w.exportRows(t, who, &sellingv1.OrderExportRequest{
			TeamId: ioaSelling1, View: sellingv1.OrderExportView_ORDER_EXPORT_VIEW_SELLER,
			Filter: &sellingv1.OrderListFilter{Status: sellingv1.OrderStatus_ORDER_STATUS_SHIPPED},
		})

		if len(rows) != len(ids)+1 {
			t.Fatalf("the file holds %d rows, want the header and the %d shipped orders", len(rows), len(ids))
		}

		cost, fee := slices.Index(rows[0], "Goods cost"), slices.Index(rows[0], "Warehouse fee")
		if cost < 0 || fee < 0 {
			t.Fatalf("header %v — want the money columns Goods cost and Warehouse fee", rows[0])
		}

		for _, row := range rows[1:] {
			if !ioaAmount(row[cost], 10_000) || !ioaAmount(row[fee], 1_000) {
				t.Fatalf("row %v — want goods cost 10000 and warehouse fee 1000", row)
			}
		}
	})
}

// 137 · warehouse:all exports the picked tab searched by the Order ID 3 picked orders carry → file holds only the
// filtered orders · file shows no seller money.
func TestInventoryOrderAcceptance_137_TheWarehousesFileHonoursTheSearchAndHidesTheMoney(t *testing.T) {
	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		w.bulk(t, 3, "packed", "IOA-CARI")
		w.bulk(t, 2, "packed", "IOA-LAIN")
		w.bulk(t, 1, "pending", "IOA-CARI-PENDING")

		rows := w.exportRows(t, who, &sellingv1.OrderExportRequest{
			TeamId: ioaWarehouse1, View: sellingv1.OrderExportView_ORDER_EXPORT_VIEW_WAREHOUSE,
			Filter: &sellingv1.OrderListFilter{Status: sellingv1.OrderStatus_ORDER_STATUS_PACKED, Search: "IOA-CARI"},
		})

		if len(rows) != 4 {
			t.Fatalf("the file holds %d rows (%v), want the header and the 3 searched picked orders", len(rows), rows)
		}

		ref := slices.Index(rows[0], "Marketplace ref")
		for _, row := range rows[1:] {
			if ref < 0 || !strings.HasPrefix(row[ref], "IOA-CARI-0") {
				t.Fatalf("row %v is not one of the 3 searched orders", row)
			}
		}

		for _, name := range rows[0] {
			if name == "Goods cost" || name == "Warehouse fee" || name == "Platform total" {
				t.Fatalf("header %v carries the seller's money column %q", rows[0], name)
			}
		}

		for _, row := range rows[1:] {
			for _, cell := range row {
				if ioaAmount(cell, 10_000) || ioaAmount(cell, 11_000) || ioaAmount(cell, testPlatformTotal) {
					t.Fatalf("row %v carries a seller amount", row)
				}
			}
		}
	})
}

func ioaReadExport(t *testing.T, content []byte) [][]string {
	t.Helper()

	file, err := excelize.OpenReader(bytes.NewReader(content))
	if err != nil {
		t.Fatalf("open the exported file: %v", err)
	}

	rows, err := file.GetRows("Sheet1")
	if err != nil {
		t.Fatalf("read the exported rows: %v", err)
	}

	return rows
}

func ioaAmount(cell string, want float64) bool {
	var got float64

	_, err := fmt.Sscan(strings.ReplaceAll(cell, ",", ""), &got)

	return err == nil && got == want
}

// ── row 0 (go_only): each RPC admits only its end ──────────────────────────────────────────────────────────────────

// 0 · one request_policy check per RPC, through the real interceptor: the selling team's RPCs (OrderCreate, OrderCancel,
// OrderReceiptUpdate, OrderShopUpdate, OrderDraftDelete) refuse every warehouse role; the warehouse's (OrderReturnAccept,
// OrderLabels, OrderPrintByIds, OrderPickLines) refuse every selling role — each refusal the access check's own
// (PermissionDenied), before any handler. Both ends' admission to OrderStatusChange, OrderNoteCreate, OrderList,
// OrderDetail and OrderExport is each role's run of the givens above (and OrderList as the seller, here).
func TestInventoryOrderAcceptance_0_EachRPCAdmitsOnlyItsEnd(t *testing.T) {
	denied := func(t *testing.T, who ioaCaller, rpc string, err error) {
		t.Helper()

		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Fatalf("%s's %s: %v — want PermissionDenied by the access check", who.name, rpc, err)
		}
	}

	ioaEach(t, ioaWarehouse1, ioaWarehouseAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		ctx := context.Background()

		create := w.ioaCreate(ioaProduct1, 1)
		create.TeamId = who.team
		_, err := w.orders.OrderCreate(ctx, ioaAs(t, w, who.person, create))
		denied(t, who, "OrderCreate", err)

		_, err = w.orders.OrderCancel(ctx, ioaAs(t, w, who.person, &sellingv1.OrderCancelRequest{TeamId: who.team, OrderId: 1}))
		denied(t, who, "OrderCancel", err)

		_, err = w.orders.OrderReceiptUpdate(ctx, ioaAs(t, w, who.person, &sellingv1.OrderReceiptUpdateRequest{
			TeamId: who.team, OrderId: 1, ReceiptCode: str("JNE-0"),
		}))
		denied(t, who, "OrderReceiptUpdate", err)

		_, err = w.orders.OrderShopUpdate(ctx, ioaAs(t, w, who.person, &sellingv1.OrderShopUpdateRequest{TeamId: who.team, OrderId: 1, ShopId: 1}))
		denied(t, who, "OrderShopUpdate", err)

		_, err = w.drafts.OrderDraftDelete(ctx, ioaAs(t, w, who.person, &sellingv1.OrderDraftDeleteRequest{TeamId: who.team, DraftIds: []uint64{1}}))
		denied(t, who, "OrderDraftDelete", err)
	})

	ioaEach(t, ioaSelling1, ioaSellingAll, func(t *testing.T, w *ioaWorld, who ioaCaller) {
		ctx := context.Background()

		_, err := w.orders.OrderReturnAccept(ctx, ioaAs(t, w, who.person, &sellingv1.OrderReturnAcceptRequest{
			TeamId: who.team, OrderId: 1, Lines: []*sellingv1.OrderReturnAcceptLine{{OrderItemId: 1}},
		}))
		denied(t, who, "OrderReturnAccept", err)

		_, err = w.orders.OrderLabels(ctx, ioaAs(t, w, who.person, &sellingv1.OrderLabelsRequest{TeamId: who.team, OrderIds: []uint64{1}}))
		denied(t, who, "OrderLabels", err)

		_, err = w.orders.OrderPrintByIds(ctx, ioaAs(t, w, who.person, &sellingv1.OrderPrintByIdsRequest{TeamId: who.team, OrderIds: []uint64{1}}))
		denied(t, who, "OrderPrintByIds", err)

		_, err = w.orders.OrderPickLines(ctx, ioaAs(t, w, who.person, &sellingv1.OrderPickLinesRequest{TeamId: who.team, OrderIds: []uint64{1}}))
		denied(t, who, "OrderPickLines", err)

		// …and the seller's own list is read (the warehouse's is every warehouse given's).
		order := w.place(t, ioaProduct1, 1)
		if _, ok := w.list(t, who, &sellingv1.OrderListFilter{})[order.GetId()]; !ok {
			t.Fatalf("%s's OrderList does not carry order %d", who.name, order.GetId())
		}
	})
}

// ── go_only 0b · the move table ────────────────────────────────────────────────────────────────────────────────────

// ioaStatuses is every status an order can be in, as the order row stores it.
var ioaStatuses = []struct {
	status sellingv1.OrderStatus
	text   string
}{
	{sellingv1.OrderStatus_ORDER_STATUS_PENDING, "pending"},
	{sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, "processed"},
	{sellingv1.OrderStatus_ORDER_STATUS_CANCEL, "cancel"},
	{sellingv1.OrderStatus_ORDER_STATUS_PACKED, "packed"},
	{sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, "shipping"},
	{sellingv1.OrderStatus_ORDER_STATUS_SHIPPED, "shipped"},
	{sellingv1.OrderStatus_ORDER_STATUS_COMPLETED, "completed"},
	{sellingv1.OrderStatus_ORDER_STATUS_PROBLEM, "problem"},
	{sellingv1.OrderStatus_ORDER_STATUS_LOST, "lost"},
	{sellingv1.OrderStatus_ORDER_STATUS_RETURN, "return"},
	{sellingv1.OrderStatus_ORDER_STATUS_RETURN_COMPLETED, "return_completed"},
}

// ioaEnd is which end of an order may make a move: its warehouse, its selling team, or either.
type ioaEnd int

const (
	ioaByWarehouse ioaEnd = 1 << iota
	ioaBySelling
)

// ioaMoveTable is the owner's §Status Move (docs/business/order/context.md, picked = packed) RESTATED edge by edge — who
// makes it, and whether it needs a note — never read from the code's orderMoves, so a changed edge fails here. Pending →
// packed was added since (picked-stands-between-confirmed-and-packed): it confirms on the way. The two
// edges with their own actions are not in it: pending → cancel (OrderCancel) and return → return_completed
// (OrderReturnAccept).
var ioaMoveTable = map[[2]sellingv1.OrderStatus]struct {
	by   ioaEnd
	note bool
}{
	{sellingv1.OrderStatus_ORDER_STATUS_PENDING, sellingv1.OrderStatus_ORDER_STATUS_PROCESSED}: {by: ioaByWarehouse},
	{sellingv1.OrderStatus_ORDER_STATUS_PENDING, sellingv1.OrderStatus_ORDER_STATUS_PACKED}:    {by: ioaByWarehouse},
	{sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, sellingv1.OrderStatus_ORDER_STATUS_PENDING}: {by: ioaByWarehouse, note: true},
	{sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, sellingv1.OrderStatus_ORDER_STATUS_PACKED}:  {by: ioaByWarehouse},
	{sellingv1.OrderStatus_ORDER_STATUS_PACKED, sellingv1.OrderStatus_ORDER_STATUS_PENDING}:    {by: ioaByWarehouse, note: true},
	{sellingv1.OrderStatus_ORDER_STATUS_PACKED, sellingv1.OrderStatus_ORDER_STATUS_SHIPPING}:   {by: ioaByWarehouse},
	{sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, sellingv1.OrderStatus_ORDER_STATUS_SHIPPED}:  {by: ioaBySelling},
	{sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, sellingv1.OrderStatus_ORDER_STATUS_RETURN}:   {by: ioaBySelling | ioaByWarehouse},
	{sellingv1.OrderStatus_ORDER_STATUS_SHIPPED, sellingv1.OrderStatus_ORDER_STATUS_COMPLETED}: {by: ioaBySelling},
	{sellingv1.OrderStatus_ORDER_STATUS_SHIPPED, sellingv1.OrderStatus_ORDER_STATUS_PROBLEM}:   {by: ioaBySelling},
	{sellingv1.OrderStatus_ORDER_STATUS_SHIPPED, sellingv1.OrderStatus_ORDER_STATUS_LOST}:      {by: ioaBySelling},
	{sellingv1.OrderStatus_ORDER_STATUS_SHIPPED, sellingv1.OrderStatus_ORDER_STATUS_RETURN}:    {by: ioaBySelling | ioaByWarehouse},
	{sellingv1.OrderStatus_ORDER_STATUS_PROBLEM, sellingv1.OrderStatus_ORDER_STATUS_COMPLETED}: {by: ioaBySelling},
	{sellingv1.OrderStatus_ORDER_STATUS_PROBLEM, sellingv1.OrderStatus_ORDER_STATUS_LOST}:      {by: ioaBySelling},
	{sellingv1.OrderStatus_ORDER_STATUS_PROBLEM, sellingv1.OrderStatus_ORDER_STATUS_RETURN}:    {by: ioaBySelling | ioaByWarehouse},
	{sellingv1.OrderStatus_ORDER_STATUS_COMPLETED, sellingv1.OrderStatus_ORDER_STATUS_RETURN}:  {by: ioaBySelling | ioaByWarehouse},
	{sellingv1.OrderStatus_ORDER_STATUS_RETURN, sellingv1.OrderStatus_ORDER_STATUS_LOST}:       {by: ioaBySelling},
}

// ioaMoveAnswer is what OrderStatusChange answers `end` moving an order from → to with `note`: "" when it moves, else
// the refusal it must give.
func ioaMoveAnswer(from, to int, end ioaEnd, note string) string {
	f, s := ioaStatuses[from], ioaStatuses[to]

	switch {
	case from == to:
		return "already " + s.text
	case s.status == sellingv1.OrderStatus_ORDER_STATUS_CANCEL:
		return "a cancel is its own action: Cancel Order, by the selling team"
	case s.status == sellingv1.OrderStatus_ORDER_STATUS_RETURN_COMPLETED:
		return "a return is completed by the warehouse's accept"
	}

	edge, ok := ioaMoveTable[[2]sellingv1.OrderStatus{f.status, s.status}]

	switch {
	case !ok:
		return f.text + " cannot move to " + s.text
	case edge.by&end == 0 && edge.by == ioaByWarehouse:
		return "only the warehouse moves " + f.text + " to " + s.text
	case edge.by&end == 0:
		return "only the selling team moves " + f.text + " to " + s.text
	case edge.note && note == "":
		return "a note is required to move " + f.text + " back to " + s.text
	}

	return ""
}

// ioaOneAtEach writes one order of Selling 1, shipped from Warehouse 1, in each status of ioaStatuses — their ids in
// that order.
func (w *ioaWorld) ioaOneAtEach(t *testing.T, ref string) []uint64 {
	t.Helper()

	orders := make([]selling_service_models.Order, 0, len(ioaStatuses))
	for i, s := range ioaStatuses {
		orders = append(orders, selling_service_models.Order{
			IdempotencyKey: newOrderKey(), TeamID: ioaSelling1, ShopID: w.shop1, WarehouseID: ioaWarehouse1, Status: s.text,
			OrderExternalRefID: fmt.Sprintf("%s-%02d", ref, i), ShipmentChannelID: testShipmentChannel,
			GoodsCost: 10_000, TotalCost: 11_000, PlatformTotal: testPlatformTotal,
			Address: &selling_service_models.OrderAddress{CustomerName: "Budi"},
		})
	}

	err := w.db.Create(&orders).Error
	if err != nil {
		t.Fatalf("write an order in each status: %v", err)
	}

	ids := make([]uint64, 0, len(orders))
	for _, o := range orders {
		ids = append(ids, o.ID)
	}

	return ids
}

// 0b · the move table of OrderStatusChange (go_only): every edge of §Status Move moves for the end that makes it — the
// two moves back to pending only with a note — and every other pair, for each end, is refused with its reason. Every
// status × every target, once without a note and once with one, as each role of each end, through the real
// interceptor; each refused order keeps its status.
func TestInventoryOrderAcceptance_0b_EveryMoveByItsEndAndEveryOtherPairRefused(t *testing.T) {
	for _, side := range []struct {
		team  uint64
		end   ioaEnd
		roles []role_basev1.Role
	}{
		{ioaWarehouse1, ioaByWarehouse, ioaWarehouseAll},
		{ioaSelling1, ioaBySelling, ioaSellingAll},
	} {
		ioaEach(t, side.team, side.roles, func(t *testing.T, w *ioaWorld, who ioaCaller) {
			moves := 0

			for _, note := range []string{"", "barang tidak ada di rak"} {
				for to, target := range ioaStatuses {
					ids := w.ioaOneAtEach(t, fmt.Sprintf("IOA-0B-%d-%d", len(note), to))
					results := w.move(t, who, target.status, note, ids...)

					if len(results) != len(ids) {
						t.Fatalf("→ %s: %d results for %d orders", target.text, len(results), len(ids))
					}

					for from, r := range results {
						want := ioaMoveAnswer(from, to, side.end, note)
						pair := fmt.Sprintf("%s's %s → %s (note %q)", who.name, ioaStatuses[from].text, target.text, note)

						if want == "" {
							if !r.GetMoved() || r.GetStatus() != target.status {
								t.Errorf("%s: moved %v, status %v, refused %q — want it moved", pair, r.GetMoved(), r.GetStatus(), r.GetRefusedReason())
							}

							if note != "" {
								moves++
							}

							continue
						}

						if r.GetMoved() || r.GetRefusedReason() != want || r.GetStatus() != ioaStatuses[from].status {
							t.Errorf("%s: moved %v, status %v, refused %q — want refused %q, the status kept",
								pair, r.GetMoved(), r.GetStatus(), r.GetRefusedReason(), want)
						}
					}
				}
			}

			edges := 0
			for _, edge := range ioaMoveTable {
				if edge.by&side.end != 0 {
					edges++
				}
			}

			if moves != edges {
				t.Fatalf("%s moved %d pairs with a note, want each of its end's %d edges", who.name, moves, edges)
			}
		})
	}
}
