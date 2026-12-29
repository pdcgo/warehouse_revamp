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

// THE WAREHOUSE TRANSFER'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/inventory/warehouse_transfer.md (backlog #196),
// one test per id (TestWarehouseTransferAcceptance_<id>_…), one subtest per role the given names, each in a database of
// its own.
//
// The WHEN is called as the app serves it: inventory's register behind the validator and the REAL access interceptor, the
// caller's role resolved in their own team — so a role's run proves the request_policy (warehouse_transfer.proto: the
// selling team creates, edits, cancels and gives a box up; the warehouses process, ship, sign for and count; the
// receiving warehouse's owner and admin correct a count) as well as the handler's answer. The given's earlier steps are
// made in-process, as the story's earlier acts.
//
// THE SEED (## seed) on the transfer fixture (warehouse_transfer_fixture_test.go): Selling 1 is Melati, Warehouse 1 is A,
// Warehouse 2 is B; Rack 1 / Rack 2 are A's Rak A / Rak B and Rack 3 is B's Rak B2. Product 1 is either Kaos Hitam — 2 at
// Rp 10.000, then 5 at Rp 12.000, for the givens about two batches — or wtaProduct1, 6 at Rp 10.000 from Supplier 1
// expiring 31 Mar 2027, for the givens about one batch's price, expiry and supplier.

const (
	wtaProduct1  uint64 = 9_197_001
	wtaSupplier1 uint64 = 9_197_002
)

var (
	wtaSellingAll   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	wtaWarehouseAll = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}
	wtaCorrectors   = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN}
	wtaTeamOffset   = map[uint64]uint64{otMelati: 9_197_100, wtA: 9_197_200, wtB: 9_197_300}
)

// wtaPerson is the seed person holding `role` in `team`.
func wtaPerson(team uint64, role role_basev1.Role) uint64 {
	return wtaTeamOffset[team] + uint64(role)
}

// wtaRoles is the interceptor's role lookup: a selling role in Melati, a warehouse role in A or in B — and none elsewhere.
type wtaRoles struct{}

func (wtaRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	offset, ok := wtaTeamOffset[team]
	if !ok || user <= offset || user-offset > 100 {
		return access_interceptors.Access{}, nil
	}

	role := role_basev1.Role(user - offset)

	isSelling := role == role_basev1.Role_ROLE_SELLING_OWNER || role == role_basev1.Role_ROLE_SELLING_ADMIN || role == role_basev1.Role_ROLE_SELLING_CS
	if (team == otMelati) != isSelling {
		return access_interceptors.Access{}, nil
	}

	return access_interceptors.Access{Role: role}, nil
}

func (wtaRoles) Invalidate(context.Context, uint64) error { return nil }

// wtaWorld is one role's run: the transfer fixture plus wtaProduct1, the app's handler chain, and the caller.
type wtaWorld struct {
	*wtFixture

	client inventoryv1connect.WarehouseTransferServiceClient
	signer *san_auth.Signer
	role   role_basev1.Role
	team   uint64 // the caller's team
}

