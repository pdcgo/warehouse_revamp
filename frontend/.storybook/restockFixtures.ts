// The restocks Storybook serves — one per status, and the cases each decision is worth seeing on
// (docs/business/inventory/restock_decision.md). Toko Melati (12) restocks into Gudang Pusat (11); Toko Kenanga (13)
// sends one too, so the warehouse's inbound list has two senders.
//
// Every id is APPENDED, never reordered — stories reach for these by id through `restockFixture(id)`.

import {
  RestockKind,
  RestockLogChangeField,
  RestockNoteSide,
  RestockProblemType,
  RestockRequestStatus,
} from "../src/gen/warehouse/inventory/v1/restock_request_pb";
import { daysAgo } from "./fixtures";

const ONGOING = RestockRequestStatus.ONGOING;
const ARRIVED = RestockRequestStatus.ARRIVED;
const ACCEPTED = RestockRequestStatus.ACCEPTED;
const LOST = RestockRequestStatus.LOST;
const CANCELLED = RestockRequestStatus.CANCELLED;
const NONE = RestockRequestStatus.UNSPECIFIED;

export interface LineFixture {
  id: bigint;
  productId: bigint;
  productCode: string;
  name: string;
  count: bigint;
  total: number;
  supplierId: bigint;
  supplierChannelId: bigint;
  note: string;
  /**
   * A CREATED BATCH's line: its unit price as typed (`price_unit`, stored as typed; `total` = price × count). Absent on a
   * restock's line, whose wire unit price is total ÷ count.
   */
  priceUnit?: number;
  // Filled by the accept.
  receivedCount: bigint;
  /** `photoFile` — the broken units' photo the warehouse kept at Terima (a document id; absent or "" = none). */
  problems: { type: RestockProblemType; count: bigint; note: string; photoFile?: string }[];
  placements: { placementId: bigint; quantity: bigint }[];
}

export interface LogFixture {
  id: bigint;
  fromStatus: RestockRequestStatus;
  toStatus: RestockRequestStatus;
  actorUserId: bigint;
  description: string;
  atUnix: bigint;
  /** Root or the System Administrator took this step from outside the team (`is_override`); absent reads false. */
  isOverride?: boolean;
  /**
   * WHAT AN EDIT CHANGED, as the server keeps it (restock_log_changes, edits-are-in-the-same-trail): each field before
   * and after. Absent on a status row — and on an edit written before the changes were kept, whose description is the
   * bare "edited".
   */
  changes?: ChangeFixture[];
}

/** One thing an edit changed — `RestockLogChange` on the wire. Values are text: a count, an amount, an id, words. */
export interface ChangeFixture {
  field: RestockLogChangeField;
  productId: bigint;
  productName: string;
  before: string;
  after: string;
}

export interface RestockFixture {
  id: bigint;
  requestingTeamId: bigint;
  warehouseId: bigint;
  status: RestockRequestStatus;
  createdAtUnix: bigint;
  items: LineFixture[];
  receipt: string;
  receiptFile: string;
  shipmentId: bigint;
  invoiceRefId: string;
  financeAccountId: bigint;
  shipmentCost: number;
  warehouseAdditionalCost: number;
  warehouseAdditionalCostNote: string;
  /** The courier's slip the warehouse kept at Terima with the charge (a document id; absent or "" = none). */
  warehouseAdditionalCostFile?: string;
  // A restock keeps no note of its own (backlog #218): its notes are its timeline — restockNoteFixtures below.
  transactionId: bigint;
  createdByUserId: bigint;
  arrivedByUserId: bigint;
  acceptedByUserId: bigint;
  lostByUserId: bigint;
  cancelledByUserId: bigint;
  arrivedAtUnix: bigint;
  acceptedAtUnix: bigint;
  lostAtUnix: bigint;
  cancelledAtUnix: bigint;
  logs: LogFixture[];
  /**
   * WHAT IT IS (`RestockRequest.kind`, the-selling-owner-creates-a-batch) — absent = a restock, so every fixture row reads
   * as one; CREATE_BATCH = a created batch (restockAsCreatedBatchForStory, or the stub's own create).
   */
  kind?: RestockKind;
}

