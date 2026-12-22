package inventory_v1_test

import (
	"fmt"
	"slices"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// A RESTOCK'S NOTES ARE A TIMELINE, ADDED TO AND NEVER EDITED (a-restocks-notes-are-a-timeline-added-to-never-edited):
// either of the restock's two teams adds a note — its side from which of the two the call is scoped to — in every status;
// another team's restock reads NotFound. An empty or blank note is refused; a note is trimmed. Adding writes no trail row
// and moves nothing else of the restock. The timeline reads newest first, a page at a time, by both teams.

const (
	rnSeller    uint64 = 41 // a selling team member adding a note
	rnKeeper    uint64 = 42 // a warehouse member adding a note
	rnStranger  uint64 = 43 // a member of a team the restock is not about
	rnOtherTeam uint64 = 3  // a selling team that did not raise the restock
)

var (
	rnSelling   = inventoryv1.RestockNoteSide_RESTOCK_NOTE_SIDE_SELLING
	rnWarehouse = inventoryv1.RestockNoteSide_RESTOCK_NOTE_SIDE_WAREHOUSE
)

func rnAdd(svc *inventory_v1.Service, user, teamID, requestID uint64, note string) (*inventoryv1.RestockNote, error) {
	resp, err := svc.RestockRequestNoteAdd(ctxUser(user), connect.NewRequest(&inventoryv1.RestockRequestNoteAddRequest{
		TeamId: teamID, RequestId: requestID, Note: note,
	}))
	if err != nil {
		return nil, err
	}

	return resp.Msg.GetNote(), nil
}

func rnList(svc *inventory_v1.Service, user, teamID, requestID uint64, page, limit uint32) (*inventoryv1.RestockRequestNoteListResponse, error) {
	resp, err := svc.RestockRequestNoteList(ctxUser(user), connect.NewRequest(&inventoryv1.RestockRequestNoteListRequest{
		TeamId: teamID, RequestId: requestID, Page: &commonv1.CommonPagination{Page: page, Limit: limit},
	}))
	if err != nil {
		return nil, err
	}

	return resp.Msg, nil
}

// rnStored is a restock's timeline as `restock_notes` holds it, oldest first.
type rnStored struct {
	ID              uint64
	Side            string
	Note            string
	CreatedByUserID uint64
	IsOverride      bool
}

func rnRows(t *testing.T, db *gorm.DB, restockID uint64) []rnStored {
	t.Helper()

	var rows []rnStored

	err := db.
		Raw(`SELECT id, side, note, created_by_user_id, is_override FROM restock_notes WHERE restock_id = ? ORDER BY id`, restockID).
		Scan(&rows).
		Error
	if err != nil {
		t.Fatalf("read restock_notes: %v", err)
	}

	return rows
}

// THE SIDE IS THE CALLER'S TEAM: the raising selling team writes *selling*, the receiving warehouse *warehouse* — each
// with its writer, no override, the restock's id and a time — and the note goes on the restock's timeline as stored.
func TestRestockRequestNoteAdd_TheSideIsTheCallersTeam(t *testing.T) {
	db := san_testdb.DB(t)
	svc := nsService(t, db, &sentEvents{})

	r := nsRaise(t, svc, "")

	sold, err := rnAdd(svc, rnSeller, arrSellingTeam, r.GetId(), "Untuk promo 12.12")
	if err != nil {
		t.Fatalf("the selling team adds: %v", err)
	}

	if sold.GetSide() != rnSelling || sold.GetCreatedByUserId() != rnSeller || sold.GetIsOverride() ||
		sold.GetRequestId() != r.GetId() || sold.GetNote() != "Untuk promo 12.12" || sold.GetCreatedAtUnix() == 0 || sold.GetId() == 0 {
		t.Fatalf("the selling team's note reads %+v, want side selling by %d on restock %d", sold, rnSeller, r.GetId())
	}

	kept, err := rnAdd(svc, rnKeeper, arrWarehouse, r.GetId(), "Kardus penyok di pojok")
	if err != nil {
		t.Fatalf("the warehouse adds: %v", err)
	}

	if kept.GetSide() != rnWarehouse || kept.GetCreatedByUserId() != rnKeeper || kept.GetIsOverride() {
		t.Fatalf("the warehouse's note reads %+v, want side warehouse by %d", kept, rnKeeper)
	}

	want := []rnStored{
		{sold.GetId(), "selling", "Untuk promo 12.12", rnSeller, false},
		{kept.GetId(), "warehouse", "Kardus penyok di pojok", rnKeeper, false},
	}
	if got := rnRows(t, db, r.GetId()); !slices.Equal(got, want) {
		t.Fatalf("restock_notes holds %+v, want %+v", got, want)
	}
}

// ANOTHER TEAM'S RESTOCK READS NOTFOUND — a selling team that did not raise it, a warehouse it is not going to — and
// nothing is added.
func TestRestockRequestNoteAdd_AnotherTeamsRestockIsNotFound(t *testing.T) {
	db := san_testdb.DB(t)
	svc := nsService(t, db, &sentEvents{})

	r := nsRaise(t, svc, "")

	for _, team := range []uint64{rnOtherTeam, arrOtherHouse} {
		_, err := rnAdd(svc, rnStranger, team, r.GetId(), "bukan restok kami")
		if connect.CodeOf(err) != connect.CodeNotFound {
			t.Fatalf("team %d adding to another team's restock: %v, want NotFound", team, err)
		}
		wantCase(t, err, "restock_not_found")

		_, err = rnList(svc, rnStranger, team, r.GetId(), 1, 20)
		if connect.CodeOf(err) != connect.CodeNotFound {
			t.Fatalf("team %d reading another team's restock's notes: %v, want NotFound", team, err)
		}
		wantCase(t, err, "restock_not_found")
	}

	if got := rnRows(t, db, r.GetId()); len(got) != 0 {
		t.Fatalf("a refused add left %+v", got)
	}
}

// AN EMPTY OR BLANK NOTE IS REFUSED (InvalidArgument), and nothing is added; a note with white space around it is kept
// trimmed.
func TestRestockRequestNoteAdd_AnEmptyOrBlankNoteIsRefused(t *testing.T) {
	db := san_testdb.DB(t)
	svc := nsService(t, db, &sentEvents{})

	r := nsRaise(t, svc, "")

	for _, blank := range []string{"", " ", "  \n\t  "} {
		_, err := rnAdd(svc, rnSeller, arrSellingTeam, r.GetId(), blank)
		if connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Fatalf("adding %q: %v, want InvalidArgument", blank, err)
		}
		wantCase(t, err, "restock_note_empty")
	}

	if got := rnRows(t, db, r.GetId()); len(got) != 0 {
		t.Fatalf("a refused note left %+v", got)
	}

	n, err := rnAdd(svc, rnSeller, arrSellingTeam, r.GetId(), "  \n Datang hari Senin \t ")
	if err != nil {
		t.Fatalf("a note with white space around it: %v", err)
	}

	if n.GetNote() != "Datang hari Senin" {
		t.Fatalf("the note reads %q, want it trimmed", n.GetNote())
	}

	if got := rnRows(t, db, r.GetId()); len(got) != 1 || got[0].Note != "Datang hari Senin" {
		t.Fatalf("restock_notes holds %+v, want the one note trimmed", got)
	}
}