func wtaSeed(t *testing.T, team uint64, role role_basev1.Role) *wtaWorld {
	t.Helper()

	f := &wtFixture{sent: &sentEvents{}}
	f.db = san_testdb.DB(t)

	facts := wtFacts()
	p1 := facts[wtKaosHitam]
	p1.ProductCode, p1.Name = "P1-001", "Product 1"
	facts[wtaProduct1] = p1

	f.svc = inventory_v1.NewService(f.db, nil, nil, fakeSuppliers{wtaSupplier1: true}, f.sent.send, facts, nil, nil, nil, nil)

	f.rakA = newRack(t, f.svc, wtA, "rak-a")
	f.rakB = newRack(t, f.svc, wtA, "rak-b")
	f.rakB1 = newRack(t, f.svc, wtB, "rak-b1")
	f.rakB2 = newRack(t, f.svc, wtB, "rak-b2")

	otRestock(t, f.svc, otMelati, wtKaosHitam, 2, 20000, []*inventoryv1.RestockPlacement{{PlacementId: f.rakA, Quantity: 2}})
	otRestock(t, f.svc, otMelati, wtKaosHitam, 5, 60000, []*inventoryv1.RestockPlacement{
		{PlacementId: f.rakA, Quantity: 1}, {PlacementId: f.rakB, Quantity: 4},
	})
	otRestock(t, f.svc, otMelati, wtKaosPolos, 4, 20000, []*inventoryv1.RestockPlacement{{PlacementId: f.rakB, Quantity: 4}})

	// Product 1: 6 at Rp 10.000 from Supplier 1, expiring 31 Mar 2027, on Rak A.
	created, err := f.svc.RestockRequestCreate(ctxUser(1), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: otMelati, WarehouseId: wtA,
		Items: []*inventoryv1.RestockRequestItem{{
			ProductId: wtaProduct1, ProductCode: "P1-001", Name: "Product 1", Count: 6, Total: 60_000, SupplierId: wtaSupplier1,
		}},
	}))
	if err == nil {
		_, err = f.svc.RestockRequestAccept(ctxUser(1), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
			TeamId: wtA, RequestId: created.Msg.GetRequest().GetId(),
			Lines: []*inventoryv1.RestockRequestReceivedLine{{
				ItemId: created.Msg.GetRequest().GetItems()[0].GetId(), ReceivedCount: 6, ExpiresOn: "2027-03-31",
				Placements: []*inventoryv1.RestockPlacement{{PlacementId: f.rakA, Quantity: 6}},
			}},
		}))
	}

	if err != nil {
		t.Fatalf("receive Product 1: %v", err)
	}

	f.sent.events = nil

	w := &wtaWorld{wtFixture: f, role: role, team: team}
	w.signer = san_auth.NewSigner("warehouse-transfer-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(w.signer, wtaRoles{}))

	mux := http.NewServeMux()
	san_grpc.Register(mux, inventory_service.NewRegister(mux, f.svc, chain))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.client = inventoryv1connect.NewWarehouseTransferServiceClient(server.Client(), server.URL)

	return w
}

// wtaEach runs a given once per role it names, the role held in `team`.
func wtaEach(t *testing.T, team uint64, roles []role_basev1.Role, run func(t *testing.T, w *wtaWorld)) {
	t.Helper()

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			run(t, wtaSeed(t, team, role))
		})
	}
}

