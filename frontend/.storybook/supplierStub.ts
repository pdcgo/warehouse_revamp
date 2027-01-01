// supplier_service as Storybook's stub — SupplierService and SupplierChannelService of warehouse.supplier.v1.
//
// It plays the server's DECIDED rules, because a screen must already honour them:
//   only-a-selling-team-has-suppliers           SupplierCreate refuses a team that is not a selling team.
//   reads cross teams, writes do not            SupplierDetail / SupplierChannelList / SupplierByIds answer for any
//                                               team's supplier; every write answers NotFound unless the supplier
//                                               is the CALLER's team's.
//   a-deleted-supplier-is-kept-for-its-figures  SupplierDelete marks the row: gone from List, Detail and the store
//                                               list, still returned by SupplierByIds with `deleted: true`. Its
//                                               stores are NOT marked — they hide with it.
//   a-store-delete-is-soft-too                  SupplierChannelDelete marks the store: gone from every list.
//   a-supplier-and-its-store-can-be-archived    Archive / Unarchive set each row's OWN flag: an archived supplier
//                                               is out of SupplierList unless it asks for ARCHIVED, still read by
//                                               SupplierDetail; an archived store is out of the live store list
//                                               and the CHANNELS slice, in SupplierChannelList's ARCHIVED. Unarchive
//                                               answers NotFound on a live row. What each write was sent is kept
//                                               (supplierArchiveCalls) — a story pins the scope team.
//
// And the lists' shapes: SupplierList's OWN / EVERY_TEAM / OTHER_TEAMS scope, its `q` over the supplier's name, address and
// contact and its live stores' names, its channel-type filter and its CHANNELS slice; SupplierChannelList's `q`
// over a store's name, link and description, its type filter and its paging — all on the "server", here. Both
// order newest first (id DESC), as the server does when no sort is sent. SupplierProductList (the Produk tab) reads
// supplierProductFixtures.ts: any team's products bought from the supplier, newest restock first, searched by product,
// SKU or store, narrowed by team and by store or "no store", each named and with its Terjual and Siap.
//
// WRITEABLE: a supplier added in one step is on the list in the next. Module state survives between stories
// in one tab — preview.tsx calls `resetSupplierStub()` in its `beforeEach`.

import { Code, ConnectError, type ServiceImpl } from "@connectrpc/connect";

import { Marketplace } from "../src/gen/warehouse/marketplace/v1/marketplace_pb";
import { supplierRefusal } from "./refusalStub";
import { goodsTotalsOf, inBand, receivedAt, recordSupplierListBands, storeReceivedAt } from "./supplierGoodsStub";
import {
  SupplierListDataType,
  SupplierListScope,
  SupplierRowSort,
  SupplierService,
  SupplierStatus,
} from "../src/gen/warehouse/supplier/v1/supplier_pb";
import { type SupplierProduct, SupplierChannelService, SupplierChannelStatus } from "../src/gen/warehouse/supplier/v1/supplier_channel_pb";
import { getOption } from "@bufbuild/protobuf";
import { SupplierAnalyticService, SupplierMetricSchema } from "../src/gen/warehouse/supplier/v1/supplier_analytic_pb";
import { type FilterItem, GroupType, SortType, metric_sort } from "../src/gen/warehouse/analytic_base/v1/analytic_pb";
import { CommonSortType, GeneralSort } from "../src/gen/warehouse/common/v1/list_pb";
import { TeamType } from "../src/gen/warehouse/team/v1/team_pb";
import { teams, FOLDED_AS_OF } from "./fixtures";
import { type ChannelFixture, type SupplierFixture, channelFixtures, supplierFixtures } from "./supplierFixtures";
import { type FigureFixture, dayAgo, figureFixtures } from "./supplierFigureFixtures";
import { resetSupplierExportScenario, supplierExportScenario } from "./supplierExportScenario";
import { type SupplierProductFixture, productCatalogue, supplierProductFixtures } from "./supplierProductFixtures";

// ── The tables ──────────────────────────────────────────────────────────────────────────────────

let suppliers: SupplierFixture[] = [];
let channels: ChannelFixture[] = [];
let supplierProducts: SupplierProductFixture[] = [];

/** One archive write as the stub received it — which RPC, the scope team it was sent with, and the row. */
export interface SupplierArchiveCall {
  rpc: "supplierArchive" | "supplierUnarchive" | "supplierChannelArchive" | "supplierChannelUnarchive";
  teamId: bigint;
  id: bigint;
}

/** Every archive write since the last reset, in order — a story pins the team each was scoped to. */
export const supplierArchiveCalls: SupplierArchiveCall[] = [];

export function resetSupplierStub() {
  suppliers = supplierFixtures.map((s) => ({ ...s }));
  channels = channelFixtures.map((c) => ({ ...c }));
  supplierProducts = supplierProductFixtures.map((l) => ({ ...l }));
  supplierArchiveCalls.length = 0;
  resetSupplierExportScenario();
}

