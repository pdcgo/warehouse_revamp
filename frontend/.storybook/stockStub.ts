// stock_service (warehouse.stock.v1) as Storybook's stub — Thoni's design, docs/business/stock_thoni/. PROTOTYPE: no
// server answers these RPCs until design_accept, so this IS their behaviour for now, and it plays the owner's rules:
//
//   restock_flow.md   kunci resi                  a receipt held by a restock that is not cancelled refuses a new one
//                     items milik tim             every item must be the team's own product
//                     Tandai Tiba                 ongoing → arrived, by the restock's warehouse only
//                     Penempatan                  arrived → approved; per item placed = created count; racks of this
//                                                 warehouse; unit costs frozen, each rounded DOWN
//                     Pembatalan                  ongoing only, by the owning team only
//   rack_flow.md      nama-rak-unik-per-gudang    case-blind, per warehouse
//                     isi-rak-menjumlah-baik-dan-rusak   a rack's counts sum good and broken units
//   context.md        rpc-hanya-menerima-type-miliknya   (every tx here is a restock, so it holds trivially)
//
// WRITEABLE: what one step writes, the next step reads. preview.tsx resets it in its `beforeEach`.

import { Code, ConnectError, type ServiceImpl } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";

import { CommonSortType } from "../src/gen/warehouse/common/v1/list_pb";
import { TeamType } from "../src/gen/warehouse/team/v1/team_pb";
import { FinancialAccountStatus } from "../src/gen/warehouse/financial_account/v1/financial_account_pb";
import { AdjustmentType, type AdjustmentService, type StockAdjustRequest } from "../src/gen/warehouse/stock/v1/adjustment_pb";
import type { MoveService, RackMoveRequest } from "../src/gen/warehouse/stock/v1/move_pb";
import {
  RackHistoryGroup,
  RackHistoryKind,
  RackRowSort,
  type Rack,
  type RackService,
} from "../src/gen/warehouse/stock/v1/rack_pb";
import {
  PlacedKind,
  RestockDateType,
  RestockStatus,
  type Restock,
  type RestockListFilter,
  type RestockService,
} from "../src/gen/warehouse/stock/v1/restock_pb";
import type { SkuService } from "../src/gen/warehouse/stock/v1/sku_pb";
import { products, teams } from "./fixtures";
import { financialAccounts } from "./financialAccountFixtures";
import {
  type RackRecord,
  type RestockRecord,
  stockRackSeed,
  daysAgo,
  stockRestockSeed,
} from "./stockFixtures";
import { SELF_ID } from "./userStub";
import { allProducts } from "./productStub";
import { channelFixtures } from "./supplierFixtures";
import { isSharedWith } from "./documentShares";

let racks: RackRecord[] = [];
let restocks: RestockRecord[] = [];
let nextId = 9000n;

/** One SKU changed on one rack by one event — what RackHistoryList reads. */
interface HistoryRecord {
  rackId: bigint;
  kind: RackHistoryKind;
  skuId: bigint;
  good: bigint;
  broken: bigint;
  createdBy: bigint;
  createdAt: Date;
  restock?: RestockRecord;
  otherRackId?: bigint;
  notes?: string;
}
let history: HistoryRecord[] = [];
// The date the stub's writes carry; `fillStockRack` sets it to write a past.
let clock: Date | undefined;
const now = () => clock ?? new Date();

/** The restock the last create stored — for a story to read what the screen sent. */
export const lastStockRestock = () => restocks[restocks.length - 1]!;
export const stockRestock = (id: bigint) => restocks.find((r) => r.id === id)!;

export function resetStockStub() {
  racks = stockRackSeed.map((r) => ({ ...r }));
  restocks = structuredClone(stockRestockSeed);
  nextId = 9000n;
  history = [];
  clock = undefined;
  for (const r of restocks) if (r.placements.length > 0) recordPlacement(r);
}

const placedAt = (r: RestockRecord) => r.logs.find((l) => l.status === RestockStatus.APPROVED)!;

// One row per SKU per rack it was put on, good and broken together.
function recordPlacement(r: RestockRecord) {
  const by = placedAt(r);
  for (const p of r.placements) {
    if (p.rackId === undefined) continue;
    const skuId = r.items.find((i) => i.id === p.itemId)!.skuId;
    let row = history.find((h) => h.restock === r && h.rackId === p.rackId && h.skuId === skuId);
    if (!row) {
      row = { rackId: p.rackId, kind: RackHistoryKind.PLACED, skuId, good: 0n, broken: 0n, createdBy: by.createdBy, createdAt: by.createdAt, restock: r };
      history.push(row);
    }
    if (p.kind === PlacedKind.GOOD) row.good += p.count;
    else {
      row.broken += p.count;
      row.notes = p.notes ?? row.notes;
    }
  }
}

