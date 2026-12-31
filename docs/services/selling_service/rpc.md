# selling_service — RPC & order lifecycle

## The order lifecycle (#67, #91, #149, #70, #150, 00015)

An order is owned by a SELLING team but **fulfilled by a WAREHOUSE**, and the lifecycle is split along
exactly that line: the warehouse records *what has physically been done to it*, and the selling team's
customer service records *what the platform shows* after the handover. The eleven statuses and who makes
each move are the owner's status diagram ([the-status-move-is-the-only-journey](../../business/order/context_decision.md#the-status-move-is-the-only-journey)),
and a twelfth, `picked`, stands between `processed` and `packed`: the goods are off the racks, not packed yet
([picked-stands-between-confirmed-and-packed](../../technical/frontend/warehouse_order_list_decision.md#picked-stands-between-confirmed-and-packed), 00066).

> ⚠ **CONFIRM IS THE WAREHOUSE'S** (owner). It was the selling team's click (#91) and is the warehouse's
> first move — the building accepting the job. A `pending` order is waiting on the **warehouse**.

```mermaid
stateDiagram-v2
    [*] --> pending: OrderCreate (selling) - takes the stock (#149)
    pending --> processed: warehouse - confirms
    processed --> pending: warehouse - goods on no rack, a note
    pending --> picked: warehouse - confirmed on the way
    pending --> packed: warehouse - confirmed on the way, picked and packed in one go, or forced
    processed --> picked: warehouse - the goods off the racks
    processed --> packed: warehouse - picked and packed in one go, or forced
    picked --> packed: warehouse - Mark Packed
    picked --> pending: warehouse - the goods go back to the racks, a note
    packed --> pending: warehouse - platform cancelled, a note
    packed --> shipping: warehouse - the handover scan
    shipping --> shipped: customer service
    shipping --> return: customer service, or the warehouse
    shipped --> completed: customer service
    shipped --> problem: customer service
    shipped --> lost: customer service
    shipped --> return: customer service, or the warehouse
    problem --> completed: customer service
    problem --> lost: customer service
    problem --> return: customer service, or the warehouse
    completed --> return: customer service, or the warehouse
    return --> return_completed: return warehouse - OrderReturnAccept, the stock back on its racks
    return --> lost: customer service
    pending --> cancel: OrderCancel (selling) - inventory returns the stock on OrderCancelled
    cancel --> [*]
    lost --> [*]
    return_completed --> [*]
```

### One RPC for every plain move — `OrderStatusChange`

Every edge above except two goes through **`OrderStatusChange(team_id, order_ids, to, note, forced, seen_statuses)`**
([one-status-change-for-every-plain-move](../../technical/frontend/warehouse_order_list_decision.md#one-status-change-for-every-plain-move)).
It replaced `OrderConfirm`, `OrderPick`, `OrderPack` and `OrderShip`, which only ever changed the status.
The two that keep their own RPC do more than move a status: `OrderCancel` checks the count first and announces the
cancel that gives the stock back and cancels the sale, and the return accept (`OrderReturnAccept`, [below](#the-return-warehouse-accepts-a-return--orderreturnaccept)) puts the
parcel back on the return warehouse's racks, notes the broken and missing units, answers the labels for borrowed lines
and announces the courier's charge.

### `OrderCancel` — the count first, then the status, then the event (backlog #10 slice 4)

The cancel **no longer releases the stock inside its own flow**. Inventory releases it when `OrderCancelled` reaches it
([inventory-returns-stock-on-order-cancelled](../../business/order/context_decision.md#inventory-returns-stock-on-order-cancelled)),
by the order's key K ([every-release-goes-by-the-key](../../business/order/context_decision.md#every-release-goes-by-the-key)).
What the person meets is unchanged: a stock count holding a rack the take came from still refuses the cancel, naming the
count, who started it and when, and the order stays pending
([a-cancel-still-meets-the-count-first](../../business/order/context_decision.md#a-cancel-still-meets-the-count-first),
[a-lock-stops-sales-and-cancels-too](../../business/inventory/opname_decision.md#a-lock-stops-sales-and-cancels-too)).

```mermaid
sequenceDiagram
    autonumber
    participant CS as customer service
    participant S as OrderCancel (selling)
    participant DB as orders, order_timeline_logs
    participant INV as inventory - in process
    participant PS as Pub/Sub order-cancelled

    CS->>S: team_id, order_id
    S->>DB: BEGIN, SELECT the order FOR UPDATE - pending only
    S->>INV: StockLockCheck(team, warehouse, K) - a read of inventory's own tables
    alt a count holds a rack the take came from
        INV-->>S: the count, in the warehouse's words
        S-->>CS: FailedPrecondition naming the count - nothing changed, still pending
    else nothing holds it
        S->>DB: status cancel + its timeline row, COMMIT
        S->>PS: OrderCancelled with idempotency_key K and warehouse_id
        S-->>CS: the cancelled order
        PS->>INV: inventory-order-cancelled - releaseByKey(team, K)
        Note over INV: a count that began after the check refuses the release - an error, redelivered until the count ends
    end
```

| | |
| --- | --- |
| the check | `StockPicker.StockLockCheck(ctx, team, warehouse, K)` → `*StockLock{SessionID, Reason}` or nil; the bridge (`cmd/app_development/stock_picker.go`) calls `inventory_v1.StockLockCheck`, which reads `idempotency_order_check` → the take (team-checked) → its rack rows → the open count snapshots. Inside the cancel's transaction, after the order row is locked and before its status moves |
| refused | `FailedPrecondition` whose message is the warehouse's own `CountedError` sentence — the same words the release used to refuse with, so the screen and the e2e read the same text. A check that could not be made refuses `Unavailable` (try again); nothing moves |
| no stock to check | an order with no warehouse or no key took none: no check, and the event carries an empty key, which inventory acknowledges |
| the event | `OrderCancelled` gains `idempotency_key` (6) and `warehouse_id` (7). Published after the commit; a failed publish is logged as *STOCK IS STILL TAKEN* with K — release it by hand (`OrderTransactionRelease`) — besides the revenue row it leaves |
| the race | a count planned between the check and the release is the decided fallback: the listener's release is refused by the lock itself, errors, and is redelivered until the count ends — proved in [inventory's race](../../../audits/services/inventory_service/concurrency/lock-order.md) |
| ⚠ the person is not told | the stock comes back a moment after the cancel answers; whether to say so on screen is the owner's open question (#10 Q11) — no message changed |

```mermaid
sequenceDiagram
    autonumber
    participant C as caller - warehouse or customer service
    participant S as OrderStatusChange
    participant DB as orders, order_timeline_logs

    C->>S: team_id, order_ids 1..200, to, note, the status each was read at
    Note over S,DB: ONE transaction for the batch
    S->>DB: SELECT ... WHERE id IN the batch, team_id or warehouse_id = the caller, ORDER BY id FOR UPDATE
    loop each order, in the order sent
        S->>S: is it still where the caller saw it, orderMoves - is from to to an edge, is it the caller's end, a note if back
        alt refused
            S-->>S: the reason, in words, and the order left as it was
        end
    end
    opt some leave pending past the confirm
        S->>DB: setOrdersStatus to processed - those orders confirmed first, one UPDATE and one INSERT
    end
    S->>DB: setOrdersStatus - one UPDATE of the movable orders, one INSERT of their history rows
    S-->>C: one result per order, in the order sent
    Note over S: after the commit - one OrderStatusChanged per history row, 16 at a time, a failure only logged
```

| | |
| --- | --- |
| the table | `orderMoves` in [order_transition.go](../../../backend/services/selling_service/selling_v1/order_transition.go), from → to → which end may make it, and whether it needs a note |
| which end the caller is | per order, from the scope: `team_id` = the order's `warehouse_id` is the warehouse, = its `team_id` is the selling team |
| a refusal | never blocks the rest and never fails the call: `moved: false` with a sentence (*"processed cannot move to shipping"*, *"only the warehouse moves …"*, *"a note is required …"*) |
| not the caller's order | refused as *"not one of this team's orders"*, with no status, so a caller cannot probe ids |
| `to: cancel`, `to: return_completed` | refused here: each has its own action |
| a note | required for a move back to `pending`; written to the history row with the move |
| `forced` | *Paksa Dikemas* ([a-warehouse-may-force-an-order-to-picked-without-scanning](../../business/inventory/order_decision.md#a-warehouse-may-force-an-order-to-picked-without-scanning), 🔄 *Stored as a mark*; #182): the move made without the item scan. Allowed only on a warehouse's `processed → packed` or `pending → packed` — any other move sent forced is refused for that order (*"only a pending or processed order moving to packed can be forced, not … to …"*), the selling side already by the edge's rule. Kept on the move's timeline row (`order_timeline_logs.forced`, 00058), which `OrderDetail` reads back (`OrderTimelineLog.forced`). A batch sent forced marks every order it moves, in its one transaction. The pick station, a row's status popup and *Ubah Langkah* send it; the import never does. Measured (`order_status_change_forced_perf_test.go`): the same four statements, 20 orders 7.7 ms plain / 7.2 ms forced, 100 orders 17.2 / 15.1 ms; the order page's read unchanged (7 reads 19.06 ms without the column, 19.12 ms with it, 6 queries each, the timeline an index scan of `order_timeline_logs_order_idx`). Race: a forced and a scanned move of one parcel at once — one moves, one packed row, marked as the winner sent it (`TestRace_OrderStatusChange_ForcedAgainstTheScan`) |
| past the confirm | `pending → picked` and `pending → packed` ([picked-stands-between-confirmed-and-packed](../../technical/frontend/warehouse_order_list_decision.md#picked-stands-between-confirmed-and-packed)) CONFIRM ON THE WAY: in the same transaction the order is moved into `processed` first, with its own history row by the same person (no note, never the forced mark) and its own event — so who confirmed an order, who is in charge of it, and how many were confirmed read the same whichever way it went. Two statements more for the batch, not per order: 20 orders 5.7 ms against 5.4, 100 orders 15 against 21 (`TestPerf_OrderStatusChange_PastTheConfirm`). Against a confirm of the same order at the same second: one confirm, one packed (`TestRace_OrderStatusChange_PastTheConfirmAgainstTheConfirm`) |
| `seen_statuses` | optional, by order id: the status the caller READ each order at. An order at another status by now is refused — *"it is picked now, not processed as when it was opened"* — and answers the status it is at. Without it two crew picking one order both go through: the first's `processed → picked` and the second's `picked → packed` are both edges, and the goods came off the racks twice (`TestRace_OrderStatusChange_TwoCrewPickOneOrder`). An order left out is not checked; the imports send none |
| two crew, one parcel, one second | the row lock serialises them: the second reads the status the first wrote and is refused as *"already shipping"* |
| the event | after the commit, one `OrderStatusChanged` per history row — one per moved order, two when it was confirmed on the way (from, to, actor, the timeline row) — the order metrics' feed ([the-status-changes-publish-nothing](../../business/order/order_statistic_metric_clarify.md#the-status-changes-publish-nothing)). Its `event_id` is `order-status-changed:<timeline row id>`, so a redelivery collides. Up to 16 publishes wait on the broker at once, so a 200-parcel handover is not 200 round trips in a row. A failed publish is logged and the move stands |
| a move INTO `return` | its event ALSO names the order's take (`take_transaction_id`, from `orders.transaction_id`, 0 = none), the selling team's return warehouse at the move (`return_warehouse_id`, 0 = none configured), the order's shop (`shop_id`) and its creator (`created_by_user_id`) — the last two for inventory's Return Stock ([return-stock-is-the-owners-fourteen-fields](../../business/analytic/rpc_provide_decision.md#return-stock-is-the-owners-fourteen-fields), built 2026-12-23, backlog #522) — for inventory's second subscription on the topic, `inventory-order-moved`, which keeps the order's return on the way for Analytic's Ongoing Stock and reads no selling table ([analytic-gains-an-assets-category](../../business/analytic/rpc_provide_decision.md#analytic-gains-an-assets-category)). The return warehouse is read ONCE per selling team of the batch, before the publishes fan out; a failed read is logged and the event goes out naming 0. Every other move leaves all four 0 — its event unchanged. `return → lost` ends the return on the way there |
| the save | one transaction of four statements for any batch, six when some of it is confirmed on the way ([a-batch-move-saves-in-one-transaction](../../technical/frontend/warehouse_order_list_decision.md#a-batch-move-saves-in-one-transaction)). Locked in **id order**, so two batches over the same orders queue rather than deadlock. A database failure rolls the batch back and every order answers *"could not be saved — try again"* |

### Who may move it, and why the scope differs

| Move | Scoped to | Because |
| --- | --- | --- |
| Create / Cancel | the **selling team** | the team that owns the order decides whether it stands |
| the return accept | **the warehouse holding the parcel** — any, for an order in `return` | only the person holding the goods can say they are here, and the parcel may come back to a warehouse that did not ship it ([both-cs-and-the-warehouse-can-return-an-order](../../business/order/context_decision.md#both-cs-and-the-warehouse-can-return-an-order)) |
| confirm, picked, Mark Packed, back to pending, the handover | the **order's warehouse** (#72) | the crew doing the work holds no role in the selling team |
| shipped, completed, problem, lost | the **selling team** | customer service reads the platform |
| a forced return | either | customer service claims it, or the warehouse forces it |

**This asymmetry is the design, not an inconsistency.** A picker is a member of the warehouse, not of
the shop whose order they are packing, so the warehouse's moves carry the **warehouse** as their
`use_scope` field. Another team's order reads as refused-not-ours, never PermissionDenied, so a crew
cannot discover that an id belongs to someone else's building.

### Every move leaves a step — the order's timeline (`order_timeline_logs`)

The lifecycle above is drawn as states, but a state is a fact about *now*. Nothing in `orders` could
say **when** an order was confirmed, **how long** it then sat before the crew picked it, or **who** did
either — the row carries `status`, `created_at` and `updated_at`, and no actor at all. So each
transition appends a row to `order_timeline_logs`, saying which side made it
([order-timeline-logs-replaces-order-events](../../business/order/context_decision.md#order-timeline-logs-replaces-order-events)),
and the detail page reads those — the status rows in its **Timeline**, the note rows in *Catatan*.

**The append happens at the single choke point**, not in the handlers:

```mermaid
sequenceDiagram
    autonumber
    participant H as OrderCancel (selling) / OrderStatusChange (either end)
    participant S as setOrdersStatus
    participant O as orders
    participant E as order_timeline_logs

    H->>S: (tx, the orders and the side each move is from, newStatus, eventActor(ctx), note)
    Note over S: one now := time.Now() for everything below
    S->>O: UPDATE status, updated_at WHERE id IN the batch
    S->>E: INSERT one row per order - status=newStatus, from, actor, note, created_at=now
    S-->>H: order updated in memory too
```

- **One clock, one moment.** The status stamp, the row's `created_at` and the domain event a caller may
  publish afterwards all read the same `now`. Two clock reads for one fact would file a midnight
  transition on different days depending on who looked.
- **`placeOrder` appends its own `pending` row, from `selling`**, so an order typed into the form and one
  promoted from a draft start the same timeline — the two doors cannot differ.
- **A note is a row with no status** ([a-note-is-a-timeline-row](../../technical/frontend/order_detail_decision.md#a-note-is-a-timeline-row)),
  never edited and never deleted. Two writers, neither through `setOrdersStatus` — a note moves nothing:
  - `placeOrder` writes the form's trimmed note, when there is one, in the SAME INSERT as the `pending` row: from
    `selling`, by the person placing the order, at the order's own `created_at` — so it reads straight after `pending`.
  - `OrderNoteCreate(team_id, order_id, note)` appends one from either end, `from` following the scope (the order's
    team `selling`, a team that is both ends included, its warehouse `warehouse`, any other team NotFound). A
    single-table insert after a scoped read — no lock, no transaction.
- **The actor is `eventActor(ctx)` — 0 when unidentifiable, and that never fails the call.** This is a
  deliberate contrast with `draftAuthor`, which refuses the request outright: a draft is personal, so an
  unidentifiable caller has no correct answer to receive, whereas an event is a byproduct and the
  record-keeping must not be able to veto the work.
- **`OrderDetail` is the only RPC that returns them** (`timeline_logs`), preloaded by `created_at`, then `id`.
  `OrderList` stays a summary: a page of 20 orders carrying 20 whole lifecycles is a list that grows with history.

See [database-schema.md](../../database-schema.md) for the table, and why the status column is kept beside the
timeline rather than replaced by it.

### Picking does NOT move stock

The stock was deducted when the order was **placed** (#149, "deduct at placement" — the choice that
makes oversell impossible). Picking records that a person is collecting what the system already
committed. **There is no inventory call in the pick move and there must not be one** — a second deduction
would take the goods twice.

### The cancel window (#70/#150)

Cancel is allowed from **`pending` only**, and the stock goes back **exactly where it came from** — same racks, same
batches, because inventory's release on `OrderCancelled` (`releaseByKey`, by the order's key) reverses the take's own
ledger rows rather than trusting quantities (a-rollback-reverses-its-log-rows).

A `processed`, `picked` or `packed` order is first handed back to `pending` by the warehouse — the moment the goods
are unpacked and re-shelved — so the stock a cancel returns is really on a shelf. **After the handover a
cancel is refused**: putting the stock back then would book goods onto a shelf while they are on a
courier's van; the count would say something untrue until a human noticed. What comes back
after shipping is a **return** — a different event, with different money — and calling it a cancel
would hide that rather than record it.

> The hand-back to `pending` is what keeps the shelf honest: the books return the goods only once a
> person has put them back. Re-shelving onto a different rack is `RackMove`'s job (#136).

<a id="the-warehouse-accepts-a-return--orderreturnaccept"></a>

## The return warehouse accepts a return — `OrderReturnAccept`

`return` is a **claim** that the goods are coming back; `return_completed` is the goods **in the warehouse's hands**
([the-accept-is-the-status-return-completed](../../business/order/context_decision.md#the-accept-is-the-status-return-completed)).
The move between them is the **selling team's return warehouse**'s own RPC, and it carries the **stock half**
([inventory/return_decision.md](../../business/inventory/return_decision.md)): per line the broken and missing units,
the crew's optional note and the racks of the sound units, put back on the shelf by inventory's
[`OrderTransactionReturn`](../inventory_service/rpc.md#an-order-comes-back--ordertransactionreturn) through the
in-process `StockPicker.ReturnStock` seam (`cmd/app_development/stock_picker.go`) — **before** the status moves.

```mermaid
sequenceDiagram
    autonumber
    participant W as the crew - the Accept Return page
    participant S as OrderReturnAccept
    participant DB as orders, order_items, team_return_configurations, product_return_maps
    participant P as product_service - ProductByIds
    participant I as inventory - OrderTransactionReturn, in process
    participant B as Pub/Sub - order-return-accepted
    participant L as liability_service
    participant IR as inventory_service - returns on the way

    W->>S: team_id = the accepting warehouse, order_id, lines - broken, missing, note, racks - courier charge and its note
    S->>S: the root team - InvalidArgument
    S->>DB: the order and its lines WHERE id, and in return or read by the caller - not locked
    S->>S: the selling team - PermissionDenied, not return - FailedPrecondition
    S->>DB: the selling team's return warehouse, read now
    alt not the accepting warehouse, or none
        S-->>W: FailedPrecondition - this return goes to Gudang C, or the team has none - nothing written
    end
    S->>S: every line once, broken + missing within it, racks holding exactly the sound units - InvalidArgument
    S->>DB: the selling team's maps of the lines' products
    S->>P: one call - each line's owner, and each mapped own product's code
    alt a borrowed line with no map, or no take recorded
        S-->>W: FailedPrecondition - nothing written
    end
    S->>I: the take, per line its sound units on racks, broken, missing, note - the return warehouse's scope
    alt inventory refuses - a count holds a rack, a rack of another building
        I-->>S: FailedPrecondition or InvalidArgument
        S-->>W: the refusal as it came - the order stays in return
    end
    I-->>S: the return transaction and its door rows - once per take, a retry answers the first
    Note over S,DB: ONE transaction
    S->>DB: the order FOR UPDATE, re-check return - a second accept waits here, then is refused
    S->>DB: UPDATE status return_completed and return_transaction_id, INSERT the accept row - charge note, accepting_warehouse_id
    opt broken or missing units
        S->>DB: INSERT one note row from warehouse - each missing and broken product, how many, the crew's note
    end
    S-->>W: the order, and the labels to print for borrowed lines - one per sound unit
    S->>B: OrderReturnAccepted - after the commit, a failure only logged
    B->>L: liability-order-return-accepted - a charge above 0 posts return_incidental_fee, keyed by the order
    B->>IR: inventory-order-return-accepted - the order's return on the way ends at the accept's instant
```

| | |
| --- | --- |
| who | **the selling team's configured return warehouse**, read at this moment from `team_return_configurations` ([only-the-return-warehouse-accepts-a-return](../../business/order/context_decision.md#only-the-return-warehouse-accepts-a-return), [the-return-warehouse-is-read-when-the-return-happens](../../business/order/context_decision.md#the-return-warehouse-is-read-when-the-return-happens)) — `ROOT`, `ADMINISTRATOR`, `WAREHOUSE_OWNER`, `WAREHOUSE_ADMIN`, `WAREHOUSE_STAFF`, scoped on it. Any other warehouse is `FailedPrecondition` *"this return goes to Gudang C — only the selling team's return warehouse accepts it; the parcel waits here until it is carried there"* (the name read through the `TeamNamer` seam, `liabilityTeamNames`); a team with none, *"the selling team has no return warehouse"*. An order in any other status reads `NotFound` unless the caller reads it ([orderReaders](#a-return-reads-to-its-return-warehouse--orderreaders)); the order's own selling team is `PermissionDenied`; the root team `InvalidArgument` |
| where | the accepting warehouse is written on the `return_completed` row, `order_timeline_logs.accepting_warehouse_id`, and travels as `OrderReturnAccepted.warehouse_id` ([the-accept-records-where-it-was-accepted](../../business/order/context_decision.md#the-accept-records-where-it-was-accepted)) — now always the return warehouse |
| from | `return` only. A parcel whose order is not claimed is forced to `return` first ([a-forced-return-follows-the-status-move](../../business/order/context_decision.md#a-forced-return-follows-the-status-move)); an accepted one answers *"this return is already accepted"* |
| the lines | `lines` (field 6; `missing_lines` is reserved): **every** line of the order once, each `broken` + `missing` within its quantity, and `placements` — racks of this warehouse, each once — holding exactly `quantity − broken − missing` ([the-return-accept-page-is-accepted](../../business/inventory/return_decision.md#the-return-accept-page-is-accepted)). `note` (≤ 200) only matters on a line with broken or missing units |
| the stock half | `StockPicker.ReturnStock` → inventory's `OrderTransactionReturn`, called **before** the lock and the move: a refusal there refuses the whole accept and the order stays `return`. It is **once per take** (`order_return_checks`), so an accept whose move failed after the stock went in is retried to the same transaction. An order with no `transaction_id` (placed before takes were recorded) is refused plainly: *"this order has no stock take recorded…"* ([revamp-has-no-real-orders-yet](../../business/order/context_decision.md#revamp-has-no-real-orders-yet)) |
| `return_transaction_id` | the return's inventory transaction, on the order beside `transaction_id` (selling `00049`, nullable, no FK — another service's id) and on the wire as `Order.return_transaction_id` |
| broken / missing | inventory's door rows, the **selling team's** — never the warehouse's payable, claim or Inventory Lost ([a-short-return-is-missing-at-the-door](../../business/inventory/return_decision.md#a-short-return-is-missing-at-the-door), [a-broken-returned-unit-is-thrown-away-at-the-door](../../business/inventory/return_decision.md#a-broken-returned-unit-is-thrown-away-at-the-door)) — named on ONE note row from the warehouse at the accept's moment, for customer service's platform claim: *"Missing from the returned parcel: 1 × KPH-M Kaos Polos Hitam. Broken, thrown away: 1 × TOP-01 Topi Rajut (sobek di jahitan)"* ([a-return-door-row-carries-an-optional-note](../../business/inventory/return_decision.md#a-return-door-row-carries-an-optional-note)) |
| a borrowed line | a line whose owner is known and is not the selling team. It comes back as the mapped own product (inventory relabels it, [a-returned-borrowed-unit-is-relabelled-at-the-accept](../../business/order/context_decision.md#a-returned-borrowed-unit-is-relabelled-at-the-accept)) and answers a label per **sound** unit; `OrderDetail` answers the same labels (`return_labels`) while the order is in `return`, so the page shows the code to print before the accept. An unmapped one refuses the whole accept ([a-return-never-clones-a-product](../../business/order/context_decision.md#a-return-never-clones-a-product)) |
| the courier | `courier_charge` (a double, frozen exact; 0 = none) and its note, optional ([the-couriers-charge-note-is-optional](../../business/balance/context_decision.md#the-couriers-charge-note-is-optional), #146 — `errReturnChargeNoteMissing` is gone): the accept row's note *"Courier charge Rp 15.000: ongkir retur"*, or *"Courier charge Rp 15.000"* with no note, carried by `OrderReturnAccepted`, posted by liability ([liability_service](../liability_service/rpc.md#the-courier-at-a-return--chargereturncourier)) |
| the override | `is_override` on both rows it writes, and `actor_is_override` on the event |
| no call under the lock | the catalogue and the stock half are read/written before the order's lock; the lines and maps cannot change under them, and the status is re-read under the lock |
| the event | `OrderReturnAccepted` on `order-return-accepted`, `event_id` = `order-return-accepted:<order_id>` — terminal, so once. Three consumers, each its own subscription: selling's fold (Return Arrived), liability's courier charge and inventory's return on the way, which it ends (`inventory-order-return-accepted`) |
| two crew, one parcel | ✅ safe — the stock half stocks the parcel once (the take's row lock + `order_return_checks`) and the order's row lock refuses the second move: 8 accepts at once over the real stack leave one return transaction, the units on the rack once, one `return_completed` row (`cmd/app_development/order_return_accept_race_test.go`); 8 at the selling side alone, and the shipping warehouse racing the return warehouse 4 + 4, one accept at the return warehouse (`order_return_accept_race_test.go`) |
| cost | 11 queries, 3.9–4.8 ms over 50 000 orders with the stock half faked, every read an index scan (`order_return_accept_perf_test.go`) — over the 5-statement line by the count alone, no fix proposed: [OrderReturnAccept.md](../../../audits/services/selling_service/performances/OrderReturnAccept.md); the stock half is 20 statements flat for 1 and 20 lines, 7.7 / 15.3 ms ([OrderTransactionReturn.md](../../../audits/services/inventory_service/performances/OrderTransactionReturn.md)) |
| ⚠ not built | **a way for a stale-label warehouse to FIND the order** — moot for the accept now (only the return warehouse accepts), but its Receive a Return search finds nothing for an order it neither shipped nor receives; a screen showing where a return was accepted (it is on the wire); a reprint of the labels after the page |

### A return reads to its return warehouse — `orderReaders`

Every read of an order — `OrderList`, `OrderStat`, `OrderExport`, `OrderCreatorList`, `OrderDetail` — shares one
condition, `orderReaders`: the order's selling team, its warehouse, and **narrowly** the selling team's configured return
warehouse, for an order in `return` or `return_completed` only — read from `team_return_configurations` at that moment
([the-return-warehouse-is-read-when-the-return-happens](../../business/order/context_decision.md#the-return-warehouse-is-read-when-the-return-happens)).
It is how the pick queue's **Returns** tab lists the parcels coming back to a warehouse that never shipped them, and how
the pick screen opens one to accept it. Nothing else of that team's is read, and nothing it may WRITE changes.

```mermaid
flowchart LR
  O["an order of Toko Melati - ships from Gudang Cabang"] --> E["Melati and Gudang Cabang read it - always"]
  O --> R{"in return or return_completed?"}
  R -->|"yes"| C["Gudang Pusat reads it too - Melati's configured return warehouse"]
  R -->|"no"| N["Gudang Pusat reads NotFound"]
```

| | |
| --- | --- |
| the SQL | `team_id = @team OR warehouse_id = @team OR (status IN ('return','return_completed') AND team_id = ANY(ARRAY(SELECT team_id FROM team_return_configurations WHERE warehouse_id = @team)))` — `ANY(ARRAY(…))`, an InitPlan computed once, so the arm is an index condition |
| the index | `orders_return_team_idx` (selling `00034`) — `(team_id) WHERE status IN ('return','return_completed')`. Without it the third arm read every order of the configured teams and the planner chose a sequential scan of the table (9 ms over 50 000); with it the three arms are one BitmapOr, 2–4 ms — the two-arm scope's own figure (`TestPerf_OrderList_ReturnWarehouse`) |
| the stale label | a third warehouse reads nothing of the order; it can accept it by id, and after the accept it still reads nothing — a gap, above |

### A warehouse reads no seller money — `orderToProto(o, reader)` (2026-12-21, #503)

Every answer carrying an order is mapped AS ITS READER READS IT ([a-warehouse-sees-no-seller-money](../../business/order/order_statistic_metric_decision.md#a-warehouse-sees-no-seller-money)): the root team and the order's own selling team get its money, anyone else — the warehouse shipping it, its return warehouse — gets it unset. Decided per order (`readsSellerMoney`, `order_seller_money.go`), so no team type is asked of team_service.

```mermaid
flowchart LR
  o["an order of team 2"] --> q{"the reader"}
  q -->|"root or team 2"| m["goods_cost, total_cost, platform_total, income_breakdown, the lines' money - sent"]
  q -->|"its warehouse, its return warehouse"| n["all of it unset - warehouse_fee still sent"]
```

| read | for a warehouse |
| --- | --- |
| `OrderList`, `OrderDetail`, `OrderCancel`, `OrderReceiptUpdate`, `OrderShopUpdate`, `OrderCreate`, `OrderReturnAccept` | `orderToProto(o, reader)`: `goods_cost`, `total_cost`, `platform_total` 0, `income_breakdown` absent; each line's `unit_cost` 0 and `total`, `unit_cost_with_markup`, `markup_total` absent. `warehouse_fee`, the lines and their quantities stay |
| `OrderList` sorted by TOTAL or PLATFORM TOTAL | `InvalidArgument` when the page holds an order whose money the reader does not read (`refuseMoneySortOfOthers`) |
| `OrderStat` | the counts and units as before; `value`, `mp_value`, `goods_cost`, `fees`, `margin_unknown` and `revenue_30d` sum only the reader's own orders (`FILTER (WHERE sellerMoneyRows)`) — 0 for a warehouse |
| `OrderExport`, seller view | Goods cost and Platform total empty on a row the reader did not sell; Warehouse fee written |

Pinned by `order_seller_money_test.go`; OrderStat's FILTER timed old vs new in one process — noise (team 50k 151.4 → 153.1 ms).

### Which order a return's batch came back from — `OrderIDsByReturnTransactions` (2026-11-16)

Inventory's batch screens name a batch a return minted *Retur · order #<id>* and open `/warehouse-orders/:id`
([a-returns-batch-opens-its-order](../../technical/frontend/batches_decision.md#a-returns-batch-opens-its-order)). The
batch knows its `return` transaction; the order naming it is selling's — `orders.return_transaction_id`, written above.
`selling_v1.OrderIDsByReturnTransactions(ctx, db, ids)` (`order_ids_by_return.go`) answers it: a PLAIN function over
selling's own table, called by the composition root's `SellingOrders` adapter once per page of batches (the flow:
[inventory's rpc.md](../inventory_service/rpc.md#batchlist--batchdetail--a-returns-batch-names-its-order-2026-11-16)).

**A found naming a lost order** (2026-11-18, [a-found-lost-parcel-is-a-found-stock-in](../../business/order/context_decision.md#a-found-lost-parcel-is-a-found-stock-in)):
the same adapter reads the order a found report names — `selling_v1.FoundOrderOf(ctx, db, id)` (`order_found.go`): its
team, warehouse, status and take, nothing of its money — and writes the warehouse's note on its timeline naming the
request, `selling_v1.RecordFoundNote(ctx, tx, …)`, inside INVENTORY's report transaction. The note moves no status:
the order stays `lost` ([lost-is-final](../../business/order/context_decision.md#lost-is-final)) and reads as any note
from the warehouse, by the reporter (`TestFoundOrder_ReadsTheOrderAndNotesTheFoundWhileItStaysLost`). The flow:
[inventory's rpc.md](../inventory_service/rpc.md#a-found-naming-a-lost-order).

| | |
| --- | --- |
| answers | `return transaction → order id`; a transaction no order names is absent. Order ids only — no money, no status |
| no RPC | the caller is inventory's own policed read, scoped to the warehouse holding the batches; a `*Service` dep would close a Wire cycle (selling takes stock through inventory), so it is `ProductHasHistory`'s shape |
| the index | selling `00050` `orders_return_transaction_idx` — `(return_transaction_id) WHERE return_transaction_id IS NOT NULL`: 200 transactions over 200 000 orders 43 ms → 0.62 ms |
| ⚠ the link's page | `/warehouse-orders/:id` reads through `orderReaders`, whose return-warehouse arm is the team's return warehouse NOW — a warehouse that accepted a return and was since replaced as the team's return warehouse opens the order as NotFound. Not changed here |

---

## The create form asks before it takes — `StockTakeQuote` (#90, an-order-is-costed-at-what-leaves-the-shelf)

`OrderCreate` draws the goods in the same transaction that writes the order, so **not enough stock is
not a warning — it is a failed order**. Before this, the person typing found that out from a red error
after filling in the customer, the address and every line.

The order form and the draft page read `inventory.v1.InventoryService/StockTakeQuote` for the lines on them — each
product once, its quantities summed — whenever a warehouse is chosen and once a quantity settles. One answer carries
both halves: what the warehouse holds against each line (the stock column, the short-line alert) and **what those units
cost as the take would draw them**, the owner's batches oldest first
([an-order-is-costed-at-what-leaves-the-shelf](../../business/order/context_decision.md#an-order-is-costed-at-what-leaves-the-shelf)).
Each line's HPP, its split over two batches, the invoice, the margin and the warehouse fee's preview all follow from it.
*(It replaced `StockAvailability` + `StockCost` on these two pages, 2026-10-23; `StockCost`'s average values the stock
that stays, and no order reads it.)*

```mermaid
sequenceDiagram
    autonumber
    participant CS as CS person
    participant UI as order-create
    participant INV as inventory_service
    participant SELL as selling_service

    CS->>UI: pick a warehouse, pick products, type quantities
    UI->>INV: StockTakeQuote(team, warehouse, lines) — once the quantity settles
    INV-->>UI: per product - available, enough, cost of the draw, its batches oldest first
    Note over UI: a product on two lines is asked for as their sum,<br/>because the take draws it once per order
    alt a line asks for more than is there
        UI-->>CS: line goes red, its HPP unknown, Create is disabled
    else it fits
        UI-->>CS: HPP per line, e.g. 1 x Rp 8.000 + 1 x Rp 9.500, invoice, margin, fee
        CS->>UI: Create
        UI->>SELL: OrderCreate
        SELL->>INV: OrderTransactionCreate - under the order's key K, before the order row
        INV-->>SELL: the draw it really made, or insufficient
        SELL-->>UI: the order, frozen at that draw, or the refusal
    end
```

**The quote is ADVISORY. The take remains the authority** — two people can place orders against one
shelf in the same second, so anything read beforehand is already historical. If another order takes the same units
first, the order freezes the draw its own take made; the preview is never charged.

### What it reads

The take's own selection, read-only — see
[inventory_service: StockTakeQuote](../inventory_service/rpc.md#stocktakequote--what-the-take-would-draw). The
product's owner's batches in the warehouse, the rows the order's take counts and draws (`inventory_ledgers.ReadBatches`
is `LockBatches` without the lock), and the take's refusals of a borrowed line (private, below its reserve) read as
nothing available.

## The warehouse prices the order, and the order keeps the price — `WarehouseFeeCalculate` (step 3)

Step 3 of [the-flat-rate-is-dropped-last](../../business/teams/warehouse/context_decision.md#the-flat-rate-is-dropped-last):
`placeOrder` — behind `OrderCreate`, the one door for a typed order and a promoted draft alike — asks warehouse_service what the fulfilling
warehouse charges for the order's goods, and freezes the answer as `orders.warehouse_fee`. The order form asks the same
RPC while the order is typed, on the quote's goods cost, so the figure on screen is the figure kept.

✅ *(2026-10-23)* **Every money figure is frozen from ONE draw — the take's**
([an-order-is-costed-at-what-leaves-the-shelf](../../business/order/context_decision.md#an-order-is-costed-at-what-leaves-the-shelf)).
Each line's `unit_cost` and `total`, the header's `goods_cost`, the fee's basis and `total_cost` all come from what the
take answers, inside the order's transaction. Nothing reads the shelf's average before the take any more.

🔄 *(2026-10-23, the alignment pass)* **The basis is `goods_cost` = Σ the lines' frozen `total`** — a borrowed line WITH
its owner's markup ([the-fee-is-priced-on-goods-cost](../../business/teams/warehouse/context_decision.md#the-fee-is-priced-on-goods-cost),
[the-cross-charge-lives-on-the-line](../../business/order/context_decision.md#the-cross-charge-lives-on-the-line)). The
first build priced it on the drawn cost without the markup (the build's `cogs`); selling `00027` renamed the column and
`placeOrder` now sums the totals. The form's preview (`goodsCostOf`) adds each borrowed line's own markup the same way.

```mermaid
sequenceDiagram
    autonumber
    participant UI as order form
    participant SELL as selling_service
    participant INV as inventory_service
    participant WH as warehouse_service

    UI->>INV: StockTakeQuote — each line's draw, the preview
    UI->>WH: WarehouseFeeCalculate(team, warehouse, the quote's goods cost) — the preview
    WH-->>UI: the fee, or FailedPrecondition — Save stays off
    UI->>SELL: OrderCreate
    SELL->>SELL: each line's owner, then every borrowed line's return map — see the return map
    SELL->>SELL: credit check — before the transaction
    SELL->>INV: take the stock — under the order's key K, before the transaction (slice 3)
    INV-->>SELL: the transaction id, and per product the draw's cost, unit cost, and total with the product's markup
    SELL->>SELL: open tx, insert the order header with K, transaction_id and goods_cost = the exact sum of the lines' totals, its first timeline row, plus the typed note as its first note row
    SELL->>WH: WarehouseFeeCalculate(team, warehouse, goods_cost) — in-process, inside the tx
    alt the warehouse never set its fee, or cannot be reached
        WH-->>SELL: FailedPrecondition naming it, or an error
        SELL->>SELL: roll the tx back
        SELL->>INV: release the take by K, then publish InventoryTxCancel — the compensation
        SELL-->>UI: the same refusal — no order, the stock back on the shelf
    else priced
        WH-->>SELL: the fee
        SELL->>SELL: UPDATE the header's warehouse_fee and total_cost, insert the lines, commit
        SELL-->>UI: the order, its cost and fee frozen from the one draw
    end
```

| | |
| --- | --- |
| the basis | `goods_cost` — Σ the lines' frozen `total` (the draw's cost plus, on a borrowed product, its owner's markup), exact — never rounded ([the-fee-is-priced-on-goods-cost](../../business/teams/warehouse/context_decision.md#the-fee-is-priced-on-goods-cost), [an-order-is-costed-at-what-leaves-the-shelf](../../business/order/context_decision.md#an-order-is-costed-at-what-leaves-the-shelf)). A line the take named no draw for adds 0, so a percent warehouse charges its floor on it |
| when | AFTER the take, inside the order's transaction — its basis is the draw, which exists only once the take answers. The fee is warehouse_service's to compute, never selling's ([warehouse-prices-balance-records](../../business/teams/warehouse/context_decision.md#warehouse-prices-balance-records)), so it is asked rather than worked out from a rate read earlier. A refusal fails the transaction and the compensation releases the take — the owner's own flow ([a-warehouse-with-no-rate-takes-no-orders](../../business/teams/warehouse/context_decision.md#a-warehouse-with-no-rate-takes-no-orders) *"the take is rolled back like any failed step"*). The form refuses such a warehouse before Create, so it is the rare path |
| the header | inserted AFTER the take (slice 3), with its `goods_cost` from the draw; `warehouse_fee` and `total_cost` (= the two added) are written by one UPDATE of that row once priced, in the same transaction — no reader sees the order without them |
| concurrency | the fee read takes no lock; the order's KEY SHARE on its shop is held across it. The take is no longer inside the transaction (slice 3) — [lock-order](../../../audits/services/selling_service/concurrency/lock-order.md) |
| the refusal | `FailedPrecondition`, the warehouse's own sentence passed through unchanged ([a-warehouse-with-no-rate-takes-no-orders](../../business/teams/warehouse/context_decision.md#a-warehouse-with-no-rate-takes-no-orders)). An unreachable warehouse_service is `Unavailable` — no order at a fee nobody computed |
| the wiring | `selling_v1.WarehouseFeePricer`, adapted in the composition root (`warehouse_fee_pricer.go`) to the handler itself |
| the event | `OrderPlaced.warehouse_fee` carries the frozen fee as stored (step 4, [the-event-carries-the-warehouse-fee](../../business/teams/warehouse/context_decision.md#the-event-carries-the-warehouse-fee)); liability posts it and reads no rate. Unset only for an order placed before fees were frozen |

## One line per product, and the take's refusal as it came — `placeOrder` (both doors)

**A product named on two lines is merged into ONE order line** before anything else reads the lines. The order form
adds a bundle's products as ordinary lines, so the same product can arrive once by hand and once from a bundle; a
draft's two rows can map to one product. The order keeps only product lines
([the-order-keeps-only-product-lines](../../business/product/product_bundle_decision.md#the-order-keeps-only-product-lines)),
the take refuses a product listed twice, and every money figure of a line is the take's one draw
([an-order-is-costed-at-what-leaves-the-shelf](../../business/order/context_decision.md#an-order-is-costed-at-what-leaves-the-shelf)) —
so `placeOrder` folds them, quantities summed, and stores the one line. In the server, so every door and every client is
covered.

**A refused take reaches the caller as the take answered it** — its Connect code and its detail —
inventory's `InventoryServiceError`, case `order_transaction_refused` (the reason and every line it names; #527, it was
the `OrderTransactionRefusal` detail), passed on unchanged, so it keeps inventory's wrapper. It used to be wrapped as a database error and reach the form as
`Internal`. The order form and the draft page decode the detail and name the reason and the products.

```mermaid
sequenceDiagram
    autonumber
    participant UI as order form or draft page
    participant SELL as selling_service placeOrder
    participant INV as inventory_service take

    UI->>SELL: lines - Kopi x 2 by hand, Kopi x 1 from a bundle
    SELL->>SELL: validate each line, then merge by product - Kopi x 3, the price never compared
    alt two lines of one product disagree on product code or name
        SELL-->>UI: InvalidArgument naming the product - nothing checked, nothing taken
    else merged
        SELL->>SELL: owners, return maps, credit - on the merged lines
        SELL->>INV: take - Kopi x 3, one line
        alt refused - short stock, a borrowed product private or below its reserve
            INV-->>SELL: FailedPrecondition with InventoryServiceError order_transaction_refused
            SELL->>INV: release by the key
            SELL-->>UI: the same error - code and detail unchanged
            UI-->>UI: the reason, and each named line - Kopi wants 3, the warehouse holds 1
        else drawn
            INV-->>SELL: one draw for Kopi
            SELL->>SELL: store ONE line - Kopi x 3, its cost, cost with markup, markup and total from that draw
        end
    end
```

| | |
| --- | --- |
| merged on | the product id. The merged line keeps the first line's product code and name, and the request is not modified |
| the price | **not compared, and not read** ([an-order-line-carries-no-marketplace-price](../../business/order/context_decision.md#an-order-line-carries-no-marketplace-price)). Every money field of a line is stamped from the take after the merge, and a line has no price of its own (`unit_price` was dropped by `00028`). So two draft rows of one product at two marketplace prices promote as ONE line and lose nothing: the prices stay on the draft's rows |
| refused instead | two lines of one product under a different `product_code` or `name` — merging would keep one label and drop the other. The form never sends that (the catalogue's label, per product) and Promote reads one catalogue snapshot per product, so only a client sending one product under two labels to `OrderCreate` meets it |
| the form's totals | the order form and the draft page sum their money **per product** (`byProduct`), so a product on two lines is costed as one draw — the figures on screen are the ones the order stores. The rows themselves still show where each came from |
| passed through | any Connect error the take answers with — its code, message and details. A take that never answered in its own terms (not a Connect error) is still `Internal` |
| the release | unchanged: a refused take is still released by its key, as every failed placement is |

## A team with no return warehouse places nothing — `placeOrder` (2026-11-11)

Order create refuses a team that has **no `team_return_configurations` row**
([create-refuses-a-team-with-no-return-warehouse](../../business/order/context_decision.md#create-refuses-a-team-with-no-return-warehouse),
rollout step 3 — switched on once the dev teams had one). Nobody could accept such a team's return
([only-the-return-warehouse-accepts-a-return](../../business/order/context_decision.md#only-the-return-warehouse-accepts-a-return)),
so it is stopped at the door, not at the return. The request names no return warehouse and the order stores none
([the-return-warehouse-is-read-when-the-return-happens](../../business/order/context_decision.md#the-return-warehouse-is-read-when-the-return-happens)).

```mermaid
sequenceDiagram
    autonumber
    participant UI as order form or draft page
    participant SELL as selling_service placeOrder
    participant DB as selling DB
    participant TEAM as team_service names

    UI->>SELL: OrderCreate - typed, or a draft's Promote
    SELL->>SELL: the key, the request, the lines merged, the shop gate
    SELL->>DB: team_return_configurations - this team's row
    alt no row
        SELL->>TEAM: TeamNamer - the team's name, in process
        SELL-->>UI: FailedPrecondition - Toko Melati has no return warehouse set, set it on Settings
        UI-->>UI: the sentence under Create, the form as typed, a draft kept
    else a row - any warehouse
        SELL->>SELL: owners, return maps, credit, the take, the order
    end
```

| | |
| --- | --- |
| where | `placeOrder` → `requireReturnWarehouseToOrder` (`order_place.go`): after the request's checks and the shop gate (a shop that is not the caller's stays `NotFound`), before the owner lookup, the credit check and the take — a refused team costs one indexed read and moves nothing |
| who | every team that orders — the typed form and a draft's Promote are this one door. `OrderDraftPush` is not an order create: a draft of a team with none still lands, and its Promote is refused |
| the refusal | `FailedPrecondition` *"Toko Melati has no return warehouse set — set it on Settings › Return Warehouse before creating an order"* — the team named through the `TeamNamer` seam (*"team #14"* when it cannot be named). The order form shows it under Create (`order-create-error`) and keeps what was typed |
| what passes | a row naming ANY warehouse ([a-team-may-pick-any-return-warehouse](../../business/order/context_decision.md#a-team-may-pick-any-return-warehouse)) — not necessarily the one the order ships from |
| before the transaction | as the decision places it. Safe there: a row is never deleted (`TeamReturnConfigurationSet` only inserts or moves it; nothing else writes the table), so *"has one"* cannot turn false before the commit — [lock-order](../../../audits/services/selling_service/concurrency/lock-order.md) |
| tests | `order_create_return_warehouse_test.go` — refused without (the message, no take, no order) and placed once set, any warehouse passes, a Promote refused with its draft kept, the id fallback; e2e `the_order_needs_a_return_warehouse.spec.ts` |

## The courier is a channel id, and no order goes without one — `placeOrder` (2026-11-06)

`orders.shipment_channel_id` and `order_drafts.shipment_channel_id` (selling `00044`) replace the courier CODE the
bridge stored ([the-old-catalogue-bridges-by-code](../../business/shipment/context_decision.md#the-old-catalogue-bridges-by-code)).
The id is shipment_service's and OPAQUE here
([shipment-channel-is-an-id-into-shipment-service](../../business/order/context_decision.md#shipment-channel-is-an-id-into-shipment-service)):
selling stores it and nothing else about the channel
([the-channel-name-is-not-frozen](../../business/order/context_decision.md#the-channel-name-is-not-frozen)), and every screen
names it through `ShipmentChannelByIds`, which answers a deleted channel too, flagged. Create refuses an order with none
([no-order-without-a-courier](../../business/order/context_decision.md#no-order-without-a-courier)).

```mermaid
sequenceDiagram
    autonumber
    participant APP as third-party app
    participant UI as order form
    participant SELL as selling_service
    participant SHIP as shipment_service

    APP->>SHIP: ShipmentChannelList - the ids it maps onto
    APP->>SELL: OrderDraftPush - shipment_channel_id, or 0 when it could not map the courier
    UI->>SELL: OrderCreate - shipment_channel_id from the picker, seeded from the draft
    alt shipment_channel_id is 0
        SELL-->>UI: InvalidArgument - an order must say which courier carries it, nothing taken
    else a channel id
        SELL->>SELL: validate, then the take and the row - the id stored as sent, never looked up
        SELL-->>UI: the order, with its shipment_channel_id
    end
    UI->>SHIP: ShipmentChannelByIds - the badge names the courier at read time
```

| | |
| --- | --- |
| the rule | `orderPlacement.validate` (`errOrderNoCourier`) — both doors, before the shop, the owners and the take. The request carries no `gt = 0`, so the refusal names what is missing, as `platform_total`'s does |
| looked up | never — the id is opaque here; the picker (`ShipmentChannelSelect`) offers live channels only |
| a draft | may hold 0 (the app could not convert the platform's courier). Push writes it unless a person touched `shipment_channel_id`; `OrderDraftUpdate.shipment_channel_id` (optional) sets it and marks it |
| the filters | `OrderListFilter.shipment_channel_id` / `OrderStatFilter.shipment_channel_id` — 0 = any, an equality ANDed with the scope (≈6 ms over 50 000 orders, `TestPerf_OrderList_Courier`) |
| the file | `OrderExport`'s courier column is the channel's CODE, through `OrderExportStore.ChannelCodes` (composition root → `ShipmentChannelByIds`); an id that resolves to nothing is written `#id` |
| older rows | a developer's order from before `00044` holds 0 — the codes were not filled in, since a selling migration may not read shipment's table ([revamp-has-no-real-orders-yet](../../business/order/context_decision.md#revamp-has-no-real-orders-yet)) |

## An order's address is its own row, names only — `placeOrder` (2026-11-06)

The customer and the address leave `orders` for the order's ONE `order_addresses` row (selling `00045`,
[one-address-per-order-and-per-draft](../../business/order/context_decision.md#one-address-per-order-and-per-draft)),
names only ([an-address-is-plain-names](../../business/order/context_decision.md#an-address-is-plain-names)).

```mermaid
sequenceDiagram
    autonumber
    participant UI as order form
    participant SELL as selling_service placeOrder
    participant DB as orders, order_addresses

    UI->>SELL: OrderCreate - customer, phone, the picker's address with codes and names
    SELL->>DB: one transaction - INSERT orders, then INSERT order_addresses - names, postcode, line, the codes discarded
    SELL-->>UI: the order - customer and address read from that row
    UI->>SELL: OrderList, OrderDetail, OrderExport
    SELL->>DB: the orders, then their address rows - one read per page or batch
```

| | |
| --- | --- |
| written | `placeOrder`, after the order row, in its transaction — an order without its row is never reachable; the response carries it |
| read | `OrderDetail` preloads it; `OrderList`, `OrderExport` (per batch), `OrderCancel`, `OrderReceiptUpdate`, `OrderReturnAccept` and the re-read by key attach it (`attachAddresses`, one `order_id IN` read) |
| the wire | unchanged: `Order.customer_name` / `customer_phone` / `address` are filled from the row; an order's `address` carries no `_code` (always empty now), `kode_pos` is the row's `postal_code` |
| the search | the name and phone are one arm of the ids-first match — the order ids whose address row matches, `UNION` those whose ref, then receipt, matches — each served by a GIN trigram index of selling `00048` (`order_addresses_customer_trgm_idx`, `orders_ref_receipt_trgm_idx`); see [The order search matches ids first](#the-order-search-matches-ids-first--scopedorders-2026-11-15) |
| a draft | its own ONE `order_draft_addresses` row, names only (selling `00046`) — see *A draft's address* below |

## A draft's address — `order_draft_addresses` and the form's pre-fill (2026-11-06)

A draft's buyer and address are its ONE `order_draft_addresses` row (selling `00046`,
[one-address-per-order-and-per-draft](../../business/order/context_decision.md#one-address-per-order-and-per-draft)),
names only and best effort ([a-draft-carries-the-scraped-address](../../business/order/context_decision.md#a-draft-carries-the-scraped-address)).
The order form's region picker works by code, so `OrderDraftDetail` asks region_service, in-process, for the ONE place
the draft's four names match — the address picker's pre-fill
([the-cs-edits-the-whole-address-before-create](../../business/order/context_decision.md#the-cs-edits-the-whole-address-before-create),
*Pre-filled when certain*). A draft with no desa (a Shopee address has none) is asked on its other three levels and
pre-fills the ONE kecamatan they name, the desa left to pick (*A draft with no desa pre-fills its three certain levels*)
— unless its postcode names exactly one desa of that kecamatan, which then pre-fills all four (*The kode pos picks the
desa when it names exactly one in the matched kecamatan*).

```mermaid
sequenceDiagram
    autonumber
    participant APP as third-party app
    participant UI as order form
    participant SELL as selling_service OrderDraft RPCs
    participant DB as order_drafts, order_draft_addresses
    participant REG as region_service RegionMatch, in-process

    APP->>SELL: OrderDraftPush - customer, phone, address names, codes ignored
    SELL->>DB: one transaction - the draft row, then its ONE address row - insert, or update of untouched parts
    UI->>SELL: OrderDraftDetail
    SELL->>DB: the draft, its address row, its lines
    alt provinsi, kabupaten and kecamatan present
        SELL->>REG: MatchRegion - the names as the draft holds them, a blank desa as blank, and its postcode
        REG-->>SELL: the one desa, or with a blank desa the one kecamatan - or its one desa carrying the postcode - several or none both answer none
    end
    SELL-->>UI: draft - address as text, region_match when certain
    UI->>UI: dropdowns pre-filled from region_match - four, or three and the desa to pick - else empty - postcode and street seeded - all editable
    UI->>SELL: OrderCreate - what the person left in the form, the codes discarded
```

| | |
| --- | --- |
| written | `OrderDraftPush` creates the row with the draft (always, empty fields and all) and a re-push updates its untouched parts (`customer_name`, `customer_phone`, `address` — the address one touched field); `OrderDraftUpdate` writes the present parts and marks them. Under the draft's `FOR UPDATE` lock, in its transaction |
| read | `OrderDraftDetail` (one row), `OrderDraftList` (`attachDraftAddresses`, one `order_draft_id IN` read for the page), `OrderDraftUpdate` / push responses |
| the wire | unchanged: `OrderDraft.customer_name` / `customer_phone` / `address` from the row; the address's `_code` fields always empty |
| the matcher | region_service `RegionMatch`: exact on every level asked after normalising case and spacing and the kabupaten level's Kabupaten / Kab. / Kab / Kota (Administrasi) prefix — a written prefix must agree with the place's, none matches either; several matched (a prefix-less name fitting a Kota and a Kabupaten, two desa of one name in one kecamatan) = no match. A blank desa (`desa_name` optional on the wire, max 100) matches on provinsi + kabupaten + kecamatan and answers the one kecamatan, no desa and no kode pos; a named desa that matches nothing is no match, never a fall back to three levels; fewer than three levels read nothing. A blank desa's `kode_pos` (5, optional, max 10): once the three names match ONE kecamatan, a kode pos of five digits after trimming that EXACTLY ONE desa of THAT kecamatan carries answers that desa with its full ancestry, as four names would; none or several = the kecamatan; it never moves the kecamatan and a named desa never reads it. Two queries (the leaf candidates — desa, or kecamatan — through `regions_name_lower_idx`, their ancestors by key), 0.5–2.1 ms over the 91 599-row seed, three levels 0.5–1.1 ms (`TestPerf_RegionMatch`); the kode pos adds a third, that kecamatan's desa carrying the code (`LIMIT 2`, a BitmapAnd of `regions_kode_pos_idx` and `regions_parent_code_idx`, 0.04–0.08 ms executed — no new index), 0.5–1.1 ms in all, the 108-desa kecamatan included |
| the seam | `selling_v1.RegionMatcher` → `cmd/app_development/order_draft_regions.go` (`protovalidate` first; a name the request refuses is no match; the draft's postcode is passed as it holds it, and one the request refuses — over 10 characters — is dropped so the names are still asked) → `region_v1.RegionMatch`. A blank provinsi, kabupaten or kecamatan is never asked (a blank desa is); a failed lookup is logged and leaves `region_match` unset — the read never fails over a pre-fill |
| `region_match` | `OrderDraft.region_match` (24), an `OrderAddress` with codes, the region list's spelling and the desa's kode pos — or, for a draft with no desa, the kecamatan's with `desa_code`, `desa_name` and `kode_pos` empty, unless the draft's postcode names one desa of that kecamatan (then that desa, as four names give it); `OrderDraftDetail` only, never stored. The form takes the draft's own postcode over the place's, and opens the desa dropdown empty on the kecamatan's desa when the match has none |
| the list's Ready | `readyDrafts` needs the row's `customer_name` and `address_line` and the draft's `shipment_channel_id` — no mapping ([the-drafts-list-counts-no-mapping](../../technical/frontend/order_draft_decision.md#the-drafts-list-counts-no-mapping)); ≈10 ms over 50 000 drafts (`TestPerf_OrderDraftListReadyCount`) |

## The submit's own key — `OrderCreate.idempotency_key` (backlog #10, slice 1)

Every submit of the order form — a new order, a resubmit after an error, a draft's finalize — mints a fresh key with
`crypto.randomUUID()` **inside the submit** and sends it as `idempotency_key`
([the-frontend-mints-the-idempotency-key](../../business/order/context_decision.md#the-frontend-mints-the-idempotency-key),
[every-submit-mints-a-new-key](../../business/order/context_decision.md#every-submit-mints-a-new-key)). It is
**required** from the start ([revamp-has-no-real-orders-yet](../../business/order/context_decision.md#revamp-has-no-real-orders-yet)),
stored on `orders.idempotency_key` and UNIQUE ([the-idempotency-key-is-unique](../../business/order/context_decision.md#the-idempotency-key-is-unique)).
A key already on an order is **refused**, never answered with that order
([the-order-refuses-a-used-key](../../business/order/context_decision.md#the-order-refuses-a-used-key)).

```mermaid
sequenceDiagram
    autonumber
    participant UI as order form or draft page
    participant SELL as selling_service OrderCreate
    participant DB as orders
    participant INV as inventory_service take

    UI->>UI: mint K inside this submit
    UI->>SELL: OrderCreate with K
    SELL->>SELL: K empty or starting order: - InvalidArgument
    SELL->>DB: does an order hold K - one index read
    alt an order holds K
        SELL-->>UI: AlreadyExists with the KEY_USED refusal - nothing read further, nothing taken
    else K is free
        SELL->>SELL: draft, owners, return maps, credit
        SELL->>INV: take under K (slice 3)
        alt a same-second twin took under K first
            INV-->>SELL: AlreadyExists KEY_USED - inventory's claim of K
            SELL-->>UI: the same KEY_USED refusal - nothing released, the key is the twin's
        else taken
            SELL->>DB: INSERT the order with K - orders_idempotency_key_idx stays the backstop
            SELL-->>UI: the order, carrying K
        end
    end
```

| | |
| --- | --- |
| the shape | `min_len 1`, `max_len 128` (proto); the handler re-checks empty and refuses a key starting `order:` — the shape the migration filled older developer rows with, which was their take's key too — as `InvalidArgument` |
| ⚠ where it is checked | **first** — before the draft, the owner lookup, the credit check and the take; the unique index is the backstop. The owner's recommended default, **awaiting the owner (#10 Q10)** |
| ⚠ how a used key is refused | `AlreadyExists` carrying inventory's `InventoryServiceError{order_transaction_refused: {reason: KEY_USED}}` with no lines ([a-used-key-reads-as-inventorys-refusal](../../business/order/context_decision.md#a-used-key-reads-as-inventorys-refusal)) — the detail the take answers a used key with, so the form shows its one *key already used* alert. The recommended default, **awaiting the owner (#10 Q9)** |
| what it discloses | nothing: no order id, no team. A key held by another team's order is refused the same way |
| the twin | two submits of one key at the same second both pass the lookup; since slice 3 the second is refused KEY_USED **at the take**, at once — inventory's claim of K committed with the first's take — and releases nothing (`TestInterleave_OrderCreateSameKey_TheTakeRefusesTheTwin`). The unique index stays the backstop |
| since slice 3 | K is also the key the order's stock take is filed under and released by — see [the take before the order](#the-take-before-the-order-and-its-compensation--backlog-10-slice-3) |

## The take before the order, and its compensation — backlog #10 slice 3

`placeOrder` (both doors) takes the stock **before the order row exists and outside selling's transaction**, under the
order's own key K, then writes the order with K and the take's `transaction_id`. Any failure once the take was called
is **compensated**: the take is released by K directly, under a context the browser cannot cancel, and then
`InventoryTxCancel{K, team_id, warehouse_id, actor}` is published as the backup
([the-compensation-event-is-inventory-tx-cancel](../../business/order/context_decision.md#the-compensation-event-is-inventory-tx-cancel),
[the-release-is-direct-then-the-event](../../business/order/context_decision.md#the-release-is-direct-then-the-event),
[every-release-goes-by-the-key](../../business/order/context_decision.md#every-release-goes-by-the-key)). A take refused
because K is **already used** is never compensated — the key is another submit's live take
([a-used-key-is-never-cancelled](../../business/order/context_decision.md#a-used-key-is-never-cancelled)).

```mermaid
sequenceDiagram
    autonumber
    participant UI as order form or draft page
    participant SELL as selling_service placeOrder
    participant INV as inventory_service
    participant DB as selling DB
    participant PS as Pub/Sub

    UI->>SELL: OrderCreate with K
    SELL->>SELL: the key, the shop, owners, return maps, credit - nothing taken yet
    SELL->>INV: OrderTransactionCreate under K - the request's context, no deadline of its own
    alt refused as KEY_USED
        INV-->>SELL: AlreadyExists with KEY_USED
        SELL-->>UI: the refusal as it came - nothing released, nothing published
    else any other failure of the take - a refusal, an error, the person leaving
        INV-->>SELL: the failure - it may still have committed
        SELL->>INV: release by K - context.WithoutCancel
        SELL->>PS: InventoryTxCancel K - the backup
        SELL-->>UI: the take's answer as it came
    else taken
        INV-->>SELL: transaction_id and the draw
        SELL->>DB: BEGIN, INSERT the order with K and transaction_id, timeline rows, the draft's delete, the fee, the lines
        alt any step fails - the fee, the draft already promoted, the database, the person leaving
            DB-->>SELL: rolled back
            SELL->>INV: release by K - context.WithoutCancel
            SELL->>PS: InventoryTxCancel K - the backup
            SELL-->>UI: that step's answer
        else the COMMIT reports an error - it may have landed
            SELL->>DB: a fresh read of the order by K
            alt the order is there
                SELL->>PS: OrderPlaced - nothing released
                SELL-->>UI: the order, as placed
            else it is not
                SELL->>INV: release by K, then InventoryTxCancel K
                SELL-->>UI: the error
            else the read fails too
                SELL-->>UI: Unavailable - nothing released, K logged
            end
        else committed
            SELL->>PS: OrderPlaced with idempotency_key and transaction_id
            SELL-->>UI: the order, carrying K and transaction_id
        end
    end
```

| | |
| --- | --- |
| the take | `StockPicker.Pick(ctx, team, warehouse, lines, K)` → `Take{TransactionID, Draw}`; the bridge (`cmd/app_development/stock_picker.go`) passes K through as `OrderTransactionCreate.idempotency_key`. Runs under the request's context with no deadline of its own ([no-answer-is-only-a-lost-connection](../../business/order/context_decision.md#no-answer-is-only-a-lost-connection)) |
| what the order stores | `orders.idempotency_key = K` and `orders.transaction_id` (selling `00036`, `BIGINT NULL`); `Order.transaction_id` exposes it, `OrderPlaced` carries both |
| the compensation | `compensateTake` (`order_take_compensation.go`): `StockPicker.Return(K)` first, then the event — ALWAYS both, since a released take makes the listener's release a no-op. Neither fails the caller, who hears the order's own failure. A failed release logs and leaves the event to do it; a failed publish is logged loudly; both failing logs *STOCK STILL TAKEN* with K, the key to release by hand |
| the context | `context.WithoutCancel(ctx)` — keeps the identity (the release's ledger rows name who placed the order), drops the cancellation and any deadline |
| KEY_USED | read off the refusal's `InventoryServiceError` — its `order_transaction_refused` case's reason (`isKeyUsedRefusal`), never the code alone |
| a refusal for stock | compensated too, as decided — the release of a key nothing was taken under claims it, so a take that lands late is refused |
| a commit that reports an error (#10c) | the error came after every step ran, so the commit may have landed. `placedOrderByKey` re-reads `orders` by K on the service's own handle (never the failed transaction), under `context.WithoutCancel`: found → answered as placed and `OrderPlaced` published, nothing released; not found → compensated as above; the read failing too → `Unavailable`, nothing released, logged *STOCK MAY STILL BE TAKEN* with K. An error from inside the transaction's body is a rollback and compensates without the read. Test seam `SetOrderCommitResult` (`export_test.go`) |
| the cancel | slice 4 — see [`OrderCancel`](#ordercancel--the-count-first-then-the-status-then-the-event-backlog-10-slice-4): no release in the cancel; inventory releases by K on `OrderCancelled` |
| the event | `InventoryTxCancel` = envelope field 204, topic `inventory-tx-cancel`, `event_id` `inventory-tx-cancel:<K>` ([inventory-tx-cancel-is-an-order-event](../../business/order/context_decision.md#inventory-tx-cancel-is-an-order-event)); inventory's listener — [inventory_service rpc](../inventory_service/rpc.md#inventorytxcancel--the-compensations-listener) |
| proved | `selling_v1/order_create_compensation_test.go`, `order_create_commit_test.go` (#10c); races in [lock-order](../../../audits/services/selling_service/concurrency/lock-order.md) |

## The pick screen's reads (#151)

The crew's screen is a join of things that already existed — but two of the reads it needs were
**selling-scoped only**, so the warehouse could not perform its own work.

### Both ends of an order

`OrderList` and `OrderDetail` matched `team_id` alone. The write side landed in #150 (`OrderPick` /
`OrderPack` / `OrderShip`, all scoped to the **warehouse** — since 00015 one `OrderStatusChange`) without the read side following, so a crew
could record work on an order it was not allowed to look at.

Both now match **either end**, and `team_id` means *"the team you hold a role in"* rather than *"the
team whose orders you get"*:

```sql
WHERE (team_id = ? OR warehouse_id = ?)
```

**Except the root team, which reads every team** ([root-reads-every-teams-orders](../../technical/frontend/order_list_decision.md#root-reads-every-teams-orders)).
Only ROOT and ADMIN hold that scope, so `readsEveryTeam` drops the clause for `OrderList`, `OrderStat`, the creator
picker (all three share `scopedOrders`) and `OrderDetail`. Reads only. It is the rule settlement's reports already use.

```mermaid
flowchart LR
  Q{"team_id"} -->|"the root team"| A["no team clause - every order"]
  Q -->|"any other team"| B["team_id = ? OR warehouse_id = ?"]
```

`OrderList` also takes a **status filter**, which is what makes it a queue rather than a list.
Server-side, because the list is paginated: a client-side filter narrows the loaded page only and
still reports the unfiltered total.

…and **`statuses`** *(2026-11-09)* — any of several, for a tab that is more than one status: the warehouse list's
*Retur* reads `return` and `return_completed` together
([the-warehouse-list-has-a-returns-tab](../../technical/frontend/warehouse_order_list_decision.md#the-warehouse-list-has-a-returns-tab)).
One `statusFilter` serves `OrderList` and `OrderExport`, so the tab's file holds the tab's rows; both fields AND, like
every filter. `status IN (…)` stays on the status index — `TestPerf_OrderList_Statuses`: a warehouse's *Retur* over
50 000 orders ≈ 4.9 ms, 3 queries, the same as one status.

…and **`shipment_deadline`** *(2026-12-31, #576)* — the warehouse list's *Batas kirim*
([the-warehouse-list-filters-by-ship-by-deadline](../../technical/frontend/warehouse_order_list_decision.md#the-warehouse-list-filters-by-ship-by-deadline)):
an `OrderDeadlineWindow` — OVERDUE / TODAY / LATER on `platform_shipment_deadline`, only for orders in pending,
processed, picked or packed; an order with no deadline is under none. Unlike `status` it lives in `scopedOrders`, so
`OrderStat` (`OrderStatFilter.shipment_deadline`) and `OrderExport` narrow alike; "now" is `orderClock()`, read once
per request, and the day is Asia/Jakarta's. No index — `TestPerf_OrderList_ShipByDeadline`: a warehouse shipping
51 400 of 60 000 orders, list 13–16 ms, stat 18–23 ms (a partial index on the deadline measured slower). The same day
`OrderDateField` gained `ENTERED_PICKED` (8) and `ENTERED_CANCEL` (9), read as the other status dates.

### Which order a scanned label is — `OrderList`'s `q`, narrowed on the screen

*Scan Label* and the handover scan ask one lookup (`features/picking/labelLookup.ts`), per scan, as the warehouse
([scan-label-opens-the-pick-page](../../technical/frontend/warehouse_order_list_decision.md#scan-label-opens-the-pick-page),
[two-orders-on-one-label-are-shown-not-chosen](../../business/inventory/order_decision.md#two-orders-on-one-label-are-shown-not-chosen)).
No new read: `q` already matches the tracking number, the ref and — all digits — the id, inside the reader's scope.
It is a SUBSTRING search, so the screen keeps only the rows whose tracking number, ref or id EQUALS the code.

```mermaid
sequenceDiagram
    participant UI as Scan Label or the handover
    participant S as selling_service
    UI->>S: OrderList(team_id=warehouse, search=code, page of 100)
    S-->>UI: rows matching the code anywhere, inside the scope
    Note over UI: kept - receipt, ref or id EQUALS the code, any case
    opt an all-digit code, more than 100 rows, its id not among them
        UI->>S: OrderDetail(team_id=warehouse, order_id=code)
        S-->>UI: the order, or NotFound - not this warehouse's
    end
    Note over UI: cancelled skipped - one live opens or hands over, several are shown, none is a wrong sound
```

### Which shelf to walk to — `StockPickLocations`

The screen's one hard question: a product can sit on several racks (#135), so which does the picker
walk to? Answered by **inventory_service**, from the **take's own rack rows**:

```mermaid
sequenceDiagram
    participant UI as Pick screen (warehouse seat)
    participant S as selling_service
    participant I as inventory_service

    Note over UI: one query function returns both —<br/>lines without shelves are useless, and<br/>shelves without lines are meaningless
    UI->>S: OrderDetail(team_id=warehouse, order_id)
    S-->>UI: the order + its lines + its transaction_id
    UI->>I: StockPickLocations(warehouse_id, transaction_id)
    I-->>UI: per product, per rack, how much

    Note over UI: joined on product_id —<br/>a product drawn from 3 shelves = 3 stops
```

**From the take, not from the racks now — this is the whole design.** The goods were drawn at placement (#149) and the
take recorded, per rack, exactly how much it took, as placement log rows of one inventory transaction — the
`transaction_id` the order stores ([the-placement-page-reads-racks-by-transaction-id](../../business/inventory/order_decision.md#the-placement-page-reads-racks-by-transaction-id),
✅ backlog #10 slice 5). The detail is read first for that id, so the two reads are sequential; an order with no
transaction took nothing and the page asks nothing. Inventory reads the rows only within the caller's `warehouse_id`,
so one building never reads another's take. Those rows are what the order *holds*. Current levels answer a question whose answer
keeps moving — another order draws from the same shelf, a stock-take shifts goods — and a picker sent
by current levels can arrive at a shelf whose stock is spoken for.

The take and its rollback are **netted**, and only a positive remainder is a stop on the walk: the log is append-only,
so a released take's rows survive beside their reversal, and reading the take alone would send a picker after goods
that are back on the rack. The walk is ordered by rack label.

> A product on two shelves appears **twice**, each with its own quantity. #151 asked for "a shelf, or
> all of them with quantities, rather than silently picking one"; when the goods genuinely are in two
> places, listing both is the only honest answer. Every unit is on a rack (there-is-no-unplaced-pile).

---

## Placing an order announces it (#153)

After `OrderCreate` commits, selling_service publishes an **`Event` carrying the `OrderPlaced` variant**
with the frozen money — `goods_cost` (`cogs` until 2026-10-23, same field number) and `platform_total`
(`marketplace_total`, same number); `revenue` (the dropped `total`) and `shipping_cost` are reserved, neither had a
consumer. `liability_service` consumes it and charges the order's fees; settlement opens the sale from `platform_total`.

**It carries the order's marketplace income breakdown** (`OrderPlacedIncome income_breakdown = 16` — `sub_total`,
`deductions[]` of `OrderPlacedIncomeDeduction {name, code, amount}`, `total`; selling `00065`,
[an-order-carries-its-marketplace-deductions](../../business/settlement/context_decision.md#an-order-carries-its-marketplace-deductions)):
set from the order when it has one — the figures and the order of lines its row holds, kept from its draft —, unset when
it has none. `OrderSaleEventsOn`'s replay body carries it from the row the same way. `event.proto` imports no service's
proto, so the two messages copy selling's `OrderIncomeBreakdown` / `OrderIncomeDeduction`. supplier_service's sales fold
values the order at its `sub_total` when it carries one
([Penjualan](../supplier_service/rpc.md#penjualan--a-fold-of-order-placed-and-order-cancelled)); settlement opening the
account on `sub_total` and posting each deduction as its own row is a later card
([the-create-deductions-are-sourced-order-create-deduction](../../business/settlement/context_decision.md#the-create-deductions-are-sourced-order-create-deduction)).

**Harga jual where the server sums or sorts an order**
([harga-jual-is-the-subtotal-when-the-order-has-its-deductions](../../business/settlement/context_decision.md#harga-jual-is-the-subtotal-when-the-order-has-its-deductions),
#495): an order's sale is its `income_sub_total` when it carries a breakdown, else its `platform_total` —
`selling_service_models.Order.Sale()` in Go, and ONE SQL expression, `orderSaleSQL` (`selling_v1/order_sale.go`,
`COALESCE(income_sub_total, platform_total)`), never re-typed per query. Read by `OrderStat` (`value`, `mp_value`,
`revenue_30d` and the margin's measurable test), the `OrderList` sort `ORDER_ROW_SORT_PLATFORM_TOTAL` (name and number
kept), the order metrics' `mp_total` (the fold, a shop fix's rows, the day re-fold's two reads) and supplier_service's
Penjualan (`orderSaleOf`, off `OrderPlaced`). A per-row figure — `Order.platform_total` on the wire, the export's
Platform total column — stays what the buyer paid; an order without a breakdown reads exactly as before. Cost
(`TestPerf_OrderSale_*`, one process, `platform_total` vs the expression, old → new → new → old): OrderStat team 50k
126 / 121 → 131 / 129 ms, root 271 / 267 → 316 / 320 ms (JIT compiling the extra expressions —
[OrderStat.md](../../../audits/services/selling_service/performances/OrderStat.md) finding 2), the sort and the re-fold
within noise.

**`platform_total` is a double, frozen exact at placement** (selling 00041, 2026-11-06,
[every-ledger-moves-to-double-rounded-when-frozen](../../business/order/context_decision.md#every-ledger-moves-to-double-rounded-when-frozen)):
`orders.platform_total`, `order_drafts.platform_total` and `order_daily_reports.mp_total` are `double precision`; the wire's
`platform_total` (Order, OrderCreateRequest, OrderDraft, OrderDraftUpdateRequest, the push line, `OrderPlaced`),
`OrderStatusCount.value`/`mp_value`, `OrderStatPreview.revenue_30d` and the order metrics' `mp_total` fields are `double`.
A draft keeps what was typed; `placeOrder` refuses a figure that is NaN, infinite or not above 0 (`san_money.Positive` —
float dust is as missing as 0) and writes it EXACT onto the row ([the-backend-never-rounds-money](../../business/order/context_decision.md#the-backend-never-rounds-money), 2026-11-06; it rounded with
`san_money.Whole` before, so the decision `a-draft-keeps-its-platform-total-as-typed`'s *"rounded once when the order is
placed"* no longer happens) — the event, the detail, the census and settlement's `initial_total` all carry that one
exact figure.

**The order's costs are doubles too** (selling 00042, 2026-11-06 — part 2): `orders.goods_cost`, `order_items.unit_cost`
and `order_draft_items.unit_price` are `double precision`, and `goods_cost` (Order, `OrderPlaced`), `unit_cost` (OrderItem,
`OrderPlacedLine`), `unit_price` (OrderDraftItem, the push line) and `OrderReturnAcceptRequest.courier_charge` (`gte 0`,
finite; `OrderReturnAccepted` carries it) are `double`. `placeOrder` freezes each line's `unit_cost` (the take's drawn
unit cost) and the order's `goods_cost` (Σ the lines' totals) EXACT — never rounded; the warehouse fee is the pricer's
exact answer on that basis (2,5% of Rp 12.666,99 = Rp 316,67475) and `total_cost` their exact sum. `OrderReturnAccept`
freezes the courier's charge as typed; its event and the liability posting read it. A draft's
`unit_price` is information, kept as read. The order form previews the same exact figures — the line figures summed,
nothing rounded (`features/orders/form/money.ts`, the fee quote as the warehouse answers it) — so the preview, the fee's
basis and the frozen order are one figure; only the screen rounds, to 3 decimals. The credit block's message writes
its figures with `san_money.Text` ("Rp 52.000.000", a fraction to 3 places) and names the creditor by its name through
the `TeamNamer` seam (*"credit limit reached with Gudang Pusat: Rp 52.000.000 owed of a Rp 50.000.000 limit — settle
before ordering again"*; *"team #900"* when it cannot be named — [over-the-limit-refuses-the-create](../../business/order/context_decision.md#over-the-limit-refuses-the-create), backlog #74).

**Each line carries its frozen `total`** (`00023`) — what inventory's take priced it at, the goods plus the product's own
markup ([inventory-computes-the-markup](../../business/order/context_decision.md#inventory-computes-the-markup)). The
take answers it (`StockPicker.Pick` returns it per product), `placeOrder` writes the lines only after it, with it, and
the event copies it as stored. Liability's product fee is Σ an owner's line totals and reads no markup
([the-ledger-charges-the-frozen-line-total](../../technical/balance/team_balance_design_decision.md#the-ledger-charges-the-frozen-line-total)).
A line the take named no total for stores NULL and rides as 0 — not known, charged nothing.

Published **after** the commit and **never inside** it, and a publish failure does **not** fail the
order — revenue is downstream, and a shop must keep selling while it is down.

selling_service does not know who is listening. It names no topic either: the VARIANT declares its own
(`warehouse.events.v1.event_config`), and the sender unwraps the `oneof` to read it — so a publisher
cannot send it to the wrong one.

The envelope carries `event_id` (derived from the order, so a redelivery and a replay collide),
`occurred_at`, `aggregate_id` and the caller's `identity` — which the sender takes as a PARAMETER and
which is a record of who published, never something a consumer authorises from.

> The full flow, the delivery trade-off, and why the event carries the money rather than just an order
> id are in `revenue_service/rpc.md` (removed with the service on 2026-08-29 — `git show 0d4cbc49^:docs/services/revenue_service/rpc.md`).

## The order metrics — the fold and `OrderAnalyticService`

The five order metrics of [order_statistic_metric.md](../../business/order/order_statistic_metric.md) — Created, Cancel,
Return Created, Return Arrived, Lost Created — **Order status moves** (`metrics/orders/moves`,
[the-order-status-moves-prototype-is-accepted](../../business/analytic/rpc_provide_decision.md#the-order-status-moves-prototype-is-accepted))
and **Warehouse Fee** (`metrics/warehouse_fee`,
[the-warehouse-fee-prototype-is-accepted](../../business/analytic/rpc_provide_decision.md#the-warehouse-fee-prototype-is-accepted))
through the analytic pattern
([rpc_provide.md](../../business/analytic/rpc_provide.md)): a folded report, ranked by `MetricSearch` and filled by
`MetricData`. Served by `selling_v1.Analytic`, its own struct: its one outside question, whether the reader is a
warehouse, is asked of team_service through `TeamTypeReader` (`selling_team_types.go` in the composition root).

```mermaid
sequenceDiagram
    participant S as selling_service - an order write
    participant B as Pub/Sub
    participant F as the fold - FoldHandler
    participant R as order_daily_reports
    participant A as MetricSearch and MetricData
    participant T as team_service

    S->>B: OrderPlaced, OrderCancelled, OrderStatusChanged, OrderReturnAccepted - after each commit
    B->>F: four push subscriptions, one per topic, one handler
    Note over F: created, cancelled, a move to return or lost, a return accepted, or any other move - a count of Order status moves
    F->>R: one transaction - claim the event id in order_event_logs, read the order, upsert its day row
    F->>R: placed or cancelled with a fee - then the day's warehouse_fee row, +1 and +fee or -1 and -fee
    A->>T: is the reader a warehouse - TeamByIds
    A->>R: the reader rows - root all, a warehouse by warehouse_id, a seller by team_id
    Note over A: a warehouse gets counts only on the five order metrics - money unset, a sort on it refused
    Note over A: Warehouse Fee - the amount is set and sortable for a warehouse too
    Note over A: Order status moves - seven counts, no money, every one set and sortable for a warehouse
```

| | |
| --- | --- |
| the subscriptions | `selling-order-fold-placed` (order-placed), `selling-order-fold-cancelled` (order-cancelled), `selling-order-fold-moved` (order-status-changed), `selling-order-fold-return-accepted` (order-return-accepted — Return Arrived, since `return_completed` is the accept's own event), `selling-order-fold-shop-changed` (order-shop-changed — a fix of the order's shop, [below](#an-orders-shop-is-fixed--ordershopupdate-2026-11-18)) — each its OWN subscription on a topic liability and settlement also read |
| the day | the event's `occurred_at` as a Jakarta date — the placement, the cancel, the move's timeline row ([a-fact-counts-on-the-day-it-happened](../../business/order/order_statistic_metric_decision.md#a-fact-counts-on-the-day-it-happened)) |
| the row | (day, metric, seller, shop, warehouse, creator) += 1 order, its `total_cost`, its sale — Harga jual: `income_sub_total` when the order carries its breakdown, else `platform_total` (`Order.Sale`, [harga-jual-is-the-subtotal-when-the-order-has-its-deductions](../../business/settlement/context_decision.md#harga-jual-is-the-subtotal-when-the-order-has-its-deductions)) — read off the order — the shop being the one the order was in AT the move (`shopAsOf`: the from-shop of the first `order_shop_changes` row after the move's timeline row, else the order's shop now), so a late event or a re-fold never files a past move under a shop the order only moved to later |
| Warehouse Fee | a sixth `metric` value, `warehouse_fee` (00038), written by the SAME claim: a placement adds +1 and the order's frozen `warehouse_fee` to the placement day's fee row, a cancel −1 and the fee to the CANCEL day's row ([a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-back-on-its-day](../../business/analytic/rpc_provide_decision.md#a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-back-on-its-day)) — an earlier day is never re-folded, so a period can read negative. `order_count` = Fee transactions, `total` = Fee amount, `mp_total` 0. An order with no fee writes no fee row. The keys and filters are the order metrics' ([warehouse-fee-groups-like-the-order-metrics](../../business/analytic/rpc_provide_decision.md#warehouse-fee-groups-like-the-order-metrics)); `amount` is set for a warehouse ([a-warehouse-sees-its-own-fee-amount](../../business/analytic/rpc_provide_decision.md#a-warehouse-sees-its-own-fee-amount), `orderMetric.warehouseMoney`). Why a metric row and not a column: the signed row reuses every read (search, fill, summary, sort) unchanged, where a column on `created`/`cancelled` would need a cross-row net in each. The fee row is always the transaction's second report lock, so a placement and a cancel meeting on it queue (raced ×10, 0 deadlocks) |
| Order status moves | ONE metric, eight COUNTS, each its own `metric` value (00052, 00053): a move INTO processed → `moves_confirmed`, INTO pending → `moves_back_to_pending` (only from processed, picked or packed — the placement publishes OrderPlaced, never this), packed → `moves_packed` (was `moves_picked` until selling 00057, [the-picked-status-is-renamed-packed-inside-too](../../business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too)); a move into the new `picked` (00066) has no count yet — it is on the timeline, so a re-fold can count it later), shipping → `moves_handed_over`, shipped → `moves_shipped`, problem → `moves_problem`, completed → `moves_completed` (a resolve from problem too) — named by where the order went ([the-order-metric-ids-name-what-moved](../../business/order/order_statistic_metric_decision.md#the-order-metric-ids-name-what-moved)) — and **Disputes resolved** (2026-11-20, [the-order-status-moves-prototype-is-accepted](../../business/analytic/rpc_provide_decision.md#the-order-status-moves-prototype-is-accepted)'s 🔄 line): a resolve, problem → completed, ALSO +1 `moves_disputes_resolved` (00053) on the same day under the same keys, its `moves_completed` counted as before. A resolve is told from the order's TIMELINE — a row into completed whose previous status row is problem (`resolveSQL`) — by the fold (`addTheResolve`, one indexed read, rows into completed only, its second row after the Completed one in `metricLockRank`), the re-fold (`dayMoves`' `resolve` column, its claim kept as `problem → completed`) and a shop fix's counts alike. Folded from `OrderStatusChanged` by the same claim and row as the five, on the move's own day, under the order's creator, never the person who moved it; `order_count` +1, `total` and `mp_total` 0 — no money field (`selling_v1/order_analytic_moves.go`, `moveFigures`). The reads serve it with the five's machinery: `orderMetric.reports` lists its eight values, each proto field reads its own value's `order_count` (`metricField`), the search ranks by the sorted count's rows (`sumSQL`, a `FILTER (WHERE r.metric = …)`) over every key with any move, and the headline is the sum of its rows. A warehouse reads every count of the orders it ships ([a-warehouse-reads-the-orders-it-ships](../../business/order/order_statistic_metric_decision.md#a-warehouse-reads-the-orders-it-ships)) — pinned on the Go response (`TestOrderMovesData_EachReaderReadsItsOwn`); another team none. Counted from the fold onward ([the-order-metrics-count-from-the-fold-onward](../../business/order/order_statistic_metric_decision.md#the-order-metrics-count-from-the-fold-onward)): a move made before 00052 has no row Cost (`order_analytic_perf_test.go`, `-tags perfaudit`, 2026-11-19): the seed widened from 120 450 to 260 975 report rows (a year × 13 metric values); every read stays 1–2 queries, the moves' search over a warehouse's year 25.8 ms (48 545 rows by `order_daily_reports_warehouse_idx`), the heaviest read root's summary of all seven metrics 49.5 ms (was 33.5 ms for six over 120 450) — not heavy, no index added. The re-fold dry run over 20 000 orders, 40 000 moves and 2 000 fixes: 15.4 s, 42 012 queries — unchanged per order. After Disputes resolved (2026-11-20): the seed 281 050 rows (14 values), every read 1–2 queries, root's summary × 7 47.8 ms (49.6 ms before, same machine), the new rank of a seller's shops by disputes resolved over a year 8.2 ms; the re-fold of a day with no completes 13.49 → 13.65 s (42 012 queries both — the `CASE` keeps the lookup off other rows); a day of 20 000 completes, 15 000 of them resolves (`TestPerf_OrderMovesResolve_DayRefold`): 25.2 s, 75 013 queries (the dry run's per-move claim, as before), the resolve lookup an index scan of `order_timeline_logs_order_idx` ≈ 0.003 ms × 20 000 inside a 1.03 s day read — not heavy, no index added |
| a redelivery | the claim is the write: a second claim finds the row and folds nothing. Raced 40/40 |
| the reads | GENERATED since #467 (`sellingv1metric`, [san_analytic](../../technical/packages/san_analytic/context_decision.md#the-metrics-move-pilot-first-one-service-per-slice)) — the request checks, the sort, the page, the zero-fill and the answer; selling writes only `selling_v1/order_metric_query.go` (`New<Metric>Query`, the filters, the group, `AsOf`, `ZeroFilled`, `Query`) over `reportRows` / `sumSQL` (`order_analytic_shared.go`). One statement per asked metric, after ONE team-type lookup and ONE read of the fold's time per request. A seller's or a warehouse's read uses its scope index (~2.3 ms per metric over a year of 281 050 rows); root's is a seq scan of the window per metric (~31 ms over a year — root's headline of all seven 67 → 247 ms since #467, [one-interface-per-metric](../../technical/packages/san_analytic/context_decision.md#one-interface-per-metric)). A seller's key with nothing answers its money SET at 0, a warehouse's unset (`ZeroFilled`) |
| an id of 0 | left out of an id group: `IDList` takes ids above 0 ([a-no-user-row-cannot-be-a-key](../../business/order/order_statistic_metric_clarify.md#a-no-user-row-cannot-be-a-key)) |
| ⚠ not built | a refold of Warehouse Fee for orders folded before 00038 (none in production, [revamp-has-no-real-orders-yet](../../business/order/context_decision.md#revamp-has-no-real-orders-yet), [the-order-metrics-count-from-the-fold-onward](../../business/order/order_statistic_metric_decision.md#the-order-metrics-count-from-the-fold-onward) — a dev order placed before it and cancelled after nets its seller below zero); a backfill of the orders before the fold ([are-past-orders-folded](../../business/order/order_statistic_metric_decision.md#the-order-metrics-count-from-the-fold-onward)), a replay and a dedup prune — supplier's fold has all three |

### The day re-fold — `Analytic.DayRefold` (not an RPC)

The operator's repair for a day the fold left short — a lost event — `san report refold --report order-daily --team <id>
--date <day>` ([docs/tools/san.md](../../tools/san.md#order-metrics--order-daily), [a-wrong-day-is-refolded-from-the-log](../../business/settlement/context_decision.md#a-wrong-day-is-refolded-from-the-log)). An in-process method
(`selling_v1/order_analytic_refold.go`), no wire contract: it re-reads the team's orders and timeline rows of the Jakarta
day, claims each move whose event was never claimed and is over an hour old (`order_event_logs`, the event's own id, so a
redelivery folds nothing), takes `order_daily_reports` in SHARE ROW EXCLUSIVE — the lock the fold's upsert waits on — and
replaces the day's rows with the fold's own sums. No order or timeline row is written. Order status moves' seven counts
are rebuilt the same way, from the timeline rows into their statuses — a row into pending only when an earlier status row
precedes it (`afterThePlacement`), since the placement's own pending row is Order Created's — and a fix of the order's
shop carries them too (−1 / +1, no money, `shopMoveCountsColumns`, shared by the fold and the re-fold). Its sequence is
the shared one in san.md; the lock row is in
[lock-order.md](../../../audits/services/selling_service/concurrency/lock-order.md).
`selling_v1.OrderSaleEventsOn` is the read the SUPPLIER re-fold asks of selling: the day's OrderPlaced and OrderCancelled as
the orders announced them.

### The goods cost of the moves — `OrderGoodsCostTotal` (#450)

The financial report's HPP: Σ the frozen `goods_cost` (never the warehouse fee — that is Biaya gudang) of the team's own
orders placed / cancelled / return-arrived in a window of Jakarta days, three positive sums
(`selling_v1/order_goods_cost_total.go`, on `Analytic`; MetricData's eight roles, `team_id` scoped, NO_SIDE_EFFECTS). It
reads the orders and their timeline live — not the fold — through `teamMovesSQL`, the re-fold's day query lifted into one
shared fragment, so which timeline status is which move, and on which instant, is stated once for both: an order it counts
is counted by Orders created / Order cancel / Return arrived on the same day (the twin test: goods + each order's fee =
the metrics' totals). A warehouse owns no orders and reads 0s. No span cap, no page — one aggregate; 🔴 heavy at a busy
seller's year (443–546 ms, the walk of the seller's orders of all time):
[OrderGoodsCostTotal.md](../../../audits/services/selling_service/performances/OrderGoodsCostTotal.md).

## An order's shop is fixed — `OrderShopUpdate` (2026-11-18)

[an-orders-shop-is-fixed-and-counted-on-the-day](../../business/order/context_decision.md#an-orders-shop-is-fixed-and-counted-on-the-day):
an order filed under the wrong shop moves to another shop of the SAME team and marketplace
([a-shops-marketplace-and-team-are-fixed](../../business/shop/context_decision.md#a-shops-marketplace-and-team-are-fixed))
that the caller may write ([a-write-needs-a-grant-or-a-manager](../../business/shop/context_decision.md#a-write-needs-a-grant-or-a-manager)),
so that shop's statement — refused while the order sat elsewhere
([a-file-with-another-shops-orders-is-refused](../../business/settlement/settlement_importer_decision.md#a-file-with-another-shops-orders-is-refused)) — imports.
`selling_v1/order_shop_update.go`.

```mermaid
sequenceDiagram
    participant C as the seller - Ubah Toko
    participant S as selling_service
    participant B as Pub/Sub
    participant F as the order metrics fold
    participant L as settlement_service

    C->>S: OrderShopUpdate - team_id, order_id, shop_id
    S->>S: shopAccess - the new shop is the team's, and the caller writes it - else NotFound or PermissionDenied
    S->>S: one transaction - the order FOR UPDATE in any status, the same marketplace
    S->>S: orders.shop_id, a note row Toko A to B, an order_shop_changes row naming the note
    S->>B: OrderShopChanged - after the commit, non-fatal
    B->>F: selling-order-fold-shop-changed
    F->>F: on the FIX day - every metric the order had counted before the note, -1 old shop, +1 new
    B->>L: settlement-order-shop-changed
    L->>L: under the account lock - a pair of rows per type out of the old shop and into the new, the account's shop moved
```

| | |
| --- | --- |
| roles | `ROLE_ROOT`, `ROLE_ADMINISTRATOR`, `ROLE_SELLING_OWNER`, `ROLE_SELLING_ADMIN`, `ROLE_SELLING_CS` — every selling role (`selling:all`), scoped to the order's team; the warehouse reads NotFound |
| the new shop | asked first (`shopAccess`, as every order write asks it): another team's → NotFound; no grant and not the team's owner/admin → PermissionDenied naming it; a CLOSED shop is taken (it refuses only new selling, and its statements still import) |
| when | EVERY status — pending, processed, picked, packed, shipping, shipped, problem, completed, return, return_completed, lost and cancel (the owner's "C", 🔄 of 2026-12-01 on [an-orders-shop-is-fixed-and-counted-on-the-day](../../business/order/context_decision.md#an-orders-shop-is-fixed-and-counted-on-the-day), backlog #211): no status is refused, so none is listed — `shopFixable` and its FailedPrecondition are gone (the 2026-11-18 set, from handover on, is superseded). A fix stamps nothing on the label (`receipt_changed_at` is Edit Resi's alone), so it raises no *Cetak ulang label*. THE CANCEL: a fix before it files the cancel under the new shop; a fix after it carries the order's cancelled count over on the fix's day, as every other count (the metrics row) |
| the marketplace | the order's shop now and the new one must match — FailedPrecondition otherwise (another marketplace's statement can never carry the order) |
| the same shop | writes nothing, announces nothing |
| the write | under the order's row lock (`loadScopedOrder`), so a fix and a status move — or two fixes — queue: `orders.shop_id`, a NOTE row (no status, from `selling`) reading `Toko: <old> → <new>`, and an `order_shop_changes` row (00051) naming that note — the record the metrics read a past move's shop from |
| the event | `OrderShopChanged` (topic `order-shop-changed`), id `order-shop-changed:<change id>`, `occurred_at` the fix's instant. Two consumers, each its own subscription: the order metrics fold and settlement (`settlement-order-shop-changed`, [settlement rpc.md](../settlement_service/rpc.md#an-orders-account-moves-with-its-shop--moveordershop-2026-11-18)) |
| the metrics | the fix's day only: for each metric the order had counted before the fix's note row — created, its timeline moves into cancel / return / return_completed / lost, and Warehouse Fee's net — −n with the order's frozen figures under the old shop and +n under the new (`shopMoveRows`, written in `metricLockRank` order, the fee row last). A move after the fix counts under the new shop by its own event; a late event of a move before it counts under the old shop (`shopAsOf`) and the fix's −1 nets it. THE CANCEL is such a move: it counts under the shop the order was in at its own timeline row — the row INTO cancel, which `OrderCancelled` does not carry, so the fold looks it up (`shopAtCancel`: `cancelLogSQL`, then `shopAsOf`) and the re-fold reads that same row (`dayMoves`) — so a late, redelivered or re-folded cancel never lands on a shop the order only moved to later. A cancelled order fixed later moves `cancelled` −1 old / +1 new on the fix's day (`shopMoveCounts.Cancelled`), and Warehouse Fee's net (1 − cancels) is 0, so no fee row moves. Past days never change; the day re-fold rebuilds the same rows from `order_shop_changes` (`dayShopFixes`) |
| tests | `order_shop_update_test.go` (`InEveryStatus`: the eleven statuses fixed, the warehouse NotFound and another marketplace FailedPrecondition in each, `receipt_changed_at` left unset; `Policy`: the five selling roles, a write — never a monitor), `order_analytic_shop_fix_test.go`, `order_analytic_shop_fix_cancel_test.go` (a cancel then a fix, its event before or after the fix's; a fix then a cancel, either fold order; a fix at packed, back to pending, on to shipped — each re-folded with identical rows), raced in `order_shop_update_race_test.go` (two fixes chain; a fix against a return move, folded scrambled; crossing fixes fold with no deadlock) and `order_shop_fix_cancel_race_test.go` (a fix against a cancel, both orders of arrival, folded scrambled and re-folded); the import end to end in `cmd/app_development/order_shop_fix_import_test.go` |
| cost | the day re-fold over 20 000 orders, 40 000 moves and 2 000 fixes of one team's day, one seed, old and new interleaved in one process (`order_shop_fix_perf_test.go`, `-tags perfaudit`): every event lost (the dry run claims all) 20.9 s / 40 010 queries before → 21.4 s / 42 012 after (+2.5 %: one claim per fix event, the claim loop's own shape — none per move or order); all claimed 1.11 s / 6 → 1.19 s / 8 (+7.5 %: the fixes' read, twice). The as-of lookup is an index scan on `order_shop_changes_order_idx` per move, the fixes' counts on `order_timeline_logs_order_idx` per fix. The time is the pre-existing claim-one-event-per-statement loop (≈17.8 s of the 21 s), unchanged by the fix — no index or rewrite proposed. #211 (the cancel's shop): the re-fold's SQL is unchanged (42 012 queries before and after; its wall moved 33.2 s → 45.4 s on a host shared with other builders' Go tests — noise, not code). The CANCEL fold gains two index reads per cancel (`order_analytic_cancel_perf_test.go`, 20 000 cancelled orders, 2 000 fixed after the cancel, 200 folds a pass): 4 → 6 queries per fold; median wall per pass 1.27 / 2.73 / 1.29 s before → 2.03 / 1.85 / 2.89 s after (B/A interleaved, same seed) — within the host's noise, ≈ +3.7 ms per cancel at the medians; the row read on `order_timeline_logs_order_idx`, the as-of read on `order_shop_changes_order_idx` |

## Draft orders — `OrderDraftPush` and the blanks-only merge (#190, #191)

A **draft** is an incomplete order pushed in by a **third-party app**, which a person here finishes
and promotes. It lives in `order_drafts` / `order_draft_items`, not in `orders` — see
[database-schema.md](../../database-schema.md) for why (#190).

`OrderDraftPush` is worth documenting because it is not the CRUD it looks like: it is a
**create-or-update keyed on `(team_id, source, external_id)` that writes untouched fields only**.

```mermaid
sequenceDiagram
    participant App as third-party app
    participant D as OrderDraftService
    participant DB as order_drafts

    App->>D: OrderDraftPush — source, external_id, scraped text
    opt income_breakdown sent
        D->>D: sub_total + Σ amount = total? (san_money.Equal) — else InvalidArgument naming the three, nothing written
    end
    D->>DB: SELECT ... FOR UPDATE on (team_id, source, external_id)
    alt no such draft
        D->>DB: INSERT — nothing is touched yet, so every field is taken
        D-->>App: draft id, created = true
    else it already exists
        D->>DB: UPDATE only the fields absent from touched_fields
        Note over D,DB: a name in touched_fields is skipped entirely —<br/>a re-scrape can never destroy a person's work
        D-->>App: same draft id, created = false
    end
```

**The push's money, by JSON name.** A client posting Connect JSON names each field in lowerCamelCase. Money is a JSON
number (protobuf `double`), a fraction allowed — a draft keeps it as sent
([a-draft-keeps-its-platform-total-as-typed](../../business/order/context_decision.md#a-draft-keeps-its-platform-total-as-typed)).
A quoted number from a client written for the old `int64` still parses.

| JSON field | proto | what it is |
| --- | --- | --- |
| `platformTotal` | `platform_total = 15` | what the buyer paid the platform, as the app read it. Optional on a push (0 = could not see one); Promote refuses a draft still at 0 ([platform-total-is-required-at-finalize](../../business/order/context_decision.md#platform-total-is-required-at-finalize)). A person's typed figure is touched and wins |
| `items[].unitPrice` | `OrderDraftItem.unit_price = 6` | what the platform charged per unit for that row — the owner's `platform_price`. Information beside the mapping; deleted with the draft, never copied onto the order |
| `receiptCode` | `optional string receipt_code = 17` | the resi — the parcel's tracking number the app read (selling `00061`; the draft carries the resi after all, [the 2026-12-08 line](../../technical/frontend/san_warehouse_extension_decision.md#its-parts-talk-through-connectrpc-service-worker)). Trimmed, up to 64 characters — `OrderCreateRequest.receipt_code`'s rule. ⚠ **By presence, unlike every other push field:** left out = the draft keeps its resi (a new draft starts with none), so a re-push that read none never wipes it; sent = written (`""` clears), unless a person corrected it (`receipt_code` touched). No uniqueness check at the draft |
| `receipt` | `OrderReceipt receipt = 18` | the LABEL FILE the side panel uploaded (selling `00062`, [the-panel-uploads-the-label-file](../../technical/frontend/san_warehouse_extension_decision.md#the-panel-uploads-the-label-file)) — `document_id`, `filename`, `mime_type`, the order's shape and bounds; already in document_service and not verified, as `OrderCreateRequest.receipt` is not. **By presence, as the resi:** left out = the draft keeps its file; sent = written, an empty `document_id` clearing the file and its two labels — unless a person attached or removed one (`receipt` touched) |

**The resi on the reads.** `OrderDraft.receipt_code` (26) on every draft the push, `OrderDraftUpdate`, `OrderDraftDetail`
and `OrderDraftList` answer, and `OrderDraftRefItem.receipt_code` (5) on `OrderDraftByExternalRefs` — so a caller holding
a fresher tracking number sees a draft is behind without reading it whole. The web app's order form opened from a draft
(`?draft=`) starts with it in its Resi field, editable — a resi already in the field (typed, or read off a label) wins —
and placing sends what the field holds as `OrderCreateRequest.receipt_code`.

**The label file on the reads.** `OrderDraft.receipt` (27) on the same answers, and `OrderDraftRefItem.receipt` (6) on
`OrderDraftByExternalRefs` — always a message, an empty `document_id` = none — so the side panel's mark read knows
whether the draft holds a file, and which. The order form opened from a draft starts its File resi with it (seeded once
per draft; a file already attached wins; no label check runs on it — the check reads the bytes a person picks,
[receipt-check-takes-the-file-bytes](../../business/shipment/context_decision.md#receipt-check-takes-the-file-bytes)),
and placing sends it as `OrderCreateRequest.receipt`.

**The marketplace** (`Marketplace marketplace = 19` on the push, `OrderDraft.marketplace` 28; selling `00063`,
[an-extension-draft-carries-its-marketplace](../../technical/frontend/san_warehouse_extension_decision.md#an-extension-draft-carries-its-marketplace)):
which marketplace's tab the app read the order on — the side panel sends `SHOPEE` or `TIKTOK` on every Kirim and
Perbarui Draf. `defined_only`; `UNSPECIFIED` = not sent. ⚠ **By presence, as the resi:** a new draft takes what was
sent (none → `''`), a re-push writes it only when sent and otherwise keeps the draft's. It is the tab's fact, never a
person's edit — no touched mark, and `OrderDraftUpdate` does not take it — so no person's value exists for the push to
yield to. Push, `OrderDraftUpdate`, Detail and List answer it (`UNSPECIFIED` = not known). The order form opened from a
draft starts its Marketplace filter with it; when the draft names a shop, with that shop's (read off the shop lists
ShopSelect reads), so a seeded shop is never cleared by a marketplace that disagrees with it.

**The marketplace's income breakdown** (`OrderIncomeBreakdown income_breakdown = 20` on the push, JSON
`incomeBreakdown`; `OrderDraft.income_breakdown` 29; selling `00065`,
[an-order-carries-its-marketplace-deductions](../../business/settlement/context_decision.md#an-order-carries-its-marketplace-deductions)):
what the marketplace says it will pay out for the order — `subTotal` (Shopee's *Subtotal Pesanan*), `deductions[]`
(`name` — the marketplace's own words, `code` — its own code, `""` when none, `amount` SIGNED as given: a fee −, a voucher
or shipping line +) and `total` (*(Estimasi) Total Penghasilan*). Validation: `sub_total > 0`, every figure finite, at
most 50 lines, a name 1–200 characters, a code up to 64. The handler then checks **`sub_total + Σ amount = total`** with
`san_money.Equal` (never `==`, never rounded): a breakdown that does not add up — or a line whose name is only spaces —
refuses the WHOLE push (`InvalidArgument`, its words naming the subtotal, the deductions' sum, what they make and the
total) and writes nothing; the extension runs the same check first and pushes without the breakdown when it fails.
⚠ **By presence, as the marketplace:** left out = the draft keeps its breakdown (a new draft starts with none); sent =
written WHOLE — subtotal, total and every line from that one push, in the same UPDATE as the draft's other fields, names
and codes trimmed, the lines in the marketplace's order. The marketplace's read, never a person's edit: no touched mark,
and `OrderDraftUpdate` does not take it. Push, `OrderDraftUpdate`, Detail and List answer it (unset = none). The order
created from the draft keeps it — see [A draft becomes an order](#a-draft-becomes-an-order--ordercreate-with-order_draft_id).

> ⚠ **Changed 2026-10-23** (selling `00026`/`00027`). `marketplaceTotal` was renamed **`platformTotal`** (same field
> number 15, so a binary-protobuf client is unaffected) and `shippingCost` (10) was **dropped** — a draft carries no
> shipping money ([an-order-records-no-shipping-cost](../../business/order/context_decision.md#an-order-records-no-shipping-cost)).
> A JSON client must send `platformTotal` and stop sending `shippingCost`. Connect DISCARDS unknown JSON fields
> rather than refusing them, so a client still sending `marketplaceTotal` gets a 200 and a draft at 0 — which then
> fails Promote with *"an order must say what the buyer paid on the marketplace"*. The same rename applies to
> `OrderDraft.platformTotal` on every read and to `OrderDraftUpdate`.

**Why the RPC name carries the rule.** The app and the person authenticate as the **same user** — the
app logs in as one, because there is no machine identity in this system — so *identity cannot tell
them apart*. `OrderDraftPush` yields to a human; `OrderDraftUpdate` (#193) always wins and marks what
it wrote. Merging the two into one handler would erase the only thing distinguishing them.

Four details that are decisions rather than implementation:

- **It is "untouched fields only", NOT "empty fields only".** An untouched field the app has changed
  its mind about *is* updated — the app remains the authority on everything nobody here has claimed.
- **The address is one touched field, not six names.** Somebody who corrects a kecamatan has
  corrected the address, and rewriting the other parts of the draft's address row around their fix would leave a
  hybrid address that was never true anywhere.
- **`items` is one touched field too.** Once a person has edited any line, the app stops rewriting
  the lines altogether. Per-line merging would need a per-line touched mark; the rule that matters —
  a re-scrape never destroys a person's correction — holds without one. While untouched, the lines are replaced
  **wholesale**, so a line the app no longer sees disappears rather than lingering.
- **A draft stores no mapping** (selling `00047`,
  [a-draft-stores-no-mapping](../../technical/frontend/order_draft_decision.md#a-draft-stores-no-mapping)). The app does
  not know our catalogue ids, and a client matching titles against our catalogue would guess wrong silently, so a line
  is the platform's reference only (`OrderDraftItem.product_id` / `OrderDraftLineEdit.product_id` reserved); the CS maps
  each one in the order form, straight into the order's lines.

**The author follows the push.** A draft is personal, and a colleague cannot pick one up — so
re-pushing under the right person's login is the only way to hand a draft over. That makes
reassignment the escape hatch "personal" leans on rather than an accident.

**A draft publishes nothing.** `OrderCreatedEvent` fires at placement (#153) and revenue consumes it
(#75). A draft that published would put an unfinished scrape into the month's margin — promote (#194)
is the only door into revenue.

### Reading drafts — two narrowings, not one (#192)

`OrderDraftList` and `OrderDraftDetail` both apply **two** restrictions, and they are different kinds
of thing:

| | What it is | Enforced by |
| --- | --- | --- |
| `team_id` | the authorization **scope** (`use_scope`) | the access interceptor |
| `author_user_id` | a **handler filter** — a draft is personal working state | the query itself |

⚠ **The scope is not optional just because the list is personal.** A team-level role policy on a
message with no `use_scope` field is evaluated against the *root team*, where almost nobody is a
member — so "simplifying" this to author-only would leave a policy that authorizes nobody.

A colleague's draft reads as **NotFound**, not PermissionDenied: the caller holds a perfectly good
role in the team, and "exists but is not yours" would leak that a given external ref has already been
scraped by somebody else.

**The list carries a count, not lines.** `item_count` is aggregated in one `GROUP BY` for the whole page — computing
it client-side would mean loading every draft's lines to render one page of a list. 🔄 *(2026-11-06)*
`unmapped_item_count` is gone (reserved 18): a draft stores no mapping, so the list counts none
([the-drafts-list-counts-no-mapping](../../technical/frontend/order_draft_decision.md#the-drafts-list-counts-no-mapping)).
The page's buyers come from their address rows in one more `order_draft_id IN` read.

**The list carries the set's ready count** (#16, 2026-11-04) — `ready_count`, the drafts of the WHOLE filtered set (every
page) with nothing left before Promote, so the drafts screen's *Ready* card reads the backlog and not the page on screen
([the-draft-summary-is-three-cards](../../technical/frontend/order_draft_decision.md#the-draft-summary-is-three-cards)). It is
`readyDrafts` (order_draft_list.go), the SQL twin of the frontend's `draftGaps`, rule for rule: a shop, a warehouse, a
customer name and an address line (the draft's `order_draft_addresses` row, an `EXISTS`), a courier, an order date, a
sell price, at least one line, and not a `manual` draft — no mapping (2026-11-06). Stock is not in it — only the order
form reads the warehouse's availability. One extra `COUNT(*)` on the same narrowed query, run before the page's own
reads (a GORM `Session` copies the statement, so it must not see their ORDER/OFFSET). Perf: 5 queries, ≈10 ms median
at 5 000 drafts for one author (`TestPerf_OrderDraftListReadyCount`, re-measured 2026-11-06) — fast, no audit file.

**The search and the shop filter** (#376, 2026-12-11,
[the-drafts-list-searches-and-filters-by-shop](../../technical/frontend/order_draft_decision.md#the-drafts-list-searches-and-filters-by-shop))
— `OrderDraftListFilter.search` (2) and `shop_id` (3) narrow the scoped query BEFORE the ready count, so the total, the
page and `ready_count` all follow them, as the order list's cards follow its filters.

| | |
| --- | --- |
| the shop | `shop_id = ?` beside the scope; 0 = every shop. Another team's shop lists nothing — the team scope still holds |
| the search | trimmed (`strings.TrimSpace`), `""` = none, up to 100 characters (proto). Each column's `ILIKE '%term%'`, a typed `%`, `_`, `\` taken literally (`likeEscaper`): the order number (`external_id`), the username, the resi (`receipt_code`) on the draft; the buyer's name and phone on its address row; the titles of its lines (`external_name`). A draft matching on two lines is ONE draft in the total and one row — an id set or an `EXISTS`, never a join. No draft id (it is on no screen) |
| the shape | `orderDraftSearchMatch` (`selling_v1/order_draft_search.go`), picked per term class by measurement: a term with a run of three letters or digits (`trigramsServe`) → **ids first**, `order_drafts.id = ANY(ARRAY(<drafts UNION addresses UNION lines>))`, each arm a GIN trigram index (selling `00064`); a shorter one → **the scan**, the draft's own columns then a correlated `EXISTS … OFFSET 0` on its address row and on its lines (the fence keeps each a per-draft probe — unfenced, the planner hashes every team's rows) |
| cost | 600–920 ms → **4–11 ms** for an order number, phone, username, resi, name or rare title word; a 2-character term 42–64 ms; a title word on half the drafts 115–178 ms (finding 1 — it reads every team's matching lines). Writers within noise; an edit of a searched column is no longer HOT. [OrderDraftList.md](../../../audits/services/selling_service/performances/OrderDraftList.md) |
| tests | `order_draft_list_search_test.go` — each field in both shapes in another letter case, a draft once for two lines, nothing found counts nothing, no colleague's or other team's draft, `%`/`_` literal, the trim, the shop, another team's shop, the ready count under each filter; mutation-checked. Probe: `TestPerf_OrderDraftListSearch` (`-tags perfaudit`) |

```mermaid
flowchart LR
  F["team_id + author_user_id + source + shop_id"] --> T{"a search term?"}
  T -->|"no"| Q["the narrowed query"]
  T -->|"a run of three letters or digits"| I["ids first - drafts UNION addresses UNION lines, each a trigram index, then order_drafts.id = ANY(ids)"]
  T -->|"shorter"| S["the scan - own columns, then EXISTS on the address row and on the lines, OFFSET 0, per draft in scope"]
  I --> Q
  S --> Q
  Q --> R["readyDrafts - COUNT - ready_count"]
  Q --> C["COUNT - total_items"]
  Q --> P["ORDER, OFFSET, LIMIT - the page"]
  P --> G["GROUP BY draft_id - item counts"]
  P --> A["order_draft_addresses - the page's buyers"]
```

### The human edit path — `OrderDraftUpdate` (#193)

The other half of the merge rule. `OrderDraftUpdate` **always wins** and **marks every field it
writes as touched**; `OrderDraftPush` then refuses to overwrite anything carrying that mark. Neither
handler makes sense read alone.

**Presence decides what was edited, not emptiness.** Every field is `optional`, so a field left unset
is neither written nor marked. If "unset" and "set to empty" were indistinguishable, the first save
anybody made would mark every field touched and freeze the whole draft against the app forever — and
clearing a wrongly-scraped phone number would stop being expressible at all.

**The resi is an edit like the others** (`optional string receipt_code = 16`, selling `00061`): set = written trimmed, up
to 64 characters (the order's rule), and `receipt_code` marked touched, so the app's next push leaves it; `""` (or spaces
alone) clears it and still marks it; unset = the draft keeps its resi. A push racing the edit waits on the draft's
`FOR UPDATE` and then reads the mark (`TestInterleave_OrderDraftResi_APushWaitsForThePersonsEdit`, `-tags raceaudit`).

**The label file is an edit like the others** (`OrderReceipt receipt = 17`, selling `00062`,
[the-panel-uploads-the-label-file](../../technical/frontend/san_warehouse_extension_decision.md#the-panel-uploads-the-label-file)):
set = written as sent and `receipt` marked touched, so the side panel's next push leaves it; an empty `document_id`
removes the file and its two labels (Edit Resi's rule) and still marks it; unset = the draft keeps its file. A push
racing the edit waits on the draft's lock and then reads the mark
(`TestInterleave_OrderDraftLabelFile_APushWaitsForThePersonsEdit`, `-tags raceaudit`).

**The lines are sent as the complete desired set** (`items`, a wrapper message so it has presence —
absent means "leave the lines alone", present-and-empty means "this draft has no lines"). An id edits
an existing line, `id = 0` adds one, and an omitted line is **deleted**: a buyer who cancels one line
of three must be able to say so, or the draft stays unpromotable forever over a line nobody wants.

⚠ **The edit cannot carry the scraped text.** `external_sku` / `external_name` are absent from
`OrderDraftLineEdit` by design — a request that could rewrite them could quietly make the evidence
agree with a wrong mapping, which is the one failure that keeping both halves on the line was meant
to catch. A hand-added line has empty external text, which truthfully says nobody scraped it.

### Pruning — `OrderDraftDelete` (#193)

**Bulk, and a hard delete.** Nothing expires (§6.7), so this is the only thing between the list and a
graveyard, and an app pushing continuously fills that list faster than a person deletes one at a
time. Hard rather than soft because a draft is working state that was never an order — a soft-deleted
draft would be a row every future reader has to remember to exclude, which is precisely the trap the
separate table was built to avoid. The lines go with it via `ON DELETE CASCADE`.

**Fewer deleted than asked for is a normal answer.** An id already gone, or never the caller's, is
skipped rather than failing the batch: deleting is idempotent by nature, and refusing over one stale
id would make a bulk prune unusable exactly when the list is long enough to need one. The scope and
the author are in the `WHERE` rather than checked beforehand, so there is no window in which the ids
stop being the caller's.

### A draft becomes an order — `OrderCreate` with `order_draft_id`

There is no promote RPC ([a-draft-becomes-an-order-through-order-create](../../business/order/context_decision.md#a-draft-becomes-an-order-through-order-create)).
The draft page's **Promote** sends the same `OrderCreate` the create form sends, built from what is on its screen,
plus `order_draft_id`. `OrderDraftPromote` was removed: it rebuilt the order from the stored draft by hand, and that
copy had already drifted (it never set the marketplace ref).

```mermaid
sequenceDiagram
    participant CS as CS person
    participant UI as the draft page
    participant S as OrderService
    participant I as inventory_service
    participant R as consumers

    CS->>UI: Promote
    UI->>S: OrderCreate — what is on screen + order_draft_id
    S->>S: the draft is this team's and this caller's? else NotFound
    rect rgb(240, 240, 240)
        Note over S,I: one transaction
        S->>S: INSERT the order header
        S->>S: DELETE the draft RETURNING its income breakdown — nothing deleted means another Promote won, so roll back
        opt the deleted row carried a breakdown
            S->>S: UPDATE the order with it — the three columns, as the row stood when deleted
        end
        S->>I: OrderTransactionCreate — the order's lines leave the warehouse
        I-->>S: each line's cost, cost with markup, markup and total
        S->>S: INSERT the lines with that money only
    end
    S->>R: Event with OrderPlaced, after the commit
    S-->>UI: the order
```

**One door.** Everything the order says comes from the request — the request's validation and `placeOrder` in
[order_place.go](../../../backend/services/selling_service/selling_v1/order_place.go) — so a promoted order meets every
rule a typed one does, by construction. The page sends what is on screen, not what is saved: unsaved edits, bundle and
split rows as their products, and what a draft cannot store (receipt, tracking number, note), which now reach the order.

**The draft's facts reach the order through the page.** The app's pushed values — the platform's two dates (`00020`),
what the buyer paid (`00022`, `platform_total`), the buyer's username — seed the page, a person may correct them, and
Promote sends them. The marketplace REF is the draft's `external_id`, seeded the same way; a `manual` draft's
`external_id` is a minted `form-…` id, so its ref is typed
([an-order-ref-is-required-by-the-rpc](../../business/order/context_decision.md#an-order-ref-is-required-by-the-rpc)).
The catalogue label (`product_code`, `name`) is the page's, from the products it mapped.

**The one exception: the marketplace's income breakdown comes from the draft's ROW** (selling `00065`,
[an-order-carries-its-marketplace-deductions](../../business/settlement/context_decision.md#an-order-carries-its-marketplace-deductions);
`OrderCreateRequest.order_draft_id`'s comment names it). It is the marketplace's read and sits on no form, so the
draft's `DELETE … RETURNING income_sub_total, income_total, income_deductions` hands it to the order, which writes the
three columns in the same transaction (`keepDraftIncome`, `order_create.go`) and carries it in its answer and its Order
Placed. It is read **as the row stands when deleted**: a re-push landing between the page's read and the commit is the
one kept — a push holding the row makes the DELETE wait and then return the pushed set; a DELETE first makes the push
wait, find no draft and start a new one (`TestInterleave_OrderIncome_TheCreateTakesTheRowAsItStandsWhenDeleted`). A draft
without one, a typed order and a file import leave the order with none (the three columns NULL).

**One transaction, and one order per draft.** `orders` and `order_drafts` are the same service in the same database,
so the order is written and the draft deleted together (`placeOrder`'s `inTx`). A refused order — no stock, no fee
rate, a missing field — rolls the deletion back and leaves the draft to fix. Two Promotes of one draft: the second's
DELETE waits on the first's row lock, then finds nothing, answers `Aborted` and rolls its order back; done one after
the other, the second is `NotFound` at the lookup.

**The line carries no marketplace price**
([an-order-line-carries-no-marketplace-price](../../business/order/context_decision.md#an-order-line-carries-no-marketplace-price)).
A draft row's `unit_price` stays on the row and is deleted with the draft; the order's money is the take's, as on any
order.

> ⚠ **The warehouse id is NOT re-checked.** `team_service` has no by-id existence RPC selling_service
> could call, and inventing one for this was out of scope. A warehouse deleted underneath a draft
> surfaces as the stock pick failing, which is late and reads as a stock problem. Worth fixing when
> something else needs that lookup.

**This is where the `OrderPlaced` event fires for a draft, and the only place a draft ever reaches a consumer.**
Pushing and editing publish nothing at all — there is a test asserting exactly that, because "a draft must never
publish" is the kind of rule that is only ever violated by accident.

**A borrowed line needs its return map** — the check is `placeOrder`'s, the same for both buttons. See
[the return map](#a-borrowed-products-return-map--productreturnmapcreate-and-productreturnmapbyids).

## A borrowed product's return map — `ProductReturnMapCreate` and `ProductReturnMapByIds`

[the-return-map-is-selling-services-and-read-by-ids](../../technical/frontend/order_create_decision.md#the-return-map-is-selling-services-and-read-by-ids):
`product_return_maps` (`00024`) records which of a selling team's **own** products a **borrowed** product — another
team's, sold by this one — comes back as when its order is returned. Both RPCs are on `TeamReturnConfigurationService`,
beside the return warehouse: the owner's [order_return.md](../../business/order/order_return.md) §Table Must Have lists
the two tables together, and order create reads both without calling another service.

```mermaid
sequenceDiagram
    autonumber
    participant UI as Return Mapping card
    participant SELL as selling_service
    participant P as product_service

    UI->>SELL: ProductReturnMapByIds(team, the borrowed products on the order)
    SELL-->>UI: the pairs already standing — shown locked, named from ProductByIds
    UI->>SELL: ProductReturnMapCreate(team, borrowed, ours) — at the confirmed pick
    SELL->>P: ProductByIds — who owns each of the two
    alt borrowed is ours, or ours is another team's, or borrowed does not exist
        SELL-->>UI: FailedPrecondition or NotFound — nothing written
    else owners as expected
        SELL->>SELL: INSERT … ON CONFLICT (team_id, shared_product_id) DO NOTHING
        opt a pair already stands
            SELL->>SELL: read the standing row
        end
        SELL-->>UI: the pair that stands, created true or false
    end
    UI->>SELL: OrderCreate — from the form or a draft's Promote
    SELL->>P: ProductByIds — each line's owner, looked up once
    alt the lookup failed
        SELL-->>UI: Unavailable — not placed, try again
    else a borrowed line has no pair
        SELL-->>UI: FailedPrecondition, naming every unmapped product by its product code
    else every borrowed line is mapped
        SELL->>SELL: the cost read, the credit check, the fee, then the transaction
    end
```

| | |
| --- | --- |
| the write | `ProductReturnMapCreate(team_id, shared_product_id, own_product_id)` — its own call, never part of `OrderCreate` ([the-map-is-written-when-it-is-picked](../../technical/frontend/order_create_decision.md#the-map-is-written-when-it-is-picked)). One `INSERT … ON CONFLICT DO NOTHING` on the unique source; a pair already standing is **never overwritten** ([a-return-map-is-written-once](../../business/order/context_decision.md#a-return-map-is-written-once)) — it is read back and returned with `created = false`, and may name a different own product from the one asked for. Two queries at most. Nothing ever `UPDATE`s a row |
| its refusals | `FailedPrecondition` when the "borrowed" product is the team's own ([an-own-line-never-touches-the-map](../../business/order/context_decision.md#an-own-line-never-touches-the-map)) or "our" product is not the team's ([a-return-never-clones-a-product](../../business/order/context_decision.md#a-return-never-clones-a-product)); `NotFound` when the borrowed product does not exist; `Unavailable` when the owners cannot be looked up — a pair written unchecked could not be taken back |
| the read | `ProductReturnMapByIds(team_id, filter.ids)` — the `ByIds` shape, 1–100 borrowed ids, keyed by borrowed id, the `PAIR` slice (`own_product_id`, `created_at_unix`). An unmapped product is absent. The team is the filter as well as the scope: another team's map of the same product is never seen. One query, not paged |
| order create | `placeOrder` — both doors — looks up each line's owner **once** (`lineOwners`, the same `ProductCatalog` port), then refuses a line whose owner is known and is not the ordering team when the team holds no pair for it, naming every such product at once ([a-borrowed-line-needs-its-map-at-create](../../business/order/context_decision.md#a-borrowed-line-needs-its-map-at-create)). One query on the unique index, before the cost read, the credit check and the transaction. An own-only order reads nothing. The credit check reads the same owners |
| ⚠ a failed owners lookup | **refuses the create** (`Unavailable`), as [a-failed-owner-lookup-refuses-the-create](../../business/order/context_decision.md#a-failed-owner-lookup-refuses-the-create) decided. Until this pass the credit check failed open on it; the map check cannot — without owners a borrowed line cannot be told from an own one |
| policy | all three requests: Root, Administrator, Selling Owner, Selling Admin, Selling CS — the roles that create orders |
| names | not stored — the form names our product from `ProductByIds`, the read it already makes |
| concurrency | ✅ safe — the phantom insert is closed by the unique index: N concurrent maps of one product leave one row and every caller is handed it; the interleave shows the second insert waiting on the first and reading its pair (`product_return_map_create_race_test.go`) |

## Produk Turunan — `ProductDerivedList` (2026-11-27, #140)

[produk-turunan-is-the-return-map](../../business/product/context_decision.md#produk-turunan-is-the-return-map): a
product's *Produk Turunan* IS its return maps, read in **both directions and across teams** — the product's own page and
the Discover detail draw it. A separate read on `TeamReturnConfigurationService`: the order form's
`ProductReturnMapByIds` above stays team-scoped, and another team's map is still never seen there.

```mermaid
sequenceDiagram
    autonumber
    participant UI as Produk Turunan - product page or Discover detail
    participant SELL as selling_service
    participant P as product_service
    participant T as team_service
    participant I as inventory_service

    UI->>SELL: ProductDerivedList(team, product) - asked from the address, beside the product's own read
    SELL-->>UI: derived_from - the maps whose own product it is, derived_to - every team's map from it, each with its total
    par as soon as the maps answer, in one query function
        UI->>P: ProductByIds - name, SKU, cover, each borrowed product's owner
    and
        UI->>I: DiscoverStockByIds - ready stock, every warehouse
    and no Turunan dari line
        UI->>T: TeamByIds - the maps' teams
    end
    opt a Turunan dari line - its team is its product's owner
        UI->>T: TeamByIds - the maps' teams and the owners, once the records answer
    end
```

| | |
| --- | --- |
| the read | `ProductDerivedList(team_id, filter.product_id)` — two statements, one per direction: `own_product_id = ?` (*Turunan dari*) and `shared_product_id = ?` (*Turunannya*, every team's). Each map is `ProductReturnMap` — `team_id`, `shared_product_id`, `own_product_id`, `created_at_unix` |
| the scope | `team_id` only **authorizes** — the maps are every team's. A product no map names reads two empty lists |
| several sources | the map is unique on its SOURCE, not on its own product ([the-map-is-unique-on-its-source](../../business/order/context_decision.md#the-map-is-unique-on-its-source)): a team may land several borrowed products on one own product, and each is its own *Turunan dari* row |
| capped, not paged | each direction is its **newest 200** maps (`created_at DESC, id DESC`) — CommonPagination's largest page and the `max_items` of the three by-ids reads that name the rows — with `derived_from_total` / `derived_to_total` beside it (`COUNT(*) OVER ()`, counted before the `LIMIT`), so the section's count is never short |
| names | not here — the screen names the rows with ProductByIds, TeamByIds and DiscoverStockByIds, the reads the Discover detail already makes (`features/products/queries.ts` `useProductDerived`) |
| policy | Root, Administrator, Selling Owner, Selling Admin, Selling CS — Discover's (`ProductDiscover`) and `ProductReturnMapByIds`'; a warehouse role is refused. `NO_SIDE_EFFECTS`: the monitor and an agent's credential may call it. Pinned by `TestProductDerivedList_DiscoversPeopleReadAndAWarehouseIsRefused` |
| performance | 2 queries flat, each an index seek since selling `00056` (`product_return_maps (shared_product_id)` and `(own_product_id)`, [a-pure-index-is-added-without-asking](../../technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)): ≈0.5 ms at 10 000 maps, ≈1.0 ms at 50 000 (a seq scan before: 2.4 / 7.9 ms); the writer unchanged within noise ([ProductDerivedList.md](../../../audits/services/selling_service/performances/ProductDerivedList.md)) |

## The shop, asked by other services — `ShopAccessCheck`

One call answers the shop, its primary CS and whether a user may **write** on it
([one-call-answers-the-shop-and-the-access](../../business/shop/context_decision.md#one-call-answers-the-shop-and-the-access)).
The settlement importer asks it before storing a statement; settlement asks it for an imported shop row's
primary CS ([settlement-asks-the-shop-for-its-primary-cs](../../business/settlement/settlement_importer_decision.md#settlement-asks-the-shop-for-its-primary-cs)).
Both call it over Connect, forwarding the caller's own token.

```mermaid
sequenceDiagram
    participant C as caller — the importer, or settlement
    participant S as ShopAccessCheck
    participant DB as shops, shop_users
    participant R as user_service's role resolver
    C->>S: team_id, shop_id, user_id — under the caller's token
    S->>DB: a shop of this team — open or closed
    alt none — another team's, or never existed
        S-->>C: NotFound
    else found — open, or closed and flagged
        S->>DB: the primary grant, and the user's own grant — one read
        opt the user holds no grant
            S->>R: the user's role in the team, and in the root team — cached
        end
        S-->>C: the shop with status, closed_at_unix, primary_user_id, is_have_access
    end
```

| | |
| --- | --- |
| `is_have_access` | granted the shop, or the team's owner or admin, or root or admin ([a-write-needs-a-grant-or-a-manager](../../business/shop/context_decision.md#a-write-needs-a-grant-or-a-manager)). A grant answers it without asking for a role |
| `primary_user_id` | the grant flagged `is_primary` — 0 = none |
| the roles | `RoleReader`, an interface selling owns; the composition root answers it with the access interceptor's resolver, so it is the same cached lookup every request pays for |
| a closed shop | **answered**, `shop.status = SHOP_STATUS_CLOSED` with its `closed_at_unix` — each caller decides ([a-closed-shop-refuses-only-new-selling](../../business/shop/context_decision.md#a-closed-shop-refuses-only-new-selling)). The settlement importer and settlement's primary-CS lookup accept it, so a closed shop's last statements import; financial_account's `ShopOfTeam` adapter (`cmd/app_development/financial_account_deps.go`) refuses it as `NotFound` — no new account link ([a-closed-shop-takes-no-new-account-link](../../business/shop/context_decision.md#a-closed-shop-takes-no-new-account-link)); the order writes refuse it (below). *(2026-11-06: `status` replaced `deleted`, selling `00043`)* |
| in-process | the body is `shopAccess` (`selling_v1/shop_write_gate.go`) — the same answer this service's own order writes read, with no RPC hop |

### The write gate on new selling — `refuseShopWrite` (2026-11-05)

`OrderCreate` (and so a draft's Promote), `OrderDraftPush` naming a shop, and `OrderDraftUpdate` setting one ask
`shopAccess` **in-process**, before any stock moves or any row is written
([a-write-needs-a-grant-or-a-manager](../../business/shop/context_decision.md#a-write-needs-a-grant-or-a-manager)). The
caller is the request's identity; a call with none holds no grant and no role, so it is refused like a stranger.

```mermaid
flowchart TD
  W["OrderCreate, a draft's Promote, OrderDraftPush with a shop, OrderDraftUpdate setting a shop"] --> A["shopAccess - the shop, the caller's grant, the role if no grant"]
  A -->|"another team's, or none"| NF["NotFound - shop not found"]
  A -->|"closed"| FP["FailedPrecondition - NAME: the shop is closed"]
  A -->|"no grant, not owner or admin, not root or admin"| PD["PermissionDenied - You have no access to NAME"]
  A -->|"granted, or a manager"| OK["the write goes on - the take, the row"]
```

| | |
| --- | --- |
| refused | `PermissionDenied`, *"You have no access to <shop> — ask the team's owner or admin for it"* — the importer's words · a closed shop `FailedPrecondition`, *"<shop>: the shop is closed — it takes no new orders"* ([a-closed-shop-refuses-only-new-selling](../../business/shop/context_decision.md#a-closed-shop-refuses-only-new-selling)) |
| not gated | reads (`ShopList`, `OrderList`, reports) · a draft push with no shop yet · an edit that leaves or clears the shop · the order moves and the order imports (`OrderStatusChange`, `ShopeeOrderImport`, `TiktokOrderImport`) — a closed shop's placed orders run to their end ([order-moves-stay-team-wide](../../business/shop/context_decision.md#order-moves-stay-team-wide)) |
| the picker | `ShopList` `writable` (below) — the order form's `ShopSelect` (the draft page is the same form) and the statement import dialog ask it |
| cost | 2 indexed reads (the shop by PK, `shop_users` by `(shop_id, user_id)`) + the cached role; `OrderCreate`'s whole create is 8 queries ≈3.2 ms (`TestPerf_OrderCreateKeyLookup`), was 7 |
| concurrency | the gate itself takes no lock — a revoke landing between it and the write lets that one write through, serializable as *write, then revoke*. A **close** cannot: `placeOrder` re-reads the shop `FOR SHARE` inside its transaction (`refuseClosedShopInTx`), which ShopClose's `FOR NO KEY UPDATE` waits on — the order commits before the close, or reads it closed and is refused, its take returned (`TestRace_ShopClose_OrderCreate`; [lock-order](../../../audits/services/selling_service/concurrency/lock-order.md)) |
| tests | `shop_write_gate_test.go` — `TestOrderCreate_NeedsAGrantOrAManager` · `TestOrderCreate_AClosedShopOrAnotherTeamsIsRefused` · `TestOrderCreate_AShopClosedDuringTheTakeIsRefused` · `TestOrderDraftPush_NeedsAGrantOrAManager` · `TestOrderDraftUpdate_SettingTheShopNeedsAGrantOrAManager` · `TestShopList_WritableIsTheCallersShops`; `shop_access_check_test.go` (a closed shop answered flagged); e2e `writes_need_a_shop_grant.spec.ts`, `the_closed_shop.spec.ts` |

## A shop is closed, never deleted — `ShopClose` and `ShopReopen` (2026-11-06)

There is no delete: `ShopDelete` is gone, and a shop made by mistake is closed too
([a-shop-is-closed-never-deleted](../../business/shop/context_decision.md#a-shop-is-closed-never-deleted)). `shops.status`
(`open` | `closed`) and `closed_at` replaced `deleted` (selling `00043`, which filled every deleted shop in as closed at its
`updated_at`). Both RPCs are the team's owner or admin, or root or admin; both answer the shop as it now stands, with its
primary CS.

```mermaid
flowchart TD
  C["ShopClose"] --> L1["lockShopRow - the shop FOR NO KEY UPDATE"]
  L1 -->|"another team's, or none"| NF1["NotFound"]
  L1 -->|"already closed"| I1["answered as it is - closed_at untouched"]
  L1 -->|"open"| U1["UPDATE status closed, closed_at now"]
  R["ShopReopen"] --> L2["lockShopRow - the shop FOR NO KEY UPDATE"]
  L2 -->|"another team's, or none"| NF2["NotFound"]
  L2 -->|"already open"| I2["answered as it is"]
  L2 -->|"closed"| H["an OPEN shop of the team with its code?"]
  H -->|"yes"| FP["FailedPrecondition - NAME cannot reopen: the open shop HOLDER holds the code CODE"]
  H -->|"no"| U2["UPDATE status open, closed_at NULL"]
  U2 -->|"one took the code in the same instant - the partial unique index"| FP2["FailedPrecondition - by the code"]
```

| | a closed shop |
| --- | --- |
| refused | a new order (`OrderCreate`, a draft's Promote), a draft pushed onto it or edited to it — *"<shop>: the shop is closed — it takes no new orders"* ([a-closed-shop-refuses-only-new-selling](../../business/shop/context_decision.md#a-closed-shop-refuses-only-new-selling)) · `ShopUpdate` — FailedPrecondition, *"the shop is closed — reopen the shop first"* ([a-closed-shop-locks-all-but-its-grants](../../business/shop/context_decision.md#a-closed-shop-locks-all-but-its-grants)) · a new withdrawal-account link (`ShopOfTeam` → NotFound, [a-closed-shop-takes-no-new-account-link](../../business/shop/context_decision.md#a-closed-shop-takes-no-new-account-link)) |
| still served | `ShopDetail`, `ShopAccessCheck` (flagged) · the grants and the primary CS (`ShopUserAdd`/`Remove`/`SetPrimary`) · its statements (the settlement importer) · its placed orders' moves and the order imports · its drafts, which stay listed and wait — after a reopen they promote again ([a-close-leaves-the-drafts-waiting](../../business/shop/context_decision.md#a-close-leaves-the-drafts-waiting)) |
| the code | unique among OPEN shops only — `shops_team_code_open_unique (team_id, shop_code) WHERE status = 'open'` — so the close frees it and `ShopCreate` may reuse it; the reopen is refused while an open shop holds it, naming that shop ([a-shop-code-is-unique-among-open-shops](../../business/shop/context_decision.md#a-shop-code-is-unique-among-open-shops)). The `00043` fill renames nothing: a deleted shop whose code was reused reopens only after one is renamed |
| idempotent | a second close keeps the first `closed_at`; a reopen of an open shop changes nothing — two managers at once is one close (`TestRace_ShopClose_SameShopAtOnce`) |
| concurrency | the row lock queues a close with an edit, a reopen and a grant write on the same shop; an order being placed holds the row `FOR SHARE` from its in-transaction re-check, so it commits before the close or is refused after it (`TestRace_ShopClose_OrderCreate`, mutation-checked). Two closed shops of one code reopened at once: exactly one wins (`TestRace_ShopReopen_TwoShopsOneCode`). Safe — [lock-order](../../../audits/services/selling_service/concurrency/lock-order.md) |
| cost | ShopClose 4 statements, ≈1.1 ms median; ShopReopen 5 (the holder by `shops_team_code_open_unique`), ≈1.2 ms — every read by index (`TestPerf_ShopClose`, `TestPerf_ShopReopen`, `-tags perfaudit`) — fast |
| tests | `shop_close_test.go`, `shop_reopen_test.go` (roles, idempotency, NotFound, the code freed and the clash naming its holder, drafts waiting then promoting) · `shop_update_test.go` `TestShopUpdate_AClosedShopIsRefused` · `shop_user_test.go` (grants editable on a closed shop) · `shop_detail_test.go` · `shop_list_test.go` (status) · `shop_status_migration_test.go` (the `00043` fill) · `shop_close_race_test.go` (`-tags raceaudit`) · e2e `shops.spec.ts`, `the_closed_shop.spec.ts` |

## The shop list's filters — `ShopList` (#16)

`ShopListFilter` carries `q`, `marketplace`, `primary_user_id` and `no_primary` (2026-11-04), and `status`
(2026-11-06); each narrows the whole set on the server, so the count and the pages agree with the rows. The primary is a flag on a grant
([the-primary-cs-is-a-flag-on-a-grant](../../business/shop/context_decision.md#the-primary-cs-is-a-flag-on-a-grant)), never a
column of `shops`, so the two CS filters ask `shop_users` (by `shop_users_one_primary_idx`). A person and *nobody* at once
is refused, InvalidArgument. Perf: 3 queries, ≤ 4.3 ms median over 500 shops a team (`TestPerf_ShopListFilters`) — fast.

| filter | WHERE |
| --- | --- |
| `status` *(2026-11-06)* | UNSPECIFIED and `OPEN` → `status = 'open'` — **the default**, so every picker and the list read open shops unless they ask · `CLOSED` → `status = 'closed'` · `ALL` → none ([a-shop-is-closed-never-deleted](../../business/shop/context_decision.md#a-shop-is-closed-never-deleted)). By `shops_team_status_idx (team_id, status)`; 3 queries, ≤ 2.2 ms median for closed or all over 500 shops (one in five closed) — fast |
| `marketplace` ≠ UNSPECIFIED | `marketplace = <text>` |
| `primary_user_id` > 0 | `id IN (SELECT shop_id FROM shop_users WHERE is_primary AND user_id = ?)` |
| `no_primary` | `NOT EXISTS (SELECT 1 FROM shop_users WHERE shop_id = shops.id AND is_primary)` |
| `writable` *(2026-11-05)* | none for a manager (the team's owner or admin, root or admin); anyone else `EXISTS (SELECT 1 FROM shop_users su WHERE su.shop_id = shops.id AND su.user_id = <caller>)` — the picker of a write. ⚠ planned as a `Seq Scan` on `shop_users` (≈5 ms at 30 000 grants): [ShopList.md](../../../audits/services/selling_service/performances/ShopList.md) recommends an index on `user_id` |

**The tabs' counts — `with_status_counts`** *(2026-12-01,
[open-and-closed-shops-are-tabs](../../technical/frontend/shops_decision.md#open-and-closed-shops-are-tabs))*. Asked, ShopList
also answers `status_counts` (`open`, `closed`) beside its page: ONE `SELECT status, COUNT(*) … GROUP BY status` over the
same WHERE minus the status — team, `q`, `marketplace`, `primary_user_id`, `no_primary` and the `writable` gate — so each
`/shops` tab's count stands whichever tab is picked; *Semua* is the two together, summed by the screen. Not asked (every
picker, the team page's list), the field is absent and no statement is added. Only `/shops`' own list read
(`useShops`) asks it, so the tabs cost no second call. By `shops_team_status_idx` (Index Cond `team_id = ?` — the team's
own rows alone, no scan across teams); 4 queries instead of 3, 3.2 ms median over 500 shops a team (20 teams, one in
five closed — `TestPerf_ShopListFilters`) — fast, no index. Tests `shop_list_test.go`
`TestShopList_StatusCountsFollowEachFilter` · `…IgnoreTheStatus` · `…OnlyWhenAsked` (one grouped read, absent when not
asked), each mutation-checked.

## A shop's storefront link — `url` on `ShopCreate` / `ShopUpdate` (2026-12-01)

[a-shop-has-an-optional-url](../../business/shop/context_decision.md#a-shop-has-an-optional-url): a shop may carry the
link to its storefront, for a person to open from the shop's page and the shops list. `Shop.url` rides on every answer
that carries a `Shop` — ShopDetail, ShopList's shop slice, ShopAccessCheck and each write's answer, through the one
converter (`mapper.go` `toProto`); `ShopByIds` answers `ShopBasic`, the basic fields only, and does not carry it. No new
read and no new statement: the column is on the row the reads already load.

```mermaid
flowchart LR
  R["ShopCreate url, ShopUpdate url (optional)"] --> T["trimmed - shopURL"]
  T -->|"empty"| N["none - stored ''"]
  T -->|"absolute http or https, a host, up to 500"| W["written"]
  T -->|"anything else"| X["InvalidArgument"]
  U["ShopUpdate without url"] --> K["left alone"]
  C["a closed shop"] --> F["FailedPrecondition - reopen the shop first"]
```

| | |
| --- | --- |
| the column | `shops.url TEXT NOT NULL DEFAULT ''` (`00059_shop_url.sql`) — no index, not unique, not in ShopList's `q` |
| the rule | `selling_v1/shop_url.go` `shopURL`: trimmed; `''` is none; otherwise `net/url` must parse it with scheme `http` or `https` and a host (`https:shopee.co.id`, `https://:443/x` refused), up to 500 characters — else InvalidArgument, *"the shop's link must be a full address starting with http:// or https://"* / *"… too long — up to 500 characters"*. The proto's `max_len: 500` caps the request before the handler |
| ShopUpdate | `optional string url`: absent leaves it alone, sent `""` clears it, sent writes it by the same rule — checked before the row is read; a closed shop's edit is still refused ([a-closed-shop-locks-all-but-its-grants](../../business/shop/context_decision.md#a-closed-shop-locks-all-but-its-grants)) |
| not checked | the marketplace's domain, uniqueness — never the shop's identity on the platform ([the-picked-shop-is-trusted-no-platform-ref](../../business/shop/context_decision.md#the-picked-shop-is-trusted-no-platform-ref)) |
| tests | `shop_url_test.go` — create with / without / blank, update sets · leaves alone · clears, a closed shop refused, bad links refused on both (no scheme, `ftp://`, `javascript:`, no host, a port only, a bad host, 501 characters; 500 kept), every read carries it, the proto's cap — each mutation-checked |

## The primary CS — `ShopUserAdd` and `ShopUserSetPrimary`

[the-primary-cs-is-a-flag-on-a-grant](../../business/shop/context_decision.md#the-primary-cs-is-a-flag-on-a-grant):
a new grant on a shop with no primary becomes it; **Make primary** moves it; removing its grant leaves none.

```mermaid
sequenceDiagram
    participant M as owner or admin
    participant S as ShopService
    participant R as user_service's role resolver
    participant DB as shops, shop_users
    M->>S: ShopUserAdd, or ShopUserSetPrimary
    S->>R: the person's role in the shop's team, and their suspension — cached, before the transaction
    alt not a member, or suspended
        S-->>M: FailedPrecondition, naming the user id — nothing written
    end
    S->>DB: the shop's row FOR UPDATE — Add and Make primary run one at a time, a removal takes no such lock
    alt ShopUserAdd
        S->>DB: insert the grant, nothing if it exists
        opt it was inserted, and the shop has no primary
            S->>DB: flag it
        end
    else ShopUserSetPrimary
        S->>DB: the user's grant — FailedPrecondition when there is none
        S->>DB: clear the old flag, then set the new one — two statements, in that order
        opt the set matched nothing — the grant was removed meanwhile
            S->>DB: roll back — the old primary keeps its flag, FailedPrecondition
        end
    end
```

**Who may be given a shop** (built 2026-11-04): only a member of the shop's team, and never a suspended or erased
account — for a new grant and for Make primary alike
([a-grant-goes-only-to-a-team-member](../../business/shop/context_decision.md#a-grant-goes-only-to-a-team-member),
[a-suspended-user-is-never-picked](../../business/user/context_decision.md#a-suspended-user-is-never-picked)). Membership
is user_service's, so it is asked through `RoleReader.Member` (an interface selling owns; the composition root answers it
with the access interceptor's resolver, the same cached lookup as `ShopAccessCheck`) — never a read of its tables. Make
primary asks too: a grant outlives a suspension, and a leaver's grants go only when `MemberRemoved` lands. The grant
picker (`UserSelect excludeSuspended` → `UserList` `filter.exclude_suspended`) offers no one else. The check runs before
the shop lock — a residual cross-service window, see
[ShopUserAdd](../../../audits/services/selling_service/concurrency/ShopUserAdd.md).

⚠ **Clear, then set.** The partial unique index is checked row by row, so one `UPDATE` flipping both flags
could meet the new one before the old one is gone. And **the shop's row is locked first**: without it, two
grants landing on a shop with none would both find no primary and both be flagged.

⚠ **The set must land.** `ShopUserRemove` takes no shop lock, so a grant can go between Make primary's check and
its set. The set then matches nothing, and the whole change is refused and rolled back rather than answering with a
primary nobody holds. The concurrency audit found this
([ShopUserSetPrimary](../../../audits/services/selling_service/concurrency/ShopUserSetPrimary.md)), and its
lock-level alternatives are still open there.

## A member leaves a team — their shop grants go (`MemberRemoved`)

[removing-a-member-drops-their-shop-access](../../business/user/context_decision.md#removing-a-member-drops-their-shop-access). user_service announces a removal; this service's
listener — `/event/selling-member-removed/push`, subscription `selling-member-removed` — drops the person's grants.

```mermaid
flowchart LR
  E["MemberRemoved — team, user, occurred_at"] --> D["DELETE shop_users WHERE user_id = user AND created_at <= occurred_at AND shop_id IN the team's shops"]
  D --> F["a primary flag is on a grant — it goes with it"]
  D --> K["grants in other teams, and newer ones, stay"]
```

Idempotent with no dedup table: a redelivery finds nothing older to delete. A database error NACKs for a retry.

## A statement's refs, resolved — `OrderByExternalRefs`

The settlement importer turns every marketplace ref in a statement into our order in **one call per file**:
`(team_id, refs[])` → every order of the team carrying each ref — its shop, its creator and its status,
cancelled orders and other shops' included. A ref nothing carries is absent. The importer decides which
counts: the order in its own shop — live first — and a ref found only in another shop fails the file
([a-file-with-another-shops-orders-is-refused](../../business/settlement/settlement_importer_decision.md#a-file-with-another-shops-orders-is-refused)).
It reads `orders_team_external_ref_idx` (`00014`); up to 2,000 refs a call.

🔄 *(2026-11-04)* Each `OrderRefItem` also carries **`created_at_unix`** — when the order was typed in. The order form's
duplicate-ref warning ([the-duplicate-ref-warning-is-accepted](../../business/order/context_decision.md#the-duplicate-ref-warning-is-accepted))
dates every order it names from it, so the form no longer reads an `OrderDetail` per found order.

### The duplicate-ref warning's two reads — `OrderByExternalRefs` + `OrderDraftByExternalRefs`

Before *Create* (a new order, or a draft finalized through the form) the form asks both at once for the shop + ref
([a-duplicate-ref-is-warned-not-refused](../../business/order/context_decision.md#a-duplicate-ref-is-warned-not-refused),
[the-duplicate-warning-reads-drafts-too](../../business/order/context_decision.md#the-duplicate-warning-reads-drafts-too)).
A find is a warning with *Create Anyway*; the server refuses nothing for a repeated ref.

```mermaid
sequenceDiagram
  participant F as order form
  participant O as OrderService
  participant D as OrderDraftService
  F->>O: OrderByExternalRefs(team, refs=[ref])
  F->>D: OrderDraftByExternalRefs(team, shop, refs=[ref])
  O-->>F: every order of the team on the ref, with status and created_at_unix
  D-->>F: the team's drafts in that shop on the ref, never a manual one
  Note over F: keeps live orders of this shop, drops the draft being finalized
  F->>F: nothing left - straight on, else the warning names each with a link and its date
```

`OrderDraftService.OrderDraftByExternalRefs(team_id use_scope, filter {shop_id optional, refs 1..50 unique})` →
`items: map<ref, list{ draft_ref: map<draft_id, {draft_id, shop_id, author_user_id, created_at_unix}> }>`, a ref no
draft carries absent. Same roles as `OrderCreate` (ROOT, ADMINISTRATOR, SELLING_OWNER/ADMIN/CS); `NO_SIDE_EFFECTS`.
🔄 *(2026-12-04)* `shop_id` is **optional**: 0 = the team's drafts in **every** shop (a shopless push too) — the San
Warehouse Extension's side panel asks that way, beside `OrderByExternalRefs`, to mark each Shopee order it shows
([the-panel-marks-what-is-already-in-our-system](../../technical/frontend/san_warehouse_extension_decision.md#the-panel-marks-what-is-already-in-our-system));
a shop given narrows exactly as before, and the order form always sends its shop.

| | |
| --- | --- |
| whose drafts | the **team's**, any author's — a colleague's scrape of the ref is the double worth naming. The drafts list and detail keep their own-drafts rule |
| the ref | a draft's `external_id`, with `source <> 'manual'`: a draft saved from the form carries a minted form id, not a marketplace ref |
| the draft being finalized | answered like any other; the form drops it (`otherDrafts`) |
| index | `order_drafts_team_shop_external_idx` `(team_id, shop_id, external_id)` (selling `00037`, 2026-11-05) — the lookup's own key, one seek per ref. 1 query: ≈0.5 ms at 50 000 drafts in one team for 1 ref and for 50 (was ≈6 ms / ≈15 ms on the unique `(team_id, source, external_id)`, which could not seek without `source`). [Audit](../../../audits/services/selling_service/performances/OrderDraftByExternalRefs.md) |
| index, no shop | `order_drafts_team_external_idx` `(team_id, external_id)` (selling `00060`, 2026-12-04) — the side panel's ask (40 refs, no shop): ≈0.5–1.2 ms, an Index Scan; without it a Seq Scan of every draft, ≈22–27 ms at 60 000 drafts. The form's asks and every writer of `order_drafts` timed within noise beside it ([audit](../../../audits/services/selling_service/performances/OrderDraftByExternalRefs.md)) |
| the warning's links | the read answers `author_user_id`; the dialog links only the caller's OWN drafts to `/orders/new?draft=id` — a colleague's is named *"A colleague's draft #id"* with no link, since a draft opens only for its author |

## The labels a warehouse prints — `OrderLabels`

A shipping label is the SELLER's document — uploaded under its team — so the warehouse that ships the order cannot read
it with `GetDownloadUrl` (NotFound: owner or share only). It asks the ORDER
([a-warehouse-prints-the-labels-of-orders-it-ships](../../technical/frontend/warehouse_order_list_decision.md#a-warehouse-prints-the-labels-of-orders-it-ships)).
One id links that order's own file; several are merged into ONE PDF (2026-11-09, backlog #16e) — and so is one with the
unboxing warning on, every page stamped (2026-11-18):

```mermaid
sequenceDiagram
  participant W as warehouse screen - the ticked rows
  participant O as selling_service OrderLabels
  participant L as LabelLinker - order_label_linker.go
  participant D as document_v1
  participant M as san_pdf_merge
  W->>O: team_id = the warehouse, order_ids = 1 to 50, in the list's order, unboxing_warning
  O->>O: orders WHERE id IN ids AND warehouse_id = team - root reads all
  O-->>W: none found - NOT_SHIPPED_HERE, no label file - NO_LABEL
  alt one id, the warning off
    O->>L: LabelURL - the order's team as owner, its receipt document id
    L->>D: in-process call, not an RPC
    D-->>O: signed URL of the order's own file, or NotFound - NO_LABEL
  else several ids - or the warning on
    O->>L: LabelFiles - each label with its owner
    L->>D: one documents query, then one read per file
    D-->>O: the bytes and type of each active order_receipt of its owner
    O->>M: Merge - the distinct files in the asked order, StampEveryPage when the warning is on
    M-->>O: one PDF and a result per file - pages, or the file can't be read
    O->>L: StoreOrderLabels - the warehouse's team, labels-date-time.pdf
    L->>D: an active private order_labels document, then its signed URL
  end
  O-->>W: url, expires_at, a result per order - included or its reason
```

| | |
| --- | --- |
| policy | WAREHOUSE_OWNER / ADMIN / STAFF, ROOT, ADMINISTRATOR — `NO_SIDE_EFFECTS`: it changes no order and no label; the merged PDF it stores is its answer, the way an export's file is. The seller keeps `GetDownloadUrl` |
| the check | the order's `warehouse_id` is the scoped team; another warehouse's order and a missing id both read `NOT_SHIPPED_HERE`, and document_service is never asked for its file |
| the cap | `order_ids` 1 to 50, unique — the warehouse list's largest page; the merge holds every file in memory and a label may be up to 15 MiB |
| one id | with the warning off, as step 1: the link is the order's own file (a photo stays a photo, the download keeps its name) — nothing is read, merged or stored |
| several ids | the files are read once each (two orders naming one file print it once), merged in the asked order — a PDF label adds its pages, a label photo one page of its own size — and stored as a private `order_labels` document of the CALLER's team (the warehouse, or root's team 1), its creator the caller, override-stamped like any upload. A run with nothing printable stores nothing and answers no link |
| the print's record | `record_print` (field 4, 2026-11-20) — the print page's Print stamps `label_printed_at` on every order it included; the viewer does not ([Cetak ulang label](#cetak-ulang-label--the-prints-record-and-the-resis-change-2026-11-20-selling-00054)) |
| the unboxing warning | `unboxing_warning` (field 3, 2026-11-18, [the-unboxing-warning-is-one-sentence-on-each-label](../../technical/frontend/warehouse_order_list_decision.md#the-unboxing-warning-is-one-sentence-on-each-label)): on, ONE sentence — the constant `unboxingWarning` in `order_labels.go`, *Wajib video unboxing saat membuka paket*, in Indonesian whatever the screen's language; the caller sends a yes, never the words — is stamped along the bottom margin of EVERY page of the merged PDF, a photo's page too (`san_pdf_merge.StampEveryPage`: pdfcpu's stamp, Helvetica Bold, centred 4 pt above the edge, its width 75 % of the page's so a 100 mm label, an A4 page and a photo carry it alike), and one id is then merged and stored too, since its own file has no such line. A stamp that cannot be drawn fails the call (`ErrStamp`) — a print asked to warn never comes out without it. Off, the labels print as they are. The print page sends it from a switch remembered on the device. The stamp adds ≈38 ms to a 50-label merge (85 → 123 ms, +9 KB; `TestPerf_MergeStamped`). Pinned by `TestOrderLabels_TheUnboxingWarningIsOnEveryPage` / `…NoUnboxingWarningStampsNone` and `san_pdf_merge`'s `TestMerge_TheStampIsOnEveryPage` / `TestMerge_NoStampStampsNone` |
| the reasons | `NOT_SHIPPED_HERE`, `NO_LABEL` (none attached, or the file is not the seller's / not there), `UNREADABLE` (several only: not a PDF or a picture, broken, gone from storage, or over the upload limit). One refusal never blocks the rest |
| a hostile file | [san_pdf_merge](../../../backend/pkgs/san_pdf_merge/merge.go) (pdfcpu v0.15.0, pure Go, Apache-2.0) reads each file on its own, rewrites it once and reads it back (pdfcpu reads lazily, so a broken stream otherwise surfaces only in the merged file), and recovers a library panic per file. The result is written without object streams (a classic xref) for any viewer or printer. `TestMerge_CorruptedFilesNeverCrash` overwrites every sample at 24 places |
| a sideways photo | a JPEG label photo is placed the way its EXIF `Orientation` (1–8) says it is seen — turned or mirrored, then re-encoded at quality 92 (`san_pdf_merge/orientation.go`, a small reader of the APP1 segment; no new dependency). A photo with no readable tag is placed byte for byte, and one past 50 megapixels is placed unturned rather than decoded. ≈ 0.3 s for a 12-megapixel photo taken in portrait, 1 ms for one already upright (`TestPerf_MergeTurnedPhoto`). `TestMerge_AJPEGIsPlacedTheWayItsEXIFSaysItIsSeen` — all eight orientations, both byte orders, each corner's colour (backlog #39, 2026-11-11) |
| the seam | selling's `LabelLinker` (`LabelURL`, `LabelFiles`, `StoreOrderLabels`) → composition root `NewOrderLabelLinker` → `document_v1.Service` plain methods over document_service's own table and store. No `document_shares` row is ever written; `RequestUpload` refuses the `ORDER_LABELS` type |
| errors | document_service's NotFound on one id becomes `NO_LABEL` (and a WARN log); any other read or store failure is the call's error |
| cost | 3 queries (the orders by key, the documents by key, the stored row), ≈85 ms for 50 real labels (4.9 MB) end to end, ≈70 ms of it the merge; one id is one primary-key read, 0.5 ms at 50 000 orders — not heavy |

## The bulk pick list's orders — `OrderPickLines`

The crew ticks Pengambilan orders on the warehouse list and opens **Daftar Ambil** — their goods for ONE walk of the
racks ([the-bulk-pick-list-prototype-is-accepted](../../technical/frontend/warehouse_order_list_decision.md#the-bulk-pick-list-prototype-is-accepted),
built 2026-11-18). No existing read gave lines for a SET of orders: `OrderList` answers a summary without lines,
`OrderDetail` one order, `OrderExport` a file and `OrderLabels` the labels. So this read answers the ticked orders at
once; inventory then reads every take's racks in one call
([StockPickLocations, many takes](../inventory_service/rpc.md#many-takes-at-once--the-bulk-pick-list-built-2026-11-18)).

```mermaid
sequenceDiagram
  participant W as bulk pick page - the address's ids
  participant O as selling_service OrderPickLines
  participant DB as Postgres
  participant I as inventory StockPickLocations
  W->>O: team_id = the warehouse, order_ids = 1 to 50, in the list's order
  O->>DB: orders WHERE id IN ids AND warehouse_id = team - root reads all
  O->>DB: their order_items - product, code, name, quantity only
  O-->>W: the found orders in the asked order, each with its take and lines - no money
  W->>I: warehouse_id, transaction_ids = the orders' takes - one call
  I-->>W: every rack each take drew from, named by its take
```

| | |
| --- | --- |
| policy | WAREHOUSE_OWNER / ADMIN / STAFF, ROOT, ADMINISTRATOR — as `OrderLabels`; `NO_SIDE_EFFECTS` (no row, no event, no file), so the monitor and an agent may read it |
| the scope | the order's SHIPPING warehouse — `warehouse_id = team_id`; the return warehouse's narrow arm of `orderReaders` is not here (a warehouse picks only what ships from it). Another warehouse's order, or no such order, is simply absent — the two read alike. The root team reads any order (`readsEveryTeam`) |
| the cap | `order_ids` 1 to 50, unique, each gt 0 — the warehouse list's largest page; the bound that keeps the unpaged answer a detail read of the asked orders (HARD RULE 9) |
| the answer | `OrderPick` per found order, in the asked order: `order_id`, `transaction_id` (0 = the order took nothing), `status`, `shop_id`, `order_external_ref_id`, `shipment_channel_id`, `receipt_code`, `lines` (`OrderPickLine`: `product_id`, `product_code`, `name`, `quantity`, in the order typed). No price, cost, markup or platform total — `TestOrderPickLines_CarriesNoMoney` pins the field lists |
| the screen | the page draws no status move — the orders stay Pengambilan; the shop names come from `ShopByIds` as on the list |
| tests | `order_pick_lines_test.go` — lines in the asked order; another warehouse / return arm / unknown left out and root reads all; the 1–50 cap; no money; policy, scope and `NO_SIDE_EFFECTS` |
| cost | 2 statements whatever the count (the orders by primary key, then their lines by `order_items_order_idx`) — 1 id ≈0.6 ms, 50 ids ≈1.7 ms over 50 000 orders with 150 000 lines (`TestPerf_OrderPickLines`, asserts two). No index added; not heavy, no audit file |

## The print page's orders — `OrderPrintByIds`

The crew ticks orders on the warehouse list and presses **Cetak Resi**, or a row's ⋯ **Print Label** — the print page
opens with those orders ([the-print-page-and-the-courier-count-prototype-is-accepted](../../technical/frontend/warehouse_order_list_decision.md#the-print-page-and-the-courier-count-prototype-is-accepted),
[a-rows-print-label-opens-the-print-page](../../technical/frontend/warehouse_order_list_decision.md#a-rows-print-label-opens-the-print-page),
built 2026-11-18). The page names an order with no label BEFORE the print, so it needs each order's label state; no
existing read gave that for a SET: `OrderList` has no ids (and carries the seller's money), `OrderDetail` reads one
order, `OrderPickLines` carries no label. The prototype read one `OrderDetail` per order (an `interim` mark); this read
answers them at once.

```mermaid
sequenceDiagram
  participant P as print page - the chosen orders
  participant O as selling_service
  P->>O: OrderPrintByIds - team_id = the warehouse, order_ids = 1 to 50, in the list's order
  O->>O: orders WHERE id IN ids AND warehouse_id = team - root reads all, one statement
  O-->>P: each found order in the asked order - step, shop, ref, courier, resi, has_label
  Note over P: Print
  P->>O: OrderLabels - the same ids, unboxing_warning from the remembered switch
  O-->>P: one PDF link, a result per order
  P->>O: OrderStatusChange - to processed, the Perlu konfirmasi orders the PDF holds - only with the switch on and a team that writes
```

| | |
| --- | --- |
| policy | WAREHOUSE_OWNER / ADMIN / STAFF, ROOT, ADMINISTRATOR — OrderLabels' roles — `NO_SIDE_EFFECTS`, so the admin team's monitor and an agent may read it |
| the check | OrderLabels' own: the order's `warehouse_id` is the scoped team (the return warehouse's narrow arm of `orderReaders` is not here — the page lists exactly what the print may hold); another warehouse's order and an unknown id are both simply absent, so ids cannot be probed; the root team reads any order |
| the cap | `order_ids` 1 to 50, unique, above 0 — OrderLabels' cap, the list's largest page; the HARD RULE 9 exemption (a detail read of the asked orders) |
| the answer | `OrderPrint`: `order_id`, `status`, `shop_id`, `order_external_ref_id`, `shipment_channel_id`, `receipt_code`, `has_label` (`receipt_document_id` set — OrderLabels' `NO_LABEL` test as a yes or no). No money and no document id (a-warehouse-sees-no-seller-money); `TestOrderPrintByIds_CarriesNoMoney` pins the field list |
| the screen | `pages/print-receipts` reads it once per set of ids under the orders' query key (`listQuery`), so a status change re-reads it and an order taken off keeps the others on screen. The `interim` mark and `pages/print-receipts/pending.ts` are gone |
| cost | ONE statement whatever the count — `orders_pkey` index scan on `id = ANY(…)`, the warehouse a filter on those rows: 50 ids over 50 000 orders ≈0.05 ms in the database, 0.5–0.9 ms wall (own, a third own, root; `TestPerf_OrderPrintByIds`). The prototype's one `OrderDetail` per order was 50 calls. Not heavy — no audit file |

Tests: `order_print_by_ids_test.go` (asked order and facts, scope, 50 in one statement, the cap, no money, the policy) and
`order_print_by_ids_perf_test.go` (`-tags perfaudit`).

## The settlement list's refs — `OrderRefsByIds` (2026-12-02, backlog #232)

The settlement list (`/settlement`) names each order by its marketplace ref and its shop
([the-settlement-list-reads-each-orders-ref-and-shop](../../technical/frontend/order_settlement_decision.md#the-settlement-list-reads-each-orders-ref-and-shop)).
Settlement's `OrderSettlement` carries the order id and `shop_id` only, and settlement never stores a copy of the ref —
selling owns it — so the list page asks selling ONCE per page for the refs of the orders on it. No existing read fitted:
`OrderList` has no ids, `OrderPrintByIds` and `OrderPickLines` are the warehouse's (warehouse roles, `warehouse_id`
scope), `OrderByExternalRefs` goes the other way (refs in). The shop's name needs no call: the page already reads the
team's shops for its shop filter (`ShopSelect asFilter` — `ShopList` open, then closed), and the rows are named from that
same cache.

```mermaid
sequenceDiagram
  participant P as settlement list page
  participant S as settlement_service
  participant O as selling_service
  P->>S: OrderSettlementList - the page of accounts
  S-->>P: rows - order id, shop id, figures
  Note over P: rows draw at once - each reads its order id
  P->>O: OrderRefsByIds - team_id = the selling team, order_ids = the page's ids, in the list's order
  O->>O: orders WHERE id = ANY(ids) AND team_id = team - one statement
  O-->>P: each found order in the asked order - order id, its current ref
  Note over P: each row takes its ref - a failed read keeps the ids, no toast
```

| | |
| --- | --- |
| policy | ROOT, ADMINISTRATOR, SELLING_OWNER / ADMIN / CS — exactly `OrderSettlementListRequest`'s roles (`TestOrderRefsByIds_Policy` compares the two) — `NO_SIDE_EFFECTS`, as that list, so the admin team's monitor and an agent may read it |
| the check | the order's SELLING team (`orders.team_id`) is the scoped team — the settlement list holds only its own accounts. Another team's order and an unknown id are both simply absent (never an error), so ids cannot be probed; the root team's own id holds no orders — it names the team, as the list does |
| the cap | `order_ids` 1 to 200, unique, above 0 — the largest page `OrderSettlementList` answers (`CommonPagination.limit`); the HARD RULE 9 exemption (a detail read of the asked orders) |
| the answer | `OrderRef`: `order_id`, `order_external_ref_id` as it is now — `""` for an order placed before the ref was required, which the row draws as the order list's row does (`OrderRefNone`, the em-dash). Nothing else; `TestOrderRefsByIds_CarriesOnlyTheRef` pins the field list |
| the screen | `features/settlement/queries.ts` `useSettlementList`: the list's query, then `useSettlementOrderRefs` (one call per set of page ids, under the orders' query key) and `useSettlementShopNames` (the shop filter's two `useShopOptions` reads — the same keys, so no request); `settlementsFromList` names each row through `settlementFromWire`'s `known` (`settlementListKnown`). Until the refs answer a row reads its order id; an order the read did not answer keeps it |
| cost | ONE statement whatever the count — `orders_pkey` index scan on `id = ANY(…)` (one array parameter, so every page size is the same prepared statement), the team a filter on those rows: over 50 000 orders, 50 own ids ≈0.09 ms in the database and 1.1–1.3 ms wall, 200 ids ≈0.23 ms / 1.3 ms (`TestPerf_OrderRefsByIds`). Not heavy — no audit file. The page makes one request more per load (the speed audit's figure is in the slice's hand-off) |

Tests: `order_refs_by_ids_test.go` (asked order and the current ref, an order with no ref, another team's order and an
unknown id, a page in one statement, the cap, the field list, the policy, and every role through the real access
interceptor — a warehouse and another selling team refused) and `order_refs_by_ids_perf_test.go` (`-tags perfaudit`).

## Cetak ulang label — the print's record and the resi's change (2026-11-20, selling `00054`)

[a-changed-label-asks-the-warehouse-to-reprint](../../business/inventory/order_decision.md#a-changed-label-asks-the-warehouse-to-reprint),
[a-parcel-marked-for-reprint-is-not-handed-over](../../business/inventory/order_decision.md#a-parcel-marked-for-reprint-is-not-handed-over),
[the-reprint-label-prototype-is-accepted](../../technical/frontend/warehouse_order_list_decision.md#the-reprint-label-prototype-is-accepted).
Two stamps on the order and one rule over them ([reprint_label.go](../../../backend/services/selling_service/selling_v1/reprint_label.go)):

```mermaid
sequenceDiagram
  participant S as Seller - Edit Resi
  participant P as Print page
  participant O as selling_service
  participant DB as orders
  P->>O: OrderLabels - order_ids, record_print = true
  O->>DB: SELECT ... FOR SHARE, ORDER BY id, then clock_timestamp() = readAt
  O->>DB: UPDATE label_printed_at = GREATEST(COALESCE(label_printed_at, readAt), readAt) - the INCLUDED ids only
  S->>O: OrderReceiptUpdate - a new number or file
  O->>DB: SELECT ... FOR UPDATE, then UPDATE receipt_changed_at = clock_timestamp()
  Note over DB: marked = label_printed_at IS NOT NULL AND receipt_changed_at > label_printed_at AND status IN (pending, processed, picked, packed)
```

| | |
| --- | --- |
| the print's record | `OrderLabelsRequest.record_print` (field 4) — the print page's Print only; the order page's label viewer asks without it and stamps nothing. Policy unchanged (`NO_SIDE_EFFECTS`, the roles who may print — a monitor too: printing is a read the warehouse does). Stamped on every order the answer **included**; `NO_LABEL` / `UNREADABLE` / `NOT_SHIPPED_HERE` stamp nothing, so a left-out order keeps its mark |
| one clock | both stamps are the database's `clock_timestamp()`. The print reads the label files under `FOR SHARE` and stamps the moment of THAT read, so an Edit Resi in flight (it holds the row `FOR UPDATE`) commits first and the print reads its new file; a change the read did not see is later than the stamp and keeps the mark |
| the change's record | `OrderReceiptUpdate` stamps `receipt_changed_at` (and `updated_at`) only when the number or the file actually changes — a request naming only what is there writes nothing |
| on the wire | `Order.reprint_label` (40) and `Order.label_printed_at_unix` (41, 0 = never — the seller's Edit Resi line); `OrderPrint.reprint_label` (8); `OrderPick.reprint_label` (9) |
| the filter | `OrderListFilter.reprint_label` (16) / `OrderStatFilter.reprint_label` (14) — *Perlu cetak ulang*, in `scopedOrders`, so the tab counts follow it; its literal SQL is `reprintLabelCondition`, pinned to `needsReprint` by `TestReprintLabel_TheFilterAndTheRowAgree` |
| the handover | `OrderStatusChange` packed → shipping refuses a marked order, each order on its own in a batch: *the label changed after it was printed — print the new label first* — the scan, the bar's *Serah Kurir* and the pick page alike |
| no backfill | an order printed before `00054` carries no record, so nothing is marked until a print is recorded |
| cost | the stamp is one `UPDATE … WHERE id IN` of the included ids, inside the print's short transaction. The filter: 50 000 orders, a warehouse shipping 16 667, 38 marked — OrderList 27.3 → **3.7 ms** (generic 29.8 → 2.6), OrderStat 10.7 → **1.5 ms**, with the partial index `orders_reprint_label_idx` (`00054`); unfiltered unchanged. The row's flag is two columns of the row already read: nil |

Tests: `order_reprint_label_test.go` (11), `order_reprint_label_race_test.go` (`-tags raceaudit`),
`order_reprint_label_perf_test.go` (`-tags perfaudit`).

## Order tags (built 2026-11-20, backlog #100)

An order carries **tags**; both order lists show and filter by them, and both sides of an order tag it
([orders-have-their-own-tag-list](../../business/order/context_decision.md#orders-have-their-own-tag-list) with its 🔄
lines, [the-order-tags-prototype-is-accepted](../../technical/frontend/order_list_decision.md#the-order-tags-prototype-is-accepted)).
**The orders' own list** (`order_tags`, database-schema.md), apart from the restocks' (inventory's `tags`, *Restock tags*
in inventory rpc.md): one list for every team, a name one tag whatever its case, and the same name free in both lists.
The restock tags' rules on it, without an app task — the app owns no order tag for now. The messages are in
`proto/warehouse/selling/v1/order_tag.proto`, the RPCs on `OrderService`; the handlers are `selling_v1/order_tag_*.go`
and `order_system_tag_*.go` on `order_tags.go`.

| RPC | who (proto policy) | what |
| --- | --- | --- |
| `OrderTagList` | every team role (a read) | the orders' list, the system's first then by name, `q` narrowing, paged (a picker asks one large page) |
| `OrderTagManageList` | Root, Administrator | the same, each tag's `order_count` (every team's) — *Kelola tag pesanan* |
| `OrderTagCreate` | Root, Administrator, every selling / warehouse role | a **custom** tag; a name that exists, any case, answers THAT tag with `created` false — never a twin |
| `OrderTagSystemCreate` | Root, Administrator | a **system** tag, same answer for a name that exists |
| `OrderTagRename` | Root, Administrator | a name another order tag carries → AlreadyExists |
| `OrderTagDelete` | Root, Administrator | takes it off every order and says how many (`order_count`) |
| `OrderTagAdd` / `Remove` | Root, Administrator, every selling / warehouse role (not a monitor) | a **custom** tag on / off an order the caller's team is a side of — the selling team that placed it or the warehouse shipping it, in every status; any other order (a return warehouse that does not ship it, the root team's every-team read) is NotFound; a system tag → PermissionDenied |
| `OrderSystemTagAdd` / `Remove` | Root, Administrator | an admin's **system** tag on / off, same sides; a custom tag → InvalidArgument |

- **Why the admin acts are their own messages**: inside a team scope `GetCallerRole` answers the scope's role, so a
  handler cannot tell Root from a team's owner; the platform roles are the proto's `request_policy` on separate requests
  (as the restock tags do).
- **Every status**: a tag goes on and comes off a pending, packed, shipped, cancelled, returned … order alike
  (`TestOrderTagAdd_BothSidesInEveryStatus`). A put-on already on, or a take-off not on, is no change; both answer the
  order's tags after. Who put a tag on is kept on its row (`added_by_user_id`, `added_by_is_override`); no timeline row.
- **Concurrency** (`order_tags_race_test.go`): two creates of one new name → one tag (`ON CONFLICT ((lower(name))) DO
  NOTHING`, then the holder is read); a put-on holds the tag `FOR KEY SHARE` and a delete locks it `FOR UPDATE` first, so
  a put-on racing a delete either lands before it (and is cascaded off) or answers NotFound — never a link to a gone tag;
  two renames onto one name → one wins, the other AlreadyExists.

**The list filter.** `OrderListFilter.tag_ids` (17) and `OrderStatFilter.tag_ids` (15): none = any tag; several = an
order carrying **ANY** of them, as `EXISTS (SELECT 1 FROM order_tag_links otl WHERE otl.order_id = orders.id AND
otl.tag_id IN ?)` inside `scopedOrders` — so `OrderList`, the warehouse's tab counts and the seller's Statistik
(`OrderStat`) and `OrderExport` narrow alike, and an order with two picked tags is one row
(`TestOrderTagFilter_TheRowsTheTabCountsTheStatAndTheExportAgree`; the search matrix's `statFilterOf` mirrors it).
**Reads carry tags**: `Order.tags` (42) on the list's rows and the detail (`orderTagsOf`, one statement per page); the
export's file has a *Tags* column after Status in both views (names joined, the system's first).

**Volume** (`order_tags_perf_test.go`, perfaudit: 50 000 orders, tags on 1/7, 1/53 and 1/503 of them): every list and
stat case 1.5–25 ms median, generic plans ≤ 31 ms. The pure index `order_tag_links_tag_idx (tag_id, order_id)` (in
`00055`) takes a rare tag's seller list from 7.8 to 4.7 ms and its stat from 2.3 to 1.6 ms (the warehouse's 3.0 → 1.5 ms);
a list with no tag picked pays one more statement for the page's tags.

## The order list's money sorts and its *settlement not opened* filter — `OrderList` (2026-11-05)

| | |
| --- | --- |
| **the two sorts** ([the-total-sort-is-ours-and-the-platform-total-sorts-apart](../../business/order/context_decision.md#the-total-sort-is-ours-and-the-platform-total-sorts-apart)) | `ORDER_ROW_SORT_TOTAL` orders by `total_cost` (goods cost + warehouse fee — what the order cost the seller); the new `ORDER_ROW_SORT_PLATFORM_TOTAL` by the order's sale, its Harga jual — `income_sub_total` when the order carries its breakdown, else `platform_total`, what the buyer paid (`orderSaleSQL`, since #495: [harga-jual-is-the-subtotal-when-the-order-has-its-deductions](../../business/settlement/context_decision.md#harga-jual-is-the-subtotal-when-the-order-has-its-deductions); name and number kept). Each `… <dir>, id <dir>`, so equal figures keep one stable order across pages. The column comes from a closed set in `orderOrderClause` (`list_slices.go`), never from input. Before this the TOTAL sort named a `total` column that 00027 had replaced. No screen offers sorting today |
| **settlement not opened** ([a-missing-account-is-found-by-its-opened-at](../../business/settlement/context_decision.md#a-missing-account-is-found-by-its-opened-at)) | `OrderListFilter.settlement_not_opened` → `settlement_opened_at IS NULL` in `scopedOrders`, so OrderStat (`OrderStatFilter.settlement_not_opened`) and OrderExport read the same set. Served by the partial index `orders_settlement_not_opened_idx` (00040). Each row carries `settlement_opened_at_unix` (0 = not yet). The screen's filter and badge are a Storybook prototype awaiting the owner (`SellerOrdersPage settlementMissingPrototype`) |
| **who stamps it** | settlement, in-process, after a committed `initial_total` — `selling_v1.SettlementOpened(order, at)`: one `UPDATE … WHERE settlement_opened_at IS NULL`, so the first opening wins and an unknown order is no error. Not an RPC: no browser may claim an account opened. Seam and flow: [settlement rpc.md](../settlement_service/rpc.md#order_service--settlement_service-cross-service-by-event) |

Tests: `order_list_sort_test.go`, `settlement_opened_test.go`, `settlement_opened_race_test.go` (`-tags raceaudit`), and
through the composition root `cmd/app_development/settlement_opened_marker_test.go` (a real order, its Order Placed
opening the account, and a refused open leaving NULL). Perf: [OrderList.md](../../../audits/services/selling_service/performances/OrderList.md)
findings 3 and 6.

## The order search matches ids first — `scopedOrders` (2026-11-15)

[the-order-search-matches-ids-first](../../business/order/context_decision.md#the-order-search-matches-ids-first): the
search finds its ORDER IDS first, through the trigram indexes, and only then applies the scope, the filters and the page.
One builder (`selling_v1/order_search.go`, called by `scopedOrders`) serves `OrderList`, `OrderStat` and `OrderExport`.

```mermaid
flowchart LR
    T["a trimmed term"] --> Q{"a run of three letters or digits?"}
    Q -->|"yes"| U["ids = address rows UNION refs UNION receipts, plus the id when all digits - one InitPlan, each arm a trigram index scan"]
    U --> S["orders.id = ANY(ids), then the scope, the filters, the page - by orders_pkey"]
    Q -->|"no - no trigram to look up"| C["the scan: the four ILIKEs tested on every order in scope"]
```

| | |
| --- | --- |
| the match | unchanged — each column's `ILIKE '%term%'` (a typed `%`, `_`, `\` is text), the customer's name and phone on the address row, the marketplace ref, the tracking number, and the order id when the term is all digits |
| the fence | `orders.id = ANY(ARRAY(<the union>))`: an InitPlan computed once, without the scope, so the orders side is an index condition on the primary key. `IN (<the union>)` was probed and planned a hash join over the scope under the generic plan (7–12 ms) |
| the scan kept | a 1–2-character term (`trigramsServe`): no trigram to look up, the GIN index reads every entry and ids first measured 2–3× slower |
| cost | root's tracking-number search 74 → 3–4 ms, a warehouse's 54–75 → 3–4 ms, custom and generic plans; the stat 58–65 → 2 ms; a warehouse's searched file 82–115 → 8–12 ms. A term naming every order is ~1.35× the scan (custom); a broad term's export +1–10 %. Figures: [OrderList.md finding 1](../../../audits/services/selling_service/performances/OrderList.md) |
| tests | `order_search_ids_first_test.go` — the old clause kept verbatim, the real handlers run under both (`SetOrderSearchMatch`, `export_test.go`): identical ids, order and total across readers, statuses, dates, filters and terms, the stat and the export; mutation-checked. Probes: `TestPerf_OrderList_Root` (list + export), `TestPerf_OrderStat` (`-tags perfaudit`) |

## The list as a file — `OrderExport`

[one-export-is-the-list-as-a-file](../../technical/frontend/warehouse_order_list_decision.md#one-export-is-the-list-as-a-file):
one server stream for both lists. It takes the list's own filter and tab, so the file holds exactly the rows the list
holds, every page of them, and it writes them in the reader's columns as .xlsx.

```mermaid
sequenceDiagram
    autonumber
    participant C as a list's Export - seller or warehouse
    participant S as OrderExport
    participant DB as orders, order_items, shops
    participant T as team_service, user_service and shipment_service
    participant D as document_service

    C->>S: team_id, the list's filter and tab, the view, the ticked ids if any
    S->>DB: COUNT through scopedOrders
    S-->>C: exporting orders - 0 of N
    loop 200 rows at a time, newest first, keyset on id
        S->>DB: the page, with each row's item_quantity, and its shops
        S->>T: TeamByIds, UserByIDs and ShipmentChannelByIds - the sellers' and creators' names and the couriers' codes, as the caller
        S->>S: write the rows - ids and phones as text
        S-->>C: rows written - done of N
    end
    S->>D: RequestUpload ORDER_EXPORT, PUT, ConfirmUpload, GetDownloadUrl - as the caller
    S-->>C: the file is ready - the expiring link and the filename
```

| | |
| --- | --- |
| the rows | `scopedOrders` with the list's filter and status — the same set as `OrderList` and `OrderStat`. With `order_ids` (the warehouse bar's ticked rows, [the-bulk-actions-are-always-on-screen](../../technical/frontend/warehouse_order_list_decision.md#the-bulk-actions-are-always-on-screen)), only those, still inside the scope |
| the columns | **seller**: order id, marketplace ref, shop, marketplace, status, tags (backlog #100), created, created by, customer, phone, courier, qty, goods cost, marketplace total. **Warehouse**: order id, created, created by, seller, shop, marketplace, marketplace ref, courier, qty, status, tags |
| only real data | the tracking number, the marketplace date and the deadline are invented on screen behind a ⚠. A spreadsheet cannot carry the mark, so they are left out until their fields exist |
| text cells | ids, refs and phone numbers are strings, so `0812…` keeps its 0 and a long marketplace id never becomes `5.78E+17`. A money figure of 0 means "not recorded" and is left empty |
| the clock | WIB (UTC+7), the people reading it keep that time |
| as the caller | the names and the upload go through clients that forward the caller's token (`san_auth.ForwardBearer`): the file is stored under the caller's team, as them, as a private `order_export` document behind an expiring signed link |
| the stream | the guideline's long-task shape ([code-implementation-guideline.md](../../../guidelines/code-implementation-guideline.md)): every step a slog line sent as `message`, with `done` and `total` on each, the link on the last |

## A marketplace's order export, imported — `ShopeeOrderImport` and `TiktokOrderImport`

One shop's order export moves each order it names along customer service's moves after handover, and lists every other
order with its reason ([the-import-moves-only-after-handover](../../technical/order/design_decision.md#the-import-moves-only-after-handover),
[the-order-import-is-one-rpc-per-platform](../../technical/order/design_decision.md#the-order-import-is-one-rpc-per-platform)).
Both RPCs run `importOrders`; only the reader differs ([order_import_readers](../../../backend/services/selling_service/order_import_readers/)).

```mermaid
sequenceDiagram
  participant fe as Import dialog
  participant imp as importOrders
  participant rd as order_import_readers
  participant mv as moveOrders
  fe->>imp: team_id, shop_id, file_content
  imp->>imp: the shop - this team's, open or closed, on this platform
  imp-->>fe: ERROR and end, when it is not
  imp->>rd: the file
  rd-->>imp: one order per ref, the platform's words and what they mean
  imp-->>fe: ERROR and end, when it is not this platform's order export
  imp->>imp: the shop's live orders with those refs, 200 a query - no lock
  imp->>imp: each order - cancelled, unknown words, no match, two matches, behind ours, not handed over, already there, or a move
  loop each target status, 200 orders a call
    imp->>mv: the orders, the target, note "Shopee order import"
    mv->>mv: FOR UPDATE in id order, re-check each move against the status diagram, UPDATE, timeline rows
    mv-->>imp: moved, or refused with why
    imp->>imp: publish OrderStatusChanged for each move, after the commit
  end
  imp-->>fe: one line per order - INFO moved or already there, WARN not applied
  imp-->>fe: the tally - moved, already there, not applied
```

| | |
| --- | --- |
| the decision | made on an UNLOCKED read, then re-checked by `moveOrders` under the lock — a move made by someone else in between comes back refused or "already", never written twice ([lock-order](../../../audits/services/selling_service/concurrency/lock-order.md)) |
| a refusal | a WARN line, never an error of the RPC. Only the database failing fails it |
| cancelled on the platform | listed only while a live order holds the ref; with none it is already there ([a-cancelled-order-with-nothing-live-is-already-there](../../technical/order/design_decision.md#a-cancelled-order-with-nothing-live-is-already-there)) |
| two moves for one order | completed on the platform while `shipping` here is `shipped`, then `completed` — one round per step, the second only after the first commits ([a-completed-shipping-order-passes-through-shipped](../../technical/order/design_decision.md#a-completed-shipping-order-passes-through-shipped)). The status diagram gains no edge |
| a closed tab | stops the lines, not the import: the work runs on `context.WithoutCancel`, as the settlement import does |
| ⚠ the readers | built against the MOCK exports in [examples/order_samples](../../../examples/order_samples/README.md) — a real export may disagree |
| ⚠ cost | 373 ms for 1 000 orders on a Windows dev machine, most of it a ~50 ms step per large statement traced to the local database connection, not the code — to be re-measured on Linux ([the audit](../../../audits/services/selling_service/performances/ShopeeOrderImport.md)) |

## The override stamp on the reads — the "by Root team" badge (built 2026-11-11)

[an-override-shows-a-platform-badge](../../business/user/context_decision.md#an-override-shows-a-platform-badge), accepted as
[the-override-badge-is-accepted-as-by-root-team](../../business/user/context_decision.md#the-override-badge-is-accepted-as-by-root-team):
every read a screen names a person from now carries the record's own `is_override` (stamped at the write by
`san_auth.IsOverride`, [an-override-is-stamped-in-every-service](../../business/user/context_decision.md#an-override-is-stamped-in-every-service)),
and the screen draws the shared `ActorName` / `RootTeamBadge` beside the person. Never sent by a caller; a row from
before the column reads false.

| read | field | read from | performance |
| --- | --- | --- | --- |
| `OrderDetail`, `OrderList` (and every write answering an `Order`) | `Order.is_override` (39) — the placement | `orders.is_override`, a column of the row already read (`orders.*`) | nil — no query, no join |
| `OrderDetail` (and every write answering the timeline) | `OrderTimelineLog.is_override` (8) — that row's own actor | `order_timeline_logs.is_override`, same row | nil |
| `OrderDraftList` (and the draft writes) | `OrderDraft.is_override` (25) — the last push | `order_drafts.is_override`, same row | nil |