/**
 * A STORY'S SETUP: these suppliers and stores ARCHIVED (a-supplier-and-its-store-can-be-archived) — each its own flag.
 * Call it from a story's `beforeEach`; preview.tsx's reset brings them back live for the next story.
 */
export function archiveForStory(ids: { suppliers?: bigint[]; channels?: bigint[] }) {
  for (const s of suppliers) if (ids.suppliers?.includes(s.id)) s.archived = true;
  for (const c of channels) if (ids.channels?.includes(c.id)) c.archived = true;
}

resetSupplierStub();

/**
 * MORE ROWS FOR ONE STORY — call it from a story's `beforeEach`, after preview.tsx's reset, and the rows live until the
 * next story resets the tables. For a screen that has to be seen FULL (the AppShell's example page), without growing
 * the shared fixtures every other story counts on.
 */
export function addSupplierRows(more: { suppliers: SupplierFixture[]; channels: ChannelFixture[] }) {
  suppliers.push(...more.suppliers.map((s) => ({ ...s })));
  channels.push(...more.channels.map((c) => ({ ...c })));
}

/**
 * A STORY'S SETUP: no supplier — in team `teamId`, or in ANY team when it is omitted (the restock form's supplier popup
 * with nothing to list, the-supplier-popup-points-to-create-supplier-when-none-exists). Lasts the story: preview's
 * `beforeEach` resets the tables.
 */
export function noSuppliersForStory(teamId?: bigint) {
  for (const s of suppliers) if (teamId === undefined || s.teamId === teamId) s.deleted = true;
}

const nextId = (rows: { id: bigint }[]) => rows.reduce((max, r) => (r.id > max ? r.id : max), 0n) + 1n;

const newestFirst = <R extends { id: bigint }>(rows: R[]) => [...rows].sort((a, b) => (a.id > b.id ? -1 : a.id < b.id ? 1 : 0));

const matches = (q: string, ...fields: string[]) => !q || fields.some((f) => f.toLowerCase().includes(q));

// A store as a LIST carries it — a deleted one never reaches a list, so the flag stays home; only SupplierChannelByIds
// sends it.
const wireChannel = ({ deleted: _deleted, ...c }: ChannelFixture) => c;

// The guideline List envelope's paging — the same shape stubTransport.ts serves, kept here so this stub
// stands alone (a story imports it without pulling the whole transport into the typecheck).
type PageReq = { page?: bigint; limit?: bigint } | undefined;

function pageOf<R>(rows: R[], page: PageReq) {
  const limit = Number(page?.limit ?? 20n) || 20;
  const current = Number(page?.page ?? 1n) || 1;

  return {
    rows: rows.slice((current - 1) * limit, current * limit),
    pageInfo: {
      currentPage: current,
      totalPage: Math.max(1, Math.ceil(rows.length / limit)),
      totalItems: BigInt(rows.length),
    },
  };
}

// Not deleted and not archived — the store pickers' set, the Toko tab's live list, the CHANNELS slice and the list's
// store search and type filter (an archived store leaves them all, also on an archived supplier's row).
const liveStoresOf = (supplierId: bigint) => channels.filter((c) => c.supplierId === supplierId && !c.deleted && !c.archived);

// Any team's LIVE supplier — what every read but SupplierByIds answers for.
function live(supplierId: bigint): SupplierFixture {
  const found = suppliers.find((s) => s.id === supplierId && !s.deleted);
  if (!found) {
    throw supplierRefusal("supplier not found", Code.NotFound, { case: "supplierNotFound", value: {} });
  }
  return found;
}

// The CALLER's team's live supplier — what every write needs. Another team's reads as NotFound, exactly as a
// missing one does.
function inTeam(teamId: bigint, supplierId: bigint): SupplierFixture {
  const found = live(supplierId);
  if (found.teamId !== teamId) {
    throw supplierRefusal("supplier not found", Code.NotFound, { case: "supplierNotFound", value: {} });
  }
  return found;
}

// A live store of a live supplier of the caller's team.
function channelInTeam(teamId: bigint, channelId: bigint): ChannelFixture {
  const found = channels.find((c) => c.id === channelId && !c.deleted);
  if (!found) {
    throw supplierRefusal("channel not found", Code.NotFound, { case: "channelNotFound", value: {} });
  }
  inTeam(teamId, found.supplierId);
  return found;
}

function required(value: string, field: string) {
  if (value.trim() === "") {
    throw new ConnectError(`${field}: value is required`, Code.InvalidArgument);
  }
}

function channelTypeRequired(channelType: Marketplace) {
  if (channelType === Marketplace.UNSPECIFIED) {
    throw new ConnectError("channel_type: value must not be in list [0]", Code.InvalidArgument);
  }
}

// ── SupplierService ─────────────────────────────────────────────────────────────────────────────

