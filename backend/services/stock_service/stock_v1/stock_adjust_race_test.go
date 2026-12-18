//go:build raceaudit

package stock_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
)

// Ten units on the shelf and eight people each writing off or moving all ten: one wins, seven are told 0 are left.
func TestRace_StockAdjust_OneShelfOneWinner(t *testing.T) {
	h := raceHarness(t)
	svc := raceService(h.DB())
	a, b := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02")
	placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement {
		return []*stockv1.Placement{slot(i, 4, a), slot(i, 6, a), slot(j, 5, a)}
	})

	res := h.Race(t, 8, func(i int) error {
		var err error

		switch i % 3 {
		case 0:
			_, err = adjust(svc, isBroken, a, units(701, 10))
		case 1:
			_, err = adjust(svc, isLost, a, units(701, 10))
		case 2:
			_, err = move(svc, a, b, &stockv1.RackMoveItem{SkuId: 701, Good: 10})
		}

		return err
	})
	res.Report(t)

	for _, o := range res.Outcomes {
		if o.Err != nil && connect.CodeOf(o.Err) != connect.CodeFailedPrecondition {
			t.Fatalf("a loser must be refused, not broken: %v", o.Err)
		}
	}

	if res.Count(san_race.None) != 1 {
		t.Fatalf("%d winners", res.Count(san_race.None))
	}

	wantBalanced(t, h.DB())
}

// Two people find the same three lost units at once: the loss closes once, and what they both claim is all on the shelf.
func TestRace_StockAdjust_OneLossClosesOnce(t *testing.T) {
	h := raceHarness(t)
	svc := raceService(h.DB())
	a := mustRack(t, svc, warehouse, "A-01")
	placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement {
		return []*stockv1.Placement{slot(i, 7, a), lost(i, 3), slot(j, 5, a)}
	})

	res := h.Race(t, 4, func(int) error {
		_, err := adjust(svc, isFound, a, units(701, 3))
		return err
	})
	res.Report(t)

	if res.Failed() != 0 {
		t.Fatalf("%d failed", res.Failed())
	}

	wantStatement(t, h.DB(), 701, 19, 0, 0)
	wantBalanced(t, h.DB())
}

// Everything at once on two racks, the two SKUs named in opposite orders, beside moves and placements: no deadlock.
func TestRace_StockAdjust_OppositeOrdersMovesAndPlacements(t *testing.T) {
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

	for _, r := range []string{"N-1", "N-2", "N-3"} {
		tx := mustRestock(t, svc, r)
		mustArrive(t, svc, tx)

		items := detail(t, svc, warehouse, tx).GetItems()
		boxes = append(boxes, box{tx, items[0].GetId(), items[1].GetId()})
	}

	res := h.Race(t, 15, func(i int) error {
		var err error

		switch i % 5 {
		case 0:
			_, err = adjust(svc, isBroken, a, units(701, 1), units(702, 1))
		case 1:
			_, err = adjust(svc, isLost, a, units(702, 1), units(701, 1))
		case 2:
			_, err = adjust(svc, isFound, b, units(702, 2), units(701, 2))
		case 3:
			_, err = move(svc, b, a, &stockv1.RackMoveItem{SkuId: 702, Good: 1}, &stockv1.RackMoveItem{SkuId: 701, Good: 1})
		case 4:
			x := boxes[i/5]
			_, err = svc.RestockPlace(as(staff), connect.NewRequest(&stockv1.RestockPlaceRequest{
				WarehouseId: warehouse, TxId: x.tx, Placements: onBoth(x.i, x.j),
			}))
		}

		return err
	})
	res.Report(t)

	if res.Failed() != 0 {
		t.Fatalf("%d failed", res.Failed())
	}

	wantBalanced(t, h.DB())
}
