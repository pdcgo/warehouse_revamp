package settlement_v1_test

import (
	"context"
	"strings"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// the-create-deductions-are-sourced-order-create-deduction — an order placed WITH the marketplace's breakdown
// (an-order-carries-its-marketplace-deductions) opens its account on the breakdown's subtotal
// (harga-jual-is-the-subtotal-when-the-order-has-its-deductions) and posts each non-zero line as its own `deduction`
// row, source `order_create_deduction`; its cancel reverses each. The worked example: the buyer paid 105.000; Shopee's
// Subtotal Pesanan 100.000, Biaya Platform −8.000, Biaya Layanan −4.000, a subsidy +1.500 and a zero shipping line;
// it will pay out 89.500.

const (
	dedBuyerPaid float64 = 105_000
	dedSubTotal  float64 = 100_000
	dedTotal     float64 = 89_500
)

// dedLines is the breakdown's lines in the marketplace's order — the zero line first, so every posted key's index
// shows the zero line still counted.
func dedLines() []*eventsv1.OrderPlacedIncomeDeduction {
	return []*eventsv1.OrderPlacedIncomeDeduction{
		{Name: "Subtotal Ongkos Kirim", Code: "SHIPPING_SUBTOTAL", Amount: 0},
		{Name: "Biaya Platform", Code: "PLATFORM_FEES", Amount: -8_000},
		{Name: "Biaya Layanan", Code: "SERVICE_FEES", Amount: -4_000},
		{Name: "Voucher & Subsidi", Code: "REBATE_AND_VOUCHER", Amount: 1_500},
	}
}

// dedWant is each posted deduction: its key, the marketplace's words and the row's change — the sign flipped.
var dedWant = []struct {
	key    string
	note   string
	change float64
}{
	{"order-create-deduction:5001:1", "Biaya Platform", 8_000},
	{"order-create-deduction:5001:2", "Biaya Layanan", 4_000},
	{"order-create-deduction:5001:3", "Voucher & Subsidi", -1_500},
}

// The deductions' sum in the log's sign: the estimate shrinks by 10.500 toward the payout.
const dedNet float64 = 10_500

func placedWithBreakdown() *eventsv1.Event {
	event := placedEvent(dedBuyerPaid)
	event.GetOrderPlaced().IncomeBreakdown = &eventsv1.OrderPlacedIncome{
		SubTotal: dedSubTotal, Deductions: dedLines(), Total: dedTotal,
	}

	return event
}

// placedWithBreakdownNaming is the placement as selling emitted it, naming `shopID`.
func placedWithBreakdownNaming(shopID uint64) *eventsv1.Event {
	event := placedWithBreakdown()
	event.GetOrderPlaced().ShopId = shopID

	return event
}

// deductionRows are the order's create deductions — the placement's own (reversal false) or the cancel's opposites.
func deductionRows(t *testing.T, db *gorm.DB, reversals bool) []settlement_service_models.SettlementLog {
	t.Helper()

	var rows []settlement_service_models.SettlementLog

	query := db.Where("order_id = ? AND settlement_type = 'deduction' AND source_type = 'order_create_deduction'", order)
	if reversals {
		query = query.Where("reverses_id IS NOT NULL")
	} else {
		query = query.Where("reverses_id IS NULL")
	}

	err := query.Order("id").Find(&rows).Error
	if err != nil {
		t.Fatalf("read the deduction rows: %v", err)
	}

	return rows
}

// The placement opens the account on the SUBTOTAL, never on what the buyer paid, then posts each non-zero line once —
// keyed by its place in the breakdown, the marketplace's words on the row, the sign flipped, by the person who placed
// it on the placement's day — and a redelivery writes nothing. The order's position reads the breakdown's total
// (still to come), the shop's balance does not move (no money moved), and the payout of the total leaves the order at
// 0: no gap but a real one.
func TestOrderDeduction_ThePlacementOpensOnTheSubtotalAndPostsEachLineOnce(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, placedWithBreakdown())
	deliver(t, svc, placedWithBreakdown()) // Pub/Sub delivers at least once

	opened := orderRows(t, db, "initial_total")
	if len(opened) != 1 || !san_money.Equal(opened[0].Change, -dedSubTotal) || opened[0].SourceType != "order" {
		t.Fatalf("opening rows %+v, want one Estimasi of −%v (the subtotal, not the buyer's %v) from source order",
			opened, dedSubTotal, dedBuyerPaid)
	}

	rows := deductionRows(t, db, false)
	if len(rows) != len(dedWant) {
		t.Fatalf("%d deduction rows after two deliveries, want %d — one per non-zero line", len(rows), len(dedWant))
	}

	for i, want := range dedWant {
		got := rows[i]
		if got.UniqueID != want.key || got.Note != want.note || !san_money.Equal(got.Change, want.change) ||
			got.ShopID != shop || got.TeamID != team || got.ActorID != 42 ||
			got.OccurredOn.Format(time.DateOnly) != "2026-08-29" || got.ID <= opened[0].ID {
			t.Fatalf("deduction %d = %+v, want %+v after the Estimasi, by 42 on the placement's day", i, got, want)
		}

		// ⚠ The estimate never moves the shop's money.
		if !san_money.IsZero(got.ShopBalance) {
			t.Fatalf("deduction %d carries shop balance %v, want 0 — no money moved", i, got.ShopBalance)
		}
	}

	state := account(t, db)
	if !san_money.Equal(state.InitialTotal, dedSubTotal) || !san_money.Equal(state.LastBalance, -dedTotal) {
		t.Fatalf("the account %+v, want the live sale %v and the position −%v (the breakdown's total still to come)",
			state, dedSubTotal, dedTotal)
	}

	if last := rows[len(rows)-1]; last.OrderBalance == nil || !san_money.Equal(*last.OrderBalance, -dedTotal) {
		t.Fatalf("the last deduction's order balance %v, want −%v", last.OrderBalance, dedTotal)
	}

	if shopState, ok := shopAccount(t, db, shop); !ok || !san_money.IsZero(shopState.LastBalance) {
		t.Fatalf("the shop's account %+v (%v), want it at 0 — the estimate moves no money", shopState, ok)
	}

	_, err := post(t, svc, settlement_v1.PostInput{
		UniqueID: "imp-payout", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
		SourceType: settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: dedTotal,
	})
	if err != nil {
		t.Fatalf("the payout: %v", err)
	}

	state = account(t, db)
	if !san_money.IsZero(state.LastBalance) {
		t.Fatalf("after the payout of the total the position is %v, want 0 — every rupiah explained", state.LastBalance)
	}

	if shopState, _ := shopAccount(t, db, shop); !san_money.Equal(shopState.LastBalance, dedTotal) {
		t.Fatalf("the shop's balance %v after the payout, want %v — only the money that arrived", shopState.LastBalance, dedTotal)
	}
}

