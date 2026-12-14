package inventory_v1_test

import (
	"bytes"
	"os"
	"regexp"
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// THE RAISE'S NOTE IS THE TIMELINE'S FIRST (a-restocks-notes-are-a-timeline-added-to-never-edited — *the raise*). Since
// backlog #218 a restock keeps no note of its own: the raise's non-empty note — trimmed, as an added note is — goes
// straight onto `restock_notes` as the selling team's first note, by the raiser, at the raise's instant; a blank one adds
// none. An edit carries no note any more, so it adds none and its trail says no note change. And the two migrations
// around the old columns: 00068 copied the notes written before it in; 00069's Down puts each side's latest note back.

// rnTimes is each row's time on a restock's timeline, oldest first.
func rnTimes(t *testing.T, db *gorm.DB, restockID uint64) []time.Time {
	t.Helper()

	var at []time.Time

	err := db.
		Model(&inventory_service_models.RestockNote{}).
		Where("restock_id = ?", restockID).
		Order("id").
		Pluck("created_at", &at).
		Error
	if err != nil {
		t.Fatal(err)
	}

	return at
}

// rnTrailNoteChanges counts the old *note* / *warehouse_note* changes on a restock's trail.
func rnTrailNoteChanges(t *testing.T, db *gorm.DB, restockID uint64) int64 {
	t.Helper()

	var n int64

	err := db.
		Raw(`SELECT count(*) FROM restock_log_changes c JOIN restock_logs l ON l.id = c.restock_log_id
		     WHERE l.restock_id = ? AND c.field IN ('note', 'warehouse_note')`, restockID).
		Scan(&n).
		Error
	if err != nil {
		t.Fatal(err)
	}

	return n
}

// THE RAISE: a note on the form is the timeline's first — the selling team's, by the raiser, at the raise's instant,
// the words trimmed. A raise with no note, or a blank one, adds none.
func TestRestockNotes_TheRaiseAddsTheFirstNote(t *testing.T) {
	db := san_testdb.DB(t)
	svc := nsService(t, db, &sentEvents{})

	r := nsRaise(t, svc, "  Untuk promo 10.10 \n")

	want := []rnStored{{0, "selling", "Untuk promo 10.10", arrBuyer, false}}
	got := rnRows(t, db, r.GetId())

	if len(got) == 1 {
		got[0].ID = 0
	}

	if !slices.Equal(got, want) {
		t.Fatalf("a raise with a note left %+v, want %+v", got, want)
	}

	stored := arrDetail(t, svc, r.GetId())
	if at := rnTimes(t, db, r.GetId()); at[0].Unix() != stored.GetCreatedAtUnix() {
		t.Fatalf("the first note reads added at %v, want the raise's instant (%d)", at[0], stored.GetCreatedAtUnix())
	}

	if got := rnRows(t, db, nsRaise(t, svc, "").GetId()); len(got) != 0 {
		t.Fatalf("a raise with no note left %+v", got)
	}

	if got := rnRows(t, db, nsRaise(t, svc, " \t\n ").GetId()); len(got) != 0 {
		t.Fatalf("a raise with a blank note left %+v", got)
	}
}

// ROOT RAISING FROM OUTSIDE THE TEAM: the first note carries the override mark, as every other stamp of the raise does.
func TestRestockNotes_AnOverrideRaiseStampsTheFirstNote(t *testing.T) {
	db := san_testdb.DB(t)
	svc := nsService(t, db, &sentEvents{})

	created, err := svc.RestockRequestCreate(ctxAs(nsRoot, arrSellingTeam, 0), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: arrSellingTeam, WarehouseId: arrWarehouse, FinanceAccountId: arrAccount,
		Receipt: "NS-ROOT-RAISE", ShipmentCost: 20000, Note: "oleh root", Items: arrLines(),
	}))
	if err != nil {
		t.Fatal(err)
	}

	want := []rnStored{{0, "selling", "oleh root", nsRoot, true}}
	got := rnRows(t, db, created.Msg.GetRequest().GetId())

	for i := range got {
		got[i].ID = 0
	}

	if !slices.Equal(got, want) {
		t.Fatalf("Root's raise left the timeline %+v, want %+v", got, want)
	}
}

