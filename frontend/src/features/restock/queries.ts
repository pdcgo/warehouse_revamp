import { ConnectError } from "@connectrpc/connect";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { restockClient } from "../../api/clients";
import { key, listQuery, listQueryWhile, referenceQuery } from "../../api/queryClient";
import { useInvalidateStock } from "../inventory/queries";
import { fetchActors, useActors, WHO_FILTER_SIZE } from "../users/queries";
import type { RestockActorRole, RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import {
  RestockDateField,
  RestockReference,
  RestockRequestStatus,
} from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { InventoryServiceErrorSchema } from "../../gen/warehouse/inventory/v1/inventory_error_pb";
import { firstOfMonthBack, jakartaDayEndUnix, jakartaDayStartUnix, jakartaToday } from "../../lib/jakartaDay";
import { useDebounced } from "../../lib/useDebounced";
import { RestockSettledFilter } from "../../gen/warehouse/inventory/v1/restock_resolution_pb";
import { restocksFromList, restockListRowData } from "./adapt";
import { restockSummaryOf } from "./sellingStat";

// The restock screens' reads (#176).
//
// WHO DID WHAT — `fetchActors` / `useActors` now live in the USERS domain (features/users/queries.ts).
// They moved there when the order timeline needed the same lookup: resolving user ids to people is a
// question about USERS, not about restocks, and the alternative was a second copy that would drift.

export interface RestockListArgs {
  teamId: bigint | undefined;
  status: RestockRequestStatus;
  /** 0 = every warehouse. The SELLING side's lens — which building the goods are going to. */
  warehouseId?: bigint;
  /** 0 = every team. The WAREHOUSE side's mirror of it — which team the goods are coming from. */
  requestingTeamId?: bigint;
  /** 0 = anyone. Who RAISED the restock. */
  createdByUserId?: bigint;
  /**
   * 0 = anyone. Who COUNTED it at the door. Implies an accepted restock — a pending one records
   * nobody, so this and the Pending tab together correctly return nothing.
   */
  acceptedByUserId?: bigint;
  /** 0 = any courier. Which shipment channel brought it — a restock naming none is read only under any. */
  shipmentId?: bigint;
  /** Which of a restock's dates the range is about; UNSPECIFIED reads as created. */
  dateField?: RestockDateField;
  /** Unix seconds; 0 = open at that end. */
  fromUnix?: bigint;
  toUnix?: bigint;
  /** Free text over number / tracking / order ref / SKU / product name. */
  q?: string;
  /** Empty = any tag. A restock is in when it carries ANY of these (#87, the-restock-tags-prototype-is-accepted). */
  tagIds?: bigint[];
  /**
   * By the settled mark (backlog #101) — UNSPECIFIED = either. The seller's Hilang tab sends UNSETTLED with LOST: a
   * settled lost restock leaves the tab and stays under Semua (the-restock-resolutions-prototype-is-accepted).
   */
  settled?: RestockSettledFilter;
  page: number;
  pageSize: number;
}

const NO_TAGS: bigint[] = [];

export function useRestockRequests(args: RestockListArgs) {
  const {
    teamId,
    status,
    warehouseId = 0n,
    requestingTeamId = 0n,
    createdByUserId = 0n,
    acceptedByUserId = 0n,
    shipmentId = 0n,
    dateField = RestockDateField.UNSPECIFIED,
    fromUnix = 0n,
    toUnix = 0n,
    q = "",
    tagIds = NO_TAGS,
    settled = RestockSettledFilter.UNSPECIFIED,
    page,
    pageSize,
  } = args;

  return useQuery({
    // EVERY filter is in the key, because every one of them is SERVER-side — each combination is a
    // different question with its own `totalItems`, and sharing one entry across them would show one
    // filter's rows under another's pager.
    queryKey: key.restock(teamId, {
      status,
      warehouseId: warehouseId.toString(),
      requestingTeamId: requestingTeamId.toString(),
      createdByUserId: createdByUserId.toString(),
      acceptedByUserId: acceptedByUserId.toString(),
      shipmentId: shipmentId.toString(),
      dateField,
      fromUnix: fromUnix.toString(),
      toUnix: toUnix.toString(),
      q,
      tagIds: tagIds.map(String),
      settled,
      page,
      pageSize,
    }),
    ...listQuery,
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await restockClient.restockRequestList({
        teamId: teamId!,
        filter: {
          status,
          warehouseId,
          requestingTeamId,
          createdByUserId,
          acceptedByUserId,
          shipmentId,
          dateField,
          fromUnix,
          toUnix,
          q,
          tagIds,
          settled,
        },
        dataRequest: restockListRowData(),
        page: { page, limit: pageSize },
      });

      // WHO RAISED IT, WHO SIGNED FOR THE BOX AND WHO ACCEPTED IT are named by the PAGE, in its one read of every person
      // it shows — the rows' and its who filters' (useScreenPeople, #133): one call for the whole page, every column from
      // the same map. A read of the rows' people here was the page's second UserByIDs.
      return {
        requests: restocksFromList(res.items, res.ids),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
      };
    },
  });
}

