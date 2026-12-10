# WarehouseTransferCreate — performance audit

**Verdict:** ✅ both findings fixed (2026-10-17) — **19 statements for one line and for twenty**, 12.5 ms at twenty (was 153
and 56.0 ms, plus a seq scan). Still over the 5-statement line: the out-leg is the order's take, and the transfer's own
rows and its answer add a constant dozen.
**Measured:** 2026-10-17 · `inventory_service/inventory_v1/warehouse_transfer_create.go` → `inventory_mutations.PostTransferOut` ·
the background volume of [OrderTransactionCreate](OrderTransactionCreate.md) · 20 products at Gudang 5, 10 batches each
over 3 racks · warm, 5 runs

| lines | median wall | queries | before (2026-10-17, first audit) |
| --- | --- | --- | --- |
| 1 | 7.2 ms | 19 | 11.0 ms · 20 |
| 20 | 12.5 ms | **19** | 56.0 ms · 153 |

```mermaid
pie showData
    title Where the time goes at 20 lines (ms)
    "batch rows - lock, update, log" : 3.9
    "rack rows - lock, update, log" : 3.0
    "transfer rows, items, link, trail" : 2.2
    "transaction and items" : 1.7
    "the answer re-read" : 1.8
```

---

## Queries (20 lines)

| # | What | ×N | Time | Plan | Verdict |
| --- | --- | --- | --- | --- | --- |
| 1 | the take — every line's batches locked, updated, logged; then every line's racks | 6 | 8.0 ms | Bitmap Index Scans · pkey | ✅ was ×140 |
| 2 | `SELECT transaction_id, product_id, placement_id, stock_change FROM product_placement_logs WHERE transaction_id IN (…)` | 1 | execution 0.03 ms (EXPLAIN) | Index Scan `product_placement_logs_transaction_idx` | ✅ was a seq scan |
| 3 | the product link upsert, the transfer and its items, its header, the trail | 6 | 3.1 ms | — | ok |
| 4 | the answer: the transfer, its items, problems and trail, re-read | 4 | 1.8 ms | pkey | ok |

---

## Findings

### the-placement-log-index-misses-its-reads

✅ **Fixed 2026-10-17** by `00031_placement_logs_by_transaction`
([placement-logs-are-indexed-by-transaction](../../../../docs/technical/stock/design_decision.md#placement-logs-are-indexed-by-transaction)).
`loadLegRacks` reads the out-leg's rack rows by `transaction_id` alone, which scanned the whole log
(`Rows Removed by Filter: 50306`). See [OrderTransactionRelease § Proposed migration](OrderTransactionRelease.md#proposed-migration).

### row-at-a-time-ledger-writes

✅ **Fixed 2026-10-17.** The out-leg shares the order's take (`refuseShortLines`, `takeLines`), so it carried the same 7
statements a line and gained the same fix. Same cause as
[OrderTransactionCreate § row-at-a-time-ledger-writes](OrderTransactionCreate.md#row-at-a-time-ledger-writes).

---

## Not measured

- concurrency (single caller; the race tests cover the out-leg's correctness and pass)
- the product facts call and the link upsert's cost against a real product_service — the facts are a fake here
- `warehouse_transfers` was not seeded to volume, so its own reads seq-scan a near-empty table — not a finding
- planning inflated by the harness's single long transaction — see [OrderTransactionCreate § Not measured](OrderTransactionCreate.md#not-measured)

---

## Open questions

- None — see [OrderTransactionRelease](OrderTransactionRelease.md#open-questions) (the index) and
  [OrderTransactionCreate](OrderTransactionCreate.md#open-questions) (the primitives).

---

## History

| Date | Median @20 lines | Queries @1 / @20 | Change |
| --- | --- | --- | --- |
| 2026-10-17 | 56.0 ms | 20 / 153 | first audit |
| 2026-10-17 | 12.5 ms | 19 / 19 | set-based ledger primitives; `00031` index on `(transaction_id)` |
| 2026-11-15 | — | +1 only on a re-link (before the transaction) | `warehouse_products.owner_team_id` ([the-warehouse-link-names-its-owner-team](../../../../docs/business/inventory/context_decision.md#the-warehouse-link-names-its-owner-team)): the link upsert carries the owner; when it met links already stored, ONE read of them on `warehouse_products_unique` — 0.13–0.35 ms wall, 0.064 ms execution for 20 products over 100 000 links (scratch probe). A new link adds nothing. Not re-probed |

---

## The paying account (2026-11-05)

✅ **ok** — a-transfer-names-its-paying-account now asks the shipping's account through `PayingAccounts` (the restock's
seam, the composition root's `restockPayingAccounts` → in-process `FinancialAccountByIds`), BEFORE anything is written.
It adds **three indexed reads outside the transaction**, the same three as
[RestockRequestCreate](RestockRequestCreate.md): `financial_accounts` by team and id (pkey), its `operational_accounts`
mark, and ByIds' unused `shop_accounts` slice — each ≤0.6 ms. A transfer with no cost asks nothing.

Measured through the REAL wiring by `backend/cmd/app_development/transfer_accounts_perf_test.go`
(`-tags perfaudit`, `TestPerf_TransferPayingAccount`): `financial_accounts` 20 200 rows (the team holds 200, 40
operational), A holds 20 products × 10 batches on 3 racks, no ledger background volume (so the take is cheaper than the
table above), warm, 5 runs. The probe's count includes the test transaction's `SAVEPOINT`.

| lines | median wall | queries |
| --- | --- | --- |
| 1 | 9.2 ms | 23 |
| 20 | 14.0 ms | 23 |

🔄 *(2026-12-10, backlog #248 — not re-measured)* the `operational_accounts` read above is gone: since #247 the paying account's check asks only whether it is ACTIVE and not `unknown` ([any-active-account-pays](../../../../docs/business/financial_account/context_decision.md#any-active-account-pays)), and #248 dropped the table.
