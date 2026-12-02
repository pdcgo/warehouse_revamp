package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1/expensev1connect"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/expense_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service"
	fam "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE ROOT TEAM'S AKUN AND BIAYA NEED NO SERVER CHANGE (backlog #177, the-root-team-manages-its-own-and-every-teams-money
// — its *every team's money* row: a picker on Daftar Akun, Laporan Akun and Biaya; the screen then reads and writes that
// team's accounts and expenses exactly as inside it, and what Root records there is its override).
//
// From the root team those screens send every request with the PICKED team's id, under a second team context
// (features/team/RootTeamScope.tsx with features/financialAccount/rootTeamMoney.ts). These tests make those calls the way
// the app does — a bearer token, through the REAL access interceptor — as Root and as the System Administrator, each a
// member of the root team ONLY, for a SELLING team and a WAREHOUSE:
//
//   - every RPC the four screens call (the accounts list, an account's page and its book, the report and its export, the
//     account writes, Biaya's list and its record / adjust / cancel, the shop and name reads beside them) is let in with
//     the picked team as its scope, and marked an override there — served by each service's own generated handler, so
//     the interceptor sees the method as the app's mux has it; another team's Owner sending the same is refused;
//   - the money writes, served by the REAL financial_account and expense services on a database (the composition root's
//     own seams between them): every account row and every Biaya row Root writes in the picked team stamps is_override,
//     and the account row Biaya's payment posts carries it too.
//
// A refusal here would be a policy change, which is the owner's — the screens send nothing a policy has to be bent for.

const (
	rmRoot           uint64 = 1  // Root, in the root team only
	rmAdmin          uint64 = 3  // the System Administrator, in the root team only
	rmSellerOutside  uint64 = 51 // the Owner of ANOTHER selling team
	rmKeeperOutside  uint64 = 52 // the Owner of ANOTHER warehouse
	rmSellerOwner    uint64 = 53 // the picked selling team's own Owner
	rmWarehouseOwner uint64 = 54 // the picked warehouse's own Owner

	rmSelling        uint64 = 9_000_130 // the selling team the root team picked
	rmWarehouse      uint64 = 9_000_131 // the warehouse the root team picked
	rmOtherSelling   uint64 = 9_000_132
	rmOtherWarehouse uint64 = 9_000_133
)

const rmSecret = "root-team-money-secret"

// rmResolver is user_service's resolver for these people: Root and the Administrator hold their role in the root team
// alone; each Owner owns the one team `owns` names (filled at run time for the database's own team ids).
type rmResolver struct {
	owns map[uint64]uint64
}

func (r rmResolver) Resolve(_ context.Context, userID, teamID uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{}

	switch userID {
	case rmRoot:
		access.RootRole = role_basev1.Role_ROLE_ROOT
	case rmAdmin:
		access.RootRole = role_basev1.Role_ROLE_ADMINISTRATOR
	}

	if teamID == san_auth.RootTeamID {
		access.Role = access.RootRole
	}

	owned, ok := r.owns[userID]
	if ok && owned == teamID {
		access.Role = role_basev1.Role_ROLE_SELLING_OWNER
		if userID == rmKeeperOutside || userID == rmWarehouseOwner {
			access.Role = role_basev1.Role_ROLE_WAREHOUSE_OWNER
		}
	}

	return access, nil
}

func (rmResolver) Invalidate(context.Context, uint64) error { return nil }

func rmFixedOwners() rmResolver {
	return rmResolver{owns: map[uint64]uint64{
		rmSellerOutside:  rmOtherSelling,
		rmKeeperOutside:  rmOtherWarehouse,
		rmSellerOwner:    rmSelling,
		rmWarehouseOwner: rmWarehouse,
	}}
}