/** Which of a restock's references a check is about — the resi, or the store's Order ID. */
export type RestockRef = "receipt" | "invoiceRef";

/**
 * What the form knows about a reference it was given:
 *
 *   idle      nothing typed, or the field is closed
 *   checking  typed, and the answer is not in yet — the debounce, then the read
 *   free      no other restock holds it
 *   taken     the newest restock holding it, which is not cancelled
 *   failed    the read failed — said under the field, and nothing is held back on it
 */
export type RefCheck =
  | { state: "idle" | "checking" | "free" | "failed" }
  | { state: "taken"; id: bigint; status: RestockRequestStatus };

// How many search hits are read. The search is a substring match over the resi, the Order ID and the lines' SKU and
// name, and the exact match is picked out of it here — a full reference matches a handful, never a page.
const IN_USE_PAGE = 50;

const normalised = (ref: string) => ref.trim().toLowerCase();

// IS THIS RESI — OR THIS ORDER ID — ALREADY ON ANOTHER RESTOCK? Checked in the form, and what it finds
// stops the save (a-reference-in-use-stops-the-restock-form).
//
// Asked of the LIST's own search (`filter.q` reaches the resi and the Order ID), then matched EXACTLY, letter case
// aside: `jne0123` and `JNE0123` are one parcel. A CANCELLED restock holds nothing — its parcel never came — and the
// restock being edited is not its own duplicate. Every other status holds it: an accepted box cannot arrive twice, and
// a lost one may still turn up.
//
// ⚠ THIS TEAM'S RESTOCKS ONLY — the list a selling team may read, and the rule as decided. The SERVER refuses the same
// (a save's AlreadyExists, `refusalsOf` below), so a check this read was too early to see still stops the save. A resi
// on ANOTHER team's restock is a warning, never a stop (the decision's 🔄 2026-12-09, owner B) — asked of its own read,
// useRestockReceiptHeldByOtherTeam below.
//
// Keyed on the value, so each one typed is its own question — never `listQuery`, which would show the answer about the
// previous value while asking about this one.
export function useRestockRefInUse(args: {
  teamId: bigint | undefined;
  ref: RestockRef;
  value: string;
  /** The restock being edited; 0n on create. */
  exceptId: bigint;
  /** False while the field is closed — an arrived restock's references are not asked about again. */
  enabled: boolean;
}): RefCheck {
  const { teamId, ref, value, exceptId, enabled } = args;
  const typed = normalised(value);
  // Asked once the typing pauses, not per keystroke.
  const asked = useDebounced(typed, 400);
  const on = enabled && teamId !== undefined && asked !== "";

  const query = useQuery({
    queryKey: key.restock(teamId, { inUse: ref, value: asked, except: exceptId.toString() }),
    enabled: on,
    queryFn: async () => {
      const res = await restockClient.restockRequestList({
        teamId: teamId!,
        filter: { q: asked },
        dataRequest: restockListRowData(),
        page: { page: 1, limit: IN_USE_PAGE },
      });

      const holder = restocksFromList(res.items, res.ids).find(
        (r) =>
          r.id !== exceptId &&
          r.status !== RestockRequestStatus.CANCELLED &&
          normalised(ref === "receipt" ? r.receipt : r.invoiceRefId) === asked,
      );

      return holder ? { id: holder.id, status: holder.status } : null;
    },
  });

  if (!enabled || teamId === undefined || typed === "") return { state: "idle" };
  if (asked !== typed || query.isPending) return { state: "checking" };
  if (query.isError) return { state: "failed" };

  return query.data ? { state: "taken", ...query.data } : { state: "free" };
}

/** The server's refusal of one reference: the value the save sent (normalised) and the restock holding it. */
export interface RefRefusal {
  value: string;
  id: bigint;
  status: RestockRequestStatus;
}

