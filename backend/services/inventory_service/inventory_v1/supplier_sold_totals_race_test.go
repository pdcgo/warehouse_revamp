//go:build raceaudit

// Concurrency audit for the supplier's running sold totals (inventory 00066, inventory_ledgers/sold_totals.go —
// a-supplier-keeps-running-sold-totals): the take and every rollback upsert the totals as their stock transaction's
// last statement, and a rollback that removes a key's newest order re-reads *Pesanan terakhir* in a statement of its
// own, after the upsert holds the key's row. Two claims:
//
//   - takes and rollbacks of one key at once count each order once and lose none, and never deadlock;
//   - a rollback committing while another waits on the key's row is seen by the waiter's re-read (a re-read inside the
//     upsert would read the snapshot the waiter took BEFORE it, and bring the rolled-back order back as the last).
//
// Build-tagged so it never runs beside the rolling-back tests: san_race COMMITS.
//
//	go test -tags raceaudit -p 1 -count=1 -run 'TestRace_SoldTotals|TestInterleave_SoldTotals' -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

const (
	sstRaceSupplier uint64 = 91
	sstRaceStore    uint64 = 911
	sstRaceProduct  uint64 = 8100 // + the round
)

var sstRaceBase = time.Date(2026, 11, 10, 10, 0, 0, 0, sgJakarta)

func sstRaceAt(day int, minutes int) context.Context {
	return inventory_ledgers.WithNow(context.Background(), sstRaceBase.AddDate(0, 0, day).Add(time.Duration(minutes)*time.Minute))
}

// sstRaceSeed commits one product's batches of the race supplier and store, OLDEST FIRST, each on a rack of its own with
// the same units — so a take of a batch's units draws that batch and that rack (oldest batch first, fewest units first),
// and its rollback locks only them.
func sstRaceSeed(t *testing.T, db *gorm.DB, product uint64, counts ...int64) {
	t.Helper()

	var restockTx uint64

	err := db.Raw(`INSERT INTO inventory_transactions (warehouse_id, team_id, tx_type) VALUES (?, ?, 'restock') RETURNING id`,
		raceWarehouse, raceOwner).Scan(&restockTx).Error
	if err != nil {
		t.Fatalf("seed transaction: %v", err)
	}

	for i, n := range counts {
		var rack uint64

		code := fmt.Sprintf("sst-%d-%d", product, i)

		err = db.Raw(`INSERT INTO placements (warehouse_id, code, name) VALUES (?, ?, ?) RETURNING id`, raceWarehouse, code, code).
			Scan(&rack).Error
		if err != nil {
			t.Fatalf("seed rack: %v", err)
		}

		err = db.Exec(`
			INSERT INTO batches (warehouse_id, team_id, product_id, transaction_id, price_unit, stock_count, stock_valuation,
			                     init_stock_count, init_stock_valuation, supplier_id, supplier_channel_id)
			VALUES (?, ?, ?, ?, 1000, ?, ?, ?, ?, ?, ?)`,
			raceWarehouse, raceOwner, product, restockTx, n, float64(n)*1000, n, float64(n)*1000, sstRaceSupplier, sstRaceStore).Error
		if err != nil {
			t.Fatalf("seed batch: %v", err)
		}

		err = db.Exec(`INSERT INTO product_placements (team_id, warehouse_id, product_id, placement_id, stock_count) VALUES (?, ?, ?, ?, ?)`,
			raceOwner, raceWarehouse, product, rack, n).Error
		if err != nil {
			t.Fatalf("seed rack row: %v", err)
		}
	}
}

func sstRaceService(db *gorm.DB, products ...uint64) *inventory_v1.Service {
	facts := fakeFacts{}
	for _, p := range products {
		facts[p] = inventory_v1.ProductFact{TeamID: raceOwner}
	}

	return inventory_v1.NewService(db, nil, nil, nil, nil, facts, nil, nil, nil, nil)
}

func sstRaceTake(ctx context.Context, svc *inventory_v1.Service, key string, product uint64, qty int64) (uint64, error) {
	res, err := svc.OrderTransactionCreate(ctx, connect.NewRequest(&inventoryv1.OrderTransactionCreateRequest{
		TeamId: raceOwner, IdempotencyKey: key, WarehouseId: raceWarehouse,
		Lines: []*inventoryv1.OrderTransactionLine{{ProductId: product, Quantity: qty}},
	}))
	if err != nil {
		return 0, err
	}

	return res.Msg.GetTransactionId(), nil
}

