// THE BROWSER'S OWN SPANS — THE RECORD (the-browser-records-and-exports-its-own-spans,
// docs/technical/architecture/context_decision.md, owner B 2026-12-10, every 🔄 line settled).
//
// ONE TRACE PER PAGE VISIT. The visit is the trace's root span; every call the page makes is its child (the Connect
// interceptor in api/trace.ts starts the call's span here and sends its `traceparent`), the server's spans under it;
// a click and a browser error are moments ON the visit (span events). A visit ends at the FIRST of:
//
//   | the PATH changes          | /orders/1 → /orders/2 too; a change of only the query (a filter, a page of a list) stays in it |
//   | the tab is hidden/closed  | ended and sent then (`leave`, from listeners.ts)                                               |
//   | 15 minutes from its start | VISIT_CAP_MS — the owner's figure (it replaced 30)                                             |
//
// After the cap or a hidden tab, the next thing the page records — a call, a click, an error — opens a new visit with
// the same page tag (⚠ my spec: a click or an error reopens it too, not only a call). A TIMER's call (a polled read's
// refresh — api/trace.ts `timerCall`) is NOT in the visit: it is the root of its own short trace, tagged with the page.
//
// WHAT A SPAN CARRIES (point 3): `page.route` — the route PATTERN (/outbound/orders/:orderId) — and one
// `page.param.<name>` per id in the path; a call's name, status and error text; an error's message and stack; a
// click's `click.test_id`. Never the query, a body or what is on the screen. The browser, the device kind and the
// build version ride on every span's resource (resource.ts); WHO the person is, the server writes from the token
// (POST /v1/traces, #356).
//
// THIS MODULE LOADS WITH THE FIRST PAINT, so it imports no OpenTelemetry: it keeps plain records. A FINISHED record
// goes to the sink — the OpenTelemetry web SDK, imported after the first paint (start.ts → sdk.ts), which turns it into
// a span with these very ids and times and exports it. Until the SDK is there, finished records wait (PENDING_LIMIT).
//
// The ids are made HERE, not by the SDK, because the call's `traceparent` must be sent the moment the call starts —
// before the SDK may have loaded.

/** What a span attribute may hold — the OpenTelemetry attribute types this app uses. */
export type AttributeValue = string | number | boolean | string[];

export type Attributes = Record<string, AttributeValue>;

/** A moment on a span: a click, a browser error. */
export interface SpanEvent {
  name: string;
  /** Epoch milliseconds. */
  time: number;
  attributes: Attributes;
}

/** One span as the browser recorded it — the visit, or one call. */
export interface SpanRecord {
  traceId: string;
  spanId: string;
  /** The visit's span id, on a call the page made; none on a visit or a timer's call (each the root of its trace). */
  parentSpanId?: string;
  name: string;
  kind: "visit" | "call";
  /** Epoch milliseconds (sub-millisecond precise). */
  start: number;
  end?: number;
  attributes: Attributes;
  events: SpanEvent[];
  /** The span's status is ERROR with this message (a failed call's error text). */
  error?: string;
  /**
   * The session token the app held when the span ENDED — else when it started; none on a span recorded signed out.
   * The exporter sends the span with it, so a person's spans are never sent under the NEXT person's sign-in (exporter.ts).
   */
  credential?: string;
}

/** Where the person is: the PATH (what a visit is told apart by), its route pattern and the path's ids. */
export interface Page {
  path: string;
  route: string;
  params: Record<string, string>;
}

/** The sink a finished record goes to — the OpenTelemetry SDK (sdk.ts) once it is loaded. */
export interface Sink {
  record(record: SpanRecord): void;
  /** Sends what is buffered now — the tab is being hidden or closed. */
  flush(): void;
}

/** How long one visit can last: 15 minutes from its start (owner: "sorry, make it 15 minute"). */
export const VISIT_CAP_MS = 15 * 60 * 1000;

/** At most this many moments (clicks, errors) on one visit — ⚠ my spec: the rest of a visit's clicks are not recorded. */
export const EVENT_LIMIT = 500;

/** Finished records kept while the SDK is not loaded yet — ⚠ my spec: past this, the oldest are dropped. */
export const PENDING_LIMIT = 1000;

const NO_PAGE = "(no page)";

let now: () => number = () => performance.timeOrigin + performance.now();
let credentialNow: () => string | null = () => null;

let page: Page | undefined;
let visit: { record: SpanRecord; startCredential: string | null; cap: ReturnType<typeof setTimeout> } | undefined;
let sink: Sink | undefined;
let pending: SpanRecord[] = [];
const startCredentials = new WeakMap<SpanRecord, string | null>();

/** The clock (epoch ms) and the session token's reader — start.ts sets the token's; a test sets both. */
export function configureRecorder(options: { now?: () => number; credential?: () => string | null }): void {
  if (options.now !== undefined) {
    now = options.now;
  }

  if (options.credential !== undefined) {
    credentialNow = options.credential;
  }
}

