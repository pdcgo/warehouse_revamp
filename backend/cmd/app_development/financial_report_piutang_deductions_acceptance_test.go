package main

import (
	"context"
	"testing"
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
)

// AN AWAITING ORDER WITH ITS DEDUCTIONS (#505, owner A — an-order-carries-its-marketplace-deductions): the Neraca's
// Piutang marketplace is what the marketplace will pay, not the subtotal. Order C, placed with its breakdown and NOT
// paid out: Piutang marketplace 88.000 (100.000 − 12.000); with #504's Biaya marketplace the Laba periode ini is the
// same 88.000, so the two sides meet — no Selisih. Order D, placed with its breakdown and cancelled, adds nothing to
// either side. By month and by day, through every service in-process (the placement event → settlement → the report).
func TestFinancialReportAcceptance_AnAwaitingOrderWithItsDeductions(t *testing.T) {
	w := fraSeed(t)

	for _, event := range []*eventsv1.Event{
		fraPlacedWithDeductions(9_450_341), // Order C, awaiting its payout
		fraPlacedWithDeductions(9_450_342), // Order D, cancelled below
		{
			EventId:    "order-cancelled:9450342",
			OccurredAt: timestamppb.Now(),
			Message: &eventsv1.Event_OrderCancelled{OrderCancelled: &eventsv1.OrderCancelled{
				TeamId: fraSelling, ShopId: 9_450_330, OrderId: 9_450_342, ActorId: amSellOwner,
			}},
		},
	} {
		err := w.settlement.OrderSaleHandler()(context.Background(), event)
		if err != nil {
			t.Fatalf("settlement on %s: %v", event.GetEventId(), err)
		}
	}

	w.deliver(t)

	want := map[fraLine]float64{
		fl("PIUTANG_MARKETPLACE"): 88_000, // Order C: what the marketplace will pay — its subtotal 100.000 less 12.000
		fl("LABA_PERIODE_INI"):    88_000, // Penjualan 100.000 − Biaya marketplace 12.000 (#504)
		fl("SELISIH"):             0,      // Aset 88.000 = Ekuitas 88.000
	}

	month := w.balanceAs(t, amSellOwner, fraSelling, frMonthly, fraMonth(0))
	fraExpect(t, "Neraca, this month", month.GetCurrent(), want)

	day := w.balanceAs(t, amSellOwner, fraSelling, analytic_basev1.GroupType_GROUP_TYPE_DAILY, time.Now().In(xaWIB))
	fraExpect(t, "Neraca, today", day.GetCurrent(), want)
}
