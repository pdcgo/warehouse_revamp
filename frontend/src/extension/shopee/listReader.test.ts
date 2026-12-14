import { afterEach, describe, expect, it, vi } from "vitest";

import { readShopeeOrderListPage } from "./listReader";
import type { ShopeeOrderListPageAnswer, ShopeeOrderListPageRun } from "./listReader";
import { orderListPage } from "../services/shopeeOrder";
import { readShopeeOrderPage } from "./pageReader";

// The order LIST page's reader runs inside a Seller Centre tab; here it runs in Node over a fake page — `document.cookie`,
// `location` and `fetch` stubbed, Seller Centre's two list reads answered with MADE-UP orders in the real answers' shape.
// Made-up values only — this repo is public.

const LIST_PAGE = { href: "https://seller.shopee.co.id/portal/sale/order?type=toship", host: "seller.shopee.co.id", pathname: "/portal/sale/order" };
const QUICK: ShopeeOrderListPageRun = { listTab: 300, toShip: true, pageSize: 40, batch: 5, waitMs: 200, everyMs: 5 };

const SHOP_INFO = "/api/selleraccount/shop_info/";
const INDEX = "/api/v3/order/search_order_list_index";
const CARDS = "/api/v3/order/get_order_list_card_list";

/** `n` made-up ids as search_order_list_index lists them. */
const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ order_id: 900000001 + i, shop_id: 7, region_id: "ID" }));

/** A made-up card for an id — more keys than the reader hands back, as the real one (the recipient among them). */
function card(orderId: number) {
  return {
    order_card: {
      card_header: { order_sn: `251204LIST${orderId % 1000}`, buyer_info: { user_id: 5, username: `pembeli.${orderId % 1000}` } },
      item_info_group: {
        item_info_list: [
          {
            item_list: [{ name: "Kaos Polos Katun", image: "img", description: "Hitam, L", amount: 2, is_wholesale: false, inner_item_ext_info: { item_id: 1, model_id: 2 } }],
            item_ext_info: { is_bundle: false },
          },
        ],
      },
      payment_info: { currency: 1, total_price: 13_400_000_000, payment_method: "x" },
      status_info: { status: "Perlu Dikirim", status_description: { description_value: "x" } },
      fulfilment_info: { masked_channel_name: "J&T Express" },
      action_info: { btn_info_list: [] },
      order_ext_info: { order_id: orderId, buyer_user_id: 5, odp_url_path_query: `/portal/sale/order/${orderId}`, seller_address: { name: "Toko Contoh" } },
      package_ext_info_list: [{ shipping_name: "Budi Contoh", shipping_phone: "081200000000", shipping_address: "Jl. Contoh Raya No. 12" }],
    },
  };
}

interface Stub {
  status?: number;
  body: string | ((request: Record<string, unknown>) => string);
}

/** Seller Centre's card read, as the real one answers: at most 5 ids a call — 6 or more → code 120410353 (read from the
 *  owner's signed-in list page: 1 and 5 ids answered, 6, 10 and 20 were refused). */
function cardsAnswer(request: Record<string, unknown>): string {
  const ids = request.order_param_list as { order_id: number }[];

  if (ids.length > 5) {
    return JSON.stringify({ code: 120410353, message: "Number of export orders is too big. ", user_message: "", data: null });
  }

  return JSON.stringify({ code: 0, data: { card_list: ids.map((p) => card(p.order_id)) } });
}

/** A fake page: its cookie, its address, and Seller Centre's answer per API path (a body — or a body made from the
 *  POSTed JSON — and a status). */
function page(cookie: string, location: Partial<Location>, answers: Record<string, Stub> = {}, total = 120, count = 23) {
  const doc = { cookie };
  const byPath: Record<string, Stub> = {
    [SHOP_INFO]: { body: '{"code":0,"data":{}}' },
    [INDEX]: { body: JSON.stringify({ code: 0, message: "", data: { index_list: ids(count), pagination: { total, page_number: 1, page_size: 40 } } }) },
    [CARDS]: { body: cardsAnswer },
    ...answers,
  };
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const answer = byPath[url.split("?")[0]!] ?? { status: 404, body: "<html>no such stub</html>" };
    const body = typeof answer.body === "function" ? answer.body(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>) : answer.body;

    return { status: answer.status ?? 200, text: async () => body };
  });

  vi.stubGlobal("document", doc);
  vi.stubGlobal("location", location);
  vi.stubGlobal("fetch", fetch);

  return { doc, fetch };
}

