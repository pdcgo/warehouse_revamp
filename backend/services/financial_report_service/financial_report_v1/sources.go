package financial_report_v1

import (
	"context"

	"golang.org/x/sync/errgroup"

	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
)

// THE FAN-OUT. The sources are independent, so every call a read needs is scheduled on one errgroup and runs at once,
// bounded by the request's context: the first error cancels the rest and fails the whole read — never half a statement.
// Each call writes its own field, so no two goroutines share a variable.

// sourcesInFlight is how many source calls ONE read runs at once — its errgroup's limit (SetLimit), both reads; the
// rest wait their turn in the order scheduled. Uncapped, a selling team's Neraca opens 23 calls at once — each a
// connection of its own from a pool nothing caps — and a few reads together run Postgres out of connections
// (`FATAL: sorry, too many clients already`, SQLSTATE 53300). Picked from the perf run over a year of a busy selling
// team (backend/cmd/app_development/financial_report_perf_test.go, FRP_SWEEP): the smallest cap whose wall stayed within
// ~10 % of the uncapped one on every read — at 4, Laba Rugi 256 ms / 2.6 s and Neraca 5.3 s / 5.9 s (a month / a year)
// against 258 ms / 2.7 s / 5.5 s / 7.0 s uncapped; at 3 a month's Laba Rugi was 13 % slower, at 2 up to 24 %.
// Fewer calls at once also queue less on the database: the sources' summed time fell from 57 s to 20 s.
const sourcesInFlight = 4

// readIncome schedules the Laba Rugi's sources over a window — the team type says which: expense for every team; the
// ledger for a selling team (its fees owed) and a warehouse (its fees earned); settlement, the orders and the
// account-only shipping for a selling team. A window that ends before the books' start reads nothing.
func (s *Service) readIncome(ctx context.Context, g *errgroup.Group, teamID uint64, teamType teamv1.TeamType, w Window, out *incomeSources) {
	if !inBooks(w) {
		return
	}

	g.Go(func() error {
		totals, err := s.expense.ExpenseDaily(ctx, teamID, w)
		if err != nil {
			return sourceError("expense", err)
		}

		out.expense = totals
		return nil
	})

	if teamType == teamv1.TeamType_TEAM_TYPE_ROOT {
		return
	}

	g.Go(func() error {
		totals, err := s.liability.LiabilityDaily(ctx, teamID, w)
		if err != nil {
			return sourceError("liability", err)
		}

		out.liability = totals
		return nil
	})

	if !isSelling(teamType) {
		return
	}

	g.Go(func() error {
		summary, err := s.settlement.SettlementSummary(ctx, teamID, w)
		if err != nil {
			return sourceError("settlement", err)
		}

		out.settlement = summary
		return nil
	})

	g.Go(func() error {
		goods, err := s.orders.OrderGoods(ctx, teamID, w)
		if err != nil {
			return sourceError("orders", err)
		}

		out.orders = goods
		return nil
	})

	g.Go(func() error {
		shipping, err := s.accounts.FinancialAccountShippingTotal(ctx, teamID, w)
		if err != nil {
			return sourceError("financial account shipping", err)
		}

		out.shipping = shipping
		return nil
	})
}

// readAccounts schedules the accounts' summary from the books' start to the day: Kas & Bank, Modal, and whether any
// account held a row by then (`recorded`). A day before the books' start reads nothing.
func (s *Service) readAccounts(ctx context.Context, g *errgroup.Group, teamID uint64, day string, out *AccountSummary) {
	w := Window{From: BooksStart, To: day}
	if !inBooks(w) {
		return
	}

	g.Go(func() error {
		summary, err := s.accounts.AccountSummary(ctx, teamID, w)
		if err != nil {
			return sourceError("financial account", err)
		}

		*out = summary
		return nil
	})
}

// readPosition schedules the Neraca's positions at the END of the day: the accounts and the ledger's positions for
// every team; *Belum cair* and the stock's value for a selling team. A day before the books' start reads nothing.
func (s *Service) readPosition(ctx context.Context, g *errgroup.Group, teamID uint64, teamType teamv1.TeamType, day string, out *positionSources) {
	if day < BooksStart {
		return
	}

	s.readAccounts(ctx, g, teamID, day, &out.accounts)

	g.Go(func() error {
		position, err := s.liability.LiabilityPositionAsOf(ctx, teamID, day)
		if err != nil {
			return sourceError("liability position", err)
		}

		out.positions = position
		return nil
	})

	if !isSelling(teamType) {
		return
	}

	g.Go(func() error {
		awaiting, err := s.settlement.OrderSettlementAwaitingAsOf(ctx, teamID, day)
		if err != nil {
			return sourceError("settlement awaiting", err)
		}

		out.awaiting = awaiting
		return nil
	})

	g.Go(func() error {
		stock, err := s.inventory.InventoryValueAsOf(ctx, teamID, day)
		if err != nil {
			return sourceError("inventory", err)
		}

		out.stock = stock
		return nil
	})
}
