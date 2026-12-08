//go:build perfaudit

// go test -tags perfaudit -run TestPerf_ShopeeWalletSync -v -timeout 20m ./backend/services/settlement_importer_service/settlement_importer_v1/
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

// THE EXTENSION'S SYNC — its two new reads and the file side's extra read, at volume, BEFORE and AFTER 00006's two
// partial indexes (the BEFORE pass drops them inside the test's transaction), and the writers of uploaded_file_lines —
// the file import and the sync itself — timed in the same process with and without them
// (a-pure-index-is-added-without-asking).
//
// On top of perfSeed (3,650 uploads of the audited team, 51,500 untimed lines): every Shopee upload of shop 21 — 365,
// a year of daily files — holds 300 timed lines (109,500), and the shop has 2,000 sync calls of 3 lines (6,000), four
// other shops 500 calls each. The rows on screen are 200: 100 synced, 100 not.
const (
	perfWalletLinesPerFile = 300
	perfWalletCalls        = 2_000
	perfWalletOtherCalls   = 500
	perfWalletLinesPerCall = 3
	perfWalletRows         = 200
)

func TestPerf_ShopeeWalletSync(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	perfSeed(t, db)
	perfWalletSeed(t, db)

	ctx := asCS()
	content, refs := perfShopeeStatement(t, perfFileLines)
	found := perfOrdersFor(refs, shopeeShop)

	rows := make([]*settlement_importerv1.ShopeeWalletSyncStateRow, 0, perfWalletRows)
	for i := range perfWalletRows {
		id := fmt.Sprintf("PW-%d-0", i*7) // every 7th call's first line is one of the shop's synced keys
		if i%2 == 1 {
			id = fmt.Sprintf("NEW-%d", i)
		}

		rows = append(rows, &settlement_importerv1.ShopeeWalletSyncStateRow{
			TransactionId: id, TransactionType: 101, Status: 3, Flow: inFlow,
			CreatedAt: time.Date(2027, 3, 1, 10, 0, i, 0, time.UTC).Unix(),
		})
	}

	run := 0

	pass := func(label string) {
		w := newWorld(t, db)

		perfRun(t, probe, label+"/ShopeeWalletSyncState/rows200", func(int) error {
			_, err := w.svc.ShopeeWalletSyncState(ctx, connect.NewRequest(&settlement_importerv1.ShopeeWalletSyncStateRequest{
				TeamId: team, ShopId: shopeeShop, Rows: rows,
			}))

			return err
		})
		perfExplainWallet(t, db, probe)

		perfRun(t, probe, label+"/ShopeeWalletSync/rows200", func(int) error {
			run++
			txs := make([]*settlement_importerv1.ShopeeWalletTransaction, 0, perfWalletRows)

			for i := range perfWalletRows {
				txs = append(txs, walletTx(fmt.Sprintf("SYNC-%s-%d-%d", label, run, i), 101, 3, inFlow, float64(1_000+i),
					time.Date(2027, 4, 1, 0, i, 0, 0, time.UTC), fmt.Sprintf("2609%08dAB", i)))
			}

			_, err := w.svc.ShopeeWalletSync(ctx, connect.NewRequest(&settlement_importerv1.ShopeeWalletSyncRequest{
				TeamId: team, ShopId: shopeeShop, Transactions: txs,
			}))

			return err
		})
		perfExplainWallet(t, db, probe)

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
		perfExplainWallet(t, db, probe)
		perfByStatement(t, probe, label+"/ShopeeSettlementImport/rows1500")
	}

	pass("AFTER")

	err := db.Exec("DROP INDEX uploaded_file_lines_file_at_idx").Error
	if err != nil {
		t.Fatal(err)
	}

	err = db.Exec("DROP INDEX uploaded_file_lines_wallet_key_idx").Error
	if err != nil {
		t.Fatal(err)
	}

	pass("BEFORE")
}

