package financial_account_v1_test

import (
	"bytes"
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
	"github.com/xuri/excelize/v2"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1connect"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service"
	m "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE ACCOUNT REPORT'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/financial_account/report.md 3, 4, 6, 8, 9, 10,
// 21, 24, 27, 30, 32, 34 — and its `integration` givens whose act is ANOTHER service's event (12 the settlement import's
// withdrawal, 13–14 the restock's payment and cancel, 16 a warehouse transfer's shipping, 17 a custom shipment's
// courier), one test per id (TestReportAcceptance_<id>_…), one subtest per role the given names (`selling:all` = the
// selling owner, admin and CS; `warehouse:all` = the warehouse owner, admin and staff), each from the file's `## seed`
// in a database of its own, the case set up in the role's own team. The report's ExpenseCreate and
// LiabilityPaymentConfirm givens (5, 11, 15, 18, 19, 20) run on the composition root's services:
// backend/cmd/app_development/report_acceptance_test.go.
//
// The WHEN is called as the app serves it: financial_account_service's register behind the validator and the REAL
// access interceptor, the caller's role resolved for their own team. An integration given's producing event is
// delivered to financial_account's REAL consumer as this package's listener tests deliver it — built as the producer
// publishes it — and the role then reads the report.
//
// "The last 1 month" is the report's first window: from a month ago (the day after) to today, Jakarta days. "Before the
// last 1 month" is an account opened 40 days ago with that balance.

// THE SEED: Selling 1 (owner, admin, CS; Shop 1, Shop 2) and Warehouse 1 (owner, admin, staff), both holding Account 1
// (bank BCA), Account 2 (bank BNI), Account 3 (wallet ShopeePay), Account 4 (cash) and Account 5 (bank BCA TikTok),
// at Rp 0 unless the case says otherwise. Ids far from every other test's.
const (
	raSelling1   uint64 = 9_196_601
	raWarehouse1 uint64 = 9_196_602
	raShop1      uint64 = 9_196_611
	raShop2      uint64 = 9_196_612
)

var (
	raSellingAll = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	raWarehouses = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}
	raEveryone   = slices.Concat(raSellingAll, raWarehouses)

	raBCA       = financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA
	raSeedSpecs = []struct {
		name     string
		typ      financial_accountv1.FinancialAccountType
		provider financial_accountv1.FinancialAccountProvider
		suffix   string
	}{
		{"Account 1", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT, raBCA, "01"},
		{"Account 2", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BNI, "02"},
		{"Account 3", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_WALLET, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_SHOPEEPAY, "03"},
		{"Account 4", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_CASH, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_CASH, ""},
		{"Account 5", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT, raBCA, "05"},
	}
)

func raTeamOf(role role_basev1.Role) uint64 {
	if slices.Contains(raWarehouses, role) {
		return raWarehouse1
	}

	return raSelling1
}

func raPerson(role role_basev1.Role) uint64 {
	return 9_196_620 + uint64(role)
}

type raRoles struct{}

