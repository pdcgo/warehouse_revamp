//go:build perfaudit

// Performance of postCountDebts' pair order (#514 — the owner's #511 condition: "the write must not get measurably
// slower"). The fix changes no statement: the same postings, through the same PostEntry, after an in-memory stable sort
// by the pair's smaller team id, then the larger. A finalize hands its teams in team order, which for one warehouse IS
// that order, so the statements run in the same order too — the only new cost is the sort.
//
// Timed in ONE process on one ledger, each call a finalize's debts on its OWN committed transaction (as a finalize
// commits): "before" is the old loop kept verbatim below, "control" the old loop again — before vs control is the
// harness's own noise, and a gap after must clear it to count. Calls are timed in BLOCKS (Go's clock on this Windows
// host moves in ~0.5 ms steps), the versions' blocks in turn, the turn rotated every round. Commits for real, so it
// clears liability_logs and liability_balances before and after (san_race's harness) — run it alone.
//
//	go test -tags perfaudit -p 1 -count=1 -run TestPerf_CountDebtsPairOrder -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"context"
	"fmt"
	"sort"
	"testing"
	"time"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_mutations"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

const (
	debtBenchWarehouse uint64 = 9_514_500
	debtBenchActor     uint64 = 9
	debtBenchOwners           = 12 // a count over 12 owning teams: half below the warehouse's id, half above
	debtBenchRounds           = 30
	debtBenchBlock            = 5
)

func TestPerf_CountDebtsPairOrder(t *testing.T) {
	h := san_race.New(t, "liability_logs", "liability_balances")
	db := h.DB()
	poster := &realPoster{liability: liability_v1.NewService(db, nil, nil, nil)}
	svc := inventory_v1.NewService(db, poster, nil, nil, nil, nil, nil, nil, nil, nil)
	ctx := context.Background()

	next := uint64(9_514_500_000)

	// posted is one finalize's transactions as PostCountFinalize hands them: by team, then problem · found.
	posted := func() []inventory_mutations.CountTransaction {
		out := make([]inventory_mutations.CountTransaction, 0, 2*debtBenchOwners)

		for k := range debtBenchOwners {
			owner := debtBenchWarehouse - debtBenchOwners/2 + uint64(k)
			if owner >= debtBenchWarehouse {
				owner++
			}

			next += 2
			out = append(out,
				inventory_mutations.CountTransaction{
					Transaction: models.InventoryTransaction{ID: next, TeamID: owner},
					TxType:      models.TxProblem, BrokenValue: float64(1_000 + k), LostValue: float64(400 + k),
				},
				inventory_mutations.CountTransaction{
					Transaction: models.InventoryTransaction{ID: next + 1, TeamID: owner},
					TxType:      models.TxFound, ClaimedValue: float64(100 + k),
				},
			)
		}

		sort.SliceStable(out, func(i, j int) bool { return out[i].Transaction.TeamID < out[j].Transaction.TeamID })

		return out
	}

	before := func(tx *gorm.DB, p []inventory_mutations.CountTransaction) error {
		return postCountDebtsBefore514(ctx, tx, poster, debtBenchWarehouse, debtBenchActor, p)
	}
	versions := map[string]func(*gorm.DB, []inventory_mutations.CountTransaction) error{
		"before": before,
		"after": func(tx *gorm.DB, p []inventory_mutations.CountTransaction) error {
			return svc.PostCountDebts(ctx, tx, debtBenchWarehouse, debtBenchActor, p)
		},
		"control": before,
	}

	call := func(name string) {
		p := posted()

		err := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
			return versions[name](tx, p)
		})
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
	}

	// Warm-up: the pool, GORM's schema reflection and the pairs' first INSERTs are not the write's cost.
	for _, name := range []string{"before", "after", "control"} {
		call(name)
	}

	orders := [][]string{{"before", "after", "control"}, {"after", "control", "before"}, {"control", "before", "after"}}
	blocks := map[string][]float64{} // ms a call, one value a block

	for round := range debtBenchRounds {
		for _, name := range orders[round%len(orders)] {
			started := time.Now()

			for range debtBenchBlock {
				call(name)
			}

			blocks[name] = append(blocks[name], float64(time.Since(started).Microseconds())/1000/debtBenchBlock)
		}
	}

	median := func(xs []float64) float64 {
		cp := append([]float64(nil), xs...)
		sort.Float64s(cp)

		return cp[len(cp)/2]
	}

	for _, name := range []string{"before", "control", "after"} {
		t.Logf("PERF postCountDebts %-7s %d calls × %d postings: median %.2f ms a call (block medians)",
			name, debtBenchRounds*debtBenchBlock, 3*debtBenchOwners, median(blocks[name]))
	}

	gap := func(a, b string) string {
		ma, mb := median(blocks[a]), median(blocks[b])

		return fmt.Sprintf("%.2f → %.2f ms (%+.1f%%)", ma, mb, 100*(mb-ma)/ma)
	}

	t.Logf("PERF postCountDebts pair order: before → after %s · before → control (the noise) %s",
		gap("before", "after"), gap("before", "control"))
}

