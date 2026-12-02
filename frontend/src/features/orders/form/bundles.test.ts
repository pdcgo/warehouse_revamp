import { describe, expect, it } from "vitest";

import { type PickedBundle, bundleFor, bundleLines, fillFor, slotCap, slotFilled } from "./bundles";

// THE ORDER FORM'S OWN BUNDLE RULES — docs/acceptances/product/bundle.md's `frontend` thens that only the page holds
// (the-cheapest-test-proves-a-then): a bundle puts PRODUCT lines on the order and nothing of itself
// (the-order-keeps-only-product-lines), and a slot its owner's lock left empty is filled with another product, up to its
// quantity × the bundles ordered (a-borrowed-product-never-blocks-its-owner).

const product1 = { id: 1n, productCode: "ABC-P1", name: "Product 1" };
const product2 = { id: 2n, productCode: "ABC-P2", name: "Product 2" };

const bundle1: PickedBundle = {
  id: 77n,
  name: "Bundle 1",
  slots: [
    { productId: product1.id, productCode: product1.productCode, name: product1.name, ruleQty: 1 },
    { productId: product2.id, productCode: product2.productCode, name: product2.name, ruleQty: 2 },
  ],
};

describe("bundle 13 — selling:owner adds Bundle 1 (Product 1 × 1, Product 2 × 2) to an order", () => {
  it("the order keeps the products, not the bundle", () => {
    const lines = bundleLines([bundleFor(bundle1, "b1")]);

    expect(lines.map((l) => [l.productId, l.quantity])).toEqual([
      [product1.id, "1"],
      [product2.id, "2"],
    ]);
    // A line is a product line and nothing else — no bundle id rides along to the order.
    for (const line of lines) {
      expect(Object.keys(line).sort()).toEqual(["imageUrl", "name", "productCode", "productId", "quantity", "thumbnailUrl"]);
    }
  });
});

describe("bundle 14 — selling:owner adds Bundle 1 with Product 3 of Selling 2, locked by its owner now, 1 ordered", () => {
  const locked: PickedBundle = {
    id: 78n,
    name: "Bundle 1",
    slots: [{ productId: 3n, productCode: "DEF-P3", name: "Product 3", ruleQty: 2, unavailable: "locked" }],
  };

  it("the slot can be filled with another product, up to its quantity × the bundles ordered", () => {
    const draft = bundleFor(locked, "b1");
    const slot = draft.slots[0]!;

    // Product 3's slot starts empty, marked why.
    expect(slot.unavailable).toBe("locked");
    expect(slot.fills).toEqual([]);

    // Another product fills it, at the slot's rule for one bundle — its cap for the 1 bundle ordered.
    slot.fills.push(fillFor(product1, slot.ruleQty));
    expect(slotFilled(slot)).toBe(2);
    expect(slotCap(slot, draft.quantity)).toBe(2);
    expect(slotCap(slot, "3")).toBe(6);

    // And it is that product the order gets.
    expect(bundleLines([draft]).map((l) => [l.productId, l.quantity])).toEqual([[product1.id, "2"]]);
  });
});
