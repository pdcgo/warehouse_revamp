import { Code, ConnectError, createRouterTransport } from "@connectrpc/connect";
import type { ConnectRouter } from "@connectrpc/connect";
import { describe, expect, it, vi } from "vitest";

import { ShopeeOrderService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import type { OrderInfoRequest } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import type { BackgroundTabs } from "../platform";
import { servedRoutes } from "../services/routes";
import { SERVED_SERVICES } from "../services/served";
import { startBridge } from "./bridge";
import { createServiceClients } from "./pageClient";
import type { CallLog, RpcMethod, ServiceClient } from "./pageClient";
import { ANSWER_SOURCE, CALL_SOURCE } from "./protocol";
import type { PageWindow } from "./protocol";

// THE DEV COPY'S PAGE CLIENTS — `window.shopeeOrderServiceClient` (the-dev-copy-puts-serviceclient-in-the-page, the
// owner's name): the MAIN-world page clients (pageClient.ts) and the isolated-world bridge (bridge.ts) on one FAKE page
// window, the bridge calling the service worker's routes through `createRouterTransport` — no Chrome. The window copies
// each posted message as the browser does (structuredClone) and delivers it after the post returns, with
// `event.source` = the window that posted.

const ORDER_PAGE = "https://seller.shopee.co.id/portal/sale/order/123456789";
const PRODUCT_PAGE = "https://seller.shopee.co.id/portal/product/1";
const SHOPEE = "san_warehouse_extension.shopee.v1.ShopeeOrderService";

type Listener = (event: MessageEvent) => void;

class FakeWindow implements PageWindow {
  readonly location = { href: ORDER_PAGE, origin: "https://seller.shopee.co.id" };
  /** Every message posted to this window, and the origin it was posted to. */
  readonly posted: { message: unknown; targetOrigin: string }[] = [];
  private readonly listeners = new Set<Listener>();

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

  /** The posted messages carrying `source`. */
  sent(source: string) {
    return this.posted.map((p) => p.message).filter((m) => (m as { source?: unknown }).source === source);
  }
}

/** Every console call a client made, in order. */
function recordingLog() {
  const lines: unknown[][] = [];
  const log: CallLog = {
    groupCollapsed: (...a: unknown[]) => void lines.push(["groupCollapsed", ...a]),
    groupEnd: () => void lines.push(["groupEnd"]),
    log: (...a: unknown[]) => void lines.push(["log", ...a]),
    error: (...a: unknown[]) => void lines.push(["error", ...a]),
  };

  return { lines, log };
}

/** A clock answering 1000, then 1812, … — each call's group says how long it took. */
function steppingClock(...times: number[]) {
  let i = 0;

  return () => times[Math.min(i++, times.length - 1)]!;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

/** ShopeeOrderService's page client on `win`. */
function shopeeClient(win: PageWindow, log: CallLog = recordingLog().log, now?: () => number): ServiceClient {
  return createServiceClients({ win, services: SERVED_SERVICES, log, now }).shopeeOrderServiceClient!;
}

function orderInfo(client: ServiceClient): RpcMethod {
  return client.OrderInfo!;
}

/** ShopeeOrderService answered by `orderInfo` — every request it received recorded. */
function fakeService(impl: (req: OrderInfoRequest) => Promise<object>) {
  const received: OrderInfoRequest[] = [];
  const routes = (router: ConnectRouter) =>
    router.service(ShopeeOrderService, {
      async orderInfo(req) {
        received.push(req);

        return impl(req);
      },
    });

  return { received, transport: createRouterTransport(routes) };
}

/** A call as the page client posts it. */
const call = (id: string, request: unknown = { url: ORDER_PAGE }, method = "OrderInfo", service = SHOPEE) => ({
  source: CALL_SOURCE,
  id,
  service,
  method,
  request,
});

const madeUpOrder = {
  order: {
    orderId: "123456789",
    orderSn: "240101ABCDEF12",
    buyerUsername: "pembeli.contoh",
    customerName: "Budi Contoh",
    lines: [{ name: "Kaos Polos", variation: "Hitam, L", quantity: 2, unitPrice: 45000 }],
    platformTotal: 90000,
    orderedAt: 1704067200n,
    courier: "SPX Standard",
  },
};

/** The same order in proto JSON — what a page client answers (int64 as a string). */
const madeUpOrderJson = {
  order: {
    orderId: "123456789",
    orderSn: "240101ABCDEF12",
    buyerUsername: "pembeli.contoh",
    customerName: "Budi Contoh",
    lines: [{ name: "Kaos Polos", variation: "Hitam, L", quantity: 2, unitPrice: 45000 }],
    platformTotal: 90000,
    orderedAt: "1704067200",
    courier: "SPX Standard",
  },
};

describe("the page clients (window.shopeeOrderServiceClient)", () => {
  it("one global per served service, named from its descriptor, with its RPCs by proto name — nothing flat", () => {
    const clients = createServiceClients({ win: new FakeWindow(), services: SERVED_SERVICES });

    expect(Object.keys(clients)).toEqual([
      "shopeeOrderServiceClient",
      "shopeeSettlementServiceClient",
      "tiktokOrderServiceClient",
      "tiktokSettlementServiceClient",
    ]);
    // ShopeeSettlementService (#276) got its own global by itself — the served list is the one place it was added.
    expect(Object.keys(clients.shopeeSettlementServiceClient!)).toEqual(["ExtractSettlementList"]);
    expect(Object.keys(clients.shopeeOrderServiceClient!)).toEqual(["OrderInfo", "ExtractOrderList", "ShopUsername"]);
    // So did TikTok Shop's skeleton (#312) — and the settlement detail (#311) joined its global by itself.
    expect(Object.keys(clients.tiktokOrderServiceClient!)).toEqual(["ShopIdentity", "OrderInfo", "ExtractOrderList"]);
    expect(Object.keys(clients.tiktokSettlementServiceClient!)).toEqual(["ExtractSettlementList", "ExtractSettlementDetail"]);
    expect(typeof clients.shopeeOrderServiceClient!.OrderInfo).toBe("function");
  });

  it("OrderInfo() with no argument posts this page's address; with one, the request as given — to this origin", async () => {
    const win = new FakeWindow();
    const client = shopeeClient(win);

    void orderInfo(client)();
    void orderInfo(client)({ url: PRODUCT_PAGE });

    expect(win.posted).toEqual([
      { message: call("1", { url: ORDER_PAGE }), targetOrigin: win.location.origin },
      { message: call("2", { url: PRODUCT_PAGE }), targetOrigin: win.location.origin },
    ]);
  });

  it("resolves with the answer of its own id only — another window's, another shape or another id is not read", async () => {
    const win = new FakeWindow();
    const frame = new FakeWindow();
    const client = shopeeClient(win);
    const settled = vi.fn();

    void orderInfo(client)().then(settled, settled);
    win.deliver({ source: ANSWER_SOURCE, id: "1", ok: true, response: { forged: "from a frame" } }, frame);
    win.deliver({ source: "someone-else", id: "1", ok: true, response: { forged: "wrong source" } }, win);
    win.deliver({ source: ANSWER_SOURCE, id: "1", ok: "yes", response: { forged: "wrong shape" } }, win);
    win.deliver({ source: ANSWER_SOURCE, id: "2", ok: true, response: { forged: "another call" } }, win);
    await settle();
    expect(settled).not.toHaveBeenCalled();

    win.deliver({ source: ANSWER_SOURCE, id: "1", ok: true, response: madeUpOrderJson }, win);
    await vi.waitFor(() => expect(settled).toHaveBeenCalledWith(madeUpOrderJson));
  });

  it("logs ONE collapsed group per call, labelled by the global: the time taken, the request, then the answer", async () => {
    const win = new FakeWindow();
    const { lines, log } = recordingLog();
    const client = shopeeClient(win, log, steppingClock(1000, 1812));

    const pending = orderInfo(client)();
    win.deliver({ source: ANSWER_SOURCE, id: "1", ok: true, response: madeUpOrderJson }, win);

    await expect(pending).resolves.toEqual(madeUpOrderJson);
    expect(lines).toEqual([
      ["groupCollapsed", "[shopeeOrderServiceClient] OrderInfo — 812 ms"],
      ["log", "request", { url: ORDER_PAGE }],
      ["log", "answer", madeUpOrderJson],
      ["groupEnd"],
    ]);
  });

  it("rejects an error answer with an Error carrying the Connect code name and the service's message, logged", async () => {
    const win = new FakeWindow();
    const { lines, log } = recordingLog();
    const client = shopeeClient(win, log, steppingClock(5, 9));

    const pending = orderInfo(client)({ url: PRODUCT_PAGE });
    win.deliver({ source: ANSWER_SOURCE, id: "1", ok: false, error: { code: "invalid_argument", message: "not an order" } }, win);

    const error = await pending.then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ code: "invalid_argument", message: "not an order" });
    expect(lines).toEqual([
      ["groupCollapsed", "[shopeeOrderServiceClient] OrderInfo — 4 ms"],
      ["log", "request", { url: PRODUCT_PAGE }],
      ["error", "error", error],
      ["groupEnd"],
    ]);
  });

  it("a request the browser cannot copy rejects at once and leaves nothing waiting", async () => {
    const win = new FakeWindow();

    await expect(orderInfo(shopeeClient(win))({ url: () => ORDER_PAGE })).rejects.toThrow();
    expect(win.posted).toEqual([]);
  });
});

