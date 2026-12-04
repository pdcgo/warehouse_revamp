import { describe, expect, it } from "vitest";
import { buildFakeDraft, FALLBACK_REGION, newExternalId, payloadJson, SOURCE, type FakeDraftInput } from "./fakeDraft";

// A seeded dice (mulberry32), so a failure prints the same draft every run.
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOW = new Date(2026, 11, 1, 13, 30, 0);

function input(over: Partial<FakeDraftInput> = {}): FakeDraftInput {
  return {
    teamId: 7n,
    shopId: 12n,
    warehouseId: 3n,
    lineCount: 3,
    minimal: false,
    channelIds: [4n, 9n],
    region: FALLBACK_REGION,
    now: NOW,
    rand: seeded(42),
    ...over,
  };
}

describe("buildFakeDraft", () => {
  it("fills every field a scrape would, within the push's limits", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const d = buildFakeDraft(input({ rand: seeded(seed) }));

      expect(d.source).toBe(SOURCE);
      expect(d.externalId).toMatch(/^DEV-261201-[A-Z0-9]{6}$/);
      expect(d.teamId).toBe(7n);
      expect(d.shopId).toBe(12n);
      expect(d.warehouseId).toBe(3n);
      expect([4n, 9n]).toContain(d.shipmentChannelId);

      // OrderDraftPushRequest's validation: customer_name ≤ 200, customer_phone ≤ 40, buyer_username ≤ 100.
      expect(d.customerName!.length).toBeGreaterThan(0);
      expect(d.customerName!.length).toBeLessThanOrEqual(200);
      expect(d.customerPhone).toMatch(/^08\d{9,10}$/);
      expect(d.buyerUsername!.length).toBeLessThanOrEqual(100);

      // Lines: as many as asked, no title twice, sku ≤ 128 and name ≤ 500 (OrderDraftItem).
      expect(d.items).toHaveLength(3);
      expect(new Set(d.items!.map((i) => i.externalName)).size).toBe(3);
      for (const it of d.items!) {
        expect(it.externalSku!.length).toBeLessThanOrEqual(128);
        expect(it.externalName!.length).toBeLessThanOrEqual(500);
        expect(it.quantity).toBeGreaterThanOrEqual(1);
        expect(it.unitPrice! % 500).toBe(0);
        expect(it.unitPrice).toBeGreaterThanOrEqual(15_000);
      }

      // What the buyer paid is exactly the lines (no shipping on an order).
      const sum = d.items!.reduce((s, i) => s + i.quantity! * i.unitPrice!, 0);
      expect(d.platformTotal).toBe(sum);

      // Ordered before now; the ship-by two days after the order.
      const ordered = Number(d.platformCreatedAtUnix);
      expect(ordered).toBeLessThan(NOW.getTime() / 1000);
      expect(ordered).toBeGreaterThanOrEqual(NOW.getTime() / 1000 - 180 * 60);
      expect(Number(d.platformShipmentDeadlineUnix) - ordered).toBe(2 * 24 * 3600);
    }
  });

  it("writes the address as names only — the codes stay empty (an-address-is-plain-names)", () => {
    const d = buildFakeDraft(input());

    expect(d.address).toMatchObject({
      provinsiName: "Jawa Timur",
      kabupatenName: "Kota Blitar",
      kecamatanName: "Sananwetan",
      desaName: "Sananwetan",
      kodePos: "66137",
    });
    expect(d.address!.addressLine).toMatch(/^Jl\. .+ No\. \d+, RT \d{2}\/RW \d{2}$/);
    expect(d.address!.provinsiCode ?? "").toBe("");
    expect(d.address!.desaCode ?? "").toBe("");
  });

  it("sends only what a push requires when asked for the minimal draft", () => {
    const d = buildFakeDraft(input({ minimal: true }));

    expect(Object.keys(d).sort()).toEqual(["externalId", "shopId", "source", "teamId"]);
  });

  it("keeps the external id it is given — Push again updates the same draft", () => {
    const first = buildFakeDraft(input({ rand: seeded(1) }));
    const again = buildFakeDraft(input({ rand: seeded(2), externalId: String(first.externalId) }));

    expect(again.externalId).toBe(first.externalId);
    expect(again.customerName).not.toBe(first.customerName);
  });

  it("names no courier when there is none to pick", () => {
    expect(buildFakeDraft(input({ channelIds: [] })).shipmentChannelId).toBe(0n);
  });

  it("never makes the same external id twice in a run of pushes", () => {
    const rand = seeded(9);
    const ids = new Set(Array.from({ length: 2000 }, () => newExternalId(NOW, rand)));
    expect(ids.size).toBe(2000);
  });

  it("prints the payload with its uint64 ids as strings", () => {
    const json = JSON.parse(payloadJson(buildFakeDraft(input({ minimal: true }))));
    expect(json).toMatchObject({ teamId: "7", shopId: "12", source: SOURCE });
  });
});
