package inventory_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// PLACEMENT HISTORY IS THE PUT-AWAYS AND THE MOVES, IN ONE READ (backlog #158 — docs/acceptances/inventory/transaction.md
// given 6, *"a row: received onto rack A, +10, with who and when"*; Errors entry placement-history-leaves-out-the-receipt).
// The warehouse product page's Placement History asked StockHistory for MOVE alone, so a restock's receipt onto a rack
// never showed there. StockHistoryFilter now takes several `kinds` beside its one `kind` (as RackHistoryFilter.kinds
// serves the rack page's placement lens): RECEIVE + MOVE answer the receipt and the move's two legs — never the pick —
// counted as the rows they are. The single `kind` keeps answering its own kind alone for its other callers (the page's
// last stock-take asks ADJUST), and the two together are the kinds asked.
func TestStockHistory_PlacementKindsAreTheReceiptAndTheMoves(t *testing.T) {
	svc, db, rakA, rakB := otStocked(t)
	b1 := hitamBatch(t, db).ID

	// Given 6's ground: 10 received onto Rak A (otStocked), all 10 moved from Rak A to Rak B, 2 picked off Rak B for an
	// order — and a price correction of the batch, which touches no rack.
	moveHitam(t, svc, rakA, rakB, 10)

	_, err := take(svc, "key-158-pick", line(otKaosHitam, 2))
	if err != nil {
		t.Fatalf("take: %v", err)
	}

	_, err = svc.BatchRevalue(ctxAs(8, otMelati, sellerRole), connect.NewRequest(revalueRequest(b1, 10000, 11000)))
	if err != nil {
		t.Fatalf("revalue: %v", err)
	}

	placement := []inventoryv1.MovementKind{
		inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE,
		inventoryv1.MovementKind_MOVEMENT_KIND_MOVE,
	}

	// The put-aways and the moves: the move's two legs and the receipt, newest first — no pick, no price correction.
	got := historyFiltered(t, svc, &inventoryv1.StockHistoryFilter{ProductId: otKaosHitam, Kinds: placement})
	wantExactly(t, "RECEIVE + MOVE", got,
		hrow{inventoryv1.MovementKind_MOVEMENT_KIND_MOVE, rakB, b1, 10, 10},
		hrow{inventoryv1.MovementKind_MOVEMENT_KIND_MOVE, rakA, b1, -10, 0},
		hrow{inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE, rakA, b1, 10, 10},
	)

	// Who and when ride on the receipt as on every row: the restock's accepter, the movement's time.
	receipt := got[2]
	if receipt.GetActorUserId() != 1 || receipt.GetCreatedAt() == "" {
		t.Fatalf("the receipt = %+v, want its accepter (user 1) and its time", receipt)
	}

	// The one `kind` keeps its reach alone: MOVE is the move's two legs, no receipt.
	wantExactly(t, "kind MOVE", historyFiltered(t, svc, &inventoryv1.StockHistoryFilter{
		ProductId: otKaosHitam, Kind: inventoryv1.MovementKind_MOVEMENT_KIND_MOVE,
	}),
		hrow{inventoryv1.MovementKind_MOVEMENT_KIND_MOVE, rakB, b1, 10, 10},
		hrow{inventoryv1.MovementKind_MOVEMENT_KIND_MOVE, rakA, b1, -10, 0},
	)

	// `kind` and `kinds` together are the kinds asked; a kind named twice, or UNSPECIFIED among them, asks nothing more.
	wantExactly(t, "kind RECEIVE + kinds MOVE", historyFiltered(t, svc, &inventoryv1.StockHistoryFilter{
		ProductId: otKaosHitam,
		Kind:      inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE,
		Kinds: []inventoryv1.MovementKind{
			inventoryv1.MovementKind_MOVEMENT_KIND_MOVE,
			inventoryv1.MovementKind_MOVEMENT_KIND_UNSPECIFIED,
			inventoryv1.MovementKind_MOVEMENT_KIND_MOVE,
		},
	}),
		hrow{inventoryv1.MovementKind_MOVEMENT_KIND_MOVE, rakB, b1, 10, 10},
		hrow{inventoryv1.MovementKind_MOVEMENT_KIND_MOVE, rakA, b1, -10, 0},
		hrow{inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE, rakA, b1, 10, 10},
	)

	// A price correction answers when its kind is among those asked, and only then.
	kinds := kindCounts(historyFiltered(t, svc, &inventoryv1.StockHistoryFilter{
		ProductId: otKaosHitam,
		Kinds: []inventoryv1.MovementKind{
			inventoryv1.MovementKind_MOVEMENT_KIND_MOVE,
			inventoryv1.MovementKind_MOVEMENT_KIND_REVALUATION,
		},
	}))
	if len(kinds) != 2 || kinds[inventoryv1.MovementKind_MOVEMENT_KIND_MOVE] != 2 ||
		kinds[inventoryv1.MovementKind_MOVEMENT_KIND_REVALUATION] != 1 {
		t.Fatalf("MOVE + REVALUATION = %v, want the two legs and the price correction", kinds)
	}

	// Nothing asked is everything, as before: the pick, the two legs, the receipt and the price correction.
	all := kindCounts(historyFiltered(t, svc, &inventoryv1.StockHistoryFilter{ProductId: otKaosHitam}))
	if len(all) != 4 || all[inventoryv1.MovementKind_MOVEMENT_KIND_PICK] != 1 || all[inventoryv1.MovementKind_MOVEMENT_KIND_MOVE] != 2 ||
		all[inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE] != 1 || all[inventoryv1.MovementKind_MOVEMENT_KIND_REVALUATION] != 1 {
		t.Fatalf("no kind asked = %v, want every movement", all)
	}
}

