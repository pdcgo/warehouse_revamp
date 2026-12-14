package inventory_v1_test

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
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE INVENTORY METRICS' `unittest` ACCEPTANCE GIVENS — docs/acceptances/analytic/inventory_metric.md 3–14, one test per
// id (TestInventoryMetricAcceptance_<id>_…), one subtest per role the given names (`selling:all` = the selling owner,
// admin and CS; `warehouse:all` = the warehouse owner, admin and staff), each in a database of its own (inventory owns
// every write these metrics count, so a `unittest`).
//
// The case is made through inventory's REAL writes on this package's stock fixtures (a transfer on wtStocked, a return
// on rtStocked, a count and Stock Adjust on opnameStocked, a restock's create / edit / cancel / mark lost / sign / accept
// on newOctBook), each on its day through the stock transaction's clock. The seed's names map onto each fixture: Selling
// 1 is the fixture's seller, Warehouse 1 its warehouse, Product 1 a product at Rp 10.000 a unit.
//
// The WHEN is InventoryAnalyticService/MetricData as the app serves it: inventory's register behind the validator and
// the REAL access interceptor, the caller's role resolved in their own team — so a role's run proves the request_policy
// lets it in, and the reader (seller, or a warehouse reading units only) is the role the interceptor resolved.

var (
	imSellingAll   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	imWarehouseAll = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}
	imEveryone     = slices.Concat(imSellingAll, imWarehouseAll)

	// imProduct1 is the seed's Product 1, Selling 1's, at Rp 10.000 a unit (supplier 32 is live in newOctBook).
	imProduct1 = octProduct{201, "Product 1", 10_000, 32}
)

func imPerson(role role_basev1.Role) uint64 {
	return 9_196_820 + uint64(role)
}

// imRoles is the access interceptor's role lookup over one fixture: each person holds their one role — a selling role
// in the fixture's seller, a warehouse role in its warehouse.
type imRoles struct {
	seller, warehouse uint64
}

func (r imRoles) teamOf(role role_basev1.Role) uint64 {
	if slices.Contains(imWarehouseAll, role) {
		return r.warehouse
	}

	return r.seller
}