// NO BREAKDOWN: today's behaviour, exactly — the account opens on what the buyer paid and nothing else is posted.
func TestOrderDeduction_NoBreakdownOpensOnWhatTheBuyerPaid(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, placedEvent(dedBuyerPaid))

	opened := orderRows(t, db, "initial_total")
	if len(opened) != 1 || !san_money.Equal(opened[0].Change, -dedBuyerPaid) {
		t.Fatalf("opening rows %+v, want one of −%v", opened, dedBuyerPaid)
	}

	if logCount(t, db) != 1 {
		t.Fatalf("%d rows, want the Estimasi alone", logCount(t, db))
	}
}

// A breakdown whose lines are all 0 opens on the subtotal and posts no deduction (a zero line is not posted).
func TestOrderDeduction_ZeroLinesPostNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	event := placedEvent(dedBuyerPaid)
	event.GetOrderPlaced().IncomeBreakdown = &eventsv1.OrderPlacedIncome{
		SubTotal:   dedSubTotal,
		Deductions: []*eventsv1.OrderPlacedIncomeDeduction{{Name: "Biaya Lainnya", Code: "OTHER_FEES", Amount: 0}},
		Total:      dedSubTotal,
	}

	deliver(t, svc, event)

	if rows := deductionRows(t, db, false); len(rows) != 0 {
		t.Fatalf("%d deduction rows for zero lines, want 0", len(rows))
	}

	if state := account(t, db); !san_money.Equal(state.InitialTotal, dedSubTotal) {
		t.Fatalf("the live sale %v, want the subtotal %v", state.InitialTotal, dedSubTotal)
	}
}

