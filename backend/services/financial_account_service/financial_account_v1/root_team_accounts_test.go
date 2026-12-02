package financial_account_v1_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service"
	m "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE ROOT TEAM HOLDS ITS OWN ACCOUNTS (the-root-team-manages-its-own-and-every-teams-money, its first row — head
// office's bank accounts, backlog #176; docs/business/financial_account/context_decision.md): Root and the
// Administrator, the root team's own roles, open, list, read, move and reconcile the root team's accounts as a selling
// or warehouse team's managers do theirs (seeing-is-team-wide-moving-is-admin-and-up: *the root team, over every team*).
// Every request policy already names ROLE_ROOT and ROLE_ADMINISTRATOR, and the service asks no team type — this pins it
// through the app's handler chain. Root in its OWN team is a member acting: no row is an override there, while the same
// person moving money in a team they hold no role in is one.

// Root and the Administrator — each holds their one role in the root team and none anywhere else.
const (
	rootTeamRootPerson  uint64 = 9_451
	rootTeamAdminPerson uint64 = 9_452
)

type rootTeamAccess struct{}

func (rootTeamAccess) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	root := map[uint64]role_basev1.Role{
		rootTeamRootPerson:  role_basev1.Role_ROLE_ROOT,
		rootTeamAdminPerson: role_basev1.Role_ROLE_ADMINISTRATOR,
	}[user]

	access := access_interceptors.Access{RootRole: root}
	if team == san_auth.RootTeamID {
		access.Role = root
	}

	return access, nil
}

func (rootTeamAccess) Invalidate(context.Context, uint64) error { return nil }

// rootTeamRun is one person's run: a database of its own and the app's handler chain, signed in as them.
type rootTeamRun struct {
	db       *gorm.DB
	accounts financial_accountv1connect.FinancialAccountServiceClient
	analytic financial_accountv1connect.FinancialAccountAnalyticServiceClient
	token    string
}

func rootTeamServe(t *testing.T, person uint64) *rootTeamRun {
	t.Helper()

	db := san_testdb.DB(t)
	svc := financial_account_v1.NewService(db, testShops, nil, nil)

	signer := san_auth.NewSigner("root-team-accounts-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, rootTeamAccess{}))

	mux := http.NewServeMux()
	financial_account_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   person,
		Username:     fmt.Sprintf("seed-%d", person),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return &rootTeamRun{
		db:       db,
		accounts: financial_accountv1connect.NewFinancialAccountServiceClient(server.Client(), server.URL),
		analytic: financial_accountv1connect.NewFinancialAccountAnalyticServiceClient(server.Client(), server.URL),
		token:    token,
	}
}

// rootTeamAct is an RPC as the app serves it, called by the run's person; it fails the test on an error.
func rootTeamAct[Req, Res any](
	t *testing.T,
	run *rootTeamRun,
	what string,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) *Res {
	t.Helper()

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+run.token)

	resp, err := rpc(context.Background(), req)
	if err != nil {
		t.Fatalf("%s: %v", what, err)
	}

	return resp.Msg
}

