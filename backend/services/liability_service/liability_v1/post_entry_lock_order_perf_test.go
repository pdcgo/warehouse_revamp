//go:build perfaudit

// Performance of PostEntry's lock order (#511, owner A 2026-12-22: "the write must not get measurably slower"). The fix
// changes no statement — a sequence value, the pair's two balance upserts, the two log inserts — only their ORDER: both
// upserts first, the smaller team id's row first, then both entries. These time the write before and after in ONE
// process, on one full ledger (10 000 pairs of balances, 50 000 legs). "Before" is the old code kept verbatim below.
//
// HOW IT IS TIMED, and why. Go's clock on this Windows host moves in ~0.5 ms steps, a quarter of one posting, so a
// per-call median snaps between steps: the calls are timed in BLOCKS of 20 (~40 ms), the versions' blocks in turn,
// the turn rotated every round. A third version, "control", is the old code again: before vs control is the harness's
// own noise — a gap after must clear it to count.
//
//   - TestPerf_PostEntryLockOrder — each posting on its OWN committed transaction, as PostEntry gives a caller with
//     none (the order-fee, courier and payment paths): the cost a caller waits on. Commits for real, so it clears
//     liability_logs and liability_balances before and after (san_race's harness) — run it alone.
//   - TestPerf_PostEntryLockOrderInOneTransaction — the same inside one rolled-back test transaction, each posting a
//     savepoint: no commit, so only the statements' own cost.
//
// An internal test (package liability_v1) so both versions run against the same Service.
//
//	go test -tags perfaudit -p 1 -count=1 -run TestPerf_PostEntryLockOrder -v ./backend/services/liability_service/liability_v1/
package liability_v1

import (
	"context"
	"errors"
	"fmt"
	"math"
	"sort"
	"testing"
	"time"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
)

func TestPerf_PostEntryLockOrder(t *testing.T) {
	h := san_race.New(t, "liability_logs", "liability_balances")
	benchLockOrder(t, h.DB())
}

func TestPerf_PostEntryLockOrderInOneTransaction(t *testing.T) {
	benchLockOrder(t, san_testdb.DB(t))
}

const (
	lockBenchWarehouses = 200
	lockBenchSellers    = 50
	lockBenchRounds     = 60
	lockBenchBlock      = 20
)

func benchLockOrder(t *testing.T, base *gorm.DB) {
	db, probe := san_perf.Wrap(base)
	svc := NewService(db, nil, nil, nil)
	ctx := context.Background()

	seedLockBench(t, db)

	// The postings: a new source each, spread over the pairs, and each version's own turns alternate the direction —
	// the seller owes the warehouse (the debtor has the smaller id, so the fix takes the DEBTOR's row first: the order
	// changed) or the warehouse owes the seller (the creditor's row first either way: the order unchanged).
	next := 0
	turns := map[string]int{}

	posting := func(name string) Posting {
		next++
		turns[name]++

		warehouse := uint64(5000 + next%lockBenchWarehouses)
		seller := uint64(100 + (next/lockBenchWarehouses)%lockBenchSellers)
		debtor, creditor := seller, warehouse

		if turns[name]%2 == 1 {
			debtor, creditor = warehouse, seller
		}

		return Posting{
			DebtorTeamID: debtor, CreditorTeamID: creditor, Amount: float64(1_000 + next%97),
			SourceType: SourceTypeOrderFee, SourceID: uint64(10_000_000 + next), ActorID: 9,
		}
	}

	before := func(tx *gorm.DB, p Posting, st string) (uint64, error) { return postBothLegsBefore511(svc, tx, p, st) }
	versions := map[string]func(*gorm.DB, Posting, string) (uint64, error){
		"before":  before,
		"after":   svc.postBothLegs,
		"control": before,
	}

	// One posting as PostEntry makes it for a caller with no transaction: its own.
	call := func(name string) {
		p := posting(name)

		err := db.WithContext(ctx).Transaction(func(own *gorm.DB) error {
			_, postErr := versions[name](own, p, sourceTypeText(p.SourceType))

			return postErr
		})
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
	}

	// Warm-up: the pool and GORM's schema reflection are not the write's cost — and the same statements either way.
	for _, name := range []string{"before", "after"} {
		probe.Reset()
		call(name)
		t.Logf("%s: %d statements a posting", name, probe.Count())
	}

	orders := [][]string{{"before", "after", "control"}, {"after", "control", "before"}, {"control", "before", "after"}}
	blocks := map[string][]float64{} // µs a posting, one value a block

	for round := range lockBenchRounds {
		for _, name := range orders[round%len(orders)] {
			started := time.Now()

			for range lockBenchBlock {
				call(name)
			}

			blocks[name] = append(blocks[name], float64(time.Since(started).Microseconds())/lockBenchBlock)
		}
	}

	for _, name := range []string{"before", "control", "after"} {
		mean, spread := meanAndSpread(blocks[name])
		t.Logf("PERF PostEntry %-7s %d postings: median %.0f µs a posting (block medians), mean %.0f ± %.0f µs",
			name, lockBenchRounds*lockBenchBlock, medianOf(blocks[name]), mean, spread)
	}

	gap := func(a, b string) string {
		ma, mb := medianOf(blocks[a]), medianOf(blocks[b])

		return fmt.Sprintf("%.0f → %.0f µs (%+.1f%%)", ma, mb, 100*(mb-ma)/ma)
	}

	t.Logf("PERF PostEntry lock order: before → after %s · before → control (the noise) %s",
		gap("before", "after"), gap("before", "control"))
}

