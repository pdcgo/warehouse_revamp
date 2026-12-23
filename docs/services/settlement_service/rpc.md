# settlement_service — RPC flows

The ledger of **what the marketplace pays us** for an order, and the reports folded from it.

> ⚠ **Not [liability_service](../liability_service/rpc.md)**, which is what TEAMS OWE EACH OTHER. That
> service held this name until 2026-08-28. Both are order-aware ledgers with a state projection; only
> this one is **allowed to never balance**.

| service | RPC | what it is |
| --- | --- | --- |
| `SettlementService` | `OrderSettlementList` | the list screen — one row per order, ranked by loss |
| `SettlementService` | `OrderSettlementDetail` | the ledger tab on the order page — one account plus its whole log |
| `SettlementService` | `OrderSettlementAwaitingAsOf` | the *Belum cair* tab's `total_initial_total` and `total_deduction_total` (#505 — the awaiting orders' create deductions, the marketplace's sign) as they stood at the END of a past day — rebuilt from `settlement_logs` by `posted_on`, the tab's own `awaitingClause` bounded to the day; the financial report's Piutang marketplace is their sum (#450, #505). One aggregate, ≈ 0.3 s at a busy seller's year ([audit](../../../audits/services/settlement_service/performances/OrderSettlementAwaitingAsOf.md)) |
| `SettlementWriteService` | `SettlementPost` | append one row. **Idempotent** on `unique_id`, global |
| `SettlementAnalyticService` | `MetricSearch` | rank a page of keys — teams, shops, people or periods — by one field of one settlement metric |
| `SettlementAnalyticService` | `MetricData` | fill those keys with both metrics' figures — or, grouped by `SUMMARY`, the headline |
| `SettlementAnalyticService` | `SettlementDeductionTotal` | the order-create deductions posted over a window as ONE figure, the marketplace's sign — Σ the folded report's `deduction` column by `posted_on`, the rows Penjualan's `sales` reads; the financial report's Biaya marketplace (#504) — [below](#the-create-deductions-as-one-figure--settlementdeductiontotal-504) |
| `SettlementAnalyticMaintenanceService` | `AnalyticReplayCompute` | rebuild the reports from a date by seeking the broker |
| `SettlementAnalyticMaintenanceService` | `AnalyticMaintenanceRun` | prune the dedup table |
| *(push route)* | `/event/settlement-fold/push` | the fold — `SettlementLogPosted` into the report tables |

**Why four proto services.** A service is mounted whole, so reads, the write, the reports and the
maintenance each got their own: the maintenance pair is `[ROOT, ADMIN]` only, and splitting it keeps
that policy from sitting beside team-scoped reads.

```mermaid
flowchart LR
  O["selling_service — order placed, order cancelled"] -->|"in-process, after commit"| W["SettlementPost write path"]
  P["a person — the order page · Entri Toko's Reverse and Tambah Entri, a shop row with no order"] -->|"SettlementPost"| W
  X["settlement_importer_service — a statement, line by line"] -->|"SettlementPost, under the uploader's token"| W
  W -.->|"an imported shop row only — its primary CS"| SH["ShopAccessCheck"]
  W --> L[("settlement_logs + the two accounts")]
  W -->|"after commit"| E["SettlementLogPosted"]
  E --> T["topic settlement-log-posted"]
  T -->|"push, settlement-fold"| F["the fold webhook"]
  F --> R[("daily reports + state reports")]
  R --> A["MetricSearch, MetricData"]
```

---

## SettlementPost — the only write

**One write path for three writers**, differing only in `source_type` — `importer`, `manual`, `order`
([the-source-is-named-importer](../../business/settlement/settlement_importer_decision.md#the-source-is-named-importer)).
All three retry: the importer re-imports an overlapping statement, a person double-submits, and
Pub/Sub redelivers an order's event. `PostEntry` and `CancelSale` are the same path, called in-process by the order events' push handler.

```mermaid
sequenceDiagram
  participant C as caller
  participant S as settlement_service
  participant DB as postgres
  participant B as broker

  C->>+S: SettlementPost — order or shop, unique_id, type, source, change
  S->>S: a cancel not from source order? refuse. Type against grain? refuse
  opt an imported SHOP row — source importer, no order
    S->>S: ask the shop for its primary CS — BEFORE the transaction, see below
  end
  S->>+DB: INSERT the account ON CONFLICT DO NOTHING — stamps created_by_user_id only here
  Note over S,DB: the account must EXIST before it can be locked
  DB-->>-S: ok
  S->>+DB: SELECT the account FOR UPDATE
  DB-->>-S: the account, now serialised
  S->>S: account's team matches? else refuse
  opt an ORDER EVENT whose insert just CREATED the account (#222)
    S->>DB: the order's opening lock, then the latest fix's order_to_shop_id from order_settlement_shop_moves
    S->>DB: a fix kept before the account? UPDATE the account's shop to it
  end
  opt an ORDER EVENT, in-process (PostEntry from source order, CancelSale), naming another shop than the account's
    S->>+DB: EXISTS a claim of the order whose order_from_shop_id is the named shop
    DB-->>-S: a shop the order was in before a recorded fix, or not
    S->>S: it was? then post under the account's shop
  end
  S->>+DB: SELECT settlement_logs WHERE unique_id
  DB-->>-S: found or not
  alt already written, on this account — or, for a re-addressed order event, under the shop it named
    S-->>C: the existing row, created = false
  else already written, on another account — another order, or another shop's row
    S-->>C: InvalidArgument — refused, nothing written
  else new
    S->>S: account's shop matches? else refuse — checked after the lookup, so a retry under a moved order's old shop is answered
    S->>S: live-sale rules — see below
    S->>+DB: INSERT settlement_logs — posted_on from the column default
    DB-->>-S: the row
    S->>+DB: UPDATE the account — re-project
    DB-->>-S: ok
    S-->>C: the row, the account, created = true
  end
  S-)B: SettlementLogPosted — after commit, never fatal, also on a retry
```

### The money is a double, stored exact as it posts (settlement 00010)

Every rupiah this service holds — `settlement_logs.change`/`order_balance`/`shop_balance`, both accounts, both daily reports and both state
reports — is `double precision` in the database and `double` on the wire since 2026-11-06
([every-ledger-moves-to-double-rounded-when-frozen](../../business/order/context_decision.md#every-ledger-moves-to-double-rounded-when-frozen)).
**Posting is the freeze point**: `postEntry` refuses NaN and the infinities (`double.finite` on the wire, `errChangeNotFinite`
for an in-process caller) and stores `change` **exact** — never rounded ([the-backend-never-rounds-money](../../business/order/context_decision.md#the-backend-never-rounds-money), 2026-11-06; it rounded to whole
rupiah before) — so every balance, report and metric below is a sum of exact doubles, equal to the log within the
tolerance. Nothing downstream rounds: the fold adds the posted change as it is, and `MetricData` / `MetricSearch` serve
the folded sums. `OrderSettlementList` tells an unrecorded sale by `abs(initial_total) < 0.00005` (`san_money.ZeroBelow`),
never `= 0`. Comparisons on these doubles use
`san_money.Equal` / `IsZero` (4 places), never `==` — the over-cancel check, the re-fold's *same figures* and its carry.
`SettlementLogPosted.change`/`order_balance`/`shop_balance` are doubles too; an event published while they were int64 still reads (protojson
quoted the number, which a double accepts).

### Every row keeps an order balance and a shop balance (settlement 00014)

[the-log-keeps-an-order-balance-and-a-shop-balance](../../business/settlement/context_decision.md#the-log-keeps-an-order-balance-and-a-shop-balance)
(2026-12-07). `SettlementEntry.balance` became **`order_balance`** (field 10, now `optional` — **unset on a shop
entry**) and gained **`shop_balance`** (field 18); `SettlementLogPosted` the same (`order_balance` 11, `shop_balance` 18).

| | |
| --- | --- |
| `order_balance` | the order's running position after the row — what the buyer paid minus what reached us (the gap in the profit). The order panel's running column; the old `balance`, same number |
| `shop_balance` | the shop's running total after the row over EVERY row of the shop, order rows and shop entries alike, **leaving out the estimate** (`initial_total`, `initial_total_cancel` and, since #497, the order's create deductions, which carry it unchanged) — the flow of money in the shop. Starts at 0 at the shop's first row |
| `shop_settlements.last_balance` | that shop balance now — one account for every shop with a row |
| the lock | every post locks its shop's account too: an order row AFTER its order's account, a shop row as before; `MoveOrderShop` locks both shops' accounts after the order's, in shop-id order. Measured on a busy shop (`post_entry_busy_shop_perf_test.go`: one 1 500-row import beside 600 order placements from four callers): the import ~3.5–4.3 → ~4.5–5.0 ms/row, an order placement's p50 ~5 → ~11 ms — the placements now queue on the shop's row behind the import's posts |
| a shop move | its rows of the non-estimate types move the money out of the old shop's balance and into the new one's by themselves; the estimate's rows carry each shop's unchanged |

### A shop row asks the shop — before the transaction

**Every shop-addressed row asks** (2026-11-18,
[settlement-and-expense-ask-the-shop-first](../../business/shop/context_decision.md#settlement-and-expense-ask-the-shop-first)):
whether the shop is the caller's team's — so no team opens, or writes on, another team's shop account. Another team's
shop, or one that never existed, answers **NotFound** — *"shop #N is not one of this team's shops"* — and nothing is
written (no row, no account). A CLOSED shop is answered and its money rows still post
([a-closed-shop-refuses-only-new-selling](../../business/shop/context_decision.md#a-closed-shop-refuses-only-new-selling)).
Who in the team may post is unchanged (the request's policy). An account another team opened before this check is not
re-homed: the shop's own team still meets PermissionDenied on it, and the team that opened it can add nothing new there.

[settlement-asks-the-shop-for-its-primary-cs](../../business/settlement/settlement_importer_decision.md#settlement-asks-the-shop-for-its-primary-cs):
the same answer names who a row the importer posts to a SHOP counts for, in the per-user report — the shop's primary
CS. Settlement asks the shop itself and writes the person on the row as `user_id`; the importer passes no person. **Its
one call into another service.**

```mermaid
sequenceDiagram
  participant I as the importer
  participant S as SettlementPost
  participant SH as ShopAccessCheck
  participant DB as postgres
  I->>S: a shop row, imported or by hand — under the poster's token
  S->>SH: team_id, shop_id, the actor — the same token, forwarded
  alt the team's shop, open or closed — and, for an imported row, a primary CS
    SH-->>S: the shop, primary_user_id
    S->>DB: the transaction — an imported row carries user_id, a row by hand counts for its actor
    S-->>I: created, or already there
  else not the team's shop, unknown, no answer, or an imported row with no primary CS
    SH-->>S: 0, NotFound or an error — HELD, not returned yet
    S->>DB: the transaction — the key looked up under the account's lock
    alt the key is stored — a retry
      S-->>I: already there — its user_id was settled when it was first written
    else a new row
      S-->>I: FailedPrecondition, NotFound or Unavailable — nothing written, the line is held
    end
  end
```

| | |
| --- | --- |
| which rows ask | every shop row — imported or by hand — asks whether the shop is the team's; only an IMPORTED one takes the primary CS as its `user_id` (a row by hand counts for its actor). An order row asks nothing: its shop comes from the order, which its own service checked |
| not the team's shop | another team's or an unknown shop is **NotFound** *"shop #N is not one of this team's shops"* (`SettlementServiceError.shop_not_the_teams`, which carries no id) — the same words for both, so the answer confirms no id. When the account already exists under another team, NotFound still wins over PermissionDenied |
| when | ⚠ **before** the transaction — never while the shop's account row is locked `FOR UPDATE`, or every post on the shop waits on the network |
| how | `ShopPrimary`, an interface settlement owns; the composition root answers it with a Connect client to `ShopAccessCheck` that forwards the caller's token (`san_auth.ForwardBearer`). A client, not the handler in-process: the shop lives in `selling_service`, which calls settlement on every placed order, so holding it would be a cycle — and the shop moving to its own service (the-shop-gets-its-own-service) changes only the adapter |
| a failed ask | a NEW row is **refused**, with the ask's reason — never a quiet fallback to the actor, which would count the row for the wrong person for good. ⚠ The failure is **held** until the transaction's idempotency check, so a RETRY of a stored row is answered from the ledger whatever the shop says: the retry this RPC absorbs, and the re-post that republishes a lost event, never depend on the shop being up |
| carried | `user_id` is on `SettlementLogPosted`, and the fold counts a shop row for it when set — a replay folds the person the row was written with, never asking again |
| the cost | one call per shop row (imported or by hand) — a whole Shopee file when no order is found, and a retry asks too. [The performance audit](../../../audits/services/settlement_service/performances/SettlementPost.md) finds it heavy by the N+1 rule. A cache per `(team, shop)` is its open question |

### The live-sale rules — read under the account's lock

| rule | why |
| --- | --- |
| a second `initial_total` is **refused** while one is live — unless it carries `reverses_id` | a second sale ADDS rather than replaces, and manual posting is the repair path ([a-missing-account-is-fixed-by-hand](../../business/settlement/context_decision.md#a-missing-account-is-fixed-by-hand)). Reverse first, then repost |
| a `deduction` comes only from `order_create_deduction`, which posts nothing else, and names an order | a figure the marketplace named at the order's creation — never typed, imported or synced |
| `SettlementPost` refuses source `order_create_deduction` whatever the type — a deduction, its reversal, a payout — before anything is read (`PermissionDenied`) | only the order's placement posts that source, and its cancel reverses it, both in-process (`PostEntry`); a later change on the marketplace shows as the payout's gap, never as a hand edit of the deduction |
| an `initial_total_cancel` may never exceed the live sale | the live sale would go negative and every screen would read a sale of less than nothing |
| `CancelSale` takes its amount FROM the live sale | a person may have corrected the sale since placement — cancelling the order's original figure would cancel the wrong number |
| the idempotency check runs BEFORE these rules | a retried cancel finds its own row, instead of being refused because the sale is now zero |

**Who may add the sale — checked before the lock, on the request alone.** A NEW `initial_total` (no `reverses_id`) from a
**selling admin** is refused with `PermissionDenied` before anything is read; its reversal is not. The sale figure is
authored by root, the administrator, the selling owner and CS, never the team admin
([initial-total-is-postable-by-cs-and-owners](../../business/settlement/context_decision.md#initial-total-is-postable-by-cs-and-owners)).
The policy admits the admin for every other type, so the `SettlementPost` handler narrows it by `san_auth.GetCallerRole`;
the order event's own opening row goes in-process (`PostEntry`) and is never asked. Pinned through the real access
interceptor by `order_settlement_acceptance_test.go` (acceptance order_settlement 12 and 14; 2026-12-01, #195).

### A reversal — the opposite, once (2026-11-07)

A row with `reverses_id` must name a row of the **same account** (an order's, or — `order_id IS NULL AND shop_id = ?` —
the shop's), carry **its type and the opposite amount** (`san_money.Equal(change, −reversed.change)`,
[a-correction-is-a-new-row](../../business/settlement/context_decision.md#a-correction-is-a-new-row)), and the row must
not be reversed already ([a-shop-entry-reverses-inline](../../technical/frontend/settlement_report_decision.md#a-shop-entry-reverses-inline):
*"a row already reversed shows so and offers no second Reverse"*). The last is read by `reverses_id`
(`settlement_logs_reverses_idx`, 00011) **under the account's lock**, so two reversals of one row under different keys
serialise and the second is refused (`TestRace_SettlementPost_AShopEntryIsReversedOnce`); the same key twice is the
first one's retry, answered by the idempotency lookup before any of this. Both ledgers' Reverse use the key
`reverse-<id>` — the order's ledger and Shop Entries.

### The event

`SettlementLogPosted` carries the **whole row** plus `order_created_by_user_id`. `event_id` is
`settlement-log:<log_id>`, so a retried publish collides in every consumer's dedup. A publish failure is
logged and never fails the post; re-posting the same `unique_id` republishes it.

### Errors

| code | when |
| --- | --- |
| `NotFound` | a shop row naming another team's shop or one that never existed — *"shop #N is not one of this team's shops"* (`shop_not_the_teams`), nothing written (2026-11-18) |
| `PermissionDenied` | a new `initial_total` from a selling admin · a cancel from a non-`order` source · the order account belongs to another team · a shop account another team opened before the shop was asked (not re-homed) |
| `FailedPrecondition` | a second live sale (`sale_already_open`) · a cancel exceeding the live sale (`cancel_exceeds_sale`) · `CancelSale` with nothing live (`ErrNothingToCancel`, `nothing_to_cancel`) · a reversal of a row already reversed (`already_reversed`) · an imported shop row on a shop with no primary CS (`no_primary_cs`) |
| `InvalidArgument` | a `change` that is NaN or infinite (`change_not_finite`) · unknown type or source (`unknown_settlement_type`, `unknown_source_type`) · a bad date (`bad_date`) · a NEW row naming a shop that disagrees with the account (`wrong_shop`; a retry of a row already written is answered first; an ORDER EVENT naming a shop the order was in before a recorded fix posts under the account's shop instead — see *A late order event lands on the moved account* and *A fix that comes before the account is kept*) · `reverses_id` naming nothing on this account (`reverses_unknown`) · a reversal that is not the reversed row's type and opposite amount (`reversal_not_opposite`) · a sale with no order (`initial_needs_order`) · a `deduction` with no order (`deduction_needs_order`) · a `system_adjustment` or a `withdrawal` on an order (`adjustment_is_shop_wide`, `withdrawal_is_shop_wide`) · a `unique_id` already used on another account (`unique_id_taken`) |
| `Internal` | the database |

Every refusal above — all but `PermissionDenied` and `Internal` — is typed: its English sentence as the message and
ONE `SettlementServiceError` case as the error's detail, the case named in brackets
([settlement_error.proto](../../../proto/warehouse/settlement/v1/settlement_error.proto),
[each-service-declares-its-refusals-as-one-error-oneof](../../technical/architecture/context_decision.md#each-service-declares-its-refusals-as-one-error-oneof)).

---

## order_service → settlement_service (cross-service, by event)

`selling_service` **never calls** settlement. It publishes the order's events, and settlement opens and cancels the
order's account from them on its OWN two push subscriptions
([settlement-opens-the-sale-from-the-order-event](../../business/settlement/context_decision.md#settlement-opens-the-sale-from-the-order-event)):
`settlement-order-placed` and `settlement-order-cancelled`, beside liability's on the same topics. Neither service
imports the other, and a settlement outage loses nothing — Pub/Sub delivers again.

```mermaid
sequenceDiagram
  participant CS as Customer Service
  participant O as selling_service
  participant B as Pub/Sub
  participant S as settlement_service

  CS->>+O: OrderCreate
  O->>O: write the order — created_by_user_id from the TOKEN, COMMIT
  O->>B: OrderPlaced — shop_id, platform_total, income_breakdown or none, actor_id, occurred_at = created_at
  O-->>-CS: order created, whatever settlement does
  B->>+S: push /event/settlement-order-placed/push
  alt no breakdown, platform_total above 0
    S->>S: PostEntry — initial_total, change = minus platform_total, key order-placed:ID
  else a breakdown, sub_total above 0
    S->>S: PostEntry — initial_total, change = minus sub_total, key order-placed:ID
    loop each non-zero line
      S->>S: PostEntry — deduction, source order_create_deduction, change = minus the amount, key order-create-deduction:ID:line
    end
  end
  opt the order's cancel is already kept — it arrived first, or while these rows were posted
    S->>S: the cancel's rows, as the cancel posts them — its keys, its day, its actor
  end
  S-->>-B: 200 — a redelivery finds its own row and returns it

  CS->>+O: OrderCancel
  O->>O: status cancel, stock back, COMMIT
  O->>B: OrderCancelled — shop_id, actor_id, occurred_at = the instant the cancel was written
  O-->>-CS: order cancelled
  B->>+S: push /event/settlement-order-cancelled/push
  S->>S: keep the cancel — order_settlement_cancels, the first one only, COMMITTED before any read
  S->>S: CancelSale — key hash of order, Jakarta act date, cancel
  loop each create deduction not yet reversed
    S->>S: PostEntry — its opposite, same type and source, reverses_id = it
  end
  S-->>-B: 200 — ErrNothingToCancel is an answer, not a failure
```

| | |
| --- | --- |
| **the order never waits on settlement** | [the-order-commits-without-settlement](../../business/settlement/context_decision.md#the-order-commits-without-settlement) — by construction now: it only publishes |
| **a settlement failure** | NACKs, so Pub/Sub redelivers, then the dead-letter topic. A lost publish is the accepted cost, repaired by hand ([a-missing-account-is-fixed-by-hand](../../business/settlement/context_decision.md#a-missing-account-is-fixed-by-hand)) |
| **twice** | the keys are derived from the order, so a redelivery collides with its own row (`Created: false`) and is ACKed |
| **`platform_total = 0` opens nothing** | 0 means NOT RECORDED. Placement refuses a 0 on both doors since selling `00022` ([platform-total-is-required-at-finalize](../../business/order/context_decision.md#platform-total-is-required-at-finalize)), so a new order never arrives with one — the skip stays as the guard for orders placed before that |
| **the cancel's key is the ACT's date** | [the-cancel-key-is-order-plus-act-date](../../business/settlement/context_decision.md#the-cancel-key-is-order-plus-act-date) — the event's `occurred_at`, the instant the cancel was written, so a redelivery after midnight produces the same key |
| **the creator** | the event's `actor_id` — `orders.created_by_user_id`, from `san_auth.GetIdentity` at placement — copied onto the account by the opening post and never again |
| **the deductions** | an order carrying the marketplace's breakdown opens on its `sub_total` and posts each non-zero line as a `deduction` row, source `order_create_deduction` (2026-12-21, #497, [the-create-deductions-are-sourced-order-create-deduction](../../business/settlement/context_decision.md#the-create-deductions-are-sourced-order-create-deduction)) — part of the ESTIMATE: the sign flipped as the Estimasi's, the shop balance unchanged, out of the metrics' `received` — and out of what reached the order: the account keeps their live sum, `deduction_total` (`00016`), so the list and the panel read `last_balance + initial_total + deduction_total`. Each line is its own post, so a delivery failing halfway is NACKed and the next writes only what is missing; a placement whose account was opened on `platform_total` before this build posts none. The cancel reverses each one not yet reversed, also when the sale was already taken down |
| **the handler** | `OrderSaleHandler` in [order_sale.go](../../../backend/services/settlement_service/settlement_v1/order_sale.go), one handler behind both routes, switching on the variant |
| **a late event after a shop fix** | both posts are ORDER EVENTS (`openSale` → `PostEntry` with source `order`, `cancelSale` → `CancelSale`) — the only event-driven posts into settlement that name a shop. One emitted before a fix of the order's shop and delivered after settlement applied the fix's move still names the old shop; it posts under the account's shop now when it names a shop the order was in before a recorded fix (2026-12-01, #217 — *A late order event lands on the moved account*, below — its proof selling's own move on the claims since #222). Its key is unchanged, so a redelivery finds its row |
| **a fix before the placement** | a fix can reach settlement before the placement opens the account (the two topics arrive in any order): the placement then opens the account under the latest fix's shop, not the shop it names (2026-12-02, #222 — *A fix that comes before the account is kept*, below) |
| **a cancel before the placement** | the placement and the cancel ride two topics with no ordering key ([ordering-is-each-services-job](../../technical/event_architecture/context_decision.md#ordering-is-each-services-job)), so the cancel can arrive first and find no live sale. Every cancel is KEPT first (`order_settlement_cancels`, `00017`, one row per order — its own committed statement, before it reads the live sale and the deductions); every placement reads it AFTER posting its rows and, when there is one, posts the cancel's rows itself: `initial_total_cancel` and each deduction's opposite, on the cancel's day, by the cancel's actor and flag, under the cancel's own keys. Either arrival order ends with the same rows, and one side always sees the other — the cancel finds the placement's rows, or the placement finds the kept cancel; whichever runs second meets the first's keys and writes nothing (2026-12-23, #549). A kept cancel is read only by a placement of the same team |
| **the order learns it opened** | after any committed `initial_total` on an order — this event, an opening by hand, an imported statement — `markOpened` tells the order service in-process (`OrderOpenedMarker` → `cmd/app_development/settlement_opened_marker.go` → `selling_v1.SettlementOpened`), which stamps `orders.settlement_opened_at` once with the row's `created_at` ([a-missing-account-is-found-by-its-opened-at](../../business/settlement/context_decision.md#a-missing-account-is-found-by-its-opened-at)). After the commit and never fatal, like the publish: a failed stamp leaves the order reading *not opened* — the safe side — and a re-post of the same unique_id (a redelivery does it) stamps it. OrderList's `settlement_not_opened` lists the orders still NULL |

```mermaid
sequenceDiagram
  participant B as Pub/Sub or a person
  participant S as settlement PostEntry
  participant O as selling SettlementOpened, in-process
  B->>S: initial_total for order N
  S->>S: account row FOR UPDATE, settlement_logs INSERT, COMMIT
  S->>S: publish SettlementLogPosted
  S->>O: order N, the row's created_at
  O->>O: UPDATE orders SET settlement_opened_at WHERE id = N AND settlement_opened_at IS NULL
  O-->>S: nil, or an error that is only logged
```

## An order's account moves with its shop — `MoveOrderShop` (2026-11-18)

[an-orders-shop-is-fixed-and-counted-on-the-day](../../business/order/context_decision.md#an-orders-shop-is-fixed-and-counted-on-the-day):
selling fixes an order's shop (`OrderShopUpdate`, [selling rpc.md](../selling_service/rpc.md#an-orders-shop-is-fixed--ordershopupdate-2026-11-18))
and publishes `OrderShopChanged`; settlement moves the order's account to the new shop on its OWN push subscription,
`settlement-order-shop-changed` (`OrderShopHandler` → `MoveOrderShop`, `settlement_v1/order_shop_move.go`). After it, the
new shop's statement posts onto the account — the importer's shop check
([a-file-with-another-shops-orders-is-refused](../../business/settlement/settlement_importer_decision.md#a-file-with-another-shops-orders-is-refused))
and `SettlementPost`'s shop check both meet the new shop.

```mermaid
sequenceDiagram
  participant B as Pub/Sub
  participant S as settlement MoveOrderShop
  participant DB as postgres

  B->>+S: OrderShopChanged - order, from and to shop, change id, the fix's instant
  S->>+DB: SELECT order_settlements FOR UPDATE - the lock every post on the order takes
  DB-->>-S: the account, or none yet
  opt no account yet (#222)
    S->>DB: the order's opening lock, then SELECT order_settlements FOR UPDATE again
  end
  S->>DB: MAX(change_id) of order_settlement_shop_moves for the order
  S->>DB: INSERT order_settlement_shop_moves - the claim, the account's move and the order's own, ON CONFLICT DO NOTHING
  alt claimed, an account on another shop, no later fix applied
    S->>DB: the order's sums per shop and type, every shop but the new
    S->>DB: INSERT a pair per type - minus under the old shop, plus under the new, source order, occurred_on the fix's day
    S->>DB: UPDATE the account - shop_id the new, last_balance the last row's
  else a redelivery, an older fix, already there, or no account
    S->>S: nothing moves
  end
  S-->>-B: 200
  S-)B: SettlementLogPosted per moving row - after commit, the reports fold them
```

| | |
| --- | --- |
| **the ledger is not edited** | its rows are immutable — a correction is a new row — so the move is a PAIR OF ROWS PER SETTLEMENT TYPE the order holds: the type's sum out of the old shop (−) and into the new (+). `unique_id` `order-shop-moved:<change>:<shop>:<type>`, `source_type` `order`, `occurred_on` the fix's Jakarta day, `posted_on` the day written, the fixer as actor (override stamped). The order's balance, live sale and creator are unchanged; only the account's `shop_id` moves |
| **the reports** | folded like every row: on the day they are posted the old shop's report takes the order's figures out (its close back by the order's balance), the new shop's takes them in; the person grain nets to nothing. Past days never change ([a-fact-counts-on-the-day-it-happened](../../business/order/order_statistic_metric_decision.md#a-fact-counts-on-the-day-it-happened)) |
| **once, in order** | `order_settlement_shop_moves` (00012), keyed by the fix's id: a redelivery inserts nothing and moves nothing; a fix whose id is below one already applied moves nothing (fixes of one order are serialised by selling's row lock, so ids ascend) — the account always ends on the order's latest shop. Since 00013 (#222) every claim also keeps the ORDER's own move as selling made it — `order_from_shop_id` / `order_to_shop_id`, from the event's `from_shop_id` / `to_shop_id` — whatever the account did (a fix sent with no from keeps the account's shop) |
| **no account yet** | nothing moves (the account's from = to = 0), but the claim keeps the order's move: the order event that then opens the account opens it under the latest fix's shop (#222, below). The fix takes the order's opening lock and reads the account again under it, so an opening at the same moment is either moved like any account or opens after the claim. A statement line or a person's post that opens it still opens it under the shop it names |
| **another team** | an account of another team under the order's id → PermissionDenied, nothing moved |
| **a retry under the old shop** | an order event redelivered after the move — its row already in the ledger under the old shop — is answered with its own row (`SettlementPost`'s shop check comes after the `unique_id` lookup); a NEW row naming the old shop is refused as the wrong shop — unless it is an ORDER EVENT (#217, below) |
| **the lock** | the order account's row, as every post; see [lock-order.md](../../../audits/services/settlement_service/concurrency/lock-order.md). With no account yet, the order's opening lock too (#222, below). Raced: a move against six statement lines naming either shop, and four redeliveries beside an older fix (`order_shop_move_race_test.go`); a move against the order's late cancel, delivered twice (`order_event_late_shop_race_test.go`); a fix against the placement with no account yet (`order_fix_before_account_race_test.go`) |
| **tests** | `order_shop_move_test.go`; end to end through the importer's own adapters in `cmd/app_development/order_shop_fix_import_test.go` (refused before the fix, `Done — 1 posted` after it) |

### A late order event lands on the moved account (2026-12-01, #217)

[an-orders-shop-is-fixed-and-counted-on-the-day](../../business/order/context_decision.md#an-orders-shop-is-fixed-and-counted-on-the-day)
(the 🔄 *A late order event lands on the moved account*): with a fix possible in every status (#211), a fix AFTER a
cancel can reach settlement first — its move applied, then the cancel's event, which still names the old shop. Refused
as the wrong shop, it was redelivered until it dead-lettered and the sale stayed open. Now an ORDER EVENT naming a shop
a recorded move took the account off posts under the account's shop — the same figures per shop and type, the same
balance, the sale closed, whichever arrived first.

| | |
| --- | --- |
| **which posts** | the order's OWN events, in-process: `PostEntry` from source `order` (`openSale`, topic `order-placed`) and `CancelSale` (`cancelSale`, topic `order-cancelled`) — `postOptions.orderEvent`. Never `SettlementPost`: the statement import (source `importer`, through the importer's adapter) and a person's post keep naming the account's shop or are refused, whatever source the request names ([a-file-with-another-shops-orders-is-refused](../../business/settlement/settlement_importer_decision.md#a-file-with-another-shops-orders-is-refused) unchanged) |
| **the proof** | since #222, `orderLeftShop` (`order_shop_move.go`): a claim of the order whose `order_from_shop_id` — selling's own move, kept on every claim — is the named shop, so the delivery order of the fixes no longer matters (A → B → C: an event naming A or B lands on C, B included when fix 2 came first and fix 1 was overtaken). A shop the order was never in is refused (`errWrongShop`). *(Until #222: `movedOffShop`, a chain of the ACCOUNT's applied moves from the named shop to the account's — it refused an overtaken fix's shop, which the order WAS in.)* |
| **where** | the one shared place `postEntry` decides `wrongShop`, under the account's lock — the lock every move takes. Read only on a mismatch |
| **the key** | unchanged. A redelivery finds its row whether it was written under the old shop before the move (answered as before) or under the account's shop after it |
| **the reports** | the late row is folded like every row — on the day it is posted, under the account's shop, `occurred_on` the act's own day. The totals match the other arrival order; only which shop's report shows the cancel on which day differs (cancel first: the old shop on the cancel's posting day, then out with the move on its day — move first: the new shop on the late cancel's posting day), as for any row posted late |
| **the cost** | `order_event_late_shop_perf_test.go` (`-tags perfaudit`, 10 000 accounts, 2 000 moved): the common case — the event naming the account's shop — 6 statements a call before and after, median 4.00 → 3.77 ms (old, new, new, old × 2 on one seed, one process: noise) and never reads the moves; a late event 7 statements, 4.49 ms, the moves read by `order_settlement_shop_moves_order_idx` (Index Scan, 0.11 ms) |
| **tests** | `order_event_late_shop_test.go` — both arrival orders end the same; a late placement; A → B → C and A → B → A → C; an overtaken fix; a shop never on, a chain that does not lead to the account's shop, the statement and a person's post (wire, any source) all still refused. Raced in `order_event_late_shop_race_test.go` (both orders hit, no deadlock) |

### A fix that comes before the account is kept (2026-12-02, #222)

[an-orders-shop-is-fixed-and-counted-on-the-day](../../business/order/context_decision.md#an-orders-shop-is-fixed-and-counted-on-the-day)
(the 🔄 *A fix that comes before the account is kept*): a fix A → B can reach settlement BEFORE the placement opens the
order's account — the fix and the placement arrive on different topics, in any order. The fix then moved nothing and
kept nothing, and the placement (naming A) opened the account under A for good: B's statement refused, the reports
counting A. And with two fixes delivered out of order (fix 2, B → C, before fix 1, A → B), a cancel emitted between
them named B, a shop the account never was on — refused until it dead-lettered. Now every fix is kept as selling made
it, and selling's history decides.

```mermaid
sequenceDiagram
  participant F as OrderShopChanged A to B
  participant P as OrderPlaced naming A
  participant S as settlement
  participant DB as postgres

  F->>+S: MoveOrderShop
  S->>DB: no account - the order's opening lock, the account read again - still none
  S->>DB: INSERT the claim - account 0 to 0, order A to B
  S-->>-F: 200 - nothing moved, the fix kept
  P->>+S: PostEntry, source order
  S->>DB: INSERT the account ON CONFLICT DO NOTHING - created, under A
  S->>DB: the order's opening lock, then the latest fix's order_to_shop_id - B
  S->>DB: UPDATE the account's shop to B
  S->>DB: the event names A, the account is on B - A is a fix's order_from_shop_id
  S->>DB: INSERT initial_total under B, keyed order-placed:ID as ever
  S-->>-P: 200
```

| | |
| --- | --- |
| **kept** | every claim keeps the order's own move (`order_from_shop_id` / `order_to_shop_id`, 00013) beside the account's applied move, whatever the account did. Claims written before 00013 were filled from the account's from / to; one written with no account holds 0 / 0 = unknown |
| **the opening** | the post that OPENS an order's account (its insert created the row) from an ORDER EVENT (`postOptions.orderEvent`) opens it under the latest fix's `order_to_shop_id` (largest `change_id`, `openUnderLatestFix`) instead of the shop the event names — no moving rows: the fix already happened. No fix kept (the common placement): the account stays as inserted |
| **a late event** | an order event naming a shop the account is not on lands on the account's shop when the named shop is any claim's `order_from_shop_id` (`orderLeftShop`, the one shared check where `postEntry` decides `wrongShop`, on a mismatch only, under the account's lock); otherwise `errWrongShop` as before. The opening placement goes through it too: one naming a shop no recorded fix left yet (fix 1 still in flight) is refused, its account rolled back, and opens under the last fix once fix 1 is in |
| **never for** | the statement import and a person's `SettlementPost`: an account they open is opened under the shop they name, and they still name the account's shop or are refused ([a-file-with-another-shops-orders-is-refused](../../business/settlement/settlement_importer_decision.md#a-file-with-another-shops-orders-is-refused) unchanged). Keys unchanged |
| **the lock** | with no committed account row to lock, a fix finding no account and an order event whose insert created the account take the order's opening lock — `pg_advisory_xact_lock(hashtextextended('settlement-order-opening:<order>', 0))`, `lockAccountOpening` — and the fix reads the account again under it. Either the claim commits first and the placement opens under its shop, or the placement commits first and the fix moves the account like any. No deadlock: the opening's uncommitted row is visible to no one, so the fix never waits on it while holding the lock. Every other post, and every move of an existing account, takes no new lock |
| **the cost** | `order_event_late_shop_perf_test.go` (`-tags perfaudit`, same seed, one process): the common case 6 statements a call, as before #217, and never reads the claims nor takes the opening lock; the opening placement 6 → 8 statements (the opening lock, the latest fix by `order_settlement_shop_moves_order_idx`, Index Scan Backward), 2.32 → 2.86 ms against the same opening with no rule; an opening under a kept fix 10 statements, 3.81 ms (the shop update, the history read) |
| **tests** | `order_fix_before_account_test.go` — the fix before the placement (opens under B, B's statement imports, A's refused, the cancel naming A lands on B); two fixes before it in either delivery order (opens under the last); out-of-order fixes with a cancel naming B or A (lands on C, as in order); a shop never in refused, a placement before the fix that left its shop refused and rolled back; the import and a person's post unchanged; the push handler keeps selling's move. Raced and interleaved in `order_fix_before_account_race_test.go` (the fix and the placement at once, both orders hit; the fix landing while the placement opens, and the placement opening while the fix is claimed — each shown to block on the lock) |

---

## The fold — `/event/settlement-fold/push`

One HTTP push route, mounted directly (not a Connect RPC). ⚠ It authenticates nobody, by decision
([the-event-webhook-is-open](../../business/settlement/context_decision.md#the-event-webhook-is-open)) — a
forged event can only corrupt a projection the replay rebuilds. Restrict the path at the ingress.

```mermaid
flowchart TD
  s(("push")) --> v{"variant is SettlementLogPosted?"}
  v -->|"no"| ack[/"200 — nothing here handles it"/]
  v -->|"yes"| tx["BEGIN"]
  tx --> lock{"process_event_lock, FOR SHARE"}
  lock -->|"on, under a minute old — or unparseable"| e5[/"500 — redelivered later"/]
  lock -->|"off, or on past its one-minute lease — a dead replay, logged once"| claim{"INSERT settlement_event_logs ON CONFLICT DO NOTHING"}
  claim -->|"0 rows — already folded"| c1["COMMIT"] --> ok[/"200"/]
  claim -->|"1 row"| adv["advisory lock — shop THEN user"]
  adv --> sd["shop day upsert, later days shifted, state rewritten"]
  sd --> ud["user day upsert, later days shifted, state rewritten, last_day raised"]
  ud --> c2["COMMIT"] --> ok
  sd -.->|"any error"| rb["ROLLBACK — the claim goes with it"] --> e5
```

| | |
| --- | --- |
| **the day** | the event's `posted_on`, as stored — never re-derived from an instant |
| **the user** | the order's creator for an order row, the actor for a shop row |
| **the lock order** | shop then user, always — one event touches both tables and a mixed order deadlocks under load |
| **an unknown settlement_type** | returns an error, so it dead-letters where a person sees it, rather than being dropped |

---

## AnalyticReplayCompute — `[ROOT, ADMIN]`

```mermaid
sequenceDiagram
  participant D as developer
  participant S as settlement_service
  participant G as Pub/Sub
  participant DB as postgres

  D->>+S: AnalyticReplayCompute — start_date
  S->>+G: read the subscription's replay window
  G-->>-S: topic retention, or subscription retention if it retains acked
  S->>S: start_date before the window's first whole Jakarta day? REFUSE, naming the window
  S->>+DB: process_event_lock FOR UPDATE — take it if off, or on past its one-minute lease
  DB-->>-S: taken with its updated_at, or refuse
  S->>+G: can it seek at all? learnt once, by a probe seek to now
  G-->>-S: yes, or Unimplemented (the local emulator) - REFUSE, nothing deleted, lock released
  S->>+DB: one transaction — DELETE day at or after start from the two daily tables and settlement_event_logs, then last_day of every person state the cut reached = MAX(day) left
  DB-->>-S: counts
  S->>+G: seek settlement-fold to start_date 00:00 WIB
  G-->>-S: accepted
  S->>DB: process_event_lock back to false — only if it is still the one taken, by updated_at
  S-->>-D: status started, with the counts
  G-)S: redelivered events arrive at the fold over the following minutes
```

| refused when | |
| --- | --- |
| the window cannot be read (`retention_unreadable`) | a guard that guesses deletes days nothing can rebuild — [the-replay-is-bounded-by-the-subscription-retention](../../business/settlement/context_decision.md#the-replay-is-bounded-by-the-subscription-retention) |
| the window is zero (`retention_empty`) | a seek would deliver nothing, and the replay would only delete. The local Pub/Sub emulator always lands here: it reports no topic retention |
| `start_date` is older than the window (`outside_retention`, naming the earliest day and the start) | older damage is repaired with a `system_adjustment` |
| the lock is already held (`replay_lock_held`; a lock value it cannot read: `event_lock_unreadable`) | another replay, under a minute old — past that it is a dead replay's and is taken over ([a-dead-replays-lock-expires-after-a-minute](../../business/settlement/meta_context_decision.md#a-dead-replays-lock-expires-after-a-minute)) |
| the broker cannot seek (`broker_cannot_seek`) | the local Pub/Sub emulator answers a seek with *Unimplemented* on an ordered subscription — every fold's is — so a cleared range would never come back. The broker learns it ONCE, by a probe seek to now, and keeps the answer; it is asked last, under the lock, right before the delete, because a seek to now is a real seek on a broker that can seek — the replay's own seek to `start_date` follows at once, and the two together are that seek alone (backlog #341, [the-replay-seeks-the-broker](../../business/settlement/context_decision.md#the-replay-seeks-the-broker)) |

⚠ **"started", never "done"** — the seek is asynchronous. ⚠ The state tables are not in the delete: they
are derived from the newest daily row on every fold, so each redelivered event re-derives them. The one exception is
`user_settlement_reports.last_day`: the fold only RAISES it, so the replay's transaction recomputes it as `MAX(day)` of
the daily rows it left, for every person state at or after `start_date` — NULL for a person cut to no day, until the
redelivery raises it ([the-person-list-reads-the-last-day-from-the-user-report](../../business/settlement/context_decision.md#the-person-list-reads-the-last-day-from-the-user-report)).

## AnalyticMaintenanceRun — `[ROOT, ADMIN]`

Deletes dedup rows **received** more than 45 days ago. It does **not** take the lock: it deletes old rows
while a live fold inserts a new one, and the two cannot conflict.

---

## The reads

`OrderSettlementList` follows the guideline's list shape — `ids` carries the ranking, map-slices carry
the data. **Sorted worst-loss-first by default**, and the totals are the **whole filtered set**, not the
page.

| sort | SQL (`DESC` shown — the default) |
| --- | --- |
| `LOSS` | `(initial_total = 0), last_balance ASC, order_id DESC` — loss is `−last_balance`, so its DESC is the balance's ASC |
| `INITIAL_TOTAL` | `(initial_total = 0), initial_total DESC, order_id DESC` |
| `RECEIVED` | `(initial_total = 0), (last_balance + initial_total + deduction_total) DESC, order_id DESC` — what reached the order, the create deductions left out (`00016`) |
| `ORDER_ID` | `order_id DESC` — an id is real whether or not the sale was recorded |

- The direction is the **named measure's**; `UNSPECIFIED` is `DESC`.
- An **unrecorded sale** (`initial_total = 0`) sorts **last** under every money measure, either way, and is
  **left out of both sums** — its balance is payout with nothing to measure against. `total_unrecorded`
  counts it.
- `order_id` breaks ties, so equal rows keep one order across pages. `OrderSettlementDetail` returns the log **oldest first and unpaginated** — it grows with one order's
activity — and an order with no account is **`NotFound`** (`SettlementServiceError.no_account`), never a zeroed row.

### The tab row — `filter.tab` (2026-12-01, #212)

`OrderSettlementListFilter.tab` (`OrderSettlementListTab`, `defined_only`) is the list's tab row
([the-settlement-list-prototype-is-accepted](../../technical/frontend/order_settlement_decision.md#the-settlement-list-prototype-is-accepted)).
It narrows the SAME filtered query, so the **count, the page and the sums** all read it; the sort, the scope and the
other filters are unchanged. Besides *Semua* an order sits in at most one tab, checked in this order — ONE SQL rule,
`tabClause` in `settlement_list.go`:

| tab | SQL added to the list's `WHERE` |
| --- | --- |
| `UNSPECIFIED` — *Semua* | nothing — the list's old SQL, byte for byte |
| `UNRECORDED` — *Tanpa harga jual* | `NOT (abs(initial_total) >= ZeroBelow)` — no recorded sale |
| `AWAITING` — *Belum cair* | a recorded sale AND `NOT paidOut` |
| `MINUS` — *Penyesuaian minus* | a recorded sale AND `paidOut` AND `last_balance <= −ZeroBelow` |
| `PLUS` — *Penyesuaian plus* | a recorded sale AND `paidOut` AND `last_balance >= ZeroBelow` |

A balance zero within `san_money.ZeroBelow` is in *Semua* only. **`paidOut`** — a PAYOUT is a live `fund` row of the
order: `EXISTS` a `settlement_logs` row with the order's id **and team**, `settlement_type = 'fund'`, `reverses_id IS
NULL` (not itself a reversal) and no row whose `reverses_id` is its id (not reversed). A payout reversed in full is
no payout — the order is back in *Belum cair*; any other entry (an ads fee) is not a payout.

⚠ **The team equality is for speed, not for the answer** (an order's rows are its account's team's). The planner turns
the `EXISTS` into a hash semi/anti join; without `fund.team_id = order_settlements.team_id` its hash side is EVERY
team's payout rows. Measured (`settlement_list_tab_perf_test.go`, `-tags perfaudit`; 100 000 orders a team, two teams,
~260 000 log rows each; EXPLAIN ANALYZE, median of 3) — without → with the equality: *Belum cair* count 240 → 102 ms,
sums 239 → 110 ms; *plus* count 245 → 119 ms; *minus* count 231 → 204 ms. The whole call (count + sums + page, wall
median, page 1): *Semua* 105 ms (its SQL unchanged); *Belum cair* 766 → 374 ms, *minus* 614 → 544 ms, *plus* 438 →
283 ms, *Tanpa harga jual* 93 ms; one shop over a month, every tab ≤ 110 ms. An `OFFSET 0` fence (a per-order probe) took
21–25 s. A partial index of the payout rows `(team_id, order_id, id) WHERE settlement_type = 'fund' AND reverses_id IS
NULL` cut the tabs' statements a further 1.1–2.5× (*plus* count 119 → 46 ms) — **not built**: the plan works without
it and its cost on `settlement_logs`' writers was not measured.

### An order's ledger names its actors — `OrderSettlementDetail` (2026-11-21)

A manual row's badge reads *Manual · \<who typed it\>* ([the-source-is-a-badge](../../technical/frontend/order_settlement_decision.md#the-source-is-a-badge)),
so the detail fills every entry's `actor_name`, as `ShopSettlementEntryList` does — through the same `UserNames` seam
(`UserByIDs`, in-process), never settlement reading the users table.

```mermaid
sequenceDiagram
  participant P as Order page — the ledger
  participant D as OrderSettlementDetail
  participant DB as settlement_logs
  participant U as user read (in-process)
  P->>D: team, order
  D->>DB: the account (order_settlements)
  D->>DB: the whole log, id ASC
  D->>U: names of the log's distinct actors (0 left out) — ONE call
  D-->>P: settlement, entries (actor_name filled)
```

| | |
| --- | --- |
| lookup | ONE `UserNames` call per answer over the log's distinct non-zero `actor_id`s — never one per row; none when every row is the system's (actor 0) |
| an unknown id | a user the read no longer knows (removed) comes back absent: the row keeps its `actor_id` and an empty `actor_name`, and the screen falls back to the id (`Manual · 64`) — the behaviour before names were filled |
| the read is down | `Unavailable`, as `ShopSettlementEntryList` answers |
| other rows | an Order or Import row carries its OWN actor's name; its badge draws no name (`SettlementSourceBadge`, `OnlyManualCarriesAName`) |

`SettlementPost`'s answer still leaves `entry.actor_name` empty: no screen draws it (the ledger re-reads the detail after
a post), and the importer posts one call per statement line, so naming it there would add a user read per imported line.

### A shop's own rows — `ShopSettlementEntryList` (2026-11-07)

Shop Entries ([the-shop-entries-page-is-accepted](../../technical/frontend/settlement_report_decision.md#the-shop-entries-page-is-accepted)):
the rows addressed to a shop and no order ([an-entry-names-an-order-or-a-shop](../../business/settlement/context_decision.md#an-entry-names-an-order-or-a-shop)).
The settlement read set, `use_scope` on `team_id`; the root team reads every team's, as `scopeOf`.

```mermaid
sequenceDiagram
  participant S as Shop Entries
  participant L as ShopSettlementEntryList
  participant DB as settlement_logs
  participant I as importer (in-process)
  participant U as user read (in-process)
  S->>L: team, shop, kinds, posted_from..posted_to, page
  L->>DB: COUNT, Σ change but withdrawals, −Σ withdrawals (the whole filtered set)
  L->>DB: the page, posted_on DESC, id DESC
  L->>DB: reversals of the page (reverses_id IN page)
  L->>I: StatementLinesBySettlementLogIds(team, imported ids)
  L->>U: names of the posters and uploaders
  L->>DB: Σ shop_settlements.last_balance (the team's shops, or the one picked)
  L-->>S: ids, rows (entry, reversed_by_id, statement), page_info, totals, total_shop_balance
```

| | |
| --- | --- |
| rows | `order_id IS NULL`, the team's (`settlement_logs_shop_rows_idx (team_id, posted_on DESC, id DESC) WHERE order_id IS NULL`, 00011) |
| filters | `shop_id` (0 = every shop), `settlement_types` (empty = all eleven; the sale and its cancel are refused — never a shop row), `posted_from` / `posted_to` — the LEARNED day, a Jakarta `DATE`, inclusive ([posted-on-buckets-the-report](../../business/settlement/context_decision.md#posted-on-buckets-the-report)) |
| totals | `page_info.total_items` = Entries; `total_received` = Σ change of every row but withdrawals; `total_withdrawn` = −Σ withdrawals — over the filtered set, never the page ([the-report-headline-is-position-to-date](../../technical/frontend/settlement_report_decision.md#the-report-headline-is-position-to-date)) |
| the shop balance | `total_shop_balance` (6, 2026-12-07, #289, [shop-entries-show-the-shop-balance](../../technical/frontend/settlement_report_decision.md#shop-entries-show-the-shop-balance)) = Σ `shop_settlements.last_balance` over the picked shop, or every shop of the scope (the root team: every team's) — today's balance, **never narrowed by the kind, the window or the search**. Each row's `entry.shop_balance` is its own shop's after it. One more statement (`shop_settlements_team_idx`; the primary key for one shop): 0.5 ms for a team of ~1 000 shops, 0.9 ms for the root team over ~4 000 — 3 → 4 queries a page, the RPC's wall within the run's noise (`shop_settlement_entry_list_perf_test.go`, before/after on one seed) |
| a row | the `SettlementEntry` (`actor_name` resolved), `reversed_by_id` (0 = not reversed), and `statement` — the importer's line that POSTED it (file id, platform, period, sheet, description, ref, reason `SHOP_LINE` / `NO_ORDER` / `SEVERAL_ORDERS`, found orders, uploader + name); unset for a hand row |
| seams | `StatementSources` → the importer's `StatementLinesBySettlementLogIds`, `UserNames` → `UserByIDs` — both in-process (`cmd/app_development/settlement_shop_entries.go`); settlement reads neither service's tables |

Five queries a page (count+sums, page, reversals, the importer's lines, the names): 1.7 ms at 200 000 log rows a team
(5 000 shop rows), 68 ms without the partial index — `shop_settlement_entry_list_perf_test.go` reads both plans. Not
heavy; no write-up. **Reverse** is SettlementPost of the opposite row (above).

#### The search — `filter.q` (2026-12-07, #286)

[shop-entries-search-the-reference](../../technical/frontend/settlement_report_decision.md#shop-entries-search-the-reference):
what the Reference column shows is what `q` finds — the row's `note` (an imported or synced row's note IS its statement
description) or the order ref of the line that posted it to the shop (`no_order` / `several_orders`), which only the
importer holds. Case-insensitive, part of the text (`ILIKE`, a typed `%` / `_` escaped), trimmed; empty = the read
above, byte for byte. It narrows the count, the sums and the page alike, beside every other filter.

```mermaid
sequenceDiagram
  participant S as Shop Entries
  participant L as ShopSettlementEntryList
  participant I as importer (in-process)
  participant DB as settlement_logs
  S->>L: team, shop, kinds, window, q
  L->>I: SettlementLogIdsByOrderRef(team, shop, q)
  I-->>L: the rows whose posting line's ref holds q
  L->>DB: COUNT and sums WHERE note ILIKE q OR id IN those rows
  L->>DB: the page, same filter
  L-->>S: ids, rows, page_info, totals of the searched rows
```

| | |
| --- | --- |
| the ask | ONE per read, before the two reads share its answer, under the request's team and shop (`StatementSources.SettlementLogIDsByOrderRef` → `cmd/app_development/settlement_shop_entries.go`); none for an empty `q` |
| the filter | `note ILIKE '%q%' ESCAPE '\'` alone when the importer named nothing, else `(note ILIKE … OR id IN (SELECT unnest(CAST(? AS bigint[]))))` — one bound array, a `hashed SubPlan` whether the cached plan is custom or generic |
| the cost | importer 52–71 ms, list +0–4 ms for a ref or a word at a year's volume; the importer's broad answer (a two-character part every ref shares, ~100 000 ids) costs the list 60–110 ms — [audits/…/ShopSettlementEntryList.md](../../../audits/services/settlement_service/performances/ShopSettlementEntryList.md) |

### Who a USER filter offers — `SettlementPersonList`

The Analytic screen's *created by* field over a settlement metric
([a-who-filter-lists-the-people-on-its-rows](../../business/user/context_decision.md#a-who-filter-lists-the-people-on-its-rows)):
one row per person of `user_settlement_reports` in the team (`user_id <> 0`, `last_day IS NOT NULL`), ordered by its
`last_day` — the newest day the person has a daily row on, kept by the fold and the replay
([the-person-list-reads-the-last-day-from-the-user-report](../../business/settlement/context_decision.md#the-person-list-reads-the-last-day-from-the-user-report))
— newest first, the id breaking a tie, paged like `OrderCreatorList`. The root team reads every team's, as `scopeOf`:
a person once, at `MAX(last_day)` over their teams.
MetricData's roles exactly ([whoever-reads-a-list-may-filter-it](../../business/user/context_decision.md#whoever-reads-a-list-may-filter-it)).
Former and suspended people stay. Two queries over one row per (person, team), never the daily rows —
[audit](../../../audits/services/settlement_service/performances/SettlementPersonList.md). The screen unions it by id with
selling's `OrderCreatorList` when order and settlement metrics share the table (`features/analytic/people.ts`).

### The reports — `MetricSearch` / `MetricData`

Two metrics through the analytic pattern ([rpc_provide.md](../../business/analytic/rpc_provide.md)), in
[settlement_analytic.proto](../../../proto/warehouse/settlement/v1/settlement_analytic.proto): `metrics/settlement` —
sales, received, withdrawn, gap, take rate, position to date — and `metrics/settlement/types`, the ten types that make
up received ([settlement-serves-its-headline-and-its-breakdown](../../business/settlement/context_decision.md#settlement-serves-its-headline-and-its-breakdown)).

```mermaid
sequenceDiagram
  participant S as screen
  participant A as SettlementAnalyticService
  participant D as daily report tables
  S->>A: MetricSearch — group, filters, one sortable field, a page
  A->>A: tableOf — the shop table, the person table, or refuse a shop with a person
  A->>D: one statement — every key's figures, ranked, limit + 1
  A-->>S: the keys, has_next
  S->>A: MetricData — the same filters, those keys, the metric ids
  A->>D: one statement — every field of both metrics
  A-->>S: one answer per asked metric, every asked key — and as_of_unix, the newest claim in settlement_event_logs
```

| | an id — `SHOP`, `TEAM`, `USER` | a period — `DAILY` … `YEARLY` | `SUMMARY` |
| --- | --- | --- | --- |
| table | the shop table; the person table for `USER` or a `USER` filter ([one-settlement-metric-reads-both-tables](../../business/settlement/context_decision.md#one-settlement-metric-reads-both-tables)) | the same | the same |
| keys | every id with a row up to the window's end — a quiet one still ranks. Id 0 (no one recorded) left out | every period of the window, quiet ones included | none |
| movement | Σ over the window | Σ over the period clipped to the window | Σ over the window |
| `position_to_date` | −Σ change over every row of the key up to the window's end — the running sum, `close(D)` by its definition ([the-carry-materialises-the-day-boundary-position](../../business/settlement/context_decision.md#the-carry-materialises-the-day-boundary-position)) | the same, at the clipped period's end: Σ change before the page's first day read once, then each day's change in date order — a period outside the window is zero | at the window's end |
| `take_rate` | gap ÷ sales of the key's own sums; unset with no sale. Sorts, ranking only the keys that sold at least Rp 1.000.000 in the window; the rest follow in key order ([a-take-rate-ranks-above-one-million-of-sales](../../business/settlement/context_decision.md#a-take-rate-ranks-above-one-million-of-sales)) | the same, each period its own sales | the same |
| the range | at most 366 days on every group, both ends counted ([a-metric-reads-at-most-a-year](../../business/analytic/rpc_provide_decision.md#a-metric-reads-at-most-a-year)) | the same — so the 260 weeks · 60 months · 20 years span caps below it no longer bind | the same |
| scope | the team, or every team from the ROOT team — so `TEAM` crosses teams only for ROOT and ADMIN | the same | the same |

`measureSQL` (`metric_shared.go`) is THE definition of every field: the fill selects it and the search orders by it,
so the ranking and the numbers beside it cannot disagree, and `received` is Σ the by-type fields by construction.

| error | when |
| --- | --- |
| `InvalidArgument` | a shop and a person in one request (`SettlementServiceError.shop_and_person`; the rest are the generated reads' `san_metric` refusals) · a metric or field this service does not serve, or a field that cannot sort · a filter or group a metric does not list · a missing date range · a period key that is not its period's first day · a time-group search over the span cap |

✅ **Not heavy since 2026-11-05** — the position is ONE running sum (`timeBase`: `carried` once, `days` once,
`SUM(change) OVER (ORDER BY day)`; `idBase`: one hash aggregate per key), the shape financial_account's series took
([the-balance-series-is-a-running-sum](../../business/analytic/rpc_provide_decision.md#the-balance-series-is-a-running-sum)).
A page of 20 days 273 → 12.5 ms, 200 days 1 596 → 41 ms, 200 shops 233 → 32 ms, the shop ranking 143 → 14 ms — see
[MetricData](../../../audits/services/settlement_service/performances/MetricData.md) and
[MetricSearch](../../../audits/services/settlement_service/performances/MetricSearch.md), both resolved. The reads take the
position from `change`, not from the stored `close_balance`; the two differ only where a carry has drifted.

### The create deductions as one figure — `SettlementDeductionTotal` (#504)

The deductions a marketplace names in an order's breakdown are posted at the placement as `deduction` rows (source
`order_create_deduction`) and reversed by opposite rows on the cancel
([the-create-deductions-are-sourced-order-create-deduction](../../business/settlement/context_decision.md#the-create-deductions-are-sourced-order-create-deduction)).
Neither metric serves them — `received` is money that moved, a deduction part of the estimate — so the financial
report's **Biaya marketplace** reads them here (owner A, 2026-12-21: the profit of an order with its breakdown is what it
pays out — Order C: Penjualan 100.000, Biaya marketplace 12.000).

| | |
| --- | --- |
| rows | the team's rows of `shop_settlement_daily_reports` in `[from, to]` — the SAME rows `metrics/settlement` grouped by `SUMMARY` sums for `sales` (`timeBase`), so the figure and Penjualan's agree: both by `posted_on`, both lagging the fold alike |
| figure | `0 − Σ deduction`: the column holds the log's sign (Biaya Platform −8.000 posts +8.000), the answer the marketplace's (−12.000), as `OrderSettlement.deduction_total`. Never `−SUM` nor `SUM(−deduction)`: the fold nets an order placed and cancelled on one day into a row of 0, and −0 would draw as "-0" |
| a cancel | its opposite rows net the placement's — on the cancel's posted day, as `sales` takes the sale back |
| scope | the team's own rows (`shop_settlement_daily_reports_team_day_idx`); the root team holds no order, so its own reads 0 |
| roles | MetricData's — Root, Administrator, a selling team's owner, admin, CS; a read (`NO_SIDE_EFFECTS`) |
| the window | both ends inclusive, any length — one number bounded by the team's report rows (one per shop and day), so the report asks it ONCE for Laba ditahan's seven-year window, where the metric is chunked by year |
| errors | `InvalidArgument` — a day that is not one (`bad_date`, checked by the handler: an in-process call has no validator), a `to` before `from` (`window_backwards`) |

Cost: one index aggregate — [audit](../../../audits/services/settlement_service/performances/SettlementDeductionTotal.md).

### The day re-fold — `DayRefold` (not an RPC)

The operator's repair, `san report refold` ([docs/tools/san.md](../../tools/san.md#report-refold),
[a-wrong-day-is-refolded-from-the-log](../../business/settlement/context_decision.md#a-wrong-day-is-refolded-from-the-log)):
one scope's day of a report rebuilt from that day's `settlement_logs` — `settlement-shop-daily` by shop, or
`settlement-user-daily` by person ([the-person-report-refolds-too](../../business/settlement/context_decision.md#the-person-report-refolds-too)).
An in-process method of the service (`settlement_v1/day_refold.go`), like supplier's backfill fold — no wire contract, no
policy.

```mermaid
sequenceDiagram
  participant OP as san report refold
  participant R as DayRefold — one transaction
  participant F as the fold — a redelivery or an event in flight
  OP->>R: report, a shop or a person, day
  R->>R: process_event_lock FOR SHARE, the scope's log rows of the day with their claims
  R->>R: claim the LOST rows — unclaimed and over an hour old
  F-->>R: a fold claiming the same row waits on that claim, then folds nothing
  R->>R: advisory settlement-shop or settlement-user per team, then re-read the claims
  R->>R: replace the day's row from the claimed rows
  R->>R: shift every later day's open and close by how far the day's close moved
  R->>R: re-derive the state row — close, and the person's last_day
  F-->>R: a row in flight — unclaimed and young — is left out and folded after the commit
  R-->>OP: before and after per team, the shift, counted, claimed, in flight, the other report's scopes now short
```

| | |
| --- | --- |
| the scope's rows | shop: `l.shop_id`. Person: the one the fold counts the row for — the order's creator (`order_settlements.created_by_user_id`) on an order row, `user_id` (an imported row's primary CS) on a shop row, else `actor_id` |
| what counts | every claimed row (the fold's claim, or another re-fold's) + every unclaimed row over an hour old, which it claims; a younger unclaimed row is in flight |
| the later days | **shifted** by the day's new close − the close they carried from (the stored close, or the open when the day had no row) — `shiftLaterDays`, the fold's own statement for a late event ([a-refold-shifts-the-later-days](../../business/settlement/context_decision.md#a-refold-shifts-the-later-days)). Their movement is untouched |
| the state row | `deriveState`, the fold's statement, after the shift; the person's `last_day` is recomputed (a re-fold can remove the newest day). A scope left with no row reads close 0 and `last_day` NULL |
| one claim, two reports | a claimed lost row is in THIS report only — the claim stops its redelivery, so the result's `Short` names the other report's scopes and `san` prints their re-fold commands |
| a carry already off | `NextGap`: the next row's open minus this day's close after the shift — non-zero only where that row was already broken; re-folding it closes the gap |
| idempotent | a row equal to the log is not written; a second run shifts nothing (0 difference) |

The reads take the position from the running sum of `change` regardless (above); the shift keeps the stored carry — what
a later fold opens a new day from — true as well.

## The override stamp on the reads — the "by Root team" badge (built 2026-11-11)

[an-override-shows-a-platform-badge](../../business/user/context_decision.md#an-override-shows-a-platform-badge), accepted as
[the-override-badge-is-accepted-as-by-root-team](../../business/user/context_decision.md#the-override-badge-is-accepted-as-by-root-team):
every read a screen names a person from now carries the record's own `is_override` (stamped at the write by
`san_auth.IsOverride`, [an-override-is-stamped-in-every-service](../../business/user/context_decision.md#an-override-is-stamped-in-every-service)),
and the screen draws the shared `ActorName` / `RootTeamBadge` beside the person. Never sent by a caller; a row from
before the column reads false.

| read | field | read from | performance |
| --- | --- | --- | --- |
| `ShopSettlementEntryList`, `OrderSettlementDetail` (and `SettlementPost`) | `SettlementEntry.is_override` (17) | `settlement_logs.is_override`, same row | nil |
| `ShopSettlementEntryList` | `ShopEntryStatement.uploaded_by_is_override` (12) — the statement's upload | the importer's `uploaded_files.is_override`, through the existing in-process seam (`StatementLine.UploadedByIsOverride`, `cmd/app_development/settlement_shop_entries.go`) | nil — one more column of the file row the seam already joins |