func (r imRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range imEveryone {
		if imPerson(role) == user && r.teamOf(role) == team {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (imRoles) Invalidate(context.Context, uint64) error { return nil }

// imReader is one role reading a fixture's metrics as the app serves them.
type imReader struct {
	client inventoryv1connect.InventoryAnalyticServiceClient
	token  string
	role   role_basev1.Role
	team   uint64
}

// imServe mounts the fixture's service behind the validator and the real interceptor and signs the role's person in.
func imServe(t *testing.T, svc *inventory_v1.Service, seller, warehouse uint64, role role_basev1.Role) *imReader {
	t.Helper()

	roles := imRoles{seller: seller, warehouse: warehouse}
	signer := san_auth.NewSigner("inventory-metric-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, roles))

	mux := http.NewServeMux()
	san_grpc.Register(mux, inventory_service.NewRegister(mux, svc, chain))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   imPerson(role),
		Username:     fmt.Sprintf("seed-%d", imPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return &imReader{
		client: inventoryv1connect.NewInventoryAnalyticServiceClient(server.Client(), server.URL),
		token:  token,
		role:   role,
		team:   roles.teamOf(role),
	}
}

// read is one MetricData call for one metric, as the role, for its own team.
func (r *imReader) read(
	t *testing.T,
	metricID string,
	group analytic_basev1.GroupType,
	keys *analytic_basev1.MetricKeys,
	filters ...*analytic_basev1.FilterItem,
) *inventoryv1.MetricData {
	t.Helper()

	req := connect.NewRequest(&inventoryv1.MetricDataRequest{
		TeamId: r.team, GroupBy: group, Filters: filters, Keys: keys, MetricIds: []string{metricID},
	})
	req.Header().Set("Authorization", "Bearer "+r.token)

	res, err := r.client.MetricData(context.Background(), req)
	if err != nil {
		if connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", r.role, err)
		}

		t.Fatalf("%s: MetricData %s: %v", r.role, metricID, err)
	}

	return res.Msg.GetMetricDatas()[0]
}

// today is a metric's daily row for today, over the last few days' window.
func (r *imReader) today(t *testing.T, metricID string) *inventoryv1.MetricData {
	t.Helper()

	return r.read(t, metricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY, dayKeys(dayOf(0)), windowOf(dayOf(3), dayOf(0)))
}

// imEachRole runs a given once per role it names, each from a fresh fixture — after checking MetricData's
// request_policy admits that role (a named role it refuses is an app bug).
func imEachRole(t *testing.T, roles []role_basev1.Role, given func(t *testing.T, role role_basev1.Role)) {
	t.Helper()

	name := protoreflect.FullName("warehouse.inventory.v1.MetricDataRequest")

	desc, err := protoregistry.GlobalFiles.FindDescriptorByName(name)
	if err != nil {
		t.Fatalf("%s: %v", name, err)
	}

	admitted := map[role_basev1.Role]bool{}
	for _, role := range san_auth.PolicyOf(desc.(protoreflect.MessageDescriptor)).GetRoles() {
		admitted[role] = true
	}

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			if !admitted[role] {
				t.Errorf("APP BUG — %s's request_policy refuses %s, which the given names", name, role)
			}

			given(t, role)
		})
	}
}

func imMoney(t *testing.T, then string, got *float64, want float64) {
	t.Helper()

	if got == nil || !san_money.Equal(*got, want) {
		v := "unset"
		if got != nil {
			v = fmt.Sprint(*got)
		}

		t.Errorf("%s: value %s — want Rp %v", then, v, want)
	}
}

func imCount(t *testing.T, then string, got, want int64) {
	t.Helper()

	if got != want {
		t.Errorf("%s: %d — want %d", then, got, want)
	}
}

// ═════ transfer and returned stock ════════════════════════════════════════════════════════════════════════════════

// 3 — selling:all want to see statistics (group daily, transfer; 5 units sent · 3 received · 2 in transit), call
// MetricData → sent 5, received 3, in transit 2. Today Selling 1 sends 3 units of its own from Warehouse 1 (A) to B,
// which accepts all 3, and 2 more that are still on the road.
func TestInventoryMetricAcceptance_3_TransferSentReceivedInTransit(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		f := wtStocked(t)

		first := f.create(t, wtLine(wtKaosHitam, 3))
		f.ship(t, first.GetId())

		_, err := f.accept(first.GetId(), 0, "", counted(itemOf(t, first, wtKaosHitam), 3, 0, f.rakB1))
		if err != nil {
			t.Fatalf("B accepts the 3: %v", err)
		}

		second := f.create(t, wtLine(wtKaosHitam, 2))
		f.ship(t, second.GetId())

		row := imServe(t, f.svc, otMelati, wtA, role).today(t, transferMetricID).GetTransferByDay().GetItems()[dayOf(0)]

		imCount(t, "sent 5", row.GetSentCount(), 5)
		imCount(t, "received 3", row.GetReceivedCount(), 3)
		imCount(t, "in transit 2", row.GetInTransitCount(), 2)
	})
}

// imReturnStocked is the return fixture's ground with ONE product: Selling 1's order took 3 of its own Kaos Hitam
// (2 at Rp 10.000, 1 at Rp 12.000) from the warehouse that ships it; returns land in the return warehouse.
func imReturnStocked(t *testing.T) (*inventory_v1.Service, uint64, uint64) {
	t.Helper()

	db := san_testdb.DB(t)
	svc := inventory_v1.NewService(db, &recordingPoster{}, &recordingExpense{}, nil, nil, fakeFacts{
		otKaosHitam: {TeamID: otMelati, ProductCode: "KH-001", Name: "Kaos Hitam"},
	}, nil, nil, nil, nil)

	rakA := newRack(t, svc, rtShipWarehouse, "rak-a")
	rakR1 := newRack(t, svc, rtReturnWarehouse, "rak-r1")

	otRestock(t, svc, otMelati, otKaosHitam, 2, 20000, []*inventoryv1.RestockPlacement{{PlacementId: rakA, Quantity: 2}})
	otRestock(t, svc, otMelati, otKaosHitam, 1, 12000, []*inventoryv1.RestockPlacement{{PlacementId: rakA, Quantity: 1}})

	res, err := take(svc, "key-im-return", line(otKaosHitam, 3))
	if err != nil {
		t.Fatalf("take: %v", err)
	}

	return svc, res.GetTransactionId(), rakR1
}