func rmBearer(t *testing.T, userID uint64) string {
	t.Helper()

	token, err := san_auth.NewSigner(rmSecret, time.Hour).Sign(&role_basev1.Identity{
		IdentityId:   userID,
		Username:     fmt.Sprintf("root-team-money-%d", userID),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return token
}

func rmInterceptor(resolver rmResolver) connect.Interceptor {
	return access_interceptors.NewInterceptor(san_auth.NewSigner(rmSecret, time.Hour), resolver)
}

// rmSeen is what the access interceptor left in the request's ctx — read by a probe standing between it and the handler.
type rmSeen struct {
	scope    uint64
	override bool
}

// rmProbe records, per procedure, the scope and override mark the handler would see — a unary call's at once, a server
// stream's once the handler has read its request (the interceptor fills the stream's scope as it is read).
type rmProbe struct {
	mu   sync.Mutex
	seen map[string]rmSeen
}

func (p *rmProbe) reset() {
	p.mu.Lock()
	defer p.mu.Unlock()

	p.seen = map[string]rmSeen{}
}

func (p *rmProbe) at(procedure string) (rmSeen, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()

	seen, ok := p.seen[procedure]

	return seen, ok
}

func (p *rmProbe) record(ctx context.Context, procedure string) {
	p.mu.Lock()
	defer p.mu.Unlock()

	p.seen[procedure] = rmSeen{scope: san_auth.GetScope(ctx), override: san_auth.IsOverride(ctx)}
}

func (p *rmProbe) WrapUnary(next connect.UnaryFunc) connect.UnaryFunc {
	return func(ctx context.Context, req connect.AnyRequest) (connect.AnyResponse, error) {
		p.record(ctx, req.Spec().Procedure)

		return next(ctx, req)
	}
}

func (p *rmProbe) WrapStreamingClient(next connect.StreamingClientFunc) connect.StreamingClientFunc {
	return next
}

func (p *rmProbe) WrapStreamingHandler(next connect.StreamingHandlerFunc) connect.StreamingHandlerFunc {
	return func(ctx context.Context, conn connect.StreamingHandlerConn) error {
		err := next(ctx, conn)

		// Reached only when the request was let in: a refusal ends the stream with PermissionDenied first.
		if connect.CodeOf(err) == connect.CodeUnimplemented {
			p.record(ctx, conn.Spec().Procedure)
		}

		return err
	}
}

// rmCall sends one unary request the way the app's client does — the bearer in its header.
func rmCall[Req, Res any](base, procedure, token string, msg *Req) error {
	client := connect.NewClient[Req, Res](http.DefaultClient, base+procedure)

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	_, err := client.CallUnary(context.Background(), req)

	return err
}

// rmStream opens one server stream the way the app's client does and reads it to its end — its error, if any.
func rmStream[Req, Res any](base, procedure, token string, msg *Req) error {
	client := connect.NewClient[Req, Res](http.DefaultClient, base+procedure)

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	stream, err := client.CallServerStream(context.Background(), req)
	if err != nil {
		return err
	}
	defer stream.Close()

	for stream.Receive() {
	}

	err = stream.Err()
	if errors.Is(err, io.EOF) {
		return nil
	}

	return err
}

// rmRPC is one RPC the screens call: its procedure, whether it is scoped to a team (the picked one), and the call.
type rmRPC struct {
	procedure string
	scoped    bool
	call      func(token string) error
}

func rmPage() *commonv1.CommonPagination {
	return &commonv1.CommonPagination{Page: 1, Limit: 20}
}

// rmScreenRPCs is EVERY RPC the root team's Akun and Biaya screens call (grepped from the pages' hooks and the components
// they render, case-insensitively: features/financialAccount/queries.ts, analytics.ts, exports.ts, pages/expenses/
// queries.ts, features/shops/queries.ts, features/users/queries.ts, TeamSelect and the inner TeamProvider), each as the
// screen sends it — the picked team's id in its scope field.
func rmScreenRPCs(base string, team uint64) []rmRPC {
	account := uint64(1301)
	other := uint64(1302)

	scoped := func(procedure string, call func(token string) error) rmRPC {
		return rmRPC{procedure: procedure, scoped: true, call: call}
	}
	open := func(procedure string, call func(token string) error) rmRPC {
		return rmRPC{procedure: procedure, scoped: false, call: call}
	}

	return []rmRPC{
		// Daftar Akun, an account's page and its book (useFinancialAccounts, useFinancialAccountOptions, useAccountOfShop,
		// useFinancialAccount(s)ByIds, useAccountBalances, useTypeTotals, useAccountLogs).
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountListProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountListRequest, financial_accountv1.FinancialAccountListResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountListProcedure, token,
				&financial_accountv1.FinancialAccountListRequest{TeamId: team, Page: rmPage()})
		}),
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountByIdsProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountByIdsRequest, financial_accountv1.FinancialAccountByIdsResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountByIdsProcedure, token,
				&financial_accountv1.FinancialAccountByIdsRequest{TeamId: team})
		}),
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountOverviewProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountOverviewRequest, financial_accountv1.FinancialAccountOverviewResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountOverviewProcedure, token,
				&financial_accountv1.FinancialAccountOverviewRequest{TeamId: team})
		}),
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountLogListProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountLogListRequest, financial_accountv1.FinancialAccountLogListResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountLogListProcedure, token,
				&financial_accountv1.FinancialAccountLogListRequest{TeamId: team, Page: rmPage()})
		}),
		// The account writes — the list's Buka Akun, a row's and the page's actions, the page's shops panel.
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountCreateProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountCreateRequest, financial_accountv1.FinancialAccountCreateResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountCreateProcedure, token,
				&financial_accountv1.FinancialAccountCreateRequest{TeamId: team, Name: "Kas"})
		}),
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountUpdateProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountUpdateRequest, financial_accountv1.FinancialAccountUpdateResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountUpdateProcedure, token,
				&financial_accountv1.FinancialAccountUpdateRequest{TeamId: team, AccountId: account, Name: "Kas Besar"})
		}),
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountIdentifyProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountIdentifyRequest, financial_accountv1.FinancialAccountIdentifyResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountIdentifyProcedure, token,
				&financial_accountv1.FinancialAccountIdentifyRequest{TeamId: team, AccountId: account})
		}),
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountArchiveProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountArchiveRequest, financial_accountv1.FinancialAccountArchiveResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountArchiveProcedure, token,
				&financial_accountv1.FinancialAccountArchiveRequest{TeamId: team, AccountId: account})
		}),
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountRestoreProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountRestoreRequest, financial_accountv1.FinancialAccountRestoreResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountRestoreProcedure, token,
				&financial_accountv1.FinancialAccountRestoreRequest{TeamId: team, AccountId: account})
		}),
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountTransferProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountTransferRequest, financial_accountv1.FinancialAccountTransferResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountTransferProcedure, token,
				&financial_accountv1.FinancialAccountTransferRequest{TeamId: team, FromAccountId: account, ToAccountId: other, Amount: 1_000})
		}),
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountCapitalProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountCapitalRequest, financial_accountv1.FinancialAccountCapitalResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountCapitalProcedure, token,
				&financial_accountv1.FinancialAccountCapitalRequest{TeamId: team, AccountId: account, Amount: 1_000})
		}),
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountReconcileProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountReconcileRequest, financial_accountv1.FinancialAccountReconcileResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountReconcileProcedure, token,
				&financial_accountv1.FinancialAccountReconcileRequest{TeamId: team, AccountId: account, ActualBalance: 1_000})
		}),
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountShopSetProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountShopSetRequest, financial_accountv1.FinancialAccountShopSetResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountShopSetProcedure, token,
				&financial_accountv1.FinancialAccountShopSetRequest{TeamId: team, AccountId: account, ShopId: 21})
		}),
		scoped(financial_accountv1connect.FinancialAccountServiceFinancialAccountOperationalSetProcedure, func(token string) error {
			return rmCall[financial_accountv1.FinancialAccountOperationalSetRequest, financial_accountv1.FinancialAccountOperationalSetResponse](base, financial_accountv1connect.FinancialAccountServiceFinancialAccountOperationalSetProcedure, token,
				&financial_accountv1.FinancialAccountOperationalSetRequest{TeamId: team, AccountId: account, Operational: true})
		}),
		// Laporan Akun — its summary, series and rankings (useAccountReportSummary / Series / Groups), and its export.
		scoped(financial_accountv1connect.FinancialAccountAnalyticServiceMetricDataProcedure, func(token string) error {
			return rmCall[financial_accountv1.MetricDataRequest, financial_accountv1.MetricDataResponse](base, financial_accountv1connect.FinancialAccountAnalyticServiceMetricDataProcedure, token,
				&financial_accountv1.MetricDataRequest{TeamId: team, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT})
		}),
		scoped(financial_accountv1connect.FinancialAccountAnalyticServiceMetricSearchProcedure, func(token string) error {
			return rmCall[financial_accountv1.MetricSearchRequest, financial_accountv1.MetricSearchResponse](base, financial_accountv1connect.FinancialAccountAnalyticServiceMetricSearchProcedure, token,
				&financial_accountv1.MetricSearchRequest{TeamId: team, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT})
		}),
		scoped(financial_accountv1connect.FinancialAccountAnalyticServiceFinancialAccountReportExportProcedure, func(token string) error {
			return rmStream[financial_accountv1.FinancialAccountReportExportRequest, financial_accountv1.FinancialAccountReportExportResponse](base, financial_accountv1connect.FinancialAccountAnalyticServiceFinancialAccountReportExportProcedure, token,
				&financial_accountv1.FinancialAccountReportExportRequest{TeamId: team})
		}),
		// Biaya — its list (useExpenses), Catat Biaya (useSaveExpense), Koreksi and Batalkan (useAdjustExpense).
		scoped(expensev1connect.ExpenseServiceExpenseListProcedure, func(token string) error {
			return rmCall[expensev1.ExpenseListRequest, expensev1.ExpenseListResponse](base, expensev1connect.ExpenseServiceExpenseListProcedure, token,
				&expensev1.ExpenseListRequest{TeamId: team, Page: rmPage()})
		}),
		scoped(expensev1connect.ExpenseServiceExpenseCreateProcedure, func(token string) error {
			return rmCall[expensev1.ExpenseCreateRequest, expensev1.ExpenseCreateResponse](base, expensev1connect.ExpenseServiceExpenseCreateProcedure, token,
				&expensev1.ExpenseCreateRequest{TeamId: team, Type: expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, Amount: 1_000, FinanceAccountId: account})
		}),
		scoped(expensev1connect.ExpenseServiceExpenseAdjustProcedure, func(token string) error {
			return rmCall[expensev1.ExpenseAdjustRequest, expensev1.ExpenseAdjustResponse](base, expensev1connect.ExpenseServiceExpenseAdjustProcedure, token,
				&expensev1.ExpenseAdjustRequest{TeamId: team, ExpenseId: 9, Amount: -1_000})
		}),
		// The picked team's shops — the filters, the shops panel, Biaya's Iklan field (useShopOptions) and the row's shop
		// names (useShopsByIds).
		scoped(sellingv1connect.ShopServiceShopListProcedure, func(token string) error {
			return rmCall[sellingv1.ShopListRequest, sellingv1.ShopListResponse](base, sellingv1connect.ShopServiceShopListProcedure, token,
				&sellingv1.ShopListRequest{TeamId: team, Page: rmPage()})
		}),
		open(sellingv1connect.ShopServiceShopByIdsProcedure, func(token string) error {
			return rmCall[sellingv1.ShopByIdsRequest, sellingv1.ShopByIdsResponse](base, sellingv1connect.ShopServiceShopByIdsProcedure, token,
				&sellingv1.ShopByIdsRequest{})
		}),
		// The names beside the rows (useActors), the scope bar's picker (TeamSelect), the inner team context
		// (TeamProvider's memberships and the picked team by id).
		open(userv1connect.UserServiceUserByIDsProcedure, func(token string) error {
			return rmCall[userv1.UserByIDsRequest, userv1.UserByIDsResponse](base, userv1connect.UserServiceUserByIDsProcedure, token,
				&userv1.UserByIDsRequest{})
		}),
		open(userv1connect.UserServiceTeamAccessListProcedure, func(token string) error {
			return rmCall[userv1.TeamAccessListRequest, userv1.TeamAccessListResponse](base, userv1connect.UserServiceTeamAccessListProcedure, token,
				&userv1.TeamAccessListRequest{Page: rmPage()})
		}),
		open(teamv1connect.TeamServiceTeamListProcedure, func(token string) error {
			return rmCall[teamv1.TeamListRequest, teamv1.TeamListResponse](base, teamv1connect.TeamServiceTeamListProcedure, token,
				&teamv1.TeamListRequest{Page: rmPage()})
		}),
		open(teamv1connect.TeamServiceTeamByIdsProcedure, func(token string) error {
			return rmCall[teamv1.TeamByIdsRequest, teamv1.TeamByIdsResponse](base, teamv1connect.TeamServiceTeamByIdsProcedure, token,
				&teamv1.TeamByIdsRequest{Filter: &teamv1.TeamByIdsFilter{Ids: []uint64{team}}})
		}),
	}
}

