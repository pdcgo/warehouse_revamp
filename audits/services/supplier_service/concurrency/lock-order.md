# supplier_service — lock order

The service-wide matrix the `audit-sql` skill writes every time, finding or not. It is the reference the next write
handler is checked against.

**Verdict: the CRUD side is safe and its hierarchy is a line. The figures side is safe** — its one 🔴, the fold
locking a restock's figure rows in the event's line order, was **fixed the same day**: the lines are written in product
order ([FoldHandler.md](FoldHandler.md)). Everything on the figures side is proved safe.

- **CRUD.** `suppliers → supplier_channels`. Only one handler takes an explicit lock: `SupplierChannelCreate`, which
  takes the supplier `FOR SHARE`. Every other write is one guarded `UPDATE` (or an `INSERT`), whose `WHERE` Postgres
  re-checks after any wait. No handler locks two rows of one table, and none takes a store before its supplier. None
  calls another service while holding a lock: `SupplierCreate` asks team_service **outside** any transaction, before
  its `INSERT`.
- **Figures.** The fold is one transaction, `process_event_lock FOR SHARE → claim → figure rows → figures_live_since`.
  The replay takes `process_event_lock` by a compare-and-set `UPDATE` in its **own** transaction, which waits for
  every fold in flight. It deletes in a second transaction and seeks with **no** transaction open. Since 2026-11-21 it
  clears **Penjualan** in that same delete transaction, and the sales fold reads the lock first as the restock fold does
  (`process_event_lock FOR SHARE → the order's claim → its parts → the day rows`).

The two sides share no table.