export type RefRefusals = Partial<Record<RestockRef, RefRefusal>>;

// THE SERVER'S HALF OF THE CHECK (a-reference-in-use-stops-the-restock-form). The list is asked before the save, so a
// restock saved with the same resi or Order ID in between — another tab, the person beside you — passes the screen's
// check. The server refuses it (inventory 00048's unique indexes) as AlreadyExists carrying InventoryServiceError's
// `restock_reference_in_use` case (each-service-declares-its-refusals-as-one-error-oneof): each reference held and its
// holder. Read here against the values the save SENT, so the refusal sticks to that
// value and lets go the moment the field changes. `{}` for any other error.
export function refusalsOf(err: unknown, sent: { receipt: string; invoiceRef: string }): RefRefusals {
  const [wrapper] = ConnectError.from(err).findDetails(InventoryServiceErrorSchema);
  const e = wrapper?.err;
  if (e?.case !== "restockReferenceInUse") return {};

  const inUse = e.value;

  const out: RefRefusals = {};

  for (const held of inUse.held) {
    const ref: RestockRef | undefined =
      held.reference === RestockReference.RECEIPT
        ? "receipt"
        : held.reference === RestockReference.INVOICE_REF
          ? "invoiceRef"
          : undefined;
    if (!ref) continue;

    out[ref] = { value: normalised(sent[ref]), id: held.holderId, status: held.holderStatus };
  }

  return out;
}

/**
 * The check as the form shows it: the server's refusal of THIS value wins over the screen's own answer, which may have
 * been asked before the holder was saved. Any other value is the screen's question again.
 */
export function withRefusal(check: RefCheck, refusal: RefRefusal | undefined, value: string): RefCheck {
  if (refusal && check.state !== "idle" && normalised(value) === refusal.value) {
    return { state: "taken", id: refusal.id, status: refusal.status };
  }

  return check;
}

/**
 * What the form knows about ANOTHER team's restock holding the resi:
 *
 *   idle      nothing typed, or the field is closed
 *   checking  typed, and the answer is not in yet
 *   free      no other team's restock holds it
 *   held      another team's restock holds it — which one, the server never says
 *   failed    the read failed — nothing is said, and nothing was held back on it anyway
 */
export type OtherTeamCheck = { state: "idle" | "checking" | "free" | "held" | "failed" };

// IS THIS RESI ON ANOTHER TEAM'S RESTOCK? (a-reference-in-use-stops-the-restock-form, its 🔄 2026-12-09, owner B: *warn
// but allow*). A selling team cannot list another team's restocks, so the list's search above never sees them; the
// server answers this one question — `RestockReceiptHeldByOtherTeam`, yes or no, never the team, the restock or its
// status — under 00048's match: letter case and the spaces around it aside, a cancelled restock holding nothing.
//
// A WARNING, NOT A CHECK: the answer holds nothing back — not while it is asked, not when it is yes. The form says it
// under the field and the save goes through (this team's own restocks stay the danger above, and the server's refusal).
// The resi only: the Order ID stays per team.
//
// Asked like useRestockRefInUse — once the typing pauses (400 ms), keyed on the value, only while the parcel is open.
export function useRestockReceiptHeldByOtherTeam(args: {
  teamId: bigint | undefined;
  value: string;
  /** False while the field is closed — an arrived restock's resi is not asked about again. */
  enabled: boolean;
}): OtherTeamCheck {
  const { teamId, value, enabled } = args;
  const typed = normalised(value);
  const asked = useDebounced(typed, 400);
  const on = enabled && teamId !== undefined && asked !== "";

  const query = useQuery({
    queryKey: key.restock(teamId, { heldByOtherTeam: "receipt", value: asked }),
    enabled: on,
    queryFn: async () => (await restockClient.restockReceiptHeldByOtherTeam({ teamId: teamId!, receipt: asked })).held,
  });

  if (!enabled || teamId === undefined || typed === "") return { state: "idle" };
  if (asked !== typed || query.isPending) return { state: "checking" };
  if (query.isError) return { state: "failed" };

  return { state: query.data ? "held" : "free" };
}

/** The proto's cap on CreatedBatchOpenLosses' `product_ids` — a form past it asks about its first 500. */
const OPEN_LOSS_PRODUCTS = 500;
/** No open loss — one empty map, so a form with none is handed the same one on every render. */
const NO_OPEN_LOSSES: Map<string, number> = new Map();

