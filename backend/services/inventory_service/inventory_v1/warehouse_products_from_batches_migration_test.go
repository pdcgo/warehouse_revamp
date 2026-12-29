package inventory_v1_test

import (
	"os"
	"strings"
	"testing"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// The fill of inventory 00077 (a-warehouses-product-list-is-its-links), run for real inside the test's transaction: the
// warehouse's product list reads its links now, so every (warehouse, product) a batch names is linked — its owner the
// batch's team — and every product listed before stays listed. All of it rolls back with the test.

// linksFromBatchesUp is 00077's Up, as goose runs it.
func linksFromBatchesUp(t *testing.T) string {
	t.Helper()

	raw, err := os.ReadFile("../db_migrations/00077_warehouse_products_from_batches.sql")
	if err != nil {
		t.Fatalf("the migration: %v", err)
	}

	parts := strings.SplitN(string(raw), "-- +goose Down", 2)
	if len(parts) != 2 {
		t.Fatal("the migration has no Down")
	}

	return parts[0]
}

// linkRow is one stored link: its product and its owner.
type linkRow struct {
	ProductID   uint64
	OwnerTeamID uint64
}

// A warehouse holding Melati's Kaos Hitam (two batches) and Sinar's Kaos Polos, with NO link for Kaos Hitam (as a
// product held before the link writers stood), Kaos Polos's link stored under another owner, and a link of Kaos Ungu
// with no batch (only asked for). The Up links Kaos Hitam once, under Melati — the list shows it again — keeps Kaos
// Polos's stored owner, leaves Kaos Ungu's link, and run again changes nothing.
func TestWarehouseProductsFromBatchesMigration_LinksWhatTheBatchesName(t *testing.T) {
	db := san_testdb.DB(t)
	svc := inventory_v1.NewService(db, nil, nil, nil, nil, wpsFacts(), nil, nil, nil, nil)

	rak := newRack(t, svc, otWarehouse, "rak-a")
	otRestock(t, svc, otMelati, otKaosHitam, 8, 80000, []*inventoryv1.RestockPlacement{{PlacementId: rak, Quantity: 8}})
	otRestock(t, svc, otMelati, otKaosHitam, 2, 24000, []*inventoryv1.RestockPlacement{{PlacementId: rak, Quantity: 2}})
	otRestock(t, svc, otSinar, otKaosPolos, 4, 80000, []*inventoryv1.RestockPlacement{{PlacementId: rak, Quantity: 4}})

	seed := []struct {
		statement string
		args      []any
	}{
		{`DELETE FROM warehouse_products WHERE warehouse_id = ? AND product_id = ?`, []any{otWarehouse, otKaosHitam}},
		{`UPDATE warehouse_products SET owner_team_id = 999 WHERE warehouse_id = ? AND product_id = ?`, []any{otWarehouse, otKaosPolos}},
		{`INSERT INTO warehouse_products (warehouse_id, product_id, owner_team_id) VALUES (?, ?, ?)`, []any{otWarehouse, opKaosUngu, otSinar}},
	}

	for _, s := range seed {
		err := db.Exec(s.statement, s.args...).Error
		if err != nil {
			t.Fatalf("seed %q: %v", s.statement, err)
		}
	}

	if listed, _ := wslOnTheList(t, svc, otWarehouse, otKaosHitam); listed {
		t.Fatal("the seed: Kaos Hitam still listed with no link")
	}

	up := linksFromBatchesUp(t)

	for run := 1; run <= 2; run++ {
		err := db.Exec(up).Error
		if err != nil {
			t.Fatalf("run %d of the Up: %v", run, err)
		}

		var links []linkRow

		err = db.Raw(`SELECT product_id, owner_team_id FROM warehouse_products WHERE warehouse_id = ? ORDER BY product_id`,
			otWarehouse).Scan(&links).Error
		if err != nil {
			t.Fatalf("read the links: %v", err)
		}

		want := map[uint64]uint64{otKaosHitam: otMelati, otKaosPolos: 999, opKaosUngu: otSinar}
		if len(links) != len(want) {
			t.Fatalf("run %d: links %v, want one each of %v", run, links, want)
		}

		for _, l := range links {
			if want[l.ProductID] != l.OwnerTeamID {
				t.Errorf("run %d: product %d linked under %d, want %d", run, l.ProductID, l.OwnerTeamID, want[l.ProductID])
			}
		}
	}

	if listed, onHand := wslOnTheList(t, svc, otWarehouse, otKaosHitam); !listed || onHand != 10 {
		t.Fatalf("after the fill Kaos Hitam listed %v with %d, want listed with its 10 units", listed, onHand)
	}
}
