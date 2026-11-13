import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { stockRackClient, stockRestockClient } from "../../api/clients";
import { key, listQuery, referenceQuery } from "../../api/queryClient";
import type { SortState } from "../../components/chrome/SortableHeader";
import { CommonSortType } from "../../gen/warehouse/common/v1/list_pb";
import {
  type Rack,
  type RackListResponse,
  RackListDataType,
  RackRowSort,
} from "../../gen/warehouse/stock/v1/rack_pb";
import type { MessageInitShape } from "@bufbuild/protobuf";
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