// rmServeTheContract serves every service the screens reach as its generated Unimplemented handler behind the real
// access interceptor and the probe — a request the interceptor lets in reaches the handler and answers Unimplemented.
func rmServeTheContract(t *testing.T, probe *rmProbe) string {
	t.Helper()

	opts := connect.WithInterceptors(rmInterceptor(rmFixedOwners()), probe)

	mux := http.NewServeMux()
	mux.Handle(financial_accountv1connect.NewFinancialAccountServiceHandler(financial_accountv1connect.UnimplementedFinancialAccountServiceHandler{}, opts))
	mux.Handle(financial_accountv1connect.NewFinancialAccountAnalyticServiceHandler(financial_accountv1connect.UnimplementedFinancialAccountAnalyticServiceHandler{}, opts))
	mux.Handle(expensev1connect.NewExpenseServiceHandler(expensev1connect.UnimplementedExpenseServiceHandler{}, opts))
	mux.Handle(sellingv1connect.NewShopServiceHandler(sellingv1connect.UnimplementedShopServiceHandler{}, opts))
	mux.Handle(userv1connect.NewUserServiceHandler(userv1connect.UnimplementedUserServiceHandler{}, opts))
	mux.Handle(teamv1connect.NewTeamServiceHandler(teamv1connect.UnimplementedTeamServiceHandler{}, opts))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return server.URL
}

