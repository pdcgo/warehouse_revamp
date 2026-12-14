//go:build raceaudit

// Concurrency audit for a sub-category landing under a parent being deleted (the audit-sql skill, backlog #319 — a
// category with sub-categories is not deleted, the-category-page-is-a-tree): CategoryCreate / CategoryUpdate (a move)
// against CategoryDelete of the parent, two transactions in a written-down order.
//
//	go test -tags raceaudit -p 1 -count=1 -run 'TestInterleave_CategoryParent' -v ./backend/services/category_service/category_v1/
//
// The finding is audits/services/category_service/concurrency/CategoryDelete.md (finding 2).
package category_v1_test

import (
	"context"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	category_v1 "github.com/pdcgo/warehouse_revamp/backend/services/category_service/category_v1"
)

// raceParentWorld seeds two COMMITTED top-level categories — the parent P the delete aims at, and C, a category a move
// puts under P — and removes them, and anything the test created under P, afterwards. No table is wiped: the harness is
// given none, and cleans only what this test wrote.
func raceParentWorld(t *testing.T, name string) (*san_race.Harness, uint64, uint64) {
	t.Helper()

	h := san_race.New(t)
	db := h.DB()

	var parent, mover uint64

	err := db.Raw(`INSERT INTO categories (name) VALUES (?) RETURNING id`, name).Scan(&parent).Error
	if err != nil {
		t.Fatalf("parent %s: %v", name, err)
	}

	err = db.Raw(`INSERT INTO categories (name) VALUES (?) RETURNING id`, name+" Pindahan").Scan(&mover).Error
	if err != nil {
		t.Fatalf("mover %s: %v", name, err)
	}

	t.Cleanup(func() {
		db.Exec(`DELETE FROM categories WHERE parent_id = ? AND id <> ?`, parent, mover)
		db.Exec(`DELETE FROM categories WHERE id IN (?, ?)`, mover, parent)
	})

	return h, parent, mover
}

// The service on the step's transaction, with a filed-products reader that finds none — the products half is
// cmd/app_development/category_delete_race_test.go's.
func raceService(tx *gorm.DB) *category_v1.Service {
	return category_v1.NewService(tx, filedProducts{})
}

func raceCreateUnder(parent uint64, name string) func(tx *gorm.DB) error {
	return func(tx *gorm.DB) error {
		_, err := raceService(tx).CategoryCreate(
			context.Background(),
			connect.NewRequest(&categoryv1.CategoryCreateRequest{Name: name, ParentId: parent}),
		)

		return err
	}
}

func raceMoveUnder(categoryID, parent uint64) func(tx *gorm.DB) error {
	return func(tx *gorm.DB) error {
		_, err := raceService(tx).CategoryUpdate(
			context.Background(),
			connect.NewRequest(&categoryv1.CategoryUpdateRequest{CategoryId: categoryID, ParentId: proto.Uint64(parent)}),
		)

		return err
	}
}

func raceDeleteCategory(categoryID uint64) func(tx *gorm.DB) error {
	return func(tx *gorm.DB) error {
		_, err := raceService(tx).CategoryDelete(
			context.Background(),
			connect.NewRequest(&categoryv1.CategoryDeleteRequest{CategoryId: categoryID}),
		)

		return err
	}
}

type parentOutcome struct {
	Deleted  bool
	Children int64 // every category under P, deleted or not — a refused create must have written none
	Active   int64 // the active ones
}

func readParent(t *testing.T, db *gorm.DB, parent uint64) parentOutcome {
	t.Helper()

	var out parentOutcome

	err := db.Raw(`SELECT c.deleted,
       (SELECT COUNT(*) FROM categories k WHERE k.parent_id = c.id) AS children,
       (SELECT COUNT(*) FROM categories k WHERE k.parent_id = c.id AND NOT k.deleted) AS active
FROM categories c WHERE c.id = ?`, parent).Scan(&out).Error
	if err != nil {
		t.Fatalf("read the outcome: %v", err)
	}

	return out
}

func readParentOf(t *testing.T, db *gorm.DB, categoryID uint64) uint64 {
	t.Helper()

	var parent *uint64

	err := db.Raw(`SELECT parent_id FROM categories WHERE id = ?`, categoryID).Scan(&parent).Error
	if err != nil {
		t.Fatalf("read the parent: %v", err)
	}

	if parent == nil {
		return 0
	}

	return *parent
}

// waited fails unless the step blocked on the other transaction and went on once it ended.
func waited(t *testing.T, step san_race.StepResult, what string) {
	t.Helper()

	if !step.Blocked || !step.Released {
		t.Fatalf("%s did not wait for the other transaction (%+v) — the race is open again", what, step)
	}
}

// refusedAs fails unless err is a FailedPrecondition whose sentence holds want.
func refusedAs(t *testing.T, err error, want, what string) {
	t.Helper()

	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("%s = %v, want FailedPrecondition", what, err)
	}

	if !strings.Contains(err.Error(), want) {
		t.Fatalf("%s = %q, want it to say %q", what, err.Error(), want)
	}
}

