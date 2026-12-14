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
import { RackRowSort, type Rack, type RackService } from "../src/gen/warehouse/stock/v1/rack_pb";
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
  stockRestockSeed,
} from "./stockFixtures";
import { SELF_ID } from "./userStub";
import { allProducts } from "./productStub";
import { channelFixtures } from "./supplierFixtures";
import { isSharedWith } from "./documentShares";

let racks: RackRecord[] = [];
let restocks: RestockRecord[] = [];
let nextId = 9000n;

/** The restock the last create stored — for a story to read what the screen sent. */
export const lastStockRestock = () => restocks[restocks.length - 1]!;
export const stockRestock = (id: bigint) => restocks.find((r) => r.id === id)!;

export function resetStockStub() {
  racks = stockRackSeed.map((r) => ({ ...r }));
  restocks = structuredClone(stockRestockSeed);
  nextId = 9000n;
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
    rack.imageUrl = req.imageUrl;
    return {};
  },
};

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
