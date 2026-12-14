package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1/expensev1connect"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1/settlementv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	expense_service "github.com/pdcgo/warehouse_revamp/backend/services/expense_service"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	financial_account_service "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service"
	fam "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	settlement_service "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE FINANCIAL ACCOUNT'S `integration` ACCEPTANCE GIVENS — the thens that need another service's event:
//
//   - docs/acceptances/financial_account/account.md ids 35, 36, 39 — a withdrawal posted on settlement
//     (SettlementWriteService/SettlementPost) lands in the account its shop withdraws into, through financial_account's
//     withdrawal listener on `SettlementLogPosted`;
//   - docs/acceptances/financial_account/capital.md ids 4, 13 — Add / Withdraw Capital
//     (FinancialAccountService/FinancialAccountCapital) read back on expense, through expense's listener on
//     `FinancialAccountCapitalRecorded` (prive-and-deposit-on-pengeluaran-are-the-accounts-capital).
//
// One test per id (Test<Area>Acceptance_<id>_…), one subtest per role the given names (`selling:owner`
// `selling:admin`), each from the file's `## seed` — Selling 1 with Shop 1 and Shop 2, Account 1 (bank BCA), Account 2
// (bank BNI), Account 3 (wallet ShopeePay) and Account 4 (cash) at Rp 0; the roles are all Selling 1's, so Warehouse 1
// is not built — in a database of its own. The real settlement, financial_account and expense services sit on one
// server behind the validator and the REAL access interceptor; the WHEN is called as the role's person, the thens read
// back through the same interceptor. A broker (faaBus) hands each event to the one listener its subscription feeds, at
// once — the real consumers, as capital_doors_test.go does.

var faaRoles = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN}

const faaShop1, faaShop2 uint64 = 9_196_611, 9_196_612

// faaPerson is the seed person holding a role in Selling 1 — one per role.
func faaPerson(role role_basev1.Role) uint64 {
	return 9_196_620 + uint64(role)
}

// faaBus is the broker: each event to the listener its subscription feeds. Every other event (settlement's own fold,
// expense's ExpenseCreated for a capital row it already holds) has no listener here and is only counted.
type faaBus struct {
	accounts *financial_account_v1.Service
	expenses *expense_v1.Service

	mu      sync.Mutex
	ignored map[string]int
}

func (b *faaBus) send(ctx context.Context, _ *role_basev1.Identity, event *eventsv1.Event) error {
	switch event.GetMessage().(type) {
	case *eventsv1.Event_SettlementLogPosted:
		return b.accounts.WithdrawalHandler()(context.WithoutCancel(ctx), event)
	case *eventsv1.Event_FinancialAccountCapitalRecorded:
		return b.expenses.CapitalFromAccountHandler()(context.WithoutCancel(ctx), event)
	case *eventsv1.Event_ExpenseCreated, *eventsv1.Event_ExpenseAdjusted:
		return b.accounts.ExpensePaymentHandler()(context.WithoutCancel(ctx), event)
	}

	b.mu.Lock()
	defer b.mu.Unlock()

	b.ignored[fmt.Sprintf("%T", event.GetMessage())]++

	return nil
}

// faaShops is the shop service over the seed: Shop 1 and Shop 2 are Selling 1's, with no primary CS — financial_account's
// ShopChecker and settlement's ShopPrimary (a shop row is written only on a shop the shop service vouches for).
type faaShops struct{ team uint64 }

func (s faaShops) PrimaryUser(ctx context.Context, teamID, shopID, _ uint64) (uint64, error) {
	err := s.ShopOfTeam(ctx, teamID, shopID)
	if err != nil {
		return 0, connect.NewError(connect.CodeNotFound, err)
	}

	return 0, nil
}

func (s faaShops) ShopOfTeam(_ context.Context, teamID, shopID uint64) error {
	if teamID != s.team || (shopID != faaShop1 && shopID != faaShop2) {
		return fmt.Errorf("shop %d is not team %d's", shopID, teamID)
	}

	return nil
}

// faaSeedRoles is the access interceptor's role lookup: each person holds their one role in Selling 1, none elsewhere.
type faaSeedRoles struct{ team uint64 }

