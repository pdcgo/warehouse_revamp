import { create } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import { describe, expect, it } from "vitest";

import { ExtractOrderListResponseSchema, TiktokOrderSchema } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import {
  TIKTOK_STATUS_WORDS,
  tiktokMillisToSeconds,
  tiktokOrderAnswerOf,
  tiktokOrderListAnswerOf,
  tiktokOrderListPageOf,
  tiktokOrderListReadOf,
  tiktokOrderOf,
  tiktokOrderReadOf,
  tiktokPanelPageOf,
  tiktokSeconds,
  tiktokSummaryOf,
} from "./orders";
import { TIKTOK_ORDERED_AT, TIKTOK_SHIP_BY, TIKTOK_TRACKED_AT_MS, tiktokMainOrder, tiktokShippedOrder } from "./sampleOrders";
import { tiktokOrderUrl } from "./types";

// Seller Center's orders → OrderInfo's and ExtractOrderList's answers → the panel (the-panel-also-reads-tiktok-shop,
// step 2): the mapping over made-up orders in the probes' shape (sampleOrders.ts). Made-up values only.

const ID = "500000000000000001";
const ID2 = "500000000000000002";

describe("tiktokOrderOf — one main_order as OrderInfo's order", () => {
  it("maps a shipped order: its number, lines, total, dates, courier, tracking and TikTok's status words + code", () => {
    expect(tiktokOrderOf(tiktokShippedOrder(ID))).toEqual({
      orderId: ID,
      buyerNickname: undefined,
      customerName: undefined,
      customerPhone: undefined,
      address: { kabupaten: "Kab. Contoh", provinsi: "Jawa Timur" },
      lines: [
        { name: "Kaos Polos Katun Combed 30s", variation: "Hitam, L", quantity: 2, unitPrice: 45000 },
        { name: "Topi Kanvas", variation: undefined, quantity: 1, unitPrice: 44000 },
      ],
      platformTotal: 134000,
      orderedAt: BigInt(TIKTOK_ORDERED_AT),
      shipBy: BigInt(TIKTOK_SHIP_BY),
      courier: "J&T Express",
      tracking: [{ number: "JX0000000001", latest: "Paket sedang diantar ke alamat penerima.", latestAt: BigInt(Math.trunc(TIKTOK_TRACKED_AT_MS / 1000)) }],
      status: "Dikirim",
      statusCode: 102,
    });
  });

  it("leaves every masked buyer detail unset — the nickname, recipient, phone, street, kecamatan and desa — keeping the plain levels", () => {
    const read = tiktokOrderOf(tiktokMainOrder(ID, 101))!;

    expect(read.buyerNickname).toBeUndefined();
    expect(read.customerName).toBeUndefined();
    expect(read.customerPhone).toBeUndefined();
    expect(read.address).toEqual({ kabupaten: "Kab. Contoh", provinsi: "Jawa Timur" });
  });

  it("reads what TikTok shows plain: the recipient, plain_phone before phone, the street then its detail, the four levels top-down", () => {
    const read = tiktokOrderOf(
      tiktokMainOrder(ID, 101, {
        buyer_info_module: {
          buyer_nickname: " pembeli.contoh ",
          shipping_address: {
            items: [
              { key: "name", value: "Budi Contoh" },
              { key: "phone", value: "(+62)81200000001" },
              { key: "plain_phone", value: "081200000001" },
              { key: "address", value: "Jl. Contoh Raya No. 12" },
              { key: "address_detail", value: "RT 03/RW 05" },
            ],
            districts: [{ name: "Jawa Timur" }, { name: "Kab. Contoh" }, { name: "Kecamatan Contoh" }, { name: "Desa Contoh" }],
          },
        },
      }),
    )!;

    expect(read.buyerNickname).toBe("pembeli.contoh");
    expect(read.customerName).toBe("Budi Contoh");
    expect(read.customerPhone).toBe("081200000001");
    expect(read.address).toEqual({
      line: "Jl. Contoh Raya No. 12, RT 03/RW 05",
      desa: "Desa Contoh",
      kecamatan: "Kecamatan Contoh",
      kabupaten: "Kab. Contoh",
      provinsi: "Jawa Timur",
    });
  });

  it("takes phone when plain_phone is masked or missing; no address part at all → no address", () => {
    const read = tiktokOrderOf(
      tiktokMainOrder(ID, 101, {
        buyer_info_module: {
          buyer_nickname: undefined,
          shipping_address: { items: [{ key: "plain_phone", value: "08*****01" }, { key: "phone", value: "081200000001" }], districts: [] },
        },
      }),
    )!;

    expect(read.customerPhone).toBe("081200000001");
    expect(read.address).toBeUndefined();
  });

  it("names the status by TikTok's words for its code — an unknown code keeps the code, no words", () => {
    expect(TIKTOK_STATUS_WORDS).toEqual({
      100: "Belum Dibayar",
      101: "Perlu dikirim",
      102: "Dikirim",
      103: "Selesai",
      104: "Dibatalkan",
      110: "Dalam proses",
    });
    expect(tiktokOrderOf(tiktokMainOrder(ID, 110))).toMatchObject({ status: "Dalam proses", statusCode: 110 });
    expect(tiktokOrderOf(tiktokMainOrder(ID, 999))).toMatchObject({ status: undefined, statusCode: 999 });
    expect(tiktokOrderOf(tiktokMainOrder(ID, 102, { order_status_module: [] }))).toMatchObject({ status: undefined, statusCode: undefined });
    expect(tiktokOrderOf(tiktokMainOrder(ID, 102, { order_status_module: [{ main_order_status: "102" }] }))).toMatchObject({ statusCode: undefined });
  });

  it("leaves an order without a digit id out — a number (18 digits do not survive one), blank or missing", () => {
    for (const id of [500000000000000001, "", " ", "50000x", undefined, null]) {
      expect(tiktokOrderOf(tiktokMainOrder(id as string, 101))).toBeUndefined();
      expect(tiktokSummaryOf(tiktokMainOrder(id as string, 101))).toBeUndefined();
    }
  });

  it("reads no money, date or courier it cannot trust — never a 0 the buyer did not pay", () => {
    const read = tiktokOrderOf(
      tiktokMainOrder(ID, 100, {
        trade_order_module: { create_time: "0", latest_rts_time: "soon" },
        price_module: { grand_total: { price_val: "Rp90.000" } },
        sku_module: [{ product_name: "  ", sku_name: undefined, quantity: 1.5, sku_unit_price: { price_val: "" } }],
        delivery_module: [{ fulfill_unit_id: undefined, tracking_no: "  ", shipment_provider_info: { name: "" } }],
      }),
    )!;

    expect(read.orderedAt).toBeUndefined();
    expect(read.shipBy).toBeUndefined();
    expect(read.platformTotal).toBeUndefined();
    expect(read.lines).toEqual([{ name: undefined, variation: undefined, quantity: undefined, unitPrice: undefined }]);
    expect(read.courier).toBeUndefined();
    expect(read.tracking).toEqual([]);
  });

  it("lists each package with a resi in order, matching its tracking line by unit — none when the unit has no line", () => {
    const read = tiktokOrderOf(
      tiktokMainOrder(ID, 102, {
        delivery_module: [
          { fulfill_unit_id: "1", tracking_no: "JX0000000001", shipment_provider_info: { name: undefined } },
          { fulfill_unit_id: "2", tracking_no: "JX0000000002", shipment_provider_info: { name: "SPX Express" } },
        ],
        logistics_info_module: [{ fulfill_unit_id: "2", logistics_detail_item: { timestamp: "1765265400000", display_msg: " Tiba di gudang " } }],
      }),
    )!;

    expect(read.courier).toBe("SPX Express");
    expect(read.tracking).toEqual([
      { number: "JX0000000001", latest: undefined, latestAt: undefined },
      { number: "JX0000000002", latest: "Tiba di gudang", latestAt: 1765265400n },
    ]);
  });

  it("reads times as text or numbers — seconds, and the tracking line's milliseconds", () => {
    expect(tiktokSeconds("1765162800")).toBe(1765162800);
    expect(tiktokSeconds(1765162800)).toBe(1765162800);
    expect(tiktokSeconds(" 1765162800 ")).toBe(1765162800);
    expect(tiktokSeconds("0")).toBeUndefined();
    expect(tiktokSeconds("-5")).toBeUndefined();
    expect(tiktokSeconds(null)).toBeUndefined();
    expect(tiktokMillisToSeconds(1765265400999)).toBe(1765265400);
    expect(tiktokMillisToSeconds(undefined)).toBeUndefined();
  });
});