var rmCallers = []struct {
	name string
	user uint64
}{
	{"root", rmRoot},
	{"the administrator", rmAdmin},
}

var rmPicked = []struct {
	name     string
	team     uint64
	outsider uint64 // the Owner of another team of the same type
	owner    uint64 // the picked team's own Owner
}{
	{"a selling team", rmSelling, rmSellerOutside, rmSellerOwner},
	{"a warehouse", rmWarehouse, rmKeeperOutside, rmWarehouseOwner},
}

// Every RPC the root team's Akun and Biaya screens send with the picked team's id is let in for Root and the
// Administrator — neither holds a role in that team — with that team as the request's scope, and marked an override
// there; for a selling team and for a warehouse alike.
func TestRootTeamMoney_EveryScreenRPCLetsRootInAsThePickedTeam(t *testing.T) {
	probe := &rmProbe{}
	base := rmServeTheContract(t, probe)

	for _, caller := range rmCallers {
		for _, picked := range rmPicked {
			t.Run(caller.name+" in "+picked.name, func(t *testing.T) {
				token := rmBearer(t, caller.user)

				for _, rpc := range rmScreenRPCs(base, picked.team) {
					probe.reset()

					err := rpc.call(token)
					if connect.CodeOf(err) != connect.CodeUnimplemented {
						t.Errorf("%s: refused before the handler — %v", rpc.procedure, err)

						continue
					}

					seen, reached := probe.at(rpc.procedure)
					if !reached {
						t.Errorf("%s: the handler was not reached", rpc.procedure)

						continue
					}

					if !rpc.scoped {
						continue
					}

					if seen.scope != picked.team {
						t.Errorf("%s: scope = %d, want the picked team %d", rpc.procedure, seen.scope, picked.team)
					}

					if !seen.override {
						t.Errorf("%s: not an override — %s holds no role in the picked team", rpc.procedure, caller.name)
					}
				}
			})
		}
	}
}

