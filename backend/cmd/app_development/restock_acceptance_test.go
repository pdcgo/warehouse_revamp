package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"google.golang.org/protobuf/encoding/protojson"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1connect"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service"
	fam "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	inventory_service "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	liability_service "github.com/pdcgo/warehouse_revamp/backend/services/liability_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE RESTOCK'S `integration` ACCEPTANCE GIVENS — docs/acceptances/inventory/restock.md (backlog #196): the thens that
// need another service's event — the paying account's balance, its history and the finance metric
// (financial_account's restock listener on RestockCreated / RestockUpdated / RestockCancelled / RestockRefunded), a
// supplier's figures (supplier's fold on RestockAccepted and RestockReceivedCountCorrected) and the COD's debt
// (liability's listener on RestockAccepted). Their `unittest` givens are inventory's own:
// backend/services/inventory_service/inventory_v1/restock_acceptance_test.go. warehouse_transfer_acceptance_test.go
// beside this file runs the transfer's on the same world.
//
// One test per id (TestRestockAcceptance_<id>_…), one subtest per role the given names, each from a fresh seed in a
// database of its own. inventory, financial_account, liability and supplier sit on ONE server behind the validator and
// the REAL access interceptor (inventory wired with the composition root's paying-accounts seam); the WHEN is called as
// the role's person; every event inventory publishes is POSTed as a Pub/Sub push to the subscriptions that consume it, on
// the same mux, through their real routes. The given's earlier acts (the restock raised, signed for, counted) are done
// in-process as Selling 1's / Warehouse 1's owner, their events delivered too.
//
// THE SEED (## seed): Selling 1, Warehouse 1 (Rack 1), Warehouse 2 (Rack 3); Product 1 and Product 2 at Rp 10.000 a
// unit; Supplier 1 and Supplier 2; Account 1, Account 2 and Account 3, operational — opening at Rp 0 (a seed account
// opens at Rp 0) unless the given names a balance.

const (
	raiSelling1   uint64 = 9_196_981
	raiWarehouse1 uint64 = 9_196_982
	raiWarehouse2 uint64 = 9_196_983
	raiProduct1   uint64 = 9_196_984
	raiProduct2   uint64 = 9_196_985
	raiSupplier1  uint64 = 9_196_986
	raiSupplier2  uint64 = 9_196_987
)

var (
	raiSellingAll   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	raiWarehouseAll = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}
	raiTeamOffset   = map[uint64]uint64{raiSelling1: 919_698_100, raiWarehouse1: 919_698_200, raiWarehouse2: 919_698_300}
)

// raiPerson is the seed person holding `role` in `team`.
func raiPerson(team uint64, role role_basev1.Role) uint64 {
	return raiTeamOffset[team] + uint64(role)
}

// raiRoles is the access interceptor's role lookup: a selling role in Selling 1, a warehouse role in Warehouse 1 or 2,
// and none anywhere else.
type raiRoles struct{}

func (raiRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	offset, ok := raiTeamOffset[team]
	if !ok || user <= offset || user-offset > 100 {
		return access_interceptors.Access{}, nil
	}

	role := role_basev1.Role(user - offset)

	isSelling := role == role_basev1.Role_ROLE_SELLING_OWNER || role == role_basev1.Role_ROLE_SELLING_ADMIN || role == role_basev1.Role_ROLE_SELLING_CS
	if (team == raiSelling1) != isSelling {
		return access_interceptors.Access{}, nil
	}

	return access_interceptors.Access{Role: role}, nil
}

func (raiRoles) Invalidate(context.Context, uint64) error { return nil }

// raiSuppliers is supplier_service as inventory asks it: Supplier 1 and Supplier 2 are live; no store is named.
type raiSuppliers struct{}

func (raiSuppliers) SupplierIsLive(_ context.Context, _, supplierID uint64) (bool, error) {
	return supplierID == raiSupplier1 || supplierID == raiSupplier2, nil
}

func (raiSuppliers) Stores(context.Context, uint64, []uint64) (map[uint64]inventory_v1.SupplierStore, error) {
	return map[uint64]inventory_v1.SupplierStore{}, nil
}

// raiWorld is one role's run.
type raiWorld struct {
	db        *gorm.DB
	signer    *san_auth.Signer
	inventory *inventory_v1.Service
	accounts  *financial_account_v1.Service

	restockC  inventoryv1connect.RestockRequestServiceClient
	transferC inventoryv1connect.WarehouseTransferServiceClient
	metricC   financial_accountv1connect.FinancialAccountAnalyticServiceClient

	// The app's mux, and every event inventory published, oldest first; deliver() pushes the new ones.
	mux       *http.ServeMux
	events    []*eventsv1.Event
	delivered int

	role         role_basev1.Role
	person       uint64
	rack1, rack3 uint64
	account      map[string]uint64
}

