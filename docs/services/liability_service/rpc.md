# liability_service — the ledger of what teams owe each other

Tables: [database-schema.md](../../database-schema.md#liability_service).

### The money is a double, stored exact as it is written (liability 00014)

Every rupiah this service holds — the ledger's legs and `balance_after`, the balances, payment requests, payments, the
credit limits and their history — is `double precision` in the database and `double` on the wire since 2026-11-06
([every-ledger-moves-to-double-rounded-when-frozen](../../business/order/context_decision.md#every-ledger-moves-to-double-rounded-when-frozen)): the `LiabilityPosition*`, `LiabilityCredit*`,
`LiabilityDaily` / summary figures and their `by_source` maps, `LiabilityPaymentRecordRequest.amount` (`gt 0`, finite),
`credit_limit` on the terms (`gte 0`, finite), and `LiabilityPaymentAccepted.amount` on the event. **`PostEntry` is the
freeze point, and it is EXACT** ([the-backend-never-rounds-money](../../business/order/context_decision.md#the-backend-never-rounds-money), 2026-11-06 — it rounded to whole rupiah before): it refuses NaN,
the infinities and anything not above 0 (`san_money.Positive` — float dust below 4 places counts as 0) and stores the
figure as handed in. An order's 2,5% fee on Rp 12.666,99 posts Rp 316,67475 on both legs; a balance is the sum of its
logs within the tolerance, and "square" is a tolerance test in SQL too (`abs(balance) < 0.00005`, `san_money.ZeroBelow`
— the running `oldest_unsettled_at` clock and `unsettled_only`). `LiabilityPaymentRecord` stores the claim as typed
and refuses one that is not above 0 (InvalidArgument, *"a payment must be more than Rp 0"*); `LiabilityTermsSet` stores
a limit as set. The order-fee and courier listeners skip a figure that is not above 0 before posting.

⚠ **The order routes are mounted since 2026-11-06**: `/event/liability-order-placed/push` and
`/event/liability-order-cancelled/push` were missing from `register.go` (the pushes 404'd and dead-lettered), so the
fees below were never charged in a running app; both now go to the same push handler
(`TestRegister_TheOrderEventsReachTheLedger`).

## The first writer — a restock's courier charge, from *Restock Accepted* (#184)

An obligation the system creates at a restock's door: the warehouse pays the courier for goods it does not own, so the
selling team owes it. 🔄 *(2026-10-16)* **Posted from the event, no longer inside the accept**
([balance-posts-the-couriers-debt-from-the-event](../../business/inventory/restock_decision.md#balance-posts-the-couriers-debt-from-the-event)):
the accept saves the charge and its note on the restock, and liability posts the debt when *Restock Accepted* arrives.

```mermaid
sequenceDiagram
    participant W as warehouse crew
    participant I as inventory_service
    participant PS as Pub/Sub
    participant S as liability_service

    W->>I: RestockRequestAccept — counts, placements, the courier charge and its note
    I->>I: ONE transaction - the ledgers, the charge and its note on the restock, status ACCEPTED
    I-->>W: the accepted restock
    I->>PS: Restock Accepted - carries the charge, its note and who counted the box in
    PS->>S: push to /event/liability-restock-accepted/push
    S->>S: ChargeRestockCourier - incidental_fee keyed by the restock, two legs
```

**Why after the commit now.** Each service keeps its own data (HARD RULE 3): inventory never writes balance's tables,
and balance never joins inventory's transaction. A lost event leaves the debt **unposted but not unrecorded** — the
charge is on the accepted restock and can be posted again
([no-outbox-the-publish-is-trusted](../../technical/event_architecture/context_decision.md#no-outbox-the-publish-is-trusted)).

**A redelivery posts nothing new**: the posting is keyed by `(incidental_fee, restock id)`, and `ErrAlreadyPosted` is a
normal answer. **A charge of 0 posts nothing.**

⚠ **The route is an open webhook** (the-event-webhook-is-open), and here a forged event writes a **debt**, not a
re-computable figure. Restrict `/event/liability-restock-accepted/push` at the ingress to Pub/Sub's push.

⚠ **This does not change costing.** The charge still flows into the batch's landed price — the same rupiah answers what
the goods cost and who is owed for them.

## The courier at a return — `ChargeReturnCourier`

The restock's twin, at the other door ([a-return-may-carry-the-couriers-ask](../../business/balance/context_decision.md#a-return-may-carry-the-couriers-ask)):
when the warehouse accepts a returned parcel, the courier may ask for something, the warehouse pays it from its cash
box, and the selling team owes it back. Rarely — so it is optional, and 0 posts nothing.

```mermaid
sequenceDiagram
    participant W as warehouse crew
    participant O as selling_service
    participant PS as Pub/Sub
    participant S as liability_service

    W->>O: OrderReturnAccept — the missing units, the courier charge and its note
    O->>O: ONE transaction - return_completed, the accept row with the charge as its note
    O-->>W: the order, the labels to print
    O->>PS: Order Return Accepted - the charge, its note, who accepted and their override stamp
    PS->>S: push to /event/liability-order-return-accepted/push
    S->>S: ChargeReturnCourier - return_incidental_fee keyed by the order, two legs
```

| | |
| --- | --- |
| who owes whom | the order's selling team (`team_id`) owes the warehouse that **accepted** it (`warehouse_id`) — the door the courier was paid at. Not always the one the order shipped from: the configured return warehouse, or one an old label named ([the-accept-records-where-it-was-accepted](../../business/order/context_decision.md#the-accept-records-where-it-was-accepted)) |
| to oneself | nothing — a team that is its own warehouse paid its own courier. Skipped before `PostEntry`, which refuses one team on both sides and would make the push NACK forever |
| the source | ⚠ **`return_incidental_fee`**, `source_id` = the order — not the restock's `incidental_fee`, though it is the same kind of money. `incidental_fee`'s `source_id` is a restock, and an order id from selling_service can be the same number as a restock id from inventory_service: under the key `(team, counterparty, source_type, source_id, reversal)` the second charge for the pair would be swallowed as a redelivery of the first, and the history would read *"restock #&lt;order&gt;"*. Proved by `TestChargeReturnCourier_DoesNotCollideWithARestockOfTheSameNumber` |
| a redelivery | posts nothing new — `ErrAlreadyPosted` is the normal answer |
| 0 | posts nothing — the common case |
| actor and stamp | the event's `actor_id` and `actor_is_override`, read from the accept's timeline row — never the envelope |
| the screens | the counterparty history labels it *"Courier at a return · order #N"*; the daily statement's courier column sums both courier types |
| a lost event | the debt is unposted; the charge survives as the text of the accept's timeline row (*"Courier charge Rp 15.000: …"*) — not a structured field to re-post from, unlike the restock's ([no-outbox-the-publish-is-trusted](../../technical/event_architecture/context_decision.md#no-outbox-the-publish-is-trusted)) |

⚠ **The route is an open webhook**, as the restock's is: restrict `/event/liability-order-return-accepted/push` at the
ingress to Pub/Sub's push.

## The courier at a transfer's door — `ChargeTransferCourier`

The restock's twin at a **warehouse transfer**'s receiving door
([balance-posts-the-transfers-on-site-debt-from-the-event](../../business/inventory/warehouse_transfer_decision.md#balance-posts-the-transfers-on-site-debt-from-the-event),
[a-transfer-charge-is-a-transfer-fee](../../business/balance/context_decision.md#a-transfer-charge-is-a-transfer-fee)):
B pays the courier on site, B's accept saves the charge and its note on the transfer, and liability posts the debt when
*Warehouse Transfer Accepted* arrives. Built 2026-11-04.

```mermaid
sequenceDiagram
    participant B as Warehouse B
    participant I as inventory_service
    participant PS as Pub/Sub
    participant S as liability_service

    B->>I: WarehouseTransferAccept — the count, the courier charge and its note
    I->>I: ONE transaction - batches, problem rows, the charge on the transfer
    I->>PS: Warehouse Transfer Accepted - after every accept, a charge of 0 included
    PS->>S: push to /event/liability-warehouse-transfer-accepted/push
    S->>S: ChargeTransferCourier - transfer_fee keyed by the transfer, two legs
```

| | |
| --- | --- |
| who owes whom | the transfer's selling team (`team_id`) owes the RECEIVING warehouse (`to_warehouse_id`, B) — never A |
| the source | **`transfer_fee`** (`LIABILITY_SOURCE_TYPE_TRANSFER_FEE = 10`), `source_id` = the transfer — never `incidental_fee`, whose key is a restock: transfer 41 beside restock 41 for the same pair would be swallowed as a redelivery. Proved by `TestChargeTransferCourier_DoesNotCollideWithARestockOfTheSameNumber` |
| the amount | `warehouse_additional_cost`, a double as inventory stores it, posted exact (the-backend-never-rounds-money) |
| 0 | posts nothing, acked — the event is published after every accept |
| to oneself | nothing — skipped before `PostEntry`, as the return's |
| a redelivery | posts nothing new — `ErrAlreadyPosted` is the normal answer; 8 deliveries at once post once (`transfer_courier_charge_race_test.go`) |
| actor | the event's `actor_id`, who counted it in. ⚠ The event carries no `actor_is_override`, so the legs are never stamped an override |
| the note | not stored — `liability_logs` has no note column, as for the restock's and the return's charge; it stays on the transfer |
| a lost event | the debt is unposted but not unrecorded — the charge is on the accepted transfer, and re-publishing posts it once |

⚠ **The route is an open webhook**, as the restock's is: restrict `/event/liability-warehouse-transfer-accepted/push` at
the ingress to Pub/Sub's push.

## The courier at a custom shipment's handover — `ChargeCustomShipmentCourier`

The restock's twin at a **custom shipment**'s handover, for a *Gudang bayar* parcel
([the-courier-is-paid-by-the-team-or-by-the-warehouse](../../business/custom_shipments/context_decision.md#the-courier-is-paid-by-the-team-or-by-the-warehouse),
*as a restock's courier charge*; its own type per
[a-transfer-charge-is-a-transfer-fee](../../business/balance/context_decision.md#a-transfer-charge-is-a-transfer-fee)):
the warehouse pays the courier on the spot, types the real cost at the handover (0 allowed), and liability posts the
debt when *Custom Shipment Handed Over* arrives. A *Kami bayar* parcel's courier is an expense on the team's own account
(financial_account's custom-shipment listener) and never reaches Team Balance. Built 2026-11-19 (backlog #88 P4).

```mermaid
sequenceDiagram
    participant W as the warehouse
    participant I as inventory_service
    participant PS as Pub/Sub
    participant S as liability_service

    W->>I: CustomShipmentHandover - picked to handed over, the courier cost when the warehouse pays
    I->>PS: Custom Shipment Handed Over - after every handover, payer and warehouse_cost
    PS->>S: push to /event/liability-custom-shipment-handed-over/push
    S->>S: a TEAM payer posts nothing - acked
    S->>S: ChargeCustomShipmentCourier - custom_shipment_fee keyed by the parcel, two legs
```

| | |
| --- | --- |
| who owes whom | the parcel's selling team (`team_id`) owes the warehouse it shipped from (`warehouse_id`) |
| the source | **`custom_shipment_fee`** (`LIABILITY_SOURCE_TYPE_CUSTOM_SHIPMENT_FEE = 11`, the business word per the-ledger-speaks-the-business-words), `source_id` = the custom shipment — never `incidental_fee` nor `transfer_fee`: parcel 41 beside restock 41 or transfer 41 for the same pair would be swallowed as a redelivery. Proved by `TestChargeCustomShipmentCourier_DoesNotCollideWithARestockOrATransferOfTheSameNumber` |
| only *Gudang bayar* | the push handler posts only `payer = WAREHOUSE`; a TEAM (or unknown) payer's handover posts nothing even if it carried a cost — the team's courier money never lands in the warehouse's books (`TestPushHandler_ATeamPaidHandoverPostsNothingInTheWarehousesBooks`, the-custom-shipments-prototype-is-accepted) |
| the amount | `warehouse_cost`, a double as inventory stores it, posted exact (the-backend-never-rounds-money) |
| 0 | posts nothing, acked — the warehouse may type 0 |
| to oneself | nothing — skipped before `PostEntry`, as the transfer's |
| a redelivery | posts nothing new — `ErrAlreadyPosted` is the normal answer; 8 deliveries at once post once, and beside a restock's and a transfer's charge of the same number all three post with no deadlock (`custom_shipment_courier_charge_race_test.go`) |
| actor | the event's `actor_id` (who handed it over) and `actor_is_override`, stamped on both legs |
| the screens | the history reads it as `CUSTOM_SHIPMENT_FEE` with the parcel's id; `LiabilityDaily`'s `by_source` carries it under key 11 — the daily statement's one courier column adds it to the restock's, the return's and the transfer's (frontend, backlog #88 P5) |
| no reversal | a parcel is never cancelled after the pick (a-custom-shipment-is-cancelled-only-while-requested), so a handed-over charge is never reversed |

⚠ **The route is an open webhook**, as the others are: restrict `/event/liability-custom-shipment-handed-over/push` at
the ingress to Pub/Sub's push.

### An inbound parcel's door charge, at its Terima (backlog #101, built 2026-11-20)

A supplier's RESHIPPING comes in as an INBOUND custom shipment
([a-suppliers-reshipping-comes-in-as-a-custom-shipment](../../business/custom_shipments/context_decision.md#a-suppliers-reshipping-comes-in-as-a-custom-shipment),
🔄 A: the restock's door charge, [the-courier-charge-is-noted-at-tiba-and-final-at-terima](../../business/inventory/restock_decision.md#the-courier-charge-is-noted-at-tiba-and-final-at-terima)):
the warehouse pays the courier at the door, notes the charge at Tiba (no money), and Terima's figure is final. Inventory
publishes *Custom Shipment Received* (414, `custom-shipment-received:<id>`) after the count; the push handler's
`Event_CustomShipmentReceived` case calls the SAME `ChargeCustomShipmentCourier` with `door_charge` — a
`custom_shipment_fee` keyed by the parcel, the selling team (`team_id`) owing the warehouse it came to
(`warehouse_id`), the actor who counted it in. 0 posts nothing; a redelivery posts once. No collision with a
handover's fee: an inbound parcel is never handed over, and parcel ids are one sequence. Subscription
`liability-custom-shipment-received` (`CustomShipmentReceivedSubscription`, declared in `tools/san/pubsub.go`),
proved through the real mux by `TestRegister_AnInboundParcelsDoorChargeReachesTheLedger` and end to end in
`backend/cmd/app_development/restock_resolutions_test.go`. ⚠ The route is an open webhook too.

## How the two services are joined

`inventory_service` declares `LiabilityPoster` in its own terms and imports nothing from liability; the adapter lives in
[cmd/app_development/liability_poster.go](../../../backend/cmd/app_development/liability_poster.go). Since the courier
charge moved to the event, the port carries only **stock damage** (`PostStockDamage`, the warehouse owes the owner),
called inside the adjust's or count's transaction:

| | Atomic? | Failure handling |
| --- | --- | --- |
| selling → inventory (`StockPicker`) | ❌ another service's commit | takes the stock, **compensates** if the order then fails |
| inventory → liability, stock damage (`LiabilityPoster`) | ✅ same database | one transaction, **nothing to compensate** |
| inventory → liability, courier charge (*Restock Accepted*) | ❌ after commit | the event; a lost one is found on the restock |
| selling → liability, courier at a return (*Order Return Accepted*) | ❌ after commit | the event; a lost one is read off the accept's timeline note |

## The write path has no wire surface

`PostEntry` is a **domain function, not an RPC**, and deliberately so: nothing outside this system may
assert that one team owes another. Every posting originates from a real event inside it — a restock
accepted, an order placed, a payment confirmed. The proto's RPCs are reads plus the payment flow;
there is no "post an entry" endpoint and there should not be one.

It is also **policy-free**. It records; it never refuses. The credit check (#189) is an explicit
pre-check in the order flow, never a guard inside the posting path — a ledger that sometimes declines
to record reality is how books stop matching the world.

## Idempotency, and why a duplicate is a normal answer

`ErrAlreadyPosted` is returned when the movement is already on the books, and callers **swallow it**.

The order fees (#186) arrive on Pub/Sub, which delivers **at least once**: a redelivered order is
expected, not an error. A consumer that NACKed a duplicate would make Pub/Sub redeliver a message
that can never succeed — a poison loop built entirely out of correct behaviour. The unique index
`(team_id, counterparty_id, source_type, source_id, reversal)` is what makes ACKing safe.

`reversal` is in that key because a compensating entry shares the other four columns with the entry
it undoes; without it, a cancellation would be swallowed as a duplicate of the fee it was cancelling.

## The order-driven fees, on order events (#186)

Two more obligations, both driven by `OrderPlacedEvent` and both reversed by `OrderCancelledEvent`.

```mermaid
sequenceDiagram
    participant S as selling_service
    participant P as product_service
    participant R as revenue_service
    participant T as liability_service

    Note over S: the order has COMMITTED, each line frozen at the take's total
    S->>P: ProductByIds — who owns these products?
    P-->>S: the owning team per product
    S->>S: publish OrderPlacedEvent, carrying the lines and their totals, and the frozen warehouse_fee
    par one topic, two subscriptions
        S-->>R: revenue-order-placed
    and
        S-->>T: liability-order-placed
    end
    T->>T: the order's frozen warehouse_fee to the warehouse, exact
    T->>T: product fee to each owning team, the sum of its line totals
```

**The owner is resolved AT PLACEMENT and rides on the event.** Same choice the money already makes,
and for the same reason: a product moved to another team next month must not rewrite who was owed for
a sale that happened today. A consumer reading the catalogue at consume time would do exactly that.
A failed lookup does not fail the order — the order is already committed, the owner rides as `0`, and
liability reads that as "nobody to pay".

**Two subscriptions on one topic.** `revenue-order-placed` and `liability-order-placed` are separate
subscriptions, each with its own delivery state, so liability falling behind never delays a revenue
row. The dev-server loopback models this fan-out explicitly — it delivered to one subscription per
topic until liability became a second consumer.

### The two fees default differently, and that is deliberate

| | Default with no configuration | Because |
| --- | --- | --- |
| **Warehouse fee** | **charge nothing** when the order carries none | It is a **price**, and the order froze it at create (warehouse_service priced it). Liability posts that number exactly as frozen, and reads no rate of its own — since step 4 of [the-flat-rate-is-dropped-last](../../business/teams/warehouse/context_decision.md#the-flat-rate-is-dropped-last), `liability_terms.handling_fee` is not read ([the-event-carries-the-warehouse-fee](../../business/teams/warehouse/context_decision.md#the-event-carries-the-warehouse-fee)). An order placed before fees were frozen carries none and is charged nothing; a fee of 0 posts no entry. |
| **Product fee** | **charge the lines' frozen totals** | It is a **cost transfer**. The goods left the owner's stock and do not come back (§2.2 — "money from the first moment"), so the owner is owed whether or not anybody configured anything — and there is nothing here to configure. |

Defaulting the product fee to zero as well would mean one team's goods walk out of another team's
warehouse free, which is the one outcome §2.2 explicitly rejects.

### The product fee is the frozen line totals — liability reads no markup

[the-ledger-charges-the-frozen-line-total](../../technical/balance/team_balance_design_decision.md#the-ledger-charges-the-frozen-line-total).
The markup is the **product's** (`products.cross_markup_bps`). Inventory's take applies it once and returns each
line's total; the order freezes it on `order_items.total` and carries it on `OrderPlacedLine.total`. Liability sums.

```mermaid
flowchart LR
  P["products.cross_markup_bps"] --> T["inventory take — each line's total"]
  T --> O["order_items.total — frozen"]
  O --> E["OrderPlacedLine.total"]
  E --> F["product fee per owning team = sum of its line totals"]
  F --> R["posted exact, on the sum"]
```

| | |
| --- | --- |
| the fee | Σ `total` of the owning team's lines, one fee per owning team per order, never recomputed |
| own lines | never charged — the owner is the selling team |
| rounding | none — the exact sum of the owner's lines is one entry (`PostEntry`, the-backend-never-rounds-money) |
| the terms | not read for this fee at all — `liability_terms.product_markup_bp` was dropped (`00010`) |

**Still cost-anchored, never the buyer-paid price** ([the-product-fee-is-the-line-total](../../business/order/context_decision.md#the-product-fee-is-the-line-total)).
On goods that cost 60.000 and sold for 100.000 at 20%, the line total owes the owner 72.000; a markup on what
the buyer paid would owe 20.000, and the owner would lose 40.000 on their own stock.

**One fee per owning team, not per line.** Two lines of the same team's goods are one debt, and the
idempotency key is `(source_type, source_id, counterparty)` — per-line postings would collide and the
second line would silently vanish.

⚠ **An unknown total charges nothing and is not refused** (Q10). Goods received straight into stock
have no recorded cost, so the take prices their line at zero — and an order placed before `00023` froze
no total at all. The sale is not blocked over a bookkeeping gap. Nothing is written, because a zero-amount entry would consume that pair's idempotency key for
that order and block the real fee forever — so the gap is visible as a **missing** entry, which is
exactly what the reconciliation report (#187) looks for.

### Cancelling reads back what was charged

`ReverseOrder` does not recompute fees — it reads its own entries for that order and posts their
opposites. The cancel event carries only ids and needs no more: **the ledger already knows what it
charged.** Re-deriving from rates would disagree with the original the moment a rate changed between
placement and cancellation.

It reverses only `order_fee` and `product_fee`. ⚠ **The incidental obligation is left alone** — that
debt is what the warehouse paid at the door for goods it does not own, and an order falling through
does not give the warehouse its money back.

⚠ **The reversal names WHO CANCELLED**, not who placed. It is a second act, often by a second person,
and `OrderCancelledEvent` now carries its own `actor_id` for exactly that reason
([every-entry-names-who-posted-it](../../technical/balance/team_balance_design_decision.md#every-entry-names-who-posted-it)).

Only the **debtor's legs** are read. Both sides of every movement are stored, so reading every row
for the order would find each fee twice and reverse it twice — refused as a duplicate, but by luck
rather than by intent.

The read is one probe of `liability_logs_team_source_idx (team_id, source_id)` (liability `00020`, #550). It knows the
order and the selling team, not who was billed, and every other index starting with `team_id` puts the counterparty (or
the time) second — without it the read walked every leg the team was ever charged: 1.1 ms at 10 000 orders, 11.5 ms at
100 000; with it 0.03 ms at either ([audit](../../../audits/services/liability_service/performances/OrderFees.md)).

### A cancel that arrives first is kept (#549)

The placement and the cancel ride two topics with no ordering key
([ordering-is-each-services-job](../../technical/event_architecture/context_decision.md#ordering-is-each-services-job)),
so the cancel can reach liability first — or between the placement's two fees, each its own transaction — and find
nothing (or not everything) to reverse. Taken as it came, the late placement would then charge a cancelled order in
full, for good.

```mermaid
sequenceDiagram
    participant B as Pub/Sub
    participant T as liability_service
    B->>T: OrderCancelledEvent, order 8891
    T->>T: keep the cancel — liability_order_cancels, the first one only, COMMITTED before any read
    T->>T: read the order's fees charged — none yet, nothing reversed
    B->>T: OrderPlacedEvent, order 8891, late
    T->>T: the warehouse fee, the product fees — each its own transaction
    T->>T: read the kept cancel — found, so every fee is reversed, named by the canceller
```

| | |
| --- | --- |
| the cancel | `ReverseOrder` keeps itself FIRST (`liability_order_cancels`, `00019`, one row per order, ON CONFLICT DO NOTHING), then reverses what it finds charged |
| the placement | `ChargeOrder` posts its fees, THEN reads the kept cancel (by the order and its selling team) and, when there is one, reverses them — the reversal names the CANCEL's actor and flag, never the placer's |
| why it cannot miss | the keep commits before the cancel reads, and the placement reads after each fee commits: a fee the cancel did not see was committed after the keep, so the placement's read finds the cancel |
| twice | a reversal is keyed like the fee it undoes, so whichever side runs second meets `ErrAlreadyPosted` and writes nothing — either arrival order ends with each fee charged once and reversed once |
| tests | `order_fees_cancel_first_test.go` · `order_fees_cancel_first_race_test.go` (`-tags raceaudit`: the placement as the cancel is kept, the cancel between the two fees, both at once × 20) |

---

## `LiabilityDaily` — a warehouse's income half of the daily statement

A selling team earns the **margin on its orders**, and revenue_service holds one row per order. A
warehouse has no orders at all — `order_revenues.team_id` is always the *selling* team — so pointing a
warehouse at revenue_service returns nothing.

What a warehouse earns is the **fees it charges the teams it fulfils for**, and those exist only here.
Without this RPC its daily statement would put real expenses against a margin of zero and report every
single day as a pure loss (owner, 2026-08-14).

```mermaid
flowchart LR
    O["orders placed"] --> M["expected margin — selling"]
    F["orders fulfilled"] --> H["handling fees charged — warehouse"]
    M --> P["income − expenses = profit"]
    H --> P
    E["its own expenses — payroll, rent, stock written off"] --> P
```

### It reports the ledger — it does not decide what "income" means

Every source type comes back in `by_source`, and the **caller** picks. The four are not the same kind of
thing, and summing them would double-count:

| source | what it is | the statement treats it as |
| --- | --- | --- |
| `HANDLING_FEE` | the warehouse fulfilled an order and is owed for the work | **income** |
| `COD_FEE` | it paid a courier at the door for goods it does not own | shown, **not** income — a reimbursement |
| `PRODUCT_FEE` | one selling team owes another for its product | not a warehouse's at all |
| `PAYMENT` | a confirmed payment settling an existing balance | cash moving — already earned when charged |

COD is the subtle one. The warehouse is genuinely owed it, so it gets its own column — but the cash that
went out was never recorded as an expense, so counting the repayment as income would inflate the bottom
line against nothing. The screen says so in a banner rather than silently dropping a number the reader
can also see on the Liability screen.

Naming that judgement inside the RPC would bake one screen's opinion into the ledger's contract, so it
returns the enum whole.

### Sign, reversals and the aggregate

**One sign convention (§4.11), unchanged by aggregation:** from the scoped team's point of view a
receivable is **positive** and a payable is **negative**. The two legs of one movement are exact
negatives, so the same fee reads `+20.000` on the warehouse's series and `−20.000` on the selling team's.

**Reversals are INCLUDED, never filtered.** A cancelled order's fee is undone by an equal-and-opposite leg
and both stay. A plain `SUM` therefore nets the pair to zero, which is the honest figure — excluding
reversals would report income the ledger has already taken back, which on a statement reads as a good day
that never happened. The day still appears, with two entry legs and a net of zero.

### The period IS the pagination

No page cursor, and that does not breach HARD RULE 9 — the rule guards a `repeated` whose length grows
**with the data**, and this one grows with `to − from`, which the caller states.

| | |
| --- | --- |
| Both bounds **required** | an open end is the unbounded read the rule is about |
| Span **capped per grain** | 366 days · 60 months · 20 years (`san_period`, both ends counted) — `InvalidArgument` beyond it, refused, never clamped |
| Result | a ten-year-old ledger and a one-year-old ledger return the same 366 day rows at most |

The cap must equal ExpenseDaily's. Both are read side by side, and a cap that differed would let the statement load part
of a period and still look complete. It lives in **one** place on the server — `backend/pkgs/san_period`
(`Grain.MaxBuckets`), which both handlers call — and the daily statement bounds every grain by `MAX_PERIOD_DAYS` in
[frontend/src/lib/period.ts](../../../frontend/src/lib/period.ts) (its windows are unchanged).

### The grain is grouped on the server

[periods-are-grouped-on-the-server](../../business/settlement/context_decision.md#periods-are-grouped-on-the-server):
`LiabilityDailyRequest.group_by` (`analytic_base.v1.GroupType` — DAILY, MONTHLY or YEARLY; unset reads DAILY) picks the
grain, and the ONE grouped query groups by the bucket of the **Jakarta** day —
`date_trunc('month' | 'year', ((created_at AT TIME ZONE 'Asia/Jakarta')::date)::timestamp)::date`
(`san_period.Grain.Bucket`). Each item's `date` is the bucket's first calendar day (`2026-08-01`, `2026-01-01`); a leg
owed at 00:30 WIB on 1 January (17:30 UTC on 31 December) lands in January and in that year. A month is exactly the sum
of its day rows (legs, net, every source); the browser never adds days into months. The grouped rows are sorted in Go,
not by an `ORDER BY` — with one, Postgres grouped three years of a busy warehouse's legs by sorting them all and spilled
the sort to disk (`external merge`, 0.47–1.8 s cold); without it, it hashes them into the handful of buckets (≈ 72 ms).

Pinned by `TestLiabilityDaily_AMonthsAndAYearsRowAreTheSumOfTheirJakartaDays` (30 Dec → 1 Feb, legs at 23:59 WIB on
31 December, 00:00 and 00:30 WIB on 1 January, 23:30 WIB on 31 January and 06:00 WIB on 1 February — the UTC calendar
would put three of them in the other bucket — a fee and its reversal in January; months and years equal the day rows
summed, the footer equal at every grain) and `TestLiabilityDaily_TheSpanFollowsTheGrain`.

### Sparse series, one calendar

A day the ledger did not move is **absent**, not a zero row — the same contract the other two daily series
follow. The client owns the date spine because it must build one to line three services up, and a server
that also emitted empty days would be a second calendar free to disagree about what February contains.

A quiet day is still **rendered**, dimmed. A missing row cannot tell a reader "nothing was charged" apart
from "that day did not load".

### Bucketing — the Jakarta day

`created_at` is a `TIMESTAMPTZ`, grouped by `(created_at AT TIME ZONE 'Asia/Jakarta')::date`, and the period's bounds
are **Jakarta midnights** (`parsePeriod` reads both dates in WIB) — one calendar for the rows and the bounds
([the-liability-day-is-the-jakarta-day](../../business/balance/context_decision.md#the-liability-day-is-the-jakarta-day),
[the-system-runs-on-jakarta-time](../../technical/architecture/context_decision.md#the-system-runs-on-jakarta-time)). A fee
owed at 06:00 WIB lands on that WIB day, not the UTC day before. The zone is named in the SQL rather than left to the
session (which its DSN's `TimeZone=Asia/Jakarta` also makes Jakarta), so the grouping and the Go-parsed bounds agree by construction. The
upper bound is **half-open** (`< to + 1 day`): `<= to` means `<= midnight` and would silently drop almost the whole final
day of every period.

```mermaid
flowchart LR
  I["a leg at 2026-07-03 06:00 WIB — 2026-07-02 23:00 UTC"] --> D["grouped on 2026-07-03"]
  B["period 2026-07-03 .. 2026-07-03"] --> R["created_at in 07-03 00:00 WIB .. 07-04 00:00 WIB"]
  R --> D
```

Pinned by `TestLiabilityDaily_AnAmountOwedBefore0700WIBLandsOnItsJakartaDay` (00:00 and 06:00 WIB land on their WIB day,
23:59 WIB the evening before does not) and `TestLiabilityDaily_TheLastDayOfThePeriodCountsInFull` (23:30 WIB counts,
00:05 WIB the next day does not — though both are the same UTC day).

**Performance** (`TestPerf_LiabilityDaily`, `-tags perfaudit`, 2026-11-15): one query at every grain; a busy warehouse's
100 000 legs over three years among 575 000, interleaved — a month daily **2.1 ms**, a year daily **21.9 ms**, the year
monthly **23.3 ms** (12 rows), three years yearly **71.8 ms** (3 rows). Index `liability_logs_team_created_idx (team_id,
created_at)` (liability `00015`, a pure index — [a-pure-index-is-added-without-asking](../../technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)):
before it the read seq-scanned or walked the team's whole history through `liability_logs_pair_idx` — a month daily 22.6 →
2.5 ms (generic plan 152 → 2.6 ms), a year daily 37 → 23.5 ms, a year monthly 38 → 24 ms, three years unchanged.
Before/after on one seed (HEAD's handler without the index vs this one with it): Harian a month 21.6 → 2.4 ms, a year
37.4 → 20.9 ms; Bulanan 37.2 ms for 365 day rows the browser added up → 21.9 ms for 12 rows; Tahunan over three years
112 ms as three one-year daily reads (1 096 rows) → 64 ms in one. Months equal the day rows summed (largest difference 0).
The three-year read passes 50 ms — every leg of the team is read and hashed — so it has an audit file:
[LiabilityDaily.md](../../../audits/services/liability_service/performances/LiabilityDaily.md). (2026-11-05, the Jakarta
day: 10.7 ms / 30 ms at 50 000 legs, the plan unchanged from the UTC grouping.)

### The totals are built in the fold, not by a second query

The one place this differs from the revenue and expense handlers. They each had an existing period-totals
query to reuse, and reusing it keeps their footer identical to their list screen's. There is no such query
here, so a second one would be a second definition of the same sum — free to drift from the days above it,
which is exactly the failure the other two reuse their query to avoid.

## The Team Balance lists filter before the page (backlog #34)

Every filter the two Team Balance screens offer is the SERVER's, applied before the page and counted in `page_info`.
They used to be the screen's, over the rows it had loaded — 20 pairs, 50 entries — so a team on page 2 read as "no team
found", a date range reaching past page 1 showed only what page 1 held, and *Their payments* drew empty under a page of
*My payments*.

| RPC | filter | rule |
| --- | --- | --- |
| `LiabilityPositionList` | `q` (≤ 100) | the counterparty TEAM's name or code, case-insensitive, anywhere in either, trimmed |
| | `counterparty_type` | one kind of counterparty team (warehouse / selling); UNSPECIFIED = every kind |
| | `awaiting_only` | pairs where the counterparty recorded a payment THIS team has not yet accepted or rejected — the rows the badge counts |
| | `owed_only` | pairs THIS team owes — `balance <= -0.00005`, exactly `LiabilityPaymentRecord`'s own refusal (`payerOwes`: `san_money.Positive(-balance)`), so *Buat Pembayaran*'s team list never offers a team the record would refuse (#452) |
| `LiabilityLogList` | `from`, `to` | the period, inclusive, as `YYYY-MM-DD` Jakarta days |
| | `direction` | RECEIVABLE = `amount > 0`, PAYABLE = `amount < 0`, UNSPECIFIED = all (the All tab) |
| `LiabilityPaymentList` | `from`, `to` | the day the payment was RECORDED, as Jakarta days |
| | `side` | PAID = this team is the payer (*My payments*), RECEIVED = it is the creditor (*Their payments*) |
| | `status` | ONE status — the Pembayaran page's status tabs (*Diterima* CONFIRMED, *Ditolak* REJECTED, *Dibatalkan* CANCELLED); UNSPECIFIED = every status (*Semua*), inside the scope the count and the page share (#452) |
| `LiabilityTermsHistoryList` | `from`, `to` | the day a limit CHANGED, as Jakarta days — the pair page's one range narrows its limit log too |

- **A day is a Jakarta day** ([the-liability-day-is-the-jakarta-day](../../business/balance/context_decision.md#the-liability-day-is-the-jakarta-day)).
  `from` / `to` become two instants — the Jakarta midnight opening `from` and the one closing `to` — compared with the
  raw column (`created_at >= ? AND created_at < ?`), so an entry at 00:30 or 06:30 WIB is on its WIB date however the
  host's clock is set, and an index on the column reads as it is. Either end may be empty (open); a non-day
  (`2026-02-31`) or a `to` before `from` is `InvalidArgument`, never swapped (`list_filters.go` `listPeriod`).
- **The summary is not filtered.** The tiles on the pair list and the `balance` on the pair page are the whole set's and
  the whole pair's whatever the filter ([the-summary-is-tiles-on-the-list](../../technical/balance/team_balance_design_decision.md#the-summary-is-tiles-on-the-list):
  a search box is not a scope).
- **Balance after stays true on a cut.** `balance_after` is stored on each row when it is posted, so a filtered page
  (a range, a direction, page 2 of either) still carries the running balance of the WHOLE ledger after that entry
  ([the-team-balance-screens-are-accepted](../../technical/balance/team_balance_design_decision.md#the-team-balance-screens-are-accepted)).
- **The search and the kind are team_service's facts, never a join** (HARD RULE 3). The handler reads its own pairs'
  counterparty ids (one read of `liability_balances`, bounded by the teams it trades with), asks the in-process seam
  `TeamNamer.TeamFacts(ids)` — the composition root's adapter calls team_service's `TeamByIds` handler (TEAM slice) in
  batches of 200 — and narrows by the ids that match. A team team_service does not know (deleted) never matches a
  search or a kind, and still lists when nothing is filtered. Without a search or a kind, team_service is not asked.
- **A side never widens the scope**: PAID / RECEIVED narrow inside the payer-OR-creditor scope, so they only ever take
  away from this team's own payments.

Perf (`-tags perfaudit`): `LiabilityLogList` 6–15 ms / 3 queries over a 50 000-movement pair; `LiabilityPaymentList`
4–31 ms / 3 queries over 200 000 payments; `LiabilityTermsHistoryList` ≈ 1 ms / 2 queries (the period is an index range
on both history indexes); `LiabilityPositionList` 3–5 ms with a search — 7 queries, heavy by the query-count line only
([audit](../../../audits/services/liability_service/performances/LiabilityPositionList.md)). No index was added.

## Who recorded each row — the ledger's and the payments' *Recorded by* (built 2026-11-12)

[the-team-balance-recorded-by-is-accepted](../../technical/balance/team_balance_design_decision.md#the-team-balance-recorded-by-is-accepted),
after [every-entry-names-who-posted-it](../../technical/balance/team_balance_design_decision.md#every-entry-names-who-posted-it)
and [an-override-shows-a-platform-badge](../../business/user/context_decision.md#an-override-shows-a-platform-badge): the pair
page's ledger and payments name the person on every row, with the shared *by Root team* badge on a row Root or the System
Administrator wrote from outside the team. Both reads serve what the row already stores — never a caller's word.

| read | field | from |
| --- | --- | --- |
| `LiabilityLogList` | `LiabilityLog.actor_id` (11) — stored since `00005`, now filled by `entryToProto` | `liability_logs.actor_id`: the person whose act moved the money (a leg an event posted takes the event's `actor_id`) |
| | `LiabilityLog.is_override` (12) | `liability_logs.is_override` (`00013`) — both legs carry it, so either team's ledger reads the same person and badge |
| `LiabilityPaymentList` (and the Record / Confirm / Reject answers) | `LiabilityPayment.recorded_by` (7) | `liability_payments.recorded_by` |
| | `LiabilityPayment.recorded_is_override` (15) | `liability_payments.recorded_is_override` — the RECORD's flag; the confirm's (`confirmed_is_override`) is not on the message, as the table names only who recorded |

`actor_id = 0` (a row nobody was recorded for) shows a dash and never a badge. The names are user_service's: the screen
resolves the page's ids in one `UserByIDs` (`useActors`), as the Expenses list does.

Perf: **nil** — both reads already load the whole row (`Find` over the page), so the two columns add no statement, no
join and no scan; `LiabilityLogList` stays 3 queries, `LiabilityPaymentList` 3. No audit file. The writes are untouched —
the Record / Confirm / Reject answers only map one more column of the row they already return — so no concurrency
audit changes.

## The rates and limits themselves — `LiabilityTermsService` (#189)

Until this landed, `liability_terms` was a table only the fee code READ. Nothing could write it, so
every handling fee was 0 and every credit limit was unlimited — permanently. Three RPCs close that.
(The terms carried a product markup too until `00010`; the markup is the product's now — see above.)

| RPC | |
| --- | --- |
| `LiabilityTermsList` | what the scoped team charges each debtor — the **creditor's own books**, never what it is charged |
| `LiabilityTermsSet` | upsert one pair's rate and limit |
| `LiabilityTermsDelete` | remove a pair's row entirely |
| `LiabilityTermsHistoryList` | every change to those terms, in order. ✅ implemented (`liability_v1/terms_history_list.go`) — see below |

**The scope is the CREDITOR.** `team_id` is the team that WROTE these rows. A debtor asking what it
is charged is asking about somebody else's configuration and gets its own empty list.

**`counterparty_id = 0` is the DEFAULT row**, not a missing value — the rate applying to every team
without an override. That is the whole override mechanism, and it is why the list orders by
`counterparty_id ASC`: the default leads because it is the first thing anyone needs to read.

### ⚠ Absent is unlimited, `0` is no credit at all

The one place in this service where a wrong zero inverts the meaning.

| `credit_limit` | means |
| --- | --- |
| no terms row | **unlimited** |
| row, `NULL` | **unlimited** |
| row, `0` | **no credit at all** — blocks the very first order |

So the limit is a pointer end to end and is never read through a zero-defaulting getter.
`LiabilityTermsSet` passes `req.Msg.CreditLimit` straight to SQL rather than `GetCreditLimit()`,
because the getter flattens absent and zero to the same `0` — which would grant infinite credit to a
team somebody had just frozen.

`Set` is an UPSERT: "set the rate" is one act whether or not a row exists, and a create that failed
on the second edit would make the screen's Save button work exactly once. It writes `credit_limit`
unconditionally, NULL included — omitting the field is how a caller lifts a limit, so COALESCE-ing to
the stored value would make a limit permanent once set.

`Delete` removes the whole row, dropping that debtor back to the creditor's default. Deleting terms
that do not exist SUCCEEDS: the caller asked for a state, that state holds either way, and a retry
after a timeout must not fail because the first attempt worked.

**A rate change never rewrites history.** Terms decide what FUTURE postings charge; entries already
written are immutable facts about money that moved.

### The change log — `LiabilityTermsHistoryList`

✅ **Implemented**, backed by `liability_terms_logs` (migration `00008`). It was declared and refusing
with `Unimplemented` for as long as the table did not exist — the contract is derived from the screen
and accepted at the same gate as it (HARD RULE 6), and a service is mounted WHOLE, so the moment the
proto grew an RPC every method had to exist or the build breaks. The frontend was already built
against it: `ChangeLogPanel` and `useTermsHistory` needed no change when the backend landed.

Why a LOG and not two more columns on the terms row — both reasons come from decisions already made:

- **The limit IS the chase instrument.** [no-overdue-only-the-threshold](../../business/balance/context_decision.md#no-overdue-only-the-threshold)
  leaves a creditor no way to demand payment except lowering the limit, so raising and lowering it is
  an ongoing negotiation between two businesses. Only its latest value is not a record of that.
- **A raise silently erases the warning.** [the-threshold-warns-at-eighty-percent](../../business/balance/context_decision.md#the-threshold-warns-at-eighty-percent)
  makes 80% the only signal this design has. A team at 87% whose limit doubles drops to 43% and the
  badge vanishes — with columns alone, nothing anywhere shows it was ever warning.

How it is built:

| | |
| --- | --- |
| `liability_terms_logs` | ⚠ **both limit columns NULLABLE.** `NULL`, `0` and a number are three different acts, and an integer column flattens the first into the second — turning *"they removed the limit"* into *"they froze the team"* |
| the actor, stamped at write time | `LiabilityTermsSet` / `LiabilityTermsDelete` read it from the TOKEN, never the request |
| `override`, derived by the server | `san_auth.IsOverride` — the one rule every service stamps by ([an-override-is-stamped-in-every-service](../../business/user/context_decision.md#an-override-is-stamped-in-every-service)): a person, a scoped request, and `san_auth.GetCallerRole` = `ROLE_UNSPECIFIED`, the role the access interceptor resolved **for the scoped team**. Holding none there means the request was authorized by the root-team bypass, which is exactly what an override is. A call with no person or no scope reads false. ⚠ It is not an authorization check and must never be used as one: the interceptor has already decided *whether*, this answers *on whose behalf*. The same answer stamps a payment's record and confirm, a payment request, and the legs of a posting a person made (`00013`). A leg posted from an event — an order's fees, their reversal, a restock's courier charge — has no caller and takes the event's `actor_is_override` instead |
| the write and its log are ONE TRANSACTION | a limit that changed with no record of who changed it is the back door this exists to close — worse than either half failing, because nobody would know to look |
| a DELETE logs a REMOVAL | `new_credit_limit` NULL, not 0. Deleting a pair's terms lifts the ceiling, so 0 would say the act froze the team it freed |
| a no-op delete logs NOTHING | the RPC still succeeds, but nothing changed — and a history full of no-ops is one nobody reads |

⚠ **The counterparty filter is `optional`, because `0` is a real value here** — the default row. Omit
it for every counterparty's history; send `0` for the house rate's alone. A plain `uint64` could not
tell those two questions apart.

`reason` is already on both write requests: **required when the actor is outside the creditor team**,
optional when they are. A creditor setting its own terms owes nobody an explanation; somebody else
changing them does — and that difference is the whole definition of an override here
([a-limit-change-is-recorded](../../business/balance/context_decision.md#a-limit-change-is-recorded)).

```mermaid
sequenceDiagram
    participant U as an owner or an admin
    participant S as LiabilityTermsSet
    participant T as liability_terms
    participant L as liability_terms_logs

    U->>S: new limit, and a reason
    S->>S: read the actor and their ROLE from the token, never the request
    alt the actor holds no role in the creditor team
        S->>S: override — the reason is required
    end
    S->>T: read what it was, then upsert — one transaction
    S->>L: old and new limits, the actor, the reason, the override flag
    Note over L: NULL, 0 and a number stay three distinct values
```

## The credit check — a pre-order gate, not a ledger guard (#189)

A limit only matters if something enforces it. `CheckCredit` is a **domain function**, called by
selling_service through an interface it owns, before an order writes anything.

```mermaid
sequenceDiagram
    participant CS as Customer service
    participant O as selling_service
    participant C as creditChecker
    participant S as liability_service

    CS->>O: OrderCreate
    O->>O: resolve unit costs, resolve product owners
    O->>C: Check(team, [warehouse, ...owners])
    C->>S: CheckCredit
    S->>S: limits per creditor — specific row, else default
    S->>S: current debt per creditor, from the debtor's side
    alt every creditor allows
        S-->>O: nil
        O->>O: take stock, write the order, commit, publish
    else one creditor is at its limit
        S-->>O: CreditBlock — creditor, debt, limit
        O-->>CS: FAILED_PRECONDITION, naming the creditor and both numbers
    end
```

### The rule is `debt < limit`, on CURRENT debt

Exposure can reach the limit plus one order's fees, and the **next** order is blocked. Friendlier
than a hard ceiling — a person is cut off next time rather than rejected mid-order for an amount they
cannot see — and it agrees with the eventual-consistency window rather than fighting it. The design
already accepts that an order may commit before its fees post, so a check reading a slightly stale
balance overshoots by about one order, which is exactly what this rule permits.

### Every creditor, independently — and the blocker is NAMED

An order draws on the fulfilling warehouse **and** each team whose goods it sells. Any one over its
limit stops the whole order. A check that only ever asked about the warehouse would pass every "is it
blocked" test while letting a frozen product owner's stock ship forever.

The refusal carries the creditor, the debt and the limit in its message, because the person hitting
it is **customer service** — who never sees the Liability screens and cannot look the numbers up.
It is `FAILED_PRECONDITION`, not `PERMISSION_DENIED`: the caller is allowed to place orders, and the
state of the world is what refuses.

### Where it sits in the order, and why

- **Before the transaction**, for the same reason the cost read is — it is a read, and holding the
  order's row lock across another service's call buys nothing and closes no window.
- **Before the stock draw.** A blocked order must not have taken stock it then gives back: a
  compensating return is a real movement in the warehouse's ledger, and one caused by a refusal the
  system could have made first is noise nobody can explain.
- **Never inside `PostEntry`.** The ledger records what happened and must never decline to record it.
  The fees of an order that slipped through still post truthfully; the *next* order is stopped.

### What fails open, and what does not

| | |
| --- | --- |
| the catalogue cannot resolve product owners | **fails OPEN** — logged, and only the warehouse's limit is applied. An outage there must not stop every order in the system; the uncharged product fee is what the reconciliation report is built to find |
| the **check itself** errors | **fails CLOSED** — the order is refused. We cannot say whether the team is over its limit, and allowing it would make an outage the way past every credit limit at once |
| no checker wired at all | permissive (`noCredit`), and deliberately not the production default — the composition root wires the real one |

## The debtor's side of a limit — `LiabilityCreditByIds`

[the-debtor-sees-the-limits-set-on-it](../../technical/balance/team_balance_design_decision.md#the-debtor-sees-the-limits-set-on-it):
a limit that can stop your orders is not kept from you. Every other terms read is the **creditor's**; this one is
asked by the team the limit is set **on** — the order form's Debt limits panel and the pair detail's debtor view.

```mermaid
flowchart LR
  Q["LiabilityCreditByIds - team_id = the debtor, ids = its creditors"] --> D["distinctCreditors - drop 0, duplicates, the debtor itself"]
  D --> T["liability_terms - team_id IN creditors AND counterparty_id IN debtor, 0"]
  D --> B["liability_balances - team_id = debtor AND counterparty_id IN creditors"]
  T --> L["creditLimits - the pair row, else the default row, else unlimited"]
  B --> E["debtsToward - a payable flipped positive, a receivable is 0"]
  L --> S["state - AT_LIMIT on refusesCredit, NEAR from 80 percent, else OK"]
  E --> S
  S --> R["one CREDIT item per creditor, unlimited included"]
  X["the creditor's row for a THIRD team"] -.->|"never read - counterparty_id is the debtor or 0"| T
```

| | |
| --- | --- |
| scope | `team_id` — the DEBTOR, `use_scope`, top-level beside `filter.ids` (the interceptor refuses a nested scope) |
| the same reading as the check | `creditLimits` and `debtsToward` are `CheckCredit`'s own helpers, and `refusesCredit` is the one comparison both use — so the form's AT_LIMIT and the create's refusal are the same `debt >= limit` |
| the states | `OK` · `NEAR` at `debt × 5 ≥ limit × 4` (exactly 80%) · `AT_LIMIT` at `debt ≥ limit`. Unlimited is `OK`; a limit of `0` is always `AT_LIMIT` — the check refuses its first order |
| what comes back | every creditor asked about, keyed by its id — an absent one could not be told from unlimited. The asking team is dropped, as the check drops it |
| `credit_limit` | optional, exactly as on `LiabilityTerms`: absent is unlimited, `0` is no credit. A pair row with no limit lifts the default |
| `GENERAL` | the creditor's name, asked of team_service (`TeamByIds`, under the caller's token) — only when requested. The order form and the pair detail already hold the names and ask for `CREDIT` alone |
| cost | **two queries, whatever the number of creditors** — one per table, both on their pair index. 1,3 ms median for 50 creditors at 10 000 terms rows and 20 000 balance rows (`liability_credit_by_ids_perf_test.go`, `-tags perfaudit`); not heavy |
| not paged | bounded by the ids asked for: 1 to 50, distinct, `> 0` |

## Settling a debt — `LiabilityPaymentService` (#188)

Until this landed a balance could only **grow**: fees posted, and nothing in the system could ever
bring one back to zero.

Liability is **two-phase**. The payer records; the creditor confirms; **only the confirm posts.**

```mermaid
sequenceDiagram
    participant P as Payer team
    participant S as liability_service
    participant C as Creditor team

    P->>S: LiabilityPaymentRecord — amount, note, PROOF, Paid from
    Note over S: the payer must OWE the creditor on this pair, else FailedPrecondition
    Note over S: status = recorded. NO ledger effect.
    S-->>C: appears in the badge and the awaiting_my_confirmation list

    C->>C: open the proof and check it manually

    alt the payer takes it back first
        P->>S: LiabilityPaymentCancel — a selling payer's owner or admin
        Note over S: lock FOR UPDATE, demand status = recorded
        Note over S: status = cancelled. NOTHING is posted.
        S-->>C: gone from the badge and the awaiting list, kept in the history
    else the money is there
        C->>S: LiabilityPaymentConfirm — Received into
        Note over S: lock FOR UPDATE, demand status = recorded
        S->>S: status = confirmed AND PostEntry — one transaction
        Note over S: the debt is settled
        Note over S: after the commit, LiabilityPaymentAccepted — the accounts post both legs
    else the money is not there
        C->>S: LiabilityPaymentReject — reason required
        Note over S: status = rejected. NOTHING is posted.
        S-->>P: the payer reads the reason and re-records
    end

    Note over S: confirmed, rejected and cancelled are all FINAL — nothing leaves any
```

### An accepted payment is FINAL

`balance_context.md` §Payment Flow draws *"Is Payment Correct?"* with two arms, and its lifecycle
diagram makes both terminal. [an-accepted-payment-is-final](../../business/balance/context_decision.md#an-accepted-payment-is-final)
holds the code to that: **there is no reverse.** A `LiabilityPaymentReverse` shipped before the
decision, was never called by any screen, and was removed.

| | refuses | posts | after it |
| --- | --- | --- | --- |
| `Reject` | a **claim** | **nothing** | final — the payer re-records if they still mean to pay |
| `Cancel` | the payer's **own claim**, before anyone decided | **nothing** | final — the payer records a new one to pay again |
| `Confirm` | — | the **settling entry** | final — the check happens BEFORE accepting, never after |

- **The status needed no migration** — the column is `TEXT`, for the same reason
  `liability_logs.source_type` is: the set of states is a design decision, not a database one.
  A stray `reversed` row (none should exist) maps to `UNSPECIFIED` rather than failing the list.
- **`reversal_reason` became `reason`** (migration `00007`). Only a reject fills it now.
- **A reject leaves `confirmed_by` / `confirmed_at` empty.** Borrowing them to record who refused
  would make every *"when was this agreed"* query count refusals as agreements.
- **The row is still locked FOR UPDATE** even though nothing posts: confirm and reject race each
  other by design — two managers, one payment, one second — and without the lock one would post the
  money while the other marked it refused.

### Where the money left and where it landed — the accounts

[a-team-payment-posts-on-accept](../../business/financial_account/context_decision.md#a-team-payment-posts-on-accept):
each side names its **own** account, and only the acceptance reaches the financial accounts.

```mermaid
sequenceDiagram
    participant P as Payer team
    participant S as liability_service
    participant F as financial_account_service
    participant C as Creditor team

    P->>S: Record — from_account_id
    S->>F: FinancialAccountByIds — under the payer token, BEFORE any write
    F-->>S: the payer's own, active, not unknown — or refused, InvalidArgument
    Note over S: from_account_id stored with the claim
    C->>S: Confirm — to_account_id
    S->>F: FinancialAccountByIds — under the creditor token, BEFORE the lock
    F-->>S: the creditor's own, active, not unknown — or refused, the payment stays recorded
    S->>S: status, to_account_id and the settling entry — one transaction
    S--)F: LiabilityPaymentAccepted, published after the commit
    F->>F: team_payment out of from, team_payment into to — one group, the accept day
```

| | |
| --- | --- |
| the check | `AccountChecker`, wired in `cmd/app_development/liability_deps.go` over Connect — what the account picker offers: the team's own, `active`, never `unknown`. A nil checker refuses every named account |
| asked when | **before** the transaction — a network call inside it would hold the payment's row lock for a round-trip. An account archived between the answer and the commit still posts: the accounts take a broker row on an archived account rather than lose money that moved |
| a failed question | the account service's own code passes through; a broken connection is `Unavailable` — never "you picked the wrong account" |
| the event | `LiabilityPaymentAccepted` on `liability-payment-accepted`, `event_id` `liability-payment-accepted:<payment_id>`, `occurred_at` the accept. Record and reject publish nothing |
| a lost publish | logged with its `event_id` and **not** retried — the accept is the truth ([no-outbox-the-publish-is-trusted](../../technical/event_architecture/context_decision.md#no-outbox-the-publish-is-trusted)), and a reconcile on either account finds the gap |
| an older payment | recorded before migration `00009`, it has `from_account_id = 0`: its acceptance posts only the creditor's leg |

### The paying account by name and number — the list's in-process read (#452)

[a-payment-opens-in-a-popup](../../technical/frontend/liability_list_decision.md#a-payment-opens-in-a-popup): the popup's
*Dibayar dari* names the account a payment left by name and number, on BOTH sides. The creditor cannot read the payer's
accounts under its own token (`FinancialAccountByIds` is `use_scope` on `team_id`), so `LiabilityPaymentList` carries
them: `from_account_name` / `from_account_number`, filled by the list alone (the write RPCs' answers leave them empty).

```mermaid
sequenceDiagram
    participant U as Caller, either side
    participant S as liability_service LiabilityPaymentList
    participant A as composition root liabilityAccounts
    participant F as financial_account_v1 handler, in-process

    U->>S: list — a team, a side, a status, a page
    S->>S: count and page of liability_payments, its documents
    S->>A: PaymentAccountLabels — the page's non-zero from_account_id, each with its PAYER team, once per page
    loop each distinct payer team on the page, its ids in batches of 200
        A->>F: FinancialAccountByIds — team_id is the payer, ACCOUNT slice
        F-->>A: the payer's own accounts among them, archived too
    end
    A-->>S: name and number per payer and account, an unknown one absent
    S-->>U: each payment with from_account_name and from_account_number, empty when 0 or absent
```

| | |
| --- | --- |
| the seam | `AccountChecker.PaymentAccountLabels(refs []AccountRef) map[AccountRef]AccountLabel` — keyed by (payer team, account), so an account is only ever named from its own team's books. An unknown account, one the payer does not hold, or `from_account_id = 0` reads empty — never an error |
| why in-process | the creditor's token cannot read the payer's accounts; the liability RPC has already run its own policy on the caller's team and names only the account a payment to or from that team says it left — as `expensePayingAccounts` calls the same handler |
| asked when | only when the PAYMENT slice is asked for (a GENERAL-only page carries ids alone), and not at all when no row names an account |
| a failed question | the account service's own code passes through; anything else is `Unavailable` — the page fails rather than silently dropping *Dibayar dari* |
| cost | ONE ByIds call per distinct payer team on the page, 2 statements each (accounts, shop links): a RECEIVED page of 50 rows from 50 payers is 103 statements, 40.5 ms ([audit](../../../audits/services/liability_service/performances/LiabilityPaymentList.md), finding 1 — a batched read is the open question); *My payments* has one payer, 2 statements |

### Who decided a payment, and when — the decider's stamp (#452, liability `00016`)

Every act that ends a claim — the creditor's **accept** or **reject**, the payer's **cancel** — stamps `decided_by`,
`decided_is_override` and `decided_at` in the **same UPDATE as its status**, under the row lock that already settles two
racing acts, so the stamp is always the winner's (`payment_decided_race_test.go`: a reject by Root against a cancel by
the payer's owner, both orders). A refused act writes nothing. `confirmed_by` / `confirmed_at` stay the acceptance's
alone. `00016` backfilled accepted payments from their acceptance's stamp; one rejected or cancelled before it reads 0 /
0 — its outcome shows without a name.

### The proof, and who can read it

§Payment Flow's middle step is *"Team B check manually"*, which needs something to look at. A payment
carries **at least one document id** (`a-payment-must-carry-proof`), and the read works because the
**payer grants the share themselves**, in their own scope, before recording:

```
RequestUpload → PUT the bytes → ConfirmUpload → ShareDocument → LiabilityPaymentRecord
```

⚠ **No service ever asks another for permission.** `document_service` scopes every read to the owning
team plus its `document_shares` rows, and that invariant stays intact. The alternative — an internal
signing path letting `liability_service` vouch for the reader — would make one bug in a relation
check a leak of every private file in the system.

### Why recording posts nothing

One side asserting a transfer is not evidence that it landed. A ledger that moved on a claim would
let any team write off its own debt by typing a number. Only the creditor can see the money arrive —
which is also why counterparties are **teams only**: an external party has no account and could never
confirm.

### Only the debtor records — and only while it owes

[the-debtor-claims-the-creditor-decides](../../business/balance/context_decision.md#the-debtor-claims-the-creditor-decides):
a payment is started by the team that **owes** — never the creditor, never a team on a square pair. Since 2026-11-07
`LiabilityPaymentRecord` enforces it (it had accepted a claim from any team).

```mermaid
sequenceDiagram
    participant P as Payer team
    participant S as liability_service
    P->>S: Record — creditor, amount, proof, Paid from
    S->>S: Paid from asked of the accounts first (unchanged)
    S->>S: tx — read the payer's balance row on the pair FOR SHARE
    alt the payer's side is negative beyond float dust
        S->>S: INSERT the claim, clear the creditor's open request
        S-->>P: the claim, recorded
    else square, no row, or the payer is the creditor
        S-->>P: FailedPrecondition — only the team that owes records a payment
    end
```

| | |
| --- | --- |
| the rule | the payer's own row `(team_id = payer, counterparty_id = creditor)` must be **negative** — `san_money.Positive(-balance)`, the server's 4-place tolerance, so float dust is square. No row is a pair nothing ever moved on: square |
| the refusal | `FailedPrecondition`, *"your team owes this team nothing right now, so there is no payment to record — only the team that owes records a payment"* — the same code `LiabilityPaymentRequestSend` gives a pair owing nothing; typed as `LiabilityServiceError.nothing_to_pay` (`liability_error.proto`), which the screen says in id / en |
| order | after the same-team check (`InvalidArgument`) and the *Paid from* check, before the amount check — a refused claim writes nothing and leaves the creditor's request standing |
| the amount | not capped at the debt — the creditor still checks the transfer by hand and accepts or rejects it |
| `FOR SHARE` | inside the claim's transaction, so a confirm squaring the pair at the same moment (PostEntry's upsert) is waited for and its result read; two claims by one debtor take SHARE locks and never queue. Proven by `TestInterleave_RecordWaitsForTheConfirmThatSquaresThePair` / `TestInterleave_RecordTwoClaimsDoNotQueue` (`-tags raceaudit`); the matrix row is in [lock-order.md](../../../audits/services/liability_service/concurrency/lock-order.md) |
| cost | one more statement, a lookup on `liability_balances`' `(team_id, counterparty_id)` unique index — not heavy, no audit file |
| the screen | the pair detail offers **Make Payment** only while this team owes the counterparty |

### The scope asymmetry IS the design

| RPC | `team_id` must be | |
| --- | --- | --- |
| `Record` | the **payer** — and the pair's **debtor** | you may only assert a movement of your own money, and only toward a team you owe |
| `Confirm` | the **creditor** | a payer who could confirm their own payment could write off any debt |
| `Reject` | the **creditor** | only the team that was supposedly paid can say the money did not arrive |
| `Cancel` | the **payer** — a **selling** team | only the team that made the claim takes it back, and never a warehouse payer |

The scope is in the `WHERE` of the lookup, not a check after loading, so somebody else's payment
reads as **NOT FOUND** rather than forbidden — a caller must not be able to probe payment ids to
learn who owes whom.

### ⚠ Confirm locks the row, and the status change posts with it

Confirm is a check-then-act on money: read the status, decide it is `recorded`, post an entry that
settles a debt. Two managers clicking Confirm in the same second is an ordinary event here.

- **`FOR UPDATE`** — without it both reads see `recorded`, both post, and the debt is paid off twice.
  The ledger's unique index would catch the second posting, but as `ErrAlreadyPosted` from inside a
  transaction, which is a worse way to learn it.
- **One transaction** — a payment marked confirmed whose entry never landed is a debt the books still
  show and the screen says is settled.

Proven, not asserted: `payment_confirm_race_test.go` (`-tags raceaudit`) runs 8 concurrent confirms —
exactly one succeeds and the balance lands on 0 — and races Confirm against Reject.

### ⚠ A payment moves value the OPPOSITE way to a fee

`paymentPosting` puts the **payer** in the `CreditorTeamID` field. That is not a mistake: paying
reduces the payer's payable, so their balance moves **up** toward zero while the team that was paid
moves **down**. Writing the teams the "natural" way round would settle the debt backwards —
arithmetically consistent, completely wrong, and invisible until somebody reads a screen.

A payment always posts with `reversal = false`, so the ledger's idempotency key
`(source_type, source_id, counterparty, reversal)` lets it post **once**. Nothing un-posts it —
[an-accepted-payment-is-final](../../business/balance/context_decision.md#an-accepted-payment-is-final).

### The badge — `awaiting_my_confirmation`

A payment nobody notices is a debt that stays open for no reason. `LiabilityPositionList` answers
the count inside the query it already makes, so the badge and the rows cannot disagree, and
`LiabilityPaymentList` lists the same set.

It means `recorded` payments where **this team is the creditor** — never the ones it recorded itself,
which are waiting on somebody else. Counting both sides would show every payer a permanent
notification for work that is not theirs. A `cancelled` payment is not `recorded`, so a payer's cancel takes it out of
the badge, the inbox and the pair list's *awaiting* filter with no change to any of the three reads.

### The payer takes a pending claim back — `LiabilityPaymentCancel` (built 2026-11-18)

[a-pending-payment-is-cancelled-by-its-selling-team](../../business/balance/context_decision.md#a-pending-payment-is-cancelled-by-its-selling-team):
the paying **selling** team's owner or admin cancels its own payment while it is still pending. An arm *before* the
accept, so [an-accepted-payment-is-final](../../business/balance/context_decision.md#an-accepted-payment-is-final)
is untouched.

```mermaid
sequenceDiagram
    participant P as Payer — a selling team
    participant S as liability_service
    participant T as team_service
    P->>S: LiabilityPaymentCancel — team_id = the payer, payment_id
    S->>T: TeamFacts(payer) — in process, BEFORE the transaction
    alt not a selling team, or unknown
        S-->>P: PermissionDenied
    else a selling team
        S->>S: tx — SELECT the payment WHERE id AND payer_team_id FOR UPDATE
        alt no such payment of this payer
            S-->>P: NotFound
        else not recorded — accepted, rejected or cancelled already
            S-->>P: FailedPrecondition
        else recorded
            S->>S: status = cancelled, updated_at — nothing else
            S-->>P: the payment, cancelled
        end
    end
```

| | |
| --- | --- |
| who | `request_policy` Root, Administrator, Selling Owner, Selling Admin — the CS and every warehouse role are refused before the handler, and the admin team's monitor and an agent too (a write, not `NO_SIDE_EFFECTS`). Root or the Administrator acting inside a **warehouse** pass the policy, so the handler asks the payer's type of team_service (`TeamNamer.TeamFacts`) and refuses anything but a selling team, failing closed |
| scope | the **payer** in the lookup's `WHERE` — the creditor's or a stranger's attempt is `NotFound` |
| only pending | `recorded` → `cancelled`; an accepted, rejected or cancelled payment is `FailedPrecondition` and stays as it is |
| posts | **nothing** — no ledger row, no `LiabilityPaymentAccepted`, so the accounts never move. A pending claim posted nothing to undo |
| what it keeps | the proof rows and their shares (a share is permanent — [a-payment-must-carry-proof](../../business/balance/context_decision.md#a-payment-must-carry-proof)), `confirmed_by` / `confirmed_at` empty, `reason` empty. Like reject it stamps no actor; the row stays in both teams' history |
| the request | a creditor's open payment request, cleared when the claim was recorded, is not brought back — as after a reject |
| paying again | a new `Record`, unchanged — nothing about a cancelled claim blocks it |
| the lock | the row `FOR UPDATE`, as confirm and reject: a cancel racing an accept must not mark a posted payment withdrawn. `payment_cancel_race_test.go` (`-tags raceaudit`): cancel vs confirm and cancel vs reject, 8 callers each — exactly one wins and the status, ledger and balance agree — and `TestInterleave_CancelWaitsForAnAcceptAndRefuses` (the cancel waits on the held row, re-reads, refuses) |
| schema | none — `status` is `TEXT` with no CHECK; `cancelled` maps to `LIABILITY_PAYMENT_STATUS_CANCELLED = 5` |
| cost | one in-process team read and one PK lookup — not heavy, no audit file |
| the screen | the pair detail's **My payments**: a pending row this selling team paid offers **Cancel** (*Batalkan*) to its Owner and Admin, through a confirmation; a cancelled row reads **Cancelled** in the rejected badge's tone. Hidden for the CS, a warehouse team, and a monitor |

### Asking to be paid — `LiabilityPaymentRequestSend`

A creditor may ask its debtor to pay ([a-creditor-may-request-payment](../../business/balance/context_decision.md#a-creditor-may-request-payment)). It is a notice: it posts
nothing, blocks nothing, and payment still starts with the debtor through Record.

```mermaid
sequenceDiagram
  participant C as the creditor's owner or admin
  participant L as liability_service
  participant D as the debtor
  C->>L: LiabilityPaymentRequestSend — debtor_team_id
  L->>L: read the creditor's balance on the pair — nothing owed is FailedPrecondition
  L->>L: upsert the one request per pair, with the amount owed now
  D->>L: LiabilityPositionList — the request rides the pair's position, either way
  D->>L: LiabilityPaymentRecord to that creditor
  L->>L: the payment row is inserted and the request deleted, one transaction
```

| | |
| --- | --- |
| who | the creditor team's owner and admin, warehouse or selling — the request's `team_id` is the creditor |
| amount | the creditor's balance on the pair at that moment; a live figure is the position itself |
| again | replaces the request — amount, sender and time |
| cleared | by the debtor recording a payment to that creditor, whatever its amount; rejecting or cancelling it later does not bring the request back |
| shown | `LiabilityPosition.payment_request`, on both teams' rows of the pair |

## The fifth obligation — stock the warehouse broke or lost (`STOCK_DAMAGE`)

`LIABILITY_SOURCE_TYPE_STOCK_DAMAGE`, posted from `inventory_service`'s `StockAdjust` through
`LiabilityPoster.PostStockDamage`. `source_id` is the **adjust movement**.

⚠ **It is the only obligation in this service where the WAREHOUSE is the debtor.** Every other one —
COD/restock outlay, handling fee, product fee — has the selling team owing the warehouse. Here the
warehouse holds goods it does not own (business_level §Warehouse 4), so breaking them is a debt to
the owner rather than a cost it absorbs alone.

| | |
| --- | --- |
| debtor | the **warehouse** |
| creditor | the **owning team**, resolved batch → restock line → requesting team |
| amount | qty × the batch's **frozen** unit cost |
| reversal | `true` when the goods are **FOUND** again |

The `Reversal` flag rather than a swap of the two teams: the swap would produce the right arithmetic
with the wrong idempotency key, so a find and its damage would not read as one story.

**It does not replace the write-off.** `expense_service` records the same event as the warehouse's own
P&L (`EXPENSE_KIND_STOCK_WRITE_OFF`); this records who it now owes. One answers *"what did our losses
cost us"*, the other *"who do we have to pay"*.

**Nothing is posted for an unknown cost** — the same Q10 rule the product fee follows: `unit_cost`
NULL means *we do not know*, not free, and a zero entry would consume the idempotency key so the real
figure could never be posted later. The reconciliation report (#187) is what names those.

The full flow, with what is and is not charged, is in
[inventory_service/rpc.md](../inventory_service/rpc.md).

## Analitik's Hutang & Piutang — `LiabilityAnalyticService` (#506)

`MetricSearch` / `MetricData` over two metrics — **Hutang** `metrics/liabilities/payable` (what the reader's team owes)
and **Piutang** `metrics/liabilities/receivable` (what the other teams owe it), each *Awal* · *Akhir* · *Perubahan*
([analytic-gains-a-hutang-and-piutang-category](../../business/analytic/rpc_provide_decision.md#analytic-gains-a-hutang-and-piutang-category)).
The request checks, the sort, the page and the answer are generated (`liabilityv1metric`); the service writes the
queries (`liability_v1/metric_query.go`), read straight from the ledger — no report table, no backfill.

| | |
| --- | --- |
| a pair's position at a moment | the `balance_after` of its last leg (by id) posted before it — `LiabilityPositionAsOf`'s read, one backward probe of `liability_logs_pair_covering_idx` (liability `00018`: the pair index with `created_at` and `balance_after` included, so the probe walks the index alone) |
| *Awal* · *Akhir* | the position at the key's first and last edge in the window — Jakarta midnights (00:00 WIB of its first day, 00:00 WIB after its last); a period cut by the range has its edges at the range |
| the split | per pair at each edge, then summed — Hutang Σ max(−balance, 0), Piutang Σ max(balance, 0), the tiles' `sumPositions`; never netted across pairs, so a pair turning over leaves one side and enters the other |
| *Perubahan* | *Akhir* − *Awal* |
| COUNTERPARTY | a team's: the other team of each of its pairs with a leg before the window's end (a quiet or square pair too). The ROOT team's: each team, its own pairs summed |
| time groups | daily · weekly (Monday–Sunday) · monthly · yearly — every period of the window, a quiet one carrying its positions |
| SUMMARY | the window's two edges over every pair of the scope — the sum of the COUNTERPARTY rows by construction |
| scope | `team_id = <team>` — the scope check itself; the root team (`san_auth.RootTeamID`) reads every row |
| `as_of_unix` | the read's own time: each leg is written in its posting's own transaction |

```mermaid
sequenceDiagram
    participant A as Analitik
    participant L as LiabilityAnalyticService
    participant DB as liability_logs and liability_balances
    A->>L: MetricSearch — one metric, one field, a page
    L->>DB: one statement — the keys ranked by the field, limit + 1
    A->>L: MetricData — both metrics, the page's keys
    L->>DB: BEGIN READ ONLY, REPEATABLE READ
    L->>DB: Hutang — one statement
    L->>DB: Piutang — one statement, the same snapshot
    L->>DB: COMMIT
    L-->>A: one answer per asked metric, as of the read
```

### A time group is one running sum, streamed

- **carried** — the side's total at the read's first edge: each pair's position there (one backward probe per pair),
  split, summed — read once;
- **moved** — every leg of the read (one range of `liability_logs_team_created_idx` for a team), put in its period by its
  Jakarta day (`san_metric.PeriodStart`), carrying the step it made to its own pair's side:
  `part(balance_after) − part(balance_after − amount)`. A leg's balance before it is `balance_after − amount`
  (`moveBalance` adds the amount under the pair's row lock and the leg keeps both), so within a pair a period's steps
  telescope to part(its position at the period's end) − part(at its start) — *Akhir* − *Awal*, split per pair;
- **running** — the periods' sums carried on top, in period order.

A fill's asked days narrow the read to the stretch from the first asked period to the last (`san_metric.Asker`): a
period's figures are its own edges', whatever else is read — a page of 20 days of a year reads 20 days of legs.

The legs are summed per Jakarta DAY first (a hash of a few hundred days) and the days joined to their periods — joined
leg by leg, the planner sorted every leg of the window by its day (a 27 MB spill for the root team's year). The first cut
read each pair's last leg per period (`DISTINCT ON` + `LAG` per pair); on the perf seed the telescoped shape gave the
same figures and was faster on every read (a warehouse's year by day 153 → 70 ms, the root team's page of 200 days
4 990 → 1 670 ms).

### One snapshot per answer

Each metric is its own statement (one-interface-per-metric), and a statement sees the ledger as of its own start. Asked
together, Hutang and Piutang were read at two moments: the race audit (`metric_data_race_test.go`, legs posting beside
root reads) found every team's Hutang ≠ every team's Piutang on 88 of 160 reads — the identity of acceptance given 11. So
`MetricData` runs its statements in one `READ ONLY, REPEATABLE READ` transaction: one snapshot, no lock taken, nothing a
writer waits on. `MetricSearch` is one statement already.

### Performance (`TestPerf_LiabilityMetric`)

1 096 000 legs — 40 selling teams × 25 warehouses moving every day for a year and a half — every read the last year,
both metrics per `MetricData` (two statements):

| read | ms | statements |
| --- | --- | --- |
| a warehouse — daily page 20 · page 200 · all 366 | 5.3 · 36.8 · 58.7 | 2 |
| a warehouse — weekly · monthly (all) · daily search | 51.4 · 49.9 · 28.4 | 2 · 2 · 1 |
| a warehouse — COUNTERPARTY search · page 20 · SUMMARY | 1.3 · 8.9 · 15.5 | 1 · 2 · 2 |
| a selling team — daily page 20 · SUMMARY | 4.8 · 6.2 | 2 |
| the ROOT team — daily page 20 · page 200 · monthly (all) | 419 · 1 118 · 3 125 | 2 |
| the ROOT team — daily search · COUNTERPARTY search · page 20 · SUMMARY | 1 539 · 14.8 · 235 · 1 954 | 1 · 1 · 2 · 2 |

A team's reads are fast. The root team's year-wide reads are HEAVY — each pair's opening probe walks back a year of its
legs, and a time group reads every team's legs — written up with its options in
[audits/services/liability_service/performances/MetricData.md](../../../audits/services/liability_service/performances/MetricData.md).
