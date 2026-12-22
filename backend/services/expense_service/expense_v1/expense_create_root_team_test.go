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

// THE ROOT TEAM RECORDS ITS OWN EXPENSES (the-root-team-manages-its-own-and-every-teams-money, its first row — head
// office's costs, backlog #176; docs/business/financial_account/context_decision.md): Root and the Administrator, the root
// team's own roles, record, list, adjust and cancel on the root team's Biaya. Its types are a warehouse's — Gaji,
// Operasional and Lainnya with five-types-for-a-warehouses-costs — and Iklan and the capital pair are a SELLING team's
// alone (sellingTypesRule): refused InvalidArgument, naming the rule. Root acting in its OWN team is a member acting, so
// nothing it records is an override.

const rootTeam = san_auth.RootTeamID

// The root team's two roles — what Root and the Administrator hold there (lib/roles.ts rolesFor(ROOT)).
var rootTeamRoles = []role_basev1.Role{role_basev1.Role_ROLE_ROOT, role_basev1.Role_ROLE_ADMINISTRATOR}

// Root and the Administrator record every type a warehouse records, in the root team: stored on team 1 with no shop, not
// an override, each published to the paying account, all on the root team's list. In Analytic they sit on NEITHER side —
// seller 0 and warehouse 0: a root team's expense has no group yet (the-warehouse-is-its-own-group names Seller and
// Warehouse only; the report's A/B/C), so it counts in the summary and time views only.
func TestExpenseCreate_TheRootTeamRecordsAWarehousesTypes(t *testing.T) {
	db := san_testdb.DB(t)
	sent := &sentEvents{}
	svc := expense_v1.NewService(db, sent.send, fakeAccounts{}, fakeSides{}, fakeShops{})

	for _, role := range rootTeamRoles {
		for _, typ := range warehouseTypes {
			res, err := svc.ExpenseCreate(asCaller(80+uint64(role), rootTeam, role), connect.NewRequest(&expensev1.ExpenseCreateRequest{
				TeamId: rootTeam, Type: typ, Amount: 10_000, OccurredAt: "2026-11-30", FinanceAccountId: payingAccount,
			}))
			if err != nil {
				t.Fatalf("%v records %v in the root team: %v — want recorded", role, typ, err)
			}

			got := res.Msg.GetExpense()
			if got.GetType() != typ || got.GetTeamId() != rootTeam || got.GetShopId() != 0 || got.GetIsOverride() {
				t.Fatalf("%v recorded %+v — want %v on the root team, no shop, not an override", role, got, typ)
			}
		}
	}

	want := len(rootTeamRoles) * len(warehouseTypes)

	if len(sent.events) != want {
		t.Fatalf("%d events, want %d — each expense published to its paying account", len(sent.events), want)
	}

	var overrides, sided int64

	err := db.Model(&expense_service_models.ExpenseRecord{}).Where("team_id = ? AND is_override", rootTeam).Count(&overrides).Error
	if err != nil {
		t.Fatalf("count overrides: %v", err)
	}

	err = db.Model(&expense_service_models.ExpenseMetricDailyReport{}).
		Where("team_id = ?", rootTeam).
		Where("seller_id <> 0 OR warehouse_id <> 0").
		Count(&sided).
		Error
	if err != nil {
		t.Fatalf("report rows: %v", err)
	}

	if overrides != 0 || sided != 0 {
		t.Fatalf("%d overrides and %d Analytic rows on a side — want none of either", overrides, sided)
	}

	res, err := svc.ExpenseList(context.Background(), connect.NewRequest(&expensev1.ExpenseListRequest{
		TeamId: rootTeam, Filter: &expensev1.ExpenseListFilter{From: "2026-11-30", To: "2026-11-30"}, Page: page1(),
	}))
	if err != nil {
		t.Fatalf("the root team's list: %v", err)
	}

	if got := res.Msg.GetPageInfo().GetTotalItems(); got != uint64(want) {
		t.Fatalf("the root team's list holds %d rows, want %d", got, want)
	}
}

