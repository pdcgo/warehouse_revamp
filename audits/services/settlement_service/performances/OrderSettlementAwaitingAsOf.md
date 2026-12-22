# OrderSettlementAwaitingAsOf — performance audit

**Verdict:** 🔴 heavy — the read rebuilds every order's sale from the log up to the day (97 024 sale rows → 97 024
groups at a year-end), 343 ms median in one query. That is about what the *Belum cair* tab's whole call costs on the
same seed (288–533 ms, 3 queries), so the report does not pay more than the tab does, but it is past every threshold.
No pure index fixes it: the three candidates timed below stay within the run's noise.
**Measured:** 2026-12-14 · `settlement_service/settlement_v1/settlement_awaiting_as_of.go` · seed 100 000 orders a
team, two teams: 217 352 `settlement_logs` rows a team (434 960 in all) and 100 000 `order_settlements` a team, posted
over 2026 (the tab audit's shape, spread over a year) · warm, 5 runs ·
[`settlement_awaiting_as_of_perf_test.go`](../../../../backend/services/settlement_service/settlement_v1/settlement_awaiting_as_of_perf_test.go)
(`-tags perfaudit`, log `perf_settlement4.log`, the quiet run)

| day | median | max | queries | total (Rp) |
| --- | --- | --- | --- | --- |
| 2027-02-28 (every row posted — the twin: equals the tab's 1 697 500 000) | 281 ms | 370 ms | 1 | 1 697 500 000 |
| 2026-12-31 (the year-end) | 343 ms | 399 ms | 1 | 1 988 900 000 |
| 2026-06-30 | 195 ms | 222 ms | 1 | 1 134 500 000 |
| 2026-01-31 | 168 ms | 183 ms | 1 | 438 500 000 |
| *the tab itself*, `OrderSettlementList` Belum cair page 1 | 533 ms (288 ms in the "none, again" pass) | 582 ms | 3 | — |

wall = db on every run (in Go: 0 – 0.5 ms). One query, no N+1, one row back. An earlier run on the same seed
(`perf_settlement.log`) measured 364 / 399 / 241 / 181 ms and the tab 376 ms; a third, on a loaded machine, ~3× of both.

```mermaid
pie showData
    title The year-end read, database execution time (ms, EXPLAIN 348 ms)
    "sale rows - seq scan" : 86
    "grouping per order (spills to disk)" : 125
    "payouts - seq scan + reversal anti join" : 107
    "anti join + sum" : 30
```

---

## Queries

| # | What | Rows | Time | Plan | Verdict |
| --- | --- | --- | --- | --- | --- |
| 1 | `SELECT COALESCE(SUM(initial_total),0) FROM (SELECT order_id, team_id, -SUM(change) … FROM settlement_logs WHERE team_id = ? AND settlement_type IN (initial types) AND posted_on <= ? GROUP BY order_id, team_id) AS order_settlements WHERE team_id = ? AND <recorded sale> AND NOT <paidOutBy(day)>` | 1 (97 024 groups) | 343 ms | Seq Scan ×2 → HashAggregate (5 batches, 1.6 MB on disk) → Hash Anti Join | 🔴 |

---

## Findings

### 1. The past is rebuilt per order on every call 🔴

The tab reads `order_settlements`, which only knows NOW. A past day's tab is therefore re-derived from the log: each
order's sale as of the day is −Σ its `initial_total` / `initial_total_cancel` rows posted by then — the projection's own
formula. At a year-end that is every order of the year (97 024 groups); the grouping alone is ≈ 125 ms and spills
(`work_mem` default) — no index removes it, an index only feeds it rows in another order.

```
Aggregate  (actual time=344.224..344.228 rows=1)
  ->  Hash Anti Join  (actual time=272.919..343.132 rows=19889)
        Hash Cond: (settlement_logs.order_id = fund.order_id)
        ->  HashAggregate  (actual time=165.098..210.949 rows=97024)
              Group Key: settlement_logs.order_id
              Batches: 5  Memory Usage: 8241kB  Disk Usage: 1584kB
              ->  Seq Scan on settlement_logs  (actual time=0.017..85.588 rows=97024)
                    Filter: (settlement_type = ANY ('{initial_total,initial_total_cancel}') AND posted_on <= '2026-12-31' AND team_id = 2)
                    Rows Removed by Filter: 337938
        ->  Hash  (actual time=107.441..107.444 rows=79998)
              ->  Hash Right Anti Join  (actual time=86.745..95.782 rows=79998)
                    Hash Cond: (undo.reverses_id = fund.id)
                    ->  Index Scan using settlement_logs_reverses_idx on settlement_logs undo  (rows=3783)
                    ->  Seq Scan on settlement_logs fund  (actual time=14.885..69.179 rows=81900)
                          Rows Removed by Filter: 353062
Execution Time: 348.126 ms
```

**→ Recommend:** (A, my pick) **accept it for #450.** The financial report reads it once per open, for one day (two
with the comparison period), and the screen already serving the same number — the tab — costs the same on this seed.
(B) A dated snapshot of the *Belum cair* total per team per day, written where the post path already recomputes
`order_settlements` — a denormalisation and a write-path change: the owner's and settlement's call, not built.
(C) Revisit only if the report is opened often enough for 0.3 s to matter.

### 2. Both sides seq-scan `settlement_logs` — cheap at two teams, growing with every team 🟡

The sale side and the payout side each read the whole table and keep the team's rows (337 938 and 353 062 removed).
At two teams the team is half the table, so the scans are a third of the time. With many teams the team's rows stay
the same while the scans grow with everyone's — that is where a partial index would pay.

Measured candidates (built inside the test's transaction, timed, dropped; ONE seed, one process, a "none, again" pass
for the noise — `ANALYZE` only, so an index-only scan still fetched every heap row: a floor, not a ceiling):

| candidate | as-of 2026-12-31 | as-of 2026-06-30 | the tab, page 1 | plan |
| --- | --- | --- | --- | --- |
| none (before) | 343 ms | 195 ms | 533 ms | 2 Seq Scans, HashAggregate |
| payout `(team_id, order_id, id) INCLUDE (posted_on) WHERE settlement_type = 'fund' AND reverses_id IS NULL` | 434 ms | 192 ms | 534 ms | payout side: Bitmap Index Scan |
| + sale `(team_id, posted_on, order_id) INCLUDE (change) WHERE settlement_type IN (initial types)` | 410 ms | 163 ms | 340 ms | Bitmap Heap Scan, still HashAggregate |
| + sale `(team_id, order_id) INCLUDE (posted_on, change) WHERE settlement_type IN (initial types)` | 336 ms | 141 ms | 309 ms | Index Only Scan → GroupAggregate (97 024 heap fetches) |
| none, again | 322 ms | 187 ms | 288 ms | as before |

No candidate beats "none, again" by more than the run-to-run spread at the year-end (322 → 336 ms); the best mid-year
figure is 1.3×. Not a clear gain → **not built**, and settlement_logs' writers were therefore not timed with it.

**→ Recommend:** re-measure on a many-team seed (e.g. 20 teams of the same shape, VACUUMed) before deciding — that is
the case the partial indexes are for. If built, the `(team_id, order_id) INCLUDE (posted_on, change)` sale index plus the
payout index, with every writer of `settlement_logs` (post_entry.go's `PostEntry` / `CancelSale` — the
`SettlementPost` RPC, the importer and the order listeners of order_sale.go all post through them — and
order_shop_move.go's moved entries) timed with and without them in one process — `settlement_type` and `reverses_id` sit in partial-index predicates, so no
update of those rows is HOT.

### 3. #505 — each awaiting order's create deductions, looked up after the anti join 🟡

Since #505 the read answers a second sum, `total_deduction_total`: the create deductions of every order still awaiting
at the day (an-order-carries-its-marketplace-deductions), so the Neraca's Piutang marketplace is what the marketplace
will pay. The seed gained them — three sold orders in five placed with Shopee's breakdown, six non-zero lines each, on
the sale's day: **566 624 log rows a team** (217 352 before). Two shapes, both timed against the read before #505 (its
GORM chain verbatim in the test, `awaitingAsOfOld`) on ONE seed in one process, interleaved, 2 passes × 5 runs; the
machine was shared with other cards' builds, so the absolute figures run 2–3× the quiet audit above — compare within a
run:

| run | day | before #505 | **built** — per-order LATERAL lookup | grouped — a FILTER per column in the stand-in |
| --- | --- | --- | --- | --- |
| 3 | 2026-12-31 | 767 / 749 ms | 811 / 860 ms (+6–15%) | 1 002 / 1 001 ms (+31–34%) |
| 3 | 2026-06-30 | 693 / 736 ms | 706 / 868 ms | 735 / 878 ms |
| 4 | 2026-12-31 | 875 / 825 ms | 1 016 / 1 089 ms (+16–32%) | 1 746 / 1 037 ms |
| 4 | 2026-06-30 | 647 / 843 ms | 850 / 788 ms | 951 / 879 ms |

(Run 2, on a box three times as loaded, put the lookup behind the grouping at the year-end — 3.1 s against 1.9–2.3 s —
and level mid-year; runs 3 and 4 are the quieter ones. Logs `perf3.log`, `perf4.log` in the card's scratch.)

EXPLAIN at the year-end (run 4): before 821 ms; built 1 145 ms — the sale's grouping and the payout's anti join exactly
as before (parallel), then a Nested Loop of **19 889 index scans on `settlement_logs_order_idx`** (≈ 4 deduction rows
each, 12 µs a lookup on the loaded box, 240 ms in all); grouped 1 749 ms — the deduction rows joined the grouping
(446 296 rows into 97 024 groups), which lost its parallel plan and spilled 11.6 MB. So the deductions are looked up
per AWAITING order: the cost follows the orders still unpaid, not every deduction row of the year. Twin at volume:
the read at the fixture's last day equals the tab's `total_initial_total` (1 697 500 000) and `total_deduction_total`
(−121 968 000).

**→ Built as measured** (#505, `settlement_awaiting_as_of.go`): + ≈ 0.05–0.25 s per Neraca column on a busy seller's
year-end where most orders carry a breakdown, one query as before. A partial index `(order_id) INCLUDE (posted_on,
change) WHERE settlement_type = 'deduction'` would make the lookups index-only — not measured, not built (the gain is
at most the 240 ms above, and every placement with a breakdown would write six more index entries).

---

## Proposed migration

None proposed now (finding 2: the measured gain is not clear on this seed). The candidate, for the re-measure:

```sql
-- backend/services/settlement_service/db_migrations/<n>_settlement_logs_as_of_reads.sql — NOT applied
CREATE INDEX settlement_logs_team_sale_idx ON settlement_logs (team_id, order_id) INCLUDE (posted_on, change)
    WHERE settlement_type IN ('initial_total', 'initial_total_cancel');
CREATE INDEX settlement_logs_team_payout_idx ON settlement_logs (team_id, order_id, id) INCLUDE (posted_on)
    WHERE settlement_type = 'fund' AND reverses_id IS NULL;
```

Cost: two more index inserts on every sale and payout row the importer posts — not measured.

---

## Not measured

- concurrency (single-caller measurement — a read, no san_race audit)
- cache-cold / cold-buffer behaviour
- a many-team table (the seed has two teams, so a seq scan reads only twice the team's rows)
- VACUUMed visibility (inside the test's transaction an index-only scan visits the heap for every row)
- production data distribution — the seed's sales are uniform over the year, payouts 7–20 days after; a seller with a
  long unpaid tail groups more orders per call
- the candidates' cost on settlement_logs' writers (not built, so not timed)

---

## Open questions

- [ ] Is ≈ 0.3 s per report open acceptable for Piutang marketplace (A), or does the owner want a dated snapshot of the
  *Belum cair* total (B — a write-path change)? I would take A and re-measure when the report has real use.

---

## History

| Date | Median (2026-12-31) | Queries | Change |
| --- | --- | --- | --- |
| 2026-12-14 | 343 ms (399 ms in the first run) | 1 | first audit (#450); three index candidates timed, none built |
| 2026-12-21 | 1 016 / 1 089 ms built, 875 / 825 ms before, same seed and run (a shared, loaded machine) | 1 | #505: + the awaiting orders' create deductions, looked up per order (finding 3); seed + six deduction rows on 3 sold orders in 5 |
