package financial_report_v1

import (
	"context"

	"connectrpc.com/connect"
	"golang.org/x/sync/errgroup"

	financial_reportv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
)

// FinancialReportIncomeStatement answers the LABA RUGI of a day, a month or a year beside the period before
// (the-financial-report-is-laba-rugi-and-neraca): every line read through its port over the period's Jakarta days, the
// subtotals and results by the one rule (statementTotals), the rows the team type's (statementRows).
//
// `recorded` per period: a figure that is not 0, or an account that held a row by the period's `to` — the accounts'
// summary is read for that one fact, never a probe of every service.
func (s *Service) FinancialReportIncomeStatement(
	ctx context.Context,
	req *connect.Request[financial_reportv1.FinancialReportIncomeStatementRequest],
) (*connect.Response[financial_reportv1.FinancialReportIncomeStatementResponse], error) {
	asked, err := periodsOf(req.Msg.GetGroupBy(), req.Msg.GetFrom(), s.now())
	if err != nil {
		return nil, err
	}

	teamID := req.Msg.GetTeamId()

	teamType, err := s.teamTypeOf(ctx, teamID)
	if err != nil {
		return nil, err
	}

	var current, previous incomeSources
	var currentAccounts, previousAccounts AccountSummary

	g, gctx := errgroup.WithContext(ctx)
	g.SetLimit(sourcesInFlight)
	s.readIncome(gctx, g, teamID, teamType, asked.current.window(), &current)
	s.readIncome(gctx, g, teamID, teamType, asked.previous.window(), &previous)
	s.readAccounts(gctx, g, teamID, asked.current.window().To, &currentAccounts)
	s.readAccounts(gctx, g, teamID, asked.previous.window().To, &previousAccounts)

	err = g.Wait()
	if err != nil {
		return nil, err
	}

	rows := statementRows(teamType, labaRugi)

	return connect.NewResponse(&financial_reportv1.FinancialReportIncomeStatementResponse{
		TeamType: teamType,
		Current:  statementPeriod(asked.current, rows, incomeFigures(current), currentAccounts.HeldRows),
		Previous: statementPeriod(asked.previous, rows, incomeFigures(previous), previousAccounts.HeldRows),
	}), nil
}