/**
 * THE TEAM'S OPEN LOSSES UNDER *BUAT BATCH* (the-selling-owner-creates-a-batch, point 7: *a created batch claims an open
 * loss first*) — for the warehouse picked and the products on the form, the units its team lost there that no found has
 * claimed back, by product id (a product with none is absent). The form says it under the line before it is sent; the
 * server claims them at Terima whatever this read said, so it is DECORATION: an error leaves the notice out.
 *
 * ONE read per (warehouse, product set) — the ids sorted, so ticking the same products in another order asks nothing new.
 * Inside `["restock"]`, so a restock write (a create, an edit, a Terima elsewhere) asks again. The previous answer stays
 * while the product set changes (`listQueryWhile`), so a notice already under its line does not flicker out and back as
 * another product is ticked; switched off (no warehouse, no product, not a created batch) the answer goes with it.
 * The selling Owner and up only (the RPC's policy) — the form is theirs alone.
 */
export function useCreatedBatchOpenLosses(args: {
  teamId: bigint | undefined;
  warehouseId: bigint;
  productIds: readonly bigint[];
  enabled: boolean;
}): Map<string, number> {
  const { teamId, warehouseId, enabled } = args;
  const productIds = [...new Set(args.productIds.filter((id) => id > 0n))]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, OPEN_LOSS_PRODUCTS);
  const on = enabled && teamId !== undefined && warehouseId > 0n && productIds.length > 0;

  const query = useQuery({
    queryKey: key.restock(teamId, {
      createdBatchOpenLosses: { warehouseId: warehouseId.toString(), productIds: productIds.map(String) },
    }),
    enabled: on,
    ...listQueryWhile(on),
    queryFn: async () => {
      const res = await restockClient.createdBatchOpenLosses({ teamId: teamId!, warehouseId, productIds });

      return new Map(res.losses.map((l) => [l.productId.toString(), Number(l.units)] as const));
    },
  });

  return (on && query.data) || NO_OPEN_LOSSES;
}

// WHO A RESTOCK LIST'S "WHO" FILTER OFFERS (a-who-filter-lists-the-people-on-its-rows): everyone who raised — or
// accepted — a restock this team may list, the latest first. Never a team's member list: the people who counted a
// selling team's deliveries work at the warehouse, whose members it cannot read. Anyone who may read the list may ask
// (whoever-reads-a-list-may-filter-it), Staff and Customer Service included.
//
// Their IDS (#133): the list names them in its ONE read of the screen's people together with its rows' (useScreenPeople,
// useNamedPeople) — a UserByIDs of their own here was a second one a load, a third on the selling list's two filters.
//
// `referenceQuery`: it feeds a picker, and is re-read whenever one mounts.
export function useRestockPeopleIds(args: { teamId: bigint | undefined; role: RestockActorRole }) {
  const { teamId, role } = args;

  return useQuery({
    queryKey: key.restock(teamId, { people: role }),
    ...referenceQuery,
    enabled: teamId !== undefined,
    queryFn: async () =>
      (
        await restockClient.restockActorList({
          teamId: teamId!,
          filter: { role },
          page: { page: 1, limit: WHO_FILTER_SIZE },
        })
      ).ids,
  });
}

/** Every person a page of restocks names: who raised each, who signed for its box, who accepted it. */
export function restockRowPeople(requests: readonly RestockRequest[]): bigint[] {
  return requests.flatMap((r) => [r.createdByUserId, r.arrivedByUserId, r.acceptedByUserId]);
}

// THE INBOUND HEADLINE (owner) — the warehouse side's in-flight figures (the selling list's were OwnerStockStat): what is
// still waiting at this warehouse's door, over every PENDING restock targeting it.
//
// A SEPARATE RPC rather than the same one read differently, and the reason is not tidiness. The
// buyer's tiles are about money it has committed and not received; these are about work that has not
// been done — different sets (`warehouse_id = team`, not `requesting_team_id = team`), and
// `OwnerStockStat`'s policy carries no warehouse roles at all, so the crew reading this screen would
// have got PermissionDenied from it.
//
// It takes the REQUESTING-TEAM FILTER and nothing else, exactly as the buyer's tiles take only the
// warehouse lens. That filter restates the question ("what is coming from Bandung"); a search box or
// a status tab picks rows out of an answer, and a headline that followed those would stop being one.
export function useRestockInbound(args: { teamId: bigint | undefined; requestingTeamId?: bigint }) {
  const { teamId, requestingTeamId = 0n } = args;

  return useQuery({
    queryKey: key.restock(teamId, {
      inbound: true,
      requestingTeamId: requestingTeamId.toString(),
    }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await restockClient.restockInboundStat({
        teamId: teamId!,
        filter: { requestingTeamId },
      });

      return {
        restockCount: res.preview?.restockCount ?? 0n,
        productCount: res.preview?.productCount ?? 0n,
        unitCount: res.preview?.unitCount ?? 0n,
        amount: res.preview?.amount ?? 0,
        oldestPendingUnix: res.preview?.oldestPendingUnix ?? 0n,
      };
    },
  });
}

