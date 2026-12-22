//go:build raceaudit

// Concurrency audit for inventory's RETURNS ON THE WAY (analytic-gains-an-assets-category, ongoing_return_listener.go):
// the mark (a move into `return`) and the end (the accept, or `return → lost`) reach inventory on two subscriptions, in
// any order and at any time — the same instant included, and each may be delivered twice at once (a redelivery racing
// the first delivery). Each writer is ONE `INSERT … ON CONFLICT (order_id) DO UPDATE … WHERE` statement: two at once meet
// on the primary key — the second's insert waits on the first's uncommitted row, then takes the conflict path against
// what the first committed. The CHECK: one row per order, holding BOTH the mark and the end, never a unique violation
// and never one side lost. Build-tagged: san_race COMMITS.
//
//	go test -tags raceaudit -p 1 -run "TestRace_OngoingReturn" -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"context"
	"testing"
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// The race's orders — a range of their own, deleted by id (never the whole table: other packages' tests read it).
const (
	raceReturnFirst  uint64 = 9_517_300
	raceReturnRounds        = 25
)

// raceReturnsClean deletes the race's own rows, before and after the test.
func raceReturnsClean(t *testing.T, db *gorm.DB) {
	t.Helper()

	err := db.
		Exec(`DELETE FROM inventory_ongoing_returns WHERE order_id BETWEEN ? AND ?`, raceReturnFirst,
			raceReturnFirst+3*raceReturnRounds+2).
		Error
	if err != nil {
		t.Fatalf("clean the race's returns on the way: %v", err)
	}
}

func raceReturnHarness(t *testing.T) (*san_race.Harness, *inventory_v1.Service) {
	t.Helper()

	h := san_race.New(t)
	raceReturnsClean(t, h.DB())
	t.Cleanup(func() { raceReturnsClean(t, h.DB()) })

	return h, inventory_v1.NewService(h.DB(), nil, nil, nil, nil, nil, nil, nil, nil, nil)
}

var (
	raceMarkedAt = time.Date(2026, 12, 20, 3, 0, 0, 0, time.UTC)
	raceEndedAt  = time.Date(2026, 12, 21, 3, 0, 0, 0, time.UTC)
)

func raceReturnMark(svc *inventory_v1.Service, order uint64) error {
	return svc.OrderStatusChanged(context.Background(), timestamppb.New(raceMarkedAt), &eventsv1.OrderStatusChanged{
		TeamId: 9_517_401, OrderId: order, FromStatus: "shipped", ToStatus: "return", TimelineLogId: order,
		TakeTransactionId: 9_517_402, ReturnWarehouseId: 9_517_403,
	})
}

func raceReturnAccept(svc *inventory_v1.Service, order uint64) error {
	return svc.OrderReturnAccepted(context.Background(), timestamppb.New(raceEndedAt), &eventsv1.OrderReturnAccepted{
		TeamId: 9_517_401, OrderId: order, WarehouseId: 9_517_403, TimelineLogId: order + 1,
	})
}

// raceRowHoldsBoth is THE CHECK for one order: exactly one row, its mark and its end both there.
func raceRowHoldsBoth(t *testing.T, db *gorm.DB, round int, order uint64, wantEnd bool) {
	t.Helper()

	var rows []struct {
		TeamID            uint64
		WarehouseID       uint64
		TakeTransactionID uint64
		MarkedAt          *time.Time
		EndedAt           *time.Time
	}

	err := db.
		Raw(`SELECT team_id, warehouse_id, take_transaction_id, marked_at, ended_at FROM inventory_ongoing_returns
			WHERE order_id = ?`, order).
		Scan(&rows).
		Error
	if err != nil {
		t.Fatalf("round %d: read order %d: %v", round, order, err)
	}

	if len(rows) != 1 {
		t.Fatalf("round %d: %d rows for order %d, want one", round, len(rows), order)
	}

	r := rows[0]
	if r.TeamID != 9_517_401 || r.WarehouseID != 9_517_403 || r.TakeTransactionID != 9_517_402 ||
		r.MarkedAt == nil || !r.MarkedAt.Equal(raceMarkedAt) {
		t.Fatalf("round %d: order %d's mark is lost or wrong — %+v", round, order, r)
	}

	if wantEnd && (r.EndedAt == nil || !r.EndedAt.Equal(raceEndedAt)) {
		t.Fatalf("round %d: order %d's end is lost — %+v", round, order, r)
	}

	if !wantEnd && r.EndedAt != nil {
		t.Fatalf("round %d: order %d ended with no end delivered — %+v", round, order, r)
	}
}

