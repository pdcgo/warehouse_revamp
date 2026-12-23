# Order fees (ChargeOrder / ReverseOrder) — performance audit

**Verdict:** ✅ **fixed** (2026-12-23, #550) — the cancel's read of what was charged is one probe: **0.03 ms** however
many orders the selling team has. *Was:* 🟡 a read on a growing range — it walked every leg the selling team was ever
charged, **1.1 ms at 10 000 orders, 11.5 ms at 100 000**, linear in the team's history.
**Applied:** ✅ liability `00020_liability_logs_team_source_idx` — `liability_logs (team_id, source_id)`, a pure index
([a-pure-index-is-added-without-asking](../../../../docs/technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)):
no query, write, constraint or result changes.
**Measured:** 2026-12-23 · `liability_service/liability_v1/order_fees.go` (`ReverseOrder` → `reverseCharged`; a late
placement → `reverseIfCancelled` → `reverseCharged`, #549) · a COMMITTED, VACUUMed copy of the ledger in a scratch schema
(every production index under its own name): one busy selling team — 10 000 orders over a year (22 000 legs; every tenth
cancelled), then 100 000 (220 000 legs) — beside `TestPerf_LiabilityMetric`'s year (1 096 000 legs, 40 sellers × 25
warehouses), the whole ledger written in time order · each call its own transaction on one pinned connection, batched
100 calls a sample (Windows' clock ticks in ~0.5 ms steps), median of 3 · one process, the index created and dropped
committed between phases, without (phase 1 · 4) → with (phase 2 · 3)
Probe: `go test -tags perfaudit -p 1 -timeout 60m -run TestPerf_OrderFeesReverseRead -v
./backend/services/liability_service/liability_v1/` (`RR_ONLY=plans,sides,siblings,reads,writers` narrows the
sections, `RR_ORDERS=<n>` sizes the busy team; with `00020` migrated the copy starts with the index and the first
without-phase drops it)

| call (each its own transaction) | 10 000 orders: without → with | second process | 100 000 orders: without → with | statements |
| --- | --- | --- | --- | --- |
| **the read alone** (server time) | **1.10 · 1.18 → 0.030 · 0.028 ms** | 1.13 · 1.11 → 0.029 · 0.039 ms | **11.86 · 11.06 → 0.026 · 0.030 ms** | 1 |
| **a cancel** (the cancel kept, the read, 2 reversals) | **8.63 · 8.54 → 7.16 · 7.15 ms** | 8.41 · 8.72 → 7.13 · 7.22 ms | **19.69 · 19.68 → 7.08 · 7.09 ms** | 12 |
| **a cancel that comes first** (kept, the read finds nothing) | **2.98 · 3.01 → 1.68 · 1.72 ms** | 3.05 · 2.98 → 1.64 · 1.72 ms | **14.00 · 13.87 → 1.80 · 1.66 ms** | 2 |
| the late placement (2 fees, then the read, 2 reversals) | 12.63 · 12.83 → 11.67 · 11.89 ms | 12.76 · 13.91 → 11.45 · 11.48 ms | 23.75 · 23.26 → 11.35 · 11.56 ms | 22 |
| control: a placement (2 fees, no read of the legs) | 5.55 · 5.59 → 6.04 · 5.76 ms | 5.54 · 5.78 → 5.64 · 5.73 ms | 5.34 · 5.59 → 5.49 · 5.65 ms | 11 |

The placement never reads the legs: its spread (5.3–6.8 ms per sample on both sides) is the machine's noise.

```mermaid
pie showData
    title A cancel at 100 000 orders, ms — before 00020
    "the read of what was charged" : 11.5
    "keeping the cancel, the 2 reversals" : 8.2
```

---

## Findings

### 1. The read of what was charged walked the selling team's whole history — ✅ applied `liability_logs_team_source_idx`

`reverseCharged` reads the selling team's order-fee legs of ONE order: `team_id = ? AND source_id = ? AND reversal =
false AND source_type IN ('order_fee', 'product_fee') ORDER BY id`. It knows the order and the team, not who was billed —
and every index starting with `team_id` puts the counterparty (`liability_logs_source_idx`, `_pair_idx`,
`_pair_covering_idx`) or the time (`_team_created_idx`) second. PostgreSQL 17 cannot skip the second column, so the plan
was `Index Scan using liability_logs_source_idx` with only `team_id` bounding the walk: every entry of the team is tested
against the other conditions. At 100 000 orders:

```
Sort  (actual time=10.629..10.630 rows=2)   Buffers: shared hit=3246
  ->  Index Scan using liability_logs_source_idx on liability_logs  (actual time=5.262..10.619 rows=2)
        Index Cond: ((team_id = '7550001') AND (source_type = ANY ('{order_fee,product_fee}')) AND (source_id = '55099999') AND (reversal = false))
Execution Time: 10.657 ms
```

With `(team_id, source_id)`: `Index Scan using liability_logs_team_source_idx`, `Index Cond: (team_id, source_id)`, the
type and reversal a filter on the order's few legs — 4 buffers, 0.03 ms, the same under the custom and the generic plan
(the driver prepares every statement; `EXPLAIN EXECUTE` under `force_generic_plan` picks it too). An order is read the
same whether it is the team's newest or its oldest.

Every cancel runs it, and so does a placement that finds its cancel already kept (#549). A cancel is a Pub/Sub push
nobody waits on, so the cost was never on a screen — but it grew with every order a seller ever placed, and the
cancel-first path paid it in full for an order with nothing charged yet.

**What the index costs** (`TestPerf_LiabilityMetricCoveringIndex`'s sections, this index under test, same run):

- **Every other read of liability_logs** — none uses it: across the with-phases of the siblings and of every metric read
  the index served **0 scans** (`pg_stat_user_indexes`, logged as `RRIDXSCAN` when it is dropped; the plans' own
  EXPLAIN runs, the positive control, 24), and none slows, custom and generic plan alike: LiabilityPositionAsOf
  (a warehouse a year back 1.7 · 1.8 → 2.1 · 2.0 ms wall, server 1.4 · 1.4 → 1.3 · 1.4 ms), LiabilityLogList (pages 1 and
  30, the last 30 days, the payable side: 1.0–2.1 → 1.4–1.7 ms, server 0.1–0.6 either way), LiabilityDaily (a year 11.9 ·
  12.0 → 11.9 · 11.3 ms), every MetricData / MetricSearch read (root SUMMARY 160 · 171 → 159 · 159 ms, still an
  `Index Only Scan` of the covering index with 0 heap fetches; root monthly 1 562 · 1 503 → 1 550 · 1 521 ms; a
  warehouse's 4–31 ms either way). No other prepared statement's generic plan uses the new index.
- **Every writer** — each leg adds one index entry: the leg's INSERT alone 49–56 → 54–62 µs (server time), every writer's
  whole call within noise: PostEntry 2.03 · 1.88 → 1.92 · 1.84 ms, a reversal 1.82 · 1.83 → 1.84 · 1.84 ms, ChargeOrder
  (3 postings) 5.85 · 5.92 → 5.74 · 5.82 ms, ChargeRestockCourier 2.08 · 1.96 → 1.90 · 2.04 ms, ChargeTransferCourier
  2.02 · 2.07 → 1.93 · 1.97 ms, LiabilityPaymentConfirm 2.57 · 2.58 → 2.59 · 2.64 ms (control LiabilityPaymentRecord, no
  leg: 1.19 · 1.19 → 1.19 · 1.22 ms).

**Not a query change, not asked:** the read keeps its text; only the plan moves.

### ⚠ The ~26 ms that raised this card was the harness's

`order_fees_cancel_first_perf_test.go` (#549) times its calls inside the test's ONE rolled-back transaction, each
posting a savepoint in it; every call there slows round after round (a placement 3.5 → 12.7 → 36 ms, a cancel 28 → 102
→ 299 ms over its three rounds). Its sides compare with each other on one run; its absolute figures are not
production's — on committed rows the read was 1.1 ms at the same 10 000 orders (its header now says so).

---

## History

| date | change | the read, 10 000 orders | the read, 100 000 orders | a cancel, 100 000 orders |
| --- | --- | --- | --- | --- |
| 2026-12-23 | liability `00020` — `(team_id, source_id)`, on a committed + vacuumed copy: without → with | 1.10 · 1.18 → 0.030 · 0.028 ms | 11.86 · 11.06 → 0.026 · 0.030 ms | 19.69 · 19.68 → 7.08 · 7.09 ms |