// 4 — selling:all (returned stock; return of 3 units · 2 back on the shelf · 1 broken), call MetricData → back 2 ·
// broken 1. Today the return warehouse takes back the 3 Kaos Hitam Selling 1's order took.
func TestInventoryMetricAcceptance_4_ReturnBackAndBroken(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		svc, taken, rack := imReturnStocked(t)

		_, err := svc.OrderTransactionReturn(on(ctxUser(rtCrew), 0), connect.NewRequest(&inventoryv1.OrderTransactionReturnRequest{
			TeamId: rtReturnWarehouse, SellingTeamId: otMelati, TakeTransactionId: taken, Description: "return of 3 units",
			Lines: []*inventoryv1.OrderTransactionReturnLine{rtLine(otKaosHitam, otKaosHitam, 0, 2, 1, 0, rack)},
		}))
		if err != nil {
			t.Fatalf("the return: %v", err)
		}

		row := imServe(t, svc, otMelati, rtReturnWarehouse, role).today(t, returnMetricID).GetReturnByDay().GetItems()[dayOf(0)]

		imCount(t, "back 2", row.GetBackCount(), 2)
		imCount(t, "broken 1", row.GetBrokenCount(), 1)
	})
}

// ═════ ready stock ═════════════════════════════════════════════════════════════════════════════════════════════

// 5 — selling:all warehouse:all (group warehouse, ready stock; 20 units ready · Product 1 Rp 10.000 a unit), call
// MetricData → 20 units ready with their value (Rp 200.000 — a warehouse reads the value of its shelves too).
func TestInventoryMetricAcceptance_5_ReadyWithTheirValue(t *testing.T) {
	imEachRole(t, imEveryone, func(t *testing.T, role role_basev1.Role) {
		db := san_testdb.DB(t)
		svc := newService(t, db)
		rack := newRack(t, svc, otWarehouse, "im-ready")

		otRestock(t, svc, otMelati, imProduct1.id, 20, 200_000, placedOn(rack, 20))

		row := imServe(t, svc, otMelati, otWarehouse, role).read(t, readyMetricID, analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE,
			ids(otWarehouse), windowOf(dayOf(3), dayOf(0))).GetReadyById().GetItems()[otWarehouse]

		imCount(t, "20 units ready", row.GetOnHandCount(), 20)

		value := row.GetOnHandValue()
		imMoney(t, "with their value", &value, 200_000)
	})
}

// ═════ lost stock ══════════════════════════════════════════════════════════════════════════════════════════════

// imLostOn is the Lost stock daily row of `day`, read by a warehouse role in the count's warehouse.
func imLostOn(t *testing.T, f *opnameFixture, role role_basev1.Role, day string) *inventoryv1.InventoryLostMetric {
	t.Helper()

	return imServe(t, f.svc, otMelati, otWarehouse, role).read(t, lostMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		dayKeys(day), windowOf(dayOf(3), dayOf(0))).GetLostByDay().GetItems()[day]
}

// 6 — warehouse:all (group daily, lost stock; opname finds 2 units lost today · Product 1 Rp 10.000 a unit), call
// MetricData → lost 2 with their value. Rak A holds 5 of Product 1 (all of the Rp 10.000 batch); the count finds 3.
func TestInventoryMetricAcceptance_6_AnOpnameLoss(t *testing.T) {
	imEachRole(t, imWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		f := opnameStocked(t)

		s := f.create(t, inventoryv1.OpnamePlan_OPNAME_PLAN_PRODUCT, 0, otKaosHitam, 0)
		f.countRow(t, opAni, s.GetId(), otKaosHitam, f.rakA, 3, 0)
		f.countRow(t, opDodi, s.GetId(), otKaosHitam, f.rakB, 5, 0)

		_, err := f.finalize(opAdmin(opBudi), s.GetId())
		if err != nil {
			t.Fatalf("finalize: %v", err)
		}

		row := imLostOn(t, f, role, dayOf(0))
		imCount(t, "lost 2", row.GetLostCount(), 2)

		value := row.GetLostAmount()
		imMoney(t, "lost 2 with their value", &value, 20_000)
	})
}

// imAdjustLost is a Stock Adjust "lost" of `n` units of the Rp 10.000 batch on Rak A, `daysBack` days ago.
func imAdjustLost(t *testing.T, f *opnameFixture, n int64, daysBack int) {
	t.Helper()

	batch := batchesOf(t, f, otKaosHitam)[0]
	if batch.PriceUnit != 10_000 {
		t.Fatalf("the fixture's first Kaos Hitam batch is at %v, want the Rp 10.000 one", batch.PriceUnit)
	}

	_, err := f.svc.StockAdjust(inventory_ledgers.WithNow(opAdmin(opBudi), daysAgo(daysBack)), connect.NewRequest(&inventoryv1.StockAdjustRequest{
		WarehouseId: otWarehouse, ProductId: otKaosHitam, Place: &inventoryv1.StockAdjustRequest_RackId{RackId: f.rakA},
		ReasonType: inventoryv1.StockAdjustReason_STOCK_ADJUST_REASON_LOST, BatchId: batch.ID, Quantity: n,
		Reason: "gone from the shelf",
	}))
	if err != nil {
		t.Fatalf("adjust %d lost %d days ago: %v", n, daysBack, err)
	}
}

