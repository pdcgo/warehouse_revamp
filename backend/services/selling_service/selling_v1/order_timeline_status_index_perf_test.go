//go:build perfaudit

// Performance audit for selling 00067 — `order_timeline_logs (status, created_at)`, the index OrderList.md finding 5
// proposed for the status-date windows (backlog #579, the owner's A of 2026-12-31: "It also measures the cost on status
// changes, using the 100-order batch move. If that cost is small, it ships").
//
// ONE seed — #576's 60 000 orders (perfDeadlineRows: 51 400 shipping from warehouse 900, five selling teams, every status
// in turn) with a year of timeline behind them, 160 000 rows — and every case timed in ONE process with the index and
// without it. The migration built it; the test drops it inside its own transaction (which rolls back) and builds it
// again, so both sides read and write the same rows.
//
//	go test -tags perfaudit -count=1 -p 1 -timeout 30m -run 'TestPerf_OrderTimelineStatusIndex' -v ./backend/services/selling_service/selling_v1/
package selling_v1_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sort"
	"strconv"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// timelineStatusIndex is 00067's index.
const timelineStatusIndex = "order_timeline_logs_status_created_idx"

// timelineIndexSeed is the probe's seed and the index's state inside the test's transaction.
type timelineIndexSeed struct {
	db     *gorm.DB
	probe  *san_perf.Probe
	svc    *selling_v1.Service
	shops  []uint64
	orders []selling_service_models.Order
	logs   int
	on     bool
}

// seedTimelineIndex seeds 60 000 orders as #576 did (perfDeadlineRows), each with its own marketplace ref, and their
// timeline: placed on its own day of a year (from 2025-11-01), confirmed the next day — or cancelled, for a cancelled
// order — and, for an order past `processed`, one more row into its own status two hours after the confirm. Every
// status date has rows in every week: `processed` 50 000, each of the six others 5 000; 160 000 rows in all.
func seedTimelineIndex(t *testing.T) *timelineIndexSeed {
	t.Helper()

	db, probe := san_perf.Wrap(san_testdb.DB(t))

	// The migration's index is there before anything is timed — the AFTER side is 00067 itself, not a copy.
	var indexDef string

	err := db.
		Raw(`SELECT indexdef FROM pg_indexes WHERE tablename = 'order_timeline_logs' AND indexname = ?`, timelineStatusIndex).
		Scan(&indexDef).
		Error
	if err != nil {
		t.Fatalf("read the index: %v", err)
	}

	if !strings.Contains(indexDef, "(status, created_at)") {
		t.Fatalf("00067's index is missing or changed: %q", indexDef)
	}

	shops := make([]uint64, 0, 10)
	for i := range 10 {
		shops = append(shops, insertShop(t, db, uint64(2+i%5), "Toko "+strconv.Itoa(i), "TOKO-"+strconv.Itoa(i), "shopee"))
	}

	orders := perfDeadlineRows(perfDeadlineOrders, shops, time.Now())
	for i := range orders {
		orders[i].OrderExternalRefID = fmt.Sprintf("26%012X", i)
	}

	san_perf.SeedRows(t, db, orders)

	start := time.Date(2025, time.November, 1, 9, 0, 0, 0, time.UTC)
	logs := make([]selling_service_models.OrderTimelineLog, 0, 160_000)

	for i, o := range orders {
		placed := start.Add(time.Duration(i%365) * 24 * time.Hour)

		logs = append(logs, selling_service_models.OrderTimelineLog{
			OrderID: o.ID, Status: "pending", From: "selling", CreatedAt: placed,
		})

		switch o.Status {
		case "pending":
		case "cancel":
			logs = append(logs, selling_service_models.OrderTimelineLog{
				OrderID: o.ID, Status: "cancel", From: "selling", CreatedAt: placed.Add(24 * time.Hour),
			})
		default:
			logs = append(logs, selling_service_models.OrderTimelineLog{
				OrderID: o.ID, Status: "processed", From: "warehouse", CreatedAt: placed.Add(24 * time.Hour),
			})

			if o.Status != "processed" {
				logs = append(logs, selling_service_models.OrderTimelineLog{
					OrderID: o.ID, Status: o.Status, From: "warehouse", CreatedAt: placed.Add(26 * time.Hour),
				})
			}
		}
	}

	san_perf.SeedRows(t, db, logs)

	t.Logf("seed: orders=%d order_timeline_logs=%d", len(orders), len(logs))

	return &timelineIndexSeed{
		db: db, probe: probe, svc: newService(t, db), shops: shops, orders: orders, logs: len(logs), on: true,
	}
}

