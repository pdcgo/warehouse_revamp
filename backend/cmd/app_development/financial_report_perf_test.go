//go:build perfaudit

// Performance audit (the audit-rpc-performance skill) of LAPORAN KEUANGAN's two reads (#450) —
// FinancialReportIncomeStatement and FinancialReportBalanceSheet — through the REAL wired service: the seven adapters
// over every owning service's in-process handler, on the committing POOL, so the report's sources run at once as in
// production (san_testdb.DB is one connection: it would take them in turn and time their sum, not the read).
//
// THE SEED is a year of ONE busy selling team (frpSelling) and ONE busy warehouse (frpWarehouse), in every source the
// report reads, at the volumes the sources' own perf tests use — their seed SQL reproduced here (another package's
// _test.go cannot be imported), each with other teams beside them so a plan that scans every team shows:
//
//	settlement   shop_settlement_daily_reports  200 shops × 365 days, the team + one other            (analytic_perf_test.go)
//	             settlement_logs / order_settlements  100 000 orders a team, two teams             (settlement_awaiting_as_of_perf_test.go)
//	selling      orders / order_timeline_logs   ≈20 000 orders a seller-year: the team two years, four other sellers
//	                                            one                                               (order_goods_cost_total_perf_test.go)
//	liability    liability_logs                 575 000 legs over three years — ≈100 000 the warehouse's, ≈100 000 the
//	                                            selling team's courier asks and fees, the rest 15 teams' (liability_daily_perf_test.go)
//	expense      expense_records                54 800 rows a team, three years, ten teams              (expense_daily_perf_test.go)
//	fin. account financial_accounts / _logs / _daily_reports  50 accounts a team × 200 teams, 50 000 log rows (20 000 on
//	                                            the selling team's busy account), both teams' accounts × 365 days (perf_helpers_perf_test.go)
//	inventory    inventory_stock_daily_changes ≈1 460 000 rows a year (20 warehouses × 30 owners), 200 000 batches,
//	                                            2 000 transfers                                    (inventory_metric_perf_test.go)
//
// The seed is COMMITTED (the sources run on other connections, which never see an uncommitted row), so the probe REFUSES
// the shared test database: run it against its own, which san_testdb creates and migrates on demand, and drop it after.
// A second run finds the seed and reuses it.
//
//	TEST_DATABASE_URL='host=localhost port=5433 user=… password=… dbname=warehouse_test_fr_perf sslmode=disable TimeZone=Asia/Jakarta' \
//	  go test -tags perfaudit -p 1 -timeout 15m -run TestPerf_FinancialReport -v ./backend/cmd/app_development/
//
// FRP_SWEEP=1,2,4,… also times every case with at most n SOURCE CALLS in flight (a semaphore over the ports) — how the
// fan-out cap was chosen. FRP_CASES=selling|warehouse narrows the cases.
package main

import (
	"context"
	"fmt"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	financial_reportv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	financial_report_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	product_v1 "github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
	team_v1 "github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
)

const (
	frpSelling   uint64 = 9_450_501 // the busy selling team
	frpWarehouse uint64 = 9_450_502 // the busy warehouse
	frpOther     uint64 = 9_450_511 // the first of the other teams; each source's others count up from here
)

// frpSellerYear is a busy seller's orders in a year — order_goods_cost_total_perf_test.go's perfGoodsYear (the order
// metrics' busiest fixture's seller 2: 11 of its 55 keys a day, each 1 + (d+k)%9 orders created, Σ over 365 days).
func frpSellerYear() int {
	n := 0

	for d := range 365 {
		for k := 0; k < 55; k += 5 {
			n += 1 + (d+k)%9
		}
	}

	return n
}

// frpSeedStep is one statement of the seed and its arguments.
type frpSeedStep struct {
	name string
	sql  string
	args []any
}

