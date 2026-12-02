package main

import (
	"context"
	"slices"
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
)

// THE CATALOGUE'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/product/catalogue.md, one test per id
// (TestCatalogueAcceptance_<id>_…), one subtest per role the given names (`selling:owner` `selling:admin`), on the world
// of product_acceptance_world_test.go. A then read by "other teams" is read as Selling 2's owner — Discover Product, the
// order form's picker, and the order's take (OrderTransactionCreate, where a lock and a minimum are read:
// a-lock-stops-new-orders-only, the-reserve-stops-other-teams-at-low-stock, exactly-the-reserve-stays-open).

func paPtr[T any](v T) *T { return &v }

// sellingTwo is "other teams": Selling 2's owner.
var sellingTwo = paCaller{name: "Selling 2's owner", team: paSelling2, person: paPerson(paSelling2, role_basev1.Role_ROLE_SELLING_OWNER)}

// shoe42 is the case's new product: code SHOE-42 under team code ABC, a name, Category 1, 2 images.
func shoe42(category uint64) *productv1.ProductCreateRequest {
	return &productv1.ProductCreateRequest{
		ProductCodePart: "SHOE-42",
		Name:            "Shoe 42",
		CategoryId:      category,
		Images: []*productv1.ProductImage{
			{Url: "https://img.example/shoe-42-a.jpg", ThumbnailUrl: "https://img.example/shoe-42-a-t.jpg"},
			{Url: "https://img.example/shoe-42-b.jpg", ThumbnailUrl: "https://img.example/shoe-42-b-t.jpg"},
		},
	}
}

// create is ProductCreate for Selling 1 as the person — the WHEN; answers the new product's id.
func (w *paWorld) create(t *testing.T, who paCaller, req *productv1.ProductCreateRequest) uint64 {
	t.Helper()

	req.TeamId = paSelling1

	res, err := w.productsC.ProductCreate(context.Background(), paAs(t, w, who.person, req))
	if err != nil {
		t.Fatalf("%s's ProductCreate %s: %v", who.name, req.GetProductCodePart(), err)
	}

	return res.Msg.GetProduct().GetId()
}

// update is ProductUpdate of Selling 1's product as the person — the WHEN.
func (w *paWorld) update(t *testing.T, who paCaller, req *productv1.ProductUpdateRequest) {
	t.Helper()

	req.TeamId = paSelling1

	_, err := w.productsC.ProductUpdate(context.Background(), paAs(t, w, who.person, req))
	if err != nil {
		t.Fatalf("%s's ProductUpdate %v: %v", who.name, req, err)
	}
}

// selling1Product is the seed's `Product 1` of Selling 1, under team code ABC.
func (w *paWorld) selling1Product(t *testing.T, seed paProductSeed) uint64 {
	t.Helper()

	seed.team = paSelling1
	if seed.code == "" {
		seed.code = paCodeSelling1 + "-SHOE-42"
	}

	seed.name = "Product 1"

	return w.product(t, seed)
}

// ── create ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// 3 — "can be chosen for a restock or a bundle" · "can be chosen when mapping a borrowed product for returns": the
// pickers' list (OwnProductPicker, AllProductPicker's own tab, the return map's ProductSelect — each Selling 1's
// ProductList) finds it, and the restock's, the bundle's and the return map's own writes take it.
func TestCatalogueAcceptance_3_ChosenForARestockABundleAndAReturnMap(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			borrowed := w.product(t, paProductSeed{team: paSelling2, code: paCodeSelling2 + "-P3", name: "Product 3"})
			id := w.create(t, who, shoe42(w.category(t, "Category 1", 0)))
			ctx := context.Background()

			// then: can be chosen for a restock or a bundle.
			if _, ok := w.list(t, who, "SHOE-42")[id]; !ok {
				t.Errorf("%s's own product picker searched SHOE-42 does not offer the new product %d", who.name, id)
			}

			_, err := w.restocksC.RestockRequestCreate(ctx, paAs(t, w, who.person,
				w.restockRequest(paSelling1, paWarehouse1, 0, paLine{product: id, count: 2, total: 20_000})))
			if err != nil {
				t.Errorf("%s's restock of the new product refused: %v", who.name, err)
			}

			_, err = w.bundlesC.BundleCreate(ctx, paAs(t, w, who.person, &productv1.BundleCreateRequest{
				TeamId: paSelling1, Name: "Bundle 1", Lines: []*productv1.BundleLine{{ProductId: id, Quantity: 1}},
			}))
			if err != nil {
				t.Errorf("%s's bundle of the new product refused: %v", who.name, err)
			}

			// then: can be chosen when mapping a borrowed product for returns.
			mapped, err := w.returnsC.ProductReturnMapCreate(ctx, paAs(t, w, who.person, &sellingv1.ProductReturnMapCreateRequest{
				TeamId: paSelling1, SharedProductId: borrowed, OwnProductId: id,
			}))
			if err != nil {
				t.Fatalf("%s's return map of Product 3 to the new product refused: %v", who.name, err)
			}

			if !mapped.Msg.GetCreated() || mapped.Msg.GetMap().GetOwnProductId() != id {
				t.Errorf("%s's return map = %v, want Product 3 mapped to the new product %d", who.name, mapped.Msg, id)
			}
		})
	}
}

