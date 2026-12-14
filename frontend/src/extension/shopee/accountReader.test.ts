import { afterEach, describe, expect, it, vi } from "vitest";

import { readShopeeAccountPage } from "./accountReader";
import type { ShopeeAccountPageAnswer } from "./accountReader";
import { readShopeeOrderPage } from "./pageReader";
import type { ShopeeOrderPageWait } from "./pageReader";

// The shop account's reader runs inside a Seller Centre tab; here it runs in Node over a fake page — `document.cookie`,
// `location` and `fetch` stubbed, Seller Centre's two account reads answered with a MADE-UP shop in the real answers'
// shape. Made-up values only — this repo is public.

const HOME = { href: "https://seller.shopee.co.id/", host: "seller.shopee.co.id", pathname: "/" };
const QUICK: ShopeeOrderPageWait = { waitMs: 200, everyMs: 5 };

const SHOP_INFO = "/api/selleraccount/shop_info/";
const USER_INFO = "/api/selleraccount/user_info/";

/** Made-up account reads — more keys than the reader hands back, as the real ones (a masked phone among them). */
const USER = { code: 0, message: "", user_message: "", data: { user_id: 5550001, user_name: "toko.contoh", portrait: "img", phone: "*****01", ctime: 1, language: "id", holiday_mode_on: false, delivery_address_id: 9, tos_accepted: true } };
const SHOP = { code: 0, message: "", debug_message: "", data: { shop_id: 880000001, shop_region: "ID", name: "Toko Contoh", is_main_shop: true, official_shop: false } };

interface Stub {
  status?: number;
  body: string;
}

/** A fake page: its cookie, its address, and Seller Centre's answer per API path (a body and a status). */
function page(cookie: string, location: Partial<Location>, answers: Record<string, Stub> = {}) {
  const doc = { cookie };
  const byPath: Record<string, Stub> = {
    [SHOP_INFO]: { body: JSON.stringify(SHOP) },
    [USER_INFO]: { body: JSON.stringify(USER) },
    ...answers,
  };
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
    const answer = byPath[url.split("?")[0]!] ?? { status: 404, body: "<html>no such stub</html>" };

    return { status: answer.status ?? 200, text: async () => answer.body };
  });

  vi.stubGlobal("document", doc);
  vi.stubGlobal("location", location);
  vi.stubGlobal("fetch", fetch);

  return { doc, fetch };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("readShopeeAccountPage — the shop's account read from inside a Seller Centre page, as San Remote reads it", () => {
  it("checks the session with shop_info, then GETs user_info — the page's cookies, SPC_CDS in every query", async () => {
    const { fetch } = page("language=id; SPC_CDS=abc-123; SPC_EC=x", HOME);

    const answer = await readShopeeAccountPage(QUICK);

    expect(answer.signedIn).toBe(true);
    expect(fetch.mock.calls.map((call) => call[0])).toEqual([
      "/api/selleraccount/shop_info/?SPC_CDS=abc-123&SPC_CDS_VER=2",
      "/api/selleraccount/user_info/?SPC_CDS=abc-123&SPC_CDS_VER=2",
    ]);

    for (const call of fetch.mock.calls) {
      expect(call[1]).toEqual({ credentials: "include", headers: { accept: "application/json" } });
    }
  });

  it("reads on any Seller Centre page — an order page as well as the home page", async () => {
    page("SPC_CDS=abc-123", { href: "https://seller.shopee.co.id/portal/sale/order/123", host: "seller.shopee.co.id", pathname: "/portal/sale/order/123" });

    expect((await readShopeeAccountPage(QUICK)).signedIn).toBe(true);
  });

  it("hands back only the fields the mapping reads, raw — no phone, no portrait, no user id", async () => {
    page("SPC_CDS=abc-123", HOME);

    const answer = await readShopeeAccountPage(QUICK);

    expect(answer).toEqual({
      signedIn: true,
      user_info: { code: 0, message: "", data: { user_name: "toko.contoh" } },
      shop_info: { data: { shop_id: 880000001, name: "Toko Contoh" } },
    } satisfies ShopeeAccountPageAnswer);
    expect(JSON.stringify(answer)).not.toContain("*****01");
    expect(JSON.stringify(answer)).not.toContain("5550001");
  });

  it("hands back user_info's code and message when it does not answer code 0 — for the mapping to refuse", async () => {
    page("SPC_CDS=abc-123", HOME, { [USER_INFO]: { body: '{"code":2,"message":"not login","user_message":"x"}' } });

    expect(await readShopeeAccountPage(QUICK)).toEqual({
      signedIn: true,
      user_info: { code: 2, message: "not login", data: { user_name: undefined } },
      shop_info: { data: { shop_id: 880000001, name: "Toko Contoh" } },
    });
  });

  it("reads user_info that is not JSON as code -1, its status and start as the message", async () => {
    page("SPC_CDS=abc-123", HOME, { [USER_INFO]: { status: 502, body: "<html>Bad Gateway</html>" } });

    const answer = await readShopeeAccountPage(QUICK);

    expect(answer.signedIn && answer.user_info).toEqual({ code: -1, message: "HTTP 502: <html>Bad Gateway</html>", data: { user_name: undefined } });
  });

  it("hands back what is there when Seller Centre's data lacks keys or is not an object", async () => {
    page("SPC_CDS=abc-123", HOME, {
      [SHOP_INFO]: { body: '{"code":0,"data":"x"}' },
      [USER_INFO]: { body: '{"data":{"user_name":"toko.contoh"}}' },
    });

    expect(await readShopeeAccountPage(QUICK)).toEqual({
      signedIn: true,
      user_info: { code: -1, message: "", data: { user_name: "toko.contoh" } },
      shop_info: { data: { shop_id: undefined, name: undefined } },
    });
  });

  it("waits for SPC_CDS with timers (a background tab gets no animation frames), then sends it", async () => {
    // The wait runs on a fake clock stepped by hand: on real time, a loaded machine that stalls the event loop past
    // QUICK.waitMs ends the reader's wait before the page's cookie timer runs, and the read goes out without SPC_CDS.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const { doc, fetch } = page("", HOME);
    vi.stubGlobal("requestAnimationFrame", () => {
      throw new Error("a background tab gets no animation frames");
    });
    setTimeout(() => (doc.cookie = "SPC_CDS=late-1"), 20);

    const reading = readShopeeAccountPage(QUICK);

    await vi.advanceTimersByTimeAsync(15);
    expect(fetch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5 + QUICK.everyMs);
    await reading;

    expect(fetch).toHaveBeenCalledWith("/api/selleraccount/user_info/?SPC_CDS=late-1&SPC_CDS_VER=2", expect.anything());
  });

  it("still runs SERIALISED ALONE, as chrome.scripting.executeScript sends it — no import, no closure", async () => {
    page("SPC_CDS=abc-123", HOME);
    const alone = new Function(`return (${readShopeeAccountPage.toString()});`)() as typeof readShopeeAccountPage;

    const answer = await alone(QUICK);

    expect(answer.signedIn && answer.user_info.data.user_name).toBe("toko.contoh");
  });
});

