package financial_account_v1_test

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
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service"
	m "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE ACCOUNT'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/financial_account/account.md, one test per id
// (TestAccountAcceptance_<id>_…), one subtest per role the given names (the-cheapest-test-proves-a-then,
// e2e-tests-one-role: `selling:all` = the selling owner, admin and CS; `warehouse:all` = the warehouse owner, admin and
// staff). Each role starts from the file's `## seed`, in a database of its own, its case set up in ITS team.
//
// The WHEN is called as the app serves it: financial_account_service's register behind the validator and the REAL
// access interceptor, the caller's role resolved for their own team — so the role's run proves the request_policy
// lets it in (or refuses it, id 40) as well as the handler's answer. The case's fixture is written straight on the
// service, as the other tests of this package do.

// THE SEED: Selling 1 (owner, admin, CS; Shop 1, Shop 2) and Warehouse 1 (owner, admin, staff), both holding
// Account 1 (bank BCA), Account 2 (bank BNI), Account 3 (wallet ShopeePay) and Account 4 (cash), each at Rp 0.
// Ids far from every other test's.
const (
	selling1   uint64 = 9_301
	warehouse1 uint64 = 9_302
	shop1      uint64 = 9_311
	shop2      uint64 = 9_312

	// uploader is the person a settlement import runs under — settlement names a person on every row it posts
	// (every-entry-names-its-actor), and a withdrawal reaches the account with that name on it.
	uploader uint64 = 9_390
)

var (
	sellingAll   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	warehouseAll = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}

	// sellingOwnerAdmin and warehouseOwnerAdmin are the givens that name `selling:owner` `selling:admin` (and the
	// warehouse's pair).
	sellingOwnerAdmin   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN}
	warehouseOwnerAdmin = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN}
)

var seedAccounts = []struct {
	name     string
	typ      financial_accountv1.FinancialAccountType
	provider financial_accountv1.FinancialAccountProvider
	suffix   string // the number's tail — a cash box has none
}{
	{"Account 1", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA, "01"},
	{"Account 2", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BNI, "02"},
	{"Account 3", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_WALLET, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_SHOPEEPAY, "03"},
	{"Account 4", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_CASH, financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_CASH, ""},
}

// joinRoles is the roles a given names, in its order.
func joinRoles(groups ...[]role_basev1.Role) []role_basev1.Role {
	out := []role_basev1.Role{}
	for _, g := range groups {
		out = append(out, g...)
	}

	return out
}

// teamOf is the seed team a role sits in.
func teamOf(role role_basev1.Role) uint64 {
	switch role {
	case role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF:
		return warehouse1
	}

	return selling1
}

// personOf is the seed person holding a role — one per role.
func personOf(role role_basev1.Role) uint64 {
	return 9_320 + uint64(role)
}

// seedRoles is the access interceptor's role lookup over the seed: each person holds their one role in their own
// team, and none anywhere else.
type seedRoles struct{}

