package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1/liabilityv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE HUTANG & PIUTANG METRICS' `integration` ACCEPTANCE GIVEN — docs/acceptances/analytic/liability_metric.md 6, on
// credit_limit_acceptance_test.go's balanceWorld (finance_metric_acceptance_test.go's givens 12 and 13 do the same act),
// and the request_policy of LiabilityAnalyticService. The file's `unittest` givens are liability's own:
// backend/services/liability_service/liability_v1/liability_metric_acceptance_test.go.
//
// The act goes through LiabilityPaymentService/LiabilityPaymentConfirm behind the validator and the REAL access
// interceptor, Warehouse 1's owner accepting; then each role the given names reads Hutang daily over today through
// LiabilityAnalyticService/MetricData, for its own team.

// lmxToday is today alone, Jakarta.
func lmxToday() []*analytic_basev1.FilterItem {
	today := time.Now().In(time.FixedZone("WIB", 7*60*60)).Format("2006-01-02")

	return []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
		DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: today, DateMax: today},
	}}}
}

// lmxHutangToday is the Hutang request of a team, daily, over today.
func lmxHutangToday(team uint64) *liabilityv1.MetricDataRequest {
	filters := lmxToday()
	today := filters[0].GetDateRangeFilter().GetDateMin()

	return &liabilityv1.MetricDataRequest{
		TeamId:    team,
		GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_DAILY,
		Filters:   filters,
		Keys:      &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Days{Days: &analytic_basev1.DayList{Days: []string{today}}}},
		MetricIds: []string{"metrics/liabilities/payable"},
	}
}

// 6 — selling:owner and selling:admin want to see statistics (group daily, type hutang; Selling 1 owes Warehouse 1
// Rp 1.000.000 · payment Rp 500.000 accepted by Warehouse 1 today), call LiabilityPaymentConfirm → Perubahan Hutang
// −Rp 500.000 today. The debt is yesterday's — posted by the order's event, its legs back-dated — so today moves only by
// the accepted payment.
func TestLiabilityMetricAcceptance_6_AnAcceptedPaymentLowersTodaysHutang(t *testing.T) {
	baEachRole(t, []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN},
		func(t *testing.T, w *balanceWorld, role role_basev1.Role) {
			w.owes(t, 1_000_000)

			err := w.db.Exec(`UPDATE liability_logs SET created_at = created_at - INTERVAL '1 day' WHERE source_id = ?`, w.sourceID).Error
			if err != nil {
				t.Fatalf("back-date the debt to yesterday: %v", err)
			}

			paid := w.pays(t, 500_000)
			w.accepts(t, role_basev1.Role_ROLE_WAREHOUSE_OWNER, paid.GetId())

			server := httptest.NewServer(w.mux)
			t.Cleanup(server.Close)

			metrics := liabilityv1connect.NewLiabilityAnalyticServiceClient(server.Client(), server.URL)
			req := lmxHutangToday(baSelling1)

			res := baMust(t, w, role, metrics.MetricData, req)
			row := res.GetMetricDatas()[0].GetPayableByDay().GetItems()[req.GetKeys().GetDays().GetDays()[0]]

			if !san_money.Equal(row.GetPayableChange(), -500_000) {
				t.Errorf("Perubahan Hutang today %v — want −Rp 500.000", row.GetPayableChange())
			}

			if !san_money.Equal(row.GetPayableOpening(), 1_000_000) || !san_money.Equal(row.GetPayableClosing(), 500_000) {
				t.Errorf("Hutang Awal %v · Akhir %v — want Rp 1.000.000 · Rp 500.000", row.GetPayableOpening(), row.GetPayableClosing())
			}
		})
}

// ── the request_policy ─────────────────────────────────────────────────────────────────────────────────────────────

// lmxRoles resolves the seed's people — one per role, each in its own team — and the Root team's two, whose role in the
// root team is the global bypass.
type lmxRoles struct{}

func lmxTeamOf(role role_basev1.Role) uint64 {
	switch role {
	case role_basev1.Role_ROLE_ROOT, role_basev1.Role_ROLE_ADMINISTRATOR:
		return san_auth.RootTeamID
	}

	return baTeamOf(role)
}