/** A rack with a story: A-01 (501) holding two teams' goods from three restocks, some broken, lost, found and moved. */
export function fillStockRack() {
  const arrive = (r: Omit<RestockRecord, "warehouseId" | "shippingId" | "paymentId" | "shippingFee" | "additionalShippingFee" | "createdBy">) => {
    const full: RestockRecord = { ...r, warehouseId: 11n, shippingId: 91n, paymentId: 1501n, shippingFee: 0n, additionalShippingFee: 0n, createdBy: 61n };
    restocks.push(full);
    recordPlacement(full);
  };
  const placed = (n: number, hour: number) => [{ status: RestockStatus.APPROVED, createdBy: 62n, createdAt: daysAgo(n, hour) }];

  arrive({
    id: 607n, teamId: 12n, receipt: "JNE0077771234", createdAt: daysAgo(6), logs: placed(5, 10),
    items: [
      { id: 6071n, skuId: 74n, supplierId: 31n, count: 20n, total: 1_200_000n },
      { id: 6072n, skuId: 76n, supplierId: 31n, count: 48n, total: 720_000n },
    ],
    placements: [
      { itemId: 6071n, kind: PlacedKind.GOOD, count: 20n, rackId: 501n },
      { itemId: 6072n, kind: PlacedKind.GOOD, count: 45n, rackId: 501n },
      { itemId: 6072n, kind: PlacedKind.BROKEN, count: 3n, rackId: 501n, notes: "Tutup bocor" },
    ],
  });
  arrive({
    id: 608n, teamId: 15n, receipt: "SCP000999888", createdAt: daysAgo(4), logs: placed(3, 14),
    items: [
      { id: 6081n, skuId: 700n, supplierId: 36n, count: 30n, total: 330_000n },
      { id: 6082n, skuId: 702n, supplierId: 36n, count: 50n, total: 900_000n },
    ],
    placements: [
      { itemId: 6081n, kind: PlacedKind.GOOD, count: 30n, rackId: 501n },
      { itemId: 6082n, kind: PlacedKind.GOOD, count: 50n, rackId: 501n },
    ],
  });

  const move = (from: bigint, to: bigint, skuId: bigint, good: bigint) =>
    moveUnits({ warehouseId: 11n, fromRackId: from, toRackId: to, items: [{ skuId, good, broken: 0n }] });
  const adjust = (type: AdjustmentType, skuId: bigint, count: bigint, notes?: string, brokenRackId = 0n) =>
    adjustUnits({ warehouseId: 11n, type, rackId: 501n, brokenRackId, items: [{ skuId, count, notes }] });

  clock = daysAgo(2, 9);
  move(501n, 504n, 702n, 10n);
  clock = daysAgo(2, 15);
  adjust(AdjustmentType.LOST, 700n, 4n, "Tidak ada saat dicek");
  clock = daysAgo(1, 10);
  adjust(AdjustmentType.BROKEN, 74n, 2n, "Karung sobek", 505n);
  clock = daysAgo(1, 11);
  adjust(AdjustmentType.BROKEN, 702n, 1n, undefined, 501n);
  clock = daysAgo(1, 16);
  adjust(AdjustmentType.FOUND, 700n, 1n);
  clock = undefined;
}

/** One unit each of eleven products on A-1 (506) — one more than a page of ten. Returns their codes, by name. */
export function crowdStockRack() {
  const eleven = allProducts().slice(0, 11);
  restocks.push({
    id: 609n, warehouseId: 11n, shippingId: 91n, paymentId: 1501n, shippingFee: 0n, additionalShippingFee: 0n, createdBy: 61n,
    teamId: 12n, receipt: "JNE0099990000", createdAt: daysAgo(6), logs: [{ status: RestockStatus.APPROVED, createdBy: 62n, createdAt: daysAgo(5, 10) }],
    items: eleven.map((p, i) => ({ id: 6091n + BigInt(i), skuId: p.id, supplierId: 31n, count: 1n, total: 1_000n })),
    placements: eleven.map((_, i) => ({ itemId: 6091n + BigInt(i), kind: PlacedKind.GOOD, count: 1n, rackId: 506n })),
  });
  return eleven.sort((a, b) => a.name.localeCompare(b.name)).map((p) => p.productCode);
}
resetStockStub();

const fail = (code: Code, msg: string) => new ConnectError(msg, code);

// ── racks ─────────────────────────────────────────────────────────────────────────────────────────

function rackCounts(rackId: bigint) {
  const perSku = new Map<string, bigint>();
  for (const r of restocks) {
    for (const p of r.placements) {
      if (p.rackId !== rackId || p.kind === PlacedKind.LOST) continue;
      const sku = r.items.find((i) => i.id === p.itemId)!.skuId.toString();
      perSku.set(sku, (perSku.get(sku) ?? 0n) + p.count);
    }
  }
  const counted = [...perSku.values()].filter((n) => n > 0n);
  return { skuCount: BigInt(counted.length), skuSum: counted.reduce((a, b) => a + b, 0n) };
}

function rackOut(r: RackRecord) {
  return {
    id: r.id,
    warehouseId: r.warehouseId,
    name: r.name,
    imageUrl: r.imageUrl,
    createdAt: timestampFromDate(r.createdAt),
    ...rackCounts(r.id),
  };
}

function nameTaken(warehouseId: bigint, name: string, except?: bigint) {
  const n = name.trim().toLowerCase();
  return racks.some((r) => r.warehouseId === warehouseId && r.id !== except && r.name.toLowerCase() === n);
}

