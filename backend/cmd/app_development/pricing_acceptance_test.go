package main

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// PRICING'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/product/pricing.md, one test per id
// (TestPricingAcceptance_<id>_…), one subtest per role the given names, on the world of product_acceptance_world_test.go.
// A batch's unit price is set by the warehouse's accept — the line's total over its units plus the shipping and the
// courier's charge at the door spread over EVERY unit of the restock (unit-price-is-line-price-plus-costs-per-unit); an
// order costs the batches its take leaves FIFO, another team's product that plus its cross markup
// (inventory-computes-the-markup), frozen by selling's OrderCreate.

// batchPrice is the unit price of the product's batch in the warehouse — what the accept wrote.
func (w *paWorld) batchPrice(t *testing.T, warehouse, product uint64) float64 {
	t.Helper()

	var prices []float64

	err := w.db.Raw(`SELECT price_unit FROM batches WHERE warehouse_id = ? AND product_id = ?`, warehouse, product).Scan(&prices).Error
	if err != nil || len(prices) != 1 {
		t.Fatalf("the batch of %d in %d: %v (%v), want one", product, warehouse, prices, err)
	}

	return prices[0]
}

// acceptAs is RestockRequestAccept of Selling 1's restock as the warehouse person — the WHEN — with the courier's
// charge at the door.
func (w *paWorld) acceptAs(t *testing.T, who paCaller, door, shipping float64, lines ...paLine) {
	t.Helper()

	created, err := w.inventory.RestockRequestCreate(context.Background(), connect.NewRequest(w.restockRequest(paSelling1, paWarehouse1, shipping, lines...)))
	if err != nil {
		t.Fatalf("restock create: %v", err)
	}

	_, err = w.restocksC.RestockRequestAccept(context.Background(), paAs(t, w, who.person,
		w.acceptRequest(created.Msg.GetRequest(), paWarehouse1, door, lines...)))
	if err != nil {
		t.Fatalf("%s's RestockRequestAccept: %v", who.name, err)
	}
}

// 1 — Product 1 10 units, line total Rp 100.000, shipping Rp 20.000, courier's charge Rp 10.000: "batch unit price
// Rp 13.000".
func TestPricingAcceptance_1_ShippingAndTheDoorChargeSpreadOverTheUnits(t *testing.T) {
	for _, who := range paCallers(paWarehouse1, paWarehouseAll) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			product1 := w.product(t, paProductSeed{team: paSelling1, code: paCodeSelling1 + "-P1", name: "Product 1"})

			w.acceptAs(t, who, 10_000, 20_000, paLine{product: product1, count: 10, total: 100_000, rack: w.rack(t, paWarehouse1, "RACK-1")})

			if got := w.batchPrice(t, paWarehouse1, product1); got != 13_000 {
				t.Errorf("%s's accept priced Product 1's batch at %v, want Rp 13.000", who.name, got)
			}
		})
	}
}

// 2 — Product 1 10 units Rp 100.000, Product 2 5 units Rp 100.000, shipping Rp 30.000: "spread over 15 units total:
// Product 1 Rp 12.000, Product 2 Rp 22.000".
func TestPricingAcceptance_2_ShippingSpreadOverEveryUnitOfTheRestock(t *testing.T) {
	for _, who := range paCallers(paWarehouse1, paWarehouseAll) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			product1 := w.product(t, paProductSeed{team: paSelling1, code: paCodeSelling1 + "-P1", name: "Product 1"})
			product2 := w.product(t, paProductSeed{team: paSelling1, code: paCodeSelling1 + "-P2", name: "Product 2"})
			rack := w.rack(t, paWarehouse1, "RACK-1")

			w.acceptAs(t, who, 0, 30_000,
				paLine{product: product1, count: 10, total: 100_000, rack: rack},
				paLine{product: product2, count: 5, total: 100_000, rack: rack})

			if p1, p2 := w.batchPrice(t, paWarehouse1, product1), w.batchPrice(t, paWarehouse1, product2); p1 != 12_000 || p2 != 22_000 {
				t.Errorf("%s's accept priced Product 1 at %v and Product 2 at %v, want Rp 12.000 and Rp 22.000", who.name, p1, p2)
			}
		})
	}
}

