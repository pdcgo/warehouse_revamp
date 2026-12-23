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

// THE INVENTORY METRICS' `unittest` ACCEPTANCE GIVENS — docs/acceptances/analytic/inventory_metric.md 3–20, one test per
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
// MetricData → transfer out created 5, transfer in accepted 3 (reworded with warehouse-transfer-is-the-owners-sixteen-
// fields: in transit left for Ongoing Stock). Today Selling 1 sends 3 units of its own from Warehouse 1 (A) to B, which
// accepts all 3, and 2 more that are still on the road.
func TestInventoryMetricAcceptance_3_TransferOutCreatedInAccepted(t *testing.T) {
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

		imCount(t, "transfer out created 5", row.GetSentCount(), 5)
		imCount(t, "transfer in accepted 3", row.GetReceivedCount(), 3)
	})
}

// ═════ warehouse transfer — the owner's sixteen fields (35–41) ═══════════════════════════════════════════════════════

// imTransferStocked is the transfer fixture's two warehouses with the seed's Product 1: Selling 1 (Melati) holds 10 at
// Rp 10.000 a unit on Rak A in Warehouse 1 (A, Gudang 5); Warehouse 2 is B (Gudang 6), its Rak B1 empty.
func imTransferStocked(t *testing.T) *wtFixture {
	t.Helper()

	facts := wtFacts()
	facts[imProduct1.id] = inventory_v1.ProductFact{TeamID: otMelati, ProductCode: "P-001", Name: imProduct1.name}

	f := &wtFixture{sent: &sentEvents{}}
	f.db = san_testdb.DB(t)
	f.svc = inventory_v1.NewService(f.db, nil, nil, nil, f.sent.send, facts, nil, nil, nil, nil)

	f.rakA = newRack(t, f.svc, wtA, "rak-a")
	f.rakB1 = newRack(t, f.svc, wtB, "rak-b1")

	otRestock(t, f.svc, otMelati, imProduct1.id, 10, 100_000, []*inventoryv1.RestockPlacement{{PlacementId: f.rakA, Quantity: 10}})

	return f
}

// imTransferOn creates a transfer of `count` Product 1 from Warehouse 1 to Warehouse 2, `daysBack` days ago.
func imTransferOn(t *testing.T, f *wtFixture, daysBack int, count int64) *inventoryv1.WarehouseTransfer {
	t.Helper()

	res, err := f.svc.WarehouseTransferCreate(on(ctxUser(wtSeller), daysBack), connect.NewRequest(&inventoryv1.WarehouseTransferCreateRequest{
		TeamId: otMelati, FromWarehouseId: wtA, ToWarehouseId: wtB, Lines: []*inventoryv1.WarehouseTransferLine{wtLine(imProduct1.id, count)},
	}))
	if err != nil {
		t.Fatalf("create %d days ago: %v", daysBack, err)
	}

	return res.Msg.GetTransfer()
}

// imAcceptToday ships the transfer and accepts it at Warehouse 2 today: `arrived` in the box, `broken` of them broken.
func imAcceptToday(t *testing.T, f *wtFixture, tr *inventoryv1.WarehouseTransfer, arrived, broken int64) {
	t.Helper()

	f.ship(t, tr.GetId())

	_, err := f.accept(tr.GetId(), 0, "", counted(itemOf(t, tr, imProduct1.id), arrived, broken, f.rakB1))
	if err != nil {
		t.Fatalf("Warehouse 2 accepts: %v", err)
	}
}

// imLastMonday is how many days ago the Monday before today was — never today itself.
func imLastMonday() int {
	back := (int(daysAgo(0).Weekday()) + 6) % 7
	if back == 0 {
		back = 7
	}

	return back
}

// imByWarehouse is today's Warehouse Transfer by warehouse, Warehouse 1 and Warehouse 2, as the reader reads it.
func imByWarehouse(t *testing.T, r *imReader) map[uint64]*inventoryv1.InventoryTransferMetric {
	t.Helper()

	return r.read(t, transferMetricID, analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE, ids(wtA, wtB),
		windowOf(dayOf(3), dayOf(0))).GetTransferById().GetItems()
}