// 7 — warehouse:all (1 unit adjusted as lost today · Product 1 Rp 10.000 a unit), call MetricData → lost 1 with its
// value.
func TestInventoryMetricAcceptance_7_AnAdjustedLoss(t *testing.T) {
	imEachRole(t, imWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		f := opnameStocked(t)
		imAdjustLost(t, f, 1, 0)

		row := imLostOn(t, f, role, dayOf(0))
		imCount(t, "lost 1", row.GetLostCount(), 1)

		value := row.GetLostAmount()
		imMoney(t, "lost 1 with its value", &value, 10_000)
	})
}

// 8 — warehouse:all (2 units lost yesterday · 1 found today), call MetricData → yesterday still shows lost 2 (the
// found, claimed back today through a found request the admin approves, never lowers the loss). Lost stock is folded on
// the real clock's day (inventory_mutations.foldLost reads time.Now(), not the ledger's test clock), so the loss is
// written now and its fold row and register row are moved to yesterday behind the ledger's back — the state the
// given names — before the found.
func TestInventoryMetricAcceptance_8_AFoundLeavesYesterdaysLoss(t *testing.T) {
	imEachRole(t, imWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		f := opnameStocked(t)
		imAdjustLost(t, f, 2, 0)

		err := f.db.Exec(`UPDATE inventory_lost_daily_reports SET day = CAST(? AS date) WHERE day = CAST(? AS date)`,
			dayOf(1), dayOf(0)).Error
		if err != nil {
			t.Fatalf("move the loss to yesterday: %v", err)
		}

		err = f.db.Exec(`UPDATE warehouse_stock_problems SET created_at = created_at - interval '1 day' WHERE problem_type = 'lost'`).Error
		if err != nil {
			t.Fatalf("move the loss's register row to yesterday: %v", err)
		}

		found := f.mustReport(t, opStaff(opAni), otKaosHitam, f.rakA, 1)

		_, err = f.approve(opAdmin(opBudi), found.GetId())
		if err != nil {
			t.Fatalf("approve the found: %v", err)
		}

		imCount(t, "yesterday still shows lost 2", imLostOn(t, f, role, dayOf(1)).GetLostCount(), 2)
	})
}

// ═════ restock ═════════════════════════════════════════════════════════════════════════════════════════════════

// imRestocks is a restock fixture: newOctBook's seller (Selling 1) raising restocks of Product 1 into its warehouse
// (Warehouse 1), each step `daysBack` days ago through the stock transaction's clock.
type imRestocks struct {
	*octBook
}

func imRestockBook(t *testing.T) *imRestocks {
	t.Helper()

	return &imRestocks{newOctBook(t)}
}

func (b *imRestocks) create(t *testing.T, daysBack int, count int64) *inventoryv1.RestockRequest {
	t.Helper()

	res, err := b.svc.RestockRequestCreate(on(ctxUser(1), daysBack), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: octSeller, WarehouseId: octPusat, FinanceAccountId: octAccount, Items: octItems([]octLine{{imProduct1, count}}),
	}))
	if err != nil {
		t.Fatalf("create %d days ago: %v", daysBack, err)
	}

	return res.Msg.GetRequest()
}

func (b *imRestocks) step(t *testing.T, what string, err error) {
	t.Helper()

	if err != nil {
		t.Fatalf("%s: %v", what, err)
	}
}

func (b *imRestocks) restockToday(t *testing.T, role role_basev1.Role) *inventoryv1.InventoryRestockMetric {
	t.Helper()

	return imServe(t, b.svc, octSeller, octPusat, role).today(t, restockMetricID).GetRestockByDay().GetItems()[dayOf(0)]
}

// 9 — selling:all (group daily, restock; restock of 10 units created today · Product 1 Rp 10.000 a unit), call
// MetricData → ordered 10 with its value.
func TestInventoryMetricAcceptance_9_OrderedOnTheCreateDay(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		b.create(t, 0, 10)

		row := b.restockToday(t, role)
		imCount(t, "ordered 10", row.GetOrderedCount(), 10)
		imMoney(t, "ordered 10 with its value", row.OrderedValue, 100_000)
	})
}

