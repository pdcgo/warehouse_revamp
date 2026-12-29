package financial_report_v1

import (
	"context"

	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
)

// THE PORTS — every figure of the financial report comes through one of these, one interface per OWNING service
// (ledger-is-retired-as-a-context: no central book, no copy — each figure is read live from the service that owns it).
//
// The adapters live in the composition root and call the owning services' RPC handlers IN-PROCESS; the outer RPC has
// already run its own policy against the caller's team, so there is no loopback hop. AN ADAPTER ONLY CARRIES: it answers
// each field exactly as the owning service signs it — every sign flip and every line's formula is in this package
// (lines.go), so the unit tests on fake ports pin all of them.
//
// A WINDOW is any length: a source that caps its span (ExpenseDaily / LiabilityDaily: 366 days, 60 months, 20 years; a
// metric: a year) is chunked by its adapter and summed — never widened. A DAY is a Jakarta day, YYYY-MM-DD; a day not
// yet over, or still to come (the current period's last day), reads the source as it stands now.

// Window is an inclusive span of Jakarta days, YYYY-MM-DD.
type Window struct {
	From string
	To   string
}

// SettlementReader is settlement_service.
type SettlementReader interface {
	// SettlementSummary is SettlementAnalyticService.MetricData grouped by SUMMARY over the window, the team's own
	// figures: `metrics/settlement` and `metrics/settlement/types` — and SettlementAnalyticService.SettlementDeductionTotal
	// over the same window, the order-create deductions neither metric serves (#504).
	SettlementSummary(ctx context.Context, teamID uint64, window Window) (SettlementSummary, error)
	// OrderSettlementAwaitingAsOf is SettlementService.OrderSettlementAwaitingAsOf — *Belum cair* at the END of the day.
	OrderSettlementAwaitingAsOf(ctx context.Context, teamID uint64, day string) (SettlementAwaiting, error)
}

// SettlementSummary is SettlementMetric's `sales` and SettlementTypeMetric's fields, AS SETTLEMENT SIGNS THEM: `sales`
// positive (cancels netted); each type with the log's sign — what the platform moved toward the team positive, a fee it
// kept negative; the create deductions in the marketplace's sign — what it keeps negative.
type SettlementSummary struct {
	Sales                 float64 // SettlementMetric.sales
	ExternalAdsFee        float64 // SettlementTypeMetric.external_ads_fee
	AffiliateFee          float64 // SettlementTypeMetric.affiliate_fee
	MarketplaceAdjustment float64 // SettlementTypeMetric.marketplace_adjustment
	ShipmentAdjustment    float64 // SettlementTypeMetric.shipment_adjustment
	LogisticReimbursement float64 // SettlementTypeMetric.logistic_reimbursement
	PlatformReimbursement float64 // SettlementTypeMetric.platform_reimbursement
	MarketplaceProgram    float64 // SettlementTypeMetric.marketplace_program
	Other                 float64 // SettlementTypeMetric.other
	SystemAdjustment      float64 // SettlementTypeMetric.system_adjustment
	// SettlementDeductionTotalResponse.deduction_total — the deductions the marketplaces named in the orders' breakdowns
	// at their placement, a cancel netted, each on its `posted_on` day as `sales` counts: what they keep NEGATIVE.
	OrderCreateDeduction float64
}

// SettlementAwaiting is OrderSettlementAwaitingAsOfResponse.
type SettlementAwaiting struct {
	TotalInitialTotal   float64 // total_initial_total — POSITIVE, the sale of every order not paid out by the day's end
	TotalDeductionTotal float64 // total_deduction_total — the same orders' create deductions, the marketplace's sign (−)
}

// ExpenseReader is expense_service.
type ExpenseReader interface {
	// ExpenseDaily is ExpenseService.ExpenseDaily's `totals` over the window — every kind, every shop.
	ExpenseDaily(ctx context.Context, teamID uint64, window Window) (ExpenseTotals, error)
}

// ExpenseTotals is ExpenseTotals, AS EXPENSE SIGNS IT: `by_kind` each group's NET (its types summed, a money-in type
// lowering it, Prive raising and Setoran modal lowering the Lainnya group, its rows from before the types included),
// `by_type` per ExpenseType number signed by the type's direction (money in negative), `money_in` POSITIVE (the money-in
// rows but Setoran modal). Keys are the proto enums' numbers; an absent key reads 0.
type ExpenseTotals struct {
	ByKind  map[int32]float64 // ExpenseTotals.by_kind, keyed by ExpenseKind
	ByType  map[int32]float64 // ExpenseTotals.by_type, keyed by ExpenseType
	MoneyIn float64           // ExpenseTotals.money_in
}