export const stockRackService: Partial<ServiceImpl<typeof RackService>> = {
  rackList(req) {
    const q = (req.filter?.q ?? "").trim().toLowerCase();
    let rows = racks
      .filter((r) => r.warehouseId === req.warehouseId)
      .filter((r) => q === "" || r.name.toLowerCase().includes(q))
      .map(rackOut)
      .filter((r) => !req.filter?.emptyOnly || r.skuSum === 0n);

    const by = req.sort?.s.case === "rack" ? req.sort.s.value : RackRowSort.UNSPECIFIED;
    const dir = req.sort?.sortType === CommonSortType.ASC ? 1 : -1;
    const value = (r: (typeof rows)[number]) =>
      by === RackRowSort.SKU_COUNT ? r.skuCount : by === RackRowSort.SKU_SUM ? r.skuSum : r.createdAt!.seconds;

    rows.sort((a, b) => {
      // Typed exactly, a name comes first whatever the sort (nama-persis-selalu-pertama).
      const exact = Number(b.name.toLowerCase() === q) - Number(a.name.toLowerCase() === q);
      if (q !== "" && exact !== 0) return exact;
      if (by === RackRowSort.NAME || by === RackRowSort.UNSPECIFIED) {
        const c = a.name.localeCompare(b.name) * (by === RackRowSort.NAME ? dir : 1);
        return c !== 0 ? c : Number(a.id - b.id);
      }
      const c = value(a) === value(b) ? 0 : value(a) > value(b) ? dir : -dir;
      return c !== 0 ? c : Number(a.id - b.id); // every sort ends on id (urutan-rak-diakhiri-id)
    });

    const { page = 1, limit = 20 } = req.page ?? {};
    const total = rows.length;
    rows = rows.slice((page - 1) * limit, page * limit);

    const mapData: Record<string, Rack> = {};
    for (const r of rows) mapData[r.id.toString()] = r as Rack;

    return {
      items: [{ d: { case: "rack", value: { mapData } } }],
      ids: rows.map((r) => r.id),
      pageInfo: { currentPage: page, totalPage: Math.max(1, Math.ceil(total / limit)), totalItems: BigInt(total) },
    };
  },

  rackCreate(req) {
    if (nameTaken(req.warehouseId, req.name)) {
      throw fail(Code.AlreadyExists, `rack "${req.name.trim()}" already exists in this warehouse`);
    }
    const id = nextId++;
    racks.push({ id, warehouseId: req.warehouseId, name: req.name.trim(), imageUrl: req.imageUrl, createdAt: new Date() });
    return { id };
  },

  rackUpdate(req) {
    const rack = racks.find((r) => r.id === req.rackId && r.warehouseId === req.warehouseId);
    if (!rack) throw fail(Code.NotFound, "rack not found");
    if (nameTaken(req.warehouseId, req.name, rack.id)) {
      throw fail(Code.AlreadyExists, `rack "${req.name.trim()}" already exists in this warehouse`);
    }
    rack.name = req.name.trim();
    if (req.imageUrl !== undefined) rack.imageUrl = req.imageUrl || undefined;
    return {};
  },

  rackDetail(req) {
    const rack = rackOf(req);
    const sum = (kind: PlacedKind) => allProducts().reduce((n, p) => n + held(rack.id, p.id, kind), 0n);
    return { rack: rackOut(rack), good: sum(PlacedKind.GOOD), broken: sum(PlacedKind.BROKEN) };
  },

  rackArrivalList(req) {
    const rack = rackOf(req);
    const rows = [...restocks]
      .map((r) => {
        const on = (kind: PlacedKind) =>
          slotsOn(rack.id, req.skuId, kind).reduce((n, s) => (s.restock === r ? n + s.slot.count : n), 0n);
        return { r, good: on(PlacedKind.GOOD), broken: on(PlacedKind.BROKEN) };
      })
      .filter((x) => x.good + x.broken > 0n)
      .map(({ r, good, broken }) => ({
        txId: r.id,
        receipt: r.receipt,
        placedAt: timestampFromDate(placedAt(r).createdAt),
        good,
        broken,
      }))
      .sort((a, b) => Number(a.placedAt.seconds - b.placedAt.seconds));
    return paged(rows, req.page);
  },

  rackHistoryList(req) {
    const rack = rackOf(req);
    const rows = history
      .filter((h) => h.rackId === rack.id)
      .filter((h) => req.group === RackHistoryGroup.UNSPECIFIED || GROUP[h.kind] === req.group)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((h) => {
        const p = allProducts().find((x) => x.id === h.skuId)!;
        return {
          kind: h.kind,
          skuId: h.skuId,
          teamId: p.teamId,
          productCode: p.productCode,
          name: p.name,
          good: h.good,
          broken: h.broken,
          createdBy: h.createdBy,
          createdAt: timestampFromDate(h.createdAt),
          txId: h.restock?.id ?? 0n,
          receipt: h.restock?.receipt ?? "",
          otherRackId: h.otherRackId ?? 0n,
          otherRackName: racks.find((r) => r.id === h.otherRackId)?.name ?? "",
          notes: h.notes ?? "",
        };
      });
    return paged(rows, req.page);
  },
};

const GROUP: Record<RackHistoryKind, RackHistoryGroup> = {
  [RackHistoryKind.UNSPECIFIED]: RackHistoryGroup.UNSPECIFIED,
  [RackHistoryKind.PLACED]: RackHistoryGroup.PLACEMENT,
  [RackHistoryKind.MOVED_IN]: RackHistoryGroup.MOVE,
  [RackHistoryKind.MOVED_OUT]: RackHistoryGroup.MOVE,
  [RackHistoryKind.BROKEN]: RackHistoryGroup.ADJUSTMENT,
  [RackHistoryKind.LOST]: RackHistoryGroup.ADJUSTMENT,
  [RackHistoryKind.FOUND]: RackHistoryGroup.ADJUSTMENT,
};