// THE COD THE WAREHOUSE PAID THIS MONTH (the-warehouse-sees-the-cod-it-paid) — the courier's charge it handed over at the door on
// the restocks it ACCEPTED this month, and how many carried one: its own money, owed back by the selling teams, never the
// restock's value. "This month" is the JAKARTA month (the-system-runs-on-jakarta-time): 00:00 WIB on the 1st through
// 23:59:59 WIB today, both ends in, as the server reads its window.
//
// Over every restock it accepted this month — not the FROM lens, which restates the QUEUE's question (useRestockInbound),
// nor a tab or a search: this card is money already paid, not the queue.
export function useRestockCodPaid(args: { teamId: bigint | undefined }) {
  const { teamId } = args;
  const today = jakartaToday();
  const firstOfMonth = firstOfMonthBack(today, 0);

  return useQuery({
    queryKey: key.restock(teamId, { codPaid: firstOfMonth, through: today }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await restockClient.restockCodPaidStat({
        teamId: teamId!,
        fromUnix: jakartaDayStartUnix(firstOfMonth),
        toUnix: jakartaDayEndUnix(today),
      });

      return { restocks: Number(res.restockCount), amount: res.amount };
    },
  });
}

/** The list's filters the statistics follow — everything the list sends but its status, its page and its page size. */
export type RestockStatArgs = Omit<RestockListArgs, "status" | "requestingTeamId" | "page" | "pageSize"> & {
  /** False holds the read — the selling list asks only while its statistics are open. */
  enabled: boolean;
};

// THE SELLING RESTOCK LIST'S STATISTICS (the-restock-statistics-count-transactions-under-the-tabs) — the cards under its
// tabs and Rincian's value per paying account, read ONLY while the statistics are open, then following every filter
// the list follows (the-statistics-are-shut-and-read-when-opened). The server reads them through the list's own
// predicate, so a card and the rows under it cannot disagree about which restocks a filter means.
//
// The TAB is not in the key: the census answers every status at once, and a tab only picks which pile is drawn — so
// changing it reads nothing. A filter change refines the same question, so the previous figures stay up while it
// re-reads (`listQuery`).
export function useRestockSellingStat(args: RestockStatArgs) {
  const {
    teamId,
    warehouseId = 0n,
    createdByUserId = 0n,
    acceptedByUserId = 0n,
    shipmentId = 0n,
    dateField = RestockDateField.UNSPECIFIED,
    fromUnix = 0n,
    toUnix = 0n,
    q = "",
    tagIds = NO_TAGS,
    enabled,
  } = args;

  return useQuery({
    queryKey: key.restock(teamId, {
      sellingStat: true,
      warehouseId: warehouseId.toString(),
      createdByUserId: createdByUserId.toString(),
      acceptedByUserId: acceptedByUserId.toString(),
      shipmentId: shipmentId.toString(),
      dateField,
      fromUnix: fromUnix.toString(),
      toUnix: toUnix.toString(),
      q,
      tagIds: tagIds.map(String),
    }),
    ...listQuery,
    enabled: enabled && teamId !== undefined,
    queryFn: async () => {
      const res = await restockClient.restockSellingStat({
        teamId: teamId!,
        filter: {
          warehouseId,
          createdByUserId,
          acceptedByUserId,
          shipmentId,
          dateField,
          fromUnix,
          toUnix,
          q,
          tagIds,
        },
      });

      return restockSummaryOf(res);
    },
  });
}

// Cetak Label's labels are read for every restock on the print in one call, by RestockRequestByIds — its query lives with
// the page (pages/restock-labels/labelSets.ts, the-labels-mark-their-one-by-one-read).

export function restockRequestQuery(teamId: bigint | undefined, requestId: bigint) {
  return {
    queryKey: key.restock(teamId, { requestId: requestId.toString() }),
    enabled: teamId !== undefined && requestId > 0n,
    queryFn: async () => {
      const res = await restockClient.restockRequestDetail({ teamId: teamId!, requestId });

      return res.request ?? null;
    },
  };
}