// THE MARK AND THE ACCEPT AT THE SAME INSTANT — a return marked and accepted within the broker's delivery jitter: both
// insert the order's row at once. Whichever commits first, the other takes the conflict path and fills its own columns:
// one row, the mark AND the end — neither a unique violation nor a side lost.
func TestRace_OngoingReturn_TheMarkAndTheAcceptAtOnce(t *testing.T) {
	h, svc := raceReturnHarness(t)

	for round := range raceReturnRounds {
		order := raceReturnFirst + uint64(round)

		res := h.Race(t, 2, func(i int) error {
			if i == 0 {
				return raceReturnMark(svc, order)
			}

			return raceReturnAccept(svc, order)
		})
		if res.Failed() > 0 {
			res.Report(t)
			t.Fatalf("round %d: %d of the two deliveries failed", round, res.Failed())
		}

		raceRowHoldsBoth(t, h.DB(), round, order, true)
	}
}

// THE SAME MARK TWICE AT ONCE — a redelivery racing the first delivery: the second waits on the first's row and finds
// the mark there, so it writes nothing. One row, the mark once, no error to NACK.
func TestRace_OngoingReturn_TheSameMarkTwiceAtOnce(t *testing.T) {
	h, svc := raceReturnHarness(t)

	for round := range raceReturnRounds {
		order := raceReturnFirst + raceReturnRounds + uint64(round)

		res := h.Race(t, 2, func(int) error {
			return raceReturnMark(svc, order)
		})
		if res.Failed() > 0 {
			res.Report(t)
			t.Fatalf("round %d: %d of the two deliveries failed", round, res.Failed())
		}

		raceRowHoldsBoth(t, h.DB(), round, order, false)
	}
}

// THE SAME ACCEPT TWICE AT ONCE, BEFORE ITS MARK — two deliveries of the end race to make the row, then the mark lands:
// one row, the end once, and the mark fills in beside it.
func TestRace_OngoingReturn_TheSameEndTwiceAtOnceBeforeItsMark(t *testing.T) {
	h, svc := raceReturnHarness(t)

	for round := range raceReturnRounds {
		order := raceReturnFirst + 2*raceReturnRounds + uint64(round)

		res := h.Race(t, 2, func(int) error {
			return raceReturnAccept(svc, order)
		})
		if res.Failed() > 0 {
			res.Report(t)
			t.Fatalf("round %d: %d of the two deliveries failed", round, res.Failed())
		}

		err := raceReturnMark(svc, order)
		if err != nil {
			t.Fatalf("round %d: the mark after: %v", round, err)
		}

		raceRowHoldsBoth(t, h.DB(), round, order, true)
	}
}

// THE PROOF, NOT THE LUCK — each order of the two forced: the first writer's row is uncommitted when the second arrives,
// so the second's insert must WAIT on it (blocked, then released by the commit) and then fill its own columns against what
// the first committed. Mark first, then accept first: one row, both the mark and the end, each time.
func TestInterleave_OngoingReturn_TheSecondWaitsAndKeepsTheFirst(t *testing.T) {
	h, _ := raceReturnHarness(t)

	on := func(tx *gorm.DB) *inventory_v1.Service {
		return inventory_v1.NewService(tx, nil, nil, nil, nil, nil, nil, nil, nil, nil)
	}

	for i, markFirst := range []bool{true, false} {
		order := raceReturnFirst + 3*raceReturnRounds + uint64(i)

		mark := func(tx *gorm.DB) error { return raceReturnMark(on(tx), order) }
		accept := func(tx *gorm.DB) error { return raceReturnAccept(on(tx), order) }

		first, second := mark, accept
		if !markFirst {
			first, second = accept, mark
		}

		const waits = "the second delivery, on the same order"

		sched := h.Interleave(t,
			san_race.Do("A", "the first delivery — its row uncommitted", first),
			san_race.Block("B", waits, second),
			san_race.Commit("A"),
			san_race.Commit("B"),
		)
		sched.Report(t)

		step := sched.Get(waits)
		if !step.Blocked || !step.Released || step.Err != nil {
			t.Fatalf("mark first %v: the second did not wait on the first's row and land (blocked=%v released=%v err=%v)",
				markFirst, step.Blocked, step.Released, step.Err)
		}

		raceRowHoldsBoth(t, h.DB(), i, order, true)
	}
}
