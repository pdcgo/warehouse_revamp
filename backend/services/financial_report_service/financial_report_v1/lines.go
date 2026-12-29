package financial_report_v1

import (
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
)

// EVERY LINE'S FORMULA — and every sign flip — lives here, over the ports' figures exactly as the owning services sign
// them (ports.go). The line-by-line source map is the #450 design §3 (phase B2 restates it in
// docs/services/financial_report_service/rpc.md). A line the team type does not draw is still computed — its source was
// simply not read, so it is 0 — and the rows (rows.go) decide what is sent.

// incomeSources is what the Laba Rugi reads over one window. A source the team type does not read stays zero.
type incomeSources struct {
	settlement SettlementSummary // selling
	expense    ExpenseTotals     // every team type
	orders     OrderGoods        // selling
	liability  LiabilityTotals   // selling, warehouse
	shipping   AccountShipping   // selling
}

// positionSources is what the Neraca reads as of one day.
type positionSources struct {
	accounts  AccountSummary     // every team type — over [BooksStart, the day]
	positions LiabilityPosition  // every team type
	awaiting  SettlementAwaiting // selling
	stock     InventoryValue     // selling
}

// courierAsks are the LiabilitySourceTypes a courier asked at a warehouse's door that the selling team owes back — a
// return's, a transfer's and a *Gudang bayar* parcel's (the daily statement's one courier column reads the same three).
var courierAsks = []liabilityv1.LiabilitySourceType{
	liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_RETURN_INCIDENTAL_FEE,
	liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_TRANSFER_FEE,
	liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_CUSTOM_SHIPMENT_FEE,
}

// notSpending are the expense types whose rows are NOT their group's spending, each with its group: the money-in types
// are Pendapatan lain-lain (`money_in`), Prive and Setoran modal are the accounts' capital — Modal
// (prive-and-deposit-on-pengeluaran-are-the-accounts-capital). ⚠ It mirrors those four types' direction and capital
// flags from expense_service's fixed type table (expense_v1/expense_types.go); a new money-in or capital type joins here.
var notSpending = []struct {
	expenseType expensev1.ExpenseType
	group       expensev1.ExpenseKind
}{
	{expensev1.ExpenseType_EXPENSE_TYPE_OUTSIDE_RECEIVABLE_RECEIVED, expensev1.ExpenseKind_EXPENSE_KIND_OTHER},
	{expensev1.ExpenseType_EXPENSE_TYPE_PRIVE, expensev1.ExpenseKind_EXPENSE_KIND_OTHER},
	{expensev1.ExpenseType_EXPENSE_TYPE_CAPITAL_DEPOSIT, expensev1.ExpenseKind_EXPENSE_KIND_OTHER},
	{expensev1.ExpenseType_EXPENSE_TYPE_OTHER_IN, expensev1.ExpenseKind_EXPENSE_KIND_OTHER},
}

// groupSpending is what a group SPENT — never the period's `total`: the group's net (`by_kind`) less its types that
// are not spending (`by_type`, signed as by_kind sums them), so a money-in row no longer lowers it and Prive no longer
// raises it. Its rows from before the types stay in (they were all spending).
func groupSpending(e ExpenseTotals, group expensev1.ExpenseKind) float64 {
	amount := e.ByKind[int32(group)]

	for _, t := range notSpending {
		if t.group == group {
			amount -= e.ByType[int32(t.expenseType)]
		}
	}

	return amount
}

// incomeFigures is each Laba Rugi line's figure. Costs come out POSITIVE, as drawn under Beban.
func incomeFigures(src incomeSources) map[line]float64 {
	s := src.settlement
	e := src.expense
	o := src.orders
	bySource := src.liability.BySource

	orderFee := bySource[int32(liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_ORDER_FEE)]

	var asked float64
	for _, source := range courierAsks {
		asked += bySource[int32(source)]
	}

	return map[line]float64{
		// The sale, cancels netted — settlement signs it positive.
		penjualan: s.Sales,
		// Uang masuk on Biaya (positive) + what the platform paid back or added (positive toward the team, as signed).
		pendapatanLain: e.MoneyIn + s.LogisticReimbursement + s.PlatformReimbursement + s.MarketplaceProgram,
		// The orders' frozen GOODS cost, less the cancelled and the returned — never the warehouse fee (Biaya gudang).
		hpp: o.Created - o.Cancelled - o.ReturnArrived,
		// The fees the platform names: a fee kept is NEGATIVE in settlement → a positive cost. And the deductions the
		// marketplace named in an order's breakdown at its placement (#504): Penjualan counts that order's subtotal, so
		// its take is a cost here — Order C's 100.000 less −12.000 is the 88.000 it pays out. Negative as kept → positive.
		biayaMarketplace: -(s.AffiliateFee + s.MarketplaceAdjustment + s.ShipmentAdjustment + s.Other + s.SystemAdjustment +
			s.OrderCreateDeduction),
		// Iklan on Biaya + the platform's ads fee (negative in settlement → a positive cost).
		iklan: groupSpending(e, expensev1.ExpenseKind_EXPENSE_KIND_ADS) - s.ExternalAdsFee,
		// The account-only shipping (financial_account signs it positive = a cost) + the couriers' asks the team owes
		// (a PAYABLE, negative in liability → a positive cost).
		ongkosKirim: src.shipping.Amount - asked,
		// What a selling team owes its warehouse for each order — a payable, negative → a positive cost.
		biayaGudang: -orderFee,
		gaji:        groupSpending(e, expensev1.ExpenseKind_EXPENSE_KIND_PAYROLL),
		operasional: groupSpending(e, expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL),
		lainnya:     groupSpending(e, expensev1.ExpenseKind_EXPENSE_KIND_OTHER),
		// What a warehouse EARNS for each order — a receivable, positive.
		jasaGudang: orderFee,
		// Stock written off — a kind with no type, its spending as recorded.
		stokHilang: e.ByKind[int32(expensev1.ExpenseKind_EXPENSE_KIND_STOCK_LOSS)],
	}
}

// positionFigures is each Neraca line's figure as of the day. Laba ditahan and Laba periode ini are the Laba Rugi's,
// computed by the read (the accept's ⚠ row), never by the page. Piutang marketplace is what the marketplace will pay
// for the orders not paid out by the day: their sale + their create deductions in the marketplace's sign — Order C
// 100.000 − 12.000 = 88.000; an order without the breakdown, its sale alone (an-order-carries-its-marketplace-deductions,
// 🔄 #505).
func positionFigures(src positionSources, ditahan, periodeIni float64) map[line]float64 {
	return map[line]float64{
		kasBank:            src.accounts.ClosingBalance,
		piutangAntarTim:    src.positions.TotalReceivable,
		piutangMarketplace: src.awaiting.TotalInitialTotal + src.awaiting.TotalDeductionTotal,
		persediaan:         src.stock.OnHandValue + src.stock.InTransitValue,
		// Both teams' Utang antar tim is what the team owes — a selling team's for fees and goods, a warehouse's (and
		// the root team's) for the goods it broke or lost.
		utangAntarTim:       src.positions.TotalPayable,
		utangAntarTimBarang: src.positions.TotalPayable,
		// READ, never derived: setoran − prive + the accounts' opening balances, from the books' start to the day — and
		// every created batch's value at its Terima: goods the Owner brought into the business, read as an account's
		// opening balance is (the-selling-owner-creates-a-batch, point 3). Persediaan already holds them while they last.
		modal:          src.accounts.Capital + src.accounts.AccountOpening + src.stock.CreatedBatchValue,
		labaDitahan:    ditahan,
		labaPeriodeIni: periodeIni,
	}
}