// perfExplainWallet plans only the SELECTs this audit asserts on — the date line's LATERAL and the synced-key lookup —
// never the SAVEPOINT/RELEASE the probe also captures.
func perfExplainWallet(t *testing.T, db *gorm.DB, probe *san_perf.Probe) {
	t.Helper()

	seen := map[string]bool{}

	for _, q := range probe.Queries() {
		if !strings.Contains(q.SQL, "CROSS JOIN LATERAL") && !strings.Contains(q.SQL, "DISTINCT l.unique_id") {
			continue
		}

		key := q.SQL[:min(len(q.SQL), 120)]
		if seen[key] {
			continue
		}

		seen[key] = true
		t.Logf("PERF| EXPLAIN\n%s", san_perf.Explain(t, db, q.SQL))
	}
}

// perfWalletSeed times every line of shop 21's Shopee uploads, and adds the sync calls of shop 21 and of four other
// shops — written outside the probe, ANALYZEd by SeedRows.
func perfWalletSeed(t *testing.T, db *gorm.DB) {
	t.Helper()

	var fileIDs []uint64

	err := db.Model(&settlement_importer_service_models.UploadedFile{}).
		Where("team_id = ? AND shop_id = ? AND platform = 'shopee' AND kind = 'file'", team, shopeeShop).
		Pluck("id", &fileIDs).
		Error
	if err != nil {
		t.Fatal(err)
	}

	now := time.Now()
	lines := make([]settlement_importer_service_models.UploadedFileLine, 0, len(fileIDs)*perfWalletLinesPerFile)

	for d, id := range fileIDs {
		for i := range perfWalletLinesPerFile {
			line := perfLine(id, i, perfWalletLinesPerFile, now)
			line.UniqueID = fmt.Sprintf("shopee:rincian_transaksi:w%032x", id<<20|uint64(i))
			at := time.Date(2025, 9, 1, 0, 0, 0, 0, time.UTC).AddDate(0, 0, d).Add(time.Duration(i) * time.Minute)
			line.OccurredAt = &at
			lines = append(lines, line)
		}
	}

	san_perf.SeedRows(t, db, &lines)

	calls := []settlement_importer_service_models.UploadedFile{}
	shops := []uint64{shopeeShop}

	for s := range 4 {
		shops = append(shops, uint64(200+s))
	}

	for _, shop := range shops {
		n := perfWalletOtherCalls
		if shop == shopeeShop {
			n = perfWalletCalls
		}

		for c := range n {
			created := now.Add(-time.Duration(n-c) * time.Hour)
			calls = append(calls, settlement_importer_service_models.UploadedFile{
				TeamID: team, ShopID: shop, Platform: "shopee", Kind: "extension", Status: "done",
				RowsTotal: perfWalletLinesPerCall, RowsPosted: perfWalletLinesPerCall,
				CreatedByUserID: uploader, PrimaryUserID: primaryCS, CreatedAt: created, UpdatedAt: created, FinishedAt: &created,
			})
		}
	}

	san_perf.SeedRows(t, db, &calls)

	synced := make([]settlement_importer_service_models.UploadedFileLine, 0, len(calls)*perfWalletLinesPerCall)

	for c := range calls {
		for i := range perfWalletLinesPerCall {
			at := time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC).Add(time.Duration(c*perfWalletLinesPerCall+i) * time.Minute)
			day := time.Date(at.Year(), at.Month(), at.Day(), 0, 0, 0, 0, time.UTC)
			key := fmt.Sprintf("shopee:wallet:PW-%d-%d", c, i)

			if calls[c].ShopID != shopeeShop {
				key = fmt.Sprintf("shopee:wallet:OTHER-%d-%d-%d", calls[c].ShopID, c, i)
			}

			synced = append(synced, settlement_importer_service_models.UploadedFileLine{
				UploadedFileID: calls[c].ID, LineNo: i + 1, Sheet: "Saldo Saya", UniqueID: key,
				PlatformType: "Penghasilan dari Pesanan (101)", SettlementType: "fund", Change: 10_000,
				OccurredOn: &day, OccurredAt: &at, Outcome: "posted", SettlementLogID: uint64(8_000_000 + c*3 + i), CreatedAt: now,
			})
		}
	}

	san_perf.SeedRows(t, db, &synced)

	t.Logf("PERF| wallet seed: %d timed file lines over %d Shopee uploads of shop %d; %d sync calls (%d of shop %d), %d synced lines",
		len(lines), len(fileIDs), shopeeShop, len(calls), perfWalletCalls, shopeeShop, len(synced))
}
