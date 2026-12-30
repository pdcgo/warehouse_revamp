import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";
import { inventoryClient, orderClient } from "../../api/clients";
import { key } from "../../api/queryClient";
import type { Order, OrderPick } from "../../gen/warehouse/selling/v1/order_pb";
import { isPickable } from "./pickable";
import { type ScanCodes, readScanCodes } from "./scanCodes";

// The picking screens' reads (#176).
//
// These are keyed under the ORDERS domain, not a picking one, because that is what they read: the
// queue is an order list scoped to the warehouse (the warehouse's list reads `useOrders` as the warehouse), and the
// pick screen is an order plus where its goods sit. Keying them here means `useInvalidateOrders` — which picking, the selling team's list
// and the order detail all call — keeps every view of the same order in step. A separate "picking"
// domain would have let a picker advance an order and leave the seller's list showing the old
// status.

// The order and the shelves its lines sit on, fetched TOGETHER and returned as one value — the lines
// are useless without the shelves and the shelves meaningless without the lines, so a partial screen
// would be worse than a slower one. That was true of the old effect and is why both stay in one
// query function rather than becoming two queries that can render half-arrived.
//
// THE ORDER AHEAD OF ITS SHELVES (#325, the-speed-audits-old-findings-are-fixed-smallest-first) — `ahead` is the order
// the moment OrderDetail answers, before StockPickLocations: what names the order (its shop, its team, its people, its
// products' pictures) needs only the order's ids, so a page asks those reads from `ahead` and they go out beside the
// shelves instead of after them (the speed audit measured OrderDetail → StockPickLocations → the names, three deep). The
// pick read publishes it into its own entry from inside its query function (`orderAheadKey`) — never a second
// OrderDetail — and still commits the order with its shelves exactly when it did: the page draws from `query`, as before.
// Once the read has committed, `ahead` is that order.
export function usePickOrder(args: { warehouseId: bigint | undefined; orderId: bigint }) {
  const query = useQuery(pickOrderQuery(args));
  // Filled only by the pick read (skipToken: it asks nothing of its own, and an invalidation re-asks nothing here).
  const published = useQuery<Order | null>({ queryKey: orderAheadKey(args), queryFn: skipToken });

  return { query, ahead: published.data ?? query.data?.order ?? null };
}

// The entry the pick read publishes its order into. Under `orders`, so it is invalidated with the rest — and, holding no
// `picking`/`orderId`/`page` param, it is none of the cached reads a tag write sets its answer into (tagQueries.ts).
function orderAheadKey(args: { warehouseId: bigint | undefined; orderId: bigint }) {
  return key.orders(args.warehouseId, { pickAhead: args.orderId.toString() });
}

/**
 * The pick read's options — `usePickOrder`'s. ⚠ It also publishes the order, the moment OrderDetail answers, into
 * `orderAheadKey` (#325): usePickOrder reads it there as `ahead`.
 */
export function pickOrderQuery(args: { warehouseId: bigint | undefined; orderId: bigint }) {
  const { warehouseId, orderId } = args;

  return queryOptions({
    queryKey: key.orders(warehouseId, { picking: true, orderId: orderId.toString() }),
    enabled: warehouseId !== undefined && orderId > 0n,
    queryFn: async ({ client }) => {
      // The order first: its `transactionId` names the take (the-placement-page-reads-racks-by-transaction-id). The
      // take runs before the order row exists, so the order keeps the take's inventory transaction for exactly this
      // read. An order with no transaction has taken nothing, so there is no shelf to walk to.
      const detail = await orderClient.orderDetail({ teamId: warehouseId!, orderId });
      const order = detail.order ?? null;
      // Published at once, for what names the order (usePickOrder's `ahead`, #325) — the shelves are not awaited for it.
      client.setQueryData(orderAheadKey(args), order);
      const transactionId = order?.transactionId ?? 0n;

      // NO SCAN CODES HERE (#329, the-speed-audits-old-findings-are-fixed-smallest-first) — the order's own page draws its
      // lines and their racks and scans nothing: a Pengambilan order's goods are scanned on the pick page, which reads
      // their codes itself (useBulkPick below, backlog #152), and Pindai untuk Kemas only lists orders for that page
      // (the-pick-scan-lists-orders-for-the-pick-page). ProductCodesByIds, once asked here beside the shelves for a
      // Pengambilan order, fed a field nothing read — it is not asked.
      const places =
        transactionId > 0n
          ? await inventoryClient.stockPickLocations({ warehouseId: warehouseId!, transactionId })
          : { locations: [] };

      return {
        order,
        locations: places.locations,
      };
    },
  });
}

