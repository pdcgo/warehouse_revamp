//go:build raceaudit

// Concurrency audit for RETURN STOCK'S WRITES (return-stock-is-the-owners-fourteen-fields, return_metric_fold.go): a
// return's report rows are written by the accept (OrderTransactionReturn, in its stock transaction) and by three event
// listeners (the mark, the lost end, the accept end) — in any order, at the same instant, and each event may be
// delivered twice at once. Every writer of one return's rows holds THE TAKE'S ROW LOCK while it writes them, and each
// listener first writes the order's `inventory_ongoing_returns` row in one statement that refuses a redelivery. The
// CHECK: every fact folded exactly once, and every row of the return named with the order's shop and creator — whoever
// came first. Build-tagged: san_race COMMITS.
//
//	go test -tags raceaudit -p 1 -run "TestRace_ReturnStock|TestInterleave_ReturnStock" -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
)

// The race's orders — a range of their own in `inventory_ongoing_returns`, deleted by id (other packages' tests read the
// table); the ledgers and Return Stock's report are emptied by the harness (returnLedgerTables).
const (
	raceRSFirst  uint64 = 9_522_300
	raceRSRounds        = 20
	raceRSShop   uint64 = 9_522_311
	raceRSUser   uint64 = 9_522_312
)

var (
	raceRSMarkedAt   = time.Date(2026, 12, 20, 3, 0, 0, 0, time.UTC)
	raceRSAcceptedAt = time.Date(2026, 12, 21, 3, 0, 0, 0, time.UTC)
)

func raceRSClean(t *testing.T, db *gorm.DB) {
	t.Helper()

	err := db.
		Exec(`DELETE FROM inventory_ongoing_returns WHERE order_id BETWEEN ? AND ?`, raceRSFirst, raceRSFirst+raceRSRounds+10).
		Error
	if err != nil {
		t.Fatalf("clean the race's returns: %v", err)
	}
}

// raceRSSeed commits `takes` takes of 3 Product A, each the order raceRSFirst + i's, and answers them and a rack.
func raceRSSeed(t *testing.T, takes int) (*san_race.Harness, []uint64, uint64) {
	t.Helper()

	h := san_race.New(t, returnLedgerTables...)
	raceRSClean(t, h.DB())
	t.Cleanup(func() { raceRSClean(t, h.DB()) })

	seedLedgers(t, h.DB(), int64(3*takes), raceProductA)

	out := make([]uint64, 0, takes)

	for i := range takes {
		res, err := raceService(h.DB()).OrderTransactionCreate(context.Background(),
			connect.NewRequest(&inventoryv1.OrderTransactionCreateRequest{
				TeamId: raceOwner, IdempotencyKey: fmt.Sprintf("key-race-rs-%d", i), WarehouseId: raceWarehouse,
				Lines: []*inventoryv1.OrderTransactionLine{{ProductId: raceProductA, Quantity: 3}},
			}))
		if err != nil {
			t.Fatalf("take %d: %v", i, err)
		}

		out = append(out, res.Msg.GetTransactionId())
	}

	var rack uint64

	err := h.DB().Raw(`SELECT id FROM placements WHERE warehouse_id = ? AND code = 'rak-a'`, raceWarehouse).Scan(&rack).Error
	if err != nil {
		t.Fatalf("the rack: %v", err)
	}

	return h, out, rack
}

func raceRSMark(db *gorm.DB, order, take uint64) error {
	return raceService(db).OrderStatusChanged(context.Background(), timestamppb.New(raceRSMarkedAt),
		&eventsv1.OrderStatusChanged{
			TeamId: raceOwner, OrderId: order, FromStatus: "shipped", ToStatus: "return", TimelineLogId: order,
			TakeTransactionId: take, ReturnWarehouseId: raceWarehouse, ShopId: raceRSShop, CreatedByUserId: raceRSUser,
		})
}

func raceRSAccept(db *gorm.DB, take, rack uint64) error {
	_, err := raceService(db).OrderTransactionReturn(context.Background(), connect.NewRequest(&inventoryv1.OrderTransactionReturnRequest{
		TeamId: raceWarehouse, SellingTeamId: raceOwner, TakeTransactionId: take,
		Lines: []*inventoryv1.OrderTransactionReturnLine{{
			ProductId: raceProductA, ReturnProductId: raceProductA, Sound: 2, Missing: 1,
			Placements: []*inventoryv1.OrderTransactionReturnPlacement{{PlacementId: rack, Quantity: 2}},
		}},
	}))

	return err
}

func raceRSAcceptEvent(db *gorm.DB, order uint64) error {
	return raceService(db).OrderReturnAccepted(context.Background(), timestamppb.New(raceRSAcceptedAt),
		&eventsv1.OrderReturnAccepted{
			TeamId: raceOwner, OrderId: order, WarehouseId: raceWarehouse, TimelineLogId: order + 1, CourierCharge: 9_000,
		})
}

