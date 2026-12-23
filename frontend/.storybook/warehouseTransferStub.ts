// inventory_service's WarehouseTransferService as Storybook's stub. The server is built
// (backend/services/inventory_service/inventory_v1/warehouse_transfer_*.go); the stub plays the same rules without it.
//
// It plays the DECIDED rules (docs/business/inventory/warehouse_transfer_decision.md), because the screens must
// already honour them:
//   the-team-opens-the-sender-ships-the-receiver-accepts   Create/Update/Cancel/MarkLost are the owning team's;
//                                                           Process/Ship are A's; Arrive/Accept are B's. The wrong
//                                                           side reads NotFound, never "forbidden".
//   a-transfer-takes-from-the-sender-at-create              too few at A fails the create; the pick list is chosen
//   a-transfer-never-goes-to-its-own-warehouse              A = B is refused.
//   a-product-appears-once-per-transfer                     a product twice is refused; one problem row per kind.
//   cancel-before-processed-lost-only-in-transit            Cancel from created only; MarkLost from shipped only.
//   a-transfer-has-seven-statuses                           Process from created, Ship from process, Arrive from
//                                                           shipped or lost, Accept from shipped or arrived.
//   a-transfer-names-its-paying-account                     a cost above 0 needs an account, one of the paying
//                                                           team's active accounts, never `unknown` (inventoryAccountRefusal,
//                                                           the server's words); an edit judges only a CHANGED one.
//   the-shipping-expense-reaches-the-account-by-event       the cost is editable until accepted.
//   the-on-site-charge-is-paid-by-b-at-accept               a charge above 0, its note optional (the-couriers-charge-note-is-optional).
//   the-system-fills-a-transfers-prices                     line totals and problem prices are worked out here.
//   every-transfer-status-change-is-logged                  every status change appends a trail row.
//   the-received-count-prototype-is-accepted                Koreksi Jumlah Terima: B's Owner or Admin (or Root, stamped)
//                                                           corrects an accepted transfer (receivedCountScenario.ts);
//                                                           the detail serves corrected_from, missing_by_correction,
//                                                           the money for the owning team only, the form's facts for B.
//
// WRITEABLE: a transfer opened in one step is on the list in the next. preview.tsx resets it in its `beforeEach`.

import { Code, ConnectError, type ServiceImpl } from "@connectrpc/connect";
import { inventoryRefusal } from "./refusalStub";
import { TransferCountInvalidReason } from "../src/gen/warehouse/inventory/v1/inventory_error_pb";

import {
  WarehouseTransferDirection,
  WarehouseTransferListDataType,
  WarehouseTransferProblemType,
  WarehouseTransferService,
  WarehouseTransferStatus as S,
} from "../src/gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { products, racks, warehouseStock } from "./fixtures";
import { type TransferFixture, type TransferLineFixture, transferFixtures } from "./warehouseTransferFixtures";
import { inventoryAccountRefusal } from "./financialAccountStub";
import { SELF_ID } from "./userStub";
import { correctionFieldsOf, correctionRowsOf, postCorrection } from "./receivedCountScenario";
import { sessionScenario } from "./sessionScenario";
import { Role } from "../src/gen/warehouse/role_base/v1/role_pb";

let rows: TransferFixture[] = [];

export function resetWarehouseTransferStub() {
  rows = structuredClone(transferFixtures);
}

resetWarehouseTransferStub();

/** For a story: who raised transfer `id` — e.g. a former user, to show the list naming them (erase-keeps-the-row). */
export function transferRaisedByForStory(id: bigint, userId: bigint) {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`no transfer ${id} in the stub`);
  row.createdByUserId = userId;
}

/**
 * For a story: who took ONE step of transfer `id`'s trail (the trail row `logId`), and whether it was Root or the
 * System Administrator from outside the team — served as `is_override`, the "by Root team" badge. Row 1 is the create,
 * which the list's created-by cell reads.
 */
export function transferLogByForStory(id: bigint, logId: bigint, userId: bigint, isOverride: boolean) {
  const log = rows.find((r) => r.id === id)?.logs.find((l) => l.id === logId);
  if (!log) throw new Error(`no trail row ${logId} on transfer ${id} in the stub`);
  log.actorUserId = userId;
  log.isOverride = isOverride;
}

const now = () => BigInt(Math.floor(Date.now() / 1000));

/** For a story: the courier's charge B entered at transfer `id`'s accept, and its note — 0 and "" for none. */
export function transferCourierChargeForStory(id: bigint, charge: number, note: string) {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`no transfer ${id} in the stub`);
  row.warehouseAdditionalCost = charge;
  row.warehouseAdditionalCostNote = note;
}

