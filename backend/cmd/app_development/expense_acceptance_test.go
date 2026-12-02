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
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1/expensev1connect"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/expense_service"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE EXPENSE'S `integration` ACCEPTANCE GIVENS — docs/acceptances/financial_account/expense.md 4, 6, 9, 13–45 (odd),
// 48, 49, 53, one test per id (TestExpenseAcceptance_<id>_…), one subtest per role the given names (`selling:owner`
// `selling:admin`), each from the file's `## seed` in a database of its own. Its `unittest` givens are expense's own:
// backend/services/expense_service/expense_v1/expense_acceptance_test.go.
//
// Each THEN needs ANOTHER SERVICE'S EVENT: the WHEN (ExpenseCreate / ExpenseAdjust, as the role, through the validator
// and the REAL access interceptor) publishes ExpenseCreated / ExpenseAdjusted after its commit, and financial_account's
// real consumer — its /event/financial-account-expense-created|adjusted/push route, as Pub/Sub's push calls it — moves
// the paying account. The two services are wired as wire_gen.go wires them: the paying-account check is
// NewExpensePayingAccounts over the real accounts, the team's side NewExpenseTeamSides over the teams table. The THEN is
// read back as the role reads it: FinancialAccountOverview's balance, FinancialAccountLogList's history.
// report_acceptance_test.go's ExpenseCreate givens run on this world too.

// THE SEED: Selling 1 (owner, admin, CS; Shop 1, Shop 2) and Warehouse 1 (owner, admin, staff), both holding Account 1
// (bank BCA), Account 2 (bank BNI), Account 3 (wallet ShopeePay) and Account 4 (cash) at Rp 0 — the report's seed adds
// Account 5 (bank BCA TikTok). Ids far from every other test's.
const (
	xaSelling1   uint64 = 9_196_501
	xaWarehouse1 uint64 = 9_196_502
	xaShop1      uint64 = 9_196_511
	xaShop2      uint64 = 9_196_512
)

var (
	xaOwnerAdmin = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN}
	xaSellingAll = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	xaWarehouses = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}

	xaWIB = time.FixedZone("WIB", 7*60*60)
)

const xaMillion = 1_000_000

var xaSeedAccounts = []struct {
	name     string
	typ      financial_accountv1.FinancialAccountType
	provider financial_accountv1.FinancialAccountProvider
	suffix   string
}{
	{"Account 1", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA, "01"},
	{"Account 2", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BNI, "02"},
	{"Account 3", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_WALLET, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_SHOPEEPAY, "03"},
	{"Account 4", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_CASH, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_CASH, ""},
	{"Account 5", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA, "05"},
}

// xaTeamOf is the seed team a role sits in.
func xaTeamOf(role role_basev1.Role) uint64 {
	if slices.Contains(xaWarehouses, role) {
		return xaWarehouse1
	}

	return xaSelling1
}

// xaPerson is the seed person holding a role — one per role.
func xaPerson(role role_basev1.Role) uint64 {
	return 9_196_520 + uint64(role)
}

// xaRoles is user_service's resolver over the seed: each person holds their one role in their own team.
type xaRoles struct{}

