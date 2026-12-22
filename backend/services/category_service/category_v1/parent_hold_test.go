package category_v1_test

import (
	"context"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// A SUB-CATEGORY NEVER LANDS UNDER A DELETED PARENT (backlog #319 — a category with sub-categories is not deleted,
// the-category-page-is-a-tree): a create naming a deleted parent is refused with FailedPrecondition — it WAS a category,
// and is gone — while an id that never was one stays InvalidArgument (TestCategoryCreate_BadParentRejected). The parent
// hold that keeps this true under a race is parent_hold_race_test.go's (-tags raceaudit).
func TestCategoryCreate_UnderADeletedParentIsRefused(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	gone := insertCategory(t, db, "Induk Dihapus PH", nil)

	err := db.Exec(`UPDATE categories SET deleted = TRUE WHERE id = ?`, gone).Error
	if err != nil {
		t.Fatalf("delete the parent: %v", err)
	}

	_, err = svc.CategoryCreate(context.Background(), connect.NewRequest(&categoryv1.CategoryCreateRequest{
		Name: "Anak Yatim PH", ParentId: gone,
	}))
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("create under a deleted parent = %v, want FailedPrecondition", err)
	}

	if refusalOf(t, err).GetParentDeleted().GetParentId() != gone {
		t.Fatalf("refusal %v, want parent_deleted naming parent %d", refusalOf(t, err), gone)
	}

	if !strings.Contains(err.Error(), "was deleted") {
		t.Fatalf("refusal = %q, want it to say the parent was deleted", err.Error())
	}

	var children int64

	err = db.Raw(`SELECT COUNT(*) FROM categories WHERE parent_id = ?`, gone).Scan(&children).Error
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	if children != 0 {
		t.Fatalf("%d categories under the deleted parent, want none", children)
	}
}

// The same for a MOVE: a category moved under a deleted parent is refused with FailedPrecondition and stays where it
// was; a rename of the same category (no parent sent) is not asked about any parent and still saves.
func TestCategoryUpdate_MoveUnderADeletedParentIsRefused(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	home := insertCategory(t, db, "Rumah Asal PH", nil)
	gone := insertCategory(t, db, "Tujuan Dihapus PH", nil)
	id := insertCategory(t, db, "Dipindah PH", &home)

	err := db.Exec(`UPDATE categories SET deleted = TRUE WHERE id = ?`, gone).Error
	if err != nil {
		t.Fatalf("delete the target: %v", err)
	}

	_, err = svc.CategoryUpdate(context.Background(), connect.NewRequest(&categoryv1.CategoryUpdateRequest{
		CategoryId: id, ParentId: proto.Uint64(gone),
	}))
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("move under a deleted parent = %v, want FailedPrecondition", err)
	}

	if refusalOf(t, err).GetParentDeleted().GetParentId() != gone {
		t.Fatalf("refusal %v, want parent_deleted naming parent %d", refusalOf(t, err), gone)
	}

	if !strings.Contains(err.Error(), "was deleted") {
		t.Fatalf("refusal = %q, want it to say the parent was deleted", err.Error())
	}

	var parent uint64

	err = db.Raw(`SELECT parent_id FROM categories WHERE id = ?`, id).Scan(&parent).Error
	if err != nil {
		t.Fatalf("read: %v", err)
	}

	if parent != home {
		t.Fatalf("parent_id = %d after the refused move, want %d (where it was)", parent, home)
	}

	resp, err := svc.CategoryUpdate(context.Background(), connect.NewRequest(&categoryv1.CategoryUpdateRequest{
		CategoryId: id, Name: proto.String("Dipindah PH Baru"),
	}))
	if err != nil {
		t.Fatalf("rename: %v", err)
	}

	if resp.Msg.GetCategory().GetParentId() != home {
		t.Fatalf("rename moved it to %d, want %d", resp.Msg.GetCategory().GetParentId(), home)
	}
}
