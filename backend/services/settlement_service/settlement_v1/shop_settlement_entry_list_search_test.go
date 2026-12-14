package settlement_v1_test

import (
	"slices"
	"testing"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// THE SEARCH OVER THE REFERENCE COLUMN (shop-entries-search-the-reference): `q` finds a row by its note — a hand row's
// words, an imported or synced row's statement description — or by the order ref its statement line carried, which
// the importer names (StatementSources.SettlementLogIDsByOrderRef). Case-insensitive, part of the text, trimmed; the
// count, the page and the totals all follow it; empty is no search.

// searchBook is one team's shop rows for the search: an imported payout whose ref found no order, one whose ref found
// two live orders, two withdrawals described by the statement, a hand adjustment — plus an ORDER's row and another
// team's shop row whose notes would match, which no search may list.
type searchBook struct {
	noOrder, several, bca, mandiri, hand, orderRow, theirs settlement_service_models.SettlementLog
}

func newSearchBook(t *testing.T) (*settlement_v1.Service, *fakeStatements, searchBook) {
	t.Helper()

	db := san_testdb.DB(t)
	statements := &fakeStatements{lines: map[uint64]settlement_v1.StatementLine{}}
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, statements, nil)

	orderID := order
	b := searchBook{
		noOrder: seedShopRow(t, db, settlement_service_models.SettlementLog{
			UniqueID: "s-no-order", SourceType: "importer", SettlementType: "fund", Change: 185_000,
			Note: "Penghasilan dari pesanan", PostedOn: day("2026-11-03"),
		}),
		several: seedShopRow(t, db, settlement_service_models.SettlementLog{
			UniqueID: "s-several", SourceType: "importer", SettlementType: "fund", Change: 64_000,
			Note: "Penghasilan dari pesanan", PostedOn: day("2026-11-03"),
		}),
		bca: seedShopRow(t, db, settlement_service_models.SettlementLog{
			UniqueID: "s-bca", SourceType: "importer", SettlementType: "withdrawal", Change: -200_000,
			Note: "Penarikan dana ke rekening BCA", PostedOn: day("2026-11-02"),
		}),
		mandiri: seedShopRow(t, db, settlement_service_models.SettlementLog{
			UniqueID: "s-mandiri", SourceType: "extension", SettlementType: "withdrawal", Change: -1_500_000,
			Note: "Penarikan Dana ke Mandiri", PostedOn: day("2026-11-04"),
		}),
		hand: seedShopRow(t, db, settlement_service_models.SettlementLog{
			UniqueID: "s-hand", SettlementType: "system_adjustment", Change: 12_000,
			Note: "Perbaikan laporan — ongkir 3 pesanan tercatat dua kali", PostedOn: day("2026-11-05"),
		}),
		orderRow: seedShopRow(t, db, settlement_service_models.SettlementLog{
			UniqueID: "s-order", OrderID: &orderID, SettlementType: "fund", Change: 99_000,
			Note: "Penarikan dana ke rekening BCA", PostedOn: day("2026-11-05"),
		}),
		theirs: seedShopRow(t, db, settlement_service_models.SettlementLog{
			UniqueID: "s-theirs", TeamID: team + 1, ShopID: shop + 1, SettlementType: "withdrawal", Change: -7_000,
			Note: "Penarikan dana ke rekening BCA", PostedOn: day("2026-11-05"),
		}),
	}

	// The importer's lines: 241101ABCD found no order, 241102DUPE two — and a ref whose line names the ORDER's row
	// and another team's row, so a wrong answer could not slip them in.
	statements.refs = map[string][]uint64{
		"241101ABCD": {b.noOrder.ID},
		"241102DUPE": {b.several.ID},
		"241105LEAK": {b.orderRow.ID, b.theirs.ID},
		"DANA77":     {b.noOrder.ID},
	}

	return svc, statements, b
}