// raceRSHolds is THE CHECK for one return: its figures summed over its rows — created 3 once, 2 back and 1 missing once,
// the courier's Rp 9.000 once (when `cod`), each mark once — and EVERY row named with the order's shop and creator.
func raceRSHolds(t *testing.T, db *gorm.DB, label string, take uint64, cod bool) {
	t.Helper()

	var got struct {
		Rows, Unnamed                               int64
		Created, Accepted, Missing                  int64
		CreatedMarks, AcceptedMarks, CancelledMarks int64
		Cod                                         float64
	}

	err := db.Raw(`
SELECT count(*) AS rows,
       count(*) FILTER (WHERE shop_id <> ? OR user_id <> ? OR team_id <> ?) AS unnamed,
       COALESCE(SUM(created_count), 0) AS created, COALESCE(SUM(accepted_count), 0) AS accepted,
       COALESCE(SUM(missing_count), 0) AS missing, COALESCE(SUM(created), 0) AS created_marks,
       COALESCE(SUM(accepted), 0) AS accepted_marks, COALESCE(SUM(cancelled), 0) AS cancelled_marks,
       COALESCE(SUM(cod_amount), 0) AS cod
FROM inventory_return_reports WHERE take_transaction_id = ?`, raceRSShop, raceRSUser, raceOwner, take).Scan(&got).Error
	if err != nil {
		t.Fatalf("%s: the report rows: %v", label, err)
	}

	wantCod := 0.0
	if cod {
		wantCod = 9_000
	}

	if got.Rows == 0 || got.Unnamed != 0 || got.Created != 3 || got.Accepted != 2 || got.Missing != 1 ||
		got.CreatedMarks != 1 || got.AcceptedMarks != 1 || got.CancelledMarks != 0 || got.Cod != wantCod {
		t.Fatalf("%s: take %d's rows sum to %+v — want created 3, accepted 2, missing 1, one mark each, COD %v, "+
			"every row named", label, take, got, wantCod)
	}
}

// THE PROOF, NOT THE LUCK — the mark and the accept, each order forced. Accept first: the accept holds the take's lock
// with its rows uncommitted; the mark must WAIT on the take, then see them and name them. Mark first: the mark holds the
// take's lock with its created rows and the order's row uncommitted; the accept must WAIT on the take, then read the
// order's shop and creator.
func TestInterleave_ReturnStock_TheMarkAndTheAcceptMeetOnTheTake(t *testing.T) {
	h, takes, rack := raceRSSeed(t, 2)

	for i, acceptFirst := range []bool{true, false} {
		order, take := raceRSFirst+uint64(i), takes[i]

		mark := func(tx *gorm.DB) error { return raceRSMark(tx, order, take) }
		accept := func(tx *gorm.DB) error { return raceRSAccept(tx, take, rack) }

		first, second := mark, accept
		label := "mark first"

		if acceptFirst {
			first, second = accept, mark
			label = "accept first"
		}

		const waits = "the second writer, on the same take"

		sched := h.Interleave(t,
			san_race.Do("A", "the first writer — the take's lock held, its rows uncommitted", first),
			san_race.Block("B", waits, second),
			san_race.Commit("A"),
			san_race.Commit("B"),
		)
		sched.Report(t)

		step := sched.Get(waits)
		if !step.Blocked || !step.Released || step.Err != nil {
			t.Fatalf("%s: the second did not wait on the take and land (blocked=%v released=%v err=%v)", label,
				step.Blocked, step.Released, step.Err)
		}

		raceRSHolds(t, h.DB(), label, take, false)
	}
}

// EVERY WRITER AT ONCE, AND EACH EVENT TWICE — as they can meet: the accept's event is published only after the accept
// committed, so it races the late mark, never the accept. Even rounds race the accept with the mark delivered twice,
// then the accept's event twice; odd rounds accept first, then race the accept's event with the mark twice. Every fact
// once, every row named, no error to NACK.
func TestRace_ReturnStock_EveryWriterAtOnce(t *testing.T) {
	h, takes, rack := raceRSSeed(t, raceRSRounds)

	race := func(round int, writers ...func() error) {
		res := h.Race(t, len(writers), func(i int) error { return writers[i]() })
		if res.Failed() > 0 {
			res.Report(t)
			t.Fatalf("round %d: %d of the %d writers failed", round, res.Failed(), len(writers))
		}
	}

	for round := range raceRSRounds {
		order, take := raceRSFirst+uint64(round), takes[round]

		accept := func() error { return raceRSAccept(h.DB(), take, rack) }
		event := func() error { return raceRSAcceptEvent(h.DB(), order) }
		mark := func() error { return raceRSMark(h.DB(), order, take) }

		if round%2 == 0 {
			race(round, accept, mark, mark)
			race(round, event, event)
		} else {
			err := accept()
			if err != nil {
				t.Fatalf("round %d: the accept: %v", round, err)
			}

			race(round, event, mark, mark)
		}

		raceRSHolds(t, h.DB(), fmt.Sprintf("round %d", round), take, true)
	}
}
