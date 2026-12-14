package main

import (
	"context"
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
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1/expensev1connect"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	expense_service "github.com/pdcgo/warehouse_revamp/backend/services/expense_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	inventory_service "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	liability_service "github.com/pdcgo/warehouse_revamp/backend/services/liability_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE INVENTORY COUNTS' `integration` ACCEPTANCE GIVENS — docs/acceptances/inventory/opname.md 31, 34, 46, 47 here and
// adjustment.md 4, 8, 11 in inventory_adjustment_acceptance_test.go (backlog #196). Their thens are another service's:
// what the warehouse owes the selling team is liability_service's ledger, and the warehouse's daily statement reads its
// stock loss from expense_service. Inventory reaches both with no event between them — through the composition root's
// NewLiabilityPoster and NewExpensePoster, inside the call — so they live here, wired as wire_gen.go wires them.
//
// Every WHEN is called as the app serves it: inventory's, liability's and expense's registers behind the validator and
// the REAL access interceptor on one server, each caller's role resolved in their own team, one subtest per role of the
// given, each in its own database. The given's setup (stock received, a count counted, an old loss, a payment) is done
// in-process; the debt is read from the ledger's balances, and the daily statement through ExpenseDaily as the role —
// the call the Daily Statement page makes for its *Stock loss* column.

// THE SEED (## seed): Selling 1 (Product 1), Warehouse 1 (Rack 1). Ids far from every other test's.
const (
	icxSelling1   uint64 = 9_196_431
	icxWarehouse1 uint64 = 9_196_433
)

var icxOwnerAdmin = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN}

func icxPerson(team uint64, role role_basev1.Role) uint64 {
	return team*1000 + uint64(role)
}

// icxCtx is the person's request as the access interceptor leaves it — for the given's in-process setup.
func icxCtx(team uint64, role role_basev1.Role) context.Context {
	ctx := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: icxPerson(team, role)})
	ctx = san_auth.WithScope(ctx, team)

	return san_auth.WithCallerRole(ctx, role)
}

// icxRoles: each person holds their one role in their own team, none elsewhere.
type icxRoles struct{}

func (icxRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	if user/1000 != team {
		return access_interceptors.Access{}, nil
	}

	role := role_basev1.Role(user % 1000)

	kind := []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	if team == icxWarehouse1 {
		kind = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}
	}

	if !slices.Contains(kind, role) {
		return access_interceptors.Access{}, nil
	}

	return access_interceptors.Access{Role: role}, nil
}

func (icxRoles) Invalidate(context.Context, uint64) error { return nil }

type icxWorld struct {
	db        *gorm.DB
	signer    *san_auth.Signer
	inventory *inventory_v1.Service
	liability *liability_v1.Service

	stockC   inventoryv1connect.InventoryServiceClient
	opnameC  inventoryv1connect.OpnameServiceClient
	foundC   inventoryv1connect.FoundRequestServiceClient
	expenseC expensev1connect.ExpenseServiceClient

	product1, rack1 uint64
}

