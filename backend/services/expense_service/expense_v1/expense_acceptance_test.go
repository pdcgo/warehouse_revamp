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
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1/expensev1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/expense_service"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE EXPENSE'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/financial_account/expense.md, one test per id
// (TestExpenseAcceptance_<id>_…), one subtest per role the given names (`selling:owner` `selling:admin` on every one of
// them), each role from the file's `## seed` in a database of its own (the-cheapest-test-proves-a-then,
// e2e-tests-one-role). Its `integration` givens — the expense reaching the paying account — are the composition root's:
// backend/cmd/app_development/expense_acceptance_test.go.
//
// The WHEN is called as the app serves it: expense_service's register behind the validator and the REAL access
// interceptor, the caller's role resolved for their own team — so each role's run proves the request_policy lets it in
// as well as the handler's answer. The THEN is read back the same way: the month card from ExpenseList's totals, the
// Analytic figures from ExpenseAnalyticService/MetricData. The composition root's seams (which accounts may pay, which
// side a team sits on, whose shop it is) answer from the seed, as this package's other tests fake them.

// THE SEED: Selling 1 (owner, admin, CS; Shop 1, Shop 2) and Warehouse 1 (owner, admin, staff), both holding Account 1
// (bank BCA), Account 2 (bank BNI), Account 3 (wallet ShopeePay) and Account 4 (cash), at Rp 0 and active — any of them
// pays (any-active-account-pays); a given's *Account n operational* is a dead word now. Ids far from every other test's.
const (
	eaSelling1   uint64 = 9_401
	eaWarehouse1 uint64 = 9_402
	eaShop1      uint64 = 9_411
	eaShop2      uint64 = 9_412
)

var (
	eaOwnerAdmin = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN}
	eaSellingAll = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	eaWarehouses = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}

	eaAccountNames = []string{"Account 1", "Account 2", "Account 3", "Account 4"}

	eaWIB = time.FixedZone("WIB", 7*60*60)
)

const eaMillion = 1_000_000

// eaAccountID is seed account n (1–4) of a team.
func eaAccountID(team uint64, n int) uint64 {
	return team*10 + uint64(n)
}

// eaTeamOf is the seed team a role sits in.
func eaTeamOf(role role_basev1.Role) uint64 {
	if slices.Contains(eaWarehouses, role) {
		return eaWarehouse1
	}

	return eaSelling1
}

// eaPerson is the seed person holding a role — one per role.
func eaPerson(role role_basev1.Role) uint64 {
	return 9_420 + uint64(role)
}

// eaRoles is the access interceptor's role lookup over the seed: each person holds their one role in their own team.
type eaRoles struct{}