func (raRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range raEveryone {
		if raPerson(role) == user && raTeamOf(role) == team {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (raRoles) Invalidate(context.Context, uint64) error { return nil }

// raOpening is a case's balance for a seed account of the role's team, on a day (the seed's is 40 days ago).
type raOpening struct {
	name   string
	amount float64
	on     string
}

// raWorld is one role's run: the seed in its own database, the app's handler chain, and that role's bearer.
type raWorld struct {
	db      *gorm.DB
	svc     *financial_account_v1.Service
	store   *fakeReportExports
	reports financial_accountv1connect.FinancialAccountAnalyticServiceClient
	token   string
	role    role_basev1.Role
	team    uint64
	ids     map[string]uint64 // the role's team's accounts by name
	events  int
}

func raSeed(t *testing.T, role role_basev1.Role, openings ...raOpening) *raWorld {
	t.Helper()

	db := san_testdb.DB(t)
	store := &fakeReportExports{}
	svc := financial_account_v1.NewService(db, shopsOf{raShop1: raSelling1, raShop2: raSelling1}, store, nil)

	w := &raWorld{db: db, svc: svc, store: store, role: role, team: raTeamOf(role), ids: map[string]uint64{}}

	for _, team := range []uint64{raSelling1, raWarehouse1} {
		for _, spec := range raSeedSpecs {
			amount, on := 0.0, day(40)
			for _, o := range openings {
				if team == w.team && o.name == spec.name {
					amount, on = o.amount, o.on
				}
			}

			number := ""
			if spec.suffix != "" {
				number = fmt.Sprintf("%d%s", team, spec.suffix)
			}

			resp, err := svc.FinancialAccountCreate(asAni(), connect.NewRequest(&financial_accountv1.FinancialAccountCreateRequest{
				TeamId:         team,
				Type:           spec.typ,
				Provider:       spec.provider,
				Name:           spec.name,
				AccountNumber:  number,
				OpeningBalance: amount,
				OpeningOn:      on,
			}))
			if err != nil {
				t.Fatalf("seed %s of team %d: %v", spec.name, team, err)
			}

			if team == w.team {
				w.ids[spec.name] = resp.Msg.GetAccount().GetId()
			}
		}
	}

	signer := san_auth.NewSigner("report-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, raRoles{}))

	mux := http.NewServeMux()
	financial_account_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.reports = financial_accountv1connect.NewFinancialAccountAnalyticServiceClient(server.Client(), server.URL)

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   raPerson(role),
		Username:     fmt.Sprintf("seed-%d", raPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	w.token = token

	return w
}

// raEachRole runs a given once per role it names, each from a fresh seed — after checking the WHEN's request_policy
// admits that role.
func raEachRole(t *testing.T, request proto.Message, roles []role_basev1.Role, given func(t *testing.T, role role_basev1.Role)) {
	t.Helper()

	name := string(request.ProtoReflect().Descriptor().FullName())
	admitted := policyRoles(t, name)

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			if !admitted[role.String()] {
				t.Errorf("APP BUG — %s's request_policy refuses %s, which the given names", name, role)
			}

			given(t, role)
		})
	}
}

func raCall[Req, Res any](
	w *raWorld,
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

func raMust[Req, Res any](
	t *testing.T,
	w *raWorld,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) *Res {
	t.Helper()

	res, err := raCall(w, rpc, msg)
	if err != nil {
		if connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", w.role, err)
		}

		t.Fatalf("%s: %v", w.role, err)
	}

	return res
}

// raLastMonth is the report's first window — the last 1 month, Jakarta days.
func raLastMonth() *analytic_basev1.FilterItem {
	from := time.Now().In(jakarta).AddDate(0, -1, 1).Format("2006-01-02")

	return &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_DateRangeFilter{
		DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: from, DateMax: day(0)},
	}}
}

// ── the case's moves, straight on the service (as this package's other tests make them) ──────────────────────────

func (w *raWorld) id(name string) uint64 {
	return w.ids[name]
}

func (w *raWorld) nextEvent() string {
	w.events++

	return fmt.Sprintf("evt-report-acceptance-%d-%d", w.team, w.events)
}

// withdrawal is settlement's withdrawal of a shop into the account it names (a-shop-names-the-account-it-withdraws-into)
// — settlement's row is negative, money leaving the marketplace wallet.
func (w *raWorld) withdrawal(t *testing.T, shop, account uint64, amount float64, on string) {
	t.Helper()

	if account != 0 {
		_, err := shopSet(w.svc, w.team, shop, account)
		if err != nil {
			t.Fatalf("point shop %d at %d: %v", shop, account, err)
		}
	}

	withdraw(t, w.svc, w.nextEvent(), w.team, shop, -amount, on)
}

// expense is expense_service's ExpenseCreated for an electricity cost paid from the account.
func (w *raWorld) expense(t *testing.T, account uint64, amount float64, on string) {
	t.Helper()

	eventID := w.nextEvent()
	expenseID := uint64(w.events)

	err := w.svc.ExpensePaymentHandler()(context.Background(), &eventsv1.Event{
		EventId:     eventID,
		OccurredAt:  timestamppb.Now(),
		AggregateId: fmt.Sprintf("expense:%d", expenseID),
		Message: &eventsv1.Event_ExpenseCreated{ExpenseCreated: &eventsv1.ExpenseCreated{
			ExpenseId: expenseID, TeamId: w.team, Kind: expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL,
			Type: expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, FinanceAccountId: account, Amount: amount, OccurredOn: on,
			ActorId: ani, CreatedAtUnix: time.Now().Unix(),
		}},
	})
	if err != nil {
		t.Fatalf("expense: %v", err)
	}
}

func (w *raWorld) transfer(t *testing.T, from, to uint64, amount float64, on string) {
	t.Helper()

	mustTransfer(t, w.svc, w.team, from, to, amount, on)
}