// frpSeedSteps is the seed — every source's busiest fixture with its teams mapped onto frpSelling / frpWarehouse and
// the others, its days counted back from today (CURRENT_DATE) so "this month" and "this year" hold the busy year.
func frpSeedSteps() []frpSeedStep {
	s, w, o := frpSelling, frpWarehouse, frpOther
	perYear := frpSellerYear()

	return []frpSeedStep{
		{"teams", `INSERT INTO teams (id, type, name, team_code) VALUES (?, 'selling', 'Laporan Perf Selling', 'FRP1'),
			(?, 'warehouse', 'Laporan Perf Gudang', 'FRP2')`, []any{s, w}},

		// ── settlement: the metric's shop-day rows (analytic_perf_test.go's 200 shops, a whole year) ──
		{"settlement shop days", `INSERT INTO shop_settlement_daily_reports (day, shop_id, team_id, initial_total, fund,
			external_ads_fee, affiliate_fee, logistic_reimbursement, change, open_balance, close_balance, last_updated)
		SELECT CURRENT_DATE - d, tm.shop_base + sh, tm.id, -5000, ch + 5000, -300, -200, 100, ch, 0, 0, NOW()
		FROM (VALUES (CAST(? AS bigint), 94500000), (CAST(? AS bigint), 94600000)) tm(id, shop_base),
		     generate_series(0, 199) sh, generate_series(0, 364) d,
		     LATERAL (SELECT CAST(-((sh % 7) + 1) * 1000 + (d % 5) * 300 AS double precision) AS ch) c`, []any{s, o}},

		// ── settlement: the *Belum cair* log (settlement_awaiting_as_of_perf_test.go's seedAwaitingYear) ──
		{"settlement orders", `CREATE TABLE zz_frp_orders AS
		SELECT tm.first + g AS order_id, tm.id AS team_id, 30 + g % 5 AS shop_id,
		       CASE WHEN h < 3 THEN 'nosale' WHEN h < 18 THEN 'awaiting' WHEN h < 20 THEN 'reversed' ELSE 'paid' END AS kind,
		       g % 3 = 0 AS ads,
		       CASE WHEN h % 10 < 6 THEN 100000 - 1000 * (1 + g % 7) WHEN h % 10 < 8 THEN 100000 + 500 ELSE 100000 END
		           AS payout,
		       CURRENT_DATE - 364 + CAST(g % 365 AS int) AS sold_on,
		       CURRENT_DATE - 364 + CAST(g % 365 AS int) + 7 + CAST(g % 14 AS int) AS paid_on
		FROM (VALUES (CAST(? AS bigint), 945000000), (CAST(? AS bigint), 946000000)) tm(id, first),
		     LATERAL (SELECT g, (hashtext(g::text) & 2147483647) % 100 AS h FROM generate_series(1, 100000) g) x`,
			[]any{s, o}},
		{"settlement logs", `INSERT INTO settlement_logs (order_id, shop_id, team_id, actor_id, source_type, settlement_type,
			change, order_balance, shop_balance, unique_id, occurred_on, posted_on)
		SELECT o, sh, tm, 62, 'importer', ty, ch, 0, 0, u || '-' || tm, d, d FROM (
		    SELECT order_id, shop_id, team_id, 'initial_total', -100000::double precision, 'sale-' || order_id, sold_on
		    FROM zz_frp_orders WHERE kind <> 'nosale'
		  UNION ALL
		    SELECT order_id, shop_id, team_id, 'fund', payout, 'fund-' || order_id, paid_on
		    FROM zz_frp_orders WHERE kind IN ('paid', 'reversed', 'nosale')
		  UNION ALL
		    SELECT order_id, shop_id, team_id, 'external_ads_fee', -2000::double precision, 'ads-' || order_id, paid_on
		    FROM zz_frp_orders WHERE ads
		) AS x(o, sh, tm, ty, ch, u, d)`, nil},
		{"settlement reversals", `INSERT INTO settlement_logs (order_id, shop_id, team_id, actor_id, source_type,
			settlement_type, change, order_balance, shop_balance, unique_id, occurred_on, posted_on, reverses_id)
		SELECT l.order_id, l.shop_id, l.team_id, 61, 'manual', 'fund', -l.change, 0, 0, 'undo-' || l.id, l.posted_on + 3,
		       l.posted_on + 3, l.id
		FROM settlement_logs l JOIN zz_frp_orders o ON o.order_id = l.order_id AND o.kind = 'reversed'
		WHERE l.settlement_type = 'fund'`, nil},
		{"settlement accounts", `INSERT INTO order_settlements (order_id, initial_total, last_balance, team_id, shop_id,
			created_at, updated_at)
		SELECT o.order_id, CASE WHEN o.kind = 'nosale' THEN 0 ELSE 100000 END, SUM(l.change), o.team_id, o.shop_id,
		       o.sold_on::timestamptz, o.paid_on::timestamptz
		FROM zz_frp_orders o JOIN settlement_logs l ON l.order_id = o.order_id
		GROUP BY o.order_id, o.kind, o.team_id, o.shop_id, o.sold_on, o.paid_on`, nil},
		{"settlement scratch", `DROP TABLE zz_frp_orders`, nil},

		// ── selling: the orders and their timeline (order_goods_cost_total_perf_test.go's seedGoodsOrders) — the
		// selling team over two years, four other sellers over the last ──
		{"selling shop", `INSERT INTO shops (id, team_id, name, shop_code, marketplace) VALUES (9450900, ?, 'Perf', 'FRPS', 'shopee')`,
			[]any{s}},
		{"selling orders", `INSERT INTO orders (team_id, shop_id, status, goods_cost, warehouse_fee, total_cost,
			idempotency_key, created_at)
		SELECT sl.team, 9450900, 'completed', 10000 + (g % 50) * 1000.0,
		       CASE WHEN g % 4 = 0 THEN NULL ELSE (10000 + (g % 50) * 1000.0) * 0.025 END,
		       10000 + (g % 50) * 1000.0 + CASE WHEN g % 4 = 0 THEN 0 ELSE (10000 + (g % 50) * 1000.0) * 0.025 END,
		       'frp-' || sl.year || '-' || sl.team || '-' || g,
		       CAST(CURRENT_DATE AS timestamptz) - sl.back + (g - 1) * (interval '365 days' / ?)
		FROM (VALUES (CAST(? AS bigint), 0, interval '365 days'), (CAST(? AS bigint), 1, interval '730 days'),
		             (CAST(? AS bigint), 0, interval '365 days'), (CAST(? AS bigint), 0, interval '365 days'),
		             (CAST(? AS bigint), 0, interval '365 days'), (CAST(? AS bigint), 0, interval '365 days')) sl(team, year, back),
		     generate_series(1, ?) g`, []any{perYear, s, s, o, o + 1, o + 2, o + 3, perYear}},
		{"selling timeline", `INSERT INTO order_timeline_logs (order_id, status, note, "from", actor_id, created_at)
		SELECT o.id, m.status, '', 'selling', 7, o.created_at + m.after
		FROM orders o
		JOIN (VALUES
		    (0, 'pending', interval '0'), (0, 'processed', interval '1 hour'), (0, 'packed', interval '2 hours'),
		    (0, 'shipping', interval '3 hours'), (0, 'shipped', interval '1 day'), (0, 'completed', interval '4 days'),
		    (1, 'pending', interval '0'), (1, 'cancel', interval '1 hour'),
		    (2, 'pending', interval '0'), (2, 'processed', interval '1 hour'), (2, 'packed', interval '2 hours'),
		    (2, 'shipping', interval '3 hours'), (2, 'shipped', interval '1 day'), (2, 'return', interval '3 days'),
		    (2, 'return_completed', interval '6 days')
		) m(class, status, after)
		  ON m.class = CASE CAST(split_part(o.idempotency_key, '-', 4) AS int) % 10 WHEN 0 THEN 1 WHEN 1 THEN 2 ELSE 0 END
		WHERE o.idempotency_key LIKE 'frp-%'`, nil},

		// ── liability: three years of legs (liability_daily_perf_test.go's seedLiabilityDailyVolume), interleaved in
		// time — 4 in 23 the warehouse's fees earned, 4 in 23 the selling team's asks owed to it, the rest 15 teams' ──
		{"liability legs", `INSERT INTO liability_logs (team_id, counterparty_id, amount, source_type, source_id, reversal,
			group_id, balance_after, created_at)
		SELECT CASE WHEN g % 23 < 4 THEN CAST(? AS bigint) WHEN g % 23 < 8 THEN CAST(? AS bigint) ELSE CAST(? AS bigint) + 20 + (g % 15) END,
		       CASE WHEN g % 23 < 8 AND g % 2 = 0 THEN
		                CASE WHEN g % 23 < 4 THEN CAST(? AS bigint) ELSE CAST(? AS bigint) END
		            ELSE 9450600 + (g % 50) END,
		       CASE WHEN g % 23 BETWEEN 4 AND 7 THEN -(1000 + (g % 97) + 0.5) ELSE 1000 + (g % 97) + 0.5 END,
		       CASE WHEN g % 23 BETWEEN 4 AND 7
		                THEN (ARRAY['order_fee', 'return_incidental_fee', 'transfer_fee', 'custom_shipment_fee'])[1 + g % 4]
		            WHEN g % 3 = 0 THEN 'incidental_fee' ELSE 'order_fee' END,
		       g, FALSE, g, 0,
		       CAST(CURRENT_DATE - 1095 AS timestamptz) + (g * INTERVAL '1 day' * 1095 / 575000) + (g % 1440) * INTERVAL '1 minute'
		FROM generate_series(1, 575000) AS g`, []any{w, s, o, s, w}},
		{"liability pairs", `INSERT INTO liability_balances (team_id, counterparty_id, balance, created_at, updated_at)
		SELECT team_id, counterparty_id, 0, NOW(), NOW() FROM liability_logs GROUP BY team_id, counterparty_id
		ON CONFLICT DO NOTHING`, nil},

		// ── expense: 50 rows a day for three years, ten teams (expense_daily_perf_test.go) ──
		{"expense rows", `INSERT INTO expense_records (team_id, shop_id, kind, amount, occurred_at, note, created_by)
		SELECT tm, 0, 2 + (g % 4), 1000 + (g % 997) + 0.25, CURRENT_DATE - 1095 + (g / 50), 'perf', 1
		FROM (SELECT CAST(? AS bigint) UNION ALL SELECT CAST(? AS bigint)
		      UNION ALL SELECT CAST(? AS bigint) + 30 + k FROM generate_series(0, 7) k) teams(tm),
		     generate_series(0, 54799) AS g`, []any{s, w, o}},

		// ── financial_account: 50 accounts a team over 200 teams, a year of log rows, and the daily rows the metric
		// reads — both teams' accounts every day of the year, then other teams' (perf_helpers_perf_test.go) ──
		{"accounts", `INSERT INTO financial_accounts (team_id, type, provider, status, account_number, name, holder_name,
			balance, created_at, updated_at)
		SELECT tm, 'bank_account', (ARRAY['bca', 'bni', 'jago', 'shopeepay'])[1 + i % 4],
		       CASE WHEN i % 10 = 9 THEN 'archived' ELSE 'active' END, 'P' || tm || '-' || i, 'Account ' || tm || '-' || i,
		       'PT Perf', 1000000 + i * 1000, NOW(), NOW()
		FROM (SELECT CAST(? AS bigint) UNION ALL SELECT CAST(? AS bigint)
		      UNION ALL SELECT 9450600 + k FROM generate_series(0, 197) k) teams(tm),
		     generate_series(0, 49) i`, []any{s, w}},
		{"account logs", `INSERT INTO financial_account_logs (team_id, account_id, change_type, change, balance_after,
			description, occurred_at, created_at, expense_id)
		SELECT a.team_id, a.id,
		       (ARRAY['withdrawal', 'restock', 'expense', 'transfer', 'capital', 'ads_expense'])[1 + g % 6],
		       (g % 11 - 5) * 10000, 1000000 + g, 'seeded for the perf audit', NOW() - (g % 365) * interval '1 day', NOW(), 0
		FROM generate_series(0, 49999) g
		JOIN financial_accounts a ON a.id = CASE
		    WHEN g < 20000 THEN (SELECT id FROM financial_accounts WHERE team_id = CAST(? AS bigint) AND account_number = ?)
		    ELSE (SELECT MIN(id) FROM financial_accounts) + (g * 7919) % 10000 END`,
			[]any{s, "P" + strconv.FormatUint(s, 10) + "-0"}},
		{"account days", `INSERT INTO financial_account_daily_reports (day, account_id, team_id, withdrawal, restock, capital,
			opening_balance, change, open_balance, close_balance, last_updated)
		SELECT CURRENT_DATE - d, a.id, a.team_id, 10000, -5000, CASE WHEN d % 30 = 0 THEN 2000 ELSE 0 END,
		       CASE WHEN d = 364 THEN 1000000 ELSE 0 END, 5000, 1000000 - d * 5000, 1005000 - d * 5000, NOW()
		FROM financial_accounts a, generate_series(0, 364) d
		WHERE a.team_id IN (?, ?) OR (a.team_id BETWEEN 9450600 AND 9450797 AND a.id % 74 = 0)`, []any{s, w}},

		// ── inventory: a busy year of stock changes, batches and transfers (inventory_metric_perf_test.go's
		// perfStockReportBackground) — the warehouse one of twenty, the selling team one owner of thirty ──
		{"stock changes", `INSERT INTO inventory_stock_daily_changes
		    (day, warehouse_id, team_id, product_id, supplier_id, change_type, change_count, change_value)
		SELECT CURRENT_DATE - d, CASE WHEN g % 20 = 0 THEN CAST(? AS bigint) ELSE 9450530 + (g % 20) END,
		       CASE WHEN g % 30 = 0 THEN CAST(? AS bigint) ELSE 9450560 + (g % 30) END,
		       1000 + ((g * 7 + d) % 10000), g % 25, ty,
		       CASE WHEN ty IN ('restock', 'transfer_in', 'return', 'found') THEN 5 + g % 20
		            WHEN ty = 'revaluation' THEN 0 ELSE -(1 + g % 3) END,
		       CASE WHEN ty IN ('restock', 'transfer_in', 'return', 'found') THEN (5 + g % 20) * 15000.0
		            WHEN ty = 'revaluation' THEN 2500.0 ELSE -(1 + g % 3) * 15000.0 END
		FROM generate_series(0, 364) d CROSS JOIN generate_series(1, 4000) g
		CROSS JOIN LATERAL (SELECT (ARRAY['order','order','order','order','order','order','order','order','restock',
		    'transfer_out','transfer_in','return','sample','lost','found','revaluation'])[1 + ((g / 20) % 16)] AS ty) t
		ON CONFLICT DO NOTHING`, []any{w, s}},
		{"stock transactions", `INSERT INTO inventory_transactions (warehouse_id, team_id, tx_type, description)
		SELECT CASE WHEN g % 20 = 0 THEN CAST(? AS bigint) ELSE 9450530 + (g % 20) END,
		       CASE WHEN g % 30 = 0 THEN CAST(? AS bigint) ELSE 9450560 + (g % 30) END, 'restock', 'frp-ready'
		FROM generate_series(1, 20000) g`, []any{w, s}},
		{"batches", `INSERT INTO batches (warehouse_id, team_id, product_id, transaction_id, supplier_id, price_unit,
			stock_count, stock_valuation, init_stock_count, init_stock_valuation)
		SELECT t.warehouse_id, t.team_id, 1000 + ((t.id * 10 + k) % 10000), t.id, (t.id + k) % 25, 15000, 1 + k,
		       (1 + k) * 15000, 1 + k, (1 + k) * 15000
		FROM inventory_transactions t CROSS JOIN generate_series(0, 9) k WHERE t.description = 'frp-ready'`, nil},
		{"transfer transactions", `INSERT INTO inventory_transactions (warehouse_id, team_id, tx_type, description, created_at)
		SELECT CASE WHEN g % 19 = 0 THEN CAST(? AS bigint) ELSE 9450530 + (g % 19) END,
		       CASE WHEN g % 30 = 0 THEN CAST(? AS bigint) ELSE 9450560 + (g % 30) END, 'transfer_out',
		       'frp-transfer-' || g, NOW() - ((g % 365) || ' days')::interval
		FROM generate_series(1, 2000) g`, []any{w, s}},
		{"transfers", `INSERT INTO warehouse_transfers (team_id, from_warehouse_id, to_warehouse_id, status,
			outbound_transaction_id, created_at, accepted_at, cancelled_at)
		SELECT t.team_id, t.warehouse_id, t.warehouse_id + 1,
		       CASE WHEN g % 20 = 0 THEN 'shipped' WHEN g % 20 = 1 THEN 'cancel' ELSE 'accepted' END, t.id, t.created_at,
		       CASE WHEN g % 20 > 1 THEN t.created_at + ((2 + g % 3) || ' days')::interval END,
		       CASE WHEN g % 20 = 1 THEN t.created_at + interval '1 day' END
		FROM inventory_transactions t CROSS JOIN LATERAL (SELECT substring(t.description from 14)::int AS g) n
		WHERE t.description LIKE 'frp-transfer-%'`, nil},
		{"transfer legs", `INSERT INTO batch_logs (warehouse_id, team_id, batch_id, transaction_id, change_type, change_count,
			change_valuation, stock_count_after, stock_valuation_after, price_unit_after, created_at)
		SELECT t.warehouse_id, t.team_id, b.id, t.id, 'transfer_out', -2, -30000, 0, 0, 15000, t.created_at
		FROM inventory_transactions t
		CROSS JOIN LATERAL (SELECT id FROM batches WHERE warehouse_id = t.warehouse_id ORDER BY id LIMIT 2) b
		WHERE t.description LIKE 'frp-transfer-%'`, nil},
	}
}

