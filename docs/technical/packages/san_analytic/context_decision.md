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