// ── the report, read as the role ─────────────────────────────────────────────────────────────────────────────────

// data is MetricData of both Finance metrics, as the role.
func (w *raWorld) data(t *testing.T, group analytic_basev1.GroupType, keys *analytic_basev1.MetricKeys, filters ...*analytic_basev1.FilterItem) *financial_accountv1.MetricDataResponse {
	t.Helper()

	return raMust(t, w, w.reports.MetricData, &financial_accountv1.MetricDataRequest{
		TeamId:    w.team,
		GroupBy:   group,
		Filters:   filters,
		Keys:      keys,
		MetricIds: []string{metricChanges, metricTypes},
	})
}

// headline is the report's cards — Account changes' SUMMARY over the window.
func (w *raWorld) headline(t *testing.T, filters ...*analytic_basev1.FilterItem) *financial_accountv1.AccountChangeMetric {
	t.Helper()

	if len(filters) == 0 {
		filters = []*analytic_basev1.FilterItem{raLastMonth()}
	}

	return w.data(t, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil, filters...).GetMetricDatas()[0].GetChangesSummary()
}

// search ranks the keys of a group by Account changes' `change`, largest first, as the report asks.
func (w *raWorld) search(t *testing.T, group analytic_basev1.GroupType) []uint64 {
	t.Helper()

	res := raMust(t, w, w.reports.MetricSearch, &financial_accountv1.MetricSearchRequest{
		TeamId:  w.team,
		GroupBy: group,
		Filters: []*analytic_basev1.FilterItem{raLastMonth()},
		Sort:    &analytic_basev1.MetricSort{MetricId: metricChanges, Field: "change", SortType: analytic_basev1.SortType_SORT_TYPE_DESC},
		Page:    &analytic_basev1.PaginationFilter{Offset: 0, Limit: 200},
	})

	return res.GetKeys().GetIds().GetIds()
}

// ═════ open ══════════════════════════════════════════════════════════════════════════════════════════════════════

// raMovedTheMoney is ids 3–4's case: Account 1 Rp 1.000.000 and Account 3 Rp 500.000 before the last 1 month; in it a
// withdrawal Rp 2.000.000 into Account 1, an expense Rp 300.000 from Account 1, a transfer Rp 400.000 from Account 1 to
// Account 3 — Account 1 moved most.
func raMovedTheMoney(t *testing.T, role role_basev1.Role) *raWorld {
	t.Helper()

	w := raSeed(t, role, raOpening{"Account 1", 1_000_000, day(40)}, raOpening{"Account 3", 500_000, day(40)})

	w.withdrawal(t, raShop1, w.id("Account 1"), 2_000_000, day(6))
	w.expense(t, w.id("Account 1"), 300_000, day(5))
	w.transfer(t, w.id("Account 1"), w.id("Account 3"), 400_000, day(4))

	return w
}

// 3 — selling:all want to know what moved the money, call MetricData → opening balance, at the start of the first day ·
// net change, with its share of the opening balance · transfer nets to zero for the team.
func TestReportAcceptance_3_OpeningNetChangeTransferNetsToZero(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := raMovedTheMoney(t, role)

		h := w.headline(t)

		if h.GetOpeningBalance() != 1_500_000 {
			t.Errorf("opening balance, at the start of the first day: %v — want Rp 1.500.000", h.GetOpeningBalance())
		}

		// The share is the screen's (change ÷ opening, ReportSummary); the read carries both figures it is made of.
		if h.GetChange() != 1_700_000 || h.GetClosingBalance() != h.GetOpeningBalance()+h.GetChange() {
			t.Errorf("net change, with its share of the opening balance: change %v, closing %v — want +Rp 1.700.000 on Rp 1.500.000",
				h.GetChange(), h.GetClosingBalance())
		}

		if h.GetTransfer() != 0 {
			t.Errorf("transfer nets to zero for the team: %v", h.GetTransfer())
		}
	})
}

