package selling_v1_test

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
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE ORDER METRICS' `unittest` ACCEPTANCE GIVENS — docs/acceptances/analytic/order_metric.md 1–5, 7, 9–15, one test
// per id (TestOrderMetricAcceptance_<id>_…), one subtest per role the given names (`selling:all` = the selling owner,
// admin and CS; `warehouse:all` = the warehouse owner, admin and staff), each from the file's `## seed` in a database of
// its own (the-cheapest-test-proves-a-then: selling folds its OWN order events, so a `unittest`).
//
// The WHEN is called as the app serves it: selling_service's register behind the validator and the REAL access
// interceptor, the caller's role resolved for their own team — so a role's run proves OrderAnalyticService/MetricData's
// request_policy lets it in as well as the read's answer. The case's act is made as this package's other metric tests
// make it: the order placed through OrderCreate and its moves through OrderStatusChange (their published events folded
// by the REAL fold handler), the return and loss moves and the return's arrival as the events the producer publishes.
// Every act happens now, so every figure sits on today's Jakarta row.

// THE SEED: Selling 1 (owner, admin, CS; Shop 1, Shop 2) ships from Warehouse 1 (owner, admin, staff). Selling 1 is
// team 2 and Warehouse 1 the fixture warehouse, as every order fixture of this package names them.
const (
	omSelling1   uint64 = 2
	omWarehouse1        = testWarehouse

	// omCreator is the person who types the case's order in; omCrew moves it.
	omCreator uint64 = 7
	omCrew    uint64 = 55

	omMetricMoves = "metrics/orders/moves"
)

var (
	omSellingAll   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	omWarehouseAll = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}
	omEveryone     = slices.Concat(omSellingAll, omWarehouseAll)
)

func omTeamOf(role role_basev1.Role) uint64 {
	if slices.Contains(omWarehouseAll, role) {
		return omWarehouse1
	}

	return omSelling1
}

func omPerson(role role_basev1.Role) uint64 {
	return 9_196_920 + uint64(role)
}

// omRoles is the access interceptor's role lookup over the seed: each person holds their one role in their own team.
type omRoles struct{}

