import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { foundRequestClient } from "../../api/clients";
import { key, listQuery } from "../../api/queryClient";
import {
  type FoundRequest,
  FoundRequestApproveBlock,
  FoundRequestListDataType,
  type FoundRequestListResponse,
  FoundRequestStatus,
} from "../../gen/warehouse/inventory/v1/found_request_pb";
import type { Product } from "../../gen/warehouse/product/v1/product_pb";
import type { Team } from "../../gen/warehouse/team/v1/team_pb";
import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { productsNamed } from "../racks/queries";
import { teamsByIdsQuery } from "../teams/queries";
import { fetchActors } from "../users/queries";
import { useInvalidateStock } from "./queries";

// A unit FOUND at the shelf outside a stock count waits for the warehouse Owner or Admin
// (an-adjust-found-waits-for-the-owner-or-admin): the Adjust dialog's found — and staff's Report Found on the rack page
// (staff-may-report-a-found) — writes a request through FoundRequestCreate, and the approval list decides it. Served by
// FoundRequestService; Storybook's stub (.storybook/foundRequestStub.ts) plays the same rules.
//
// Everything here lives under `key.foundRequests`, so a report, an approval, a rejection or a withdrawal — and a stock
// count's finalize, which settles the requests it counted (a-count-settles-the-found-it-counted) — refreshes the list
// AND the menu's count of the waiting ones together.

const hasNextOf = (info: { currentPage: number; totalPage: number } | undefined) =>
  info ? info.currentPage < info.totalPage : false;

export function foundRequestsFromList(res: FoundRequestListResponse): FoundRequest[] {
  let m: { [k: string]: FoundRequest } = {};
  for (const it of res.items) if (it.d.case === "request") m = it.d.value.mapData;
  return res.ids.map((id) => m[id.toString()]).filter((r): r is FoundRequest => r !== undefined);
}

/** One page of the found list as it is drawn: the requests, and what each names — its people, its owner, its product. */
export interface FoundRequestPage {
  requests: FoundRequest[];
  /** Who reported and who decided each, by user id. */
  actors: Map<string, PublicUser>;
  /** The owning team of each, by team id — an id it could not name is absent. */
  teams: { [id: string]: Team };
  /** The catalogue's product of each, by product id, for its picture — an id it could not name is absent. */
  products: Map<string, Product>;
  hasNext: boolean;
}

// The owning teams of a page — a name lookup through the shared entry (teamsByIdsQuery, a referenceQuery). Best-effort, no
// retry: a team is decoration, and the rows should not wait a second for one — every row keeps its own fallback.
async function ownersNamed(client: QueryClient, ids: bigint[]): Promise<{ [id: string]: Team }> {
  if (!ids.some((id) => id > 0n)) return {};

  try {
    return await client.fetchQuery({ ...teamsByIdsQuery(ids), retry: false });
  } catch {
    return {};
  }
}

/**
 * The warehouse's found requests of one status (UNSPECIFIED = every one), newest report first — with what each row names.
 *
 * WHAT A ROW NAMES IS READ SIDE BY SIDE, once the page of requests is known (#134, the-speed-audits-old-findings-are-fixed-
 * smallest-first): who reported and who decided each (UserByIDs), the owning team (TeamByIds) and the product's picture
 * (ProductByIds) each need only the requests. The teams and pictures were the page's own reads of the rows, so they waited
 * for the people too — the speed audit's FoundRequestList → UserByIDs → TeamByIds / ProductByIds. Committed together
 * with the rows, so a row arrives named, as it always did, and a page turn keeps the last page up until the next is
 * whole (`listQuery`). The teams and pictures are name lookups — kept for a while (`referenceQuery`, as the rack page's
 * shelf names its products, productsNamed), best-effort, a failed one leaving the row its snapshot and placeholder.
 */
export function useFoundRequests(args: {
  teamId: bigint | undefined;
  status: FoundRequestStatus;
  page: number;
  pageSize: number;
}) {
  const { teamId, status, page, pageSize } = args;
  const client = useQueryClient();

  return useQuery({
    queryKey: key.foundRequests(teamId, { status, page, pageSize }),
    ...listQuery,
    enabled: teamId !== undefined,
    queryFn: async (): Promise<FoundRequestPage> => {
      const res = await foundRequestClient.foundRequestList({
        teamId: teamId!,
        filter: { status },
        dataRequest: [FoundRequestListDataType.REQUEST],
        page: { page, limit: pageSize },
      });
      const requests = foundRequestsFromList(res);

      const [actors, teams, products] = await Promise.all([
        // Who reported and who decided each, resolved once for the page.
        fetchActors(requests.flatMap((r) => [r.reportedById, r.decidedById])),
        ownersNamed(client, requests.map((r) => r.teamId)),
        // The pictures — one read for the page's products, any team's (a warehouse holds several sellers' goods).
        productsNamed(client, teamId!, requests.map((r) => r.productId)),
      ]);

      return { requests, actors, teams, products, hasNext: hasNextOf(res.pageInfo) };
    },
  });
}

