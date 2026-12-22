package inventory_v1_test

import (
	"context"
	"fmt"
	"slices"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_mutations"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// The lock order of a transaction posting several liability pairs (#514; the race itself is
// count_debts_lock_order_race_test.go, -tags raceaudit). These pin the ORDER postCountDebts hands its postings to the
// ledger in, with a recording poster and no database.

// orderedPosted is a finalize's transactions as PostCountFinalize hands them — by team, then problem · found · move —
// for warehouse 50 and owners 10 (below it), 70 and 90 (above it), the warehouse's own transaction among them.
func orderedPosted() []inventory_mutations.CountTransaction {
	return []inventory_mutations.CountTransaction{
		{Transaction: models.InventoryTransaction{ID: 1, TeamID: 10}, TxType: models.TxProblem, BrokenValue: 100, LostValue: 50},
		{Transaction: models.InventoryTransaction{ID: 2, TeamID: 10}, TxType: models.TxFound, ClaimedValue: 30},
		{Transaction: models.InventoryTransaction{ID: 3, TeamID: 50}, TxType: models.TxProblem, BrokenValue: 999},
		{Transaction: models.InventoryTransaction{ID: 4, TeamID: 70}, TxType: models.TxProblem, LostValue: 70},
		{Transaction: models.InventoryTransaction{ID: 5, TeamID: 70}, TxType: models.TxMove},
		{Transaction: models.InventoryTransaction{ID: 6, TeamID: 90}, TxType: models.TxProblem, BrokenValue: 90, LostValue: 9},
	}
}

// oldCountDebtsOrder is the order postCountDebts posted in before #514, kept verbatim: the transactions as handed,
// each one's broken, lost, then claimed — the warehouse's own and the zero amounts skipped.
func oldCountDebtsOrder(warehouseID uint64, posted []inventory_mutations.CountTransaction) []string {
	var out []string

	for _, ct := range posted {
		if ct.Transaction.TeamID == warehouseID {
			continue
		}

		for _, money := range []struct {
			amount float64
			kind   inventory_v1.StockDamageKind
		}{{ct.BrokenValue, inventory_v1.StockDamageBroken}, {ct.LostValue, inventory_v1.StockDamageLost}, {ct.ClaimedValue, inventory_v1.StockDamageFound}} {
			if money.amount <= 0 {
				continue
			}

			out = append(out, fmt.Sprintf("team %d tx %d %v kind %d", ct.Transaction.TeamID, ct.Transaction.ID, money.amount, money.kind))
		}
	}

	return out
}

func postedOrder(t *testing.T, warehouseID uint64, posted []inventory_mutations.CountTransaction) []string {
	t.Helper()

	poster := &recordingPoster{}
	svc := newServiceWithLiability(t, nil, poster)

	err := svc.PostCountDebts(context.Background(), nil, warehouseID, 7, posted)
	if err != nil {
		t.Fatalf("post: %v", err)
	}

	out := make([]string, 0, len(poster.damaged))

	for _, d := range poster.damaged {
		if d.warehouseID != warehouseID || d.actorID != 7 {
			t.Fatalf("posting %+v: want warehouse %d, actor 7", d, warehouseID)
		}

		out = append(out, fmt.Sprintf("team %d tx %d %v kind %d", d.ownerTeamID, d.movementID, d.amount, d.kind))
	}

	return out
}

// A FINALIZE WRITES WHAT IT WROTE BEFORE: handed its transactions in team order, postCountDebts posts exactly the old
// sequence — for one warehouse the team order IS the pair order (smaller team id, then larger), so the sort moves
// nothing.
func TestPostCountDebts_AFinalizesOrderIsUnchanged(t *testing.T) {
	got := postedOrder(t, 50, orderedPosted())
	want := oldCountDebtsOrder(50, orderedPosted())

	if len(want) != 6 {
		t.Fatalf("fixture: %d postings, want 6", len(want))
	}

	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("posted\n%v\nwant the old order\n%v", got, want)
	}
}

// ⚠ THE LOCK ORDER (#514): handed the same transactions REVERSED, postCountDebts still posts the pairs smaller team id
// first — (10,50), (50,70), (50,90) — and one pair's postings keep the order they came in (a stable sort). Posted in
// the order handed, two such transactions deadlock (40P01, 230 of 400 in the race test).
func TestPostCountDebts_PostsThePairsInOneOrderWhateverTheyAreHandedIn(t *testing.T) {
	reversed := orderedPosted()
	slices.Reverse(reversed)

	got := postedOrder(t, 50, reversed)

	want := []string{
		// Team 10's pair first: its found, then its problem's broken and lost — as handed, since one pair keeps its order.
		"team 10 tx 2 30 kind 2",
		"team 10 tx 1 100 kind 0",
		"team 10 tx 1 50 kind 1",
		"team 70 tx 4 70 kind 1",
		"team 90 tx 6 90 kind 0",
		"team 90 tx 6 9 kind 1",
	}

	// The warehouse's own transaction posts nothing either way, and neither does a move.
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("posted\n%v\nwant the pairs in order, each pair as handed\n%v", got, want)
	}
}