// wtaAs is a request as the run's caller — through the interceptor.
func wtaAs[T any](t *testing.T, w *wtaWorld, msg *T) *connect.Request[T] {
	t.Helper()

	person := wtaPerson(w.team, w.role)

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

// wtaOwnerCtx is the in-process context of `team`'s owner — for the given's earlier acts and the reads of a then.
func wtaOwnerCtx(team uint64) context.Context {
	role := role_basev1.Role_ROLE_WAREHOUSE_OWNER
	if team == otMelati {
		role = role_basev1.Role_ROLE_SELLING_OWNER
	}

	return ctxAs(wtaPerson(team, role), team, role)
}

// wtaCreate is Melati's transfer A → B, made by its owner in-process (the given's earlier act).
func (w *wtaWorld) wtaCreate(t *testing.T, cost float64, lines ...*inventoryv1.WarehouseTransferLine) *inventoryv1.WarehouseTransfer {
	t.Helper()

	req := &inventoryv1.WarehouseTransferCreateRequest{TeamId: otMelati, FromWarehouseId: wtA, ToWarehouseId: wtB, Lines: lines}
	if cost > 0 {
		req.ShipmentCost, req.FinanceAccountId = cost, wtAccount
	}

	res, err := w.svc.WarehouseTransferCreate(wtaOwnerCtx(otMelati), connect.NewRequest(req))
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	return res.Msg.GetTransfer()
}

// wtaWalk takes a transfer through A's process and ship, and B's arrive, as far as `to`.
func (w *wtaWorld) wtaWalk(t *testing.T, id uint64, to inventoryv1.WarehouseTransferStatus) {
	t.Helper()

	var err error

	_, err = w.svc.WarehouseTransferProcess(wtaOwnerCtx(wtA), connect.NewRequest(&inventoryv1.WarehouseTransferProcessRequest{TeamId: wtA, TransferId: id}))
	if err == nil && to >= inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_SHIPPED {
		_, err = w.svc.WarehouseTransferShip(wtaOwnerCtx(wtA), connect.NewRequest(&inventoryv1.WarehouseTransferShipRequest{TeamId: wtA, TransferId: id}))
	}

	if err == nil && to >= inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_ARRIVED {
		_, err = w.svc.WarehouseTransferArrive(wtaOwnerCtx(wtB), connect.NewRequest(&inventoryv1.WarehouseTransferArriveRequest{TeamId: wtB, TransferId: id}))
	}

	if err != nil {
		t.Fatalf("walk transfer %d to %v: %v", id, to, err)
	}
}

// wtaDetail is the transfer as `team`'s owner reads it.
func (w *wtaWorld) wtaDetail(t *testing.T, team, id uint64) *inventoryv1.WarehouseTransfer {
	t.Helper()

	res, err := w.svc.WarehouseTransferDetail(wtaOwnerCtx(team), connect.NewRequest(&inventoryv1.WarehouseTransferDetailRequest{TeamId: team, TransferId: id}))
	if err != nil {
		t.Fatalf("detail as team %d: %v", team, err)
	}

	return res.Msg.GetTransfer()
}

// wtaInTransit is Melati's in-transit units of a product on its products page.
func (w *wtaWorld) wtaInTransit(t *testing.T, product uint64) int64 {
	t.Helper()

	return ownerStock(t, w.svc, otMelati, 0, []uint64{product})[product].GetInTransitQty()
}

// wtaTransferToday is Melati's transfer metric for today, as its owner reads it.
func (w *wtaWorld) wtaTransferToday(t *testing.T) *inventoryv1.InventoryTransferMetric {
	t.Helper()

	return imServe(t, w.svc, otMelati, wtA, role_basev1.Role_ROLE_SELLING_OWNER).today(t, transferMetricID).GetTransferByDay().GetItems()[dayOf(0)]
}

func wtaOK(t *testing.T, w *wtaWorld, what string, err error) {
	t.Helper()

	if err != nil {
		t.Fatalf("%s's %s: %v", w.role, what, err)
	}
}

// ── create ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// 2 — selling:owner admin cs move 3 of Product 1 (on Rack 1: 2 at Rp 10.000, then at Rp 12.000) from Warehouse 1 to
// Warehouse 2, no shipping cost, call WarehouseTransferCreate → ready stock at Warehouse 1 decreases · in transit on the
// products page increases · outgoing at Warehouse 1, incoming at Warehouse 2 · value worked out from Warehouse 1's batch
// prices · sent recorded in transfer analytic metric · Product 1 listed on Warehouse 2's product list, 0 on hand
// (a-warehouses-product-list-is-its-links: the create links it for the receiver).
func TestWarehouseTransferAcceptance_2_TheCreateSendsTheStock(t *testing.T) {
	wtaEach(t, otMelati, wtaSellingAll, func(t *testing.T, w *wtaWorld) {
		if listed, _ := wslOnTheList(t, w.svc, wtB, wtKaosHitam); listed {
			t.Fatal("the given: Product 1 already on Warehouse 2's product list before the transfer")
		}

		res, err := w.client.WarehouseTransferCreate(context.Background(), wtaAs(t, w, &inventoryv1.WarehouseTransferCreateRequest{
			TeamId: otMelati, FromWarehouseId: wtA, ToWarehouseId: wtB, Lines: []*inventoryv1.WarehouseTransferLine{wtLine(wtKaosHitam, 3)},
		}))
		wtaOK(t, w, "WarehouseTransferCreate", err)

		tr := res.Msg.GetTransfer()

		if b, _ := unitsAt(t, w.db, wtA, wtKaosHitam); b != 4 {
			t.Errorf("ready stock at Warehouse 1 = %d, want 7 − 3 = 4", b)
		}

		if got := w.wtaInTransit(t, wtKaosHitam); got != 3 {
			t.Errorf("in transit on the products page = %d, want 3", got)
		}

		for team, dir := range map[uint64]inventoryv1.WarehouseTransferDirection{
			wtA: inventoryv1.WarehouseTransferDirection_WAREHOUSE_TRANSFER_DIRECTION_OUTGOING,
			wtB: inventoryv1.WarehouseTransferDirection_WAREHOUSE_TRANSFER_DIRECTION_INCOMING,
		} {
			list, err := w.svc.WarehouseTransferList(wtaOwnerCtx(team), connect.NewRequest(&inventoryv1.WarehouseTransferListRequest{
				TeamId: team, Filter: &inventoryv1.WarehouseTransferListFilter{Direction: dir}, Page: page1(),
			}))
			if err != nil || len(list.Msg.GetIds()) != 1 || list.Msg.GetIds()[0] != tr.GetId() {
				t.Errorf("team %d's %v list: %v (%v), want transfer %d", team, dir, list.Msg.GetIds(), err, tr.GetId())
			}
		}

		if got := itemOf(t, tr, wtKaosHitam).GetTotal(); got != 32_000 {
			t.Errorf("value Rp %v, want Rp 32.000 — 2 at Rp 10.000 and 1 at Rp 12.000", got)
		}

		if got := w.wtaTransferToday(t).GetSentCount(); got != 3 {
			t.Errorf("sent today = %d, want 3", got)
		}

		if listed, onHand := wslOnTheList(t, w.svc, wtB, wtKaosHitam); !listed || onHand != 0 {
			t.Errorf("Warehouse 2's product list: Product 1 listed %v with %d on hand, want listed at 0", listed, onHand)
		}
	})
}

// 6 — selling:owner admin cs move 1 of Product 1 off Rack 1 while a stock count runs on Rack 1, call
// WarehouseTransferCreate → cannot create, names the rack and the stock opname holding it. (Kaos Polos lies on Rak B
// alone, so the count of Rak B holds every unit the transfer could take.)
func TestWarehouseTransferAcceptance_6_ACountedRackRefusesTheCreate(t *testing.T) {
	wtaEach(t, otMelati, wtaSellingAll, func(t *testing.T, w *wtaWorld) {
		admin := ctxAs(wtaPerson(wtA, role_basev1.Role_ROLE_WAREHOUSE_ADMIN), wtA, role_basev1.Role_ROLE_WAREHOUSE_ADMIN)

		session, err := w.svc.OpnameSessionCreate(admin, connect.NewRequest(&inventoryv1.OpnameSessionCreateRequest{
			TeamId: wtA, Plan: inventoryv1.OpnamePlan_OPNAME_PLAN_PLACEMENT, FilterPlacementId: w.rakB,
		}))
		if err != nil {
			t.Fatalf("start the count of Rak B: %v", err)
		}

		_, err = w.client.WarehouseTransferCreate(context.Background(), wtaAs(t, w, &inventoryv1.WarehouseTransferCreateRequest{
			TeamId: otMelati, FromWarehouseId: wtA, ToWarehouseId: wtB, Lines: []*inventoryv1.WarehouseTransferLine{wtLine(wtKaosPolos, 1)},
		}))
		if err == nil || connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("%s's create off the counted rack: %v, want refused by the handler", w.role, err)
		}

		if msg := err.Error(); !strings.Contains(msg, "rak-b") || !strings.Contains(msg, fmt.Sprintf("count #%d", session.Msg.GetSession().GetId())) {
			t.Errorf("message %q — want it to name rak-b and count #%d", msg, session.Msg.GetSession().GetId())
		}
	})
}