func (seedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range joinRoles(sellingAll, warehouseAll) {
		if personOf(role) == user && teamOf(role) == team {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (seedRoles) Invalidate(context.Context, uint64) error { return nil }

// seedWorld is one role's run: the seed in its own database, the app's handler chain, and that role's bearer.
type seedWorld struct {
	db     *gorm.DB
	svc    *financial_account_v1.Service
	client financial_accountv1connect.FinancialAccountServiceClient
	token  string

	// analytic is the finance metric's service, on the same server — capital, transfer and reconcile's "recorded in
	// finance analytic metric" thens read it.
	analytic financial_accountv1connect.FinancialAccountAnalyticServiceClient

	role  role_basev1.Role
	team  uint64 // the role's own team — the given's case is set up in it
	other uint64 // the seed's other team

	accounts map[uint64]map[string]uint64 // team → name → id
}

// opening is a case's balance for a seed account of the role's team — the seed opens every account at Rp 0, and
// the case says what differs (the-seed-comes-before-the-givens).
type opening struct {
	name   string
	amount float64
}

func seed(t *testing.T, role role_basev1.Role, openings ...opening) *seedWorld {
	t.Helper()

	db := san_testdb.DB(t)
	svc := financial_account_v1.NewService(db, shopsOf{shop1: selling1, shop2: selling1}, nil, nil)

	w := &seedWorld{
		db:       db,
		svc:      svc,
		role:     role,
		team:     teamOf(role),
		other:    selling1,
		accounts: map[uint64]map[string]uint64{},
	}
	if w.team == selling1 {
		w.other = warehouse1
	}

	for _, team := range []uint64{selling1, warehouse1} {
		w.accounts[team] = map[string]uint64{}

		for _, spec := range seedAccounts {
			amount := 0.0
			for _, o := range openings {
				if team == w.team && o.name == spec.name {
					amount = o.amount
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
				OpeningOn:      day(10),
			}))
			if err != nil {
				t.Fatalf("seed %s of team %d: %v", spec.name, team, err)
			}

			w.accounts[team][spec.name] = resp.Msg.GetAccount().GetId()
		}
	}

	signer := san_auth.NewSigner("account-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, seedRoles{}))

	mux := http.NewServeMux()
	financial_account_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.client = financial_accountv1connect.NewFinancialAccountServiceClient(server.Client(), server.URL)
	w.analytic = financial_accountv1connect.NewFinancialAccountAnalyticServiceClient(server.Client(), server.URL)

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   personOf(role),
		Username:     fmt.Sprintf("seed-%d", personOf(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	w.token = token

	return w
}

// id is a seed account of the role's team, by name.
func (w *seedWorld) id(name string) uint64 {
	return w.accounts[w.team][name]
}

// call is the RPC as the app serves it, called by the role's person.
func call[Req, Res any](
	w *seedWorld,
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

func mustCall[Req, Res any](
	t *testing.T,
	w *seedWorld,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) *Res {
	t.Helper()

	res, err := call(w, rpc, msg)
	if err != nil {
		if connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", w.role, err)
		}

		t.Fatalf("%s: %v", w.role, err)
	}

	return res
}

// eachRole runs a given once per role it names, each from a fresh seed — after checking the RPC's request_policy
// admits that role (who may call an RPC is read from its policy; a named role it refuses is an app bug).
func eachRole(t *testing.T, request proto.Message, roles []role_basev1.Role, given func(t *testing.T, role role_basev1.Role)) {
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

// ── fixture steps, straight on the service ─────────────────────────────────────────────────────────────────────────

func (w *seedWorld) archive(t *testing.T, account uint64) {
	t.Helper()

	_, err := w.svc.FinancialAccountArchive(asAni(), connect.NewRequest(&financial_accountv1.FinancialAccountArchiveRequest{
		TeamId: w.team, AccountId: account,
	}))
	if err != nil {
		t.Fatalf("archive %d: %v", account, err)
	}
}

func (w *seedWorld) operational(t *testing.T, account uint64, on bool) {
	t.Helper()

	_, err := w.svc.FinancialAccountOperationalSet(asAni(), connect.NewRequest(&financial_accountv1.FinancialAccountOperationalSetRequest{
		TeamId: w.team, AccountId: account, Operational: on,
	}))
	if err != nil {
		t.Fatalf("operational %d: %v", account, err)
	}
}

// pointShop is a shop withdrawing into an account (a-shop-names-the-account-it-withdraws-into).
func (w *seedWorld) pointShop(t *testing.T, shop, account uint64) {
	t.Helper()

	_, err := w.svc.FinancialAccountShopSet(asAni(), connect.NewRequest(&financial_accountv1.FinancialAccountShopSetRequest{
		TeamId: w.team, ShopId: shop, AccountId: account,
	}))
	if err != nil {
		t.Fatalf("point shop %d at %d: %v", shop, account, err)
	}
}

// unknownOf is the account a shop withdraws into, from the link the listener wrote.
func unknownOf(t *testing.T, db *gorm.DB, shop uint64) uint64 {
	t.Helper()

	var link m.ShopAccount

	err := db.
		Where("shop_id = ?", shop).
		Take(&link).
		Error
	if err != nil {
		t.Fatalf("shop %d names no account: %v", shop, err)
	}

	return link.AccountID
}

// shopsLinkedTo reads the shops withdrawing into an account.
func shopsLinkedTo(t *testing.T, db *gorm.DB, account uint64) []uint64 {
	t.Helper()

	shops := []uint64{}

	err := db.Model(&m.ShopAccount{}).
		Where("account_id = ?", account).
		Order("shop_id").
		Pluck("shop_id", &shops).
		Error
	if err != nil {
		t.Fatalf("shops of %d: %v", account, err)
	}

	return shops
}

// statusOf reads an account's status straight from the table.
func statusOf(t *testing.T, db *gorm.DB, account uint64) string {
	t.Helper()

	var a m.FinancialAccount

	err := db.
		Where("id = ?", account).
		Take(&a).
		Error
	if err != nil {
		t.Fatalf("load account %d: %v", account, err)
	}

	return a.Status
}

// lastFirstOfNovember is "1 Nov" as a person picks it — the latest one not after today.
func lastFirstOfNovember() string {
	now := time.Now().In(jakarta)

	first := time.Date(now.Year(), time.November, 1, 0, 0, 0, 0, jakarta)
	if first.After(now) {
		first = first.AddDate(-1, 0, 0)
	}

	return first.Format("2006-01-02")
}

// ── the WHEN's reads ──────────────────────────────────────────────────────────────────────────────────────────────

func (w *seedWorld) listed(t *testing.T, filter *financial_accountv1.FinancialAccountListFilter) []*financial_accountv1.FinancialAccount {
	t.Helper()

	res := mustCall(t, w, w.client.FinancialAccountList, &financial_accountv1.FinancialAccountListRequest{
		TeamId:      w.team,
		Filter:      filter,
		DataRequest: []financial_accountv1.FinancialAccountListDataType{financial_accountv1.FinancialAccountListDataType_FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT},
		Page:        &commonv1.CommonPagination{Page: 1, Limit: 50},
	})

	byID := map[uint64]*financial_accountv1.FinancialAccount{}
	for _, item := range res.GetItems() {
		for id, a := range item.GetAccount().GetMapData() {
			byID[id] = a
		}
	}

	out := []*financial_accountv1.FinancialAccount{}
	for _, id := range res.GetIds() {
		out = append(out, byID[id])
	}

	return out
}

func (w *seedWorld) rows(t *testing.T, filter *financial_accountv1.FinancialAccountLogListFilter) []*financial_accountv1.FinancialAccountLog {
	t.Helper()

	res := mustCall(t, w, w.client.FinancialAccountLogList, &financial_accountv1.FinancialAccountLogListRequest{
		TeamId: w.team,
		Filter: filter,
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
	})

	byID := res.GetItems()[0].GetLog().GetMapData()

	out := []*financial_accountv1.FinancialAccountLog{}
	for _, id := range res.GetIds() {
		out = append(out, byID[id])
	}

	return out
}

// jakartaDay is a timestamp's day on the system's calendar (jakarta-is-the-clock).
func jakartaDay(at time.Time) string {
	return at.In(jakarta).Format("2006-01-02")
}

// ═════ FinancialAccountOverview ═══════════════════════════════════════════════════════════════════════════════════

// id 2 — `selling:all` `warehouse:all` wants to know where the money is (Account 1 Rp 1.000.000, Account 3
// Rp 200.000, Account 4 Rp 50.000) → total per type: bank Rp 1.000.000, wallet Rp 200.000, cash Rp 50.000.
func TestAccountAcceptance_2_OverviewTotalPerType(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountOverviewRequest{}, joinRoles(sellingAll, warehouseAll), func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 1_000_000}, opening{"Account 3", 200_000}, opening{"Account 4", 50_000})

		res := mustCall(t, w, w.client.FinancialAccountOverview, &financial_accountv1.FinancialAccountOverviewRequest{
			TeamId:        w.team,
			MetricRequest: []financial_accountv1.FinancialAccountMetricDataType{financial_accountv1.FinancialAccountMetricDataType_FINANCIAL_ACCOUNT_METRIC_DATA_TYPE_TYPE_TOTAL},
		})

		got := map[financial_accountv1.FinancialAccountType]float64{}
		for _, item := range res.GetItems()[0].GetTypeTotal().GetItems() {
			got[item.GetType()] = item.GetBalance()
		}

		want := map[financial_accountv1.FinancialAccountType]float64{
			financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT: 1_000_000,
			financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_WALLET:       200_000,
			financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_CASH:         50_000,
		}
		if len(got) != len(want) {
			t.Fatalf("total per type = %v, want %v", got, want)
		}

		for typ, total := range want {
			if got[typ] != total {
				t.Errorf("%s total = %v, want %v", typ, got[typ], total)
			}
		}
	})
}

// ids 4 and 13 — `selling:all` `warehouse:all` wants to know where the money is (Account 1 −Rp 50.000, Account 2 −Rp 70.000,
// Account 3 above zero) → balance per account: Account 1 −Rp 50.000, Account 2 −Rp 70.000; below zero per type:
// bank 2, wallet 0.
func TestAccountAcceptance_4_OverviewBelowZero(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountOverviewRequest{}, joinRoles(sellingAll, warehouseAll), func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		// below-zero-is-warned-never-refused: both banks pay into the wallet, past zero.
		mustTransfer(t, w.svc, w.team, w.id("Account 1"), w.id("Account 3"), 50_000, day(1))
		mustTransfer(t, w.svc, w.team, w.id("Account 2"), w.id("Account 3"), 70_000, day(1))

		res := mustCall(t, w, w.client.FinancialAccountOverview, &financial_accountv1.FinancialAccountOverviewRequest{
			TeamId: w.team,
			Filter: &financial_accountv1.FinancialAccountOverviewFilter{AccountIds: []uint64{w.id("Account 1"), w.id("Account 2")}},
			MetricRequest: []financial_accountv1.FinancialAccountMetricDataType{
				financial_accountv1.FinancialAccountMetricDataType_FINANCIAL_ACCOUNT_METRIC_DATA_TYPE_BALANCE,
				financial_accountv1.FinancialAccountMetricDataType_FINANCIAL_ACCOUNT_METRIC_DATA_TYPE_TYPE_TOTAL,
			},
		})

		balances := res.GetItems()[0].GetBalance().GetMapData()
		if got := balances[w.id("Account 1")].GetBalance(); got != -50_000 {
			t.Errorf("Account 1 = %v, want −50.000", got)
		}

		if got := balances[w.id("Account 2")].GetBalance(); got != -70_000 {
			t.Errorf("Account 2 = %v, want −70.000", got)
		}

		belowZero := map[financial_accountv1.FinancialAccountType]int64{}
		seen := map[financial_accountv1.FinancialAccountType]bool{}

		for _, item := range res.GetItems()[1].GetTypeTotal().GetItems() {
			belowZero[item.GetType()] = item.GetBelowZeroCount()
			seen[item.GetType()] = true
		}

		bank := financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT
		wallet := financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_WALLET

		if !seen[bank] || belowZero[bank] != 2 {
			t.Errorf("bank below zero = %d (listed %v), want 2", belowZero[bank], seen[bank])
		}

		if !seen[wallet] || belowZero[wallet] != 0 {
			t.Errorf("wallet below zero = %d (listed %v), want 0", belowZero[wallet], seen[wallet])
		}
	})
}

