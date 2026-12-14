import type { TiktokMainOrder } from "./orderReader";

// MADE-UP TIKTOK SHOP ORDERS, as the orders' reader (orderReader.ts) hands them back from Seller Center — for the unit
// tests and the stories only (no app code imports this). Shaped as the probes read the owner's Seller Center
// (2026-12-10): the buyer's nickname, the recipient, the phone, the street and the two finer region levels MASKED with
// `*` (as on every real order), the provinsi and the kabupaten plain, money as text of whole rupiah, times as text of
// unix seconds, the tracking line's time in milliseconds. ⚠ MADE-UP VALUES ONLY: this repo is public.

/** 8 Dec 2026 10:00 WIB, and its ship-by two days later. */
export const TIKTOK_ORDERED_AT = Date.UTC(2026, 11, 8, 3, 0) / 1000;
export const TIKTOK_SHIP_BY = Date.UTC(2026, 11, 10, 3, 0) / 1000;
/** The newest tracking line: 9 Dec 2026 14:30 WIB, in milliseconds as TikTok gives it. */
export const TIKTOK_TRACKED_AT_MS = Date.UTC(2026, 11, 9, 7, 30);

/** A made-up order: `id` and its status code, one line — the rest set by `extra`. */
export function tiktokMainOrder(id: string, status: number, extra: Partial<TiktokMainOrder> = {}): TiktokMainOrder {
  return {
    main_order_id: id,
    trade_order_module: { create_time: String(TIKTOK_ORDERED_AT), latest_rts_time: undefined },
    order_status_module: [{ main_order_status: status }],
    sku_module: [
      { product_name: "Kaos Polos Katun Combed 30s", sku_name: "Hitam, L", quantity: 2, sku_unit_price: { price_val: "45000" } },
    ],
    price_module: { grand_total: { price_val: "90000" } },
    buyer_info_module: {
      buyer_nickname: "p*******h",
      shipping_address: {
        items: [
          { key: "name", value: "B*** C*****" },
          { key: "phone", value: "(+62)8*******01" },
          { key: "plain_phone", value: "08*******01" },
          { key: "address", value: "J*. C***** R*** N*. **" },
          { key: "address_detail", value: "" },
        ],
        districts: [{ name: "Jawa Timur" }, { name: "Kab. Contoh" }, { name: "**********" }, { name: "*******" }],
      },
    },
    delivery_module: [{ fulfill_unit_id: "0", tracking_no: undefined, shipment_provider_info: { name: undefined } }],
    logistics_info_module: [],
    ...extra,
  };
}

/** An order shipped: J&T as the courier, its resi and newest tracking line, a ship-by, two lines. */
export function tiktokShippedOrder(id: string): TiktokMainOrder {
  return tiktokMainOrder(id, 102, {
    trade_order_module: { create_time: String(TIKTOK_ORDERED_AT), latest_rts_time: String(TIKTOK_SHIP_BY) },
    sku_module: [
      { product_name: "Kaos Polos Katun Combed 30s", sku_name: "Hitam, L", quantity: 2, sku_unit_price: { price_val: "45000" } },
      { product_name: "Topi Kanvas", sku_name: "", quantity: 1, sku_unit_price: { price_val: "44000.00" } },
    ],
    price_module: { grand_total: { price_val: "134000" } },
    delivery_module: [{ fulfill_unit_id: "7400000000000000001", tracking_no: "JX0000000001", shipment_provider_info: { name: "J&T Express" } }],
    logistics_info_module: [
      {
        fulfill_unit_id: "7400000000000000001",
        logistics_detail_item: { timestamp: TIKTOK_TRACKED_AT_MS, display_msg: "Paket sedang diantar ke alamat penerima." },
      },
    ],
  });
}
