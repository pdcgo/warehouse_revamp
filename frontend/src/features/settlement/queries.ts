import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orderClient, settlementAnalyticClient, settlementClient, settlementWriteClient } from "../../api/clients";
import { key, listQuery, referenceQuery } from "../../api/queryClient";
import { peopleFor, WHO_FILTER_SIZE } from "../users/queries";
import { useShopOptions } from "../shops/queries";
import type { OrderSettlement, SettlementType, SourceType } from "../../pages/order-settlement/model";
import {
  entryFromWire,
  settlementFromWire,
  settlementRowData,
  settlementsFromList,
  wireSettlementTab,
  wireSettlementType,
} from "./adapt";
import type { SettlementTab } from "../../pages/order-settlement/settlementTab";
import {
  OrderSettlementSort,
  SourceType as WireSourceType,
} from "../../gen/warehouse/settlement/v1/settlement_pb";
import { CommonSortType } from "../../gen/warehouse/common/v1/list_pb";

// The MARKETPLACE payout ledger's reads and its one write.
//
// ⚠ Not `features/liability`, which is what teams owe each other. Two ledgers, two services, and the
// only thing they share is that both are order-aware — this one is allowed to never balance.

/** The list's sortable measures — one per sortable heading (`the-settlement-list-sorts-by-its-headings`). */
export type SettlementSortKey = "orderId" | "sold" | "received" | "loss";
export type SettlementSortDir = "desc" | "asc";
export interface SettlementSort {
  by: SettlementSortKey;
  dir: SettlementSortDir;
}
/** Worst loss first — the question the screen exists to answer. */
export const DEFAULT_SETTLEMENT_SORT: SettlementSort = { by: "loss", dir: "desc" };

const WIRE_SORT: Record<SettlementSortKey, OrderSettlementSort> = {
  orderId: OrderSettlementSort.ORDER_ID,
  sold: OrderSettlementSort.INITIAL_TOTAL,
  received: OrderSettlementSort.RECEIVED,
  loss: OrderSettlementSort.LOSS,
};

export function useOrderSettlements(args: {
  teamId: bigint | undefined;
  shopId?: bigint;
  q?: string;
  /** The window the ACCOUNT last moved in, inclusive `yyyy-mm-dd` — not the order date. Empty = open. */
  from?: string;
  to?: string;
  sort?: SettlementSort;
  /** The tab row's pick (the-settlement-list-prototype-is-accepted). Omitted = Semua. */
  tab?: SettlementTab;
  page: number;
  pageSize: number;
}) {
  const { teamId, shopId, q, from, to, page, pageSize } = args;
  const sort = args.sort ?? DEFAULT_SETTLEMENT_SORT;
  const tab = args.tab ?? "all";

  return useQuery({
    // `listQuery` — a key change here REFINES the same question (page 2, this shop, this search, this tab), so
    // the previous rows stay on screen while the next ones load.
    ...listQuery,
    queryKey: key.settlement(teamId, {
      page,
      pageSize,
      shopId: String(shopId ?? ""),
      q: q ?? "",
      from: from ?? "",
      to: to ?? "",
      tab,
      sortBy: sort.by,
      sortDir: sort.dir,
    }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await settlementClient.orderSettlementList({
        teamId: teamId!,
        // The tab narrows the count, the page and the sums alike — the server's one rule (settlement_list.go).
        filter: { shopId: shopId ?? 0n, q: q ?? "", from: from ?? "", to: to ?? "", tab: wireSettlementTab(tab) },
        dataRequest: settlementRowData(),
        page: { page, limit: pageSize },
        // The direction is the NAMED measure's — DESC is the biggest loss, the most received.
        sort: {
          sort: WIRE_SORT[sort.by],
          sortType: sort.dir === "desc" ? CommonSortType.DESC : CommonSortType.ASC,
        },
      });

      return {
        // The page as the wire sends it — the rows are named by `useSettlementList`, once the page's refs and the
        // team's shop names are known (the-settlement-list-reads-each-orders-ref-and-shop).
        items: res.items,
        ids: res.ids,
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
        totalInitialTotal: res.totalInitialTotal,
        totalLastBalance: res.totalLastBalance,
        // The create deductions' sum over the same accounts — the summary's Received leaves them out
        // (an-order-carries-its-marketplace-deductions).
        totalDeductionTotal: res.totalDeductionTotal,
        totalUnrecorded: Number(res.totalUnrecorded),
      };
    },
  });
}

const NO_IDS: bigint[] = [];

/**
 * THE SETTLEMENT LIST'S PAGE, NAMED (the-settlement-list-reads-each-orders-ref-and-shop): settlement's rows, each with its
 * order's CURRENT marketplace ref and its shop's name — never a copy settlement keeps.
 *
 *   the ref     ONE read of selling per page (`useSettlementOrderRefs`), never one per row. The rows draw at once with the
 *               order id and take the ref when the read answers; a failed read leaves the ids — the row never blanks, and
 *               no toast says so.
 *   the shop    the names of the team's shops the page's shop filter already reads (`useSettlementShopNames`) — no
 *               request of its own.
 */
