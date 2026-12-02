package expense_v1_test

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
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1/expensev1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/expense_service"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE EXPENSE METRICS' `unittest` ACCEPTANCE GIVENS — docs/acceptances/analytic/expense_metric.md, one test per id
// (TestExpenseMetricAcceptance_<id>_…), one subtest per role the given names (`selling:all` = the selling owner, admin
// and CS; `warehouse:all` = the warehouse owner, admin and staff — the-cheapest-test-proves-a-then,
// e2e-tests-one-role), each role from the file's `## seed` in a database of its own. Given 6 (the warehouse fee, read on
// OrderAnalyticService) is selling_service's: selling_v1/expense_metric_acceptance_test.go. The tester's `go_only` thens
// of this file (e2e_report/tester/split/_applied_analytic-expense_metric.json) are the TestExpenseMetricAcceptance_GoOnly*
// tests at the end.
//
// The WHEN — `call API ExpenseAnalyticService/MetricData` — is called as the app serves it: expense_service's register
// behind the validator and the REAL access interceptor, the caller's role resolved for their own team, so each role's
// run proves the request_policy lets it in as well as the handler's answer. The CASE (the expenses the given names) is
// written straight on the service, as the team's owner types it (the expense metric is folded in the expense's own
// transaction, expense-figures-are-read-from-its-own-records — no event between them); a stock loss as inventory's
// poster writes it (an internal call, no interceptor). The composition root's seams (which accounts may pay, which side
// a team sits on, whose shop it is) answer from the seed, as this package's other tests fake them.

// THE SEED: Selling 1 (owner, admin, CS; Shop 1, Shop 2) and Warehouse 1 (owner, admin, staff). Each team's expenses are
// paid from its Account 1, active and operational (the case names no account; an expense must name one). Ids far from
// every other test's.
const (
	emSelling1   uint64 = 9_501
	emWarehouse1 uint64 = 9_502
	emShop1      uint64 = 9_511
	emShop2      uint64 = 9_512
)

var (
	emSellingAll   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	emWarehouseAll = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}

	emWIB = time.FixedZone("WIB", 7*60*60)
)

const emMetricExpenses = "metrics/expenses"

// emAccount1 is a team's Account 1 — what every expense of the case is paid from.
func emAccount1(team uint64) uint64 {
	return team*10 + 1
}

// emTeamOf is the seed team a role sits in.
func emTeamOf(role role_basev1.Role) uint64 {
	if slices.Contains(emWarehouseAll, role) {
		return emWarehouse1
	}

	return emSelling1
}

// emPerson is the seed person holding a role — one per role.
func emPerson(role role_basev1.Role) uint64 {
	return 9_520 + uint64(role)
}

// emOwnerOf is the role that types a team's expenses in the case — its owner.
func emOwnerOf(team uint64) role_basev1.Role {
	if team == emWarehouse1 {
		return role_basev1.Role_ROLE_WAREHOUSE_OWNER
	}

	return role_basev1.Role_ROLE_SELLING_OWNER
}

// emRoles is the access interceptor's role lookup over the seed: each person holds their one role in their own team.
type emRoles struct{}

