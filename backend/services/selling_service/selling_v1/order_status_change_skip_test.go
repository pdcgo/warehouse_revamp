package selling_v1_test

import (
	"context"
	"strings"
	"testing"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// A MOVE PAST THE CONFIRM CONFIRMS ON THE WAY, and a move says the status it was read at
// (picked-stands-between-confirmed-and-packed).

// moveSeen moves orders as `userID`, saying the status each was read at.
func moveSeen(
	t *testing.T,
	svc *selling_v1.Service,
	userID uint64,
	to sellingv1.OrderStatus,
	seen map[uint64]sellingv1.OrderStatus,
	orderIDs ...uint64,
) []*sellingv1.OrderStatusChangeResult {
	t.Helper()

	res, err := svc.OrderStatusChange(asUser(userID), connect.NewRequest(&sellingv1.OrderStatusChangeRequest{
		TeamId: testWarehouse, OrderIds: orderIDs, To: to, SeenStatuses: seen,
	}))
	if err != nil {
		t.Fatalf("OrderStatusChange(to=%v, seen=%v): %v", to, seen, err)
	}

	return res.Msg.GetResults()
}

// history is the order's timeline as "status by actor", forced ones marked.
func history(t *testing.T, svc *selling_v1.Service, orderID uint64) string {
	t.Helper()

	rows := make([]string, 0, 4)

	for _, log := range timeline(t, svc, context.Background(), testWarehouse, orderID) {
		row := strings.ToLower(strings.TrimPrefix(log.GetStatus().String(), "ORDER_STATUS_"))
		if log.GetActorId() != 0 {
			row += " by " + string(rune('0'+log.GetActorId()))
		}

		if log.GetForced() {
			row += " forced"
		}

		rows = append(rows, row)
	}

	return strings.Join(rows, ", ")
}

// A pending order picked, or packed, in one go keeps the confirm it went past: its own history row by the same person,
// before the move's own, and its own event — so who confirmed it (who is in charge of it) and how many were confirmed
// never depend on how many presses it took. In the same batch, an order already confirmed is not confirmed again.
func TestOrderStatusChange_AMovePastTheConfirmConfirmsOnTheWay(t *testing.T) {
	db := san_testdb.DB(t)
	rec := &moveRecorder{}
	svc := newServiceWithEvents(t, db, rec.send)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	picked := placeOrder(t, svc, 2, shop)
	packed := placeOrder(t, svc, 2, shop)
	confirmed := processedOrder(t, svc, shop)
	rec.events = nil

	for _, r := range append(
		moveSeen(t, svc, 9, sellingv1.OrderStatus_ORDER_STATUS_PICKED, nil, picked),
		moveSeen(t, svc, 9, sellingv1.OrderStatus_ORDER_STATUS_PACKED, nil, packed, confirmed)...,
	) {
		if !r.GetMoved() {
			t.Fatalf("order %d refused: %s", r.GetOrderId(), r.GetRefusedReason())
		}
	}

	for _, c := range []struct {
		id   uint64
		want string
	}{
		{picked, "pending, processed by 9, picked by 9"},
		{packed, "pending, processed by 9, packed by 9"},
		{confirmed, "pending, processed, packed by 9"},
	} {
		if got := history(t, svc, c.id); got != c.want {
			t.Errorf("order %d's history = %q, want %q", c.id, got, c.want)
		}
	}

	edges := map[uint64][]string{}
	keys := map[string]bool{}

	for _, event := range rec.events {
		moved := event.GetOrderStatusChanged()
		if moved == nil {
			continue
		}

		edges[moved.GetOrderId()] = append(edges[moved.GetOrderId()], moved.GetFromStatus()+"→"+moved.GetToStatus())
		keys[event.GetEventId()] = true
	}

	for id, want := range map[uint64][]string{
		picked:    {"pending→processed", "processed→picked"},
		packed:    {"pending→processed", "processed→packed"},
		confirmed: {"processed→packed"},
	} {
		got := strings.Join(edges[id], " ")
		for _, edge := range want {
			if !strings.Contains(got, edge) || len(edges[id]) != len(want) {
				t.Errorf("order %d announced %v, want %v", id, edges[id], want)
			}
		}
	}

	if len(keys) != 5 {
		t.Errorf("%d event ids for 5 moves — a repeated id is counted once", len(keys))
	}
}

// Only the warehouse goes past the confirm: the order's selling team is refused, and nothing is written — no confirm left
// behind by a move that did not happen.
func TestOrderStatusChange_ARefusedMovePastTheConfirmConfirmsNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	id := placeOrder(t, svc, 2, shop)

	for _, to := range []sellingv1.OrderStatus{
		sellingv1.OrderStatus_ORDER_STATUS_PICKED, sellingv1.OrderStatus_ORDER_STATUS_PACKED,
	} {
		got := changeStatus(t, svc, 2, to, "", id)
		if got[0].GetMoved() || !strings.Contains(got[0].GetRefusedReason(), "only the warehouse moves pending to") {
			t.Fatalf("the selling team to %v = moved %v, %q — want refused, only the warehouse",
				to, got[0].GetMoved(), got[0].GetRefusedReason())
		}
	}

	if got := history(t, svc, id); got != "pending" {
		t.Fatalf("a refused move wrote %q, want the placement alone", got)
	}
}

