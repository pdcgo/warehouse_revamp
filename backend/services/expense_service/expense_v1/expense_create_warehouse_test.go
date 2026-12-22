package expense_v1_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"

	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1/expensev1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/expense_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_service_models"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// A WAREHOUSE RECORDS ITS EXPENSES (a-warehouse-records-its-expenses — docs/business/financial_account/
// context_decision.md): a warehouse team's managers (owner, admin) record, list, adjust and cancel on Biaya like a
// selling team's — Gaji, Operasional and Lainnya, but no Iklan (a warehouse sells nothing and has no shops) and no
// Prive / Setoran modal (its Setor / Tarik Modal stays on its account page). Warehouse staff are refused, as a selling
// team's CS is. A selling team records exactly as before.

// warehouseTypes is every type a warehouse records — Gaji, Operasional and Lainnya without the capital pair; with the
// five of five-types-for-a-warehouses-costs (backlog #175) — the costs it runs on — under Gaji and Operasional.
var warehouseTypes = []T{
	tSalary, tBonus, tContrib, tDailyWages,
	tElectricity, tInternet, tKitchen, tTools, tEquipment, tBankFee, tDiscrepancy,
	tRent, tPacking, tTransport, tRepairs,
	tDebtPaid, tReceivable, tOtherOut, tOtherIn,
}

// The warehouse's owner and admin record every Gaji, Operasional and Lainnya type: stored on the warehouse's team with
// no shop, each published to the paying account, each on the WAREHOUSE side of Analytic, all on its list.
func TestExpenseCreate_AWarehouseRecordsGajiOperasionalAndLainnya(t *testing.T) {
	db := san_testdb.DB(t)
	sent := &sentEvents{}
	svc := expense_v1.NewService(db, sent.send, fakeAccounts{}, fakeSides{}, fakeShops{})

	for _, role := range []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN} {
		for _, typ := range warehouseTypes {
			res, err := svc.ExpenseCreate(asCaller(70+uint64(role), warehouseTeam, role), connect.NewRequest(&expensev1.ExpenseCreateRequest{
				TeamId: warehouseTeam, Type: typ, Amount: 10_000, OccurredAt: "2026-11-30", FinanceAccountId: payingAccount,
			}))
			if err != nil {
				t.Fatalf("%v records %v: %v — want recorded", role, typ, err)
			}

			got := res.Msg.GetExpense()
			if got.GetType() != typ || got.GetTeamId() != warehouseTeam || got.GetShopId() != 0 {
				t.Fatalf("%v recorded %+v — want %v on the warehouse's team, no shop", role, got, typ)
			}
		}
	}

	want := 2 * len(warehouseTypes)

	if len(sent.events) != want {
		t.Fatalf("%d events, want %d — each expense published to its paying account", len(sent.events), want)
	}

	// Under Warehouse in Analytic, never under Seller (the-warehouse-is-its-own-group).
	var offSide int64

	err := db.Model(&expense_service_models.ExpenseMetricDailyReport{}).
		Where("team_id = ?", warehouseTeam).
		Where("warehouse_id <> ? OR seller_id <> 0", warehouseTeam).
		Count(&offSide).
		Error
	if err != nil {
		t.Fatalf("report rows: %v", err)
	}

	if offSide != 0 {
		t.Fatalf("%d Analytic rows off the warehouse's side", offSide)
	}

	res, err := svc.ExpenseList(context.Background(), connect.NewRequest(&expensev1.ExpenseListRequest{
		TeamId: warehouseTeam, Filter: &expensev1.ExpenseListFilter{From: "2026-11-30", To: "2026-11-30"}, Page: page1(),
	}))
	if err != nil {
		t.Fatalf("the warehouse's list: %v", err)
	}

	if got := res.Msg.GetPageInfo().GetTotalItems(); got != uint64(want) {
		t.Fatalf("the warehouse's list holds %d rows, want %d", got, want)
	}
}

