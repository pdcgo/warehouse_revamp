//go:build perfaudit

// THE TAKE AND THE ROLLBACK, BEFORE AND AFTER THE SUPPLIER'S RUNNING SOLD TOTALS (inventory 00066,
// inventory_ledgers/sold_totals.go — a-supplier-keeps-running-sold-totals: "saving an order +1–2 ms, a cancel
// +2–2.5 ms", the measure-only probe's figures). Committed, one process, one seed, the writer switched off and on by
// the perfaudit-only inventory_ledgers.SetSoldTotals: four phases — off, on, on, off — each 200 one-line takes + 60
// twenty-line takes (the twenty products over 3 suppliers × 2 stores), then every twenty-line take rolled back newest
// first (each the last order of its 20 keys — the re-read runs) and 170 of the one-line takes newest first (each the
// last order of its key). The on phases leave 31 one-line takes standing; the off phases release theirs untimed, so the
// totals stay the ledger's. Behind a year of daily change rows and 200 000 totals rows of 3 001 suppliers (the index
// the upsert walks). Then the HOT note: how many of the totals' and the batches' updates were HOT.
//
// It DELETEs from the shared ledger tables before and after: run it alone (-p 1).
//
//	go test -tags perfaudit -p 1 -count=1 -timeout 20m -run 'TestPerf_SoldTotals_TakeAndRollback_Committed' -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"fmt"
	"slices"
	"sort"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

func sstStats(walls []time.Duration) string {
	sorted := slices.Clone(walls)
	slices.Sort(sorted)

	return fmt.Sprintf("n=%d p50=%v p95=%v min=%v max=%v", len(sorted), sorted[len(sorted)/2], sorted[len(sorted)*95/100],
		sorted[0], sorted[len(sorted)-1])
}

type sstHot struct {
	Upd    int64
	HotUpd int64
}

// sstHotOf reads a table's committed update counts — after the backends' pending stats are flushed (idle > 10 s).
func sstHotOf(t *testing.T, db *gorm.DB, tables ...string) map[string]sstHot {
	t.Helper()

	time.Sleep(11 * time.Second)

	out := map[string]sstHot{}

	for _, table := range tables {
		var h sstHot

		db.Exec(`SELECT pg_stat_clear_snapshot()`)
		db.Raw(`SELECT COALESCE(n_tup_upd, 0) AS upd, COALESCE(n_tup_hot_upd, 0) AS hot_upd FROM pg_stat_user_tables WHERE relname = ?`,
			table).Scan(&h)

		out[table] = h
	}

	return out
}