describe("the bridge", () => {
  it("turns the page's JSON into the request message, calls the service, and answers its response as JSON", async () => {
    const win = new FakeWindow();
    const service = fakeService(async () => madeUpOrder);
    startBridge({ win, transport: service.transport, services: SERVED_SERVICES });

    win.postMessage(call("7"), win.location.origin);

    await vi.waitFor(() => expect(win.sent(ANSWER_SOURCE)).toHaveLength(1));
    expect(service.received).toHaveLength(1);
    expect(service.received[0]!.$typeName).toBe("san_warehouse_extension.shopee.v1.OrderInfoRequest");
    expect(service.received[0]!.url).toBe(ORDER_PAGE);
    expect(win.sent(ANSWER_SOURCE)).toEqual([{ source: ANSWER_SOURCE, id: "7", ok: true, response: madeUpOrderJson }]);
    expect(win.posted.at(-1)?.targetOrigin).toBe(win.location.origin);
  });

  it("answers a failed call with the Connect code's name and the service's own message", async () => {
    const win = new FakeWindow();
    const service = fakeService(async () => {
      throw new ConnectError("not signed in to Seller Centre (shop_info answered code 2)", Code.FailedPrecondition);
    });
    startBridge({ win, transport: service.transport, services: SERVED_SERVICES });

    win.postMessage(call("8"), win.location.origin);

    await vi.waitFor(() => expect(win.sent(ANSWER_SOURCE)).toHaveLength(1));
    expect(win.sent(ANSWER_SOURCE)).toEqual([
      {
        source: ANSWER_SOURCE,
        id: "8",
        ok: false,
        error: { code: "failed_precondition", message: "not signed in to Seller Centre (shop_info answered code 2)" },
      },
    ]);
  });

  it("a service + method that is no served RPC gets an unimplemented answer — and NO call", async () => {
    const win = new FakeWindow();
    const service = fakeService(async () => madeUpOrder);
    startBridge({ win, transport: service.transport, services: SERVED_SERVICES });

    const forged = [
      call("a", undefined, "DeleteEverything"),
      call("b", undefined, "orderInfo"),
      call("c", undefined, "constructor"),
      call("d", undefined, "OrderInfo", "san_warehouse_extension.shopee.v1.OtherService"),
      call("e", undefined, "OrderInfo", "shopeeOrderServiceClient"),
    ];
    for (const message of forged) win.postMessage(message, win.location.origin);

    await vi.waitFor(() => expect(win.sent(ANSWER_SOURCE)).toHaveLength(forged.length));
    expect(service.received).toEqual([]);
    for (const answer of win.sent(ANSWER_SOURCE)) {
      expect(answer).toMatchObject({ ok: false, error: { code: "unimplemented", message: expect.stringContaining(`served: ${SHOPEE}.OrderInfo`) } });
    }
  });

  it("a request that is not the RPC's request in JSON gets invalid_argument — and NO call", async () => {
    const win = new FakeWindow();
    const service = fakeService(async () => madeUpOrder);
    startBridge({ win, transport: service.transport, services: SERVED_SERVICES });

    win.postMessage(call("1", { url: 5 }), win.location.origin);
    win.postMessage(call("2", { link: ORDER_PAGE }), win.location.origin);

    await vi.waitFor(() => expect(win.sent(ANSWER_SOURCE)).toHaveLength(2));
    expect(service.received).toEqual([]);
    expect(win.sent(ANSWER_SOURCE)).toEqual([
      expect.objectContaining({ id: "1", ok: false, error: expect.objectContaining({ code: "invalid_argument" }) }),
      expect.objectContaining({ id: "2", ok: false, error: expect.objectContaining({ code: "invalid_argument" }) }),
    ]);
  });

  it("reads no message from another window, and none of another shape — no answer, no call", async () => {
    const win = new FakeWindow();
    const frame = new FakeWindow();
    const service = fakeService(async () => madeUpOrder);
    startBridge({ win, transport: service.transport, services: SERVED_SERVICES });

    const good = call("1");
    win.deliver(good, frame);
    win.deliver(good, null);
    const { service: _service, ...noService } = good;
    void _service;
    for (const forged of [
      { ...good, source: "another-extension" },
      { ...good, id: 1 },
      { ...good, id: "" },
      { ...good, method: ["OrderInfo"] },
      noService,
      { source: CALL_SOURCE, id: "1", service: SHOPEE, method: "OrderInfo" },
      { source: ANSWER_SOURCE, id: "1", ok: true, response: {} },
      "OrderInfo",
      null,
    ]) {
      win.deliver(forged, win);
    }

    await settle();
    expect(service.received).toEqual([]);
    expect(win.posted).toEqual([]);
  });

  it("stops reading when stopped", async () => {
    const win = new FakeWindow();
    const service = fakeService(async () => madeUpOrder);
    const stop = startBridge({ win, transport: service.transport, services: SERVED_SERVICES });

    stop();
    win.postMessage(call("1"), win.location.origin);

    await settle();
    expect(service.received).toEqual([]);
    expect(win.sent(ANSWER_SOURCE)).toEqual([]);
  });
});

