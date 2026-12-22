package inventory_v1_test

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

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE INVENTORY COUNTS' `unittest` ACCEPTANCE GIVENS — docs/acceptances/inventory/opname.md (backlog #196), one test per
// id (TestOpnameAcceptance_<id>_…), one subtest per role the given names (`warehouse:all` = the warehouse owner, admin
// and staff; `selling:all` = the selling owner, admin and CS), each in a database of its own. batch.md's and
// adjustment.md's givens (batch_acceptance_test.go, adjustment_acceptance_test.go) run on the same harness, the `ic…`
// helpers below.
//
// The WHEN is called as the app serves it: inventory's register behind the validator and the REAL access interceptor,
// the caller's role resolved in their own team — so a role's run proves its request_policy lets it in. The given's
// SETUP (stock received, a count planned and counted, an old loss) is done in-process, as the earlier steps of the story
// it is; the then is read from the answer and from inventory's own tables (the batches = ready stock, the rack rows, the
// problem register) and, for money, from the liability and expense posters the service writes to.
//
// THE SEED (## seed): Selling 1 (Product 1–3), Selling 2 (Product 4), Warehouse 1 (Rack 1–3), Warehouse 2. Ids far
// from every other test's.

const (
	icSelling1   uint64 = 9_196_401
	icSelling2   uint64 = 9_196_402
	icWarehouse1 uint64 = 9_196_403
	icWarehouse2 uint64 = 9_196_404

	icProduct1 uint64 = 9_196_411
	icProduct2 uint64 = 9_196_412
	icProduct3 uint64 = 9_196_413
	icProduct4 uint64 = 9_196_414
)

var (
	icSellingAll   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	icWarehouseAll = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}
	icOwnerAdmin   = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN}
)

// icPerson is the seed's one person holding `role` in `team`.
func icPerson(team uint64, role role_basev1.Role) uint64 {
	return team*1000 + uint64(role)
}

// icCtx is that person's request as the access interceptor leaves it — for the given's in-process setup steps.
func icCtx(team uint64, role role_basev1.Role) context.Context {
	return ctxAs(icPerson(team, role), team, role)
}

// icRoles is the access interceptor's role lookup: each person holds their one role in their own team, none elsewhere.
type icRoles struct {
	warehouses map[uint64]bool
}

func (r icRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	if user/1000 != team {
		return access_interceptors.Access{}, nil
	}

	role := role_basev1.Role(user % 1000)

	kind := icSellingAll
	if r.warehouses[team] {
		kind = icWarehouseAll
	}

	if !slices.Contains(kind, role) {
		return access_interceptors.Access{}, nil
	}

	return access_interceptors.Access{Role: role}, nil
}

func (icRoles) Invalidate(context.Context, uint64) error { return nil }

// icApp is a service mounted as the app mounts it.
type icApp struct {
	signer *san_auth.Signer
	client *http.Client
	url    string
}

// icMount puts the service's register behind the validator and the real interceptor; the teams named are warehouses,
// every other team a selling team.
func icMount(t *testing.T, svc *inventory_v1.Service, warehouses ...uint64) *icApp {
	t.Helper()

	roles := icRoles{warehouses: map[uint64]bool{}}
	for _, w := range warehouses {
		roles.warehouses[w] = true
	}

	signer := san_auth.NewSigner("inventory-counts-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, roles))

	mux := http.NewServeMux()
	san_grpc.Register(mux, inventory_service.NewRegister(mux, svc, chain))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return &icApp{signer: signer, client: server.Client(), url: server.URL}
}

func (a *icApp) opname() inventoryv1connect.OpnameServiceClient {
	return inventoryv1connect.NewOpnameServiceClient(a.client, a.url)
}

func (a *icApp) found() inventoryv1connect.FoundRequestServiceClient {
	return inventoryv1connect.NewFoundRequestServiceClient(a.client, a.url)
}

func (a *icApp) takes() inventoryv1connect.OrderTransactionServiceClient {
	return inventoryv1connect.NewOrderTransactionServiceClient(a.client, a.url)
}

func (a *icApp) transfers() inventoryv1connect.WarehouseTransferServiceClient {
	return inventoryv1connect.NewWarehouseTransferServiceClient(a.client, a.url)
}

func (a *icApp) stock() inventoryv1connect.InventoryServiceClient {
	return inventoryv1connect.NewInventoryServiceClient(a.client, a.url)
}

func (a *icApp) racks() inventoryv1connect.RackServiceClient {
	return inventoryv1connect.NewRackServiceClient(a.client, a.url)
}

func (a *icApp) restocks() inventoryv1connect.RestockRequestServiceClient {
	return inventoryv1connect.NewRestockRequestServiceClient(a.client, a.url)
}

func (a *icApp) analytic() inventoryv1connect.InventoryAnalyticServiceClient {
	return inventoryv1connect.NewInventoryAnalyticServiceClient(a.client, a.url)
}

// icReq is a request signed for the person, as the app's frontend sends it.
func icReq[T any](t *testing.T, a *icApp, person uint64, msg *T) *connect.Request[T] {
	t.Helper()

	token, err := a.signer.Sign(&role_basev1.Identity{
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

// icAdmitted fails as an app bug when the interceptor refused a call the given names the role for.
func icAdmitted(t *testing.T, role role_basev1.Role, what string, err error) {
	t.Helper()

	code := connect.CodeOf(err)
	if err != nil && (code == connect.CodePermissionDenied || code == connect.CodeUnauthenticated) {
		t.Fatalf("APP BUG — %s is refused %s, which the given names it for: %v", role, what, err)
	}
}

// icMust is icAdmitted, and the call must succeed.
func icMust(t *testing.T, role role_basev1.Role, what string, err error) {
	t.Helper()

	icAdmitted(t, role, what, err)

	if err != nil {
		t.Fatalf("%s as %s: %v", what, role, err)
	}
}

// icEach runs a given once per role it names, each in a subtest (and so a database) of its own.
func icEach(t *testing.T, roles []role_basev1.Role, run func(t *testing.T, role role_basev1.Role)) {
	t.Helper()

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			run(t, role)
		})
	}
}

// icRefusedByTheCount: the call is refused and the refusal names the count.
func icRefusedByTheCount(t *testing.T, role role_basev1.Role, what string, err error, session uint64) {
	t.Helper()

	icAdmitted(t, role, what, err)

	if connect.CodeOf(err) != connect.CodeFailedPrecondition || !strings.Contains(err.Error(), fmt.Sprintf("count #%d", session)) {
		t.Fatalf("%s as %s: err = %v — want refused, naming count #%d", what, role, err, session)
	}
}

// ═════ the seed's world ═════════════════════════════════════════════════════════════════════════════════════════════

type icWorld struct {
	*icApp

	svc     *inventory_v1.Service
	db      *gorm.DB
	poster  *recordingPoster
	expense *recordingExpense

	rack1, rack2, rack3 uint64
}

func icFacts() fakeFacts {
	return fakeFacts{
		icProduct1: {TeamID: icSelling1, ProductCode: "P-1", Name: "Product 1"},
		icProduct2: {TeamID: icSelling1, ProductCode: "P-2", Name: "Product 2"},
		icProduct3: {TeamID: icSelling1, ProductCode: "P-3", Name: "Product 3"},
		icProduct4: {TeamID: icSelling2, ProductCode: "P-4", Name: "Product 4"},
	}
}

// icSeed is the seed: its teams, products and Warehouse 1's three empty racks. The stock is the case's.
func icSeed(t *testing.T) *icWorld {
	t.Helper()

	db := san_testdb.DB(t)
	w := &icWorld{db: db, poster: &recordingPoster{}, expense: &recordingExpense{}}
	w.svc = inventory_v1.NewService(db, w.poster, w.expense, nil, nil, icFacts(), nil, nil, nil, nil)
	w.icApp = icMount(t, w.svc, icWarehouse1, icWarehouse2)

	w.rack1 = icRack(t, w.svc, "RACK-1", "Rack 1")
	w.rack2 = icRack(t, w.svc, "RACK-2", "Rack 2")
	w.rack3 = icRack(t, w.svc, "RACK-3", "Rack 3")

	return w
}

func icRack(t *testing.T, svc *inventory_v1.Service, code, name string) uint64 {
	t.Helper()

	res, err := svc.RackCreate(icCtx(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_OWNER), connect.NewRequest(&inventoryv1.RackCreateRequest{
		TeamId: icWarehouse1, Code: code, Name: name,
	}))
	if err != nil {
		t.Fatalf("seed %s: %v", name, err)
	}

	return res.Msg.GetRack().GetId()
}

// icPut is units put away on a rack.
type icPut struct {
	rack uint64
	n    int64
}

// restockReq raises a restock of n units of a product for its team at `unit` a piece (in-process, as its owner).
func (w *icWorld) restockReq(t *testing.T, product uint64, n int64, unit float64) *inventoryv1.RestockRequest {
	t.Helper()

	team := icFacts()[product].TeamID

	created, err := w.svc.RestockRequestCreate(icCtx(team, role_basev1.Role_ROLE_SELLING_OWNER), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: team, WarehouseId: icWarehouse1,
		Items: []*inventoryv1.RestockRequestItem{{ProductId: product, ProductCode: "SKU", Name: "Product", Count: n, Total: float64(n) * unit}},
	}))
	if err != nil {
		t.Fatalf("restock create: %v", err)
	}

	return created.Msg.GetRequest()
}

