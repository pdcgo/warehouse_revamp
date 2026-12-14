# WarehouseStockList — performance audit

> **Re-audited 2026-12-14 (backlog #446 phase B — figures, owner filter, totals):** 🟡 **heavy by statement count** —
> the screen's new request is **8 statements with no filter, 9 with one** (> 5), ≈ 77–141 ms median (a noisy host) at
> 20 000 products held × 5 batches; no N+1 (flat at a page of 20), no new statement over 50 ms, the picture adds none. See
> [§ The selling shape (#446)](#the-selling-shape-446) below; the 2026-11-04 audit follows unchanged.

**Verdict:** 🟢 fast — **3 statements at a page of 20 and at a page of 50** (no N+1), ≈ 20 ms at a warehouse that has
held 10 000 products, with or without a term. At 5 000 held the median is ≈ 65 ms, but **≈ 49 ms of it is this machine's
loopback carrying the held-id list**, not Postgres — the same control as the picker's
([WarehouseProductSearch.md § the-id-list-stalls-on-this-loopback](WarehouseProductSearch.md#the-id-list-stalls-on-this-loopback)).
**Measured:** 2026-11-04 · `inventory_service/inventory_v1/warehouse_stock_list.go` → the composition root's reader
(`backend/cmd/app_development/product_reader.go`) → `product_service/product_v1/product_search_among.go` (its list mode),
then `warehouseOnHand` (`stock_list.go`) · the picker's seed — **30 000 products** (40 teams, 2 % archived) and **70 000
batches** (W1 5 000 products × 4, W2 10 000 × 3, 20 000 over 18 other warehouses) — plus **80 racks** and **30 000
`product_placements` rows** (every held product on two racks; one in four of W1's at 0) · warm, 5 runs
(`warehouse_stock_list_perf_test.go`, `-tags perfaudit`, in `backend/cmd/app_development` so the real wiring is measured)

| held | q | page | median wall | statements | rows of total |
| --- | --- | --- | --- | --- | --- |
| 10 000 | — (the first paint) | 1 of 20 | 22.7 ms | 3 | 20 of 10 000 |
| 10 000 | — | 1 of 50 | 19.5 ms | 3 | 50 of 10 000 |
| 10 000 | — | 200 of 50 (the last) | 27.0 ms | 3 | 50 of 10 000 |
| 10 000 | `kaos` | 1 of 20 | 20.5 ms | 3 | 20 of 1 000 |
| 10 000 | `kaos` | 1 of 50 | 19.2 ms | 3 | 50 of 1 000 |
| 10 000 | `PF-123` (a code) | 1 of 20 | 19.2 ms | 3 | 20 of 100 |
| 5 000 | — | 1 of 20 | 66.0 ms (≈ 49 ms loopback) | 3 | 20 of 5 000 |
| 5 000 | `kaos` | 1 of 50 | 63.5 ms (≈ 49 ms loopback) | 3 | 50 of 500 |

```mermaid
pie showData
    title Where the time goes at 10 000 held, no term, a page of 20 (ms)
    "the page and its total - products, top-N sort" : 10
    "the held ids - batches" : 9
    "the on hand - product_placements" : 0.1
    "Go - mapping and the in-process call" : 0.6
```

---

## Statements (10 000 held, no term, page 20)

| # | What | ×N | Time | Verdict |
| --- | --- | --- | --- | --- |
| 1 | the held ids — `SELECT DISTINCT product_id FROM batches WHERE warehouse_id = ?` | 1 | 9.3 ms, **8.0 ms executed** | ok — a seq scan + HashAggregate here, where W2 is 43 % of the seeded ledger (the picker's statement, unchanged) |
| 2 | the page AND the total — `products WHERE id = ANY($1::bigint[]) ORDER BY name, product_code, id LIMIT 20`, `COUNT(*) OVER ()` | 1 | 10.0 ms, **9.1 ms executed** | ok — `products_pkey` index scan over the 10 000 ids, top-N heapsort (29 kB) |
| 3 | the on hand — `SUM(stock_count) FROM product_placements WHERE warehouse_id = ? AND product_id IN (the page) GROUP BY warehouse_id, product_id` | 1 | 0.1 ms | ok — `product_placements_one_per_product` bitmap scan, 40 rows for 20 products |

The count does not grow with the page: 3 statements at 20 and at 50, and statement 3 reads only the page's products.

---

## Findings

### the-list-mode-costs-what-the-search-costs 🟢

With no term the products statement drops its `ILIKE`, so it reads every held product's row and sorts the lot for the
window — 10 000 rows, top-N heapsort, ≈ 9 ms; with `kaos` it reads the same 10 000 rows and filters 1 000. The first
paint is not dearer than a search. The LAST page (offset 9 950) keeps the heap deeper: 16 ms for the statement, 27 ms in
all.

**→ Recommend:** nothing.

### the-id-list-stalls-on-this-loopback 🟡

The held ids travel to Postgres as ONE `bigint[]` parameter, as the picker's do. The same control:

| bound to `SELECT length($1)` | median |
| --- | --- |
| 5 000 ids, 24 KB | 49.4 ms |
| 10 000 ids, 55 KB | 1.3 ms |

So the 5 000-held lines above are the stall plus ≈ 15 ms of work.

**→ Recommend:** nothing in the code — it is the host's network path. Re-measure on the deployed path before reading the
5 000-held line as a production number.

### the-held-read-grows-with-the-ledger 🟡

Statement 1 is the picker's and grows the same way: with the warehouse's batch HISTORY, not its products (30 000 batch
rows → 8 ms here). The Stock screen asks it on every page turn and every settled search.

**→ Recommend:** nothing now — the picker's audit carries the fix options (a skip-scan over `(warehouse_id, team_id,
product_id)`, or a `(warehouse_id, product_id)` index); one migration would serve both reads, and it is inventory_service's
and the owner's call (HARD RULE 3).

---

## Not measured

- the production network — the loopback stall above is this host's
- the screen's second read in the browser: `TeamByIds` for the owners' names (team_service), one call per page, through
  the shared team-name cache
- concurrency — a read, no locks

---

## The selling shape (#446)

**Measured:** 2026-12-14 · `warehouse_stock_list.go` + `warehouse_held_figures.go` (FIGURES, TOTALS), the composition
root's reader (`AllIDs` → `product_search_among.go` `SearchAmongIDs`) · **one warehouse holding 20 000 products × 5
batches** at five prices (one product in ten emptied), 40 000 shelf rows, 44 000 ledger rows (a restock row per shelf row,
a recount on one product in five), one finished count over a quarter of them (10 000 snapshot rows) + a second warehouse
of 5 000 as the fence, 1 000 tagged · warm, 5 warm-ups (pgx's generic plan in), 7 runs
(`cmd/app_development/warehouse_stock_list_figures_perf_test.go`, `-tags perfaudit`). The host was noisy: the existing
page statement alone swung 10–82 ms between runs, so the medians below are a range over four runs.

| request (page 1 of 20) | statements | median wall |
| --- | --- | --- |
| today's — PRODUCT, STOCK, REPRINT_WAITING · no filter / `kaos` / a tag (OLD code, before the build) | 5 | 64 / 53 / 42 ms |
| today's · no filter (new code — the picture rides the row) | 5 | 57–91 ms |
| today's · owner (new) | 5 | 39–54 ms |
| the screen's — + FIGURES, TOTALS · no filter | **8** | 101–141 ms |
| the screen's · owner | **9** | 77–121 ms |
| the screen's · `kaos` (2 000 of 20 000) | **9** | 111–125 ms |
| the screen's · a tag (1 000) | **9** | 85–88 ms |

### The new statements

| # | What | Time | Plan |
| --- | --- | --- | --- |
| 1 | totals, nothing narrowing — `SUM(stock_count)` per product over the warehouse's shelf rows (for *at 0*) beside `SUM(stock_valuation)` over its batches, two one-row aggregates | ≈ 30 ms | seq scan + HashAggregate of 40 000 shelf rows, seq scan of 100 000 batches |
| 2 | totals, narrowed — the same over `WITH narrowed AS (unnest($1))`, `product_id IN (SELECT …)` | ≈ 16 ms | hash semi-joins |
| 3 | every match's id — `products.id WHERE` the page's narrowing | ≈ 10 ms | `products_pkey` over the held ids (as the page statement) |
| 4 | the page's stock value — `SUM(stock_valuation) … WHERE warehouse_id = ? AND product_id = ANY($ids) GROUP BY product_id` | ≈ 12 ms | **scans the warehouse's batches** — no `(warehouse_id, product_id)` index |
| 5 | the page's last count — the adjustment rows `UNION ALL` the finished counts' snapshot rows, `MAX` per product | ≈ 1.5 ms | `product_placement_logs_product_idx` · **seq scan of `opname_session_snapshots`** (20 000 rows) |

### the-generic-plan-compares-every-row-to-every-id 🟢 (fixed in the build)

The first totals statement bound the narrowed ids as `product_id = ANY($1)` twice: Postgres hashes such a list only when
it is a constant, so under pgx's generic plan (after five runs) every batch row was compared with every id — **≈ 400 ms**
at 2 000 ids. Bound once as a CTE and joined as a set (`IN (SELECT …)`), and the two aggregates side by side instead of
joined per product: 16 ms.

**→ Recommend:** nothing more — the lesson for any read binding a long id list: never `= ANY($param)` over a big scan.

### the-figures-add-three-or-four-statements 🟡

FIGURES are two page statements (value, last count), TOTALS one (+ every match's id when a filter narrows) — the
read goes from 5 to 8–9 statements, all flat in the page size. Folding them into fewer would mean one aggregate across
three ledgers, which the brief's *each in one statement grouped by product* and the shared rules (`warehouseOnHand`,
the product page's value and last count) argue against.

**→ Recommend:** keep the shape. A slower first paint is the decided feature's cost (the cards and the two columns).

### the-page-value-scans-the-warehouses-batches 🟡

Statement 4 reads every batch of the warehouse to sum 20 products (≈ 12 ms at 100 000 batches; grows with the ledger, as
the held-ids read does — [the-held-read-grows-with-the-ledger](#the-held-read-grows-with-the-ledger-)). Measured with a
candidate index created inside the test's transaction:

| | without | with `batches (warehouse_id, product_id) INCLUDE (stock_valuation)` |
| --- | --- | --- |
| page stock value | ≈ 12 ms | **≈ 1.1 ms** |
| held ids (`DISTINCT product_id`) | ≈ 28 ms | ≈ 24–31 ms (no skip scan on Postgres 17) |
| totals, nothing narrowing | ≈ 30 ms | ≈ 27 ms |

**→ Recommend:** the index serves this statement and the earlier finding's; **not added** — `batches` has many writers
(the take updates `stock_count` on every order, and the partial indexes on `stock_count > 0` already make each such update
non-HOT, so one more index is one more insert per batch touched), and `a-pure-index-is-added-without-asking` needs each
writer's whole call timed with and without it. One migration, inventory_service's, after that measurement.

### the-last-count-scans-the-count-snapshots 🟡

Statement 5 seq-scans `opname_session_snapshots` (no index leads with the product outside the open-row lock) — 1.5 ms at
20 000 rows, growing with every finished count (a full count adds products × racks rows). `ProductStockSummary`'s tile
always did the same scan; the rule is now one helper for both. With `opname_session_snapshots (warehouse_id, product_id)`:
≈ 0.7 ms.

**→ Recommend:** the same index question for the count's writers (the snapshot insert at a count's start, the release at
its finish — a release changes `released_at`, a partial-index column, so it is never HOT) — not added.

---

## History

| Date | Median @20, 10 000 held, no term | Median @20, 5 000 held | Statements | Change |
| --- | --- | --- | --- | --- |
| 2026-11-04 | 22.7 ms | 66.0 ms (≈ 49 ms loopback) | 3 | first audit, at the build |
| 2026-12-14 | — (20 000 held: today's 57–91 ms, the screen's 101–141 ms) | — | 5 → 8–9 | #446 phase B: picture (+0), owner filter (+0), FIGURES (+2), TOTALS (+1, +1 narrowed) |
