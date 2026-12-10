// ONE TRACE FROM THE CLICK (a-trace-runs-from-the-click-to-the-listener, docs/technical/architecture/context_decision.md).
//
// Every call the app makes starts a trace: a fresh W3C `traceparent` header — a new trace id and a new parent span id —
// and nothing else. The browser records no spans and exports nothing (there is no browser trace endpoint); the server
// continues the trace (otelconnect, trusting the remote parent), carries it through the events to the listener, and
// sends it to Jaeger locally and to Cloud Trace once deployed. The flag is `01`, sampled: the server's sampler is
// parent-based, so the browser's choice is kept — every trace (`sample_ratio` 1.0).
//
// WHAT A PERSON SEES. An UNEXPECTED error — the server failed (Internal, Unknown, DataLoss) or could not be reached
// (Unavailable, DeadlineExceeded; a `fetch` that got no answer surfaces as Unknown) — shows *Kode: <first 8 of the trace
// id>* under its message, with a copy button giving the full id, which opens the whole trace in Jaeger or Cloud Trace.
// A refusal explained in words (FailedPrecondition, InvalidArgument, PermissionDenied, NotFound, AlreadyExists, …)
// shows none. The code rides on the TOAST (components/feedback/Toaster.tsx) — once, there, not at the call sites:
//
//   traceInterceptor   — sends the header and tags whatever the call throws with its trace id (a WeakMap: the error
//                        object itself is not touched)
//   rpcError(err)      — api/rpcError.ts, the one function a screen says a failed call through; for an unexpected error
//                        with a trace it notes "this sentence came with this trace" (`noteShown`)
//   toaster.create     — the toast host's create claims a noted sentence when the new toast's title or description IS
//                        that sentence (`claimShown`), and the host draws the code under it
//
// Every `rpcError` call replaces the note (a refusal or an untraced fault clears it), a claim spends it, and it lapses
// once the current task's microtasks have run — so a toast can only take the trace of the sentence it was handed.

import { Code, ConnectError } from "@connectrpc/connect";
import type { Interceptor } from "@connectrpc/connect";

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

/** `n` random bytes as lowercase hex — never all zeros, which W3C Trace Context forbids for both ids. */
function randomHex(n: number): string {
  const bytes = new Uint8Array(n);

  do {
    crypto.getRandomValues(bytes);
  } while (bytes.every((b) => b === 0));

  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A fresh `traceparent` (version 00, a 16-byte trace id, an 8-byte parent span id, sampled) and its trace id. */
export function newTraceparent(): { traceparent: string; traceId: string } {
  const traceId = randomHex(16);

  return { traceparent: `00-${traceId}-${randomHex(8)}-01`, traceId };
}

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

/** Wraps a stream's messages so an error raised while reading it carries the call's trace too. */
async function* taggedStream<T>(messages: AsyncIterable<T>, traceId: string): AsyncIterable<T> {
  try {
    yield* messages;
  } catch (e) {
    tagTrace(e, traceId);

    throw e;
  }
}

/**
 * The browser's half of the trace: a fresh `traceparent` on every call, and the call's trace id on whatever it throws
 * — the server's error, a `fetch` that got no answer, or the deadline the call ran out of.
 */
export const traceInterceptor: Interceptor = (next) => async (req) => {
  const { traceparent, traceId } = newTraceparent();

  req.header.set("traceparent", traceparent);

  let res;
  try {
    res = await next(req);
  } catch (e) {
    tagTrace(e, traceId);
    // A call cut by its deadline is thrown as the signal's reason, not as what `fetch` threw.
    if (req.signal.aborted) {
      tagTrace(req.signal.reason, traceId);
    }

    throw e;
  }

  if (res.stream) {
    return { ...res, message: taggedStream(res.message, traceId) };
  }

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