func icxSeed(t *testing.T) *icxWorld {
	t.Helper()

	db := san_testdb.DB(t)

	liability := liability_v1.NewService(db, nil, nil, nil)
	expenses := expense_v1.NewService(db, nil, nil, nil, nil)
	products := product_v1.NewService(db, nil, nil, nil, nil, nil)
	inventory := inventory_v1.NewService(db, NewLiabilityPoster(liability), NewExpensePoster(expenses), nil, nil,
		NewInventoryProductReader(products), nil, nil, nil, nil)

	signer := san_auth.NewSigner("inventory-counts-integration-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, icxRoles{}))

	mux := http.NewServeMux()
	inventory_service.NewRegister(mux, inventory, chain)()
	liability_service.NewRegister(mux, liability, chain)()
	expense_service.NewRegister(mux, expenses, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w := &icxWorld{
		db: db, signer: signer, inventory: inventory, liability: liability,
		stockC:   inventoryv1connect.NewInventoryServiceClient(server.Client(), server.URL),
		opnameC:  inventoryv1connect.NewOpnameServiceClient(server.Client(), server.URL),
		foundC:   inventoryv1connect.NewFoundRequestServiceClient(server.Client(), server.URL),
		expenseC: expensev1connect.NewExpenseServiceClient(server.Client(), server.URL),
	}

	w.product1 = insertCatalogue(t, db, icxSelling1, "ICX-P1", "Product 1", false)
	w.rack1 = rackAt(t, inventory, icxWarehouse1, "icx-rack-1")

	return w
}

// icxAs is a request signed for the person.
func icxAs[T any](t *testing.T, w *icxWorld, person uint64, msg *T) *connect.Request[T] {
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

func icxMust(t *testing.T, role role_basev1.Role, what string, err error) {
	t.Helper()

	if code := connect.CodeOf(err); err != nil && (code == connect.CodePermissionDenied || code == connect.CodeUnauthenticated) {
		t.Fatalf("APP BUG — %s is refused %s, which the given names it for: %v", role, what, err)
	}

	if err != nil {
		t.Fatalf("%s as %s: %v", what, role, err)
	}
}

func icxEach(t *testing.T, run func(t *testing.T, role role_basev1.Role)) {
	t.Helper()

	for _, role := range icxOwnerAdmin {
		t.Run(role.String(), func(t *testing.T) {
			run(t, role)
		})
	}
}

// receive puts n of Product 1 on Rack 1 at `unit` a piece by an accepted restock; it answers the batch.
func (w *icxWorld) receive(t *testing.T, n int64, unit float64) uint64 {
	t.Helper()

	created, err := w.inventory.RestockRequestCreate(icxCtx(icxSelling1, role_basev1.Role_ROLE_SELLING_OWNER), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: icxSelling1, WarehouseId: icxWarehouse1,
		Items: []*inventoryv1.RestockRequestItem{{ProductId: w.product1, ProductCode: "ICX-P1", Name: "Product 1", Count: n, Total: float64(n) * unit}},
	}))
	if err != nil {
		t.Fatalf("restock: %v", err)
	}

	r := created.Msg.GetRequest()

	_, err = w.inventory.RestockRequestAccept(icxCtx(icxWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_ADMIN), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
		TeamId: icxWarehouse1, RequestId: r.GetId(),
		Lines: []*inventoryv1.RestockRequestReceivedLine{{
			ItemId: r.GetItems()[0].GetId(), ReceivedCount: n,
			Placements: []*inventoryv1.RestockPlacement{{PlacementId: w.rack1, Quantity: n}},
		}},
	}))
	if err != nil {
		t.Fatalf("accept: %v", err)
	}

	var batch uint64

	err = w.db.Raw(`SELECT id FROM batches WHERE product_id = ? AND warehouse_id = ? ORDER BY id DESC LIMIT 1`, w.product1, icxWarehouse1).
		Scan(&batch).
		Error
	if err != nil || batch == 0 {
		t.Fatalf("the batch: %d, %v", batch, err)
	}

	return batch
}

// lose is an old loss: Stock Adjust "lost" of n units of the batch on Rack 1, in-process, as the admin.
func (w *icxWorld) lose(t *testing.T, batch uint64, n int64) {
	t.Helper()

	_, err := w.inventory.StockAdjust(icxCtx(icxWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_ADMIN), connect.NewRequest(&inventoryv1.StockAdjustRequest{
		WarehouseId: icxWarehouse1, ProductId: w.product1, Place: &inventoryv1.StockAdjustRequest_RackId{RackId: w.rack1},
		ReasonType: inventoryv1.StockAdjustReason_STOCK_ADJUST_REASON_LOST, BatchId: batch, Quantity: n, Reason: "gone from the shelf",
	}))
	if err != nil {
		t.Fatalf("an old loss of %d: %v", n, err)
	}
}

// owes is what `debtor` owes `creditor` on liability's ledger — the creditor's balance toward the debtor.
func (w *icxWorld) owes(t *testing.T, debtor, creditor uint64) float64 {
	t.Helper()

	var balance float64

	err := w.db.Raw(`SELECT COALESCE(SUM(balance), 0) FROM liability_balances WHERE team_id = ? AND counterparty_id = ?`,
		creditor, debtor).Scan(&balance).Error
	if err != nil {
		t.Fatalf("read the ledger: %v", err)
	}

	return balance
}

// warehouseOwes is what Warehouse 1 owes Selling 1.
func (w *icxWorld) warehouseOwes(t *testing.T) float64 {
	t.Helper()

	return w.owes(t, icxWarehouse1, icxSelling1)
}