/** The JSON each POST to `path` carried, in order. */
const posted = (fetch: ReturnType<typeof page>["fetch"], path: string) =>
  fetch.mock.calls.filter((call) => call[0].startsWith(`${path}?`)).map((call) => JSON.parse(String(call[1]?.body)) as Record<string, unknown>);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("readShopeeOrderListPage — Seller Centre's order list read from inside the page, as San Remote reads it", () => {
  it("checks the session, then POSTs the tab's index and its cards — the page's cookies, SPC_CDS in every query", async () => {
    const { fetch } = page("language=id; SPC_CDS=abc-123; SPC_EC=x", LIST_PAGE, {}, 120, 3);

    const answer = await readShopeeOrderListPage(QUICK);

    expect(answer.signedIn && answer.listed).toBe(true);
    expect(fetch.mock.calls.map((call) => call[0])).toEqual([
      "/api/selleraccount/shop_info/?SPC_CDS=abc-123&SPC_CDS_VER=2",
      "/api/v3/order/search_order_list_index?SPC_CDS=abc-123&SPC_CDS_VER=2",
      "/api/v3/order/get_order_list_card_list?SPC_CDS=abc-123&SPC_CDS_VER=2",
    ]);
    expect(fetch.mock.calls[0]![1]).toEqual({ credentials: "include", headers: { accept: "application/json" } });
    expect(fetch.mock.calls[1]![1]).toMatchObject({
      method: "POST",
      credentials: "include",
      headers: { accept: "application/json", "content-type": "application/json" },
    });
  });

  it("asks the index for the tab's first page as the page does — the To Ship tab with order_to_ship_status: 1", async () => {
    const { fetch } = page("SPC_CDS=abc-123", LIST_PAGE);

    await readShopeeOrderListPage(QUICK);

    expect(posted(fetch, INDEX)).toEqual([
      {
        order_list_tab: 300,
        entity_type: 1,
        pagination: { from_page_number: 1, page_number: 1, page_size: 40 },
        filter: { fulfillment_type: 0, is_drop_off: 0, fulfillment_source: 0, action_filter: 0, order_to_ship_status: 1 },
      },
    ]);
  });

  it("adds no order_to_ship_status on another tab", async () => {
    const { fetch } = page("SPC_CDS=abc-123", LIST_PAGE);

    await readShopeeOrderListPage({ ...QUICK, listTab: 200, toShip: false });

    expect(posted(fetch, INDEX)[0]).toMatchObject({
      order_list_tab: 200,
      filter: { fulfillment_type: 0, is_drop_off: 0, fulfillment_source: 0, action_filter: 0 },
    });
    expect(posted(fetch, INDEX)[0]!.filter).not.toHaveProperty("order_to_ship_status");
  });

  it("asks the cards `batch` ids a call, one call after another, in the index's order — each id as the index gave it", async () => {
    const { fetch } = page("SPC_CDS=abc-123", LIST_PAGE, {}, 120, 23);
    let inFlight = 0;
    let most = 0;
    const plain = fetch.getMockImplementation()!;
    fetch.mockImplementation(async (url, init) => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      await new Promise((r) => setTimeout(r, 3));
      inFlight -= 1;

      return plain(url, init);
    });

    const answer = await readShopeeOrderListPage(QUICK);
    const calls = posted(fetch, CARDS);

    expect(calls.map((c) => (c.order_param_list as unknown[]).length)).toEqual([5, 5, 5, 5, 3]);
    expect(calls[0]).toEqual({ order_list_tab: 300, need_count_down_desc: false, order_param_list: ids(23).slice(0, 5) });
    expect(calls[4]!.order_param_list).toEqual(ids(23).slice(20));
    expect(most).toBe(1);
    expect(answer.signedIn && answer.listed && answer.cards.map((c) => c.order_ext_info?.order_id)).toEqual(ids(23).map((i) => i.order_id));
  });

  it("hands back Shopee's count and only the card fields the mapping reads, raw — no recipient, phone or address", async () => {
    page("SPC_CDS=abc-123", LIST_PAGE, {}, 120, 1);

    const answer = await readShopeeOrderListPage(QUICK);

    expect(answer).toEqual({
      signedIn: true,
      listed: true,
      total: 120,
      cards: [
        {
          card_header: { order_sn: "251204LIST1", buyer_info: { username: "pembeli.1" } },
          item_info_group: { item_info_list: [{ item_list: [{ name: "Kaos Polos Katun", amount: 2 }], item_ext_info: { is_bundle: false } }] },
          payment_info: { total_price: 13_400_000_000 },
          status_info: { status: "Perlu Dikirim" },
          fulfilment_info: { masked_channel_name: "J&T Express" },
          order_ext_info: { order_id: 900000001, odp_url_path_query: "/portal/sale/order/900000001" },
        },
      ],
    } satisfies ShopeeOrderListPageAnswer);
    expect(JSON.stringify(answer)).not.toContain("Budi Contoh");
  });

  it("answers an empty tab with no card call", async () => {
    const { fetch } = page("SPC_CDS=abc-123", LIST_PAGE, {}, 0, 0);

    expect(await readShopeeOrderListPage(QUICK)).toEqual({ signedIn: true, listed: true, total: 0, cards: [] });
    expect(posted(fetch, CARDS)).toEqual([]);
  });

  it("hands back what is there when Seller Centre's data lacks keys or is not an object", async () => {
    page("SPC_CDS=abc-123", LIST_PAGE, {
      [INDEX]: { body: '{"code":0,"data":{"index_list":[{"order_id":1}]}}' },
      [CARDS]: { body: '{"code":0,"data":{"card_list":[null,{"order_card":{"card_header":"x"}}]}}' },
    });
    const answer = await readShopeeOrderListPage(QUICK);

    expect(answer.signedIn && answer.listed && answer.total).toBeUndefined();
    expect(answer.signedIn && answer.listed && answer.cards[1]).toEqual({
      card_header: { order_sn: undefined, buyer_info: { username: undefined } },
      item_info_group: { item_info_list: [] },
      payment_info: { total_price: undefined },
      status_info: { status: undefined },
      fulfilment_info: { masked_channel_name: undefined },
      order_ext_info: { order_id: undefined, odp_url_path_query: undefined },
    });
  });

  it("answers listed: false with Seller Centre's code and message when the index does not answer code 0 — no card asked", async () => {
    const { fetch } = page("SPC_CDS=abc-123", LIST_PAGE, { [INDEX]: { body: '{"code":40001,"message":"list busy"}' } });

    expect(await readShopeeOrderListPage(QUICK)).toEqual({ signedIn: true, listed: false, call: "index", code: 40001, message: "list busy" });
    expect(posted(fetch, CARDS)).toEqual([]);
  });

  it("answers listed: false when a card call does not answer code 0 — asking no later batch", async () => {
    let calls = 0;
    const { fetch } = page("SPC_CDS=abc-123", LIST_PAGE, {
      [CARDS]: {
        body: () => {
          calls += 1;

          return calls === 2 ? '{"code":40002,"message":"cards busy"}' : '{"code":0,"data":{"card_list":[]}}';
        },
      },
    });

    expect(await readShopeeOrderListPage(QUICK)).toEqual({ signedIn: true, listed: false, call: "cards", code: 40002, message: "cards busy" });
    expect(posted(fetch, CARDS)).toHaveLength(2);
  });

  it("answers listed: false when an answer is not JSON — its status and start as the message", async () => {
    page("SPC_CDS=abc-123", LIST_PAGE, { [INDEX]: { status: 502, body: "<html>Bad Gateway</html>" } });

    expect(await readShopeeOrderListPage(QUICK)).toEqual({
      signedIn: true,
      listed: false,
      call: "index",
      code: -1,
      message: "HTTP 502: <html>Bad Gateway</html>",
    });
  });

  it("reads a whole 40-id page with ExtractOrderList's own batch: 8 card calls, none over Seller Centre's 5", async () => {
    const { fetch } = page("SPC_CDS=abc-123", LIST_PAGE, {}, 120, 40);

    const answer = await readShopeeOrderListPage({ ...QUICK, batch: orderListPage.cardBatch });
    const sizes = posted(fetch, CARDS).map((c) => (c.order_param_list as unknown[]).length);

    expect(answer.signedIn && answer.listed && answer.cards).toHaveLength(40);
    expect(sizes).toEqual([5, 5, 5, 5, 5, 5, 5, 5]);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(5);
  });

  it("is refused as Seller Centre refuses a card call over 5 ids — code 120410353, the cards call named", async () => {
    page("SPC_CDS=abc-123", LIST_PAGE, {}, 120, 12);

    expect(await readShopeeOrderListPage({ ...QUICK, batch: 6 })).toEqual({
      signedIn: true,
      listed: false,
      call: "cards",
      code: 120410353,
      message: "Number of export orders is too big. ",
    });
  });

  it("waits for SPC_CDS with timers (a background tab gets no animation frames), then sends it", async () => {
    // The wait runs on a fake clock stepped by hand: on real time, a loaded machine that stalls the event loop past
    // QUICK.waitMs ends the reader's wait before the page's cookie timer runs, and the read goes out without SPC_CDS.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const { doc, fetch } = page("", LIST_PAGE);
    vi.stubGlobal("requestAnimationFrame", () => {
      throw new Error("a background tab gets no animation frames");
    });
    setTimeout(() => (doc.cookie = "SPC_CDS=late-1"), 20);

    const reading = readShopeeOrderListPage(QUICK);

    await vi.advanceTimersByTimeAsync(15);
    expect(fetch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5 + QUICK.everyMs);
    await reading;

    expect(fetch).toHaveBeenCalledWith("/api/v3/order/search_order_list_index?SPC_CDS=late-1&SPC_CDS_VER=2", expect.anything());
  });

  it("still runs SERIALISED ALONE, as chrome.scripting.executeScript sends it — no import, no closure", async () => {
    page("SPC_CDS=abc-123", LIST_PAGE, {}, 120, 12);
    const alone = new Function(`return (${readShopeeOrderListPage.toString()});`)() as typeof readShopeeOrderListPage;

    const answer = await alone(QUICK);

    expect(answer.signedIn && answer.listed && answer.cards).toHaveLength(12);
  });
});

