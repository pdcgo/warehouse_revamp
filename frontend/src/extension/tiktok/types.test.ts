import { describe, expect, it } from "vitest";

import {
  TIKTOK_ORDER_LIST_TABS,
  isTiktokOrderListUrl,
  isTiktokOrderUrl,
  tiktokOrderIdFromUrl,
  tiktokOrderListOf,
  tiktokOrderUrl,
} from "./types";

// TikTok Shop Seller Center's order addresses (the-panel-also-reads-tiktok-shop, step 2): an order page, the order list
// page and what its address asks `order/list` for — the tab table and the sub-filters the probe read in the owner's
// Seller Center. Made-up order numbers only — this repo is public.

const HOST = "https://seller-id.tokopedia.com";
const ID = "500000000000000001";

describe("tiktokOrderIdFromUrl — an order page's number", () => {
  it("reads order_no's digits, exact, on /order/detail — any other query beside it", () => {
    expect(tiktokOrderIdFromUrl(`${HOST}/order/detail?order_no=${ID}&shop_region=ID`)).toBe(ID);
    expect(tiktokOrderIdFromUrl(`${HOST}/order/detail/?shop_region=ID&order_no=${ID}#x`)).toBe(ID);
    expect(isTiktokOrderUrl(`${HOST}/order/detail?order_no=${ID}`)).toBe(true);
  });

  it("reads nothing elsewhere — another path, no or a non-digit order_no, another host or scheme", () => {
    for (const url of [
      `${HOST}/order?tab=all`,
      `${HOST}/order/detail`,
      `${HOST}/order/detail?order_no=`,
      `${HOST}/order/detail?order_no=12a4`,
      `${HOST}/order/detail/more?order_no=${ID}`,
      `https://seller-id.tiktok.com/order/detail?order_no=${ID}`,
      `https://seller-id.tokopedia.com.example.com/order/detail?order_no=${ID}`,
      `http://seller-id.tokopedia.com/order/detail?order_no=${ID}`,
      "not a url",
      undefined,
    ]) {
      expect(tiktokOrderIdFromUrl(url)).toBeUndefined();
    }
  });

  it("builds the order page a list row opens — its number, the region the page carries", () => {
    expect(tiktokOrderUrl(ID)).toBe(`${HOST}/order/detail?order_no=${ID}&shop_region=ID`);
    expect(tiktokOrderIdFromUrl(tiktokOrderUrl(ID))).toBe(ID);
  });
});

describe("tiktokOrderListOf — what the list page's address asks order/list for", () => {
  it("maps each tab to the page's own search_tab and default sort — all asks none", () => {
    expect(TIKTOK_ORDER_LIST_TABS).toEqual({
      all: { sort: "6" },
      to_ship: { searchTab: "101", sort: "11" },
      shipped: { searchTab: "102", sort: "6" },
      completed: { searchTab: "103", sort: "6" },
      pending: { searchTab: "110", sort: "6" },
      cancellation: { searchTab: "104", sort: "6" },
      fail_delivery: { searchTab: "105", sort: "6" },
    });
    expect(tiktokOrderListOf(`${HOST}/order?tab=all`)).toEqual({ tab: "all", conditions: {}, sort: "6" });
    expect(tiktokOrderListOf(`${HOST}/order?tab=shipped`)).toEqual({ tab: "shipped", conditions: { search_tab: { value: ["102"] } }, sort: "6" });
    expect(tiktokOrderListOf(`${HOST}/order?tab=to_ship`)).toEqual({ tab: "to_ship", conditions: { search_tab: { value: ["101"] } }, sort: "11" });
  });

  it("carries the address's sub-filter and sort as the page sends them", () => {
    expect(tiktokOrderListOf(`${HOST}/order?order_status[]=1&selected_sort=11&tab=to_ship`)).toEqual({
      tab: "to_ship",
      conditions: { search_tab: { value: ["101"] }, order_status: { value: ["1"] } },
      sort: "11",
    });
    expect(tiktokOrderListOf(`${HOST}/order?abnormal_pkg_tag[]=ALL_FAIL_DELIVERY&selected_sort=6&tab=fail_delivery`)).toEqual({
      tab: "fail_delivery",
      conditions: { search_tab: { value: ["105"] }, abnormal_pkg_tag: { value: ["ALL_FAIL_DELIVERY"] } },
      sort: "6",
    });
    expect(tiktokOrderListOf(`${HOST}/order?tab=completed&selected_sort=3`)?.sort).toBe("3");
  });

  it("drops a sub-filter or sort value of the wrong shape — never passes text through to Seller Center", () => {
    expect(tiktokOrderListOf(`${HOST}/order?tab=to_ship&order_status[]=1;x&order_status[]=2&abnormal_pkg_tag[]=all&selected_sort=6a`)).toEqual({
      tab: "to_ship",
      conditions: { search_tab: { value: ["101"] }, order_status: { value: ["2"] } },
      sort: "11",
    });
  });

  it("reads no tab, or one the list does not have, as all", () => {
    expect(tiktokOrderListOf(`${HOST}/order`)).toEqual({ tab: "all", conditions: {}, sort: "6" });
    expect(tiktokOrderListOf(`${HOST}/order/?tab=unpaid`)).toEqual({ tab: "all", conditions: {}, sort: "6" });
    expect(tiktokOrderListOf(`${HOST}/order?tab=toString`)?.tab).toBe("all");
  });

  it("is no list page anywhere else — an order page, another path or host", () => {
    for (const url of [`${HOST}/order/detail?order_no=${ID}`, `${HOST}/finance/transactions`, `${HOST}/orders`, "https://seller.shopee.co.id/portal/sale/order", undefined]) {
      expect(tiktokOrderListOf(url)).toBeUndefined();
      expect(isTiktokOrderListUrl(url)).toBe(false);
    }
  });
});
