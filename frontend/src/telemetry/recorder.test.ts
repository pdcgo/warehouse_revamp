import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #356's server source, read as text by Vite — no Node API, so `npm run typecheck` (browser types only) reads this file.
import receiveGo from "../../../backend/pkgs/san_tracing/receive.go?raw";
import { listen, testIdOf } from "./listeners";
import type { PageEvents } from "./listeners";
import { extensionPage, pageOf } from "./page";
import {
  EVENT_LIMIT,
  PENDING_LIMIT,
  VISIT_CAP_MS,
  attachSink,
  configureRecorder,
  endCall,
  leave,
  openVisitIds,
  pendingRecords,
  recordBrowserError,
  recordClick,
  resetRecorder,
  setPage,
  startCall,
} from "./recorder";
import type { Page, SpanRecord } from "./recorder";

// THE BROWSER'S OWN SPANS — the record (the-browser-records-and-exports-its-own-spans): one trace per page visit, its
// end rules, the 15-minute cap, a timer's call on its own trace, a call's parent, the clicks by test id, the errors, and
// the attribute list against the server's allow-list (#356). `npm run test:unit` (plain Node).

const T0 = Date.UTC(2026, 11, 11, 3, 0, 0);
const MINUTE = 60_000;

let clock = T0;
let token: string | null = null;
let sent: SpanRecord[] = [];
let flushes = 0;

const ORDER_1: Page = { path: "/outbound/orders/1", route: "/outbound/orders/:orderId", params: { orderId: "1" } };
const ORDER_2: Page = { path: "/outbound/orders/2", route: "/outbound/orders/:orderId", params: { orderId: "2" } };
const ORDERS: Page = { path: "/outbound/orders", route: "/outbound/orders", params: {} };

function useSink() {
  attachSink({
    record: (record) => sent.push(record),
    flush: () => {
      flushes++;
    },
  });
}

const visits = () => sent.filter((r) => r.kind === "visit");
const calls = () => sent.filter((r) => r.kind === "call");

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  clock = T0;
  token = null;
  sent = [];
  flushes = 0;
  resetRecorder();
  configureRecorder({ now: () => clock, credential: () => token });
});

afterEach(() => {
  resetRecorder();
  vi.useRealTimers();
});

/** Moves the recorder's clock AND the fake timers (the cap's timer) by `ms`. */
function pass(ms: number) {
  clock += ms;
  vi.advanceTimersByTime(ms);
}

describe("a visit — the trace's root, one per page", () => {
  it("opens on the page with its route pattern and one tag per path id; a call made on it is its child", () => {
    useSink();
    setPage(ORDER_1);

    const visit = openVisitIds()!;
    const call = startCall("warehouse.selling.v1.OrderService", "OrderGet", false);

    expect(call.traceId).toBe(visit.traceId);
    expect(call.parentSpanId).toBe(visit.spanId);
    expect(call.spanId).not.toBe(visit.spanId);
    expect(call.name).toBe("warehouse.selling.v1.OrderService/OrderGet");

    pass(120);
    endCall(call);
    expect(calls()).toHaveLength(1);
    expect(calls()[0].end! - calls()[0].start).toBe(120);
    // The visit is still open: it is sent only when it ends.
    expect(visits()).toHaveLength(0);
  });

  it("ends when the PATH changes — /orders/1 → /orders/2 too — and the next page opens a new trace", () => {
    useSink();
    setPage(ORDER_1);
    const first = openVisitIds()!;

    pass(5_000);
    setPage(ORDER_2);
    const second = openVisitIds()!;

    expect(visits()).toHaveLength(1);
    expect(visits()[0].traceId).toBe(first.traceId);
    expect(visits()[0].end! - visits()[0].start).toBe(5_000);
    expect(visits()[0].attributes).toEqual({ "page.route": "/outbound/orders/:orderId", "page.param.orderId": "1" });
    expect(visits()[0].name).toBe("/outbound/orders/:orderId");
    expect(second.traceId).not.toBe(first.traceId);
  });

  it("a change of only the query stays in the visit", () => {
    useSink();
    // The router hands the PATH: `?status=open` → `?status=done` leaves it as it is.
    setPage(pageOf("/outbound/orders", [{ route: { path: "/outbound/orders" }, params: {} }]));
    const before = openVisitIds()!;

    setPage(pageOf("/outbound/orders", [{ route: { path: "/outbound/orders" }, params: {} }]));

    expect(openVisitIds()).toEqual(before);
    expect(visits()).toHaveLength(0);
  });

  it("ends when the tab is hidden or closed — sent then — and the next call on the page opens a new visit with the same page tag", () => {
    useSink();
    setPage(ORDER_1);
    const first = openVisitIds()!;

    leave();

    expect(visits()).toHaveLength(1);
    expect(flushes).toBe(1);
    expect(openVisitIds()).toBeUndefined();

    const call = startCall("warehouse.selling.v1.OrderService", "OrderGet", false);
    const again = openVisitIds()!;

    expect(again.traceId).not.toBe(first.traceId);
    expect(call.traceId).toBe(again.traceId);
    expect(call.attributes["page.route"]).toBe("/outbound/orders/:orderId");
  });

  it("calls made before the page was known stay in the visit, which takes the page's tags", () => {
    useSink();
    const early = startCall("warehouse.user.v1.AuthService", "CheckAccess", false);
    const visit = openVisitIds()!;

    setPage(ORDERS);

    expect(openVisitIds()).toEqual(visit);
    expect(early.parentSpanId).toBe(visit.spanId);
    leave();
    expect(visits()[0].name).toBe("/outbound/orders");
    expect(visits()[0].attributes["page.route"]).toBe("/outbound/orders");
  });

  it("the first visit of a tab can start when the page began to load", () => {
    useSink();
    setPage(ORDERS, T0 - 800);
    leave();

    expect(visits()[0].start).toBe(T0 - 800);
  });
});

