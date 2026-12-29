import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { personName } from "../../lib/users";
import {
  inventoryClient,
  orderClient,
  productClient,
  rackClient,
  restockClient,
  supplierClient,
  teamClient,
  userClient,
} from "../../api/clients";
import { create } from "@bufbuild/protobuf";
import { key, listQuery } from "../../api/queryClient";
import { productByIdsRowData, productsFromByIds } from "../products/adapt";
import { ownerNames } from "../products/queries";
import { teamByIdsRowData, teamsByIds } from "../teams/adapt";
import { supplierByIdsRowData, suppliersFromByIds } from "../suppliers/adapt";
import { publicUsersByIds, userByIdsRowData } from "../users/adapt";
import { orderListRowData, ordersFromList } from "../orders/adapt";
import { restocksFromList, restockListRowData } from "../restock/adapt";
import { racksFromList, rackListRowData } from "../racks/adapt";
import {
  batchesFromList,
  batchListRowData,
  batchPlacementRowData,
  costLayerRowData,
  layersFromList,
  movementsFromList,
  placementListRowData,
  placementsFromList,
  productPlacesFlat,
  productPlacesRowData,
  shelvesFromList,
  stockCostLines,
  stockCostRowData,
  stockHistoryRowData,
  warehouseStockFromList,
  warehouseStockListRowData,
} from "./adapt";
import type {
  ProductPlace,
  StockBatch,
} from "../../gen/warehouse/inventory/v1/inventory_pb";
import { MovementKind } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { type Product, ProductSchema } from "../../gen/warehouse/product/v1/product_pb";
import { WarehouseStockListDataType } from "../../gen/warehouse/inventory/v1/inventory_pb";
import type { Team } from "../../gen/warehouse/team/v1/team_pb";
import type { Costs } from "../orders/lines";
import { useDebounced } from "../../lib/useDebounced";
import { priceChangeOf, withCorrections } from "./priceChange";
import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";

// The inventory screens' reads (#176).

/** One row of the Stock screen, ready to draw: the product (as the Adjust and Move dialogs take it), its owner's name, and its units here. */
export interface StockScreenRow {
  /** The product — its picture on it (`defaultImageUrl` / `defaultImageThumbnailUrl`, "" when none). */
  product: Product;
  /** The selling team that owns it — "" when the name could not be read; the row keeps its code. */
  ownerName: string;
  /** Its seller archived it; units of it may still sit here, so it stays listed, labelled. */
  archived: boolean;
  onHand: bigint;
  /** What its units here are worth at their batches' cost, rupiah — Rp 0 at 0 units; every batch carries its price. */
  stockValue: number;
  /** Its newest count here (a recount or a finished stock count), unix seconds — 0n when never counted here. */
  lastCountedUnix: bigint;
}

/** The summary cards' figures — over the WHOLE narrowed list (the term, the tags and the owner), never the page. */
export interface StockScreenTotals {
  /** Products held here or once held — the ones at 0 too (the list's size). */
  products: number;
  /** Of them, the ones at 0 units here now. */
  atZero: number;
  /** Their units on hand here. */
  units: bigint;
  /** What those units are worth at their batches' cost, rupiah. */
  value: number;
}

// THE WAREHOUSE'S PRODUCT LIST (a-warehouses-product-list-is-its-links): one page of every product linked to this
// warehouse — any team's, at 0 or not (one not received yet too), archived ones flagged — each with its units on hand
// here, searched by name or code ON THE SERVER (`q`: "" lists all; the caller sends a term only from its second
// character), by name. ONE read, InventoryService.WarehouseStockList: inventory knows what is linked here and how much is
// on its shelves, product_service names it.
//
// THE SELLING SHAPE rides the same read (the-warehouse-product-pages-take-the-selling-shape, #446): the picture on the
// product slice, each row's stock value and last count (FIGURES), the summary cards' totals over the whole narrowed list
// (TOTALS), and the owner-team filter (`ownerTeamId`, 0n = every team's) narrowing the page, its count and the totals.
//
// It used to be the warehouse TEAM's own catalogue (ProductList scoped to the warehouse) joined to a fixed page of levels —
// always empty for a real warehouse, which owns no products.
//
// The owners are named best-effort through the shared team-name cache (ownerNames, as the warehouse picker does): a name
// is a label, so a failed lookup leaves the column blank rather than the page.
//
// `listQuery`: a page, a term, a filter and a page size refine the same question, so the rows — and the cards — stay up
// behind a RefreshOverlay.
export function useWarehouseStock(args: {
  warehouseId: bigint | undefined;
  q: string;
  page: number;
  pageSize: number;
  /** THE TAG FILTER — held products carrying ANY of these product tags, narrowed on the server (`tag_ids`); empty = any. */
  tagIds?: bigint[];
  /** THE OWNER-TEAM FILTER — held products this selling team owns, narrowed on the server (`owner_team_id`); 0n = any. */
  ownerTeamId?: bigint;
  /**
   * Also how many products wait for this warehouse's reprint of changed codes (`reprintWaiting`) — the warehouse's own
   * Products list's *Cetak ulang kode (N)* (backlog #151), riding on this read rather than a read of its own. The
   * root/admin Inventory asks none.
   */
  withReprint?: boolean;
}) {
  const { warehouseId, q, page, pageSize, tagIds = [], ownerTeamId = 0n, withReprint = false } = args;
  const client = useQueryClient();

  return useQuery({
    ...listQuery,
    queryKey: key.inventory(warehouseId, {
      stock: "held",
      q,
      page,
      pageSize,
      tag: tagIds.map(String).join(","),
      owner: ownerTeamId.toString(),
      reprint: withReprint,
    }),
    enabled: warehouseId !== undefined,
    queryFn: async () => {
      const res = await inventoryClient.warehouseStockList({
        warehouseId: warehouseId!,
        filter: { q, tagIds, ownerTeamId },
        dataRequest: [
          ...warehouseStockListRowData(),
          WarehouseStockListDataType.TOTALS,
          ...(withReprint ? [WarehouseStockListDataType.REPRINT_WAITING] : []),
        ],
        page: { page, limit: pageSize },
      });

      const held = warehouseStockFromList(res);
      const owners = await ownerNames(client, held.map((row) => row.product.teamId));

      const rows: StockScreenRow[] = held.map(({ product, onHand, stockValue, lastCountedUnix }) => ({
        product: create(ProductSchema, {
          id: product.id,
          teamId: product.teamId,
          productCode: product.productCode,
          name: product.name,
          archived: product.archived,
          // Its tags — every warehouse holding the product sees them (products-have-their-own-tag-list, 🔄 who sees),
          // on the row the list already reads (WarehouseProductSearchItem.tags), never a read per row.
          tags: product.tags,
          // Its picture (#446 🔄, the owner: *"product picture in the list"*) — on the same row, never a ProductByIds.
          defaultImageUrl: product.defaultImageUrl,
          defaultImageThumbnailUrl: product.defaultImageThumbnailUrl,
        }),
        ownerName: owners[product.teamId.toString()] ?? "",
        archived: product.archived,
        onHand,
        stockValue,
        lastCountedUnix,
      }));

      const totals: StockScreenTotals = {
        products: Number(res.totals?.products ?? 0n),
        atZero: Number(res.totals?.atZero ?? 0n),
        units: res.totals?.units ?? 0n,
        value: res.totals?.value ?? 0,
      };

      return { rows, totalItems: Number(res.pageInfo?.totalItems ?? 0n), reprintWaiting: res.reprintWaiting, totals };
    },
  });
}

