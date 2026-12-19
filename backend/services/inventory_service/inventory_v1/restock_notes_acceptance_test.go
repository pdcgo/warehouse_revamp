package inventory_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// docs/acceptances/inventory/restock.md, given 22 (test_type unittest) — a restock's notes are a timeline, added to and
// never edited (a-restocks-notes-are-a-timeline-added-to-never-edited). Through the real validator and access
// interceptor (rsaSeed), every role of the given:
//
// 22 — selling:all wants to add a restock note (status ongoing, Product 1 10 pcs Rp 100.000, 1 earlier note, Warehouse 1,
// Account 1 operational), call RestockRequestNoteAdd → new note first in the notes list, newest first, with writer and
// time · target warehouse sees new note. The API's order: a restock PAGE draws each page oldest first
// (the-restock-pages-notes-read-like-a-chat) — given 87, a frontend given.

// rsaNotes is a restock's timeline, newest first, as `team` reads it through RestockRequestNoteList: the selling team
// through the role's own client, the warehouse in-process as its owner.
func (w *rsaWorld) rsaNotes(t *testing.T, team, id uint64) []*inventoryv1.RestockNote {
	t.Helper()

	req := &inventoryv1.RestockRequestNoteListRequest{TeamId: team, RequestId: id, Page: &commonv1.CommonPagination{Page: 1, Limit: 10}}

	if team == rsaSelling1 {
		res, err := w.client.RestockRequestNoteList(context.Background(), rsaAs(w, req))
		rsaOK(t, w, "RestockRequestNoteList", err)

		return res.Msg.GetNotes()
	}

	res, err := w.svc.RestockRequestNoteList(rsaWarehouseCtx(team), connect.NewRequest(req))
	if err != nil {
		t.Fatalf("the notes as warehouse %d: %v", team, err)
	}

	return res.Msg.GetNotes()
}

// 22 — the new note is first in the notes list (newest first), by the role's own person with a time, on the selling side; Warehouse 1 —
// the restock's target — reads the same note on top.
func TestRestockAcceptance_22_AddARestockNote(t *testing.T) {
	rsaEach(t, imSellingAll, func(t *testing.T, w *rsaWorld) {
		r := w.rsaRaise(t, 0, rsaLine(rsaProduct1, 10))

		// The 1 earlier note, Selling 1's owner's.
		_, err := w.svc.RestockRequestNoteAdd(rsaSellerCtx(), connect.NewRequest(&inventoryv1.RestockRequestNoteAddRequest{
			TeamId: rsaSelling1, RequestId: r.GetId(), Note: "catatan awal",
		}))
		if err != nil {
			t.Fatalf("the earlier note: %v", err)
		}

		res, err := w.client.RestockRequestNoteAdd(context.Background(), rsaAs(w, &inventoryv1.RestockRequestNoteAddRequest{
			TeamId: rsaSelling1, RequestId: r.GetId(), Note: "titip ke driver",
		}))
		rsaOK(t, w, "RestockRequestNoteAdd", err)

		added := res.Msg.GetNote()

		// new note first in the notes list, newest first, with writer and time
		mine := w.rsaNotes(t, rsaSelling1, r.GetId())
		if len(mine) != 2 {
			t.Fatalf("the timeline holds %d notes, want the earlier one and the new one: %v", len(mine), mine)
		}

		top := mine[0]
		rsaWant(t, "new note first in the notes list", top.GetNote(), "titip ke driver")
		rsaWant(t, "new note first in the notes list (its id)", top.GetId(), added.GetId())
		rsaWant(t, "with writer", top.GetCreatedByUserId(), w.person)
		rsaWant(t, "on the selling side", top.GetSide(), inventoryv1.RestockNoteSide_RESTOCK_NOTE_SIDE_SELLING)
		rsaWant(t, "the earlier note below it", mine[1].GetNote(), "catatan awal")

		if top.GetCreatedAtUnix() == 0 || top.GetCreatedAtUnix() < mine[1].GetCreatedAtUnix() {
			t.Errorf("with time: the new note reads added at %d, the earlier one at %d", top.GetCreatedAtUnix(), mine[1].GetCreatedAtUnix())
		}

		// target warehouse sees new note
		theirs := w.rsaNotes(t, rsaWarehouse1, r.GetId())
		if len(theirs) != 2 {
			t.Fatalf("Warehouse 1 reads %d notes, want 2: %v", len(theirs), theirs)
		}

		rsaWant(t, "target warehouse sees new note", theirs[0].GetNote(), "titip ke driver")
		rsaWant(t, "target warehouse sees its writer", theirs[0].GetCreatedByUserId(), w.person)
		rsaWant(t, "target warehouse sees its time", theirs[0].GetCreatedAtUnix(), top.GetCreatedAtUnix())
	})
}
