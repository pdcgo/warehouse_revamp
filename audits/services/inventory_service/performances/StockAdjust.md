# StockAdjust (recount short) — performance audit

**Verdict:** 🟢 ok — **17 statements, 8.5 ms** for a recount 150 short across two batches: the shortfall's take, its
rack row, its transaction items, and (backlog #226) its two `lost` register rows and the Lost stock fold.
**Measured:** 2026-12-02 · `inventory_service/inventory_v1/stock_adjust.go` → `inventory_mutations.PostRecount` · the
ledgers' background volume ([OrderTransactionCreate](OrderTransactionCreate.md)) and the stock count's
([OpnameSessionFinalize](OpnameSessionFinalize.md) — 50 000 problem rows, half open losses) · warm, 5 runs
(`stock_adjust_perf_test.go`, `-tags perfaudit`) · six products, each rack 1 holding 200 (its 1st and 3rd batch of 100),
recounted to 50 — all of batch 1 and half of batch 2 taken.

| case | median wall | statements |
| --- | --- | --- |
| before #226 — no register rows | 6.2 ms | 15 |
| after #226 — two `lost` rows + the fold | 8.5 ms | 17 |

The two new statements are set-based and do not grow with the batches taken: ONE `INSERT INTO warehouse_stock_problems`
for every row (`CreateInBatches`), ONE `INSERT … ON CONFLICT DO UPDATE` into `inventory_lost_daily_reports` (`foldLost`)
— the cost a Stock Adjust "lost" and a count's finalize already pay for the same rows. Each statement here runs in about
0.5 ms on this host's timer (Windows' ~0.5 ms resolution), so +2 statements read as +2.3 ms. No new read, no new lock
before the report row ([lock-order.md](../concurrency/lock-order.md), *A recount's lost rows*).

```sh
go test -tags perfaudit -p 1 -count=1 -run TestPerf_StockAdjustRecountShort -v ./backend/services/inventory_service/inventory_v1/
```

## Statements (after)

| ×N | rows | statement |
| --- | --- | --- |
| 1 | 1 | `SELECT count(*) FROM placements` — the rack exists |
| 1 | 1 | `SELECT DISTINCT ON (product_id) … FROM batches` — the owner |
| 1 | 3 | `SELECT * FROM batches … FOR UPDATE` — the owner's batches, locked first |
| 1 | 0 | `INSERT INTO product_placements … SELECT` — ensure the rack row |
| 1 | 1 | `SELECT * FROM product_placements … FOR UPDATE` — the rack row |
| 1 | 0 | `SELECT … opname_session_snapshots` — the count lock (`RefuseCounted`) |
| 1 | 1 | `INSERT INTO inventory_transactions` — the recount's `adjustment` |
| 1 | 2 | `UPDATE batches … FROM unnest(…)` — the take, set-based |
| 1 | 2 | `INSERT INTO batch_logs` |
| 1 | 1 | `UPDATE product_placements … FROM unnest(…)` — the rack |
| 1 | 1 | `INSERT INTO product_placement_logs` |
| 1 | 2 | 🆕 `INSERT INTO warehouse_stock_problems` — one row per batch taken |
| 1 | 1 | `INSERT INTO inventory_transaction_items` |
| 1 | 1 | 🆕 `INSERT INTO inventory_lost_daily_reports … ON CONFLICT DO UPDATE` — the Lost stock fold |
| 1 | 1 | `SELECT COALESCE(SUM(stock_count), 0) FROM product_placements` — the response's level |
| 1 | 1 | `INSERT INTO inventory_stock_daily_changes … ON CONFLICT DO UPDATE` — the change report |
| 1 | 0 | `SAVEPOINT` |