// 4 — selling:all want to know what moved the money, call MetricSearch → account card: Account 1, biggest of 5
// accounts · provider card: BCA, biggest of 4 providers. The card's *of N* is the ranking's length (ReportSummary): an
// ACCOUNT group holds every account of the team with a row up to the window's end, a quiet one included, and a
// PROVIDER group the providers of those accounts — Account 1 to Account 5 hold BCA, BNI, ShopeePay and cash (Account 5
// is BCA TikTok, so it shares BCA).
func TestReportAcceptance_4_AccountAndProviderCards(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricSearchRequest{}, raSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := raMovedTheMoney(t, role)

		accounts := w.search(t, analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT)
		if len(accounts) == 0 || accounts[0] != w.id("Account 1") {
			t.Errorf("account card: Account 1, biggest: the ranking reads %v — want Account 1 (%d) first", accounts, w.id("Account 1"))
		}

		if len(accounts) != 5 {
			t.Errorf("account card: biggest of 5 accounts: the ranking holds %d (%v)", len(accounts), accounts)
		}

		providers := w.search(t, analytic_basev1.GroupType_GROUP_TYPE_PROVIDER)
		if len(providers) == 0 || providers[0] != uint64(raBCA) {
			t.Errorf("provider card: BCA, biggest: the ranking reads %v — want BCA (%d) first", providers, raBCA)
		}

		if len(providers) != 4 {
			t.Errorf("provider card: biggest of 4 providers: the ranking holds %d (%v)", len(providers), providers)
		}
	})
}

// 6 — selling:all warehouse:all want to know what moved the money (transfer Rp 200.000 from Account 1 to Account 3,
// created today · money moved yesterday), call MetricData → the transfer counted in yesterday's row. Read by day per
// leg: Account 1's yesterday −Rp 200.000, Account 3's +Rp 200.000, today nothing on either.
func TestReportAcceptance_6_TransferCountedOnTheDayTheMoneyMoved(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raEveryone, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role)
		yesterday, today := day(1), day(0)

		w.transfer(t, w.id("Account 1"), w.id("Account 3"), 200_000, yesterday)

		for _, leg := range []struct {
			name string
			want float64
		}{{"Account 1", -200_000}, {"Account 3", 200_000}} {
			rows := w.data(t, analytic_basev1.GroupType_GROUP_TYPE_DAILY, dayKeys(yesterday, today),
				raLastMonth(), accountsFilter(w.id(leg.name))).GetMetricDatas()[0].GetChangesByDay().GetItems()

			if rows[yesterday].GetTransfer() != leg.want || rows[today].GetTransfer() != 0 {
				t.Errorf("the transfer counted in yesterday's row (%s): yesterday %v, today %v — want %v and 0",
					leg.name, rows[yesterday].GetTransfer(), rows[today].GetTransfer(), leg.want)
			}
		}
	})
}

// ═════ columns ═══════════════════════════════════════════════════════════════════════════════════════════════════

// raColumn reads one column of the window's headline.
type raColumn struct {
	name string
	of   func(*financial_accountv1.AccountChangeMetric) float64
}

var (
	raOpeningColumn    = raColumn{"opening balance", (*financial_accountv1.AccountChangeMetric).GetAccountOpening}
	raAdjustmentColumn = raColumn{"adjustment", (*financial_accountv1.AccountChangeMetric).GetAdjustment}
	raCapitalColumn    = raColumn{"capital", (*financial_accountv1.AccountChangeMetric).GetCapital}
	raWithdrawalColumn = raColumn{"withdrawal", (*financial_accountv1.AccountChangeMetric).GetWithdrawal}
	raRestockColumn    = raColumn{"restock", (*financial_accountv1.AccountChangeMetric).GetRestock}
	raExpenseColumn    = raColumn{"expense", (*financial_accountv1.AccountChangeMetric).GetExpense}
)

func raCounted(t *testing.T, w *raWorld, column raColumn, want float64) {
	t.Helper()

	if got := column.of(w.headline(t)); got != want {
		t.Errorf("counted in the %s column: %v — want %v", column.name, got, want)
	}
}

// 8 — selling:all warehouse:all, from create account: Account 1 opening balance Rp 1.000.000 → counted in the opening
// balance column (the account opened inside the window).
func TestReportAcceptance_8_CreateAccountInTheOpeningColumn(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raEveryone, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role, raOpening{"Account 1", 1_000_000, day(3)})

		raCounted(t, w, raOpeningColumn, 1_000_000)
	})
}

// 9 — selling:all warehouse:all, from match balance: a difference found on Account 1, −Rp 10.000 → counted in the
// adjustment column (Account 1 holds Rp 100.000; the bank says Rp 90.000).
func TestReportAcceptance_9_ReconcileInTheAdjustmentColumn(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raEveryone, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role, raOpening{"Account 1", 100_000, day(40)})

		_, err := reconcile(w.svc, w.team, w.id("Account 1"), 90_000, "bank statement")
		if err != nil {
			t.Fatalf("match balance: %v", err)
		}

		raCounted(t, w, raAdjustmentColumn, -10_000)
	})
}