// 13 — selling:owner admin cs call off a created transfer of 2 of Product 1 (shipping Rp 20.000 from Account 1), with a
// reason, call WarehouseTransferCancel → ready stock of 1 product back at Warehouse 1.
func TestWarehouseTransferAcceptance_13_TheCancelPutsTheStockBack(t *testing.T) {
	wtaEach(t, otMelati, wtaSellingAll, func(t *testing.T, w *wtaWorld) {
		tr := w.wtaCreate(t, 20_000, wtLine(wtKaosHitam, 2))

		_, err := w.client.WarehouseTransferCancel(context.Background(), wtaAs(t, w, &inventoryv1.WarehouseTransferCancelRequest{
			TeamId: otMelati, TransferId: tr.GetId(), Description: "salah gudang",
		}))
		wtaOK(t, w, "WarehouseTransferCancel", err)

		if b, r := unitsAt(t, w.db, wtA, wtKaosHitam); b != 7 || r != 7 {
			t.Errorf("Warehouse 1 holds %d / %d Kaos Hitam after the cancel, want all 7 back", b, r)
		}
	})
}

// 17 — selling:owner admin cs give up a shipped box of 2 of Product 1 (shipping Rp 20.000 from Account 1), with a reason,
// call WarehouseTransferMarkLost → shipping cost not returned to Account 1 · units still in transit.
func TestWarehouseTransferAcceptance_17_ALostBoxKeepsItsCostAndUnits(t *testing.T) {
	wtaEach(t, otMelati, wtaSellingAll, func(t *testing.T, w *wtaWorld) {
		tr := w.wtaCreate(t, 20_000, wtLine(wtKaosHitam, 2))
		w.wtaWalk(t, tr.GetId(), inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_SHIPPED)
		w.sent.events = nil

		res, err := w.client.WarehouseTransferMarkLost(context.Background(), wtaAs(t, w, &inventoryv1.WarehouseTransferMarkLostRequest{
			TeamId: otMelati, TransferId: tr.GetId(), Description: "kurir tidak bisa melacak",
		}))
		wtaOK(t, w, "WarehouseTransferMarkLost", err)

		if res.Msg.GetTransfer().GetStatus() != inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_LOST {
			t.Fatalf("status %v, want LOST", res.Msg.GetTransfer().GetStatus())
		}

		// The money goes back only on a cancel's or an edit's event — the lost box announces neither.
		for _, e := range w.transferEvents() {
			if e.GetWarehouseTransferCancelled() != nil || e.GetWarehouseTransferUpdated() != nil {
				t.Errorf("the lost box published %s — the shipping cost would return to Account 1", e.GetEventId())
			}
		}

		if got := w.wtaInTransit(t, wtKaosHitam); got != 2 {
			t.Errorf("in transit %d after the box was given up, want the 2 still in transit", got)
		}
	})
}

