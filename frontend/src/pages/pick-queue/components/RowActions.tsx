import type { TFunction } from "i18next";
import { ClipboardList, Eye, PackageSearch, Printer, Tag, Zap } from "lucide-react";

import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import type { RowMenuItem } from "../../../components/chrome/RowMenu";
import type { WarehouseStep } from "../steps";
import { STEP_MOVES, isBack, moveIcon, printsLabel, stepLabelKey, stepOfStatus } from "../steps";

// ONE ORDER'S ACTIONS ON THE LIST — all of them in the row's ⋯ menu (a phone block's ⋯ sheet), no button beside it, and only
// those its status has. Two groups, a rule between them: what does not change the status, and what does — Ubah Status's acts,
// in its words, the way back last and red:
//
//   status            Lihat Detail · … · Ubah Tag   ── Ubah Status's
//   Perlu konfirmasi  Cetak Resi                    Maju ke Dikemas
//   Dikemas           Cetak Resi                    Ambil & Kemas · Paksa Selesai Dikemas · Mundur ke Perlu konfirmasi
//   Selesai dikemas   Cetak Resi                    Maju ke Sudah diserahkan · Mundur ke Perlu konfirmasi
//   Sudah diserahkan  Cari Paket
//   any other         —
//
// Lihat Detail — the order's own page (the-warehouse-order-has-its-own-page), which its #id opens too — is on every status,
// and so is *UBAH TAG* (#233, ubah-tag-is-in-every-tagged-lists-row-menu) for whoever may tag the order (`onTags` given —
// tagQueries `mayTagOrder`; a monitor never). An order in return has no act here
// (returns-are-handled-by-retur-not-the-order-list).
//
// ⚠ NEVER "Move to Packed": a confirmed order is packed in its pick, or forced (the-item-scans-live-on-the-page). A monitoring
// team (`canMove` false) gets no act of Ubah Status; the pick of a Dikemas order it opens to read, as *Ambil Pesanan*.

export interface OrderRowActs {
  /** Whether this person may move the order — false for a team they only monitor (canWrite). */
  canMove: boolean;
  onMove: (to: WarehouseStep) => void;
  /** Opens the order's own page. */
  onDetail: () => void;
  onFind: () => void;
  onPrint: () => void;
  /** Opens the order's tag popup — given only when this person may tag the order (*Ubah Tag*). */
  onTags?: () => void;
  /** Opens the pick of this one order (the-pick-page-takes-any-number-of-orders). */
  onOpen: () => void;
  /** Paksa Selesai Dikemas, after its confirm. */
  onForce: () => void;
}

/** The row's menu — its first line and its items. */
export function orderRowActs(
  order: Order,
  acts: OrderRowActs,
  t: TFunction,
): { title: string; items: RowMenuItem[] } {
  const from = stepOfStatus(order.status);
  const hasReceipt = Boolean(order.receipt?.documentId);
  const id = order.id.toString();
  const pick = (label: string): RowMenuItem => ({ id: "open", label, icon: ClipboardList, testId: `pick-queue-open-${id}`, onSelect: acts.onOpen });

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

  if (from === "confirm" && !acts.canMove) items.push(pick(t("warehouseOrders.row.open")));
  if (acts.onTags) {
    items.push({ id: "tags", label: t("orders.tags.editItem"), icon: Tag, testId: `pick-queue-tags-${id}`, onSelect: acts.onTags });
  }

  if (from !== undefined && acts.canMove) {
    // What Ubah Status offers, in its words (RowStatusPopup).
    const changes: RowMenuItem[] = [
      ...(from === "confirm"
        ? [
            pick(t("warehouseOrders.pickStation.statusPopup.pick")),
            { id: "force", label: t("warehouseOrders.pickStation.force"), icon: Zap, testId: `pick-queue-force-${id}`, onSelect: acts.onForce },
          ]
        : []),
      ...STEP_MOVES[from].map((to) => {
        const back = isBack(from, to);

        return {
          id: `move-${to}`,
          label: t(`warehouseOrders.pickStation.statusPopup.${back ? "backTo" : "forwardTo"}`, { step: t(stepLabelKey(to)) }),
          icon: moveIcon(to, back),
          testId: `pick-queue-move-${id}-${to}`,
          danger: back,
          keepsGroup: true,
          onSelect: () => acts.onMove(to),
        };
      }),
    ];
    items.push(...changes.map((item, i) => ({ ...item, startsGroup: i === 0 })));
  }

  return { title: t("warehouseOrders.row.menuTitle", { id }), items };
}