// 35 — selling:all (group warehouse, warehouse transfer; 5 Product 1 from Warehouse 1 to Warehouse 2, created today,
// Rp 10.000 a unit), call MetricData → Warehouse 1 row: transfer out created count 5, amount Rp 50.000, transaction 1 ·
// Warehouse 2 row: transfer in created count 5, amount Rp 50.000, transaction 1.
func TestInventoryMetricAcceptance_35_TransferCreatedOnBothSides(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		f := imTransferStocked(t)
		imTransferOn(t, f, 0, 5)

		rows := imByWarehouse(t, imServe(t, f.svc, otMelati, wtA, role))

		imCount(t, "Warehouse 1 row: transfer out created count 5", rows[wtA].GetSentCount(), 5)
		imMoney(t, "Warehouse 1 row: transfer out created amount Rp 50.000", rows[wtA].SentValue, 50_000)
		imCount(t, "Warehouse 1 row: transfer out created transaction 1", rows[wtA].GetSentTransactionCount(), 1)

		imCount(t, "Warehouse 2 row: transfer in created count 5", rows[wtB].GetInCreatedCount(), 5)
		imMoney(t, "Warehouse 2 row: transfer in created amount Rp 50.000", rows[wtB].InCreatedValue, 50_000)
		imCount(t, "Warehouse 2 row: transfer in created transaction 1", rows[wtB].GetInCreatedTransactionCount(), 1)
	})
}

// 36 — selling:all (group warehouse, warehouse transfer; 5 Product 1 from Warehouse 1 to Warehouse 2, accepted at
// Warehouse 2 today, 4 good, 1 broken, Rp 10.000 a unit), call MetricData → Warehouse 2 row: transfer in accepted count
// 4, amount Rp 40.000, transaction 1 · Warehouse 1 row: transfer out accepted count 4, amount Rp 40.000, transaction 1 ·
// Warehouse 2 row: broken count 1, broken amount Rp 10.000.
func TestInventoryMetricAcceptance_36_TransferAcceptedOnBothSidesBrokenAtTheReceiver(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		f := imTransferStocked(t)
		imAcceptToday(t, f, imTransferOn(t, f, 0, 5), 5, 1)

		rows := imByWarehouse(t, imServe(t, f.svc, otMelati, wtA, role))

		imCount(t, "Warehouse 2 row: transfer in accepted count 4", rows[wtB].GetReceivedCount(), 4)
		imMoney(t, "Warehouse 2 row: transfer in accepted amount Rp 40.000", rows[wtB].ReceivedValue, 40_000)
		imCount(t, "Warehouse 2 row: transfer in accepted transaction 1", rows[wtB].GetReceivedTransactionCount(), 1)

		imCount(t, "Warehouse 1 row: transfer out accepted count 4", rows[wtA].GetOutAcceptedCount(), 4)
		imMoney(t, "Warehouse 1 row: transfer out accepted amount Rp 40.000", rows[wtA].OutAcceptedValue, 40_000)
		imCount(t, "Warehouse 1 row: transfer out accepted transaction 1", rows[wtA].GetOutAcceptedTransactionCount(), 1)

		imCount(t, "Warehouse 2 row: broken count 1", rows[wtB].GetBrokenCount(), 1)
		imMoney(t, "Warehouse 2 row: broken amount Rp 10.000", rows[wtB].BrokenValue, 10_000)

		// The door is the receiver's alone.
		imCount(t, "Warehouse 1 row: no broken", rows[wtA].GetBrokenCount(), 0)
	})
}

// 37 — selling:all (group daily, warehouse transfer; 5 Product 1 accepted today, 1 missing, Rp 10.000 a unit), call
// MetricData → missing count 1, missing amount Rp 10.000.
func TestInventoryMetricAcceptance_37_TransferMissingOnTheAcceptDay(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		f := imTransferStocked(t)
		imAcceptToday(t, f, imTransferOn(t, f, 0, 5), 4, 0)

		row := imServe(t, f.svc, otMelati, wtA, role).today(t, transferMetricID).GetTransferByDay().GetItems()[dayOf(0)]

		imCount(t, "missing count 1", row.GetMissingCount(), 1)
		imMoney(t, "missing amount Rp 10.000", row.MissingValue, 10_000)
	})
}