// 6 — "other teams find it in Discover Product with the 12.5% markup, and can order it".
func TestCatalogueAcceptance_6_OpenWithItsMarkupFoundAndOrdered(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)

			req := shoe42(w.category(t, "Category 1", 0))
			req.CrossMarkupBps = 1250
			id := w.create(t, who, req)

			ids, found := w.discover(t, sellingTwo, discoverPage)
			if !slices.Contains(ids, id) || paRows(found.GetItems())[id].GetCrossMarkupBps() != 1250 {
				t.Errorf("Selling 2's Discover Product = %v, rows %v; want the new product %d at 1250 bps", ids, paRows(found.GetItems()), id)
			}

			w.restock(t, paSelling1, paWarehouse1, 0, 0, paLine{product: id, count: 5, total: 50_000, rack: w.rack(t, paWarehouse1, "RACK-1")})

			err := w.take(t, sellingTwo, paWarehouse1, id, 1)
			if err != nil {
				t.Errorf("Selling 2's order of the open product refused: %v", err)
			}
		})
	}
}

// 7 — "other teams see it on Discover Product marked Locked" · "other teams cannot choose it when making an order".
func TestCatalogueAcceptance_7_AlwaysLockedMarkedAndNotChosen(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)

			req := shoe42(w.category(t, "Category 1", 0))
			req.CrossLocked = true
			id := w.create(t, who, req)

			// Stock it holds, so a refusal is the lock's and never the shelf's.
			w.restock(t, paSelling1, paWarehouse1, 0, 0, paLine{product: id, count: 5, total: 50_000, rack: w.rack(t, paWarehouse1, "RACK-1")})

			// then: marked Locked on Discover Product.
			ids, found := w.discover(t, sellingTwo, discoverPage)
			if !slices.Contains(ids, id) || !paRows(found.GetItems())[id].GetCrossLocked() {
				t.Errorf("Selling 2's Discover Product = %v, rows %v; want the new product %d listed, cross_locked", ids, paRows(found.GetItems()), id)
			}

			// then: cannot be chosen when making an order — the picker leaves it out, and the take refuses it.
			picked, _ := w.discover(t, sellingTwo, orderPicker)
			if slices.Contains(picked, id) {
				t.Errorf("Selling 2's order picker offers the always-locked product %d: %v", id, picked)
			}

			err := w.take(t, sellingTwo, paWarehouse1, id, 1)
			if reason := refusalReason(err); reason != inventoryv1.OrderTransactionRefusalReason_ORDER_TRANSACTION_REFUSAL_REASON_NOT_ALLOWED {
				t.Errorf("Selling 2's order of the always-locked product: %v (reason %v), want NOT_ALLOWED", err, reason)
			}
		})
	}
}