function line(
  id: number,
  productId: bigint,
  productCode: string,
  name: string,
  count: number,
  total: number,
  supplier: { supplierId?: bigint; supplierChannelId?: bigint; note?: string } = {},
): LineFixture {
  return {
    id: BigInt(id),
    productId,
    productCode,
    name,
    count: BigInt(count),
    total,
    supplierId: supplier.supplierId ?? 0n,
    supplierChannelId: supplier.supplierChannelId ?? 0n,
    note: supplier.note ?? "",
    receivedCount: 0n,
    problems: [],
    placements: [],
  };
}

function restock(fields: Partial<RestockFixture> & Pick<RestockFixture, "id" | "status" | "items">): RestockFixture {
  const createdAtUnix = fields.createdAtUnix ?? daysAgo(3);
  const createdByUserId = fields.createdByUserId ?? 61n;

  return {
    requestingTeamId: 12n,
    warehouseId: 11n,
    createdAtUnix,
    receipt: "",
    receiptFile: "",
    shipmentId: 0n,
    invoiceRefId: "",
    financeAccountId: 1301n,
    shipmentCost: 0,
    warehouseAdditionalCost: 0,
    warehouseAdditionalCostNote: "",
    transactionId: 0n,
    createdByUserId,
    arrivedByUserId: 0n,
    acceptedByUserId: 0n,
    lostByUserId: 0n,
    cancelledByUserId: 0n,
    arrivedAtUnix: 0n,
    acceptedAtUnix: 0n,
    lostAtUnix: 0n,
    cancelledAtUnix: 0n,
    logs: [],
    ...fields,
  };
}

const log = (
  id: number,
  fromStatus: RestockRequestStatus,
  toStatus: RestockRequestStatus,
  actorUserId: bigint,
  description: string,
  ago: number,
): LogFixture => ({ id: BigInt(id), fromStatus, toStatus, actorUserId, description, atUnix: daysAgo(ago) });

