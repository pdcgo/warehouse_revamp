import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { shopClient } from "../../api/clients";
import { key, listQuery, referenceQuery } from "../../api/queryClient";
import type { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { CommonSortType } from "../../gen/warehouse/common/v1/list_pb";
import { ShopByIdsDataType, ShopRowSort } from "../../gen/warehouse/selling/v1/selling_pb";
import type { SortState } from "../../components/chrome/SortableHeader";
import { peopleFor } from "../users/queries";
import { shopListRowData, shopsFromList } from "./adapt";
import { SHOP_LIST_STATUS, type ShopStatusFilter, shopStatusCounts } from "./status";

/** The two columns the contract can order a team's shops by. */
export type ShopSortKey = "name" | "code";

const SORT_COLUMN: Record<ShopSortKey, ShopRowSort> = { name: ShopRowSort.NAME, code: ShopRowSort.SHOP_CODE };

// The shop screens' reads (#176).

export function useShops(args: {
  teamId: bigint | undefined;
  q: string;
  /** Only this marketplace's shops; absent or UNSPECIFIED = every marketplace. */
  marketplace?: Marketplace;
  /** Only the shops whose primary CS is this person; absent = anybody. */
  primaryUserId?: bigint;
  /** Only the shops with NO primary CS. The server refuses it beside a `primaryUserId`. */
  noPrimary?: boolean;
  /** `null` = the list's own order, newest first; otherwise by name or code, A to Z or back (the server sorts). */
  sort?: SortState<ShopSortKey> | null;
  /** Open (the default), closed, or both (a-shop-is-closed-never-deleted). */
  status?: ShopStatusFilter;
  page: number;
  pageSize: number;
}) {
  const { teamId, q, page, pageSize } = args;
  const sort = args.sort ?? null;
  const marketplace = args.marketplace ?? 0;
  const primaryUserId = args.primaryUserId ?? 0n;
  const noPrimary = args.noPrimary ?? false;
  const status = args.status ?? "open";

  return useQuery({
    queryKey: key.shops(teamId, {
      status,
      q,
      market: marketplace,
      cs: primaryUserId.toString(),
      nocs: noPrimary,
      sort: sort ? `${sort.by}:${sort.dir}` : "",
      page,
      pageSize,
    }),
    ...listQuery,
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await shopClient.shopList({
        teamId: teamId!,
        filter: { q, marketplace, primaryUserId, noPrimary, status: SHOP_LIST_STATUS[status] },
        sort: sort
          ? {
              sortType: sort.dir === "asc" ? CommonSortType.ASC : CommonSortType.DESC,
              s: { case: "shop", value: SORT_COLUMN[sort.by] },
            }
          : undefined,
        dataRequest: shopListRowData(),
        page: { page, limit: pageSize },
        // The tabs' counts ride on this same read (open-and-closed-shops-are-tabs) — no second call for them.
        withStatusCounts: true,
      });

      return {
        shops: shopsFromList(res.items, res.ids),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
        statusCounts: shopStatusCounts(res.statusCounts),
      };
    },
  });
}