func searchIDs(t *testing.T, svc *settlement_v1.Service, filter *settlementv1.ShopSettlementEntryListFilter) []uint64 {
	t.Helper()

	ids := listShopEntries(t, svc, team, filter, 1, 20).GetIds()
	sorted := slices.Clone(ids)
	slices.Sort(sorted)

	return sorted
}

func sortedIDs(rows ...settlement_service_models.SettlementLog) []uint64 {
	out := make([]uint64, 0, len(rows))
	for _, row := range rows {
		out = append(out, row.ID)
	}

	slices.Sort(out)

	return out
}

// The note: a hand row's words and a statement's description, case-folded, part of the text, trimmed — never an
// order's row, never another team's.
func TestShopSettlementEntryList_QFindsANote(t *testing.T) {
	svc, _, b := newSearchBook(t)

	cases := []struct {
		name string
		q    string
		want []uint64
	}{
		{"a hand row's word, any case", "ONGKIR", sortedIDs(b.hand)},
		{"part of a description", "rekening bca", sortedIDs(b.bca)},
		{"both statements' words, case-folded", "penarikan dana", sortedIDs(b.bca, b.mandiri)},
		{"trimmed", "   mandiri  ", sortedIDs(b.mandiri)},
		{"a typed % is a character", "dana%BCA", nil},
		{"nothing matches", "tidak ada", nil},
	}

	for _, c := range cases {
		got := searchIDs(t, svc, &settlementv1.ShopSettlementEntryListFilter{Q: c.q})
		if !slices.Equal(got, c.want) {
			t.Errorf("%s (%q): ids = %v, want %v", c.name, c.q, got, c.want)
		}
	}
}

// The order ref lives on the importer's line: a no_order line's ref and a several_orders line's ref each find their
// row, case-folded and by a part — asked of the importer once per read, under the request's team and shop. An id the
// importer names that is an order's row or another team's is still never listed.
func TestShopSettlementEntryList_QFindsAStatementLinesOrderRef(t *testing.T) {
	svc, statements, b := newSearchBook(t)

	cases := []struct {
		name string
		q    string
		want []uint64
	}{
		{"a no_order line's ref", "241101ABCD", sortedIDs(b.noOrder)},
		{"a several_orders line's ref, part of it, lower case", "dupe", sortedIDs(b.several)},
		{"a ref part both lines share", "2411", sortedIDs(b.noOrder, b.several)},
		{"a ref naming an order's row and another team's row", "leak", nil},
		{"a ref and two notes in one search", "dana", sortedIDs(b.noOrder, b.bca, b.mandiri)},
	}

	for _, c := range cases {
		asked := len(statements.refAsks)

		got := searchIDs(t, svc, &settlementv1.ShopSettlementEntryListFilter{Q: c.q})
		if !slices.Equal(got, c.want) {
			t.Errorf("%s (%q): ids = %v, want %v", c.name, c.q, got, c.want)
		}

		if len(statements.refAsks) != asked+1 {
			t.Errorf("%s: the importer was asked %d times, want once per read", c.name, len(statements.refAsks)-asked)
		}
	}

	// The ask carries the request's scope and the trimmed text.
	listShopEntries(t, svc, team, &settlementv1.ShopSettlementEntryListFilter{ShopId: shop, Q: "  abcd "}, 1, 20)

	if statements.refScope != [2]uint64{team, shop} || statements.refAsks[len(statements.refAsks)-1] != "abcd" {
		t.Errorf("asked %q under %v, want \"abcd\" under team %d shop %d",
			statements.refAsks[len(statements.refAsks)-1], statements.refScope, team, shop)
	}
}