// The list reader's sign-in check and `api()` are the order reader's, written out again (a serialised function carries
// its own helpers): both must read the same pages the same way.
describe("its sign-in check is the order reader's", () => {
  const SIGNED_OUT: [string, string, Partial<Location>, Record<string, Stub>][] = [
    ["Seller Centre's login page", "", { href: "https://seller.shopee.co.id/account/signin?next=x", host: "seller.shopee.co.id", pathname: "/account/signin" }, {}],
    ["Shopee's accounts host", "", { href: "https://accounts.shopee.co.id/seller/login", host: "accounts.shopee.co.id", pathname: "/seller/login" }, {}],
    ["shop_info not answering code 0", "SPC_CDS=abc-123", LIST_PAGE, { [SHOP_INFO]: { body: '{"code":2,"message":"not login"}' } }],
    ["shop_info not JSON", "SPC_CDS=abc-123", LIST_PAGE, { [SHOP_INFO]: { status: 502, body: "<html>Bad Gateway</html>" } }],
  ];

  for (const [what, cookie, location, answers] of SIGNED_OUT) {
    it(`${what}: not signed in, with the order reader's reason — and nothing of the list asked`, async () => {
      const { fetch } = page(cookie, location, answers);
      const list = await readShopeeOrderListPage(QUICK);
      const listCalls = fetch.mock.calls.length;

      page(cookie, location, answers);
      const order = await readShopeeOrderPage({ orderId: "123456789", waitMs: QUICK.waitMs, everyMs: QUICK.everyMs });

      expect(list.signedIn).toBe(false);
      expect(list).toEqual(order);
      expect(listCalls).toBeLessThanOrEqual(1);
    });
  }
});
