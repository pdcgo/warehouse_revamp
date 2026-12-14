//go:build raceaudit

// Concurrency audit for RestockRequestNoteAdd — a restock's notes are a timeline, added to and never edited
// (a-restocks-notes-are-a-timeline-added-to-never-edited). Both teams add at the same second as the normal case: the
// selling team and the warehouse each adding notes while two edits of the restock — which take the restock row FOR
// UPDATE — run beside them. An add takes no lock of its own (its insert's foreign key takes KEY SHARE on the restock,
// which only queues behind a FOR UPDATE), so every add must land, each with its own id, on the side of the team that
// wrote it — and an edit adds no note (the edit's note and its dual write went with backlog #218).
//
// Build-tagged so it never runs beside the rolling-back tests: san_race COMMITS. The table list is
// restock_request_supplier_race_test.go's; `restock_notes` goes with its restocks (ON DELETE CASCADE) and is listed first
// anyway.
//
//	go test -tags raceaudit -p 1 -count=1 -run 'TestRace_RestockRequestNoteAdd' -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"fmt"
	"slices"
	"sync"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// raceNoteSeed raises a committed restock for the race with `note` on it — the timeline's first note.
func raceNoteSeed(t *testing.T, db *gorm.DB, note string) uint64 {
	t.Helper()

	created, err := inventory_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil, nil).RestockRequestCreate(ctxUser(1),
		connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
			TeamId: raceRestockTeam, WarehouseId: raceRestockWarehouse, FinanceAccountId: 41, Note: note,
			Items: raceRestockItems(),
		}))
	if err != nil {
		t.Fatalf("seed restock: %v", err)
	}

	return created.Msg.GetRequest().GetId()
}

// SIXTEEN ADDS FROM BOTH SIDES AT ONCE, beside two edits of the same restock (each holding its row FOR UPDATE): every
// call lands; the timeline holds the raise's note and the sixteen adds — no more, no fewer: the edits add none — every id
// unique, and each add on its own team's side with its own writer.
func TestRace_RestockRequestNoteAdd_BothSidesAllKept(t *testing.T) {
	h := san_race.New(t, append([]string{"restock_notes"}, raceRestockTables...)...)
	svc := inventory_v1.NewService(h.DB(), nil, nil, nil, nil, nil, nil, nil, nil, nil)

	const adders = 16

	for round := range 5 {
		id := raceNoteSeed(t, h.DB(), "awal")

		var (
			mu    sync.Mutex
			added = map[uint64]*inventoryv1.RestockNote{}
		)

		res := h.Race(t, adders+2, func(i int) error {
			if i >= adders {
				// An ongoing edit — the resi only, a different one each — under the restock row's FOR UPDATE.
				_, err := svc.RestockRequestUpdate(ctxUser(uint64(500+i-adders)), connect.NewRequest(&inventoryv1.RestockRequestUpdateRequest{
					TeamId: raceRestockTeam, RequestId: id, WarehouseId: raceRestockWarehouse, FinanceAccountId: 41,
					Receipt: fmt.Sprintf("RACE-NOTE-%d-%d", round, i), Items: raceRestockItems(),
				}))

				return err
			}

			team := raceRestockTeam
			if i%2 == 1 {
				team = raceRestockWarehouse
			}

			resp, err := svc.RestockRequestNoteAdd(ctxUser(uint64(600+i)), connect.NewRequest(&inventoryv1.RestockRequestNoteAddRequest{
				TeamId: team, RequestId: id, Note: fmt.Sprintf("catatan %d", i),
			}))
			if err != nil {
				return err
			}

			mu.Lock()
			added[uint64(600+i)] = resp.Msg.GetNote()
			mu.Unlock()

			return nil
		})
		res.Name = fmt.Sprintf("round %d", round)

		if res.Failed() != 0 {
			res.Report(t)
			t.Fatalf("round %d: %d of %d calls failed", round, res.Failed(), adders+2)
		}

		var rows []rnStored

		err := h.DB().
			Raw(`SELECT id, side, note, created_by_user_id, is_override FROM restock_notes WHERE restock_id = ? ORDER BY id`, id).
			Scan(&rows).
			Error
		if err != nil {
			t.Fatal(err)
		}

		// The raise's note and the sixteen adds — the two edits add none.
		if len(rows) != 1+adders {
			t.Fatalf("round %d: the timeline holds %d rows, want %d: %+v", round, len(rows), 1+adders, rows)
		}

		ids := make([]uint64, 0, len(rows))
		byWriter := map[uint64]rnStored{}

		for _, r := range rows {
			ids = append(ids, r.ID)
			byWriter[r.CreatedByUserID] = r
		}

		slices.Sort(ids)
		if len(slices.Compact(ids)) != len(rows) {
			t.Fatalf("round %d: ids repeat: %+v", round, rows)
		}

		for writer, n := range added {
			i := writer - 600

			side, wantSide := "selling", inventoryv1.RestockNoteSide_RESTOCK_NOTE_SIDE_SELLING
			if i%2 == 1 {
				side, wantSide = "warehouse", inventoryv1.RestockNoteSide_RESTOCK_NOTE_SIDE_WAREHOUSE
			}

			stored, ok := byWriter[writer]
			if !ok || stored.ID != n.GetId() || stored.Side != side || n.GetSide() != wantSide || stored.Note != fmt.Sprintf("catatan %d", i) {
				t.Fatalf("round %d: add by %d answered %+v, the table holds %+v", round, writer, n, stored)
			}
		}

		if _, ok := byWriter[500]; ok {
			t.Fatalf("round %d: an edit added a note: %+v", round, byWriter[500])
		}

		if _, ok := byWriter[501]; ok {
			t.Fatalf("round %d: an edit added a note: %+v", round, byWriter[501])
		}
	}
}