function rackOf(req: { warehouseId: bigint; rackId: bigint }) {
  const rack = racks.find((r) => r.id === req.rackId && r.warehouseId === req.warehouseId);
  if (!rack) throw fail(Code.NotFound, "rack not found");
  return rack;
}

function paged<T>(all: T[], at?: { page: number; limit: number }) {
  const { page = 1, limit = 20 } = at ?? {};
  return {
    rows: all.slice((page - 1) * limit, page * limit),
    pageInfo: { currentPage: page, totalPage: Math.max(1, Math.ceil(all.length / limit)), totalItems: BigInt(all.length) },
  };
}

// ── moving between racks ──────────────────────────────────────────────────────────────────────────

// A placement stands in for a slot: the restock it came from keeps its price and date, so a move only changes its rack.
function slotsOn(rackId: bigint, skuId: bigint, kind: PlacedKind) {
  return [...restocks]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || Number(a.id - b.id))
    .flatMap((r) =>
      r.placements
        .filter((p) => p.rackId === rackId && p.kind === kind && p.count > 0n)
        .filter((p) => r.items.find((i) => i.id === p.itemId)!.skuId === skuId)
        .map((p) => ({ restock: r, slot: p })),
    );
}
const held = (rackId: bigint, skuId: bigint, kind: PlacedKind) =>
  slotsOn(rackId, skuId, kind).reduce((sum, s) => sum + s.slot.count, 0n);

export const stockMoveService: Partial<ServiceImpl<typeof MoveService>> = {
  rackStockList(req) {
    const q = req.q.trim().toLowerCase();
    const rows = racks
      .filter((r) => r.warehouseId === req.warehouseId && (req.rackId === 0n || r.id === req.rackId))
      .flatMap((r) =>
        allProducts()
          .filter((p) => req.skuId === 0n || p.id === req.skuId)
          .filter((p) => q === "" || `${p.name} ${p.productCode}`.toLowerCase().includes(q))
          .map((p) => ({
            rackId: r.id,
            rackName: r.name,
            skuId: p.id,
            teamId: p.teamId,
            productCode: p.productCode,
            name: p.name,
            good: held(r.id, p.id, PlacedKind.GOOD),
            broken: held(r.id, p.id, PlacedKind.BROKEN),
            oldestAt: oldestOn(r.id, p.id),
          })),
      )
      .filter((row) => row.good + row.broken > 0n)
      .sort((a, b) => a.name.localeCompare(b.name) || a.rackName.localeCompare(b.rackName));
    return paged(rows, req.page);
  },

  rackMove: (req) => moveUnits(req),
};

function oldestOn(rackId: bigint, skuId: bigint) {
  const dates = [PlacedKind.GOOD, PlacedKind.BROKEN]
    .flatMap((kind) => slotsOn(rackId, skuId, kind))
    .map((s) => placedAt(s.restock).createdAt.getTime());
  return dates.length > 0 ? timestampFromDate(new Date(Math.min(...dates))) : undefined;
}

type MoveInput = Pick<RackMoveRequest, "warehouseId" | "fromRackId" | "toRackId"> & {
  items: Pick<RackMoveRequest["items"][number], "skuId" | "good" | "broken">[];
};

function moveUnits(req: MoveInput) {
  for (const id of [req.fromRackId, req.toRackId]) {
    if (!racks.some((r) => r.id === id && r.warehouseId === req.warehouseId)) {
      throw fail(Code.InvalidArgument, "a rack is missing or belongs to another warehouse");
    }
  }
  const takes = req.items.flatMap((i) => [
    { skuId: i.skuId, kind: PlacedKind.GOOD, count: i.good },
    { skuId: i.skuId, kind: PlacedKind.BROKEN, count: i.broken },
  ]);
  // All or nothing: every line is checked before the first one moves.
  for (const take of takes) {
    const have = held(req.fromRackId, take.skuId, take.kind);
    if (have < take.count) {
      const name = allProducts().find((p) => p.id === take.skuId)?.name ?? take.skuId;
      throw fail(Code.FailedPrecondition, `${name}: only ${have} ${take.kind === PlacedKind.GOOD ? "good" : "broken"} units left on this rack`);
    }
  }
  for (const take of takes) {
    let left = take.count;
    for (const { restock, slot } of slotsOn(req.fromRackId, take.skuId, take.kind)) {
      const count = left < slot.count ? left : slot.count;
      if (count === 0n) break;
      slot.count -= count;
      restock.placements.push({ ...slot, count, rackId: req.toRackId });
      left -= count;
    }
  }
  for (const { skuId, good, broken } of req.items) {
    const row = { skuId, createdBy: SELF_ID, createdAt: now() };
    history.push({ ...row, kind: RackHistoryKind.MOVED_OUT, rackId: req.fromRackId, otherRackId: req.toRackId, good: -good, broken: -broken });
    history.push({ ...row, kind: RackHistoryKind.MOVED_IN, rackId: req.toRackId, otherRackId: req.fromRackId, good, broken });
  }
  return { moveId: nextId++ };
}

