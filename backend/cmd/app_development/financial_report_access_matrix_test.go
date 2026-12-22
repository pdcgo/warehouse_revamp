package main

import (
	"context"
	"fmt"
	"testing"

	"connectrpc.com/connect"

	financial_reportv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// LAPORAN KEUANGAN'S ACCESS MATRIX THROUGH THE REAL INTERCEPTOR (#450; who reads it = the Biaya audience, the design's
// policy — ROOT, ADMINISTRATOR, SELLING_OWNER, SELLING_ADMIN, WAREHOUSE_OWNER, WAREHOUSE_ADMIN): every caller × both
// reads, sent as the app sends them — a bearer, the validator, the REAL access interceptor with the real team-type reader
// (teamKinds over the seeded `teams` rows) — over fraSeed's world (the real adapters over the real handlers), with
// app_access_matrix_test.go's people (amResolver, amBearer) over its teams. An allowed call's DATA is checked too: the
// team type the page picks its rows by, and a line only that type draws.
//
//   - Allowed: the selling team's owner and admin in it; the warehouse's owner and admin in it; Root and the root team's
//     Administrator in the root team, the selling team and the warehouse (the scope bypass); the admin team's monitor —
//     owner and administrator — in a selling team and a warehouse (both reads are NO_SIDE_EFFECTS); the selling owner's
//     AI agent in its one team.
//   - Refused (PermissionDenied): the selling team's CS, the warehouse's staff, a manager of another team, a person in no
//     team, the monitor in the root team and in its own admin team (no role there the policy names), the agent outside
//     its team. No bearer: Unauthenticated.

// frmAdminAdmin is the admin team's Administrator — amResolver knows only its owner.
const frmAdminAdmin uint64 = 450_61

// frmResolver is amResolver plus the admin team's Administrator, who holds ROLE_ADMIN_ADMINISTRATOR there.
type frmResolver struct {
	amResolver
}

func (r frmResolver) Resolve(ctx context.Context, userID, teamID uint64) (access_interceptors.Access, error) {
	if userID != frmAdminAdmin {
		return r.amResolver.Resolve(ctx, userID, teamID)
	}

	access := access_interceptors.Access{AdminTeamRole: role_basev1.Role_ROLE_ADMIN_ADMINISTRATOR}
	if teamID == r.teams.admin {
		access.Role = role_basev1.Role_ROLE_ADMIN_ADMINISTRATOR
	}

	return access, nil
}

// frmAgentToken is the selling owner's AI agent credential, granted the selling team alone.
const frmAgentToken = access_interceptors.AgentTokenPrefix + "financial-report-matrix"

// frmAgents is user_service's agent store for the matrix: the one live credential.
type frmAgents struct{}

func (frmAgents) VerifyAgent(_ context.Context, token string) (*access_interceptors.AgentGrant, error) {
	if token != frmAgentToken {
		return nil, access_interceptors.ErrInvalidAgentCredential
	}

	return &access_interceptors.AgentGrant{CredentialID: 1, UserID: amSellOwner, TeamID: fraSelling}, nil
}

// frmCaller is one row: who, in which team, and what both reads answer them.
type frmCaller struct {
	who    string
	userID uint64
	bearer string // an explicit bearer (the agent's, or none); empty = amBearer(userID)
	team   uint64
	// The team type both reads answer — 0 = refused with `refused`.
	teamType teamv1.TeamType
	refused  connect.Code
}

func frmCallers() []frmCaller {
	selling, warehouse, root := teamv1.TeamType_TEAM_TYPE_SELLING, teamv1.TeamType_TEAM_TYPE_WAREHOUSE, teamv1.TeamType_TEAM_TYPE_ROOT
	denied := connect.CodePermissionDenied

	return []frmCaller{
		{who: "selling owner in the selling team", userID: amSellOwner, team: fraSelling, teamType: selling},
		{who: "selling admin in the selling team", userID: amSellAdmin, team: fraSelling, teamType: selling},
		{who: "warehouse owner in the warehouse", userID: amWhOwner, team: fraWarehouse, teamType: warehouse},
		{who: "warehouse admin in the warehouse", userID: amWhAdmin, team: fraWarehouse, teamType: warehouse},
		{who: "Root in the root team", userID: amRoot, team: san_auth.RootTeamID, teamType: root},
		{who: "Root in the selling team", userID: amRoot, team: fraSelling, teamType: selling},
		{who: "Root in the warehouse", userID: amRoot, team: fraWarehouse, teamType: warehouse},
		{who: "the root team's Administrator in the root team", userID: amAdmin, team: san_auth.RootTeamID, teamType: root},
		{who: "the root team's Administrator in the selling team", userID: amAdmin, team: fraSelling, teamType: selling},
		{who: "the root team's Administrator in the warehouse", userID: amAdmin, team: fraWarehouse, teamType: warehouse},
		{who: "the admin team's owner monitoring the selling team", userID: amAdminTeam, team: fraSelling, teamType: selling},
		{who: "the admin team's owner monitoring the warehouse", userID: amAdminTeam, team: fraWarehouse, teamType: warehouse},
		{who: "the admin team's administrator monitoring the selling team", userID: frmAdminAdmin, team: fraSelling, teamType: selling},
		{who: "the admin team's administrator monitoring the warehouse", userID: frmAdminAdmin, team: fraWarehouse, teamType: warehouse},
		{who: "the selling owner's AI agent in its team", bearer: frmAgentToken, team: fraSelling, teamType: selling},

		{who: "selling CS in the selling team", userID: amSellCS, team: fraSelling, refused: denied},
		{who: "warehouse staff in the warehouse", userID: amWhStaff, team: fraWarehouse, refused: denied},
		{who: "another selling team's owner", userID: amOtherOwner, team: fraSelling, refused: denied},
		{who: "the selling owner in the warehouse", userID: amSellOwner, team: fraWarehouse, refused: denied},
		{who: "the warehouse owner in the selling team", userID: amWhOwner, team: fraSelling, refused: denied},
		{who: "the selling owner in the root team", userID: amSellOwner, team: san_auth.RootTeamID, refused: denied},
		{who: "a person in no team", userID: amNonMember, team: fraSelling, refused: denied},
		{who: "the admin team's owner in the root team", userID: amAdminTeam, team: san_auth.RootTeamID, refused: denied},
		{who: "the admin team's administrator in the root team", userID: frmAdminAdmin, team: san_auth.RootTeamID, refused: denied},
		{who: "the admin team's owner in its own team", userID: amAdminTeam, team: fraAdminTeam, refused: denied},
		{who: "the selling owner's AI agent in the warehouse", bearer: frmAgentToken, team: fraWarehouse, refused: denied},
		{who: "no bearer", bearer: "-", team: fraSelling, refused: connect.CodeUnauthenticated},
	}
}

// frmReq is the request as the caller sends it.
func frmReq[T any](t *testing.T, c frmCaller, msg *T) *connect.Request[T] {
	t.Helper()

	switch c.bearer {
	case "":
		return amReq(t, c.userID, msg)
	case "-":
		return connect.NewRequest(msg)
	}

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+c.bearer)

	return req
}