/** `n` random bytes as lowercase hex — never all zeros, which W3C Trace Context forbids for both ids. */
export function randomHex(n: number): string {
  const bytes = new Uint8Array(n);

  do {
    crypto.getRandomValues(bytes);
  } while (bytes.every((b) => b === 0));

  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The tags of a page: its route pattern and one `page.param.<name>` per id in its path. */
export function pageAttributes(p: Page | undefined): Attributes {
  if (p === undefined) {
    return {};
  }

  const attributes: Attributes = { "page.route": p.route };
  for (const [name, value] of Object.entries(p.params)) {
    attributes[`page.param.${name}`] = value;
  }

  return attributes;
}

function finish(record: SpanRecord, startCredential: string | null): void {
  record.end = now();
  // An empty token is no token (the transport sends none for it either).
  const credential = credentialNow() || startCredential;
  if (credential) {
    record.credential = credential;
  }

  if (sink !== undefined) {
    sink.record(record);

    return;
  }

  pending.push(record);
  if (pending.length > PENDING_LIMIT) {
    pending = pending.slice(pending.length - PENDING_LIMIT);
  }
}

function openVisit(start: number = now()): SpanRecord {
  const record: SpanRecord = {
    traceId: randomHex(16),
    spanId: randomHex(8),
    name: page?.route ?? NO_PAGE,
    kind: "visit",
    start,
    attributes: pageAttributes(page),
    events: [],
  };
  // The cap counts from the visit's START — the first visit of a tab starts when the page began to load.
  const cap = setTimeout(endVisit, Math.max(0, start + VISIT_CAP_MS - now()));

  visit = { record, startCredential: credentialNow(), cap };

  return record;
}

/** Ends the open visit, if one is open: it is finished and goes to the sink. */
export function endVisit(): void {
  if (visit === undefined) {
    return;
  }

  const { record, startCredential, cap } = visit;
  visit = undefined;
  clearTimeout(cap);
  finish(record, startCredential);
}

/** The open visit — a new one when none is open (after the cap, or after the tab was hidden). */
function currentVisit(): SpanRecord {
  return visit?.record ?? openVisit();
}

/** The open visit's trace and span ids, or undefined between visits. */
export function openVisitIds(): { traceId: string; spanId: string } | undefined {
  return visit === undefined ? undefined : { traceId: visit.record.traceId, spanId: visit.record.spanId };
}

/**
 * Where the person is now (the router, or an extension page). A new PATH ends the open visit and opens the next one,
 * started at `start` (the first page load passes when the page began to load); the same path with another query or
 * hash keeps the visit. Calls made before any page was known (the first CheckAccess can run before the router is
 * read) stay in the visit, which takes the page's tags.
 */
export function setPage(next: Page, start?: number): void {
  if (page !== undefined && page.path === next.path) {
    return;
  }

  const adopt = page === undefined && visit !== undefined;
  page = next;

  if (adopt && visit !== undefined) {
    visit.record.name = next.route;
    Object.assign(visit.record.attributes, pageAttributes(next));

    return;
  }

  endVisit();
  openVisit(start);
}

/**
 * A call starts: a child of the open visit (one is opened if none is), or — `timer` — the root of its own trace,
 * tagged with the page. `service` is the Connect service's full name, `method` its method's.
 */
export function startCall(service: string, method: string, timer: boolean): SpanRecord {
  const parent = timer ? undefined : currentVisit();
  const record: SpanRecord = {
    traceId: parent?.traceId ?? randomHex(16),
    spanId: randomHex(8),
    parentSpanId: parent?.spanId,
    name: `${service}/${method}`,
    kind: "call",
    start: now(),
    attributes: {
      ...pageAttributes(page),
      "rpc.system": "connect_rpc",
      "rpc.service": service,
      "rpc.method": method,
    },
    events: [],
  };
  if (record.parentSpanId === undefined) {
    delete record.parentSpanId;
  }

  startCredentials.set(record, credentialNow());

  return record;
}

/** A call ends — `failure` when it failed: its Connect code and the error text it came back with. */
export function endCall(record: SpanRecord, failure?: { code: string; message: string; isError: boolean }): void {
  if (record.end !== undefined) {
    return;
  }

  if (failure !== undefined) {
    record.attributes["rpc.connect_rpc.error_code"] = failure.code;
    if (failure.isError) {
      record.error = failure.message;
    }
  }

  finish(record, startCredentials.get(record) ?? null);
}

function addEvent(name: string, attributes: Attributes): void {
  const record = currentVisit();
  if (record.events.length >= EVENT_LIMIT) {
    return;
  }

  record.events.push({ name, time: now(), attributes });
}

/** A click on the element whose nearest test id is `testId` — a moment on the visit, never the element's text. */
export function recordClick(testId: string): void {
  addEvent("click", { "click.test_id": testId });
}

/** A browser error (a window error, an unhandled rejection): its type, message and stack, a moment on the visit. */
export function recordBrowserError(thrown: unknown): void {
  const attributes: Attributes = {};

  if (thrown instanceof Error) {
    attributes["exception.type"] = thrown.name;
    attributes["exception.message"] = thrown.message;
    if (thrown.stack !== undefined) {
      attributes["exception.stacktrace"] = thrown.stack;
    }
  } else {
    attributes["exception.message"] = String(thrown);
  }

  addEvent("exception", attributes);
}

/** The tab is hidden or closed: the visit ends and everything recorded is sent now. */
export function leave(): void {
  endVisit();
  sink?.flush();
}

/** The SDK is loaded: every record finished meanwhile goes to it, then each one as it finishes. */
export function attachSink(next: Sink): void {
  sink = next;

  const waiting = pending;
  pending = [];
  for (const record of waiting) {
    next.record(record);
  }
}

/** Finished records still waiting for the SDK — for the tests. */
export function pendingRecords(): readonly SpanRecord[] {
  return pending;
}

/** Back to a fresh tab — for the tests. */
export function resetRecorder(): void {
  if (visit !== undefined) {
    clearTimeout(visit.cap);
  }

  visit = undefined;
  page = undefined;
  sink = undefined;
  pending = [];
  now = () => performance.timeOrigin + performance.now();
  credentialNow = () => null;
}