export const restockFixtures: RestockFixture[] = [
  // ON ITS WAY — everything editable. One line from a Shopee store, one from a market stall with no store
  // (a-line-may-name-a-supplier-without-a-channel), one not yet connected to any supplier.
  restock({
    id: 501n,
    status: ONGOING,
    createdAtUnix: daysAgo(2),
    receipt: "JNE0123456789",
    shipmentId: 91n,
    invoiceRefId: "INV/2026/10/1001",
    shipmentCost: 20000,
    // Its note at the raise is the first on its timeline — restockNoteFixtures.
    items: [
      line(5011, 74n, "SKU-BERAS-5K", "Beras Pandan Wangi 5kg", 10, 650000, { supplierId: 31n, supplierChannelId: 311n }),
      line(5012, 71n, "SKU-KOPI-250", "Kopi Arabika 250g", 24, 960000, { supplierId: 33n }),
      line(5013, 72n, "SKU-TEH-100", "Teh Melati 100g", 30, 450000),
    ],
    logs: [log(1, NONE, ONGOING, 61n, "created", 2)],
  }),

  // AT THE DOOR — signed for, not yet counted. The box held 12 coffee against 10 ordered, so the
  // selling team edited the line and said why (extra-units-are-added-by-the-selling-teams-edit) — the edit is a row
  // in the same trail (edits-are-in-the-same-trail).
  restock({
    id: 502n,
    status: ARRIVED,
    createdAtUnix: daysAgo(4),
    receipt: "JNT9988776655",
    shipmentId: 92n,
    invoiceRefId: "INV/2026/10/0987",
    shipmentCost: 15000,
    arrivedByUserId: 62n,
    arrivedAtUnix: daysAgo(1),
    items: [
      line(5021, 71n, "SKU-KOPI-250", "Kopi Arabika 250g", 12, 400000, {
        supplierId: 32n,
        supplierChannelId: 321n,
        note: "extra stock — 2 bonus dari supplier",
      }),
      line(5022, 74n, "SKU-BERAS-5K", "Beras Pandan Wangi 5kg", 5, 325000, { supplierId: 32n, supplierChannelId: 321n }),
    ],
    logs: [
      log(1, NONE, ONGOING, 61n, "created", 4),
      log(2, ONGOING, ARRIVED, 62n, "set arrived", 1),
      // The edit's row as the server writes it now: the bare word, and under it what changed — the count, and the note
      // saying why (the total stays: the two were a bonus).
      {
        ...log(3, ARRIVED, ARRIVED, 61n, "edited", 1),
        changes: [
          { field: RestockLogChangeField.LINE_COUNT, productId: 71n, productName: "Kopi Arabika 250g", before: "10", after: "12" },
          {
            field: RestockLogChangeField.LINE_NOTE,
            productId: 71n,
            productName: "Kopi Arabika 250g",
            before: "",
            after: "extra stock — 2 bonus dari supplier",
          },
        ],
      },
    ],
  }),

  // COUNTED IN — 2 broken, 1 missing, the courier asked Rp 5.000 at the door. The total stays goods + shipping
  // (the-couriers-charge-stays-out-of-total); the broken and missing rows are priced by the system
  // (the-problem-price-is-filled-by-the-system), with the warehouse's notes on them (three-notes-one-writer-each).
  restock({
    id: 503n,
    status: ACCEPTED,
    createdAtUnix: daysAgo(9),
    receipt: "SCP5544332211",
    // A document id, as ReceiptUpload stores it — never a URL (the link is minted on click).
    receiptFile: "doc-restock-503-label",
    shipmentId: 93n,
    invoiceRefId: "INV/2026/09/0412",
    shipmentCost: 30000,
    warehouseAdditionalCost: 5000,
    warehouseAdditionalCostNote: "Ongkos bongkar di gudang",
    // The slip and the broken units' photo the warehouse kept at Terima — document ids, as the accept sends them; the
    // pages open them through RestockDoorPhotos (the-detail-pages-show-the-broken-photo).
    warehouseAdditionalCostFile: "doc-restock-503-slip",
    // Its note was written before its writer was kept (00050) — on its timeline with writer 0 (restockNoteFixtures).
    transactionId: 9001n,
    arrivedByUserId: 62n,
    acceptedByUserId: 62n,
    arrivedAtUnix: daysAgo(6),
    acceptedAtUnix: daysAgo(6),
    items: [
      {
        ...line(5031, 74n, "SKU-BERAS-5K", "Beras Pandan Wangi 5kg", 10, 650000, { supplierId: 31n, supplierChannelId: 312n }),
        receivedCount: 9n,
        problems: [
          { type: RestockProblemType.BROKEN, count: 2n, note: "Karung sobek", photoFile: "doc-restock-503-broken-74" },
          { type: RestockProblemType.MISSING, count: 1n, note: "" },
        ],
        placements: [
          { placementId: 41n, quantity: 5n },
          { placementId: 43n, quantity: 2n },
        ],
      },
      {
        ...line(5032, 72n, "SKU-TEH-100", "Teh Melati 100g", 20, 300000, { supplierId: 31n, supplierChannelId: 312n }),
        receivedCount: 20n,
        placements: [{ placementId: 42n, quantity: 20n }],
      },
    ],
    logs: [
      log(1, NONE, ONGOING, 61n, "created", 9),
      log(2, ONGOING, ARRIVED, 62n, "set arrived", 6),
      log(3, ARRIVED, ACCEPTED, 62n, "accepted — 2 broken, 1 missing; courier's charge Rp 5.000", 6),
    ],
  }),

  // GIVEN UP — the parcel never came (lost-is-set-only-before-the-box-arrives).
  restock({
    id: 504n,
    status: LOST,
    createdAtUnix: daysAgo(20),
    // A tracking number that runs long — the restock list cuts it and its tooltip says it whole.
    receipt: "JNE-CGK-20260911-0000111122-REG",
    shipmentId: 91n,
    invoiceRefId: "INV/2026/09/0200",
    shipmentCost: 18000,
    lostByUserId: 61n,
    lostAtUnix: daysAgo(5),
    items: [line(5041, 73n, "SKU-GULA-1K", "Gula Pasir 1kg", 40, 640000, { supplierId: 32n })],
    logs: [
      log(1, NONE, ONGOING, 61n, "created", 20),
      log(2, ONGOING, LOST, 61n, "Kurir tidak menemukan alamat, paket dikembalikan ke pengirim", 5),
    ],
  }),

  // CALLED OFF while still on its way (a-restock-is-cancelled-only-while-ongoing).
  restock({
    id: 505n,
    status: CANCELLED,
    createdAtUnix: daysAgo(15),
    invoiceRefId: "INV/2026/09/0301",
    cancelledByUserId: 61n,
    cancelledAtUnix: daysAgo(14),
    items: [line(5051, 71n, "SKU-KOPI-250", "Kopi Arabika 250g", 6, 240000)],
    logs: [
      log(1, NONE, ONGOING, 61n, "created", 15),
      log(2, ONGOING, CANCELLED, 61n, "cancelled — money returned", 14),
    ],
  }),

  // ANOTHER SENDER — Toko Kenanga's, on its way to the same warehouse.
  restock({
    id: 506n,
    status: ONGOING,
    requestingTeamId: 13n,
    createdAtUnix: daysAgo(1),
    receipt: "SCP7777888899",
    shipmentId: 93n,
    financeAccountId: 0n,
    createdByUserId: 64n,
    items: [line(5061, 73n, "SKU-GULA-1K", "Gula Pasir 1kg", 50, 800000, { supplierId: 34n, supplierChannelId: 341n })],
    logs: [log(1, NONE, ONGOING, 64n, "created", 1)],
  }),

  // A DELETED STORE on an accepted line — it still shows, badged (a-deleted-supplier-still-shows-with-a-badge).
  restock({
    id: 507n,
    status: ACCEPTED,
    createdAtUnix: daysAgo(30),
    receipt: "JNE5555666677",
    shipmentId: 91n,
    invoiceRefId: "INV/2026/09/0050",
    shipmentCost: 10000,
    arrivedByUserId: 62n,
    acceptedByUserId: 62n,
    arrivedAtUnix: daysAgo(27),
    acceptedAtUnix: daysAgo(27),
    transactionId: 8800n,
    items: [
      {
        ...line(5071, 72n, "SKU-TEH-100", "Teh Melati 100g", 15, 225000, { supplierId: 31n, supplierChannelId: 314n }),
        receivedCount: 15n,
        placements: [{ placementId: 42n, quantity: 15n }],
      },
    ],
    logs: [
      log(1, NONE, ONGOING, 61n, "created", 30),
      log(2, ONGOING, ARRIVED, 62n, "set arrived", 27),
      log(3, ARRIVED, ACCEPTED, 62n, "accepted", 27),
    ],
  }),
];

