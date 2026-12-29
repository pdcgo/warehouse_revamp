// inventory_service's RestockRequestService as Storybook's stub.
//
// It plays the server's DECIDED rules (docs/business/inventory/restock_decision.md), because the screens must already
// honour them:
//   the-warehouse-signs-and-accepts-the-team-does-the-rest   Arrive / Accept are the warehouse's; Create, Update,
//                                                           MarkLost and Cancel are the raising team's. The wrong side
//                                                           reads NotFound.
//   a-restock-is-cancelled-only-while-ongoing               Cancel from ongoing only; a second cancel is refused.
//   lost-is-set-only-before-the-box-arrives                 MarkLost from ongoing only.
//   a-late-lost-box-is-signed-for-as-arrived                Arrive from ongoing or lost.
//   accept-locks-the-restock                                Accept from ongoing or arrived only.
//   the-lines-stay-editable-until-accepted                  Update: ongoing → anything; arrived → the lines' count,
//   lines-can-be-added-not-removed-while-arrived              total and note, new lines (with a note), none removed.
//   accept-refuses-more-than-the-line-says                  received > count is refused.
//   a-short-unit-at-the-door-is-missing                     missing = count − received, worked out.
//   the-problem-price-is-filled-by-the-system               a problem row's price = the landed unit price × n.
//   the-courier-is-paid-once-per-restock                    one charge, its note required when above 0.
//   the-couriers-charge-stays-out-of-total                  total = goods + shipping.
//   every-status-change-is-logged, edits-are-in-the-same-trail   every change appends a trail row; an edit's row is the
//                                                           bare "edited" with what it changed under it, each field
//                                                           before and after (editChanges = restock_log_changes.go).
//   a-product-appears-once-per-restock                      a product twice on one restock is refused.
//   the-notes-are-one-per-writer, the-note-is-edited-in-any-status, the-warehouse-writes-its-own-note
//                                                           GONE with backlog #218: a restock keeps no note of its own
//                                                           and NoteSet / WarehouseNoteSet are no more — its notes are
//                                                           the timeline below. Old note trail rows still read.
//   a-reference-in-use-stops-the-restock-form               Create, and an ongoing Update, refuse a resi or an Order ID
//                                                           another restock of the team holds, not cancelled, letter
//                                                           case and spaces aside — AlreadyExists with
//                                                           restock_reference_in_use, naming the holder (00048's indexes).
//   a-restock-names-its-paying-account                      Create, and an ongoing Update that CHANGES the account,
//                                                           refuse one that is not one of the team's active
//                                                           accounts (inventoryAccountRefusal, the server's words).
//   the-received-count-prototype-is-accepted                Koreksi Jumlah Terima: the receiving warehouse's Owner or
//                                                           Admin (or Root, stamped) corrects an accepted restock —
//                                                           receivedCountScenario.ts plays the server's rules; the
//                                                           detail serves corrected_from, missing_by_correction, the
//                                                           money for the selling team only, the form's facts for the
//                                                           receiving warehouse only, and count_corrections; a list
//                                                           row (accepted) its missing_by_correction alone (#479).
//   a-restocks-notes-are-a-timeline-added-to-never-edited   NoteList: the restock's notes (restock_notes, 00068), newest
//                                                           first, paged, read by either side (Detail's scope). NoteAdd:
//                                                           one note, its SIDE from the team the call is scoped to,
//                                                           trimmed, blank refused, any status, no trail row. The
//                                                           fixtures' notes are restockNoteFixtures; a raise's note
//                                                           (trimmed) is its first; an edit carries none and adds none.
//   the-restock-tags-prototype-is-accepted (#87)            the ten tag RPCs, a restock's `tags`, the list's `tag_ids`
//                                                           (ANY of) and Terima's problem tags — restockTagScenario.ts
//                                                           plays the server's rules; either side tags (visible).
//
// WRITEABLE: a restock raised in one step is on the list in the next. preview.tsx resets it in its `beforeEach`.

import { Code, ConnectError, type ServiceImpl } from "@connectrpc/connect";

import {
  RestockActorRole,
  RestockDateField,
  RestockLogChangeField as CF,
  RestockNoteSide,
  RestockProblemType,
  RestockKind,
  RestockReference,
  RestockRequestByIdsDataType,
  RestockRequestListDataType,
  RestockRequestService,
  RestockRequestStatus as S,
} from "../src/gen/warehouse/inventory/v1/restock_request_pb";
import { unitHpp } from "../src/features/restock/counting";
import { inventoryAccountRefusal } from "./financialAccountStub";
import { racks } from "./fixtures";
import { inventoryRefusal } from "./refusalStub";
import {
  type ChangeFixture,
  type LineFixture,
  type RestockFixture,
  restockFixtures,
  restockNoteFixtures,
} from "./restockFixtures";
import { SELF_ID } from "./userStub";
import {
  correctionFieldsOf,
  correctionRowsOf,
  postCorrection,
  resetReceivedCountScenario,
} from "./receivedCountScenario";
import { sessionScenario } from "./sessionScenario";
import { resetRestockAcceptScenario, restockAcceptScenario } from "./restockAcceptScenario";
import { brokenPhotoLink, doorPhotoScenario, resetDoorPhotoScenario, slipPhotoLink } from "./doorPhotoScenario";
import { resetRestockReadScenario, restockReadScenario } from "./restockReadScenario";
import { resetRestockExportScenario, restockExportScenario } from "./restockExportScenario";
import { resetRestockWriteScenario, restockWriteScenario } from "./restockWriteScenario";
import {
  carriesAnyTag,
  createTag,
  deleteTag,
  listTags,
  manageTags,
  putProblemTags,
  refuseUnlessRole,
  renameTag,
  resetRestockTagScenario,
  setTag,
  tagsOnWire,
  takeProblemTagsOff,
} from "./restockTagScenario";
import {
  inboundWire,
  recordResolution,
  recordResolutionCall,
  resetRestockResolutionScenario,
  resolutionFieldsOf,
  restockResolutionScenario,
  settleRestock,
  settledMatches,
  settlementLogsOf,
} from "./restockResolutionScenario";
import { RestockTagType } from "../src/gen/warehouse/inventory/v1/restock_tag_pb";
import { Role } from "../src/gen/warehouse/role_base/v1/role_pb";

let rows: RestockFixture[] = [];

// A TEAM'S OPEN LOSSES, as CreatedBatchOpenLosses answers them (the-selling-owner-creates-a-batch, point 7) — the units a
// team lost in a warehouse that no found has claimed back, by product. Set by a story (openLossForStory), emptied by
// resetRestockStub; declared above the module-level reset below (TDZ).
type OpenLossRow = { teamId: bigint; warehouseId: bigint; productId: bigint; units: bigint };
let openLosses: OpenLossRow[] = [];

/** Every CreatedBatchOpenLosses the stub was asked, in order — a story pins what the form asked, and how often. */
export const createdBatchOpenLossScenario = {
  asks: [] as { teamId: bigint; warehouseId: bigint; productIds: bigint[] }[],
};

// THE NOTES' TIMELINE (restock_notes, a-restocks-notes-are-a-timeline-added-to-never-edited) — a restock's ONLY notes
// since backlog #218. `null` until the first read or write that needs it: then it is numbered from `noteSeeds` (the
// fixtures' notes, restockNoteFixtures) — so a story that restamps or adds one in its `beforeEach`
// (restockNoteByForStory, restockWarehouseNoteForStory) sees it on the timeline. Declared above the module-level reset
// below (TDZ).
type NoteRow = {
  id: bigint;
  requestId: bigint;
  side: RestockNoteSide;
  note: string;
  createdByUserId: bigint;
  isOverride: boolean;
  createdAtUnix: bigint;
};
let notes: NoteRow[] | null = null;
let noteSeeds: Omit<NoteRow, "id">[] = [];
// A story's refusal for the next RestockRequestNoteAdd — the server's words (refuseNoteAddForStory); null takes it.
let noteAddRefusal: string | null = null;

