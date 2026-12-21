package settlement_v1_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// WHAT REACHED US LEAVES THE CREATE DEDUCTIONS OUT (an-order-carries-its-marketplace-deductions — #497's rework). A
// deduction is part of the order's estimate: it moves `last_balance` and never `initial_total`, so the old one-row read
// `last_balance + initial_total` counted every deduction as money received (Dana cair 89.500 read as 100.000). The
// account now keeps their live sum, `deduction_total`, in the marketplace's sign (−10.500 for the worked example of
// order_create_deduction_test.go), and what reached us is `last_balance + initial_total + deduction_total`.

// receivedOf is what reached the order — every row but the estimate — off the account's one row.
func receivedOf(state settlement_service_models.OrderSettlement) float64 {
	return state.LastBalance + state.InitialTotal + state.DeductionTotal
}

// placedWithBreakdownFor is the worked example's placement for another order.
func placedWithBreakdownFor(orderID uint64) *eventsv1.Event {
	event := placedWithBreakdown()
	event.EventId = fmt.Sprintf("order-placed:%d", orderID)
	event.GetOrderPlaced().OrderId = orderID

	return event
}

// logDeductions is −Σ change of an order's `deduction` rows — what the account's sum must equal, from the log alone.
func logDeductions(t *testing.T, db *gorm.DB, orderID uint64) float64 {
	t.Helper()

	var total float64

	err := db.
		Model(&settlement_service_models.SettlementLog{}).
		Where("order_id = ? AND settlement_type = 'deduction'", orderID).
		Select("COALESCE(-SUM(change), 0)").
		Scan(&total).
		Error
	if err != nil {
		t.Fatalf("sum order %d's deductions: %v", orderID, err)
	}

	return total
}

// The placement keeps the deductions' sum on the account — once, a redelivery adding nothing — so before the payout
// nothing has reached us, and after the payout of the breakdown's total exactly that total has: never the subtotal.
// The wire carries the sum (OrderSettlementDetail), and the sum is the log's.
func TestOrderDeduction_TheAccountKeepsTheDeductionsSum(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, placedWithBreakdown())
	deliver(t, svc, placedWithBreakdown()) // Pub/Sub delivers at least once

	state := account(t, db)
	if !san_money.Equal(state.DeductionTotal, -dedNet) || !san_money.Equal(state.InitialTotal+state.DeductionTotal, dedTotal) {
		t.Fatalf("the account %+v, want deduction_total −%v — the subtotal and the deductions making the total %v",
			state, dedNet, dedTotal)
	}

	if !san_money.IsZero(receivedOf(state)) {
		t.Fatalf("before any payout %v reached us, want 0 — the deductions are the estimate, not money", receivedOf(state))
	}

	_, err := post(t, svc, settlement_v1.PostInput{
		UniqueID: "imp-payout", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
		SourceType: settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: dedTotal,
	})
	if err != nil {
		t.Fatalf("the payout: %v", err)
	}

	state = account(t, db)
	if !san_money.Equal(receivedOf(state), dedTotal) || !san_money.Equal(state.DeductionTotal, -dedNet) {
		t.Fatalf("after the payout %v reached us (deduction_total %v), want the payout %v — not the subtotal %v",
			receivedOf(state), state.DeductionTotal, dedTotal, dedSubTotal)
	}

	if got := logDeductions(t, db, order); !san_money.Equal(state.DeductionTotal, got) {
		t.Fatalf("deduction_total %v, the log's %v", state.DeductionTotal, got)
	}

	res, err := svc.OrderSettlementDetail(context.Background(), connect.NewRequest(&settlementv1.OrderSettlementDetailRequest{
		TeamId: team, OrderId: order,
	}))
	if err != nil {
		t.Fatalf("OrderSettlementDetail: %v", err)
	}

	wire := res.Msg.GetSettlement()
	if !san_money.Equal(wire.GetDeductionTotal(), -dedNet) ||
		!san_money.Equal(wire.GetLastBalance()+wire.GetInitialTotal()+wire.GetDeductionTotal(), dedTotal) {
		t.Fatalf("the wire's account %v, want deduction_total −%v and what reached us %v", wire, dedNet, dedTotal)
	}
}

// NO BREAKDOWN: the sum stays 0 and what reached us reads exactly as before — the payout.
func TestOrderDeduction_NoBreakdownKeepsTheSumAtZero(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, placedEvent(dedBuyerPaid))

	_, err := post(t, svc, settlement_v1.PostInput{
		UniqueID: "imp-payout", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
		SourceType: settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: dedTotal,
	})
	if err != nil {
		t.Fatalf("the payout: %v", err)
	}

	state := account(t, db)
	if !san_money.IsZero(state.DeductionTotal) || !san_money.Equal(state.LastBalance+state.InitialTotal, dedTotal) {
		t.Fatalf("the account %+v, want deduction_total 0 and last_balance + initial_total the payout %v", state, dedTotal)
	}
}