// ── The warehouse's view of ONE product (#158) ──────────────────────────────────────────────────
//
// TWO queries, not one, and this is the conversion fixing something rather than porting it.
//
// The old loader carried this note above its second block: "Fetched after the block above rather
// than inside it: they are the lower half of the page, and a failure here should not cost the stock
// figures at the top." The intent is right and the code did not achieve it — both blocks shared one
// try/catch, so an order-history failure set the page error and blanked the figures it meant to
// protect. Two queries is what that comment actually asks for: the stock half renders whether or not
// the activity half succeeds.

// The top of the page: what this product IS, where it sits, what it cost, and its stock ledger.
export function useWarehouseProduct(args: {
  warehouseId: bigint | undefined;
  productId: bigint;
  adjustKind: number;
  // Placement History's kinds — the put-aways and the moves (PLACEMENT_KINDS), asked in ONE read (#158).
  placementKinds: number[];
}) {
  const { warehouseId, productId, adjustKind, placementKinds } = args;

  return useQuery({
    queryKey: key.inventory(warehouseId, { productId: productId.toString() }),
    enabled: warehouseId !== undefined && productId > 0n,
    queryFn: async () => {
      // EVERY READ STARTS AS SOON AS ITS OWN INPUT IS KNOWN (#134, the-speed-audits-old-findings-are-fixed-smallest-first)
      // — the product's own reads and the rack registry need only the address, so they go out together; the owner's
      // name waits for the product alone, the people for the ledger alone. They were one after another: the speed audit
      // measured ProductByIds → StockHistory → TeamByIds → RackList → UserByIDs, five round trips where two are needed.
      // Still ONE answer, committed together, so the page draws as before.
      //
      // A warehouse may read a product it does not own BY ID (#138's rule): a person standing at a
      // shelf must be able to read the label on the box sitting on it.
      const productRead = productClient
        .productByIds({
          teamId: warehouseId!,
          filter: { ids: [productId] },
          dataRequest: productByIdsRowData(),
        })
        .then((found) => productsFromByIds(found)[0] ?? null);

      // Who owns the catalogue entry — a warehouse holds other teams' products (#142). Best-effort:
      // an unknown or soft-deleted id is OMITTED from the map, so this is a presence check rather
      // than a blind index, and a deleted owning team leaves the badge off rather than showing blank.
      const ownerRead = productRead.then(async (product) => {
        if (!product || product.teamId <= 0n) return "";
        try {
          const teams = teamsByIds(
            await teamClient.teamByIds({
              filter: { ids: [product.teamId] },
              dataRequest: teamByIdsRowData(),
            }),
          );
          return teams[product.teamId.toString()]?.name ?? "";
        } catch {
          return "";
        }
      });

      // The two history tabs' ledgers — the people who made them are named once both are in. Placement History is the
      // put-aways AND the moves between racks (docs/acceptances/inventory/transaction.md given 6: *"a row: received onto
      // rack A, +10, with who and when"*), as the rack page's placement lens reads them — ONE request with both kinds
      // (StockHistoryFilter.kinds, #158), never the pick.
      const ledgerRead = Promise.all([
        inventoryClient.stockHistory({
          warehouseId: warehouseId!,
          filter: { productId },
          dataRequest: stockHistoryRowData(),
          page: { page: 1, limit: 50 },
        }),
        inventoryClient.stockHistory({
          warehouseId: warehouseId!,
          filter: { productId, kinds: placementKinds },
          dataRequest: stockHistoryRowData(),
          page: { page: 1, limit: 50 },
        }),
      ]).then(([historyRes, placementRes]) => ({
        // The map response, rebuilt into ordered rows once, then read below.
        historyRows: movementsFromList(historyRes),
        placementRows: movementsFromList(placementRes),
      }));

      // The two history tabs show a "By" and a rack CODE per event (#209): the actor's name from user_service, once the
      // ledger is in hand, and the rack code from the warehouse's rack registry (which covers shelves the product has
      // since LEFT, unlike `places`) — that one needs no ledger. Both are best-effort — an unknown id falls back to "#id",
      // never a blank.
      const actorsRead = ledgerRead.then(async ({ historyRows, placementRows }) => {
        const actorNames = new Map<string, string>();
        // The people themselves too: a price correction's own lines name who corrected it (priceChangeOf).
        const people = new Map<string, PublicUser>();
        const events = [...historyRows, ...placementRows];
        const actorIds = [...new Set(events.map((m) => m.actorUserId).filter((id) => id > 0n))];
        if (actorIds.length > 0) {
          try {
            const users = publicUsersByIds(await userClient.userByIDs({ filter: { ids: actorIds }, dataRequest: userByIdsRowData() }));
            for (const [id, u] of Object.entries(users)) {
              actorNames.set(id, personName(u));
              people.set(id, u);
            }
          } catch {
            // leave the map empty — the By column falls back to "#id".
          }
        }
        return { actorNames, people };
      });

      const racksRead = (async () => {
        const rackCodes = new Map<string, string>();
        // Each rack's NAME from the same answer (#446 — the product page's Rak pills read code and name,
        // a-rack-is-a-pill-with-the-rack-icon); no read is added for it.
        const rackNames = new Map<string, string>();
        try {
          const racks = await rackClient.rackList({
            teamId: warehouseId!,
            dataRequest: rackListRowData(),
            page: { page: 1, limit: 200 },
          });
          for (const r of racksFromList(racks.items, racks.ids)) {
            rackCodes.set(r.id.toString(), r.code);
            rackNames.set(r.id.toString(), r.name);
          }
        } catch {
          // leave the maps empty — the Place column falls back to "#id", a pill to its code alone.
        }
        return { rackCodes, rackNames };
      })();

      const [product, ownerName, placesRes, costRes, opnameRes, { historyRows, placementRows }, { actorNames, people }, { rackCodes, rackNames }] =
        await Promise.all([
          productRead,
          ownerRead,
          inventoryClient.productPlaces({
            warehouseId: warehouseId!,
            filter: { ids: [productId] },
            dataRequest: productPlacesRowData(),
          }),
          inventoryClient.stockCost({
            teamId: warehouseId!,
            filter: { warehouseId: warehouseId!, ids: [productId] },
            dataRequest: stockCostRowData(),
          }),
          // The LAST stock-take. Filtered server-side (#158) — page one of an unfiltered ledger would
          // report "never counted" the moment the last one scrolled off it.
          inventoryClient.stockHistory({
            warehouseId: warehouseId!,
            filter: { productId, kind: adjustKind },
            dataRequest: stockHistoryRowData(),
            page: { page: 1, limit: 1 },
          }),
          ledgerRead,
          actorsRead,
          racksRead,
        ]);

      const opnameRows = movementsFromList(opnameRes);

      // ABSENT means the cost is UNKNOWN, not zero (#74). A valuation computed over an unknown cost
      // would read as "these goods are worth nothing", which is a different claim entirely.
      const cost = stockCostLines(costRes)[0];

      // A PRICE CORRECTION on Stock History reads as one — *Price corrected · from → to*, why and who (#143,
      // docs/acceptances/inventory/transaction.md given 4: *"each shown with its own kind: … price corrected"*), as the
      // batch's own history says it (the-correct-price-prototype-is-accepted). Its person is among the ledger's, named
      // by the one read above — no read is added.
      const history = historyRows.map((m) => {
        const priceChange = priceChangeOf(m, people);
        return priceChange ? { ...m, priceChange } : m;
      });

      return {
        product,
        ownerName,
        places: productPlacesFlat(placesRes),
        unitCost: cost?.unitCost ?? 0,
        costKnown: cost !== undefined,
        lastOpname: opnameRows[0] ?? null,
        history,
        placementHistory: placementRows,
        rackCodes,
        rackNames,
        actorNames,
      };
    },
  });
}