// Every shop a team runs, for the PICKER (ShopSelect).
//
// ⚠ This exists because a hand-rolled fetch in that component produced a real, intermittent test
// failure — and would have produced an intermittent BUG for a person placing an order.
//
// ShopSelect fetched once in an effect keyed on `teamId`. On failure it set an error, showed "Shops
// unavailable", and then did nothing ever again: the effect could not re-run because `teamId` had not
// changed, so ONE transient failure left a permanently dead control on the order form, with no way
// back except a reload. The e2e symptom was `selectOption` waiting sixty seconds for an option that
// was never going to arrive.
//
// Reading through the cache fixes it structurally: the shared `retry: 1` covers a dropped connection,
// and a genuine failure is a query that can be retried rather than a component that has given up.
//
// A team runs a handful of shops, so one large page covers them all — the same call ShippingSelect
// makes over the courier catalogue. It is a separate key from the paged list because it asks a
// different question ("all of them"), and sharing an entry would let a filtered page of the
// management screen become the picker's options.
//
// `writable` asks only the shops the signed-in person may WRITE on (a-write-needs-a-grant-or-a-manager) — every shop for
// the team's owner or admin, otherwise the ones granted to them. The server answers it (ShopList `writable`), so the
// picker of a write offers exactly what the write will accept. A separate key: it is a different question.
//
// `status` — ALL BY DEFAULT: most callers read this to NAME a row's shop (an order's, a draft's, a statement's, a
// report's), and a closed shop's rows keep their name (a-shop-is-closed-never-deleted: "report rows get their names
// back"). ShopSelect asks `open` for the shops it offers and `closed` for the ones it may offer after them, badged.
export function useShopOptions(args: { teamId: bigint; writable?: boolean; status?: ShopStatusFilter; enabled?: boolean }) {
  const { teamId } = args;
  const writable = args.writable ?? false;
  const status = args.status ?? "all";

  return useQuery({
    queryKey: key.shops(teamId, { options: true, writable, status }),
    ...referenceQuery,
    enabled: teamId > 0n && (args.enabled ?? true),
    queryFn: async () => {
      const res = await shopClient.shopList({
        teamId,
        filter: { writable, status: SHOP_LIST_STATUS[status] },
        dataRequest: shopListRowData(),
        page: { page: 1, limit: 100 },
      });

      return shopsFromList(res.items, res.ids);
    },
  });
}

// One shop. `shopId` is in the key with the team: the same id under two teams is two different
// records, and the detail page is reachable by URL, so the id cannot be trusted to belong to the
// team the caller is currently in.
export function useShop(args: { teamId: bigint | undefined; shopId: bigint }) {
  const { teamId, shopId } = args;

  return useQuery({
    queryKey: key.shops(teamId, { shopId: shopId.toString() }),
    enabled: teamId !== undefined && shopId > 0n,
    queryFn: async () => {
      const res = await shopClient.shopDetail({ teamId: teamId!, shopId });

      return res.shop ?? null;
    },
  });
}

// THE PRIMARY CS FILTER'S PEOPLE — the people who are a primary CS on one of this team's shops
// (a-who-filter-lists-the-people-on-its-rows: the list's own service answers, never the team's member list). There is
// no ShopList answer for "the primaries on my rows", so it reads every shop — the one page of 100 the shop picker
// reads — and gathers theirs. Under `shops`, so moving a primary re-reads it.
//
// Their IDS (#133): the shop list names them, A to Z, in its ONE read of the screen's people together with the rows'
// primaries (useScreenPeople, useNamedPeople "byName") — a read of its own here was the page's second UserByIDs.
export function useShopPrimaryIds(args: { teamId: bigint | undefined }) {
  const { teamId } = args;

  return useQuery({
    queryKey: key.shops(teamId, { primaries: true }),
    ...referenceQuery,
    enabled: teamId !== undefined,
    queryFn: async () => {
      // Every shop, closed ones included — the list's status filter can show them.
      const res = await shopClient.shopList({
        teamId: teamId!,
        filter: { status: SHOP_LIST_STATUS.all },
        dataRequest: shopListRowData(),
        page: { page: 1, limit: 100 },
      });

      return [...new Set(shopsFromList(res.items, res.ids).map((shop) => shop.primaryUserId))].filter((id) => id > 0n);
    },
  });
}

// WHO MAY BE A SHOP'S PRIMARY CS — its granted users, named (the-primary-cs-is-a-flag-on-a-grant: a primary is never
// someone without a grant). A shop is worked by a handful, so one page of 100 covers them, as on the shop's page.
// Under `shops`, so a write that invalidates the shops re-reads this too.
export function useShopUsers(args: { teamId: bigint | undefined; shopId: bigint }) {
  const { teamId, shopId } = args;

  return useQuery({
    queryKey: key.shops(teamId, { users: shopId.toString() }),
    enabled: teamId !== undefined && shopId > 0n,
    queryFn: async () => {
      const res = await shopClient.shopUserList({
        teamId: teamId!,
        filter: { shopId },
        page: { page: 1, limit: 100 },
      });

      return peopleFor(res.ids);
    },
  });
}

