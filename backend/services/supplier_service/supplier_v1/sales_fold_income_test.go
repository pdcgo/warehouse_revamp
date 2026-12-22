package supplier_v1_test

import (
	"testing"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
)

// PENJUALAN IS THE ORDER'S HARGA JUAL (penjualan-is-the-selling-value-on-the-order-day,
// harga-jual-is-the-subtotal-when-the-order-has-its-deductions): an order whose Order Placed carries its marketplace
// income breakdown is valued at its `sub_total`, split over its lines as before; an order without one at its
// `platform_total`; a cancel takes back exactly what the placement stored.

// withIncome gives a placed event its income breakdown: Subtotal Pesanan `subTotal`, Biaya Platform −8.000 and Biaya
// Layanan −4.000, total = subTotal − 12.000.
func withIncome(event *eventsv1.Event, subTotal float64) *eventsv1.Event {
	event.GetOrderPlaced().IncomeBreakdown = &eventsv1.OrderPlacedIncome{
		SubTotal: subTotal,
		Deductions: []*eventsv1.OrderPlacedIncomeDeduction{
			{Name: "Biaya Platform", Code: "PLATFORM_FEES", Amount: -8_000},
			{Name: "Biaya Layanan", Code: "SERVICE_FEES", Amount: -4_000},
		},
		Total: subTotal - 12_000,
	}

	return event
}

// The buyer paid Rp 105.000 for Kaos (line total 60.000) and Celana (40.000), Subtotal Pesanan Rp 100.000 → Kaos
// Rp 60.000 to Sumber, Celana Rp 40.000 to Sinar — not the 63.000 / 42.000 of what was paid. Beside it an order without
// a breakdown, paid Rp 50.000 for one Kaos, counts its 50.000. The breakdown order's cancel takes back 60.000 and
// 40.000 on its day.
func TestSalesFold_ValuesAnOrderAtItsSubTotalWhenItCarriesItsBreakdown(t *testing.T) {
	db := san_testdb.DB(t)
	goods := &fakeGoods{takes: map[uint64][]supplier_v1.SaleTakePart{
		7101: {
			{ProductID: salKaos, SupplierID: salSumber, TeamID: sellingA, Units: 2},
			{ProductID: salCelana, SupplierID: salSinar, TeamID: sellingB, Units: 1},
		},
		7102: {{ProductID: salKaos, SupplierID: salSumber, TeamID: sellingA, Units: 1}},
	}}
	svc := salesService(db, goods)

	salesFold(t, svc, withIncome(salePlaced(11, 7101, wib("2026-10-14", "10:00"), 105_000,
		saleLine(salKaos, 2, 60_000), saleLine(salCelana, 1, 40_000)), 100_000))
	salesFold(t, svc, salePlaced(12, 7102, wib("2026-10-15", "10:00"), 50_000, saleLine(salKaos, 1, 45_000)))
	salesFold(t, svc, saleCancelled(11, wib("2026-10-16", "10:00")))

	sumber := salesByDay(t, svc, salSumber, "2026-10-14", "2026-10-15", "2026-10-16")
	checkSale(t, "Kaos at its share of Subtotal Pesanan", sumber["2026-10-14"], saleFigure{count: 2, value: 60_000})
	checkSale(t, "Kaos, no breakdown, at what was paid", sumber["2026-10-15"], saleFigure{count: 1, value: 50_000})
	checkSale(t, "Kaos taken back", sumber["2026-10-16"], saleFigure{count: -2, value: -60_000})

	sinar := salesByDay(t, svc, salSinar, "2026-10-14", "2026-10-16")
	checkSale(t, "Celana at its share of Subtotal Pesanan", sinar["2026-10-14"], saleFigure{count: 1, value: 40_000})
	checkSale(t, "Celana taken back", sinar["2026-10-16"], saleFigure{count: -1, value: -40_000})
}