export const supplierService: Partial<ServiceImpl<typeof SupplierService>> = {
  supplierList: (req) => {
    const q = (req.filter?.q ?? "").trim().toLowerCase();
    // The scope, as the server reads it: EVERY_TEAM any team; OTHER_TEAMS any team but the caller's (the restock popup's
    // Other Supplier tab — the-supplier-popup-has-my-supplier-and-other-supplier-tabs); OWN and UNSPECIFIED the caller's.
    const scope = req.filter?.scope ?? SupplierListScope.UNSPECIFIED;
    const inScope = (teamId: bigint) =>
      scope === SupplierListScope.EVERY_TEAM ||
      (scope === SupplierListScope.OTHER_TEAMS ? teamId !== req.teamId : teamId === req.teamId);
    const channelType = req.filter?.channelType ?? Marketplace.UNSPECIFIED;
    // Discover's Team filter — the team that keeps the supplier. 0 = any team.
    const ownerTeamId = req.filter?.ownerTeamId ?? 0n;
    // The range pills (the-range-pills-are-a-fixed-set) — over the goods stub's all-time figures, every team's, before
    // the page, lower-inclusive and upper-exclusive; a supplier with no goods reads 0.
    const sold = req.filter?.sold;
    const ready = req.filter?.ready;
    // The Gudang filter (the-warehouse-filters-before-the-team) — the suppliers whose goods were received there, every
    // team's; only the rows narrow, the bands above still test the whole figures (the-warehouse-filter-narrows-only-the-rows).
    const warehouseId = req.filter?.warehouseId ?? 0n;
    recordSupplierListBands(sold, ready, warehouseId);
    // The archive (a-supplier-and-its-store-can-be-archived): unset reads the live ones, ARCHIVED the archived ones.
    const archived = req.filter?.status === SupplierStatus.ARCHIVED;

    const found = newestFirst(
      suppliers
        .filter((s) => !s.deleted && inScope(s.teamId))
        .filter((s) => (s.archived ?? false) === archived)
        .filter((s) => ownerTeamId === 0n || s.teamId === ownerTeamId)
        .filter((s) => channelType === Marketplace.UNSPECIFIED || liveStoresOf(s.id).some((c) => c.channelType === channelType))
        .filter((s) => matches(q, s.name, s.address, s.contact, ...liveStoresOf(s.id).map((c) => c.name)))
        .filter((s) => inBand(goodsTotalsOf(s.id).sold, sold) && inBand(goodsTotalsOf(s.id).ready, ready))
        .filter((s) => receivedAt(s.id, warehouseId)),
    );
    // By name when asked — the server's order (supplierOrderClause): the name, then the id to break a tie.
    const byName =
      (req.sort?.s.case === "supplier" && req.sort.s.value === SupplierRowSort.NAME) ||
      (req.sort?.s.case === "general" && req.sort.s.value === GeneralSort.NAME);
    const asc = req.sort?.sortType === CommonSortType.ASC;
    const rows = byName
      ? [...found].sort((x, y) => (asc ? 1 : -1) * (x.name.localeCompare(y.name) || Number(x.id - y.id)))
      : found;
    const { rows: page, pageInfo } = pageOf(rows, req.page as PageReq);

    const supplierMap: Record<string, SupplierFixture> = {};
    const channelMap: Record<string, { channels: ReturnType<typeof wireChannel>[] }> = {};
    for (const s of page) {
      supplierMap[s.id.toString()] = s;
      channelMap[s.id.toString()] = { channels: liveStoresOf(s.id).map(wireChannel) };
    }

    // The slices asked for — the CHANNELS one is every supplier on the page, an empty set included.
    const wants = (slice: SupplierListDataType) => req.dataRequest.includes(slice);
    const items = [
      ...(wants(SupplierListDataType.SUPPLIER) ? [{ d: { case: "supplier" as const, value: { mapData: supplierMap } } }] : []),
      ...(wants(SupplierListDataType.CHANNELS) ? [{ d: { case: "channels" as const, value: { mapData: channelMap } } }] : []),
    ];

    return { items, ids: page.map((s) => s.id), pageInfo };
  },

  // Crosses teams by design (a warehouse reads a delivery's vendor), and a deleted supplier is still returned,
  // marked `deleted` — a past restock and the figures read its name.
  supplierByIds: (req) => {
    const items: Record<string, { items: { d: { case: "supplier"; value: { mapData: Record<string, SupplierFixture> } } }[] }> = {};

    for (const id of req.filter?.ids ?? []) {
      const found = suppliers.find((s) => s.id === id);
      if (found) {
        items[id.toString()] = { items: [{ d: { case: "supplier", value: { mapData: { [id.toString()]: found } } } }] };
      }
    }

    return { items };
  },

  // Any team's live supplier (another-team-sees-everything-of-a-supplier).
  supplierDetail: (req) => ({ supplier: live(req.supplierId) }),

  supplierCreate: (req) => {
    // only-a-selling-team-has-suppliers.
    const team = teams.find((t) => t.id === req.teamId);
    if (team?.type !== TeamType.SELLING) {
      throw supplierRefusal("only a selling team has suppliers", Code.FailedPrecondition, { case: "notSelling", value: {} });
    }

    required(req.name, "name");

    const row: SupplierFixture = {
      id: nextId(suppliers),
      teamId: req.teamId,
      name: req.name,
      contact: req.contact,
      address: req.address,
      description: req.description,
      deleted: false,
    };
    suppliers = [...suppliers, row];

    return { supplier: row };
  },

  supplierUpdate: (req) => {
    const row = inTeam(req.teamId, req.supplierId);

    if (req.name !== undefined) {
      required(req.name, "name");
    }

    const next: SupplierFixture = {
      ...row,
      name: req.name ?? row.name,
      contact: req.contact ?? row.contact,
      address: req.address ?? row.address,
      description: req.description ?? row.description,
    };
    suppliers = suppliers.map((s) => (s.id === row.id ? next : s));

    return { supplier: next };
  },

  // a-deleted-supplier-is-kept-for-its-figures: the row is marked, not removed — and its stores are left as they
  // are, hidden with it.
  supplierDelete: (req) => {
    const row = inTeam(req.teamId, req.supplierId);
    suppliers = suppliers.map((s) => (s.id === row.id ? { ...s, deleted: true } : s));

    return {};
  },

  // Arsipkan — the row's own flag; one already archived answers as archived again. Its stores are left as they are.
  supplierArchive: (req) => {
    supplierArchiveCalls.push({ rpc: "supplierArchive", teamId: req.teamId, id: req.supplierId });
    const row = inTeam(req.teamId, req.supplierId);
    const next: SupplierFixture = { ...row, archived: true };
    suppliers = suppliers.map((s) => (s.id === row.id ? next : s));

    return { supplier: next };
  },

  // Keluarkan dari Arsip — an archived one only; a live one answers NotFound (nothing to bring back).
  supplierUnarchive: (req) => {
    supplierArchiveCalls.push({ rpc: "supplierUnarchive", teamId: req.teamId, id: req.supplierId });
    const row = inTeam(req.teamId, req.supplierId);
    if (!row.archived) {
      throw supplierRefusal("supplier not found", Code.NotFound, { case: "supplierNotFound", value: {} });
    }
    const next: SupplierFixture = { ...row, archived: false };
    suppliers = suppliers.map((s) => (s.id === row.id ? next : s));

    return { supplier: next };
  },
};