// refusedForTheRootTeam is what the root team may not record — a warehouse's five, in the rule's own words.
var refusedForTheRootTeam = []struct {
	name    string
	typ     T
	shop    uint64
	account uint64
	words   string
	refusal string
}{
	{"marketplace ads, no shop", tMarketplace, 0, payingAccount, "only a selling team records an ads expense", "only_selling_records_ads"},
	{"marketplace ads on a shop", tMarketplace, adsShop, payingAccount, "only a selling team records an ads expense", "only_selling_records_ads"},
	{"content · endorse", tContent, 0, payingAccount, "only a selling team records an ads expense", "only_selling_records_ads"},
	{"prive", tPrive, 0, plainAccount, "only a selling team records Prive and Setoran modal on Biaya", "only_selling_records_capital"},
	{"setoran modal", tDeposit, 0, payingAccount, "only a selling team records Prive and Setoran modal on Biaya", "only_selling_records_capital"},
}

// Iklan, Prive and Setoran modal are refused for the root team — InvalidArgument naming the rule, asked before the shop
// (never asked) and the account. Nothing is stored, folded or published. A warehouse keeps its own words
// (TestExpenseCreate_AWarehouseIsRefusedIklanAndCapital) and a selling team records all five
// (TestExpenseCreate_ASellingTeamStillRecordsIklanAndCapital).
func TestExpenseCreate_TheRootTeamIsRefusedIklanAndCapital(t *testing.T) {
	db := san_testdb.DB(t)
	sent := &sentEvents{}
	asked := 0
	svc := expense_v1.NewService(db, sent.send, fakeAccounts{}, fakeSides{}, fakeShops{asked: &asked})

	for _, role := range rootTeamRoles {
		for _, tc := range refusedForTheRootTeam {
			_, err := svc.ExpenseCreate(asCaller(80+uint64(role), rootTeam, role), connect.NewRequest(&expensev1.ExpenseCreateRequest{
				TeamId: rootTeam, Type: tc.typ, Amount: 10_000, OccurredAt: "2026-11-30", ShopId: tc.shop, FinanceAccountId: tc.account,
			}))
			if codeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), tc.words) {
				t.Fatalf("%v, %s: %v — want InvalidArgument %q", role, tc.name, err, tc.words)
			}

			wantRefusal(t, err, tc.refusal)
		}
	}

	if asked != 0 {
		t.Errorf("the shop was asked %d times — the root team's refusal comes first", asked)
	}

	var rows, figures int64

	err := db.Model(&expense_service_models.ExpenseRecord{}).Where("team_id = ?", rootTeam).Count(&rows).Error
	if err != nil {
		t.Fatalf("count expenses: %v", err)
	}

	err = db.Model(&expense_service_models.ExpenseMetricDailyReport{}).Where("team_id = ?", rootTeam).Count(&figures).Error
	if err != nil {
		t.Fatalf("count figures: %v", err)
	}

	if rows != 0 || figures != 0 || len(sent.events) != 0 {
		t.Fatalf("%d rows, %d Analytic figures and %d events after the refusals, want none", rows, figures, len(sent.events))
	}
}

// ── Through the app's handler chain ─────────────────────────────────────────────────────────────────────────────────

// Root and the Administrator — each holds their one role in the root team and none anywhere else, so in any other team
// they are in by the root-team bypass (an override).
const (
	rootTeamRootUser  uint64 = 9_801
	rootTeamAdminUser uint64 = 9_802
)

type rootTeamSeats struct{}

func (rootTeamSeats) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	root := map[uint64]role_basev1.Role{
		rootTeamRootUser:  role_basev1.Role_ROLE_ROOT,
		rootTeamAdminUser: role_basev1.Role_ROLE_ADMINISTRATOR,
	}[user]

	access := access_interceptors.Access{RootRole: root}
	if team == rootTeam {
		access.Role = root
	}

	return access, nil
}

func (rootTeamSeats) Invalidate(context.Context, uint64) error { return nil }

