import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Product } from "../../gen/warehouse/product/v1/product_pb";

// The server's OwnerStockByIds has NO row for a product that never had a batch — a product just created. The order form's
// picker must still read it as 0 ready, never as unknown (an em dash).
const client = vi.hoisted(() => ({
  ownerStockByIds: vi.fn(async (_req: { teamId: bigint; filter: { productIds: bigint[]; warehouseId: bigint } }) => ({
    items: {} as Record<string, unknown>,
  })),
  stockAvailability: vi.fn(async (_req: unknown) => ({ items: [] as unknown[] })),
  discoverStockByIds: vi.fn(async (_req: { teamId: bigint; productIds: bigint[]; warehouseId: bigint }) => ({
    items: [] as { productId: bigint; readyQty: bigint }[],
  })),
}));

vi.mock("../../api/clients", () => ({ inventoryClient: client }));

const { catalogueBadges } = await import("./pickerBadges");

beforeEach(() => {
  client.ownerStockByIds.mockClear();
  client.stockAvailability.mockClear();
  client.discoverStockByIds.mockClear();
});

/** OwnerStockByIds' map shape for one product's figures (features/products/adapt.ts `ownerStockFromByIds`). */
function ownerRow(id: bigint, readyQty: bigint, ongoingQty: bigint) {
  const key = id.toString();

  return [key, { items: [{ d: { case: "stock", value: { mapData: { [key]: { readyQty, ongoingQty } } } } }] }] as const;
}

const product = (id: bigint, code: string) => ({ id, teamId: 11n, productCode: code, name: code }) as Product;

describe("catalogue 2 — selling:owner creates ABC-SHOE-42 (no stock yet)", () => {
  it("can be chosen for an order, shown with stock 0: the picker's ready reads 0 for a product with no shelf row", async () => {
    const shoe = { id: 9_196_042n, teamId: 11n, productCode: "ABC-SHOE-42", name: "Shoe 42" } as Product;

    const badges = await catalogueBadges({ scopeTeamId: 11n, stockWarehouseId: 21n, readyLens: "owned" })([shoe]);

    expect(badges.ready?.get(shoe.id.toString())).toBe(0n);
    expect(badges.ongoing?.get(shoe.id.toString())).toBe(0n);
  });
});

// NO WAREHOUSE PICKED — READY is every warehouse together, never unknown (owner, 2026-12-01: acceptance
// product/bundle.md and inventory/restock.md § ready stock). One read per page whatever the lens, never one per product.
describe("ready stock with no warehouse picked", () => {
  const p1 = product(9_492_001n, "P1"); // in stock at Warehouse 1 (4) and Warehouse 2 (3)
  const p2 = product(9_492_002n, "P2"); // in stock at no warehouse

  it("owned (the restock form): what the team owns at every warehouse, from the one every-warehouse read", async () => {
    client.ownerStockByIds.mockImplementationOnce(async () => ({ items: Object.fromEntries([ownerRow(p1.id, 7n, 2n)]) }));

    const badges = await catalogueBadges({ scopeTeamId: 11n, readyLens: "owned" })([p1, p2]);

    expect(badges.ready?.get(p1.id.toString())).toBe(7n);
    // Absent from the answer = none, not unknown — we named the id.
    expect(badges.ready?.get(p2.id.toString())).toBe(0n);
    expect(badges.ongoing?.get(p1.id.toString())).toBe(2n);

    // ONE call for the page — the ongoing read at warehouse 0, which already carries READY.
    expect(client.ownerStockByIds).toHaveBeenCalledTimes(1);
    expect(client.ownerStockByIds.mock.calls[0]![0].filter).toEqual({ productIds: [p1.id, p2.id], warehouseId: 0n });
    expect(client.discoverStockByIds).not.toHaveBeenCalled();
    expect(client.stockAvailability).not.toHaveBeenCalled();
  });

  it("available (the bundle form): every warehouse's shelf summed, another team's product included", async () => {
    const p3 = { ...product(9_492_003n, "P3"), teamId: 12n } as Product; // Selling 2's, on the shelf at Warehouse 1
    client.discoverStockByIds.mockImplementationOnce(async () => ({
      items: [
        { productId: p1.id, readyQty: 7n },
        { productId: p2.id, readyQty: 0n },
        { productId: p3.id, readyQty: 5n },
      ],
    }));

    const badges = await catalogueBadges({ scopeTeamId: 11n, readyLens: "available" })([p1, p2, p3]);

    expect(badges.ready?.get(p1.id.toString())).toBe(7n);
    expect(badges.ready?.get(p2.id.toString())).toBe(0n);
    expect(badges.ready?.get(p3.id.toString())).toBe(5n);

    // ONE DiscoverStockByIds for the page's ids at warehouse 0 (every warehouse), plus the ongoing read.
    expect(client.discoverStockByIds).toHaveBeenCalledTimes(1);
    expect(client.discoverStockByIds.mock.calls[0]![0]).toEqual({
      teamId: 11n,
      productIds: [p1.id, p2.id, p3.id],
      warehouseId: 0n,
    });
    expect(client.ownerStockByIds).toHaveBeenCalledTimes(1);
    expect(client.stockAvailability).not.toHaveBeenCalled();
  });

  it("a failed every-warehouse read reads unknown, never a made-up 0", async () => {
    client.discoverStockByIds.mockImplementationOnce(async () => {
      throw new Error("denied");
    });

    const badges = await catalogueBadges({ scopeTeamId: 11n, readyLens: "available" })([p1]);

    expect(badges.ready).toBeUndefined();
  });

  it("a picked warehouse still reads that warehouse alone", async () => {
    client.ownerStockByIds.mockImplementation(async (req) => ({
      items: Object.fromEntries([ownerRow(p1.id, req.filter.warehouseId === 21n ? 4n : 7n, 2n)]),
    }));

    const badges = await catalogueBadges({ scopeTeamId: 11n, stockWarehouseId: 21n, readyLens: "owned" })([p1]);
    client.ownerStockByIds.mockImplementation(async () => ({ items: {} }));

    expect(badges.ready?.get(p1.id.toString())).toBe(4n);
    expect(client.discoverStockByIds).not.toHaveBeenCalled();
  });
});