// A TEAM'S SHOPS AS ITS DETAIL PAGE LISTS THEM (pages/team-detail ShopsSection, #79) — the first 50, asked with no
// filter, exactly as that section always asked. Its own key: a different question from the managed list's filtered
// pages and the picker's every-shop feed, so neither's answer can become this one's rows. A record list on the plain
// always-fresh default, under `shops` so a shop write re-reads it.
export function useTeamShops(args: { teamId: bigint }) {
  const { teamId } = args;

  return useQuery({
    queryKey: key.shops(teamId, { teamDetail: true, page: 1, pageSize: 50 }),
    enabled: teamId > 0n,
    queryFn: async () => {
      const res = await shopClient.shopList({ teamId, dataRequest: shopListRowData(), page: { page: 1, limit: 50 } });

      return shopsFromList(res.items, res.ids);
    },
  });
}

// Broad: an edit changes the row in the list AND the detail page, and a close changes every page
// after it. One invalidation covers both screens.
//
// `keepAccess` spares the reads of WHO MAY WORK ON A SHOP — the shop page's grants and the primary-CS dialog's people,
// each a ShopUserList + UserByIDs: a write that changes only the shop row (its primary CS) leaves them true, and asking
// them again would be two requests after the save for nothing (the speed audit's after-save count).
export function useInvalidateShops() {
  const client = useQueryClient();

  return (opts?: { keepAccess?: boolean }) =>
    client.invalidateQueries(
      opts?.keepAccess
        ? { queryKey: ["shops"], predicate: (query) => !isShopAccessRead(query.queryKey) }
        : { queryKey: ["shops"] },
    );
}

/** A read of who holds a shop: its key's params name `grants` (the shop page's) or `users` (the primary-CS dialog's). */
function isShopAccessRead(queryKey: readonly unknown[]): boolean {
  const params = queryKey[2];

  return typeof params === "object" && params !== null && ("grants" in params || "users" in params);
}

// ── Writes (#177) ───────────────────────────────────────────────────────────────────────────────
//
// A mutation DECLARES WHAT IT INVALIDATES, here, beside the query it makes stale — see
// src/expenses/queries.ts for the full argument. It matters more here than anywhere: ShopFormDialog
// is opened from TWO places (the list and the detail page), and under the old `onDone` prop each
// caller wired its own refetch, so "does the screen update?" was answered twice and could be answered
// differently.
//
// The split: the hook owns the CACHE, the component owns the UX (the toast, closing the dialog,
// showing the error). `onSuccess` RETURNS the invalidation promise so TanStack awaits it — the dialog
// must not close a beat before the renamed row appears.
//
// ONLY `shops` is invalidated, and that is worth stating because a rename LOOKS like it should reach
// orders and expenses. It does not: both store `shop_id` alone (proto `Order.shop_id`,
// `ExpenseRecord.shop_id`) with no denormalised copy of the name, so there is nothing on those rows
// for a rename to make stale. `["shops"]` is prefix-broad on purpose and covers both screens: the
// list keys by filter+page, the detail page keys by id, and an edit or a delete can change either.

interface SaveShopVars {
  teamId: bigint;
  /** Set to edit an existing shop; omitted to create one. */
  shopId?: bigint;
  name: string;
  shopCode: string;
  marketplace: Marketplace;
  description: string;
  /**
   * The storefront's link (a-shop-has-an-optional-url). A create sends it ("" = none); an edit sends it only when it
   * changed — absent leaves the stored link alone, "" clears it.
   */
  url?: string;
}