// frpTables are the tables the seed writes — VACUUM ANALYZEd once it is in, and counted for the log.
var frpTables = []string{"shop_settlement_daily_reports", "settlement_logs", "order_settlements", "orders",
	"order_timeline_logs", "liability_logs", "liability_balances", "expense_records", "financial_accounts",
	"financial_account_logs", "financial_account_daily_reports", "inventory_stock_daily_changes",
	"inventory_transactions", "batches", "warehouse_transfers", "batch_logs", "teams"}

// frpSeed writes the seed once, committed, in one transaction (a failed step leaves nothing), then VACUUM ANALYZEs.
// Only a database named for it (`…_perf`) is seeded: this seed is committed, and every other test database's tests
// assume their tables hold no committed rows.
func frpSeed(t *testing.T, db *gorm.DB) {
	t.Helper()

	var name string

	err := db.Raw(`SELECT current_database()`).Scan(&name).Error
	if err != nil {
		t.Fatal(err)
	}

	if !strings.HasSuffix(name, "_perf") {
		t.Skip("this probe COMMITS a 4-million-row seed: point TEST_DATABASE_URL at a database of its own whose name " +
			"ends in _perf (dbname=warehouse_test_fr_perf) on the go test line, and drop it after")
	}

	var seeded bool

	err = db.Raw(`SELECT EXISTS (SELECT 1 FROM teams WHERE id = ?)`, frpSelling).Scan(&seeded).Error
	if err != nil {
		t.Fatal(err)
	}

	if !seeded {
		err = db.Transaction(func(tx *gorm.DB) error {
			for _, step := range frpSeedSteps() {
				began := time.Now()

				stepErr := tx.Exec(step.sql, step.args...).Error
				if stepErr != nil {
					return fmt.Errorf("%s: %w", step.name, stepErr)
				}

				t.Logf("seed %s: %v", step.name, time.Since(began).Round(time.Millisecond))
			}

			return nil
		})
		if err != nil {
			t.Fatalf("seed: %v", err)
		}

		for _, table := range frpTables {
			err = db.Exec(`VACUUM ANALYZE ` + table).Error
			if err != nil {
				t.Fatalf("vacuum %s: %v", table, err)
			}
		}
	}

	counts := make([]string, 0, len(frpTables))

	for _, table := range frpTables {
		var n int64

		err = db.Raw(`SELECT COUNT(*) FROM ` + table).Scan(&n).Error
		if err != nil {
			t.Fatal(err)
		}

		counts = append(counts, table+"="+strconv.FormatInt(n, 10))
	}

	t.Logf("seed (seller-year %d orders): %s", frpSellerYear(), strings.Join(counts, " "))
}

