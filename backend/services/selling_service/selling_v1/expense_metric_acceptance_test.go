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
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE WAREHOUSE FEE GIVEN OF docs/acceptances/analytic/expense_metric.md — id 6 (TestExpenseMetricAcceptance_6_…), one
// subtest per role it names (`selling:all` = the selling owner, admin and CS; `warehouse:all` = the warehouse owner,
// admin and staff), each from the file's `## seed` in a database of its own. The file's other `unittest` givens read
// ExpenseAnalyticService: expense_service/expense_v1/expense_metric_acceptance_test.go.
//
// The WHEN — `call API OrderAnalyticService/MetricData` (`metrics/warehouse_fee`) — is called as the app serves it:
// selling_service's register behind the validator and the REAL access interceptor, the caller's role resolved for their
// own team. The CASE is made as this package's metric tests make it: the orders placed through OrderCreate (each
// freezing its fee — the pricer answers Rp 10.000), one cancelled through OrderCancel, and the OrderPlaced /
// OrderCancelled they published handed to the REAL fold handler (selling folds its OWN events — no other service, so a
// `unittest`). Every act happens now, so every figure sits on today's Jakarta row.

// THE SEED: Selling 1 (owner, admin, CS; Shop 1, Shop 2) ships from Warehouse 1 (owner, admin, staff) — team 2 and the
// fixture warehouse, as every order fixture of this package names them.
const (
	emfSelling1   uint64 = 2
	emfWarehouse1        = testWarehouse

	// emfCreator types the case's orders in and cancels one.
	emfCreator uint64 = 7

	emfFee = 10_000.0
)

var (
	emfSellingAll   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	emfWarehouseAll = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}
)

// emfTeamOf is the seed team a role sits in.
func emfTeamOf(role role_basev1.Role) uint64 {
	if slices.Contains(emfWarehouseAll, role) {
		return emfWarehouse1
	}

	return emfSelling1
}

// emfPerson is the seed person holding a role — one per role.
func emfPerson(role role_basev1.Role) uint64 {
	return 9_620 + uint64(role)
}

// emfRoles is the access interceptor's role lookup over the seed: each person holds their one role in their own team.
type emfRoles struct{}