// Paksa Dikemas from pending: the packed row is the forced one, the confirm on the way is not.
func TestOrderStatusChange_AForcedMovePastTheConfirmMarksOnlyThePacked(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	id := placeOrder(t, svc, 2, shop)

	res, err := svc.OrderStatusChange(asUser(9), connect.NewRequest(&sellingv1.OrderStatusChangeRequest{
		TeamId: testWarehouse, OrderIds: []uint64{id}, To: sellingv1.OrderStatus_ORDER_STATUS_PACKED, Forced: true,
	}))
	if err != nil {
		t.Fatalf("force: %v", err)
	}
	if !res.Msg.GetResults()[0].GetMoved() {
		t.Fatalf("a pending order forced was refused: %s", res.Msg.GetResults()[0].GetRefusedReason())
	}

	if got, want := history(t, svc, id), "pending, processed by 9, packed by 9 forced"; got != want {
		t.Fatalf("the history = %q, want %q", got, want)
	}
}

// THE STATUS THE CALLER SAW. Two crew open the same order; the first marks it picked. The second's packed is an edge the
// table allows — so without what they saw it would go through with the goods taken twice. Said, it is refused in words with
// the status the order is at, and the order stays. The rest of the batch moves, and an order nobody spoke for is unchecked.
func TestOrderStatusChange_AnOrderMovedSinceItWasSeenIsRefused(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	taken := processedOrder(t, svc, shop)
	fresh := processedOrder(t, svc, shop)
	unsaid := processedOrder(t, svc, shop)

	moveOrder(t, svc, testWarehouse, taken, sellingv1.OrderStatus_ORDER_STATUS_PICKED, "")
	moveOrder(t, svc, testWarehouse, unsaid, sellingv1.OrderStatus_ORDER_STATUS_PICKED, "")

	got := moveSeen(t, svc, 9, sellingv1.OrderStatus_ORDER_STATUS_PACKED, map[uint64]sellingv1.OrderStatus{
		taken: sellingv1.OrderStatus_ORDER_STATUS_PROCESSED,
		fresh: sellingv1.OrderStatus_ORDER_STATUS_PROCESSED,
	}, taken, fresh, unsaid)

	if got[0].GetMoved() || got[0].GetRefusedReason() != "it is picked now, not processed as when it was opened" {
		t.Fatalf("the order somebody else picked = moved %v, %q — want refused for what changed", got[0].GetMoved(), got[0].GetRefusedReason())
	}
	if got[0].GetStatus() != sellingv1.OrderStatus_ORDER_STATUS_PICKED {
		t.Fatalf("the refusal answers %v, want the status it is at — PICKED", got[0].GetStatus())
	}
	if !got[1].GetMoved() || !got[2].GetMoved() {
		t.Fatalf("the others = moved %v and %v (%q, %q), want both", got[1].GetMoved(), got[2].GetMoved(),
			got[1].GetRefusedReason(), got[2].GetRefusedReason())
	}

	// Seen again as it is now, the same press goes through.
	got = moveSeen(t, svc, 9, sellingv1.OrderStatus_ORDER_STATUS_PACKED, map[uint64]sellingv1.OrderStatus{
		taken: sellingv1.OrderStatus_ORDER_STATUS_PICKED,
	}, taken)
	if !got[0].GetMoved() {
		t.Fatalf("seen as it is, refused: %s", got[0].GetRefusedReason())
	}

	// Already where it was going is said as before, whatever was seen.
	got = moveSeen(t, svc, 9, sellingv1.OrderStatus_ORDER_STATUS_PACKED, map[uint64]sellingv1.OrderStatus{
		taken: sellingv1.OrderStatus_ORDER_STATUS_PICKED,
	}, taken)
	if got[0].GetRefusedReason() != "already packed" {
		t.Fatalf("an order already there = %q, want already packed", got[0].GetRefusedReason())
	}
}

// What was seen is a real status: an unnamed one would read as "not said" and switch the check off in silence.
func TestOrderStatusChange_TheSeenStatusIsNamed(t *testing.T) {
	req := func(seen sellingv1.OrderStatus) *sellingv1.OrderStatusChangeRequest {
		return &sellingv1.OrderStatusChangeRequest{
			TeamId: testWarehouse, OrderIds: []uint64{1}, To: sellingv1.OrderStatus_ORDER_STATUS_PACKED,
			SeenStatuses: map[uint64]sellingv1.OrderStatus{1: seen},
		}
	}

	if err := protovalidate.Validate(req(sellingv1.OrderStatus_ORDER_STATUS_PROCESSED)); err != nil {
		t.Fatalf("a named status refused: %v", err)
	}

	for _, seen := range []sellingv1.OrderStatus{sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED, 99} {
		if err := protovalidate.Validate(req(seen)); err == nil {
			t.Fatalf("seen %d passed the request's own check", seen)
		}
	}
}