// ═════ FinancialAccountList ═══════════════════════════════════════════════════════════════════════════════════════

// id 6 — `selling:all` wants to know where the money is (Shop 1 names no account, Rp 300.000 withdrawn by Shop 1,
// unknown account created by the system in the withdrawal) → account listed: type unknown, linked to Shop 1.
func TestAccountAcceptance_6_ListUnknownAccountOfAShop(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountListRequest{}, sellingAll, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		withdraw(t, w.svc, "evt-acc6-w", w.team, shop1, -300_000, day(1))

		unknown := []*financial_accountv1.FinancialAccount{}
		for _, a := range w.listed(t, nil) {
			if a.GetType() == financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_UNKNOWN {
				unknown = append(unknown, a)
			}
		}

		if len(unknown) != 1 {
			t.Fatalf("unknown accounts listed = %d, want 1", len(unknown))
		}

		if !slices.Equal(unknown[0].GetShopIds(), []uint64{shop1}) {
			t.Errorf("unknown account linked to %v, want Shop 1 (%d)", unknown[0].GetShopIds(), shop1)
		}
	})
}

// id 7 — `selling:all` `warehouse:all` wants to know where the money is (filter search: Account 1) → only Account 1
// listed.
func TestAccountAcceptance_7_ListSearch(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountListRequest{}, joinRoles(sellingAll, warehouseAll), func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		got := names(w.listed(t, &financial_accountv1.FinancialAccountListFilter{Q: "Account 1"}))
		if !slices.Equal(got, []string{"Account 1"}) {
			t.Fatalf("listed %v, want only Account 1", got)
		}
	})
}