// 38 — selling:all (group daily, warehouse transfer; 5 Product 1 created on Monday, cancelled today), call MetricData →
// today's transfer out created count −5, transaction −1 · today's transfer in created count −5, transaction −1 (the
// owner's A: a cancel takes created back on its day).
func TestInventoryMetricAcceptance_38_TransferCancelTakesCreatedBack(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		f := imTransferStocked(t)
		tr := imTransferOn(t, f, imLastMonday(), 5)

		_, err := f.svc.WarehouseTransferCancel(ctxUser(wtSeller), connect.NewRequest(&inventoryv1.WarehouseTransferCancelRequest{
			TeamId: otMelati, TransferId: tr.GetId(),
		}))
		if err != nil {
			t.Fatalf("cancel today: %v", err)
		}

		row := imServe(t, f.svc, otMelati, wtA, role).today(t, transferMetricID).GetTransferByDay().GetItems()[dayOf(0)]

		imCount(t, "today's transfer out created count −5", row.GetSentCount(), -5)
		imCount(t, "today's transfer out created transaction −1", row.GetSentTransactionCount(), -1)
		imCount(t, "today's transfer in created count −5", row.GetInCreatedCount(), -5)
		imCount(t, "today's transfer in created transaction −1", row.GetInCreatedTransactionCount(), -1)
	})
}

// 39 — selling:all (group daily, warehouse transfer; 5 Product 1 created today), call MetricData → transfer out created
// count 5, equal to transfer in created count 5.
func TestInventoryMetricAcceptance_39_TransferOutCreatedEqualsInCreated(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		f := imTransferStocked(t)
		imTransferOn(t, f, 0, 5)

		row := imServe(t, f.svc, otMelati, wtA, role).today(t, transferMetricID).GetTransferByDay().GetItems()[dayOf(0)]

		imCount(t, "transfer out created count 5", row.GetSentCount(), 5)
		imCount(t, "equal to transfer in created count 5", row.GetInCreatedCount(), row.GetSentCount())
	})
}

// 40 — selling:all (group daily, warehouse transfer; 5 Product 1 created on Monday, marked lost today), call MetricData
// → no field moves today (a lost transfer is in no field).
func TestInventoryMetricAcceptance_40_TransferLostMovesNoField(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		f := imTransferStocked(t)
		tr := imTransferOn(t, f, imLastMonday(), 5)
		f.ship(t, tr.GetId())

		_, err := markTransferLost(f, otMelati, tr.GetId())
		if err != nil {
			t.Fatalf("mark lost today: %v", err)
		}

		row := imServe(t, f.svc, otMelati, wtA, role).today(t, transferMetricID).GetTransferByDay().GetItems()[dayOf(0)]

		if got := transferGot(row); got != (transferWant{}) {
			t.Errorf("no field moves today: %+v", got)
		}
	})
}

