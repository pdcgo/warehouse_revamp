# LiabilityAnalyticService (MetricData / MetricSearch) — performance audit

**Verdict:** 🔴 heavy — for the ROOT team only, still after `00018`: its year-wide time groups take 0.5–2.5 s and its
headline 171–188 ms (>150 ms median, single statements >50 ms). Every team's own read is fast (≤ 70 ms).
**Applied:** ✅ liability `00018_liability_logs_pair_covering_idx` — finding 1's option A, a pure index
([a-pure-index-is-added-without-asking](../../../../docs/technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)):
root SUMMARY 2.9 s → 0.18 s, every writer within noise (#506 step 3a, below).
**Measured:** 2026-12-21 · `liability_service/liability_v1/metric_query.go` (#506 step 1) · seed 40 selling teams × 25
warehouses, every relationship moving every day for 548 days — 1 096 000 `liability_logs`, 2 000 `liability_balances` —
every read the last 366 days, both metrics per MetricData (two statements in one read-only snapshot) · warm, 3 runs
Probe: `go test -tags perfaudit -p 1 -run TestPerf_LiabilityMetric -v ./backend/services/liability_service/liability_v1/`
(`LM_PERF_ONLY=<name part>` / `LM_PERF_EXPLAIN=<name part>` narrow it and log the plans)
Index probe (committed + vacuumed copy): `go test -tags perfaudit -p 1 -timeout 60m -run
TestPerf_LiabilityMetricCoveringIndex -v ./backend/services/liability_service/liability_v1/` (`CV_ONLY=reads,siblings,b,window,writers`
narrows the sections, `CV_INDEX=window` puts the second candidate under test, `CV_QUICK=1` root SUMMARY alone)

**Step 1 — the first build, inside the probe's rolled-back transaction (no visibility map):**

| read | median | statements |
| --- | --- | --- |
| a warehouse — daily page 20 · page 200 · all 366 | 5.3 · 36.8 · 58.7 ms | 2 |
| a warehouse — weekly · monthly (all) · daily search | 51.4 · 49.9 · 28.4 ms | 2 · 2 · 1 |
| a warehouse — COUNTERPARTY search · page 20 · SUMMARY | 1.3 · 8.9 · 15.5 ms | 1 · 2 · 2 |
| a selling team — daily page 20 · SUMMARY | 4.8 · 6.2 ms | 2 |
| **root — daily page 20 · page 200 · monthly (all)** | **419 · 1 118 · 3 125 ms** | 2 |
| **root — daily search · COUNTERPARTY search · page 20 · SUMMARY** | **1 539** · 14.8 · **235 · 1 954 ms** | 1 · 1 · 2 · 2 |

**Step 3a — `00018` measured: a COMMITTED, VACUUMED copy** (`TestPerf_LiabilityMetricCoveringIndex`: the same seed in a
scratch schema, every production index copied, the visibility map set; one process, the index created / dropped
committed between phases — median ms, without (phase 1 · 4) → with (phase 2 · 3)):

| read | without `00018` | with `00018` | statements |
| --- | --- | --- | --- |
| **root — daily page 20 · page 200** | 809 · 610 · 2 636 · 1 683 | **478 · 568** · **1 316 · 1 392** | 2 |
| **root — monthly (all) · daily search** | 4 635 · 3 906 · 2 484 · 1 986 | **2 053 · 2 462** · **1 004 · 992** | 2 · 1 |
| root — COUNTERPARTY search · page 20 | 16.8 · 17.1 · 240 · 248 | 12.8 · 13.1 · 56.9 · 60.3 | 1 · 2 |
| **root — SUMMARY** | 2 900 · 2 794 | **171 · 188** | 2 |
| a warehouse — daily page 20 · page 200 · all 366 | 7.2 · 4.2 · 35.3 · 28.5 · 75.9 · 52.9 | 6.9 · 4.8 · 31.6 · 42.2 · 48.4 · 69.3 | 2 |
| a warehouse — weekly · monthly · daily search | 89.2 · 47.0 · 69.8 · 45.4 · 37.9 · 30.3 | 44.3 · 54.3 · 41.2 · 53.0 · 20.0 · 21.3 | 2 · 2 · 1 |
| a warehouse — COUNTERPARTY search · page 20 · SUMMARY | 1.6 · 1.0 · 18.1 · 12.9 · 32.3 · 20.2 | 0.6 · 1.2 · 3.3 · 4.6 · 5.1 · 5.1 | 1 · 2 · 2 |
| a selling team — daily page 20 · SUMMARY | 6.3 · 3.7 · 13.1 · 7.9 | 3.8 · 2.9 · 3.5 · 4.1 | 2 |
| control — LiabilityPositionList (reads no leg) | 3.3 · 2.6 | 3.1 · 3.7 | 7 |

Root SUMMARY's probe with `00018`: `Index Only Scan using liability_logs_pair_covering_idx`, `Heap Fetches: 0` (asserted
by the probe). A second process gave the same picture (root SUMMARY 2 778 · 2 411 → 157 · 192 ms).

```mermaid
pie showData
    title Where the time goes, ms — root monthly, one statement (before the day-sum fix)
    "opening probes, 2000 pairs" : 919
    "the window's legs, sorted by day" : 1468
    "the rest" : 21
```

---

## Findings

### 1. The opening edge walks back a year of every pair's legs — root reads 2 000 pairs

`positionAt` is `LiabilityPositionAsOf`'s read: the last leg by id before the edge, on `liability_logs_pair_idx
(team_id, counterparty_id, id DESC)`. The index holds no `created_at`, so the probe fetches each newer leg's heap row
to test it — `Rows Removed by Filter: 366` per pair, 0.46 ms × 2 000 pairs = **0.92 s per statement** (738 000 buffer
hits). A warehouse has 40 pairs (≈ 18 ms); the root team has every pair, twice (one statement per metric). It is the
whole cost of root's SUMMARY (1.95 s) and most of its time groups.

**Options:**
- **A — a covering pure index** `(team_id, counterparty_id, id DESC) INCLUDE (created_at, balance_after)` — ✅ **applied,
  liability `00018`** (#506 step 3a). The same walk, index-only once the visibility map is set. Measured on a committed,
  `VACUUM`ed copy (the table above): root SUMMARY 2 900 · 2 794 → 171 · 188 ms, root COUNTERPARTY page 20 240 · 248 →
  57 · 60 ms, a warehouse's SUMMARY 32 · 20 → 5 · 5 ms. What A leaves: the opening probe still walks the year of newer
  legs, now in the index (`Rows Removed by Filter: 366`, 0.08 ms a pair ≈ 0.16 s a statement, `Heap Fetches: 0`).
  - **Its siblings** — every other read of `liability_logs` over `(team_id, counterparty_id, …)` or `(team_id, …)`,
    custom and generic plan, without → with: `LiabilityPositionAsOf` a year back 6.6 · 7.1 → 1.9 · 2.4 ms (generic
    8.5 · 6.3 → 1.8 · 2.7), today 1.0 · 1.2 → 0.7 · 1.2 ms; `LiabilityLogList` (a pair: page 1, page 30, 30 days, one
    side) 0.8–2.0 ms either way; `LiabilityDaily` a warehouse's year 22.3 · 19.5 → 17.7 · 19.6 ms, a pair's year
    2.5 · 2.1 → 2.2 · 2.4 ms, 30 days 3.0 · 1.6 → 1.8 · 2.6 ms; control (`LiabilityPositionList`, `pairWaiting` inside it
    — they read `liability_balances` / `liability_payments`, no leg) 4.0 · 2.8 → 2.6 · 4.1 ms. None slower past noise;
    the generic plans take the new index wherever the old pair index served (no tie left on the old one).
  - **Its writers** — every INSERT into `liability_logs` is `postLeg`'s, two a posting. Whole call, median µs over
    120 calls a phase, each pass rolled back to a savepoint, without (1 · 4) → with (2 · 3), two of three processes:

    | writer | process 1 | process 3 |
    | --- | --- | --- |
    | `PostEntry` | 2 262 · 1 992 → 2 223 · 1 988 | 2 078 · 2 018 → 2 238 · 2 011 |
    | `PostEntry`, a reversal | 1 970 · 1 956 → 2 064 · 1 940 | 2 041 · 2 474 → 2 000 · 2 100 |
    | `ChargeOrder` (3 postings) | 5 943 · 5 848 → 5 993 · 5 961 | 6 754 · 8 086 → 6 003 · 7 995 |
    | `ReverseOrder` (a read + 3 reversals) | 7 642 · 7 246 → 7 374 · 7 281 | 8 534 · 7 726 → 7 628 · 9 097 |
    | `ChargeRestockCourier` | 2 030 · 2 008 → 2 065 · 2 001 | 2 030 · 1 942 → 1 981 · 2 068 |
    | `ChargeTransferCourier` | 2 142 · 2 087 → 2 082 · 2 030 | 2 199 · 1 988 → 2 159 · 2 098 |
    | `LiabilityPaymentConfirm` | 2 887 · 2 742 → 2 721 · 2 889 | 4 208 · 2 676 → 3 200 · 2 873 |
    | control — `LiabilityPaymentRecord` (writes no leg) | 1 359 · 1 279 → 1 325 · 1 432 | 1 644 · 1 267 → 1 545 · 1 309 |

    The INSERT alone (`EXPLAIN ANALYZE`, 20 · 60 legs a writer a pass): 42–53 µs → 44–52 µs (process 1), 53–87 → 54–94
    µs (process 3) — at most a few µs a leg, inside the control statement's own swing (the balance upsert, 92–165 µs).
    `liability_logs` is never updated, so no HOT question. The other courier writers (`ChargeReturnCourier`,
    `ChargeCustomShipmentCourier`) and the app's `liability_poster` are the same one `PostEntry` call.
  - ⚠ Measured with the visibility map wholly set. On a live table the newest legs since the last insert-triggered
    autovacuum are not yet all-visible, so that share of the walk still visits the heap.
- **B — probe by time**: `ORDER BY created_at DESC, id DESC LIMIT 1` on a `(team_id, counterparty_id, created_at)` index
  — one descent per pair. A query change, and it reads "last by time" where `LiabilityPositionAsOf` reads "last by id
  among those before the edge" — the same leg while `created_at` follows the id within a pair (`moveBalance`'s row lock
  makes it so on one clock), not by construction. A second position read: the owner's call. **Measured only** (a
  test-file probe: the service's own statements captured, only the probe swapped, A in place): the same figures as the
  service's answer — 90 fields of 6 statements (root SUMMARY, root monthly's 13 months, a warehouse's SUMMARY; both
  metrics), every one bit-identical on the seed. Root SUMMARY's statements 92 · 100 → **25 · 23 ms** (EXPLAIN 98 · 84 →
  28 · 23 ms) — the headline ≈ 50 ms; root monthly 918 · 864 → 882 · 904 ms (no gain: one probe per pair there, the time
  is finding 2's scan); a warehouse's SUMMARY 2.5 · 2.7 → 1.1 · 1.0 ms. Not applied — it is the owner's call.
- **C — a daily position report** folded in `PostEntry`'s transaction: a rollup, the owner's call. Not measured.

### 2. Root's time groups read every team's legs of the window — per metric

A time group sums each leg's step to its pair's side; for root that is every leg of the year (732 000), once per
metric. Summed per Jakarta day first, it is a hash of 366 days (the first build joined leg by leg and the planner sorted
the 732 000 legs by day, spilling 27 MB: monthly 4.7 → 3.1 s). What is left is the scan plus finding 1's probes.

**Options:** for the root team Hutang and Piutang are the same total (every pair is in both teams' books — acceptance
given 11), so one computation could serve both metrics — but the metrics are one query each (one-interface-per-metric),
so sharing it is a change to the generated contract, not this service's. Or C above.

**A second pure index, measured and NOT kept** (#506 step 3a): `liability_logs (created_at) INCLUDE (amount,
balance_after)` — root reads the window with no team, so no index serves it (a parallel seq scan of the whole ledger).
With A in place, one process, without (1 · 4) → with (2 · 3), ms: root daily page 20 712 · 466 → **85 · 77**, page 200
1 590 · 1 197 → 530 · 509, monthly 1 853 · 1 703 → 842 · 815, daily search 920 · 886 → 420 · 407. But the planner takes
it for a TEAM's own range too, and those reads slow past noise: `LiabilityDaily` a warehouse's 30 days 2.0 · 2.5 →
14.4 · 13.0 ms, its year under the generic plan 18.4 · 18.3 → 174 · 161 ms, a pair's year (generic) 9.5 · 9.4 → 27 · 29
ms; a warehouse's metric daily page 20 6.5 · 5.8 → 20.5 · 19.9 ms. A pure index that slows a sibling read is not added
without asking; anything more (a narrower index, a fenced query) is a change to the read — the owner's call.

**Owner, 2026-12-22 — A: go live as it is.** Root's year by day (~0.5 s a page) and by month (up to 2.5 s) is
accepted; the covering index (finding 1, A) stays; no `created_at` index; C (a daily pair-position table) is a
*Later* row, built only if the root team finds the read slow
([the-hutang-piutang-prototype-is-accepted](../../../../docs/business/analytic/rpc_provide_decision.md#the-hutang-piutang-prototype-is-accepted)).

### 3. Not a finding — a fill's page is cheap

A fill narrows to its asked periods (`san_metric.Asker`): root's newest 20 days read 20 days of legs and probe 20 days
back (419 ms, all probes). The page of 20 the screen opens on is the cheap case; the year-wide headline is not.

---

## History

| date | change | root monthly (all) | root SUMMARY | warehouse daily (all) |
| --- | --- | --- | --- | --- |
| 2026-12-21 | first cut — per pair and period its last leg (`DISTINCT ON` + `LAG`) | 7 115 ms | — | 153 ms |
| 2026-12-21 | each leg's step to its pair's side, telescoped | 4 727 ms | 1 836 ms | 64 ms |
| 2026-12-21 | the legs summed per day before the periods | 3 125 ms | 1 954 ms | 59 ms |
| 2026-12-21 | liability `00018` — the covering pair index (finding 1, A), on a committed + vacuumed copy: without → with | 4 635 · 3 906 → 2 053 · 2 462 ms | 2 900 · 2 794 → 171 · 188 ms | 75.9 · 52.9 → 48.4 · 69.3 ms |

The rolled-back probe (`TestPerf_LiabilityMetric`) re-run with `00018` applied reads root SUMMARY 2 411 ms, monthly
3 926 ms: inside its uncommitted transaction no page is all-visible, so the covering index still visits the heap there —
quote the committed copy's figures for this index.
