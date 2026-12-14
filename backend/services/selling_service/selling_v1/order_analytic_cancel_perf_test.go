//go:build perfaudit

// Performance audit (the audit-rpc-performance skill) for the order metrics' CANCEL fold now that an order's shop can be
// fixed in every status (an-orders-shop-is-fixed-and-counted-on-the-day, the owner's "C" of 2026-12-01): a cancel
// counts under the shop the order was in AT the cancel — its own timeline row, looked up, then the as-of shop
// (shopAsOf). Both lookups must stay index scans as the timeline grows.
//
//	go test -tags perfaudit -run TestPerf_OrderMetricFold_Cancel -v ./backend/services/selling_service/selling_v1/
package selling_v1_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

const (
	perfCancelOrders = 20_000
	// One cancelled order in ten has its shop fixed AFTER the cancel.
	perfCancelFixEvery = 10
	// Each measured pass folds this many cancels — new events, so every one claims and counts.
	perfCancelPass = 200
)

// seedCancelledDay copies one placed order of team 2 into perfCancelOrders orders placed on one Jakarta day, each with
// its placement row and its cancel row an hour later, and fixes every perfCancelFixEvery-th one's shop two hours after
// that (a note row and its change row). It answers the seeded orders' ids, oldest first.
func seedCancelledDay(t *testing.T, db *gorm.DB, template, from, to uint64, day time.Time) []uint64 {
	t.Helper()

	var cols []string

	err := db.Raw(`SELECT column_name FROM information_schema.columns
WHERE table_schema = current_schema() AND table_name = 'orders' AND column_name NOT IN ('id', 'idempotency_key', 'created_at')
ORDER BY ordinal_position`).Scan(&cols).Error
	if err != nil {
		t.Fatalf("orders' columns: %v", err)
	}

	list := strings.Join(cols, ", ")

	for _, step := range []struct {
		name string
		sql  string
		args []any
	}{
		{"orders", `INSERT INTO orders (` + list + `, idempotency_key, created_at)
SELECT ` + list + `, 'perf211-' || g, CAST(? AS timestamptz) + g * interval '1 second'
FROM orders, generate_series(1, ?) g WHERE orders.id = ?`, []any{day, perfCancelOrders, template}},
		{"placement rows", `INSERT INTO order_timeline_logs (order_id, status, note, "from", actor_id, created_at)
SELECT id, 'pending', '', 'selling', 7, created_at FROM orders WHERE idempotency_key LIKE 'perf211-%'`, nil},
		{"cancel rows", `INSERT INTO order_timeline_logs (order_id, status, note, "from", actor_id, created_at)
SELECT id, 'cancel', '', 'selling', 7, created_at + interval '1 hour'
FROM orders WHERE idempotency_key LIKE 'perf211-%'`, nil},
		{"cancelled orders", `UPDATE orders SET status = 'cancel' WHERE idempotency_key LIKE 'perf211-%'`, nil},
		{"fix notes", `INSERT INTO order_timeline_logs (order_id, status, note, "from", actor_id, created_at)
SELECT id, '', 'Toko: perf', 'selling', 7, created_at + interval '2 hours'
FROM orders WHERE idempotency_key LIKE 'perf211-%' AND id % ? = 0`, []any{perfCancelFixEvery}},
		{"fixes", `INSERT INTO order_shop_changes (order_id, team_id, from_shop_id, to_shop_id, timeline_log_id, actor_id, created_at)
SELECT l.order_id, 2, ?, ?, l.id, 7, l.created_at FROM order_timeline_logs l JOIN orders o ON o.id = l.order_id
WHERE o.idempotency_key LIKE 'perf211-%' AND l.status = '' AND l.note = 'Toko: perf'`, []any{from, to}},
		{"fixed orders", `UPDATE orders SET shop_id = ? WHERE idempotency_key LIKE 'perf211-%' AND id % ? = 0`,
			[]any{to, perfCancelFixEvery}},
		{"analyze", `ANALYZE orders, order_timeline_logs, order_shop_changes`, nil},
	} {
		err = db.Exec(step.sql, step.args...).Error
		if err != nil {
			t.Fatalf("seed %s: %v", step.name, err)
		}
	}

	ids := []uint64{}

	err = db.Raw(`SELECT id FROM orders WHERE idempotency_key LIKE 'perf211-%' ORDER BY id`).Scan(&ids).Error
	if err != nil {
		t.Fatalf("seeded ids: %v", err)
	}

	return ids
}

