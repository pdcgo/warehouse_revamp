package selling_v1_test

import (
	"context"
	"strings"
	"testing"

	"connectrpc.com/connect"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// PAKSA DIKEMAS — a warehouse moves a confirmed order to packed WITHOUT the item scan, and the move's history row says so
// (a-warehouse-may-force-an-order-to-picked-without-scanning, its 🔄 *Stored as a mark*; the-pick-station-design-is-
// accepted point 2). `forced` rides OrderStatusChange; it is allowed only on a warehouse's processed → packed or pending →
// packed (which confirms on the way — order_status_change_skip_test.go), refused
// per order in words anywhere else, and kept on that move's `order_timeline_logs` row, which OrderDetail reads back.

// forceStatus is changeStatus with the forced mark.
func forceStatus(
	t *testing.T,
	svc *selling_v1.Service,
	teamID uint64,
	to sellingv1.OrderStatus,
	note string,
	orderIDs ...uint64,
) []*sellingv1.OrderStatusChangeResult {
	t.Helper()

	res, err := svc.OrderStatusChange(context.Background(), connect.NewRequest(&sellingv1.OrderStatusChangeRequest{
		TeamId: teamID, OrderIds: orderIDs, To: to, Note: note, Forced: true,
	}))
	if err != nil {
		t.Fatalf("OrderStatusChange(team=%d, to=%v, forced): %v", teamID, to, err)
	}

	return res.Msg.GetResults()
}

// newestLog is the order's last timeline row, read back as the order page reads it (OrderDetail).
func newestLog(t *testing.T, svc *selling_v1.Service, teamID, orderID uint64) *sellingv1.OrderTimelineLog {
	t.Helper()

	logs := timeline(t, svc, context.Background(), teamID, orderID)
	if len(logs) == 0 {
		t.Fatalf("order %d has no timeline", orderID)
	}

	return logs[len(logs)-1]
}

// THE ALLOW / REFUSE TABLE: only the warehouse's move into packed of an order not yet picked may be forced. Every other move sent forced — a
// confirm, a hand-back, the handover, the selling team's own moves, or the selling team trying the warehouse's — is
// refused for THAT order, in words, and the order stays where it was with nothing written.
func TestOrderStatusChange_OnlyAWarehousesMoveIntoPackedMayBeForced(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	pending := func() uint64 {
		return placeOrder(t, svc, 2, shop)
	}
	processed := func() uint64 {
		return processedOrder(t, svc, shop)
	}
	picked := func() uint64 {
		id := processedOrder(t, svc, shop)
		moveOrder(t, svc, testWarehouse, id, sellingv1.OrderStatus_ORDER_STATUS_PICKED, "")

		return id
	}
	packed := func() uint64 {
		id := processedOrder(t, svc, shop)
		moveOrder(t, svc, testWarehouse, id, sellingv1.OrderStatus_ORDER_STATUS_PACKED, "")

		return id
	}
	shipping := func() uint64 {
		id := packed()
		moveOrder(t, svc, testWarehouse, id, sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, "")

		return id
	}

	cases := []struct {
		name   string
		order  func() uint64
		team   uint64
		to     sellingv1.OrderStatus
		note   string
		moved  bool
		reason string
		stays  sellingv1.OrderStatus
	}{
		{
			name: "the warehouse forces a confirmed order to packed", order: processed, team: testWarehouse,
			to: sellingv1.OrderStatus_ORDER_STATUS_PACKED, moved: true, stays: sellingv1.OrderStatus_ORDER_STATUS_PACKED,
		},
		{
			name: "a confirm sent forced", order: pending, team: testWarehouse,
			to: sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, reason: "only a pending or processed order moving to packed can be forced",
			stays: sellingv1.OrderStatus_ORDER_STATUS_PENDING,
		},
		{
			name: "a hand-back sent forced, note and all", order: processed, team: testWarehouse,
			to: sellingv1.OrderStatus_ORDER_STATUS_PENDING, note: "no goods on Rak A",
			reason: "only a pending or processed order moving to packed can be forced", stays: sellingv1.OrderStatus_ORDER_STATUS_PROCESSED,
		},
		{
			name: "a picked order's packing sent forced — its goods were scanned at the racks", order: picked, team: testWarehouse,
			to: sellingv1.OrderStatus_ORDER_STATUS_PACKED, reason: "only a pending or processed order moving to packed can be forced",
			stays: sellingv1.OrderStatus_ORDER_STATUS_PICKED,
		},
		{
			name: "a pick sent forced", order: processed, team: testWarehouse,
			to: sellingv1.OrderStatus_ORDER_STATUS_PICKED, reason: "only a pending or processed order moving to packed can be forced",
			stays: sellingv1.OrderStatus_ORDER_STATUS_PROCESSED,
		},
		{
			name: "the handover sent forced", order: packed, team: testWarehouse,
			to: sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, reason: "only a pending or processed order moving to packed can be forced",
			stays: sellingv1.OrderStatus_ORDER_STATUS_PACKED,
		},
		{
			name: "a pending order forced straight to packed", order: pending, team: testWarehouse,
			to: sellingv1.OrderStatus_ORDER_STATUS_PACKED, moved: true, stays: sellingv1.OrderStatus_ORDER_STATUS_PACKED,
		},
		{
			name: "the selling team forcing the warehouse's move", order: processed, team: 2,
			to: sellingv1.OrderStatus_ORDER_STATUS_PACKED, reason: "only the warehouse moves processed to packed",
			stays: sellingv1.OrderStatus_ORDER_STATUS_PROCESSED,
		},
		{
			name: "the selling team's own move sent forced", order: shipping, team: 2,
			to: sellingv1.OrderStatus_ORDER_STATUS_SHIPPED, reason: "only a pending or processed order moving to packed can be forced",
			stays: sellingv1.OrderStatus_ORDER_STATUS_SHIPPING,
		},
		{
			name: "an order already packed", order: packed, team: testWarehouse,
			to: sellingv1.OrderStatus_ORDER_STATUS_PACKED, reason: "already packed",
			stays: sellingv1.OrderStatus_ORDER_STATUS_PACKED,
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			id := c.order()
			before := len(timeline(t, svc, context.Background(), testWarehouse, id))

			got := forceStatus(t, svc, c.team, c.to, c.note, id)

			if got[0].GetMoved() != c.moved {
				t.Fatalf("moved = %v (%q), want %v", got[0].GetMoved(), got[0].GetRefusedReason(), c.moved)
			}
			if !c.moved && !strings.Contains(got[0].GetRefusedReason(), c.reason) {
				t.Fatalf("refused for %q, want it to say %q", got[0].GetRefusedReason(), c.reason)
			}
			if status := orderStatus(t, svc, id); status != c.stays {
				t.Fatalf("the order is %v, want %v", status, c.stays)
			}

			after := len(timeline(t, svc, context.Background(), testWarehouse, id))
			if !c.moved && after != before {
				t.Fatalf("a refused forced move wrote %d timeline rows, want none", after-before)
			}
		})
	}
}

