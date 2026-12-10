package main

import (
	"context"
	"fmt"
	"slices"
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
)

// CROSS'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/product/cross.md, one test per id (TestCrossAcceptance_<id>_…),
// one subtest per role the given names (`selling:all`: Selling 1's owner, admin and CS finding Selling 2's products), on
// the world of product_acceptance_world_test.go: Discover's filters read inventory's real shelves through
// productStockNarrower and the real category tree (discovers-warehouse-keeps-ready-stock-there,
// discover-ranges-are-picked, a-picked-branch-keeps-its-whole-subtree). 2–3 (the division) read the teams' marks the
// world's paTeamMarks hands over (an-administrator-marks-a-team-prioritas, a-research-team-marks-its-research-products,
// backlog #342); 1 is the e2e (the chips and badges on screen).

// divisionWorld is the division givens' "some Prioritas, some Riset, some Umum", among other teams' products: Selling 2
// is a priority team (Product 1, Product 2), Selling 3 a research team with Product 3 marked Riset and Product 4 not
// (Umum) — the marks as Root and the Administrator set them (TeamPrioritySet, TeamResearchSet) and the team marks a
// product (ProductUpdate). It returns [Product 1, Product 2, Product 3, Product 4].
func (w *paWorld) divisionWorld(t *testing.T) [4]uint64 {
	t.Helper()

	var ids [4]uint64

	for i, seed := range []paProductSeed{
		{team: paSelling2, code: paCodeSelling2 + "-P1", name: "Product 1"},
		{team: paSelling2, code: paCodeSelling2 + "-P2", name: "Product 2"},
		{team: paSelling3, code: paCodeSelling3 + "-P3", name: "Product 3"},
		{team: paSelling3, code: paCodeSelling3 + "-P4", name: "Product 4"},
	} {
		ids[i] = w.product(t, seed)
	}

	for _, statement := range []struct {
		sql  string
		args []any
	}{
		{`UPDATE teams SET priority_product = TRUE WHERE id = ?`, []any{paSelling2}},
		{`UPDATE teams SET research = TRUE WHERE id = ?`, []any{paSelling3}},
		{`UPDATE products SET research = TRUE WHERE id = ?`, []any{ids[2]}},
	} {
		err := w.db.Exec(statement.sql, statement.args...).Error
		if err != nil {
			t.Fatalf("seed the division: %v", err)
		}
	}

	return ids
}

// 2 — filter division `Prioritas`: "only Prioritas products shown".
func TestCrossAcceptance_2_OnlyPrioritasProductsShown(t *testing.T) {
	crossRun(t, func(t *testing.T, w *paWorld, who paCaller) {
		p := w.divisionWorld(t)

		got, _ := w.discover(t, who, func(r *productv1.ProductDiscoverRequest) {
			discoverPage(r)
			r.Division = productv1.ProductDivision_PRODUCT_DIVISION_PRIORITY
		})
		crossWant(t, who, "division Prioritas", got, []uint64{p[0], p[1]})
	})
}

// 3 — filter division `Riset`: "only Riset products shown".
func TestCrossAcceptance_3_OnlyRisetProductsShown(t *testing.T) {
	crossRun(t, func(t *testing.T, w *paWorld, who paCaller) {
		p := w.divisionWorld(t)

		got, _ := w.discover(t, who, func(r *productv1.ProductDiscoverRequest) {
			discoverPage(r)
			r.Division = productv1.ProductDivision_PRODUCT_DIVISION_RESEARCH
		})
		crossWant(t, who, "division Riset", got, []uint64{p[2]})
	})
}

// crossProducts seeds Selling 2's Product 1, Product 2 and Product 3, shaped by `shape` (markup, lock, minimum,
// category per product).
func (w *paWorld) crossProducts(t *testing.T, shape func(i int, p *paProductSeed)) [3]uint64 {
	t.Helper()

	var ids [3]uint64

	for i := range ids {
		seed := paProductSeed{team: paSelling2, code: paCodeSelling2 + "-P" + string(rune('1'+i)), name: "Product " + string(rune('1'+i))}
		if shape != nil {
			shape(i, &seed)
		}

		ids[i] = w.product(t, seed)
	}

	return ids
}

// stockOf is Selling 2's stock of the product in the warehouse: `count` units at `cost` each.
func (w *paWorld) stockOf(t *testing.T, warehouse, product uint64, count int64, cost float64) {
	t.Helper()

	rack, ok := w.racks[warehouse]
	if !ok {
		rack = w.rack(t, warehouse, fmt.Sprintf("RACK-%d", warehouse))
		w.racks[warehouse] = rack
	}

	w.restock(t, paSelling2, warehouse, 0, 0, paLine{product: product, count: count, total: float64(count) * cost, rack: rack})
}

