//go:build perfaudit

// Performance audit for LiabilityAnalyticService — MetricSearch / MetricData (the audit-rpc-performance skill, #506).
//
// THE VOLUME: 40 selling teams × 25 warehouses — 1 000 relationships, 2 000 pairs — each moving every day for a year and
// a half (an order fee most days, a weekly payment that sometimes turns the pair over): 548 000 movements, 1 096 000
// legs, interleaved in time as a live ledger's are. A warehouse's book holds 40 pairs (14 640 legs a year), a selling
// team's 25. Every read is the LAST year — the most a metric reads (a-metric-reads-at-most-a-year) — so each pair's
// opening probe walks back over a year of its legs to the half year of history before it.
//
//	go test -tags perfaudit -p 1 -run TestPerf_LiabilityMetric -v ./backend/services/liability_service/liability_v1/
package liability_v1_test

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

const (
	perfSellingBase   uint64 = 7_000_000 // selling teams 7 000 001 … 7 000 040
	perfWarehouseBase uint64 = 7_100_000 // warehouses 7 100 001 … 7 100 025
)

// seedLiabilityMetricVolume writes the year: per relationship and day, the selling team's leg and the warehouse's, each
// carrying the pair's running balance on its side — exactly what PostEntry leaves — and the pairs' balance rows.
func seedLiabilityMetricVolume(t *testing.T, db *gorm.DB) {
	t.Helper()

	err := db.Exec(`
WITH mv AS (
    SELECT s, w, d,
        CASE WHEN d % 7 = 6 THEN -(6000 + ((s * w) % 3000)) ELSE 1000 + ((s * 31 + w * 17 + d) % 97) + 0.5 END AS owed
    FROM generate_series(1, 40) s, generate_series(1, 25) w, generate_series(0, 547) d
),
run AS (
    SELECT mv.*, SUM(owed) OVER (PARTITION BY s, w ORDER BY d) AS bal, ROW_NUMBER() OVER (ORDER BY d, s, w) AS g
    FROM mv
)
INSERT INTO liability_logs (team_id, counterparty_id, amount, source_type, source_id, reversal, group_id, balance_after, created_at)
SELECT leg.team_id, leg.counterparty_id, leg.amount, 'order_fee', r.g, FALSE, r.g, leg.balance_after,
    (CURRENT_DATE - 547 + r.d)::timestamp AT TIME ZONE 'Asia/Jakarta' + ((r.s * r.w * 7) % 1440) * INTERVAL '1 minute'
FROM run r
CROSS JOIN LATERAL (VALUES
    (? + r.s, ? + r.w, -r.owed, -r.bal, 1),
    (? + r.w, ? + r.s, r.owed, r.bal, 2)
) AS leg(team_id, counterparty_id, amount, balance_after, n)
ORDER BY r.g, leg.n`, perfSellingBase, perfWarehouseBase, perfWarehouseBase, perfSellingBase).Error
	if err != nil {
		t.Fatalf("seed the legs: %v", err)
	}

	err = db.Exec(`
INSERT INTO liability_balances (team_id, counterparty_id, balance, created_at, updated_at)
SELECT DISTINCT ON (team_id, counterparty_id) team_id, counterparty_id, balance_after, NOW(), NOW()
FROM liability_logs
WHERE team_id > ?
ORDER BY team_id, counterparty_id, id DESC
ON CONFLICT DO NOTHING`, perfSellingBase).Error
	if err != nil {
		t.Fatalf("seed the pairs: %v", err)
	}

	err = db.Exec(`ANALYZE liability_logs`).Error
	if err != nil {
		t.Fatal(err)
	}

	err = db.Exec(`ANALYZE liability_balances`).Error
	if err != nil {
		t.Fatal(err)
	}
}