export function useRestockRequest(args: { teamId: bigint | undefined; requestId: bigint }) {
  return useQuery(restockRequestQuery(args.teamId, args.requestId));
}

/** Koreksi Jumlah Terima's save — the form's own read sits still while it runs (HARD RULE 10, an edit form). */
const COUNT_CORRECT = ["restock", "correct-count"] as const;

/**
 * THE RESTOCK KOREKSI JUMLAH TERIMA OPENS ON, FROM A LIST ROW (the-list-corrects-a-received-count-from-its-menu) — the
 * detail's own read: only it carries the form's facts (each line's batch, what it still holds, the racks), so the list
 * asks for it when the form is opened, never for every row.
 */
export function useRestockToCorrect(args: { teamId: bigint | undefined; requestId: bigint }) {
  const client = useQueryClient();
  const query = restockRequestQuery(args.teamId, args.requestId);

  return useQuery({
    ...query,
    enabled: () => query.enabled && client.isMutating({ mutationKey: COUNT_CORRECT }) === 0,
  });
}

/** The door's photos, as the detail pages draw them: the slip's link ("" = none) and each photographed line's, by product. */
export interface RestockDoorPhotoLinks {
  slip: string;
  broken: ReadonlyMap<string, string>;
}

const NO_DOOR_PHOTOS: RestockDoorPhotoLinks = { slip: "", broken: new Map() };

/** Whether the restock kept any photo at the door — its slip, or a broken row's photo. */
export function hasDoorPhotos(request: RestockRequest | null | undefined): boolean {
  if (!request) return false;
  if (request.warehouseAdditionalCostFile !== "") return true;

  return request.items.some((item) => item.problems.some((p) => p.photoFile !== ""));
}

// THE PHOTOS TAKEN AT THE DOOR, READ BACK on both detail pages (the-detail-pages-show-the-broken-photo,
// the-detail-pages-show-the-slip-and-the-broken-rack): ONE read for the whole restock — the slip and every photographed
// line — signed links from RestockDoorPhotos, which checks the reader is the restock's selling team or its warehouse.
// Asked only when the restock kept a photo, so a restock without one makes no call. The links are short-lived and never
// stored: the page reads them fresh, as everything (HARD RULE 10).
export function useRestockDoorPhotos(args: { teamId: bigint | undefined; request: RestockRequest | null | undefined }) {
  const { teamId, request } = args;
  const requestId = request?.id ?? 0n;

  const query = useQuery({
    queryKey: key.restock(teamId, { doorPhotos: requestId.toString() }),
    enabled: teamId !== undefined && requestId > 0n && hasDoorPhotos(request),
    queryFn: async (): Promise<RestockDoorPhotoLinks> => {
      const res = await restockClient.restockDoorPhotos({ teamId: teamId!, requestId });

      return {
        slip: res.courierSlipUrl,
        broken: new Map(res.broken.map((b) => [b.productId.toString(), b.url])),
      };
    },
  });

  return query.data ?? NO_DOOR_PHOTOS;
}

// How many of each printable status the picker offers before anything is typed.
const LABELABLE_PAGE = 10;

// THE RESTOCKS THAT HAVE LABELS — Tiba and Diterima, for Cetak Label's *Tambah Restok* (labels-print-several-restocks):
// the newest of each, narrowed by the list's own search (number, resi, Order ID, a line's SKU or name). The list takes
// ONE status, so it is asked twice and the two answers merged, newest first — a picker that offered every status
// would open on boxes still on the road, none of which can be picked.
//
// `referenceQuery`: a picker feed (HARD RULE 10). What is picked is read again, whole, by the page.
export function useLabelableRestocks(args: { teamId: bigint | undefined; q: string }) {
  const { teamId, q } = args;

  return useQuery({
    queryKey: key.restock(teamId, { labelable: q }),
    ...referenceQuery,
    enabled: teamId !== undefined,
    queryFn: async () => {
      const ask = (status: RestockRequestStatus) =>
        restockClient.restockRequestList({
          teamId: teamId!,
          filter: { status, q },
          dataRequest: restockListRowData(),
          page: { page: 1, limit: LABELABLE_PAGE },
        });
      const [arrived, accepted] = await Promise.all([
        ask(RestockRequestStatus.ARRIVED),
        ask(RestockRequestStatus.ACCEPTED),
      ]);

      return [...restocksFromList(arrived.items, arrived.ids), ...restocksFromList(accepted.items, accepted.ids)].sort(
        (a, b) => (a.id > b.id ? -1 : a.id < b.id ? 1 : 0),
      );
    },
  });
}

