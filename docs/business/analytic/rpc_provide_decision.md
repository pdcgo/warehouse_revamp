# Decisions — `analytic/rpc_provide.md`

What the owner decided about [rpc_provide.md](./rpc_provide.md), with the reasoning that produced it.
**Append-only** — a decision is added here before it is acted on, and it is never edited away.
The open set lives in [rpc_provide_clarify.md](./rpc_provide_clarify.md).

> ✏️ **Examples corrected (2026-10-26, owner-approved).** The early entries illustrated with *stock lost per shop*, which
> cannot exist — stock is lost in the warehouse, and a shop is a marketplace storefront. Their diagrams now use a
> **product** table (orders per product, stock lost per product — the shop filter is the one stock lost cannot use).
> No verdict changed. Quoted questions are left as they were asked.

---

## a-metric-rpc-is-guarded-like-every-rpc

> Owner, in chat (2026-10-26): *"role defined like other rpc in request payload"* — to
> [Q1](./rpc_provide_clarify.md#question), *"who may read a metric?"*. Against my recommendation (`roles` per metric
> in `MetricOption`, with one shared gate).

**The verdict.** `MetricSearch` and `MetricData` are guarded like every other RPC: a `request_policy` on the request
message and a top-level `team_id [use_scope]`. A metric carries **no roles of its own**. Whoever may call a service's
metric RPC may read every metric it serves, for the team they are scoped to.

```mermaid
flowchart LR
  c["caller - selling owner, team 5"] --> p["MetricDataRequest - request_policy"]
  p -->|"role allowed"| s["scope - team_id 5"]
  s --> m1["shop orders - team 5"]
  s --> m2["shop returns - team 5"]
  p -.->|"role not allowed"| x["denied - every metric of the RPC"]
```

**The spec.**