// THE CANCEL brings the sum back to 0 with its opposite rows, once — a redelivered cancel finds nothing — so what
// reached us is the payout alone, as for any cancelled order.
func TestOrderDeduction_TheCancelBringsTheSumToZero(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, placedWithBreakdown())

	_, err := post(t, svc, importedFund("imp-fund", shop))
	if err != nil {
		t.Fatalf("the payout: %v", err)
	}

	cancelledAt := placedAt.Add(26 * time.Hour)
	deliver(t, svc, cancelledEvent(cancelledAt))
	deliver(t, svc, cancelledEvent(cancelledAt))

	state := account(t, db)
	if !san_money.IsZero(state.DeductionTotal) || !san_money.IsZero(state.InitialTotal) ||
		!san_money.Equal(receivedOf(state), arrived) {
		t.Fatalf("the account %+v after the cancel, want the sale and the deductions at 0 and what reached us %v",
			state, arrived)
	}

	if got := logDeductions(t, db, order); !san_money.Equal(state.DeductionTotal, got) {
		t.Fatalf("deduction_total %v, the log's %v", state.DeductionTotal, got)
	}
}

// A FIX OF THE ORDER'S SHOP, in both arrival orders with the cancel: the move's rows net to nothing per type, so the
// sum is untouched by the move, and the late cancel on the new shop still brings it to 0.
func TestOrderDeduction_AShopFixKeepsTheSum(t *testing.T) {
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
				if state := account(t, db); !san_money.Equal(state.DeductionTotal, -dedNet) ||
					!san_money.Equal(receivedOf(state), arrived) {
					t.Fatalf("after the move the account %+v, want deduction_total −%v and what reached us %v",
						state, dedNet, arrived)
				}

				deliver(t, svc, cancelNaming(shop))
			}

			state := account(t, db)
			if state.ShopID != newShop || !san_money.IsZero(state.DeductionTotal) || !san_money.Equal(receivedOf(state), arrived) {
				t.Fatalf("the account %+v, want it on %d, deduction_total 0 and what reached us %v", state, newShop, arrived)
			}

			if got := logDeductions(t, db, order); !san_money.Equal(state.DeductionTotal, got) {
				t.Fatalf("deduction_total %v, the log's %v", state.DeductionTotal, got)
			}
		})
	}
}

// THE LIST reads what reached us without the deductions — its Received sort and its summary — and its sums skip an
// unrecorded sale's deductions as they skip its balance:
//
//	C  5001  placed with its breakdown (100.000 · −10.500), paid the total 89.500   → received 89.500 (never 100.000)
//	B  6001  no breakdown, sold 102.000, paid 95.000                                → received 95.000
//	U  7001  placed with its breakdown, the sale taken down by hand                 → unrecorded, its −10.500 left out
func TestOrderSettlementList_ReceivedLeavesTheDeductionsOut(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	const (
		orderC uint64 = 5001
		orderB uint64 = 6001
		orderU uint64 = 7001
	)

	deliver(t, svc, placedWithBreakdownFor(orderC))

	for _, in := range []settlement_v1.PostInput{
		{OrderID: orderC, UniqueID: "fund-c", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: dedTotal},
		{OrderID: orderB, UniqueID: "open-b", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_ORDER, Change: -102_000},
		{OrderID: orderB, UniqueID: "fund-b", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: 95_000},
	} {
		_, err := post(t, svc, in)
		if err != nil {
			t.Fatalf("post %s: %v", in.UniqueID, err)
		}
	}

	deliver(t, svc, placedWithBreakdownFor(orderU))

	var opening settlement_service_models.SettlementLog

	err := db.Where("order_id = ? AND settlement_type = 'initial_total'", orderU).Take(&opening).Error
	if err != nil {
		t.Fatalf("read U's Estimasi: %v", err)
	}

	_, err = post(t, svc, settlement_v1.PostInput{
		OrderID: orderU, UniqueID: "hand-reverse-u", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
		SourceType: settlementv1.SourceType_SOURCE_TYPE_MANUAL, Change: dedSubTotal, ReversesID: opening.ID,
	})
	if err != nil {
		t.Fatalf("take U's sale down: %v", err)
	}

	received := settlementv1.OrderSettlementSort_ORDER_SETTLEMENT_SORT_RECEIVED

	wantIDs(t, idsOf(t, svc, received, commonv1.CommonSortType_COMMON_SORT_TYPE_DESC), []uint64{orderB, orderC, orderU},
		"DESC: B's 95.000 before C's 89.500 — C's deductions never reached us — and the unrecorded U last")
	wantIDs(t, idsOf(t, svc, received, commonv1.CommonSortType_COMMON_SORT_TYPE_ASC), []uint64{orderC, orderB, orderU},
		"ASC: C's 89.500 before B's 95.000, the unrecorded U still last")

	res := list(t, svc, &settlementv1.OrderSettlementListRequest{})

	if res.GetTotalUnrecorded() != 1 || !san_money.Equal(res.GetTotalDeductionTotal(), -dedNet) {
		t.Fatalf("totals: %d unrecorded, deductions %v — want U alone unrecorded and C's −%v alone summed",
			res.GetTotalUnrecorded(), res.GetTotalDeductionTotal(), dedNet)
	}

	if got := res.GetTotalLastBalance() + res.GetTotalInitialTotal() + res.GetTotalDeductionTotal(); !san_money.Equal(got, dedTotal+95_000) {
		t.Fatalf("the summary's received %v, want C's %v + B's 95.000", got, dedTotal)
	}

	rows := res.GetItems()[0].GetSettlement().GetMapData()
	if !san_money.Equal(rows[orderC].GetDeductionTotal(), -dedNet) || !san_money.IsZero(rows[orderB].GetDeductionTotal()) {
		t.Fatalf("the rows carry deduction_total C %v, B %v — want −%v and 0",
			rows[orderC].GetDeductionTotal(), rows[orderB].GetDeductionTotal(), dedNet)
	}
}