// 4 — own Product 1, its oldest batch 3 left at Rp 10.000, its next at Rp 12.000, 5 ordered: "order cost Rp 54.000".
func TestPricingAcceptance_4_AnOrderCostsTheBatchesItTakesOldestFirst(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingAll) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			product1 := w.product(t, paProductSeed{team: paSelling1, code: paCodeSelling1 + "-P1", name: "Product 1"})
			rack := w.rack(t, paWarehouse1, "RACK-1")
			w.restock(t, paSelling1, paWarehouse1, 0, 0, paLine{product: product1, count: 3, total: 30_000, rack: rack})
			w.restock(t, paSelling1, paWarehouse1, 0, 0, paLine{product: product1, count: 5, total: 60_000, rack: rack})

			order, err := w.order(t, who, w.shop(t, paSelling1, paWarehouse1, "Shop 1"), paWarehouse1, paItem(product1, 5))
			if err != nil {
				t.Fatalf("%s's OrderCreate: %v", who.name, err)
			}

			if order.GetGoodsCost() != 54_000 {
				t.Errorf("%s's order of 5 costs %v, want Rp 54.000 (3 × 10.000 + 2 × 12.000)", who.name, order.GetGoodsCost())
			}
		})
	}
}

// 5 — Product 3 of Selling 2, its batch at Rp 10.000, cross markup 10%, 1 ordered: "order cost Rp 11.000".
func TestPricingAcceptance_5_ABorrowedUnitCostsItsBatchPlusTheMarkup(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingAll) {
		t.Run(who.name, func(t *testing.T) {
			w := paSeed(t)
			product1 := w.product(t, paProductSeed{team: paSelling1, code: paCodeSelling1 + "-P1", name: "Product 1"})
			product3 := w.product(t, paProductSeed{team: paSelling2, code: paCodeSelling2 + "-P3", name: "Product 3", bps: 1000})
			w.restock(t, paSelling2, paWarehouse1, 0, 0, paLine{product: product3, count: 4, total: 40_000, rack: w.rack(t, paWarehouse1, "RACK-1")})
			w.returnMap(t, paSelling1, product3, product1)

			order, err := w.order(t, who, w.shop(t, paSelling1, paWarehouse1, "Shop 1"), paWarehouse1, paItem(product3, 1))
			if err != nil {
				t.Fatalf("%s's OrderCreate: %v", who.name, err)
			}

			if order.GetGoodsCost() != 11_000 {
				t.Errorf("%s's order of 1 Product 3 costs %v, want Rp 11.000 (10.000 + 10%%)", who.name, order.GetGoodsCost())
			}
		})
	}
}

// 0 (go_only) — the request_policies: RestockRequestAccept is the warehouse's (1, 2) and refused to every selling role;
// OrderCreate is the selling team's (4, 5) and refused to every warehouse role — each asking in its own team.
func TestPricingAcceptance_0_TheAcceptIsTheWarehousesTheOrderTheSellers(t *testing.T) {
	for _, who := range paCallers(paSelling1, paSellingAll) {
		t.Run("accept/"+who.name, func(t *testing.T) {
			w := paSeed(t)

			_, err := w.restocksC.RestockRequestAccept(context.Background(), paAs(t, w, who.person, &inventoryv1.RestockRequestAcceptRequest{
				TeamId: who.team, RequestId: 1,
				Lines: []*inventoryv1.RestockRequestReceivedLine{{ItemId: 1, ReceivedCount: 1}},
			}))
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Errorf("%s's RestockRequestAccept: %v, want PermissionDenied", who.name, err)
			}
		})
	}

	for _, who := range paCallers(paWarehouse1, paWarehouseAll) {
		t.Run("order/"+who.name, func(t *testing.T) {
			w := paSeed(t)

			_, err := w.order(t, who, 1, paWarehouse1, paItem(1, 1))
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Errorf("%s's OrderCreate: %v, want PermissionDenied", who.name, err)
			}
		})
	}
}
