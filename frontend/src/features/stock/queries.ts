import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { stockAdjustmentClient, stockMoveClient, stockRackClient, stockRestockClient, stockSkuClient } from "../../api/clients";
import { coversOf, ownerNames } from "../products/queries";
import { key, listQuery, referenceQuery } from "../../api/queryClient";
import type { SortState } from "../../components/chrome/SortableHeader";
import { CommonSortType } from "../../gen/warehouse/common/v1/list_pb";
import {
  type Rack,
  type RackHistory,
  type RackHistoryGroup,
  type RackListResponse,
  RackListDataType,
  RackRowSort,
} from "../../gen/warehouse/stock/v1/rack_pb";
import type { MessageInitShape } from "@bufbuild/protobuf";
import type { StockAdjustRequestSchema } from "../../gen/warehouse/stock/v1/adjustment_pb";
import type { RackMoveRequestSchema, RackStockListResponse } from "../../gen/warehouse/stock/v1/move_pb";
import { WHO_FILTER_SIZE, peopleFor } from "../users/queries";
import type {
  RestockArriveRequestSchema,
  RestockListFilterSchema,
  RestockCreateRequestSchema,
  RestockPlaceRequestSchema,
  RestockStatus,
} from "../../gen/warehouse/stock/v1/restock_pb";

// stock_service — Thoni's design (docs/business/stock_thoni/), served by backend/services/stock_service; in Storybook
// .storybook/stockStub.ts answers these calls.

// ── racks ─────────────────────────────────────────────────────────────────────────────────────────

export type RackSortKey = "skuCount" | "skuSum" | "createdAt" | "name";

const RACK_SORT: Record<RackSortKey, RackRowSort> = {
  skuCount: RackRowSort.SKU_COUNT,
  skuSum: RackRowSort.SKU_SUM,
  createdAt: RackRowSort.CREATED_AT,
  name: RackRowSort.NAME,
};

function racksFrom(res: RackListResponse): Rack[] {
  let m: { [id: string]: Rack } = {};
  for (const it of res.items) {
    if (it.d.case === "rack") m = it.d.value.mapData;
  }
  return res.ids.map((id) => m[id.toString()]).filter((r): r is Rack => !!r);
}

async function listRacks(args: {
  warehouseId: bigint;
  q: string;
  emptyOnly?: boolean;
  sort?: SortState<RackSortKey> | null;
  page: number;
  pageSize: number;
}) {
  const { warehouseId, q, emptyOnly = false, sort = null, page, pageSize } = args;
  const res = await stockRackClient.rackList({
    warehouseId,
    filter: { q, emptyOnly },
    sort: sort
      ? {
          sortType: sort.dir === "desc" ? CommonSortType.DESC : CommonSortType.ASC,
          s: { case: "rack", value: RACK_SORT[sort.by] },
        }
      : undefined,
    dataRequest: [RackListDataType.RACK],
    page: { page, limit: pageSize },
  });

  return { racks: racksFrom(res), totalItems: Number(res.pageInfo?.totalItems ?? 0n) };
}

/** The warehouse's racks — the management list. `null` sort = the list's own order, by name. */
export function useStockRacks(args: {
  warehouseId: bigint | undefined;
  q: string;
  emptyOnly: boolean;
  sort: SortState<RackSortKey> | null;
  page: number;
  pageSize: number;
}) {
  const { warehouseId, q, emptyOnly, sort, page, pageSize } = args;

  return useQuery({
    ...listQuery,
    queryKey: key.stockRacks(warehouseId, {
      list: true,
      q,
      emptyOnly,
      sort: sort ? `${sort.by}:${sort.dir}` : "",
      page,
      pageSize,
    }),
    enabled: warehouseId !== undefined,
    queryFn: () => listRacks({ warehouseId: warehouseId!, q, emptyOnly, sort, page, pageSize }),
  });
}

/** The rack PICKER feed — a search, read to choose a rack, so it is reference data (one page of 20). */
export function useStockRackOptions(warehouseId: bigint | undefined, q: string) {
  return useQuery({
    ...referenceQuery,
    queryKey: key.stockRacks(warehouseId, { options: true, q }),
    enabled: warehouseId !== undefined,
    queryFn: async () => (await listRacks({ warehouseId: warehouseId!, q, page: 1, pageSize: 20 })).racks,
  });
}

