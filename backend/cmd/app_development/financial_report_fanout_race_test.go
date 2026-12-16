//go:build raceaudit

package main

import (
	"context"
	"sync"
	"testing"

	"connectrpc.com/connect"

	financial_reportv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	financial_report_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	product_v1 "github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	team_v1 "github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
)

// THE FAN-OUT ON THE REAL POOL (#450), under `-race`: financial_report_acceptance_test.go's world runs on san_testdb.DB —
// one transaction, one connection — so it takes its sources' database work in turn. Here nothing is serialised: the
// report's every source runs at once over the REAL adapters and handlers on the committing pool, as in production, and
// several reads run at once on top — a selling team, a warehouse and the root team, both statements. The reads write
// nothing; the two teams seeded are this test's own and are deleted after it (san_race.New empties whole tables — the
// `teams` table holds the root team, so it is not used here).
//
// Build-tagged raceaudit, so a committing test never runs beside the rolling-back ones (CLAUDE.md, the concurrency
// audit): go test -tags raceaudit -race -run TestFinancialReportFanOutOnThePool ./backend/cmd/app_development/
func TestFinancialReportFanOutOnThePool(t *testing.T) {
	db := san_testdb.Pool(t)

	const selling, warehouse uint64 = 9_450_391, 9_450_392

	cleanup := func() {
		err := db.Exec(`DELETE FROM teams WHERE id IN (?, ?)`, selling, warehouse).Error
		if err != nil {
			t.Errorf("cleanup: %v", err)
		}
	}

	cleanup()
	t.Cleanup(cleanup)

	for _, team := range []team_service_models.Team{
		{ID: selling, Type: "selling", Name: "Laporan Race Selling", TeamCode: "FRR1"},
		{ID: warehouse, Type: "warehouse", Name: "Laporan Race Gudang", TeamCode: "FRR2"},
	} {
		err := db.Create(&team).Error
		if err != nil {
			t.Fatalf("seed %s: %v", team.Name, err)
		}
	}

	accounts := financial_account_v1.NewService(db, nil, nil, nil)
	products := product_v1.NewService(db, NewProductHistory(db), ioiTeamCodes{db: db}, NewProductStockNarrower(db), NewProductCategoryTree(db), nil)
	teams := team_v1.NewService(db, nil, nil)

	report := financial_report_v1.NewService(
		NewFinancialReportSettlement(settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)),
		NewFinancialReportExpense(expense_v1.NewService(db, nil, NewExpensePayingAccounts(accounts), NewExpenseTeamSides(db), xaShops{})),
		NewFinancialReportLiability(liability_v1.NewService(db, nil, nil, NewLiabilityTeamNamer(teams))),
		NewFinancialReportOrders(selling_v1.NewAnalytic(db, nil)),
		NewFinancialReportInventory(inventory_v1.NewService(db, &ioiLedger{}, nil, ioiSuppliers{}, nil, NewInventoryProductReader(products),
			nil, nil, NewInventoryReturnOrders(db), ioiPeople{})),
		NewFinancialReportAccounts(accounts),
		NewFinancialReportTeams(teams),
	)

	cases := []struct {
		team uint64
		want teamv1.TeamType
	}{
		{selling, teamv1.TeamType_TEAM_TYPE_SELLING},
		{warehouse, teamv1.TeamType_TEAM_TYPE_WAREHOUSE},
		{san_auth.RootTeamID, teamv1.TeamType_TEAM_TYPE_ROOT},
	}

	from := fraDay(fraMonth(0))
	ctx := context.Background()

	// Every team's two statements at once — six reads, each running at most financial_report_v1's cap of sources
	// together (sourcesInFlight, 4: 24 in flight here). Before that cap a selling team's Neraca alone ran 23, and 24 reads
	// at once (4 rounds × 3 teams × 2) opened a connection per source and ran Postgres out of them — `FATAL: sorry, too
	// many clients already (SQLSTATE 53300)`. The cap bounds ONE read; the pool itself still has none
	// (san_dbsession.OpenGORM sets none), so enough reads at once can still reach the server's limit.
	var wg sync.WaitGroup

	for _, c := range cases {
		wg.Add(2)

		go func() {
			defer wg.Done()

			res, err := report.FinancialReportIncomeStatement(ctx, connect.NewRequest(&financial_reportv1.FinancialReportIncomeStatementRequest{
				TeamId: c.team, GroupBy: frMonthly, From: from,
			}))
			if err != nil || res.Msg.GetTeamType() != c.want {
				t.Errorf("Laba Rugi of %d: %v, %v", c.team, res, err)
			}
		}()

		go func() {
			defer wg.Done()

			res, err := report.FinancialReportBalanceSheet(ctx, connect.NewRequest(&financial_reportv1.FinancialReportBalanceSheetRequest{
				TeamId: c.team, GroupBy: frYearly, From: fraDay(fraJanuary()),
			}))
			if err != nil || res.Msg.GetTeamType() != c.want {
				t.Errorf("Neraca of %d: %v, %v", c.team, res, err)
			}
		}()
	}

	wg.Wait()

	// The same teams by DAY (Harian, #455) — today's two statements, every team at once.
	today := fraDay(fraToday())

	for _, c := range cases {
		wg.Add(2)

		go func() {
			defer wg.Done()

			res, err := report.FinancialReportIncomeStatement(ctx, connect.NewRequest(&financial_reportv1.FinancialReportIncomeStatementRequest{
				TeamId: c.team, GroupBy: frDaily, From: today,
			}))
			if err != nil || res.Msg.GetTeamType() != c.want {
				t.Errorf("today's Laba Rugi of %d: %v, %v", c.team, res, err)
			}
		}()

		go func() {
			defer wg.Done()

			res, err := report.FinancialReportBalanceSheet(ctx, connect.NewRequest(&financial_reportv1.FinancialReportBalanceSheetRequest{
				TeamId: c.team, GroupBy: frDaily, From: today,
			}))
			if err != nil || res.Msg.GetTeamType() != c.want {
				t.Errorf("today's Neraca of %d: %v, %v", c.team, res, err)
			}
		}()
	}

	wg.Wait()
}