// 41 — warehouse:all (group warehouse, warehouse transfer; 5 Product 1 from Warehouse 1 to Warehouse 2, created and
// accepted today), call MetricData → counts and transactions given · no amount given. Each warehouse reads its own side.
func TestInventoryMetricAcceptance_41_AWarehouseReadsCountsAndTransactions(t *testing.T) {
	imEachRole(t, imWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		f := imTransferStocked(t)
		imAcceptToday(t, f, imTransferOn(t, f, 0, 5), 5, 0)

		sender := imByWarehouse(t, imServe(t, f.svc, otMelati, wtA, role))[wtA]

		imCount(t, "Warehouse 1: transfer out created count given", sender.GetSentCount(), 5)
		imCount(t, "Warehouse 1: transfer out created transaction given", sender.GetSentTransactionCount(), 1)
		imCount(t, "Warehouse 1: transfer out accepted count given", sender.GetOutAcceptedCount(), 5)
		imCount(t, "Warehouse 1: transfer out accepted transaction given", sender.GetOutAcceptedTransactionCount(), 1)

		receiver := imByWarehouse(t, imServe(t, f.svc, otMelati, wtB, role))[wtB]

		imCount(t, "Warehouse 2: transfer in created count given", receiver.GetInCreatedCount(), 5)
		imCount(t, "Warehouse 2: transfer in created transaction given", receiver.GetInCreatedTransactionCount(), 1)
		imCount(t, "Warehouse 2: transfer in accepted count given", receiver.GetReceivedCount(), 5)
		imCount(t, "Warehouse 2: transfer in accepted transaction given", receiver.GetReceivedTransactionCount(), 1)

		for name, row := range map[string]*inventoryv1.InventoryTransferMetric{"Warehouse 1": sender, "Warehouse 2": receiver} {
			if row.SentValue != nil || row.InCreatedValue != nil || row.OutAcceptedValue != nil || row.ReceivedValue != nil ||
				row.MissingValue != nil || row.BrokenValue != nil {
				t.Errorf("%s: no amount given — %+v", name, row)
			}
		}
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

// 4 — selling:all (return stock; return of 3 units · 2 back on the shelf · 1 broken), call MetricData → accepted count 2
// (back_count, its proto name kept) · broken 1. Today the return warehouse takes back the 3 Kaos Hitam Selling 1's order
// took.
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

	return b.createShipped(t, daysBack, count, 0)
}

// createShipped is a restock of `count` × Product 1 whose team paid `shipping` for it.
func (b *imRestocks) createShipped(t *testing.T, daysBack int, count int64, shipping float64) *inventoryv1.RestockRequest {
	t.Helper()

	res, err := b.svc.RestockRequestCreate(on(ctxUser(1), daysBack), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: octSeller, WarehouseId: octPusat, FinanceAccountId: octAccount, ShipmentCost: shipping,
		Items: octItems([]octLine{{imProduct1, count}}),
	}))
	if err != nil {
		t.Fatalf("create %d days ago: %v", daysBack, err)
	}

	return res.Msg.GetRequest()
}

func (b *imRestocks) cancel(t *testing.T, daysBack int, r *inventoryv1.RestockRequest) {
	t.Helper()

	_, err := b.svc.RestockRequestCancel(on(ctxUser(1), daysBack), connect.NewRequest(&inventoryv1.RestockRequestCancelRequest{
		TeamId: octSeller, RequestId: r.GetId(),
	}))
	b.step(t, fmt.Sprintf("cancel %d days ago", daysBack), err)
}

// accept counts the restock's one line in at the door `daysBack` days ago: `received` in the box, `broken` of them
// broken — the good ones on the fixture's rack.
func (b *imRestocks) accept(t *testing.T, daysBack int, r *inventoryv1.RestockRequest, received, broken int64) {
	t.Helper()

	line := &inventoryv1.RestockRequestReceivedLine{ItemId: r.GetItems()[0].GetId(), ReceivedCount: received, BrokenCount: broken}
	if good := received - broken; good > 0 {
		line.Placements = placedOn(b.rack, good)
	}

	_, err := b.svc.RestockRequestAccept(on(ctxUser(7), daysBack), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
		TeamId: octPusat, RequestId: r.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{line},
	}))
	b.step(t, fmt.Sprintf("accept %d days ago", daysBack), err)
}

func (b *imRestocks) step(t *testing.T, what string, err error) {
	t.Helper()

	if err != nil {
		t.Fatalf("%s: %v", what, err)
	}
}

func (b *imRestocks) restockToday(t *testing.T, role role_basev1.Role) *inventoryv1.InventoryRestockMetric {
	t.Helper()

	return b.restockOn(t, role, 0)
}