// ── send ───────────────────────────────────────────────────────────────────────────────────────────────────────────

// 19 — warehouse:owner admin staff at Warehouse 1 send a created transfer (Product 1 on Rack 1 and Rack 2), call
// WarehouseTransferProcess → selling team can no longer cancel.
func TestWarehouseTransferAcceptance_19_AProcessedTransferCannotBeCancelled(t *testing.T) {
	wtaEach(t, wtA, wtaWarehouseAll, func(t *testing.T, w *wtaWorld) {
		tr := w.wtaCreate(t, 0, wtLine(wtKaosHitam, 4))

		_, err := w.client.WarehouseTransferProcess(context.Background(), wtaAs(t, w, &inventoryv1.WarehouseTransferProcessRequest{
			TeamId: wtA, TransferId: tr.GetId(),
		}))
		wtaOK(t, w, "WarehouseTransferProcess", err)

		_, err = w.svc.WarehouseTransferCancel(wtaOwnerCtx(otMelati), connect.NewRequest(&inventoryv1.WarehouseTransferCancelRequest{
			TeamId: otMelati, TransferId: tr.GetId(), Description: "batal",
		}))
		if err == nil {
			t.Fatalf("Selling 1 cancelled a processed transfer, want refused")
		}

		if got := w.wtaDetail(t, otMelati, tr.GetId()).GetStatus(); got != inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_PROCESS {
			t.Errorf("status %v after the refused cancel, want PROCESS", got)
		}
	})
}

// 21 — warehouse:owner admin staff at Warehouse 1 ship a processed transfer with a courier, a tracking number and a
// label photo, call WarehouseTransferShip → courier and tracking number shown to the selling team and Warehouse 2.
func TestWarehouseTransferAcceptance_21_TheCourierIsShownToBothEnds(t *testing.T) {
	wtaEach(t, wtA, wtaWarehouseAll, func(t *testing.T, w *wtaWorld) {
		tr := w.wtaCreate(t, 0, wtLine(wtKaosHitam, 1))
		w.wtaWalk(t, tr.GetId(), inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_PROCESS)

		_, err := w.client.WarehouseTransferShip(context.Background(), wtaAs(t, w, &inventoryv1.WarehouseTransferShipRequest{
			TeamId: wtA, TransferId: tr.GetId(), ShipmentId: 4, Receipt: "JP1830099", ReceiptFile: "labels/601.jpg",
		}))
		wtaOK(t, w, "WarehouseTransferShip", err)

		for _, team := range []uint64{otMelati, wtB} {
			got := w.wtaDetail(t, team, tr.GetId())
			if got.GetShipmentId() != 4 || got.GetReceipt() != "JP1830099" {
				t.Errorf("team %d reads courier %d, tracking %q — want 4 and JP1830099", team, got.GetShipmentId(), got.GetReceipt())
			}
		}
	})
}

// 22 — warehouse:owner admin staff at Warehouse 1 ship a processed transfer by their own vehicle (no courier, tracking
// number or label photo), call WarehouseTransferShip → status shipped, without a courier.
func TestWarehouseTransferAcceptance_22_OwnVehicleShipsWithoutACourier(t *testing.T) {
	wtaEach(t, wtA, wtaWarehouseAll, func(t *testing.T, w *wtaWorld) {
		tr := w.wtaCreate(t, 0, wtLine(wtKaosHitam, 1))
		w.wtaWalk(t, tr.GetId(), inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_PROCESS)

		res, err := w.client.WarehouseTransferShip(context.Background(), wtaAs(t, w, &inventoryv1.WarehouseTransferShipRequest{
			TeamId: wtA, TransferId: tr.GetId(),
		}))
		wtaOK(t, w, "WarehouseTransferShip", err)

		got := res.Msg.GetTransfer()
		if got.GetStatus() != inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_SHIPPED || got.GetShipmentId() != 0 || got.GetReceipt() != "" {
			t.Errorf("status %v, courier %d, tracking %q — want SHIPPED with no courier", got.GetStatus(), got.GetShipmentId(), got.GetReceipt())
		}
	})
}

