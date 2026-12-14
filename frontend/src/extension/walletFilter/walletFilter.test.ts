import { describe, expect, it } from "vitest";

import { WALLET_PAGE_MATCHES } from "../buildManifest";
import type { WalletPageRuntime } from "../platform";
import type { PageWindow } from "../serviceClients/protocol";
import { WALLET_TRANSACTIONS_PATH } from "../shopee/settlementReader";
import { startWalletFilterBridge } from "./bridge";
import { hookWalletRequests } from "./pageHook";
import type { HookedWindow } from "./pageHook";
import {
  ASK_KIND,
  FILTER_KIND,
  NOTE_SOURCE,
  filterFromTab,
  isWalletPageUrl,
  walletFilterOfBody,
} from "./protocol";
import type { FilterMessage } from "./protocol";

// THE WALLET PAGE'S FILTER (penyelesaian-lists-shopees-income, its 🔄 *On the wallet page, Penyelesaian follows the page's
// filter*): the MAIN-world hook (pageHook.ts) on a FAKE wallet page whose own fetch and XMLHttpRequest answer made-up
// transactions, the isolated bridge (bridge.ts) on the same window with a fake runtime, and the panel's rule for a
// message (protocol.ts `filterFromTab`). The window copies each posted message as the browser does (structuredClone) and
// delivers it after the post returns, with `event.source` = the window that posted. Made-up values only.

const WALLET_PAGE = "https://seller.shopee.co.id/portal/finance/wallet/shopeepay";
const ORIGIN = "https://seller.shopee.co.id";
const LIST_URL = `${ORIGIN}${WALLET_TRANSACTIONS_PATH}?SPC_CDS=made-up-cds&SPC_CDS_VER=2`;

/** "Transaksi Keluar" + Terapkan: 25 of the page's 50 types (made-up order of real-looking ids). */
const OUT_TYPES = [402, 401, 404, 405, 460, 406, 407, 408, 412, 415, 416, 417, 411, 461, 413, 414, 418, 419, 464, 462, 463, 465, 4001, 4000, 801];
/** 1 Dec 2026 00:00 WIB … 5 Dec 2026 23:59:59 WIB. */
const DEC_1 = 1_796_058_000;
const DEC_5_END = 1_796_489_999;

const body = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ wallet_provider: 0, begin_time: DEC_1, end_time: DEC_5_END, transaction_types: OUT_TYPES, limit: 20, ...over });
const FILTER = { begin_time: DEC_1, end_time: DEC_5_END, transaction_types: OUT_TYPES };
/** The page's own answer — what it must still get. */
const ANSWER = { error: 0, error_msg: "", data: { transactions: [{ transaction_id: "7700000000000000101" }], next_cursor: "", pagination: { has_more: false } } };

type Listener = (event: MessageEvent) => void;

/** The fake page's own XMLHttpRequest `open` and `send` — put back on the prototype for each page, before its hook. */
function pageOpen(this: FakeXhr, ...args: unknown[]) {
  this.opened = args;
}

function pageSend(this: FakeXhr, ...args: unknown[]) {
  this.sent = args;
  setTimeout(() => {
    this.responseText = JSON.stringify(ANSWER);
    this.onload?.();
  }, 0);
}

/** One XMLHttpRequest of the fake page: records its own open/send and answers the page's `onload` with ANSWER. */
class FakeXhr {
  opened: unknown[] = [];
  sent: unknown[] = [];
  responseText = "";
  onload: (() => void) | null = null;
  declare open: typeof pageOpen;
  declare send: typeof pageSend;
}

/** The fake wallet page: its own fetch (recording each call and its `this`), its XMLHttpRequest, its window messages. */
class FakePage implements HookedWindow, PageWindow {
  readonly location = { href: WALLET_PAGE, origin: ORIGIN };
  readonly posted: { message: unknown; targetOrigin: string }[] = [];
  readonly fetchCalls: { self: unknown; args: unknown[] }[] = [];
  readonly XMLHttpRequest = FakeXhr as unknown as HookedWindow["XMLHttpRequest"];
  private readonly listeners = new Set<Listener>();
  fetch: HookedWindow["fetch"];

  constructor() {
    FakeXhr.prototype.open = pageOpen;
    FakeXhr.prototype.send = pageSend;
    const calls = this.fetchCalls;
    this.fetch = async function (this: unknown, ...args: unknown[]) {
      calls.push({ self: this, args });

      return new Response(JSON.stringify(ANSWER), { headers: { "content-type": "application/json" } });
    } as HookedWindow["fetch"];
  }

