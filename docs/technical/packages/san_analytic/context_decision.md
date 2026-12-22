# Decisions — `san_analytic`

What the owner decided about `san_analytic`, the package that generates every service's metric-read code from the
proto. He proposed it in chat (2026-12-16), and the points are recorded here before anything is built.
**Append-only.** Each entry carries what it decided and why.

| Decision | |
| --- | --- |
| [san-analytic-generates-the-metric-code-from-the-proto](#san-analytic-generates-the-metric-code-from-the-proto) | `backend/pkgs/san_analytic` (own `go.mod`) with `cmd/metric_generate`: generates a Go interface per metric from its proto options (filters, groups, sorts, paging, the query), so every service's metric read follows one shape and a missed filter/group/sort fails the build |
| [metric-generate-runs-as-a-buf-plugin](#metric-generate-runs-as-a-buf-plugin) | ⛔ point *where its code lands* reversed 2026-12-16 by [the-metric-code-is-its-own-package-beside-connect](#the-metric-code-is-its-own-package-beside-connect) · `metric_generate` is a buf plugin in `proto/buf.gen.yaml`, run through `go tool` (pinned by a `tool` line + `replace` in the root `go.mod`); writes `*_analytic.metric.go` next to the `.pb.go`; every `buf generate` refreshes it; CI's drift check covers it |
| [one-interface-per-metric](#one-interface-per-metric) | One generated interface per metric, as the owner's sketch — never per service; a `MetricData` asking several metrics of one service answers each through its own interface, one query per asked metric |
| [the-answer-side-is-generated-too](#the-answer-side-is-generated-too) | The generator writes the `MetricData` answer side too — the row struct (columns named after the proto fields), the copy into the message, the zero-fill of every asked key, the ByID/ByDay/summary wrap; a missing column is an error, never 0; the service writes only its query |
| [the-sort-is-generated-whole](#the-sort-is-generated-whole) | The sort is generated whole — no `SortBy…` methods: the generated `MetricSearch` orders the metric's query by the field's column, direction, then key, and pages it; a rate with a minimum names its sample in a new `rank_sample_field` on `SortOption` |
| [the-metrics-move-pilot-first-one-service-per-slice](#the-metrics-move-pilot-first-one-service-per-slice) | A pilot first — the generator + expense — then settlement, then finance, selling, inventory, supplier, one service per slice, each after the one before is green; a service has moved when its Go tests and the analytic e2e pass unchanged |
| [a-metric-loads-every-field-unless-select-narrows-it](#a-metric-loads-every-field-unless-select-narrows-it) | Each metric gets a generated `<Metric>Field` type (one constant per proto field) and `Select(fields)` on its interface; by default the query loads every field, `Select` narrows it; nothing on the wire changes (⚠ reading: the generated `MetricSearch` selects the sorted field only) |
| [the-metric-code-is-its-own-package-beside-connect](#the-metric-code-is-its-own-package-beside-connect) | The generated metric code is its own package beside the connect one — `backend/gen/<path>/<name>v1metric/<file>.metric.go` (`expensev1metric`) — so the message packages stay free of gorm |
| [the-build-defaults-are-confirmed](#the-build-defaults-are-confirmed) | Nine build defaults confirmed ("ok"): an in-repo folder with its own module that imports nothing from the root, `New<Metric>Query(ctx, teamID)` keeping the reader rule, key 0 in the service's query, `AsOf(ctx)` per metric, generated `RawSql()` and paging, the sample-field startup check, the order after settlement |

---

## san-analytic-generates-the-metric-code-from-the-proto

> Owner (2026-12-16), in the revamp_dev desktop chat, after a walk-through of how the metric reads are coded today
> (`MetricSearch` ranks the keys, `MetricData` fills them, each service hand-writes both), asking whether his proposal is
> a good idea:
>
> **"My Proposed — 1. we have `pkgs/san_analytic` 2. it have `cmd/metric_generate` 3. it have own `go.mod`.
> metric_generate is generate golang interface of metric from protobuf"**, with `AdsExpenseMetric` as the example and
> this sketch of the generated code, **"so it generated golang code and can standarize our code"**:
>
> ```go
> type AdsExpenseMetricQueryIface interface {
>     FilterDateRange()
>     FilterShopRange()
>     ... other supported_filters
>     GroupBySummary()
>     GroupByShop()
>     ... other supported_group_by
>     SortByAmount(sortType desc | asc)
>     ... another sort defined
>     Pagination(offset, Limit)
>     RawSql()
>     Query() *gorm.DB
> }
> ```
>
> The review answered yes, with three points to settle (below, *What it does NOT settle*). His design, not a letter.

**The verdict.** A package `san_analytic` in `backend/pkgs/`, with its own `go.mod`, holds the command
`cmd/metric_generate`. The command reads each metric's proto message — its `(metric)` option (`metric_id`, supported and
required filters, supported groups) and its fields' `metric_sort` / `field_stat_type` — and generates Go code: an
interface per metric whose methods are its filters, its groups, a sort per sortable field, paging and the query. Every
service's metric read then follows one shape, and a filter, group or sort the proto lists but the service never
handles stops the build instead of answering wrong.

```mermaid
flowchart LR
  P["a metric message in a service's *_analytic.proto"] --> G["san_analytic cmd/metric_generate"]
  G --> I["generated Go - one interface per metric"]
  I --> S["the service implements it - its own SQL"]
  S --> R["MetricSearch / MetricData"]
```

| Point | Settled as |
| --- | --- |
| the package | `san_analytic` under `backend/pkgs/` — ⚠ my reading of *"pkgs/san_analytic"*: a folder of this repo with its own module, not its own GitHub repo, since none was named |
| its module | its own `go.mod` — root `./...` never enters it |
| the command | `cmd/metric_generate` |
| what it reads | the metric messages' analytic options ([analytic.proto](../../../../proto/warehouse/analytic_base/v1/analytic.proto)) |
| what it writes | Go code per metric — an interface whose methods are the supported filters, the supported groups, a sort per `can_sort` field, paging and the query (the owner's sketch above; exact signatures open) |
| why (the review's findings, 2026-12-16) | 19 metrics in 6 services, about 7,600 lines of hand-written read code in 33 non-test files. Three slips the build cannot catch today: a filter the proto supports but the service's `switch` lacks is accepted and ignored (expense's `parseMetricFilters` has no `default`) — wrong figures, no error; a supported group the service lacks fails only at request time (`metricKeyOf`'s `default`); a field missing from a hand-written row struct reads 0 (GORM's `Scan` drops unknown columns — expense's 31-field `MetricSums` and `expensesMessage`) |
| what is given up | each service's free-form handler: the request handling becomes generated code every service shares |

**What it amends.** [san_metric](../../../../backend/pkgs/san_metric/metric.go) says it *"ships functions, not a flow: a
service's MetricSearch / MetricData handler decides what to do"*. Under this decision the flow is generated; the
startup check (`ValidateDescriptors`) stays.

**What it does NOT settle**
- how `metric_generate` runs (Q1) — settled: [metric-generate-runs-as-a-buf-plugin](#metric-generate-runs-as-a-buf-plugin)
- one interface per metric, as the sketch, or per service — `MetricData` answers several metrics in one call, and expense
  answers its two in ONE SQL statement today (Q2)
- whether it also generates the `MetricData` answer side — the row struct, every asked key zero-filled, the typed
  `…ByID` / `…ByDay` / summary wrapping (Q3)
- the sort's shape — one method per sortable field (`ExpensesMetric` has 31) or one `SortBy(field, dir)` with a generated
  field enum (Q4)
- the rollout — new metrics only, one service as a pilot, or all six (Q5)
- the review's other points, raised in chat and not yet answered: the services keep their own SQL (a POSITION is the
  balance at the period's edge, a RATIO sort ranks only above `rank_min_sample`, key 0 is a row only for Ads expense by
  shop, the `rows_group` headline counts what the rows count — none is a plain `GROUP BY` sum)

⛔ Not built. Nothing exists: no `backend/pkgs/san_analytic`. Each service hand-writes its reads — `metric_shared.go` /
`metric_search.go` / `metric_data.go` in expense, financial_account, settlement and supplier; `order_analytic_*.go` in
selling; `*_metric_*.go` in inventory.

🔄 *(2026-12-16)* **Q2 settled in chat** — one interface per metric: [one-interface-per-metric](#one-interface-per-metric).

🔄 *(2026-12-16)* **Q3 settled in chat** — the answer side is generated too: [the-answer-side-is-generated-too](#the-answer-side-is-generated-too).

🔄 *(2026-12-16)* **Q4 settled in chat** — the sort is generated whole, so the sketch's `SortBy…` methods go: [the-sort-is-generated-whole](#the-sort-is-generated-whole).

🔄 *(2026-12-16)* **Q5 settled in chat** — the last design question: pilot first, then one service per slice ([the-metrics-move-pilot-first-one-service-per-slice](#the-metrics-move-pilot-first-one-service-per-slice)).

🔄 *(2026-12-16)* **Added in chat** — the generated field type and `Select(fields)`: [a-metric-loads-every-field-unless-select-narrows-it](#a-metric-loads-every-field-unless-select-narrows-it).

🔄 *(2026-12-16)* **Q7 settled in chat** — the generated code is its own package beside the connect one: [the-metric-code-is-its-own-package-beside-connect](#the-metric-code-is-its-own-package-beside-connect).

🔄 *(2026-12-16)* **Confirmed in chat — a folder of this repo with its own module, not its own GitHub repo.** Owner: *"ok"* to the build defaults ([the-build-defaults-are-confirmed](#the-build-defaults-are-confirmed), item 1), so the ⚠ reading above **is his rule**.

🔄 *(2026-12-16)* **Q8 settled in chat** — composite metrics: a part from another service comes through that service's `MetricData` RPC, built only when really needed (⚠ my reading: parts in the SAME service join in SQL from their `Select(...).Query()`, as the owner's sketch) — recorded in Analytic's decisions: [a-composite-metric-reads-another-services-metric-through-rpc](../../../business/analytic/rpc_provide_decision.md#a-composite-metric-reads-another-services-metric-through-rpc).

✅ *(2026-12-16, backlog #464 — the pilot)* **Built.** [backend/pkgs/san_analytic](../../../../backend/pkgs/san_analytic/go.mod) is its own module (`github.com/pdcgo/san_analytic`, go 1.25.0, protobuf at the root's v1.36.11) importing nothing from the root: `cmd/metric_generate` is the plugin, `metricgen/model.go` reads the options back through dynamic extension types built from the descriptors buf hands it, `metricgen/generate.go` writes the code, and `metricgen/generate_test.go` runs it over a test module (`testdata/proto`, its image and a golden file). The steps every metric shares — a date range, the keys, the ORDER BY, the page, the scan that refuses a missing column, the zero-fill — are functions in [san_metric](../../../../backend/pkgs/san_metric/generated.go); the generated code holds each metric's own switches. Expense reads through it now (its tests unchanged, all green); expense writes only [its queries](../../../../backend/services/expense_service/expense_v1/metric_query.go). The other five services already get their generated package (it compiles; nothing calls it until each moves).

✅ *(2026-12-19, backlog #469 — supplier, the last)* **Every service reads through the generated code.** The six services' 19 metrics answer `MetricSearch` / `MetricData` through their `<name>v1metric` package; each service writes only its queries (expense, settlement, finance — `metric_query.go`; selling — `order_metric_query.go`; inventory — `inventory_metric_query.go`; supplier — [its query](../../../../backend/services/supplier_service/supplier_v1/metric_query.go)). The hand-written request parsing, ranking and answer code named in the ⛔ above is gone.

---

## metric-generate-runs-as-a-buf-plugin

> ⛔ **SUPERSEDED for point *where its code lands*** *(2026-12-16)* **by [the-metric-code-is-its-own-package-beside-connect](#the-metric-code-is-its-own-package-beside-connect)**: the code goes one folder down, in its own `<name>v1metric` package beside `<name>v1connect`, not inside the `.pb.go`'s package. Every other point stands.

> Owner (2026-12-16), in chat, answering Q1 (*How should `metric_generate` run? — A (recommended): as a buf plugin in
> `proto/buf.gen.yaml`, run through `go tool` the same way `protoc-gen-go` is, pinned by a `tool` line and a `replace`
> in the root `go.mod`; it writes `*_analytic.metric.go` next to the `.pb.go` in `backend/gen`, every `buf generate`
> refreshes it and CI's drift check covers it; B: a separate command run by hand
> (`go run ./backend/pkgs/san_analytic/cmd/metric_generate`) that parses the `.proto` files itself — its own proto
> parser, and it can fall out of step with the `.pb.go`; C: a `go:generate` line in each service package — six places
> to remember, run apart from `buf generate`*): **"A"**, as recommended.

**The verdict.** `metric_generate` is a buf plugin. [buf.gen.yaml](../../../../proto/buf.gen.yaml) runs it beside
`protoc-gen-go` and `protoc-gen-connect-go`, and it writes its file next to each `.pb.go` in `backend/gen`, so one
`cd proto && buf generate` refreshes the protobuf code and the metric code together.

```mermaid
flowchart LR
  B["cd proto && buf generate"] --> GO["protoc-gen-go / connect-go"]
  B --> MG["metric_generate - go tool, pinned in the root go.mod"]
  B --> ES["protoc-gen-es - frontend, unchanged"]
  GO --> OUT["backend/gen - *.pb.go"]
  MG --> OUT2["backend/gen - *_analytic.metric.go"]
  OUT2 --> CI["CI drift check - regenerate, git diff --exit-code"]
```

| Point | Settled as |
| --- | --- |
| how it runs | a `local:` plugin in `proto/buf.gen.yaml`: `["go", "tool", "<san_analytic module>/cmd/metric_generate"]` |
| the pin | a `tool` line in the root `go.mod`, with a `replace` into `./backend/pkgs/san_analytic` — never a binary on `PATH` (the file's own rule) |
| where its code lands | `*_analytic.metric.go` next to the `.pb.go` in `backend/gen` |
| when it refreshes | on every `buf generate`, with the protobuf code |
| CI | the existing drift check (`buf generate`, then `git diff --exit-code -- backend/gen frontend/src/gen`) covers it |
| what is given up | running it alone, by hand (B), or per service (C) |

*(Not asked — the build's defaults:)* the module path is `github.com/pdcgo/san_analytic`, as the repo's other packages;
the `san_analytic` module imports NOTHING from the root module — the generator reads the analytic options off the
descriptors buf hands it — so the root needs `san_analytic` and never the other way round (two `replace` lines and a
module cycle otherwise); a proto file with no `(metric)` message gets no output file; `protoc-gen-es` and the frontend
are untouched. Like every plugin under `clean: true`, a failing run empties `backend/gen` and `frontend/src/gen`:
`buf lint` + `buf build` first, as today.

⛔ Not built. `proto/buf.gen.yaml` has three plugins (`protoc-gen-go`, `protoc-gen-connect-go`, `protoc-gen-es`).

✅ *(2026-12-16, backlog #464 — the pilot)* **Built.** The fourth plugin of [buf.gen.yaml](../../../../proto/buf.gen.yaml): `local: ["go", "tool", "github.com/pdcgo/san_analytic/cmd/metric_generate"]`, `paths=source_relative`; the root [go.mod](../../../../go.mod) carries its `tool` line, its `require` and the `replace` into the folder. CI's drift check covers its output; its own tests run in a new CI step, `go test (san_analytic)` — root `./...` never enters the module. *(Not asked — the build's default:)* the plugin takes one option, `runtime=<import path>`, the package the generated code calls (the root's san_metric by default).

---

## one-interface-per-metric

> Owner (2026-12-16), in chat, answering Q2 (*When a report asks for two metrics from the same service, how does the
> generated code answer? Example: Analytic grouped by Seller with Ads expense and Expenses — expense answers both in one
> SQL statement today. A (recommended): one interface per metric, as the owner's sketch — the generated `MetricData`
> calls each asked metric's interface in turn, one query per metric; it mirrors the proto (each metric its own filters,
> groups and sorts, so `FilterShop` exists only on Ads expense); cost: 2 queries instead of 1 for Ads + Expenses, up to
> 5 for inventory's five — not measured; root's one-year Expenses headline is ~45 ms today, so roughly double at worst,
> re-measured by the perf tests in the pilot; B: one interface per service, given the list of asked metrics and free to
> answer them in one query as today — it carries every filter any of its metrics supports, so "Expenses has no shop
> filter" becomes a check in the generated code instead of the types; C: A plus an optional per-service batch method the
> generated code uses when a service implements it — one query where speed matters, two ways to write one read*):
> **"A"**, as recommended.

**The verdict.** One generated interface per METRIC — `AdsExpenseMetricQueryIface`, `ExpensesMetricQueryIface`, as the
owner's sketch — never one per service. A metric's interface has only its own filters, groups and sorts, so a request
the proto does not allow cannot even be written against it. When `MetricData` asks for several metrics of one service,
the generated handler answers each through its own interface: one query per asked metric.

```mermaid
flowchart LR
  R["MetricData - metric_ids: ads, expenses"] --> H["generated handler"]
  H --> A["AdsExpenseMetricQueryIface - query 1"]
  H --> E["ExpensesMetricQueryIface - query 2"]
  A --> OUT["one answer per asked metric, in the asked order"]
  E --> OUT
```

| Point | Settled as |
| --- | --- |
| the unit | one interface per metric message |
| several metrics in one `MetricData` | the generated handler calls each asked metric's interface — one query each |
| a filter or group a metric does not list | not a method on its interface — refused before any query (`InvalidArgument`, as today) |
| what is given up | expense's one-statement read of Ads + Expenses (2 queries now); inventory's five metrics read as up to 5 — not measured; the pilot's perf tests (`TestPerf_ExpenseMetric` and the others) re-measure |

**What it does NOT settle:** the answer side (Q3), the sort's shape (Q4), the rollout (Q5).

⛔ Not built.

✅ *(2026-12-16, backlog #464 — the pilot)* **Built.** `<Metric>QueryIface` per metric in the generated package; the service provides `<Service>Queries` — `New<Metric>Query(ctx, teamID)` per metric — and `<Service>Metrics{Queries}` answers both RPCs. Expense's `MetricSearch` / `MetricData` delegate to it. Measured base vs pilot on one seed, the table VACUUMed before each run (`TestPerf_ExpenseMetric`, best of two rounds): a seller's Ads + Expenses headline 1.7 → 2.8 ms and their 30 days 1.5 → 2.0 ms — the second query; every one-metric read the same or faster (root's year of Expenses by Seller 35.3 → 33.0 ms searched, 28.0 → 29.6 ms filled; root's headline 34.1 → 33.9 ms).

✅ *(2026-12-18, backlog #465 — settlement)* **Measured on settlement** — base vs the move on one seed (`TestPerf_Settlement`: 200 shops × 250 days in each of two teams, plus a person table), the report tables VACUUMed before each run, best of two: a MetricData asking ONE metric — what the Settlement Report asks — within 10 % (the 250-day headline 29.4 → 32.5 ms, 200 days 38.7 → 42.4 ms, 200 shops 33.9 → 31.8 ms); asking BOTH is two queries now — about 2× when the window holds the whole history (the 250-day headline 31.7 → 61.3 ms, 200 shops 30.4 → 64.0 ms, the cost this entry accepted), but a month after a long history only +22 % (13.9 → 17.0 ms, buffers 2 793 → 3 146), since the breakdown reads no history (the ✅ under [the-metrics-move-pilot-first-one-service-per-slice](#the-metrics-move-pilot-first-one-service-per-slice)) — Laporan Keuangan's monthly read asks that shape; MetricSearch the same or faster (by shop 16.0 → 15.3 ms, by take rate 30.3 → 28.3 ms, 250 days 37.2 → 36.2 ms).

✅ *(2026-12-18, backlog #466 — finance)* **Measured on finance** — base vs the move on one seed (`TestPerf_FinanceMetric`: 50 accounts × 365 days for the team; `TestPerf_FinanceMetricOneMetric`, added, for the reads the Financial Account Report asks — one metric each), best of three: ONE metric, the report's shape — the headline 7.6 → 5.3 ms, a year by day (a page of 20) 9.7 → 12.2 ms, by month 9.9 → 11.6 ms, a month by day 1.7 → 2.4 ms, the change types 7.9 → 8.2 ms, a page of accounts 7.8 → 1.5 ms (the asked ids reach the accounts' scan); BOTH metrics in one call — two queries now, about 2× on a time group (a year by day 11.2 → 21.3 ms, by month 10.7 → 19.8 ms) and the headline 8.0 → 12.8 ms, the cost this entry accepted; MetricSearch the same or faster (the periods by closing balance 11.4 → 10.1 ms, accounts 7.9 → 3.4, providers 7.8 → 3.6, change types 7.6 → 6.3). The export, which reads the same statements: Periode within noise (a year by day 22.6 → 24.0 ms, one statement where it was two), Rincian unchanged (14.2 → 14.0 ms).

✅ *(2026-12-18, backlog #467 — selling)* **Measured on selling** — the hand-written read (base) vs the move, two seeds each (`TestPerf_OrderMetric`: a year of `order_daily_reports`, 281 050 rows — 14 report values × 55 keys a day), the server's own time (`EXPLAIN ANALYZE`; the host was loaded by other cards, so the wall clock is noise): ONE metric — every search and the Warehouse Fee fill — the same statement as before and the same time (a seller's shops over 30 days 0.20 → 0.19 ms, a warehouse's sellers over a year 2.2 → 2.2 ms, root's creators over a year 34.2 → 34.8 ms, the fee by day 0.36 → 0.32 ms, the moves by handed over 27.9 → 30.0 ms); the moves ranked over a seller's month swing 0.9–4.5 ms on BOTH sides, as each seed's ANALYZE sample picks the team index or the key index. SEVERAL metrics in one call — a query each now: a seller's 8 shops × 6 metrics 10.7 → 14.0 ms, × 7 29.6 → 36.3 ms (each order metric ~2.3 ms by the team index); **root's year headline × 6 46.2 → 193 ms, × 7 67.2 → 247 ms** — root has no scope index, so each metric is its own seq scan of the year (~31 ms each where one scan served all seven), the cost this entry accepted, ~4× for root asking all seven; no index added (none was measured on the fold's writes).

✅ *(2026-12-18, backlog #468 — inventory)* **Built for inventory: five interfaces, one statement each.** A MetricData asking all five metrics is five statements now — six before, when Transfer read its in transit in a second statement — and no slower: a seller's year by month 1045 → 715 ms, root's year headline 871 → 826 ms, a seller's year by product 19.2 → 19.3 ms, a warehouse's 30 days 16.6 → 15.0 ms (`TestPerf_InventoryMetrics`, the hand-written read vs the move on one seed, VACUUM FULL before each run, best of two alternating rounds).

✅ *(2026-12-19, backlog #469 — supplier)* **Measured on supplier** — its one metric, so no read asks two; the hand-written read vs the move on one seed (`TestPerf_MetricSearch` / `TestPerf_MetricData` / `TestPerf_SupplierReportExport`: 522 000 restock rows and their Penjualan mirror over a year, 2 000 suppliers), the supplier tables VACUUM FULLed before each test, three rounds of the base and two of the move, medians: MetricSearch faster — the Supplier Report over 30 days 26.9–28.6 → 19.9–20.8 ms, over a year 246.8–263.3 → 215.7–223.5 ms, by broken rate 178.1–201.1 → 162.1–163.0 ms, one supplier's products over a year 15.6–20.7 → 13.7–15.0 ms (a search sums only the sorted field); MetricData one statement where it was two (plus `as_of`), within noise but for two reads about 4–5 ms slower — a page of 200 suppliers over a year 133.9–138.9 → 132.9–133.2 ms, the year's headline 138.5–149.5 → 144.0–148.1 ms; slower: one team's 200 suppliers 58.8–61.6 → 63.8–64.4 ms and a supplier's 12 months 28.6–30.6 → 33.3–35.5 ms (the same scans and buffers as the two statements, plus the join of their grouped rows); the Supplier Report's file unchanged (a year 358–361 → 351–354 ms).

---

## the-answer-side-is-generated-too

> Owner (2026-12-16), in chat, answering Q3 (*Should the generator also write the answer side of `MetricData`? Today each
> service writes by hand: (1) a row struct for the query result — expense's `MetricSums` has 31 fields; (2) a
> field-by-field copy into the proto message (`adsMessage()`, `expensesMessage()`); (3) a zero-fill so every asked key
> comes back — Ads expense by Shop asked for 41, 38 and 0, shop 38 spent nothing and still answers `amount: 0`; (4) the
> wrap into `ads_by_id` / `ads_by_day` / `ads_summary`. A (recommended): yes, all four — generated: a row struct per
> metric (`Key` + one field per proto field, mapped to the proto field's name as its column), the copy, the zero-fill
> and the wrap; the service writes only the query behind `Query()`, its `SELECT` naming each column after the proto
> field; the generated scan refuses a result that lacks a field's column, where today a missing column reads 0; B: only
> the row struct and the copy — each service still zero-fills and wraps; C: no — only the request side is generated, the
> "field reads 0" slip stays*): **"A"**, as recommended.

**The verdict.** The generator writes the whole answer side too. The service's part of a metric read is its query and
nothing else; turning the rows into the answer is generated code every service shares.

```mermaid
flowchart LR
  Q["the service's Query() - SELECT key, one column per proto field"] --> S["generated scan - refuses a missing column"]
  S --> Z["generated zero-fill - every asked key"]
  Z --> W["generated wrap - ByID / ByDay / summary"]
  W --> A["MetricDataResponse"]
```

| Point | Settled as |
| --- | --- |
| the row struct | generated per metric: `Key` (an id, or a day for a time group) + one field per proto number field, its column = the proto field's name |
| the service's `SELECT` | names every column after its proto field (`amount`, `payroll`, `take_rate` …) — the one rule the service keeps |
| a missing column | the generated scan refuses the result (an error), never a quiet 0 |
| every asked key | zero-filled by the generated code — a key with nothing answers 0 (`optional` fields stay unset), never missing |
| the wrap | generated: the metric's `…ByID` / `…ByDay` / summary case of the service's `MetricData` oneof, one answer per asked metric in the asked order |
| what is given up | hand-written answer code; a service whose figure needs Go-side work after the query (none known) must do it in SQL |

*(Not asked — the build's default:)* the rule *key 0 is a row only where the metric's doc says so* (Ads expense by shop)
stays the service's query's business: the generated fill answers every asked key, and a 0 the query does not return
answers 0 — as `san_metric.IDsToFill` and expense's `zeroIsARow` behave today.

**What it does NOT settle:** the sort's shape (Q4), the rollout (Q5).

⛔ Not built.

🔄 *(2026-12-16)* **Amended in chat** — a metric loads every field unless `Select` narrows it, so the scan requires the *selected* columns: [a-metric-loads-every-field-unless-select-narrows-it](#a-metric-loads-every-field-unless-select-narrows-it).

✅ *(2026-12-16, backlog #464 — the pilot)* **Built.** Generated per metric: `<Metric>Row` (one field per number field, the proto's own Go types — an `optional` field a pointer, so UNSET stays unset), its `Message()` and the case of the MetricData oneof for by id, by day and the summary. `san_metric.ScanRows` refuses a result missing a selected column or the `key` (`TestScanRefusesAMissingColumn`); `FillIDs` / `FillDays` / `FillSummary` answer every asked key, one with no row as zero. *(Not asked — the build's defaults:)* the fill narrows the service's grouped query to the asked keys as `g.key IN (…)` — Postgres pushes it into the scan, the plan as before; a query returning one key twice, or a summary returning more than one row, is an Internal error.

✅ *(2026-12-18, backlog #466 — finance)* **The Go-side work this entry expected nowhere was in finance — it is SQL now.** The verdict says *"a service whose figure needs Go-side work after the query (none known) must do it in SQL"*: finance's reads did such work — the balance per period was a running sum added in Go after two statements, and the provider and change-type groups were folded in Go over one row per account. All of it is finance's query now ([metric_query.go](../../../../backend/services/financial_account_service/financial_account_v1/metric_query.go)): the periods' running balance a window `SUM … OVER (ORDER BY …)` after the balance before the window is read once, the provider a `CASE` on the account's provider, grouped, the change types one `VALUES` row per type, summed, kept when it moved (`HAVING BOOL_OR`). The figures are unchanged — finance's metric tests pass as they were. The report's export (Periode) reads the same period statement, so the file and the screen are one computation.

🔄 *(2026-12-18, backlog #467 — selling)* **The gap selling found: an asked key with nothing answered every `optional` field UNSET — right for settlement's take rate, wrong for selling's money.** The hand-written read answered a seller's key with nothing (a shop with no cancelled order, asked beside one that has) `cancel_total: 0`, so the table reads Rp 0; the generated fill, as this entry's table reads (*`optional` fields stay unset*), left it unset, and the table reads "—" (`ReportTable`'s `formatFigure`) — the dash a warehouse gets for a seller's money ([a-warehouse-sees-no-seller-money](../../../business/order/order_statistic_metric_decision.md#a-warehouse-sees-no-seller-money)). Whether an optional field of an empty key answers 0 or stays unset is its READER's, so it is the query's to say: a metric with an `optional` field gets `ZeroFilled() []<Metric>Field` on its interface — the optional fields an asked key with no row answers at 0; the rest stay unset, and a plain field always answers 0. Selling names its money for a reader shown it (a seller, root), nothing for a warehouse; settlement names nothing (a key with no sales has no take rate). Generated: `zero<Metric>Row(fields)` builds each empty key's row and `san_metric.FillIDs` / `FillDays` / `FillSummary` take it (`zero`; nil — a metric with no optional field — every field 0). Pinned by `TestOrderMetricData_AKeyWithNothingAnswersWhatItsReaderSees` (green on the hand-written read before the move, and after) and `TestFillAnswersAKeyWithNothingAsItsZero`; expense's, settlement's and finance's tests stay green. ⚠ my spec — the owner may correct it.

🔄 *(2026-12-18, backlog #468 — inventory)* **The gap inventory found: a fill could not tell the query which keys it asks, and a position read backwards from today needs them.** Ready stock's position at a period's end is today's batches less every change after that end ([ready-stock-is-folded-in-the-stock-changes-own-step](../../../business/analytic/rpc_provide_decision.md#ready-stock-is-folded-in-the-stock-changes-own-step)): the hand-written read summed the changes after the EARLIEST asked period. Under the generated fill the query held every period of the window and `key IN` picked the asked ones (item (3) of [the-build-defaults-are-confirmed](#the-build-defaults-are-confirmed), *the plan as before*) — Postgres narrows the periods but cannot move that bound, so the screen's first page of a year by day (the last 20 days) read a year of changes — 3.9 ms on the hand-written read, 1.61 s on the move (a year by week, its last 20 weeks: 10.6 ms → 1.59 s), 3.4 ms and 11.1 ms with the bound back (`TestPerf_InventoryMetrics`). Fixed in the runtime: a query may be a [`san_metric.Asker`](../../../../backend/pkgs/san_metric/generated.go) — `Asked(keys)` — and the generated fill tells it the asked keys first (`san_metric.Ask(query, keys)`, before ZeroFilled and Query); a query that is no Asker reads as before: expense, settlement, finance and selling are unchanged (their generated files gain the one call; their tests green), and supplier's file gains it too, ready for #469. Inventory's Ready stock and Transfer's in transit read their edges for the asked periods only — the hand-written bound (`TestAskTellsAnAskerItsKeys`; the generator's rule in `TestGeneratedRules`). A search is never told keys. ⚠ my spec — the owner may correct it.

✅ *(2026-12-18, backlog #468 — inventory)* **Inventory's Go-side work is SQL now, and its empty keys answer through `ZeroFilled`.** The hand-written read ranked a search's keys in Go (`rankKeys`: every key with a figure past dust, by the field, then the key) and added Transfer's in transit to its movements in Go after a second statement; both are inventory's query now ([inventory_metric_query.go](../../../../backend/services/inventory_service/inventory_v1/inventory_metric_query.go)): Transfer's movements and in transit are ONE statement (a key's rows of the two added together), and a search keeps the keys with any figure past dust in SQL (`abs(…) >= 0.00005` — within 4 places is 0, san_money's rule). Restock's, Transfer's and Returned stock's values on a key with nothing are SET at 0 for a seller and root and UNSET for a warehouse — `ZeroFilled` names them for the reader (`TestInventoryMetric_AKeyWithNothingAnswersWhatItsReaderSees`, green on the hand-written read before the move, and after). The figures are unchanged — inventory's metric tests pass as they were.

✅ *(2026-12-19, backlog #469 — supplier)* **Supplier's Go-side work is SQL now.** The hand-written read summed its two reports — the restocks and Penjualan — in Go after two statements, and computed the broken rate in Go (`metricToProto`); both are supplier's query now ([its query](../../../../backend/services/supplier_service/supplier_v1/metric_query.go)): under a group the two GROUPED reads joined on the key (a FULL JOIN — a key with a row in either report), the headline each report's one sum side by side, and `broken_rate` = broken ÷ units as a double — the same division of the same two integers, so the figure is bit for bit the one the table read. The figures are unchanged — supplier's metric tests pass as they were (`TestMetricData_FillsEveryAskedSupplier` compares the rate exactly). No gap in `san_analytic`: supplier's query is an `Asker` (the 🔄 above) — a fill narrows each report to its asked keys, since the generated `key IN` stops above the join.

---

## the-sort-is-generated-whole

> Owner (2026-12-16), in chat, answering Q4 (*Who writes the sort? His sketch had `SortByAmount(desc|asc)` as an interface
> method, each service writing its own `ORDER BY`; since Q3 names every column after its proto field, the generator can
> write it — Expenses sorted by Payroll, highest first, is `ORDER BY g.payroll DESC NULLS LAST, g.key DESC`. A rate
> (settlement's `take_rate`, supplier's `broken_rate`) ranks only rows whose sample reaches a minimum (Rp 1.000.000 of
> sales, 50 units), and today the sample's column is named only in a code comment. A (recommended): the sort is generated
> whole — `SortByAmount` and the rest disappear; the generated `MetricSearch` wraps the metric's query, orders it by the
> sorted field's column and direction, then by key, reading one extra row for `has_next`; for a rate the proto states
> the sample's column through a new `rank_sample_field` on `SortOption` in `analytic.proto` (`take_rate` → `sales`,
> `broken_rate` → `units`) — an option only, nothing on the wire changes; B: one method per sortable field, as the
> sketch — 31 for Expenses, most one line, the minimum-sample ones by hand; C: one `SortBy(field, dir)` per metric over a
> generated enum of the sortable fields — the service writes one `switch`*): **"A"**, as recommended — which drops the
> `SortBy…` methods from his sketch.

**The verdict.** The sort is generated whole; the service writes no sort code. The generated `MetricSearch` runs the
metric's query as a subquery, orders it by the sorted field's column (named after the field — the
[answer side's rule](#the-answer-side-is-generated-too)) in the asked direction, then by key, and pages it. A rate
with a minimum sample names its sample in the proto.

```mermaid
flowchart LR
  R["MetricSearch - sort: expenses.payroll DESC"] --> Q["the service's Query() as a subquery g"]
  Q --> O["generated ORDER BY g.payroll DESC NULLS LAST, g.key DESC"]
  O --> P["generated OFFSET / LIMIT page + 1 - has_next"]
  P --> K["the keys"]
```

| Point | Settled as |
| --- | --- |
| who writes the `ORDER BY` | the generated code; the metric's interface has no `SortBy…` method (the owner's sketch is changed here) |
| the order | the sorted field's column, the asked direction (unset = DESC), `NULLS LAST`, then the key DESC ([a tie is broken by the key](../../../business/analytic/rpc_provide_decision.md#the-key-breaks-every-tie)) |
| a rate with `rank_min_sample` | keys whose sample reaches the minimum first, ranked; the rest after, in key order ([a-rate-ranks-only-above-its-minimum-sample](../../../business/analytic/rpc_provide_decision.md#a-rate-ranks-only-above-its-minimum-sample)) — the shape settlement and supplier write by hand today |
| where the sample is named | a new `rank_sample_field` on `SortOption` in [analytic.proto](../../../../proto/warehouse/analytic_base/v1/analytic.proto): `take_rate` → `sales`, `broken_rate` → `units` — an option, so nothing on the wire changes |
| paging | `OFFSET` + `LIMIT page + 1`, `has_next` from the extra row — generated |
| what is given up | a service-specific sort expression: a sorted figure computed from others (supplier's `broken_rate` = broken ÷ units) is a column of the query, named after its field |

*(Not asked — the build's default:)* `san_metric.ValidateDescriptors` also refuses at startup a `rank_min_sample` above 0
without a `rank_sample_field`, and a `rank_sample_field` that is not a number field of the same metric — the same kind
of check it runs on `rank_min_sample` today.

**What it amends.** `SortOption` in `analytic.proto` gains `rank_sample_field`. The comments naming the sample
(`settlement_analytic.proto`'s `take_rate`, settlement's `rankSample`, supplier's `g.units` in `metric_shared.go`) move
into the proto with the build.

**What it does NOT settle:** the rollout (Q5).

⛔ Not built. Settlement (`metric_search.go`, `rankSample`) and supplier (`metric_shared.go`) write the minimum-sample
order by hand; every other service writes `ORDER BY <field> <dir>, key DESC` by hand.

✅ *(2026-12-16, backlog #464 — the pilot)* **Built.** `san_metric.Sort.Order`: `g."<field>" <dir> NULLS LAST, g.key DESC`; with a minimum, `(g."<sample>" >= <min>) DESC, CASE WHEN … THEN g."<field>" END <dir> NULLS LAST, g.key DESC` — settlement's and supplier's hand-written shape. `rank_sample_field` is on `SortOption`; settlement's `take_rate` names `sales`, supplier's `broken_rate` `units` (those services move later). `ValidateDescriptors` refuses a minimum without a sample, a sample without a minimum, and a sample naming a field of the metric that is not another single number.

🔄 *(2026-12-16, the build)* **The sample check is narrower than this entry's *Not asked* default** — it said *"a `rank_sample_field` that is not a number field of the same metric"* is refused, while Q4's answer names supplier's sample `units`, which is **no field of `SupplierMetric`** (its fields: [supplier_analytic.proto](../../../../proto/warehouse/supplier/v1/supplier_analytic.proto), `SupplierMetric`; `units` = restocked + lost + broken, a column of supplier's grouped read — `g.units` in `supplier_v1/metric_shared.go` `sortOrder`). Both cannot hold: the app would refuse to start. Built: a sample that names a field must name another single number of the metric; a name that is no field is a column the metric's query carries beside the rate — a search selects the rate, orders by the sample's column, and a query lacking it fails the read (an SQL error, never a quiet order). ⚠ my spec — the owner may correct it.

✅ *(2026-12-18, backlog #465 — settlement)* **Built for settlement.** Its take rate ranks through the generated sort: the minimum (`rank_min_sample`) and its sample (`rank_sample_field: "sales"`) are read off the proto; settlement's `rankSample` map and its own startup check are gone (`ValidateDescriptors` refuses a minimum without a sample for every service). `TestMetricSearch_ATakeRateRanksOnlyAboveAMillionOfSales` passes unchanged. The Storybook stub ([settlementAnalyticStub.ts](../../../../frontend/.storybook/settlementAnalyticStub.ts)) reads the same option instead of its own copy of the map. Supplier's `units` moves with supplier (#469).

✅ *(2026-12-18, backlog #467 — selling)* **Built for selling.** Its hand-written `ORDER BY` is gone; Order status moves ranks by one count's column while its scan keeps all eight report values, so its keys stay every key with any move. A warehouse's sort by a seller's money is refused by selling's query — the generated search's `Select` names a money field the reader is not shown — InvalidArgument, as before (`TestOrderMetricData_EachReaderReadsItsOwn`).

✅ *(2026-12-18, backlog #468 — inventory)* **Built for inventory.** Lost stock's hand-written `ORDER BY` and the other four's ranking in Go (`rankKeys`) are gone. The four stock metrics' search keeps every key with ANY figure, whichever field is sorted, as `rankKeys` did — so it still reads every field (the ✅ under [a-metric-loads-every-field-unless-select-narrows-it](#a-metric-loads-every-field-unless-select-narrows-it)). A warehouse's sort by a value it is not shown (Restock's, Transfer's, Returned stock's) is refused by inventory's query — `Select` names it — InvalidArgument, as before (`TestRestockMetric_SearchRanksAndAWarehouseCannotSortByValue`).

✅ *(2026-12-19, backlog #469 — supplier)* **Built for supplier.** Its hand-written `ORDER BY` (`sortOrder`, `sortValue`) is gone; `broken_rate` ranks through the generated sort, its minimum (`rank_min_sample: 50`) against `units`, a column supplier's query carries beside the rate whenever the rate is read — the reading the 🔄 above built (`units` is no field of `SupplierMetric`). `TestMetricSearch_ByBrokenRateRanksOnlyAboveTheMinimum` passes unchanged; `TestMetricSearch_ByBrokenRateAscendingKeepsTheSmallSamplesLast` (added, green on the hand-written read first) pins the ascending order. The Supplier Report's file ranks over the same query with the same `san_metric.Sort` the proto gives the search.

---

## the-metrics-move-pilot-first-one-service-per-slice

> Owner (2026-12-16), in chat, answering Q5 (*How do the 19 existing metrics move onto `san_analytic`? Today's
> hand-written read code: expense 2 metrics / 815 lines, finance 2 / 939, selling 7 / 1,057, settlement 2 / 1,361,
> inventory 5 / 1,598, supplier 1 / 1,804; each service has Go tests through the RPC plus the tester's `e2e/analytic/*`
> specs — a move is right when those pass unchanged. A (recommended): a pilot first, then one service per slice — the
> first slice builds the generator and moves expense (the smallest, and it already has several metrics in one call, the
> key-0 *Tanpa toko* row and 31 sortable fields); settlement next (it brings a POSITION and a rate with a minimum
> sample); the other four one slice each — a generator flaw shows after one service, not six; B: all six in one pass —
> one very large slice, a flaw found late reworks all six; C: new metrics only — the 19 stay hand-written, two styles
> side by side, the slips the generator stops stay possible in the old ones*): **"A"**, as recommended.

**The verdict.** The move goes service by service. The first slice builds the generator and moves expense onto it;
settlement is second; finance, selling, inventory and supplier follow, one slice each, each starting after the one
before it is green. A service has moved when its existing Go tests and the tester's analytic specs pass unchanged.

```mermaid
flowchart LR
  P["1 - the generator + expense"] --> S["2 - settlement - POSITION, a rate with a minimum"]
  S --> F["3 - finance"]
  F --> O["4 - selling"]
  O --> I["5 - inventory"]
  I --> U["6 - supplier"]
```

| Point | Settled as |
| --- | --- |
| the first slice | `san_analytic` + `metric_generate` + the buf plugin, and expense's `MetricSearch` / `MetricData` on the generated code |
| the second | settlement — its POSITION field and its rate with a minimum sample test the generator's edges |
| the rest | one service per slice, each after the one before is green |
| done for a service | its Go tests through the RPC and the tester's `e2e/analytic/*` specs pass unchanged; nothing on the screen changes |
| a generator flaw found in a later service | fixed in `san_analytic`, the earlier services' tests kept green |
| what is given up | finishing in one pass; for a while some services read through the generated code and some by hand |

*(Not asked — the build's default:)* the order after settlement is finance, selling, inventory, supplier (smallest
first).

⛔ Not built.

🔄 *(2026-12-16)* **Filed on the board, all paused:** #464 the generator + expense (`t_a81a6a0b`, paused until the owner confirms the build defaults) → #465 settlement (`t_0f311c5d`) → #466 finance (`t_4c16c6e7`) → #467 selling (`t_f24d6f1d`) → #468 inventory (`t_4860d942`) → #469 supplier (`t_1c45eb80`), each paused until the one before is green.

✅ *(2026-12-16, backlog #464 — the pilot)* **Built.** The first slice: the generator, the plugin and expense on the generated code; settlement (#465) is next.

✅ *(2026-12-18, backlog #465 — settlement)* **Built.** The second slice: settlement's `MetricSearch` / `MetricData` read through `settlementv1metric`; settlement writes only [its queries](../../../../backend/services/settlement_service/settlement_v1/metric_query.go) over its SQL ([metric_shared.go](../../../../backend/services/settlement_service/settlement_v1/metric_shared.go): `measureSQL`, the one definition of every field, and `idBase` / `timeBase` — the POSITION as one running sum, the period clipped to the window — kept as they were). Its tests pass unchanged (`metric_search_test`, `metric_data_test`, `metric_as_of_test`, `metric_key_zero_test`, `settlement_metric_acceptance_test`); expense's stay green. **The gap it found, fixed in the runtime:** a request the service's tables cannot answer — a shop with a person ([one-settlement-metric-reads-both-tables](../../../business/settlement/context_decision.md#one-settlement-metric-reads-both-tables)) — had no way out of the query but an Internal error; [`san_metric.Refuse(db, err)`](../../../../backend/pkgs/san_metric/generated.go) now carries the refusal on the query's `*gorm.DB`, and the generated search and fill return it as it is — InvalidArgument, as before (`TestRefuseComesBackAsItIs`). *(Not asked — the build's defaults:)* a time group's query holds every period of the window and the generated `key IN` picks the asked ones — Postgres pushes it into the periods' scan, as it pushes the asked ids into the report's (`TestPerf_Settlement`'s EXPLAIN) — so the old search-only cap on the number of periods is gone: a window is a year at most, 366 periods; and a read whose asked fields do not include the position (the breakdown by type, a search by a movement) reads nothing before its window — the history is summed only for `position_to_date` (`TestMetricQuery_OnlyThePositionReadsTheHistory`), so the breakdown asked beside the headline (Laporan Keuangan asks both for its month) does not read it a second time. Finance (#466) is next.

✅ *(2026-12-18, backlog #466 — finance)* **Built.** The third slice: finance's `MetricSearch` / `MetricData` read through `financial_accountv1metric`; finance writes only [its queries](../../../../backend/services/financial_account_service/financial_account_v1/metric_query.go) over its SQL ([metric_shared.go](../../../../backend/services/financial_account_service/financial_account_v1/metric_shared.go): `accountWindowSQL` — per account of the scope, its balance before the window and the window's sums, ONE statement — kept as it was; the export's breakdown reads it too). Its tests pass unchanged (`metric_search_test`, `metric_data_test`, `metric_key_zero_test`, `finance_metric_acceptance_test`, and the report, root-team, capital and export tests that call MetricData); expense's and settlement's are untouched — the move found no gap in `san_analytic` or `san_metric`. The figures it added up in Go are SQL now (the ✅ under [the-answer-side-is-generated-too](#the-answer-side-is-generated-too)). *(Not asked — the build's defaults:)* the export's Periode reads the same period statement as MetricData, so the file and the screen are one computation (`financial_account_report_export.go` itself untouched); Change types by change type sums over the accounts' windows, as the hand-written read did. Selling (#467) is next.

✅ *(2026-12-18, backlog #467 — selling)* **Built.** The fourth slice: selling's `MetricSearch` / `MetricData` read through `sellingv1metric`; selling writes only [its queries](../../../../backend/services/selling_service/selling_v1/order_metric_query.go) over `order_daily_reports` ([order_analytic_shared.go](../../../../backend/services/selling_service/selling_v1/order_analytic_shared.go): each metric's report values and each field's column, read off the proto as before; `reportRows`, `sumSQL` kept). Its tests pass unchanged (`order_metric_acceptance_test`, `order_metric_as_of_test`, `metric_key_zero_test`, `order_analytic_test`, the moves', Warehouse Fee's and the expense acceptance's — the whole package green, race clean); `OrderGoodsCostTotal` untouched. **The gap it found, fixed in san_analytic:** a seller's key with nothing answered its money unset (the 🔄 under [the-answer-side-is-generated-too](#the-answer-side-is-generated-too)). *(Not asked — the build's defaults:)* one MetricData looks the reader's team type up once and reads the fold's time once, shared by every asked metric's query (`orderMetricQueries`), as the one-statement read did; a MetricData naming no metric is InvalidArgument now, as for the three services before it (the screen never sends one). Inventory (#468) is next.

✅ *(2026-12-18, backlog #468 — inventory)* **Built.** The fifth slice: inventory's `MetricSearch` / `MetricData` read through `inventoryv1metric`; inventory writes only [its queries](../../../../backend/services/inventory_service/inventory_v1/inventory_metric_query.go) over its SQL (`lostRows` for Lost stock; each stock metric's own read — `inventory_metric_{restock,return,transfer,ready}.go`: the door rows beside the change rows, Ready stock read backwards from today, in transit live from the transfers — kept as they were, now returning a `key` and a column per field). Its tests pass unchanged (`lost_metric_data_test`, `lost_metric_search_test`, the `restock_` / `return_` / `transfer_` / `ready_metric_data_test`s, `restock_metric_before_accept_test`, `inventory_metric_acceptance_test`, `metric_key_zero_test`, opname's acceptance — the whole package green); expense's, settlement's, finance's and selling's stay green. **The gap it found, fixed in the runtime:** a fill now tells a query that asks for them the keys it asks — a position read backwards from today bounds its changes by the earliest asked period (the 🔄 under [the-answer-side-is-generated-too](#the-answer-side-is-generated-too)). *(Not asked — the build's defaults:)* a position's time group (Ready stock, Transfer's in transit) reads the periods a fill asks — a period AFTER today, which the screen's time spine asks when a window runs past today, reads today's position as the hand-written read answered it — and a search every period of the window begun by today (`TestInventoryMetric_ADayAfterTodayReadsTodaysReadyStock` / `…InTransit`, green before the move and after); a MetricData naming no metric is InvalidArgument now (was an empty answer), as for the four services before it (the screen never sends one); `as_of_unix` stays the read's own time. Supplier (#469) is next.

✅ *(2026-12-19, backlog #469 — supplier)* **Built — the sixth and last slice.** Supplier's `MetricSearch` / `MetricData` read through `supplierv1metric`; supplier writes only [its query](../../../../backend/services/supplier_service/supplier_v1/metric_query.go) over its scope (`metric_shared.go`: `metricScope` — the window as literals, the team, the supplier, the warehouse chip and the keyword search, kept as they were). Its tests pass unchanged (`metric_search_test`, `metric_data_test`, `metric_as_of_test`, `metric_warehouse_test`, `metric_key_zero_test`, the exports', the fold's and the acceptance tests — the whole package green); the other five services' code is untouched — the move found no gap in `san_analytic`. **What the move found, fixed in supplier's query:** summing the two reports' grouped reads in a UNION ALL — the hand-written ranking's shape — once both sides' columns share a type, Postgres plans it as a Parallel Append under a Gather, whose workers' start-up alone took one supplier's products over 30 days from 3 to 40 ms on this host (the hand-written ranking escaped it only while its counts were a numeric on one side and a bigint on the other); the reads are joined on the key instead. *(Not asked — the build's defaults:)* a report row keyed 0 — a supplier or product the fold never names — is no longer ranked (the hand-written search ranked it and the fill answered it zero), the rule every service's metric follows (`TestMetricSearch_AReportRowKeyedZeroIsNeverRanked`; the headline still sums it); the Statistik tab's file fills each step through `MetricData` itself (one more small `as_of` read per 200 rows); a MetricData naming no metric is InvalidArgument now (was an empty answer), as for the five services before it (the screen never sends one). The move of the 19 metrics is complete.

---

## a-metric-loads-every-field-unless-select-narrows-it

> Owner (2026-12-16), in chat, adding to the design after Q5: **"and it have this too"** —
>
> ```go
> type AdsExpenseMetricField string
> const (
>     AdsExpenseMetric_Amount AdsExpenseMetricField = "amount"
> )
>
> type AdsExpenseMetricQueryIface interface {
>     Select(fields []AdsExpenseMetricField)
>     ... other
> }
> ```
>
> Asked which fields `Select` receives (Q6 — *A (recommended): the generated code passes the fields it needs, nothing on
> the wire changes — `MetricSearch` selects only the sorted field (+ a rate's sample field), `MetricData` every field; B:
> A plus a `fields` list on `MetricDataRequest`, the screen asking only what it shows — a proto, provider and stub change;
> C: `Select` always gets every field, no saving*), he answered with a rule of his own: **"in default we load all field,
> but we can custom with Select too"**.

**The verdict.** Each metric gets a generated field type — one constant per proto number field, its value the field's
proto name (`AdsExpenseMetric_Amount AdsExpenseMetricField = "amount"`) — and its interface gets
`Select(fields []<Metric>Field)`. By default a metric's query loads every field; `Select` narrows it to the fields
named.

```mermaid
flowchart LR
  D["no Select call"] --> ALL["the query loads every field"]
  S["Select - payroll"] --> ONE["the query builds only payroll"]
```

| Point | Settled as |
| --- | --- |
| the field type | generated per metric, `<Metric>Field` (a string type) with one constant per proto number field, valued by its proto name — the owner's example |
| `Select` | a method of every metric's interface: `Select(fields []<Metric>Field)` |
| the default | no `Select` → every field is loaded |
| custom | `Select` names the fields to load; the query builds only those columns |
| on the wire | nothing changes — a request still names metrics, not fields (B not taken) |
| who calls `Select` | ⚠ My reading of *"we can custom with Select too"* — the owner may correct it: the generated `MetricSearch` calls it with the sorted field (and a rate's sample field), so ranking Expenses by Payroll builds 1 sum instead of 31; the generated `MetricData` does not call it, so every field is answered |
| the scan check | ⚠ My reading: the generated scan requires the SELECTED columns (all, by default) — a selected field missing from the result is still an error, never 0 |

**What it amends.** [the-answer-side-is-generated-too](#the-answer-side-is-generated-too): its *a missing column is an
error* now reads *a missing selected column*. [the-sort-is-generated-whole](#the-sort-is-generated-whole): the sorted field
is named by this type.

⛔ Not built.

✅ *(2026-12-16, backlog #464 — the pilot)* **Built.** `<Metric>Field` with one constant per number field (`AdsExpenseMetric_Amount AdsExpenseMetricField = "amount"`), `<Metric>Fields` in the proto's order, and `Select(fields []<Metric>Field)` on every interface. The generated search selects the sorted field and a rate's sample field when it is a field; MetricData never calls Select. Expense's Expenses query builds only the selected sums — ranking by Payroll sums 1 figure, not 31; Ads expense has one field.

✅ *(2026-12-18, backlog #465 — settlement)* **Built for settlement.** Its queries build only the selected fields' figures over the shared base sums — a search by take rate builds the rate and `sales`, by position the position alone (`TestMetricQuery_SelectNarrowsTheFields`).

✅ *(2026-12-18, backlog #466 — finance)* **Built for finance.** A search builds only the sorted field's figure; a headline or a time group whose fields ask no balance (Change types' amount, a search of the periods by a movement) sums only the columns its fields are built from and reads nothing before its window (`TestMetricQuery_SelectNarrowsTheFields`, `TestMetricQuery_OnlyABalanceReadsTheHistory`). An id group always reads the balance before the window: an account quiet in it is a key by that balance.

✅ *(2026-12-18, backlog #467 — selling)* **Built for selling.** A search sums only the sorted field (`COALESCE(SUM(r.<column>) …)` of its report value); MetricData sums every field; a warehouse's money fields on an order metric are `NULL` columns — answered unset.

✅ *(2026-12-18, backlog #468 — inventory)* **Built for inventory.** Lost stock's search sums only the sorted field. ⚠ The other four's search still sums every field: its keys are every key with ANY figure, as before (the ✅ under [the-sort-is-generated-whole](#the-sort-is-generated-whole)), so `Select` narrows only the columns the query returns — as selling's Order status moves keeps its eight report values in the scan. A warehouse's hidden values are `NULL` columns — answered unset.

✅ *(2026-12-19, backlog #469 — supplier)* **Built for supplier.** A search sums only the sorted field in the report that holds it — by broken rate the broken units and `units` — while both reports still give the keys, so a ranking by a restock figure still lists a supplier that only sold, and by Penjualan one that only restocked (`TestMetricSearch_EverySortRanksEveryKeyWithAFigure`, added, green on the hand-written read first). MetricData reads every field.

---

## the-metric-code-is-its-own-package-beside-connect

> Owner (2026-12-16), in chat, asking *"any recomendation where generated code placed ?"* — then answering Q7 (*Where
> does the generated metric code go? Q1's A had put it next to the `.pb.go`, inside `expensev1`; `backend/gen` holds no
> gorm code today (0 files) and `expensev1` is imported by six other places — financial_account, financial_report,
> `mcp_service`, the access interceptors, `app_development` and expense itself. A (recommended): its own subpackage beside
> the connect one — `backend/gen/warehouse/expense/v1/expensev1metric/expense_analytic.metric.go`, connect-go's own
> convention (`expensev1connect/` beside the messages); services import `expensev1metric` as they import
> `expensev1connect`; the message packages stay free of gorm; still written by `buf generate` and covered by CI's drift
> check; it moves Q1's "next to the `.pb.go`" one folder down; B: as Q1 recorded, inside the `.pb.go`'s own package —
> one import fewer, but gorm and the handler code enter a package six other places import; C: inside each service
> (`expense_v1/metric.gen.go`) — beside the code implementing it, but buf writes by proto path into one output folder,
> so it needs a per-file mapping, and the drift check covers only `backend/gen` and `frontend/src/gen`*): **"A"**, as
> recommended.

**The verdict.** The generated metric code is a package of its own, beside the connect package: for a proto package
`<name>v1` it is `<name>v1metric/` (`expensev1metric`, `settlementv1metric` …), holding `<file>.metric.go` per proto
file that has a metric. The message packages (`expensev1` …) stay as protoc-gen-go writes them, with no gorm.

```mermaid
flowchart TB
  V["backend/gen/warehouse/expense/v1/"] --> PB["expense_analytic.pb.go - expensev1, messages"]
  V --> C["expensev1connect/ - handlers, connect-go"]
  V --> M["expensev1metric/expense_analytic.metric.go - interfaces, request checks, sort, answer"]
  S["expense_service/expense_v1"] -->|imports| C
  S -->|imports| M
  O["financial_account, mcp_service, interceptors ..."] -->|import, no gorm| PB
```

| Point | Settled as |
| --- | --- |
| the folder | `backend/gen/<proto path>/<name>v1metric/`, beside `<name>v1connect/` |
| the file | `<proto file>.metric.go` (`expense_analytic.metric.go`) |
| the package | `<name>v1metric`; it imports its messages package, gorm, connect and `san_metric` |
| the message package | untouched — no gorm, nothing new for the six packages that import it |
| refresh, CI | as [metric-generate-runs-as-a-buf-plugin](#metric-generate-runs-as-a-buf-plugin): every `buf generate`; the drift check covers `backend/gen` |
| what is given up | one more import in each service that serves metrics |

**What it amends.** [metric-generate-runs-as-a-buf-plugin](#metric-generate-runs-as-a-buf-plugin), its point *where its
code lands* (*next to the `.pb.go`*) — now one folder down, in its own package. Every other point of it stands.

⛔ Not built. Card #464 (`t_a81a6a0b`) carries it.

✅ *(2026-12-16, backlog #464 — the pilot)* **Built.** Six packages: `expensev1metric`, `financial_accountv1metric`, `inventoryv1metric`, `sellingv1metric`, `settlementv1metric`, `supplierv1metric`, each `<file>.metric.go` beside `<name>v1connect/`; the message packages are untouched. [expense's](../../../../backend/gen/warehouse/expense/v1/expensev1metric/expense_analytic.metric.go).

---

## the-build-defaults-are-confirmed

> Owner (2026-12-16), in chat, answering the build defaults listed after the last design question (*reply ok, or the
> numbers to change*): **"ok"**.

**The verdict.** The nine build defaults below are his. Each is built as written.

| # | Default | Settles |
| --- | --- | --- |
| 1 | `backend/pkgs/san_analytic` is a folder of this repo with its own `go.mod` (module `github.com/pdcgo/san_analytic`), not a separate GitHub repo | the ⚠ reading in [san-analytic-generates-the-metric-code-from-the-proto](#san-analytic-generates-the-metric-code-from-the-proto) |
| 2 | it imports nothing from the root module; the generator reads the analytic options from the descriptors buf hands it | the module direction in [metric-generate-runs-as-a-buf-plugin](#metric-generate-runs-as-a-buf-plugin) |
| 3 | only proto files holding a metric get a `<name>v1metric/` package; the frontend's generation is untouched | [the-metric-code-is-its-own-package-beside-connect](#the-metric-code-is-its-own-package-beside-connect) |
| 4 | each service provides a constructor per metric, `New<Metric>Query(ctx, teamID)`, and keeps the reader rule inside it (root reads every team, every other team its own) | who reads, under [one-interface-per-metric](#one-interface-per-metric) |
| 5 | the *key 0 is a row only for Ads expense by shop* rule stays in the service's query; the generated fill answers every asked key | [the-answer-side-is-generated-too](#the-answer-side-is-generated-too) |
| 6 | `as_of_unix`: each metric's interface has `AsOf(ctx)`; the answer carries the oldest of the asked metrics' — the read's own time for expense, how far its report is folded for an event-fed service | the answer side, [the-answer-side-is-generated-too](#the-answer-side-is-generated-too) |
| 7 | the sketch's `RawSql()` is generated from `Query()` (logs, tests), never written by the service; paging is generated | [the-sort-is-generated-whole](#the-sort-is-generated-whole) |
| 8 | the startup check refuses a `rank_min_sample` without `rank_sample_field`; the pilot sets it on settlement's `take_rate` (→ `sales`) and supplier's `broken_rate` (→ `units`) without moving those services yet | [the-sort-is-generated-whole](#the-sort-is-generated-whole) |
| 9 | after settlement: finance → selling → inventory → supplier, smallest first | [the-metrics-move-pilot-first-one-service-per-slice](#the-metrics-move-pilot-first-one-service-per-slice) |

**Still a ⚠ reading, not asked as such:** who calls `Select` and what the scan checks
([a-metric-loads-every-field-unless-select-narrows-it](#a-metric-loads-every-field-unless-select-narrows-it)) — stated
in chat with *"tell me if I misread"*, not corrected; built as read.

⛔ Not built. Card #464 (`t_a81a6a0b`) released with this answer.

✅ *(2026-12-16, backlog #464 — the pilot)* **Built.** Items 1–8 as written (item 9 orders the later cards #465–#469). Item 4: `New<Metric>Query(ctx, teamID)` returns `(<Metric>QueryIface, error)`. Item 6: `AsOf(ctx) (time.Time, error)`, read before the queries. Item 7: `<Metric>RawSql(query)`. Item 8's check: see the 🔄 under [the-sort-is-generated-whole](#the-sort-is-generated-whole) — supplier's `units` is no field.

✅ *(2026-12-18)* **The six defaults the #464 build chose are confirmed** — owner *"A"* in revamp_dev's Telegram chat, to the hand-off's *Decided by me — confirm* list: (1) the plugin's one option `runtime=<import path>`, the root's `san_metric` by default; (2) the steps every metric shares live in `san_metric/generated.go`, the generated file holds each metric's own switches; (3) the fill narrows the grouped query to the asked keys as `g.key IN (…)` — a key returned twice, or a summary of more than one row, is an Internal error; (4) the signatures `New<Metric>Query(ctx, teamID) (<Metric>QueryIface, error)`, `AsOf(ctx) (time.Time, error)` read before the queries, `<Metric>RawSql(query)`; (5) a `rank_sample_field` names another single number of the metric, or a column the metric's query carries beside the rate (the 🔄 under [the-sort-is-generated-whole](#the-sort-is-generated-whole)); (6) a CI step `go test (san_analytic)`, and the other five services' generated packages written now, unused until each moves (#465–#469).
