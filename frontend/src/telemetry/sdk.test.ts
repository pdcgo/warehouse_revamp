import { InMemorySpanExporter } from "@opentelemetry/sdk-trace";
import type { ReadableSpan } from "@opentelemetry/sdk-trace";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { BrowserSpanExporter, HELD_LIMIT, KEEPALIVE_BYTES, TRACES_PATH } from "./exporter";
import {
  attachSink,
  configureRecorder,
  endCall,
  leave,
  openVisitIds,
  recordClick,
  resetRecorder,
  setPage,
  startCall,
} from "./recorder";
import { browserResource } from "./resource";
import { SCOPE, createSdkSink } from "./sdk";

// THE OPENTELEMETRY WEB SDK'S HALF (the-browser-records-and-exports-its-own-spans): each finished record becomes an SDK
// span with the record's own ids, parent, times, events and status, and the exporter sends them to POST /v1/traces as
// OTLP/HTTP JSON with the session token — held while signed out, sent with the first token (point 2).
// `npm run test:unit` (plain Node).

const T0 = Date.UTC(2026, 11, 11, 3, 0, 0);
const NS = 1_000_000n;

type Fetch = typeof globalThis.fetch;

interface Posted {
  url: string;
  authorization: string | null;
  keepalive: boolean | undefined;
  body: OtlpRequest;
}

interface OtlpValue {
  stringValue?: string;
  boolValue?: boolean;
  intValue?: number | string;
  arrayValue?: { values: OtlpValue[] };
}

interface OtlpSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: number;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes: { key: string; value: OtlpValue }[];
  events: { name: string; timeUnixNano: string; attributes: { key: string; value: OtlpValue }[] }[];
  status: { code?: number; message?: string };
}

interface OtlpRequest {
  resourceSpans: {
    resource: { attributes: { key: string; value: OtlpValue }[] };
    scopeSpans: { scope: { name: string }; spans: OtlpSpan[] }[];
  }[];
}

function recordingFetch(posted: Posted[]): Fetch {
  return async (input, init) => {
    const body = new TextDecoder().decode(init?.body as Uint8Array);
    posted.push({
      url: String(input),
      authorization: new Headers(init?.headers).get("authorization"),
      keepalive: init?.keepalive,
      body: JSON.parse(body) as OtlpRequest,
    });

    return new Response("{}", { status: 200 });
  };
}

const spansOf = (request: OtlpRequest): OtlpSpan[] => request.resourceSpans.flatMap((r) => r.scopeSpans.flatMap((s) => s.spans));

const attr = (list: { key: string; value: OtlpValue }[], key: string): OtlpValue | undefined =>
  list.find((a) => a.key === key)?.value;

let clock = T0;
let token: string | null = null;

beforeEach(() => {
  clock = T0;
  token = null;
  resetRecorder();
  configureRecorder({ now: () => clock, credential: () => token });
});

afterEach(() => {
  resetRecorder();
});

describe("a record becomes an SDK span with its own ids, parent, times and events", () => {
  it("the visit is the root, the call its child (CLIENT), a click and an error moments on the visit, a failure ERROR", async () => {
    const memory = new InMemorySpanExporter();
    const sink = createSdkSink({ resource: { "service.name": "app_web" }, exporter: memory });
    attachSink(sink);

    setPage({ path: "/outbound/orders/1", route: "/outbound/orders/:orderId", params: { orderId: "1" } });
    const visit = openVisitIds()!;
    clock += 10;
    const call = startCall("warehouse.selling.v1.OrderService", "OrderCreate", false);
    clock += 250;
    endCall(call, { code: "unavailable", message: "dial tcp: connection refused", isError: true });
    clock += 40;
    recordClick("order-create-submit");
    clock += 1_000;
    leave();
    await sink.provider.forceFlush();

    const spans = memory.getFinishedSpans();
    const root = spans.find((s) => s.name === "/outbound/orders/:orderId")!;
    const child = spans.find((s) => s.name === "warehouse.selling.v1.OrderService/OrderCreate")!;

    expect(root.spanContext()).toMatchObject({ traceId: visit.traceId, spanId: visit.spanId });
    expect(root.parentSpanContext).toBeUndefined();
    expect(child.spanContext()).toMatchObject({ traceId: visit.traceId, spanId: call.spanId });
    expect(child.parentSpanContext?.spanId).toBe(visit.spanId);
    expect(child.kind).toBe(2); // SpanKind.CLIENT
    expect(root.kind).toBe(0); // SpanKind.INTERNAL
    expect(child.status).toEqual({ code: 2, message: "dial tcp: connection refused" });
    expect(child.attributes).toMatchObject({ "rpc.method": "OrderCreate", "page.route": "/outbound/orders/:orderId" });

    // Times as recorded, to the millisecond.
    const ms = (t: [number, number]) => t[0] * 1000 + t[1] / 1e6;
    expect(ms(root.startTime)).toBe(T0);
    expect(ms(root.endTime)).toBe(T0 + 1_300);
    expect(ms(child.startTime)).toBe(T0 + 10);
    expect(ms(child.endTime)).toBe(T0 + 260);
    expect(root.events.map((e) => [e.name, e.attributes, ms(e.time)])).toEqual([
      ["click", { "click.test_id": "order-create-submit" }, T0 + 300],
    ]);
    expect(child.instrumentationScope.name).toBe(SCOPE);
    expect(root.resource.attributes["service.name"]).toBe("app_web");
  });

  it("a timer's call is a root span of its own trace", async () => {
    const memory = new InMemorySpanExporter();
    const sink = createSdkSink({ resource: {}, exporter: memory });
    attachSink(sink);

    setPage({ path: "/", route: "/", params: {} });
    const tick = startCall("warehouse.notification.v1.NotificationService", "NotificationUnreadCount", true);
    endCall(tick);
    await sink.provider.forceFlush();

    const [span] = memory.getFinishedSpans();
    expect(span.spanContext().traceId).toBe(tick.traceId);
    expect(span.spanContext().traceId).not.toBe(openVisitIds()!.traceId);
    expect(span.parentSpanContext).toBeUndefined();
  });
});

