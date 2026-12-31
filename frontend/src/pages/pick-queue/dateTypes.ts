import { OrderDateField, OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { WAREHOUSE_TABS } from "./tabs";

// THE DATES THE LIST'S WINDOW CAN MEAN — when the order was created, then the day it entered each of the warehouse's
// statuses, in the tabs' order and words. Perlu konfirmasi has none of its own: an order enters it by being created.

/**
 * What each status's date asks the server to read — the first entry into it, off the timeline. Every tab's status has one
 * (Pengemasan and Dibatalkan since `ENTERED_PICKED` / `ENTERED_CANCEL`); a status added later without one would send no
 * window, so the list is never narrowed by another date instead.
 */
const ENTERED: Partial<Record<OrderStatus, OrderDateField>> = {
  [OrderStatus.PROCESSED]: OrderDateField.ENTERED_PROCESSED,
  [OrderStatus.PICKED]: OrderDateField.ENTERED_PICKED,
  [OrderStatus.PACKED]: OrderDateField.ENTERED_PACKED,
  [OrderStatus.SHIPPING]: OrderDateField.ENTERED_SHIPPING,
  [OrderStatus.CANCEL]: OrderDateField.ENTERED_CANCEL,
};

export interface WarehouseDateType {
  /** Its value in the address — a status's is its tab's. */
  id: string;
  labelKey: string;
  field?: OrderDateField;
}

export const WAREHOUSE_DATE_TYPES: WarehouseDateType[] = [
  { id: "created", labelKey: "orders.dateType.created", field: OrderDateField.CREATED },
  ...WAREHOUSE_TABS.flatMap(({ id, labelKey, status }) =>
    status === OrderStatus.UNSPECIFIED || status === OrderStatus.PENDING ? [] : [{ id, labelKey, field: ENTERED[status] }],
  ),
];