// The sort's own cost, with no database: the same calls through a poster that only records, so a call's time is the
// loop, the sort and the allocation — the whole of what the fix adds to a finalize.
func TestPerf_CountDebtsPairOrderInMemory(t *testing.T) {
	poster := &recordingPoster{}
	svc := inventory_v1.NewService(nil, poster, nil, nil, nil, nil, nil, nil, nil, nil)
	ctx := context.Background()

	posted := make([]inventory_mutations.CountTransaction, 0, 2*debtBenchOwners)

	for k := range debtBenchOwners {
		owner := debtBenchWarehouse - debtBenchOwners/2 + uint64(k)
		if owner >= debtBenchWarehouse {
			owner++
		}

		posted = append(posted,
			inventory_mutations.CountTransaction{
				Transaction: models.InventoryTransaction{ID: uint64(2 * k), TeamID: owner},
				TxType:      models.TxProblem, BrokenValue: float64(1_000 + k), LostValue: float64(400 + k),
			},
			inventory_mutations.CountTransaction{
				Transaction: models.InventoryTransaction{ID: uint64(2*k + 1), TeamID: owner},
				TxType:      models.TxFound, ClaimedValue: float64(100 + k),
			},
		)
	}

	const calls = 20_000

	versions := map[string]func() error{
		"before": func() error {
			return postCountDebtsBefore514(ctx, nil, poster, debtBenchWarehouse, debtBenchActor, posted)
		},
		"after": func() error { return svc.PostCountDebts(ctx, nil, debtBenchWarehouse, debtBenchActor, posted) },
	}

	for _, name := range []string{"before", "after", "before", "after"} {
		started := time.Now()

		for range calls {
			poster.damaged = poster.damaged[:0]

			err := versions[name]()
			if err != nil {
				t.Fatalf("%s: %v", name, err)
			}
		}

		t.Logf("PERF postCountDebts in memory %-6s %d postings a call: %.2f µs a call",
			name, len(poster.damaged), float64(time.Since(started).Nanoseconds())/1000/calls)
	}
}

// postCountDebtsBefore514 is postCountDebts as it was before #514, verbatim but for the receiver: the postings in the
// order handed.
func postCountDebtsBefore514(
	ctx context.Context,
	tx *gorm.DB,
	liability inventory_v1.LiabilityPoster,
	warehouseID, actor uint64,
	posted []inventory_mutations.CountTransaction,
) error {
	for _, ct := range posted {
		if ct.Transaction.TeamID == warehouseID {
			continue
		}

		for _, money := range []struct {
			amount float64
			kind   inventory_v1.StockDamageKind
		}{{ct.BrokenValue, inventory_v1.StockDamageBroken}, {ct.LostValue, inventory_v1.StockDamageLost}, {ct.ClaimedValue, inventory_v1.StockDamageFound}} {
			// As the count valued it, the exact double; the ledger posts it unrounded.
			amount := money.amount
			if !san_money.Positive(amount) {
				continue
			}

			err := liability.PostStockDamage(ctx, tx, ct.Transaction.TeamID, warehouseID, ct.Transaction.ID,
				actor, amount, money.kind)
			if err != nil {
				return err
			}
		}
	}

	return nil
}