// raiSeed builds the seed for `role` in `team`, Account 1–3 opening at `openings` (Rp 0 when absent).
func raiSeed(t *testing.T, team uint64, role role_basev1.Role, openings map[string]float64) *raiWorld {
	t.Helper()

	w := &raiWorld{db: san_testdb.DB(t), role: role, person: raiPerson(team, role), account: map[string]uint64{}}

	send := func(_ context.Context, _ *role_basev1.Identity, event *eventsv1.Event) error {
		w.events = append(w.events, event)

		return nil
	}

	w.accounts = financial_account_v1.NewService(w.db, nil, nil, nil)
	w.inventory = inventory_v1.NewService(w.db, nil, nil, raiSuppliers{}, send, nil, nil, NewRestockPayingAccounts(w.accounts), nil, nil)

	w.signer = san_auth.NewSigner("restock-acceptance-integration-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(w.signer, raiRoles{}))

	w.mux = http.NewServeMux()
	inventory_service.NewRegister(w.mux, w.inventory, chain)()
	financial_account_service.NewRegister(w.mux, w.accounts, chain)()
	liability_service.NewRegister(w.mux, liability_v1.NewService(w.db, nil, nil, nil), chain)()
	supplier_service.NewRegister(w.mux, supplier_v1.NewService(w.db, nil, nil, nil, nil, nil), chain)()

	server := httptest.NewServer(w.mux)
	t.Cleanup(server.Close)

	w.restockC = inventoryv1connect.NewRestockRequestServiceClient(server.Client(), server.URL)
	w.transferC = inventoryv1connect.NewWarehouseTransferServiceClient(server.Client(), server.URL)
	w.metricC = financial_accountv1connect.NewFinancialAccountAnalyticServiceClient(server.Client(), server.URL)

	for _, row := range []team_service_models.Team{
		{ID: raiSelling1, Type: "selling", Name: "Selling 1", TeamCode: "RAIS1"},
		{ID: raiWarehouse1, Type: "warehouse", Name: "Warehouse 1", TeamCode: "RAIW1"},
		{ID: raiWarehouse2, Type: "warehouse", Name: "Warehouse 2", TeamCode: "RAIW2"},
	} {
		err := w.db.Create(&row).Error
		if err != nil {
			t.Fatalf("seed %s: %v", row.Name, err)
		}
	}

	w.rack1 = rackAt(t, w.inventory, raiWarehouse1, "RAI-R1")
	w.rack3 = rackAt(t, w.inventory, raiWarehouse2, "RAI-R3")

	owner := raiOwnerCtx(raiSelling1)

	for _, name := range []string{"Account 1", "Account 2", "Account 3"} {
		created, err := w.accounts.FinancialAccountCreate(owner, connect.NewRequest(&financial_accountv1.FinancialAccountCreateRequest{
			TeamId:         raiSelling1,
			Type:           financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_CASH,
			Provider:       financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_CASH,
			Name:           name,
			OpeningBalance: openings[name],
			OpeningOn:      time.Now().In(xaWIB).AddDate(0, 0, -10).Format("2006-01-02"),
		}))
		if err != nil {
			t.Fatalf("seed %s: %v", name, err)
		}

		id := created.Msg.GetAccount().GetId()

		_, err = w.accounts.FinancialAccountOperationalSet(owner, connect.NewRequest(&financial_accountv1.FinancialAccountOperationalSetRequest{
			TeamId: raiSelling1, AccountId: id, Operational: true,
		}))
		if err != nil {
			t.Fatalf("mark %s operational: %v", name, err)
		}

		w.account[name] = id
	}

	return w
}

// raiEach runs a given once per role, each from a fresh seed.
func raiEach(t *testing.T, team uint64, roles []role_basev1.Role, openings map[string]float64, run func(t *testing.T, w *raiWorld)) {
	t.Helper()

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			run(t, raiSeed(t, team, role, openings))
		})
	}
}

// raiOwnerCtx is the in-process context of `team`'s owner — the given's earlier acts.
func raiOwnerCtx(team uint64) context.Context {
	role := role_basev1.Role_ROLE_SELLING_OWNER
	if team != raiSelling1 {
		role = role_basev1.Role_ROLE_WAREHOUSE_OWNER
	}

	ctx := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: raiPerson(team, role)})

	return san_auth.WithCallerRole(ctx, role)
}

