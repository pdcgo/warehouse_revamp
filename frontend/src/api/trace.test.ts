import { Code, ConnectError, createClient, createContextValues } from "@connectrpc/connect";
import type { Interceptor } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OrderService } from "../gen/warehouse/selling/v1/order_pb";
import { attachSink, leave, openVisitIds, resetRecorder, setPage } from "../telemetry/recorder";
import type { SpanRecord } from "../telemetry/recorder";
import { rpcError } from "./rpcError";
import {
  TIMER_CALL,
  UNEXPECTED,
  claimShown,
  codeName,
  faultTraceId,
  noteShown,
  shortCode,
  tagTrace,
  traceIdOf,
  traceInterceptor,
  traceparentOf,
} from "./trace";

// THE BROWSER'S HALF OF THE TRACE — one trace per page VISIT (the-browser-records-and-exports-its-own-spans): every
// call is a span under the visit and sends its `traceparent`; a timer's call is the root of its own trace. Read off the
// REAL browser transport over a `fetch` the test decides, so the header is the one the server receives and the error
// is the one a screen gets.
//
// `npm run test:unit` (vitest.unit.config.ts — plain Node, no browser).

const BASE = "http://api.test";

/** A W3C traceparent: version 00, a 32-hex trace id, a 16-hex parent span id, flags 01 (sampled). */
const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-01$/;

type Fetch = typeof globalThis.fetch;

/** The headers a fake fetch was called with. */
function headersOf(init: RequestInit | undefined): Headers {
  return new Headers(init?.headers);
}

/** A client over the real browser transport, with the given interceptors and a fetch the test decides. */
function overFetch(fetch: Fetch, interceptors: Interceptor[] = [traceInterceptor]) {
  return createClient(OrderService, createConnectTransport({ baseUrl: BASE, fetch, interceptors }));
}