  addEventListener(_type: "message", listener: Listener) {
    this.listeners.add(listener);
  }

  removeEventListener(_type: "message", listener: Listener) {
    this.listeners.delete(listener);
  }

  postMessage(message: unknown, targetOrigin: string) {
    const copy: unknown = structuredClone(message);

    this.posted.push({ message: copy, targetOrigin });
    this.deliver(copy, this);
  }

  /** A message event as the browser delivers it — after the post returns; `source` the posting window. */
  deliver(data: unknown, source: unknown) {
    setTimeout(() => {
      for (const listener of [...this.listeners]) listener({ data, source } as MessageEvent);
    }, 0);
  }

  /** The notes the hook posted. */
  notes() {
    return this.posted.map((p) => p.message).filter((m) => (m as { source?: unknown }).source === NOTE_SOURCE);
  }
}

/** Lets every queued post and promise settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

/** A fake chrome.runtime for the bridge: what it sent, and the panel's ask delivered as Chrome would. */
function fakeRuntime() {
  const sent: unknown[] = [];
  let answer: ((message: unknown) => unknown) | undefined;
  const runtime: WalletPageRuntime = {
    send: (message) => void sent.push(structuredClone(message)),
    onTabMessage: (a) => {
      answer = a;

      return () => {
        answer = undefined;
      };
    },
  };

  return { runtime, sent, ask: (message: unknown = { kind: ASK_KIND }) => answer?.(message) };
}