func icAcceptReq(r *inventoryv1.RestockRequest, n int64, puts []icPut) *inventoryv1.RestockRequestAcceptRequest {
	placements := make([]*inventoryv1.RestockPlacement, 0, len(puts))
	for _, p := range puts {
		placements = append(placements, &inventoryv1.RestockPlacement{PlacementId: p.rack, Quantity: p.n})
	}

	return &inventoryv1.RestockRequestAcceptRequest{
		TeamId: icWarehouse1, RequestId: r.GetId(),
		Lines: []*inventoryv1.RestockRequestReceivedLine{{ItemId: r.GetItems()[0].GetId(), ReceivedCount: n, Placements: placements}},
	}
}

// receiveBy receives a restock of a product at `unit` a piece, put away as `puts`, accepted in-process by `accepter`;
// it answers the batch it made.
func (w *icWorld) receiveBy(t *testing.T, accepter uint64, product uint64, unit float64, puts ...icPut) uint64 {
	t.Helper()

	var n int64
	for _, p := range puts {
		n += p.n
	}

	r := w.restockReq(t, product, n, unit)

	ctx := ctxAs(accepter, icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_ADMIN)

	_, err := w.svc.RestockRequestAccept(ctx, connect.NewRequest(icAcceptReq(r, n, puts)))
	if err != nil {
		t.Fatalf("restock accept: %v", err)
	}

	var batch uint64

	err = w.db.Raw(`SELECT id FROM batches WHERE product_id = ? AND warehouse_id = ? ORDER BY id DESC LIMIT 1`, product, icWarehouse1).
		Scan(&batch).
		Error
	if err != nil || batch == 0 {
		t.Fatalf("the restock's batch: %d, %v", batch, err)
	}

	return batch
}

// receive is receiveBy as Warehouse 1's admin.
func (w *icWorld) receive(t *testing.T, product uint64, unit float64, puts ...icPut) uint64 {
	t.Helper()

	return w.receiveBy(t, icPerson(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_ADMIN), product, unit, puts...)
}

// move carries units of a product between racks, in-process, as the staff.
func (w *icWorld) move(t *testing.T, product, from, to uint64, n int64) {
	t.Helper()

	_, err := w.svc.RackMove(icCtx(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_STAFF), connect.NewRequest(&inventoryv1.RackMoveRequest{
		TeamId: icWarehouse1, FromRackId: from, Lines: []*inventoryv1.RackMoveLine{{ProductId: product, Quantity: n, ToRackId: to}},
	}))
	if err != nil {
		t.Fatalf("move %d of product %d: %v", n, product, err)
	}
}

// loseBy writes an old loss: Stock Adjust \"lost\" of n units of a batch on a rack, in-process, as the admin.
func (w *icWorld) lose(t *testing.T, product, batch, rack uint64, n int64) {
	t.Helper()

	_, err := w.svc.StockAdjust(icCtx(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_ADMIN), connect.NewRequest(&inventoryv1.StockAdjustRequest{
		WarehouseId: icWarehouse1, ProductId: product, Place: &inventoryv1.StockAdjustRequest_RackId{RackId: rack},
		ReasonType: inventoryv1.StockAdjustReason_STOCK_ADJUST_REASON_LOST, BatchId: batch, Quantity: n, Reason: "gone from the shelf",
	}))
	if err != nil {
		t.Fatalf("an old loss of %d: %v", n, err)
	}
}

// ready is a product's ready stock in Warehouse 1: what its batches hold.
func (w *icWorld) ready(t *testing.T, product uint64) int64 {
	t.Helper()

	var n int64

	err := w.db.Raw(`SELECT COALESCE(SUM(stock_count), 0) FROM batches WHERE product_id = ? AND warehouse_id = ?`, product, icWarehouse1).
		Scan(&n).
		Error
	if err != nil {
		t.Fatalf("ready stock: %v", err)
	}

	return n
}

func (w *icWorld) onRack(t *testing.T, product, rack uint64) int64 {
	t.Helper()

	return rackCount(t, w.db, product, rack)
}

func (w *icWorld) batches(t *testing.T, product uint64) []models.Batch {
	t.Helper()

	var out []models.Batch

	err := w.db.Where("product_id = ? AND warehouse_id = ?", product, icWarehouse1).Order("id").Find(&out).Error
	if err != nil {
		t.Fatalf("batches: %v", err)
	}

	return out
}

// plan starts a count in-process, as the owner.
func (w *icWorld) plan(t *testing.T, plan inventoryv1.OpnamePlan, team, product, rack uint64) *inventoryv1.OpnameSession {
	t.Helper()

	res, err := w.svc.OpnameSessionCreate(icCtx(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_OWNER), connect.NewRequest(&inventoryv1.OpnameSessionCreateRequest{
		TeamId: icWarehouse1, Plan: plan, FilterTeamId: team, FilterProductId: product, FilterPlacementId: rack,
	}))
	if err != nil {
		t.Fatalf("plan a count: %v", err)
	}

	return res.Msg.GetSession()
}

func (w *icWorld) countProduct1(t *testing.T) *inventoryv1.OpnameSession {
	t.Helper()

	return w.plan(t, inventoryv1.OpnamePlan_OPNAME_PLAN_PRODUCT, 0, icProduct1, 0)
}