func (omRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range omEveryone {
		if omPerson(role) == user && omTeamOf(role) == team {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (omRoles) Invalidate(context.Context, uint64) error { return nil }

// omWorld is one role's run: the seed in its own database, the app's handler chain, and that role's bearer.
type omWorld struct {
	svc      *selling_v1.Service
	analytic *selling_v1.Analytic
	rec      *moveRecorder
	client   sellingv1connect.OrderAnalyticServiceClient
	token    string
	role     role_basev1.Role
	shop1    uint64
}

func omSeed(t *testing.T, role role_basev1.Role) *omWorld {
	t.Helper()

	db := san_testdb.DB(t)
	rec := &moveRecorder{}
	// The case's order: goods costing Rp 80.000 (2 × Rp 30.000 + Rp 20.000) at no warehouse fee — total cost Rp 80.000.
	picker := &fakePicker{costs: map[uint64]float64{1: 30_000, 2: 20_000}}
	svc := selling_v1.NewService(db, picker, rec.send, &fakeCatalog{}, &fakeCredit{}, everyoneMayWrite{}, nil,
		&fakeFees{percent: 0}, nil, nil, nil)
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{omWarehouse1: true})

	w := &omWorld{svc: svc, analytic: analytic, rec: rec, role: role}
	w.shop1 = insertShop(t, db, omSelling1, "Shop 1", "SHOP-1", "shopee")
	insertShop(t, db, omSelling1, "Shop 2", "SHOP-2", "tokopedia")

	signer := san_auth.NewSigner("order-metric-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, omRoles{}))

	mux := http.NewServeMux()
	selling_service.NewRegister(mux, svc, analytic, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.client = sellingv1connect.NewOrderAnalyticServiceClient(server.Client(), server.URL)

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   omPerson(role),
		Username:     fmt.Sprintf("seed-%d", omPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	w.token = token

	return w
}

// omEachRole runs a given once per role it names, each from a fresh seed — after checking MetricData's request_policy
// admits that role (a named role it refuses is an app bug).
func omEachRole(t *testing.T, roles []role_basev1.Role, given func(t *testing.T, w *omWorld)) {
	t.Helper()

	name := protoreflect.FullName("warehouse.selling.v1.MetricDataRequest")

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

			given(t, omSeed(t, role))
		})
	}
}

// ── the case's acts ─────────────────────────────────────────────────────────────────────────────────────────────────

// placed is the case's one order today in Shop 1, shipped from Warehouse 1: total cost Rp 80.000, MP Rp 120.000 — made
// through OrderCreate, its OrderPlaced folded.
func (w *omWorld) placed(t *testing.T) uint64 {
	t.Helper()

	req := feeOrderReq(w.shop1)
	req.PlatformTotal = 120_000

	created, err := w.svc.OrderCreate(asUser(omCreator), connect.NewRequest(req))
	if err != nil {
		t.Fatalf("OrderCreate: %v", err)
	}

	w.foldRecorded(t)

	return created.Msg.GetOrder().GetId()
}

// foldRecorded hands every event the acts published since the last call to the REAL fold handler.
func (w *omWorld) foldRecorded(t *testing.T) {
	t.Helper()

	w.rec.mu.Lock()
	events := w.rec.events
	w.rec.events = nil
	w.rec.mu.Unlock()

	for _, event := range events {
		foldEvent(t, w.analytic, event)
	}
}

// moves takes the order through OrderStatusChange, step by step (the warehouse's steps as Warehouse 1, the rest as
// Selling 1), then folds what each move published.
func (w *omWorld) moves(t *testing.T, order uint64, steps ...sellingv1.OrderStatus) {
	t.Helper()

	for _, to := range steps {
		team := omSelling1
		note := ""

		switch to {
		case sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, sellingv1.OrderStatus_ORDER_STATUS_PACKED,
			sellingv1.OrderStatus_ORDER_STATUS_SHIPPING:
			team = omWarehouse1
		case sellingv1.OrderStatus_ORDER_STATUS_PENDING:
			team = omWarehouse1
			note = "goods on no rack"
		}

		moveAs(t, w.svc, omCrew, team, order, to, note)
	}

	w.foldRecorded(t)
}

// event folds one event the producer publishes, now.
func (w *omWorld) event(t *testing.T, event *eventsv1.Event) {
	t.Helper()

	foldEvent(t, w.analytic, event)
}

// ── the read, as the role ───────────────────────────────────────────────────────────────────────────────────────────

// today is the metric's daily row for today (Jakarta), read as the role for its own team over today alone.
func (w *omWorld) today(t *testing.T, metricID string) (*sellingv1.MetricData, string) {
	t.Helper()

	day := todayInJakarta()

	req := connect.NewRequest(&sellingv1.MetricDataRequest{
		TeamId:  omTeamOf(w.role),
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
			DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: day, DateMax: day},
		}}},
		Keys:      &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Days{Days: &analytic_basev1.DayList{Days: []string{day}}}},
		MetricIds: []string{metricID},
	})
	req.Header().Set("Authorization", "Bearer "+w.token)

	res, err := w.client.MetricData(context.Background(), req)
	if err != nil {
		if connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", w.role, err)
		}

		t.Fatalf("%s: MetricData %s: %v", w.role, metricID, err)
	}

	return res.Msg.GetMetricDatas()[0], day
}

// omWithTotals is a money pair a selling then reads beside its count: the case's total cost and MP total.
func omWithTotals(t *testing.T, what string, total, mp *float64) {
	t.Helper()

	if total == nil || mp == nil || *total != 80_000 || *mp != 120_000 {
		t.Errorf("%s with its totals: total %v, MP %v — want Rp 80.000 and Rp 120.000", what, omMoney(total), omMoney(mp))
	}
}

func omMoney(v *float64) string {
	if v == nil {
		return "unset"
	}

	return fmt.Sprint(*v)
}

// ═════ the five order metrics ═══════════════════════════════════════════════════════════════════════════════════