// 10 — selling:all warehouse:all, from add capital: Account 1 +Rp 2.000.000 capital → counted in the capital column.
func TestReportAcceptance_10_CapitalInTheCapitalColumn(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raEveryone, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role)

		capital(t, w.svc, w.team, w.id("Account 1"), financial_accountv1.CapitalDirection_CAPITAL_DIRECTION_IN, 2_000_000, day(2))

		raCounted(t, w, raCapitalColumn, 2_000_000)
	})
}

// 12 — selling:all, from import settlement: Shop 1 withdraws Rp 1.000.000 into Account 1 → counted in the withdrawal
// column. The import posts settlement's withdrawal row (SettlementLogPosted), delivered to financial_account's
// withdrawal consumer.
func TestReportAcceptance_12_SettlementWithdrawalInTheWithdrawalColumn(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role)

		_, err := shopSet(w.svc, w.team, raShop1, w.id("Account 1"))
		if err != nil {
			t.Fatalf("point Shop 1 at Account 1: %v", err)
		}

		err = w.svc.WithdrawalHandler()(context.Background(),
			settlementEvent(w.nextEvent(), w.team, raShop1, settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL, -1_000_000, day(1)))
		if err != nil {
			t.Fatalf("deliver the withdrawal: %v", err)
		}

		raCounted(t, w, raWithdrawalColumn, 1_000_000)
	})
}

// raRestockEvent is inventory's restock event for Selling 1, as it publishes it.
func (w *raWorld) raRestockEvent(message func(restock uint64) any, at time.Time) *eventsv1.Event {
	event := &eventsv1.Event{EventId: w.nextEvent(), OccurredAt: timestamppb.New(at), AggregateId: "restock:9196"}

	switch msg := message(9_196).(type) {
	case *eventsv1.RestockCreated:
		event.Message = &eventsv1.Event_RestockCreated{RestockCreated: msg}
	case *eventsv1.RestockCancelled:
		event.Message = &eventsv1.Event_RestockCancelled{RestockCancelled: msg}
	}

	return event
}

func (w *raWorld) restockPaid(t *testing.T, amount float64, at time.Time) {
	t.Helper()

	err := w.svc.RestockPaymentHandler()(context.Background(), w.raRestockEvent(func(restock uint64) any {
		return &eventsv1.RestockCreated{
			RestockId: restock, TeamId: w.team, WarehouseId: raWarehouse1, FinanceAccountId: w.id("Account 1"),
			Amount: amount, ActorId: ani, CreatedAtUnix: at.Unix(),
		}
	}, at))
	if err != nil {
		t.Fatalf("deliver the restock: %v", err)
	}
}

// 13 — selling:all, from create restock: Rp 300.000 paid from Account 1 → counted in the restock column, as money out.
func TestReportAcceptance_13_RestockPaymentOutInTheRestockColumn(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role)

		w.restockPaid(t, 300_000, time.Now().AddDate(0, 0, -2))

		raCounted(t, w, raRestockColumn, -300_000)
	})
}

// 14 — selling:all, from cancel restock: Rp 300.000 paid from Account 1 · money returned → counted in the restock column,
// as money in. Paid before the window, cancelled inside it: the window's restock column holds the return alone.
func TestReportAcceptance_14_RestockCancelInTheRestockColumn(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role)

		w.restockPaid(t, 300_000, time.Now().AddDate(0, 0, -40))

		cancelled := time.Now().AddDate(0, 0, -1)

		err := w.svc.RestockPaymentHandler()(context.Background(), w.raRestockEvent(func(restock uint64) any {
			return &eventsv1.RestockCancelled{
				RestockId: restock, TeamId: w.team, FinanceAccountId: w.id("Account 1"), Amount: 300_000,
				MoneyReturned: true, ActorId: ani, CancelledAtUnix: cancelled.Unix(),
			}
		}, cancelled))
		if err != nil {
			t.Fatalf("deliver the cancel: %v", err)
		}

		raCounted(t, w, raRestockColumn, 300_000)
	})
}

