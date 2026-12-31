//go:build perfaudit

// Performance check for the forced mark (Paksa Dikemas — a-warehouse-may-force-an-order-to-picked-without-scanning, its
// 🔄 *Stored as a mark*): the WRITE (OrderStatusChange with `forced`, one more column on its one multi-row timeline
// INSERT) and the READ (the order's timeline, OrderDetail's preload, which now carries `forced`).
//
//	go test -tags perfaudit -run 'TestPerf_OrderStatusChange_Forced|TestPerf_OrderDetail_Timeline' -v ./backend/services/selling_service/selling_v1/
package selling_v1_test

import (
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// THE WRITE: the same seed (50 000 orders), batches of 20 and 200 processed orders moved to packed — plain (the scan's
// move, as before) and forced (Paksa Dikemas). The statements are the same four; the forced batch only sets a boolean on
// the rows its one INSERT writes.
func TestPerf_OrderStatusChange_Forced(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	rows := seedOrders(t, db)

	var processed []uint64

	for _, r := range rows {
		if r.Status == "processed" && r.WarehouseID == 900 {
			processed = append(processed, r.ID)
		}
	}

	svc := newService(t, db)
	ctx := t.Context()

	take := func(n int) []uint64 {
		if len(processed) < n {
			t.Fatalf("only %d processed orders left, want %d", len(processed), n)
		}

		ids := processed[:n]
		processed = processed[n:]

		return ids
	}

	move := func(ids []uint64, forced bool) {
		res, err := svc.OrderStatusChange(ctx, connect.NewRequest(&sellingv1.OrderStatusChangeRequest{
			TeamId: 900, OrderIds: ids, To: sellingv1.OrderStatus_ORDER_STATUS_PACKED, Forced: forced,
		}))
		if err != nil {
			t.Fatalf("OrderStatusChange: %v", err)
		}

		for _, r := range res.Msg.GetResults() {
			if !r.GetMoved() {
				t.Fatalf("order %d refused: %s", r.GetOrderId(), r.GetRefusedReason())
			}
		}
	}

	move(take(5), false) // warm-up
	move(take(5), true)

	// Plain and forced alternate rep by rep on the same seed, so neither pass gets the warmer cache. 20 is a station
	// afternoon's typical Ubah Langkah; 100 what the seed's processed orders still allow after it.
	for _, batch := range []int{20, 100} {
		walls := map[bool][]time.Duration{}
		queries := map[bool]int{}

		for range 3 {
			for _, forced := range []bool{false, true} {
				ids := take(batch)

				probe.Reset()

				wall, _ := probe.Measure(func() { move(ids, forced) })

				walls[forced] = append(walls[forced], wall)
				queries[forced] = probe.Count()
			}
		}

		for _, forced := range []bool{false, true} {
			t.Logf("batch=%d forced=%v MEDIAN wall %v, queries %d", batch, forced, san_perf.Median(walls[forced]), queries[forced])
		}
	}
}

// PAST THE CONFIRM: a batch of pending orders packed in one go against the same batch already confirmed — two statements
// more (the confirm's UPDATE and its history rows), whatever the batch size.
func TestPerf_OrderStatusChange_PastTheConfirm(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	rows := seedOrders(t, db)

	byStatus := map[string][]uint64{}

	for _, r := range rows {
		if r.WarehouseID == 900 {
			byStatus[r.Status] = append(byStatus[r.Status], r.ID)
		}
	}

	svc := newService(t, db)

	move := func(from string, n int) {
		ids := byStatus[from][:n]
		byStatus[from] = byStatus[from][n:]

		res, err := svc.OrderStatusChange(t.Context(), connect.NewRequest(&sellingv1.OrderStatusChangeRequest{
			TeamId: 900, OrderIds: ids, To: sellingv1.OrderStatus_ORDER_STATUS_PACKED,
		}))
		if err != nil {
			t.Fatalf("OrderStatusChange from %s: %v", from, err)
		}

		for _, r := range res.Msg.GetResults() {
			if !r.GetMoved() {
				t.Fatalf("order %d refused: %s", r.GetOrderId(), r.GetRefusedReason())
			}
		}
	}

	move("processed", 5) // warm-up
	move("pending", 5)

	for _, batch := range []int{20, 100} {
		for _, from := range []string{"processed", "pending"} {
			walls := make([]time.Duration, 0, 3)

			for range 3 {
				probe.Reset()

				wall, _ := probe.Measure(func() { move(from, batch) })
				walls = append(walls, wall)
			}

			t.Logf("batch=%d from %s: MEDIAN wall %v, queries %d", batch, from, san_perf.Median(walls), probe.Count())
		}
	}
}

// THE READ: the order's timeline as the order page reads it (OrderDetail — the order, its lines, its address, its
// timeline rows by order_timeline_logs_order_idx), on 50 000 orders with ~5 timeline rows each. BEFORE is the table
// without `forced` (the column dropped inside this test's transaction, rolled back with it); AFTER is with it.
func TestPerf_OrderDetail_Timeline(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	orders := seedOrders(t, db)
	san_perf.SeedRows(t, db, perfTimelineRows(orders))

	err := db.Exec(`ANALYZE order_timeline_logs`).Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	svc := newService(t, db)
	ctx := t.Context()

	// Twenty orders across the seed, read from their warehouse's side.
	var ids []uint64

	for i := 0; i < len(orders) && len(ids) < 20; i += len(orders) / 20 {
		if orders[i].WarehouseID == 900 {
			ids = append(ids, orders[i].ID)
		}
	}

	read := func() {
		for _, id := range ids {
			_, err := svc.OrderDetail(ctx, connect.NewRequest(&sellingv1.OrderDetailRequest{TeamId: 900, OrderId: id}))
			if err != nil {
				t.Fatalf("OrderDetail(%d): %v", id, err)
			}
		}
	}

	measure := func(label string) {
		read() // warm-up

		walls := make([]time.Duration, 0, 7)

		for range 7 {
			probe.Reset()

			wall, _ := probe.Measure(read)
			walls = append(walls, wall)
		}

		t.Logf("%s: %d reads, MEDIAN wall %v, queries per read %d", label, len(ids), san_perf.Median(walls), probe.Count()/len(ids))
	}

	measure("AFTER (with forced)")

	// The timeline's own statement, EXPLAINed (only the SELECT it asserts on — never a SAVEPOINT).
	probe.Reset()

	_, err = svc.OrderDetail(ctx, connect.NewRequest(&sellingv1.OrderDetailRequest{TeamId: 900, OrderId: ids[0]}))
	if err != nil {
		t.Fatalf("OrderDetail: %v", err)
	}

	for _, q := range probe.Queries() {
		if strings.Contains(q.SQL, "order_timeline_logs") {
			t.Log(san_perf.Explain(t, db, q.SQL))
		}
	}

	err = db.Exec(`ALTER TABLE order_timeline_logs DROP COLUMN forced`).Error
	if err != nil {
		t.Fatalf("drop forced for the BEFORE pass: %v", err)
	}

	// pgx cached the timeline's SELECT * with the column: its first run after the drop fails ("cached plan must not
	// change result type") and pgx drops that cache entry. Run it once inside a savepoint, so the test's transaction —
	// and the drop before the savepoint — survives the failure.
	err = db.Exec(`SAVEPOINT perf_before`).Error
	if err != nil {
		t.Fatalf("savepoint: %v", err)
	}

	_, err = svc.OrderDetail(ctx, connect.NewRequest(&sellingv1.OrderDetailRequest{TeamId: 900, OrderId: ids[0]}))
	if err != nil {
		err = db.Exec(`ROLLBACK TO SAVEPOINT perf_before`).Error
	} else {
		err = db.Exec(`RELEASE SAVEPOINT perf_before`).Error
	}
	if err != nil {
		t.Fatalf("end the savepoint: %v", err)
	}

	measure("BEFORE (no forced column)")
}
