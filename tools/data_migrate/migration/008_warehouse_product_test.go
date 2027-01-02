package migration

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"strings"
	"testing"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// Each old warehouse product whose product `migrate products` copied is linked to the new warehouse its team's code
// names, under the new product's team. A row the new system cannot take yet waits, the old stock moving sends nothing
// again, and a row removed in the old system keeps its link.
func TestMigrateWarehouseProducts(t *testing.T) {
	db := san_testdb.Pool(t)
	revamp := san_testdb.DB(t)

	buf := make([]byte, 5)
	_, _ = rand.Read(buf)
	tag := hex.EncodeToString(buf)
	schema := "dmt_" + tag

	t.Cleanup(func() {
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + ` CASCADE`)
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + `_track CASCADE`)
	})

	exec := func(target *gorm.DB, sql string, args ...any) {
		t.Helper()

		err := target.Exec(sql, args...).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	// Team and product codes are unique in the whole test database: each carries the tag.
	wh1, wh2, wh3, s1, s2 := "WH1"+tag, "WH2"+tag, "WH3"+tag, "S1"+tag, "S2"+tag

	exec(db, `CREATE SCHEMA `+schema)
	exec(db, `CREATE TABLE `+schema+`.teams (id bigint PRIMARY KEY, team_code text, name text)`)
	exec(db, `CREATE TABLE `+schema+`.warehouses (id bigint PRIMARY KEY, name text)`)
	exec(db, `CREATE TABLE `+schema+`.products (id bigint PRIMARY KEY, team_id bigint, ref_id text, deleted boolean)`)
	exec(db, `CREATE TABLE `+schema+`.variation_values (id bigint PRIMARY KEY, product_id bigint)`)
	exec(db, `CREATE TABLE `+schema+`.warehouse_products (id bigint PRIMARY KEY, warehouse_id bigint, product_id bigint, stock bigint)`)
	exec(db, `INSERT INTO `+schema+`.teams VALUES (1, ?, 'Gudang Satu'), (2, ?, 'Gudang Dua'), (3, ?, 'Gudang Tiga'), (4, ?, 'Toko Satu'), (5, ?, 'Toko Dua')`,
		wh1, wh2, wh3, s1, s2)
	// Gudang Satu was renamed: the warehouse only, not its team.
	exec(db, `INSERT INTO `+schema+`.warehouses VALUES (1, 'Gudang Satu Baru'), (2, 'Gudang Dua'), (3, 'Gudang Tiga')`)
	exec(db, `INSERT INTO `+schema+`.products VALUES (10, 4, 'P-1', false), (11, 4, 'P-2', false), (12, 4, 'P-3', true), (13, 4, 'P-4', false), (14, 5, 'P-5', false), (15, 4, ' ', false)`)
	exec(db, `INSERT INTO `+schema+`.variation_values VALUES (1, 10), (2, 11), (3, 12), (4, 14), (5, 15)`)
	exec(db, `INSERT INTO `+schema+`.warehouse_products VALUES
		(100, 1, 10, 5),
		(101, 1, 11, 0),
		(102, 1, 12, 0),
		(103, 1, 13, 0),
		(104, 1, 14, 0),
		(105, 1, 15, 0),
		(106, 2, 10, 0),
		(107, 3, 10, 0)`)

	// The new system: Gudang Satu migrated, Gudang Dua not; Gudang Tiga's code held by a selling team; Toko Dua's name
	// held by two new teams (P-5 is in one of them, which one is not known); P-1 migrated, P-2 not yet.
	exec(revamp, `INSERT INTO teams (id, type, name, team_code) VALUES
		(990001, 'warehouse', 'Gudang Satu', ?),
		(990002, 'selling', 'Toko Satu', ?),
		(990003, 'selling', 'Toko Dua', ?),
		(990004, 'selling', 'Toko Dua', ?),
		(990005, 'selling', 'Lain', ?)`, wh1, s1, s2, "S2B"+tag, wh3)
	exec(revamp, `INSERT INTO products (id, team_id, product_code, name) VALUES (990101, 990002, ?, 'Satu'), (990103, 990003, ?, 'Lima')`,
		s1+"-P-1", s2+"-P-5")

	query := warehouseProductsQuery
	warehouseProductsQuery.Name = schema + ".migrate_warehouse_products"
	warehouseProductsQuery.Query = strings.NewReplacer(
		" warehouse_products ", " "+schema+".warehouse_products ",
		" warehouses ", " "+schema+".warehouses ",
		" teams ", " "+schema+".teams ",
		" products ", " "+schema+".products ",
		" variation_values ", " "+schema+".variation_values ",
	).Replace(query.Query)
	t.Cleanup(func() { warehouseProductsQuery = query })

	// links is each "<warehouse>/<product>" link at the new teams and the owner team it names.
	links := func() map[string]uint64 {
		t.Helper()

		var rows []struct {
			WarehouseID uint64
			ProductID   uint64
			OwnerTeamID uint64
		}

		err := revamp.Raw(`SELECT warehouse_id, product_id, owner_team_id FROM warehouse_products WHERE warehouse_id BETWEEN 990001 AND 990005`).Scan(&rows).Error
		if err != nil {
			t.Fatal(err)
		}

		got := map[string]uint64{}
		for _, row := range rows {
			got[fmt.Sprintf("%d/%d", row.WarehouseID, row.ProductID)] = row.OwnerTeamID
		}

		return got
	}

	acked := func() int64 {
		t.Helper()

		var n int64

		err := db.Raw(`SELECT count(*) FROM ` + schema + `_track.migrate_warehouse_products_view_track`).Scan(&n).Error
		if err != nil {
			t.Fatal(err)
		}

		return n
	}

	run := func(name string) {
		t.Helper()

		err := migrateWarehouseProducts(context.Background(), db, revamp)
		if err != nil {
			t.Fatalf("%s run: %v", name, err)
		}
	}

	run("first")

	// 6 rows (P-3 deleted and P-4 with no variation are none): only 100 linked; the others wait.
	if got := links(); len(got) != 1 || got["990001/990101"] != 990002 {
		t.Fatalf("links after the first run = %v (warehouse/product → owner), want only 990001/990101 under 990002", got)
	}

	if n := acked(); n != 1 {
		t.Errorf("%d rows acknowledged, want 1", n)
	}

	// P-2 migrated now, and the old stock of 100 moved. The new link of 100 is taken away first: a row sent again
	// would put it back.
	exec(revamp, `INSERT INTO products (id, team_id, product_code, name) VALUES (990102, 990002, ?, 'Dua')`, s1+"-P-2")
	exec(revamp, `DELETE FROM warehouse_products WHERE warehouse_id = 990001 AND product_id = 990101`)
	exec(db, `UPDATE `+schema+`.warehouse_products SET stock = 4 WHERE id = 100`)

	run("second")

	if got := links(); len(got) != 1 || got["990001/990102"] != 990002 {
		t.Fatalf("links after the second run = %v, want only 990001/990102 under 990002 (100 not sent again)", got)
	}

	if n := acked(); n != 2 {
		t.Errorf("%d rows acknowledged after the second run, want 2", n)
	}

	// Removed in the old system: its track row goes, the new link stays.
	exec(db, `DELETE FROM `+schema+`.warehouse_products WHERE id = 101`)

	run("third")

	if got := links(); len(got) != 1 || got["990001/990102"] != 990002 {
		t.Errorf("links after the old row was removed = %v, want 990001/990102 kept", got)
	}

	if n := acked(); n != 1 {
		t.Errorf("%d rows acknowledged after the old row was removed, want 1", n)
	}
}