// stockLossToday is the Stock loss on Warehouse 1's daily statement for today, read through the interceptor as the
// role — ExpenseDaily, what the Daily Statement page calls.
func (w *icxWorld) stockLossToday(t *testing.T, role role_basev1.Role) float64 {
	t.Helper()

	today := time.Now().In(time.FixedZone("WIB", 7*60*60)).Format("2006-01-02")

	res, err := w.expenseC.ExpenseDaily(context.Background(), icxAs(t, w, icxPerson(icxWarehouse1, role), &expensev1.ExpenseDailyRequest{
		TeamId: icxWarehouse1, Filter: &expensev1.ExpenseDailyFilter{From: today, To: today},
	}))
	icxMust(t, role, "ExpenseDaily (the daily statement)", err)

	return res.Msg.GetTotals().GetByKind()[int32(expensev1.ExpenseKind_EXPENSE_KIND_STOCK_LOSS)]
}

func icxPage() *commonv1.CommonPagination {
	return &commonv1.CommonPagination{Page: 1, Limit: 50}
}

func icxMoney(t *testing.T, then string, got, want float64) {
	t.Helper()

	if !san_money.Equal(got, want) {
		t.Fatalf("%s: Rp %v — want Rp %v", then, got, want)
	}
}

// countRow1 plans a count of Product 1 and counts its Rack 1 row as the staff, marking it with every reason.
func (w *icxWorld) countRow1(t *testing.T, counted, broken int64) uint64 {
	t.Helper()

	owner := icxCtx(icxWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_OWNER)
	staff := icxCtx(icxWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_STAFF)

	s, err := w.inventory.OpnameSessionCreate(owner, connect.NewRequest(&inventoryv1.OpnameSessionCreateRequest{
		TeamId: icxWarehouse1, Plan: inventoryv1.OpnamePlan_OPNAME_PLAN_PRODUCT, FilterProductId: w.product1,
	}))
	if err != nil {
		t.Fatalf("plan the count: %v", err)
	}

	session := s.Msg.GetSession().GetId()

	rows, err := w.inventory.OpnameRowList(owner, connect.NewRequest(&inventoryv1.OpnameRowListRequest{
		TeamId: icxWarehouse1, Filter: &inventoryv1.OpnameRowListFilter{SessionId: session}, Page: icxPage(),
	}))
	if err != nil {
		t.Fatalf("its rows: %v", err)
	}

	var row uint64

	for _, item := range rows.Msg.GetItems() {
		for _, r := range item.GetRow().GetMapData() {
			if r.GetPlacementId() == w.rack1 {
				row = r.GetId()
			}
		}
	}

	_, err = w.inventory.OpnameRowCount(staff, connect.NewRequest(&inventoryv1.OpnameRowCountRequest{TeamId: icxWarehouse1, RowId: row, Count: counted}))
	if err != nil {
		t.Fatalf("count %d: %v", counted, err)
	}

	_, err = w.inventory.OpnameRowMarkCounted(staff, connect.NewRequest(&inventoryv1.OpnameRowMarkCountedRequest{
		TeamId: icxWarehouse1, RowId: row, BrokenCount: broken,
		BrokenNote: "torn at the seam", LostNote: "not found", SurplusNote: "found behind the box",
	}))
	if err != nil {
		t.Fatalf("mark counted: %v", err)
	}

	return session
}

// finalize is the WHEN: OpnameSessionFinalize through the interceptor, as the role.
func (w *icxWorld) finalize(t *testing.T, role role_basev1.Role, session uint64) {
	t.Helper()

	_, err := w.opnameC.OpnameSessionFinalize(context.Background(), icxAs(t, w, icxPerson(icxWarehouse1, role), &inventoryv1.OpnameSessionFinalizeRequest{
		TeamId: icxWarehouse1, SessionId: session,
	}))
	icxMust(t, role, "OpnameSessionFinalize", err)
}

// approveFound is the WHEN of approve found: the staff reported n found on Rack 1; the role approves it.
func (w *icxWorld) approveFound(t *testing.T, role role_basev1.Role, n int64) {
	t.Helper()

	report, err := w.inventory.FoundRequestCreate(icxCtx(icxWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_STAFF), connect.NewRequest(&inventoryv1.FoundRequestCreateRequest{
		TeamId: icxWarehouse1, ProductId: w.product1, RackId: w.rack1, Quantity: n, Note: "behind the cartons",
	}))
	if err != nil {
		t.Fatalf("report found: %v", err)
	}

	_, err = w.foundC.FoundRequestApprove(context.Background(), icxAs(t, w, icxPerson(icxWarehouse1, role), &inventoryv1.FoundRequestApproveRequest{
		TeamId: icxWarehouse1, FoundRequestId: report.Msg.GetFoundRequest().GetId(),
	}))
	icxMust(t, role, "FoundRequestApprove", err)
}