// ── SupplierChannelService ──────────────────────────────────────────────────────────────────────

/**
 * The Toko tab's set — one live supplier's live stores, searched and typed, newest first; under the page's warehouse chip
 * only the stores whose goods were received there (the goods stub's lots, a-supplier-page-is-scoped-by-its-warehouses).
 * The list and its export.
 */
function storeRows(
  filter:
    | { supplierId: bigint; q: string; channelType: Marketplace; warehouseId: bigint; status?: SupplierChannelStatus }
    | undefined,
): ChannelFixture[] {
  const supplier = live(filter?.supplierId ?? 0n);
  const q = (filter?.q ?? "").trim().toLowerCase();
  const channelType = filter?.channelType ?? Marketplace.UNSPECIFIED;
  const warehouseId = filter?.warehouseId ?? 0n;
  // The fold *Toko pemasok di arsip (n)* asks for ARCHIVED; unset is the live stores.
  const rows =
    filter?.status === SupplierChannelStatus.ARCHIVED
      ? channels.filter((c) => c.supplierId === supplier.id && !c.deleted && c.archived)
      : liveStoresOf(supplier.id);

  return newestFirst(
    rows
      .filter((c) => channelType === Marketplace.UNSPECIFIED || c.channelType === channelType)
      .filter((c) => matches(q, c.name, c.uri, c.description))
      .filter((c) => warehouseId === 0n || storeReceivedAt(supplier.id, c.id, warehouseId)),
  );
}

type ProductFilter =
  | { supplierId: bigint; q: string; productTeamId: bigint; storeId: bigint; noStore: boolean; warehouseId: bigint }
  | undefined;

/** A link under the page's warehouse chip: its own warehouses, or where the goods stub holds a lot for its store. */
const productAt = (l: SupplierProductFixture, warehouseId: bigint) =>
  l.warehouses ? l.warehouses.includes(warehouseId) : storeReceivedAt(l.supplierId, l.channelId, warehouseId);

const DAY_SECONDS = 86_400n;
const daysAgoUnix = (days: number) => BigInt(Math.floor(Date.now() / 1000)) - BigInt(days) * DAY_SECONDS;