func (emRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range slices.Concat(emSellingAll, emWarehouseAll) {
		if emPerson(role) == user && emTeamOf(role) == team {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (emRoles) Invalidate(context.Context, uint64) error { return nil }

// emAccounts is financial_account_service's answer: each seed team's Account 1, active and operational.
type emAccounts struct{}

func (emAccounts) Account(_ context.Context, team, id uint64) (expense_v1.PayingAccount, bool, error) {
	if (team == emSelling1 || team == emWarehouse1) && id == emAccount1(team) {
		return expense_v1.PayingAccount{Name: "Account 1", Active: true, Operational: true}, true, nil
	}

	return expense_v1.PayingAccount{}, false, nil
}

// emSides is team_service's answer: Selling 1 sells, Warehouse 1 is a warehouse.
type emSides struct{}

func (emSides) SideOf(_ context.Context, team uint64) (expense_v1.TeamSide, error) {
	switch team {
	case emSelling1:
		return expense_v1.SideSeller, nil
	case emWarehouse1:
		return expense_v1.SideWarehouse, nil
	}

	return expense_v1.SideNeither, nil
}

// emShops is the shop service's answer: Shop 1 and Shop 2 are Selling 1's.
type emShops struct{}

func (emShops) ShopOfTeam(_ context.Context, team, shop uint64) (bool, error) {
	return team == emSelling1 && (shop == emShop1 || shop == emShop2), nil
}

// emWorld is one role's run: the seed in its own database, the app's handler chain, and that role's bearer.
type emWorld struct {
	db      *gorm.DB
	svc     *expense_v1.Service
	metrics expensev1connect.ExpenseAnalyticServiceClient
	token   string
	role    role_basev1.Role
	team    uint64
	other   uint64 // the seed's other team
}

func emSeed(t *testing.T, role role_basev1.Role) *emWorld {
	t.Helper()

	db := san_testdb.DB(t)
	svc := expense_v1.NewService(db, nil, emAccounts{}, emSides{}, emShops{})

	signer := san_auth.NewSigner("expense-metric-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, emRoles{}))

	mux := http.NewServeMux()
	expense_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   emPerson(role),
		Username:     fmt.Sprintf("seed-%d", emPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	w := &emWorld{
		db:      db,
		svc:     svc,
		metrics: expensev1connect.NewExpenseAnalyticServiceClient(server.Client(), server.URL),
		token:   token,
		role:    role,
		team:    emTeamOf(role),
		other:   emWarehouse1,
	}
	if w.team == emWarehouse1 {
		w.other = emSelling1
	}

	return w
}

// emPolicyRoles reads a request message's request_policy roles.
func emPolicyRoles(t *testing.T, request proto.Message) map[role_basev1.Role]bool {
	t.Helper()

	name := request.ProtoReflect().Descriptor().FullName()

	desc, err := protoregistry.GlobalFiles.FindDescriptorByName(name)
	if err != nil {
		t.Fatalf("%s: %v", name, err)
	}

	policy := san_auth.PolicyOf(desc.(protoreflect.MessageDescriptor))
	if policy == nil {
		t.Fatalf("%s has no request_policy", name)
	}

	out := map[role_basev1.Role]bool{}
	for _, role := range policy.GetRoles() {
		out[role] = true
	}

	return out
}

// emEachRole runs a given once per role it names, each from a fresh seed — after checking the WHEN's request_policy
// admits that role (a named role it refuses is an app bug).
func emEachRole(t *testing.T, request proto.Message, roles []role_basev1.Role, given func(t *testing.T, w *emWorld)) {
	t.Helper()

	admitted := emPolicyRoles(t, request)

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			if !admitted[role] {
				t.Errorf("APP BUG — %s's request_policy refuses %s, which the given names",
					request.ProtoReflect().Descriptor().FullName(), role)
			}

			given(t, emSeed(t, role))
		})
	}
}

// emCall is the RPC as the app serves it, called by the role's person.
func emCall[Req, Res any](
	w *emWorld,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) (*Res, error) {
	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+w.token)

	resp, err := rpc(context.Background(), req)
	if err != nil {
		return nil, err
	}

	return resp.Msg, nil
}

func emMust[Req, Res any](
	t *testing.T,
	w *emWorld,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) *Res {
	t.Helper()

	res, err := emCall(w, rpc, msg)
	if err != nil {
		if connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", w.role, err)
		}

		t.Fatalf("%s: %v", w.role, err)
	}

	return res
}

// ── dates, as a person in Jakarta reads them ──────────────────────────────────────────────────────────────────────

// emToday is today's Jakarta day.
func emToday() string {
	return expense_v1.JakartaDay(time.Now())
}

// emAt is a Jakarta day at an hour — the moment a correction is made.
func emAt(day string, hour int) time.Time {
	at, err := time.ParseInLocation("2006-01-02", day, emWIB)
	if err != nil {
		panic(err)
	}

	return at.Add(time.Duration(hour) * time.Hour)
}

