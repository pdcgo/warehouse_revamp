// THE BROWSER'S EXPORTER — sends its spans to our server's `POST /v1/traces` (#356), which checks the token, stamps the
// person from it and forwards them where the server's own spans go (Jaeger locally, Cloud Trace deployed).
// Part of the SDK's chunk (sdk.ts): never imported by the first paint.
//
//   | the body          | OTLP/HTTP JSON (`application/json`, the spec's hex ids) — the SDK's own JsonTraceSerializer      |
//   | the token         | `Authorization: Bearer <the token the app held when the span ended — else when it started>`:     |
//   |                   | a person's spans never go out under the NEXT person's sign-in (sign out, sign in as another)     |
//   | signed out        | a span recorded with no token at all (the sign-in page) is HELD and sent with the first token    |
//   |                   | the app gets (point 2); the server refuses anything without a valid one. Still held when the tab |
//   |                   | closes = dropped, never sent                                                                     |
//   | closing the tab   | `keepalive`, so a send made while the page unloads still goes out; a body over the browser's     |
//   |                   | keepalive budget is split in two until each part fits                                           |
//   | a send that fails | dropped, never retried — ⚠ my spec: tracing must never become a request storm or hold a page     |
import { ExportResultCode } from "@opentelemetry/core";
import type { ExportResult } from "@opentelemetry/core";
import { JsonTraceSerializer } from "@opentelemetry/otlp-transformer";
import type { ReadableSpan, SpanExporter } from "@opentelemetry/sdk-trace";

/** OTLP/HTTP's traces path, on the API server (`san_tracing.ReceivePath`). */
export const TRACES_PATH = "/v1/traces";

/** The largest body sent with `keepalive` — the browser allows 64 KiB in flight for keepalive requests, all told. */
export const KEEPALIVE_BYTES = 60_000;

/** At most this many signed-out spans are held for the first token — ⚠ my spec: past it, the oldest are dropped. */
export const HELD_LIMIT = 512;

export interface BrowserSpanExporterOptions {
  /** The API server's address (`API_BASE_URL`): the spans go to `<url>/v1/traces`. */
  url: string;
  /** The session token the app holds NOW — null signed out. */
  token: () => string | null;
  /** The token a span was recorded under (sdk.ts keeps it per span) — undefined for a span recorded signed out. */
  credentialOf: (span: ReadableSpan) => string | undefined;
  /** For the tests; the page's own `fetch` otherwise. */
  fetch?: typeof globalThis.fetch;
}

export class BrowserSpanExporter implements SpanExporter {
  private held: ReadableSpan[] = [];
  private readonly options: BrowserSpanExporterOptions;

  constructor(options: BrowserSpanExporterOptions) {
    this.options = options;
  }

  export(spans: ReadableSpan[], done: (result: ExportResult) => void): void {
    // An empty token is no token (the transport sends none for it either).
    const current = this.options.token() || null;
    const byToken = new Map<string, ReadableSpan[]>();

    const add = (token: string, span: ReadableSpan) => {
      const list = byToken.get(token);
      if (list === undefined) {
        byToken.set(token, [span]);
      } else {
        list.push(span);
      }
    };

    for (const span of spans) {
      const token = this.options.credentialOf(span) || current;
      if (token === null) {
        this.held.push(span);
      } else {
        add(token, span);
      }
    }

    if (current !== null) {
      for (const span of this.held.splice(0)) {
        add(current, span);
      }
    } else if (this.held.length > HELD_LIMIT) {
      this.held.splice(0, this.held.length - HELD_LIMIT);
    }

    for (const [token, list] of byToken) {
      this.send(token, list);
    }

    // Sent or held, the batch is done with: the SDK must never retry it.
    done({ code: ExportResultCode.SUCCESS });
  }

  /** Spans still held for a token — for the tests. */
  heldCount(): number {
    return this.held.length;
  }

  private send(token: string, spans: ReadableSpan[]): void {
    const body = JsonTraceSerializer.serializeRequest(spans);
    if (body === undefined) {
      return;
    }

    if (body.byteLength > KEEPALIVE_BYTES && spans.length > 1) {
      const half = Math.ceil(spans.length / 2);
      this.send(token, spans.slice(0, half));
      this.send(token, spans.slice(half));

      return;
    }

    const post = this.options.fetch ?? globalThis.fetch.bind(globalThis);

    void post(`${this.options.url}${TRACES_PATH}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: body as Uint8Array<ArrayBuffer>,
      keepalive: body.byteLength <= KEEPALIVE_BYTES,
    }).catch(() => undefined);
  }

  shutdown(): Promise<void> {
    this.held = [];

    return Promise.resolve();
  }

  forceFlush(): Promise<void> {
    return Promise.resolve();
  }
}
