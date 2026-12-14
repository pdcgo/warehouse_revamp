import { create } from "@bufbuild/protobuf";
import type { MessageInitShape } from "@bufbuild/protobuf";
import { createRouterTransport } from "@connectrpc/connect";
import { AttachResponseSchema, BrowserService } from "@san_remote/extension/gen/san/remote/v1/remote_pb";
import type { AttachRequest, AttachResponse, ReplyRequest } from "@san_remote/extension/gen/san/remote/v1/remote_pb";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { hubBackoff, hubTransport } from "../../sanRemote/hubLink";

// THE DEV COPY'S SERVICE WORKER, composed (the-dev-copy-carries-san-remote): entries/background/dev.ts loaded as Chrome
// loads it — over a fake `chrome` and a FAKE HUB (San Remote's BrowserService served by `createRouterTransport`, handed
// to the link through `hubTransport`), so no network is touched. It proves: ONE serveServiceWorker (ours, main.ts); the
// link attaches to San Remote's default hub and announces ShopeeOrderService as a worker service; a hub rpc_call to
// OrderInfo runs through createCallHandler over OUR routes (a tab opened and closed) and comes back as rpc_reply pieces;
// a tab command runs through San Remote's carryOut; a dropped link and a changed hub address attach again.

const ORDER_SERVICE = "san_warehouse_extension.shopee.v1.ShopeeOrderService";
const SETTLEMENT_SERVICE = "san_warehouse_extension.shopee.v1.ShopeeSettlementService";
// TikTok Shop's skeleton (#312) is served too, and announced with the rest.
const TIKTOK_SERVICES = ["san_warehouse_extension.tiktok.v1.TiktokOrderService", "san_warehouse_extension.tiktok.v1.TiktokSettlementService"];
const ORDER_URL = "https://seller.shopee.co.id/portal/sale/order/123456789";

type Listener = (...args: never[]) => void;

class FakeEvent<T extends Listener> {
  readonly listeners = new Set<T>();
  addListener(l: T) {
    this.listeners.add(l);
  }
  removeListener(l: T) {
    this.listeners.delete(l);
  }
  emit(...args: Parameters<T>) {
    for (const l of [...this.listeners]) l(...args);
  }
}

function storageArea() {
  const items = new Map<string, unknown>();

  return {
    items,
    get: async (keys?: string | string[] | null) => {
      const names = keys === undefined || keys === null ? [...items.keys()] : typeof keys === "string" ? [keys] : keys;

      return Object.fromEntries(names.filter((k) => items.has(k)).map((k) => [k, items.get(k)]));
    },
    set: async (more: object) => {
      for (const [k, v] of Object.entries(more)) items.set(k, v);
    },
  };
}

/** The Chrome this service worker sees: what main.ts, our link, our OrderInfo route and San Remote's modules call. */
function fakeChrome() {
  const tabs = {
    created: [] as { url?: string; active?: boolean }[],
    removed: [] as number[],
    onUpdated: new FakeEvent<(tabId: number, change: { status?: string }, tab: { id: number; url: string }) => void>(),
  };

  const alarms = { created: [] as [string, unknown][], onAlarm: new FakeEvent<(alarm: { name: string }) => void>() };

  return {
    tabs,
    alarms,
    api: {
      runtime: {
        id: "swxdevswxdevswxdevswxdevswxdevsw",
        onConnect: new FakeEvent<Listener>(),
        onInstalled: new FakeEvent<Listener>(),
        onStartup: new FakeEvent<Listener>(),
        getManifest: () => ({ version: "0.1.0" }),
      },
      sidePanel: { setPanelBehavior: async () => undefined, setOptions: async () => undefined },
      // The toolbar icon main.ts listens to (no popup — the-icon-opens-the-panel-and-settings-is-the-extensions-page).
      action: { onClicked: new FakeEvent<Listener>() },
      storage: {
        local: storageArea(),
        session: storageArea(),
        onChanged: new FakeEvent<(changes: Record<string, unknown>, area: string) => void>(),
      },
      windows: { getLastFocused: async () => ({ id: 1 }) },
      tabs: {
        query: async () => [{ id: 7, windowId: 1, index: 0, active: true, url: "https://example.test/", title: "Stub", status: "complete" }],
        create: async (props: { url?: string; active?: boolean }) => {
          tabs.created.push(props);
          const id = 40 + tabs.created.length;
          setTimeout(() => tabs.onUpdated.emit(id, { status: "complete" }, { id, url: props.url ?? "" }), 10);

          return { id, windowId: 1, active: false };
        },
        remove: async (id: number) => {
          tabs.removed.push(id);
        },
        onUpdated: tabs.onUpdated,
        onActivated: new FakeEvent<Listener>(),
        onRemoved: new FakeEvent<Listener>(),
      },
      // The order page's reader: signed in, Seller Centre's order with no field set (the answer is the order's id alone).
      scripting: { executeScript: async () => [{ frameId: 0, result: { signedIn: true, found: true, order: {} } }] },
      alarms: {
        create: async (name: string, alarmInfo: unknown) => {
          alarms.created.push([name, alarmInfo]);
        },
        onAlarm: alarms.onAlarm,
      },
    },
  };
}

