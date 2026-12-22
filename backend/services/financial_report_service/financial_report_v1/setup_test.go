package financial_report_v1_test

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	frv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	fr "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
)

// THE FAKE BOOK — one struct answering all seven ports from maps keyed by the window (or the day) asked, so a test sets
// a figure for exactly one source over exactly one span and reads where it lands. A span nobody set answers zero, as a
// quiet source does. Every call is logged ("expense 2026-03-01..2026-03-31"), so a test can say which sources a team
// type reads and over which windows. Safe for the read's concurrent fan-out (-race).

const (
	sellingTeam   = uint64(12)
	warehouseTeam = uint64(11)
	rootTeam      = uint64(1)
	adminTeam     = uint64(2)
)

type fakeBook struct {
	mu sync.Mutex

	teamTypes map[uint64]teamv1.TeamType

	settlement map[fr.Window]fr.SettlementSummary
	awaiting   map[string]fr.SettlementAwaiting
	expense    map[fr.Window]fr.ExpenseTotals
	liability  map[fr.Window]fr.LiabilityTotals
	positions  map[string]fr.LiabilityPosition
	orders     map[fr.Window]fr.OrderGoods
	stock      map[string]fr.InventoryValue
	accounts   map[fr.Window]fr.AccountSummary
	shipping   map[fr.Window]fr.AccountShipping

	// failing names a source that answers an error: "expense", "liability", "positions", "settlement", "awaiting",
	// "orders", "stock", "accounts", "shipping", "team".
	failing string
	failErr error

	calls []string
}

func newBook() *fakeBook {
	return &fakeBook{
		teamTypes: map[uint64]teamv1.TeamType{
			sellingTeam:   teamv1.TeamType_TEAM_TYPE_SELLING,
			warehouseTeam: teamv1.TeamType_TEAM_TYPE_WAREHOUSE,
			rootTeam:      teamv1.TeamType_TEAM_TYPE_ROOT,
			adminTeam:     teamv1.TeamType_TEAM_TYPE_ADMIN,
		},
		settlement: map[fr.Window]fr.SettlementSummary{},
		awaiting:   map[string]fr.SettlementAwaiting{},
		expense:    map[fr.Window]fr.ExpenseTotals{},
		liability:  map[fr.Window]fr.LiabilityTotals{},
		positions:  map[string]fr.LiabilityPosition{},
		orders:     map[fr.Window]fr.OrderGoods{},
		stock:      map[string]fr.InventoryValue{},
		accounts:   map[fr.Window]fr.AccountSummary{},
		shipping:   map[fr.Window]fr.AccountShipping{},
	}
}

func (b *fakeBook) call(source, span string) error {
	b.mu.Lock()
	defer b.mu.Unlock()

	b.calls = append(b.calls, source+" "+span)

	if b.failing == source {
		if b.failErr != nil {
			return b.failErr
		}

		return errors.New(source + " is down")
	}

	return nil
}

func spanOf(w fr.Window) string { return w.From + ".." + w.To }

// called lists the logged calls of one source, sorted (the fan-out has no order).
func (b *fakeBook) called(source string) []string {
	b.mu.Lock()
	defer b.mu.Unlock()

	var out []string
	for _, c := range b.calls {
		if len(c) > len(source) && c[:len(source)+1] == source+" " {
			out = append(out, c[len(source)+1:])
		}
	}

	sort.Strings(out)
	return out
}

func (b *fakeBook) SettlementSummary(_ context.Context, _ uint64, w fr.Window) (fr.SettlementSummary, error) {
	err := b.call("settlement", spanOf(w))
	return b.settlement[w], err
}

func (b *fakeBook) OrderSettlementAwaitingAsOf(_ context.Context, _ uint64, day string) (fr.SettlementAwaiting, error) {
	err := b.call("awaiting", day)
	return b.awaiting[day], err
}

