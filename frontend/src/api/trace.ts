// ONE TRACE PER PAGE VISIT (the-browser-records-and-exports-its-own-spans, docs/technical/architecture/context_decision.md;
// it reversed point 2 of a-trace-runs-from-the-click-to-the-listener — "the browser records nothing").
//
// The browser records spans of its own (src/telemetry/): the page VISIT is a trace's root span, and every call the page
// makes is its child — this interceptor starts the call's span there and sends its W3C `traceparent`
// (`00-<the visit's trace id>-<the call's span id>-01`), so the server's spans hang under the call. The flag is `01`,
// sampled: every visit is kept (`sample_ratio` 1.0) and the server's sampler is parent-based. A TIMER's call — a polled
// read's refresh, `timerCall` below — is the root of its own short trace instead, tagged with the page. The call's
// span carries its name, its status and its error text; the SDK sends it to POST /v1/traces once it ends.
//
// WHAT A PERSON SEES. An UNEXPECTED error — the server failed (Internal, Unknown, DataLoss) or could not be reached
// (Unavailable, DeadlineExceeded; a `fetch` that got no answer surfaces as Unknown) — shows *Kode: <first 8 of the trace
// id>* under its message, with a copy button giving the full id: the trace of the VISIT the failed call belongs to,
// which opens the whole visit in Jaeger or Cloud Trace with the failed call as its red span (a timer's call: its own
// short trace). A refusal explained in words (FailedPrecondition, InvalidArgument, PermissionDenied, NotFound,
// AlreadyExists, …) shows none. The code rides on the TOAST (components/feedback/Toaster.tsx) — once, there, not at the
// call sites:
//
//   traceInterceptor   — starts the call's span, sends the header and tags whatever the call throws with its trace id (a
//                        WeakMap: the error object itself is not touched)
//   rpcError(err)      — api/rpcError.ts, the one function a screen says a failed call through; for an unexpected error
//                        with a trace it notes "this sentence came with this trace" (`noteShown`)
//   toaster.create     — the toast host's create claims a noted sentence when the new toast's title or description IS
//                        that sentence (`claimShown`), and the host draws the code under it
//
// Every `rpcError` call replaces the note (a refusal or an untraced fault clears it), a claim spends it, and it lapses
// once the current task's microtasks have run — so a toast can only take the trace of the sentence it was handed.

import { Code, ConnectError, createContextKey, createContextValues } from "@connectrpc/connect";
import type { CallOptions, Interceptor } from "@connectrpc/connect";
import type { QueryClient, QueryKey } from "@tanstack/react-query";

import { endCall, startCall } from "../telemetry/recorder";
import type { SpanRecord } from "../telemetry/recorder";

/** The errors that show the code — the server failed, or could not be reached. Everything else is a refusal (or a
 *  cancel the person caused) and shows none. ⚠ my spec, the code split (the decision's own list). */
export const UNEXPECTED: ReadonlySet<Code> = new Set([
  Code.Internal,
  Code.Unknown,
  Code.DataLoss,
  Code.Unavailable,
  Code.DeadlineExceeded,
]);

/** How many characters of the trace id the code shows. */
export const SHORT_CODE_LENGTH = 8;

/** The short code a person reads: the trace id's first 8 characters. */
export const shortCode = (traceId: string): string => traceId.slice(0, SHORT_CODE_LENGTH);

/** The W3C `traceparent` of a call: version 00, its trace id, ITS span id as the parent of the server's, sampled. */
export function traceparentOf(call: Pick<SpanRecord, "traceId" | "spanId">): string {
  return `00-${call.traceId}-${call.spanId}-01`;
}

// ── A timer's call ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Marks a call as a TIMER's: the root of its own trace, not a child of the visit. */
export const TIMER_CALL = createContextKey<boolean>(false, { description: "a timer's call — the root of its own trace" });

/**
 * The call options of a polled read's queryFn (`refetchInterval` — the bell's unread count, the settlement import's
 * progress): a TIMER's call when the read is polling and already holds an answer — so its refresh is the root of its own
 * short trace, tagged with the page; its FIRST read is the page's own ask and stays in the visit.
 *
 * ⚠ my spec, the build's reading of "a call made by a timer": TanStack does not tell a queryFn WHY it runs, so every
 * refresh of a polling read counts — the 60-second tick, the window regaining focus, a push arriving, a mark's re-read.
 */
export function timerCall({ client, queryKey }: { client: QueryClient; queryKey: QueryKey }): CallOptions {
  const query = client.getQueryCache().find({ queryKey, exact: true });
  if (query === undefined || query.state.data === undefined) {
    return {};
  }

  const polling = query.observers.some((observer) => {
    const interval = observer.options.refetchInterval;
    const ms = typeof interval === "function" ? interval(query as never) : interval;

    return typeof ms === "number" && ms > 0;
  });

  return polling ? { contextValues: createContextValues().set(TIMER_CALL, true) } : {};
}

