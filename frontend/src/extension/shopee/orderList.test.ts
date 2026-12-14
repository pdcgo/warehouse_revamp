import { create } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import { describe, expect, it } from "vitest";

import { ExtractOrderListResponseSchema } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { listRupiah, orderListOf, orderListPageOf, orderListReadOf, summaryOfCard } from "./orderList";
import type { OrderListCard } from "./orderList";
import { isShopeeOrderListUrl, isShopeeOrderUrl, panelPageFor, SHOPEE_ORDER_LIST_TABS, shopeeOrderListTabOf } from "./types";

// Seller Centre's order LIST page → ExtractOrderList's answer: the address check and its `?type=` table (types.ts), and
// the pure mapping of the list reader's raw cards (orderList.ts). Made-up values only — this repo is public.

const LIST = "https://seller.shopee.co.id/portal/sale/order";

/** A made-up card in the real answer's shape: two items, paid, J&T. */
const CARD: OrderListCard = {
  card_header: { order_sn: "251204LISTA001", buyer_info: { username: "pembeli.satu" } },
  item_info_group: {
    item_info_list: [
      { item_list: [{ name: "Kaos Polos Katun", amount: 2 }], item_ext_info: { is_bundle: false } },
      { item_list: [{ name: "Topi Kanvas", amount: 1 }], item_ext_info: { is_bundle: false } },
    ],
  },
  payment_info: { total_price: 13_400_000_000 },
  status_info: { status: "Perlu Dikirim" },
  fulfilment_info: { masked_channel_name: "J&T Express" },
  order_ext_info: { order_id: 111111111, odp_url_path_query: "/portal/sale/order/111111111" },
};

describe("the order list page's address", () => {
  it("is /portal/sale/order with no digits after — any query, a trailing slash or a hash", () => {
    for (const url of [LIST, `${LIST}/`, `${LIST}?type=toship`, `${LIST}?type=unpaid&source=all`, `${LIST}#top`, `${LIST}/?type=shipping`]) {
      expect(isShopeeOrderListUrl(url)).toBe(true);
    }
  });

  it("is not an order page, another Seller Centre path, another host, plain http or nothing", () => {
    for (const url of [
      `${LIST}/123456789`,
      `${LIST}/123456789?type=all`,
      `${LIST}s`,
      `${LIST}/returns`,
      "https://seller.shopee.co.id/portal/product/list/all",
      "https://shopee.co.id/portal/sale/order",
      "http://seller.shopee.co.id/portal/sale/order",
      "",
      undefined,
    ]) {
      expect(isShopeeOrderListUrl(url)).toBe(false);
    }

    // …and the order page check does not take the list page.
    expect(isShopeeOrderUrl(LIST)).toBe(false);
    expect(isShopeeOrderUrl(`${LIST}?type=toship`)).toBe(false);
  });

  it("names its tab by ?type= — Seller Centre's order_list_tab code beside it", () => {
    expect(shopeeOrderListTabOf(`${LIST}?type=unpaid`)).toEqual({ tab: "unpaid", code: 200 });
    expect(shopeeOrderListTabOf(`${LIST}?type=toship`)).toEqual({ tab: "toship", code: 300 });
    expect(shopeeOrderListTabOf(`${LIST}?type=shipping`)).toEqual({ tab: "shipping", code: 400 });
    expect(shopeeOrderListTabOf(`${LIST}?type=completed`)).toEqual({ tab: "completed", code: 500 });
    expect(shopeeOrderListTabOf(`${LIST}?type=all`)).toEqual({ tab: "all", code: 100 });
    expect(SHOPEE_ORDER_LIST_TABS).toEqual({ all: 100, unpaid: 200, toship: 300, shipping: 400, completed: 500 });
  });

  it("reads no ?type=, an unknown one, or a prototype key as all (100)", () => {
    for (const url of [LIST, `${LIST}?type=`, `${LIST}?type=cancelled`, `${LIST}?type=refund`, `${LIST}?type=toString`, `${LIST}?type=TOSHIP`]) {
      expect(shopeeOrderListTabOf(url)).toEqual({ tab: "all", code: 100 });
    }
  });

  it("is the panel's order-list page before any answer — loading, under its tab", () => {
    expect(panelPageFor(`${LIST}?type=toship`)).toEqual({
      kind: "order-list",
      url: `${LIST}?type=toship`,
      tab: "toship",
      list: { kind: "loading" },
      refreshing: false,
    });
    expect(panelPageFor(`${LIST}/123456789`)).toEqual({ kind: "shopee-unread", url: `${LIST}/123456789` });
  });

  it("answers undefined for an address that is not the list page", () => {
    expect(shopeeOrderListTabOf(`${LIST}/123456789?type=toship`)).toBeUndefined();
    expect(shopeeOrderListTabOf(undefined)).toBeUndefined();
  });
});