func (b *fakeBook) ExpenseDaily(_ context.Context, _ uint64, w fr.Window) (fr.ExpenseTotals, error) {
	err := b.call("expense", spanOf(w))
	return b.expense[w], err
}

func (b *fakeBook) LiabilityDaily(_ context.Context, _ uint64, w fr.Window) (fr.LiabilityTotals, error) {
	err := b.call("liability", spanOf(w))
	return b.liability[w], err
}

func (b *fakeBook) LiabilityPositionAsOf(_ context.Context, _ uint64, day string) (fr.LiabilityPosition, error) {
	err := b.call("positions", day)
	return b.positions[day], err
}

func (b *fakeBook) OrderGoods(_ context.Context, _ uint64, w fr.Window) (fr.OrderGoods, error) {
	err := b.call("orders", spanOf(w))
	return b.orders[w], err
}

func (b *fakeBook) InventoryValueAsOf(_ context.Context, _ uint64, day string) (fr.InventoryValue, error) {
	err := b.call("stock", day)
	return b.stock[day], err
}

func (b *fakeBook) AccountSummary(_ context.Context, _ uint64, w fr.Window) (fr.AccountSummary, error) {
	err := b.call("accounts", spanOf(w))
	return b.accounts[w], err
}

func (b *fakeBook) FinancialAccountShippingTotal(_ context.Context, _ uint64, w fr.Window) (fr.AccountShipping, error) {
	err := b.call("shipping", spanOf(w))
	return b.shipping[w], err
}

func (b *fakeBook) TeamType(_ context.Context, teamID uint64) (teamv1.TeamType, error) {
	err := b.call("team", fmt.Sprint(teamID))
	return b.teamTypes[teamID], err
}

// today is the tests' "now": 14 December 2026, mid-morning in Jakarta.
var today = time.Date(2026, time.December, 14, 10, 0, 0, 0, time.FixedZone("WIB", 7*60*60))

func newService(b *fakeBook) *fr.Service {
	return serviceAt(b, today)
}

func serviceAt(b *fakeBook, now time.Time) *fr.Service {
	s := fr.NewService(b, b, b, b, b, b, b)
	fr.SetClock(s, func() time.Time { return now })

	return s
}

// The windows the tests use: March 2026 (current) and February 2026 (previous), and what Laba ditahan's one long window
// is for them.
var (
	march    = fr.Window{From: "2026-03-01", To: "2026-03-31"}
	february = fr.Window{From: "2026-02-01", To: "2026-02-28"}
	untilJan = fr.Window{From: fr.BooksStart, To: "2026-01-31"}

	accountsToMarch    = fr.Window{From: fr.BooksStart, To: "2026-03-31"}
	accountsToFebruary = fr.Window{From: fr.BooksStart, To: "2026-02-28"}

	// A DAY (Harian): 10 March beside 9 March, and Laba ditahan's long window for them.
	tenthOfMarch = fr.Window{From: "2026-03-10", To: "2026-03-10"}
	ninthOfMarch = fr.Window{From: "2026-03-09", To: "2026-03-09"}
	untilEighth  = fr.Window{From: fr.BooksStart, To: "2026-03-08"}

	accountsToTenth = fr.Window{From: fr.BooksStart, To: "2026-03-10"}
	accountsToNinth = fr.Window{From: fr.BooksStart, To: "2026-03-09"}
)

const (
	daily   = analytic_basev1.GroupType_GROUP_TYPE_DAILY
	monthly = analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
	yearly  = analytic_basev1.GroupType_GROUP_TYPE_YEARLY
)

// grainCase is one period a line test runs on: its request, the Laba Rugi's window, the accounts' summary up to its
// end, and the Neraca's day.
type grainCase struct {
	name     string
	group    analytic_basev1.GroupType
	from     string
	w        fr.Window
	accounts fr.Window
	end      string
}