describe("a visit lasts at most 15 minutes from its start", () => {
  it("is ended by its cap, and the next call on the same page starts a new visit trace with the same page tag", () => {
    useSink();
    setPage(ORDER_1);
    const first = openVisitIds()!;

    pass(VISIT_CAP_MS - 1);
    expect(openVisitIds()).toEqual(first);
    expect(visits()).toHaveLength(0);

    pass(1);
    expect(openVisitIds()).toBeUndefined();
    expect(visits()).toHaveLength(1);
    expect(visits()[0].end! - visits()[0].start).toBe(15 * MINUTE);

    pass(3 * MINUTE);
    const call = startCall("warehouse.selling.v1.OrderService", "OrderGet", false);
    const second = openVisitIds()!;

    expect(second.traceId).not.toBe(first.traceId);
    expect(call.traceId).toBe(second.traceId);
    expect(call.attributes["page.route"]).toBe("/outbound/orders/:orderId");
    expect(call.attributes["page.param.orderId"]).toBe("1");
  });

  it("counts from the visit's start — a first visit started at the page load ends 15 minutes after that", () => {
    useSink();
    setPage(ORDERS, T0 - 2 * MINUTE);

    pass(13 * MINUTE - 1);
    expect(visits()).toHaveLength(0);
    pass(1);
    expect(visits()).toHaveLength(1);
    expect(visits()[0].end! - visits()[0].start).toBe(15 * MINUTE);
  });

  it("is 15 minutes — the owner's figure, which replaced 30", () => {
    expect(VISIT_CAP_MS).toBe(15 * MINUTE);
  });

  it("a path change before the cap ends the visit there, and the old cap never fires", () => {
    useSink();
    setPage(ORDER_1);
    pass(MINUTE);
    setPage(ORDER_2);
    const second = openVisitIds()!;

    pass(VISIT_CAP_MS - MINUTE);
    // The first visit's cap would have fired now — the second visit is still open.
    expect(openVisitIds()).toEqual(second);
    expect(visits()).toHaveLength(1);
  });
});

describe("a timer's call is the root of its own short trace, tagged with the page", () => {
  it("has no parent and a trace of its own, and leaves the visit as it is", () => {
    useSink();
    setPage(ORDER_1);
    const visit = openVisitIds()!;

    const tick = startCall("warehouse.notification.v1.NotificationService", "NotificationUnreadCount", true);

    expect(tick.parentSpanId).toBeUndefined();
    expect(tick.traceId).not.toBe(visit.traceId);
    expect(tick.attributes["page.route"]).toBe("/outbound/orders/:orderId");
    expect(tick.attributes["page.param.orderId"]).toBe("1");
    expect(openVisitIds()).toEqual(visit);
  });

  it("does not reopen an ended visit", () => {
    useSink();
    setPage(ORDER_1);
    leave();

    startCall("warehouse.notification.v1.NotificationService", "NotificationUnreadCount", true);

    expect(openVisitIds()).toBeUndefined();
  });
});