// AN EDIT ADDS NO NOTE: the request carries none, so an ongoing edit — a line, the resi — leaves the timeline as it was
// and its trail row says no note change; an arrived edit of a line the same.
func TestRestockNotes_AnEditAddsNoNote(t *testing.T) {
	db := san_testdb.DB(t)
	svc := nsService(t, db, &sentEvents{})

	r := nsRaise(t, svc, "awal")

	edit := func(change func(*inventoryv1.RestockRequestUpdateRequest)) {
		t.Helper()

		req := tcAsStored(arrDetail(t, svc, r.GetId()))
		change(req)

		_, err := svc.RestockRequestUpdate(ctxUser(arrBuyer), connect.NewRequest(req))
		if err != nil {
			t.Fatalf("edit: %v", err)
		}
	}

	edit(func(req *inventoryv1.RestockRequestUpdateRequest) { req.Items[0].Count = 12 })
	edit(func(req *inventoryv1.RestockRequestUpdateRequest) { req.Receipt = "NS-EDITED-RESI" })

	nsMoveTo(t, db, svc, r, statusArrived)
	edit(func(req *inventoryv1.RestockRequestUpdateRequest) { req.Items[0].Count = 13 })

	want := []rnStored{{0, "selling", "awal", arrBuyer, false}}
	got := rnRows(t, db, r.GetId())

	for i := range got {
		got[i].ID = 0
	}

	if !slices.Equal(got, want) {
		t.Fatalf("after three edits the timeline holds %+v, want only the raise's note %+v", got, want)
	}

	if n := rnTrailNoteChanges(t, db, r.GetId()); n != 0 {
		t.Fatalf("the edits wrote %d note changes on the trail, want none", n)
	}
}

// rnMigration069Down is 00069's Down half — the text after `-- +goose Down`.
func rnMigration069Down(t *testing.T) []byte {
	t.Helper()

	sql, err := os.ReadFile("../db_migrations/00069_restocks_drop_old_notes.sql")
	if err != nil {
		t.Fatal(err)
	}

	_, down, ok := bytes.Cut(sql, []byte("-- +goose Down"))
	if !ok {
		t.Fatal("00069 has no Down")
	}

	return down
}

// rnOldColumns re-adds the 8 old note columns inside the test's transaction — 00069's Down ALTER, cut from the migration
// file itself — so a test can seed or read what the old columns held. The test's transaction rolls them back.
func rnOldColumns(t *testing.T, db *gorm.DB, down []byte) {
	t.Helper()

	alter := regexp.MustCompile(`(?s)ALTER TABLE restocks\s+ADD COLUMN note .*?;`).Find(down)
	if alter == nil {
		t.Fatal("00069's Down re-adds no columns")
	}

	err := db.Exec(string(alter)).Error
	if err != nil {
		t.Fatalf("re-add the old columns: %v", err)
	}
}