// ── The call's trace id, kept on what it threw ───────────────────────────────────────────────────────────────────────

const traceOf = new WeakMap<object, string>();

/** Records that `thrown` came out of the call traced as `traceId`. The first call's tag wins. */
export function tagTrace(thrown: unknown, traceId: string): void {
  if (typeof thrown === "object" && thrown !== null && !traceOf.has(thrown)) {
    traceOf.set(thrown, traceId);
  }
}

/**
 * The trace id of the call `err` came from, if a traced call threw it. Connect turns what `fetch` threw (a TypeError on
 * no answer) into a NEW ConnectError outside the interceptors, keeping the original as `cause` — so the cause is read
 * too.
 */
export function traceIdOf(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null) {
    return undefined;
  }

  const own = traceOf.get(err);
  if (own !== undefined) {
    return own;
  }

  const cause = err instanceof ConnectError ? err.cause : undefined;

  return typeof cause === "object" && cause !== null ? traceOf.get(cause) : undefined;
}

/** The trace id to show under an error's message: only for an UNEXPECTED Connect error from a traced call. */
export function faultTraceId(err: unknown): string | undefined {
  if (!(err instanceof ConnectError) || !UNEXPECTED.has(err.code)) {
    return undefined;
  }

  return traceIdOf(err);
}

// ── The interceptor ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Connect's own name of a code, as the wire and the server's span write it: `deadline_exceeded`. */
export function codeName(code: Code): string {
  return Code[code].replace(/[A-Z]/g, (c, i: number) => (i === 0 ? "" : "_") + c.toLowerCase());
}

/** How a failed call ends its span: its code, the error text, and whether that is an error (a cancel is not). */
function failureOf(thrown: unknown): { code: string; message: string; isError: boolean } {
  const err = ConnectError.from(thrown);

  return { code: codeName(err.code), message: err.rawMessage, isError: err.code !== Code.Canceled };
}

/** Wraps a stream's messages: an error raised while reading it carries the call's trace, and the span ends with it. */
async function* tracedStream<T>(messages: AsyncIterable<T>, call: SpanRecord): AsyncIterable<T> {
  let failed: unknown;
  let failure = false;

  try {
    yield* messages;
  } catch (e) {
    tagTrace(e, call.traceId);
    failed = e;
    failure = true;

    throw e;
  } finally {
    endCall(call, failure ? failureOf(failed) : undefined);
  }
}

/**
 * The browser's call span: started as a child of the page's visit (a timer's call: its own trace), its `traceparent`
 * sent, ended with the answer — and the call's trace id on whatever it throws: the server's error, a `fetch` that got
 * no answer, or the deadline the call ran out of.
 */
export const traceInterceptor: Interceptor = (next) => async (req) => {
  const call = startCall(req.service.typeName, req.method.name, req.contextValues.get(TIMER_CALL));

  req.header.set("traceparent", traceparentOf(call));

  let res;
  try {
    res = await next(req);
  } catch (e) {
    tagTrace(e, call.traceId);
    // A call cut by its deadline is thrown as the signal's reason, not as what `fetch` threw.
    if (req.signal.aborted) {
      tagTrace(req.signal.reason, call.traceId);
    }

    endCall(call, failureOf(e));

    throw e;
  }

  if (res.stream) {
    return { ...res, message: tracedStream(res.message, call) };
  }

  endCall(call);

  return res;
};

// ── The note between rpcError and the toast host ─────────────────────────────────────────────────────────────────────

let shown: { text: string; traceId: string } | undefined;

/**
 * rpcError's half: `text` is what the person will read for `err`; remember its trace when it is unexpected.
 *
 * The note lasts only until the current task's microtasks have run: every site writes `toaster.create({ …,
 * description: rpcError(err) })` in one go, and a sentence said inline (a page's error line under a failed read)
 * must not hand its trace to a toast that shows the same words later for another reason.
 */
export function noteShown(text: string, err: unknown): void {
  const traceId = faultTraceId(err);
  const note = traceId === undefined ? undefined : { text, traceId };

  shown = note;
  if (note !== undefined) {
    queueMicrotask(() => {
      if (shown === note) {
        shown = undefined;
      }
    });
  }
}

/** The toast host's half: the trace of the noted sentence when the toast says exactly it (spent once claimed). */
export function claimShown(...texts: unknown[]): string | undefined {
  if (shown === undefined || !texts.some((text) => text === shown!.text)) {
    return undefined;
  }

  const { traceId } = shown;
  shown = undefined;

  return traceId;
}