// rows is every row of a count, keyed by (product, rack), as the admin reads it.
func (w *icWorld) rows(t *testing.T, session uint64) map[[2]uint64]*inventoryv1.OpnameRow {
	t.Helper()

	res, err := w.svc.OpnameRowList(icCtx(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_ADMIN), connect.NewRequest(&inventoryv1.OpnameRowListRequest{
		TeamId: icWarehouse1, Filter: &inventoryv1.OpnameRowListFilter{SessionId: session}, Page: page1(),
	}))
	if err != nil {
		t.Fatalf("row list: %v", err)
	}

	out := map[[2]uint64]*inventoryv1.OpnameRow{}

	for _, item := range res.Msg.GetItems() {
		for _, r := range item.GetRow().GetMapData() {
			out[[2]uint64{r.GetProductId(), r.GetPlacementId()}] = r
		}
	}

	return out
}

func (w *icWorld) row(t *testing.T, session, product, rack uint64) *inventoryv1.OpnameRow {
	t.Helper()

	r := w.rows(t, session)[[2]uint64{product, rack}]
	if r == nil {
		t.Fatalf("no row for product %d on rack %d", product, rack)
	}

	return r
}

// count enters a count of a row in-process, as `ctx`.
func (w *icWorld) count(t *testing.T, ctx context.Context, row uint64, n int64) {
	t.Helper()

	_, err := w.svc.OpnameRowCount(ctx, connect.NewRequest(&inventoryv1.OpnameRowCountRequest{TeamId: icWarehouse1, RowId: row, Count: n}))
	if err != nil {
		t.Fatalf("count %d: %v", n, err)
	}
}

// icMarkReq marks a row counted with every reason written.
func icMarkReq(row uint64, broken int64) *inventoryv1.OpnameRowMarkCountedRequest {
	return &inventoryv1.OpnameRowMarkCountedRequest{
		TeamId: icWarehouse1, RowId: row, BrokenCount: broken,
		BrokenNote: "torn at the seam", LostNote: "not found, checked under the shelf", SurplusNote: "found behind the box",
	}
}

// countRow counts a row and marks it counted, with every reason written — in-process, as the staff.
func (w *icWorld) countRow(t *testing.T, session, product, rack uint64, counted, broken int64) {
	t.Helper()

	staff := icCtx(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_STAFF)
	r := w.row(t, session, product, rack)

	w.count(t, staff, r.GetId(), counted)

	_, err := w.svc.OpnameRowMarkCounted(staff, connect.NewRequest(icMarkReq(r.GetId(), broken)))
	if err != nil {
		t.Fatalf("mark product %d on rack %d counted: %v", product, rack, err)
	}
}

// countAsBooked counts every row not counted yet at what the system says.
func (w *icWorld) countAsBooked(t *testing.T, session uint64) {
	t.Helper()

	for key, r := range w.rows(t, session) {
		if r.GetStatus() != inventoryv1.OpnameRowStatus_OPNAME_ROW_STATUS_COUNTED {
			w.countRow(t, session, key[0], key[1], r.GetSystemStockCount(), 0)
		}
	}
}

// finalizeAsOwner settles a count in-process, as the owner — who counted nothing in it.
func (w *icWorld) finalizeAsOwner(t *testing.T, session uint64) {
	t.Helper()

	_, err := w.svc.OpnameSessionFinalize(icCtx(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_OWNER), connect.NewRequest(&inventoryv1.OpnameSessionFinalizeRequest{
		TeamId: icWarehouse1, SessionId: session,
	}))
	if err != nil {
		t.Fatalf("finalize the count: %v", err)
	}
}

// finalize is the WHEN: OpnameSessionFinalize through the interceptor, as the role.
func (w *icWorld) finalize(t *testing.T, role role_basev1.Role, session uint64) *inventoryv1.OpnameSessionFinalizeResponse {
	t.Helper()

	res, err := w.opname().OpnameSessionFinalize(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), &inventoryv1.OpnameSessionFinalizeRequest{
		TeamId: icWarehouse1, SessionId: session,
	}))
	icMust(t, role, "OpnameSessionFinalize", err)

	return res.Msg
}

// report sends a found report in-process, as `ctx`.
func (w *icWorld) report(t *testing.T, ctx context.Context, product, rack uint64, n int64) *inventoryv1.FoundRequest {
	t.Helper()

	res, err := w.svc.FoundRequestCreate(ctx, connect.NewRequest(&inventoryv1.FoundRequestCreateRequest{
		TeamId: icWarehouse1, ProductId: product, RackId: rack, Quantity: n, Note: "behind the cartons",
	}))
	if err != nil {
		t.Fatalf("report %d found: %v", n, err)
	}

	return res.Msg.GetFoundRequest()
}

// staffReport is a found report the staff sends.
func (w *icWorld) staffReport(t *testing.T, product, rack uint64, n int64) *inventoryv1.FoundRequest {
	t.Helper()

	return w.report(t, icCtx(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_STAFF), product, rack, n)
}

// noDebtChanges: nothing reached the warehouse's debt to a selling team, nor its stock-loss expense.
func (w *icWorld) noDebtChanges(t *testing.T, then string) {
	t.Helper()

	if len(w.poster.damaged) != 0 || len(w.expense.posted) != 0 {
		t.Fatalf("%s: debt postings %+v, expense postings %+v — want none", then, w.poster.damaged, w.expense.posted)
	}
}

// lostToday is today's Lost stock metric row in Warehouse 1, read through the interceptor as the role.
func (w *icWorld) lostToday(t *testing.T, role role_basev1.Role) *inventoryv1.InventoryLostMetric {
	t.Helper()

	res, err := w.analytic().MetricData(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), &inventoryv1.MetricDataRequest{
		TeamId: icWarehouse1, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_DAILY, Keys: dayKeys(dayOf(0)),
		Filters: []*analytic_basev1.FilterItem{windowOf(dayOf(3), dayOf(0))}, MetricIds: []string{lostMetricID},
	}))
	icMust(t, role, "MetricData (lost stock)", err)

	return res.Msg.GetMetricDatas()[0].GetLostByDay().GetItems()[dayOf(0)]
}

// ═════ ## create ════════════════════════════════════════════════════════════════════════════════════════════════════

// icCreate is the WHEN of create: OpnameSessionCreate through the interceptor, as the role.
func (w *icWorld) icCreate(t *testing.T, role role_basev1.Role, req *inventoryv1.OpnameSessionCreateRequest) *inventoryv1.OpnameSession {
	t.Helper()

	req.TeamId = icWarehouse1

	res, err := w.opname().OpnameSessionCreate(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), req))
	icMust(t, role, "OpnameSessionCreate", err)

	return res.Msg.GetSession()
}

// rowBook is a count's rows as (product, rack) → the system's figure.
func (w *icWorld) rowBook(t *testing.T, session uint64) map[[2]uint64]int64 {
	t.Helper()

	out := map[[2]uint64]int64{}
	for key, r := range w.rows(t, session) {
		out[key] = r.GetSystemStockCount()
	}

	return out
}

