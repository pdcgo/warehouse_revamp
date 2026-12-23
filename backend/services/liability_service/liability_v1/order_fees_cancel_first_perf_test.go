//go:build perfaudit

// Performance audit for the order fees after #549 (the audit-rpc-performance skill) — ordering-is-each-services-job:
// ReverseOrder now keeps the order's cancel (one insert into liability_order_cancels, ON CONFLICT DO NOTHING) before it
// reads what was charged, and ChargeOrder reads the kept cancel (one primary-key read) after posting its fees.
//
// What it measures, on one process and one seed, interleaved so drift hits both sides alike:
//   - the placement (both fees — the warehouse fee and one product fee),
//   - the cancel of a placed order (both fees reversed),
//   - the cancel FIRST, then the late placement (the placement charges and reverses).
//
// Seed: one selling team, 10 000 orders charged and 5 000 of them cancelled — so the ledger and the kept cancels are
// not empty tables.
//
// ⚠ BATCHED. Go's monotonic clock on Windows ticks in ~0.5 ms steps, below one call's cost, so every sample times
// ocPerfBatch calls and divides.
//
// ⚠ ITS ABSOLUTE FIGURES ARE THE HARNESS'S, NOT PRODUCTION'S. Everything here — the seed and every call — runs inside the
// test's ONE rolled-back transaction, each posting a savepoint in it; the calls slow round after round (a placement
// 3.5 → 12.7 → 36 ms over three rounds, a cancel 28 → 102 → 299 ms). Compare its sides with each other on one run, never
// with a production figure: the cancel's ~26 ms read of what was charged measured here is 1.1 ms on committed rows and
// 0.03 ms with liability 00020 (#550, TestPerf_OrderFeesReverseRead — a committed, vacuumed copy, each call its own
// transaction).
//
//	go test -tags perfaudit -run TestPerf_OrderFeesCancelFirst -v ./backend/services/liability_service/liability_v1/
package liability_v1_test

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

const (
	ocPerfFirstOrder uint64 = 7_500_000
	ocPerfOrders            = 10_000
	ocPerfBatch             = 100
	ocPerfRounds            = 3
	ocPerfFirstNew   uint64 = 7_600_000
)

func ocPerfMedian(walls []time.Duration) time.Duration {
	sorted := slices.Clone(walls)
	slices.Sort(sorted)

	return sorted[len(sorted)/2]
}

func TestPerf_OrderFeesCancelFirst_ChargeAndReverse(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	svc := liability_v1.NewService(db, nil, nil, nil)
	ctx := context.Background()

	// Seeded in bulk — 10 000 calls of ChargeOrder inside the test's one transaction would each open savepoints, and a
	// transaction with tens of thousands of them slows every statement after (a first run of this seed never finished).
	logs := make([]liability_service_models.LiabilityLog, 0, ocPerfOrders*2)
	kept := make([]liability_service_models.LiabilityOrderCancel, 0, ocPerfOrders/2)

	for o := 0; o < ocPerfOrders; o++ {
		orderID := ocPerfFirstOrder + uint64(o)
		group := uint64(9_000_000 + o)

		logs = append(logs,
			liability_service_models.LiabilityLog{TeamID: warehouse, CounterpartyID: selling, Amount: 12000,
				SourceType: "order_fee", SourceID: orderID, GroupID: group, ActorID: placer},
			liability_service_models.LiabilityLog{TeamID: selling, CounterpartyID: warehouse, Amount: -12000,
				SourceType: "order_fee", SourceID: orderID, GroupID: group, ActorID: placer})

		if o%2 == 0 {
			kept = append(kept, liability_service_models.LiabilityOrderCancel{
				OrderID: orderID, TeamID: selling, ActorID: canceller,
			})
		}
	}

	san_perf.SeedRows(t, db, &logs)
	san_perf.SeedRows(t, db, &kept)

	// Pay for schema reflection and the pool before anything is measured.
	err := svc.ChargeOrder(ctx, placedBy(ocPerfFirstNew-1))
	if err != nil {
		t.Fatalf("warm-up: %v", err)
	}

	err = svc.ReverseOrder(ctx, selling, ocPerfFirstNew-1, canceller, false)
	if err != nil {
		t.Fatalf("warm-up cancel: %v", err)
	}

	next := ocPerfFirstNew

	type side struct {
		name    string
		walls   []time.Duration
		queries float64
	}

	charge := &side{name: "placement (2 fees)"}
	reverse := &side{name: "cancel after it (2 reversals)"}
	early := &side{name: "cancel first"}
	late := &side{name: "the late placement (2 fees + 2 reversals)"}

	measure := func(s *side, run func(orderID uint64) error, orders []uint64) {
		probe.Reset()
		start := time.Now()

		for _, orderID := range orders {
			err := run(orderID)
			if err != nil {
				t.Fatalf("%s %d: %v", s.name, orderID, err)
			}
		}

		s.walls = append(s.walls, time.Since(start)/ocPerfBatch)
		s.queries = float64(probe.Count()) / ocPerfBatch
	}

	place := func(orderID uint64) error { return svc.ChargeOrder(ctx, placedBy(orderID)) }
	cancel := func(orderID uint64) error { return svc.ReverseOrder(ctx, selling, orderID, canceller, false) }

	for round := 0; round < ocPerfRounds; round++ {
		inOrder := make([]uint64, ocPerfBatch)
		cancelFirst := make([]uint64, ocPerfBatch)

		for i := range inOrder {
			inOrder[i] = next
			cancelFirst[i] = next + ocPerfBatch
			next++
		}

		next += ocPerfBatch

		measure(charge, place, inOrder)
		measure(reverse, cancel, inOrder)
		measure(early, cancel, cancelFirst)
		measure(late, place, cancelFirst)
	}

	for _, s := range []*side{charge, reverse, early, late} {
		t.Logf("%-42s %v (median of %v) · %.1f statements", s.name, ocPerfMedian(s.walls), s.walls, s.queries)
	}
}
