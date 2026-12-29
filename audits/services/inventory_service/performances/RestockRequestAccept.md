# RestockRequestAccept — performance audit

**Verdict:** ✅ all three findings fixed (2026-10-17) — **17 statements for one line and for twenty**, 14.1 ms at twenty
(was 190 and 62.0 ms). Still over the 5-statement line: the accept writes the restock's own rows, mints into both ledgers
and records a transaction with items, whatever its lines.
**Measured:** 2026-10-17 · `inventory_service/inventory_v1/restock_request_accept.go` → `inventory_mutations.PostRestock` · the
background volume of [OrderTransactionCreate](OrderTransactionCreate.md) plus `restocks` 10 000 and `restock_items` 50 000 ·
each line 10 in the box, 1 broken, 9 onto one rack · restocks raised before the timer · warm, 5 runs

| lines | median wall | queries | before (2026-10-17, first audit) |
| --- | --- | --- | --- |
| 1 | 6.9 ms | 17 | 7.5 ms · 19 |
| 20 | 14.1 ms | **17** | 62.0 ms · 190 |

```mermaid
pie showData
    title Where the time goes at 20 lines (ms)
    "batches minted, logged, priced" : 3.5
    "rack rows - ensure, lock, update, log" : 2.6
    "the restock - lock, lines, counts, problems, status, trail" : 7.6
    "transaction and items" : 2.1
```

---

## Queries (20 lines)

| # | What | ×N | Time | Plan | Verdict |
| --- | --- | --- | --- | --- | --- |
| 1 | the restock locked, its lines | 2 | 1.6 ms | pkey · `restock_items` by restock | ok |
| 2 | `SELECT count(*) FROM placements WHERE id IN (…) AND warehouse_id = ? AND deleted_at IS NULL` | 1 | 0.5 ms | pkey | ✅ was ×20 |
| 3 | `UPDATE restock_items AS i SET received_count … FROM unnest(…)` | 1 | 1.0 ms | pkey | ✅ was ×20 |
| 4 | `INSERT INTO restock_problem_items …` (20 rows) | 1 | 1.1 ms | — | ✅ was ×20 |
| 5 | `INSERT INTO batches … RETURNING id` · `batch_logs` · `batch_price_logs` | 1 + 1 + 1 | 3.5 ms | — | ✅ was ×20 each |
| 6 | `INSERT INTO product_placements … ON CONFLICT DO NOTHING` · lock · `UPDATE … FROM unnest(…)` · log `INSERT` | 4 | 2.6 ms | pkey | ✅ was ×20 · 1 · ×19 · ×19 |
| 7 | transaction, items, restock status, trail | 4 | 5.5 ms | pkey | ok — the status `UPDATE` is the single slowest statement, 2.9 ms |

---

## Findings

### the-accept-checks-the-same-rack-once-per-line

✅ **Fixed 2026-10-17.** `rackExists` ran inside the per-line loop, once per placement named — twenty lines onto one rack
asked the same question twenty times. Every named placement is now collected first and checked in one
`SELECT count(*) … WHERE id IN (…)` (`racksExist`, shared with the move and the transfer accept).

### the-accept-writes-its-own-rows-one-at-a-time

✅ **Fixed 2026-10-17.** One `UPDATE restock_items` per line for `received_count` and one `INSERT restock_problem_items` per
line with a problem are now one `UPDATE … FROM unnest(…)` and one multi-row insert.

Found on re-measuring, and fixed with it: saving the restock's status with `tx.Model(&rr).Updates(…)` made GORM upsert the
loaded lines and problem rows again from `rr` — two hidden statements of 20 rows each. The update now omits associations.
⚠ `RestockRequestArrive`, `Cancel`, `MarkLost` and `Update` save through `Model(&rr)` the same way and were not audited
here; any of them that preloads the lines pays the same hidden upsert.

### row-at-a-time-ledger-writes

