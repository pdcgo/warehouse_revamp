# FinancialReportIncomeStatement — performance audit

**Verdict:** 🔴 heavy for a busy selling team's YEAR — 2.2–2.4 s, almost all of it HPP's goods read
(OrderGoodsCostTotal) over this year and last; a selling team's month is 190–260 ms, a warehouse's 81–96 ms. 22–35
statements a read (the sources' own, chunked per calendar year), none of them per row.
**Measured:** 2026-12-14 · `financial_report_service/financial_report_v1/financial_report_income_statement.go` through
the REAL wired service — the seven adapters (`backend/cmd/app_development/financial_report_deps.go`) over the owning
services' in-process handlers on the committing pool, fan-out capped at 4 · seed: a year of one busy selling team and one
busy warehouse in every source, at the sources' own perf-test volumes, other teams beside them — 4.67 M rows (below) ·
warm, median of 5 ·
[`financial_report_perf_test.go`](../../../../backend/cmd/app_development/financial_report_perf_test.go)
(`-tags perfaudit`, its own database: `TEST_DATABASE_URL=…dbname=warehouse_test_fr_perf`)

| team · grain | wall (median) | statements | source calls | slowest source (in the read) |
| --- | --- | --- | --- | --- |
| selling · MONTHLY | 261 ms (190 / 221 ms in two more runs) | 35 | 12 | settlement MetricData, this month — 251 ms |
| selling · YEARLY | 2.18 s (2.27 / 2.39 s) | 34 | 12 | OrderGoodsCostTotal, this year — 2.14 s |
| warehouse · MONTHLY | 81 ms (83 ms) | 23 | 6 | the accounts' summary, books' start → month end — 69 ms |
| warehouse · YEARLY | 90 ms (96 ms) | 22 | 6 | ExpenseDaily, this year — 66 ms |

Before this pass (no fan-out cap, OrderGoodsCostTotal on its generic plan), same seed: selling 258–299 ms / 2.69–2.74 s,
warehouse 106–110 ms / 104–112 ms.

**A day (DAILY, #455 — 2026-12-15, the same seed, re-run beside a live tester run, so every figure sits above the 12-14
ones):** the same 35 / 23 statements and 12 / 6 source calls as a month, each over one day. Selling: a past day 225 ms,
today 259 ms — this run's month 318 ms, year 3.36 s; slowest source settlement's MetricData over the day (200–231 ms).
Warehouse: a past day 91 ms, today 100 ms — this run's month 93 ms; slowest the accounts' summary (80–97 ms). A day is
never slower than its month.

Seed (the sources' busiest perf fixtures, reproduced with `INSERT … SELECT generate_series`): settlement 146 000
shop-days, 434 704 log rows and 200 000 order accounts (100 000 orders a team, two teams) · selling 120 426 orders and
686 436 timeline rows (≈20 000 a seller-year; the selling team two years, four other sellers one) · liability 575 000 legs
over three years · expense 548 000 rows (ten teams × three years) · financial_account 10 000 accounts, 50 000 log rows,
85 410 daily rows · inventory 1 460 000 stock-change rows, 200 000 batches, 2 000 transfers.

```mermaid
pie showData
    title Selling team YEARLY, the sources run one at a time (ms)
    "OrderGoodsCostTotal x2" : 2493
    "LiabilityDaily x2" : 784
    "ExpenseDaily x2" : 679
    "accounts summary x2" : 233
    "settlement MetricData x2" : 176
    "FinancialAccountShippingTotal x2" : 138
```

The read overlaps them (≤ 4 at once): 4.3 s of source time in a 2.2 s wall.

---

## Queries

The read's statements are its sources' — 12 source calls for a selling team (5 sources × 2 periods + the accounts at each
period's end), 6 for a warehouse. Their count is fixed per window, never per row: the accounts' summary from the books'
start is one MetricData call per calendar year since `BooksStart` (2020 → 7 calls) plus one MetricSearch.

| # | Source (statement) | Time in the read | Warm, one connection | Verdict |
| --- | --- | --- | --- | --- |
| 1 | OrderGoodsCostTotal — `WITH moves AS (teamMovesSQL) SELECT SUM(goods_cost) …` a year | 2.14 s | ≈150 ms (its own perf test) | 🔴 |
| 2 | LiabilityDaily — `SELECT date_trunc('year', …), source_type, SUM(amount) FROM liability_logs …` a year | 0.3–0.6 s | 21–23 ms | 🟡 cold pages |
| 3 | ExpenseDaily — `SELECT date_trunc('year', occurred_at), kind, SUM(…) FROM expense_records …` a year | 0.3–0.7 s | 20 ms | 🟡 cold pages |
| 4 | settlement MetricData — `WITH buckets … FROM shop_settlement_daily_reports` a month | 104–251 ms | 105 ms | 🟡 |
| 5 | the accounts' summary — 7 × MetricData + MetricSearch from the books' start | 42–254 ms | 44–67 ms | ok |

---

## Findings

### 0. The fan-out had no cap ✅ built (#450 B2c)

A selling Laba Rugi opened 12 connections at once (a Neraca 23), from a pool with no cap, and a burst of reads ran
Postgres out of connections (SQLSTATE 53300). `sourcesInFlight = 4` (`financial_report_v1/sources.go`) caps each read's
errgroup; picked as the smallest cap within ~10 % of the uncapped wall on every read (sweep in one process: uncapped
258 ms / 2.69 s, at 4 256 ms / 2.57 s, at 3 291 ms / 2.53 s, at 1 505 ms / 5.44 s). The warehouse's Laba Rugi got faster
(106 → 82 ms, 104 → 78 ms). Pinned by `sources_limit_test.go`.

### 1. HPP's goods read walks the seller's whole history 🔴

OrderGoodsCostTotal finds a window's moves through the order metrics' move rule: every order the seller ever placed →
one timeline probe each (40 142 orders → 40 142 index probes, for a window of 20 000). Its plan is now pinned to the
custom plan with `jit = off` (this pass: a year 462 → 151 ms, the long window 574 → 226 ms on its own perf test), but in
the report the probes miss the buffers the other sources just used: 1.36–1.69 s a year one at a time, 2.1–2.3 s beside
them.

**→ Recommend:** the owning audit's finding 1 —
[`audits/services/selling_service/performances/OrderGoodsCostTotal.md`](../../selling_service/performances/OrderGoodsCostTotal.md):
fold `goods_cost` into `order_daily_reports` beside the moved orders' total, so HPP is a sum over the team × window
rows the order metrics read in 1–8 ms. A denormalisation (a write on the fold and the re-fold, a backfill) — the owner's
call; I would take it, since this read is the report's largest single cost.

### 2. The sources read cold pages 🟡

Every source's first call on a connection pays its buffer misses: ExpenseDaily (the warehouse's year) 558 ms cold →
20 ms warm, LiabilityDaily (the same) 123 → 23 ms, OrderGoodsCostTotal's long window 1.58 s → 194 ms
(`TestPerf_FinancialReportSourcesOnOneConnection`).
The report reads six services' biggest tables in one call — far more than this host's 128 MB of shared buffers — so
each source evicts what the next needs. Most of the 2.2 s wall is I/O, not plans.

**→ Recommend:** nothing in the report. Re-measure on production's memory before tuning any source further; a source
that stays slow there is the owning service's audit (finding 1 above).

### 3. 22–35 statements a read 🟡

Over the skill's 5-statement line, but fixed per window: chunking (a metric reads at most a calendar year), the
accounts' summary from 2020 to the period's end (7 + 1 statements a summary, two summaries), two SET LOCALs per goods
read. Warm, the accounts' summary is 44–67 ms. It grows by one chunk a calendar year.

**→ Recommend:** keep. If it ever matters, a financial_account read of the summary from the books' start in one call
(no year cap) — a contract question for financial_account, not a fix here.

---

## Not measured

- a cold start of the whole app, and several reads at once beyond the race test's six (the cap bounds ONE read; the
  pool itself has no cap — see the Neraca's audit, finding 5)
- production's memory: the walls here are dominated by buffer misses on a 128 MB-shared-buffer dev host shared with
  other test runs (run-to-run spread up to ±25 %)
- data skew: the seed spreads each team's rows evenly over the year

---

## Open questions

- [ ] OrderGoodsCostTotal's finding 1 (fold the goods into `order_daily_reports`) — A: build it (recommended) · B: keep
  the live read with its pinned plan.

---

## History

| date | change | selling YEARLY | selling MONTHLY | warehouse |
| --- | --- | --- | --- | --- |
| 2026-12-14 | first audit, as built in #450 B2a/B2b (uncapped, generic plan) | 2.69–2.74 s | 258–299 ms | 106–112 ms |
| 2026-12-14 | #450 B2c: fan-out capped at 4, OrderGoodsCostTotal pinned | 2.18–2.39 s | 190–261 ms | 81–96 ms |
| 2026-12-21 | #504: Biaya marketplace takes the order-create deductions — settlement's source also asks `SettlementDeductionTotal` once per window (+1 statement, ≈2 ms a month / ≈24 ms a year on a 200-shop team, [audit](../../settlement_service/performances/SettlementDeductionTotal.md)); the whole read not re-run | +≈24 ms est. | +≈2 ms est. | unchanged (reads no settlement) |