| | |
| --- | --- |
| who may call | the request message's `request_policy`, read by the access interceptor — one place for the whole ACL, as everywhere else |
| which team's numbers | the top-level `team_id`, `use_scope` — ROOT/ADMINISTRATOR in team 1 see every team's |
| `MetricOption` | `metric_id`, `supported_filters`, `required_filters` — **no** `roles` |
| why I give way | the scope already narrows every metric to the caller's own team, so the shared role list only matters for a metric that some roles **of the same team** must not see |
| still open | that one case — [a-metric-some-roles-must-not-see](./rpc_provide_clarify.md#question), [Q1](./rpc_provide_clarify.md#question) |

---

## every-member-reads-every-metric-of-their-team

> Owner, in chat (2026-10-26): *"for now, cs can view all metric inside that team joined. it for transparency"* — to
> [Q1](./rpc_provide_clarify.md#question), *"does a metric some roles of a team must not see get its own RPC pair?"*.
> Against my recommendation (its own pair, with a narrower policy).

**The verdict.** For now, every member of a team — the CS included — reads **every** metric of that team. There is no
metric hidden from one role inside a team, so no service needs a second metric RPC pair for it. The reason is
**transparency**: the people who run the shops see the same numbers as the people who own them.

```mermaid
flowchart LR
  o["owner - team 5"] --> r["MetricData - team 5"]
  cs["CS - team 5"] --> r
  r --> a["order count per shop"]
  r --> b["profit per shop"]
  x["CS - team 7"] -.->|"scope - not a member of team 5"| no["denied"]
```

**The spec.**

| | |
| --- | --- |
| inside a team | every role the RPC's `request_policy` allows reads every metric that RPC serves — no metric is narrower |
| across teams | unchanged — the `team_id` scope keeps a caller to the teams they joined ([a-metric-rpc-is-guarded-like-every-rpc](#a-metric-rpc-is-guarded-like-every-rpc)) |
| a service's metric RPCs | one `MetricSearch` / `MetricData` pair per service |
| *"for now"* | a metric that must be hidden from a role later gets its own pair with the narrower policy — an added RPC, no change to the others |

🔄 *(2026-12-21)* The first metric narrower than its team: Hutang & Piutang is read by the owners and admins only, so it is served by its own pair, `LiabilityAnalyticService`, as the *“for now”* row above foresees ([analytic-gains-a-hutang-and-piutang-category](#analytic-gains-a-hutang-and-piutang-category)).

---

## a-new-metric-removes-the-filters-it-cannot-use

> Owner, in chat (2026-10-26): *"add stock lost, and remove shop filter"* — to [Q2](./rpc_provide_clarify.md#question),
> *"a metric that cannot honour a filter the person set: drop the filter, or keep it and show that column as `—`?"*.
> As drawn in [rpc_provide.md](./rpc_provide.md), against my recommendation (keep the filter, dash the column).

**The verdict.** The filter bar is the **intersection** of what every selected metric supports, as the doc draws it.
Adding a metric that cannot use a filter the person set **removes that filter**, and every column is reloaded without
it — so every number on screen always answers the same question.

```mermaid
flowchart LR
  a["orders per product - shop = Toko Melati"] -->|"add stock lost per product"| b["shop filter removed"]
  b --> c["orders per product - every shop"]
  b --> d["stock lost per product - stock has no shop"]
```

**The spec.**

| | |
| --- | --- |
| the filters shown | the intersection of every selected metric's `supported_filters` |
| a filter set and then unsupported | removed when the metric is added, and every column reloads |
| a required filter | the union of every selected metric's `required_filters` — the table does not load without them |
| the notice | proposed, not decided: a toast names the filter removed and the metric that removed it — *"Shop filter removed: stock lost cannot filter by shop"* |
| removing the metric again | does not bring the filter back — the person sets it again |

---

## the-pattern-replaces-the-shipped-analytics

> Owner, in chat (2026-10-26): *"yes, its more robust right ?"* — to [Q3](./rpc_provide_clarify.md#question), *"does
> this pattern replace the three shipped analytic contracts?"*. As recommended.

**The verdict.** `MetricSearch` / `MetricData` **replace** the analytic reads already shipped in settlement, supplier
and financial account. Supplier moves first, as the proof; the other two follow. A service never keeps both shapes —
its old reads are removed in the same change that moves its screen.

```mermaid
flowchart LR
  sup["supplier - 4 reads"] -->|"first, the proof"| p["MetricSearch + MetricData"]
  set["settlement - 3 reads"] -->|"then"| p
  fa["financial account - 3 reads"] -->|"then"| p
  m["ReplayCompute, MaintenanceRun"] -.->|"not reads - they stay"| k["unchanged"]
```

**The spec.**

| | |
| --- | --- |
| replaced | `AnalyticTimeSearch`, `AnalyticGroupSearch`, `AnalyticGroupMetric` in all three, and supplier's `AnalyticProductSearch` |
| kept | `AnalyticReplayCompute` and `AnalyticMaintenanceRun` — they repair the fold, they do not read it |
| the order | supplier → settlement → financial account |
| one shape per service | the old reads go in the same change that moves the screen — never two paths to one number |
| each report's own rules | carried over, never dropped in the move — see [a-rate-needs-a-minimum-sample](#a-rate-ranks-only-above-its-minimum-sample) |
| the guideline | [service-guideline.md](../../../guidelines/service-guideline.md) is the owner's: a pointer from it to this doc is theirs to add |

**Is it more robust?** As a system, yes: one provider, one rule for ties, totals, pages and missing keys, and a table
can mix services, which no shipped report can. It is weaker in **one** place unless guarded: a metric id or a sort
field is a string, so a typo fails at run time instead of at build. The guard is to never type one by hand — the
frontend reads both off the generated schema, and the server refuses an unknown one by reflection.

✅ Built 2026-11-05 — financial account, the last of the three: `AnalyticTimeSearch` / `AnalyticGroupSearch` / `AnalyticGroupMetric` removed with their callers, tests and docs; the Financial Account Report moved onto `MetricSearch` / `MetricData`.

---

## the-fill-step-scopes-its-numbers-by-the-filters

> Owner (2026-10-26), in [rpc_provide.md](./rpc_provide.md) `### Service RPC Contracts.` — `MetricDataRequest` gained
> `repeated FilterItem filters` — and in chat, to *"does step 2 take the date range and product, only to scope the
> numbers?"*: *"yes"*. As recommended.

**The verdict.** The filters do two jobs. **Choosing the rows** is step 1's alone — `MetricData` never adds or drops a
key. **Scoping the numbers** is both steps' — `MetricData` takes the same filters `MetricSearch` used, and fills each
key under them.

```mermaid
flowchart LR
  f["filters - October, product 77"] --> s1["MetricSearch - choose and rank the rows"]
  f --> s2["MetricData - scope each number"]
  s1 -->|"keys - shop A, shop B"| s2
  s2 --> t["shop A 50, shop B 30 - still sorted"]
```

**The spec.**

| | |
| --- | --- |
| `MetricDataRequest.filters` | the **same** list `MetricSearch` was sent — the provider passes it on unchanged |
| a key in step 2 | answered whatever its numbers — never dropped, never added; a key with nothing gets an all-zero metric |
| why | without it, step 1 ranks by product 77 in October and step 2 fills every product, every month — the table reads unsorted |

---

## the-rows-are-the-keys-step-one-sends

> Owner, in chat (2026-10-26): *"depend that key list sended, is C included, its showed"* — to
> [Q4](./rpc_provide_clarify.md#question), *"when sorted by orders, is it OK that shop C — 0 orders, 3 lost — doesn't
> show?"*.

**The verdict.** A table's rows are **exactly** the keys `MetricSearch` returns. If the ranking service sends shop C,
C is shown; if it does not, C is not. No other service adds a row.

```mermaid
flowchart LR
  ord["MetricSearch - the ranking service"] -->|"keys it sends"| rows["the table's rows"]
  rows --> inv["every other service fills them"]
  c["shop C"] -.->|"shown only if the ranking service sends it"| rows
```

**The spec.**

| | |
| --- | --- |
| the rows | the keys step 1 returned, in its order — nothing else |
| a key with zero | the ranking service's choice: one that knows every shop of the team may send a shop with 0 orders, and it shows |
| a ratio across two services | cannot be sorted — it follows, since one service ranks and no single service holds both numbers (*sold ÷ in stock*) |
| a label on screen | proposed, not decided: *"rows: shops with orders"* when the ranking service sends only keys it has figures for |

---

## one-call-answers-every-asked-metric

> Owner (2026-10-26), in [rpc_provide.md](./rpc_provide.md) `### Service RPC Contracts.` — `MetricDataResponse` became
> `repeated MetricData metric_datas`, each a `oneof m`. Resolves the contradiction
> [one-metric-out-many-asked](#one-call-answers-every-asked-metric), as first recommended.

**The verdict.** One `MetricData` call answers **every** metric it was asked for: the response is a list, one item per
asked `metrics_ids` entry, and each item is a `oneof` holding that one metric's map.

```mermaid
flowchart LR
  rq["MetricData - shop orders, shop returns"] --> h["order service"]
  h --> i1["metric_datas 0 - shop_order_metric"]
  h --> i2["metric_datas 1 - shop_return_metric"]
```

**The spec.**

| | |
| --- | --- |
| `MetricDataResponse` | `repeated MetricData metric_datas` |
| `MetricData` | `oneof m { ShopOrderMetricMap shop_order_metric · … one case per metric the service owns }` |
| one item per asked metric | never fewer — a metric with nothing in the window is still an item, every key at zero |
| the provider | matches an item to its metric by the `oneof` case's message type and its `metric_id` option — never by position |

---

## a-week-is-monday-to-sunday-jakarta

> Owner, in chat (2026-10-26): *"ok"* — to [Q5](./rpc_provide_clarify.md#question), *"a week: Monday to Sunday,
> Jakarta?"*. As recommended.

**The verdict.** A weekly bucket is the **ISO week**: Monday 00:00 to Sunday 23:59, Jakarta time. Its key is the
Monday's date. A week that crosses a month end belongs to **no** month — so weekly figures are never summed into a
monthly one; a month is read from its own days.

```mermaid
flowchart LR
  d["Wed 1 Oct"] --> w["week of Mon 29 Sep - to Sun 5 Oct"]
  w --> s["3 days in September"]
  w --> o["4 days in October"]
  m["October total"] -.->|"read from October days, never from weeks"| o
```

**The spec.**

| | |
| --- | --- |
| a week | Monday to Sunday, Jakarta |
| its key | the Monday, `YYYY-MM-DD` — the bucket's first day, as daily, monthly and yearly already are |
| a week across two months | one bucket, whole — never split |
| a month's total | summed from its days, never from its weeks |
| a range starting mid-week | the first bucket is that week, holding only the days inside the range |

---

## a-metric-has-one-key

> Owner, in chat (2026-10-26): *"there is no metric keyed like that, for that case we have shop grouped metric that can
> filter by daterange and daily metric that can filter by date range and shop"* — to
> [Q6](./rpc_provide_clarify.md#question), *"one line per shop on a chart — shop × day in this pattern?"*. As
> recommended, and sharper: not *later*, but *never needed*.

**The verdict.** Every metric is keyed by **one** thing — a group id or a day. There is no shop × day metric. A chart
with one line per shop is two metrics the pattern already has: a **shop-grouped** metric ranks the shops over the date
range, and a **daily** metric filtered by date range **and one shop** draws each line.

```mermaid
sequenceDiagram
  participant met as Metric provider
  participant ord as Order Service
  met->>ord: MetricSearch - shop grouped, October, order_count desc, page of 3
  ord-->>met: shops A, B, C
  par one line per shop
    met->>ord: MetricData - daily, October, shop A
  and
    met->>ord: MetricData - daily, October, shop B
  and
    met->>ord: MetricData - daily, October, shop C
  end
  ord-->>met: one day series per shop - one line each
```

**The spec.**

| | |
| --- | --- |
| a metric's key | one — a group id (`IdList`) or a day (`DayList`), never both |
| a line per shop | a daily metric with `FILTER_TYPE_SHOP` set to that **one** shop — one call per line, in parallel |
| several shops in one shop filter | one line: their days summed — not a line each |
| which shops | the shop-grouped metric's `MetricSearch`, so the lines are the top shops of the same window |
| a cap on lines | proposed, not decided: 5 per chart, so a chart is never more than 6 calls |

---

## a-page-is-not-a-filter

> Owner (2026-10-26), in chat — *"for pagination, yes"* — and in [rpc_provide.md](./rpc_provide.md):
> `FILTER_TYPE_PAGINATION` removed from `FilterType`, and `PaginationFilter pagination` added to `MetricSearchResponse`.
> As recommended for the filter; where the page sits is still open
> ([the-page-is-on-the-response](#a-page-is-not-a-filter)).

**The verdict.** Paging is **not** a filter. A metric does not declare it, so adding a metric can never switch paging
off — every `MetricSearch` pages, always (HARD RULE 9).

```mermaid
flowchart LR
  f["FilterType - date, keyword, product, team, shop, supplier"] --> i["intersection - may drop any of them"]
  p["the page"] -->|"not in FilterType"| s["every MetricSearch - always paged"]
```

**The spec.**

| | |
| --- | --- |
| `FilterType` | no `FILTER_TYPE_PAGINATION` |
| a metric's `supported_filters` | never lists paging |
| `MetricSearch` | always pages — the intersection cannot remove it |
| `MetricData` | does not page — it fills the keys of one page, so it is capped at a page's size |

---

## compare-in-another-tab-for-now

> Owner, in chat (2026-10-26): *"defer A / B view. for now its simply user can open different tab for compex
> comparing"* — to [Q7](./rpc_provide_clarify.md#question), *"A / B compare: what may differ between A and B?"*.

**The verdict.** There is **no A / B view** for now. To compare, the person opens the report in a second browser tab
with other filters and reads the two side by side. The pattern needs nothing for it: each tab is an ordinary table.

```mermaid
flowchart LR
  t1["tab 1 - Toko Melati, October"] --> r1["MetricSearch + MetricData"]
  t2["tab 2 - Toko Melati, September"] --> r2["MetricSearch + MetricData"]
  r1 -.->|"the person reads both"| p["the comparison"]
  r2 -.-> p
```

**The spec.**

| | |
| --- | --- |
| an A / B view | ⏸ deferred — (a) any filters, (b) one filter split, (c) the period only stay unchosen |
| comparing today | a second tab, same report, other filters |
| what the pattern needs | nothing — no compare key, no second filter set in a request |
| the report's state | proposed, not decided: metrics, filters, sort and page live in the **URL**, so *open in new tab* starts from the same table and only the filter to compare needs changing |

---

## superseded-a-headline-is-its-own-summary-metric

> ⛔ **Superseded 2026-10-27** by [the-headline-is-the-metric-grouped-by-summary](#the-headline-is-the-metric-grouped-by-summary)
> — the headline is the same metric read with `GROUP_TYPE_SUMMARY`, not a metric of its own.

> Owner, in chat (2026-10-26): *"No, we have different metric, like OrderSummaryMetric that can filtering to"* — to the
> critique [no-headline](./rpc_provide_clarify.md#critique), *"a `total` case on the keys, so the fill step answers one
> row for the whole filter?"*. Against my recommendation.

**The verdict.** A report's headline is **its own metric** — `OrderSummaryMetric` — with filters like any other. It
has **no key**: it answers one row for everything the filters cover. The keys stay ids or days; there is no `total`
case.

```mermaid
flowchart LR
  f["filters - October, product 77"] --> s["OrderSummaryMetric - no key"]
  f --> g["ShopOrderMetric - keyed by shop"]
  s --> h["headline - orders 1.240, Rp 48 jt"]
  g --> t["table - page 1 of 7"]
```

**The spec.**

| | |
| --- | --- |
| a summary metric | a metric message with **no** `metric_key` field, its own `metric_id` (e.g. `metrics/orders/summary`) and its own `supported_filters` |
| how it is read | `MetricData` with the filters and **no keys** — the provider never calls `MetricSearch` for it |
| its answer | one message, not a map — `MetricData.m` holds `OrderSummaryMetric` itself |
| the shipped `total` fields | become summary metrics when each service moves ([the-pattern-replaces-the-shipped-analytics](#the-pattern-replaces-the-shipped-analytics)) |
| the headline and the table agree | proposed, not decided: a summary metric is summed from the **same** report table, under the same filters, as its grouped twin — so the headline is always the sum of every row, every page |

---

## a-day-is-a-jakarta-date-string

> Owner, in chat (2026-10-26): *"use `message DateRangeFilter { string start_date; string end_date }` like your
> recomendation"* — to the critique [a-day-not-a-timestamp](./rpc_provide_clarify.md#critique), after weighing
> `google.type.Date`. As recommended.

**The verdict.** A date range is two **Jakarta calendar days**, written `YYYY-MM-DD`, both inclusive. Never a
`Timestamp` — the report tables hold one row per Jakarta day, so a range that starts mid-day cannot be answered, and a
browser in another timezone would shift the day. A string, not `google.type.Date`, because a Time table's key is the
same day and a proto map cannot be keyed by a message: one shape for a day, everywhere.

```mermaid
flowchart LR
  f["DateRangeFilter - 2026-10-01 to 2026-10-31"] --> t["report table - one row per Jakarta day"]
  t --> k["a Time table's keys - 2026-10-01, 2026-10-02 ..."]
  k --> m["map of string to metric - the same shape"]
```

**The spec.**

```proto
message DateRangeFilter {
    string start_date = 1;   // "2026-10-01" — a Jakarta day, inclusive
    string end_date   = 2;   // "2026-10-31" — inclusive
}
```

| | |
| --- | --- |
| the format | `^[0-9]{4}-[0-9]{2}-[0-9]{2}$`, by protovalidate — as the shipped `AnalyticDateRange` |
| the timezone | always Jakarta — the string carries none, and the browser's is never applied |
| `end_date` before `start_date` | refused |
| a day key everywhere else | the same string — `DayList`, a Time map's key, a bucket's `at` |
| a week, a month, a year | keyed by its first day ([a-week-is-monday-to-sunday-jakarta](#a-week-is-monday-to-sunday-jakarta)) |

---

## superseded-one-metric-per-grain

> ⛔ **Superseded 2026-10-27** by [the-table-picks-one-group](#the-table-picks-one-group) — a grain is a `group_by`
> value, not its own metric. Kept as the record of what was decided before.

> Owner, in chat (2026-10-26): *"yes, i follow your recomendation, but later we also have
> metrics/orders/settlement/daily and other"* — to the critique [time-has-no-grain](./rpc_provide_clarify.md#critique),
> *"one metric per grain, or a `timeframe` field?"*. As recommended (revised from my first `timeframe` field).

**The verdict.** Daily, weekly, monthly and yearly are **four metrics**, each with its own `metric_id`, keyed by its
bucket's first day. No request carries a grain: picking *Weekly* on screen swaps the daily metric for the weekly one.
The four share one body message, so a measure is defined once. The same holds for every measure that follows —
`metrics/orders/settlement/daily` and the rest.

```mermaid
flowchart LR
  b["OrderCounts - order_count, order_total"] --> d["DailyOrderMetric - metrics/orders/daily"]
  b --> w["WeeklyOrderMetric - metrics/orders/weekly"]
  b --> m["MonthlyOrderMetric - metrics/orders/monthly"]
  b --> y["YearlyOrderMetric - metrics/orders/yearly"]
  p["person picks Weekly"] -.->|"provider swaps the metric"| w
```

**The spec.**

| | |
| --- | --- |
| a grain | its own metric message and `metric_id` — never a request field |
| the keys | the bucket's first day as `YYYY-MM-DD`: the day, the Monday, the 1st, 1 January ([a-week-is-monday-to-sunday-jakarta](#a-week-is-monday-to-sunday-jakarta)) |
| the body | one message per measure, shared by its four grains |
| a measure without a grain | is not offered at it — a metric that does not exist cannot be picked |
| more measures | follow the same shape: `metrics/orders/settlement/daily`, … |

---

## a-metric-id-is-a-name-not-a-route

> Owner, in chat (2026-10-26): *"ok"* — to the critique
> [a-metric-id-is-a-name-not-a-route](./rpc_provide_clarify.md#critique), *"the path is a name, the last segment is the
> key, an id is unique across every service?"*. As recommended.

**The verdict.** A `metric_id` is a **name** for people and the picker, never an address. Three rules:

```mermaid
flowchart LR
  id["metrics/orders/settlement/daily"] --> me["measure - orders/settlement"]
  id --> k["key - daily"]
  f["declared in settlement.proto"] --> s["owner - settlement service"]
  id -.->|"never read for the owner"| s
```

**The spec.**

| rule | |
| --- | --- |
| the path is a name, never a route | the provider finds a metric's service from the proto file that declares it — never from the path |
| the last segment is the key | `daily` · `weekly` · `monthly` · `yearly` · `summary` · a group (`shop`, `product`, …) — everything before it is the measure |
| the picker groups by measure | `orders/settlement` → daily · weekly · monthly · yearly · shop · summary |
| an id is unique across every service | checked at startup — two declarations of one id refuse to boot, as `ValidateDescriptors()` refuses a bad scope |
| the `metrics/` prefix | on every id, so an id is never mistaken for any other kind of string |

---

## a-sort-names-its-metric-and-field

> Owner (2026-10-26), in [rpc_provide.md](./rpc_provide.md) `## Proto Contracts.` — `MetricSort` became
> `{ metric_id, field, sort_type }`, and `SortOption.sort_key` became `field_sort_key`. To the contradiction
> [metric-key-means-three-things](#a-sort-names-its-metric-and-field). The sort as recommended;
> the sort key **kept**, against my *"the field's name is the key"*.

**The verdict.** A sort names **which metric** and **which field** — two metrics can both carry `order_count`, and the
sort must say whose. A sortable field declares its own `field_sort_key` in its option.

```mermaid
flowchart LR
  s["MetricSort - metrics/orders/shop, order_count, desc"] --> m["ShopOrderMetric"]
  m --> f["order_count - can_sort, field_sort_key order_count"]
  r["ShopReturnMetric - also has order_count"] -.->|"not this one - the metric_id says whose"| s
```

**The spec.**

| | |
| --- | --- |
| `MetricSort` | `string metric_id` · `string field` · `SortType sort_type` |
| `SortOption` | `bool can_sort` · `string field_sort_key` |
| what `MetricSort.field` carries | still open — [the-sort-field-has-two-names](#a-sort-field-is-its-proto-name) |

**Also in the same edit:** `DateRangeFilter` is now `string date_min` / `string date_max`. That is
[a-day-is-a-jakarta-date-string](#a-day-is-a-jakarta-date-string) under **your** field names — `date_min` / `date_max`
replace the `start_date` / `end_date` written there, and every rule of that entry holds for them.

---

## a-sort-field-is-its-proto-name

> Owner (2026-10-26), in chat — *"okey, i remove field_sort_key"* — and in [rpc_provide.md](./rpc_provide.md):
> `SortOption` is now `{ can_sort }` alone. To [the-sort-field-has-two-names](#a-sort-field-is-its-proto-name),
> after comparing the two. As recommended. Supersedes the `field_sort_key` row of
> [a-sort-names-its-metric-and-field](#a-sort-names-its-metric-and-field).

**The verdict.** A sortable field has **one** name — its proto name. `MetricSort.field` carries it (`"order_count"`),
and `SortOption` only says whether the field may be sorted. protoc already makes a field name unique within a message,
so nothing of ours has to.

```mermaid
flowchart LR
  f["order_count - can_sort true"] --> s["MetricSort.field - order_count"]
  s --> b["server - Fields().ByName, then can_sort"]
  g["frontend - ShopOrderMetricSchema.field.orderCount.name"] --> s
```

**The spec.**

| | |
| --- | --- |
| `SortOption` | `bool can_sort` — no key string |
| `MetricSort.field` | the field's proto name, snake_case: `"order_count"` |
| the server | `Fields().ByName(field)`; refused when the field is missing or not `can_sort` |
| the frontend | reads the name off the generated schema — never types it |
| renaming a sortable field | changes its sort key too — already a breaking change, since JSON clients read the same name |

---

## a-metric-page-has-no-total

> Owner, in chat (2026-10-26): *"returning total is expensive, so frontend just call next and next, and if data empty,
> its reach end of page. and its okay"* — to [the-page-is-on-the-response](#a-page-is-not-a-filter),
> *"the asked page on the request, `PageInfo` with the totals on the response?"*. Against my recommendation on the
> totals.

**The verdict.** `MetricSearch` returns **no total** — no page count, no item count. A total is a second aggregate over
the whole filter, run on every page turn. The screen asks for the next page until one comes back **empty**, and that is
the end. This is the pager the app already has: `GrowingPager` is *"a pager for lists that know only whether ANOTHER
page exists — no total"*.

```mermaid
sequenceDiagram
  participant ui as GrowingPager
  participant ord as MetricSearch
  ui->>ord: page 1
  ord-->>ui: 20 shops
  ui->>ord: page 2
  ord-->>ui: 20 shops
  ui->>ord: page 3
  ord-->>ui: none - the end
```

**The spec.**

| | |
| --- | --- |
| the request | carries the page asked for — `PaginationFilter { offset, limit }` on `MetricSearchRequest` |
| the response | the keys only — no total pages, no total items |
| the end | a page with no keys |
| the pager | `GrowingPager` ([every-list-pages-with-the-growing-pager](../../technical/frontend/context_decision.md#every-list-pages-with-the-growing-pager)) — never `Pagination`, which needs a total |
| ⚠ HARD RULE 9 | [CLAUDE.md](../../../CLAUDE.md) says a growing list *"returns a `warehouse.common.v1.PageInfo page_info`"*. A metric search does not — an exception, the owner's to write into the rule |
| the last full page | open — [the-last-page-is-an-empty-click](#a-page-says-whether-another-follows) |

---

## a-page-says-whether-another-follows

> Owner, in chat (2026-10-26): *"ok"* — to [the-last-page-is-an-empty-click](#a-page-says-whether-another-follows),
> *"a `bool has_next`, found by reading limit + 1 rows?"*. As recommended. Refines the end of
> [a-metric-page-has-no-total](#a-metric-page-has-no-total): the end is `has_next = false`, not an empty page.

**The verdict.** `MetricSearchResponse` carries `bool has_next`. The service reads **one row more** than the limit,
returns the limit, and `has_next` says whether the extra row existed. Still no total and no second query — and the
pager greys out **›** on the last real page instead of opening an empty one.

```mermaid
flowchart LR
  q["MetricSearch - limit 20"] --> r["the service reads 21"]
  r -->|"21 came back"| y["returns 20 - has_next true"]
  r -->|"20 or fewer"| n["returns them - has_next false"]
  n --> g["GrowingPager - the next arrow greys out"]
```

**The spec.**

| | |
| --- | --- |
| `MetricSearchResponse` | the keys · `bool has_next` |
| how it is found | `LIMIT limit + 1` on the same query — the extra row is never returned |
| the pager | `GrowingPager.hasNext` reads it directly |
| an empty page | only when the filter matches nothing at all — never as the end of a list |

---

## a-rate-ranks-only-above-its-minimum-sample

> Owner, in chat (2026-10-26): *"ok"* — to [a-rate-needs-a-minimum-sample](#a-rate-ranks-only-above-its-minimum-sample),
> *"declare a minimum on rate fields, named `rank_min_sample`?"*, after asking whether it is for performance (it is
> not — it is for the ranking to mean something). As recommended.

**The verdict.** A rate field declares the smallest sample it may be ranked on. Sorted by that rate, rows **at or
above** the minimum are ranked; rows below it **still show**, after the ranked ones, unranked. A rate from one unit is
luck, and a list that opens with it is not trusted.

```mermaid
flowchart LR
  s["sort - broken_rate desc - rank_min_sample 50"] --> r["ranked - Toko Y 40 of 800, 5%"]
  s --> u["then unranked - Toko X 1 of 1 - Toko Z 0 of 2"]
```

**The spec.**

```proto
message SortOption {
    bool  can_sort        = 1;
    int64 rank_min_sample = 2;   // a rate: rows with a smaller sample follow, unranked. 0 = no minimum
}

double broken_rate  [(metric_sort) = { can_sort: true, rank_min_sample: 50 }]
```

| | |
| --- | --- |
| what counts as the sample | the rate's own denominator — restocked units for a broken rate, orders for a cancel rate. The service knows it |
| a count or an amount | sets nothing — `0` is no minimum |
| rows below it | never dropped — they follow the ranked rows, in key order |
| the screen | reads the number off the descriptor — *"ranked among suppliers with ≥ 50 units"* — never a copy of its own |
| supplier's `rate_min_units` | becomes `rank_min_sample: 50` on `broken_rate` when supplier moves ([the-pattern-replaces-the-shipped-analytics](#the-pattern-replaces-the-shipped-analytics)) |
| performance | not its purpose — one more term in `ORDER BY` |

---

## the-key-breaks-every-tie

> Owner, in chat (2026-10-26): *"we default sort by desc"*, then — after *"why we add shop_id in order?"* was walked
> through — *"okey i accept it"*. To [ties-move-rows-between-pages](#the-key-breaks-every-tie).
> As recommended, with the direction the owner's: DESC.

**The verdict.** Every `MetricSearch` ends its `ORDER BY` with the row's **key, descending**. Rows that tie on the
sorted value — common in a report: most shops cancel nothing in a week — then still have exactly one place, on every
query. Page 2 continues exactly where page 1 stopped, and a refetch of unchanged data puts every row back where it was.
A sort with no direction given is DESC.

```mermaid
flowchart LR
  t["A 5 - B 0 - C 0 - D 0 - E 0"] --> o["ORDER BY order_count DESC, shop_id DESC"]
  o --> l["always A, E, D, C, B"]
  l --> p1["page 1 - A, E"]
  l --> p2["page 2 - D, C"]
  l --> p3["page 3 - B"]
```

**The spec.**

| | |
| --- | --- |
| the tie-breaker | the metric's key — `shop_id`, `product_id`, the day — always last in `ORDER BY` |
| its direction | always DESC, whatever the person picked for the sort |
| `SORT_TYPE_UNSPECIFIED` | reads as DESC |
| who writes it | every `MetricSearch` — a rule of the pattern, never a per-metric choice |
| what it does not fix | a row whose number changes between two page loads can still cross the page boundary — the data moved, not the order |
| the cost | one more column in `ORDER BY`, on a key that is already indexed |

---

## the-headline-is-the-sum-of-its-rows

> Owner, in chat (2026-10-26): *"ok"* — to the proposed row of
> [a-headline-is-its-own-summary-metric](#superseded-a-headline-is-its-own-summary-metric), *"must the headline always equal the
> sum of the rows?"*. As recommended. That row is no longer *proposed*: it is this entry.

**The verdict.** A summary metric is summed from the **same report table**, under the **same filters**, as its grouped
twin. The headline is then always exactly the sum of every row on every page. Something a total needs that no row has —
an order with no shop — becomes **its own row**, so the sum still closes.

```mermaid
flowchart LR
  t["shop_order_daily_reports"] --> g["ShopOrderMetric - SUM, GROUP BY shop_id"]
  t --> s["OrderSummaryMetric - SUM, no GROUP BY"]
  g --> r["rows - 50 + 30 + ... = 1.240"]
  s --> h["headline - 1.240"]
  n["orders with no shop"] -->|"its own row - no shop"| g
```

**The spec.**

| | |
| --- | --- |
| a summary metric's source | the report table its grouped twin reads — never a second table, never the live source rows |
| its filters | the same `supported_filters`, applied the same way |
| what it may add | only what can be summed from those rows — an average or a rate is computed from the same sums |
| a fact with no group | a row of its own (`no shop`, `no supplier`), never only in the total |
| the check | the summary's sum and the grouped metric's sum over every key are equal — a unit test of every pair |

🔄 *(2026-11-30, owner in revamp_dev's desktop chat: *"A"*, as recommended — to: A drop `gt: 0` from `IDList.ids` so a fact with no group is a key-0 row; B leave the no-shop ads out of the by-shop view; C a screen-only line = headline − rows)* **Key 0 is a group's own row for "none".** `analytic_base` `IDList.ids` accepts 0, so a fact with no group (an ads expense naming no shop, a *Konten · endorse* row) is a row of its own — in the rows and in the headline — not dropped from both; the screen labels key 0 per group (*Tanpa toko* for a shop). First applied: the Ads expense metric by shop ([an-expense-names-a-shop-only-for-ads](../financial_account/context_decision.md#an-expense-names-a-shop-only-for-ads)); ⚠ my spec — every other metric service keeps its answers as today (it may now receive 0 in a filter and treats it as "no such key", never as "all"). ⛔ Not built — backlog #178.

✅ **Built 2026-11-30** (backlog #178) — `analytic_base` `IDList.ids` lost `gt: 0` (max 200, unique kept; `analytic.proto` says so); only analytic_base's generated Go + TS were regenerated. **Ads expense by shop** (`expense_service/expense_v1`, `zeroIsARow` in `metric_search.go`): the ads naming no shop — an Iklan marketplace sent without one, every Konten · endorse — are one row keyed 0, ranked like any shop, filled by `MetricData` (key 0 = exactly those ads, never inside a real shop's row; a shop filter on a real shop leaves them out) and counted in the `rows_group` SHOP headline, so the headline is exactly the rows' sum; by Seller, Warehouse and Created by 0 stays no row and an asked 0 matches nothing. **Every other metric** keeps its answers: an asked 0 matches nothing and comes back all zero — `san_metric.IDsToFill` in inventory (Lost stock and the four stock metrics), selling's order metrics and supplier; settlement (`<> 0` in its SQL) and Finance (every key above 0) by construction. The Analytic screen labels a shop row keyed 0 with Biaya's *Tanpa toko* / *No shop* (`expenses.noShop`, `pages/analytic/format.ts` `keyLabel`); it offers no row-click filter, so no chip. Tests `metric_key_zero_test.go` in expense, financial_account, inventory, selling, settlement and supplier, `san_metric/keys_test.go`; stories `pages/analytic/expenseNoShop.stories.tsx`.

---

## the-report-lives-in-the-url

> Owner, in chat (2026-10-26): *"ok"* — to the proposed row of
> [compare-in-another-tab-for-now](#compare-in-another-tab-for-now), *"does the report keep its state in the URL?"*.
> As recommended. That row is no longer *proposed*: it is this entry.

**The verdict.** A report's state is its **URL**: the chosen metrics, the filters, the sort and the page. *Open in new
tab* then opens the same table, so comparing is changing one filter in the second tab. A refresh keeps the table, and a
link can be sent.

```mermaid
flowchart LR
  u["/reports/orders?m=...&date=2026-10-01..2026-10-31&shop=12&sort=...&page=2"] --> t1["tab 1 - October"]
  u -->|"open in new tab"| t2["tab 2 - the same table"]
  t2 -->|"change one filter"| t3["tab 2 - September"]
```

**The spec.**

| | |
| --- | --- |
| in the URL | the metric ids · every filter set · the sort (`metric_id`, field, direction) · the page |
| not in the URL | anything the access check decides — whoever opens a link sees only what their own role and team allow |
| a refresh | rebuilds the same table from the URL |
| a metric the URL names that no longer exists | dropped, and the filters it alone allowed go with it — as [a-new-metric-removes-the-filters-it-cannot-use](#a-new-metric-removes-the-filters-it-cannot-use) |
| a malformed value | ignored — the report opens without it, never an error page |
| the pager | `GrowingPager` opens at the URL's page, the trail starting there |

🔄 *(2026-12-01, owner: "A")* **A bare link opens the remembered report, else the team's default.** `/analytic` with no report in it — the menu's entry — opens the person's remembered report, else the team's default, and the link is rewritten to it ([analytic-opens-on-the-teams-default-report](#analytic-opens-on-the-teams-default-report), [the-last-report-is-remembered-on-the-device](#the-last-report-is-remembered-on-the-device)). A link carrying a report still opens exactly that report.

---

## a-removed-filter-is-announced

> Owner, in chat (2026-10-26): *"ok"* — to the proposed row of
> [a-new-metric-removes-the-filters-it-cannot-use](#a-new-metric-removes-the-filters-it-cannot-use), *"does the screen
> say when a metric removes a filter?"*. As recommended. That row is no longer *proposed*: it is this entry.

**The verdict.** When adding a metric removes a filter the person had **set**, an info toast says which filter and
why. A number that jumps on screen always comes with its reason.

```mermaid
flowchart LR
  a["Shop - Toko Melati - set"] -->|"add stock lost"| r["shop filter removed"]
  r --> t["toast - Shop filter removed - Stock lost cannot be filtered by shop"]
  n["no filter set"] -.->|"add stock lost"| q["nothing removed - no toast"]
```

**The spec.**

| | |
| --- | --- |
| when | a filter that had a value is removed because a metric was added |
| never | when nothing was removed — adding a metric is silent otherwise |
| the control | the app's `Toaster`, info tone, closes by itself |
| the copy | title *"Shop filter removed"* · description *"Stock lost cannot be filtered by shop."* — sentence case, as every toast |
| several at once | one toast naming every filter removed |
| undo | none — removing the metric does not restore the filter ([a-new-metric-removes-the-filters-it-cannot-use](#a-new-metric-removes-the-filters-it-cannot-use)) |

---

## one-sort-field-per-table

> Owner (2026-10-26), in [rpc_provide.md](./rpc_provide.md) `## Example Use Case In UI Why i Structured like above.`
> item 4: *"Its okay we only can sort one field (no multiple sort like Order Count + Profit)"*.

**The verdict.** A table is sorted by **one** field of **one** metric — `MetricSort` is a single message, never a list.
*Order Count, then Profit* is not offered. The key tie-breaker
([the-key-breaks-every-tie](#the-key-breaks-every-tie)) is not a second sort: the person never picks it and never sees it.

```mermaid
flowchart LR
  h["the person clicks Order Count"] --> s["MetricSort - metrics/orders/shop, order_count, desc"]
  s --> o["ORDER BY order_count DESC, shop_id DESC"]
  p["then clicks Profit"] -->|"replaces the sort"| s2["MetricSort - the settlement metric, profit, desc"]
```

**The spec.**

| | |
| --- | --- |
| `MetricSearchRequest.sort` | one `MetricSort` — not `repeated` |
| clicking a second column | replaces the sort, never adds to it |
| the service that ranks | the one owning the sorted field — Profit sorted means settlement ranks the shops ([the-rows-are-the-keys-step-one-sends](#the-rows-are-the-keys-step-one-sends)) |
| the tie-breaker | the key, always, unseen — not a sort the person chose |

---

## the-table-picks-one-group

> Owner (2026-10-27), in [rpc_provide.md](./rpc_provide.md) `## Proto Contracts.` — `enum GroupType` and
> `MetricOption.supported_group_by` — and in chat: *"i think it add supported_group_by is better"*; then *"yes
> greyed"* to [Q8](./rpc_provide_clarify.md#question), which asked it of a table grouped by Shop. Reverses my
> one-metric-per-grain.

**The verdict.** A metric is **one measure** — `OrderMetric`: count, total — and declares the groups it can be read
by. The **table** picks one group; every column is read by it, so every column shares the rows. *Daily*, *weekly*,
*shop*, *product* are all values of one `group_by`.

```mermaid
flowchart LR
  g["the table - Group by Shop"] --> o["metrics/orders - supported_group_by - shop, product, daily, weekly"]
  g --> s["metrics/settlement - supported_group_by - shop, daily"]
  o --> r["one row per shop"]
  s --> r
```

**The spec.**

| | |
| --- | --- |
| `GroupType` | `DAILY` · `WEEKLY` · `MONTHLY` · `YEARLY` · `PRODUCT` · `SHOP` · `SUPPLIER` — as the owner's doc |
| `MetricOption` | `supported_filters` · `required_filters` · `supported_group_by` · `metric_id` |
| the request | `GroupType group_by` on both `MetricSearchRequest` and `MetricDataRequest` — the service cannot rank or fill without it |
| a metric id | `metrics/orders` — the group is no longer in it. Supersedes the *last segment is the key* row of [a-metric-id-is-a-name-not-a-route](#a-metric-id-is-a-name-not-a-route); its other rules stand |
| one key per table | [a-metric-has-one-key](#a-metric-has-one-key) holds **per table**: one `group_by`, never shop × day |
| a grain | a `group_by` value — supersedes [superseded-one-metric-per-grain](#superseded-one-metric-per-grain). A week is still Monday–Sunday ([a-week-is-monday-to-sunday-jakarta](#a-week-is-monday-to-sunday-jakarta)) |
| the body's key | proposed, not decided: the body carries no key field (`metric_key` goes); two map wrappers per metric, by id and by day — [group-by-belongs-to-the-table](#the-key-lives-in-the-map) |

---

## a-metric-that-cannot-group-is-greyed

> Owner, in chat (2026-10-27): *"yes greyed"* — to [Q8](./rpc_provide_clarify.md#question), *"the table is grouped by
> Shop: is a metric that cannot group by shop hidden, greyed out with its reason, or offered and then the group
> changes?"*. As recommended.

**The verdict.** In the metric picker, a metric whose `supported_group_by` lacks the table's group is **shown,
greyed out, with the reason**. It cannot be picked. The group never changes because a column was added — the rows ARE
the group.

```mermaid
flowchart LR
  t["Group by Shop"] --> p["metric picker"]
  p --> o["Order - pickable"]
  p --> s["Settlement - pickable"]
  p --> i["Inventory - greyed - cannot be grouped by shop"]
  i -.->|"to reach it"| c["the person switches to Group by Product"]
```

**The spec.**

| | |
| --- | --- |
| shown | always — a greyed metric still tells the person it exists |
| the reason | *"Cannot be grouped by shop"* — the table's group, by name |
| picking it | impossible while the group is wrong |
| changing the group | removes the columns whose metric does not support the new group, announced like a removed filter ([a-removed-filter-is-announced](#a-removed-filter-is-announced)) — proposed, not decided |
| unlike a filter | a filter is removed to fit a new metric; a group never is |

---

## the-headline-is-the-metric-grouped-by-summary

> Owner (2026-10-27), in [rpc_provide.md](./rpc_provide.md) — `GROUP_TYPE_SUMMARY` added to `GroupType` — and in
> chat: *"i add GROUP_TYPE_SUMMARY check that"*. To [Q9](./rpc_provide_clarify.md#question), *"is the headline the same
> metric read with no group, instead of its own `OrderSummaryMetric`?"*. As recommended, under the owner's name
> `SUMMARY` for my `NONE`. Supersedes [superseded-a-headline-is-its-own-summary-metric](#superseded-a-headline-is-its-own-summary-metric).

**The verdict.** A headline is the **same metric** read with `group_by = GROUP_TYPE_SUMMARY`: one row for everything
the filters cover. There is no `OrderSummaryMetric`. One metric, one report table, one query shape — so
[the-headline-is-the-sum-of-its-rows](#the-headline-is-the-sum-of-its-rows) holds **by construction**.

```mermaid
flowchart LR
  m["metrics/orders"] -->|"group_by SHOP"| t["the table - Toko Maryam 12, Toko Baru Segu 10 ..."]
  m -->|"group_by SUMMARY"| h["the headline - Orders 1.240"]
  t -.->|"same metric, same table - always equal"| h
```

**The spec.**

| | |
| --- | --- |
| `GroupType` | `SUMMARY` · `DAILY` · `WEEKLY` · `MONTHLY` · `YEARLY` · `PRODUCT` · `SHOP` · `SUPPLIER` |
| how it is read | `MetricData` with `group_by = SUMMARY`, the table's filters, **no keys** — never a `MetricSearch` |
| its answer | one body message, not a map |
| `GROUP_TYPE_UNSPECIFIED` | refused — a request that forgets the field gets an error, never a silent total |
| which metrics have a headline | those listing `SUMMARY` in `supported_group_by` — proposed, not decided: every metric lists it, since anything that can be grouped can be summed |
| the shipped `total` fields | become `group_by = SUMMARY` when each service moves ([the-pattern-replaces-the-shipped-analytics](#the-pattern-replaces-the-shipped-analytics)) |
| [the-headline-is-the-sum-of-its-rows](#the-headline-is-the-sum-of-its-rows) | still the rule; its *"a unit test of every pair"* now tests one metric read two ways |

---

## the-key-lives-in-the-map

> Owner, in chat (2026-10-27): *"yes"*, then *"yes"* to the confirmation — to the critique
> [group-by-belongs-to-the-table](./rpc_provide_clarify.md#critique), *"three typed cases per metric, or one
> string-keyed map?"*. As recommended: three typed cases.

**The verdict.** A metric's body carries **no key** — one `OrderMetric` is read by shop, by day or as a summary, so the
key cannot live inside it. The key lives in the **map** that holds the bodies. Each metric has three `oneof` cases in
`MetricData`: by id, by day, and the summary body. The `metric_key` field option is removed.

```mermaid
flowchart LR
  b["OrderMetric - order_count, order_total - no key"] --> i["OrderMetricByID - map uint64 to OrderMetric - SHOP, PRODUCT, SUPPLIER"]
  b --> d["OrderMetricByDay - map string to OrderMetric - DAILY to YEARLY"]
  b --> s["order_summary - one OrderMetric - SUMMARY"]
```

**The spec.**

```proto
message OrderMetric {                                   // the body — no key field
    int64  order_count = 1 [(metric_sort) = { can_sort: true }];
    double order_total = 2 [(metric_sort) = { can_sort: true }];
}
message OrderMetricByID  { map<uint64, OrderMetric> items = 1; }   // SHOP · PRODUCT · SUPPLIER
message OrderMetricByDay { map<string, OrderMetric> items = 1; }   // DAILY · WEEKLY · MONTHLY · YEARLY — "2026-10-01"

message MetricData {
    oneof m {
        OrderMetricByID  order_by_id   = 1;
        OrderMetricByDay order_by_day  = 2;
        OrderMetric      order_summary = 3;             // SUMMARY
        // … the same three for every metric the service owns
    }
}
```

| | |
| --- | --- |
| `metric_key` field option | removed — nothing left to mark |
| why two map wrappers | a proto `map` cannot sit directly in a `oneof` |
| why not one string-keyed map | ids would travel as text, and every reader would parse them back |
| a group's case | `SHOP` / `PRODUCT` / `SUPPLIER` → `_by_id`; `DAILY` … `YEARLY` → `_by_day`; `SUMMARY` → `_summary` |
| the keys sent | follow the same split — an id list or a day list, none for `SUMMARY` |

---

## the-group-enum-grows-with-the-reports

> Owner (2026-10-27), in [rpc_provide.md](./rpc_provide.md) — `GROUP_TYPE_TEAM` and `GROUP_TYPE_USER` added to
> `GroupType` — and in chat: *"check again in proto contract"*. To [Q10](./rpc_provide_clarify.md#question), *"does
> `GroupType` grow with the groups the reports need — `TEAM` and `USER` now, financial account's when it moves?"*. As
> recommended.

**The verdict.** `GroupType` is one shared enum that **grows** with the groups the reports need, like `FilterType`.
`TEAM` and `USER` join now — your `## General.` lists them, and settlement groups by both. Financial account's
`ACCOUNT`, `PROVIDER` and `CHANGE_TYPE` join the day it moves. Every group keys by a number, so `IDList` carries them
all — a change type by its enum value.

```mermaid
flowchart LR
  e["GroupType"] --> now["now - SUMMARY, DAILY ... YEARLY, PRODUCT, SHOP, SUPPLIER, TEAM, USER"]
  e -.->|"when financial account moves"| later["ACCOUNT, PROVIDER, CHANGE_TYPE"]
  now --> s["settlement can move - team, shop, user"]
```

**The spec.**

| | |
| --- | --- |
| `GroupType` now | `SUMMARY` · `DAILY` · `WEEKLY` · `MONTHLY` · `YEARLY` · `PRODUCT` · `SHOP` · `SUPPLIER` · `TEAM` · `USER` |
| a new group | added to `analytic_base` in the change that first needs it — never a service-local group enum |
| the key | a number in `IDList` for every non-time group — an id, or an enum value |
| `TEAM` across teams | only for a caller scoped to the **root** team; any other scope yields its own team alone — carried over from settlement's shipped rule |
| `USER` | the user the fact is booked to — each metric's doc says which user that is |

✅ Built 2026-11-05 — `GROUP_TYPE_ACCOUNT`, `GROUP_TYPE_PROVIDER`, `GROUP_TYPE_CHANGE_TYPE` (12–14) joined `analytic_base` with the Finance metrics.

---

## every-metric-has-a-summary

> Owner, in chat (2026-10-27): *"okay, go ahead"* — to proposal **c** in [rpc_provide_clarify.md](./rpc_provide_clarify.md#question),
> *"every metric lists `SUMMARY`, checked at startup?"*. As recommended. The proposed row of
> [the-headline-is-the-metric-grouped-by-summary](#the-headline-is-the-metric-grouped-by-summary) is no longer
> *proposed*: it is this entry.

**The verdict.** Every metric lists `GROUP_TYPE_SUMMARY` in `supported_group_by`, so every table can show a headline.
The server **refuses to start** on a metric without it. A rate is never summed — its summary is computed from the same
sums its rows use.

```mermaid
flowchart LR
  m["a metric's supported_group_by"] --> c{"lists SUMMARY"}
  c -->|"yes"| ok["boots - every table has a headline"]
  c -->|"no"| no["refuses to start - names the metric"]
```

**The spec.**

| | |
| --- | --- |
| `supported_group_by` | always contains `GROUP_TYPE_SUMMARY` |
| the check | at startup, beside the `metric_id` uniqueness check ([a-metric-id-is-a-name-not-a-route](#a-metric-id-is-a-name-not-a-route)) |
| a count or an amount | its summary is the sum over every row the filters cover |
| a rate | computed from the summed parts — total broken ÷ total units — never the average of the rows' rates |

---

## screen-details-wait-for-the-screen

> Owner, in chat (2026-10-27): *"okay, go ahead"* — to *"defer a, b and d to the screen pass"*. As recommended.

**The verdict.** Three proposals are display behaviour, not contract, and are decided **with the screen in front of
the owner** — in Storybook, at the screen pass — not from text. ⏸ Deferred, not dropped: the screen pass builds a story
for each, so the choice is made by clicking, not imagining.

```mermaid
flowchart LR
  p["a, b, d - display only"] --> s["screen pass - Storybook"]
  s --> st["a story per case - with and without"]
  st --> d["the owner decides by clicking"]
```

**The spec.**

| | deferred | the stories the screen pass builds |
| --- | --- | --- |
| a | a line above the table — *"Rows: shops with orders"* — when the sort moves to another service's field | sorted by Order Count · sorted by Profit · sorted by Profit with the line |
| b | changing the group removes the columns that cannot follow, with a toast | Group by Shop with Inventory greyed · switch to Product |
| d | a chart with one line per shop is capped at 5 lines | the top shops' daily chart at 3, 5 and 10 lines |
| the contract | unchanged either way — nothing here touches the proto | |

---

## the-analytic-screen-is-accepted

> Owner, in chat (2026-10-27): *"Accept all as recommended"* — to *"accept (with a, b, d as recommended), or tell me
> what's wrong with the screen?"*. It is the lifecycle's design_accept
> ([design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)).

**The verdict.** The Storybook prototype is the design: `Pages/Analytic/Composer` as it stands on branch
`backup/inventory` on 2026-10-27, on the contract decided above. The three deferred screen details
([screen-details-wait-for-the-screen](#screen-details-wait-for-the-screen)) close with it, each as recommended:
[the-rows-line-says-what-the-rows-are](#the-rows-line-says-what-the-rows-are),
[a-group-change-drops-the-columns-that-cannot-follow](#a-group-change-drops-the-columns-that-cannot-follow),
[the-chart-waits-for-a-chart-component](#the-chart-waits-for-a-chart-component).

```mermaid
flowchart LR
  P["prototype - Pages/Analytic/Composer"] -->|"design_accept, 2026-10-27"| B["backend analysis"]
  B --> O["proto analytic_base/v1 and the startup checks"]
  O --> S["supplier first - then settlement, then financial account"]
  S --> R["route and menu entry - with the first real metric"]
```

**The spec.**

| | |
| --- | --- |
| accepted | `frontend/src/pages/analytic/`, `frontend/src/features/analytic/`, and the contract in this file |
| not accepted, still open | the category order in Add Metric — see [rpc_provide_clarify.md](./rpc_provide_clarify.md#question) |
| the pending marks | `figures`, `catalogue`, `pickers` — each is removed by the backend step that serves it for real |
| a contract change after this | a new pass through the screen, not a quiet edit |
| next | backend analysis, in the order of [the-pattern-replaces-the-shipped-analytics](#the-pattern-replaces-the-shipped-analytics) |
| ✅ route and menu built *(2026-10-29)* | with the first served metrics, the five order metrics: `/analytic` routed, and an **Analytic** entry in Operations after the team's orders (after Inventory for root and admin), for every member — ⚠ the placement is my reading, not asked. The `figures` and `catalogue` marks stay for the metrics still on samples; `pickers` now covers product and supplier only |

---

## the-rows-line-says-what-the-rows-are

> Owner, in chat (2026-10-27): *"Accept all as recommended"* — to deferred detail **a**. As recommended.

**The verdict.** Whenever a figure ranks the rows, a muted line above the table says what the rows are —
*"Rows: shops with orders in this period"*. Sorting by Profit hands the ranking to settlement, so a shop with orders and
no settlement leaves the table; without the line that reads as a shop lost.

```mermaid
flowchart LR
  s1["sort by Order Count"] --> l1["Rows: shops with orders in this period"]
  s2["sort by Profit"] --> l2["Rows: shops with settlement in this period"]
  s3["a time group sorted by period"] --> l3["no line - the rows are the days"]
```

**The spec.**

| | |
| --- | --- |
| shown | whenever the rows are ranked by a metric's field — the metric named is the one whose service ranks |
| not shown | the rows sorted by their key — a time group by its period, where the provider lists the days itself and no service ranks |
| built | `AnalyticPage` — the `rowsLine` prop is gone; story `SortedByProfit` pins both texts |

---

## a-group-change-drops-the-columns-that-cannot-follow

> Owner, in chat (2026-10-27): *"Accept all as recommended"* — to deferred detail **b**. As recommended.

**The verdict.** Changing the table's group removes every metric that cannot be grouped by the new one, and an info
toast names what went and why. The rows ARE the group, so the metrics give way, never the group — the same rule as a
filter an added metric cannot use ([a-new-metric-removes-the-filters-it-cannot-use](#a-new-metric-removes-the-filters-it-cannot-use),
[a-removed-filter-is-announced](#a-removed-filter-is-announced)).

```mermaid
flowchart LR
  g["group Product - Orders, Stock lost"] -->|"switch to Shop"| c{"each metric lists SHOP"}
  c -->|"Orders - yes"| k["kept"]
  c -->|"Stock lost - no"| d["removed"]
  d --> t["toast - Stock lost removed, cannot be grouped by shops"]
```

**The spec.**

| | |
| --- | --- |
| removed | every chosen metric whose `supported_group_by` lacks the new group |
| the sort | kept if its metric survives; otherwise it falls back to the group's default |
| the toast | `info`, the removed metrics named, the reason the new group |
| built | `AnalyticPage.setGroup`; stories `InventoryGreyedByShop`, `SwitchGroupToProduct` |

---

## the-chart-waits-for-a-chart-component

> Owner, in chat (2026-10-27): *"Accept all as recommended"* — to deferred detail **d**. As recommended.

**The verdict.** The screen is accepted **without** a chart. A chart is its own pass, and it starts with a chart
component in the design system (`components/`), which the app does not have. The 5-line cap is decided there, with the
chart on screen. Nothing in the contract changes either way.

```mermaid
flowchart LR
  a["screen accepted - no chart"] --> c["chart pass - a chart component in components/"]
  c --> st["stories at 3, 5 and 10 lines"]
  st --> cap["the owner decides the cap"]
```

**The spec.**

| | |
| --- | --- |
| now | no chart on `Pages/Analytic/Composer`; the table and the headline carry the report |
| the chart pass | a chart component with its story first, then the per-shop daily chart, then the cap |
| the contract | unchanged — a chart reads the same `MetricData` the table does |

---

## order-opens-the-metric-picker-for-now

> Owner, in chat (2026-10-27): *"for q 11 for now yes"* — to [Q11](./rpc_provide_clarify.md#question), *"keep Order
> first, or your doc's order?"*. As recommended, and marked *for now* by the owner.

**The verdict.** For now, Add Metric lists its categories *Order, Settlement, Inventory, Ads, Expense*, and opens on
**Order** — the figure every team reads daily. Your §How Metric Selected lists them *Expense* first; that list names
the categories, and the picker's order is this entry. *For now*: revisit when real metrics arrive and it is clear which
category people open most.

```mermaid
flowchart LR
  a["Add Metric"] --> o["opens on Order"]
  o --> l["Order · Settlement · Inventory · Ads · Expense"]
```

**The spec.**

| | |
| --- | --- |
| the order | `METRIC_CATEGORIES` in `frontend/src/features/analytic/catalogue.ts` — unchanged |
| opens on | the first category, Order |
| revisit | when real metrics are wired, by which category is opened most |

---

## a-filter-names-one-id-and-shares-its-types-number

> Owner, in chat (2026-10-27): *"Continue"* — to *"are you OK with the two filter details, and shall I go on to
> supplier?"*, after backend step 1 filled in what the doc left open. As recommended.

**The verdict.** Each filter carries **one** id, because the accepted screen narrows by one shop, one product, one
supplier. Each `FilterItem` case is numbered as its `FilterType`, so a filter maps to its type with no table.

```mermaid
flowchart LR
  t["FILTER_TYPE_SHOP = 5"] --- c["FilterItem.shop_filter = 5"]
  c --> s["ShopFilter - shop_id, one id"]
```

**The spec.**

| | |
| --- | --- |
| the filters | `DateRangeFilter{date_min, date_max}`, `KeywordFilter{keyword}`, `ProductFilter{product_id}`, `TeamFilter{team_id}`, `ShopFilter{shop_id}`, `SupplierFilter{supplier_id}` |
| the numbering | `FilterItem` case N is `FilterType` N — date range 1 … supplier 6; a new type takes the next number in both |
| limits | a page 1–200, a key list at most 200, a keyword 1–100 characters |
| multi-select later | a new `repeated` field beside the single id — the single id is never reused |
| where | [proto/warehouse/analytic_base/v1/analytic.proto](../../../proto/warehouse/analytic_base/v1/analytic.proto) |

---

## the-generic-keyword-is-removed

> Owner (2026-10-27), in [rpc_provide.md](./rpc_provide.md) — `FILTER_TYPE_KEYWORD` removed from `FilterType` — and in
> chat: *"i remove FILTER_TYPE_KEYWORD"*. To [what-a-keyword-matches](./rpc_provide_clarify.md#question), *"a keyword
> names its dimension (A), matches the rows (B), or no keyword (C)?"* — C, against my A.

**The verdict.** No filter type is a bare keyword. A filter means one thing in every column; a keyword meant whatever
each metric chose, so two columns of one row could be narrowed by different things behind one box.

```mermaid
flowchart LR
  k["FILTER_TYPE_KEYWORD"] -->|"removed"| f["FilterType - date range, product, team, shop, supplier"]
  f --> one["one filter, one meaning in every column"]
```

**The spec.**

| | |
| --- | --- |
| `FilterType` | `UNSPECIFIED` · `DATE_RANGE` · `PRODUCT` · `TEAM` · `SHOP` · `SUPPLIER` |
| the number 2 | reserved in `FilterType` and in `FilterItem`, so case N stays `FilterType` N ([a-filter-names-one-id-and-shares-its-types-number](#a-filter-names-one-id-and-shares-its-types-number)) |
| the code it removes | `KeywordFilter` in `analytic_base`; `FILTER_TYPE_KEYWORD` on `metrics/suppliers`, its keyword join and their tests |
| ⚠ still open | the Supplier Report's search is sent as that keyword — [the-supplier-search-loses-its-filter](#the-supplier-report-keeps-its-search). The code waits for it |

✅ **Built 2026-10-30** (verified in code 2026-11-05) — the Supplier Report's search is back as a typed `FILTER_TYPE_SUPPLIER_KEYWORD` (`analytic_base/v1/analytic.proto` 9, `supplier_analytic.proto`), per [the-supplier-report-keeps-its-search](#the-supplier-report-keeps-its-search).

---

## superseded-the-supplier-report-drops-its-search

⛔ **Superseded 2026-10-30** by [the-supplier-report-keeps-its-search](#the-supplier-report-keeps-its-search): the search is back, as its own typed filter.

> Owner, in chat (2026-10-28): *"b"* — to [the-supplier-search-loses-its-filter](./rpc_provide_clarify.md#question),
> *"keep the Supplier Report's search as `FILTER_TYPE_SUPPLIER_KEYWORD` (A), or let the search go (B)?"* — B, against
> my A.

**The verdict.** The Supplier Report has no search. It ranks every supplier in the window, narrowed only by whose
restocks; one supplier's figures are its Statistics tab, a click from its row. Supersedes
[the-supplier-report-searches-like-discover](../supplier/context_decision.md#superseded-the-supplier-report-searches-like-discover).

```mermaid
flowchart LR
  r["Supplier Report"] --> f["the window, whose restocks"]
  f --> k["the ranking and the headline - every supplier"]
  k -->|"a row"| s["that supplier's Statistics tab"]
```

**The spec.**

| | |
| --- | --- |
| `metrics/suppliers` filters | `DATE_RANGE` (required) · `TEAM` · `SUPPLIER` |
| the headline | every supplier in the window, or one team's restocks — no longer *"what the search found"* |
| a one-supplier picker | not added — a ranking narrowed to one supplier is one row, which the Statistics tab already shows. ⚠ My reading of B, not asked |
| removed | the search box and its two texts, the story `TheSearchNarrowsTheRankingAndTheHeadline`, the keyword join in `metric_shared.go` and its tests |
| kept | `SupplierList`'s `q` — Discover's search is its own request field, not this filter |

---

## the-filters-gain-warehouse-and-user

> Owner, in chat (2026-10-28): *"continue"* — to [the-tree-names-filters-the-enum-lacks](./rpc_provide_clarify.md#question), *"add
> `FILTER_TYPE_WAREHOUSE` (its own type, not `TEAM`) and `FILTER_TYPE_USER` — should I go with that?"*. Read as yes;
> as recommended.

**The verdict.** `FilterType` gains `WAREHOUSE` and `USER`, each one id. A warehouse is a team in this system, but a
warehouse fee has **both** a selling team and a warehouse, so `TEAM` cannot carry both.

```mermaid
flowchart LR
  fee["a warehouse fee"] --> t["TEAM - whose figures"]
  fee --> w["WAREHOUSE - the warehouse team it happened in"]
  fee --> u["USER - who it is booked to"]
```

**The spec.**

| | |
| --- | --- |
| `FilterType` | + `FILTER_TYPE_WAREHOUSE = 7` · `FILTER_TYPE_USER = 8` |
| `FilterItem` | `WarehouseFilter{warehouse_id}` = 7 · `UserFilter{user_id}` = 8 — one id each, the case number its type's ([a-filter-names-one-id-and-shares-its-types-number](#a-filter-names-one-id-and-shares-its-types-number)) |
| `TEAM` and `WAREHOUSE` | both team ids, two roles: `TEAM` stays whose figures they are, `WAREHOUSE` is the warehouse team the fact happened in. A metric with both roles lists both |
| `USER` | the user the fact is booked to — each metric's doc says which, as for `GROUP_TYPE_USER` ([the-group-enum-grows-with-the-reports](#the-group-enum-grows-with-the-reports)) |
| when | added to `analytic_base` with the first metric that lists one (Warehouse Fee or Order Created), not before, the same as a group |
| your doc | `FilterType` gains the two lines — yours to write |

---

## a-field-declares-its-stat-type

> Owner (2026-10-28), in [rpc_provide.md](./rpc_provide.md) — `enum FieldStatType` and a `field_stat_type` field option
> beside `metric_sort`.

**The verdict.** A metric's number field says what kind of number it is (a quantity, a currency amount or a ratio), on
the field itself, read by reflection like `metric_sort`.

```mermaid
flowchart LR
  f["a metric's number field"] --> q["QTY - order_count, transaction_count"]
  f --> c["CURRENCY - order_total, amount"]
  f --> r["RATIO - broken_rate"]
```

**The spec.**

```proto
enum FieldStatType {
  FIELD_STAT_TYPE_UNSPECIFIED = 0;
  FIELD_STAT_TYPE_RATIO = 1;
  FIELD_STAT_TYPE_QTY = 2;
  FIELD_STAT_TYPE_CURRENCY = 3;
}

extend google.protobuf.FieldOptions {
  SortOption    metric_sort     = 50003;
  FieldStatType field_stat_type = 50004;   // 50002 is role_base's use_scope
}
```

| | |
| --- | --- |
| replaces | the screen's own `kind: "count" \| "money"` in `features/analytic/catalogue.ts` — that copy goes when the provider reads the descriptor |
| open | whether every field must carry it, and what checks it — [a-stat-type-is-checked-at-startup](#every-number-field-carries-a-stat-type) |

---

## the-graph-draws-the-table

> Owner (2026-10-28), in [rpc_provide.md](./rpc_provide.md) §Analytic UI — *"graph is separate by `FieldStatType`"* — and
> in chat: *"for graph is line chart. x is the value metric, and y is grouped things. and same field type is one graph
> with column is the legend"*. To [what-the-graph-draws](./rpc_provide_clarify.md#question), *"does the graph draw the
> table (A), or is it composed on its own (B)?"*, that is A, as recommended. On which way it is drawn, *"A"*: the group
> along the bottom, against the literal reading of *"x is the value"*.

**The verdict.** The graph is the table drawn as **line charts**: the table's group along the bottom, the value up the
side, **one graph per `FieldStatType`** among the chosen fields, and each of the table's columns a line, named in the
legend. Two metrics' money fields share one graph, and that shared graph is where they get compared.

```mermaid
flowchart LR
  t["the table - group Daily - Orders and Settlement chosen"] --> f["its columns"]
  f -->|"CURRENCY"| c["graph - Order Total, Settlement Amount"]
  f -->|"QTY"| q["graph - Order Count"]
  f -->|"RATIO - none chosen"| n["no graph"]
  c --> l["a line per column - the days along the bottom, Rp up the side"]
```

**The spec.**

| | |
| --- | --- |
| the kind | a line chart, for every group. ⚠ Against my bars for a shop or product group (a line there joins shops with nothing between them, so its slope only shows the sort order). Raised twice, answered with *"line chart"* |
| along the bottom | the table's keys, in the table's order: the days of a time group, or the current page's rows for an id group |
| up the side | the value, formatted by the graph's `FieldStatType` (*Rp*, a count, a %) |
| a graph | one per `FieldStatType` among the chosen fields, so at most three, in column order |
| a line | one per column, named in the legend as the column is |
| the calls, the state | none of its own: it draws the `MetricData` the table already holds, from the same URL ([the-report-lives-in-the-url](#the-report-lives-in-the-url)). ⚠ My reading of A, not asked |
| `SUMMARY` | no graph, because the headline already shows it. ⚠ My reading of A, not asked |
| not this graph | one line per shop over the days ([a-metric-has-one-key](#a-metric-has-one-key)), a line per key rather than per column. It is a different chart |
| when | the chart pass ([the-chart-waits-for-a-chart-component](#the-chart-waits-for-a-chart-component)), which still starts with a chart component. The cap on lines per graph is decided there |
| depends on | every number field carrying its stat type, since a field without one has no graph to go into ([a-stat-type-is-checked-at-startup](#every-number-field-carries-a-stat-type)) |

---

## the-table-and-the-graph-are-tabs

> Owner, in chat (2026-10-28): *"make tab table and graph. so its not one view"*, on seeing the graph built above the
> table.

**The verdict.** The report shows **one view at a time**: a **Table** tab and a **Graph** tab under the headline. The
graph is still the table drawn ([the-graph-draws-the-table](#the-graph-draws-the-table)). It just has its own tab now
instead of sitting above the table.

```mermaid
flowchart LR
  h["the headline - every figure, group SUMMARY"] --> t{"the tab"}
  t -->|"Table - the default"| tb["the rows line, the table, the pager"]
  t -->|"Graph"| gr["the rows line, a graph per stat type, the pager"]
```

**The spec.**

| | |
| --- | --- |
| the tabs | **Table** · **Graph**, each with its icon, the chosen one in rose ([a-selected-tab-is-in-the-main-tone](../../technical/frontend/context_decision.md#a-selected-tab-is-in-the-main-tone)) |
| the default | Table. ⚠ My reading, not asked |
| in the URL | `v=graph`, so a link or a refresh opens the same view ([the-report-lives-in-the-url](#the-report-lives-in-the-url)); Table is the default and is left out. ⚠ My reading, not asked |
| above both | the group, the metrics, the filters and the headline: they define the report, whichever way it is drawn |
| on both | the rows line and the pager, because the graph draws the table's current page. ⚠ My reading, not asked |
| switching | keeps the page, the sort and the filters, and only changes how the rows are drawn |
| no rows | the same *nothing in this period* line on both tabs |

---

## superseded-the-team-group-covers-warehouses

> ⛔ **Superseded 2026-10-29** by [the-warehouse-is-its-own-group](#the-warehouse-is-its-own-group): the order metrics
> showed that one team group cannot serve a reader who needs both sides. Kept as the record of what was decided before.

> Owner, in chat (2026-10-28): *"no group team is enough"*, to
> [a-report-can-group-by-warehouse](./rpc_provide_clarify.md#question), *"should `GroupType` gain
> `GROUP_TYPE_WAREHOUSE = 11`?"*. Against my yes.

**The verdict.** `GroupType` gets no warehouse group. A warehouse is a team in this system, so a report that puts
warehouses side by side groups by `GROUP_TYPE_TEAM`.

```mermaid
flowchart LR
  q["a row per warehouse"] --> t["GROUP_TYPE_TEAM - a warehouse is a team"]
  t -.->|"not added"| w["GROUP_TYPE_WAREHOUSE"]
```

**The spec.**

| | |
| --- | --- |
| `GroupType` | unchanged: `TEAM` = 9 and `USER` = 10 are the last |
| comparing warehouses | group by `TEAM` |
| a fact with two teams | ⚠ My reading, not asked: a warehouse fee has a selling team and a warehouse team. The caller's scope already says whose figures they are, so `TEAM` groups by the other team, which for a seller is the warehouse. Each metric's doc says which team, as it already does for `USER` |
| the filter | unchanged: `FILTER_TYPE_WAREHOUSE` stays its own type ([the-filters-gain-warehouse-and-user](#the-filters-gain-warehouse-and-user)). The tension between the two is in the clarify's Contradiction section |

---

## every-number-field-carries-a-stat-type

> Owner, in chat (2026-10-29): *"yes"* — to [a-stat-type-is-checked-at-startup](./rpc_provide_clarify.md#critique),
> *"every metric number field must carry `field_stat_type`: required at startup, `rank_min_sample` only on a `RATIO`,
> display only. If you agree, I'll add the option and the check."*. As recommended.

**The verdict.** Every number field of a metric carries a `field_stat_type` that is not `UNSPECIFIED`, and the server
refuses to start without it. Two readers depend on it, the cell's format and the graph a column is drawn in
([the-graph-draws-the-table](#the-graph-draws-the-table)), and neither may guess. A minimum sample belongs to a ratio
only.

```mermaid
flowchart LR
  f["a metric's number field"] --> c{"field_stat_type"}
  c -->|"missing or UNSPECIFIED"| x["the server refuses to start"]
  c -->|"QTY, CURRENCY or RATIO"| ok["the cell's format and its graph"]
  ok --> r["rank_min_sample - only on a RATIO"]
```

**The spec.**

| | |
| --- | --- |
| the option | `FieldStatType field_stat_type = 50004` on `FieldOptions`, in `analytic_base` ([a-field-declares-its-stat-type](#a-field-declares-its-stat-type)) |
| refused at startup | by `san_metric.ValidateDescriptors`: a metric's single-number field without one · `rank_min_sample` above 0 on a field that is not `RATIO` · a stat type on a field that is not a single number · either option on a message that is not a metric |
| read by | the screen: the cell's format, and which graph the column goes in. Until the provider reads the descriptor, the sample catalogue's `kind` stands in for it |
| never | a rule for summing — a total is the service's `SUMMARY` ([the-headline-is-the-metric-grouped-by-summary](#the-headline-is-the-metric-grouped-by-summary)) |
| `metrics/suppliers` | the three counts `QTY`, the three valuations `CURRENCY`, `broken_rate` `RATIO` |

---

## a-time-graph-runs-oldest-first

> Owner, in chat (2026-10-29): *"yes"* — to [a-time-graph-runs-oldest-first](./rpc_provide_clarify.md#critique), *"draw a
> time graph oldest first, whatever the table's sort, and keep the table's ranking for a shop or product graph?"*. As
> recommended.

**The verdict.** A graph over a time group always runs **oldest first**, left to right, whatever the table's sort. A
graph over an id group keeps the table's order, which is its ranking. This amends *"in the table's order"* in
[the-graph-draws-the-table](#the-graph-draws-the-table) for time: a week the table lists newest first would otherwise
be drawn right to left, and a rising week would read as a falling one.

```mermaid
flowchart LR
  t["table - Daily, newest first - 7 Oct down to 1 Oct"] --> g["the graph - 1 Oct to 7 Oct"]
  s["table - Shop, ranked by Order Count"] --> h["the graph - the same ranking"]
```

**The spec.**

| | |
| --- | --- |
| a time group | the page's periods drawn oldest first, whether the table sorts by period or ranks by a figure |
| an id group | the page's rows in the table's order |
| the page | unchanged: the graph draws the table's current page ([the-table-and-the-graph-are-tabs](#the-table-and-the-graph-are-tabs)) |
| built | `ReportGraphs` in `pages/analytic/components/`; story `ByDayGraphRunsOldestFirst` |

---

## superseded-a-team-group-is-named-by-the-team-it-means

> ⛔ **Superseded 2026-10-29** by [the-warehouse-is-its-own-group](#the-warehouse-is-its-own-group): with a warehouse
> group, `TEAM` means one team on every metric, so no group is named by its reader. Kept as the record of what was decided
> before.

> Owner, in chat (2026-10-29): *"yes"* — to [the-team-group-and-the-warehouse-filter-name-one-thing-twice](./rpc_provide_clarify.md#contradiction),
> *"no contract change: each metric that involves two teams says in its doc which one its `TEAM` group means, and the
> screen labels the group by that meaning — *Warehouse*, not *Team*?"*. As recommended.

**The verdict.** `GROUP_TYPE_TEAM` stays the one team group ([superseded-the-team-group-covers-warehouses](#superseded-the-team-group-covers-warehouses)),
and `FILTER_TYPE_WAREHOUSE` stays its own filter ([the-filters-gain-warehouse-and-user](#the-filters-gain-warehouse-and-user)).
A metric whose fact involves two teams says in its doc which team its `TEAM` group splits by, and the screen names
the group by that team's role, so a seller reading warehouse fees picks *Warehouse*, never a *Team* that means the same
thing as the filter beside it.

```mermaid
flowchart LR
  fee["a warehouse fee - a selling team and a warehouse"] --> doc["its doc - TEAM is the warehouse"]
  doc --> g["the group select - Warehouse"]
  fee --> f["the filter - Warehouse, FILTER_TYPE_WAREHOUSE"]
  g -.->|"one name for one thing"| f
```

**The spec.**

| | |
| --- | --- |
| the contract | unchanged |
| a metric with two teams | its doc says which team `TEAM` groups by: Warehouse Fee, the warehouse |
| a metric with one team | `TEAM` is that team, and the group is called *Team* |
| the screen | names the group by the role. ⚠ Where the screen reads that role from (the doc alone, or an option on the metric) is decided with the first two-team metric, Warehouse Fee. Nothing is built before it |
| ⚠ a table of two metrics whose `TEAM` means different teams | the rows would be different teams under one heading. My reading, not asked: the picker greys the second, as it greys a metric that cannot follow the group ([a-metric-that-cannot-group-is-greyed](#a-metric-that-cannot-group-is-greyed)). Decided with that first metric too |

---

## the-picker-follows-the-metric-tree

> Owner, in chat (2026-10-29): *"yes"* — to [ads-moved-under-expense](./rpc_provide_clarify.md#contradiction), *"the picker
> follows your tree, with four categories and Ads Expense inside Expense?"*. As recommended.

**The verdict.** Add Metric's categories are your §Metric That Exist in Analytic: **Order, Settlement, Inventory,
Expense**, with **Ads Expense** inside Expense. There is no Ads category. It still opens on Order, the order this file
set for now ([order-opens-the-metric-picker-for-now](#order-opens-the-metric-picker-for-now)), with Ads gone from it.

```mermaid
flowchart LR
  p["Add Metric"] --> o["Order"]
  p --> s["Settlement"]
  p --> i["Inventory"]
  p --> e["Expense"]
  e --> w["Warehouse Fee"]
  e --> a["Ads Expense"]
```

**The spec.**

| | |
| --- | --- |
| the categories | `METRIC_CATEGORIES` in `frontend/src/features/analytic/catalogue.ts`: order, settlement, inventory, expense |
| Ads Expense | the sample `metrics/ads`, now in Expense and named as the tree names it |
| a new category | added when your tree gains one, never by the screen alone |
| pinned | story `AddMetricDrillsIntoACategory`: there is no Ads category, and Ads Expense is ticked from Expense |

---

## the-warehouse-is-its-own-group

> Owner (2026-10-29), in [rpc_provide.md](./rpc_provide.md) `enum GroupType` — gained `GROUP_TYPE_WAREHOUSE`, between
> `TEAM` and `USER` — and in chat: *"I ADD GROUP_TYPE_WAREHOUSE in group type"*. That answered *"add the warehouse
> group, or keep `TEAM` only and accept that root can't put warehouses side by side?"*, asked while settling the order
> metrics ([order_statistic_metric_clarify.md](../order/order_statistic_metric_clarify.md)). As recommended, which
> reverses [superseded-the-team-group-covers-warehouses](#superseded-the-team-group-covers-warehouses).

**The verdict.** `GroupType` gains `WAREHOUSE`. Each group now means **one** thing on every metric and for every reader:
`TEAM` is the team whose fact it is (for an order, the seller), and `WAREHOUSE` is the warehouse team it happened in. The
two groups match the two filters, `FILTER_TYPE_TEAM` and `FILTER_TYPE_WAREHOUSE`
([the-filters-gain-warehouse-and-user](#the-filters-gain-warehouse-and-user)). A group is never named by who is reading,
so [superseded-a-team-group-is-named-by-the-team-it-means](#superseded-a-team-group-is-named-by-the-team-it-means) goes
with it.

**Why it reversed.** With one team group, a two-team fact had to choose a side. Root reads every team and asks for both
*orders per seller* and *orders per warehouse*. Whichever side `TEAM` meant, the other report could not be built.

```mermaid
flowchart LR
  o["an order - seller A, warehouse W"] --> t["GROUP_TYPE_TEAM - seller A"]
  o --> w["GROUP_TYPE_WAREHOUSE - warehouse W"]
  t --- ft["FILTER_TYPE_TEAM"]
  w --- fw["FILTER_TYPE_WAREHOUSE"]
  r["root"] --> t
  r --> w
```

**The spec.**

| | |
| --- | --- |
| `GroupType` | + `GROUP_TYPE_WAREHOUSE = 11`. Your doc lists it between `TEAM` and `USER`; proto numbers never move, so `USER` keeps 10 |
| `TEAM` | the team whose fact it is, the same for every reader |
| `WAREHOUSE` | the warehouse team the fact happened in. Only a metric with a warehouse side lists it: the order metrics, Warehouse Fee |
| a one-row group | a seller grouping by its own team, or a warehouse by itself, gives one row. ⚠ My reading, not asked: the metric still lists the group, and the screen offers it, because root and a warehouse need it. Hiding it per reader is a screen detail, decided when the screen meets it |
| when | added to `analytic_base` and to the screen's `GroupType` with the first metric that lists it, the same as the filters |
| the screen | the group is called *Warehouse*, always |

---

## a-position-is-its-own-stat-type

> Owner, in chat (2026-10-30): *"yes"* — to [a-position-is-not-a-sum](./rpc_provide_clarify.md#question), *"add
> `FIELD_STAT_TYPE_POSITION`, money at a moment: shown as Rp, its own graph, served at the window's edges, never summed
> by anything else?"*. As recommended.

**The verdict.** `FieldStatType` gains **`POSITION`**: an amount of money at a moment, a balance, not a movement. It
adds up across keys (the shops add up to the team) but **never across time**: a period's position is its edge, and the
service serves it. The screen shows it as Rp and draws positions in a graph of their own. This narrows
[the-headline-is-the-sum-of-its-rows](#the-headline-is-the-sum-of-its-rows) to movements: a position's headline is the
window's edge.

```mermaid
flowchart LR
  a["1 Oct close -5.000.000"] --> m["October close"]
  b["31 Oct close -7.000.000"] --> m
  m --> v["-7.000.000 - the last day, never the sum"]
```

**The spec.**

| | |
| --- | --- |
| the value | `FIELD_STAT_TYPE_POSITION = 4` |
| a time group's cell | the period's edge, served by the service |
| the headline | the window's edge: the service's `SUMMARY` |
| an id group's cell | the key's own position, and the keys add up to the team's |
| the screen | Rp, like `CURRENCY`, in a graph of its own, *Positions (Rp)* |
| `rank_min_sample` | not on a position: it stays a `RATIO`'s alone ([every-number-field-carries-a-stat-type](#every-number-field-carries-a-stat-type)) |
| the first one | settlement's *position to date* ([settlement-serves-its-headline-and-its-breakdown](../settlement/context_decision.md#settlement-serves-its-headline-and-its-breakdown)) |

---

## the-analytic-entry-follows-home

> Owner, in chat (2026-10-30): *"place analytic menu after home"* — against my unasked placement of 2026-10-29, inside
> Operations after the team's orders (a selling team, a warehouse) or after Inventory (root and admin).

**The verdict.** The Analytic entry sits **right after Home**, in the lead section with no heading — above Operations,
Finance and Team, for every team type that has metrics. Analytic reads across every section below it (orders,
settlement, stock, expenses), so it is not one of Operations' screens.

```
▌Home
 Analytic                ← the lead section: no heading
OPERATIONS
  Products ›  Inventories ›  Suppliers ›  Shops  Orders
FINANCE
  …
```

**The spec.**

| | |
| --- | --- |
| where | `menuSectionsFor` in `frontend/src/layouts/nav.ts` — the lead section is `[HOME, ANALYTIC]` |
| who | a selling team, a warehouse, root and admin — every member, not role-gated, as before ([every-member-reads-every-metric-of-their-team](#every-member-reads-every-metric-of-their-team)) |
| the phone | the More sheet draws `menuFor`, so Analytic follows Home there too. The bottom bar is unchanged — its three tabs are a decision of their own |
| the sections | ⚠ widens [the-sidebar-is-in-sections](../../technical/frontend/context_decision.md#the-sidebar-is-in-sections), whose lead section was Home alone |
| pinned by | `Layouts/Desktop/Sidebar` → `TheMenuIsInSections`: the lead section's links are exactly Home, Analytic |

---

## the-supplier-report-keeps-its-search

> Owner, in chat (2026-10-30), on merging `frada`: *"for supplier report, Discover, locked product, we follow frada"* —
> `frada`'s Supplier Report has a search. It reverses [superseded-the-supplier-report-drops-its-search](#superseded-the-supplier-report-drops-its-search) (*"b"*, 2026-10-28), and so lands on the option
> that answer declined: A, a supplier-only keyword filter.

**The verdict.** The Supplier Report has a search again. It is a TYPED filter, `FILTER_TYPE_SUPPLIER_KEYWORD`, and it
means one thing: the supplier a row is about matches as the supplier list's own `q` does — its name, address,
contact, or a live store's name. That is why it does not bring back
[the-generic-keyword-is-removed](#the-generic-keyword-is-removed)'s problem, a keyword that meant whatever each metric
chose: only a metric about suppliers lists it.

```mermaid
flowchart LR
  r["Supplier Report - the search box"] -->|"SupplierKeywordFilter q"| s["metrics/suppliers"]
  s --> m["rows whose supplier matches - name, address, contact, a live store"]
  m --> k["the ranking and the headline - what the search found"]
```

**The spec.**

| | |
| --- | --- |
| the contract | `SupplierKeywordFilter { q }` (1–100 characters), `FilterItem` case 9, `FILTER_TYPE_SUPPLIER_KEYWORD = 9` in `analytic_base` |
| who lists it | `metrics/suppliers` alone — its filters are now the window (required), `TEAM`, `SUPPLIER`, `SUPPLIER_KEYWORD` |
| the match | supplier_service's own tables, a subquery: `suppliers` name / address / contact, or a live `supplier_channels` name, `ILIKE` with the pattern's wildcards neutralised. A DELETED supplier is found — it is still ranked ([a-deleted-supplier-is-kept-for-its-figures](../supplier/context_decision.md#a-deleted-supplier-is-kept-for-its-figures)) |
| the headline | what the search found — the same filter on the SUMMARY |
| the screen | `frada`'s: the search box in the filter bar, in the URL as `q`, its own empty hint (*No supplier matches.*), counted by Clear |
| the Analytic screen | does not offer it — no metric there is about suppliers yet |
| tests | `TestMetricSearch_TheKeywordFindsSuppliersAsTheListDoes`; the stories `TheSearchNarrowsTheRankingAndTheHeadline` and `FiltersLiveInTheUrl` |

## a-metric-is-added-whole-for-now

> Owner, in chat (2026-10-31): *"for now, just metric is enough"* — to [the-picker-ticks-fields](./rpc_provide_clarify.md#question),
> *may a metric open one level further so its fields can be ticked one by one?* Against my A, and **for now** — as
> [compare-in-another-tab-for-now](#compare-in-another-tab-for-now) deferred the A / B view.

**The verdict.** Add Metric adds a metric **whole** — every field a column — as it does today. The picker does not open a
metric into its fields. The tree's third level (`fields :` in §Metric That Exist in Analytic) says what a metric
carries; it is not a picker level.

```
Add Metric
  Settlement
    ☑ Settlement by type    → its 10 fields, 10 columns — as today
```

| | |
| --- | --- |
| the picker | category → metric; ticking a metric adds all its fields |
| the cost, accepted for now | a wide metric draws all its columns — settlement by type's 10 do not fit a phone |
| ✅ built | nothing to build — this is what runs today ([MetricPicker.tsx](../../../frontend/src/pages/analytic/components/MetricPicker.tsx)) |
| when it comes back | a metric too wide to read, or a person who wants two of its fields — then the picker opens a metric into its fields, as the tree draws them; ticking the metric still takes them all |

## a-metric-reads-at-most-a-year

> Owner, in chat (2026-10-31): *"yes, i follow your recomendation"* — to [supplier Q19](../supplier/context_clarify.md#question),
> *how far back may the Supplier Report rank?*, asked as a rule for every metric: order and settlement share the gap. As
> recommended.

**The verdict.** A metric's date range is **at most 366 days**, on every metric of every service. A longer range is
refused, with a message naming the limit. A ranking reads every daily row in its window, so an unlimited range is one
that gets slower every day the business runs — a year is 63 ms for `metrics/suppliers`, three years ~600 ms
([MetricSearch.md](../../../audits/services/supplier_service/performances/MetricSearch.md)).

```mermaid
flowchart LR
  W["a metric's date range"] --> C{"366 days or fewer?"}
  C -->|"yes"| R["read - about 63 ms for a year"]
  C -->|"no"| X["refused - pick a year at most"]
  M["later, only on request - a monthly summary table"] -.-> L["multi-year rankings"]
```

| | |
| --- | --- |
| the limit | `date_max − date_min` of at most 366 days, both days inclusive — a leap year fits |
| where | each service's metric filter parse — `selling`, `settlement`, `supplier` — beside its *range backwards* check, as `InvalidArgument` |
| ⚠ my spec — no range at all | refused too: a request with no date range is *since the start*, the very read the cap exists to stop |
| the screen | the analytic date picker offers no range over a year, and shows the refusal's message if one is sent |
| the cost, accepted | *which supplier was best over two years?* is two one-year rankings |
| when it comes back | someone asks for a multi-year ranking — then a monthly summary table, written by the same fold |

✅ **Built 2026-11-02.**

| | |
| --- | --- |
| the rule, once | [san_metric.CheckRange](../../../backend/pkgs/san_metric/range.go) — 366 days, both ends counted; each service answers it as `InvalidArgument` beside its *range backwards* check (`selling`, `settlement`, `supplier`) |
| no range at all | already refused: every metric lists `FILTER_TYPE_DATE_RANGE` as required |
| the screens | Analytic, the Settlement Report and the Supplier Report do not send a range over a year, and say so — *That range covers 367 days. A report reads at most 366* — the daily statement's pattern |
| ⚠ my build detail — the picker | the date picker itself still lets a person pick a longer range by hand; its quick ranges stop at *Last 1 year* (365 or 366 days), and a longer hand-picked one is answered by the line above, never sent |
| tests | `range_test.go` (a leap year fits, 367 does not), one 367-day refusal per service, the `ARangeOverAYearIsNotSent` story |

✅ Built 2026-11-26 (#131) — the supplier **Statistics** tab (both supplier details, `features/suppliers/SupplierStatistics.tsx`) no longer sends a range over 366 days, at any grain: one picked by hand on the calendar or a hand-edited `stat.range` is kept and answered by the line under the picker — *That range covers 401 days. A report reads at most 366 — pick a year at most.* (`supplierFigures.rangeTooLong`, the Supplier Report's line) — nothing is asked, the Export is off, and through #130's `listQueryWhile(valid)` none of the last window's figures stay on screen. Stories `ARangeOverAYearIsNotSent`, `ARangeOverAYearInTheUrlIsNotSent`.

## a-money-metric-says-as-of-when

> Owner, in chat (2026-10-31): *"tell more"*, then *"i follow your recomendation"* — to
> [a-money-figure-says-how-current-it-is](./rpc_provide_clarify.md#question), moved here from the retired ledger. As
> recommended — for honesty, not diagnosis.

**The verdict.** Every money metric says **as of when**: the time of the newest event its service has folded. A figure
is a projection, seconds behind its source normally and longer while a retry or a replay holds an event back; a screen
that shows the time is honest about that, where one that shows nothing reads as live.

```
an order settles → event published → the fold applies it, stamping settlement_event_logs
                                      → the metric reads the report rows → "as of 14:04"
```

```mermaid
flowchart LR
  E["an event"] --> F["the service's fold"]
  F --> L["its event log - stamped"]
  F --> T["the report rows"]
  T --> R["MetricData"]
  L -->|"the newest stamp"| R
  R --> S["the screen - as of 14:04"]
```

| | |
| --- | --- |
| the time | the newest `created_at` in the service's event log — `settlement_event_logs`, and its peers in order and supplier |
| per | service, not metric — one fold per service, so all of its metrics share one *as of* |
| the contract | one field on the metric response, added — not a breaking change |
| the screen | *as of 14:04* under the table, in Jakarta time |
| what it tells | everything up to that time is in the figure |
| ⚠ what it cannot tell | a quiet day from a stuck fold — both stop the time moving; that is the operator's, through the dead-letter topic and the lease's loud log ([a-dead-replays-lock-expires-after-a-minute](../settlement/meta_context_decision.md#a-dead-replays-lock-expires-after-a-minute)) |

✅ **Built 2026-11-02.**

| | |
| --- | --- |
| the contract | `int64 as_of_unix = 2` on the `MetricDataResponse` of `selling`, `settlement` and `supplier` — added, not breaking; 0 = nothing folded yet |
| the read | `MAX(created_at)` of the service's event log, one index read — `order_event_logs` gained the `created_at` index its two peers already had (selling migration `00031`) |
| the screens | the Settlement Report and the Supplier Report under their headline, and the Analytic composer under its table — *As of 7 Oct 14:04 WIB* (`formatUnixDateTimeShort`, so the day is said when it is not today) |
| ⚠ my build detail — two services | the composer reads several services; it shows the **oldest** of their times, the one every figure on the table is complete up to |
| ⚠ not on | a supplier's own page (`SupplierStatistics`) and the daily statement — neither is a metric-pattern report screen; each is a one-line addition if wanted |
| tests | one per service (0 before any claim, then the newest claim's time whatever order they landed in) and a `SaysAsOfWhen` story on each of the three screens |

---

## a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-back-on-its-day

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: when an order is cancelled, what happens to its warehouse fee in the Warehouse Fee figures?

**The verdict.** Warehouse Fee is **net, each on the day it happened**: an order's fee counts on the day it was placed, and a cancel takes it back on the day of the cancel. Past days never change, and the figures match what the Team Balance actually charged ([the-event-carries-the-warehouse-fee](../teams/warehouse/context_decision.md#the-event-carries-the-warehouse-fee) — frozen on the order, carried by `OrderPlaced`, reversed on cancel).

| | |
| --- | --- |
| placed | `transaction_count` +1, `amount` + the fee, on the placement day |
| cancelled | `transaction_count` −1, `amount` − the fee, on the cancel day |
| an earlier day | never re-folded by a later cancel |

✅ Built 2026-11-05 — selling's order metrics fold writes a signed `warehouse_fee` row of `order_daily_reports` (00038) in the same claim as the `created` / `cancelled` row: +1 / + the frozen fee on the placement day, −1 / − the fee on the cancel's day (`order_analytic_fold.go`).

---

## warehouse-fee-groups-like-the-order-metrics

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: which groupings should Warehouse Fee offer?

**The verdict.** Warehouse Fee offers the order metrics' eight groups — **seller, shop, warehouse, created by, and daily, weekly, monthly, yearly** — because the fee is a fact of the order and carries the same keys (the order's selling team, shop, warehouse and creator). *Seller* is the selling team and *Warehouse* the warehouse for every reader ([the-warehouse-is-its-own-group](#the-warehouse-is-its-own-group)). The filters are the owner's tree's: team, shop, warehouse, user, date range.

✅ Built 2026-11-05 — `WarehouseFeeMetric` in `order_analytic.proto` declares the order metrics' filters and groups; served by `OrderAnalyticService.MetricSearch` / `MetricData` over the same report rows.

---

## a-warehouse-sees-its-own-fee-amount

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: does a warehouse see the Warehouse Fee amount?

**The verdict.** Yes. A warehouse reading Warehouse Fee sees both `transaction_count` and `amount`: the fee is the warehouse's own income, not the seller's money, so [a-warehouse-sees-no-seller-money](../order/order_statistic_metric_decision.md#a-warehouse-sees-no-seller-money) — which leaves a warehouse counts only on the order metrics — does not hide it. A seller sees the same two fields for what it paid.

✅ Built 2026-11-05 — `amount` is set (and sortable) for a warehouse reader (`orderMetric.warehouseMoney`); the order metrics' money stays unset for it.

---

## the-warehouse-fee-prototype-is-accepted

> In chat *(owner, 2026-11-05)* — *"A"*, replying to the six Storybook screenshots of Warehouse Fee (Add Metric under Expense; a seller by warehouse; a warehouse by seller; by shop; phone by warehouse and by shop).

**The verdict.** The prototype is the design: **Warehouse fee** under *Expense*, two fields — *Fee transactions* (`transaction_count`) and *Fee amount* (`amount`) — with the filters team, shop, warehouse, user and date range, and the groups of [warehouse-fee-groups-like-the-order-metrics](#warehouse-fee-groups-like-the-order-metrics). Accepted with it: the metric id **`metrics/warehouse_fee`**, and *Created by* is **the person who created the order**.

✅ Built 2026-11-05 — `metrics/warehouse_fee` moved from `PROTOTYPE_METRICS` into the live catalogue (`WAREHOUSE_FEE_METRIC`, read off the proto); the Storybook stub serves it; e2e place → cancel nets the figure back.

---

## financial-accounts-serve-their-changes-and-their-types

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: when the financial-account figures move onto the metric shape ([the-pattern-replaces-the-shipped-analytics](#the-pattern-replaces-the-shipped-analytics)), what do they contain?

**The verdict.** Two metrics, like settlement's headline and breakdown ([settlement-serves-its-headline-and-its-breakdown](../settlement/context_decision.md#settlement-serves-its-headline-and-its-breakdown)):

| metric | fields | groups |
| --- | --- | --- |
| `metrics/financial_accounts` | one money field per change type (restock, expense, transfer, …) plus `change` (the net); `opening_balance` and `closing_balance` as positions — the balance at the start and the end of each period, never summed | summary, daily / weekly / monthly / yearly, Account, Provider |
| `metrics/financial_accounts/types` | `amount` | Change type (with time, Account, Provider) |

Together they cover every grouping already decided for the move — Account, Provider, Change type ([the-group-enum-grows-with-the-reports](#the-group-enum-grows-with-the-reports)) and time.

✅ Built 2026-11-05 — `AccountChangeMetric` (`metrics/financial_accounts`) and `AccountChangeTypeMetric` (`metrics/financial_accounts/types`) in `financial_account_analytic.proto`, served by `FinancialAccountAnalyticService.MetricSearch` / `MetricData` (`financial_account_v1/metric_*.go`) from `financial_account_daily_reports`.

---

## analytic-gains-a-finance-category

> In chat *(owner, 2026-11-05)* — *"B"* (not the recommended A, which kept them off the screen until the tree had a Finance category), to: where do the financial-account metrics appear?

**The verdict.** The Analytic composer gains a **Finance** category now, holding the two metrics of [financial-accounts-serve-their-changes-and-their-types](#financial-accounts-serve-their-changes-and-their-types); the Financial Account Report moves onto the same reads. The owner's tree in `rpc_provide.md` has no Finance category yet — this adds it. A visible change, so a Storybook prototype comes first and the owner accepts it before the backend.

✅ Built 2026-11-05 — Finance is a live category of the composer (`FINANCE_METRICS` in `features/analytic/catalogue.ts`, read off the proto); the Financial Account Report reads the same two RPCs (`features/financialAccount/analytics.ts`).

---

## the-balance-series-is-a-running-sum

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: should the financial-account move also fix the slow balance-over-time read?

**The verdict.** Yes, in the same move. The balance per period is **one running sum** over the account's changes in date order — the balance before the range read once, then each period's change added — instead of re-deriving the balance from all history for every period (the `AnalyticTimeSearch` perf audit finding). The `opening_balance` / `closing_balance` positions of [financial-accounts-serve-their-changes-and-their-types](#financial-accounts-serve-their-changes-and-their-types) are read this way.

✅ Built 2026-11-05 — each account's last daily row before the window is read once, the window's rows summed per day, then a running sum per period (`metric_shared.go` `series`); a year daily at a page of 200 went from 1 482 ms to 11 ms (`TestPerf_FinanceMetric`, audit `AnalyticTimeSearch.md` marked resolved).

🔄 *(2026-12-18, backlog #466)* **The running sum is one SQL statement now** — MetricData moved onto the generated code ([the-metrics-move-pilot-first-one-service-per-slice](../../technical/packages/san_analytic/context_decision.md#the-metrics-move-pilot-first-one-service-per-slice)), so the per-period sum the ✅ above added in Go after its two statements is finance's query: the balance before the window read once, the window's rows summed per day then per period, a window `SUM … OVER (ORDER BY …)` across the periods (`metric_query.go` `periodBase`). The rule is unchanged; a year by day, a page of 20, reads in 12.2 ms (`TestPerf_FinanceMetricOneMetric`).

---

## inventory-lost-counts-the-warehouses-custody-losses

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: what counts as lost in Inventory Lost?

**The verdict.** Inventory Lost counts losses **in the warehouse's custody**: a shortage a stock count found, and stock a Stock Adjust marked *lost* — each valued at its batch price, which is what the warehouse owes. Not counted: broken stock, a transfer lost on the way, a restock parcel lost before it arrived.

| field | what |
| --- | --- |
| `lost_count` | units lost |
| `lost_amount` | those units at their batch price |

The losses are recorded per batch in `warehouse_stock_problems`; no event publishes them yet, so the build adds one before a report can fold them.

✅ Built 2026-11-05 — `inventory_lost_daily_reports` (inventory 00037), folded in-process in the loss's own transaction from a count's shortage and a Stock Adjust "lost" at the batch price (`inventory_mutations.foldLost`); no event — inventory owns both the register and the report (reasoned in docs/development_state/analytic/rpc_provide.md).

---

## inventory-lost-is-gross

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: when lost stock is later found, does Inventory Lost go down?

**The verdict.** No. Inventory Lost counts **every loss on the day it happened** ([inventory-lost-counts-the-warehouses-custody-losses](#inventory-lost-counts-the-warehouses-custody-losses)); a Found Stock claim never subtracts from it, and past days never change. *Found* becomes its own figure later, so both can be read side by side.

✅ Built 2026-11-05 — the fold only adds; a Found claim updates the problem row, never the report (`TestMetricData_AFoundClaimDoesNotSubtract`).

---

## inventory-lost-groups-and-sits-under-inventory

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: how is Inventory Lost grouped, and where does it sit?

**The verdict.** Inventory Lost (`lost_count`, `lost_amount` — [inventory-lost-counts-the-warehouses-custody-losses](#inventory-lost-counts-the-warehouses-custody-losses), [inventory-lost-is-gross](#inventory-lost-is-gross)) groups by **product, supplier, seller** (the team that owns the stock), **warehouse**, and **daily / weekly / monthly / yearly**. No shop: lost stock belongs to no shop, so the shop filter is removed ([a-new-metric-removes-the-filters-it-cannot-use](#a-new-metric-removes-the-filters-it-cannot-use)). It sits in the composer as a new leaf **Inventory › Lost**, which the owner's tree (Transfer, Ready, Restock, Return) did not list. A visible change, so a Storybook prototype and the owner's accept come before the backend.

✅ Built 2026-11-05 — `InventoryLostMetric` groups product, supplier, seller (`TEAM`), warehouse and time, no shop; Inventory › Lost stock in the composer.

---

## the-finance-prototype-is-accepted

> In chat *(owner, 2026-11-05)* — *"A"*, replying to the Storybook screenshots of the Finance category (picker, Account changes daily / by account / graph / phone, Change types by change type).

**The verdict.** The prototype is the design for [analytic-gains-a-finance-category](#analytic-gains-a-finance-category) and [financial-accounts-serve-their-changes-and-their-types](#financial-accounts-serve-their-changes-and-their-types), with the calls drawn in it:

| | |
| --- | --- |
| place | Finance is the last category, with a bank icon |
| Account changes | reads as a statement: opening balance, one column per change type (all nine, in the proto's order, even when 0), net change, closing balance |
| sign | money out is negative, so the type columns add up to the net change |
| the type named like the balance | `OPENING_BALANCE` reads **Account opened** (`account_opening`) |
| a period cut by the range | its edges are at the range boundary |
| a quiet account | shown, with its balance |
| summary cards | the range's opening and closing balance — positions, never summed ([a-position-is-its-own-stat-type](#a-position-is-its-own-stat-type)) |
| Change types | `amount`, grouped by change type; Account changes is greyed under that group |

Built with it: the highlighted summary card no longer cuts a nine-digit Rp figure, and the by-account table fits a 1440 screen.

✅ Built 2026-11-05 — the statement columns, signs, `account_opening`, the cut period, the quiet account and the summary positions served by the backend and asserted in `metric_data_test.go`; the lead headline card takes two columns of a crowded strip and the composer's table wraps headings to two lines, so both fit 1440 (story `FitsA1440Screen`).

---

## finance-filters-by-account

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: which filters should Finance have? (the prototype drew the date range only)

**The verdict.** Both Finance metrics take the **date range** and an **Account** filter — one account or several — under every group. No Provider filter (grouping by Provider stays).

✅ Built 2026-11-05 — `FILTER_TYPE_ACCOUNT` (`AccountFilter{account_ids}`, one to 200) in `analytic_base`, listed by both Finance metrics; the composer's multi-account `AccountsFilter` (`acc=` in the URL).

---

## every-team-reads-its-own-finance

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: who can read Finance?

**The verdict.** **Every team reads its own accounts** in Finance — selling teams and warehouses alike (a warehouse has accounts too, e.g. *Kas Gudang*, and the financial-account analytics already let a warehouse read its own). No team reads another team's accounts. Root reads within its own scope; an admin reads only — Finance has nothing to change.

✅ Built 2026-11-05 — both reads are scoped to `team_id` always (the root team to its own), the warehouse roles are on both policies, and another team's account id in the filter matches nothing (`TestMetric_AnotherTeamReadsNothing`, `TestMetric_AWarehouseReadsItsOwnAccounts`, e2e `finance_metrics.spec.ts`).

---

## the-inventory-lost-prototype-is-accepted

> In chat *(owner, 2026-11-05)* — *"A"*, replying to the Storybook screenshots of Inventory › Lost (picker, by product, by supplier, by warehouse, the shop filter removed, phone).

**The verdict.** The prototype is the design for [inventory-lost-groups-and-sits-under-inventory](#inventory-lost-groups-and-sits-under-inventory): `metrics/inventory/lost` under *Inventory*, fields **Lost units** (`lost_count`) and **Lost amount** (`lost_amount`); filters date, seller, warehouse, product, supplier; groups product, supplier, seller, warehouse and time; adding it drops a shop filter with a toast saying why. Accepted with it: the leaf is named **Lost stock** (id *Stok hilang*) — so the rows line reads "suppliers with lost stock in this period".

✅ Built 2026-11-05 — served by `InventoryAnalyticService` (`inventory_analytic.proto`), live in the composer as **Lost stock / Stok hilang**, replacing the *Stock lost* sample; filters date, seller, warehouse, product, supplier.

---

## a-warehouse-sees-its-lost-amount

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: can a warehouse see the Lost amount?

**The verdict.** Yes. A warehouse reading Lost stock sees **Lost units and Lost amount**: the amount is what the warehouse owes for stock lost in its custody — its own money — so [a-warehouse-sees-no-seller-money](../order/order_statistic_metric_decision.md#a-warehouse-sees-no-seller-money) does not hide it. The seller owning the stock sees both too; a team that is neither reads nothing.

✅ Built 2026-11-05 — the reader is `warehouse_id = team OR team_id = team`: the warehouse and the owning seller read both fields, any other team nothing (`TestMetricData_TheWarehouseAndTheOwnerReadItAnotherTeamNothing`).

---

## root-reads-every-teams-lost-stock

> In chat *(owner, 2026-11-05)* — *"Yes I follow your recommendation, A"*, to: does root see every team's Lost stock, or only its own?

**The verdict.** Root reads **every team's** Lost stock, as it reads the order metrics. Finance stays root's own accounts only ([every-team-reads-its-own-finance](#every-team-reads-its-own-finance)) — an account is one team's money, a loss is a warehouse's and a seller's shared fact.

✅ **Built 2026-11-05** — `inventory_v1/lost_metric_shared.go` scoping.

---

## lost-stock-is-not-backfilled

> In chat *(owner, 2026-11-05)* — *"Yes I follow your recommendation, A"*, to: are losses recorded before the Lost stock report (inventory migration 00037) replayed into it?

**The verdict.** No backfill. Lost stock counts from the day the report was built; losses already in `warehouse_stock_problems` before it are not replayed. Revamp has no real counts yet ([revamp-has-no-real-orders-yet](../order/context_decision.md#revamp-has-no-real-orders-yet)), so nothing real is missed.

---

## expense-has-ads-and-expenses

> In chat *(owner, 2026-11-06)* — *"A"*, as recommended, to: which expense metrics, and where in the tree? (Storybook prototype `Pages/Analytic/Expense`, screenshots sent the same day.)

**The verdict.** The *Expense* category holds, beside Warehouse Fee, two leaves:

| leaf | id | fields | why its own leaf |
| --- | --- | --- | --- |
| **Ads expense** | `metrics/ads` | `amount` (the tree's) | only ads name a shop ([an-expense-names-a-shop-only-for-ads](../financial_account/context_decision.md#an-expense-names-a-shop-only-for-ads)), so only it filters by shop |
| **Expenses** | `metrics/expenses` | one money field per kind — Ads, Payroll, Operational, Other, Stock loss — plus **Total** | one tick shows all money out, matching the Expenses page and the statement |

The owner's tree listed Ads Expense only; this adds *Expenses*. Groups, filters, sources and readers are decided one by one after this.

✅ Built 2026-11-06 — `ExpenseAnalyticService` (`expense_analytic.proto`): *Ads expense* `metrics/ads` (`amount`) and *Expenses* `metrics/expenses` (`ads`, `payroll`, `operational`, `other`, `total`), live under Expense in the composer beside Warehouse fee; the old `ads_spend` / `expense_total` samples are gone.

---

## expense-figures-are-read-from-its-own-records

> In chat *(owner, 2026-11-06)* — *"A"*, as recommended, to: build the expense metrics from `ExpenseCreated` / `ExpenseAdjusted` events, or from expense_service's own records?

**The verdict.** expense_service keeps the figures **from its own `expense_records`** — a report written in the same transaction as the expense, as Lost stock is kept inside inventory. Every expense counts: *Stock loss* (which publishes no event), and expenses made before *Paid from* (no paying account, so no event). Analytic's Expenses then equal the Expenses page and the statement. The events stay for the paying account only.

✅ Built 2026-11-06 — `expense_metric_daily_reports` (expense 00006), written by `ExpenseCreate` / `ExpenseAdjust` in the expense row's own transaction (`expense_v1/metric_fold.go`); no event is read (`TestExpenseCreate_AFailedFoldKeepsNoExpense`).

---

## an-expense-correction-counts-on-the-day-it-is-made

> In chat *(owner, 2026-11-06)* — *"B"* (**not** the recommended A, which confirmed [an-adjustment-counts-on-the-day-it-fixes](./context_decision.md#an-adjustment-counts-on-the-day-it-fixes)), to: which day does an expense correction count on in Analytic? Asked with the example — an ad of Rp 500.000 on 14 Oct corrected by −450.000 on 20 Oct — and the cost: Analytic would then disagree with the Expenses page, the statement and the paying account.

**The verdict.** In Analytic's expense metrics ([expense-has-ads-and-expenses](#expense-has-ads-and-expenses)) a correction counts **on the day it is made**, like a Warehouse Fee cancel ([a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-back-on-its-day](#a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-back-on-its-day)): 14 Oct keeps Rp 500.000, 20 Oct reads −450.000, and **past days never change**. A cancel takes the whole expense back on the cancel day.

| | the day |
| --- | --- |
| Analytic — Ads expense, Expenses | **the correction's own day** (this decision) |
| the Expenses page, `/statement`, the paying account | unchanged — the expense's day ([an-expense-posts-on-its-own-day](../financial_account/context_decision.md#an-expense-posts-on-its-own-day)) |

**Supersedes** [an-adjustment-counts-on-the-day-it-fixes](./context_decision.md#an-adjustment-counts-on-the-day-it-fixes) for Analytic. ⚠ A day or month in Analytic can differ from the same period on the Expenses page by the corrections made later — accepted. ⚠ Not built.

✅ Built 2026-11-06 — an expense on its `occurred_at`, a correction and a cancel on the Jakarta day they are made; `expense_records` keeps the expense's day for the Expenses page, the statement and the account (`TestMetricData_ACorrectionCountsOnTheDayItIsMade`, e2e `the_expense_metrics.spec.ts`).

---

## stock-loss-stays-out-of-analytic-expenses

> In chat *(owner, 2026-11-06)* — *"B"*, to: does Analytic's *Expenses* ([expense-has-ads-and-expenses](#expense-has-ads-and-expenses)) show the warehouse's stock-loss expense? The loss itself was already decided twice — the warehouse owes the owning team ([the-warehouse-payable-is-broken-and-lost](../balance/context_decision.md#the-warehouse-payable-is-broken-and-lost)) and writes it off as its stock-loss expense ([a-recount-shortfall-is-written-off-and-owed](../inventory/adjustment_decision.md#a-recount-shortfall-is-written-off-and-owed)); only its place in Analytic was open.

**The verdict.** Analytic's **Expenses** carries only the kinds a person types — **Ads, Payroll, Operational, Other** — and **Total** over those. The `STOCK_LOSS` expense rows are **not** in it. In Analytic a loss is read as [Lost stock](#inventory-lost-counts-the-warehouses-custody-losses), and as money owed in Team Balance. Nothing changes in how inventory records a loss.

✅ Built 2026-11-06 — the fold skips `STOCK_LOSS` and the report's `CHECK (kind BETWEEN 1 AND 4)` refuses it (`TestMetricData_AStockLossIsNeverCounted`).

---

## the-expense-metrics-follow-the-decisions-already-made

> Settled 2026-11-06 by the assistant **from decisions the owner had already made** — not asked again. The owner pointed out that already-decided points were being re-asked; each row names the decision it follows. ⚠ marks a reading the owner may correct.

| point | settled as | follows |
| --- | --- | --- |
| who reads | every member of a team, CS included, reads its own team's expense figures | [every-member-reads-every-metric-of-their-team](#every-member-reads-every-metric-of-their-team) |
| root | ⚠ reads every team's — the tree's `team` filter only means something across teams, as for the order metrics and Lost stock | the tree (`Ads Expense — fiter: team, shop, user, date range`), [root-reads-every-teams-lost-stock](#root-reads-every-teams-lost-stock) |
| filters | Ads expense: team, shop, user, date range (the tree). Expenses: the same without shop | the tree; [a-new-metric-removes-the-filters-it-cannot-use](#a-new-metric-removes-the-filters-it-cannot-use) |
| groups | ⚠ seller, warehouse, created by, daily / weekly / monthly / yearly; Ads expense also by shop. A warehouse team's expense groups under *Warehouse* | [the-warehouse-is-its-own-group](#the-warehouse-is-its-own-group); the order metrics' groups |
| settlement's ads fee | **not** in Ads expense — typed `ADS` expenses only | [settlement-ads-and-accounts-are-independent](../financial_account/context_decision.md#settlement-ads-and-accounts-are-independent) |
| a transfer's shipping | **not** in Expenses — it is a paying-account row, and the Expenses screen lists only what a person typed | [a-transfers-shipping-posts-as-an-expense](../financial_account/context_decision.md#a-transfers-shipping-posts-as-an-expense) |
| ids and fields | `metrics/ads` (`amount`, the tree's), `metrics/expenses` (one field per typed kind + `total`) | the tree; [expense-has-ads-and-expenses](#expense-has-ads-and-expenses), [stock-loss-stays-out-of-analytic-expenses](#stock-loss-stays-out-of-analytic-expenses) |

✅ Built 2026-11-06 — readers (every member incl. CS and warehouse staff its own team, root every team's), the filters and groups as in the table; a selling team's expense under Seller, a warehouse team's under Warehouse (`expense_team_sides.go`).

---

## an-expense-correction-counts-for-who-made-it

> In chat *(owner, 2026-11-06)* — *"A"*, as recommended, to: in *Created by*, whose figure does an expense correction count under?

**The verdict.** A correction counts for **the person who made it**, on the day it was made ([an-expense-correction-counts-on-the-day-it-is-made](#an-expense-correction-counts-on-the-day-it-is-made)). The original expense stays under the person who typed it, on its day. A person who only corrects can read negative for that day — accepted: it shows who changed what. A cancel counts the same way, for the person who cancelled.

✅ Built 2026-11-06 — the report row's person is the row's `created_by`: the typer of an expense, the maker of a correction or cancel (`TestMetricData_CreatedByCountsTheCorrector`; the e2e reads the corrector's −450.000 by Created by).

---

## the-expense-prototype-is-accepted

> In chat *(owner, 2026-11-06)* — *"A"*, replying to the Storybook screenshots of the expense metrics (`expense_metrics_v2/`: picker, Ads daily with the 20 Oct correction, Expenses by kind monthly, Created by with the corrector, a warehouse team, root by Seller, phone).

**The verdict.** The prototype is the design for [expense-has-ads-and-expenses](#expense-has-ads-and-expenses) and the decisions after it, with one rule settled with it: **when the figures are grouped by Seller, the headline counts only the sellers' rows** — a warehouse team's expenses (grouped under *Warehouse*) are not in a Seller headline, so the top always equals the rows. Grouped by Warehouse, the headline is the warehouses'. Ungrouped (summary / time only), the headline is every expense the reader can see. ⚠ Not built.

✅ Built 2026-11-06 — the 18 accepted stories pass through the real wire path (stub `expenseAnalyticStub.ts`); the headline rule is `MetricDataRequest.rows_group` — the provider sends the table's group, and by Seller / Warehouse the server sums only that group's rows (`TestMetricData_TheHeadlineCountsOnlyTheGroupsRows`, story `RootReadsEveryTeamsExpenses`).

🔄 *(2026-11-20)* The owner's later word: his acceptance checklist ([analytic/expense_metric.md](../../acceptances/analytic/expense_metric.md) givens 6–22, hfrada 2026-11-20 12:55 — later than the expense types' accept) gives each expense type its own figure in Analytic's *Expenses* (*<type> shown*), and its total moves as Biaya's month total does (prive raises it; setoran modal and money in lower it — financial_account/expense.md givens 17–22). The #99 build's *total stays spending only* was the build's default, not the owner's words; it gives way (backlog #107).

✅ **Built 2026-11-20 (backlog #107)** — per the 🔄 line above ([analytic/expense_metric.md](../../acceptances/analytic/expense_metric.md) givens 6–22): `ExpensesMetric` gains one CURRENCY field per expense type (fields 9–26, appended in `ExpenseType`'s order — `ads_marketplace` … `other_in`), each the type's net signed as Biaya's month card shows it (money in and Setoran modal minus), labelled with Biaya's own words (`expenses.types.type.*`); **`total`'s meaning changes** — from the four groups' spending to Biaya's *Total bulan ini*, spending − money in + Prive − Setoran modal (the type fields plus the rows from before the types). `ads` · `payroll` · `operational` · `other` (each group's spending), `money_in`, `capital_out`, `capital_in` and Ads expense are unchanged. The report keys by type too (`expense_metric_daily_reports.type`, migration `expense_service` 00009; rows from before it type 0 — their group and the total only); `san report refold --report expense-daily --team <id> --date <day>` rebuilds a team's day from `expense_records` with the fold's own key. Tests `expense_v1/metric_types_test.go`, `metric_refold_test.go`, race `metric_refold_race_test.go`, `tools/san` `TestReportRefold_ExpenseDailyGivesOldRowsTheirTypes`; stories `pages/analytic/expense.stories.tsx` (`EachTypeIsAColumnInBiayasWords`, `TheTotalMovesAsBiayasMonthTotal`).

---

## the-four-inventory-metrics-filter-like-lost-stock

> Owner, in chat (2026-11-09): *"for 2 deciding possible filter for that four"*, then *"A"*, as recommended — to the filters of
> the four Inventory metrics [rpc_provide.md](./rpc_provide.md)'s tree lists (*Transfer, Ready, Restock, Return*), proposed on
> the accepted [the-inventory-lost-prototype-is-accepted](#the-inventory-lost-prototype-is-accepted)'s set.

**The verdict.** Each of the four takes **Lost stock's filters** — *date range (required) · team · warehouse · product ·
supplier* — and groups like it — *summary · daily · weekly · monthly · yearly · product · supplier · team · warehouse*. No
**user** filter: these are about goods, not who typed them. No **shop** filter: inventory's figures are not a shop's; the
order-side return metrics already read returns by shop.

| metric | what it counts | the warehouse filter means |
| --- | --- | --- |
| **Restock** | units and value **accepted**, per day | where it was received |
| **Transfer** | units and value moved | **either side**; grouped by warehouse, each warehouse shows **sent** and **received** |
| **Return** | units back on the shelf, plus **broken** and **missing** ([return-md-is-retired](../inventory/return_decision.md#return-md-is-retired)) | the return warehouse |
| **Ready** | stock on hand at the end of each day — a **position**, like the finance balances ([a-position-is-its-own-stat-type](#a-position-is-its-own-stat-type)) | where the stock sits |

**What it does NOT settle:** each metric's exact fields, its day (the accept's or the send's, for a transfer), who reads it
(a warehouse its own, as [a-warehouse-sees-its-own-fee-amount](#a-warehouse-sees-its-own-fee-amount)?) — asked from the
Storybook prototype, as Warehouse Fee's were. ⚠ Not built.

✅ Built 2026-11-12 — the backend: `InventoryAnalyticService` serves `metrics/inventory/restock`, `…/transfer`, `…/return` and `…/ready` beside Lost stock, with its filters (date range required, seller, warehouse, product, supplier) and groups (summary, daily–yearly, product, supplier, seller, warehouse) — [inventory rpc.md](../../services/inventory_service/rpc.md#restock-transfer-returned-stock-and-ready-stock-on-the-analytic-composer--inventoryanalyticservice). The Analytic screens are not wired yet.

✅ Built 2026-11-12 — the screens: each of the four takes Lost stock's filters and groups on the Analytic composer (story `EachTakesLostStocksFilters`).

---

## the-inventory-metrics-prototype-is-accepted

> Owner (Heri), in chat (2026-11-12): *"A"*, as recommended — to the Storybook prototype (`pages/analytic/inventoryMetrics.stories.tsx`, screenshots of the catalogue, each metric by product / warehouse / day, desktop and phone) of [the-four-inventory-metrics-filter-like-lost-stock](#the-four-inventory-metrics-filter-like-lost-stock).

**The verdict.** Accepted as shown — drawn like [Lost stock](#the-inventory-lost-prototype-is-accepted), with its filters and groups.

| metric (en / id) | fields | its day |
| --- | --- | --- |
| **Restock** / Restok | units accepted, value accepted, broken at the door, missing at the door | the accept day |
| **Transfer** / Transfer | units and value **sent** (under the sender), units and value **received** (under the receiver), units and value **in transit** (a position, under the receiving warehouse) | asked separately |
| **Returned stock** / Stok retur | units back on the shelf, value back, broken (thrown away), missing | the return accept day |
| **Ready stock** / Stok siap | units on hand, stock value — **positions**: the headline is the last day, never a sum | the end of each Jakarta day |

| | |
| --- | --- |
| no count of restocks or returns | [product-is-its-own-line-metric](../order/order_statistic_metric_decision.md#product-is-its-own-line-metric) — one restock of two products would land in two product rows |
| who reads | every member of the team ([every-member-reads-every-metric-of-their-team](#every-member-reads-every-metric-of-their-team)); a **warehouse** sees **units only** on Restock, Transfer and Returned stock ([a-warehouse-sees-no-seller-money](../order/order_statistic_metric_decision.md#a-warehouse-sees-no-seller-money)); the seller and root see all |
| still asked | the transfer's day; whether a warehouse sees Ready's value; how Ready's daily position is recorded |

⚠ Not built.

✅ Built 2026-11-12 — the backend: the accepted fields (`InventoryRestockMetric`, `InventoryTransferMetric`, `InventoryReturnMetric`, `InventoryReadyMetric`), no count of restocks or returns; Restock on the accept day, Returned stock on the return accept day; a warehouse caller gets the value fields of Restock, Transfer and Returned stock unset (`restock_metric_data_test.go`, `return_metric_data_test.go`, `transfer_metric_data_test.go`). The screens are still the Storybook prototype.

✅ Built 2026-11-12 — the screens: Restock / Restok, Transfer / Transfer, Returned stock / Stok retur and Ready stock / Stok siap are live under Inventory on the Analytic composer, read off their served descriptors (`catalogue.ts` `INVENTORY_METRICS`) and answered by `MetricSearch` / `MetricData` — drawn as the prototype was; a warehouse reader gets no value tile, column or sort on Restock, Transfer and Returned stock (a link ranked by a value opens on units), Ready's value it reads; the prototype (`InventoryMetricsPrototype.tsx`, `inventoryPrototype.ts`, the sample-answerer hook) is deleted. Stories `pages/analytic/inventoryMetrics.stories.tsx` (24, through the stub), e2e `the_inventory_metrics.spec.ts`.

🔄 *(2026-11-18)* The owner's later word widens *Restock*: his acceptance checklist ([inventory/restock.md](../../acceptances/inventory/restock.md), 2026-11-11/14) has a restock **recorded** at create, **adjusted** at every edit (warehouse, shipping cost, lines — ongoing and arrived), **lost** recorded at mark lost and the **COD** recorded at accept. So Restock reaches before the accept; how the fields read (an edit's difference on the edit day, as the owner's correction picks) goes to a composer prototype for his accept (backlog #85). The accept-day fields above stand.

🔄 *(2026-12-22, owner)* **Restock and Returned stock take the owner's fourteen fields** — [the-restock-metric-is-the-owners-fourteen-fields](#the-restock-metric-is-the-owners-fourteen-fields), [return-stock-is-the-owners-fourteen-fields](#return-stock-is-the-owners-fourteen-fields): Returned stock (*Return Stock*) gains created, the COD, the amounts, cancel and the transactions, groups by shop and user, and loses the supplier group.

---

## a-transfer-counts-each-side-on-its-own-day

> Owner (Heri), in chat (2026-11-12): *"A"*, as recommended — to: which day does the Transfer metric ([the-inventory-metrics-prototype-is-accepted](#the-inventory-metrics-prototype-is-accepted)) count a transfer on? (A: each side on its own day; B: sent on the ship day; C: the whole transfer once, on the accept day.)

**The verdict.** Each side counts on **its own day**, the day the stock really changed:

| | the day |
| --- | --- |
| **sent** (under the sender) | the create day — the units leave the sender then ([a-transfer-takes-from-the-sender-at-create](../inventory/warehouse_transfer_decision.md#a-transfer-takes-from-the-sender-at-create)); a cancel takes it back on the **cancel** day |
| **received** (under the receiver) | the accept day |
| **in transit** (a position, under the receiver) | every day from create to the day before accept |

*Example:* created on the 3rd, accepted on the 5th — sent on the 3rd, in transit on the 3rd and the 4th, received on the 5th. ⚠ Not built.

✅ Built 2026-11-12 — the backend: sent = the out-leg's `transfer_out` change rows under the sender on the create day (a cancel's reversal nets on the cancel day), received = `transfer_in` under the receiver on the accept day, in transit a units and value position under the receiver from the create to the day before the accept or cancel; the accept and the cancel stamp their day with the stock transaction's clock (`TestTransferMetric_EachSideCountsOnItsOwnDay`). Screens not wired yet.

✅ Built 2026-11-12 — the screens: Transfer by warehouse shows each warehouse's sent and received; in transit is drawn as a position, the headline the window's last day (stories `TransferByWarehouseStory`, `TransferDailyInTransitIsAPosition`; e2e `the_inventory_metrics.spec.ts`).

🔄 *(2026-12-22, owner)* **Each side now has created and accepted** — out and in, each with its transactions, plus missing and broken at the receiving door; in transit leaves the metric for Ongoing Stock: [warehouse-transfer-is-the-owners-sixteen-fields](#warehouse-transfer-is-the-owners-sixteen-fields).

---

## a-warehouse-sees-ready-value-but-a-shelf-only-units

> Owner (Heri), in chat (2026-11-12): *"B, but in placement level, just only unit"* — to: does a warehouse see Ready stock's value? (A, recommended: units only, like Restock / Transfer / Returned stock; B: units and value — the rack page already shows a warehouse each shelf's value, never decided either way: [racks_decision.md](../../technical/frontend/racks_decision.md) keeps *the value on the shelf (no decision about a warehouse's money here)*.)

**The verdict.** Two levels, two answers:

| level | a warehouse sees |
| --- | --- |
| **Ready stock** on Analytic (the warehouse's whole stock, by day / product / supplier / team / warehouse) | **units on hand and stock value** — unlike Restock, Transfer and Returned stock ([the-inventory-metrics-prototype-is-accepted](#the-inventory-metrics-prototype-is-accepted)) |
| the **placement level** — a rack and what sits on it (the rack list's *Di rak ini*, the rack page's shelf with *Harga/pcs · Nilai*, a placement's figures) | **units only** — no unit price, no value |

The owning seller and root keep every figure. ⚠ My reading of *"in placement level, just only unit"* — the owner may correct it. ⚠ Not built: Ready stock's warehouse reader; the rack screens drop price and value for a warehouse reader.

✅ Built 2026-11-12 — Ready stock's warehouse reader, the backend: a warehouse reads `on_hand_count` and `on_hand_value` (`TestReadyMetric_ByWarehouseAndWhoReads`). The rack screens' units only for a warehouse are not built.

✅ Built 2026-11-12 — Ready stock's warehouse reader on screen: units on hand and stock value, sortable by it (story `ReadyAWarehouseReadsItsOwn`, e2e `the_inventory_metrics.spec.ts`). The rack screens' units only for a warehouse are still not built.

✅ Built 2026-11-12 — the placement level in units for a warehouse: `RackDetail`'s value and unknown-cost count and `RackStock`'s unit price, cost-known and value are left unset for a caller acting with a warehouse role (Root from outside and the admin monitor keep them); the rack page draws the tile's value, *Harga/pcs · Nilai* and a phone block's price line only where sent (stories `RackDetail / Shelf`, e2e `the_warehouse_reads_a_shelf_in_units.spec.ts`). The rack list was units only already.

🔄 *(2026-11-20)* The owner's later word: his acceptance checklist ([inventory/placement.md](../../acceptances/inventory/placement.md) given 11, hfrada 2026-11-20 17:25 — later than this entry) gives `warehouse:all` *each product with its units and value* on one rack. A warehouse now reads a rack's **value** too, as it reads the ready value; the shelf-in-units gate goes (backlog #109).

✅ Built 2026-11-20 — the 🔄 above (backlog #109): the shelf-in-units gate is gone; `RackDetail` and `RackStock` give a warehouse the rack's value, unknown-cost count and each line's price, cost-known and value, as every other reader; the rack page draws *Harga/pcs · Nilai*, the tile's value and a phone block's price line for it again. The rack list stays counts (`TestRackDetail_EveryReaderIsGivenTheShelfsValue`, `TestRackStock_EveryReaderIsGivenEachLinesPriceAndValue`; stories `RackDetail / Shelf` *A warehouse reads the value* (+ phone)). The e2e `the_warehouse_reads_a_shelf_in_units.spec.ts` still pins the old reading — the tester's.

---

## ready-stock-is-folded-in-the-stock-changes-own-step

> Owner (Heri), in chat (2026-11-12): *"A"*, as recommended — to: how is Ready stock's daily position ([the-inventory-metrics-prototype-is-accepted](#the-inventory-metrics-prototype-is-accepted)) recorded? (A: in the same step as each stock change, as Lost stock is; B: a job catching up every few minutes — the timer path [a-report-is-fed-by-events-only-for-now](./context_decision.md#a-report-is-fed-by-events-only-for-now) ruled out; C: no table, read from the stock history every time.)

**The verdict.** Every stock change — the order take included, and restock accept, transfer send / receive / cancel, return accept, loss, adjustment, opname, sample, revaluation — writes its **daily change row in its own transaction**, as Lost stock's fold does. A past day's position is read back from today's stock and the changes after that day. The figure is never behind and no change can be missed.

| | |
| --- | --- |
| the cost | measured on the order take before and after, recorded in its perf audit |
| the lock order | the report rows are the transaction's **last** locks, as Lost stock's (lock-order.md) |
| a units position | units on hand and in transit are drawn as a **units position** — the money-only position type of [a-position-is-its-own-stat-type](#a-position-is-its-own-stat-type) gains a units sibling (its own *Positions (units)* graph) — an implementation reading, not asked |

⚠ Not built.

✅ Built 2026-11-12 — `inventory_ledgers.StockTransaction` around all 13 stock writers: the day's change rows (`inventory_stock_daily_changes`, inventory 00042) as the transaction's last upsert, after the door rows; a ledger write outside one is refused; a past day read backwards from today's batches; `FIELD_STAT_TYPE_QTY_POSITION = 5` is the units position. The order take: 12 → 13 statements, committed median +0.5 ms at one line, +0.9 ms at twenty ([OrderTransactionCreate.md](../../../audits/services/inventory_service/performances/OrderTransactionCreate.md#after-the-ready-fold-2026-11-12)); concurrent writers safe ([lock-order.md](../../../audits/services/inventory_service/concurrency/lock-order.md#the-stock-reports-are-every-stock-transactions-last-locks-2026-11-12)). Ready far back and root's year read 0.3–0.6 s at a busy year — open ([MetricData.md](../../../audits/services/inventory_service/performances/MetricData.md)).

✅ Built 2026-11-12 — the units position on screen: `QTY_POSITION` reads as the `unitsPosition` kind, written as units and drawn in its own *Positions (units)* / *Posisi (unit)* graph; positions are never added over time on screen — the headline and every row are the service's edges.

---

## the-order-status-moves-prototype-is-accepted

> Owner (Heri), in chat (2026-11-19): *"A"*, as recommended — to the Storybook prototype (`pages/analytic/orderMoves.stories.tsx`; screenshots: the Order picker, by day, by shop, a warehouse's view by seller, phone, and today's picker as BEFORE) of the order status moves his acceptance checklist records ([inventory/order.md](../../acceptances/inventory/order.md) rows 146, 154, 175, 202, 238, 297, 244, 302; [lost-is-a-metric-and-completed-is-not](../order/order_statistic_metric_decision.md#lost-is-a-metric-and-completed-is-not) 🔄 2026-11-18). Asked: **A** one metric with a count per move — one tick shows the whole flow, the Order menu grows by one; **B** seven metrics, one per move — the Order menu grows to twelve.

**The verdict.** ONE metric, **Order status moves** / *Perpindahan status pesanan* (`metrics/orders/moves`), under Order after the five, with seven counts and no money field: Confirmed · Back to pending · Picked · Handed over · Shipped · Problem · Completed — drawn as the prototype shows.

*(Not asked — the prototype's defaults, each from its decision:)*

| | from |
| --- | --- |
| a move is named by the status the order moved **to** (a resolve is a Completed; picked → pending is a Back to pending) | [the-order-metric-ids-name-what-moved](../order/order_statistic_metric_decision.md#the-order-metric-ids-name-what-moved) |
| each move counts on its own day | [a-fact-counts-on-the-day-it-happened](../order/order_statistic_metric_decision.md#a-fact-counts-on-the-day-it-happened) |
| groups and filters as the five; Created by = the order's creator | [the-four-group-by-team-shop-warehouse-user-and-time](../order/order_statistic_metric_decision.md#the-four-group-by-team-shop-warehouse-user-and-time), [a-metrics-user-is-the-orders-creator](../order/order_statistic_metric_decision.md#a-metrics-user-is-the-orders-creator) |
| a warehouse reads the orders it ships, every count (none is money) | [a-warehouse-reads-the-orders-it-ships](../order/order_statistic_metric_decision.md#a-warehouse-reads-the-orders-it-ships), [a-warehouse-sees-no-seller-money](../order/order_statistic_metric_decision.md#a-warehouse-sees-no-seller-money) |
| ticked whole; counted from the fold onward, no backfill | [a-metric-is-added-whole-for-now](#a-metric-is-added-whole-for-now), [the-order-metrics-count-from-the-fold-onward](../order/order_statistic_metric_decision.md#the-order-metrics-count-from-the-fold-onward) |
| the labels (en / id) | the prototype's wording, accepted with it |

⚠ Not built — the prototype only (backlog #84).

✅ Built 2026-11-19 — served live by selling_service (`metrics/orders/moves`, `OrderMovesMetric`): every `OrderStatusChanged` into processed, pending (from processed or picked — the placement is Order Created's), picked, shipping, shipped, problem or completed (a resolve too) folds +1 into its own `moves_*` row of `order_daily_reports` (migration 00052) on the move's Jakarta day, under the order's seller, its shop at the move, its shipping warehouse and its creator, no money; the reads, the day re-fold and a shop fix's −1 / +1 cover it with the five's machinery; no backfill. The Analytic picker reads the served descriptor; `orderMoves.stories.tsx` pins the live metric. Pinned by `order_analytic_moves_test.go` (each move named by where it went and on its own day, Created by = the creator, the seller / shipping warehouse / root read every count and another team nothing — on the Go response —, the headline the sum of its rows, the re-fold and the shop fix) and `TestRace_OrderMovesFold_TwoMovesOfOneOrderAndTwoOrdersOnOneDay`.

🔄 *(2026-11-20)* The owner's later word adds a figure: his acceptance checklist ([analytic/order_metric.md](../../acceptances/analytic/order_metric.md) given 14, 2026-11-19 16:19 — after this accept) has *disputes resolved shown*. **Disputes resolved** (problem → completed, on the resolve's Jakarta day) becomes its own count in Order status moves. *(Not asked — the build's default:)* *Completed* keeps counting resolves as accepted, so no figure already shown changes. Backlog #97.

✅ Built 2026-11-20 — Disputes resolved (backlog #97): Order status moves' 8th count **Disputes resolved** / *Sengketa selesai* (`disputes_resolved_count`, sortable) — a move into completed whose previous status row on the order's timeline is problem folds +1 into `moves_disputes_resolved` of `order_daily_reports` (migration 00053) on the resolve's Jakarta day, under the same seller, shop at the move, shipping warehouse and creator as its Completed, which still counts it, so no figure already shown changes; the re-fold rebuilds it from the timeline and a shop fix carries it −1 / +1; no backfill. Pinned by `TestOrderMovesFold_AResolveCountsAsDisputesResolvedAndAsCompleted` (a resolve one of each on its day, a shipped → completed a Completed only, a note between problem and completed changing nothing), `TestOrderMovesData_EachReaderReadsItsOwn` (the shipping warehouse reads and ranks by it, another team nothing), `TestOrderMovesData_TheHeadlineIsTheSumOfItsRows`, `TestOrderDayRefold_RebuildsTheMovesAsTheFoldWould` (a lost resolve rebuilt both ways), `TestOrderMetricFold_AShopFixCarriesAResolve`, `TestRace_OrderMovesFold_ResolvesAndACompleteOnOneDay`, and the stories `DisputesResolvedBesideCompleted` / `DisputesResolvedInIndonesian` (`orderMoves.stories.tsx`).

---

## a-cancelled-restock-takes-its-ordered-back-on-its-day

> Owner (Heri), in chat (2026-11-19): *"A"*, as recommended — to Q1 of the #85 composer prototype (`pages/analytic/restockPrototype.stories.tsx`, Restock widened before the accept per [the-inventory-metrics-prototype-is-accepted](#the-inventory-metrics-prototype-is-accepted) 🔄 2026-11-18): when a restock is cancelled, does *ordered* take it back on the cancel day? Example: 10 × Kaos ordered 7 Oct, cancelled 11 Oct. **A** yes — 11 Oct reads −10 / −Rp 460.000, *ordered* is what is still on order, as a transfer's cancel takes its *sent* back ([a-transfer-counts-each-side-on-its-own-day](#a-transfer-counts-each-side-on-its-own-day)) and an order cancel its warehouse fee ([a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-back-on-its-day](#a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-back-on-its-day)); **B** no — the create day keeps it and the cancel shows only in Finance.

**The verdict.** A cancel takes the restock's **units and value ordered** back, as negatives, on the **cancel day** (Jakarta); the create day and every day before the cancel stay as they were. Restock's *ordered* therefore reads what is still on order.

⚠ Not built — the prototype only (backlog #85).

✅ Built 2026-11-19 (backlog #85) — `RestockRequestCancel` takes the restock's units and value ordered back, every line, on the cancel's Jakarta day, in the cancel's own transaction (`inventory_v1/restock_metric_fold.go`, the door report — migration `00056`); the create day keeps its figure (`TestRestockBeforeAccept_ACancelTakesItsOrderedBackOnItsDay`: R5 +10 / +Rp 460.000 on 7 Oct, −10 / −Rp 460.000 on 11 Oct).

🔄 *(2026-12-22, owner A)* **Created is no longer taken back by a cancel** — a cancel is counted in Restock's own cancel fields on its day, and created keeps what was created: [the-restock-metric-is-the-owners-fourteen-fields](#the-restock-metric-is-the-owners-fourteen-fields).

---

## a-lost-box-that-turns-up-takes-its-lost-back-on-its-day

> Owner (Heri), in chat (2026-11-19): *"A"*, as recommended — to Q2 of the #85 composer prototype: a lost box that turns up is signed for as arrived ([a-late-lost-box-is-signed-for-as-arrived](../inventory/restock_decision.md#a-late-lost-box-is-signed-for-as-arrived)) — does *lost* take it back on the day it arrives? Example: 5 × Kemeja lost 5 Oct, signed for 18 Oct, accepted 19 Oct. **A** yes — 18 Oct reads lost −5 / −Rp 615.000, *lost* is what is still lost, and the accept counts as usual on 19 Oct; **B** no — the lost day keeps it and the same units also count as accepted.

**The verdict.** When a lost restock is signed for as arrived, its **units and value lost on the way** are taken back, as negatives, on the **arrival day** (Jakarta); the lost day stays as it was, and the accept counts as usual on its own day. Restock's *lost* therefore reads what is still lost.

⚠ Not built — the prototype only (backlog #85).

✅ Built 2026-11-19 (backlog #85) — `RestockRequestMarkLost` counts every line lost on the way on the lost day; `RestockRequestArrive` from lost takes it back on the sign's Jakarta day, an ordinary sign counts nothing, and the accept counts as usual on its own day (`TestRestockBeforeAccept_ALostBoxThatTurnsUpTakesItsLostBack`: R6 +5 / +Rp 615.000 on 5 Oct, −5 / −Rp 615.000 on 18 Oct, accepted 19 Oct).

🔄 *(2026-12-22, owner B)* **Lost leaves the Restock metric** — no lost field remains, so nothing is taken back; a lost box that turns up and is accepted counts as accepted: [the-restock-metric-is-the-owners-fourteen-fields](#the-restock-metric-is-the-owners-fourteen-fields).

---

## the-restock-before-the-accept-prototype-is-accepted

> Owner (Heri), in chat (2026-11-19): *"A"* to each question of the #85 composer prototype (`pages/analytic/restockPrototype.stories.tsx`; screenshots: the picker, by day table and graph, a warehouse change by warehouse, an edit by product, a warehouse's view by day, phone, and today's Restock as BEFORE), each *"as drawn"* — [a-cancelled-restock-takes-its-ordered-back-on-its-day](#a-cancelled-restock-takes-its-ordered-back-on-its-day), then [a-lost-box-that-turns-up-takes-its-lost-back-on-its-day](#a-lost-box-that-turns-up-takes-its-lost-back-on-its-day) — after being told the design would be recorded as accepted with the second answer.

**The verdict.** *Restock* widens as drawn — before the accept, per [the-inventory-metrics-prototype-is-accepted](#the-inventory-metrics-prototype-is-accepted) 🔄 2026-11-18 and the owner's restock checklist ([inventory/restock.md](../../acceptances/inventory/restock.md)):

| field (en / id) | its day |
| --- | --- |
| **Units ordered** / Unit dipesan, **Value ordered** / Nilai dipesan | the create day; an edit's difference (lines, warehouse, shipping cost — ongoing and arrived) on the edit day; a cancel takes it back on the cancel day |
| **Units lost on the way** / Unit hilang di jalan, **Value lost on the way** / Nilai hilang di jalan | the lost day; taken back on the day a lost box is signed for as arrived |
| the accepted four (units / value accepted, broken, missing) | unchanged — the accept day |
| **Courier COD** / Ongkir COD | the accept day, Terima's final figure |

*(Not asked — the prototype's defaults, each from its decision, README `accept85`:)* a warehouse change moves the units out of the old warehouse and into the new one on the edit day (checklist row 59); the value ordered is the restock's total (goods + the shipping its team paid), never the courier's COD; by product / supplier the shipping is spread over the units as the landed price spreads it; no count of restocks; groups and filters unchanged; a warehouse reads the units and the COD it paid, never a value; the labels are the prototype's wording, accepted with it.

⚠ Not built — the prototype only (backlog #85).

✅ Built 2026-11-19 (backlog #85) — LIVE: `InventoryRestockMetric` serves Units / Value ordered, Units / Value lost on the way, the accepted four and Courier COD (`cod_amount`), each on its day as the table above, folded by the restock's create, edit, cancel, lost, sign and accept in their own transactions into the door report the accept already writes (`inventory_door_daily_reports`, migration `00056` — [inventory rpc.md](../../services/inventory_service/rpc.md#restock-before-the-accept--ordered-lost-on-the-way-and-the-couriers-cod-built-2026-11-19-backlog-85)): an edit's difference per key (a warehouse change −/+ under the two warehouses on the edit day), the shipping and the COD spread over the units ordered, a warehouse caller's data carrying no value (the COD it reads); counted from the build, no history replayed (as `00042`'s door rows). The screen reads the served descriptor and the prototype gate is gone; its stories are the live metric's (`pages/analytic/restock.stories.tsx`, 15). Pinned by `restock_metric_before_accept_test.go` (R1–R7 through the real writes, every October day as accepted) and `restock_metric_race_test.go`.

---

## a-warehouse-reads-the-newest-counts-as-accepted

> Owner (Heri), in chat (2026-11-20): *"A"*, as recommended — to: *"On the 19th you approved these pictures (`accepts/accept84/06_warehouse_view_by_seller.png`, `accepts/accept85/08_warehouse_view_by_day.png`), where a warehouse sees every count of the orders it ships, plus restock units and the COD it paid, never values. That afternoon, hfrada's checklist rows for the same counts named only the selling team. **A** keep it as approved, and add the warehouse to those checklist rows — the warehouse already sees every one of these statuses on its own order list; **B** narrow it — a warehouse sees only Confirmed, Back to pending, Picked and Handed over in Order status moves, and in Restock no longer sees Units ordered, Lost on the way or Courier COD."*

**The verdict.** What a warehouse reads stays as accepted ([the-order-status-moves-prototype-is-accepted](#the-order-status-moves-prototype-is-accepted), [the-restock-before-the-accept-prototype-is-accepted](#the-restock-before-the-accept-prototype-is-accepted)): in *Order status moves* every count of the orders it ships (now also *Disputes resolved*); in *Restock* the units and the courier COD it paid, never a value. His acceptance rows gain the role on his word: [analytic/order_metric.md](../../acceptances/analytic/order_metric.md) givens 11–14 and [analytic/inventory_metric.md](../../acceptances/analytic/inventory_metric.md) givens 9–12 now read `selling:all` · `warehouse:all` (their statuses unchanged).

✅ Built — nothing to change: the live code already serves this (#84, #85, #97).

---

## the-expense-metric-shows-each-type-not-the-three-summaries

> Owner (Heri), in chat (2026-11-20): *"B"*, as recommended (pictures `D:/hermes/profiles/revamp_dev/accepts/q107/` — 01 as built, 02 the mock of B) — to: *"Analytic's Biaya now shows 26 figures. Three of the older ones repeat the new types: Uang masuk, Prive and Setoran modal. In Indonesian, Setoran modal appears twice. The table scrolls sideways inside its box; the page itself still fits. **B** hide those 3 older figures — the type figures and the total already cover them, and the duplicate name goes away; 23 figures; **A** keep all 26 as built; **C** add a picker so you choose which figures to show — a new pattern, its own design."*

**The verdict.** Analytic's *Expenses* metric shows the four groups, the 18 types and the total (23 figures); the three #99 summaries — `money_in`, `capital_out`, `capital_in` — are not offered on the screen (the catalogue leaves them out; the proto keeps them, so nothing on the wire changes). The 18 types and the total ([the-expense-prototype-is-accepted](#the-expense-prototype-is-accepted) 🔄 2026-11-20) say the same money once.

⚠ Not built (backlog #107).

✅ Built 2026-11-20 (backlog #107) — the catalogue leaves the three #99 summaries out of *Expenses* (`EXPENSE_SUMMARIES_NOT_SHOWN` in `frontend/src/features/analytic/catalogue.ts`): the screen offers the four groups, the total and the 18 types — 23 headline cards, 23 columns, 23 sorts — and a link sorted by `money_in`, `capital_out` or `capital_in` opens on the default sort. The proto, expense_service and its answer are unchanged (`EXPENSES_AS_SERVED` keeps every field; the Storybook stub answers with it, as the server does); Finance's Account changes keeps its own `money_in`. At 1440 beside the open sidebar the page fits (1141 px) and the table scrolls in its own box (2154 px en, 2014 px id). Pinned by the stories *Not the three summaries · English* / *· Indonesian* (`pages/analytic/expense.stories.tsx` — the answer carries the three, none shows; *Setoran modal* heads one column in Indonesian) and *A link sorted by a summary opens on the default sort*, each red when one summary is put back.

---

## analytic-opens-on-the-teams-default-report

> Owner, in revamp_dev's desktop chat (2026-11-30): *"in page analytic in selling and warehouse, add default selected metric, and if we custom it, saved in localstorage so the view stay if it refreshed"* — then (2026-12-01) **"A"**, as recommended, to *"what should Analytic show by default, before anything is saved?"* (the period stays the last 30 days): **A** a selling team grouped by *Shop* with *Orders created*, most orders first, a warehouse *Daily* with *Orders created* (the orders it ships), newest day first; B both *Daily* with *Orders created*; C selling by *Shop* with *Orders created* + *Settlement*, a warehouse *Daily* with *Orders created* + *Ready stock*.
> It also settles the backlog's waiting row *"A warehouse team's first open of Analytic reads the group Shop"* (the tester's
> note `e2e_report/tester/20261201-024000-note-filter-accounts-given-10-closed.md`) — with *Daily*, not that row's options
> (A *Gudang*, B *Tim penjual*, C leave it).

**The verdict.** A bare `/analytic` — the menu's entry, no report in the link, nothing remembered
([the-last-report-is-remembered-on-the-device](#the-last-report-is-remembered-on-the-device)) — opens on the team's
default report instead of the empty *Add a metric to start* hint. Orders created is the one metric both team types read;
a warehouse reads its counts only ([a-warehouse-sees-no-seller-money](../order/order_statistic_metric_decision.md#a-warehouse-sees-no-seller-money)).

```mermaid
flowchart LR
  m["menu - /analytic, no report in the link"] --> r{"a report remembered?"}
  r -->|"yes"| v["the remembered report"]
  r -->|"no"| t{"team type"}
  t -->|"selling"| s["group Shop - Orders created - most orders first - 30 days"]
  t -->|"warehouse"| w["group Daily - Orders created - newest day first - 30 days"]
  t -->|"root, admin"| e["no metric - the add-a-metric hint, as today"]
```

**The spec.**

| | |
| --- | --- |
| selling | `?g=shop&m=metrics/orders/created&r=30d` — sorted by `created_count`, largest first (the default sort of an id group) |
| warehouse | `?g=daily&m=metrics/orders/created&r=30d` — newest day first (the default sort of a time group) |
| root, admin | no default — the empty report and its hint, as before |
| the link | rewritten in place to the report it opened on, so *Open in new tab* and a sent link carry it ([the-report-lives-in-the-url](#the-report-lives-in-the-url)) |
| a link carrying a report | opens exactly that report — the default never overrides one |
| what is given up | the empty first open; a person who wants another first view changes it once and it is remembered |

**What it amends.** [the-report-lives-in-the-url](#the-report-lives-in-the-url) — a bare link is no longer the empty
report. `docs/acceptances/analytic/report.md` given 1's then *"hint to add a metric shown"* now contradicts it for a
selling team — reported to the owner, the row left alone (an acceptance row is written only with him).

**What it does NOT settle.** A default for root or the admin team; any default filter.

⛔ Not built — backlog #187.

🔄 *(2026-12-01, owner, later the same morning)* **A warehouse's default is grouped by *Penjual*, not *Daily*.** In revamp_dev's chat "Root user managing other teams' orders", asked the backlog's earlier waiting row *"what should a warehouse team's first open of Analytic be?"* (A *Gudang* — recommended; **B *Tim penjual***, the selling teams it ships for; C leave it), the owner answered *"B"*. This is his later word, so the spec's *warehouse* row becomes `?g=team&m=metrics/orders/created&r=30d`: *Orders created* grouped by the seller (`GROUP_TYPE_TEAM`, which `metrics/orders/created` supports), sorted by an id group's default sort for a warehouse reader (`defaultSort(…, readerIsWarehouse)`). The mermaid's warehouse branch reads the same. Selling, root and admin are unchanged. ⛔ Not built: #187 is building the Daily version, so fold this into #187 before its snapshot, or build it right after (backlog #188).

🔄 *(2026-12-01, owner, in revamp_dev's desktop chat "Discuss root statistic")* **The root team opens on *Daily* with *Orders created*, every team together.** He asked *"can we have all first without team grouped?"* (against a proposed *Tim penjual* grouping), then answered **"A"**, as recommended, to *"what should root's first view show?"* (the period stays the last 30 days): **A** *Daily* with *Orders created*, newest day first; B *Daily* with *Orders created* + *Settlement*; C *Monthly* with *Orders created*. So the spec's *root, admin* row splits: the **root team** (`TEAM_TYPE_ROOT` — Root and the System Administrator alike) opens on `?g=daily&m=metrics/orders/created&r=30d`, newest day first — one row per day with every team's orders added together (the root team reads every team's figures), the headline the total of all teams, its money columns shown (root keeps every figure); one selling team or warehouse is a *Tim penjual* / *Gudang* filter away. *Reset to default* on the root team goes back to this report, not the empty one ([the-last-report-is-remembered-on-the-device](#the-last-report-is-remembered-on-the-device)'s *root, admin* row). ⚠ *My reading, not asked:* the **admin team** (`TEAM_TYPE_ADMIN`) keeps no default — its own Analytic reads its own team only (only the root team crosses teams), so an every-team default would show it nothing. The mermaid's *root, admin* branch reads the same. ⛔ Not built — backlog #189: folded into #187 if it is not yet snapshotted, else right after #187 / #188 (same file).

✅ **Built 2026-12-01 — #188 and #189 together** (on top of #187's snapshot, which went out with the Daily warehouse default): `features/analytic/remembered.ts` `DEFAULT_GROUP` — selling `shop`, warehouse `team`, root team `daily`, each with *Orders created* over 30 days; the admin team (and an unknown team) none, so it keeps the empty report. The sort is the page's default for the group (`defaultSort`): an id group by `created_count`, largest first — a warehouse is never given the money fields —, a time group newest day first. *Reset to default* on the root team goes back to its Daily report. Tests: unit `remembered.test.ts` (18); stories `Pages/Analytic/Remembered` `AWarehouseOpensOnOrdersBySeller`, `TheRootTeamOpensOnEveryTeamsOrdersByDay`, `TheRootTeamsDefaultNamesNoTeam` (every figure asked as the root team, no seller or warehouse filter), `TheRootTeamsResetGoesBackToItsDefault`, `TheAdminTeamStillOpensEmpty` — the first four and `AnotherTeamsReportIsNotOpened` red with the old defaults.

---

## the-last-report-is-remembered-on-the-device

> The owner's request above ([analytic-opens-on-the-teams-default-report](#analytic-opens-on-the-teams-default-report)): *"if we custom it, saved in localstorage so the view stay if it refreshed"*. The spec below was proposed with that question (*"tell me if any point is wrong"*) and accepted with the same **"A"**, unchanged. It follows [the-label-settings-are-remembered](../../technical/frontend/restock_decision.md#the-label-settings-are-remembered).

**The verdict.** The report a person builds on Analytic is saved on the device, by itself, on every change, and opened
again from the menu — per person and per team. A refresh already kept it (the link carries it); now a new visit does too.

```mermaid
flowchart LR
  c["a change - metric, group, filter, sort, view"] --> l["the link"]
  c --> d{"equal to the team default?"}
  d -->|"no"| s["stored - analytic.report.v1 user team"]
  d -->|"yes"| f["nothing stored - the stored one forgotten"]
  o["menu - bare /analytic"] --> s
  x["Reset to default"] --> f
```

**The spec.**

| | |
| --- | --- |
| where | this device's local storage, one entry per person per team — `analytic.report.v1:<user id>:<team id>`; a team's filters name its own shops and accounts |
| when | on every change the person makes — there is no Save |
| what | the group, the metrics, the period, the filters, the sort, table or graph, rows per page — never the page, which starts at 1 |
| only a custom view | a report equal to the team's default stores nothing and forgets a stored one, so a later change of the default reaches whoever never changed it |
| a link wins | a link carrying a report (a refresh, a sent link, *Open in new tab*) opens exactly that report; only a bare `/analytic` opens the remembered one |
| reset | a button puts the team's default back and forgets the stored view |
| root, admin | remembered too; with no default, reset goes back to the empty report |
| safe | storage missing or refusing leaves the page on the default; a stored report is read as forgivingly as a link — a metric gone is dropped |

*(Not asked — the build's defaults: opening a link is not a change, so it never overwrites the remembered report; the
button reads* Reset to default */* Kembalikan default *and shows while the report is not the team's default.)*

**What it amends.** [the-report-lives-in-the-url](#the-report-lives-in-the-url) — the link stays the report's state;
the device only says which report a bare link opens.

**What it does NOT settle.** Saving a report under a name; carrying it to another device or account.

⛔ Not built — backlog #187.

---

## a-root-teams-expense-counts-in-the-totals-not-the-team-rows

> Owner, in revamp_dev's desktop chat "Discuss root statistic" (2026-12-01): **"A"**, as recommended, to the backlog's waiting row *"where should head office's own expenses show up in Analytic › Expenses?"* (#176) — **A** keep it so: the totals carry it, the by-Seller and by-Warehouse tables stay the teams', headline = rows still holds; B under *Seller* as the root team's own row (a fold change + refold; a non-seller under Seller); C a key-0 *Kantor pusat* row (needs telling it apart from a warehouse's expenses, also seller 0).

**The verdict.** An expense the root team records for itself ([the-root-team-manages-its-own-and-every-teams-money](../financial_account/context_decision.md#the-root-team-manages-its-own-and-every-teams-money)) is stored with seller 0 and warehouse 0 and stays so. It counts wherever a read is not split by team; the team breakdowns are the teams' alone.

| read | a root-team expense |
| --- | --- |
| ungrouped headline, Daily / Weekly / Monthly / Yearly, by person (*Dibuat oleh*) | counted |
| by Seller, by Warehouse | no row — and the headline beside them counts only that group's rows ([the-headline-is-the-sum-of-its-rows](#the-headline-is-the-sum-of-its-rows), `rows_group`), so it is left out there too |
| what is given up | head office's costs have no row of their own in a team breakdown; read them from the Daily or by-person table, or the root team's *Biaya* list |

No build — this is what #176 shipped. ⚠ No test names a root-team expense yet: the headline tests (`metric_data_test.go`, by Seller / by Warehouse / ungrouped / by month) use a seller's and a warehouse's expense; the same seller-0 / warehouse-0 path carries the root team's.

---

## the-analytic-report-downloads-as-excel

> Owner (Heri), in revamp_dev's desktop chat (2026-12-11): *"Can we add feature Download Csv"* on the Analytic page — shown the rule every report export follows ([a-report-export-is-the-whole-view-as-a-file](../../technical/frontend/context_decision.md#a-report-export-is-the-whole-view-as-a-file)) and the Indonesian-Excel separator catch, he asked *"can we export as excel ?"*; told that the other reports' Excel is written by their one service, while an Analytic report joins up to five services' metrics in the browser, and asked *"Where to make the Excel: **A** (recommended): in the browser, from the reads the page already makes — it fetches every row, not just the page on screen, and writes one sheet with the screen's columns and headings, money and quantities as real numbers; it works for any mix of metrics without touching the five services; it adds one small Excel-writing library to the frontend, loaded only when you press the button. **B**: on the servers, like the other reports — each of the five services gets an export for its metrics, plus a step that joins them into one file; about five times the work, and every new metric needs its own export. **C**: CSV after all."*, he answered: **"but creating file is not came from backend, its generating from frontend, and frontend iterate over page until all data exported"** — A, as recommended, in his own words.

**The verdict.** The Analytic report downloads as an **Excel file made in the browser**: the frontend reads the report **page after page until every row is in**, then writes the file. No server export, no new RPC; one small Excel-writing library joins the frontend (his pick approves it), loaded only when the button is pressed.

| point | rule |
| --- | --- |
| the file | owner: Excel (.xlsx), generated in the frontend |
| how it is filled | owner: the frontend iterates over the report's pages until all of it is read — the same reads the table makes |
| what it holds | the whole view ([a-report-export-is-the-whole-view-as-a-file](../../technical/frontend/context_decision.md#a-report-export-is-the-whole-view-as-a-file)): every metric picked, every row the period, group and filters hold — a time group every period of the window, as the table draws it — in the screen's sort, with the screen's columns and headings in the app's language |
| the figures | as that rule says: exact (the screen rounds, the file does not); ⚠ my spec: money and quantities written as numbers, so Excel can sum them; a warehouse team's hidden fields stay out, as on screen |
| the button | ⚠ my spec: **Ekspor** in the header, like the other reports ([export-is-a-header-action](../../technical/frontend/warehouse_order_list_decision.md#export-is-a-header-action)); while it reads, the rows read so far and a cancel; a failed read stops with the usual error and no file |
| the sheet | ⚠ my spec: one sheet; the file named for the report and its period (the build's exact name) |

*(Not asked — the build's defaults: every ⚠ row above. The owner may change any of them.)*

⛔ **Not built — backlog #377** (card t_36c34e7a).

✅ **Built 2026-12-11 — #377** (card t_36c34e7a; *built, e2e pending* — the tester tests it next). Analytic's header has **Ekspor** — a labelled button on a desktop, its icon on a phone (`HeaderActions`). Pressed, the frontend reads the report as composed — group, metrics, filters, the screen's sort — with the table's own reads (`loadReport`, 200 rows a page, the most a MetricSearch page takes), the headline once with the first page, until a page says none follows (`features/analytic/export.ts` `readWholeReport`); it names each page's rows with the table's own lookups (`pages/analytic/format.ts` `fetchKeyNames`, through the by-ids reads' options objects, so they share the screen's cache), then writes ONE .xlsx in the browser (`lib/xlsxFile.ts`) and downloads it (`pages/analytic/useReportExport.ts`, `exportSheet.ts`). Under the title while it runs: *Membaca laporan — N baris sejauh ini*, then *Menyusun file — N baris*, and **Batal** (`components/ExportProgress.tsx`). The build's defaults, beside the ⚠ rows above (*Not asked — the build's defaults*):

| point | built |
| --- | --- |
| the library | **excel-builder-vanilla** 5.4.0 (MIT, maintained; one dependency, fflate) — its own chunk (`vite.config.ts` `manualChunks` → `xlsx`), loaded on the press (a dynamic import, out of every page's first paint); ~51 KB minified / ~17 KB gzipped. Measured against write-excel-file 4.1.12: 76 KB / 21 KB, and ~35 node-only packages installed beside it |
| the sheet | one sheet, *Analitik* / *Analytic*; the header row is the table's headings in the app's language; the first column names each row as the table does (a shop's name, *1 Okt 2026*, *Minggu …*), headed by the group or *Periode*; every figure the number itself, exact; a ratio the exact ratio under a `0.00%` display; a figure the screen reads "—" an empty cell, never 0 |
| no total row | the screen's table has none (the headline is its cards above), and the server-made exports add a Total only where the screen's table ends with one |
| the file's name | `<report>-<group>-<from>-<to>.xlsx` in the app's language — `analitik-toko-2026-11-12-2026-12-11.xlsx` |
| a warehouse | the columns its headline came back with (`answeredFields`) — no seller money in its file, as on its screen |
| Batal, or leaving the page | stops it at once: no file, no toast; an answer still on its way is dropped |
| a failed read, or a failed name lookup | the app's error toast (*Ekspor tidak dapat diselesaikan* + the error), no file — a file of `#<id>` rows is not the report |
| a team the admin monitors | keeps Ekspor — it only reads ([monitoring-keeps-what-only-reads](../../technical/frontend/context_decision.md#monitoring-keeps-what-only-reads)) |
| off | while no metric is picked, or the range is refused (over a year) |
| a row that moves across a page's edge while it reads | written once, where it was first read |

Pinned by unit tests (`features/analytic/export.test.ts`, `pages/analytic/exportSheet.test.ts`, `pages/analytic/format.test.ts`, `lib/xlsxFile.test.ts` — the file opened back from its zip) and *Pages/Every Team/Analytic/Export* (450 shops over three pages, every row in the file; progress and Batal; a failed read; a warehouse; a phone).

🔄 *(2026-12-12)* **The file's headings become two rows** with the screen's — each metric's name merged over its fields: [the-analytic-table-heads-each-metric-over-its-fields](#the-analytic-table-heads-each-metric-over-its-fields) (backlog #417).

---

## the-analytic-table-heads-each-metric-over-its-fields

> Owner (Heri), in revamp_dev's desktop chat (2026-12-12): *"we need refine easy view table in metric context, each metric bring the field, so in table we have table header first metric name and the field"*, with his example:
>
> ```
> | 	restock 		| 	ready stock		|
> | ongoing | accepted | broken 	| unit on hand | stock value 	|
> ```
>
> His own instruction — no options asked.

**The verdict.** The Analytic table's heading is **two rows**: the first names each **metric** once, across its fields; the second names each **field** under it.

| point | rule |
| --- | --- |
| the two rows | owner: the metric's name on top, spanning its fields; the fields under it |
| the group column | ⚠ my spec: *Periode* / *Toko* / … spans both rows |
| a field's heading | ⚠ my spec: under its metric it drops the words the metric already says — *Orders created*: *Count · Total · MP total*, not *Orders created · Created total · Created MP total*; a field with nothing to drop keeps today's words |
| two lines at most | each heading, on either row, as [one-context-per-column-and-never-three-lines](../../technical/frontend/context_decision.md#one-context-per-column-and-never-three-lines) |
| sorting | ⚠ my spec: unchanged — on the field headings |
| between metrics | ⚠ my spec: a thin rule between one metric's columns and the next |
| a phone | ⚠ my spec: each row's block groups its figures under the metric's name, a small muted subheading, with the short field names |
| the Excel | ⚠ my spec: the same two heading rows — the metric's name merged across its fields, the group heading merged down both — since the file carries the screen's headings ([the-analytic-report-downloads-as-excel](#the-analytic-report-downloads-as-excel)) |

*(Not asked — the build's defaults: every ⚠ row above. The owner may change any of them.)*

⛔ **Not built — backlog #417** (card t_0cfed379).

✅ **Built 2026-12-12 — #417** (card t_0cfed379; *built, e2e pending* — the tester tests it next). The Analytic table's heading is **two rows** (`pages/analytic/components/ReportTable.tsx`, read from one builder, `pages/analytic/format.ts` `metricHeadings`): each metric's name once, spanning its fields (`colSpan`; test id `analytic-head-metric-<metric slug>`), its fields under it in short words; the group's column (*Periode*, *Toko*, …) spans both rows; the sort stays on the field headings, with the same sort ids and test ids (`analytic-sort-<field>`). The Excel file carries the same two heading rows (`exportSheet.ts` → `lib/xlsxFile.ts` heading groups). The build's defaults, beside the ⚠ rows above (*Not asked — the build's defaults*):

| point | built |
| --- | --- |
| the short words | `analytic.fieldShort.<metric>.<field>` (en + id), only for fields whose words the metric's name already says: the five order metrics *Count · Total · MP total* / *Jumlah · Total · Total MP*; Lost stock *Units · Amount* / *Unit · Nilai*; Warehouse fee *Transactions · Amount* / *Transaksi · Jumlah*; Expenses' total *Total*; Account changes' net *Net* / *Bersih*. A field whose every word the metric says reads *Amount* / *Jumlah* (Ads expense's one field, *Ads spend* / *Biaya iklan*). Every other field keeps today's words — Restock, Transfer, Returned stock, Order status moves, Settlement, Settlement by type, Change types, Expenses' kinds, and its types in Biaya's own words |
| Ready stock | keeps *Units on hand · Stock value* under *Ready stock*, as the owner's own example draws them |
| the metric's name | at its columns' start, beside the rule, bold like every heading, at most two lines (the same `inTwoLines` as the fields); held in view while a wide metric's columns scroll past (sticky inside its heading) — centred, Expenses' name sat off-screen over its 33 figures at 1440 and the first heading row read empty |
| the thin rule | a 1 px line (the `border` colour) opening each metric's columns — its name, its first field, its first figure on every row; the first metric's too, so the row names stand apart from the figures |
| a phone | each row's block: the metric's name as a small muted subheading (`xs`, semibold, `fg.muted`; test id `analytic-sub-metric-<metric slug>` inside the row's block — not `analytic-row-…`, which names the rows), its figures under it in the short words |
| the Excel | two header rows: each metric's name on the first, merged across its fields, at their start as on screen (a one-field metric's needs no merge); the fields on the second; the group's heading merged down both; a name wider than its columns widens them evenly |
| the headline cards, the graphs, the phone's sort list | keep the full labels — no metric's name stands above them there |
| the width | unchanged: Account changes by account (the account and 13 figures) at 1440 beside the open sidebar measured 1380 px in a 1141 px box with one heading row and with two — it scrolls inside its own box, as before, and the page does not |

Pinned by unit tests (`pages/analytic/metricHeadings.test.ts` — spans, the order picked, a one-field metric, a warehouse's fields, the fallback, both languages, every short key a real field; `exportSheet.test.ts`; `lib/xlsxFile.test.ts` — the file opened back from its zip: the two rows, the merges, the widths) and stories (*Pages/Every Team/Analytic/Two-row headings* — several metrics in both languages, a one-field metric by day, fourteen columns at 1440 beside the sidebar, a wide metric's name in view while its columns scroll, the phone in both languages; *Headings* now measures both rows at most two lines).

🔄 *(2026-12-14)* **A metric's name is centred over its fields.** Owner, in revamp_dev's desktop chat: *"next is my correction about analytic table header for metric, its centered, not align to left"*. It reverses #417's build default — the name at its columns' start, beside the rule (chosen so a wide metric's name stayed in view). ⚠ *my spec:* a metric wider than the screen (Expenses by day) has its name centred on the part of its columns in view, still held in view while they scroll; the Excel's merged metric headings are centred too, as the file carries the screen's headings. ✅ Built in that chat the same day — backlog #447 (card t_eafc5ca6): `ReportTable.tsx`, `lib/xlsxFile.ts`, their story and test.

---

## a-composite-metric-reads-another-services-metric-through-rpc

> Owner (2026-12-16), in revamp_dev's desktop chat, during the `san_analytic` design
> ([its decisions](../../technical/packages/san_analytic/context_decision.md)), showing a composite metric built from two
> others — *"this just explain how flexibility. not real name"*: an `AssetMetric` whose query `FULL JOIN`s
> `readyStock.Select([ReadyStockMetric_Amount]).Query()` and `balance.Select([BalanceMetric_Balance]).Query()` and adds
> the two. The reply's critique: the join reads two services' tables in one statement (CLAUDE.md HARD RULE 3 — a service
> owns its data); §Composite Metric ? of [rpc_provide.md](./rpc_provide.md) is empty; a composite needs matching keys
> and a stat type of its own. Then Q8 (*Where can a composite metric take its parts from? A (recommended): from its own
> service only — built as sketched, declared as its own metric; a figure across services waits for the §Composite Metric ?
> design; B: across services, through RPC — the composite's service calls the other service's `MetricData` for the same
> keys and adds them in Go, no table crossed, but it cannot rank by the combined figure without reading every key from
> both, which gets slow as data grows; C: across services through a SQL join, as sketched — runs today on the one shared
> database, but reverses HARD RULE 3 and "each service serves its own metrics"*): **"B. slow when data grown is right, so
> we carefully of that, and its just implement if we do really need complexed metric"** — **against my recommendation**
> (A).

**The verdict.** A composite metric — a figure computed from other metrics — is a metric of its own, declared in ONE
service. A part that lives in ANOTHER service is read through that service's `MetricData` RPC, for the same keys and
filters, and combined in Go; no service ever joins another service's tables. It is built only when a complex metric is
really needed — none is now — and its cost as the data grows is weighed before it ships.

```mermaid
sequenceDiagram
  participant UI as Analytic screen
  participant A as service A - owns the composite Z
  participant B as service B
  UI->>A: MetricData - Z, keys, filters
  A->>A: its own part X - its own tables
  A->>B: MetricData - part Y, the same keys and filters
  B-->>A: Y per key
  A-->>UI: Z per key = X + Y, added in Go
```

| Point | Settled as |
| --- | --- |
| what it is | a metric message of its own in one service — its own `metric_id`, filters and groups that every part supports, its own `field_stat_type` |
| a part in another service | read through that service's `MetricData` RPC for the same keys and filters, combined in Go — never a SQL join across services (HARD RULE 3 stands) |
| a part in the same service | ⚠ My reading — the owner may correct it: joined in SQL from the sibling metrics' `Select(...).Query()`, as the owner's sketch, since no service boundary is crossed |
| ranking by the composite | needs every key's figure from the other service (no paging there) — the owner's *"slow when data grown is right, so we carefully of that"*. ⚠ My reading: measured at volume before such a metric ships, and the figure told to the owner |
| when it is built | *"just implement if we do really need complexed metric"* — only when a real composite is asked for; nothing is built now |
| what is given up | availability: when the other service is down, the composite cannot answer; and one query's speed — a cross-service composite is at least two reads plus the Go step |

**What it amends.** Fills the empty §Composite Metric ? of [rpc_provide.md](./rpc_provide.md) (the owner's doc — not
edited). It does not change [the-pattern-replaces-the-shipped-analytics](#the-pattern-replaces-the-shipped-analytics):
each service still serves its own metrics; a composite's service only ASKS the other.

**What it does NOT settle**
- the first composite metric — none is named: the owner's `AssetMetric` / `ReadyStockMetric` / `BalanceMetric` TEACH THE
  PATTERN, they are not a use case (*"this just explain how flexibility. not real name"*, then *"i teach the pattern, not
  use case"*) — no real metric, service or pairing is implied by them
- how a cross-service composite fits the generated `san_analytic` interface, whose sort and answer run over ONE query
  (its figures come from Go, not SQL) — designed with the first composite
- whether a fold (each service publishing, the composite's service keeping its own copy — the proposal in
  [context_clarify.md](./context_clarify.md#name-the-coupling-not-the-benefit)) replaces the RPC once one proves slow

⛔ Not built, and no card: it waits for the first composite metric asked for. The `san_analytic` cards (#464–#469)
are unchanged by it.

🔄 *(2026-12-16)* **No composite metric for now — the pattern is kept for later.** Asked to explain *how a composite
fits the generated interface*, the reply laid it out: a normal metric ranks and fills inside ONE SQL statement (the
generated `ORDER BY … LIMIT` and `WHERE key IN …` over the metric's `Query()`); a cross-service composite has half its
figures in a Go map from the other service's `MetricData`, so there is no single query. **Filling** a page is cheap (the
page's keys, one RPC of ≤ 200 keys, added in Go); **ranking** needs every key from the other service — by warehouse ~50
keys = 1 RPC, by shop ~500 = 3, by product ~5,000 = 25 RPCs and a Go sort, again on every page. Three ways, chosen when
the first composite is named: **(1, recommended)** the composite is fill-only (no `can_sort`), the table ranked by one
of its parts in that part's own SQL, the composite computed for the rows shown — a *fill from Go* hook beside `Query()`;
**(2)** the generated code ranks in Go over every key, with a key cap; **(3)** a fold — the composite's service keeps its
own copy of the other part from events, so it is SQL again and fully sortable. Owner: **"for now, we dont use composite
metric, but later, i think thats the pattern"**. ⚠ My reading — the owner may correct it: no composite metric is built
or planned now; when one is needed, it follows this explanation (parts through RPC, filled per page in Go, one of the
three ways picked by its size), and the choice among (1)–(3) is asked then.

---

## analytic-gains-a-hutang-and-piutang-category

> In chat *(owner, 2026-12-21)* — his scenario, `revamp_dev`'s desktop chat: *"lets create new acceptance. we must have
> metric category `Hutang & Piutang`. it have 2 metric: 1. Hutang — Hutang Awal, Hutang Akhir, Perubahan Hutang;
> 2. Piutang — Piutang Awal, Piutang Akhir, Perubahan Piutang. it can be grouped: daily, monthly, yearly, team"*. Then,
> `revamp_dev`'s Telegram chat: *"A"*, as recommended, to: *"grouped by team, which team is each row? A the OTHER team of
> each pair, the same rows as Kewajiban ▸ Piutang & Hutang · B Analitik's existing split (Team = seller teams, Warehouse
> its own group) · C your own team only, one row"*.

**The verdict.** Analitik gains a sixth category, **Hutang & Piutang**, after *Finance*, with two metrics:
**Hutang** (*Hutang Awal* · *Hutang Akhir* · *Perubahan Hutang*) and **Piutang** (*Piutang Awal* · *Piutang Akhir* ·
*Perubahan Piutang*), groupable **daily · monthly · yearly · team**. Grouped by **team**, each row is the **other team of
a pair** — the rows of *Kewajiban ▸ Piutang & Hutang*: a seller sees one row per warehouse, a warehouse one row per
seller, each with what that team owes you (Piutang) and what you owe it (Hutang).

Applied without asking (each already decided):
- Piutang is what other teams owe you, Hutang what you owe them; a pair counts on ONE side only, by its net — as the
  Piutang & Hutang page ([the-grain-is-the-team-pair](../balance/context_decision.md#the-grain-is-the-team-pair)).
- *Awal* and *Akhir* are the position at the period's two edges and are never summed across periods; *Perubahan* =
  *Akhir* − *Awal* — the shape of Finance's *Account changes*
  ([financial-accounts-serve-their-changes-and-their-types](#financial-accounts-serve-their-changes-and-their-types)).
- Days are Jakarta days ([the-liability-day-is-the-jakarta-day](../balance/context_decision.md#the-liability-day-is-the-jakarta-day)).
- Who reads it: the owners and admins of selling and warehouse teams, as the Kewajiban menu
  ([liability-is-its-own-menu-of-three](../../technical/frontend/liability_list_decision.md#liability-is-its-own-menu-of-three)).
- The source: liability_service already works a team's position out at the end of any day (`LiabilityPositionAsOf`,
  `backend/services/liability_service/liability_v1/position_as_of.go`), so history needs no backfill; the build is
  liability_service's Analytic read, then a Storybook prototype for his accept, then live — as Finance came in
  ([analytic-gains-a-finance-category](#analytic-gains-a-finance-category)).

**(Not asked yet)** what the root team reads (it has no Kewajiban of its own: every team's, or none) — asked next.

⛔ Not built — backlog #506. Acceptance: [liability_metric.md](../../acceptances/analytic/liability_metric.md) givens 1–13 (owner A to the candidate checks, 2026-12-21).

🔄 *(2026-12-21)* **The root team reads every team's — owner B**, against my recommendation. `revamp_dev`'s Telegram chat: *"B"* — to: *"what the root team sees in Hutang & Piutang (it has no debts of its own and no Kewajiban menu): A nothing, the category not shown to root, as the Kewajiban menu and Finance · B every team's — grouped by team, one row per team with that team's total Hutang and Piutang; a different row shape from the teams' own view, more to build"*. So root's Hutang & Piutang reads **every team**: grouped by team, a row is **a team** (each selling team and warehouse) with its own total Hutang and Piutang — the pairs are not shown to root; grouped by day / month / year, the totals of every team. This matches root's global reach on liabilities ([terms-are-team-scoped-root-is-global](../balance/context_decision.md#terms-are-team-scoped-root-is-global)). The *(Not asked yet)* line above is answered by this.

🔄 *(2026-12-21)* **Weekly too — owner.** `revamp_dev`'s Telegram chat, on the candidate checks (which had left *weekly* out as not in his list): *"Weekly too"*. The groups are **daily · weekly · monthly · yearly · team**; a week is Monday to Sunday, Jakarta ([a-week-is-monday-to-sunday-jakarta](#a-week-is-monday-to-sunday-jakarta)), its *Awal* the position at the end of the Sunday before.

🔄 *(2026-12-21, backlog #506)* **Server and prototype built — awaiting the owner's accept.** liability_service serves `LiabilityAnalyticService` MetricSearch / MetricData (`proto/warehouse/liability/v1/liability_analytic.proto`): `metrics/liabilities/payable` (Hutang) and `metrics/liabilities/receivable` (Piutang), each Awal / Akhir (`FIELD_STAT_TYPE_POSITION`) and Perubahan, read from `liability_logs` as `LiabilityPositionAsOf` reads a position, split per pair at each edge; the two metrics of one call read in one snapshot. The Storybook prototype (`frontend/src/pages/analytic/liability.stories.tsx`, behind the prototype flag) draws the category after Finance; its pictures are in `accepts/506/`. ⚠ My spec — the owner may correct it: the team grouping is a new `GROUP_TYPE_COUNTERPARTY` labelled *Tim* / *Team*, not the `team` group (*Penjual*), because `TEAM` is the team whose fact it is on every metric ([the-warehouse-is-its-own-group](#the-warehouse-is-its-own-group)); the category is not offered to `selling:cs` or `warehouse:staff`, whom the RPC's policy refuses.

🔄 *(2026-12-21)* **The prototype is accepted — owner A**, as recommended ([the-hutang-piutang-prototype-is-accepted](#the-hutang-piutang-prototype-is-accepted)): the team grouping stays its own group *Tim* / *Team* (the ⚠ my-spec point above is settled by it), with nothing chosen the sort is the first field, and the category goes live under backlog #506.

✅ Built 2026-12-21 (backlog #506) — liability_service serves `LiabilityAnalyticService` MetricSearch / MetricData (`proto/warehouse/liability/v1/liability_analytic.proto`, `liability_v1/metric_query.go`): `metrics/liabilities/payable` and `metrics/liabilities/receivable`, Awal / Akhir (`FIELD_STAT_TYPE_POSITION`) at each Jakarta period edge as `LiabilityPositionAsOf` reads a position, Perubahan = Akhir − Awal, a pair on one side by its net; grouped summary · daily · weekly · monthly · yearly · `GROUP_TYPE_COUNTERPARTY` (*Tim*); the root team reads every team, a row per team; both metrics of one call in one read-only snapshot. Acceptance givens 2–5, 7–11, 13 are Go tests (`liability_metric_acceptance_test.go`), given 6 an app_development integration test. Liability `00018` adds the pure covering index `liability_logs_pair_covering_idx` (a-pure-index-is-added-without-asking — root headline 2.9 → 0.18 s, every writer within noise; [audit](../../../audits/services/liability_service/performances/MetricData.md)). Live on Analitik per [the-hutang-piutang-prototype-is-accepted](#the-hutang-piutang-prototype-is-accepted).

🔄 *(2026-12-22, owner A)* Acceptance given 1 (`e2e`, [liability_metric.md](../../acceptances/analytic/liability_metric.md)) is reworded to a ground a run can make: no RPC or event back-dates a ledger leg (`liability_logs.created_at` is the insert time), so *Selling 1 owes Warehouse 1 Rp 1.000.000, posted today · a warehouse fee Rp 200.000 posts today* → Hutang Awal Rp 0 · Akhir Rp 1.200.000 · Perubahan +Rp 1.200.000. The yesterday-edge rule (Awal = the position at the day before's end) stays proven in Go by givens 2, 4, 5 and 13 (tester's report e2e_report/tester/20261222-063753-506-hutang-piutang-live.md).

---

## the-hutang-piutang-prototype-is-accepted

> In chat *(owner, 2026-12-21)* — `revamp_dev`'s Telegram chat: *"A"*, as recommended, after the Storybook pictures of
> the Hutang & Piutang category (the picker, daily, by Tim as a seller and as a warehouse, the root team by Tim, a phone),
> to: *"Accept? A (recommended): accept as drawn, with these settings — handshake icon; Tim is its own group, not Penjual;
> the default sort stays the first field; the rows line under Tim is reworded (today it says 'tim yang punya hutang',
> which is wrong for settled pairs); a CS's link drops the metric; English reads 'Payable & Receivable'. B: change one of
> these (say which). C: more pictures first."*

**The verdict.** The prototype is the design for
[analytic-gains-a-hutang-and-piutang-category](#analytic-gains-a-hutang-and-piutang-category), with the calls drawn in it:

| | |
| --- | --- |
| place | Hutang & Piutang is the category after Finance, with the Kewajiban menu's handshake icon |
| the team group | **Tim** / *Team*, its own entry in *Kelompokkan per*: a row is the other team of a pair (the root team: a team with its own totals) — not *Penjual*, the seller on every metric ([the-warehouse-is-its-own-group](#the-warehouse-is-its-own-group)) |
| sort | with nothing chosen, the screen's own rule — the first field, *Hutang Awal*; not *Akhir*, though the pictures were sorted by it |
| the rows line under Tim | worded for this group: a quiet or settled pair is a row too, so it does not say *the teams that owe* |
| a link a role may not read | a CS or a warehouse's staff opening a link that carries Hutang or Piutang gets the report without that metric, as a hidden sort falls back — never the red error |
| English | the category reads *Payable & Receivable*, its metrics *Payable* and *Receivable* |

⛔ Not built — backlog #506 (the live step).

✅ Built 2026-12-21 (backlog #506) — the category, its two metrics and the *Tim* group are live in `features/analytic/catalogue.ts` (the prototype lists empty again); with nothing chosen *Tim* sorts by the first field through the screen's own rule; a link, a remembered report or a team default carrying Hutang or Piutang opens without them for a CS or a warehouse's staff (`parseReportState` with `offeredTo`, no call to liability_service); stories `pages/analytic/stories/Liability*.stories.tsx` (given 12: *12 · After Finance, Hutang and Piutang*). ⚠ My spec: the rows line under *Tim* reads *"Baris: tim yang punya catatan hutang-piutang dengan tim Anda sampai akhir rentang ini"* (the root team: *"Baris: setiap tim yang punya catatan hutang-piutang sampai akhir rentang ini"*); and the *Tim* group goes with the category — a CS or a warehouse's staff is not offered it in *Kelompokkan per*, and their link grouped by *Tim* opens by shop as an unknown group does (`groupOffered`). ⚠ Not settled: the root team's year-long day and month series still read in 0.5–2.5 s after the pure index — asked of the owner.

🔄 *(2026-12-22)* **The root team's slower series is accepted — owner A**, as recommended. `revamp_dev`'s Telegram chat: *"A"* — to: *"Reading a year day by day or month by month [as the root team] still takes 0.5–2.5 s after the new index … A (recommended): go live as it is. Root is one administrator who reads this now and then; I note a Later row (a daily position report) to build only if root finds it slow. B: also add a time index for root's day/month series … but every team's own Kewajiban statement over a year gets slower (0.02 → 0.17 s), so it is not a pure index and needs your yes. C: build a daily position report first (one row per pair per day, written with each posting) … before going live."* The pure covering index liability `00018_liability_logs_pair_covering_idx` stays ([a-pure-index-is-added-without-asking](../../technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)); no date index (it slows every team's own Kewajiban statement) and no daily position table now. On the one-year seed (40 sellers × 25 warehouses, 1 096 000 ledger legs) the root team's year read by day takes about 0.5 s a page and by month up to 2.5 s — accepted; a team's own read stays under 0.07 s ([MetricData.md](../../../audits/services/liability_service/performances/MetricData.md)). A daily pair-position table (one row per pair per day, written with each posting) is a *Later* row, built only if the root team finds the read slow. The ⚠ *Not settled* in the ✅ line above is settled by it.

---

## analytic-gains-an-assets-category

> In chat *(owner, 2026-12-22)* — his scenario, `revamp_dev`'s desktop chat: *"lets create new acceptance. 1. we must
> have metric category `Assets` 2. in there we have metric: - Ongoing Stock that must have field: - ongoing transaction
> count - ongoing count - ongoing amount that must can group by: - team - supplier - product - daily - weekly - monthly -
> yearly"*. Then *"return and restock and transfer"* — **C**, against my recommendation (A) — to: *"What counts as
> ongoing? A (recommended) restocks only, from ordered until accepted (arrived, not yet accepted, still counts) — exactly
> the product page's Dikirim · B restocks, plus transfers on the way between warehouses · C B, plus returns on the way
> back from customers"*. Then *"go"* to the candidate checks, and *"oh sorry, i missing group by warehouse"*.

**The verdict.** Analitik gains a seventh category, **Assets**, after *Hutang & Piutang*, with one metric, **Ongoing
Stock**: *ongoing transaction count*, *ongoing count* (units) and *ongoing amount* — a selling team's stock on the way:
a **restock** from create until it is accepted, cancelled or lost (arrived but not yet accepted still counts); a
**warehouse transfer** from create until it is accepted, cancelled or lost; a **return** from the order's *return* mark
until the return warehouse accepts it. Groupable by **team · supplier · product · warehouse · daily · weekly · monthly ·
yearly**.

Applied without asking (each already decided):
- Each figure is a **position** — what is on the way at the period's end — never summed across periods
  ([a-position-is-its-own-stat-type](#a-position-is-its-own-stat-type)), as Ready stock; what was ordered within a period
  is the Restock metric already.
- *Team* is the seller team that owns the stock, the *Penjual* group of every inventory metric
  ([the-warehouse-is-its-own-group](#the-warehouse-is-its-own-group)).
- Every member of the team reads it ([every-member-reads-every-metric-of-their-team](#every-member-reads-every-metric-of-their-team));
  a warehouse is given the two counts but not the amount
  ([a-warehouse-sees-no-seller-money](../order/order_statistic_metric_decision.md#a-warehouse-sees-no-seller-money)),
  as Restock's ordered value.
- Days are Jakarta days, a week Monday to Sunday ([a-week-is-monday-to-sunday-jakarta](#a-week-is-monday-to-sunday-jakarta)).
- A transfer is on the way from create to accept, valued at its total — the existing *in transit*
  ([the-transfer-is-where-goods-in-transit-are](../inventory/warehouse_transfer_decision.md#the-transfer-is-where-goods-in-transit-are)).
- The metric is inventory_service's own and reads no other service's tables or metrics
  ([a-composite-metric-reads-another-services-metric-through-rpc](#a-composite-metric-reads-another-services-metric-through-rpc):
  no composite for now): inventory learns a return's mark from selling's `OrderStatusChanged` event and keeps its own row.

| point | ⚠ my spec — the owner may correct it | drawn from |
| --- | --- | --- |
| a restock's amount | its lines' estimated cost — the product page's *Dikirim* value (`ProductStockSummaryResponse.ongoing_value_est`) | the product stock summary |
| a return's amount | its units at the batch price the order took — what the accept puts back on the shelf | [a-return-mints-one-batch-per-batch-the-order-took](../inventory/return_decision.md#a-return-mints-one-batch-per-batch-the-order-took) |
| the warehouse group | the warehouse the stock heads to: a restock's warehouse, a transfer's receiving warehouse, a return's return warehouse | his added group |
| the supplier group | a restock's supplier; a transfer's or a return's units by their batch's supplier (0 = a batch naming none) | Ready stock's supplier key |
| one transaction, several rows | grouped by product, supplier or warehouse, a transaction counts once in each row it touches — the rows' transaction counts need not add up to the summary | — |
| an edited ongoing restock | past days read the restock as it stands now | — |
| place, icon, words | the last category; its icon and its id / en words proposed with the prototype | [the-hutang-piutang-prototype-is-accepted](#the-hutang-piutang-prototype-is-accepted) |
| left out | one column per kind (restock / transfer / return) — not asked | — |

**Build:** inventory_service's Analytic read, a Storybook prototype for his accept, then live — as Hutang & Piutang came
in ([analytic-gains-a-hutang-and-piutang-category](#analytic-gains-a-hutang-and-piutang-category)).

⛔ Not built — backlog #517 (the server metric), #516 (the prototype), #518 (live). Acceptance:
[asset_metric.md](../../acceptances/analytic/asset_metric.md) givens 1–19 (owner *"go"* to the candidate checks, 2026-12-22).

🔄 *(2026-12-22)* **Assets holds two metrics** — Ready Stock moves in from Inventory, first in the category, with change count and change amount: [ready-stock-moves-to-assets-with-its-change](#ready-stock-moves-to-assets-with-its-change).

🔄 *(2026-12-22, owner A, revamp_dev Telegram)* Prototype accepted as drawn (backlog #516; pictures `accepts/516/` 01, 15–19 and 02–13 in revamp_dev's profile, outside the repo): **Aset** last, after Hutang & Piutang, with a gem icon; **Stok siap** first (Unit siap · Nilai siap · Perubahan unit · Perubahan nilai; EN Ready count · Ready amount · Change count · Change amount; a rise reads without a +; a warehouse sees both values), then **Stok dalam perjalanan** (Transaksi · Unit · Nilai, positions at the period's end, never summed; a warehouse sees what heads to it and never Nilai). Live: #518 on #517's server metric (and #519's change fields).

✅ **Built 2026-12-22 — the server metric (#517; the tester tests it next).** inventory_service serves `metrics/inventory/ongoing` (`InventoryOngoingMetric`, proto/warehouse/inventory/v1/inventory_analytic.proto) through InventoryAnalyticService MetricSearch / MetricData: *ongoing transaction count*, *ongoing count* and *ongoing amount*, each what is on the way at the Jakarta period's end, grouped by team · supplier · product · warehouse · daily · weekly · monthly · yearly. On the way: a restock from create until accepted, cancelled or lost, at its lines' totals (the product page's *Dikirim* value); a transfer from its out-leg until accepted, cancelled or lost, at the out-leg's value; a return from the order's *return* mark until the return warehouse accepts it or it is marked lost, at the batch price the order took. Inventory keeps the returns in its own `inventory_ongoing_returns` (inventory 00071) from selling's `OrderStatusChanged` — which now names the order's take and the return warehouse on a move into `return` — and `OrderReturnAccepted`, through two subscriptions of its own (`inventory-order-moved`, `inventory-order-return-accepted`); no table or metric of selling is read. Every member reads it; a warehouse gets the two counts with the amount unset. Code: inventory_v1/inventory_metric_ongoing.go, inventory_v1/ongoing_return_listener.go, selling_v1/order_status_changed_event.go. Givens 2–7 and 10–18 are Go tests (`TestAssetMetricAcceptance_<id>_…`), 8–9 an app_development integration test.
  ⚠ *my spec* — a box given up as lost and later signed for as arrived is on the way again from its arrival until its accept (restock and transfer); a return's amount is the batch price the order took without a borrowed line's markup, under the product the order took (inventory records no markup at the take; the relabelling happens at the accept); a move `return → lost` also ends a return; a return marked before this build has no row (no backfill, revamp is undeployed).

✅ **Built 2026-12-22 — live on Analitik (#518; the tester tests it next).** Analitik's seventh category, **Aset** (EN *Assets*), LAST — after Hutang & Piutang — with a gem icon (lucide `Gem`), holds **Stok siap** first and **Stok dalam perjalanan** second, both served by inventory_service (`ASSET_METRICS`, [catalogue.ts](../../../frontend/src/features/analytic/catalogue.ts)); no prototype flag. Stok dalam perjalanan's fields are read off `InventoryOngoingMetric`: *Transaksi / Unit / Nilai dalam perjalanan* (under its heading *Transaksi · Unit · Nilai*; EN *Ongoing transactions / units / amount*), all three positions — Grafik draws the two counts in *Posisi (unit)* and Nilai in *Posisi (Rp)*. A warehouse gets no Nilai tile, column, sort or graph line (given 19), and a link ranked by Nilai opens for it ranked by a count instead of failing. Every member is offered it. Stories: `frontend/src/pages/analytic/stories/OngoingStock.stories.tsx`, over the Storybook stub answered from the accepted prototype's book (`frontend/.storybook/ongoingStockFixtures.ts`).
  ⚠ *my spec* — under an id group the rows line reads *"Baris: <group> yang stoknya masih dalam perjalanan di akhir rentang ini"* (EN *Rows: <group> with stock still on the way at the end of this range*): a position, never "had some in this period" (the accepted prototype's rows-line row, not drawn) — `analytic.rowsLineOf.<labelKey>`, a metric's own line beside the shared one.

---

## ready-stock-moves-to-assets-with-its-change

> In chat *(owner, 2026-12-22)* — his scenario, `revamp_dev`'s desktop chat: *"lets create new acceptance. 1. we must
> have metric category `Assets` 2. in there we have metric: - Ready Stock that must have field: - ready count - ready
> amount that must can group by: - team - supplier - product - warehouse - daily - weekly - monthly - yearly"*, then
> *"sorry i missed something, that must have field: - ready count - ready amount - change count - change amount"*. Then
> *"A"*, as recommended, to: *"Where does Ready Stock live? A (recommended) it moves to Assets, beside Ongoing Stock, so
> it is listed in one place only — Inventory keeps Restock · Transfer · Returned · Lost, and saved links keep working ·
> B it shows in both Inventory and Assets, with the new change fields in both places"*.

**The verdict.** Ready stock (`metrics/inventory/ready`) **moves from Inventory to Assets**, beside Ongoing Stock
([analytic-gains-an-assets-category](#analytic-gains-an-assets-category)), and gains two fields: **ready count** (units on hand, a units position) · **ready amount** (their value, a
money position) · **change count** · **change amount**. Its groups stay **team · supplier · product · warehouse ·
daily · weekly · monthly · yearly**. Inventory keeps Restock, Transfer, Returned stock and Lost stock.

Applied without asking (each already decided):
- A change is the ready position at the period's END minus at its START — the shape of *Perubahan Hutang*
  ([analytic-gains-a-hutang-and-piutang-category](#analytic-gains-a-hutang-and-piutang-category)) and Finance's net change
  ([financial-accounts-serve-their-changes-and-their-types](#financial-accounts-serve-their-changes-and-their-types)). It
  is a movement within the period, so it adds up: a month's change is the sum of its days' — not a position.
- It is read from the daily change row every stock change already writes
  ([ready-stock-is-folded-in-the-stock-changes-own-step](#ready-stock-is-folded-in-the-stock-changes-own-step)) — no backfill;
  a revaluation moves the change amount and not the change count.
- A warehouse reads both amounts, as it reads the ready value
  ([a-warehouse-sees-ready-value-but-a-shelf-only-units](#a-warehouse-sees-ready-value-but-a-shelf-only-units)).
- The metric id and the existing field names (`on_hand_count`, `on_hand_value`) stay, so saved links and sorts keep
  working; the move is the screen's category.

| point | ⚠ my spec — the owner may correct it |
| --- | --- |
| the new fields | `change_count` (`FIELD_STAT_TYPE_QTY`) and `change_amount` (`FIELD_STAT_TYPE_CURRENCY`), both sortable |
| the words | en *Ready count · Ready amount · Change count · Change amount* (his words); the id words proposed with the Assets prototype (today *Unit siap · Nilai stok*) |
| the order inside Assets | Ready Stock first, then Ongoing Stock — what is on the shelf, then what is on the way |
| rows already written | inventory_metric.md's ready-stock givens stay where they are (they still hold); the new thens go in asset_metric.md |

⛔ Not built — added to backlog #516 (the prototype draws it), #517 (the two fields) and #518 (live).

🔄 *(2026-12-22, owner A, revamp_dev Telegram)* Prototype accepted as drawn (backlog #516; pictures `accepts/516/` 01, 15–19 and 02–13 in revamp_dev's profile, outside the repo): **Aset** last, after Hutang & Piutang, with a gem icon; **Stok siap** first (Unit siap · Nilai siap · Perubahan unit · Perubahan nilai; EN Ready count · Ready amount · Change count · Change amount; a rise reads without a +; a warehouse sees both values), then **Stok dalam perjalanan** (Transaksi · Unit · Nilai, positions at the period's end, never summed; a warehouse sees what heads to it and never Nilai). Live: #518 on #517's server metric (and #519's change fields).

🔄 *(2026-12-22, owner A, revamp_dev Telegram)* Speed: Ready stock's change goes live **as it is** — a year's product / warehouse table reads the year's change rows (1.3–1.9 s on the test seed, was 6–22 ms; headline 0.45 s, was 0.07 s; 30 days ≈ 0.16 s). No reader split and no covering indexes now (two ≈ 107 MB indexes on the most-written stock table, 24–95 ms) — revisited at real volume (the *Revisit at real volume* card). The change fields land together with the Assets screen (#518), which brings their labels, never alone under Inventory.

✅ **Built 2026-12-22 — the two change fields on the server (#519, folded into #518; the tester tests it next).** Ready stock (`InventoryReadyMetric`) gains `change_count` (`FIELD_STAT_TYPE_QTY`, sortable) and `change_amount` (`FIELD_STAT_TYPE_CURRENCY`, sortable), not optional: the position at a period's END minus at its START = Σ `inventory_stock_daily_changes` of its days, every change type, from its first day cut by the window's start through its position's own edge (cut by the window's end and by today); the headline and an id row from the window's start through the window's edge. A movement: a month's change is the sum of its days'. A revaluation moves `change_amount` and not `change_count` (its change row is count 0, value Δ × the units left, on its day). Every reader is given both, a warehouse included, and may sort by them. Still ONE statement per read (`inventory_v1/inventory_metric_ready.go`); `on_hand_count` / `on_hand_value` unchanged. Givens 21–25 of [asset_metric.md](../../acceptances/analytic/asset_metric.md) are Go tests (`asset_metric_acceptance_test.go`), plus `ready_metric_change_test.go`. Speed accepted as it is (🔄 above; [MetricData.md](../../../audits/services/inventory_service/performances/MetricData.md) finding 5).
  ⚠ *my spec* — a period wholly before the window's start: change 0, its position at its own end; a period wholly after today: change 0, today's position; a search key whose only figure is a change still ranks; every change type counts — a transfer lowers the sender on its create day and raises the receiver on its accept day.

✅ **Built 2026-12-22 — the screen (#518; the tester tests it next).** Stok siap moved from Inventaris to **Aset**, FIRST (`ASSET_METRICS`; Inventaris keeps Stok hilang · Restock · Transfer · Stok retur — given 26). Its id `metrics/inventory/ready` and its two field names are kept, so a saved link or sort opens it under Aset (given 27). Its words are its own key `readyStock`: *Unit siap · Nilai siap · Perubahan unit · Perubahan nilai* (under its heading *Unit · Nilai · Perubahan unit · Perubahan nilai*; EN *Ready count · Ready amount · Change count · Change amount*); the old `inventoryReady` words are gone. A warehouse reads all four; a rise reads without a `+`, a fall with `−` (the app's number format). The rows line keeps the shared words (*"Baris: gudang yang punya stok siap di periode ini"*). Stories: `frontend/src/pages/analytic/stories/ReadyStock.stories.tsx`, over the Storybook stub answered from the accepted prototype's book (`frontend/.storybook/readyStockFixtures.ts`); `inventoryMetrics.stories.tsx` keeps Inventory's three.

🔄 *(2026-12-22, owner A, revamp_dev Telegram)* Acceptance given 20 (`e2e`, [asset_metric.md](../../acceptances/analytic/asset_metric.md)) is reworded to a ground a run can make — no run can stamp stock at yesterday's end: *restock of 20 Product 1 accepted today · restock of 10 Product 1 accepted today* → ready count 30 · ready amount Rp 300.000 · change count +30 · change amount +Rp 300.000. The yesterday-edge rule stays proven in Go by givens 21–25 (tester's report e2e_report/tester/20261222-184810-518-assets-live.md), as given 1 of liability_metric.md was (#515).

---

## the-restock-metric-is-the-owners-fourteen-fields

> In chat *(owner, 2026-12-22)* — `revamp_dev`'s desktop chat, *"lets disscuss new acceptance, 1. Restock"* with a
> field list, revised twice — the last: *"created count, created amount, created transaction, accepted count, accepted
> amount, accepted cod amount, accepted transaction, missing count, missing amount, broken count, broken amount, cancel
> count, cancel amount, cancel transaction"*, grouped *"team, supplier, product, warehouse, daily, weekly, monthly,
> yearly"*. Asked on the way: *"With cancel as its own field, what does created count? A (recommended) created counts
> only what was created on its day, and a cancel never lowers it — the cancel shows in the cancel fields on its own day
> · B keep today's rule: created still drops on the cancel day, and cancel shows the same units again"* — **"A"**. Then
> *"Lost count and lost amount? A (recommended) keep them too — every way a restock can end shows up · B drop them, the
> metric is exactly the 14"* — **"B"**, against my recommendation. Then *"go"* to the candidate checks.

**The verdict.** Analitik's **Restock** metric (`metrics/inventory/restock`, in Inventory) is exactly these fourteen
fields, in this order: **created** count · amount · transaction · **accepted** count · amount · COD amount · transaction
· **missing** count · amount · **broken** count · amount · **cancel** count · amount · transaction — groupable by team ·
supplier · product · warehouse · daily · weekly · monthly · yearly (unchanged). **Created** counts what was created on
its day and is never lowered by a cancel; a cancel is counted in the **cancel** fields on the cancel day. **Lost** leaves
the metric: a restock lost on the way is in no Restock field (it leaves Ongoing Stock —
[analytic-gains-an-assets-category](#analytic-gains-an-assets-category)).

Applied without asking (each already decided):
- An edit's difference still counts in created on the edit day, and a warehouse change still moves it
  ([the-restock-before-the-accept-prototype-is-accepted](#the-restock-before-the-accept-prototype-is-accepted)).
- Amounts are the restock's total (goods + the shipping its team paid), spread over the units ordered as the landed
  price spreads it; never the courier's COD, which is its own field.
- A warehouse reads the counts, the transactions and the COD it paid, never an amount
  ([the-warehouse-sees-the-cod-it-paid](../../technical/frontend/restock_decision.md#the-warehouse-sees-the-cod-it-paid)).

| point | ⚠ my spec — the owner may correct it |
| --- | --- |
| created transaction | +1 on the create day; never lowered by a cancel (his A); a warehouse change moves it with the units |
| accepted transaction | +1 on the accept day |
| missing / broken amount | the units' share of the restock's total — the way lost was priced |
| cancel amount | the cancelled units' share of the restock's total, on the cancel day |
| the proto names | kept where the figure exists (`ordered_count` / `ordered_value` read *created*), so saved sorts keep working; `lost_count` / `lost_value` removed, a saved link sorted by them opens sorted by the first field |
| the words | en his words; id *Unit dibuat · Nilai dibuat · Transaksi dibuat · Unit diterima · Nilai diterima · COD diterima · Transaksi diterima · Unit kurang · Nilai kurang · Unit rusak · Nilai rusak · Unit batal · Nilai batal · Transaksi batal* |
| the screen | an existing screen gaining columns — built live, no prototype |

⛔ Not built — backlog #520 (the server), #521 (live). Acceptance: [inventory_metric.md](../../acceptances/analytic/inventory_metric.md)
givens 16–23 new, 9 · 10 · 15 reworded, 12 · 13 · 14 ⛔ replaced; [restock.md](../../acceptances/inventory/restock.md)'s
mark-lost-restock *lost recorded in analytic metric* ⛔ replaced.

✅ Server built 2026-12-23 — backlog #520: `InventoryRestockMetric` is the fourteen fields in his order (proto
`lost_count` / `lost_value` reserved 7, 8), migration `00072` (the door's amounts and cancel, lost dropped, the
`inventory_metric_transactions` marks, the restock rows re-folded from the restocks), the restock writes in
`inventory_v1/restock_metric_fold.go` — [rpc.md](../../services/inventory_service/rpc.md#restocks-fourteen-fields--created-accepted-missing-broken-cancel-built-2026-12-23-backlog-520).
Two ⚠ my-spec details the build settled: **by product or supplier a transaction counts in each row its restock touches**,
so those rows need not add up to the headline (by day, team or warehouse they do); **a line an edit adds carries no
created transaction** — the restock was created once, on its create day, and its edit day counts no second creation (a
warehouse change moves the transaction, netting 0 that day). #521 (the live columns) still ⛔.

✅ Built 2026-12-23 — backlog #521: the fourteen are Restock's columns on Analitik, in his order, read off the served descriptor (`frontend/src/features/analytic/catalogue.ts`), each named in `analytic.fieldOf.inventoryRestock` — en his words (*Created count · Created amount · Created transaction · Accepted count · Accepted amount · Accepted COD amount · Accepted transaction · Missing count · Missing amount · Broken count · Broken amount · Cancel count · Cancel amount · Cancel transaction*), id the ⚠ my-spec row above; the table, the headline cards, the graphs, a phone's blocks and the Excel file read them. A warehouse is given the counts, the transactions and the COD (the five amounts come back unset). A saved link sorted by `lost_count` / `lost_value` opens sorted by the first field, *Created count* — `parseSort` finds no such field and the default sort follows (`features/analytic/url.ts`), never the service's refusal; a saved sort by created count or amount still opens as saved (their proto names kept). The Storybook stub folds the worked restocks the server's way (`features/analytic/sample.ts` `restockFacts`, `.storybook/inventoryMetricsFixtures.ts` — a transaction is the sign of a restock's marks per row). Acceptance givens 15, 22 and 23 are stories (`pages/analytic/stories/InventoryMetric.stories.tsx`; 22 also `pages/analytic/metricHeadings.test.ts`, 23 also `features/analytic/url.test.ts`); given 21 is the tester's e2e on the cells `analytic-cell-<day>-<field>`.

🔄 *(2026-12-23, owner A, revamp_dev Telegram)* Acceptance given 21 (`e2e`, [inventory_metric.md](../../acceptances/analytic/inventory_metric.md)) is reworded to a ground a run can make — a restock's created lands on its stock transaction's day and no RPC back-dates it: *restock of 10 Product 1 created today · restock of 5 Product 1 created today, cancelled today* → created count 15 · created transaction 2 · cancel count 5 · cancel transaction 1. The yesterday half (a cancel leaves the created day's count as it was) stays proven in Go by given 16 (`TestInventoryMetricAcceptance_16_ACancelOnItsOwnDay`; tester's report e2e_report/tester/20261223-1029-521-restock-fourteen-columns-live.md), as Aset given 20 and Hutang & Piutang given 1 were.

---

## return-stock-is-the-owners-fourteen-fields

> In chat *(owner, 2026-12-22)* — `revamp_dev`'s desktop chat: *"2. Return Stock field: created count, created
> amount, created transaction, accepted count, accepted amount, accepted cod amount, accepted transaction, missing
> count, missing amount, broken count, broken amount, cancel count, cancel amount, cancel transaction; group by: team,
> shop, user, product, warehouse, daily, weekly, monthly, yearly"*. Then **"A"**, as recommended, to: *"A return cannot
> be cancelled — it is accepted, or goes lost when the parcel never reaches the warehouse. What do the cancel fields
> count? A (recommended) a return that never arrives (return → lost), on the day customer service marks it · B drop the
> three cancel fields"*. Then **"B"**, against my recommendation, to: *"Stok retur groups by supplier today, not in your
> list — keep it? A (recommended) keep it · B remove it, the groups are exactly your list"*. Then *"go"* to the
> candidate checks.

**The verdict.** Analitik's **Return Stock** (*Stok retur*, `metrics/inventory/return`, in Inventory) is these fourteen
fields, in this order: **created** count · amount · transaction · **accepted** count · amount · COD amount · transaction
· **missing** count · amount · **broken** count · amount · **cancel** count · amount · transaction — groupable by
**team · shop · user · product · warehouse · daily · weekly · monthly · yearly**; the supplier group goes. **Created** is
the day an order is marked *return*, never lowered later (as [the-restock-metric-is-the-owners-fourteen-fields](#the-restock-metric-is-the-owners-fourteen-fields)); accepted, missing and broken are the accept
day; **cancel** is a return that never arrives — *return → lost*
([a-return-that-never-arrives-goes-lost](../order/context_decision.md#a-return-that-never-arrives-goes-lost)) — on the
day it is marked.

Applied without asking (each already decided):
- *User* is the order's creator ([a-metrics-user-is-the-orders-creator](../order/order_statistic_metric_decision.md#a-metrics-user-is-the-orders-creator)).
- A warehouse reads the counts, the transactions and the COD it paid, never an amount
  ([the-warehouse-sees-the-cod-it-paid](../../technical/frontend/restock_decision.md#the-warehouse-sees-the-cod-it-paid)).
- The metric stays inventory_service's own and reads no other service's tables or metrics
  ([a-composite-metric-reads-another-services-metric-through-rpc](#a-composite-metric-reads-another-services-metric-through-rpc)):
  inventory keeps its own row of each return mark — its shop, creator and lost move — from selling's `OrderStatusChanged`.

| point | ⚠ my spec — the owner may correct it |
| --- | --- |
| the amounts | the units at the batch price the order took (a borrowed line at the markup it paid) — what *back on the shelf* is valued at today |
| accepted COD amount | the courier's ask at the return door ([a-return-may-carry-the-couriers-ask](../balance/context_decision.md#a-return-may-carry-the-couriers-ask)) |
| the warehouse group | the accepting warehouse for accepted / missing / broken; the return warehouse for created and cancel |
| the filters | date range, team, warehouse, product, shop, user — the supplier filter goes with its group |
| the proto names | kept where the figure exists (`back_count` / `back_value` read *accepted*); a saved link grouped by supplier opens on the first group |
| the words | en *Return Stock* and his field words; id as Restock's (*Unit dibuat · … · Transaksi batal*), the metric still *Stok retur* |
| the screen | an existing screen gaining columns — built live, no prototype |

⛔ Not built — backlog #522 (the server), #523 (live). Acceptance: [inventory_metric.md](../../acceptances/analytic/inventory_metric.md)
givens 24–34 new, 4 reworded.

✅ Server built 2026-12-23 — backlog #522: `InventoryReturnMetric` is the fourteen fields in his order (`back_count` /
`back_value` kept for *accepted*; supplier's filter and group gone — refused; shop and user added), migration `00073`
(the order's own row learns the shop, the creator, the lost move and the courier's ask; Return Stock's own report,
`inventory_return_reports`, re-folded from what inventory holds), the writes in `inventory_v1/return_metric_fold.go`,
selling's `OrderStatusChanged` into `return` naming the shop and the creator (fields 9–10) —
[rpc.md](../../services/inventory_service/rpc.md#return-stocks-fourteen-fields--created-accepted-missing-broken-cancel-built-2026-12-23-backlog-522).
Three ⚠ my-spec details the build settled: **a borrowed line's created and cancel are read at the lender's batch price
without the markup, under the product the order took** — inventory records no markup at the take (as Ongoing Stock reads
it); its accepted, missing and broken carry the markup paid, under the own product it comes back as; **by product a
return of two products counts in both rows** (by day, team, shop, user or warehouse the rows add up to the headline);
**an accept whose mark has not arrived counts at once, under no shop and no creator, until the mark names it**. #523
(the live columns) still ⛔.

✅ Built 2026-12-23 — backlog #523, the live columns: Analitik › Inventory › **Return stock** heads the fourteen from the
descriptor in his order — en his words (*Created count · Created amount · Created transaction · Accepted count · Accepted
amount · Accepted COD amount · Accepted transaction · Missing count · Missing amount · Broken count · Broken amount ·
Cancel count · Cancel amount · Cancel transaction*), id *Unit dibuat · Nilai dibuat · Transaksi dibuat · Unit diterima ·
Nilai diterima · COD diterima · Transaksi diterima · Unit kurang · Nilai kurang · Unit rusak · Nilai rusak · Unit batal
· Nilai batal · Transaksi batal* (`analytic.fieldOf.inventoryReturn`), the metric still *Stok retur*; the table, the
headline cards, the graphs, a phone's blocks and the Excel file follow the descriptor. Groups by shop and user live, *By
supplier* greys it. Stories `stories/InventoryMetric.stories.tsx` (givens 33, 34), `inventoryMetrics.stories.tsx`
(Return Stock's five), unit `metricHeadings.test.ts`, `url.test.ts`. Two ⚠ my-spec details the build settled: **the en
name is *Return stock*** — sentence case, as every metric name (*Ready stock*, *Lost stock*; CLAUDE.md *Sentence case
everywhere else*); **a saved link moves its group only when NO metric on it follows the group** — it opens on the first
group offered that they follow (By shop for Return Stock, `url.ts` `groupTheMetricsFollow`), its metrics and a sort by
one of their fields kept; a link whose group another of its metrics still follows (Return Stock beside Lost stock, by
supplier) keeps the group and drops Return Stock, as before, and a group the person picks still takes the metrics away
([a-group-change-drops-the-columns-that-cannot-follow](#a-group-change-drops-the-columns-that-cannot-follow)).

---

## warehouse-transfer-is-the-owners-sixteen-fields

> In chat *(owner, 2026-12-22)* — `revamp_dev`'s desktop chat: *"3. Warehouse Transfer field: transfer out created
> count, transfer out created amount, transfer out created transaction, transfer in created count, transfer in created
> amount, transfer in created transaction, transfer out accepted count, transfer out accepted amount, transfer out
> accepted transaction, transfer in accepted count, transfer in accepted amount, transfer in accepted transaction,
> missing count, missing amount, broken count, broken amount; group by: team, product, warehouse, daily, weekly,
> monthly, yearly"*. Then **"A"**, as recommended, to: *"Your list has no cancel fields. What happens to created when a
> transfer is cancelled? A (recommended) the cancel takes it back on the cancel day — today's rule for sent — so a
> cancelled transfer nets to zero; your list stays exactly as written · B add cancel fields, created never lowered, as
> Restock and Return Stock"*. Then *"go"* to the candidate checks.

**The verdict.** Analitik's **Warehouse Transfer** (`metrics/inventory/transfer`, in Inventory) is these sixteen fields,
in this order: **transfer out created** count · amount · transaction · **transfer in created** count · amount ·
transaction · **transfer out accepted** count · amount · transaction · **transfer in accepted** count · amount ·
transaction · **missing** count · amount · **broken** count · amount — groupable by **team · product · warehouse ·
daily · weekly · monthly · yearly**. *Out* sits under the sending warehouse and *in* under the receiving one; created on
the create day, accepted on the accept day; **a cancel takes created back on its day** (his A — unlike Restock and
Return Stock, there are no cancel fields).

Applied without asking (each already decided):
- Each side on its own day, under its own warehouse ([a-transfer-counts-each-side-on-its-own-day](#a-transfer-counts-each-side-on-its-own-day)).
- *In transit* leaves this metric — transfers on the way are Assets ▸ Ongoing Stock
  ([analytic-gains-an-assets-category](#analytic-gains-an-assets-category)).
- The supplier group goes, as he chose for Return Stock ([return-stock-is-the-owners-fourteen-fields](#return-stock-is-the-owners-fourteen-fields));
  a lost transfer is in no field, as he chose for Restock ([the-restock-metric-is-the-owners-fourteen-fields](#the-restock-metric-is-the-owners-fourteen-fields)).
- A warehouse reads the counts and the transactions, never an amount.

| point | ⚠ my spec — the owner may correct it |
| --- | --- |
| out and in | only split by warehouse: grouped by team, product or time, out created equals in created |
| missing / broken | under the receiving warehouse, on the accept day, priced at the price the units left with (as *sent* is) |
| a cancel | count, amount and transaction −1 on both sides, on the cancel day |
| the proto names | kept where the figure exists (`sent_*` = out created, `received_*` = in accepted); the in-transit fields and the supplier group removed — a saved link using them opens on the first group / field |
| the words | en *Warehouse Transfer* and his field words; id proposed in the live card |
| the screen | an existing screen gaining columns — built live, no prototype |

⛔ Not built — backlog #524 (the server), #525 (live). Acceptance: [inventory_metric.md](../../acceptances/analytic/inventory_metric.md)
givens 35–44 new, 3 reworded.

✅ Server built 2026-12-23 — backlog #524: `InventoryTransferMetric` is the sixteen fields in his order (`sent_*` kept for
*out created*, `received_*` for *in accepted*; `in_transit_*` reserved; the supplier filter and group gone — refused),
migration `00074` (Warehouse Transfer's own report, `inventory_transfer_reports`, re-folded from what inventory holds),
the writes in `inventory_v1/transfer_metric_fold.go` (the create, the cancel, the accept and a received-count
correction, each in its stock transaction under the transfer's lock) —
[rpc.md](../../services/inventory_service/rpc.md#warehouse-transfers-sixteen-fields--created-accepted-missing-broken-built-2026-12-23-backlog-524).
Three ⚠ my-spec details the build settled: **a received-count correction moves out accepted and in accepted with it and
missing against it, on its own day, signed, with no transaction** (the accept counted it —
[a-received-count-correction-counts-on-its-own-day](../inventory/adjustment_decision.md#a-received-count-correction-counts-on-its-own-day));
**the Neraca's Persediaan keeps its in transit** through a read of its own, `WarehouseTransferInTransitAsOf` — the same
rule the metric's in transit had, a lost box still on the road; **by product a transfer of two lines counts in both
rows** (by day, team or warehouse the rows add up to the headline). #525 (the live columns) still ⛔.

✅ Built 2026-12-23 — backlog #525, the live columns: Analitik › Inventory › **Warehouse transfer** (id *Transfer
gudang*; was *Transfer*) heads the sixteen from the descriptor in his order — en his words (*Transfer out created count
· Transfer out created amount · Transfer out created transaction · Transfer in created count · Transfer in created
amount · Transfer in created transaction · Transfer out accepted count · Transfer out accepted amount · Transfer out
accepted transaction · Transfer in accepted count · Transfer in accepted amount · Transfer in accepted transaction ·
Missing count · Missing amount · Broken count · Broken amount*), id *Unit keluar dibuat · Nilai keluar dibuat ·
Transaksi keluar dibuat · Unit masuk dibuat · Nilai masuk dibuat · Transaksi masuk dibuat · Unit keluar diterima ·
Nilai keluar diterima · Transaksi keluar diterima · Unit masuk diterima · Nilai masuk diterima · Transaksi masuk
diterima · Unit kurang · Nilai kurang · Unit rusak · Nilai rusak* (`analytic.fieldOf.inventoryTransfer`); the table,
the headline cards, the graphs, a phone's blocks and the Excel file follow the descriptor. *By supplier* greys it. A
saved link grouping it by supplier opens By seller — the first group it follows (`url.ts` `groupTheMetricsFollow`,
#523's) — and one sorted by `in_transit_count` / `in_transit_value` opens sorted by the first field, *Transfer out
created count* (`parseSort` finds no such field) — never the service's refusal. Stories
`pages/analytic/stories/InventoryMetric.stories.tsx` (givens 43, 44), `inventoryMetrics.stories.tsx` (the picker's
name, a warehouse's phone blocks), unit `metricHeadings.test.ts`, `url.test.ts`; given 42 is the tester's e2e on the
cells `analytic-cell-<warehouse id>-sent_count` / `-in_created_count`. Three ⚠ my-spec details the build settled:
**the en name is *Warehouse transfer*** — sentence case, as every metric name (*Return stock*, *Ready stock*); **the id
name is *Transfer gudang*** and the id fields follow Restock's pattern with *keluar* / *masuk*; **each field heading
keeps its *Transfer*** under the metric's name — given 43 names the columns in his words, so no short words
(`analytic.fieldShort`) drop it, unlike [the-analytic-table-heads-each-metric-over-its-fields](#the-analytic-table-heads-each-metric-over-its-fields)'s
default (an id short form would have nothing to drop).