/** For a story: transfer `id` already Selesai Diproses — waiting to ship. */
export function transferProcessedForStory(id: bigint) {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`no transfer ${id} in the stub`);
  row.processedByUserId = SELF_ID;
  row.processedAtUnix = now();
  move(row, S.PROCESS);
}

// The one building the fixture stock is held in (stubTransport's stockAvailability answers the same).
const STOCKED_WAREHOUSE = 11n;

// What a unit is worth when the stub opens a NEW transfer. The real server prices each unit from the batch it comes
// off; the stub has no batches, so it uses one price per product — enough to show a value that is filled, not typed.
const STUB_PRICE: Record<string, number> = { "74": 65000, "71": 40000, "72": 15000, "73": 12000 };

type PageReq = { page?: number; limit?: number } | undefined;

function pageOf<R>(all: R[], page: PageReq) {
  const limit = page?.limit || 20;
  const current = page?.page || 1;

  return {
    rows: all.slice((current - 1) * limit, current * limit),
    pageInfo: {
      currentPage: current,
      totalPage: Math.max(1, Math.ceil(all.length / limit)),
      totalItems: BigInt(all.length),
    },
  };
}

const notFound = () => inventoryRefusal("warehouse transfer not found", Code.NotFound, { case: "transferNotFound", value: {} });
const invalid = (msg: string) => new ConnectError(msg, Code.InvalidArgument);
/** A status as the server's sentence says it — the model's text (`cancel` for a cancelled one). */
const statusText = (s: S) => (s === S.CANCELLED ? "cancel" : S[s].toLowerCase());
/** A change from a status it is not made from — requireStatus's refusal: `action` the change's words. */
function wrongStatus(status: S, action: string, ...allowed: S[]): ConnectError {
  return inventoryRefusal(
    `the transfer is not in a status that allows this: a transfer is ${action} only while [${allowed.map(statusText).join(" ")}], ` +
      `and this one is ${statusText(status)}`,
    Code.FailedPrecondition,
    { case: "transferWrongStatus", value: { status, allowed } },
  );
}
/** A counted line that does not add up — warehouse_transfer_accept.go's three sentences, each with its reason. */
function countInvalid(
  item: { productId: bigint; productCode: string; name: string; count: bigint },
  reason: TransferCountInvalidReason,
  words: string,
  facts: { received: bigint; broken: bigint; good?: bigint; placed?: bigint },
): ConnectError {
  return inventoryRefusal(`a counted line does not add up: ${item.productCode} — ${words}`, Code.InvalidArgument, {
    case: "transferCountInvalid",
    value: { productId: item.productId, productName: item.name, reason, sent: item.count, ...facts },
  });
}

// Any side may READ: the owning team, A or B. A fourth team reads NotFound.
function visible(teamId: bigint, id: bigint): TransferFixture {
  const found = rows.find(
    (r) => r.id === id && (r.teamId === teamId || r.fromWarehouseId === teamId || r.toWarehouseId === teamId),
  );
  if (!found) throw notFound();

  return found;
}

const ownedBy = (teamId: bigint, id: bigint) => {
  const found = rows.find((r) => r.id === id && r.teamId === teamId);
  if (!found) throw notFound();
  return found;
};

const sentBy = (teamId: bigint, id: bigint) => {
  const found = rows.find((r) => r.id === id && r.fromWarehouseId === teamId);
  if (!found) throw notFound();
  return found;
};

const comingTo = (teamId: bigint, id: bigint) => {
  const found = rows.find((r) => r.id === id && r.toWarehouseId === teamId);
  if (!found) throw notFound();
  return found;
};

function move(r: TransferFixture, to: S, description = "") {
  const from = r.status;
  const id = r.logs.reduce((max, l) => (l.id > max ? l.id : max), 0n) + 1n;
  r.logs.push({ id, fromStatus: from, toStatus: to, actorUserId: SELF_ID, description, atUnix: now() });
  r.status = to;
}