func (eaRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range slices.Concat(eaSellingAll, eaWarehouses) {
		if eaPerson(role) == user && eaTeamOf(role) == team {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (eaRoles) Invalidate(context.Context, uint64) error { return nil }

// eaAccounts is financial_account_service's answer over the seed's accounts: each team's four, active, none `unknown`.
type eaAccounts struct{}

func (a *eaAccounts) Account(_ context.Context, team, id uint64) (expense_v1.PayingAccount, bool, error) {
	for n, name := range eaAccountNames {
		if eaAccountID(team, n+1) == id {
			return expense_v1.PayingAccount{Name: name, Active: true}, true, nil
		}
	}

	return expense_v1.PayingAccount{}, false, nil
}

// eaSides is team_service's answer: Selling 1 sells, Warehouse 1 is a warehouse.
type eaSides struct{}

func (eaSides) SideOf(_ context.Context, team uint64) (expense_v1.TeamSide, error) {
	switch team {
	case eaSelling1:
		return expense_v1.SideSeller, nil
	case eaWarehouse1:
		return expense_v1.SideWarehouse, nil
	}

	return expense_v1.SideNeither, nil
}

// eaShops is the shop service's answer: Shop 1 and Shop 2 are Selling 1's.
type eaShops struct{}

func (eaShops) ShopOfTeam(_ context.Context, team, shop uint64) (bool, error) {
	return team == eaSelling1 && (shop == eaShop1 || shop == eaShop2), nil
}

// eaWorld is one role's run: the seed in its own database, the app's handler chain, and that role's bearer.
type eaWorld struct {
	db       *gorm.DB
	svc      *expense_v1.Service
	accounts *eaAccounts
	expenses expensev1connect.ExpenseServiceClient
	metrics  expensev1connect.ExpenseAnalyticServiceClient
	token    string
	role     role_basev1.Role
	team     uint64
}

func eaSeed(t *testing.T, role role_basev1.Role) *eaWorld {
	t.Helper()

	db := san_testdb.DB(t)
	accounts := &eaAccounts{}
	svc := expense_v1.NewService(db, nil, accounts, eaSides{}, eaShops{})

	signer := san_auth.NewSigner("expense-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, eaRoles{}))

	mux := http.NewServeMux()
	expense_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   eaPerson(role),
		Username:     fmt.Sprintf("seed-%d", eaPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return &eaWorld{
		db:       db,
		svc:      svc,
		accounts: accounts,
		expenses: expensev1connect.NewExpenseServiceClient(server.Client(), server.URL),
		metrics:  expensev1connect.NewExpenseAnalyticServiceClient(server.Client(), server.URL),
		token:    token,
		role:     role,
		team:     eaTeamOf(role),
	}
}

// eaPolicyRoles reads a request message's request_policy roles by name.
func eaPolicyRoles(t *testing.T, request proto.Message) map[role_basev1.Role]bool {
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

// eaEachRole runs a given once per role it names, each from a fresh seed — after checking the WHEN's request_policy
// admits that role (a named role it refuses is an app bug).
func eaEachRole(t *testing.T, request proto.Message, roles []role_basev1.Role, given func(t *testing.T, w *eaWorld)) {
	t.Helper()

	admitted := eaPolicyRoles(t, request)

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			if !admitted[role] {
				t.Errorf("APP BUG — %s's request_policy refuses %s, which the given names",
					request.ProtoReflect().Descriptor().FullName(), role)
			}

			given(t, eaSeed(t, role))
		})
	}
}

// eaCall is the RPC as the app serves it, called by the role's person.
func eaCall[Req, Res any](
	w *eaWorld,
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

func eaMust[Req, Res any](
	t *testing.T,
	w *eaWorld,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) *Res {
	t.Helper()

	res, err := eaCall(w, rpc, msg)
	if err != nil {
		if connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", w.role, err)
		}

		t.Fatalf("%s: %v", w.role, err)
	}

	return res
}

// ── dates, as a person in Jakarta reads them ──────────────────────────────────────────────────────────────────────

func eaNow() time.Time {
	return time.Now().In(eaWIB)
}

// eaDay is the Jakarta day `ago` days before today.
func eaDay(ago int) string {
	return eaNow().AddDate(0, 0, -ago).Format("2006-01-02")
}

// eaAt is a Jakarta day at an hour — the moment a correction is made.
func eaAt(day string, hour int) time.Time {
	at, err := time.ParseInLocation("2006-01-02", day, eaWIB)
	if err != nil {
		panic(err)
	}

	return at.Add(time.Duration(hour) * time.Hour)
}

// eaMonthOf is the first and last day of the month holding `day`.
func eaMonthOf(day string) (string, string) {
	at := eaAt(day, 0)
	first := time.Date(at.Year(), at.Month(), 1, 0, 0, 0, 0, eaWIB)

	return first.Format("2006-01-02"), first.AddDate(0, 1, -1).Format("2006-01-02")
}

// eaLastOctober31 is "31 Oct" as a person picks it — the latest one before today.
func eaLastOctober31() string {
	now := eaNow()

	day := time.Date(now.Year(), time.October, 31, 0, 0, 0, 0, eaWIB)
	if !day.Before(time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, eaWIB)) {
		day = day.AddDate(-1, 0, 0)
	}

	return day.Format("2006-01-02")
}

// ── fixture steps and the WHEN's reads ─────────────────────────────────────────────────────────────────────────────

// operational is a given's *Account n operational* — a dead word since any-active-account-pays: nothing marks an
// account, and every active one pays. Kept so each case still reads as its given until the parent rewrites them.
func (w *eaWorld) operational(int) {}

func (w *eaWorld) createRequest(typ expensev1.ExpenseType, amount float64, on string, shop uint64, note string) *expensev1.ExpenseCreateRequest {
	return &expensev1.ExpenseCreateRequest{
		TeamId:           w.team,
		Type:             typ,
		Amount:           amount,
		OccurredAt:       on,
		ShopId:           shop,
		Note:             note,
		FinanceAccountId: eaAccountID(w.team, 1),
	}
}

// record is the WHEN — ExpenseCreate as the role, paid from Account 1.
func (w *eaWorld) record(t *testing.T, typ expensev1.ExpenseType, amount float64, on string, shop uint64, note string) *expensev1.ExpenseRecord {
	t.Helper()

	return eaMust(t, w, w.expenses.ExpenseCreate, w.createRequest(typ, amount, on, shop, note)).GetExpense()
}

// adjust is ExpenseAdjust as the role, made at `at` (the clock the correction is stamped with).
func (w *eaWorld) adjust(expense uint64, amount float64, at time.Time) (*expensev1.ExpenseAdjustResponse, error) {
	expense_v1.SetClock(w.svc, func() time.Time { return at })

	return eaCall(w, w.expenses.ExpenseAdjust, &expensev1.ExpenseAdjustRequest{
		TeamId: w.team, ExpenseId: expense, Amount: amount, Note: "corrected",
	})
}

// list is Biaya's list over [from, to] as the role — its rows and the month card's totals.
func (w *eaWorld) list(t *testing.T, from, to string, typ expensev1.ExpenseType) *expensev1.ExpenseListResponse {
	t.Helper()

	return eaMust(t, w, w.expenses.ExpenseList, &expensev1.ExpenseListRequest{
		TeamId:      w.team,
		Filter:      &expensev1.ExpenseListFilter{From: from, To: to, Type: typ},
		DataRequest: []expensev1.ExpenseListDataType{expensev1.ExpenseListDataType_EXPENSE_LIST_DATA_TYPE_EXPENSE},
		Page:        &commonv1.CommonPagination{Page: 1, Limit: 50},
	})
}

func eaWindow(from, to string) *analytic_basev1.FilterItem {
	return &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_DateRangeFilter{
		DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: from, DateMax: to},
	}}
}

