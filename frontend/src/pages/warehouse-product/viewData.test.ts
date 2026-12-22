import { describe, expect, it } from "vitest";

import { type WarehouseProductReads, warehouseProductViewData } from "./viewData";

// THE WAREHOUSE'S PRODUCT PAGE IS FED BY THE READS IT ALREADY MADE (#446, the-warehouse-product-pages-take-the-selling-
// shape) — these pin the merges the sections rest on: a rack's dates matched BY RACK, the unplaced pile kept as a rack of
// its own, a batch's Damaged = broken + lost, the stock value and the last count as the SERVER's figures.

const NOW = 1_800_000_000n;
const DAY = 86_400n;

function reads(over: Partial<WarehouseProductReads> = {}): WarehouseProductReads {
  return {
    product: {
      id: 74n,
      teamId: 12n,
      name: "Beras Pandan Wangi 5kg",
      productCode: "SKU-BERAS-5K",
      archived: false,
      defaultImageUrl: "",
      defaultImageThumbnailUrl: "",
    },
    ownerName: "Toko Melati",
    places: [],
    placementDates: [],
    rackCodes: new Map(),
    layers: [],
    layersTotal: undefined,
    batches: [],
    summary: undefined,
    lastOpnameAt: null,
    incoming: [],
    lastOrders: [],
    restocks: [],
    history: [],
    placementHistory: [],
    actorNames: new Map(),
    tags: [],
    ...over,
  };
}

describe("warehouseProductViewData — Rak", () => {
  it("matches each rack's dates BY RACK, whatever order PlacementList answers in", () => {
    const data = warehouseProductViewData(
      reads({
        places: [
          { rackId: 41n, rackCode: "A-01-1", onHand: 5n },
          { rackId: 43n, rackCode: "B-02-1", onHand: 2n },
        ],
        placementDates: [
          { rackId: 43n, lastOutUnix: 0n, lastInUnix: NOW - 5n * DAY, lastOpnameUnix: NOW - 30n * DAY },
          { rackId: 41n, lastOutUnix: NOW - DAY, lastInUnix: NOW - 10n * DAY, lastOpnameUnix: NOW - 3n * DAY },
        ],
      }),
    );

    expect(data.racks.map((r) => [r.rackId, r.code, r.onHand, r.lastOutUnix, r.lastInUnix, r.lastOpnameUnix])).toEqual([
      [41n, "A-01-1", 5n, NOW - DAY, NOW - 10n * DAY, NOW - 3n * DAY],
      [43n, "B-02-1", 2n, 0n, NOW - 5n * DAY, NOW - 30n * DAY],
    ]);
  });

  it("keeps the unplaced pile as rack 0, with no code (the page names it in words) and its own dates", () => {
    const data = warehouseProductViewData(
      reads({
        places: [
          { rackId: 0n, rackCode: "", onHand: 1n },
          { rackId: 41n, rackCode: "A-01-1", onHand: 5n },
        ],
        placementDates: [{ rackId: 0n, lastOutUnix: 0n, lastInUnix: NOW - DAY, lastOpnameUnix: 0n }],
      }),
    );

    expect(data.racks[0]).toEqual({ rackId: 0n, code: "", name: "", onHand: 1n, lastOutUnix: 0n, lastInUnix: NOW - DAY, lastOpnameUnix: 0n });
    // A rack PlacementList did not date reads never, not another rack's dates.
    expect(data.racks[1]).toMatchObject({ rackId: 41n, lastOutUnix: 0n, lastInUnix: 0n, lastOpnameUnix: 0n });
  });

  it("passes the warehouse's rack codes on, for a ledger row on a rack the product has left", () => {
    const codes = new Map([["42", "A-01-2"]]);

    expect(warehouseProductViewData(reads({ rackCodes: codes })).rackCodes.get("42")).toBe("A-01-2");
  });

  it("names each rack from the page's RackList answer — the pill's name beside its code; none for the pile", () => {
    const data = warehouseProductViewData(
      reads({
        places: [
          { rackId: 7n, rackCode: "A-01-1", onHand: 4n },
          { rackId: 9n, rackCode: "B-02-3", onHand: 2n },
          { rackId: 0n, rackCode: "", onHand: 1n },
        ],
        rackNames: new Map([
          ["7", "Aisle A bawah"],
          ["0", "never a pile's name"],
        ]),
      }),
    );

    expect(data.racks.map((r) => r.name)).toEqual(["Aisle A bawah", "", ""]);
  });
});