// emOct31Nov5 is "31 Oct" and "5 Nov" as a person picks them — the latest such pair whose 5 Nov is not after today.
func emOct31Nov5() (string, string) {
	now := time.Now().In(emWIB)

	year := now.Year()
	if now.Before(time.Date(year, time.November, 5, 0, 0, 0, 0, emWIB)) {
		year--
	}

	return time.Date(year, time.October, 31, 0, 0, 0, 0, emWIB).Format("2006-01-02"),
		time.Date(year, time.November, 5, 0, 0, 0, 0, emWIB).Format("2006-01-02")
}

// ── the case, straight on the service ─────────────────────────────────────────────────────────────────────────────

// emAsOwner is a call made in-process as the team's owner — how the case's expenses come to be.
func emAsOwner(team uint64) context.Context {
	role := emOwnerOf(team)
	ctx := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: emPerson(role)})
	ctx = san_auth.WithScope(ctx, team)

	return san_auth.WithCallerRole(ctx, role)
}

// spend records one expense of the case in `team`, typed by its owner, paid from its Account 1.
func (w *emWorld) spend(t *testing.T, team uint64, typ expensev1.ExpenseType, amount float64, on string, shop uint64) uint64 {
	t.Helper()

	res, err := w.svc.ExpenseCreate(emAsOwner(team), connect.NewRequest(&expensev1.ExpenseCreateRequest{
		TeamId: team, Type: typ, Amount: amount, OccurredAt: on, ShopId: shop, FinanceAccountId: emAccount1(team),
	}))
	if err != nil {
		t.Fatalf("case: %v Rp %v on %s in team %d: %v", typ, amount, on, team, err)
	}

	return res.Msg.GetExpense().GetId()
}

// correct is a correction of an expense of `team` by its owner, made at `at`.
func (w *emWorld) correct(t *testing.T, team, expense uint64, amount float64, at time.Time) {
	t.Helper()

	expense_v1.SetClock(w.svc, func() time.Time { return at })

	_, err := w.svc.ExpenseAdjust(emAsOwner(team), connect.NewRequest(&expensev1.ExpenseAdjustRequest{
		TeamId: team, ExpenseId: expense, Amount: amount, Note: "corrected",
	}))
	if err != nil {
		t.Fatalf("case: correct expense %d by %v at %v: %v", expense, amount, at, err)
	}
}

// ── the WHEN's reads, as the role ─────────────────────────────────────────────────────────────────────────────────

func emWindow(from, to string) *analytic_basev1.FilterItem {
	return &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_DateRangeFilter{
		DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: from, DateMax: to},
	}}
}

// expensesByDay is the Expenses metric grouped daily over [from, to], the asked days filled — MetricData as the role,
// for the role's own team.
func (w *emWorld) expensesByDay(t *testing.T, from, to string, days ...string) map[string]*expensev1.ExpensesMetric {
	t.Helper()

	res := emMust(t, w, w.metrics.MetricData, &expensev1.MetricDataRequest{
		TeamId:    w.team,
		GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		Filters:   []*analytic_basev1.FilterItem{emWindow(from, to)},
		Keys:      &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Days{Days: &analytic_basev1.DayList{Days: days}}},
		MetricIds: []string{emMetricExpenses},
	})

	items := res.GetMetricDatas()[0].GetExpensesByDay().GetItems()
	for _, day := range days {
		if items[day] == nil {
			t.Fatalf("MetricData daily came back without the asked day %s: %v", day, items)
		}
	}

	return items
}

// today is today's row of the Expenses metric, grouped daily.
func (w *emWorld) today(t *testing.T) *expensev1.ExpensesMetric {
	t.Helper()

	today := emToday()

	return w.expensesByDay(t, today, today, today)[today]
}

// emField is one field of the Expenses metric, by its proto name.
func emField(t *testing.T, m *expensev1.ExpensesMetric, name string) float64 {
	t.Helper()

	field := m.ProtoReflect().Descriptor().Fields().ByName(protoreflect.Name(name))
	if field == nil {
		t.Fatalf("ExpensesMetric has no field %q", name)
	}

	return m.ProtoReflect().Get(field).Float()
}