func (xaRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range slices.Concat(xaSellingAll, xaWarehouses) {
		if xaPerson(role) == user && xaTeamOf(role) == team {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (xaRoles) Invalidate(context.Context, uint64) error { return nil }

// xaShops is the shop service's answer to expense's Shops: Shop 1 and Shop 2 are Selling 1's.
type xaShops struct{}

func (xaShops) ShopOfTeam(_ context.Context, team, shop uint64) (bool, error) {
	return team == xaSelling1 && (shop == xaShop1 || shop == xaShop2), nil
}

// xaSender keeps what the services publish — after the library's own validation — so a test delivers it to its
// consumer the way Pub/Sub's push does.
type xaSender struct {
	sent      []*eventsv1.Event
	delivered int
}

func (s *xaSender) send(ctx context.Context, identity *role_basev1.Identity, event *eventsv1.Event) error {
	err := event_source.EmptySender(ctx, identity, event)
	if err != nil {
		return err
	}

	s.sent = append(s.sent, event)

	return nil
}

// xaWorld is one run: the seed in its own database, the app's handler chain on a server, and the seed's ids.
type xaWorld struct {
	db       *gorm.DB
	mux      *http.ServeMux
	signer   *san_auth.Signer
	sent     *xaSender
	accounts *financial_account_v1.Service
	expenses *expense_v1.Service

	costs   expensev1connect.ExpenseServiceClient
	money   financial_accountv1connect.FinancialAccountServiceClient
	reports financial_accountv1connect.FinancialAccountAnalyticServiceClient

	ids map[uint64]map[string]uint64 // team → account name → id
}

func xaSeed(t *testing.T) *xaWorld {
	t.Helper()

	db := san_testdb.DB(t)

	signer := san_auth.NewSigner("expense-integration-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, xaRoles{}))

	mux := http.NewServeMux()
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	sent := &xaSender{}
	accounts := financial_account_v1.NewService(db, nil, nil, sent.send)
	expenses := expense_v1.NewService(db, sent.send, NewExpensePayingAccounts(accounts), NewExpenseTeamSides(db), xaShops{})

	financial_account_service.NewRegister(mux, accounts, chain)()
	expense_service.NewRegister(mux, expenses, chain)()

	w := &xaWorld{
		db:       db,
		mux:      mux,
		signer:   signer,
		sent:     sent,
		accounts: accounts,
		expenses: expenses,
		costs:    expensev1connect.NewExpenseServiceClient(server.Client(), server.URL),
		money:    financial_accountv1connect.NewFinancialAccountServiceClient(server.Client(), server.URL),
		reports:  financial_accountv1connect.NewFinancialAccountAnalyticServiceClient(server.Client(), server.URL),
		ids:      map[uint64]map[string]uint64{},
	}

	for _, team := range []struct {
		id   uint64
		kind string
		code string
	}{{xaSelling1, "selling", "XA-S1"}, {xaWarehouse1, "warehouse", "XA-W1"}} {
		err := db.Create(&team_service_models.Team{ID: team.id, Type: team.kind, Name: team.code, TeamCode: team.code}).Error
		if err != nil {
			t.Fatalf("team %s: %v", team.code, err)
		}
	}

	opener := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: xaPerson(role_basev1.Role_ROLE_SELLING_OWNER)})

	for _, team := range []uint64{xaSelling1, xaWarehouse1} {
		w.ids[team] = map[string]uint64{}

		for _, spec := range xaSeedAccounts {
			number := ""
			if spec.suffix != "" {
				number = fmt.Sprintf("%d%s", team, spec.suffix)
			}

			created, err := accounts.FinancialAccountCreate(opener, connect.NewRequest(&financial_accountv1.FinancialAccountCreateRequest{
				TeamId:        team,
				Type:          spec.typ,
				Provider:      spec.provider,
				Name:          spec.name,
				AccountNumber: number,
				OpeningOn:     xaDay(400),
			}))
			if err != nil {
				t.Fatalf("seed %s of %d: %v", spec.name, team, err)
			}

			w.ids[team][spec.name] = created.Msg.GetAccount().GetId()
		}
	}

	return w
}

// xaEachRole runs a given once per role it names, each from a fresh seed.
func xaEachRole(t *testing.T, roles []role_basev1.Role, given func(t *testing.T, w *xaWorld, role role_basev1.Role)) {
	t.Helper()

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			given(t, xaSeed(t), role)
		})
	}
}

// xaCall is the RPC as the app serves it, called by the role's person with their bearer.
func xaCall[Req, Res any](
	t *testing.T,
	w *xaWorld,
	role role_basev1.Role,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) (*Res, error) {
	t.Helper()

	token, err := w.signer.Sign(&role_basev1.Identity{
		IdentityId:   xaPerson(role),
		Username:     fmt.Sprintf("seed-%d", xaPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	resp, err := rpc(context.Background(), req)
	if err != nil {
		return nil, err
	}

	return resp.Msg, nil
}

func xaMust[Req, Res any](
	t *testing.T,
	w *xaWorld,
	role role_basev1.Role,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) *Res {
	t.Helper()

	res, err := xaCall(t, w, role, rpc, msg)
	if err != nil {
		if connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", role, err)
		}

		t.Fatalf("%s: %v", role, err)
	}

	return res
}

// xaDay is the Jakarta day `ago` days before today.
func xaDay(ago int) string {
	return time.Now().In(xaWIB).AddDate(0, 0, -ago).Format("2006-01-02")
}

// xaLastOctober31 is "31 Oct" as a person picks it — the latest one before today.
func xaLastOctober31() string {
	now := time.Now().In(xaWIB)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, xaWIB)

	day := time.Date(now.Year(), time.October, 31, 0, 0, 0, 0, xaWIB)
	if !day.Before(today) {
		day = day.AddDate(-1, 0, 0)
	}

	return day.Format("2006-01-02")
}

// ── fixture steps ────────────────────────────────────────────────────────────────────────────────────────────────

// account is a seed account of Selling 1, by name.
func (w *xaWorld) account(name string) uint64 {
	return w.ids[xaSelling1][name]
}

// operational marks a seed account of Selling 1 operational (operational-accounts-pay-for-operations).
func (w *xaWorld) operational(t *testing.T, name string) {
	t.Helper()

	_, err := w.accounts.FinancialAccountOperationalSet(san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: 1}),
		connect.NewRequest(&financial_accountv1.FinancialAccountOperationalSetRequest{
			TeamId: xaSelling1, AccountId: w.account(name), Operational: true,
		}))
	if err != nil {
		t.Fatalf("mark %s operational: %v", name, err)
	}
}