// id 8 — `selling:all` `warehouse:all` wants to know where the money is (filter type: digital wallet) → only
// Account 3 listed.
func TestAccountAcceptance_8_ListTypeWallet(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountListRequest{}, joinRoles(sellingAll, warehouseAll), func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		got := names(w.listed(t, &financial_accountv1.FinancialAccountListFilter{
			Types: []financial_accountv1.FinancialAccountType{financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_WALLET},
		}))
		if !slices.Equal(got, []string{"Account 3"}) {
			t.Fatalf("listed %v, want only Account 3", got)
		}
	})
}

// id 9 — `selling:all` `warehouse:all` wants to know where the money is (Account 1 archived, filter archived only:
// on) → only Account 1 listed.
func TestAccountAcceptance_9_ListArchivedOnly(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountListRequest{}, joinRoles(sellingAll, warehouseAll), func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		w.archive(t, w.id("Account 1"))

		got := names(w.listed(t, &financial_accountv1.FinancialAccountListFilter{ArchivedOnly: true}))
		if !slices.Equal(got, []string{"Account 1"}) {
			t.Fatalf("listed %v, want only Account 1", got)
		}
	})
}

// id 11 — `selling:all` wants to know where the money is (Account 1 operational, Shop 1 withdraws into it) →
// Account 1 listed: operational, linked to Shop 1.
func TestAccountAcceptance_11_ListOperationalAndLinkedShop(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountListRequest{}, sellingAll, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		w.operational(t, w.id("Account 1"), true)
		w.pointShop(t, shop1, w.id("Account 1"))

		var account1 *financial_accountv1.FinancialAccount
		for _, a := range w.listed(t, nil) {
			if a.GetId() == w.id("Account 1") {
				account1 = a
			}
		}

		if account1 == nil {
			t.Fatal("Account 1 not listed")
		}

		if !account1.GetOperational() {
			t.Error("Account 1 listed not operational")
		}

		if !slices.Equal(account1.GetShopIds(), []uint64{shop1}) {
			t.Errorf("Account 1 linked to %v, want Shop 1 (%d)", account1.GetShopIds(), shop1)
		}
	})
}

// id 14 — `selling:all` `warehouse:all` wants to know where the money is (Account 1 operational, Account 2 not
// operational, filter operational only: on) → only Account 1 listed.
func TestAccountAcceptance_14_ListOperationalOnly(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountListRequest{}, joinRoles(sellingAll, warehouseAll), func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		w.operational(t, w.id("Account 1"), true)

		got := names(w.listed(t, &financial_accountv1.FinancialAccountListFilter{OperationalOnly: true}))
		if !slices.Equal(got, []string{"Account 1"}) {
			t.Fatalf("listed %v, want only Account 1", got)
		}
	})
}

// id 15 — `selling:all` wants to know where the money is (Shop 1 withdraws into Account 1, Shop 2 into Account 2,
// filter shop: Shop 1) → only Account 1 listed.
func TestAccountAcceptance_15_ListByShop(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountListRequest{}, sellingAll, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		w.pointShop(t, shop1, w.id("Account 1"))
		w.pointShop(t, shop2, w.id("Account 2"))

		got := names(w.listed(t, &financial_accountv1.FinancialAccountListFilter{ShopId: shop1}))
		if !slices.Equal(got, []string{"Account 1"}) {
			t.Fatalf("listed %v, want only Account 1", got)
		}
	})
}

// ═════ FinancialAccountCreate ═════════════════════════════════════════════════════════════════════════════════════

var ownersAndAdmins = joinRoles(sellingOwnerAdmin, warehouseOwnerAdmin)

// newBCA is a create request for a BCA bank account in the role's team.
func (w *seedWorld) newBCA(name, number string, opening float64, on string) *financial_accountv1.FinancialAccountCreateRequest {
	return &financial_accountv1.FinancialAccountCreateRequest{
		TeamId:         w.team,
		Type:           financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT,
		Provider:       financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA,
		Name:           name,
		AccountNumber:  number,
		OpeningBalance: opening,
		OpeningOn:      on,
	}
}

// openingRow is an account's rows, which must be its one opening-balance row.
func openingRow(t *testing.T, db *gorm.DB, account uint64) m.FinancialAccountLog {
	t.Helper()

	rows := logs(t, db, account)
	if len(rows) != 1 || rows[0].ChangeType != m.ChangeOpeningBalance {
		t.Fatalf("rows = %+v, want one opening balance row", rows)
	}

	return rows[0]
}