/** A fetch answering a Connect error with `code`, recording the trace id each call carried. */
function answering(code: string, seen: string[]): Fetch {
  return async (_input, init) => {
    const match = TRACEPARENT.exec(headersOf(init).get("traceparent") ?? "");
    seen.push(match?.[1] ?? "");

    return new Response(JSON.stringify({ code, message: "the server's own words" }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  };
}

async function failure(call: () => Promise<unknown>): Promise<unknown> {
  try {
    await call();
  } catch (e) {
    return e;
  }

  throw new Error("the call was expected to fail");
}

/** Connect's own code names, as the JSON error body writes them. */
const CODE_NAMES: Record<Code, string> = {
  [Code.Canceled]: "canceled",
  [Code.Unknown]: "unknown",
  [Code.InvalidArgument]: "invalid_argument",
  [Code.DeadlineExceeded]: "deadline_exceeded",
  [Code.NotFound]: "not_found",
  [Code.AlreadyExists]: "already_exists",
  [Code.PermissionDenied]: "permission_denied",
  [Code.ResourceExhausted]: "resource_exhausted",
  [Code.FailedPrecondition]: "failed_precondition",
  [Code.Aborted]: "aborted",
  [Code.OutOfRange]: "out_of_range",
  [Code.Unimplemented]: "unimplemented",
  [Code.Internal]: "internal",
  [Code.Unavailable]: "unavailable",
  [Code.DataLoss]: "data_loss",
  [Code.Unauthenticated]: "unauthenticated",
};

/** Every span the recorder finishes, in order. */
let finished: SpanRecord[] = [];

beforeEach(() => {
  resetRecorder();
  finished = [];
  attachSink({ record: (r) => finished.push(r), flush: () => undefined });
  setPage({ path: "/outbound/orders/12", route: "/outbound/orders/:orderId", params: { orderId: "12" } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetRecorder();
});

describe("the traceparent header", () => {
  it("is W3C's format, version 00 and sampled: the call's trace id, and ITS span id as the server's parent", () => {
    const traceparent = traceparentOf({ traceId: "4bf92f3577b34da6a3ce929d0e0e4736", spanId: "00f067aa0ba902b7" });

    expect(traceparent).toBe("00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01");
    expect(traceparent).toMatch(TRACEPARENT);
  });

  it("rides on every call — the VISIT's trace id on each, a NEW span id per call", async () => {
    const sent: string[] = [];
    const fetch: Fetch = async (_input, init) => {
      sent.push(headersOf(init).get("traceparent") ?? "");

      return new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });
    };
    const client = overFetch(fetch);

    await client.orderCreate({ idempotencyKey: "a", teamId: 1n });
    await client.orderCreate({ idempotencyKey: "b", teamId: 1n });
    await client.orderCreate({ idempotencyKey: "c", teamId: 1n });

    expect(sent).toHaveLength(3);
    for (const header of sent) {
      expect(header).toMatch(TRACEPARENT);
    }
    const traces = sent.map((h) => TRACEPARENT.exec(h)![1]);
    const parents = sent.map((h) => TRACEPARENT.exec(h)![2]);
    const visit = openVisitIds()!;
    // W3C forbids an all-zero id, for the trace and the parent alike.
    expect(visit.traceId).not.toMatch(/^0+$/);
    expect(new Set(traces)).toEqual(new Set([visit.traceId]));
    expect(new Set(parents).size).toBe(3);
    expect(parents).not.toContain(visit.spanId);
    for (const parent of parents) {
      expect(parent).not.toMatch(/^0+$/);
    }
  });

  it("each call is a span of its own under the visit, named by its method, ended with its answer", async () => {
    const fetch: Fetch = async () =>
      new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });

    await overFetch(fetch).orderCreate({ idempotencyKey: "a", teamId: 1n });

    const [call] = finished;
    const visit = openVisitIds()!;
    expect(call.kind).toBe("call");
    expect(call.name).toBe("warehouse.selling.v1.OrderService/OrderCreate");
    expect(call.traceId).toBe(visit.traceId);
    expect(call.parentSpanId).toBe(visit.spanId);
    expect(call.end).toBeGreaterThanOrEqual(call.start);
    expect(call.attributes).toEqual({
      "page.route": "/outbound/orders/:orderId",
      "page.param.orderId": "12",
      "rpc.system": "connect_rpc",
      "rpc.service": "warehouse.selling.v1.OrderService",
      "rpc.method": "OrderCreate",
    });
    expect(call.error).toBeUndefined();
  });

  it("a new page is a new visit: the next call carries the next trace id", async () => {
    const sent: string[] = [];
    const fetch: Fetch = async (_input, init) => {
      sent.push(TRACEPARENT.exec(headersOf(init).get("traceparent") ?? "")?.[1] ?? "");

      return new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });
    };

    await overFetch(fetch).orderCreate({ teamId: 1n });
    setPage({ path: "/outbound/orders/13", route: "/outbound/orders/:orderId", params: { orderId: "13" } });
    await overFetch(fetch).orderCreate({ teamId: 1n });

    expect(sent[0]).not.toBe(sent[1]);
    expect(sent[1]).toBe(openVisitIds()!.traceId);
  });

  it("a TIMER's call (TIMER_CALL) is the root of its own trace, tagged with the page", async () => {
    let sent = "";
    const fetch: Fetch = async (_input, init) => {
      sent = headersOf(init).get("traceparent") ?? "";

      return new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });
    };

    await overFetch(fetch).orderCreate({ teamId: 1n }, { contextValues: createContextValues().set(TIMER_CALL, true) });

    const [, traceId, parentId] = TRACEPARENT.exec(sent)!;
    const [call] = finished;
    expect(traceId).not.toBe(openVisitIds()!.traceId);
    expect(call.traceId).toBe(traceId);
    expect(call.spanId).toBe(parentId);
    expect(call.parentSpanId).toBeUndefined();
    expect(call.attributes["page.route"]).toBe("/outbound/orders/:orderId");
  });

  it("a hidden tab ends the visit; the next call on the page opens a new visit", async () => {
    const sent: string[] = [];
    const fetch: Fetch = async (_input, init) => {
      sent.push(TRACEPARENT.exec(headersOf(init).get("traceparent") ?? "")?.[1] ?? "");

      return new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });
    };

    await overFetch(fetch).orderCreate({ teamId: 1n });
    leave();
    await overFetch(fetch).orderCreate({ teamId: 1n });

    expect(finished.filter((r) => r.kind === "visit").map((r) => r.traceId)).toEqual([sent[0]]);
    expect(sent[1]).not.toBe(sent[0]);
  });

  it("is on the APP's own transport (src/transport.ts), beside the token", async () => {
    // tokenStorage reads the browser's storage when a call is made; node has none.
    const stored = new Map([["warehouse_revamp.token", "tok"]]);
    vi.stubGlobal("window", {
      sessionStorage: { getItem: (k: string) => stored.get(k) ?? null },
      localStorage: { getItem: () => null },
    });
    const { interceptors } = await import("../transport");

    let headers = new Headers();
    const fetch: Fetch = async (_input, init) => {
      headers = headersOf(init);

      return new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });
    };

    await overFetch(fetch, interceptors).orderCreate({ idempotencyKey: "k", teamId: 1n });

    expect(headers.get("traceparent")).toMatch(TRACEPARENT);
    expect(headers.get("authorization")).toBe("Bearer tok");
  });
});

