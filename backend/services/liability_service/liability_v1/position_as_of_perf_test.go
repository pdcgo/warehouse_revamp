//go:build perfaudit

// Performance audit for LiabilityPositionAsOf (the audit-rpc-performance skill, #450).
//
// The volume is LiabilityDaily's busiest fixture (seedLiabilityDailyVolume): a busy warehouse three years deep — 100 000
// legs over 50 counterparties — among 19 other teams (575 000 legs), interleaved in time; plus each team's pair rows in
// `liability_balances` (≈1 000), which the read enumerates. Three days: the year's end (the twin — the pair's newest leg
// is the answer), mid-year (each probe walks back half a year of the pair's legs) and the fixture's first month (each
// walks back nearly three years — the worst case).
//
//	go test -tags perfaudit -p 1 -run TestPerf_LiabilityPositionAsOf -v ./backend/services/liability_service/liability_v1/
package liability_v1_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

func TestPerf_LiabilityPositionAsOf(t *testing.T) {
	base := san_testdb.DB(t)
	seedLiabilityDailyVolume(t, base)

	// The pairs, as postLeg's upsert would have left them: one row per (team, counterparty) that has legs.
	err := base.Exec(`
INSERT INTO liability_balances (team_id, counterparty_id, balance, created_at, updated_at)
SELECT team_id, counterparty_id, 0, NOW(), NOW() FROM liability_logs GROUP BY team_id, counterparty_id
ON CONFLICT DO NOTHING`).Error
	if err != nil {
		t.Fatalf("seed the pairs: %v", err)
	}

	err = base.Exec(`ANALYZE liability_balances`).Error
	if err != nil {
		t.Fatal(err)
	}

	var pairs int64

	err = base.Raw(`SELECT COUNT(*) FROM liability_balances WHERE team_id = ?`, warehouse).Scan(&pairs).Error
	if err != nil {
		t.Fatal(err)
	}

	db, probe := san_perf.Wrap(base)
	svc := liability_v1.NewService(db, nil, nil, nil)
	ctx := context.Background()

	for _, day := range []string{"2026-12-31", "2026-06-30", "2024-01-31"} {
		walls := []time.Duration{}

		var res *liabilityv1.LiabilityPositionAsOfResponse

		for range 5 {
			probe.Reset()

			wall, _ := probe.Measure(func() {
				out, err := svc.LiabilityPositionAsOf(ctx, connect.NewRequest(&liabilityv1.LiabilityPositionAsOfRequest{
					TeamId: warehouse,
					Day:    day,
				}))
				if err != nil {
					t.Fatalf("LiabilityPositionAsOf %s: %v", day, err)
				}

				res = out.Msg
			})

			walls = append(walls, wall)
		}

		t.Logf("PERF LiabilityPositionAsOf %s: median=%v queries=%d pairs=%d receivable=%.0f",
			day, san_perf.Median(walls), probe.Count(), pairs, res.GetTotalReceivable())

		for _, q := range probe.Queries() {
			if strings.HasPrefix(q.SQL, "SAVEPOINT") || strings.HasPrefix(q.SQL, "RELEASE") {
				continue
			}

			t.Logf("  %s  %s", q.Duration, q.SQL)
			san_perf.Explain(t, base, q.SQL)
		}

		// ONE query whatever the pairs — a probe per pair from Go would be the N+1 this read is built to avoid.
		if probe.Count() != 1 {
			t.Fatalf("%d queries, want the one aggregate", probe.Count())
		}
	}
}
