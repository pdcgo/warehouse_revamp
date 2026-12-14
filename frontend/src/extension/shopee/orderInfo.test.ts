import { create } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";

import { ShopeeOrderSchema } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { panelPageOf, shopeeOrderReadOf } from "./orderInfo";

// Made-up values only — this repo is public.
const ORDER_URL = "https://seller.shopee.co.id/portal/sale/order/123456789";

describe("panelPageOf — OrderInfo's answer → the side panel's page", () => {
  it("is `other` for an address that is not an order page, whatever the answer", () => {
    const answer = { order: create(ShopeeOrderSchema, { orderId: "1", orderSn: "261204SWX0001" }) };

    expect(panelPageOf("https://seller.shopee.co.id/portal/product/123456789", answer)).toEqual({ kind: "other" });
    expect(panelPageOf(undefined, undefined)).toEqual({ kind: "other" });
  });

  it("is today's not-read-yet state while there is no answer (asking, or the call failed)", () => {
    expect(panelPageOf(ORDER_URL, undefined)).toEqual({ kind: "shopee-unread", url: ORDER_URL });
    expect(panelPageOf(ORDER_URL, {})).toEqual({ kind: "shopee-unread", url: ORDER_URL });
  });

  it("stays not read yet for an answer with no order number (Shopee showed none, or masked it) — and keeps the id", () => {
    const answer = { order: create(ShopeeOrderSchema, { orderId: "123456789" }) };

    expect(panelPageOf(ORDER_URL, answer)).toEqual({ kind: "shopee-unread", url: ORDER_URL, orderId: "123456789" });
  });

  it("is the order once the answer carries Shopee's order number", () => {
    const answer = { order: create(ShopeeOrderSchema, { orderId: "123456789", orderSn: "261204SWX0001" }) };
    const page = panelPageOf(ORDER_URL, answer);

    expect(page.kind).toBe("order");
    expect(page.kind === "order" ? page.read.orderSn : undefined).toBe("261204SWX0001");
  });
});

describe("shopeeOrderReadOf", () => {
  it("carries every field the answer set, the dates as numbers", () => {
    const read = shopeeOrderReadOf(
      create(ShopeeOrderSchema, {
        orderId: "123456789",
        orderSn: "261204SWX0001",
        buyerUsername: "pembeli.contoh",
        customerName: "Budi Contoh",
        customerPhone: "0812 0000 0001",
        address: { line: "Jl. Contoh No. 1", desa: "Desa Contoh", kecamatan: "Kebayoran Baru", kabupaten: "Kota Contoh", provinsi: "DKI Jakarta", kodePos: "12140" },
        lines: [{ name: "Kaos Polos", variation: "Hitam, L", quantity: 2, unitPrice: 45000 }],
        platformTotal: 98000.5,
        orderedAt: 1796000000n,
        shipBy: 1796200000n,
        courier: "J&T Express",
        tracking: [
          { number: "SWX00000000001T", latest: "Paket sedang diantar ke alamat penerima.", latestAt: 1796300000n },
          { number: "SWX00000000002T" },
        ],
        status: "Sudah Kirim",
      }),
    );

    expect(read).toEqual({
      orderSn: "261204SWX0001",
      buyerUsername: "pembeli.contoh",
      customerName: "Budi Contoh",
      customerPhone: "0812 0000 0001",
      address: { line: "Jl. Contoh No. 1", desa: "Desa Contoh", kecamatan: "Kebayoran Baru", kabupaten: "Kota Contoh", provinsi: "DKI Jakarta", kodePos: "12140" },
      lines: [{ name: "Kaos Polos", variation: "Hitam, L", quantity: 2, unitPrice: 45000 }],
      platformTotal: 98000.5,
      orderedAt: 1796000000,
      shipBy: 1796200000,
      courier: "J&T Express",
      tracking: [
        { number: "SWX00000000001T", latest: "Paket sedang diantar ke alamat penerima.", latestAt: 1796300000 },
        { number: "SWX00000000002T", latest: undefined, latestAt: undefined },
      ],
      status: "Sudah Kirim",
    });
  });

  it("leaves what Shopee did not show undefined — never an empty string or a zero", () => {
    const read = shopeeOrderReadOf(create(ShopeeOrderSchema, { orderId: "123456789", orderSn: "261204SWX0002", lines: [{}] }));

    expect(read.buyerUsername).toBeUndefined();
    expect(read.customerPhone).toBeUndefined();
    expect(read.address).toBeUndefined();
    expect(read.platformTotal).toBeUndefined();
    expect(read.orderedAt).toBeUndefined();
    expect(read.shipBy).toBeUndefined();
    expect(read.courier).toBeUndefined();
    expect(read.lines).toEqual([{ name: undefined, variation: undefined, quantity: undefined, unitPrice: undefined }]);
    expect(read.tracking).toEqual([]);
    expect(read.status).toBeUndefined();
  });
});