✅ **Fixed 2026-10-17.** `PostRestock` minted each line's batch with its two logs, and wrote each rack row and its log, one
statement at a time — about 120 of the 190. Mints are now `MintBatches` (three statements for any number of lines) and the
put-away one `PutOnPlacements` (four). Same cause as
[OrderTransactionCreate § row-at-a-time-ledger-writes](OrderTransactionCreate.md#row-at-a-time-ledger-writes).

---

## Not measured

- concurrency (an accept and a cancel at the same second are covered for correctness by the race tests, not timed)
- a line split over several racks — measured at one rack a line
- the restock detail's put-away read (`loadPutAway`) — it now uses the placement log's own index
  ([placement-logs-are-indexed-by-transaction](../../../../docs/technical/stock/design_decision.md#placement-logs-are-indexed-by-transaction))
  but is not on the accept's path
- planning inflated by the harness's single long transaction — see [OrderTransactionCreate § Not measured](OrderTransactionCreate.md#not-measured)

---

## Open questions

- None. The two handler-local fixes went with the ledger refactor, so the accept changed once.

---

## A created batch's Terima (2026-12-29, backlog #560 phase B)

**Verdict:** ⚠ **heavy at its worst case only** — one statement over 50 ms when a twenty-line created batch claims 160
one-unit open losses; flat in lines (21 statements at one line and at twenty), and the plain-restock path unchanged.
**Measured:** `TestPerf_CreatedBatchAccept` (`restock_create_batch_accept_perf_test.go`, `-tags perfaudit`) · ONE seed:
the ledger background above plus ~25 000 register rows (14 384 open losses) · each line 8 in the box onto one rack, no
courier · the claimed products hold 5 batches × 10 open one-unit losses each in Gudang 5 · warm, 5 runs.

| path | 1 line | 20 lines | queries @1 / @20 |
| --- | --- | --- | --- |
| a restock (today's accept — and a created batch's Terima before phase B) | 8.0 ms | 16.7 ms | 19 / 19 |
| a created batch, no open loss (every unit minted) | 7.5 ms | 15.4 ms | 19 / 19 |
| a created batch, 8 units a line claiming 8 open losses (nothing minted) | 11.0 ms | **100.7 ms** | 21 / 21 |

(A second run: 8.2 / 16.2 · 7.6 / 15.0 · 10.3 / 93.3 ms.) Both created paths read the open losses (one statement, the
partial index); a claim run then trades the mint's three inserts (batches, their logs, their price logs) for five
statements — the claimed batches' lock, their update and their logs, the claim rows, the raised claimed counts.

### the-claims-log-one-row-per-claim

⚠ **Heavy — not fixed (a write-path change; for discussion).** `addClaims` → `inventory_ledgers.AddAtPrice` writes one
`batch_logs` row per claim, so twenty lines × 8 one-unit losses insert 160 rows in ONE `INSERT INTO "batch_logs" …
VALUES (…), …` of 2 080 bound values: **52–68 ms in the call**, while `EXPLAIN ANALYZE` of the same statement with its
values inlined runs in **6.9 ms** (planning 0.8 ms, the two foreign-key triggers 2.7 + 2.3 ms over 160 calls). The rest
is binding and shipping the parameters — the same cost the checks reference notes for big bound arrays. It is the
count's and a found's own claim path: a count's surplus or a found over many one-unit losses pays it too. A realistic
created batch (a few open losses a product) stays near the restock's figure (1 line, 8 claims: 11.0 ms).

**Recommendation:** write `BatchWrites.Flush`'s log rows as ONE `INSERT … SELECT FROM unnest(CAST(? AS bigint[]), …)`
— thirteen array parameters whatever the row count, the shape `UPDATE batches … FROM unnest(…)` already uses two lines
above it. It changes every stock writer's log insert (orders, counts, founds, transfers), so it is the owner's call and
wants its own before/after over those writers.

### the-open-loss-read-has-no-generic-plan-on-its-index

⚠ **Not heavy today — reported.** The open-loss read (`openLosses`, the count's `LoadCountBook` read moved, not
changed) sends `problem_type` as a bound parameter. Its custom plan and the `auto` plan after six executions use the
partial `warehouse_stock_problems_open_idx` (0.04–0.10 ms); a FORCED generic plan cannot prove the index's
`problem_type = 'lost'` predicate from `$4` and seq-scans the register (5.9 ms at 26 000 rows, growing with it). `auto`
keeps the custom plan because the generic one costs ~100× more, so nothing runs it today.
**Recommendation:** write `problem_type = 'lost'` as a literal in that statement — a query change, left for discussion.

---

## History

| Date | Median @20 lines | Queries @1 / @20 | Change |
| --- | --- | --- | --- |
| 2026-10-17 | 62.0 ms | 19 / 190 | first audit |
| 2026-10-17 | 14.1 ms | 17 / 17 | set-based ledger primitives; one rack check, one count update, one problem insert; no association re-upsert |
| 2026-11-15 | 21.5 ms (10.1 ms @1) | 20 / 20 | each line's optional `expires_on` (the-warehouse-types-the-expiry-at-the-accept) rides the existing `MintBatches` insert as `expired_at` — no statement added, nil cost. The 17 → 20 came with passes after 2026-10-17 (not this one); still flat in lines |
| 2026-12-29 | restock 16.7 ms (8.0 @1) · created batch minted 15.4 ms (7.5) · claimed ×160 100.7 ms (11.0) | 19 / 19 · 19 / 19 · 21 / 21 | a created batch's Terima (#560 phase B): no door, marks or COD rows; the claim adds the open-loss read and the claimed batches' lock; one `batch_logs` row per claim — [the-claims-log-one-row-per-claim](#the-claims-log-one-row-per-claim) |