// raiAs is a request carrying `person`'s bearer.
func raiAs[T any](t *testing.T, w *raiWorld, person uint64, msg *T) *connect.Request[T] {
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

func raiOK(t *testing.T, w *raiWorld, what string, err error) {
	t.Helper()

	if err != nil {
		t.Fatalf("%s's %s: %v", w.role, what, err)
	}
}

// raiSubscriptions is who consumes an event inventory publishes — the subscriptions wire_gen.go feeds it to.
func raiSubscriptions(event *eventsv1.Event) []string {
	switch event.GetMessage().(type) {
	case *eventsv1.Event_RestockCreated:
		return []string{financial_account_service.RestockCreatedSubscription}
	case *eventsv1.Event_RestockUpdated:
		return []string{financial_account_service.RestockUpdatedSubscription}
	case *eventsv1.Event_RestockCancelled:
		return []string{financial_account_service.RestockCancelledSubscription}
	case *eventsv1.Event_RestockRefunded:
		return []string{financial_account_service.RestockRefundedSubscription}
	case *eventsv1.Event_RestockAccepted:
		return []string{liability_service.RestockAcceptedSubscription, supplier_service.FoldSubscription}
	case *eventsv1.Event_RestockReceivedCountCorrected:
		return []string{supplier_service.CountCorrectedSubscription}
	case *eventsv1.Event_WarehouseTransferCreated:
		return []string{financial_account_service.WarehouseTransferCreatedSubscription}
	case *eventsv1.Event_WarehouseTransferUpdated:
		return []string{financial_account_service.WarehouseTransferUpdatedSubscription}
	case *eventsv1.Event_WarehouseTransferCancelled:
		return []string{financial_account_service.WarehouseTransferCancelledSubscription}
	case *eventsv1.Event_WarehouseTransferAccepted:
		return []string{liability_service.WarehouseTransferAcceptedSubscription}
	}

	return nil
}

// deliver pushes every event published since the last delivery to the subscriptions that consume it, through the app's
// own push routes, as the broker does — and requires each an ACK.
func (w *raiWorld) deliver(t *testing.T) {
	t.Helper()

	for _, event := range w.events[w.delivered:] {
		if event.GetAggregateId() == "" {
			event.AggregateId = event.GetEventId()
		}

		data, err := protojson.Marshal(event)
		if err != nil {
			t.Fatalf("marshal %s: %v", event.GetEventId(), err)
		}

		for _, sub := range raiSubscriptions(event) {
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

// ── the thens' reads ──────────────────────────────────────────────────────────────────────────────────────────────

// balance is an account's balance.
func (w *raiWorld) balance(t *testing.T, name string) float64 {
	t.Helper()

	var row fam.FinancialAccount

	err := w.db.
		Where("id = ?", w.account[name]).
		Take(&row).
		Error
	if err != nil {
		t.Fatalf("read %s: %v", name, err)
	}

	return row.Balance
}

// history is an account's rows of one change type, oldest first.
func (w *raiWorld) history(t *testing.T, name, changeType string) []fam.FinancialAccountLog {
	t.Helper()

	var rows []fam.FinancialAccountLog

	err := w.db.
		Where("account_id = ? AND change_type = ?", w.account[name], changeType).
		Order("id").
		Find(&rows).
		Error
	if err != nil {
		t.Fatalf("read %s's history: %v", name, err)
	}

	return rows
}

// raiLast is the newest history row, or a zero row.
func raiLast(rows []fam.FinancialAccountLog) fam.FinancialAccountLog {
	if len(rows) == 0 {
		return fam.FinancialAccountLog{}
	}

	return rows[len(rows)-1]
}

// metric is an account's row of Analytic's Account changes over today, as Selling 1's owner reads it
// (FinancialAccountAnalyticService/MetricData, grouped by account).
func (w *raiWorld) metric(t *testing.T, name string) *financial_accountv1.AccountChangeMetric {
	t.Helper()

	id := w.account[name]
	today := time.Now().In(xaWIB).Format("2006-01-02")

	res, err := w.metricC.MetricData(context.Background(), raiAs(t, w, raiPerson(raiSelling1, role_basev1.Role_ROLE_SELLING_OWNER), &financial_accountv1.MetricDataRequest{
		TeamId:  raiSelling1,
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT,
		Keys:    &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: []uint64{id}}}},
		Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
			DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: today, DateMax: today},
		}}},
		MetricIds: []string{"metrics/financial_accounts"},
	}))
	if err != nil {
		t.Fatalf("read %s's account changes: %v", name, err)
	}

	return res.Msg.GetMetricDatas()[0].GetChangesById().GetItems()[id]
}

// supplierFigures is a supplier's restock figures for Selling 1 at Warehouse 1 — good units and short units.
func (w *raiWorld) supplierFigures(t *testing.T, supplier uint64) (accepted, missing int64) {
	t.Helper()

	row := struct {
		Accepted int64
		Missing  int64
	}{}

	err := w.db.Raw(`SELECT COALESCE(SUM(restock_count), 0) AS accepted, COALESCE(SUM(shipping_lost_count), 0) AS missing
		FROM supplier_product_daily_reports WHERE supplier_id = ? AND team_id = ? AND warehouse_id = ?`,
		supplier, raiSelling1, raiWarehouse1).Scan(&row).Error
	if err != nil {
		t.Fatalf("read supplier %d's figures: %v", supplier, err)
	}

	return row.Accepted, row.Missing
}

// owes is what `debtor` owes `creditor` on Team Balance.
func (w *raiWorld) owes(t *testing.T, debtor, creditor uint64) float64 {
	t.Helper()

	var balance float64

	err := w.db.Raw(`SELECT COALESCE(SUM(balance), 0) FROM liability_balances WHERE team_id = ? AND counterparty_id = ?`,
		creditor, debtor).Scan(&balance).Error
	if err != nil {
		t.Fatalf("read Team Balance: %v", err)
	}

	return balance
}

func raiWant(t *testing.T, then string, got, want any) {
	t.Helper()

	if raiText(got) != raiText(want) {
		t.Errorf("%s: got %v, want %v", then, got, want)
	}
}

// raiText prints a figure the same whether it is a float or an int (1e+06 and 1000000 are one amount).
func raiText(v any) string {
	if f, ok := v.(float64); ok {
		return strconv.FormatFloat(f, 'f', -1, 64)
	}

	return fmt.Sprint(v)
}

// ── the given's setup ─────────────────────────────────────────────────────────────────────────────────────────────

// raiLine is one restock line: `count` units of `product` at Rp 10.000 each from `supplier`.
type raiLine struct {
	product  uint64
	count    int64
	supplier uint64
}

func raiItems(lines []raiLine) []*inventoryv1.RestockRequestItem {
	items := make([]*inventoryv1.RestockRequestItem, 0, len(lines))
	for _, l := range lines {
		items = append(items, &inventoryv1.RestockRequestItem{
			ProductId: l.product, ProductCode: fmt.Sprintf("RAI-%d", l.product), Name: fmt.Sprintf("Product %d", l.product),
			Count: l.count, Total: float64(l.count) * 10_000, SupplierId: l.supplier,
		})
	}

	return items
}