// emNonZero lists every field of a metric row that is not 0 — what a "not counted" then must find empty.
func emNonZero(m *expensev1.ExpensesMetric) []string {
	out := []string{}

	fields := m.ProtoReflect().Descriptor().Fields()
	for i := 0; i < fields.Len(); i++ {
		v := m.ProtoReflect().Get(fields.Get(i)).Float()
		if v != 0 {
			out = append(out, fmt.Sprintf("%s=%v", fields.Get(i).Name(), v))
		}
	}

	return out
}

// ═════ statistics ════════════════════════════════════════════════════════════════════════════════════════════════

// 3 — selling:all want to see statistics (group: shop · add type: ads expense · ads Shop 1 Rp 300.000 · ads Shop 2
// Rp 200.000), call ExpenseAnalyticService/MetricData → each shop's ads expense shown. The ads are today's, on the
// marketplace's ads (the one type that names a shop).
func TestExpenseMetricAcceptance_3_EachShopsAdsExpense(t *testing.T) {
	emEachRole(t, &expensev1.MetricDataRequest{}, emSellingAll, func(t *testing.T, w *emWorld) {
		today := emToday()

		w.spend(t, emSelling1, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, 300_000, today, emShop1)
		w.spend(t, emSelling1, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, 200_000, today, emShop2)

		res := emMust(t, w, w.metrics.MetricData, &expensev1.MetricDataRequest{
			TeamId:    w.team,
			GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_SHOP,
			Filters:   []*analytic_basev1.FilterItem{emWindow(today, today)},
			Keys:      &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: []uint64{emShop1, emShop2}}}},
			MetricIds: []string{"metrics/ads"},
		})

		byShop := res.GetMetricDatas()[0].GetAdsById().GetItems()
		if !san_money.Equal(byShop[emShop1].GetAmount(), 300_000) || !san_money.Equal(byShop[emShop2].GetAmount(), 200_000) {
			t.Errorf("each shop's ads expense shown: Shop 1 %v, Shop 2 %v — want Rp 300.000 and Rp 200.000",
				byShop[emShop1].GetAmount(), byShop[emShop2].GetAmount())
		}
	})
}

// 4 — selling:all want to see statistics (group: daily · add type: expenses · expense Rp 500.000 on 31 Oct · reduced by
// Rp 100.000 on 5 Nov), call ExpenseAnalyticService/MetricData → correction counted on 5 Nov, not 31 Oct
// (an-expense-correction-counts-on-the-day-it-is-made). The expense is an electricity bill; the owner corrects it at
// 10:00 on 5 Nov.
func TestExpenseMetricAcceptance_4_CorrectionCountedOnTheDayItIsMade(t *testing.T) {
	emEachRole(t, &expensev1.MetricDataRequest{}, emSellingAll, func(t *testing.T, w *emWorld) {
		oct31, nov5 := emOct31Nov5()

		expense := w.spend(t, emSelling1, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 500_000, oct31, 0)
		w.correct(t, emSelling1, expense, -100_000, emAt(nov5, 10))

		days := w.expensesByDay(t, oct31, nov5, oct31, nov5)
		if !san_money.Equal(days[oct31].GetTotal(), 500_000) || !san_money.Equal(days[nov5].GetTotal(), -100_000) {
			t.Errorf("correction counted on 5 Nov, not 31 Oct: 31 Oct reads %v, 5 Nov reads %v — want Rp 500.000 and −Rp 100.000",
				days[oct31].GetTotal(), days[nov5].GetTotal())
		}
	})
}