// The lower half: what has been sold, delivered, and is still on its way. Its own query, so its
// failure costs only itself.
export function useWarehouseProductActivity(args: {
  warehouseId: bigint | undefined;
  productId: bigint;
  fulfilledStatus: number;
  pendingStatus: number;
}) {
  const { warehouseId, productId, fulfilledStatus, pendingStatus } = args;

  return useQuery({
    queryKey: key.inventory(warehouseId, { productId: productId.toString(), activity: true }),
    enabled: warehouseId !== undefined && productId > 0n,
    queryFn: async () => {
      const [orderRes, restockRes, incomingRes] = await Promise.all([
        orderClient.orderList({
          teamId: warehouseId!,
          filter: { productId },
          dataRequest: orderListRowData(),
          page: { page: 1, limit: 5 },
        }),
        // Fulfilled deliveries — the BATCHES (owner, 2026-07-21: a batch is a delivery).
        restockClient.restockRequestList({
          teamId: warehouseId!,
          filter: { productId, status: fulfilledStatus },
          dataRequest: restockListRowData(),
          page: { page: 1, limit: 20 },
        }),
        // Still on its way — D's "ongoing restock".
        restockClient.restockRequestList({
          teamId: warehouseId!,
          filter: { productId, status: pendingStatus },
          dataRequest: restockListRowData(),
          page: { page: 1, limit: 20 },
        }),
      ]);

      return {
        lastOrders: ordersFromList(orderRes.items, orderRes.ids),
        restocks: restocksFromList(restockRes.items, restockRes.ids),
        incoming: restocksFromList(incomingRes.items, incomingRes.ids),
      };
    },
  });
}

// Where a set of products already live in this warehouse (#156) — so a put-away adds to the existing
// pile rather than starting a second one in another aisle.
export function useProductPlaces(args: { warehouseId: bigint | undefined; productIds: bigint[] }) {
  const { warehouseId, productIds } = args;

  return useQuery({
    // The ids are part of the question, so they are part of the key — sorted, because the same set
    // arriving in a different order is the same question and must not be a second cache entry.
    queryKey: key.inventory(warehouseId, {
      places: productIds.map((id) => id.toString()).sort(),
    }),
    enabled: warehouseId !== undefined && productIds.length > 0,
    queryFn: async () => {
      const found = await inventoryClient.productPlaces({
        warehouseId: warehouseId!,
        filter: { ids: productIds },
        dataRequest: productPlacesRowData(),
      });

      return productPlacesFlat(found);
    },
  });
}

