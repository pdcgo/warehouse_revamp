//go:build raceaudit

// Concurrency audit for a transaction that posts SEVERAL liability pairs (the audit-sql skill, #514) — a stock count's
// finalize: postCountDebts posts what the warehouse owes each owning team for the units it broke and lost, and what a
// claim gives back, one pair (warehouse, team) per team, all inside the count's own stock transaction
// (opname_session_finalize.go). A found's approval calls it too, with one team.
//
// WHY. PostEntry takes ONE pair's two balance rows smaller team id first (#511), so two postings on one pair queue.
// But a posting holds its pair's rows until the commit, so a transaction posting several pairs takes them in the order
// it posts them: (W,A) then (W,B) beside another transaction posting (W,B) then (W,A) — each holds the pair the other
// wants next, and Postgres kills one with 40P01. postCountDebts now posts its pairs in ONE order whatever order it is
// handed them — by the pair's smaller team id, then the larger — so the second transaction queues behind the first.
//
// Even writers hand it the teams in TEAM order (what PostCountFinalize hands it), odd writers in the reverse — the
// order another caller could hand it. Each writer makes ONE call in ONE transaction, with no retry: a retry loop would
// answer a deadlock with a second attempt and the test would pass with the bug still in. Build-tagged: san_race COMMITS.
//
//	go test -tags raceaudit -p 1 -count=1 -run TestRace_CountDebts -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"context"
	"fmt"
	"slices"
	"sort"
	"testing"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_mutations"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// One warehouse and three owning teams around it: A's id is below the warehouse's, so its pair is (A, W); B's and C's
// are above, (W, B) and (W, C). The pair order is A, B, C — the teams' own order, as it is for any one warehouse.
const (
	debtWarehouse uint64 = 9_514_050
	debtOwnerA    uint64 = 9_514_010
	debtOwnerB    uint64 = 9_514_070
	debtOwnerC    uint64 = 9_514_090
	debtActor     uint64 = 9
	debtRounds           = 50
	debtWriters          = 8
)

var debtOwners = []uint64{debtOwnerA, debtOwnerB, debtOwnerC}

// debtPosted is what writer `w` of round `round` hands postCountDebts, shaped as a finalize's transactions: a `problem`
// transaction per owner (broken and lost), a `found` one for B (a claim given back), and the warehouse's own problem
// transaction, which posts nothing (a team cannot owe itself). Even writers get them in team order, odd ones reversed.
// Whole rupiah, so the serial run's sums equal the race's exactly, in any order.
func debtPosted(round, writer int) []inventory_mutations.CountTransaction {
	base := uint64(9_514_000_000 + 1_000*round + 10*writer)
	step := float64(37*round + 11*writer)

	out := []inventory_mutations.CountTransaction{
		{
			Transaction: models.InventoryTransaction{ID: base + 1, TeamID: debtOwnerA},
			TxType:      models.TxProblem, BrokenValue: 1_000 + step, LostValue: 500 + step,
		},
		{
			Transaction: models.InventoryTransaction{ID: base + 2, TeamID: debtWarehouse},
			TxType:      models.TxProblem, BrokenValue: 300 + step,
		},
		{
			Transaction: models.InventoryTransaction{ID: base + 3, TeamID: debtOwnerB},
			TxType:      models.TxProblem, BrokenValue: 2_000 + step, LostValue: 700 + step,
		},
		{
			Transaction: models.InventoryTransaction{ID: base + 4, TeamID: debtOwnerB},
			TxType:      models.TxFound, ClaimedValue: 250 + step,
		},
		{
			Transaction: models.InventoryTransaction{ID: base + 5, TeamID: debtOwnerC},
			TxType:      models.TxProblem, LostValue: 900 + step,
		},
	}

	if writer%2 == 1 {
		slices.Reverse(out)
	}

	return out
}

// postDebts is one writer: its own transaction, one postCountDebts call, committed.
func postDebts(ctx context.Context, db *gorm.DB, svc *inventory_v1.Service, posted []inventory_mutations.CountTransaction) error {
	return db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		return svc.PostCountDebts(ctx, tx, debtWarehouse, debtActor, posted)
	})
}