// ── receive ────────────────────────────────────────────────────────────────────────────────────────────────────────

// 24 — warehouse:owner admin staff at Warehouse 2 sign for a shipped transfer, call WarehouseTransferArrive → ready stock
// at Warehouse 2 unchanged.
func TestWarehouseTransferAcceptance_24_SigningForTheBoxCountsNothing(t *testing.T) {
	wtaEach(t, wtB, wtaWarehouseAll, func(t *testing.T, w *wtaWorld) {
		tr := w.wtaCreate(t, 0, wtLine(wtKaosHitam, 2))
		w.wtaWalk(t, tr.GetId(), inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_SHIPPED)

		_, err := w.client.WarehouseTransferArrive(context.Background(), wtaAs(t, w, &inventoryv1.WarehouseTransferArriveRequest{
			TeamId: wtB, TransferId: tr.GetId(),
		}))
		wtaOK(t, w, "WarehouseTransferArrive", err)

		if b, r := unitsAt(t, w.db, wtB, wtKaosHitam); b != 0 || r != 0 {
			t.Errorf("Warehouse 2 holds %d / %d after signing for the box, want 0 — nothing counted yet", b, r)
		}
	})
}

// 25 — warehouse:owner admin staff at Warehouse 2 sign for a lost transfer whose box turned up, call
// WarehouseTransferArrive → status arrived · lost, then arrived, in transfer timeline.
func TestWarehouseTransferAcceptance_25_ALostBoxIsSignedForAsArrived(t *testing.T) {
	wtaEach(t, wtB, wtaWarehouseAll, func(t *testing.T, w *wtaWorld) {
		tr := w.wtaCreate(t, 0, wtLine(wtKaosHitam, 2))
		w.wtaWalk(t, tr.GetId(), inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_SHIPPED)

		_, err := w.svc.WarehouseTransferMarkLost(wtaOwnerCtx(otMelati), connect.NewRequest(&inventoryv1.WarehouseTransferMarkLostRequest{
			TeamId: otMelati, TransferId: tr.GetId(), Description: "hilang",
		}))
		if err != nil {
			t.Fatalf("mark lost: %v", err)
		}

		res, err := w.client.WarehouseTransferArrive(context.Background(), wtaAs(t, w, &inventoryv1.WarehouseTransferArriveRequest{
			TeamId: wtB, TransferId: tr.GetId(),
		}))
		wtaOK(t, w, "WarehouseTransferArrive", err)

		got := res.Msg.GetTransfer()
		if got.GetStatus() != inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_ARRIVED {
			t.Fatalf("status %v, want ARRIVED", got.GetStatus())
		}

		var steps []inventoryv1.WarehouseTransferStatus
		for _, l := range got.GetLogs() {
			steps = append(steps, l.GetToStatus())
		}

		if n := len(steps); n < 2 || steps[n-2] != inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_LOST ||
			steps[n-1] != inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_ARRIVED {
			t.Errorf("timeline %v, want it to end lost, then arrived", steps)
		}
	})
}

// wtaBatchAtB is one batch at Warehouse 2.
type wtaBatchAtB struct {
	PriceUnit  float64
	StockCount int64
	SupplierID uint64
	ExpiredAt  *time.Time
}

func (w *wtaWorld) wtaBatchesAtB(t *testing.T, product uint64) []wtaBatchAtB {
	t.Helper()

	var rows []wtaBatchAtB

	err := w.db.Raw(`SELECT price_unit, stock_count, supplier_id, expired_at FROM batches
		WHERE warehouse_id = ? AND product_id = ? ORDER BY price_unit, id`, wtB, product).Scan(&rows).Error
	if err != nil {
		t.Fatalf("read Warehouse 2's batches: %v", err)
	}

	return rows
}

// wtaAccept is the run's count at Warehouse 2.
func (w *wtaWorld) wtaAccept(t *testing.T, id uint64, lines ...*inventoryv1.WarehouseTransferCountedLine) *inventoryv1.WarehouseTransfer {
	t.Helper()

	res, err := w.client.WarehouseTransferAccept(context.Background(), wtaAs(t, w, &inventoryv1.WarehouseTransferAcceptRequest{
		TeamId: wtB, TransferId: id, Lines: lines,
	}))
	wtaOK(t, w, "WarehouseTransferAccept", err)

	return res.Msg.GetTransfer()
}

