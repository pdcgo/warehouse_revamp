import type { LucideIcon } from "lucide-react";
import type { TFunction } from "i18next";
import { ArrowRight, ClipboardList, ScanQrCode, Truck, Undo2, Zap } from "lucide-react";

import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";

// THE WAREHOUSE'S STEPS AND WHERE EACH MAY GO — the warehouse's side of the status diagram
// (the-status-move-is-the-only-journey), the moves OrderStatusChange lets a warehouse make
// (one-status-change-for-every-plain-move). Each step IS an order status now:
//
//   Perlu konfirmasi (pending)    → Pengambilan · or past it, by Daftar Ambil or Paksa
//   Pengambilan (processed)       → Pengemasan or Selesai dikemas, by Daftar Ambil, Validasi or Paksa · back to Perlu konfirmasi
//   Pengemasan (picked)           → Selesai dikemas, plain, by Validasi or by Daftar Ambil · back to Perlu konfirmasi
//   Selesai dikemas (packed)      → Sudah diserahkan · back to Perlu konfirmasi
//   Sudah diserahkan (shipping)   → (none — the parcel is customer service's from here)
//
// THE PICK'S TWO (picked-stands-between-confirmed-and-packed): *Daftar Ambil* opens the order's pick, which marks it
// Pengemasan, or Selesai dikemas in one go — chosen at its foot, never before it opens. *Paksa Selesai Dikemas* skips it
// after a confirm.
//
// *Validasi* scans the products of ONE order and, once every one is counted, moves it to Selesai dikemas by itself
// (ValidateDialog) — so it is never a bulk act. A resi scanned on the page opens it too (usePageScan).
//
// ⚠ GOODS NOT TAKEN YET NEVER MOVE FORWARD PLAIN (the-item-scans-live-on-the-page): the server allows those edges — the pick
// makes them — so it is this table, which feeds the row menu, the status popup and the bulk Ubah Status, that offers them
// only as the pick's two and Validasi. From Pengemasan on the goods were scanned already, and packing is a plain move.
//
// From Perlu konfirmasi the pick's two CONFIRM ON THE WAY: the server writes the confirm on the history first, by the same
// person — who confirmed an order is who is in charge of it.
//
// Going BACK is only ever to Perlu konfirmasi — goods on no rack, or the platform cancelled and the parcel
// was unpacked — and asks for a reason, which the server requires and keeps on the order's history. Stock
// does not move on any of these: the goods left the shelf's count when the order was placed.
//
// 🔄 IT REPLACES THE OLD SYSTEM'S TABLE (`a-warehouse-step-moves-by-the-old-systems-table`), which the
// owner's later status diagram supersedes: "Sedang diambil" folded into processed (00015), so the skips between them went
// with it, and a move back now returns to pending.
//
// ⚠ THE TABLE IS THE SERVER'S (`orderMoves`, order_transition.go). This copy only decides what the menu
// offers; a move the server refuses comes back with its reason.

export type WarehouseStep = "toConfirm" | "confirm" | "picked" | "packed" | "handover";

/** An act several orders can take at once — a plain move to a step, or one of the pick's two. */
export type BulkStepAct = WarehouseStep | "pick" | "force";

/** One act of Ubah Status — those, and Validasi, one order's alone. */
export type StepAct = BulkStepAct | "validate";

/** What each step's orders may do, its normal next act first and the way back last. */
const STEP_ACTS: Record<WarehouseStep, StepAct[]> = {
  toConfirm: ["confirm", "pick", "force"],
  confirm: ["pick", "validate", "force", "toConfirm"],
  picked: ["packed", "validate", "pick", "toConfirm"],
  packed: ["handover", "toConfirm"],
  handover: [],
};

const STEP_STATUS: Record<WarehouseStep, OrderStatus> = {
  toConfirm: OrderStatus.PENDING,
  confirm: OrderStatus.PROCESSED,
  picked: OrderStatus.PICKED,
  packed: OrderStatus.PACKED,
  handover: OrderStatus.SHIPPING,
};

const STEPS = Object.keys(STEP_STATUS) as WarehouseStep[];

/** The status a step is. */
export function statusOfStep(step: WarehouseStep): OrderStatus {
  return STEP_STATUS[step];
}

/** The step an order is at, from its status — undefined once the warehouse is done with it. */
export function stepOfStatus(status: OrderStatus): WarehouseStep | undefined {
  return STEPS.find((step) => STEP_STATUS[step] === status);
}

/** These orders' statuses, each once, in the order the steps go — then whatever is past them. */
export function statusesInOrder(statuses: OrderStatus[]): OrderStatus[] {
  const place = (status: OrderStatus) => {
    const step = stepOfStatus(status);
    return step === undefined ? STEPS.length + status : STEPS.indexOf(step);
  };

  return [...new Set(statuses)].sort((a, b) => place(a) - place(b));
}