// 16 — selling:all, from create transfer: shipping Rp 75.000 paid from Account 1 → counted in the expense column
// (a-transfers-shipping-posts-as-an-expense).
func TestReportAcceptance_16_TransferShippingInTheExpenseColumn(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role)
		sent := time.Now().AddDate(0, 0, -2)

		err := w.svc.TransferShippingHandler()(context.Background(), &eventsv1.Event{
			EventId: w.nextEvent(), OccurredAt: timestamppb.New(sent), AggregateId: "warehouse-transfer:9196",
			Message: &eventsv1.Event_WarehouseTransferCreated{WarehouseTransferCreated: &eventsv1.WarehouseTransferCreated{
				TransferId: 9_196, TeamId: w.team, FromWarehouseId: raWarehouse1, ToWarehouseId: raWarehouse1 + 100,
				FinanceAccountId: w.id("Account 1"), Amount: 75_000, ActorId: ani, CreatedAtUnix: sent.Unix(),
			}},
		})
		if err != nil {
			t.Fatalf("deliver the transfer: %v", err)
		}

		raCounted(t, w, raExpenseColumn, -75_000)
	})
}

// 17 — selling:all, from create custom shipment: courier Rp 60.000 paid by the shop from Account 1 → counted in the
// expense column.
func TestReportAcceptance_17_CustomShipmentCourierInTheExpenseColumn(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role)
		sent := time.Now().AddDate(0, 0, -2)

		err := w.svc.CustomShipmentShippingHandler()(context.Background(), &eventsv1.Event{
			EventId: w.nextEvent(), OccurredAt: timestamppb.New(sent), AggregateId: "custom-shipment:9196",
			Message: &eventsv1.Event_CustomShipmentCreated{CustomShipmentCreated: &eventsv1.CustomShipmentCreated{
				CustomShipmentId: 9_196, TeamId: w.team, WarehouseId: raWarehouse1,
				Kind: inventoryv1.CustomShipmentKind_CUSTOM_SHIPMENT_KIND_SAMPLE, Payer: inventoryv1.CustomShipmentPayer_CUSTOM_SHIPMENT_PAYER_TEAM,
				FinanceAccountId: w.id("Account 1"), Amount: 60_000, ActorId: ani, CreatedAtUnix: sent.Unix(),
			}},
		})
		if err != nil {
			t.Fatalf("deliver the custom shipment: %v", err)
		}

		raCounted(t, w, raExpenseColumn, -60_000)
	})
}

// 21 — selling:all, from set account: unknown account Rp 300.000 from Shop 1 · Account 5 already registered · moved into
// Account 5 → counted in the transfer column, out of the unknown account and into Account 5.
func TestReportAcceptance_21_MoveInIsATransfer(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role)

		w.withdrawal(t, raShop1, 0, 300_000, day(3))

		var link m.ShopAccount

		err := w.db.
			Where("shop_id = ?", raShop1).
			Take(&link).
			Error
		if err != nil {
			t.Fatalf("Shop 1 got no unknown account: %v", err)
		}

		unknown := link.AccountID

		_, err = w.svc.FinancialAccountIdentify(asAni(), connect.NewRequest(&financial_accountv1.FinancialAccountIdentifyRequest{
			TeamId: w.team, AccountId: unknown,
			Target: &financial_accountv1.FinancialAccountIdentifyRequest_MoveIntoAccountId{MoveIntoAccountId: w.id("Account 5")},
		}))
		if err != nil {
			t.Fatalf("move into Account 5: %v", err)
		}

		byAccount := w.data(t, analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT, idKeys(unknown, w.id("Account 5")), raLastMonth()).
			GetMetricDatas()[0].GetChangesById().GetItems()

		if byAccount[unknown].GetTransfer() != -300_000 || byAccount[w.id("Account 5")].GetTransfer() != 300_000 {
			t.Errorf("counted in the transfer column, out of the unknown account and into Account 5: unknown %v, Account 5 %v",
				byAccount[unknown].GetTransfer(), byAccount[w.id("Account 5")].GetTransfer())
		}
	})
}

// ═════ periods ═══════════════════════════════════════════════════════════════════════════════════════════════════

// 24 — selling:all warehouse:all want to compare periods (period longer than a year), call MetricData → refused, a year
// at most. 367 days, both ends counted.
func TestReportAcceptance_24_LongerThanAYearRefused(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raEveryone, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role)

		_, err := raCall(w, w.reports.MetricData, &financial_accountv1.MetricDataRequest{
			TeamId:  w.team,
			GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
			Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
				DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: day(366), DateMax: day(0)},
			}}},
			MetricIds: []string{metricChanges},
		})
		if connect.CodeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), "a year at most") {
			t.Errorf("refused, a year at most: got %v", err)
		}
	})
}

