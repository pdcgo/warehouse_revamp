package inventory_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// A TRANSFER LIST ROW'S MISSING COUNTS WHAT A KOREKSI JUMLAH TERIMA TOOK OUT (backlog #480;
// docs/acceptances/inventory/warehouse_transfer.md given 39, *missing items shown on its row*;
// a-wrong-stock-in-is-a-received-count-correction: *the transfer's existing Kurang word, marked (koreksi)*). The lists
// draw a row's missing from each line's door MISSING count plus its `missing_by_correction`
// (features/warehouseTransfer/summary.ts missingOf — the warehouse's *N missing* badge, the selling team's *N units
// broken or missing*), and the list used to leave the second 0 — a transfer corrected down read no corrected-out units
// on its row while its page read them. The restock list's twin is restock_request_list_corrections_test.go (#479).
//
// The fixture is tcAccepted's: Melati sends 6 Kaos Hitam A → B, accepted two days ago as 5 (1 missing at the door) onto
// Rak B1 — B minted X1 (2) and X2 (3), the two source layers.
//
//	T       today: 5 → 3 (2 out of X2)                     → koreksi 2 — the row's missing 1 + 2
//	        then:  3 → 1 (X2's last and one of X1's: TWO rows) → koreksi 4 — the pieces summed, per line
//	        then:  1 → 2 (one back in)                      → koreksi 3 — net, never the largest piece
//	clean   1 Kaos Hitam (T's product), accepted whole, never corrected → 0
//	road    2 Kaos Polos, shipped, never accepted                       → 0
//
// clean holds T's product, so a fill keyed by product would land T's units on clean's line. A row carries the units
// alone, on every side (Melati, A and B): no money (missing_by_correction_total — a-warehouse-sees-no-seller-money, a
// list row is read by every side), no corrected_from, no history rows, no form facts — the detail's. The list's units
// are the detail's.

// tlLine is one list line's correction fields, as a row carries them.
type tlLine struct {
	koreksi int64
	extra   bool
}

// tlRow reads a list row's lines by product.
func tlRow(tr *inventoryv1.WarehouseTransfer) map[uint64]tlLine {
	out := map[uint64]tlLine{}

	for _, item := range tr.GetItems() {
		out[item.GetProductId()] = tlLine{
			koreksi: item.GetMissingByCorrection(),
			extra: item.MissingByCorrectionTotal != nil || item.CorrectedFrom != nil ||
				item.GetCorrectionFacts() != nil,
		}
	}

	return out
}

// tlMissing is the row's missing as the lists draw it (summary.ts missingOf, summed over the lines): each line's door
// missing plus its koreksi.
func tlMissing(tr *inventoryv1.WarehouseTransfer) int64 {
	var n int64

	for _, item := range tr.GetItems() {
		for _, p := range item.GetProblems() {
			if p.GetType() == inventoryv1.WarehouseTransferProblemType_WAREHOUSE_TRANSFER_PROBLEM_TYPE_MISSING {
				n += p.GetCount()
			}
		}

		n += item.GetMissingByCorrection()
	}

	return n
}

// tlListed is the transfers on a team's list, by id.
func tlListed(t *testing.T, f *tcFixture, team uint64) map[uint64]*inventoryv1.WarehouseTransfer {
	t.Helper()

	res, err := f.svc.WarehouseTransferList(ctxUser(1), connect.NewRequest(&inventoryv1.WarehouseTransferListRequest{
		TeamId: team, Page: page1(),
	}))
	if err != nil {
		t.Fatalf("list as team %d: %v", team, err)
	}

	out := map[uint64]*inventoryv1.WarehouseTransfer{}

	for _, item := range res.Msg.GetItems() {
		for _, tr := range item.GetWarehouseTransfer().GetMapData() {
			out[tr.GetId()] = tr
		}
	}

	return out
}

func TestWarehouseTransferList_ACorrectedRowCountsTheUnitsUnderMissing(t *testing.T) {
	f := tcAccepted(t, 5, 0)

	clean := f.create(t, wtLine(wtKaosHitam, 1))
	f.ship(t, clean.GetId())

	_, err := f.accept(clean.GetId(), 0, "", counted(itemOf(t, clean, wtKaosHitam), 1, 0, f.rakB2))
	if err != nil {
		t.Fatalf("accept clean: %v", err)
	}

	road := f.create(t, wtLine(wtKaosPolos, 2))
	f.ship(t, road.GetId())

	check := func(step string, wantT map[uint64]tlLine, wantMissing int64) {
		t.Helper()

		for _, side := range []struct {
			name string
			team uint64
		}{
			{"the owning team", otMelati},
			{"A, the sender", wtA},
			{"B, the receiver", wtB},
		} {
			rows := tlListed(t, f, side.team)

			for id, want := range map[uint64]map[uint64]tlLine{
				f.transfer.GetId(): wantT,
				clean.GetId():      {wtKaosHitam: {}},
				road.GetId():       {wtKaosPolos: {}},
			} {
				row, ok := rows[id]
				if !ok {
					t.Fatalf("%s, %s: transfer %d is not on the list", step, side.name, id)
				}

				got := tlRow(row)
				if len(got) != len(want) {
					t.Fatalf("%s, %s: transfer %d has lines %+v, want %+v", step, side.name, id, got, want)
				}

				for product, w := range want {
					if got[product] != w {
						t.Errorf("%s, %s: transfer %d's product %d reads %+v on the list, want %+v (koreksi, money/from/facts)",
							step, side.name, id, product, got[product], w)
					}
				}
			}

			if n := tlMissing(rows[f.transfer.GetId()]); n != wantMissing {
				t.Errorf("%s, %s: T's row reads %d missing, want %d", step, side.name, n, wantMissing)
			}

			if n := len(rows[f.transfer.GetId()].GetCountCorrections()); n != 0 {
				t.Errorf("%s, %s: T's row carries %d history rows — the detail's", step, side.name, n)
			}

			// THE LIST'S UNITS ARE THE DETAIL'S.
			for product, d := range tlRow(f.detailAs(t, side.team)) {
				if got := tlRow(rows[f.transfer.GetId()])[product]; got.koreksi != d.koreksi {
					t.Errorf("%s, %s: product %d — the list reads koreksi %d, the detail %d",
						step, side.name, product, got.koreksi, d.koreksi)
				}
			}
		}
	}

	// UNCORRECTED — every row 0; T's missing is the door's 1.
	check("before any correction", map[uint64]tlLine{wtKaosHitam: {}}, 1)

	// GIVEN 39's CORRECTION — counted too high, corrected down: 5 → 3 reads the 2 beside the door's 1.
	f.mustCorrect(t, 5, 3, f.rakB1)
	check("after 5 → 3", map[uint64]tlLine{wtKaosHitam: {koreksi: 2}}, 3)

	// TWO BATCHES IN ONE CORRECTION — 3 → 1 writes a row per batch it moved; the line reads their sum.
	f.mustCorrect(t, 3, 1, f.rakB1)
	check("after 3 → 1", map[uint64]tlLine{wtKaosHitam: {koreksi: 4}}, 5)

	// NET PER LINE — 1 → 2 gives one back.
	f.mustCorrect(t, 1, 2, f.rakB1)
	check("after 1 → 2", map[uint64]tlLine{wtKaosHitam: {koreksi: 3}}, 4)
}