// NOTHING POSTS UNDER `order_create_deduction` THROUGH SettlementPost — not a deduction, not its reversal, not a row of
// any other type — whatever the caller's role: only the order's placement (and its cancel) posts that source,
// in-process. A deduction from a person still meets the pair guard. Every refusal writes nothing.
func TestSettlementPost_RefusesTheCreateDeductionSource(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, placedWithBreakdown())

	ded := deductionRows(t, db, false)[0]
	before := logCount(t, db)

	for _, tc := range []struct {
		name string
		role role_basev1.Role
		req  *settlementv1.SettlementPostRequest
		text string
	}{
		{"an owner's deduction", role_basev1.Role_ROLE_SELLING_OWNER, &settlementv1.SettlementPostRequest{
			UniqueId: "wire-ded", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_DEDUCTION,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_ORDER_CREATE_DEDUCTION, Change: 1_000,
		}, "never through SettlementPost"},
		{"the root's deduction", role_basev1.Role_ROLE_ROOT, &settlementv1.SettlementPostRequest{
			UniqueId: "wire-ded-root", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_DEDUCTION,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_ORDER_CREATE_DEDUCTION, Change: 1_000,
		}, "never through SettlementPost"},
		{"a payout under the source", role_basev1.Role_ROLE_SELLING_CS, &settlementv1.SettlementPostRequest{
			UniqueId: "wire-fund", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_ORDER_CREATE_DEDUCTION, Change: 1_000,
		}, "never through SettlementPost"},
		{"a hand reversal of a deduction", role_basev1.Role_ROLE_SELLING_ADMIN, &settlementv1.SettlementPostRequest{
			UniqueId: "wire-undo", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_DEDUCTION,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_ORDER_CREATE_DEDUCTION, Change: -ded.Change,
			ReversesId: ded.ID,
		}, "never through SettlementPost"},
		{"a person's deduction", role_basev1.Role_ROLE_SELLING_OWNER, &settlementv1.SettlementPostRequest{
			UniqueId: "wire-manual-ded", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_DEDUCTION,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_MANUAL, Change: 1_000,
		}, "deduction is posted only by the order's placement"},
	} {
		tc.req.TeamId, tc.req.ShopId, tc.req.OrderId, tc.req.OccurredOn = team, shop, order, "2026-08-29"

		_, err := svc.SettlementPost(asScoped(9, team, tc.role), connect.NewRequest(tc.req))
		if connect.CodeOf(err) != connect.CodePermissionDenied || !strings.Contains(err.Error(), tc.text) {
			t.Fatalf("%s: err %v, want PermissionDenied %q", tc.name, err, tc.text)
		}
	}

	if logCount(t, db) != before {
		t.Fatalf("the refusals wrote %d rows", logCount(t, db)-before)
	}

	if state := account(t, db); !san_money.Equal(state.DeductionTotal, -dedNet) {
		t.Fatalf("deduction_total %v after the refusals, want −%v", state.DeductionTotal, dedNet)
	}
}
