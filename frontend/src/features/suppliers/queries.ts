import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supplierChannelClient, supplierClient } from "../../api/clients";
import { key, listQuery, referenceQuery } from "../../api/queryClient";
import type { SortState } from "../../components/chrome/SortableHeader";
import { CommonSortType } from "../../gen/warehouse/common/v1/list_pb";
import { SupplierListScope, SupplierRowSort, SupplierStatus } from "../../gen/warehouse/supplier/v1/supplier_pb";
import { SupplierChannelStatus } from "../../gen/warehouse/supplier/v1/supplier_channel_pb";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import {
  type ChannelFields,
  type SupplierChannelRecord,
  type SupplierFields,
  type SupplierRecord,
  channelCreateRequest,
  channelUpdateRequest,
  channelsFromList,
  supplierCreateRequest,
  supplierRecord,
  supplierUpdateRequest,
  suppliersFromByIds,
  suppliersFromList,
  supplierByIdsRowData,
  supplierChannelRowData,
  supplierChannelsFromList,
  supplierListRowData,
  supplierListWithChannelsData,
} from "./adapt";
import { figureBand } from "./figureRanges";
import { type FigureRangePicks, NO_FIGURE_RANGES } from "./SupplierRangeFilter";

// The supplier screens' reads (#176), against supplier_service (warehouse.supplier.v1). Every one returns
// `SupplierRecord` / `SupplierChannelRecord` through the mapper in adapt.ts, so no screen sees the proto.
//
// READS CROSS TEAMS, WRITES DO NOT. SupplierDetail and SupplierChannelList answer for ANY team's live
// supplier (another-team-sees-everything-of-a-supplier); a write answers NotFound for anything but the
// caller's own team's. So a screen that reads a supplier decides for itself whether it may offer to edit it
// — by comparing the supplier's `teamId` with the current team.
//
// `teamId` on every hook is the CALLER's team — the authorization scope — not the team whose supplier comes
// back, and it stays in every key: the same request can be answerable for one caller and refused for
// another, and caching them together would leak one team's answer to the other.

// The suppliers THIS team keeps — the My Supplier page, and the restock form's picker. Another team's are
// Discover's question (features/suppliers/discover.ts).
/** A row of the team's own list: the supplier and its live stores (the list's CHANNELS slice). */
export interface ManagedSupplier extends SupplierRecord {
  channels: SupplierChannelRecord[];
}

export type SupplierSortKey = "name";