// The account reader's sign-in check and `api()` are the order reader's, written out again (a serialised function
// carries its own helpers): both must read the same pages the same way.
describe("its sign-in check is the order reader's", () => {
  const SIGNED_OUT: [string, string, Partial<Location>, Record<string, Stub>][] = [
    ["Seller Centre's login page", "", { href: "https://seller.shopee.co.id/account/signin?next=x", host: "seller.shopee.co.id", pathname: "/account/signin" }, {}],
    ["Shopee's accounts host", "", { href: "https://accounts.shopee.co.id/seller/login", host: "accounts.shopee.co.id", pathname: "/seller/login" }, {}],
    ["shop_info not answering code 0", "SPC_CDS=abc-123", HOME, { [SHOP_INFO]: { body: '{"code":2,"message":"not login"}' } }],
    ["shop_info not JSON", "SPC_CDS=abc-123", HOME, { [SHOP_INFO]: { status: 502, body: "<html>Bad Gateway</html>" } }],
  ];

  for (const [what, cookie, location, answers] of SIGNED_OUT) {
    it(`${what}: not signed in, with the order reader's reason — and user_info never asked`, async () => {
      const { fetch } = page(cookie, location, answers);
      const account = await readShopeeAccountPage(QUICK);
      const asked = fetch.mock.calls.map((call) => call[0].split("?")[0]);

      page(cookie, location, answers);
      const order = await readShopeeOrderPage({ orderId: "123456789", ...QUICK });

      expect(account.signedIn).toBe(false);
      expect(account).toEqual(order);
      expect(asked).not.toContain(USER_INFO);
    });
  }
});
