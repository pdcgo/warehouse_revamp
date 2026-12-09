package category_v1_test

import (
	"context"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	category_v1 "github.com/pdcgo/warehouse_revamp/backend/services/category_service/category_v1"
)

// A PRODUCT MAY BE FILED ONLY ON A LIVE CATEGORY (a-category-holding-products-is-not-deleted, backlog #318): LockLive is
// true for a category that exists and is not deleted, false for a deleted one and for an id that is no category. The
// lock it takes, and the delete that waits on it, are cmd/app_development/category_delete_race_test.go's.
func TestLockLive_OnlyALiveCategoryTakesAProduct(t *testing.T) {
	db := san_testdb.DB(t)
	ctx := context.Background()

	live := insertCategory(t, db, "Kategori Hidup LL", nil)
	gone := insertCategory(t, db, "Kategori Dihapus LL", nil)

	err := db.Exec(`UPDATE categories SET deleted = TRUE WHERE id = ?`, gone).Error
	if err != nil {
		t.Fatalf("delete: %v", err)
	}

	for _, c := range []struct {
		name string
		id   uint64
		want bool
	}{
		{"live", live, true},
		{"deleted", gone, false},
		{"no category", 987_654_321, false},
	} {
		got, err := category_v1.LockLive(ctx, db, c.id)
		if err != nil {
			t.Fatalf("%s: LockLive: %v", c.name, err)
		}

		if got != c.want {
			t.Fatalf("%s: LockLive = %v, want %v", c.name, got, c.want)
		}
	}
}
