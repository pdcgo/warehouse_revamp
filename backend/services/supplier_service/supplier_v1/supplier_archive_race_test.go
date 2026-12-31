//go:build raceaudit

// Concurrency audit for SupplierArchive and SupplierChannelArchive against the deletes (the audit-sql skill,
// a-supplier-and-its-store-can-be-archived). One row, both orders: the second writer waits on the first's row lock, then
// re-evaluates its WHERE — so the outcome is consistent either way, and the only error is the typed NotFound.
//
//	go test -tags raceaudit -run 'TestInterleave_SupplierArchive|TestInterleave_SupplierChannelArchive' -v ./backend/services/supplier_service/supplier_v1/
package supplier_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
)

func raceArchive(ctx context.Context, supplierID uint64) func(*gorm.DB) error {
	return func(tx *gorm.DB) error {
		_, err := raceService(tx).SupplierArchive(ctx, connect.NewRequest(&supplierv1.SupplierArchiveRequest{
			TeamId: sellingA, SupplierId: supplierID,
		}))

		return err
	}
}

func raceDelete(ctx context.Context, supplierID uint64) func(*gorm.DB) error {
	return func(tx *gorm.DB) error {
		_, err := raceService(tx).SupplierDelete(ctx, connect.NewRequest(&supplierv1.SupplierDeleteRequest{
			TeamId: sellingA, SupplierId: supplierID,
		}))

		return err
	}
}

func raceChannelArchive(ctx context.Context, channelID uint64) func(*gorm.DB) error {
	return func(tx *gorm.DB) error {
		_, err := raceService(tx).SupplierChannelArchive(ctx, connect.NewRequest(&supplierv1.SupplierChannelArchiveRequest{
			TeamId: sellingA, ChannelId: channelID,
		}))

		return err
	}
}

func raceStoreDelete(ctx context.Context, channelID uint64) func(*gorm.DB) error {
	return func(tx *gorm.DB) error {
		_, err := raceService(tx).SupplierChannelDelete(ctx, connect.NewRequest(&supplierv1.SupplierChannelDeleteRequest{
			TeamId: sellingA, ChannelId: channelID,
		}))

		return err
	}
}

// Archive first: the delete waits on the archive's row lock, then finds the supplier still not deleted and deletes it —
// both land, no error. The row ends archived AND deleted (delete works on an archived supplier).
func TestInterleave_SupplierArchive_ThenDeleteBothLand(t *testing.T) {
	h := raceHarness(t)
	sup := insertSupplier(t, h.DB(), sellingA, "Sumber")
	ctx := context.Background()

	sched := h.Interleave(t,
		san_race.Do("A", "A archives (uncommitted)", raceArchive(ctx, sup.ID)),
		san_race.Block("B", "B deletes — waits on A's row lock", raceDelete(ctx, sup.ID)),
		san_race.Commit("A"),
		san_race.Commit("B"),
	)
	sched.Report(t)

	b := sched.Get("B deletes — waits on A's row lock")
	if !b.Blocked || b.Err != nil {
		t.Fatalf("B: blocked=%v err=%v — want blocked, then deleted", b.Blocked, b.Err)
	}

	got := loadSupplier(t, h.DB(), sup.ID)
	if !got.Archived || got.DeletedAt == nil {
		t.Fatalf("final archived=%v deleted_at=%v — want archived and deleted", got.Archived, got.DeletedAt)
	}
}

// Delete first: the archive waits on the delete's row lock, re-evaluates `deleted_at IS NULL` and matches nothing — the
// typed NotFound, never an archive of a deleted supplier. The row ends deleted, its flag untouched.
func TestInterleave_SupplierArchive_QueuedBehindADeleteIsNotFound(t *testing.T) {
	h := raceHarness(t)
	sup := insertSupplier(t, h.DB(), sellingA, "Sumber")
	ctx := context.Background()

	sched := h.Interleave(t,
		san_race.Do("B", "B deletes (uncommitted)", raceDelete(ctx, sup.ID)),
		san_race.Block("A", "A archives — waits on B's row lock", raceArchive(ctx, sup.ID)),
		san_race.Commit("B"),
		san_race.Commit("A"),
	)
	sched.Report(t)

	a := sched.Get("A archives — waits on B's row lock")
	if !a.Blocked || connect.CodeOf(a.Err) != connect.CodeNotFound {
		t.Fatalf("A: blocked=%v err=%v — want blocked, then NotFound", a.Blocked, a.Err)
	}

	wantRefusal(t, a.Err, "supplier_not_found")

	got := loadSupplier(t, h.DB(), sup.ID)
	if got.Archived || got.DeletedAt == nil {
		t.Fatalf("final archived=%v deleted_at=%v — want deleted, never archived", got.Archived, got.DeletedAt)
	}
}

// A store, archive first: the store delete waits, then deletes the archived store — both land.
func TestInterleave_SupplierChannelArchive_ThenDeleteBothLand(t *testing.T) {
	h := raceHarness(t)
	store := insertChannel(t, h.DB(), insertSupplier(t, h.DB(), sellingA, "Sumber").ID, "shopee", "Store")
	ctx := context.Background()

	sched := h.Interleave(t,
		san_race.Do("A", "A archives the store (uncommitted)", raceChannelArchive(ctx, store.ID)),
		san_race.Block("B", "B deletes the store — waits on A's row lock", raceStoreDelete(ctx, store.ID)),
		san_race.Commit("A"),
		san_race.Commit("B"),
	)
	sched.Report(t)

	b := sched.Get("B deletes the store — waits on A's row lock")
	if !b.Blocked || b.Err != nil {
		t.Fatalf("B: blocked=%v err=%v — want blocked, then deleted", b.Blocked, b.Err)
	}

	got := loadChannel(t, h.DB(), store.ID)
	if !got.Archived || got.DeletedAt == nil {
		t.Fatalf("final archived=%v deleted_at=%v — want archived and deleted", got.Archived, got.DeletedAt)
	}
}

// A store, delete first: the archive waits, re-evaluates `deleted_at IS NULL` and is the typed NotFound.
func TestInterleave_SupplierChannelArchive_QueuedBehindADeleteIsNotFound(t *testing.T) {
	h := raceHarness(t)
	store := insertChannel(t, h.DB(), insertSupplier(t, h.DB(), sellingA, "Sumber").ID, "shopee", "Store")
	ctx := context.Background()

	sched := h.Interleave(t,
		san_race.Do("B", "B deletes the store (uncommitted)", raceStoreDelete(ctx, store.ID)),
		san_race.Block("A", "A archives the store — waits on B's row lock", raceChannelArchive(ctx, store.ID)),
		san_race.Commit("B"),
		san_race.Commit("A"),
	)
	sched.Report(t)

	a := sched.Get("A archives the store — waits on B's row lock")
	if !a.Blocked || connect.CodeOf(a.Err) != connect.CodeNotFound {
		t.Fatalf("A: blocked=%v err=%v — want blocked, then NotFound", a.Blocked, a.Err)
	}

	wantRefusal(t, a.Err, "channel_not_found")

	got := loadChannel(t, h.DB(), store.ID)
	if got.Archived || got.DeletedAt == nil {
		t.Fatalf("final archived=%v deleted_at=%v — want deleted, never archived", got.Archived, got.DeletedAt)
	}
}