// 1 — selling:all want to see statistics (group daily, orders created; 1 order today, total cost Rp 80.000, MP
// Rp 120.000), call MetricData → orders created 1 on today's row · total created Rp 80.000 · MP total Rp 120.000.
func TestOrderMetricAcceptance_1_OrdersCreatedWithItsTotals(t *testing.T) {
	omEachRole(t, omSellingAll, func(t *testing.T, w *omWorld) {
		w.placed(t)

		data, day := w.today(t, metricCreated)
		row := data.GetCreatedByDay().GetItems()[day]

		if row.GetCreatedCount() != 1 {
			t.Errorf("orders created 1 on today's row: %d", row.GetCreatedCount())
		}

		if row.CreatedTotal == nil || row.GetCreatedTotal() != 80_000 {
			t.Errorf("total created Rp 80.000: %s", omMoney(row.CreatedTotal))
		}

		if row.MpTotal == nil || row.GetMpTotal() != 120_000 {
			t.Errorf("MP total Rp 120.000: %s", omMoney(row.MpTotal))
		}
	})
}

// 2 — selling:all (1 order cancelled today, total cost Rp 80.000, MP Rp 120.000), call MetricData → orders cancelled 1
// with its totals. The order is cancelled through OrderCancel, its OrderCancelled folded.
func TestOrderMetricAcceptance_2_OrdersCancelledWithItsTotals(t *testing.T) {
	omEachRole(t, omSellingAll, func(t *testing.T, w *omWorld) {
		order := w.placed(t)

		_, err := w.svc.OrderCancel(asUser(omCreator), connect.NewRequest(&sellingv1.OrderCancelRequest{
			TeamId: omSelling1, OrderId: order,
		}))
		if err != nil {
			t.Fatalf("OrderCancel: %v", err)
		}

		w.foldRecorded(t)

		data, day := w.today(t, metricCancelled)
		row := data.GetCancelByDay().GetItems()[day]

		if row.GetCancelCount() != 1 {
			t.Errorf("orders cancelled 1: %d", row.GetCancelCount())
		}

		omWithTotals(t, "orders cancelled 1", row.CancelTotal, row.MpTotal)
	})
}

// 3 — selling:all (1 return made today, total cost Rp 80.000, MP Rp 120.000), call MetricData → returns created 1 with
// its totals. The return is the order's move into `return`, as OrderStatusChanged announces it.
func TestOrderMetricAcceptance_3_ReturnsCreatedWithItsTotals(t *testing.T) {
	omEachRole(t, omSellingAll, func(t *testing.T, w *omWorld) {
		order := w.placed(t)

		w.event(t, movedEvent(order, 9_196_301, "return", time.Now()))

		data, day := w.today(t, metricReturnCreated)
		row := data.GetReturnCreatedByDay().GetItems()[day]

		if row.GetReturnCreatedCount() != 1 {
			t.Errorf("returns created 1: %d", row.GetReturnCreatedCount())
		}

		omWithTotals(t, "returns created 1", row.ReturnCreatedTotal, row.ReturnCreatedMpTotal)
	})
}

// 4 — selling:all (1 return arrived today, total cost Rp 80.000, MP Rp 120.000), call MetricData → returns arrived 1
// with its totals. The arrival is the return accept's own event, OrderReturnAccepted.
func TestOrderMetricAcceptance_4_ReturnsArrivedWithItsTotals(t *testing.T) {
	omEachRole(t, omSellingAll, func(t *testing.T, w *omWorld) {
		order := w.placed(t)

		w.event(t, movedEvent(order, 9_196_401, "return", time.Now()))
		w.event(t, returnAcceptedEvent(order, time.Now()))

		data, day := w.today(t, metricReturnArrived)
		row := data.GetReturnArrivedByDay().GetItems()[day]

		if row.GetReturnArrivedCount() != 1 {
			t.Errorf("returns arrived 1: %d", row.GetReturnArrivedCount())
		}

		omWithTotals(t, "returns arrived 1", row.ReturnArrivedTotal, row.ReturnArrivedMpTotal)
	})
}

// 5 — selling:all (1 order marked lost today, total cost Rp 80.000, MP Rp 120.000), call MetricData → orders lost 1
// with its totals. The loss is the order's move into `lost`, as OrderStatusChanged announces it.
func TestOrderMetricAcceptance_5_OrdersLostWithItsTotals(t *testing.T) {
	omEachRole(t, omSellingAll, func(t *testing.T, w *omWorld) {
		order := w.placed(t)

		w.event(t, movedEvent(order, 9_196_501, "lost", time.Now()))

		data, day := w.today(t, metricLostCreated)
		row := data.GetLostCreatedByDay().GetItems()[day]

		if row.GetLostCreatedCount() != 1 {
			t.Errorf("orders lost 1: %d", row.GetLostCreatedCount())
		}

		omWithTotals(t, "orders lost 1", row.LostCreatedTotal, row.LostCreatedMpTotal)
	})
}

