package financial_report_v1

import (
	"time"

	financial_reportv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
)

// SetClock sets the clock the period rules read ("after this month") — a test pins today.
func SetClock(s *Service, now func() time.Time) {
	s.now = now
}

// SourcesInFlight is the fan-out's cap — how many source calls one read runs at once.
const SourcesInFlight = sourcesInFlight

// StatementTotals is the one totals rule over a team type's rows, for a test that hands it a figure no port can send —
// a no-source line's.
func StatementTotals(
	teamType teamv1.TeamType,
	balanceSheet bool,
	figures map[financial_reportv1.FinancialReportLine]float64,
) map[financial_reportv1.FinancialReportLine]float64 {
	kind := labaRugi
	if balanceSheet {
		kind = neraca
	}

	return statementTotals(statementRows(teamType, kind), figures)
}