// raiCreateReq is Selling 1's restock into Warehouse 1, paid from Account 1.
func (w *raiWorld) raiCreateReq(shipping float64, lines ...raiLine) *inventoryv1.RestockRequestCreateRequest {
	return &inventoryv1.RestockRequestCreateRequest{
		TeamId: raiSelling1, WarehouseId: raiWarehouse1, FinanceAccountId: w.account["Account 1"], ShipmentCost: shipping,
		Items: raiItems(lines),
	}
}

// raised is the given's restock, raised by Selling 1's owner, its payment delivered.
func (w *raiWorld) raised(t *testing.T, shipping float64, lines ...raiLine) *inventoryv1.RestockRequest {
	t.Helper()

	res, err := w.inventory.RestockRequestCreate(raiOwnerCtx(raiSelling1), connect.NewRequest(w.raiCreateReq(shipping, lines...)))
	if err != nil {
		t.Fatalf("raise the restock: %v", err)
	}

	w.deliver(t)

	return res.Msg.GetRequest()
}

// arrived is Warehouse 1 signing for the box.
func (w *raiWorld) arrived(t *testing.T, id uint64) {
	t.Helper()

	_, err := w.inventory.RestockRequestArrive(raiOwnerCtx(raiWarehouse1), connect.NewRequest(&inventoryv1.RestockRequestArriveRequest{
		TeamId: raiWarehouse1, RequestId: id,
	}))
	if err != nil {
		t.Fatalf("sign for restock %d: %v", id, err)
	}

	w.deliver(t)
}

// counted is one line of the count at the door: `received` in the box, all good, on Rack 1.
func (w *raiWorld) counted(item *inventoryv1.RestockRequestItem, received int64) *inventoryv1.RestockRequestReceivedLine {
	line := &inventoryv1.RestockRequestReceivedLine{ItemId: item.GetId(), ReceivedCount: received}
	if received > 0 {
		line.Placements = []*inventoryv1.RestockPlacement{spot(w.rack1, received)}
	}

	return line
}

// acceptReq is Warehouse 1's count of every line of `r`, `received` of each (−1: all), the COD noted.
func (w *raiWorld) acceptReq(r *inventoryv1.RestockRequest, received int64, cod float64) *inventoryv1.RestockRequestAcceptRequest {
	req := &inventoryv1.RestockRequestAcceptRequest{TeamId: raiWarehouse1, RequestId: r.GetId()}
	if cod > 0 {
		req.WarehouseAdditionalCost, req.WarehouseAdditionalCostNote = cod, "ongkir cod"
	}

	for _, item := range r.GetItems() {
		n := received
		if n < 0 {
			n = item.GetCount()
		}

		req.Lines = append(req.Lines, w.counted(item, n))
	}

	return req
}

// edit is the role's RestockRequestUpdate of `r`, its fields kept unless `change` sets them, delivered.
func (w *raiWorld) edit(t *testing.T, r *inventoryv1.RestockRequest, change func(req *inventoryv1.RestockRequestUpdateRequest)) {
	t.Helper()

	req := &inventoryv1.RestockRequestUpdateRequest{
		TeamId: raiSelling1, RequestId: r.GetId(), WarehouseId: r.GetWarehouseId(), FinanceAccountId: r.GetFinanceAccountId(),
		ShipmentCost: r.GetShipmentCost(), Items: r.GetItems(),
	}
	change(req)

	_, err := w.restockC.RestockRequestUpdate(context.Background(), raiAs(t, w, w.person, req))
	raiOK(t, w, "RestockRequestUpdate", err)

	w.deliver(t)
}

// ═════ create — 3, 5, 7 ══════════════════════════════════════════════════════════════════════════════════════════

// raiCreated is the shared then of 3, 5 and 7: the role raises the restock from Account 1 (Rp 0); Account 1 decreases by
// `want` and one `restock` row naming the restock is in its history.
func raiCreated(t *testing.T, shipping float64, want float64, lines ...raiLine) {
	t.Helper()

	raiEach(t, raiSelling1, raiSellingAll, nil, func(t *testing.T, w *raiWorld) {
		res, err := w.restockC.RestockRequestCreate(context.Background(), raiAs(t, w, w.person, w.raiCreateReq(shipping, lines...)))
		raiOK(t, w, "RestockRequestCreate", err)

		w.deliver(t)

		raiWant(t, "operational account balance decreases", w.balance(t, "Account 1"), -want)

		rows := w.history(t, "Account 1", fam.ChangeRestock)
		if len(rows) != 1 || rows[0].Change != -want || !strings.Contains(rows[0].Description, fmt.Sprintf("Restock #%d", res.Msg.GetRequest().GetId())) {
			t.Errorf("Account 1's history %+v — want one restock row of −%v naming the restock", rows, want)
		}
	})
}

// 3 — selling:all restock Product 1 10 pcs Rp 100.000 into Warehouse 1 from Account 1, no shipping cost, call
// RestockRequestCreate → operational account balance decreases by product total · recorded in operational account history.
func TestRestockAcceptance_3_OneProductPaidFromTheAccount(t *testing.T) {
	raiCreated(t, 0, 100_000, raiLine{raiProduct1, 10, raiSupplier1})
}

