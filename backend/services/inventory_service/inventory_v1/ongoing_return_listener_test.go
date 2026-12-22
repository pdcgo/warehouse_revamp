package inventory_v1_test

import (
	"context"
	"testing"
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// A RETURN ON THE WAY IS KEPT FROM SELLING'S EVENTS (analytic-gains-an-assets-category): a move into `return` marks the
// order's row (team, return warehouse, take, marked_at), the accept or a move `return → lost` ends it (ended_at). Events
// arrive in any order and may be redelivered (ordering-is-each-services-job): each writer fills only its own columns,
// once — a redelivery writes no new row version at all, and an end before its mark waits for it.

// Ids far from every other test's: the rows are the order's own key.
const (
	orSellingTeam uint64 = 9_517_101
	orWarehouse   uint64 = 9_517_102
	orTake        uint64 = 9_517_103
)

// orAt is an instant of the given day of December 2026, 10:00 WIB — when a test's move happened.
func orAt(day int) time.Time {
	return time.Date(2026, 12, day, 10, 0, 0, 0, time.FixedZone("WIB", 7*60*60))
}

func orMoved(svc *inventory_v1.Service, order uint64, from, to string, take, warehouse uint64, at time.Time) error {
	return svc.OrderStatusChanged(context.Background(), timestamppb.New(at), &eventsv1.OrderStatusChanged{
		TeamId: orSellingTeam, OrderId: order, FromStatus: from, ToStatus: to, ActorId: 8, TimelineLogId: order * 10,
		TakeTransactionId: take, ReturnWarehouseId: warehouse,
	})
}

func orMarked(svc *inventory_v1.Service, order uint64, at time.Time) error {
	return orMoved(svc, order, "shipped", "return", orTake, orWarehouse, at)
}

func orAccepted(svc *inventory_v1.Service, order uint64, at time.Time) error {
	return svc.OrderReturnAccepted(context.Background(), timestamppb.New(at), &eventsv1.OrderReturnAccepted{
		TeamId: orSellingTeam, OrderId: order, WarehouseId: orWarehouse, ActorId: 9, TimelineLogId: order*10 + 1,
	})
}

func orLost(svc *inventory_v1.Service, order uint64, at time.Time) error {
	return orMoved(svc, order, "return", "lost", 0, 0, at)
}

// orRow is the order's row and its physical version (ctid) — a write of any kind, even of the same values, moves it.
type orRow struct {
	models.OngoingReturn
	Version string
}

func orRead(t *testing.T, db *gorm.DB, order uint64) (orRow, bool) {
	t.Helper()

	var rows []orRow

	err := db.
		Raw(`SELECT *, ctid::text AS version FROM inventory_ongoing_returns WHERE order_id = ?`, order).
		Scan(&rows).
		Error
	if err != nil {
		t.Fatalf("read order %d's return on the way: %v", order, err)
	}

	if len(rows) == 0 {
		return orRow{}, false
	}

	return rows[0], true
}

func orMust(t *testing.T, label string, err error) {
	t.Helper()

	if err != nil {
		t.Fatalf("%s: %v", label, err)
	}
}

// sameInstant is whether a stored instant is `want` (nil = not yet).
func sameInstant(got *time.Time, want *time.Time) bool {
	if got == nil || want == nil {
		return got == nil && want == nil
	}

	return got.Equal(*want)
}

// wantRow requires the row's columns, by name.
func wantRow(t *testing.T, label string, got orRow, warehouse, take uint64, marked, ended *time.Time) {
	t.Helper()

	if got.TeamID != orSellingTeam || got.WarehouseID != warehouse || got.TakeTransactionID != take ||
		!sameInstant(got.MarkedAt, marked) || !sameInstant(got.EndedAt, ended) {
		t.Fatalf("%s: team %d, warehouse %d, take %d, marked %v, ended %v — want team %d, warehouse %d, take %d, "+
			"marked %v, ended %v", label, got.TeamID, got.WarehouseID, got.TakeTransactionID, got.MarkedAt, got.EndedAt,
			orSellingTeam, warehouse, take, marked, ended)
	}
}

func orPtr(at time.Time) *time.Time {
	return &at
}

// THE MARK — a move into `return` keeps the order's row: its selling team, the return warehouse the event names, the
// order's take and the move's instant, nothing ended. Redelivered, it writes nothing (the row's version stays); a later
// mark of the same order keeps the first.
func TestOngoingReturn_TheMarkIsKeptOnceAndARedeliveryWritesNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	const order uint64 = 9_517_001

	orMust(t, "mark", orMarked(svc, order, orAt(20)))

	first, ok := orRead(t, db, order)
	if !ok {
		t.Fatal("no row after the mark")
	}

	wantRow(t, "after the mark", first, orWarehouse, orTake, orPtr(orAt(20)), nil)

	orMust(t, "the redelivery", orMarked(svc, order, orAt(20)))

	again, _ := orRead(t, db, order)
	if again.Version != first.Version {
		t.Fatalf("the redelivered mark wrote the row again (version %s → %s), want nothing written", first.Version,
			again.Version)
	}

	orMust(t, "a later mark", orMoved(svc, order, "problem", "return", orTake+1, orWarehouse+1, orAt(21)))

	later, _ := orRead(t, db, order)
	wantRow(t, "after a later mark", later, orWarehouse, orTake, orPtr(orAt(20)), nil)
}

