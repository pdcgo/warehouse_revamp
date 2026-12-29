package inventory_v1_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE RESTOCK'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/inventory/restock.md (backlog #196), one test per id
// (TestRestockAcceptance_<id>_…), one subtest per role the given names (`selling:all` = the selling owner, admin and CS;
// `warehouse:all` = the warehouse owner, admin and staff), each in a database of its own.
//
// The WHEN is called as the app serves it: inventory's register behind the validator and the REAL access interceptor, the
// caller's role resolved in their own team (restock_request.proto: the selling team raises, edits, cancels and gives a
// parcel up; the warehouse signs for and counts; its owner and admin correct a count) — so each role's run proves the
// request_policy as well as the handler's answer. The given's earlier acts (a restock raised, signed for, counted) are
// made in-process; a then is read the way its reader reads it: the warehouse's detail and inbound figures, the selling
// team's products page (ongoing / ready), the restock metric (as Selling 1's owner reads it), inventory's own tables
// for the batches, racks and the product's history.
//
// THE SEED (## seed) on the restock-metric fixture's teams: Selling 1 is team 12, Warehouse 1 is 11 (Gudang Pusat, its
// rack Rack 1), Warehouse 2 is 14; Product 1 and Product 2 are Rp 10.000 a unit from Supplier 1 (32); Supplier 2 is 33;
// Account 1 and Account 2 are 41 and 42.

var (
	rsaProduct1 = octProduct{201, "Product 1", 10_000, 32}
	rsaProduct2 = octProduct{202, "Product 2", 10_000, 32}
)

const (
	rsaSelling1   = octSeller
	rsaWarehouse1 = octPusat
	rsaWarehouse2 = octCabang
	rsaAccount1   = octAccount
	rsaAccount2   = uint64(42)
	rsaStore2     = uint64(331) // Supplier 2's store
)

// rsaWorld is one role's run: the restock service, Rack 1 in Warehouse 1, the events published, and the role's client.
type rsaWorld struct {
	db    *gorm.DB
	svc   *inventory_v1.Service
	sent  *sentEvents
	rack1 uint64

	client inventoryv1connect.RestockRequestServiceClient
	token  string
	role   role_basev1.Role
	person uint64
}

func rsaSeed(t *testing.T, role role_basev1.Role) *rsaWorld {
	t.Helper()

	w := &rsaWorld{db: san_testdb.DB(t), sent: &sentEvents{}, role: role, person: imPerson(role)}
	suppliers := fakeSupplierService{
		fakeSuppliers: fakeSuppliers{31: true, 32: true, 33: true},
		stores:        map[uint64]inventory_v1.SupplierStore{rsaStore2: {SupplierID: 33, Live: true}},
	}
	w.svc = inventory_v1.NewService(w.db, nil, nil, suppliers, w.sent.send, nil, nil, nil, nil, nil)
	w.rack1 = newRack(t, w.svc, rsaWarehouse1, "rsa-rack-1")

	signer := san_auth.NewSigner("restock-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(),
		access_interceptors.NewInterceptor(signer, imRoles{seller: rsaSelling1, warehouse: rsaWarehouse1}))

	mux := http.NewServeMux()
	san_grpc.Register(mux, inventory_service.NewRegister(mux, w.svc, chain))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.client = inventoryv1connect.NewRestockRequestServiceClient(server.Client(), server.URL)

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   w.person,
		Username:     fmt.Sprintf("seed-%d", w.person),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	w.token = token

	return w
}

func rsaEach(t *testing.T, roles []role_basev1.Role, run func(t *testing.T, w *rsaWorld)) {
	t.Helper()

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			run(t, rsaSeed(t, role))
		})
	}
}

func rsaAs[T any](w *rsaWorld, msg *T) *connect.Request[T] {
	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+w.token)

	return req
}

func rsaOK(t *testing.T, w *rsaWorld, what string, err error) {
	t.Helper()

	if err != nil {
		t.Fatalf("%s's %s: %v", w.role, what, err)
	}
}

// The in-process contexts of the given's earlier acts: Selling 1's owner, and Warehouse 1's / Warehouse 2's owner.
func rsaSellerCtx() context.Context {
	return ctxAs(imPerson(role_basev1.Role_ROLE_SELLING_OWNER), rsaSelling1, role_basev1.Role_ROLE_SELLING_OWNER)
}

func rsaWarehouseCtx(warehouse uint64) context.Context {
	return ctxAs(imPerson(role_basev1.Role_ROLE_WAREHOUSE_OWNER), warehouse, role_basev1.Role_ROLE_WAREHOUSE_OWNER)
}

func rsaLine(p octProduct, count int64) octLine {
	return octLine{product: p, count: count}
}

// rsaCreateReq is Selling 1's restock into Warehouse 1, paid from Account 1.
func rsaCreateReq(shipping float64, lines ...octLine) *inventoryv1.RestockRequestCreateRequest {
	return &inventoryv1.RestockRequestCreateRequest{
		TeamId: rsaSelling1, WarehouseId: rsaWarehouse1, FinanceAccountId: rsaAccount1, ShipmentCost: shipping, Items: octItems(lines),
	}
}

// rsaRaise is the given's restock, raised by Selling 1's owner.
func (w *rsaWorld) rsaRaise(t *testing.T, shipping float64, lines ...octLine) *inventoryv1.RestockRequest {
	t.Helper()

	res, err := w.svc.RestockRequestCreate(rsaSellerCtx(), connect.NewRequest(rsaCreateReq(shipping, lines...)))
	if err != nil {
		t.Fatalf("raise the restock: %v", err)
	}

	return res.Msg.GetRequest()
}

// rsaArrive is Warehouse 1 signing for the box (the given's "status: arrived").
func (w *rsaWorld) rsaArrive(t *testing.T, id uint64) {
	t.Helper()

	_, err := w.svc.RestockRequestArrive(rsaWarehouseCtx(rsaWarehouse1), connect.NewRequest(&inventoryv1.RestockRequestArriveRequest{
		TeamId: rsaWarehouse1, RequestId: id,
	}))
	if err != nil {
		t.Fatalf("sign for restock %d: %v", id, err)
	}
}

// rsaCounted is one line of the count at the door: in the box, of those broken, the good ones on Rack 1.
func (w *rsaWorld) rsaCounted(item *inventoryv1.RestockRequestItem, received, broken int64) *inventoryv1.RestockRequestReceivedLine {
	line := &inventoryv1.RestockRequestReceivedLine{ItemId: item.GetId(), ReceivedCount: received, BrokenCount: broken}
	if good := received - broken; good > 0 {
		line.Placements = placedOn(w.rack1, good)
	}

	return line
}

// rsaAcceptAs is the count at the door through the role's client.
func (w *rsaWorld) rsaAcceptAs(t *testing.T, id uint64, cod float64, lines ...*inventoryv1.RestockRequestReceivedLine) *inventoryv1.RestockRequest {
	t.Helper()

	req := &inventoryv1.RestockRequestAcceptRequest{TeamId: rsaWarehouse1, RequestId: id, Lines: lines}
	if cod > 0 {
		req.WarehouseAdditionalCost, req.WarehouseAdditionalCostNote = cod, "ongkir cod"
	}

	res, err := w.client.RestockRequestAccept(context.Background(), rsaAs(w, req))
	rsaOK(t, w, "RestockRequestAccept", err)

	return res.Msg.GetRequest()
}