/** `yyyy-mm-dd` naming a real day ("2026-02-30" does not). */
function isCalendarDay(day: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

export function resetRestockStub() {
  rows = structuredClone(restockFixtures);
  // A story's open losses (openLossForStory) and every CreatedBatchOpenLosses ask — none until a story sets them.
  openLosses = [];
  createdBatchOpenLossScenario.asks = [];
  resetReceivedCountScenario();
  resetRestockAcceptScenario();
  resetRestockReadScenario();
  resetRestockExportScenario();
  resetRestockWriteScenario();
  resetDoorPhotoScenario();
  resetRestockTagScenario(rows);
  // The resolutions, settled marks, Riwayat rows and inbound parcels (backlog #101) — empty until a story seeds them.
  resetRestockResolutionScenario();
  notes = null;
  noteSeeds = restockNoteFixtures.map((n) => ({ ...n, isOverride: n.isOverride ?? false }));
  noteAddRefusal = null;
}

// The seeded notes, numbered: oldest first, then selling before warehouse, then by restock, so id order is time order —
// as 00068 numbered the notes it moved in.
function notesTable(): NoteRow[] {
  if (notes) return notes;
  const moved = noteSeeds.map((n) => ({ ...n }));
  moved.sort((a, b) =>
    a.createdAtUnix !== b.createdAtUnix
      ? a.createdAtUnix < b.createdAtUnix
        ? -1
        : 1
      : a.side !== b.side
        ? a.side - b.side
        : a.requestId < b.requestId
          ? -1
          : 1,
  );
  notes = moved.map((n, i) => ({ ...n, id: BigInt(i + 1) }));

  return notes;
}

// One note added to the timeline — RestockRequestNoteAdd's row, and the raise's first note.
function addNote(requestId: bigint, side: RestockNoteSide, note: string, by: bigint, isOverride: boolean): NoteRow {
  const table = notesTable();
  const row: NoteRow = {
    id: table.reduce((max, n) => (n.id > max ? n.id : max), 0n) + 1n,
    requestId,
    side,
    note,
    createdByUserId: by,
    isOverride,
    createdAtUnix: now(),
  };
  table.push(row);

  return row;
}

export type NoteForStory = {
  side: "selling" | "warehouse";
  note: string;
  by: bigint;
  at: bigint;
  isOverride?: boolean;
};

/**
 * For a story: restock `id`'s notes are exactly these, OLDEST FIRST (each added after the one before — the timeline reads
 * them the other way round). Writer `0n` is a note kept before its writer was.
 */
export function restockNotesForStory(id: bigint, list: NoteForStory[]) {
  const table = notesTable().filter((n) => n.requestId !== id);
  let next = table.reduce((max, n) => (n.id > max ? n.id : max), 0n);
  for (const n of list) {
    next += 1n;
    table.push({
      id: next,
      requestId: id,
      side: n.side === "warehouse" ? RestockNoteSide.WAREHOUSE : RestockNoteSide.SELLING,
      note: n.note,
      createdByUserId: n.by,
      isOverride: n.isOverride ?? false,
      createdAtUnix: n.at,
    });
  }
  notes = table;
}

/** For a story: the next RestockRequestNoteAdd is refused with these words (FailedPrecondition), then adds work again. */
export function refuseNoteAddForStory(message: string) {
  noteAddRefusal = message;
}

/** For a story: restock `id`'s notes as the stub holds them, newest first — what the server would serve either side. */
export function restockNotesOf(id: bigint) {
  return notesTable()
    .filter((n) => n.requestId === id)
    .sort((a, b) => (a.id > b.id ? -1 : 1));
}

/**
 * For a story: restock `id` kept NO photo at the door — no slip with its charge, no broken units' photo — as a restock
 * accepted before the photos were kept, or with none taken. Returns the restore (a `beforeEach` returns it).
 */
export function withoutDoorPhotosForStory(id: bigint): () => void {
  const fixture = restockFixtures.find((r) => r.id === id);
  if (!fixture) throw new Error(`no restock fixture ${id}`);

  const saved = {
    slip: fixture.warehouseAdditionalCostFile,
    photos: fixture.items.map((l) => l.problems.map((p) => p.photoFile)),
  };
  fixture.warehouseAdditionalCostFile = "";
  for (const l of fixture.items) for (const p of l.problems) p.photoFile = "";
  resetRestockStub();

  return () => {
    fixture.warehouseAdditionalCostFile = saved.slip;
    fixture.items.forEach((l, i) => l.problems.forEach((p, j) => (p.photoFile = saved.photos[i]![j])));
    resetRestockStub();
  };
}

resetRestockStub();

/**
 * For a story: restock `id` was ACCEPTED at `acceptedAtUnix` with the courier's charge `charge` — what the warehouse list's
 * COD card sums (the-warehouse-sees-the-cod-it-paid). The fixtures' own dates run from today, so a story about "this
 * month" places its restocks itself.
 */
export function restockCodPaidForStory(id: bigint, charge: number, acceptedAtUnix: bigint) {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`no restock ${id} in the stub`);
  row.status = S.ACCEPTED;
  row.warehouseAdditionalCost = charge;
  row.warehouseAdditionalCostNote = charge > 0 ? "Ongkos bongkar di gudang" : "";
  row.acceptedAtUnix = acceptedAtUnix;
}

/**
 * For a story: the warehouse's note on restock `id`'s broken or missing units of `productId` — e.g. one longer than a
 * detail page's badge shows (the-warehouse-detail-reads-a-problem-in-badges-and-a-place-as-a-pill).
 */
export function restockProblemNoteForStory(id: bigint, productId: bigint, type: RestockProblemType, note: string) {
  const problem = rows
    .find((r) => r.id === id)
    ?.items.find((l) => l.productId === productId)
    ?.problems.find((p) => p.type === type);
  if (!problem) throw new Error(`no problem ${type} on product ${productId} of restock ${id} in the stub`);
  problem.note = note;
}

/** For a story: who raised restock `id` — e.g. a former user, to show the list naming them (erase-keeps-the-row). */
export function restockRaisedByForStory(id: bigint, userId: bigint) {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`no restock ${id} in the stub`);
  row.createdByUserId = userId;
}

/**
 * For a story: who signed for (`arrived`) or counted in (`accepted`) restock `id` — the person the lists' by-lines name.
 * Pair it with `restockLogByForStory` on that step's trail row for its override flag.
 */
export function restockStepByForStory(id: bigint, step: "arrived" | "accepted", userId: bigint) {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`no restock ${id} in the stub`);
  if (step === "arrived") row.arrivedByUserId = userId;
  else row.acceptedByUserId = userId;
}

/**
 * For a story's `beforeEach`: who wrote restock `id`'s selling note(s) on its timeline, and when — e.g. Root from outside
 * the team, or `0n, 0n` for a note written before its writer was kept (writer 0 at the raise's time, as 00068 moved it).
 */
export function restockNoteByForStory(id: bigint, userId: bigint, atUnix: bigint, isOverride = false) {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`no restock ${id} in the stub`);
  for (const n of noteSeeds) {
    if (n.requestId !== id || n.side !== RestockNoteSide.SELLING) continue;
    n.createdByUserId = atUnix > 0n ? userId : 0n;
    n.isOverride = atUnix > 0n ? isOverride : false;
    n.createdAtUnix = atUnix > 0n ? atUnix : row.createdAtUnix;
  }
  notes = null;
}

/**
 * For a story's `beforeEach`: the receiving warehouse's note on restock `id`'s timeline, who wrote it and when — e.g.
 * Root from outside the warehouse. `""` leaves the warehouse side without a note.
 */
export function restockWarehouseNoteForStory(id: bigint, note: string, userId: bigint, atUnix: bigint, isOverride = false) {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`no restock ${id} in the stub`);
  noteSeeds = noteSeeds.filter((n) => n.requestId !== id || n.side !== RestockNoteSide.WAREHOUSE);
  if (note !== "") {
    noteSeeds.push({
      requestId: id,
      side: RestockNoteSide.WAREHOUSE,
      note,
      createdByUserId: atUnix > 0n ? userId : 0n,
      isOverride: atUnix > 0n ? isOverride : false,
      createdAtUnix: atUnix > 0n ? atUnix : row.createdAtUnix,
    });
  }
  notes = null;
}

/**
 * For a story: who took ONE step of restock `id`'s timeline (the trail row `logId`), and whether it was Root or the
 * System Administrator from outside the team — served as `is_override`, the "by Root team" badge.
 */
export function restockLogByForStory(id: bigint, logId: bigint, userId: bigint, isOverride: boolean) {
  const log = rows.find((r) => r.id === id)?.logs.find((l) => l.id === logId);
  if (!log) throw new Error(`no trail row ${logId} on restock ${id} in the stub`);
  log.actorUserId = userId;
  log.isOverride = isOverride;
}

const now = () => BigInt(Math.floor(Date.now() / 1000));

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

const notFound = () => inventoryRefusal("restock request not found", Code.NotFound, { case: "restockNotFound", value: {} });
const precondition = (msg: string) => new ConnectError(msg, Code.FailedPrecondition);
const invalid = (msg: string) => new ConnectError(msg, Code.InvalidArgument);

// a-restock-names-its-paying-account, any-active-account-pays: the account must be one of the team's active ones — the
// server's FailedPrecondition sentence and InventoryServiceError's account_not_active case, from the financial account
// stub's live table (so a story may archive one mid-flight).
function refuseAccount(teamId: bigint, accountId: bigint) {
  const refused = inventoryAccountRefusal(teamId, accountId);
  if (refused) throw refused;
}

// Either side may READ a restock; a third team reads NotFound.
function visible(teamId: bigint, id: bigint): RestockFixture {
  const found = rows.find((r) => r.id === id && (r.requestingTeamId === teamId || r.warehouseId === teamId));
  if (!found) throw notFound();

  return found;
}

// Only the RAISING team writes — the warehouse's attempt reads NotFound, never "forbidden".
function raisedBy(teamId: bigint, id: bigint): RestockFixture {
  const found = rows.find((r) => r.id === id && r.requestingTeamId === teamId);
  if (!found) throw notFound();

  return found;
}

// Only the RECEIVING warehouse signs and accepts.
function comingTo(teamId: bigint, id: bigint): RestockFixture {
  const found = rows.find((r) => r.id === id && r.warehouseId === teamId);
  if (!found) throw notFound();

  return found;
}

// AN ACCEPTED RESTOCK'S LABELS — one per placement its good units went to, each with its batch's price (the landed unit
// price the accept minted the batch at); the broken and missing units, which got none, counted. RestockRequestLabels and
// RestockRequestByIds' LABELS slice both answer it, as the server's one builder does.
function labelSetOf(r: RestockFixture) {
  const labels = r.items.flatMap((l) => {
    const hpp = goodOf(l) > 0n ? landedOf(r, l) : 0;

    return l.placements.map((p) => ({
      productId: l.productId,
      productCode: l.productCode,
      name: l.name,
      batchId: l.id,
      quantity: p.quantity,
      placementCode: racks.find((rack) => rack.id === p.placementId)?.code ?? "",
      hpp,
    }));
  });
  const excluded = r.items.reduce((s, l) => s + l.problems.reduce((t, p) => t + p.count, 0n), 0n);

  return { receivedAtUnix: r.acceptedAtUnix, labels, excludedCount: excluded };
}

