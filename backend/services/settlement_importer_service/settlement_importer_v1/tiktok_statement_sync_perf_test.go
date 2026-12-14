//go:build perfaudit

// go test -tags perfaudit -run TestPerf_TiktokStatementSync -v -timeout 20m ./backend/services/settlement_importer_service/settlement_importer_v1/
package settlement_importer_v1_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_service_models"
)

// THE EXTENSION'S TIKTOK SYNC (the-extension-syncs-tiktok-statement-transactions) — its two reads (the TikTok file
// line BY DAY with its Order details condition, the synced-key lookup on sheet Transaksi) and the TikTok file side's
// extra read (the sync line), at volume, AFTER and BEFORE 00008's partial index (the BEFORE pass drops it inside the
// test's transaction), and EVERY writer of uploaded_file_lines — both file imports and both syncs — timed in the same
// process with and without it (a-pure-index-is-added-without-asking).
//
// On top of perfSeed (3,650 uploads of the audited team, 51,500 untimed lines): every TikTok FILE upload of shop 25 —
// 365, a year of daily files — holds 300 timed lines (109,500): Order details dated its day at midnight UTC+7, and every
// 50th a Withdrawal records line timed LATER that day, so the file line's probe steps over one in each upload. The shop
// has 2,000 TikTok sync calls of 3 lines (6,000), four other shops 500 calls each; each call's second line is its first
// row's affiliate commission, one in ten refused (#363). The rows on screen are 200: 100 synced, 100 not.
const (
	perfTiktokLinesPerFile = 300
	perfTiktokCalls        = 2_000
	perfTiktokOtherCalls   = 500
	perfTiktokLinesPerCall = 3
	perfTiktokRows         = 200
)