// A SUB-CATEGORY CREATED IN A TRANSACTION STILL IN FLIGHT holds its parent FOR KEY SHARE (holdParent), so the parent's
// delete — FOR UPDATE first — BLOCKS until the create commits, and its sub-category count, read after the wait, sees the
// new one: the delete is refused and the parent stays, with its sub-category. Before #319 the delete returned at once
// and the sub-category landed live under a deleted parent.
func TestInterleave_CategoryParent_ACreateInFlightHoldsTheDelete(t *testing.T) {
	h, parent, _ := raceParentWorld(t, "Race Induk Buat Dulu")

	s := h.Interleave(t,
		san_race.Do("A", "CategoryCreate under P (not committed)", raceCreateUnder(parent, "Race Anak Buat Dulu")),
		san_race.Block("B", "CategoryDelete P", raceDeleteCategory(parent)),
		san_race.Commit("A"),
		san_race.Commit("B"),
	)
	s.Report(t)

	if err := s.Get("CategoryCreate under P (not committed)").Err; err != nil {
		t.Fatalf("CategoryCreate under a live parent: %v", err)
	}

	del := s.Get("CategoryDelete P")
	waited(t, del, "CategoryDelete")
	refusedAs(t, del.Err, "sub-categories", "CategoryDelete after the in-flight sub-category committed")

	got := readParent(t, h.DB(), parent)
	if got.Deleted || got.Active != 1 {
		t.Fatalf("outcome = %+v, want P kept with its 1 sub-category", got)
	}
}

// The other way round: a delete IN FLIGHT holds the parent FOR UPDATE, so the create's KEY SHARE BLOCKS until the delete
// commits, then reads the parent deleted — refused with FailedPrecondition. P is gone and nothing was created under it.
func TestInterleave_CategoryParent_ADeleteInFlightRefusesTheCreate(t *testing.T) {
	h, parent, _ := raceParentWorld(t, "Race Induk Hapus Dulu")

	s := h.Interleave(t,
		san_race.Do("B", "CategoryDelete P (not committed)", raceDeleteCategory(parent)),
		san_race.Block("A", "CategoryCreate under P", raceCreateUnder(parent, "Race Anak Terlambat")),
		san_race.Commit("B"),
		san_race.Commit("A"),
	)
	s.Report(t)

	if err := s.Get("CategoryDelete P (not committed)").Err; err != nil {
		t.Fatalf("CategoryDelete of an empty category: %v", err)
	}

	create := s.Get("CategoryCreate under P")
	waited(t, create, "CategoryCreate")
	refusedAs(t, create.Err, "was deleted", "CategoryCreate after the delete committed")

	got := readParent(t, h.DB(), parent)
	if !got.Deleted || got.Children != 0 {
		t.Fatalf("outcome = %+v, want P deleted with nothing created under it", got)
	}
}

// A MOVE IN FLIGHT holds its new parent the same way: the parent's delete waits for it, then counts the moved category
// and is refused — P stays, with C under it.
func TestInterleave_CategoryParent_AMoveInFlightHoldsTheDelete(t *testing.T) {
	h, parent, mover := raceParentWorld(t, "Race Induk Pindah Dulu")

	s := h.Interleave(t,
		san_race.Do("A", "move C under P (not committed)", raceMoveUnder(mover, parent)),
		san_race.Block("B", "CategoryDelete P", raceDeleteCategory(parent)),
		san_race.Commit("A"),
		san_race.Commit("B"),
	)
	s.Report(t)

	if err := s.Get("move C under P (not committed)").Err; err != nil {
		t.Fatalf("move under a live parent: %v", err)
	}

	del := s.Get("CategoryDelete P")
	waited(t, del, "CategoryDelete")
	refusedAs(t, del.Err, "sub-categories", "CategoryDelete after the in-flight move committed")

	got := readParent(t, h.DB(), parent)
	if got.Deleted || got.Active != 1 {
		t.Fatalf("outcome = %+v, want P kept with C under it", got)
	}

	if p := readParentOf(t, h.DB(), mover); p != parent {
		t.Fatalf("C's parent = %d, want P (%d)", p, parent)
	}
}

// And a delete in flight refuses the move: the move waits, reads P deleted, is refused — C stays at the top level.
func TestInterleave_CategoryParent_ADeleteInFlightRefusesTheMove(t *testing.T) {
	h, parent, mover := raceParentWorld(t, "Race Induk Hapus Lalu Pindah")

	s := h.Interleave(t,
		san_race.Do("B", "CategoryDelete P (not committed)", raceDeleteCategory(parent)),
		san_race.Block("A", "move C under P", raceMoveUnder(mover, parent)),
		san_race.Commit("B"),
		san_race.Commit("A"),
	)
	s.Report(t)

	if err := s.Get("CategoryDelete P (not committed)").Err; err != nil {
		t.Fatalf("CategoryDelete of an empty category: %v", err)
	}

	move := s.Get("move C under P")
	waited(t, move, "the move")
	refusedAs(t, move.Err, "was deleted", "the move after the delete committed")

	got := readParent(t, h.DB(), parent)
	if !got.Deleted || got.Children != 0 {
		t.Fatalf("outcome = %+v, want P deleted with nothing under it", got)
	}

	if p := readParentOf(t, h.DB(), mover); p != 0 {
		t.Fatalf("C's parent = %d after the refused move, want the top level", p)
	}
}