// EVERY STATUS TAKES A NOTE, from both sides — ongoing, arrived, accepted, lost and cancelled.
func TestRestockRequestNoteAdd_EveryStatusTakesIt(t *testing.T) {
	for _, status := range []inventoryv1.RestockRequestStatus{ongoing, statusArrived, accepted, statusLost, cancelled} {
		t.Run(status.String(), func(t *testing.T) {
			db := san_testdb.DB(t)
			svc := nsService(t, db, &sentEvents{})

			r := nsRaise(t, svc, "")
			nsMoveTo(t, db, svc, r, status)

			if got := arrDetail(t, svc, r.GetId()).GetStatus(); got != status {
				t.Fatalf("the restock is %v, want %v", got, status)
			}

			_, err := rnAdd(svc, rnSeller, arrSellingTeam, r.GetId(), "dari penjual")
			if err != nil {
				t.Fatalf("the selling team adding on %v: %v", status, err)
			}

			_, err = rnAdd(svc, rnKeeper, arrWarehouse, r.GetId(), "dari gudang")
			if err != nil {
				t.Fatalf("the warehouse adding on %v: %v", status, err)
			}

			if got := rnRows(t, db, r.GetId()); len(got) != 2 {
				t.Fatalf("restock_notes holds %+v on %v, want both notes", got, status)
			}
		})
	}
}

