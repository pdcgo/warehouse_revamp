//go:build perfaudit

// Performance audit for LiabilityPositionList's WAITING slice (#458, the-team-page-links-its-payments-to-pembayaran).
//
// WHY, NOW. The team page's position read gains one query — the payments still waiting on the pair, both ways, counted
// and summed. It runs on every open of a team page, so it is measured where it would hurt: a team with 200 000 payments
// across ten teams, a fifth of them still waiting (far past any real team's — waiting payments are decided within days),
// read for one pair and for a full 20-pair page. The page read without the slice is measured beside it, on the same
// seed, so the slice's own cost is the difference.
//
//	go test -tags perfaudit -run TestPerf_LiabilityPositionListWaiting -v ./backend/services/liability_service/liability_v1/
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

func TestPerf_LiabilityPositionListWaiting(t *testing.T) {
	base := san_testdb.DB(t)

	// Ten pairs, both directions, 20 000 payments each: mostly accepted, a fifth waiting, the rare refusals.
	for other := warehouse; other < warehouse+10; other++ {
		err := base.Exec(`INSERT INTO liability_balances (team_id, counterparty_id, balance) VALUES (?, ?, -1000)`,
			selling, other).Error
		if err != nil {
			t.Fatalf("seed the pair: %v", err)
		}

		err = base.Exec(`
INSERT INTO liability_payments (payer_team_id, creditor_team_id, amount, status, created_at)
SELECT CASE WHEN g % 3 = 0 THEN ?::bigint ELSE ?::bigint END,
       CASE WHEN g % 3 = 0 THEN ?::bigint ELSE ?::bigint END,
       1000 + g % 97,
       CASE WHEN g % 5 = 0 THEN 'recorded' WHEN g % 97 = 1 THEN 'rejected' WHEN g % 89 = 2 THEN 'cancelled'
            ELSE 'confirmed' END,
       TIMESTAMPTZ '2026-01-01 00:00:00+07' + (g * 400 / 20000) * INTERVAL '1 day'
FROM generate_series(1, 20000) AS g`, other, selling, selling, other).Error
		if err != nil {
			t.Fatalf("seed: %v", err)
		}
	}

	err := base.Exec(`ANALYZE liability_payments; ANALYZE liability_balances`).Error
	if err != nil {
		t.Fatal(err)
	}

	db, probe := san_perf.Wrap(base)
	svc := liability_v1.NewService(db, nil, nil, nil)

	position := liabilityv1.LiabilityPositionListDataType_LIABILITY_POSITION_LIST_DATA_TYPE_POSITION
	waiting := liabilityv1.LiabilityPositionListDataType_LIABILITY_POSITION_LIST_DATA_TYPE_WAITING

	for _, c := range []struct {
		name  string
		pair  uint64
		types []liabilityv1.LiabilityPositionListDataType
		most  int
	}{
		// The team page's read: one pair — before (POSITION) and with the two cards (POSITION + WAITING).
		{"one pair, position only", warehouse, []liabilityv1.LiabilityPositionListDataType{position}, 6},
		{"one pair, with waiting", warehouse, []liabilityv1.LiabilityPositionListDataType{position, waiting}, 7},
		// A whole page of pairs — the slice's widest ask.
		{"every pair, position only", 0, []liabilityv1.LiabilityPositionListDataType{position}, 6},
		{"every pair, with waiting", 0, []liabilityv1.LiabilityPositionListDataType{position, waiting}, 7},
	} {
		measure(t, base, probe, "LiabilityPositionList "+c.name, c.most, func() error {
			_, err := svc.LiabilityPositionList(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPositionListRequest{
				TeamId:      selling,
				Filter:      &liabilityv1.LiabilityPositionListFilter{CounterpartyId: c.pair},
				DataRequest: c.types,
				Page:        &commonv1.CommonPagination{Page: 1, Limit: 20},
			}))

			return err
		})
	}
}