func (r faaSeedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS} {
		if faaPerson(role) == user && team == r.team {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (faaSeedRoles) Invalidate(context.Context, uint64) error { return nil }

// faaWorld is one role's run.
type faaWorld struct {
	db       *gorm.DB
	bus      *faaBus
	settle   *settlement_v1.Service
	team     uint64
	role     role_basev1.Role
	token    string
	accounts map[string]uint64

	settlement settlementv1connect.SettlementWriteServiceClient
	account    financial_accountv1connect.FinancialAccountServiceClient
	expense    expensev1connect.ExpenseServiceClient
	expenseMx  expensev1connect.ExpenseAnalyticServiceClient
}

func faaSeed(t *testing.T, role role_basev1.Role, openings map[string]float64) *faaWorld {
	t.Helper()

	db := san_testdb.DB(t)

	team := team_service_models.Team{Type: "selling", Name: "Selling 1", TeamCode: "FAA196"}

	err := db.Create(&team).Error
	if err != nil {
		t.Fatalf("Selling 1: %v", err)
	}

	bus := &faaBus{ignored: map[string]int{}}
	bus.accounts = financial_account_v1.NewService(db, faaShops{team: team.ID}, nil, bus.send)
	bus.expenses = expense_v1.NewService(db, bus.send, NewExpensePayingAccounts(bus.accounts), NewExpenseTeamSides(db), nil)
	settle := settlement_v1.NewService(db, bus.send, nil, faaShops{team: team.ID}, nil, nil, nil)

	w := &faaWorld{db: db, bus: bus, settle: settle, team: team.ID, role: role, accounts: map[string]uint64{}}

	for _, spec := range []struct {
		name     string
		typ      financial_accountv1.FinancialAccountType
		provider financial_accountv1.FinancialAccountProvider
		number   string
	}{
		{"Account 1", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA, "919661001"},
		{"Account 2", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BNI, "919661002"},
		{"Account 3", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_WALLET, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_SHOPEEPAY, "919661003"},
		{"Account 4", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_CASH, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_CASH, ""},
	} {
		resp, err := bus.accounts.FinancialAccountCreate(faaAsSeed(), connect.NewRequest(&financial_accountv1.FinancialAccountCreateRequest{
			TeamId:         team.ID,
			Type:           spec.typ,
			Provider:       spec.provider,
			Name:           spec.name,
			AccountNumber:  spec.number,
			OpeningBalance: openings[spec.name],
			OpeningOn:      faaDay(10),
		}))
		if err != nil {
			t.Fatalf("seed %s: %v", spec.name, err)
		}

		w.accounts[spec.name] = resp.Msg.GetAccount().GetId()
	}

	signer := san_auth.NewSigner("financial-account-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, faaSeedRoles{team: team.ID}))

	mux := http.NewServeMux()
	settlement_service.NewRegister(mux, settle, chain)()
	financial_account_service.NewRegister(mux, bus.accounts, chain)()
	expense_service.NewRegister(mux, bus.expenses, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.settlement = settlementv1connect.NewSettlementWriteServiceClient(server.Client(), server.URL)
	w.account = financial_accountv1connect.NewFinancialAccountServiceClient(server.Client(), server.URL)
	w.expense = expensev1connect.NewExpenseServiceClient(server.Client(), server.URL)
	w.expenseMx = expensev1connect.NewExpenseAnalyticServiceClient(server.Client(), server.URL)

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   faaPerson(role),
		Username:     fmt.Sprintf("seed-%d", faaPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	w.token = token

	return w
}

// faaAsSeed is the fixture's own hand — a person outside the roles under test, writing the case in-process.
func faaAsSeed() context.Context {
	return san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: 61})
}

// faaDay is a Jakarta date `ago` days before today.
func faaDay(ago int) string {
	return time.Now().In(time.FixedZone("WIB", 7*60*60)).AddDate(0, 0, -ago).Format("2006-01-02")
}

// faaEachRole runs a given once per role it names, each from a fresh seed — after checking the WHEN's request_policy
// admits the role (a named role it refuses is an app bug).
func faaEachRole(t *testing.T, request proto.Message, given func(t *testing.T, role role_basev1.Role)) {
	t.Helper()

	name := string(request.ProtoReflect().Descriptor().FullName())

	policy := san_auth.PolicyOf(request.ProtoReflect().Descriptor())
	if policy == nil {
		t.Fatalf("%s has no request_policy", name)
	}

	for _, role := range faaRoles {
		t.Run(role.String(), func(t *testing.T) {
			admitted := false
			for _, r := range policy.GetRoles() {
				if r == role {
					admitted = true
				}
			}

			if !admitted {
				t.Errorf("APP BUG — %s's request_policy refuses %s, which the given names", name, role)
			}

			given(t, role)
		})
	}
}

// faaCall is an RPC as the app serves it, called by the role's person.
func faaCall[Req, Res any](
	t *testing.T,
	w *faaWorld,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) *Res {
	t.Helper()

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+w.token)

	resp, err := rpc(context.Background(), req)
	if err != nil {
		t.Fatalf("%s: %v", w.role, err)
	}

	return resp.Msg
}

// ── account.md 35, 36, 39 — where the next withdrawal lands ───────────────────────────────────────────────────────

// withdrawal is a shop's withdrawal posted on settlement — a shop row (no order), its sign settlement's: money leaving
// the marketplace wallet is negative there, and arrives in the account.
func faaWithdrawal(uniqueID string, shop uint64, amount float64) *settlementv1.SettlementPostRequest {
	return &settlementv1.SettlementPostRequest{
		ShopId:         shop,
		UniqueId:       uniqueID,
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_MANUAL,
		Change:         -amount,
		OccurredOn:     faaDay(0),
	}
}

// postWithdrawal is the WHEN: SettlementPost as the role's person.
func (w *faaWorld) postWithdrawal(t *testing.T, uniqueID string, shop uint64, amount float64) {
	t.Helper()

	msg := faaWithdrawal(uniqueID, shop, amount)
	msg.TeamId = w.team

	faaCall(t, w, w.settlement.SettlementPost, msg)
}

// earlierWithdrawal is a withdrawal from before the case — posted on settlement in-process, as the given's history.
func (w *faaWorld) earlierWithdrawal(t *testing.T, uniqueID string, shop uint64, amount float64) {
	t.Helper()

	_, err := w.settle.PostEntry(faaAsSeed(), settlement_v1.PostInput{
		TeamID:         w.team,
		ShopID:         shop,
		UniqueID:       uniqueID,
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_MANUAL,
		Change:         -amount,
		OccurredOn:     faaDay(1),
	})
	if err != nil {
		t.Fatalf("earlier withdrawal: %v", err)
	}
}

// pointShop is a shop pointed at an account (FinancialAccountShopSet), in-process, as the given's history.
func (w *faaWorld) pointShop(t *testing.T, shop uint64, account string) {
	t.Helper()

	_, err := w.bus.accounts.FinancialAccountShopSet(faaAsSeed(), connect.NewRequest(&financial_accountv1.FinancialAccountShopSetRequest{
		TeamId: w.team, ShopId: shop, AccountId: w.accounts[account],
	}))
	if err != nil {
		t.Fatalf("point shop %d at %s: %v", shop, account, err)
	}
}

// withdrawalsIn is an account's withdrawal rows, read through FinancialAccountLogList as the role.
func (w *faaWorld) withdrawalsIn(t *testing.T, account uint64) []float64 {
	t.Helper()

	res := faaCall(t, w, w.account.FinancialAccountLogList, &financial_accountv1.FinancialAccountLogListRequest{
		TeamId: w.team,
		Filter: &financial_accountv1.FinancialAccountLogListFilter{
			AccountId:   account,
			ChangeTypes: []financial_accountv1.FinancialAccountChangeType{financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_WITHDRAWAL},
		},
		Page: &commonv1.CommonPagination{Page: 1, Limit: 50},
	})

	out := []float64{}
	if len(res.GetItems()) == 0 {
		return out
	}

	byID := res.GetItems()[0].GetLog().GetMapData()
	for _, id := range res.GetIds() {
		out = append(out, byID[id].GetChange())
	}

	return out
}

// faaUnknownOf is the account a shop withdraws into now, from the link financial_account keeps.
func faaUnknownOf(t *testing.T, db *gorm.DB, shop uint64) uint64 {
	t.Helper()

	var link fam.ShopAccount

	err := db.
		Where("shop_id = ?", shop).
		Take(&link).
		Error
	if err != nil {
		t.Fatalf("shop %d names no account: %v", shop, err)
	}

	return link.AccountID
}

func faaAccountCount(t *testing.T, db *gorm.DB, team uint64) int64 {
	t.Helper()

	var n int64

	err := db.Model(&fam.FinancialAccount{}).
		Where("team_id = ?", team).
		Count(&n).
		Error
	if err != nil {
		t.Fatalf("count accounts: %v", err)
	}

	return n
}

// id 35 — `selling:owner` `selling:admin` want to name where a withdrawal landed (unknown account Rp 300.000 from
// Shop 1, Account 2 already registered, moved into it, next withdrawal Rp 100.000 by Shop 1) → call API
// SettlementWriteService/SettlementPost → the shop withdraws there from now on.
func TestAccountAcceptance_35_AfterAMoveInTheShopWithdrawsThere(t *testing.T) {
	faaEachRole(t, &settlementv1.SettlementPostRequest{}, func(t *testing.T, role role_basev1.Role) {
		w := faaSeed(t, role, nil)
		account2 := w.accounts["Account 2"]

		w.earlierWithdrawal(t, "faa35-earlier", faaShop1, 300_000)
		unknown := faaUnknownOf(t, w.db, faaShop1)

		_, err := w.bus.accounts.FinancialAccountIdentify(faaAsSeed(), connect.NewRequest(&financial_accountv1.FinancialAccountIdentifyRequest{
			TeamId:    w.team,
			AccountId: unknown,
			Target:    &financial_accountv1.FinancialAccountIdentifyRequest_MoveIntoAccountId{MoveIntoAccountId: account2},
		}))
		if err != nil {
			t.Fatalf("move the unknown account into Account 2: %v", err)
		}

		w.postWithdrawal(t, "faa35-next", faaShop1, 100_000)

		if got := w.withdrawalsIn(t, account2); len(got) != 1 || got[0] != 100_000 {
			t.Errorf("Account 2's withdrawals = %v, want the next one, +100.000", got)
		}

		if got := w.withdrawalsIn(t, unknown); len(got) != 1 || got[0] != 300_000 {
			t.Errorf("the unknown account's withdrawals = %v, want only the earlier +300.000", got)
		}
	})
}

// id 36 — `selling:owner` `selling:admin` want a shop's withdrawals to land in an account (Shop 1 names no account yet,
// Shop 1 pointed at Account 1, next withdrawal Rp 100.000 by Shop 1) → call API SettlementWriteService/SettlementPost →
// Shop 1's withdrawals land in Account 1.
func TestAccountAcceptance_36_APointedShopWithdrawsThere(t *testing.T) {
	faaEachRole(t, &settlementv1.SettlementPostRequest{}, func(t *testing.T, role role_basev1.Role) {
		w := faaSeed(t, role, nil)

		w.pointShop(t, faaShop1, "Account 1")
		w.postWithdrawal(t, "faa36-next", faaShop1, 100_000)

		if got := w.withdrawalsIn(t, w.accounts["Account 1"]); len(got) != 1 || got[0] != 100_000 {
			t.Errorf("Account 1's withdrawals = %v, want +100.000", got)
		}

		// No unknown account was made for it: the seed's four, still.
		if n := faaAccountCount(t, w.db, w.team); n != 4 {
			t.Errorf("%d accounts, want the seed's 4 — no unknown one", n)
		}
	})
}

// id 39 — `selling:owner` `selling:admin` want a shop's withdrawals to land in an account (Shop 1 withdraws into
// Account 1, Shop 1 pointed at Account 2, next withdrawal Rp 100.000 by Shop 1) → call API
// SettlementWriteService/SettlementPost → Shop 1's withdrawals land in Account 2 from now on.
func TestAccountAcceptance_39_ARepointedShopWithdrawsThere(t *testing.T) {
	faaEachRole(t, &settlementv1.SettlementPostRequest{}, func(t *testing.T, role role_basev1.Role) {
		w := faaSeed(t, role, nil)

		w.pointShop(t, faaShop1, "Account 1")
		w.pointShop(t, faaShop1, "Account 2")
		w.postWithdrawal(t, "faa39-next", faaShop1, 100_000)

		if got := w.withdrawalsIn(t, w.accounts["Account 2"]); len(got) != 1 || got[0] != 100_000 {
			t.Errorf("Account 2's withdrawals = %v, want +100.000", got)
		}

		if got := w.withdrawalsIn(t, w.accounts["Account 1"]); len(got) != 0 {
			t.Errorf("Account 1's withdrawals = %v, want none", got)
		}
	})
}

// ── capital.md 4, 13 — the act read back on expense ──────────────────────────────────────────────────────────────

// addOrWithdrawCapital is the WHEN: FinancialAccountCapital as the role's person.
func (w *faaWorld) addOrWithdrawCapital(t *testing.T, direction financial_accountv1.CapitalDirection, amount float64, note string) {
	t.Helper()

	faaCall(t, w, w.account.FinancialAccountCapital, &financial_accountv1.FinancialAccountCapitalRequest{
		TeamId:     w.team,
		AccountId:  w.accounts["Account 1"],
		Direction:  direction,
		Amount:     amount,
		OccurredOn: faaDay(0),
		Note:       note,
	})
}

// expenseToday is expense's list for today, read through ExpenseList as the role.
func (w *faaWorld) expenseToday(t *testing.T) *expensev1.ExpenseListResponse {
	t.Helper()

	return faaCall(t, w, w.expense.ExpenseList, &expensev1.ExpenseListRequest{
		TeamId: w.team,
		Filter: &expensev1.ExpenseListFilter{From: faaDay(0), To: faaDay(0)},
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
	})
}

// expenseRowsOf is an ExpenseList answer's rows, in its order.
func expenseRowsOf(res *expensev1.ExpenseListResponse) []*expensev1.ExpenseRowItem {
	out := []*expensev1.ExpenseRowItem{}

	for _, item := range res.GetItems() {
		if e := item.GetExpense(); e != nil {
			for _, id := range res.GetIds() {
				if row := e.GetMapData()[id]; row != nil {
					out = append(out, row)
				}
			}
		}
	}

	return out
}

// expenseMetricToday is the expense analytic metric (metrics/expenses) for today's summary, read through MetricData as
// the role.
func (w *faaWorld) expenseMetricToday(t *testing.T) *expensev1.ExpensesMetric {
	t.Helper()

	res := faaCall(t, w, w.expenseMx.MetricData, &expensev1.MetricDataRequest{
		TeamId:  w.team,
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
		Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
			DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: faaDay(0), DateMax: faaDay(0)},
		}}},
		MetricIds: []string{"metrics/expenses"},
	})

	return res.GetMetricDatas()[0].GetExpensesSummary()
}

