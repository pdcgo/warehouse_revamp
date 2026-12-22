//go:build raceaudit

// Concurrency audit for PostEntry's LOCK ORDER (the audit-sql skill, #511) — two callers posting ONE pair of teams in
// OPPOSITE directions at the same moment.
//
// WHY. Every posting moves both rows of its pair — `liability_balances` (debtor, creditor) and (creditor, debtor) — and
// each upsert row-locks its row until the commit. Taken creditor-first, A owes B locks (B,A) then (A,B) while B owes A
// beside it locks (A,B) then (B,A): each holds what the other wants and Postgres kills one with 40P01. #506's
// Hutang & Piutang race test hit it on 2 of 4 writers. PostEntry now takes the pair's rows smaller team id first,
// whatever the direction (owner A, 2026-12-22), so the second caller queues behind the first.
//
// Each caller makes ONE call, with no retry: a retry loop would answer a deadlock with a second attempt and the test
// would pass with the bug still in. Build-tagged because san_race COMMITS.
//
//	go test -tags raceaudit -run TestRace_PostEntryOpposite -count=1 -v ./backend/services/liability_service/liability_v1/
package liability_v1_test

import (
	"context"
	"fmt"
	"sort"
	"testing"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// The one pair: A's id is the smaller, so half the postings take the rows in their creditor-first order and half in
// the opposite one.
const (
	lockTeamA   uint64 = 9_511_001
	lockTeamB   uint64 = 9_511_002
	lockRounds         = 50
	lockWriters        = 8
)

// lockRound is one round's postings, one a writer: even writers post A owes B, odd writers B owes A. From the second
// round on, the last writer instead REVERSES the first writer's posting of the round before — a reversal moves the
// pair the other way too, with its own idempotency key.
func lockRound(round int) []liability_v1.Posting {
	out := make([]liability_v1.Posting, lockWriters)

	for i := range lockWriters {
		out[i] = lockPosting(round, i)
	}

	if round > 0 {
		undo := lockPosting(round-1, 0)
		undo.Reversal = true
		out[lockWriters-1] = undo
	}

	return out
}

func lockPosting(round, writer int) liability_v1.Posting {
	debtor, creditor := lockTeamA, lockTeamB
	if writer%2 == 1 {
		debtor, creditor = lockTeamB, lockTeamA
	}

	return liability_v1.Posting{
		DebtorTeamID:   debtor,
		CreditorTeamID: creditor,
		// Whole rupiah, so the serial run's sums equal the race's exactly, in any order.
		Amount:     float64(1_000 + 37*round + 11*writer),
		SourceType: liability_v1.SourceTypeOrderFee,
		SourceID:   uint64(9_511_000_000 + 100*round + writer),
		ActorID:    9,
	}
}

// ⚠ THE BUG THIS PROVES ABSENT: 50 rounds of 8 callers released at once on ONE pair, half each way round — zero
// deadlocks and zero failures of any kind, and the ledger and the balances exactly what the same postings make one
// after another.
func TestRace_PostEntryOppositeDirectionsOnOnePair(t *testing.T) {
	h := san_race.New(t, "liability_logs", "liability_balances")
	db := h.DB()
	svc := liability_v1.NewService(db, nil, nil, nil)
	ctx := context.Background()

	deadlocks, failed := 0, 0

	for round := range lockRounds {
		postings := lockRound(round)

		res := h.Race(t, lockWriters, func(i int) error {
			_, err := svc.PostEntry(ctx, nil, postings[i])

			return err
		})

		deadlocks += res.Count(san_race.Deadlock)
		failed += res.Failed()

		if res.Failed() != 0 {
			t.Logf("round %d", round)
			res.Report(t)
		}
	}

	t.Logf("%d rounds × %d callers on one pair, both directions: %d deadlocks, %d failed calls",
		lockRounds, lockWriters, deadlocks, failed)

	if deadlocks != 0 {
		t.Fatalf("%d of %d postings deadlocked (40P01) — the pair's two rows are not locked in one order",
			deadlocks, lockRounds*lockWriters)
	}

	if failed != 0 {
		t.Fatalf("%d of %d postings failed", failed, lockRounds*lockWriters)
	}

	raced := readLockLedger(t, db)

	// The serial result: the same postings, one after another, on an empty ledger.
	for _, table := range []string{"liability_logs", "liability_balances"} {
		err := db.Exec(`DELETE FROM ` + table).Error
		if err != nil {
			t.Fatalf("clear %s: %v", table, err)
		}
	}

	for round := range lockRounds {
		for _, p := range lockRound(round) {
			_, err := svc.PostEntry(ctx, nil, p)
			if err != nil {
				t.Fatalf("serial round %d: %v", round, err)
			}
		}
	}

	serial := readLockLedger(t, db)

	if len(raced.legs) != 2*lockRounds*lockWriters {
		t.Fatalf("%d legs, want %d — two a posting", len(raced.legs), 2*lockRounds*lockWriters)
	}

	if fmt.Sprint(raced.legs) != fmt.Sprint(serial.legs) {
		t.Fatalf("the raced ledger differs from the serial one\nraced:  %v\nserial: %v", raced.legs, serial.legs)
	}

	if fmt.Sprint(raced.balances) != fmt.Sprint(serial.balances) {
		t.Fatalf("balances raced %v, serial %v", raced.balances, serial.balances)
	}

	// And both against the arithmetic itself: A is owed what B owes it, net.
	want := 0.0

	for round := range lockRounds {
		for _, p := range lockRound(round) {
			step := p.Amount
			if p.Reversal {
				step = -step
			}

			if p.CreditorTeamID == lockTeamA {
				want += step
			} else {
				want -= step
			}
		}
	}

	got := raced.balances[fmt.Sprint(lockTeamA, "→", lockTeamB)]
	if !san_money.Equal(got.balance, want) {
		t.Fatalf("A's side of the pair is %v, want %v", got.balance, want)
	}

	t.Logf("ledger: %d legs, raced = serial; A's side %v, B's %v", len(raced.legs), want, -want)
}

// The first posting of a pair INSERTS both rows: two callers creating the same pair from opposite ends wait on each
// other's not-yet-committed row instead of a lock on an existing one — the same cycle by another door. 50 rounds, each
// on a NEW pair, 4 callers each, half each way round (the smaller id is the debtor of the first caller in even rounds,
// the creditor in odd ones).
func TestRace_PostEntryOppositeDirectionsOnANewPair(t *testing.T) {
	h := san_race.New(t, "liability_logs", "liability_balances")
	db := h.DB()
	svc := liability_v1.NewService(db, nil, nil, nil)
	ctx := context.Background()

	deadlocks, failed := 0, 0

	for round := range lockRounds {
		low, high := uint64(9_512_000+2*round), uint64(9_512_000+2*round+1)
		if round%2 == 1 {
			low, high = high, low
		}

		res := h.Race(t, 4, func(i int) error {
			debtor, creditor := low, high
			if i%2 == 1 {
				debtor, creditor = high, low
			}

			_, err := svc.PostEntry(ctx, nil, liability_v1.Posting{
				DebtorTeamID: debtor, CreditorTeamID: creditor, Amount: float64(500 + 100*i),
				SourceType: liability_v1.SourceTypeOrderFee, SourceID: uint64(9_512_000_000 + 10*round + i), ActorID: 9,
			})

			return err
		})

		deadlocks += res.Count(san_race.Deadlock)
		failed += res.Failed()

		if res.Failed() != 0 {
			t.Logf("round %d", round)
			res.Report(t)

			continue
		}

		// Callers 0 and 2 post low owes high (500 + 700), callers 1 and 3 high owes low (600 + 800): high is owed
		// 1 200, low 1 400 — low is owed 200 net.
		var side liability_service_models.LiabilityBalance

		err := db.Where("team_id = ? AND counterparty_id = ?", low, high).Take(&side).Error
		if err != nil {
			t.Fatalf("round %d: read low's side: %v", round, err)
		}

		if !san_money.Equal(side.Balance, 200) {
			t.Fatalf("round %d: low's side %v, want 200", round, side.Balance)
		}
	}

	t.Logf("%d new pairs × 4 callers, both directions: %d deadlocks, %d failed calls", lockRounds, deadlocks, failed)

	if deadlocks != 0 {
		t.Fatalf("%d of %d first postings deadlocked (40P01)", deadlocks, lockRounds*4)
	}

	if failed != 0 {
		t.Fatalf("%d of %d first postings failed", failed, lockRounds*4)
	}

	var pairs int64

	err := db.Raw(`SELECT COUNT(*) FROM liability_balances a
JOIN liability_balances b ON b.team_id = a.counterparty_id AND b.counterparty_id = a.team_id
WHERE a.team_id BETWEEN 9512000 AND 9512999 AND a.balance + b.balance = 0 AND a.balance = 200`).Scan(&pairs).Error
	if err != nil {
		t.Fatalf("count pairs: %v", err)
	}

	if pairs != lockRounds {
		t.Fatalf("%d of %d new pairs ended low +200 / high −200", pairs, lockRounds)
	}
}

// lockLedger is the ledger as a serial run must reproduce it: every leg minus what only the timing decides (its id,
// its group's number, its time), and every balance row.
type lockLedger struct {
	legs     []string
	balances map[string]lockBalance
}

type lockBalance struct {
	balance float64
	ageing  bool // whether oldest_unsettled_at is set — it is exactly when the pair is not square
}

// readLockLedger reads the ledger and checks the two orders the timing must NOT change:
//   - within a movement, the creditor's leg is written first (the lower id), as before the fix;
//   - within one side of the pair, every leg's balance_after is the running sum of that side's legs in id order — the
//     row lock serialises the side, and each leg records the balance its own upsert left.
func readLockLedger(t *testing.T, db *gorm.DB) lockLedger {
	t.Helper()

	var rows []liability_service_models.LiabilityLog

	err := db.Order("id").Find(&rows).Error
	if err != nil {
		t.Fatalf("read legs: %v", err)
	}

	groups := map[uint64][]liability_service_models.LiabilityLog{}
	running := map[string]float64{}

	for _, r := range rows {
		groups[r.GroupID] = append(groups[r.GroupID], r)

		side := fmt.Sprint(r.TeamID, "→", r.CounterpartyID)
		running[side] += r.Amount

		if !san_money.Equal(r.BalanceAfter, running[side]) {
			t.Fatalf("leg %d (%s): balance_after %v, the running sum is %v", r.ID, side, r.BalanceAfter, running[side])
		}
	}

	for group, legs := range groups {
		if len(legs) != 2 {
			t.Fatalf("group %d has %d legs, want 2", group, len(legs))
		}

		// The creditor's leg moves up on a posting and down on a reversal — and it is the first written.
		creditorFirst := legs[0].Amount > 0
		if legs[0].Reversal {
			creditorFirst = legs[0].Amount < 0
		}

		if !creditorFirst || legs[0].Amount+legs[1].Amount != 0 {
			t.Fatalf("group %d: legs %+v then %+v — want the creditor's leg first and exact negatives", group, legs[0], legs[1])
		}
	}

	out := lockLedger{balances: map[string]lockBalance{}}

	for _, r := range rows {
		out.legs = append(out.legs, fmt.Sprintf("%d→%d %v %s#%d rev=%v actor=%d override=%v",
			r.TeamID, r.CounterpartyID, r.Amount, r.SourceType, r.SourceID, r.Reversal, r.ActorID, r.IsOverride))
	}

	sort.Strings(out.legs)

	var balances []liability_service_models.LiabilityBalance

	err = db.Find(&balances).Error
	if err != nil {
		t.Fatalf("read balances: %v", err)
	}

	for _, b := range balances {
		out.balances[fmt.Sprint(b.TeamID, "→", b.CounterpartyID)] = lockBalance{
			balance: b.Balance,
			ageing:  b.OldestUnsettledAt != nil,
		}
	}

	return out
}
