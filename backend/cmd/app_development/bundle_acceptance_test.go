package main

import (
	"context"
	"slices"
	"testing"

	"connectrpc.com/connect"

	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// THE BUNDLE'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/product/bundle.md, one test per id
// (TestBundleAcceptance_<id>_…), one subtest per role the given names, on the world of product_acceptance_world_test.go.
// A bundle is a recipe used only while an order is filled in: the order keeps the products, never the bundle
// (a-bundle-line-carries-its-quantity), so "orders made with it keep their products" is read on selling's OrderDetail.

// bundleWorld is the file's seed: Selling 1's Product 1 and Product 2, Selling 2's Product 3 (its lock the case's).
type bundleWorld struct {
	*paWorld
	product1, product2, product3 uint64
}

func bundleSeed(t *testing.T, product3Locked bool) bundleWorld {
	t.Helper()

	w := paSeed(t)

	return bundleWorld{
		paWorld:  w,
		product1: w.product(t, paProductSeed{team: paSelling1, code: paCodeSelling1 + "-P1", name: "Product 1"}),
		product2: w.product(t, paProductSeed{team: paSelling1, code: paCodeSelling1 + "-P2", name: "Product 2"}),
		product3: w.product(t, paProductSeed{team: paSelling2, code: paCodeSelling2 + "-P3", name: "Product 3", locked: product3Locked}),
	}
}

func bundleLines(pairs ...uint64) []*productv1.BundleLine {
	out := make([]*productv1.BundleLine, 0, len(pairs)/2)
	for i := 0; i+1 < len(pairs); i += 2 {
		out = append(out, &productv1.BundleLine{ProductId: pairs[i], Quantity: uint32(pairs[i+1])})
	}

	return out
}

// bundlesNamed is Selling 1's bundles found by `q`, as the person reads them — the Bundles page's and the order form's
// bundle search (BundleList) — by id.
func (w bundleWorld) bundlesNamed(t *testing.T, who paCaller, q string) map[uint64]*productv1.BundleRowItem {
	t.Helper()

	res, err := w.bundlesC.BundleList(context.Background(), paAs(t, w.paWorld, who.person, &productv1.BundleListRequest{
		TeamId: paSelling1,
		Filter: &productv1.BundleListFilter{Q: q},
		Page:   paPage(),
	}))
	if err != nil {
		t.Fatalf("%s's BundleList(%q): %v", who.name, q, err)
	}

	out := map[uint64]*productv1.BundleRowItem{}
	for _, item := range res.Msg.GetItems() {
		for id, row := range item.GetBundle().GetMapData() {
			out[id] = row
		}
	}

	return out
}

// lineText is a bundle's lines as "product×quantity" pairs, in order.
func lineText(lines []*productv1.BundleLine) [][2]uint64 {
	out := make([][2]uint64, 0, len(lines))
	for _, l := range lines {
		out = append(out, [2]uint64{l.GetProductId(), uint64(l.GetQuantity())})
	}

	return out
}

// bundleCreate is BundleCreate for Selling 1 as the person — the WHEN.
func (w bundleWorld) bundleCreate(t *testing.T, who paCaller, name string, lines []*productv1.BundleLine) (*productv1.BundleRowItem, error) {
	t.Helper()

	res, err := w.bundlesC.BundleCreate(context.Background(), paAs(t, w.paWorld, who.person, &productv1.BundleCreateRequest{
		TeamId: paSelling1, Name: name, Lines: lines,
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg.GetBundle(), nil
}

// madeBy is the given's bundle, made in-process by the person holding `role` in Selling 1.
func (w bundleWorld) madeBy(t *testing.T, role role_basev1.Role, name string, lines []*productv1.BundleLine) uint64 {
	t.Helper()

	res, err := w.products.BundleCreate(paInProcess(paPerson(paSelling1, role), role), connect.NewRequest(&productv1.BundleCreateRequest{
		TeamId: paSelling1, Name: name, Lines: lines,
	}))
	if err != nil {
		t.Fatalf("seed bundle %s: %v", name, err)
	}

	return res.Msg.GetBundle().GetId()
}

// orderMadeWith is "orders already made with it": Selling 1's order on Shop 1 holding the bundle's products — what the
// form put on it, Product 1 × 1 and Product 2 × 2.
func (w bundleWorld) orderMadeWith(t *testing.T) uint64 {
	t.Helper()

	order := selling_service_models.Order{
		IdempotencyKey: newOrderKey(), TeamID: paSelling1, ShopID: w.shop(t, paSelling1, paWarehouse1, "Shop 1"),
		WarehouseID: paWarehouse1, Status: "processed",
		Address: &selling_service_models.OrderAddress{CustomerName: "Budi"},
		Items: []selling_service_models.OrderItem{
			{ProductID: w.product1, ProductCode: paCodeSelling1 + "-P1", Name: "Product 1", Quantity: 1},
			{ProductID: w.product2, ProductCode: paCodeSelling1 + "-P2", Name: "Product 2", Quantity: 2},
		},
	}

	err := w.db.Create(&order).Error
	if err != nil {
		t.Fatalf("seed the order made with the bundle: %v", err)
	}

	return order.ID
}

// orderLines is the order's lines as the person reads them (OrderDetail), as product×quantity pairs.
func (w bundleWorld) orderLines(t *testing.T, who paCaller, order uint64) [][2]uint64 {
	t.Helper()

	res, err := w.ordersC.OrderDetail(context.Background(), paAs(t, w.paWorld, who.person,
		&sellingv1.OrderDetailRequest{TeamId: paSelling1, OrderId: order}))
	if err != nil {
		t.Fatalf("%s's OrderDetail: %v", who.name, err)
	}

	out := [][2]uint64{}
	for _, it := range res.Msg.GetOrder().GetItems() {
		out = append(out, [2]uint64{it.GetProductId(), uint64(it.GetQuantity())})
	}

	return out
}

// 2 — "can be chosen when making an order": the order form's bundle search finds Bundle 1 with its 2 products.
func TestBundleAcceptance_2_ChosenWhenMakingAnOrder(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingAll) {
		t.Run(who.name, func(t *testing.T) {
			w := bundleSeed(t, false)

			made, err := w.bundleCreate(t, who, "Bundle 1", bundleLines(w.product1, 1, w.product2, 2))
			if err != nil {
				t.Fatalf("%s's BundleCreate: %v", who.name, err)
			}

			found := w.bundlesNamed(t, who, "Bundle 1")
			row, ok := found[made.GetId()]
			if !ok || len(found) != 1 || !slices.Equal(lineText(row.GetLines()), [][2]uint64{{w.product1, 1}, {w.product2, 2}}) {
				t.Errorf("%s's bundle search for Bundle 1 = %v, want Bundle 1 alone with Product 1 × 1, Product 2 × 2", who.name, found)
			}
		})
	}
}

// 3 — Product 3 of Selling 2, open to other teams: "it can be added to the bundle".
func TestBundleAcceptance_3_AnOpenBorrowedProductIsAdded(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingAll) {
		t.Run(who.name, func(t *testing.T) {
			w := bundleSeed(t, false)

			made, err := w.bundleCreate(t, who, "Bundle 1", bundleLines(w.product3, 1))
			if err != nil {
				t.Fatalf("%s's BundleCreate with the open Product 3: %v", who.name, err)
			}

			if got := lineText(w.bundlesNamed(t, who, "")[made.GetId()].GetLines()); !slices.Equal(got, [][2]uint64{{w.product3, 1}}) {
				t.Errorf("%s's bundle lines = %v, want Product 3 × 1", who.name, got)
			}
		})
	}
}

// 4 — Product 3 of Selling 2, locked by its owner: "it cannot be added to the bundle".
func TestBundleAcceptance_4_ALockedBorrowedProductIsRefused(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingAll) {
		t.Run(who.name, func(t *testing.T) {
			w := bundleSeed(t, true)

			_, err := w.bundleCreate(t, who, "Bundle 1", bundleLines(w.product3, 1))
			if connect.CodeOf(err) != connect.CodeInvalidArgument {
				t.Errorf("%s's BundleCreate with the locked Product 3: %v, want InvalidArgument", who.name, err)
			}

			if found := w.bundlesNamed(t, who, ""); len(found) != 0 {
				t.Errorf("bundles after the refusal = %v, want none", found)
			}
		})
	}
}

// 5 — name Bundle 1 already used by another bundle: "a second Bundle 1 shown on Bundles".
func TestBundleAcceptance_5_ANameMayRepeat(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingAll) {
		t.Run(who.name, func(t *testing.T) {
			w := bundleSeed(t, false)
			first := w.madeBy(t, role_basev1.Role_ROLE_SELLING_OWNER, "Bundle 1", bundleLines(w.product1, 1))

			second, err := w.bundleCreate(t, who, "Bundle 1", bundleLines(w.product2, 2))
			if err != nil {
				t.Fatalf("%s's second Bundle 1: %v", who.name, err)
			}

			found := w.bundlesNamed(t, who, "Bundle 1")
			if len(found) != 2 || found[first].GetName() != "Bundle 1" || found[second.GetId()].GetName() != "Bundle 1" {
				t.Errorf("%s's Bundles = %v, want two named Bundle 1", who.name, found)
			}
		})
	}
}

