package financial_report_v1

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1/financial_reportv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// Service answers LAPORAN KEUANGAN (backlog #450): a team's Laba Rugi and Neraca, every figure read live through a port
// from the service that owns it (ports.go), the rows and their totals computed here by one rule (rows.go), each line's
// formula in one place (lines.go).
//
// IT OWNS NO TABLE — no models, no db_migrations (ledger-is-retired-as-a-context).
type Service struct {
	settlement SettlementReader
	expense    ExpenseReader
	liability  LiabilityReader
	orders     OrderReader
	inventory  InventoryReader
	accounts   FinancialAccountReader
	teams      TeamReader

	// now is the clock the period's "after this month" rule reads; a test sets it (export_test.go).
	now func() time.Time
}

var _ financial_reportv1connect.FinancialReportServiceHandler = (*Service)(nil)

// NewService takes one port per owning service — the composition root's adapters, each calling that service's RPC
// handlers in-process.
func NewService(
	settlement SettlementReader,
	expense ExpenseReader,
	liability LiabilityReader,
	orders OrderReader,
	inventory InventoryReader,
	accounts FinancialAccountReader,
	teams TeamReader,
) *Service {
	return &Service{
		settlement: settlement,
		expense:    expense,
		liability:  liability,
		orders:     orders,
		inventory:  inventory,
		accounts:   accounts,
		teams:      teams,
		now:        time.Now,
	}
}

// jakarta is the business day's zone — the period's month and year, and "this month", are Jakarta's.
var jakarta = time.FixedZone("WIB", 7*60*60)

const dateLayout = "2006-01-02"

// BooksStart is THE EARLIEST DAY THE BOOKS CAN HOLD — the start of Laba ditahan's window and of Modal's sum. Nothing the
// app records can be dated before it, so a window opening here misses nothing; a period ending before it reads no
// source at all. ⚠ My spec (#450): no earlier constant existed. Moving it later only shortens the long windows; moving
// it past a team's first record would drop that history from Laba ditahan and Modal (the Selisih would show it).
const BooksStart = "2020-01-01"

// errTeamNotFound is a team team_service knows no type for — sent through teamNotFound (refusals.go), NotFound.
var errTeamNotFound = errors.New("team not found")

// sourceError fails the whole read with the source named — no half statement. The source's own code AND its typed
// refusal ride on (san_refusal.PassOn): a source's refusal stays its origin service's `<Service>Error`, which the screen
// says — the report declares no case for it. A cancelled context stays Canceled; anything that is not a Connect error
// reads Unknown.
func sourceError(source string, err error) error {
	return san_refusal.PassOn(err, fmt.Errorf("financial report: %s: %w", source, err))
}

// teamTypeOf reads the team's type — it picks the rows and therefore which sources are read.
func (s *Service) teamTypeOf(ctx context.Context, teamID uint64) (teamv1.TeamType, error) {
	teamType, err := s.teams.TeamType(ctx, teamID)
	if err != nil {
		return teamv1.TeamType_TEAM_TYPE_UNSPECIFIED, sourceError("team", err)
	}

	if teamType == teamv1.TeamType_TEAM_TYPE_UNSPECIFIED {
		return teamv1.TeamType_TEAM_TYPE_UNSPECIFIED, teamNotFound()
	}

	return teamType, nil
}