// AN ACCOUNT OPENED BEFORE THIS BUILD — on what the buyer paid — is not given the deductions by a redelivered or
// replayed placement: Estimasi on the buyer's total less the marketplace's lines would count their gap twice.
func TestOrderDeduction_AnAccountOpenedOnWhatTheBuyerPaidGetsNoDeductions(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	_, err := post(t, svc, settlement_v1.PostInput{
		UniqueID: "order-placed:5001", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
		SourceType: settlementv1.SourceType_SOURCE_TYPE_ORDER, Change: -dedBuyerPaid, OccurredOn: "2026-08-29",
	})
	if err != nil {
		t.Fatalf("the old opening: %v", err)
	}

	deliver(t, svc, placedWithBreakdown())

	if rows := deductionRows(t, db, false); len(rows) != 0 {
		t.Fatalf("%d deduction rows on an account opened on the buyer's total, want 0", len(rows))
	}

	if state := account(t, db); !san_money.Equal(state.InitialTotal, dedBuyerPaid) || logCount(t, db) != 1 {
		t.Fatalf("the account %+v with %d rows, want it as it was", state, logCount(t, db))
	}
}

// THE CANCEL reverses the Estimasi AND each deduction, once: each opposite row is a deduction of the same source,
// naming the row it undoes, by the person who cancelled on the cancel's day — the order's position and live sale end at
// 0 and the shop's balance never moved. A redelivered cancel, and a placement redelivered after it, write nothing.
func TestOrderDeduction_TheCancelReversesEachDeductionOnce(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, placedWithBreakdown())

	cancelledAt := placedAt.Add(26 * time.Hour) // the next Jakarta day
	deliver(t, svc, cancelledEvent(cancelledAt))

	rows := logCount(t, db)

	deliver(t, svc, cancelledEvent(cancelledAt))
	deliver(t, svc, placedWithBreakdown())

	if logCount(t, db) != rows {
		t.Fatalf("the redelivered cancel and placement wrote %d rows", logCount(t, db)-rows)
	}

	cancels := orderRows(t, db, "initial_total_cancel")
	if len(cancels) != 1 || !san_money.Equal(cancels[0].Change, dedSubTotal) {
		t.Fatalf("cancel rows %+v, want one of %v — the live sale, the subtotal", cancels, dedSubTotal)
	}

	originals := deductionRows(t, db, false)
	opposites := deductionRows(t, db, true)

	if len(opposites) != len(originals) || len(originals) != len(dedWant) {
		t.Fatalf("%d opposites of %d deductions, want one each of %d", len(opposites), len(originals), len(dedWant))
	}

	for i, opposite := range opposites {
		if opposite.ReversesID == nil || *opposite.ReversesID != originals[i].ID ||
			!san_money.Equal(opposite.Change, -originals[i].Change) || opposite.ActorID != 43 ||
			opposite.Note != originals[i].Note || opposite.OccurredOn.Format(time.DateOnly) != "2026-08-30" ||
			!strings.HasPrefix(opposite.UniqueID, "order-cancelled-deduction:") ||
			!san_money.IsZero(opposite.ShopBalance) {
			t.Fatalf("opposite %d = %+v, want the opposite of %+v by 43 on the cancel's day, the shop untouched",
				i, opposite, originals[i])
		}
	}

	state := account(t, db)
	if !san_money.IsZero(state.InitialTotal) || !san_money.IsZero(state.LastBalance) {
		t.Fatalf("the account %+v, want the sale and the position closed at 0", state)
	}

	if shopState, _ := shopAccount(t, db, shop); !san_money.IsZero(shopState.LastBalance) {
		t.Fatalf("the shop's balance %v, want 0 — neither the estimate nor its cancel moves money", shopState.LastBalance)
	}

	// A SECOND CANCEL EVENT on another day (a replay re-emitting it) finds nothing left to undo: no row, and no refusal
	// to redeliver forever — a deduction already reversed is never reversed again.
	rows = logCount(t, db)

	deliver(t, svc, cancelledEvent(cancelledAt.Add(48*time.Hour)))

	if logCount(t, db) != rows {
		t.Fatalf("a second cancel on another day wrote %d rows", logCount(t, db)-rows)
	}
}

