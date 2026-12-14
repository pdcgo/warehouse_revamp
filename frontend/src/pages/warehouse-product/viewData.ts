// WHAT THE WAREHOUSE'S PRODUCT PAGE SHOWS, FROM THE READS IT ALREADY MAKES (#446 — the-warehouse-product-pages-take-the-
// selling-shape: the six tabs became one page of sections, fed by the same reads; no read and no RPC were added for it).
//
// ONE pure function, so the merge the sections rest on is pinned in one place (viewData.test.ts) and the page only wires:
//   - Rak     = ProductPlaces (where it sits now, the unplaced pile as rack 0) with PlacementList's dates matched BY RACK;
//   - the stock value = the SERVER's figure — ProductStockSummary's `readyValue` (the list's *Nilai stok* rule, the old
//               Info tab's *Nilai siap*), else CostLayerList's `totalValue` (the old Harga tab's total) while the summary
//               has not come — never the loaded layers re-added here;
//   - Batch   = BatchList's rows, Damaged = broken + lost (#218 split the bucket; the column keeps the total);
//   - last counted = ProductStockSummary's `lastCountedUnix` (the list's *Terakhir dihitung* rule: a recount or a finished
//               stock count), else — while the summary has not come — the stock read's last ADJUST movement.
import type { MovementRow } from "../../features/inventory/MovementTable";
import type { ProductTag } from "../../features/products/tags/productTags";
import type { RackLine, WarehouseProductData } from "./components/WarehouseProductView";

/** The page's reads, as they arrive — each field only what the page reads of it. */
export interface WarehouseProductReads {
  /** ProductByIds — the catalogue entry, its picture on the same row. */
  product: {
    id: bigint;
    teamId: bigint;
    name: string;
    productCode: string;
    archived: boolean;
    defaultImageUrl: string;
    defaultImageThumbnailUrl: string;
  };
  /** The owning team's name (TeamByIds) — "" when it could not be read. */
  ownerName: string;
  /** ProductPlaces — the racks holding it now; rack 0 is the unplaced pile. */
  places: { rackId: bigint; rackCode: string; onHand: bigint }[];
  /** PlacementList — each rack's last out, in and count (unix; 0 = never). */
  placementDates: { rackId: bigint; lastOutUnix: bigint; lastInUnix: bigint; lastOpnameUnix: bigint }[];
  /** The warehouse's rack codes by id (RackList) — racks the product has LEFT too, for the ledgers' Place column. */
  rackCodes: Map<string, string>;
  /** The same RackList answer's names by id — a Rak pill's name beside its code ("" or absent = the code alone). */
  rackNames?: Map<string, string>;
  /** CostLayerList's layers, and its total — `undefined` while it has not answered. */
  layers: { unitCost: number; costKnown: boolean; onHand: bigint; amount: number }[];
  layersTotal: number | undefined;
  /** BatchList for the product. */
  batches: {
    id: bigint;
    deliveryId: bigint;
    receiptNo: string;
    arrived: bigint;
    broken: bigint;
    lost: bigint;
    used: bigint;
    ready: bigint;
    lineCost: number;
    costKnown: boolean;
    expiresOnUnix: bigint;
  }[];
  /** ProductStockSummary — `undefined` while it has not answered (or failed). */
  summary: { readyValue: number; lastCountedUnix: bigint } | undefined;
  /** The stock read's last stock-take (its newest ADJUST movement's RFC3339 time) — null when it has none. */
  lastOpnameAt: string | null;
  /** The activity read: the restocks still on their way, the last orders, the fulfilled restocks — newest first. */
  incoming: { items: { productId: bigint; count: bigint }[] }[];
  lastOrders: { id: bigint; createdAtUnix: bigint }[];
  restocks: { id: bigint; createdAtUnix: bigint; acceptedAtUnix: bigint }[];
  /** The stock read's two ledgers and the people in them. */
  history: MovementRow[];
  placementHistory: MovementRow[];
  actorNames: Map<string, string>;
  /** ProductTagsByIds — read-only here. */
  tags: ProductTag[];
}

/** RFC3339 → unix seconds; 0 when it does not parse. */
function unixOf(rfc3339: string): bigint {
  const ms = Date.parse(rfc3339);

  return Number.isNaN(ms) ? 0n : BigInt(Math.floor(ms / 1000));
}

export function warehouseProductViewData(reads: WarehouseProductReads): WarehouseProductData {
  const { product } = reads;

  // Each rack's dates by rack — PlacementList answers per rack, ProductPlaces the code and the units now.
  const datesByRack = new Map(reads.placementDates.map((d) => [d.rackId.toString(), d]));
  const racks: RackLine[] = reads.places.map((p) => {
    const dates = datesByRack.get(p.rackId.toString());

    return {
      rackId: p.rackId,
      // The unplaced pile has no code: the page names it in words (#135).
      code: p.rackId === 0n ? "" : p.rackCode,
      // Its name from the page's RackList answer, read beside the codes (a-rack-is-a-pill-with-the-rack-icon).
      name: p.rackId === 0n ? "" : (reads.rackNames?.get(p.rackId.toString()) ?? ""),
      onHand: p.onHand,
      lastOutUnix: dates?.lastOutUnix ?? 0n,
      lastInUnix: dates?.lastInUnix ?? 0n,
      lastOpnameUnix: dates?.lastOpnameUnix ?? 0n,
    };
  });

  const lastOrder = reads.lastOrders[0];
  const lastRestock = reads.restocks[0];

  return {
    product: {
      id: product.id,
      name: product.name,
      productCode: product.productCode,
      // The full picture when it has one (it opens big), else its thumbnail.
      imageUrl: product.defaultImageUrl || product.defaultImageThumbnailUrl,
      archived: product.archived,
    },
    // The owning team's picture rides no read the page makes.
    owner: reads.ownerName ? { id: product.teamId, name: reads.ownerName, imageUrl: "" } : null,
    tags: reads.tags,
    racks,
    rackCodes: reads.rackCodes,
    rackNames: reads.rackNames,
    layers: reads.layers.map((l) => ({ unitCost: l.unitCost, costKnown: l.costKnown, onHand: l.onHand, amount: l.amount })),
    stockValue: reads.summary?.readyValue ?? reads.layersTotal ?? null,
    batches: reads.batches.map((b) => ({
      id: b.id,
      deliveryId: b.deliveryId,
      receiptNo: b.receiptNo,
      arrived: b.arrived,
      damaged: b.broken + b.lost,
      used: b.used,
      ready: b.ready,
      lineCost: b.lineCost,
      costKnown: b.costKnown,
      expiresOnUnix: b.expiresOnUnix,
    })),
    lastCountedUnix: reads.summary
      ? reads.summary.lastCountedUnix
      : reads.lastOpnameAt
        ? unixOf(reads.lastOpnameAt)
        : 0n,
    // Units on their way here — this product's lines on the restocks still ongoing.
    incoming: reads.incoming.reduce(
      (sum, r) => sum + r.items.filter((i) => i.productId === product.id).reduce((q, i) => q + i.count, 0n),
      0n,
    ),
    lastOrder: lastOrder ? { id: lastOrder.id, unix: lastOrder.createdAtUnix } : null,
    // A fulfilled restock's day is its accept — when it became this warehouse's batch.
    lastRestock: lastRestock
      ? { id: lastRestock.id, unix: lastRestock.acceptedAtUnix > 0n ? lastRestock.acceptedAtUnix : lastRestock.createdAtUnix }
      : null,
    history: reads.history,
    placementHistory: reads.placementHistory,
    actorNames: reads.actorNames,
  };
}
