package main

import (
	"context"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	financial_report_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
	team_v1 "github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
)

// LAPORAN KEUANGAN'S PORTS (backlog #450): financial_report_service owns no table — every figure of its Laba Rugi and
// Neraca is read live from the service that owns it (ledger-is-retired-as-a-context), through one port per owning
// service (financial_report_v1/ports.go). These are the adapters: each calls the owning service's RPC HANDLER
// in-process, as liabilityTeamNames and expensePoster do — the report's own RPC has already run its policy against the
// caller's team, so a loopback hop per source would buy nothing. The OUTER ctx is passed on: inventory reads the
// caller's role off it, and a cancelled report cancels its sources.
//
// AN ADAPTER ONLY CARRIES. Each field is answered exactly as the owning service signs it — no sign flip, no sum of two
// fields, no formula (financial_report_v1/lines.go has every one of those). The one thing an adapter adds is CHUNKING:
// a source that caps its span is asked in capped chunks and the chunks SUMMED (a flow), a position taken from the LAST
// chunk alone — never a cap widened. A handler called in-process gets no validation interceptor, so each request is
// built the way the handler's own rules accept it (the seam tests run protovalidate on every one), and a handler's
// error is returned as it is — never swallowed into a zero.

// frMetricYears is how many calendar years one analytic MetricData chunk may touch: ONE — a calendar year is at most
// 366 days, san_metric.MaxRangeDays (a-metric-reads-at-most-a-year).
const frMetricYears = 1

// frDailyYears is how many calendar years one ExpenseDaily / LiabilityDaily call may touch at the YEARLY grain —
// san_period's Year.MaxBuckets(), 20.
const frDailyYears = 20

// frChunks cuts a window at calendar-year boundaries into pieces that each touch at most `years` calendar years, in
// order. A window it cannot read (not two days, or backwards) is returned whole, so the owning handler refuses it in
// its own words.
func frChunks(w financial_report_v1.Window, years int) []financial_report_v1.Window {
	from, err := time.Parse(time.DateOnly, w.From)
	if err != nil {
		return []financial_report_v1.Window{w}
	}

	to, err := time.Parse(time.DateOnly, w.To)
	if err != nil || to.Before(from) {
		return []financial_report_v1.Window{w}
	}

	out := []financial_report_v1.Window{}

	for start := from; !start.After(to); {
		end := time.Date(start.Year()+years-1, time.December, 31, 0, 0, 0, 0, time.UTC)
		if end.After(to) {
			end = to
		}

		out = append(out, financial_report_v1.Window{From: start.Format(time.DateOnly), To: end.Format(time.DateOnly)})
		start = end.AddDate(0, 0, 1)
	}

	return out
}

// frDateRange is a metric's one required filter: the window's two days, both inclusive.
func frDateRange(from, to string) *analytic_basev1.FilterItem {
	return &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_DateRangeFilter{
		DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: from, DateMax: to},
	}}
}

// frAddMap adds `from` into `into`, key by key.
func frAddMap(into, from map[int32]float64) {
	for k, v := range from {
		into[k] += v
	}
}

// ── settlement_service ───────────────────────────────────────────────────────────────────────────────────────────────

// frSettlementHandlers is the part of *settlement_v1.Service the report reads.
type frSettlementHandlers interface {
	MetricData(context.Context, *connect.Request[settlementv1.MetricDataRequest]) (*connect.Response[settlementv1.MetricDataResponse], error)
	SettlementDeductionTotal(context.Context, *connect.Request[settlementv1.SettlementDeductionTotalRequest]) (*connect.Response[settlementv1.SettlementDeductionTotalResponse], error)
	OrderSettlementAwaitingAsOf(context.Context, *connect.Request[settlementv1.OrderSettlementAwaitingAsOfRequest]) (*connect.Response[settlementv1.OrderSettlementAwaitingAsOfResponse], error)
}

