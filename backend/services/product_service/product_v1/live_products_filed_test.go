package product_v1_test

import (
	"context"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
)

// The categories these tests file products under — far above any id another test or the dev seed hands out, because the
// count is every team's and the test database may already hold other tests' committed products.
const (
	lpfFull     uint64 = 9_317_001
	lpfArchived uint64 = 9_317_002
	lpfEmpty    uint64 = 9_317_003
)

// WHAT HOLDS A CATEGORY DELETE (a-category-holding-products-is-not-deleted): every team's LIVE products filed directly
// on it. An archived one does not hold it, and a product on another category is not counted.
func TestLiveProductsFiled_CountsEveryTeamsLiveProductsOnly(t *testing.T) {
	db := san_testdb.DB(t)
	ctx := context.Background()

	fileProduct(t, db, 31, lpfFull, "LPF-A1", false)
	fileProduct(t, db, 32, lpfFull, "LPF-B1", false)
	fileProduct(t, db, 33, lpfFull, "LPF-C1", true)
	fileProduct(t, db, 31, lpfArchived, "LPF-A2", true)
	fileProduct(t, db, 32, lpfArchived, "LPF-B2", true)

	cases := []struct {
		name       string
		categoryID uint64
		want       int64
	}{
		{"two teams' live products, the archived one left out", lpfFull, 2},
		{"only archived products", lpfArchived, 0},
		{"none filed at all", lpfEmpty, 0},
	}

	for _, c := range cases {
		got, err := product_v1.LiveProductsFiled(ctx, db, c.categoryID)
		if err != nil {
			t.Fatalf("%s: LiveProductsFiled: %v", c.name, err)
		}

		if got != c.want {
			t.Fatalf("%s: LiveProductsFiled = %d, want %d", c.name, got, c.want)
		}
	}
}
