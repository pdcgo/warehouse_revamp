//go:build perfaudit

// Performance audit for OrderSettlementAwaitingAsOf (the audit-rpc-performance skill, #450): the *Belum cair* tab's
// total at a past day's end, read from the log grouped per order, with the tab's own payout EXISTS bounded to the day.
//
// The volume is the tab's busiest fixture (settlement_list_tab_perf_test.go) spread over a YEAR: 100 000 orders a team
// (~260 000 log rows each), two teams — the other team's rows are what a semi-join that loses the team would read. The
// sales are posted across 2026, the payouts 7–20 days after, a reversed payout's reversal 3 days after it. Days: the
// fixture's last (the twin — every row posted), mid-year, its first month.
//
//	go test -tags perfaudit -p 1 -run TestPerf_OrderSettlementAwaitingAsOf -v ./backend/services/settlement_service/settlement_v1/
package settlement_v1_test

import (
	"context"
	"database/sql"
	"fmt"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// awaitingAsOfOld is OrderSettlementAwaitingAsOf's query as it stood before #505 — the sale alone — its GORM chain
// VERBATIM (the type names written out), so the new read is timed against it on the same seed in one process.
func awaitingAsOfOld(t *testing.T, db *gorm.DB, teamID uint64, dayText string) float64 {
	t.Helper()

	day := sql.Named("day", dayText)
	team := sql.Named("team", teamID)

	sales := db.
		Model(&settlement_service_models.SettlementLog{}).
		Select("order_id, team_id, -SUM(change) AS initial_total").
		Where("team_id = @team", team).
		Where("settlement_type IN ?", []string{"initial_total", "initial_total_cancel"}).
		Where("posted_on <= CAST(@day AS date)", day).
		Group("order_id, team_id")

	var total float64

	err := db.
		WithContext(context.Background()).
		Table("(?) AS order_settlements", sales).
		Select("COALESCE(SUM(initial_total), 0)").
		Where("order_settlements.team_id = @team", team).
		Where(settlement_v1.AwaitingClause("CAST(@day AS date)"), day).
		Scan(&total).
		Error
	if err != nil {
		t.Fatalf("the old read at %s: %v", dayText, err)
	}

	return total
}

// awaitingAsOfGrouped is the shape #505 tried FIRST and measured slower, kept beside the built one as a candidate: the
// deductions summed INSIDE the stand-in, a FILTER per column, so every deduction row of the year joins the grouping.
func awaitingAsOfGrouped(t *testing.T, db *gorm.DB, teamID uint64, dayText string) (float64, float64) {
	t.Helper()

	day := sql.Named("day", dayText)
	team := sql.Named("team", teamID)

	sales := db.
		Model(&settlement_service_models.SettlementLog{}).
		Select("order_id, team_id, "+
			"COALESCE(-SUM(change) FILTER (WHERE settlement_type IN ('initial_total', 'initial_total_cancel')), 0) AS initial_total, "+
			"COALESCE(-SUM(change) FILTER (WHERE settlement_type = 'deduction'), 0) AS deduction_total").
		Where("team_id = @team", team).
		Where("settlement_type IN ?", []string{"initial_total", "initial_total_cancel", "deduction"}).
		Where("posted_on <= CAST(@day AS date)", day).
		Group("order_id, team_id")

	var totals struct {
		InitialTotal   float64
		DeductionTotal float64
	}

	err := db.
		WithContext(context.Background()).
		Table("(?) AS order_settlements", sales).
		Select("COALESCE(SUM(initial_total), 0) AS initial_total, COALESCE(SUM(deduction_total), 0) AS deduction_total").
		Where("order_settlements.team_id = @team", team).
		Where(settlement_v1.AwaitingClause("CAST(@day AS date)"), day).
		Scan(&totals).
		Error
	if err != nil {
		t.Fatalf("the grouped read at %s: %v", dayText, err)
	}

	return totals.InitialTotal, totals.DeductionTotal
}

// seedAwaitingYear writes `orders` accounts for a team, ids from `first`, with the log rows behind them — the tab
// fixture's shape (3% no sale, 15% awaiting, 2% payout reversed, the rest paid, an ads fee on one in three) dated over a
// year; since #505 three sold orders in five were placed with the marketplace's breakdown — Shopee's shape, six
// non-zero lines (order_create_deduction_perf_test.go), each +2 000 in the log's sign, posted on the sale's day.
func seedAwaitingYear(t *testing.T, db *gorm.DB, teamID uint64, first uint64, orders int) {
	t.Helper()

	err := db.Exec(`
CREATE TEMP TABLE IF NOT EXISTS perf_aao_orders (order_id bigint, team_id bigint, shop_id bigint, kind text, ads bool,
                                                 payout double precision, sold_on date, paid_on date)`).Error
	if err != nil {
		t.Fatalf("temp table: %v", err)
	}

	err = db.Exec(`
INSERT INTO perf_aao_orders
SELECT g, ?, 30 + g % 5,
       CASE WHEN h < 3 THEN 'nosale' WHEN h < 18 THEN 'awaiting' WHEN h < 20 THEN 'reversed' ELSE 'paid' END,
       g % 3 = 0,
       CASE WHEN h % 10 < 6 THEN 100000 - 1000 * (1 + g % 7) WHEN h % 10 < 8 THEN 100000 + 500 ELSE 100000 END,
       DATE '2026-01-01' + (g % 365)::int,
       DATE '2026-01-01' + (g % 365)::int + 7 + (g % 14)::int
FROM (SELECT g, (hashtext(g::text) & 2147483647) % 100 AS h
      FROM generate_series(?::bigint, ?::bigint) AS g) s`, teamID, first, first+uint64(orders)-1).Error
	if err != nil {
		t.Fatalf("seed the kinds: %v", err)
	}

	err = db.Exec(`CREATE INDEX IF NOT EXISTS perf_aao_orders_idx ON perf_aao_orders (order_id)`).Error
	if err != nil {
		t.Fatalf("temp index: %v", err)
	}

	err = db.Exec(`ANALYZE perf_aao_orders`).Error
	if err != nil {
		t.Fatalf("analyze the kinds: %v", err)
	}

	logs := []string{
		`SELECT order_id, shop_id, team_id, 'initial_total', -100000::double precision, 'sale-' || order_id, sold_on
		   FROM perf_aao_orders WHERE team_id = ? AND kind <> 'nosale'`,
		`SELECT order_id, shop_id, team_id, 'fund', payout, 'fund-' || order_id, paid_on
		   FROM perf_aao_orders WHERE team_id = ? AND kind IN ('paid', 'reversed', 'nosale')`,
		`SELECT order_id, shop_id, team_id, 'external_ads_fee', -2000::double precision, 'ads-' || order_id, paid_on
		   FROM perf_aao_orders WHERE team_id = ? AND ads`,
	}

	for _, sel := range logs {
		err = db.Exec(`
INSERT INTO settlement_logs (order_id, shop_id, team_id, actor_id, source_type, settlement_type, change, order_balance, shop_balance,
                             unique_id, occurred_on, posted_on)
SELECT o, s, tm, 62, 'importer', ty, ch, 0, 0, u || '-' || tm, d, d
FROM (`+sel+`) AS x(o, s, tm, ty, ch, u, d)`, teamID).Error
		if err != nil {
			t.Fatalf("seed the logs: %v", err)
		}
	}

	// The create deductions (#505): three sold orders in five, six lines each, on the sale's day — as the placement
	// posts them, under their own source.
	err = db.Exec(`
INSERT INTO settlement_logs (order_id, shop_id, team_id, actor_id, source_type, settlement_type, change, order_balance, shop_balance,
                             unique_id, occurred_on, posted_on)
SELECT o.order_id, o.shop_id, o.team_id, 62, 'order_create_deduction', 'deduction', 2000::double precision, 0, 0,
       'ded-' || o.order_id || '-' || k || '-' || o.team_id, o.sold_on, o.sold_on
FROM perf_aao_orders o
CROSS JOIN generate_series(1, 6) AS k
WHERE o.team_id = ? AND o.kind <> 'nosale' AND o.order_id % 5 < 3`, teamID).Error
	if err != nil {
		t.Fatalf("seed the deductions: %v", err)
	}

	err = db.Exec(`
INSERT INTO settlement_logs (order_id, shop_id, team_id, actor_id, source_type, settlement_type, change, order_balance, shop_balance,
                             unique_id, occurred_on, posted_on, reverses_id)
SELECT l.order_id, l.shop_id, l.team_id, 61, 'manual', 'fund', -l.change, 0, 0, 'undo-' || l.id, l.posted_on + 3,
       l.posted_on + 3, l.id
FROM settlement_logs l
JOIN perf_aao_orders o ON o.order_id = l.order_id AND o.kind = 'reversed'
WHERE l.team_id = ? AND l.settlement_type = 'fund'`, teamID).Error
	if err != nil {
		t.Fatalf("seed the reversals: %v", err)
	}

	err = db.Exec(`
INSERT INTO order_settlements (order_id, initial_total, last_balance, deduction_total, team_id, shop_id, created_at, updated_at)
SELECT o.order_id, CASE WHEN o.kind = 'nosale' THEN 0 ELSE 100000 END, SUM(l.change),
       -COALESCE(SUM(l.change) FILTER (WHERE l.settlement_type = 'deduction'), 0), o.team_id, o.shop_id,
       o.sold_on::timestamptz, o.paid_on::timestamptz
FROM perf_aao_orders o
JOIN settlement_logs l ON l.order_id = o.order_id
WHERE o.team_id = ?
GROUP BY o.order_id, o.kind, o.team_id, o.shop_id, o.sold_on, o.paid_on`, teamID).Error
	if err != nil {
		t.Fatalf("seed the accounts: %v", err)
	}
}

func TestPerf_OrderSettlementAwaitingAsOf(t *testing.T) {
	base := san_testdb.DB(t)

	seedAwaitingYear(t, base, team, 1, 100_000)
	seedAwaitingYear(t, base, team+1, 1_000_001, 100_000)

	for _, table := range []string{"settlement_logs", "order_settlements"} {
		err := base.Exec("ANALYZE " + table).Error
		if err != nil {
			t.Fatalf("analyze %s: %v", table, err)
		}
	}

	var rows int64

	err := base.Raw(`SELECT COUNT(*) FROM settlement_logs WHERE team_id = ?`, team).Scan(&rows).Error
	if err != nil {
		t.Fatal(err)
	}

	t.Logf("seed: 100000 orders and %d log rows a team, two teams", rows)

	db, probe := san_perf.Wrap(base)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	ctx := context.Background()

	asOfBoth := func(day string) *settlementv1.OrderSettlementAwaitingAsOfResponse {
		res, err := svc.OrderSettlementAwaitingAsOf(ctx, connect.NewRequest(&settlementv1.OrderSettlementAwaitingAsOfRequest{
			TeamId: team,
			Day:    day,
		}))
		if err != nil {
			t.Fatalf("OrderSettlementAwaitingAsOf %s: %v", day, err)
		}

		return res.Msg
	}

	asOf := func(day string) float64 {
		return asOfBoth(day).GetTotalInitialTotal()
	}

	// THE TWIN AT VOLUME: once every row is posted, the as-of read is the tab's total.
	tab, err := svc.OrderSettlementList(ctx, connect.NewRequest(&settlementv1.OrderSettlementListRequest{
		TeamId: team,
		Filter: &settlementv1.OrderSettlementListFilter{Tab: settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_AWAITING},
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 20},
	}))
	if err != nil {
		t.Fatal(err)
	}

	if got := asOfBoth("2027-02-28"); !san_money.Equal(got.GetTotalInitialTotal(), tab.Msg.GetTotalInitialTotal()) ||
		!san_money.Equal(got.GetTotalDeductionTotal(), tab.Msg.GetTotalDeductionTotal()) {
		t.Fatalf("after every row: as-of %v / %v, the tab %v / %v", got.GetTotalInitialTotal(), got.GetTotalDeductionTotal(),
			tab.Msg.GetTotalInitialTotal(), tab.Msg.GetTotalDeductionTotal())
	}

	if san_money.IsZero(tab.Msg.GetTotalDeductionTotal()) {
		t.Fatal("the tab's deductions read 0 — the seed's breakdown orders never reached Belum cair")
	}

	t.Logf("twin at volume: %.0f / %.0f = the tab's totals", tab.Msg.GetTotalInitialTotal(), tab.Msg.GetTotalDeductionTotal())

	// OLD vs NEW on this ONE seed, in one process (#505): the read before it (the sale alone, its chain verbatim), the
	// built read (each awaiting order's deductions looked up), and the grouped candidate (summed in the stand-in); the
	// sale must not move. Interleaved, so none gets the warmer cache.
	for _, day := range []string{"2026-12-31", "2026-06-30"} {
		old := awaitingAsOfOld(t, db, team, day)
		if !san_money.Equal(old, asOf(day)) {
			t.Fatalf("%s: the old read's sale %v, the new %v — the sale moved", day, old, asOf(day))
		}

		grpSale, grpDed := awaitingAsOfGrouped(t, db, team, day)
		if built := asOfBoth(day); !san_money.Equal(grpSale, built.GetTotalInitialTotal()) ||
			!san_money.Equal(grpDed, built.GetTotalDeductionTotal()) {
			t.Fatalf("%s: the grouped candidate %v / %v, the built read %v / %v", day, grpSale, grpDed,
				built.GetTotalInitialTotal(), built.GetTotalDeductionTotal())
		}

		for pass := range 2 {
			explain := pass == 0 && day == "2026-12-31"

			measureRPC(t, probe, fmt.Sprintf("OLD OrderSettlementAwaitingAsOf %s pass %d", day, pass+1), func() error {
				awaitingAsOfOld(t, db, team, day)

				return nil
			})

			if explain {
				explainSelects(t, base, probe)
			}

			measureRPC(t, probe, fmt.Sprintf("NEW OrderSettlementAwaitingAsOf %s pass %d", day, pass+1), func() error {
				asOf(day)

				return nil
			})

			if explain {
				explainSelects(t, base, probe)
			}

			measureRPC(t, probe, fmt.Sprintf("GROUPED OrderSettlementAwaitingAsOf %s pass %d", day, pass+1), func() error {
				awaitingAsOfGrouped(t, db, team, day)

				return nil
			})

			if explain {
				explainSelects(t, base, probe)
			}
		}
	}

	for _, day := range []string{"2027-02-28", "2026-12-31", "2026-06-30", "2026-01-31"} {
		var total float64

		measureRPC(t, probe, "OrderSettlementAwaitingAsOf "+day, func() error {
			total = asOf(day)

			return nil
		})

		t.Logf("OrderSettlementAwaitingAsOf %s total=%.0f", day, total)
		explainSelects(t, base, probe)
	}

	// The tab itself on the same seed, for scale.
	measureRPC(t, probe, "OrderSettlementList belum cair page 1", func() error {
		_, err := svc.OrderSettlementList(ctx, connect.NewRequest(&settlementv1.OrderSettlementListRequest{
			TeamId: team,
			Filter: &settlementv1.OrderSettlementListFilter{Tab: settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_AWAITING},
			Page:   &commonv1.CommonPagination{Page: 1, Limit: 20},
		}))

		return err
	})

	// CANDIDATES — measured, NOT built unless a gain is clear AND settlement_logs' writers are timed with it (the pure-index
	// standing OK). Each set is built inside the test's transaction, timed, and dropped before the next, all on ONE seed in
	// one process: the tab's own payout candidate (settlement_list_tab_perf_test.go) with the payout day carried, the sale
	// side as an index of the team's initial rows in two column orders, and a last pass with none again — the noise.
	exec := func(stmt string) {
		t.Helper()

		err := base.Exec(stmt).Error
		if err != nil {
			t.Fatalf("%s: %v", stmt, err)
		}
	}

	payout := `CREATE INDEX perf_aao_payout_idx ON settlement_logs (team_id, order_id, id) INCLUDE (posted_on)
		WHERE settlement_type = 'fund' AND reverses_id IS NULL`
	saleByDay := `CREATE INDEX perf_aao_sale_idx ON settlement_logs (team_id, posted_on, order_id) INCLUDE (change)
		WHERE settlement_type IN ('initial_total', 'initial_total_cancel')`
	saleByOrder := `CREATE INDEX perf_aao_sale_idx ON settlement_logs (team_id, order_id) INCLUDE (posted_on, change)
		WHERE settlement_type IN ('initial_total', 'initial_total_cancel')`

	trials := []struct {
		name string
		ddl  []string
	}{
		{"payout", []string{payout}},
		{"sale by day + payout", []string{saleByDay, payout}},
		{"sale by order + payout", []string{saleByOrder, payout}},
		{"none, again", nil},
	}

	for _, trial := range trials {
		for _, ddl := range trial.ddl {
			exec(ddl)
		}

		// ANALYZE only: VACUUM cannot run inside the test's transaction (and its error would abort it). The rows are then
		// not all-visible, so an index-only scan still visits the heap — a candidate's gain here is a floor, not a ceiling.
		exec(`ANALYZE settlement_logs`)

		for _, day := range []string{"2026-12-31", "2026-06-30"} {
			measureRPC(t, probe, "OrderSettlementAwaitingAsOf ["+trial.name+"] "+day, func() error {
				asOf(day)

				return nil
			})

			if day == "2026-12-31" {
				explainSelects(t, base, probe)
			}
		}

		measureRPC(t, probe, "OrderSettlementList belum cair page 1 ["+trial.name+"]", func() error {
			_, err := svc.OrderSettlementList(ctx, connect.NewRequest(&settlementv1.OrderSettlementListRequest{
				TeamId: team,
				Filter: &settlementv1.OrderSettlementListFilter{Tab: settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_AWAITING},
				Page:   &commonv1.CommonPagination{Page: 1, Limit: 20},
			}))

			return err
		})

		exec(`DROP INDEX IF EXISTS perf_aao_sale_idx`)
		exec(`DROP INDEX IF EXISTS perf_aao_payout_idx`)
	}
}
