package settlement_v1_test

import (
	"testing"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// ENTRI TOKO SHOWS THE SHOP BALANCE (shop-entries-show-the-shop-balance): each row carries its `shop_balance` — the
// shop's money after it, an order's payout in between included — and the response carries the shops' balance today,
// Σ `shop_settlements.last_balance` over the shops in the filter, never narrowed by the kind, the window or the search.

const (
	balListOtherTeam uint64 = team + 1
	// A shop of another team — its balance is never in this team's sum.
	balListForeignShop uint64 = 40
)

func balListService(t *testing.T) *settlement_v1.Service {
	t.Helper()

	return settlement_v1.NewService(
		san_testdb.DB(t), nil, nil, primaryIs(shopPrimaryCS), nil,
		&fakeStatements{lines: map[uint64]settlement_v1.StatementLine{}}, fakeNames{},
	)
}

// EACH ROW CARRIES ITS OWN SHOP'S BALANCE, and it moves between two shop entries when an order's money came in between
// them — which is the point (shop-entries-show-the-shop-balance).
func TestShopSettlementEntryList_EachRowCarriesItsShopBalance(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil,
		&fakeStatements{lines: map[uint64]settlement_v1.StatementLine{}}, fakeNames{})

	_, err := post(t, svc, fundOf("bl-fund-1", 100_000))
	if err != nil {
		t.Fatalf("payout: %v", err)
	}

	fee, err := postShop(t, svc, shopOther("bl-fee", -20_000))
	if err != nil {
		t.Fatalf("shop fee: %v", err)
	}

	// An order's payout between the two shop entries — not listed here, but the balance moves by it.
	_, err = post(t, svc, fundOf("bl-fund-2", 50_000))
	if err != nil {
		t.Fatalf("second payout: %v", err)
	}

	out, err := postShop(t, svc, withdrawalOf("bl-out", -100_000))
	if err != nil {
		t.Fatalf("withdrawal: %v", err)
	}

	// Another shop of the team: its row carries ITS shop's balance, never this one's.
	other, err := postShop(t, svc, settlement_v1.PostInput{
		ShopID: newShop, UniqueID: "bl-other-fee", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER,
		SourceType: settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: -3_000,
	})
	if err != nil {
		t.Fatalf("the other shop's fee: %v", err)
	}

	res := listShopEntries(t, svc, team, &settlementv1.ShopSettlementEntryListFilter{}, 1, 20)
	rows := entriesOf(res)

	want := map[uint64]float64{fee.Entry.ID: 80_000, out.Entry.ID: 30_000, other.Entry.ID: -3_000}
	if len(rows) != len(want) {
		t.Fatalf("%d rows listed, want %d", len(rows), len(want))
	}

	for id, balance := range want {
		entry := rows[id].GetEntry()
		if !san_money.Equal(entry.GetShopBalance(), balance) {
			t.Fatalf("row %d's shop_balance %v, want %v", id, entry.GetShopBalance(), balance)
		}

		if entry.OrderBalance != nil {
			t.Fatalf("row %d (a shop entry) carries order_balance %v — want unset", id, entry.GetOrderBalance())
		}
	}
}

// THE CARD'S SUM: one shop's account when a shop is picked; every shop of the team when none is — a shop with only
// order rows too; every team's for the root team; never another team's shop.
func TestShopSettlementEntryList_TheBalanceIsTheShopsAccountsSummed(t *testing.T) {
	svc := balListService(t)

	steps := []struct {
		name string
		run  func() error
	}{
		{"shop 30's payout", func() error { _, err := post(t, svc, fundOf("bs-fund", 100_000)); return err }},
		{"shop 30's fee", func() error { _, err := postShop(t, svc, shopOther("bs-fee", -20_000)); return err }},
		// Shop 31 holds only an order's rows: the sale (the estimate — not shop money) and its payout.
		{"shop 31's sale", func() error {
			_, err := post(t, svc, settlement_v1.PostInput{
				OrderID: order + 1, ShopID: newShop, UniqueID: "bs-31-open",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
				SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER, Change: -70_000,
			})
			return err
		}},
		{"shop 31's payout", func() error {
			_, err := post(t, svc, settlement_v1.PostInput{
				OrderID: order + 1, ShopID: newShop, UniqueID: "bs-31-fund",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
				SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: 65_000,
			})
			return err
		}},
		{"another team's shop", func() error {
			_, err := postShop(t, svc, settlement_v1.PostInput{
				TeamID: balListOtherTeam, ShopID: balListForeignShop, UniqueID: "bs-foreign",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER,
				SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: 9_999,
			})
			return err
		}},
	}

	for _, step := range steps {
		err := step.run()
		if err != nil {
			t.Fatalf("%s: %v", step.name, err)
		}
	}

	cases := []struct {
		name   string
		teamID uint64
		shopID uint64
		want   float64
	}{
		{"one shop", team, shop, 80_000},
		{"the shop with only order rows", team, newShop, 65_000},
		{"every shop of the team", team, 0, 80_000 + 65_000},
		{"another team's shop, asked by this team", team, balListForeignShop, 0},
		{"the root team, every team", san_auth.RootTeamID, 0, 80_000 + 65_000 + 9_999},
	}

	for _, c := range cases {
		res := listShopEntries(t, svc, c.teamID, &settlementv1.ShopSettlementEntryListFilter{ShopId: c.shopID}, 1, 20)
		if !san_money.Equal(res.GetTotalShopBalance(), c.want) {
			t.Fatalf("%s: total_shop_balance %v, want %v", c.name, res.GetTotalShopBalance(), c.want)
		}
	}
}

// THE KIND, THE WINDOW AND THE SEARCH NARROW THE ROWS, NEVER THE CARD — it is today's balance.
func TestShopSettlementEntryList_TheFiltersNeverNarrowTheBalance(t *testing.T) {
	svc := balListService(t)

	_, err := post(t, svc, fundOf("bf-fund", 100_000))
	if err != nil {
		t.Fatalf("payout: %v", err)
	}

	_, err = postShop(t, svc, shopOther("bf-fee", -20_000))
	if err != nil {
		t.Fatalf("shop fee: %v", err)
	}

	_, err = postShop(t, svc, withdrawalOf("bf-out", -50_000))
	if err != nil {
		t.Fatalf("withdrawal: %v", err)
	}

	const want float64 = 30_000

	filters := map[string]*settlementv1.ShopSettlementEntryListFilter{
		"no filter": {},
		"the withdrawals only": {SettlementTypes: []settlementv1.SettlementType{
			settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL,
		}},
		"a window holding nothing": {PostedFrom: "2001-01-01", PostedTo: "2001-01-31"},
		"a search finding nothing": {Q: "nothing-has-this-note"},
	}

	for name, filter := range filters {
		res := listShopEntries(t, svc, team, filter, 1, 20)
		if !san_money.Equal(res.GetTotalShopBalance(), want) {
			t.Fatalf("%s: total_shop_balance %v, want %v — a filter narrowed today's balance", name, res.GetTotalShopBalance(), want)
		}

		if name != "no filter" && res.GetPageInfo().GetTotalItems() >= 2 {
			t.Fatalf("%s: %d rows — the filter narrowed nothing, so the case proves nothing", name, res.GetPageInfo().GetTotalItems())
		}
	}
}