describe("clicks — a moment on the visit, named by the nearest test id, never by text", () => {
  /** An element: its own test id (or none) and its parent. */
  function element(testId: string | null, parent: object | null = null): object {
    const el = {
      testId,
      parent,
      closest(this: { testId: string | null; parent: { closest?: (s: string) => unknown } | null }, selector: string): unknown {
        expect(selector).toBe("[data-testid]");
        if (this.testId !== null) {
          return { getAttribute: (name: string) => (name === "data-testid" ? this.testId : null) };
        }

        return this.parent?.closest?.call(this.parent, selector) ?? null;
      },
    };

    return el;
  }

  it("takes the clicked element's own test id, else its nearest ancestor's, else none", () => {
    const button = element("pick-queue-scan-submit");
    const icon = element(null, element(null, button));

    expect(testIdOf(button as EventTarget)).toBe("pick-queue-scan-submit");
    expect(testIdOf(icon as EventTarget)).toBe("pick-queue-scan-submit");
    expect(testIdOf(element(null) as EventTarget)).toBeUndefined();
    expect(testIdOf(null)).toBeUndefined();
    // A text node has no closest(): not recorded.
    expect(testIdOf({} as EventTarget)).toBeUndefined();
  });

  /** Fake document + window: every listener added, by type. */
  function fakePage() {
    const handlers = new Map<string, (event: unknown) => void>();
    const options = new Map<string, unknown>();
    const target = {
      addEventListener: (type: string, fn: (event: unknown) => void, opts?: unknown) => {
        handlers.set(type, fn);
        options.set(type, opts);
      },
    };
    const doc = { ...target, visibilityState: "visible" as DocumentVisibilityState };
    listen({ doc, win: target } as unknown as PageEvents);

    return { handlers, options, doc };
  }

  it("is ONE event `click` on the open visit with `click.test_id`, at the click's time; a click with no test id is not recorded", () => {
    useSink();
    setPage(ORDER_1);
    const { handlers, options } = fakePage();

    pass(1_500);
    handlers.get("click")!({ target: element(null, element("order-detail-cancel")) });
    handlers.get("click")!({ target: element(null) });
    leave();

    expect(options.get("click")).toEqual({ capture: true });
    expect(visits()[0].events).toEqual([{ name: "click", time: T0 + 1_500, attributes: { "click.test_id": "order-detail-cancel" } }]);
    // Never a span of its own.
    expect(calls()).toHaveLength(0);
  });

  it("a click after the visit ended (a hidden tab came back) opens the next visit", () => {
    useSink();
    setPage(ORDER_1);
    leave();

    recordClick("order-detail-cancel");

    expect(openVisitIds()).toBeDefined();
    leave();
    expect(visits()).toHaveLength(2);
    expect(visits()[1].events.map((e) => e.attributes["click.test_id"])).toEqual(["order-detail-cancel"]);
  });

  it(`keeps at most ${EVENT_LIMIT} moments on one visit`, () => {
    useSink();
    setPage(ORDER_1);
    for (let i = 0; i < EVENT_LIMIT + 20; i++) {
      recordClick(`row-${i}`);
    }
    leave();

    expect(visits()[0].events).toHaveLength(EVENT_LIMIT);
  });

  it("the tab hidden or closed ends the visit: visibilitychange → hidden, pagehide", () => {
    useSink();
    const { handlers, doc } = fakePage();

    setPage(ORDER_1);
    handlers.get("visibilitychange")!({});
    expect(visits()).toHaveLength(0);

    doc.visibilityState = "hidden";
    handlers.get("visibilitychange")!({});
    expect(visits()).toHaveLength(1);

    setPage(ORDER_2);
    handlers.get("pagehide")!({});
    expect(visits()).toHaveLength(2);
    expect(flushes).toBe(2);
  });
});

describe("browser errors — message and stack on the visit", () => {
  it("a window error and an unhandled rejection are `exception` events with type, message and stack", () => {
    useSink();
    setPage(ORDER_1);
    const handlers = new Map<string, (event: unknown) => void>();
    const target = { addEventListener: (type: string, fn: (event: unknown) => void) => handlers.set(type, fn) };
    listen({ doc: { ...target, visibilityState: "visible" }, win: target } as unknown as PageEvents);

    const boom = new TypeError("Cannot read properties of undefined (reading 'id')");
    handlers.get("error")!({ error: boom, message: boom.message });
    handlers.get("unhandledrejection")!({ reason: "a plain string" });
    leave();

    const [first, second] = visits()[0].events;
    expect(first.name).toBe("exception");
    expect(first.attributes["exception.type"]).toBe("TypeError");
    expect(first.attributes["exception.message"]).toBe("Cannot read properties of undefined (reading 'id')");
    expect(first.attributes["exception.stacktrace"]).toContain("TypeError");
    expect(second.attributes).toEqual({ "exception.message": "a plain string" });
  });

  it("an error event with no error object keeps its message", () => {
    useSink();
    setPage(ORDER_1);
    recordBrowserError("Script error.");
    leave();

    expect(visits()[0].events[0].attributes).toEqual({ "exception.message": "Script error." });
  });
});

