import { Code, ConnectError, createClient } from "@connectrpc/connect";
import { createServiceWorkerTransport, serveServiceWorker } from "@wargasipil/connectrpc-service-worker";
import type { ClientRuntime, Port, ServerRuntime } from "@wargasipil/connectrpc-service-worker";
import { afterEach, describe, expect, it } from "vitest";

import { ShopeeOrderService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import type { BackgroundTabs } from "../platform";
import { shopeeOrderRoutes } from "./shopeeOrder";

// The side panel → the service worker, over the owner's @wargasipil/connectrpc-service-worker itself — loaded from the
// submodule's SOURCE through the alias (vitest.unit.config.ts) — with a fake chrome.runtime whose ports copy every
// message as JSON, as Chrome does. This is what `createRouterTransport` cannot show: the package's port protocol
// carrying OrderInfo, against this project's one copy of Connect (the `dedupe`).

type Listener<T extends unknown[]> = (...args: T) => void;

class FakeEvent<T extends unknown[]> {
  readonly listeners = new Set<Listener<T>>();
  addListener(l: Listener<T>) {
    this.listeners.add(l);
  }
  removeListener(l: Listener<T>) {
    this.listeners.delete(l);
  }
  emit(...args: T) {
    for (const l of [...this.listeners]) l(...args);
  }
}

class FakePort implements Port {
  other!: FakePort;
  readonly onMessage = new FakeEvent<[unknown, Port]>();
  readonly onDisconnect = new FakeEvent<[Port]>();
  connected = true;

  constructor(
    readonly name: string,
    readonly sender?: Port["sender"],
  ) {}

  postMessage(message: unknown) {
    const copy = JSON.parse(JSON.stringify(message ?? null)) as unknown;
    setTimeout(() => this.other.connected && this.other.onMessage.emit(copy, this.other), 0);
  }

  disconnect() {
    this.connected = false;
    setTimeout(() => {
      if (this.other.connected) {
        this.other.connected = false;
        this.other.onDisconnect.emit(this.other);
      }
    }, 0);
  }
}

/** One extension: the service worker's runtime, and the side panel's. */
function fakeExtension() {
  const id = "swxswxswxswxswxswxswxswxswxswxsw";
  const onConnect = new FakeEvent<[Port]>();
  const worker: ServerRuntime = { id, onConnect, getManifest: () => ({}) };
  const panel: ClientRuntime = {
    id,
    getManifest: () => ({}),
    connect(a?: string | { name?: string }, b?: { name?: string }) {
      const name = (typeof a === "string" ? b?.name : a?.name) ?? "";
      const mine = new FakePort(name);
      const theirs = new FakePort(name, { id, url: `chrome-extension://${id}/sidepanel.html`, origin: `chrome-extension://${id}` });
      mine.other = theirs;
      theirs.other = mine;
      setTimeout(() => onConnect.emit(theirs), 0);

      return mine;
    },
  };

  return { worker, panel };
}

/** Tabs that open, land on the URL, read nothing and close — no Chrome needed. */
function quietTabs(): BackgroundTabs & { closed: number[] } {
  const closed: number[] = [];

  return {
    closed,
    open: async () => 41,
    find: async () => undefined,
    loaded: async () => "https://seller.shopee.co.id/portal/sale/order/123456789",
    run: async <T,>() => ({ signedIn: true, found: true, order: {} }) as T,
    close: async (id) => {
      closed.push(id);
    },
  };
}

let stop: (() => void) | undefined;

afterEach(() => {
  stop?.();
  stop = undefined;
});

describe("OrderInfo over the package's chrome.runtime ports", () => {
  it("goes from the panel to the worker and back with the order's id", async () => {
    const ext = fakeExtension();
    const tabs = quietTabs();
    stop = serveServiceWorker({ routes: shopeeOrderRoutes(tabs), runtime: ext.worker }).close;
    const client = createClient(ShopeeOrderService, createServiceWorkerTransport({ runtime: ext.panel }));

    const res = await client.orderInfo({ url: "https://seller.shopee.co.id/portal/sale/order/123456789" });

    expect(res.order?.orderId).toBe("123456789");
    expect(tabs.closed).toEqual([41]);
  });

  it("carries the worker's invalid_argument back to the panel with its message", async () => {
    const ext = fakeExtension();
    stop = serveServiceWorker({ routes: shopeeOrderRoutes(quietTabs()), runtime: ext.worker }).close;
    const client = createClient(ShopeeOrderService, createServiceWorkerTransport({ runtime: ext.panel }));

    const err = await client
      .orderInfo({ url: "https://seller.shopee.co.id/portal/product/123456789" })
      .then(() => undefined, (e: unknown) => ConnectError.from(e));

    expect(err?.code).toBe(Code.InvalidArgument);
    expect(err?.rawMessage).toContain("not a Shopee Seller Centre order page");
  });
});