// expensesOver is the Expenses metric's headline over [from, to], read as the role.
func (w *eaWorld) expensesOver(t *testing.T, from, to string) *expensev1.ExpensesMetric {
	t.Helper()

	res := eaMust(t, w, w.metrics.MetricData, &expensev1.MetricDataRequest{
		TeamId:    w.team,
		GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
		Filters:   []*analytic_basev1.FilterItem{eaWindow(from, to)},
		MetricIds: []string{"metrics/expenses"},
	})

	return res.GetMetricDatas()[0].GetExpensesSummary()
}

// expensesByDay is the Expenses metric per day over [from, to], read as the role.
func (w *eaWorld) expensesByDay(t *testing.T, from, to string, days ...string) map[string]*expensev1.ExpensesMetric {
	t.Helper()

	res := eaMust(t, w, w.metrics.MetricData, &expensev1.MetricDataRequest{
		TeamId:    w.team,
		GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		Filters:   []*analytic_basev1.FilterItem{eaWindow(from, to)},
		Keys:      &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Days{Days: &analytic_basev1.DayList{Days: days}}},
		MetricIds: []string{"metrics/expenses"},
	})

	return res.GetMetricDatas()[0].GetExpensesByDay().GetItems()
}

// eaField is one field of the Expenses metric, by its proto name.
func eaField(t *testing.T, m *expensev1.ExpensesMetric, name string) float64 {
	t.Helper()

	field := m.ProtoReflect().Descriptor().Fields().ByName(protoreflect.Name(name))
	if field == nil {
		t.Fatalf("ExpensesMetric has no field %q", name)
	}

	return m.ProtoReflect().Get(field).Float()
}

func eaRows(res *expensev1.ExpenseListResponse) []*expensev1.ExpenseRowItem {
	out := []*expensev1.ExpenseRowItem{}

	for _, item := range res.GetItems() {
		for _, id := range res.GetIds() {
			if row := item.GetExpense().GetMapData()[id]; row != nil {
				out = append(out, row)
			}
		}
	}

	return out
}