// 9 — "other teams cannot order it" · "other teams can order it later, once its stock in all warehouses reaches 10".
func TestCatalogueAcceptance_9_UnderItsMinimumUntilEveryWarehouseReachesIt(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)

			req := shoe42(w.category(t, "Category 1", 0))
			req.ReservedStock = 10
			id := w.create(t, who, req)

			notAllowed := func(when string) {
				t.Helper()

				err := w.take(t, sellingTwo, paWarehouse1, id, 1)
				if reason := refusalReason(err); reason != inventoryv1.OrderTransactionRefusalReason_ORDER_TRANSACTION_REFUSAL_REASON_NOT_ALLOWED {
					t.Errorf("%s: Selling 2's order: %v (reason %v), want NOT_ALLOWED", when, err, reason)
				}
			}

			// then: other teams cannot order it — at stock 0.
			notAllowed("stock 0")

			rack1 := w.rack(t, paWarehouse1, "RACK-1")
			rack2 := w.rack(t, paWarehouse2, "RACK-2")
			w.restock(t, paSelling1, paWarehouse1, 0, 0, paLine{product: id, count: 6, total: 60_000, rack: rack1})
			w.restock(t, paSelling1, paWarehouse2, 0, 0, paLine{product: id, count: 3, total: 30_000, rack: rack2})
			notAllowed("9 in all warehouses")

			// then: other teams can order it once its stock in all warehouses reaches 10 — 6 + 4.
			w.restock(t, paSelling1, paWarehouse2, 0, 0, paLine{product: id, count: 1, total: 10_000, rack: rack2})

			err := w.take(t, sellingTwo, paWarehouse1, id, 1)
			if err != nil {
				t.Errorf("Selling 2's order at 10 in all warehouses (6 + 4) refused: %v", err)
			}
		})
	}
}

// ── edit ───────────────────────────────────────────────────────────────────────────────────────────────────────────

// 11 — "listed under Category 2": the product's row carries Category 2, and a Discover narrowed to Category 2 lists it
// while one narrowed to Category 1 no longer does (the only list a category narrows: a-picked-branch-keeps-its-whole-
// subtree).
func TestCatalogueAcceptance_11_ListedUnderTheNewCategory(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			category1 := w.category(t, "Category 1", 0)
			category2 := w.category(t, "Category 2", 0)
			id := w.selling1Product(t, paProductSeed{category: category1})

			w.update(t, who, &productv1.ProductUpdateRequest{ProductId: id, CategoryId: paPtr(category2)})

			if got := w.list(t, who, "")[id].GetCategoryId(); got != category2 {
				t.Errorf("%s's Product 1 row category = %d, want Category 2 (%d)", who.name, got, category2)
			}

			under := func(category uint64) []uint64 {
				ids, _ := w.discover(t, sellingTwo, func(r *productv1.ProductDiscoverRequest) {
					discoverPage(r)
					r.CategoryId = category
				})

				return ids
			}

			if got := under(category2); !slices.Contains(got, id) {
				t.Errorf("Discover under Category 2 = %v, want Product 1 (%d)", got, id)
			}

			if got := under(category1); slices.Contains(got, id) {
				t.Errorf("Discover under Category 1 = %v, still lists Product 1 (%d)", got, id)
			}
		})
	}
}

// 12 — "code becomes ABC-SHOE-43" (never used).
func TestCatalogueAcceptance_12_ANeverUsedCodeIsCorrected(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			id := w.selling1Product(t, paProductSeed{})

			w.update(t, who, &productv1.ProductUpdateRequest{ProductId: id, ProductCodePart: paPtr("SHOE-43")})

			if got := w.list(t, who, "")[id].GetProductCode(); got != "ABC-SHOE-43" {
				t.Errorf("%s's Product 1 code = %q, want ABC-SHOE-43", who.name, got)
			}
		})
	}
}

// 14 — "saved, code unchanged" (already in stock, only the name changed — the form sends no untouched code part).
func TestCatalogueAcceptance_14_AUsedProductsNameSavesItsCodeStays(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			id := w.selling1Product(t, paProductSeed{})
			w.restock(t, paSelling1, paWarehouse1, 0, 0, paLine{product: id, count: 3, total: 30_000, rack: w.rack(t, paWarehouse1, "RACK-1")})

			w.update(t, who, &productv1.ProductUpdateRequest{ProductId: id, Name: paPtr("Product 1 renamed")})

			row := w.list(t, who, "")[id]
			if row.GetName() != "Product 1 renamed" || row.GetProductCode() != "ABC-SHOE-42" {
				t.Errorf("%s's Product 1 after the save = %q %q, want the new name under ABC-SHOE-42", who.name, row.GetProductCode(), row.GetName())
			}
		})
	}
}

// markupWorld is 16's and 18's given: Selling 1's Product 1, 10 units at Rp 10.000 in Warehouse 1, and Selling 2 ready to
// order it — its shop and its return map of Product 1 to one of its own.
func (w *paWorld) markupWorld(t *testing.T, seed paProductSeed) (product, shop uint64) {
	t.Helper()

	product = w.selling1Product(t, seed)
	w.restock(t, paSelling1, paWarehouse1, 0, 0, paLine{product: product, count: 10, total: 100_000, rack: w.rack(t, paWarehouse1, "RACK-1")})

	own := w.product(t, paProductSeed{team: paSelling2, code: paCodeSelling2 + "-OWN", name: "Own Line"})
	w.returnMap(t, paSelling2, product, own)

	return product, w.shop(t, paSelling2, paWarehouse1, "Selling 2 Store")
}

