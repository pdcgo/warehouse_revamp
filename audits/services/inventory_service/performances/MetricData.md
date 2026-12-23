# MetricData and MetricSearch — the four inventory metrics — performance audit

**Verdict:** 🟡 — every read is **1 statement** (Transfer too since #468 — **2** before: its movements, then in transit), no N+1, and a seller's or
a warehouse's read of any metric is **1–22 ms** at a busy year. Three reads cross the 150 ms line, all for the same
reason — they read most of a year of `inventory_stock_daily_changes` and that year (≈ 140 MB of heap) does not stay in
this host's 128 MB of shared buffers:

| read | median | why |
| --- | --- | --- |
| Restock / Returned stock / Transfer **headline for root** over a year | 310–330 ms | the root scan — a parallel seq scan of the year (finding 2) |
| Ready stock **by month over a year** for a seller | 230–900 ms (median 607) | one heap page per change row after the earliest edge (finding 1) |
| Ready stock **root's time search** over a year | 302 ms | both of the above |

One finding was fixed in the build by a pure index (finding 0, ✅ applied). Nothing else is applied: the two open ones
are a read-cost-vs-write-path trade-off for the owner.

**#85 (2026-11-19):** Restock widened before the accept (ordered, lost on the way, the courier's COD) is still ONE
statement per read; same seed before → after within run-to-run noise, the root headline included — nothing added, no
index, no rollup ([below](#restock-before-the-accept--85-2026-11-19)).

**#468 (2026-12-18): the five metrics answered by the generated code** ([san_analytic](../../../../docs/technical/packages/san_analytic/context_decision.md#the-metrics-move-pilot-first-one-service-per-slice)). The hand-written read vs the move on one seed, VACUUM FULL before each run, two alternating rounds, best of each:

| read | before → after |
| --- | --- |
| Transfer — now ONE statement (movements and in transit together, was 2) | warehouse by product 23.1 → 14.0 ms · seller by product 19.8 → 14.1 ms · seller 12 months 16.9 → 13.8 ms · root headline 341 → 341 ms |
| a search by product — ranked in SQL now, not in Go (`rankKeys` gone) | Restock 22.7 → 12.9 ms · Returned stock 14.4 → 8.0 ms · Ready stock 7.6 → 3.9 ms · `TestPerf_RestockMetric`'s 52.2 → 29.0 ms |
| all five in one MetricData — 5 statements (was 6) | seller by month 1045 → 715 ms · root headline 871 → 826 ms · seller by product 19.2 → 19.3 ms · warehouse 30 days 16.6 → 15.0 ms |
| Ready stock by month over a year, a seller (finding 1) | 728 → 789 ms — the same statement, inside finding 1's spread (229–901 ms) |
| Ready stock, a year by day / by week — the screen's first page (the last 20), new cases | 3.9 → 3.4 ms · 10.6 → 11.1 ms |
| root headlines over a year (finding 2) | Restock 358.5 → 358.7 · Returned stock 333 → 329 · Ready stock 47 → 49 ms |
| Lost stock (`TestPerf_LostMetric`) | every case within ±1 ms |

⚠ **The gap the move found, fixed before the hand-off:** under the generated fill the query held every period of the window and `key IN` picked the asked ones, so Ready stock's changes were read from the window's START — a year by day's first page took **1.61 s** (by week **1.59 s**). The runtime now tells a query the asked keys (`san_metric.Asker`) and the read is bounded by the earliest ASKED period again. No mutant can see a lost bound (the figures stay right) — only these perf cases do. Findings 1 and 2 stay open; the verdict stays 🟡.

**Measured:** 2026-11-12 · `inventory_service/inventory_v1/inventory_metric_{shared,restock,return,transfer,ready}.go`
via `MetricSearch` / `MetricData` (`lost_metric_search.go`, `lost_metric_data.go` dispatch) · warm, 5 runs, medians, a
clean `warehouse_test` (dead rows vacuumed) · [`inventory_metric_perf_test.go`](../../../../backend/services/inventory_service/inventory_v1/inventory_metric_perf_test.go)
`TestPerf_InventoryMetrics` (`-tags perfaudit`)

Background (one test transaction, `ANALYZE`d):

| table | rows | shape |
| --- | --- | --- |
| `inventory_stock_daily_changes` | ≈ 1 460 000 | 4 000 rows a day × 365 — 20 warehouses × 30 sellers × 10 000 products × 25 suppliers; every warehouse and seller every change type (half the rows orders) |
| `inventory_door_daily_reports` | 18 250 | 50 a day |
| `batches` | 200 000 | with units — 10 000 per warehouse, ≈ 6 700 per seller |
| `warehouse_transfers` | 2 000 | over the year, 2 out-leg log rows each; 5 % open, 5 % cancelled |

Gudang 5 is one warehouse of twenty, seller 100 one of thirty.

| metric | read | queries | median | in Go |
| --- | --- | --- | --- | --- |
| Restock | search — warehouse, by product, 365 days | 1 | 16.1 ms | 7 ms (ranks ≈ 9 000 keys) |
| Restock | search — seller, by day, 30 days | 1 | 1.1 ms | — |
| Restock | data — seller, 20 products, 365 days | 1 | 3.1 ms | — |
| Restock | data — **root, headline, 365 days** | 1 | **332 ms** | — |
| Returned stock | search — warehouse, by product, 365 days | 1 | 14.1 ms | 7 ms |
| Returned stock | search — seller, by day, 30 days | 1 | 1.1 ms | — |
| Returned stock | data — seller, 20 products, 365 days | 1 | 3.1 ms | — |
| Returned stock | data — **root, headline, 365 days** | 1 | **312 ms** | — |
| Transfer | search — warehouse, by day, 30 days, by *in transit* | 2 | 3.5 ms | — |
| Transfer | search — seller, by product, 365 days | 2 | 19.8 ms | 9 ms |
| Transfer | search — warehouse, by product, 365 days | 2 | 22.1 ms | 10 ms |
| Transfer | data — seller, 12 months | 2 | 15.4 ms | — |
| Transfer | data — **root, headline, 365 days** | 2 | **311 ms** | — |
| Ready stock | search — warehouse, by product (10 000 held), window ending today | 1 | 6.2 ms | 1 ms |
| Ready stock | data — warehouse, 30 days | 1 | 5.4 ms | — |
| Ready stock | data — **seller, 12 months** | 1 | **607 ms** (229–901) | — |
| Ready stock | data — seller, 20 products, window ending 180 days ago | 1 | 10.3 ms | — |
| Ready stock | data — root, headline, window ending today | 1 | 46.7 ms | — |
| Ready stock | search — **root, by day, 365 days** | 1 | **302 ms** | 11 ms |

MetricSearch ranks every key of the scope in Go (`rankKeys`): ≈ 9 000 product keys of a warehouse's year cost 7–10 ms
there — under the 40 % line at these sizes, and bounded by the reader's own products × the window. Since #468 the ranking is SQL (the generated search over inventory's query), and those reads got faster (above).

---

## Finding 0 — a movement read walked every change type of the reader 🔴 → ✅ applied

The first indexes of `00042` were `(team_id, day)` and `(warehouse_id, day)`: Restock's read (`change_type = 'restock'`)
found the reader's rows of EVERY type in the window and filtered them on the heap — one page per row, ≈ 1.5 s for a
year. **Applied** in the same build, before the migration ever shipped (a pure index —
[a-pure-index-is-added-without-asking](../../../../docs/technical/architecture/context_decision.md#a-pure-index-is-added-without-asking);
no query, write or result change): the change type rides last, so a movement's read is judged in the index and visits
only its own rows, while Ready's (every type after the edge) still reads the `(…, day)` range — no third index on the
take's path:

```sql
CREATE INDEX inventory_stock_daily_changes_team_day_idx ON inventory_stock_daily_changes (team_id, day, change_type);
CREATE INDEX inventory_stock_daily_changes_warehouse_day_idx ON inventory_stock_daily_changes (warehouse_id, day, change_type);
```

| read (the first seed: each reader held only some change types) | `(…, day)` | `(…, day, change_type)` |
| --- | --- | --- |
| Restock data — seller, 20 products, 365 days | 1 433 ms | 5.9 ms |
| Returned stock data — seller, 20 products, 365 days | 1 484 ms | 1.1 ms |
| Transfer search — seller, by product, 365 days | 1 529 ms | 16.6 ms |
| Transfer data — seller, 12 months | 1 561 ms | 18.2 ms |

## Finding 1 — Ready stock far back reads one heap page per change after the edge 🟡 open

Ready reads a position **backwards from today** (decided:
[ready-stock-is-folded-in-the-stock-changes-own-step](../../../../docs/business/analytic/rpc_provide_decision.md#ready-stock-is-folded-in-the-stock-changes-own-step) —
*"a past day's position is read back from today's stock and the changes after that day"*): today's batches less every
change of the reader after the edge, of every type. A window ending today reads the batches alone (6 ms for 10 000 held
products); a year by month reads every change of the reader after the earliest edge — ≈ 48 000 rows for one seller,
spread over ≈ 18 000 heap pages, since a day's rows of every seller interleave as they are written. The index finds
them in 7 ms; the heap visit is the cost, and it is all I/O:

| seller 100, after the edge (committed + vacuumed copy of the year, `im_probe` schema, dropped after) | cold | warm |
| --- | --- | --- |
| 180 days, 20 products — 9 000 pages | 373 ms | **9 ms** (every page a buffer hit) |
| 364 days, by day — 18 000 pages | 2 466–3 335 ms | never warm: the pages outnumber the 128 MB of shared buffers |

**→ Options (the owner's — a write path or a denormalisation):**

- **A (recommended for now): leave it.** revamp has no real volume yet
  ([revamp-has-no-real-orders-yet](../../../../docs/business/order/context_decision.md#revamp-has-no-real-orders-yet));
  the probe's 4 000 change rows a day is a busy year, and a 30-day Ready view reads 5 ms. Re-run this probe when the
  table outgrows the production database's shared buffers.
- **B: a monthly net-change rollup** beside the daily table, keyed the same and folded in the same
  `StockTransaction` (one more upsert, last, on every stock write): a far edge reads whole months from it and only the
  edge month's days from the daily table — about 12× fewer rows for a year.
- **C, measured and not recommended: covering indexes** (`INCLUDE (warehouse_id | team_id, product_id, supplier_id,
  change_count, change_value)` on the two reader indexes). The planner never took an index-only scan — the reader's
  `warehouse_id = T OR team_id = T` is a BitmapOr — and it switched to a parallel seq scan (≈ 100 ms); every take's
  upsert would also stop being a HOT update (the counts it adds would sit in two indexes).

## Finding 2 — root's year is a scan of the year 🟡 open (the root scan)

Root reads every team's (`reader.all`, no reader condition), so a movement headline over a year matches no reader index
and reads the year's rows of every type: a parallel seq scan, 310–330 ms here; 125 ms on the committed and vacuumed
copy. It is the root scan the order metrics and Lost stock already accept (Lost: 30–40 ms over 219 000 rows), only over
a bigger table — the root team is the developers.

**→ Options (the owner's):** **A — leave it** (recommended: one team, no seller or warehouse waits on it); **B — an
index on `(change_type, day)`** for root's movement reads: a pure index, but a third one on every stock write's upsert,
the order take's included, so it is a write-path cost the standing OK does not cover. Not measured.

---

## Restock before the accept — #85, 2026-11-19

Restock also reads ordered, lost on the way and the courier's COD (`ordered_count`, `ordered_value`, `lost_count`,
`lost_value`, `cod_amount`) off its door rows — five more columns on the door side of the SAME one statement
(`doorMovementSource`; the change side reads them as 0) — and every restock create, edit, cancel, mark lost and sign
from lost now writes door rows (`00056`,
[rpc.md](../../../../docs/services/inventory_service/rpc.md#restock-before-the-accept--ordered-lost-on-the-way-and-the-couriers-cod-built-2026-11-19-backlog-85)).
Measured on a vacuumed `warehouse_test` — the seeded tables `VACUUM`ed before every process: the build's first AFTER ran
three processes back to back and read through 285 MB of their dead rows — 5 runs, medians.

**Same seed, before → after** — `TestPerf_InventoryMetrics` (the background above, 18 250 door rows); BEFORE is HEAD
`d21a2710` in a throwaway worktree, AFTER the build:

| Restock read | queries | before | after | |
| --- | --- | --- | --- | --- |
| search — warehouse, by product, 365 days | 1 → 1 | 19.2 ms | 23.4 ms | DB 10.6 → 11.0 ms; Go 8.6 → 12.1 ms: ≈ 9 000 keys of nine fields instead of four |
| search — seller, by day, 30 days | 1 → 1 | 1.9 ms | 1.7 ms | |
| data — seller, 20 products, 365 days | 1 → 1 | 5.3 ms | 4.6 ms | |
| data — **root, headline, 365 days** | 1 → 1 | 445 ms | 377 ms | finding 2's scan; the door side 3.4–4.5 ms of it in both |

**The door report at the new volume** — `TestPerf_RestockMetric`
([restock_metric_perf_test.go](../../../../backend/services/inventory_service/inventory_v1/restock_metric_perf_test.go)):
the same background plus a door row per line per restock write, 600 a day × 365 (ordered — an edit or a cancel
negative —, now and then lost, a COD on a fifth): 18 250 → 237 250 door rows. The build's code in both columns
(`PERF_RESTOCK_OLD_DOOR=1` seeds the old volume):

| Restock read | queries | 18 250 door rows | 237 250 door rows |
| --- | --- | --- | --- |
| search — warehouse, by product, 365 days | 1 | 32.8 ms | 64.0 ms (DB 29, Go 38: ≈ 10 000 keys) |
| search — seller, by day, 30 days | 1 | 2.1 ms | 2.9 ms |
| data — seller, 20 products, 365 days | 1 | 4.4 ms | 8.6 ms |
| data — warehouse, 30 days | 1 | 4.3 ms | 4.5 ms |
| data — warehouse, headline, 365 days | 1 | 8.0 ms | 16.9 ms |
| data — **root, headline, 365 days** | 1 | 479 ms | 624 ms (the door's seq scan 4.5 → 73 ms; the rest is the change rows' scan) |

**The root headline's +10 % (455 → 501 ms in the build's first run) needs nothing.** It was the dirty database, not the
change: on the vacuumed one the same pair reads 445 → 377 ms. The read is finding 2's parallel seq scan of the year's
change rows — page I/O that swings ±15 % run to run — and the five door columns cost ≈ 0 of it at today's door volume.
**No index is added**: [a-pure-index-is-added-without-asking](../../../../docs/technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)
needs a measured gain and there is none — root reads every restock row of the year, so a seq scan is the right plan; a
reader's read keeps its `(warehouse_id | team_id, day)` bitmap scans on the door table, and `source` is `restock` on nearly
every door row, so an index on it would filter nothing. A rollup or a rewrite for root's year stays finding 2's open
question — not built.

**The writes:** a restock create, edit, cancel, mark lost and sign from lost each add ONE statement — the door upsert,
the transaction's last, one per thousand keys; an edit that changes nothing and an ordinary sign add none (the no-op
edit pinned by `ctid` in `TestRestockBeforeAccept_AnEditsDifferenceByProduct`). The accept's COD rides in the door upsert
its broken / missing already write, or is that upsert when the door found neither. Not timed — one multi-row upsert of a
restock's few lines.

---

## Restock's fourteen fields — #520, 2026-12-23

[the-restock-metric-is-the-owners-fourteen-fields](../../../../docs/business/analytic/rpc_provide_decision.md#the-restock-metric-is-the-owners-fourteen-fields):
Restock reads six more door columns (the door's amounts, cancel) and a THIRD branch — the transaction marks of
`inventory_metric_transactions` (`00072`), grouped per restock and row — in the SAME one statement. Measured by
`TestPerf_RestockMetric` (the seed widened: 600 door rows a day × 365 with created, broken / missing and their amounts, a
cancel on a fiftieth; 219 000 marks — 200 restocks of three lines a day, accepted on four in five), warm, 5 runs, medians:

| Restock read | queries | #85's seed (237 250 door rows) | now (+ 219 000 marks) | |
| --- | --- | --- | --- | --- |
| search — warehouse, by product, 365 days | 1 | 64.0 ms | 55.4 ms | |
| search — seller, by day, 30 days | 1 | 2.9 ms | 3.0 ms | |
| search — **seller**, by product, 365 days, **by created transaction** | 1 | — | 37.1 ms | new: the marks grouped per product and restock |
| search — **root**, by product, 365 days, **by created transaction** | 1 | — | **1 278 ms** | HEAVY — finding 2's year scan (≈ 600 ms of change rows) + the door's 138 ms + 219 000 mark groups (307 ms) + the hash of 535 000 rows |
| data — seller, 20 products, 365 days | 1 | 8.6 ms | 16.7 ms | |
| data — warehouse, 30 days | 1 | 4.5 ms | 5.1 ms | |
| data — warehouse, headline, 365 days | 1 | 16.9 ms | 27.3 ms | |
| data — **root, headline, 365 days** | 1 | 624 ms | **906 ms** | +45 %: the marks' 73 000 restock groups (122 ms) beside finding 2's scan |

**Finding 3 — root's year of Restock grows by the marks.** 🟢 accepted (owner A, 2026-12-23). Every reader's read stays a bitmap scan of its own rows
(≤ 56 ms); root, which reads every restock of the year, pays for the marks it groups: +282 ms on the headline and
1.3 s to rank its products by a transaction count. Same cause as finding 2 (root reads every row of a year), one more
branch of it.
✅ **Accepted as it is (owner A, 2026-12-23)** — listed on *Revisit at real volume* beside findings 2 and 5. **→ Recommend (for discussion, not built):** nothing now — root ranking a year of products by a transaction is rare and
answers in under 1.5 s; if it becomes a habit, a per-day per-restock rollup of the marks (one row per restock and day
instead of per line) halves the mark branch, and finding 2's rollup question covers the rest. No index helps: root reads
the whole year, so the seq scan and the ref-ordered index scan are the right plans. A pure index is not added
([a-pure-index-is-added-without-asking](../../../../docs/technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)
needs a measured gain).

**The writes:** create, cancel and accept each add ONE statement — the marks' multi-row upsert, after the door rows;
an edit adds one read and one upsert only when it changes the warehouse; mark lost and sign from lost lose their door
upsert. Not timed — one upsert of a restock's few lines.

---

## Ongoing stock — #517, 2026-12-22

`metrics/inventory/ongoing` (Assets ▸ Ongoing Stock — [inventory_metric_ongoing.go](../../../../backend/services/inventory_service/inventory_v1/inventory_metric_ongoing.go)) reads no report: its
positions come from the restocks, transfers and returns on the way themselves, ONE statement per read (a UNION ALL of
five stretches). Measured by [`ongoing_metric_perf_test.go`](../../../../backend/services/inventory_service/inventory_v1/ongoing_metric_perf_test.go) `TestPerf_OngoingMetric` on top of this
file's background, warm, 5 runs, medians, `warehouse_test` vacuumed:

| table | rows | shape |
| --- | --- | --- |
| `restocks` / `restock_items` | 20 000 / 60 000 | a busy year, 30 sellers × 20 warehouses; 5 % of the last month's still on the way, 5 % cancelled, 5 % lost, 5 % lost then signed for and accepted |
| `inventory_ongoing_returns` | 5 000 | one order take each (2 log rows), on the way 3–8 days |
| `batch_logs` | ≈ 624 000 | 600 000 background order rows, so a take's rows are found by index among many |

| read | queries | median |
| --- | --- | --- |
| data — seller, **a year by day (365 days)** | 1 | 20 ms |
| data — warehouse, a year by day | 1 | 23 ms |
| data — seller, the last 20 days · 12 months · 20 products | 1 | 15 · 18 · 11 ms |
| data — root, headline, a year | 1 | 27 ms |
| search — seller / warehouse, by product, a year, page of 20 | 1 | 14 / 13 ms |
| search — seller, by day, a year | 1 | 20 ms |
| search — root, by supplier, a year | 1 | 31 ms |
| data — **root, a year by day** | 1 | **260–380 ms** (347 ms the last run) |
| search — **root, by day, a year** | 1 | **337 ms** |

**Built, not applied after the fact** — two choices the measurement made while the read was written:

| first draft | as built | before → after |
| --- | --- | --- |
| a time group joined every edge to every row (`readTransit`'s shape) and counted `DISTINCT (kind, id)` per edge — root's year by day joined 77 000 rows to 365 edges (27.5 M comparisons) and sorted 500 000 rows on disk | a running sum: each stretch once, +1 on its start day and −1 on its end day, a window sum up to each edge — equal at every edge to the headline's rule (`TestOngoingMetric_ATimeGroupEqualsEachDaysHeadline`) | root a year by day 5.3 s → 0.35 s · root search by day 4.1 s → 0.34 s · seller a year by day 427 → 20 ms |
| a transfer's seller read off its batch (`b.team_id`) | off the transfer (`t.team_id` — it owns every unit sent), so the reader reaches `warehouse_transfers`' own indexes; a fill's `key IN` no longer pushes a product list into a parallel scan of `batches` | seller, 20 products 60 → 11 ms |

### Finding 3 — root's year by day reads every stretch of the year 🟡 open (the root scan)

Root reads every team's (the root-scope rule), so its year by day reads every restock line, out-leg row and return
take of the year — 77 000 rows, the restocks by a seq scan — and groups them into 28 000 stretches: ≈ 160 ms each half.
No index serves it: the year IS the table. It is finding 2's shape on another source.

→ Recommend: **leave it** (A), as finding 2 — root only, one statement, a third of a second. (B) group a restock's lines
inside the restock branch for a time group (≈ a third fewer rows to convert and group — measure first). (C) a per-day
ongoing fold — a rollup on every restock, transfer and return write: not without the owner.

### Finding 4 — a seller's read walks the seller's whole restock history 🟡 open (not measured past a year)

`restocks` has no index bounding a restock's END, so a seller's read takes every restock of the team (`restocks_team_idx`
/ `restocks_warehouse_idx`) and drops those that ended before the window — at a year of data 666 restocks, 1 ms. It
grows with the team's history, not with the window.

→ Recommend: measure on a multi-year seed before adding anything; the candidate is a pure expression index
`(team_id, LEAST(accepted_at, cancelled_at, lost_at))` (and its warehouse twin) — two more indexes on every restock
write, so its write cost on create / cancel / lost / accept is measured beside the gain.

## Ready stock's change — #517, 2026-12-22

`metrics/inventory/ready` gains `change_count` / `change_amount` (ready-stock-moves-to-assets-with-its-change): the
period's END position minus its START, Σ the change rows of its days. Still ONE statement per read
([inventory_metric_ready.go](../../../../backend/services/inventory_service/inventory_v1/inventory_metric_ready.go)): the headline and an id
row read the change rows from the WINDOW'S START in the one scan they already made after the edge (a `CASE` on
`day > edge` splits the position's rows from the change's); a time group's `ch` CTE starts at the earliest period's
start (cut by the window's) and each period sums its own days. `TestPerf_InventoryMetrics`, the same seed, warm, 5 runs,
medians, `warehouse_test` vacuumed before each process — 1 query per read before and after:

| Ready read | before | after |
| --- | --- | --- |
| search — warehouse, by product, **a year** | 5.8 ms | **1 904 ms** |
| data — seller, 20 products, **window ending 180 days ago** | 21 ms | **1 789 ms** |
| data — root, headline, a year | 68 ms | **453 ms** (Restock's same read: 424 ms) |
| data — seller, 12 months | 1 152 ms | 1 808 ms (finding 1's spread: 229–901 → now ~1.8 s; ~1 more month of rows) |
| search — root, by day, a year | 365 ms | 314 ms |
| data — warehouse, 30 days · seller, a year's last 20 days · last 20 weeks | 7.6 · 4.8 · 11.6 ms | 10.4 · 4.0 · 13.6 ms |
| all five — seller, by product, a year | 22 ms | **1 283 ms** |
| all five — root, headline, a year | 952 ms | 1 310 ms |

### Finding 5 — a change over a year reads the year's change rows of every type ✅ accepted as it is

A change over a window is Σ the window's change rows — there is no way round reading them without a position kept per
day. Before, an id row or the headline over a window ending today read **no** change row (today's batches are the
position); now it reads the whole window of the reader's rows of EVERY type — warehouse 5's year is 73 000 rows on
18 250 heap pages (Bitmap Heap Scan, `read=18400`): the year does not stay in this host's 128 MB of shared buffers, so
the read is page I/O (finding 1's cause, now on the id groups and the headline too). A 30-day window: 160 ms for seller
100 on the committed copy below.

Cross-checked on a COMMITTED, `VACUUM ANALYZE`d copy of the seed's change table (scratch schema, dropped after): the
same read **1.67–1.86 s** — not the harness. A pure covering index alone gains nothing: the reader scope
`(warehouse_id = T OR team_id = T)` plans a BitmapOr, which cannot be index-only — with `(warehouse_id, day) INCLUDE
(team_id, product_id, supplier_id, change_count, change_value)` and its `team_id` twin (107 MB each at this volume)
it still reads the heap, **0.96–1.21 s**. Measured, not built — the reader split into two scans,
`warehouse_id = T` UNION ALL `team_id = T AND warehouse_id <> T`, over those two covering indexes: two Index Only
Scans, `Heap Fetches: 0`, **24–95 ms** (warehouse 5) and **26–85 ms** (seller 100).

→ Recommend (for the owner, none applied): (A) **leave it** — the year-long id read now costs what Ready's own
monthly read already cost (finding 1); a 30-day window stays under ~0.2 s here, and a production buffer cache holding
the table reads it in the warm column's time. (B) the **rewrite** — `scopeSQL`'s reader as the two-scan UNION for Ready's
change rows, plus the two covering indexes: 1.8 s → ~0.1 s, but two ~107 MB-a-busy-year indexes on the table EVERY stock
writer upserts, so their write cost is measured on all thirteen writers first (a-pure-index-is-added-without-asking
does not cover it — it needs the rewrite). (C) a per-day position fold (finding 1's monthly rollup) — a write-path change.

**Accepted as it is (owner A, 2026-12-22):** no reader split, no covering indexes — revisit at real volume ([ready-stock-moves-to-assets-with-its-change](../../../../docs/business/analytic/rpc_provide_decision.md#ready-stock-moves-to-assets-with-its-change), its speed 🔄 line).

Re-run on #518's base (`ffb6715c` + the change fields, 2026-12-22; one `TestPerf_InventoryMetrics` run, 5 runs a read, medians, NOT vacuumed, beside other cards' builds) — the same shape, 1 query per read: warehouse search by product a year **2.49 s**, seller monthly a year **2.09 s**, seller by product (window 180 days ago) **2.03 s**, root headline a year **574 ms**, root search daily a year 417 ms, warehouse daily-30d 7.3 ms, seller last 20 days 5.9 ms, last 20 weeks 18.9 ms; all five seller product a year 1.89 s, root headline 1.21 s. A little above the vacuumed numbers above (harness inflation, *Not measured*), nothing new.

## Return Stock's fourteen fields — #522, 2026-12-23

[return-stock-is-the-owners-fourteen-fields](../../../../docs/business/analytic/rpc_provide_decision.md#return-stock-is-the-owners-fourteen-fields):
Return Stock no longer reads the `return` rows of the year's change report (1.46 M rows in this file's busy year) and the
door report — it reads ONE report of its own, `inventory_return_reports` (`00073`), a row per return, day, warehouse and
product. Measured by `return_metric_perf_test.go` `TestPerf_ReturnStock` on a busy year of returns — 146 000 rows: 200
returns a day of two products, each a created row on its mark day and a door row three days later (a tenth cancelled),
over 20 warehouses × 30 sellers × 4 shops × 6 creators × 10 000 products — warm, 5 runs, medians:

| Return Stock read | queries | before (Returned stock, this file's year) | now | |
| --- | --- | --- | --- | --- |
| search — warehouse, by product, 365 days | 1 | 14.1 → 8.0 ms | 13.2 ms | a bitmap scan of the warehouse's year, 7 240 rows |
| search — seller, by day, 30 days | 1 | 1.1 ms | 1.3 ms | |
| data — seller, 20 products, 365 days | 1 | 3.1 ms | 3.1 ms | |
| data — **root, headline, 365 days** | 1 | **312–333 ms** | **48.7 ms** | the root scan of finding 2, now over 146 000 report rows instead of the year's change rows |
| search — seller, by **shop**, 365 days, by created count | 1 | — | 6.1 ms | new group |
| search — seller, by **user**, 365 days, by cancel transaction | 1 | — | 5.8 ms | new group |
| search — **root**, by product, 365 days, **by created transaction** | 1 | — | **524 ms** | HEAVY — finding 6 |
| data — warehouse, 30 days by day | 1 | — | 1.0 ms | |
| data — warehouse, headline, 365 days | 1 | — | 7.5 ms | |

The *before* figures are the recorded ones above (2026-11-12, another seed and source): the root headline's gain is the
smaller source, not a better plan — both are root reading its whole year.

`TestPerf_InventoryMetrics` now seeds the same year of returns on top of its background, so its Return Stock lines
read real rows: 14.1 · 1.1 · 2.9 · 50.9 ms (the four calls above, in that order). Its *all five* lines keep their
shape — Ready stock carries them: seller by product a year 1.59 s, seller by month 1.93 s, root headline 1.61 s
(#518's re-run: 1.89 s, —, 1.21 s; one run, not vacuumed, beside other cards' builds).

### Finding 6 — root ranking a year of products by a return transaction 🟢 accepted (owner A, 2026-12-23)

A transaction is the DISTINCT returns with the mark in the row (`COUNT(DISTINCT take_transaction_id) FILTER (…)`), so
root's ranking of every product of the year sorts the year's 145 000 rows by product and take: the seq scan is 32 ms,
the distinct aggregation the other ≈ 490 ms. Every reader below root stays a bitmap scan of its own rows (≤ 14 ms). Same
cause as findings 2 and 3 (root reads every row of a year); Restock's same read is 1.28 s.
✅ **Accepted as it is (owner A, 2026-12-23)** — listed on *Revisit at real volume* beside findings 2, 3 and 5; option B is the candidate then. **→ Recommend (for discussion, not built):** A leave it — root only, rare, under 0.6 s. B by PRODUCT a return's created,
accepted and cancel marks each sit on exactly one row, so `SUM(created)` equals the distinct count there and needs no
sort — a query rewrite for the product group only, measured old-vs-new before it is built. No index helps: root reads the
whole year.

### Finding 7 — a return's door rows are written and no longer read ✅ built (#547)

`PostReturn` still upserts the return's broken / missing into `inventory_door_daily_reports` (`source = 'return'`) —
Returned stock read them; Return Stock now reads its own report, and nothing else reads that source (Restock reads
`source = 'restock'` only). At 20 lines the upsert is 1.5 ms of the accept's 23 ms.
✅ **Owner A (2026-12-23): drop it** — #547, after #524's green. **→ Recommend (for discussion, not built):** drop the `return` door write (and its rows) in a later slice — a write-path
change, the owner's call; left as is it costs only the time.

✅ **Built (#547, 2026-12-23).** `PostReturn` notes no door row any more (`inventory_mutations/post_return.go`): a
return's broken and missing live in its own door table (`order_return_problem_items`) and Return Stock's report. The
door report's writers are a restock's alone — `NoteDoor` (`RestockRequestAccept`), `NoteDoorCorrection`
(`RestockReceivedCountCorrect`), `NoteRestockFacts` (the restock's create, edit, cancel, arrive and accept) — and its
one reader is Restock (`inventory_metric_restock.go`, `doorMovementSource("restock", …)` → `d.source = 'restock'`).
Inventory `00075` deletes the `return` rows and narrows `source` to `'restock'` (00072's `restock_only_check` stays:
with one source it holds on every row, and the Restock re-fold test still runs 00072's Down over it). The accept (`TestPerf_OrderTransactionReturn`, the busy-year background, 6 runs before and 5 after, interleaved): **25 → 24
statements** at 1 line and at 20, in every run; the dropped upsert took 0.52–1.00 ms at 1 line and 1.08–1.50 ms at 20 in
the runs before. The wall medians stay inside this host's noise beside other cards' builds (20 lines: before 21.8–28.2 ms,
median 23.2; after 20.6–38.4 ms, median 26.0; the last three interleaved rounds 21.8 vs 22.3) — a 1–1.5 ms drop does not
show through ±30 %.

**The writes** (`TestPerf_OrderTransactionReturn`, `TestPerf_OngoingReturn` with the busy year seeded):

| write | statements | median |
| --- | --- | --- |
| `OrderTransactionReturn`, 1 line · 20 lines | 25 · 25 — **+2** (the order's row for its shop and creator, 15 µs; the report upsert, 1.6 ms at 20 lines), flat | 8.8 ms · 23.0 ms |
| the mark of a new order | 4 (the order's row · the take's lock · the created rows · the naming of the take's earlier rows) | 1.28 ms |
| the accept's event with the courier's ask | 3 (the order's row · the take's lock · the COD) | 1.07 ms |
| a redelivery of either | 1 — the order's row, refused, nothing folded | 0.52 · 0.55 ms |
| a move along the way | 0 | — |

Every statement is an index read (`inventory_ongoing_returns_pkey`, `inventory_return_reports_take_idx`,
`batch_logs_transaction_idx`). The accept's earlier audit ([OrderTransactionReturn.md](OrderTransactionReturn.md)) read
20 statements and 15.3 ms at 20 lines; the other three it gained since are other slices' (the opname read, the change
report), and this host's Docker loopback swings ±30 % between runs.

```sh
go test -tags perfaudit -p 1 -run 'TestPerf_ReturnStock|TestPerf_OngoingReturn|TestPerf_OrderTransactionReturn' -v ./backend/services/inventory_service/inventory_v1/
```

## Warehouse Transfer's sixteen fields — #524, 2026-12-23

[warehouse-transfer-is-the-owners-sixteen-fields](../../../../docs/business/analytic/rpc_provide_decision.md#warehouse-transfer-is-the-owners-sixteen-fields):
Warehouse Transfer no longer reads the transfer rows of the year's change report and the transfers' out-legs (for in
transit) — it reads ONE report of its own, `inventory_transfer_reports` (`00074`), a row per transfer, day, warehouse and
product. In transit left the metric; the Neraca reads it from `WarehouseTransferInTransitAsOf`.

**Old vs new, same seed, one process each** — `TestPerf_InventoryMetrics` on this file's busy year; BEFORE is the
queued base `b59fd853` in a throwaway worktree, AFTER the build (which also seeds the year of transfers below into the
new report), warm, 5 runs, medians:

| Transfer read | before | after | |
| --- | --- | --- | --- |
| search — warehouse, by day, 30 days (by *in transit* → by *missing*) | 3.4 ms | 1.7 ms | |
| search — seller, by product, 365 days | 15.0 ms | 12.3 ms | |
| search — warehouse, by product, 365 days | 17.2 ms | 21.8 ms | a bitmap scan of the warehouse's year, ≈ 7 300 report rows |
| data — seller, 12 months | 14.2 ms | 11.0 ms | |
| data — **root, headline, 365 days** | **379 ms** | **97 ms** | the root scan of finding 2, now over 145 000 report rows instead of the year's change rows |
| data — seller, the last 20 days of a year by day | 3.6 ms | 1.6 ms | |
| the Neraca's in transit — a seller, today · 180 days ago | 4.4 · 6.9 ms (Transfer's headline) | 1.2 · 1.1 ms (`WarehouseTransferInTransitAsOf`) | |

The *all five* lines (Ready stock carries them) read 1.54 → 1.99 s, 2.02 → 2.39 s and 1.92 → 3.21 s — Ready's page I/O
on a busy machine (other cards' runs beside it), not Transfer: its part of the root headline fell by ≈ 280 ms.

**The report at volume** — `transfer_metric_perf_test.go` `TestPerf_WarehouseTransferMetric`: 145 440 rows, 50 transfers
a day of two products, created on both sides on its day and accepted three days later (one in ten cancelled the next
day instead), over 20 warehouses × 30 sellers × 10 000 products:

| read | median | |
| --- | --- | --- |
| search — warehouse, by day, 30 days, by missing | 1.4–2.2 ms | |
| search — seller, by product, 365 days | 9.2–12.8 ms | |
| search — warehouse, by product, 365 days | 11.5–17.8 ms | |
| data — seller, 12 months | 10.1–11.4 ms | |
| data — **root, headline, 365 days** | **87 ms** | the figures summed straight, the transactions over a narrow per-transfer step (below) |
| search — seller, by day, 365 days, by in-accepted transaction | 8.8–9.8 ms | |
| data — warehouse, 30 days by day · headline 365 days | 1.8–2.2 · 7.4–9.6 ms | |
| search — **root, by product, 365 days, by out-created transaction** | **546–600 ms** | HEAVY — finding 8 |

**The headline's shape, measured before it was built** (a scratch probe on the same rows, EXPLAIN ANALYZE, warm): every
figure summed per transfer first, then summed — 234–414 ms (the per-transfer sort spills, ≈ 7 MB on disk per worker);
`COUNT(DISTINCT transfer_id) FILTER (…)` per transaction — 523 ms (Postgres sorts the whole row for it, 21 MB on disk);
the figures straight plus the four marks per transfer in a narrow hash — **100 ms**, built.

### Finding 8 — root ranking a year of products by a transfer transaction 🟢 accepted (owner A, 2026-12-23)

By product a transaction is the sign of each transfer's marks under the product, so root's ranking of every product of
the year sorts the year's 145 000 rows by product and transfer (≈ 7–8 MB on disk per worker) — 546–600 ms. Every reader
below root stays a bitmap scan of its own rows (≤ 22 ms). Same cause as findings 2, 3 and 6 (root reads every row of a
year); Return Stock's same read is 524 ms, Restock's 1.28 s.
✅ **Accepted as it is (owner A, 2026-12-23)** — listed on *Revisit at real volume* beside findings 2, 3, 5 and 6. **→ Recommend (for discussion, not built):** A leave it — root only, rare, under 0.6 s. B the headline's narrow shape for
keyed reads too (the figures by key, joined to the marks per key and transfer) — measured on the probe at 366 ms
against 135 ms for today's shape outside the ranking: no clear gain, so not built. No index helps: root reads the whole
year.

**The writes** (`TestPerf_WarehouseTransferCreate` / `Accept` / `TestPerf_WarehouseTransferReceivedCountCorrect`, before
→ after, same seed, one process each):

| write | statements | median before → after | the fold's own statement |
| --- | --- | --- | --- |
| `WarehouseTransferCreate`, 1 line · 20 lines | 22 → 23 · 22 → 23 | 8.1 → 8.5–9.0 ms (the first three runs 36–51 ms beside other cards' load) · 19.0 → 20.5 ms | 0.5–1.1 ms · 1.3–2.9 ms |
| `WarehouseTransferAccept`, 1 line · 20 lines | 25 → 26 · 25 → 26 | 10.7 → 9.7–17.6 ms · 16.6 → 19.2 ms | |
| `WarehouseTransferReceivedCountCorrect`, 1 line · 20 lines | 33 → 34 · 33 → 34 | 13.1 → 13.8 ms · 22.6 → 24.1 ms | |
| `WarehouseTransferCancel` | +1 | not measured — the create's statement, read off the out-leg's reversal | |

Every fold is one `INSERT … SELECT … ON CONFLICT DO UPDATE` over the transaction's own `batch_logs`
(`batch_logs_transaction_idx`), the transfer's items and door rows (by `transfer_id`).

```sh
go test -tags perfaudit -p 1 -run 'TestPerf_WarehouseTransferMetric|TestPerf_InventoryMetrics$|TestPerf_WarehouseTransferCreate$|TestPerf_WarehouseTransferAccept$|TestPerf_WarehouseTransferReceivedCountCorrect$' -v ./backend/services/inventory_service/inventory_v1/
```

---

## Not measured

- a production network and buffer size: here each round trip is ~0.5 ms (Docker on Windows) and shared buffers are
  128 MB — every finding above is page I/O, so a production database holding the table in memory reads them in the
  warm column's time
- ⚠ **harness inflation**: the seed lives in one uncommitted test transaction (no visibility map, hint bits unset); and
  a test transaction ROLLED BACK by a killed run leaves its 1.46 M rows dead until autovacuum truncates them — an
  earlier run on such a database read every number above 2× slower. Run it on a clean `warehouse_test`
- the order take's added upsert — in [OrderTransactionCreate](OrderTransactionCreate.md#after-the-ready-fold-2026-11-12)

---

## Open questions

- Finding 1 — leave it, or a monthly rollup folded on every stock write?
- Finding 2 — leave root's year a scan, or a third index on the take's path?
- Finding 3 — leave root's Ongoing stock year by day at ≈ 0.35 s, or a per-day ongoing fold?
- Finding 4 — when the data passes a year, an index bounding a restock's end (with its write cost measured)?
- ~~Finding 5~~ — settled: accepted as it is (owner A, 2026-12-22); revisited at real volume.

---

## History

| Date | Ready seller, 12 months | Root headline, a year | Change |
| --- | --- | --- | --- |
| 2026-11-12 | 1 255 ms (the first seed) | 126–132 ms (the first seed) | first probe — the movement reads 1.4–1.6 s on `(…, day)` indexes |
| 2026-11-12 | 607 ms | 311–332 ms | `(…, day, change_type)` reader indexes (finding 0); the seed fixed so every warehouse and seller has every change type |
| 2026-11-19 | — | Restock 445 → 377 ms (vacuumed, same seed) | #85: Restock reads ordered, lost on the way and the COD off its door rows (`00056`) — still 1 statement; door report +219 000 rows a year at the probe's volume (root 479 → 624 ms); nothing added |
| 2026-12-22 | — | Ongoing stock: root a year by day 260–380 ms, root headline 27 ms | #517: Ongoing stock added — a running sum per edge (root 5.3 s as a join of edges to rows); seller and warehouse ≤ 23 ms (findings 3, 4) |
| 2026-12-22 | 1 152 → 1 808 ms | Ready 68 → 453 ms | #517: Ready stock's change (`change_count` / `change_amount`) — an id row or the headline over a year now reads the year's change rows: warehouse search by product 5.8 ms → 1.9 s (finding 5); still 1 statement |