// 3 · warehouse:owner warehouse:admin (plan: all racks · Rack 1, 2 and 3, Rack 3 empty · Product 1 5 on Rack 1 ·
// Product 2 at 0 in system on Rack 1, 3 on Rack 2) · OpnameSessionCreate → a row per product on each rack, those at 0
// in system included · nothing else can be done to it there: no move, sample, adjustment, put-away or found report.
func TestOpnameAcceptance_3_EveryRackIsTakenAndLocked(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
		w.receive(t, icProduct2, 10_000, icPut{w.rack1, 3})
		w.move(t, icProduct2, w.rack1, w.rack2, 3)

		s := w.icCreate(t, role, &inventoryv1.OpnameSessionCreateRequest{Plan: inventoryv1.OpnamePlan_OPNAME_PLAN_ALL})

		got := w.rowBook(t, s.GetId())
		want := map[[2]uint64]int64{{icProduct1, w.rack1}: 5, {icProduct2, w.rack1}: 0, {icProduct2, w.rack2}: 3}
		if len(got) != len(want) {
			t.Fatalf("rows %v — want a row per product on each rack, those at 0 included: %v", got, want)
		}

		for key, n := range want {
			if book, ok := got[key]; !ok || book != n {
				t.Fatalf("rows %v — want product %d on rack %d at %d", got, key[0], key[1], n)
			}
		}

		person := icPerson(icWarehouse1, role)

		_, err := w.racks().RackMove(context.Background(), icReq(t, w.icApp, person, &inventoryv1.RackMoveRequest{
			TeamId: icWarehouse1, FromRackId: w.rack1, Lines: []*inventoryv1.RackMoveLine{{ProductId: icProduct1, Quantity: 1, ToRackId: w.rack3}},
		}))
		icRefusedByTheCount(t, role, "a move", err, s.GetId())

		_, err = w.racks().RackSample(context.Background(), icReq(t, w.icApp, person, &inventoryv1.RackSampleRequest{
			TeamId: icWarehouse1, RackId: w.rack1, Recipient: "Buyer", Lines: []*inventoryv1.RackSampleLine{{ProductId: icProduct1, Quantity: 1}},
		}))
		icRefusedByTheCount(t, role, "a sample", err, s.GetId())

		_, err = w.stock().StockAdjust(context.Background(), icReq(t, w.icApp, person, &inventoryv1.StockAdjustRequest{
			WarehouseId: icWarehouse1, ProductId: icProduct1, Place: &inventoryv1.StockAdjustRequest_RackId{RackId: w.rack1},
			OnHand: 4, Reason: "recount",
		}))
		icRefusedByTheCount(t, role, "an adjustment", err, s.GetId())

		r := w.restockReq(t, icProduct1, 2, 10_000)

		_, err = w.restocks().RestockRequestAccept(context.Background(), icReq(t, w.icApp, person, icAcceptReq(r, 2, []icPut{{w.rack1, 2}})))
		icRefusedByTheCount(t, role, "a put-away", err, s.GetId())

		_, err = w.found().FoundRequestCreate(context.Background(), icReq(t, w.icApp, person, &inventoryv1.FoundRequestCreateRequest{
			TeamId: icWarehouse1, ProductId: icProduct1, RackId: w.rack1, Quantity: 1, Note: "behind the box",
		}))
		icRefusedByTheCount(t, role, "a found report", err, s.GetId())

		if a, ready := w.onRack(t, icProduct1, w.rack1), w.ready(t, icProduct1); a != 5 || ready != 5 {
			t.Fatalf("Product 1: Rack 1 %d, ready %d — want 5 and 5, nothing done to it", a, ready)
		}
	})
}

// 4 · selling:all (count of all racks active in Warehouse 1 · Product 1 5 on Rack 1, only there) ·
// OrderTransactionCreate → a product on a counted rack cannot be ordered, the refusal names the count.
func TestOpnameAcceptance_4_ACountedProductCannotBeOrdered(t *testing.T) {
	icEach(t, icSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})

		s := w.plan(t, inventoryv1.OpnamePlan_OPNAME_PLAN_ALL, 0, 0, 0)

		_, err := w.takes().OrderTransactionCreate(context.Background(), icReq(t, w.icApp, icPerson(icSelling1, role), &inventoryv1.OrderTransactionCreateRequest{
			TeamId: icSelling1, IdempotencyKey: "ic-4", WarehouseId: icWarehouse1,
			Lines: []*inventoryv1.OrderTransactionLine{{ProductId: icProduct1, Quantity: 1}},
		}))
		icRefusedByTheCount(t, role, "an order", err, s.GetId())

		if n := w.onRack(t, icProduct1, w.rack1); n != 5 {
			t.Fatalf("Rack 1 holds %d, want 5 — nothing taken", n)
		}
	})
}

// 5 · selling:all (count of all racks active · Product 1 5 on Rack 1, only there · an order of Product 1 taken before
// the count · transfer to Warehouse 2) · WarehouseTransferCreate, OrderTransactionRelease → nothing else can be done to
// it there: no transfer or cancel.
func TestOpnameAcceptance_5_NoTransferOrCancelUnderTheCount(t *testing.T) {
	icEach(t, icSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})

		_, err := w.svc.OrderTransactionCreate(icCtx(icSelling1, role_basev1.Role_ROLE_SELLING_OWNER), connect.NewRequest(&inventoryv1.OrderTransactionCreateRequest{
			TeamId: icSelling1, IdempotencyKey: "ic-5", WarehouseId: icWarehouse1,
			Lines: []*inventoryv1.OrderTransactionLine{{ProductId: icProduct1, Quantity: 1}},
		}))
		if err != nil {
			t.Fatalf("the order taken before the count: %v", err)
		}

		s := w.plan(t, inventoryv1.OpnamePlan_OPNAME_PLAN_ALL, 0, 0, 0)
		person := icPerson(icSelling1, role)

		_, err = w.transfers().WarehouseTransferCreate(context.Background(), icReq(t, w.icApp, person, &inventoryv1.WarehouseTransferCreateRequest{
			TeamId: icSelling1, FromWarehouseId: icWarehouse1, ToWarehouseId: icWarehouse2,
			Lines: []*inventoryv1.WarehouseTransferLine{{ProductId: icProduct1, Count: 1}},
		}))
		icRefusedByTheCount(t, role, "a transfer", err, s.GetId())

		_, err = w.takes().OrderTransactionRelease(context.Background(), icReq(t, w.icApp, person, &inventoryv1.OrderTransactionReleaseRequest{
			TeamId: icSelling1, IdempotencyKey: "ic-5",
		}))
		icRefusedByTheCount(t, role, "the order's cancel", err, s.GetId())

		if n := w.onRack(t, icProduct1, w.rack1); n != 4 {
			t.Fatalf("Rack 1 holds %d, want 4 — nothing taken, nothing put back", n)
		}
	})
}

// 6 · warehouse:owner warehouse:admin (plan: one team, Selling 1 · Product 1 5 on Rack 1, Product 2 5 on Rack 2 ·
// Selling 2's Product 4 5 on Rack 1) · OpnameSessionCreate → only team Selling 1's products in the rows · the other
// team's product not locked.
func TestOpnameAcceptance_6_ATeamPlanTakesOnlyThatTeam(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
		w.receive(t, icProduct2, 10_000, icPut{w.rack2, 5})
		w.receive(t, icProduct4, 10_000, icPut{w.rack1, 5})

		s := w.icCreate(t, role, &inventoryv1.OpnameSessionCreateRequest{
			Plan: inventoryv1.OpnamePlan_OPNAME_PLAN_TEAM, FilterTeamId: icSelling1,
		})

		got := w.rowBook(t, s.GetId())
		if len(got) != 2 || got[[2]uint64{icProduct1, w.rack1}] != 5 || got[[2]uint64{icProduct2, w.rack2}] != 5 {
			t.Fatalf("rows %v — want only Selling 1's Product 1 on Rack 1 and Product 2 on Rack 2", got)
		}

		_, err := w.racks().RackMove(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), &inventoryv1.RackMoveRequest{
			TeamId: icWarehouse1, FromRackId: w.rack1, Lines: []*inventoryv1.RackMoveLine{{ProductId: icProduct4, Quantity: 1, ToRackId: w.rack3}},
		}))
		icMust(t, role, "a move of Selling 2's Product 4 (not locked)", err)

		if n := w.onRack(t, icProduct4, w.rack3); n != 1 {
			t.Fatalf("Product 4 on Rack 3: %d, want the 1 moved — the other team's product is not locked", n)
		}
	})
}