// THE ESTIMATE LEAVES THE SHOP'S HOT ROW ALONE: a placement with its breakdown writes the shop's account not once — its
// Estimasi and every deduction carry the shop balance unchanged, so there is nothing to write on the row every order
// of the shop queues on.
func TestOrderDeduction_ThePlacementNeverWritesTheShopsAccount(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	// The shop's account exists already (an earlier order of the shop), so a write would be an UPDATE.
	_, err := svc.PostEntry(context.Background(), settlement_v1.PostInput{
		TeamID: team, ShopID: shop, OrderID: otherOrder, UniqueID: "other-payout",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: 1_000, OccurredOn: "2026-08-29",
	})
	if err != nil {
		t.Fatalf("another order's payout: %v", err)
	}

	probe.Reset()

	deliver(t, svc, placedWithBreakdown())

	for _, q := range probe.Queries() {
		if strings.HasPrefix(strings.TrimSpace(q.SQL), "UPDATE") && strings.Contains(q.SQL, "shop_settlements") {
			t.Fatalf("the placement wrote the shop's account: %s", q.SQL)
		}
	}

	if len(deductionRows(t, db, false)) != len(dedWant) {
		t.Fatal("the deductions were not posted")
	}
}

// THE DAY RE-FOLD counts a deduction into its own column and the position, as the fold does.
func TestOrderDeduction_TheDayRefoldCountsADeduction(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	threeDays(t, db, svc)

	refoldLogRow(t, db, "2025-12-31", settlementv1.SettlementType_SETTLEMENT_TYPE_DEDUCTION, 7_000, 3*time.Hour)

	result := refold(t, svc, "2025-12-31", false)
	if result.Claimed != 1 {
		t.Fatalf("result = %+v — the deduction's row claimed", result)
	}

	if added := shopRows(t, db)["2025-12-31"]; !san_money.Equal(added.Deduction, 7_000) ||
		!san_money.Equal(added.Change, 7_000) || !san_money.Equal(added.CloseBalance, 7_000) {
		t.Fatalf("12-31 = %+v, want the deduction 7.000 in its column and the position", added.SettlementMetricColumns)
	}
}

// A SALE ALREADY TAKEN DOWN BY HAND leaves the cancel nothing to cancel — still ACKed — and the deductions are
// reversed all the same.
func TestOrderDeduction_TheCancelReversesTheDeductionsOfASaleTakenDownByHand(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, placedWithBreakdown())

	opened := orderRows(t, db, "initial_total")

	_, err := post(t, svc, settlement_v1.PostInput{
		UniqueID: "hand-reverse", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
		SourceType: settlementv1.SourceType_SOURCE_TYPE_MANUAL, Change: dedSubTotal, ReversesID: opened[0].ID,
		OccurredOn: "2026-08-29",
	})
	if err != nil {
		t.Fatalf("the hand reversal: %v", err)
	}

	deliver(t, svc, cancelledEvent(placedAt.Add(time.Hour)))

	if len(orderRows(t, db, "initial_total_cancel")) != 0 {
		t.Fatal("a cancel row on a sale already taken down")
	}

	if opposites := deductionRows(t, db, true); len(opposites) != len(dedWant) {
		t.Fatalf("%d opposites, want %d", len(opposites), len(dedWant))
	}

	if state := account(t, db); !san_money.IsZero(state.LastBalance) {
		t.Fatalf("the position %v, want 0", state.LastBalance)
	}
}