let lastAdjust: StockAdjustRequest | undefined;
/** What the last adjustment sent. */
export const lastStockAdjust = () => lastAdjust!;

// adjustment_flow.md: oldest first, all or nothing; found goods close the oldest loss and land as a new slot.
export const stockAdjustmentService: Partial<ServiceImpl<typeof AdjustmentService>> = {
  stockAdjust(req) {
    lastAdjust = req;
    return adjustUnits(req);
  },
};

type AdjustInput = Pick<StockAdjustRequest, "warehouseId" | "type" | "rackId" | "brokenRackId"> & {
  items: Pick<StockAdjustRequest["items"][number], "skuId" | "count" | "notes" | "imageOfProofUrl">[];
};

function adjustUnits(req: AdjustInput) {
  for (const id of [req.rackId, req.brokenRackId || req.rackId]) {
    if (!racks.some((r) => r.id === id && r.warehouseId === req.warehouseId)) {
      throw fail(Code.InvalidArgument, "rak tidak ditemukan atau milik gudang lain");
    }
  }
  const isFound = req.type === AdjustmentType.FOUND;
  const nameOf = (skuId: bigint) => allProducts().find((p) => p.id === skuId)?.name ?? skuId;
  const inWarehouse = (skuId: bigint, kind: PlacedKind) =>
    racklessSlots(skuId, kind).filter(({ restock }) => restock.warehouseId === req.warehouseId);

  // Every line is checked before the first one is written.
  for (const i of req.items) {
    const have = held(req.rackId, i.skuId, PlacedKind.GOOD);
    if (!isFound && have < i.count) {
      throw fail(Code.FailedPrecondition, `${nameOf(i.skuId)}: barang baik di rak ini tinggal ${have}`);
    }
    // A loss carries a price, so only units no loss covers need a good slot to be priced by.
    const gone = inWarehouse(i.skuId, PlacedKind.LOST).reduce((n, { slot }) => n + slot.count, 0n);
    if (isFound && gone < i.count && inWarehouse(i.skuId, PlacedKind.GOOD).length === 0) {
      throw fail(Code.FailedPrecondition, `${nameOf(i.skuId)}: belum pernah ada stoknya di gudang ini, jadi harganya tidak diketahui`);
    }
  }
  for (const i of req.items) {
    const kind = isFound ? PlacedKind.GOOD : req.type === AdjustmentType.BROKEN ? PlacedKind.BROKEN : PlacedKind.LOST;
    const rackId = { [PlacedKind.GOOD]: req.rackId, [PlacedKind.BROKEN]: req.brokenRackId }[kind as number];
    let left = i.count;
    for (const { restock, slot } of isFound
      ? inWarehouse(i.skuId, PlacedKind.LOST)
      : slotsOn(req.rackId, i.skuId, PlacedKind.GOOD)) {
      const count = left < slot.count ? left : slot.count;
      if (count === 0n) continue;
      slot.count -= count;
      left -= count;
      restock.placements.push({ itemId: slot.itemId, kind, count, rackId, notes: i.notes, imageOfProofUrl: i.imageOfProofUrl });
    }
    if (left > 0n) {
      const { restock, slot } = inWarehouse(i.skuId, PlacedKind.GOOD).at(-1)!;
      restock.placements.push({ itemId: slot.itemId, kind, count: left, rackId });
    }

    const row = { skuId: i.skuId, createdBy: SELF_ID, createdAt: now(), notes: i.notes, rackId: req.rackId };
    const n = i.count;
    if (isFound) history.push({ ...row, kind: RackHistoryKind.FOUND, good: n, broken: 0n });
    else if (req.type === AdjustmentType.LOST) history.push({ ...row, kind: RackHistoryKind.LOST, good: -n, broken: 0n });
    else if (req.brokenRackId === req.rackId) history.push({ ...row, kind: RackHistoryKind.BROKEN, good: -n, broken: n });
    else {
      history.push({ ...row, kind: RackHistoryKind.BROKEN, good: -n, broken: 0n, otherRackId: req.brokenRackId });
      history.push({ ...row, kind: RackHistoryKind.BROKEN, good: 0n, broken: n, rackId: req.brokenRackId, otherRackId: req.rackId });
    }
  }
  return { adjustmentId: nextId++ };
}

// A SKU's slots of one kind wherever they are, oldest restock first — emptied ones too, they still carry a price.
function racklessSlots(skuId: bigint, kind: PlacedKind) {
  return [...restocks]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || Number(a.id - b.id))
    .flatMap((r) =>
      r.placements
        .filter((p) => p.kind === kind && r.items.find((i) => i.id === p.itemId)!.skuId === skuId)
        .map((slot) => ({ restock: r, slot })),
    );
}

/** Somebody else moves everything (or one kind) off a rack while a dialog is open on it. */
export function emptyStockRack(rackId: bigint, toRackId: bigint, kind?: PlacedKind) {
  for (const r of restocks) {
    for (const p of r.placements) if (p.rackId === rackId && (!kind || p.kind === kind)) p.rackId = toRackId;
  }
}

// ── restocks ──────────────────────────────────────────────────────────────────────────────────────

const lastStatus = (r: RestockRecord) => r.logs[r.logs.length - 1]!.status;

