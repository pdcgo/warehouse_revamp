package selling_v1_test

import (
	"bytes"
	"strings"
	"testing"

	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// A MOVE INTO `return` NAMES THE TAKE, THE RETURN WAREHOUSE, THE SHOP AND THE CREATOR (analytic-gains-an-assets-category,
// return-stock-is-the-owners-fourteen-fields — inventory keeps its own row of each return on the way, and reads no
// selling table): OrderStatusChanged's fields 7–10 carry the order's take (orders.transaction_id), the selling team's
// configured return warehouse at the move, the order's shop and its creator — set ONLY on a move into `return`, 0 on
// every other.

// returnMoves is the OrderStatusChanged events recorded since `from`, by order.
func returnMoves(t *testing.T, rec *moveRecorder, from int) map[uint64]*eventsv1.OrderStatusChanged {
	t.Helper()

	rec.mu.Lock()
	defer rec.mu.Unlock()

	out := map[uint64]*eventsv1.OrderStatusChanged{}

	for _, event := range rec.events[from:] {
		change := event.GetOrderStatusChanged()
		if change == nil {
			t.Fatalf("published %v, want only OrderStatusChanged", event.GetMessage())
		}

		out[change.GetOrderId()] = change
	}

	return out
}

func recorded(rec *moveRecorder) int {
	rec.mu.Lock()
	defer rec.mu.Unlock()

	return len(rec.events)
}

// asTheOldCodeBuiltIt is the event as publishMoves built it before fields 7–8 — the six fields of the move, nothing else.
func asTheOldCodeBuiltIt(change *eventsv1.OrderStatusChanged) *eventsv1.OrderStatusChanged {
	return &eventsv1.OrderStatusChanged{
		TeamId:        change.GetTeamId(),
		OrderId:       change.GetOrderId(),
		FromStatus:    change.GetFromStatus(),
		ToStatus:      change.GetToStatus(),
		ActorId:       change.GetActorId(),
		TimelineLogId: change.GetTimelineLogId(),
	}
}

// sameBytes requires the event to be byte-identical to what the old code published for the move.
func sameBytes(t *testing.T, label string, change *eventsv1.OrderStatusChanged) {
	t.Helper()

	opts := proto.MarshalOptions{Deterministic: true}

	got, err := opts.Marshal(change)
	if err != nil {
		t.Fatalf("marshal %s: %v", label, err)
	}

	want, err := opts.Marshal(asTheOldCodeBuiltIt(change))
	if err != nil {
		t.Fatalf("marshal %s's old shape: %v", label, err)
	}

	if !bytes.Equal(got, want) {
		t.Fatalf("%s = %+v — want it byte-identical to the move alone (take %d, return warehouse %d must be 0)",
			label, change, change.GetTakeTransactionId(), change.GetReturnWarehouseId())
	}
}

// A HANDOVER-SIZED BATCH INTO `return`, TWO SELLING TEAMS: the warehouse moves four orders into return in one call —
// three of team 2 (return warehouse 900), one of team 3 (return warehouse 901). Each event names its own order's take and
// its team's return warehouse; the return warehouse is read ONCE per team (two reads for four orders), before the
// publishes. Every move before it names neither, byte-identical to what it always published.
func TestOrderStatusChange_AMoveIntoReturnNamesTheTakeAndTheReturnWarehouse(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	rec := &moveRecorder{}
	svc := newServiceWithEvents(t, db, rec.send)

	shop2 := insertShop(t, db, 2, "Shop", "S1", "shopee")
	shop3 := insertShop(t, db, 3, "Shop", "S3", "shopee")

	err := db.Exec(`UPDATE team_return_configurations SET warehouse_id = 901 WHERE team_id = 3`).Error
	if err != nil {
		t.Fatalf("team 3's return warehouse: %v", err)
	}

	orders := []uint64{placeOrder(t, svc, 2, shop2), placeOrder(t, svc, 2, shop2), placeOrder(t, svc, 2, shop2),
		placeOrder(t, svc, 3, shop3)}

	// Each its own take, so a take named from the wrong order shows.
	takes := map[uint64]uint64{}

	// The second order on a shop of team 2 whose id is no team's, so a shop named from anything but the order's own
	// row shows (a serial shop id can equal its team's).
	otherShop := selling_service_models.Shop{ID: 9_522_202, TeamID: 2, Name: "Shop", ShopCode: "S9", Marketplace: "shopee"}

	err = db.Create(&otherShop).Error
	if err != nil {
		t.Fatalf("team 2's second shop: %v", err)
	}

	err = db.Exec(`UPDATE orders SET shop_id = ? WHERE id = ?`, otherShop.ID, orders[1]).Error
	if err != nil {
		t.Fatalf("move order %d to the second shop: %v", orders[1], err)
	}

	for i, id := range orders {
		takes[id] = 70_100 + uint64(i)

		// And each its own creator, so a creator named from the wrong order shows too.
		err = db.Exec(`UPDATE orders SET transaction_id = ?, created_by_user_id = ? WHERE id = ?`, takes[id],
			80_100+uint64(i), id).Error
		if err != nil {
			t.Fatalf("order %d's take: %v", id, err)
		}
	}

	teams := map[uint64]uint64{orders[0]: 2, orders[1]: 2, orders[2]: 2, orders[3]: 3}
	returnWarehouse := map[uint64]uint64{2: testWarehouse, 3: 901}

	before := recorded(rec)

	for _, to := range []sellingv1.OrderStatus{
		sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, sellingv1.OrderStatus_ORDER_STATUS_PACKED,
		sellingv1.OrderStatus_ORDER_STATUS_SHIPPING,
	} {
		changeStatus(t, svc, testWarehouse, to, "", orders...)
	}

	moved := recorded(rec)
	if moved-before != 3*len(orders) {
		t.Fatalf("%d events for 3 moves of %d orders, want one per order per move", moved-before, len(orders))
	}

	rec.mu.Lock()
	earlier := append([]*eventsv1.Event(nil), rec.events[before:moved]...)
	rec.mu.Unlock()

	for _, event := range earlier {
		sameBytes(t, "a move "+event.GetOrderStatusChanged().GetToStatus(), event.GetOrderStatusChanged())
	}

	probe.Reset()

	changeStatus(t, svc, testWarehouse, sellingv1.OrderStatus_ORDER_STATUS_RETURN, "", orders...)

	reads := 0

	for _, q := range probe.Queries() {
		if strings.Contains(q.SQL, "team_return_configurations") {
			reads++
		}
	}

	if reads != 2 {
		t.Fatalf("the return warehouse read %d times for 4 orders of 2 teams, want once per team — 2", reads)
	}

	returns := returnMoves(t, rec, moved)
	if len(returns) != len(orders) {
		t.Fatalf("%d return events, want one per order — %d", len(returns), len(orders))
	}

	for _, id := range orders {
		change := returns[id]
		if change.GetToStatus() != "return" || change.GetFromStatus() != "shipping" || change.GetTeamId() != teams[id] {
			t.Fatalf("order %d's event = %+v, want shipping → return for team %d", id, change, teams[id])
		}

		if change.GetTakeTransactionId() != takes[id] {
			t.Fatalf("order %d's event names take %d, want its own %d", id, change.GetTakeTransactionId(), takes[id])
		}

		if change.GetReturnWarehouseId() != returnWarehouse[teams[id]] {
			t.Fatalf("order %d's event names return warehouse %d, want team %d's %d", id, change.GetReturnWarehouseId(),
				teams[id], returnWarehouse[teams[id]])
		}

		// Return Stock's shop and user rows (return-stock-is-the-owners-fourteen-fields): the order's own shop and creator.
		shop, creator := shopAndCreatorOf(t, db, id)
		if creator == 0 || change.GetShopId() != shop || change.GetCreatedByUserId() != creator {
			t.Fatalf("order %d's event names shop %d, creator %d — want its own shop %d and creator %d", id,
				change.GetShopId(), change.GetCreatedByUserId(), shop, creator)
		}
	}
}

// shopAndCreatorOf is the order's shop and the person who created it, off its row.
func shopAndCreatorOf(t *testing.T, db *gorm.DB, orderID uint64) (uint64, uint64) {
	t.Helper()

	var row struct {
		ShopID          uint64
		CreatedByUserID uint64
	}

	err := db.Raw(`SELECT shop_id, created_by_user_id FROM orders WHERE id = ?`, orderID).Scan(&row).Error
	if err != nil {
		t.Fatalf("order %d's shop and creator: %v", orderID, err)
	}

	return row.ShopID, row.CreatedByUserID
}

// A MOVE OUT OF `return` NAMES NEITHER: `return → lost` (the parcel never came back) is the end of the return on the way,
// not a mark — its event is byte-identical to what it always published. And a batch with no move into return reads no
// return warehouse at all.
func TestOrderStatusChange_AMoveOutOfReturnNamesNeither(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	rec := &moveRecorder{}
	svc := newServiceWithEvents(t, db, rec.send)
	shop := insertShop(t, db, 2, "Shop", "S1", "shopee")
	id := placeOrder(t, svc, 2, shop)

	for _, to := range []sellingv1.OrderStatus{
		sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, sellingv1.OrderStatus_ORDER_STATUS_PACKED,
		sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, sellingv1.OrderStatus_ORDER_STATUS_RETURN,
	} {
		changeStatus(t, svc, testWarehouse, to, "", id)
	}

	marked := returnMoves(t, rec, recorded(rec)-1)[id]
	if marked.GetTakeTransactionId() != 7001 || marked.GetReturnWarehouseId() != testWarehouse {
		t.Fatalf("the mark = %+v, want take 7001 (the picker's) and return warehouse %d", marked, testWarehouse)
	}

	before := recorded(rec)

	probe.Reset()
	changeStatus(t, svc, 2, sellingv1.OrderStatus_ORDER_STATUS_LOST, "", id)

	for _, q := range probe.Queries() {
		if strings.Contains(q.SQL, "team_return_configurations") {
			t.Fatalf("a move into lost read the return warehouse: %s", q.SQL)
		}
	}

	lost := returnMoves(t, rec, before)[id]
	if lost.GetFromStatus() != "return" || lost.GetToStatus() != "lost" {
		t.Fatalf("the lost move = %+v, want return → lost", lost)
	}

	sameBytes(t, "return → lost", lost)
}

// A TEAM WITH NO RETURN WAREHOUSE, AN ORDER WITH NO TAKE: the move into return still goes out, naming 0 for each — the
// move is never refused for a report (a report never fails a move), and inventory stores what it is told.
func TestOrderStatusChange_AMoveIntoReturnNamesZeroForWhatIsMissing(t *testing.T) {
	db := san_testdb.DB(t)
	rec := &moveRecorder{}
	svc := newServiceWithEvents(t, db, rec.send)
	shop := insertShop(t, db, 2, "Shop", "S1", "shopee")
	id := placeOrder(t, svc, 2, shop)

	for _, to := range []sellingv1.OrderStatus{
		sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, sellingv1.OrderStatus_ORDER_STATUS_PACKED,
		sellingv1.OrderStatus_ORDER_STATUS_SHIPPING,
	} {
		changeStatus(t, svc, testWarehouse, to, "", id)
	}

	takeReturnWarehouse(t, db, 2)

	err := db.Exec(`UPDATE orders SET transaction_id = NULL WHERE id = ?`, id).Error
	if err != nil {
		t.Fatalf("drop the order's take: %v", err)
	}

	before := recorded(rec)
	changeStatus(t, svc, 2, sellingv1.OrderStatus_ORDER_STATUS_RETURN, "", id)

	marked := returnMoves(t, rec, before)[id]
	if marked == nil || marked.GetToStatus() != "return" {
		t.Fatalf("the mark = %+v, want a move into return published", marked)
	}

	// Nothing to name of the take or the return warehouse; the order's shop and creator are always known.
	shop, creator := shopAndCreatorOf(t, db, id)
	if marked.GetShopId() != shop || marked.GetCreatedByUserId() != creator {
		t.Fatalf("the mark names shop %d, creator %d — want the order's %d, %d", marked.GetShopId(),
			marked.GetCreatedByUserId(), shop, creator)
	}

	marked = proto.Clone(marked).(*eventsv1.OrderStatusChanged)
	marked.ShopId, marked.CreatedByUserId = 0, 0

	sameBytes(t, "a mark with nothing to name", marked)
}
