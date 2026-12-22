# Decisions — `architecture_context.md`

What the owner settled about the system as a whole, recorded before it is acted on. **Append-only** — a
decision that is later reversed is renamed and its references grepped (RULE 12), never quietly edited
away.

| decision | what it decided |
| --- | --- |
| [the-system-runs-on-jakarta-time](#the-system-runs-on-jakarta-time) | one calendar for the whole system — WIB (UTC+7). Every `DATE`, every day boundary, every report window |
| [there-is-no-systems-tree](#there-is-no-systems-tree) | there is no `systems/` rung — three trees: business, technical, development_state |
| [export-service-is-the-settlement-importer](#export-service-is-the-settlement-importer) | `export_service` was built as `settlement_importer_service` (2026-09-29); there is no `export_service` |
| [a-pure-index-is-added-without-asking](#a-pure-index-is-added-without-asking) | a pure index addition an audit measured is added without asking, and reported | owner, as recommended | — |
| [generated-files-are-kept-seven-days](#generated-files-are-kept-seven-days) | merged label PDFs and export files are deleted seven days after they are made | owner, as recommended | — |
| [a-trace-runs-from-the-click-to-the-listener](#a-trace-runs-from-the-click-to-the-listener) | ⛔ point 2 (the browser sends only `traceparent`) reversed 2026-12-10 by [the-browser-records-and-exports-its-own-spans](#the-browser-records-and-exports-its-own-spans) · tracing is designed now (owner B 2026-12-09): one trace from the click through the RPC and the events to the listener — OpenTelemetry; the browser sends only `traceparent`; locally Jaeger, deployed Google Cloud Trace, one OTLP path; every trace kept (`sample_ratio` 1.0); spans carry ids, the caller's identity and a failed event's body, never a request body; an unexpected error shows *Kode: <8 of the trace id>* |
| [the-browser-records-and-exports-its-own-spans](#the-browser-records-and-exports-its-own-spans) | the browser records its own spans with the OpenTelemetry web SDK — page loads, navigations, each call as the person waited for it, browser errors — and sends them to a new `POST /v1/traces` route on `app_development`, which checks the token and forwards them to Jaeger / Cloud Trace (owner B against A, 2026-12-10); reverses point 2 of the tracing decision |
| [each-service-declares-its-refusals-as-one-error-oneof](#each-service-declares-its-refusals-as-one-error-oneof) | every service declares the refusals a person can meet as one `<Service>Error { oneof }` in its proto, sent as the Connect error's detail; the frontend says each case in id/en instead of the server's English text · rolled out as one sweep of every service (B, 2026-12-22) · kept by one helper per error and a Go test that fails a bare refusal; an untyped one still shows the server's text (A, 2026-12-22) · the rule in CLAUDE.md's *The proto contract*, the how-to in `docs/faq/contract.md` (A, 2026-12-22) |

---

## the-system-runs-on-jakarta-time

> Owner, in chat (2026-09-02) — *"we work on jakarta time, and make it standard"*, answering
> [settlement analytic Q1](../../business/settlement/analytic_context_clarify.md#question): must the
> fold's `day` be Jakarta?
>
> **Raised in settlement, decided for the system.** Recorded here rather than in one service's log,
> because a calendar that is a standard in one service and unstated in the others is not a standard.

**The verdict.** **WIB (UTC+7)** is the system's calendar. Every `DATE` column, every day boundary, every
report window and every "today" means the Jakarta day. Instants stay `TIMESTAMPTZ` — this decides how an
instant becomes a **day**, not how it is stored.

```mermaid
flowchart LR
  I["an instant — TIMESTAMPTZ, absolute, unchanged"]
  I -->|"the ONE conversion"| D["the Jakarta day"]
  D --> C1["DATE columns"]
  D --> C2["report windows"]
  D --> C3["the replay seek boundary"]
  D --> C4["today, yesterday, this month"]
```

### Why it is safe here, and it is a property of the zone rather than a hope

**WIB has no daylight saving and has not changed offset since 1988.** So a Jakarta day is always exactly
24 hours, date arithmetic never meets a 23- or 25-hour day, and `day + 1` is unambiguous. Most
single-timezone standards carry a DST caveat; this one does not.

### The spec

| | |
| --- | --- |
| **storage of instants** | unchanged — `TIMESTAMPTZ`, absolute. A timezone changes rendering and date casts, never the stored instant |
| **the conversion happens ONCE** | at the database session, via **`TimeZone=Asia/Jakarta` in the DSN**. Then `CURRENT_DATE`, `now()::date` and every `timestamptz → date` cast are already Jakarta, and no handler converts anything |
| **in Go** | never `time.Local` — it is whatever the host is set to, and a container is UTC. Where a date is needed explicitly, use a loaded `Asia/Jakarta` location |
| **`DATE` columns** | are Jakarta dates **by definition**, and the column comment should say so |
| **the frontend** | native date inputs produce the browser's local date. Sent as a date string it is already the user's Jakarta day for users in Indonesia — ⚠ and is **not** for anyone elsewhere, which is worth a line rather than a surprise |

### ⚠ DEFERRED — decided, not applied

> Owner, in chat (2026-09-02) — *"note to fix that later"*. **Nothing below has been done**, and the
> system is on UTC until it is. The ordered change list, the gotchas and the one thing to decide first
> live in [development_state/architecture](../../development_state/architecture/context.md) so the next
> agent finds it without re-reading this log.

### ⚠ What is wrong today, checked in code — and it is cheap now

| | |
| --- | --- |
| ⛔ **the DSN sets no timezone** | [`san_dbtarget/target.go:49`](../../../backend/pkgs/san_dbtarget/target.go#L49) builds `host=… port=… user=… password=… dbname=… sslmode=disable` with **no `TimeZone=`**, so the session inherits the server default — **UTC** in the Postgres image. **→ One line, and it is the whole standard for every service at once.** ⚠ Add it to `ProductionDSN` too, and to `san_testdb`, or tests pass on a different calendar than production |
| ⛔ **`settlement_logs.posted_on`** | `DATE NOT NULL DEFAULT CURRENT_DATE` ([migration:62](../../../backend/services/settlement_service/db_migrations/00001_create_settlement_ledger.sql#L62)) — today the **UTC** date. It is the column every settlement report buckets on |
| ⚠ **`expense_records.occurred_at`** | `DATE NOT NULL` — the only other `DATE` in the system, so **there are exactly two columns to get right**, and that is the argument for doing it now |
| ⚠ **~40 `time.Now()` calls in handlers** | each yields host-local time. Harmless for a `TIMESTAMPTZ`, wrong for anything cast to a date. With the DSN set, the cast is Jakarta and these stay correct — which is why the DSN is the fix and 40 edits are not |
| ✅ **nothing depends on UTC on purpose** | one `.UTC().Format(time.RFC3339)` in [inventory_service/service.go:265](../../../backend/services/inventory_service/inventory_v1/service.go#L265), which is an RFC3339 wire value and correct as it is |

### What it closes

| | |
| --- | --- |
| ✅ **settlement's bucket day** | `posted_on`, the fold's `day`, `start_date` and the replay's seek instant become four names for one calendar — [the contradiction](../../business/settlement/analytic_context_clarify.md#contradiction) it was recorded as is resolved by this |
| ✅ **the replay boundary** | a Jakarta seek against a Jakarta bucket. The residual is only the commit-to-publish straddle, handled by the run filter rather than by clock precision |
| ✅ **every future report** | *"which day is this in"* stops being a per-service decision |

⚠ **What it does NOT decide**: whether a *user* in another timezone sees their own day or Jakarta's. The
system's calendar is Jakarta; the presentation question is separate and not raised by anything yet.

✅ Built 2026-11-05 — `backend/pkgs/san_dbsession` sets the session `timezone` to Asia/Jakarta on every connection (dev server, shipment_service, `san`, `san_testdb`); settlement `00009` comments its DATE columns; tests `san_dbsession/session_test.go` and `TestSettlementPost_APostAt2330UTCLandsOnTheJakartaDay` ([development_state/architecture](../../development_state/architecture/context.md)).

✅ Built 2026-11-05 — the two day boundaries the session could not fix: `liability_v1/liability_daily.go` groups and bounds by the Jakarta day ([the-liability-day-is-the-jakarta-day](../../business/balance/context_decision.md#the-liability-day-is-the-jakarta-day)); `inventory_v1/batch_list.go` `soonCutoff(now)` ends the "expiring ≤ 30 days" window at the Jakarta midnight after today's Jakarta date + 30, not at a host-clock instant; tests `TestBatchList_TheSoonWindowEndsWithTheThirtiethJakartaDay`, `TestBatchList_ExpiringSoonCountsTheWholeThirtiethJakartaDay` ([development_state/architecture](../../development_state/architecture/context.md)).

✅ Built 2026-11-06 — the stock-loss expense: `cmd/app_development/expense_poster.go` `PostStockLoss` dates `occurred_at` by `expense_v1.JakartaDay(now)`, not the host clock; test `TestExpensePoster_AWriteOffAt0030WIBLandsOnItsJakartaDay` (00:30 WIB on a UTC clock lands on its Jakarta day) ([development_state/architecture](../../development_state/architecture/context.md)).

✅ Built 2026-11-07 — the frontend's report and list windows (backlog #37): one helper, `frontend/src/lib/jakartaDay.ts` (fixed UTC+7 arithmetic, never the browser's zone) — `jakartaWindowOf` for the screens that send Jakarta `yyyy-mm-dd` days (Analytic, supplier statistics and report, financial account detail and report, settlement list, report and Shop Entries, Team Balance, the daily statement) and `resolveRange` → 00:00 / 23:59:59 WIB bounds for the unix-bound lists (orders, pick queue, restocks, returns, batches); `features/settlement/window.ts` and the local copies are gone. Test `src/lib/jakartaDay.test.ts` runs the 23:30 / 00:30 WIB edges under UTC, Los Angeles, Makassar, Jayapura and Jakarta, so viewer-midnight math fails it on any machine ([development_state/architecture](../../development_state/architecture/context.md)).

## region-stays-its-own-service

> Owner, in chat (2026-10-31): *"yes"* — to [Q8](./context_clarify.md#question), *does `region_service` stay its own
> service?* As recommended.

**The verdict.** `region_service` stays its own service. Its one job is the province → regency → district → village
tree that the address pickers read; no other service routes or prices by region — an order keeps its address as plain
names ([an-address-is-plain-names](../../business/order/context_decision.md#an-address-is-plain-names)), and the
warehouse fee is a percent per warehouse ([warehouse-prices-balance-records](../../business/teams/warehouse/context_decision.md#warehouse-prices-balance-records)).

```mermaid
flowchart LR
  P["the address pickers"] --> R["region_service - the area tree"]
  O["an order"] -.->|"keeps plain names, no region id"| X["no region read"]
```

| | |
| --- | --- |
| what it holds | the area tree, read by the address pickers |
| who reads it | the frontend only |
| revisit when | tracking, or a fee, needs a region |
| ✅ built | nothing changes — this is what runs |

## the-balance-service-is-liability-service

> Owner, in chat (2026-10-31): *"yes"* — to [Q10](./context_clarify.md#question), *is the balance service named
> `balance_service` or `liability_service`?* As recommended, and as
> [liability-stays](../balance/team_balance_design_decision.md#liability-stays) already kept the shipped name.

**The verdict.** The service that holds the pair rows, the threshold (the gate) and the payments between teams is
**`liability_service`**. *Balance* stays the word for the NUMBER (`last_balance`, `balance_after`); *liability* names
what the rows are.

```mermaid
flowchart LR
  S["settlement_service - the order's payout"] --> O["an order's money"]
  L["liability_service - pair rows, the gate, payments"] --> P["what teams owe each other"]
```

| | |
| --- | --- |
| the code | unchanged — `liability_service`, `warehouse.liability.v1`, the *Liability* / *Kewajiban* screens |
| your list | [context.md](./context.md) line 7 still says `balance_service` — reported in the clarify's [the-list-names-balance-service](./context_clarify.md#the-list-names-balance-service) |

## there-is-no-systems-tree

> Owner, in chat (2026-11-02): *"i follow your recomendation"* — confirming the overtaken list, which named [Q9](./context_clarify.md#question), *what does
> `systems/` hold?*

**The verdict.** Nothing — there is no `systems/` rung. You deleted its one doc (`product/systems.md`) on 2026-09-12, and
the docs have three trees (CLAUDE.md HARD RULE 7):

```
docs/business/<big>/<small>.md            what the business needs
docs/technical/<big>/<small>.md           how it gets built
docs/development_state/<big>/<small>.md   how far it has got
```

| | |
| --- | --- |
| ✅ built | nothing to build |

## export-service-is-the-settlement-importer

> Owner, in chat (2026-11-02): *"i follow your recomendation"* — confirming the overtaken list, which named [Q11](./context_clarify.md#question), *is
> `export_service` a service, and is it in the list?*

**The verdict.** It was built under another name: **`settlement_importer_service`** (2026-09-29), the service that reads
a marketplace's settlement export, from your [settlement_importer.md](../../business/settlement/settlement_importer.md).
There is no `export_service`.

```mermaid
flowchart LR
  E["export_service, deferred in settlement context.md"] -.->|"built as"| I["settlement_importer_service"]
  I --> S["settlement_service, the ledger it posts to"]
```

| | |
| --- | --- |
| ⚠ [settlement context.md](../../business/settlement/context.md) line 34 | still names `export_service` — reported in [the-doc-still-names-export-service](../../business/settlement/context_clarify.md#the-doc-still-names-export-service) |
| ⚠ the list in [context.md](./context.md), lines 5–15 | does not name it — one of several built services the list predates. Yours to add |
| ✅ built | `backend/services/settlement_importer_service/` |

---

## a-pure-index-is-added-without-asking

> Owner (Heri), in chat (2026-11-09): *"A"*, as recommended — to: the speed audits propose indexes they do not apply, because an index migration is the owner's call (HARD RULES 2 and 3); give a standing OK for pure index additions, or ask each time?

**The verdict.** A **pure index addition** — a new index (plain, partial, or `pg_trgm`) through `san migrate create` in the owning service, changing **no** query, code path, write, constraint or result — is **added without asking** when a performance audit **measures a real gain** at a realistic volume. It is reported in the slice's summary with its before / after figures and recorded in the audit (`✅ applied`).

| | |
| --- | --- |
| covered | a new index, and the `ANALYZE` / extension it needs |
| **still asked** | a query rewrite, a running total or other denormalisation, a write-path change, a dropped or altered index or constraint, anything a lock-order or concurrency audit must re-prove |
| the measure | the audit's probe before and after, at the volume it names — no index on a guess |

Narrows HARD RULES 2 and 3 for this one case; everything else they cover still comes to the owner.

---

## generated-files-are-kept-seven-days

> Owner (Heri), in chat (2026-11-09): *"A"*, as recommended — to: how long are merged label PDFs (`order_labels`) and table exports (`TABLE_EXPORT`, the order export) kept? Nothing deletes them today (backlog #38).

**The verdict.** A file the system **generates for a download** — a merged label PDF, a table export, an order export — is kept **7 days** from when it was made. A **daily** sweep deletes the stored object and its document row once it is older; its link expires on its own before that. Anyone who needs it again makes it again: the data behind it never goes away.

| | |
| --- | --- |
| swept | generated downloads only — `order_labels`, `TABLE_EXPORT`, the order export's file |
| never swept | an uploaded file — a label, a receipt, a statement, proof of payment, a document a person shared |
| the sweep | daily, idempotent, bounded per run; a `san` command to run it by hand |

⚠ Not built.

✅ **Built 2026-11-11.** `document_v1.Service.SweepGeneratedFiles` (a Go method, not an RPC): `order_labels`, `table_export` and `order_export` rows made more than 7 days ago, never a shared one, oldest first, at most 1 000 a run in transactions of 100 under an advisory lock (`FOR UPDATE SKIP LOCKED`) — the object and thumbnail, then the row; a second run finds nothing. Daily: a ticker in the server's process (nothing else schedules a job), first run a minute after start, `GENERATED_FILE_SWEEP_EVERY` (default `24h`, `0` off); by hand: [`san document sweep-generated`](../../tools/san.md#document-sweep-generated) (`--dry-run`, `--limit`). Index `documents_generated_created_idx` (document `00012`, [a-pure-index-is-added-without-asking](#a-pure-index-is-added-without-asking)): a run of 2 000 files 1.03 s → 0.14 s at 316 000 documents ([audit](../../../audits/services/document_service/performances/SweepGeneratedFiles.md)). Raced against itself, a download and a share — safe. Flow: [document rpc.md](../../services/document_service/rpc.md#the-generated-file-sweep--a-download-is-kept-seven-days-not-an-rpc).

---

## a-trace-runs-from-the-click-to-the-listener

> ⛔ **SUPERSEDED for point 2 — what the browser sends** *(2026-12-10)* **by [the-browser-records-and-exports-its-own-spans](#the-browser-records-and-exports-its-own-spans)**: the browser now records its own spans (OpenTelemetry web SDK) and sends them to a `POST /v1/traces` route on our server. Every other point stands.

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-09): **"B"** — to *"2 of 7: tracing (OpenTelemetry) — deferred 2026-11-20 (\"for now, defer it, we talk further later\"), discussed only. **A** (recommended): close it here and fold it into the deploy question. **B**: design it now — where the browser sends its traces, how much is sampled, what a trace may carry. **C**: keep it parked."* Then, point by point (one question each, below).

**Found before asking.** `event_source` already injects the trace context into every Pub/Sub message (`sender.go`) and continues it in the push handler (`push.go`), but no `TracerProvider` or propagator is set anywhere — the global defaults are no-ops, so nothing is recorded or carried today. The deploy target is Cloud Run ([san-deploy-ships-one-service-to-cloud-run](../development/workflow_decision.md#san-deploy-ships-one-service-to-cloud-run)).

| point | the owner's answer |
| --- | --- |
| 1 · where traces go | **A**, as recommended — *"locally, a Jaeger container joins docker-compose next to Postgres, Pub/Sub and Redis, with its viewer at `localhost:16686`. Once deployed, traces go to Google Cloud Trace. The code is the same in both places (OTLP), and only the address in the config changes."* |
| 2 · what the browser sends | **A**, as recommended — *"the browser starts the trace and sends only its id (a `traceparent` header on every call). Everything on the server then appears under that one id, from the first call through the events to the listener. Nothing is recorded inside the browser itself, so there's no open trace address to protect."* Asked with it: *"we have endpoint for export trace frontend right?"* — no: neither revamp nor warehouse_infra has one, and A needs none. All of it is OpenTelemetry (W3C `traceparent`, OTLP), as warehouse_infra's `shared/custom_connect/tracer.go` already does with Cloud Trace |
| 3 · how much is kept (sampling) | **A**, as recommended — *"keep every trace, everywhere. One config value (`sample_ratio`, 1.0) can lower it later if Cloud Trace gets expensive."* (parent-based: a call carrying the browser's `traceparent` keeps the browser's choice) |
| 4 · what a trace may carry | **B** (against the recommendation A), plus *"add identity too"* — to *"**A**: a trace carries ids and names of things only: the call's name, the team, the user, the row's id, the status and the error text; never a request or event body — `push.go` stops writing the body. **B**: the same as A, but a failed event still carries its body (as today), because it's handy when debugging and only on failures. **C**: anything, request bodies included."* So: ids, names of things, status and error text on every span; a FAILED event's span keeps `event.payload` (`push.go` unchanged) — never a request body, never a successful event's body; and every span carries the caller's **identity** (`role_base.v1.Identity`: `identity_id`, `identity_type`, `username`, `agent`, `agent_version` — ⚠ my spec: not `expired_at`), on an RPC from the auth interceptor, on a listener from the identity the message carries |
| 5 · what the person sees (the trace id on an error) | **A**, as recommended — *"only an unexpected error (the server failed, or couldn't be reached) shows a short code under its message, such as Kode: 4bf92f35, with a copy button. Copying gives the full trace id, which opens the whole trace in Jaeger or Cloud Trace. A refusal that's already explained in words shows no code."* |

**The verdict.** One OpenTelemetry trace runs from the person's click to the listener that heard the event:

| part | what it does |
| --- | --- |
| the browser (the web app and the extension) | starts a trace per call and sends only `traceparent` (an interceptor in the shared transport); records no spans of its own and exports nothing — there is no browser trace endpoint |
| the server | every RPC continues the browser's trace (`otelconnect`, trusting the remote parent); `event_source` carries it through Pub/Sub to the listener, as it already writes; a W3C TraceContext + Baggage propagator and a `TracerProvider` set at start |
| where it goes | an OTLP exporter: locally **Jaeger** (a docker-compose service, viewer `localhost:16686`); deployed, **Google Cloud Trace** (⚠ my spec: OTLP to Google's telemetry endpoint with the service's own credentials — proven at the deploy); the address and `sample_ratio` (1.0) in the config |
| what a span carries | the call's name, ids and names of things, the status and the error text, and the caller's **identity** (`identity_id`, `identity_type`, `username`, `agent`, `agent_version`); a failed event's body (`event.payload`, as `push.go` writes it); never a request body or a successful event's body |
| what the person sees | an UNEXPECTED error (the server failed — Internal, Unknown, DataLoss — or could not be reached — Unavailable, DeadlineExceeded) shows *Kode: <first 8 of the trace id>* under its message with a copy button giving the full id; a refusal explained in words (FailedPrecondition, InvalidArgument, PermissionDenied, NotFound, AlreadyExists, ResourceExhausted…) shows none — ⚠ my spec, the code split |
| ⚠ my spec — CORS | `traceparent` (and `tracestate`) join the allow-list of every server the browser and the extension call |
| ⚠ my spec — the stable build and the e2e PC | the exporter is off when no address is configured (spans are dropped, nothing fails); dev and the stable build point at the local Jaeger |

⛔ Not built — backlog #339 (P1: the server, Jaeger, the config) and #340 (P2, after P1's green: the browser's `traceparent`, CORS, the code on an error).

✅ **Built 2026-12-09 — P1, the server (#339).** [`backend/pkgs/san_tracing`](../../../backend/pkgs/san_tracing/): `Setup` sets the W3C TraceContext + Baggage propagator ALWAYS and, when `tracing.otlp_endpoint` is set, an SDK `TracerProvider` (parent-based `TraceIDRatioBased(sample_ratio)`, 1.0 by default; resource `service.name` only — never read from the environment) with a batching OTLP/gRPC exporter; no endpoint = nothing recorded or sent, and the caller's trace is still carried into the events. `HandlerInterceptor` is `otelconnect` v0.9.0 with `WithTrustRemote` — FIRST in the handler chain of `app_development` and `shipment_service` (a call refused by validation or the access check is still a span); the access interceptor writes the caller's identity onto the RPC's span the moment it knows it, `event_source`'s push handler the event's identity onto the listener's (its inject/extract and a failed event's `event.payload` unchanged); the services' internal client carries `traceparent` on every service-to-service call (`san_tracing.Transport`). Jaeger `2.23.0` joins `docker-compose.yaml` (no profile; viewer :16686, OTLP :4317/:4318); `san dev run` starts the API with `OTLP_ENDPOINT=http://localhost:4317`, the stable pipeline writes a `tracing` block into `config.yaml` (service `app_stable`), and the binaries flush their buffered spans after the drain (5 s cap). Proven: `cmd/app_development/tracing_test.go` — the app's own chain, an in-memory recorder and an in-memory Pub/Sub (`pstest`): one trace id from the browser's `traceparent` through the RPC, a service-to-service hop and the published event to the listener, each span the child of the one before, the five identity fields on the RPC, hop and listener spans, the request body and a successful event's body on none, a failed event's body kept (5 of 5 mutants killed); `san_tracing`'s tests, one sending a span to a real Jaeger 2.23 and finding it through Jaeger's query API; and the real binary against Jaeger — an unauthenticated `AppList` carrying a `traceparent` landed as the browser span's child under service `app_development`. ⚠ my spec, the build's: the attribute keys `identity.id` · `identity.type` · `identity.username` · `identity.agent` · `identity.agent_version` (the id as text; username/agent/agent_version only when set); dev points at Jaeger only through `san dev run` (a server started any other way — the e2e's, the speed audit's, a bare `go run` — exports nothing unless given `OTLP_ENDPOINT`), and an `OTLP_ENDPOINT` already in the environment wins; `shipment_service` stays off until its deploy sets the address (Cloud Trace, P1's ⚠ above, proven at the deploy). Flow: [san.md — Traces](../../tools/san.md#traces--jaeger).

✅ **Built 2026-12-10 — P2, the browser (#340).** Every call of the web app and San Warehouse Extension (ONE transport, [`frontend/src/transport.ts`](../../../frontend/src/transport.ts) — the extension's panel and popup reach our server through the same `api/clients.ts`) starts its own trace: `traceInterceptor` ([`frontend/src/api/trace.ts`](../../../frontend/src/api/trace.ts)), first in the transport's interceptor list, sets a fresh `traceparent` (`00-<32 hex trace id>-<16 hex parent id>-01`: sampled, neither id all zeros) and nothing else — no browser span, no export. It tags whatever the call throws with that trace id (a WeakMap, the error object untouched): the server's error, a `fetch` that got no answer (Connect wraps it as Unknown, the original as `cause`), the deadline's reason, a server stream's error raised while it is read. The extension's two other transports do not reach our server and carry none: the service worker's (Seller Centre reads) and San Remote's hub link. `traceparent` + `tracestate` joined the CORS allow-list of both servers the browser calls — `app_development` (dev and the stable exe) and `shipment_service` (`withCORS`). What the person sees: `rpcError` notes the trace of the sentence it returns for an UNEXPECTED error (`UNEXPECTED` = Internal, Unknown, DataLoss, Unavailable, DeadlineExceeded); the toast host ([`components/feedback/Toaster.tsx`](../../../frontend/src/components/feedback/Toaster.tsx)) wraps `toaster.create` ONCE — a toast whose title or description IS that sentence keeps the trace in its meta and draws *Kode: <first 8>* (en *Code*) under the message as a `CopyText` whose copy is the full id (test ids `toast-trace-code`, `toast-trace-code-line`); none of the 281 `toaster.create` sites changed. ⚠ my spec, the build's: the note is spent by one claim and lapses once the current task's microtasks have run, so a sentence said elsewhere never hands its trace to a later toast; an unexpected error drawn INLINE (a dialog's error line, a picker's failed read — ~140 sites) shows no code, only a toast does; the full id also goes to the console beside the raw text (`rpcError [Unavailable] trace <id>`). Proven: `frontend/src/api/trace.test.ts` (30 — the header's format; a new trace and parent id per call; on the app's own interceptor list beside the token; read off the real browser transport, the call's own id on the five codes and on none of the 11 others; no answer, the deadline, a failing server stream; the note claimed once and lapsing), five new *Components/Feedback/Toaster* stories (the code is THIS call's trace — the first 8 shown, the whole id copied — in en and id, on no answer, on a phone; a refusal in words shows none), the pre-check tests of both servers (`TestAPreCheckAllowsTheBrowsersTrace`); 15 of 15 mutants killed (the code split both ways, the 8, the host's drawing, the app's list, the cause, the lapse, one id for every call, each server's header list). A code's trace: [san.md — Traces](../../tools/san.md#traces--jaeger).

✅ **Built 2026-12-10 — the deployed shipment_service sends its traces to Google Cloud Trace (#346)** — P1's ⚠ *OTLP to Google's telemetry endpoint with the service's own credentials*, as specced. [`san_tracing`](../../../backend/pkgs/san_tracing/google.go)'s config gains `credentials` (env `OTLP_CREDENTIALS`) and `project_id` (env `TRACE_PROJECT_ID`): `credentials: google` signs every export with Google's Application Default Credentials — on Cloud Run the service account the revision already runs as, from the metadata server; never a key file — at the narrowest scope (`trace.append`), and files the spans under `gcp.project_id` (the deploy's project, else the account's own), which Google's endpoint requires. Empty = no credentials, as before (the local Jaeger unchanged). Refused at start instead of failing span by span: an unknown kind, `google` over plain `http://`, Google's endpoint with no credentials, no project anywhere, no account to be found. [`san deploy`](../../tools/san.md#deploy) sets `OTLP_ENDPOINT=https://telemetry.googleapis.com`, `OTLP_CREDENTIALS=google`, `TRACE_PROJECT_ID=<the project>` on every deploy (`--update-env-vars`, or inside the env file `--allowed-origins` writes, which replaces the whole plain environment), and its preflight WARNS — never stops — when the Telemetry API is not enabled in the project. ⚠ my spec, the build's: the runtime account's role (*Cloud Telemetry Traces Writer*) and the API's enabling are the operator's once-per-project steps, like the other IAM the deploy never grants ([san.md — `deploy`](../../tools/san.md#deploy), *What it does NOT do*); a refused export never stops the service (logged, its spans dropped). Proven: `san_tracing/google_test.go` — a fake OTLP/gRPC endpoint over TLS and a fake Google token endpoint behind a service account made in the test: every export carries `authorization: Bearer <the account's token>`, the token asked only for `trace.append`, `gcp.project_id` the deploy's project (else the account's), and no credentials send no authorization and fetch no token (7 of 7 mutants killed); `shipment_service`'s config reads the three settings from the environment; `san deploy`'s tests — the trace settings are names `san_tracing.Configuration` reads, in the deploy args and in the env file, and the Telemetry API check only warns (6 of 6 mutants killed). Nothing was deployed: the first real trace in Cloud Trace is checked at the owner's next deploy.

---

## the-browser-records-and-exports-its-own-spans

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-10): **"B"**, against my recommendation A — to *"What do you want from frontend tracing? **A** (recommended): the page name on every call's trace — the frontend sends the current route pattern (e.g. `/orders/:id`, no ids or query) in the standard `baggage` header; the server already understands it and copies the page onto the span (e.g. `app.page`); no browser OpenTelemetry, no new endpoint, only `baggage` on the CORS allow-list; a page that makes no call leaves no trace. **B**: full OpenTelemetry in the browser — the OpenTelemetry web SDK records page loads, navigations, call times as the user felt them, and browser errors; a new `POST /v1/traces` route on `app_development` checks the token and forwards the spans; it reverses decision point 2 ("the browser records nothing"), adds weight to the frontend bundle, and is one more endpoint to secure. **C**: A now, B later, once the app is mature enough to deploy."* Asked after *"so our app still cant track what page open in frontend ?"*, *"and frontend dont have opentelemetry implemented"* and *"as i know for implementing that, we have single service endpoint to export frontend telemetry, right ?"* — no: neither revamp nor warehouse_infra has one (re-checked 2026-12-10, as on 2026-12-09); B builds it.

**It reverses** point 2 of [a-trace-runs-from-the-click-to-the-listener](#a-trace-runs-from-the-click-to-the-listener) — *"records no spans of its own and exports nothing — there is no browser trace endpoint"* (2026-12-09). Everything else there stands: the server's spans, Jaeger / Cloud Trace over one OTLP path, `sample_ratio` 1.0, what a server span carries, the *Kode* on an unexpected error.

**The verdict.** The browser records spans of its own with the OpenTelemetry web SDK and sends them to our server, which forwards them where the server's own spans already go:

```mermaid
flowchart LR
  B["the browser: a page load, a navigation, a call, a browser error"] -->|"OTLP, POST /v1/traces"| R["app_development: checks the token, forwards"]
  B -->|"traceparent on every call"| S["the RPC's server spans"]
  R --> X["the server's exporter"]
  S --> X
  X --> J["Jaeger locally, Cloud Trace deployed"]
```

| part | what it does |
| --- | --- |
| what the browser records | page loads, navigations (which page is open), each call as the person waited for it, browser errors |
| where it sends them | a new OTLP receive route, `POST /v1/traces`, on `app_development`: it checks the caller's token and forwards the spans through the exporter the server already has — Jaeger locally, Google Cloud Trace deployed |
| what stays | `traceparent` on every call, the server's spans under it, the *Kode* on an unexpected error |
| what is given up | *"no open trace address to protect"* — one more endpoint to secure; the frontend bundle grows by the SDK |

**What it does NOT settle** (asked next, one at a time): what one trace is (one per call, as today, or one per page visit); signed-out pages (the sign-in page has no token); what a browser span may carry (the route pattern or the full URL, ids); how much of the browser's spans is kept; San Warehouse Extension; clicks.

⛔ **Not built** — no backlog row yet (written once the points above are settled). Today the browser sends only `traceparent` ([`frontend/src/api/trace.ts`](../../../frontend/src/api/trace.ts)); there is no `@opentelemetry` package in the frontend and no OTLP receive route on any server. The comments in `trace.ts`, `transport.ts` and CLAUDE.md's *Tracing* section change with the build.

🔄 *(2026-12-10)* **Point 1 settled in chat — one trace per page visit, ended when the person navigates away.** Owner: *"B, and trace ending we move navigation, its okay ?"* — against my recommendation A — to *"1 of 6 · What one trace is. **A** (recommended): one trace per call, like today — each call's trace starts with a browser span (the call's name, how long the person waited, the page it was made from), the server's spans under it; a page load or navigation is its own short trace with the same page tag; *Kode* still opens just the one failed call. **B**: one trace per page visit — the page view is the root and every call made on that page sits under it; a page left open all day becomes one huge, never-ending trace, and *Kode* opens the whole visit. **C**: one trace per click — each click is the root of the calls it causes; needs the click-tracking add-on and a heavier async context; calls no click caused start their own traces."* So: the page view is the trace's root span, every call made on that page is its child (the server's spans under the call), and the root ends when the person navigates to another page. *Kode* (the trace id) opens the whole visit; the failed call is the red span in it. ⚠ my spec: a change of the PATH ends the visit (`/orders/1` → `/orders/2` too); a change of only the query (a filter, a page of a list, a tab kept in the URL) stays in it; closing or hiding the tab ends and sends it (`pagehide` / `visibilitychange`). Open, asked next: a page left open with no navigation — the bell's unread count asks every 60 s on every page (`features/notifications/queries.ts`), so a page open all day would hold ~480 calls in one trace.

🔄 *(2026-12-10)* **Point 1's follow-up settled in chat — a background refresh is not part of the visit.** Owner: *"A"*, as recommended — to *"1 of 6, follow-up · a page left open. **A** (recommended): background refreshes get their own trace — the bell's 60-second check and the settlement-import progress check each get their own small trace, still tagged with the page; a visit then holds only what the page itself asked for. **B**: keep everything in the visit, but cap it at 30 minutes — the next call starts a new visit trace for the same page. **C**: no limit — a visit lasts until navigation or the tab is hidden, bell calls included."* So: a call made by a timer (`refetchInterval` — the bell's unread count, the settlement import's progress) is the root of its own short trace, tagged with the page; everything else the page asks stays under the visit. Asked with it: *"we still need capped time ?"* — asked next, because a work page (`opname-count`, `pick-queue`, `bulk-pick`) still gathers one call per scan or count in a single visit.

🔄 *(2026-12-10)* **Point 1's cap settled in chat — a visit lasts at most 30 minutes.** Owner: *"A"*, as recommended — to *"1 of 6, cap · how long one visit can last. **A** (recommended): 30 minutes from the start of the visit — after that the visit's trace closes, and the next call on the same page starts a new visit trace with the same page tag; a long scanning session becomes several traces of a few hundred calls each, and *Kode* opens at most 30 minutes of work. **B**: a limit on calls, 200 per visit — caps the size directly, but how long a trace covers depends on how fast the person works. **C**: no cap — a visit lasts until navigation or the tab is hidden, even if that's thousands of calls."* So: a visit ends at the first of a path change, the tab hidden or closed, or 30 minutes after it started; the next call on the same page starts a new visit trace with the same page tag.

⛔ *(minutes later)* **The cap's 30 minutes above is withdrawn — 15 minutes instead.** Owner: *"sorry, make it 15 minute"*. 🔄 *(2026-12-10)* **Point 1's cap, as now settled:** A with the owner's own figure — a visit ends at the first of a path change, the tab hidden or closed, or **15 minutes** after it started; the next call on the same page starts a new visit trace with the same page tag.

🔄 *(2026-12-10)* **Point 2 settled in chat — the sign-in page's spans wait for the sign-in.** Owner: *"A"*, as recommended — to *"2 of 6 · Pages without sign-in. The new route only accepts spans from a signed-in user, but `/login` has no token yet (the only such page; `/connect-agent` sends a signed-out visitor to `/login`). **A** (recommended): hold the sign-in page's spans until sign-in succeeds — the browser keeps them and sends them with the new token; signing in navigates away, which ends the `/login` visit anyway; someone who gives up without signing in has their browser spans dropped; the server still records its own span of every Login call through `traceparent`; the route never accepts anything without a valid token. **B**: the browser doesn't trace `/login` at all — only the server's span of the Login call. **C**: accept spans from `/login` without a token, with size and rate limits — an open endpoint anyone on the internet can send junk to."* So: `POST /v1/traces` refuses every request without a valid token; the browser holds what it recorded while signed out and sends it with the first token it gets; spans still held when the tab closes signed out are dropped.

🔄 *(2026-12-10)* **Point 3 settled in chat — a browser span carries what a server span may, nothing more.** Owner: *"A"*, as recommended — to *"3 of 6 · What a browser span may carry. **A** (recommended): the same rule as server spans — the page as its route pattern (`/orders/:id`) with the ids from the path as separate tags; the call's name, status and error text; a browser error's message and stack trace; the browser, device kind (phone or desktop) and app build version. Never carried: the URL query (filters, search text), request bodies, what's on the screen. Who the person is gets stamped on the spans by the server from the token, so the browser can't claim to be someone else. **B**: everything in A plus the full URL with its query — filters and search text show what the person was looking at, but search text can hold customer names, phone numbers and addresses, all of it in Jaeger and Cloud Trace. **C**: less than A — the route pattern only, no ids."* So: `page.route` (the pattern) + one tag per path id; the call's name, status, error text; an error's message + stack; browser, device kind, build version; the five identity fields written by `POST /v1/traces` from the token (any identity the browser sent is overwritten); never the query, a body, or screen text.

🔄 *(2026-12-10)* **Not asked — already settled.** *How much is kept*: point 3 of [a-trace-runs-from-the-click-to-the-listener](#a-trace-runs-from-the-click-to-the-listener) — *"keep every trace, everywhere"* — so every visit is kept (`sample_ratio` 1.0, one config value). *San Warehouse Extension*: that decision's browser row is *"the browser (the web app and the extension)"*, so the extension's pages record too. ⚠ my reading: an extension page's visit is the page opened (popup, panel) and its path is its `MemoryRouter` path; the extension's two other transports (the service worker's Seller Centre reads, San Remote's hub link) reach no server of ours and carry nothing, as today.

🔄 *(2026-12-10)* **Point 6 settled in chat — a click is a moment on the visit, named by its test id.** Owner: *"A"*, as recommended — to *"6 of 6, the last one · Clicks. **A** (recommended): clicks as moments in the visit — each click is marked on the visit's timeline with the time and the clicked element's test id, never its text ("clicked `pick-queue-scan-submit` at 10:02:03", the calls that followed after it); a small click listener, no extra library; about 4,400 test ids already exist. **B**: no clicks. **C**: clicks as their own spans with the calls they caused nested under them — needs the OpenTelemetry click add-on plus zone.js (a bigger bundle, a slowdown on every async step)."* So: one span EVENT per click on the open visit (`click`, the nearest `data-testid` up the tree; a click with none is ⚠ my spec: not recorded); no click spans, no user-interaction add-on, no zone.js. **Every point is now settled** — the build cards follow.

⛔ **Not built — backlog #356** (P3, the server: `POST /v1/traces` on `app_development` — token check, identity stamped from the token, the attribute list, a size cap, forwarded through the server's own OTLP path; card t_83311ab0) **and #357** (P4, the browser: the web SDK, one trace per visit with its end rules, a timer's call on its own trace, clicks by test id, errors, held-until-token, the extension; card t_cd26d420 — after #356's green). Today the browser sends only `traceparent`; the comments in `trace.ts` / `transport.ts`, CLAUDE.md's *Tracing* and the tester's `app/trace_wants_to_run_from_the_click.spec.ts` (one trace per call) change with #357.

✅ **Built 2026-12-10 — P3, the server's door (#356).** `POST /v1/traces` on `app_development` (dev and the stable exe) — [`san_tracing.Receiver`](../../../backend/pkgs/san_tracing/receive.go), mounted by [`mountBrowserSpans`](../../../backend/cmd/app_development/browser_spans.go) beside the RPCs, inside `withCORS` (its pre-check asks POST, Content-Type, Authorization — all already on the list, so the list is unchanged). OTLP/HTTP in protobuf (`application/x-protobuf`) or JSON (`application/json`, the spec's hex ids read as bytes, nanoseconds digit for digit); the answer is OTLP's, in the request's own format. **The token first:** no token, a bad, foreign-signed or expired one → 401 before the body is read, nothing forwarded — the session signer's `Verify`, as the access interceptor checks an RPC's; ⚠ my spec: an AI agent's credential (`wha_…`) is refused too (an agent runs no browser). **Who sent it:** the five `identity.*` fields from the token written onto EVERY span, after dropping any the browser wrote (span and resource). **What a span keeps** — ⚠ my spec, the allow-list `browserKeys` (OpenTelemetry's names): `page.route` + `page.param.<name>`; the call's `rpc.*` / `http.*` name, status and error text (the span's status message too); an error's `exception.type/message/stacktrace`; `browser.brands/platform/mobile` (the device kind), `user_agent.original`; `service.version` (the build); a click event's `click.test_id`. Every other key is dropped and counted in the span's `dropped_attributes_count`; a map or bytes value is dropped; `url.full` / `http.url` / `http.target` / `url.path` keep no query or fragment, and a span's or an event's NAME is cut at `?`; unknown proto fields are discarded. The resource is rebuilt: `service.name` **`app_web`** (⚠ my spec — `app_extension` when the extension names itself; any other name, the server's included, becomes `app_web`), the allowed keys, and — deployed — the server's `gcp.project_id` (Google's endpoint refuses a span without one; a project the browser named is dropped). **Size:** ⚠ my spec, 1 MiB per request (`MaxReceiveBytes`, the web SDK's largest batch) — more is refused whole (413), declared or streamed; a compressed body is refused (415). **Forwarded the server's own way:** an OTLP client made from the SAME options as the server's exporter (`exporterOptions`: endpoint, TLS, #346's Google credentials), synchronously, at most 5 s; no endpoint = accepted and dropped; a trace store that is down → still 200, the spans counted as rejected (`partial_success`, so the browser does not resend), the loss logged. `Shutdown` closes that client after the provider. The stable build's `serverRoots` gains `/v1/traces`. The server's own spans and the *Kode* rule are unchanged; no frontend change (#357 builds the browser). Proven: [`san_tracing/receive_test.go`](../../../backend/pkgs/san_tracing/receive_test.go) against a fake OTLP/gRPC collector on 127.0.0.1 — a signed-in sender's spans arrive with ids, parents, times, kind and status as sent and the token's five identity fields; a forged identity overwritten; the query, unknown keys, a click's text, a map value, the scope's and the resource's extras dropped and counted; the extension's service name kept, any other replaced; no token / a bad token → 401, nothing forwarded; 1 MiB + 1 KiB refused (declared and streamed), 1 MiB − 1 KiB forwarded; no endpoint → 200, nothing sent; the web SDK's JSON with hex ids; another method, media type, gzip, junk, a non-hex id refused; a store that is down → 200 with both spans rejected in 0.3 s; Google credentials sign the browser's export with the service account's token and file it under the deploy's project; and, against the local Jaeger 2.23, the browser's two spans found under `app_web` in their trace. [`cmd/app_development/browser_spans_test.go`](../../../backend/cmd/app_development/browser_spans_test.go): the real signer and CORS wrapper — a live session 200; no token, nonsense, another secret, expired, no Bearer scheme, an agent's credential 401, each answer carrying the app's origin; the CORS pre-check on `/v1/traces` answered with the origin, POST and both headers, another origin refused.

✅ **Built 2026-12-11 — P4, the browser (#357), on #356's door.** The web app and San Warehouse Extension's popup and side panel record their own spans and send them to `POST /v1/traces`. **The record** ([`frontend/src/telemetry/recorder.ts`](../../../frontend/src/telemetry/recorder.ts)) loads with the page and imports no OpenTelemetry: it makes the ids itself, so a call's `traceparent` goes out before the SDK is there. **One trace per page visit:** the visit is the root span, named by the route pattern; every call the page makes is its child (`traceInterceptor` in [`api/trace.ts`](../../../frontend/src/api/trace.ts) starts the call span — `<service>/<method>`, its `rpc.*` name and, on a failure, `rpc.connect_rpc.error_code` and the error text — and sends `traceparent: 00-<the visit's trace id>-<the call's span id>-01`, so the server's spans hang under the call). A visit ends at the first of a PATH change (`/orders/1` → `/orders/2` too; a query-only change stays in it), the tab hidden or closed (ended and sent at once, a `keepalive` request), or 15 minutes from its start; the next call, click or error on the same page opens a new visit with the same page tag (⚠ my spec: a click or an error reopens one too). **A timer's call** — a polled read's refresh: it already holds an answer and its `refetchInterval` is on — is the root of its own short trace, tagged with the page: the read passes `timerCall(context)` as its call options (the bell's count and list, the settlement import's list and file); its first read stays in the visit. **Clicks:** one `click` event per click on the open visit, `click.test_id` = the nearest `data-testid` — none = not recorded, never the text (a capture-phase listener: a click whose handler stops it still counts). **Browser errors:** a window `error` or an unhandled rejection is an `exception` event on the visit (type, message, stack). ⚠ my spec: at most 500 events per visit (`EVENT_LIMIT`), more are counted, not kept. **A span carries** `page.route` (the router's matched pattern, `(unmatched)` when none — ⚠ my spec) and `page.param.<name>` per path id (a splat is no id), the call's name, status and error text; the resource: `service.name` `app_web` / `app_extension`, `service.version` (`VITE_BUILD_VERSION`, the stable pipeline's commit — ⚠ my spec; else `dev`), `browser.brands/platform/mobile` and `user_agent.original` — never the query, a body or screen text; identity is the server's. **The SDK** ([`telemetry/sdk.ts`](../../../frontend/src/telemetry/sdk.ts), [`exporter.ts`](../../../frontend/src/telemetry/exporter.ts)) is imported after the page's `load`, at an idle moment, from its own `telemetry` chunk (43.6 kB, 13.0 kB gzip — never modulepreloaded; the first paint gains only the record, ~1.8 kB gzip); it turns each finished record into a span with the record's own ids and times, batches every 5 s, and POSTs OTLP/HTTP JSON with `Authorization: Bearer <the token held when the span ENDED, else when it started>` — so a span never leaves under the next person's sign-in. **Signed out** (`/login`): spans are held and sent with the first token (an empty token is no token); still held when the tab closes = dropped (⚠ my spec: at most 512 held). A send larger than a `keepalive` allows (60 000 B) is split in halves; a failed send is dropped, never retried. Every visit is kept (1.0). *Kode* keeps its shape and is now the trace id of the VISIT the failed call belongs to (a timer call's: its own) — two failed saves on one visit show one code. **The extension:** a visit = the page opened (`/popup`, `/sidepanel`) plus its MemoryRouter path; its Seller Centre and San Remote transports carry nothing. The sign-in form gained its test ids (`login-form-username|password|remember|submit`). Proven: [`telemetry/sdk.test.ts`](../../../frontend/src/telemetry/sdk.test.ts) and [`api/trace.test.ts`](../../../frontend/src/api/trace.test.ts) — a call's trace is its visit's, its parent the visit; a new path, a hidden tab and 15 minutes on fake timers each end the visit, a query change does not; the attribute list; a click by test id and none without one; an error's message and stack; held-until-token, an empty token held, the end-time token; the keepalive split; a timer call's own trace ([`api/timerCall.test.ts`](../../../frontend/src/api/timerCall.test.ts), the real TanStack observer on fake timers); 28 of 28 mutants killed. The exporter's real JSON read by #356's `decodeRequest` + `clean`: 3 spans, none dropped. In a real Chromium on the production build against a fake API: the `/login` visit, its Login call and the `login-form-submit` click held, then sent with the new token in one trace; the home visit's calls its children; a hidden tab sent its visit at once; a full-page leave sent the `/teams` visit with its three calls. Breaks on purpose: the tester's `app/trace_wants_to_run_from_the_click.spec.ts` (one trace per call).

---

## each-service-declares-its-refusals-as-one-error-oneof

> Owner (Heri), in chat (2026-12-22) — *"Avoiding Verbose Error On Frontend. 1. every backend service have proto contract for well known error"* (his sketch: `StockOnOpnameError`, `OrderNotFoundError`, and `message OrderServiceError { oneof err { stock_on_opname …; order_not_found …; … other error } }`) *"2. and frontend can use them. sowe can minimalize verbose error"*; then *"A"*, as recommended — to: what shape do the typed errors take? **A** one `<Service>Error { oneof }` per service, sent as the error's detail, the three typed details of today folded in; B one standalone message per error, no wrapper (today's three); C keep the server's sentences, only shorter and Indonesian on the server.

**The verdict.** Every backend service declares the **refusals** a person can meet in its proto contract: one message per error carrying its facts (ids, counts), and one `<Service>Error` whose `oneof err` lists them all. A refusal answers with its Connect code as today (FailedPrecondition, NotFound, …) **and** that wrapper as the error's detail (`connect.NewErrorDetail` + `AddDetail`) — an error never rides in a response message. The frontend decodes one wrapper per service, switches on its case (TypeScript checks every case is handled) and builds the sentence from the fields in id / en, instead of showing the server's English text.

| | |
| --- | --- |
| the contract | per service: `<Service>Error { oneof err { … } }`; each case its own message named for the error (`StockOnOpnameError`, `OrderNotFoundError`) |
| on the wire | the Connect code stays; the wrapper is the error's detail |
| the frontend | one decoder per service (`findDetails(<Service>ErrorSchema)`), an exhaustive `switch` on the case, the sentence from `en.json` / `id.json` |
| folded in | `OrderTransactionRefusal` and `RestockReferenceInUse` (inventory), `ProductCategoryDeleted` (product) — the details sent today |
| scope | refusals; a fault (Internal, Unavailable, …) keeps [a-trace-runs-from-the-click-to-the-listener](#a-trace-runs-from-the-click-to-the-listener)'s translated sentence and *Kode* |
| what is given up | B's lighter proto (no wrapper to keep in step with the errors); C's no-contract-work |

**What it amends.** [`rpcError`](../../../frontend/src/api/rpcError.ts)'s code rule that a refusal's server text is shown as written (no recorded decision held it). It generalises [a-refusal-names-its-reason-and-every-line](../../business/inventory/order_decision.md#a-refusal-names-its-reason-and-every-line) — the order take's typed refusal, read by [`takeRefusal.ts`](../../../frontend/src/features/orders/takeRefusal.ts) — to every service.

**What it does NOT settle** (asked next, one at a time): the rollout — all ~390 refusal sites at once, or new refusals typed from now on and the most-met first, service by service; what a refusal not typed yet shows — the server's text as today, or a general sentence; where the rule is written for builders (`CLAUDE.md`, `docs/faq/contract.md`). *(Not asked — the build's defaults: an error one service passes through from another, as selling's OrderCreate passes inventory's take refusal, keeps the origin service's wrapper; the error carries ids and the screen names the product / rack / warehouse from what it already shows, as `takeRefusal.ts` does.)*

⛔ Not built. Three refusals carry a typed detail, each a standalone message (B's shape). The other refusals — about 390 sites outside tests: InvalidArgument 178, FailedPrecondition 107, NotFound 69, AlreadyExists 31, the rest a handful — send an English sentence that `rpcError` shows as written; the count lock's reads *"product 42 on rack A-01-03 is being counted — count #12, started by heri at 2026-12-22 10:15 WIB; it is released when the count is finalized or cancelled"*. Proto, code comments and `gen/` change with the build.

🔄 *(2026-12-22)* **Rollout settled in chat** — Owner: *"B"*, **against my recommendation** (A: new refusals typed from today, the existing ones one service at a time, the most-met first, InvalidArgument last) — to: how is it rolled out? **B** one sweep of every service: all ~390 refusal sites change over in one go, its cards running ahead of the Analitik metric cards (#518–#525) until it is done; C type only new refusals, an old one when other work touches it.

🔄 *(2026-12-22)* **The guard after the sweep settled in chat** — Owner: *"A"*, as recommended — to: once the sweep is done, what stops a new refusal from going back to an English sentence? **A** each service gets one helper per error (e.g. `StockOnOpname(...)`) that sets the code and the typed detail together, and a Go test fails the build when a service sends a refusal code the old way (a bare `connect.NewError` sentence); one that still slips through shows the server's text on screen, so a person never gets less than today; B no build check, the screen says a general sentence (*"Permintaan ditolak"*) for a refusal with no detail — the person loses the reason; C both.

🔄 *(2026-12-22)* **Where builders read it settled in chat** — Owner: *"A"*, as recommended — to: where do builders find the rule? **A** a short rule in `CLAUDE.md`'s *The proto contract* (a refusal goes through its service's error helper; the Go test enforces it) linking a new FAQ entry in `docs/faq/contract.md`, *How does a service refuse a request?* (the proto shape, adding a case, the frontend decoder, the id / en keys), and `rpcError.ts`'s header comment rewritten to match; B all of it in `CLAUDE.md`; C the FAQ entry only.

🔄 *(2026-12-22)* ⚠ *my spec* — **two build defaults set before filing the sweep** (not asked): (1) the *Not asked* note above said the screen names the product / rack / warehouse from what it shows; that holds for a screen that decodes the error itself (`takeRefusal.ts`), but `rpcError` says a refusal with no screen at hand, so a case whose sentence needs a name carries it beside its id (product name, rack code, warehouse name) — never a raw id in the sentence; (2) the rule covers the **services** (`backend/services/*`, `cmd/app_development`): the packages `san_remote` (13 refusal sites, its own repo) and `san_metric` (4) keep their errors, and a service that passes one on to a screen wraps it in its own `<Service>Error`.

⛔ **Not built — the sweep is filed (2026-12-22):** backlog #526 (card t_7bf216a3) — the pattern, the guard, `rpcError`, the FAQ entry, with product and category first — released; #527 inventory (t_fe14f182), #528 selling (t_67c2cbf6), #529 user · team · app (t_563c084d), #530 financial_account · liability · financial_report · expense (t_7dee0eb0), #531 the remaining services (t_ece8759c) — held until #526's green, ranked above #518–#525.

✅ **Built 2026-12-22 — the pattern, with product_service and category_service** (backlog #526). The proto: `ProductServiceError` (24 cases, [product_error.proto](../../../proto/warehouse/product/v1/product_error.proto)) and `CategoryServiceError` (7 cases, [category_error.proto](../../../proto/warehouse/category/v1/category_error.proto)), `ProductCategoryDeleted` folded in as `category_deleted`. The Go side: every refusal of the two services (24 + 9 sites) goes out through one helper per case in their `refusals.go`, each calling [`san_refusal.New`](../../../backend/pkgs/san_refusal/refusal.go) — today's code, today's English sentence as the message, the wrapper as the detail; Go tests assert the case at each refusal (5 mutants killed). The guard: [`san_refusal`'s guard test](../../../backend/pkgs/san_refusal/guard_test.go) fails a bare `connect.NewError` with a refusal code (or a code it cannot read) in every service on its `typed` list — product_service and category_service now; each sweep card adds its own. The frontend: [`rpcError`](../../../frontend/src/api/rpcError.ts) asks the readers in `api/serviceError/` (one per service, an exhaustive `switch` — a case left out fails the typecheck) and says the case from `serviceError.<service>.<case>` in en / id; an untyped refusal still shows the server's text, a fault keeps its sentence and *Kode*; the product form's `categoryDeletedOf` decodes the new case itself. The Storybook stubs refuse through `.storybook/refusalStub.ts`. The how-to: [How does a service refuse a request?](../../faq/contract.md#how-does-a-service-refuse-a-request). ⚠ *my spec* (build defaults, not asked): a not-found case carries no id (the request names it); a bundle line's *product does not exist* is two cases — `bundle_product_missing` and `bundle_product_archived`, the second naming the product — under one unchanged English sentence; a refusal's helper lives in its handler package, the shared package holds only `New` and the guard. ⛔ The other services are the sweep's next cards (#527–#531); CLAUDE.md's *The proto contract* rule waits on the owner (`claude_md_edit.md`).

✅ **Built 2026-12-22 — user_service, team_service and app_service** (backlog #529). The proto: `UserServiceError` (31 cases — UserService, AuthService and AgentService, [user_error.proto](../../../proto/warehouse/user/v1/user_error.proto)), `TeamServiceError` (11 cases, [team_error.proto](../../../proto/warehouse/team/v1/team_error.proto)) and `AppServiceError` (14 cases, [app_error.proto](../../../proto/warehouse/app/v1/app_error.proto)); team_service's standalone `TeamCodeTaken` is REMOVED, folded in as `code_taken` — Settings' *Kode tim* and Edit Team say the same words. Every refusal of the three services (31 + 15 + 15 guard sites) goes out through one helper per case in their `refusals.go`, each the code and English sentence of before; the three are on [`san_refusal`'s guard](../../../backend/pkgs/san_refusal/guard_test.go) `typed` list; Go tests assert the case at each refusal. The frontend: readers `api/serviceError/{user,team,app}.ts`, the words in `serviceError.{user,team,app}.*`; Add Member's *Find That Person* reads the `phone_taken` / `email_taken` case instead of searching the English sentence; the stubs of the three services refuse typed. Untouched, as the card asked: sign-in's *invalid username or password*, *current password is incorrect* and the OTP reset's *invalid username or code* (Unauthenticated) and the member rules' PermissionDenied — said as written. ⚠ *my spec* (build defaults, not asked): TeamCreate's Owner refused by user_service is `owner_refused`, with user_service's own code, and carries user_service's `UserServiceError` beside it (an error passed on keeps its origin's wrapper) — the screen says *The team was not created — its Owner was refused:* and the user case, or user_service's sentence for a refusal it did not type; a team code change that would clash on a product code names that product's code and the code it would take (`product_code_clash`, read from product_service's new `TeamRecomposeClash` through `cmd/app_development`'s recomposer — the English message unchanged), the race's clash naming none; a phone's five rules are five cases and an erased account's four refusals four cases, one per sentence of before; a sentence names no role or team type (`role_not_of_team_type` carries both).

✅ **Built 2026-12-22 — selling_service** (backlog #528). The proto: `SellingServiceError` (65 cases, [selling_error.proto](../../../proto/warehouse/selling/v1/selling_error.proto)) — orders, drafts, the return accept, order tags, return maps, shops and the order analytic. Every refusal of the service (56 sites) goes out through one helper per case in [selling_v1/refusals.go](../../../backend/services/selling_service/selling_v1/refusals.go) — today's code and English sentence, the case as the detail; the guard lists `services/selling_service`, and the service's Go tests assert the case at 99 refusal checks. The frontend: [`api/serviceError/selling.ts`](../../../frontend/src/api/serviceError/selling.ts) says each case from `serviceError.selling.<case>`; the selling Storybook stubs refuse typed. Left for the inventory sweep (#527), as the card set: a used order key (`order_idempotency_key.go` keyUsed, still inventory's `OrderTransactionRefusal`) and the take's own refusal OrderCreate passes through — the guard's new `exempt` list holds keyUsed, naming #527, and fails once that exemption matches no bare refusal. A warehouse fee refusal now passes through as warehouse_service sent it, its details included (the build default above: a passed-through error keeps the origin service's wrapper). ⚠ *my spec* (build defaults, not asked): OrderDetail's missing order said *shop not found* — it now says *order not found* (`order_not_found`); a cancel refused by a stock count names the count and its rack (selling's `StockLock` gains the rack code inventory's lock already carries); a grant refused for a person outside the team or suspended does not name them (selling knows no names — the screen shows whom it picked); a reopen refused by a code holder it could not read says *an open shop of the team*.