// financialReportSettlement answers the SettlementReader: Penjualan, the platform's fees and reimbursements
// (SettlementAnalyticService.MetricData), the order-create deductions (SettlementAnalyticService.SettlementDeductionTotal)
// and *Belum cair* as of a day (OrderSettlementAwaitingAsOf).
type financialReportSettlement struct {
	settlement frSettlementHandlers
}

func NewFinancialReportSettlement(settlement *settlement_v1.Service) financial_report_v1.SettlementReader {
	return &financialReportSettlement{settlement: settlement}
}

// frSettlementMetricRequest is one chunk's summary of the team's sale and its types, by `posted_on`.
func frSettlementMetricRequest(teamID uint64, w financial_report_v1.Window) *settlementv1.MetricDataRequest {
	return &settlementv1.MetricDataRequest{
		TeamId:    teamID,
		GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
		Filters:   []*analytic_basev1.FilterItem{frDateRange(w.From, w.To)},
		MetricIds: []string{"metrics/settlement", "metrics/settlement/types"},
	}
}

// SettlementSummary sums every metric field over the window's ≤ 1-year chunks — all of them flows — and asks the
// order-create deductions ONCE over the whole window: that read has no span cap, so chunks would only multiply its calls.
func (a *financialReportSettlement) SettlementSummary(
	ctx context.Context,
	teamID uint64,
	window financial_report_v1.Window,
) (financial_report_v1.SettlementSummary, error) {
	out := financial_report_v1.SettlementSummary{}

	for _, chunk := range frChunks(window, frMetricYears) {
		res, err := a.settlement.MetricData(ctx, connect.NewRequest(frSettlementMetricRequest(teamID, chunk)))
		if err != nil {
			return financial_report_v1.SettlementSummary{}, err
		}

		for _, data := range res.Msg.GetMetricDatas() {
			if sale := data.GetSettlementSummary(); sale != nil {
				out.Sales += sale.GetSales()
			}

			if types := data.GetTypesSummary(); types != nil {
				out.ExternalAdsFee += types.GetExternalAdsFee()
				out.AffiliateFee += types.GetAffiliateFee()
				out.MarketplaceAdjustment += types.GetMarketplaceAdjustment()
				out.ShipmentAdjustment += types.GetShipmentAdjustment()
				out.LogisticReimbursement += types.GetLogisticReimbursement()
				out.PlatformReimbursement += types.GetPlatformReimbursement()
				out.MarketplaceProgram += types.GetMarketplaceProgram()
				out.Other += types.GetOther()
				out.SystemAdjustment += types.GetSystemAdjustment()
			}
		}
	}

	deductions, err := a.settlement.SettlementDeductionTotal(ctx, connect.NewRequest(&settlementv1.SettlementDeductionTotalRequest{
		TeamId: teamID,
		From:   window.From,
		To:     window.To,
	}))
	if err != nil {
		return financial_report_v1.SettlementSummary{}, err
	}

	out.OrderCreateDeduction = deductions.Msg.GetDeductionTotal()

	return out, nil
}

func (a *financialReportSettlement) OrderSettlementAwaitingAsOf(
	ctx context.Context,
	teamID uint64,
	day string,
) (financial_report_v1.SettlementAwaiting, error) {
	res, err := a.settlement.OrderSettlementAwaitingAsOf(ctx, connect.NewRequest(&settlementv1.OrderSettlementAwaitingAsOfRequest{
		TeamId: teamID,
		Day:    day,
	}))
	if err != nil {
		return financial_report_v1.SettlementAwaiting{}, err
	}

	return financial_report_v1.SettlementAwaiting{
		TotalInitialTotal:   res.Msg.GetTotalInitialTotal(),
		TotalDeductionTotal: res.Msg.GetTotalDeductionTotal(),
	}, nil
}

// ── expense_service ──────────────────────────────────────────────────────────────────────────────────────────────────

// frExpenseHandlers is the part of *expense_v1.Service the report reads.
type frExpenseHandlers interface {
	ExpenseDaily(context.Context, *connect.Request[expensev1.ExpenseDailyRequest]) (*connect.Response[expensev1.ExpenseDailyResponse], error)
}

