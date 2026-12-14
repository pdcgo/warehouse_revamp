//go:build perfaudit

package inventory_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// PLACEMENT HISTORY READ WITH TWO KINDS (backlog #158): the warehouse product page's Placement History asked StockHistory
// for MOVE alone (the BEFORE read) and now asks the put-aways and the moves, `kinds` RECEIVE + MOVE (the AFTER read) —
// still ONE request. Both on TestPerf_StockHistory_AProductsBatches's seed (perfProductHistory: 5 000 rack rows of
// takes, 100 moves = 200 legs, the restock's receipt, 20 price corrections, against 250 000 rack rows of other
// products), in one process, old → new → new → old, page 1 of 50 as the page reads it.
func TestPerf_StockHistory_PlacementKinds(t *testing.T) {
	svc, db, probe, product := perfProductHistory(t)

	read := func(filter *inventoryv1.StockHistoryFilter) func(int) error {
		return func(int) error {
			_, callErr := svc.StockHistory(ctxUser(8), connect.NewRequest(&inventoryv1.StockHistoryRequest{
				WarehouseId: otWarehouse,
				Filter:      filter,
				Page:        &commonv1.CommonPagination{Page: 1, Limit: 50},
			}))

			return callErr
		}
	}

	before := read(&inventoryv1.StockHistoryFilter{ProductId: product, Kind: inventoryv1.MovementKind_MOVEMENT_KIND_MOVE})
	after := read(&inventoryv1.StockHistoryFilter{ProductId: product, Kinds: []inventoryv1.MovementKind{
		inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE,
		inventoryv1.MovementKind_MOVEMENT_KIND_MOVE,
	}})

	perfRun(t, db, probe, "StockHistory (product, moves) BEFORE", 1, before)
	perfRun(t, db, probe, "StockHistory (product, put-aways + moves) AFTER", 1, after)
	perfRun(t, db, probe, "StockHistory (product, put-aways + moves) AFTER again", 1, after)
	perfRun(t, db, probe, "StockHistory (product, moves) BEFORE again", 1, before)
}