// restockOn is the role's daily Restock row `daysBack` days ago (within the last few days' window).
func (b *imRestocks) restockOn(t *testing.T, role role_basev1.Role, daysBack int) *inventoryv1.InventoryRestockMetric {
	t.Helper()

	return imServe(t, b.svc, octSeller, octPusat, role).
		read(t, restockMetricID, analytic_basev1.GroupType_GROUP_TYPE_DAILY, dayKeys(dayOf(daysBack)), windowOf(dayOf(3), dayOf(0))).
		GetRestockByDay().GetItems()[dayOf(daysBack)]
}

// imNoRestockField says a Restock row is in no field: every count 0, every amount 0 or unset.
func imNoRestockField(t *testing.T, then string, m *inventoryv1.InventoryRestockMetric) {
	t.Helper()

	msg := m.ProtoReflect()
	fields := msg.Descriptor().Fields()

	for i := range fields.Len() {
		fd := fields.Get(i)
		if !msg.Has(fd) {
			continue
		}

		v := msg.Get(fd)

		var zero bool
		if fd.Kind() == protoreflect.DoubleKind {
			zero = san_money.Equal(v.Float(), 0)
		} else {
			zero = v.Int() == 0
		}

		if !zero {
			t.Errorf("%s: %s = %v — want nothing in any field", then, fd.Name(), v)
		}
	}
}

// 9 — selling:all (group daily, restock; restock of 10 units created today · Product 1 Rp 10.000 a unit), call
// MetricData → created 10 with its value (`ordered_count` / `ordered_value` read CREATED).
func TestInventoryMetricAcceptance_9_CreatedOnTheCreateDay(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		b.create(t, 0, 10)

		row := b.restockToday(t, role)
		imCount(t, "created 10", row.GetOrderedCount(), 10)
		imMoney(t, "created 10 with its value", row.OrderedValue, 100_000)
	})
}

// 10 — selling:all (2 units removed from a restock today · Rp 10.000 a unit), call MetricData → created −2 with its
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
		imCount(t, "created −2", row.GetOrderedCount(), -2)
		imMoney(t, "created −2 with its value", row.OrderedValue, -20_000)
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

// 12 — ⛔ replaced by the-restock-metric-is-the-owners-fourteen-fields: a lost restock is in no Restock field. Raised two
// days ago, marked lost today: today's row is in no field, and the create day keeps its 10.
func TestInventoryMetricAcceptance_12_ALostRestockIsInNoField(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		r := b.create(t, 2, 10)

		_, err := b.svc.RestockRequestMarkLost(on(ctxUser(1), 0), connect.NewRequest(&inventoryv1.RestockRequestMarkLostRequest{
			TeamId: octSeller, RequestId: r.GetId(),
		}))
		b.step(t, "mark lost today", err)

		imNoRestockField(t, "the lost day", b.restockToday(t, role))
		imCount(t, "the create day keeps its 10", b.restockOn(t, role, 2).GetOrderedCount(), 10)
	})
}

// 13 — ⛔ replaced by the-restock-metric-is-the-owners-fourteen-fields: created keeps its 10; the cancel is counted in
// the cancel fields (given 16). Raised two days ago, cancelled today: today takes nothing back from created.
func TestInventoryMetricAcceptance_13_ACancelLeavesCreated(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		r := b.create(t, 2, 10)
		b.cancel(t, 0, r)

		today := b.restockToday(t, role)
		imCount(t, "nothing taken back from created today", today.GetOrderedCount(), 0)
		imMoney(t, "nothing taken back from created today", today.OrderedValue, 0)
		imCount(t, "the cancel in the cancel fields", today.GetCancelCount(), 10)
		imCount(t, "created keeps its 10", b.restockOn(t, role, 2).GetOrderedCount(), 10)
	})
}

// 14 — ⛔ replaced by the-restock-metric-is-the-owners-fourteen-fields: nothing to take back — no lost field remains.
// Raised three days ago, marked lost two days ago, signed for at the warehouse today: today is in no field.
func TestInventoryMetricAcceptance_14_ALostRestockArrivesTakesNothingBack(t *testing.T) {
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

		imNoRestockField(t, "the day it turned up", b.restockToday(t, role))
		imNoRestockField(t, "the lost day", b.restockOn(t, role, 2))
	})
}