// financialReportExpense answers the ExpenseReader from ExpenseDaily's `totals` — every kind, every shop.
type financialReportExpense struct {
	expense frExpenseHandlers
}

func NewFinancialReportExpense(expense *expense_v1.Service) financial_report_v1.ExpenseReader {
	return &financialReportExpense{expense: expense}
}

// frExpenseDailyRequest is one chunk at the YEARLY grain — the coarsest, which spans 20 years (the totals are the
// window's whatever the grain; the grain only sizes the `days` the report ignores).
func frExpenseDailyRequest(teamID uint64, w financial_report_v1.Window) *expensev1.ExpenseDailyRequest {
	return &expensev1.ExpenseDailyRequest{
		TeamId:  teamID,
		Filter:  &expensev1.ExpenseDailyFilter{From: w.From, To: w.To},
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_YEARLY,
	}
}

func (a *financialReportExpense) ExpenseDaily(
	ctx context.Context,
	teamID uint64,
	window financial_report_v1.Window,
) (financial_report_v1.ExpenseTotals, error) {
	out := financial_report_v1.ExpenseTotals{ByKind: map[int32]float64{}, ByType: map[int32]float64{}}

	for _, chunk := range frChunks(window, frDailyYears) {
		res, err := a.expense.ExpenseDaily(ctx, connect.NewRequest(frExpenseDailyRequest(teamID, chunk)))
		if err != nil {
			return financial_report_v1.ExpenseTotals{}, err
		}

		totals := res.Msg.GetTotals()
		frAddMap(out.ByKind, totals.GetByKind())
		frAddMap(out.ByType, totals.GetByType())
		out.MoneyIn += totals.GetMoneyIn()
	}

	return out, nil
}

// ── liability_service ────────────────────────────────────────────────────────────────────────────────────────────────

// frLiabilityHandlers is the part of *liability_v1.Service the report reads.
type frLiabilityHandlers interface {
	LiabilityDaily(context.Context, *connect.Request[liabilityv1.LiabilityDailyRequest]) (*connect.Response[liabilityv1.LiabilityDailyResponse], error)
	LiabilityPositionAsOf(context.Context, *connect.Request[liabilityv1.LiabilityPositionAsOfRequest]) (*connect.Response[liabilityv1.LiabilityPositionAsOfResponse], error)
}

// financialReportLiability answers the LiabilityReader: the window's ledger legs by source (LiabilityDaily's totals,
// every counterparty) and the two positions at a day's end (LiabilityPositionAsOf).
type financialReportLiability struct {
	liability frLiabilityHandlers
}

func NewFinancialReportLiability(liability *liability_v1.Service) financial_report_v1.LiabilityReader {
	return &financialReportLiability{liability: liability}
}

// frLiabilityDailyRequest is one chunk at the YEARLY grain, every counterparty.
func frLiabilityDailyRequest(teamID uint64, w financial_report_v1.Window) *liabilityv1.LiabilityDailyRequest {
	return &liabilityv1.LiabilityDailyRequest{
		TeamId:  teamID,
		Filter:  &liabilityv1.LiabilityDailyFilter{From: w.From, To: w.To},
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_YEARLY,
	}
}

func (a *financialReportLiability) LiabilityDaily(
	ctx context.Context,
	teamID uint64,
	window financial_report_v1.Window,
) (financial_report_v1.LiabilityTotals, error) {
	out := financial_report_v1.LiabilityTotals{BySource: map[int32]float64{}}

	for _, chunk := range frChunks(window, frDailyYears) {
		res, err := a.liability.LiabilityDaily(ctx, connect.NewRequest(frLiabilityDailyRequest(teamID, chunk)))
		if err != nil {
			return financial_report_v1.LiabilityTotals{}, err
		}

		frAddMap(out.BySource, res.Msg.GetTotals().GetBySource())
	}

	return out, nil
}