// rsaDetail is the restock as `team`'s owner reads it.
func (w *rsaWorld) rsaDetail(t *testing.T, team, id uint64) *inventoryv1.RestockRequest {
	t.Helper()

	ctx := rsaSellerCtx()
	if team != rsaSelling1 {
		ctx = rsaWarehouseCtx(team)
	}

	res, err := w.svc.RestockRequestDetail(ctx, connect.NewRequest(&inventoryv1.RestockRequestDetailRequest{TeamId: team, RequestId: id}))
	if err != nil {
		t.Fatalf("restock %d as team %d: %v", id, team, err)
	}

	return res.Msg.GetRequest()
}

// rsaOngoing / rsaReady are a product's ongoing and ready stock on Selling 1's products page.
func (w *rsaWorld) rsaOngoing(t *testing.T, p octProduct) int64 {
	t.Helper()

	return ownerStock(t, w.svc, rsaSelling1, 0, []uint64{p.id})[p.id].GetOngoingQty()
}

func (w *rsaWorld) rsaReady(t *testing.T, p octProduct) int64 {
	t.Helper()

	return ownerStock(t, w.svc, rsaSelling1, 0, []uint64{p.id})[p.id].GetReadyQty()
}

// rsaInbound is the units Warehouse 1 has still to receive — its inbound figure.
func (w *rsaWorld) rsaInbound(t *testing.T) int64 {
	t.Helper()

	res, err := w.svc.RestockInboundStat(rsaWarehouseCtx(rsaWarehouse1), connect.NewRequest(&inventoryv1.RestockInboundStatRequest{TeamId: rsaWarehouse1}))
	if err != nil {
		t.Fatalf("Warehouse 1's inbound figure: %v", err)
	}

	return res.Msg.GetPreview().GetUnitCount()
}

// rsaMetric is Selling 1's restock metric for today, as its owner reads it.
func (w *rsaWorld) rsaMetric(t *testing.T) *inventoryv1.InventoryRestockMetric {
	t.Helper()

	return imServe(t, w.svc, rsaSelling1, rsaWarehouse1, role_basev1.Role_ROLE_SELLING_OWNER).today(t, restockMetricID).GetRestockByDay().GetItems()[dayOf(0)]
}

// rsaMetricAs is the same read as the run's own role, for its own team — a selling role reads Selling 1's.
func (w *rsaWorld) rsaMetricAs(t *testing.T) *inventoryv1.InventoryRestockMetric {
	t.Helper()

	return imServe(t, w.svc, rsaSelling1, rsaWarehouse1, w.role).today(t, restockMetricID).GetRestockByDay().GetItems()[dayOf(0)]
}

// rsaMetricAt is the same read under the warehouse filter (WarehouseFilter, a dimension).
func (w *rsaWorld) rsaMetricAt(t *testing.T, warehouse uint64) *inventoryv1.InventoryRestockMetric {
	t.Helper()

	at := &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_WarehouseFilter{
		WarehouseFilter: &analytic_basev1.WarehouseFilter{WarehouseId: warehouse},
	}}

	return imServe(t, w.svc, rsaSelling1, rsaWarehouse1, role_basev1.Role_ROLE_SELLING_OWNER).
		read(t, restockMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY, dayKeys(dayOf(0)), windowOf(dayOf(3), dayOf(0)), at).
		GetRestockByDay().GetItems()[dayOf(0)]
}

// rsaOnRack is the units of a product on Rack 1; rsaBatchPrice the price on its batches; rsaHistory its history rows.
func (w *rsaWorld) rsaOnRack(t *testing.T, p octProduct) int64 {
	t.Helper()

	return rackCount(t, w.db, p.id, w.rack1)
}

func (w *rsaWorld) rsaBatchPrices(t *testing.T, p octProduct) []float64 {
	t.Helper()

	var prices []float64

	err := w.db.Raw(`SELECT price_unit FROM batches WHERE warehouse_id = ? AND product_id = ? ORDER BY id`, rsaWarehouse1, p.id).Scan(&prices).Error
	if err != nil {
		t.Fatalf("read the batches: %v", err)
	}

	return prices
}

func (w *rsaWorld) rsaHistory(t *testing.T, p octProduct) []int64 {
	t.Helper()

	var changes []int64

	err := w.db.Raw(`SELECT l.change_count FROM batch_logs l JOIN batches b ON b.id = l.batch_id WHERE b.product_id = ? ORDER BY l.id`,
		p.id).Scan(&changes).Error
	if err != nil {
		t.Fatalf("read the product's history: %v", err)
	}

	return changes
}

// rsaListed is how many times Warehouse 1 lists the product.
func (w *rsaWorld) rsaListed(t *testing.T, p octProduct) int64 {
	t.Helper()

	var n int64

	err := w.db.Raw(`SELECT count(*) FROM warehouse_products WHERE warehouse_id = ? AND product_id = ?`, rsaWarehouse1, p.id).Scan(&n).Error
	if err != nil {
		t.Fatalf("read Warehouse 1's products: %v", err)
	}

	return n
}

// rsaOnTheList is whether Warehouse 1's product list lists the product, and its units on hand there
// (a-warehouses-product-list-is-its-links) — WarehouseStockList as Warehouse 1's staff read it, product_service's half
// played by the seed's two products.
func (w *rsaWorld) rsaOnTheList(t *testing.T, p octProduct) (bool, int64) {
	t.Helper()

	list := inventory_v1.NewService(w.db, nil, nil, nil, nil, fakeFacts{
		rsaProduct1.id: {TeamID: rsaSelling1, ProductCode: "P1-001", Name: rsaProduct1.name},
		rsaProduct2.id: {TeamID: rsaSelling1, ProductCode: "P2-001", Name: rsaProduct2.name},
	}, nil, nil, nil, nil)

	return wslOnTheList(t, list, rsaWarehouse1, p.id)
}

// rsaLabels is the barcode labels of the restock, as the role prints them.
func (w *rsaWorld) rsaLabels(t *testing.T, id uint64) int64 {
	t.Helper()

	res, err := w.client.RestockRequestLabels(context.Background(), rsaAs(w, &inventoryv1.RestockRequestLabelsRequest{TeamId: rsaWarehouse1, RequestId: id}))
	if err != nil {
		t.Errorf("%s cannot print the barcode: %v", w.role, err)

		return 0
	}

	var n int64
	for _, l := range res.Msg.GetLabels() {
		n += l.GetQuantity()
	}

	return n
}

// rsaNewLog is the one timeline row an act added, by the role's person.
func rsaNewLog(t *testing.T, w *rsaWorld, before int, after *inventoryv1.RestockRequest) *inventoryv1.RestockLog {
	t.Helper()

	logs := after.GetLogs()
	if len(logs) != before+1 {
		t.Fatalf("timeline went %d → %d rows, want one new row for the act", before, len(logs))
	}

	var row *inventoryv1.RestockLog
	for _, l := range logs {
		if row == nil || l.GetId() > row.GetId() {
			row = l
		}
	}

	if row.GetActorUserId() != w.person {
		t.Errorf("the new timeline row is by %d, want %s (%d)", row.GetActorUserId(), w.role, w.person)
	}

	return row
}

func rsaProblem(item *inventoryv1.RestockRequestItem, kind inventoryv1.RestockProblemType) int64 {
	var n int64
	for _, p := range item.GetProblems() {
		if p.GetType() == kind {
			n += p.GetCount()
		}
	}

	return n
}

