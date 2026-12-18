# stock_service — lock order

The service-wide matrix the `audit-sql` skill writes unconditionally. Not a finding — the reference the next write handler
is checked against.

**Verdict: the stock figures are safe; one rename pair can deadlock (below).** Only `RackMove` and `StockAdjust` are proved by a race; the restock steps are read, not raced alone.

| Handler | Locks, in order |
| --- | --- |
| `RestockCreate` | advisory `resi:<receipt>` → `stock_sku_statements` by `sku_id` |
| `RestockArrive` | advisory `stock-tx:<id>` |
| `RestockPlace` | advisory `stock-tx:<id>` → new slots (key share on their racks) → `stock_sku_statements` by `sku_id` |
| `RestockCancel` | advisory `stock-tx:<id>` → `stock_sku_statements` by `sku_id` |
| `RackMove` | `stock_sku_statements` by `sku_id`, `FOR UPDATE` → the source rack's slots of those SKUs |
| `StockAdjust` | `stock_sku_statements` by `sku_id`, `FOR UPDATE` → the rack's good slots (broken, lost) or the warehouse's open losses (found) of those SKUs |
| `RackCreate` | its name in the unique `(warehouse_id, lower(name))` index |
| `RackUpdate` | its own `stock_racks` row → the unique entry of the NEW name |

**The rule for the next handler:** whoever lowers a slot's `count` locks that SKU's statement first, in `sku_id` order, even
when the statement itself does not change. The slots then need no lock of their own.

**Known, low severity, older than this matrix:** two people renaming A → B and B → A in the same second each hold their own row
and wait for the other's name. Postgres stops one with a deadlock, and they read an internal error instead of "name already
exists". No data is harmed. **→ Recommend:** leave it until somebody meets it, then take one advisory lock per warehouse in
`RackUpdate`.

Evidence: [`rack_move_race_test.go`](../../../../backend/services/stock_service/stock_v1/rack_move_race_test.go) and
[`stock_adjust_race_test.go`](../../../../backend/services/stock_service/stock_v1/stock_adjust_race_test.go) (`raceaudit`, `-count=20`
and `-count=10`).

| proved | how |
| --- | --- |
| a shelf is never moved twice | `TestRace_RackMove_OneShelfOneWinner`: 8 callers each move the same 10 units → 1 moves, 7 are refused with 0 left, 15 units in all before and after |
| no deadlock, no unit lost | `TestRace_RackMove_OppositeDirectionsAndPlacements`: A→B and B→A naming two SKUs in opposite orders, beside four `RestockPlace` on the same racks → 12 of 12 succeed |
| the second move waits, then re-reads | `TestInterleave_RackMove_TheSecondMoveWaitsAndReReads`: B blocks on the statement until A commits, then is refused |
| units are written off once | `TestRace_StockAdjust_OneShelfOneWinner`: 8 callers break, lose or move the same 10 units → 1 wins, 7 are refused |
| a loss closes once | `TestRace_StockAdjust_OneLossClosesOnce`: 4 people each find the same 3 lost units → lost 0, never below |
| no deadlock across the steps | `TestRace_StockAdjust_OppositeOrdersMovesAndPlacements`: broken, lost, found, moves and placements, the SKUs in opposite orders → 15 of 15 succeed, every statement equals its slots |

| History | |
| --- | --- |
| 2026-12-15 | first matrix — `RackMove` built and raced: safe |
| 2026-12-18 | `StockAdjust` built and raced: safe; `bumpStatements` writes all SKUs in one statement, still in `sku_id` order |