describe("a card → the list's order", () => {
  it("reads the card: the page's id, the number, the buyer, Shopee's status, the courier, the items", () => {
    expect(summaryOfCard(CARD)).toEqual({
      orderId: "111111111",
      orderSn: "251204LISTA001",
      buyerUsername: "pembeli.satu",
      status: "Perlu Dikirim",
      total: 134000,
      courier: "J&T Express",
      lines: [
        { name: "Kaos Polos Katun", quantity: 2 },
        { name: "Topi Kanvas", quantity: 1 },
      ],
    });
  });

  it("divides the card's money by 100 000 — Shopee's list unit — keeping a fraction", () => {
    expect(listRupiah(13_400_000_000)).toBe(134000);
    expect(listRupiah(4_550_000)).toBe(45.5);
    expect(listRupiah(0)).toBe(0);
    expect(listRupiah("13400000000")).toBe(134000);
  });

  it("leaves a total Shopee did not give as a number absent — never a 0 the buyer did not pay", () => {
    for (const value of [undefined, null, "", "Rp 134.000", "1340****00", -100_000, Number.NaN]) {
      expect(listRupiah(value)).toBeUndefined();
    }
  });

  it("reads a * in the card's text as text — a card carries none of the buyer's own details, the * rule's fields", () => {
    const starred = summaryOfCard({
      ...CARD,
      card_header: { order_sn: "251204LISTA002", buyer_info: { username: "toko*bintang" } },
      fulfilment_info: { masked_channel_name: "J&T *Cargo*" },
      item_info_group: { item_info_list: [{ item_list: [{ name: "Kaos *Promo* Katun", amount: 1 }] }] },
    });

    expect(starred?.buyerUsername).toBe("toko*bintang");
    expect(starred?.courier).toBe("J&T *Cargo*");
    expect(starred?.lines).toEqual([{ name: "Kaos *Promo* Katun", quantity: 1 }]);
  });

  it("leaves what the card did not show absent — a blank or a non-text buyer, status, courier or name", () => {
    const blank = summaryOfCard({
      ...CARD,
      card_header: { order_sn: " ", buyer_info: { username: "" } },
      status_info: { status: 7 },
      fulfilment_info: { masked_channel_name: null },
      item_info_group: { item_info_list: [{ item_list: [{ name: "  ", amount: "2" }] }] },
    });

    expect(blank?.orderSn).toBe("");
    expect(blank?.buyerUsername).toBeUndefined();
    expect(blank?.status).toBeUndefined();
    expect(blank?.courier).toBeUndefined();
    expect(blank?.lines).toEqual([{ name: undefined, quantity: undefined }]);
  });

  it("keeps a bundle's items as lines of their own, beside the other groups' items", () => {
    const bundle = summaryOfCard({
      ...CARD,
      item_info_group: {
        item_info_list: [
          {
            item_list: [
              { name: "Paket Hemat — Kaos", amount: 1 },
              { name: "Paket Hemat — Topi", amount: 1 },
            ],
            item_ext_info: { is_bundle: true },
          },
          { item_list: [{ name: "Tas Kanvas", amount: 3 }], item_ext_info: { is_bundle: false } },
        ],
      },
    });

    expect(bundle?.lines).toEqual([
      { name: "Paket Hemat — Kaos", quantity: 1 },
      { name: "Paket Hemat — Topi", quantity: 1 },
      { name: "Tas Kanvas", quantity: 3 },
    ]);
  });

  it("takes the id from the order page path's digits (exact), else a whole order_id; a card with neither is left out", () => {
    expect(summaryOfCard({ ...CARD, order_ext_info: { order_id: 5, odp_url_path_query: "/portal/sale/order/222222222?tab=1" } })?.orderId).toBe(
      "222222222",
    );
    expect(summaryOfCard({ ...CARD, order_ext_info: { order_id: 333333333 } })?.orderId).toBe("333333333");
    expect(summaryOfCard({ ...CARD, order_ext_info: { order_id: "x", odp_url_path_query: "/portal/sale/order" } })).toBeUndefined();
    expect(summaryOfCard({ ...CARD, order_ext_info: undefined })).toBeUndefined();
  });

  it("reads a card with nothing in it as an order with no number, no lines and nothing else", () => {
    expect(summaryOfCard({ order_ext_info: { order_id: 444444444 } })).toEqual({
      orderId: "444444444",
      orderSn: "",
      buyerUsername: undefined,
      status: undefined,
      total: undefined,
      courier: undefined,
      lines: [],
    });
  });
});