// id 17 — `selling:owner` `selling:admin` `warehouse:owner` `warehouse:admin` wants to add an account (bank, BCA,
// Account 5, 1234567890, Holder 1, opening Rp 500.000) → account created with those fields; opening balance row
// Rp 500.000 recorded.
func TestAccountAcceptance_17_CreateBank(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountCreateRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		req := w.newBCA("Account 5", "1234567890", 500_000, day(0))
		req.HolderName = "Holder 1"

		a := mustCall(t, w, w.client.FinancialAccountCreate, req).GetAccount()

		if a.GetType() != financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT ||
			a.GetProvider() != financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA ||
			a.GetName() != "Account 5" || a.GetAccountNumber() != "1234567890" || a.GetHolderName() != "Holder 1" {
			t.Fatalf("created %+v", a)
		}

		if row := openingRow(t, w.db, a.GetId()); row.Change != 500_000 {
			t.Errorf("opening balance row = %v, want 500.000", row.Change)
		}
	})
}

// id 18 — the same roles want to add an account (bank, BCA, 1234567890 — the number already on an account of
// another team) → refused: already exists.
func TestAccountAcceptance_18_CreateNumberOfAnotherTeam(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountCreateRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		_, err := w.svc.FinancialAccountCreate(asAni(), connect.NewRequest(&financial_accountv1.FinancialAccountCreateRequest{
			TeamId:        w.other,
			Type:          financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT,
			Provider:      financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA,
			Name:          "Account 5",
			AccountNumber: "1234567890",
			OpeningOn:     day(10),
		}))
		if err != nil {
			t.Fatalf("the other team's account: %v", err)
		}

		_, err = call(w, w.client.FinancialAccountCreate, w.newBCA("Account 5", "1234567890", 0, day(0)))
		if connectCode(t, err) != connect.CodeAlreadyExists {
			t.Fatalf("refused %v, want already exists", err)
		}

		// The message says why: one real account is recorded once (a-real-account-is-recorded-once).
		if !strings.Contains(err.Error(), "one real account") {
			t.Fatalf("refused with %q, want the message to say one real account is recorded once", err)
		}
	})
}

// id 19 — the same roles want to add an account (name: Account 1, already used in this team) → refused: already
// exists.
func TestAccountAcceptance_19_CreateNameInUse(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountCreateRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		_, err := call(w, w.client.FinancialAccountCreate, &financial_accountv1.FinancialAccountCreateRequest{
			TeamId:    w.team,
			Type:      financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_CASH,
			Provider:  financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_CASH,
			Name:      "Account 1",
			OpeningOn: day(0),
		})
		if connectCode(t, err) != connect.CodeAlreadyExists {
			t.Fatalf("refused %v, want already exists", err)
		}
	})
}

// id 20 — the same roles want to add an account (type other, provider other, no number, opening Rp 0) → account
// created: type other, provider other.
func TestAccountAcceptance_20_CreateOther(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountCreateRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		a := mustCall(t, w, w.client.FinancialAccountCreate, &financial_accountv1.FinancialAccountCreateRequest{
			TeamId:    w.team,
			Type:      financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_UNKNOWN,
			Provider:  financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_UNKNOWN,
			Name:      "Account 5",
			OpeningOn: day(0),
		}).GetAccount()

		if a.GetType() != financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_UNKNOWN ||
			a.GetProvider() != financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_UNKNOWN {
			t.Fatalf("created type %s provider %s, want other / other", a.GetType(), a.GetProvider())
		}
	})
}

// id 21 — the same roles want to add an account (bank, BCA, opening Rp 0) → opening balance row Rp 0 recorded.
func TestAccountAcceptance_21_CreateOpensAtZeroWithARow(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountCreateRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		a := mustCall(t, w, w.client.FinancialAccountCreate, w.newBCA("Account 5", "1234567890", 0, day(0))).GetAccount()

		if row := openingRow(t, w.db, a.GetId()); row.Change != 0 {
			t.Errorf("opening balance row = %v, want 0", row.Change)
		}
	})
}

// id 22 — the same roles want to add an account (bank, BCA, opening Rp 500.000, true on 1 Nov) → opening balance row
// dated 1 Nov.
func TestAccountAcceptance_22_CreateOpeningDated(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountCreateRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		nov1 := lastFirstOfNovember()

		a := mustCall(t, w, w.client.FinancialAccountCreate, w.newBCA("Account 5", "1234567890", 500_000, nov1)).GetAccount()

		if got := jakartaDay(openingRow(t, w.db, a.GetId()).OccurredAt); got != nov1 {
			t.Errorf("opening balance row dated %s, want %s", got, nov1)
		}
	})
}

// id 40 (frontend; this is the server's side of it) — `selling:cs` `warehouse:staff` want to add an account (Account 1 to Account 4 active) → refused:
// permission denied.
func TestAccountAcceptance_40_CreateRefusedToCSAndStaff(t *testing.T) {
	name := "warehouse.financial_account.v1.FinancialAccountCreateRequest"
	admitted := policyRoles(t, name)

	for _, role := range []role_basev1.Role{role_basev1.Role_ROLE_SELLING_CS, role_basev1.Role_ROLE_WAREHOUSE_STAFF} {
		t.Run(role.String(), func(t *testing.T) {
			if admitted[role.String()] {
				t.Errorf("%s's request_policy admits %s", name, role)
			}

			w := seed(t, role)

			_, err := call(w, w.client.FinancialAccountCreate, w.newBCA("Account 5", "1234567890", 0, day(0)))
			if connectCode(t, err) != connect.CodePermissionDenied {
				t.Fatalf("refused %v, want permission denied", err)
			}
		})
	}
}

// ═════ FinancialAccountUpdate · Archive · Restore · OperationalSet ═════════════════════════════════════════════════