// id 4 — `selling:owner` `selling:admin` want to record the owner's capital (Account 1 Rp 1.000.000, add Rp 20.000.000,
// today, note "first capital") → call API FinancialAccountService/FinancialAccountCapital → deposit and month total on
// expense decrease; spending on expense unchanged; recorded in expense analytic metric.
func TestCapitalAcceptance_4_AddIsADepositOnExpense(t *testing.T) {
	faaEachRole(t, &financial_accountv1.FinancialAccountCapitalRequest{}, func(t *testing.T, role role_basev1.Role) {
		w := faaSeed(t, role, map[string]float64{"Account 1": 1_000_000})

		before := w.expenseToday(t).GetTotals()
		deposit := int32(expensev1.ExpenseType_EXPENSE_TYPE_CAPITAL_DEPOSIT)

		w.addOrWithdrawCapital(t, financial_accountv1.CapitalDirection_CAPITAL_DIRECTION_IN, 20_000_000, "first capital")

		after := w.expenseToday(t).GetTotals()

		// Deposit and the month total DECREASE by the amount (a Setoran modal lowers both).
		if after.GetByType()[deposit] != before.GetByType()[deposit]-20_000_000 || after.GetCapital() != before.GetCapital()-20_000_000 {
			t.Errorf("deposit %v → %v, capital %v → %v — want both down 20.000.000",
				before.GetByType()[deposit], after.GetByType()[deposit], before.GetCapital(), after.GetCapital())
		}

		if after.GetTotal() != before.GetTotal()-20_000_000 {
			t.Errorf("month total %v → %v, want down 20.000.000", before.GetTotal(), after.GetTotal())
		}

		if after.GetSpending() != before.GetSpending() {
			t.Errorf("spending %v → %v, want unchanged", before.GetSpending(), after.GetSpending())
		}

		metric := w.expenseMetricToday(t)
		if metric.GetCapitalIn() != 20_000_000 || metric.GetCapitalDeposit() != -20_000_000 || metric.GetTotal() != -20_000_000 {
			t.Errorf("expense metric today: capital in %v, deposit %v, total %v — want 20.000.000, −20.000.000, −20.000.000",
				metric.GetCapitalIn(), metric.GetCapitalDeposit(), metric.GetTotal())
		}
	})
}