// ⚠ THE BUG THIS PROVES ABSENT: 50 rounds of 8 transactions released at once, each posting the SAME three pairs, half
// of them handed the teams the other way round — zero deadlocks and zero failures of any kind, and the ledger and the
// balances exactly what the same transactions make one after another.
func TestRace_CountDebtsSeveralPairsInBothOrders(t *testing.T) {
	h := san_race.New(t, "liability_logs", "liability_balances")
	db := h.DB()
	svc := inventory_v1.NewService(db, &realPoster{liability: liability_v1.NewService(db, nil, nil, nil)},
		nil, nil, nil, nil, nil, nil, nil, nil)
	ctx := context.Background()

	deadlocks, failed := 0, 0

	for round := range debtRounds {
		res := h.Race(t, debtWriters, func(i int) error {
			return postDebts(ctx, db, svc, debtPosted(round, i))
		})

		deadlocks += res.Count(san_race.Deadlock)
		failed += res.Failed()

		if res.Failed() != 0 {
			t.Logf("round %d", round)
			res.Report(t)
		}
	}

	total := debtRounds * debtWriters

	t.Logf("%d rounds × %d transactions, each posting 3 pairs, half in the reverse order: %d deadlocks, %d failed",
		debtRounds, debtWriters, deadlocks, failed)

	if deadlocks != 0 {
		t.Fatalf("%d of %d transactions deadlocked (40P01) — their pairs are not posted in one order", deadlocks, total)
	}

	if failed != 0 {
		t.Fatalf("%d of %d transactions failed", failed, total)
	}

	raced := readDebtLedger(t, db)

	// The serial result: the same transactions, one after another, on an empty ledger.
	for _, table := range []string{"liability_logs", "liability_balances"} {
		err := db.Exec(`DELETE FROM ` + table).Error
		if err != nil {
			t.Fatalf("clear %s: %v", table, err)
		}
	}

	for round := range debtRounds {
		for i := range debtWriters {
			err := postDebts(ctx, db, svc, debtPosted(round, i))
			if err != nil {
				t.Fatalf("serial round %d writer %d: %v", round, i, err)
			}
		}
	}

	serial := readDebtLedger(t, db)

	// 6 postings a transaction (A broken + lost, B broken + lost + claim, C lost), two legs each.
	if len(raced.legs) != 2*6*total {
		t.Fatalf("%d legs, want %d", len(raced.legs), 2*6*total)
	}

	if fmt.Sprint(raced.legs) != fmt.Sprint(serial.legs) {
		t.Fatalf("the raced ledger differs from the serial one\nraced:  %v\nserial: %v", raced.legs, serial.legs)
	}

	if fmt.Sprint(raced.balances) != fmt.Sprint(serial.balances) {
		t.Fatalf("balances raced %v, serial %v", raced.balances, serial.balances)
	}

	// And against the arithmetic itself: each owner is owed what the warehouse broke and lost of its goods, less what
	// a claim gave back.
	want := map[uint64]float64{}

	for round := range debtRounds {
		for i := range debtWriters {
			for _, ct := range debtPosted(round, i) {
				if ct.Transaction.TeamID == debtWarehouse {
					continue
				}

				want[ct.Transaction.TeamID] += ct.BrokenValue + ct.LostValue - ct.ClaimedValue
			}
		}
	}

	for _, owner := range debtOwners {
		got := raced.balances[fmt.Sprint(owner, "→", debtWarehouse)]
		if !san_money.Equal(got, want[owner]) {
			t.Fatalf("team %d is owed %v, want %v", owner, got, want[owner])
		}

		t.Logf("team %d is owed %v by the warehouse — raced = serial = the sum", owner, got)
	}

	if _, ok := raced.balances[fmt.Sprint(debtWarehouse, "→", debtWarehouse)]; ok {
		t.Fatalf("the warehouse owes itself — its own transaction posted")
	}

	t.Logf("ledger: %d legs, raced = serial", len(raced.legs))
}

// debtLedger is the ledger as a serial run must reproduce it: every leg minus what only the timing decides (its id,
// its group's number, its time), and every balance.
type debtLedger struct {
	legs     []string
	balances map[string]float64
}

// readDebtLedger reads the ledger and checks the order the timing must NOT change: within one side of a pair, every
// leg's balance_after is the running sum of that side's legs in id order — the row lock serialises the side.
func readDebtLedger(t *testing.T, db *gorm.DB) debtLedger {
	t.Helper()

	var rows []liability_service_models.LiabilityLog

	err := db.Order("id").Find(&rows).Error
	if err != nil {
		t.Fatalf("read legs: %v", err)
	}

	running := map[string]float64{}
	out := debtLedger{balances: map[string]float64{}}

	for _, r := range rows {
		side := fmt.Sprint(r.TeamID, "→", r.CounterpartyID)
		running[side] += r.Amount

		if !san_money.Equal(r.BalanceAfter, running[side]) {
			t.Fatalf("leg %d (%s): balance_after %v, the running sum is %v", r.ID, side, r.BalanceAfter, running[side])
		}

		out.legs = append(out.legs, fmt.Sprintf("%d→%d %v %s#%d rev=%v actor=%d",
			r.TeamID, r.CounterpartyID, r.Amount, r.SourceType, r.SourceID, r.Reversal, r.ActorID))
	}

	sort.Strings(out.legs)

	var balances []liability_service_models.LiabilityBalance

	err = db.Find(&balances).Error
	if err != nil {
		t.Fatalf("read balances: %v", err)
	}

	for _, b := range balances {
		out.balances[fmt.Sprint(b.TeamID, "→", b.CounterpartyID)] = b.Balance
	}

	return out
}
