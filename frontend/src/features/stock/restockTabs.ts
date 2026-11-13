import { RestockStatus } from "../../gen/warehouse/stock/v1/restock_pb";

// The status tabs both stock_thoni restock lists show — the restock's journey in restock_flow.md's order: on the way,
// arrived, received, then the end it never reached. "all" is the absence of a filter (an empty `statuses`).
export interface StockRestockTab {
  value: string;
  labelKey: string;
  statuses: RestockStatus[];
}

export const STOCK_RESTOCK_TABS: StockRestockTab[] = [
  { value: "all", labelKey: "stock.restockList.allStatus", statuses: [] },
  { value: "ongoing", labelKey: "stock.status.ongoing", statuses: [RestockStatus.ONGOING] },
  { value: "arrived", labelKey: "stock.status.arrived", statuses: [RestockStatus.ARRIVED] },
  { value: "approved", labelKey: "stock.status.approved", statuses: [RestockStatus.APPROVED] },
  { value: "cancelled", labelKey: "stock.status.cancelled", statuses: [RestockStatus.CANCELLED] },
];

export function stockRestockTab(value: string): StockRestockTab {
  return STOCK_RESTOCK_TABS.find((item) => item.value === value) ?? STOCK_RESTOCK_TABS[0]!;
}