export function useSaveStockRack() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: async (vars: { warehouseId: bigint; rackId?: bigint; name: string; imageUrl?: string }) => {
      const { warehouseId, rackId, name, imageUrl } = vars;
      if (rackId === undefined) {
        await stockRackClient.rackCreate({ warehouseId, name, imageUrl });
        return;
      }
      await stockRackClient.rackUpdate({ warehouseId, rackId, name, imageUrl });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["stockRacks"] }),
  });
}

// ── moving between racks ──────────────────────────────────────────────────────────────────────────

/** One SKU on one rack — what a move may take. */
export interface RackStockRow {
  rackId: bigint;
  rackName: string;
  skuId: bigint;
  teamId: bigint;
  productCode: string;
  name: string;
  ownerName: string;
  imageUrl: string;
  good: bigint;
  broken: bigint;
  /** Unix seconds — when the oldest of these units was put away. */
  oldestAt?: bigint;
}

export const RACK_STOCK_LIMIT = 200;

/** What a rack holds (`rackId`), or the racks holding one SKU (`skuId`); 0n = any. Filed under stockRacks, so every write refreshes it. */
export function useRackStock(args: { warehouseId: bigint; rackId: bigint; skuId: bigint; enabled: boolean }) {
  const { warehouseId, rackId, skuId, enabled } = args;
  const client = useQueryClient();

  return useQuery({
    queryKey: key.stockRacks(warehouseId, { stock: true, rack: rackId.toString(), sku: skuId.toString() }),
    enabled,
    queryFn: async () => {
      const res = await stockMoveClient.rackStockList({ warehouseId, rackId, skuId, page: { page: 1, limit: RACK_STOCK_LIMIT } });
      return rackStockRows(client, warehouseId, res);
    },
  });
}

/** The rows with their owners' names and pictures. */
async function rackStockRows(client: QueryClient, warehouseId: bigint, res: RackStockListResponse) {
  const [owners, covers] = await Promise.all([
    ownerNames(client, res.rows.map((r) => r.teamId)),
    coversOf(warehouseId, res.rows.map((r) => r.skuId)),
  ]);
  const rows: RackStockRow[] = res.rows.map((r) => ({
    rackId: r.rackId,
    rackName: r.rackName,
    skuId: r.skuId,
    teamId: r.teamId,
    productCode: r.productCode,
    name: r.name,
    ownerName: owners[r.teamId.toString()] ?? "",
    imageUrl: covers.get(r.skuId.toString()) ?? "",
    good: r.good,
    broken: r.broken,
    oldestAt: r.oldestAt?.seconds,
  }));
  return { rows, totalItems: Number(res.pageInfo?.totalItems ?? 0n) };
}

// ── one rack's page ───────────────────────────────────────────────────────────────────────────────

// Filed under stockRacks, as everything read off a rack: a move, an adjustment or a rename refreshes the open page.

/** One rack and its good and broken units. A by-id read: the plain default, never `listQuery`. */
export function useStockRack(warehouseId: bigint | undefined, rackId: bigint) {
  return useQuery({
    queryKey: key.stockRacks(warehouseId, { detail: rackId.toString() }),
    enabled: warehouseId !== undefined && rackId > 0n,
    queryFn: () => stockRackClient.rackDetail({ warehouseId: warehouseId!, rackId }),
  });
}

/** What one rack holds, searched and paged. */
export function useRackContents(args: { warehouseId: bigint; rackId: bigint; q: string; page: number; pageSize: number }) {
  const { warehouseId, rackId, q, page, pageSize } = args;
  const client = useQueryClient();

  return useQuery({
    ...listQuery,
    queryKey: key.stockRacks(warehouseId, { contents: rackId.toString(), q, page, pageSize }),
    queryFn: async () =>
      rackStockRows(client, warehouseId, await stockMoveClient.rackStockList({ warehouseId, rackId, q, page: { page, limit: pageSize } })),
  });
}