// How many of each product a pick from THIS warehouse would find right now — what the transfer form
// shows beside each line. (The order form and the draft page read `useStockTakeQuote` below instead: one
// answer for the stock AND the cost of what the take would draw, an-order-is-costed-at-what-leaves-the-shelf.)
//
// ⚠ `StockAvailability`, deliberately NOT `OwnerStockByIds`. The owner figure derives ownership from
// the restock a unit arrived on, so stock that reached a shelf any other way (a direct receive, an
// adjustment, a transfer) belongs to nobody and reads as 0 — while a pick would take it happily.
// Gating a Create button on that number refuses orders the warehouse can plainly fill. The two answer
// different questions and only one of them is the question this form is asking.
//
// A product with nothing comes back as a ZERO ROW, so `data` is complete for every id asked about.
// UNKNOWN is the query not having answered at all (`data === undefined`) — no warehouse chosen, still
// loading, or it failed — and a caller must never render that as a confident 0.
//
// NOT a `referenceQuery`. This is stock: the app's always-fresh default is the correctness property
// here, not a cost to buy out.
export function useStockAvailability(args: {
  teamId: bigint | undefined;
  warehouseId: bigint;
  productIds: bigint[];
}) {
  const { teamId, warehouseId, productIds } = args;

  // Deduplicated and sorted: the same set of ids in a different order is the same question, and two
  // lines of the same product must not ask about it twice.
  const ids = Array.from(new Set(productIds.filter((id) => id > 0n).map((id) => id.toString()))).sort();

  return useQuery({
    queryKey: key.inventory(teamId, { availability: warehouseId.toString(), ids }),
    // A warehouse is REQUIRED, not optional-with-a-total: stock is held per building, so "how many can
    // we ship" has no answer until somebody says where from. Until then the form shows no figure
    // rather than a total no single warehouse could actually fill.
    enabled: teamId !== undefined && warehouseId > 0n && ids.length > 0,
    queryFn: async () => {
      const res = await inventoryClient.stockAvailability({
        teamId: teamId!,
        warehouseId,
        productIds: ids.map((id) => BigInt(id)),
      });

      return new Map(res.items.map((it) => [it.productId.toString(), it.available]));
    },
  });
}

// What EACH warehouse holds of ONE product — the discover detail's "where can I get it from".
//
// StockAvailability answers for one building, so it is asked once per warehouse: stock is held per
// building, and an order ships from exactly one. The fan-out is bounded by the warehouse list (a
// handful of buildings), never by the catalogue, and the answers arrive together as one entry so the
// table never renders half its rows.
//
// PRESENCE, not ownership — the figure a pick would find. OwnerStockByIds would answer 0 for a product
// the caller does not own, which on the discover detail is every product. An absent answer stays
// undefined (unknown), never 0.
export function useAvailabilityByWarehouse(args: {
  teamId: bigint | undefined;
  productId: bigint;
  warehouseIds: bigint[];
}) {
  const { teamId, productId } = args;
  const warehouses = Array.from(new Set(args.warehouseIds.map((id) => id.toString()))).sort();

  return useQuery({
    queryKey: key.inventory(teamId, { availabilityOf: productId.toString(), warehouses }),
    enabled: teamId !== undefined && productId > 0n && warehouses.length > 0,
    queryFn: async () => {
      const answers = await Promise.all(
        warehouses.map((w) =>
          inventoryClient.stockAvailability({ teamId: teamId!, warehouseId: BigInt(w), productIds: [productId] }),
        ),
      );

      return new Map(
        warehouses.map((w, i) => [w, answers[i]!.items.find((it) => it.productId === productId)?.available]),
      );
    },
  });
}

/** The order form's draw, and the warehouse it was asked of — a previous answer is never another building's. */
export interface TakeQuote {
  warehouseId: bigint;
  costs: Costs;
}

// StockTakeQuote takes at most this many lines; a longer form is asked in pieces, each product in exactly one.
const QUOTE_LINES_MAX = 100;

// How long a quantity must sit still before it is priced. A person typing "12" passes through "1" — one ask, not two.
const QUOTE_SETTLE_MS = 300;

