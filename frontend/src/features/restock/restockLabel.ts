import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";

// HOW A RESTOCK IS NAMED — by its title row (RestockTitleRow) and by the browser tab on every page about it
// (the-browser-tab-names-the-page-and-its-record). ONE rule, so the title and the tab never name it two ways.
//
//   order id   INV-2024-001     what a buyer quotes to the store — the selling team's pages lead with it
//   receipt    JNE0123456789    with no order id — and always on the warehouse's pages (`withOrderId` false), where the
//                               tracking number finds the box at the door (the-warehouse-restock-detail-follows-the-screen-rules)
//   number     #42              with neither (the-title-is-the-reference-alone)

export type RestockLead = "orderId" | "receipt" | "number";

/** What heads the restock's title: the order id; with none, the tracking number; with neither, its number. */
export function restockTitleLead(
  request: RestockRequest,
  withOrderId = true,
): { lead: RestockLead; orderId: string; receipt: string } {
  const orderId = withOrderId ? request.invoiceRefId.trim() : "";
  const receipt = request.receipt.trim();
  const lead: RestockLead = orderId !== "" ? "orderId" : receipt !== "" ? "receipt" : "number";

  return { lead, orderId, receipt };
}

/**
 * The restock as the browser tab names it — the value its title leads with; with neither reference, `#<its number>`
 * (the title's own words, *Restock*, are the menu's section in the tab).
 */
export function restockLabel(request: RestockRequest, withOrderId = true): string {
  const { lead, orderId, receipt } = restockTitleLead(request, withOrderId);

  return lead === "orderId" ? orderId : lead === "receipt" ? receipt : `#${request.id.toString()}`;
}
