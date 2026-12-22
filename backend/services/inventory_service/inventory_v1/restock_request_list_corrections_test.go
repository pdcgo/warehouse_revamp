package inventory_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// A LIST ROW'S KURANG COUNTS WHAT A KOREKSI JUMLAH TERIMA TOOK OUT (backlog #479; docs/acceptances/inventory/restock.md
// given 86, *missing items shown on its row*; a-wrong-stock-in-is-a-received-count-correction: *the restock's existing
// Kurang word, marked (koreksi)*). Both lists draw *kurang N* from each line's door MISSING count plus its
// `missing_by_correction` (features/restock/summary.ts missingQuantity), and the list used to leave the second 0 — a
// restock corrected 10 → 8 from the list's ⋯ read no missing on its row while its page read 2.
//
// The fixture is rcAccepted's ledger restock R (accepted two days ago):
//
//	R        Kaos Hitam 10 in the box (1 broken) · Kaos Polos 4 of 5 (1 missing at the door)
//	         today: Hitam 10 → 8 (2 out)                    → Hitam koreksi 2, Polos 0 — the row's kurang 2 + 1
//	         then:  Hitam 8 → 9 (1 back), Polos 4 → 5 (1 in) → Hitam 1, Polos −1 — net per line, never per row
//	clean    the same two products, accepted whole, never corrected → 0 on both lines
//	road     the same two products, still on the way           → 0 on both lines
//
// clean holds R's products, so a fill keyed by product would land R's units on clean's lines. A row carries the units
// alone, on both sides: no money (missing_by_correction_total — a-warehouse-sees-no-seller-money, a list row is read by
// both), no corrected_from, no history rows, no form facts — the detail's. The list's units are the detail's.

// lcLine is one list line's correction fields, as a row carries them.
type lcLine struct {
	koreksi int64
	extra   bool
}

// lcRow reads a list row's lines by product.
func lcRow(r *inventoryv1.RestockRequest) map[uint64]lcLine {
	out := map[uint64]lcLine{}

	for _, item := range r.GetItems() {
		out[item.GetProductId()] = lcLine{
			koreksi: item.GetMissingByCorrection(),
			extra: item.MissingByCorrectionTotal != nil || item.CorrectedFrom != nil ||
				item.GetCorrectionFacts() != nil,
		}
	}

	return out
}

// lcShortfall is the row's *kurang N* as the lists draw it (summary.ts shortfall): each line's door missing plus its
// koreksi.
func lcShortfall(r *inventoryv1.RestockRequest) int64 {
	var n int64

	for _, item := range r.GetItems() {
		for _, p := range item.GetProblems() {
			if p.GetType() == inventoryv1.RestockProblemType_RESTOCK_PROBLEM_TYPE_MISSING {
				n += p.GetCount()
			}
		}

		n += item.GetMissingByCorrection()
	}

	return n
}

// lcListed is the restocks on a team's list, by id.
func lcListed(t *testing.T, f *rcFixture, team uint64) map[uint64]*inventoryv1.RestockRequest {
	t.Helper()

	out := map[uint64]*inventoryv1.RestockRequest{}
	for _, r := range listRows(t, f.svc, team, nil) {
		out[r.GetId()] = r
	}

	return out
}

func TestRestockRequestList_ACorrectedRowCountsTheUnitsUnderKurang(t *testing.T) {
	f := rcAccepted(t)

	clean := ledgerRestock(t, f.svc, 3000)

	_, err := f.svc.RestockRequestAccept(on(ctxUser(7), 2), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
		TeamId: ledgerWarehouse, RequestId: clean.GetId(),
		Lines: []*inventoryv1.RestockRequestReceivedLine{
			{ItemId: itemFor(clean, ledgerKaosHitam).GetId(), ReceivedCount: 10, Placements: placedOn(f.rakA, 10)},
			{ItemId: itemFor(clean, ledgerKaosPolos).GetId(), ReceivedCount: 5, Placements: placedOn(f.rakB, 5)},
		},
	}))
	if err != nil {
		t.Fatalf("accept clean: %v", err)
	}

	road := ledgerRestock(t, f.svc, 0)

	none := map[uint64]lcLine{ledgerKaosHitam: {}, ledgerKaosPolos: {}}

	check := func(step string, wantR map[uint64]lcLine, wantShortfall int64) {
		t.Helper()

		for _, side := range []struct {
			name string
			team uint64
		}{
			{"the seller", ledgerSellingTeam},
			{"the warehouse", ledgerWarehouse},
		} {
			rows := lcListed(t, f, side.team)

			for id, want := range map[uint64]map[uint64]lcLine{
				f.restock.GetId(): wantR,
				clean.GetId():     none,
				road.GetId():      none,
			} {
				row, ok := rows[id]
				if !ok {
					t.Fatalf("%s, %s: restock %d is not on the list", step, side.name, id)
				}

				got := lcRow(row)
				for product, w := range want {
					if got[product] != w {
						t.Errorf("%s, %s: restock %d's product %d reads %+v on the list, want %+v (koreksi, money/from/facts)",
							step, side.name, id, product, got[product], w)
					}
				}
			}

			if n := lcShortfall(rows[f.restock.GetId()]); n != wantShortfall {
				t.Errorf("%s, %s: R's row reads kurang %d, want %d", step, side.name, n, wantShortfall)
			}

			if n := len(rows[f.restock.GetId()].GetCountCorrections()); n != 0 {
				t.Errorf("%s, %s: R's row carries %d history rows — the detail's", step, side.name, n)
			}

			// THE LIST'S UNITS ARE THE DETAIL'S.
			detail := lcRow(f.detail(t, side.team))
			for product, d := range detail {
				if got := lcRow(rows[f.restock.GetId()])[product]; got.koreksi != d.koreksi {
					t.Errorf("%s, %s: product %d — the list reads koreksi %d, the detail %d",
						step, side.name, product, got.koreksi, d.koreksi)
				}
			}
		}
	}

	// UNCORRECTED — every row 0; R's kurang is the door's 1.
	check("before any correction", none, 1)

	// GIVEN 86's CORRECTION — 10 → 8: the row reads the 2 under kurang, beside the door's 1 on Polos.
	f.mustCorrect(t, asWarehouseOwner(), rcLine(f.hitam, 10, 8, f.rakA))
	check("after 10 → 8", map[uint64]lcLine{ledgerKaosHitam: {koreksi: 2}, ledgerKaosPolos: {}}, 3)

	// NET PER LINE — Hitam 8 → 9 gives one back, Polos 4 → 5 puts one in.
	f.mustCorrect(t, asWarehouseOwner(), rcLine(f.hitam, 8, 9, f.rakA), rcLine(f.polos, 4, 5, f.rakC))
	check("after 8 → 9 and 4 → 5", map[uint64]lcLine{ledgerKaosHitam: {koreksi: 1}, ledgerKaosPolos: {koreksi: -1}}, 1)
}