describe("the tab's answer", () => {
  it("carries Shopee's count for the tab beside the page it read — 120 in the tab, 2 on this page", () => {
    const read = orderListOf("toship", 120, [CARD, { ...CARD, order_ext_info: { order_id: 222222222 } }]);

    expect(read.tab).toBe("toship");
    expect(read.total).toBe(120);
    expect(read.orders.map((o) => o.orderId)).toEqual(["111111111", "222222222"]);
  });

  it("keeps Shopee's order, leaving out a card with no id", () => {
    const read = orderListOf("all", 3, [
      { ...CARD, order_ext_info: { order_id: 3 } },
      { ...CARD, order_ext_info: {} },
      { ...CARD, order_ext_info: { order_id: 1 } },
    ]);

    expect(read.orders.map((o) => o.orderId)).toEqual(["3", "1"]);
  });

  it("answers an empty tab as no orders and Shopee's 0", () => {
    expect(orderListOf("unpaid", 0, [])).toEqual({ tab: "unpaid", total: 0, orders: [] });
  });

  it("counts the orders read when Shopee gave no whole count", () => {
    expect(orderListOf("all", undefined, [CARD]).total).toBe(1);
    expect(orderListOf("all", "120", [CARD]).total).toBe(1);
    expect(orderListOf("all", 1.5, [CARD]).total).toBe(1);
  });
});

describe("ExtractOrderList's answer → the panel's page", () => {
  const answer = create(ExtractOrderListResponseSchema, {
    tab: "toship",
    total: 120,
    orders: [{ orderId: "111111111", orderSn: "251204LISTA001", total: 134000, lines: [{ name: "Kaos Polos Katun", quantity: 2 }] }],
  });
  const read = (over: Partial<Parameters<typeof orderListPageOf>[2]>) => ({ data: undefined, error: null, isFetching: false, isPending: true, ...over });

  it("reads the answer as the panel's list — what it left unset stays undefined", () => {
    expect(orderListReadOf(answer)).toEqual({
      tab: "toship",
      total: 120,
      orders: [
        {
          orderId: "111111111",
          orderSn: "251204LISTA001",
          buyerUsername: undefined,
          status: undefined,
          total: 134000,
          courier: undefined,
          lines: [{ name: "Kaos Polos Katun", quantity: 2 }],
        },
      ],
    });
    expect(orderListReadOf(create(ExtractOrderListResponseSchema, { tab: "cancelled" })).tab).toBe("all");
  });

  it("draws an answer as listed, under the ANSWER's tab — refreshing only while a re-read runs over it", () => {
    const shown = orderListPageOf(`${LIST}?type=unpaid`, "unpaid", read({ data: answer, isPending: false }));

    expect(shown).toMatchObject({ kind: "order-list", url: `${LIST}?type=unpaid`, tab: "toship", refreshing: false });
    expect(shown.kind === "order-list" && shown.list.kind).toBe("listed");
    expect(orderListPageOf(LIST, "all", read({ data: answer, isPending: false, isFetching: true }))).toMatchObject({ refreshing: true });
  });

  it("draws failed_precondition as not signed in to Seller Centre, any other failure as failed — under the address's tab", () => {
    const notSignedIn = new ConnectError("not signed in to Seller Centre (x)", Code.FailedPrecondition);
    const busy = new ConnectError("Seller Centre does not list the toship orders (1 x)", Code.Unavailable);

    expect(orderListPageOf(LIST, "toship", read({ error: notSignedIn, isPending: false }))).toEqual({
      kind: "order-list",
      url: LIST,
      tab: "toship",
      list: { kind: "not-signed-in" },
      refreshing: false,
    });
    expect(orderListPageOf(LIST, "toship", read({ error: busy, isPending: false }))).toMatchObject({ list: { kind: "failed" } });
    expect(orderListPageOf(LIST, "toship", read({ error: new Error("worker gone"), isPending: false }))).toMatchObject({ list: { kind: "failed" } });
  });

  it("draws nothing yet as loading, under the address's tab", () => {
    expect(orderListPageOf(LIST, "completed", read({ isFetching: true }))).toEqual({
      kind: "order-list",
      url: LIST,
      tab: "completed",
      list: { kind: "loading" },
      refreshing: false,
    });
  });
});