/** San Remote's hub, faked: every Attach stream it accepted (with the address it was reached at), the commands it
 *  sends down the open one, and every Reply the worker sent. */
class FakeHub {
  readonly attaches: { server: string; req: AttachRequest }[] = [];
  readonly replies: ReplyRequest[] = [];
  private queue: AttachResponse[] = [];
  private wake: (() => void) | undefined;
  private ending = false;

  send(msg: MessageInitShape<typeof AttachResponseSchema>) {
    this.queue.push(create(AttachResponseSchema, msg));
    this.wake?.();
  }

  /** Ends the open Attach stream, as a stopped hub does. */
  end() {
    this.ending = true;
    this.wake?.();
  }

  transport(server: string) {
    return createRouterTransport(({ service }) =>
      service(BrowserService, {
        attach: async function* (this: void, req, ctx) {
          hub.attaches.push({ server, req });
          hub.ending = false;
          const stop = () => hub.wake?.();
          ctx.signal.addEventListener("abort", stop);

          try {
            while (!ctx.signal.aborted && !hub.ending) {
              const next = hub.queue.shift();

              if (next) {
                yield next;
                continue;
              }

              await new Promise<void>((resolve) => (hub.wake = resolve));
              hub.wake = undefined;
            }
          } finally {
            ctx.signal.removeEventListener("abort", stop);
          }
        },
        reply: async (req) => {
          hub.replies.push(req);

          return {};
        },
      }),
    );
  }
}

const hub = new FakeHub();
const fake = fakeChrome();
const saved = { create: hubTransport.create, backoff: { ...hubBackoff } };
const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

// 60 s, not vitest's 10 s hook limit: the first import loads the worker's whole route graph (dev.ts imports main.ts),
// which a loaded PC has taken past 10 s cold.
beforeAll(async () => {
  vi.stubGlobal("chrome", fake.api);
  hubTransport.create = (server) => hub.transport(server);
  hubBackoff.firstMs = 5;
  await import("./dev");
  await vi.waitFor(() => expect(hub.attaches).toHaveLength(1));
}, 60_000);

afterAll(() => {
  hubTransport.create = saved.create;
  Object.assign(hubBackoff, saved.backoff);
  info.mockRestore();
  vi.unstubAllGlobals();
});

/** The worker's replies to one command: the rpc_reply pieces, in order. */
function piecesOf(commandId: string) {
  return hub.replies.flatMap((r) => (r.commandId === commandId && r.result.case === "rpcReply" ? [r.result.value] : []));
}