// The transfer as the wire carries it — display prices worked out, the total summed, the trail only when asked. The
// detail (`withLogs`) carries Koreksi Jumlah Terima as `reader` reads it: the money for the owning team only, the form's
// facts for B on an accepted transfer only (warehouse_transfer_count_corrections_read.go). A LIST row (backlog #480)
// carries only each line's net units out, on an accepted transfer, for every reader (warehouse_transfer_list.go
// withTransferCorrectionCounts) — the row's missing adds them.
function toWire(r: TransferFixture, withLogs: boolean, reader?: bigint) {
  const withMoney = reader === r.teamId;
  const withFacts = reader === r.toWarehouseId && r.status === S.ACCEPTED;
  const listUnits = (lineId: bigint) =>
    r.status === S.ACCEPTED
      ? { missingByCorrection: correctionFieldsOf("transfer", r.id, lineId, false, false).missingByCorrection }
      : {};
  const items = r.items.map((l) => ({
    ...l,
    priceUnit: l.count > 0n ? l.total / Number(l.count) : 0,
    problems: l.problems.map((p) => ({ ...p, priceUnit: p.count > 0n ? p.total / Number(p.count) : 0 })),
    ...(withLogs ? correctionFieldsOf("transfer", r.id, l.id, withMoney, withFacts) : listUnits(l.id)),
  }));

  return {
    ...r,
    items,
    total: r.items.reduce((sum, l) => sum + l.total, 0),
    logs: withLogs ? r.logs : [],
    countCorrections: withLogs ? correctionRowsOf("transfer", r.id, withMoney) : [],
    // The create's flag, as the server reads it for the list: the trail's FIRST row (an-override-shows-a-platform-badge).
    createdByIsOverride: r.logs[0]?.isOverride === true,
  };
}

/** One transfer as the wire carries it, trail included — for a component story. Read from the LIVE table. */
export function transferWire(id: bigint) {
  const found = rows.find((r) => r.id === id);
  if (!found) throw new Error(`no transfer ${id}`);

  return toWire(found, true);
}

function requireAccount(cost: number, accountId: bigint) {
  if (cost > 0 && accountId === 0n) throw inventoryRefusal("finance_account_id: required when shipment_cost is above 0", Code.InvalidArgument, { case: "transferAccountRequired", value: {} });
}

// The shipping's account must be one of the paying team's ACTIVE ones, never `unknown`
// (a-transfers-shipping-is-paid-from-any-active-account, any-active-account-pays) — the server's FailedPrecondition
// sentence, from the financial account stub's live table (so a story may archive one mid-flight). 0 (no cost) asks
// nothing.
function refuseAccount(teamId: bigint, accountId: bigint) {
  if (accountId === 0n) return;
  const refused = inventoryAccountRefusal(teamId, accountId);
  if (refused) throw refused;
}

// One correction of transfer `r` by B — judged, posted, the lines' arrived counts moved.
function correctTransfer(
  r: TransferFixture,
  req: { reason: string; lines: { itemId: bigint; expectedReceivedCount: bigint; receivedCount: bigint; placementId: bigint }[] },
) {
  if (r.status !== S.ACCEPTED) {
    throw inventoryRefusal(`only an accepted stock-in's received count is corrected: this transfer is ${S[r.status].toLowerCase()}`, Code.FailedPrecondition, { case: "countNotAccepted", value: { transferStatus: r.status } });
  }

  const made = postCorrection(
    "transfer",
    r.id,
    r.toWarehouseId,
    req,
    (itemId) => {
      const l = r.items.find((x) => x.id === itemId);
      if (!l) return undefined;
      const broken = l.problems
        .filter((p) => p.type === WarehouseTransferProblemType.BROKEN)
        .reduce((s, p) => s + p.count, 0n);

      return {
        itemId,
        productId: l.productId,
        productCode: l.productCode,
        received: l.arrivedCount,
        broken,
        ceiling: l.count,
        priceUnit: l.count > 0n ? l.total / Number(l.count) : 0,
      };
    },
    "sent",
  );

  for (const c of made) {
    const l = r.items.find((x) => x.id === c.itemId)!;
    l.arrivedCount = c.toCount;
  }

  return made;
}

/**
 * For a story: a Koreksi Jumlah Terima ALREADY MADE on transfer `id` — as Gudang Cabang's Owner would post it, by
 * `userId` (Eko, 65, unless said), so the owning team's result story opens on it.
 */
export function transferCorrectedForStory(
  id: bigint,
  lines: { itemId: bigint; to: bigint; rackId: bigint }[],
  reason: string,
  userId = 65n,
) {
  const r = rows.find((x) => x.id === id);
  if (!r) throw new Error(`no transfer ${id} in the stub`);
  const role = sessionScenario.role;
  sessionScenario.role = Role.WAREHOUSE_OWNER;
  try {
    const made = correctTransfer(r, {
      reason,
      lines: lines.map((l) => ({
        itemId: l.itemId,
        expectedReceivedCount: r.items.find((x) => x.id === l.itemId)?.arrivedCount ?? 0n,
        receivedCount: l.to,
        placementId: l.rackId,
      })),
    });
    for (const c of made) c.actorUserId = userId;
  } finally {
    sessionScenario.role = role;
  }
}