// 00068 COPIES THE NOTES WRITTEN BEFORE IT IN — its data step, read from the migration file itself and run here on
// old-style restocks (the old columns put back for the test by 00069's Down ALTER): each non-empty note and warehouse
// note becomes a row with its stored writer, override mark and time; a note from before 00050 keeps writer 0 and the
// restock's raise time; a restock with no notes adds none; and the rows are inserted oldest first, so id order is time
// order.
func TestRestockNotesMigration_CopiesTheNotesWrittenBefore(t *testing.T) {
	db := san_testdb.DB(t)

	sql, err := os.ReadFile("../db_migrations/00068_restock_notes.sql")
	if err != nil {
		t.Fatal(err)
	}

	step := regexp.MustCompile(`(?s)INSERT INTO restock_notes .*?ORDER BY [^;]*;`).Find(sql)
	if step == nil {
		t.Fatal("the data step is not in 00068")
	}

	day := func(d int) time.Time { return time.Date(2026, 9, d, 9, 0, 0, 0, time.UTC) }
	at := func(d int) *time.Time { v := day(d); return &v }

	// The restocks first, through the model as it is now; then the old columns, and what they held.
	seed := func(created time.Time) uint64 {
		t.Helper()

		r := inventory_service_models.Restock{
			TeamID: arrSellingTeam, WarehouseID: arrWarehouse, Status: "ongoing", CreatedAt: created, UpdatedAt: day(28),
		}

		err := db.Create(&r).Error
		if err != nil {
			t.Fatal(err)
		}

		return r.ID
	}

	old, both, house, none := seed(day(1)), seed(day(2)), seed(day(3)), seed(day(4))

	rnOldColumns(t, db, rnMigration069Down(t))

	write := func(id uint64, note string, by uint64, override bool, noteAt *time.Time, wNote string, wBy uint64, wOverride bool, wAt *time.Time) {
		t.Helper()

		err := db.Exec(`UPDATE restocks SET note = ?, note_by_user_id = ?, note_by_is_override = ?, note_at = ?,
		                warehouse_note = ?, warehouse_note_by_user_id = ?, warehouse_note_by_is_override = ?, warehouse_note_at = ?
		                WHERE id = ?`, note, by, override, noteAt, wNote, wBy, wOverride, wAt, id).Error
		if err != nil {
			t.Fatal(err)
		}
	}

	// Raised on the 1st, its note written before 00050 kept a writer: none stored.
	write(old, "catatan lama", 0, false, nil, "", 0, false, nil)
	// Raised on the 2nd; the selling note on the 10th by 21, the warehouse's on the 5th by Root from outside.
	write(both, "dari penjual", 21, false, at(10), "dari gudang", 900, true, at(5))
	// Only a warehouse note, on the 3rd.
	write(house, "", 0, false, nil, "rak penuh", 12, false, at(3))
	// No notes — and a cleared note keeps its writer, as 00050 stamps a raise with none.
	write(none, "", 11, false, at(4), "", 0, false, nil)

	err = db.Exec(string(step)).Error
	if err != nil {
		t.Fatalf("the data step: %v", err)
	}

	type copied struct {
		RestockID       uint64
		Side            string
		Note            string
		CreatedByUserID uint64
		IsOverride      bool
		CreatedAt       time.Time
	}

	var got []copied

	err = db.
		Raw(`SELECT restock_id, side, note, created_by_user_id, is_override, created_at FROM restock_notes
		     WHERE restock_id IN (?) ORDER BY id`, []uint64{old, both, house, none}).
		Scan(&got).
		Error
	if err != nil {
		t.Fatal(err)
	}

	want := []copied{
		{old, "selling", "catatan lama", 0, false, day(1)},
		{house, "warehouse", "rak penuh", 12, false, day(3)},
		{both, "warehouse", "dari gudang", 900, true, day(5)},
		{both, "selling", "dari penjual", 21, false, day(10)},
	}

	if len(got) != len(want) {
		t.Fatalf("the data step copied %+v, want %+v", got, want)
	}

	for i := range want {
		g := got[i]
		if g.RestockID != want[i].RestockID || g.Side != want[i].Side || g.Note != want[i].Note ||
			g.CreatedByUserID != want[i].CreatedByUserID || g.IsOverride != want[i].IsOverride || !g.CreatedAt.Equal(want[i].CreatedAt) {
			t.Fatalf("copied row %d reads %+v, want %+v (all: %+v)", i, g, want[i], got)
		}
	}
}