export function useSuppliers(args: {
  teamId: bigint | undefined;
  q: string;
  /** `UNSPECIFIED` = any; otherwise suppliers with at least one live store of this type. */
  channelType?: Marketplace;
  /** `null` = the list's own order, newest first; otherwise by name, A to Z or back (the server sorts). */
  sort?: SortState<SupplierSortKey> | null;
  /** Terjual and Siap's range pills — narrowed on the server, before the page (the-range-pills-are-a-fixed-set). */
  ranges?: FigureRangePicks;
  /**
   * The Gudang filter — only the suppliers whose goods were received at this warehouse, narrowed on the server before
   * the page (`the-warehouse-filters-before-the-team`); the figures stay the supplier's whole
   * (`the-warehouse-filter-narrows-only-the-rows`). `0n` / absent = any warehouse.
   */
  warehouseId?: bigint;
  /**
   * The archive (a-supplier-and-its-store-can-be-archived): `ARCHIVED` is the *Arsip Pemasok* page; unset (or
   * `UNSPECIFIED`) is the live list — nothing is sent, so the request is the one every picker already sends.
   */
  status?: SupplierStatus;
  page: number;
  pageSize: number;
}) {
  const { teamId, q, page, pageSize } = args;
  const channelType = args.channelType ?? Marketplace.UNSPECIFIED;
  const sort = args.sort ?? null;
  const ranges = args.ranges ?? NO_FIGURE_RANGES;
  const warehouseId = args.warehouseId ?? 0n;
  // Only an asked-for status rides along — the live list's key and request stay exactly what they were.
  const status = args.status ?? SupplierStatus.UNSPECIFIED;
  const statusPart = status === SupplierStatus.UNSPECIFIED ? {} : { status };

  return useQuery({
    // A search, a filter, a sort and a page refine the same question, so the previous rows stay up while it runs
    // (HARD RULE 10). The page wraps its table in a RefreshOverlay for the same reason.
    ...listQuery,
    queryKey: key.suppliers(teamId, {
      q,
      channelType,
      sort: sort ? `${sort.by}:${sort.dir}` : "",
      sold: ranges.sold,
      ready: ranges.ready,
      warehouse: warehouseId.toString(),
      ...statusPart,
      page,
      pageSize,
    }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await supplierClient.supplierList({
        teamId: teamId!,
        filter: {
          q,
          scope: SupplierListScope.OWN,
          channelType,
          sold: figureBand("sold", ranges.sold),
          ready: figureBand("ready", ranges.ready),
          warehouseId,
          ...statusPart,
        },
        sort: sort
          ? {
              sortType: sort.dir === "asc" ? CommonSortType.ASC : CommonSortType.DESC,
              s: { case: "supplier", value: SupplierRowSort.NAME },
            }
          : undefined,
        // The rows AND each supplier's live stores — the list shows them as badges, as Discover does.
        dataRequest: supplierListWithChannelsData(),
        page: { page, limit: pageSize },
      });

      const channels = supplierChannelsFromList(res.items);
      const suppliers: ManagedSupplier[] = suppliersFromList(res.items, res.ids).map((s) => ({
        ...s,
        channels: channels.get(s.id.toString()) ?? [],
      }));

      return { suppliers, totalItems: Number(res.pageInfo?.totalItems ?? 0n) };
    },
  });
}

// How many suppliers the PICKER loads. A team buys from a handful — dozens at most — so the whole list is fetched and
// filtered in the browser. Said plainly because it IS a cap: a team with more suppliers than this would find the surplus
// silently unselectable. The fix that day is SupplierList's `q` driving a server-side search — not today's trade,
// because a server-side search starts empty and the supplier an edit form holds would not be in it to resolve
// (SupplierSelect's fill note).
export const SUPPLIER_OPTIONS_LIMIT = 200;

// THE PICKER FEED — SupplierSelect's options (#121): this team's OWN live suppliers, whole, by name. Another team's are
// Discover's question; a deleted one is never offered (a-deleted-supplier-is-kept-for-its-figures — SupplierList leaves
// it out). `referenceQuery` (HARD RULE 10's one buy-out, by name): it is read to choose a supplier, not worked from, and
// the picker mounts on every restock form. Under the team's `suppliers` prefix, so a supplier added, renamed or deleted
// on My Supplier (useInvalidateSuppliers) is in — or out of — every picker straight away.
export function useSupplierOptions(args: { teamId: bigint }) {
  const { teamId } = args;

  return useQuery({
    ...referenceQuery,
    queryKey: key.suppliers(teamId, { options: true }),
    enabled: teamId > 0n,
    queryFn: async () => {
      const res = await supplierClient.supplierList({
        teamId,
        filter: { scope: SupplierListScope.OWN },
        dataRequest: supplierListRowData(),
        page: { page: 1, limit: SUPPLIER_OPTIONS_LIMIT },
      });

      return suppliersFromList(res.items, res.ids);
    },
  });
}

// Suppliers by id, for a caller that already HOLDS the ids — a restock naming its vendor.
//
// Distinct from useSupplier, and the difference is the point: SupplierDetail answers a LIVE supplier only,
// so a restock whose vendor was deleted since would read "Supplier #2". SupplierByIds returns it anyway,
// marked `deleted` (a-deleted-supplier-is-kept-for-its-figures) — whoever keeps it — which is what lets the
// crew accepting a delivery name the vendor printed on the carton in front of them.
export function useSuppliersByIds(args: { teamId: bigint | undefined; supplierIds: bigint[] }) {
  return useQuery({
    ...suppliersByIdsQuery(args.teamId, args.supplierIds),
    enabled: args.teamId !== undefined && args.supplierIds.some((id) => id > 0n),
  });
}