/**
 * THE MENU'S COUNT — the warehouse's WAITING found requests (found-stock-sits-after-stock-opname-with-its-count), read
 * as Kewajiban's is: the whole-set total of a one-row page, the general row only so no preview is worked out. Under
 * `key.foundRequests`, so every write here and a count's finalize refresh it.
 */
export function useFoundWaitingCount(teamId: bigint | undefined, enabled: boolean) {
  return useQuery({
    queryKey: key.foundRequests(teamId, { waitingCount: true }),
    enabled: enabled && teamId !== undefined,
    queryFn: async () => {
      const res = await foundRequestClient.foundRequestList({
        teamId: teamId!,
        filter: { status: FoundRequestStatus.WAITING },
        dataRequest: [FoundRequestListDataType.GENERAL],
        page: { page: 1, limit: 1 },
      });

      return Number(res.pageInfo?.totalItems ?? 0n);
    },
  });
}

/** The founds waiting, by where each came from; the three parts add up to `waiting`. */
export interface FoundWaitingSources {
  waiting: number;
  /** Reported at a rack — neither of the two below. */
  report: number;
  /** A stock count holds the product on that rack now. */
  count: number;
  /** A lost order's parcel. */
  order: number;
}

/**
 * WHAT WAITS, BY WHERE IT CAME FROM — the list's summary. No read counts them, so the waiting ones are read (the newest 200,
 * one page's most) and counted here (an-interim-read-is-marked). Under `key.foundRequests`, as the list.
 */
export function useFoundWaitingSources(teamId: bigint | undefined, enabled: boolean) {
  return useQuery({
    queryKey: key.foundRequests(teamId, { waitingSources: true }),
    enabled: enabled && teamId !== undefined,
    queryFn: async (): Promise<FoundWaitingSources> => {
      const res = await foundRequestClient.foundRequestList({
        teamId: teamId!,
        filter: { status: FoundRequestStatus.WAITING },
        dataRequest: [FoundRequestListDataType.REQUEST],
        page: { page: 1, limit: 200 },
      });
      const waiting = Number(res.pageInfo?.totalItems ?? 0n);
      const requests = foundRequestsFromList(res);
      const order = requests.filter((r) => r.orderId > 0n).length;
      const count = requests.filter((r) => r.orderId === 0n && r.block === FoundRequestApproveBlock.BEING_COUNTED).length;

      return { waiting, report: waiting - order - count, count, order };
    },
  });
}

/**
 * An approval posts a `found` transaction — stock moves, so the stock reads (the warehouse product and batch pages, the
 * racks) refresh with the list; a claim gives the owner's reimbursement back, so the liability reads do too.
 */
export function useApproveFoundRequest() {
  const client = useQueryClient();
  const invalidateStock = useInvalidateStock();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; foundRequestId: bigint }) => foundRequestClient.foundRequestApprove(vars),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["foundRequests"] }),
        client.invalidateQueries({ queryKey: ["liability"] }),
        invalidateStock(),
      ]);
    },
  });
}

/** A rejection — or the reporter's withdrawal — posts nothing: only the list and the menu's count change. */
export function useRejectFoundRequest() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; foundRequestId: bigint; reason: string }) =>
      foundRequestClient.foundRequestReject(vars),
    onSuccess: () => client.invalidateQueries({ queryKey: ["foundRequests"] }),
  });
}

/**
 * A found, reported: FoundRequestCreate — no batch. It posts nothing, so no stock read changes — only the approval list
 * and the menu's count do. One naming a LOST order (a-found-lost-parcel-is-a-found-stock-in) also writes a note on the
 * order's timeline, so the order's reads refresh too — the order itself stays lost.
 */
export function useReportFound() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (vars: Parameters<typeof foundRequestClient.foundRequestCreate>[0]) =>
      foundRequestClient.foundRequestCreate(vars),
    onSuccess: async (_res, vars) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["foundRequests"] }),
        vars.orderId ? client.invalidateQueries({ queryKey: ["orders"] }) : Promise.resolve(),
      ]);
    },
  });
}