func (emfRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range slices.Concat(emfSellingAll, emfWarehouseAll) {
		if emfPerson(role) == user && emfTeamOf(role) == team {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (emfRoles) Invalidate(context.Context, uint64) error { return nil }

// emfFlatFee is warehouse_service's WarehouseFeeCalculate as the case states it: Rp 10.000 an order.
type emfFlatFee struct{}

func (emfFlatFee) Price(context.Context, uint64, uint64, float64) (float64, error) {
	return emfFee, nil
}

// emfWorld is one role's run: the seed in its own database, the app's handler chain, and that role's bearer.
type emfWorld struct {
	svc      *selling_v1.Service
	analytic *selling_v1.Analytic
	rec      *moveRecorder
	client   sellingv1connect.OrderAnalyticServiceClient
	token    string
	role     role_basev1.Role
	shop1    uint64
}

func emfSeed(t *testing.T, role role_basev1.Role) *emfWorld {
	t.Helper()

	db := san_testdb.DB(t)
	rec := &moveRecorder{}
	svc := selling_v1.NewService(db, knownCosts(), rec.send, &fakeCatalog{}, &fakeCredit{}, everyoneMayWrite{}, nil,
		emfFlatFee{}, nil, nil, nil)
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{emfWarehouse1: true})

	w := &emfWorld{svc: svc, analytic: analytic, rec: rec, role: role}
	w.shop1 = insertShop(t, db, emfSelling1, "Shop 1", "SHOP-1", "shopee")
	insertShop(t, db, emfSelling1, "Shop 2", "SHOP-2", "tokopedia")

	signer := san_auth.NewSigner("expense-metric-fee-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, emfRoles{}))

	mux := http.NewServeMux()
	selling_service.NewRegister(mux, svc, analytic, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.client = sellingv1connect.NewOrderAnalyticServiceClient(server.Client(), server.URL)

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   emfPerson(role),
		Username:     fmt.Sprintf("seed-%d", emfPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	w.token = token

	return w
}

// emfEachRole runs a given once per role it names, each from a fresh seed — after checking MetricData's request_policy
// admits that role (a named role it refuses is an app bug).
func emfEachRole(t *testing.T, roles []role_basev1.Role, given func(t *testing.T, w *emfWorld)) {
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

			given(t, emfSeed(t, role))
		})
	}
}

// ── the case's acts ─────────────────────────────────────────────────────────────────────────────────────────────────

// place is one order of Selling 1 in Shop 1 at Warehouse 1, made through OrderCreate — its fee frozen at Rp 10.000.
func (w *emfWorld) place(t *testing.T) uint64 {
	t.Helper()

	created, err := w.svc.OrderCreate(asUser(emfCreator), connect.NewRequest(feeOrderReq(w.shop1)))
	if err != nil {
		t.Fatalf("case: OrderCreate: %v", err)
	}

	if fee := created.Msg.GetOrder().GetWarehouseFee(); !san_money.Equal(fee, emfFee) {
		t.Fatalf("case: the order froze a fee of %v — want the case's Rp 10.000", fee)
	}

	return created.Msg.GetOrder().GetId()
}

// cancel is OrderCancel on a pending order, by the person who placed it.
func (w *emfWorld) cancel(t *testing.T, order uint64) {
	t.Helper()

	_, err := w.svc.OrderCancel(asUser(emfCreator), connect.NewRequest(&sellingv1.OrderCancelRequest{
		TeamId: emfSelling1, OrderId: order,
	}))
	if err != nil {
		t.Fatalf("case: OrderCancel %d: %v", order, err)
	}
}

// foldRecorded hands every event the acts published to the REAL fold handler.
func (w *emfWorld) foldRecorded(t *testing.T) {
	t.Helper()

	w.rec.mu.Lock()
	events := w.rec.events
	w.rec.events = nil
	w.rec.mu.Unlock()

	if len(events) == 0 {
		t.Fatalf("case: the acts published nothing to fold")
	}

	for _, event := range events {
		foldEvent(t, w.analytic, event)
	}
}

// ═════ statistics ════════════════════════════════════════════════════════════════════════════════════════════════

// 6 — selling:all warehouse:all want to see statistics (group: daily · add type: warehouse fee · 2 orders of Selling 1 at
// Warehouse 1 today, fee Rp 10.000 each · 1 cancelled), call OrderAnalyticService/MetricData → 1 fee transaction with
// its amount (a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-back-on-its-day; the warehouse reads the amount
// too, a-warehouse-sees-its-own-fee-amount). Each role reads its own team's today.
func TestExpenseMetricAcceptance_6_OneFeeTransactionWithItsAmount(t *testing.T) {
	emfEachRole(t, slices.Concat(emfSellingAll, emfWarehouseAll), func(t *testing.T, w *emfWorld) {
		w.place(t)
		cancelled := w.place(t)
		w.cancel(t, cancelled)
		w.foldRecorded(t)

		day := todayInJakarta()

		req := connect.NewRequest(&sellingv1.MetricDataRequest{
			TeamId:  emfTeamOf(w.role),
			GroupBy: analytic_basev1.GroupType_GROUP_TYPE_DAILY,
			Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
				DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: day, DateMax: day},
			}}},
			Keys:      &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Days{Days: &analytic_basev1.DayList{Days: []string{day}}}},
			MetricIds: []string{"metrics/warehouse_fee"},
		})
		req.Header().Set("Authorization", "Bearer "+w.token)

		res, err := w.client.MetricData(context.Background(), req)
		if err != nil {
			if connect.CodeOf(err) == connect.CodePermissionDenied {
				t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", w.role, err)
			}

			t.Fatalf("%s: MetricData: %v", w.role, err)
		}

		fee := res.Msg.GetMetricDatas()[0].GetWarehouseFeeByDay().GetItems()[day]
		if fee.GetTransactionCount() != 1 || !san_money.Equal(fee.GetAmount(), emfFee) {
			t.Errorf("1 fee transaction with its amount: today reads %d transaction(s), Rp %v — want 1 and Rp 10.000",
				fee.GetTransactionCount(), fee.GetAmount())
		}
	})
}