// ═════ record ════════════════════════════════════════════════════════════════════════════════════════════════════

// 3 — selling:owner selling:admin want to record a cost (payroll Rp 1.000.000 · Account 1 operational), call
// ExpenseCreate → recorded in expense analytic metric.
func TestExpenseAcceptance_3_PayrollInTheExpenseMetric(t *testing.T) {
	eaEachRole(t, &expensev1.ExpenseCreateRequest{}, eaOwnerAdmin, func(t *testing.T, w *eaWorld) {
		w.operational(1)
		today := eaDay(0)

		w.record(t, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, eaMillion, today, 0, "payroll")

		m := w.expensesOver(t, today, today)
		if m.GetPayroll() != eaMillion || m.GetTotal() != eaMillion {
			t.Errorf("recorded in expense analytic metric: payroll %v, total %v today — want Rp 1.000.000 each",
				m.GetPayroll(), m.GetTotal())
		}
	})
}

// 5 — selling:owner selling:admin want to record a cost (October payroll recorded on 5 Nov · date 31 Oct · Account 1
// operational), call ExpenseCreate → counted in October. Recorded today, dated the last 31 Oct: October's month card and
// the metric's October hold it, the month it was typed in does not.
func TestExpenseAcceptance_5_PayrollCountedInItsOwnMonth(t *testing.T) {
	eaEachRole(t, &expensev1.ExpenseCreateRequest{}, eaOwnerAdmin, func(t *testing.T, w *eaWorld) {
		w.operational(1)
		october31 := eaLastOctober31()
		octFrom, octTo := eaMonthOf(october31)
		nowFrom, nowTo := eaMonthOf(eaDay(0))

		w.record(t, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, eaMillion, october31, 0, "October payroll")

		october := w.list(t, octFrom, octTo, 0).GetTotals()
		if october.GetTotal() != eaMillion || october.GetByKind()[int32(expensev1.ExpenseKind_EXPENSE_KIND_PAYROLL)] != eaMillion {
			t.Errorf("counted in October: October's card reads total %v, payroll %v — want Rp 1.000.000",
				october.GetTotal(), october.GetByKind()[int32(expensev1.ExpenseKind_EXPENSE_KIND_PAYROLL)])
		}

		if typed := w.list(t, nowFrom, nowTo, 0).GetTotals().GetTotal(); typed != 0 {
			t.Errorf("counted in October: the month it was typed in reads %v — want Rp 0", typed)
		}

		if m := w.expensesOver(t, octFrom, octTo); m.GetPayroll() != eaMillion {
			t.Errorf("counted in October: the metric's October payroll reads %v — want Rp 1.000.000", m.GetPayroll())
		}

		if m := w.expensesOver(t, nowFrom, eaDay(0)); m.GetPayroll() != 0 {
			t.Errorf("counted in October: the metric's month of typing reads payroll %v — want Rp 0", m.GetPayroll())
		}
	})
}

// 8 — selling:owner selling:admin want to record a cost (ads Rp 1.000.000 · Shop 1 · Account 1 operational), call
// ExpenseCreate → recorded in ads expense analytic metric (by shop: Shop 1 alone).
func TestExpenseAcceptance_8_AdsInTheAdsMetricByShop(t *testing.T) {
	eaEachRole(t, &expensev1.ExpenseCreateRequest{}, eaOwnerAdmin, func(t *testing.T, w *eaWorld) {
		w.operational(1)
		today := eaDay(0)

		w.record(t, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, eaMillion, today, eaShop1, "ads")

		res := eaMust(t, w, w.metrics.MetricData, &expensev1.MetricDataRequest{
			TeamId:    w.team,
			GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_SHOP,
			Filters:   []*analytic_basev1.FilterItem{eaWindow(today, today)},
			Keys:      &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: []uint64{eaShop1, eaShop2}}}},
			MetricIds: []string{"metrics/ads"},
		})

		byShop := res.GetMetricDatas()[0].GetAdsById().GetItems()
		if byShop[eaShop1].GetAmount() != eaMillion || byShop[eaShop2].GetAmount() != 0 {
			t.Errorf("recorded in ads expense analytic metric: Shop 1 %v, Shop 2 %v — want Rp 1.000.000 and Rp 0",
				byShop[eaShop1].GetAmount(), byShop[eaShop2].GetAmount())
		}
	})
}