// A BATCH'S HISTORY TAKES THE SAME KINDS: narrowed to the batch, `kinds` keeps that batch's rows of every kind asked —
// its receipt and its pick — and the single `kind` its own alone. A move writes no batch row, so RECEIVE + MOVE on a
// batch is its receipt.
func TestStockHistory_ABatchsHistoryTakesSeveralKinds(t *testing.T) {
	svc, db, rakA, rakB := otStocked(t)
	b1 := hitamBatch(t, db).ID

	moveHitam(t, svc, rakA, rakB, 10)

	_, err := take(svc, "key-158-batch-pick", line(otKaosHitam, 2))
	if err != nil {
		t.Fatalf("take: %v", err)
	}

	got := kindCounts(historyFiltered(t, svc, &inventoryv1.StockHistoryFilter{
		ProductId: otKaosHitam,
		BatchId:   b1,
		Kinds: []inventoryv1.MovementKind{
			inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE,
			inventoryv1.MovementKind_MOVEMENT_KIND_PICK,
		},
	}))
	if len(got) != 2 || got[inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE] != 1 || got[inventoryv1.MovementKind_MOVEMENT_KIND_PICK] != 1 {
		t.Fatalf("batch %d, RECEIVE + PICK = %v, want its receipt and its pick", b1, got)
	}

	pick := kindCounts(historyFiltered(t, svc, &inventoryv1.StockHistoryFilter{
		ProductId: otKaosHitam, BatchId: b1, Kind: inventoryv1.MovementKind_MOVEMENT_KIND_PICK,
	}))
	if len(pick) != 1 || pick[inventoryv1.MovementKind_MOVEMENT_KIND_PICK] != 1 {
		t.Fatalf("batch %d, kind PICK = %v, want its pick alone", b1, pick)
	}

	placed := kindCounts(historyFiltered(t, svc, &inventoryv1.StockHistoryFilter{
		ProductId: otKaosHitam,
		BatchId:   b1,
		Kinds: []inventoryv1.MovementKind{
			inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE,
			inventoryv1.MovementKind_MOVEMENT_KIND_MOVE,
		},
	}))
	if len(placed) != 1 || placed[inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE] != 1 {
		t.Fatalf("batch %d, RECEIVE + MOVE = %v, want its receipt (a move writes no batch row)", b1, placed)
	}
}

// historyFiltered is StockHistory in Gudang 5 under the given filter, page one — its ids counted as its total.
func historyFiltered(t *testing.T, svc *inventory_v1.Service, filter *inventoryv1.StockHistoryFilter) []*inventoryv1.StockMovement {
	t.Helper()

	res, err := svc.StockHistory(context.Background(), connect.NewRequest(&inventoryv1.StockHistoryRequest{
		WarehouseId: otWarehouse,
		Filter:      filter,
		Page:        page1(),
	}))
	if err != nil {
		t.Fatalf("StockHistory: %v", err)
	}

	if uint64(len(res.Msg.GetIds())) != res.Msg.GetPageInfo().GetTotalItems() {
		t.Fatalf("a page of %d ids for a total of %d", len(res.Msg.GetIds()), res.Msg.GetPageInfo().GetTotalItems())
	}

	return stockHistoryRows(res.Msg)
}

// wantExactly is wantHistory with no row past the wanted ones.
func wantExactly(t *testing.T, what string, got []*inventoryv1.StockMovement, want ...hrow) {
	t.Helper()

	if len(got) != len(want) {
		t.Fatalf("%s: %d rows, want exactly %d: %+v", what, len(got), len(want), got)
	}

	wantHistory(t, what, got, want...)
}

func kindCounts(rows []*inventoryv1.StockMovement) map[inventoryv1.MovementKind]int {
	counts := map[inventoryv1.MovementKind]int{}
	for _, m := range rows {
		counts[m.GetKind()]++
	}

	return counts
}