/**
 * The Produk tab's set — one live supplier's links, a link hiding with its deleted store, narrowed by team, by one
 * store or "no store" and by the page's warehouse chip, searched by the product's name or SKU or the store's name; newest
 * restock first, the newest link breaking a tie. The list and its export.
 */
function productRows(filter: ProductFilter): SupplierProductFixture[] {
  const supplier = live(filter?.supplierId ?? 0n);
  const q = (filter?.q ?? "").trim().toLowerCase();
  const storeName = (l: SupplierProductFixture) => channels.find((c) => c.id === l.channelId)?.name ?? "";

  return supplierProducts
    .filter((l) => l.supplierId === supplier.id)
    .filter((l) => l.channelId === 0n || channels.some((c) => c.id === l.channelId && !c.deleted))
    .filter((l) => !filter?.productTeamId || l.teamId === filter.productTeamId)
    .filter((l) => (filter?.noStore ? l.channelId === 0n : !filter?.storeId || l.channelId === filter.storeId))
    .filter((l) => !filter?.warehouseId || productAt(l, filter.warehouseId))
    .filter((l) => {
      const product = productCatalogue[l.productId.toString()];
      return matches(q, product?.name ?? "", product?.productCode ?? "", storeName(l));
    })
    .sort((a, b) => a.lastDaysAgo - b.lastDaysAgo || (a.id > b.id ? -1 : 1));
}

/** One link as the wire carries it — the product named, the store named and typed, the figures or none. */
function wireProduct(l: SupplierProductFixture): Omit<SupplierProduct, "$typeName" | "figures"> & {
  figures?: { soldUnits: bigint; orders: bigint; lastOrderUnix: bigint; readyUnits: bigint };
} {
  const product = productCatalogue[l.productId.toString()];
  const store = channels.find((c) => c.id === l.channelId);

  return {
    id: l.id,
    productId: l.productId,
    teamId: l.teamId,
    productName: product?.name ?? "",
    productCode: product?.productCode ?? "",
    productThumbnailUrl: product?.thumbnailUrl ?? "",
    channelId: l.channelId,
    channelName: store?.name ?? "",
    channelType: store?.channelType ?? Marketplace.UNSPECIFIED,
    firstRestockedUnix: daysAgoUnix(l.firstDaysAgo),
    lastRestockedUnix: daysAgoUnix(l.lastDaysAgo),
    figures: l.figures
      ? {
          soldUnits: BigInt(l.figures.sold),
          orders: BigInt(l.figures.orders),
          lastOrderUnix: l.figures.lastOrderDaysAgo === null ? 0n : daysAgoUnix(l.figures.lastOrderDaysAgo),
          readyUnits: BigInt(l.figures.ready),
        }
      : undefined,
  };
}

/** An export's link in Storybook: an empty data: URL, so the download a story triggers goes nowhere. */
const EMPTY_XLSX = "data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,";