// 16 — "orders already made keep 12.5%": Selling 2's order made at 12.5% reads Rp 11.250 a unit after the change to 15%,
// while a new order costs Rp 11.500.
func TestCatalogueAcceptance_16_OrdersMadeKeepTheirMarkup(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			product, shop := w.markupWorld(t, paProductSeed{bps: 1250})

			made, err := w.order(t, sellingTwo, shop, paWarehouse1, paItem(product, 1))
			if err != nil {
				t.Fatalf("Selling 2's order at 12.5%%: %v", err)
			}

			w.update(t, who, &productv1.ProductUpdateRequest{ProductId: product, CrossMarkupBps: paPtr(uint32(1500))})

			detail, err := w.ordersC.OrderDetail(context.Background(), paAs(t, w, sellingTwo.person,
				&sellingv1.OrderDetailRequest{TeamId: paSelling2, OrderId: made.GetId()}))
			if err != nil {
				t.Fatalf("Selling 2's OrderDetail: %v", err)
			}

			items := detail.Msg.GetOrder().GetItems()
			if len(items) != 1 || items[0].GetUnitCostWithMarkup() != 11_250 || detail.Msg.GetOrder().GetGoodsCost() != 11_250 {
				t.Errorf("the order made before reads %v, goods %v; want 1 unit at Rp 11.250 (10.000 + 12.5%%)", items, detail.Msg.GetOrder().GetGoodsCost())
			}

			fresh, err := w.order(t, sellingTwo, shop, paWarehouse1, paItem(product, 1))
			if err != nil {
				t.Fatalf("Selling 2's order at 15%%: %v", err)
			}

			if fresh.GetGoodsCost() != 11_500 {
				t.Errorf("a new order costs %v, want Rp 11.500 (10.000 + 15%%) — the change made", fresh.GetGoodsCost())
			}
		})
	}
}

// 18 — "their orders already made go on": Selling 2's order made before the lock is moved on by the warehouse — pending
// to processed, its first step (order_transition.go) — its unit still taken.
func TestCatalogueAcceptance_18_OrdersMadeGoOnAfterTheLock(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			product, shop := w.markupWorld(t, paProductSeed{})

			made, err := w.order(t, sellingTwo, shop, paWarehouse1, paItem(product, 1))
			if err != nil {
				t.Fatalf("Selling 2's order before the lock: %v", err)
			}

			w.update(t, who, &productv1.ProductUpdateRequest{ProductId: product, CrossLocked: paPtr(true)})

			warehouse := paCaller{name: "Warehouse 1's owner", team: paWarehouse1, person: paPerson(paWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_OWNER)}

			moved, err := w.ordersC.OrderStatusChange(context.Background(), paAs(t, w, warehouse.person, &sellingv1.OrderStatusChangeRequest{
				TeamId: paWarehouse1, OrderIds: []uint64{made.GetId()}, To: sellingv1.OrderStatus_ORDER_STATUS_PROCESSED,
			}))
			if err != nil {
				t.Fatalf("Warehouse 1's move of the order: %v", err)
			}

			results := moved.Msg.GetResults()
			if len(results) != 1 || !results[0].GetMoved() {
				t.Errorf("the order made before the lock: %v, want it moved on to processed", results)
			}

			if left := ledgerUnits(t, w.db, paWarehouse1, product); left != 9 {
				t.Errorf("Warehouse 1 holds %d of Product 1, want 9 — the order's unit still taken", left)
			}
		})
	}
}