// crossRun runs `then` once per `selling:all` role of Selling 1, each on its own world.
func crossRun(t *testing.T, then func(t *testing.T, w *paWorld, who paCaller)) {
	for _, who := range paCallers(paSelling1, paSellingAll) {
		t.Run(who.name, func(t *testing.T) {
			then(t, paSeed(t), who)
		})
	}
}

func crossWant(t *testing.T, who paCaller, filter string, got, want []uint64) {
	t.Helper()

	if !slices.Equal(got, paSorted(want...)) {
		t.Errorf("%s's Discover Product with %s = %v, want %v", who.name, filter, got, paSorted(want...))
	}
}

// 6 — filter search `Product 1`: "only products whose name or code matches".
func TestCrossAcceptance_6_SearchMatchesNameOrCode(t *testing.T) {
	crossRun(t, func(t *testing.T, w *paWorld, who paCaller) {
		p := w.crossProducts(t, nil)

		for _, c := range []struct {
			q    string
			want []uint64
		}{
			{"Product 1", []uint64{p[0]}},
			{paCodeSelling2 + "-P2", []uint64{p[1]}},
		} {
			got, _ := w.discover(t, who, func(r *productv1.ProductDiscoverRequest) {
				discoverPage(r)
				r.Filter = &productv1.ProductListFilter{Q: c.q}
			})
			crossWant(t, who, "search "+c.q, got, c.want)
		}
	})
}

// 7 — filter owner selling team `Selling 2`: "only team Selling 2's products".
func TestCrossAcceptance_7_TheOwnerTeamNarrows(t *testing.T) {
	crossRun(t, func(t *testing.T, w *paWorld, who paCaller) {
		p := w.crossProducts(t, nil)
		other := w.product(t, paProductSeed{team: paSelling3, code: paCodeSelling3 + "-P4", name: "Product 4"})

		all, _ := w.discover(t, who, discoverPage)
		crossWant(t, who, "no owner team", all, []uint64{p[0], p[1], p[2], other})

		got, _ := w.discover(t, who, func(r *productv1.ProductDiscoverRequest) {
			discoverPage(r)
			r.OwnerTeamId = paSelling2
		})
		crossWant(t, who, "owner team Selling 2", got, p[:])
	})
}

// 8 — filter hide own products `on`: "the team's own products not listed".
func TestCrossAcceptance_8_HideOwnLeavesOtherTeams(t *testing.T) {
	crossRun(t, func(t *testing.T, w *paWorld, who paCaller) {
		p := w.crossProducts(t, nil)
		own := w.product(t, paProductSeed{team: paSelling1, code: paCodeSelling1 + "-OWN", name: "Own Line"})

		mine := func(hide bool) []uint64 {
			got, _ := w.discover(t, who, func(r *productv1.ProductDiscoverRequest) {
				r.IncludeLocked = true
				r.ExcludeOwnTeam = hide
			})

			return got
		}

		crossWant(t, who, "hide own off", mine(false), []uint64{p[0], p[1], p[2], own})
		crossWant(t, who, "hide own on", mine(true), p[:])
	})
}

// 9 — filter warehouse `Warehouse 1`: "only products with ready stock in Warehouse 1".
func TestCrossAcceptance_9_TheWarehouseNarrowsToItsReadyStock(t *testing.T) {
	crossRun(t, func(t *testing.T, w *paWorld, who paCaller) {
		p := w.crossProducts(t, nil)
		w.stockOf(t, paWarehouse1, p[0], 5, 10_000)
		w.stockOf(t, paWarehouse2, p[1], 5, 10_000)

		got, _ := w.discover(t, who, func(r *productv1.ProductDiscoverRequest) {
			discoverPage(r)
			r.WarehouseId = paWarehouse1
		})
		crossWant(t, who, "warehouse Warehouse 1", got, []uint64{p[0]})
	})
}

// 10 — DiscoverStockByIds with warehouse `Warehouse 1`: "each product shows Warehouse 1's stock".
func TestCrossAcceptance_10_TheCardsReadTheWarehousesStock(t *testing.T) {
	crossRun(t, func(t *testing.T, w *paWorld, who paCaller) {
		p := w.crossProducts(t, nil)
		w.stockOf(t, paWarehouse1, p[0], 5, 10_000)
		w.stockOf(t, paWarehouse2, p[0], 7, 10_000)
		w.stockOf(t, paWarehouse1, p[1], 3, 10_000)

		res, err := w.inventoryC.DiscoverStockByIds(context.Background(), paAs(t, w, who.person, &inventoryv1.DiscoverStockByIdsRequest{
			TeamId: paSelling1, ProductIds: []uint64{p[0], p[1]}, WarehouseId: paWarehouse1,
		}))
		if err != nil {
			t.Fatalf("%s's DiscoverStockByIds: %v", who.name, err)
		}

		ready := map[uint64]int64{}
		for _, it := range res.Msg.GetItems() {
			ready[it.GetProductId()] = it.GetReadyQty()
		}

		if ready[p[0]] != 5 || ready[p[1]] != 3 {
			t.Errorf("%s's cards under Warehouse 1 = %v, want Product 1 5 (not 12 in all), Product 2 3", who.name, ready)
		}
	})
}

