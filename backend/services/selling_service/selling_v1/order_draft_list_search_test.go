package selling_v1_test

import (
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// THE DRAFTS LIST'S SEARCH AND SHOP FILTER (the-drafts-list-searches-and-filters-by-shop, owner B 2026-12-11): the
// search matches the marketplace's order number, the buyer's name, phone and username, the resi and the product titles
// on the draft's lines — any letter case, any part of the text, trimmed — and lists a draft once; the shop filter keeps
// one shop of the team. Both narrow the ready count, the total and the page alike.

// searchDrafts is page 1 (50 rows) of `userID`'s drafts in `teamID` under `filter`.
func searchDrafts(
	t *testing.T,
	svc *selling_v1.Service,
	userID, teamID uint64,
	filter *sellingv1.OrderDraftListFilter,
) *sellingv1.OrderDraftListResponse {
	t.Helper()

	res, err := svc.OrderDraftList(asUser(userID), connect.NewRequest(&sellingv1.OrderDraftListRequest{
		TeamId: teamID,
		Filter: filter,
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("OrderDraftList(user=%d, team=%d, %v): %v", userID, teamID, filter, err)
	}

	return res.Msg
}

// pushSearchable is one scrape (scrape()'s buyer, address and two lines) of `teamID` in `shopID` (0 = none) on ref
// `ref`, pushed by `userID`, with `edit` applied to the request first.
func pushSearchable(
	t *testing.T,
	svc *selling_v1.Service,
	userID, teamID, shopID uint64,
	ref string,
	edit func(*sellingv1.OrderDraftPushRequest),
) uint64 {
	t.Helper()

	msg := scrape()
	msg.TeamId = teamID
	msg.ShopId = shopID
	msg.ExternalId = ref

	if edit != nil {
		edit(msg)
	}

	return push(t, svc, userID, msg).GetDraft().GetId()
}

// makeReady fills in what Create needs beyond a scrape, KEEPING the draft's shop (finishDraft would set shop 21).
func makeReady(t *testing.T, db *gorm.DB, draftID uint64) {
	t.Helper()

	err := db.
		Model(&selling_service_models.OrderDraft{}).
		Where("id = ?", draftID).
		Updates(map[string]any{
			"warehouse_id":        11,
			"platform_total":      135000,
			"platform_created_at": time.Now().Add(-time.Hour),
			"shipment_channel_id": 1,
		}).
		Error
	if err != nil {
		t.Fatalf("make draft %d ready: %v", draftID, err)
	}
}

// listedIDs are the page's draft ids, sorted.
func listedIDs(msg *sellingv1.OrderDraftListResponse) []uint64 {
	ids := make([]uint64, 0, len(draftRows(msg)))
	for _, d := range draftRows(msg) {
		ids = append(ids, d.GetId())
	}

	slices.Sort(ids)

	return ids
}

// wantListed fails unless the page lists exactly `want` and the total says the same.
func wantListed(t *testing.T, msg *sellingv1.OrderDraftListResponse, what string, want ...uint64) {
	t.Helper()

	slices.Sort(want)

	got := listedIDs(msg)
	if !slices.Equal(got, want) {
		t.Fatalf("%s: listed %v, want %v", what, got, want)
	}

	if msg.GetPageInfo().GetTotalItems() != uint64(len(want)) {
		t.Fatalf("%s: total_items = %d, want %d — the count and the page disagree", what, msg.GetPageInfo().GetTotalItems(), len(want))
	}
}

// EACH SEARCHED FIELD FINDS ITS DRAFT. Six drafts each carry one field no other draft shares, and a seventh carries
// none of them. Each field is searched twice: by a mid-word piece typed in another letter case that pg_trgm can serve
// (the ids-first shape), and by a 2-character piece it cannot (the scan shape) — so a column dropped from either shape
// leaves its draft unfound.
func TestOrderDraftList_SearchFindsEachField(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	byRef := pushSearchable(t, svc, 7, 2, 0, "2412110ZKQ81", nil)
	byName := pushSearchable(t, svc, 7, 2, 0, "SHP-T-NAME", func(m *sellingv1.OrderDraftPushRequest) {
		m.CustomerName = "Fauziah Zulkarnain"
	})
	byPhone := pushSearchable(t, svc, 7, 2, 0, "SHP-T-PHONE", func(m *sellingv1.OrderDraftPushRequest) {
		m.CustomerPhone = "+6289977001122"
	})
	byUsername := pushSearchable(t, svc, 7, 2, 0, "SHP-T-USER", func(m *sellingv1.OrderDraftPushRequest) {
		m.BuyerUsername = "ayu_kriwil88"
	})
	byResi := pushSearchable(t, svc, 7, 2, 0, "SHP-T-RESI", func(m *sellingv1.OrderDraftPushRequest) {
		m.ReceiptCode = proto.String("JX2207AB19")
	})
	byTitle := pushSearchable(t, svc, 7, 2, 0, "SHP-T-TITLE", func(m *sellingv1.OrderDraftPushRequest) {
		m.Items[1].ExternalName = "Kerudung Segi Empat Voal"
	})
	pushSearchable(t, svc, 7, 2, 0, "SHP-D-NONE", nil)

	cases := []struct {
		field string
		terms []string // a trigram term, then a 2-character one
		want  uint64
	}{
		{"the marketplace's order number", []string{"0zkq8", "kq"}, byRef},
		{"the buyer's name", []string{"ULKARN", "zU"}, byName},
		{"the buyer's phone", []string{"997700", "77"}, byPhone},
		{"the buyer's username", []string{"KRIWIL", "WI"}, byUsername},
		{"the resi", []string{"x2207ab", "aB"}, byResi},
		{"a line's product title", []string{"gi EMP", "vO"}, byTitle},
	}

	for _, c := range cases {
		for _, term := range c.terms {
			msg := searchDrafts(t, svc, 7, 2, &sellingv1.OrderDraftListFilter{Search: term})
			wantListed(t, msg, c.field+" by "+term, c.want)
		}
	}
}

// A DRAFT IS LISTED ONCE, however many of its lines match: the titles come in as an id set, never a join, so two
// matching lines neither double the total nor the row.
func TestOrderDraftList_SearchListsADraftOnceForTwoMatchingLines(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	twoLines := pushSearchable(t, svc, 7, 2, 0, "SHP-TWO", func(m *sellingv1.OrderDraftPushRequest) {
		m.Items[0].ExternalName = "Gamis Syari Brokat Hitam"
		m.Items[1].ExternalName = "Gamis Syari Brokat Navy"
	})
	pushSearchable(t, svc, 7, 2, 0, "SHP-OTHER", nil)

	for _, term := range []string{"BROKAT", "ok"} {
		wantListed(t, searchDrafts(t, svc, 7, 2, &sellingv1.OrderDraftListFilter{Search: term}), "two lines by "+term, twoLines)
	}
}

// NOTHING FOUND: no row, a total of 0 and a ready count of 0 — the cards follow the search, even with a ready draft in
// the caller's list.
func TestOrderDraftList_SearchFindingNothingCountsNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	shop := insertShop(t, db, 2, "Toko A", "TA1", "shopee")
	ready := pushSearchable(t, svc, 7, 2, shop, "SHP-READY", nil)
	makeReady(t, db, ready)

	if got := searchDrafts(t, svc, 7, 2, nil).GetReadyCount(); got != 1 {
		t.Fatalf("ready with no search = %d, want 1 — the fixture is not what this test thinks", got)
	}

	for _, term := range []string{"tidak-ada-yang-cocok", "qx"} {
		msg := searchDrafts(t, svc, 7, 2, &sellingv1.OrderDraftListFilter{Search: term})
		wantListed(t, msg, "no match by "+term)

		if msg.GetReadyCount() != 0 {
			t.Fatalf("no match by %s: ready = %d, want 0", term, msg.GetReadyCount())
		}
	}
}

// THE SEARCH REVEALS NOTHING OUTSIDE THE LIST: a colleague's draft in the same team and another team's draft — the
// caller's own, too — carry the term and stay out, in both shapes. The scope is the team AND the author (a draft is
// personal); the search only narrows it.
func TestOrderDraftList_SearchRevealsNoColleagueAndNoOtherTeam(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	sepatu := func(m *sellingv1.OrderDraftPushRequest) {
		m.CustomerName = "Yuyun Rahayu"
		m.Items[0].ExternalName = "Sepatu Zebra Anak"
	}

	mine := pushSearchable(t, svc, 7, 2, 0, "SHP-MINE", sepatu)
	pushSearchable(t, svc, 7, 2, 0, "SHP-MINE-NO", nil)
	pushSearchable(t, svc, 9, 2, 0, "SHP-COLLEAGUE", sepatu)  // the same team, another author
	pushSearchable(t, svc, 50, 3, 0, "SHP-TEAM3", sepatu)     // another team
	pushSearchable(t, svc, 7, 3, 0, "SHP-MINE-TEAM3", sepatu) // the caller's own, in another team

	for _, term := range []string{"ZEBRA", "ZE", "rahayu", "yu"} {
		wantListed(t, searchDrafts(t, svc, 7, 2, &sellingv1.OrderDraftListFilter{Search: term}), "scope by "+term, mine)
	}
}

// A TYPED `%` OR `_` MATCHES ITSELF, never a wildcard — in both shapes (likeEscaper). Unescaped, "o_5" would find
// "promoX50" and "50%" would find "50 ribu".
func TestOrderDraftList_SearchTakesPercentAndUnderscoreLiterally(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	literal := pushSearchable(t, svc, 7, 2, 0, "SHP-LIT", func(m *sellingv1.OrderDraftPushRequest) {
		m.BuyerUsername = "promo_50%"
	})
	pushSearchable(t, svc, 7, 2, 0, "SHP-WILD", func(m *sellingv1.OrderDraftPushRequest) {
		m.BuyerUsername = "promoX50 ribu"
	})

	for _, term := range []string{"omo_50", "o_5", "50%", "mo_50%"} {
		wantListed(t, searchDrafts(t, svc, 7, 2, &sellingv1.OrderDraftListFilter{Search: term}), "literal "+term, literal)
	}
}

// THE TERM IS TRIMMED: spaces typed around it are no part of it, and a term of spaces alone is no search at all.
func TestOrderDraftList_SearchIsTrimmed(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	kaos := pushSearchable(t, svc, 7, 2, 0, "SHP-KAOS", nil) // scrape()'s "Kaos Polos Hitam L"
	other := pushSearchable(t, svc, 7, 2, 0, "SHP-HIJAB", func(m *sellingv1.OrderDraftPushRequest) {
		m.Items = m.Items[1:2]
		m.Items[0].ExternalName = "Hijab Instan"
	})

	wantListed(t, searchDrafts(t, svc, 7, 2, &sellingv1.OrderDraftListFilter{Search: "  polos  "}), "padded term", kaos)
	wantListed(t, searchDrafts(t, svc, 7, 2, &sellingv1.OrderDraftListFilter{Search: "   "}), "spaces only", kaos, other)
}

// THE SHOP FILTER keeps one shop's drafts — not another shop's, not a draft with no shop yet — and 0 keeps them all.
// Another team's shop lists nothing: the team scope still holds, even for the caller's own draft over there.
func TestOrderDraftList_ShopFilterKeepsThatShop(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	shopA := insertShop(t, db, 2, "Toko A", "TA1", "shopee")
	shopB := insertShop(t, db, 2, "Toko B", "TB1", "shopee")
	team3Shop := insertShop(t, db, 3, "Toko Tim 3", "T31", "shopee")

	a1 := pushSearchable(t, svc, 7, 2, shopA, "SHP-A1", nil)
	a2 := pushSearchable(t, svc, 7, 2, shopA, "SHP-A2", nil)
	b1 := pushSearchable(t, svc, 7, 2, shopB, "SHP-B1", nil)
	none := pushSearchable(t, svc, 7, 2, 0, "SHP-NOSHOP", nil)
	pushSearchable(t, svc, 9, 2, shopA, "SHP-A-COLLEAGUE", nil)
	pushSearchable(t, svc, 7, 3, team3Shop, "SHP-T3", nil)

	wantListed(t, searchDrafts(t, svc, 7, 2, &sellingv1.OrderDraftListFilter{ShopId: shopA}), "shop A", a1, a2)
	wantListed(t, searchDrafts(t, svc, 7, 2, &sellingv1.OrderDraftListFilter{ShopId: shopB}), "shop B", b1)
	wantListed(t, searchDrafts(t, svc, 7, 2, &sellingv1.OrderDraftListFilter{}), "every shop", a1, a2, b1, none)
	wantListed(t, searchDrafts(t, svc, 7, 2, &sellingv1.OrderDraftListFilter{ShopId: team3Shop}), "another team's shop")
}

// THE READY COUNT FOLLOWS THE SEARCH AND THE SHOP (the cards behave as the order list's do): four drafts, three ready,
// over two shops and two kinds of goods — each filter, and both together, count only the ready drafts they keep.
func TestOrderDraftList_ReadyCountFollowsTheSearchAndTheShop(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	shopA := insertShop(t, db, 2, "Toko A", "TA1", "shopee")
	shopB := insertShop(t, db, 2, "Toko B", "TB1", "shopee")

	sepatu := func(m *sellingv1.OrderDraftPushRequest) {
		m.Items[0].ExternalName = "Sepatu Lari Merah"
	}

	readyKaosA := pushSearchable(t, svc, 7, 2, shopA, "SHP-R1", nil)
	readySepatuB := pushSearchable(t, svc, 7, 2, shopB, "SHP-R2", sepatu)
	readySepatuA := pushSearchable(t, svc, 7, 2, shopA, "SHP-R3", sepatu)
	notReadyKaosA := pushSearchable(t, svc, 7, 2, shopA, "SHP-N1", nil)

	for _, id := range []uint64{readyKaosA, readySepatuB, readySepatuA} {
		makeReady(t, db, id)
	}

	cases := []struct {
		name   string
		filter *sellingv1.OrderDraftListFilter
		ready  uint64
		listed []uint64
	}{
		{"no filter", &sellingv1.OrderDraftListFilter{}, 3, []uint64{readyKaosA, readySepatuB, readySepatuA, notReadyKaosA}},
		{"shop A", &sellingv1.OrderDraftListFilter{ShopId: shopA}, 2, []uint64{readyKaosA, readySepatuA, notReadyKaosA}},
		{"search sepatu", &sellingv1.OrderDraftListFilter{Search: "SEPATU"}, 2, []uint64{readySepatuB, readySepatuA}},
		{"search kaos", &sellingv1.OrderDraftListFilter{Search: "kaos"}, 1, []uint64{readyKaosA, notReadyKaosA}},
		{"search sepatu in shop A", &sellingv1.OrderDraftListFilter{Search: "sepatu", ShopId: shopA}, 1, []uint64{readySepatuA}},
		{"2-char search in shop B", &sellingv1.OrderDraftListFilter{Search: "pa", ShopId: shopB}, 1, []uint64{readySepatuB}},
	}

	for _, c := range cases {
		msg := searchDrafts(t, svc, 7, 2, c.filter)
		wantListed(t, msg, c.name, c.listed...)

		if msg.GetReadyCount() != c.ready {
			t.Fatalf("%s: ready = %d, want %d — the card must follow the filters", c.name, msg.GetReadyCount(), c.ready)
		}
	}
}