// 7 — Product 2 changed from × 2 to × 3, orders already made with it: "orders made before keep their products".
func TestBundleAcceptance_7_AnEditLeavesOrdersMadeBefore(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := bundleSeed(t, false)
			bundle := w.madeBy(t, role_basev1.Role_ROLE_SELLING_OWNER, "Bundle 1", bundleLines(w.product1, 1, w.product2, 2))
			order := w.orderMadeWith(t)

			_, err := w.bundlesC.BundleUpdate(context.Background(), paAs(t, w.paWorld, who.person, &productv1.BundleUpdateRequest{
				TeamId: paSelling1, BundleId: bundle, Name: "Bundle 1", Lines: bundleLines(w.product1, 1, w.product2, 3),
			}))
			if err != nil {
				t.Fatalf("%s's BundleUpdate: %v", who.name, err)
			}

			if got := lineText(w.bundlesNamed(t, who, "")[bundle].GetLines()); !slices.Equal(got, [][2]uint64{{w.product1, 1}, {w.product2, 3}}) {
				t.Fatalf("the bundle after the edit = %v, want Product 2 × 3", got)
			}

			if got := w.orderLines(t, who, order); !slices.Equal(got, [][2]uint64{{w.product1, 1}, {w.product2, 2}}) {
				t.Errorf("%s's order made before = %v, want its own Product 1 × 1, Product 2 × 2", who.name, got)
			}
		})
	}
}