describe("the answers", () => {
  it("OrderInfo answers the main_order whose id IS the asked one — else not_found", () => {
    expect(tiktokOrderAnswerOf(ID2, [tiktokMainOrder(ID, 101), tiktokMainOrder(ID2, 103)]).statusCode).toBe(103);

    let err: ConnectError | undefined;
    try {
      tiktokOrderAnswerOf(ID, [tiktokMainOrder(ID2, 101)]);
    } catch (e) {
      err = ConnectError.from(e);
    }
    expect(err?.code).toBe(Code.NotFound);
    expect(err?.rawMessage).toBe(`Seller Center does not give order ${ID} (0 no such order in its answer)`);
  });

  it("ExtractOrderList answers the tab, TikTok's count and each order as a row — an order without an id left out", () => {
    const answer = tiktokOrderListAnswerOf("shipped", 104, [tiktokShippedOrder(ID), tiktokMainOrder("", 102), tiktokMainOrder(ID2, 101)]);

    expect(answer).toEqual({
      tab: "shipped",
      total: 104,
      orders: [
        {
          orderId: ID,
          buyerNickname: undefined,
          status: "Dikirim",
          statusCode: 102,
          total: 134000,
          courier: "J&T Express",
          lines: [
            { name: "Kaos Polos Katun Combed 30s", quantity: 2 },
            { name: "Topi Kanvas", quantity: 1 },
          ],
        },
        expect.objectContaining({ orderId: ID2, status: "Perlu dikirim", statusCode: 101, courier: undefined }),
      ],
    });
    expect(tiktokOrderListAnswerOf("all", "many", [tiktokMainOrder(ID, 101)]).total).toBe(1);
  });
});