// 00069'S DOWN PUTS EACH SIDE'S LATEST NOTE BACK — its two fill statements, read from the migration file itself and run
// here after its ALTER: a restock's `note` (and writer, override mark, time) is its LATEST selling note — the highest id,
// not the latest time — and `warehouse_note` its latest warehouse note; a side with no note reads none (empty / 0 /
// false / NULL); a restock with no notes is left as the ALTER made it. Only the restocks this test seeded are read.
func TestRestockNotesMigration_DownPutsEachSidesLatestNoteBack(t *testing.T) {
	db := san_testdb.DB(t)
	svc := nsService(t, db, &sentEvents{})

	down := rnMigration069Down(t)

	fills := regexp.MustCompile(`(?s)UPDATE restocks AS r\s.*?WHERE latest\.restock_id = r\.id;`).FindAll(down, -1)
	if len(fills) != 2 {
		t.Fatalf("00069's Down has %d fill statements, want 2", len(fills))
	}

	day := func(d int) time.Time { return time.Date(2026, 10, d, 9, 0, 0, 0, time.UTC) }

	both, selling, house, none := nsRaise(t, svc, ""), nsRaise(t, svc, ""), nsRaise(t, svc, ""), nsRaise(t, svc, "")

	note := func(r *inventoryv1.RestockRequest, side, words string, by uint64, override bool, at time.Time) {
		t.Helper()

		err := db.Create(&inventory_service_models.RestockNote{
			RestockID: r.GetId(), Side: side, Note: words, CreatedByUserID: by, IsOverride: override, CreatedAt: at,
		}).Error
		if err != nil {
			t.Fatal(err)
		}
	}

	// Both sides, two notes each: the later-ADDED one wins, even when an earlier one carries a later time.
	note(both, "selling", "penjual pertama", 21, false, day(9))
	note(both, "warehouse", "gudang pertama", 14, false, day(2))
	note(both, "selling", "penjual terakhir", 900, true, day(3))
	note(both, "warehouse", "gudang terakhir", 15, false, day(4))
	// The selling side only.
	note(selling, "selling", "hanya penjual", 22, false, day(5))
	// The warehouse side only, by Root from outside.
	note(house, "warehouse", "hanya gudang", 901, true, day(6))
	// `none` has no notes.

	rnOldColumns(t, db, down)

	for _, fill := range fills {
		err := db.Exec(string(fill)).Error
		if err != nil {
			t.Fatalf("the fill: %v\n%s", err, fill)
		}
	}

	type oldNotes struct {
		ID                        uint64
		Note                      string
		NoteByUserID              uint64
		NoteByIsOverride          bool
		NoteAt                    *time.Time
		WarehouseNote             string
		WarehouseNoteByUserID     uint64
		WarehouseNoteByIsOverride bool
		WarehouseNoteAt           *time.Time
	}

	var got []oldNotes

	err := db.
		Raw(`SELECT id, note, note_by_user_id, note_by_is_override, note_at,
		            warehouse_note, warehouse_note_by_user_id, warehouse_note_by_is_override, warehouse_note_at
		     FROM restocks WHERE id IN (?) ORDER BY id`, []uint64{both.GetId(), selling.GetId(), house.GetId(), none.GetId()}).
		Scan(&got).
		Error
	if err != nil {
		t.Fatal(err)
	}

	at := func(d int) *time.Time { v := day(d); return &v }

	want := []oldNotes{
		{both.GetId(), "penjual terakhir", 900, true, at(3), "gudang terakhir", 15, false, at(4)},
		{selling.GetId(), "hanya penjual", 22, false, at(5), "", 0, false, nil},
		{house.GetId(), "", 0, false, nil, "hanya gudang", 901, true, at(6)},
		{none.GetId(), "", 0, false, nil, "", 0, false, nil},
	}

	if len(got) != len(want) {
		t.Fatalf("read %d restocks, want %d: %+v", len(got), len(want), got)
	}

	sameTime := func(a, b *time.Time) bool {
		if a == nil || b == nil {
			return a == nil && b == nil
		}

		return a.Equal(*b)
	}

	for i := range want {
		g, w := got[i], want[i]
		if g.ID != w.ID || g.Note != w.Note || g.NoteByUserID != w.NoteByUserID || g.NoteByIsOverride != w.NoteByIsOverride ||
			!sameTime(g.NoteAt, w.NoteAt) || g.WarehouseNote != w.WarehouseNote || g.WarehouseNoteByUserID != w.WarehouseNoteByUserID ||
			g.WarehouseNoteByIsOverride != w.WarehouseNoteByIsOverride || !sameTime(g.WarehouseNoteAt, w.WarehouseNoteAt) {
			t.Fatalf("restock %d reads %+v, want %+v", i, g, w)
		}
	}
}