function appendLog(r: RestockFixture, from: S, to: S, description: string, changes?: ChangeFixture[]) {
  const id = r.logs.reduce((max, l) => (l.id > max ? l.id : max), 0n) + 1n;

  r.logs.push({ id, fromStatus: from, toStatus: to, actorUserId: SELF_ID, description, atUnix: now(), changes });
}

// WHAT AN EDIT CHANGES — the server's restockEditChanges (restock_log_changes.go), read before the edit is applied: every
// field that differs, the restock's own first, then the lines in the order sent (an added one says its count and total,
// then its note, supplier and store when given), then the lines removed. A unit price, the totals and a line's name are
// not changes of their own. An id is decimal text, "" for none.
function editChanges(r: RestockFixture, req: UpdateIn): ChangeFixture[] {
  const out: ChangeFixture[] = [];
  const id = (v: bigint) => (v === 0n ? "" : v.toString());
  const amount = (v: number) => String(v);
  const change = (field: CF, productId: bigint, productName: string, before: string, after: string) => {
    if (before !== after) out.push({ field, productId, productName, before, after });
  };

  change(CF.WAREHOUSE, 0n, "", id(r.warehouseId), id(req.warehouseId));
  change(CF.RECEIPT, 0n, "", r.receipt, req.receipt);
  change(CF.RECEIPT_FILE, 0n, "", r.receiptFile, req.receiptFile);
  change(CF.SHIPMENT, 0n, "", id(r.shipmentId), id(req.shipmentId));
  change(CF.INVOICE_REF, 0n, "", r.invoiceRefId, req.invoiceRefId);
  change(CF.FINANCE_ACCOUNT, 0n, "", id(r.financeAccountId), id(req.financeAccountId));
  change(CF.SHIPMENT_COST, 0n, "", amount(r.shipmentCost), amount(req.shipmentCost));

  for (const it of req.items) {
    const old = r.items.find((l) => l.productId === it.productId);
    if (!old) {
      change(CF.LINE_ADDED, it.productId, it.name, "", it.count.toString());
      out.push({ field: CF.LINE_TOTAL, productId: it.productId, productName: it.name, before: "", after: amount(it.total) });
      change(CF.LINE_NOTE, it.productId, it.name, "", it.note);
      change(CF.LINE_SUPPLIER, it.productId, it.name, "", id(it.supplierId));
      change(CF.LINE_STORE, it.productId, it.name, "", id(it.supplierChannelId));
      continue;
    }

    change(CF.LINE_COUNT, it.productId, it.name, old.count.toString(), it.count.toString());
    change(CF.LINE_TOTAL, it.productId, it.name, amount(old.total), amount(it.total));
    change(CF.LINE_NOTE, it.productId, it.name, old.note, it.note);
    change(CF.LINE_SUPPLIER, it.productId, it.name, id(old.supplierId), id(it.supplierId));
    change(CF.LINE_STORE, it.productId, it.name, id(old.supplierChannelId), id(it.supplierChannelId));
  }

  for (const old of r.items) {
    if (!req.items.some((it) => it.productId === old.productId)) {
      change(CF.LINE_REMOVED, old.productId, old.name, old.count.toString(), "");
    }
  }

  return out;
}

const goodOf = (l: LineFixture) => {
  const broken = l.problems.filter((p) => p.type === RestockProblemType.BROKEN).reduce((s, p) => s + p.count, 0n);

  return l.receivedCount - broken;
};

// The landed unit price of one line — the line's own price plus its share of the restock's costs over every unit
// ordered (all-qty-is-every-unit-ordered): the batch's price, and a broken or missing unit's.
function landedOf(r: RestockFixture, l: LineFixture): number {
  const allQty = r.items.reduce((s, x) => s + x.count, 0n);

  return unitHpp(l.total, l.count, r.shipmentCost + r.warehouseAdditionalCost, allQty);
}

// A line's door rows as a LIST row carries them (restock_request_list.go withRestockProblemCounts): the units of each kind,
// summed, in the server's order (by the kind's word — broken, then missing) — nothing else.
function listProblemCounts(l: LineFixture) {
  const sum = (type: RestockProblemType) => l.problems.filter((p) => p.type === type).reduce((s, p) => s + p.count, 0n);

  return [RestockProblemType.BROKEN, RestockProblemType.MISSING]
    .map((type) => ({ type, count: sum(type) }))
    .filter((p) => p.count > 0n);
}

// The trail row that moved restock `r` INTO `to` — never an edit, which keeps the status.
const stepLog = (r: RestockFixture, to: S) => r.logs.find((l) => l.toStatus === to && l.fromStatus !== l.toStatus);

// The restock as the wire carries it — prices worked out, totals summed, the trail only when asked. Money is a
// double, unrounded, as the server stores it (money-is-double-in-the-api-too). The detail (`withLogs`) carries Koreksi
// Jumlah Terima as `reader` reads it: the money for the selling team only, the form's facts for the receiving warehouse
// on an accepted restock only (restock_count_corrections_read.go).
function toWire(r: RestockFixture, withLogs: boolean, reader?: bigint) {
  const withMoney = reader === r.requestingTeamId;
  const withFacts = reader === r.warehouseId && r.status === S.ACCEPTED;
  const items = r.items.map((l) => {
    const landed = landedOf(r, l);

    return {
      ...l,
      // A created batch's line keeps its typed unit price; a restock's is total ÷ count, for display.
      priceUnit: l.priceUnit ?? (l.count > 0n ? l.total / Number(l.count) : 0),
      // A LIST ROW (no trail) carries what the real list sends of the door's rows — on an accepted restock only, each
      // kind's units alone: no price, total, note or photo, and no placements (restock_request_list.go
      // withRestockProblemCounts, backlog #89); the detail reads them whole. So a list screen reading more of them than
      // the list sends fails here first.
      problems: withLogs
        ? l.problems.map((p) => ({ ...p, priceUnit: landed, total: landed * Number(p.count) }))
        : r.status === S.ACCEPTED
          ? listProblemCounts(l)
          : [],
      placements: withLogs ? l.placements : [],
      ...(withLogs
        ? correctionFieldsOf("restock", r.id, l.id, withMoney, withFacts)
        : // A LIST ROW carries a correction's net units alone, on an accepted restock (restock_request_list.go
          // withRestockCorrectionCounts, backlog #479): no money, no corrected_from, no facts — the detail's.
          {
            missingByCorrection:
              r.status === S.ACCEPTED ? correctionFieldsOf("restock", r.id, l.id, false, false).missingByCorrection : 0n,
          }),
    };
  });
  const subtotal = r.items.reduce((s, l) => s + l.total, 0);

  return {
    ...r,
    // What it is — every fixture row a restock unless a story or the create made it a created batch.
    kind: r.kind ?? RestockKind.RESTOCK,
    items,
    subtotal,
    total: subtotal + r.shipmentCost,
    // The trail — and its settlement rows (backlog #101: a resolution, a settle, a reopen; restockResolutionScenario.ts),
    // by their time.
    logs: withLogs ? [...r.logs, ...settlementLogsOf(r.id, r.status)].sort((a, b) => (a.atUnix < b.atUnix ? -1 : a.atUnix > b.atUnix ? 1 : 0)) : [],
    // Its resolution rows (the detail), their count and the settled mark (both) — money for the owner only (#101).
    ...resolutionFieldsOf(r, withLogs, reader),
    // Its tags (#87), on the list's rows and the detail alike.
    tags: tagsOnWire(r.id),
    countCorrections: withLogs ? correctionRowsOf("restock", r.id, withMoney) : [],
    // Each by-line's flag, as the server reads it for the list (an-override-shows-a-platform-badge): the create's is the
    // trail's FIRST row; the arrive's is the row that moved it to arrived — or, counted straight from ongoing, the
    // accept's; the accept's is the row that moved it to accepted. An edit keeps the status and is no step.
    createdByIsOverride: r.logs[0]?.isOverride === true,
    arrivedByIsOverride: (stepLog(r, S.ARRIVED) ?? stepLog(r, S.ACCEPTED))?.isOverride === true,
    acceptedByIsOverride: stepLog(r, S.ACCEPTED)?.isOverride === true,
  };
}

type LineIn = {
  productId: bigint;
  productCode: string;
  name: string;
  count: bigint;
  total: number;
  /** A created batch's line: the unit price typed (absent from a story's plain object = 0). */
  priceUnit?: number;
  supplierId: bigint;
  supplierChannelId: bigint;
  note: string;
};

// The fields of an update editChanges compares — the request as the router hands it.
type UpdateIn = {
  warehouseId: bigint;
  receipt: string;
  receiptFile: string;
  shipmentId: bigint;
  invoiceRefId: string;
  financeAccountId: bigint;
  shipmentCost: number;
  items: LineIn[];
};

function onceEach(items: LineIn[]) {
  const seen = new Set<string>();
  for (const it of items) {
    const key = it.productId.toString();
    if (seen.has(key)) throw inventoryRefusal("a restock lists each product once", Code.InvalidArgument, { case: "restockProductTwice", value: {} });
    seen.add(key);
  }
}