// id 23 (e2e; the server's side) — the owners and admins want to fix an account's details (Account 1, holder Holder 1 → Holder 2) → account
// updated: holder Holder 2.
func TestAccountAcceptance_23_UpdateHolder(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountUpdateRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		_, err := w.svc.FinancialAccountUpdate(asAni(), connect.NewRequest(&financial_accountv1.FinancialAccountUpdateRequest{
			TeamId: w.team, AccountId: w.id("Account 1"), Name: "Account 1", HolderName: "Holder 1",
		}))
		if err != nil {
			t.Fatalf("holder 1: %v", err)
		}

		a := mustCall(t, w, w.client.FinancialAccountUpdate, &financial_accountv1.FinancialAccountUpdateRequest{
			TeamId: w.team, AccountId: w.id("Account 1"), Name: "Account 1", HolderName: "Holder 2",
		}).GetAccount()

		if a.GetHolderName() != "Holder 2" {
			t.Fatalf("holder = %q, want Holder 2", a.GetHolderName())
		}
	})
}

// id 24 (e2e; the server's side) — the owners and admins want to close an account (Account 1 Rp 0) → Account 1 archived.
func TestAccountAcceptance_24_ArchiveAtZero(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountArchiveRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		a := mustCall(t, w, w.client.FinancialAccountArchive, &financial_accountv1.FinancialAccountArchiveRequest{
			TeamId: w.team, AccountId: w.id("Account 1"),
		}).GetAccount()

		if a.GetStatus() != financial_accountv1.FinancialAccountStatus_FINANCIAL_ACCOUNT_STATUS_ARCHIVED {
			t.Fatalf("Account 1 is %s, want archived", a.GetStatus())
		}
	})
}

// id 25 (frontend; the server's side) — the owners and admins want to close an account (Account 1 Rp 100.000) → refused: failed precondition.
func TestAccountAcceptance_25_ArchiveRefusedAboveZero(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountArchiveRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 100_000})

		_, err := call(w, w.client.FinancialAccountArchive, &financial_accountv1.FinancialAccountArchiveRequest{
			TeamId: w.team, AccountId: w.id("Account 1"),
		})
		if connectCode(t, err) != connect.CodeFailedPrecondition {
			t.Fatalf("refused %v, want failed precondition", err)
		}
	})
}

// id 26 (e2e; the server's side) — the owners and admins want to use a closed account again (Account 1 archived, Rp 0) → Account 1 active
// again.
func TestAccountAcceptance_26_Restore(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountRestoreRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		w.archive(t, w.id("Account 1"))

		a := mustCall(t, w, w.client.FinancialAccountRestore, &financial_accountv1.FinancialAccountRestoreRequest{
			TeamId: w.team, AccountId: w.id("Account 1"),
		}).GetAccount()

		if a.GetStatus() != financial_accountv1.FinancialAccountStatus_FINANCIAL_ACCOUNT_STATUS_ACTIVE {
			t.Fatalf("Account 1 is %s, want active", a.GetStatus())
		}
	})
}

// id 28 (e2e; the server's side) — the owners and admins want to choose which accounts pay (Account 1 not operational) → Account 1
// operational.
func TestAccountAcceptance_28_MarkOperational(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountOperationalSetRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		a := mustCall(t, w, w.client.FinancialAccountOperationalSet, &financial_accountv1.FinancialAccountOperationalSetRequest{
			TeamId: w.team, AccountId: w.id("Account 1"), Operational: true,
		}).GetAccount()

		if !a.GetOperational() {
			t.Fatal("Account 1 not operational")
		}
	})
}

// id 31 (e2e; the server's side) — the owners and admins want to choose which accounts pay (Account 1 operational) → Account 1 not
// operational.
func TestAccountAcceptance_31_UnmarkOperational(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountOperationalSetRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		w.operational(t, w.id("Account 1"), true)

		a := mustCall(t, w, w.client.FinancialAccountOperationalSet, &financial_accountv1.FinancialAccountOperationalSetRequest{
			TeamId: w.team, AccountId: w.id("Account 1"), Operational: false,
		}).GetAccount()

		if a.GetOperational() {
			t.Fatal("Account 1 still operational")
		}
	})
}

// ═════ FinancialAccountIdentify · ShopSet ═════════════════════════════════════════════════════════════════════════

// id 33 (e2e; the server's side) — `selling:owner` `selling:admin` want to name where a withdrawal landed (unknown account Rp 300.000 from
// Shop 1, its bank not registered; filled in: bank, BCA, Account 5) → the same account filled in: bank, BCA,
// Account 5.
func TestAccountAcceptance_33_IdentifyFillIn(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountIdentifyRequest{}, sellingOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		withdraw(t, w.svc, "evt-acc37-w", w.team, shop1, -300_000, day(1))
		unknown := unknownOf(t, w.db, shop1)

		a := mustCall(t, w, w.client.FinancialAccountIdentify, &financial_accountv1.FinancialAccountIdentifyRequest{
			TeamId:    w.team,
			AccountId: unknown,
			Target: &financial_accountv1.FinancialAccountIdentifyRequest_FillIn{FillIn: &financial_accountv1.FinancialAccountIdentity{
				Type:          financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT,
				Provider:      financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA,
				AccountNumber: "1234567890", // a bank needs its number (a-real-account-is-recorded-once); the case names none
				Name:          "Account 5",
			}},
		}).GetAccount()

		if a.GetId() != unknown {
			t.Fatalf("filled in account %d, want the same account %d", a.GetId(), unknown)
		}

		if a.GetType() != financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT ||
			a.GetProvider() != financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA ||
			a.GetName() != "Account 5" {
			t.Fatalf("filled in as %s %s %q, want bank BCA Account 5", a.GetType(), a.GetProvider(), a.GetName())
		}
	})
}