// The gate is live, not open: another team's Owner (of the same type) sending the same scoped requests is refused before
// any handler, and the picked team's own Owner is let in WITHOUT the override mark.
func TestRootTeamMoney_TheSameRequestsHoldEveryoneElseToTheirTeam(t *testing.T) {
	probe := &rmProbe{}
	base := rmServeTheContract(t, probe)

	for _, picked := range rmPicked {
		t.Run(picked.name, func(t *testing.T) {
			outsider := rmBearer(t, picked.outsider)
			owner := rmBearer(t, picked.owner)

			for _, rpc := range rmScreenRPCs(base, picked.team) {
				if !rpc.scoped {
					continue
				}

				probe.reset()

				err := rpc.call(outsider)
				if connect.CodeOf(err) != connect.CodePermissionDenied {
					t.Errorf("%s: another team's Owner got %v, want PermissionDenied", rpc.procedure, err)
				}

				if _, reached := probe.at(rpc.procedure); reached {
					t.Errorf("%s: another team's Owner reached the handler", rpc.procedure)
				}

				probe.reset()

				err = rpc.call(owner)
				if connect.CodeOf(err) == connect.CodePermissionDenied || connect.CodeOf(err) == connect.CodeUnauthenticated {
					// A policy the team's own Owner does not hold is not this test's question.
					continue
				}

				seen, reached := probe.at(rpc.procedure)
				if reached && seen.override {
					t.Errorf("%s: the team's own Owner was marked an override", rpc.procedure)
				}
			}
		})
	}
}