describe("warehouseProductViewData — Batch", () => {
  it("reads Damaged as broken + lost", () => {
    const data = warehouseProductViewData(
      reads({
        batches: [
          {
            id: 9n,
            deliveryId: 1009n,
            receiptNo: "SPX-0912233",
            arrived: 10n,
            broken: 2n,
            lost: 1n,
            used: 1n,
            ready: 6n,
            lineCost: 55_000,
            costKnown: true,
            expiresOnUnix: 0n,
          },
        ],
      }),
    );

    expect(data.batches[0]).toMatchObject({ id: 9n, deliveryId: 1009n, arrived: 10n, damaged: 3n, used: 1n, ready: 6n });
  });
});

describe("warehouseProductViewData — the figures' server numbers", () => {
  const layers = [
    { unitCost: 10_000, costKnown: true, onHand: 5n, amount: 50_000 },
    { unitCost: 11_000, costKnown: true, onHand: 3n, amount: 33_000 },
  ];

  it("reads the stock value from ProductStockSummary — never the loaded layers re-added", () => {
    const data = warehouseProductViewData(
      reads({ layers, layersTotal: 83_000, summary: { readyValue: 83_000.4, lastCountedUnix: 0n } }),
    );

    expect(data.stockValue).toBe(83_000.4);
  });

  it("reads CostLayerList's total while the summary has not come, and nothing while neither has", () => {
    expect(warehouseProductViewData(reads({ layers, layersTotal: 83_000 })).stockValue).toBe(83_000);
    expect(warehouseProductViewData(reads()).stockValue).toBeNull();
  });

  it("reads the last count from ProductStockSummary, else the stock read's last stock-take, else never", () => {
    const at = "2027-01-15T10:00:00Z";
    const atUnix = BigInt(Date.parse(at) / 1000);

    expect(
      warehouseProductViewData(reads({ summary: { readyValue: 0, lastCountedUnix: NOW }, lastOpnameAt: at })).lastCountedUnix,
    ).toBe(NOW);
    // The summary's 0 is its answer (never counted) — not a gap for the ledger's row to fill.
    expect(
      warehouseProductViewData(reads({ summary: { readyValue: 0, lastCountedUnix: 0n }, lastOpnameAt: at })).lastCountedUnix,
    ).toBe(0n);
    expect(warehouseProductViewData(reads({ lastOpnameAt: at })).lastCountedUnix).toBe(atUnix);
    expect(warehouseProductViewData(reads()).lastCountedUnix).toBe(0n);
  });
});

describe("warehouseProductViewData — Info and the header", () => {
  it("sums only THIS product's lines on the restocks still on their way", () => {
    const data = warehouseProductViewData(
      reads({
        incoming: [
          { items: [{ productId: 74n, count: 10n }, { productId: 72n, count: 99n }] },
          { items: [{ productId: 74n, count: 2n }] },
        ],
      }),
    );

    expect(data.incoming).toBe(12n);
  });

  it("names the newest order and the newest fulfilled restock, each with its day — the restock's accept", () => {
    const data = warehouseProductViewData(
      reads({
        lastOrders: [{ id: 106n, createdAtUnix: NOW - DAY }, { id: 105n, createdAtUnix: NOW - 2n * DAY }],
        restocks: [{ id: 1009n, createdAtUnix: NOW - 12n * DAY, acceptedAtUnix: NOW - 10n * DAY }],
      }),
    );

    expect(data.lastOrder).toEqual({ id: 106n, unix: NOW - DAY });
    expect(data.lastRestock).toEqual({ id: 1009n, unix: NOW - 10n * DAY });
    expect(warehouseProductViewData(reads()).lastOrder).toBeNull();
    expect(warehouseProductViewData(reads()).lastRestock).toBeNull();
  });

  it("names the owner as the product's team, and none when its name could not be read", () => {
    expect(warehouseProductViewData(reads()).owner).toEqual({ id: 12n, name: "Toko Melati", imageUrl: "" });
    expect(warehouseProductViewData(reads({ ownerName: "" })).owner).toBeNull();
  });

  it("shows the product's own picture — the full one, else its thumbnail", () => {
    const product = reads().product;

    expect(
      warehouseProductViewData(reads({ product: { ...product, defaultImageUrl: "full.jpg", defaultImageThumbnailUrl: "t.jpg" } }))
        .product.imageUrl,
    ).toBe("full.jpg");
    expect(
      warehouseProductViewData(reads({ product: { ...product, defaultImageThumbnailUrl: "t.jpg" } })).product.imageUrl,
    ).toBe("t.jpg");
  });
});