// 7 · warehouse:owner warehouse:admin (plan: one product, Product 1 · Product 1 2 on Rack 1, 3 on Rack 2) ·
// OpnameSessionCreate → both racks listed with the product.
func TestOpnameAcceptance_7_AProductPlanListsEveryRackItIsOn(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 2}, icPut{w.rack2, 3})

		s := w.icCreate(t, role, &inventoryv1.OpnameSessionCreateRequest{
			Plan: inventoryv1.OpnamePlan_OPNAME_PLAN_PRODUCT, FilterProductId: icProduct1,
		})

		got := w.rowBook(t, s.GetId())
		if len(got) != 2 || got[[2]uint64{icProduct1, w.rack1}] != 2 || got[[2]uint64{icProduct1, w.rack2}] != 3 {
			t.Fatalf("rows %v — want Product 1 on Rack 1 (2) and on Rack 2 (3)", got)
		}
	})
}

// 8 · warehouse:owner warehouse:admin (plan: one rack, Rack 1 · Rack 1 holds Product 1 · Product 1 also on Rack 2) ·
// OpnameSessionCreate → Product 1 counted on Rack 2 too.
func TestOpnameAcceptance_8_ARackPlanCountsItsProductsEverywhere(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 2}, icPut{w.rack2, 3})

		s := w.icCreate(t, role, &inventoryv1.OpnameSessionCreateRequest{
			Plan: inventoryv1.OpnamePlan_OPNAME_PLAN_PLACEMENT, FilterPlacementId: w.rack1,
		})

		got := w.rowBook(t, s.GetId())
		if _, ok := got[[2]uint64{icProduct1, w.rack2}]; !ok || got[[2]uint64{icProduct1, w.rack2}] != 3 {
			t.Fatalf("rows %v — want Product 1 counted on Rack 2 (3) too", got)
		}
	})
}

// ═════ ## count ═════════════════════════════════════════════════════════════════════════════════════════════════════

// icCounted is a row of Product 1 on Rack 1 (5 in system) in a fresh count, counted `n` in-process by the role's own
// person — the given's count — answering the row id.
func (w *icWorld) icCounted(t *testing.T, role role_basev1.Role, n int64) uint64 {
	t.Helper()

	w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
	s := w.countProduct1(t)
	r := w.row(t, s.GetId(), icProduct1, w.rack1)

	w.count(t, icCtx(icWarehouse1, role), r.GetId(), n)

	return r.GetId()
}

// icMark is the WHEN of mark row counted, through the interceptor as the role.
func (w *icWorld) icMark(t *testing.T, role role_basev1.Role, req *inventoryv1.OpnameRowMarkCountedRequest) *inventoryv1.OpnameRow {
	t.Helper()

	res, err := w.opname().OpnameRowMarkCounted(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), req))
	icMust(t, role, "OpnameRowMarkCounted", err)

	return res.Msg.GetRow()
}

func icDraftsOf(r *inventoryv1.OpnameRow) map[inventoryv1.OpnameDraftType]*inventoryv1.OpnameDraft {
	out := map[inventoryv1.OpnameDraftType]*inventoryv1.OpnameDraft{}
	for _, d := range r.GetDrafts() {
		out[d.GetType()] = d
	}

	return out
}

// 13 · warehouse:all (Rack 1 · Product 1 5 in system · counted 7) · OpnameRowCount → a surplus draft of 2, waiting for
// its reason.
func TestOpnameAcceptance_13_ACountOverTheBookDraftsASurplus(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
		s := w.countProduct1(t)
		r := w.row(t, s.GetId(), icProduct1, w.rack1)

		res, err := w.opname().OpnameRowCount(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), &inventoryv1.OpnameRowCountRequest{
			TeamId: icWarehouse1, RowId: r.GetId(), Count: 7,
		}))
		icMust(t, role, "OpnameRowCount", err)

		row := res.Msg.GetRow()
		if d := row.GetDrafts(); len(d) != 1 || d[0].GetType() != inventoryv1.OpnameDraftType_OPNAME_DRAFT_TYPE_SURPLUS ||
			d[0].GetStockCount() != 2 || d[0].GetNote() != "" {
			t.Fatalf("drafts %+v — want one surplus draft of 2 with no reason yet", d)
		}

		if row.GetStatus() == inventoryv1.OpnameRowStatus_OPNAME_ROW_STATUS_COUNTED {
			t.Fatalf("row %+v — want it still waiting (not counted) for the draft's reason", row)
		}
	})
}

// 17 · warehouse:all (Rack 1 · Product 1 5 in system · counted 3 · 1 broken · reasons for broken and lost) ·
// OpnameRowMarkCounted → drafts broken 1 and lost 1, each with its reason.
func TestOpnameAcceptance_17_BrokenAndLostDraftsWithTheirReasons(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		row := w.icCounted(t, role, 3)

		got := w.icMark(t, role, &inventoryv1.OpnameRowMarkCountedRequest{
			TeamId: icWarehouse1, RowId: row, BrokenCount: 1, BrokenNote: "torn at the seam", LostNote: "not on the shelf",
		})

		d := icDraftsOf(got)
		broken, lost := d[inventoryv1.OpnameDraftType_OPNAME_DRAFT_TYPE_BROKEN], d[inventoryv1.OpnameDraftType_OPNAME_DRAFT_TYPE_LOST]

		if len(got.GetDrafts()) != 2 || broken.GetStockCount() != 1 || broken.GetNote() != "torn at the seam" ||
			lost.GetStockCount() != 1 || lost.GetNote() != "not on the shelf" {
			t.Fatalf("drafts %+v — want broken 1 (torn at the seam) and lost 1 (not on the shelf)", got.GetDrafts())
		}

		if got.GetStatus() != inventoryv1.OpnameRowStatus_OPNAME_ROW_STATUS_COUNTED {
			t.Fatalf("row status %v, want counted", got.GetStatus())
		}
	})
}

// 19 · warehouse:all (Rack 1 · Product 1 5 in system · counted 7 · reason for surplus) · OpnameRowMarkCounted →
// surplus draft 2 with its reason.
func TestOpnameAcceptance_19_ASurplusDraftWithItsReason(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		row := w.icCounted(t, role, 7)

		got := w.icMark(t, role, &inventoryv1.OpnameRowMarkCountedRequest{TeamId: icWarehouse1, RowId: row, SurplusNote: "found behind the box"})

		if d := got.GetDrafts(); len(d) != 1 || d[0].GetType() != inventoryv1.OpnameDraftType_OPNAME_DRAFT_TYPE_SURPLUS ||
			d[0].GetStockCount() != 2 || d[0].GetNote() != "found behind the box" {
			t.Fatalf("drafts %+v — want surplus 2 (found behind the box)", d)
		}

		if got.GetStatus() != inventoryv1.OpnameRowStatus_OPNAME_ROW_STATUS_COUNTED {
			t.Fatalf("row status %v, want counted", got.GetStatus())
		}
	})
}

// 20 · warehouse:all (Rack 1 · Product 1 5 in system · counted 5) · OpnameRowMarkCounted → row counted, no drafts.
func TestOpnameAcceptance_20_AMatchingRowIsCountedWithNoDrafts(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		row := w.icCounted(t, role, 5)

		got := w.icMark(t, role, &inventoryv1.OpnameRowMarkCountedRequest{TeamId: icWarehouse1, RowId: row})

		if got.GetStatus() != inventoryv1.OpnameRowStatus_OPNAME_ROW_STATUS_COUNTED || len(got.GetDrafts()) != 0 {
			t.Fatalf("row %+v — want counted, no drafts", got)
		}
	})
}