func rsaWant(t *testing.T, then string, got, want any) {
	t.Helper()

	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("%s: got %v, want %v", then, got, want)
	}
}

// ═════ create ════════════════════════════════════════════════════════════════════════════════════════════════════

// rsaCreated is the shared then of 2, 4 and 6: the role raises the restock; each line recorded at Warehouse 1, its
// ongoing stock up by its count, the units in the restock metric.
func rsaCreated(t *testing.T, w *rsaWorld, shipping float64, lines ...octLine) *inventoryv1.RestockRequest {
	t.Helper()

	res, err := w.client.RestockRequestCreate(context.Background(), rsaAs(w, rsaCreateReq(shipping, lines...)))
	rsaOK(t, w, "RestockRequestCreate", err)

	created := res.Msg.GetRequest()
	atWarehouse := w.rsaDetail(t, rsaWarehouse1, created.GetId())

	var units int64

	for _, l := range lines {
		units += l.count

		found := false
		for _, item := range atWarehouse.GetItems() {
			found = found || (item.GetProductId() == l.product.id && item.GetCount() == l.count)
		}

		if !found {
			t.Errorf("%s × %d not recorded at Warehouse 1 (%v)", l.product.name, l.count, atWarehouse.GetItems())
		}

		rsaWant(t, l.product.name+"'s ongoing stock", w.rsaOngoing(t, l.product), l.count)
	}

	rsaWant(t, "products at Warehouse 1", len(atWarehouse.GetItems()), len(lines))
	rsaWant(t, "restock recorded in analytic metric (ordered today)", w.rsaMetric(t).GetOrderedCount(), units)

	return created
}

// 2 — selling:all restock Product 1 10 pcs Rp 100.000 into Warehouse 1, Account 1, no shipping cost, call
// RestockRequestCreate → 1 product recorded at warehouse · ongoing stock of 1 product increases · restock recorded in
// analytic metric · Product 1 listed on Warehouse 1's product list, 0 on hand (a-warehouses-product-list-is-its-links).
func TestRestockAcceptance_2_OneProduct(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		if listed, _ := w.rsaOnTheList(t, rsaProduct1); listed {
			t.Fatal("the given: Product 1 already on Warehouse 1's product list before the restock")
		}

		rsaCreated(t, w, 0, rsaLine(rsaProduct1, 10))

		listed, onHand := w.rsaOnTheList(t, rsaProduct1)
		rsaWant(t, "Product 1 listed on Warehouse 1's product list", listed, true)
		rsaWant(t, "Product 1 listed with 0 on hand", onHand, 0)
	})
}

// 4 — the same with Product 2 10 pcs too → restock created with 2 products · 2 products recorded at warehouse · ongoing
// stock of 2 products increases · restock recorded in analytic metric.
func TestRestockAcceptance_4_TwoProducts(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		created := rsaCreated(t, w, 0, rsaLine(rsaProduct1, 10), rsaLine(rsaProduct2, 10))

		rsaWant(t, "restock created with 2 products", len(created.GetItems()), 2)
	})
}

// 6 — Product 1 10 pcs with shipping cost Rp 15.000 → restock created with 1 product and shipping cost · 1 product
// recorded at warehouse · ongoing stock of 1 product increases · restock recorded in analytic metric.
func TestRestockAcceptance_6_OneProductAndShipping(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		created := rsaCreated(t, w, 15_000, rsaLine(rsaProduct1, 10))

		rsaWant(t, "restock created with 1 product", len(created.GetItems()), 1)
		rsaWant(t, "restock created with shipping cost", created.GetShipmentCost(), 15_000)
	})
}

// 29 — selling:all restock Product 1 with no supplier in any team, call RestockRequestCreate → restock created without
// a supplier.
func TestRestockAcceptance_29_NoSupplier(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		req := rsaCreateReq(0, rsaLine(rsaProduct1, 10))
		req.Items[0].SupplierId = 0

		res, err := w.client.RestockRequestCreate(context.Background(), rsaAs(w, req))
		rsaOK(t, w, "RestockRequestCreate with no supplier", err)

		items := res.Msg.GetRequest().GetItems()
		if len(items) != 1 || items[0].GetSupplierId() != 0 {
			t.Errorf("restock items %v — want Product 1 with no supplier", items)
		}
	})
}

// ═════ edit ══════════════════════════════════════════════════════════════════════════════════════════════════════

// rsaEdit is the role's RestockRequestUpdate of the restock — Warehouse 1, Account 1 and the shipping kept unless set.
func (w *rsaWorld) rsaEdit(t *testing.T, r *inventoryv1.RestockRequest, change func(req *inventoryv1.RestockRequestUpdateRequest)) *inventoryv1.RestockRequest {
	t.Helper()

	req := &inventoryv1.RestockRequestUpdateRequest{
		TeamId: rsaSelling1, RequestId: r.GetId(), WarehouseId: r.GetWarehouseId(), FinanceAccountId: r.GetFinanceAccountId(),
		ShipmentCost: r.GetShipmentCost(), Items: r.GetItems(),
	}
	change(req)

	res, err := w.client.RestockRequestUpdate(context.Background(), rsaAs(w, req))
	rsaOK(t, w, "RestockRequestUpdate", err)

	return res.Msg.GetRequest()
}

// rsaLines is an edit's new lines: the restock's own items, then `extra`.
func rsaLines(r *inventoryv1.RestockRequest, extra ...octLine) []*inventoryv1.RestockRequestItem {
	return append(append([]*inventoryv1.RestockRequestItem{}, r.GetItems()...), octItems(extra)...)
}

// rsaAddProduct2 is 9 / 24: Product 2 5 pcs Rp 50.000 added to a restock of Product 1 10 pcs → ongoing total adjusted ·
// total warehouse receive changes · restock analytic metric adjusted.
func rsaAddProduct2(t *testing.T, arrived bool) {
	t.Helper()

	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))
		if arrived {
			w.rsaArrive(t, r.GetId())
		}

		w.rsaEdit(t, r, func(req *inventoryv1.RestockRequestUpdateRequest) {
			req.Items = rsaLines(r, rsaLine(rsaProduct2, 5))
		})

		rsaWant(t, "ongoing total adjusted (Product 2)", w.rsaOngoing(t, rsaProduct2), 5)
		rsaWant(t, "total warehouse receive changes", w.rsaInbound(t), 15)
		rsaWant(t, "restock analytic metric adjusted (ordered today)", w.rsaMetric(t).GetOrderedCount(), 15)
	})
}

// 9 — selling:all, status ongoing, add Product 2 5 pcs Rp 50.000, call RestockRequestUpdate.
func TestRestockAcceptance_9_AddAProductWhileOngoing(t *testing.T) {
	rsaAddProduct2(t, false)
}

// 24 — the same while arrived.
func TestRestockAcceptance_24_AddAProductWhileArrived(t *testing.T) {
	rsaAddProduct2(t, true)
}

