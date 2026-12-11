// THE OPENTELEMETRY WEB SDK — loaded AFTER the first paint (start.ts imports this module lazily; vite.config.ts gives
// `@opentelemetry/*` a chunk of its own), so the page's first load never waits on it. It turns each finished record of
// recorder.ts into an SDK span with the record's OWN ids, parent and times, and exports it through the SDK's batching
// processor and the browser exporter (exporter.ts).
//
// Why the ids are the record's: a call's `traceparent` is sent the moment it starts, perhaps before this module has
// loaded, so the recorder makes the ids and this module's IdGenerator hands exactly those to the tracer.
import { ROOT_CONTEXT, SpanKind, SpanStatusCode, TraceFlags, trace } from "@opentelemetry/api";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { AlwaysOnSampler, BatchSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import type { ReadableSpan, SpanExporter } from "@opentelemetry/sdk-trace";

import { BrowserSpanExporter } from "./exporter";
import { EVENT_LIMIT } from "./recorder";
import type { Attributes, Sink, SpanRecord } from "./recorder";

/** The longest an attribute value is kept (a stack trace) — ⚠ my spec: the rest is cut. */
export const VALUE_LIMIT = 8192;

/** The tracer's name — the instrumentation scope every browser span is filed under. */
export const SCOPE = "warehouse_revamp.frontend";

/** A sink over the SDK, and the provider behind it (a test reads it, the page never does). */
export interface SdkSink extends Sink {
  provider: TracerProvider;
}

/**
 * A sink over the SDK: `resource` on every span, `exporter` sending them. Every span is kept (AlwaysOn — the
 * decision's `sample_ratio` 1.0). `credentials` gets, for each span, the token its record was made under.
 */
export function createSdkSink(options: {
  resource: Attributes;
  exporter: SpanExporter;
  credentials?: WeakMap<ReadableSpan, string>;
  scheduledDelayMillis?: number;
}): SdkSink {
  let ids = { traceId: "", spanId: "" };

  const provider = new TracerProvider({
    sampler: new AlwaysOnSampler(),
    resource: resourceFromAttributes(options.resource),
    idGenerator: {
      generateTraceId: () => ids.traceId,
      generateSpanId: () => ids.spanId,
    },
    spanLimits: { eventCountLimit: EVENT_LIMIT, attributeValueLengthLimit: VALUE_LIMIT },
    spanProcessors: [
      new BatchSpanProcessor({
        exporter: options.exporter,
        scheduledDelayMillis: options.scheduledDelayMillis,
        // The recorder ends the visit on a hidden or closing tab and flushes then (`leave`) — in that order. The
        // processor's own listener could run first and send everything but the visit.
        disableAutoFlushOnDocumentHide: true,
      }),
    ],
  });
  const tracer = provider.getTracer(SCOPE);

  return {
    provider,
    record(record: SpanRecord): void {
      ids = { traceId: record.traceId, spanId: record.spanId };

      const parent =
        record.parentSpanId === undefined
          ? ROOT_CONTEXT
          : trace.setSpanContext(ROOT_CONTEXT, {
              traceId: record.traceId,
              spanId: record.parentSpanId,
              traceFlags: TraceFlags.SAMPLED,
            });

      const span = tracer.startSpan(
        record.name,
        {
          kind: record.kind === "call" ? SpanKind.CLIENT : SpanKind.INTERNAL,
          startTime: record.start,
          attributes: record.attributes,
          root: record.parentSpanId === undefined,
        },
        parent,
      );

      if (record.credential !== undefined) {
        options.credentials?.set(span as unknown as ReadableSpan, record.credential);
      }

      for (const event of record.events) {
        span.addEvent(event.name, event.attributes, event.time);
      }

      if (record.error !== undefined) {
        span.setStatus({ code: SpanStatusCode.ERROR, message: record.error });
      }

      span.end(record.end);
    },
    flush(): void {
      void provider.forceFlush().catch(() => undefined);
    },
  };
}

/** The page's sink: its resource, and the exporter to `<api>/v1/traces` with the app's session token. */
export function exportingSink(options: { resource: Attributes; url: string; token: () => string | null }): SdkSink {
  const credentials = new WeakMap<ReadableSpan, string>();
  const exporter = new BrowserSpanExporter({
    url: options.url,
    token: options.token,
    credentialOf: (span) => credentials.get(span),
  });

  return createSdkSink({ resource: options.resource, exporter, credentials });
}