function stampOf(r: RestockRecord, status: RestockStatus) {
  const log = r.logs.find((l) => l.status === status);
  return log ? timestampFromDate(log.createdAt) : undefined;
}

function restockOut(r: RestockRecord): Restock {
  return {
    id: r.id,
    teamId: r.teamId,
    warehouseId: r.warehouseId,
    shippingId: r.shippingId,
    receipt: r.receipt,
    receiptImageUrl: r.receiptImageUrl,
    paymentId: r.paymentId,
    shippingFee: r.shippingFee,
    additionalShippingFee: r.additionalShippingFee,
    additionalShippingProofUrl: r.additionalShippingProofUrl,
    orderId: r.orderId,
    notes: r.notes,
    status: lastStatus(r),
    createdBy: r.createdBy,
    createdAt: timestampFromDate(r.createdAt),
    unitCount: r.items.reduce((a, i) => a + i.count, 0n),
    lineCount: BigInt(r.items.length),
    itemsTotal: r.items.reduce((a, i) => a + i.total, 0n),
    arrivedAt: stampOf(r, RestockStatus.ARRIVED),
    approvedAt: stampOf(r, RestockStatus.APPROVED),
    cancelledAt: stampOf(r, RestockStatus.CANCELLED),
    skuIds: [...new Set(r.items.map((i) => i.skuId))],
    supplierIds: [...new Set(r.items.map((i) => i.supplierId))],
  } as Restock;
}

const isWarehouse = (teamId: bigint) => teams.find((t) => t.id === teamId)?.type === TeamType.WAREHOUSE;

// The current team's view: a warehouse sees what comes to it, a selling team its own.
function visibleTo(teamId: bigint, r: RestockRecord) {
  return isWarehouse(teamId) ? r.warehouseId === teamId : r.teamId === teamId;
}

function find(txId: bigint) {
  const r = restocks.find((x) => x.id === txId);
  if (!r) throw fail(Code.NotFound, "restock not found");
  return r;
}

function mustBe(r: RestockRecord, status: RestockStatus, what: string) {
  if (lastStatus(r) !== status) throw fail(Code.FailedPrecondition, what);
}

