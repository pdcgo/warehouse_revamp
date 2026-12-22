# MetricData — performance audit

> ⚠ **2026-10-28:** the keyword filter is gone ([the-generic-keyword-is-removed](../../../../docs/business/analytic/rpc_provide_decision.md#the-generic-keyword-is-removed)),
> so the `keyword` rows below measure a read that no longer exists. The verdict stands — a year without a keyword is
> still over 50 ms.

**Verdict:** 🟡 heavy by one threshold only — a **year-long** headline (SUMMARY) or a page of 200 suppliers is one 61–70 ms
statement (> 50 ms). Everything the Statistics tab asks is under 13 ms. New with the pattern: the Supplier Report's
headline is now its OWN scan of the window, beside the ranking's — the replaced read computed both in one statement.
✅ **Finding 1's page-turn half fixed the same day** — the headline is its own query, keyed without the page; the two
scans per question remain, by design.
**#469 (2026-12-19): answered by the generated code** ([san_analytic](../../../../docs/technical/packages/san_analytic/context_decision.md#the-metrics-move-pilot-first-one-service-per-slice)): ONE statement where the hand-written fill read two (each report on its own, added in Go), plus `as_of` — 2 queries a call, was 3. Under a group the two grouped reads are joined on the key, each narrowed to the asked keys (the query is a `san_metric.Asker`: the generated `key IN` stops above the join); the headline is each report's one sum side by side. The hand-written read (base) vs the move on one seed, the supplier tables VACUUM FULLed before each test (a rolled-back 500k seed leaves ~1M dead rows that flip the plans of the next run), three rounds of the base and two of the move, each a median of 5; a range is the rounds' medians.

| read | before → after |
| --- | --- |
| a page of 20 / 200 suppliers, 30 days | 4.5–5.0 → 4.9 ms · 12.0–12.6 → 12.8–13.3 ms |
| a page of 20 / 200 suppliers, a year | 40.4–42.4 → 40.0–42.6 · 133.9–138.9 → 132.9–133.2 ms |
| one team's 200 suppliers, a year | 58.8–61.6 → 63.8–64.4 ms (server 56.9–57.5 → 58.2–67.0 ms) |
| one supplier: 20 / 200 products, a year | 14.0–14.8 → 13.8–15.5 · 21.2–22.2 → 21.3–26.8 ms |
| one supplier: 10 / 200 days · 12 months | 1.5–2.0 → 1.5–1.8 · 10.0–10.5 → 10.2–12.2 · 28.6–30.6 → 33.3–35.5 ms (the same two plans and buffers, one statement) |
| the headline: 30 days · a year · one supplier's year | 18.8–19.3 → 16.3–19.8 · 138.5–149.5 → 144.0–148.1 · 15.3–15.9 → 14.9–16.7 ms |

⚠ **Two plans the move first had, fixed before the hand-off:** (1) the UNION ALL of the two grouped reads went Parallel Append (MetricSearch.md) — a fill of 20 suppliers over 30 days 5 → 43 ms; (2) with the reads joined, `supplier_id <> 0` on the scans (an asked 0 matches nothing) tipped one team's 200 suppliers over a year into a parallel bitmap scan per report, 59 → 97 ms — a fill now drops 0 from its asked list instead (`san_metric.IDsToFill`, as the hand-written fill did) and only a search filters `<> 0`.

**Measured:** 2026-10-27 · `supplier_service/supplier_v1/metric_data.go` (+ `metric_shared.go`) · the same seed as
[MetricSearch.md](./MetricSearch.md) — **522 070** report rows · warm, median of 5, a FRESH `warehouse_test` ·
[`analytic_perf_test.go`](../../../../backend/services/supplier_service/supplier_v1/analytic_perf_test.go) (`-tags perfaudit`)

Headline case: the Supplier Report's headline, 366 days.

| | median | max |
| --- | --- | --- |
| wall | 61 ms | ~65 ms |
| db | 61 ms | |
| in Go (wall − db) | < 1 ms | |
| queries | 1 at every key count — no N+1 | |

```mermaid
pie showData
    title A year-long Supplier Report page, database time (ms)
    "MetricSearch - the ranking" : 63
    "MetricData SUMMARY - the headline" : 61
    "MetricData - the page's 20 suppliers" : 19
```

### Every case

| Case | median | |
| --- | --- | --- |
| suppliers · 30 d · 20 / 200 ids | 2.2 / 6.1 ms | ok |
| suppliers · 366 d · 20 / 200 ids | 19.2 / **62.6** ms | 🟡 at 200 |
| suppliers · 366 d · one team · 200 ids | 26.8 ms | ok |
| products of the top supplier · 366 d · 20 / 200 ids | 6.2 / 9.7 ms | ok |
| days of the top supplier · 30 d · 10 keys (the Statistics tab) | 0.6 ms | ok |
| days of the top supplier · 366 d · 200 keys | 4.1 ms | ok |
| months of the top supplier · 366 d · 12 keys | 12.2 ms | ok |
| SUMMARY · 30 d (the report's default headline) | 8.0 ms | ok |
| SUMMARY · 366 d / all history | **61.3** / 61.8 ms | 🟡 |
| SUMMARY · 366 d · keyword `lestari` / `batik` | **70.3** / **55.1** ms | 🟡 |
| SUMMARY · one supplier · 366 d (the Statistics tab's headline) | 7.0 ms | ok |

---

## Queries

| # | What | Rows | Time (366 d) | Plan | Verdict |
| --- | --- | --- | --- | --- | --- |
| 1 | SUMMARY: `SELECT SUM(…)×6 FROM reports r WHERE r.day BETWEEN DATE … [AND keyword]` | 1 | 61 ms | every row of the window | 🟡 the window |
| 1 | by id: `SELECT key, SUM(…)×6 … AND key IN (…) GROUP BY key` | ≤ 200 | 19 ms @ 20 · 63 ms @ 200 | `supplier_day_idx` per id | 🟡 at 200 |
| 1 | by day: `SELECT date_trunc(…)::date AS key, SUM(…)×6 … AND key IN (…) GROUP BY key` | ≤ 200 | 0.6–12 ms | `supplier_day_idx` (one supplier) | ok |

---

## Findings

### 1. A year-long Supplier Report page scans the year twice, and a page turn scans it again 🟡

The replaced `AnalyticGroupSearch` returned the page and the headline from one grouped statement (90 ms for a year). The
pattern splits them by design ([the-headline-is-the-metric-grouped-by-summary](../../../../docs/business/analytic/rpc_provide_decision.md#the-headline-is-the-metric-grouped-by-summary)):
`MetricSearch` (63 ms) and the SUMMARY (61 ms) run side by side, so the person waits about as long as before (~63 ms,
then the 19 ms fill), but **the database does ~143 ms of work where it did 90**. And `useSupplierRanking` keys the
headline with the page, so turning a page re-reads a headline that did not change.

**→ Recommend:** move the headline into its own query in `features/suppliers/analytics.ts`, keyed by the window, the
team and the keyword but **not the page**. Turning a page then costs one scan, not two, and the contract is untouched.

✅ **Applied 2026-10-27** — `useSupplierHeadline`, read by both screens. Fixed rather than discussed because the same
pass wrote the code, and it decides nothing: the same figures, the same contract. The Statistics tab also stopped
reading its series on the By Product view, which it did only to carry the headline. The remaining cost — two scans for
a new question — is the pattern's split of ranking and headline, and only the window limit shrinks it.

### 2. A page of 200 suppliers over a year costs 63 ms 🟡

The ids are the ranking's biggest suppliers, so the most rows to sum — 200 per-supplier index probes over a year. The
screens ask for 20 (19 ms); 200 is the most the contract allows.

**→ Recommend:** nothing beyond [MetricSearch finding 1](./MetricSearch.md#1-a-year-long-ranking-reads-every-row-of-the-year-)'s
window limit, which caps this too.

---

## Proposed migration

None.

---

## Not measured

- concurrency (one caller at a time)
- **a bloated table**: on a database holding two rolled-back 500k seeds, the 30-day SUMMARY flipped to a parallel
  seq scan of the WHOLE table and took 226–350 ms (the 30-day ranking stayed on the index at 11 ms). The fold's upserts
  leave dead rows in production too, so a plain window SUM is the read most exposed if autovacuum falls behind
- a table that outgrows the cache (the 3-year run was not repeated)

---

## Open questions

- [x] Split the headline into its own query, keyed without the page (finding 1)? **Done** — frontend only.
- [ ] Limit the window to 366 days? → [supplier Q19](../../../../docs/business/supplier/context_clarify.md#question).

---

## History

| Date | Median | Queries | Change |
| --- | --- | --- | --- |
| 2026-10-27 | SUMMARY 61 ms @ 366 d · 8 ms @ 30 d · 20 suppliers 19 ms @ 366 d | 1 | first audit — replaced `AnalyticGroupMetric`, `AnalyticTimeSearch` and the replaced ranking's headline |
| 2026-10-27 | unchanged per call | 1 | ✅ finding 1: the headline keyed without the page — a page turn is one scan, not two |
| 2026-12-19 | within noise of the base (a year's 200 suppliers 133 ms, a year's headline 144–148 ms on this host's larger seed) | 1 (+ `as_of`) | #469 — the generated fill over supplier's query: one statement where it was two |