// 31 · warehouse:owner warehouse:admin (Product 1 5 in system, its batch at Rp 10.000 · counted 3 · 1 broken · 1 lost ·
// reasons written) · OpnameSessionFinalize → the warehouse owes the selling team for broken and lost · stock loss on
// the warehouse's daily statement.
func TestOpnameAcceptance_31_TheWarehouseOwesForBrokenAndLost(t *testing.T) {
	icxEach(t, func(t *testing.T, role role_basev1.Role) {
		w := icxSeed(t)
		w.receive(t, 5, 10_000)
		session := w.countRow1(t, 3, 1)

		w.finalize(t, role, session)

		icxMoney(t, "the warehouse owes the selling team for broken 1 and lost 1", w.warehouseOwes(t), 20_000)
		icxMoney(t, "stock loss on the warehouse's daily statement", w.stockLossToday(t, role), 20_000)
	})
}

// 34 · warehouse:owner warehouse:admin (Product 1 1 over · an old lost of 1 Product 1 at Rp 10.000 not found yet · the
// warehouse owes the selling team Rp 10.000 for it) · OpnameSessionFinalize → the warehouse's debt to the selling team
// decreases.
func TestOpnameAcceptance_34_ASurplusClaimingTheLossLowersTheDebt(t *testing.T) {
	icxEach(t, func(t *testing.T, role role_basev1.Role) {
		w := icxSeed(t)
		batch := w.receive(t, 5, 10_000)
		w.lose(t, batch, 1)
		icxMoney(t, "setup: the warehouse owes for the old loss", w.warehouseOwes(t), 10_000)

		session := w.countRow1(t, 5, 0)

		w.finalize(t, role, session)

		icxMoney(t, "the warehouse's debt after the surplus claims the loss", w.warehouseOwes(t), 0)
	})
}

// 46 · warehouse:owner warehouse:admin (2 of Product 1 found on Rack 1 · an old lost of 2 Product 1 at Rp 10.000 not
// found yet · the warehouse owes the selling team Rp 20.000) · FoundRequestApprove → the warehouse's debt to the selling
// team decreases.
func TestOpnameAcceptance_46_AnApprovedFoundLowersTheDebt(t *testing.T) {
	icxEach(t, func(t *testing.T, role role_basev1.Role) {
		w := icxSeed(t)
		batch := w.receive(t, 5, 10_000)
		w.lose(t, batch, 2)
		icxMoney(t, "setup: the warehouse owes for the old loss", w.warehouseOwes(t), 20_000)

		w.approveFound(t, role, 2)

		icxMoney(t, "the warehouse's debt after the found claims the loss", w.warehouseOwes(t), 0)
	})
}

// 47 · warehouse:owner warehouse:admin (2 of Product 1 found on Rack 1 · an old lost of 2 Product 1 at Rp 10.000 not
// found yet · the warehouse's debt of Rp 20.000 for the 2 lost Product 1 already paid) · FoundRequestApprove → the
// selling team owes the warehouse the value of the 2 units.
func TestOpnameAcceptance_47_APaidLossFoundAgainIsOwedBack(t *testing.T) {
	icxEach(t, func(t *testing.T, role role_basev1.Role) {
		w := icxSeed(t)
		batch := w.receive(t, 5, 10_000)
		w.lose(t, batch, 2)

		paid, err := w.liability.LiabilityPaymentRecord(icxCtx(icxWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_OWNER), connect.NewRequest(&liabilityv1.LiabilityPaymentRecordRequest{
			TeamId: icxWarehouse1, CreditorTeamId: icxSelling1, Amount: 20_000, Note: "the 2 lost",
		}))
		if err != nil {
			t.Fatalf("the warehouse pays: %v", err)
		}

		_, err = w.liability.LiabilityPaymentConfirm(icxCtx(icxSelling1, role_basev1.Role_ROLE_SELLING_OWNER), connect.NewRequest(&liabilityv1.LiabilityPaymentConfirmRequest{
			TeamId: icxSelling1, PaymentId: paid.Msg.GetPayment().GetId(),
		}))
		if err != nil {
			t.Fatalf("the selling team confirms the payment: %v", err)
		}

		icxMoney(t, "setup: the debt is paid", w.warehouseOwes(t), 0)

		w.approveFound(t, role, 2)

		icxMoney(t, "the selling team owes the warehouse the 2 units' value", w.owes(t, icxSelling1, icxWarehouse1), 20_000)
	})
}
