import { describe, expect, it } from "vitest";

import type { BundleDraft } from "../../features/orders/form/bundles";
import type { LineDraft } from "../../features/orders/lines";
import { jumpTargetOf, missingParts } from "./missingParts";

// WHAT THE READY LINE OVER CREATE NAMES (a-save-button-says-what-it-waits-for, #384) — in the order the form asks for
// it, and only what has no voice of its own.

const line = (productId: bigint, quantity: string): LineDraft => ({
  productId,
  productCode: `P-${productId}`,
  name: `Product ${productId}`,
  imageUrl: "",
  thumbnailUrl: "",
  quantity,
});

const filled = {
  warehouseId: 11n,
  orderRef: "260101AAAA0001",
  shipmentChannelId: 1n,
  shopId: 5n,
  sellPrice: 50_000,
  orderDate: "2026-12-11T10:00",
  contents: "items" as const,
  lines: [line(71n, "1")],
  bundles: [] as BundleDraft[],
  allLines: [line(71n, "1")],
  slotsUnfilled: 0,
  customerName: "Bu Ani",
};

describe("missingParts", () => {
  it("names nothing on a filled form", () => {
    expect(missingParts(filled)).toEqual([]);
  });

  it("names the shop when it is the only thing left (the tester's state, #384)", () => {
    expect(missingParts({ ...filled, shopId: 0n })).toEqual(["shop"]);
  });

  it("names everything on an empty form, in the form's order", () => {
    expect(
      missingParts({
        ...filled,
        warehouseId: 0n,
        orderRef: "  ",
        shipmentChannelId: 0n,
        shopId: 0n,
        sellPrice: 0,
        orderDate: "",
        lines: [],
        allLines: [],
        customerName: " ",
      }),
    ).toEqual(["warehouse", "ref", "courier", "shop", "sellPrice", "orderDate", "products", "customerName"]);
  });

  it("names a cleared quantity, not the products", () => {
    const lines = [line(71n, "1"), line(72n, "")];
    expect(missingParts({ ...filled, lines, allLines: lines })).toEqual(["quantity"]);
  });

  it("names the bundles when none was added", () => {
    expect(missingParts({ ...filled, contents: "bundles", lines: [], allLines: [] })).toEqual(["bundles"]);
  });

  it("leaves an unfilled slot to its own line under the button", () => {
    const bundle = { key: "b1" } as unknown as BundleDraft;
    expect(missingParts({ ...filled, contents: "bundles", lines: [], bundles: [bundle], allLines: [], slotsUnfilled: 2 })).toEqual(
      [],
    );
  });

  it("names the quantity of a bundle that can hold nothing, which no slot line speaks for", () => {
    const bundle = { key: "b1" } as unknown as BundleDraft;
    expect(missingParts({ ...filled, contents: "bundles", lines: [], bundles: [bundle], allLines: [], slotsUnfilled: 0 })).toEqual(
      ["quantity"],
    );
  });
});

describe("jumpTargetOf", () => {
  it("sends the goods' three parts to the goods' card, the rest to their own field", () => {
    expect(["products", "bundles", "quantity"].map(jumpTargetOf)).toEqual(["lines", "lines", "lines"]);
    expect(jumpTargetOf("shop")).toBe("shop");
  });
});