// 19 — "the Locked mark gone on Discover Product" · "other teams can choose it again when making an order".
func TestCatalogueAcceptance_19_UnlockedChosenAgain(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			id := w.selling1Product(t, paProductSeed{locked: true})
			w.restock(t, paSelling1, paWarehouse1, 0, 0, paLine{product: id, count: 5, total: 50_000, rack: w.rack(t, paWarehouse1, "RACK-1")})

			w.update(t, who, &productv1.ProductUpdateRequest{ProductId: id, CrossLocked: paPtr(false)})

			// then: the Locked mark gone on Discover Product.
			ids, found := w.discover(t, sellingTwo, discoverPage)
			if !slices.Contains(ids, id) || paRows(found.GetItems())[id].GetCrossLocked() {
				t.Errorf("Selling 2's Discover Product = %v, rows %v; want Product 1 (%d) listed, not locked", ids, paRows(found.GetItems()), id)
			}

			// then: can be chosen again — the picker offers it, the take takes it.
			picked, _ := w.discover(t, sellingTwo, orderPicker)
			if !slices.Contains(picked, id) {
				t.Errorf("Selling 2's order picker = %v, want Product 1 (%d) offered again", picked, id)
			}

			err := w.take(t, sellingTwo, paWarehouse1, id, 1)
			if err != nil {
				t.Errorf("Selling 2's order of the unlocked product refused: %v", err)
			}
		})
	}
}

// 21 — "other teams cannot order it" · "the team's own orders still go through" (minimum 5 → 10, 8 in all warehouses).
func TestCatalogueAcceptance_21_ARaisedMinimumStopsOnlyOtherTeams(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			id := w.selling1Product(t, paProductSeed{reserved: 5})
			w.restock(t, paSelling1, paWarehouse1, 0, 0, paLine{product: id, count: 5, total: 50_000, rack: w.rack(t, paWarehouse1, "RACK-1")})
			w.restock(t, paSelling1, paWarehouse2, 0, 0, paLine{product: id, count: 3, total: 30_000, rack: w.rack(t, paWarehouse2, "RACK-2")})

			w.update(t, who, &productv1.ProductUpdateRequest{ProductId: id, ReservedStock: paPtr(uint32(10))})

			// then: other teams cannot order it.
			err := w.take(t, sellingTwo, paWarehouse1, id, 1)
			if reason := refusalReason(err); reason != inventoryv1.OrderTransactionRefusalReason_ORDER_TRANSACTION_REFUSAL_REASON_NOT_ALLOWED {
				t.Errorf("Selling 2's order at 8 under 10: %v (reason %v), want NOT_ALLOWED", err, reason)
			}

			// then: the team's own orders still go through.
			err = w.take(t, who, paWarehouse1, id, 1)
			if err != nil {
				t.Errorf("%s's own order at 8 under 10 refused: %v", who.name, err)
			}
		})
	}
}

// ── archive and delete ─────────────────────────────────────────────────────────────────────────────────────────────

// 24 — "its stock on the rack and its history stay as they are": the owner's stock and stock history of Product 1, and
// Rack 1's units, read the same after the archive.
func TestCatalogueAcceptance_24_TheArchiveLeavesStockAndHistory(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			id := w.selling1Product(t, paProductSeed{})
			rack := w.rack(t, paWarehouse1, "RACK-1")
			w.restock(t, paSelling1, paWarehouse1, 0, 0, paLine{product: id, count: 5, total: 50_000, rack: rack})

			before := w.stockAndHistory(t, who, id, rack)
			if before.ready != 5 || before.onRack != 5 || len(before.history) == 0 {
				t.Fatalf("before the archive: %+v, want 5 ready, 5 on Rack 1 and a history", before)
			}

			_, err := w.productsC.ProductArchive(context.Background(), paAs(t, w, who.person,
				&productv1.ProductArchiveRequest{TeamId: paSelling1, ProductId: id}))
			if err != nil {
				t.Fatalf("%s's ProductArchive: %v", who.name, err)
			}

			if _, listed := w.list(t, who, "")[id]; listed {
				t.Fatalf("Product 1 still in the list after the archive")
			}

			after := w.stockAndHistory(t, who, id, rack)
			if after.ready != before.ready || after.onRack != before.onRack || !slices.Equal(after.history, before.history) {
				t.Errorf("after the archive: %+v, want as before: %+v", after, before)
			}
		})
	}
}

type paStockAndHistory struct {
	ready   int64
	onRack  int64
	history []uint64
}

