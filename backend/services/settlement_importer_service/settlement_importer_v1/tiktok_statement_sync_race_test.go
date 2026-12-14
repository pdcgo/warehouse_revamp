//go:build raceaudit

package settlement_importer_v1_test

import (
	"testing"
	"time"

	"connectrpc.com/connect"

	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_service_models"
	settlement_importer_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_v1"
)

// TWO PEOPLE SYNC ONE TIKTOK ROW AT THE SAME MOMENT (the-extension-syncs-tiktok-statement-transactions, its *the key*):
// eight TiktokStatementSync calls of the same order row — its fund AND its affiliate commission — at once, on a
// committed database. Each key posts exactly once; every other call answers ALREADY_THERE, each call is recorded whole
// (two lines), and nothing errors — the keys (settlement's idempotent post, here the setup's mutex-guarded ledger fake)
// are the only guard, and the importer's own writes never collide.
func TestRace_TiktokStatementSync_OneRowEightTimes(t *testing.T) {
	h := san_race.New(t, raceTables...)

	ledger := newFakeLedger()
	ledger.delay = 2 * time.Millisecond
	svc := settlement_importer_v1.NewService(h.DB(), newFakeShops(), &raceOrders{byRef: map[string][]settlement_importer_v1.OrderRef{
		"580000000000000301": {{OrderID: 801, ShopID: tiktokShop, CreatedByUserID: orderMaker}},
	}}, &raceStore{}, ledger)

	tx := ttRow("7600000000000000301", 1, 0, 97_000, wib("2026-09-06", "10:00:00"), "580000000000000301", commissionOf(-3_000))

	const calls = 8

	answers := make([]*settlement_importerv1.TiktokStatementSyncResponse, calls)

	res := h.Race(t, calls, func(i int) error {
		out, err := svc.TiktokStatementSync(asCS(), connect.NewRequest(&settlement_importerv1.TiktokStatementSyncRequest{
			TeamId: team, ShopId: tiktokShop, Transactions: []*settlement_importerv1.TiktokStatementTransaction{tx},
		}))
		if err != nil {
			return err
		}

		answers[i] = out.Msg

		return nil
	})
	res.Report(t)

	if res.Failed() != 0 {
		t.Fatalf("%d of %d syncs failed — each was a legitimate sync", res.Failed(), calls)
	}

	posted, existing := 0, 0

	for _, a := range answers {
		switch a.GetResults()[0].GetOutcome() {
		case settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_POSTED:
			posted++
		case settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_ALREADY_THERE:
			existing++
		}
	}

	// A call whose fund lost the race but whose commission won it still reads POSTED, so ≥ 1 — and every call either
	// posted or found it there.
	if posted < 1 || posted+existing != calls {
		t.Fatalf("%d posted, %d already there — want every call one or the other, at least one posted", posted, existing)
	}

	keys := map[string]int{}
	for _, p := range ledger.posted() {
		keys[p.UniqueID]++
	}

	if len(keys) != 2 || keys["tiktok:statement:7600000000000000301"] != 1 || keys["tiktok:statement:7600000000000000301:affiliate_fee"] != 1 {
		t.Fatalf("the ledger created %v — want the fund and its commission once each", keys)
	}

	var files []settlement_importer_service_models.UploadedFile

	err := h.DB().Where("kind = ? AND platform = ?", "extension", "tiktok").Find(&files).Error
	if err != nil {
		t.Fatal(err)
	}

	if len(files) != calls {
		t.Fatalf("%d sync records, want %d — every call is kept", len(files), calls)
	}

	for _, f := range files {
		if f.Status != "done" || f.RowsTotal != 2 || f.RowsPosted+f.RowsExisting != 2 {
			t.Errorf("record %d = %s, total %d, posted %d, existing %d", f.ID, f.Status, f.RowsTotal, f.RowsPosted, f.RowsExisting)
		}
	}
}