describe("the exporter — POST /v1/traces, OTLP/HTTP JSON, with the token", () => {
  /** A sink over the real SDK and the real exporter, sending through `fetch`. */
  function exportingTo(fetch: Fetch) {
    const credentials = new WeakMap<ReadableSpan, string>();
    const exporter = new BrowserSpanExporter({
      url: "http://api.test",
      token: () => token,
      credentialOf: (span) => credentials.get(span),
      fetch,
    });
    const resource = browserResource("app_web", { userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/131" }, "abc123def456");
    const sink = createSdkSink({ resource, exporter, credentials });
    attachSink(sink);

    return { sink, exporter };
  }

  it("sends the visit and its call in one trace, the person's token in the header, hex ids, the resource's browser and build", async () => {
    const posted: Posted[] = [];
    const { sink } = exportingTo(recordingFetch(posted));
    token = "tok-A";

    setPage({ path: "/outbound/orders/1", route: "/outbound/orders/:orderId", params: { orderId: "1" } });
    const visit = openVisitIds()!;
    const call = startCall("warehouse.selling.v1.OrderService", "OrderGet", false);
    clock += 5;
    endCall(call);
    clock += 5;
    leave();
    await sink.provider.forceFlush();

    expect(posted).toHaveLength(1);
    const [post] = posted;
    expect(post.url).toBe(`http://api.test${TRACES_PATH}`);
    expect(post.authorization).toBe("Bearer tok-A");
    expect(post.keepalive).toBe(true);

    const spans = spansOf(post.body);
    const root = spans.find((s) => s.spanId === visit.spanId)!;
    const child = spans.find((s) => s.spanId === call.spanId)!;
    expect(root.traceId).toBe(visit.traceId);
    expect(root.traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(root.parentSpanId ?? "").toBe("");
    expect(child.traceId).toBe(visit.traceId);
    expect(child.parentSpanId).toBe(visit.spanId);
    expect(BigInt(child.startTimeUnixNano)).toBe(BigInt(T0) * NS);
    expect(BigInt(child.endTimeUnixNano)).toBe(BigInt(T0 + 5) * NS);
    expect(attr(root.attributes, "page.param.orderId")?.stringValue).toBe("1");

    const resource = post.body.resourceSpans[0].resource.attributes;
    expect(attr(resource, "service.name")?.stringValue).toBe("app_web");
    expect(attr(resource, "service.version")?.stringValue).toBe("abc123def456");
    expect(attr(resource, "browser.mobile")?.boolValue).toBe(false);
    expect(attr(resource, "user_agent.original")?.stringValue).toContain("Chrome/131");
    // Nothing the SDK would add by itself (telemetry.sdk.*, process.*): the server would only drop it.
    expect(resource.map((a) => a.key).sort()).toEqual(["browser.mobile", "service.name", "service.version", "user_agent.original"]);
  });

  it("SIGNED OUT: held until the first token, then sent with it", async () => {
    const posted: Posted[] = [];
    const { sink, exporter } = exportingTo(recordingFetch(posted));

    setPage({ path: "/login", route: "/login", params: {} });
    endCall(startCall("warehouse.user.v1.AuthService", "Login", false));
    await sink.provider.forceFlush();

    expect(posted).toHaveLength(0);
    expect(exporter.heldCount()).toBe(1);

    // Signing in navigates away: the /login visit ends with the new token.
    token = "tok-new";
    setPage({ path: "/", route: "/", params: {} });
    await sink.provider.forceFlush();

    expect(posted).toHaveLength(1);
    expect(posted[0].authorization).toBe("Bearer tok-new");
    expect(spansOf(posted[0].body).map((s) => s.name).sort()).toEqual(["/login", "warehouse.user.v1.AuthService/Login"]);
    expect(exporter.heldCount()).toBe(0);
  });

  it("an EMPTY token is no token: held, never sent as a bare `Bearer`", async () => {
    const posted: Posted[] = [];
    const { sink, exporter } = exportingTo(recordingFetch(posted));
    token = "";

    setPage({ path: "/login", route: "/login", params: {} });
    endCall(startCall("warehouse.user.v1.AuthService", "Login", false));
    leave();
    await sink.provider.forceFlush();

    expect(posted).toHaveLength(0);
    expect(exporter.heldCount()).toBe(2);
  });

  it("a tab closed signed out sends nothing — what was held is dropped with it", async () => {
    const posted: Posted[] = [];
    const { sink, exporter } = exportingTo(recordingFetch(posted));

    setPage({ path: "/login", route: "/login", params: {} });
    recordClick("login-form-submit");
    leave(); // pagehide
    await sink.provider.forceFlush();

    expect(posted).toHaveLength(0);
    expect(exporter.heldCount()).toBe(1);
  });

  it(`holds at most ${HELD_LIMIT} signed-out spans`, async () => {
    const posted: Posted[] = [];
    const { sink, exporter } = exportingTo(recordingFetch(posted));

    setPage({ path: "/login", route: "/login", params: {} });
    for (let i = 0; i < HELD_LIMIT + 10; i++) {
      endCall(startCall("warehouse.user.v1.AuthService", "Login", false));
    }
    await sink.provider.forceFlush();

    expect(exporter.heldCount()).toBe(HELD_LIMIT);
  });

  it("a person's spans go out under THEIR token, never under the next sign-in's", async () => {
    const posted: Posted[] = [];
    const { sink } = exportingTo(recordingFetch(posted));

    token = "tok-A";
    setPage({ path: "/", route: "/", params: {} });
    endCall(startCall("warehouse.user.v1.AuthService", "Logout", false));
    token = null;
    setPage({ path: "/login", route: "/login", params: {} });
    token = "tok-B";
    await sink.provider.forceFlush();

    expect(posted.map((p) => p.authorization)).toEqual(["Bearer tok-A"]);
    expect(spansOf(posted[0].body).map((s) => s.name).sort()).toEqual(["/", "warehouse.user.v1.AuthService/Logout"]);
  });

  it("a body over the keepalive budget is split until each part fits", async () => {
    const posted: Posted[] = [];
    const { sink } = exportingTo(recordingFetch(posted));
    token = "tok";

    setPage({ path: "/", route: "/", params: {} });
    for (let i = 0; i < 400; i++) {
      const call = startCall("warehouse.selling.v1.OrderService", "OrderGet", true);
      endCall(call, { code: "internal", message: "x".repeat(300), isError: true });
    }
    await sink.provider.forceFlush();

    expect(posted.length).toBeGreaterThan(1);
    expect(posted.every((p) => p.keepalive === true)).toBe(true);
    expect(posted.reduce((n, p) => n + spansOf(p.body).length, 0)).toBe(400);
    expect(KEEPALIVE_BYTES).toBeLessThan(64 * 1024);
  });

  it("a send that fails is dropped — never retried, never thrown", async () => {
    const tries: string[] = [];
    const { sink } = exportingTo(async (input) => {
      tries.push(String(input));

      throw new TypeError("Failed to fetch");
    });
    token = "tok";

    setPage({ path: "/", route: "/", params: {} });
    leave();
    await sink.provider.forceFlush();
    await sink.provider.forceFlush();

    expect(tries).toHaveLength(1);
  });
});

describe("the browser's resource", () => {
  it("names the browser, the device kind and the build — Client Hints when the browser has them", () => {
    const phone = browserResource(
      "app_extension",
      {
        userAgent: "Mozilla/5.0 (Linux; Android 14) Mobile Chrome/131",
        userAgentData: { brands: [{ brand: "Chromium", version: "131" }], mobile: true, platform: "Android" },
      },
      "dev",
    );

    expect(phone).toEqual({
      "service.name": "app_extension",
      "service.version": "dev",
      "user_agent.original": "Mozilla/5.0 (Linux; Android 14) Mobile Chrome/131",
      "browser.mobile": true,
      "browser.brands": ["Chromium 131"],
      "browser.platform": "Android",
    });
    expect(browserResource("app_web", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari" })["browser.mobile"]).toBe(true);
  });
});