// WHAT THE ORDER ON SCREEN WOULD DRAW, line by line (an-order-is-costed-at-what-leaves-the-shelf): each product's
// cost as the take would draw it — the owner's batches oldest first — the batches behind it, and what the warehouse
// holds for it. The take's own selection, read-only, so the form's line costs, invoice, margin and warehouse fee are
// the figures the order will freeze, unless another order takes the same units first. The shelf's AVERAGE
// (`StockCost`) is never an order's cost any more; it values the stock that stays.
//
// ONE PRODUCT, ONE ASK: the take wants each product once, so lines of the same product (by hand and inside a bundle,
// or two draft rows mapped to it) are asked for as their sum — `lineTotal` then gives each line its share.
//
// KEYED ON THE QUANTITIES, SETTLED FIRST. A changed quantity is a different draw, so it is a different question; it is
// asked once the typing pauses (`useDebounced`, the app's one delay), not per keystroke.
//
// ⚠ NOT `listQuery`, NOT PLAIN: the fee quote's own rule. While a new quantity is being priced the PREVIOUS draw stays
// on screen — the same question asked of a new basis, so the lines do not blank under the person typing — but never
// across warehouses, where the previous figures would be another building's. The caller marks the kept answer busy.
//
// UNKNOWN is not zero: no warehouse, still loading or failed leaves `data` undefined, and a product the answer does
// not name was not asked about yet. Neither is ever drawn as a confident Rp 0.
export function useStockTakeQuote(args: {
  teamId: bigint | undefined;
  warehouseId: bigint;
  lines: { productId: bigint; quantity: string }[];
}) {
  const { teamId, warehouseId } = args;

  const merged = new Map<string, number>();
  for (const line of args.lines) {
    const qty = Number(line.quantity);
    if (line.productId <= 0n || !Number.isInteger(qty) || qty < 1) continue;

    const id = line.productId.toString();
    merged.set(id, (merged.get(id) ?? 0) + qty);
  }

  // The question as a string, sorted: the same lines in another order are the same draw.
  const asked = [...merged.entries()]
    .sort(([a], [b]) => (BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0))
    .map(([id, qty]) => `${id}x${qty}`)
    .join(",");
  const settled = useDebounced(asked, QUOTE_SETTLE_MS);

  return useQuery({
    queryKey: key.inventory(teamId, { takeQuote: warehouseId.toString(), lines: settled }),
    enabled: teamId !== undefined && warehouseId > 0n && settled !== "",
    placeholderData: (previous: TakeQuote | undefined) =>
      previous?.warehouseId === warehouseId ? previous : undefined,
    queryFn: async (): Promise<TakeQuote> => {
      const lines = settled.split(",").map((part) => {
        const [id, qty] = part.split("x");
        return { productId: BigInt(id!), quantity: BigInt(qty!) };
      });

      const pieces: (typeof lines)[] = [];
      for (let i = 0; i < lines.length; i += QUOTE_LINES_MAX) pieces.push(lines.slice(i, i + QUOTE_LINES_MAX));

      const answers = await Promise.all(
        pieces.map((piece) => inventoryClient.stockTakeQuote({ teamId: teamId!, warehouseId, lines: piece })),
      );

      const costs: Costs = new Map();

      for (const item of answers.flatMap((answer) => answer.items)) {
        costs.set(item.productId.toString(), {
          quantity: item.quantity,
          available: item.available,
          total: item.totalCost,
          unitCost: item.unitCost,
          batches: item.batches.map((b) => ({ quantity: b.quantity, unitCost: b.unitCost })),
        });
      }

      return { warehouseId, costs };
    },
  });
}

// The batches (cost layers) of one product at a warehouse (#209/#210) — for the Move/Adjust dialogs'
// batch pickers. Only batches that still hold something; a large first page since a picker needs the
// whole (small) set, not a window.
export function useProductBatches(args: { warehouseId: bigint | undefined; productId: bigint }) {
  const { warehouseId, productId } = args;

  return useQuery({
    queryKey: key.inventory(warehouseId, { batches: productId.toString() }),
    enabled: warehouseId !== undefined && productId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.batchList({
        teamId: warehouseId!,
        filter: { productId },
        dataRequest: batchListRowData(),
        page: { page: 1, limit: 200 },
      });

      // A depleted batch cannot be moved or adjusted, so it is not offered.
      return batchesFromList(res).filter((b) => b.ready > 0n);
    },
  });
}

// The cost layers of one product (#209) — the Prices tab: on-hand grouped by frozen cost. A first
// page large enough for the handful of layers a product accrues.
export function useCostLayers(args: { warehouseId: bigint | undefined; productId: bigint }) {
  const { warehouseId, productId } = args;

  return useQuery({
    queryKey: key.inventory(warehouseId, { costLayers: productId.toString() }),
    enabled: warehouseId !== undefined && productId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.costLayerList({
        teamId: warehouseId!,
        filter: { productId },
        dataRequest: costLayerRowData(),
        page: { page: 1, limit: 100 },
      });
      return { layers: layersFromList(res), totalValue: res.totalValue };
    },
  });
}

// The warehouse-wide batch list (#209/#217) — every stock batch, with search / team / expiry / date-range
// filters and the header stat tiles. Paginated (HARD RULE 9). The owning TEAM per row (#142) is
// resolved client-side: the warehouse holds other teams' goods, and the owner's name lives on the product,
// which is another service's data the list query cannot join. The team FILTER is the server's
// (the-batch-list-filters-by-team): the owner written on the batch, so the pages and the figures narrow together.
export function useWarehouseBatches(args: {
  warehouseId: bigint | undefined;
  search: string;
  supplierId: bigint;
  /** Whose goods — a selling team's id; 0n = every team's. */
  ownerTeamId: bigint;
  expiry: number;
  dateField: number;
  fromUnix: bigint;
  toUnix: bigint;
  page: number;
  pageSize: number;
}) {
  const { warehouseId, search, supplierId, ownerTeamId, expiry, dateField, fromUnix, toUnix, page, pageSize } = args;

  return useQuery({
    // A page turn, a search or a filter REFINES the same list, so the previous rows stay while it refetches (RULE 10).
    ...listQuery,
    queryKey: key.inventory(warehouseId, {
      batchList: "all",
      search,
      supplierId: supplierId.toString(),
      ownerTeamId: ownerTeamId.toString(),
      expiry,
      dateField,
      fromUnix: fromUnix.toString(),
      toUnix: toUnix.toString(),
      page,
      pageSize,
    }),
    enabled: warehouseId !== undefined,
    queryFn: async () => {
      const raw = await inventoryClient.batchList({
        teamId: warehouseId!,
        filter: { search, supplierId, ownerTeamId, expiry, dateField, fromUnix, toUnix },
        dataRequest: batchListRowData(),
        page: { page, limit: pageSize },
      });
      // Normalise to the shape the page reads (rows + header stats), so the screen is unchanged.
      const res = {
        batches: batchesFromList(raw),
        pageInfo: raw.pageInfo,
        readyValueTotal: raw.readyValueTotal,
        expiringSoonCount: raw.expiringSoonCount,
      };

      // Resolve the owning team NAME for each row's product, best-effort — product → team, both
      // batched into one call each. An unresolved id simply leaves the cell blank.
      const ownerByProduct = new Map<string, string>();
      // The owning team itself, for TeamItem — avatar, name and type, the way a team is shown everywhere.
      const teamByProductId = new Map<string, Team>();
      const productIds = [...new Set(res.batches.map((b) => b.productId).filter((id) => id > 0n))];
      if (productIds.length > 0) {
        try {
          const found = await productClient.productByIds({
            teamId: warehouseId!,
            filter: { ids: productIds },
            dataRequest: productByIdsRowData(),
          });
          const teamByProduct = new Map<string, bigint>();
          for (const p of productsFromByIds(found)) {
            if (p.teamId > 0n) teamByProduct.set(p.id.toString(), p.teamId);
          }
          const teamIds = [...new Set([...teamByProduct.values()])];
          if (teamIds.length > 0) {
            const teams = teamsByIds(
              await teamClient.teamByIds({ filter: { ids: teamIds }, dataRequest: teamByIdsRowData() }),
            );
            for (const [productId, teamId] of teamByProduct) {
              const team = teams[teamId.toString()];
              if (team?.name) ownerByProduct.set(productId, team.name);
              if (team) teamByProductId.set(productId, team);
            }
          }
        } catch {
          // leave the map empty — the Team column shows blank rather than a wrong name.
        }
      }

      return { res, ownerByProduct, teamByProductId };
    },
  });
}

