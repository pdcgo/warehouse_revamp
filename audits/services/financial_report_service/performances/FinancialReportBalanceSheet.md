# FinancialReportBalanceSheet — performance audit

**Verdict:** 🔴 heavy — a busy selling team's Neraca takes 5.1–5.4 s (a month) and 6.7–6.8 s (a year): 23 source calls,
three of them owned elsewhere and slow on their own (the stock's value at last year's end, *Belum cair* at each period's
end, HPP over Laba ditahan's long window). A warehouse's Neraca 0.9–1.5 s, on the long window's ExpenseDaily and
LiabilityDaily reading cold pages.
**Measured:** 2026-12-14 · `financial_report_service/financial_report_v1/financial_report_balance_sheet.go` through the
REAL wired service — the seven adapters (`backend/cmd/app_development/financial_report_deps.go`) over the owning
services' in-process handlers on the committing pool, fan-out capped at 4 · seed: a year of one busy selling team and one
busy warehouse in every source at the sources' own perf-test volumes, other teams beside them — 4.67 M rows (the seed is
listed in [FinancialReportIncomeStatement.md](FinancialReportIncomeStatement.md)) · warm, median of 5 ·
[`financial_report_perf_test.go`](../../../../backend/cmd/app_development/financial_report_perf_test.go)
(`-tags perfaudit`, its own database)

| team · grain | wall (median) | statements | source calls | slowest source (in the read) |
| --- | --- | --- | --- | --- |
| selling · MONTHLY | 5.11 s (5.29 / 5.41 s) | 66 | 23 | ExpenseDaily, books' start → the month before last — 3.51 s |
| selling · YEARLY | 6.66 s (6.71 / 6.79 s) | 61 | 23 | OrderSettlementAwaitingAsOf, this year's end — 3.41 s |
| warehouse · MONTHLY | 1.50 s (1.49 s; runs 1.0–1.9 s) | 28 | 10 | ExpenseDaily / LiabilityDaily, books' start → the month before last — 1.0–1.8 s |
| warehouse · YEARLY | 895 ms (916 ms) | 27 | 10 | ExpenseDaily, books' start → the year before last — 971 ms |

Before this pass (no fan-out cap, OrderGoodsCostTotal on its generic plan), same seed: selling 4.90–5.52 s / 6.59–6.98 s,
warehouse 1.14–1.82 s / 0.72–1.12 s.