// rsaChangeProduct1 is 11 / 26: Product 1 10 pcs Rp 100.000 changed to 12 pcs Rp 120.000 with a note → restock shows new
// count, total and note · edit recorded in restock timeline · ongoing total adjusted · total warehouse receive changes ·
// restock analytic metric adjusted.
func rsaChangeProduct1(t *testing.T, arrived bool) {
	t.Helper()

	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))
		if arrived {
			w.rsaArrive(t, r.GetId())
		}

		before := len(w.rsaDetail(t, rsaSelling1, r.GetId()).GetLogs())

		w.rsaEdit(t, r, func(req *inventoryv1.RestockRequestUpdateRequest) {
			req.Items = octItems([]octLine{rsaLine(rsaProduct1, 12)})
			req.Items[0].Id = r.GetItems()[0].GetId()
			req.Items[0].Note = "supplier added 2"
		})

		got := w.rsaDetail(t, rsaSelling1, r.GetId())
		item := got.GetItems()[0]
		rsaWant(t, "new count, total and note", fmt.Sprint(item.GetCount(), item.GetTotal(), item.GetNote()), fmt.Sprint(12, 120_000, "supplier added 2"))
		rsaNewLog(t, w, before, got)
		rsaWant(t, "ongoing total adjusted", w.rsaOngoing(t, rsaProduct1), 12)
		rsaWant(t, "total warehouse receive changes", w.rsaInbound(t), 12)
		rsaWant(t, "restock analytic metric adjusted (ordered today)", w.rsaMetric(t).GetOrderedCount(), 12)
	})
}

// 11 — selling:all, status ongoing, change Product 1 to 12 pcs Rp 120.000 with a note, call RestockRequestUpdate.
func TestRestockAcceptance_11_ChangeAProductWhileOngoing(t *testing.T) {
	rsaChangeProduct1(t, false)
}

// 26 — the same while arrived.
func TestRestockAcceptance_26_ChangeAProductWhileArrived(t *testing.T) {
	rsaChangeProduct1(t, true)
}

// 13 — selling:all, status ongoing, Product 1 10 pcs and Product 2 4 pcs, remove Product 2, call RestockRequestUpdate →
// product removed · edit recorded in restock timeline · ongoing total adjusted · total warehouse receive changes ·
// restock analytic metric adjusted.
func TestRestockAcceptance_13_RemoveAProduct(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10), rsaLine(rsaProduct2, 4))
		before := len(w.rsaDetail(t, rsaSelling1, r.GetId()).GetLogs())

		w.rsaEdit(t, r, func(req *inventoryv1.RestockRequestUpdateRequest) {
			req.Items = r.GetItems()[:1]
		})

		got := w.rsaDetail(t, rsaSelling1, r.GetId())
		if items := got.GetItems(); len(items) != 1 || items[0].GetProductId() != rsaProduct1.id {
			t.Errorf("items %v — want Product 2 removed", items)
		}

		rsaNewLog(t, w, before, got)
		rsaWant(t, "ongoing total adjusted (Product 2)", w.rsaOngoing(t, rsaProduct2), 0)
		rsaWant(t, "total warehouse receive changes", w.rsaInbound(t), 10)
		rsaWant(t, "restock analytic metric adjusted (ordered today: 14 − 4)", w.rsaMetric(t).GetOrderedCount(), 10)
	})
}

// 16 — selling:all, status ongoing, change warehouse Warehouse 1 → Warehouse 2, call RestockRequestUpdate → restock shows
// new warehouse · edit recorded in restock timeline · recorded at new warehouse · removed from old warehouse · restock
// analytic metric adjusted (today's ordered units move from Warehouse 1 to Warehouse 2 under the warehouse filter).
func TestRestockAcceptance_16_ChangeTheWarehouse(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))
		before := len(w.rsaDetail(t, rsaSelling1, r.GetId()).GetLogs())

		w.rsaEdit(t, r, func(req *inventoryv1.RestockRequestUpdateRequest) { req.WarehouseId = rsaWarehouse2 })

		got := w.rsaDetail(t, rsaSelling1, r.GetId())
		rsaWant(t, "restock shows new warehouse", got.GetWarehouseId(), rsaWarehouse2)
		rsaNewLog(t, w, before, got)
		rsaWant(t, "recorded at new warehouse", w.rsaDetail(t, rsaWarehouse2, r.GetId()).GetId(), r.GetId())

		_, err := w.svc.RestockRequestDetail(rsaWarehouseCtx(rsaWarehouse1), connect.NewRequest(&inventoryv1.RestockRequestDetailRequest{
			TeamId: rsaWarehouse1, RequestId: r.GetId(),
		}))
		if err == nil {
			t.Errorf("Warehouse 1 still reads the restock — want it removed from the old warehouse")
		}

		rsaWant(t, "removed from old warehouse's inbound", w.rsaInbound(t), 0)
		rsaWant(t, "restock analytic metric adjusted (Warehouse 1, Warehouse 2)",
			fmt.Sprint(w.rsaMetricAt(t, rsaWarehouse1).GetOrderedCount(), w.rsaMetricAt(t, rsaWarehouse2).GetOrderedCount()), "0 10")
	})
}

// 17 — selling:all, status ongoing, change account Account 1 → Account 2, call RestockRequestUpdate → restock shows new
// account · edit recorded in restock timeline.
func TestRestockAcceptance_17_ChangeTheAccount(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))
		before := len(w.rsaDetail(t, rsaSelling1, r.GetId()).GetLogs())

		w.rsaEdit(t, r, func(req *inventoryv1.RestockRequestUpdateRequest) { req.FinanceAccountId = rsaAccount2 })

		got := w.rsaDetail(t, rsaSelling1, r.GetId())
		rsaWant(t, "restock shows new account", got.GetFinanceAccountId(), rsaAccount2)
		rsaNewLog(t, w, before, got)
	})
}

// 19 — selling:all, status ongoing, change order ID, courier, tracking and receipt photo, call RestockRequestUpdate →
// restock shows new order ID, courier, tracking and photo · edit recorded in restock timeline · target warehouse sees
// new courier and tracking.
func TestRestockAcceptance_19_ChangeTheParcelsReferences(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))
		before := len(w.rsaDetail(t, rsaSelling1, r.GetId()).GetLogs())

		w.rsaEdit(t, r, func(req *inventoryv1.RestockRequestUpdateRequest) {
			req.InvoiceRefId, req.ShipmentId, req.Receipt, req.ReceiptFile = "INV-2026-77", 4, "JP1830099", "receipts/rsa-19.jpg"
		})

		got := w.rsaDetail(t, rsaSelling1, r.GetId())
		rsaWant(t, "new order ID, courier, tracking and photo",
			fmt.Sprint(got.GetInvoiceRefId(), got.GetShipmentId(), got.GetReceipt(), got.GetReceiptFile()),
			fmt.Sprint("INV-2026-77", 4, "JP1830099", "receipts/rsa-19.jpg"))
		rsaNewLog(t, w, before, got)

		atWarehouse := w.rsaDetail(t, rsaWarehouse1, r.GetId())
		rsaWant(t, "target warehouse sees new courier and tracking", fmt.Sprint(atWarehouse.GetShipmentId(), atWarehouse.GetReceipt()), fmt.Sprint(4, "JP1830099"))
	})
}

