import { Code, ConnectError, createClient } from "@connectrpc/connect";
import type { Interceptor } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OrderService } from "../gen/warehouse/selling/v1/order_pb";
import { rpcError } from "./rpcError";
import {
  UNEXPECTED,
  claimShown,
  faultTraceId,
  newTraceparent,
  noteShown,
  shortCode,
  tagTrace,
  traceIdOf,
  traceInterceptor,
} from "./trace";

// THE BROWSER'S HALF OF THE TRACE (a-trace-runs-from-the-click-to-the-listener) — read off the REAL browser transport
// over a `fetch` the test decides, so the header is the one the server receives and the error is the one a screen gets.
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the traceparent header", () => {
  it("is W3C's format, version 00 and sampled, and names its own trace id", () => {
    const { traceparent, traceId } = newTraceparent();

    const match = TRACEPARENT.exec(traceparent);
    expect(match).not.toBeNull();
    expect(match![1]).toBe(traceId);
    // W3C forbids an all-zero id, for the trace and the parent alike.
    expect(match![1]).not.toMatch(/^0+$/);
    expect(match![2]).not.toMatch(/^0+$/);
  });

  it("rides on every call, with a NEW trace and parent id per call", async () => {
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
    expect(new Set(traces).size).toBe(3);
    expect(new Set(parents).size).toBe(3);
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