// refusedForAWarehouse is what a warehouse may not record, and the words it is refused with.
var refusedForAWarehouse = []struct {
	name    string
	typ     T
	shop    uint64
	account uint64
	words   string
	refusal string
}{
	{"marketplace ads, no shop", tMarketplace, 0, payingAccount, "a warehouse records no ads expense", "warehouse_records_no_ads"},
	{"marketplace ads on a shop", tMarketplace, adsShop, payingAccount, "a warehouse records no ads expense", "warehouse_records_no_ads"},
	{"content · endorse", tContent, 0, payingAccount, "a warehouse records no ads expense", "warehouse_records_no_ads"},
	{"prive", tPrive, 0, plainAccount, "a warehouse records Prive and Setoran modal on its account page", "warehouse_capital_on_account_page"},
	{"setoran modal", tDeposit, 0, payingAccount, "a warehouse records Prive and Setoran modal on its account page", "warehouse_capital_on_account_page"},
}

// The Iklan group and the capital pair are refused for a warehouse — InvalidArgument naming why, asked before the shop
// (which is never asked) and the account. Nothing is stored, folded or published.
func TestExpenseCreate_AWarehouseIsRefusedIklanAndCapital(t *testing.T) {
	db := san_testdb.DB(t)
	sent := &sentEvents{}
	asked := 0
	svc := expense_v1.NewService(db, sent.send, fakeAccounts{}, fakeSides{}, fakeShops{asked: &asked})

	for _, role := range []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN} {
		for _, tc := range refusedForAWarehouse {
			_, err := svc.ExpenseCreate(asCaller(70+uint64(role), warehouseTeam, role), connect.NewRequest(&expensev1.ExpenseCreateRequest{
				TeamId: warehouseTeam, Type: tc.typ, Amount: 10_000, OccurredAt: "2026-11-30", ShopId: tc.shop, FinanceAccountId: tc.account,
			}))
			if codeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), tc.words) {
				t.Fatalf("%v, %s: %v — want InvalidArgument %q", role, tc.name, err, tc.words)
			}

			wantRefusal(t, err, tc.refusal)
		}
	}

	if asked != 0 {
		t.Errorf("the shop was asked %d times — the warehouse's refusal comes first", asked)
	}

	var rows, figures int64

	err := db.Model(&expense_service_models.ExpenseRecord{}).Where("team_id = ?", warehouseTeam).Count(&rows).Error
	if err != nil {
		t.Fatalf("count expenses: %v", err)
	}

	err = db.Model(&expense_service_models.ExpenseMetricDailyReport{}).Where("team_id = ?", warehouseTeam).Count(&figures).Error
	if err != nil {
		t.Fatalf("count figures: %v", err)
	}

	if rows != 0 || figures != 0 || len(sent.events) != 0 {
		t.Fatalf("%d rows, %d Analytic figures and %d events after the refusals, want none", rows, figures, len(sent.events))
	}
}

// A SELLING TEAM IS UNCHANGED: the same five a warehouse is refused are recorded for a selling team — its ads (with a
// shop or none), its endorsement, its Prive and Setoran modal.
func TestExpenseCreate_ASellingTeamStillRecordsIklanAndCapital(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	for _, tc := range refusedForAWarehouse {
		res, err := svc.ExpenseCreate(asCaller(62, teamA, role_basev1.Role_ROLE_SELLING_OWNER), connect.NewRequest(&expensev1.ExpenseCreateRequest{
			TeamId: teamA, Type: tc.typ, Amount: 10_000, OccurredAt: "2026-11-30", ShopId: tc.shop, FinanceAccountId: tc.account,
		}))
		if err != nil {
			t.Fatalf("a selling team's %s: %v — want recorded", tc.name, err)
		}

		if res.Msg.GetExpense().GetShopId() != tc.shop {
			t.Fatalf("a selling team's %s stored shop %d, want %d", tc.name, res.Msg.GetExpense().GetShopId(), tc.shop)
		}
	}
}

// ── Through the app's handler chain: who may ─────────────────────────────────────────────────────────────────────────

// Each person holds one role in one team, none anywhere else — the access interceptor's lookup for the policy run.
const (
	whOwner      uint64 = 9_701
	whAdmin      uint64 = 9_702
	whStaff      uint64 = 9_703
	sellingOwner uint64 = 9_704
	sellingCS    uint64 = 9_705
)

type policyRolesSeed struct{}

func (policyRolesSeed) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	seat := map[uint64]struct {
		team uint64
		role role_basev1.Role
	}{
		whOwner:      {warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_OWNER},
		whAdmin:      {warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_ADMIN},
		whStaff:      {warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_STAFF},
		sellingOwner: {teamA, role_basev1.Role_ROLE_SELLING_OWNER},
		sellingCS:    {teamA, role_basev1.Role_ROLE_SELLING_CS},
	}[user]

	if seat.team != team {
		return access_interceptors.Access{}, nil
	}

	return access_interceptors.Access{Role: seat.role}, nil
}