// One batch's living detail (#209) — its identity, where its ready units sit now, and its own history.
// The reads behind the page's head, drawn together so the whole page renders or fails together:
//   • BatchDetail          — the batch itself (lifecycle, frozen cost, dates).
//   • productByIds+teamByIds — WHOSE goods these are (#142): a warehouse holds other teams' stock, so
//                            the owner is resolved through the product, best-effort.
//   • productPlaces        — the rack CODE per rack_id, so shelves read "A-01-3", not "#7".
//   • supplierByIds, userByIDs — who delivered it, and who accepted it (#218).
// BatchPlacementList (where the ready units sit right now) and StockHistory(batchId) (this batch's ledger; a batch-less
// recount, batch_id 0, drops out) are their own paged reads below.
export interface BatchDetail {
  batch: StockBatch | null;
  // The catalogue entry, for the header's Move / Adjust dialogs (they take a full Product). Best-effort.
  product: Product | null;
  ownerName: string;
  // The owning team itself, for TeamItem's small avatar beside its name (a-team-of-a-known-type-shows-no-badge).
  owner: Team | null;
  rackCodes: Map<string, string>;
  // NB: the placements themselves are their OWN paged read (useBatchPlacements, #218), so they can page
  // independently of this aggregate — rackCodes still lives here to resolve their labels.
  // The same ProductPlaces answer whole — where the PRODUCT sits now, each rack's total — for the header's Adjust
  // dialog, which would otherwise read it again (#133).
  places: ProductPlace[];

  // Restock/return info (#218). Supplier + actor NAMES resolved best-effort (an unknown id leaves ""),
  // the return summary comes from the server aggregate on the response.
  supplierName: string;
  acceptedByName: string;
  returnedQty: bigint;
  lastReturnUnix: bigint;

  // WHAT EACH FIGURE WAS WORTH, from its own rows (BatchDetailResponse) — never re-priced at today's unit cost: a price
  // correction reprices only the units left (a-late-cost-is-an-expense-not-a-revaluation). Tiba is `batch.lineCost`.
  brokenValue: number;
  lostValue: number;
  usedValue: number;
  // The batch's newest price correction: the price before it, for *dikoreksi dari Rp …* (the-correct-price-prototype-is-
  // accepted). `priceCorrected` false = never corrected.
  priceCorrected: boolean;
  priceCorrectedFrom: number;
}

/** What the reads around a batch answer — everything of BatchDetail that is not the batch's own record. */
type BatchSurroundings = Pick<
  BatchDetail,
  "product" | "ownerName" | "owner" | "rackCodes" | "places" | "supplierName" | "acceptedByName"
>;

/** The batch page's head, as the page reads a query: one answer, pending until all of it is in, failed if any part is. */
export interface BatchDetailRead {
  data: BatchDetail | undefined;
  isPending: boolean;
  isError: boolean;
  error: Error | null;
  /** The batch's product the moment BatchDetail answers (0 before) — Riwayat's read needs nothing else. */
  productId: bigint;
}