func (a *financialReportLiability) LiabilityPositionAsOf(
	ctx context.Context,
	teamID uint64,
	day string,
) (financial_report_v1.LiabilityPosition, error) {
	res, err := a.liability.LiabilityPositionAsOf(ctx, connect.NewRequest(&liabilityv1.LiabilityPositionAsOfRequest{
		TeamId: teamID,
		Day:    day,
	}))
	if err != nil {
		return financial_report_v1.LiabilityPosition{}, err
	}

	return financial_report_v1.LiabilityPosition{
		TotalReceivable: res.Msg.GetTotalReceivable(),
		TotalPayable:    res.Msg.GetTotalPayable(),
	}, nil
}

// ── selling_service (orders) ─────────────────────────────────────────────────────────────────────────────────────────

// frOrderHandlers is the part of *selling_v1.Analytic (OrderAnalyticService) the report reads.
type frOrderHandlers interface {
	OrderGoodsCostTotal(context.Context, *connect.Request[sellingv1.OrderGoodsCostTotalRequest]) (*connect.Response[sellingv1.OrderGoodsCostTotalResponse], error)
}

// financialReportOrders answers the OrderReader — HPP's goods cost, never the warehouse fee (that is Biaya gudang,
// liability's ORDER_FEE) — from OrderGoodsCostTotal.
type financialReportOrders struct {
	orders frOrderHandlers
}

func NewFinancialReportOrders(orders *selling_v1.Analytic) financial_report_v1.OrderReader {
	return &financialReportOrders{orders: orders}
}

// OrderGoods is ONE call per window, the long one included: the read has no span cap, and each call reads the team's
// orders of all time — chunks would only multiply that cost.
func (a *financialReportOrders) OrderGoods(
	ctx context.Context,
	teamID uint64,
	window financial_report_v1.Window,
) (financial_report_v1.OrderGoods, error) {
	res, err := a.orders.OrderGoodsCostTotal(ctx, connect.NewRequest(&sellingv1.OrderGoodsCostTotalRequest{
		TeamId: teamID,
		From:   window.From,
		To:     window.To,
	}))
	if err != nil {
		return financial_report_v1.OrderGoods{}, err
	}

	return financial_report_v1.OrderGoods{
		Created:       res.Msg.GetCreatedGoodsCost(),
		Cancelled:     res.Msg.GetCancelGoodsCost(),
		ReturnArrived: res.Msg.GetReturnArrivedGoodsCost(),
	}, nil
}

// ── inventory_service ────────────────────────────────────────────────────────────────────────────────────────────────

// frInventoryHandlers is the part of *inventory_v1.Service the report reads.
type frInventoryHandlers interface {
	MetricData(context.Context, *connect.Request[inventoryv1.MetricDataRequest]) (*connect.Response[inventoryv1.MetricDataResponse], error)
	WarehouseTransferInTransitAsOf(context.Context, *connect.Request[inventoryv1.WarehouseTransferInTransitAsOfRequest]) (*connect.Response[inventoryv1.WarehouseTransferInTransitAsOfResponse], error)
	CreatedBatchValueAsOf(context.Context, *connect.Request[inventoryv1.CreatedBatchValueAsOfRequest]) (*connect.Response[inventoryv1.CreatedBatchValueAsOfResponse], error)
}

// financialReportInventory answers the InventoryReader: the team's OWN goods' value — on hand and in transit — at a
// day's end: InventoryAnalyticService.MetricData's Ready stock headline and WarehouseTransferInTransitAsOf (what the
// Transfer metric's in transit read until warehouse-transfer-is-the-owners-sixteen-fields took it out of that metric);
// and, beside them, CreatedBatchValueAsOf — the created batches received by then, at their value at Terima (Modal's).
type financialReportInventory struct {
	inventory frInventoryHandlers
}

func NewFinancialReportInventory(inventory *inventory_v1.Service) financial_report_v1.InventoryReader {
	return &financialReportInventory{inventory: inventory}
}