export const stockRestockService: Partial<ServiceImpl<typeof RestockService>> = {
  restockCreate(req) {
    if (!isWarehouse(req.warehouseId)) throw fail(Code.InvalidArgument, "the destination is not a warehouse");

    const foreign = req.items.find((i) => products.find((p) => p.id === i.skuId)?.teamId !== req.teamId);
    if (foreign) throw fail(Code.InvalidArgument, `product ${foreign.skuId} is not this team's`);

    // semua-rekening-aktif-tim-boleh-membayar: any of the team's active accounts, as the server asks.
    const paying = financialAccounts.find((a) => a.id === req.paymentId && a.teamId === req.teamId);
    if (!paying || paying.status !== FinancialAccountStatus.ACTIVE) {
      throw fail(Code.FailedPrecondition, `${paying?.name ?? `account ${req.paymentId}`} is not one of the team's active accounts`);
    }

    // A line's store must be a live store of the line's own supplier (restock_flow.md, Periksa item terlampir).
    const strayStore = req.items.find((i) => {
      if (i.supplierChannelId === undefined) return false;
      const store = channelFixtures.find((c) => c.id === i.supplierChannelId);
      return !store || store.deleted || store.supplierId !== i.supplierId;
    });
    if (strayStore) {
      throw fail(Code.InvalidArgument, `store ${strayStore.supplierChannelId} is not a store of supplier ${strayStore.supplierId}`);
    }

    // ⚠ STRICTER THAN THE SERVER, on purpose: it pins the SCREEN's duty to share the photo with the warehouse BEFORE the
    // create, so a story fails if the share is dropped or moved after it.
    if (req.receiptImageUrl && !isSharedWith(req.receiptImageUrl, req.warehouseId)) {
      throw fail(Code.FailedPrecondition, "the receipt photo is not shared with the warehouse");
    }

    // kunci resi: free when unused, or when every restock holding it is cancelled.
    const receipt = req.receipt.trim();
    const held = restocks.find(
      (r) => r.receipt.toLowerCase() === receipt.toLowerCase() && lastStatus(r) !== RestockStatus.CANCELLED,
    );
    if (held) throw fail(Code.AlreadyExists, `receipt ${receipt} is already used by restock #${held.id}`);

    const id = nextId++;
    const now = new Date();
    restocks.push({
      id,
      teamId: req.teamId,
      warehouseId: req.warehouseId,
      shippingId: req.shippingId,
      receipt,
      receiptImageUrl: req.receiptImageUrl || undefined,
      paymentId: req.paymentId,
      shippingFee: req.shippingFee,
      additionalShippingFee: 0n,
      orderId: req.orderId || undefined,
      notes: req.notes || undefined,
      createdBy: SELF_ID,
      createdAt: now,
      items: req.items.map((i) => ({
        id: nextId++,
        skuId: i.skuId,
        supplierId: i.supplierId,
        supplierChannelId: i.supplierChannelId,
        count: i.count,
        total: i.total,
      })),
      logs: [{ status: RestockStatus.ONGOING, createdBy: SELF_ID, createdAt: now }],
      placements: [],
    });
    return { txId: id };
  },

  restockList(req) {
    const q = (req.filter?.q ?? "").trim().toLowerCase();
    const statuses = req.filter?.statuses ?? [];
    const rows = restocks
      .filter((r) => visibleTo(req.teamId, r))
      .filter((r) => q === "" || r.receipt.toLowerCase().includes(q) || (r.orderId ?? "").toLowerCase().includes(q))
      .filter((r) => statuses.length === 0 || statuses.includes(lastStatus(r)))
      .filter((r) => matchesFilter(r, req.filter))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || Number(b.id - a.id));
    if (req.filter?.sortType === CommonSortType.ASC) rows.reverse();

    const { page = 1, limit = 20 } = req.page ?? {};
    return {
      items: rows.slice((page - 1) * limit, page * limit).map(restockOut),
      pageInfo: {
        currentPage: page,
        totalPage: Math.max(1, Math.ceil(rows.length / limit)),
        totalItems: BigInt(rows.length),
      },
    };
  },

  // stock_v1/restock_creator_list.go — the distinct raisers on the rows this team may list, the latest raiser first.
  restockCreatorList(req) {
    const latest = new Map<bigint, number>();
    for (const r of restocks.filter((x) => visibleTo(req.teamId, x))) {
      latest.set(r.createdBy, Math.max(latest.get(r.createdBy) ?? 0, r.createdAt.getTime()));
    }
    const userIds = [...latest.entries()].sort((a, b) => b[1] - a[1] || Number(b[0] - a[0])).map(([id]) => id);
    return { userIds, pageInfo: { currentPage: 1, totalPage: 1, totalItems: BigInt(userIds.length) } };
  },

  // stock_v1/restock_product_search.go — the products on the lines this team may list, by name, `q` in the name or code.
  restockProductSearch(req) {
    const q = req.q.trim().toLowerCase();
    const ids = new Set(restocks.filter((r) => visibleTo(req.teamId, r)).flatMap((r) => r.items.map((i) => i.skuId)));
    const found = allProducts()
      .filter((p) => ids.has(p.id) && (q === "" || p.name.toLowerCase().includes(q) || p.productCode.toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({ id: p.id, teamId: p.teamId, productCode: p.productCode, name: p.name, archived: p.archived }));
    return { products: found, pageInfo: { currentPage: 1, totalPage: 1, totalItems: BigInt(found.length) } };
  },

  restockDetail(req) {
    const r = find(req.txId);
    if (!visibleTo(req.teamId, r)) throw fail(Code.NotFound, "restock not found");

    return {
      restock: restockOut(r),
      items: r.items,
      logs: r.logs.map((l) => ({ status: l.status, createdBy: l.createdBy, createdAt: timestampFromDate(l.createdAt) })),
      placements: r.placements.map((p) => ({
        ...p,
        rackName: p.rackId === undefined ? undefined : racks.find((x) => x.id === p.rackId)?.name,
      })),
    };
  },

  restockArrive(req) {
    const r = find(req.txId);
    if (r.warehouseId !== req.warehouseId) throw fail(Code.PermissionDenied, "this restock goes to another warehouse");
    mustBe(r, RestockStatus.ONGOING, "only an ongoing restock can be marked arrived");

    const fee = req.additionalShippingFee;
    if (fee && fee.value > 0n) {
      r.additionalShippingFee = fee.value;
      r.additionalShippingProofUrl = fee.imageOfProofUrl;
    }
    r.logs.push({ status: RestockStatus.ARRIVED, createdBy: SELF_ID, createdAt: new Date() });
    return {};
  },

  restockPlace(req) {
    const r = find(req.txId);
    if (r.warehouseId !== req.warehouseId) throw fail(Code.PermissionDenied, "this restock goes to another warehouse");
    mustBe(r, RestockStatus.ARRIVED, "only an arrived restock can be placed");

    const placed = new Map<string, bigint>();
    const lines = req.placements.map((p) => {
      const v = p.placement.value!;
      const kind =
        p.placement.case === "slot" ? PlacedKind.GOOD : p.placement.case === "broken" ? PlacedKind.BROKEN : PlacedKind.LOST;
      if (!r.items.some((i) => i.id === v.itemId)) throw fail(Code.InvalidArgument, `item ${v.itemId} is not on this restock`);

      const rackId = "rackId" in v ? v.rackId : undefined;
      if (rackId !== undefined && !racks.some((x) => x.id === rackId && x.warehouseId === r.warehouseId)) {
        throw fail(Code.InvalidArgument, `rack ${rackId} is not in this warehouse`);
      }
      placed.set(v.itemId.toString(), (placed.get(v.itemId.toString()) ?? 0n) + v.count);
      return {
        itemId: v.itemId,
        kind,
        count: v.count,
        rackId,
        notes: "notes" in v ? v.notes : undefined,
        imageOfProofUrl: "imageOfProofUrl" in v ? v.imageOfProofUrl : undefined,
      };
    });

    for (const i of r.items) {
      if ((placed.get(i.id.toString()) ?? 0n) !== i.count) {
        throw fail(Code.InvalidArgument, `item ${i.id}: placed ${placed.get(i.id.toString()) ?? 0n}, expected ${i.count}`);
      }
    }

    // Frozen now, each rounded down.
    const units = r.items.reduce((a, i) => a + i.count, 0n);
    for (const i of r.items) {
      i.unitPrice = i.total / i.count;
      i.unitShippingCost = r.shippingFee / units;
      i.unitAdditionalShippingCost = r.additionalShippingFee / units;
    }
    r.placements = lines;
    r.logs.push({ status: RestockStatus.APPROVED, createdBy: SELF_ID, createdAt: new Date() });
    recordPlacement(r);
    return {};
  },

  restockCancel(req) {
    const r = find(req.txId);
    if (r.teamId !== req.teamId) throw fail(Code.PermissionDenied, "this restock is another team's");
    mustBe(r, RestockStatus.ONGOING, "only an ongoing restock can be cancelled");

    r.logs.push({ status: RestockStatus.CANCELLED, createdBy: SELF_ID, createdAt: new Date() });
    return {};
  },
};