// ── the timed ports ─────────────────────────────────────────────────────────────────────────────────────────────────

// frpClock times every port call by source and span, and — in a sweep — holds at most `sem`'s size of them in flight.
type frpClock struct {
	mu    sync.Mutex
	calls map[string]time.Duration
	sem   chan struct{}
}

func (c *frpClock) reset(limit int) {
	c.mu.Lock()
	defer c.mu.Unlock()

	c.calls = map[string]time.Duration{}
	c.sem = nil

	if limit > 0 {
		c.sem = make(chan struct{}, limit)
	}
}

func frpTimed[T any](c *frpClock, source string, call func() (T, error)) (T, error) {
	c.mu.Lock()
	sem := c.sem
	c.mu.Unlock()

	if sem != nil {
		sem <- struct{}{}
		defer func() { <-sem }()
	}

	began := time.Now()
	out, err := call()
	took := time.Since(began)

	c.mu.Lock()
	c.calls[source] = took
	c.mu.Unlock()

	return out, err
}

// slowest is the run's slowest source call, and the sum of every call — the serial cost the fan-out overlaps.
func (c *frpClock) slowest() (string, time.Duration, time.Duration, int) {
	c.mu.Lock()
	defer c.mu.Unlock()

	name, worst, sum := "", time.Duration(0), time.Duration(0)

	for source, took := range c.calls {
		sum += took

		if took > worst {
			name, worst = source, took
		}
	}

	return name, worst, sum, len(c.calls)
}

