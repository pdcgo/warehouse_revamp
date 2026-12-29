import type { TFunction } from "i18next";

import { orderStatusLabelKey } from "../../components/badges/OrderStatusBadge";
import { orderClient } from "../../api/clients";
import { BULK_PICK_MAX } from "../../features/picking/bulkPick";
import type { Order, OrderPick } from "../../gen/warehouse/selling/v1/order_pb";
import type { CsvCell } from "../../lib/csvFile";
import { jakartaToday } from "../../lib/jakartaDay";
import { type ScanRow, type ScanValid, scanValidKey } from "./components/scanRows";
import { warehouseLabelKey } from "./tabs";

// SCAN TO HAND OVER AS A FILE — every scanned row, whatever tab is open, one line per order: its AWB, its marketplace
// order id, its products' codes and names, how many different products and how many units, its status, and what the scan
// made of it. A code that is no order here is a line of its AWB and its scan status alone; a label of several orders is a
// line each.
//
// ⚠ THE LIST'S ORDERS CARRY NO PRODUCTS (OrderList answers a summary), so the products are read when the file is made —
// OrderPickLines, BULK_PICK_MAX orders a call. An order it does not answer (one shipped from another building, coming back
// here) keeps its product cells empty; its units come from the list.

/** An order's lines by its id. */
export type LinesByOrder = Map<string, OrderPick["lines"]>;

const ordersOf = (row: ScanRow): Order[] => (row.orders.length > 0 ? row.orders : row.cancelled);

/** The rows' products, read once per order. Throws when the server cannot be asked. */
export async function readHandoverLines(warehouseId: bigint, rows: ScanRow[]): Promise<LinesByOrder> {
  const ids = [...new Set(rows.flatMap(ordersOf).map((order) => order.id))];
  const batches: bigint[][] = [];
  for (let at = 0; at < ids.length; at += BULK_PICK_MAX) batches.push(ids.slice(at, at + BULK_PICK_MAX));

  const lines: LinesByOrder = new Map();
  for (const orderIds of batches) {
    const answer = await orderClient.orderPickLines({ teamId: warehouseId, orderIds });
    for (const order of answer.orders) lines.set(order.orderId.toString(), order.lines);
  }

  return lines;
}

export function handoverTable(
  rows: ScanRow[],
  linesOf: LinesByOrder,
  validOf: (row: ScanRow) => ScanValid,
  t: TFunction,
): { headings: string[]; rows: CsvCell[][] } {
  const lineOf = (row: ScanRow, order: Order | undefined): CsvCell[] => {
    const scanned = t(scanValidKey(validOf(row)));
    if (!order) return [row.code, null, null, null, null, null, null, scanned];

    // The products once each — the same product on two lines is one kind.
    const lines = linesOf.get(order.id.toString());
    const products = lines && [...new Map(lines.map((line) => [line.productId.toString(), line])).values()];
    return [
      order.receiptCode || row.code,
      order.orderExternalRefId || null,
      products?.map((line) => line.productCode).join(", ") ?? null,
      products?.map((line) => line.name).join(", ") ?? null,
      products?.length ?? null,
      Number(order.itemQuantity),
      t(warehouseLabelKey(order.status) ?? orderStatusLabelKey(order.status)),
      scanned,
    ];
  };

  return {
    headings: ["resi", "orderId", "codes", "names", "kinds", "units", "orderStatus", "scanStatus"].map((id) =>
      t(`warehouseOrders.handover.file.${id}`),
    ),
    rows: rows.flatMap((row) => {
      const orders = ordersOf(row);
      return orders.length > 0 ? orders.map((order) => lineOf(row, order)) : [lineOf(row, undefined)];
    }),
  };
}

/** `serah-kurir-2026-12-29-1432.csv` — the day and the minute it was made, in Jakarta. */
export function handoverFilename(t: TFunction, now = new Date()): string {
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hour12: false });

  return `${t("warehouseOrders.handover.file.name")}-${jakartaToday(now)}-${clock.format(now).replace(":", "")}.csv`;
}