export const supplierChannelService: Partial<ServiceImpl<typeof SupplierChannelService>> = {
  // Stores by id, DELETED ONES INCLUDED and marked — what a restock line reads to show its store, badged when it is
  // gone (a-deleted-supplier-still-shows-with-a-badge). An unknown id is simply absent.
  supplierChannelByIds: (req) => {
    const out: Record<string, ReturnType<typeof wireChannel> & { deleted: boolean }> = {};
    for (const id of req.ids) {
      const found = channels.find((c) => c.id === id);
      if (found) out[id.toString()] = { ...wireChannel(found), deleted: found.deleted };
    }
    return { channels: out };
  },

  // Any team's live supplier's live stores — searched, filtered and paged here, as the server does.
  supplierChannelList: (req) => {
    const rows = storeRows(req.filter);
    const { rows: page, pageInfo } = pageOf(rows, req.page as PageReq);

    const mapData: Record<string, ReturnType<typeof wireChannel>> = {};
    for (const c of page) {
      mapData[c.id.toString()] = wireChannel(c);
    }

    return {
      items: [{ d: { case: "supplierChannel", value: { mapData } } }],
      ids: page.map((c) => c.id),
      pageInfo,
    };
  },

  // THE TOKO TAB AS A FILE (each-supplier-tab-exports-its-own-table): the list's own set, every page — progress, then the
  // link. What was asked is kept for the story to read (supplierExportScenario).
  supplierChannelExport: async function* (req) {
    const rows = storeRows(req.filter);
    const total = BigInt(rows.length);

    supplierExportScenario.stores.push({
      teamId: req.teamId,
      supplierId: req.filter?.supplierId ?? 0n,
      q: req.filter?.q ?? "",
      channelType: req.filter?.channelType ?? Marketplace.UNSPECIFIED,
      warehouseId: req.filter?.warehouseId ?? 0n,
      rows: rows.length,
    });

    yield { message: "exporting supplier stores", done: 0n, total };
    yield { message: "the file is ready", done: total, total, downloadUrl: EMPTY_XLSX, filename: "toko-pemasok.xlsx" };
  },

  // THE PRODUK TAB — any team's live supplier's products, searched, narrowed and paged here, as the server does.
  supplierProductList: (req) => {
    const rows = productRows(req.filter);
    const { rows: page, pageInfo } = pageOf(rows, req.page as PageReq);

    const mapData: Record<string, ReturnType<typeof wireProduct>> = {};
    for (const l of page) {
      mapData[l.id.toString()] = wireProduct(l);
    }

    return {
      items: [{ d: { case: "product", value: { mapData } } }],
      ids: page.map((l) => l.id),
      pageInfo,
    };
  },

  // THE PRODUK TAB AS A FILE: the list's own set, every page — progress, then the link; what was asked is kept.
  supplierProductExport: async function* (req) {
    const rows = productRows(req.filter);
    const total = BigInt(rows.length);

    supplierExportScenario.products.push({
      teamId: req.teamId,
      supplierId: req.filter?.supplierId ?? 0n,
      q: req.filter?.q ?? "",
      productTeamId: req.filter?.productTeamId ?? 0n,
      storeId: req.filter?.storeId ?? 0n,
      noStore: req.filter?.noStore ?? false,
      warehouseId: req.filter?.warehouseId ?? 0n,
      rows: rows.length,
    });

    yield { message: "exporting supplier products", done: 0n, total };
    yield { message: "the file is ready", done: total, total, downloadUrl: EMPTY_XLSX, filename: "produk-pemasok.xlsx" };
  },

  supplierChannelCreate: (req) => {
    inTeam(req.teamId, req.supplierId);
    channelTypeRequired(req.channelType);
    required(req.name, "name");

    const row: ChannelFixture = {
      id: nextId(channels),
      supplierId: req.supplierId,
      channelType: req.channelType,
      name: req.name,
      uri: req.uri,
      description: req.description,
      deleted: false,
    };
    channels = [...channels, row];

    return { channel: wireChannel(row) };
  },

  supplierChannelUpdate: (req) => {
    const row = channelInTeam(req.teamId, req.channelId);

    if (req.name !== undefined) {
      required(req.name, "name");
    }
    if (req.channelType !== undefined) {
      channelTypeRequired(req.channelType);
    }

    const next: ChannelFixture = {
      ...row,
      channelType: req.channelType ?? row.channelType,
      name: req.name ?? row.name,
      uri: req.uri ?? row.uri,
      description: req.description ?? row.description,
    };
    channels = channels.map((c) => (c.id === row.id ? next : c));

    return { channel: wireChannel(next) };
  },

  // a-store-delete-is-soft-too: the store is marked, not removed.
  supplierChannelDelete: (req) => {
    const row = channelInTeam(req.teamId, req.channelId);
    channels = channels.map((c) => (c.id === row.id ? { ...c, deleted: true } : c));

    return {};
  },

  // A store's Arsipkan — its own flag (its supplier may be archived too); one already archived answers archived again.
  supplierChannelArchive: (req) => {
    supplierArchiveCalls.push({ rpc: "supplierChannelArchive", teamId: req.teamId, id: req.channelId });
    const row = channelInTeam(req.teamId, req.channelId);
    const next: ChannelFixture = { ...row, archived: true };
    channels = channels.map((c) => (c.id === row.id ? next : c));

    return { channel: wireChannel(next) };
  },

  // A store's Keluarkan dari Arsip — an archived one only; a live one answers NotFound.
  supplierChannelUnarchive: (req) => {
    supplierArchiveCalls.push({ rpc: "supplierChannelUnarchive", teamId: req.teamId, id: req.channelId });
    const row = channelInTeam(req.teamId, req.channelId);
    if (!row.archived) {
      throw supplierRefusal("channel not found", Code.NotFound, { case: "channelNotFound", value: {} });
    }
    const next: ChannelFixture = { ...row, archived: false };
    channels = channels.map((c) => (c.id === row.id ? next : c));

    return { channel: wireChannel(next) };
  },
};

// ── SupplierAnalyticService ─────────────────────────────────────────────────────────────────────
//
// `metrics/suppliers`, read from supplierFigureFixtures.ts the way supplier_service reads its folded table
// (docs/business/analytic/rpc_provide.md): MetricSearch ranks the keys that have figures — the key DESC breaking a tie,
// and by broken rate only the keys with the proto's `rank_min_sample` units ranked, the rest after them in key order —
// and MetricData fills every asked key, zero when quiet, or reads the SUMMARY headline. Every team's restocks unless one
// is picked; a deleted supplier keeps its figures.

type Metric = Omit<FigureFixture, "daysAgo" | "supplierId" | "productId" | "teamId" | "warehouseId"> & { brokenRate: number };

const zeroMetric = (): Metric => ({
  restockCount: 0n,
  restockValuation: 0,
  shippingLostCount: 0n,
  shippingLostValuation: 0,
  shippingBrokenCount: 0n,
  shippingBrokenValuation: 0,
  salesCount: 0n,
  salesValue: 0,
  brokenRate: 0,
});