// 5 — Product 1 and Product 2 10 pcs Rp 100.000 each → balance decreases by the product total (Rp 200.000) · history.
func TestRestockAcceptance_5_TwoProductsPaidFromTheAccount(t *testing.T) {
	raiCreated(t, 0, 200_000, raiLine{raiProduct1, 10, raiSupplier1}, raiLine{raiProduct2, 10, raiSupplier1})
}

// 7 — Product 1 10 pcs Rp 100.000 with shipping cost Rp 15.000 → balance decreases by product total + shipping cost
// (Rp 115.000) · history.
func TestRestockAcceptance_7_ProductAndShippingPaidFromTheAccount(t *testing.T) {
	raiCreated(t, 15_000, 115_000, raiLine{raiProduct1, 10, raiSupplier1})
}

// ═════ edit — 10, 12, 14, 18, 21, 25, 27 ═════════════════════════════════════════════════════════════════════════

// raiEdited is the shared then of an edit of an ongoing (or arrived) restock of Product 1 10 pcs Rp 100.000 with
// shipping `shipping` from Account 1: Account 1 ends at −`total` · its newest restock row is the edit's difference
// (`diff`, signed as the account moves) · today's restock column on Account 1 is −`total` (the create and the edit).
func raiEdited(t *testing.T, arrived bool, shipping float64, lines []raiLine, change func(r *inventoryv1.RestockRequest, req *inventoryv1.RestockRequestUpdateRequest), diff, total float64) {
	t.Helper()

	raiEach(t, raiSelling1, raiSellingAll, nil, func(t *testing.T, w *raiWorld) {
		r := w.raised(t, shipping, lines...)
		if arrived {
			w.arrived(t, r.GetId())
		}

		w.edit(t, r, func(req *inventoryv1.RestockRequestUpdateRequest) { change(r, req) })

		raiWant(t, "paying account balance adjusted", w.balance(t, "Account 1"), -total)

		rows := w.history(t, "Account 1", fam.ChangeRestock)
		last := raiLast(rows)
		if len(rows) != 2 || last.Change != diff || !strings.Contains(last.Description, fmt.Sprintf("Restock #%d edited", r.GetId())) {
			t.Errorf("Account 1's history %+v — want the edit's row of %v naming the restock after the create's", rows, diff)
		}

		raiWant(t, "edit recorded in finance analytic metric (today's restock on Account 1)", w.metric(t, "Account 1").GetRestock(), -total)
	})
}

// raiAddProduct2 adds Product 2 5 pcs Rp 50.000.
func raiAddProduct2(r *inventoryv1.RestockRequest, req *inventoryv1.RestockRequestUpdateRequest) {
	req.Items = append(append([]*inventoryv1.RestockRequestItem{}, r.GetItems()...), raiItems([]raiLine{{raiProduct2, 5, raiSupplier1}})...)
}

// raiChangeProduct1 changes Product 1 to 12 pcs Rp 120.000, with a note.
func raiChangeProduct1(r *inventoryv1.RestockRequest, req *inventoryv1.RestockRequestUpdateRequest) {
	req.Items = raiItems([]raiLine{{raiProduct1, 12, raiSupplier1}})
	req.Items[0].Id = r.GetItems()[0].GetId()
	req.Items[0].Note = "supplier added 2"
}

// 10 — selling:all, status ongoing, Product 1 10 pcs Rp 100.000, add Product 2 5 pcs Rp 50.000, call
// RestockRequestUpdate → paying account balance adjusted (decrease) · edit recorded in account history · edit recorded in
// finance analytic metric.
func TestRestockAcceptance_10_AddAProductMovesThePayment(t *testing.T) {
	raiEdited(t, false, 0, []raiLine{{raiProduct1, 10, raiSupplier1}}, raiAddProduct2, -50_000, 150_000)
}

// 12 — status ongoing, change Product 1 to 12 pcs Rp 120.000 with a note → balance adjusted (decrease) · history · metric.
func TestRestockAcceptance_12_ChangeAProductMovesThePayment(t *testing.T) {
	raiEdited(t, false, 0, []raiLine{{raiProduct1, 10, raiSupplier1}}, raiChangeProduct1, -20_000, 120_000)
}

// 14 — status ongoing, Product 1 10 pcs Rp 100.000 and Product 2 4 pcs Rp 40.000, remove Product 2 → balance adjusted
// (increase) · history · metric.
func TestRestockAcceptance_14_RemoveAProductGivesThePaymentBack(t *testing.T) {
	raiEdited(t, false, 0, []raiLine{{raiProduct1, 10, raiSupplier1}, {raiProduct2, 4, raiSupplier1}},
		func(r *inventoryv1.RestockRequest, req *inventoryv1.RestockRequestUpdateRequest) {
			req.Items = r.GetItems()[:1]
		}, 40_000, 100_000)
}

// 21 — status ongoing, change shipping cost Rp 10.000 → Rp 25.000 → paying account balance follows difference · history ·
// metric.
func TestRestockAcceptance_21_TheShippingCostMovesThePayment(t *testing.T) {
	raiEdited(t, false, 10_000, []raiLine{{raiProduct1, 10, raiSupplier1}},
		func(_ *inventoryv1.RestockRequest, req *inventoryv1.RestockRequestUpdateRequest) {
			req.ShipmentCost = 25_000
		}, -15_000, 125_000)
}

// 25 — status arrived, add Product 2 5 pcs Rp 50.000 → balance adjusted (decrease) · history · metric.
func TestRestockAcceptance_25_AddAProductWhileArrivedMovesThePayment(t *testing.T) {
	raiEdited(t, true, 0, []raiLine{{raiProduct1, 10, raiSupplier1}}, raiAddProduct2, -50_000, 150_000)
}