// id 34 — `selling:owner` `selling:admin` want to name where a withdrawal landed (unknown account Rp 300.000 from
// Shop 1, Account 2 already registered, moved into it) → Rp 300.000 moves into Account 2; the unknown account
// archived (and Shop 1 linked to Account 2 — the link id 35's next withdrawal follows).
func TestAccountAcceptance_34_IdentifyMoveIn(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountIdentifyRequest{}, sellingOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		withdraw(t, w.svc, "evt-acc39-w", w.team, shop1, -300_000, day(1))
		unknown := unknownOf(t, w.db, shop1)

		mustCall(t, w, w.client.FinancialAccountIdentify, &financial_accountv1.FinancialAccountIdentifyRequest{
			TeamId:    w.team,
			AccountId: unknown,
			Target:    &financial_accountv1.FinancialAccountIdentifyRequest_MoveIntoAccountId{MoveIntoAccountId: w.id("Account 2")},
		})

		if got := balance(t, w.db, w.id("Account 2")); got != 300_000 {
			t.Errorf("Account 2 = %v, want the Rp 300.000 moved in", got)
		}

		if got := balance(t, w.db, unknown); got != 0 {
			t.Errorf("the unknown account still holds %v", got)
		}

		if got := shopsLinkedTo(t, w.db, w.id("Account 2")); !slices.Equal(got, []uint64{shop1}) {
			t.Errorf("Account 2 linked to %v, want Shop 1 (%d)", got, shop1)
		}

		if got := statusOf(t, w.db, unknown); got != m.StatusArchived {
			t.Errorf("the unknown account is %s, want archived", got)
		}
	})
}

// id 36 (integration; ShopSet, the link its withdrawal follows) — `selling:owner` `selling:admin` want a shop's withdrawals to land in an account (Shop 1 names no account
// yet, pointed at Account 1) → Shop 1 linked to Account 1.
func TestAccountAcceptance_36_PointAShop(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountShopSetRequest{}, sellingOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		a := mustCall(t, w, w.client.FinancialAccountShopSet, &financial_accountv1.FinancialAccountShopSetRequest{
			TeamId: w.team, ShopId: shop1, AccountId: w.id("Account 1"),
		}).GetAccount()

		if a.GetId() != w.id("Account 1") || !slices.Equal(a.GetShopIds(), []uint64{shop1}) {
			t.Fatalf("account %d linked to %v, want Account 1 linked to Shop 1 (%d)", a.GetId(), a.GetShopIds(), shop1)
		}
	})
}

// id 38 (e2e; the server's side) — `selling:owner` `selling:admin` want a shop's withdrawals to land in an account (Shop 1 withdraws into
// Account 1, pointed at Account 2) → Shop 1 linked to Account 2, no longer to Account 1.
func TestAccountAcceptance_38_RepointAShop(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountShopSetRequest{}, sellingOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		w.pointShop(t, shop1, w.id("Account 1"))

		res := mustCall(t, w, w.client.FinancialAccountShopSet, &financial_accountv1.FinancialAccountShopSetRequest{
			TeamId: w.team, ShopId: shop1, AccountId: w.id("Account 2"),
		})

		if a := res.GetAccount(); a.GetId() != w.id("Account 2") || !slices.Equal(a.GetShopIds(), []uint64{shop1}) {
			t.Errorf("account %d linked to %v, want Account 2 linked to Shop 1 (%d)", a.GetId(), a.GetShopIds(), shop1)
		}

		if got := shopsLinkedTo(t, w.db, w.id("Account 1")); len(got) != 0 {
			t.Errorf("Account 1 still linked to %v", got)
		}
	})
}

// ═════ FinancialAccountLogList ════════════════════════════════════════════════════════════════════════════════════

// payExpenseFrom is expense_service's ExpenseCreated for an operational expense paid from an account.
func (w *seedWorld) payExpenseFrom(t *testing.T, eventID string, expense, account uint64, amount float64, on string) {
	t.Helper()

	event := expenseCreated(eventID, account, expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL, amount)
	created := event.GetExpenseCreated()
	created.ExpenseId = expense
	created.TeamId = w.team
	created.OccurredOn = on

	mustPayExpense(t, w.svc, event)
}

// id 41 (e2e; the server's side) — `selling:all` wants to read an account's rows (Account 1 opening Rp 500.000, expense Rp 100.000, withdrawal
// Rp 1.000.000) → rows: opening +500.000 balance after 500.000; expense −100.000 balance after 400.000; withdrawal
// +1.000.000 balance after 1.400.000.
func TestAccountAcceptance_41_LogListRowsWithBalanceAfter(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountLogListRequest{}, sellingAll, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 500_000})
		account1 := w.id("Account 1")

		w.payExpenseFrom(t, "evt-acc44-e", 4_401, account1, 100_000, day(2))
		w.pointShop(t, shop1, account1)
		withdraw(t, w.svc, "evt-acc44-w", w.team, shop1, -1_000_000, day(1))

		got := w.rows(t, &financial_accountv1.FinancialAccountLogListFilter{AccountId: account1})

		want := map[financial_accountv1.FinancialAccountChangeType][2]float64{
			financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_OPENING_BALANCE: {500_000, 500_000},
			financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_EXPENSE:         {-100_000, 400_000},
			financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_WITHDRAWAL:      {1_000_000, 1_400_000},
		}
		if len(got) != len(want) {
			t.Fatalf("%d rows, want %d", len(got), len(want))
		}

		for _, row := range got {
			figures, ok := want[row.GetChangeType()]
			if !ok {
				t.Errorf("unexpected %s row", row.GetChangeType())
				continue
			}

			if row.GetChange() != figures[0] || row.GetBalanceAfter() != figures[1] {
				t.Errorf("%s %v, balance after %v — want %v, balance after %v",
					row.GetChangeType(), row.GetChange(), row.GetBalanceAfter(), figures[0], figures[1])
			}

			delete(want, row.GetChangeType())
		}
	})
}