// 10 — selling:owner selling:admin want to record a cost (ads · no shop), call ExpenseCreate → ads expense recorded
// with no shop (an-expense-names-a-shop-only-for-ads, 🔄 2026-11-30: a shop is optional on ads too).
func TestExpenseAcceptance_10_AdsWithNoShopRecorded(t *testing.T) {
	eaEachRole(t, &expensev1.ExpenseCreateRequest{}, eaOwnerAdmin, func(t *testing.T, w *eaWorld) {
		today := eaDay(0)

		res, err := eaCall(w, w.expenses.ExpenseCreate,
			w.createRequest(expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, eaMillion, today, 0, "ads, no shop"))
		if err != nil {
			t.Fatalf("ads expense recorded with no shop: got %v — want it recorded", err)
		}

		if res.GetExpense().GetShopId() != 0 {
			t.Errorf("ads expense recorded with no shop: the record names shop %d — want none", res.GetExpense().GetShopId())
		}

		rows := eaRows(w.list(t, today, today, 0))
		if len(rows) != 1 ||
			rows[0].GetType() != expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE ||
			rows[0].GetShopId() != 0 {
			t.Errorf("ads expense recorded with no shop: rows %v — want one ads row naming no shop", rows)
		}
	})
}

// 11 — selling:owner selling:admin want to record a cost (team with no operational account), call ExpenseCreate →
// REVERSED by any-active-account-pays (the given's *cannot record expense* awaits its rewrite): the request names
// Account 1, active and marked by nobody, and the expense is recorded — one row, naming that account.
func TestExpenseAcceptance_11_AnActiveUnmarkedAccountPays(t *testing.T) {
	eaEachRole(t, &expensev1.ExpenseCreateRequest{}, eaOwnerAdmin, func(t *testing.T, w *eaWorld) {
		today := eaDay(0)

		_, err := eaCall(w, w.expenses.ExpenseCreate,
			w.createRequest(expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, eaMillion, today, 0, "no account marked"))
		if err != nil {
			t.Fatalf("an active, unmarked account: got %v — want the expense recorded", err)
		}

		rows := eaRows(w.list(t, today, today, 0))
		if len(rows) != 1 || rows[0].GetFinanceAccountId() != eaAccountID(w.team, 1) {
			t.Errorf("an active, unmarked account: rows %v — want one naming Account 1", rows)
		}
	})
}

// eaTypeCase is a given of the record table (ids 12–44): the type, its note, its own field on the Expenses metric,
// the field of the flow it counts in, and +1 for money out / −1 for money in.
type eaTypeCase struct {
	typ   expensev1.ExpenseType
	note  string
	field string
	flow  string
	sign  float64
}

// eaRecordsAType is a record given's two thens: `<type> and month total increase (decrease) by the amount` on Biaya's
// month card, and `recorded in expense analytic metric` — the type's own field, its flow's and the total.
func eaRecordsAType(t *testing.T, c eaTypeCase) {
	t.Helper()

	eaEachRole(t, &expensev1.ExpenseCreateRequest{}, eaOwnerAdmin, func(t *testing.T, w *eaWorld) {
		w.operational(1)
		today := eaDay(0)
		from, to := eaMonthOf(today)
		want := c.sign * eaMillion

		before := w.list(t, from, to, 0).GetTotals()

		w.record(t, c.typ, eaMillion, today, 0, c.note)

		after := w.list(t, from, to, 0).GetTotals()

		typeMoved := after.GetByType()[int32(c.typ)] - before.GetByType()[int32(c.typ)]
		totalMoved := after.GetTotal() - before.GetTotal()

		if typeMoved != want || totalMoved != want {
			t.Errorf("%s and month total by the amount: the type moved %v, the month total %v — want %v each",
				c.field, typeMoved, totalMoved, want)
		}

		m := w.expensesOver(t, today, today)

		if got := eaField(t, m, c.field); got != want {
			t.Errorf("recorded in expense analytic metric: %s reads %v — want %v", c.field, got, want)
		}

		if got := eaField(t, m, c.flow); got != eaMillion {
			t.Errorf("recorded in expense analytic metric: %s reads %v — want Rp 1.000.000", c.flow, got)
		}

		if m.GetTotal() != want {
			t.Errorf("recorded in expense analytic metric: total reads %v — want %v", m.GetTotal(), want)
		}
	})
}

