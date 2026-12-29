# Decisions — `inventory/context.md`

What the owner settled, recorded before it is acted on. **Append-only** — a decision that is later
reversed is renamed and its references grepped (RULE 12), never quietly edited away.

| decision | what it decided |
| --- | --- |
| [stock-merges-into-inventory](#stock-merges-into-inventory) | there is no separate stock context — its rules live in `inventory/context.md` |
| [every-stock-change-belongs-to-a-transaction](#every-stock-change-belongs-to-a-transaction) | one `inventory_transactions` row per operation; both ledgers' log rows point at it — 🔄 its *no items table* is reversed by [a-transaction-lists-its-items](./transaction_decision.md#a-transaction-lists-its-items) |
| [one-mutation-per-operation](#one-mutation-per-operation) | a mutation is one operation — `PostOrder`, `PostRestock` — and it writes the transaction row and both ledgers; no RPC writes a ledger directly |
| [an-order-takes-from-the-lowest-shelf-first](#an-order-takes-from-the-lowest-shelf-first) | `PostOrder` lowers the product's shelf holding the fewest units first; the batch side stays FIFO |
| [batch-logs-carry-price-unit-after](#batch-logs-carry-price-unit-after) | `batch_logs` gains `price_unit_after`; `batch_price_logs` is kept beside it, and a mint or a revaluation writes both |
| [one-shelf-row-per-product-per-placement](#one-shelf-row-per-product-per-placement) | `product_placements` is unique on (`product_id`, `placement_id`); a placement's code is unique among the warehouse's undeleted placements |
| [superseded-a-placement-deletes-only-when-nothing-waits-on-it](#superseded-a-placement-deletes-only-when-nothing-waits-on-it) | ⛔ reversed — a placement deletes at 0 stock; staff and admin talk it over first ([a-placement-deletes-at-zero-stock](./placement_decision.md#a-placement-deletes-at-zero-stock)) |
| [the-owning-team-revalues-with-a-reason](#the-owning-team-revalues-with-a-reason) | only the owning team's Owner or Admin changes a batch's price, with a reason, and the warehouse sees it |
| [batches-lock-before-shelves-by-id](#batches-lock-before-shelves-by-id) | every mutation locks batches first, then shelves, each in id order — and locks a product's shelves before choosing among them by stock |
| [the-layer-under-a-mutation-is-a-ledger](#the-layer-under-a-mutation-is-a-ledger) | the per-ledger functions are a *Placement Ledger* and a *Batch Ledger*; only a mutation calls them |
| [a-wrong-rack-pick-waits-for-the-count](#a-wrong-rack-pick-waits-for-the-count) | the picker does not confirm the rack; a pick from another rack is corrected by the next stock opname |
| [a-broken-unit-is-thrown-away](#a-broken-unit-is-thrown-away) | a broken unit is taken off its rack and thrown away — no rack holds it, nobody gets it back; the warehouse pays the team for it |
| [the-two-inventory-designs-live-on-separate-branches](#the-two-inventory-designs-live-on-separate-branches) | this folder is Heri's inventory design; Toni's lives on branch `thoni`, where this folder is ignored — the two are kept apart, not compared on one page |
| [return-is-unplanned](#return-is-unplanned) | inventory designs nothing for a return yet; what depends on one is parked, not answered |
| [each-flow-draws-its-own-receiving](#each-flow-draws-its-own-receiving) | context.md no longer draws receiving; restock.md draws a restock's, return.md will draw a return's |
| [both-ledgers-count-the-same-units](#both-ledgers-count-the-same-units) | per transaction and product, the batch change equals the placement change; no batch goes below zero | chat, 2026-10-15 — answers Q14a, as recommended |
| [a-batch-keeps-its-supplier](#a-batch-keeps-its-supplier) | `batches.supplier_id` beside `supplier_channel_id`, both optional, copied from the restock line at accept | chat, 2026-10-15 — answers Q14h, as recommended |
| [an-emptying-take-takes-all-the-value](#an-emptying-take-takes-all-the-value) | a take of *n* removes `value × n ÷ units left`, and the take that empties a batch removes all its remaining value — an emptied batch is exactly Rp 0 |
| [a-late-cost-is-an-expense-not-a-revaluation](#a-late-cost-is-an-expense-not-a-revaluation) | a cost that arrives after a restock is accepted is the selling team's `expense` (or a `transfer` to the warehouse) in the financial account — inventory does nothing; a revaluation is only a typo or a markdown |
| [inventory-owns-the-restock-end-to-end](#inventory-owns-the-restock-end-to-end) | a restock is inventory's from the selling team's create to the warehouse's accept; the supplier and the money stay outside, reached by id and by events |
| [inventory-stops-at-five-lines](#inventory-stops-at-five-lines) | inventory does not own suppliers, money, an order's status, the product, or event delivery — each named with its owner beside §Responsbility |
| [a-transfer-links-its-products-to-the-receiver](#a-transfer-links-its-products-to-the-receiver) | a transfer's create upserts its products into `warehouse_products` for the receiving warehouse, as a restock's create does |
| [expiry-is-a-report](#expiry-is-a-report) | `expired_at` drives a report of what expires soon and where; the take keeps oldest batch first, and a rack does not track batches |
| [order-returns-calls-are-return-mds-brief](#order-returns-calls-are-return-mds-brief) | only inventory's half of a return is unplanned; order_return.md stands, and its three calls into inventory are return.md's brief |
| [superseded-the-stock-screen-lists-what-the-warehouse-has-held](#superseded-the-stock-screen-lists-what-the-warehouse-has-held) | ⛔ reversed — see [a-warehouses-product-list-is-its-links](#a-warehouses-product-list-is-its-links) · Inventories ▸ Stock lists every product with a batch in this warehouse — any team's, at 0 or not — with its owner and on-hand, searchable by name or SKU |
| [superseded-stock-opens-a-warehouses-inventories](#superseded-stock-opens-a-warehouses-inventories) | ⛔ WITHDRAWN the same night — **Stock** was to be the first item of a warehouse's Inventories group, before Restock, for its Owner, Admin and Staff |
| [a-warehouses-products-is-what-it-holds](#a-warehouses-products-is-what-it-holds) | ⛔ point *lists* reversed 2026-12-29 by [a-warehouses-product-list-is-its-links](#a-warehouses-product-list-is-its-links) · a warehouse's **Products** menu IS the list of what it holds — the Stock screen's list, a row opening the warehouse product page; no separate Stock item, the old address forwards there |
| [warehouse-product-list-is-deleted](#warehouse-product-list-is-deleted) | the unused WarehouseProductList RPC is deleted | owner, as recommended | — |
| [the-correct-price-prototype-is-accepted](#the-correct-price-prototype-is-accepted) | Koreksi Harga sits on the product page's Batch rows; the warehouse sees it in the batch history | owner, as recommended | — |
| [a-corrected-price-is-above-zero](#a-corrected-price-is-above-zero) | a batch's price may be corrected only to more than Rp 0 | owner | — |
| [the-warehouse-link-names-its-owner-team](#the-warehouse-link-names-its-owner-team) | `warehouse_products` gets `owner_team_id` — the product's owner, written by every upsert |
| [the-warehouse-types-the-expiry-at-the-accept](#the-warehouse-types-the-expiry-at-the-accept) | a batch's expiry is typed by the receiving warehouse at the restock accept — optional, one date per product line, the soonest printed date |
| [the-expiry-report-is-the-batch-list](#the-expiry-report-is-the-batch-list) | the expiry report is the warehouse Batch list's Kedaluwarsa ≤ 30 hari, its rows naming the product's racks; the owning team reads expiry on its product page — no new screen |
| [a-restocks-broken-units-are-just-broken-for-now](#a-restocks-broken-units-are-just-broken-for-now) | a restock's broken units are recorded as broken only — no rack, no placement, no tracking (for now); the screens' rack choice is withdrawn |
| [a-warehouses-product-list-is-its-links](#a-warehouses-product-list-is-its-links) | a warehouse's Produk list reads `warehouse_products` — every product linked there, at 0 too; nothing unlinks by itself; the picker stays on batches — REPLACES the 2026-11-03 batch read |
| ~~[superseded-a-price-may-be-corrected-to-zero](#superseded-a-price-may-be-corrected-to-zero)~~ ⛔ withdrawn | a batch's price may be corrected down to Rp 0, never below | owner, as recommended | — |

---

## stock-merges-into-inventory

> Asked in chat as *"Does inventory contain stock, or replace it?"* — `inventory/context.md` said only
> *"managing stock"*, while `stock/context.md` held the loss rules and the receiving flow. **Owner (2026-09-14):
> merge stock context to inventory context.**

**The verdict.** `stock` is no longer a big context. `business/stock/context.md` is **deleted**; its two
sections — §Stock loss and §How Warehouse Team Member Accept Stock / Return That Arrived — are appended
**verbatim** to [inventory/context.md](./context.md). The open questions moved with them to
[context_clarify.md](./context_clarify.md).

```mermaid
flowchart LR
  subgraph before["before"]
    s["stock/context.md — loss, receiving"]
    i0["inventory/context.md — managing stock"]
  end
  subgraph after["after"]
    i["inventory/context.md — responsibility, loss, receiving"]
  end
  s --> i
  i0 --> i
```

**Spec — what moved.**

| from | to |
| --- | --- |
| `business/stock/context.md` | appended to `business/inventory/context.md` |
| `business/stock/context_clarify.md` | `business/inventory/context_clarify.md` (history kept) |
| every link to either | repointed — clarify files, `biggest_question.md`, `development_state/toni.md`, the business-analyst agent, and the link target in `business_level.md` §Other Context Related |

**Not moved:** [technical/stock/design.md](../../technical/stock/design.md). The owner's instruction named
the business context; lining up the technical tree is asked in
[Question 10](./context_clarify.md#question).

---

## every-stock-change-belongs-to-a-transaction

> Owner, in [context.md](./context.md) §General Table That Must Have *(2026-10-08)* — the section that was *"Still
> Confused"*: `inventory_transactions` *"is for record all operation that happen in inventory"*, with its columns and
> `tx_type` list; `inventory_transaction_items` is gone. Same day, [placement.md](./placement.md) gives
> `product_placement_logs` a `transaction_id` and an `actor_id`, and [restock.md](./restock.md)'s accept transaction
> *"get transaction"* before it writes anything else. It answers the core of the clarify's Q13 — 13a, 13c and 13d as
> recommended (13d's drop was my first answer, which I had argued against in chat; your design keeps the declared figures
> in each act's own record, which answers that argument). 13b only in part.

**The verdict.** Every operation that changes stock is **one transaction row**, and every row in either ledger names
it. That is what ties a batch change to the shelf change made by the same act.

```mermaid
flowchart TB
  A["an operation - a restock accept, an order, a transfer leg, an adjustment"] --> T["inventory_transactions - warehouse, team, tx_type, who"]
  T --> BL["batch_logs - transaction_id"]
  T --> PL["product_placement_logs - transaction_id, actor_id"]
  T --> B["batches - transaction_id, the one that minted it"]
  BL --> B
  PL --> P["product_placements"]
```

**The spec.**

| | |
| --- | --- |
| `inventory_transactions` | `id` · `warehouse_id` · `team_id` · `tx_type` · `create_by_user_id` · `updated_at` · `created_at` |
| `tx_type` | `order` · `restock` · `return` · `sample` · `transfer_in` · `transfer_out` · `adjustment` |
| `inventory_transaction_items` | **none** — the log rows are the lines |
| `batches.transaction_id`, `batch_logs.transaction_id` | as already in [batch.md](./batch.md) |
| `product_placement_logs` | 🆕 `transaction_id` · 🆕 `actor_id` |
| restock accept | the transaction comes **first**; the problem rows, the batch ledger and the placement ledger are written from it, in the one database transaction of [accept-is-one-transaction-then-an-event](./restock_decision.md#accept-is-one-transaction-then-an-event) |
| `restocks.transaction_id` | 🆕 the restock points at its transaction ([restock.md](./restock.md) §Table Should We Have In Restock, same day) |

**What it does NOT settle** — the open set is [context_clarify Q13](./context_clarify.md#question): a restock with a
second transaction, and how an order (in another service) names its own · whether accept *gets* one made earlier or *creates* one · the operations with no `tx_type`
(a shelf move, a revaluation, a count) · what `sample` is · how a mistake is undone · whose `team_id` a cross-team order
carries.

🔄 *(2026-10-09)* **Superseded in part.** The table moved to [transaction.md](./transaction.md), and the items row above is
reversed: [a-transaction-lists-its-items](./transaction_decision.md#a-transaction-lists-its-items). The open set moved to
[transaction_clarify.md](./transaction_clarify.md).

---

## one-mutation-per-operation

> Owner, in chat *(2026-10-08)*: *"for 1, per operation"*. The question was [context_clarify Q15a](./context_clarify.md#question)
> — *is a mutation one per ledger, or one per operation?* — raised by §How We Breakdown Complexity's
> `PlacementLedgerMutation` and [placement.md](./placement.md)'s per-ledger `PostOrder`. Answered as recommended.

**The verdict.** A mutation is **one operation in the building**, not one ledger. `PostOrder` takes stock for an order
from both ledgers at once, so *batch change = shelf change* is written once per operation, inside the mutation, and never
re-written by each RPC that calls it.

```mermaid
flowchart TB
  RPC["an RPC - opens the database transaction, writes its own rows"] --> M
  subgraph muts["mutations - one per operation"]
    M["PostRestock, PostOrder, PostReturn, PostSample, PostTransferOut, PostTransferIn, PostAdjustment"]
  end
  M -->|"1"| T["inventory_transactions row"]
  M -->|"2"| BL["batch ledger - batches, batch_logs"]
  M -->|"3"| PL["placement ledger - product_placements, product_placement_logs"]
  RPC -.->|"never directly"| BL
  RPC -.->|"never directly"| PL
```

**The spec.**

| | |
| --- | --- |
| a mutation | one per operation, named `Post<Operation>` after [placement.md](./placement.md)'s `PostOrder` — one per `tx_type` |
| what it writes | the `inventory_transactions` row, then the batch ledger, then the placement ledger, in the transaction it is handed |
| the per-ledger functions | may exist beneath it — [placement.md](./placement.md) §Placement Ledger Mutation — and are called only by a mutation |
| an RPC | opens the database transaction (§How We Breakdown Complexity), writes its own rows — a restock's status, its problem items — and calls **one** mutation. It never writes a ledger |
| another service | calls an RPC, as [order.md](./order.md) draws it |

**What it does NOT settle:** which ledger is locked first ([Q15b](./context_clarify.md#question)); what the per-ledger layer
is called, now that *mutation* means the operation ([Q15c](./context_clarify.md#question)); whether the template agrees
the caller opens the transaction ([mutation_and_ledger Q4](../../technical/ledger/mutation_and_ledger_clarify.md#question)).

---

## an-order-takes-from-the-lowest-shelf-first

> Owner, in [placement.md](./placement.md) §Placement Ledger Mutation *(2026-10-08)*: *"Post Order — stock decrease with
> priority product placement that have low stock."* It answers [context_clarify Q11a](./context_clarify.md#question) —
> *an order names a product, not a shelf: which shelf does `PostOrder` lower?* — as recommended.

**The verdict.** When an order takes a product, the shelf that holds the **fewest** of it goes first. Small remainders
empty out and free their slot, instead of a few units lingering on every rack. The batch side is a separate rule: the
oldest batch goes first ([product/context.md](../product/context.md): *"batch pricing system that use FIFO"*). A shelf
does not know its batch, so the two orders never have to agree.

```mermaid
flowchart LR
  O["order - Kaos Polos Hitam x 2"] --> M["PostOrder"]
  M -->|"placement side - fewest first"| S["Rak 3 holds 2 - Rak 1 holds 5 - Rak 3 goes first"]
  M -->|"batch side - oldest first"| B["batch 7, then batch 9"]
```

**The spec.**

| | |
| --- | --- |
| which shelves | the order's product, in the order's warehouse and team, with stock above 0 |
| the order they go in | ascending `stock_count` — the lowest first |
| the batch side | oldest batch first, independently ([one-mutation-per-operation](#one-mutation-per-operation) writes both in one call) |

**What it does NOT settle** — all in [context_clarify Q11](./context_clarify.md#question): a line bigger than the lowest
shelf, and two shelves holding the same count (11d) · whether the pick list prints the shelf, and a pick from another
shelf (11b) · a count before the pick (11c). The lock order is [Q15b](./context_clarify.md#question).

🔄 *(2026-10-13)* **Amended by [superseded-a-lock-stops-units-moving-not-sales](./opname_decision.md#superseded-a-lock-stops-units-moving-not-sales)**: the lowest shelf first, among the **unlocked**
shelves; a shelf being counted comes last.

🔄 *(2026-11-03)* **Amended again by [a-lock-stops-sales-and-cancels-too](./opname_decision.md#a-lock-stops-sales-and-cancels-too)**: a shelf being counted is never
taken from; what the unlocked shelves cannot fill refuses the order. ✅ Built 2026-11-03.

---

## batch-logs-carry-price-unit-after

> Owner, in chat *(2026-10-08)*: *"for 14e, yes, add price_unit_after"* — then, asked what happens to
> `batch_price_logs`: **keep both**. It answers [context_clarify Q14e](./context_clarify.md#question) — **in part against
> my recommendation**, which was to drop `batch_price_logs`.

**The verdict.** Every `batch_logs` row says what the batch's unit price is **after** it, so the batch's own log reads as
a complete history of count, value and price. `batch_price_logs` stays as the dedicated record of price changes.

```mermaid
flowchart LR
  MINT["a mint - restock, return, transfer in"] --> BL["batch_logs row - price_unit_after"]
  MINT --> PL["batch_price_logs row"]
  REV["a revaluation"] --> BL2["batch_logs row - change_count 0, price_unit_after"]
  REV --> PL2["batch_price_logs row - new_price_unit, delta_price_unit"]
  OTHER["any other change - an order, an adjustment"] --> BL3["batch_logs row - price_unit_after unchanged"]
```

**The spec.**

| | |
| --- | --- |
| `batch_logs.price_unit_after` | 🆕 on every row — the batch's `price_unit` once this row is applied |
| a mint | writes a `batch_logs` row (`restock`, `return`…) **and** a `batch_price_logs` row — the batch's first price |
| a revaluation | writes a `batch_logs` row (`change_count` 0) **and** a `batch_price_logs` row |
| every other change | writes `batch_logs` only; `price_unit_after` repeats the current price |
| the two rows of one change | written by the one mutation, so `batch_price_logs.new_price_unit` = that `batch_logs` row's `price_unit_after` |

⚠ [batch.md](./batch.md)'s *Restock Flow Example* still draws a mint writing `batch_price_logs` only.

## one-shelf-row-per-product-per-placement

> Owner, in chat *(2026-10-08)*: *"for 14f … the unique is (product_id+placement_id)"* — then, asked what it covers: **the
> shelf rows, and a code is reusable**. It answers the uniqueness half of [context_clarify Q14f](./context_clarify.md#question),
> as recommended for the code.

**The verdict.** A product has **one row per shelf** — its count on Rak 3 is one number, never two rows to add up. And a
placement's code names a rack that exists: once *R1* is deleted, a new rack may be called *R1*.

```mermaid
flowchart LR
  P["Kaos Polos Hitam"] --> R3["on Rak 3 - one row, 2 units"]
  P --> R1["on Rak 1 - one row, 5 units"]
  D["R1, deleted"] -.->|"its code is free again"| N["a new rack called R1"]
```

**The spec.**

| | |
| --- | --- |
| `product_placements` | unique (`product_id`, `placement_id`) — the placement fixes the warehouse, the product fixes the team |
| `placements.code` | unique per `warehouse_id` among rows where `deleted_at` is empty |

## superseded-a-placement-deletes-only-when-nothing-waits-on-it

> ⛔ **SUPERSEDED (2026-10-16)** by [a-placement-deletes-at-zero-stock](./placement_decision.md#a-placement-deletes-at-zero-stock):
> a placement at 0 stock can be deleted, with no check for a sold unit still waiting. *Picked* moved to the order
> ([picked-lives-on-the-order-timeline](./transaction_decision.md#picked-lives-on-the-order-timeline)), and the owner chose
> people over a cross-service check: the case almost never happens, and staff and admin talk before a placement is deleted.
> Kept below as it was decided.

> Owner, in chat *(2026-10-08)*: *"fo 14f i follow your recomendation"*. It answers the delete half of
> [context_clarify Q14f](./context_clarify.md#question), as recommended.

**The verdict.** A rack is deleted only when it is **truly** empty. Reading 0 is not enough: `PostOrder` lowers a shelf
when the order is created ([an-order-takes-from-the-lowest-shelf-first](#an-order-takes-from-the-lowest-shelf-first)),
so a rack can read 0 while a unit still sits on it waiting for the picker.

```mermaid
flowchart LR
  D["delete Rak 3"] --> Z{"stock 0?"}
  Z -->|"no"| X["refused"]
  Z -->|"yes"| W{"a taken unit still waiting to be picked from it?"}
  W -->|"yes"| X
  W -->|"no"| OK["soft-deleted"]
```

**The spec.**

| | |
| --- | --- |
| allowed when | every `product_placements` row on it is at 0 **and** no take from it is still unpicked |
| the delete | soft, as §Placements says |

**What it does NOT settle:** how inventory knows a take is unpicked — the pick time asked in
[Q11c](./context_clarify.md#question).

## the-owning-team-revalues-with-a-reason

> Owner, in chat *(2026-10-08)*: *"for 14g follow your recomendation"*. It answers
> [context_clarify Q14g](./context_clarify.md#question), as recommended.

**The verdict.** A batch's price is also what the warehouse reimburses for a unit lost in its custody
([warehouse-reimburses-unit-price](../business_level_clarify.md#warehouse-reimburses-unit-price)). So changing it is
limited to the people who own the goods, it always says why, and the warehouse holding them can see it.

```mermaid
flowchart LR
  O["the owning team's Owner or Admin"] -->|"new price and a reason"| R["PostRevaluation"]
  S["anyone else, the warehouse included"] -.->|"refused"| R
  R --> L["batch_logs and batch_price_logs - description holds the reason"]
  L --> W["the warehouse holding the batch reads it in the batch's history"]
```

**The spec.**

| | |
| --- | --- |
| who | the Owner or Admin of the team that owns the batch — plus Root and the Administrator, as everywhere |
| the reason | required; written to `description` on both rows |
| the warehouse | sees every revaluation of a batch it holds, in that batch's history |

**What it does NOT settle:** what a revaluation is for, and where a late cost's sold share goes
([Q14d](./context_clarify.md#question)).

🔄 *(2026-10-16)* **Its open point is settled** — a revaluation is for a typo or a markdown; a late cost is an expense, never
a revaluation: [a-late-cost-is-an-expense-not-a-revaluation](#a-late-cost-is-an-expense-not-a-revaluation).

✅ Built 2026-11-12 — `InventoryService.BatchRevalue` (`inventory_v1/batch_revalue.go` → `inventory_mutations.PostRevaluation` → `inventory_ledgers.Revalue`): the scoped team's selling Owner or Admin, plus Root and the Administrator stamped `is_override`; another team's batch is NotFound; the reason is required (trimmed, ≤ 200) and written to the transaction, `batch_logs` and `batch_price_logs`; the warehouse reads it as **Harga dikoreksi** (`MOVEMENT_KIND_REVALUATION`) in the batch's Riwayat.

---

## batches-lock-before-shelves-by-id

> Owner, in chat *(2026-10-08)*: *"for 15b,c i follow your recomendation"*. It answers
> [context_clarify Q15b](./context_clarify.md#question), as recommended.

**The verdict.** Every mutation takes its locks in **one order**: the batch rows first, then the shelf rows, and within
each kind in ascending id. The pair working one product at the same second then queue behind each other instead of
deadlocking. Because [an-order-takes-from-the-lowest-shelf-first](#an-order-takes-from-the-lowest-shelf-first) chooses
shelves **by stock** — the very number two orders change under each other — a mutation locks all of the product's shelves
by id **first**, and chooses among them only once it holds them.

```mermaid
sequenceDiagram
  participant M as PostOrder
  participant B as batches
  participant P as product_placements
  M->>B: lock the product's batches, id ascending
  M->>P: lock the product's shelves, id ascending
  M->>M: choose shelves by stock, lowest first — the rows are already held
  M->>B: write the batch side, oldest first
  M->>P: write the shelf side
```

**The spec.**

| | |
| --- | --- |
| the order | `batches` before `product_placements`, each `ORDER BY id` |
| choosing by stock | after the lock, never before it — choosing first and locking in that order lets two orders lock the same rows in opposite orders |
| where it lives | inside the mutation ([one-mutation-per-operation](#one-mutation-per-operation)) — no RPC takes a ledger lock |
| proven by | the concurrency audit (`audit-sql`, [backend/pkgs/san_race](../../../backend/pkgs/san_race/)) on each write RPC |

## the-layer-under-a-mutation-is-a-ledger

> Owner, in chat *(2026-10-08)*: *"for 15b,c i follow your recomendation"*. It answers
> [context_clarify Q15c](./context_clarify.md#question), as recommended.

**The verdict.** *Mutation* means one operation ([one-mutation-per-operation](#one-mutation-per-operation)), as the ledger
template says. What writes a single ledger is called **the ledger**: a *Placement Ledger* and a *Batch Ledger*, each with
its own `PostOrder`, `PostRestock` and so on. The mutation `PostOrder` calls both ledgers' `PostOrder`; nothing outside
a mutation calls a ledger.

```mermaid
flowchart TB
  RPC["an RPC"] --> M["mutation PostOrder"]
  M --> BL["Batch Ledger - PostOrder"]
  M --> PL["Placement Ledger - PostOrder"]
  RPC -.->|"never"| BL
  RPC -.->|"never"| PL
```

**The spec.**

| | |
| --- | --- |
| a mutation | one per operation, `Post<Operation>` — called by an RPC |
| a ledger | *Batch Ledger*, *Placement Ledger* — its functions are named for the operation too, and called only by a mutation |
| the template's word | its *Ledger Manager* is this layer |

⚠ Two places still use the old word: [placement.md](./placement.md)'s heading *Placement Ledger Mutation*, and
§How We Breakdown Complexity's diagram node `PlacementLedgerMutation` in [context.md](./context.md).

---

## a-wrong-rack-pick-waits-for-the-count

> Owner, in chat *(2026-10-08)*: *"for 11b, later warehouse staff doing stock opname and adjust the error"*. It answers
> [context_clarify Q11b](./context_clarify.md#question) — *the picker takes the item from a different rack than the system
> chose* — **against my recommendation**, which was for the picker to scan the rack they used.

**The verdict.** The pick list says which rack. The picker is not asked to confirm it. If they take the item from another
rack, nothing is recorded at the pick: the two racks stay wrong by one each until the next stock opname, and the opname's
adjustment puts them right. One scan less per pick, paid for with racks that can be briefly wrong.

```mermaid
flowchart LR
  O["order - the system lowers Rak A"] --> P["the picker takes it from Rak B"]
  P --> W["until the count - Rak A shows 1 too few, Rak B 1 too many"]
  W --> C["stock opname - Rak A +1, Rak B -1"]
  C --> OK["both racks right again"]
```

**The spec.**

| | |
| --- | --- |
| the pick | no rack confirmation — the rack on the pick list is assumed |
| a pick from another rack | both racks are off by one until counted |
| the fix | the next opname's adjustment, on both racks |

**What it does NOT settle:** that the fix must not charge the warehouse — Rak A +1 and Rak B −1 are one unit that moved,
not a loss and a find ([Q11e](./context_clarify.md#question)); and a count made *before* the pick, which the count itself
gets wrong ([Q11c](./context_clarify.md#question)).

## a-broken-unit-is-thrown-away

> Owner, in chat *(2026-10-13)*: *"broken dont have rack, its just simple take out and throw the trash"*. It answers
> [Q6](./context_clarify.md#question) — *after the warehouse has reimbursed a broken unit, whose object is it?* — and the
> broken half of [Critique 4](./context_clarify.md#critique). My recommendation, *the warehouse's*, assumed the object was
> kept; it is not.

**The verdict.** A broken unit is taken off its rack and **thrown away**. No rack or bin holds it, and it goes back to
nobody: the warehouse pays the team for it, and the object is gone. The stock ledgers only ever hold sellable units.

```mermaid
flowchart LR
  T["a unit is found broken"] --> O["taken off the rack"]
  O --> X["thrown away - no rack holds it"]
  O --> P["broken problem row - claimable 0"]
  P --> M["the warehouse pays the team - broken_good"]
```

**The spec.**

| | |
| --- | --- |
| a broken unit | thrown away — never placed, never stored, never sold |
| the placement ledger | its rack goes down by it; no placement holds broken stock |
| the batch ledger | the unit leaves its batch — [broken-takes-its-batch-before-lost](./opname_decision.md#broken-takes-its-batch-before-lost) |
| the money | a `broken` problem row, `claimable_stock_count` 0 — the warehouse pays the team |
| found again | never — only a lost unit is claimed back ([a-surplus-claims-a-lost-unit-first](./opname_decision.md#a-surplus-claims-a-lost-unit-first)) |

🔄 *(2026-11-18)* Confirmed for a restock's accept too: [a-restocks-broken-units-are-just-broken-for-now](#a-restocks-broken-units-are-just-broken-for-now) — no rack, no placement; the screens' rack choice ([a-broken-product-may-go-on-a-rack](../../technical/frontend/restock_decision.md#a-broken-product-may-go-on-a-rack)) is withdrawn.

🔄 *(2026-11-18)* **A restock's broken units may go back to the supplier.** The owner's later word, his draft [custom_shipments/context.md](../custom_shipments/context.md) (*"Reshipping Restock back to supplier if a problem happen"*), recorded as [a-custom-shipment-is-a-parcel-that-is-not-an-order](../custom_shipments/context_decision.md#a-custom-shipment-is-a-parcel-that-is-not-an-order): a problem restock's broken units can be sent back to its supplier as a custom shipment (a reship). Units not sent back stay as this rule and [a-restocks-broken-units-are-just-broken-for-now](#a-restocks-broken-units-are-just-broken-for-now) say — broken, on no rack.

## the-two-inventory-designs-live-on-separate-branches

> Owner, in [context.md](./context.md) §General item 2, item 3 since the return line was added *(2026-10-14)*: *"when we on git branch `thoni`. avoid this context,
> `thoni` have own consideration. dont make this context as reference, decision and other. make this context folder like
> dont exists and ignored"*. It answers the *where* of [Q10](./context_clarify.md#question) — *where is Toni's proposal?* —
> and overtakes my recommendation to write both into one repo to compare.

**The verdict.** Two inventory designs exist and stay apart. This folder is **Heri's**, worked on every branch but one;
**Toni's** is on branch `thoni`, where this folder is treated as if it did not exist — not a reference, not a decision, not
an input. Neither design is measured against the other here.

```mermaid
flowchart LR
  H["docs/business/inventory - Heri's design"] --> B["every branch but thoni"]
  T["Toni's design"] --> TB["branch thoni"]
  H -.->|"ignored on thoni"| TB
```

**The spec.**

| | |
| --- | --- |
| on `thoni` | `docs/business/inventory/` is not read, cited or built on, and is left out of the rollup |
| elsewhere | this folder is the inventory design |
| who picks between them | not here — [member_clarify Q4](../project/member_clarify.md#question) |

## return-is-unplanned

> Owner, in [context.md](./context.md) §General item 2 *(2026-10-14)*: *"for return reference, [see this](./return_decision.md#return-md-is-retired)"*, and
> [return.md](./return_decision.md#return-md-is-retired) *(2026-10-14)*: *"# Return Contexts. **unplanned**"*.

**The verdict.** A return has its own reference doc, as a restock does, and nothing is designed in it yet. Until it is,
inventory designs nothing for a return. A point that depends on one is **parked**: kept, but neither answered nor asked.

```mermaid
flowchart LR
  G["context.md - General"] --> R["restock.md - designed"]
  G --> T["return.md - unplanned"]
  T -.->|"parked until written"| P["return-shaped points in context_clarify"]
```

**The spec.**

| | |
| --- | --- |
| §Responsbility 3, *managing return* | stays inventory's; designed in return.md when it is planned |
| parked in [context_clarify](./context_clarify.md) | the unsellable customer return in the failure list · *which* selling team bears a cross-sold return · the return half of the receiving flow · the `return` tx_type |
| what it does NOT settle | whether [order_return.md](../order/order_return.md)'s calls into inventory are parked too ([context_clarify Q16](./context_clarify.md#question)) |

## each-flow-draws-its-own-receiving

> Owner, in [context.md](./context.md) *(2026-10-14)*: §How Warehouse Team Member Accept Stock / Return That Arrived
> **deleted**, after §General gained one reference per flow ([return-is-unplanned](#return-is-unplanned)).

**The verdict.** Receiving is drawn once, in the doc of the flow that receives. A restock's door is
[restock.md](./restock.md); a return's will be [return.md](./return_decision.md#return-md-is-retired). context.md keeps the rules that hold for every
flow (§Stock loss) and draws no procedure of its own, so a person's steps and a transaction's steps cannot disagree.

```mermaid
flowchart LR
  C["context.md - rules for every flow"] --> R["restock.md - a restock's door and accept"]
  C --> T["return.md - a return's, unplanned"]
  C -.->|"no receiving drawing"| X["deleted 2026-10-14"]
```

**The spec** — where each step of the deleted flow lives now:

| deleted step | now |
| --- | --- |
| receive, check on system, found | restock.md §Restock Flow |
| fee | the courier's charge and its note, at accept ([the-courier-is-paid-once-per-restock](./restock_decision.md#the-courier-is-paid-once-per-restock)) |
| lost, broken, valid quantity | `missing` worked out, broken typed, good = received − broken ([any-warehouse-member-counts-what-arrived](./restock_decision.md#any-warehouse-member-counts-what-arrived)) |
| set placements | the placement ledger, inside the accept ([accept-is-one-transaction-then-an-event](./restock_decision.md#accept-is-one-transaction-then-an-event)) |
| calculate unit price | open: the divisor, [restock_clarify Q22](./restock_clarify.md#question) |
| not found, report manually | open: [restock_clarify Q23](./restock_clarify.md#question) |
| the return half | parked ([return-is-unplanned](#return-is-unplanned)) |

**What it does NOT settle** — the scope of *"at receiving"* in §Stock loss 1, which the deleted title supplied:
[the-receiving-boundary-gap](./context_clarify.md#the-receiving-boundary-gap).

## both-ledgers-count-the-same-units

> Owner, in chat *(2026-10-15)*: *"for 1, 2, 3, 4 follow your recomendation"* — the third being
> [Q14a](./context_clarify.md#question), *nothing says the two ledgers count the same units.* As recommended.

**The verdict.** One rule, no exceptions: within one transaction, for each product, the units the batch ledger moves
equal the units the placement ledger moves. A move nets 0 on both; a revaluation moves no units on either. A unit on a
rack is always a unit some batch prices, and a unit a batch counts is always on some rack.

```mermaid
flowchart LR
  A["accept - Kaos, 7 good"] --> B["batch ledger - batch 9 +7"]
  A --> P["placement ledger - Rak A +4, Rak B +3"]
  B -.->|"equal, per transaction and product"| P
```

**The spec.**

| | |
| --- | --- |
| the rule | Σ batch_logs change = Σ placement_logs change, per `(transaction, product)` |
| where it is checked | every mutation's unit test asserts it |
| below zero | `CHECK (stock_count >= 0)` on `batches`, as [a-shelf-never-goes-below-zero](./placement_decision.md#a-shelf-never-goes-below-zero) put on placements |

## a-batch-keeps-its-supplier

> Owner, in chat *(2026-10-15)*: *"for 1, 2, 3, 4 follow your recomendation"* — the fourth being
> [Q14h](./context_clarify.md#question), *a batch from a stall purchase loses its supplier.* As recommended.

**The verdict.** A batch remembers who sold it even when there was no online store: `batches.supplier_id` sits beside
`supplier_channel_id`, both optional, copied from the restock line at accept
([a-line-may-name-a-supplier-without-a-channel](./restock_decision.md#a-line-may-name-a-supplier-without-a-channel)).

```mermaid
flowchart LR
  L["line - Celana from Pak Budi, a market stall"] --> B["batch - supplier_id Pak Budi, supplier_channel_id empty"]
```

**The spec.**

| | |
| --- | --- |
| `batches.supplier_id` | 🆕 optional, an opaque supplier_service id, no FK |
| `batches.supplier_channel_id` | optional, as [batch.md](./batch.md) has it |
| written | at the restock accept, from the line; a transfer in copies both from its source batch ([the-receiver-mints-one-batch-per-source-batch](./warehouse_transfer_decision.md#the-receiver-mints-one-batch-per-source-batch)) |

## an-emptying-take-takes-all-the-value

> Owner, in chat (2026-10-16): *"can we set rule that we track just 4 decimal places ?"*, then *"yes"* to keeping 4 digits
> as decided and adding this rule. It answers 14c of [context_clarify Q14](./context_clarify.md#question), as recommended.

**The verdict.** A batch's **value is the truth**, not its price per unit. A take of *n* units removes
`value × n ÷ units left`, and the take that leaves the batch with **0 units removes all of its remaining value**. A batch at
0 units is then worth exactly Rp 0. Precision does not do this on its own: at any fixed number of places, 10.000 ÷ 3 leaves
dust at the last place.

```mermaid
flowchart LR
  B["batch 7 - 3 units, Rp 10.000"] -->|"take 1 - 10.000 x 1 / 3"| B2["2 units, Rp 6.666,67..."]
  B2 -->|"take 1 - value x 1 / 2"| B3["1 unit, Rp 3.333,33..."]
  B3 -->|"take the last - all that is left"| B4["0 units, Rp 0"]
```

**The spec.**

| | |
| --- | --- |
| a take of *n*, units remain | removes `stock_valuation × n ÷ stock_count` |
| the take that empties the batch | removes `stock_valuation`, whatever it is |
| precision | as decided — `double`, compared at 4 digits ([stock-money-is-float64-compared-at-4-digits](../../technical/stock/design_decision.md#stock-money-is-float64-compared-at-4-digits)) |
| who absorbs the rounding | the sale that takes the last unit — at most a few ten-thousandths of a rupiah |
| applies to | every take: `order`, `sample`, `transfer_out`, `problem` |
| proven by | the take's unit test: a batch emptied over several takes ends at exactly 0 |

**What it does NOT settle:** a late cost on a part-sold batch (14d).

## a-late-cost-is-an-expense-not-a-revaluation

> Owner, in chat (2026-10-16): *"its just record as expense in selling. nothing operation in inventory. or transfer to
> warehouse in financial context"* — answering 14d of [context_clarify Q14](./context_clarify.md#question), against my
> *split it by units into the batch and a one-off cost*.

**The verdict.** A cost that arrives after a restock is accepted — a late freight invoice, a charge nobody entered at the
door — **never touches inventory**. The batch keeps the price it was accepted at. The selling team records the cost as an
**`expense`** in its financial account, or, when the warehouse is owed it, as a **`transfer`** to the warehouse
([financial_account context](../financial_account/context.md)). A revaluation stays for what it was drawn for: a typo or a
markdown, changing only the units left.

```mermaid
flowchart LR
  L["late freight Rp 20.000 - batch 7, 6 of 10 sold"] --> E["Melati's financial account - expense"]
  L -.->|"the warehouse is owed it"| T["transfer to the warehouse"]
  L -.->|"never"| B["batch 7 - stays Rp 10.000 a unit"]
  R["a typo or a markdown"] --> V["revaluation - the units left"]
```

**The spec.**

| | |
| --- | --- |
| a late cost | an `expense` in the selling team's financial account, or a `transfer` to the warehouse |
| inventory | nothing — no revaluation, no transaction, no batch change |
| the batch | keeps its accepted price; later sales cost at it |
| a revaluation | only a typo or a markdown, by the owning team with a reason ([the-owning-team-revalues-with-a-reason](#the-owning-team-revalues-with-a-reason)); it changes the units left |
| the accepted cost | the batch's cost excludes the late cost, so a product's margin from inventory alone reads high — the true margin adds the team's expenses |

It closes [context_clarify Q14](./context_clarify.md#question): every part of the two ledgers' rules is decided.

## inventory-owns-the-restock-end-to-end

> Owner, in chat (2026-10-16): *"yes"* — closing [context_clarify Q8](./context_clarify.md#question), *does inventory own
> the restock from the moment the selling team creates it, or only from the door?*, as recommended. The answer had already
> been built into [restock.md](./restock.md); this records it.

**The verdict.** The restock is **inventory's from creation to accept** — the selling team creates it, cancels it before
accept, the warehouse marks it arrived or lost and accepts it, all in inventory. What stays outside is reached, not owned:
the supplier by `supplier_channel_id`, the money by restock's events.

```mermaid
flowchart LR
  C["created - selling team"] --> A["arrived"] --> K["accepted - warehouse"]
  S["supplier_service"] -.->|"supplier_channel_id"| C
  K -.->|"events"| M["financial_account, balance"]
```

**The spec.**

| | |
| --- | --- |
| inventory | the restock record, its lines, its status (`ongoing` · `arrived` · `accepted` · `lost` · `cancel`), the accept that mints batches and fills racks |
| supplier_service | the supplier and its channel — a line names `supplier_channel_id` |
| financial_account, balance | the paying account and the courier's debt — from restock's events |
| no purchasing context | the buying decision is the selling team's act of creating the restock |

## inventory-stops-at-five-lines

> Owner, in chat (2026-10-16): *"yes"* — answering [context_clarify Q9](./context_clarify.md#question), *what does inventory
> NOT own?*, as recommended: a *Not Responsible For* list beside §Responsbility.

**The verdict.** Inventory's edge is written down, so a new feature does not re-argue it. Five things are someone else's,
and each line names who.

```mermaid
flowchart LR
  I["inventory - stock, restock, return, opname, placements, the take"]
  I -.->|"by id"| S["supplier_service - suppliers"]
  I -.->|"by events"| M["financial_account, balance - the money"]
  I -.->|"reads"| P["product_service - catalogue, reserve, private, markup"]
  O["order - its status, picked, shipping"] -.->|"calls the take"| I
  E["san_event, event_source - sending, dedup"] -.-> I
```

**The spec — the list, for §Responsbility:**

| inventory does **not** own | who does |
| --- | --- |
| suppliers and the buying decision | supplier_service · the selling team, by creating a restock ([inventory-owns-the-restock-end-to-end](#inventory-owns-the-restock-end-to-end)) |
| the money — paying accounts, the courier's debt, a late cost | financial_account and balance ([a-late-cost-is-an-expense-not-a-revaluation](#a-late-cost-is-an-expense-not-a-revaluation)) |
| an order's status, *picked* and *shipping* included | the order and its timeline ([picked-lives-on-the-order-timeline](./transaction_decision.md#picked-lives-on-the-order-timeline)) |
| the product — catalogue, reserve, private flag, markup | product_service; inventory reads it at the take ([the-take-checks-the-product-first](./order_decision.md#the-take-checks-the-product-first)) |
| sending and de-duplicating events | `san_event` / `event_source` |

⚠ **Not written yet** — the list is yours to add under §Responsbility in [context.md](./context.md).

## a-transfer-links-its-products-to-the-receiver

> Owner, in chat (2026-10-16): *"yes"* — answering [context_clarify Q17](./context_clarify.md#question), *which flows link a
> product to a warehouse?*, as recommended.

**The verdict.** Every way a product reaches a warehouse links it there. A restock's create already does; a **transfer's
create** now does too, for the **receiving** warehouse — so Warehouse B's crew sees the product coming, and its product
list shows the units once they are on B's racks.

```mermaid
flowchart LR
  R["restock create - into W"] -->|"upsert"| L["warehouse_products"]
  T["transfer create - Gudang Barat to Gudang Timur"] -->|"upsert, for Gudang Timur"| L
```

**The spec.**

| a product enters warehouse W by | linked by |
| --- | --- |
| a restock | its create — [restock.md](./restock.md) §Restock Created Flow |
| a transfer, into B | 🆕 its create, `warehouse_id` = B, each line's product |
| a box nobody raised | the team's restock ([a-box-nobody-raised-comes-in-by-the-teams-restock](./restock_decision.md#a-box-nobody-raised-comes-in-by-the-teams-restock)) |
| a return | nothing — it comes back to the warehouse that shipped it, already linked |

| | |
| --- | --- |
| how | an upsert before the transfer's transaction, as a restock's — *"not critical ops"* ([stock design](../../technical/stock/design.md)) |
| removed | never — a link says the warehouse handles the product, not that it holds any |
| ⚠ not drawn yet | the upsert is yours to add to [warehouse_transfer.md](./warehouse_transfer.md)'s create flow |

## expiry-is-a-report

> Owner, in chat (2026-10-16): *"a"* — answering [context_clarify Q7](./context_clarify.md#question), *does the picker take
> the soonest-expiring unit?*, as recommended.

**The verdict.** Expiry is something people **see and act on**, not something the take obeys. `batches.expired_at` feeds a
report of what expires soon and where; the take keeps choosing the **oldest batch first** for its cost; and a rack keeps
counting units per product, never per batch.

```mermaid
flowchart LR
  B["batch 5 - expires April, 6 units"] --> R["report - 6 vitamin C expiring in April, Rak A"]
  R --> P["the team marks them down"]
  R --> C["the crew moves them to the front"]
  T["an order's take"] -->|"oldest batch first - unchanged"| B3["batch 3"]
```

**The spec.**

| | |
| --- | --- |
| `batches.expired_at` | optional, as [batch.md](./batch.md) has it; read by the report |
| the report | per warehouse: batches with units left whose `expired_at` falls within a window, with their racks |
| the take | oldest batch first ([an-order-takes-from-the-lowest-shelf-first](#an-order-takes-from-the-lowest-shelf-first) for the racks) — expiry plays no part |
| a rack | `product_placements` counts per product per rack; no `batch_id` |
| acting on it | people — a markdown is a revaluation by the owning team ([the-owning-team-revalues-with-a-reason](#the-owning-team-revalues-with-a-reason)); a move to the front is a `move` |

**What it does NOT settle:** where the report lives and its window — no report is designed yet.

✅ Built 2026-11-15 — *with units left*: the warehouse Batch list's *Kedaluwarsa ≤ 30 hari* filter and the strip's expiring count now count only batches with units left (`stock_count > 0`, read through the partial index `batches_expiry_idx`); the list still shows emptied batches otherwise (`inventory_v1/batch_list.go`).

✅ Built 2026-11-15 — *the report*: where it lives is [the-expiry-report-is-the-batch-list](#the-expiry-report-is-the-batch-list) (the Batch list's *Kedaluwarsa ≤ 30 hari*, its rows naming the product's racks; the owning team's product page reads each batch's expiry), and its dates are typed at the restock accept ([the-warehouse-types-the-expiry-at-the-accept](#the-warehouse-types-the-expiry-at-the-accept)) — so the report is no longer always empty.

## order-returns-calls-are-return-mds-brief

> Owner, in chat (2026-10-16): *"yes"* — answering [context_clarify Q16](./context_clarify.md#question), *is
> order_return.md's warehouse half parked too?*, with option **a**, as recommended.

**The verdict.** [return-is-unplanned](#return-is-unplanned) parks **inventory's** half of a return, not the order's.
[order_return.md](../order/order_return.md) stands as written, and the three places it calls into inventory are the brief
[return.md](./return_decision.md#return-md-is-retired) starts from: when it is designed, it answers exactly these.

```mermaid
flowchart LR
  O["order_return.md - stands"] --> C1["Call Inventory Service to Create Return Transaction"]
  O --> C2["Warehouse Person Accepting Return"]
  O --> C3["Warehouse Force Order To Return"]
  C1 --> R["return.md - the brief, unplanned"]
  C2 --> R
  C3 --> R
```

**The spec — return.md's brief:**

| order_return.md asks inventory | for return.md to answer |
| --- | --- |
| *"Call Inventory Service to Create Return Transaction"* | the `return` transaction: which batch a unit goes back to, at what value, onto which rack |
| *"Warehouse Person Accepting Return"* | the accept: who, what is counted, what a broken returned unit becomes |
| *"Warehouse Force Order To Return"* | a parcel that arrives back before the order says `return` |

| | |
| --- | --- |
| inventory, until return.md is written | designs nothing for a return — unchanged |
| order_return.md | not parked — its order-side rules stand |
| already decided that return.md must keep | `return` is a `tx_type` and a ledger `change_type`; a return is a stock-in, never rolled back ([a-rollback-only-undoes-a-take](./transaction_decision.md#a-rollback-only-undoes-a-take)); it comes back to the warehouse that shipped it, already linked ([a-transfer-links-its-products-to-the-receiver](#a-transfer-links-its-products-to-the-receiver)) |

---

## superseded-the-stock-screen-lists-what-the-warehouse-has-held

> ⛔ **SUPERSEDED** by [a-warehouses-product-list-is-its-links](#a-warehouses-product-list-is-its-links) — the list reads the warehouse's links (`warehouse_products`), not its batches.

> Owner, in chat *(2026-11-03)*: *"A"* — to *what should the Stock screen list?*, asked after a live check found it empty:
> a warehouse holding 10 Kaos Temuan on Rak A read *"No products in this warehouse's catalogue"*.

**Why it was empty.** The screen listed the products the WAREHOUSE TEAM owns (`ProductList` scoped to the warehouse),
written while storing other teams' stock was still open. A warehouse owns no products — the selling teams do — so for a
real warehouse the list is always empty.

**The verdict.** Inventories ▸ Stock lists **every product with a batch in this warehouse** — any team's, archived ones
labelled, and those at 0 today — each with its owner team and its units on hand, searchable by name or SKU on the
server. A product emptied to 0 stays on the list, so it can still be found and adjusted. It is the same set the warehouse
picker searches ([a-warehouse-picks-only-what-it-has-held](./opname_decision.md#a-warehouse-picks-only-what-it-has-held)).

```mermaid
flowchart LR
  B["batches in this warehouse - any team"] --> L["Stock - one row per product"]
  L --> R["Kaos Temuan - Toko Melati - 10 on hand"]
  L --> Z["Kaos Lama - Toko Sinar - 0 on hand"]
```

| | |
| --- | --- |
| lists | every product with a batch in this warehouse, at 0 or not, archived ones labelled |
| each row | the product, its owner team, its units on hand here |
| search | name or SKU, on the server; a growing list, paged |
| unchanged | the screen's actions — adjust, move — and its other columns |

⛔ **Not built.** Building now.

✅ **Built 2026-11-03.** `InventoryService.WarehouseStockList` (NO_SIDE_EFFECTS; StockList's policy): the held ids from
`batches`, named and searched in product_service among those ids only (`SearchAmong`, now with a list mode for an empty
search), and on hand by StockList's own formula (`warehouseOnHand`, shared). 3 statements a page, ~20 ms at 10,000
products held. The screen gains an Owner column and an *Archived* label, a server-side search, a growing pager and a
phone layout; its actions are unchanged. Also: a warehouse member's first visit no longer asks to pick a warehouse, and
the warehouse picker (root and admin) offers warehouse teams only. e2e: a warehouse Admin sees its stock with its
owner. Its place in the menu is the warehouse's Products — [a-warehouses-products-is-what-it-holds](#a-warehouses-products-is-what-it-holds).

---

## superseded-stock-opens-a-warehouses-inventories

> ⛔ **WITHDRAWN** *(2026-11-03, minutes later, before it was built or committed)*: *"Sorry, I change my mind"* — then
> *"Is warehouse have product menu ?"*, *"Why not in product menu, instead of this ?"*. Replaced by
> [a-warehouses-products-is-what-it-holds](#a-warehouses-products-is-what-it-holds).

> Owner, in chat *(2026-11-03)*: *"A"* — to *where does the Stock screen sit in a warehouse's menu?*, asked when the
> rebuilt screen ([superseded-the-stock-screen-lists-what-the-warehouse-has-held](#superseded-the-stock-screen-lists-what-the-warehouse-has-held)) turned out to have no menu item for a warehouse — reached only by its address.

**The verdict.** **Stock** opens a warehouse's **Inventories** group, before Restock: it is the warehouse's *what do we
hold* screen, and every other child — Restock, Transfers, Returns, Racks, Batches, Stock Opname, Found Stock — is work
that moves or checks what it lists. Every member of the warehouse sees it: Owner, Admin and Staff. Root and the admin
team keep their own top-level *Inventory* item, the same screen with a warehouse to pick.

```mermaid
flowchart TB
  I["Inventories"] --> S["Stock"]
  I --> R["Restock"]
  I --> T["Transfers"]
  I --> O["... Stock Opname, Found Stock"]
```

| | |
| --- | --- |
| where | Inventories ▸ Stock, the group's first item, warehouse teams only |
| who | the warehouse's Owner, Admin and Staff |
| phone | in the More sheet with the rest of the group; the bottom bar is unchanged |
| unchanged | root and the admin team's top-level *Inventory* |

---

## a-warehouses-products-is-what-it-holds

> ⛔ **SUPERSEDED for point *lists* — every product with a batch here** *(2026-12-29)* **by [a-warehouses-product-list-is-its-links](#a-warehouses-product-list-is-its-links)**: the list reads the warehouse's links (`warehouse_products`), at 0 too. Every other point stands.

> Owner, in chat *(2026-11-03)*: *"Yes, A"* — to *what should the warehouse's Products menu show?*, after asking *"Why not
> in product menu, instead of this ?"* and being shown the warehouse's Products page live: a warehouse holding 12 Kaos
> Temuan read Ready, Ongoing, Cost range and Stock age as *—*, showed the seller's Cross markup and Lock, named the owner
> *Team #1*, had no search, and listed what it was asked to hold rather than what it holds.

**The verdict.** A warehouse has ONE screen for its products, and it is the **Products** item it already has: the list
of [superseded-the-stock-screen-lists-what-the-warehouse-has-held](#superseded-the-stock-screen-lists-what-the-warehouse-has-held) — every product with a batch in this warehouse, any team's, at 0 too, archived ones labelled — each with
its owner, its units on hand and its Adjust and Move; searchable by name or SKU. A row opens the warehouse product page
(`/inventories/products/:id`). The seller's columns — Cross markup, Lock, the catalogue's figures — are not a warehouse's
and leave its view. There is no separate *Stock* item ([superseded-stock-opens-a-warehouses-inventories](#superseded-stock-opens-a-warehouses-inventories)); `/inventories/stock`
forwards to Products. Root and the admin team keep their top-level *Inventory*, the same list with a warehouse to pick.

```mermaid
flowchart LR
  M["warehouse menu - Products"] --> L["what this warehouse holds - owner, on hand, search"]
  L -->|"a row"| P["the warehouse product page"]
  S["/inventories/stock"] -.->|"forwards"| M
```

| | |
| --- | --- |
| the item | Products, where a warehouse's menu has it today |
| lists | every product with a batch here — [superseded-the-stock-screen-lists-what-the-warehouse-has-held](#superseded-the-stock-screen-lists-what-the-warehouse-has-held) |
| a row | opens `/inventories/products/:id`; Adjust and Move stay in its actions |
| leaves the warehouse's view | Cross markup, Lock, cost range, the selling catalogue's figures |
| `/inventories/stock` | forwards to Products for a warehouse |
| unchanged | a selling team's Products; root and the admin team's *Inventory* |

⛔ **Not built.** Building now.

✅ **Built 2026-11-03.** A warehouse's `/products` is `WarehouseProductsPage`: the shared `features/inventory/WarehouseStockList`
with `opensProduct` — a row or a phone block opens `/inventories/products/:id`, the ⋯ actions do not. No picker, no seller
columns, no New Product or archive. `/inventories/stock` is `StockForward`: a warehouse to `/products`, anyone else to
`/inventory`. Root and the admin team's `/inventory` keep the same list with its picker, rows opening nothing. A selling
team's catalogue is unchanged. The old warehouse branch of the products table (`WarehouseProductList` + `ProductByIds`)
is gone from the screen; the RPC stays, uncalled. e2e: the warehouse Admin opens Products, sees Kaos Temuan with its
owner and 12 on hand, a row opens its page, and the old address forwards.

🔄 *(2026-12-14)* **The list and the product page take the selling shape** — summary cards, an owner-team filter, Stock value and Last counted; the product page one page of sections: [the-warehouse-product-pages-take-the-selling-shape](../../technical/frontend/products_decision.md#the-warehouse-product-pages-take-the-selling-shape) (backlog #446). Still what the warehouse holds, at 0 too.

---

## warehouse-product-list-is-deleted

> Owner (Heri), in chat (2026-11-09): *"A"*, as recommended — to: delete the unused `WarehouseProductList` RPC? Nothing calls it since the products page moved to the warehouse's search (`WarehouseProductSearch`, 2026-11-03).

**The verdict.** `InventoryService.WarehouseProductList` (the warehouse's *asked-to-hold* arrangement list, #142), its request, response and `WarehouseProductListDataType`, its handler (`inventory_v1/warehouse_product.go`'s list) and its test are **deleted**; the RPC's name and its messages' field numbers are **reserved** in the proto, so they are never reused. The arrangement rows themselves, and every reader that still uses them, are unchanged. ⚠ Not done yet.

✅ **Built 2026-11-11.** The rpc is gone from `InventoryService`; `WarehouseProductListRequest` and `WarehouseProductListResponse` stay in `inventory.proto` only as empty tombstones — protobuf cannot reserve a method or message name, so the names stay taken and every field number and name they had is `reserved` (1–3); `WarehouseProductListDataType` and `WarehouseProductListResponseItem` are deleted. The handler and its slice builder are gone (`inventory_v1/warehouse_product.go` keeps only the link writers); its test file now pins the `warehouse_products` arrangement a restock writes (`TestWarehouseProductLink_*`), which `ProductHistory` still reads. No perf audit existed for it. Docs: [rpc.md](../../services/inventory_service/rpc.md).

---

## the-correct-price-prototype-is-accepted

> Owner (Heri), in chat (2026-11-12): *"A"*, as recommended — to the Storybook prototype of [the-owning-team-revalues-with-a-reason](#the-owning-team-revalues-with-a-reason) and [revaluation-and-opname-are-transaction-types](./transaction_decision.md#revaluation-and-opname-are-transaction-types) (`features/inventory/CorrectPrice.stories.tsx`, eight screenshots, desktop and phone), built from [batch.md](./batch.md)'s *Change Price Flow Example*.

**The verdict.** Accepted as shown.

| | |
| --- | --- |
| where | the owning team's **product page, Batch section**: a **Koreksi Harga** button on each batch row (a column on desktop, the foot of each block on phones) — the batch detail page is the warehouse's, so the owning team never reaches it |
| who | the owning team's Owner and Admin, and Root / the System Administrator (stamped *oleh tim Root*); never the warehouse, CS or a monitor |
| the warehouse | no button; sees **Harga dikoreksi** in the batch's Riwayat and *dikoreksi dari Rp …* under its unit price |
| the form | current price, new price, a **required reason** (≤ 200), the hint that a late cost is an expense ([a-late-cost-is-an-expense-not-a-revaluation](#a-late-cost-is-an-expense-not-a-revaluation)), a **Yang berubah** panel — units unchanged, value before → after, the difference = units left × price change |
| saving | a confirm step first (a correction is never rolled back); a bottom sheet on phones |
| refused | the same price; an empty reason; a batch with **no units left** |
| the history | *Harga dikoreksi · old → new*, the reason, who, the badge when Root did it |
| not changed | anything already gone from the batch — sold, lost, moved, transferred — keeps the price it left at |

The floor (whether **Rp 0** is allowed) is asked separately. ⚠ Not built.

✅ Built 2026-11-12 — live on the product page's Batch section (a column on desktop, the block's foot on phones) and, for Root and the Administrator only, the warehouse's batch page; the form, the confirm and the phone sheet as accepted; refused with the reason in the form: the same price, an empty reason, no units left, and a form whose price changed since it opened (`expected_price_unit`, judged under the batch's lock); the history row in Stock history and Riwayat; *dikoreksi dari Rp …* under the batch page's unit price; Tiba / Rusak / Hilang / Terpakai read at the price they left at (`BatchDetail`). e2e: `the_owner_corrects_a_batch_price.spec.ts`.

---

## superseded-a-price-may-be-corrected-to-zero

> ⛔ **WITHDRAWN** *(2026-11-12, moments later, before it was built)*: the owner — *"sorry i change my mind, B"* — chose above Rp 0 only: [a-corrected-price-is-above-zero](#a-corrected-price-is-above-zero).

> Owner (Heri), in chat (2026-11-12): *"A"*, as recommended — to: can a batch's price be corrected to **Rp 0**? A restock line may already be Rp 0 (a free sample), so a free item typed with a price may need fixing.

**The verdict.** The new unit price of a [Koreksi Harga](#the-correct-price-prototype-is-accepted) may be **Rp 0 or more**; a price below zero is refused. A unit later lost from a Rp 0 batch is owed at Rp 0 — the owning team's own choice when it corrected the price. ⚠ Not built.

---

## a-corrected-price-is-above-zero

> Owner (Heri), in chat (2026-11-12): *"A"*, then *"sorry i change my mind, B"* — to: can a batch's price be corrected to **Rp 0**? (A: allow Rp 0, refuse below; B: above Rp 0 only, as the prototype does.) Withdraws [superseded-a-price-may-be-corrected-to-zero](#superseded-a-price-may-be-corrected-to-zero).

**The verdict.** The new unit price of a [Koreksi Harga](#the-correct-price-prototype-is-accepted) must be **more than Rp 0**; Rp 0 and below are refused, as the accepted prototype already does. A free item typed with a price is not zeroed by a correction. ⚠ Not built.

✅ Built 2026-11-12 — the form refuses Rp 0 and below; the server too (`BatchRevalueRequest.new_price_unit` `gt: 0`, and `BatchRevalue` before any lock: InvalidArgument).

---

## the-warehouse-link-names-its-owner-team

> Owner (Heri), in chat (2026-11-15): *"A"*, as recommended — to the open contradiction *the-link-names-its-team-two-ways*
> (since 2026-10-16): [context.md](./context.md) §Table that must we have for linking products names the team `team_id`;
> the [technical stock design](../../technical/stock/design.md) names it `owner_team_id` — *"this owner team of the product,
> (its selling team)"*. The table (inventory `00011`) has no team column; nothing reads one today. A: `owner_team_id`,
> added now and written by all four upserts; B: no column until a screen needs one; C: `team_id`.

**The verdict.** `warehouse_products` gains **`owner_team_id`** — the team that owns the product (its selling team) —
and every write of the link names it.

| | |
| --- | --- |
| the name | `owner_team_id`, as the stock design and the transaction line ([an-order-transaction-is-the-ordering-teams](./transaction_decision.md#an-order-transaction-is-the-ordering-teams)) — a bare `team_id` beside a product reads as the ordering team; context.md's `team_id` means the same column |
| the key | `UNIQUE (warehouse_id, product_id)` stays — a product has one owner, so the column never splits a row |
| the writers | restock create and update, transfer create (the receiver's link), an order return — each already holds the owner |
| existing rows | filled from inventory's own tables in the migration ([revamp-has-no-real-orders-yet](../order/context_decision.md#revamp-has-no-real-orders-yet)), then `NOT NULL` |
| readers | none yet — no screen changes |

✅ Built 2026-11-15 — inventory `00047` adds `owner_team_id` filled from inventory's own rows naming the product (batches, restock and transfer lines, stock lines — they must name one team: the migration refuses a link with two or none; dev: 13 of 13 filled), then `NOT NULL`; restock create and update write the restock's team, transfer create the transfer's, an order return the selling team its batches are minted for; a link already stored under another team is kept and reported, never overwritten.

---

## the-warehouse-types-the-expiry-at-the-accept

> Owner (Heri), in chat (2026-11-15): *"A"*, as recommended — to: [expiry-is-a-report](#expiry-is-a-report) decides what
> the report shows (batches with units left whose `expired_at` falls within a window, with their racks) but not who types
> the date, and nothing does today — the restock accept mints its batches without one, so the report is always empty.
> A: the receiving warehouse at the restock accept, optional, one date per product line; B: the selling team on the
> restock line; C: the owning team afterwards, on its product page's batch rows.

**The verdict.** The **receiving warehouse** types a batch's expiry **at the restock accept** — the person counting the
box reads it off the box.

| | |
| --- | --- |
| optional | a line with no date accepts as today; the batch's `expired_at` stays empty |
| one date per line | the product line's date goes on the batch the accept mints for it; a box mixing several printed dates takes the **soonest** |
| a day | the date alone, Jakarta's ([an-expiry-says-how-long-is-left](../../technical/frontend/batches_decision.md#an-expiry-says-how-long-is-left)) |
| carried forward | a transfer, a return and a received-count correction already copy the source batch's expiry — unchanged |
| not here | the selling team does not type it on the restock line; the owning team does not correct it afterwards (not decided — a later ask if needed) |
| design | a new input on the accepted restock accept screen — a Storybook prototype and the owner's accept before it is wired |

✅ Built 2026-11-15 — the accept line's optional `expires_on` (a Jakarta day, proto `RestockRequestReceivedLine`) goes on the batch the line mints as that day's Jakarta midnight (`PostRestock` → `Mint.ExpiredAt`); none → empty as before; a line with no good unit mints no batch, so its date is stored nowhere (the screen does not send it); a past day is accepted, a day not on the calendar refused. The accept screen's *Tanggal kedaluwarsa (opsional)* in each line's *Yang tiba* sends it, the confirm lists each line's date or —. Transfers and returns carry it on unchanged. Tests `restock_request_accept_expiry_test.go`, stories `RestockAccept/Expiry`, e2e `the_expiry_is_read_off_the_box.spec.ts`.

---

## the-expiry-report-is-the-batch-list

> Owner (Heri), in chat (2026-11-15): *"A"*, as recommended — to: [expiry-is-a-report](#expiry-is-a-report) left open
> *where the report lives* (its window is the accepted amber window, 30 days —
> [an-expiry-says-how-long-is-left](../../technical/frontend/batches_decision.md#an-expiry-says-how-long-is-left)).
> A: no new screen — the Batch list's *Kedaluwarsa ≤ 30 hari* is the report, its rows gain the racks, and the owning
> team reads expiry on its product page's Batch section; B: a new Analytic metric *Expiring stock*; C: both.

**The verdict.** **No new screen.** The report is where the batches already are:

| who | where | what |
| --- | --- | --- |
| the warehouse crew | the warehouse **Batch list**, filtered *Kedaluwarsa ≤ 30 hari* (and its strip's count) | batches with units left expiring within 30 days — each row naming **the racks its product sits on** in that warehouse, as `expiry-is-a-report` asks |
| the owning team | its **product page's Batch section** | each batch's expiry, read as the batch screens read it (*20 hari lagi*, amber within 30 days, red once past) — the team that marks them down |

| | |
| --- | --- |
| the racks | where the product sits now (`product_placements` in that warehouse) — a rack counts per product, never per batch, so a row names the product's racks, not the batch's |
| the window | 30 days, the amber window; the Batch list's expiry date range stays for any other window |
| no metric | no Analytic *Expiring stock* — a later ask if someone wants it |
| design | the rack line on the batch rows and the expiry on the product page are visible changes — a Storybook prototype and the owner's accept first |

✅ Built 2026-11-15 — the warehouse Batch list's rows carry the racks their product sits on in that warehouse (`StockBatch.rack_codes`, `product_placements` with units on them, one statement per page): the *Rak* column (two codes then *+n*, all on hover) and a phone line *Rak …*, on every row; an emptied batch reads —. The owning team's product page Batch section shows *Kedaluwarsa* after *Tiba* (`OwnerBatchList`'s `expires_on_unix`), on a phone on the arrival line. No metric. Tests `batch_list_racks_test.go`, perf `TestPerf_BatchList_Racks` ([rpc.md](../../services/inventory_service/rpc.md#batchlist--each-row-names-its-products-racks-2026-11-15)), e2e `the_expiry_is_read_off_the_box.spec.ts`.

---

## a-restocks-broken-units-are-just-broken-for-now

> Owner (Heri), in chat (2026-11-18): *"for now, broken is enough to be broken, no need placement where the broken good tracked and moved to rack"* — after the agent had started building the screens' *Ditaruh di rak* choice ([a-broken-product-may-go-on-a-rack](../../technical/frontend/restock_decision.md#a-broken-product-may-go-on-a-rack), [the-broken-units-rack-is-a-marked-placement](../../technical/frontend/restock_decision.md#the-broken-units-rack-is-a-marked-placement), Frada's entries of 2026-11-05/06, built from the `thoni` branch's design) against my recommendation to keep the rack as *where the broken units lie*.

**The verdict.** A restock's broken units are recorded as **broken** — the problem row, its count, note and photo — and nothing more: no rack, no placement, no tracking of where they lie or of their moves. [a-broken-unit-is-thrown-away](#a-broken-unit-is-thrown-away) holds at the restock's accept as everywhere. *For now* — the rack can be asked again later. *(Not asked — follows from the verdict: the accept page's *Dibuang / Ditaruh di rak* choice and its Rusak placement row, which nothing keeps, are removed, and the warehouse detail page's sample *Rusak N → rack* line goes — backlog #77.)*

🔄 *(2026-12-21, owner, revamp_dev desktop chat)* *"make broken on rack pending"* — the acceptance thens *brokens on rack* (inventory/restock.md given 48, order.md given 114, return.md given 14) are not reworded to this verdict: they stay 🚧 as a **pending** feature, the paused Kanban card *Broken units go on a rack at the accept (restock and return) — pending* (t_efbce6b1). This verdict holds until he releases that card; releasing it starts by asking him to reverse it.

---

## a-warehouses-product-list-is-its-links

> Owner (Heri), in revamp_dev's desktop chat (2026-12-29), on the warehouse team's product list: *"i mean product list, is
> it depend on warehouse_product table right ?"* · *"so what warehouse_product table used for ?"* · *"so that product
> list page in warehouse should refer on that right ? not refer in batch"* — then **"A"**, as recommended, to: *"What
> happens to a linked product that never arrived? **A** (recommended): every linked product is listed, including at 0,
> and nothing unlinks by itself · **B**: cancelling a restock or removing one of its lines calls `Unlink` when this
> warehouse never held the product and nothing else is bringing it · **C**: linked products at 0 with nothing coming are
> hidden"* — and *"and create acceptance that restock, return or inbound happen to warehouse, the product is listed to
> warehouse product list"*.

**It reverses** [superseded-the-stock-screen-lists-what-the-warehouse-has-held](#superseded-the-stock-screen-lists-what-the-warehouse-has-held) (2026-11-03): the list was every product with a batch in the warehouse. **What is given
up:** *what it holds* — a product only asked for (a restock or a transfer on its way, a cancelled restock) is listed
too, at 0. It also reverses point *lists* of [a-warehouses-products-is-what-it-holds](#a-warehouses-products-is-what-it-holds); the rest of that entry stands (one Products screen, no
seller columns, `/inventories/stock` forwards).

**Why.** (1) The data migration (`tools/data_migrate`, `migrate warehouse-products`) copies the old system's warehouse
links but no stock: on the batch read a migrated warehouse's Produk is empty until stock comes in; on the links it lists
its products at 0, ready for the Owner's *Buat Batch* ([the-selling-owner-creates-a-batch](./batch_decision.md#the-selling-owner-creates-a-batch)).
(2) It is what the table is for — the products a warehouse handles, those on their way too (inventory `00011`, #142).
(3) One indexed row per warehouse and product (`warehouse_products_warehouse_idx`) in place of a `DISTINCT` over every
batch, with `owner_team_id` on the row ([the-warehouse-link-names-its-owner-team](#the-warehouse-link-names-its-owner-team)).

**The verdict.** A warehouse's **Produk** list — and root / the admin team's *Inventory* with a warehouse picked — lists
**every product linked to that warehouse in `warehouse_products`**: any team's, archived ones labelled, at 0 too.
Nothing unlinks by itself.

```mermaid
flowchart LR
  R["restock create or edit"] -->|"Link"| L["warehouse_products"]
  T["transfer create - into B"] -->|"Link, for B"| L
  O["return accept"] -->|"Link"| L
  M["data migration"] -->|"Link"| L
  L --> P["the warehouse's Produk - at 0 too"]
```

| | |
| --- | --- |
| lists | every `warehouse_products` row of this warehouse (owner) |
| a linked product never received | listed at 0 (owner A) — ⚠ my spec: today's 0-unit row, *Tersedia* 0, *Nilai stok* —, *Terakhir dihitung* belum pernah |
| unlink | nothing unlinks by itself (owner A): a cancelled restock of a product never received here leaves it listed at 0; `Unlink` has no caller |
| who links | unchanged — restock create and edit (*Buat Batch* too: it is a restock), transfer create (for the receiver), return accept (`OrderTransactionReturn`, the product the units come back as), the data migration |
| ⚠ my spec — nothing held drops off | a migration links every (warehouse, product) a batch names, owner = the batch's team, `ON CONFLICT DO NOTHING` — every product listed today stays listed |
| ⚠ my spec — the rest of the read | unchanged: names, search, tags and the owner-team filter in product_service among the linked ids; on hand from the placements; the row figures and the summary cards over the same set |
| ⚠ my spec — the picker | `WarehouseProductSearch` (Report Found, a count's plan and its found) stays on batches — [a-warehouse-picks-only-what-it-has-held](./opname_decision.md#a-warehouse-picks-only-what-it-has-held); a product only linked is still refused at a found ([a-found-never-stocked-here-is-refused-at-the-report](./opname_decision.md#a-found-never-stocked-here-is-refused-at-the-report)) |
| ⚠ my spec — the product page | `/inventories/products/:id` opens for a linked product at 0 too, its sections empty |
| acceptance | the owner's (A, 2026-12-29): a restock (create, accept, cancel), an inbound transfer (create, accept) and a return (accept, a mapped product) list the product on the warehouse's product list — 7 thens on existing givens of restock.md, warehouse_transfer.md, return.md |

*(Not asked)*: a way for the warehouse to take a product off its list (`Unlink` by hand); *Dikirim* on the row of a
product on its way.

⛔ **Not built — backlog #563** (card t_6a3f30fc), released 2026-12-29; the acceptance rows are written (7 ⬜ thens: restock.md 2, 41, 65 · warehouse_transfer.md 2, 26 · return.md 10, 16). `WarehouseStockList`'s code, proto
and `gen/` comments change with the build.

✅ **Built 2026-12-29 — backlog #563** (card t_6a3f30fc, waiting on the tester). `WarehouseStockList` reads `warehouse_products` (`linkedProductIDs`, `inventory_v1/warehouse_stock_list.go`); the summary cards' nothing-narrows path sums the same set (`product_id IN` the warehouse's links, `warehouse_held_figures.go`); the picker `WarehouseProductSearch` stays on `heldProductIDs` (batches); inventory 00077 (`00077_warehouse_products_from_batches.sql`) links every (warehouse, product) a batch names, owner = the oldest batch's team, `ON CONFLICT DO NOTHING`, its Down keeping the links. A linked product never received lists at 0 and its page's inventory reads all answer, empty (no change was needed). No `Unlink` call was added. Proto, `gen/` and story comments renamed from the superseded name; the Produk lead and empty hint (en/id) say *handles* and name a raised restock, a transfer and a return. Go tests: the 5 unittest thens (restock.md 2, 65 · warehouse_transfer.md 2 · return.md 10, 16 through their app copies 110, 116), the list at 0, the cards over the linked set, the migration run for real, a linked-only found still refused; 8/8 mutants killed. Measured at 10 000 links: the set's read 9.0 → 4.0 ms; the cards' statement at 20 000 links 26 → 43 ms; the request ≈ 77 ms ([rpc.md](../../services/inventory_service/rpc.md#the-list-reads-the-links--563)). restock.md 41 and warehouse_transfer.md 26 are the tester's e2e.