function newLines(r: { id: bigint }, items: LineIn[], startAt: number): LineFixture[] {
  return items.map((it, i) => ({
    id: r.id * 10n + BigInt(startAt + i + 1),
    productId: it.productId,
    productCode: it.productCode,
    name: it.name,
    count: it.count,
    total: it.total,
    supplierId: it.supplierId,
    supplierChannelId: it.supplierChannelId,
    note: it.note,
    receivedCount: 0n,
    problems: [],
    placements: [],
  }));
}

// A CREATED BATCH'S LINES: each at its unit price as typed, its total price × count (restockKindItemModels) — the total
// sent is ignored. `sent` is the request's lines, in the same order as `lines`.
function pricedLines(lines: LineFixture[], sent: LineIn[]): LineFixture[] {
  return lines.map((l, i) => {
    const priceUnit = sent[i]?.priceUnit ?? 0;

    return { ...l, priceUnit, total: priceUnit * Number(l.count) };
  });
}

const dateOf = (r: RestockFixture, field: RestockDateField): bigint => {
  switch (field) {
    case RestockDateField.ARRIVED:
      return r.arrivedAtUnix;
    case RestockDateField.ACCEPTED:
      return r.acceptedAtUnix;
    case RestockDateField.LOST:
      return r.lostAtUnix;
    case RestockDateField.CANCELLED:
      return r.cancelledAtUnix;
    default:
      return r.createdAtUnix;
  }
};

// One restock as the wire carries it, trail included — for a component story that takes a RestockRequest prop rather
// than fetching one. Read from the LIVE table, so a story sees what an earlier write in it changed.
export function restockWire(id: bigint) {
  const found = rows.find((r) => r.id === id);
  if (!found) throw new Error(`no restock ${id}`);

  return toWire(found, true);
}

/** The restock the stub raised last (the highest id), as the wire carries it — what a story's create just made. */
export function newestRestockForStory() {
  const newest = rows.reduce<RestockFixture | undefined>((top, r) => (!top || r.id > top.id ? r : top), undefined);
  if (!newest) throw new Error("no restock in the stub");

  return toWire(newest, true, newest.requestingTeamId);
}

/**
 * For a story: ANOTHER restock of `teamId` raised with this resi and/or Order ID right now — the twin save that lands
 * after the form asked the list and before its own save, so only the server's refusal can catch it. Returns its id.
 */
export function raiseTwinRestockForStory(teamId: bigint, refs: { receipt?: string; invoiceRefId?: string }): bigint {
  const source = rows.find((r) => r.requestingTeamId === teamId);
  if (!source) throw new Error(`no restock of team ${teamId} in the stub to copy`);

  const id = rows.reduce((max, r) => (r.id > max ? r.id : max), 0n) + 1n;
  rows.push({
    ...structuredClone(source),
    id,
    status: S.ONGOING,
    receipt: refs.receipt ?? "",
    invoiceRefId: refs.invoiceRefId ?? "",
    createdAtUnix: now(),
    logs: [],
  });

  return id;
}

// a-reference-in-use-stops-the-restock-form, as inventory 00048's unique indexes keep it: each reference on its own,
// against the team's other restocks that are not cancelled, letter case and the spaces around it aside; an empty one
// holds nothing. The server's AlreadyExists and InventoryServiceError's restock_reference_in_use case, naming each holder.
function refuseHeldReferences(teamId: bigint, exceptId: bigint, receipt: string, invoiceRefId: string) {
  const bare = (v: string) => v.replace(/^ +| +$/g, "").toLowerCase();
  const holderOf = (pick: (r: RestockFixture) => string, value: string) =>
    bare(value) === ""
      ? undefined
      : rows
          .filter((r) => r.requestingTeamId === teamId && r.id !== exceptId && r.status !== S.CANCELLED)
          .filter((r) => bare(pick(r)) === bare(value))
          .sort((a, b) => (a.id > b.id ? -1 : 1))[0];

  const held = [
    { reference: RestockReference.RECEIPT, word: "resi", holder: holderOf((r) => r.receipt, receipt) },
    { reference: RestockReference.INVOICE_REF, word: "Order ID", holder: holderOf((r) => r.invoiceRefId, invoiceRefId) },
  ].filter((h) => h.holder !== undefined);
  if (held.length === 0) return;

  const words = held.map((h) => `the ${h.word} is already on restock #${h.holder!.id} (${S[h.holder!.status].toLowerCase()})`);

  throw inventoryRefusal(
    `a resi or an Order ID of this restock is already on another restock of this team: ${words.join("; ")}`,
    Code.AlreadyExists,
    {
      case: "restockReferenceInUse",
      value: {
        held: held.map((h) => ({ reference: h.reference, holderId: h.holder!.id, holderStatus: h.holder!.status })),
      },
    },
  );
}

// a-reference-in-use-stops-the-restock-form's 🔄 2026-12-09 (owner B), as RestockReceiptHeldByOtherTeam answers it:
// whether a restock of ANY OTHER team, not cancelled, carries the resi — 00048's match, letter case and the spaces around
// it aside, an empty one held by nobody. Yes or no only.
function receiptHeldByOtherTeam(teamId: bigint, receipt: string): boolean {
  const bare = (v: string) => v.replace(/^ +| +$/g, "").toLowerCase();
  if (bare(receipt) === "") return false;

  return rows.some((r) => r.requestingTeamId !== teamId && r.status !== S.CANCELLED && bare(r.receipt) === bare(receipt));
}

// Change one restock for a story — a case the fixtures do not hold (a restock with no order id). Call it from the
// story's `beforeEach`, which runs after preview's reset, so the change lasts that story only.
export function patchRestock(id: bigint, fields: Partial<Pick<RestockFixture, "invoiceRefId" | "receipt" | "logs">>) {
  const found = rows.find((r) => r.id === id);
  if (!found) throw new Error(`no restock ${id}`);

  Object.assign(found, fields);
}

// One correction of restock `r` by its receiving warehouse — judged, posted, the lines' counts moved.
function correctRestock(
  r: RestockFixture,
  req: { reason: string; lines: { itemId: bigint; expectedReceivedCount: bigint; receivedCount: bigint; placementId: bigint }[] },
) {
  if (r.status !== S.ACCEPTED) {
    throw inventoryRefusal(`only an accepted stock-in's received count is corrected: this restock is ${S[r.status].toLowerCase()}`, Code.FailedPrecondition, { case: "countNotAccepted", value: { restockStatus: r.status } });
  }

  const made = postCorrection(
    "restock",
    r.id,
    r.warehouseId,
    req,
    (itemId) => {
      const l = r.items.find((x) => x.id === itemId);
      if (!l) return undefined;
      const broken = l.problems.filter((p) => p.type === RestockProblemType.BROKEN).reduce((s, p) => s + p.count, 0n);

      return {
        itemId,
        productId: l.productId,
        productCode: l.productCode,
        received: l.receivedCount,
        broken,
        ceiling: l.count,
        priceUnit: landedOf(r, l),
      };
    },
    "ordered",
  );

  for (const c of made) {
    const l = r.items.find((x) => x.id === c.itemId)!;
    l.receivedCount = c.toCount;
  }

  return made;
}

/**
 * For a story: a Koreksi Jumlah Terima ALREADY MADE on restock `id` — as Gudang Pusat's Owner would post it, by `userId`
 * (Dewi, 64, unless said), so a result story opens on it (the selling team's view, the batch's history), or a form that
 * was opened before it goes stale. Each line: its item, the real count and the rack.
 */
export function restockCorrectedForStory(
  id: bigint,
  lines: { itemId: bigint; to: bigint; rackId: bigint }[],
  reason: string,
  userId = 64n,
  isOverride = false,
) {
  const r = rows.find((x) => x.id === id);
  if (!r) throw new Error(`no restock ${id} in the stub`);
  const role = sessionScenario.role;
  sessionScenario.role = Role.WAREHOUSE_OWNER;
  try {
    const made = correctRestock(r, {
      reason,
      lines: lines.map((l) => ({
        itemId: l.itemId,
        expectedReceivedCount: r.items.find((x) => x.id === l.itemId)?.receivedCount ?? 0n,
        receivedCount: l.to,
        placementId: l.rackId,
      })),
    });
    for (const c of made) {
      c.actorUserId = userId;
      c.isOverride = isOverride;
    }
  } finally {
    sessionScenario.role = role;
  }
}

// The words the server writes (san_money.Text): the exact figure, up to 3 decimals — never rounded to the rupiah.
const rupiah = (n: number) => `Rp ${n.toLocaleString("id-ID", { maximumFractionDigits: 3 })}`;

type ListFilter = Parameters<NonNullable<typeof restockRequestService.restockRequestList>>[0]["filter"];