/**
 * The same read as an options object — the Analytic export names its file's rows through
 * `queryClient.fetchQuery(suppliersByIdsQuery(teamId, ids))`, sharing this cache entry. ⚠ Not without a team or an id.
 */
export function suppliersByIdsQuery(teamId: bigint | undefined, ids: bigint[]) {
  const supplierIds = [...new Set(ids.filter((id) => id > 0n))].sort();

  return {
    queryKey: key.suppliers(teamId, { byIds: supplierIds.map(String).join(",") }),
    queryFn: async () => {
      const res = await supplierClient.supplierByIds({
        teamId: teamId!,
        filter: { ids: supplierIds },
        dataRequest: supplierByIdsRowData(),
      });

      return suppliersFromByIds(res);
    },
  };
}

// Stores by id, DELETED ONES INCLUDED and marked — what a restock line reads to show where it was bought, badged when the
// store has since been deleted (a-deleted-supplier-still-shows-with-a-badge). Keyed by store id; an unknown id is absent.
export function useSupplierChannelsByIds(args: { teamId: bigint | undefined; channelIds: bigint[] }) {
  const { teamId } = args;
  const channelIds = [...new Set(args.channelIds.filter((id) => id > 0n))].sort();

  return useQuery({
    queryKey: key.suppliers(teamId, { channelsByIds: channelIds.map(String).join(",") }),
    enabled: teamId !== undefined && channelIds.length > 0,
    queryFn: async () => {
      const res = await supplierChannelClient.supplierChannelByIds({ teamId: teamId!, ids: channelIds });

      return res.channels;
    },
  });
}

// One LIVE supplier, whichever team keeps it — the manage detail and the discover detail read the same
// record. A deleted or unknown id is NotFound.
export function useSupplier(args: { teamId: bigint | undefined; supplierId: bigint }) {
  const { teamId, supplierId } = args;

  return useQuery({
    queryKey: key.suppliers(teamId, { supplierId: supplierId.toString() }),
    enabled: teamId !== undefined && supplierId > 0n,
    queryFn: async () => {
      const res = await supplierClient.supplierDetail({ teamId: teamId!, supplierId });

      return res.supplier ? supplierRecord(res.supplier) : null;
    },
  });
}

// A supplier's WHOLE store list, in one large page — the 200 the contract allows. Kept for the Products tab: its store
// filter offers every store (SupplierStoreSelect), not the window the Channels tab shows.
// A supplier has a handful of stores, so the cap is not reached in practice.
//
// Kept as its OWN query rather than folded into useSupplier: the two fail independently (a store-list error
// does not blank the supplier), and merging them would make one request's failure hide the other's result.
export function useSupplierChannels(args: { teamId: bigint | undefined; supplierId: bigint }) {
  const { teamId, supplierId } = args;

  return useQuery({
    queryKey: key.suppliers(teamId, { supplierId: supplierId.toString(), channels: true }),
    enabled: teamId !== undefined && supplierId > 0n,
    queryFn: async () => {
      const res = await supplierChannelClient.supplierChannelList({
        teamId: teamId!,
        filter: { supplierId },
        dataRequest: supplierChannelRowData(),
        page: { page: 1, limit: 200 },
      });

      return channelsFromList(res.items, res.ids);
    },
  });
}

