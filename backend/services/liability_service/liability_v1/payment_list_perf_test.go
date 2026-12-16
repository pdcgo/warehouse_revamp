//go:build perfaudit

// Performance audit for LiabilityPaymentList (the audit-rpc-performance skill).
//
// WHY THIS RPC, NOW. Backlog #34 added the period (`created_at`) and the side (payer or creditor) before the page. The
// side turns the payer-OR-creditor scope into one arm of it, which each of the two team indexes holds; the period is
// a heap predicate. 20 000 payments between the pair over 400 days — far past any real pair's — size both.
//
//	go test -tags perfaudit -run TestPerf_LiabilityPaymentList -v ./backend/services/liability_service/liability_v1/
package liability_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

func TestPerf_LiabilityPaymentList(t *testing.T) {
	base := san_testdb.DB(t)

	// Both directions of the pair, and as many with ten other teams.
	for other := warehouse; other < warehouse+10; other++ {
		err := base.Exec(`
INSERT INTO liability_payments (payer_team_id, creditor_team_id, amount, status, created_at)
SELECT CASE WHEN g % 3 = 0 THEN ?::bigint ELSE ?::bigint END,
       CASE WHEN g % 3 = 0 THEN ?::bigint ELSE ?::bigint END,
       1000 + g % 97,
       -- Mostly accepted, a fifth waiting, and the rare refusals the status tabs exist to find: ~1% rejected, ~1%
       -- cancelled (each-payment-tab-splits-by-status).
       CASE WHEN g % 5 = 0 THEN 'recorded' WHEN g % 97 = 1 THEN 'rejected' WHEN g % 89 = 2 THEN 'cancelled'
            ELSE 'confirmed' END,
       TIMESTAMPTZ '2026-01-01 00:00:00+07' + (g * 400 / 20000) * INTERVAL '1 day' + (g % 1440) * INTERVAL '1 minute'
FROM generate_series(1, 20000) AS g`, other, selling, selling, other).Error
		if err != nil {
			t.Fatalf("seed: %v", err)
		}
	}

	err := base.Exec(`ANALYZE liability_payments`).Error
	if err != nil {
		t.Fatal(err)
	}

	db, probe := san_perf.Wrap(base)
	svc := liability_v1.NewService(db, nil, nil, nil)

	for _, c := range []struct {
		name   string
		filter *liabilityv1.LiabilityPaymentListFilter
	}{
		{"unfiltered", &liabilityv1.LiabilityPaymentListFilter{}},
		{"my payments", &liabilityv1.LiabilityPaymentListFilter{Side: liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_PAID}},
		{"their payments, one week", &liabilityv1.LiabilityPaymentListFilter{
			Side: liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_RECEIVED,
			From: "2026-07-01", To: "2026-07-07",
		}},
		{"the oldest week", &liabilityv1.LiabilityPaymentListFilter{From: "2026-01-01", To: "2026-01-07"}},
		{"their payments, cancelled", &liabilityv1.LiabilityPaymentListFilter{
			Side:   liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_RECEIVED,
			Status: liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CANCELLED,
		}},
	} {
		c.filter.CounterpartyId = warehouse

		// The count, the page and the documents slice.
		measure(t, base, probe, "LiabilityPaymentList "+c.name, 4, func() error {
			_, err := svc.LiabilityPaymentList(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPaymentListRequest{
				TeamId: selling,
				Filter: c.filter,
				Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
			}))

			return err
		})
	}

	// THE PEMBAYARAN PAGE (each-payment-tab-splits-by-status): every team at once (counterparty 0), one side per outer
	// tab, one status per inner tab — 133 000 payments selling made and 67 000 it received, across ten teams. The rare
	// statuses (rejected, cancelled ~1% each) are the costly tabs: the page's 50 rows sit far apart in id order.
	paid := liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_PAID
	received := liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_RECEIVED

	cases := []struct {
		name   string
		side   liabilityv1.LiabilityPaymentSide
		status liabilityv1.LiabilityPaymentStatus
	}{
		{"every team, my payments, Semua", paid, liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_UNSPECIFIED},
		{"every team, my payments, Diterima", paid, liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CONFIRMED},
		{"every team, my payments, Ditolak", paid, liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_REJECTED},
		{"every team, my payments, Dibatalkan", paid, liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CANCELLED},
		{"every team, their payments, Semua", received, liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_UNSPECIFIED},
		{"every team, their payments, Diterima", received, liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CONFIRMED},
		{"every team, their payments, Ditolak", received, liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_REJECTED},
		{"every team, their payments, Dibatalkan", received, liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CANCELLED},
	}

	// Each case twice on the one seed: BEFORE — without `liability_payments_payer_status_idx` (liability 00017, dropped
	// inside this test's transaction) — and AFTER, with it.
	for _, pass := range []struct {
		name string
		sql  string
	}{
		{"before (no payer_status_idx)", `DROP INDEX liability_payments_payer_status_idx`},
		{"after", `CREATE INDEX liability_payments_payer_status_idx ON liability_payments (payer_team_id, status, id DESC);
ANALYZE liability_payments`},
	} {
		err = base.Exec(pass.sql).Error
		if err != nil {
			t.Fatalf("%s: %v", pass.name, err)
		}

		for _, c := range cases {
			filter := &liabilityv1.LiabilityPaymentListFilter{Side: c.side, Status: c.status}

			// The count, the page and the documents slice — no account read: the seed names no paying account.
			measure(t, base, probe, "LiabilityPaymentList "+pass.name+" · "+c.name, 3, func() error {
				_, err := svc.LiabilityPaymentList(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPaymentListRequest{
					TeamId: selling,
					Filter: filter,
					Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
				}))

				return err
			})
		}
	}
}