// THE MARK IS STORED on the move's own `packed` row and read back with it — and on no other row: not the placement, not
// the confirm, not a packed reached by the scan. The history then reads *Dikemas · dipaksa, tanpa scan · oleh <who>*.
func TestOrderStatusChange_AForcedMoveIsMarkedOnItsRow(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	forced := processedOrder(t, svc, shop)
	crew := asUser(9)

	res, err := svc.OrderStatusChange(crew, connect.NewRequest(&sellingv1.OrderStatusChangeRequest{
		TeamId: testWarehouse, OrderIds: []uint64{forced}, To: sellingv1.OrderStatus_ORDER_STATUS_PACKED, Forced: true,
	}))
	if err != nil {
		t.Fatalf("force: %v", err)
	}
	if !res.Msg.GetResults()[0].GetMoved() {
		t.Fatalf("the forced move was refused: %s", res.Msg.GetResults()[0].GetRefusedReason())
	}

	logs := timeline(t, svc, context.Background(), testWarehouse, forced)
	last := logs[len(logs)-1]

	if last.GetStatus() != sellingv1.OrderStatus_ORDER_STATUS_PACKED || !last.GetForced() {
		t.Fatalf("the newest row = %v forced %v, want PACKED forced", last.GetStatus(), last.GetForced())
	}
	if last.GetActorId() != 9 || last.GetFrom() != sellingv1.OrderTimelineFrom_ORDER_TIMELINE_FROM_WAREHOUSE {
		t.Fatalf("the forced row is by %d from %v, want 9 from the warehouse", last.GetActorId(), last.GetFrom())
	}

	for _, log := range logs[:len(logs)-1] {
		if log.GetForced() {
			t.Fatalf("an earlier row (%v) reads forced", log.GetStatus())
		}
	}

	// The scan's own move — the pick page, the station's every-line-exact — is a plain packed row.
	scanned := processedOrder(t, svc, shop)
	moveOrder(t, svc, testWarehouse, scanned, sellingv1.OrderStatus_ORDER_STATUS_PACKED, "")

	if got := newestLog(t, svc, testWarehouse, scanned); got.GetForced() {
		t.Fatal("a packed reached by the scan reads forced")
	}

	// The selling team reads the same mark on its order page.
	if got := newestLog(t, svc, 2, forced); !got.GetForced() {
		t.Fatal("the selling team's read of the forced row lost its mark")
	}
}

// A BATCH sent forced (Ubah Langkah's Paksa Dikemas for the ticked orders) marks every order it moves, in its one
// transaction; an order in the batch the rule refuses is told why and gets no row — one refusal never blocks the rest.
func TestOrderStatusChange_AForcedBatchMarksEveryOrderItMoves(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	a := processedOrder(t, svc, shop)
	b := processedOrder(t, svc, shop)
	c := processedOrder(t, svc, shop)
	picked := processedOrder(t, svc, shop)
	moveOrder(t, svc, testWarehouse, picked, sellingv1.OrderStatus_ORDER_STATUS_PICKED, "")

	got := forceStatus(t, svc, testWarehouse, sellingv1.OrderStatus_ORDER_STATUS_PACKED, "", a, b, picked, c)

	for i, id := range []uint64{a, b, c} {
		r := got[[]int{0, 1, 3}[i]]
		if !r.GetMoved() {
			t.Fatalf("order %d refused: %s", id, r.GetRefusedReason())
		}

		if log := newestLog(t, svc, testWarehouse, id); log.GetStatus() != sellingv1.OrderStatus_ORDER_STATUS_PACKED || !log.GetForced() {
			t.Fatalf("order %d's newest row = %v forced %v, want PACKED forced", id, log.GetStatus(), log.GetForced())
		}
	}

	if got[2].GetMoved() || !strings.Contains(got[2].GetRefusedReason(), "only a pending or processed order moving to packed can be forced") {
		t.Fatalf("the picked order = moved %v, %q — want refused, its goods were scanned", got[2].GetMoved(), got[2].GetRefusedReason())
	}
	if log := newestLog(t, svc, testWarehouse, picked); log.GetStatus() != sellingv1.OrderStatus_ORDER_STATUS_PICKED {
		t.Fatalf("the refused order's newest row is %v, want its pick", log.GetStatus())
	}
}