// The PEOPLE behind one restock's two actor ids — who raised it, who accepted it.
//
// A separate query rather than part of `useRestockRequest` on purpose: the request itself is the
// record, and who-did-it is read on top of it. Keeping them apart means the detail page renders the
// moment the restock arrives instead of waiting on user_service, and a `UserByIDs` that fails
// degrades one line of a timeline rather than blanking the page.
//
// Keyed on the ids, so the same two people are resolved once no matter which restock asks. No team
// in the key, and that is not the omission the queryClient warns about: `UserByIDs` takes no
// `team_id` — a public user by id reads the same for everyone — so there is no per-team answer to
// keep apart.
export function useRestockActors(userIds: bigint[]) {
  return useActors(userIds);
}

// A RESTOCK'S NOTES, ONE TIMELINE (a-restocks-notes-are-a-timeline-added-to-never-edited) — both teams' notes, the last
// added on top, a page at a time (RestockRequestNoteList: Detail's policy, so whoever reads the restock reads them). Read
// only where the timeline is drawn — the restock pages' Catatan section, the list's ⋯ Catatan popup once opened, Terima's
// summary — never with the restock itself, so the page draws the moment the restock arrives.
// FIVE A PAGE (owner, 2026-12-02): past five the pager shows; five or fewer, none.
export const RESTOCK_NOTES_PAGE = 5;

// THE NOTES' WRITERS, BY NAME — a name lookup, read to label a note (HARD RULE 10's one buy-out, `referenceQuery`), keyed
// exactly as the shared actor lookup (useActors / useRestockActors) so the page's own lookup of the same people answers
// it: the notes arrive AFTER the restock, and the Riwayat (or Terima's *Orang*) has by then asked for the raiser already —
// on the plain default this lookup would ask UserByIDs for the same people a second time (the speed audit's duplicate).
// ⚠ Keep the key in step with useActors' (features/users/queries.ts) — a drift costs that one request again, pinned by
// the story that counts the restock page's UserByIDs (RestockSellingDetail/Notes, *One lookup of the people*).
export function useNoteWriters(userIds: bigint[]) {
  const wanted = [...new Set(userIds.filter((id) => id > 0n))].sort();

  return useQuery({
    queryKey: key.users(undefined, { actors: wanted.join(",") }),
    ...referenceQuery,
    enabled: wanted.length > 0,
    queryFn: () => fetchActors(wanted),
  });
}

/** The restock's notes, every page — what an added note makes stale. */
export function restockNotesKey(teamId: bigint | undefined, requestId: bigint) {
  return key.restock(teamId, { notes: requestId.toString() });
}

export function useRestockNotes(args: { teamId: bigint | undefined; requestId: bigint; page: number }) {
  const { teamId, requestId, page } = args;

  return useQuery({
    queryKey: key.restock(teamId, { notes: requestId.toString(), page }),
    // A page turn refines the same question (HARD RULE 10): the page before stays on screen under the overlay. A new
    // restock is a new subject — the timeline is keyed by it, so it starts fresh.
    ...listQuery,
    enabled: teamId !== undefined && requestId > 0n,
    queryFn: async () => {
      const res = await restockClient.restockRequestNoteList({
        teamId: teamId!,
        requestId,
        page: { page, limit: RESTOCK_NOTES_PAGE },
      });

      return { notes: res.notes, totalItems: Number(res.pageInfo?.totalItems ?? 0n) };
    },
  });
}

// A restock's lifecycle is the reason this is broad.
//
// Cancelling moves a row between tabs. Accepting moves it AND changes stock. Editing changes the
// detail and the row in every list that shows it. Each of those is a change to "the restock" as far
// as anyone reading a screen is concerned, so they all invalidate the same domain.
export function useInvalidateRestock() {
  const client = useQueryClient();

  return () => client.invalidateQueries({ queryKey: ["restock"] });
}

