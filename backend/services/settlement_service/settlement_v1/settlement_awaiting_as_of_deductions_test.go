package settlement_v1_test

import (
	"context"
	"math"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// *Belum cair* AS OF A DAY carries the awaiting orders' CREATE DEDUCTIONS beside their sale (#505,
// an-order-carries-its-marketplace-deductions): the financial report's Piutang marketplace is what the marketplace
// will pay — the sale + the deductions in the marketplace's sign. Order 5001 is the deductions' worked example
// (order_create_deduction_test.go): Subtotal Pesanan 100.000, lines −8.000 / −4.000 / +1.500, it will pay 89.500 —
// placed through the order's own path on top of aaoSeed's orders, which carry no breakdown.

// aaoWithBreakdown is aaoSeed plus order 5001 placed with its breakdown, every row of it POSTED on 2026-04-01.
func aaoWithBreakdown(t *testing.T) (*settlement_v1.Service, *gorm.DB) {
	t.Helper()

	svc, db := aaoSeed(t)

	deliver(t, svc, placedWithBreakdown())
	aaoRestamp(t, db, "2026-04-01")

	return svc, db
}

// aaoRestamp dates every row of order 5001 posted TODAY (the column default) as posted on `day` — the rows the last
// step wrote, since an earlier step's rows were already restamped to a past day.
func aaoRestamp(t *testing.T, db *gorm.DB, day string) {
	t.Helper()

	res := db.Exec(`UPDATE settlement_logs SET posted_on = CAST(? AS date) WHERE order_id = ? AND posted_on = CURRENT_DATE`,
		day, order)
	if res.Error != nil {
		t.Fatalf("restamp order %d to %s: %v", order, day, res.Error)
	}

	if res.RowsAffected == 0 {
		t.Fatalf("restamp order %d to %s: no row posted today", order, day)
	}
}

func awaitingBothAsOf(t *testing.T, svc *settlement_v1.Service, day string) *settlementv1.OrderSettlementAwaitingAsOfResponse {
	t.Helper()

	res, err := svc.OrderSettlementAwaitingAsOf(context.Background(), connect.NewRequest(&settlementv1.OrderSettlementAwaitingAsOfRequest{
		TeamId: team,
		Day:    day,
	}))
	if err != nil {
		t.Fatalf("OrderSettlementAwaitingAsOf(%s): %v", day, err)
	}

	return res.Msg
}

func wantAwaitingBoth(t *testing.T, svc *settlement_v1.Service, day string, sale, deductions float64) {
	t.Helper()

	got := awaitingBothAsOf(t, svc, day)
	if !san_money.Equal(got.GetTotalInitialTotal(), sale) || !san_money.Equal(got.GetTotalDeductionTotal(), deductions) {
		t.Fatalf("Belum cair at the end of %s = sale %v, deductions %v — want %v, %v",
			day, got.GetTotalInitialTotal(), got.GetTotalDeductionTotal(), sale, deductions)
	}
}

// AN AWAITING ORDER WITH ITS BREAKDOWN adds its subtotal to the sale and its deductions — the marketplace's sign — to
// the second sum; the orders without one add nothing there. Before its day it is in neither.
func TestOrderSettlementAwaitingAsOf_ABreakdownOrderCarriesItsDeductions(t *testing.T) {
	svc, _ := aaoWithBreakdown(t)

	// 04-05: A 100 000 and B 200 000 (no breakdown) + 5001's subtotal; its lines −8 000 −4 000 +1 500.
	wantAwaitingBoth(t, svc, "2026-04-05", 100_000+200_000+dedSubTotal, -dedNet)
	// What the marketplace will pay for them: the sale + the deductions — 5001 reads its total, 89 500.
	got := awaitingBothAsOf(t, svc, "2026-04-05")
	if !san_money.Equal(got.GetTotalInitialTotal()+got.GetTotalDeductionTotal(), 100_000+200_000+dedTotal) {
		t.Fatalf("sale + deductions at 04-05 = %v, want A + B + 5001's total %v",
			got.GetTotalInitialTotal()+got.GetTotalDeductionTotal(), 100_000+200_000+dedTotal)
	}

	wantAwaitingBoth(t, svc, "2026-03-31", 0, 0)
}

// THE TWIN, both sums: at today the read IS the tab's `total_initial_total` and `total_deduction_total`.
func TestOrderSettlementAwaitingAsOf_TodayEqualsTheTabsDeductionTotal(t *testing.T) {
	svc, db := aaoWithBreakdown(t)

	var today string

	err := db.Raw(`SELECT CAST(CURRENT_DATE AS text)`).Scan(&today).Error
	if err != nil {
		t.Fatal(err)
	}

	tab := list(t, svc, &settlementv1.OrderSettlementListRequest{
		TeamId: team,
		Filter: &settlementv1.OrderSettlementListFilter{Tab: settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_AWAITING},
	})

	got := awaitingBothAsOf(t, svc, today)
	if !san_money.Equal(got.GetTotalInitialTotal(), tab.GetTotalInitialTotal()) ||
		!san_money.Equal(got.GetTotalDeductionTotal(), tab.GetTotalDeductionTotal()) ||
		math.Signbit(got.GetTotalDeductionTotal()) != math.Signbit(tab.GetTotalDeductionTotal()) {
		t.Fatalf("today: as-of %v / %v, the tab %v / %v", got.GetTotalInitialTotal(), got.GetTotalDeductionTotal(),
			tab.GetTotalInitialTotal(), tab.GetTotalDeductionTotal())
	}

	// The figures themselves, so the twin cannot pass by both reading nothing: B · C · E + 5001; 5001's lines.
	wantAwaitingBoth(t, svc, today, 200_000+300_000+500_000+dedSubTotal, -dedNet)
}

// THE PAYOUT takes the order out of both sums from its posted day — its deductions leave with its sale.
func TestOrderSettlementAwaitingAsOf_ThePayoutTakesTheDeductionsOut(t *testing.T) {
	svc, db := aaoWithBreakdown(t)

	_, err := post(t, svc, settlement_v1.PostInput{
		TeamID:         team,
		ShopID:         shop,
		OrderID:        order,
		UniqueID:       "aao-5001-fund",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_MANUAL,
		Change:         dedTotal,
		OccurredOn:     "2026-04-06",
	})
	if err != nil {
		t.Fatalf("pay 5001 out: %v", err)
	}

	aaoRestamp(t, db, "2026-04-06")

	// 04-05: A, B, 5001. 04-06: 5001 paid out; E's payout reversed — back in.
	wantAwaitingBoth(t, svc, "2026-04-05", 100_000+200_000+dedSubTotal, -dedNet)
	wantAwaitingBoth(t, svc, "2026-04-06", 100_000+200_000+500_000, 0)
}

// THE CANCEL posted by the day zeroes the sale AND brings the deductions back to 0 (its opposite rows): the order is
// out of both sums from that day, in neither as a stray deduction.
func TestOrderSettlementAwaitingAsOf_TheCancelTakesTheDeductionsOut(t *testing.T) {
	svc, db := aaoWithBreakdown(t)

	deliver(t, svc, cancelledEvent(placedAt.AddDate(0, 0, 2)))
	aaoRestamp(t, db, "2026-04-07")

	wantAwaitingBoth(t, svc, "2026-04-06", 100_000+200_000+500_000+dedSubTotal, -dedNet)
	wantAwaitingBoth(t, svc, "2026-04-07", 100_000+200_000+500_000, 0)
}

// placedNettingToNothing is order 5001 placed with a breakdown whose lines net to nothing — a subsidy +2.000 and a fee
// −2.000 (the tester's Order Z): it will pay its subtotal.
func placedNettingToNothing() *eventsv1.Event {
	event := placedEvent(dedBuyerPaid)
	event.GetOrderPlaced().IncomeBreakdown = &eventsv1.OrderPlacedIncome{
		SubTotal: dedSubTotal,
		Deductions: []*eventsv1.OrderPlacedIncomeDeduction{
			{Name: "Voucher & Subsidi", Code: "REBATE_AND_VOUCHER", Amount: 2_000},
			{Name: "Biaya Layanan", Code: "SERVICE_FEES", Amount: -2_000},
		},
		Total: dedSubTotal,
	}

	return event
}

// DEDUCTIONS THAT NET TO NOTHING read 0, NEVER −0 (#505's rework — the tester's red,
// e2e_report/tester/20261222-024800-505-piutang-marketplace-reads-what-it-will-pay.md). An awaiting order whose lines
// sum to 0, beside orders without a breakdown (their lookup NULL), left the outer SUM at the negated zero: the read
// answered `totalDeductionTotal: -0` where the tab — its twin — answers 0. `san_money.Equal` and `==` both call −0 equal
// to 0, so the sign is asserted on its own, on a past day and at today against the tab.
func TestOrderSettlementAwaitingAsOf_DeductionsNettingToNothingReadZeroNotMinusZero(t *testing.T) {
	svc, db := aaoSeed(t)

	deliver(t, svc, placedNettingToNothing())
	aaoRestamp(t, db, "2026-04-01")

	var today string

	err := db.Raw(`SELECT CAST(CURRENT_DATE AS text)`).Scan(&today).Error
	if err != nil {
		t.Fatal(err)
	}

	// 04-05: A and B (no breakdown) + 5001's subtotal; today: B · C · E + 5001 — every lookup NULL but 5001's 0.
	for _, tc := range []struct {
		day  string
		sale float64
	}{
		{"2026-04-05", 100_000 + 200_000 + dedSubTotal},
		{today, 200_000 + 300_000 + 500_000 + dedSubTotal},
	} {
		got := awaitingBothAsOf(t, svc, tc.day)
		if !san_money.Equal(got.GetTotalInitialTotal(), tc.sale) ||
			got.GetTotalDeductionTotal() != 0 || math.Signbit(got.GetTotalDeductionTotal()) {
			t.Fatalf("Belum cair at the end of %s = sale %v, deductions %v (signbit %v) — want %v, 0 and never −0",
				tc.day, got.GetTotalInitialTotal(), got.GetTotalDeductionTotal(),
				math.Signbit(got.GetTotalDeductionTotal()), tc.sale)
		}
	}

	tab := list(t, svc, &settlementv1.OrderSettlementListRequest{
		TeamId: team,
		Filter: &settlementv1.OrderSettlementListFilter{Tab: settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_AWAITING},
	})
	if tab.GetTotalDeductionTotal() != 0 || math.Signbit(tab.GetTotalDeductionTotal()) {
		t.Fatalf("the tab's deduction total = %v (signbit %v), want 0 — the twin itself",
			tab.GetTotalDeductionTotal(), math.Signbit(tab.GetTotalDeductionTotal()))
	}
}