func TestPerf_TiktokStatementSync(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	perfSeed(t, db)
	perfTiktokSyncSeed(t, db)

	ctx := asCS()
	tiktokContent, tiktokRefs := perfTiktokStatement(t, 700, 300, 50)
	tiktokFound := perfOrdersFor(tiktokRefs, tiktokShop)
	shopeeContent, shopeeRefs := perfShopeeStatement(t, perfFileLines)
	shopeeFound := perfOrdersFor(shopeeRefs, shopeeShop)

	rows := make([]*settlement_importerv1.TiktokStatementSyncStateRow, 0, perfTiktokRows)
	for i := range perfTiktokRows {
		id := fmt.Sprintf("%d0", i*7) // every 7th call's first line is one of the shop's synced keys
		if i%2 == 1 {
			id = fmt.Sprintf("9999%04d", i) // past every seeded key (call × 10 + line ≤ 20,002)
		}

		rows = append(rows, &settlement_importerv1.TiktokStatementSyncStateRow{
			StatementDetailId: id, TradeType: 2, OtherFeeType: 5, SettlementStatus: 2,
			SettledAt: time.Date(2027, 3, 1, 10, 0, i, 0, time.UTC).Unix(),
		})
	}

	run := 0

	pass := func(label string) {
		w := newWorld(t, db)

		perfRun(t, probe, label+"/TiktokStatementSyncState/rows200", func(int) error {
			_, err := w.svc.TiktokStatementSyncState(ctx, connect.NewRequest(&settlement_importerv1.TiktokStatementSyncStateRequest{
				TeamId: team, ShopId: tiktokShop, Rows: rows,
			}))

			return err
		})
		perfExplainTiktok(t, db, probe)

		perfRun(t, probe, label+"/TiktokStatementSync/rows200", func(int) error {
			run++
			txs := make([]*settlement_importerv1.TiktokStatementTransaction, 0, perfTiktokRows)

			for i := range perfTiktokRows {
				id := fmt.Sprintf("8%03d%04d%03d", len(label), run, i)
				at := time.Date(2027, 4, 1, 0, i, 0, 0, time.UTC)

				if i%2 == 0 { // an order with its commission — two lines
					txs = append(txs, ttRow(id, 1, 0, float64(97_000+i), at, fmt.Sprintf("57%08d", i), commissionOf(-3_000)))

					continue
				}

				txs = append(txs, ttRow(id, 2, 5, float64(1_000+i), at, "", nil))
			}

			_, err := w.svc.TiktokStatementSync(ctx, connect.NewRequest(&settlement_importerv1.TiktokStatementSyncRequest{
				TeamId: team, ShopId: tiktokShop, Transactions: txs,
			}))

			return err
		})
		perfExplainTiktok(t, db, probe)
		perfByStatement(t, probe, label+"/TiktokStatementSync/rows200")

		perfRun(t, probe, label+"/ShopeeWalletSync/rows200", func(int) error {
			run++
			txs := make([]*settlement_importerv1.ShopeeWalletTransaction, 0, perfTiktokRows)

			for i := range perfTiktokRows {
				txs = append(txs, walletTx(fmt.Sprintf("TT-SYNC-%s-%d-%d", label, run, i), 101, 3, inFlow, float64(1_000+i),
					time.Date(2027, 4, 1, 0, i, 0, 0, time.UTC), fmt.Sprintf("2609%08dAB", i)))
			}

			_, err := w.svc.ShopeeWalletSync(ctx, connect.NewRequest(&settlement_importerv1.ShopeeWalletSyncRequest{
				TeamId: team, ShopId: shopeeShop, Transactions: txs,
			}))

			return err
		})

		tiktokWorlds := make([]func() (int, message, error), 6)
		shopeeWorlds := make([]func() (int, message, error), 6)

		for i := range tiktokWorlds {
			_, tiktokClient := perfImporter(t, db, tiktokFound)
			_, shopeeClient := perfImporter(t, db, shopeeFound)

			tiktokWorlds[i] = func() (int, message, error) {
				return perfStreamTiktok(context.Background(), tiktokClient, tiktokShop, tiktokContent)
			}
			shopeeWorlds[i] = func() (int, message, error) {
				return perfStreamShopee(context.Background(), shopeeClient, shopeeShop, shopeeContent)
			}
		}

		perfRun(t, probe, label+"/TiktokSettlementImport/orders1000", func(i int) error {
			_, end, err := tiktokWorlds[i+1]()
			if err != nil {
				return err
			}

			return perfCheckDone(end, -1)
		})
		perfExplainTiktok(t, db, probe)
		perfByStatement(t, probe, label+"/TiktokSettlementImport/orders1000")

		perfRun(t, probe, label+"/ShopeeSettlementImport/rows1500", func(i int) error {
			_, end, err := shopeeWorlds[i+1]()
			if err != nil {
				return err
			}

			return perfCheckDone(end, perfFileLines)
		})
	}

	pass("AFTER")

	err := db.Exec("DROP INDEX uploaded_file_lines_tiktok_statement_key_idx").Error
	if err != nil {
		t.Fatal(err)
	}

	pass("BEFORE")
}

// perfExplainTiktok plans only the SELECTs this audit asserts on — the date line's LATERAL (file line and sync line)
// and the synced-key lookup (Shopee's DISTINCT one, TikTok's every-line one since #363) — never the SAVEPOINT/RELEASE
// the probe also captures.
func perfExplainTiktok(t *testing.T, db *gorm.DB, probe *san_perf.Probe) {
	t.Helper()

	seen := map[string]bool{}

	for _, q := range probe.Queries() {
		if !strings.Contains(q.SQL, "CROSS JOIN LATERAL") && !strings.Contains(q.SQL, "DISTINCT l.unique_id") &&
			!strings.Contains(q.SQL, "bool_or(l.outcome") {
			continue
		}

		key := q.SQL[:min(len(q.SQL), 400)]
		if seen[key] {
			continue
		}

		seen[key] = true
		t.Logf("PERF| EXPLAIN\n%s", san_perf.Explain(t, db, q.SQL))
	}
}