// 27 — warehouse:owner admin staff at Warehouse 2 count in an arrived transfer of 2 of Product 1 (sent at Rp 10.000 from
// Supplier 1, expiring 31 Mar 2027), all arrived, put away on Rack 3, no courier charge, call WarehouseTransferAccept →
// ready stock at Warehouse 2 increases · units on the rack they were put away on · batch at Warehouse 2 with Warehouse
// 1's price, expiry and supplier · in transit on the products page decreases · received recorded in transfer analytic
// metric (Selling 1's, as its owner reads it).
func TestWarehouseTransferAcceptance_27_TheCountMakesTheBatchAtWarehouse2(t *testing.T) {
	wtaEach(t, wtB, wtaWarehouseAll, func(t *testing.T, w *wtaWorld) {
		tr := w.wtaCreate(t, 0, wtLine(wtaProduct1, 2))
		w.wtaWalk(t, tr.GetId(), inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_ARRIVED)

		if got := w.wtaInTransit(t, wtaProduct1); got != 2 {
			t.Fatalf("in transit before the count = %d, want 2", got)
		}

		w.wtaAccept(t, tr.GetId(), counted(itemOf(t, tr, wtaProduct1), 2, 0, w.rakB2))

		if b, _ := unitsAt(t, w.db, wtB, wtaProduct1); b != 2 {
			t.Errorf("ready stock at Warehouse 2 = %d, want 2", b)
		}

		if got := rackCount(t, w.db, wtaProduct1, w.rakB2); got != 2 {
			t.Errorf("Rack 3 holds %d, want the 2 put away there", got)
		}

		batches := w.wtaBatchesAtB(t, wtaProduct1)
		if len(batches) != 1 || batches[0].PriceUnit != 10_000 || batches[0].SupplierID != wtaSupplier1 ||
			batches[0].ExpiredAt == nil || batches[0].ExpiredAt.Format(time.DateOnly) != "2027-03-31" {
			t.Errorf("batches at Warehouse 2 = %+v, want one at Rp 10.000 from Supplier 1 expiring 2027-03-31", batches)
		}

		if got := w.wtaInTransit(t, wtaProduct1); got != 0 {
			t.Errorf("in transit after the count = %d, want 0", got)
		}

		if got := w.wtaTransferToday(t).GetReceivedCount(); got != 2 {
			t.Errorf("received today = %d, want 2", got)
		}
	})
}

// 28 — warehouse:owner admin staff at Warehouse 2 count in a SHIPPED transfer, all arrived, call WarehouseTransferAccept
// → status accepted, without signing for the box first.
func TestWarehouseTransferAcceptance_28_TheCountNeedsNoSignature(t *testing.T) {
	wtaEach(t, wtB, wtaWarehouseAll, func(t *testing.T, w *wtaWorld) {
		tr := w.wtaCreate(t, 0, wtLine(wtKaosHitam, 2))
		w.wtaWalk(t, tr.GetId(), inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_SHIPPED)

		got := w.wtaAccept(t, tr.GetId(), counted(itemOf(t, tr, wtKaosHitam), 2, 0, w.rakB1))

		if got.GetStatus() != inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_ACCEPTED {
			t.Errorf("status %v, want ACCEPTED straight from shipped", got.GetStatus())
		}
	})
}

// 30 — warehouse:owner admin staff at Warehouse 2 count in 4 of Product 1 sent at Rp 10.000 — 1 broken, 1 missing, with
// notes — call WarehouseTransferAccept → broken or missing value shown as the team's loss · ready stock at Warehouse 2
// increases by the good units only.
func TestWarehouseTransferAcceptance_30_BrokenAndMissingAreTheTeamsLoss(t *testing.T) {
	wtaEach(t, wtB, wtaWarehouseAll, func(t *testing.T, w *wtaWorld) {
		tr := w.wtaCreate(t, 0, wtLine(wtaProduct1, 4))
		w.wtaWalk(t, tr.GetId(), inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_ARRIVED)

		line := counted(itemOf(t, tr, wtaProduct1), 3, 1, w.rakB1)
		line.BrokenNote, line.MissingNote = "dus penyok", "kurang satu"

		got := w.wtaAccept(t, tr.GetId(), line)

		var broken, missing float64
		for _, p := range itemOf(t, got, wtaProduct1).GetProblems() {
			switch p.GetType() {
			case inventoryv1.WarehouseTransferProblemType_WAREHOUSE_TRANSFER_PROBLEM_TYPE_BROKEN:
				broken += p.GetTotal()
			case inventoryv1.WarehouseTransferProblemType_WAREHOUSE_TRANSFER_PROBLEM_TYPE_MISSING:
				missing += p.GetTotal()
			}
		}

		if broken != 10_000 || missing != 10_000 {
			t.Errorf("loss shown: broken Rp %v, missing Rp %v — want Rp 10.000 each", broken, missing)
		}

		if b, _ := unitsAt(t, w.db, wtB, wtaProduct1); b != 2 {
			t.Errorf("ready stock at Warehouse 2 = %d, want the 2 good units", b)
		}
	})
}