// 8 — `selling:cs`, a bundle made by the same CS, a quantity changed: "the bundle shows the CS's change".
func TestBundleAcceptance_8_ACsChangesHerOwnBundle(t *testing.T) {
	for _, who := range paCallers(paSelling1, []role_basev1.Role{role_basev1.Role_ROLE_SELLING_CS}) {
		t.Run(who.name, func(t *testing.T) {
			w := bundleSeed(t, false)
			bundle := w.madeBy(t, role_basev1.Role_ROLE_SELLING_CS, "Bundle 1", bundleLines(w.product1, 1))

			_, err := w.bundlesC.BundleUpdate(context.Background(), paAs(t, w.paWorld, who.person, &productv1.BundleUpdateRequest{
				TeamId: paSelling1, BundleId: bundle, Name: "Bundle 1", Lines: bundleLines(w.product1, 4),
			}))
			if err != nil {
				t.Fatalf("the CS's BundleUpdate of her own bundle: %v", err)
			}

			if got := lineText(w.bundlesNamed(t, who, "")[bundle].GetLines()); !slices.Equal(got, [][2]uint64{{w.product1, 4}}) {
				t.Errorf("the CS's bundle = %v, want her change: Product 1 × 4", got)
			}
		})
	}
}

// 12 — Bundle 1, orders already made with it, deleted: "orders made with it keep their products".
func TestBundleAcceptance_12_ADeleteLeavesOrdersMadeWithIt(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingManagers) {
		t.Run(who.name, func(t *testing.T) {
			w := bundleSeed(t, false)
			bundle := w.madeBy(t, role_basev1.Role_ROLE_SELLING_OWNER, "Bundle 1", bundleLines(w.product1, 1, w.product2, 2))
			order := w.orderMadeWith(t)

			_, err := w.bundlesC.BundleDelete(context.Background(), paAs(t, w.paWorld, who.person, &productv1.BundleDeleteRequest{
				TeamId: paSelling1, BundleId: bundle,
			}))
			if err != nil {
				t.Fatalf("%s's BundleDelete: %v", who.name, err)
			}

			if found := w.bundlesNamed(t, who, ""); len(found) != 0 {
				t.Fatalf("bundles after the delete = %v, want none", found)
			}

			if got := w.orderLines(t, who, order); !slices.Equal(got, [][2]uint64{{w.product1, 1}, {w.product2, 2}}) {
				t.Errorf("%s's order made with the bundle = %v, want its own Product 1 × 1, Product 2 × 2", who.name, got)
			}
		})
	}
}

// 0 (go_only) — BundleCreate's request_policy: every selling role may (2–5); a warehouse role, in its own team, is
// refused.
func TestBundleAcceptance_0_AWarehouseCannotMakeABundle(t *testing.T) {
	for _, who := range paCallers(paWarehouse1, paWarehouseAll) {
		t.Run(who.name, func(t *testing.T) {
			w := bundleSeed(t, false)

			_, err := w.bundlesC.BundleCreate(context.Background(), paAs(t, w.paWorld, who.person, &productv1.BundleCreateRequest{
				TeamId: who.team, Name: "Bundle 1", Lines: bundleLines(w.product1, 1),
			}))
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Errorf("%s's BundleCreate: %v, want PermissionDenied", who.name, err)
			}
		})
	}
}