// THE END BY THE ACCEPT — the return warehouse took the parcel in: ended_at is the accept's instant, the mark untouched.
// Redelivered, it writes nothing.
func TestOngoingReturn_TheAcceptEndsItOnce(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	const order uint64 = 9_517_002

	orMust(t, "mark", orMarked(svc, order, orAt(20)))
	orMust(t, "accept", orAccepted(svc, order, orAt(22)))

	ended, _ := orRead(t, db, order)
	wantRow(t, "after the accept", ended, orWarehouse, orTake, orPtr(orAt(20)), orPtr(orAt(22)))

	orMust(t, "the redelivered accept", orAccepted(svc, order, orAt(22)))

	again, _ := orRead(t, db, order)
	if again.Version != ended.Version {
		t.Fatalf("the redelivered accept wrote the row again (version %s → %s), want nothing written", ended.Version,
			again.Version)
	}

	orMust(t, "a later end", orAccepted(svc, order, orAt(23)))

	later, _ := orRead(t, db, order)
	wantRow(t, "after a later end", later, orWarehouse, orTake, orPtr(orAt(20)), orPtr(orAt(22)))
}

// THE END BY LOST — `return → lost`, the parcel never came back: ended_at is that move's instant. Redelivered, it writes
// nothing.
func TestOngoingReturn_AMoveFromReturnIntoLostEndsItOnce(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	const order uint64 = 9_517_003

	orMust(t, "mark", orMarked(svc, order, orAt(20)))
	orMust(t, "lost", orLost(svc, order, orAt(24)))

	ended, _ := orRead(t, db, order)
	wantRow(t, "after the lost", ended, orWarehouse, orTake, orPtr(orAt(20)), orPtr(orAt(24)))

	orMust(t, "the redelivered lost", orLost(svc, order, orAt(24)))

	again, _ := orRead(t, db, order)
	if again.Version != ended.Version {
		t.Fatalf("the redelivered lost wrote the row again (version %s → %s), want nothing written", ended.Version,
			again.Version)
	}
}

