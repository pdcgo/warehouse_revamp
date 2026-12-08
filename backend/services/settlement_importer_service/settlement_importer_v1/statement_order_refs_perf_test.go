//go:build perfaudit

// go test -tags perfaudit -run TestPerf_SettlementLogIdsByOrderRef -v ./backend/services/settlement_importer_service/settlement_importer_v1/
package settlement_importer_v1_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// perfOrderRefLinesPerFile — a YEAR of a big team's statement lines: each of the audited team's 3,650 daily files
// (perfSeed: 10 shops × 365 days) gets 250 lines in perfLine's Shopee mix — per 100: 4 held, 6 skipped withdrawals (no
// ref), 8 posted to the shop because the ref found no order, 1 for several orders, 7 already there, the rest posted to
// their order. 912,500 lines beside perfSeed's 51,500 — the search reads only the 9% a shop row came from.
const perfOrderRefLinesPerFile = 250

// shopRefIndex is 00007's index, created here when the migration has not made it (the AFTER pass needs it either way).
const shopRefIndex = `CREATE INDEX IF NOT EXISTS uploaded_file_lines_shop_ref_idx ON uploaded_file_lines (uploaded_file_id)
    INCLUDE (order_ref, settlement_log_id) WHERE outcome = 'posted' AND reason IN ('no_order', 'several_orders')`

