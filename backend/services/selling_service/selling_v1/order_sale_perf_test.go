//go:build perfaudit

// Performance audit (the audit-rpc-performance skill) for Harga jual where the server sums or sorts an order
// (harga-jual-is-the-subtotal-when-the-order-has-its-deductions, #495 PART B): OrderStat's sums and margin test, the
// OrderList PLATFORM_TOTAL sort and the order metrics' re-fold now read `COALESCE(income_sub_total, platform_total)`
// (orderSaleSQL) where they read `platform_total`. ONE process, ONE seed in which most orders carry a breakdown (Shopee's
// nine lines): every case is timed under HEAD's expression (`platform_total`, installed through SetOrderSaleSQL) and the
// new one, in the order old → new → new → old.
//
//	go test -tags perfaudit -count=1 -p 1 -run TestPerf_OrderSale -v ./backend/services/selling_service/selling_v1/
package selling_v1_test

import (
	"context"
	"strconv"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// perfSaleOld is HEAD's figure, verbatim: before this slice every one of these readers read `platform_total`.
const perfSaleOld = "%[1]splatform_total"

var perfSaleShapes = []struct{ name, sql string }{{"old", perfSaleOld}, {"new", ""}, {"new", ""}, {"old", perfSaleOld}}

// perfSaleTime is one case under the installed shape: a warm-up, then the median wall of five runs and the query count.
func perfSaleTime(t *testing.T, probe *san_perf.Probe, f func() error) (time.Duration, int) {
	t.Helper()

	err := f()
	if err != nil {
		t.Fatalf("warm-up: %v", err)
	}

	walls := make([]time.Duration, 0, 5)

	for range 5 {
		probe.Reset()

		wall, _ := probe.Measure(func() { err = f() })
		if err != nil {
			t.Fatalf("run: %v", err)
		}

		walls = append(walls, wall)
	}

	return san_perf.Median(walls), probe.Count()
}

// perfGiveIncome gives an order row Shopee's nine lines over a Subtotal Pesanan of 95% of what the buyer paid.
func perfGiveIncome(o *selling_service_models.Order, i int) {
	_, lines, _ := perfShopeeNine(i)
	sub := o.PlatformTotal * 0.95
	total := sub

	for _, l := range lines {
		total += l.Amount
	}

	o.IncomeSubTotal = &sub
	o.IncomeTotal = &total
	o.IncomeDeductions = lines
}

// OrderStat and the PLATFORM_TOTAL sort on OrderStat's own seed (60 000 orders, team 2's 50 000), where every order
// with a recorded platform total except one in ten carries a breakdown — 60% of the rows.
func TestPerf_OrderSale_StatAndSort(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

	shopIDs := make([]uint64, 0, 10)
	for i := range 10 {
		shopIDs = append(shopIDs, insertShop(t, db, perfStatTeam, "Toko "+strconv.Itoa(i), "TOKO-"+strconv.Itoa(i), "shopee"))
	}

	orders := perfStatOrderRows(perfStatTeamOrders, func(int) uint64 { return perfStatTeam }, shopIDs, 0)
	orders = append(orders, perfStatOrderRows(perfStatOtherOrders, func(i int) uint64 { return uint64(3 + i%4) }, shopIDs, perfStatTeamOrders)...)

	withIncome := 0

	for i := range orders {
		if i%10 != 0 && orders[i].PlatformTotal > 0 {
			perfGiveIncome(&orders[i], i)
			withIncome++
		}
	}

	san_perf.SeedRows(t, db, &orders)

	items := perfStatItemRows(orders)
	san_perf.SeedRows(t, db, &items)

	t.Logf("SEED orders=%d (with a breakdown %d) order_items=%d", len(orders), withIncome, len(items))

	svc := newService(t, db)
	ctx := t.Context()

	stat := func(team uint64) func() error {
		return func() error {
			_, err := svc.OrderStat(ctx, connect.NewRequest(&sellingv1.OrderStatRequest{TeamId: team}))

			return err
		}
	}

	list := func(team uint64, page uint32) func() error {
		return func() error {
			_, err := svc.OrderList(ctx, connect.NewRequest(&sellingv1.OrderListRequest{
				TeamId: team,
				Sort: &sellingv1.OrderListFilterSort{
					SortType: commonv1.CommonSortType_COMMON_SORT_TYPE_DESC,
					S:        &sellingv1.OrderListFilterSort_Order{Order: sellingv1.OrderRowSort_ORDER_ROW_SORT_PLATFORM_TOTAL},
				},
				Page: &commonv1.CommonPagination{Page: page, Limit: 20},
			}))

			return err
		}
	}

	cases := []struct {
		name string
		run  func() error
		// The statement EXPLAINed — the one that reads the sale.
		marker string
	}{
		{"OrderStat team 2.5k", stat(perfStatSmallTeam), "AS mp_value"},
		{"OrderStat team 50k", stat(perfStatTeam), "AS mp_value"},
		{"OrderStat root 60k", stat(san_auth.RootTeamID), "AS mp_value"},
		{"OrderList sort Platform total team 50k p1/20", list(perfStatTeam, 1), "ORDER BY"},
		{"OrderList sort Platform total root 60k p1/20", list(san_auth.RootTeamID, 1), "ORDER BY"},
		{"OrderList sort Platform total team 50k p500/20", list(perfStatTeam, 500), "ORDER BY"},
	}

	explained := map[string]bool{}

	for _, shape := range perfSaleShapes {
		selling_v1.SetOrderSaleSQL(t, shape.sql)

		for _, c := range cases {
			wall, queries := perfSaleTime(t, probe, c.run)
			t.Logf("SHAPE %-3s CASE %-48s median wall=%v queries=%d", shape.name, c.name, wall, queries)

			if explained[shape.name+c.name] {
				continue
			}

			explained[shape.name+c.name] = true

			for _, q := range probe.Queries() {
				if strings.Contains(q.SQL, c.marker) && !strings.HasPrefix(q.SQL, "SAVEPOINT") {
					plan := san_perf.Explain(t, db, q.SQL)
					t.Logf("PLANTOP %-3s %s: %s", shape.name, c.name, strings.SplitN(plan, "\n", 2)[0])

					break
				}
			}
		}
	}
}

// The order metrics' re-fold of one day on the shop-fix probe's seed (20 000 orders, 40 000 moves, 2 000 fixes), the
// template order carrying a breakdown so every copy does, then one in ten taken back to none — 90% with. Per shape:
// one dry-run DayRefold (wall, queries), then its two reads that changed — the day's moves and the day's fixes —
// timed raw, five runs each.
func TestPerf_OrderSale_DayRefold(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	svc := newService(t, db)
	from := insertShop(t, db, 2, "Perf Wrong", "PF-W", "shopee")
	to := insertShop(t, db, 2, "Perf Right", "PF-R", "shopee")
	template := placeOrder(t, svc, 2, from)
	day := time.Date(2026, 10, 20, 1, 0, 0, 0, time.FixedZone("WIB", 7*60*60))

	_, lines, _ := perfShopeeNine(0)

	err := db.Model(&selling_service_models.Order{}).
		Where("id = ?", template).
		Updates(map[string]any{
			"income_sub_total":  gorm.Expr("platform_total * 0.95"),
			"income_total":      gorm.Expr("platform_total * 0.95 - 3110.75"),
			"income_deductions": lines,
		}).
		Error
	if err != nil {
		t.Fatalf("template breakdown: %v", err)
	}

	seedShopFixDay(t, db, template, from, to, day)

	for _, step := range []string{
		`UPDATE orders SET income_sub_total = NULL, income_total = NULL, income_deductions = NULL
		 WHERE idempotency_key LIKE 'perf86-%' AND id % 10 = 0`,
		`ANALYZE orders`,
	} {
		err = db.Exec(step).Error
		if err != nil {
			t.Fatalf("seed: %v", err)
		}
	}

	var with int64

	err = db.Raw(`SELECT count(*) FROM orders WHERE idempotency_key LIKE 'perf86-%' AND income_sub_total IS NOT NULL`).
		Scan(&with).
		Error
	if err != nil {
		t.Fatal(err)
	}

	t.Logf("SEED %d orders on the day, %d with a breakdown", perfFixOrders, with)

	analytic := selling_v1.NewAnalytic(db, fakeTeamTypes{})
	run := func() error {
		_, err := analytic.DayRefold(context.Background(), selling_v1.OrderDayRefoldInput{TeamID: 2, Day: "2026-10-20", DryRun: true})

		return err
	}

	err = run() // warm-up
	if err != nil {
		t.Fatalf("DayRefold: %v", err)
	}

	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	rawTime := func(sql string) time.Duration {
		walls := make([]time.Duration, 0, 5)

		for range 6 {
			start := time.Now()

			rows, err := quiet.Raw(sql).Rows()
			if err != nil {
				t.Fatalf("raw: %v", err)
			}

			for rows.Next() {
			}

			_ = rows.Close()

			walls = append(walls, time.Since(start))
		}

		return san_perf.Median(walls[1:]) // the first is the warm-up
	}

	for _, shape := range perfSaleShapes {
		selling_v1.SetOrderSaleSQL(t, shape.sql)

		probe.Reset()

		wall, _ := probe.Measure(func() { err = run() })
		if err != nil {
			t.Fatalf("DayRefold: %v", err)
		}

		var movesSQL, fixesSQL string

		for _, q := range probe.Queries() {
			if strings.Contains(q.SQL, "c.timeline_log_id > m.log_id") && movesSQL == "" {
				movesSQL = q.SQL
			}

			if strings.Contains(q.SQL, "'order-shop-changed:' || c.id AS event_id") && fixesSQL == "" {
				fixesSQL = q.SQL
			}
		}

		if movesSQL == "" || fixesSQL == "" {
			t.Fatal("the probe did not see the day's two reads")
		}

		t.Logf("SHAPE %-3s DayRefold (dry run) wall=%v queries=%d · day's moves read median=%v · day's fixes read median=%v",
			shape.name, wall, probe.Count(), rawTime(movesSQL), rawTime(fixesSQL))
	}
}