/** The restocks one SKU's units on a rack came in with, oldest first. */
export function useRackArrivals(args: { warehouseId: bigint; rackId: bigint; skuId: bigint }) {
  const { warehouseId, rackId, skuId } = args;

  return useQuery({
    queryKey: key.stockRacks(warehouseId, { arrivals: rackId.toString(), sku: skuId.toString() }),
    queryFn: async () => {
      const res = await stockRackClient.rackArrivalList({ warehouseId, rackId, skuId, page: { page: 1, limit: 50 } });
      return { rows: res.rows, totalItems: Number(res.pageInfo?.totalItems ?? 0n) };
    },
  });
}

export type RackHistoryRow = RackHistory & { imageUrl: string };

/** What changed a rack's units, newest first. */
export function useRackHistory(args: {
  warehouseId: bigint;
  rackId: bigint;
  group: RackHistoryGroup;
  page: number;
  pageSize: number;
}) {
  const { warehouseId, rackId, group, page, pageSize } = args;

  return useQuery({
    ...listQuery,
    queryKey: key.stockRacks(warehouseId, { history: rackId.toString(), group, page, pageSize }),
    queryFn: async () => {
      const res = await stockRackClient.rackHistoryList({ warehouseId, rackId, group, page: { page, limit: pageSize } });
      const covers = await coversOf(warehouseId, res.rows.map((r) => r.skuId));
      const rows: RackHistoryRow[] = res.rows.map((r) => ({ ...r, imageUrl: covers.get(r.skuId.toString()) ?? "" }));
      return { rows, totalItems: Number(res.pageInfo?.totalItems ?? 0n) };
    },
  });
}

export function useMoveRackStock() {
  const invalidate = useInvalidateStock();

  return useMutation({
    mutationFn: (req: MessageInitShape<typeof RackMoveRequestSchema>) => stockMoveClient.rackMove(req),
    // A refusal too: it means the rack no longer holds what the dialog shows.
    onSettled: () => invalidate(),
  });
}

/** Goods on a rack broken, lost or found again (adjustment_flow.md). */
export function useAdjustStock() {
  const invalidate = useInvalidateStock();

  return useMutation({
    mutationFn: (req: MessageInitShape<typeof StockAdjustRequestSchema>) => stockAdjustmentClient.stockAdjust(req),
    // A refusal too: it means the rack no longer holds what the dialog shows.
    onSettled: () => invalidate(),
  });
}

// ── restocks ──────────────────────────────────────────────────────────────────────────────────────

/** The current team's restocks — its own for a selling team, the incoming ones for a warehouse. Newest first. */
/** The list filter beyond q and statuses (restock_flow.md "Cari restock") — every id 0n = any, a unix bound 0n = none. */
export type StockRestockFilter = Omit<MessageInitShape<typeof RestockListFilterSchema>, "q" | "statuses" | "$typeName">;

export function useStockRestocks(args: {
  teamId: bigint | undefined;
  q: string;
  statuses: RestockStatus[];
  /** fromTeamId: a warehouse narrowing its inbound list to one selling team; warehouseId: a team narrowing to one destination. */
  filter?: StockRestockFilter;
  page: number;
  pageSize: number;
}) {
  const { teamId, q, statuses, filter = {}, page, pageSize } = args;

  return useQuery({
    ...listQuery,
    queryKey: key.stockRestocks(teamId, {
      list: true,
      q,
      statuses: statuses.join(","),
      // bigints do not JSON-serialise; the key only needs to tell two filters apart.
      filter: JSON.stringify(filter, (_k, v) => (typeof v === "bigint" ? v.toString() : v)),
      page,
      pageSize,
    }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await stockRestockClient.restockList({
        teamId: teamId!,
        filter: { ...filter, q, statuses },
        page: { page, limit: pageSize },
      });
      return { restocks: res.items, totalItems: Number(res.pageInfo?.totalItems ?? 0n) };
    },
  });
}

// ── what a warehouse holds ────────────────────────────────────────────────────────────────────────

/** One SKU of the warehouse's Produk (Thoni) list, with its owner's name. */
export interface StockSkuRow {
  skuId: bigint;
  teamId: bigint;
  productCode: string;
  name: string;
  archived: boolean;
  ownerName: string;
  /** The product picture (the card view shows it); empty when it has none. */
  imageUrl: string;
  ready: bigint;
  ongoing: bigint;
  broken: bigint;
  lost: bigint;
}