func sstRaceRelease(ctx context.Context, svc *inventory_v1.Service, key string) error {
	res, err := svc.OrderTransactionRelease(ctx, connect.NewRequest(&inventoryv1.OrderTransactionReleaseRequest{
		TeamId: raceOwner, IdempotencyKey: key,
	}))
	if err != nil {
		return err
	}

	if !res.Msg.GetReleased() {
		return fmt.Errorf("release %s: nothing released", key)
	}

	return nil
}

// ⚠ TAKE × ROLLBACK × TAKE ON ONE KEY. Per round a fresh product of the race supplier: two older takes X and Y, each
// the only take of its own batch and rack (so their rollbacks lock nothing in common), then at once: take A, the
// rollback of X, the rollback of Y (the key's newest order — it re-reads) and take B, A and B timed BEFORE X and Y
// (they started earlier and committed later). On some rounds every caller has a day of its own (so nothing meets on a
// change-report row and the two rollbacks meet first on the totals row), on the others they share the clock. After
// every round the totals equal the old netting at every grain — nothing counted twice, nothing lost — with no
// deadlock and no failure.
func TestRace_SoldTotals_TakeRollbackTakeOnOneKey(t *testing.T) {
	h := san_race.New(t, ledgerTables...)

	const rounds = 12

	products := make([]uint64, 0, rounds)
	for r := range rounds {
		products = append(products, sstRaceProduct+uint64(r))
	}

	svc := sstRaceService(h.DB(), products...)

	for r, product := range products {
		sstRaceSeed(t, h.DB(), product, 1, 1, 50)

		ownDays := r%2 == 0
		at := func(day, minutes int) context.Context {
			if !ownDays {
				return context.Background()
			}

			return sstRaceAt(day, minutes)
		}

		_, err := sstRaceTake(at(1, 0), svc, fmt.Sprintf("sst-race-%d-x", r), product, 1)
		if err == nil {
			_, err = sstRaceTake(at(2, 0), svc, fmt.Sprintf("sst-race-%d-y", r), product, 1)
		}

		if err != nil {
			t.Fatalf("round %d: the older takes: %v", r, err)
		}

		res := h.Race(t, 4, func(i int) error {
			switch i {
			case 0:
				_, err := sstRaceTake(at(0, 0), svc, fmt.Sprintf("sst-race-%d-a", r), product, 2)

				return err
			case 1:
				return sstRaceRelease(at(4, 0), svc, fmt.Sprintf("sst-race-%d-x", r))
			case 2:
				return sstRaceRelease(at(5, 0), svc, fmt.Sprintf("sst-race-%d-y", r))
			}

			_, err := sstRaceTake(at(0, 30), svc, fmt.Sprintf("sst-race-%d-b", r), product, 2)

			return err
		})
		if r == 0 {
			res.Report(t)
		}

		if res.Count(san_race.Deadlock) != 0 || res.Failed() != 0 {
			res.Report(t)
			t.Fatalf("round %d: %d deadlocked, %d failed", r, res.Count(san_race.Deadlock), res.Failed())
		}

		sstCompareGrains(t, h.DB(), []uint64{sstRaceSupplier})

		var row struct {
			SoldUnits int64
			Orders    int64
		}

		h.DB().Raw(`SELECT sold_units, orders FROM inventory_supplier_sold_totals WHERE supplier_id = ? AND product_id = ?`,
			sstRaceSupplier, product).Scan(&row)

		if row.SoldUnits != 4 || row.Orders != 2 {
			t.Fatalf("round %d: the key holds %d units of %d orders, want A's and B's: 4 of 2", r, row.SoldUnits, row.Orders)
		}
	}

	t.Logf("%d rounds (%d on a day each, %d on one clock): every grain equal to the old netting after each, 0 deadlocks",
		rounds, (rounds+1)/2, rounds/2)
}

// sstPause parks one stock transaction right after its totals re-read — still holding the key's row — until released.
type sstPause struct {
	at      time.Time
	paused  chan struct{}
	release chan struct{}
	once    sync.Once
}

var (
	sstPauseOnce sync.Once
	sstPausing   atomic.Pointer[sstPause]
)

func sstInstallPause(t *testing.T, db *gorm.DB) {
	t.Helper()

	var err error

	sstPauseOnce.Do(func() {
		err = db.Callback().Raw().After("gorm:raw").Register("sst:pause_after_reread", func(tx *gorm.DB) {
			p := sstPausing.Load()
			if p == nil || tx.Error != nil || !strings.Contains(tx.Statement.SQL.String(), "UPDATE inventory_supplier_sold_totals") {
				return
			}

			report := inventory_ledgers.ReportOf(tx)
			if report == nil || !report.Now().Equal(p.at) {
				return
			}

			p.once.Do(func() {
				close(p.paused)
				<-p.release
			})
		})
	})
	if err != nil {
		t.Fatalf("install the pause: %v", err)
	}
}