// icSendBack is the WHEN of send back, through the interceptor as the role.
func (w *icWorld) icSendBack(t *testing.T, role role_basev1.Role, row uint64) *inventoryv1.OpnameRow {
	t.Helper()

	res, err := w.opname().OpnameRowSendBack(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), &inventoryv1.OpnameRowSendBackRequest{
		TeamId: icWarehouse1, RowId: row,
	}))
	icMust(t, role, "OpnameRowSendBack", err)

	return res.Msg.GetRow()
}

// 24 · warehouse:owner warehouse:admin (Rack 1 · Product 1 counted · drafts written) · OpnameRowSendBack → its count and
// drafts cleared.
func TestOpnameAcceptance_24_SendBackClearsTheCountAndDrafts(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
		s := w.countProduct1(t)
		w.countRow(t, s.GetId(), icProduct1, w.rack1, 3, 1)

		r := w.row(t, s.GetId(), icProduct1, w.rack1)
		if len(r.GetDrafts()) != 2 {
			t.Fatalf("setup: drafts %+v, want broken and lost written", r.GetDrafts())
		}

		got := w.icSendBack(t, role, r.GetId())

		if got.GetRevealed() || got.GetRecountedStockCount() != 0 || got.GetCountedById() != 0 || len(got.GetDrafts()) != 0 {
			t.Fatalf("row %+v — want its count (blind again, no figure, no counter) and its drafts cleared", got)
		}

		var drafts int64

		err := w.db.Model(&models.OpnameProblemsDraft{}).Where("opname_session_id = ?", s.GetId()).Count(&drafts).Error
		if err != nil || drafts != 0 {
			t.Fatalf("%d drafts survive the send back (%v)", drafts, err)
		}
	})
}

// 25 · warehouse:owner warehouse:admin (Rack 1 · Product 1 counted 3 · recounted 4 · no third count left · marked
// counted) · OpnameRowSendBack → row back to not counted · Product 1 needs to be counted again, with one recount.
func TestOpnameAcceptance_25_SendBackGivesTheRecountBack(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
		s := w.countProduct1(t)
		r := w.row(t, s.GetId(), icProduct1, w.rack1)
		staff := icCtx(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_STAFF)

		w.count(t, staff, r.GetId(), 3)
		w.count(t, staff, r.GetId(), 4)

		_, err := w.svc.OpnameRowMarkCounted(staff, connect.NewRequest(icMarkReq(r.GetId(), 0)))
		if err != nil {
			t.Fatalf("mark counted: %v", err)
		}

		got := w.icSendBack(t, role, r.GetId())

		if got.GetStatus() != inventoryv1.OpnameRowStatus_OPNAME_ROW_STATUS_CREATED || got.GetRecounted() {
			t.Fatalf("row %+v — want back to not counted, its recount unused", got)
		}

		w.count(t, staff, r.GetId(), 4)
		w.count(t, staff, r.GetId(), 5)

		_, err = w.svc.OpnameRowCount(staff, connect.NewRequest(&inventoryv1.OpnameRowCountRequest{TeamId: icWarehouse1, RowId: r.GetId(), Count: 6}))
		if connect.CodeOf(err) != connect.CodeFailedPrecondition {
			t.Fatalf("a third count after the send back: err = %v — want refused, one recount only", err)
		}
		wantCase(t, err, "opname_recount_used")
	})
}

// ═════ ## finalize ══════════════════════════════════════════════════════════════════════════════════════════════════

// 27 · warehouse:owner warehouse:admin (every row counted · all match the system) · OpnameSessionFinalize → count
// finalized, status finished.
func TestOpnameAcceptance_27_AMatchingCountFinishes(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
		w.receive(t, icProduct2, 10_000, icPut{w.rack2, 3})
		s := w.plan(t, inventoryv1.OpnamePlan_OPNAME_PLAN_ALL, 0, 0, 0)
		w.countAsBooked(t, s.GetId())

		got := w.finalize(t, role, s.GetId()).GetSession()

		if got.GetStatus() != inventoryv1.OpnameSessionStatus_OPNAME_SESSION_STATUS_FINISH || got.GetFinalizedById() != icPerson(icWarehouse1, role) {
			t.Fatalf("session %+v — want finished, finalized by %s", got, role)
		}
	})
}

// icOrdersAgain: as the selling role, an order of Product 1 goes and takes from Rack 1.
func (w *icWorld) icOrdersAgain(t *testing.T, role role_basev1.Role, key string) {
	t.Helper()

	_, err := w.takes().OrderTransactionCreate(context.Background(), icReq(t, w.icApp, icPerson(icSelling1, role), &inventoryv1.OrderTransactionCreateRequest{
		TeamId: icSelling1, IdempotencyKey: key, WarehouseId: icWarehouse1,
		Lines: []*inventoryv1.OrderTransactionLine{{ProductId: icProduct1, Quantity: 1}},
	}))
	icMust(t, role, "OrderTransactionCreate after the count", err)

	if n := w.onRack(t, icProduct1, w.rack1); n != 4 {
		t.Fatalf("Rack 1 holds %d, want 4 — the order took its unit", n)
	}
}

// 28 · selling:all (every row counted · all match the system · count finalized · Product 1 5 on Rack 1) ·
// OrderTransactionCreate → the counted products can be ordered again.
func TestOpnameAcceptance_28_AfterTheFinalizeItCanBeOrdered(t *testing.T) {
	icEach(t, icSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
		s := w.plan(t, inventoryv1.OpnamePlan_OPNAME_PLAN_ALL, 0, 0, 0)
		w.countAsBooked(t, s.GetId())
		w.finalizeAsOwner(t, s.GetId())

		w.icOrdersAgain(t, role, "ic-28")
	})
}

// icProblem is one row of the warehouse's problem register.
func (w *icWorld) problems(t *testing.T, product uint64) []models.WarehouseStockProblem {
	t.Helper()

	var out []models.WarehouseStockProblem

	err := w.db.Where("product_id = ?", product).Order("id").Find(&out).Error
	if err != nil {
		t.Fatalf("problems: %v", err)
	}

	return out
}

// 30 · warehouse:owner warehouse:admin (Product 1 5 in system, its batch at Rp 10.000 · counted 3 · 1 broken · 1 lost ·
// reasons written) · OpnameSessionFinalize → ready stock of Product 1 decreases by 2 · broken 1 and lost 1 recorded at
// their batch price · recorded in lost stock analytic metric.
func TestOpnameAcceptance_30_BrokenAndLostArePostedAtTheBatchPrice(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
		s := w.countProduct1(t)
		w.countRow(t, s.GetId(), icProduct1, w.rack1, 3, 1)

		w.finalize(t, role, s.GetId())

		if n := w.ready(t, icProduct1); n != 3 {
			t.Fatalf("ready stock %d — want 5 − 2 = 3", n)
		}

		got := map[models.ProblemType]int64{}
		for _, p := range w.problems(t, icProduct1) {
			if !san_money.Equal(p.PriceUnit, 10_000) {
				t.Fatalf("%s %d at %v — want the batch's Rp 10.000", p.ProblemType, p.ProblemStockCount, p.PriceUnit)
			}

			got[p.ProblemType] += p.ProblemStockCount
		}

		if len(got) != 2 || got[models.ProblemBroken] != 1 || got[models.ProblemLost] != 1 {
			t.Fatalf("recorded %v — want broken 1 and lost 1", got)
		}

		if lost := w.lostToday(t, role); lost.GetLostCount() != 1 {
			t.Fatalf("lost stock metric today: %+v — want lost 1", lost)
		}
	})
}

