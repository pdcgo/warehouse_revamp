//go:build perfaudit

package inventory_v1_test

import (
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// THE CORRECTION UNITS ON THE LISTS (backlog #479, restock.md given 86: *missing items shown on its row*): ONE grouped
// statement per page over the page's accepted restocks, by `restock_count_corrections_restock_idx` (restock_id, id). The
// book is perfProblemBook's (50 000 restocks, 4 in 5 accepted, 150 000 lines, ≈ 20 800 door rows) plus a Koreksi Jumlah
// Terima on the first line of one accepted restock in ten of each team (10 → 8; a team holds every fifth id), every
// third of those corrected again (8 → 9). The list is timed WITHOUT and WITH the fill on this one seed in one process —
// without/with, then with/without, 7 runs each — and logs per case the statement count, both medians, how many rows
// carry units, and the new statement's plan.
func TestPerf_RestockRequestListCorrectionCounts(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	quiet := db.Session(&gorm.Session{Logger: logger.Discard})
	perfProblemBook(t, db)

	const columns = `restock_id, restock_item_id, product_id, warehouse_id, team_id, transaction_id, batch_id, placement_id,
		from_count, to_count, units_out, price_unit, total, reason`

	const from = `FROM restocks r
		JOIN LATERAL (SELECT id, product_id FROM restock_items WHERE restock_id = r.id ORDER BY id LIMIT 1) i ON TRUE
		CROSS JOIN (SELECT id FROM inventory_transactions WHERE description = 'perf-479') a
		CROSS JOIN (SELECT b.id FROM batches b JOIN inventory_transactions x ON x.id = b.transaction_id
		            WHERE x.description = 'perf-479') b
		CROSS JOIN (SELECT id FROM placements WHERE description = 'perf-479') p
		WHERE r.status = 'accepted'`

	for _, statement := range []string{
		`INSERT INTO inventory_transactions (warehouse_id, team_id, tx_type, create_by_user_id, description)
		 VALUES (900, 2, 'adjustment', 1, 'perf-479')`,
		`INSERT INTO placements (warehouse_id, code, name, description) VALUES (900, 'perf-479', 'perf-479', 'perf-479')`,
		`INSERT INTO batches (warehouse_id, team_id, product_id, transaction_id, price_unit, stock_count, stock_valuation,
		                      init_stock_count, init_stock_valuation)
		 SELECT 900, 2, 20000, id, 10000, 0, 0, 10, 100000 FROM inventory_transactions WHERE description = 'perf-479'`,
		`INSERT INTO restock_count_corrections (` + columns + `)
		 SELECT r.id, i.id, i.product_id, r.warehouse_id, r.team_id, a.id, b.id, p.id, 10, 8, 2, 10000, 20000, 'perf' ` +
			from + ` AND (r.id / 5) % 10 = 0`,
		`INSERT INTO restock_count_corrections (` + columns + `)
		 SELECT r.id, i.id, i.product_id, r.warehouse_id, r.team_id, a.id, b.id, p.id, 8, 9, -1, 10000, -10000, 'perf' ` +
			from + ` AND (r.id / 5) % 30 = 0`,
		`ANALYZE restock_count_corrections`,
	} {
		err := quiet.Exec(statement).Error
		if err != nil {
			t.Fatalf("seed: %v\n%s", err, statement)
		}
	}

	var corrections int64

	err := quiet.Raw(`SELECT COUNT(*) FROM restock_count_corrections`).Scan(&corrections).Error
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	t.Logf("seeded %d correction rows", corrections)

	svc := newService(t, db)
	ctx := ctxUser(7)

	for _, c := range perfProblemCases() {
		res, err := svc.RestockRequestList(ctx, connect.NewRequest(c.req))
		if err != nil {
			t.Fatalf("%s warm-up: %v", c.name, err)
		}

		corrected := 0

		for _, item := range res.Msg.GetItems() {
			for _, r := range item.GetRestockRequest().GetMapData() {
				for _, line := range r.GetItems() {
					if line.GetMissingByCorrection() != 0 {
						corrected++

						break
					}
				}
			}
		}

		var without, with []time.Duration

		queriesWithout, queriesWith := 0, 0

		measure := func(fill bool) {
			for range 7 {
				probe.Reset()

				run := func() {
					_, err = svc.RestockRequestList(ctx, connect.NewRequest(c.req))
				}

				if fill {
					wall, _ := probe.Measure(run)
					with = append(with, wall)
					queriesWith = probe.Count()
				} else {
					inventory_v1.WithoutRestockListCorrectionCounts(func() {
						wall, _ := probe.Measure(run)
						without = append(without, wall)
						queriesWithout = probe.Count()
					})
				}

				if err != nil {
					t.Fatalf("%s: %v", c.name, err)
				}
			}
		}

		measure(false)
		measure(true)
		measure(true)
		measure(false)

		t.Logf("%s: %d → %d queries, MEDIAN wall %v → %v, %d of %d rows with correction units", c.name,
			queriesWithout, queriesWith, san_perf.Median(without), san_perf.Median(with), corrected, len(res.Msg.GetIds()))

		probe.Reset()

		_, err = svc.RestockRequestList(ctx, connect.NewRequest(c.req))
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}

		for _, q := range probe.Queries() {
			if strings.Contains(q.SQL, "restock_count_corrections") {
				t.Logf("%s — the correction units, %v:", c.name, q.Duration)
				san_perf.Explain(t, db, q.SQL)
			}
		}
	}
}