// id 13 — `selling:owner` `selling:admin` want to record the owner's capital (Account 1 Rp 5.000.000, withdraw
// Rp 2.000.000, today, note "prive November") → call API FinancialAccountService/FinancialAccountCapital → recorded on
// expense as prive · owner takes capital, marked recorded on the account page; prive and month total on expense
// increase; spending on expense unchanged; recorded in expense analytic metric.
func TestCapitalAcceptance_13_WithdrawIsAPriveOnExpense(t *testing.T) {
	faaEachRole(t, &financial_accountv1.FinancialAccountCapitalRequest{}, func(t *testing.T, role role_basev1.Role) {
		w := faaSeed(t, role, map[string]float64{"Account 1": 5_000_000})

		before := w.expenseToday(t).GetTotals()
		prive := int32(expensev1.ExpenseType_EXPENSE_TYPE_PRIVE)

		w.addOrWithdrawCapital(t, financial_accountv1.CapitalDirection_CAPITAL_DIRECTION_OUT, 2_000_000, "prive November")

		res := w.expenseToday(t)

		rows := expenseRowsOf(res)
		if len(rows) != 1 || rows[0].GetType() != expensev1.ExpenseType_EXPENSE_TYPE_PRIVE ||
			rows[0].GetOrigin() != expensev1.ExpenseOrigin_EXPENSE_ORIGIN_ACCOUNT_PAGE || rows[0].GetAmount() != 2_000_000 ||
			rows[0].GetFinanceAccountId() != w.accounts["Account 1"] {
			t.Errorf("expense rows = %v, want one prive of 2.000.000 from Account 1, recorded on the account page", rows)
		}

		after := res.GetTotals()

		if after.GetByType()[prive] != before.GetByType()[prive]+2_000_000 || after.GetCapital() != before.GetCapital()+2_000_000 {
			t.Errorf("prive %v → %v, capital %v → %v — want both up 2.000.000",
				before.GetByType()[prive], after.GetByType()[prive], before.GetCapital(), after.GetCapital())
		}

		if after.GetTotal() != before.GetTotal()+2_000_000 {
			t.Errorf("month total %v → %v, want up 2.000.000", before.GetTotal(), after.GetTotal())
		}

		if after.GetSpending() != before.GetSpending() {
			t.Errorf("spending %v → %v, want unchanged", before.GetSpending(), after.GetSpending())
		}

		metric := w.expenseMetricToday(t)
		if metric.GetCapitalOut() != 2_000_000 || metric.GetPrive() != 2_000_000 || metric.GetTotal() != 2_000_000 {
			t.Errorf("expense metric today: capital out %v, prive %v, total %v — want 2.000.000 each",
				metric.GetCapitalOut(), metric.GetPrive(), metric.GetTotal())
		}
	})
}