describe("the wallet page's hook — reads the page's own list request, never changes it", () => {
  it("fetch: a list request's filter is posted to the page's own origin — begin, end and the types, nothing else", async () => {
    const page = new FakePage();
    hookWalletRequests(page);
    const init = { method: "POST", body: body(), credentials: "include" as const };

    const res = await page.fetch(LIST_URL, init);

    await settle();
    expect(page.notes()).toEqual([{ source: NOTE_SOURCE, filter: FILTER }]);
    expect(page.posted[0]!.targetOrigin).toBe(ORIGIN);
    // Passed on unchanged: the page's own fetch got the very same arguments, and the page its own answer.
    expect(page.fetchCalls).toHaveLength(1);
    expect(page.fetchCalls[0]!.args[0]).toBe(LIST_URL);
    expect(page.fetchCalls[0]!.args[1]).toBe(init);
    expect(init.body).toBe(body());
    expect(await res.json()).toEqual(ANSWER);
  });

  it("fetch: the page's own `this` reaches its fetch", async () => {
    const page = new FakePage();
    hookWalletRequests(page);

    await page.fetch(LIST_URL, { method: "POST", body: body() });

    expect(page.fetchCalls[0]!.self).toBe(page);
  });

  it("fetch: a body carrying a cursor is the page loading more — the same filter, nothing posted; the page still gets its answer", async () => {
    const page = new FakePage();
    hookWalletRequests(page);

    const res = await page.fetch(LIST_URL, { method: "POST", body: body({ cursor: "cur-made-up-page-2" }) });

    await settle();
    expect(page.notes()).toEqual([]);
    expect(await res.json()).toEqual(ANSWER);
  });

  it("fetch: a cursor of \"\", 0 or null asks the first page — a new filter", async () => {
    for (const cursor of ["", 0, null]) {
      const page = new FakePage();
      hookWalletRequests(page);

      await page.fetch(LIST_URL, { method: "POST", body: body({ cursor }) });

      await settle();
      expect(page.notes(), `cursor ${JSON.stringify(cursor)}`).toEqual([{ source: NOTE_SOURCE, filter: FILTER }]);
    }
  });

  it("fetch: other addresses, another site's same path and bodies that are not the filter post nothing — each answered", async () => {
    const page = new FakePage();
    hookWalletRequests(page);

    const asked = [
      page.fetch(`${ORIGIN}/api/v4/seller/local_wallet/get_wallet_balance`, { method: "POST", body: body() }),
      page.fetch(`https://example.test${WALLET_TRANSACTIONS_PATH}`, { method: "POST", body: body() }),
      page.fetch(LIST_URL, { method: "POST", body: "not json" }),
      page.fetch(LIST_URL, { method: "POST", body: JSON.stringify({ begin_time: DEC_1 }) }),
      page.fetch(LIST_URL, { method: "POST", body: body({ transaction_types: [] }) }),
      page.fetch(LIST_URL),
    ];

    for (const res of await Promise.all(asked)) expect(await res.json()).toEqual(ANSWER);
    await settle();
    expect(page.notes()).toEqual([]);
    expect(page.fetchCalls).toHaveLength(6);
  });

  it("fetch: a Request's body is read from a clone — the page's own Request reaches its fetch unread", async () => {
    const page = new FakePage();
    hookWalletRequests(page);
    const request = new Request(LIST_URL, { method: "POST", body: body() });

    await page.fetch(request);

    await settle();
    expect(page.notes()).toEqual([{ source: NOTE_SOURCE, filter: FILTER }]);
    const passed = page.fetchCalls[0]!.args[0] as Request;
    expect(passed).toBe(request);
    expect(passed.bodyUsed).toBe(false);
    expect(await passed.text()).toBe(body());
  });

  it("fetch: a failure of ours is swallowed — the page's request goes on and is answered", async () => {
    const page = new FakePage();
    hookWalletRequests(page);
    page.postMessage = () => {
      throw new Error("made-up failure");
    };

    const res = await page.fetch(LIST_URL, { method: "POST", body: body() });

    expect(await res.json()).toEqual(ANSWER);
    expect(page.fetchCalls).toHaveLength(1);
  });

  it("XMLHttpRequest: a list request's filter is posted; open and send reach the page's own with the same arguments", async () => {
    const page = new FakePage();
    hookWalletRequests(page);
    const xhr = new (page.XMLHttpRequest as unknown as typeof FakeXhr)();
    const answered = new Promise<string>((resolve) => {
      xhr.onload = () => resolve(xhr.responseText);
    });

    (xhr as unknown as XMLHttpRequest).open("POST", LIST_URL, true);
    (xhr as unknown as XMLHttpRequest).send(body());

    expect(xhr.opened).toEqual(["POST", LIST_URL, true]);
    expect(xhr.sent).toEqual([body()]);
    expect(JSON.parse(await answered)).toEqual(ANSWER);
    await settle();
    expect(page.notes()).toEqual([{ source: NOTE_SOURCE, filter: FILTER }]);
  });

  it("XMLHttpRequest: a cursor body and another address post nothing — both answered", async () => {
    const page = new FakePage();
    hookWalletRequests(page);
    const more = new (page.XMLHttpRequest as unknown as typeof FakeXhr)() as unknown as XMLHttpRequest & FakeXhr;
    const other = new (page.XMLHttpRequest as unknown as typeof FakeXhr)() as unknown as XMLHttpRequest & FakeXhr;
    const answers = [more, other].map((x) => new Promise<void>((resolve) => (x.onload = () => resolve())));

    more.open("POST", new URL(LIST_URL));
    more.send(body({ cursor: "cur-made-up-page-2" }));
    other.open("GET", `${ORIGIN}/api/selleraccount/shop_info/`);
    other.send();

    await Promise.all(answers);
    await settle();
    expect(page.notes()).toEqual([]);
    expect(more.opened[1]).toBeInstanceOf(URL);
  });

  it("a relative address on the page's own site counts", async () => {
    const page = new FakePage();
    hookWalletRequests(page);

    await page.fetch(`${WALLET_TRANSACTIONS_PATH}?SPC_CDS=made-up-cds`, { method: "POST", body: body() });

    await settle();
    expect(page.notes()).toHaveLength(1);
  });
});

describe("walletFilterOfBody", () => {
  it("keeps begin, end and the types only — a copy", () => {
    expect(walletFilterOfBody(body())).toEqual(FILTER);
    expect(walletFilterOfBody(body({ cursor: "c" }))).toBeUndefined();
    expect(walletFilterOfBody(body({ begin_time: "1764522000" }))).toBeUndefined();
    expect(walletFilterOfBody(body({ transaction_types: [101, "x"] }))).toBeUndefined();
    expect(walletFilterOfBody({ begin_time: DEC_1 })).toBeUndefined();
  });
});