// BOTH ARRIVAL ORDERS of the cancel and a fix of the order's shop: the cancel landing first and the move carrying the
// deductions and their opposites, or the move first and the late cancel (still naming the old shop) reversing them on
// the account's new shop — the same figures per shop and type, the old shop at 0, the order's position the payout.
func TestOrderDeduction_TheCancelAfterTheFixEndsTheSameEitherOrder(t *testing.T) {
	ends := map[string]orderSettled{}

	for _, arrival := range []string{"cancel then move", "move then cancel"} {
		t.Run(arrival, func(t *testing.T) {
			db := san_testdb.DB(t)
			svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

			deliver(t, svc, placedWithBreakdown())

			_, err := post(t, svc, importedFund("imp-fund-30", shop))
			if err != nil {
				t.Fatalf("the old shop's statement line: %v", err)
			}

			if arrival == "cancel then move" {
				deliver(t, svc, cancelNaming(shop))
			}

			_, err = move(svc, 77, newShop)
			if err != nil {
				t.Fatalf("move: %v", err)
			}

			if arrival == "move then cancel" {
				deliver(t, svc, cancelNaming(shop))
			}

			rows := logCount(t, db)

			deliver(t, svc, cancelNaming(shop))
			deliver(t, svc, placedWithBreakdownNaming(shop))

			if logCount(t, db) != rows {
				t.Fatalf("the redelivered events wrote %d rows", logCount(t, db)-rows)
			}

			if opposites := deductionRows(t, db, true); len(opposites) != len(dedWant) {
				t.Fatalf("%d opposites, want %d", len(opposites), len(dedWant))
			}

			end := settledOf(t, db)
			if end.shopID != newShop || len(end.sums[shop]) != 0 || !san_money.IsZero(end.initialTotal) ||
				!san_money.Equal(end.balance, arrived) || !san_money.IsZero(end.sums[newShop]["deduction"]) {
				t.Fatalf("the order ends %+v, want it on %d, the old shop at 0, the sale and the deductions closed, the "+
					"position the payout %v", end, newShop, arrived)
			}

			ends[arrival] = end
		})
	}

	if len(ends) != 2 {
		t.Fatalf("only %d arrival orders ran", len(ends))
	}

	if !sameSettled(ends["cancel then move"], ends["move then cancel"]) {
		t.Fatalf("the arrival orders end differently:\n cancel then move %+v\n move then cancel %+v",
			ends["cancel then move"], ends["move then cancel"])
	}
}

// A FIX BEFORE THE ACCOUNT: the placement, still naming the old shop, opens the account under the fixed shop and posts
// its deductions there too — no moving rows, nothing under the old shop.
func TestOrderDeduction_APlacementAfterTheFixPostsUnderTheFixedShop(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	_, err := fixShop(svc, 77, shop, newShop)
	if err != nil {
		t.Fatalf("the fix: %v", err)
	}

	deliver(t, svc, placedWithBreakdownNaming(shop))

	rows := deductionRows(t, db, false)
	if len(rows) != len(dedWant) {
		t.Fatalf("%d deduction rows, want %d", len(rows), len(dedWant))
	}

	for _, row := range rows {
		if row.ShopID != newShop {
			t.Fatalf("deduction %+v under shop %d, want the fixed shop %d", row, row.ShopID, newShop)
		}
	}

	if movingRows(t, db) != 0 || len(sumsByShop(t, db)[shop]) != 0 {
		t.Fatalf("%d moving rows, old shop %v — want nothing under the old shop", movingRows(t, db), sumsByShop(t, db)[shop])
	}

	if state := account(t, db); state.ShopID != newShop || !san_money.Equal(state.LastBalance, -dedTotal) {
		t.Fatalf("the account %+v, want it on %d at −%v", state, newShop, dedTotal)
	}
}

// ONLY THE ORDER'S PLACEMENT POSTS A DEDUCTION, and it posts nothing else: a deduction from a person or a file is
// refused, the placement's source carrying another type is refused, and a deduction must name an order.
func TestOrderDeduction_OnlyThePlacementPostsADeduction(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, placedEvent(dedBuyerPaid))

	for _, tc := range []struct {
		name string
		in   settlement_v1.PostInput
		code connect.Code
		text string
	}{
		{"a person's deduction", settlement_v1.PostInput{
			UniqueID: "hand-ded", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_DEDUCTION,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_MANUAL, Change: 1_000,
		}, connect.CodePermissionDenied, "deduction is posted only by the order's placement"},
		{"a file's deduction", settlement_v1.PostInput{
			UniqueID: "file-ded", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_DEDUCTION,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: 1_000,
		}, connect.CodePermissionDenied, "deduction is posted only by the order's placement"},
		{"the placement's source posting a payout", settlement_v1.PostInput{
			UniqueID: "ocd-fund", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_ORDER_CREATE_DEDUCTION, Change: 1_000,
		}, connect.CodePermissionDenied, "deduction is posted only by the order's placement"},
	} {
		_, err := post(t, svc, tc.in)
		if connect.CodeOf(err) != tc.code || err == nil || !strings.Contains(err.Error(), tc.text) {
			t.Fatalf("%s: err %v, want %v %q", tc.name, err, tc.code, tc.text)
		}
	}

	// A shop row of it — the test helper fills an order, so the call goes straight in.
	_, err := svc.PostEntry(context.Background(), settlement_v1.PostInput{
		TeamID: team, ShopID: shop, UniqueID: "shop-ded", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_DEDUCTION,
		SourceType: settlementv1.SourceType_SOURCE_TYPE_ORDER_CREATE_DEDUCTION, Change: 1_000, OccurredOn: "2026-08-29",
	})
	if connect.CodeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), "deduction must name an order") {
		t.Fatalf("a shop deduction: err %v, want InvalidArgument", err)
	}

	wantRefusal(t, err, "deduction_needs_order")

	if logCount(t, db) != 1 {
		t.Fatalf("%d rows, want the Estimasi alone — every refusal writes nothing", logCount(t, db))
	}

	// Entri Toko lists shop rows: a deduction is never one, so the type is refused as a filter.
	_, err = svc.ShopSettlementEntryList(context.Background(), connect.NewRequest(&settlementv1.ShopSettlementEntryListRequest{
		TeamId: team,
		Filter: &settlementv1.ShopSettlementEntryListFilter{
			SettlementTypes: []settlementv1.SettlementType{settlementv1.SettlementType_SETTLEMENT_TYPE_DEDUCTION},
		},
	}))
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("Entri Toko filtered by deduction: err %v, want InvalidArgument", err)
	}

	wantRefusal(t, err, "unknown_settlement_type")
}