describe("the answers → the side panel", () => {
  const order = create(TiktokOrderSchema, tiktokOrderOf(tiktokShippedOrder(ID))!);

  it("draws a TikTok order as the panel's one order view — its number the id, the nickname where Shopee's username is", () => {
    expect(tiktokOrderReadOf(order)).toEqual({
      orderSn: ID,
      buyerUsername: undefined,
      customerName: undefined,
      customerPhone: undefined,
      address: { line: undefined, desa: undefined, kecamatan: undefined, kabupaten: "Kab. Contoh", provinsi: "Jawa Timur", kodePos: undefined },
      lines: [
        { name: "Kaos Polos Katun Combed 30s", variation: "Hitam, L", quantity: 2, unitPrice: 45000 },
        { name: "Topi Kanvas", variation: undefined, quantity: 1, unitPrice: 44000 },
      ],
      platformTotal: 134000,
      orderedAt: TIKTOK_ORDERED_AT,
      shipBy: TIKTOK_SHIP_BY,
      courier: "J&T Express",
      tracking: [{ number: "JX0000000001", latest: "Paket sedang diantar ke alamat penerima.", latestAt: Math.trunc(TIKTOK_TRACKED_AT_MS / 1000) }],
      status: "Dikirim",
    });
  });

  it("an order page: reading → order-loading; answered → order; failed → unread; any other page → other", () => {
    const url = tiktokOrderUrl(ID);

    expect(tiktokPanelPageOf(url, { isPending: true })).toEqual({ kind: "order-loading", url, orderId: ID });
    expect(tiktokPanelPageOf(url, { isPending: false, data: { order } })).toMatchObject({ kind: "order", read: { orderSn: ID } });
    expect(tiktokPanelPageOf(url, { isPending: true, error: new Error("x") })).toEqual({ kind: "unread", url, orderId: ID });
    expect(tiktokPanelPageOf(url, { isPending: false, data: { order: undefined } })).toEqual({ kind: "unread", url, orderId: ID });
    expect(tiktokPanelPageOf("https://seller-id.tokopedia.com/homepage", { isPending: true })).toEqual({ kind: "other" });
    expect(tiktokPanelPageOf(undefined, { isPending: true })).toEqual({ kind: "other" });
  });

  it("the list: an answer → listed (its own tab, refreshing while another reads); not signed in; failed; loading", () => {
    const url = "https://seller-id.tokopedia.com/order?tab=shipped";
    const data = create(ExtractOrderListResponseSchema, tiktokOrderListAnswerOf("shipped", 8, [tiktokShippedOrder(ID)]));

    expect(tiktokOrderListPageOf(url, "all", { data, error: null, isFetching: true, isPending: false })).toEqual({
      kind: "order-list",
      url,
      tab: "shipped",
      refreshing: true,
      list: {
        kind: "listed",
        list: {
          tab: "shipped",
          total: 8,
          orders: [
            {
              orderId: ID,
              orderSn: ID,
              buyerUsername: undefined,
              status: "Dikirim",
              total: 134000,
              courier: "J&T Express",
              lines: [
                { name: "Kaos Polos Katun Combed 30s", quantity: 2 },
                { name: "Topi Kanvas", quantity: 1 },
              ],
            },
          ],
        },
      },
    });

    const notSignedIn = new ConnectError("not signed in to Seller Centre (x)", Code.FailedPrecondition);
    expect(tiktokOrderListPageOf(url, "shipped", { data: undefined, error: notSignedIn, isFetching: false, isPending: true }).kind).toBe("order-list");
    expect(tiktokOrderListPageOf(url, "shipped", { data: undefined, error: notSignedIn, isFetching: false, isPending: true })).toMatchObject({
      list: { kind: "not-signed-in" },
    });
    expect(
      tiktokOrderListPageOf(url, "shipped", { data: undefined, error: new ConnectError("no", Code.Unavailable), isFetching: false, isPending: true }),
    ).toMatchObject({ list: { kind: "failed" }, tab: "shipped" });
    expect(tiktokOrderListPageOf(url, "shipped", { data: undefined, error: null, isFetching: true, isPending: true })).toMatchObject({
      list: { kind: "loading" },
      refreshing: false,
    });
  });

  it("reads a tab word it does not know as all", () => {
    const data = create(ExtractOrderListResponseSchema, { tab: "someday", total: 0, orders: [] });

    expect(tiktokOrderListReadOf(data).tab).toBe("all");
  });
});