describe("a call's outcome", () => {
  it("a failure keeps its Connect code and error text; a cancel is not an error", () => {
    useSink();
    setPage(ORDER_1);

    const failed = startCall("warehouse.selling.v1.OrderService", "OrderCreate", false);
    endCall(failed, { code: "unavailable", message: "dial tcp: connection refused", isError: true });
    const canceled = startCall("warehouse.selling.v1.OrderService", "OrderList", false);
    endCall(canceled, { code: "canceled", message: "the operation was aborted", isError: false });

    expect(failed.error).toBe("dial tcp: connection refused");
    expect(failed.attributes["rpc.connect_rpc.error_code"]).toBe("unavailable");
    expect(canceled.error).toBeUndefined();
    expect(canceled.attributes["rpc.connect_rpc.error_code"]).toBe("canceled");
  });

  it("ends once — a second end changes nothing", () => {
    useSink();
    const call = startCall("warehouse.selling.v1.OrderService", "OrderGet", false);
    endCall(call);
    endCall(call, { code: "internal", message: "late", isError: true });

    expect(calls()).toHaveLength(1);
    expect(call.error).toBeUndefined();
  });
});

describe("the token a span is sent with — the one held when it ended, else when it started", () => {
  it("signed in: the token; signed out at its end: the token it started under; signed out throughout: none", () => {
    useSink();
    setPage(ORDER_1);

    token = "tok-A";
    const inside = startCall("s.v1.S", "A", false);
    endCall(inside);
    const signingOut = startCall("s.v1.S", "Logout", false);
    token = null;
    endCall(signingOut);
    const signedOut = startCall("s.v1.S", "Login", false);
    endCall(signedOut);

    expect(inside.credential).toBe("tok-A");
    expect(signingOut.credential).toBe("tok-A");
    expect(signedOut.credential).toBeUndefined();
  });
});

describe("before the SDK has loaded", () => {
  it("finished records wait, and go to the SDK in order once it is there", () => {
    setPage(ORDER_1);
    const call = startCall("s.v1.S", "A", false);
    endCall(call);
    leave();

    expect(pendingRecords().map((r) => r.kind)).toEqual(["call", "visit"]);

    useSink();
    expect(sent.map((r) => r.kind)).toEqual(["call", "visit"]);
    expect(pendingRecords()).toHaveLength(0);
  });

  it(`keeps at most ${PENDING_LIMIT}, the newest`, () => {
    for (let i = 0; i < PENDING_LIMIT + 5; i++) {
      endCall(startCall("s.v1.S", `M${i}`, true));
    }

    expect(pendingRecords()).toHaveLength(PENDING_LIMIT);
    expect(pendingRecords()[PENDING_LIMIT - 1].name).toBe(`s.v1.S/M${PENDING_LIMIT + 4}`);
  });
});

describe("what a browser span carries — the attribute list (point 3)", () => {
  /** #356's allow-list, read from the server's own source: backend/pkgs/san_tracing/receive.go `browserKeys`. */
  function serverAllowList(): { keys: Set<string>; prefixes: string[] } {
    const source = receiveGo;
    const block = source.slice(source.indexOf("var browserKeys = map[string]bool{"));
    const body = block.slice(0, block.indexOf("\n}"));
    const keys = new Set([...body.matchAll(/"([a-z_.]+)":\s*true/g)].map((m) => m[1]));
    if (/AttrClickTestID:\s*true/.test(body)) {
      keys.add("click.test_id");
    }

    return { keys, prefixes: ["page.param."] };
  }

  it("every key the browser writes is one the server keeps", () => {
    useSink();
    setPage(ORDER_1);
    token = "tok";
    const call = startCall("warehouse.selling.v1.OrderService", "OrderCreate", false);
    endCall(call, { code: "internal", message: "boom", isError: true });
    recordClick("order-create-submit");
    recordBrowserError(new Error("x"));
    leave();

    const { keys, prefixes } = serverAllowList();
    expect(keys.size).toBeGreaterThan(20);

    const written = new Set<string>();
    for (const record of sent) {
      Object.keys(record.attributes).forEach((k) => written.add(k));
      record.events.forEach((e) => Object.keys(e.attributes).forEach((k) => written.add(k)));
    }

    for (const key of written) {
      expect(keys.has(key) || prefixes.some((p) => key.startsWith(p)), `${key} is on #356's allow-list`).toBe(true);
    }
  });

  it("a call: the page, its name and its outcome — never a body, a query or a URL", () => {
    useSink();
    setPage(ORDER_1);
    const call = startCall("warehouse.selling.v1.OrderService", "OrderCreate", false);
    endCall(call, { code: "internal", message: "boom", isError: true });

    expect(Object.keys(call.attributes).sort()).toEqual(
      [
        "page.param.orderId",
        "page.route",
        "rpc.connect_rpc.error_code",
        "rpc.method",
        "rpc.service",
        "rpc.system",
      ].sort(),
    );
    expect(call.attributes["rpc.system"]).toBe("connect_rpc");
  });

  it("an extension page's visit is its name and its MemoryRouter path", () => {
    useSink();
    setPage(extensionPage("sidepanel", "/"));
    leave();

    expect(visits()[0].attributes).toEqual({ "page.route": "/sidepanel" });
  });
});