// stock_v1/restock_list.go's filters: a 0 id is "any", a 0 unix bound is "none", a line filter matches ANY line.
function matchesFilter(r: RestockRecord, f: RestockListFilter | undefined): boolean {
  if (!f) return true;
  // date_type: when it ENTERED that step (its log row), created_at by default; never reached = outside any window.
  const step = STEP_OF_DATE_TYPE[f.dateType];
  const at = step === undefined ? r.createdAt : r.logs.find((l) => l.status === step)?.createdAt;
  const when = at ? BigInt(Math.floor(at.getTime() / 1000)) : undefined;
  const windowed = f.fromUnix !== 0n || f.toUnix !== 0n;
  const line = (pick: (i: RestockRecord["items"][number]) => bigint | undefined, id: bigint) =>
    id === 0n || r.items.some((i) => pick(i) === id);
  return (
    (f.fromTeamId === 0n || r.teamId === f.fromTeamId) &&
    (f.warehouseId === 0n || r.warehouseId === f.warehouseId) &&
    (f.paymentId === 0n || r.paymentId === f.paymentId) &&
    (f.createdBy === 0n || r.createdBy === f.createdBy) &&
    (f.shippingId === 0n || r.shippingId === f.shippingId) &&
    line((i) => i.skuId, f.skuId) &&
    line((i) => i.supplierId, f.supplierId) &&
    line((i) => i.supplierChannelId, f.supplierChannelId) &&
    (!windowed || (when !== undefined && (f.fromUnix === 0n || when >= f.fromUnix) && (f.toUnix === 0n || when <= f.toUnix)))
  );
}

const STEP_OF_DATE_TYPE: Partial<Record<RestockDateType, RestockStatus>> = {
  [RestockDateType.ARRIVED]: RestockStatus.ARRIVED,
  [RestockDateType.APPROVED]: RestockStatus.APPROVED,
  [RestockDateType.CANCELLED]: RestockStatus.CANCELLED,
};

// ── what a warehouse holds ───────────────────────────────────────────────────────────────────────

// SKU_STATEMENT, DERIVED from the restocks as the server writes it: a raised restock adds its counts to ongoing (and
// keeps them there once arrived), a placement moves them to ready, broken and lost, a cancel takes them back off —
// the row staying, at 0. Gudang Pusat: 700 (ongoing 100, ready 98, broken 2), 702 (50 on the way), 704, 706, 708 (ready
// 29, lost 1), 710 (cancelled, all 0) and Toko Melati's 74.
function statementsOf(warehouseId: bigint) {
  const out = new Map<bigint, { ready: bigint; ongoing: bigint; broken: bigint; lost: bigint }>();
  const row = (sku: bigint) => {
    if (!out.has(sku)) out.set(sku, { ready: 0n, ongoing: 0n, broken: 0n, lost: 0n });
    return out.get(sku)!;
  };

  for (const r of restocks.filter((x) => x.warehouseId === warehouseId)) {
    const status = lastStatus(r);
    for (const item of r.items) {
      const st = row(item.skuId);
      if (status === RestockStatus.ONGOING || status === RestockStatus.ARRIVED) st.ongoing += item.count;
    }
    if (status !== RestockStatus.APPROVED) continue;
    for (const p of r.placements) {
      const st = row(r.items.find((i) => i.id === p.itemId)!.skuId);
      if (p.kind === PlacedKind.GOOD) st.ready += p.count;
      else if (p.kind === PlacedKind.BROKEN) st.broken += p.count;
      else st.lost += p.count;
    }
  }
  return out;
}

export const stockSkuService: Partial<ServiceImpl<typeof SkuService>> = {
  skuList(req) {
    const q = req.q.trim().toLowerCase();
    const held = statementsOf(req.warehouseId);
    const found = allProducts()
      .filter((p) => held.has(p.id) && (q === "" || p.name.toLowerCase().includes(q) || p.productCode.toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name));
    const limit = Math.max(req.page?.limit ?? 20, 1);
    const page = Math.max(req.page?.page ?? 1, 1);
    const skus = found.slice((page - 1) * limit, page * limit).map((p) => {
      const st = held.get(p.id)!;
      return {
        skuId: p.id, teamId: p.teamId, productCode: p.productCode, name: p.name, archived: p.archived,
        stockReady: st.ready, stockOngoing: st.ongoing, stockBroken: st.broken, stockLost: st.lost,
      };
    });
    return {
      skus,
      pageInfo: { currentPage: page, totalPage: Math.ceil(found.length / limit), totalItems: BigInt(found.length) },
    };
  },
};