func seedLockBench(t *testing.T, db *gorm.DB) {
	t.Helper()

	balances := make([]liability_service_models.LiabilityBalance, 0, lockBenchWarehouses*lockBenchSellers*2)
	logs := make([]liability_service_models.LiabilityLog, 0, 50_000)

	for w := uint64(0); w < lockBenchWarehouses; w++ {
		for s := uint64(0); s < lockBenchSellers; s++ {
			warehouse, seller := 5000+w, 100+s
			balances = append(balances,
				liability_service_models.LiabilityBalance{TeamID: seller, CounterpartyID: warehouse, Balance: -1000},
				liability_service_models.LiabilityBalance{TeamID: warehouse, CounterpartyID: seller, Balance: 1000},
			)

			for i := uint64(0); i < 5 && len(logs) < cap(logs); i++ {
				source := w*1000 + s*10 + i + 1
				logs = append(logs,
					liability_service_models.LiabilityLog{TeamID: warehouse, CounterpartyID: seller, Amount: 200, SourceType: "order_fee", SourceID: source, GroupID: source},
					liability_service_models.LiabilityLog{TeamID: seller, CounterpartyID: warehouse, Amount: -200, SourceType: "order_fee", SourceID: source, GroupID: source},
				)
			}
		}
	}

	san_perf.SeedRows(t, db, balances)
	san_perf.SeedRows(t, db, logs)
}

func medianOf(xs []float64) float64 {
	cp := append([]float64(nil), xs...)
	sort.Float64s(cp)

	return cp[len(cp)/2]
}

// meanAndSpread is the mean and its standard error.
func meanAndSpread(xs []float64) (float64, float64) {
	sum := 0.0
	for _, x := range xs {
		sum += x
	}

	mean := sum / float64(len(xs))

	squares := 0.0
	for _, x := range xs {
		squares += (x - mean) * (x - mean)
	}

	return mean, math.Sqrt(squares/float64(len(xs)-1)) / math.Sqrt(float64(len(xs)))
}

// --- before #511, verbatim (post_entry.go's postBothLegs and postLeg as they were) -------------------------------

func postBothLegsBefore511(s *Service, tx *gorm.DB, p Posting, sourceType string) (uint64, error) {
	var groupID uint64

	err := tx.Raw("SELECT nextval('liability_group_seq')").Scan(&groupID).Error
	if err != nil {
		return 0, err
	}

	creditorAmount := p.Amount
	if p.Reversal {
		creditorAmount = -p.Amount
	}

	err = postLegBefore511(s, tx, p, groupID, p.CreditorTeamID, p.DebtorTeamID, creditorAmount, sourceType)
	if err != nil {
		return 0, err
	}

	err = postLegBefore511(s, tx, p, groupID, p.DebtorTeamID, p.CreditorTeamID, -creditorAmount, sourceType)
	if err != nil {
		return 0, err
	}

	return groupID, nil
}

func postLegBefore511(
	s *Service,
	tx *gorm.DB,
	p Posting,
	groupID, teamID, counterpartyID uint64,
	amount float64,
	sourceType string,
) error {
	balance, err := s.moveBalance(tx, teamID, counterpartyID, amount)
	if err != nil {
		return err
	}

	entry := liability_service_models.LiabilityLog{
		TeamID:         teamID,
		CounterpartyID: counterpartyID,
		Amount:         amount,
		SourceType:     sourceType,
		SourceID:       p.SourceID,
		Reversal:       p.Reversal,
		GroupID:        groupID,
		BalanceAfter:   balance,
		ActorID:        p.ActorID,
		IsOverride:     p.IsOverride,
	}

	err = tx.Create(&entry).Error
	if errors.Is(err, gorm.ErrDuplicatedKey) {
		return ErrAlreadyPosted
	}

	return err
}
