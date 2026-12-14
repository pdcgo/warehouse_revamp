//go:build perfaudit

// Performance audit for the settlement list's TAB (#the-settlement-list-prototype-is-accepted): the tab adds a payout
// EXISTS (and, for Belum cair, a NOT EXISTS) to the list's count, page and sums. Every tab, timed and EXPLAINed at
// volume against Semua — whose SQL is the list's old SQL, unchanged — on ONE seed in one process.
//
//	go test -tags perfaudit -run TestPerf_OrderSettlementListTabs -v ./backend/services/settlement_service/settlement_v1/
package settlement_v1_test

import (
	"context"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// seedTabOrders writes `orders` accounts for a team, ids from `first`, with the log rows behind them — the shape of a
// busy seller: 3% with no recorded sale (a payout only), 15% still awaiting their payout, 2% whose payout was reversed
// in full, the rest paid out (short, over or exact by the hash), and one order in three charged an ads fee.
func seedTabOrders(t *testing.T, db *gorm.DB, teamID uint64, first uint64, orders int) {
	t.Helper()

	// The orders' kinds by a hash of the id, so the kinds spread across the id range rather than in blocks.
	err := db.Exec(`
CREATE TEMP TABLE IF NOT EXISTS perf_tab_orders (order_id bigint, team_id bigint, shop_id bigint, kind text, ads bool,
                                                 payout double precision)`).Error
	if err != nil {
		t.Fatalf("temp table: %v", err)
	}

	err = db.Exec(`
INSERT INTO perf_tab_orders
SELECT g, ?, 30 + g % 5,
       CASE WHEN h < 3 THEN 'nosale' WHEN h < 18 THEN 'awaiting' WHEN h < 20 THEN 'reversed' ELSE 'paid' END,
       g % 3 = 0,
       CASE WHEN h % 10 < 6 THEN 100000 - 1000 * (1 + g % 7) WHEN h % 10 < 8 THEN 100000 + 500 ELSE 100000 END
FROM (SELECT g, (hashtext(g::text) & 2147483647) % 100 AS h
      FROM generate_series(?::bigint, ?::bigint) AS g) s`, teamID, first, first+uint64(orders)-1).Error
	if err != nil {
		t.Fatalf("seed the kinds: %v", err)
	}

	// Indexed and analyzed, or the joins below plan the temp table as a few rows and nested-loop a scan of it per log
	// row (minutes at this volume).
	err = db.Exec(`CREATE INDEX IF NOT EXISTS perf_tab_orders_idx ON perf_tab_orders (order_id)`).Error
	if err != nil {
		t.Fatalf("temp index: %v", err)
	}

	err = db.Exec(`ANALYZE perf_tab_orders`).Error
	if err != nil {
		t.Fatalf("analyze the kinds: %v", err)
	}

	logs := []string{
		// the sale
		`SELECT order_id, shop_id, team_id, 'initial_total', -100000::double precision, 'sale-' || order_id, NULL::bigint
		   FROM perf_tab_orders WHERE team_id = ? AND kind <> 'nosale'`,
		// the payout (a no-sale order is paid too: that is what its balance is)
		`SELECT order_id, shop_id, team_id, 'fund', payout, 'fund-' || order_id, NULL::bigint
		   FROM perf_tab_orders WHERE team_id = ? AND kind IN ('paid', 'reversed', 'nosale')`,
		// an ads fee on one order in three
		`SELECT order_id, shop_id, team_id, 'external_ads_fee', -2000::double precision, 'ads-' || order_id, NULL::bigint
		   FROM perf_tab_orders WHERE team_id = ? AND ads`,
	}

	for _, sel := range logs {
		err = db.Exec(`
INSERT INTO settlement_logs (order_id, shop_id, team_id, actor_id, source_type, settlement_type, change, order_balance, shop_balance,
                             unique_id, occurred_on, posted_on, reverses_id)
SELECT o, s, tm, 62, 'importer', ty, ch, 0, 0, u || '-' || tm, DATE '2026-06-01', DATE '2026-06-01', r
FROM (`+sel+`) AS x(o, s, tm, ty, ch, u, r)`, teamID).Error
		if err != nil {
			t.Fatalf("seed the logs: %v", err)
		}
	}

	err = db.Exec(`ANALYZE settlement_logs`).Error
	if err != nil {
		t.Fatalf("analyze the logs: %v", err)
	}

	// The reversal of a reversed order's payout: the same type, the change negated, pointing back at it.
	err = db.Exec(`
INSERT INTO settlement_logs (order_id, shop_id, team_id, actor_id, source_type, settlement_type, change, order_balance, shop_balance,
                             unique_id, occurred_on, posted_on, reverses_id)
SELECT l.order_id, l.shop_id, l.team_id, 61, 'manual', 'fund', -l.change, 0, 0, 'undo-' || l.id, l.occurred_on,
       l.posted_on, l.id
FROM settlement_logs l
JOIN perf_tab_orders o ON o.order_id = l.order_id AND o.kind = 'reversed'
WHERE l.team_id = ? AND l.settlement_type = 'fund'`, teamID).Error
	if err != nil {
		t.Fatalf("seed the reversals: %v", err)
	}

	// The accounts: the live sale and the balance, as the writer's projection would leave them.
	err = db.Exec(`
INSERT INTO order_settlements (order_id, initial_total, last_balance, team_id, shop_id, created_at, updated_at)
SELECT o.order_id, CASE WHEN o.kind = 'nosale' THEN 0 ELSE 100000 END, SUM(l.change), o.team_id, o.shop_id,
       TIMESTAMPTZ '2026-01-01' + (o.order_id % 300) * INTERVAL '1 day',
       TIMESTAMPTZ '2026-01-01' + (o.order_id % 300) * INTERVAL '1 day'
FROM perf_tab_orders o
JOIN settlement_logs l ON l.order_id = o.order_id
WHERE o.team_id = ?
GROUP BY o.order_id, o.kind, o.team_id, o.shop_id`, teamID).Error
	if err != nil {
		t.Fatalf("seed the accounts: %v", err)
	}
}

func TestPerf_OrderSettlementListTabs(t *testing.T) {
	base := san_testdb.DB(t)

	// 100 000 orders a team (~260 000 log rows each), two teams — the other team's rows are what a semi-join that
	// forgets the team would read.
	seedTabOrders(t, base, team, 1, 100_000)
	seedTabOrders(t, base, team+1, 1_000_001, 100_000)

	for _, table := range []string{"settlement_logs", "order_settlements"} {
		err := base.Exec("ANALYZE " + table).Error
		if err != nil {
			t.Fatalf("analyze %s: %v", table, err)
		}
	}

	var counts []struct {
		Kind string
		N    int64
	}

	err := base.Raw(`SELECT kind, COUNT(*) AS n FROM perf_tab_orders WHERE team_id = ? GROUP BY kind ORDER BY kind`, team).
		Scan(&counts).
		Error
	if err != nil {
		t.Fatalf("seed shape: %v", err)
	}

	t.Logf("seed (team %d): %+v", team, counts)

	db, probe := san_perf.Wrap(base)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	ctx := context.Background()

	tabs := []struct {
		name string
		tab  settlementv1.OrderSettlementListTab
	}{
		{"semua", settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_UNSPECIFIED},
		{"belum cair", settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_AWAITING},
		{"minus", settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_MINUS},
		{"plus", settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_PLUS},
		{"tanpa harga jual", settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_UNRECORDED},
	}

	cases := []struct {
		name   string
		filter func(tab settlementv1.OrderSettlementListTab) *settlementv1.OrderSettlementListFilter
		page   uint32
	}{
		{"page 1", func(tab settlementv1.OrderSettlementListTab) *settlementv1.OrderSettlementListFilter {
			return &settlementv1.OrderSettlementListFilter{Tab: tab}
		}, 1},
		{"page 50", func(tab settlementv1.OrderSettlementListTab) *settlementv1.OrderSettlementListFilter {
			return &settlementv1.OrderSettlementListFilter{Tab: tab}
		}, 50},
		{"one shop, last month", func(tab settlementv1.OrderSettlementListTab) *settlementv1.OrderSettlementListFilter {
			return &settlementv1.OrderSettlementListFilter{Tab: tab, ShopId: 31, From: "2026-09-28", To: "2026-10-27"}
		}, 1},
	}

	run := func(label string, explainAll bool) {
		for _, c := range cases {
			for _, tb := range tabs {
				name := "OrderSettlementList " + label + " " + c.name + " · " + tb.name
				c, tb := c, tb

				measureRPC(t, probe, name, func() error {
					res, err := svc.OrderSettlementList(ctx, connect.NewRequest(&settlementv1.OrderSettlementListRequest{
						TeamId: team,
						Filter: c.filter(tb.tab),
						Page:   &commonv1.CommonPagination{Page: c.page, Limit: 20},
					}))
					if err == nil && len(res.Msg.GetIds()) == 0 {
						t.Fatalf("%s: an empty page", name)
					}

					return err
				})

				if c.name == "page 1" || explainAll && c.name == "page 50" {
					explainSelects(t, base, probe)
				}
			}
		}
	}

	run("[no new index]", true)

	// THE CANDIDATE, timed on the same seed — NOT built (2026-12-01: the plan works without it; the gain, 1.1–2.5× on the
	// tabs' statements, was never weighed against settlement_logs' writers): a partial index of one team's PAYOUT rows,
	// so the semi-join's hash side is an index-only scan. Built inside the test's transaction, rolled back with it.
	err = base.Exec(`CREATE INDEX perf_settlement_logs_payout_idx ON settlement_logs (team_id, order_id, id)
		WHERE settlement_type = 'fund' AND reverses_id IS NULL`).Error
	if err != nil {
		t.Fatalf("candidate index: %v", err)
	}

	err = base.Exec(`ANALYZE settlement_logs`).Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	run("[with the payout index]", false)

	err = base.Exec(`DROP INDEX perf_settlement_logs_payout_idx`).Error
	if err != nil {
		t.Fatalf("drop the candidate: %v", err)
	}

	run("[no new index, again]", false)
}

// explainSelects EXPLAINs every distinct SELECT of the last measured call on the test's own transaction.
func explainSelects(t *testing.T, db *gorm.DB, probe *san_perf.Probe) {
	t.Helper()

	seen := map[string]bool{}

	for _, q := range probe.Queries() {
		key := strings.TrimSpace(q.SQL)
		if seen[key] || !strings.HasPrefix(strings.ToUpper(key), "SELECT") {
			continue
		}

		seen[key] = true

		san_perf.Explain(t, db, q.SQL)
	}
}