// TWO QUERIES, ONE ANSWER (#134, the-speed-audits-old-findings-are-fixed-smallest-first). BatchDetail first — everything
// else names something written on it: the product, the supplier, the person who accepted it — then those reads SIDE BY
// SIDE, the owning team after its product (it is the product's). They ran one after another inside one query function,
// and Riwayat's read, which needs only the batch's product, waited for all of them: the speed audit measured BatchDetail →
// ProductPlaces → ProductByIds → TeamByIds → SupplierByIds → UserByIDs → StockHistory, seven round trips where three are
// needed. The batch's own answer is now its own entry, so Riwayat starts the moment it lands (`productId`), and the page
// still draws once everything is in — or fails with either half, as the one query did.
export function useBatchDetail(args: { warehouseId: bigint | undefined; batchId: bigint }): BatchDetailRead {
  const { warehouseId, batchId } = args;

  const head = useQuery({
    queryKey: key.inventory(warehouseId, { batch: batchId.toString() }),
    enabled: warehouseId !== undefined && batchId > 0n,
    queryFn: () => inventoryClient.batchDetail({ teamId: warehouseId!, batchId }),
  });
  const batch = head.data?.batch ?? null;
  const productId = batch?.productId ?? 0n;
  const supplierId = batch?.supplierId ?? 0n;
  // Who accepted the delivery — the batch's creator when no accept was recorded.
  const actorId = batch ? (batch.acceptedBy > 0n ? batch.acceptedBy : batch.createdBy) : 0n;

  const around = useQuery<BatchSurroundings>({
    queryKey: key.inventory(warehouseId, {
      batchAround: batchId.toString(),
      productId: productId.toString(),
      supplierId: supplierId.toString(),
      actorId: actorId.toString(),
    }),
    enabled: warehouseId !== undefined && batch !== null,
    queryFn: async () => {
      // Where the PRODUCT sits now. Not best-effort: a page that cannot name its shelves fails, as it always did.
      const placesRead = inventoryClient
        .productPlaces({
          warehouseId: warehouseId!,
          filter: { ids: [productId] },
          dataRequest: productPlacesRowData(),
        })
        .then(productPlacesFlat);

      // WHOSE goods these are (#142) — resolved through the product's owning team, best-effort: an
      // unknown or deleted owner leaves the badge off rather than showing a blank. The product itself is
      // kept for the header's Move / Adjust dialogs.
      const ownedRead = (async (): Promise<{ product: Product | null; owner: Team | null }> => {
        try {
          const found = await productClient.productByIds({
            teamId: warehouseId!,
            filter: { ids: [productId] },
            dataRequest: productByIdsRowData(),
          });
          const product = productsFromByIds(found)[0] ?? null;
          const ownerTeamId = product?.teamId ?? 0n;
          if (ownerTeamId <= 0n) return { product, owner: null };

          const teams = teamsByIds(
            await teamClient.teamByIds({
              filter: { ids: [ownerTeamId] },
              dataRequest: teamByIdsRowData(),
            }),
          );

          return { product, owner: teams[ownerTeamId.toString()] ?? null };
        } catch {
          return { product: null, owner: null };
        }
      })();

      // Restock info (#218): the supplier who delivered it, and who accepted it — names resolved
      // best-effort, an unknown id just leaves "".
      //
      // SupplierByIds, not SupplierDetail: the vendor is a SELLING team's supplier read from the warehouse, and
      // it may have been deleted since the delivery — by-ids still answers with it, marked
      // (a-deleted-supplier-is-kept-for-its-figures), so a past batch keeps its vendor's name.
      const supplierRead = (async (): Promise<string> => {
        if (supplierId <= 0n) return "";
        try {
          const found = suppliersFromByIds(
            await supplierClient.supplierByIds({
              teamId: warehouseId!,
              filter: { ids: [supplierId] },
              dataRequest: supplierByIdsRowData(),
            }),
          );
          return found.get(supplierId.toString())?.name ?? "";
        } catch {
          return "";
        }
      })();

      const acceptedByRead = (async (): Promise<string> => {
        if (actorId <= 0n) return "";
        try {
          const users = publicUsersByIds(await userClient.userByIDs({ filter: { ids: [actorId] }, dataRequest: userByIdsRowData() }));
          const u = users[actorId.toString()];
          // "Name (username)"; fall back to the username alone when no display name is set.
          return u ? (u.name ? `${u.name} (${u.username})` : personName(u)) : "";
        } catch {
          return "";
        }
      })();

      const [places, owned, supplierName, acceptedByName] = await Promise.all([
        placesRead,
        ownedRead,
        supplierRead,
        acceptedByRead,
      ]);

      const rackCodes = new Map<string, string>();
      for (const p of places) {
        rackCodes.set(p.rackId.toString(), p.rackCode);
      }

      return {
        product: owned.product,
        ownerName: owned.owner?.name ?? "",
        owner: owned.owner,
        rackCodes,
        places,
        supplierName,
        acceptedByName,
      };
    },
  });

  const detail = head.data;
  const surroundings = around.data;
  // ONE answer, built once per pair of answers — never a half: the batch without the names around it is not drawn.
  const data = useMemo<BatchDetail | undefined>(() => {
    if (detail === undefined) return undefined;
    if (!detail.batch) {
      return {
        batch: null,
        product: null,
        ownerName: "",
        owner: null,
        rackCodes: new Map(),
        places: [],
        supplierName: "",
        acceptedByName: "",
        returnedQty: 0n,
        lastReturnUnix: 0n,
        brokenValue: 0,
        lostValue: 0,
        usedValue: 0,
        priceCorrected: false,
        priceCorrectedFrom: 0,
      };
    }
    if (surroundings === undefined) return undefined;

    return {
      batch: detail.batch,
      ...surroundings,
      returnedQty: detail.returnedQty,
      lastReturnUnix: detail.lastReturnUnix,
      brokenValue: detail.brokenValue,
      lostValue: detail.lostValue,
      usedValue: detail.usedValue,
      priceCorrected: detail.priceCorrected,
      priceCorrectedFrom: detail.priceCorrectedFrom,
    };
  }, [detail, surroundings]);

  const found = batch !== null;

  return {
    data,
    isPending: head.isPending || (found && around.isPending),
    isError: head.isError || (found && around.isError),
    error: head.error ?? (found ? around.error : null),
    productId,
  };
}

// One batch's placements, PAGINATED (#218) — the Placements tab's own read, so it pages independently
// of the detail aggregate above (which keeps rackCodes to resolve the labels). `last_opname_unix` per
// shelf flags one overdue for a stock-take.
export function useBatchPlacements(args: {
  warehouseId: bigint | undefined;
  batchId: bigint;
  page: number;
  pageSize: number;
  /** False holds the read — Sesuaikan Stok's racks are read only while its dialog is open. Default true. */
  enabled?: boolean;
}) {
  const { warehouseId, batchId, page, pageSize, enabled = true } = args;

  return useQuery({
    queryKey: key.inventory(warehouseId, {
      batchPlacements: batchId.toString(),
      page,
      pageSize,
    }),
    enabled: enabled && warehouseId !== undefined && batchId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.batchPlacementList({
        teamId: warehouseId!,
        filter: { batchId },
        dataRequest: batchPlacementRowData(),
        page: { page, limit: pageSize },
      });
      return { shelves: shelvesFromList(res), pageInfo: res.pageInfo };
    },
  });
}