// 20 — selling:all, status ongoing, change shipping cost Rp 10.000 → Rp 25.000, call RestockRequestUpdate → restock shows
// new shipping cost · edit recorded in restock timeline · restock analytic metric adjusted: today's ordered value follows
// the shipping, Rp 110.000 → Rp 125.000 (Product 1's Rp 100.000 + the shipping), its 10 units unchanged. The metric is
// read as the run's own role — the owner, the admin and the CS each read their team's.
func TestRestockAcceptance_20_ChangeTheShippingCost(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 10_000, rsaLine(rsaProduct1, 10))
		before := len(w.rsaDetail(t, rsaSelling1, r.GetId()).GetLogs())
		rsaWant(t, "today's ordered value before the edit", w.rsaMetricAs(t).GetOrderedValue(), 110_000)

		w.rsaEdit(t, r, func(req *inventoryv1.RestockRequestUpdateRequest) { req.ShipmentCost = 25_000 })

		got := w.rsaDetail(t, rsaSelling1, r.GetId())
		rsaWant(t, "restock shows new shipping cost", got.GetShipmentCost(), 25_000)
		rsaNewLog(t, w, before, got)

		metric := w.rsaMetricAs(t)
		rsaWant(t, "restock analytic metric adjusted (ordered value today)", metric.GetOrderedValue(), 125_000)
		rsaWant(t, "restock analytic metric adjusted (ordered units today, unchanged)", metric.GetOrderedCount(), 10)
	})
}

// 15 — selling:all, status ongoing, Product 1 10 pcs from Supplier 1, change supplier and store (to Supplier 2 and its
// store), call RestockRequestUpdate → restock shows new supplier and store · edit recorded in restock timeline.
func TestRestockAcceptance_15_ChangeTheSupplierAndStore(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))
		before := len(w.rsaDetail(t, rsaSelling1, r.GetId()).GetLogs())

		w.rsaEdit(t, r, func(req *inventoryv1.RestockRequestUpdateRequest) {
			req.Items[0].SupplierId, req.Items[0].SupplierChannelId = 33, rsaStore2
		})

		got := w.rsaDetail(t, rsaSelling1, r.GetId())
		item := got.GetItems()[0]
		rsaWant(t, "restock shows new supplier and store", fmt.Sprint(item.GetSupplierId(), item.GetSupplierChannelId()), fmt.Sprint(33, rsaStore2))
		rsaNewLog(t, w, before, got)
	})
}

// ═════ receive ═══════════════════════════════════════════════════════════════════════════════════════════════════

// rsaArriveAs is the role signing for the box.
func (w *rsaWorld) rsaArriveAs(t *testing.T, id uint64, cod float64) *inventoryv1.RestockRequest {
	t.Helper()

	req := &inventoryv1.RestockRequestArriveRequest{TeamId: rsaWarehouse1, RequestId: id}
	if cod > 0 {
		req.WarehouseAdditionalCost, req.WarehouseAdditionalCostNote = cod, "ongkir cod"
	}

	res, err := w.client.RestockRequestArrive(context.Background(), rsaAs(w, req))
	rsaOK(t, w, "RestockRequestArrive", err)

	return res.Msg.GetRequest()
}

// 38 — warehouse:all sign for an ongoing restock, no COD, call RestockRequestArrive → receiver and time recorded.
func TestRestockAcceptance_38_TheReceiverAndTime(t *testing.T) {
	rsaEach(t, imWarehouseAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))

		got := w.rsaArriveAs(t, r.GetId(), 0)
		if got.GetArrivedByUserId() != w.person || got.GetArrivedAtUnix() == 0 {
			t.Errorf("arrived by %d at %d — want %d and a time", got.GetArrivedByUserId(), got.GetArrivedAtUnix(), w.person)
		}
	})
}

// 39 — warehouse:all sign for a LOST restock, no COD, call RestockRequestArrive → status changed from lost to arrived ·
// receiver and time recorded. Its "can print barcode" is given 62, a `frontend` test (SignForBox's "A late lost box · its
// labels"): an arrived box's labels are built in the browser from its lines.
func TestRestockAcceptance_39_ALostBoxArrives(t *testing.T) {
	rsaEach(t, imWarehouseAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))

		_, err := w.svc.RestockRequestMarkLost(rsaSellerCtx(), connect.NewRequest(&inventoryv1.RestockRequestMarkLostRequest{TeamId: rsaSelling1, RequestId: r.GetId()}))
		if err != nil {
			t.Fatalf("mark lost: %v", err)
		}

		got := w.rsaArriveAs(t, r.GetId(), 0)
		rsaWant(t, "status changed from lost to arrived", got.GetStatus(), inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ARRIVED)

		if got.GetArrivedByUserId() != w.person || got.GetArrivedAtUnix() == 0 {
			t.Errorf("arrived by %d at %d — want %d and a time", got.GetArrivedByUserId(), got.GetArrivedAtUnix(), w.person)
		}

		// "can print barcode" is given 62's, not this RPC's: RestockRequestLabels serves an accepted restock only (one
		// label per rack placement, restock_request_labels.go); an arrived box's labels come from its lines in the browser.
	})
}

// 40 — warehouse:all sign for an ongoing restock with a COD charge, call RestockRequestArrive → COD recorded on restock.
// Its "can print barcode" is given 63, a `frontend` test (SignForBox's "Courier charge · its labels").
func TestRestockAcceptance_40_TheCODAtTheDoor(t *testing.T) {
	rsaEach(t, imWarehouseAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))

		w.rsaArriveAs(t, r.GetId(), 15_000)

		rsaWant(t, "COD recorded on restock", w.rsaDetail(t, rsaSelling1, r.GetId()).GetWarehouseAdditionalCost(), 15_000)
	})
}

// rsaAllReceived is 43 / 45: the role counts in Product 1 10 pcs, all received, new to Warehouse 1, no COD, Supplier 1 →
// ready stock increases by all received · ongoing stock decreases by all received · all received on rack · price set on
// batch · recorded in product history · new product listed in warehouse · all received recorded in analytic metric.
func rsaAllReceived(t *testing.T, w *rsaWorld, r *inventoryv1.RestockRequest) *inventoryv1.RestockRequest {
	t.Helper()

	// Product 1 is new to Warehouse 1 — no earlier restock of it. (The raise already links it to the warehouse, so the
	// "listed" then reads the one link after the count.)
	got := w.rsaAcceptAs(t, r.GetId(), 0, w.rsaCounted(r.GetItems()[0], 10, 0))

	rsaWant(t, "ready stock increases by all received", w.rsaReady(t, rsaProduct1), 10)
	rsaWant(t, "ongoing stock decreases by all received", w.rsaOngoing(t, rsaProduct1), 0)
	rsaWant(t, "all received on rack", w.rsaOnRack(t, rsaProduct1), 10)
	rsaWant(t, "price set on batch", w.rsaBatchPrices(t, rsaProduct1), []float64{10_000})
	rsaWant(t, "recorded in product history", w.rsaHistory(t, rsaProduct1), []int64{10})
	rsaWant(t, "new product listed in warehouse", w.rsaListed(t, rsaProduct1), 1)
	rsaWant(t, "all received recorded in analytic metric", w.rsaMetric(t).GetAcceptedCount(), 10)

	return got
}

// 43 — warehouse:all accept an ARRIVED restock, all received, call RestockRequestAccept.
func TestRestockAcceptance_43_AcceptAnArrivedBox(t *testing.T) {
	rsaEach(t, imWarehouseAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))
		w.rsaArrive(t, r.GetId())

		rsaAllReceived(t, w, r)
	})
}