// 12 — adjustment Rp 1.000.000 · uncovered transaction → adjustment and month total increase · in the metric.
func TestExpenseAcceptance_12_Discrepancy(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_DISCREPANCY, "uncovered transaction", "discrepancy", "operational", 1})
}

// 14 — bank fee Rp 1.000.000 → bank fee and month total increase · in the metric.
func TestExpenseAcceptance_14_BankFee(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_BANK_FEE, "bank fee", "bank_fee", "operational", 1})
}

// 16 — content Rp 1.000.000 · endorsement → content and month total increase · in the metric.
func TestExpenseAcceptance_16_ContentEndorse(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_CONTENT_ENDORSE, "endorsement", "content_endorse", "ads", 1})
}

// 18 — tools Rp 1.000.000 · camera → tools and month total increase · in the metric.
func TestExpenseAcceptance_18_Tools(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_TOOLS, "camera", "tools", "operational", 1})
}

// 20 — equipment Rp 1.000.000 · office chair → equipment and month total increase · in the metric.
func TestExpenseAcceptance_20_Equipment(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_EQUIPMENT, "office chair", "equipment", "operational", 1})
}

// 22 — electricity Rp 1.000.000 → electricity and month total increase · in the metric.
func TestExpenseAcceptance_22_Electricity(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, "electricity", "electricity", "operational", 1})
}

// 24 — kitchen Rp 1.000.000 · team meals → kitchen and month total increase · in the metric.
func TestExpenseAcceptance_24_Kitchen(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_KITCHEN, "team meals", "kitchen", "operational", 1})
}

// 26 — internet Rp 1.000.000 · data package → internet and month total increase · in the metric.
func TestExpenseAcceptance_26_Internet(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_INTERNET, "data package", "internet", "operational", 1})
}

// 28 — basic salary Rp 1.000.000 → basic salary and month total increase · in the metric.
func TestExpenseAcceptance_28_BasicSalary(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, "basic salary", "basic_salary", "payroll", 1})
}

// 30 — bonus Rp 1.000.000 · target reached → bonus and month total increase · in the metric.
func TestExpenseAcceptance_30_Bonus(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_BONUS, "target reached", "bonus", "payroll", 1})
}

// 32 — contributions Rp 1.000.000 → contributions and month total increase · in the metric.
func TestExpenseAcceptance_32_Contributions(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_CONTRIBUTIONS, "contributions", "contributions", "payroll", 1})
}

// 34 — outside debt paid Rp 1.000.000 → outside debt and month total increase · in the metric.
func TestExpenseAcceptance_34_OutsideDebtPaid(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_OUTSIDE_DEBT_PAID, "outside debt paid", "outside_debt_paid", "other", 1})
}

// 36 — prive Rp 1.000.000 · owner takes capital → prive and month total increase · in the metric (capital out).
func TestExpenseAcceptance_36_Prive(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_PRIVE, "owner takes capital", "prive", "capital_out", 1})
}

// 38 — deposit Rp 1.000.000 · owner adds capital → deposit and month total DEcrease · in the metric (capital in).
func TestExpenseAcceptance_38_CapitalDeposit(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_CAPITAL_DEPOSIT, "owner adds capital", "capital_deposit", "capital_in", -1})
}

// 40 — other Rp 1.000.000 · money out → other and month total increase · in the metric.
func TestExpenseAcceptance_40_OtherOut(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_OTHER_OUT, "money out", "other_out", "other", 1})
}

// 42 — other Rp 1.000.000 · money in → other and month total DEcrease · in the metric (money in).
func TestExpenseAcceptance_42_OtherIn(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_OTHER_IN, "money in", "other_in", "money_in", -1})
}

