package sideload

import (
	"crypto/rand"
	"encoding/hex"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/config"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/old_model"
)

// A product's category path is read from the old database once, then from the index — after its rows are gone, and in
// a later run (the index reopened); a product filed under no category is an empty path, cached as the answer it is.
func TestProductCategorySideloadGetByProductID(t *testing.T) {
	db := san_testdb.DB(t)

	buf := make([]byte, 5)
	_, _ = rand.Read(buf)
	schema := "dmc_" + hex.EncodeToString(buf)

	// The old categories in a scratch schema, first on this transaction's search path (rolled back with it). Kaos
	// Hitam (10) is filed under every level of Fashion > Kaos > Kaos Polos, inserted leaf first; Tanpa Kategori (11)
	// under none.
	for _, sql := range []string{
		`CREATE SCHEMA ` + schema,
		`CREATE TABLE ` + schema + `.categories (id bigint PRIMARY KEY, parent_id bigint, level int, name text)`,
		`CREATE TABLE ` + schema + `.product_category (product_id bigint, category_id bigint)`,
		`SET LOCAL search_path TO ` + schema,
		`INSERT INTO categories VALUES (1, NULL, 0, 'Fashion'), (2, 1, 1, 'Kaos'), (3, 2, 2, 'Kaos Polos')`,
		`INSERT INTO product_category VALUES (10, 3), (10, 1), (10, 2)`,
	} {
		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	cfg := &config.Config{Cache: config.Cache{SideloadDir: t.TempDir()}}

	sideload, closeIndex, err := NewProductCategorySideload(cfg, &database.MigrationDatabase{OldDB: db})
	if err != nil {
		t.Fatalf("NewProductCategorySideload: %v", err)
	}

	want := "Fashion(0, top) > Kaos(1) > Kaos Polos(2)"

	got, err := sideload.GetByProductID(10)
	if err != nil || pathText(got) != want {
		t.Fatalf("first read = %q, %v; want %q from the database, top level first", pathText(got), err, want)
	}

	none, err := sideload.GetByProductID(11)
	if err != nil || none == nil || len(none) != 0 {
		t.Fatalf("a product under no category = %#v, %v; want an empty path", none, err)
	}

	if n := sideload.(*productCategorySideload).index.Len(); n != 2 {
		t.Errorf("index holds %d paths, want 2 (the empty one is cached too)", n)
	}

	// Gone from the database, and Tanpa Kategori filed afterwards: the index answers as it was.
	for _, sql := range []string{`DELETE FROM product_category WHERE product_id = 10`, `INSERT INTO product_category VALUES (11, 1)`} {
		err = db.Exec(sql).Error
		if err != nil {
			t.Fatal(err)
		}
	}

	got, err = sideload.GetByProductID(10)
	if err != nil || pathText(got) != want {
		t.Fatalf("second read = %q, %v; want %q from the index", pathText(got), err, want)
	}

	none, err = sideload.GetByProductID(11)
	if err != nil || len(none) != 0 {
		t.Fatalf("Tanpa Kategori again = %q, %v; want the cached empty path", pathText(none), err)
	}

	// A later run: the index closed and opened again reads the same paths from disk.
	closeIndex()

	sideload, closeIndex, err = NewProductCategorySideload(cfg, &database.MigrationDatabase{OldDB: db})
	if err != nil {
		t.Fatalf("reopening: %v", err)
	}

	t.Cleanup(closeIndex)

	got, err = sideload.GetByProductID(10)
	if err != nil || pathText(got) != want {
		t.Fatalf("after reopening = %q, %v; want %q from disk", pathText(got), err, want)
	}
}

func pathText(path []*old_model.ProductCategory) string {
	text := ""

	for i, category := range path {
		if i > 0 {
			text += " > "
		}

		text += category.Name + "(" + string(rune('0'+category.Level))
		if category.TopLevel {
			text += ", top"
		}

		text += ")"
	}

	return text
}