// 27 — status arrived, change Product 1 to 12 pcs Rp 120.000 with a note → balance adjusted · history · metric.
func TestRestockAcceptance_27_ChangeAProductWhileArrivedMovesThePayment(t *testing.T) {
	raiEdited(t, true, 0, []raiLine{{raiProduct1, 10, raiSupplier1}}, raiChangeProduct1, -20_000, 120_000)
}

// 18 — selling:all, status ongoing, Product 1 10 pcs Rp 100.000, change account Account 1 → Account 2 (both
// operational), call RestockRequestUpdate → old account balance back up · new account balance decreases · move recorded
// in old account history · move recorded in new account history · move recorded in finance analytic metric.
func TestRestockAcceptance_18_ChangeTheAccountMovesThePayment(t *testing.T) {
	raiEach(t, raiSelling1, raiSellingAll, nil, func(t *testing.T, w *raiWorld) {
		r := w.raised(t, 0, raiLine{raiProduct1, 10, raiSupplier1})
		raiWant(t, "Account 1 after the create", w.balance(t, "Account 1"), -100_000)

		w.edit(t, r, func(req *inventoryv1.RestockRequestUpdateRequest) { req.FinanceAccountId = w.account["Account 2"] })

		raiWant(t, "old account balance back up", w.balance(t, "Account 1"), 0)
		raiWant(t, "new account balance decreases", w.balance(t, "Account 2"), -100_000)

		old := raiLast(w.history(t, "Account 1", fam.ChangeRestock))
		if old.Change != 100_000 || !strings.Contains(old.Description, "moved to another account") {
			t.Errorf("Account 1's newest row %+v — want +100000, the move", old)
		}

		moved := w.history(t, "Account 2", fam.ChangeRestock)
		if len(moved) != 1 || moved[0].Change != -100_000 || !strings.Contains(moved[0].Description, "moved from another account") {
			t.Errorf("Account 2's history %+v — want one row of −100000, the move", moved)
		}

		raiWant(t, "move recorded in finance analytic metric (Account 1 today: −100.000 + 100.000)", w.metric(t, "Account 1").GetRestock(), 0)
		raiWant(t, "move recorded in finance analytic metric (Account 2 today)", w.metric(t, "Account 2").GetRestock(), -100_000)
	})
}

// ═════ receive — 44, 46, 53, 54, 57, 59 ══════════════════════════════════════════════════════════════════════════

// raiAcceptedAs is the role's RestockRequestAccept, delivered.
func (w *raiWorld) raiAcceptedAs(t *testing.T, req *inventoryv1.RestockRequestAcceptRequest) {
	t.Helper()

	_, err := w.restockC.RestockRequestAccept(context.Background(), raiAs(t, w, w.person, req))
	raiOK(t, w, "RestockRequestAccept", err)

	w.deliver(t)
}

// raiRecordedAtSupplier is 44 / 46: warehouse:all accept a restock of new Product 1 10 pcs from Supplier 1, all received,
// no COD → recorded at 1 supplier (Supplier 1's figures: 10 good units; Supplier 2's none).
func raiRecordedAtSupplier(t *testing.T, arrived bool) {
	t.Helper()

	raiEach(t, raiWarehouse1, raiWarehouseAll, nil, func(t *testing.T, w *raiWorld) {
		r := w.raised(t, 0, raiLine{raiProduct1, 10, raiSupplier1})
		if arrived {
			w.arrived(t, r.GetId())
		}

		w.raiAcceptedAs(t, w.acceptReq(r, -1, 0))

		accepted, missing := w.supplierFigures(t, raiSupplier1)
		raiWant(t, "recorded at Supplier 1 (good, short)", fmt.Sprint(accepted, missing), "10 0")

		other, _ := w.supplierFigures(t, raiSupplier2)
		raiWant(t, "nothing recorded at Supplier 2", other, 0)
	})
}

// 44 — warehouse:all, status arrived, all received, new product Product 1, no COD, Supplier 1, call
// RestockRequestAccept → recorded at 1 supplier.
func TestRestockAcceptance_44_AnArrivedAcceptIsRecordedAtTheSupplier(t *testing.T) {
	raiRecordedAtSupplier(t, true)
}

// 46 — the same from status ongoing.
func TestRestockAcceptance_46_AnOngoingAcceptIsRecordedAtTheSupplier(t *testing.T) {
	raiRecordedAtSupplier(t, false)
}

// 53 — warehouse:all, status ongoing, all received, new product Product 1, COD (Rp 20.000 at the door), Supplier 1, call
// RestockRequestAccept → COD recorded in liability: Selling 1 owes Warehouse 1 the COD.
func TestRestockAcceptance_53_TheCODIsRecordedInLiability(t *testing.T) {
	raiEach(t, raiWarehouse1, raiWarehouseAll, nil, func(t *testing.T, w *raiWorld) {
		r := w.raised(t, 0, raiLine{raiProduct1, 10, raiSupplier1})
		raiWant(t, "Team Balance before the accept", w.owes(t, raiSelling1, raiWarehouse1), 0)

		w.raiAcceptedAs(t, w.acceptReq(r, -1, 20_000))

		raiWant(t, "COD recorded in liability (Selling 1 owes Warehouse 1)", w.owes(t, raiSelling1, raiWarehouse1), 20_000)
	})
}