// LiabilityReader is liability_service.
type LiabilityReader interface {
	// LiabilityDaily is LiabilityService.LiabilityDaily's `totals` over the window — every counterparty.
	LiabilityDaily(ctx context.Context, teamID uint64, window Window) (LiabilityTotals, error)
	// LiabilityPositionAsOf is LiabilityService.LiabilityPositionAsOf — the two tiles at the END of the day.
	LiabilityPositionAsOf(ctx context.Context, teamID uint64, day string) (LiabilityPosition, error)
}

// LiabilityTotals is LiabilityDailyTotals.by_source, AS LIABILITY SIGNS IT — from the team's own point of view: a
// receivable POSITIVE, a payable NEGATIVE. Keyed by LiabilitySourceType's number; an absent key reads 0.
type LiabilityTotals struct {
	BySource map[int32]float64 // LiabilityDailyTotals.by_source
}

// LiabilityPosition is LiabilityPositionAsOfResponse — both POSITIVE magnitudes.
type LiabilityPosition struct {
	TotalReceivable float64 // total_receivable — what the other teams owed this team
	TotalPayable    float64 // total_payable — what this team owed them
}

// OrderReader is selling_service's orders.
type OrderReader interface {
	// OrderGoods is the GOODS cost (never the warehouse fee) of the team's own orders that moved in the window —
	// placed, cancelled, return arrived — each on its move's Jakarta day, as the order metrics count them.
	OrderGoods(ctx context.Context, teamID uint64, window Window) (OrderGoods, error)
}

// OrderGoods is the three sums AS SELLING SIGNS THEM — each POSITIVE. HPP is the goods only: the warehouse fee is
// Biaya gudang, its own line, so the order metrics' `total_cost` (goods_cost + warehouse_fee) cannot feed it.
type OrderGoods struct {
	Created       float64 // Σ frozen goods_cost of the orders placed in the window
	Cancelled     float64 // Σ frozen goods_cost of the orders cancelled in the window
	ReturnArrived float64 // Σ frozen goods_cost of the orders whose return arrived in the window
}

// InventoryReader is inventory_service.
type InventoryReader interface {
	// InventoryValueAsOf is InventoryAnalyticService.MetricData's Ready stock, WarehouseTransferInTransitAsOf and
	// CreatedBatchValueAsOf at the day: the team's OWN goods (the TEAM key = the owner), wherever they sit — and what of
	// them the Owner brought in as created batches.
	InventoryValueAsOf(ctx context.Context, teamID uint64, day string) (InventoryValue, error)
}

// InventoryValue is three positions at the END of the day, rupiah, POSITIVE.
type InventoryValue struct {
	OnHandValue    float64 // InventoryReadyMetric.on_hand_value
	InTransitValue float64 // InventoryAnalyticService.WarehouseTransferInTransitAsOf in_transit_value
	// InventoryAnalyticService.CreatedBatchValueAsOf created_value — every created batch received by the day, at its
	// value at Terima (the minted units only: a claimed unit went back to its old batch). Modal's, never Persediaan's:
	// those goods are already in OnHandValue while they last (the-selling-owner-creates-a-batch, point 3).
	CreatedBatchValue float64
}

// FinancialAccountReader is financial_account_service.
type FinancialAccountReader interface {
	// AccountSummary is FinancialAccountAnalyticService.MetricData `metrics/financial_accounts` grouped by SUMMARY over
	// the window (every account of the team, archived ones included), plus whether any account held a row by the
	// window's end.
	AccountSummary(ctx context.Context, teamID uint64, window Window) (AccountSummary, error)
	// FinancialAccountShippingTotal is FinancialAccountAnalyticService.FinancialAccountShippingTotal over the window.
	FinancialAccountShippingTotal(ctx context.Context, teamID uint64, window Window) (AccountShipping, error)
}

// AccountSummary is AccountChangeMetric, AS FINANCIAL_ACCOUNT SIGNS IT: money in positive, money out negative.
type AccountSummary struct {
	ClosingBalance float64 // AccountChangeMetric.closing_balance — the balance at the window's LAST day, a position
	Capital        float64 // AccountChangeMetric.capital — Σ over the window: setoran positive, prive negative
	AccountOpening float64 // AccountChangeMetric.account_opening — Σ over the window: the accounts' opening deposits
	// HeldRows: any account of the team held a row on or before the window's last day — the one extra fact
	// `recorded` needs, answered by the summary the read makes anyway (never a probe of every service).
	HeldRows bool
}

// AccountShipping is FinancialAccountShippingTotalResponse.
type AccountShipping struct {
	Amount float64 // amount — POSITIVE = a cost: the account-only shipping (no Biaya record) of the window
}

// TeamReader is team_service.
type TeamReader interface {
	// TeamType is TeamService.TeamByIds' `type` for the team — TEAM_TYPE_UNSPECIFIED, nil error, for an unknown or
	// deleted team (TeamByIds omits it).
	TeamType(ctx context.Context, teamID uint64) (teamv1.TeamType, error)
}