// The cancel fold at volume: each pass folds perfCancelPass new OrderCancelled events (a tenth of them on orders fixed
// after the cancel), timed per pass; the per-fold queries and their plans are reported.
func TestPerf_OrderMetricFold_Cancel(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	svc := newService(t, db)
	from := insertShop(t, db, 2, "Perf Wrong", "PF-W", "shopee")
	to := insertShop(t, db, 2, "Perf Right", "PF-R", "shopee")
	template := placeOrder(t, svc, 2, from)
	day := time.Date(2026, 10, 20, 1, 0, 0, 0, time.FixedZone("WIB", 7*60*60))

	ids := seedCancelledDay(t, db, template, from, to, day)
	if len(ids) != perfCancelOrders {
		t.Fatalf("seeded %d orders, want %d", len(ids), perfCancelOrders)
	}

	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{})
	fold := analytic.FoldHandler()
	cancelAt := day.Add(time.Hour)

	pass := func(batch []uint64) error {
		for _, id := range batch {
			err := fold(context.Background(), cancelledEvent(id, cancelAt))
			if err != nil {
				return err
			}
		}

		return nil
	}

	// Warm-up on the first batch, then five measured passes on the next five.
	err := pass(ids[:perfCancelPass])
	if err != nil {
		t.Fatalf("fold: %v", err)
	}

	walls := make([]time.Duration, 0, 5)

	for i := 1; i <= 5; i++ {
		probe.Reset()

		wall, _ := probe.Measure(func() { err = pass(ids[i*perfCancelPass : (i+1)*perfCancelPass]) })
		if err != nil {
			t.Fatalf("fold: %v", err)
		}

		walls = append(walls, wall)
	}

	t.Logf("cancel fold over %d cancelled orders (%d fixed after the cancel): %d folds per pass, MEDIAN wall %v, "+
		"queries in the last pass %d (%.1f per fold)",
		perfCancelOrders, perfCancelOrders/perfCancelFixEvery, perfCancelPass, san_perf.Median(walls), probe.Count(),
		float64(probe.Count())/perfCancelPass)

	probe.Report(t, "cancel fold")

	// The cancel's own reads, once each: the timeline row it was built from and the as-of shop. Only SELECTs are
	// EXPLAINed — the pass also records the claims and upserts, which EXPLAIN ANALYZE would execute, and the test
	// transaction's SAVEPOINT / RELEASE, which have no plan.
	cancelRowSeen, asOfSeen := false, false

	for _, q := range probe.Queries() {
		cancelRow := strings.Contains(q.SQL, "FROM order_timeline_logs") && strings.Contains(q.SQL, "'cancel'")
		asOf := strings.Contains(q.SQL, "FROM order_shop_changes")

		if (!cancelRow || cancelRowSeen) && (!asOf || asOfSeen) {
			continue
		}

		plan := san_perf.Explain(t, db, q.SQL)
		t.Logf("plan of %s:\n%s", strings.Join(strings.Fields(q.SQL), " "), plan)

		if cancelRow {
			cancelRowSeen = true

			if !strings.Contains(plan, "order_timeline_logs_order_idx") {
				t.Errorf("the cancel's timeline row is not read through order_timeline_logs_order_idx")
			}
		}

		if asOf {
			asOfSeen = true

			if !strings.Contains(plan, "order_shop_changes_order_idx") {
				t.Errorf("the as-of shop is not read through order_shop_changes_order_idx")
			}
		}
	}

	t.Logf("the cancel's timeline-row read seen %v, the as-of read seen %v", cancelRowSeen, asOfSeen)

	if !cancelRowSeen || !asOfSeen {
		t.Fatalf("the cancel fold read its timeline row %v and its as-of shop %v — want both (shopAtCancel)",
			cancelRowSeen, asOfSeen)
	}
}
