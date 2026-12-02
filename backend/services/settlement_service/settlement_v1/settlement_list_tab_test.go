package settlement_v1_test

import (
	"fmt"
	"slices"
	"testing"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// THE LIST'S TAB ROW (#the-settlement-list-prototype-is-accepted): besides Semua an order sits in at most one tab,
// checked in this order — no recorded sale → Tanpa harga jual; a recorded sale with no PAYOUT (a live `fund` row) →
// Belum cair; else the balance's sign → minus / plus; a balance that is zero within the tolerance → Semua only. The
// tab narrows the count, the page AND the sums alike.

// stlStep is one posted row of a fixture order: its type and change, and — for a reversal — which earlier step of the
// same order it undoes (1-based; 0 = none).
type stlStep struct {
	typ      settlementv1.SettlementType
	change   float64
	reverses int
}

func stlSale() stlStep {
	return stlStep{typ: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL, change: -sale}
}

func stlFund(change float64) stlStep {
	return stlStep{typ: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND, change: change}
}

// stlOrder posts `steps` on order `orderID` of team `teamID`, in order, through the real write path.
func stlOrder(t *testing.T, svc *settlement_v1.Service, teamID uint64, orderID uint64, steps ...stlStep) {
	t.Helper()

	ids := make([]uint64, 0, len(steps))

	for i, step := range steps {
		in := settlement_v1.PostInput{
			TeamID:         teamID,
			OrderID:        orderID,
			UniqueID:       fmt.Sprintf("stl-%d-%d", orderID, i),
			SettlementType: step.typ,
			SourceType:     settlementv1.SourceType_SOURCE_TYPE_MANUAL,
			Change:         step.change,
		}

		if step.reverses != 0 {
			in.ReversesID = ids[step.reverses-1]
		}

		res, err := post(t, svc, in)
		if err != nil {
			t.Fatalf("order %d step %d: %v", orderID, i+1, err)
		}

		ids = append(ids, res.Entry.ID)
	}
}

// The fixture: one order per case, all of team `team`, plus another team's minus order that no tab of `team` may show.
const (
	stlNoSale         uint64 = 101 // a payout with no recorded sale → Tanpa harga jual
	stlAwaiting       uint64 = 102 // a sale, no payout yet → Belum cair
	stlShort          uint64 = 103 // a payout short of the sale → minus
	stlOver           uint64 = 104 // a payout over the sale → plus
	stlExact          uint64 = 105 // a payout of exactly the sale → Semua only
	stlReversed       uint64 = 106 // a payout reversed in full → back in Belum cair
	stlFeeOnly        uint64 = 107 // an ads fee, no payout → Belum cair (a fee is not a payout)
	stlDustOver       uint64 = 108 // a payout over by float dust → Semua only (the tolerance)
	stlDustShort      uint64 = 109 // a payout short by float dust → Semua only (the tolerance)
	stlShortToo       uint64 = 110 // a second minus, so a page of 1 still counts and sums the whole tab
	stlRepaid         uint64 = 111 // a payout reversed, then paid again → minus by its balance
	stlFeeNoSale      uint64 = 112 // an ads fee, no sale, no payout → Tanpa harga jual, never Belum cair
	stlPaidMinusNoSal uint64 = 113 // no sale, a payout and a bigger fee (balance below 0) → Tanpa harga jual, never minus
	stlAdjustOver     uint64 = 114 // a sale and an adjustment over it, no payout → Belum cair, never plus
	stlOtherTeam      uint64 = 201 // another team's short payout — never in `team`'s tabs

	stlOther uint64 = 3
)

func stlSeed(t *testing.T, svc *settlement_v1.Service) {
	t.Helper()

	fee := stlStep{typ: settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, change: -20_000}

	stlOrder(t, svc, team, stlNoSale, stlFund(50_000))
	stlOrder(t, svc, team, stlAwaiting, stlSale())
	stlOrder(t, svc, team, stlShort, stlSale(), stlFund(sale-5_000))
	stlOrder(t, svc, team, stlOver, stlSale(), stlFund(sale+3_000))
	stlOrder(t, svc, team, stlExact, stlSale(), stlFund(sale))
	stlOrder(t, svc, team, stlReversed, stlSale(), stlFund(sale-2_000),
		stlStep{typ: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND, change: -(sale - 2_000), reverses: 2})
	stlOrder(t, svc, team, stlFeeOnly, stlSale(), fee)
	stlOrder(t, svc, team, stlDustOver, stlSale(), stlFund(sale+0.00002))
	stlOrder(t, svc, team, stlDustShort, stlSale(), stlFund(sale-0.00002))
	stlOrder(t, svc, team, stlShortToo, stlSale(), stlFund(sale-1_000))
	stlOrder(t, svc, team, stlRepaid, stlSale(), stlFund(100_000),
		stlStep{typ: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND, change: -100_000, reverses: 2},
		stlFund(sale-3_000))
	stlOrder(t, svc, team, stlFeeNoSale, fee)
	stlOrder(t, svc, team, stlPaidMinusNoSal, stlFund(10_000),
		stlStep{typ: settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, change: -30_000})
	stlOrder(t, svc, team, stlAdjustOver, stlSale(),
		stlStep{typ: settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT, change: sale + 5_000})
	stlOrder(t, svc, stlOther, stlOtherTeam, stlSale(), stlFund(sale-4_000))
}

type stlWant struct {
	ids        []uint64
	initial    float64
	balance    float64
	unrecorded uint64
}

func TestOrderSettlementList_TabsNarrowTheCountThePageAndTheSums(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	stlSeed(t, svc)

	cases := []struct {
		name string
		tab  settlementv1.OrderSettlementListTab
		want stlWant
	}{
		{
			name: "semua",
			tab:  settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_UNSPECIFIED,
			want: stlWant{
				ids: []uint64{
					stlNoSale, stlAwaiting, stlShort, stlOver, stlExact, stlReversed, stlFeeOnly, stlDustOver,
					stlDustShort, stlShortToo, stlRepaid, stlFeeNoSale, stlPaidMinusNoSal, stlAdjustOver,
				},
				// The eleven recorded sales; the unrecorded three are counted, never summed.
				initial: 11 * sale,
				// 102 −sale · 103 −5000 · 104 +3000 · 105 0 · 106 −sale · 107 −sale−20000 · 108/109 ±dust · 110 −1000 ·
				// 111 −3000 · 114 +5000
				balance:    -sale - 5_000 + 3_000 - sale - sale - 20_000 - 1_000 - 3_000 + 5_000,
				unrecorded: 3,
			},
		},
		{
			name: "belum cair",
			tab:  settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_AWAITING,
			want: stlWant{
				ids:     []uint64{stlAwaiting, stlReversed, stlFeeOnly, stlAdjustOver},
				initial: 4 * sale,
				balance: -sale - sale + (-sale - 20_000) + 5_000,
			},
		},
		{
			name: "penyesuaian minus",
			tab:  settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_MINUS,
			want: stlWant{
				ids:     []uint64{stlShort, stlShortToo, stlRepaid},
				initial: 3 * sale,
				balance: -5_000 - 1_000 - 3_000,
			},
		},
		{
			name: "penyesuaian plus",
			tab:  settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_PLUS,
			want: stlWant{
				ids:     []uint64{stlOver},
				initial: sale,
				balance: 3_000,
			},
		},
		{
			name: "tanpa harga jual",
			tab:  settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_UNRECORDED,
			want: stlWant{
				ids:        []uint64{stlNoSale, stlFeeNoSale, stlPaidMinusNoSal},
				unrecorded: 3,
			},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := list(t, svc, &settlementv1.OrderSettlementListRequest{
				Filter: &settlementv1.OrderSettlementListFilter{Tab: tc.tab},
			})

			ids := slices.Clone(got.GetIds())
			slices.Sort(ids)

			want := slices.Clone(tc.want.ids)
			slices.Sort(want)

			if !slices.Equal(ids, want) {
				t.Errorf("ids = %v, want %v", ids, want)
			}

			if got.GetPageInfo().GetTotalItems() != uint64(len(want)) {
				t.Errorf("total_items = %d, want %d", got.GetPageInfo().GetTotalItems(), len(want))
			}

			if !san_money.Equal(got.GetTotalInitialTotal(), tc.want.initial) {
				t.Errorf("total_initial_total = %v, want %v", got.GetTotalInitialTotal(), tc.want.initial)
			}

			if !san_money.Equal(got.GetTotalLastBalance(), tc.want.balance) {
				t.Errorf("total_last_balance = %v, want %v", got.GetTotalLastBalance(), tc.want.balance)
			}

			if got.GetTotalUnrecorded() != tc.want.unrecorded {
				t.Errorf("total_unrecorded = %d, want %d", got.GetTotalUnrecorded(), tc.want.unrecorded)
			}
		})
	}
}