export function useSettlementList(args: Parameters<typeof useOrderSettlements>[0]) {
  const query = useOrderSettlements(args);
  const refs = useSettlementOrderRefs({ teamId: args.teamId, orderIds: query.data?.ids ?? NO_IDS });
  const shopNames = useSettlementShopNames(args.teamId);

  const settlements = useMemo(
    () => (query.data ? settlementsFromList(query.data.items, query.data.ids, { refs: refs.data, shopNames }) : []),
    [query.data, refs.data, shopNames],
  );

  return { query, settlements };
}

/**
 * The marketplace ref of each order on one page of the settlement list — selling's OrderRefsByIds, ONE call for the page's
 * ids. Under `orders`: the ref is the order's, so a write that re-reads the team's orders re-reads it too. A by-ids read,
 * so a new page asks afresh and its rows keep their ids meanwhile.
 */
export function useSettlementOrderRefs(args: { teamId: bigint | undefined; orderIds: bigint[] }) {
  const { teamId, orderIds } = args;

  return useQuery({
    queryKey: key.orders(teamId, { refsOf: orderIds.map(String) }),
    enabled: teamId !== undefined && orderIds.length > 0,
    queryFn: async () => {
      const res = await orderClient.orderRefsByIds({ teamId: teamId!, orderIds });

      return new Map<bigint, string>(res.refs.map((ref) => [ref.orderId, ref.orderExternalRefId]));
    },
  });
}

/**
 * The team's shops by id, named — read through the SAME two queries the page's shop filter makes (`ShopSelect asFilter`:
 * the open shops, then the closed ones), so the cache answers and naming a row costs no request.
 */
export function useSettlementShopNames(teamId: bigint | undefined): ReadonlyMap<bigint, string> {
  const open = useShopOptions({ teamId: teamId ?? 0n, status: "open" });
  const closed = useShopOptions({ teamId: teamId ?? 0n, status: "closed" });

  return useMemo(() => {
    const names = new Map<bigint, string>();
    for (const shop of [...(open.data ?? []), ...(closed.data ?? [])]) {
      names.set(shop.id, shop.name);
    }

    return names;
  }, [open.data, closed.data]);
}

/**
 * One order's account and its whole log.
 *
 * `known` carries what settlement cannot know — the marketplace reference, the names, the goods_cost. The
 * caller is the order detail page, which already holds them.
 */
export function useOrderSettlement(args: {
  teamId: bigint | undefined;
  orderId: bigint | undefined;
  known?: Partial<Pick<OrderSettlement, "orderRef" | "shopName" | "teamName" | "goodsCost">>;
}) {
  const { teamId, orderId, known } = args;

  return useQuery({
    queryKey: key.settlement(teamId, { orderId: String(orderId ?? "") }),
    enabled: teamId !== undefined && orderId !== undefined,
    queryFn: async () => {
      const res = await settlementClient.orderSettlementDetail({
        teamId: teamId!,
        orderId: orderId!,
      });

      const entries = res.entries.map(entryFromWire);

      return res.settlement
        ? settlementFromWire(res.settlement, known, entries)
        : undefined;
    },
    // ⚠ An order that has never been settled is a 404, and that is a REAL answer rather than a
    // failure — the screen says "not settled yet" instead of showing an error.
    retry: false,
  });
}

/**
 * Append one row by hand.
 *
 * ⚠ `uniqueId` is the CALLER's, and settlement invents nothing. A person's row is keyed by the moment
 * they submitted, which is what makes a double-submit of the same form idempotent while two genuinely
 * separate entries of the same amount stay two rows.
 */
export function usePostSettlementEntry(teamId: bigint | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      orderId: bigint;
      shopId: bigint;
      settlementType: SettlementType;
      sourceType: Extract<SourceType, "manual">;
      /** A double since settlement 00010 — the server posts it exact, never rounded. */
      change: number;
      occurredOn: string;
      uniqueId: string;
      reversesId?: bigint;
      note?: string;
    }) => {
      const res = await settlementWriteClient.settlementPost({
        teamId: teamId!,
        orderId: input.orderId,
        shopId: input.shopId,
        uniqueId: input.uniqueId,
        settlementType: wireSettlementType[input.settlementType],
        sourceType: WireSourceType.MANUAL,
        change: input.change,
        occurredOn: input.occurredOn,
        reversesId: input.reversesId ?? 0n,
        note: input.note ?? "",
      });

      return res;
    },
    onSuccess: () => {
      // Both the panel and the list move — the account's balance changed and its rank with it.
      queryClient.invalidateQueries({ queryKey: key.settlement(teamId) });
    },
  });
}

// WHO A USER FILTER OVER A SETTLEMENT METRIC OFFERS (a-who-filter-lists-the-people-on-its-rows): everyone a settlement
// row of this team counts for — SettlementPersonList, read off the person report the metric's USER group reads — the
// latest first, named with one UserByIDs. Never the team's member list or the system-wide user search.
//
// `referenceQuery`: it LABELS a picker, and is re-read whenever one mounts.
export function useSettlementPeople(args: { teamId: bigint | undefined; enabled?: boolean }) {
  const { teamId, enabled = true } = args;

  return useQuery({
    queryKey: key.settlement(teamId, { people: 1 }),
    ...referenceQuery,
    enabled: enabled && teamId !== undefined,
    queryFn: async () => {
      const res = await settlementAnalyticClient.settlementPersonList({
        teamId: teamId!,
        page: { page: 1, limit: WHO_FILTER_SIZE },
      });

      return peopleFor(res.ids);
    },
  });
}