func (lmxRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range []role_basev1.Role{role_basev1.Role_ROLE_ROOT, role_basev1.Role_ROLE_ADMINISTRATOR} {
		if baPerson(role) == user {
			access := access_interceptors.Access{RootRole: role}
			if team == san_auth.RootTeamID {
				access.Role = role
			}

			return access, nil
		}
	}

	return baSeedRoles{}.Resolve(context.Background(), user, team)
}

func (lmxRoles) Invalidate(context.Context, uint64) error { return nil }

// lmxCall is one RPC of LiabilityAnalyticService as the role's person calls it, for `team`.
func lmxCall(t *testing.T, client liabilityv1connect.LiabilityAnalyticServiceClient, signer *san_auth.Signer, role role_basev1.Role, team uint64, search bool) error {
	t.Helper()

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   baPerson(role),
		Username:     fmt.Sprintf("seed-%d", baPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	if search {
		req := connect.NewRequest(&liabilityv1.MetricSearchRequest{
			TeamId:  team,
			GroupBy: analytic_basev1.GroupType_GROUP_TYPE_COUNTERPARTY,
			Filters: lmxToday(),
			Sort:    &analytic_basev1.MetricSort{MetricId: "metrics/liabilities/receivable", Field: "receivable_closing"},
			Page:    &analytic_basev1.PaginationFilter{Limit: 20},
		})
		req.Header().Set("Authorization", "Bearer "+token)

		_, err = client.MetricSearch(context.Background(), req)

		return err
	}

	req := connect.NewRequest(lmxHutangToday(team))
	req.Header().Set("Authorization", "Bearer "+token)

	_, err = client.MetricData(context.Background(), req)

	return err
}

// THE READERS ARE KEWAJIBAN'S (liability-is-its-own-menu-of-three) AND ROOT'S: the owners and admins of selling and
// warehouse teams, each for its own team only, and the Root team's Root and Administrator, who read every team. A
// selling team's CS and a warehouse's staff are refused both RPCs.
func TestLiabilityMetricPolicy_TheKewajibanReadersAndRoot(t *testing.T) {
	db := san_testdb.DB(t)
	signer := san_auth.NewSigner("liability-metric-policy-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, lmxRoles{}))

	mux := http.NewServeMux()
	liability_service.NewRegister(mux, liability_v1.NewService(db, nil, nil, nil), chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	client := liabilityv1connect.NewLiabilityAnalyticServiceClient(server.Client(), server.URL)

	cases := []struct {
		role  role_basev1.Role
		admit bool
	}{
		{role_basev1.Role_ROLE_SELLING_OWNER, true},
		{role_basev1.Role_ROLE_SELLING_ADMIN, true},
		{role_basev1.Role_ROLE_WAREHOUSE_OWNER, true},
		{role_basev1.Role_ROLE_WAREHOUSE_ADMIN, true},
		{role_basev1.Role_ROLE_ROOT, true},
		{role_basev1.Role_ROLE_ADMINISTRATOR, true},
		{role_basev1.Role_ROLE_SELLING_CS, false},
		{role_basev1.Role_ROLE_WAREHOUSE_STAFF, false},
	}

	for _, c := range cases {
		for _, search := range []bool{false, true} {
			rpc := map[bool]string{false: "MetricData", true: "MetricSearch"}[search]

			t.Run(rpc+"/"+c.role.String(), func(t *testing.T) {
				err := lmxCall(t, client, signer, c.role, lmxTeamOf(c.role), search)

				refused := connect.CodeOf(err) == connect.CodePermissionDenied
				if refused == c.admit || (c.admit && err != nil) {
					t.Errorf("%s as %s: answered %v — want admitted %v", rpc, c.role, err, c.admit)
				}

				// Root reads every team; anyone else is refused another team's scope, whatever the role.
				other := baSelling1
				if lmxTeamOf(c.role) == baSelling1 {
					other = baWarehouse1
				}

				err = lmxCall(t, client, signer, c.role, other, search)

				isRoot := lmxTeamOf(c.role) == san_auth.RootTeamID
				if isRoot && err != nil {
					t.Errorf("%s as %s for team %d: answered %v — root reads every team", rpc, c.role, other, err)
				}

				if !isRoot && connect.CodeOf(err) != connect.CodePermissionDenied {
					t.Errorf("%s as %s for team %d: answered %v — want permission_denied", rpc, c.role, other, err)
				}
			})
		}
	}
}