func (policyRolesSeed) Invalidate(context.Context, uint64) error { return nil }

// WHO MAY, AS THE APP SERVES IT — expense_service's register behind the validator and the REAL access interceptor: a
// warehouse's owner and admin record, list (the month's totals ride on it), adjust and cancel their team's expenses;
// its staff is PermissionDenied on every one, as a selling team's CS is; a selling team's owner as before.
func TestExpense_AWarehousesManagersUseBiayaAndItsStaffDoNot(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	signer := san_auth.NewSigner("expense-warehouse-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, policyRolesSeed{}))

	mux := http.NewServeMux()
	expense_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	client := expensev1connect.NewExpenseServiceClient(server.Client(), server.URL)

	as := func(user uint64) http.Header {
		token, err := signer.Sign(&role_basev1.Identity{
			IdentityId:   user,
			Username:     fmt.Sprintf("seed-%d", user),
			IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
		}, time.Now())
		if err != nil {
			t.Fatalf("sign: %v", err)
		}

		h := http.Header{}
		h.Set("Authorization", "Bearer "+token)

		return h
	}

	// One person's four acts on their own team's Biaya: record, list, adjust, cancel (an adjustment of minus the rest).
	acts := func(user, team uint64) []error {
		create := connect.NewRequest(&expensev1.ExpenseCreateRequest{
			TeamId: team, Type: tElectricity, Amount: 300_000, OccurredAt: "2026-11-30", FinanceAccountId: payingAccount,
		})
		for k, v := range as(user) {
			create.Header()[k] = v
		}

		created, createErr := client.ExpenseCreate(context.Background(), create)

		list := connect.NewRequest(&expensev1.ExpenseListRequest{TeamId: team, Page: page1()})
		for k, v := range as(user) {
			list.Header()[k] = v
		}

		_, listErr := client.ExpenseList(context.Background(), list)

		// A refused role recorded nothing: it tries to correct an expense its team's manager recorded instead.
		var expenseID uint64
		if createErr == nil {
			expenseID = created.Msg.GetExpense().GetId()
		} else {
			res, err := svc.ExpenseCreate(context.Background(), connect.NewRequest(&expensev1.ExpenseCreateRequest{
				TeamId: team, Type: tSalary, Amount: 1_000_000, OccurredAt: "2026-11-30", FinanceAccountId: payingAccount,
			}))
			if err != nil {
				t.Fatalf("seed team %d's expense: %v", team, err)
			}

			expenseID = res.Msg.GetExpense().GetId()
		}

		adjust := connect.NewRequest(&expensev1.ExpenseAdjustRequest{TeamId: team, ExpenseId: expenseID, Amount: -100_000, Note: "typo"})
		for k, v := range as(user) {
			adjust.Header()[k] = v
		}

		_, adjustErr := client.ExpenseAdjust(context.Background(), adjust)

		cancel := connect.NewRequest(&expensev1.ExpenseAdjustRequest{TeamId: team, ExpenseId: expenseID, Amount: -200_000, Note: "Cancelled"})
		for k, v := range as(user) {
			cancel.Header()[k] = v
		}

		_, cancelErr := client.ExpenseAdjust(context.Background(), cancel)

		return []error{createErr, listErr, adjustErr, cancelErr}
	}

	names := []string{"record", "list", "adjust", "cancel"}

	for _, tc := range []struct {
		who  string
		user uint64
		team uint64
	}{
		{"the warehouse's owner", whOwner, warehouseTeam},
		{"the warehouse's admin", whAdmin, warehouseTeam},
		{"a selling team's owner", sellingOwner, teamA},
	} {
		for i, err := range acts(tc.user, tc.team) {
			if err != nil {
				t.Fatalf("%s may %s: %v", tc.who, names[i], err)
			}
		}
	}

	for _, tc := range []struct {
		who  string
		user uint64
		team uint64
	}{
		{"the warehouse's staff", whStaff, warehouseTeam},
		{"a selling team's CS", sellingCS, teamA},
	} {
		for i, err := range acts(tc.user, tc.team) {
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Fatalf("%s %s: %v — want PermissionDenied", tc.who, names[i], err)
			}
		}
	}
}