// THE TOTALS COVER ONLY THE SEARCHED ROWS, as the kind filter's do (acceptance shop_entry 7): the count, Received and
// Withdrawn over what the search matched — note and ref together — across every page.
func TestShopSettlementEntryList_QNarrowsTheTotals(t *testing.T) {
	svc, _, b := newSearchBook(t)

	withdrawals := listShopEntries(t, svc, team, &settlementv1.ShopSettlementEntryListFilter{Q: "PENARIKAN"}, 1, 1)
	if withdrawals.GetPageInfo().GetTotalItems() != 2 || withdrawals.GetPageInfo().GetTotalPage() != 2 ||
		!san_money.IsZero(withdrawals.GetTotalReceived()) || !san_money.Equal(withdrawals.GetTotalWithdrawn(), 1_700_000) {
		t.Errorf("\"PENARIKAN\": %d entries over %d pages, received %v, withdrawn %v — want 2, 2, 0, 1700000",
			withdrawals.GetPageInfo().GetTotalItems(), withdrawals.GetPageInfo().GetTotalPage(),
			withdrawals.GetTotalReceived(), withdrawals.GetTotalWithdrawn())
	}

	// A ref and a note in one search: 241101ABCD's payout by its line, nothing else — Received is that payout alone.
	byRef := listShopEntries(t, svc, team, &settlementv1.ShopSettlementEntryListFilter{Q: "241101"}, 1, 20)
	if byRef.GetPageInfo().GetTotalItems() != 1 || !san_money.Equal(byRef.GetTotalReceived(), b.noOrder.Change) ||
		!san_money.IsZero(byRef.GetTotalWithdrawn()) {
		t.Errorf("\"241101\": %d entries, received %v, withdrawn %v — want 1, %v, 0",
			byRef.GetPageInfo().GetTotalItems(), byRef.GetTotalReceived(), byRef.GetTotalWithdrawn(), b.noOrder.Change)
	}

	// The search narrows WITH the other filters: withdrawals of the kind filter, then those mentioning BCA.
	both := listShopEntries(t, svc, team, &settlementv1.ShopSettlementEntryListFilter{
		Q:               "bca",
		SettlementTypes: []settlementv1.SettlementType{settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL},
	}, 1, 20)
	if both.GetPageInfo().GetTotalItems() != 1 || !san_money.Equal(both.GetTotalWithdrawn(), 200_000) {
		t.Errorf("withdrawals + \"bca\": %d entries, withdrawn %v — want 1, 200000",
			both.GetPageInfo().GetTotalItems(), both.GetTotalWithdrawn())
	}
}

// AN EMPTY SEARCH IS NO SEARCH: blank text lists exactly what no text lists — the same rows, count and totals — and
// asks the importer nothing.
func TestShopSettlementEntryList_EmptyQChangesNothing(t *testing.T) {
	svc, statements, b := newSearchBook(t)

	plain := listShopEntries(t, svc, team, &settlementv1.ShopSettlementEntryListFilter{}, 1, 20)
	blank := listShopEntries(t, svc, team, &settlementv1.ShopSettlementEntryListFilter{Q: "   "}, 1, 20)

	if !slices.Equal(plain.GetIds(), blank.GetIds()) || plain.GetPageInfo().GetTotalItems() != blank.GetPageInfo().GetTotalItems() ||
		!san_money.Equal(plain.GetTotalReceived(), blank.GetTotalReceived()) ||
		!san_money.Equal(plain.GetTotalWithdrawn(), blank.GetTotalWithdrawn()) {
		t.Errorf("blank q = %v (%d, %v, %v), want the unsearched %v (%d, %v, %v)",
			blank.GetIds(), blank.GetPageInfo().GetTotalItems(), blank.GetTotalReceived(), blank.GetTotalWithdrawn(),
			plain.GetIds(), plain.GetPageInfo().GetTotalItems(), plain.GetTotalReceived(), plain.GetTotalWithdrawn())
	}

	want := sortedIDs(b.noOrder, b.several, b.bca, b.mandiri, b.hand)
	if got := searchIDs(t, svc, &settlementv1.ShopSettlementEntryListFilter{}); !slices.Equal(got, want) {
		t.Errorf("unsearched ids = %v, want the team's five shop rows %v", got, want)
	}

	if len(statements.refAsks) != 0 {
		t.Errorf("the importer was asked %v, want nothing for an empty search", statements.refAsks)
	}
}