// 32 · warehouse:owner warehouse:admin (Product 1 · Rack 1 1 under · Rack 2 1 over) · OpnameSessionFinalize → recorded
// as a move between racks, no debt changes · ready stock of Product 1 unchanged · Rack 1 and Rack 2 corrected.
func TestOpnameAcceptance_32_AnUnderAndAnOverIsAMove(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5}, icPut{w.rack2, 5})
		s := w.countProduct1(t)
		w.countRow(t, s.GetId(), icProduct1, w.rack1, 4, 0)
		w.countRow(t, s.GetId(), icProduct1, w.rack2, 6, 0)

		res := w.finalize(t, role, s.GetId())

		if tx := res.GetTransactions(); len(tx) != 1 || tx[0].GetType() != inventoryv1.OpnameTransactionType_OPNAME_TRANSACTION_TYPE_MOVE {
			t.Fatalf("transactions %+v — want one move", tx)
		}

		w.noDebtChanges(t, "a move")

		if n := w.ready(t, icProduct1); n != 10 {
			t.Fatalf("ready stock %d — want 10, unchanged", n)
		}

		if a, b := w.onRack(t, icProduct1, w.rack1), w.onRack(t, icProduct1, w.rack2); a != 4 || b != 6 {
			t.Fatalf("Rack 1 %d, Rack 2 %d — want 4 and 6, corrected", a, b)
		}
	})
}

// 33 · warehouse:owner warehouse:admin (Product 1 1 over · an old lost of 1 Product 1 at Rp 10.000 not found yet · the
// warehouse owes the selling team Rp 10.000 for it) · OpnameSessionFinalize → the surplus claims the old loss, back into
// its batch at its price.
func TestOpnameAcceptance_33_ASurplusClaimsTheOldLoss(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		batch := w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
		w.lose(t, icProduct1, batch, w.rack1, 1)

		s := w.countProduct1(t)
		w.countRow(t, s.GetId(), icProduct1, w.rack1, 5, 0)

		w.finalize(t, role, s.GetId())

		bs := w.batches(t, icProduct1)
		if len(bs) != 1 || bs[0].ID != batch || bs[0].StockCount != 5 || !san_money.Equal(bs[0].PriceUnit, 10_000) {
			t.Fatalf("batches %+v — want the one batch back at 5, at its Rp 10.000, no new batch", bs)
		}

		var loss models.WarehouseStockProblem

		err := w.db.Where("product_id = ? AND problem_type = ?", icProduct1, models.ProblemLost).Take(&loss).Error
		if err != nil || loss.ClaimedStockCount != 1 {
			t.Fatalf("the old loss claimed %d (%v) — want 1", loss.ClaimedStockCount, err)
		}
	})
}

// 35 · warehouse:owner warehouse:admin (Product 1 1 over · no old loss · Product 1's newest batch here at Rp 10.000) ·
// OpnameSessionFinalize → a new batch at Rp 10.000 · ready stock of Product 1 increases by 1 · no debt between the
// warehouse and the selling team changes.
func TestOpnameAcceptance_35_ASurplusWithNoLossIsANewBatch(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 8_000, icPut{w.rack1, 2})
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 3})
		s := w.countProduct1(t)
		w.countRow(t, s.GetId(), icProduct1, w.rack1, 6, 0)

		w.finalize(t, role, s.GetId())

		bs := w.batches(t, icProduct1)
		if len(bs) != 3 || bs[2].StockCount != 1 || !san_money.Equal(bs[2].PriceUnit, 10_000) {
			t.Fatalf("batches %+v — want a new batch of 1 at the newest Rp 10.000", bs)
		}

		if n := w.ready(t, icProduct1); n != 6 {
			t.Fatalf("ready stock %d — want 5 + 1 = 6", n)
		}

		w.noDebtChanges(t, "a surplus with no old loss")
	})
}

// ═════ ## cancel ════════════════════════════════════════════════════════════════════════════════════════════════════

// icCancelled is a count of all racks with Product 1 5 on Rack 1 and Product 2 3 on Rack 2, Product 1's row counted 3
// (lost 2 drafted) — the given's "count active · some rows counted".
func (w *icWorld) icSomeCounted(t *testing.T) *inventoryv1.OpnameSession {
	t.Helper()

	w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
	w.receive(t, icProduct2, 10_000, icPut{w.rack2, 3})
	s := w.plan(t, inventoryv1.OpnamePlan_OPNAME_PLAN_ALL, 0, 0, 0)
	w.countRow(t, s.GetId(), icProduct1, w.rack1, 3, 0)

	return s
}

// 39 · warehouse:owner warehouse:admin (count active · some rows counted) · OpnameSessionCancel → no stock or debt
// changes, the counts dropped.
func TestOpnameAcceptance_39_ACancelChangesNothing(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		s := w.icSomeCounted(t)

		_, err := w.opname().OpnameSessionCancel(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), &inventoryv1.OpnameSessionCancelRequest{
			TeamId: icWarehouse1, SessionId: s.GetId(),
		}))
		icMust(t, role, "OpnameSessionCancel", err)

		if p1, p2 := w.ready(t, icProduct1), w.ready(t, icProduct2); p1 != 5 || p2 != 3 {
			t.Fatalf("ready Product 1 %d, Product 2 %d — want 5 and 3, unchanged", p1, p2)
		}

		if a, b := w.onRack(t, icProduct1, w.rack1), w.onRack(t, icProduct2, w.rack2); a != 5 || b != 3 {
			t.Fatalf("Rack 1 %d, Rack 2 %d — want 5 and 3: the count of 3 dropped, never posted", a, b)
		}

		if n := len(w.problems(t, icProduct1)); n != 0 {
			t.Fatalf("%d problem rows — want none, the counted shortage dropped", n)
		}

		w.noDebtChanges(t, "a cancelled count")
	})
}

// 40 · selling:all (count active · some rows counted · count cancelled · Product 1 5 on Rack 1) · OrderTransactionCreate
// → the counted products can be ordered again.
func TestOpnameAcceptance_40_AfterTheCancelItCanBeOrdered(t *testing.T) {
	icEach(t, icSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		s := w.icSomeCounted(t)

		_, err := w.svc.OpnameSessionCancel(icCtx(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_OWNER), connect.NewRequest(&inventoryv1.OpnameSessionCancelRequest{
			TeamId: icWarehouse1, SessionId: s.GetId(),
		}))
		if err != nil {
			t.Fatalf("cancel the count: %v", err)
		}

		w.icOrdersAgain(t, role, "ic-40")
	})
}

// ═════ ## found ═════════════════════════════════════════════════════════════════════════════════════════════════════

// 42 · warehouse:all (Rack 1 · Product 1 · 2 found · note) · FoundRequestCreate → ready stock of Product 1 unchanged
// until approved.
func TestOpnameAcceptance_42_AFoundReportWaitsWithStockUnchanged(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})

		res, err := w.found().FoundRequestCreate(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), &inventoryv1.FoundRequestCreateRequest{
			TeamId: icWarehouse1, ProductId: icProduct1, RackId: w.rack1, Quantity: 2, Note: "behind the cartons",
		}))
		icMust(t, role, "FoundRequestCreate", err)

		if r := res.Msg.GetFoundRequest(); r.GetStatus() != inventoryv1.FoundRequestStatus_FOUND_REQUEST_STATUS_WAITING || r.GetStockCount() != 2 {
			t.Fatalf("report %+v — want 2 waiting for approval", r)
		}

		if ready, a := w.ready(t, icProduct1), w.onRack(t, icProduct1, w.rack1); ready != 5 || a != 5 {
			t.Fatalf("ready %d, Rack 1 %d — want 5 and 5, unchanged until approved", ready, a)
		}
	})
}