describe("the code under an error — only on an UNEXPECTED one", () => {
  it("is the five codes of the decision, and nothing else", () => {
    expect([...UNEXPECTED].sort()).toEqual(
      [Code.Internal, Code.Unknown, Code.DataLoss, Code.Unavailable, Code.DeadlineExceeded].sort(),
    );
  });

  const unexpected = [Code.Internal, Code.Unknown, Code.DataLoss, Code.Unavailable, Code.DeadlineExceeded];
  const refusals = (Object.keys(CODE_NAMES).map(Number) as Code[]).filter((c) => !unexpected.includes(c));

  it.each(unexpected.map((c) => [Code[c], c] as const))(
    "%s from the server carries the call's own trace id",
    async (_name, code) => {
      const seen: string[] = [];
      const err = await failure(() => overFetch(answering(CODE_NAMES[code], seen)).orderCreate({ teamId: 1n }));

      expect(err).toBeInstanceOf(ConnectError);
      expect((err as ConnectError).code).toBe(code);
      expect(seen[0]).toMatch(/^[0-9a-f]{32}$/);
      expect(faultTraceId(err)).toBe(seen[0]);
    },
  );

  it.each(refusals.map((c) => [Code[c], c] as const))(
    "%s — a refusal explained in words — carries none",
    async (_name, code) => {
      const seen: string[] = [];
      const err = await failure(() => overFetch(answering(CODE_NAMES[code], seen)).orderCreate({ teamId: 1n }));

      expect((err as ConnectError).code).toBe(code);
      // The call WAS traced; the person just is not shown it.
      expect(traceIdOf(err)).toBe(seen[0]);
      expect(faultTraceId(err)).toBeUndefined();
    },
  );

  it("a call that got NO answer (fetch rejected) carries its trace — Connect's Unknown, through the cause", async () => {
    let sentTrace = "";
    const fetch: Fetch = (_input, init) => {
      sentTrace = TRACEPARENT.exec(headersOf(init).get("traceparent") ?? "")?.[1] ?? "";

      return Promise.reject(new TypeError("Failed to fetch"));
    };

    const err = await failure(() => overFetch(fetch).orderCreate({ teamId: 1n }));

    expect((err as ConnectError).code).toBe(Code.Unknown);
    expect(sentTrace).toMatch(/^[0-9a-f]{32}$/);
    expect(faultTraceId(err)).toBe(sentTrace);
  });

  it("a call cut by its deadline carries its trace", async () => {
    let sentTrace = "";
    const fetch: Fetch = (_input, init) => {
      sentTrace = TRACEPARENT.exec(headersOf(init).get("traceparent") ?? "")?.[1] ?? "";

      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      });
    };

    const err = await failure(() => overFetch(fetch).orderCreate({ teamId: 1n }, { timeoutMs: 5 }));

    expect((err as ConnectError).code).toBe(Code.DeadlineExceeded);
    expect(faultTraceId(err)).toBe(sentTrace);
  });

  it("a server stream that fails while it is read carries its trace", async () => {
    let sentTrace = "";
    const fetch: Fetch = async (_input, init) => {
      sentTrace = TRACEPARENT.exec(headersOf(init).get("traceparent") ?? "")?.[1] ?? "";

      return new Response(endStream({ error: { code: "internal", message: "the export broke" } }), {
        status: 200,
        headers: { "content-type": "application/connect+json" },
      });
    };

    const err = await failure(async () => {
      for await (const _ of overFetch(fetch).orderExport({})) {
        // no message comes before the error
      }
    });

    expect((err as ConnectError).code).toBe(Code.Internal);
    expect(faultTraceId(err)).toBe(sentTrace);
  });

  it("an error no traced call threw carries none, whatever its code", () => {
    expect(faultTraceId(new ConnectError("boom", Code.Internal))).toBeUndefined();
    expect(faultTraceId(new Error("pick a shop first"))).toBeUndefined();
    expect(faultTraceId(undefined)).toBeUndefined();
  });

  it("the short code is the trace id's first 8 characters", () => {
    expect(shortCode("4bf92f3577b34da6a3ce929d0e0e4736")).toBe("4bf92f35");
  });

  it("two failed calls on one visit carry the same code — the visit's trace, which opens the whole visit", async () => {
    const seen: string[] = [];
    const first = await failure(() => overFetch(answering("unavailable", seen)).orderCreate({ teamId: 1n }));
    const second = await failure(() => overFetch(answering("internal", seen)).orderCreate({ teamId: 1n }));

    expect(seen[0]).toBe(openVisitIds()!.traceId);
    expect(faultTraceId(first)).toBe(seen[0]);
    expect(faultTraceId(second)).toBe(seen[0]);
  });
});