func TestPerf_SoldTotals_TakeAndRollback_Committed(t *testing.T) {
	db := san_testdb.Pool(t)

	clean := func() {
		for _, table := range takeLatencyTables {
			var exists bool

			db.Raw(`SELECT to_regclass(?) IS NOT NULL`, table).Scan(&exists)
			if !exists {
				continue
			}

			err := db.Exec("DELETE FROM " + table).Error
			if err != nil {
				t.Fatalf("clean %s: %v", table, err)
			}
		}
	}

	clean()
	t.Cleanup(clean)
	t.Cleanup(func() { inventory_ledgers.SetSoldTotals(true) })

	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	for _, table := range takeLatencyTables {
		err := quiet.Exec("VACUUM ANALYZE " + table).Error
		if err != nil {
			t.Fatalf("vacuum %s: %v", table, err)
		}
	}

	perfLedgerBackground(t, db)
	perfChangesBackground(t, db)

	svc := inventory_v1.NewService(db, nil, nil, nil, (&sentEvents{}).send, perfFacts(20), nil, nil, nil, nil)
	racks := []uint64{newRack(t, svc, otWarehouse, "sst-a"), newRack(t, svc, otWarehouse, "sst-b"), newRack(t, svc, otWarehouse, "sst-c")}
	perfStock(t, db, otWarehouse, 20, 10, 100, racks)

	for _, sql := range []string{
		`UPDATE batches SET supplier_id = 500 + (product_id - 900001) % 3, supplier_channel_id = 5000 + (product_id - 900001) % 2
		 WHERE product_id BETWEEN 900001 AND 900020`,
		// The background totals: 200 000 keys of 3 001 suppliers (1 000…4 000 — none of the probe's 500…502, whose rows
		// are compared with the ledger at the end; the background's batches name no supplier).
		`INSERT INTO inventory_supplier_sold_totals (supplier_id, store_id, product_id, warehouse_id, sold_units, orders,
		     orders_store, orders_supplier, last_order_at)
		 SELECT 1000 + g % 3001, g % 4, 100000 + g, 1 + g % 20, 50, 10, 3, 1, NOW() - g * INTERVAL '1 minute'
		 FROM generate_series(1, 200000) g`,
		"ANALYZE batches",
		"ANALYZE inventory_supplier_sold_totals",
	} {
		err := quiet.Exec(sql).Error
		if err != nil {
			t.Fatalf("committed probe seed: %v", err)
		}
	}

	hotBefore := sstHotOf(t, db, "inventory_supplier_sold_totals", "batches")

	type phaseResult struct {
		mode                     string
		take1, take20, rb20, rb1 []time.Duration
	}

	var results []phaseResult

	for phase, on := range []bool{false, true, true, false} {
		mode := map[bool]string{false: "BEFORE", true: "AFTER"}[on]
		inventory_ledgers.SetSoldTotals(on)

		r := phaseResult{mode: mode}

		takeOf := func(size, n int) string { return fmt.Sprintf("sst:%d:%d:%d", phase, size, n) }

		for _, run := range []struct{ size, takes int }{{1, 200}, {20, 60}} {
			lines := make([]*inventoryv1.OrderTransactionLine, 0, run.size)
			for _, product := range perfProducts(run.size) {
				lines = append(lines, line(product, 1))
			}

			for n := 0; n <= run.takes; n++ {
				begin := time.Now()

				_, err := svc.OrderTransactionCreate(ctxUser(8), connect.NewRequest(&inventoryv1.OrderTransactionCreateRequest{
					TeamId: otMelati, IdempotencyKey: takeOf(run.size, n), WarehouseId: otWarehouse, Lines: lines,
				}))
				if err != nil {
					t.Fatalf("phase %d take lines=%d #%d: %v", phase, run.size, n, err)
				}

				if n == 0 {
					continue // warm-up
				}

				if run.size == 1 {
					r.take1 = append(r.take1, time.Since(begin))
				} else {
					r.take20 = append(r.take20, time.Since(begin))
				}
			}
		}

		release := func(key string) time.Duration {
			begin := time.Now()

			res, err := svc.OrderTransactionRelease(ctxUser(8), connect.NewRequest(&inventoryv1.OrderTransactionReleaseRequest{
				TeamId: otMelati, IdempotencyKey: key,
			}))
			if err != nil || !res.Msg.GetReleased() {
				t.Fatalf("phase %d release %s: %v", phase, key, err)
			}

			return time.Since(begin)
		}

		for n := 60; n >= 0; n-- {
			wall := release(takeOf(20, n))
			if n > 0 {
				r.rb20 = append(r.rb20, wall)
			}
		}

		for n := 200; n >= 31; n-- {
			r.rb1 = append(r.rb1, release(takeOf(1, n)))
		}

		if !on {
			for n := 30; n >= 0; n-- {
				release(takeOf(1, n))
			}
		}

		results = append(results, r)

		t.Logf("SST COMMITTED phase %d %s TAKE lines=1 %s", phase, mode, sstStats(r.take1))
		t.Logf("SST COMMITTED phase %d %s TAKE lines=20 %s", phase, mode, sstStats(r.take20))
		t.Logf("SST COMMITTED phase %d %s ROLLBACK lines=20 %s", phase, mode, sstStats(r.rb20))
		t.Logf("SST COMMITTED phase %d %s ROLLBACK lines=1 %s", phase, mode, sstStats(r.rb1))
	}

	inventory_ledgers.SetSoldTotals(true)

	hotAfter := sstHotOf(t, db, "inventory_supplier_sold_totals", "batches")

	for _, table := range []string{"inventory_supplier_sold_totals", "batches"} {
		b, a := hotBefore[table], hotAfter[table]
		t.Logf("SST HOT %s: %d updates, %d HOT", table, a.Upd-b.Upd, a.HotUpd-b.HotUpd)
	}

	// The writer's totals for the probe's keys equal the ledger's — the on phases' 31 standing takes per phase, the off
	// phases' takes all rolled back with the writer off.
	sstCompareGrains(t, quiet, []uint64{500, 501, 502})

	var standing struct {
		Orders int64
		Sold   int64
	}

	quiet.Raw(`SELECT orders, sold_units AS sold FROM inventory_supplier_sold_totals
		WHERE supplier_id = 500 AND store_id = 5000 AND product_id = 900001 AND warehouse_id = ?`, otWarehouse).Scan(&standing)

	t.Logf("SST EQUAL committed writer vs ledger, every grain (product 1's key: %d standing orders, %d sold)", standing.Orders, standing.Sold)

	sort.SliceStable(results, func(i, j int) bool { return results[i].mode < results[j].mode })

	for _, r := range results {
		t.Logf("SST SUMMARY %s take1 %s | take20 %s | rb20 %s | rb1 %s", r.mode, sstStats(r.take1), sstStats(r.take20),
			sstStats(r.rb20), sstStats(r.rb1))
	}
}