describe("the page clients end to end — the page client, the bridge and the service worker's own routes", () => {
  /** The routes' tabs: the order page opens as tab 1, the reader answers `read`. */
  function tabsReading(read: unknown): BackgroundTabs & { opened: string[] } {
    const opened: string[] = [];

    return {
      opened,
      open: async (url) => {
        opened.push(url);

        return 1;
      },
      find: async () => undefined,
      loaded: async () => ORDER_PAGE,
      run: async () => read as never,
      close: async () => {},
    };
  }

  it("OrderInfo() on an order page answers that order as JSON; on a product page it rejects invalid_argument, no tab", async () => {
    const win = new FakeWindow();
    // The page reader's answer (shopee/pageReader.ts): signed in, get_one_order's fields.
    const tabs = tabsReading({ signedIn: true, found: true, order: { order_sn: "240101ABCDEF12", total_price: 90000 } });
    startBridge({ win, transport: createRouterTransport(servedRoutes(tabs)), services: SERVED_SERVICES });
    const { lines, log } = recordingLog();
    const client = shopeeClient(win, log);

    const answer = await orderInfo(client)();
    expect(tabs.opened).toEqual([ORDER_PAGE]);
    expect(answer).toEqual({ order: { orderId: "123456789", orderSn: "240101ABCDEF12", platformTotal: 90000 } });

    const refused = await orderInfo(client)({ url: PRODUCT_PAGE }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(refused).toBeInstanceOf(Error);
    expect(refused).toMatchObject({ code: "invalid_argument" });
    expect((refused as Error).message).toContain("not a Shopee Seller Centre order page");
    expect((refused as Error).message).not.toContain("[invalid_argument]");
    expect(tabs.opened).toEqual([ORDER_PAGE]);
    expect(lines.filter((l) => l[0] === "groupCollapsed")).toHaveLength(2);
  });

  it("ShopUsername() — on the page by itself — sends {} and answers the shop as JSON, its int64 id a string", async () => {
    const win = new FakeWindow();
    // The account reader's answer (shopee/accountReader.ts): signed in, user_info's user_name, shop_info's id and name.
    const tabs = tabsReading({
      signedIn: true,
      user_info: { code: 0, message: "", data: { user_name: "toko.contoh" } },
      shop_info: { data: { shop_id: 880000001, name: "Toko Contoh" } },
    });
    startBridge({ win, transport: createRouterTransport(servedRoutes(tabs)), services: SERVED_SERVICES });
    const { lines, log } = recordingLog();

    const answer = await shopeeClient(win, log).ShopUsername!();

    expect(answer).toEqual({ username: "toko.contoh", shopId: "880000001", shopName: "Toko Contoh" });
    expect(win.sent(CALL_SOURCE)).toMatchObject([{ service: SHOPEE, method: "ShopUsername", request: {} }]);
    // No Seller Centre tab is open here (`find` finds none): Seller Centre's home was opened for the read.
    expect(tabs.opened).toEqual(["https://seller.shopee.co.id/"]);
    expect(lines.filter((l) => l[0] === "groupCollapsed")).toHaveLength(1);
  });

  it("shopeeSettlementServiceClient.ExtractSettlementList({ flow }) — by itself — answers the wallet as JSON, int64 times strings", async () => {
    const win = new FakeWindow();
    // The wallet reader's answer (shopee/settlementReader.ts): signed in, one made-up money-out transaction and more.
    const tabs = tabsReading({
      signedIn: true,
      given: true,
      nextCursor: "cur-wallet-2",
      hasMore: true,
      transactions: [
        { transaction_id: "7700000000000004000", transaction_type: 4000, money_flow: 3, amount: -45_000, create_time: 1_795_100_000, comment: "" },
        { transaction_id: "7700000000000000101", transaction_type: 101, money_flow: 2, amount: 90_000, create_time: 1_795_000_000, order_sn: "261201SWXW0301" },
      ],
    });
    startBridge({ win, transport: createRouterTransport(servedRoutes(tabs)), services: SERVED_SERVICES });
    const { lines, log } = recordingLog();
    const client = createServiceClients({ win, services: SERVED_SERVICES, log }).shopeeSettlementServiceClient!;

    const answer = await client.ExtractSettlementList!({ flow: "SETTLEMENT_FLOW_OUT" });

    expect(answer).toEqual({
      settlements: [
        { transactionId: "7700000000000004000", transactionType: 4000, label: "Penarikan", flow: "SETTLEMENT_FLOW_OUT", amount: 45000, createdAt: "1795100000" },
      ],
      nextCursor: "cur-wallet-2",
    });
    expect(win.sent(CALL_SOURCE)).toMatchObject([
      { service: "san_warehouse_extension.shopee.v1.ShopeeSettlementService", method: "ExtractSettlementList", request: { flow: "SETTLEMENT_FLOW_OUT" } },
    ]);
    expect(tabs.opened).toEqual(["https://seller.shopee.co.id/"]);

    // Called bare it sends {} — this month, both ways.
    const bare = (await client.ExtractSettlementList!()) as { settlements: unknown[] };
    expect(bare.settlements).toHaveLength(2);
    expect(win.sent(CALL_SOURCE)).toMatchObject([{ request: { flow: "SETTLEMENT_FLOW_OUT" } }, { method: "ExtractSettlementList", request: {} }]);
    expect(lines.filter((l) => l[0] === "groupCollapsed")).toHaveLength(2);
  });
});