// deliver pushes every expense event published since the last delivery to financial_account's consumer, as Pub/Sub's
// push does, and says how many it delivered.
func (w *xaWorld) deliver(t *testing.T) int {
	t.Helper()

	n := 0

	for _, event := range w.sent.sent[w.sent.delivered:] {
		switch {
		case event.GetExpenseCreated() != nil:
			pushEvent(t, w.mux, financial_account_service.ExpenseCreatedSubscription, event)
		case event.GetExpenseAdjusted() != nil:
			pushEvent(t, w.mux, financial_account_service.ExpenseAdjustedSubscription, event)
		default:
			continue
		}

		n++
	}

	w.sent.delivered = len(w.sent.sent)

	return n
}

// record is ExpenseCreate as the role, paid from (or into) `account`; its event delivered.
func (w *xaWorld) record(t *testing.T, role role_basev1.Role, typ expensev1.ExpenseType, amount float64, on string, shop uint64, account string) *expensev1.ExpenseRecord {
	t.Helper()

	res := xaMust(t, w, role, w.costs.ExpenseCreate, &expensev1.ExpenseCreateRequest{
		TeamId:           xaSelling1,
		Type:             typ,
		Amount:           amount,
		OccurredAt:       on,
		ShopId:           shop,
		Note:             typ.String(),
		FinanceAccountId: w.account(account),
	})

	if n := w.deliver(t); n != 1 {
		t.Fatalf("expense published %d payments for one expense, want 1", n)
	}

	return res.GetExpense()
}

// adjust is ExpenseAdjust as the role; its event delivered.
func (w *xaWorld) adjust(t *testing.T, role role_basev1.Role, expense uint64, amount float64) {
	t.Helper()

	xaMust(t, w, role, w.costs.ExpenseAdjust, &expensev1.ExpenseAdjustRequest{
		TeamId: xaSelling1, ExpenseId: expense, Amount: amount, Note: "corrected",
	})

	if n := w.deliver(t); n != 1 {
		t.Fatalf("expense published %d payments for one correction, want 1", n)
	}
}

// ── the THEN's reads, as the role reads them ─────────────────────────────────────────────────────────────────────

// balance is an account's balance on Daftar Akun (FinancialAccountOverview), read as the role.
func (w *xaWorld) balance(t *testing.T, role role_basev1.Role, account uint64) float64 {
	t.Helper()

	res := xaMust(t, w, role, w.money.FinancialAccountOverview, &financial_accountv1.FinancialAccountOverviewRequest{
		TeamId:        xaSelling1,
		Filter:        &financial_accountv1.FinancialAccountOverviewFilter{AccountIds: []uint64{account}},
		MetricRequest: []financial_accountv1.FinancialAccountMetricDataType{financial_accountv1.FinancialAccountMetricDataType_FINANCIAL_ACCOUNT_METRIC_DATA_TYPE_BALANCE},
	})

	for _, item := range res.GetItems() {
		if b := item.GetBalance(); b != nil {
			return b.GetMapData()[account].GetBalance()
		}
	}

	t.Fatalf("no balance for account %d", account)

	return 0
}

// history is an account's rows, newest first, read as the role.
func (w *xaWorld) history(t *testing.T, role role_basev1.Role, account uint64) []*financial_accountv1.FinancialAccountLog {
	t.Helper()

	res := xaMust(t, w, role, w.money.FinancialAccountLogList, &financial_accountv1.FinancialAccountLogListRequest{
		TeamId: xaSelling1,
		Filter: &financial_accountv1.FinancialAccountLogListFilter{AccountId: account},
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
	})

	out := []*financial_accountv1.FinancialAccountLog{}
	for _, item := range res.GetItems() {
		for _, id := range res.GetIds() {
			if row := item.GetLog().GetMapData()[id]; row != nil {
				out = append(out, row)
			}
		}
	}

	return out
}