// 33 — warehouse:owner admin staff at Warehouse 2 count in 3 of Product 1 sent from 2 batches at Warehouse 1 (2 at Rp
// 10.000, 1 at Rp 12.000), call WarehouseTransferAccept → 2 batches at Warehouse 2, each at its own price.
func TestWarehouseTransferAcceptance_33_ABatchPerSourceBatch(t *testing.T) {
	wtaEach(t, wtB, wtaWarehouseAll, func(t *testing.T, w *wtaWorld) {
		tr := w.wtaCreate(t, 0, wtLine(wtKaosHitam, 3))
		w.wtaWalk(t, tr.GetId(), inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_ARRIVED)

		w.wtaAccept(t, tr.GetId(), counted(itemOf(t, tr, wtKaosHitam), 3, 0, w.rakB1))

		batches := w.wtaBatchesAtB(t, wtKaosHitam)
		if len(batches) != 2 || batches[0].PriceUnit != 10_000 || batches[0].StockCount != 2 ||
			batches[1].PriceUnit != 12_000 || batches[1].StockCount != 1 {
			t.Errorf("batches at Warehouse 2 = %+v, want 2 at Rp 10.000 and 1 at Rp 12.000", batches)
		}
	})
}

// 35 — warehouse:owner admin at Warehouse 2 correct an accepted transfer counted 5, really 4, with a reason, call
// WarehouseTransferReceivedCountCorrect → ready stock at Warehouse 2 decreases by 1 · correction and its reason shown on
// the transfer · received adjusted in transfer analytic metric.
func TestWarehouseTransferAcceptance_35_TheCorrectionTakesOneBack(t *testing.T) {
	wtaEach(t, wtB, wtaCorrectors, func(t *testing.T, w *wtaWorld) {
		tr := w.wtaCreate(t, 0, wtLine(wtaProduct1, 5))
		w.wtaWalk(t, tr.GetId(), inventoryv1.WarehouseTransferStatus_WAREHOUSE_TRANSFER_STATUS_ARRIVED)

		_, err := w.svc.WarehouseTransferAccept(wtaOwnerCtx(wtB), connect.NewRequest(&inventoryv1.WarehouseTransferAcceptRequest{
			TeamId: wtB, TransferId: tr.GetId(), Lines: []*inventoryv1.WarehouseTransferCountedLine{counted(itemOf(t, tr, wtaProduct1), 5, 0, w.rakB1)},
		}))
		if err != nil {
			t.Fatalf("accept 5: %v", err)
		}

		_, err = w.client.WarehouseTransferReceivedCountCorrect(context.Background(), wtaAs(t, w, &inventoryv1.WarehouseTransferReceivedCountCorrectRequest{
			TeamId: wtB, TransferId: tr.GetId(), Reason: rcReason,
			Lines: []*inventoryv1.ReceivedCountLine{{
				ItemId: itemOf(t, tr, wtaProduct1).GetId(), ExpectedReceivedCount: 5, ReceivedCount: 4, PlacementId: w.rakB1,
			}},
		}))
		wtaOK(t, w, "WarehouseTransferReceivedCountCorrect", err)

		if b, _ := unitsAt(t, w.db, wtB, wtaProduct1); b != 4 {
			t.Errorf("ready stock at Warehouse 2 = %d, want 5 − 1 = 4", b)
		}

		rows := w.wtaDetail(t, otMelati, tr.GetId()).GetCountCorrections()
		if len(rows) != 1 || rows[0].GetReason() != rcReason {
			t.Errorf("corrections on the transfer %+v, want one with its reason %q", rows, rcReason)
		}

		if got := w.wtaTransferToday(t).GetReceivedCount(); got != 4 {
			t.Errorf("received today = %d, want 5 accepted − 1 corrected = 4", got)
		}
	})
}
