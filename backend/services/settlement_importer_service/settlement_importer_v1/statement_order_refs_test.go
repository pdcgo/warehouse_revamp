package settlement_importer_v1_test

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_service_models"
)

// THE SEARCH OVER THE ORDER REF (shop-entries-search-the-reference): the settlement rows whose statement line's order
// ref holds the text — case-insensitive, part of it, trimmed — read only from the lines that POSTED their row to the
// shop for a ref that found no order or several, as only those show their ref on Entri Toko. Never another team's,
// never another shop's when one is asked.
func TestSettlementLogIdsByOrderRef_FindsTheShopRowsByTheirLinesRef(t *testing.T) {
	db := san_testdb.DB(t)
	w := newWorld(t, db)
	ctx := context.Background()

	first := insertFile(t, db, team, shopeeShop, "shopee", "done", 2*time.Hour)
	again := insertFile(t, db, team, shopeeShop, "shopee", "done", time.Hour)
	tiktok := insertFile(t, db, team, tiktokShop, "tiktok", "done", time.Hour)
	theirs := insertFile(t, db, 13, 90, "shopee", "done", time.Hour)

	line := func(file uint64, no int, ref, outcome, reason string, logID uint64) {
		insertLogLine(t, db, file, settlement_importer_service_models.UploadedFileLine{
			LineNo: no, OrderRef: ref, Outcome: outcome, Reason: reason, SettlementLogID: logID,
		})
	}

	// 501: a ref that found no order — posted to the shop. 502: a ref on two live orders. Both show their ref.
	line(first, 1, "241101ABCD", "posted", "no_order", 501)
	line(first, 2, "241102DUPE", "posted", "several_orders", 502)
	// 503: the same ref FOUND its order — posted to the order's row, no shop row; 504: a later file only found 501.
	line(first, 3, "241101ABCX", "posted", "", 503)
	line(again, 1, "241101ABCD", "existing", "", 504)
	// 508: a line that only FOUND a row, even one naming the shop's reason, says nothing the posting line did not.
	line(again, 2, "241101ABCZ", "existing", "no_order", 508)
	// A held line names no row; the TikTok shop's own unmatched ref; another team's same ref.
	line(first, 4, "241101ABCD", "held", "refused", 0)
	line(tiktok, 1, "577001ABCD", "posted", "no_order", 505)
	line(theirs, 1, "241101ABCD", "posted", "no_order", 506)

	ask := func(teamID, shopID uint64, q string) []uint64 {
		t.Helper()

		ids, err := w.svc.SettlementLogIdsByOrderRef(ctx, teamID, shopID, q)
		if err != nil {
			t.Fatalf("SettlementLogIdsByOrderRef(%q): %v", q, err)
		}

		slices.Sort(ids)

		return ids
	}

	cases := []struct {
		name   string
		teamID uint64
		shopID uint64
		q      string
		want   []uint64
	}{
		{"a no_order line's ref, whole", team, 0, "241101ABCD", []uint64{501}},
		{"a ref that found its order, or a line that only found a row, names no shop row", team, 0, "241101ABC", []uint64{501}},
		{"a several_orders line's ref, part of it", team, 0, "DUPE", []uint64{502}},
		{"case-folded and trimmed", team, 0, "  241102dupe ", []uint64{502}},
		{"every shop of the team", team, 0, "abcd", []uint64{501, 505}},
		{"one shop", team, shopeeShop, "abcd", []uint64{501}},
		{"the other shop", team, tiktokShop, "abcd", []uint64{505}},
		{"another team's line stays theirs", 13, 0, "241101", []uint64{506}},
		{"the root team reads every team's", san_auth.RootTeamID, 0, "241101abcd", []uint64{501, 506}},
		{"a typed % is a character, not a wildcard", team, 0, "2411%ABCD", nil},
		{"nothing matches", team, 0, "ZZZ", nil},
	}

	for _, c := range cases {
		got := ask(c.teamID, c.shopID, c.q)
		if !slices.Equal(got, c.want) {
			t.Errorf("%s: ids = %v, want %v", c.name, got, c.want)
		}
	}

	// An empty search asks nothing of the table.
	none, err := w.svc.SettlementLogIdsByOrderRef(ctx, team, 0, "   ")
	if err != nil || none != nil {
		t.Errorf("blank q = %v (%v), want nil", none, err)
	}
}