// A page of ONE under a tab still counts and sums the whole tab — the count and the sums read the same filtered
// query as the page, never the page itself — and the default sort (the biggest loss first) is kept inside the tab.
func TestOrderSettlementList_ATabsPageKeepsTheWholeTabsFigures(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	stlSeed(t, svc)

	got := list(t, svc, &settlementv1.OrderSettlementListRequest{
		Filter: &settlementv1.OrderSettlementListFilter{
			Tab: settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_MINUS,
		},
		Page: &commonv1.CommonPagination{Page: 1, Limit: 1},
	})

	if !slices.Equal(got.GetIds(), []uint64{stlShort}) {
		t.Errorf("page 1 ids = %v, want [%d] — the biggest loss of the tab first", got.GetIds(), stlShort)
	}

	if got.GetPageInfo().GetTotalItems() != 3 || got.GetPageInfo().GetTotalPage() != 3 {
		t.Errorf("page_info = %v, want 3 items over 3 pages", got.GetPageInfo())
	}

	if !san_money.Equal(got.GetTotalLastBalance(), -9_000) {
		t.Errorf("total_last_balance = %v, want -9000 — the whole tab, not the page", got.GetTotalLastBalance())
	}
}

// The tab narrows WITHIN the team's scope and the other filters: another team's short payout is never in this team's
// minus tab, and a shop filter narrows the tab further.
func TestOrderSettlementList_ATabKeepsTheScopeAndTheFilters(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	stlSeed(t, svc)

	const otherShop uint64 = 31

	_, err := post(t, svc, settlement_v1.PostInput{
		OrderID:        301,
		ShopID:         otherShop,
		UniqueID:       "stl-301-sale",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER,
		Change:         -sale,
	})
	if err != nil {
		t.Fatalf("open 301: %v", err)
	}

	_, err = post(t, svc, settlement_v1.PostInput{
		OrderID:        301,
		ShopID:         otherShop,
		UniqueID:       "stl-301-fund",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
		Change:         sale - 7_000,
	})
	if err != nil {
		t.Fatalf("fund 301: %v", err)
	}

	minus := settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_MINUS

	all := list(t, svc, &settlementv1.OrderSettlementListRequest{
		Filter: &settlementv1.OrderSettlementListFilter{Tab: minus},
	})

	ids := slices.Clone(all.GetIds())
	slices.Sort(ids)

	if !slices.Equal(ids, []uint64{stlShort, stlShortToo, stlRepaid, 301}) {
		t.Errorf("team %d minus ids = %v — another team's order must never show, this team's other shop must", team, ids)
	}

	oneShop := list(t, svc, &settlementv1.OrderSettlementListRequest{
		Filter: &settlementv1.OrderSettlementListFilter{Tab: minus, ShopId: otherShop},
	})

	if !slices.Equal(oneShop.GetIds(), []uint64{301}) || !san_money.Equal(oneShop.GetTotalLastBalance(), -7_000) {
		t.Errorf("shop %d minus = %v (balance %v), want [301] at -7000", otherShop, oneShop.GetIds(), oneShop.GetTotalLastBalance())
	}

	other := list(t, svc, &settlementv1.OrderSettlementListRequest{
		TeamId: stlOther,
		Filter: &settlementv1.OrderSettlementListFilter{Tab: minus},
	})

	if !slices.Equal(other.GetIds(), []uint64{stlOtherTeam}) {
		t.Errorf("team %d minus ids = %v, want [%d]", stlOther, other.GetIds(), stlOtherTeam)
	}
}