// 11 — filter ready stock `10–50`: "only the product with ready stock 20" (5, 20 and 80).
func TestCrossAcceptance_11_TheReadyBandNarrows(t *testing.T) {
	crossRun(t, func(t *testing.T, w *paWorld, who paCaller) {
		p := w.crossProducts(t, nil)
		for i, count := range []int64{5, 20, 80} {
			w.stockOf(t, paWarehouse1, p[i], count, 10_000)
		}

		max := int64(50)

		got, _ := w.discover(t, who, func(r *productv1.ProductDiscoverRequest) {
			discoverPage(r)
			r.Ready = &productv1.DiscoverReadyRange{Min: 10, Max: &max}
		})
		crossWant(t, who, "ready 10–50", got, []uint64{p[1]})
	})
}

// 12 — filter cross price `Rp 10.000–20.000`: "only the product with cross price Rp 15.000" (Rp 8.000, 15.000 and
// 25.000 — costs Rp 6.400, 12.000 and 20.000 at a 25% markup, so the third's COST is in the band and its cross price
// is not).
func TestCrossAcceptance_12_TheCrossPriceBandNarrows(t *testing.T) {
	crossRun(t, func(t *testing.T, w *paWorld, who paCaller) {
		p := w.crossProducts(t, func(_ int, seed *paProductSeed) { seed.bps = 2500 })
		for i, cost := range []float64{6_400, 12_000, 20_000} {
			w.stockOf(t, paWarehouse1, p[i], 4, cost)
		}

		max := float64(20_000)

		got, _ := w.discover(t, who, func(r *productv1.ProductDiscoverRequest) {
			discoverPage(r)
			r.CrossPrice = &productv1.DiscoverPriceRange{Min: 10_000, Max: &max}
		})
		crossWant(t, who, "cross price Rp 10.000–20.000", got, []uint64{p[1]})
	})
}

// 13 — filter category `Category 1`, `Category 2` under it: "the products of Category 1 and of Category 2".
func TestCrossAcceptance_13_ACategoryKeepsItsBranch(t *testing.T) {
	crossRun(t, func(t *testing.T, w *paWorld, who paCaller) {
		category1 := w.category(t, "Category 1", 0)
		category2 := w.category(t, "Category 2", category1)
		elsewhere := w.category(t, "Category 3", 0)

		p := w.crossProducts(t, func(i int, seed *paProductSeed) {
			seed.category = []uint64{category1, category2, elsewhere}[i]
		})

		got, _ := w.discover(t, who, func(r *productv1.ProductDiscoverRequest) {
			discoverPage(r)
			r.CategoryId = category1
		})
		crossWant(t, who, "category Category 1", got, []uint64{p[0], p[1]})
	})
}

// 14 — filter lock `Locked` (Product 2 always locked, Product 3 minimum 10 ready 8, Product 1 open): "only the two
// other teams cannot order now".
func TestCrossAcceptance_14_LockedIsWhatCannotBeOrderedNow(t *testing.T) {
	crossRun(t, func(t *testing.T, w *paWorld, who paCaller) {
		p := w.crossProducts(t, func(i int, seed *paProductSeed) {
			seed.locked = i == 1
			if i == 2 {
				seed.reserved = 10
			}
		})
		w.stockOf(t, paWarehouse1, p[0], 20, 10_000)
		w.stockOf(t, paWarehouse1, p[2], 8, 10_000)

		got, _ := w.discover(t, who, func(r *productv1.ProductDiscoverRequest) {
			discoverPage(r)
			r.Filter = &productv1.ProductListFilter{Lock: productv1.ProductLockFilter_PRODUCT_LOCK_FILTER_CLOSED}
		})
		crossWant(t, who, "lock Locked", got, []uint64{p[1], p[2]})
	})
}

// 0 (go_only) — the discover reads' request_policy: every selling role may (every test above); a warehouse role, in
// its own team, is refused ProductDiscover and DiscoverStockByIds.
func TestCrossAcceptance_0_AWarehouseCannotDiscover(t *testing.T) {
	for _, who := range paCallers(paWarehouse1, paWarehouseAll) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			p := w.crossProducts(t, nil)
			ctx := context.Background()

			_, err := w.productsC.ProductDiscover(ctx, paAs(t, w, who.person, &productv1.ProductDiscoverRequest{TeamId: who.team, Page: paPage()}))
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Errorf("%s's ProductDiscover: %v, want PermissionDenied", who.name, err)
			}

			_, err = w.inventoryC.DiscoverStockByIds(ctx, paAs(t, w, who.person, &inventoryv1.DiscoverStockByIdsRequest{
				TeamId: who.team, ProductIds: []uint64{p[0]},
			}))
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Errorf("%s's DiscoverStockByIds: %v, want PermissionDenied", who.name, err)
			}
		})
	}
}