export function restockFixture(id: bigint): RestockFixture {
  const found = restockFixtures.find((r) => r.id === id);
  if (!found) throw new Error(`no restock fixture ${id}`);

  return found;
}

/** One note on a restock's timeline (restock_notes) as the fixtures hold it — the stub numbers them. */
export interface NoteFixture {
  requestId: bigint;
  side: RestockNoteSide;
  note: string;
  /** The writer's user id; 0n = not recorded (a note written before its writer was kept, 00050). */
  createdByUserId: bigint;
  /** Root or the System Administrator wrote it from outside the team; absent reads false. */
  isOverride?: boolean;
  createdAtUnix: bigint;
}

// THE FIXTURES' NOTES — a restock's notes are its timeline (a-restocks-notes-are-a-timeline-added-to-never-edited), the
// only notes since backlog #218. What 00068 moved in from the old one-note fields: 501's note at the raise, the raiser's;
// 503's from before its writer was kept, writer 0 at the raise's time — nothing is invented.
export const restockNoteFixtures: NoteFixture[] = [
  {
    requestId: 501n,
    side: RestockNoteSide.SELLING,
    note: "Untuk promo 10.10",
    createdByUserId: restockFixture(501n).createdByUserId,
    createdAtUnix: restockFixture(501n).createdAtUnix,
  },
  {
    requestId: 503n,
    side: RestockNoteSide.SELLING,
    note: "Stok bulanan",
    createdByUserId: 0n,
    createdAtUnix: restockFixture(503n).createdAtUnix,
  },
];