// THE LIST'S ONE PREDICATE, as restock_list_scope.go: both sides' scope and every filter. RestockRequestList pages it and
// RestockSellingStat counts it (status cleared, the raising side only), so the stub's cards and rows cannot disagree
// either.
function inListScope(r: RestockFixture, teamId: bigint, f: ListFilter): boolean {
  const q = (f?.q ?? "").trim().toLowerCase();
  const idQuery = q.replace(/^#/, "");
  const field = f?.dateField ?? RestockDateField.UNSPECIFIED;

  if (r.requestingTeamId !== teamId && r.warehouseId !== teamId) return false;
  if (f?.status && r.status !== f.status) return false;
  if (f?.productId && !r.items.some((l) => l.productId === f.productId)) return false;
  if (f?.warehouseId && r.warehouseId !== f.warehouseId) return false;
  if (f?.requestingTeamId && r.requestingTeamId !== f.requestingTeamId) return false;
  if (f?.createdByUserId && r.createdByUserId !== f.createdByUserId) return false;
  if (f?.acceptedByUserId && r.acceptedByUserId !== f.acceptedByUserId) return false;
  // The courier: 0 = any; a restock naming none matches no pick.
  if (f?.shipmentId && r.shipmentId !== f.shipmentId) return false;
  // The tags (#87): none picked = any; else it carries ANY of them.
  if (!carriesAnyTag(r.id, f?.tagIds)) return false;
  // The settled mark (#101): the Hilang tab sends LOST + UNSETTLED.
  if (!settledMatches(r.id, f?.settled)) return false;

  if (f?.fromUnix || f?.toUnix) {
    const at = dateOf(r, field);
    if (at === 0n) return false;
    if ((f.fromUnix && at < f.fromUnix) || (f.toUnix && at > f.toUnix)) return false;
  }

  return (
    !q ||
    r.id.toString() === idQuery ||
    r.receipt.toLowerCase().includes(q) ||
    r.invoiceRefId.toLowerCase().includes(q) ||
    r.items.some((l) => l.productCode.toLowerCase().includes(q) || l.name.toLowerCase().includes(q))
  );
}

// One pile of the selling statistics, as restock_selling_stat.go sums it: the pieces ORDERED (never received), the
// different products, the goods, the freight, the courier's charge (outside the value) and goods + freight.
function pileOfRestocks(status: S, restocks: RestockFixture[]) {
  const lines = restocks.flatMap((r) => r.items);
  const goods = lines.reduce((sum, l) => sum + l.total, 0);
  const shipping = restocks.reduce((sum, r) => sum + r.shipmentCost, 0);

  return {
    status,
    restockCount: BigInt(restocks.length),
    unitCount: lines.reduce((sum, l) => sum + l.count, 0n),
    productCount: BigInt(new Set(lines.map((l) => l.productId.toString())).size),
    goodsValue: goods,
    shipmentCost: shipping,
    courierCharge: restocks.reduce((sum, r) => sum + r.warehouseAdditionalCost, 0),
    value: goods + shipping,
  };
}

/**
 * For a story: restock `id` was paid from account `accountId` — 0 is one raised before naming its account was required.
 * Reset with the stub, per story.
 */
export function restockPaidFromForStory(id: bigint, accountId: bigint) {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`no restock ${id} in the stub`);
  row.financeAccountId = accountId;
}

/**
 * For a story: restock `id` READ AS A CREATED BATCH (the-selling-owner-creates-a-batch) — kind CREATE_BATCH, no paying
 * account, no resi, label photo, courier, shipping or Order ID, each line at its unit price (total ÷ count). On the stub's
 * live table only — never a shared fixture row — so the next story's reset (resetRestockStub) puts it back. Used by the
 * restock lists' and the form's stories (#561 parts A and B).
 */
export function restockAsCreatedBatchForStory(id: bigint) {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`no restock ${id} in the stub`);
  Object.assign(row, {
    kind: RestockKind.CREATE_BATCH,
    financeAccountId: 0n,
    receipt: "",
    receiptFile: "",
    shipmentId: 0n,
    shipmentCost: 0,
    invoiceRefId: "",
  });
  for (const l of row.items) l.priceUnit = l.count > 0n ? l.total / Number(l.count) : 0;
}

/**
 * For a story: `units` of team `teamId`'s product `productId` lost in warehouse `warehouseId` and not claimed back — what
 * CreatedBatchOpenLosses answers (point 7). Emptied by resetRestockStub.
 */
export function openLossForStory(teamId: bigint, warehouseId: bigint, productId: bigint, units: number) {
  openLosses.push({ teamId, warehouseId, productId, units: BigInt(units) });
}

// WHO MAY CREATE, EDIT OR CANCEL A CREATED BATCH — the selling Owner and up (mayCreateBatch, restock_create_batch.go): the
// selling Admin and CS, a warehouse role and anyone else read PermissionDenied create_batch_owner_only.
const CREATES_BATCH: Role[] = [Role.SELLING_OWNER, Role.ROOT, Role.ADMINISTRATOR];
function refuseUnlessCreatesBatch() {
  if (CREATES_BATCH.includes(sessionScenario.role)) return;
  throw inventoryRefusal(
    "only the selling team's Owner (or Root, or the Administrator) creates, edits or cancels a created batch",
    Code.PermissionDenied,
    { case: "createBatchOwnerOnly", value: {} },
  );
}

const isCreated = (r: RestockFixture) => r.kind === RestockKind.CREATE_BATCH;

