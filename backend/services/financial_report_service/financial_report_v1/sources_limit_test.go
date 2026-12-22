package financial_report_v1_test

import (
	"context"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	frv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	fr "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
)

// THE FAN-OUT'S CAP (#450 B2c): a read runs at most fr.SourcesInFlight source calls at once — uncapped, a selling
// team's Neraca opened 23 database connections at once and a few reads together ran Postgres out of them — and still
// runs that many together (the cap is a limit, not a queue of one).

// crowdedBook answers like the fake book, but each source call holds a moment and is counted while it is in flight:
// the most at once is what the read let run together.
type crowdedBook struct {
	*fakeBook

	mu      sync.Mutex
	running int
	most    int
	calls   int
}

// enter counts a call in, holds it, and returns how to count it out.
func (c *crowdedBook) enter() func() {
	c.mu.Lock()
	c.running++
	c.calls++

	if c.running > c.most {
		c.most = c.running
	}
	c.mu.Unlock()

	time.Sleep(5 * time.Millisecond)

	return func() {
		c.mu.Lock()
		c.running--
		c.mu.Unlock()
	}
}

func (c *crowdedBook) SettlementSummary(ctx context.Context, team uint64, w fr.Window) (fr.SettlementSummary, error) {
	defer c.enter()()
	return c.fakeBook.SettlementSummary(ctx, team, w)
}

func (c *crowdedBook) OrderSettlementAwaitingAsOf(ctx context.Context, team uint64, day string) (fr.SettlementAwaiting, error) {
	defer c.enter()()
	return c.fakeBook.OrderSettlementAwaitingAsOf(ctx, team, day)
}

func (c *crowdedBook) ExpenseDaily(ctx context.Context, team uint64, w fr.Window) (fr.ExpenseTotals, error) {
	defer c.enter()()
	return c.fakeBook.ExpenseDaily(ctx, team, w)
}

func (c *crowdedBook) LiabilityDaily(ctx context.Context, team uint64, w fr.Window) (fr.LiabilityTotals, error) {
	defer c.enter()()
	return c.fakeBook.LiabilityDaily(ctx, team, w)
}

func (c *crowdedBook) LiabilityPositionAsOf(ctx context.Context, team uint64, day string) (fr.LiabilityPosition, error) {
	defer c.enter()()
	return c.fakeBook.LiabilityPositionAsOf(ctx, team, day)
}

func (c *crowdedBook) OrderGoods(ctx context.Context, team uint64, w fr.Window) (fr.OrderGoods, error) {
	defer c.enter()()
	return c.fakeBook.OrderGoods(ctx, team, w)
}

func (c *crowdedBook) InventoryValueAsOf(ctx context.Context, team uint64, day string) (fr.InventoryValue, error) {
	defer c.enter()()
	return c.fakeBook.InventoryValueAsOf(ctx, team, day)
}

func (c *crowdedBook) AccountSummary(ctx context.Context, team uint64, w fr.Window) (fr.AccountSummary, error) {
	defer c.enter()()
	return c.fakeBook.AccountSummary(ctx, team, w)
}

func (c *crowdedBook) FinancialAccountShippingTotal(ctx context.Context, team uint64, w fr.Window) (fr.AccountShipping, error) {
	defer c.enter()()
	return c.fakeBook.FinancialAccountShippingTotal(ctx, team, w)
}

// crowdedService is the read over a crowded book, today pinned as every other test's.
func crowdedService(c *crowdedBook) *fr.Service {
	s := fr.NewService(c, c, c, c, c, c, c)
	fr.SetClock(s, func() time.Time { return today })

	return s
}

// wantCapped checks a read made more source calls than the cap — so the cap had something to hold back — ran no more
// than the cap at once, and did run that many together.
func wantCapped(t *testing.T, what string, c *crowdedBook, calls int) {
	t.Helper()

	if c.calls != calls {
		t.Fatalf("%s made %d source calls, want %d", what, c.calls, calls)
	}

	if fr.SourcesInFlight < 2 || calls <= fr.SourcesInFlight {
		t.Fatalf("the cap is %d for %d calls — it must hold some back and still fan out", fr.SourcesInFlight, calls)
	}

	if c.most > fr.SourcesInFlight {
		t.Errorf("%s ran %d source calls at once, want at most %d", what, c.most, fr.SourcesInFlight)
	}

	if c.most < fr.SourcesInFlight {
		t.Errorf("%s ran at most %d source calls at once, want %d together — the sources fan out up to the cap", what,
			c.most, fr.SourcesInFlight)
	}
}

func TestFinancialReportIncomeStatement_RunsAtMostTheCapOfSourcesAtOnce(t *testing.T) {
	for _, group := range []analytic_basev1.GroupType{monthly, yearly} {
		c := &crowdedBook{fakeBook: newBook()}
		from := "2026-03-01"

		if group == yearly {
			from = "2026-01-01"
		}

		_, err := crowdedService(c).FinancialReportIncomeStatement(context.Background(),
			connect.NewRequest(&frv1.FinancialReportIncomeStatementRequest{TeamId: sellingTeam, GroupBy: group, From: from}))
		if err != nil {
			t.Fatalf("Laba Rugi %s: %v", group, err)
		}

		// A selling team's Laba Rugi: 5 sources × 2 periods + the accounts at each period's end.
		wantCapped(t, "the Laba Rugi "+group.String(), c, 12)
	}
}

func TestFinancialReportBalanceSheet_RunsAtMostTheCapOfSourcesAtOnce(t *testing.T) {
	for _, group := range []analytic_basev1.GroupType{monthly, yearly} {
		c := &crowdedBook{fakeBook: newBook()}
		from := "2026-03-01"

		if group == yearly {
			from = "2026-01-01"
		}

		res, err := crowdedService(c).FinancialReportBalanceSheet(context.Background(),
			connect.NewRequest(&frv1.FinancialReportBalanceSheetRequest{TeamId: sellingTeam, GroupBy: group, From: from}))
		if err != nil {
			t.Fatalf("Neraca %s: %v", group, err)
		}

		if res.Msg.GetTeamType() != teamv1.TeamType_TEAM_TYPE_SELLING {
			t.Fatalf("Neraca %s: team type %s", group, res.Msg.GetTeamType())
		}

		// A selling team's Neraca: 5 sources × 3 Laba Rugi windows + 4 positions × 2 days.
		wantCapped(t, "the Neraca "+group.String(), c, 23)
	}
}
