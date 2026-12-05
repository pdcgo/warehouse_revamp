import { describe, expect, it } from "vitest";

import { type PickedBundle, bundleAt, bundleFor, bundleLines, fillFor, slotCap, slotFilled, unfilledSlots } from "./bundles";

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

  // a-bundle-line-carries-its-quantity (#268): 3 bundles ordered fill each slot to its rule × 3.
  it("3 bundles ordered: the order gets 3 of Product 1 and 6 of Product 2", () => {
    const three = bundleAt(bundleFor(bundle1, "b1"), "3");

    expect(bundleLines([three]).map((l) => [l.productId, l.quantity])).toEqual([
      [product1.id, "3"],
      [product2.id, "6"],
    ]);
    expect(unfilledSlots([three])).toBe(0);
    // And back down to 2: still full, at 2 and 4.
    expect(bundleLines([bundleAt(three, "2")]).map((l) => l.quantity)).toEqual(["2", "4"]);
  });

  it("a box cleared mid-typing leaves the slots where they were; the next number scales from there", () => {
    const cleared = bundleAt(bundleFor(bundle1, "b1"), "");

    expect(cleared.quantity).toBe("");
    expect(bundleLines([cleared]).map((l) => l.quantity)).toEqual(["1", "2"]);
    // An empty box holds nothing — every filled slot is over its 0 — so Create waits.
    expect(unfilledSlots([cleared])).toBe(2);
    expect(bundleLines([bundleAt(cleared, "3")]).map((l) => l.quantity)).toEqual(["3", "6"]);
  });

  it("⚠ a slot typed off its rule keeps what was typed — and Create waits for it to be full", () => {
    const draft = bundleFor(bundle1, "b1");
    draft.slots[1]!.fills[0]!.quantity = "1"; // Product 2's slot short: 1 of 2

    const three = bundleAt(draft, "3");

    expect(bundleLines([three]).map((l) => l.quantity)).toEqual(["3", "1"]);
    expect(slotCap(three.slots[1]!, three.quantity)).toBe(6);
    expect(unfilledSlots([three])).toBe(1);
  });

  it("a full slot split over two products scales each — kept as typed when it would not come out whole", () => {
    const draft = bundleFor(bundle1, "b1");
    draft.slots[1]!.fills = [fillFor(product2, 1), { ...fillFor(product1, 1) }]; // 1 + 1 of 2

    const three = bundleAt(draft, "3");
    expect(three.slots[1]!.fills.map((f) => f.quantity)).toEqual(["3", "3"]);

    // 3 + 1 of 4 at 2 bundles → 3 would be 4.5 + 1.5: left as typed, and short of 6.
    const two = bundleAt(draft, "2");
    two.slots[1]!.fills = [{ ...two.slots[1]!.fills[0]!, quantity: "3" }, { ...two.slots[1]!.fills[1]!, quantity: "1" }];
    const after = bundleAt(two, "3");
    expect(after.slots[1]!.fills.map((f) => f.quantity)).toEqual(["3", "1"]);
    expect(unfilledSlots([after])).toBe(1);
  });

  it("holds Create on a slot over its rule × the bundles ordered, as on a short one", () => {
    const draft = bundleFor(bundle1, "b1");
    expect(unfilledSlots([draft])).toBe(0);

    draft.slots[0]!.fills[0]!.quantity = "2"; // Product 1's slot: 2 of 1
    expect(unfilledSlots([draft])).toBe(1);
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
