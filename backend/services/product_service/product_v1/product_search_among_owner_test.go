package product_v1_test

import (
	"context"
	"slices"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	product_v1 "github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
)

// THE OWNER-TEAM FILTER and EVERY MATCH'S ID (backlog #446 phase B — the-warehouse-product-pages-take-the-selling-
// shape): the warehouse's Products list narrows its held set to one selling team's goods, AND with the term and the tags,
// in the page's one statement; and its summary cards sum over every match, so SearchAmongIDs hands back exactly the set
// the page and its total describe — the same narrowing, written once.
func TestSearchAmong_OwnerFilterAndEveryMatch(t *testing.T) {
	const (
		melati uint64 = 2
		sinar  uint64 = 3
	)

	db := san_testdb.DB(t)
	svc := newService(t, db)

	kaosMelati := insertProduct(t, db, melati, "T2-KAOS-01", "Kaos Temuan")
	kemeja := insertProduct(t, db, melati, "T2-KMJ-07", "Kemeja Flanel")
	kaosSinar := insertProduct(t, db, sinar, "T3-KAOS-01", "Kaos Temuan")
	sarung := insertProduct(t, db, sinar, "T3-SARUNG-1", "Sarung Tenun")
	outside := insertProduct(t, db, melati, "T2-KAOS-09", "Kaos Temuan Luar") // Melati's, never held

	laris := ptSeed(t, db, "Laris", "custom")

	for _, product := range []uint64{kaosMelati, kaosSinar, outside} {
		err := db.Exec(`INSERT INTO product_tag_links (product_id, tag_id) VALUES (?, ?)`, product, laris).Error
		if err != nil {
			t.Fatalf("tag %d: %v", product, err)
		}
	}

	held := []uint64{kaosMelati, kemeja, kaosSinar, sarung}

	cases := []struct {
		name   string
		search product_v1.ProductSearchAmong
		want   []uint64 // in the page's order: by name, then code
	}{
		{"every team", product_v1.ProductSearchAmong{}, []uint64{kaosMelati, kaosSinar, kemeja, sarung}},
		{"Melati", product_v1.ProductSearchAmong{OwnerTeamID: melati}, []uint64{kaosMelati, kemeja}},
		{"Sinar", product_v1.ProductSearchAmong{OwnerTeamID: sinar}, []uint64{kaosSinar, sarung}},
		{"Melati + kaos", product_v1.ProductSearchAmong{OwnerTeamID: melati, Q: "kaos"}, []uint64{kaosMelati}},
		{"Sinar + Laris", product_v1.ProductSearchAmong{OwnerTeamID: sinar, TagIDs: []uint64{laris}}, []uint64{kaosSinar}},
		{"Melati + sarung", product_v1.ProductSearchAmong{OwnerTeamID: melati, Q: "sarung"}, nil},
		{"a team holding nothing here", product_v1.ProductSearchAmong{OwnerTeamID: 99}, nil},
	}

	for _, c := range cases {
		search := c.search
		search.IDs = held
		search.Limit = 1

		// The page: one row, and the total of the narrowed list.
		rows, total, err := svc.SearchAmong(context.Background(), search)
		if err != nil {
			t.Fatalf("%s: SearchAmong: %v", c.name, err)
		}

		if total != int64(len(c.want)) || (len(c.want) > 0 && (len(rows) != 1 || rows[0].GetId() != c.want[0])) {
			t.Errorf("%s: page %v of %d, want the first of %v", c.name, rows, total, c.want)
		}

		for _, row := range rows {
			if c.search.OwnerTeamID > 0 && row.GetTeamId() != c.search.OwnerTeamID {
				t.Errorf("%s: row %d is team %d's", c.name, row.GetId(), row.GetTeamId())
			}
		}

		// Every match: the same list, whatever the window — and never one outside the held set.
		all, err := svc.SearchAmongIDs(context.Background(), search)
		if err != nil {
			t.Fatalf("%s: SearchAmongIDs: %v", c.name, err)
		}

		slices.Sort(all)

		want := slices.Clone(c.want)
		slices.Sort(want)

		if !slices.Equal(all, want) {
			t.Errorf("%s: every match = %v, want %v", c.name, all, want)
		}
	}

	// No held ids: nothing, and no question asked.
	none, err := svc.SearchAmongIDs(context.Background(), product_v1.ProductSearchAmong{OwnerTeamID: melati})
	if err != nil || len(none) != 0 {
		t.Fatalf("an empty set = %v, %v", none, err)
	}
}