// rowOfExpense is the history row an expense posted.
func (w *xaWorld) rowOfExpense(t *testing.T, role role_basev1.Role, account, expense uint64) *financial_accountv1.FinancialAccountLog {
	t.Helper()

	for _, row := range w.history(t, role, account) {
		if row.GetExpenseId() == expense {
			return row
		}
	}

	t.Fatalf("the history of account %d holds no row of expense %d", account, expense)

	return nil
}

// ═════ record ════════════════════════════════════════════════════════════════════════════════════════════════════

// xaPaysFromAccount1 is a record given whose then is "operational account decreases (increases) by the amount": the
// type recorded as the role for Rp 1.000.000 on Account 1 (operational), its payment posted by the real consumer.
func xaPaysFromAccount1(t *testing.T, typ expensev1.ExpenseType, sign float64, change financial_accountv1.FinancialAccountChangeType) {
	t.Helper()

	xaEachRole(t, xaOwnerAdmin, func(t *testing.T, w *xaWorld, role role_basev1.Role) {
		w.operational(t, "Account 1")
		account := w.account("Account 1")
		before := w.balance(t, role, account)

		expense := w.record(t, role, typ, xaMillion, xaDay(0), 0, "Account 1")

		after := w.balance(t, role, account)
		if after-before != sign*xaMillion {
			t.Errorf("operational account moves by the amount: %v → %v — want %+v", before, after, sign*xaMillion)
		}

		row := w.rowOfExpense(t, role, account, expense.GetId())
		if row.GetChangeType() != change || row.GetChange() != sign*xaMillion {
			t.Errorf("the posting reads %v %v — want %v %+v", row.GetChangeType(), row.GetChange(), change, sign*xaMillion)
		}
	})
}

var (
	xaExpenseRow = financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_EXPENSE
	xaAdsRow     = financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_ADS_EXPENSE
	xaCapitalRow = financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_CAPITAL
	xaMoneyInRow = financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_MONEY_IN
)

// 4 — payroll Rp 1.000.000 · Account 1 operational → operational account decreases by the amount.
func TestExpenseAcceptance_4_PayrollLeavesTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, -1, xaExpenseRow)
}

// 6 — October payroll recorded on 5 Nov · date 31 Oct · Account 1 operational → account history shows it on 31 Oct
// (recorded today, dated the last 31 Oct: the row's day is the expense's, an-expense-posts-on-its-own-day).
func TestExpenseAcceptance_6_HistoryShowsItOnItsOwnDay(t *testing.T) {
	xaEachRole(t, xaOwnerAdmin, func(t *testing.T, w *xaWorld, role role_basev1.Role) {
		w.operational(t, "Account 1")
		october31 := xaLastOctober31()

		expense := w.record(t, role, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, xaMillion, october31, 0, "Account 1")

		row := w.rowOfExpense(t, role, w.account("Account 1"), expense.GetId())
		if got := row.GetOccurredAt().AsTime().In(xaWIB).Format("2006-01-02"); got != october31 {
			t.Errorf("account history shows it on 31 Oct: the row reads %s — want %s", got, october31)
		}
	})
}

// 9 — ads Rp 1.000.000 · Shop 1 · Account 1 operational → account history shows it as ads expense.
func TestExpenseAcceptance_9_HistoryShowsItAsAdsExpense(t *testing.T) {
	xaEachRole(t, xaOwnerAdmin, func(t *testing.T, w *xaWorld, role role_basev1.Role) {
		w.operational(t, "Account 1")

		expense := w.record(t, role, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, xaMillion, xaDay(0), xaShop1, "Account 1")

		row := w.rowOfExpense(t, role, w.account("Account 1"), expense.GetId())
		if row.GetChangeType() != xaAdsRow || row.GetChange() != -xaMillion {
			t.Errorf("account history shows it as ads expense: the row reads %v %v — want %v −Rp 1.000.000",
				row.GetChangeType(), row.GetChange(), xaAdsRow)
		}
	})
}

// 13 — adjustment · uncovered transaction → operational account decreases by the amount.
func TestExpenseAcceptance_13_DiscrepancyLeavesTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_DISCREPANCY, -1, xaExpenseRow)
}

// 15 — bank fee → operational account decreases by the amount.
func TestExpenseAcceptance_15_BankFeeLeavesTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_BANK_FEE, -1, xaExpenseRow)
}

// 17 — content · endorsement → operational account decreases by the amount (the Iklan group posts ads_expense).
func TestExpenseAcceptance_17_ContentLeavesTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_CONTENT_ENDORSE, -1, xaAdsRow)
}

// 19 — tools · camera → operational account decreases by the amount.
func TestExpenseAcceptance_19_ToolsLeaveTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_TOOLS, -1, xaExpenseRow)
}