// 10 — selling:all (2 units removed from a restock today · Rp 10.000 a unit), call MetricData → ordered −2 with its
// value. The restock of 10 was raised two days ago; today's edit takes it to 8.
func TestInventoryMetricAcceptance_10_AnEditRemovingUnits(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		r := b.create(t, 2, 10)

		_, err := b.svc.RestockRequestUpdate(on(ctxUser(1), 0), connect.NewRequest(&inventoryv1.RestockRequestUpdateRequest{
			TeamId: octSeller, RequestId: r.GetId(), WarehouseId: octPusat, FinanceAccountId: octAccount,
			Items: octItems([]octLine{{imProduct1, 8}}),
		}))
		b.step(t, "edit 10 → 8 today", err)

		row := b.restockToday(t, role)
		imCount(t, "ordered −2", row.GetOrderedCount(), -2)
		imMoney(t, "ordered −2 with its value", row.OrderedValue, -20_000)
	})
}

// 11 — selling:all warehouse:all (restock with COD Rp 15.000 accepted today), call MetricData → COD Rp 15.000 (the
// warehouse reads the COD it paid). Raised two days ago, accepted today, every unit good.
func TestInventoryMetricAcceptance_11_TheCODOnTheAcceptDay(t *testing.T) {
	imEachRole(t, imEveryone, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		r := b.create(t, 2, 10)

		_, err := b.svc.RestockRequestAccept(on(ctxUser(7), 0), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
			TeamId: octPusat, RequestId: r.GetId(), WarehouseAdditionalCost: 15_000, WarehouseAdditionalCostNote: "ongkir cod",
			Lines: []*inventoryv1.RestockRequestReceivedLine{{
				ItemId: r.GetItems()[0].GetId(), ReceivedCount: 10, Placements: placedOn(b.rack, 10),
			}},
		}))
		b.step(t, "accept today with COD", err)

		cod := b.restockToday(t, role).GetCodAmount()
		imMoney(t, "COD Rp 15.000", &cod, 15_000)
	})
}

// 12 — selling:all (restock of 10 units marked lost today · Rp 10.000 a unit), call MetricData → lost 10 with its
// value. Raised two days ago.
func TestInventoryMetricAcceptance_12_ARestockMarkedLost(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		r := b.create(t, 2, 10)

		_, err := b.svc.RestockRequestMarkLost(on(ctxUser(1), 0), connect.NewRequest(&inventoryv1.RestockRequestMarkLostRequest{
			TeamId: octSeller, RequestId: r.GetId(),
		}))
		b.step(t, "mark lost today", err)

		row := b.restockToday(t, role)
		imCount(t, "lost 10", row.GetLostCount(), 10)
		imMoney(t, "lost 10 with its value", row.LostValue, 100_000)
	})
}

// 13 — selling:all (restock of 10 units cancelled today · Rp 10.000 a unit), call MetricData → ordered −10 with its
// value. Raised two days ago; the cancel takes its ordered back on its own day.
func TestInventoryMetricAcceptance_13_ACancelTakesOrderedBack(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		r := b.create(t, 2, 10)

		_, err := b.svc.RestockRequestCancel(on(ctxUser(1), 0), connect.NewRequest(&inventoryv1.RestockRequestCancelRequest{
			TeamId: octSeller, RequestId: r.GetId(),
		}))
		b.step(t, "cancel today", err)

		row := b.restockToday(t, role)
		imCount(t, "ordered −10", row.GetOrderedCount(), -10)
		imMoney(t, "ordered −10 with its value", row.OrderedValue, -100_000)
	})
}

// 14 — selling:all (lost restock of 10 units arrives today · Rp 10.000 a unit), call MetricData → lost −10 with its
// value. Raised three days ago, marked lost two days ago, signed for at the warehouse today.
func TestInventoryMetricAcceptance_14_ALostRestockArrives(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		r := b.create(t, 3, 10)

		_, err := b.svc.RestockRequestMarkLost(on(ctxUser(1), 2), connect.NewRequest(&inventoryv1.RestockRequestMarkLostRequest{
			TeamId: octSeller, RequestId: r.GetId(),
		}))
		b.step(t, "mark lost two days ago", err)

		_, err = b.svc.RestockRequestArrive(on(ctxUser(7), 0), connect.NewRequest(&inventoryv1.RestockRequestArriveRequest{
			TeamId: octPusat, RequestId: r.GetId(),
		}))
		b.step(t, "arrives today", err)

		row := b.restockToday(t, role)
		imCount(t, "lost −10", row.GetLostCount(), -10)
		imMoney(t, "lost −10 with its value", row.LostValue, -100_000)
	})
}