// THE PICK PAGE'S READ (the-pick-page-takes-any-number-of-orders) — one order or many: their lines, then where their
// takes drew each line from and the codes the item scan takes, all in ONE query function, because a list of lines with no
// racks (or racks with no lines) would send the crew walking with half the answer.
//
//   OrderPickLines      the orders that ship from this warehouse, in the asked order, with their status, takes and lines
//   StockPickLocations  every take at once (`transactionIds`), one query on the server, each rack named by its take
//   ProductCodesByIds   the codes — now and former — of the products of the orders to pick (isPickable), the ones to scan
//                       (backlog #152); asked beside the racks, not after them
//
// An order that took nothing (transaction 0) is asked no racks; its lines read as "no recorded shelf". With no take to
// read, the racks are not asked; with nothing to pick, the codes are not.
//
// THE LINES AHEAD OF THEIR RACKS (#328, the-speed-audits-old-findings-are-fixed-smallest-first) — `ahead` is the orders
// the moment OrderPickLines answers, before StockPickLocations: the products' pictures need only the lines' product ids,
// so the page asks ProductByIds from `ahead` and it goes out beside the racks instead of after them. Published from
// inside the query function into its own entry (`bulkPickAheadKey`, as usePickOrder's `orderAheadKey`, #325) — never a
// second OrderPickLines — and the lines still commit with their racks exactly when they did: the page draws from
// `query`. Once the read has committed, `ahead` is its orders. No shop is asked here: the page names none
// (checked-orders-are-marked-picked — an order reads its id, its AWB and whether it is fulfilled), so ShopByIds, once
// read beside it, is gone (#328).
export function useBulkPick(args: { warehouseId: bigint | undefined; ids: bigint[] }) {
  const query = useQuery(bulkPickQuery(args));
  // Filled only by the pick read (skipToken: it asks nothing of its own, and an invalidation re-asks nothing here).
  const published = useQuery<OrderPick[] | null>({ queryKey: bulkPickAheadKey(args), queryFn: skipToken });

  return { query, ahead: published.data ?? query.data?.orders ?? null };
}

// The entry the pick read publishes its orders into. Under `orders`, so it is invalidated with the rest — and, holding no
// `picking`/`orderId`/`page` param, it is none of the cached reads a tag write sets its answer into (tagQueries.ts).
function bulkPickAheadKey(args: { warehouseId: bigint | undefined; ids: bigint[] }) {
  return key.orders(args.warehouseId, { bulkPickAhead: args.ids.join(",") });
}

/**
 * The pick page's read — `useBulkPick`'s. ⚠ It also publishes the orders, the moment OrderPickLines answers, into
 * `bulkPickAheadKey` (#328): useBulkPick reads them there as `ahead`.
 */
function bulkPickQuery(args: { warehouseId: bigint | undefined; ids: bigint[] }) {
  const { warehouseId, ids } = args;

  return queryOptions({
    queryKey: key.orders(warehouseId, { bulkPick: ids.join(",") }),
    enabled: warehouseId !== undefined && ids.length > 0,
    queryFn: async ({ client }) => {
      const { orders } = await orderClient.orderPickLines({ teamId: warehouseId!, orderIds: ids });
      // Published at once, for the pictures (useBulkPick's `ahead`, #328) — the racks are not awaited for it.
      client.setQueryData(bulkPickAheadKey(args), orders);
      const takes = [...new Set(orders.map((order) => order.transactionId).filter((id) => id > 0n))];
      const scanned = [
        ...new Set(
          orders
            .filter((order) => isPickable(order.status))
            .flatMap((order) => order.lines.map((line) => line.productId)),
        ),
      ];

      const [places, codes] = await Promise.all([
        takes.length > 0
          ? inventoryClient.stockPickLocations({ warehouseId: warehouseId!, transactionIds: takes })
          : Promise.resolve({ locations: [] }),
        scanned.length > 0 ? readScanCodes(warehouseId!, scanned) : Promise.resolve<ScanCodes>(new Map()),
      ]);

      return { orders, locations: places.locations, codes };
    },
  });
}
