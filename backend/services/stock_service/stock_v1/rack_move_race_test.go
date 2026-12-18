//go:build raceaudit

package stock_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
)

// Every stock table, children first.
func raceHarness(t *testing.T) *san_race.Harness {
	return san_race.New(t,
		"stock_adjustment_items", "stock_slot_move_items", "stock_slot_moves", "stock_sku_lost_slots", "stock_sku_broken_slots",
		"stock_sku_slots", "stock_adjustments", "stock_sku_statements", "stock_transaction_items", "stock_transaction_status_logs", "stock_transactions", "stock_racks",
	)
}

func raceService(db *gorm.DB) *stock_v1.Service {
	return stock_v1.NewService(
		db,
		fakeProducts{701: seller, 702: seller},
		fakeTeams{warehouse: true},
		fakeAccounts{1: {Name: "Kas", Active: true}},
		fakeStores{},
	)
}

// total is every good unit on every rack.
func total(t *testing.T, db *gorm.DB) (units int64) {
	t.Helper()

	err := db.Raw(`SELECT COALESCE(SUM(count), 0) FROM stock_sku_slots`).Scan(&units).Error
	if err != nil {
		t.Fatal(err)
	}

	return units
}

// Ten units on the shelf, eight people each moving all ten: one wins, seven are told 0 are left, and ten units exist.
func TestRace_RackMove_OneShelfOneWinner(t *testing.T) {
	h := raceHarness(t)
	svc := raceService(h.DB())
	a, b := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02")
	placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement {
		return []*stockv1.Placement{slot(i, 4, a), slot(i, 6, a), slot(j, 5, a)}
	})

	res := h.Race(t, 8, func(int) error {
		_, err := move(svc, a, b, &stockv1.RackMoveItem{SkuId: 701, Good: 10})
		return err
	})
	res.Report(t)

	for _, o := range res.Outcomes {
		if o.Err != nil && connect.CodeOf(o.Err) != connect.CodeFailedPrecondition {
			t.Fatalf("a loser must be refused, not broken: %v", o.Err)
		}
	}

	if res.Count(san_race.None) != 1 || total(t, h.DB()) != 15 {
		t.Fatalf("%d winners, %d units", res.Count(san_race.None), total(t, h.DB()))
	}

	if got := goodOn(t, h.DB(), b, 701); len(got) != 2 || got[0].Count+got[1].Count != 10 {
		t.Fatalf("B-02: %+v", got)
	}
}

// Both directions at once, naming the two SKUs in opposite orders, while more restocks are put away on the same racks:
// the pattern that deadlocks when locks follow the request's order.
func TestRace_RackMove_OppositeDirectionsAndPlacements(t *testing.T) {
	h := raceHarness(t)
	svc := raceService(h.DB())
	a, b := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02")
	onBoth := func(i, j uint64) []*stockv1.Placement {
		return []*stockv1.Placement{slot(i, 5, a), slot(i, 5, b), slot(j, 2, a), slot(j, 3, b)}
	}

	for _, r := range []string{"R-1", "R-2", "R-3", "R-4"} {
		placed(t, svc, r, onBoth)
	}

	type box struct{ tx, i, j uint64 }

	boxes := []box{}

	for _, r := range []string{"N-1", "N-2", "N-3", "N-4"} {
		tx := mustRestock(t, svc, r)
		mustArrive(t, svc, tx)

		items := detail(t, svc, warehouse, tx).GetItems()
		boxes = append(boxes, box{tx, items[0].GetId(), items[1].GetId()})
	}

	res := h.Race(t, 12, func(i int) error {
		switch i % 3 {
		case 0:
			_, err := move(svc, a, b, &stockv1.RackMoveItem{SkuId: 701, Good: 1}, &stockv1.RackMoveItem{SkuId: 702, Good: 1})
			return err
		case 1:
			_, err := move(svc, b, a, &stockv1.RackMoveItem{SkuId: 702, Good: 1}, &stockv1.RackMoveItem{SkuId: 701, Good: 1})
			return err
		}

		x := boxes[i/3]
		_, err := svc.RestockPlace(as(staff), connect.NewRequest(&stockv1.RestockPlaceRequest{
			WarehouseId: warehouse, TxId: x.tx, Placements: onBoth(x.i, x.j),
		}))

		return err
	})
	res.Report(t)

	if res.Failed() != 0 || total(t, h.DB()) != 8*15 {
		t.Fatalf("%d failed, %d units of %d", res.Failed(), total(t, h.DB()), 8*15)
	}
}

// The proof behind the race: while A's move is open, B's move of the same SKU WAITS, and then reads what A left.
func TestInterleave_RackMove_TheSecondMoveWaitsAndReReads(t *testing.T) {
	h := raceHarness(t)
	svc := raceService(h.DB())
	a, b := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02")
	placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement { return []*stockv1.Placement{slot(i, 10, a), slot(j, 5, a)} })

	moveTen := func(tx *gorm.DB) error {
		_, err := move(raceService(tx), a, b, &stockv1.RackMoveItem{SkuId: 701, Good: 10})
		return err
	}

	sched := h.Interleave(t,
		san_race.Do("A", "A moves the ten", moveTen),
		san_race.Block("B", "B moves the same ten", func(tx *gorm.DB) error {
			err := moveTen(tx)
			if connect.CodeOf(err) != connect.CodeFailedPrecondition {
				return errors.Join(errors.New("B was not refused"), err)
			}

			return nil
		}),
		san_race.Commit("A"),
		san_race.Rollback("B"),
	)
	sched.Report(t)

	if !sched.Get("B moves the same ten").Blocked {
		t.Fatal("B did not wait for A")
	}

	for _, s := range sched.Steps {
		if s.Err != nil {
			t.Fatalf("%s: %v", s.Name, s.Err)
		}
	}

	if got := goodOn(t, h.DB(), b, 701); len(got) != 1 || got[0].Count != 10 {
		t.Fatalf("B-02: %+v", got)
	}
}