const unitsOf = (m: Metric) => m.restockCount + m.shippingLostCount + m.shippingBrokenCount;

/** A row added in — its broken rate recomputed from the new sums, never averaged. */
function addRow(m: Metric, r: FigureFixture): Metric {
  const next = {
    restockCount: m.restockCount + r.restockCount,
    restockValuation: m.restockValuation + r.restockValuation,
    shippingLostCount: m.shippingLostCount + r.shippingLostCount,
    shippingLostValuation: m.shippingLostValuation + r.shippingLostValuation,
    shippingBrokenCount: m.shippingBrokenCount + r.shippingBrokenCount,
    shippingBrokenValuation: m.shippingBrokenValuation + r.shippingBrokenValuation,
    salesCount: m.salesCount + r.salesCount,
    salesValue: m.salesValue + r.salesValue,
    brokenRate: 0,
  };
  const units = unitsOf(next);

  return { ...next, brokenRate: units > 0n ? Number(next.shippingBrokenCount) / Number(units) : 0 };
}

/**
 * The rows the filters keep — the window (inclusive), whose restocks, one supplier, the suppliers the search finds, and
 * a supplier page's warehouse chip (the-supplier-reports-carry-the-warehouse): the rows filed under that warehouse.
 */
function figureRowsFor(filters: FilterItem[] | undefined): FigureFixture[] {
  let start = "";
  let end = "";
  let restockTeamId = 0n;
  let supplierId = 0n;
  let keyword = "";
  let warehouseId = 0n;

  for (const item of filters ?? []) {
    if (item.f.case === "dateRangeFilter") {
      start = item.f.value.dateMin;
      end = item.f.value.dateMax;
    }
    if (item.f.case === "teamFilter") restockTeamId = item.f.value.teamId;
    if (item.f.case === "supplierFilter") supplierId = item.f.value.supplierId;
    if (item.f.case === "supplierKeywordFilter") keyword = item.f.value.q.trim().toLowerCase();
    if (item.f.case === "warehouseFilter") warehouseId = item.f.value.warehouseId;
  }

  // The search, as the server runs it (the-supplier-report-keeps-its-search): what SupplierList's `q` finds, deleted
  // suppliers included — they are still ranked.
  const found =
    keyword === ""
      ? undefined
      : new Set(
          suppliers
            .filter((s) => matches(keyword, s.name, s.address, s.contact, ...liveStoresOf(s.id).map((c) => c.name)))
            .map((s) => s.id),
        );

  return figureFixtures.filter((r) => {
    const day = dayAgo(r.daysAgo);

    return (
      day >= start &&
      day <= end &&
      (restockTeamId === 0n || r.teamId === restockTeamId) &&
      (supplierId === 0n || r.supplierId === supplierId) &&
      (warehouseId === 0n || r.warehouseId === warehouseId) &&
      (found === undefined || found.has(r.supplierId))
    );
  });
}

/** Monday of the week a `yyyy-mm-dd` falls in. */
function mondayOf(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  const back = (new Date(t).getUTCDay() + 6) % 7;

  return new Date(t - back * 86_400_000).toISOString().slice(0, 10);
}

/** A row's key for a group — an id, or the first day of its period. */
function keyOf(r: FigureFixture, group: GroupType): string {
  const day = dayAgo(r.daysAgo);

  switch (group) {
    case GroupType.SUPPLIER:
      return r.supplierId.toString();
    case GroupType.PRODUCT:
      return r.productId.toString();
    case GroupType.WEEKLY:
      return mondayOf(day);
    case GroupType.MONTHLY:
      return `${day.slice(0, 7)}-01`;
    case GroupType.YEARLY:
      return `${day.slice(0, 4)}-01-01`;
    default:
      return day;
  }
}

const isDayGroup = (group: GroupType) =>
  group === GroupType.DAILY || group === GroupType.WEEKLY || group === GroupType.MONTHLY || group === GroupType.YEARLY;

function grouped(filters: FilterItem[] | undefined, group: GroupType): Map<string, Metric> {
  const out = new Map<string, Metric>();
  for (const r of figureRowsFor(filters)) {
    const k = keyOf(r, group);
    out.set(k, addRow(out.get(k) ?? zeroMetric(), r));
  }

  return out;
}

/** The larger key first — an id by number, a day by date — the tie-break every sort ends on. */
const keyDesc = (a: string, b: string) => (a.length !== b.length ? b.length - a.length : b < a ? -1 : b > a ? 1 : 0);

/** A proto field name as the generated message spells it — `restock_valuation` → `restockValuation`. */
const camel = (field: string) => field.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()) as keyof Metric;

