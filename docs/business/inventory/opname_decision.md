# Decisions — `inventory/opname.md`

What the owner settled, recorded before it is acted on. **Append-only** — a decision that is later reversed is renamed
and its references grepped (RULE 12), never quietly edited away. The open set is [opname_clarify.md](./opname_clarify.md).

| decision | says | from |
| --- | --- | --- |
| [an-opname-is-a-locked-session](#an-opname-is-a-locked-session) | the warehouse admin opens a session over all racks, a team, a product or a rack; it snapshots and locks, staff count, finalize posts to the ledger and releases the lock | your opname.md and `placements.locked`, 2026-10-08 — answers context Q5 |
| [a-snapshot-row-per-product-on-a-rack](#a-snapshot-row-per-product-on-a-rack) | `opname_session_snapshots` holds, per product on a rack, the system's count and the real count | your opname.md edit, 2026-10-08 — answers Q2, as recommended in shape |
| [a-count-locks-the-product-on-the-rack](#a-count-locks-the-product-on-the-rack) | the lock covers the product on the rack being counted, not the whole rack | your opname.md edit, 2026-10-08 — answers the grain half of Q3, as recommended |
| [a-loss-in-custody-is-a-stock-problem](#a-loss-in-custody-is-a-stock-problem) | a unit a count finds missing or broken is written to `warehouse_stock_problems` with its batch and unit price; a lost unit can be claimed back, a broken one cannot | your opname.md edit, 2026-10-13 — §How We Manage Stock Problem In Warehouses |
| [a-shortage-writes-a-row-per-batch](#a-shortage-writes-a-row-per-batch) | a shortage takes its batches oldest first and writes one `lost` row per batch, each at that batch's price | chat, 2026-10-13 — answers Q11a, as recommended |
| [a-count-is-blind-then-revealed](#a-count-is-blind-then-revealed) | staff count without seeing the system's figure; after submit it is revealed, and staff recount or write why for each difference | chat, 2026-10-13 — answers Q1: blind as recommended, your *Staff writing the difference* kept as the step after |
| [a-counter-may-add-a-product-found-here](#a-counter-may-add-a-product-found-here) | the counter can add a product the system does not expect on the rack; it joins the session with its other racks | chat, 2026-10-13 — answers Q1b, as recommended |
| [one-active-count-per-warehouse](#one-active-count-per-warehouse) | a warehouse runs one active session at a time | your opname.md edit, 2026-10-13 — §General |
| [a-snapshot-row-is-created-then-counted](#a-snapshot-row-is-created-then-counted) | each row is `created`, then marked `counted` by its staff; the admin watches the session page; finalize when every row is counted | your opname.md edit, 2026-10-13 — answers most of Q12 |
| [broken-takes-its-batch-before-lost](#broken-takes-its-batch-before-lost) | at finalize the batch ledger takes a product's broken units first, then its lost ones, oldest batch first | chat, 2026-10-13 — the conversion's order, as recommended |
| [a-problem-note-names-its-racks](#a-problem-note-names-its-racks) | a problem row's note carries each draft's note with its rack: *"Rak A: torn · Rak C: gone"* | chat, 2026-10-13 — as recommended |
| [a-problem-row-names-its-rack](#a-problem-row-names-its-rack) | `warehouse_stock_problems.placement_id`: set by an adjustment, and by a count when the row's units all came from one rack's draft | your opname.md edit, 2026-10-13 — answers Q15 and the conversion's rack, as recommended |
| [broken-posts-as-written-the-rest-nets](#broken-posts-as-written-the-rest-nets) | at finalize a product's broken drafts are posted as written; only the rest — sellable against the book less the broken — is netted: short is lost, over claims, zero is a move | chat, 2026-10-13 — Q16, after your rules on broken |
| [a-counted-row-is-read-only-until-sent-back](#a-counted-row-is-read-only-until-sent-back) | a `counted` row is read-only to its counter; the admin sends one back to `created`, its drafts deleted, and staff count it again | chat, 2026-10-13 — Q12, as recommended |
| [a-surplus-carries-no-reason](#a-surplus-carries-no-reason) | a surplus has no draft and no note — it claims or mints by rule; drafts stay `broken` · `lost` | chat, 2026-10-13 — Q14, as recommended |
| [the-problem-flow-opens-at-finalize-and-adjustment](#the-problem-flow-opens-at-finalize-and-adjustment) | the stock-problem flow opens at *Finalize Opname* and *Adjustment*, and draws every rule decided — *Lost Found*, the claim row, a surplus with no price not posted | your opname.md edit, 2026-10-13 — Q13, as recommended |
| [a-session-records-its-plan](#a-session-records-its-plan) | `opname_sessions.plan` says how the session was planned — all racks, a team, a product or a rack | your opname.md edit, 2026-10-14 — Q17, in part |
| [a-snapshot-is-made-from-product-placements](#a-snapshot-is-made-from-product-placements) | the snapshot step reads `product_placements` and writes one `opname_session_snapshots` row per product on a rack it returns | your opname.md edit, 2026-10-14 — §Stock Opname Flow |
| [the-plan-target-is-only-a-filter](#the-plan-target-is-only-a-filter) | the team, product or rack a plan picks only filters `product_placements` when the snapshot is made — it is not stored; no `plan_id` | chat, 2026-10-14 — Q17, **against my recommendation** |
| [a-unit-never-stocked-here-comes-in-by-restock](#a-unit-never-stocked-here-comes-in-by-restock) | a unit of a product its team never had in this warehouse is taken off the rack, not written to the session, and comes in by the team's restock | chat, 2026-10-14 — Q18; simpler than my recommendation |
| [a-snapshot-includes-rows-at-zero](#a-snapshot-includes-rows-at-zero) | the snapshot takes every `product_placements` row the plan selects, rows at 0 included | chat, 2026-10-14 — Q19a, as recommended |
| [an-all-count-visits-every-rack](#an-all-count-visits-every-rack) | an `all` count lists every rack of the warehouse, empty ones too; other plans list the racks of their rows | chat, 2026-10-14 — Q19b, as recommended |
| [a-surplus-draft-is-counted-by-the-system](#a-surplus-draft-is-counted-by-the-system) | `opname_surplus_drafts` keeps why a rack is over; its `surplus_stock_count` is the rack's counted − system, set by the system and never typed | your opname.md edit and chat, 2026-10-14 — Q20a, as recommended |
| [a-difference-needs-its-reason-on-the-draft](#a-difference-needs-its-reason-on-the-draft) | every draft — over, broken, lost — needs a typed reason before its row is marked counted; the snapshot row has no `note` | chat, 2026-10-14 — Q20b, as recommended |
| [a-row-is-marked-counted-after-its-drafts](#a-row-is-marked-counted-after-its-drafts) | a row is counted blind, revealed, recounted once, given its drafts with their reasons — and only then marked counted | your opname.md edit, 2026-10-14 — §How Staff Work On Session redrawn |
| [a-short-rack-gets-a-lost-draft-from-the-system](#a-short-rack-gets-a-lost-draft-from-the-system) | a rack revealed short gets a `lost` draft for the whole shortage from the system; staff move units to `broken`, and each draft needs its reason | chat, 2026-10-14 — Q21, as recommended |
| [a-row-keeps-only-its-latest-count](#a-row-keeps-only-its-latest-count) | a snapshot row has one count column, `recounted_stock_count`: the blind count, replaced by the recount when there is one | chat, 2026-10-14 — **against my recommendation** of a separate blind-count column |
| [finalizing-is-the-agreement](#finalizing-is-the-agreement) | finalizing a session agrees its debt, whoever finalizes — no `finalized_as_override` | chat, 2026-10-14 — **against my recommendation** |
| [a-draft-names-its-session-and-rack](#a-draft-names-its-session-and-rack) | `opname_problems_draft` carries `opname_session_id` and `placement_id`: a draft is what staff saw on one rack, in one session | your opname.md edit, 2026-10-13 — answers Q16a, and draws the draft per rack |
| [the-difference-is-a-draft-until-finalize](#the-difference-is-a-draft-until-finalize) | a count's broken and lost are `opname_problems_draft` rows, with a note, until finalize turns them into stock problems | your opname.md edit, 2026-10-13 — stores the split of a-count-is-of-sellable-units; answers Q14's shortage half |
| [a-count-is-of-sellable-units](#a-count-is-of-sellable-units) | staff count sellable units only; at *Staff writing the difference* the shortage splits into broken (`broken_stock_count`, never more than the shortage) and lost | chat, 2026-10-13 — your counting rule, against my *count every unit, of which broken* |
| [superseded-a-snapshot-row-names-its-transaction](#superseded-a-snapshot-row-names-its-transaction) | ⛔ reversed — the session lists its transactions in `opname_session_final_transactions` ([a-session-lists-its-final-transactions](#a-session-lists-its-final-transactions)) | your proposal in chat, 2026-10-16 |
| [a-session-lists-its-final-transactions](#a-session-lists-its-final-transactions) | `opname_session_final_transactions` links a session to every transaction its finalize wrote; snapshot rows lose `transaction_id` | your proposal in chat and opname.md, 2026-10-16 |
| [a-snapshot-row-names-its-counter](#a-snapshot-row-names-its-counter) | each snapshot row carries `counted_by_id` | your opname.md edit, 2026-10-13 — answers Q10c, as recommended |
| [expected-is-the-book-figure](#expected-is-the-book-figure) | expected is `system_stock_count`, the book; no `waiting_count` — a sold unit still on the rack is rare and handled at the reveal | chat, 2026-10-13 — answers Q10b, **against** my `waiting_count` |
| [a-snapshot-row-names-its-session](#a-snapshot-row-names-its-session) | every snapshot row carries `opname_session_id`; a session acts only on its own rows | your opname.md edit, 2026-10-13 — answers Q10a, as recommended |
| [session-placements-is-dropped](#session-placements-is-dropped) | no separate list of a session's racks; the snapshot rows name them | your opname.md edit, 2026-10-13 — answers Q10d, as recommended |
| [a-team-asks-for-a-count-outside-the-system](#a-team-asks-for-a-count-outside-the-system) | a selling team asks the warehouse directly; no request feature; the admin decides and opens a team-scoped session | chat, 2026-10-13 — answers Q9: yes, but outside the system, against my in-system request |
| [a-money-difference-needs-a-second-person](#a-money-difference-needs-a-second-person) | a session with any lost, broken or found line waits for a second person; one that moves no money finalizes at once | chat, 2026-10-13 — answers Q8a, as recommended |
| [nobody-finalizes-their-own-count](#nobody-finalizes-their-own-count) | staff or a manager count, the warehouse Owner or Admin finalizes, and never a person who counted in the session | chat, 2026-10-13 — answers Q8b and Q8c, as recommended |
| [root-finalizes-only-as-an-override](#root-finalizes-only-as-an-override) | Root and the root Administrator may finalize, recorded as an override, never their own count | chat, 2026-10-13 — answers Q8d, as recommended |
| [a-count-starts-when-order-processing-is-done](#a-count-starts-when-order-processing-is-done) | no system check for units in a basket: the admin starts a count after order processing, and a stray basket is caught at the reveal | chat, 2026-10-13 — answers Q5, **against** my *the lock waits for printed lines* |
| [superseded-a-lock-stops-units-moving-not-sales](#superseded-a-lock-stops-units-moving-not-sales) | ⛔ reversed in its sales half — a count stops the order's take and its cancel too ([a-lock-stops-sales-and-cancels-too](#a-lock-stops-sales-and-cancels-too)) | chat, 2026-10-13 — answers Q4, as recommended |
| [the-lock-is-the-open-snapshot-row](#the-lock-is-the-open-snapshot-row) | a count's lock is its open snapshot row; finalize or cancel releases it; one open count per product per rack, by the database; `placements.locked` dropped | chat, 2026-10-13 — answers Q3, as recommended |
| [an-abandoned-count-waits-for-the-admin](#an-abandoned-count-waits-for-the-admin) | an open count never releases on its own; a blocked action names the session, and the admin cancels it | chat, 2026-10-13 — answers Q3b, as recommended |
| [a-count-has-no-tolerance](#a-count-has-no-tolerance) | every net difference posts, however small; the recount and the second person stop noise, not a threshold | chat, 2026-10-13 — answers Q7, as recommended |
| [a-snapshot-row-keeps-its-note-and-recount](#a-snapshot-row-keeps-its-note-and-recount) | the snapshot row gains `note` and `recounted_stock_count`; the blind count is never overwritten | chat, 2026-10-13 — answers Q10e, as recommended |
| [a-count-nets-each-product-across-the-session](#a-count-nets-each-product-across-the-session) | a product's differences are summed over every rack in the session first; a −1 and a +1 is a move, and only the net costs money | chat, 2026-10-13 — answers Q11b, and with it Q6, as recommended |
| [a-rack-plan-counts-its-products-everywhere](#a-rack-plan-counts-its-products-everywhere) | a placement plan brings in every other rack holding each of its products — a product is always counted on all its racks | chat, 2026-10-13 — answers Q11b-i, as recommended |
| [a-surplus-claims-the-oldest-loss-first](#a-surplus-claims-the-oldest-loss-first) | a surplus claims the oldest open loss first, back into that loss's batch at its price | chat, 2026-10-13 — answers Q11c and the rest of context Q14b, as recommended |
| [a-claim-records-its-units](#a-claim-records-its-units) | `problem_claimed_transactions` gains `claimed_stock_count`; claims never exceed what is claimable, under a lock | chat, 2026-10-13 — answers the rest of Q11d, as recommended |
| [an-adjustment-writes-the-same-problem-row](#an-adjustment-writes-the-same-problem-row) | a loss or breakage outside a count is an adjustment writing the same register row; a found by either door needs a second person | chat, 2026-10-13 — answers Q11e, as recommended |
| [last-price-is-the-teams-newest-batch-here](#last-price-is-the-teams-newest-batch-here) | a surplus with nothing to claim is minted at the team's newest batch price for the product in this warehouse; with none, it does not post | chat, 2026-10-13 — answers Q11f, as recommended |
| [a-claim-names-its-transaction](#a-claim-names-its-transaction) | every claim on a stock problem is a `problem_claimed_transactions` row naming the problem and the transaction that claimed it | your opname.md edit, 2026-10-13 — answers the trace of Q11d, as recommended |
| [a-surplus-claims-a-lost-unit-first](#a-surplus-claims-a-lost-unit-first) | a unit a count finds extra first claims an open lost problem; with none to claim, it is minted as a new batch at the product's last price | your opname.md edit, 2026-10-13 — answers context Q14b in substance |
| [a-lock-stops-sales-and-cancels-too](#a-lock-stops-sales-and-cancels-too) | a counted product on a rack takes no put-away, move, sample or adjustment — and no order's or transfer's take and no cancel of either; what the unlocked racks cannot fill refuses it, naming the count | chat, 2026-11-03 — answers Q24, **against my recommendation** |
| [an-adjust-found-waits-for-the-owner-or-admin](#an-adjust-found-waits-for-the-owner-or-admin) | a found on the Adjust screen is a `found` claim on the oldest open loss, posted only when the warehouse Owner or Admin — never the reporter — approves it | chat, 2026-11-03 — answers Q22, as recommended; confirms [an-adjustment-writes-the-same-problem-row](#an-adjustment-writes-the-same-problem-row) |
| [a-quiet-count-is-finalized-by-a-non-counter](#a-quiet-count-is-finalized-by-a-non-counter) | a count that moves no money still waits for the warehouse Owner or Admin — never a counter — to finalize; *at once* means no approval step | chat, 2026-11-03 — answers Q23, as recommended; already built |
| [a-rack-a-count-holds-cannot-be-deleted](#a-rack-a-count-holds-cannot-be-deleted) | a rack delete is refused while an open count row names it, naming the count, its starter and start time | chat, 2026-11-03 — answers Q25, as recommended |
| [the-found-stock-prototype-is-accepted](#the-found-stock-prototype-is-accepted) | design_accept for the found request: the Found Stock page, the Adjust dialog's found path and the `FoundRequestService` contract are the design to build | chat, 2026-11-03 — *"This design"*, replying to the Found Stock screenshot |
| [a-count-settles-the-found-it-counted](#a-count-settles-the-found-it-counted) | a count's finalize closes every waiting found request on a product and rack it counted, as *settled by count #N*, posting nothing — the count already posted those units | chat, 2026-11-03 — answers Q26, as recommended |
| [staff-may-report-a-found](#staff-may-report-a-found) | warehouse staff may report a found, through its own `FoundRequestCreate`; Adjust stays Owner and Admin, and the approver is still the Owner or Admin who did not report it | chat, 2026-11-03 — answers Q27, as recommended |
| [a-found-never-stocked-here-is-refused-at-the-report](#a-found-never-stocked-here-is-refused-at-the-report) | a found of a product its team never had in this warehouse is refused at the report — it comes in by restock, as in a count | chat, 2026-11-03 — answers Q29, as recommended; the found-request side of [a-unit-never-stocked-here-comes-in-by-restock](#a-unit-never-stocked-here-comes-in-by-restock) |
| [the-reporter-may-withdraw-their-found](#the-reporter-may-withdraw-their-found) | the reporter — staff too — may withdraw their own waiting found request, with a reason; it is a reject they decided, and posts nothing | chat, 2026-11-03 — answers Q28, as recommended |
| [found-stock-sits-after-stock-opname-with-its-count](#found-stock-sits-after-stock-opname-with-its-count) | **Inventories ▸ Found Stock**, right after Stock Opname, for the warehouse Owner and Admin — and staff, for their own reports; it carries the number waiting, never a 0 | chat, 2026-11-03 — answers Q30, as recommended |
| [the-staff-found-screens-are-accepted](#the-staff-found-screens-are-accepted) | design_accept for the two staff parts: *Report Found* on the rack page, and staff seeing and withdrawing their own reports on Found Stock | chat, 2026-11-03 — *"Yes, I accept it"*, to their screenshots |
| [a-warehouse-picks-only-what-it-has-held](#a-warehouse-picks-only-what-it-has-held) | a warehouse's product picker — Report Found, a count's product plan, a count's found — searches only the products this warehouse holds or has held, never every team's catalogue | chat, 2026-11-03 — answers the picker found refused live, as recommended |
| [an-archived-product-held-here-can-be-picked](#an-archived-product-held-here-can-be-picked) | the warehouse picker offers an archived product this warehouse holds, labelled *Archived* — its units are on the shelf | chat, 2026-11-03 — answers Q31, as recommended |

---

## an-opname-is-a-locked-session

> Owner, in [opname.md](./opname.md) *(2026-10-08)* — §Table That Must have in Stock Opname and §Stock Opname Flow — and
> `placements.locked` in [placement.md](./placement.md) the same day. It gives
> [a-count-locks-its-rack](./order_decision.md#a-count-locks-its-rack) its mechanism, and answers
> [context Q5](./context_clarify.md#question) — *who may call an opname, and at what grain?* — the who as I recommended
> (the warehouse), the grain wider than I did (four plans, not only per shelf).

**The verdict.** A stock opname is a **session**. The warehouse admin decides to count and creates it, planning one of
four scopes. Planning takes a snapshot of what the system holds and locks the racks; staff count what is really there and
record the difference; finalizing posts it to the ledger and releases the lock.

```mermaid
flowchart LR
  A["warehouse admin creates a session"] --> P{"plan"}
  P --> P1["all racks"]
  P --> P2["a team"]
  P --> P3["a product"]
  P --> P4["a rack"]
  P1 --> S["snapshot the system's count, lock the racks"]
  P2 --> S
  P3 --> S
  P4 --> S
  S --> C["staff count the real condition"]
  C --> D["staff record the difference"]
  D --> F["finalize - post to the ledger, release the lock"]
```

**The spec.**

| | |
| --- | --- |
| who opens it | the warehouse team's admin |
| `opname_sessions` | `id` · `warehouse_id` · `created_by_id` · `created_at` |
| `session_placements` | `id` · `placement_id` · `created_at` — the racks a session covers |
| `placements.locked` | 🆕 set at the snapshot, cleared at finalize |
| scopes | all racks · a specific team · a specific product · a specific rack |
| the snapshot | the system's count at the moment of locking |
| finalize | posts the difference to the ledger — a stock transaction ([every-stock-change-belongs-to-a-transaction](./context_decision.md#every-stock-change-belongs-to-a-transaction)) |

**What it does NOT settle** — the open set is [opname_clarify.md](./opname_clarify.md): what staff type · where the
snapshot and the count are kept · what a lock blocks, and who holds it · the units in a basket at locking · when a
difference costs money, and who confirms it.

---

## a-snapshot-row-per-product-on-a-rack

> Owner, in [opname.md](./opname.md) §Table That Must have in Stock Opname *(2026-10-08)*: a third table,
> `opname_session_snapshots`, with `team_id`, `product_id`, `placement_id`, `system_stock_count` and `real_stock_count`.
> It answers [opname_clarify Q2](./opname_clarify.md#question) — *where do the snapshot and the count live?* — in the shape I
> recommended (one row per product on a rack), under your name for it.

**The verdict.** A count is kept where it is made: **one row per product on a rack**, holding what the system said at the
snapshot and what staff found. The difference is the gap between the two.

```mermaid
flowchart LR
  S["snapshot - Kaos Hitam on Rak A"] --> R["opname_session_snapshots row - system_stock_count 2"]
  C["staff count Rak A - 1 Kaos Hitam"] --> R2["the same row - real_stock_count 1"]
  R --> D["difference -1"]
  R2 --> D
```

**The spec.**

| | |
| --- | --- |
| `opname_session_snapshots` | `id` · `warehouse_id` · `team_id` · `product_id` · `placement_id` · `system_stock_count` · `real_stock_count` · `created_at` |
| `system_stock_count` | written at the snapshot |
| `real_stock_count` | written when staff count |

**What it does NOT settle** — [opname_clarify Q10](./opname_clarify.md#question): the row names no session · whether
`system_stock_count` includes units sold but still on the rack · who counted it · whether `session_placements` is still
needed.

🔄 *(2026-10-14)* **Renamed**: what staff found is `recounted_stock_count`, not `real_stock_count` — [a-row-keeps-only-its-latest-count](#a-row-keeps-only-its-latest-count).

## a-count-locks-the-product-on-the-rack

> Owner, in [opname.md](./opname.md) §Stock Opname Flow *(2026-10-08)*: the step is now *"Snapshot & Lock **Product
> Placement**"*. It answers the grain half of [opname_clarify Q3](./opname_clarify.md#question) — *a product plan should
> not stop picks of the other products on the same rack* — as recommended.

**The verdict.** What a count locks is **the product on the rack** it is counting. Counting Kaos Hitam on Rak A stops
Kaos Hitam moving on Rak A; the shirts beside it can still be picked. A plan over a whole rack, or all racks, still locks
every product on it.

```mermaid
flowchart LR
  P["plan - Kaos Hitam"] --> L1["Kaos Hitam on Rak A - locked"]
  P --> L2["Kaos Hitam on Rak C - locked"]
  O["Kemeja Putih on Rak A"] -.->|"not locked - still picked"| OK["picking goes on"]
```

**The spec.**

| | |
| --- | --- |
| the lock | a `product_placements` row — one product on one rack |
| a rack or all-racks plan | locks every product on the racks it covers |
| released | at finalize, per [an-opname-is-a-locked-session](#an-opname-is-a-locked-session) |

**What it does NOT settle:** that [placement.md](./placement.md) still puts `locked` on the whole rack
([Contradiction](./opname_clarify.md#the-lock-is-drawn-on-the-product-and-stored-on-the-rack)); what holds the lock and
what releases it when a session is abandoned ([Q3](./opname_clarify.md#question)).

---

## a-loss-in-custody-is-a-stock-problem

> Owner, in [opname.md](./opname.md) *(2026-10-13)*: a new table `warehouse_stock_problems` in §Table That Must have in Stock
> Opname, and §How We Manage Stock Problem In Warehouses — *"Missing Found"* is written *"with claimable qty"*, *"Broken
> Found"* *"with claimable qty 0"*, then both ledgers are posted. It answers the core of
> [context Critique 5](./context_clarify.md#critique) — broken and lost are different events, and only a lost unit can come
> back — as recommended.

**The verdict.** A unit that goes missing or breaks **in the warehouse's custody** is a row in a register of its own:
which product, which batch, at what unit price, and how many of those units may still be claimed back. A lost unit may
turn up, so its whole count is claimable. A broken unit is here and unusable, so nothing of it is.

```mermaid
flowchart LR
  S["opname session"] --> M["a unit missing"]
  S --> B["a unit broken"]
  M -->|"claimable = the units lost"| P["warehouse_stock_problems - lost"]
  B -->|"claimable 0"| P2["warehouse_stock_problems - broken"]
  P --> L["placement ledger and batch ledger"]
  P2 --> L
```

**The spec.**

| | |
| --- | --- |
| `warehouse_stock_problems` | `id` · `warehouse_id` · `team_id` · `product_id` · `transaction_id` · `batch_id` · `problem_type` · `problem_stock_count` · `price_unit` · `claimable_stock_count` · `claimed_stock_count` · `created_at` |
| `problem_type` | `broken` · `lost` |
| a unit missing at the count | a `lost` row; `claimable_stock_count` = the units lost |
| a unit broken at the count | a `broken` row; `claimable_stock_count` = 0 |
| then | the placement ledger and the batch ledger are posted |
| also fixed | `opname_session_snapshots` no longer lists `warehouse_id` twice |

**What it does NOT settle** — [opname Q11](./opname_clarify.md#question): which batch a shortage is taken from when it spans
two · gains and losses of one product on two racks in one session · problems found outside a count · the word the flow
uses for a shortage.

## a-surplus-claims-a-lost-unit-first

> Owner, in [opname.md](./opname.md) §How We Manage Stock Problem In Warehouses *(2026-10-13)*: *"Surplus Found"* → *"find
> that can claimable in `warehouse_stock_problems`"* → if found, *"Increment Claimed"*; if not, *"Get Last Price"* →
> *"New batch"*; then both ledgers. It answers [context Q14b](./context_clarify.md#question) — *a found unit, which batch?* —
> in substance: a found unit answers the loss it came from, not the newest batch.

**The verdict.** A unit a count finds **extra** is first assumed to be one the warehouse lost earlier: it claims an open
`lost` problem, and the money the warehouse paid for that loss comes back. Only when no lost unit is waiting to be claimed
is it treated as new stock, minted as a batch at the product's last price.

```mermaid
flowchart LR
  X["a unit extra at the count"] --> F{"an open lost problem to claim?"}
  F -->|"yes"| C["claimed_stock_count + 1"]
  F -->|"no"| N["last price - mint a new batch"]
  C --> L["placement ledger and batch ledger"]
  N --> L
```

**The spec.**

| | |
| --- | --- |
| a surplus | first looks for a `lost` problem with `claimed_stock_count < claimable_stock_count` |
| one found | `claimed_stock_count` goes up by the units claimed, and both ledgers are posted |
| none found | the product's last price; a new batch is minted at it, and both ledgers are posted |
| a broken problem | never claimed: its `claimable_stock_count` is 0 |

**What it does NOT settle** — [opname Q11](./opname_clarify.md#question): which problem is claimed when several are open,
and into which batch the unit goes back · how a claim is traced to the count that made it · which "last price".

## a-claim-names-its-transaction

> Owner, in [opname.md](./opname.md) §Table That Must have in Stock Opname *(2026-10-13)*: *"5. Table
> `problem_claimed_transactions`"* — `id`, `warehouse_id`, `problem_id`, `transaction_id`, `created_at`. It answers the
> trace half of [opname Q11d](./opname_clarify.md#question) — *a claim leaves no trace* — as recommended, under your own name
> for the table.

**The verdict.** A claim is not only a counter going up. Each one is a row saying **which problem** was claimed and **which
transaction** claimed it, so balance's `found` can name the loss it reverses, and a wrong claim can be traced back to the
count that made it.

```mermaid
flowchart LR
  P["warehouse_stock_problems 41 - lost 2, batch 7, Rp 10.000"] --> C["problem_claimed_transactions - problem 41, transaction 812"]
  T["transaction 812 - November count"] --> C
  C --> F["balance - found, reverses problem 41's lost_good"]
```

**The spec.**

| | |
| --- | --- |
| `problem_claimed_transactions` | `id` · `warehouse_id` · `problem_id` · `transaction_id` · `created_at` |
| one row per | a problem claimed by a transaction |
| beside it | `warehouse_stock_problems.claimed_stock_count`, still incremented by the claim |

**What it does NOT settle** — the rest of [opname Q11d](./opname_clarify.md#question): how many units a claim took · that
two counts at one second cannot claim one unit twice · and your §How We Manage Stock Problem In Warehouses does not yet draw
the row being written.

🔄 *(2026-10-13)* **Drawn**: the claim row is in your flow — [the-problem-flow-opens-at-finalize-and-adjustment](#the-problem-flow-opens-at-finalize-and-adjustment).

## a-shortage-writes-a-row-per-batch

> Owner, in chat *(2026-10-13)*: *"for 11a, its okay"*. It answers [opname Q11a](./opname_clarify.md#question) — *a
> shortage across two batches* — as recommended.

**The verdict.** A rack does not know its batches, so a shortage takes them the way a sale does: **oldest first**. It writes
**one `lost` row per batch it took**, each at that batch's own price, so a unit found later goes back to a real batch at
the price it left at.

```mermaid
flowchart LR
  S["count - 3 Kaos Hitam short"] --> B["batch ledger - oldest first"]
  B --> R1["lost row 41 - 2 units, batch 7, Rp 10.000"]
  B --> R2["lost row 42 - 1 unit, batch 9, Rp 12.000"]
  R1 --> M["the warehouse owes Rp 32.000"]
  R2 --> M
```

**The spec.**

| | |
| --- | --- |
| which batches | the product's batches for that team in the warehouse, oldest first — as every take |
| rows | one `warehouse_stock_problems` row per batch taken |
| each row | `batch_id` · `price_unit` of that batch · `problem_stock_count` = the units taken from it · `claimable_stock_count` = the same, for `lost` |
| the money | the sum of the rows: 2 × Rp 10.000 + 1 × Rp 12.000 = Rp 32.000 |

## a-count-nets-each-product-across-the-session

> Owner, in chat *(2026-10-13)*: *"for 11b, 11c, 11d, 11e, 11f i follow your recomendation"*. It answers
> [opname Q11b](./opname_clarify.md#question) — *a gain and a loss of one product in one count* — and with it
> [opname Q6](./opname_clarify.md#question), *when does a difference cost money*, as recommended.

**The verdict.** A count adds up each product's differences **across all the racks in the session** before anything costs
money. A −1 on one rack and a +1 on another is a move: each rack is corrected, and nobody pays. Only a **net** shortage
writes `lost` rows, and only a **net** surplus claims.

```mermaid
flowchart LR
  A["Rak A - minus 1"] --> N{"net per product"}
  B["Rak B - plus 1"] --> N
  N -->|"0"| M["racks corrected - no problem row, no money"]
  N -->|"net short"| L["lost rows - a-shortage-writes-a-row-per-batch"]
  N -->|"net extra"| C["claims - a-surplus-claims-the-oldest-loss-first"]
```

**The spec.**

| | |
| --- | --- |
| first | sum each product's differences over every rack in the session |
| net 0 | each rack gets its placement row; no batch row, no problem row, no money — as a move |
| net short | `lost` rows for the net, per [a-shortage-writes-a-row-per-batch](#a-shortage-writes-a-row-per-batch) |
| net extra | claims for the net, per [a-surplus-claims-the-oldest-loss-first](#a-surplus-claims-the-oldest-loss-first) |
| racks | every rack still corrected to what was counted |

🔄 *(2026-10-13)* **What is netted** is now *the rest* — sellable against the book less the broken — per [broken-posts-as-written-the-rest-nets](#broken-posts-as-written-the-rest-nets). Broken is posted beside it, never netted.

## a-rack-plan-counts-its-products-everywhere

> Owner, in chat *(2026-10-13)*, the same answer — 11b-i, as recommended. It overtakes the one-rack half of my
> [Q6](./opname_clarify.md#question) recommendation, *"a one-rack plan corrects the racks and leaves the money to a
> whole-product count"*, which would have moved a rack without its batch.

**The verdict.** A product is always counted on **all** its racks at once. *Plan Specific Placement* stays, and widens: every
product on the planned rack brings its other racks into the session. Without that, a count of one rack cannot tell a move
from a loss, and correcting the rack alone would leave the batch ledger counting units the racks do not
([context 14a](./context_clarify.md#question)).

```mermaid
flowchart LR
  P["plan - Rak A"] --> K["Kaos Hitam - also on Rak B and Rak C"]
  P --> G["Gelas Kaca - only on Rak A"]
  K --> S["the session counts Kaos Hitam on Rak A, B and C"]
  G --> S2["the session counts Gelas Kaca on Rak A"]
```

**The spec.**

| | |
| --- | --- |
| the four plans | all racks · a team · a product · a placement — unchanged |
| a placement plan | snapshots and locks each of its products on **every** rack that holds it, not only the planned one |
| the lock | per product on each rack, as [a-count-locks-the-product-on-the-rack](#a-count-locks-the-product-on-the-rack) — now over the wider set |

## a-surplus-claims-the-oldest-loss-first

> Owner, in chat *(2026-10-13)*, the same answer — [opname Q11c](./opname_clarify.md#question), as recommended. It completes
> [a-surplus-claims-a-lost-unit-first](#a-surplus-claims-a-lost-unit-first) and closes what was left of
> [context Q14b](./context_clarify.md#question).

**The verdict.** When several losses are open, a surplus claims the **oldest** first — a loss took the oldest units, so a
find returns them in the same order. The unit goes back **into the claimed row's batch, at its `price_unit`**, so the money
comes back at the price it left at. An emptied batch reopens for it.

```mermaid
flowchart LR
  X["November - 2 extra"] --> O1["row 41 - lost 2, batch 7, Rp 10.000 - oldest"]
  O1 --> B["batch 7 reopens - plus 2 at Rp 10.000"]
  O1 --> F["found - the team pays back Rp 20.000"]
  X -.->|"only once 41 is fully claimed"| O2["row 42 - lost 1, batch 9, Rp 12.000"]
```

**The spec.**

| | |
| --- | --- |
| which rows | `lost` rows of the same warehouse, team and product with `claimed_stock_count < claimable_stock_count` |
| the order | oldest `created_at` first, then lowest id |
| the unit | into the row's `batch_id`, at the row's `price_unit`; a batch at 0 reopens |
| more extra than open | claim every open unit, then mint the rest per [last-price-is-the-teams-newest-batch-here](#last-price-is-the-teams-newest-batch-here) |

## a-claim-records-its-units

> Owner, in chat *(2026-10-13)*, the same answer — what was left of [opname Q11d](./opname_clarify.md#question), as
> recommended. It completes [a-claim-names-its-transaction](#a-claim-names-its-transaction).

**The verdict.** A claim row says **how many units** it took, so a correction gives back the right number. The problem's own
counter is the sum of its claims, and the database refuses a claim past what is claimable — two counts finalizing at the
same second cannot claim one unit twice.

```mermaid
sequenceDiagram
  participant C as count finalizing
  participant P as warehouse_stock_problems 41
  participant T as problem_claimed_transactions
  C->>P: lock row 41
  C->>T: problem 41, transaction 900, 2 units
  C->>P: claimed_stock_count 0 to 2
  Note over P: CHECK claimed_stock_count at most claimable_stock_count
```

**The spec.**

| | |
| --- | --- |
| `problem_claimed_transactions` | 🆕 `claimed_stock_count` — the units this claim took |
| `warehouse_stock_problems.claimed_stock_count` | the sum of its claim rows |
| the guard | `CHECK (claimed_stock_count <= claimable_stock_count)`, and the problem row locked before it is claimed |
| the flow | *Increment Claimed* also writes the claim row — ⚠ your §How We Manage Stock Problem In Warehouses does not draw it yet |

🔄 *(2026-10-13)* **Drawn**: *Increment Claimed and Write `problem_claimed_transactions`* — [the-problem-flow-opens-at-finalize-and-adjustment](#the-problem-flow-opens-at-finalize-and-adjustment).

🔄 *(2026-10-14)* **Written** in your [opname.md](./opname.md): `claimed_stock_count` on `problem_claimed_transactions`.

## an-adjustment-writes-the-same-problem-row

> Owner, in chat *(2026-10-13)*, the same answer — [opname Q11e](./opname_clarify.md#question), as recommended.

**The verdict.** A loss or a breakage that nobody was counting — a carton dropped at 10:00 — is recorded by an
**adjustment** at the shelf, which writes **the same** `warehouse_stock_problems` row a count would. The register has two
doors; the row's transaction type, `adjustment` or `opname`, says which one it came through. A unit found outside a count
is an adjustment that claims, by the same rule as a count.

```mermaid
flowchart LR
  C["a count - opname"] --> R["warehouse_stock_problems"]
  A["an adjustment at the shelf - adjustment"] --> R
  R --> W["witnessed or counted - told apart by the transaction type"]
```

**The spec.**

| | |
| --- | --- |
| who writes the register | a count's finalize, and an adjustment |
| an adjustment's broken or lost | the same row, per [a-shortage-writes-a-row-per-batch](#a-shortage-writes-a-row-per-batch) |
| an adjustment's found | a claim, per [a-surplus-claims-the-oldest-loss-first](#a-surplus-claims-the-oldest-loss-first) |
| a found, by either door | erases a warehouse debt, so it is confirmed by a second person — who confirms is [Q8](./opname_clarify.md#question) |
| the adjustment's screen and rules | yours to write in [adjustment.md](./adjustment_decision.md#adjustment-md-is-retired) |

🔄 *(2026-10-16)* **Amended by [problem-and-found-replace-opname](./transaction_decision.md#problem-and-found-replace-opname)**: both
doors now write `problem` and `found` transactions, so the door is no longer the type — it is whether
[a-session-lists-its-final-transactions](#a-session-lists-its-final-transactions) lists the transaction.

## last-price-is-the-teams-newest-batch-here

> Owner, in chat *(2026-10-13)*, the same answer — [opname Q11f](./opname_clarify.md#question), as recommended. It completes
> the *"Get Last Price"* step of [a-surplus-claims-a-lost-unit-first](#a-surplus-claims-a-lost-unit-first).

**The verdict.** A surplus with no loss to claim is minted at the price of **the team's newest batch of that product in this
warehouse**, even an emptied one — each warehouse has its own freight, so another warehouse's price is not this one's cost.
If the team **never** had the product here, the surplus does not post: somebody has to say whose goods these are.

```mermaid
flowchart LR
  X["2 extra, nothing to claim"] --> Q{"the team ever had it here?"}
  Q -->|"yes"| N["newest batch here - batch 9, Rp 12.000"]
  N --> M["mint batch 15 - 2 at Rp 12.000"]
  Q -->|"no"| H["not posted - held for someone to name the owner"]
```

**The spec.**

| | |
| --- | --- |
| the price | `price_unit` of the newest batch of that product, team and warehouse — emptied batches included |
| none here | the surplus line does not post — who then names the owner, and how, is not settled here |
| the new batch | minted under the count's transaction; no money moves |

🔄 *(2026-10-14)* **Settled**: *none here* is no longer a count's problem — such a unit never enters the session ([a-unit-never-stocked-here-comes-in-by-restock](#a-unit-never-stocked-here-comes-in-by-restock)).

## a-count-is-blind-then-revealed

> Owner, in chat *(2026-10-13)*: *"for 1 c, a . yes blind count and "Staff writing the difference""* — confirmed, asked to
> choose between three readings, as **"Blind, then a reveal"**. It answers [opname Q1](./opname_clarify.md#question) —
> *does staff type what they count, or the difference?* — the count as recommended, and keeps your step *"Staff writing the
> difference"* as a second step, against my rename.

**The verdict.** Staff count **blind**: the screen names the product and the rack and never the system's figure, and they
type what they see. Only after they submit does the system **reveal** what it expected, what was counted and the
difference. Then comes your *"Staff writing the difference"*: for each difference, staff recount or write why, before the
session finalizes. The counter's first number is never one they were shown.

```mermaid
flowchart LR
  L["snapshot and lock"] --> B["staff count blind - Kaos Hitam, Rak A, counted 8"]
  B --> V["revealed - expected 10, counted 8, minus 2"]
  V --> W["Staff writing the difference - recount, or a note why"]
  W --> F["finalize"]
```

**The spec.**

| | |
| --- | --- |
| the count screen | product and rack, an empty quantity; **no** `system_stock_count` |
| stored | `real_stock_count` — what staff typed; the difference is worked out, never typed |
| the reveal | after submit: expected, counted and the difference, per product on each rack |
| *Staff writing the difference* | per difference: a recount, or a note saying why |
| your flow | unchanged — *"Staff writing the difference"* is this step |

**What it does NOT settle:** where the note is kept — the snapshot row has no column for it ([Q10e](./opname_clarify.md#question)) ·
⚠ a recount **after** the reveal is no longer blind, so what keeps it honest is the second person of
[Q8](./opname_clarify.md#question) · what "expected" counts — the sold units still waiting on the rack are
[Q10b](./opname_clarify.md#question) · a tolerance, the rest of [Q7](./opname_clarify.md#question).

🔄 *(2026-10-14)* **Stored** in `recounted_stock_count`, and a recount replaces it — the blind number is not kept ([a-row-keeps-only-its-latest-count](#a-row-keeps-only-its-latest-count)). The count is still made blind.

## a-counter-may-add-a-product-found-here

> Owner, in chat *(2026-10-13)*: *"for 2 1b, follow your recomendation"*. It answers 1b of
> [opname Q1](./opname_clarify.md#question) — *a product the system does not expect on that rack* — as recommended.

**The verdict.** The count lists the products the system expects on the rack — names only — and the counter can **add a
product found here** that is not on the list. A mis-shelved product is then counted where it really is, and
[a-rack-plan-counts-its-products-everywhere](#a-rack-plan-counts-its-products-everywhere) brings in its other racks, so
the netting sees the move instead of a surplus here and a shortage there.

```mermaid
flowchart LR
  R["count Rak A"] --> X["+ Add a product found here - Kaos Putih, 3"]
  X --> E["Kaos Putih joins the session - with its other racks"]
  E --> N["Rak A plus 3, Rak C minus 3 - netted, a move"]
```

**The spec.**

| | |
| --- | --- |
| the list | the products the system expects on the rack, without quantities |
| *Add a product found here* | any product of the warehouse's teams; it joins the session with a `system_stock_count` of 0 on this rack |
| then | its other racks join the session, and are counted before it finalizes |

🔄 *(2026-10-14)* **Except** a product its team never had in this warehouse: it is taken out, not added ([a-unit-never-stocked-here-comes-in-by-restock](#a-unit-never-stocked-here-comes-in-by-restock)).

## a-count-has-no-tolerance

> Owner, in chat *(2026-10-13)*: *"for q7, q10e follow your recomendation"*. It answers what was left of
> [opname Q7](./opname_clarify.md#question) — *is there a tolerance?* — as recommended. The recount half was already
> answered by [a-count-is-blind-then-revealed](#a-count-is-blind-then-revealed).

**The verdict.** There is **no tolerance**. A count of 400 units that is 1 short writes a `lost` row and a debt, the same as
one that is 40 short. Small counting noise is stopped by the recount at the reveal and by the second person, not by a
threshold below which a loss quietly disappears.

```mermaid
flowchart LR
  D["a difference - any size"] --> W["Staff writing the difference - recount or a note"]
  W --> C["a second person confirms"]
  C --> P["posted - a lost row, or a claim"]
  D -.->|"never"| T["below a tolerance - dropped"]
```

**The spec.**

| | |
| --- | --- |
| tolerance | none — every net difference posts |
| what stops noise | the recount after the reveal, and the second person ([Q8](./opname_clarify.md#question)) |

## a-snapshot-row-keeps-its-note-and-recount

> Owner, in chat *(2026-10-13)*, the same answer — 10e of [opname Q10](./opname_clarify.md#question), as recommended.

**The verdict.** *Staff writing the difference* writes onto the snapshot row: a **note** saying why a difference stands, and
the **recount**, when there was one, beside the first count. The first blind number is never overwritten, so a reader can
always see what was counted before anyone knew what was expected.

```mermaid
flowchart LR
  B["real_stock_count 8 - the blind count"] --> V["revealed - expected 10, minus 2"]
  V --> R["recounted_stock_count 9 - after the reveal"]
  V --> N["note - one torn, set aside"]
  R --> P["the difference that posts - minus 1"]
```

**The spec.**

| | |
| --- | --- |
| `opname_session_snapshots.note` | 🆕 optional — why the difference stands |
| `opname_session_snapshots.recounted_stock_count` | 🆕 optional — the second count, set only when staff recount; named beside your `real_stock_count` (the `recounted` of the clarify) |
| `real_stock_count` | the blind count, never overwritten |
| the difference that posts | from `recounted_stock_count` when there is one, else from `real_stock_count` |

🔄 *(2026-10-14)* **Its `note` is dropped** — the reason lives on the draft ([a-difference-needs-its-reason-on-the-draft](#a-difference-needs-its-reason-on-the-draft)). The recount, and the blind count never overwritten, stand.

🔄 *(2026-10-14)* **Reversed in both halves**: its `note` is dropped ([a-difference-needs-its-reason-on-the-draft](#a-difference-needs-its-reason-on-the-draft)), and the blind count **is** overwritten by the recount ([a-row-keeps-only-its-latest-count](#a-row-keeps-only-its-latest-count)). Read it as history.

## the-lock-is-the-open-snapshot-row

> Owner, in chat *(2026-10-13)*: *"for 1 yes"* — to *"the lock is the session's open snapshot row, released by finalize or
> cancel, with `placements.locked` dropped"*. It answers [opname Q3](./opname_clarify.md#question) — *what holds the lock,
> and what releases it?* — as recommended, and decides the
> [Contradiction](./opname_clarify.md#the-lock-is-drawn-on-the-product-and-stored-on-the-rack) between the flow and
> `placements.locked`.

**The verdict.** A count's lock is not a flag somebody sets and must remember to clear. It **is** the counting session's
snapshot row for that product on that rack: while the row is open, the product on that rack is locked. The session
releases every row it holds when it **finalizes or is cancelled**, and the database refuses a second open count over the
same product on the same rack. `placements.locked` goes — one lock, in one place.

```mermaid
stateDiagram-v2
  [*] --> counting: snapshot - each product on each rack, locked
  counting --> finalized: post the ledgers, release
  counting --> cancelled: post nothing, release
  finalized --> [*]
  cancelled --> [*]
```

**The spec.**

| | |
| --- | --- |
| `opname_sessions.status` | 🆕 `counting` · `finalized` · `cancelled` |
| `opname_session_snapshots.released_at` | 🆕 empty while the session counts; set on all its rows at finalize or cancel |
| one count at a time | a unique index on `opname_session_snapshots (product_id, placement_id)` **where `released_at` is null** |
| a second session over a held product on a rack | refused, naming the session that holds it |
| finalize | posts the ledgers and sets `released_at`, in one database transaction |
| cancel | sets `released_at`, posts nothing; the counted rows stay for the record |
| rows added mid-count | a rack plan's other racks ([a-rack-plan-counts-its-products-everywhere](#a-rack-plan-counts-its-products-everywhere)) and *Add a product found here* ([a-counter-may-add-a-product-found-here](#a-counter-may-add-a-product-found-here)) lock the same way, and are refused the same way |
| `placements.locked` | **dropped** — ⚠ it is in your [placement.md](./placement.md), yours to remove |

**What it does NOT settle:** what the lock blocks — receipts, moves, an order's take ([Q4](./opname_clarify.md#question)) ·
the snapshot row naming its session, which this decision needs — `opname_session_id`, [Q10a](./opname_clarify.md#question).

🔄 *(2026-10-13)* **Your names, in [opname.md](./opname.md)**: `status` is `active` · `finish` · `cancel` — read them for my
`counting` · `finalized` · `cancelled` above.

## an-abandoned-count-waits-for-the-admin

> Owner, in chat *(2026-10-13)*: *"for 2 yes"* — to *"no automatic release; the admin cancels"*. It answers 3b of
> [opname Q3](./opname_clarify.md#question), as recommended.

**The verdict.** A count left open — started on Friday at 17:00 and never finished — is **never released on its own**. A
count's result is money, so it is never thrown away silently. Whatever it blocks says which count holds it, who started
it and when, so somebody knows whom to ask; the warehouse admin cancels it.

```mermaid
flowchart LR
  S["session 12 - Ani, Fri 17:00 - still counting"] --> B["Monday - a put-away on Kaos Hitam, Rak A, refused"]
  B --> M["the message - counted by session 12, started by Ani, Fri 17:00"]
  M --> C["the warehouse admin cancels session 12 - released"]
  S -.->|"never"| X["auto-cancel after N hours"]
```

**The spec.**

| | |
| --- | --- |
| automatic release | none |
| a blocked action | names the session, who started it and when |
| who cancels | the warehouse admin — whoever may open a session ([an-opname-is-a-locked-session](#an-opname-is-a-locked-session)) |

✅ Built 2026-11-19 — a blocked action names the PERSON who started the count, not a user id (backlog #90): *count #12, started by Ani at 2026-11-13 17:00 WIB* — a refused move, sample, adjustment, put-away, return, take, cancel, rack delete and second count alike. The name is read after the refusal through the user read the restock export names people with; when it cannot be read the refusal names the user id as before. The when keeps its format (date, time, WIB). Test `count_lock_names_test.go` (inventory rpc.md, *The lock*).

## superseded-a-lock-stops-units-moving-not-sales

> ⛔ **SUPERSEDED in its sales half (2026-11-03)** by [a-lock-stops-sales-and-cancels-too](#a-lock-stops-sales-and-cancels-too): an order's take and its
> cancel are refused on a counted rack too, so the book stands still for the count. Put-away, move, sample and adjustment
> stay refused, carried there. Kept below as it was decided.

> Owner, in chat *(2026-10-13)*: *"for q4 follow your recomendation"*. It answers [opname Q4](./opname_clarify.md#question) —
> *what does a lock block?* — as recommended.

**The verdict.** While a product on a rack is being counted, **nothing may move its units** there: no put-away, no move, no
sample, no adjustment. **A sale is never refused** for it: an order's take prefers the product's unlocked racks, and uses a
locked one only when nothing else holds the product. What waits is the **picker**: a pick-list line on a locked rack is
held until the count releases, so the shelf does not change under the counter's eyes.

```mermaid
flowchart TB
  L["Kaos Hitam on Rak A - being counted"] --> P["put-away, move, sample, adjustment - refused"]
  L --> O["an order - taken, unlocked racks first"]
  O -->|"only Rak A holds it"| H["pick-list line held - waiting, Rak A is being counted"]
  H -->|"the count releases"| K["picked"]
```

**The spec.**

| act on a locked product on a rack | |
| --- | --- |
| put-away from a restock or transfer accept | refused for that rack — the accept offers another rack or *Area Terima* |
| a move onto or off it | refused — the Move dialog already locks a counted product at 0 |
| a sample from it | refused — the Sample dialog already does |
| an adjustment | refused — a breakage seen during the count goes in its note ([a-snapshot-row-keeps-its-note-and-recount](#a-snapshot-row-keeps-its-note-and-recount)) |
| an order's take | **allowed**. The racks it takes from: unlocked first, fewest first among them; locked racks only for what the unlocked cannot fill |
| the pick-list line on a locked rack | held until the session releases, with *"waiting — Rak A is being counted"* |
| why the picker waits | the snapshot counted the sold unit as still on the rack (`waiting_count`); lifted mid-count, it reads as a false shortage — and a shortage is a debt |

**What it amends:** [an-order-takes-from-the-lowest-shelf-first](./context_decision.md#an-order-takes-from-the-lowest-shelf-first)
and [an-order-line-may-be-taken-from-several-racks](./placement_decision.md#an-order-line-may-be-taken-from-several-racks) —
fewest first still holds, **among the unlocked racks**; locked racks come last.

**What it does NOT settle:** units already in a basket when the lock starts ([Q5](./opname_clarify.md#question)) · how the
snapshot counts sold units still on the rack ([Q10b](./opname_clarify.md#question)).

🔄 *(2026-10-13)* **Corrected by [a-count-is-of-sellable-units](#a-count-is-of-sellable-units)**: a breakage seen during the count
goes in `broken_stock_count`, not in a note — a note writes no `broken` row.

## a-count-starts-when-order-processing-is-done

> Owner, in chat *(2026-10-13)*: *"for Opname Q5, its overkill, at the warehouse usually admin warehouse prevent staff
> opname if still processing order, the staff still busy for porcessing order too"*. It answers
> [opname Q5](./opname_clarify.md#question) — *units already in a basket when the lock starts* — **against my
> recommendation**, which was for the lock to wait, on screen, until no printed line in the scope was left unscanned.

**The verdict.** There is **no system rule** for it. In the warehouse, the admin does not start a count while orders are
still being processed — the staff are busy packing them anyway. So when a count starts, no unit is sitting in a basket.
If one ever does, the count's own steps catch it: the reveal shows the −1, and *Staff writing the difference* recounts
or notes *"order 9001 in a basket"*, before a second person confirms.

```mermaid
flowchart LR
  P["orders being processed"] -->|"the admin waits"| S["the admin starts the count"]
  S --> C["blind count"]
  C --> V["reveal - a stray basket shows as minus 1"]
  V --> W["Staff writing the difference - recount or a note"]
```

**The spec.**

| | |
| --- | --- |
| a system check before the lock | **none** |
| when a count starts | the warehouse admin's call — after order processing, as the warehouse already works |
| a unit in a basket anyway | a difference like any other: caught at the reveal by [a-count-is-blind-then-revealed](#a-count-is-blind-then-revealed), and confirmed or corrected before it posts |
| withdrawn | my *"the lock waits until no receipt in the scope is printed and unscanned"* |

## a-money-difference-needs-a-second-person

> Owner, in chat *(2026-10-13)*: *"for q8 i follow your recomendation"*. It answers 8a of
> [opname Q8](./opname_clarify.md#question) — *which differences need a second person?* — as recommended.

**The verdict.** Any difference that **moves money** waits for a second person before it posts: a shortage and a breakage,
which the warehouse owes, and a **find**, which pays the warehouse back. A false find erases a warehouse debt, so it is the
one most worth a second look. A count where nothing moves money finalizes at once.

```mermaid
flowchart LR
  F["the session's net differences"] --> Q{"any line moving money - lost, broken or found"}
  Q -->|"yes"| C["a second person confirms or sends it back"]
  Q -->|"no - all match, or only a minted surplus"| P["finalizes at once"]
  C -->|"confirmed"| P2["posted"]
  C -->|"sent back"| R["recount - the session stays counting"]
```

**The spec.**

| | |
| --- | --- |
| needs a second person | a session with any net `lost`, `broken` or `found` line |
| finalizes at once | a session where every product matches, or whose only differences mint a surplus — no money moves |
| sent back | the session stays `counting`; staff recount, and the reveal shows the new figures |

🔄 *(2026-11-03)* ***At once* means no approval step, not by a counter** — the finalize is still pressed by a non-counter Owner or
Admin ([a-quiet-count-is-finalized-by-a-non-counter](#a-quiet-count-is-finalized-by-a-non-counter)).

## nobody-finalizes-their-own-count

> Owner, in chat *(2026-10-13)*, the same answer — 8b and 8c of [opname Q8](./opname_clarify.md#question), as recommended.

**The verdict.** Warehouse **staff or a manager count**; the warehouse team's **Owner or Admin finalizes**. And whoever
finalizes may **never** be one of the session's counters — checked against the **person**, not the role, because one person
can hold two roles and a role check would let them confirm their own arithmetic.

```mermaid
flowchart LR
  A["Ani - counts Rak A, 2 short"] --> S["session 12"]
  S --> X{"who finalizes"}
  X -->|"Ani - also the warehouse Admin"| N["refused - her own count"]
  X -->|"Budi - the Owner, counted nothing"| Y["confirms or sends back"]
```

**The spec.**

| | |
| --- | --- |
| who counts | a member of the warehouse team — staff or a manager |
| who finalizes | the warehouse team's Owner or Admin |
| the check | the finalizer is not the `counted_by_id` of any of the session's snapshot rows — ⚠ that column is [Q10c](./opname_clarify.md#question), which this decision needs |
| recorded | `opname_sessions.finalized_by_id`, `finalized_at` |

🔄 *(2026-10-14)* **Written** in your [opname.md](./opname.md): `finalized_by_id` · `finalized_at` on `opname_sessions`.

## root-finalizes-only-as-an-override

> Owner, in chat *(2026-10-13)*, the same answer — 8d of [opname Q8](./opname_clarify.md#question), as recommended.

**The verdict.** Root and the root team's Administrator, who act in every team, **may** finalize a warehouse's count — and
the session records that it was an **override**, so it reads differently from the warehouse confirming its own debt. Even
then, never their own count.

```mermaid
flowchart LR
  R["Root - not a counter in session 12"] --> F["finalizes"]
  F --> O["session 12 - finalized as an override"]
  R2["Root - counted Rak B in session 12"] -.->|"refused"| F
```

**The spec.**

| | |
| --- | --- |
| who | Root, and the Administrator of the root team |
| recorded | `opname_sessions.finalized_as_override` — 🆕 true when the finalizer is not the warehouse team's Owner or Admin |
| still refused | their own count, per [nobody-finalizes-their-own-count](#nobody-finalizes-their-own-count) |

🔄 *(2026-10-14)* **Its record is reversed**: there is no `finalized_as_override` — a finalize by Root reads like any other ([finalizing-is-the-agreement](#finalizing-is-the-agreement)). Root and the root Administrator may still finalize, never their own count.

## a-team-asks-for-a-count-outside-the-system

> Owner, in chat *(2026-10-13)*: *"for q9, yes but outside system, selling just simple contact warehouse is enough"*. It
> answers [opname Q9](./opname_clarify.md#question) — *may a selling team ask for a count of its goods?* — yes as
> recommended, **but not as a feature**: my *a request the warehouse turns into a session within a stated time* is
> withdrawn.

**The verdict.** A selling team that doubts its numbers **asks the warehouse directly** — a message or a call. The system has
no request screen and no deadline. The warehouse admin decides whether and when to count, and opens a session scoped to
that team — a plan that already exists. The warehouse keeps the trigger, since it bears what the count finds.

```mermaid
flowchart LR
  T["Melati - Kaos Hitam looks wrong"] -->|"a message or a call - outside the system"| A["the warehouse admin"]
  A -->|"decides when"| S["opens a session - plan by team"]
  S --> C["counted as any other session"]
```

**The spec.**

| | |
| --- | --- |
| the request | outside the system — no screen, no table, no deadline |
| who opens the count | the warehouse admin, as for every session ([an-opname-is-a-locked-session](#an-opname-is-a-locked-session)) |
| the plan | *Plan Specific Team*, already in the flow |

## a-snapshot-row-names-its-session

> Owner, in [opname.md](./opname.md) §Table That Must have in Stock Opname *(2026-10-13)*: `opname_session_id` added to
> `opname_session_snapshots`. It answers 10a of [opname Q10](./opname_clarify.md#question) — *the row names no session* —
> as recommended.

**The verdict.** Every counted row says **which session** it belongs to. A session's finalize, its cancel, its reveal and its
second-person check all act on *"the rows of session 15"* — never on whatever rows happen to exist for a product on a rack,
which is how Monday's −2 would have been posted again on Thursday.

```mermaid
flowchart LR
  S12["session 12 - Monday"] --> R1["Kaos Hitam, Rak A - minus 2"]
  S15["session 15 - Thursday"] --> R2["Kaos Hitam, Rak A - 0"]
  F["finalize session 15"] -->|"only its own rows"| R2
```

**The spec.**

| | |
| --- | --- |
| `opname_session_snapshots.opname_session_id` | 🆕 required — the session the row belongs to |
| what reads it | finalize and cancel ([the-lock-is-the-open-snapshot-row](#the-lock-is-the-open-snapshot-row)) · the reveal ([a-count-is-blind-then-revealed](#a-count-is-blind-then-revealed)) · the counter check ([nobody-finalizes-their-own-count](#nobody-finalizes-their-own-count)) |

## session-placements-is-dropped

> Owner, in chat and in [opname.md](./opname.md) *(2026-10-13)*: *"table `session_placements` its look useless right ?"* —
> then *"yes i dropped that"*. It answers 10d of [opname Q10](./opname_clarify.md#question), as recommended.

**The verdict.** There is no separate list of a session's racks. The snapshot rows already name every rack a session
covers, and two lists of the same racks drift apart the first time one is written and the other is not.

```mermaid
flowchart LR
  S["session 15"] --> R["its snapshot rows - each names its rack"]
  X["session_placements"] -.->|"dropped"| S
```

**The spec.**

| | |
| --- | --- |
| `session_placements` | removed |
| a session's racks | the `placement_id`s of its snapshot rows |
| an empty rack counted empty | leaves no row; a rack plan's own scope names the rack it planned |

🔄 *(2026-10-14)* *"A rack plan's own scope"* is now `plan` ([a-session-records-its-plan](#a-session-records-its-plan)); **which** rack it planned waits on [Q17](./opname_clarify.md#question).

🔄 *(2026-10-14)* **Settled** by [the-plan-target-is-only-a-filter](#the-plan-target-is-only-a-filter): a rack plan does not keep its rack, so an empty rack counted empty leaves no trace.

🔄 *(2026-10-14)* **An `all` session's racks** are every rack of the warehouse, not only its rows' — [an-all-count-visits-every-rack](#an-all-count-visits-every-rack). Other plans: still its rows'.

## superseded-a-snapshot-row-names-its-transaction

> ⛔ **SUPERSEDED (2026-10-16)** by [a-session-lists-its-final-transactions](#a-session-lists-its-final-transactions): the
> session lists its transactions in a table of its own, and the snapshot rows lose `transaction_id`. A finalize now writes up
> to three transactions per team ([problem-and-found-replace-opname](./transaction_decision.md#problem-and-found-replace-opname)),
> so one row no longer maps to one transaction. Kept below as it was decided.

> Owner, in chat and in [opname.md](./opname.md) *(2026-10-13)*: *"for 10a-i, yes i write it"* — `transaction_id` on
> `opname_session_snapshots`. It answers 10a-i of [opname Q10](./opname_clarify.md#question), as recommended.

**The verdict.** At finalize, every counted row records **the transaction it was posted in**. A transaction belongs to one
owning team, so a count over five teams posts five; the session finds its rows, and through them every transaction it
wrote, with no table in between.

```mermaid
flowchart LR
  S["session 15"] --> R1["Melati, Kaos Hitam, Rak A"]
  S --> R2["Sinar, Gelas Kaca, Rak A"]
  R1 -->|"transaction_id"| T1["901 - opname, Melati"]
  R2 -->|"transaction_id"| T2["902 - opname, Sinar"]
```

**The spec.**

| | |
| --- | --- |
| `opname_session_snapshots.transaction_id` | 🆕 set at finalize; empty while counting, and on a cancelled session |
| per team | one `opname` transaction per owning team in the session |

## a-snapshot-row-names-its-counter

> Owner, in chat and in [opname.md](./opname.md) *(2026-10-13)*: *"for 10c i add in `opname_session_snapshots`"* —
> `counted_by_id`. It answers 10c of [opname Q10](./opname_clarify.md#question), as recommended, and gives
> [nobody-finalizes-their-own-count](#nobody-finalizes-their-own-count) the column it checks.

**The verdict.** Every counted row says **who counted it**, so the finalizer can be checked against every counter in the
session.

```mermaid
flowchart LR
  R["snapshot rows of session 12 - counted_by Ani, Dodi"] --> X{"finalizer"}
  X -->|"Ani"| N["refused"]
  X -->|"Budi"| Y["allowed"]
```

**The spec.**

| | |
| --- | --- |
| `opname_session_snapshots.counted_by_id` | 🆕 the person who entered the count |
| the check | the finalizer is none of the session's `counted_by_id` |

## expected-is-the-book-figure

> Owner, in chat *(2026-10-13)*: *"for 10b, its rarely happen dont overthinking"*. It answers 10b of
> [opname Q10](./opname_clarify.md#question) — *does "expected" include units sold but still on the rack?* — **against my
> recommendation** of a `waiting_count` captured at the snapshot.

**The verdict.** "Expected" is the **book figure** at the snapshot, `system_stock_count`, and nothing more. A sold unit still
waiting on the rack is rare once counts start after order processing
([a-count-starts-when-order-processing-is-done](#a-count-starts-when-order-processing-is-done)); when one does, it shows at
the reveal as a +1 and is handled there, like a stray basket.

```mermaid
flowchart LR
  B["snapshot - book 10"] --> C["counted 11 - one sold, not yet picked"]
  C --> V["reveal - plus 1"]
  V --> W["Staff writing the difference - a note, or recount after the pick"]
  W --> P["a second person confirms"]
```

**The spec.**

| | |
| --- | --- |
| expected | `system_stock_count` — the book at the snapshot |
| `waiting_count` | not added |
| a waiting unit counted | a +1 at the reveal, handled there ([a-count-is-blind-then-revealed](#a-count-is-blind-then-revealed)) and by the second person ([a-money-difference-needs-a-second-person](#a-money-difference-needs-a-second-person)) |
| withdrawn | my `waiting_count` |

🔄 **What it touches.** [superseded-a-lock-stops-units-moving-not-sales](#superseded-a-lock-stops-units-moving-not-sales) gave `waiting_count` as
its reason for holding a pick on a locked rack. The rule still holds for a different reason: an order **after** the
snapshot lowers the book, but the snapshot already counted the unit — lifted mid-count, it reads as −1. Held, the count
matches.

## a-count-is-of-sellable-units

> Owner, in chat *(2026-10-13)*: *"if system 10, 1 lost and 1 broken, staff will be educated that counted as 8, so 1 broken
> and 1 lost"* — then *"8 is counted only sellable stock"*. It answers the critique *a count cannot record broken* —
> **against my recommendation**, which counted every unit and asked *"of which broken"* at the count.

**The verdict.** Staff count **sellable units only**; a torn shirt comes off the rack and is not counted. The blind count
stays one number. The shortage it reveals is then **split** at *Staff writing the difference*: so many broken, and the rest
lost. A broken unit can only explain a sellable unit that is missing, so the broken part is never more than the shortage.

```mermaid
flowchart LR
  C["count - sellable only - 8"] --> V["reveal - expected 10, minus 2"]
  V --> W["Staff writing the difference - of the 2, broken 1"]
  W --> B["broken row - 1, claimable 0"]
  W --> L["lost row - 1, claimable 1"]
```

**The spec.**

| | |
| --- | --- |
| the count | sellable units only; broken ones are set aside, off the rack |
| `opname_session_snapshots.broken_stock_count` | 🆕 of this row's shortage, how many are broken — entered at *Staff writing the difference* |
| the rule | `broken_stock_count` ≤ the shortage; the rest of the shortage is `lost` |
| no shortage | nothing broken to record — a torn unit the book never held was never stock |
| rows written | `broken` (claimable 0) and `lost` (claimable), oldest batch first, per [a-shortage-writes-a-row-per-batch](#a-shortage-writes-a-row-per-batch) |
| money | the warehouse owes for both — `broken_good` and `lost_good` |

🔄 **What it corrects.** [superseded-a-lock-stops-units-moving-not-sales](#superseded-a-lock-stops-units-moving-not-sales) said *"a breakage seen
during the count goes in its note"*. A note writes no `broken` row, so the warehouse would never pay and the unit would stay
in stock. It goes in `broken_stock_count`.

**What it does NOT settle:** what happens to the torn shirt once it is off the rack, and whose it is after the warehouse pays
for it — [context Q6](./context_clarify.md#question).

🔄 *(2026-10-13)* **Storage moved by your edit**: the broken and lost split lives in `opname_problems_draft`, not in a
`broken_stock_count` on the snapshot row ([the-difference-is-a-draft-until-finalize](#the-difference-is-a-draft-until-finalize)). The rule stands.

🔄 *(2026-10-13)* **Settled**: the torn shirt off the rack is thrown away ([a-broken-unit-is-thrown-away](./context_decision.md#a-broken-unit-is-thrown-away)).

🔄 *(2026-10-13)* **Cap dropped** by [broken-posts-as-written-the-rest-nets](#broken-posts-as-written-the-rest-nets): *broken ≤ the shortage* and *no shortage — nothing broken to record* no longer hold. A thrown-away unit is always posted; what it leaves unexplained is netted.

## one-active-count-per-warehouse

> Owner, in [opname.md](./opname.md) §General *(2026-10-13)*: *"Every Warehouse only can have 1 active opname session."*

**The verdict.** A warehouse runs **one count at a time**. A second session cannot be opened while one is `active`, so two
counts never overlap — on a product, a rack or anything else. It is simpler than one open count per product per rack, which
[the-lock-is-the-open-snapshot-row](#the-lock-is-the-open-snapshot-row) enforced.

```mermaid
flowchart LR
  A["session 12 - active"] --> X{"open another in this warehouse?"}
  X -->|"while 12 is active"| N["refused - session 12 is active"]
  X -->|"12 finished or cancelled"| Y["opened"]
```

**The spec.**

| | |
| --- | --- |
| the rule | at most one `opname_sessions` row per `warehouse_id` with `status = active` — a partial unique index |
| what it replaces | the per-product-per-rack index of [the-lock-is-the-open-snapshot-row](#the-lock-is-the-open-snapshot-row); the lock itself — the open snapshot row — is unchanged |
| an abandoned count | now blocks **every** count in the warehouse until the admin cancels it ([an-abandoned-count-waits-for-the-admin](#an-abandoned-count-waits-for-the-admin)) |
| a team's request | waits for the active session to end ([a-team-asks-for-a-count-outside-the-system](#a-team-asks-for-a-count-outside-the-system)) |

## a-snapshot-row-is-created-then-counted

> Owner, in [opname.md](./opname.md) *(2026-10-13)*: `opname_session_snapshots.status` — `created`, `counted` — and §How Staff
> Work On Session: *"Staff Start Counting"* → *"Staff mark counted snapshot"* → *"create draft change"* → *"admin see
> updated"*, while the admin *"watch page and refresh opname session detail periodically"*. It answers most of
> [opname Q12](./opname_clarify.md#question) — *a count waiting for its second person has no state* — per row, not per
> session.

**The verdict.** Each product on a rack is counted on its own: staff count it and **mark it counted**, its difference is
written as a draft, and the admin — watching the session page — sees each row arrive. A session is ready to finalize when
every row is counted. The second person is the admin watching, and what they see is per row.

```mermaid
stateDiagram-v2
  [*] --> created: snapshot
  created --> counted: staff mark counted - draft written
  counted --> [*]: finalize
```

**The spec.**

| | |
| --- | --- |
| `opname_session_snapshots.status` | 🆕 `created` · `counted` |
| marking counted | by the staff who counted it; writes the row's draft change ([the-difference-is-a-draft-until-finalize](#the-difference-is-a-draft-until-finalize)) |
| the admin's page | the session's rows, their status and their drafts, refreshed as they change |
| finalize | when every row of the session is `counted` |

**What it does NOT settle** — the rest of [Q12](./opname_clarify.md#question): whether a counted row can still be changed by
its counter, and how the admin sends one row back.

🔄 *(2026-10-14)* **The order is redrawn**: drafts are written **before** the row is marked counted, which closes them — [a-row-is-marked-counted-after-its-drafts](#a-row-is-marked-counted-after-its-drafts).

## the-difference-is-a-draft-until-finalize

> Owner, in [opname.md](./opname.md) §Table That Must have in Stock Opname *(2026-10-13)*: table `opname_problems_draft` —
> `id`, `warehouse_id`, `team_id`, `product_id`, `note`, `problem_type` (`broken`, `lost`), `problem_stock_count`,
> `created_at` — written at *"create draft change"*. It gives
> [a-count-is-of-sellable-units](#a-count-is-of-sellable-units) its storage — the broken and lost split lives in drafts,
> **not** in a `broken_stock_count` on the snapshot row — and answers the shortage half of [Q14](./opname_clarify.md#question),
> where a count's reason is kept.

**The verdict.** What a count finds is a **draft** until the session finalizes: so many broken and so many lost of a
product, each with a note. The admin sees the drafts as they are written; finalize turns them into
`warehouse_stock_problems` rows — one per batch, at its price — and posts the ledgers.

```mermaid
flowchart LR
  C["Kaos Hitam - counted 8, expected 10"] --> D1["draft - broken 1, note torn"]
  C --> D2["draft - lost 1"]
  D1 -->|"finalize"| P1["warehouse_stock_problems - broken, per batch"]
  D2 -->|"finalize"| P2["warehouse_stock_problems - lost, per batch"]
```

**The spec.**

| | |
| --- | --- |
| `opname_problems_draft` | `id` · `warehouse_id` · `team_id` · `product_id` · `note` · `problem_type` (`broken` · `lost`) · `problem_stock_count` · `created_at` |
| written | when a row is marked counted — the shortage split into broken and lost, with a note |
| at finalize | each draft becomes `warehouse_stock_problems` rows per [a-shortage-writes-a-row-per-batch](#a-shortage-writes-a-row-per-batch) |
| replaces | the `broken_stock_count` column of [a-count-is-of-sellable-units](#a-count-is-of-sellable-units) — the rule there stands |

**What it does NOT settle** — [opname Q16](./opname_clarify.md#question): the draft names no session and no rack, so drafts
of two sessions, or of one product's three racks, cannot be told apart, and a product cannot be netted across its racks
before its drafts are written.

🔄 *(2026-10-13)* **Renamed in your opname.md**: the table is `opname_problems_drafts`.

🔄 *(2026-10-13)* **At finalize** a `broken` draft is posted as written, and a `lost` draft is a note: lost is the netted rest — [broken-posts-as-written-the-rest-nets](#broken-posts-as-written-the-rest-nets).

🔄 *(2026-10-14)* **Who writes it**: a short rack's `lost` draft is the system's, its `broken` drafts are staff's — [a-short-rack-gets-a-lost-draft-from-the-system](#a-short-rack-gets-a-lost-draft-from-the-system).

## a-draft-names-its-session-and-rack

> Owner, in chat and in [opname.md](./opname.md) *(2026-10-13)*: *"for q16 i added, check again"* — `placement_id` and
> `opname_session_id` on `opname_problems_draft`. It answers 16a of [opname Q16](./opname_clarify.md#question) — *which
> session?* — as recommended, and makes the draft **per rack**, where I had recommended one draft set per product.

**The verdict.** A draft is what staff saw **on one rack, in one session**: *"Rak A — 1 torn, 1 gone"*. Last week's
cancelled session can no longer be read into this week's finalize, and the rack a breakage was seen on is kept.

```mermaid
flowchart LR
  S["session 15"] --> A["draft - Kaos Hitam, Rak A - broken 1"]
  S --> B["draft - Kaos Hitam, Rak C - lost 1"]
  X["session 12 - cancelled"] -.->|"never read by 15"| A
```

**The spec.**

| | |
| --- | --- |
| `opname_problems_draft.opname_session_id` | 🆕 required — the session the draft belongs to |
| `opname_problems_draft.placement_id` | 🆕 required — the rack the difference was seen on |
| the grain | one product on one rack, in one session — the same grain as its snapshot row |

**What it does NOT settle** — the rest of [Q16](./opname_clarify.md#question): per-rack drafts must still be netted across
the product's racks before anything posts.

## broken-takes-its-batch-before-lost

> Owner, in chat *(2026-10-13)*: *"for a,b i follow your recomendatio"* — a: at finalize, which batch goes to the broken
> units and which to the lost ones. As recommended.

**The verdict.** When a product is short and the shortage is split, the batch ledger takes the **broken** units first and
the **lost** units after them, both oldest batch first. Any fixed order would do; this one follows the split itself. It
matters later, because a lost row stays claimable at **its** batch's price.

```mermaid
flowchart LR
  S["Kaos Hitam - short 2 - broken 1, lost 1"] --> B1["broken 1 - batch 7, Rp 10.000 - oldest"]
  B1 --> L1["lost 1 - batch 9, Rp 12.000 - next"]
```

**The spec.**

| | |
| --- | --- |
| the order | broken, then lost; within each, oldest batch first |
| rows | one `warehouse_stock_problems` row per type per batch ([a-shortage-writes-a-row-per-batch](#a-shortage-writes-a-row-per-batch)) |

## a-problem-note-names-its-racks

> Owner, in chat *(2026-10-13)*, the same answer — b: a product short on two racks has two drafts, and the problem row is
> per batch, not per rack. As recommended.

**The verdict.** A problem row's note carries **each** of the product's draft notes, prefixed with the rack it was written
on, so nothing a counter wrote is lost in the conversion.

```mermaid
flowchart LR
  A["draft - Rak A - torn"] --> P["problem note - Rak A: torn · Rak C: gone"]
  C["draft - Rak C - gone"] --> P
```

**The spec.**

| | |
| --- | --- |
| `warehouse_stock_problems.note` | the product's draft notes for that type, each as *"<rack code>: <note>"*, joined by *" · "* |
| an adjustment | its own note, as written |

## a-problem-row-names-its-rack

> Owner, in chat and in [opname.md](./opname.md) *(2026-10-13)*: *"for c yes i add placement id"* — `placement_id` on
> `warehouse_stock_problems`. It answers [opname Q15](./opname_clarify.md#question) — *a loss does not say which rack* — and c
> of the conversion, as recommended.

**The verdict.** A problem row says **which rack** it happened on whenever that is known, so *"Rak C keeps losing goods"*
can be asked. An adjustment always knows its rack. A count knows it when the row's units all came from one rack's draft;
when a product's shortage was netted across several racks, it is left empty.

```mermaid
flowchart LR
  A["adjustment on Rak C"] --> P1["problem - placement Rak C"]
  O["count - all from Rak A's draft"] --> P2["problem - placement Rak A"]
  M["count - netted over Rak A and Rak C"] --> P3["problem - placement empty"]
```

**The spec.**

| | |
| --- | --- |
| `warehouse_stock_problems.placement_id` | 🆕 optional |
| set by an adjustment | always — the rack it was recorded on |
| set by a count | when every unit of the row came from one rack's draft |
| empty | when the row's units were netted across racks |

🔄 *(2026-10-13)* A `lost` row's units come from the netted rest, not from a draft ([broken-posts-as-written-the-rest-nets](#broken-posts-as-written-the-rest-nets)): it names a rack only when one rack alone was short and none was over.

## broken-posts-as-written-the-rest-nets

> Owner, in chat *(2026-10-13)*: *"yes"* — to [opname Q16](./opname_clarify.md#question) as restated after two rules of
> theirs: a broken unit is *"take out"*, the rack *"to be 4"*, and *"broken dont have rack, its just simple take out and
> throw the trash"* ([a-broken-unit-is-thrown-away](./context_decision.md#a-broken-unit-is-thrown-away)). It overtakes my
> first recommendation — net everything and cap broken at the net — which left a thrown-away shirt posted nowhere.

**The verdict.** At finalize each product is settled in two parts. **Broken** is a fact — units in the trash — so the
drafts' broken, summed, are posted as written. **The rest** is what is still unexplained: the sellable count against the
book less the broken. Only the rest is netted across the product's racks — short is lost, over claims, zero is a move. Every
rack is corrected to its sellable count.

```mermaid
flowchart LR
  D["the product - drafts and counts"] --> B["broken - summed, posted - in the trash"]
  D --> R["the rest - sellable, minus book, plus broken"]
  D --> PL["placement ledger - each rack to its sellable count"]
  R -->|"short n"| LO["lost n"]
  R -->|"0"| Z["nothing - a move"]
  R -->|"over n"| C["claims, then mint"]
```

**The spec.**

| | |
| --- | --- |
| broken | the product's `broken` drafts, summed — posted as written, oldest batch first ([broken-takes-its-batch-before-lost](#broken-takes-its-batch-before-lost)); no cap |
| the rest | sellable counted − (book − broken), per product, over every rack in the session |
| the rest short *n* | `lost` rows for *n* — [a-shortage-writes-a-row-per-batch](#a-shortage-writes-a-row-per-batch) |
| the rest 0 | no lost row, no claim — the units moved between racks |
| the rest over *n* | *n* claims, then mint — [a-surplus-claims-the-oldest-loss-first](#a-surplus-claims-the-oldest-loss-first) |
| each rack | its placement row, to its sellable count |
| a `lost` draft | its number is not posted — lost is the rest; its note goes on the lost row ([a-problem-note-names-its-racks](#a-problem-note-names-its-racks)) |
| after finalize | book − broken − lost + surplus = the sellable count |

| Kaos Hitam | Rak A | Rak B | book · sellable | broken | the rest | posted | book after |
| --- | --- | --- | --- | --- | --- | --- | --- |
| one rack, one tear | 5 → 4 | — | 5 · 4 | 1 | 4 − 4 = 0 | broken 1 | 4 |
| a tear and a move | 5 → 3 | 3 → 4 | 8 · 7 | 1 | 7 − 7 = 0 | broken 1 | 7 |
| a tear and an extra | 5 → 4 | 3 → 4 | 8 · 8 | 1 | 8 − 7 = +1 | broken 1 · +1 claims, then mint | 8 |

**What it overtakes** — each carries a 🔄 note: the cap of [a-count-is-of-sellable-units](#a-count-is-of-sellable-units),
what [a-count-nets-each-product-across-the-session](#a-count-nets-each-product-across-the-session) nets, how
[the-difference-is-a-draft-until-finalize](#the-difference-is-a-draft-until-finalize) turns drafts into rows, and a lost row's rack in
[a-problem-row-names-its-rack](#a-problem-row-names-its-rack).

## a-counted-row-is-read-only-until-sent-back

> Owner, in chat *(2026-10-13)*: *"for q12, q14 i follow your recomendation"*. It answers [opname Q12](./opname_clarify.md#question)
> — *can a counted row still change, and how does the admin send one back?* — as recommended.

**The verdict.** Once Ani marks a row `counted`, she can no longer change it, so the number the admin reads on the session
page is the number finalize posts. If the admin doubts it — *"recount Rak A"* — they send that one row back to `created`:
its drafts are deleted and staff count it again.

```mermaid
stateDiagram-v2
  [*] --> created
  created --> counted: staff mark counted - drafts written
  counted --> created: admin sends back - drafts deleted
  counted --> [*]: finalize
```

**The spec.**

| | |
| --- | --- |
| a `counted` row | read-only to its counter — its counts and its drafts |
| *Send Back to Count* | the warehouse admin, on one row of an `active` session |
| sent back | `status` → `created`; its counts and `counted_by_id` cleared; its `opname_problems_drafts` rows deleted |
| the lock | unchanged — the row stays open ([the-lock-is-the-open-snapshot-row](#the-lock-is-the-open-snapshot-row)) |
| finalize | only when every row is `counted` |

🔄 *(2026-10-14)* **Drawn** in your §How Staff Work On Session: *admin Send Back to Count, drafts deleted* — [a-row-is-marked-counted-after-its-drafts](#a-row-is-marked-counted-after-its-drafts).

## a-surplus-carries-no-reason

> Owner, in chat *(2026-10-13)*, the same answer — [opname Q14](./opname_clarify.md#question), *a surplus has no note*, as
> recommended.

**The verdict.** A surplus is not explained. It claims a lost unit back, or mints a batch, by rule — nobody acts on *why*
it was there. Drafts stay `broken` and `lost`. A counter who wants to say *"found behind the shelf"* writes it on the
snapshot row's note.

```mermaid
flowchart LR
  S["the rest - over 1"] --> C{"a lost unit to claim?"}
  C -->|"yes"| CL["claim - no note"]
  C -->|"no"| M["mint at the last price - no note"]
  R["found behind the shelf"] -.-> SN["the snapshot row's note"]
```

**The spec.**

| | |
| --- | --- |
| `opname_problems_drafts.problem_type` | `broken` · `lost` — no `surplus` |
| a claim or a mint | carries no note |
| a counter's remark | the snapshot row's `note` ([a-snapshot-row-keeps-its-note-and-recount](#a-snapshot-row-keeps-its-note-and-recount)) |

🔄 *(2026-10-14)* **Reversed by your edit**: a surplus has a draft and a reason — `opname_surplus_drafts` ([a-surplus-draft-is-counted-by-the-system](#a-surplus-draft-is-counted-by-the-system)). Still true: a claim or a mint carries no note.

## the-problem-flow-opens-at-finalize-and-adjustment

> Owner, in [opname.md](./opname.md) §How We Manage Stock Problem In Warehouses *(2026-10-13)*: the section rewritten — *"oh,
> How We Manage Stock Problem In Warehouses. section is olwd writing"* — to the proposal in [opname Q13](./opname_clarify.md#question).
> It answers Q13 — *the flow starts at the wrong step* — as recommended, and resolves the contradiction
> [the-flow-says-missing-and-stores-lost](./opname_clarify.md#the-flow-says-missing-and-stores-lost).

**The verdict.** A stock problem comes in by **two doors**: *Finalize Opname*, the last step of §How Staff Work On Session,
and *Adjustment* at the shelf. Nothing is found when a session starts. The flow now draws every rule settled since it was
first written, in the owner's own words.

```mermaid
flowchart LR
  F["Finalize Opname"] --> N{"Net Each Product"}
  A["Adjustment"] --> B["Broken Found"]
  A --> L["Lost Found"]
  A --> S["Surplus Found - a second person confirms"]
  N -->|"broken drafts"| B
  N -->|"the rest short"| L
  N -->|"the rest over"| S
  N -->|"the rest 0"| M["Units Moved Between Racks"]
  B --> W["warehouse_stock_problems"]
  L --> W
  S --> C{"oldest claimable lost?"}
  C -->|"yes"| I["Increment Claimed + problem_claimed_transactions"]
  C -->|"no"| P{"a last price here?"}
  P -->|"yes"| NB["New Batch"]
  P -->|"never had it here"| H["Not Posted"]
```

**The spec** — each step, and the decision it draws.

| step | decided by |
| --- | --- |
| two doors | [an-adjustment-writes-the-same-problem-row](#an-adjustment-writes-the-same-problem-row) |
| one opname transaction per team | [superseded-a-snapshot-row-names-its-transaction](#superseded-a-snapshot-row-names-its-transaction) |
| Net Each Product — broken drafts, the rest short / over / 0 | [broken-posts-as-written-the-rest-nets](#broken-posts-as-written-the-rest-nets) |
| *Lost Found*, not *Missing Found* | [the-flow-says-missing-and-stores-lost](./opname_clarify.md#the-flow-says-missing-and-stores-lost) |
| per batch, oldest first, broken before lost | [a-shortage-writes-a-row-per-batch](#a-shortage-writes-a-row-per-batch), [broken-takes-its-batch-before-lost](#broken-takes-its-batch-before-lost) |
| oldest claimable lost, back into its batch | [a-surplus-claims-the-oldest-loss-first](#a-surplus-claims-the-oldest-loss-first) |
| the claim row | [a-claim-names-its-transaction](#a-claim-names-its-transaction), [a-claim-records-its-units](#a-claim-records-its-units) |
| last price · never had it here | [last-price-is-the-teams-newest-batch-here](#last-price-is-the-teams-newest-batch-here) |
| an adjustment's found, confirmed by a second person | [an-adjustment-writes-the-same-problem-row](#an-adjustment-writes-the-same-problem-row) |

🔄 *(2026-10-14)* *Not Posted - Owner Unknown* is now a guard that should not fire — such a unit never reaches finalize or an adjustment ([a-unit-never-stocked-here-comes-in-by-restock](#a-unit-never-stocked-here-comes-in-by-restock)).

## a-session-records-its-plan

> Owner, in chat and in [opname.md](./opname.md) *(2026-10-14)*: *"for q17 i added it"* — `plan` on `opname_sessions`. It
> answers the first half of [opname Q17](./opname_clarify.md#question) — *a session does not say what it planned* — as
> recommended; `plan_id` was not added.

**The verdict.** A session keeps the plan the admin chose in §Stock Opname Flow, so the session list can say *"a team
count"* or *"a rack count"*, not only *"session 15"*.

```mermaid
flowchart LR
  C["Create Session"] --> P{"plan"}
  P -->|"all"| A["Plan Opname All Rack"]
  P -->|"team"| T["Plan Specific Team"]
  P -->|"product"| PR["Plan Specific Product"]
  P -->|"placement"| PL["Plan Specific Placement"]
```

**The spec.**

| | |
| --- | --- |
| `opname_sessions.plan` | 🆕 `all` · `team` · `product` · `placement` — the four plans of §Stock Opname Flow |
| set | when the admin creates the session; never changed |

**What it does NOT settle** — the rest of [Q17](./opname_clarify.md#question): **which** team, product or rack was planned.

🔄 *(2026-10-14)* **Settled**: which team, product or rack is not stored — [the-plan-target-is-only-a-filter](#the-plan-target-is-only-a-filter).

## a-snapshot-is-made-from-product-placements

> Owner, in [opname.md](./opname.md) §Stock Opname Flow *(2026-10-14)*: *"How we create snapshot. first, we query
> `product_placements` and create `opname_session_snapshots`"*.

**The verdict.** The snapshot is a copy of the shelf book: each `product_placements` row the plan selects becomes one
snapshot row, carrying the stock the book shows at that moment. Creating the rows is what locks them.

```mermaid
flowchart LR
  P["the plan"] --> Q["query product_placements"]
  Q --> R["one opname_session_snapshots row per product on a rack"]
  R --> L["open rows - the lock"]
```

**The spec.**

| | |
| --- | --- |
| the source | `product_placements` — one snapshot row per row it returns |
| `system_stock_count` | that row's stock at the snapshot — the book ([expected-is-the-book-figure](#expected-is-the-book-figure)) |
| `team_id` | the product's owning team |
| `status` | `created` ([a-snapshot-row-is-created-then-counted](#a-snapshot-row-is-created-then-counted)) |
| the lock | the open rows themselves ([the-lock-is-the-open-snapshot-row](#the-lock-is-the-open-snapshot-row)) |

**What it does NOT settle** — [opname Q19](./opname_clarify.md#question): which rows each plan selects, whether a row at 0 is
one of them, and how an empty rack is visited.

🔄 *(2026-10-14)* **Settled**: rows at 0 are taken ([a-snapshot-includes-rows-at-zero](#a-snapshot-includes-rows-at-zero)); an `all` count visits every rack ([an-all-count-visits-every-rack](#an-all-count-visits-every-rack)).

## the-plan-target-is-only-a-filter

> Owner, in chat *(2026-10-14)*: *"for q17, no, its just like filter on frontend for creating snapshot"*. It answers
> [opname Q17](./opname_clarify.md#question) — *which team, product or rack?* — **against my recommendation** of a `plan_id`.

**The verdict.** The team, product or rack the admin picks is a **filter** on the create screen: it chooses which
`product_placements` rows become snapshot rows, and is then forgotten. The session keeps only the kind of plan; the rows
are the record of what was counted.

```mermaid
flowchart LR
  U["create screen - plan team, filter Toko Melati"] --> Q["query product_placements - filtered"]
  Q --> R["snapshot rows - the record"]
  U --> S["opname_sessions.plan = team"]
  U -.->|"not stored"| X["Toko Melati"]
```

**The spec.**

| | |
| --- | --- |
| the plan's target | a filter on the create screen — team, product or rack; never stored |
| `opname_sessions` | `plan` only — no `plan_id` |
| what a session counted | its snapshot rows: a `team` or `product` session shows its target from them |
| a rack plan | keeps no rack — its rows include the widened racks ([a-rack-plan-counts-its-products-everywhere](#a-rack-plan-counts-its-products-everywhere)) |
| an empty rack, planned | the filter selects no row, so there is nothing to count |
| withdrawn | my `plan_id` |

## a-unit-never-stocked-here-comes-in-by-restock

> Owner, in chat *(2026-10-14)*: *"if that happen, the stock take out phsically from placement. no need writing to opname
> session. but warehouse staff contact to the related selling team, and let the selling team create restock for that"*. It
> answers [opname Q18](./opname_clarify.md#question) — *a surplus with no price* — more simply than my recommendation, which
> wrote the unit into the session and left it *Not Posted* at finalize.

**The verdict.** A unit of a product its team **never had in this warehouse** is not stock here yet. Staff take it off the
rack and do not count it; the session never hears of it. They tell the selling team, and the team brings it in the way all
goods come in — a restock, which gives it its cost.

```mermaid
flowchart LR
  F["staff find Kaos Hitam - Toko Melati never had it here"] --> O["taken off the rack - not counted"]
  O --> C["staff contact Toko Melati"]
  C --> R["Toko Melati - Create Restock, its cost"]
  R --> A["warehouse - Accept - batch, rack, sellable"]
```

**The spec.**

| | |
| --- | --- |
| the case | a found unit of a product its team has **no** batch of in this warehouse — nothing to claim, no last price |
| the session | not written: no snapshot row, no surplus draft, nothing at finalize |
| the shelf | staff take it off the rack, physically |
| then | warehouse staff contact the selling team, outside the system |
| getting in | the team creates a restock; the warehouse accepts it at once — the restock gives the price |
| how the counter knows | *Add a Product Found Here* says so when that team never had the product here, instead of adding it |
| outside a count | the same — an adjustment does not record it either |
| withdrawn | my *Not Posted at finalize*, and its *neither ledger* rule |

🔄 *(2026-12-28)* **A way in that pays nothing — [the-selling-owner-creates-a-batch](./batch_decision.md#the-selling-owner-creates-a-batch)**: the selling team's Owner may also create a batch, a restock with no paying account; the warehouse receives it at *Terima*. The rule above stands. ⛔ Not built.

## a-snapshot-includes-rows-at-zero

> Owner, in chat *(2026-10-14)*: *"yes make it as recomended"* — to [opname Q19](./opname_clarify.md#question), 19a option i.

**The verdict.** The snapshot filter has no `stock > 0` condition: a shelf row at 0 is counted like any other. The count
that fixes a wrong-rack pick ([a-wrong-rack-pick-waits-for-the-count](./context_decision.md#a-wrong-rack-pick-waits-for-the-count))
must look where the book says 0 — that is where the unit is.

```mermaid
flowchart LR
  O["order lowers Rak A to 0 - picker takes from Rak B"] --> S["snapshot - Rak A 0, Rak B 3"]
  S --> C["counted - Rak A 1, Rak B 2"]
  C --> N["net 0 - racks corrected, no money"]
```

**The spec.**

| | |
| --- | --- |
| the filter | the plan's rows of `product_placements` — `stock_count` 0 included |
| a 0 row | a snapshot row with `system_stock_count` 0, counted blind like any other |
| if the lists grow long | fall back to 0 rows only for a product with stock elsewhere in the session — not decided now |

## an-all-count-visits-every-rack

> Owner, in chat *(2026-10-14)*, the same answer — [opname Q19](./opname_clarify.md#question), 19b.

**The verdict.** A whole-warehouse count walks **every** rack, including racks the book says are empty, so a carton put on
the wrong rack is found where it really is. The counter adds what is there, and the move nets against the rack it is
missing from.

```mermaid
flowchart LR
  P["plan all"] --> R["every rack of the warehouse"]
  R --> E["Rak D - nothing expected"]
  E --> F["counter adds Gelas found here - plus 10"]
  F --> N["nets with Rak C minus 10 - a move"]
```

**The spec.**

| plan | racks the count lists |
| --- | --- |
| `all` | every rack of the warehouse; an empty one shows *nothing expected* |
| `team` · `product` · `placement` | the racks of its snapshot rows ([the-plan-target-is-only-a-filter](#the-plan-target-is-only-a-filter)) |
| found on an empty rack | added per [a-counter-may-add-a-product-found-here](#a-counter-may-add-a-product-found-here); a product its team never had here is taken out ([a-unit-never-stocked-here-comes-in-by-restock](#a-unit-never-stocked-here-comes-in-by-restock)) |

## a-surplus-draft-is-counted-by-the-system

> Owner, in [opname.md](./opname.md) *(2026-10-14)*: table `opname_surplus_drafts` — `id`, `warehouse_id`, `team_id`,
> `product_id`, `placement_id`, `opname_session_id`, `note`, `surplus_stock_count`, `created_at`. Then in chat: *"for 20a,
> follow your recomendation"* — [opname Q20](./opname_clarify.md#question). It reverses
> [a-surplus-carries-no-reason](#a-surplus-carries-no-reason).

**The verdict.** A rack that is **over** gets a draft, as a short one does, so the counter's reason is kept. Its number is
not the counter's to type: it is the rack's counted − system, written by the system when the row is marked counted over,
moved by a recount, and removed when the over is gone. Staff type only the reason.

```mermaid
flowchart LR
  C["Rak B - system 3, counted 4"] --> S["surplus draft - plus 1 by the system"]
  S --> W["staff type why - found behind Kaos Putih"]
  R["recount - 3"] -.->|"over gone"| X["draft removed"]
```

**The spec.**

| | |
| --- | --- |
| `opname_surplus_drafts` | `id` · `warehouse_id` · `team_id` · `product_id` · `placement_id` · `opname_session_id` · `note` · `surplus_stock_count` · `created_at` |
| written | by the system, when a row is marked counted over — one per over row |
| `surplus_stock_count` | counted − system for that row, the recount if there is one; never typed |
| a recount | moves it; at 0 the draft is removed |
| *Send Back to Count* | deletes it with the row's problem drafts ([a-counted-row-is-read-only-until-sent-back](#a-counted-row-is-read-only-until-sent-back)) |
| at finalize | not posted — finalize posts the product's net ([broken-posts-as-written-the-rest-nets](#broken-posts-as-written-the-rest-nets)) |

**What it does NOT settle** — 20b of [Q20](./opname_clarify.md#question): the reason is required or not, and whether the
snapshot row's `note` is dropped now that both drafts carry one.

🔄 *(2026-10-14)* **Settled**: the reason is required, and the snapshot row has no `note` — [a-difference-needs-its-reason-on-the-draft](#a-difference-needs-its-reason-on-the-draft).

## a-difference-needs-its-reason-on-the-draft

> Owner, in chat *(2026-10-14)*: *"in frontend, warehouse staff need inputed why its surplus right ? like 'found behind
> product c'"*, then *"okay, for that i accept recomendation"* — 20b of [opname Q20](./opname_clarify.md#question).

**The verdict.** Every difference carries its reason, typed by staff on the counting screen, on the **draft** — not on the
snapshot row. A row cannot be marked counted while one of its drafts has no reason. The second person approves a
difference by reading it.

```mermaid
flowchart LR
  R["snapshot row - the numbers only"] -->|"over"| S["surplus draft - Why, required"]
  R -->|"short"| P["problem draft - broken or lost - Why, required"]
  S --> F["the second person reads it at finalize"]
  P --> F
```

**The spec.**

| | |
| --- | --- |
| `opname_surplus_drafts.note` · `opname_problems_drafts.note` | required — *Mark Counted* is refused while a draft of the row has none |
| the field | *"Why?"*, with an example placeholder: *"e.g. found behind Kaos Putih on Rak B"* |
| `opname_session_snapshots.note` | dropped — never in your table; withdrawn from the Awaiting list |
| a row with no difference | no draft, nothing to explain |

🔄 *(2026-10-14)* **Every** difference now has a draft — over by [a-surplus-draft-is-counted-by-the-system](#a-surplus-draft-is-counted-by-the-system), short by [a-short-rack-gets-a-lost-draft-from-the-system](#a-short-rack-gets-a-lost-draft-from-the-system) — so every difference reaches the second person with a reason.

## a-row-is-marked-counted-after-its-drafts

> Owner, in [opname.md](./opname.md) §How Staff Work On Session *(2026-10-14)*: the counting box redrawn, as proposed in
> [drafts-are-drawn-after-the-row-is-closed](./opname_clarify.md#drafts-are-drawn-after-the-row-is-closed) — which it resolves.

**The verdict.** Each row is worked to the end before it is closed: counted blind, revealed, recounted once if the counter
doubts it, its drafts written with their reasons — and only then marked counted, after which it is read-only until the
admin sends it back. A session finalizes when every row is counted, by a second person; an abandoned one is cancelled.

```mermaid
flowchart LR
  C["count blind"] --> R["revealed"]
  R -->|"recount once"| C
  R -->|"a difference stands"| W["drafts with reasons"]
  R -->|"no difference"| M["marked counted - read-only"]
  W --> M
  M -->|"admin Send Back to Count"| C
```

**The spec** — each step, and the decision it draws.

| step | decided by |
| --- | --- |
| count blind, then revealed, one recount | [a-count-is-blind-then-revealed](#a-count-is-blind-then-revealed) |
| drafts with their reason, before closing | [a-difference-needs-its-reason-on-the-draft](#a-difference-needs-its-reason-on-the-draft) |
| marked counted, then read-only · Send Back to Count | [a-counted-row-is-read-only-until-sent-back](#a-counted-row-is-read-only-until-sent-back) |
| cancel an abandoned count | [an-abandoned-count-waits-for-the-admin](#an-abandoned-count-waits-for-the-admin) |
| finalize by a second person, every row counted | [nobody-finalizes-their-own-count](#nobody-finalizes-their-own-count) |

⚠ *Staff submit the blind count* has to store it apart from the recount — the open contradiction
[the-blind-count-lost-its-column](./opname_clarify.md#the-blind-count-lost-its-column).

🔄 *(2026-10-14)* **Settled**: the blind count and the recount share `recounted_stock_count` — [a-row-keeps-only-its-latest-count](#a-row-keeps-only-its-latest-count).

## a-short-rack-gets-a-lost-draft-from-the-system

> Owner, in chat *(2026-10-14)*: *"yes i follow your recomendation"* — [opname Q21](./opname_clarify.md#question), *must a short
> rack have a draft?*, option a.

**The verdict.** A short rack is drafted the way an over rack is: the system writes the number, and staff explain it. When
a row is revealed short, the system writes a `lost` draft for the whole shortage. Staff say how many of those are
**broken** — taken out and thrown away — and the lost count follows. Each draft needs its reason, so the second person,
who was not at the rack, always reads why. Without it, a torn shirt in the trash would be booked as lost, and claimable
forever.

```mermaid
flowchart LR
  R["Rak A - expected 5, counted 3"] --> L["system - lost 2"]
  L --> B["staff - broken 1, torn at the seam"]
  B --> L2["lost becomes 1 - not found, checked under the shelf"]
  L2 --> M["Mark Counted"]
```

**The spec.**

| | |
| --- | --- |
| revealed short | the system writes one `opname_problems_drafts` row, `lost`, `problem_stock_count` = the shortage |
| staff | add `broken` drafts — the count and the reason; the `lost` draft's reason too |
| the lost count | shortage − broken, at least 0, kept by the system; at 0 the `lost` draft is removed |
| a recount | moves the shortage, and the lost count with it; a recount to no shortage removes the `lost` draft, the `broken` ones stay — those units are in the trash |
| Mark Counted | refused while any draft has no reason ([a-difference-needs-its-reason-on-the-draft](#a-difference-needs-its-reason-on-the-draft)) |
| at finalize | broken posted as written; lost is the netted rest, not this number ([broken-posts-as-written-the-rest-nets](#broken-posts-as-written-the-rest-nets)) |

## a-row-keeps-only-its-latest-count

> Owner, in chat *(2026-10-14)*: *"b"* — to *"we already have `system_stock_count`, `recounted_stock_count` right ?"*:
> two columns, the latest count kept. It resolves the contradiction
> [the-blind-count-lost-its-column](./opname_clarify.md#the-blind-count-lost-its-column) **against my recommendation** (a), a third column for the blind count.

**The verdict.** A snapshot row keeps the book figure and **one** count. The count is still made blind; if the counter
recounts after the reveal, the recount replaces it. The second person sees the count that stands, the difference, and its
drafts' reasons — not what was typed before the reveal.

```mermaid
flowchart LR
  B["blind count 8"] --> R["recounted_stock_count 8"]
  V["reveal - expected 10"] --> RC["recount 10"]
  RC -->|"replaces"| R
```

**The spec.**

| | |
| --- | --- |
| `system_stock_count` | the book at the snapshot |
| `recounted_stock_count` | the count that stands — the blind count, or the recount that replaced it |
| `real_stock_count` | not added |
| the difference | `recounted_stock_count − system_stock_count` |
| what is given up | the second person cannot see that a recount moved toward the expected figure; the draft's reason and *Send Back to Count* are what is left |
| withdrawn | my *the blind count, never overwritten* |

## finalizing-is-the-agreement

> Owner, in chat *(2026-10-14)*: *"debt is automatically agreed when finalize it"* — to *keep `finalized_as_override`?*,
> **against my recommendation** to keep it.

**The verdict.** Finalize **is** the agreement. Whoever finalizes — the warehouse's Owner or Admin, or Root — the session's
debt is agreed at that moment, and nothing marks one finalize as weaker than another. Who did it is `finalized_by_id`.

```mermaid
flowchart LR
  F["Finalize Opname - finalized_by_id, finalized_at"] --> A["the debt is agreed"]
  A --> P["problem rows - lost_good, broken_good"]
```

**The spec.**

| | |
| --- | --- |
| `opname_sessions` | `finalized_by_id` · `finalized_at` — no `finalized_as_override` |
| who may finalize | unchanged — the warehouse's Owner or Admin, or Root and the root Administrator; never a counter ([nobody-finalizes-their-own-count](#nobody-finalizes-their-own-count)) |
| what is given up | telling, later, a root finalize from the warehouse's own once the finalizer's roles have changed |
| withdrawn | my `finalized_as_override` |

## a-session-lists-its-final-transactions

> Owner, in chat (2026-10-16): *"what about remove transaction_id in opname_session_snapshots"*, with a diagram —
> *Opname Session → `opname_session_final_transactions` → many `inventory_transactions`* — now in [opname.md](./opname.md)
> §Opname Session Structure. It reverses
> [superseded-a-snapshot-row-names-its-transaction](#superseded-a-snapshot-row-names-its-transaction).

**The verdict.** A session keeps the list of the transactions its finalize wrote, in a table of its own. The snapshot rows
stop carrying `transaction_id`: it sat empty for the whole count, and a team's finalize now writes up to three
transactions — `problem`, `found`, `move` ([problem-and-found-replace-opname](./transaction_decision.md#problem-and-found-replace-opname)) —
so one row no longer maps to one.

```mermaid
flowchart LR
  S["session 12"] --> J["opname_session_final_transactions"]
  J --> T1["901 problem - Melati"]
  J --> T2["902 found - Melati"]
  J --> T3["903 move - Melati"]
  J --> T4["904 problem - Sinar"]
```

**The spec.**

| | |
| --- | --- |
| `opname_session_final_transactions` | 🆕 `id` · `opname_session_id` · `transaction_id` **UNIQUE** · `created_at` — the fields as I recommended; yours to write in opname.md |
| written | at finalize, in the same database transaction ([the-lock-is-the-open-snapshot-row](#the-lock-is-the-open-snapshot-row)) |
| a cancelled session | writes none |
| `opname_session_snapshots.transaction_id` | removed |
| which door a `problem` or `found` came through | listed here → a count; not listed → a report at the shelf ([an-adjustment-writes-the-same-problem-row](#an-adjustment-writes-the-same-problem-row)) |

🔄 *(2026-10-16)* **Written** in your [opname.md](./opname.md) as Table 7 — `id` · `opname_session_id` · `transaction_id`. The
unique key on `transaction_id` and `created_at` are not written; the snapshot's `transaction_id` is removed.

🔄 *(2026-10-16, later)* **Confirmed in chat** (*"for all three, yes"*): a finalize writes up to three transactions per team,
the session diagram's boxes are `problem`, `found` and `move` transactions, and Table 7 carries `created_at` and a unique
`transaction_id`. The unique key is written; the rest waits in
[opname-md-still-draws-one-opname-transaction](./opname_clarify.md#opname-md-still-draws-one-opname-transaction).

🔄 *(2026-11-03)* **Written** — `created_at` on Table 7, and the three transactions in the session diagram, with your one-time
permission ([opname-md-still-draws-one-opname-transaction](./opname_clarify.md#opname-md-still-draws-one-opname-transaction)).

---

## the-count-prototype-is-accepted

> Owner, in chat (2026-11-02): *"for 3 i accept it"* — to *"the finished stock count: do you accept the count prototype?"*
> (`Pages/Inventory/Opname/*` in Storybook, [the state](../../development_state/inventory/opname.md)).

**The verdict.** design_accept is given ([design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)):
the four screens and the `OpnameService` contract are the design to build, with every decision in this file — and the
2026-10-16 change that a finalize writes `problem`, `found` and `move` transactions
([problem-and-found-replace-opname](./transaction_decision.md#problem-and-found-replace-opname)). The backend step follows:
the session tables, the 13 RPCs, the lock, the register and its claims, the second person; then the menu moves to the new
screens and the provisional one-rack `StockOpname` and its page are retired
([the-finished-count-comes-next-not-a-refined-port](./adjustment_decision.md#the-finished-count-comes-next-not-a-refined-port)).

```mermaid
flowchart LR
  P["the prototype - Storybook"] -->|"accepted 2026-11-02"| B["the backend step"]
  B --> M["the menu opens the sessions"]
  M --> R["StockOpname and the one-rack page retired"]
```

✅ **Built 2026-11-02 — the backend step.** Migration `00035` (the seven tables of opname.md, the one-active index, the
lock as the partial unique index on open snapshot rows); the 13 RPCs on `inventory_v1.Service`, one file and one test
each, `OpnamePrototype` deleted; the settlement in `inventory_mutations/post_count.go` — broken as written, the rest
netted per product, up to three transactions per team, listed by the session; the register's rows per batch, oldest
first, broken before lost, and its claims; the debt to each team in the transaction, one stock-loss expense after. The
lock refuses put-away, move, sample and adjustment naming the count; an order's take uses counted racks last and its pick
shows it waits. `StockOpname` and its page are retired; the menu opens the counts. Races, audit, e2e and the details:
[the state](../../development_state/inventory/opname.md).

---

## a-lock-stops-sales-and-cancels-too

> Owner, in chat *(2026-11-03)*: *"Yes, sales and cancel blocked"* — to [opname Q24](./opname_clarify.md#question), *a sale
> or a cancel during a count skews it*, after *"in oldest seem I decided that rack that still opname is blocked sale and
> cancel"*. **Against my recommendation** (finalize corrects each count by the movements since it). It reverses the sales
> half of [superseded-a-lock-stops-units-moving-not-sales](#superseded-a-lock-stops-units-moving-not-sales) and goes back to the direction of
> [a-count-locks-its-rack](./order_decision.md#a-count-locks-its-rack): *no unit leaves or arrives while it is counted*.

**The verdict.** While a product on a rack is being counted, **nothing moves it there — not on the shelf, not in the
book.** Put-away, move, sample and adjustment stay refused; an order's take and an order's cancel are refused too. An
order still takes from the product's unlocked racks; only what they cannot fill is refused. The book stands still for
the whole count, so finalize compares the count with a figure nobody changed.

```mermaid
flowchart TB
  L["Kaos Hitam on Rak A - being counted"] --> P["put-away, move, sample, adjustment - refused"]
  L --> O["a new order"]
  O -->|"Rak C holds enough"| T["taken from Rak C"]
  O -->|"only Rak A holds it"| R["refused - names the count, who started it, when"]
  L --> X["cancel of an order taken from Rak A"]
  X --> R2["refused - names the count"]
  R --> F["the count is finalized or cancelled - try again"]
  R2 --> F
```

**The spec.**

| act on a locked product on a rack | |
| --- | --- |
| put-away, move, sample, adjustment | refused — unchanged |
| an order's take | **never from a locked rack**: unlocked racks only, fewest first; what they cannot fill refuses the whole order, naming the count, its starter and start time ([an-abandoned-count-waits-for-the-admin](#an-abandoned-count-waits-for-the-admin)) |
| an order's cancel | refused while a rack its take came from is locked for that product — the same error; the cancel is made again after the count |
| the pick page's *waiting* line | gone — no order is taken from a locked rack any more |
| finalize | unchanged — the count against `system_stock_count`; the book cannot move under it |
| what is given up | an order for a product only a counted rack holds waits for the count; a marketplace cancel happens on the platform anyway, and ours is redone after the count |

**What it amends:** [an-order-takes-from-the-lowest-shelf-first](./context_decision.md#an-order-takes-from-the-lowest-shelf-first)
and [an-order-line-may-be-taken-from-several-racks](./placement_decision.md#an-order-line-may-be-taken-from-several-racks) —
a counted rack is skipped, not taken last.

**What it does NOT settle:** a warehouse transfer's out-leg and its cancel, which share the order's take (ledgers open
point 22) — asked in chat · `OrderTransactionRelease` is also the undo of an order create that failed after its take; a
count started in the seconds between would refuse that undo.

⛔ **Not built.** Today a counted rack is taken from last and its pick waits; the release does not read the lock. The code
comments, the proto comment on `counting_session_id` and the pick page still cite the superseded name — they change with
the build.

✅ **Built 2026-11-03.** `LockedRacks.Free` and `refuseCountedLines` (`inventory_mutations/post_order.go`): a take — an
order's or a transfer's out-leg — uses only the racks no count holds, and every line they cannot fill is refused at once,
`CountedLinesError`; `OrderTransactionCreate` answers it as `ORDER_TRANSACTION_REFUSAL_REASON_BEING_COUNTED`, each line with
its free units and `counting_session_id`, and the order form says *"wants 3, 1 free — the rest is held by stock count
#12"*. `ReversePlacementLogs` reads the lock after locking its rows, so `OrderTransactionRelease` and
`WarehouseTransferCancel` are refused naming the count; selling's `OrderCancel` hands that on in words and the order stays
pending. The pick page's *waiting* badge is gone with `StockPickLocation.counting_session_id` (field 5 reserved). The
undo of a failed create is refused like any cancel — the safe default, still open. Tests: `count_lock_test.go`
(`TestCountLock_*`), `TestOrderCancel_ACountedRackRefusesItInWords`; races: `TestRace_OpnameSessionFinalize_RacingTakes`
(now: taken after the finalize or refused, never a deadlock), `TestRace_OrderTransactionRelease_RacingACountPlan` (the
count's book equals the racks'). Perf: `OrderTransactionCreate` 12 statements and `OrderTransactionRelease` 14, whatever
the lines — fast, no audit file.

🔄 *(2026-11-03)* **The transfer settled in chat** — *"For transfer, yes"*, as recommended: a warehouse transfer's out-leg
and its cancel are refused on a counted rack exactly like an order's, since they share the take. It closes ledgers open
point 22. ⛔ Not built. Left of *does NOT settle*: the undo of a failed order create.

✅ **Built 2026-11-03** (verified in code 2026-11-05) — the transfer half settled above: `PostTransferOut` shares the take's `LockedRacks.Free`, `WarehouseTransferCancel` goes through `ReversePlacementLogs`' `RefuseCounted`, and B's put-away is refused on a counted rack (`PutOnPlacements`); test `count_lock_test.go` `TestCountLock_ATransferAndItsCancelWaitForTheCount`.

🔄 *(2026-11-16, re-audit)* **Built** — the undo of a failed order create, left *still open* and *⛔ Not built* above, was settled by [a-cancel-still-meets-the-count-first](../order/context_decision.md#a-cancel-still-meets-the-count-first) (it waits for the count) and is built: selling's `compensateTake` (`selling_service/selling_v1/order_take_compensation.go`, called from `order_place.go`) releases the take by its key and always publishes `InventoryTxCancel`; its listener (`inventory_service/inventory_v1/inventory_tx_cancel_listener.go`) answers a counted rack with an error, so the broker redelivers until the count ends (`TestInventoryTxCancel_ACountLockIsAnErrorUntilTheCountEnds`); the *still open* / *not built* lines above are history.

---

## an-adjust-found-waits-for-the-owner-or-admin

> Owner, in chat *(2026-11-03)*: *"Sorry, before it seems I decided A"* — to [opname Q22](./opname_clarify.md#question), *an
> Adjust found can be credited twice*, as recommended. It confirms
> [an-adjustment-writes-the-same-problem-row](#an-adjustment-writes-the-same-problem-row) (2026-10-13), which the 2026-11-02
> build left unbuilt for the Adjust screen.

**The verdict.** A unit found at the shelf, outside a count, goes through **the same claim as a count's surplus**: it claims
the oldest open loss of that product, and it posts nothing until the warehouse Owner or Admin approves it. A loss can be
claimed back once, whichever door the found came through.

```mermaid
flowchart LR
  S["staff - Adjust - found 1 Kaos Hitam on Rak A"] --> W["waiting for approval - posts nothing"]
  W -->|"Owner or Admin approves"| C{"an open loss of Kaos Hitam?"}
  C -->|"yes"| K["found tx - claims the oldest loss, back into its batch at its price"]
  C -->|"no"| M["found tx - minted at the team's newest batch price here"]
  W -->|"rejected"| X["nothing posts"]
```

**The spec.**

| | |
| --- | --- |
| what the Adjust *found* writes | a request waiting for approval — no stock, no batch, no money yet |
| who approves | the warehouse Owner or Admin, never the person who reported it ([nobody-finalizes-their-own-count](#nobody-finalizes-their-own-count) by the same rule) |
| on approve | a `found` transaction ([problem-and-found-replace-opname](./transaction_decision.md#problem-and-found-replace-opname)) that claims per [a-surplus-claims-the-oldest-loss-first](#a-surplus-claims-the-oldest-loss-first) and [a-claim-records-its-units](#a-claim-records-its-units), and mints the rest per [last-price-is-the-teams-newest-batch-here](#last-price-is-the-teams-newest-batch-here) |
| on reject | nothing posts |
| a counted product | the request is refused while a count holds it ([a-lock-stops-sales-and-cancels-too](#a-lock-stops-sales-and-cancels-too)) |
| retired | the provisional `adjustment` found into a named batch |

**What it does NOT settle:** the Adjust screen's own design — [adjustment.md](./adjustment_decision.md#adjustment-md-is-retired) is still empty; the request
and the approval list are drawn in Storybook first, at the build.

⛔ **Not built.** Today the Adjust *found* is still the provisional `adjustment` into the named batch, outside the register.

✅ *(2026-11-03)* **Design accepted** — [the-found-stock-prototype-is-accepted](#the-found-stock-prototype-is-accepted). 🔄 *(2026-11-03)* **Prototype built**
([design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)): `Pages/Inventory/FoundStock` and
`Features/Inventory/AdjustStockDialog` in Storybook, on stubs. The contract is `FoundRequestService`
(`found_request.proto`); its three handlers answer Unimplemented, and there is no migration. The live Adjust dialog is
unchanged. It raised five questions, [opname Q26–Q30](./opname_clarify.md#question).

✅ **Built 2026-11-03** — the backend step of [the-found-stock-prototype-is-accepted](#the-found-stock-prototype-is-accepted): migration `00036_found_requests`; `FoundRequestCreate`
(the only door — `StockAdjust` refuses FOUND naming it; `PostBatchFound` retired), `FoundRequestList`, `FoundRequestApprove`,
`FoundRequestReject`, one file and one test each. Approve reuses the count's own posting (`PostCountFinalize`, one product
on one rack), so the claims, the mint and the money are a count's surplus exactly; it locks the request row first, then the
register, batches and racks in the count's order. Races: two approves post once; approve vs withdraw — one wins; approve
vs a count plan and finalize — never twice. Perf: create 9 queries, list 6 at any page size, approve 26, reject 4. e2e
`found_requests.spec.ts`. State: [the state](../../development_state/inventory/opname.md).

---

## a-quiet-count-is-finalized-by-a-non-counter

> Owner, in chat *(2026-11-03)*: *"Yes, A"* — to [opname Q23](./opname_clarify.md#question), *does a count that moves no money
> need the second person?*, after *"Explain more q23"*. As recommended. It reconciles
> [a-money-difference-needs-a-second-person](#a-money-difference-needs-a-second-person) (*finalizes at once*) with
> [nobody-finalizes-their-own-count](#nobody-finalizes-their-own-count) (*never a counter*).

**The verdict.** One rule for every count: the warehouse Owner or Admin who counted nothing in the session finalizes it.
For a count that moves no money, *at once* means there is **no approval step** — no review, no confirm or send back — not
that a counter may close it. A match never earns the counter anything, so nothing rewards turning a shortage into a
match by recounting to the revealed figure.

```mermaid
flowchart LR
  C["every row counted"] --> Q{"any line moving money"}
  Q -->|"yes"| R["Owner or Admin reviews - confirms or sends back"]
  Q -->|"no"| F["Owner or Admin presses Finalize - no review"]
  R --> P["posted, lock released"]
  F --> P
  X["a counter of this session"] -.->|"never"| F
```

**The spec.**

| | |
| --- | --- |
| who finalizes a no-money count | the warehouse Owner or Admin, not a counter of the session; Root as an override ([root-finalizes-only-as-an-override](#root-finalizes-only-as-an-override)) |
| *at once* | no review step — one press of Finalize |
| auto-finalize | none |
| what is given up | a warehouse whose only Owner or Admin counted needs another Owner, Admin or Root to close it — and while it waits, orders on its racks are refused ([a-lock-stops-sales-and-cancels-too](#a-lock-stops-sales-and-cancels-too)) |
| why | a counter who could close a matching count alone would gain from recounting a shortage to the revealed figure; the second person cannot see that recount ([a-row-keeps-only-its-latest-count](#a-row-keeps-only-its-latest-count)), so the rule removes the reward instead |

✅ **Already built** — `OpnameSessionFinalize` refuses any counter of the session, whatever moves. Nothing changes.

---

## a-rack-a-count-holds-cannot-be-deleted

> Owner, in chat *(2026-11-03)*: *"A"* — to [opname Q25](./opname_clarify.md#question), *a rack a count holds can be deleted*,
> as recommended.

**The verdict.** A rack whose product a count is holding cannot be deleted — at 0 or not. The delete is refused like every
other act on a locked rack ([the-lock-is-the-open-snapshot-row](#the-lock-is-the-open-snapshot-row)), naming the count, who
started it and when. The admin deletes it after the count is finalized or cancelled. Unlike a sold unit waiting for its
pick, left to the staff's own talk ([a-placement-deletes-at-zero-stock](./placement_decision.md#a-placement-deletes-at-zero-stock)),
a count is a lock the system already holds, so the system refuses.

```mermaid
flowchart LR
  D["delete Rak D"] --> L{"an open count row on Rak D?"}
  L -->|"yes"| X["refused - count 12, started by Ani at 09:00"]
  L -->|"no"| Z{"every product at 0?"}
  Z -->|"no"| X2["refused"]
  Z -->|"yes"| OK["soft-deleted"]
```

**The spec.**

| | |
| --- | --- |
| refused when | any `opname_session_snapshots` row on the rack is open — `released_at` empty — including rows at 0 and an `all` count's empty rack ([a-snapshot-includes-rows-at-zero](#a-snapshot-includes-rows-at-zero), [an-all-count-visits-every-rack](#an-all-count-visits-every-rack)) |
| the error | the same as every lock refusal — the count, its starter, its start time ([an-abandoned-count-waits-for-the-admin](#an-abandoned-count-waits-for-the-admin)) |
| read | under the rack's lock, as the other writers read it, so a count planned at the same second queues behind the delete or refuses it |
| unchanged | the zero-stock rule of [a-placement-deletes-at-zero-stock](./placement_decision.md#a-placement-deletes-at-zero-stock) |

⛔ **Not built.** Today the rack delete checks only that every row is at 0.

✅ **Built 2026-11-03.** `RackDelete` locks the rack row `FOR UPDATE`, then `inventory_ledgers.RefuseRackCounted` reads, in a
statement of its own, an open snapshot row on the rack or an active `all` count — FailedPrecondition naming the count. The
plan now locks `FOR SHARE OF pp, p`, so a count waits for a delete in flight and leaves the deleted rack out
(`TestInterleave_RackDelete_ThePlanLeavesTheDeletedRackOut`); ten raced rounds saw both orders, never a count holding a
deleted rack (`TestRace_RackDelete_RacingACountPlan`). Unit: `TestCountLock_ARackACountHoldsIsNotDeleted`.

---

## the-found-stock-prototype-is-accepted

> Owner, in chat (2026-11-03): *"Okay, I approve it"*, then *"This design"* — replying to the screenshot of
> `Pages/Inventory/FoundStock` (sent with the Adjust dialog's found path and the phone layout,
> [the state](../../development_state/inventory/opname.md)).

**The verdict.** design_accept is given ([design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)):
the Found Stock page, the Adjust dialog's found path and the `FoundRequestService` contract are the design to build, with
[an-adjust-found-waits-for-the-owner-or-admin](#an-adjust-found-waits-for-the-owner-or-admin). The backend step follows: the request table, the three RPCs, `StockAdjust` FOUND writing a request
(`PostBatchFound` retired), then the menu entry.

Not settled by this accept — [opname Q26–Q30](./opname_clarify.md#question) stay open. The backend step builds each the
safe way and marks it; an answer may change it, and Q26 or Q27 may add to the contract.

```mermaid
flowchart LR
  P["the prototype - Storybook"] -->|"accepted 2026-11-03"| B["the backend step"]
  B --> M["the menu opens Found Stock"]
  Q["Q26 to Q30 - open"] -.->|"may change"| B
```

⛔ **Not built.** The three handlers answer Unimplemented; the live Adjust found is still the provisional `adjustment`.

✅ **Built 2026-11-03** — the backend step: see [an-adjust-found-waits-for-the-owner-or-admin](#an-adjust-found-waits-for-the-owner-or-admin); the answers to Q26–Q30 are built as decided.

---

## a-count-settles-the-found-it-counted

> Owner, in chat *(2026-11-03)*: *"A"* — to [opname Q26](./opname_clarify.md#question), *a count runs while a found request
> waits*, as recommended.

**The verdict.** A found request waits with its units on the shelf but not in the book. A count of that rack sees them as
a surplus, and its finalize posts them — claimed back or minted, like any surplus
([a-surplus-claims-the-oldest-loss-first](#a-surplus-claims-the-oldest-loss-first)). So the same finalize closes every
WAITING found request for a product on a rack it counted, as **settled by count #N**: no transaction, no money, nothing
left to approve. The units are posted once, by the count.

```mermaid
flowchart LR
  F["Ani reports 2 Beras found on B-02-1"] --> W["request waits - nothing posted"]
  W --> C["count 12 counts B-02-1 - sees 2 extra"]
  C --> Z["finalize posts the 2 as found"]
  Z --> S["the request - settled by count 12, posts nothing"]
  W -.->|"no count"| A["Owner or Admin approves - the request posts"]
```

**The spec.**

| | |
| --- | --- |
| settled | every request still waiting whose product and rack the session held snapshot rows for — in the finalize's own transaction |
| it posts | nothing — the finalize's `found` and claims already carry the units |
| it records | status *settled by count*, the count's id, the finalizer, the time |
| a cancelled count | settles nothing — it posts nothing either, so the request still waits |
| while the count runs | the request cannot be approved — the rack is locked ([a-lock-stops-sales-and-cancels-too](#a-lock-stops-sales-and-cancels-too)) |
| after | a settled request is decided: it can be neither approved nor rejected |

⛔ **Not built.** Building now, with the backend step of [the-found-stock-prototype-is-accepted](#the-found-stock-prototype-is-accepted).

✅ **Built 2026-11-03.** `OpnameSessionFinalize` settles, in its own transaction, every waiting request on a product and rack
the session held — `SETTLED_BY_COUNT`, `settled_by_counting_session_id`, the finalizer, the time; a cancelled count settles
none (`TestRace_FoundRequestApprove_RacingACountPlanAndFinalize`, `TestInterleave_FoundRequest_TheSettleWaitsForAnApproval`).

---

## staff-may-report-a-found

> Owner, in chat *(2026-11-03)*: *"A"* — to [opname Q27](./opname_clarify.md#question), *who reports a found*, as
> recommended.

**The verdict.** Warehouse staff may report units found at a shelf — they are the ones at the racks, and the drawing in
[an-adjust-found-waits-for-the-owner-or-admin](#an-adjust-found-waits-for-the-owner-or-admin) has them reporting. A report posts nothing and waits for the warehouse Owner or Admin who did not report
it, so letting staff report moves no stock and no money on their word alone. The report is its own act,
`FoundRequestCreate`, open to staff; the Adjust screen is not widened, because its recount, damaged and lost post at once
and stay with the Owner and Admin.

```mermaid
flowchart LR
  S["staff at B-02-1 - Report Found"] --> R["FoundRequestCreate - request waits"]
  O["Owner or Admin - Adjust, Found"] --> R
  R --> A["another Owner or Admin approves"]
  X["staff - Adjust recount, damaged, lost"] -.->|"not allowed"| N["refused"]
```

**The spec.**

| | |
| --- | --- |
| who may report | warehouse Staff, Admin, Owner; Root |
| who may approve or reject | unchanged — the warehouse Owner or Admin, never the reporter ([an-adjust-found-waits-for-the-owner-or-admin](#an-adjust-found-waits-for-the-owner-or-admin)) |
| the door | `FoundRequestCreate` — the only one; Adjust's *found* uses it too |
| unchanged | Adjust's recount, damaged and lost — Owner and Admin only |

⛔ **Not built.** Building now, with the backend step of [the-found-stock-prototype-is-accepted](#the-found-stock-prototype-is-accepted). Where staff press *Report Found* is a new
screen part — it is shown to you before it ships.

✅ **Built 2026-11-03.** `FoundRequestCreate` admits warehouse Staff, Admin, Owner and Root; `StockAdjust` is unchanged in
its policy and refuses FOUND. Two identical reports are two requests (the concurrency audit says so).

---

## a-found-never-stocked-here-is-refused-at-the-report

> Owner, in chat *(2026-11-03)*: *"A"* — to [opname Q29](./opname_clarify.md#question), *a found product its team never had
> in this warehouse*, as recommended.

**The verdict.** A found unit is priced at the team's newest batch here ([last-price-is-the-teams-newest-batch-here](#last-price-is-the-teams-newest-batch-here)); a product the team never had in
this warehouse has no such price, so a request for it could never be approved. It is refused at the report instead —
*"never stocked here for this team — bring it in by restock"* — the same answer a count gives
([a-unit-never-stocked-here-comes-in-by-restock](#a-unit-never-stocked-here-comes-in-by-restock)). Nothing waits that nobody can approve.

```mermaid
flowchart LR
  R["report 2 Kopi found on B-02-1"] --> H{"the team ever had Kopi here?"}
  H -->|"yes - even at 0 now"| W["request waits for the Owner or Admin"]
  H -->|"never"| X["refused - bring it in by restock"]
```

**The spec.**

| | |
| --- | --- |
| refused | a report whose product its owner team never had a batch of in this warehouse — the test [last-price-is-the-teams-newest-batch-here](#last-price-is-the-teams-newest-batch-here) uses |
| accepted | a product the team had here before, even at 0 today |
| the words | the product, the team, and *bring it in by restock* |
| approve | still checks the price, defensively — if none, it is refused and posts nothing |

⛔ **Not built.** Building now, with the backend step of [the-found-stock-prototype-is-accepted](#the-found-stock-prototype-is-accepted).

✅ **Built 2026-11-03.** `FoundRequestCreate` refuses, inside its transaction, a product its team never had a batch of here —
the same test the mint's price uses, so a batch emptied to 0 still counts as stocked. Approve keeps a defensive refusal.

🔄 *(2026-12-28)* **The words name both ways in** — [the-selling-owner-creates-a-batch](./batch_decision.md#the-selling-owner-creates-a-batch) (point 6): *bring it in by restock, or the team's Owner creates a batch*; the count's *Add a Product Found Here* says the same. ⛔ Not built.

✅ **Built 2026-12-29 — backlog #561**: both strings name both ways in — `foundNeverStockedHere` *"… — masukkan lewat restok, atau Owner timnya membuat batch."*, `neverStockedHere` *"… — masuknya lewat restok timnya, atau Owner timnya membuat batch."* (accepted with the screens, [the-create-batch-prototype-is-accepted](../../technical/frontend/batches_decision.md#the-create-batch-prototype-is-accepted)).

---

## the-reporter-may-withdraw-their-found

> Owner, in chat *(2026-11-03)*: *"A"* — to [opname Q28](./opname_clarify.md#question), *may the reporter withdraw their own
> request*, as recommended.

**The verdict.** The reporter may not approve their own found ([an-adjust-found-waits-for-the-owner-or-admin](#an-adjust-found-waits-for-the-owner-or-admin)) — but they may withdraw it while it waits:
a wrong rack, too many units, a box that was someone else's. Withdrawing posts nothing, so it needs no second person. It
is a reject with its reason, decided by the reporter, and the history says *withdrawn by* them. Staff may report
([staff-may-report-a-found](#staff-may-report-a-found)), so staff may withdraw what they reported — only that.

```mermaid
flowchart LR
  R["Ani reports 3 Beras on B-02-1"] --> W["request waits"]
  W -->|"Ani - wrong rack"| X["withdrawn by Ani - posts nothing"]
  W -->|"Budi, Owner"| A["approved or rejected"]
  W -.->|"Ani approves"| N["refused - you reported it"]
```

**The spec.**

| | |
| --- | --- |
| who may withdraw | the reporter, while the request waits — staff, Admin or Owner |
| it needs | a reason, as every reject |
| it records | rejected, decided by the reporter — shown as *withdrawn by* |
| staff | see the requests they reported, and withdraw them; they reject no one else's |
| unchanged | approving — the Owner or Admin who did not report it |

⛔ **Not built.** Building now, with the backend step of [the-found-stock-prototype-is-accepted](#the-found-stock-prototype-is-accepted). The staff view of their own requests is a new
screen part — it is shown to you before it ships.

✅ **Built 2026-11-03.** `FoundRequestReject` admits staff for a request they reported only (PermissionDenied otherwise);
`FoundRequestList` gives staff only their own. The card says *Withdrawn by* when the decider is the reporter.

---

## found-stock-sits-after-stock-opname-with-its-count

> Owner, in chat *(2026-11-03)*: *"A"* — to [opname Q30](./opname_clarify.md#question), *where the approval list lives*, as
> recommended.

**The verdict.** The list is **Inventories ▸ Found Stock**, right after **Stock Opname**: the same people finalize a count
and approve a found, and both feed the same stock-problem register. The warehouse Owner and Admin see it to decide;
staff see it for the reports they made ([the-reporter-may-withdraw-their-found](#the-reporter-may-withdraw-their-found)). The item carries the number of requests waiting, as Kewajiban
carries the payments awaiting confirmation
([the-sidebar-is-in-sections](../../technical/frontend/context_decision.md#the-sidebar-is-in-sections)) — never a 0 —
so a new report is noticed without anyone telling the approver.

```mermaid
flowchart TB
  I["Inventories"] --> O["Stock Opname"]
  I --> F["Found Stock (2)"]
  F -->|"Owner or Admin"| D["every request - approve or reject"]
  F -->|"staff"| S["their own reports - withdraw"]
```

**The spec.**

| | |
| --- | --- |
| where | Inventories ▸ Found Stock, after Stock Opname |
| who sees it | the warehouse Owner and Admin; staff, for their own reports |
| the number | the requests waiting in this warehouse, for the Owner and Admin; none at 0 |
| it refreshes | on every navigation, and when a found is reported, approved, rejected, withdrawn or settled by a count |

⛔ **Not built.** Building now, with the backend step of [the-found-stock-prototype-is-accepted](#the-found-stock-prototype-is-accepted).

✅ **Built 2026-11-03.** `layouts/nav.ts`: Found Stock right after Stock Opname, for the warehouse Owner, Admin and Staff; the
number waiting for the Owner and Admin, read and refreshed as Kewajiban's, carried by a shut Inventories group; staff get
no number. The phone shell shows no count, by decision ([the-phone-menu-carries-no-count-for-now](../../technical/frontend/context_decision.md#the-phone-menu-carries-no-count-for-now)).

---

## the-staff-found-screens-are-accepted

> Owner, in chat (2026-11-03): *"Yes, I accept it"* — to the screenshots of `Pages/Inventory/Racks/RackDetail: Staff Report
> Found Here` and `Pages/Inventory/FoundStock: Staff See And Withdraw Their Own`.

**The verdict.** design_accept is given ([design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks))
for the two parts [staff-may-report-a-found](#staff-may-report-a-found) and [the-reporter-may-withdraw-their-found](#the-reporter-may-withdraw-their-found) added to the accepted Found Stock design
([the-found-stock-prototype-is-accepted](#the-found-stock-prototype-is-accepted)): **Report Found** sits on the rack page beside Record Sample and Move Goods — on a phone in its `⋯` —
and opens the found form with the rack set; staff see on Found Stock only the requests they reported, withdraw a waiting
one with its reason, and approve nothing. Their pending marks are removed.

```mermaid
flowchart LR
  R["rack page - Report Found"] --> W["request waits"]
  W --> L["Found Stock - staff see their own"]
  L -->|"Withdraw, with a reason"| X["withdrawn by them"]
```

✅ **Built 2026-11-03**, with the backend step below.

---

## a-warehouse-picks-only-what-it-has-held

> Owner, in chat (2026-11-03): *"A"* — to *how should a warehouse pick a product?*, asked when the live e2e of
> [staff-may-report-a-found](#staff-may-report-a-found) found the Report Found picker empty: it searched with `ProductDiscover`, whose policy is the selling
> roles' only, so the server refused warehouse Staff, Admin and Owner alike (*permission_denied — insufficient role*). The
> stock count's product plan and its found use the same picker.

**The verdict.** A warehouse picks a product from **what it holds or has held** — every product with a batch in this
warehouse, even one at 0 today — searched by name or SKU on the server. That is every product a found or a count can take
([a-found-never-stocked-here-is-refused-at-the-report](#a-found-never-stocked-here-is-refused-at-the-report), [a-unit-never-stocked-here-comes-in-by-restock](#a-unit-never-stocked-here-comes-in-by-restock)), and
nothing a warehouse does not already see on its own Stock screen. `ProductDiscover` is not widened: a warehouse never
browses every team's catalogue.

```mermaid
flowchart LR
  T["staff type Kaos"] --> S["search - the products this warehouse has held"]
  S --> K["Kaos Temuan - Toko Melati"]
  S -.->|"never"| X["every team's catalogue"]
```

**The spec.**

| | |
| --- | --- |
| who | warehouse Owner, Admin, Staff; Root |
| what it lists | products with a batch in this warehouse — at 0 or not — named as product_service names them |
| where | Report Found (rack page), the Adjust dialog where it picks, the count's product plan and its found |
| unchanged | `ProductDiscover` — the selling roles' |

⛔ **Not built.** Building now.

✅ **Built 2026-11-03.** `InventoryService.WarehouseProductSearch` (NO_SIDE_EFFECTS; Root, Administrator, warehouse Owner,
Admin, Staff; `q` 2–100): inventory reads the products with a batch in the warehouse, and product_service searches their
names and SKUs among those ids in-process (`SearchAmong`, as `ProductHasHistory`) — no id list from the browser, no
catalogue copied into inventory. `ProductSelect scope="warehouse"` in Report Found, New Count's product plan and a count's
found; each option reads *name · owner*. Perf: 2 statements, ~19 ms at 10,000 products held. e2e: staff report from the
rack page; a warehouse Admin plans a one-product count through the picker. Archived products are offered, labelled —
[an-archived-product-held-here-can-be-picked](#an-archived-product-held-here-can-be-picked).

🔄 *(2026-12-29)* **The Stock screen no longer shares this set** — [a-warehouses-product-list-is-its-links](./context_decision.md#a-warehouses-product-list-is-its-links): the warehouse's Produk lists every product LINKED to it (`warehouse_products`), at 0 too. The picker keeps this verdict — what it holds or has held, by its batches.

---

## an-archived-product-held-here-can-be-picked

> Owner, in chat *(2026-11-03)*: *"A"* — to [opname Q31](./opname_clarify.md#question), *an archived product this
> warehouse holds*, as recommended.

**The verdict.** Archiving retires a product from its seller's catalogue and from other teams' pickers
([a-used-product-is-archived-never-deleted](../product/context_decision.md#a-used-product-is-archived-never-deleted)); it does
not take its units off a shelf. So the warehouse picker ([a-warehouse-picks-only-what-it-has-held](#a-warehouse-picks-only-what-it-has-held)) offers an archived product the warehouse holds or
has held, labelled **Archived**, so a unit found of it can be reported and a one-product count planned on it — as an all,
team or rack count already counts it.

```mermaid
flowchart LR
  T["staff type Minyak"] --> S["what this warehouse has held"]
  S --> L["Minyak Goreng 2L"]
  S --> A["Minyak Goreng 2L Kemasan Lama - Archived"]
```

| | |
| --- | --- |
| offered | an archived product with a batch in this warehouse, labelled *Archived* |
| unchanged | every other picker leaves archived products out |

✅ **Built 2026-11-03.** `SearchAmong` no longer drops archived products among the held ids; `WarehouseProductSearchItem.archived`
(field 5) carries the flag, and `ProductSelect` labels the option *Archived*. Every other picker is unchanged. Tests:
`TestSearchAmong_SearchesOnlyTheGivenProducts`, `TestInventoryProductReader_SearchesWhatTheWarehouseHasHeld`, story
`WarehouseScopeOffersAnArchivedProductHeldHere`.