// ⚠ A ROLLBACK COMMITTING BEFORE THE RE-READ IS SEEN. One key, three standing orders, each the only take of its own
// batch and rack: T3 (day 1), T2 (day 2), T1 (day 3, the last order). R1 rolls back T1 and is PARKED after its re-read
// (*Pesanan terakhir* = T2's day 2), holding the key's totals row. R2 rolls back T2 on another day: it locks nothing R1
// holds and waits on the key's row — proved by pg_stat_activity, not by a sleep. R1 commits; R2's upsert returns its
// own take's time as the last order, so it re-reads — in a NEW statement, which sees R1's rollback — and the last
// order is T3's day 1. A re-read inside R2's upsert would read the snapshot R2 took before R1 committed: T1 standing,
// the last order back on the rolled-back day 3.
func TestInterleave_SoldTotals_ARollbackCommittingBeforeTheRereadIsSeen(t *testing.T) {
	h := san_race.New(t, ledgerTables...)
	db := h.DB()

	sstInstallPause(t, db)

	product := sstRaceProduct + 99
	svc := sstRaceService(db, product)

	sstRaceSeed(t, db, product, 1, 1, 1)

	for i, key := range []string{"sst-il-t3", "sst-il-t2", "sst-il-t1"} {
		_, err := sstRaceTake(sstRaceAt(1+i, 0), svc, key, product, 1)
		if err != nil {
			t.Fatalf("take %s: %v", key, err)
		}
	}

	r1At := sstRaceBase.AddDate(0, 0, 10)
	pause := &sstPause{at: r1At, paused: make(chan struct{}), release: make(chan struct{})}
	sstPausing.Store(pause)

	released := false
	defer func() {
		sstPausing.Store(nil)

		if !released {
			close(pause.release)
		}
	}()

	r1 := make(chan error, 1)

	go func() { r1 <- sstRaceRelease(inventory_ledgers.WithNow(context.Background(), r1At), svc, "sst-il-t1") }()

	select {
	case <-pause.paused:
	case err := <-r1:
		t.Fatalf("R1 ended before its re-read paused it: %v", err)
	case <-time.After(30 * time.Second):
		t.Fatal("R1 never reached its re-read")
	}

	r2 := make(chan error, 1)

	go func() { r2 <- sstRaceRelease(sstRaceAt(11, 0), svc, "sst-il-t2") }()

	waiting := false

	for deadline := time.Now().Add(20 * time.Second); time.Now().Before(deadline); time.Sleep(50 * time.Millisecond) {
		var n int64

		db.Raw(`SELECT COUNT(*) FROM pg_stat_activity
			WHERE datname = current_database() AND wait_event_type = 'Lock'
			  AND query LIKE '%INSERT INTO inventory_supplier_sold_totals%'`).Scan(&n)
		if n == 1 {
			waiting = true

			break
		}

		select {
		case err := <-r2:
			t.Fatalf("R2 ended without waiting on the key's row: %v", err)
		default:
		}
	}

	if !waiting {
		t.Fatal("R2 never waited on the key's totals row — it met R1 on another lock first, or passed it")
	}

	close(pause.release)

	released = true

	err := <-r1
	if err != nil {
		t.Fatalf("R1: %v", err)
	}

	err = <-r2
	if err != nil {
		t.Fatalf("R2: %v", err)
	}

	var row struct {
		SoldUnits   int64
		Orders      int64
		LastOrderAt *time.Time
	}

	db.Raw(`SELECT sold_units, orders, last_order_at FROM inventory_supplier_sold_totals WHERE supplier_id = ? AND product_id = ?`,
		sstRaceSupplier, product).Scan(&row)

	want := sstRaceBase.AddDate(0, 0, 1)
	if row.SoldUnits != 1 || row.Orders != 1 || row.LastOrderAt == nil || !row.LastOrderAt.Equal(want) {
		t.Fatalf("after both rollbacks: %d units, %d orders, last order %v — want T3's: 1, 1, %v", row.SoldUnits, row.Orders,
			row.LastOrderAt, want)
	}

	sstCompareGrains(t, db, []uint64{sstRaceSupplier})

	t.Logf("R2 waited on the key's row while R1 held it, re-read after R1 committed: last order %v (T3), 1 unit, 1 order",
		row.LastOrderAt.In(sgJakarta))
}