// 44 — outside receivable received Rp 1.000.000 → outside receivable and month total DEcrease · in the metric.
func TestExpenseAcceptance_44_OutsideReceivableReceived(t *testing.T) {
	eaRecordsAType(t, eaTypeCase{expensev1.ExpenseType_EXPENSE_TYPE_OUTSIDE_RECEIVABLE_RECEIVED, "outside receivable received", "outside_receivable_received", "money_in", -1})
}

// ═════ adjust and cancel ═════════════════════════════════════════════════════════════════════════════════════════

// 47 — selling:owner selling:admin want to correct a cost (expense Rp 500.000 · reduce Rp 100.000), call ExpenseAdjust →
// adjustment row added on the expense's day · correction counted in expense analytic metric on the day it was made.
// The expense is dated 5 days ago; the correction is made 2 days ago.
func TestExpenseAcceptance_47_AdjustRowOnTheExpensesDayMetricOnTheDayMade(t *testing.T) {
	eaEachRole(t, &expensev1.ExpenseAdjustRequest{}, eaOwnerAdmin, func(t *testing.T, w *eaWorld) {
		w.operational(1)
		spentOn, madeOn := eaDay(5), eaDay(2)

		expense := w.record(t, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, 500_000, spentOn, 0, "payroll")

		res, err := w.adjust(expense.GetId(), -100_000, eaAt(madeOn, 10))
		if err != nil {
			t.Fatalf("ExpenseAdjust: %v", err)
		}

		if res.GetAdjustment().GetOccurredAt() != spentOn {
			t.Errorf("adjustment row added on the expense's day: dated %q — want %q", res.GetAdjustment().GetOccurredAt(), spentOn)
		}

		var adjustment *expensev1.ExpenseRowItem
		for _, row := range eaRows(w.list(t, spentOn, spentOn, 0)) {
			if row.GetAdjustsExpenseId() == expense.GetId() {
				adjustment = row
			}
		}

		if adjustment == nil || adjustment.GetAmount() != -100_000 {
			t.Errorf("adjustment row added on the expense's day: the list of %s holds %v — want a −Rp 100.000 row of expense %d",
				spentOn, adjustment, expense.GetId())
		}

		days := w.expensesByDay(t, spentOn, madeOn, spentOn, madeOn)
		if days[spentOn].GetTotal() != 500_000 || days[madeOn].GetTotal() != -100_000 {
			t.Errorf("correction counted in expense analytic metric on the day it was made: %s reads %v, %s reads %v — want Rp 500.000 and −Rp 100.000",
				spentOn, days[spentOn].GetTotal(), madeOn, days[madeOn].GetTotal())
		}
	})
}

// 50 — selling:owner selling:admin want to correct a cost (expense Rp 400.000 · reduce Rp 450.000), call ExpenseAdjust →
// cannot reduce below Rp 0.
func TestExpenseAcceptance_50_CannotReduceBelowZero(t *testing.T) {
	eaEachRole(t, &expensev1.ExpenseAdjustRequest{}, eaOwnerAdmin, func(t *testing.T, w *eaWorld) {
		w.operational(1)
		today := eaDay(0)

		expense := w.record(t, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, 400_000, today, 0, "payroll")

		_, err := w.adjust(expense.GetId(), -450_000, eaNow())
		if connect.CodeOf(err) != connect.CodeFailedPrecondition || !strings.Contains(err.Error(), "below 0") {
			t.Fatalf("cannot reduce below Rp 0: got %v — want FailedPrecondition saying below 0", err)
		}

		wantRefusal(t, err, "below_zero")

		if total := w.list(t, today, today, 0).GetTotals().GetTotal(); total != 400_000 {
			t.Errorf("cannot reduce below Rp 0: the expense now counts %v — want its Rp 400.000", total)
		}
	})
}