// 21 — equipment · office chair → operational account decreases by the amount.
func TestExpenseAcceptance_21_EquipmentLeavesTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_EQUIPMENT, -1, xaExpenseRow)
}

// 23 — electricity → operational account decreases by the amount.
func TestExpenseAcceptance_23_ElectricityLeavesTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, -1, xaExpenseRow)
}

// 25 — kitchen · team meals → operational account decreases by the amount.
func TestExpenseAcceptance_25_KitchenLeavesTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_KITCHEN, -1, xaExpenseRow)
}

// 27 — internet · data package → operational account decreases by the amount.
func TestExpenseAcceptance_27_InternetLeavesTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_INTERNET, -1, xaExpenseRow)
}

// 29 — basic salary → operational account decreases by the amount.
func TestExpenseAcceptance_29_BasicSalaryLeavesTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, -1, xaExpenseRow)
}

// 31 — bonus · target reached → operational account decreases by the amount.
func TestExpenseAcceptance_31_BonusLeavesTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_BONUS, -1, xaExpenseRow)
}

// 33 — contributions → operational account decreases by the amount.
func TestExpenseAcceptance_33_ContributionsLeaveTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_CONTRIBUTIONS, -1, xaExpenseRow)
}

// 35 — outside debt paid → operational account decreases by the amount.
func TestExpenseAcceptance_35_OutsideDebtPaidLeavesTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_OUTSIDE_DEBT_PAID, -1, xaExpenseRow)
}

// 37 — prive · owner takes capital → operational account decreases by the amount (a capital row).
func TestExpenseAcceptance_37_PriveLeavesTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_PRIVE, -1, xaCapitalRow)
}

// 39 — deposit · owner adds capital → operational account INcreases by the amount (a capital row).
func TestExpenseAcceptance_39_DepositEntersTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_CAPITAL_DEPOSIT, 1, xaCapitalRow)
}

// 41 — other · money out → operational account decreases by the amount.
func TestExpenseAcceptance_41_OtherOutLeavesTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_OUT, -1, xaExpenseRow)
}

// 43 — other · money in → operational account INcreases by the amount (a money_in row).
func TestExpenseAcceptance_43_OtherInEntersTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_IN, 1, xaMoneyInRow)
}

// 45 — outside receivable received → operational account INcreases by the amount (a money_in row).
func TestExpenseAcceptance_45_OutsideReceivableEntersTheAccount(t *testing.T) {
	xaPaysFromAccount1(t, expensev1.ExpenseType_EXPENSE_TYPE_OUTSIDE_RECEIVABLE_RECEIVED, 1, xaMoneyInRow)
}

// ═════ adjust and cancel ═════════════════════════════════════════════════════════════════════════════════════════

// xaCorrects is a correction given: an expense of Rp 500.000 paid from Account 1, the fixture's corrections, then the
// WHEN's correction as the role — the paying account moves by `want` (a-correction-follows-the-expenses-account).
func xaCorrects(t *testing.T, fixture []float64, when float64, want float64, then string) {
	t.Helper()

	xaEachRole(t, xaOwnerAdmin, func(t *testing.T, w *xaWorld, role role_basev1.Role) {
		w.operational(t, "Account 1")
		account := w.account("Account 1")

		expense := w.record(t, role, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, 500_000, xaDay(2), 0, "Account 1")
		for _, amount := range fixture {
			w.adjust(t, role, expense.GetId(), amount)
		}

		before := w.balance(t, role, account)

		w.adjust(t, role, expense.GetId(), when)

		after := w.balance(t, role, account)
		if after-before != want {
			t.Errorf("%s: Account 1 moved %v → %v — want %+v", then, before, after, want)
		}
	})
}

// 48 — expense Rp 500.000 · reduce Rp 100.000 → paying account gets Rp 100.000 back.
func TestExpenseAcceptance_48_AReductionComesBack(t *testing.T) {
	xaCorrects(t, nil, -100_000, 100_000, "paying account gets Rp 100.000 back")
}

// 49 — expense Rp 500.000 · add Rp 50.000 → paying account decreases by Rp 50.000.
func TestExpenseAcceptance_49_AnAdditionLeavesTheAccount(t *testing.T) {
	xaCorrects(t, nil, 50_000, -50_000, "paying account decreases by Rp 50.000")
}

// 53 — take back a cost (expense Rp 500.000 · already reduced to Rp 400.000), the cancel → paying account gets
// Rp 400.000 back.
func TestExpenseAcceptance_53_ACancelGivesTheNetBack(t *testing.T) {
	xaCorrects(t, []float64{-100_000}, -400_000, 400_000, "paying account gets Rp 400.000 back")
}