func TestPerf_LiabilityMetric(t *testing.T) {
	base := san_testdb.DB(t)
	seedLiabilityMetricVolume(t, base)

	db, probe := san_perf.Wrap(base)
	svc := liability_v1.NewService(db, nil, nil, nil)
	ctx := context.Background()

	// The window: the year up to today, Jakarta — the seed's.
	today := time.Now().In(wib)
	from := today.AddDate(0, 0, -365).Format("2006-01-02")
	window := lmWindow(from, today.Format("2006-01-02"))

	// newest is a page of period keys, newest first — what a time group sorted by its period asks.
	newest := func(group analytic_basev1.GroupType, limit int) []string {
		days := []string{}

		for d := 0; d <= 365 && len(days) < limit; d++ {
			day := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC).AddDate(0, 0, -d)
			key := periodKey(group, day)

			if len(days) == 0 || days[len(days)-1] != key {
				days = append(days, key)
			}
		}

		return days
	}

	warehouse := perfWarehouseBase + 1
	both := []string{lmPayable, lmReceivable}
	daily := analytic_basev1.GroupType_GROUP_TYPE_DAILY
	weekly := analytic_basev1.GroupType_GROUP_TYPE_WEEKLY
	monthly := analytic_basev1.GroupType_GROUP_TYPE_MONTHLY

	// LM_PERF_ONLY times only the reads whose name holds it; LM_PERF_EXPLAIN logs the plans of those whose name holds it.
	only, explain := os.Getenv("LM_PERF_ONLY"), os.Getenv("LM_PERF_EXPLAIN")

	run := func(name string, call func() error) {
		if !strings.Contains(name, only) {
			return
		}

		walls := []time.Duration{}

		for range 3 {
			probe.Reset()

			wall, _ := probe.Measure(func() {
				err := call()
				if err != nil {
					t.Fatalf("%s: %v", name, err)
				}
			})

			walls = append(walls, wall)
		}

		statements := 0

		for _, q := range probe.Queries() {
			if strings.HasPrefix(q.SQL, "SAVEPOINT") || strings.HasPrefix(q.SQL, "RELEASE") {
				continue
			}

			statements++

			if explain != "" && strings.Contains(name, explain) {
				san_perf.Explain(t, base, q.SQL)
			}
		}

		t.Logf("PERF %-44s median=%8.1fms statements=%d", name, float64(san_perf.Median(walls).Microseconds())/1000, statements)
	}

	data := func(team uint64, group analytic_basev1.GroupType, keys []string, ids []uint64) func() error {
		return func() error {
			var k *analytic_basev1.MetricKeys

			switch {
			case keys != nil:
				k = lmDays(keys...)
			case ids != nil:
				k = lmIDs(ids...)
			}

			_, err := svc.MetricData(ctx, connect.NewRequest(lmRequest(team, group, window, k, both...)))

			return err
		}
	}

	search := func(team uint64, group analytic_basev1.GroupType, metric, field string) func() error {
		return func() error {
			_, err := svc.MetricSearch(ctx, connect.NewRequest(lmSearchRequest(team, group, window, metric, field, false, 20)))

			return err
		}
	}

	root := san_auth.RootTeamID

	// The time groups. (#506 measured the first cut — per pair and period its last leg by DISTINCT ON, then LAG per pair —
	// beside this shape on this seed, one process: warehouse daily/all 366 153 → 70 ms, root daily/page 200 4 990 →
	// 1 670 ms, root monthly/all 7 115 → 6 863 ms, root search daily 4 286 → 3 326 ms; the figures equal.)
	timeGroups := func(shape string) {
		keep := func(name string, team uint64, group analytic_basev1.GroupType, keys []string) {
			run(shape+" "+name, data(team, group, keys, nil))
		}

		keep("warehouse daily/page 20", warehouse, daily, newest(daily, 20))
		keep("warehouse daily/page 200", warehouse, daily, newest(daily, 200))
		keep("warehouse daily/all 366", warehouse, daily, newest(daily, 366))
		keep("warehouse weekly/all", warehouse, weekly, newest(weekly, 60))
		keep("warehouse monthly/all", warehouse, monthly, newest(monthly, 13))
		keep("selling daily/page 20", perfSellingBase+1, daily, newest(daily, 20))
		keep("root daily/page 20", root, daily, newest(daily, 20))
		keep("root daily/page 200", root, daily, newest(daily, 200))
		keep("root monthly/all", root, monthly, newest(monthly, 13))
		run(shape+" warehouse search daily by receivable_closing", search(warehouse, daily, lmReceivable, "receivable_closing"))
		run(shape+" root search daily by payable_closing", search(root, daily, lmPayable, "payable_closing"))
	}

	timeGroups("time")

	// The counterparty and the headline reads.
	run("warehouse search counterparty by receivable_closing", search(warehouse, lmCounterparty, lmReceivable, "receivable_closing"))

	cp := searchedIDs(lmMustSearch(t, svc, lmSearchRequest(warehouse, lmCounterparty, window, lmReceivable, "receivable_closing", false, 20)))
	run("warehouse counterparty/page 20", data(warehouse, lmCounterparty, nil, cp))
	run("warehouse summary", data(warehouse, lmSummary, nil, nil))

	run("selling summary", data(perfSellingBase+1, lmSummary, nil, nil))
	run("root search counterparty by payable_closing", search(root, lmCounterparty, lmPayable, "payable_closing"))

	teams := searchedIDs(lmMustSearch(t, svc, lmSearchRequest(root, lmCounterparty, window, lmPayable, "payable_closing", false, 20)))
	run("root counterparty/page 20", data(root, lmCounterparty, nil, teams))
	run("root summary", data(root, lmSummary, nil, nil))

	// The figures hold at volume: root's Hutang is every team's Piutang, at every edge.
	res, err := svc.MetricData(ctx, connect.NewRequest(lmRequest(root, lmSummary, window, nil, both...)))
	if err != nil {
		t.Fatal(err)
	}

	hutang, piutang := summaryOf(res.Msg, 0), summaryOf(res.Msg, 1)
	if !san_money.Equal(hutang.opening, piutang.opening) || !san_money.Equal(hutang.closing, piutang.closing) || hutang.opening == 0 {
		t.Fatalf("root's Hutang %v ≠ its Piutang %v", hutang, piutang)
	}

	t.Logf("root headline: Hutang %+v · Piutang %+v", hutang, piutang)
}

// periodKey is the key of the period `day` falls in.
func periodKey(group analytic_basev1.GroupType, day time.Time) string {
	switch group {
	case analytic_basev1.GroupType_GROUP_TYPE_WEEKLY:
		day = day.AddDate(0, 0, -((int(day.Weekday()) + 6) % 7))
	case analytic_basev1.GroupType_GROUP_TYPE_MONTHLY:
		day = time.Date(day.Year(), day.Month(), 1, 0, 0, 0, 0, time.UTC)
	}

	return day.Format("2006-01-02")
}

func lmMustSearch(t *testing.T, svc *liability_v1.Service, req *liabilityv1.MetricSearchRequest) *liabilityv1.MetricSearchResponse {
	t.Helper()

	res, err := svc.MetricSearch(context.Background(), connect.NewRequest(req))
	if err != nil {
		t.Fatal(err)
	}

	return res.Msg
}
