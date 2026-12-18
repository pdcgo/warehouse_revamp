//go:build perfaudit

package stock_v1_test

import (
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
)

// seedRacks: 1.000 racks, 2.000 SKUs, 1.000 restocks and 100.000 good slots (half of them emptied, as orders and moves leave them), plus
// 250 SKUs piled on the first rack. Returns the first two racks and a restock of 100 slots.
func seedRacks(t *testing.T, db *gorm.DB, svc *stock_v1.Service) (from, to, txID uint64) {
	t.Helper()

	item := detail(t, svc, warehouse, mustRestock(t, svc, "R-PERF")).GetItems()[0].GetId()

	racks := make([]m.Rack, 1000)
	for i := range racks {
		racks[i] = m.Rack{WarehouseID: warehouse, Name: fmt.Sprintf("R-%04d", i)}
	}

	san_perf.SeedRows(t, db, racks)

	if err := db.Order("id").Find(&racks).Error; err != nil {
		t.Fatal(err)
	}

	stmts := []m.SkuStatement{}
	for sku := uint64(10_000); sku < 12_000; sku++ {
		stmts = append(stmts, m.SkuStatement{SkuID: sku, WarehouseID: warehouse})
	}

	san_perf.SeedRows(t, db, stmts)

	trxs := make([]m.Transaction, 1000)
	for i := range trxs {
		trxs[i] = m.Transaction{Type: m.TypeRestock, TeamID: seller, WarehouseID: warehouse, Receipt: fmt.Sprintf("S-%d", i)}
	}

	san_perf.SeedRows(t, db, trxs)

	if err := db.Where("receipt LIKE 'S-%'").Order("id").Find(&trxs).Error; err != nil {
		t.Fatal(err)
	}

	logs := make([]m.TransactionStatusLog, 0, len(trxs))
	for _, trx := range trxs {
		logs = append(logs, m.TransactionStatusLog{TxID: trx.ID, Status: m.StatusApproved, CreatedBy: staff})
	}

	san_perf.SeedRows(t, db, logs)

	slots := []m.SkuSlot{}
	at := time.Now().Add(-1000 * time.Hour)
	add := func(rack, sku, count uint64) {
		slots = append(slots, m.SkuSlot{
			Count: count, SkuID: sku, SupplierID: 1, TxID: trxs[len(slots)%1000].ID, TxItemID: item, WarehouseID: warehouse, RackID: rack,
			TeamID: seller, UnitPrice: 1, CreatedAt: at.Add(time.Duration(len(slots)) * time.Second),
		})
	}

	for i := range uint64(100_000) {
		add(racks[i%1000].ID, 10_000+(i*7)%2000, (i%2)*5)
	}

	for i := range uint64(1000) {
		add(racks[0].ID, 10_000+i%250, 50)
	}

	san_perf.SeedRows(t, db, slots)

	return racks[0].ID, racks[1].ID, trxs[7].ID
}

func measure(t *testing.T, name string, probe *san_perf.Probe, call func() error) {
	t.Helper()

	walls := []time.Duration{}

	for i := range 6 {
		probe.Reset()

		var err error

		wall, dbTime := probe.Measure(func() { err = call() })
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}

		if i > 0 { // the first call is the warm-up
			walls = append(walls, wall)
			t.Logf("%s wall=%v db=%v queries=%d", name, wall, dbTime, probe.Count())
		}
	}

	t.Logf("%s median wall %v", name, san_perf.Median(walls))
	probe.Report(t, name)
}

func TestPerf_RackMoveAndStockList(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	owners := fakeProducts{}
	for id := uint64(10_000); id < 12_000; id++ {
		owners[id] = seller
	}

	owners[701], owners[702] = seller, seller
	svc := stock_v1.NewService(db, owners, fakeTeams{warehouse: true}, fakeAccounts{1: {Active: true}}, fakeStores{})
	from, to, txID := seedRacks(t, db, svc)

	list := func(rack, sku uint64, limit uint32) func() error {
		return func() error {
			_, err := svc.RackStockList(as(staff), connect.NewRequest(&stockv1.RackStockListRequest{
				WarehouseId: warehouse, RackId: rack, SkuId: sku, Page: &commonv1.CommonPagination{Page: 1, Limit: limit},
			}))
			return err
		}
	}

	measure(t, "RackStockList rack/20", probe, list(from, 0, 20))
	measure(t, "RackStockList rack/200", probe, list(from, 0, 200))
	measure(t, "RackStockList sku/200", probe, list(0, 10_007, 200))
	san_perf.Explain(t, db, probe.Queries()[0].SQL)

	for _, n := range []int{1, 200} {
		items := []*stockv1.RackMoveItem{}
		for i := range n {
			items = append(items, &stockv1.RackMoveItem{SkuId: 10_000 + uint64(i), Good: 2})
		}

		measure(t, fmt.Sprintf("RackMove %d SKUs", n), probe, func() error {
			_, err := move(svc, from, to, items...)
			return err
		})
	}

	// Ordered as a person does it: goods are broken and lost, then found again.
	for _, kind := range []stockv1.AdjustmentType{isBroken, isLost, isFound} {
		for _, n := range []int{1, 200} {
			items := []*stockv1.StockAdjustItem{}
			for i := range n {
				items = append(items, units(10_000+uint64(i), 2))
			}

			measure(t, fmt.Sprintf("StockAdjust %v %d SKUs", kind, n), probe, func() error {
				_, err := adjust(svc, kind, from, items...)
				return err
			})
		}
	}

	// The calls above wrote these tables; unanalyzed, the planner reads them as empty and picks plans production never would.
	if err := db.Exec("ANALYZE stock_sku_slots, stock_sku_broken_slots, stock_sku_lost_slots, stock_slot_moves, stock_slot_move_items, stock_adjustments, stock_adjustment_items").Error; err != nil {
		t.Fatal(err)
	}

	// The first rack again, now with the moves and adjustments above on it: 1.100 placed slots, thousands of events.
	measure(t, "RackDetail", probe, func() error {
		_, err := rackDetail(svc, warehouse, from)
		return err
	})
	measure(t, "RackArrivalList", probe, func() error {
		_, err := svc.RackArrivalList(as(staff), connect.NewRequest(&stockv1.RackArrivalListRequest{
			WarehouseId: warehouse, RackId: from, SkuId: 10_000, Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
		}))
		return err
	})

	for _, page := range []uint32{1, 50} {
		measure(t, fmt.Sprintf("RackHistoryList page %d", page), probe, func() error {
			got, err := history(svc, warehouse, from, stockv1.RackHistoryGroup_RACK_HISTORY_GROUP_UNSPECIFIED, page, 20)
			if err == nil {
				t.Logf("%d events", got.GetPageInfo().GetTotalItems())
			}

			return err
		})
	}

	san_perf.Explain(t, db, probe.Queries()[1].SQL)

	measure(t, "RestockDetail", probe, func() error {
		_, err := svc.RestockDetail(as(staff), connect.NewRequest(&stockv1.RestockDetailRequest{TeamId: warehouse, TxId: txID}))
		return err
	})
}
