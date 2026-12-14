package main

import (
	"context"
	"fmt"
	"slices"
	"sort"
	"testing"

	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// CROSS 15 — the discover product detail's three reads, per role (docs/acceptances/product/cross.md 15: `selling:owner`
// opens the discover detail of Selling 2's Product 1 → its stock history without prices or names, its suppliers
// without costs, its stock in and out per day). The doc's actor is the owner alone; every selling role of Selling 1
// browses Discover (the three request_policies: DiscoverStockByIds' — owner, admin and CS), so each runs here on its
// own world, through the REAL access interceptor (product_acceptance_world_test.go's chain), and each is answered the
// same rows with nothing of the owner's money in them (stock-history-is-everyones, another-team-sees-everything-of-a-
// supplier, the-supplier-tab-names-the-store: *Modal terakhir* on the owner's page only).

// crossDetailSupplier is the supplier the given's two deliveries name — set on the batches they minted, as the restock
// line copies it there at the accept (a-batch-keeps-its-supplier); the world wires no supplier checker to name it on the
// line itself.
const crossDetailSupplier uint64 = 9_196_951

// crossDetailProduct seeds the given: Selling 2's Product 1, markup 10%, received at cost Rp 10.000 in Warehouse 1 (5
// units) and Rp 12.000 in Warehouse 2 (3 units), both deliveries from crossDetailSupplier.
func (w *paWorld) crossDetailProduct(t *testing.T) uint64 {
	t.Helper()

	product := w.product(t, paProductSeed{team: paSelling2, code: paCodeSelling2 + "-P1", name: "Product 1", bps: 1000})
	w.stockOf(t, paWarehouse1, product, 5, 10_000)
	w.stockOf(t, paWarehouse2, product, 3, 12_000)

	err := w.db.Exec(`UPDATE batches SET supplier_id = ? WHERE product_id = ?`, crossDetailSupplier, product).Error
	if err != nil {
		t.Fatalf("name the deliveries' supplier: %v", err)
	}

	return product
}

// crossDetailOnly fails when `m` carries a populated field outside `allowed` — the DATA a reader of another team's
// product receives, so a price, a value or a name filled in later fails here even while no screen draws it.
func crossDetailOnly(t *testing.T, what string, m proto.Message, allowed ...protoreflect.Name) {
	t.Helper()

	m.ProtoReflect().Range(func(fd protoreflect.FieldDescriptor, _ protoreflect.Value) bool {
		if !slices.Contains(allowed, fd.Name()) {
			t.Errorf("%s carries %s — another team's product detail reads units only", what, fd.Name())
		}

		return true
	})
}

// 15 — every selling role of Selling 1 opens the discover detail of Selling 2's Product 1: DiscoverStockHistory answers
// the two deliveries' units (Warehouse 1 +5, Warehouse 2 +3) and no price or name; ProductSupplierGoods answers the
// supplier (2 deliveries, 8 units) with no last cost — which Selling 2's own owner, on the same row, is sent;
// ProductDailyMoves answers today's 8 in and 8 on hand.
func TestCrossAcceptance_15_TheDetailReadsServeEverySellingRole(t *testing.T) {
	crossRun(t, func(t *testing.T, w *paWorld, who paCaller) {
		ctx := context.Background()
		product := w.crossDetailProduct(t)

		// Its stock history, without prices or names.
		history, err := w.inventoryC.DiscoverStockHistory(ctx, paAs(t, w, who.person, &inventoryv1.DiscoverStockHistoryRequest{
			TeamId:      paSelling1,
			Filter:      &inventoryv1.DiscoverStockHistoryFilter{ProductId: product},
			DataRequest: []inventoryv1.DiscoverStockHistoryDataType{inventoryv1.DiscoverStockHistoryDataType_DISCOVER_STOCK_HISTORY_DATA_TYPE_MOVEMENT},
			Page:        paPage(),
		}))
		if err != nil {
			t.Fatalf("%s's DiscoverStockHistory: %v", who.name, err)
		}

		moves := history.Msg.GetItems()[0].GetMovement().GetMapData()
		got := []string{}

		for _, id := range history.Msg.GetIds() {
			m := moves[id]
			crossDetailOnly(t, who.name+"'s stock history row", m, "id", "product_id", "warehouse_id", "kind", "delta", "balance", "created_at_unix")

			if m.GetProductId() != product || m.GetKind() != inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE {
				t.Errorf("%s's stock history row %d = %v, want a receipt of Product 1", who.name, id, m)
			}

			got = append(got, crossDetailRow(m.GetWarehouseId(), m.GetDelta()))
		}

		sort.Strings(got)

		if want := []string{crossDetailRow(paWarehouse1, 5), crossDetailRow(paWarehouse2, 3)}; !slices.Equal(got, want) {
			t.Errorf("%s's stock history = %v, want %v", who.name, got, want)
		}

		// Its suppliers, without costs.
		goodsOf := func(reader string, person, team uint64) []*inventoryv1.ProductSupplierGoods {
			res, err := w.inventoryC.ProductSupplierGoods(ctx, paAs(t, w, person, &inventoryv1.ProductSupplierGoodsRequest{
				TeamId: team,
				Filter: &inventoryv1.ProductSupplierGoodsFilter{ProductId: product},
				Page:   paPage(),
			}))
			if err != nil {
				t.Fatalf("%s's ProductSupplierGoods: %v", reader, err)
			}

			rows := []*inventoryv1.ProductSupplierGoods{}
			for _, id := range res.Msg.GetIds() {
				rows = append(rows, res.Msg.GetItems()[0].GetGoods().GetMapData()[id])
			}

			return rows
		}

		suppliers := goodsOf(who.name, who.person, paSelling1)
		if len(suppliers) != 1 || suppliers[0].GetSupplierId() != crossDetailSupplier || suppliers[0].GetDeliveries() != 2 ||
			suppliers[0].GetUnits() != 8 {
			t.Fatalf("%s's suppliers = %v, want the one supplier with 2 deliveries and 8 units", who.name, suppliers)
		}

		if suppliers[0].LastUnitCost != nil {
			t.Errorf("%s's supplier row carries the last cost %v — another team's detail never shows the owner's cost", who.name, suppliers[0].GetLastUnitCost())
		}

		crossDetailOnly(t, who.name+"'s supplier row", suppliers[0], "id", "supplier_id", "store_id", "deliveries", "units", "last_delivery_unix")

		owners := goodsOf("Selling 2's owner", paPerson(paSelling2, role_basev1.Role_ROLE_SELLING_OWNER), paSelling2)
		if len(owners) != 1 || owners[0].LastUnitCost == nil || owners[0].GetLastUnitCost() != 12_000 {
			t.Errorf("Selling 2's owner reads %v, want the same row WITH the last cost Rp 12.000", owners)
		}

		// Its stock in and out per day.
		days, err := w.inventoryC.ProductDailyMoves(ctx, paAs(t, w, who.person, &inventoryv1.ProductDailyMovesRequest{
			TeamId: paSelling1,
			Filter: &inventoryv1.ProductDailyMovesFilter{ProductId: product},
		}))
		if err != nil {
			t.Fatalf("%s's ProductDailyMoves: %v", who.name, err)
		}

		if n := len(days.Msg.GetIds()); n != 14 {
			t.Errorf("%s's daily moves hold %d days, want 14", who.name, n)
		}

		today := days.Msg.GetItems()[0].GetDay().GetMapData()[1]
		if today.GetInUnits() != 8 || today.GetOutUnits() != 0 || today.GetOnHand() != 8 {
			t.Errorf("%s's today = in %d, out %d, on hand %d, want in 8, out 0, on hand 8", who.name, today.GetInUnits(), today.GetOutUnits(), today.GetOnHand())
		}
	})
}

// crossDetailRow is one history row as "<warehouse>:<delta>" — sortable, readable in a failure.
func crossDetailRow(warehouse uint64, delta int64) string {
	return fmt.Sprintf("%d:%+d", warehouse, delta)
}