// 45 — warehouse:all accept an ONGOING restock, all received → status changed from ongoing to accepted · the same seven ·
// receiver and time recorded · can print barcode.
func TestRestockAcceptance_45_AcceptStraightFromOngoing(t *testing.T) {
	rsaEach(t, imWarehouseAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))

		got := rsaAllReceived(t, w, r)

		rsaWant(t, "status changed from ongoing to accepted", got.GetStatus(), inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ACCEPTED)

		if got.GetAcceptedByUserId() != w.person || got.GetAcceptedAtUnix() == 0 {
			t.Errorf("accepted by %d at %d — want %d and a time", got.GetAcceptedByUserId(), got.GetAcceptedAtUnix(), w.person)
		}

		rsaWant(t, "can print barcode (labels for the 10)", w.rsaLabels(t, r.GetId()), 10)
	})
}

// 47 — warehouse:all accept an ongoing restock of Product 1 10 pcs with 2 broken, thrown away → status changed from
// ongoing to accepted · ready stock increases, brokens excluded · brokens thrown away recorded · brokens recorded in
// analytic metric.
func TestRestockAcceptance_47_BrokensThrownAway(t *testing.T) {
	rsaEach(t, imWarehouseAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))

		got := w.rsaAcceptAs(t, r.GetId(), 0, w.rsaCounted(r.GetItems()[0], 10, 2))

		rsaWant(t, "status changed from ongoing to accepted", got.GetStatus(), inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ACCEPTED)
		rsaWant(t, "ready stock increases, brokens excluded", w.rsaReady(t, rsaProduct1), 8)
		rsaWant(t, "brokens thrown away recorded", rsaProblem(got.GetItems()[0], inventoryv1.RestockProblemType_RESTOCK_PROBLEM_TYPE_BROKEN), 2)
		rsaWant(t, "brokens recorded in analytic metric", w.rsaMetric(t).GetBrokenCount(), 2)
	})
}

// 49 — warehouse:all accept with brokens (the accept has no "on rack" choice for a broken unit — see the report) →
// brokens recorded in analytic metric.
func TestRestockAcceptance_49_BrokensInTheMetric(t *testing.T) {
	rsaEach(t, imWarehouseAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))

		w.rsaAcceptAs(t, r.GetId(), 0, w.rsaCounted(r.GetItems()[0], 10, 3))

		rsaWant(t, "brokens recorded in analytic metric", w.rsaMetric(t).GetBrokenCount(), 3)
	})
}

// 50 — warehouse:all accept an ongoing restock of Product 1 10 pcs with 3 missing → status changed from ongoing to
// accepted · ready stock increases, missing items excluded · missing items recorded · missing items recorded in
// analytic metric.
func TestRestockAcceptance_50_MissingItems(t *testing.T) {
	rsaEach(t, imWarehouseAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))

		got := w.rsaAcceptAs(t, r.GetId(), 0, w.rsaCounted(r.GetItems()[0], 7, 0))

		rsaWant(t, "status changed from ongoing to accepted", got.GetStatus(), inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ACCEPTED)
		rsaWant(t, "ready stock increases, missing items excluded", w.rsaReady(t, rsaProduct1), 7)
		rsaWant(t, "missing items recorded", rsaProblem(got.GetItems()[0], inventoryv1.RestockProblemType_RESTOCK_PROBLEM_TYPE_MISSING), 3)
		rsaWant(t, "missing items recorded in analytic metric", w.rsaMetric(t).GetMissingCount(), 3)
	})
}

// 51 — warehouse:all accept a restock of Product 1 ALREADY listed in Warehouse 1, all received → listed product not
// listed again · all received recorded in analytic metric.
func TestRestockAcceptance_51_AListedProductIsNotListedAgain(t *testing.T) {
	rsaEach(t, imWarehouseAll, func(t *testing.T, w *rsaWorld) {
		earlier := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 1))
		_, err := w.svc.RestockRequestAccept(rsaWarehouseCtx(rsaWarehouse1), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
			TeamId: rsaWarehouse1, RequestId: earlier.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{w.rsaCounted(earlier.GetItems()[0], 1, 0)},
		}))
		if err != nil {
			t.Fatalf("the earlier restock that listed Product 1: %v", err)
		}

		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))
		w.rsaAcceptAs(t, r.GetId(), 0, w.rsaCounted(r.GetItems()[0], 10, 0))

		rsaWant(t, "listed product not listed again", w.rsaListed(t, rsaProduct1), 1)
		rsaWant(t, "all received recorded in analytic metric (1 + 10 today)", w.rsaMetric(t).GetAcceptedCount(), 11)
	})
}

// 52 — warehouse:all accept an ongoing restock with COD Rp 15.000, all received → COD recorded on restock · COD recorded
// in analytic metric.
func TestRestockAcceptance_52_TheCODOnTheAccept(t *testing.T) {
	rsaEach(t, imWarehouseAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))

		got := w.rsaAcceptAs(t, r.GetId(), 15_000, w.rsaCounted(r.GetItems()[0], 10, 0))

		rsaWant(t, "COD recorded on restock", got.GetWarehouseAdditionalCost(), 15_000)
		rsaWant(t, "COD recorded in analytic metric", w.rsaMetric(t).GetCodAmount(), 15_000)
	})
}

// rsaCorrect is 56 / 58: Product 1 10 pcs Rp 100.000 accepted onto Rack 1 with `accepted` received, corrected to `real`
// by the role (warehouse:owner, warehouse:admin), call RestockReceivedCountCorrect.
func rsaCorrect(t *testing.T, w *rsaWorld, accepted, real int64) (before, after *inventoryv1.RestockRequest) {
	t.Helper()

	r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))

	_, err := w.svc.RestockRequestAccept(rsaWarehouseCtx(rsaWarehouse1), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
		TeamId: rsaWarehouse1, RequestId: r.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{w.rsaCounted(r.GetItems()[0], accepted, 0)},
	}))
	if err != nil {
		t.Fatalf("accept %d: %v", accepted, err)
	}

	before = w.rsaDetail(t, rsaSelling1, r.GetId())

	_, err = w.client.RestockReceivedCountCorrect(context.Background(), rsaAs(w, &inventoryv1.RestockReceivedCountCorrectRequest{
		TeamId: rsaWarehouse1, RequestId: r.GetId(), Reason: rcReason,
		Lines: []*inventoryv1.ReceivedCountLine{{
			ItemId: r.GetItems()[0].GetId(), ExpectedReceivedCount: accepted, ReceivedCount: real, PlacementId: w.rack1,
		}},
	}))
	rsaOK(t, w, "RestockReceivedCountCorrect", err)

	return before, w.rsaDetail(t, rsaSelling1, r.GetId())
}

// 56 — all received 10 of 10, too high: 8 → ready stock decreases · stock on 1 rack decreases · missing items increase ·
// selling team sees correction value · correction recorded in product history · missing items recorded in analytic
// metric.
func TestRestockAcceptance_56_ACountTooHigh(t *testing.T) {
	rsaEach(t, imWarehouseAll[:2], func(t *testing.T, w *rsaWorld) {
		_, got := rsaCorrect(t, w, 10, 8)

		rsaWant(t, "ready stock decreases", w.rsaReady(t, rsaProduct1), 8)
		rsaWant(t, "stock on 1 rack decreases", w.rsaOnRack(t, rsaProduct1), 8)
		rsaWant(t, "missing items increase", got.GetItems()[0].GetMissingByCorrection(), 2)

		if rows := got.GetCountCorrections(); len(rows) != 1 || rows[0].GetTotal() != -20_000 && rows[0].GetTotal() != 20_000 {
			t.Errorf("Selling 1 reads corrections %+v — want one worth Rp 20.000", rows)
		}

		rsaWant(t, "correction recorded in product history", w.rsaHistory(t, rsaProduct1), []int64{10, -2})
		rsaWant(t, "missing items recorded in analytic metric", w.rsaMetric(t).GetMissingCount(), 2)
	})
}