// AS THE APP SERVES IT — expense_service's register behind the validator and the REAL access interceptor: Root and the
// Administrator record an Operasional expense (Listrik · air) and a Sewa tempat in the root team, list the month, adjust
// and cancel — none of it an override, on the stored row or the answer; Iklan, Prive and Setoran modal are refused
// InvalidArgument there too. The same person typing in a selling team they hold no role in IS an override — the stamp
// tells the two apart.
func TestExpense_TheRootTeamsRootAndAdministratorUseItsBiaya(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	signer := san_auth.NewSigner("expense-root-team-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, rootTeamSeats{}))

	mux := http.NewServeMux()
	expense_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	client := expensev1connect.NewExpenseServiceClient(server.Client(), server.URL)

	signed := func(user uint64, h http.Header) {
		token, err := signer.Sign(&role_basev1.Identity{
			IdentityId:   user,
			Username:     fmt.Sprintf("seed-%d", user),
			IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
		}, time.Now())
		if err != nil {
			t.Fatalf("sign: %v", err)
		}

		h.Set("Authorization", "Bearer "+token)
	}

	record := func(user, team uint64, typ T, account uint64) (*expensev1.ExpenseRecord, error) {
		req := connect.NewRequest(&expensev1.ExpenseCreateRequest{
			TeamId: team, Type: typ, Amount: 300_000, OccurredAt: "2026-11-30", FinanceAccountId: account,
		})
		signed(user, req.Header())

		res, err := client.ExpenseCreate(context.Background(), req)
		if err != nil {
			return nil, err
		}

		return res.Msg.GetExpense(), nil
	}

	adjust := func(user, expenseID uint64, amount float64) (*expensev1.ExpenseRecord, error) {
		req := connect.NewRequest(&expensev1.ExpenseAdjustRequest{TeamId: rootTeam, ExpenseId: expenseID, Amount: amount, Note: "koreksi"})
		signed(user, req.Header())

		res, err := client.ExpenseAdjust(context.Background(), req)
		if err != nil {
			return nil, err
		}

		return res.Msg.GetAdjustment(), nil
	}

	for _, who := range []struct {
		name string
		user uint64
	}{
		{"Root", rootTeamRootUser},
		{"the Administrator", rootTeamAdminUser},
	} {
		for _, typ := range []T{tElectricity, tRent} {
			got, err := record(who.user, rootTeam, typ, payingAccount)
			if err != nil {
				t.Fatalf("%s records %v in the root team: %v", who.name, typ, err)
			}

			if got.GetTeamId() != rootTeam || got.GetIsOverride() || storedOverride(t, db, got.GetId()) {
				t.Fatalf("%s's %v = %+v — want the root team's own, not an override", who.name, typ, got)
			}

			// Adjust, then cancel what is left — both the root team's own acts.
			corrected, err := adjust(who.user, got.GetId(), -100_000)
			if err != nil {
				t.Fatalf("%s adjusts %v: %v", who.name, typ, err)
			}

			cancelled, err := adjust(who.user, got.GetId(), -200_000)
			if err != nil {
				t.Fatalf("%s cancels %v: %v", who.name, typ, err)
			}

			for _, row := range []*expensev1.ExpenseRecord{corrected, cancelled} {
				if row.GetIsOverride() || storedOverride(t, db, row.GetId()) {
					t.Fatalf("%s's correction %+v is stamped an override", who.name, row)
				}
			}
		}

		list := connect.NewRequest(&expensev1.ExpenseListRequest{
			TeamId: rootTeam, Filter: &expensev1.ExpenseListFilter{From: "2026-11-30", To: "2026-11-30"}, Page: page1(),
		})
		signed(who.user, list.Header())

		listed, err := client.ExpenseList(context.Background(), list)
		if err != nil {
			t.Fatalf("%s lists the root team's month: %v", who.name, err)
		}

		if listed.Msg.GetPageInfo().GetTotalItems() == 0 {
			t.Fatalf("%s's list of the root team is empty", who.name)
		}

		for _, tc := range refusedForTheRootTeam {
			_, err := record(who.user, rootTeam, tc.typ, tc.account)
			if connect.CodeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), tc.words) {
				t.Fatalf("%s, %s through the chain: %v — want InvalidArgument %q", who.name, tc.name, err, tc.words)
			}

			// The case rides the wire as the error's detail.
			wantRefusal(t, err, tc.refusal)
		}

		// The contrast: in a selling team they hold no role in, the same person's expense IS an override.
		outside, err := record(who.user, teamA, tElectricity, payingAccount)
		if err != nil {
			t.Fatalf("%s records in team %d from outside: %v", who.name, teamA, err)
		}

		if !outside.GetIsOverride() || !storedOverride(t, db, outside.GetId()) {
			t.Fatalf("%s's expense in team %d = %+v — want an override", who.name, teamA, outside)
		}
	}
}