func TestRootTeam_RootAndTheAdministratorHoldItsOwnAccounts(t *testing.T) {
	const root = san_auth.RootTeamID

	for _, who := range []struct {
		name   string
		person uint64
	}{
		{"Root", rootTeamRootPerson},
		{"the Administrator", rootTeamAdminPerson},
	} {
		t.Run(who.name, func(t *testing.T) {
			run := rootTeamServe(t, who.person)
			c := run.accounts

			open := func(name string, typ financial_accountv1.FinancialAccountType, provider financial_accountv1.FinancialAccountProvider, number string, opening float64) uint64 {
				res := rootTeamAct(t, run, "open "+name, c.FinancialAccountCreate, &financial_accountv1.FinancialAccountCreateRequest{
					TeamId: root, Type: typ, Provider: provider, Name: name, HolderName: "PT Kantor Pusat",
					AccountNumber: number, OpeningBalance: opening, OpeningOn: day(10),
				})
				if res.GetAccount().GetTeamId() != root {
					t.Fatalf("%s opened on team %d, want the root team", name, res.GetAccount().GetTeamId())
				}

				return res.GetAccount().GetId()
			}

			bank := open("BCA Kantor Pusat", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT,
				financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA, "8800000001", 5_000_000)
			kas := open("Kas Kantor", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_CASH,
				financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_CASH, "", 0)
			spare := open("Kas Kecil", financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_CASH,
				financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_CASH, "", 0)

			// The bank pays the root team's expenses (operational-accounts-pay-for-operations).
			rootTeamAct(t, run, "mark operational", c.FinancialAccountOperationalSet, &financial_accountv1.FinancialAccountOperationalSetRequest{
				TeamId: root, AccountId: bank, Operational: true,
			})

			// The money moves: a transfer, capital in, a reconcile that finds 10.000 less at the bank.
			rootTeamAct(t, run, "transfer", c.FinancialAccountTransfer, &financial_accountv1.FinancialAccountTransferRequest{
				TeamId: root, FromAccountId: bank, ToAccountId: kas, Amount: 1_000_000, OccurredOn: day(3), Note: "kas bulanan",
			})
			rootTeamAct(t, run, "capital", c.FinancialAccountCapital, &financial_accountv1.FinancialAccountCapitalRequest{
				TeamId: root, AccountId: kas, Direction: financial_accountv1.CapitalDirection_CAPITAL_DIRECTION_IN, Amount: 250_000,
				OccurredOn: day(2), Note: "setor modal",
			})
			rootTeamAct(t, run, "reconcile", c.FinancialAccountReconcile, &financial_accountv1.FinancialAccountReconcileRequest{
				TeamId: root, AccountId: bank, ActualBalance: 3_990_000, AsOf: day(1), Note: "rekening koran",
			})

			// An empty account is archived and restored.
			rootTeamAct(t, run, "archive", c.FinancialAccountArchive, &financial_accountv1.FinancialAccountArchiveRequest{TeamId: root, AccountId: spare})
			rootTeamAct(t, run, "restore", c.FinancialAccountRestore, &financial_accountv1.FinancialAccountRestoreRequest{TeamId: root, AccountId: spare})

			// The list, the overview, an account's rows and the report — the root team's own, and only its own.
			listed := rootTeamAct(t, run, "list", c.FinancialAccountList, &financial_accountv1.FinancialAccountListRequest{
				TeamId: root, Page: &commonv1.CommonPagination{Page: 1, Limit: 50},
			})
			if len(listed.GetIds()) != 3 {
				t.Fatalf("the root team lists %v, want its three accounts", listed.GetIds())
			}

			overview := rootTeamAct(t, run, "overview", c.FinancialAccountOverview, &financial_accountv1.FinancialAccountOverviewRequest{
				TeamId: root,
				Filter: &financial_accountv1.FinancialAccountOverviewFilter{AccountIds: []uint64{bank, kas}},
				MetricRequest: []financial_accountv1.FinancialAccountMetricDataType{
					financial_accountv1.FinancialAccountMetricDataType_FINANCIAL_ACCOUNT_METRIC_DATA_TYPE_BALANCE,
				},
			})
			if len(overview.GetItems()) == 0 {
				t.Fatal("the root team's overview is empty")
			}

			rows := rootTeamAct(t, run, "rows", c.FinancialAccountLogList, &financial_accountv1.FinancialAccountLogListRequest{
				TeamId: root,
				Filter: &financial_accountv1.FinancialAccountLogListFilter{AccountId: bank},
				Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
			})
			// Opening, the transfer out, the reconcile.
			if got := rows.GetPageInfo().GetTotalItems(); got != 3 {
				t.Fatalf("the bank's statement holds %d rows, want 3", got)
			}

			report := rootTeamAct(t, run, "report", run.analytic.MetricData, &financial_accountv1.MetricDataRequest{
				TeamId: root, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT, Filters: []*analytic_basev1.FilterItem{window(30, 0)},
				Keys: idKeys(bank, kas), MetricIds: []string{metricChanges},
			})
			figures := report.GetMetricDatas()[0].GetChangesById().GetItems()
			if figures[bank].GetClosingBalance() != 3_990_000 || figures[kas].GetClosingBalance() != 1_250_000 {
				t.Fatalf("the report closes the bank at %v and the cash at %v, want 3.990.000 and 1.250.000",
					figures[bank].GetClosingBalance(), figures[kas].GetClosingBalance())
			}

			// NOT AN OVERRIDE: every row the root team's own person wrote in it is the member's act.
			var stamped, written int64

			err := run.db.Model(&m.FinancialAccountLog{}).Where("team_id = ?", root).Count(&written).Error
			if err != nil {
				t.Fatalf("count rows: %v", err)
			}

			err = run.db.Model(&m.FinancialAccountLog{}).Where("team_id = ? AND is_override", root).Count(&stamped).Error
			if err != nil {
				t.Fatalf("count overrides: %v", err)
			}

			if written == 0 || stamped != 0 {
				t.Fatalf("%d of the root team's %d rows stamped an override — want none", stamped, written)
			}

			// The contrast: the same person opening an account in a team they hold no role in IS an override.
			outside := rootTeamAct(t, run, "open in team A", c.FinancialAccountCreate, &financial_accountv1.FinancialAccountCreateRequest{
				TeamId: teamA, Type: financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_CASH,
				Provider: financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_CASH, Name: "Kas A",
				OpeningBalance: 1_000, OpeningOn: day(1),
			})

			var opening m.FinancialAccountLog

			err = run.db.Where("account_id = ?", outside.GetAccount().GetId()).Take(&opening).Error
			if err != nil {
				t.Fatalf("team A's opening row: %v", err)
			}

			if !opening.IsOverride {
				t.Fatal("an account opened in a team the person holds no role in is not stamped an override")
			}
		})
	}
}
