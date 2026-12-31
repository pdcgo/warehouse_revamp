# OrderGoodsCostTotal — performance audit

**Verdict:** 🔴 heavy — one aggregate, but it walks the seller's orders OF ALL TIME to find the moves in a window. Its plan
is now PINNED (finding 3, ✅ applied in #450 B2c: `SET LOCAL plan_cache_mode = force_custom_plan` and `jit = off` in the
read's own transaction): 151 ms for a year (was 462 ms on the reused generic plan), 226 ms for the long window (was
574 ms), 79 ms for a month (was 55 ms — the month's generic plan was the cheap one). Still past the 150 ms wall and 50 ms
single-query lines for a year and the long window: the walk of the seller's history is finding 1's to remove.

**Re-measured after the pin:** 2026-12-14 · same seed and file, one process, before → as built → the pin alone → before
again (log `s450b2c/ogct_perf2.log`). "Before" sends the read's exact statement on the same connection with the plan cache
in `auto` — six calls in, the generic plan (`pg_prepared_statements`: 19 generic, 5 custom after the pass):

| window (seller 2) | before (generic plan) | **as built (pin + jit off)** | the pin alone (JIT on) | before, again | queries |
| --- | --- | --- | --- | --- | --- |
| a year, 2026 | 462 ms | **151 ms** | 382 ms | 467 ms | 1 read + 2 SET LOCAL |
| a month, 2026-10 | 55 ms | **79 ms** | 96 ms | 57 ms | 1 read + 2 SET LOCAL |
| the long window, 2020-01-01 → 2026-12-31 | 574 ms | **226 ms** | 440 ms | 574 ms | 1 read + 2 SET LOCAL |

EXPLAIN: the generic plan (`EXECUTE` under `force_generic_plan`) 463 / 479 ms a year (JIT on / off), 588 / 579 ms the long
window; the custom plan a year 388 ms with JIT (247 ms of it compiling) → 163 ms with JIT off. A first earlier run of the
same passes measured the same (as built 149 / 75 / 215 ms). teamMovesSQL — the text the day re-fold also sends — is
untouched: `order_analytic_refold.go` is byte-identical (sha256 `2a3a5c59…`) and the read's SELECT text is the same
statement (the perf test runs it as the "before" and checks both answer the same goods).

In the financial report's seed (4.67 M rows over six services, `financial_report_perf_test.go`) the read is I/O-bound —
its timeline probes miss the buffers the report's other sources just used: one at a time 2.02 → 1.36 s a year,
2.21 → 1.56 s the long window; warm on one connection the long window is 194–247 ms with 0 generic plans in 9 calls.

---

**First measured:** 2026-12-14 · `selling_service/selling_v1/order_goods_cost_total.go` (#450 B2a — the financial report's
HPP) · seed: 20 071 orders a seller-year (the order metrics' busiest fixture's seller 2, `perfReportRows`), five sellers
over 2026 and seller 2 again over 2025 — 120 427 orders, 686 437 `order_timeline_logs` rows (8 in 10 orders run to
completed, 1 in 10 cancelled, 1 in 10 returned) · warm-up + 6 runs per window, `VACUUM`ed tables, four passes in one
process ·
[`order_goods_cost_total_perf_test.go`](../../../../backend/services/selling_service/selling_v1/order_goods_cost_total_perf_test.go)
(`-tags perfaudit`, log `perf4.log`; that first version's jit-off and index passes were replaced in B2c by the
before / as built / pin-alone passes above — the figures below are the read BEFORE its pin)

| window (seller 2) | as built | as built, again | jit off | with `orders (team_id, created_at)` | queries |
| --- | --- | --- | --- | --- | --- |
| a year, 2026 | 443 ms | 535 ms | 545 ms | 547 ms | 1 |
| a month, 2026-10 | 61 ms | 59 ms | 64 ms | 68 ms | 1 |
| the long window, 2020-01-01 → 2026-12-31 | 948 ms | 606 ms | 730 ms | 912 ms | 1 |

Earlier runs on the same seed (`perf2.log`, `perf3.log`): a year 419–550 ms, a month 59–63 ms, the long window
597–643 ms. The "as built" → "as built, again" drift (443 → 535 ms; 948 → 606 ms) is larger than any difference the two
probes made. One query, no N+1, one row back; wall ≈ db.

---

## Queries

| # | What | Rows | Time | Plan | Verdict |
| --- | --- | --- | --- | --- | --- |
| 1 | `WITH moves AS (teamMovesSQL) SELECT SUM(o.goods_cost) FILTER (…created/cancelled/return_arrived…) FROM moves m JOIN orders o ON o.id = m.order_id WHERE m.metric IN (…)` | 1 | 419 ms (custom, EXPLAIN) / 496 ms (generic) | custom: team's orders → 40 143 timeline probes; generic: window-wide timeline bitmap scan | 🔴 |

## Why it is heavy

The move rule is the order metrics' own (`teamMovesSQL`, shared with the day re-fold): a placement on the order's
`created_at`, a cancel / a return arrived on its TIMELINE row's `created_at`. The timeline row carries no team, and its
one index is `(order_id, created_at, id)` — so "this team's cancels in the window" can only be found by:

- **the custom plan** (EXPLAIN of the interpolated text): every order the seller ever placed (`orders_team_idx`, 40 143
  rows — two years, though the window is one) → one index probe of `order_timeline_logs_order_idx` each, on
  `(order_id, created_at range)` → filter the status. 254 093 buffer hits; 191 ms of execution with JIT off, and the
  planner's cost estimate for those probes (1.44 M) switches JIT on: **265 ms of the 419 ms is JIT compilation**
  (Inlining + Optimization + Emission). The cost grows with the seller's whole history, not with the window.
- **the generic plan** — what a production connection runs after five calls (the driver prepares the statement;
  `plan_cache_mode = auto` picks the generic plan because its ESTIMATE, 59 k, is far below the custom one's): with
  `team_id = $1` and the window as parameters, it reads the window's rows of EVERY team from `order_timeline_logs_order_idx`
  by its non-leading `created_at` (570 899 index entries for a year), filters 19 939 by status, then probes `orders_pkey`
  for each to drop the other teams — 496 ms, JIT on or off (EXPLAIN EXECUTE under `force_generic_plan`). This one grows
  with every team's activity.

`SET LOCAL jit = off` only helps the custom plan, and the walls barely move (545 ms) because the reused generic plan is
what runs.

## Findings and fixes (none applied — for discussion)

1. **The goods are not in the report the metrics already read.** `order_daily_reports` holds, per day and metric, the
   moved orders' `total` (= goods + fee) — the very rows the order metrics answer in 1–8 ms over 100 000 rows. Fold
   `goods_cost` beside it (a `goods` column the fold and the re-fold write from the same order read; a backfill from the
   orders for the folded days), and HPP becomes `Σ goods` of the team's created / cancelled / return_arrived rows in the
   window — bounded by team × window, the twin structural. Cost: a write-path change on the fold and the re-fold, a
   migration with a backfill, and the read inherits the fold's lag (`as_of_unix`). A denormalisation → the owner's call.
   **Recommended.**
2. **A team on the timeline row** (`order_timeline_logs.team_id`, written with each row, plus an index
   `(team_id, status, created_at)`): the arm becomes a range scan of the team's cancels / arrivals in the window. Also a
   denormalisation and a write on every status move — the owner's call; finding 1 is narrower.
3. **Pin the plan for this one statement** ✅ **applied (#450 B2c)** — `SET LOCAL plan_cache_mode = force_custom_plan`
   and `jit = off` in the read's own transaction. Measured (above): a year 462 → 151 ms, the long window 574 → 226 ms, a
   month 55 → 79 ms. JIT off is part of it because the custom plan's cost estimate switches the JIT on and compiling
   took 247 of its 388 ms; the pin alone (JIT on) was 382 / 440 / 96 ms. It still walks the seller's whole history —
   finding 1 removes that. Pinned by `order_goods_cost_total_plan_test.go` (both settings in force for the goods
   statement, neither left on the connection after; 4 mutations killed).
4. **Pure index — none.** `orders (team_id, created_at)` would serve only the placement arm (3 045 buffers, ~8 ms of the
   total); the plan kept `orders_team_idx` with it present, and every timing stayed inside the drift — no gain measured,
   not built. An index on the timeline cannot help while its rows carry no team: any window index serves the generic
   plan's every-team scan, not this team's.

## Where it is called

The financial report reads it once per window (`OrderReader.OrderGoods`, no chunking — the read has no span cap): a
Laba Rugi 2 calls (the period and the one before), a Neraca 3 (+ Laba ditahan's long window
`[BooksStart, previous.from − 1]`, the costliest). The calls run with the report's other sources, at most 4 at once
(`financial_report_v1.sourcesInFlight`, #450 B2c).

The day re-fold (`dayMoves`) runs the same fragment for one day and pays the same walk of the seller's orders — an
operator command, run by hand; not measured here. The pin does not reach it: it is SET LOCAL in this read's own
transaction, and teamMovesSQL's text is unchanged.

## History

| date | change | a year | a month | the long window |
| --- | --- | --- | --- | --- |
| 2026-12-14 | first audit (#450 B2a) — the driver's reused generic plan | 443–546 ms | 59–68 ms | 606–948 ms |
| 2026-12-14 | #450 B2c — plan pinned (`force_custom_plan` + `jit = off`, SET LOCAL) | 151 ms (was 462 ms) | 79 ms (was 55 ms) | 226 ms (was 574 ms) |
| 2026-12-31 | #579 — selling 00067's `order_timeline_logs (status, created_at)` index, on this audit's seed (`TestPerf_OrderTimelineStatusIndex_GoodsCostTotal`: the read as sent, without · with · with · without, 10 a side): the month's plan moves onto the index; the year and the long window keep `order_timeline_logs_order_idx` — no window slower | 185.8 → 190.3 ms (same plan; noise) | 110.5 → 56.6 ms | 462.1 → 383.4 ms (same plan; noise) |