// ADDING WRITES NO TRAIL ROW — the timeline is its own history — and moves nothing of the restock: its row (ctid) and
// its trail read as before.
func TestRestockRequestNoteAdd_WritesNoTrailRowAndMovesNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := nsService(t, db, &sentEvents{})

	r := nsRaise(t, svc, "catatan lama")

	before := arrDetail(t, svc, r.GetId())
	ctid := rnCtid(t, db, r.GetId())

	_, err := rnAdd(svc, rnSeller, arrSellingTeam, r.GetId(), "catatan baru")
	if err != nil {
		t.Fatal(err)
	}

	_, err = rnAdd(svc, rnKeeper, arrWarehouse, r.GetId(), "catatan gudang")
	if err != nil {
		t.Fatal(err)
	}

	after := arrDetail(t, svc, r.GetId())

	if len(after.GetLogs()) != len(before.GetLogs()) {
		t.Fatalf("adding notes wrote trail rows: %d → %d", len(before.GetLogs()), len(after.GetLogs()))
	}

	if got := rnCtid(t, db, r.GetId()); got != ctid {
		t.Fatalf("adding a note rewrote the restock's row (ctid %s → %s)", ctid, got)
	}
}

func rnCtid(t *testing.T, db *gorm.DB, id uint64) string {
	t.Helper()

	var ctid string

	err := db.Raw(`SELECT ctid::text FROM restocks WHERE id = ?`, id).Scan(&ctid).Error
	if err != nil {
		t.Fatal(err)
	}

	return ctid
}

// ROOT OR THE ADMINISTRATOR FROM OUTSIDE writes on the side of the team they act in, stamped as the override
// (an-override-is-stamped-in-every-service); a member's note is not.
func TestRestockRequestNoteAdd_AnOverrideIsStamped(t *testing.T) {
	db := san_testdb.DB(t)
	svc := nsService(t, db, &sentEvents{})

	r := nsRaise(t, svc, "")

	for _, c := range []struct {
		team     uint64
		role     role_basev1.Role
		side     inventoryv1.RestockNoteSide
		override bool
	}{
		{arrSellingTeam, role_basev1.Role_ROLE_UNSPECIFIED, rnSelling, true},
		{arrWarehouse, role_basev1.Role_ROLE_UNSPECIFIED, rnWarehouse, true},
		{arrSellingTeam, role_basev1.Role_ROLE_SELLING_OWNER, rnSelling, false},
	} {
		resp, err := svc.RestockRequestNoteAdd(ctxAs(nsRoot, c.team, c.role), connect.NewRequest(&inventoryv1.RestockRequestNoteAddRequest{
			TeamId: c.team, RequestId: r.GetId(), Note: "oleh root",
		}))
		if err != nil {
			t.Fatalf("team %d as %v: %v", c.team, c.role, err)
		}

		n := resp.Msg.GetNote()
		if n.GetSide() != c.side || n.GetIsOverride() != c.override || n.GetCreatedByUserId() != nsRoot {
			t.Fatalf("team %d as %v reads %+v, want side %v override %v by %d", c.team, c.role, n, c.side, c.override, nsRoot)
		}
	}
}