// 5 — warehouse:all want to see statistics (group: daily · add type: expenses · stock written off today), call
// ExpenseAnalyticService/MetricData → stock loss not counted (stock-loss-stays-out-of-analytic-expenses). The write-off
// (Rp 150.000 — the case names no amount) reaches expense_service as inventory's poster sends it: an internal
// ExpenseCreate of kind STOCK_LOSS for the warehouse, dated today, by the person who wrote it off.
func TestExpenseMetricAcceptance_5_StockLossNotCounted(t *testing.T) {
	emEachRole(t, &expensev1.MetricDataRequest{}, emWarehouseAll, func(t *testing.T, w *emWorld) {
		ctx := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: emPerson(w.role)})

		_, err := w.svc.ExpenseCreate(ctx, connect.NewRequest(&expensev1.ExpenseCreateRequest{
			TeamId:     emWarehouse1,
			Kind:       expensev1.ExpenseKind_EXPENSE_KIND_STOCK_LOSS,
			Amount:     150_000,
			OccurredAt: emToday(),
			Note:       "written off",
		}))
		if err != nil {
			t.Fatalf("case: stock written off today: %v", err)
		}

		if got := emNonZero(w.today(t)); len(got) != 0 {
			t.Errorf("stock loss not counted: today's Expenses read %v — want every figure Rp 0", got)
		}
	})
}

// emTypeCase is a given of ids 8–40: an expense of one type today, its own field on the Expenses metric, and the then's
// direction — +1 "total up by", −1 "total down by".
type emTypeCase struct {
	typ    expensev1.ExpenseType
	field  string
	amount float64
	sign   float64
}

// emTypeMovesTheTotal is a type given's then — `total up (down) by <amount>` on today's row of Expenses grouped daily,
// read before and after the case's expense. It also reads the type's OWN field moving the same way: the tester's
// go_only figure half of the frontend "<type> shown" then (old 6–22).
func emTypeMovesTheTotal(t *testing.T, c emTypeCase) {
	t.Helper()

	emEachRole(t, &expensev1.MetricDataRequest{}, emSellingAll, func(t *testing.T, w *emWorld) {
		want := c.sign * c.amount

		before := w.today(t)

		w.spend(t, emSelling1, c.typ, c.amount, emToday(), 0)

		after := w.today(t)

		if moved := after.GetTotal() - before.GetTotal(); !san_money.Equal(moved, want) {
			t.Errorf("total by Rp %v: today's total moved %v (%v → %v) — want %v", c.amount, moved, before.GetTotal(), after.GetTotal(), want)
		}

		if moved := emField(t, after, c.field) - emField(t, before, c.field); !san_money.Equal(moved, want) {
			t.Errorf("go_only (the type's own figure): %s moved %v — want %v", c.field, moved, want)
		}
	})
}

// 8 — adjustment Rp 50.000 today (Selisih · transaksi tak tercatat) → total up by Rp 50.000.
func TestExpenseMetricAcceptance_8_AdjustmentTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_DISCREPANCY, "discrepancy", 50_000, 1})
}

// 10 — bank fee Rp 6.500 today → total up by Rp 6.500.
func TestExpenseMetricAcceptance_10_BankFeeTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_BANK_FEE, "bank_fee", 6_500, 1})
}

// 12 — content Rp 500.000 today → total up by Rp 500.000.
func TestExpenseMetricAcceptance_12_ContentTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_CONTENT_ENDORSE, "content_endorse", 500_000, 1})
}

// 14 — tools Rp 2.000.000 today → total up by Rp 2.000.000.
func TestExpenseMetricAcceptance_14_ToolsTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_TOOLS, "tools", 2_000_000, 1})
}

// 16 — equipment Rp 1.500.000 today → total up by Rp 1.500.000.
func TestExpenseMetricAcceptance_16_EquipmentTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_EQUIPMENT, "equipment", 1_500_000, 1})
}

// 18 — electricity Rp 300.000 today → total up by Rp 300.000.
func TestExpenseMetricAcceptance_18_ElectricityTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, "electricity", 300_000, 1})
}

// 20 — kitchen Rp 200.000 today → total up by Rp 200.000.
func TestExpenseMetricAcceptance_20_KitchenTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_KITCHEN, "kitchen", 200_000, 1})
}

// 22 — internet Rp 350.000 today → total up by Rp 350.000.
func TestExpenseMetricAcceptance_22_InternetTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_INTERNET, "internet", 350_000, 1})
}

