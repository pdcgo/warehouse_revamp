//go:build perfaudit

// Performance audit (the audit-rpc-performance skill) for the warehouse list's two filters of #576: the ship-by deadline's
// three windows (the-warehouse-list-filters-by-ship-by-deadline) and the Pengemasan / Dibatalkan date types
// (the-warehouse-lists-date-has-a-type-per-status), on OrderList and OrderStat as the WAREHOUSE reads them.
//
//	go test -tags perfaudit -run 'TestPerf_OrderList_ShipByDeadline|TestPerf_OrderList_DateEnteredPickedCancel' -v ./backend/services/selling_service/selling_v1/
package selling_v1_test

import (
	"strconv"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// The seed: 60 000 orders, about 51 400 of them shipping from ONE warehouse (perfDeadlineWarehouse) — a big building's
// whole book — over five selling teams, every status in turn (a third of them live: pending, processed, picked, packed).
// Each has a ship-by deadline spread over ten days around now, one in ten none.
const (
	perfDeadlineWarehouse uint64 = 900
	perfDeadlineOrders           = 60_000
)

var perfDeadlineStatuses = []string{
	"pending", "processed", "picked", "packed", "shipping", "shipped", "completed", "problem", "lost", "return",
	"return_completed", "cancel",
}

func perfDeadlineRows(n int, shopIDs []uint64, now time.Time) []selling_service_models.Order {
	rows := make([]selling_service_models.Order, 0, n)

	for i := range n {
		warehouse := perfDeadlineWarehouse
		if i%7 == 6 {
			warehouse = perfDeadlineWarehouse + 1
		}

		var deadline *time.Time
		if i%10 != 9 {
			at := now.Add(time.Duration(i%240-120) * time.Hour)
			deadline = &at
		}

		rows = append(rows, selling_service_models.Order{
			IdempotencyKey:           newOrderKey(),
			ID:                       uint64(1 + i),
			TeamID:                   uint64(2 + i%5),
			ShopID:                   shopIDs[i%len(shopIDs)],
			WarehouseID:              warehouse,
			Status:                   perfDeadlineStatuses[i%len(perfDeadlineStatuses)],
			Address:                  &selling_service_models.OrderAddress{CustomerName: "Budi"},
			PlatformShipmentDeadline: deadline,
			CreatedAt:                now.Add(-time.Duration(i%60) * 24 * time.Hour),
			UpdatedAt:                now,
		})
	}

	return rows
}

// perfMeasure times OrderList (a page of 20, its count) and OrderStat, five runs each, as the warehouse reads them, and
// EXPLAINs the first statement whose SQL holds `explainOn`.
func perfMeasure(
	t *testing.T,
	probe *san_perf.Probe,
	label string,
	list func() int,
	stat func(),
	explain func(sql string),
	explainOn string,
) {
	t.Helper()

	t.Logf("%s — rows matched: %d", label, list()) // warm-up

	for _, call := range []struct {
		name string
		fn   func()
	}{
		{"OrderList", func() { list() }},
		{"OrderStat", stat},
	} {
		if call.fn == nil {
			continue
		}

		name := label + " " + call.name
		walls := make([]time.Duration, 0, 5)

		for range 5 {
			probe.Reset()
			wall, dbTime := probe.Measure(call.fn)
			walls = append(walls, wall)
			t.Logf("%s wall=%v db=%v queries=%d", name, wall, dbTime, probe.Count())
		}

		t.Logf("%s MEDIAN wall %v", name, san_perf.Median(walls))
		probe.Report(t, name)

		for _, q := range probe.Queries() {
			if strings.Contains(q.SQL, explainOn) {
				explain(q.SQL)

				break
			}
		}
	}
}

func TestPerf_OrderList_ShipByDeadline(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

	shopIDs := make([]uint64, 0, 10)
	for i := range 10 {
		shopIDs = append(shopIDs, insertShop(t, db, uint64(2+i%5), "Toko "+strconv.Itoa(i), "TOKO-"+strconv.Itoa(i), "shopee"))
	}

	now := time.Now()
	san_perf.SeedRows(t, db, perfDeadlineRows(perfDeadlineOrders, shopIDs, now))

	svc := newService(t, db)
	ctx := t.Context()

	run := func(label string) {
		for _, window := range []sellingv1.OrderDeadlineWindow{
			sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_OVERDUE,
			sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_TODAY,
			sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_LATER,
		} {
			list := func() int {
				res, err := svc.OrderList(ctx, connect.NewRequest(&sellingv1.OrderListRequest{
					TeamId: perfDeadlineWarehouse,
					Filter: &sellingv1.OrderListFilter{ShipmentDeadline: window},
					Page:   &commonv1.CommonPagination{Page: 1, Limit: 20},
				}))
				if err != nil {
					t.Fatalf("OrderList: %v", err)
				}

				return int(res.Msg.GetPageInfo().GetTotalItems())
			}

			stat := func() {
				_, err := svc.OrderStat(ctx, connect.NewRequest(&sellingv1.OrderStatRequest{
					TeamId: perfDeadlineWarehouse,
					Filter: &sellingv1.OrderStatFilter{ShipmentDeadline: window},
				}))
				if err != nil {
					t.Fatalf("OrderStat: %v", err)
				}
			}

			perfMeasure(t, probe, label+" "+window.String(), list, stat,
				func(sql string) { t.Log(san_perf.Explain(t, db, sql)) }, "platform_shipment_deadline")
		}
	}

	// The same tab with no deadline — what the window adds to.
	baseList := func() int {
		res, err := svc.OrderList(ctx, connect.NewRequest(&sellingv1.OrderListRequest{
			TeamId: perfDeadlineWarehouse,
			Filter: &sellingv1.OrderListFilter{Status: sellingv1.OrderStatus_ORDER_STATUS_PROCESSED},
			Page:   &commonv1.CommonPagination{Page: 1, Limit: 20},
		}))
		if err != nil {
			t.Fatalf("OrderList: %v", err)
		}

		return int(res.Msg.GetPageInfo().GetTotalItems())
	}
	perfMeasure(t, probe, "no deadline, Pengambilan tab —", baseList, nil,
		func(sql string) { t.Log(san_perf.Explain(t, db, sql)) }, "count(*)")

	run("as built —")

	// THE CANDIDATE INDEX, built inside this test's transaction only (it rolls back): the audit proposes, it never
	// migrates. Partial on the live statuses, so it holds only the orders a window can match.
	err := db.Exec("CREATE INDEX tmp_orders_live_deadline ON orders (platform_shipment_deadline) " +
		"WHERE status IN ('pending', 'processed', 'picked', 'packed')").Error
	if err != nil {
		t.Fatalf("index: %v", err)
	}

	err = db.Exec("ANALYZE orders").Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	run("with a partial (platform_shipment_deadline) index —")
}

func TestPerf_OrderList_DateEnteredPickedCancel(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

	shopIDs := make([]uint64, 0, 10)
	for i := range 10 {
		shopIDs = append(shopIDs, insertShop(t, db, uint64(2+i%5), "Toko "+strconv.Itoa(i), "TOKO-"+strconv.Itoa(i), "shopee"))
	}

	now := time.Now()
	orders := perfDeadlineRows(perfDeadlineOrders, shopIDs, now)
	san_perf.SeedRows(t, db, orders)

	// A year of timeline: each placed on its own day, processed the next, picked two hours later; one in twelve cancelled
	// the day after — about 190 000 rows.
	start := time.Date(2025, time.November, 1, 9, 0, 0, 0, time.UTC)
	logs := make([]selling_service_models.OrderTimelineLog, 0, 3*len(orders)+len(orders)/12)

	for i, o := range orders {
		placed := start.Add(time.Duration(i%365) * 24 * time.Hour)

		logs = append(logs,
			selling_service_models.OrderTimelineLog{OrderID: o.ID, Status: "pending", From: "selling", CreatedAt: placed},
			selling_service_models.OrderTimelineLog{OrderID: o.ID, Status: "processed", From: "warehouse", CreatedAt: placed.Add(24 * time.Hour)},
			selling_service_models.OrderTimelineLog{OrderID: o.ID, Status: "picked", From: "warehouse", CreatedAt: placed.Add(26 * time.Hour)},
		)

		if o.Status == "cancel" {
			logs = append(logs,
				selling_service_models.OrderTimelineLog{OrderID: o.ID, Status: "cancel", From: "selling", CreatedAt: placed.Add(48 * time.Hour)},
			)
		}
	}

	san_perf.SeedRows(t, db, logs)

	svc := newService(t, db)
	ctx := t.Context()

	from := time.Date(2026, time.March, 1, 0, 0, 0, 0, time.UTC)

	run := func(label string) {
		for _, field := range []sellingv1.OrderDateField{
			sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_PICKED,
			sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_CANCEL,
		} {
			window := &sellingv1.OrderListFilter{
				DateField:       field,
				CreatedFromUnix: from.Unix(),
				CreatedToUnix:   from.Add(7*24*time.Hour - time.Second).Unix(),
			}

			list := func() int {
				res, err := svc.OrderList(ctx, connect.NewRequest(&sellingv1.OrderListRequest{
					TeamId: perfDeadlineWarehouse, Filter: window, Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
				}))
				if err != nil {
					t.Fatalf("OrderList: %v", err)
				}

				return int(res.Msg.GetPageInfo().GetTotalItems())
			}

			stat := func() {
				_, err := svc.OrderStat(ctx, connect.NewRequest(&sellingv1.OrderStatRequest{
					TeamId: perfDeadlineWarehouse,
					Filter: &sellingv1.OrderStatFilter{
						DateField: window.DateField, CreatedFromUnix: window.CreatedFromUnix, CreatedToUnix: window.CreatedToUnix,
					},
				}))
				if err != nil {
					t.Fatalf("OrderStat: %v", err)
				}
			}

			perfMeasure(t, probe, label+" one week, "+field.String(), list, stat,
				func(sql string) { t.Log(san_perf.Explain(t, db, sql)) }, "order_timeline_logs tl WHERE tl.status")
		}
	}

	run("as built, 00067's (status, created_at) —")

	// THE TABLE BEFORE 00067 — the index OrderList.md finding 5 proposed for every status date, which #579 shipped —
	// dropped inside this test's transaction only (it rolls back): what the two new types read without it.
	err := db.Exec("DROP INDEX order_timeline_logs_status_created_idx").Error
	if err != nil {
		t.Fatalf("drop the index: %v", err)
	}

	err = db.Exec("ANALYZE order_timeline_logs").Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	run("without the index (before 00067) —")

	// 00067's index back: the as-built side timed again, warm — the first pass after the seed pays for touching its rows.
	err = db.Exec("CREATE INDEX order_timeline_logs_status_created_idx ON order_timeline_logs (status, created_at)").Error
	if err != nil {
		t.Fatalf("the index back: %v", err)
	}

	err = db.Exec("ANALYZE order_timeline_logs").Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	run("as built again —")
}