// 7 — warehouse:all (group daily, orders created; 1 order at Warehouse 1), call MetricData → orders created 1. (Its
// money left unset is the server half of the `frontend` test 6 — TestOrderMetricData_EachReaderReadsItsOwn.)
func TestOrderMetricAcceptance_7_AWarehouseReadsOrdersCreated(t *testing.T) {
	omEachRole(t, omWarehouseAll, func(t *testing.T, w *omWorld) {
		w.placed(t)

		data, day := w.today(t, metricCreated)

		if got := data.GetCreatedByDay().GetItems()[day].GetCreatedCount(); got != 1 {
			t.Errorf("orders created 1: %d", got)
		}
	})
}

// ═════ order status moves ═══════════════════════════════════════════════════════════════════════════════════════

// omMovedToday is a moves given: selling:all warehouse:all, the order taken through `steps` today; each role reads its
// own team's daily row, and `want` are the then's counts.
func omMovedToday(t *testing.T, want map[string]int64, steps ...sellingv1.OrderStatus) {
	t.Helper()

	omEachRole(t, omEveryone, func(t *testing.T, w *omWorld) {
		order := w.placed(t)
		w.moves(t, order, steps...)

		data, day := w.today(t, omMetricMoves)
		counts := moveCounts(data.GetMovesByDay().GetItems()[day])

		for field, n := range want {
			if counts[field] != n {
				t.Errorf("%s %d on today's row: %d (all: %v)", field, n, counts[field], counts)
			}
		}
	})
}

var (
	omConfirm  = sellingv1.OrderStatus_ORDER_STATUS_PROCESSED
	omPack     = sellingv1.OrderStatus_ORDER_STATUS_PACKED
	omHandOver = sellingv1.OrderStatus_ORDER_STATUS_SHIPPING
	omShip     = sellingv1.OrderStatus_ORDER_STATUS_SHIPPED
	omProblem  = sellingv1.OrderStatus_ORDER_STATUS_PROBLEM
	omComplete = sellingv1.OrderStatus_ORDER_STATUS_COMPLETED
	omBack     = sellingv1.OrderStatus_ORDER_STATUS_PENDING
)

// 9 — 1 order handed back to pending today → back to pending 1.
func TestOrderMetricAcceptance_9_BackToPending(t *testing.T) {
	omMovedToday(t, map[string]int64{"back_to_pending_count": 1}, omConfirm, omBack)
}

// 10 — 1 order picked today → picked 1 (Order status moves' `packed_count`: the move into packed).
func TestOrderMetricAcceptance_10_Picked(t *testing.T) {
	omMovedToday(t, map[string]int64{"packed_count": 1}, omConfirm, omPack)
}

// 11 — 1 order handed over today → handed over 1 (the move into shipping).
func TestOrderMetricAcceptance_11_HandedOver(t *testing.T) {
	omMovedToday(t, map[string]int64{"handed_over_count": 1}, omConfirm, omPack, omHandOver)
}

// 12 — 1 order marked shipped today → shipped 1.
func TestOrderMetricAcceptance_12_Shipped(t *testing.T) {
	omMovedToday(t, map[string]int64{"shipped_count": 1}, omConfirm, omPack, omHandOver, omShip)
}

// 13 — 1 order completed today → completed 1 (shipped → completed: no dispute resolved).
func TestOrderMetricAcceptance_13_Completed(t *testing.T) {
	omMovedToday(t, map[string]int64{"completed_count": 1, "disputes_resolved_count": 0},
		omConfirm, omPack, omHandOver, omShip, omComplete)
}

// 14 — 1 order marked problem today → problem 1.
func TestOrderMetricAcceptance_14_Problem(t *testing.T) {
	omMovedToday(t, map[string]int64{"problem_count": 1}, omConfirm, omPack, omHandOver, omShip, omProblem)
}

// 15 — 1 dispute resolved today (problem → completed) → completed 1 · disputes resolved 1.
func TestOrderMetricAcceptance_15_DisputeResolved(t *testing.T) {
	omMovedToday(t, map[string]int64{"completed_count": 1, "disputes_resolved_count": 1},
		omConfirm, omPack, omHandOver, omShip, omProblem, omComplete)
}