// ═════ account ═══════════════════════════════════════════════════════════════════════════════════════════════════

// 27 — selling:all warehouse:all want to see one account's money (Account 1 Rp 1.000.000 and Account 3 Rp 400.000
// before the last 1 month · in it a transfer Rp 250.000 from Account 1 to Account 3 · filter account: Account 1), call
// MetricData → opening balance, net change and closing balance are Account 1's alone · rows hold only Account 1's
// movements, the transfer out included.
func TestReportAcceptance_27_OneAccountsMoneyAlone(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raEveryone, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role, raOpening{"Account 1", 1_000_000, day(40)}, raOpening{"Account 3", 400_000, day(40)})
		moved := day(4)

		w.transfer(t, w.id("Account 1"), w.id("Account 3"), 250_000, moved)

		only := accountsFilter(w.id("Account 1"))

		h := w.headline(t, raLastMonth(), only)
		if h.GetOpeningBalance() != 1_000_000 || h.GetChange() != -250_000 || h.GetClosingBalance() != 750_000 {
			t.Errorf("opening balance, net change and closing balance are Account 1's alone: %v / %v / %v — want Rp 1.000.000 / −Rp 250.000 / Rp 750.000",
				h.GetOpeningBalance(), h.GetChange(), h.GetClosingBalance())
		}

		rows := w.data(t, analytic_basev1.GroupType_GROUP_TYPE_DAILY, dayKeys(day(5), moved, day(3)), raLastMonth(), only).
			GetMetricDatas()[0].GetChangesByDay().GetItems()

		if rows[moved].GetTransfer() != -250_000 || rows[moved].GetClosingBalance() != 750_000 ||
			rows[day(5)].GetClosingBalance() != 1_000_000 || rows[day(3)].GetChange() != 0 {
			t.Errorf("rows hold only Account 1's movements, the transfer out included: %s %v, its neighbours %v · %v",
				moved, rows[moved], rows[day(5)], rows[day(3)])
		}
	})
}

// ═════ detail ════════════════════════════════════════════════════════════════════════════════════════════════════

// 30 — selling:all warehouse:all want to see what the change is made of (Account 1 Rp 2.000.000 and Account 3
// Rp 3.000.000 before the last 1 month · capital Rp 650.000 out of Account 1 · transfer Rp 900.000 from Account 1 to
// Account 3), call MetricSearch → every account ranked by its change, with opening, change and closing.
func TestReportAcceptance_30_AccountsRankedByTheirChange(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricSearchRequest{}, raEveryone, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role, raOpening{"Account 1", 2_000_000, day(40)}, raOpening{"Account 3", 3_000_000, day(40)})

		capital(t, w.svc, w.team, w.id("Account 1"), financial_accountv1.CapitalDirection_CAPITAL_DIRECTION_OUT, 650_000, day(5))
		w.transfer(t, w.id("Account 1"), w.id("Account 3"), 900_000, day(4))

		ranked := w.search(t, analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT)

		all := []uint64{}
		for _, spec := range raSeedSpecs {
			all = append(all, w.id(spec.name))
		}

		if len(ranked) != len(all) || ranked[0] != w.id("Account 3") || ranked[len(ranked)-1] != w.id("Account 1") {
			t.Fatalf("every account ranked by its change: %v — want all %d, Account 3 (+Rp 900.000) first, Account 1 (−Rp 1.550.000) last",
				ranked, len(all))
		}

		figures := w.data(t, analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT, idKeys(ranked...), raLastMonth()).
			GetMetricDatas()[0].GetChangesById().GetItems()

		for _, want := range []struct {
			name                    string
			opening, change, closed float64
		}{
			{"Account 1", 2_000_000, -1_550_000, 450_000},
			{"Account 3", 3_000_000, 900_000, 3_900_000},
			{"Account 2", 0, 0, 0},
		} {
			got := figures[w.id(want.name)]
			if got.GetOpeningBalance() != want.opening || got.GetChange() != want.change || got.GetClosingBalance() != want.closed {
				t.Errorf("with opening, change and closing (%s): %v / %v / %v — want %v / %v / %v", want.name,
					got.GetOpeningBalance(), got.GetChange(), got.GetClosingBalance(), want.opening, want.change, want.closed)
			}
		}

		for i := 1; i < len(ranked); i++ {
			if figures[ranked[i-1]].GetChange() < figures[ranked[i]].GetChange() {
				t.Errorf("every account ranked by its change: %d (%v) before %d (%v)", ranked[i-1],
					figures[ranked[i-1]].GetChange(), ranked[i], figures[ranked[i]].GetChange())
			}
		}
	})
}