// 54 — warehouse:all, status ongoing, all received, new product Product 1, no COD, multi suppliers: Product 1 from
// Supplier 1 and Product 2 from Supplier 2, call RestockRequestAccept → recorded at each supplier.
func TestRestockAcceptance_54_EachSupplierRecordsItsLine(t *testing.T) {
	raiEach(t, raiWarehouse1, raiWarehouseAll, nil, func(t *testing.T, w *raiWorld) {
		r := w.raised(t, 0, raiLine{raiProduct1, 10, raiSupplier1}, raiLine{raiProduct2, 4, raiSupplier2})

		w.raiAcceptedAs(t, w.acceptReq(r, -1, 0))

		one, _ := w.supplierFigures(t, raiSupplier1)
		two, _ := w.supplierFigures(t, raiSupplier2)
		raiWant(t, "recorded at each supplier (Supplier 1, Supplier 2)", fmt.Sprint(one, two), "10 4")
	})
}

// raiCorrectedAtSupplier is 57 / 59: warehouse:owner and warehouse:admin correct the count of an accepted restock of
// Product 1 10 pcs Rp 100.000 from Supplier 1 on Rack 1 — `accepted` received, really `real` — call
// RestockReceivedCountCorrect → recorded at 1 supplier: Supplier 1's figures follow the correction.
func raiCorrectedAtSupplier(t *testing.T, accepted, real int64) {
	t.Helper()

	raiEach(t, raiWarehouse1, raiWarehouseAll[:2], nil, func(t *testing.T, w *raiWorld) {
		r := w.raised(t, 0, raiLine{raiProduct1, 10, raiSupplier1})

		_, err := w.inventory.RestockRequestAccept(raiOwnerCtx(raiWarehouse1), connect.NewRequest(w.acceptReq(r, accepted, 0)))
		if err != nil {
			t.Fatalf("accept %d: %v", accepted, err)
		}

		w.deliver(t)

		_, err = w.restockC.RestockReceivedCountCorrect(context.Background(), raiAs(t, w, w.person, &inventoryv1.RestockReceivedCountCorrectRequest{
			TeamId: raiWarehouse1, RequestId: r.GetId(), Reason: "salah hitung saat terima",
			Lines: []*inventoryv1.ReceivedCountLine{{
				ItemId: r.GetItems()[0].GetId(), ExpectedReceivedCount: accepted, ReceivedCount: real, PlacementId: w.rack1,
			}},
		}))
		raiOK(t, w, "RestockReceivedCountCorrect", err)

		w.deliver(t)

		good, short := w.supplierFigures(t, raiSupplier1)
		raiWant(t, "recorded at Supplier 1 (good, short)", fmt.Sprint(good, short), fmt.Sprint(real, 10-real))
	})
}

// 57 — status accepted, all received 10 of 10, received count too high: 8 → recorded at 1 supplier.
func TestRestockAcceptance_57_ACountTooHighIsRecordedAtTheSupplier(t *testing.T) {
	raiCorrectedAtSupplier(t, 10, 8)
}

// 59 — status accepted, missing items 7 of 10, received count too low: 9 → recorded at 1 supplier.
func TestRestockAcceptance_59_ACountTooLowIsRecordedAtTheSupplier(t *testing.T) {
	raiCorrectedAtSupplier(t, 7, 9)
}

// ═════ cancel — 64, 66 ═══════════════════════════════════════════════════════════════════════════════════════════

// raiCancelled is 64 / 66: selling:all cancel an ongoing restock of Product 1 10 pcs Rp 100.000 with shipping Rp 10.000
// paid from Account 1, the money returned or not, call RestockRequestCancel.
func raiCancelled(t *testing.T, returned bool, then func(t *testing.T, w *raiWorld, r *inventoryv1.RestockRequest)) {
	t.Helper()

	raiEach(t, raiSelling1, raiSellingAll, nil, func(t *testing.T, w *raiWorld) {
		r := w.raised(t, 10_000, raiLine{raiProduct1, 10, raiSupplier1})
		raiWant(t, "Account 1 after the create", w.balance(t, "Account 1"), -110_000)
		raiWant(t, "today's restock on Account 1 after the create", w.metric(t, "Account 1").GetRestock(), -110_000)

		_, err := w.restockC.RestockRequestCancel(context.Background(), raiAs(t, w, w.person, &inventoryv1.RestockRequestCancelRequest{
			TeamId: raiSelling1, RequestId: r.GetId(), MoneyReturned: returned,
		}))
		raiOK(t, w, "RestockRequestCancel", err)

		w.deliver(t)

		then(t, w, r)
	})
}

// 64 — money returned → operational account balance increases by product total + shipping cost · cancel recorded in
// operational account history · cancel recorded in finance analytic metric.
func TestRestockAcceptance_64_TheCancelReturnsTheMoney(t *testing.T) {
	raiCancelled(t, true, func(t *testing.T, w *raiWorld, r *inventoryv1.RestockRequest) {
		raiWant(t, "operational account balance increases by product total + shipping cost", w.balance(t, "Account 1"), 0)

		last := raiLast(w.history(t, "Account 1", fam.ChangeRestock))
		if last.Change != 110_000 || !strings.Contains(last.Description, fmt.Sprintf("Restock #%d cancelled", r.GetId())) {
			t.Errorf("Account 1's newest row %+v — want +110000, the cancel naming the restock", last)
		}

		raiWant(t, "cancel recorded in finance analytic metric (today: −110.000 + 110.000)", w.metric(t, "Account 1").GetRestock(), 0)
	})
}

