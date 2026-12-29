import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { orderStatusLabelKey } from "../../components/badges/OrderStatusBadge";

// THE WAREHOUSE'S TABS ARE THE STEPS OF ITS WORK, not the order's statuses (owner —
// `the-warehouse-tabs-are-the-processed-steps`). The order's statuses (Menunggu, Dikirim, …) are what a
// seller and a buyer read; inside the building the order is one of the warehouse's steps, preceded by the
// job it must accept first. Each step IS an order status now (00015), so every tab narrows the list; the cards over the
// strip say how many wait at each:
//
//   Perlu konfirmasi   pending — the warehouse's first job, so the screen opens here
//   Dikemas            processed — confirmed, being picked and packed
//   Selesai dikemas    packed — a packed parcel waiting for the handover
//   Sudah diserahkan   shipping — handed to the courier
//   Dibatalkan         cancel — called off by the selling team; to look at, nothing is done to it here
//   Semua              not a status — no narrowing, for looking an old order up (one in return included)
//
// No Retur tab: the returns are handled by Retur in Inventaris, not by the order list
// (returns-are-handled-by-retur-not-the-order-list — it was the-warehouse-list-has-a-returns-tab).
//
// "Sedang diambil" is gone with the status that held it: being picked is processed. Packed is the status again since
// 00057 (the-picked-status-is-renamed-packed-inside-too). The words: processed reads Dikemas, packed Selesai dikemas
// (the-steps-read-dikemas-then-selesai-dikemas) — the switched-off Selesai dikemas tab that stood ahead of its status
// went with it.
export interface WarehouseTab {
  id: string;
  labelKey: string;
  /** UNSPECIFIED: no narrowing. */
  status: OrderStatus;
}

export const WAREHOUSE_TABS: WarehouseTab[] = [
  { id: "toConfirm", labelKey: "warehouseOrders.tab.toConfirm", status: OrderStatus.PENDING },
  { id: "confirm", labelKey: "orders.step.confirm", status: OrderStatus.PROCESSED },
  { id: "packed", labelKey: "orders.step.packed", status: OrderStatus.PACKED },
  { id: "handover", labelKey: "orders.step.handover", status: OrderStatus.SHIPPING },
  { id: "cancelled", labelKey: "warehouseOrders.tab.cancelled", status: OrderStatus.CANCEL },
  { id: "all", labelKey: "warehouseOrders.tab.all", status: OrderStatus.UNSPECIFIED },
];

/**
 * The name a row's status badge carries — the tab's, so a row reads what the tab above it says. An order
 * the warehouse is done with keeps its order status's name (Dikirim, Retur).
 */
export function warehouseLabelKey(status: OrderStatus): string | undefined {
  const tab = WAREHOUSE_TABS.find((item) => item.status === status && status !== OrderStatus.UNSPECIFIED);
  if (tab) return tab.labelKey;
  return orderStatusLabelKey(status);
}