// 58 — missing 7 of 10, too low: 9 → restock shows corrected received count · correction recorded in restock timeline ·
// ready stock increases · stock on 1 rack increases · missing items decrease · selling team sees correction value ·
// correction recorded in product history · missing items recorded in analytic metric.
func TestRestockAcceptance_58_ACountTooLow(t *testing.T) {
	rsaEach(t, imWarehouseAll[:2], func(t *testing.T, w *rsaWorld) {
		_, got := rsaCorrect(t, w, 7, 9)

		rsaWant(t, "restock shows corrected received count", got.GetItems()[0].GetReceivedCount(), 9)

		if rows := got.GetCountCorrections(); len(rows) != 1 || rows[0].GetReason() != rcReason || rows[0].GetActorUserId() != w.person {
			t.Errorf("correction rows %+v — want one with its reason, by %d", rows, w.person)
		}

		rsaWant(t, "ready stock increases", w.rsaReady(t, rsaProduct1), 9)
		rsaWant(t, "stock on 1 rack increases", w.rsaOnRack(t, rsaProduct1), 9)
		rsaWant(t, "missing items decrease (3 → 1 today)", w.rsaMetric(t).GetMissingCount(), 1)

		if rows := got.GetCountCorrections(); len(rows) != 1 || rows[0].GetTotal() != 20_000 && rows[0].GetTotal() != -20_000 {
			t.Errorf("Selling 1 reads corrections %+v — want one worth Rp 20.000", rows)
		}

		rsaWant(t, "correction recorded in product history", w.rsaHistory(t, rsaProduct1), []int64{7, 2})
	})
}

// 61 — warehouse:all accept an arrived restock, all received, no COD, while Warehouse 1 has no rack (its Rack 1 deleted,
// empty), call RestockRequestAccept → accept cannot finish: with no rack to name, the good units have nowhere to go and
// the count is refused for that reason.
func TestRestockAcceptance_61_NoRackNoAccept(t *testing.T) {
	rsaEach(t, imWarehouseAll, func(t *testing.T, w *rsaWorld) {
		_, err := w.svc.RackDelete(rsaWarehouseCtx(rsaWarehouse1), connect.NewRequest(&inventoryv1.RackDeleteRequest{
			TeamId: rsaWarehouse1, RackId: w.rack1,
		}))
		if err != nil {
			t.Fatalf("delete Warehouse 1's only rack: %v", err)
		}

		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))
		w.rsaArrive(t, r.GetId())

		_, err = w.client.RestockRequestAccept(context.Background(), rsaAs(w, &inventoryv1.RestockRequestAcceptRequest{
			TeamId: rsaWarehouse1, RequestId: r.GetId(),
			Lines: []*inventoryv1.RestockRequestReceivedLine{{ItemId: r.GetItems()[0].GetId(), ReceivedCount: 10}},
		}))
		if err == nil || !strings.Contains(err.Error(), "must say which placement") {
			t.Fatalf("%s accepted 10 units into a warehouse with no rack (%v), want it refused: no placement to name", w.role, err)
		}

		rsaWant(t, "status after the refused accept", w.rsaDetail(t, rsaSelling1, r.GetId()).GetStatus(), inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ARRIVED)
	})
}

// ═════ cancel and lost ═══════════════════════════════════════════════════════════════════════════════════════════

// rsaCancelled is 65 / 67: Product 1 10 pcs Rp 100.000, shipping Rp 10.000, cancelled by the role with the money
// returned or not → ongoing stock of 1 product decreases · target warehouse sees restock cancelled · total warehouse
// receive decreases.
func rsaCancelled(t *testing.T, w *rsaWorld, returned bool) (before int, got *inventoryv1.RestockRequest) {
	t.Helper()

	r := w.rsaRaise(t, 10_000, rsaLine(rsaProduct1, 10))
	rsaWant(t, "inbound before the cancel", w.rsaInbound(t), 10)
	before = len(w.rsaDetail(t, rsaSelling1, r.GetId()).GetLogs())

	_, err := w.client.RestockRequestCancel(context.Background(), rsaAs(w, &inventoryv1.RestockRequestCancelRequest{
		TeamId: rsaSelling1, RequestId: r.GetId(), MoneyReturned: returned,
	}))
	rsaOK(t, w, "RestockRequestCancel", err)

	rsaWant(t, "ongoing stock of 1 product decreases", w.rsaOngoing(t, rsaProduct1), 0)
	rsaWant(t, "target warehouse sees restock cancelled", w.rsaDetail(t, rsaWarehouse1, r.GetId()).GetStatus(),
		inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_CANCELLED)
	rsaWant(t, "total warehouse receive decreases", w.rsaInbound(t), 0)

	return before, w.rsaDetail(t, rsaSelling1, r.GetId())
}

// 65 — selling:all cancel an ongoing restock, money returned, call RestockRequestCancel → the three of rsaCancelled ·
// Product 1 stays on Warehouse 1's product list, 0 on hand (nothing unlinks by itself,
// a-warehouses-product-list-is-its-links).
func TestRestockAcceptance_65_CancelWithTheMoneyReturned(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		rsaCancelled(t, w, true)

		listed, onHand := w.rsaOnTheList(t, rsaProduct1)
		rsaWant(t, "Product 1 stays on Warehouse 1's product list", listed, true)
		rsaWant(t, "Product 1 stays with 0 on hand", onHand, 0)
	})
}

// 67 — the same, money not returned → status changed from ongoing to cancelled · cancel recorded in restock timeline ·
// and the three of 65.
func TestRestockAcceptance_67_CancelWithTheMoneyKept(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		before, got := rsaCancelled(t, w, false)

		rsaWant(t, "status changed from ongoing to cancelled", got.GetStatus(), inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_CANCELLED)

		row := rsaNewLog(t, w, before, got)
		rsaWant(t, "cancel recorded in restock timeline", row.GetToStatus(), inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_CANCELLED)
	})
}