// ONE PAGE of a supplier's stores, searched and filtered ON THE SERVER — the Channels tab
// (the-channels-tab-searches-filters-and-pages). `q` matches the name, the link and the description;
// `channelType` UNSPECIFIED is every type.
export function useSupplierChannelPage(args: {
  teamId: bigint | undefined;
  supplierId: bigint;
  q: string;
  channelType: Marketplace;
  /** The page's Gudang terkait chip — only the stores whose goods were received there; 0n = every warehouse. */
  warehouseId?: bigint;
  /**
   * `ARCHIVED` is the Toko tab's fold *Toko pemasok di arsip (n)* (a-supplier-and-its-store-can-be-archived); unset is
   * the live stores — nothing is sent, as every store picker sends nothing.
   */
  status?: SupplierChannelStatus;
  page: number;
  pageSize: number;
}) {
  const { teamId, supplierId, q, channelType, page, pageSize } = args;
  const warehouseId = args.warehouseId ?? 0n;
  const status = args.status ?? SupplierChannelStatus.UNSPECIFIED;
  const statusPart = status === SupplierChannelStatus.UNSPECIFIED ? {} : { status };

  return useQuery({
    // A search, a type and a page refine the same question (HARD RULE 10) — the browser keeps the rows up
    // behind its RefreshOverlay while the next answer loads.
    ...listQuery,
    queryKey: key.suppliers(teamId, {
      supplierId: supplierId.toString(),
      channelsPaged: true,
      q,
      channelType,
      warehouseId: warehouseId.toString(),
      ...statusPart,
      page,
      pageSize,
    }),
    enabled: teamId !== undefined && supplierId > 0n,
    queryFn: async () => {
      const res = await supplierChannelClient.supplierChannelList({
        teamId: teamId!,
        filter: { supplierId, q, channelType, warehouseId, ...statusPart },
        dataRequest: supplierChannelRowData(),
        page: { page, limit: pageSize },
      });

      return {
        channels: channelsFromList(res.items, res.ids),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
      };
    },
  });
}

// Covers the list, the detail and the channels — they share the `suppliers` domain, and a channel
// write is a change to the supplier as the user understands it.
export function useInvalidateSuppliers() {
  const client = useQueryClient();

  return () => client.invalidateQueries({ queryKey: ["suppliers"] });
}

// ── Writes (#177) ───────────────────────────────────────────────────────────────────────────────
//
// A mutation DECLARES WHAT IT INVALIDATES, here, beside the query it makes stale — see
// src/expenses/queries.ts for the full argument. In this domain it also removes a duplication: the
// list page, the detail page and both dialogs each wired their own `onDone`, so four places had to
// agree about what a supplier write makes stale, and only three of them were even looking at the
// channels.
//
// The split is deliberate: the hook owns the CACHE, the component owns the UX (the toast, closing the
// dialog, showing the error). `onSuccess` RETURNS the invalidation promise so TanStack awaits it and
// the dialog does not close a beat before the row appears.
//
// ONLY `suppliers` is invalidated by any of these, and that is worth stating because a supplier looks
// like it should reach further. It does not:
//
//   - A RestockRequest stores `supplier_id` alone (restock_request.proto) — no denormalised name — so
//     renaming a supplier cannot stale a cached restock row.
//   - SupplierSelect, which shows a supplier's name outside this domain, reads `useSupplierOptions` above (#121) —
//     under this same `suppliers` prefix, so a supplier added, renamed or deleted reaches every picker already open.
//   - The restock screens DO cache one, but through `useSuppliersByIds` above — so it sits under this
//     same `suppliers` prefix and a rename already reaches it.
//
// A channel write invalidates the whole `suppliers` prefix rather than just the channel list, because
// the channels are read as part of the supplier: the detail page's queries share the prefix, and
// splitting the invalidation would buy one avoided refetch in exchange for a rule to remember.

interface SaveSupplierVars extends SupplierFields {
  teamId: bigint;
  /** Set to correct an existing supplier; omitted to add one. */
  supplierId?: bigint;
}

