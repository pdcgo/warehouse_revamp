//go:build perfaudit

// Performance audit for #497's rework — what reached the order leaves the create deductions out: the list's RECEIVED
// sort reads `last_balance + initial_total + deduction_total` and its totals add `SUM(deduction_total)`. Both are the
// SAME scan as before with one more column; the old SQL is kept here verbatim and timed beside the new on one seed, in
// one process.
//
//	go test -tags perfaudit -run TestPerf_OrderSettlementListReceived -v ./backend/services/settlement_service/settlement_v1/
package settlement_v1_test

import (
	"context"
	"sort"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// timeSQL is the median of 7 runs of one statement (after a warm-up).
func timeSQL(t *testing.T, db *gorm.DB, sql string, args ...any) time.Duration {
	t.Helper()

	var sink []map[string]any

	err := db.Raw(sql, args...).Scan(&sink).Error
	if err != nil {
		t.Fatalf("%s: %v", sql, err)
	}

	runs := make([]time.Duration, 0, 7)

	for range 7 {
		start := time.Now()

		err = db.Raw(sql, args...).Scan(&sink).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}

		runs = append(runs, time.Since(start))
	}

	sort.Slice(runs, func(i, j int) bool { return runs[i] < runs[j] })

	return runs[len(runs)/2]
}

func TestPerf_OrderSettlementListReceived(t *testing.T) {
	base := san_testdb.DB(t)

	// 100 000 orders a team, two teams (settlement_list_tab_perf_test.go's busy seller); 60% of the first team's
	// recorded accounts carry the marketplace's breakdown.
	seedTabOrders(t, base, team, 1, 100_000)
	seedTabOrders(t, base, team+1, 1_000_001, 100_000)

	err := base.Exec(`UPDATE order_settlements SET deduction_total = -12000
WHERE team_id = ? AND initial_total <> 0 AND order_id % 5 < 3`, team).Error
	if err != nil {
		t.Fatalf("seed the deductions: %v", err)
	}

	err = base.Exec("ANALYZE order_settlements").Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	const recorded = "abs(initial_total) >= " + san_money.ZeroBelow

	sortOf := func(received string) string {
		return `SELECT * FROM order_settlements WHERE team_id = ? ORDER BY (NOT ` + recorded + `) ASC, ` + received +
			` DESC, order_id DESC LIMIT 20 OFFSET 980`
	}

	totalsOf := func(extra string) string {
		return `SELECT COALESCE(SUM(initial_total) FILTER (WHERE ` + recorded + `), 0) AS initial_total, ` + extra +
			`COALESCE(SUM(last_balance) FILTER (WHERE ` + recorded + `), 0) AS last_balance, ` +
			`COUNT(*) FILTER (WHERE NOT ` + recorded + `) AS unrecorded FROM order_settlements WHERE team_id = ?`
	}

	for round := range 2 {
		oldSort := timeSQL(t, base, sortOf("(last_balance + initial_total)"), team)
		newSort := timeSQL(t, base, sortOf("(last_balance + initial_total + deduction_total)"), team)
		oldTotals := timeSQL(t, base, totalsOf(""), team)
		newTotals := timeSQL(t, base, totalsOf("COALESCE(SUM(deduction_total) FILTER (WHERE "+recorded+"), 0) AS deduction_total, "), team)

		t.Logf("round %d — RECEIVED page 50: old %v → new %v · totals: old %v → new %v", round+1, oldSort, newSort,
			oldTotals, newTotals)
	}

	db, probe := san_perf.Wrap(base)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	ctx := context.Background()

	for _, page := range []uint32{1, 50} {
		name := "OrderSettlementList RECEIVED desc page " + map[uint32]string{1: "1", 50: "50"}[page]

		measureRPC(t, probe, name, func() error {
			_, err := svc.OrderSettlementList(ctx, connect.NewRequest(&settlementv1.OrderSettlementListRequest{
				TeamId: team,
				Filter: &settlementv1.OrderSettlementListFilter{},
				Sort: &settlementv1.OrderSettlementListFilterSort{
					Sort:     settlementv1.OrderSettlementSort_ORDER_SETTLEMENT_SORT_RECEIVED,
					SortType: commonv1.CommonSortType_COMMON_SORT_TYPE_DESC,
				},
				Page: &commonv1.CommonPagination{Page: page, Limit: 20},
			}))

			return err
		})

		if page == 1 {
			explainSelects(t, base, probe)
		}
	}
}