// Create or edit a shop. ONE hook for both, because the edit form IS the create form re-opened on an
// existing record — the same reason ShopFormDialog serves both modes.
export function useSaveShop() {
  const invalidate = useInvalidateShops();

  return useMutation({
    mutationFn: async ({ shopId, ...vars }: SaveShopVars) =>
      shopId === undefined
        ? await shopClient.shopCreate(vars)
        : await shopClient.shopUpdate({ ...vars, shopId }),
    onSuccess: () => invalidate(),
  });
}

// CLOSE AND REOPEN (a-shop-is-closed-never-deleted) — there is no delete. Every shop read is stale after either: the
// list and its status filter, the shop's page, every picker (the order form's loses a closed shop at once).
export function useCloseShop() {
  const invalidate = useInvalidateShops();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; shopId: bigint }) => shopClient.shopClose(vars),
    onSuccess: () => invalidate(),
  });
}

/** Refused while an open shop of the team holds the code, naming it (a-shop-code-is-unique-among-open-shops). */
export function useReopenShop() {
  const invalidate = useInvalidateShops();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; shopId: bigint }) => shopClient.shopReopen(vars),
    onSuccess: () => invalidate(),
  });
}

// Make primary — the shop's primary CS moves to another of its granted users. The shop row carries
// `primary_user_id`, so the list and the shop's page both change.
//
// THE ONE WRITE of it (the-primary-cs-reads-the-same-everywhere): the list's Ganti CS Utama dialog and the shop page's
// ☆ confirm both move the primary here, so both screens refresh alike — and each answers only once its screen has
// re-read. Who holds the shop does not change, so the access reads are kept (`keepAccess`).
export function useSetShopPrimary() {
  const invalidate = useInvalidateShops();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; shopId: bigint; userId: bigint }) => shopClient.shopUserSetPrimary(vars),
    onSuccess: () => invalidate({ keepAccess: true }),
  });
}

/** A shop's name and marketplace, by shop id as a string — what an order row names its shop with. */
export type ShopNames = Map<string, { name: string; marketplace: Marketplace }>;

/** An empty answer, shared so a row never re-renders over a new empty Map. */
export const NO_SHOPS: ShopNames = new Map();

/**
 * Shops by id, ACROSS TEAMS (the-warehouse-row-fills-from-shop-and-user-by-ids) — a warehouse ships other teams'
 * orders, and its row names each order's shop. One read per page, never one per row.
 *
 * `referenceQuery`: it LABELS rows; a shop's name changing is cosmetic, and the page re-reads on every mount anyway.
 */
export function useShopsByIds(args: { shopIds: bigint[] }) {
  return useQuery({ ...shopsByIdsQuery(args.shopIds), enabled: args.shopIds.some((id) => id > 0n) });
}

/**
 * The same read as an options object, for a reader that names rows outside a component — the Analytic export names
 * every page of its file through `queryClient.fetchQuery(shopsByIdsQuery(ids))`, sharing this cache entry (as
 * teamsByIdsQuery does for the supplier discover list). ⚠ Not with an empty set: ShopByIds needs one id at least.
 */
export function shopsByIdsQuery(shopIds: bigint[]) {
  const ids = [...new Set(shopIds.filter((id) => id > 0n).map(String))].sort();

  return {
    ...referenceQuery,
    queryKey: key.shops(undefined, { byIds: ids.join(",") }),
    queryFn: async (): Promise<ShopNames> => {
      const res = await shopClient.shopByIds({
        filter: { ids: ids.map((id) => BigInt(id)) },
        dataRequest: [ShopByIdsDataType.BASIC],
      });

      const out: ShopNames = new Map();
      for (const [id, list] of Object.entries(res.items)) {
        for (const item of list.items) {
          if (item.d.case === "basic") {
            const shop = item.d.value.mapData[id];
            if (shop) out.set(id, { name: shop.name, marketplace: shop.marketplace });
          }
        }
      }

      return out;
    },
  };
}