describe("a failed call's span keeps its code and its error text", () => {
  it("the server's error: ERROR, its Connect code by name, the text it came back with", async () => {
    await failure(() => overFetch(answering("unavailable", [])).orderCreate({ teamId: 1n }));

    const [call] = finished;
    expect(call.attributes["rpc.connect_rpc.error_code"]).toBe("unavailable");
    expect(call.error).toBe("the server's own words");
  });

  it("a server stream's span ends when its reading ends — with the error it raised", async () => {
    const fetch: Fetch = async () =>
      new Response(endStream({ error: { code: "internal", message: "the export broke" } }), {
        status: 200,
        headers: { "content-type": "application/connect+json" },
      });

    const stream = overFetch(fetch).orderExport({});
    expect(finished).toHaveLength(0);
    await failure(async () => {
      for await (const _ of stream) {
        // no message comes before the error
      }
    });

    expect(finished).toHaveLength(1);
    expect(finished[0].attributes["rpc.connect_rpc.error_code"]).toBe("internal");
    expect(finished[0].error).toBe("the export broke");
  });

  it("a call the app cancelled is not an error", async () => {
    const controller = new AbortController();
    const fetch: Fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      });

    const pending = failure(() => overFetch(fetch).orderCreate({ teamId: 1n }, { signal: controller.signal }));
    controller.abort();
    await pending;

    expect(finished[0].attributes["rpc.connect_rpc.error_code"]).toBe("canceled");
    expect(finished[0].error).toBeUndefined();
  });

  it("names every code as Connect's wire does", () => {
    expect(codeName(Code.DeadlineExceeded)).toBe("deadline_exceeded");
    expect(codeName(Code.Unavailable)).toBe("unavailable");
    expect((Object.keys(CODE_NAMES).map(Number) as Code[]).map(codeName)).toEqual(Object.values(CODE_NAMES));
  });
});

describe("rpcError hands the trace to the toast it is said in", () => {
  const TRACE = "4bf92f3577b34da6a3ce929d0e0e4736";

  function traced(code: Code): ConnectError {
    const err = new ConnectError("dial tcp: connection refused", code);
    tagTrace(err, TRACE);

    return err;
  }

  it("an unexpected error's sentence is claimed once, by a toast saying it", () => {
    const said = rpcError(traced(Code.Unavailable));

    expect(claimShown("Could not save", said)).toBe(TRACE);
    // Spent: a second toast with the same words takes nothing.
    expect(claimShown("Could not save", said)).toBeUndefined();
  });

  it("a toast saying something else claims nothing", () => {
    rpcError(traced(Code.Internal));

    expect(claimShown("Saved", "Order #12 is confirmed")).toBeUndefined();
  });

  it("a refusal's sentence carries none, and replaces an earlier note", () => {
    const fault = rpcError(traced(Code.Internal));
    const refusal = rpcError(traced(Code.FailedPrecondition));

    expect(claimShown(refusal)).toBeUndefined();
    expect(claimShown(fault)).toBeUndefined();
  });

  it("the note lapses once the call's own microtasks have run", async () => {
    const said = rpcError(traced(Code.Internal));

    await Promise.resolve();

    expect(claimShown(said)).toBeUndefined();
  });

  it("noteShown of an untraced fault clears the note", () => {
    const said = rpcError(traced(Code.Internal));
    noteShown(said, new ConnectError("x", Code.Internal));

    expect(claimShown(said)).toBeUndefined();
  });
});

/** A Connect streaming body holding only the end-of-stream envelope (flag 0b10) with `json`. */
function endStream(json: object): Uint8Array<ArrayBuffer> {
  const data = new TextEncoder().encode(JSON.stringify(json));
  const out = new Uint8Array(5 + data.length);
  out[0] = 0b00000010;
  new DataView(out.buffer).setUint32(1, data.length);
  out.set(data, 5);

  return out;
}