// THE TIMELINE READS NEWEST FIRST (id DESC), a page at a time, with the page's place among all the restock's notes —
// both sides' notes for both teams, and never another restock's.
func TestRestockRequestNoteList_NewestFirstAPageAtATime(t *testing.T) {
	db := san_testdb.DB(t)
	svc := nsService(t, db, &sentEvents{})

	r := nsRaise(t, svc, "")
	other := nsRaise(t, svc, "")

	var added []uint64

	for i := range 5 {
		user, team := rnSeller, arrSellingTeam
		if i%2 == 1 {
			user, team = rnKeeper, arrWarehouse
		}

		n, err := rnAdd(svc, user, team, r.GetId(), fmt.Sprintf("catatan %d", i))
		if err != nil {
			t.Fatal(err)
		}

		added = append(added, n.GetId())

		_, err = rnAdd(svc, rnSeller, arrSellingTeam, other.GetId(), fmt.Sprintf("restok lain %d", i))
		if err != nil {
			t.Fatal(err)
		}
	}

	newest := slices.Clone(added)
	slices.Reverse(newest)

	for _, reader := range []struct{ user, team uint64 }{{rnSeller, arrSellingTeam}, {rnKeeper, arrWarehouse}} {
		var read []uint64

		for page := uint32(1); page <= 3; page++ {
			got, err := rnList(svc, reader.user, reader.team, r.GetId(), page, 2)
			if err != nil {
				t.Fatalf("team %d page %d: %v", reader.team, page, err)
			}

			info := got.GetPageInfo()
			if info.GetCurrentPage() != page || info.GetTotalPage() != 3 || info.GetTotalItems() != 5 {
				t.Fatalf("team %d page %d reads page info %+v, want page %d of 3, 5 notes", reader.team, page, info, page)
			}

			for _, n := range got.GetNotes() {
				if n.GetRequestId() != r.GetId() {
					t.Fatalf("team %d read another restock's note %+v", reader.team, n)
				}

				read = append(read, n.GetId())
			}
		}

		if !slices.Equal(read, newest) {
			t.Fatalf("team %d reads the notes %v, want newest first %v", reader.team, read, newest)
		}
	}

	first, err := rnList(svc, rnKeeper, arrWarehouse, r.GetId(), 1, 20)
	if err != nil {
		t.Fatal(err)
	}

	sides := make([]inventoryv1.RestockNoteSide, 0, 5)
	for _, n := range first.GetNotes() {
		sides = append(sides, n.GetSide())
	}

	if !slices.Equal(sides, []inventoryv1.RestockNoteSide{rnSelling, rnWarehouse, rnSelling, rnWarehouse, rnSelling}) {
		t.Fatalf("the warehouse reads the sides %v, want both teams' notes newest first", sides)
	}

	empty, err := rnList(svc, rnSeller, arrSellingTeam, nsRaise(t, svc, "").GetId(), 1, 20)
	if err != nil {
		t.Fatal(err)
	}

	if len(empty.GetNotes()) != 0 || empty.GetPageInfo().GetTotalItems() != 0 {
		t.Fatalf("a restock with no notes reads %+v", empty)
	}
}

// A 1000-CHARACTER NOTE IS KEPT WHOLE — characters, not bytes: a thousand two-byte letters fit the column's CHECK.
func TestRestockRequestNoteAdd_AThousandCharactersFit(t *testing.T) {
	db := san_testdb.DB(t)
	svc := nsService(t, db, &sentEvents{})

	r := nsRaise(t, svc, "")
	long := strings.Repeat("é", 1000)

	n, err := rnAdd(svc, rnSeller, arrSellingTeam, r.GetId(), long)
	if err != nil {
		t.Fatalf("a 1000-character note: %v", err)
	}

	if n.GetNote() != long {
		t.Fatalf("the note reads %d characters, want 1000", len([]rune(n.GetNote())))
	}
}