// perfTiktokSyncSeed times every line of shop 25's TikTok uploads, and adds the TikTok sync calls of shop 25 and of
// four other shops — written outside the probe, ANALYZEd by SeedRows.
func perfTiktokSyncSeed(t *testing.T, db *gorm.DB) {
	t.Helper()

	var fileIDs []uint64

	err := db.Model(&settlement_importer_service_models.UploadedFile{}).
		Where("team_id = ? AND shop_id = ? AND platform = 'tiktok' AND kind = 'file'", team, tiktokShop).
		Pluck("id", &fileIDs).
		Error
	if err != nil {
		t.Fatal(err)
	}

	utc7 := time.FixedZone("UTC+7", 7*60*60)
	now := time.Now()
	lines := make([]settlement_importer_service_models.UploadedFileLine, 0, len(fileIDs)*perfTiktokLinesPerFile)

	for d, id := range fileIDs {
		day := time.Date(2025, 9, 1, 0, 0, 0, 0, utc7).AddDate(0, 0, d)

		for i := range perfTiktokLinesPerFile {
			line := perfLine(id, i, perfTiktokLinesPerFile, now)
			line.Sheet = "Order details"
			line.UniqueID = fmt.Sprintf("tiktok:order_details:t%032x", id<<20|uint64(i))
			at := day.UTC()

			if i%50 == 49 {
				line.Sheet = "Withdrawal records"
				line.UniqueID = fmt.Sprintf("tiktok:withdrawal_records:t%032x", id<<20|uint64(i))
				line.Outcome, line.Reason = "posted", ""
				at = day.Add(13 * time.Hour).UTC()
			}

			line.OccurredAt = &at
			lines = append(lines, line)
		}
	}

	san_perf.SeedRows(t, db, &lines)

	calls := []settlement_importer_service_models.UploadedFile{}
	shops := []uint64{tiktokShop}

	for s := range 4 {
		shops = append(shops, uint64(300+s))
	}

	for _, shop := range shops {
		n := perfTiktokOtherCalls
		if shop == tiktokShop {
			n = perfTiktokCalls
		}

		for c := range n {
			created := now.Add(-time.Duration(n-c) * time.Hour)
			calls = append(calls, settlement_importer_service_models.UploadedFile{
				TeamID: team, ShopID: shop, Platform: "tiktok", Kind: "extension", Status: "done",
				RowsTotal: perfTiktokLinesPerCall, RowsPosted: perfTiktokLinesPerCall,
				CreatedByUserID: uploader, PrimaryUserID: primaryCS, CreatedAt: created, UpdatedAt: created, FinishedAt: &created,
			})
		}
	}

	san_perf.SeedRows(t, db, &calls)

	synced := make([]settlement_importer_service_models.UploadedFileLine, 0, len(calls)*perfTiktokLinesPerCall)

	for c := range calls {
		for i := range perfTiktokLinesPerCall {
			at := time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC).Add(time.Duration(c*perfTiktokLinesPerCall+i) * time.Minute)
			day := time.Date(at.Year(), at.Month(), at.Day(), 0, 0, 0, 0, time.UTC)
			key := fmt.Sprintf("tiktok:statement:%d%d", c, i)

			if calls[c].ShopID != tiktokShop {
				key = fmt.Sprintf("tiktok:statement:7%d%d%d", calls[c].ShopID, c, i)
			}

			line := settlement_importer_service_models.UploadedFileLine{
				UploadedFileID: calls[c].ID, LineNo: i + 1, Sheet: "Transaksi", UniqueID: key,
				PlatformType: "Other adjustment (2/5)", SettlementType: "marketplace_adjustment", Change: 1_000,
				OccurredOn: &day, OccurredAt: &at, Outcome: "posted", SettlementLogID: uint64(7_000_000 + c*3 + i), CreatedAt: now,
			}

			// Every call's second line is its first row's affiliate commission (#363: the state reads it too) — one in
			// ten refused by settlement, so that row is half-synced.
			if i == 1 {
				line.UniqueID = strings.TrimSuffix(key, "1") + "0:affiliate_fee"
				line.PlatformType, line.SettlementType, line.Change = "Affiliate commission", "affiliate_fee", -30

				if c%10 == 0 {
					line.Outcome, line.Reason, line.SettlementLogID = "held", "refused", 0
				}
			}

			synced = append(synced, line)
		}
	}

	san_perf.SeedRows(t, db, &synced)

	t.Logf("PERF| tiktok seed: %d timed file lines over %d TikTok uploads of shop %d; %d sync calls (%d of shop %d), %d synced lines",
		len(lines), len(fileIDs), tiktokShop, len(calls), perfTiktokCalls, tiktokShop, len(synced))
}