// ── the money writes, on a database ──────────────────────────────────────────────────────────────────────────────

// rmMoney is the two real services, their composition-root seams and the event broker between them (capital_doors_test.go's
// newDoors), served behind validation and the real access interceptor as the app's handler chain has them.
type rmMoney struct {
	db       *gorm.DB
	accounts financial_accountv1connect.FinancialAccountServiceClient
	expenses expensev1connect.ExpenseServiceClient
}

func rmServeMoney(t *testing.T, db *gorm.DB, resolver rmResolver) *rmMoney {
	t.Helper()

	bus := newDoors(db)
	chain := connect.WithInterceptors(validate.NewInterceptor(), rmInterceptor(resolver))

	mux := http.NewServeMux()
	financial_account_service.NewRegister(mux, bus.accounts, chain)()
	expense_service.NewRegister(mux, bus.expenses, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return &rmMoney{
		db:       db,
		accounts: financial_accountv1connect.NewFinancialAccountServiceClient(server.Client(), server.URL),
		expenses: expensev1connect.NewExpenseServiceClient(server.Client(), server.URL),
	}
}

// rmAct is an RPC as the app serves it, called with `token`; it fails the test on an error.
func rmAct[Req, Res any](
	t *testing.T,
	token string,
	what string,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) *Res {
	t.Helper()

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	resp, err := rpc(context.Background(), req)
	if err != nil {
		t.Fatalf("%s: %v", what, err)
	}

	return resp.Msg
}

// rmStamps counts a team's account rows on `accounts` and its Biaya rows: how many, and how many stamped an override.
func rmStamps(t *testing.T, db *gorm.DB, team uint64, accounts []uint64) (int64, int64, int64, int64) {
	t.Helper()

	var books, booksStamped, costs, costsStamped int64

	err := db.Model(&fam.FinancialAccountLog{}).Where("account_id IN ?", accounts).Count(&books).Error
	if err != nil {
		t.Fatalf("count account rows: %v", err)
	}

	err = db.Model(&fam.FinancialAccountLog{}).Where("account_id IN ? AND is_override", accounts).Count(&booksStamped).Error
	if err != nil {
		t.Fatalf("count stamped account rows: %v", err)
	}

	err = db.Model(&expense_service_models.ExpenseRecord{}).Where("team_id = ?", team).Count(&costs).Error
	if err != nil {
		t.Fatalf("count Biaya rows: %v", err)
	}

	err = db.Model(&expense_service_models.ExpenseRecord{}).Where("team_id = ? AND is_override", team).Count(&costsStamped).Error
	if err != nil {
		t.Fatalf("count stamped Biaya rows: %v", err)
	}

	return books, booksStamped, costs, costsStamped
}

// Root and the Administrator, holding no role in the picked selling team or warehouse, run its money through the real
// services exactly as the screens do — open two accounts, mark one operational, transfer between them, record a cost
// (a selling team's Iklan, a warehouse's Listrik) paid from it, correct the cost — every write landing in the picked
// team, every account row and Biaya row stamped as their override, the payment Biaya posts to the account included.
func TestRootTeamMoney_RootMovesThePickedTeamsMoneyAsThatTeam(t *testing.T) {
	db := san_testdb.DB(t)
	selling := doorTeam(t, db, "selling", "RM-S")
	warehouse := doorTeam(t, db, "warehouse", "RM-W")
	money := rmServeMoney(t, db, rmResolver{})

	for _, caller := range rmCallers {
		for _, picked := range []struct {
			name string
			team uint64
			cost expensev1.ExpenseType
		}{
			{"a selling team", selling, expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE},
			{"a warehouse", warehouse, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY},
		} {
			t.Run(caller.name+" in "+picked.name, func(t *testing.T) {
				token := rmBearer(t, caller.user)
				team := picked.team
				c := money.accounts

				open := func(name string) uint64 {
					res := rmAct(t, token, "open "+name, c.FinancialAccountCreate, &financial_accountv1.FinancialAccountCreateRequest{
						TeamId: team, Type: financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_CASH,
						Provider: financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_CASH,
						Name:     name, OpeningBalance: 1_000_000, OpeningOn: time.Now().AddDate(0, 0, -3).Format("2006-01-02"),
					})
					if res.GetAccount().GetTeamId() != team {
						t.Fatalf("%s opened on team %d, want the picked team %d", name, res.GetAccount().GetTeamId(), team)
					}

					return res.GetAccount().GetId()
				}

				kas := open("Kas " + caller.name)
				kecil := open("Kas Kecil " + caller.name)
				today := time.Now().Format("2006-01-02")

				rmAct(t, token, "mark operational", c.FinancialAccountOperationalSet, &financial_accountv1.FinancialAccountOperationalSetRequest{
					TeamId: team, AccountId: kas, Operational: true,
				})
				rmAct(t, token, "transfer", c.FinancialAccountTransfer, &financial_accountv1.FinancialAccountTransferRequest{
					TeamId: team, FromAccountId: kas, ToAccountId: kecil, Amount: 100_000, OccurredOn: today, Note: "kas kecil",
				})

				_, _, costsBefore, stampedBefore := rmStamps(t, db, team, []uint64{kas, kecil})

				cost := rmAct(t, token, "record a cost", money.expenses.ExpenseCreate, &expensev1.ExpenseCreateRequest{
					TeamId: team, Type: picked.cost, Amount: 50_000, OccurredAt: today, FinanceAccountId: kas, Note: "dari tim Root",
				})
				if cost.GetExpense().GetTeamId() != team || !cost.GetExpense().GetIsOverride() {
					t.Fatalf("the cost reads team %d, override %v — want the picked team %d, an override",
						cost.GetExpense().GetTeamId(), cost.GetExpense().GetIsOverride(), team)
				}

				rmAct(t, token, "correct the cost", money.expenses.ExpenseAdjust, &expensev1.ExpenseAdjustRequest{
					TeamId: team, ExpenseId: cost.GetExpense().GetId(), Amount: -10_000, Note: "salah ketik",
				})

				// The screens' reads answer for the picked team: its accounts, the operational one's book, its Biaya.
				listed := rmAct(t, token, "list", c.FinancialAccountList, &financial_accountv1.FinancialAccountListRequest{
					TeamId: team, Page: rmPage(),
				})
				if len(listed.GetIds()) < 2 {
					t.Fatalf("the picked team lists %v, want its accounts", listed.GetIds())
				}

				book := rmAct(t, token, "the book", c.FinancialAccountLogList, &financial_accountv1.FinancialAccountLogListRequest{
					TeamId: team, Filter: &financial_accountv1.FinancialAccountLogListFilter{AccountId: kas}, Page: rmPage(),
				})
				// Opening, the transfer out, the cost, its correction.
				if got := book.GetPageInfo().GetTotalItems(); got != 4 {
					t.Fatalf("the operational account's book holds %d rows, want 4", got)
				}

				costs := rmAct(t, token, "Biaya", money.expenses.ExpenseList, &expensev1.ExpenseListRequest{
					TeamId: team, Filter: &expensev1.ExpenseListFilter{From: today, To: today}, Page: rmPage(),
				})
				if costs.GetPageInfo().GetTotalItems() == 0 {
					t.Fatal("the picked team's Biaya lists nothing")
				}

				// EVERY ROW ROOT WROTE THERE IS ITS OVERRIDE — the account rows (the openings, the transfer's two, the
				// payment and its correction Biaya posted) and the two Biaya rows.
				books, booksStamped, costsAfter, costsStamped := rmStamps(t, db, team, []uint64{kas, kecil})
				if books != 6 || booksStamped != books {
					t.Errorf("%d of the picked team's %d account rows stamped an override — want all 6", booksStamped, books)
				}

				if costsAfter-costsBefore != 2 || costsStamped-stampedBefore != 2 {
					t.Errorf("Biaya rows %d → %d, stamped %d → %d — want the cost and its correction, both an override",
						costsBefore, costsAfter, stampedBefore, costsStamped)
				}
			})
		}
	}
}

// The contrast on the same database: the picked team's own Owner recording there stamps no override — the stamp is the
// root team's from outside, not every write's.
func TestRootTeamMoney_TheTeamsOwnMoneyIsNoOverride(t *testing.T) {
	db := san_testdb.DB(t)
	warehouse := doorTeam(t, db, "warehouse", "RM-O")
	money := rmServeMoney(t, db, rmResolver{owns: map[uint64]uint64{rmWarehouseOwner: warehouse}})
	token := rmBearer(t, rmWarehouseOwner)
	today := time.Now().Format("2006-01-02")

	opened := rmAct(t, token, "open", money.accounts.FinancialAccountCreate, &financial_accountv1.FinancialAccountCreateRequest{
		TeamId: warehouse, Type: financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_CASH,
		Provider: financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_CASH,
		Name:     "Kas Gudang", OpeningBalance: 500_000, OpeningOn: time.Now().AddDate(0, 0, -3).Format("2006-01-02"),
	})
	kas := opened.GetAccount().GetId()

	rmAct(t, token, "mark operational", money.accounts.FinancialAccountOperationalSet, &financial_accountv1.FinancialAccountOperationalSetRequest{
		TeamId: warehouse, AccountId: kas, Operational: true,
	})
	rmAct(t, token, "record a cost", money.expenses.ExpenseCreate, &expensev1.ExpenseCreateRequest{
		TeamId: warehouse, Type: expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, Amount: 20_000, OccurredAt: today, FinanceAccountId: kas,
	})

	books, booksStamped, costs, costsStamped := rmStamps(t, db, warehouse, []uint64{kas})
	if books == 0 || costs == 0 || booksStamped != 0 || costsStamped != 0 {
		t.Fatalf("the Owner's own rows: %d account (%d stamped), %d Biaya (%d stamped) — want rows, none an override",
			books, booksStamped, costs, costsStamped)
	}
}