export const warehouseTransferService: Partial<ServiceImpl<typeof WarehouseTransferService>> = {
  warehouseTransferCreate(req) {
    if (req.lines.length === 0) throw invalid("lines: at least one line is required");
    if (req.fromWarehouseId === req.toWarehouseId) throw inventoryRefusal("a transfer never goes to its own warehouse", Code.InvalidArgument, { case: "transferToItself", value: {} });
    requireAccount(req.shipmentCost, req.financeAccountId);
    refuseAccount(req.teamId, req.shipmentCost > 0 ? req.financeAccountId : 0n);

    const seen = new Set<string>();
    for (const l of req.lines) {
      if (seen.has(l.productId.toString())) throw inventoryRefusal("a product appears once per transfer", Code.InvalidArgument, { case: "transferProductTwice", value: {} });
      seen.add(l.productId.toString());
    }

    // Too few at A fails the create and writes nothing (a-shelf-never-goes-below-zero).
    for (const l of req.lines) {
      const held = req.fromWarehouseId === STOCKED_WAREHOUSE ? (warehouseStock[l.productId.toString()] ?? 0n) : 0n;
      if (l.count > held) {
        throw inventoryRefusal(`not enough stock at the sending warehouse: product ${l.productId} wants ${l.count}, holds ${held};`, Code.FailedPrecondition, {
          case: "transferShort",
          value: {
            lines: [
              {
                productId: l.productId,
                productName: products.find((p) => p.id === l.productId)?.name ?? "",
                wanted: l.count,
                available: held,
              },
            ],
          },
        });
      }
    }

    // The pick list — the stub knows no rack's count, so it takes everything from A's first rack.
    const firstRack = racks.find((rack) => rack.warehouseId === req.fromWarehouseId);
    const id = rows.reduce((max, r) => (r.id > max ? r.id : max), 0n) + 1n;
    const items: TransferLineFixture[] = req.lines.map((l, i) => {
      const product = products.find((p) => p.id === l.productId);

      return {
        id: id * 10n + BigInt(i + 1),
        productId: l.productId,
        productCode: product?.productCode ?? "",
        name: product?.name ?? "",
        count: l.count,
        total: (STUB_PRICE[l.productId.toString()] ?? 0) * Number(l.count),
        picks: firstRack ? [{ placementId: firstRack.id, quantity: l.count }] : [],
        arrivedCount: 0n,
        placements: [],
        problems: [],
      };
    });

    const r: TransferFixture = {
      id,
      teamId: req.teamId,
      fromWarehouseId: req.fromWarehouseId,
      toWarehouseId: req.toWarehouseId,
      status: S.UNSPECIFIED,
      note: req.note,
      items,
      shipmentId: 0n,
      receipt: "",
      receiptFile: "",
      shipmentCost: req.shipmentCost,
      financeAccountId: req.shipmentCost > 0 ? req.financeAccountId : 0n,
      warehouseAdditionalCost: 0,
      warehouseAdditionalCostNote: "",
      outboundTransactionId: 9000n + id,
      inboundTransactionId: 0n,
      createdByUserId: SELF_ID,
      createdAtUnix: now(),
      processedByUserId: 0n,
      processedAtUnix: 0n,
      shippedByUserId: 0n,
      shippedAtUnix: 0n,
      arrivedByUserId: 0n,
      arrivedAtUnix: 0n,
      acceptedByUserId: 0n,
      acceptedAtUnix: 0n,
      cancelledByUserId: 0n,
      cancelledAtUnix: 0n,
      lostByUserId: 0n,
      lostAtUnix: 0n,
      logs: [],
    };
    move(r, S.CREATED);
    rows.push(r);

    return { transfer: toWire(r, true, req.teamId) };
  },

  warehouseTransferList(req) {
    const f = req.filter;
    const q = (f?.q ?? "").trim().toLowerCase();
    const idQuery = q.replace(/^#/, "");

    const matched = rows
      .filter((r) => r.teamId === req.teamId || r.fromWarehouseId === req.teamId || r.toWarehouseId === req.teamId)
      .filter((r) => {
        if (f?.direction === WarehouseTransferDirection.OUTGOING) return r.fromWarehouseId === req.teamId;
        if (f?.direction === WarehouseTransferDirection.INCOMING) return r.toWarehouseId === req.teamId;
        return true;
      })
      .filter((r) => !f?.status || r.status === f.status)
      .filter((r) => !f?.warehouseId || r.fromWarehouseId === f.warehouseId || r.toWarehouseId === f.warehouseId)
      .filter((r) => !f?.ownerTeamId || r.teamId === f.ownerTeamId)
      .filter((r) => !f?.fromUnix || r.createdAtUnix >= f.fromUnix)
      .filter((r) => !f?.toUnix || r.createdAtUnix <= f.toUnix)
      .filter(
        (r) =>
          !q ||
          r.id.toString() === idQuery ||
          r.receipt.toLowerCase().includes(q) ||
          r.items.some((l) => l.productCode.toLowerCase().includes(q) || l.name.toLowerCase().includes(q)),
      )
      .sort((a, b) => (a.id > b.id ? -1 : 1));

    const { rows: window, pageInfo } = pageOf(matched, req.page);
    const wantRows =
      req.dataRequest.length === 0 || req.dataRequest.includes(WarehouseTransferListDataType.WAREHOUSE_TRANSFER);
    const mapData = Object.fromEntries(window.map((r) => [r.id.toString(), toWire(r, false)]));

    return {
      items: wantRows ? [{ d: { case: "warehouseTransfer" as const, value: { mapData } } }] : [],
      ids: window.map((r) => r.id),
      pageInfo,
    };
  },

  warehouseTransferDetail(req) {
    return { transfer: toWire(visible(req.teamId, req.transferId), true, req.teamId) };
  },

  // KOREKSI JUMLAH TERIMA (warehouse_transfer_received_count_correct.go): B only (A and the owning team read NotFound),
  // an accepted transfer only, then the shared rules with "above what was SENT" as the ceiling.
  warehouseTransferReceivedCountCorrect(req) {
    const r = comingTo(req.teamId, req.transferId);
    correctTransfer(r, req);

    return { transfer: toWire(r, true, req.teamId) };
  },

  // every-side-of-a-transfer-opens-its-label-photo — the server's rules: the caller must be a side of the transfer (a
  // fourth team reads NotFound, as an unknown id), and one with no photo is FailedPrecondition. The URL names the route
  // so a story can tell this link from GetDownloadUrl's.
  warehouseTransferLabelPhoto(req) {
    const r = visible(req.teamId, req.transferId);
    if (!r.receiptFile) throw inventoryRefusal("this transfer has no label photo", Code.FailedPrecondition, { case: "transferNoLabelPhoto", value: {} });

    return {
      url: `https://example.invalid/transfer-photo/${r.receiptFile}`,
      expiresAtUnix: BigInt(Math.floor(Date.now() / 1000) + 900),
    };
  },

  warehouseTransferUpdate(req) {
    const r = ownedBy(req.teamId, req.transferId);
    if (r.status === S.ACCEPTED || r.status === S.CANCELLED) {
      throw wrongStatus(r.status, "edited", S.CREATED, S.PROCESS, S.SHIPPED, S.ARRIVED, S.LOST);
    }
    requireAccount(req.shipmentCost, req.financeAccountId);
    // Only a CHANGED account is judged: an unchanged one keeps what the transfer already holds.
    const account = req.shipmentCost > 0 ? req.financeAccountId : 0n;
    if (account !== r.financeAccountId) refuseAccount(req.teamId, account);

    r.shipmentCost = req.shipmentCost;
    r.financeAccountId = account;
    r.note = req.note;

    return { transfer: toWire(r, true, req.teamId) };
  },

  warehouseTransferCancel(req) {
    const r = ownedBy(req.teamId, req.transferId);
    if (r.status !== S.CREATED) throw wrongStatus(r.status, "cancelled", S.CREATED);

    r.cancelledByUserId = SELF_ID;
    r.cancelledAtUnix = now();
    move(r, S.CANCELLED, req.description);

    return { transfer: toWire(r, true, req.teamId) };
  },

  warehouseTransferMarkLost(req) {
    const r = ownedBy(req.teamId, req.transferId);
    if (r.status !== S.SHIPPED) throw wrongStatus(r.status, "set lost", S.SHIPPED);

    r.lostByUserId = SELF_ID;
    r.lostAtUnix = now();
    move(r, S.LOST, req.description);

    return { transfer: toWire(r, true, req.teamId) };
  },

  warehouseTransferProcess(req) {
    const r = sentBy(req.teamId, req.transferId);
    if (r.status !== S.CREATED) throw wrongStatus(r.status, "processed", S.CREATED);

    r.processedByUserId = SELF_ID;
    r.processedAtUnix = now();
    move(r, S.PROCESS);

    return { transfer: toWire(r, true, req.teamId) };
  },

  warehouseTransferShip(req) {
    const r = sentBy(req.teamId, req.transferId);
    if (r.status !== S.PROCESS) throw wrongStatus(r.status, "shipped", S.PROCESS);

    r.shipmentId = req.shipmentId;
    r.receipt = req.receipt;
    r.receiptFile = req.receiptFile;
    r.shippedByUserId = SELF_ID;
    r.shippedAtUnix = now();
    move(r, S.SHIPPED, req.receipt);

    return { transfer: toWire(r, true, req.teamId) };
  },

  warehouseTransferArrive(req) {
    const r = comingTo(req.teamId, req.transferId);
    if (r.status !== S.SHIPPED && r.status !== S.LOST) {
      throw wrongStatus(r.status, "set arrived", S.SHIPPED, S.LOST);
    }

    r.arrivedByUserId = SELF_ID;
    r.arrivedAtUnix = now();
    move(r, S.ARRIVED);

    return { transfer: toWire(r, true, req.teamId) };
  },

  warehouseTransferAccept(req) {
    const r = comingTo(req.teamId, req.transferId);
    if (r.status !== S.SHIPPED && r.status !== S.ARRIVED) {
      throw wrongStatus(r.status, "accepted", S.SHIPPED, S.ARRIVED);
    }

    // EVERY line exactly once — accepting is the count.
    const byItem = new Map(req.lines.map((l) => [l.itemId.toString(), l]));
    if (byItem.size !== req.lines.length || r.items.some((item) => !byItem.has(item.id.toString()))) {
      throw inventoryRefusal("lines: every line must be counted exactly once", Code.InvalidArgument, { case: "transferCountEveryLine", value: {} });
    }

    const ownRacks = new Set(racks.filter((rack) => rack.warehouseId === r.toWarehouseId).map((rack) => rack.id));

    for (const item of r.items) {
      const counted = byItem.get(item.id.toString())!;
      const seen = { received: counted.arrivedCount, broken: counted.brokenCount };
      if (counted.arrivedCount > item.count) {
        throw countInvalid(item, TransferCountInvalidReason.OVER_SENT, `${counted.arrivedCount} in the box, ${item.count} sent`, seen);
      }
      if (counted.brokenCount > counted.arrivedCount) {
        throw countInvalid(item, TransferCountInvalidReason.BROKEN_OVER_RECEIVED, `${counted.brokenCount} broken, ${counted.arrivedCount} in the box`, seen);
      }

      const good = counted.arrivedCount - counted.brokenCount;
      const placed = counted.placements.reduce((sum, p) => sum + p.quantity, 0n);
      if (placed !== good) {
        throw countInvalid(item, TransferCountInvalidReason.NOT_ALL_PUT_AWAY, `${good} good units, ${placed} put away`, { ...seen, good, placed });
      }
      if (counted.placements.some((p) => !ownRacks.has(p.placementId))) throw notFound();
    }

    for (const item of r.items) {
      const counted = byItem.get(item.id.toString())!;
      const price = item.count > 0n ? item.total / Number(item.count) : 0;
      const missing = item.count - counted.arrivedCount;

      item.arrivedCount = counted.arrivedCount;
      item.placements = counted.placements.map((p) => ({ placementId: p.placementId, quantity: p.quantity }));
      item.problems = [];
      if (counted.brokenCount > 0n) {
        item.problems.push({
          type: WarehouseTransferProblemType.BROKEN,
          count: counted.brokenCount,
          total: price * Number(counted.brokenCount),
          note: counted.brokenNote,
        });
      }
      if (missing > 0n) {
        item.problems.push({
          type: WarehouseTransferProblemType.MISSING,
          count: missing,
          total: price * Number(missing),
          note: counted.missingNote,
        });
      }
    }

    r.warehouseAdditionalCost = req.warehouseAdditionalCost;
    r.warehouseAdditionalCostNote = req.warehouseAdditionalCostNote;
    r.inboundTransactionId = 9500n + r.id;
    r.acceptedByUserId = SELF_ID;
    r.acceptedAtUnix = now();
    move(r, S.ACCEPTED);

    return { transfer: toWire(r, true, req.teamId) };
  },
};