describe("the wallet page's bridge — keeps the last filter, tells the extension, answers the panel's ask", () => {
  it("a note from the page's own window is sent at once, numbered; the ask answers the last", async () => {
    const page = new FakePage();
    const { runtime, sent, ask } = fakeRuntime();
    startWalletFilterBridge({ win: page, runtime });

    expect(ask()).toBeNull();

    page.postMessage({ source: NOTE_SOURCE, filter: FILTER }, ORIGIN);
    await settle();
    const later = { ...FILTER, begin_time: DEC_1 - 86_400 * 30 };
    page.postMessage({ source: NOTE_SOURCE, filter: later }, ORIGIN);
    await settle();

    expect(sent).toEqual([
      { kind: FILTER_KIND, filter: FILTER, seq: 1 },
      { kind: FILTER_KIND, filter: later, seq: 2 },
    ]);
    expect(ask()).toEqual({ kind: FILTER_KIND, filter: later, seq: 2 });
  });

  it("the same filter again (Terapkan pressed again) is a new request: sent with the next number", async () => {
    const page = new FakePage();
    const { runtime, sent } = fakeRuntime();
    startWalletFilterBridge({ win: page, runtime });

    page.postMessage({ source: NOTE_SOURCE, filter: FILTER }, ORIGIN);
    page.postMessage({ source: NOTE_SOURCE, filter: FILTER }, ORIGIN);
    await settle();

    expect((sent as FilterMessage[]).map((m) => m.seq)).toEqual([1, 2]);
  });

  it("a frame's note, another shape and a broken filter are not read: nothing sent, the ask still null", async () => {
    const page = new FakePage();
    const { runtime, sent, ask } = fakeRuntime();
    startWalletFilterBridge({ win: page, runtime });
    // Proof the page's messages do arrive: a listener of the page's own.
    const arrived: unknown[] = [];
    page.addEventListener("message", (event) => void arrived.push(event.data));

    page.deliver({ source: NOTE_SOURCE, filter: FILTER }, { frame: true });
    page.postMessage({ source: "san-warehouse-extension/service-client/call", id: "1", service: "x", method: "y", request: {} }, ORIGIN);
    page.postMessage({ source: NOTE_SOURCE, filter: { ...FILTER, end_time: "soon" } }, ORIGIN);
    page.postMessage({ kind: FILTER_KIND, filter: FILTER, seq: 9 }, ORIGIN);
    await settle();

    expect(arrived).toHaveLength(4);
    expect(sent).toEqual([]);
    expect(ask()).toBeNull();
  });

  it("answers only the ask — another message to the tab gets no reply", () => {
    const page = new FakePage();
    const { runtime, ask } = fakeRuntime();
    startWalletFilterBridge({ win: page, runtime });

    expect(ask({ kind: "something-else" })).toBeUndefined();
    expect(ask("swx-wallet-filter-ask")).toBeUndefined();
  });

  it("the stop: no more notes read, no more asks answered", async () => {
    const page = new FakePage();
    const { runtime, sent, ask } = fakeRuntime();
    const stop = startWalletFilterBridge({ win: page, runtime });

    stop();
    page.postMessage({ source: NOTE_SOURCE, filter: FILTER }, ORIGIN);
    await settle();

    expect(sent).toEqual([]);
    expect(ask()).toBeUndefined();
  });

  it("hook and bridge on one page: the page's own fetch of its list reaches the extension; its loading more does not", async () => {
    const page = new FakePage();
    const { runtime, sent } = fakeRuntime();
    startWalletFilterBridge({ win: page, runtime });
    hookWalletRequests(page);

    await page.fetch(LIST_URL, { method: "POST", body: body() });
    await page.fetch(LIST_URL, { method: "POST", body: body({ cursor: "cur-made-up-page-2" }) });
    await settle();

    expect(sent).toEqual([{ kind: FILTER_KIND, filter: FILTER, seq: 1 }]);
  });
});

describe("the panel's rule for a message", () => {
  const message: FilterMessage = { kind: FILTER_KIND, filter: FILTER, seq: 3 };

  it("takes a filter only from the wallet tab it follows", () => {
    expect(filterFromTab(message, 9, 9)).toEqual(message);
    expect(filterFromTab(message, 7, 9)).toBeUndefined();
    expect(filterFromTab(message, undefined, 9)).toBeUndefined();
    expect(filterFromTab(message, 9, undefined)).toBeUndefined();
    expect(filterFromTab({ ...message, seq: 0 }, 9, 9)).toBeUndefined();
    expect(filterFromTab({ kind: ASK_KIND }, 9, 9)).toBeUndefined();
  });

  it("a wallet page is the content scripts' match, and only that", () => {
    expect(WALLET_PAGE_MATCHES).toEqual(["https://seller.shopee.co.id/portal/finance/wallet/*"]);
    expect(isWalletPageUrl(WALLET_PAGE)).toBe(true);
    expect(isWalletPageUrl(`${WALLET_PAGE}?tab=x`)).toBe(true);
    for (const url of [undefined, "https://seller.shopee.co.id/portal/finance/income", "https://seller.shopee.co.id/portal/sale/order/1", "https://example.test/portal/finance/wallet/shopeepay"]) {
      expect(isWalletPageUrl(url), String(url)).toBe(false);
    }
  });
});

