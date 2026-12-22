import type { ShopeeOrder } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { isShopeeOrderUrl } from "./types";
import type { PanelPage, ShopeeOrderRead } from "./types";

// THE SERVICE WORKER'S ANSWER → THE SIDE PANEL'S PAGE. The panel asks `ShopeeOrderService.OrderInfo` for the active
// tab's order page (pages/sidepanel/queries.ts) and draws what this says:
//   not an order page                          → `other` (no call was made)
//   no answer yet, or the call failed          → `shopee-unread`, today's "not read yet" state
//   an answer with no order number             → `shopee-unread`, carrying the id (Shopee showed none, or masked it)
//   an answer carrying the order               → `order`, its `ShopeeOrderRead`
// An answer CARRIES THE ORDER when it has Shopee's order number — the one field a draft must have (`order_sn`).

/** The panel's page for the active tab's address and OrderInfo's answer for it (`undefined`: none yet, or failed). */
export function panelPageOf(url: string | undefined, answer: { order?: ShopeeOrder } | undefined): PanelPage {
  if (!isShopeeOrderUrl(url)) {
    return { kind: "other" };
  }

  const order = answer?.order;

  if (order === undefined) {
    return { kind: "shopee-unread", url };
  }

  if (order.orderSn === "") {
    return { kind: "shopee-unread", url, orderId: order.orderId };
  }

  return { kind: "order", read: shopeeOrderReadOf(order) };
}

/** The answer's order as the panel's `ShopeeOrderRead` — an unset field stays `undefined`, the dates as numbers (the
 *  tracking lines' too). */
export function shopeeOrderReadOf(order: ShopeeOrder): ShopeeOrderRead {
  const address = order.address;

  return {
    orderSn: order.orderSn,
    buyerUsername: order.buyerUsername,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    address:
      address === undefined
        ? undefined
        : {
            line: address.line,
            desa: address.desa,
            kecamatan: address.kecamatan,
            kabupaten: address.kabupaten,
            provinsi: address.provinsi,
            kodePos: address.kodePos,
          },
    lines: order.lines.map((line) => ({
      name: line.name,
      variation: line.variation,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
    })),
    platformTotal: order.platformTotal,
    orderedAt: order.orderedAt !== undefined ? Number(order.orderedAt) : undefined,
    shipBy: order.shipBy !== undefined ? Number(order.shipBy) : undefined,
    courier: order.courier,
    tracking: order.tracking.map((parcel) => ({
      number: parcel.number,
      latest: parcel.latest,
      latestAt: parcel.latestAt !== undefined ? Number(parcel.latestAt) : undefined,
    })),
    status: order.status,
    // Only what passed the guard ever crosses (services/shopeeOrder.ts); the draft push sends it as it is.
    income:
      order.income === undefined
        ? undefined
        : {
            subTotal: order.income.subTotal,
            deductions: order.income.deductions.map((line) => ({ name: line.name, code: line.code, amount: line.amount })),
            total: order.income.total,
          },
  };
}