// 70 — selling:all report an ongoing restock lost, with a reason, call RestockRequestMarkLost → ongoing stock of 1
// product decreases · target warehouse sees restock lost · total warehouse receive decreases · operational account
// balance unchanged · ⛔ *lost recorded in analytic metric* is replaced by the-restock-metric-is-the-owners-fourteen-fields:
// a lost restock is in no Restock field — raised and lost today, today reads its create alone.
func TestRestockAcceptance_70_ALostRestock(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))
		w.sent.events = nil

		_, err := w.client.RestockRequestMarkLost(context.Background(), rsaAs(w, &inventoryv1.RestockRequestMarkLostRequest{
			TeamId: rsaSelling1, RequestId: r.GetId(), Description: "kurir tidak bisa melacak",
		}))
		rsaOK(t, w, "RestockRequestMarkLost", err)

		rsaWant(t, "ongoing stock of 1 product decreases", w.rsaOngoing(t, rsaProduct1), 0)
		rsaWant(t, "target warehouse sees restock lost", w.rsaDetail(t, rsaWarehouse1, r.GetId()).GetStatus(),
			inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_LOST)
		rsaWant(t, "total warehouse receive decreases", w.rsaInbound(t), 0)

		// The paying account moves only on a restock's money event — the lost report publishes none.
		for _, e := range w.sent.events {
			if e.GetRestockCancelled() != nil || e.GetRestockUpdated() != nil || e.GetRestockRefunded() != nil || e.GetRestockCreated() != nil {
				t.Errorf("the lost report published %s — the operational account would move", e.GetEventId())
			}
		}

		metric := w.rsaMetric(t)
		rsaWant(t, "a lost restock is in no Restock field (today: its create alone)",
			fmt.Sprint(metric.GetOrderedCount(), metric.GetCreatedTransactionCount(), metric.GetCancelCount(),
				metric.GetCancelTransactionCount(), metric.GetAcceptedCount(), metric.GetMissingCount()), "10 1 0 0 0 0")
	})
}

// ═════ resolve ═══════════════════════════════════════════════════════════════════════════════════════════════════

// 72 — selling:all follow up lost restocks, call RestockRequestList (the lost tab) → restock listed in lost tab.
func TestRestockAcceptance_72_TheLostTab(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		lost := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))
		other := w.rsaRaise(t, 0, rsaLine(rsaProduct2, 3))

		_, err := w.svc.RestockRequestMarkLost(rsaSellerCtx(), connect.NewRequest(&inventoryv1.RestockRequestMarkLostRequest{TeamId: rsaSelling1, RequestId: lost.GetId()}))
		if err != nil {
			t.Fatalf("mark lost: %v", err)
		}

		res, err := w.client.RestockRequestList(context.Background(), rsaAs(w, &inventoryv1.RestockRequestListRequest{
			TeamId: rsaSelling1, Filter: &inventoryv1.RestockRequestListFilter{Status: inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_LOST},
			Page: page1(),
		}))
		rsaOK(t, w, "RestockRequestList", err)

		if ids := res.Msg.GetIds(); len(ids) != 1 || ids[0] != lost.GetId() {
			t.Errorf("lost tab lists %v, want only restock %d (not the ongoing %d)", ids, lost.GetId(), other.GetId())
		}
	})
}

// rsaResolve is the role's RestockResolutionCreate on a restock.
func (w *rsaWorld) rsaResolve(t *testing.T, req *inventoryv1.RestockResolutionCreateRequest) {
	t.Helper()

	req.TeamId = rsaSelling1

	_, err := w.client.RestockResolutionCreate(context.Background(), rsaAs(w, req))
	rsaOK(t, w, "RestockResolutionCreate", err)
}

func rsaResent(restock uint64, count int64) *inventoryv1.RestockResolutionCreateRequest {
	return &inventoryv1.RestockResolutionCreateRequest{
		RestockId: restock, Type: inventoryv1.RestockResolutionType_RESTOCK_RESOLUTION_TYPE_RESHIPPING, IdempotencyKey: fmt.Sprintf("rsa-resent-%d", restock),
		Reshipping: &inventoryv1.RestockReshippingParcel{
			ShipmentChannelId: 9,
			Lines:             []*inventoryv1.RestockReshippingLine{{ProductId: rsaProduct1.id, Count: uint64(count), PriceUnit: 10_000}},
		},
	}
}

func rsaRefund(restock uint64, amount float64) *inventoryv1.RestockResolutionCreateRequest {
	return &inventoryv1.RestockResolutionCreateRequest{
		RestockId: restock, Type: inventoryv1.RestockResolutionType_RESTOCK_RESOLUTION_TYPE_REFUND, IdempotencyKey: fmt.Sprintf("rsa-refund-%d", restock),
		RefundAmount: amount, FinanceAccountId: rsaAccount1, Note: "dana dikembalikan",
	}
}

func rsaSolutions(t *testing.T, w *rsaWorld, id uint64) []inventoryv1.RestockResolutionType {
	t.Helper()

	var types []inventoryv1.RestockResolutionType
	for _, r := range w.rsaDetail(t, rsaSelling1, id).GetResolutions() {
		types = append(types, r.GetType())
	}

	return types
}

// rsaAccepted is the given's accepted restock of Product 1 10 pcs: `received` in the box, `broken` of them broken.
func (w *rsaWorld) rsaAccepted(t *testing.T, received, broken int64) *inventoryv1.RestockRequest {
	t.Helper()

	r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))

	_, err := w.svc.RestockRequestAccept(rsaWarehouseCtx(rsaWarehouse1), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
		TeamId: rsaWarehouse1, RequestId: r.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{w.rsaCounted(r.GetItems()[0], received, broken)},
	}))
	if err != nil {
		t.Fatalf("accept: %v", err)
	}

	return r
}

// 76 — selling:all record the supplier's solution on an accepted restock with broken items: goods resent, call
// RestockResolutionCreate → solution recorded on restock.
func TestRestockAcceptance_76_GoodsResent(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaAccepted(t, 10, 2)

		w.rsaResolve(t, rsaResent(r.GetId(), 2))

		rsaWant(t, "solution recorded on restock", rsaSolutions(t, w, r.GetId()),
			[]inventoryv1.RestockResolutionType{inventoryv1.RestockResolutionType_RESTOCK_RESOLUTION_TYPE_RESHIPPING})
	})
}

// 77 — selling:all record the platform's solution on a LOST restock of Product 1 10 pcs Rp 100.000: money refunded Rp
// 100.000 into Account 1, call RestockResolutionCreate → solution recorded on restock.
func TestRestockAcceptance_77_ThePlatformRefunds(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))

		_, err := w.svc.RestockRequestMarkLost(rsaSellerCtx(), connect.NewRequest(&inventoryv1.RestockRequestMarkLostRequest{TeamId: rsaSelling1, RequestId: r.GetId()}))
		if err != nil {
			t.Fatalf("mark lost: %v", err)
		}

		w.rsaResolve(t, rsaRefund(r.GetId(), 100_000))

		rsaWant(t, "solution recorded on restock", rsaSolutions(t, w, r.GetId()),
			[]inventoryv1.RestockResolutionType{inventoryv1.RestockResolutionType_RESTOCK_RESOLUTION_TYPE_REFUND})
	})
}

// 80 — selling:all record the supplier's solution on an accepted restock with 5 missing: 3 resent, 2 refunded Rp 20.000,
// call RestockResolutionCreate (once per solution) → both solutions recorded on restock.
func TestRestockAcceptance_80_ResentAndRefunded(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaAccepted(t, 5, 0)

		w.rsaResolve(t, rsaResent(r.GetId(), 3))
		w.rsaResolve(t, rsaRefund(r.GetId(), 20_000))

		got := rsaSolutions(t, w, r.GetId())
		if len(got) != 2 || !(rsaHas(got, inventoryv1.RestockResolutionType_RESTOCK_RESOLUTION_TYPE_RESHIPPING) &&
			rsaHas(got, inventoryv1.RestockResolutionType_RESTOCK_RESOLUTION_TYPE_REFUND)) {
			t.Errorf("solutions on the restock %v, want the resend and the refund", got)
		}
	})
}

func rsaHas[T comparable](xs []T, x T) bool {
	for _, y := range xs {
		if y == x {
			return true
		}
	}

	return false
}