export const supplierAnalyticService: Partial<ServiceImpl<typeof SupplierAnalyticService>> = {
  // THE STATISTIK TAB AS A FILE (each-supplier-tab-exports-its-own-table): the view on screen over the tab's filters —
  // one supplier, Per Periode at a day, month or year, or Per Produk. Refused as the server refuses: no supplier, or a
  // group the tab never shows. What was asked is kept for the story to read.
  supplierFigureExport: async function* (req) {
    if (!req.filters.some((f) => f.f.case === "supplierFilter")) {
      throw supplierRefusal("the Statistik tab is one supplier's — a supplier filter is required", Code.InvalidArgument, {
        case: "figureExportNeedsSupplier",
        value: {},
      });
    }
    if (![GroupType.DAILY, GroupType.MONTHLY, GroupType.YEARLY, GroupType.PRODUCT].includes(req.groupBy)) {
      throw new ConnectError("group_by: value must be in list [2, 4, 5, 6]", Code.InvalidArgument);
    }

    supplierExportScenario.figures.push({ teamId: req.teamId, groupBy: req.groupBy, filters: req.filters });

    const total = BigInt(grouped(req.filters, req.groupBy).size);

    yield { message: "exporting", done: 0n, total };
    yield { message: "the file is ready", done: total, total, downloadUrl: EMPTY_XLSX, filename: "statistik-pemasok.xlsx" };
  },

  // THE SUPPLIER REPORT AS A FILE (a-report-export-is-the-whole-view-as-a-file): the whole ranking over the report's own
  // filters and order. Refused as the server refuses: one supplier (that is its Statistik tab). What was asked is kept
  // for the story to read.
  supplierReportExport: async function* (req) {
    if (req.filters.some((f) => f.f.case === "supplierFilter")) {
      throw supplierRefusal("the Supplier Report ranks every supplier", Code.InvalidArgument, { case: "reportOneSupplier", value: {} });
    }

    const rows = grouped(req.filters, GroupType.SUPPLIER).size;
    supplierExportScenario.reports.push({ teamId: req.teamId, filters: req.filters, sort: req.sort, rows });

    const total = BigInt(rows);

    yield { message: "exporting the ranking", done: 0n, total };
    yield { message: "the file is ready", done: total, total, downloadUrl: EMPTY_XLSX, filename: "laporan-pemasok.xlsx" };
  },

  metricSearch: (req) => {
    const field = req.sort?.field ?? "";
    const sortable = SupplierMetricSchema.fields.find((f) => f.name === field);
    if (!sortable || !getOption(sortable, metric_sort).canSort) {
      throw new ConnectError(`metrics/suppliers cannot be sorted by ${field}`, Code.InvalidArgument);
    }

    const asc = req.sort?.sortType === SortType.ASC;
    const value = (m: Metric) => Number(m[camel(field)]);
    const minimum = BigInt(getOption(sortable, metric_sort).rankMinSample);

    const ranked = [...grouped(req.filters, req.groupBy).entries()].sort(([ka, a], [kb, b]) => {
      const rankedA = unitsOf(a) >= minimum;
      const rankedB = unitsOf(b) >= minimum;
      if (rankedA !== rankedB) return rankedA ? -1 : 1;
      if (rankedA && value(a) !== value(b)) return asc ? value(a) - value(b) : value(b) - value(a);

      return keyDesc(ka, kb);
    });

    const offset = req.page?.offset ?? 0;
    const limit = req.page?.limit ?? 20;
    const page = ranked.slice(offset, offset + limit).map(([k]) => k);

    return {
      keys: isDayGroup(req.groupBy)
        ? { k: { case: "days", value: { days: page } } }
        : { k: { case: "ids", value: { ids: page.map(BigInt) } } },
      hasNext: ranked.length > offset + limit,
    };
  },

  metricData: (req) => {
    if (req.groupBy === GroupType.SUMMARY) {
      let total = zeroMetric();
      for (const r of figureRowsFor(req.filters)) total = addRow(total, r);

      return { asOfUnix: FOLDED_AS_OF, metricDatas: req.metricIds.map(() => ({ m: { case: "supplierSummary" as const, value: total } })) };
    }

    const byKey = grouped(req.filters, req.groupBy);

    if (req.keys?.k.case === "days") {
      const items: Record<string, Metric> = {};
      for (const day of req.keys.k.value.days) items[day] = byKey.get(day) ?? zeroMetric();

      return { asOfUnix: FOLDED_AS_OF, metricDatas: req.metricIds.map(() => ({ m: { case: "supplierByDay" as const, value: { items } } })) };
    }

    const items: Record<string, Metric> = {};
    for (const id of req.keys?.k.case === "ids" ? req.keys.k.value.ids : []) {
      items[id.toString()] = byKey.get(id.toString()) ?? zeroMetric();
    }

    return { asOfUnix: FOLDED_AS_OF, metricDatas: req.metricIds.map(() => ({ m: { case: "supplierById" as const, value: { items } } })) };
  },
};