// 32 — selling:all want to see what the change is made of (Account 1 Rp 2.000.000 and Account 3 Rp 500.000 before the
// last 1 month · in it a withdrawal Rp 400.000 into Account 1, an expense Rp 650.000 from Account 1, a transfer
// Rp 900.000 from Account 1 to Account 3), call MetricData → movements by type, from opening balance to closing balance.
func TestReportAcceptance_32_MovementsByTypeFromOpeningToClosing(t *testing.T) {
	raEachRole(t, &financial_accountv1.MetricDataRequest{}, raSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role, raOpening{"Account 1", 2_000_000, day(40)}, raOpening{"Account 3", 500_000, day(40)})

		w.withdrawal(t, raShop1, w.id("Account 1"), 400_000, day(6))
		w.expense(t, w.id("Account 1"), 650_000, day(5))
		w.transfer(t, w.id("Account 1"), w.id("Account 3"), 900_000, day(4))

		types := []uint64{
			uint64(financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_WITHDRAWAL),
			uint64(financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_EXPENSE),
			uint64(financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_TRANSFER),
		}

		byType := raMust(t, w, w.reports.MetricData, &financial_accountv1.MetricDataRequest{
			TeamId:    w.team,
			GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_CHANGE_TYPE,
			Filters:   []*analytic_basev1.FilterItem{raLastMonth()},
			Keys:      idKeys(types...),
			MetricIds: []string{metricTypes},
		}).GetMetricDatas()[0].GetTypesById().GetItems()

		if byType[types[0]].GetAmount() != 400_000 || byType[types[1]].GetAmount() != -650_000 || byType[types[2]].GetAmount() != 0 {
			t.Errorf("movements by type: withdrawal %v, expense %v, transfer %v — want +Rp 400.000, −Rp 650.000, 0",
				byType[types[0]].GetAmount(), byType[types[1]].GetAmount(), byType[types[2]].GetAmount())
		}

		h := w.headline(t)

		moved := 0.0
		for _, item := range byType {
			moved += item.GetAmount()
		}

		if h.GetOpeningBalance() != 2_500_000 || h.GetClosingBalance() != 2_250_000 || h.GetOpeningBalance()+moved != h.GetClosingBalance() {
			t.Errorf("from opening balance to closing balance: Rp %v + %v = Rp %v — want Rp 2.500.000 − Rp 250.000 = Rp 2.250.000",
				h.GetOpeningBalance(), moved, h.GetClosingBalance())
		}
	})
}

// ═════ export ════════════════════════════════════════════════════════════════════════════════════════════════════

// 34 — selling:all warehouse:all want to keep the report as a file (breakdown view), call
// FinancialAccountReportExport → one sheet each: per account, per provider and per type.
func TestReportAcceptance_34_BreakdownExportSheets(t *testing.T) {
	raEachRole(t, &financial_accountv1.FinancialAccountReportExportRequest{}, raEveryone, func(t *testing.T, role role_basev1.Role) {
		w := raSeed(t, role, raOpening{"Account 1", 1_000_000, day(40)})

		w.transfer(t, w.id("Account 1"), w.id("Account 3"), 250_000, day(4))

		req := connect.NewRequest(breakdownExport(w.team, raLastMonth()))
		req.Header().Set("Authorization", "Bearer "+w.token)

		stream, err := w.reports.FinancialAccountReportExport(context.Background(), req)
		if err != nil {
			t.Fatalf("export: %v", err)
		}

		for stream.Receive() {
		}

		err = stream.Err()
		if err != nil {
			if connect.CodeOf(err) == connect.CodePermissionDenied {
				t.Fatalf("APP BUG — %s is refused the export: %v", role, err)
			}

			t.Fatalf("export: %v", err)
		}

		_ = stream.Close()

		file, err := excelize.OpenReader(bytes.NewReader(w.store.content))
		if err != nil {
			t.Fatalf("open the exported file: %v", err)
		}
		defer func() { _ = file.Close() }()

		if sheets := file.GetSheetList(); !slices.Equal(sheets, []string{"Per Akun", "Per Penyedia", "Per Jenis"}) {
			t.Errorf("one sheet each: per account, per provider and per type: %v", sheets)
		}
	})
}
