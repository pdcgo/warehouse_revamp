//go:build raceaudit

// Concurrency audit for LiabilityAnalyticService/MetricData (the audit-sql skill, #506) — READ CONSISTENCY.
//
// WHY THIS RPC. It writes nothing, so it can lose no update; what it can do is read a ledger that is moving under it.
// A movement is two legs in one transaction, and the root team's Hutang and Piutang are the two sides of every movement
// — every team's Hutang together IS every team's Piutang together (acceptance given 11). A read that took the two
// metrics from two different moments would show the identity broken by whatever posted in between.
//
// Build-tagged so it never runs beside the rolling-back tests: san_race COMMITS.
//
//	go test -tags raceaudit -run TestRace_LiabilityMetric -v ./backend/services/liability_service/liability_v1/
package liability_v1_test

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// ⚠ THE BUG THIS PROVES IS ABSENT: while legs post concurrently, the root team's Hutang and Piutang — asked in ONE
// MetricData, as Analitik asks them — are equal on every read, at both edges and in every period: the two metrics are
// read from one snapshot, and each from one statement, so no read sees half a movement or a movement in one metric and
// not the other.
func TestRace_LiabilityMetricRootReadsWholeMovements(t *testing.T) {
	h := san_race.New(t, "liability_logs", "liability_balances")
	db := h.DB()
	svc := liability_v1.NewService(db, nil, nil, nil)
	ctx := context.Background()

	teams := []uint64{9_506_001, 9_506_002, 9_506_003, 9_506_004}

	// Debts both ways, committed, so the first reads already carry positions.
	for i, debtor := range teams {
		_, err := svc.PostEntry(ctx, nil, liability_v1.Posting{
			DebtorTeamID: debtor, CreditorTeamID: teams[(i+1)%len(teams)], Amount: float64(100_000 * (i + 1)),
			SourceType: liability_v1.SourceTypeOrderFee, SourceID: uint64(9_506_100 + i),
		})
		if err != nil {
			t.Fatalf("seed: %v", err)
		}
	}

	today := time.Now().In(wib).Format("2006-01-02")
	window := lmWindow(time.Now().In(wib).AddDate(0, 0, -6).Format("2006-01-02"), today)

	var reads, broken atomic.Int64

	res := h.Race(t, 8, func(i int) error {
		// Half the callers post: each a stream of movements over ITS OWN relationship, both ways, so a pair turns over.
		// (Two callers posting one relationship in opposite directions at once deadlock in PostEntry — the "Not proved"
		// item of audits/services/liability_service/concurrency/lock-order.md, which this test first hit — a write-path
		// question for the owner, not this read's.)
		if i%2 == 0 {
			own := [][2]uint64{{teams[0], teams[1]}, {teams[2], teams[3]}, {teams[0], teams[2]}, {teams[1], teams[3]}}[i/2]

			for k := range 40 {
				debtor, creditor := own[0], own[1]
				if k%3 == 2 {
					debtor, creditor = creditor, debtor
				}

				_, err := svc.PostEntry(ctx, nil, liability_v1.Posting{
					DebtorTeamID: debtor, CreditorTeamID: creditor, Amount: float64(1_000 + 37*k + i),
					SourceType: liability_v1.SourceTypeOrderFee, SourceID: uint64(9_510_000 + 1_000*i + k),
				})
				if err != nil {
					return err
				}
			}

			return nil
		}

		// The other half read the root team's headline and its days, both metrics in one call.
		for k := range 40 {
			group := analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
			keys := (*analytic_basev1.MetricKeys)(nil)

			if k%2 == 1 {
				group, keys = analytic_basev1.GroupType_GROUP_TYPE_DAILY, lmDays(today)
			}

			out, err := svc.MetricData(ctx, connect.NewRequest(lmRequest(san_auth.RootTeamID, group, window, keys, lmPayable, lmReceivable)))
			if err != nil {
				return err
			}

			reads.Add(1)

			var hutang, piutang figures
			if keys == nil {
				hutang, piutang = summaryOf(out.Msg, 0), summaryOf(out.Msg, 1)
			} else {
				hutang, piutang = byDay(t, out.Msg, 0, today), byDay(t, out.Msg, 1, today)
			}

			if !san_money.Equal(hutang.opening, piutang.opening) || !san_money.Equal(hutang.closing, piutang.closing) {
				broken.Add(1)
				t.Logf("read %d/%d (%s): Hutang %+v ≠ Piutang %+v", i, k, group, hutang, piutang)
			}
		}

		return nil
	})

	res.Report(t)

	if res.Failed() != 0 {
		t.Fatalf("%d callers failed", res.Failed())
	}

	if broken.Load() != 0 {
		t.Fatalf("%d of %d root reads had every team's Hutang ≠ every team's Piutang — a read saw part of the ledger's movements",
			broken.Load(), reads.Load())
	}

	t.Logf("%d root reads beside 160 postings: Hutang = Piutang on every one", reads.Load())
}
