import { spyOn } from "storybook/test";

import { inventoryClient } from "../../api/clients";

// A PRODUCT THE SERVER HAS NO STOCK ROW FOR — for stories (#267). OwnerStockByIds leaves out a product the team holds
// none of, so one that never had a batch — every new product — has no row at all; the stub answers a row for every id it
// is asked about. The read still goes to the stub and only those products' rows are taken out of its answer. A story's
// `beforeEach` returns what this returns, so the client is put back after it.
export function noOwnerStockRowFor(...productIds: bigint[]): () => void {
  const real = inventoryClient.ownerStockByIds.bind(inventoryClient);
  const spy = spyOn(inventoryClient, "ownerStockByIds").mockImplementation(async (request, options) => {
    const res = await real(request, options);
    for (const id of productIds) delete res.items[id.toString()];

    return res;
  });

  return () => spy.mockRestore();
}

/** Where a product stands: its OWNING team, and its units per warehouse id (`{ "11": 4n, "14": 3n }`; `{}` = nowhere). */
export interface Shelf {
  team: bigint;
  at: Record<string, bigint>;
}

/** The named products, by product id. */
export type Shelves = Record<string, Shelf>;

// A PRODUCT ON THE SHELVES OF SEVERAL WAREHOUSES — for stories (#492: the pickers' every-warehouse READY). The fixture
// shelf is one building, Gudang Pusat; here the named products stand where the story says, and the two by-ids stock reads
// answer them as the server does: a warehouse lens reads that building, warehouse 0 EVERY warehouse summed. OwnerStockByIds
// is what the ASKING team owns — the shelf to the product's own team, 0 to any other — and leaves out a product with
// nothing anywhere; DiscoverStockByIds is the owner's shelf whoever asks, zeros included. Every other product, and every
// other figure of a named one (ongoing, cost), still comes from the stub. A story's `beforeEach` returns what this
// returns, so both clients are put back after it.
export function stockAtWarehouses(shelves: Shelves): () => void {
  const unitsOf = (productId: string, warehouseId: bigint) => {
    const at = shelves[productId]?.at ?? {};
    if (warehouseId > 0n) return at[warehouseId.toString()] ?? 0n;

    return Object.values(at).reduce((sum, units) => sum + units, 0n);
  };
  const nowhere = (productId: string) => unitsOf(productId, 0n) === 0n;

  const realOwner = inventoryClient.ownerStockByIds.bind(inventoryClient);
  const owner = spyOn(inventoryClient, "ownerStockByIds").mockImplementation(async (request, options) => {
    const res = await realOwner(request, options);
    const warehouseId = request.filter?.warehouseId ?? 0n;

    for (const id of Object.keys(shelves)) {
      const list = res.items[id];
      if (!list) continue;
      if (warehouseId === 0n && nowhere(id)) {
        delete res.items[id];
        continue;
      }
      for (const it of list.items) {
        const row = it.d.case === "stock" ? it.d.value.mapData[id] : undefined;
        if (row) row.readyQty = request.teamId === shelves[id]!.team ? unitsOf(id, warehouseId) : 0n;
      }
    }

    return res;
  });

  const realDiscover = inventoryClient.discoverStockByIds.bind(inventoryClient);
  const discover = spyOn(inventoryClient, "discoverStockByIds").mockImplementation(async (request, options) => {
    const res = await realDiscover(request, options);

    for (const it of res.items) {
      const id = it.productId.toString();
      if (!(id in shelves)) continue;
      it.readyQty = unitsOf(id, request.warehouseId ?? 0n);
      it.totalReadyQty = unitsOf(id, 0n);
    }

    return res;
  });

  return () => {
    owner.mockRestore();
    discover.mockRestore();
  };
}
