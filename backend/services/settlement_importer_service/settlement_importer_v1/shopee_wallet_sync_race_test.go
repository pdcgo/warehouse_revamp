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

// TWO PEOPLE SYNC ONE TRANSACTION AT THE SAME MOMENT (the-extension-syncs-shopee-wallet-transactions, its *the key*):
// eight ShopeeWalletSync calls of the same Shopee transaction at once, on a committed database. Exactly one posts; every
// other answers ALREADY_THERE, each call is recorded whole, and nothing errors — the key (settlement's idempotent post,
// here the setup's mutex-guarded ledger fake) is the only guard, and the importer's own writes never collide.
func TestRace_ShopeeWalletSync_OneTransactionEightTimes(t *testing.T) {
	h := san_race.New(t, raceTables...)

	ledger := newFakeLedger()
	ledger.delay = 2 * time.Millisecond
	svc := settlement_importer_v1.NewService(h.DB(), newFakeShops(), &raceOrders{byRef: map[string][]settlement_importer_v1.OrderRef{
		"2509AAA": {{OrderID: 501, ShopID: shopeeShop, CreatedByUserID: orderMaker}},
	}}, &raceStore{}, ledger)

	tx := walletTx("RACE-1", 101, 3, inFlow, 185_000, wib("2026-09-06", "10:00:00"), "2509AAA")

	const calls = 8

	answers := make([]*settlement_importerv1.ShopeeWalletSyncResponse, calls)

	res := h.Race(t, calls, func(i int) error {
		out, err := svc.ShopeeWalletSync(asCS(), connect.NewRequest(&settlement_importerv1.ShopeeWalletSyncRequest{
			TeamId: team, ShopId: shopeeShop, Transactions: []*settlement_importerv1.ShopeeWalletTransaction{tx},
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
		case settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_POSTED:
			posted++
		case settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_ALREADY_THERE:
			existing++
		}
	}

	if posted != 1 || existing != calls-1 {
		t.Fatalf("%d posted, %d already there — want exactly 1 and %d", posted, existing, calls-1)
	}

	if n := len(ledger.posted()); n != 1 {
		t.Fatalf("the ledger created %d rows for one transaction", n)
	}

	var files []settlement_importer_service_models.UploadedFile

	err := h.DB().Where("kind = ?", "extension").Find(&files).Error
	if err != nil {
		t.Fatal(err)
	}

	if len(files) != calls {
		t.Fatalf("%d sync records, want %d — every call is kept", len(files), calls)
	}

	for _, f := range files {
		if f.Status != "done" || f.RowsTotal != 1 || f.RowsPosted+f.RowsExisting != 1 {
			t.Errorf("record %d = %s, total %d, posted %d, existing %d", f.ID, f.Status, f.RowsTotal, f.RowsPosted, f.RowsExisting)
		}
	}
}