// 52 — selling:owner selling:admin want to take back a cost (expense Rp 500.000 · already reduced to Rp 400.000), call
// ExpenseAdjust (the cancel: the whole net back) → month total decreases by Rp 400.000 · cannot cancel again · cancel
// counted in expense analytic metric on the day it was made. Dated 5 days ago, reduced 4 days ago, cancelled 3 days ago.
func TestExpenseAcceptance_52_CancelOnceCountedOnTheDayMade(t *testing.T) {
	eaEachRole(t, &expensev1.ExpenseAdjustRequest{}, eaOwnerAdmin, func(t *testing.T, w *eaWorld) {
		w.operational(1)
		spentOn, reducedOn, cancelledOn := eaDay(5), eaDay(4), eaDay(3)
		from, to := eaMonthOf(spentOn)

		expense := w.record(t, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, 500_000, spentOn, 0, "payroll")

		_, err := w.adjust(expense.GetId(), -100_000, eaAt(reducedOn, 10))
		if err != nil {
			t.Fatalf("reduce to Rp 400.000: %v", err)
		}

		before := w.list(t, from, to, 0).GetTotals().GetTotal()

		_, err = w.adjust(expense.GetId(), -400_000, eaAt(cancelledOn, 10))
		if err != nil {
			t.Fatalf("cancel: %v", err)
		}

		after := w.list(t, from, to, 0).GetTotals().GetTotal()
		if before-after != 400_000 {
			t.Errorf("month total decreases by Rp 400.000: %v → %v", before, after)
		}

		_, err = w.adjust(expense.GetId(), -400_000, eaAt(cancelledOn, 11))
		if connect.CodeOf(err) != connect.CodeFailedPrecondition || !strings.Contains(err.Error(), "below 0") {
			t.Errorf("cannot cancel again: the second cancel got %v — want FailedPrecondition saying below 0", err)
		} else {
			wantRefusal(t, err, "below_zero")
		}

		days := w.expensesByDay(t, spentOn, cancelledOn, spentOn, reducedOn, cancelledOn)
		if days[spentOn].GetTotal() != 500_000 || days[reducedOn].GetTotal() != -100_000 || days[cancelledOn].GetTotal() != -400_000 {
			t.Errorf("cancel counted in expense analytic metric on the day it was made: %s %v, %s %v, %s %v — want Rp 500.000, −Rp 100.000, −Rp 400.000",
				spentOn, days[spentOn].GetTotal(), reducedOn, days[reducedOn].GetTotal(), cancelledOn, days[cancelledOn].GetTotal())
		}
	})
}

// ═════ read ══════════════════════════════════════════════════════════════════════════════════════════════════════

// 58 — selling:owner selling:admin want to find a kind of cost (filter month: last month · filter kind: internet), call
// ExpenseList → only that kind shown. Last month holds an internet and an electricity cost, this month another internet
// cost: only last month's internet comes back, and the card counts it alone.
func TestExpenseAcceptance_58_ListFilterMonthAndKind(t *testing.T) {
	eaEachRole(t, &expensev1.ExpenseListRequest{}, eaOwnerAdmin, func(t *testing.T, w *eaWorld) {
		w.operational(1)
		thisFrom, _ := eaMonthOf(eaDay(0))
		lastFrom, lastTo := eaMonthOf(eaAt(thisFrom, 0).AddDate(0, 0, -1).Format("2006-01-02"))
		midLast := eaAt(lastFrom, 0).AddDate(0, 0, 9).Format("2006-01-02")

		internet := w.record(t, expensev1.ExpenseType_EXPENSE_TYPE_INTERNET, 300_000, midLast, 0, "data package")
		w.record(t, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 200_000, midLast, 0, "electricity")
		w.record(t, expensev1.ExpenseType_EXPENSE_TYPE_INTERNET, 100_000, eaDay(0), 0, "data package")

		res := w.list(t, lastFrom, lastTo, expensev1.ExpenseType_EXPENSE_TYPE_INTERNET)

		ids := []uint64{}
		for _, row := range eaRows(res) {
			ids = append(ids, row.GetId())
		}

		if !slices.Equal(ids, []uint64{internet.GetId()}) {
			t.Errorf("only that kind shown: rows %v — want last month's internet %d alone", ids, internet.GetId())
		}

		// The card strip counts every filter but Jenis (the-expenses-list-takes-the-list-shape): the chosen type's figure is
		// its by_type entry — last month's internet alone, this month's never.
		if got := res.GetTotals().GetByType()[int32(expensev1.ExpenseType_EXPENSE_TYPE_INTERNET)]; got != 300_000 {
			t.Errorf("only that kind shown: the internet card counts %v — want Rp 300.000", got)
		}
	})
}