**A day (DAILY, #455 — 2026-12-15, the same seed, beside a live tester run):** a day's Neraca costs what a month's does —
the same 66 / 28 statements and 23 / 10 source calls, the as-of reads from the books' start dominating. Selling: a past
day 6.43 s, today 6.35 s — this run's month 7.30 s, year 9.44 s; slowest source ExpenseDaily over Laba ditahan's long
window (4.3 s). Warehouse: a past day 1.22 s, today 1.31 s — this run's month 1.66 s; slowest LiabilityDaily over the
long window (1.2–1.3 s). No new finding: findings 1–4 below are the day's too, and their fixes stay the owner's.

```mermaid
pie showData
    title Selling team YEARLY, the sources run one at a time (ms)
    "OrderGoodsCostTotal x3" : 3134
    "OrderSettlementAwaitingAsOf x2" : 2644
    "inventory MetricData x2" : 2248
    "ExpenseDaily x3" : 1066
    "LiabilityDaily x3" : 998
    "accounts summary and shipping" : 489
    "LiabilityPositionAsOf x2" : 306
    "settlement MetricData x3" : 204
```

The read overlaps them (≤ 4 at once): 11.1 s of source time in a 6.7 s wall.

---

## Queries

23 source calls for a selling team: 5 sources × 3 Laba Rugi windows (the period, the period before, and Laba ditahan's
`[BooksStart, previous.from − 1]`) + 4 positions × 2 days. 10 for a warehouse. Fixed per window, never per row.

| # | Source (statement) | One at a time, in the report | Warm, one connection (calls 1–5 → 6–9) | Verdict |
| --- | --- | --- | --- | --- |
| 1 | inventory MetricData Ready — `Σ batches now − Σ changes after the edge` at last year's end | 1.91 s | 2.41 s → 2.15 s | 🔴 |
| 2 | OrderSettlementAwaitingAsOf — `SUM(initial_total) FROM (… settlement_logs GROUP BY order_id) …` | 1.25–1.39 s each | 235–254 ms → **386–399 ms** (generic plan) | 🔴 |
| 3 | OrderGoodsCostTotal — long window / a year | 0.62–1.70 s | 204 ms → 194 ms (pinned) | 🔴 |
| 4 | ExpenseDaily — long window | 0.38–1.05 s | 56 ms → 53 ms | 🟡 cold pages |
| 5 | LiabilityDaily — long window | 0.35–0.95 s | 72 ms → 65 ms | 🟡 cold pages |
| 6 | LiabilityPositionAsOf — last year's end | 300 ms | — | 🟡 |

---

## Findings

### 0. The fan-out had no cap ✅ built (#450 B2c)

23 source calls at once, each its own connection from a pool with no cap: a burst of Neraca reads ran Postgres out of
connections (SQLSTATE 53300, phase B2b's race run). `sourcesInFlight = 4` caps each read's errgroup — the smallest cap
within ~10 % of the uncapped wall (sweep in one process, selling month / year: uncapped 5.52 / 6.98 s, at 8 4.84 / 6.67 s,
at 4 5.30 / 5.89 s, at 3 6.05 / 6.25 s, at 2 6.83 / 6.97 s, serial 9.04 / 12.20 s). Capped, the sources queue less on
the database: their summed time fell from 57.2 s to 19.9 s. The warehouse, same process: 1.29 → 1.35 s (month, inside
its 1.0–1.9 s spread), 1.12 → 0.90 s (year).

### 1. The stock's value at last year's end reads a year of changes 🔴

Ready stock is read backwards from today — the batches now, less every change of the owner after the edge — so the
YEARLY Neraca's previous column (last 31 December) reads the whole year of `inventory_stock_daily_changes` for the
seller: 2.1–2.4 s warm on one connection, 1.9 s in the report (this year's end: 0.34 s).

**→ Recommend:** the owning audit's finding 1 —
[`audits/services/inventory_service/performances/MetricData.md`](../../inventory_service/performances/MetricData.md)
(*Ready stock far back reads one heap page per change after the edge*, open: a read-cost-vs-write-path trade-off). Not a
report change.

### 2. *Belum cair* rebuilds every order's sale, and gets slower on the reused plan 🔴

OrderSettlementAwaitingAsOf groups every sale row of the team up to the day (≈97 000 orders), twice per Neraca. New here:
on one connection its warm calls 3–5 take 222–254 ms and calls 6–9 368–399 ms, and the connection's
`pg_prepared_statements` row for it reads 5 custom plans and 4 GENERIC — calls 6–9 ran the plan Postgres reuses from the
sixth call, ≈65 % slower. The app's pool keeps its two idle connections, so production reaches that plan quickly. (The
goods read on the same connection: 9 custom, 0 generic — OrderGoodsCostTotal's pin holds.)

**→ Recommend:** the owning audit —
[`audits/services/settlement_service/performances/OrderSettlementAwaitingAsOf.md`](../../settlement_service/performances/OrderSettlementAwaitingAsOf.md).
Add to it: pin the read's plan as OrderGoodsCostTotal's now is (`SET LOCAL plan_cache_mode = force_custom_plan` in its
own transaction) — ≈390 → ≈240 ms on these figures, to be measured in settlement's own perf test before it is built. Its
structural finding (the read groups the whole log) stays that audit's.

### 3. HPP over Laba ditahan's long window walks the seller's history 🔴

Every Neraca reads Laba ditahan from `BooksStart` — HPP over 2020 → the month before last: 1.6–1.7 s one at a time in the
report (194 ms warm), plus the two periods' HPP.

**→ Recommend:** OrderGoodsCostTotal's own finding 1 (fold the goods into `order_daily_reports`) —
[`audits/services/selling_service/performances/OrderGoodsCostTotal.md`](../../selling_service/performances/OrderGoodsCostTotal.md).
A rollup of closed years' Laba bersih would remove the long window entirely, but it is a stored copy of a figure the
design reads live (ledger-is-retired-as-a-context) — not recommended while finding 1 is open.

### 4. The long window reads cold pages 🟡

ExpenseDaily and LiabilityDaily over `BooksStart` → the month before last are 53–72 ms warm but 0.4–1.8 s in the report:
the report reads six services' largest tables in one call, far past this host's 128 MB of shared buffers. The
warehouse's whole Neraca is this (1.0 + 0.95 s of its 2.1 s one at a time).

**→ Recommend:** nothing in the report; re-measure on production's memory before tuning any source.

### 5. The cap bounds one read, not the pool 🟡

`sourcesInFlight` holds ONE read to 4 connections; the app's pool (`NewDatabase`, `cmd/app_development/deps.go`) has no `SetMaxOpenConns`,
so 25 Neraca reads at once still open 100 — the server's `max_connections` here.

**→ Recommend:** a cap on the app's pool (`SetMaxOpenConns`, sized under the server's limit) — a platform change beyond
this service, the owner's call. I would take it: it protects every fan-out, not only this one.

---

## Not measured

- many reads at once beyond the race test's six (`financial_report_fanout_race_test.go`, `-tags raceaudit`)
- production's memory: these walls are dominated by buffer misses on a 128 MB-shared-buffer dev host shared with other
  test runs (run-to-run spread up to ±25 %; the warehouse month 1.0–1.9 s)
- data skew: the seed spreads each team's rows evenly over the year

---

## Open questions

- [ ] Pin OrderSettlementAwaitingAsOf's plan like OrderGoodsCostTotal's (finding 2) — A: measure it in settlement's own
  perf test and keep it if faster (recommended) · B: leave it.
- [ ] A cap on the app's DB pool (finding 5) — A: `SetMaxOpenConns` in `NewDatabase` (recommended) · B: per-service
  caps only, as here.
- [ ] Inventory's far-back Ready stock (finding 1) and HPP's denormalisation (finding 3) — their own audits' questions.

---

## History

| date | change | selling YEARLY | selling MONTHLY | warehouse |
| --- | --- | --- | --- | --- |
| 2026-12-14 | first audit, as built in #450 B2a/B2b (uncapped, generic plan) | 6.59–6.98 s | 4.90–5.52 s | 0.72–1.82 s |
| 2026-12-14 | #450 B2c: fan-out capped at 4, OrderGoodsCostTotal pinned | 6.66–6.79 s | 5.11–5.41 s | 0.90–1.50 s |