func frpSpan(w financial_report_v1.Window) string { return w.From + ".." + w.To }

type frpSettlement struct {
	c *frpClock
	financial_report_v1.SettlementReader
}

func (p frpSettlement) SettlementSummary(ctx context.Context, team uint64, w financial_report_v1.Window) (financial_report_v1.SettlementSummary, error) {
	return frpTimed(p.c, "settlement metric "+frpSpan(w), func() (financial_report_v1.SettlementSummary, error) {
		return p.SettlementReader.SettlementSummary(ctx, team, w)
	})
}

func (p frpSettlement) OrderSettlementAwaitingAsOf(ctx context.Context, team uint64, day string) (financial_report_v1.SettlementAwaiting, error) {
	return frpTimed(p.c, "settlement awaiting "+day, func() (financial_report_v1.SettlementAwaiting, error) {
		return p.SettlementReader.OrderSettlementAwaitingAsOf(ctx, team, day)
	})
}

type frpExpense struct {
	c *frpClock
	financial_report_v1.ExpenseReader
}

func (p frpExpense) ExpenseDaily(ctx context.Context, team uint64, w financial_report_v1.Window) (financial_report_v1.ExpenseTotals, error) {
	return frpTimed(p.c, "expense "+frpSpan(w), func() (financial_report_v1.ExpenseTotals, error) {
		return p.ExpenseReader.ExpenseDaily(ctx, team, w)
	})
}

type frpLiability struct {
	c *frpClock
	financial_report_v1.LiabilityReader
}

