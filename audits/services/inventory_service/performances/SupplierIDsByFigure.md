# SupplierIDsByFigure — performance audit

**Since 2026-11-28 (#132):** 🟢 Terjual's band reads the running sold totals
([a-supplier-keeps-running-sold-totals](../../../../docs/business/supplier/context_decision.md#a-supplier-keeps-running-sold-totals)) —
`SUM(sold_units)` per supplier over `inventory_supplier_sold_totals`, one row per supplier × store × product × warehouse
that ever sold — **≈ 8 ms** at 1.13 M order rows against the fold's ≈ 0.26–0.37 s on the same seed, the same ids (finding
1). Siap untouched.

**Verdict (2026-11-15):** 🟡 Terjual's band **≈ 0.27–0.30 s** at 1 000 000 order rows since 2026-11-15 — read from inventory's daily
stock fold (`inventory_stock_daily_changes`) instead of the order ledger
([the-terjual-band-reads-the-daily-sold-fold](../../../../docs/business/supplier/context_decision.md#the-terjual-band-reads-the-daily-sold-fold)),
the same ids, supplier for supplier; still one pass over every `order` row of the fold, whatever the band, on a seed that
does not compress (finding 1). Siap's band takes **≈ 50 ms**. A list with no band picked never calls it.
**Measured:** 2026-11-15 · `inventory_service/inventory_v1/supplier_ids_by_figure.go` (an in-process seam for
supplier_service's `SupplierList`, the-range-pills-are-a-fixed-set) · SupplierGoods' background: 200 000 batches
(50 000 restocks × 4 lines), 500 000 orders writing 1 000 000 `order` batch rows (one in fifty rolled back), 3 001
suppliers, folded into `inventory_stock_daily_changes` as inventory 00042's backfill does (1 000 000 fold rows — each
synthetic row hits a random batch, so nothing shares a day × warehouse × team × product × supplier key) · warm-up + 5
runs, the old ledger query and the new one on ONE seed in one process, old → new → new → old, two processes
(`supplier_ids_by_figure_perf_test.go`, `-tags perfaudit`)

| case | before — the ledger (`batch_logs` ⋈ `batches`) | after — the fold | statements |
| --- | --- | --- | --- |
| Terjual ≥ 500 (the complement of the `< 500` pill) | 500 · 484 ms | **296 · 282 ms** | 1 |
| Terjual 500–1.000 | 487 · 481 ms | **282 · 272 ms** | 1 |
| Siap ≥ 50 (the complement of `< 50`) | — | 47 · 50 ms (unchanged) | 1 |
| Siap 50–100 | — | 49 · 50 ms (unchanged) | 1 |

Same answer at that volume: every supplier's Terjual, ledger vs fold, **0 of 1 801 differ**; the five pills' questions
and bands through the bulk (0–∞, 100–200, 200–300, 300–400) return equal id lists. The plan now:
`Parallel Seq Scan on inventory_stock_daily_changes` (`change_type = 'order' AND supplier_id <> 0` — ≈ 700 000 rows
kept at the scan, 12 362 buffers) → `Partial HashAggregate` per supplier → `Gather Merge` → the `HAVING` — no join (the
supplier is on the fold's key). Before: `Parallel Seq Scan on batch_logs` (all 1 000 000 `order` rows, the supplier only
known after) + `Parallel Hash Join` to `batches`, 20 901 buffers.

The 2026-11-07 measurement, the ledger read, kept below.

```mermaid
pie showData
    title One Terjual band from the ledger, 2026-11-07, EXPLAIN ANALYZE (ms)
    "parallel seq scan of batch_logs, change_type order" : 662
    "hash join to batches" : 200
    "partial aggregate, gather, HAVING" : 73
```

The ledger plan (2026-11-07: 606 ms ≥ 500, 585–902 ms 500–1.000, Siap 58–65 ms): `Parallel Seq Scan on batch_logs`
(1 000 000 `order` rows of 1 235 000, 47 493 buffers read) → `Parallel Hash Join` to `batches` → `Partial HashAggregate`
per supplier → `Gather Merge` → the `HAVING`. No index helps: every row of the figure is needed before the band can cut.

## Findings

### 1. Terjual is all-time, so a band reads the whole order ledger ✅ fixed 2026-11-28 (#132)

The figure is every unit ever sold, a cancel counted back, so the statement aggregates every `order` row of
`batch_logs` per supplier before the `HAVING` can cut — its cost grows with the ledger, not with the band or the page.
At 1 000 000 order rows it is ≈ 0.6–0.9 s, paid once per list request with a Terjual pill on (the list then pages
supplier_service's own rows as before).

**→ Recommend:** the same fold `SupplierGoods.md` finding 1 recommends — `sold_units` per supplier kept in the take's and
the rollback's own transaction — would make this an index range scan on one small table. A write-path change on the order
take, the owner's call; not applied.

**→ Applied 2026-11-15, a smaller step** ([the-terjual-band-reads-the-daily-sold-fold](../../../../docs/business/supplier/context_decision.md#the-terjual-band-reads-the-daily-sold-fold)):
the band reads the daily stock fold every stock transaction already writes in its own transaction (inventory 00042,
`inventory_ledgers.StockTransaction`) — `-SUM(change_count)` of its `order` rows per `supplier_id`, no join, no new index,
no write path. 481–500 → 272–296 ms here. Exact by construction (every `batch_logs` row is noted on the fold under its
batch's supplier; a ledger write outside a stock transaction is refused) and guarded by an equality test that runs the
old query beside it (`supplier_ids_by_figure_fold_test.go`, `cmd/app_development/supplier_terjual_band_test.go`). It is
still a full pass over the fold's `order` rows: that grows with distinct sale-days per key, not with orders, so real sales
(a product sold many times a day in one warehouse is ONE row) read less than this uncompressed seed. A supplier-led index
`(supplier_id, change_type, warehouse_id)` was probed (the decision's probe) and made the band slower (312 ms) — not added. The running totals
stay parked for `SupplierGoods`.

**→ Applied 2026-11-28, the recommendation itself** (#116 P1 the totals, #132 the read —
[a-supplier-keeps-running-sold-totals](../../../../docs/business/supplier/context_decision.md#a-supplier-keeps-running-sold-totals)):
the Sold branch sums `sold_units` of `inventory_supplier_sold_totals` per supplier — rows that grow with a supplier's
store × product × warehouse keys, not with orders or sale-days; over every warehouse, as before. Kept because faster:
`TestPerf_SoldTotals_Reads` (`supplier_sold_totals_reads_perf_test.go`, `-tags perfaudit`) on the #116 probe's seed —
1 132 200 `order` rows, 968 257 fold rows, 37 002 totals rows, 1 802 suppliers — the fold query kept verbatim
(`sstOldFoldBand`, `supplier_sold_totals_test.go`) against production, old → new → new → old, medians of 5 after a
warm-up, 3 processes; min–max of the medians:

| band | before — the fold | after — the totals |
| --- | --- | --- |
| Terjual ≥ 500 (the complement of `< 500`) | 298–366 ms | **7.6–8.9 ms** |
| Terjual 500–1.000 | 272–316 ms | **7.6–8.7 ms** |
| Terjual 2.500–5.000 | 256–276 ms | **7.8–8.2 ms** |

The same ids at volume for every pill's question and 0–∞ (1 802 suppliers): ledger = fold = totals. Plan: `Seq Scan on
inventory_supplier_sold_totals` (37 002 rows, 457 buffers, all hit) → HashAggregate per supplier → the `HAVING`, 8.6 ms —
no join, no index needed.

### 2. Siap is fine

`SUM(stock_count)` over the batches still holding stock, grouped by supplier — ≈ 50–60 ms at 200 000 batches.

## History

| Date | Median (Terjual 500–1.000 · Siap 50–100) | Statements | Change |
| --- | --- | --- | --- |
| 2026-11-07 | 585 ms (902 ms colder) · 58 ms | 1 | first audit — the band from the `order` rows of `batch_logs` joined to `batches` |
| 2026-11-28 | **272–316 → 7.6–8.7 ms** (the fold and the totals on one seed — the #116 probe's, 1.13 M order rows — three processes; ≥ 500: 298–366 → 7.6–8.9 ms) · — (untouched) | 1 | Terjual reads the running sold totals (`inventory_supplier_sold_totals`, #132) — [a-supplier-keeps-running-sold-totals](../../../../docs/business/supplier/context_decision.md#a-supplier-keeps-running-sold-totals); same ids at volume and on every fixture (the fold and the ledger queries kept verbatim) |
| 2026-11-15 | **481–487 → 272–282 ms** (old and new on one seed, two processes) · 49–50 ms | 1 | Terjual reads the daily stock fold (`inventory_stock_daily_changes`) — [the-terjual-band-reads-the-daily-sold-fold](../../../../docs/business/supplier/context_decision.md#the-terjual-band-reads-the-daily-sold-fold); same ids (0 of 1 801 suppliers differ at volume; the equality tests); Siap untouched |