// frInventoryRequest is the one day as the window — on hand is a position, read at the window's last day (never after
// today: inventory cuts a day still to come at today itself) — and the team as the TEAM key, the goods' OWNER (the
// reader alone would also count other teams' goods held in a warehouse team's building).
func frInventoryRequest(teamID uint64, day string) *inventoryv1.MetricDataRequest {
	return &inventoryv1.MetricDataRequest{
		TeamId:  teamID,
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
		Filters: []*analytic_basev1.FilterItem{
			frDateRange(day, day),
			{F: &analytic_basev1.FilterItem_TeamFilter{TeamFilter: &analytic_basev1.TeamFilter{TeamId: teamID}}},
		},
		MetricIds: []string{"metrics/inventory/ready"},
	}
}

// frInTransitRequest is the team's own goods on a transfer at the day's end.
func frInTransitRequest(teamID uint64, day string) *inventoryv1.WarehouseTransferInTransitAsOfRequest {
	return &inventoryv1.WarehouseTransferInTransitAsOfRequest{TeamId: teamID, Day: day}
}

// frCreatedBatchRequest is the team's own created batches received by the day's end.
func frCreatedBatchRequest(teamID uint64, day string) *inventoryv1.CreatedBatchValueAsOfRequest {
	return &inventoryv1.CreatedBatchValueAsOfRequest{TeamId: teamID, Day: day}
}

func (a *financialReportInventory) InventoryValueAsOf(
	ctx context.Context,
	teamID uint64,
	day string,
) (financial_report_v1.InventoryValue, error) {
	res, err := a.inventory.MetricData(ctx, connect.NewRequest(frInventoryRequest(teamID, day)))
	if err != nil {
		return financial_report_v1.InventoryValue{}, err
	}

	out := financial_report_v1.InventoryValue{}

	for _, data := range res.Msg.GetMetricDatas() {
		if ready := data.GetReadySummary(); ready != nil {
			out.OnHandValue = ready.GetOnHandValue()
		}
	}

	transit, err := a.inventory.WarehouseTransferInTransitAsOf(ctx, connect.NewRequest(frInTransitRequest(teamID, day)))
	if err != nil {
		return financial_report_v1.InventoryValue{}, err
	}

	out.InTransitValue = transit.Msg.GetInTransitValue()

	created, err := a.inventory.CreatedBatchValueAsOf(ctx, connect.NewRequest(frCreatedBatchRequest(teamID, day)))
	if err != nil {
		return financial_report_v1.InventoryValue{}, err
	}

	out.CreatedBatchValue = created.Msg.GetCreatedValue()

	return out, nil
}

// ── financial_account_service ────────────────────────────────────────────────────────────────────────────────────────

// frAccountHandlers is the part of *financial_account_v1.Service the report reads.
type frAccountHandlers interface {
	MetricData(context.Context, *connect.Request[financial_accountv1.MetricDataRequest]) (*connect.Response[financial_accountv1.MetricDataResponse], error)
	MetricSearch(context.Context, *connect.Request[financial_accountv1.MetricSearchRequest]) (*connect.Response[financial_accountv1.MetricSearchResponse], error)
	FinancialAccountShippingTotal(context.Context, *connect.Request[financial_accountv1.FinancialAccountShippingTotalRequest]) (*connect.Response[financial_accountv1.FinancialAccountShippingTotalResponse], error)
}

// financialReportAccounts answers the FinancialAccountReader: the accounts' summary (Account changes — Kas & Bank,
// Modal), whether any account held a row, and the account-only shipping.
type financialReportAccounts struct {
	accounts frAccountHandlers
}

func NewFinancialReportAccounts(accounts *financial_account_v1.Service) financial_report_v1.FinancialAccountReader {
	return &financialReportAccounts{accounts: accounts}
}

// frAccountMetric is the Account changes metric — its id, as the summary asks and the search ranks by.
const frAccountMetric = "metrics/financial_accounts"

// frAccountSummaryRequest is one chunk's headline over every account of the team, archived ones included.
func frAccountSummaryRequest(teamID uint64, w financial_report_v1.Window) *financial_accountv1.MetricDataRequest {
	return &financial_accountv1.MetricDataRequest{
		TeamId:    teamID,
		GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
		Filters:   []*analytic_basev1.FilterItem{frDateRange(w.From, w.To)},
		MetricIds: []string{frAccountMetric},
	}
}