func (p frpLiability) LiabilityDaily(ctx context.Context, team uint64, w financial_report_v1.Window) (financial_report_v1.LiabilityTotals, error) {
	return frpTimed(p.c, "liability daily "+frpSpan(w), func() (financial_report_v1.LiabilityTotals, error) {
		return p.LiabilityReader.LiabilityDaily(ctx, team, w)
	})
}

func (p frpLiability) LiabilityPositionAsOf(ctx context.Context, team uint64, day string) (financial_report_v1.LiabilityPosition, error) {
	return frpTimed(p.c, "liability position "+day, func() (financial_report_v1.LiabilityPosition, error) {
		return p.LiabilityReader.LiabilityPositionAsOf(ctx, team, day)
	})
}

type frpOrders struct {
	c *frpClock
	financial_report_v1.OrderReader
}

func (p frpOrders) OrderGoods(ctx context.Context, team uint64, w financial_report_v1.Window) (financial_report_v1.OrderGoods, error) {
	return frpTimed(p.c, "orders goods "+frpSpan(w), func() (financial_report_v1.OrderGoods, error) {
		return p.OrderReader.OrderGoods(ctx, team, w)
	})
}

type frpInventory struct {
	c *frpClock
	financial_report_v1.InventoryReader
}

func (p frpInventory) InventoryValueAsOf(ctx context.Context, team uint64, day string) (financial_report_v1.InventoryValue, error) {
	return frpTimed(p.c, "inventory "+day, func() (financial_report_v1.InventoryValue, error) {
		return p.InventoryReader.InventoryValueAsOf(ctx, team, day)
	})
}

type frpAccounts struct {
	c *frpClock
	financial_report_v1.FinancialAccountReader
}

func (p frpAccounts) AccountSummary(ctx context.Context, team uint64, w financial_report_v1.Window) (financial_report_v1.AccountSummary, error) {
	return frpTimed(p.c, "accounts summary "+frpSpan(w), func() (financial_report_v1.AccountSummary, error) {
		return p.FinancialAccountReader.AccountSummary(ctx, team, w)
	})
}

func (p frpAccounts) FinancialAccountShippingTotal(ctx context.Context, team uint64, w financial_report_v1.Window) (financial_report_v1.AccountShipping, error) {
	return frpTimed(p.c, "accounts shipping "+frpSpan(w), func() (financial_report_v1.AccountShipping, error) {
		return p.FinancialAccountReader.FinancialAccountShippingTotal(ctx, team, w)
	})
}

// ── the probe ───────────────────────────────────────────────────────────────────────────────────────────────────────

type frpCase struct {
	name    string
	team    uint64
	ctx     context.Context
	group   analytic_basev1.GroupType
	from    string
	balance bool
	want    teamv1.TeamType
}

func frpCases() []frpCase {
	selling := fraAs(amSellOwner, role_basev1.Role_ROLE_SELLING_OWNER)
	warehouse := fraAs(amWhOwner, role_basev1.Role_ROLE_WAREHOUSE_OWNER)
	month, year := fraDay(fraMonth(0)), fraDay(fraJanuary())
	// A DAY (Harian, #455): today so far, and a busy past day — the 10th of last month.
	today, pastDay := fraDay(fraToday()), fraDay(fraMonth(1).AddDate(0, 0, 9))

	cases := []frpCase{}

	for _, team := range []struct {
		name string
		id   uint64
		ctx  context.Context
		want teamv1.TeamType
	}{
		{"selling", frpSelling, selling, teamv1.TeamType_TEAM_TYPE_SELLING},
		{"warehouse", frpWarehouse, warehouse, teamv1.TeamType_TEAM_TYPE_WAREHOUSE},
	} {
		filter := os.Getenv("FRP_CASES")
		if filter != "" && !strings.Contains(filter, team.name) {
			continue
		}

		for _, read := range []struct {
			name    string
			balance bool
		}{{"IncomeStatement", false}, {"BalanceSheet", true}} {
			cases = append(cases,
				frpCase{read.name + " " + team.name + " MONTHLY", team.id, team.ctx, frMonthly, month, read.balance, team.want},
				frpCase{read.name + " " + team.name + " YEARLY", team.id, team.ctx, frYearly, year, read.balance, team.want},
				frpCase{read.name + " " + team.name + " DAILY today", team.id, team.ctx, frDaily, today, read.balance, team.want},
				frpCase{read.name + " " + team.name + " DAILY a past day", team.id, team.ctx, frDaily, pastDay, read.balance, team.want},
			)
		}
	}

	return cases
}