// 24 — basic salary Rp 4.000.000 today → total up by Rp 4.000.000.
func TestExpenseMetricAcceptance_24_BasicSalaryTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, "basic_salary", 4_000_000, 1})
}

// 26 — bonus Rp 1.000.000 today → total up by Rp 1.000.000.
func TestExpenseMetricAcceptance_26_BonusTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_BONUS, "bonus", 1_000_000, 1})
}

// 28 — contributions Rp 150.000 today → total up by Rp 150.000.
func TestExpenseMetricAcceptance_28_ContributionsTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_CONTRIBUTIONS, "contributions", 150_000, 1})
}

// 30 — outside debt paid Rp 1.000.000 today → total up by Rp 1.000.000.
func TestExpenseMetricAcceptance_30_OutsideDebtPaidTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_OUTSIDE_DEBT_PAID, "outside_debt_paid", 1_000_000, 1})
}

// 32 — prive Rp 2.000.000 today → total up by Rp 2.000.000.
func TestExpenseMetricAcceptance_32_PriveTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_PRIVE, "prive", 2_000_000, 1})
}

// 34 — deposit Rp 1.000.000 today (Setoran modal) → total DOWN by Rp 1.000.000.
func TestExpenseMetricAcceptance_34_DepositTotalDown(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_CAPITAL_DEPOSIT, "capital_deposit", 1_000_000, -1})
}

// 36 — other money out Rp 100.000 today → total up by Rp 100.000.
func TestExpenseMetricAcceptance_36_OtherMoneyOutTotalUp(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_OTHER_OUT, "other_out", 100_000, 1})
}

// 38 — other money in Rp 100.000 today → total DOWN by Rp 100.000.
func TestExpenseMetricAcceptance_38_OtherMoneyInTotalDown(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_OTHER_IN, "other_in", 100_000, -1})
}

// 40 — outside receivable received Rp 500.000 today → total DOWN by Rp 500.000.
func TestExpenseMetricAcceptance_40_OutsideReceivableTotalDown(t *testing.T) {
	emTypeMovesTheTotal(t, emTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_OUTSIDE_RECEIVABLE_RECEIVED, "outside_receivable_received", 500_000, -1})
}

// ═════ the tester's go_only thens (no id of their own) ═══════════════════════════════════════════════════════════════

// go_only draft id 0 — every member of a selling or a warehouse team reads its own team's Expenses (MetricData and
// MetricSearch), and another team nothing (every-member-reads-every-metric-of-their-team). Each team has its own
// electricity bill today — Selling 1 Rp 300.000, Warehouse 1 Rp 700.000: each role reads its own team's alone, and a
// read naming the other team is refused by the interceptor.
func TestExpenseMetricAcceptance_GoOnly0_EveryMemberReadsItsOwnTeamAnotherNothing(t *testing.T) {
	own := map[uint64]float64{emSelling1: 300_000, emWarehouse1: 700_000}
	searchAdmits := emPolicyRoles(t, &expensev1.MetricSearchRequest{})

	emEachRole(t, &expensev1.MetricDataRequest{}, slices.Concat(emSellingAll, emWarehouseAll), func(t *testing.T, w *emWorld) {
		if !searchAdmits[w.role] {
			t.Errorf("APP BUG — MetricSearchRequest's request_policy refuses %s", w.role)
		}

		today := emToday()

		for team, amount := range own {
			w.spend(t, team, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, amount, today, 0)
		}

		if got := w.today(t).GetTotal(); !san_money.Equal(got, own[w.team]) {
			t.Errorf("reads its own team's: today's total %v — want its team's Rp %v alone", got, own[w.team])
		}

		search := func(team uint64) (*expensev1.MetricSearchResponse, error) {
			return emCall(w, w.metrics.MetricSearch, &expensev1.MetricSearchRequest{
				TeamId:  team,
				GroupBy: analytic_basev1.GroupType_GROUP_TYPE_DAILY,
				Filters: []*analytic_basev1.FilterItem{emWindow(today, today)},
				Sort:    &analytic_basev1.MetricSort{MetricId: emMetricExpenses, Field: "total", SortType: analytic_basev1.SortType_SORT_TYPE_DESC},
				Page:    &analytic_basev1.PaginationFilter{Limit: 20},
			})
		}

		_, err := search(w.team)
		if err != nil {
			t.Errorf("reads its own team's: MetricSearch refused %s: %v", w.role, err)
		}

		_, err = emCall(w, w.metrics.MetricData, &expensev1.MetricDataRequest{
			TeamId:    w.other,
			GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
			Filters:   []*analytic_basev1.FilterItem{emWindow(today, today)},
			MetricIds: []string{emMetricExpenses},
		})
		if connect.CodeOf(err) != connect.CodePermissionDenied || !strings.Contains(err.Error(), "insufficient role") {
			t.Errorf("another team nothing: MetricData of team %d got %v — want PermissionDenied, insufficient role", w.other, err)
		}

		_, err = search(w.other)
		if connect.CodeOf(err) != connect.CodePermissionDenied || !strings.Contains(err.Error(), "insufficient role") {
			t.Errorf("another team nothing: MetricSearch of team %d got %v — want PermissionDenied, insufficient role", w.other, err)
		}
	})
}