export const restockRequestService: Partial<ServiceImpl<typeof RestockRequestService>> = {
  restockRequestCreate(req) {
    // Which write a save called (restockWriteScenario.ts) — the team, the kind, the account, each line's product, count and
    // unit price, and the note, as sent. A story calls with a plain object, so an absent kind reads as a restock.
    const kind = req.kind ?? RestockKind.UNSPECIFIED;
    restockWriteScenario.writes.push({
      rpc: "RestockRequestCreate",
      teamId: req.teamId,
      kind,
      financeAccountId: req.financeAccountId,
      items: req.items.map((it) => ({ productId: it.productId, count: it.count, priceUnit: it.priceUnit ?? 0 })),
      note: req.note,
    });
    if (req.items.length === 0) throw invalid("items: at least one line is required");
    // A CREATED BATCH (restock_create_batch.go): no account and no parcel (the proto's rules), the Owner and up only.
    const created = kind === RestockKind.CREATE_BATCH;
    if (created) {
      if (req.financeAccountId !== 0n) throw invalid("finance_account_id: a created batch names no paying account");
      if (req.receipt || req.receiptFile || req.shipmentId !== 0n || req.shipmentCost !== 0 || req.invoiceRefId) {
        throw invalid("a created batch has no resi, label photo, courier, shipping or Order ID");
      }
      refuseUnlessCreatesBatch();
    } else if (req.financeAccountId === 0n) {
      throw invalid("finance_account_id: value is required");
    }
    onceEach(req.items);
    if (!created) {
      refuseAccount(req.teamId, req.financeAccountId);
      refuseHeldReferences(req.teamId, 0n, req.receipt, req.invoiceRefId);
    }

    const id = rows.reduce((max, r) => (r.id > max ? r.id : max), 0n) + 1n;
    const at = now();
    const r: RestockFixture = {
      id,
      requestingTeamId: req.teamId,
      warehouseId: req.warehouseId,
      // A created batch is created straight at arrived (point 1: straight to Terima), by its Owner, at that moment.
      status: created ? S.ARRIVED : S.ONGOING,
      createdAtUnix: at,
      items: [],
      receipt: req.receipt,
      receiptFile: req.receiptFile,
      shipmentId: req.shipmentId,
      invoiceRefId: req.invoiceRefId,
      financeAccountId: req.financeAccountId,
      shipmentCost: req.shipmentCost,
      warehouseAdditionalCost: 0,
      warehouseAdditionalCostNote: "",
      transactionId: 0n,
      createdByUserId: SELF_ID,
      arrivedByUserId: created ? SELF_ID : 0n,
      acceptedByUserId: 0n,
      lostByUserId: 0n,
      cancelledByUserId: 0n,
      arrivedAtUnix: created ? at : 0n,
      acceptedAtUnix: 0n,
      lostAtUnix: 0n,
      cancelledAtUnix: 0n,
      logs: [],
      ...(created ? { kind } : {}),
    };
    r.items = created ? pricedLines(newLines(r, req.items, 0), req.items) : newLines(r, req.items, 0);
    appendLog(r, S.UNSPECIFIED, created ? S.ARRIVED : S.ONGOING, "created");
    rows.push(r);
    // A note at the raise is the timeline's first, trimmed (restock_request_create.go); a blank one adds none.
    const first = req.note.trim();
    if (first !== "") addNote(r.id, RestockNoteSide.SELLING, first, SELF_ID, false);

    return { request: toWire(r, true, req.teamId) };
  },

  // The form's warning (a-reference-in-use-stops-the-restock-form, 🔄 2026-12-09): another team's restock holds the resi.
  restockReceiptHeldByOtherTeam(req) {
    return { held: receiptHeldByOtherTeam(req.teamId, req.receipt) };
  },

  // *BUAT BATCH*'S OPEN-LOSS NOTICE (restock_create_batch.go CreatedBatchOpenLosses): the asking team's open losses of the
  // products asked, in the warehouse asked — only those with any; the selling Owner and up (its request_policy). Every
  // ask is recorded (createdBatchOpenLossScenario).
  createdBatchOpenLosses(req) {
    createdBatchOpenLossScenario.asks.push({ teamId: req.teamId, warehouseId: req.warehouseId, productIds: [...req.productIds] });
    if (!CREATES_BATCH.includes(sessionScenario.role)) throw new ConnectError("permission denied", Code.PermissionDenied);
    const units = new Map<string, bigint>();
    for (const l of openLosses) {
      if (l.teamId !== req.teamId || l.warehouseId !== req.warehouseId || !req.productIds.includes(l.productId)) continue;
      const k = l.productId.toString();
      units.set(k, (units.get(k) ?? 0n) + l.units);
    }

    return { losses: [...units.entries()].map(([productId, n]) => ({ productId: BigInt(productId), units: n })) };
  },

  restockRequestList(req) {
    restockResolutionScenario.listAsks.push({ status: req.filter?.status ?? S.UNSPECIFIED, settled: req.filter?.settled ?? 0 });
    const matched = rows
      .filter((r) => inListScope(r, req.teamId, req.filter))
      .sort((a, b) => (a.id > b.id ? -1 : 1));

    const { rows: page, pageInfo } = pageOf(matched, req.page);
    const mapData: Record<string, ReturnType<typeof toWire>> = {};
    for (const r of page) mapData[r.id.toString()] = toWire(r, false);

    const wantsRows =
      req.dataRequest.length === 0 || req.dataRequest.includes(RestockRequestListDataType.RESTOCK_REQUEST);

    return {
      items: wantsRows ? [{ d: { case: "restockRequest" as const, value: { mapData } } }] : [],
      ids: page.map((r) => r.id),
      pageInfo,
    };
  },

  restockActorList(req) {
    const role = req.filter?.role ?? RestockActorRole.UNSPECIFIED;
    const last = new Map<string, bigint>();

    for (const r of rows) {
      if (r.requestingTeamId !== req.teamId && r.warehouseId !== req.teamId) continue;
      const [who, at] =
        role === RestockActorRole.ACCEPTED ? [r.acceptedByUserId, r.acceptedAtUnix] : [r.createdByUserId, r.createdAtUnix];
      if (who === 0n) continue;
      const key = who.toString();
      if (!last.has(key) || (last.get(key) ?? 0n) < at) last.set(key, at);
    }

    const ids = [...last.entries()].sort((a, b) => (a[1] > b[1] ? -1 : 1)).map(([id]) => BigInt(id));
    const { rows: page, pageInfo } = pageOf(ids, req.page);
    const mapData: Record<string, { userId: bigint; lastAtUnix: bigint }> = {};
    for (const id of page) mapData[id.toString()] = { userId: id, lastAtUnix: last.get(id.toString()) ?? 0n };

    return { items: [{ d: { case: "actor" as const, value: { mapData } } }], ids: page, pageInfo };
  },

  restockRequestDetail(req) {
    return { request: toWire(visible(req.teamId, req.requestId), true, req.teamId) };
  },

  // ── RESTOCK RESOLUTIONS (backlog #101) — the owning selling team's; restockResolutionScenario.ts plays the rules. ──
  restockResolutionCreate(req) {
    recordResolutionCall("RestockResolutionCreate", req);
    const r = raisedBy(req.teamId, req.restockId);
    // A created batch paid nobody: no refund, return or reshipping to record (restock_is_created_batch).
    if (isCreated(r)) {
      throw inventoryRefusal("a created batch takes no resolution", Code.FailedPrecondition, { case: "restockIsCreatedBatch", value: {} });
    }
    const { row, parcel } = recordResolution(r, {
      teamId: req.teamId,
      restockId: req.restockId,
      type: req.type,
      note: req.note,
      refundAmount: req.refundAmount,
      financeAccountId: req.financeAccountId,
      customShipmentId: req.customShipmentId,
      reshipping: req.reshipping,
      idempotencyKey: req.idempotencyKey,
    });

    return {
      resolution: { ...row, refundAmount: row.refundAmount, createdByIsOverride: false },
      customShipment: parcel ? inboundWire(parcel, req.teamId) : undefined,
    };
  },

  restockRequestSettle(req) {
    recordResolutionCall("RestockRequestSettle", req);
    const r = raisedBy(req.teamId, req.requestId);
    settleRestock(r);
    // The app takes *Barang kurang* / *Barang rusak* off in the same step.
    takeProblemTagsOff(r.id);

    return { request: toWire(r, true, req.teamId) };
  },

  // KOREKSI JUMLAH TERIMA (restock_received_count_correct.go): the RECEIVING warehouse only (another's reads NotFound),
  // an accepted restock only, then the shared rules (receivedCountScenario.ts). The line's count becomes the real one;
  // the door's own problem rows never change — the correction's units are `missing_by_correction`.
  restockReceivedCountCorrect(req) {
    const r = comingTo(req.teamId, req.requestId);
    correctRestock(r, req);

    return { request: toWire(r, true, req.teamId) };
  },

  restockRequestUpdate(req) {
    // Which write a save called (restockWriteScenario.ts) — the edit form's, the whole restock.
    restockWriteScenario.writes.push({ rpc: "RestockRequestUpdate", teamId: req.teamId, requestId: req.requestId });
    const r = raisedBy(req.teamId, req.requestId);
    // A CREATED BATCH (restock_create_batch.go createdBatchEdit): the Owner and up, while arrived — then its lines only,
    // each at its typed unit price.
    const created = isCreated(r);
    if (created) {
      refuseUnlessCreatesBatch();
      if (r.status !== S.ARRIVED) {
        throw inventoryRefusal("a created batch changes only until Terima", Code.FailedPrecondition, {
          case: "createdBatchNotOpen",
          value: { restockStatus: r.status },
        });
      }
    }
    onceEach(req.items);

    if (r.status === S.ONGOING) {
      // Only a CHANGED account is judged — an unchanged one is the restock keeping what it holds.
      if (req.financeAccountId !== r.financeAccountId) refuseAccount(req.teamId, req.financeAccountId);
      refuseHeldReferences(req.teamId, r.id, req.receipt, req.invoiceRefId);
      const changes = editChanges(r, req);
      r.warehouseId = req.warehouseId;
      r.receipt = req.receipt;
      r.receiptFile = req.receiptFile;
      r.shipmentId = req.shipmentId;
      r.invoiceRefId = req.invoiceRefId;
      r.financeAccountId = req.financeAccountId;
      r.shipmentCost = req.shipmentCost;
      r.items = newLines(r, req.items, r.items.length + 10);
      appendLog(r, S.ONGOING, S.ONGOING, "edited", changes);

      return { request: toWire(r, true, req.teamId) };
    }

    if (r.status !== S.ARRIVED) throw inventoryRefusal("restock request is not ongoing", Code.FailedPrecondition, { case: "restockNotOngoing", value: {} });

    // ARRIVED: the parcel and its payment are closed; only the lines move.
    const headerChanged =
      req.warehouseId !== r.warehouseId ||
      req.receipt !== r.receipt ||
      req.receiptFile !== r.receiptFile ||
      req.shipmentId !== r.shipmentId ||
      req.invoiceRefId !== r.invoiceRefId ||
      req.financeAccountId !== r.financeAccountId ||
      req.shipmentCost !== r.shipmentCost;
    if (headerChanged) {
      throw inventoryRefusal("the box has arrived — only its lines can change", Code.FailedPrecondition, { case: "restockArrivedLinesOnly", value: {} });
    }

    const changes = editChanges(r, req);
    const next: LineFixture[] = [];

    for (const existing of r.items) {
      const incoming = req.items.find((it) => it.productId === existing.productId);
      if (!incoming) {
        throw inventoryRefusal("the box has arrived — a line can be added, not removed", Code.FailedPrecondition, { case: "restockLineRemoved", value: {} });
      }
      if (incoming.supplierId !== existing.supplierId || incoming.supplierChannelId !== existing.supplierChannelId) {
        throw inventoryRefusal("the box has arrived — a stored line keeps its supplier and store", Code.FailedPrecondition, {
          case: "restockArrivedSupplierLocked",
          value: {},
        });
      }
      if (created) {
        const priceUnit = incoming.priceUnit ?? 0;
        next.push({ ...existing, count: incoming.count, priceUnit, total: priceUnit * Number(incoming.count), note: incoming.note });
        continue;
      }
      next.push({ ...existing, count: incoming.count, total: incoming.total, note: incoming.note });
    }

    const added = req.items.filter((it) => !r.items.some((l) => l.productId === it.productId));
    for (const it of added) {
      if (it.note.trim() === "") throw invalid("a line added after the box arrived needs a note");
    }

    const fresh = newLines(r, added, r.items.length + 20);
    r.items = [...next, ...(created ? pricedLines(fresh, added) : fresh)];
    appendLog(r, S.ARRIVED, S.ARRIVED, "edited", changes);

    return { request: toWire(r, true, req.teamId) };
  },

  // A RESTOCK'S NOTES, ONE TIMELINE (restock_request_note_list.go): whoever reads the restock — its raising team or its
  // receiving warehouse (another team reads NotFound) — newest first, a page at a time.
  restockRequestNoteList(req) {
    const r = visible(req.teamId, req.requestId);
    const { rows: page, pageInfo } = pageOf(restockNotesOf(r.id), req.page);

    return { notes: page.map((n) => ({ ...n })), pageInfo };
  },

  // ONE NOTE ADDED (restock_request_note_add.go): its side from which of the restock's two teams the call is scoped to,
  // trimmed, an empty or blank one refused, any status; nothing else of the restock moves and no trail row is written.
  restockRequestNoteAdd(req) {
    // Which write the add called, with what it sent (restockWriteScenario.ts).
    restockWriteScenario.writes.push({ rpc: "RestockRequestNoteAdd", teamId: req.teamId, requestId: req.requestId, note: req.note });
    if (noteAddRefusal !== null) {
      const message = noteAddRefusal;
      noteAddRefusal = null;
      throw precondition(message);
    }
    const note = req.note.trim();
    if (note === "") throw inventoryRefusal("the note is empty", Code.InvalidArgument, { case: "restockNoteEmpty", value: {} });
    if ([...req.note].length > 1000) throw invalid("note: value length must be at most 1000 characters");
    const r = visible(req.teamId, req.requestId);
    const side = r.requestingTeamId === req.teamId ? RestockNoteSide.SELLING : RestockNoteSide.WAREHOUSE;

    return { note: { ...addNote(r.id, side, note, SELF_ID, false) } };
  },

  // ── THE TAGS (#87) — restockTagScenario.ts plays the rules; a restock is tagged from EITHER side (visible). ──
  // A READ — the admin team's monitor reaches it too, as every restock read.
  restockTagList(req) {
    return listTags(req.q, req.page);
  },
  restockTagManageList(req) {
    refuseUnlessRole(true);
    return manageTags(req.q, req.page);
  },
  restockTagCreate(req) {
    refuseUnlessRole(false);
    return createTag(req.name, RestockTagType.CUSTOM);
  },
  restockTagSystemCreate(req) {
    refuseUnlessRole(true);
    return createTag(req.name, RestockTagType.SYSTEM);
  },
  restockTagRename(req) {
    refuseUnlessRole(true);
    return renameTag(req.tagId, req.name);
  },
  restockTagDelete(req) {
    refuseUnlessRole(true);
    return deleteTag(req.tagId);
  },
  restockRequestTagAdd(req) {
    refuseUnlessRole(false);
    visible(req.teamId, req.requestId);
    return setTag(req.teamId, req.requestId, req.tagId, false, true);
  },
  restockRequestTagRemove(req) {
    refuseUnlessRole(false);
    visible(req.teamId, req.requestId);
    return setTag(req.teamId, req.requestId, req.tagId, false, false);
  },
  restockRequestSystemTagAdd(req) {
    refuseUnlessRole(true);
    visible(req.teamId, req.requestId);
    return setTag(req.teamId, req.requestId, req.tagId, true, true);
  },
  restockRequestSystemTagRemove(req) {
    refuseUnlessRole(true);
    visible(req.teamId, req.requestId);
    return setTag(req.teamId, req.requestId, req.tagId, true, false);
  },

  restockRequestArrive(req) {
    const r = comingTo(req.teamId, req.requestId);
    if (r.status !== S.ONGOING && r.status !== S.LOST) {
      throw inventoryRefusal("only a restock on its way, or given up as lost, can be set arrived", Code.FailedPrecondition, {
        case: "restockNotArrivable",
        value: {},
      });
    }
    // THE COURIER'S CHARGE NOTED AT THE DOOR, as the server keeps it (the-courier-charge-is-noted-at-tiba-and-final-at-terima):
    // Terima's rules — its note optional (the-couriers-charge-note-is-optional), the slip only with a charge. A story may
    // call the stub with a plain object, so an absent field reads as none.
    const charge = req.warehouseAdditionalCost ?? 0;
    const note = req.warehouseAdditionalCostNote ?? "";

    const from = r.status;
    r.status = S.ARRIVED;
    r.arrivedByUserId = SELF_ID;
    r.arrivedAtUnix = now();
    r.warehouseAdditionalCost = charge;
    r.warehouseAdditionalCostNote = note;
    r.warehouseAdditionalCostFile = charge > 0 ? (req.warehouseAdditionalCostFile ?? "") : "";
    appendLog(r, from, S.ARRIVED, from === S.LOST ? "set arrived — it turned up after all" : "set arrived");

    return { request: toWire(r, true, req.teamId) };
  },

  restockRequestAccept(req) {
    const r = comingTo(req.teamId, req.requestId);
    if (r.status !== S.ONGOING && r.status !== S.ARRIVED) {
      throw inventoryRefusal("restock request can only be accepted while ongoing or arrived", Code.FailedPrecondition, { case: "restockNotAcceptable", value: {} });
    }
    // What the courier's charge was for is optional (the-couriers-charge-note-is-optional) — never refused.
    // A CREATED BATCH came by no courier (restock_request_accept.go): a charge above 0 is refused before anything moves.
    if (isCreated(r) && (req.warehouseAdditionalCost ?? 0) > 0) {
      throw inventoryRefusal("a created batch came by no courier — it has no courier's charge", Code.InvalidArgument, {
        case: "createdBatchNoCourier",
        value: {},
      });
    }

    const counted = new Map(req.lines.map((l) => [l.itemId.toString(), l]));
    if (counted.size !== req.lines.length || counted.size !== r.items.length) {
      throw inventoryRefusal("every line of the request must be counted exactly once", Code.InvalidArgument, { case: "restockCountIncomplete", value: {} });
    }

    for (const l of r.items) {
      const c = counted.get(l.id.toString());
      if (!c) throw inventoryRefusal("every line of the request must be counted exactly once", Code.InvalidArgument, { case: "restockCountIncomplete", value: {} });
      if (c.receivedCount > l.count) throw inventoryRefusal("more arrived than ordered — ask the selling team to add them", Code.InvalidArgument, { case: "restockOverCount", value: {} });
      if (c.brokenCount > c.receivedCount) throw inventoryRefusal("broken cannot be more than received", Code.InvalidArgument, { case: "restockBrokenOverReceived", value: {} });

      const good = c.receivedCount - c.brokenCount;
      const placed = c.placements.reduce((s, p) => s + p.quantity, 0n);
      if (good > 0n && c.placements.length === 0) throw inventoryRefusal("a line with good units must say which placement they went to", Code.InvalidArgument, { case: "restockLineNoPlace", value: {} });
      // The expiry read off the box: a Jakarta day or nothing (the proto's pattern, then the handler's calendar check).
      // A story may call the stub with a plain object (no proto defaults), so an absent expiry is undefined as well as "".
      if (c.expiresOn && !isCalendarDay(c.expiresOn)) throw inventoryRefusal("the expiry is not a day on the calendar", Code.InvalidArgument, { case: "restockExpiryInvalid", value: { expiry: c.expiresOn } });
      if (placed !== good) throw inventoryRefusal("the placements must add up to the good units", Code.InvalidArgument, { case: "restockPlacementMismatch", value: {} });
      for (const p of c.placements) {
        if (!racks.some((rack) => rack.id === p.placementId && rack.warehouseId === r.warehouseId)) {
          throw inventoryRefusal("rack not found", Code.NotFound, { case: "rackNotFound", value: {} });
        }
      }
    }

    let broken = 0n;
    let missing = 0n;

    restockAcceptScenario.expiries.push(Object.fromEntries(req.lines.map((l) => [l.itemId.toString(), l.expiresOn])));
    // The door's photos as SENT — a story may call the stub with a plain object, so an absent one is "" too.
    restockAcceptScenario.photos.push({
      broken: Object.fromEntries(req.lines.map((l) => [l.itemId.toString(), l.brokenPhotoFile ?? ""])),
      slip: req.warehouseAdditionalCostFile ?? "",
    });

    for (const l of r.items) {
      const c = counted.get(l.id.toString())!;
      l.receivedCount = c.receivedCount;
      l.placements = c.placements.map((p) => ({ placementId: p.placementId, quantity: p.quantity }));
      l.problems = [];
      if (c.brokenCount > 0n) {
        // The broken units' photo is kept on their row (a-broken-product-carries-a-photo); a line with none has no row.
        l.problems.push({
          type: RestockProblemType.BROKEN,
          count: c.brokenCount,
          note: c.brokenNote,
          photoFile: c.brokenPhotoFile ?? "",
        });
        broken += c.brokenCount;
      }
      const short = l.count - c.receivedCount;
      if (short > 0n) {
        l.problems.push({ type: RestockProblemType.MISSING, count: short, note: c.missingNote });
        missing += short;
      }
    }

    const from = r.status;
    r.status = S.ACCEPTED;
    // The app's problem tags, in the same step (a-restock-problem-is-a-system-tag).
    putProblemTags(r.id, missing > 0n, broken > 0n);
    r.acceptedByUserId = SELF_ID;
    r.acceptedAtUnix = now();
    if (r.arrivedAtUnix === 0n) {
      r.arrivedAtUnix = r.acceptedAtUnix;
      r.arrivedByUserId = SELF_ID;
    }
    r.warehouseAdditionalCost = req.warehouseAdditionalCost;
    r.warehouseAdditionalCostNote = req.warehouseAdditionalCostNote;
    // The slip goes with the charge, or not at all (the-courier-slip-has-an-optional-photo) — as the server.
    r.warehouseAdditionalCostFile = req.warehouseAdditionalCost > 0 ? (req.warehouseAdditionalCostFile ?? "") : "";
    r.transactionId = 9000n + r.id;

    const parts = [`${broken} broken, ${missing} missing`];
    if (req.warehouseAdditionalCost > 0) parts.push(`courier's charge ${rupiah(req.warehouseAdditionalCost)}`);
    appendLog(r, from, S.ACCEPTED, `accepted — ${parts.join("; ")}`);

    return { request: toWire(r, true, req.teamId) };
  },

  restockRequestMarkLost(req) {
    const r = raisedBy(req.teamId, req.requestId);
    if (r.status !== S.ONGOING) throw inventoryRefusal("restock request is not ongoing", Code.FailedPrecondition, { case: "restockNotOngoing", value: {} });

    r.status = S.LOST;
    r.lostByUserId = SELF_ID;
    r.lostAtUnix = now();
    appendLog(r, S.ONGOING, S.LOST, req.description || "marked lost");

    return { request: toWire(r, true, req.teamId) };
  },

  restockRequestCancel(req) {
    restockWriteScenario.cancels.push({ teamId: req.teamId, requestId: req.requestId, moneyReturned: req.moneyReturned });
    const r = raisedBy(req.teamId, req.requestId);
    // A CREATED BATCH cancels while arrived — a restock only while ongoing — by the Owner and up; no money moved, so the
    // trail says none and `money_returned` is ignored.
    if (isCreated(r)) {
      refuseUnlessCreatesBatch();
      if (r.status !== S.ARRIVED) {
        throw inventoryRefusal("a created batch changes only until Terima", Code.FailedPrecondition, {
          case: "createdBatchNotOpen",
          value: { restockStatus: r.status },
        });
      }
      r.status = S.CANCELLED;
      r.cancelledByUserId = SELF_ID;
      r.cancelledAtUnix = now();
      appendLog(r, S.ARRIVED, S.CANCELLED, "cancelled");

      return { request: toWire(r, true, req.teamId) };
    }
    if (r.status !== S.ONGOING) throw inventoryRefusal("restock request is not ongoing", Code.FailedPrecondition, { case: "restockNotOngoing", value: {} });

    r.status = S.CANCELLED;
    r.cancelledByUserId = SELF_ID;
    r.cancelledAtUnix = now();
    appendLog(r, S.ONGOING, S.CANCELLED, req.moneyReturned ? "cancelled — money returned" : "cancelled — money not returned");

    return { request: toWire(r, true, req.teamId) };
  },

  restockRequestLabels(req) {
    const r = comingTo(req.teamId, req.requestId);
    if (r.status !== S.ACCEPTED) throw inventoryRefusal("restock request is not accepted", Code.FailedPrecondition, { case: "restockNotAccepted", value: {} });

    return { restockId: r.id, ...labelSetOf(r) };
  },

  // CETAK LABEL'S ONE READ (the-labels-mark-their-one-by-one-read) — as the server: each slice keeps its one-restock read's
  // scope (RESTOCK_REQUEST is Detail's, LABELS is Labels': going to the warehouse, accepted); an id outside it, or
  // unknown, is absent. Every call's ids are recorded for the stories (restockReadScenario.byIdsCalls).
  restockRequestByIds(req) {
    const ids = req.filter?.ids ?? [];
    restockReadScenario.byIdsCalls.push([...ids]);
    const types = req.dataRequest.length > 0 ? req.dataRequest : [RestockRequestByIdsDataType.RESTOCK_REQUEST];
    const items: Record<string, { items: { d: { case: "restockRequest" | "labels"; value: unknown } }[] }> = {};
    const add = (id: bigint, d: { case: "restockRequest" | "labels"; value: unknown }) => {
      (items[id.toString()] ??= { items: [] }).items.push({ d });
    };

    for (const id of ids) {
      const r = rows.find((x) => x.id === id);
      if (!r) continue;

      const raisedOrComing = r.requestingTeamId === req.teamId || r.warehouseId === req.teamId;
      if (types.includes(RestockRequestByIdsDataType.RESTOCK_REQUEST) && raisedOrComing) {
        // As restock_request_by_ids.go builds it: the lines alone — no door rows and no correction units (the labels read
        // neither).
        const row = toWire(r, false, req.teamId);
        add(id, {
          case: "restockRequest",
          value: { ...row, items: row.items.map((l) => ({ ...l, problems: [], missingByCorrection: 0n })) },
        });
      }
      if (types.includes(RestockRequestByIdsDataType.LABELS) && r.warehouseId === req.teamId && r.status === S.ACCEPTED) {
        add(id, { case: "labels", value: labelSetOf(r) });
      }
    }

    return { items } as never;
  },

  // the-restocks-warehouse-opens-its-label-photo — the server's rules: the restock must be going to the calling warehouse
  // (another's reads NotFound, as an unknown id), and one with no photo is FailedPrecondition. The URL names the route
  // so a story can tell this link from the owner's GetDownloadUrl one.
  // THE DOOR'S PHOTOS (the-detail-pages-show-the-broken-photo, the-detail-pages-show-the-slip-and-the-broken-rack) — as the
  // server: either side of the restock (Detail's scope; another team reads NotFound), the slip and each photographed
  // broken line in product order, links that are drawings named by their document (doorPhotoScenario.ts). Every read is
  // recorded.
  restockDoorPhotos(req) {
    doorPhotoScenario.calls.push({ teamId: req.teamId, requestId: req.requestId });
    const r = visible(req.teamId, req.requestId);
    const broken = r.items
      .flatMap((l) =>
        l.problems
          .filter((p) => p.type === RestockProblemType.BROKEN && (p.photoFile ?? "") !== "")
          .map((p) => ({ productId: l.productId, url: brokenPhotoLink(p.photoFile!) })),
      )
      .sort((a, b) => (a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0));
    const slip = r.warehouseAdditionalCostFile ?? "";
    const any = slip !== "" || broken.length > 0;

    return {
      courierSlipUrl: slip ? slipPhotoLink(slip) : "",
      broken,
      expiresAtUnix: any ? BigInt(Math.floor(Date.now() / 1000) + 900) : 0n,
    };
  },

  restockReceiptPhoto(req) {
    const r = comingTo(req.teamId, req.requestId);
    if (!r.receiptFile) throw inventoryRefusal("this restock has no label photo", Code.FailedPrecondition, { case: "restockNoLabelPhoto", value: {} });

    return {
      url: `https://example.invalid/restock-photo/${r.receiptFile}`,
      expiresAtUnix: BigInt(Math.floor(Date.now() / 1000) + 900),
    };
  },

  // THE COD THE WAREHOUSE PAID (the-warehouse-sees-the-cod-it-paid) — as the server: restocks going to it, accepted in the
  // window (both ends in), that carried a courier's charge; the charges summed. Every window asked is recorded.
  restockCodPaidStat(req) {
    restockReadScenario.codWindows.push({ teamId: req.teamId, fromUnix: req.fromUnix, toUnix: req.toUnix });
    const paid = rows.filter(
      (r) =>
        r.warehouseId === req.teamId &&
        r.status === S.ACCEPTED &&
        r.acceptedAtUnix >= req.fromUnix &&
        r.acceptedAtUnix <= req.toUnix &&
        r.warehouseAdditionalCost > 0,
    );

    return {
      restockCount: BigInt(paid.length),
      amount: paid.reduce((sum, r) => sum + r.warehouseAdditionalCost, 0),
    };
  },

  // THE SELLING RESTOCK LIST AS A FILE (restock_request_export.go): the list's own predicate, the tab included, the
  // restocks the team RAISED, newest first — a count, then (once a story's hold is released) the link. The link is an
  // empty data: URL, so the download a story triggers goes nowhere. What was asked is recorded.
  restockRequestExport: async function* (req) {
    const raised = rows
      .filter((r) => r.requestingTeamId === req.teamId && inListScope(r, req.teamId, req.filter))
      .sort((a, b) => (a.id > b.id ? -1 : 1));
    const total = BigInt(raised.length);

    restockExportScenario.calls.push({ teamId: req.teamId, filter: req.filter, rows: raised.length });

    yield { message: "exporting restocks", done: 0n, total };
    if (restockExportScenario.hold) await restockExportScenario.hold;
    yield {
      message: "the file is ready",
      done: total,
      total,
      downloadUrl: "data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,",
      filename: "restok.xlsx",
    };
  },

  // THE SELLING RESTOCK LIST'S STATISTICS (restock_selling_stat.go): the list's own predicate with its status cleared, the
  // restocks the team RAISED only — a pile per status that has any, the total over every status (its products counted
  // together), and a row per status × paying account (0 included). Every filter asked is recorded.
  restockSellingStat(req) {
    restockReadScenario.sellingStatCalls.push({ teamId: req.teamId, filter: req.filter });
    const filter = req.filter ? { ...req.filter, status: S.UNSPECIFIED } : undefined;
    const raised = rows.filter((r) => r.requestingTeamId === req.teamId && inListScope(r, req.teamId, filter));
    const statuses = [S.ONGOING, S.ARRIVED, S.ACCEPTED, S.LOST, S.CANCELLED];

    const byAccount = [];
    for (const status of statuses) {
      const accounts = new Map<string, RestockFixture[]>();
      for (const r of raised.filter((x) => x.status === status)) {
        const key = r.financeAccountId.toString();
        accounts.set(key, [...(accounts.get(key) ?? []), r]);
      }
      for (const [id, paid] of accounts) {
        byAccount.push({
          status,
          financeAccountId: BigInt(id),
          restockCount: BigInt(paid.length),
          value: pileOfRestocks(status, paid).value,
        });
      }
    }

    return {
      total: pileOfRestocks(S.UNSPECIFIED, raised),
      byStatus: statuses
        .map((status) => pileOfRestocks(status, raised.filter((r) => r.status === status)))
        .filter((p) => p.restockCount > 0n),
      byAccount,
    };
  },

  restockInboundStat(req) {
    const waiting = rows.filter(
      (r) =>
        r.warehouseId === req.teamId &&
        (r.status === S.ONGOING || r.status === S.ARRIVED) &&
        (!req.filter?.requestingTeamId || r.requestingTeamId === req.filter.requestingTeamId),
    );
    const lines = waiting.flatMap((r) => r.items);

    return {
      preview: {
        restockCount: BigInt(waiting.length),
        productCount: BigInt(new Set(lines.map((l) => l.productId.toString())).size),
        unitCount: lines.reduce((s, l) => s + l.count, 0n),
        amount: lines.reduce((s, l) => s + l.total, 0),
        oldestPendingUnix: waiting.reduce((min, r) => (min === 0n || r.createdAtUnix < min ? r.createdAtUnix : min), 0n),
      },
    };
  },
};