func TestPerf_FinancialReport(t *testing.T) {
	pool := san_testdb.Pool(t)
	frpSeed(t, pool)

	db, probe := san_perf.Wrap(pool)
	clock := &frpClock{}
	clock.reset(0)

	accounts := financial_account_v1.NewService(db, nil, nil, nil)
	teams := team_v1.NewService(db, nil, nil)
	products := product_v1.NewService(db, NewProductHistory(db), ioiTeamCodes{db: db}, NewProductStockNarrower(db), NewProductCategoryTree(db), nil)

	report := financial_report_v1.NewService(
		frpSettlement{clock, NewFinancialReportSettlement(settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil))},
		frpExpense{clock, NewFinancialReportExpense(expense_v1.NewService(db, nil, NewExpensePayingAccounts(accounts), NewExpenseTeamSides(db), xaShops{}))},
		frpLiability{clock, NewFinancialReportLiability(liability_v1.NewService(db, nil, nil, NewLiabilityTeamNamer(teams)))},
		frpOrders{clock, NewFinancialReportOrders(selling_v1.NewAnalytic(db, nil))},
		frpInventory{clock, NewFinancialReportInventory(inventory_v1.NewService(db, &ioiLedger{}, nil, ioiSuppliers{}, nil, NewInventoryProductReader(products),
			nil, nil, NewInventoryReturnOrders(db), ioiPeople{}))},
		frpAccounts{clock, NewFinancialReportAccounts(accounts)},
		NewFinancialReportTeams(teams),
	)

	read := func(c frpCase) error {
		if c.balance {
			res, err := report.FinancialReportBalanceSheet(c.ctx, connect.NewRequest(&financial_reportv1.FinancialReportBalanceSheetRequest{
				TeamId: c.team, GroupBy: c.group, From: c.from,
			}))
			if err != nil {
				return err
			}

			if res.Msg.GetTeamType() != c.want {
				t.Fatalf("%s: team type %s", c.name, res.Msg.GetTeamType())
			}

			return nil
		}

		res, err := report.FinancialReportIncomeStatement(c.ctx, connect.NewRequest(&financial_reportv1.FinancialReportIncomeStatementRequest{
			TeamId: c.team, GroupBy: c.group, From: c.from,
		}))
		if err != nil {
			return err
		}

		if res.Msg.GetTeamType() != c.want {
			t.Fatalf("%s: team type %s", c.name, res.Msg.GetTeamType())
		}

		return nil
	}

	// measure: a warm-up, then five runs — the median wall, the statements, the slowest source (most often the slowest,
	// with its median time), the sources' summed time (what the fan-out overlaps) and the run's slowest statements.
	measure := func(label string, limit int, c frpCase, statements bool) time.Duration {
		clock.reset(limit)

		err := read(c)
		if err != nil {
			t.Fatalf("%s warm-up: %v", c.name, err)
		}

		walls := make([]time.Duration, 0, 5)
		sums := make([]time.Duration, 0, 5)
		slowest := map[string][]time.Duration{}
		count, sources := 0, 0

		for range 5 {
			clock.reset(limit)
			probe.Reset()

			wall, _ := probe.Measure(func() { err = read(c) })
			if err != nil {
				t.Fatalf("%s: %v", c.name, err)
			}

			name, worst, sum, n := clock.slowest()
			walls = append(walls, wall)
			sums = append(sums, sum)
			slowest[name] = append(slowest[name], worst)
			count, sources = probe.Count(), n
		}

		top := ""
		for name, ds := range slowest {
			if top == "" || len(ds) > len(slowest[top]) {
				top = name
			}
		}

		wall := san_perf.Median(walls)
		t.Logf("PERF [%s] %s: median wall %v (runs %v) · %d statements · %d source calls (Σ %v) · slowest source %s %v (%d/5)",
			label, c.name, wall.Round(time.Millisecond), frpRound(walls), count, sources,
			san_perf.Median(sums).Round(time.Millisecond), top, san_perf.Median(slowest[top]).Round(time.Millisecond),
			len(slowest[top]))

		// FRP_SOURCES=1: every source call of the last run, slowest first — where the time goes.
		if os.Getenv("FRP_SOURCES") != "" {
			clock.mu.Lock()
			names := make([]string, 0, len(clock.calls))
			for name := range clock.calls {
				names = append(names, name)
			}

			sort.Slice(names, func(i, j int) bool { return clock.calls[names[i]] > clock.calls[names[j]] })

			for _, name := range names {
				t.Logf("  SOURCE %v  %s", clock.calls[name].Round(time.Millisecond), name)
			}
			clock.mu.Unlock()
		}

		if statements {
			qs := probe.Queries()
			sort.Slice(qs, func(i, j int) bool { return qs[i].Duration > qs[j].Duration })

			for i, q := range qs {
				if i == 5 {
					break
				}

				t.Logf("  SQL %v  %.170s", q.Duration.Round(time.Millisecond), strings.Join(strings.Fields(q.SQL), " "))

				// FRP_EXPLAIN=n: the plan of the n slowest statements — on the pool, which sees the committed seed
				// (the interpolated text, so the CUSTOM plan; the generic one is the sources' own perf tests').
				depth, _ := strconv.Atoi(os.Getenv("FRP_EXPLAIN"))
				if i < depth {
					var plan []string

					// The goods read runs with jit off in its own transaction (OrderGoodsCostTotal's pin): so does its plan.
					err = pool.Transaction(func(tx *gorm.DB) error {
						if strings.Contains(q.SQL, "goods_cost") {
							jitErr := tx.Exec(`SET LOCAL jit = off`).Error
							if jitErr != nil {
								return jitErr
							}
						}

						return tx.Raw(`EXPLAIN (ANALYZE, BUFFERS) ` + q.SQL).Scan(&plan).Error
					})
					if err != nil {
						t.Fatalf("explain: %v", err)
					}

					for _, line := range plan {
						t.Logf("    PLAN %s", line)
					}
				}
			}
		}

		return wall
	}

	cases := frpCases()

	// FRP_SWEEP replaces the as-built pass with one pass per listed cap, in order — 0 is uncapped (as built).
	sweep := os.Getenv("FRP_SWEEP")
	if sweep == "" {
		for _, c := range cases {
			measure("as built", 0, c, true)
		}

		return
	}

	for _, field := range strings.Split(sweep, ",") {
		limit, err := strconv.Atoi(strings.TrimSpace(field))
		if err != nil {
			t.Fatalf("FRP_SWEEP: %v", err)
		}

		label := "uncapped"
		if limit > 0 {
			label = "≤ " + strconv.Itoa(limit) + " in flight"
		}

		for _, c := range cases {
			measure(label, limit, c, false)
		}
	}
}

