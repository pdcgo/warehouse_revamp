import type { ReactNode } from "react";
import type { TFunction } from "i18next";
import { ClipboardList, PackageSearch, Printer, Tag } from "lucide-react";


import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import type { RowMenuItem } from "../../../components/chrome/RowMenu";
import { RowStepButton } from "../../../components/chrome/RowStepButton";
import type { WarehouseStep } from "../steps";
import { STEP_MOVES, isBack, moveIcon, stepLabelKey, stepOfStatus } from "../steps";

// ONE ORDER'S ACTIONS ON THE LIST (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, backlog #208):
// at most ONE button at the row's right end — the MAIN action of the order's step (owner: *"di dekstop 1 action yang
// muncul di sebelah ellipsis adalah action utama untuk statusnya"*, the-rows-button-is-its-steps-main-action), a short
// label with the full name in its tooltip — and every action in the row's ⋯ menu (a phone block's ⋯ sheet):
//
//   step              the button      the menu
//   Perlu konfirmasi  Cetak Resi      Pindah ke Dikemas · Cetak Resi · …
//                     (none without a label file — the menu's Tidak Ada File Resi is greyed)
//   Dikemas           Ambil           Cetak Resi · … · Ambil Pesanan · ── · Kembalikan ke Perlu konfirmasi (red)
//   Selesai dikemas   Serahkan        Pindah ke Sudah diserahkan · Cari Paket · Cetak Resi · … · ── · Kembalikan ke …
//   Sudah diserahkan  —               Cari Paket · Cetak Resi
//   Retur (in Semua)  —               Cetak Resi — the return itself is Retur's (returns-are-handled-by-retur-not-the-order-list)
//
// Printing is a read, so a monitor keeps Cetak Resi; Ambil and Serahkan are the crew's (`canMove`).
//
// Every menu ends its non-risky items with Ambil Pesanan (ambil-pesanan-opens-the-pick-page: the one pick page with
// this order) — the row's click opens the order's own page (the-warehouse-order-has-its-own-page,
// the-pick-page-takes-any-number-of-orders); the Status badge's popup (a-row-status-popup-offers-picked-two-ways) is its own.
//
// ⚠ NEVER "Move to Packed": a confirmed order is packed on its pick page, after every line is scanned exact
// (the-item-scans-live-on-the-page). A monitoring team (`canMove` false) gets no move at all, only what reads — Cetak
// Resi and Cari Paket.
//
// *UBAH TAG* (#233, ubah-tag-is-in-every-tagged-lists-row-menu): on every step, after Cetak Resi (the last of the plain
// items — the crew's steps come first), for whoever may tag the order (`onTags` given — the page asks the order pages'
// gate, tagQueries `mayTagOrder`; a monitor never). It opens the shared row-tag shell with OrderTagsBox, the page's.

export interface OrderRowActs {
  /** Whether this person may move the order — false for a team they only monitor (canWrite). */
  canMove: boolean;
  onMove: (to: WarehouseStep) => void;
  onFind: () => void;
  onPrint: () => void;
  /** Opens the order's tag popup — given only when this person may tag the order (*Ubah Tag*). */
  onTags?: () => void;
  /** Opens the pick page with this one order (the-pick-page-takes-any-number-of-orders) — absent: no such item. */
  onOpen?: () => void;
}

/** The button's act — the order's step's main action (the-rows-button-is-its-steps-main-action); printing needs the file. */
function stepOf(order: Order, acts: OrderRowActs): "print" | "pick" | "handover" | undefined {
  const from = stepOfStatus(order.status);
  if (from === "toConfirm" && Boolean(order.receipt?.documentId)) return "print";
  if (from === "confirm" && acts.canMove && acts.onOpen) return "pick";
  if (from === "packed" && acts.canMove) return "handover";

  return undefined;
}

/** The row's menu — its first line and its items (RowMenu puts the risky one last) — and its one button, or null. */
export function orderRowActs(
  order: Order,
  acts: OrderRowActs,
  t: TFunction,
): { title: string; items: RowMenuItem[]; step: ReactNode } {
  const from = stepOfStatus(order.status);
  const moves = from && acts.canMove ? STEP_MOVES[from] : [];
  const hasReceipt = Boolean(order.receipt?.documentId);
  const id = order.id.toString();
  const back = (to: WarehouseStep) => from !== undefined && isBack(from, to);
  const moveLabel = (to: WarehouseStep) =>
    t(back(to) ? "warehouseOrders.row.backTo" : "warehouseOrders.row.moveTo", { step: t(stepLabelKey(to)) });

  const items: RowMenuItem[] = [
    ...moves.map((to) => ({
      id: `move-${to}`,
      label: moveLabel(to),
      icon: moveIcon(to, back(to)),
      testId: `pick-queue-move-${id}-${to}`,
      danger: back(to),
      onSelect: () => acts.onMove(to),
    })),
    // Once it is boxed it goes into a sack — finding it again is a scan through the pile.
    ...(from === "packed" || from === "handover"
      ? [{ id: "find", label: t("warehouseOrders.row.findParcel"), icon: PackageSearch, testId: `pick-queue-find-${id}`, onSelect: acts.onFind }]
      : []),
    // Without a label file the item stays, greyed, saying so — and does nothing.
    {
      id: "print",
      label: hasReceipt ? t("warehouseOrders.row.printLabel") : t("warehouseOrders.row.noReceipt"),
      icon: Printer,
      testId: `pick-queue-print-${id}`,
      disabled: !hasReceipt,
      onSelect: hasReceipt ? acts.onPrint : () => undefined,
    },
    ...(acts.onTags ? [{ id: "tags", label: t("orders.tags.editItem"), icon: Tag, testId: `pick-queue-tags-${id}`, onSelect: acts.onTags }] : []),
    // AMBIL PESANAN — the one pick page with this order (the-pick-page-takes-any-number-of-orders): the row's click
    // opens the order's own page now (/outbound/warehouse-orders/:id/detail), so picking it is this item, the bar's Ambil Pesanan,
    // or a scanned label.
    ...(acts.onOpen
      ? [{ id: "open", label: t("warehouseOrders.row.open"), icon: ClipboardList, testId: `pick-queue-open-${id}`, onSelect: acts.onOpen }]
      : []),
  ];

  const kind = stepOf(order, acts);
  const testId = `pick-queue-step-${id}`;
  const step =
    kind === "pick" ? (
      <RowStepButton
        icon={ClipboardList}
        label={t("warehouseOrders.row.pickShort")}
        fullLabel={t("warehouseOrders.row.open")}
        testId={testId}
        onClick={() => acts.onOpen?.()}
      />
    ) : kind === "print" ? (
      <RowStepButton
        icon={Printer}
        label={t("warehouseOrders.row.printLabel")}
        fullLabel={t("warehouseOrders.row.printLabel")}
        testId={testId}
        onClick={acts.onPrint}
      />
    ) : kind === "handover" ? (
      <RowStepButton
        icon={moveIcon("handover", false)}
        label={t("warehouseOrders.row.handoverShort")}
        fullLabel={moveLabel("handover")}
        testId={testId}
        onClick={() => acts.onMove("handover")}
      />
    ) : null;

  return { title: t("warehouseOrders.row.menuTitle", { id }), items, step };
}
