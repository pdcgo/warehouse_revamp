//go:build perfaudit

// Performance audit for StockAdjust's RECOUNT (the audit-rpc-performance skill) — a shortfall taken oldest first across
// two batches, written off and owed, and (backlog #226) its `lost` register rows and the Lost stock fold — against the
// ledgers' and the stock count's background volume (50 000 batches, 50 000 problem rows, half of them open losses).
//
//	go test -tags perfaudit -p 1 -run TestPerf_StockAdjust -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"fmt"
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// THE RECOUNT SHORT: each run a fresh product whose first rack holds 200 (its 1st and 3rd batch of 100), recounted to
// 50 — 150 short, taken oldest first: all of batch 1 and half of batch 2, so the take spans two batches.
func TestPerf_StockAdjustRecountShort(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	perfLedgerBackground(t, db)
	perfOpnameBackground(t, db)

	svc := inventory_v1.NewService(db, &recordingPoster{}, nil, nil, (&sentEvents{}).send, perfFacts(20), nil, nil, nil, nil)
	racks := []uint64{newRack(t, svc, otWarehouse, "perf-1"), newRack(t, svc, otWarehouse, "perf-2")}
	perfStock(t, db, otWarehouse, 20, 3, 100, racks)

	products := perfProducts(6)

	perfRun(t, db, probe, "StockAdjust recount short", 1, func(run int) error {
		res, err := svc.StockAdjust(opAdmin(opBudi), connect.NewRequest(&inventoryv1.StockAdjustRequest{
			WarehouseId: otWarehouse, ProductId: products[run], Place: &inventoryv1.StockAdjustRequest_RackId{RackId: racks[0]},
			ReasonType: inventoryv1.StockAdjustReason_STOCK_ADJUST_REASON_RECOUNT, OnHand: 50, Reason: "perf recount",
		}))
		if err != nil {
			return err
		}

		if d := res.Msg.GetMovement().GetDelta(); d != -150 {
			return fmt.Errorf("run %d moved %d, want -150", run, d)
		}

		return nil
	})
}