// grainsOfMarch: every line test runs by MONTH (March beside February) and by DAY (10 March beside 9 March) — a day's
// sources answer the window d..d and its positions the day itself (harian-is-a-period-beside-bulanan-and-tahunan).
var grainsOfMarch = []grainCase{
	{"March", monthly, "2026-03-01", march, accountsToMarch, "2026-03-31"},
	{"10 March", daily, "2026-03-10", tenthOfMarch, accountsToTenth, "2026-03-10"},
}

func incomeStatement(t *testing.T, b *fakeBook, team uint64, group analytic_basev1.GroupType, from string) *frv1.FinancialReportIncomeStatementResponse {
	t.Helper()

	res, err := newService(b).FinancialReportIncomeStatement(context.Background(), connect.NewRequest(&frv1.FinancialReportIncomeStatementRequest{
		TeamId:  team,
		GroupBy: group,
		From:    from,
	}))
	if err != nil {
		t.Fatalf("FinancialReportIncomeStatement(team %d, %s, %s): %v", team, group, from, err)
	}

	return res.Msg
}

func balanceSheet(t *testing.T, b *fakeBook, team uint64, group analytic_basev1.GroupType, from string) *frv1.FinancialReportBalanceSheetResponse {
	t.Helper()

	res, err := newService(b).FinancialReportBalanceSheet(context.Background(), connect.NewRequest(&frv1.FinancialReportBalanceSheetRequest{
		TeamId:  team,
		GroupBy: group,
		From:    from,
	}))
	if err != nil {
		t.Fatalf("FinancialReportBalanceSheet(team %d, %s, %s): %v", team, group, from, err)
	}

	return res.Msg
}

// amounts is a period's figures by line.
func amounts(p *frv1.FinancialReportPeriod) map[frv1.FinancialReportLine]float64 {
	out := map[frv1.FinancialReportLine]float64{}
	for _, f := range p.GetFigures() {
		out[f.GetLine()] = f.GetAmount()
	}

	return out
}

// linesOf is a period's rows, in the order sent.
func linesOf(p *frv1.FinancialReportPeriod) []frv1.FinancialReportLine {
	out := make([]frv1.FinancialReportLine, 0, len(p.GetFigures()))
	for _, f := range p.GetFigures() {
		out = append(out, f.GetLine())
	}

	return out
}

// noSourceOf is the lines a period sends with `no_source`.
func noSourceOf(p *frv1.FinancialReportPeriod) []frv1.FinancialReportLine {
	var out []frv1.FinancialReportLine
	for _, f := range p.GetFigures() {
		if f.GetNoSource() {
			out = append(out, f.GetLine())
		}
	}

	return out
}

// computed are the rows the totals rule computes — everything else is a line read from a source.
var computed = map[frv1.FinancialReportLine]bool{
	frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_PENDAPATAN:        true,
	frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_LABA_KOTOR:               true,
	frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_BEBAN:             true,
	frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_LABA_BERSIH:              true,
	frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_ASET:              true,
	frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_KEWAJIBAN:         true,
	frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_EKUITAS:           true,
	frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_SELISIH:                  true,
	frv1.FinancialReportLine_FINANCIAL_REPORT_LINE_JUMLAH_KEWAJIBAN_EKUITAS: true,
}

// onlyLine checks a figure landed on `want` with `amount` and on NO other source line of the period.
func onlyLine(t *testing.T, p *frv1.FinancialReportPeriod, want frv1.FinancialReportLine, amount float64) {
	t.Helper()

	got := amounts(p)
	if _, drawn := got[want]; !drawn {
		t.Fatalf("%s is not a row of this statement: %v", want, linesOf(p))
	}

	if got[want] != amount {
		t.Errorf("%s = %v, want %v", want, got[want], amount)
	}

	for l, v := range got {
		if l != want && !computed[l] && v != 0 {
			t.Errorf("%s = %v, want 0 — the figure landed on another line too", l, v)
		}
	}
}

func lines(names ...frv1.FinancialReportLine) []frv1.FinancialReportLine { return names }
