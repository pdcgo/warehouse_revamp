package selling_v1_test

import (
	"context"
	"slices"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// HARGA JUAL WHERE THE SERVER SUMS OR SORTS (harga-jual-is-the-subtotal-when-the-order-has-its-deductions): an order
// that carries its marketplace income breakdown counts its `sub_total` as its sale — OrderStat's money and margin
// inputs, OrderList's PLATFORM_TOTAL sort, the order metrics' `mp_total` (fold, shop fix, re-fold); an order without
// one keeps `platform_total`. `platform_total` itself stays what the buyer paid. Every fixture mixes the two kinds, and
// is built so that `platform_total` and the sale order or sum DIFFERENTLY — else a test could not tell them apart.

// giveIncome writes an income breakdown onto an order as OrderCreate copies it from a pushed draft: Subtotal Pesanan
// `subTotal`, Biaya Platform −8.000 and Biaya Layanan −4.000, total = subTotal − 12.000 (an-order-carries-its-marketplace-deductions).
func giveIncome(t *testing.T, db *gorm.DB, orderID uint64, subTotal float64) {
	t.Helper()

	err := db.Model(&selling_service_models.Order{}).
		Where("id = ?", orderID).
		Updates(map[string]any{
			"income_sub_total": subTotal,
			"income_total":     subTotal - 12_000,
			"income_deductions": selling_service_models.IncomeDeductions{
				{Name: "Biaya Platform", Code: "PLATFORM_FEES", Amount: -8_000},
				{Name: "Biaya Layanan", Code: "SERVICE_FEES", Amount: -4_000},
			},
		}).
		Error
	if err != nil {
		t.Fatalf("give order %d its breakdown: %v", orderID, err)
	}
}

// placeFor places team 2's priced order (goods 14.000, fee 350 → total_cost 14.350) the buyer paid `platformTotal` for.
func placeFor(t *testing.T, svc *selling_v1.Service, shopID uint64, platformTotal float64) uint64 {
	t.Helper()

	req := feeOrderReq(shopID)
	req.PlatformTotal = platformTotal

	created, err := svc.OrderCreate(asUser(7), connect.NewRequest(req))
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	return created.Msg.GetOrder().GetId()
}

// ORDERSTAT: an order with its breakdown (paid 105.000, Subtotal Pesanan 100.000) and one without (paid 50.000) — the
// pile's value, the margin's mp_value and the 30-day revenue are each 150.000, never the 155.000 the buyers paid. A
// breakdown order whose `platform_total` reads 0 is still MEASURABLE: the margin's test reads the sale. The order's own
// `platform_total` on the wire stays what the buyer paid.
func TestOrderStat_SumsEachOrdersHargaJual(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newServiceWithFees(t, db, knownCosts(), &fakeFees{percent: 2.5})
	shop := insertShop(t, db, 2, "Melati Shopee", "MEL-S", "shopee")

	withIncome := placeFor(t, svc, shop, 105_000)
	giveIncome(t, db, withIncome, 100_000)
	placeFor(t, svc, shop, 50_000)

	res := orderStat(t, svc, 2, 0)
	row := pendingRow(t, res)

	if row.GetCount() != 2 || !san_money.Equal(row.GetValue(), 150_000) {
		t.Fatalf("pending = %d orders · value %v, want 2 · 150.000 — 100.000 Subtotal Pesanan + 50.000 paid", row.GetCount(),
			row.GetValue())
	}

	if !san_money.Equal(row.GetMpValue(), 150_000) || !san_money.Equal(row.GetGoodsCost(), 28_000) ||
		!san_money.Equal(row.GetFees(), 700) || row.GetMarginUnknown() != 0 {
		t.Fatalf("margin inputs = mp %v, goods %v, fees %v, unknown %d — want 150.000, 28.000, 700, 0",
			row.GetMpValue(), row.GetGoodsCost(), row.GetFees(), row.GetMarginUnknown())
	}

	if res.GetPreview().GetOrders_30D() != 2 || !san_money.Equal(res.GetPreview().GetRevenue_30D(), 150_000) {
		t.Fatalf("preview = %+v, want 2 orders and 150.000", res.GetPreview())
	}

	// What the buyer paid is still stored and sent as it was.
	detail, err := svc.OrderDetail(context.Background(), connect.NewRequest(&sellingv1.OrderDetailRequest{
		TeamId: 2, OrderId: withIncome,
	}))
	if err != nil {
		t.Fatalf("detail: %v", err)
	}

	if !san_money.Equal(detail.Msg.GetOrder().GetPlatformTotal(), 105_000) ||
		!san_money.Equal(detail.Msg.GetOrder().GetIncomeBreakdown().GetSubTotal(), 100_000) {
		t.Fatalf("the order = platform_total %v, sub_total %v — want 105.000 paid and 100.000 kept apart",
			detail.Msg.GetOrder().GetPlatformTotal(), detail.Msg.GetOrder().GetIncomeBreakdown().GetSubTotal())
	}

	// MEASURABLE BY ITS SALE: the breakdown order's paid figure taken back to 0 — its Subtotal Pesanan still makes it one.
	err = db.Exec("UPDATE orders SET platform_total = 0 WHERE id = ?", withIncome).Error
	if err != nil {
		t.Fatalf("take the paid figure back: %v", err)
	}

	row = pendingRow(t, orderStat(t, svc, 2, 0))
	if row.GetMarginUnknown() != 0 || !san_money.Equal(row.GetMpValue(), 150_000) {
		t.Fatalf("margin unknown %d, mp %v — want 0 and 150.000: an order with a Subtotal Pesanan has a sale",
			row.GetMarginUnknown(), row.GetMpValue())
	}
}

// saleOrder seeds one of team 2's orders the buyer paid `paid` for, carrying a breakdown whose Subtotal Pesanan is
// `subTotal` (0 = none), and returns its id.
func saleOrder(t *testing.T, db *gorm.DB, shop uint64, paid, subTotal float64) uint64 {
	t.Helper()

	id := sortOrder(t, db, shop, 10_000, paid)
	if subTotal > 0 {
		giveIncome(t, db, id, subTotal)
	}

	return id
}

// THE PLATFORM_TOTAL SORT IS BY THE SALE: by what the buyers paid the four would read y, z, x, w; by Harga jual they read
// y (50.000), x (100.000), then z and w tied at 102.000 — the tie falls back to the id, in the sort's direction — and
// two pages of two hold each order exactly once.
func TestOrderList_ThePlatformTotalSortReadsEachOrdersHargaJual(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	x := saleOrder(t, db, shop, 105_000, 100_000)
	y := saleOrder(t, db, shop, 50_000, 0)
	z := saleOrder(t, db, shop, 102_000, 0)
	w := saleOrder(t, db, shop, 110_000, 102_000)

	const (
		asc  = commonv1.CommonSortType_COMMON_SORT_TYPE_ASC
		desc = commonv1.CommonSortType_COMMON_SORT_TYPE_DESC
		sale = sellingv1.OrderRowSort_ORDER_ROW_SORT_PLATFORM_TOTAL
	)

	if got, want := sortedIDs(t, svc, sale, asc), []uint64{y, x, z, w}; !slices.Equal(got, want) {
		t.Fatalf("lowest Harga jual first = %v, want %v (by what the buyers paid it would be %v)", got, want,
			[]uint64{y, z, x, w})
	}

	if got, want := sortedIDs(t, svc, sale, desc), []uint64{w, z, x, y}; !slices.Equal(got, want) {
		t.Fatalf("highest Harga jual first = %v, want %v", got, want)
	}

	var paged []uint64

	for page := uint32(1); page <= 2; page++ {
		res, err := svc.OrderList(context.Background(), connect.NewRequest(&sellingv1.OrderListRequest{
			TeamId: 2,
			Sort:   &sellingv1.OrderListFilterSort{SortType: desc, S: &sellingv1.OrderListFilterSort_Order{Order: sale}},
			Page:   &commonv1.CommonPagination{Page: page, Limit: 2},
		}))
		if err != nil {
			t.Fatalf("page %d: %v", page, err)
		}

		paged = append(paged, res.Msg.GetIds()...)
	}

	if want := []uint64{w, z, x, y}; !slices.Equal(paged, want) {
		t.Fatalf("two pages of two = %v, want %v", paged, want)
	}
}

// THE ORDER METRICS' MP TOTAL IS Σ EACH ORDER'S HARGA JUAL: one order with its breakdown (paid 105.000, Subtotal Pesanan
// 100.000) and one without (paid 50.000), placed on the re-fold day. Order Created's mp_total is 150.000; the breakdown
// order's lost parcel carries 100.000 into Lost Created, the other's cancel 50.000 into Cancelled. Wiped and re-folded
// from the orders, the day reads exactly what the fold wrote.
func TestOrderMetricFold_TheMpTotalIsEachOrdersHargaJualAndTheRefoldAgrees(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newServiceWithFees(t, db, knownCosts(), &fakeFees{percent: 2.5})
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{testWarehouse: true})
	shop := insertShop(t, db, 2, "Shop", "S1", "shopee")

	withIncome := placeFor(t, svc, shop, 105_000)
	giveIncome(t, db, withIncome, 100_000)
	without := placeFor(t, svc, shop, 50_000)

	backdateOrder(t, db, withIncome, wibOn(9, 0))
	backdateOrder(t, db, without, wibOn(9, 30))

	lost := timelineMove(t, db, withIncome, "lost", wibOn(11, 0))
	timelineMove(t, db, without, "cancel", wibOn(12, 0))

	foldEvent(t, analytic, placedEvent(withIncome, wibOn(9, 0)))
	foldEvent(t, analytic, placedEvent(without, wibOn(9, 30)))
	foldEvent(t, analytic, movedEvent(withIncome, lost, "lost", wibOn(11, 0)))
	foldEvent(t, analytic, cancelledEvent(without, wibOn(12, 0)))

	folded := dayFigures(t, db, 2, refoldDay)
	k := func(metric string) string { return metric + "/" + itoa(shop) + "/" + itoa(testWarehouse) + "/7" }

	if got := folded[k("created")]; got.OrderCount != 2 || !san_money.Equal(got.Total, 28_700) ||
		!san_money.Equal(got.MpTotal, 150_000) {
		t.Fatalf("created = %+v, want 2 orders, 28.700, mp 150.000 — 100.000 Subtotal Pesanan + 50.000 paid", got)
	}

	if got := folded[k("lost_created")]; got.OrderCount != 1 || !san_money.Equal(got.MpTotal, 100_000) {
		t.Fatalf("lost_created = %+v, want 1 order of mp 100.000 — the breakdown order's Subtotal Pesanan", got)
	}

	if got := folded[k("cancelled")]; got.OrderCount != 1 || !san_money.Equal(got.MpTotal, 50_000) {
		t.Fatalf("cancelled = %+v, want 1 order of mp 50.000 — what the buyer paid, no breakdown", got)
	}

	// Through the read the screen asks: the month's Order Created headline.
	datas, err := metricData(analytic, 2, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil, metricCreated)
	if err != nil {
		t.Fatalf("MetricData: %v", err)
	}

	if got := datas[0].GetCreatedSummary(); !san_money.Equal(got.GetMpTotal(), 150_000) {
		t.Fatalf("Order Created's mp_total = %v, want 150.000", got.GetMpTotal())
	}

	// THE RE-FOLD from nothing: the day wiped, rebuilt from the orders — the same rows, the same sale.
	err = db.Exec(`DELETE FROM order_daily_reports WHERE team_id = 2 AND day = CAST(? AS date)`, refoldDay).Error
	if err != nil {
		t.Fatalf("wipe: %v", err)
	}

	refoldOrders(t, analytic, 2, refoldDay, false)
	wantFigures(t, "the day re-folded from nothing", dayFigures(t, db, 2, refoldDay), folded)
}