// icApprove is the WHEN of approve found, through the interceptor as the role.
func (w *icWorld) icApprove(t *testing.T, role role_basev1.Role, report uint64) *inventoryv1.FoundRequest {
	t.Helper()

	res, err := w.found().FoundRequestApprove(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), &inventoryv1.FoundRequestApproveRequest{
		TeamId: icWarehouse1, FoundRequestId: report,
	}))
	icMust(t, role, "FoundRequestApprove", err)

	return res.Msg.GetFoundRequest()
}

// 45 · warehouse:owner warehouse:admin (2 of Product 1 found on Rack 1 · an old lost of 2 Product 1 at Rp 10.000 not
// found yet · the warehouse owes the selling team Rp 20.000) · FoundRequestApprove → ready stock of Product 1 on Rack 1
// increases by 2.
func TestOpnameAcceptance_45_AnApprovedFoundIsBackOnTheRack(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		batch := w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
		w.lose(t, icProduct1, batch, w.rack1, 2)
		report := w.staffReport(t, icProduct1, w.rack1, 2)

		before := w.onRack(t, icProduct1, w.rack1)

		w.icApprove(t, role, report.GetId())

		if after := w.onRack(t, icProduct1, w.rack1); after != before+2 {
			t.Fatalf("Rack 1 %d → %d — want up by 2", before, after)
		}
	})
}

// 48 · warehouse:owner warehouse:admin (2 of Product 1 found on Rack 1 · no old loss · Product 1's newest batch here at
// Rp 10.000) · FoundRequestApprove → a new batch at Rp 10.000 · ready stock of Product 1 increases by 2 · no debt
// between the warehouse and the selling team changes.
func TestOpnameAcceptance_48_AnApprovedFoundWithNoLossIsANewBatch(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 8_000, icPut{w.rack1, 2})
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 3})
		report := w.staffReport(t, icProduct1, w.rack1, 2)

		w.icApprove(t, role, report.GetId())

		bs := w.batches(t, icProduct1)
		if len(bs) != 3 || bs[2].StockCount != 2 || !san_money.Equal(bs[2].PriceUnit, 10_000) {
			t.Fatalf("batches %+v — want a new batch of 2 at the newest Rp 10.000", bs)
		}

		if n := w.ready(t, icProduct1); n != 7 {
			t.Fatalf("ready stock %d — want 5 + 2 = 7", n)
		}

		w.noDebtChanges(t, "a found with no old loss")
	})
}

// icNothingChanged: Product 1 still 5 on Rack 1, nothing posted.
func (w *icWorld) icNothingChanged(t *testing.T, then string) {
	t.Helper()

	if ready, a := w.ready(t, icProduct1), w.onRack(t, icProduct1, w.rack1); ready != 5 || a != 5 {
		t.Fatalf("%s: ready %d, Rack 1 %d — want 5 and 5", then, ready, a)
	}

	w.noDebtChanges(t, then)
}

// icReject is the WHEN of reject (or withdraw) found, through the interceptor as the role.
func (w *icWorld) icReject(t *testing.T, role role_basev1.Role, report uint64) *inventoryv1.FoundRequest {
	t.Helper()

	res, err := w.found().FoundRequestReject(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), &inventoryv1.FoundRequestRejectRequest{
		TeamId: icWarehouse1, FoundRequestId: report, Reason: "counted twice",
	}))
	icMust(t, role, "FoundRequestReject", err)

	return res.Msg.GetFoundRequest()
}

// 51 · warehouse:owner warehouse:admin (found report waiting · reason) · FoundRequestReject → no stock or debt changes.
func TestOpnameAcceptance_51_ARejectChangesNothing(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
		report := w.staffReport(t, icProduct1, w.rack1, 2)

		if got := w.icReject(t, role, report.GetId()); got.GetStatus() != inventoryv1.FoundRequestStatus_FOUND_REQUEST_STATUS_REJECTED {
			t.Fatalf("report %+v — want rejected", got)
		}

		w.icNothingChanged(t, "a rejected found")
	})
}

// 54 · warehouse:all (own found report waiting · reason) · FoundRequestReject → no stock or debt changes.
func TestOpnameAcceptance_54_AWithdrawChangesNothing(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
		report := w.report(t, icCtx(icWarehouse1, role), icProduct1, w.rack1, 2)

		if got := w.icReject(t, role, report.GetId()); got.GetStatus() != inventoryv1.FoundRequestStatus_FOUND_REQUEST_STATUS_REJECTED {
			t.Fatalf("report %+v — want withdrawn (rejected by its reporter)", got)
		}

		w.icNothingChanged(t, "a withdrawn found")
	})
}

// 55 · warehouse:staff (own found report waiting · reason · another member's found report waiting) · FoundRequestList →
// only their own found reports listed.
func TestOpnameAcceptance_55_TheStaffListsOnlyTheirOwn(t *testing.T) {
	icEach(t, []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_STAFF}, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5}, icPut{w.rack2, 5})
		own := w.report(t, icCtx(icWarehouse1, role), icProduct1, w.rack1, 2)
		w.report(t, icCtx(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_OWNER), icProduct1, w.rack2, 1)

		res, err := w.found().FoundRequestList(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), &inventoryv1.FoundRequestListRequest{
			TeamId: icWarehouse1, Page: page1(),
		}))
		icMust(t, role, "FoundRequestList", err)

		if ids := res.Msg.GetIds(); len(ids) != 1 || ids[0] != own.GetId() {
			t.Fatalf("listed %v — want only their own report #%d", ids, own.GetId())
		}
	})
}

// 57 · warehouse:owner warehouse:admin (found report of 2 Product 1 on Rack 1 waiting · the count found Product 1 on
// Rack 1 2 over) · OpnameSessionFinalize → ready stock of Product 1 rises by 2 once, through the count, not again
// through the report.
func TestOpnameAcceptance_57_TheCountSettlesTheWaitingFound(t *testing.T) {
	icEach(t, icOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.receive(t, icProduct1, 10_000, icPut{w.rack1, 5})
		report := w.staffReport(t, icProduct1, w.rack1, 2)
		s := w.countProduct1(t)
		w.countRow(t, s.GetId(), icProduct1, w.rack1, 7, 0)

		w.finalize(t, role, s.GetId())

		if n := w.ready(t, icProduct1); n != 7 {
			t.Fatalf("ready stock %d — want 5 + 2 = 7, through the count", n)
		}

		var settled models.FoundRequest

		err := w.db.Take(&settled, report.GetId()).Error
		if err != nil || settled.Status != models.FoundSettled || settled.SettledByCountingSessionID == nil ||
			*settled.SettledByCountingSessionID != s.GetId() {
			t.Fatalf("the report %+v (%v) — want closed, settled by count #%d", settled, err, s.GetId())
		}

		_, err = w.svc.FoundRequestApprove(icCtx(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_OWNER), connect.NewRequest(&inventoryv1.FoundRequestApproveRequest{
			TeamId: icWarehouse1, FoundRequestId: report.GetId(),
		}))
		if err == nil {
			t.Fatalf("the settled report was approved again")
		}

		if n := w.ready(t, icProduct1); n != 7 {
			t.Fatalf("ready stock %d after approving the report again — want 7, not again through the report", n)
		}
	})
}