// 66 — money not returned → operational account balance unchanged.
func TestRestockAcceptance_66_TheCancelKeepsTheMoney(t *testing.T) {
	raiCancelled(t, false, func(t *testing.T, w *raiWorld, _ *inventoryv1.RestockRequest) {
		raiWant(t, "operational account balance unchanged", w.balance(t, "Account 1"), -110_000)
		raiWant(t, "Account 1's restock rows", len(w.history(t, "Account 1", fam.ChangeRestock)), 1)
	})
}

// ═════ resolve — 72, 76, 79, 82 ══════════════════════════════════════════════════════════════════════════════════

// raiResolved is a resolution given: Product 1 10 pcs Rp 100.000 from Account 1, accepted with `received` in the box
// (status accepted), or reported lost when `received` is −1; the role records `requests` (RestockResolutionCreate, each
// delivered) → operational account balance increases by `refund`.
func raiResolved(t *testing.T, received int64, refund float64, history bool, requests ...*inventoryv1.RestockResolutionCreateRequest) {
	t.Helper()

	raiEach(t, raiSelling1, raiSellingAll, nil, func(t *testing.T, w *raiWorld) {
		r := w.raised(t, 0, raiLine{raiProduct1, 10, raiSupplier1})

		var err error
		if received < 0 {
			_, err = w.inventory.RestockRequestMarkLost(raiOwnerCtx(raiSelling1), connect.NewRequest(&inventoryv1.RestockRequestMarkLostRequest{
				TeamId: raiSelling1, RequestId: r.GetId(), Description: "kurir tidak bisa melacak",
			}))
		} else {
			_, err = w.inventory.RestockRequestAccept(raiOwnerCtx(raiWarehouse1), connect.NewRequest(w.acceptReq(r, received, 0)))
		}

		if err != nil {
			t.Fatalf("the given's restock: %v", err)
		}

		w.deliver(t)

		for i, req := range requests {
			req.TeamId, req.RestockId, req.IdempotencyKey = raiSelling1, r.GetId(), fmt.Sprintf("rai-%d-%d", r.GetId(), i)
			if req.GetType() == inventoryv1.RestockResolutionType_RESTOCK_RESOLUTION_TYPE_REFUND {
				req.FinanceAccountId = w.account["Account 1"]
			}

			_, err = w.restockC.RestockResolutionCreate(context.Background(), raiAs(t, w, w.person, req))
			raiOK(t, w, "RestockResolutionCreate", err)

			w.deliver(t)
		}

		raiWant(t, "operational account balance increases by refund", w.balance(t, "Account 1"), -100_000+refund)

		if history {
			last := raiLast(w.history(t, "Account 1", fam.ChangeRestock))
			if last.Change != refund || !strings.Contains(last.Description, fmt.Sprintf("Restock #%d refund", r.GetId())) {
				t.Errorf("Account 1's newest row %+v — want +%v, the refund naming the restock", last, refund)
			}
		}
	})
}

func raiRefund(amount float64) *inventoryv1.RestockResolutionCreateRequest {
	return &inventoryv1.RestockResolutionCreateRequest{
		Type: inventoryv1.RestockResolutionType_RESTOCK_RESOLUTION_TYPE_REFUND, RefundAmount: amount, Note: "dana dikembalikan",
	}
}

func raiResent(count uint64) *inventoryv1.RestockResolutionCreateRequest {
	return &inventoryv1.RestockResolutionCreateRequest{
		Type: inventoryv1.RestockResolutionType_RESTOCK_RESOLUTION_TYPE_RESHIPPING,
		Reshipping: &inventoryv1.RestockReshippingParcel{
			ShipmentChannelId: 9,
			Lines:             []*inventoryv1.RestockReshippingLine{{ProductId: raiProduct1, Count: count, PriceUnit: 10_000}},
		},
	}
}

// 72 — selling:all record the supplier's solution, status accepted, Product 1 10 pcs Rp 100.000, missing items 2, money
// refunded Rp 20.000 into Account 1, call RestockResolutionCreate → operational account balance increases by refund ·
// refund recorded in operational account history.
func TestRestockAcceptance_72_TheSuppliersRefundComesIn(t *testing.T) {
	raiResolved(t, 8, 20_000, true, raiRefund(20_000))
}

// 76 — the platform's solution, status lost, money refunded Rp 100.000 → operational account balance increases by refund.
func TestRestockAcceptance_76_ThePlatformsRefundComesIn(t *testing.T) {
	raiResolved(t, -1, 100_000, false, raiRefund(100_000))
}

// 79 — the supplier's solution, status accepted, 5 missing items, 3 resent, 2 refunded Rp 20.000 → operational account
// balance increases by refund.
func TestRestockAcceptance_79_ResentAndRefundedTheRefundComesIn(t *testing.T) {
	raiResolved(t, 5, 20_000, false, raiResent(3), raiRefund(20_000))
}

// 82 — the platform's solution, status lost, part refunded 4 pcs Rp 40.000, rest resent 6 pcs → operational account
// balance increases by refund.
func TestRestockAcceptance_82_PartRefundedTheRefundComesIn(t *testing.T) {
	raiResolved(t, -1, 40_000, false, raiRefund(40_000), raiResent(6))
}