// frAccountHeldRequest is the first account of the team's ACCOUNT table over a window — a table that holds "every account
// of the team with a row up to the window's END, a quiet one included" (MetricSearch), so one key means one row held.
func frAccountHeldRequest(teamID uint64, w financial_report_v1.Window) *financial_accountv1.MetricSearchRequest {
	return &financial_accountv1.MetricSearchRequest{
		TeamId:  teamID,
		GroupBy: analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT,
		Filters: []*analytic_basev1.FilterItem{frDateRange(w.From, w.To)},
		Sort:    &analytic_basev1.MetricSort{MetricId: frAccountMetric, Field: "closing_balance"},
		Page:    &analytic_basev1.PaginationFilter{Offset: 0, Limit: 1},
	}
}

// AccountSummary sums the flows (capital, the opening deposits) over the window's ≤ 1-year chunks and takes the
// position (the closing balance) from the LAST chunk — which, like every chunk, starts from the balance carried in.
// Whether a row was held by the window's end is the last chunk's ACCOUNT table: it already counts every account with a
// row before that chunk.
func (a *financialReportAccounts) AccountSummary(
	ctx context.Context,
	teamID uint64,
	window financial_report_v1.Window,
) (financial_report_v1.AccountSummary, error) {
	out := financial_report_v1.AccountSummary{}
	chunks := frChunks(window, frMetricYears)

	for _, chunk := range chunks {
		res, err := a.accounts.MetricData(ctx, connect.NewRequest(frAccountSummaryRequest(teamID, chunk)))
		if err != nil {
			return financial_report_v1.AccountSummary{}, err
		}

		for _, data := range res.Msg.GetMetricDatas() {
			if changes := data.GetChangesSummary(); changes != nil {
				out.Capital += changes.GetCapital()
				out.AccountOpening += changes.GetAccountOpening()
				out.ClosingBalance = changes.GetClosingBalance()
			}
		}
	}

	held, err := a.accounts.MetricSearch(ctx, connect.NewRequest(frAccountHeldRequest(teamID, chunks[len(chunks)-1])))
	if err != nil {
		return financial_report_v1.AccountSummary{}, err
	}

	out.HeldRows = len(held.Msg.GetKeys().GetIds().GetIds()) > 0

	return out, nil
}

func (a *financialReportAccounts) FinancialAccountShippingTotal(
	ctx context.Context,
	teamID uint64,
	window financial_report_v1.Window,
) (financial_report_v1.AccountShipping, error) {
	res, err := a.accounts.FinancialAccountShippingTotal(ctx, connect.NewRequest(&financial_accountv1.FinancialAccountShippingTotalRequest{
		TeamId: teamID,
		From:   window.From,
		To:     window.To,
	}))
	if err != nil {
		return financial_report_v1.AccountShipping{}, err
	}

	return financial_report_v1.AccountShipping{Amount: res.Msg.GetAmount()}, nil
}

// ── team_service ─────────────────────────────────────────────────────────────────────────────────────────────────────

// financialReportTeams answers the TeamReader with the team's type from team_service's TeamByIds handler — the same
// in-process read liabilityTeamNames.TeamFacts makes, reused rather than copied. An unknown or deleted team is absent
// from TeamByIds, so it reads TEAM_TYPE_UNSPECIFIED (the report answers NotFound).
type financialReportTeams struct {
	teams *liabilityTeamNames
}

func NewFinancialReportTeams(teams *team_v1.Service) financial_report_v1.TeamReader {
	return &financialReportTeams{teams: &liabilityTeamNames{teams: teams}}
}

func (a *financialReportTeams) TeamType(ctx context.Context, teamID uint64) (teamv1.TeamType, error) {
	facts, err := a.teams.TeamFacts(ctx, []uint64{teamID})
	if err != nil {
		return teamv1.TeamType_TEAM_TYPE_UNSPECIFIED, err
	}

	return facts[teamID].Type, nil
}