func frpRound(ds []time.Duration) []time.Duration {
	out := make([]time.Duration, 0, len(ds))
	for _, d := range ds {
		out = append(out, d.Round(time.Millisecond))
	}

	return out
}

// TestPerf_FinancialReportSourcesOnOneConnection times the report's heaviest source calls ONE BY ONE ON ONE
// CONNECTION — the driver prepares every statement, and from the sixth execution on a connection Postgres may reuse a
// GENERIC plan. A source whose time jumps at the sixth call has a plan-cache cliff, not a load problem; the pool keeps
// two idle connections, so production's reads land on those plans soon. Same seed as TestPerf_FinancialReport.
func TestPerf_FinancialReportSourcesOnOneConnection(t *testing.T) {
	pool := san_testdb.Pool(t)
	frpSeed(t, pool)

	ctx := context.Background()

	sqlDB, err := pool.DB()
	if err != nil {
		t.Fatal(err)
	}

	conn, err := sqlDB.Conn(ctx)
	if err != nil {
		t.Fatal(err)
	}

	defer func() { _ = conn.Close() }()

	one, err := gorm.Open(postgres.New(postgres.Config{Conn: conn}), &gorm.Config{Logger: logger.Discard})
	if err != nil {
		t.Fatal(err)
	}

	accounts := financial_account_v1.NewService(one, nil, nil, nil)
	teams := team_v1.NewService(one, nil, nil)
	products := product_v1.NewService(one, NewProductHistory(one), ioiTeamCodes{db: one}, NewProductStockNarrower(one), NewProductCategoryTree(one), nil)

	expense := NewFinancialReportExpense(expense_v1.NewService(one, nil, NewExpensePayingAccounts(accounts), NewExpenseTeamSides(one), xaShops{}))
	liability := NewFinancialReportLiability(liability_v1.NewService(one, nil, nil, NewLiabilityTeamNamer(teams)))
	settlement := NewFinancialReportSettlement(settlement_v1.NewService(one, nil, nil, nil, nil, nil, nil))
	orders := NewFinancialReportOrders(selling_v1.NewAnalytic(one, nil))
	inventory := NewFinancialReportInventory(inventory_v1.NewService(one, &ioiLedger{}, nil, ioiSuppliers{}, nil, NewInventoryProductReader(products),
		nil, nil, NewInventoryReturnOrders(one), ioiPeople{}))

	year := financial_report_v1.Window{From: fraDay(fraJanuary()), To: fraDay(fraJanuary().AddDate(1, 0, -1))}
	long := financial_report_v1.Window{From: financial_report_v1.BooksStart, To: fraDay(fraMonth(1).AddDate(0, 0, -1))}
	yearEnd, lastYearEnd := year.To, fraDay(fraJanuary().AddDate(0, 0, -1))
	selling := fraAs(amSellOwner, role_basev1.Role_ROLE_SELLING_OWNER)

	calls := []struct {
		name string
		call func() error
	}{
		{"expense, the warehouse, this year", func() error {
			_, err := expense.ExpenseDaily(ctx, frpWarehouse, year)
			return err
		}},
		{"expense, the selling team, books' start → the month before last", func() error {
			_, err := expense.ExpenseDaily(ctx, frpSelling, long)
			return err
		}},
		{"liability daily, the warehouse, this year", func() error {
			_, err := liability.LiabilityDaily(ctx, frpWarehouse, year)
			return err
		}},
		{"liability daily, the selling team, books' start → the month before last", func() error {
			_, err := liability.LiabilityDaily(ctx, frpSelling, long)
			return err
		}},
		{"settlement awaiting, the selling team, this year's end", func() error {
			_, err := settlement.OrderSettlementAwaitingAsOf(ctx, frpSelling, yearEnd)
			return err
		}},
		{"orders goods, the selling team, books' start → the month before last", func() error {
			_, err := orders.OrderGoods(ctx, frpSelling, long)
			return err
		}},
		{"inventory, the selling team, last year's end", func() error {
			_, err := inventory.InventoryValueAsOf(selling, frpSelling, lastYearEnd)
			return err
		}},
	}

	for _, c := range calls {
		walls := make([]time.Duration, 0, 9)

		for range 9 {
			began := time.Now()

			err = c.call()
			if err != nil {
				t.Fatalf("%s: %v", c.name, err)
			}

			walls = append(walls, time.Since(began))
		}

		t.Logf("ONE CONNECTION %s: calls 1–9 %v · median of 1–5 %v, of 6–9 %v", c.name, frpRound(walls),
			san_perf.Median(walls[:5]).Round(time.Millisecond), san_perf.Median(walls[5:]).Round(time.Millisecond))
	}

	// Which plans the connection's prepared statements ran: a generic count past 0 is the reused plan.
	var plans []struct {
		Statement    string
		GenericPlans int64
		CustomPlans  int64
	}

	err = one.Raw(`SELECT left(regexp_replace(statement, '\s+', ' ', 'g'), 110) AS statement, generic_plans, custom_plans
FROM pg_prepared_statements WHERE generic_plans + custom_plans >= 9 ORDER BY generic_plans DESC`).Scan(&plans).Error
	if err != nil {
		t.Fatal(err)
	}

	for _, p := range plans {
		t.Logf("ONE CONNECTION PLANS generic %d · custom %d · %s", p.GenericPlans, p.CustomPlans, p.Statement)
	}
}