| | |
| --- | --- |
| Isolation | READ COMMITTED |
| Last swept | 2026-12-31: THE ARCHIVE (00007, [a-supplier-and-its-store-can-be-archived](../../../../docs/business/supplier/context_decision.md#a-supplier-and-its-store-can-be-archived)) — four writers, each one guarded `UPDATE` of one row in the CRUD hierarchy (rows above); the hierarchy is unchanged · 2026-11-21: Penjualan's replay (backlog #113, [the-report-is-processed-like-settlement](../../../../docs/business/supplier/context_decision.md#the-report-is-processed-like-settlement)) — the replay's delete transaction also clears the sales tables; the sales fold and the Penjualan day re-fold read `process_event_lock` FOR SHARE first (rows below) · 2026-11-14 (later): the WAREHOUSE key (00006, [the-supplier-reports-carry-the-warehouse](../../../../docs/technical/frontend/suppliers_decision.md#the-supplier-reports-carry-the-warehouse)) — the warehouse is the LAST column of every report key and of the sale parts' key, and one event names one warehouse (an accept its receiving warehouse, a take the one it drew in), so every fold's lock order is unchanged; `SalePartWarehouses` and the backfill's re-folds (`san supplier backfill-warehouses`, rows below) · 2026-11-14: the restock LINKS (`supplier_channel_products`, 00005) — the fold's link upsert behind its claim, the day re-fold's links of the lost accepts it claims (after the report's lock), `LinkBackfill` (`san supplier backfill-links`); and the fold crediting each LINE's supplier (rows locked in (supplier, product) order) · 2026-11-12: the day re-folds (`DayRefold`, `san report refold --report supplier-restock-daily|supplier-sale-daily`, [a-wrong-day-is-refolded-from-the-log](../../../../docs/business/settlement/context_decision.md#a-wrong-day-is-refolded-from-the-log)) — claims, then the report in SHARE ROW EXCLUSIVE (see their rows) · 2026-10-07: the figures (fold, backfill, replay). The CRUD side was swept earlier the same day, in the service's first audit (the-supplier-gets-its-own-service) |

## The hierarchy

```
CRUD      suppliers  →  supplier_channels

figures   supplier_service_metadata[process_event_lock]  FOR SHARE
            →  supplier_event_logs            the claim, one row per event
            →  supplier_product_daily_reports one row per (line supplier, product), in that order (FoldHandler.md — was the event's);
                                              the warehouse last in the key, one per event — the order is unchanged (00006)
            →  supplier_channel_products      an accept's links, in (supplier, store, product, team) order
            →  supplier_service_metadata[figures_live_since]   live folds only

links     supplier_channel_products       LinkBackfill alone, 500 links per transaction, the same key order

sales     supplier_service_metadata[process_event_lock]  FOR SHARE   (since 2026-11-21 — the replay clears these tables)
            →  supplier_sale_orders           the order's claim, FOR UPDATE — ONE row per fold
            →  supplier_sale_order_parts      the placement's insert, the cancel's read
            →  supplier_sale_daily_reports    one upsert in (supplier, product, team, warehouse) order
```

`process_event_lock` is not a row lock held across the replay. It is a **value**, flipped by a committed `UPDATE`.
The only row lock involved is each fold's brief `FOR SHARE`, which is what the flip has to wait for.

No foreign key points into these tables from another service (inventory's `restock_requests_supplier_id_fkey` was
dropped by its 00023). So no other service's insert takes a `KEY SHARE` on a supplier row.

## Per handler, in acquisition order

| Handler | Locks, in order | Notes |
| --- | --- | --- |
| `SupplierCreate` | `INSERT suppliers` (new row) | team_service is asked **before**, outside any transaction. No uniqueness to race ([the-supplier-has-no-code](../../../../docs/business/supplier/context_decision.md#the-supplier-has-no-code)) |
| `SupplierUpdate` | `suppliers` (one row, `NO KEY UPDATE`) → unlocked re-read | one `UPDATE` with a column map. Absent fields are untouched |
| `SupplierDelete` | `suppliers` (one row, `NO KEY UPDATE`) | `WHERE deleted_at IS NULL`, re-checked after a wait |
| `SupplierChannelCreate` | `suppliers` **`FOR SHARE`** → `INSERT supplier_channels` (its FK `KEY SHARE` is already covered) | the only explicit lock in the service |
| `SupplierChannelUpdate` | `supplier_channels` (one row) → unlocked re-read | suppliers is only **read**, in a subquery, never locked |
| `SupplierChannelDelete` | `supplier_channels` (one row) | as above |
| `SupplierArchive` / `SupplierUnarchive` (2026-12-31) | `suppliers` (one row, `NO KEY UPDATE`) → unlocked re-read | one `UPDATE … SET archived` with `team_id`, `deleted_at IS NULL` (and, to unarchive, `archived`) in its `WHERE`, re-checked after a wait. Touches **no** store row ([a-supplier-and-its-store-can-be-archived](../../../../docs/business/supplier/context_decision.md#a-supplier-and-its-store-can-be-archived)) |
| `SupplierChannelArchive` / `SupplierChannelUnarchive` (2026-12-31) | `supplier_channels` (one row) → unlocked re-read | `SupplierChannelUpdate`'s shape: suppliers only **read**, in a subquery, never locked; the supplier may be archived. Never moves the supplier's flag |
| `FoldHandler` → `fold` (live) | `process_event_lock` **`FOR SHARE`** → `INSERT supplier_event_logs … ON CONFLICT DO NOTHING` (the claim) → `supplier_product_daily_reports`, one upsert **in (line supplier, product) order** → an ACCEPT's `supplier_channel_products`, one upsert **in (supplier, store, product, team) order** (2026-11-14) → `figures_live_since` upsert | one transaction. ✅ the line order, fixed: [FoldHandler.md](FoldHandler.md). The last upsert locks the key's row even when its `WHERE EXCLUDED.value < value` is false |
| `FoldBackfill` → `fold` (backfill) | the same, without `figures_live_since` | reads `figures_backfilled` and `figures_live_since` **unlocked**, before any fold. The marker `INSERT … ON CONFLICT DO NOTHING` is its own statement, last |
| `AnalyticReplayCompute` | ① `UPDATE … process_event_lock` from false to true (compare-and-set, own transaction): waits for every fold's `FOR SHARE` — the restock fold's, the sales fold's and both re-folds' → ② one transaction: `DELETE supplier_product_daily_reports` → `DELETE supplier_event_logs`, both `day >= start` → (2026-11-21) `DELETE supplier_sale_daily_reports` `day >= start` → `DELETE supplier_sale_order_parts` of the orders placed from `start` → `DELETE supplier_sale_orders` placed from `start`, or holding only a cancel from it → `UPDATE supplier_sale_orders SET cancelled_day = NULL` placed before `start`, cancelled from it → ③ the seek of all four subscriptions, **no transaction** → ④ `UPDATE … process_event_lock` back (own transaction) | no row lock is held across the seek. The pre-checks (`figures_live_since`, the retention) are unlocked reads, and only ever made safer by a concurrent fold, which can only lower the cutoff |
| `AnalyticMaintenanceRun` | `DELETE supplier_event_logs WHERE created_at < now − 45 d` (one statement) | takes no `process_event_lock`. Not raced, see [Not proved](#not-proved) |
| `SalesFoldHandler` → `foldSalePlaced` | inventory's take read **before** the transaction (another service's rows, no lock) → `process_event_lock` **`FOR SHARE`** (2026-11-21) → `INSERT supplier_sale_orders … ON CONFLICT DO NOTHING` → that row **`FOR UPDATE`** → `UPDATE` it → `INSERT supplier_sale_order_parts` → `supplier_sale_daily_reports` one upsert **in (supplier, product, team) order** — twice when the cancel came first | one transaction. The order's row is the one lock a placement and its cancel meet on. The lock read is the restock fold's (`refuseWhileReplaying`): a replay's flip waits for it, and while a replay holds the lock it is refused (`errFoldLocked`, 500 → redelivered). Proved: [SalesFold.md](SalesFold.md), `analytic_replay_compute_sales_race_test.go` |
| `SalesFoldHandler` → `foldSaleCancelled` | `process_event_lock` **`FOR SHARE`** (2026-11-21) → `INSERT supplier_sale_orders … ON CONFLICT DO NOTHING` → that row **`FOR UPDATE`** → `UPDATE` it → read its parts → one upsert in the same key order | one transaction; with no placement yet it stops after the `UPDATE`; refused while a replay holds the lock, as the placement |
| `DayRefold` — `supplier-restock-daily` | inventory's accepts read **before** the transaction → `process_event_lock` **`FOR SHARE`** → `INSERT supplier_event_logs … ON CONFLICT DO NOTHING` for each LOST accept with a line of the supplier → **`LOCK TABLE supplier_product_daily_reports IN SHARE ROW EXCLUSIVE MODE`** → the claimed accepts' `supplier_channel_products`, each one upsert in key order (2026-11-14 — AFTER the table lock: report, then links, the fold's order) → the supplier's day rows: upsert (replace) or delete, in (product, team) order | the fold's order (lock check, claim, report). A replay's flip waits for it as for a fold; while a replay holds the lock it refuses (`ErrRefoldLocked`). The fold has no advisory lock: its upsert's ROW EXCLUSIVE is what the table lock waits for, and waits on. Reads are not blocked |
| `LinkBackfill` (`san supplier backfill-links`) | inventory's accepts read **before** any transaction, merged in memory → per 500 links: one transaction, one `supplier_channel_products` upsert in (supplier, store, product, team) order | takes no `process_event_lock` and no report lock — the replay never touches links. Holds only link rows, in the fold's key order, and wants nothing after them, so it meets a fold (report rows → links) in no cycle. Its switched-restock re-folds are `DayRefold` calls, each its own transaction |
| `SalePartWarehouses` (`san supplier backfill-warehouses`, 00006) | per order with a part under warehouse 0: its placement (selling) and its take (inventory) read **before** the transaction → `INSERT supplier_sale_orders … ON CONFLICT DO NOTHING` → that row **`FOR UPDATE`** (`claimSaleOrder`, the sales fold's own) → its parts under 0 re-read → `DELETE` + `INSERT` them per the take's warehouses, or one `UPDATE … SET warehouse_id` | one transaction per order, the order's row the only lock — the one a placement and its cancel meet on, so a cancel waits for the filing (or the filing finds the parts filed: nothing). Touches no report row; the reports follow through the `DayRefold` calls after it, each its own transaction (a `--dry-run` runs them all in ONE, rolled back — live folds wait for it). Never changes a part's units or value |
| `DayRefold` — `supplier-sale-daily` | selling's orders and, for each unclaimed placement, inventory's take read **before** the transaction → per LOST move, in (order, placement-then-cancel) order: `INSERT supplier_sale_orders … ON CONFLICT DO NOTHING` → that row **`FOR UPDATE`** → `UPDATE` placed_day / cancelled_day (+ `INSERT supplier_sale_order_parts`) → **`LOCK TABLE supplier_sale_daily_reports IN SHARE ROW EXCLUSIVE MODE`** → the supplier's day rows: upsert or delete | the sales fold's order (the order's row, then the report); a fold locks ONE order row, so the re-fold's order-id order never meets another in a cycle. Reads `process_event_lock` **`FOR SHARE`** first, as the sales fold (2026-11-21): while a replay holds it, refuses (`ErrRefoldLocked`) — without it, a re-fold holding order rows and waiting on the report's table lock could meet the replay's delete (report rows, then the orders) in a cycle |

`FOR SHARE` vs `NO KEY UPDATE` is what makes a supplier delete wait for an in-flight store create. The FK's own
`KEY SHARE` would **not** block it, because a soft delete changes no key column. The same pair is what makes the
replay's lock flip wait for a fold in flight.

## What is proved, and by what

All in `backend/services/supplier_service/supplier_v1/`, `-tags raceaudit`, run ×5 against a private database.

| Claim | Proof | Result |
| --- | --- | --- |
| A delete **waits** for an in-flight store create | `TestInterleave_SupplierChannelCreate_DeleteWaitsForTheCreate`: A parked by a GORM hook **between** its `FOR SHARE` and its `INSERT` | delete `⏸ blocked, released on A's commit`. Holder `idle in transaction` on `SELECT … FOR SHARE`. A's `INSERT` still went through, with no self-deadlock against the queued delete |
| A create **after** a committed delete is NotFound | `TestInterleave_SupplierChannelCreate_AfterTheDeleteIsNotFound` | A's `FOR SHARE` blocked, re-checked `deleted_at IS NULL`, NotFound, 0 stores |
| Creates racing a delete never leave an unreported store | `TestRace_SupplierChannelCreate_VsSupplierDelete`: 7 creates + 1 delete × 30 rounds | stores = creates reported OK, every round. 0 deadlocks |
| Two edits of different fields both land | `TestRace_SupplierUpdate_…` / `TestRace_SupplierChannelUpdate_DifferentFieldsAllLand`: 4-way × 20 | all fields every round |
| …because the second waits and writes only its column | `TestInterleave_SupplierUpdate_SecondWaitsAndKeepsBoth` | B blocked, released. Final and B's reply carry both edits |
| An update queued behind a delete is NotFound | `TestInterleave_SupplierUpdate_QueuedBehindADeleteIsNotFound`, `…ChannelUpdate_QueuedBehindAStoreDeleteIsNotFound` | blocked, then NotFound, row untouched |
| Two deletes: exactly one wins, `deleted_at` written once | `TestRace_SupplierDelete_ExactlyOneWins` / `…ChannelDelete…`: 8-way × 20 · `TestInterleave_SupplierDelete_SecondIsNotFoundAndDeletedAtStays` | 1 OK, 7 NotFound. `deleted_at` = A's value |
| An archive and a delete of one row end consistent, both orders (2026-12-31) | `TestInterleave_SupplierArchive_ThenDeleteBothLand` / `…_QueuedBehindADeleteIsNotFound`, `TestInterleave_SupplierChannelArchive_ThenDeleteBothLand` / `…_QueuedBehindADeleteIsNotFound` (`supplier_archive_race_test.go`) | archive first: the delete blocked, released, deletes — the row ends archived **and** deleted. Delete first: the archive blocked, re-checked `deleted_at IS NULL`, the typed NotFound — the row ends deleted, never archived. No other error |
| No lock cycle among all six writers | `TestRace_SupplierLockOrder_EveryWriterAtOnceNeverDeadlocks`: 8 mixed writers on one supplier + store × 40 | 0 deadlocks (200 rounds over 5 runs). Only OK / NotFound |

**The figures**: [`analytic_fold_race_test.go`](../../../../backend/services/supplier_service/supplier_v1/analytic_fold_race_test.go)
and [`analytic_replay_compute_race_test.go`](../../../../backend/services/supplier_service/supplier_v1/analytic_replay_compute_race_test.go).
Each safe claim was run ×5, against a private database.

| Claim | Proof | Result |
| --- | --- | --- |
| Two **different** accepts on one row never lose an increment | `TestRace_Fold_DifferentAcceptsOnOneRowLoseNothing`: 8-way × 20, alternating from no row (racing INSERTs) and from an existing row | the exact sum every round |
| …because the second **waits** and adds onto the committed row | `TestInterleave_Fold_SecondAcceptWaitsOnTheRowThenAdds`, from no row and from an existing one | B `⏸ blocked, released`, waiting on the daily-report upsert, A `idle in transaction`. The sum is A + B |
| The **same** accept delivered at once folds exactly once | `TestRace_Fold_SameAcceptEightTimesFoldsOnce`: 8-way × 20, 2 lines | each row once, 1 dedup row, all 8 ACKed |
| …because the second **claim** waits, then skips, or folds if the first rolled back | `TestInterleave_Fold_SameAcceptSecondWaitsOnTheClaim` (commit / rollback) | B blocked on `INSERT INTO supplier_event_logs`. After a commit: skips, once. After a rollback: folds, once |
| ✅ Opposite line orders **no longer deadlock** — fixed; before the fix: | `TestInterleave_Fold_OppositeLineOrdersDeadlock` (paused) · `TestRace_Fold_OppositeLineOrdersNeverDeadlock`: 2-way × 30, 4 products reversed | **40P01 in 3 / 3** paused runs. **72 / 90** race rounds. Data intact after redelivery. ([FoldHandler.md](FoldHandler.md)) |
| …and the fold now locks in **product** order, whatever the event's (the fix) | `TestInterleave_Fold_LocksInProductOrderNotEventOrder` — a third transaction holds product A; the accept listing B first folds | it blocks on product A holding **nothing** on product B (`FOR UPDATE NOWAIT` on B succeeds); 0 deadlocks in the race, `-count=5`. The two paused tests above proved the bug on the per-line fold, which is gone — the fold is one upsert |
| `figures_live_since` ends at the **earliest** live accept | `TestRace_Fold_LiveSinceEndsAtTheEarliest`: 8-way × 20, with no key and with a later key | the minimum every round |
| …because the second write waits and judges the **committed** value | `TestInterleave_Fold_LiveSinceSecondWaitsThenJudgesTheCommittedValue`: 4 cases | B blocked on the metadata upsert every time. Earlier B lowers it, later B leaves it |
| A backfill beside live deliveries of the same accepts counts each **once** | `TestRace_FoldBackfill_BesideLiveFoldsCountsEachAcceptOnce`: 2 backfills + 6 live × 10, accepts sharing rows | each row exact, 1 claim per accept. 43 / 80 folded by a backfill, the rest live |
| …even where the backfill's **cutoff** is stale | `TestInterleave_FoldBackfill_WaitsOnALiveClaimThenSkips`: the live claim uncommitted, so the backfill reads no cutoff | backfill blocked on the claim, then `Folded 0, Skipped 1`. The claim, not the cutoff, is the guard |
| A replay **waits** for a fold in flight, and its delete then sees it | `TestInterleave_Replay_WaitsForAFoldInFlight` | the replay's `UPDATE … process_event_lock` blocked on A's `FOR SHARE`. It deleted A's row **and** A's claim (2 / 2). The redelivery folds it once |
| A fold arriving while the lock is held is **refused**, writes nothing, waits on nothing | `TestInterleave_Replay_AFoldWhileTheLockIsHeldIsRefused`, parked before the figure delete, **between the two deletes**, and inside the seek | `errFoldLocked` in 1–2 ms at all 3 points, in the range and outside it. No row, no claim |
| A replay racing live deliveries counts every accept **once** | `TestRace_Replay_BesideLiveFoldsCountsEveryAcceptOnce`: 1 replay + 8 staggered deliveries × 10, then Pub/Sub's retry and the seek | every row exact. 15 deliveries landed and 65 were refused by the lock, out of 80 |
| Two accepts naming **one link** keep its earliest and latest accept | `TestRace_Link_AcceptsNamingOneLinkKeepTheEarliestAndLatest`: 8-way × 20, each on its own day (the link the only shared row), from no link and from an existing one | one row, first = the earliest, last = the latest with its restock, every round |
| …because the second **waits** on the link, then keeps the later | `TestInterleave_Link_SecondAcceptWaitsOnTheLinkThenKeepsTheLater` (new link / existing link) | B blocked on `INSERT INTO supplier_channel_products`, released on A's commit; GREATEST/LEAST hold |
| The same accept delivered at once **links once** | `TestRace_Link_SameAcceptEightTimesLinksOnce`: 8-way × 20, 3 links | 3 links, 1 claim, all ACKed — the claim gates the link |
| Opposite line orders over the same links **never deadlock** | `TestRace_Link_OppositeLineOrdersNeverDeadlock`: 2-way × 30, 4 links reversed | 0 deadlocks. Mutation: `linksOf` unsorted → **8 / 30** rounds 40P01 |
| A re-fold claiming a lost accept beside a live fold of the same link **waits on the report, not the link** | `TestInterleave_Link_ARefoldWaitsOnTheReportBeforeTouchingALink` | R blocked on `LOCK TABLE supplier_product_daily_reports`; both accepts counted once, the link keeps the later. Mutation: links written before the table lock → R waits on the link row instead (the fold-holds-report / re-fold-holds-link cycle) — the test fails |
| A day re-fold racing the folds counts every event **once**, both reports | `TestRace_DayRefold_Restock_AFoldRacingItCountsEveryAcceptOnce`, `TestRace_DayRefold_Sale_AFoldRacingItCountsEveryOrderOnce`: 2 re-folds + 2 in-flight folds + 2 lost redeliveries × 10 | every round exact, one claim (or placed_day) per event, 0 deadlocks |
| …because a fold in the re-fold's gap **waits** for its replace | `TestInterleave_DayRefold_AFoldInTheGapWaitsForTheReplace` (restock, sale): the re-fold parked after counting the claims, before reading the stored rows; an in-flight fold runs | the fold blocks on the table lock and adds its unit after the replace (2 of 2). With the `LOCK TABLE` line removed it commits inside the gap — the test fails |
| A restock re-fold TEST's transaction beside another package's test folding a live accept **never deadlocks** (backlog #237) | `TestInterleave_DayRefold_ATestsTransactionBesideAnotherPackagesFoldNeverDeadlocks` (`day_refold_deadlock_race_test.go`, raceaudit): A = the test's one `san_testdb.DB` transaction (its fold, then its re-fold), B = a second transaction folding an accept of another supplier, day and product, parked before its `figures_live_since` upsert — both arrival orders | A waits on B's table lock or B waits on A's, never both; A's re-fold counts 2, claims 1. 5 × 2 orders green. BEFORE `restockRefoldDB` (and its mutation, the first `LOCK TABLE` removed): **every** run 40P01 on A's `LOCK TABLE` — the full run's error line |
| A REPLAY test's transaction beside another package's test folding a live accept **never deadlocks** (backlog #293) | `TestInterleave_ReplayCompute_ATestsTransactionBesideAnotherPackagesFoldNeverDeadlocks` (`analytic_replay_compute_deadlock_race_test.go`, raceaudit): A = the test's one `san_testdb.DB` transaction opened as `replayDB` opens it (two folds, then `AnalyticReplayCompute`), B = a second transaction folding an accept of another team, supplier and product — B already parked before its `figures_live_since` upsert when A opens, or B coming once A has folded | B waits at its lock check on A's lock row, or A waits on B's `FOR SHARE` holding nothing; A's replay deletes its day, B's fold ACKs. 20 × 2 orders green (also 5 × 2 under `-race`). Mutation, `lockReplayRow` a no-op (the old order): **6 / 6** runs 40P01 — B's fold losing when it came second (the gate's push 500), A's replay when B went first |
| The warehouse backfill TEST's transaction beside another package's test folding a live accept **never deadlocks** (backlog #354) | `TestInterleave_WarehouseBackfill_ATestsTransactionBesideAnotherPackagesFoldNeverDeadlocks` (`analytic_warehouse_deadlock_race_test.go`, raceaudit): A = `TestWarehouseBackfill_RefilesEveryFigureAndKeepsEveryTotal`'s one transaction opened as `warehouseBackfillDB` opens it (a live accept at a warehouse, then the backfill's re-fold of its day), B = a second transaction folding an accept of another team, supplier, product and day, parked before its `figures_live_since` upsert — both arrival orders | B waits on A's table lock, or A waits on B's report holding nothing; A's re-fold counts the folded accept. 5 × 2 orders green, 10 × 2 under `-race` (beside #237's and #293's interleaves, 10 × 2 each). Mutation, `lockWarehouseBackfill` a no-op (the old order): **6 / 6** runs 40P01 on A's `LOCK TABLE` |
| Accepts at **two warehouses** on one supplier day never deadlock and file each under its own | `TestRace_Warehouse_AcceptsAtTwoWarehousesOneDayNeverDeadlock`: 4-way × 20 — two accepts per warehouse, the same 4 products in opposite line orders (00006) | 0 deadlocks; one row per product per warehouse, each exact, every round |
| A replay **waits** for a SALES fold in flight, and its delete then sees it | `TestInterleave_ReplaySales_WaitsForASaleFoldInFlight` (2026-11-21) | the replay's `UPDATE … process_event_lock` blocked ≈ 420 ms on the sales fold's `FOR SHARE`; it deleted the fold's day row AND its claim; the redelivery folds it once. Mutation: the fold's lock read dropped → the replay does not wait — red |
| A sales fold arriving while the lock is held is **refused**, writes nothing, waits on nothing | `TestInterleave_ReplaySales_ASaleFoldWhileTheLockIsHeldIsRefused`, parked before the sale rows' delete, before the claims' delete, before a cancel is forgotten, and inside the seek | `errFoldLocked` in ≈ 1 ms at all 4 points — a placement in the range, one before it, a cancel; no claim. After the retries and the seek every day exact. Mutation (lock read dropped): red at all 4 |
| A replay racing live sales counts every order **once** | `TestRace_ReplaySales_BesideLiveSalesCountsEveryOrderOnce`: 1 replay + the unfolded half of 9 placements and 4 cancels, staggered 2 ms × 10 rounds, then Pub/Sub's retry and the seek | every day exact every round, ×5 runs; per run 19–25 deliveries landed, 35–41 refused by the lock, of 60 |
| Sales from **two warehouses** on one day both land, each under its take's warehouse | `TestRace_Warehouse_SalesFromTwoWarehousesOneDay`: 8 placements at once, alternating warehouses, half with their take's parts reversed | each (supplier, product, team, warehouse) row exact, 0 deadlocks |
| `SalePartWarehouses` beside a **live cancel** of the same order: the cancel takes back exactly what the placement added, wherever filed | `TestRace_Warehouse_BackfillBesideALiveCancel`: the filing and the cancel at once × 10 — both orders hit (3 / 7) — then the day re-fold | the order's row lock serialises them; after the re-folds each day is exact under the take's warehouse (+3 on the order's day, −3 on the cancel's), none under 0, every round |

## The replay and the fold: why the lock is load-bearing

The replay's two `DELETE`s are **two statements**, and so take two snapshots. A fold committing between them would
keep its figures (missed by the first) but lose its claim (caught by the second), and the seek would count it
**twice**. `process_event_lock` makes that interleaving impossible. A fold already past its check holds `FOR SHARE`
until it commits, so the flip waits for it. A fold arriving after the flip reads `true` and refuses.

```mermaid
sequenceDiagram
    participant F as fold in flight
    participant DB as postgres
    participant R as AnalyticReplayCompute
    participant G as fold arriving later

    F->>DB: process_event_lock FOR SHARE — reads false
    F->>DB: claim, figure upserts
    R->>DB: UPDATE process_event_lock false to true — WAITS on F
    F->>DB: COMMIT
    DB-->>R: flipped, committed on its own
    R->>DB: BEGIN, DELETE figures, DELETE claims, both day >= start, COMMIT
    G->>DB: process_event_lock FOR SHARE — reads true
    DB-->>G: errFoldLocked, 500, Pub/Sub retries later
    R->>R: seek, no transaction open
    R->>DB: UPDATE process_event_lock true to false
```

**Penjualan, since 2026-11-21.** The replay's sale statements are four (the day rows, the parts, the claims, the
forgotten cancels), each its own snapshot. A sales fold running inside them could leave its day rows and its claim out
of step — a placement folding onto a cancel-first claim writes day rows the rows' delete never saw, while the claims'
delete waits for it and then deletes its claim, so the seek counts it twice. The sales fold's `FOR SHARE` read makes
that interleaving impossible, exactly as above.

## SupplierChannelUpdate vs SupplierDelete: no lock, and none needed

The edit's scope check is a **subquery** on `suppliers`, so it never locks the supplier. Three timings, all forced
by Interleave:

| The supplier delete is… | The store edit… | Equivalent serial order |
| --- | --- | --- |
| committed before the edit's `UPDATE` | matches nothing → **NotFound** | delete, then edit |
| in flight (uncommitted) | **does not wait**, and reads the last committed supplier (live), so it lands | edit, then delete |
| committed between the edit's `UPDATE` and its re-read | re-read is NotFound, and the error **rolls the `UPDATE` back** | delete, then edit |

Every outcome is a serial order, and the caller is never told OK about an edit that did not stick. An edit that lands
on a store whose supplier is deleted a moment later is hidden with that supplier, like every other store of it. So it
is **safe**, and locking the supplier `FOR SHARE` here would buy nothing.

## A test's transaction: the full run's deadlock (backlog #237, 2026-12-02)

`go test ./...` runs every package at once on one database, and a `san_testdb.DB` test is ONE transaction held to its
end. A restock re-fold test that folds first and then re-folds holds a fold's rows while it asks for the re-fold's
table lock — an order no production transaction has. Beside another package's test folding a live accept
(`backend/cmd/app_development` restock acceptance through the push route, `tools/san`'s warehouse backfill through
`FoldHandler`) it closes a cycle on the one row every live accept writes:

| | holds | then waits on |
| --- | --- | --- |
| A — `TestDayRefold_Restock_ALostCorrectionIsRebuiltAndClaimed` (`analytic_fold_correction_test.go:84` fold, `:88` re-fold) | its fold's report upsert (`analytic_fold.go:376`, ROW EXCLUSIVE) and `figures_live_since` (`analytic_fold.go:314`), to the test's end; its re-fold's claim (`day_refold.go:250`) | `LOCK TABLE supplier_product_daily_reports IN SHARE ROW EXCLUSIVE MODE` (`day_refold.go:279`) — conflicts with B's ROW EXCLUSIVE |
| B — another package's test, a live accept's fold | its report upsert (`analytic_fold.go:376`, ROW EXCLUSIVE), to its test's end | `figures_live_since` (`analytic_fold.go:314`) — A's row |

**Production cannot reach it:** each fold is its own transaction and commits before any re-fold starts, and a re-fold
never writes `figures_live_since` — its own order (lock check → claims → table lock → links → rows) stays the fold's.
**The fix is in the tests:** every restock re-fold test opens its transaction through `restockRefoldDB`
(`day_refold_test.go`), whose FIRST statement is that table lock (`lockRestockReport`), taken holding nothing; after it
no other transaction writes the report, so the test only ever waits. Measured beside `TestRestockAcceptance` × 8 on one
database: lock removed, 16 of 2 000 runs of the test above 40P01 and 32 of app_development's push folds 40P01; with it,
0 of 2 000 and 0.

## A replay test's transaction: the full run's deadlock (backlog #293, 2026-12-07)

The same shape with the REPLAY's lock: the gate's go step red on `backend/cmd/app_development`
`TestWarehouseTransferAcceptance_4` / `_8` — `push restock-accepted:… to supplier-fold = 500 … deadlock detected
(SQLSTATE 40P01)`. A replay test that folds first and then replays (or sets / ages the lock by hand) holds a fold's
`figures_live_since` while it asks for `process_event_lock` exclusively — an order no production transaction has.
Beside another package's test folding a live accept through the push route, it closes a cycle on the two metadata
rows:

| | holds | then waits on |
| --- | --- | --- |
| A — `analytic_replay_compute_test.go`'s replay tests (`TestAnalyticReplayCompute_DeletesFromTheDaySeeksAndUnlocks`, `…ClearsPenjualan…`, `…ACancelFirst…` through `AnalyticReplayCompute`; `…RefusesWhatItCannotRebuild` through `setEventLock`, `…TakesOverADeadReplaysLock` through `leaveDeadLock`) | its folds' `process_event_lock` FOR SHARE (`analytic_fold.go:270`) and `figures_live_since` (`analytic_fold.go:314`), to the test's end | `process_event_lock` FOR UPDATE (`event_lock.go:104`, the replay's take) or the `UPDATE` of that row (`analytic_helpers_test.go:169`, `:196`) — conflicts with B's FOR SHARE |
| B — another package's test, a live accept's fold (the warehouse-transfer and restock acceptance's push) | its `process_event_lock` FOR SHARE (`analytic_fold.go:270`) and its rows, to its test's end | `figures_live_since` (`analytic_fold.go:314`) — A's row |
| A′ — `tools/san`'s `TestBackfillSupplierWarehouses_RefilesAndKeepsEveryTotal` (#237's shape, outside supplier_v1: its folds through `FoldHandler`, then `BackfillSupplierWarehouses` re-folds their days) | its folds' report upserts and `figures_live_since` (`analytic_fold.go:314`), to the test's end | `LOCK TABLE supplier_product_daily_reports IN SHARE ROW EXCLUSIVE MODE` (`day_refold.go:279`) — conflicts with B's ROW EXCLUSIVE |

**Production cannot reach it:** the replay takes its lock in its OWN transaction (`takeEventLock`), never inside a
fold's, so every production transaction takes `process_event_lock` before `figures_live_since` — the fold's order, and
the replay's take touches nothing else. Nothing in inventory is in the cycle: B's earlier inventory rows are its own
team's, and A touches only supplier tables.
**The fix is in the tests:** every replay test opens its transaction through `replayDB`
(`analytic_replay_compute_test.go`), whose FIRST statement locks `process_event_lock` FOR UPDATE (`lockReplayRow`) —
the strongest lock the test will take on it, taken holding nothing. From then on every other package's fold waits at
its lock check, holding nothing of the test's, and the test only ever waits. One order in every transaction:
`process_event_lock` (at the strength the transaction will need) → the report → `figures_live_since`.
A′ opens through `warehouseBackfillDB` (`tools/san/supplier_warehouses_test.go`): `process_event_lock` FOR SHARE, then
the report's table lock, before anything — the lock row FIRST, so it never holds the table while a replay test holds the
lock row (with the table alone first, A′'s fold would wait on `replayDB`'s FOR UPDATE while that test's fold waits on
A′'s table). `restockRefoldDB` still takes the table first: the only transactions taking `process_event_lock`
exclusively are this package's own tests, which never run beside it.
Measured — `TestAnalyticReplayCompute` `-count=400` beside `TestWarehouseTransferAcceptance` `-count=3`, two `go test`
processes on one database: the old order (`lockReplayRow` made a no-op) 28 of 54 transfer subtests 40P01 on the supplier-fold push
and 9 of 2 400 replay tests 40P01 (`set lock`, `replay … cannot read process_event_lock`); with `replayDB`, 0 of 54 and
0 of 2 400. A′ (`-count=2500`) beside `TestRestockAcceptance|TestWarehouseTransferAcceptance` `-count=2`: plain
`san_testdb.DB` 58 of 164 acceptance subtests 40P01 on the push (and 11 of 164 in a second run) and 2–3 of 2 500 A′ runs
40P01 on `lock the report`; with `warehouseBackfillDB`, 0 of 164 and 0 of 2 500. The two openers beside each other and
`restockRefoldDB` (supplier_v1's replay and re-fold tests `-count=300`, A′ `-count=400`): 0. Two whole `go test ./...`
runs: the first, with only `replayDB` in, red on `TestRestockAcceptance_46`'s push (A′, found then); the second, with
both, 53 packages ok.

## The warehouse backfill test, and the tests' made-up event ids: the full run's deadlock (backlog #354, 2026-12-10)

The gate's go step went red again on `backend/cmd/app_development` `TestWarehouseTransferAcceptance_4` (the full run
2026-12-10 16:36, `ROLE_SELLING_CS`: `push restock-accepted:759 to supplier-fold = 500 … deadlock detected (SQLSTATE
40P01)`) — #293's error line, after #293's fix. Two more partners, both in supplier_v1's tests:

| | holds | then waits on |
| --- | --- | --- |
| A — `TestWarehouseBackfill_RefilesEveryFigureAndKeepsEveryTotal` (`analytic_warehouse_test.go`: its live folds, then `warehouseBackfill` → `DayRefold`) — #237's shape in the one re-fold test neither #237 nor #293 opened lock-first; A′ above is its `tools/san` twin | its folds' report upserts (`analytic_fold.go:376`, ROW EXCLUSIVE) and `figures_live_since` (`analytic_fold.go:314`), to the test's end | `LOCK TABLE supplier_product_daily_reports IN SHARE ROW EXCLUSIVE MODE` (`day_refold.go:279`) — conflicts with B's ROW EXCLUSIVE |
| A″ — any supplier_v1 test folding a second accept whose MADE-UP event id equals B's real one (the export test's 210 accepts `restock-accepted:101`…`310`, and single ids 1–10, 701–801, 9001…) | an earlier fold's `figures_live_since` (`analytic_fold.go:314`), to the test's end | its claim `INSERT … supplier_event_logs` (`analytic_fold.go:282`) — B's uncommitted claim of the same id |
| B — another package's test, a live accept's fold (the warehouse-transfer and restock acceptance's push; `tools/san`'s re-fold tests claim the same way) | its claim of `restock-accepted:<the restock's sequence id>` and its report upsert, to its test's end | `figures_live_since` (`analytic_fold.go:314`) — A's or A″'s row |

A″ needs a FRESH database, and the full run's go step always has one (`tools/san/test_full.go` drops
`warehouse_test_go` first): every sequence counts up from 1 while the packages run, through the ids supplier_v1's
tests invent. Both seen, not inferred: a lock watcher (`pg_stat_activity` with `pg_blocking_pids`, every 0.25 s) beside
the loops below caught A (B waiting on `INSERT INTO supplier_service_metadata … LEAST(…)` blocked by A, A waiting on
`LOCK TABLE supplier_product_daily_reports` blocked by B) and, on a fresh database, A″ (B waiting on the same
`figures_live_since` upsert, A″ waiting on `INSERT INTO supplier_event_logs` blocked by B). The gate's own red was A:
its claim `restock-accepted:759` matches no id supplier_v1 invents.
**Production cannot reach either** (as #237): each fold commits on its own before any re-fold starts, a re-fold never
writes `figures_live_since`, and a claim id is the event's own. An app lock-order bug it is not — no production code
changed.
**The fixes are in the tests:** A opens through supplier_v1's `warehouseBackfillDB` (`analytic_warehouse_test.go`) —
`process_event_lock` FOR SHARE, then the report's table lock, before anything, the statements `tools/san`'s opener
takes. A″: the helpers that invent events (`accept`, `lineAccept`, `corrected`) lift the event id — the claim's key —
by `testEventIDBase` (9 354 000 000 000, `analytic_helpers_test.go`), out of any sequence's reach in a run; the restock
id itself (the link's last restock, the aggregate) stays as each test names it.
Measured — compiled test binaries on databases of the card's own, three loops at once:
`TestWarehouseTransferAcceptance_(4|8)_` `-count=5` per run, supplier_v1's whole package, `tools/san`'s
`Supplier|ReportRefold` tests:

| database, code | transfer subtests 40P01 | supplier_v1 runs red | `tools/san` runs red |
| --- | --- | --- | --- |
| nearly fresh, before both | 26 of 1 110 (24 of 37 runs) | 1 of 29 | 1 of 126 |
| warm, supplier_v1 alone beside, before | 9 of 420 | 0 of 11 | — |
| the transfer tests alone | 0 of 390 | — | — |
| warm, A fixed | 0 of 1 620 | 0 of 43 | 0 of 188 |
| fresh, A fixed only | 3 of 1 200 (claims 160, 162, 169), all in the first 30 s | 1 of 31 (the export test, claim 248) | 2 of 141 (`lock the report`) |
| fresh, both fixed | 0 of 2 040 | 0 of 53 | 0 of 239 |

And wider, on a fresh database with both fixes: every restock, warehouse-transfer and inventory-order acceptance test of app_development (55 tests, the order ones pushing Penjualan's sales fold) `-count=1` per run, 23 runs, beside supplier_v1 (65 runs) and `tools/san` (264 runs): 0 red, no 40P01 — the sales fold's hand-written order ids in supplier_v1 (11, 12, …) met no cycle there.
**Every re-fold or replay TEST opens through its opener** — `restockRefoldDB`, `replayDB`, `warehouseBackfillDB`
(supplier_v1 and `tools/san`) — and **an event a supplier_v1 test invents takes its id from `eventRef`**: a new test
that folds live and then re-folds, replays or sets the lock in one `san_testdb.DB` transaction, or folds an event under
a small hand-written id, re-opens these cycles with every other package's live fold.

## Observed, not a finding

- **A store's `created_at` can be later than its supplier's `deleted_at`, even though the store committed first.**
  `SupplierDelete` stamps `NOW()`, which is its transaction's **start**, taken before it waited on a create's
  `FOR SHARE`. The store's `created_at` is stamped at its `INSERT`. Seen in the Interleave: created 20.166 s, supplier
  deleted 19.807 s. In production the gap is the create's own sub-millisecond lock-to-insert time. Nothing reads the
  two together today.
- **A supplier under a stream of store creates can be slow to delete.** New `FOR SHARE` lockers can join while a
  delete waits. In the 7-creates-vs-1-delete race, 204 creates landed before the delete and only 6 after. That is not
  a correctness issue, and one supplier never gets a burst of store creates.
- **Every live fold briefly serialises on `figures_live_since`.** Its upsert locks the row even when the `WHERE`
  leaves it alone. This shows up in every figures Interleave: the holder's last statement is that upsert. It comes
  after the fold's lines, so it creates no cycle, and accepts arrive far slower than one commit.
- **A refusal spends a delivery attempt.** `errFoldLocked` is a 500, and the subscription dead-letters after 5 attempts
  (backoff 10 s to 600 s, from `event_source/setup.go`). A replay holds the lock for a delete and a seek, which is
  seconds. **A developer's manual switch held for minutes** dead-letters what arrives meanwhile. The seek's first
  redeliveries can also meet the lock before it is released, which costs one attempt each and is recovered by the
  retry.

## Not proved

- `SupplierCreate`'s question to team_service is answered and then acted on without a lock (a team turning
  non-selling in between). Read, not raced: a team's type is not changed by any RPC.
- A cross-service cycle: no handler here calls out while holding a lock, so none can exist today.
- Inventory asking `SupplierByIds` from inside its own locked transaction:
  [RestockRequestUpdate.md](../../inventory_service/concurrency/RestockRequestUpdate.md) — ✅ fixed 2026-10-07: inventory asks before its transaction.
- `AnalyticMaintenanceRun` against a fold or a replay. Read, not raced. It prunes claims received more than 45 days
  ago, while a fold inserts today's, and the replay deletes claims for days inside the broker's 31-day retention. The
  row sets cannot overlap unless an accept's day is more than 14 days after its receipt.
- `SalePartWarehouses` (`san supplier backfill-warehouses`) beside a replay. It takes no `process_event_lock`; read, not
  raced: a filing that finds its order's claim deleted re-creates it empty (`claimSaleOrder`) and files nothing, and the
  redelivered placement then folds it as new. An operator's one-off over pre-00006 parts.
- The replay's flip under a **continuous** stream of folds. New `FOR SHARE` lockers can join ahead of a waiting
  `UPDATE` (see the supplier delete above), so a replay could wait. Not measured.
- A replay's redelivery burst, N folds of one supplier and day at once. With the lines in product order they queue
  rather than deadlock; the burst itself was not raced — there is no broker in the test.

| History | |
| --- | --- |
| 2026-10-07 | first matrix: `suppliers → supplier_channels`, one `FOR SHARE`, 0 deadlocks in 200 sweep rounds |
| 2026-10-07 | the figures: fold, backfill and replay added. One 🔴: the line order ([FoldHandler.md](FoldHandler.md)), 40P01 in 72 of 90 crossed rounds. Data intact. The replay's lock is proved |
| 2026-10-07 | ✅ the line order fixed — product order; the deadlock tests pass, `-count=5` |
| 2026-11-14 | the restock links (00005): the fold's link upsert, the re-fold's links (after its table lock), `LinkBackfill`; the fold credits each line's supplier. SAFE — 5 new race/interleave tests, two mutation-checked; the whole `-tags raceaudit` suite green. `TestInterleave_Fold_LiveSinceSecondWaitsThenJudgesTheCommittedValue` now uses two products, so the link is not a second contention point |
| 2026-11-21 | Penjualan replayed (backlog #113): the replay's delete transaction clears the sales tables, the broker seeks the order placed / cancelled subscriptions, the sales fold and the Penjualan re-fold read `process_event_lock` FOR SHARE. SAFE — 3 new race/interleave tests (`analytic_replay_compute_sales_race_test.go`), mutation-checked (the lock read dropped → all red) |
| 2026-12-02 | backlog #237 — the full run's 40P01 in `TestDayRefold_Restock_ALostCorrectionIsRebuiltAndClaimed`: a TEST-only cycle (the test's one transaction holds a fold's rows before the re-fold's table lock) with another package's live fold on `figures_live_since`. Production order unchanged; the restock re-fold tests take the table lock first (`restockRefoldDB`). Proved by `TestInterleave_DayRefold_ATestsTransactionBesideAnotherPackagesFoldNeverDeadlocks`, mutation-checked |
| 2026-12-07 | backlog #293 — the full run's 40P01 on app_development's supplier-fold push (`TestWarehouseTransferAcceptance_4` / `_8`): a TEST-only cycle — the replay tests' one transaction holds a fold's `figures_live_since` before the replay's `process_event_lock` FOR UPDATE / UPDATE — with another package's live fold holding `process_event_lock` FOR SHARE while it waits on `figures_live_since`. Production order unchanged; the replay tests take the lock row first (`replayDB`). Proved by `TestInterleave_ReplayCompute_ATestsTransactionBesideAnotherPackagesFoldNeverDeadlocks`, mutation-checked (6 / 6 red); side by side 28 / 54 pushes 40P01 before, 0 / 54 after. The same push's second partner, #237's shape in `tools/san` (`TestBackfillSupplierWarehouses_RefilesAndKeepsEveryTotal`), opens through `warehouseBackfillDB` (the lock row FOR SHARE, then the report's table lock): 58 / 164 pushes 40P01 before, 0 / 164 after |
| 2026-12-10 | backlog #354 — the gate's 40P01 on app_development's supplier-fold push again (`TestWarehouseTransferAcceptance_4`): two more TEST-only partners in supplier_v1 — `TestWarehouseBackfill_RefilesEveryFigureAndKeepsEveryTotal` (#237's shape, missed by #237 and #293; opens through `warehouseBackfillDB` now) and, on the full run's fresh database, the tests' made-up event ids equal to other packages' sequence-built claims (lifted by `testEventIDBase`). Production order unchanged. Proved by `TestInterleave_WarehouseBackfill_ATestsTransactionBesideAnotherPackagesFoldNeverDeadlocks`, mutation-checked (6 / 6 red); side by side on a fresh database 3 / 1 200 transfer subtests 40P01 with the opener alone, 0 / 2 040 with both |