// 16 — selling:all (restock of 10 units created on Monday, cancelled today · Rp 10.000 a unit), call MetricData →
// cancel count 10, cancel amount Rp 100.000 · cancel transaction 1 · Monday's created count still 10. "Monday" is two
// days ago (the window's own day; the weekday is not the point).
func TestInventoryMetricAcceptance_16_ACancelOnItsOwnDay(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		r := b.create(t, 2, 10)
		b.cancel(t, 0, r)

		today := b.restockToday(t, role)
		imCount(t, "cancel count 10", today.GetCancelCount(), 10)
		imMoney(t, "cancel amount Rp 100.000", today.CancelValue, 100_000)
		imCount(t, "cancel transaction 1", today.GetCancelTransactionCount(), 1)

		monday := b.restockOn(t, role, 2)
		imCount(t, "Monday's created count still 10", monday.GetOrderedCount(), 10)
		imCount(t, "Monday's created transaction still 1", monday.GetCreatedTransactionCount(), 1)
	})
}

// 17 — selling:all (2 restocks created today), call MetricData → created transaction 2.
func TestInventoryMetricAcceptance_17_TwoRestocksCreated(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		b.create(t, 0, 10)
		b.create(t, 0, 4)

		imCount(t, "created transaction 2", b.restockToday(t, role).GetCreatedTransactionCount(), 2)
	})
}

// 18 — selling:all (restock accepted today: 8 good · 1 broken · 1 missing · Rp 10.000 a unit), call MetricData →
// accepted transaction 1 · broken count 1, broken amount Rp 10.000 · missing count 1, missing amount Rp 10.000. Raised
// two days ago with 10 units; 9 in the box, 1 of them broken.
func TestInventoryMetricAcceptance_18_TheAcceptsTransactionAndItsDoor(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		r := b.create(t, 2, 10)
		b.accept(t, 0, r, 9, 1)

		row := b.restockToday(t, role)
		imCount(t, "accepted transaction 1", row.GetAcceptedTransactionCount(), 1)
		imCount(t, "accepted 8", row.GetAcceptedCount(), 8)
		imCount(t, "broken count 1", row.GetBrokenCount(), 1)
		imMoney(t, "broken amount Rp 10.000", row.BrokenValue, 10_000)
		imCount(t, "missing count 1", row.GetMissingCount(), 1)
		imMoney(t, "missing amount Rp 10.000", row.MissingValue, 10_000)
	})
}

// 19 — warehouse:all (one restock created today, another cancelled today), call MetricData → created transaction 1,
// cancel transaction 1 · no created or cancel amount given. The cancelled one was raised two days ago.
func TestInventoryMetricAcceptance_19_AWarehouseReadsTheTransactions(t *testing.T) {
	imEachRole(t, imWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		b.create(t, 0, 10)
		b.cancel(t, 0, b.create(t, 2, 5))

		row := b.restockToday(t, role)
		imCount(t, "created transaction 1", row.GetCreatedTransactionCount(), 1)
		imCount(t, "cancel transaction 1", row.GetCancelTransactionCount(), 1)

		if row.OrderedValue != nil || row.CancelValue != nil {
			t.Errorf("a warehouse was given an amount: created %v, cancel %v — want neither", row.OrderedValue, row.CancelValue)
		}
	})
}

// 20 — selling:all (restock of 10 units, Rp 100.000 + shipping Rp 10.000; 1 broken at the accept today), call
// MetricData → broken amount Rp 11.000, the shipping share included. Raised two days ago; all 10 in the box.
func TestInventoryMetricAcceptance_20_TheBrokenAmountCarriesTheShipping(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := imRestockBook(t)
		r := b.createShipped(t, 2, 10, 10_000)
		b.accept(t, 0, r, 10, 1)

		imMoney(t, "broken amount Rp 11.000", b.restockToday(t, role).BrokenValue, 11_000)
	})
}