// AN END BEFORE ITS MARK — the accept (or the lost) delivered first: a row with the team and the end, no mark, so it
// counts nowhere; the mark then fills its own columns and keeps the end, and the row counts from the mark to the end.
func TestOngoingReturn_AnEndBeforeItsMarkWaitsForIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	for _, c := range []struct {
		order uint64
		end   func(*inventory_v1.Service, uint64, time.Time) error
	}{
		{9_517_004, orAccepted},
		{9_517_005, orLost},
	} {
		orMust(t, "the end first", c.end(svc, c.order, orAt(22)))

		waiting, ok := orRead(t, db, c.order)
		if !ok {
			t.Fatalf("order %d: no row after its end — the end is lost when the mark comes later", c.order)
		}

		wantRow(t, "the end alone", waiting, 0, 0, nil, orPtr(orAt(22)))

		orMust(t, "the mark after", orMarked(svc, c.order, orAt(20)))

		both, _ := orRead(t, db, c.order)
		wantRow(t, "the end, then its mark", both, orWarehouse, orTake, orPtr(orAt(20)), orPtr(orAt(22)))
	}
}

// EVERY OTHER MOVE WRITES NOTHING — the subscription carries every plain move: one along the way, a move into lost that
// is not from return (a parcel lost on its way out), and a move out of return that is not lost are each acknowledged with
// no row.
func TestOngoingReturn_AMoveThatIsNotAReturnsWritesNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	const order uint64 = 9_517_006

	for _, move := range [][2]string{
		{"pending", "processed"}, {"shipping", "shipped"}, {"shipped", "lost"}, {"problem", "lost"},
		{"return", "return_completed"}, {"shipped", "completed"},
	} {
		orMust(t, move[0]+" → "+move[1], orMoved(svc, order, move[0], move[1], orTake, orWarehouse, orAt(20)))
	}

	_, ok := orRead(t, db, order)
	if ok {
		t.Fatal("a move that is not a return's mark or end wrote a row")
	}
}

// A MARK WITH NO TAKE (0 — none recorded on the order) is kept as 0: the order is on the way all the same, with no units
// to count. A mark with no return warehouse configured is kept under warehouse 0 likewise.
func TestOngoingReturn_AMarkWithNoTakeIsKeptAsZero(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	const order uint64 = 9_517_007

	orMust(t, "mark", orMoved(svc, order, "shipped", "return", 0, 0, orAt(20)))

	row, ok := orRead(t, db, order)
	if !ok {
		t.Fatal("a mark with no take wrote no row")
	}

	wantRow(t, "a mark with no take", row, 0, 0, orPtr(orAt(20)), nil)
}

// AN EVENT WITH NO occurred_at is acknowledged and writes nothing — the receipt time is not when the parcel was marked
// or accepted, so it is never guessed.
func TestOngoingReturn_AnEventWithNoInstantWritesNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	const order uint64 = 9_517_008

	err := svc.OrderStatusChanged(context.Background(), nil, &eventsv1.OrderStatusChanged{
		TeamId: orSellingTeam, OrderId: order, FromStatus: "shipped", ToStatus: "return", TakeTransactionId: orTake,
	})
	orMust(t, "a mark with no instant", err)

	err = svc.OrderReturnAccepted(context.Background(), nil, &eventsv1.OrderReturnAccepted{
		TeamId: orSellingTeam, OrderId: order,
	})
	orMust(t, "an accept with no instant", err)

	_, ok := orRead(t, db, order)
	if ok {
		t.Fatal("an event with no occurred_at wrote a row")
	}
}

// A DATABASE ERROR IS RETURNED (NACK), so the broker redelivers — here the request's context is gone before the write.
func TestOngoingReturn_ADatabaseErrorIsReturned(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	at := timestamppb.New(orAt(20))

	err := svc.OrderStatusChanged(ctx, at, &eventsv1.OrderStatusChanged{
		TeamId: orSellingTeam, OrderId: 9_517_009, FromStatus: "shipped", ToStatus: "return", TakeTransactionId: orTake,
	})
	if err == nil {
		t.Fatal("the mark's failed write answered nil — the event would be ACKed and lost")
	}

	err = svc.OrderReturnAccepted(ctx, at, &eventsv1.OrderReturnAccepted{TeamId: orSellingTeam, OrderId: 9_517_009})
	if err == nil {
		t.Fatal("the end's failed write answered nil — the event would be ACKed and lost")
	}
}