describe("the dev copy's service worker", () => {
  it("serves our routes ONCE (main.ts) and attaches to San Remote's default hub, announcing every served service", () => {
    expect(fake.api.runtime.onConnect.listeners.size).toBe(1);
    expect(hub.attaches[0]!.server).toBe("http://127.0.0.1:7476");
    expect(hub.attaches[0]!.req.services).toEqual([ORDER_SERVICE, SETTLEMENT_SERVICE, ...TIKTOK_SERVICES]);
    expect(hub.attaches[0]!.req.extensionVersion).toBe("0.1.0");
    expect(hub.attaches[0]!.req.browserId).not.toBe("");
    expect(fake.alarms.created).toEqual([["reattach", { periodInMinutes: 0.5 }]]);
  });

  it("logs the link to the console once the hub pings", async () => {
    hub.send({ commandId: "", command: { case: "ping", value: {} } });

    await vi.waitFor(() =>
      expect(info).toHaveBeenCalledWith(
        `San Remote: attached to http://127.0.0.1:7476, serving ${[ORDER_SERVICE, SETTLEMENT_SERVICE, ...TIKTOK_SERVICES].join(", ")}`,
      ),
    );
  });

  it("answers a hub rpc_call to OrderInfo through createCallHandler over our routes — the tab opened and closed", async () => {
    hub.send({
      commandId: "call-1",
      command: {
        case: "rpcCall",
        value: {
          path: `/${ORDER_SERVICE}/OrderInfo`,
          headers: [{ name: "content-type", value: "application/json" }],
          body: new TextEncoder().encode(JSON.stringify({ url: ORDER_URL })),
        },
      },
    });

    await vi.waitFor(() => expect(piecesOf("call-1").at(-1)?.part.case).toBe("end"));
    const pieces = piecesOf("call-1");
    const head = pieces[0]!.part;
    const body = pieces
      .map((p) => (p.part.case === "data" ? new TextDecoder().decode(p.part.value) : ""))
      .join("");

    expect(pieces.map((p) => p.seq)).toEqual(pieces.map((_, i) => i + 1));
    expect(head.case === "head" && head.value.status).toBe(200);
    expect(JSON.parse(body)).toEqual({ order: { orderId: "123456789" } });
    expect(fake.tabs.created).toEqual([{ url: ORDER_URL, active: false, windowId: 1 }]);
    expect(fake.tabs.removed).toEqual([41]);
  });

  it("refuses an rpc_call to a service it did not announce, without running it", async () => {
    hub.send({
      commandId: "call-2",
      command: { case: "rpcCall", value: { path: "/san.remote.extension.v1.ExtensionService/GetStatus", headers: [], body: new Uint8Array() } },
    });

    await vi.waitFor(() => expect(piecesOf("call-2").at(-1)?.part.case).toBe("error"));
    const last = piecesOf("call-2").at(-1)!.part;
    expect(last.case === "error" && last.value.code).toBe("unimplemented");
  });

  it("carries out a hub tab command with San Remote's carryOut", async () => {
    hub.send({ commandId: "tabs-1", command: { case: "listTabs", value: {} } });

    await vi.waitFor(() => expect(hub.replies.some((r) => r.commandId === "tabs-1")).toBe(true));
    const reply = hub.replies.find((r) => r.commandId === "tabs-1")!;
    expect(reply.result.case).toBe("listTabs");
    expect(reply.result.case === "listTabs" && reply.result.value.tabs.map((t) => [t.id, t.title])).toEqual([[7, "Stub"]]);
  });

  it("attaches again after the hub closed the link, and to a new address once San Remote's setting changes", async () => {
    hub.end();
    await vi.waitFor(() => expect(hub.attaches).toHaveLength(2));
    expect(hub.attaches[1]!.req.services).toEqual([ORDER_SERVICE, SETTLEMENT_SERVICE, ...TIKTOK_SERVICES]);

    await fake.api.storage.local.set({ server: "http://127.0.0.1:7999" });
    fake.api.storage.onChanged.emit({ server: { newValue: "http://127.0.0.1:7999" } }, "local");
    await vi.waitFor(() => expect(hub.attaches).toHaveLength(3));
    expect(hub.attaches[2]!.server).toBe("http://127.0.0.1:7999");

    // The "reattach" alarm while a link is up starts no second one.
    fake.alarms.onAlarm.emit({ name: "reattach" });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(hub.attaches).toHaveLength(3);
  });
});