// ENTRI TOKO'S SEARCH OVER THE ORDER REF (shop-entries-search-the-reference) — the importer's new read, asked once per
// search, at a year's volume: a whole ref, a part of one, a SHORT part every ref shares (the worst answer — every shop
// row the team's refs posted), one shop, the root team, no match. AFTER and BEFORE uploaded_file_lines_shop_ref_idx
// (the BEFORE pass drops it inside the test's transaction), and the table's two writers — the file import and the
// extension's sync — timed in the same process with and without it (a-pure-index-is-added-without-asking).
func TestPerf_SettlementLogIdsByOrderRef(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	vol := perfSeed(t, db)

	// A session of its own logger, so the probe never records (or later EXPLAINs) the seed.
	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	err := quiet.Exec(`
INSERT INTO uploaded_file_lines (uploaded_file_id, line_no, sheet, unique_id, order_ref, description, settlement_type,
                                 change, outcome, reason, order_id, settlement_log_id, created_at)
SELECT f.id, g, 'Rincian Transaksi', 'bulk:' || f.id || ':' || g,
       CASE WHEN g % 100 < 10 THEN '' ELSE '26' || lpad((f.id * 1000 + g)::text, 9, '0') || 'AB' END,
       'Penghasilan dari Pesanan', 'fund', 10000 + g,
       CASE WHEN g % 100 < 4 THEN 'held' WHEN g % 100 < 10 THEN 'skipped' WHEN g % 100 BETWEEN 19 AND 25 THEN 'existing'
            ELSE 'posted' END,
       CASE WHEN g % 100 < 4 THEN 'unmapped_type' WHEN g % 100 < 10 THEN 'failed_withdrawal'
            WHEN g % 100 < 18 THEN 'no_order' WHEN g % 100 = 18 THEN 'several_orders' ELSE '' END,
       CASE WHEN g % 100 >= 26 THEN 500000 + g ELSE 0 END,
       CASE WHEN g % 100 < 10 THEN 0 ELSE f.id * 1000 + g END,
       NOW()
FROM uploaded_files AS f, generate_series(1, ?) AS g
WHERE f.team_id = ?`, perfOrderRefLinesPerFile, team).Error
	if err != nil {
		t.Fatalf("seed a year of lines: %v", err)
	}

	err = quiet.Exec(shopRefIndex).Error
	if err != nil {
		t.Fatalf("the index: %v", err)
	}

	err = quiet.Exec(`ANALYZE uploaded_file_lines`).Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	var counts struct {
		Lines     int64
		ShopLines int64
	}

	err = quiet.Raw(`SELECT COUNT(*) AS lines,
		COUNT(*) FILTER (WHERE outcome = 'posted' AND reason IN ('no_order', 'several_orders')) AS shop_lines
		FROM uploaded_file_lines`).Scan(&counts).Error
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	t.Logf("PERF| seeded %d files, %d lines in all (%d the audited team's year), %d posted to a shop for their ref",
		vol.files, counts.Lines, len(vol.teamFiles)*perfOrderRefLinesPerFile, counts.ShopLines)

	// A no_order line of yesterday's Shopee file: its whole ref, and its last six characters.
	var ref string

	err = quiet.Raw(`SELECT order_ref FROM uploaded_file_lines
		WHERE uploaded_file_id = ? AND reason = 'no_order' AND outcome = 'posted' AND unique_id LIKE 'bulk:%'
		ORDER BY line_no LIMIT 1`, vol.teamFiles[perfAuditedShops]).Scan(&ref).Error
	if err != nil || ref == "" {
		t.Fatalf("pick a ref: %q %v", ref, err)
	}

	ctx := asCS()
	content, refs := perfShopeeStatement(t, perfFileLines)
	found := perfOrdersFor(refs, shopeeShop)
	run := 0

	pass := func(label string) {
		w := newWorld(t, db)

		for _, c := range []struct {
			name   string
			teamID uint64
			shopID uint64
			q      string
		}{
			{"team whole-ref", team, 0, ref},
			{"team ref-part", team, 0, ref[len(ref)-6:]},
			{"team every-ref '26'", team, 0, "26"},
			{"team+shop whole-ref", team, shopeeShop, ref},
			{"root whole-ref", san_auth.RootTeamID, 0, ref},
			{"team no-match", team, 0, "ZZZNOPE"},
		} {
			var got int

			perfRun(t, probe, label+"/SettlementLogIdsByOrderRef/"+c.name, func(int) error {
				ids, err := w.svc.SettlementLogIdsByOrderRef(context.Background(), c.teamID, c.shopID, c.q)
				got = len(ids)

				return err
			})

			t.Logf("PERF| %s/SettlementLogIdsByOrderRef/%s answered %d ids", label, c.name, got)
			perfExplainAll(t, db, probe)
		}

		// THE WRITERS. The sync's 200 transactions name order sns no order carries — each posts to the shop as
		// no_order, so each line enters the index (the most it can cost); the file import's 1,500 rows leave 30% of
		// their refs unfound, as perfOrdersFor finds 70%.
		perfRun(t, probe, label+"/ShopeeWalletSync/rows200", func(int) error {
			run++
			txs := make([]*settlement_importerv1.ShopeeWalletTransaction, 0, 200)

			for i := range 200 {
				txs = append(txs, walletTx(fmt.Sprintf("REFSYNC-%s-%d-%d", label, run, i), 101, 3, inFlow, float64(1_000+i),
					time.Date(2027, 4, 1, 0, i, 0, 0, time.UTC), fmt.Sprintf("27%08dZZ", run*1000+i)))
			}

			_, err := w.svc.ShopeeWalletSync(ctx, connect.NewRequest(&settlement_importerv1.ShopeeWalletSyncRequest{
				TeamId: team, ShopId: shopeeShop, Transactions: txs,
			}))

			return err
		})
		perfByStatement(t, probe, label+"/ShopeeWalletSync/rows200")

		worlds := make([]func() (int, message, error), 6)
		for i := range worlds {
			_, client := perfImporter(t, db, found)
			worlds[i] = func() (int, message, error) {
				return perfStreamShopee(context.Background(), client, shopeeShop, content)
			}
		}

		perfRun(t, probe, label+"/ShopeeSettlementImport/rows1500", func(i int) error {
			_, end, err := worlds[i+1]()
			if err != nil {
				return err
			}

			return perfCheckDone(end, perfFileLines)
		})
		perfByStatement(t, probe, label+"/ShopeeSettlementImport/rows1500")
	}

	pass("AFTER")

	err = quiet.Exec("DROP INDEX uploaded_file_lines_shop_ref_idx").Error
	if err != nil {
		t.Fatalf("drop the index: %v", err)
	}

	pass("BEFORE")

	// AND AFTER AGAIN — the first pass runs right behind the 912,500-line seed, so a writer's figures are judged on the
	// last two passes, which differ only in the index. `UPDATE uploaded_files` (no index of this table) is the control.
	err = quiet.Exec(shopRefIndex).Error
	if err != nil {
		t.Fatalf("re-create the index: %v", err)
	}

	pass("AFTER-2")
}