/** Every SKU the warehouse has a statement for (SkuList), by name, paged — each with its owner. */
export function useStockSkus(args: { warehouseId: bigint | undefined; q: string; page: number; pageSize: number }) {
  const { warehouseId, q, page, pageSize } = args;
  const client = useQueryClient();

  return useQuery({
    ...listQuery,
    // Refetched when the window regains focus, too (owner, 2026-11-18: *"aktifkan refetch on window focus pada halaman
    // produk"*) — the one list that overrides the app's default (HARD RULE 10): coming back to the tab shows the shelf now.
    refetchOnWindowFocus: true,
    queryKey: key.stockSkus(warehouseId, { q, page, pageSize }),
    enabled: warehouseId !== undefined,
    queryFn: async () => {
      const res = await stockSkuClient.skuList({ warehouseId: warehouseId!, q, page: { page, limit: pageSize } });
      const [owners, covers] = await Promise.all([
        ownerNames(client, res.skus.map((s) => s.teamId)),
        // Read in BOTH views: one key for the table and the cards, so switching view refetches nothing and never shows
        // the cards first without their pictures (it flickered: package, skeleton, picture).
        coversOf(warehouseId!, res.skus.map((s) => s.skuId), true),
      ]);

      const rows: StockSkuRow[] = res.skus.map((s) => ({
        skuId: s.skuId,
        teamId: s.teamId,
        productCode: s.productCode,
        name: s.name,
        archived: s.archived,
        ownerName: owners[s.teamId.toString()] ?? "",
        imageUrl: covers.get(s.skuId.toString()) ?? "",
        ready: s.stockReady,
        ongoing: s.stockOngoing,
        broken: s.stockBroken,
        lost: s.stockLost,
      }));

      return { rows, totalItems: Number(res.pageInfo?.totalItems ?? 0n) };
    },
  });
}

// The "dibuat oleh" filter's people — whoever raised a restock this team may list (a-who-filter-lists-the-people-on-its-rows).
export function useStockRestockCreators(teamId: bigint | undefined) {
  return useQuery({
    ...referenceQuery,
    queryKey: key.stockRestocks(teamId, { creators: true }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await stockRestockClient.restockCreatorList({ teamId: teamId!, page: { page: 1, limit: WHO_FILTER_SIZE } });
      return peopleFor(res.userIds);
    },
  });
}

/** One restock, read by the current team. A by-id read: the plain default, never `listQuery`. */
export function useStockRestock(teamId: bigint | undefined, txId: bigint) {
  return useQuery({
    queryKey: key.stockRestocks(teamId, { detail: txId.toString() }),
    enabled: teamId !== undefined && txId > 0n,
    queryFn: () => stockRestockClient.restockDetail({ teamId: teamId!, txId }),
  });
}

// A restock write moves a status and, at the placement, what racks hold — both lists go stale.
function useInvalidateStock() {
  const client = useQueryClient();

  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["stockRestocks"] }),
      client.invalidateQueries({ queryKey: ["stockRacks"] }),
      client.invalidateQueries({ queryKey: ["stockSkus"] }),
    ]);
}

export function useCreateStockRestock() {
  const invalidate = useInvalidateStock();

  return useMutation({
    mutationFn: (req: MessageInitShape<typeof RestockCreateRequestSchema>) => stockRestockClient.restockCreate(req),
    onSuccess: () => invalidate(),
  });
}

export function useArriveStockRestock() {
  const invalidate = useInvalidateStock();

  return useMutation({
    mutationFn: (req: MessageInitShape<typeof RestockArriveRequestSchema>) => stockRestockClient.restockArrive(req),
    onSuccess: () => invalidate(),
  });
}

export function usePlaceStockRestock() {
  const invalidate = useInvalidateStock();

  return useMutation({
    mutationFn: (req: MessageInitShape<typeof RestockPlaceRequestSchema>) => stockRestockClient.restockPlace(req),
    onSuccess: () => invalidate(),
  });
}

export function useCancelStockRestock() {
  const invalidate = useInvalidateStock();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; txId: bigint }) => stockRestockClient.restockCancel(vars),
    onSuccess: () => invalidate(),
  });
}