// set builds the index or drops it inside the test's transaction and re-ANALYZEs the table, so the planner sees it as
// it is with the migration or without it.
func (s *timelineIndexSeed) set(t *testing.T, on bool) {
	t.Helper()

	if s.on == on {
		return
	}

	statement := "DROP INDEX " + timelineStatusIndex
	if on {
		statement = "CREATE INDEX " + timelineStatusIndex + " ON order_timeline_logs (status, created_at)"
	}

	for _, sql := range []string{statement, "ANALYZE order_timeline_logs"} {
		err := s.db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	s.on = on
}

// arm names a side of the comparison.
func arm(on bool) string {
	if on {
		return "WITH 00067"
	}

	return "WITHOUT"
}

// timelinePaths names the timeline's access paths a plan takes.
func timelinePaths(plan string) string {
	var paths []string

	for _, path := range []string{
		"Seq Scan on order_timeline_logs",
		timelineStatusIndex,
		"order_timeline_logs_order_idx",
		"order_timeline_logs_pkey",
	} {
		if strings.Contains(plan, path) {
			paths = append(paths, path)
		}
	}

	return strings.Join(paths, " + ")
}

// timelinePlanSummary is one line on a plan: which of the timeline's access paths it takes, and its execution time.
func timelinePlanSummary(plan string) string {
	took := ""

	for _, line := range strings.Split(plan, "\n") {
		if strings.Contains(line, "Execution Time") {
			took = strings.TrimSpace(line)
		}
	}

	return timelinePaths(plan) + " · " + took
}

// timedRuns runs fn once to warm it, then `runs` times, and returns every run's wall and the last run's query count.
func timedRuns(probe *san_perf.Probe, runs int, fn func()) ([]time.Duration, int) {
	fn()

	walls := make([]time.Duration, 0, runs)
	queries := 0

	for range runs {
		probe.Reset()

		wall, _ := probe.Measure(fn)
		walls = append(walls, wall)
		queries = probe.Count()
	}

	return walls, queries
}

// change is "+x.x %" from before to after.
func change(before, after time.Duration) string {
	if before == 0 {
		return "n/a"
	}

	return fmt.Sprintf("%+.1f %%", 100*(float64(after)-float64(before))/float64(before))
}

// THE READS the index is for: OrderList (a page of 20 and its count) and OrderStat over one week of each of the seven
// status dates, as the warehouse that ships most of the book (900) and as a selling team (2). Without the index, then
// with it; the window's statement EXPLAINed on each side.
func TestPerf_OrderTimelineStatusIndex_Reads(t *testing.T) {
	s := seedTimelineIndex(t)
	ctx := t.Context()

	from := time.Date(2026, time.March, 1, 0, 0, 0, 0, time.UTC)
	to := from.Add(7*24*time.Hour - time.Second)

	fields := []sellingv1.OrderDateField{
		sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_PROCESSED,
		sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_PICKED,
		sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_PACKED,
		sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_SHIPPING,
		sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_COMPLETED,
		sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_RETURN,
		sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_CANCEL,
	}

	scopes := []struct {
		name string
		team uint64
	}{
		{"warehouse 900", perfDeadlineWarehouse},
		{"seller team 2", 2},
	}

	type cell struct {
		scope string
		field sellingv1.OrderDateField
		rpc   string
	}

	walls := map[cell]map[bool][]time.Duration{}
	matched := map[cell]int{}

	pass := func(on bool) {
		s.set(t, on)

		for _, scope := range scopes {
			for _, field := range fields {
				list := func() int {
					res, err := s.svc.OrderList(ctx, connect.NewRequest(&sellingv1.OrderListRequest{
						TeamId: scope.team,
						Filter: &sellingv1.OrderListFilter{DateField: field, CreatedFromUnix: from.Unix(), CreatedToUnix: to.Unix()},
						Page:   &commonv1.CommonPagination{Page: 1, Limit: 20},
					}))
					if err != nil {
						t.Fatalf("OrderList: %v", err)
					}

					return int(res.Msg.GetPageInfo().GetTotalItems())
				}

				stat := func() {
					_, err := s.svc.OrderStat(ctx, connect.NewRequest(&sellingv1.OrderStatRequest{
						TeamId: scope.team,
						Filter: &sellingv1.OrderStatFilter{DateField: field, CreatedFromUnix: from.Unix(), CreatedToUnix: to.Unix()},
					}))
					if err != nil {
						t.Fatalf("OrderStat: %v", err)
					}
				}

				for _, call := range []struct {
					rpc string
					fn  func()
				}{
					{"OrderList", func() { matched[cell{scope.name, field, "OrderList"}] = list() }},
					{"OrderStat", stat},
				} {
					c := cell{scope.name, field, call.rpc}

					runs, queries := timedRuns(s.probe, 5, call.fn)
					if walls[c] == nil {
						walls[c] = map[bool][]time.Duration{}
					}

					first := len(walls[c][on]) == 0
					walls[c][on] = append(walls[c][on], runs...)

					// A side's first pass EXPLAINs the window's statement; the plan is the side's, not the pass's.
					plan := "(explained on the side's first pass)"

					for _, q := range s.probe.Queries() {
						if first && strings.Contains(q.SQL, "order_timeline_logs tl WHERE tl.status") {
							plan = timelinePlanSummary(san_perf.Explain(t, s.db, q.SQL))

							break
						}
					}

					t.Logf("%s · %s · %s · %s: MEDIAN %v, %d queries · plan: %s",
						arm(on), scope.name, field, call.rpc, san_perf.Median(runs), queries, plan)
				}
			}
		}
	}

	// Without · with · with · without: the first pass after the seed pays for touching its rows, and the host drifts
	// between passes — each side gets an early and a late pass.
	pass(false)
	pass(true)
	pass(true)
	pass(false)

	var table strings.Builder

	table.WriteString("\n| scope | status date | orders matched | OrderList without → with | OrderStat without → with |\n")
	table.WriteString("| --- | --- | --- | --- | --- |\n")

	for _, scope := range scopes {
		for _, field := range fields {
			list := walls[cell{scope.name, field, "OrderList"}]
			stat := walls[cell{scope.name, field, "OrderStat"}]

			fmt.Fprintf(&table, "| %s | %s | %d | %.1f → %.1f ms | %.1f → %.1f ms |\n", scope.name,
				strings.TrimPrefix(field.String(), "ORDER_DATE_FIELD_"), matched[cell{scope.name, field, "OrderList"}],
				ms(san_perf.Median(list[false])), ms(san_perf.Median(list[true])),
				ms(san_perf.Median(stat[false])), ms(san_perf.Median(stat[true])))
		}
	}

	t.Log(table.String())
}

// ms is a duration in milliseconds.
func ms(d time.Duration) float64 {
	return float64(d) / float64(time.Millisecond)
}

// THE TABLE'S OTHER READS — none of them asked for this index, so the question is only whether a plan moved onto it and
// got slower: the list without a window (status_at, per row by order_id), the order page (its timeline by order_id),
// the sale events' day of cancels (status + a day — a read the index also serves), the order metrics' day re-fold
// (teamMovesSQL: eleven statuses over a day, joined to the team's orders), the financial report's HPP over a month and
// a year (the same move rule) and the cancel fold's row lookup (cancelLogSQL). Each without the index, then with it;
// every SELECT on the timeline it sent EXPLAINed on both sides.
func TestPerf_OrderTimelineStatusIndex_OtherReads(t *testing.T) {
	s := seedTimelineIndex(t)
	ctx := t.Context()
	analytic := selling_v1.NewAnalytic(s.db, fakeTeamTypes{})

	var details []uint64

	for i := 0; i < len(s.orders) && len(details) < 20; i += len(s.orders) / 20 {
		details = append(details, s.orders[i].ID)
	}

	var cancelled uint64

	for _, o := range s.orders {
		if o.Status == "cancel" {
			cancelled = o.ID

			break
		}
	}

	reads := []struct {
		name string
		fn   func()
	}{
		{"OrderList, warehouse 900, no window (status_at)", func() {
			_, err := s.svc.OrderList(ctx, connect.NewRequest(&sellingv1.OrderListRequest{
				TeamId: perfDeadlineWarehouse, Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
			}))
			if err != nil {
				t.Fatalf("OrderList: %v", err)
			}
		}},
		{"OrderList, warehouse 900, the processed tab (status_at)", func() {
			_, err := s.svc.OrderList(ctx, connect.NewRequest(&sellingv1.OrderListRequest{
				TeamId: perfDeadlineWarehouse,
				Filter: &sellingv1.OrderListFilter{Status: sellingv1.OrderStatus_ORDER_STATUS_PROCESSED},
				Page:   &commonv1.CommonPagination{Page: 1, Limit: 20},
			}))
			if err != nil {
				t.Fatalf("OrderList: %v", err)
			}
		}},
		{"OrderDetail × 20", func() {
			for _, id := range details {
				order := s.orders[id-1]

				_, err := s.svc.OrderDetail(ctx, connect.NewRequest(&sellingv1.OrderDetailRequest{TeamId: order.TeamID, OrderId: id}))
				if err != nil {
					t.Fatalf("OrderDetail(%d): %v", id, err)
				}
			}
		}},
		{"OrderSaleEventsOn, one day", func() {
			_, err := selling_v1.OrderSaleEventsOn(s.db, "2026-03-02")
			if err != nil {
				t.Fatalf("OrderSaleEventsOn: %v", err)
			}
		}},
		{"DayRefold, seller team 2, one day, dry run", func() {
			_, err := analytic.DayRefold(ctx, selling_v1.OrderDayRefoldInput{TeamID: 2, Day: "2026-03-02", DryRun: true})
			if err != nil {
				t.Fatalf("DayRefold: %v", err)
			}
		}},
		{"OrderGoodsCostTotal, seller team 2, a month", func() {
			_, err := analytic.OrderGoodsCostTotal(ctx, connect.NewRequest(&sellingv1.OrderGoodsCostTotalRequest{
				TeamId: 2, From: "2026-03-01", To: "2026-03-31",
			}))
			if err != nil {
				t.Fatalf("OrderGoodsCostTotal: %v", err)
			}
		}},
		{"OrderGoodsCostTotal, seller team 2, a year", func() {
			_, err := analytic.OrderGoodsCostTotal(ctx, connect.NewRequest(&sellingv1.OrderGoodsCostTotalRequest{
				TeamId: 2, From: "2026-01-01", To: "2026-12-31",
			}))
			if err != nil {
				t.Fatalf("OrderGoodsCostTotal: %v", err)
			}
		}},
		{"the cancel fold's row lookup (cancelLogSQL)", func() {
			var ids []uint64

			err := s.db.
				Raw(`SELECT id FROM order_timeline_logs WHERE order_id = ? AND status = ? ORDER BY id DESC LIMIT 1`, cancelled, "cancel").
				Scan(&ids).
				Error
			if err != nil {
				t.Fatalf("cancel row: %v", err)
			}
		}},
	}

	walls := map[string]map[bool][]time.Duration{}
	paths := map[string]map[bool]string{}

	// pass times every read on one side. Only a side's first pass EXPLAINs: the plan is the side's, not the pass's.
	pass := func(on bool) {
		s.set(t, on)

		for _, read := range reads {
			// Ten warm-up calls on the one connection: past the five after which Postgres may reuse a generic plan for a
			// prepared statement, so the timed calls run on whichever plan production would settle on.
			for range 9 {
				read.fn()
			}

			runs, queries := timedRuns(s.probe, 5, read.fn)
			if walls[read.name] == nil {
				walls[read.name] = map[bool][]time.Duration{}
				paths[read.name] = map[bool]string{}
			}

			walls[read.name][on] = append(walls[read.name][on], runs...)

			t.Logf("%s · %s: MEDIAN %v, %d queries", arm(on), read.name, san_perf.Median(runs), queries)

			if _, explained := paths[read.name][on]; explained {
				continue
			}

			seen := map[string]bool{}
			used := map[string]bool{}

			for _, q := range s.probe.Queries() {
				sql := strings.TrimSpace(q.SQL)
				upper := strings.ToUpper(sql)

				if !strings.Contains(sql, "order_timeline_logs") || seen[sql] ||
					!(strings.HasPrefix(upper, "SELECT") || strings.HasPrefix(upper, "WITH")) ||
					strings.Contains(upper, "INSERT ") || strings.Contains(upper, "UPDATE ") || strings.Contains(upper, "DELETE ") {
					continue
				}

				seen[sql] = true

				plan := san_perf.Explain(t, s.db, sql)
				used[timelinePaths(plan)] = true
				t.Logf("%s · %s · statement plan: %s", arm(on), read.name, timelinePlanSummary(plan))
			}

			var kinds []string
			for kind := range used {
				kinds = append(kinds, kind)
			}

			sort.Strings(kinds)
			paths[read.name][on] = strings.Join(kinds, "; ")
		}
	}

	// Without · with · with · without: drift on this shared host moves an unchanged read by a third between two passes a
	// minute apart, so each side gets an early and a late pass.
	pass(false)
	pass(true)
	pass(true)
	pass(false)

	var table strings.Builder

	table.WriteString("\n| read | without | with 00067 | change | timeline plan without → with |\n| --- | --- | --- | --- | --- |\n")

	for _, read := range reads {
		off, on := san_perf.Median(walls[read.name][false]), san_perf.Median(walls[read.name][true])
		plan := paths[read.name][false] + " → " + paths[read.name][true]

		if paths[read.name][false] == paths[read.name][true] {
			plan = "unchanged (" + paths[read.name][false] + ")"
		}

		fmt.Fprintf(&table, "| %s | %.2f ms | %.2f ms | %s | %s |\n", read.name, ms(off), ms(on), change(off, on), plan)
	}

	t.Log(table.String())
}

// THE WRITES — every path that adds timeline rows, each paying one more b-tree insert per row: the warehouse's batch
// move (Ubah Langkah, processed → packed) of 20 and of 100 orders, the Shopee import of 100 orders (each one moves), a
// cancel, a placement and a note. Without and with the index in blocks off · on · on · off · off · on · on · off, so
// neither side gets the warmer cache or the quieter minute; the batch of 100 runs twice a block.
func TestPerf_OrderTimelineStatusIndex_Writes(t *testing.T) {
	s := seedTimelineIndex(t)
	ctx := t.Context()

	byStatus := map[string][]selling_service_models.Order{}
	var importable []string

	for i, o := range s.orders {
		if o.Status == "processed" && o.WarehouseID == perfDeadlineWarehouse {
			byStatus["processed"] = append(byStatus["processed"], o)
		}

		if o.Status == "pending" {
			byStatus["pending"] = append(byStatus["pending"], o)
		}

		if o.Status == "shipping" && o.ShopID == s.shops[0] {
			importable = append(importable, fmt.Sprintf("26%012X", i))
		}
	}

	take := func(status string, n int) []selling_service_models.Order {
		if len(byStatus[status]) < n {
			t.Fatalf("only %d %s orders left, want %d", len(byStatus[status]), status, n)
		}

		taken := byStatus[status][:n]
		byStatus[status] = byStatus[status][n:]

		return taken
	}

	move := func(n int) {
		orders := take("processed", n)
		ids := make([]uint64, 0, n)

		for _, o := range orders {
			ids = append(ids, o.ID)
		}

		res, err := s.svc.OrderStatusChange(ctx, connect.NewRequest(&sellingv1.OrderStatusChangeRequest{
			TeamId: perfDeadlineWarehouse, OrderIds: ids, To: sellingv1.OrderStatus_ORDER_STATUS_PACKED,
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

	mux := http.NewServeMux()
	mux.Handle(sellingv1connect.NewOrderServiceHandler(s.svc))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	client := sellingv1connect.NewOrderServiceClient(server.Client(), server.URL)

	importFile := func(n int) {
		if len(importable) < n {
			t.Fatalf("only %d importable orders left, want %d", len(importable), n)
		}

		var file strings.Builder

		file.WriteString("No. Pesanan,Status Pesanan,Status Pembatalan/ Pengembalian\n")

		for _, ref := range importable[:n] {
			file.WriteString(ref + ",Sedang Dikirim,\n")
		}

		importable = importable[n:]

		stream, err := client.ShopeeOrderImport(context.Background(), connect.NewRequest(&sellingv1.ShopeeOrderImportRequest{
			TeamId: 2, ShopId: s.shops[0], FileContent: []byte(file.String()),
		}))
		if err != nil {
			t.Fatalf("ShopeeOrderImport: %v", err)
		}
		defer stream.Close()

		var tally *sellingv1.OrderImportTally

		for stream.Receive() {
			if stream.Msg().GetTally() != nil {
				tally = stream.Msg().GetTally()
			}
		}

		if stream.Err() != nil {
			t.Fatalf("stream: %v", stream.Err())
		}

		if tally.GetMoved() != uint32(n) {
			t.Fatalf("the import moved %d of %d", tally.GetMoved(), n)
		}
	}

	cancel := func(n int) {
		for _, o := range take("pending", n) {
			_, err := s.svc.OrderCancel(ctx, connect.NewRequest(&sellingv1.OrderCancelRequest{TeamId: o.TeamID, OrderId: o.ID}))
			if err != nil {
				t.Fatalf("OrderCancel(%d): %v", o.ID, err)
			}
		}
	}

	place := func(n int) {
		for range n {
			_, err := s.svc.OrderCreate(ctx, connect.NewRequest(orderReq(s.shops[0])))
			if err != nil {
				t.Fatalf("OrderCreate: %v", err)
			}
		}
	}

	note := func(n int) {
		target := s.orders[30_000]

		for range n {
			_, err := s.svc.OrderNoteCreate(asUser(7), connect.NewRequest(&sellingv1.OrderNoteCreateRequest{
				TeamId: target.TeamID, OrderId: target.ID, Note: "no goods on Rak A",
			}))
			if err != nil {
				t.Fatalf("OrderNoteCreate: %v", err)
			}
		}
	}

	writes := []struct {
		name    string
		perRuns int // runs a block
		fn      func()
	}{
		{"OrderStatusChange, 100 orders processed → packed", 2, func() { move(100) }},
		{"OrderStatusChange, 20 orders processed → packed", 1, func() { move(20) }},
		{"ShopeeOrderImport, 100 orders, each moves", 1, func() { importFile(100) }},
		{"OrderCancel × 10", 1, func() { cancel(10) }},
		{"OrderCreate × 10", 1, func() { place(10) }},
		{"OrderNoteCreate × 10", 1, func() { note(10) }},
	}

	// The seed wrote the orders' ids itself (perfDeadlineRows), so the id sequence is behind them: a placement would take
	// id 1 again. Moved past them — a sequence is not transactional, so this outlives the rollback, which only spaces
	// later ids out on a test database.
	err := s.db.Exec(`SELECT setval(pg_get_serial_sequence('orders', 'id'), (SELECT MAX(id) FROM orders))`).Error
	if err != nil {
		t.Fatalf("move the orders' id sequence: %v", err)
	}

	// Warm-up: schema reflection, the pool, the import's server — once each, with the index as the migration left it.
	move(20)
	importFile(20)
	cancel(2)
	place(2)
	note(2)

	walls := map[string]map[bool][]time.Duration{}
	inserts := map[string]map[bool][]time.Duration{}

	for _, on := range []bool{false, true, true, false, false, true, true, false} {
		s.set(t, on)

		for _, w := range writes {
			if walls[w.name] == nil {
				walls[w.name] = map[bool][]time.Duration{}
				inserts[w.name] = map[bool][]time.Duration{}
			}

			for range w.perRuns {
				s.probe.Reset()

				wall, _ := s.probe.Measure(w.fn)

				// The timeline INSERT's own time — the statement the index adds its b-tree write to.
				var insert time.Duration

				for _, q := range s.probe.Queries() {
					if strings.HasPrefix(strings.TrimSpace(q.SQL), `INSERT INTO "order_timeline_logs"`) {
						insert += q.Duration
					}
				}

				walls[w.name][on] = append(walls[w.name][on], wall)
				inserts[w.name][on] = append(inserts[w.name][on], insert)

				t.Logf("%s · %s: wall %v, timeline INSERT %v, %d queries", arm(on), w.name, wall, insert, s.probe.Count())
			}
		}
	}

	var table strings.Builder

	table.WriteString("\n| write | runs a side | wall without → with | change | timeline INSERT without → with |\n")
	table.WriteString("| --- | --- | --- | --- | --- |\n")

	for _, w := range writes {
		off, on := san_perf.Median(walls[w.name][false]), san_perf.Median(walls[w.name][true])
		insOff, insOn := san_perf.Median(inserts[w.name][false]), san_perf.Median(inserts[w.name][true])

		fmt.Fprintf(&table, "| %s | %d | %.2f → %.2f ms | %s | %.3f → %.3f ms |\n",
			w.name, len(walls[w.name][false]), ms(off), ms(on), change(off, on), ms(insOff), ms(insOn))
	}

	t.Log(table.String())

	for _, w := range writes {
		for _, on := range []bool{false, true} {
			sorted := append([]time.Duration(nil), walls[w.name][on]...)
			sort.Slice(sorted, func(i, j int) bool { return sorted[i] < sorted[j] })
			t.Logf("%s · %s: every run %v", arm(on), w.name, sorted)
		}
	}

	// THE OWNER'S LINE: the batch of 100 may grow by under 10 %.
	batch := walls[writes[0].name]
	off, on := san_perf.Median(batch[false]), san_perf.Median(batch[true])
	t.Logf("VERDICT batch-100 move: %.2f → %.2f ms (%s) — %s", ms(off), ms(on), change(off, on),
		map[bool]string{true: "SMALL (under 10 %)", false: "NOT SMALL (10 % or more)"}[float64(on) < 1.1*float64(off)])

	// THE INDEX'S OWN COST, under the calls' noise: the batch move's one statement alone — a 100-row timeline INSERT, as
	// setOrdersStatus writes it — 20 times a block in the same off · on · on · off blocks. What is left between the sides
	// is the b-tree write itself.
	targets := s.orders[:100]
	rows := map[bool][]time.Duration{}

	for _, on := range []bool{false, true, true, false, false, true, true, false} {
		s.set(t, on)

		for range 20 {
			logs := make([]selling_service_models.OrderTimelineLog, 0, len(targets))
			for _, o := range targets {
				logs = append(logs, selling_service_models.OrderTimelineLog{
					OrderID: o.ID, Status: "packed", From: "warehouse", CreatedAt: time.Now(),
				})
			}

			s.probe.Reset()

			wall, _ := s.probe.Measure(func() {
				err := s.db.Create(&logs).Error
				if err != nil {
					t.Fatalf("insert: %v", err)
				}
			})

			rows[on] = append(rows[on], wall)
		}
	}

	insertOff, insertOn := san_perf.Median(rows[false]), san_perf.Median(rows[true])
	t.Logf("the 100-row timeline INSERT alone, %d a side: %.3f → %.3f ms (%s), %+.1f µs a row",
		len(rows[false]), ms(insertOff), ms(insertOn), change(insertOff, insertOn),
		float64(insertOn-insertOff)/float64(time.Microsecond)/float64(len(targets)))
}

// THE MOVE RULE'S BIG READS on their own audits' seeds, where a plan could move onto the index over a long window: the
// financial report's HPP (OrderGoodsCostTotal, pinned to a custom plan) over a busy seller's year, month and long window
// (order_goods_cost_total_perf_test.go's seed — five sellers' year and seller 2's earlier one), without · with · with ·
// without, the read as the screen sends it.
func TestPerf_OrderTimelineStatusIndex_GoodsCostTotal(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	svc := newServiceWithFees(t, db, knownCosts(), &fakeFees{percent: 2.5})
	template := pricedOrder(t, svc, insertShop(t, db, 2, "Perf", "PF", "shopee"))

	orders, logs := seedGoodsOrders(t, db, template, perfGoodsYear())
	t.Logf("seed: orders=%d order_timeline_logs=%d", orders, logs)

	s := &timelineIndexSeed{db: db, probe: probe, on: true}
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{})
	ctx := context.Background()

	read := func(w goodsWindow) func() {
		return func() {
			_, err := analytic.OrderGoodsCostTotal(ctx, connect.NewRequest(&sellingv1.OrderGoodsCostTotalRequest{
				TeamId: 2, From: w.from, To: w.to,
			}))
			if err != nil {
				t.Fatalf("OrderGoodsCostTotal %s: %v", w.name, err)
			}
		}
	}

	walls := map[string]map[bool][]time.Duration{}
	paths := map[string]map[bool]string{}

	for _, on := range []bool{false, true, true, false} {
		s.set(t, on)

		for _, w := range goodsWindows {
			runs, _ := timedRuns(probe, 5, read(w))
			if walls[w.name] == nil {
				walls[w.name] = map[bool][]time.Duration{}
				paths[w.name] = map[bool]string{}
			}

			walls[w.name][on] = append(walls[w.name][on], runs...)
			t.Logf("%s · %s: MEDIAN %v", arm(on), w.name, san_perf.Median(runs))

			if _, explained := paths[w.name][on]; explained {
				continue
			}

			for _, q := range probe.Queries() {
				if strings.Contains(q.SQL, "WITH moves AS") {
					plan := san_perf.Explain(t, db, q.SQL)
					paths[w.name][on] = timelinePaths(plan)
					t.Logf("%s · %s · plan: %s", arm(on), w.name, timelinePlanSummary(plan))

					break
				}
			}
		}
	}

	var table strings.Builder

	table.WriteString("\n| window | without | with 00067 | change | timeline plan without → with |\n| --- | --- | --- | --- | --- |\n")

	for _, w := range goodsWindows {
		off, on := san_perf.Median(walls[w.name][false]), san_perf.Median(walls[w.name][true])
		fmt.Fprintf(&table, "| %s | %.1f ms | %.1f ms | %s | %s → %s |\n",
			w.name, ms(off), ms(on), change(off, on), paths[w.name][false], paths[w.name][true])
	}

	t.Log(table.String())
}

// THE RE-FOLD'S DAY READ on its audit's busiest day (order_analytic_resolve_perf_test.go: 20 000 completes of one team,
// 15 000 of them resolves): the day's moves statement alone, as one dry-run DayRefold sends it, ten times a side in
// without · with · with · without — the re-fold's own 25 s are its claim loop, which the index does not touch.
func TestPerf_OrderTimelineStatusIndex_RefoldDayRead(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Perf Resolve", "PF-RS", "shopee")
	template := placeOrder(t, svc, 2, shop)
	day := time.Date(2026, 10, 20, 1, 0, 0, 0, time.FixedZone("WIB", 7*60*60))

	seedResolveDay(t, db, template, day)

	s := &timelineIndexSeed{db: db, probe: probe, on: true}
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{})

	probe.Reset()

	_, err := analytic.DayRefold(context.Background(), selling_v1.OrderDayRefoldInput{TeamID: 2, Day: "2026-10-20", DryRun: true})
	if err != nil {
		t.Fatalf("DayRefold: %v", err)
	}

	var dayRead string

	for _, q := range probe.Queries() {
		if strings.Contains(q.SQL, "AS event_id, 'created' AS metric") {
			dayRead = q.SQL

			break
		}
	}

	if dayRead == "" {
		t.Fatal("the day read was not sent")
	}

	walls := map[bool][]time.Duration{}
	paths := map[bool]string{}

	for _, on := range []bool{false, true, true, false} {
		s.set(t, on)

		runs, _ := timedRuns(probe, 5, func() {
			var n int64

			err := db.Raw("SELECT count(*) FROM (" + dayRead + ") day_read").Scan(&n).Error
			if err != nil {
				t.Fatalf("the day read: %v", err)
			}
		})

		walls[on] = append(walls[on], runs...)

		if _, explained := paths[on]; !explained {
			plan := san_perf.Explain(t, db, dayRead)
			paths[on] = timelinePaths(plan)
			t.Logf("%s · the day read · plan: %s", arm(on), timelinePlanSummary(plan))
		}
	}

	off, on := san_perf.Median(walls[false]), san_perf.Median(walls[true])
	t.Logf("the re-fold's day read, 20 000 completes: %.1f → %.1f ms (%s), plan %s → %s",
		ms(off), ms(on), change(off, on), paths[false], paths[true])
}

// THE RE-FOLD'S DAY READ on the shop-fix probe's day (order_shop_fix_perf_test.go: 20 000 orders placed and returned on
// one day, 2 000 shop fixes) — the custom plan of its values and the generic plan a prepared statement settles on after
// five calls, each EXPLAIN ANALYZEd without and with the index under a statement timeout.
func TestPerf_OrderTimelineStatusIndex_ShopFixDayRead(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	svc := newService(t, db)
	from := insertShop(t, db, 2, "Perf Wrong", "PF-W", "shopee")
	to := insertShop(t, db, 2, "Perf Right", "PF-R", "shopee")
	template := placeOrder(t, svc, 2, from)
	day := time.Date(2026, 10, 20, 1, 0, 0, 0, time.FixedZone("WIB", 7*60*60))

	seedShopFixDay(t, db, template, from, to, day)

	s := &timelineIndexSeed{db: db, probe: probe, on: true}
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{})

	var dayRead goodsStatement

	err := db.Callback().Row().After("gorm:row").Register("perf579_capture", func(tx *gorm.DB) {
		if strings.Contains(tx.Statement.SQL.String(), "AS event_id, 'created' AS metric") {
			dayRead = goodsStatement{sql: tx.Statement.SQL.String(), vars: append([]any(nil), tx.Statement.Vars...)}
		}
	})
	if err != nil {
		t.Fatal(err)
	}

	// The capture's run goes WITHOUT the index, so it ends at once.
	s.set(t, false)

	_, err = analytic.DayRefold(context.Background(), selling_v1.OrderDayRefoldInput{TeamID: 2, Day: "2026-10-20", DryRun: true})

	_ = db.Callback().Row().Remove("perf579_capture")

	if err != nil {
		t.Fatalf("DayRefold: %v", err)
	}

	if dayRead.sql == "" {
		t.Fatal("the day read was not captured")
	}

	exec := func(sql string) error {
		return db.Exec(sql).Error
	}

	explain := func(label, sql string) {
		for _, step := range []string{`SAVEPOINT perf579`, `SET LOCAL statement_timeout = '90s'`} {
			err := exec(step)
			if err != nil {
				t.Fatalf("%s: %v", step, err)
			}
		}

		var lines []string

		started := time.Now()
		err := db.Raw(sql).Scan(&lines).Error
		took := time.Since(started)

		end := `RELEASE SAVEPOINT perf579`
		if err != nil {
			end = `ROLLBACK TO SAVEPOINT perf579`
		}

		endErr := exec(end)
		if endErr != nil {
			t.Fatalf("%s: %v", end, endErr)
		}

		endErr = exec(`SET LOCAL statement_timeout = 0`)
		if endErr != nil {
			t.Fatal(endErr)
		}

		if err != nil {
			t.Logf("%s: STOPPED after %v — %v", label, took.Round(time.Millisecond), err)

			return
		}

		plan := strings.Join(lines, "\n")
		t.Logf("%s: %v · %s\n%s", label, took.Round(time.Millisecond), timelinePlanSummary(plan), plan)
	}

	for _, on := range []bool{false, true} {
		s.set(t, on)

		explain(arm(on)+" · custom plan", "EXPLAIN (ANALYZE, BUFFERS) "+interpolate(dayRead))

		for _, step := range []string{`SAVEPOINT generic579`, `PREPARE perf579 AS ` + dayRead.sql,
			`SET LOCAL plan_cache_mode = force_generic_plan`} {
			err := exec(step)
			if err != nil {
				t.Fatalf("%.60s: %v", step, err)
			}
		}

		explain(arm(on)+" · generic plan", "EXPLAIN (ANALYZE, BUFFERS) EXECUTE perf579("+strings.Join(literals(dayRead), ", ")+")")

		err := exec(`ROLLBACK TO SAVEPOINT generic579`)
		if err != nil {
			t.Fatal(err)
		}

		err = exec(`DEALLOCATE perf579`)
		if err != nil {
			t.Logf("deallocate: %v", err)
		}
	}
}

// THE SHOP-FIX PROBE'S RE-FOLD ITSELF (TestPerf_OrderShopFix_DayRefold's sequence: a warm-up and five dry runs of one
// day on one connection), once WITH the index and once without, each statement held to 120 s. Measured 2026-12-31: the
// day read 0.43–0.81 s with, 0.44–0.45 s without; every dry run 14.5–16.2 s either way.
//
// ⚠ Run AFTER TestPerf_OrderMovesResolve_DayRefold and TestPerf_OrderGoodsCostTotal in ONE process, the shop-fix probe's
// day read took 10–76 s a call — with the index AND without it (the base tree, same trio): the connection's prepared
// day read had turned generic, and its plan was built while order_event_logs was empty, so `claimed` was a Seq Scan of
// that table per move, which every dry run's rolled-back claims made longer (auto_explain, 2026-12-31). The trio's
// artifact, not the index's. ✅ Fixed by #580: the re-fold plans its two day reads fresh on every call (freshPlan), so
// the trio runs in one process with no stall.
func TestPerf_OrderTimelineStatusIndex_ShopFixDayRefold(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	svc := newService(t, db)
	from := insertShop(t, db, 2, "Perf Wrong", "PF-W", "shopee")
	to := insertShop(t, db, 2, "Perf Right", "PF-R", "shopee")
	template := placeOrder(t, svc, 2, from)
	day := time.Date(2026, 10, 20, 1, 0, 0, 0, time.FixedZone("WIB", 7*60*60))

	seedShopFixDay(t, db, template, from, to, day)

	s := &timelineIndexSeed{db: db, probe: probe, on: true}
	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{})

	err := db.Exec(`SET LOCAL statement_timeout = '120s'`).Error
	if err != nil {
		t.Fatal(err)
	}

	for _, on := range []bool{true, false} {
		s.set(t, on)

		for run := range 6 {
			probe.Reset()

			var refoldErr error

			wall, _ := probe.Measure(func() {
				_, refoldErr = analytic.DayRefold(context.Background(), selling_v1.OrderDayRefoldInput{TeamID: 2, Day: "2026-10-20", DryRun: true})
			})

			var dayRead time.Duration

			for _, q := range probe.Queries() {
				if strings.Contains(q.SQL, "AS event_id, 'created' AS metric") {
					dayRead = q.Duration
				}
			}

			t.Logf("%s · run %d: wall %v, the day read %v, %d queries, err %v",
				arm(on), run, wall.Round(time.Millisecond), dayRead.Round(time.Millisecond), probe.Count(), refoldErr)
		}
	}
}