// stockAndHistory is what the product's page reads of it as the person — its ready stock (OwnerStockByIds) and its
// stock history (OwnerStockHistory) — and the units Rack 1 holds of it.
func (w *paWorld) stockAndHistory(t *testing.T, who paCaller, product, rack uint64) paStockAndHistory {
	t.Helper()

	ctx := context.Background()
	out := paStockAndHistory{}

	stock, err := w.inventoryC.OwnerStockByIds(ctx, paAs(t, w, who.person, &inventoryv1.OwnerStockByIdsRequest{
		TeamId: paSelling1, Filter: &inventoryv1.OwnerStockByIdsFilter{ProductIds: []uint64{product}},
	}))
	if err != nil {
		t.Fatalf("%s's OwnerStockByIds: %v", who.name, err)
	}

	for _, it := range stock.Msg.GetItems()[product].GetItems() {
		row, ok := it.GetStock().GetMapData()[product]
		if ok {
			out.ready = row.GetReadyQty()
		}
	}

	history, err := w.inventoryC.OwnerStockHistory(ctx, paAs(t, w, who.person, &inventoryv1.OwnerStockHistoryRequest{
		TeamId: paSelling1, Filter: &inventoryv1.OwnerStockHistoryFilter{ProductId: product}, Page: paPage(),
	}))
	if err != nil {
		t.Fatalf("%s's OwnerStockHistory: %v", who.name, err)
	}

	out.history = history.Msg.GetIds()

	err = w.db.Raw(`SELECT COALESCE(SUM(stock_count), 0) FROM product_placements WHERE placement_id = ? AND product_id = ?`,
		rack, product).Scan(&out.onRack).Error
	if err != nil {
		t.Fatalf("read Rack 1: %v", err)
	}

	return out
}

// 27 — "its code can be used again": after the delete of a never-used product, a new one is created under ABC-SHOE-42.
func TestCatalogueAcceptance_27_ADeletedProductsCodeIsFree(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			id := w.selling1Product(t, paProductSeed{})

			_, err := w.productsC.ProductDelete(context.Background(), paAs(t, w, who.person,
				&productv1.ProductDeleteRequest{TeamId: paSelling1, ProductId: id}))
			if err != nil {
				t.Fatalf("%s's ProductDelete: %v", who.name, err)
			}

			again := w.create(t, who, shoe42(w.category(t, "Category 1", 0)))

			if got := w.list(t, who, "")[again].GetProductCode(); got != "ABC-SHOE-42" {
				t.Errorf("the new product's code = %q, want ABC-SHOE-42 again", got)
			}
		})
	}
}

// 0 (go_only) — the writes' request_policy: `selling:owner` `selling:admin` may (every test above), `selling:cs` and
// every warehouse role are refused before the handler — the product untouched.
func TestCatalogueAcceptance_0_TheCsAndAWarehouseCannotWriteTheCatalogue(t *testing.T) {
	refused := append(paCallers(paSelling1, []role_basev1.Role{role_basev1.Role_ROLE_SELLING_CS}), paCallers(paWarehouse1, paWarehouseAll)...)

	for _, who := range refused {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			id := w.selling1Product(t, paProductSeed{})
			ctx := context.Background()

			// A warehouse role asks in its own team, where it holds the role — so the POLICY is what refuses.
			team := who.team

			calls := map[string]error{}

			_, calls["ProductCreate"] = w.productsC.ProductCreate(ctx, paAs(t, w, who.person, &productv1.ProductCreateRequest{
				TeamId: team, ProductCodePart: "SHOE-44", Name: "Shoe 44", CategoryId: w.category(t, "Category 1", 0),
			}))
			_, calls["ProductUpdate"] = w.productsC.ProductUpdate(ctx, paAs(t, w, who.person, &productv1.ProductUpdateRequest{
				TeamId: team, ProductId: id, Name: paPtr("Renamed"),
			}))
			_, calls["ProductArchive"] = w.productsC.ProductArchive(ctx, paAs(t, w, who.person, &productv1.ProductArchiveRequest{TeamId: team, ProductId: id}))
			_, calls["ProductUnarchive"] = w.productsC.ProductUnarchive(ctx, paAs(t, w, who.person, &productv1.ProductUnarchiveRequest{TeamId: team, ProductId: id}))
			_, calls["ProductDelete"] = w.productsC.ProductDelete(ctx, paAs(t, w, who.person, &productv1.ProductDeleteRequest{TeamId: team, ProductId: id}))

			for rpc, err := range calls {
				if connect.CodeOf(err) != connect.CodePermissionDenied {
					t.Errorf("%s's %s: %v, want PermissionDenied", who.name, rpc, err)
				}
			}

			owner := paCallers(paSelling1, paSellingManagers)[0]
			if row, ok := w.list(t, owner, "")[id]; !ok || row.GetName() != "Product 1" {
				t.Errorf("Product 1 after the refused writes: %v, want it untouched", row)
			}
		})
	}
}
