import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { supplierClient } from "../../api/clients";
import { key, listQuery, referenceQuery } from "../../api/queryClient";
import { rereadOnReturnWhileEmpty } from "../../api/rereadOnReturn";
import type { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { SupplierListScope, SupplierStatus } from "../../gen/warehouse/supplier/v1/supplier_pb";
import { teamsByIdsQuery } from "../teams/queries";
import {
  type SupplierChannelRecord,
  type SupplierRecord,
  supplierChannelsFromList,
  supplierListRowData,
  supplierListWithChannelsData,
  supplierRecord,
  suppliersFromList,
} from "./adapt";
import { figureBand } from "./figureRanges";
import { suppliersByIdsQuery } from "./queries";
import { type FigureRangePicks, NO_FIGURE_RANGES } from "./SupplierRangeFilter";

// DISCOVER SUPPLIERS — every selling team's suppliers, searched across teams (discover-searches-every-teams-suppliers,
// another-team-sees-everything-of-a-supplier). The manage page lists the suppliers a team keeps; this is the
// other question — "who sells this, anywhere in the company?".
//
// Served by supplier_service: SupplierList with the EVERY_TEAM scope, and SupplierDetail, which answers for any
// team's live supplier. The owning team's NAME is not something supplier_service knows — it holds a team id —
// so it is resolved through team_service's TeamByIds, sharing the teams cache (teamsByIdsQuery).
//
// The restock form's supplier popup reads the same page in two halves, one per tab
// (the-supplier-popup-has-my-supplier-and-other-supplier-tabs): `scope` OWN for My Supplier, OTHER_TEAMS for Other
// Supplier. Absent = EVERY_TEAM, Discover's.
//
// ⚠ So the search does NOT reach the team's name. `q` matches the supplier's name, address and contact and
// its live stores' names, on the server; the team is picked instead, as `owner_team_id`
// (discover-filters-by-the-team-that-keeps-it).

/** A supplier and the team that keeps it. */
export interface OwnedSupplier extends SupplierRecord {
  /** "" when the name could not be resolved — TeamItem then reads "Team #<id>". */
  teamName: string;
}

/** A discover row: the supplier, its team, and its live stores (the list's CHANNELS slice). */
export interface DiscoverSupplier extends OwnedSupplier {
  channels: SupplierChannelRecord[];
}

export interface DiscoverQuery {
  /** Matched against the supplier's name, address and contact, and its live stores' names. */
  q: string;
  /** Whose suppliers: absent = `EVERY_TEAM` (Discover); the restock popup's tabs ask `OWN` and `OTHER_TEAMS`. */
  scope?: SupplierListScope;
  /** `UNSPECIFIED` = any; otherwise suppliers with at least one live store of this type. */
  channelType: Marketplace;
  /** The team that keeps the supplier; `0n` = any team. */
  ownerTeamId: bigint;
  /** Terjual and Siap's range pills, the supplier list's (discover-shows-the-same-figures-and-filters); absent = Semua. */
  ranges?: FigureRangePicks;
  /** The Gudang filter — the suppliers whose goods were received there (`the-warehouse-filters-before-the-team`); `0n` /
   * absent = any warehouse. Only the rows narrow, never the figures (`the-warehouse-filter-narrows-only-the-rows`). */
  warehouseId?: bigint;
  /** Which list — absent / `UNSPECIFIED` = the live suppliers (every caller but one); `ARCHIVED` = the admin team's
   *  *Arsip Pemasok* (a-supplier-and-its-store-can-be-archived). Sent only when set, so every other key and request is
   *  byte-for-byte what it was. */
  status?: SupplierStatus;
  page: number;
  pageSize: number;
}

/**
 * Team id → name, best-effort: a name is a label, so a failed lookup leaves the rows standing with TeamItem's
 * "Team #<id>" rather than failing the whole read.
 */
async function teamNames(client: QueryClient, teamIds: bigint[]): Promise<{ [id: string]: string }> {
  if (!teamIds.some((id) => id > 0n)) {
    return {};
  }

  try {
    const teams = await client.fetchQuery(teamsByIdsQuery(teamIds));
    const out: { [id: string]: string } = {};
    for (const [id, team] of Object.entries(teams)) {
      out[id] = team.name;
    }
    return out;
  } catch {
    return {};
  }
}

/** One page of every team's suppliers, with their teams' names and their live stores. */
export type DiscoverPage = { suppliers: DiscoverSupplier[]; totalItems: number };

/** The status as it rides in a request or a key — nothing at all unless one was asked for. */
function statusOf(status: SupplierStatus | undefined): { status?: SupplierStatus } {
  return status === undefined || status === SupplierStatus.UNSPECIFIED ? {} : { status };
}

export async function fetchDiscoverPage(client: QueryClient, teamId: bigint, query: DiscoverQuery): Promise<DiscoverPage> {
  const { q, channelType, ownerTeamId, page, pageSize } = query;
  const scope = query.scope ?? SupplierListScope.EVERY_TEAM;
  const ranges = query.ranges ?? NO_FIGURE_RANGES;
  const warehouseId = query.warehouseId ?? 0n;
  const statusPart = statusOf(query.status);

  const res = await supplierClient.supplierList({
    teamId,
    filter: {
      q,
      scope,
      channelType,
      ownerTeamId,
      // Narrowed on the server, before the page (the-range-pills-are-a-fixed-set, the-warehouse-filters-before-the-team).
      sold: figureBand("sold", ranges.sold),
      ready: figureBand("ready", ranges.ready),
      warehouseId,
      ...statusPart,
    },
    dataRequest: supplierListWithChannelsData(),
    page: { page, limit: pageSize },
  });

  const rows = suppliersFromList(res.items, res.ids);
  const channels = supplierChannelsFromList(res.items);
  const names = await teamNames(client, rows.map((s) => s.teamId));

  const suppliers: DiscoverSupplier[] = rows.map((s) => ({
    ...s,
    teamName: names[s.teamId.toString()] ?? "",
    channels: channels.get(s.id.toString()) ?? [],
  }));

  return { suppliers, totalItems: Number(res.pageInfo?.totalItems ?? 0n) };
}

/**
 * `rereadOnReturn` — while a page comes back EMPTY, it is read again when the person returns to the tab: the restock
 * form's supplier popup, with nothing to list, sends them to make a supplier in a new tab, and it must be listed on
 * return (the-supplier-popup-points-to-create-supplier-when-none-exists, a-helper-link-opens-a-new-tab). A function is
 * asked at that moment as well — the popup's two tabs re-read only while BOTH are empty.
 */
export function useDiscoverSuppliers(
  args: { teamId: bigint | undefined; rereadOnReturn?: boolean | (() => boolean) } & DiscoverQuery,
) {
  const { teamId, q, channelType, ownerTeamId, page, pageSize, rereadOnReturn = false } = args;
  const scope = args.scope ?? SupplierListScope.EVERY_TEAM;
  const ranges = args.ranges ?? NO_FIGURE_RANGES;
  const warehouseId = args.warehouseId ?? 0n;
  const status = args.status;
  const client = useQueryClient();

  return useQuery({
    // A search, a filter and a page refine the same question (HARD RULE 10).
    ...listQuery,
    // ⚠ The CALLER's team stays in the key even though the answer spans every team — it is the scope the
    // request is authorised in, and two callers must never share a cached answer.
    queryKey: key.suppliers(teamId, {
      discover: true,
      scope,
      q,
      channelType,
      ownerTeamId: ownerTeamId.toString(),
      sold: ranges.sold,
      ready: ranges.ready,
      warehouse: warehouseId.toString(),
      ...statusOf(status),
      page,
      pageSize,
    }),
    enabled: teamId !== undefined,
    ...(rereadOnReturn
      ? {
          refetchOnWindowFocus: rereadOnReturnWhileEmpty(
            (found: DiscoverPage) =>
              found.suppliers.length === 0 && (typeof rereadOnReturn === "function" ? rereadOnReturn() : true),
          ),
        }
      : {}),
    queryFn: () =>
      fetchDiscoverPage(client, teamId!, { q, scope, channelType, ownerTeamId, ranges, warehouseId, status, page, pageSize }),
  });
}

// A KNOWN FEW SUPPLIERS, each with its team's name, in the order asked — a picker held to them (Kirim Ulang's default,
// held to the suppliers its restock names). SupplierByIds, so a supplier deleted since is still offered, marked; one read
// for all of them, the teams' names through the shared teams cache. A picker's read (`referenceQuery`).
export function useOwnedSuppliersByIds(args: { teamId: bigint | undefined; supplierIds: bigint[] }) {
  const { teamId } = args;
  const client = useQueryClient();
  const ids = [...new Set(args.supplierIds.filter((id) => id > 0n))];

  return useQuery({
    ...referenceQuery,
    queryKey: key.suppliers(teamId, { ownedByIds: ids.map(String).join(",") }),
    enabled: teamId !== undefined && ids.length > 0,
    queryFn: async (): Promise<OwnedSupplier[]> => {
      const found = await client.fetchQuery(suppliersByIdsQuery(teamId, ids));
      const rows = ids.flatMap((id) => {
        const s = found.get(id.toString());
        return s ? [s] : [];
      });
      const names = await teamNames(client, rows.map((s) => s.teamId));

      return rows.map((s) => ({ ...s, teamName: names[s.teamId.toString()] ?? "" }));
    },
  });
}

// One supplier, whoever keeps it, and its team's name. Its stores are the detail's own reads — the Channels
// tab pages them on the server, and the Products tab reads the whole list (features/suppliers/queries.ts).
export function useDiscoverSupplier(args: { teamId: bigint | undefined; supplierId: bigint }) {
  const { teamId, supplierId } = args;
  const client = useQueryClient();

  return useQuery({
    queryKey: key.suppliers(teamId, { discover: supplierId.toString() }),
    enabled: teamId !== undefined && supplierId > 0n,
    queryFn: async (): Promise<OwnedSupplier | null> => {
      const res = await supplierClient.supplierDetail({ teamId: teamId!, supplierId });
      if (!res.supplier) {
        return null;
      }

      const supplier = supplierRecord(res.supplier);
      const names = await teamNames(client, [supplier.teamId]);

      return { ...supplier, teamName: names[supplier.teamId.toString()] ?? "" };
    },
  });
}

/**
 * A SUPPLIER PICKER'S SEARCH across every team (the EVERY_TEAM scope, Discover's) — for a reader with no suppliers of its
 * own that still meets other teams' ones: a warehouse holds several sellers' stock, each batch naming its seller's
 * supplier (only-a-selling-team-has-suppliers). Server-side, at least 2 characters, ten at a time, each with the team
 * that keeps it; a pickers' read (`referenceQuery`), so nobody works from it.
 */
export function useSupplierSearch(args: { teamId: bigint; q: string }) {
  const { teamId, q } = args;
  const client = useQueryClient();

  return useQuery({
    ...referenceQuery,
    queryKey: key.suppliers(teamId, { discover: true, search: q }),
    enabled: q.length >= 2 && teamId > 0n,
    queryFn: async (): Promise<OwnedSupplier[]> => {
      const res = await supplierClient.supplierList({
        teamId,
        filter: { q, scope: SupplierListScope.EVERY_TEAM },
        dataRequest: supplierListRowData(),
        page: { page: 1, limit: 10 },
      });
      const rows = suppliersFromList(res.items, res.ids);
      const names = await teamNames(client, rows.map((s) => s.teamId));

      return rows.map((s) => ({ ...s, teamName: names[s.teamId.toString()] ?? "" }));
    },
  });
}