// ── Writes (#177) ───────────────────────────────────────────────────────────────────────────────
//
// Three writes, and they do NOT all invalidate the same thing — which is the point of declaring it
// here rather than leaving each screen to remember.
//
// ⚠ ACCEPTING IS THE ONE THAT CROSSES DOMAINS, and it is exactly the case #177 flags as the kind that
// gets missed. Fulfilling a restock is not a status change: it RECEIVES GOODS — stock levels move and
// the lines land on shelves. Invalidating `["restock"]` alone leaves the warehouse stock screen and
// the rack pages showing the counts from before the delivery arrived, on a screen whose whole job is
// to say what is on the shelf.
//
// So accept reuses `useInvalidateStock` from the inventory domain, which already fans out to
// inventory + restock + racks. Importing across domains is rare here and deliberate: the alternative
// is a second list of what a stock movement makes stale, and two such lists WILL drift.
//
// Creating, editing and cancelling a request move no goods, so they stay within `["restock"]`.

export function useSaveRestockRequest() {
  const invalidate = useInvalidateRestock();

  return useMutation({
    mutationFn: async (
      vars:
        | { requestId: bigint; fields: Parameters<typeof restockClient.restockRequestUpdate>[0] }
        | { requestId?: undefined; fields: Parameters<typeof restockClient.restockRequestCreate>[0] },
    ) =>
      vars.requestId === undefined
        ? await restockClient.restockRequestCreate(vars.fields)
        : await restockClient.restockRequestUpdate({ ...vars.fields, requestId: vars.requestId }),
    onSuccess: () => invalidate(),
  });
}

// ADDING A NOTE TO THE RESTOCK'S TIMELINE (a-restocks-notes-are-a-timeline-added-to-never-edited) — RestockRequestNoteAdd
// writes ONE row of `restock_notes`, its side from the team the call is scoped to, in any status, and nothing else: no
// line, no stock, no money and no trail row. So it makes stale exactly the restock's notes — every page of them, re-read,
// never patched by hand — and nothing of the restock itself. (The old note sets, RestockRequestNoteSet and
// RestockRequestWarehouseNoteSet, are gone since backlog #218: the timeline is a restock's only notes.)
export function useAddRestockNote() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; requestId: bigint; note: string }) => restockClient.restockRequestNoteAdd(vars),
    onSuccess: (_res, vars) => client.invalidateQueries({ queryKey: restockNotesKey(vars.teamId, vars.requestId) }),
  });
}

export function useCancelRestockRequest() {
  const invalidate = useInvalidateRestock();

  return useMutation({
    mutationFn: (vars: Parameters<typeof restockClient.restockRequestCancel>[0]) =>
      restockClient.restockRequestCancel(vars),
    onSuccess: () => invalidate(),
  });
}

// Counting the box in (accept-locks-the-restock). See the warning above for why this one invalidates stock and racks
// too.
export function useAcceptRestockRequest() {
  const invalidateStock = useInvalidateStock();

  return useMutation({
    mutationFn: (vars: Parameters<typeof restockClient.restockRequestAccept>[0]) =>
      restockClient.restockRequestAccept(vars),
    onSuccess: () => invalidateStock(),
  });
}

// The warehouse signing for the box: ongoing or lost → arrived (the-warehouse-signs-and-accepts-the-team-does-the-rest).
// No goods move — the box is in the building, not yet counted — so it stays within ["restock"].
export function useArriveRestockRequest() {
  const invalidate = useInvalidateRestock();

  return useMutation({
    mutationFn: (vars: Parameters<typeof restockClient.restockRequestArrive>[0]) =>
      restockClient.restockRequestArrive(vars),
    onSuccess: () => invalidate(),
  });
}

// KOREKSI JUMLAH TERIMA — the receiving warehouse corrects an accepted restock's received count
// (the-warehouse-corrects-a-wrong-stock-in-alone): units leave or enter the line's batch and a rack, so it fans out as the
// accept does (stock, racks, the batch's history). A refused one re-reads too — a stale form's line was changed by
// someone else, and the page behind the form should show what it is now.
export function useCorrectRestockReceivedCount() {
  const invalidateStock = useInvalidateStock();

  return useMutation({
    mutationKey: COUNT_CORRECT,
    mutationFn: (vars: Parameters<typeof restockClient.restockReceivedCountCorrect>[0]) =>
      restockClient.restockReceivedCountCorrect(vars),
    onSettled: () => invalidateStock(),
  });
}

// The selling team giving the parcel up: ongoing → lost (lost-is-set-only-before-the-box-arrives).
export function useMarkLostRestockRequest() {
  const invalidate = useInvalidateRestock();

  return useMutation({
    mutationFn: (vars: Parameters<typeof restockClient.restockRequestMarkLost>[0]) =>
      restockClient.restockRequestMarkLost(vars),
    onSuccess: () => invalidate(),
  });
}