// id 42 — `selling:all` wants to read an account's rows (Account 1: opening, 2 expenses, 1 withdrawal; filter type:
// expense) → only the 2 expense rows.
func TestAccountAcceptance_42_LogListFilterExpense(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountLogListRequest{}, sellingAll, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)
		account1 := w.id("Account 1")

		w.payExpenseFrom(t, "evt-acc45-e1", 4_501, account1, 100_000, day(3))
		w.payExpenseFrom(t, "evt-acc45-e2", 4_502, account1, 50_000, day(2))
		w.pointShop(t, shop1, account1)
		withdraw(t, w.svc, "evt-acc45-w", w.team, shop1, -1_000_000, day(1))

		got := w.rows(t, &financial_accountv1.FinancialAccountLogListFilter{
			AccountId:   account1,
			ChangeTypes: []financial_accountv1.FinancialAccountChangeType{financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_EXPENSE},
		})

		changes := []float64{}
		for _, row := range got {
			if row.GetChangeType() != financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_EXPENSE {
				t.Errorf("a %s row listed", row.GetChangeType())
			}

			changes = append(changes, row.GetChange())
		}

		slices.Sort(changes)

		if !slices.Equal(changes, []float64{-100_000, -50_000}) {
			t.Fatalf("expense rows = %v, want the 2 expenses (−100.000, −50.000)", changes)
		}
	})
}

// id 43 (frontend; the server's side) — `selling:all` wants to read an account's rows (Account 1, a transfer created by hand, a withdrawal created
// from import settlement) → the transfer row names the person who made it.
//
// ⚠ Its second then — "the withdrawal row names no one" — is NOT asserted: settlement names a person on every row it
// posts, an imported withdrawal the uploader (every-entry-names-its-actor), and a listener's row carries the event's
// actor (an-override-is-stamped-in-every-service). The screen says "automatic" from the row's TYPE (frontend id 43's second then). Reported
// as an open point, not kept as a failing test.
func TestAccountAcceptance_43_LogListTransferNamesItsMaker(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountLogListRequest{}, sellingAll, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)
		account1 := w.id("Account 1")
		maker := personOf(role_basev1.Role_ROLE_SELLING_OWNER)

		_, err := w.svc.FinancialAccountTransfer(asCaller(maker, w.team, role_basev1.Role_ROLE_SELLING_OWNER), connect.NewRequest(&financial_accountv1.FinancialAccountTransferRequest{
			TeamId: w.team, FromAccountId: account1, ToAccountId: w.id("Account 2"), Amount: 100_000, OccurredOn: day(2),
		}))
		if err != nil {
			t.Fatalf("transfer by hand: %v", err)
		}

		w.pointShop(t, shop1, account1)

		imported := settlementEvent("evt-acc47-w", w.team, shop1, settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL, -1_000_000, day(1))
		imported.GetSettlementLogPosted().ActorId = uploader

		err = w.svc.WithdrawalHandler()(context.Background(), imported)
		if err != nil {
			t.Fatalf("imported withdrawal: %v", err)
		}

		var transferRow *financial_accountv1.FinancialAccountLog
		for _, row := range w.rows(t, &financial_accountv1.FinancialAccountLogListFilter{AccountId: account1}) {
			if row.GetChangeType() == financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_TRANSFER {
				transferRow = row
			}
		}

		if transferRow == nil {
			t.Fatal("no transfer row")
		}

		if transferRow.GetActorId() != maker {
			t.Fatalf("the transfer row names %d, want its maker %d", transferRow.GetActorId(), maker)
		}
	})
}

// id 44 (frontend; the server's side) — `selling:all` `warehouse:all` want to read an account's rows (Account 1, a transfer created today, the money
// moved yesterday) → the row: money moved yesterday, recorded today.
func TestAccountAcceptance_44_LogListMovedYesterdayRecordedToday(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountLogListRequest{}, joinRoles(sellingAll, warehouseAll), func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)
		account1 := w.id("Account 1")

		mustTransfer(t, w.svc, w.team, account1, w.id("Account 2"), 50_000, day(1))

		got := w.rows(t, &financial_accountv1.FinancialAccountLogListFilter{
			AccountId:   account1,
			ChangeTypes: []financial_accountv1.FinancialAccountChangeType{financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_TRANSFER},
		})
		if len(got) != 1 {
			t.Fatalf("%d transfer rows, want 1", len(got))
		}

		if moved := jakartaDay(got[0].GetOccurredAt().AsTime()); moved != day(1) {
			t.Errorf("money moved %s, want yesterday %s", moved, day(1))
		}

		if recorded := jakartaDay(got[0].GetCreatedAt().AsTime()); recorded != day(0) {
			t.Errorf("recorded %s, want today %s", recorded, day(0))
		}
	})
}