// Add or correct a supplier. One hook for both, because the edit form IS the record re-opened — the
// same reason SupplierFormDialog serves both.
export function useSaveSupplier() {
  const invalidate = useInvalidateSuppliers();

  return useMutation({
    mutationFn: async ({ teamId, supplierId, ...fields }: SaveSupplierVars) =>
      supplierId === undefined
        ? await supplierClient.supplierCreate(supplierCreateRequest(teamId, fields))
        : await supplierClient.supplierUpdate(supplierUpdateRequest(teamId, supplierId, fields)),
    onSuccess: () => invalidate(),
  });
}

// SOFT (a-deleted-supplier-is-kept-for-its-figures): the supplier leaves every list and picker, and a past
// restock still reads its name through SupplierByIds.
export function useDeleteSupplier() {
  const invalidate = useInvalidateSuppliers();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; supplierId: bigint }) => supplierClient.supplierDelete(vars),
    onSuccess: () => invalidate(),
  });
}

interface SaveSupplierChannelVars extends ChannelFields {
  teamId: bigint;
  /**
   * The supplier the channel hangs off. Only sent on CREATE — an update names the channel directly,
   * and a channel never moves between suppliers, so the id is not part of an edit.
   */
  supplierId: bigint;
  /** Set to correct an existing channel; omitted to add one. */
  channelId?: bigint;
}

export function useSaveSupplierChannel() {
  const invalidate = useInvalidateSuppliers();

  return useMutation({
    mutationFn: async ({ teamId, channelId, supplierId, ...fields }: SaveSupplierChannelVars) =>
      channelId === undefined
        ? await supplierChannelClient.supplierChannelCreate(channelCreateRequest(teamId, supplierId, fields))
        : await supplierChannelClient.supplierChannelUpdate(channelUpdateRequest(teamId, channelId, fields)),
    onSuccess: () => invalidate(),
  });
}

// SOFT too (a-store-delete-is-soft-too): the store leaves the Channels tab; a restock line still finds it.
export function useDeleteSupplierChannel() {
  const invalidate = useInvalidateSuppliers();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; channelId: bigint }) =>
      supplierChannelClient.supplierChannelDelete(vars),
    onSuccess: () => invalidate(),
  });
}

// ── The archive (a-supplier-and-its-store-can-be-archived) ─────────────────────────────────────────
//
// Four writes, each scoped by `teamId` = the team that KEEPS the supplier — the selling team's own pages pass their own
// team; the admin team's page (the-admin-team-manages-every-teams-suppliers) passes the supplier's team, never its own,
// and the server lets its two roles through on a selling team's scope only. They invalidate as the deletes do: the whole
// `suppliers` prefix — the live list, the archive, the page, its Toko tab and its fold, and every picker (an archived
// supplier or store leaves them all; useSupplierOptions and the restock popup's reads sit under the same prefix).

/** *Arsipkan* — out of the live list, Discover and every picker, with its stores; under *Arsip Pemasok*. */
export function useArchiveSupplier() {
  const invalidate = useInvalidateSuppliers();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; supplierId: bigint }) => supplierClient.supplierArchive(vars),
    onSuccess: () => invalidate(),
  });
}

/** *Keluarkan dari Arsip* — back in the lists with exactly the stores that were live. A live one answers NotFound. */
export function useUnarchiveSupplier() {
  const invalidate = useInvalidateSuppliers();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; supplierId: bigint }) => supplierClient.supplierUnarchive(vars),
    onSuccess: () => invalidate(),
  });
}

/** A store's *Arsipkan* — out of the store pickers and the Toko tab's live list, into its fold. */
export function useArchiveSupplierChannel() {
  const invalidate = useInvalidateSuppliers();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; channelId: bigint }) => supplierChannelClient.supplierChannelArchive(vars),
    onSuccess: () => invalidate(),
  });
}

/** A store's *Keluarkan dari Arsip* — back among the live stores. A live one answers NotFound. */
export function useUnarchiveSupplierChannel() {
  const invalidate = useInvalidateSuppliers();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; channelId: bigint }) => supplierChannelClient.supplierChannelUnarchive(vars),
    onSuccess: () => invalidate(),
  });
}