/** Whether a move sends the order back to the queue — the one that asks for a reason. */
export function isBack(from: WarehouseStep, to: WarehouseStep): boolean {
  return to === "toConfirm" && from !== "toConfirm";
}

/** The i18n key that names a step — the tab's own word. */
export function stepLabelKey(step: WarehouseStep): string {
  return step === "toConfirm" ? "warehouseOrders.tab.toConfirm" : `orders.step.${step}`;
}

/** The acts an order at this status has — none once the warehouse is done with it. */
export function actsOf(status: OrderStatus): StepAct[] {
  const step = stepOfStatus(status);
  return step === undefined ? [] : STEP_ACTS[step];
}

/** The status's normal next act, where there is more than one way forward — the box on the main tone. */
export function mainActOf(status: OrderStatus): StepAct | undefined {
  const forward = actsOf(status).filter((act) => act !== "toConfirm");
  return forward.length > 1 ? forward[0] : undefined;
}

/** Whether the act is a plain move, asked by its confirm — not one of the pick's two, nor Validasi. */
export function isMove(act: StepAct): act is WarehouseStep {
  return act in STEP_STATUS;
}

/** Whether an order at this status can be validated. */
export function canValidate(status: OrderStatus): boolean {
  return actsOf(status).includes("validate");
}

/** The statuses Validasi takes an order from, in the order the steps go. */
export const VALIDATE_STATUSES = STEPS.map(statusOfStep).filter(canValidate);

/** The step an act lands orders at these statuses in — the pick's is Pengemasan, or past it when they all are there already. */
export function stepOfAct(act: StepAct, from: OrderStatus[]): WarehouseStep {
  if (act === "pick") return from.every((status) => status === OrderStatus.PICKED) ? "packed" : "picked";
  return isMove(act) ? act : "packed";
}

/** Whether an order at this status may have its label printed from the list — until it is handed over; never a cancelled one. */
export function printsLabel(status: OrderStatus): boolean {
  const step = stepOfStatus(status);
  return step !== undefined && step !== "handover";
}

/** An act the bulk Ubah Status offers, and how many of the ticked orders it takes. */
export interface BulkAct {
  act: BulkStepAct;
  count: number;
}

/**
 * EVERY ACT ONE OF THESE ORDERS HAS, with how many have it (a-bulk-action-counts-the-orders-it-takes) — not only the acts
 * they ALL have: an act runs on the ticked orders that have it, and its number says how many that is. Step by step from the
 * earliest, the way back last. Validasi is one order's alone, so never here.
 */
export function bulkActs(statuses: OrderStatus[]): BulkAct[] {
  const ticked = STEPS.filter((step) => statuses.includes(STEP_STATUS[step]));
  const acts = new Set(ticked.flatMap((step) => STEP_ACTS[step]).filter((act): act is BulkStepAct => act !== "validate"));
  // Last wherever its step put it.
  if (acts.delete("toConfirm")) acts.add("toConfirm");

  return [...acts].map((act) => ({ act, count: statuses.filter((status) => actsOf(status).includes(act)).length }));
}

const ACT_ICONS: Partial<Record<StepAct, LucideIcon>> = {
  pick: ClipboardList,
  validate: ScanQrCode,
  force: Zap,
  handover: Truck,
  toConfirm: Undo2,
};

/**
 * AN ACT'S ICON, wherever it is offered — the bulk Ubah Status, a row's ⋯, its status popup: going back ↶, the handover the
 * courier's truck (hand-over-is-a-line-of-ubah-status), the pick's two and Validasi their own, any other move forward →.
 */
export function actIcon(act: StepAct): LucideIcon {
  return ACT_ICONS[act] ?? ArrowRight;
}

/** An act's name, the same words in all three — `short`, on a phone's bulk boxes, a move is its status alone. */
export function actLabel(act: StepAct, t: TFunction, short = false): string {
  if (act === "force") return t(short ? "warehouseOrders.pickStation.forceConfirmShort" : "warehouseOrders.pickStation.force");
  if (!isMove(act)) return t(`warehouseOrders.pickStation.statusPopup.${act}`);
  if (short) return t(stepLabelKey(act));

  return t(`warehouseOrders.pickStation.statusPopup.${act === "toConfirm" ? "backTo" : "forwardTo"}`, { step: t(stepLabelKey(act)) });
}

/** An act's box colour in the popups: Daftar Ambil, Validasi and the normal next act on the main tone, the forced one a warning. */
export function actPalette(act: StepAct, main: boolean): "gray" | "brand" | "warning" {
  if (act === "force") return "warning";

  return main || !isMove(act) ? "brand" : "gray";
}