// One batch's history, PAGINATED (#218) — the History tab's own read, so it can page independently of
// the detail aggregate. StockHistory filtered to this product + batch; a batch-less recount drops out.
export function useBatchHistory(args: {
  warehouseId: bigint | undefined;
  productId: bigint;
  batchId: bigint;
  page: number;
  pageSize: number;
  // Date range over the movement timestamp; 0n = open on that end (#218 history date filter).
  fromUnix: bigint;
  toUnix: bigint;
  // ONE kind of movement, as StockHistory's filter takes it — UNSPECIFIED (the default) is every kind (owner: *"pakai
  // kindnya"*, riwayat-filters-by-one-kind).
  kind?: MovementKind;
}) {
  const { warehouseId, productId, batchId, page, pageSize, fromUnix, toUnix, kind = MovementKind.UNSPECIFIED } = args;

  return useQuery({
    queryKey: key.inventory(warehouseId, {
      batchHistory: batchId.toString(),
      page,
      pageSize,
      from: fromUnix.toString(),
      to: toUnix.toString(),
      kind,
    }),
    enabled: warehouseId !== undefined && productId > 0n && batchId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.stockHistory({
        warehouseId: warehouseId!,
        filter: { productId, batchId, fromUnix, toUnix, kind },
        dataRequest: stockHistoryRowData(),
        page: { page, limit: pageSize },
      });
      // A price correction reads as one — from → to, the value change, why and who (the-correct-price-prototype-is-
      // accepted: the warehouse reads every correction of a batch it holds in its Riwayat) — and so does a received-count
      // correction: *Jumlah terima dikoreksi · 20 → 18*, why and who (the-received-count-prototype-is-accepted).
      return { movements: await withCorrections(movementsFromList(res)), pageInfo: res.pageInfo };
    },
  });
}

// The Info tab's stat tiles in one aggregate read (#209): ready & ongoing stock, last counted, the
// last delivery.
export function useProductStockSummary(args: { warehouseId: bigint | undefined; productId: bigint }) {
  const { warehouseId, productId } = args;

  return useQuery({
    queryKey: key.inventory(warehouseId, { stockSummary: productId.toString() }),
    enabled: warehouseId !== undefined && productId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.productStockSummary({ teamId: warehouseId!, productId });
      return res;
    },
  });
}

// Where a product sits, per shelf, with the last in/out/opname dates (#209) — the Placement tab.
export function usePlacementList(args: { warehouseId: bigint | undefined; productId: bigint }) {
  const { warehouseId, productId } = args;

  return useQuery({
    queryKey: key.inventory(warehouseId, { placementList: productId.toString() }),
    enabled: warehouseId !== undefined && productId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.placementList({
        teamId: warehouseId!,
        filter: { productId },
        dataRequest: placementListRowData(),
        page: { page: 1, limit: 100 },
      });
      return placementsFromList(res);
    },
  });
}

// Receive, adjust and move all change what is on a shelf, so they all land here.
//
// This also invalidates RESTOCK and RACKS, because stock is the thing those screens are about: a
// receive completes a restock, and a move changes what a rack holds. Cross-domain invalidation is
// rare in this codebase and deliberate here — the alternative is a rack page that shows what was on
// the shelf before somebody moved it.
//
// EVERY `racks` READ BUT THE RACK LOOKUP (features/racks rackListOptions, `{ lookup: true }` — the pickers' racks and
// the code map): a stock write changes what is ON a shelf, never a shelf's code or name, which is all the lookup
// carries. Re-reading it was the RackList in the rack page's after-save storm (backlog #120) — the Move dialog's
// pickers are still on screen while a move's invalidation runs. A rack's own writes (create, rename, delete —
// pages/racks/queries.ts) still refresh it.
export function useInvalidateStock() {
  const client = useQueryClient();

  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["inventory"] }),
      client.invalidateQueries({ queryKey: ["restock"] }),
      client.invalidateQueries({
        queryKey: ["racks"],
        predicate: (query) => (query.queryKey[2] as { lookup?: unknown } | undefined)?.lookup !== true,
      }),
    ]);
  };
}

// ── Writes (#177) ───────────────────────────────────────────────────────────────────────────────
//
// The way stock is corrected by hand. It goes through `useInvalidateStock` above, which is
// the cross-domain fan-out #177 warns is the thing that gets missed — and it is why these hooks are
// worth having at all rather than each dialog invalidating for itself. A dialog that reached for
// `["inventory"]` alone would leave the rack page showing what was on the shelf before the move.
//
// Note what is NOT here: picking, and accepting a restock. Those move stock too, but they are the
// warehouse's own flows with their own screens (src/picking, src/restock), and they invalidate from
// there — through this same hook, so the fan-out stays in one place.

// The vars are taken FROM THE CLIENT METHOD rather than restated here. The `place` field is a
// generated oneof whose shape differs per request message, and a hand-written copy of it is a second
// definition that silently stops matching the day the proto changes. A move is the rack's own write
// (features/racks useRackMove); goods come in only by a restock.
export function useAdjustStock() {
  const invalidate = useInvalidateStock();

  return useMutation({
    mutationFn: (vars: Parameters<typeof inventoryClient.stockAdjust>[0]) =>
      inventoryClient.stockAdjust(vars),
    onSuccess: () => invalidate(),
  });
}

// KOREKSI HARGA — a batch's price correction by the owning team (the-owning-team-revalues-with-a-reason). It moves no
// unit, but the price and the value it changes are read by the warehouse's stock screens AND the owner's product screens
// (Batch, Price, Stock history, the stat row) — so it fans out to both prefixes.
export function useBatchRevalue() {
  const client = useQueryClient();
  const invalidate = useInvalidateStock();

  return useMutation({
    mutationFn: (vars: Parameters<typeof inventoryClient.batchRevalue>[0]) => inventoryClient.batchRevalue(vars),
    onSuccess: async () => {
      await Promise.all([invalidate(), client.invalidateQueries({ queryKey: ["products"] })]);
    },
  });
}