// go_only old 1 — the server half of e2e test 1 / frontend test 2: selling:all, group daily, Expenses, today ads
// Rp 2.000.000 · payroll Rp 5.000.000 · operational Rp 1.000.000 · other Rp 500.000 → each kind's figure, total
// Rp 8.500.000. Each kind is typed as its first type (marketplace ads, basic salary, electricity, other money out).
func TestExpenseMetricAcceptance_GoOnly1_EachKindAndTheTotal(t *testing.T) {
	emEachRole(t, &expensev1.MetricDataRequest{}, emSellingAll, func(t *testing.T, w *emWorld) {
		today := emToday()

		w.spend(t, emSelling1, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, 2_000_000, today, 0)
		w.spend(t, emSelling1, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, 5_000_000, today, 0)
		w.spend(t, emSelling1, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 1_000_000, today, 0)
		w.spend(t, emSelling1, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_OUT, 500_000, today, 0)

		m := w.today(t)

		for field, want := range map[string]float64{
			"ads": 2_000_000, "payroll": 5_000_000, "operational": 1_000_000, "other": 500_000, "total": 8_500_000,
		} {
			if got := emField(t, m, field); !san_money.Equal(got, want) {
				t.Errorf("each kind and the total: %s reads %v — want %v", field, got, want)
			}
		}
	})
}

// go_only old 2 — MetricSearch Ads expense by shop ranks both shops by amount: Shop 1's Rp 300.000 before Shop 2's
// Rp 200.000 (the ranking of given 3's rows).
func TestExpenseMetricAcceptance_GoOnly2_AdsByShopRanksBothShops(t *testing.T) {
	emEachRole(t, &expensev1.MetricSearchRequest{}, emSellingAll, func(t *testing.T, w *emWorld) {
		today := emToday()

		w.spend(t, emSelling1, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, 200_000, today, emShop2)
		w.spend(t, emSelling1, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, 300_000, today, emShop1)

		res := emMust(t, w, w.metrics.MetricSearch, &expensev1.MetricSearchRequest{
			TeamId:  w.team,
			GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SHOP,
			Filters: []*analytic_basev1.FilterItem{emWindow(today, today)},
			Sort:    &analytic_basev1.MetricSort{MetricId: "metrics/ads", Field: "amount", SortType: analytic_basev1.SortType_SORT_TYPE_DESC},
			Page:    &analytic_basev1.PaginationFilter{Limit: 20},
		})

		if got := res.GetKeys().GetIds().GetIds(); !slices.Equal(got, []uint64{emShop1, emShop2}) {
			t.Errorf("both shops ranked by amount: %v — want Shop 1 (%d) then Shop 2 (%d)", got, emShop1, emShop2)
		}
	})
}
