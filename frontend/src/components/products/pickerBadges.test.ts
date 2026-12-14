import { describe, expect, it, vi } from "vitest";

import type { Product } from "../../gen/warehouse/product/v1/product_pb";

// The server's OwnerStockByIds has NO row for a product that never had a batch — a product just created. The order form's
// picker must still read it as 0 ready, never as unknown (an em dash).
vi.mock("../../api/clients", () => ({
  inventoryClient: {
    ownerStockByIds: vi.fn(async () => ({ items: {} })),
    stockAvailability: vi.fn(async () => ({ items: [] })),
  },
}));

const { catalogueBadges } = await import("./pickerBadges");

describe("catalogue 2 — selling:owner creates ABC-SHOE-42 (no stock yet)", () => {
  it("can be chosen for an order, shown with stock 0: the picker's ready reads 0 for a product with no shelf row", async () => {
    const shoe = { id: 9_196_042n, teamId: 11n, productCode: "ABC-SHOE-42", name: "Shoe 42" } as Product;

    const badges = await catalogueBadges({ scopeTeamId: 11n, stockWarehouseId: 21n, readyLens: "owned" })([shoe]);

    expect(badges.ready?.get(shoe.id.toString())).toBe(0n);
    expect(badges.ongoing?.get(shoe.id.toString())).toBe(0n);
  });
});