// A SHOP FIX MOVES THE ORDER'S HARGA JUAL: a returned order the buyer paid 12.000 for, carrying a breakdown whose
// Subtotal Pesanan is 10.000, fixed to another shop today — every metric it had counted moves −1 / +1 with 10.000, not
// 12.000. Each day re-folded — the fix's day from nothing too — reads what the fold wrote.
func TestOrderMetricFold_AShopFixMovesEachOrdersHargaJualAndTheRefoldAgrees(t *testing.T) {
	db := san_testdb.DB(t)
	rec := &moveRecorder{}
	svc := selling_v1.NewService(db, knownCosts(), rec.send, &fakeCatalog{}, &fakeCredit{}, everyoneMayWrite{}, nil,
		&fakeFees{percent: 2.5}, nil, nil, nil)
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{testWarehouse: true})
	wrong := insertShop(t, db, 2, "Melati Official", "MO", "shopee")
	right := insertShop(t, db, 2, "Melati Store", "MS", "shopee")
	orderID, returnLog := returnedPricedOrder(t, svc, db, wrong)
	giveIncome(t, db, orderID, 10_000)

	foldEvent(t, analytic, placedEvent(orderID, fixPlacedAt))
	foldEvent(t, analytic, movedEvent(orderID, returnLog, "return", fixReturnedAt))

	wantFigures(t, "the placement's day", dayFigures(t, db, 2, fixPlacedDay), map[string]selling_service_models.OrderMetricColumns{
		key("created", wrong): cols(1, 14_350, 10_000), key("warehouse_fee", wrong): cols(1, 350, 0),
	})

	_, err := fixShop(svc, asUser(7), 2, orderID, right)
	if err != nil {
		t.Fatalf("fix: %v", err)
	}

	foldEvent(t, analytic, rec.events[len(rec.events)-1])

	today := todayInJakarta()
	fixDay := dayFigures(t, db, 2, today)

	wantFigures(t, "the fix's day", fixDay, map[string]selling_service_models.OrderMetricColumns{
		key("created", wrong):        cols(-1, -14_350, -10_000),
		key("created", right):        cols(1, 14_350, 10_000),
		key("warehouse_fee", wrong):  cols(-1, -350, 0),
		key("warehouse_fee", right):  cols(1, 350, 0),
		key("return_created", wrong): cols(-1, -14_350, -10_000),
		key("return_created", right): cols(1, 14_350, 10_000),
	})

	for _, day := range []string{fixPlacedDay, fixReturnedDay, today} {
		folded := dayFigures(t, db, 2, day)

		result := refoldOrders(t, analytic, 2, day, false)
		if result.Changed() {
			t.Fatalf("re-fold of %s changed rows: %+v", day, result.Rows)
		}

		wantFigures(t, "re-folded "+day, dayFigures(t, db, 2, day), folded)
	}

	err = db.Exec(`DELETE FROM order_daily_reports WHERE team_id = 2 AND day = CAST(? AS date)`, today).Error
	if err != nil {
		t.Fatalf("wipe: %v", err)
	}

	refoldOrders(t, analytic, 2, today, false)
	wantFigures(t, "the fix's day re-folded from nothing", dayFigures(t, db, 2, today), fixDay)
}
