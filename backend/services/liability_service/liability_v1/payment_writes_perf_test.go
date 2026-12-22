//go:build perfaudit

// The WRITE side of liability 00017's pure index (a-pure-index-is-added-without-asking): every writer of
// `liability_payments` — LiabilityPaymentRecord inserts a row, Confirm / Reject / Cancel update its status (already in
// `liability_payments_awaiting_idx`, so those updates were never HOT, and the new index adds one more index insert to
// each). Each whole call is timed in ONE process on one 200 000-row seed, without the index and with it.
//
//	go test -tags perfaudit -p 1 -run TestPerf_LiabilityPaymentWrites -v ./backend/services/liability_service/liability_v1/
package liability_v1_test

import (
	"context"
	"testing"
	"time"

	"connectrpc.com/connect"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

func TestPerf_LiabilityPaymentWrites(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, cancelTeams())
	ctx := context.Background()

	// The payment list's seed: selling and ten teams, 200 000 payments.
	for other := warehouse; other < warehouse+10; other++ {
		err := db.Exec(`
INSERT INTO liability_payments (payer_team_id, creditor_team_id, amount, status, created_at)
SELECT CASE WHEN g % 3 = 0 THEN ?::bigint ELSE ?::bigint END,
       CASE WHEN g % 3 = 0 THEN ?::bigint ELSE ?::bigint END,
       1000 + g % 97,
       CASE WHEN g % 5 = 0 THEN 'recorded' WHEN g % 97 = 1 THEN 'rejected' WHEN g % 89 = 2 THEN 'cancelled'
            ELSE 'confirmed' END,
       TIMESTAMPTZ '2026-01-01 00:00:00+07' + (g * 400 / 20000) * INTERVAL '1 day' + (g % 1440) * INTERVAL '1 minute'
FROM generate_series(1, 20000) AS g`, other, selling, selling, other).Error
		if err != nil {
			t.Fatalf("seed: %v", err)
		}
	}

	owes(t, svc, db, selling, warehouse, 100_000_000, 945_200)

	err := db.Exec(`ANALYZE liability_payments`).Error
	if err != nil {
		t.Fatal(err)
	}

	timed := func(call func() error) time.Duration {
		started := time.Now()

		callErr := call()
		if callErr != nil {
			t.Fatalf("write: %v", callErr)
		}

		return time.Since(started)
	}

	// Warm-up: the pool and GORM's schema reflection are not the writes' cost.
	warm := recordPayment(t, svc, selling, warehouse, 1000)

	_, err = confirmPayment(t, svc, warehouse, warm.GetId())
	if err != nil {
		t.Fatalf("warm-up confirm: %v", err)
	}

	// Alternated twice, so a cache warming over the run cannot pass for the index's cost.
	without := `DROP INDEX liability_payments_payer_status_idx`
	with := `CREATE INDEX liability_payments_payer_status_idx ON liability_payments (payer_team_id, status, id DESC);
ANALYZE liability_payments`

	for _, pass := range []struct {
		name string
		sql  string
	}{
		{"without payer_status_idx (1)", without},
		{"with payer_status_idx (1)", with},
		{"without payer_status_idx (2)", without},
		{"with payer_status_idx (2)", with},
		{"without payer_status_idx (3)", without},
		{"with payer_status_idx (3)", with},
	} {
		err = db.Exec(pass.sql).Error
		if err != nil {
			t.Fatalf("%s: %v", pass.name, err)
		}

		walls := map[string][]time.Duration{}
		ids := []uint64{}

		for range 90 {
			var id uint64

			walls["record"] = append(walls["record"], timed(func() error {
				res, recordErr := svc.LiabilityPaymentRecord(ctx, connect.NewRequest(&liabilityv1.LiabilityPaymentRecordRequest{
					TeamId: selling, CreditorTeamId: warehouse, Amount: 1000,
				}))
				if recordErr == nil {
					id = res.Msg.GetPayment().GetId()
				}

				return recordErr
			}))

			ids = append(ids, id)
		}

		for i, id := range ids {
			switch i % 3 {
			case 0:
				walls["confirm"] = append(walls["confirm"], timed(func() error {
					_, confirmErr := confirmPayment(t, svc, warehouse, id)

					return confirmErr
				}))
			case 1:
				walls["reject"] = append(walls["reject"], timed(func() error {
					_, rejectErr := rejectPayment(t, svc, warehouse, id, "not in our account")

					return rejectErr
				}))
			default:
				walls["cancel"] = append(walls["cancel"], timed(func() error {
					_, cancelErr := cancelPayment(svc, selling, id)

					return cancelErr
				}))
			}
		}

		for _, act := range []string{"record", "confirm", "reject", "cancel"} {
			t.Logf("PERF write %s · LiabilityPayment %s median=%v of %d", pass.name, act, san_perf.Median(walls[act]),
				len(walls[act]))
		}
	}
}