// frmOwnLine is a line only that team type's statement draws — what proves the caller got THAT team's rows.
var frmOwnLine = map[teamv1.TeamType][2]string{
	teamv1.TeamType_TEAM_TYPE_SELLING:   {"PENJUALAN", "PIUTANG_MARKETPLACE"},
	teamv1.TeamType_TEAM_TYPE_WAREHOUSE: {"JASA_GUDANG", "UTANG_ANTAR_TIM_BARANG"},
	teamv1.TeamType_TEAM_TYPE_ROOT:      {"STOK_HILANG", "UTANG_ANTAR_TIM_BARANG"},
}

// frmCheck is one read's outcome against the row.
func frmCheck(t *testing.T, c frmCaller, read string, teamType teamv1.TeamType, current *financial_reportv1.FinancialReportPeriod, err error, own string) {
	t.Helper()

	if c.teamType == 0 {
		if connect.CodeOf(err) != c.refused {
			t.Errorf("%s — %s: err = %v, want %s", c.who, read, err, c.refused)
		}

		return
	}

	if err != nil {
		t.Errorf("%s — %s: %v, want 200", c.who, read, err)
		return
	}

	if teamType != c.teamType {
		t.Errorf("%s — %s: team type %s, want %s", c.who, read, teamType, c.teamType)
	}

	if _, drawn := fraFigures(current)[fl(own)]; !drawn {
		t.Errorf("%s — %s: the rows lack %s: %v", c.who, read, own, fraFigures(current))
	}

	// The root team's Laba Rugi is the warehouse's WITHOUT Jasa gudang.
	if c.teamType == teamv1.TeamType_TEAM_TYPE_ROOT {
		if _, drawn := fraFigures(current)[fl("JASA_GUDANG")]; drawn {
			t.Errorf("%s — %s: the root team's rows draw Jasa gudang", c.who, read)
		}
	}
}

func TestFinancialReportAccessMatrix(t *testing.T) {
	w := fraSeed(t)

	// Each caller by month and by DAY (Harian, #455): a grain changes no one's access.
	for _, grain := range frGrains() {
		t.Run(grain.name, func(t *testing.T) {
			frmMatrix(t, w, grain)
		})
	}
}

func frmMatrix(t *testing.T, w *fraWorld, grain frGrain) {
	for _, c := range frmCallers() {
		t.Run(c.who, func(t *testing.T) {
			income, err := w.client.FinancialReportIncomeStatement(context.Background(), frmReq(t, c, &financial_reportv1.FinancialReportIncomeStatementRequest{
				TeamId: c.team, GroupBy: grain.group, From: grain.from,
			}))

			var teamType teamv1.TeamType

			var current *financial_reportv1.FinancialReportPeriod

			if err == nil {
				teamType, current = income.Msg.GetTeamType(), income.Msg.GetCurrent()
			}

			frmCheck(t, c, "Laba Rugi", teamType, current, err, frmOwnLine[c.teamType][0])

			balance, err := w.client.FinancialReportBalanceSheet(context.Background(), frmReq(t, c, &financial_reportv1.FinancialReportBalanceSheetRequest{
				TeamId: c.team, GroupBy: grain.group, From: grain.from,
			}))
			if err == nil {
				teamType, current = balance.Msg.GetTeamType(), balance.Msg.GetCurrent()
			}

			frmCheck(t, c, "Neraca", teamType, current, err, frmOwnLine[c.teamType][1])

			if testing.Verbose() {
				outcome := fmt.Sprintf("200 %s rows", c.teamType)
				if c.teamType == 0 {
					outcome = c.refused.String()
				}

				t.Logf("THEN %s: team %d %s %s → %s", c.who, c.team, grain.name, grain.from, outcome)
			}
		})
	}
}
