package financial_report_v1

import (
	"context"

	"connectrpc.com/connect"
	"golang.org/x/sync/errgroup"

	financial_reportv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
)

// FinancialReportBalanceSheet answers the NERACA at the END of a day, a month or a year beside the period before's: each
// position read through its port as of the period's last day, Modal READ (setoran − prive + the opening balances, from
// the books' start), and the Selisih when the sides do not meet (a-neraca-that-does-not-balance-shows-its-selisih) — all
// by the one rule (statementTotals).
//
// LABA DITAHAN is computed here, never by the page: every Laba Bersih from the books' start to the period's first day.
// The two periods are contiguous, so ONE extra Laba Rugi window covers both — ditahan(previous) is the Laba Bersih of
// [BooksStart, previous.from − 1], and ditahan(current) = ditahan(previous) + Laba Bersih(previous). Laba periode ini
// is the same period's Laba Bersih. Every source of the three Laba Rugi windows and the two positions runs at once.
func (s *Service) FinancialReportBalanceSheet(
	ctx context.Context,
	req *connect.Request[financial_reportv1.FinancialReportBalanceSheetRequest],
) (*connect.Response[financial_reportv1.FinancialReportBalanceSheetResponse], error) {
	asked, err := periodsOf(req.Msg.GetGroupBy(), req.Msg.GetFrom(), s.now())
	if err != nil {
		return nil, err
	}

	teamID := req.Msg.GetTeamId()

	teamType, err := s.teamTypeOf(ctx, teamID)
	if err != nil {
		return nil, err
	}

	var before, previous, current incomeSources
	var previousPosition, currentPosition positionSources

	g, gctx := errgroup.WithContext(ctx)
	g.SetLimit(sourcesInFlight)
	s.readIncome(gctx, g, teamID, teamType, Window{From: BooksStart, To: dayBefore(asked.previous)}, &before)
	s.readIncome(gctx, g, teamID, teamType, asked.previous.window(), &previous)
	s.readIncome(gctx, g, teamID, teamType, asked.current.window(), &current)
	s.readPosition(gctx, g, teamID, teamType, asked.previous.window().To, &previousPosition)
	s.readPosition(gctx, g, teamID, teamType, asked.current.window().To, &currentPosition)

	err = g.Wait()
	if err != nil {
		return nil, err
	}

	incomeRows := statementRows(teamType, labaRugi)
	netOf := func(src incomeSources) float64 {
		return statementTotals(incomeRows, incomeFigures(src))[labaBersih]
	}

	ditahanPrevious := netOf(before)
	periodeIniPrevious := netOf(previous)
	ditahanCurrent := ditahanPrevious + periodeIniPrevious
	periodeIniCurrent := netOf(current)

	rows := statementRows(teamType, neraca)

	return connect.NewResponse(&financial_reportv1.FinancialReportBalanceSheetResponse{
		TeamType: teamType,
		Current: statementPeriod(asked.current, rows,
			positionFigures(currentPosition, ditahanCurrent, periodeIniCurrent), currentPosition.accounts.HeldRows),
		Previous: statementPeriod(asked.previous, rows,
			positionFigures(previousPosition, ditahanPrevious, periodeIniPrevious), previousPosition.accounts.HeldRows),
	}), nil
}
