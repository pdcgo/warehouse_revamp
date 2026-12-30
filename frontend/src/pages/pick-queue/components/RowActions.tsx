import type { TFunction } from "i18next";
import { ClipboardList, Eye, PackageSearch, Printer, Tag } from "lucide-react";

import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import type { RowMenuItem } from "../../../components/chrome/RowMenu";
import { isPickable } from "../../../features/picking/pickable";
import type { StepAct } from "../steps";
import { actIcon, actLabel, actsOf, isMove, printsLabel, stepOfStatus } from "../steps";

// ONE ORDER'S ACTIONS ON THE LIST — all of them in the row's ⋯ menu (a phone block's ⋯ sheet), no button beside it, and only
// those its status has. Two groups, a rule between them: what does not change the status, and what does — Ubah Status's acts,
// in its words, the way back last and red:
//
//   status            Lihat Detail · … · Ubah Tag   ── Ubah Status's
//   Perlu konfirmasi  Cetak Resi                    Maju ke Pengambilan · Ambil · Ambil & Kemas · Paksa Selesai Dikemas
//   Pengambilan       Cetak Resi                    Ambil · Ambil & Kemas · Validasi · Paksa Selesai Dikemas · Mundur ke Perlu konfirmasi
//   Pengemasan        Cetak Resi                    Maju ke Selesai dikemas · Validasi · Ambil & Kemas · Mundur ke Perlu konfirmasi
//   Selesai dikemas   Cetak Resi                    Maju ke Sudah diserahkan · Mundur ke Perlu konfirmasi
//   Sudah diserahkan  Cari Paket
//   any other         —
//
// Lihat Detail — the order's own page (the-warehouse-order-has-its-own-page), which its #id opens too — is on every status,
// and so is *UBAH TAG* (#233, ubah-tag-is-in-every-tagged-lists-row-menu) for whoever may tag the order (`onTags` given —
// tagQueries `mayTagOrder`; a monitor never). An order in return has no act here
// (returns-are-handled-by-retur-not-the-order-list).
//
// What a status has is steps.ts's one table, which the status popup and the bulk Ubah Status read too. A monitoring team
// (`canMove` false) gets no act of Ubah Status; the pick of an order still to pick it opens to read, as *Ambil Pesanan*.

export interface OrderRowActs {
  /** Whether this person may move the order — false for a team they only monitor (canWrite). */
  canMove: boolean;
  /** An act of Ubah Status, for this one order — a move, one of the pick's three, or Validasi. */
  onAct: (act: StepAct) => void;
  /** Opens the order's own page. */
  onDetail: () => void;
  onFind: () => void;
  onPrint: () => void;
  /** Opens the order's tag popup — given only when this person may tag the order (*Ubah Tag*). */
  onTags?: () => void;
}

/** The pick's three and Validasi on a row — their ids; a plain move's names its step. */
const PICK_IDS = { pick: "open", pickPack: "pick-pack", validate: "validate", force: "force" };

/** The row's menu — its first line and its items. */
export function orderRowActs(
  order: Order,
  acts: OrderRowActs,
  t: TFunction,
): { title: string; items: RowMenuItem[] } {
  const from = stepOfStatus(order.status);
  const hasReceipt = Boolean(order.receipt?.documentId);
  const id = order.id.toString();

  const items: RowMenuItem[] = [
    { id: "detail", label: t("warehouseOrders.row.detail"), icon: Eye, testId: `pick-queue-detail-${id}`, onSelect: acts.onDetail },
  ];

  // Handed over, the parcel is looked for in the pile; until then its label may still be printed.
  if (from === "handover") {
    items.push({ id: "find", label: t("warehouseOrders.row.findParcel"), icon: PackageSearch, testId: `pick-queue-find-${id}`, onSelect: acts.onFind });
  } else if (printsLabel(order.status)) {
    // Without a label file the item stays, greyed, saying so — and does nothing.
    items.push({
      id: "print",
      label: hasReceipt ? t("warehouseOrders.row.printLabel") : t("warehouseOrders.row.noReceipt"),
      icon: Printer,
      testId: `pick-queue-print-${id}`,
      disabled: !hasReceipt,
      onSelect: hasReceipt ? acts.onPrint : () => undefined,
    });
  }

  if (!acts.canMove && isPickable(order.status)) {
    items.push({
      id: "open",
      label: t("warehouseOrders.row.open"),
      icon: ClipboardList,
      testId: `pick-queue-open-${id}`,
      onSelect: () => acts.onAct("pick"),
    });
  }
  if (acts.onTags) {
    items.push({ id: "tags", label: t("orders.tags.editItem"), icon: Tag, testId: `pick-queue-tags-${id}`, onSelect: acts.onTags });
  }

  if (acts.canMove) {
    // What Ubah Status offers, in its words (RowStatusPopup).
    items.push(
      ...actsOf(order.status).map((act, i): RowMenuItem => ({
        id: isMove(act) ? `move-${act}` : act,
        label: actLabel(act, t),
        icon: actIcon(act),
        testId: isMove(act) ? `pick-queue-move-${id}-${act}` : `pick-queue-${PICK_IDS[act]}-${id}`,
        danger: act === "toConfirm",
        keepsGroup: true,
        startsGroup: i === 0,
        onSelect: () => acts.onAct(act),
      })),
    );
  }

  return { title: t("warehouseOrders.row.menuTitle", { id }), items };
}