// THE REPORT AND THE METRICS: the deductions fold into their own column and the position; the headline's `sales` is the
// subtotal (the order's Harga jual), `received` what arrived — the deductions are not money that reached us — so the gap
// and the take rate are the marketplace's whole take, while the position, which nets the estimate's own rows, reads 0:
// every rupiah of the sale explained.
func TestOrderDeduction_TheReportFoldsThemAndTheMetricsReadTheSubtotal(t *testing.T) {
	db := san_testdb.DB(t)

	var (
		mu     sync.Mutex
		events []*eventsv1.Event
	)

	record := func(_ context.Context, _ *role_basev1.Identity, event *eventsv1.Event) error {
		mu.Lock()
		defer mu.Unlock()

		events = append(events, event)

		return nil
	}

	svc := settlement_v1.NewService(db, record, nil, nil, nil, nil, nil)

	deliver(t, svc, placedWithBreakdown())

	_, err := post(t, svc, settlement_v1.PostInput{
		UniqueID: "imp-payout", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
		SourceType: settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: dedTotal,
	})
	if err != nil {
		t.Fatalf("the payout: %v", err)
	}

	fold(t, svc, events...)

	days, _ := shopDays(t, db, shop)
	if len(days) != 1 {
		t.Fatalf("%d shop day rows, want 1", len(days))
	}

	day := days[0]
	if !san_money.Equal(day.InitialTotal, -dedSubTotal) || !san_money.Equal(day.Deduction, dedNet) ||
		!san_money.Equal(day.Fund, dedTotal) || !san_money.IsZero(day.Change) || !san_money.IsZero(day.CloseBalance) {
		t.Fatalf("the shop's day %+v, want initial −%v, deduction %v, fund %v, change and close 0",
			day, dedSubTotal, dedNet, dedTotal)
	}

	today := time.Now().In(time.FixedZone("WIB", 7*60*60)).Format(time.DateOnly)

	datas, err := metricData(svc, team, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil,
		[]*analytic_basev1.FilterItem{window(today, today)}, metricSettlement, metricTypes)
	if err != nil {
		t.Fatalf("MetricData: %v", err)
	}

	headline := datas[0].GetSettlementSummary()
	if !san_money.Equal(headline.GetSales(), dedSubTotal) || !san_money.Equal(headline.GetReceived(), dedTotal) ||
		!san_money.Equal(headline.GetGap(), dedNet) || !san_money.Equal(headline.GetTakeRate(), dedNet/dedSubTotal) ||
		!san_money.IsZero(headline.GetPositionToDate()) {
		t.Fatalf("headline %+v, want sales %v, received %v, gap %v, take rate %v, position 0",
			headline, dedSubTotal, dedTotal, dedNet, dedNet/dedSubTotal)
	}

	// The breakdown still adds up to `received` — the deductions are none of its fields.
	if types := datas[1].GetTypesSummary(); !san_money.Equal(types.GetFund(), dedTotal) {
		t.Fatalf("by type %+v, want the fund %v alone", types, dedTotal)
	}
}
