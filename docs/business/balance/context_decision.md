# Decisions — `balance_context.md`

What the owner settled, recorded before it is acted on. **Append-only** — a decision that is later
reversed is renamed and its references grepped (RULE 12), never quietly edited away.

| decision | what it decided |
| --- | --- |
| [no-overdue-only-the-threshold](#no-overdue-only-the-threshold) | there is **no settlement cycle, no due date and no overdue state**. The debt threshold is the only control |
| [the-grain-is-the-team-pair](#the-grain-is-the-team-pair) | a balance is held **per ordered pair of teams**, never one number per team |
| ~~[balance-manages-and-reports](#balance-manages-and-reports)~~ | ⚠ **RENAMED** — its verdict *"exactly two jobs"* is no longer true. See below |
| [balance-manages-reports-and-takes-payments](#balance-manages-reports-and-takes-payments) | **three** jobs: hold the ledger, serve the daily report, and take payments between teams |
| [the-order-fee-posts-at-creation-and-reverses-on-cancel](#the-order-fee-posts-at-creation-and-reverses-on-cancel) | `order_fee` is raised at order **creation** and **reversed** on cancellation — ratifying what shipped, and fixing the name |
| [the-warehouse-receivable-is-order-fee-cod-fee-and-found](#the-warehouse-receivable-is-order-fee-cod-fee-and-found) | the warehouse may charge **three** things — `order_fee`, `cod_fee`, `found`. Resolves the causes-list contradiction |
| [cod-fee-is-the-couriers-incidental-ask](#cod-fee-is-the-couriers-incidental-ask) | `shipping_fee` is the agreed freight at creation; `cod_fee` is whatever the courier asks at the door — **accidental and open-ended by design** |
| [the-threshold-warns-at-eighty-percent](#the-threshold-warns-at-eighty-percent) | at **80% of the limit** the balance screen and daily report warn — the block is no longer the first news |
| [the-threshold-defaults-to-unlimited](#the-threshold-defaults-to-unlimited) | no threshold set = **unlimited**. ⚠ `0` means the opposite — no credit at all |
| [three-roles-edit-the-threshold](#three-roles-edit-the-threshold) | `TEAM_OWNER`, `TEAM_ADMIN`, `ROOT` — one value, no override object. ⚠ narrows the shipped six, and excludes warehouse roles |
| [terms-are-team-scoped-root-is-global](#terms-are-team-scoped-root-is-global) | team owner/admin write **their own** row, root writes **any** — which defines an override as *a write by somebody outside the creditor team* |
| [warehouse-roles-count-as-their-own-team](#warehouse-roles-count-as-their-own-team) | *a team’s own people* = **the role family matching its team type**. ✅ The shipped six-role policy is exactly right |
| [a-limit-change-is-recorded](#a-limit-change-is-recorded) | `actor_id` always, `reason` when the actor is outside the creditor team, and a **change log** with a nullable limit |
| [the-block-stops-orders-only](#the-block-stops-orders-only) | the threshold refuses **order creation** and nothing else — never a restock accept, never a payment, never a ledger posting |
| [the-ledger-speaks-the-business-words](#the-ledger-speaks-the-business-words) | the source types become `order_fee` · **`incidental_fee`** · `broken_good` · `lost_good` · `found`. ✅ **unblocked — local codegen plugins** |
| [the-warehouse-payable-is-broken-and-lost](#the-warehouse-payable-is-broken-and-lost) | the warehouse owes the owner in two named cases — `broken_good` and `lost_good`. ⚠ the code has **one** type for both |
| [the-debtor-claims-the-creditor-decides](#the-debtor-claims-the-creditor-decides) | a payment is **claimed by the payer and confirmed by the creditor** — and `reject` is terminal, posting nothing |
| [an-incidental-line-must-say-what-it-was-for](#an-incidental-line-must-say-what-it-was-for) | every incidental cost line carries a **required note**. The kind stopped carrying the meaning, so the words must |
| [a-payment-must-carry-proof](#a-payment-must-carry-proof) | a payment with **no attached document is refused** — the creditor's manual check needs something to look at |
| [the-daily-report-is-deferred](#the-daily-report-is-deferred) | ⛔ **parked, not cancelled.** ⚠ §Responsbility 2 goes on promising selling teams a screen that refuses them |
| [the-cross-markup-belongs-to-the-product](#the-cross-markup-belongs-to-the-product) | the cross-product markup is **`product_service`'s**. ⚠ removed from the balance frontend; the ledger still CHARGES from balance's column |
| [found-posts-without-a-handshake](#found-posts-without-a-handshake) | cause 5 posts **unilaterally** — no acknowledgement. ⚠ against recommendation, and it hands the whole weight to the unbuilt dispute |
| [an-accepted-payment-is-final](#an-accepted-payment-is-final) | once the creditor accepts, the payment **never changes and is never reversed**. `LiabilityPaymentReverse` is removed. ⚠ against recommendation |
| [a-transfer-charge-is-a-transfer-fee](#a-transfer-charge-is-a-transfer-fee) | a warehouse transfer's door charge is its own source type, `TRANSFER_FEE`, keyed by the transfer |
| [an-operating-cost-never-moves-a-team-balance](#an-operating-cost-never-moves-a-team-balance) | an operating cost — payroll, electricity, ads — is its own team's expense and never moves a team balance |
| [an-orders-warehouse-fee-is-read-on-the-order](#an-orders-warehouse-fee-is-read-on-the-order) | an order's warehouse fee is kept on the order and read on its page, beside its settlement — no `order_id` filter on the entries |
| [the-liability-day-is-the-jakarta-day](#the-liability-day-is-the-jakarta-day) | the liability daily view groups by the Jakarta day, not UTC | owner, as recommended | — |
| [the-warehouse-statement-says-ongkir-cod](#the-warehouse-statement-says-ongkir-cod) | the warehouse's daily statement calls the courier money Ongkir COD / Courier COD | owner, as recommended | — |
| [a-pending-payment-is-cancelled-by-its-selling-team](#a-pending-payment-is-cancelled-by-its-selling-team) | a pending payment can be cancelled by the paying selling team's owner or admin only; nothing moves, it stays in history, the team may pay again |
| [the-couriers-charge-note-is-optional](#the-couriers-charge-note-is-optional) | the courier's charge note (*What it was for*) is optional everywhere it is asked — reverses an-incidental-line-must-say-what-it-was-for |

---

## no-overdue-only-the-threshold

> `balance_context.md` §General 4 — *"There is no overdue rule, only threshold."*

**The verdict.** A balance is **never due**. No cycle, no statement, no deadline, and no overdue
state. What limits exposure is the **debt threshold** and nothing else.

This closes the clarify's Q1 — *"when must a balance be settled"* — and it closes it against that
file's recommendation of a weekly per-pair statement. Recorded here so it is not re-litigated.

```mermaid
flowchart TB
  D["a pair balance"] --> G1{"HOW MUCH — debt < credit_limit"}
  G1 -->|"over"| B["the next debt-increasing act is refused"]
  G1 -->|"under"| T["trading continues"]
  D --> G2{"HOW LONG has it been owed?"}
  G2 --> N["nothing. by decision, not by omission"]
  B --> X{"how does the block end?"}
  X --> P["a confirmed payment"]
  X --> O["the creditor raises or overrides the limit"]
```

### The spec

| | |
| --- | --- |
| when a debtor must pay | **never** — on demand, any amount, at its own choosing |
| due date | none exists |
| overdue state | does not exist |
| statement object | none — there is nothing to cut a period against |
| the only gate | `debt < credit_limit`, read before an order |
| the only exits from a block | a **confirmed payment**, or the creditor **raising / overriding** the limit |
| `liability_balances.oldest_unsettled_at` | **information only.** It is real ageing and it triggers nothing |

### What this makes load-bearing

The threshold was one of two possible controls and is now the only one. Two things follow, and both
are open in the [clarify](./context_clarify.md#question) rather than settled here:

- **The override is the sole escape hatch.** With no cycle there is no date on which a block lifts
  by itself, so *"who may raise a limit, is it recorded, does it expire"* stops being an audit nicety
  and becomes the mechanism by which a blocked team trades again.
- **Chasing a debt has no instrument.** A creditor's only lever is to lower the limit, which stops
  the debtor working — a blunt one, and the only one this decision leaves.

---

## the-grain-is-the-team-pair

> `balance_context.md` §General 3 — *"The balance Grain is per pair team."*

**The verdict.** The unit of account is the **ordered pair of teams**. A team has as many balances as
it has counterparties, and never a single consolidated number.

This states what §General 2's mirrored rows already implied, and it matches what shipped:
`liability_entries` carries `(team_id, counterparty_id)` on every leg and `liability_balances` holds
one row per ordered pair, the two sides exact negatives.

```mermaid
flowchart LR
  SA["Selling A"] -->|"pair A to W"| W["Warehouse C"]
  W -->|"pair W to A — the mirror"| SA
  SB["Selling B"] -->|"pair B to A"| SA
  SA -.->|"no such thing as A's ONE balance"| Z["none"]
```

### The spec

| | |
| --- | --- |
| grain | one balance per **ordered pair**, stored twice, exact negatives |
| a team's position | a **list** of pair balances, not a total |
| the threshold | set **per pair**, with a default row for every counterparty without one |
| the credit check | asks **each creditor independently** — any one over its limit stops the act |
| a payment | settles **one pair**, never a team's overall position |

🔄 **2026-12-22 · a posting locks its pair's two rows smaller team id first (#511).** The owner, in chat (revamp_dev Telegram) — **A**, *fix it*: every posting takes the pair's two balance rows in ONE fixed order, the smaller team id's row first, whatever the direction, so two postings on one pair in opposite directions queue instead of deadlocking ([technical Critique 8](../../technical/balance/team_balance_design_clarify.md#critique), seen by #506's race test). The grain is unchanged — still one balance per ordered pair, stored twice. ✅ Built 2026-12-22 — `post_entry.go` `movePair` (both upserts by team id, then the two entries, creditor's leg first as before); `TestRace_PostEntryOppositeDirectionsOnOnePair` 0 deadlocks of 400 (198 before), the ledger and balances equal to the serial run; the write no slower (before → after inside the A/A control's ±1.8 %) — [lock-order.md](../../../audits/services/liability_service/concurrency/lock-order.md). No acceptance row changes.

✅ *(2026-12-22, #514)* **The same order across pairs.** A transaction posting SEVERAL pairs takes them by the pair's smaller team id, then the larger, whatever order its caller hands them — the one such transaction is a stock count's finalize, which posts what the warehouse owes each owning team inside the count's stock transaction (`postCountDebts`, `opname_session_finalize.go`; a found's approval posts one team, a stock adjust one). Raced with half the transactions handed their teams the other way round: 0 of 400 deadlocked (230 before), the ledger equal to the serial run. It was latent, not live: a finalize already hands its teams in team order — for one warehouse the same order — and a warehouse has one active count at a time. What a finalize writes is unchanged (the same postings in the same order), and the write no slower (the sort adds ~1 µs to a ~60 ms posting of 36 entries) — [lock-order.md](../../../audits/services/liability_service/concurrency/lock-order.md). No acceptance row changes.

---

## balance-manages-and-reports

⚠ **RENAMED to [balance-manages-reports-and-takes-payments](#balance-manages-reports-and-takes-payments)**
(2026-08-29). §Responsbility grew a third line — *"Manage Payments Accross Team"* — so this
section's verdict, *"exactly two jobs"*, is wrong as written. RULE 12: a decision whose verdict
changes is renamed and its references grepped, never quietly edited.

**Everything below still holds about the two jobs it named.** Only the count changed, and the
reasoning about the daily report is untouched.

> `balance_context.md` §Responsbility — *"1. Manage Balance. 2. Serve Balance Daily Report."*

**The verdict.** Balance has exactly two jobs: **hold the ledger**, and **serve the daily report**
read from it. Both halves already exist in code — `liability_entries` / `liability_balances` /
`liability_payments` / `liability_terms`, and `LiabilityDaily`.

Naming the report as a *responsibility* rather than a screen matters: the warehouse's half of the
daily statement exists **only** here. A warehouse has no orders, so `order_revenues.team_id` is always
the selling team and pointing a warehouse at revenue returns nothing. Without this RPC a warehouse's
statement puts real expenses against a margin of zero and reports every day as a pure loss.

```mermaid
flowchart LR
  E["entries — immutable"] --> B["positions per pair"]
  E --> D["LiabilityDaily — the daily report"]
  D --> S["the warehouse's daily statement"]
  T["terms and the threshold"] --> G["the credit check, asked by the order flow"]
```

⚠ **The report is a stated responsibility and it is currently under-reporting.** The statement reads
`COD_FEE`, and nothing has posted under that source since `RESTOCK_OUTLAY` superseded it — so the
column is permanently zero and the outlay appears nowhere. ⚠ **Which of the two names is wrong is now
a business question, not a code one**:
[the-warehouse-receivable-is-order-fee-cod-fee-and-found](#the-warehouse-receivable-is-order-fee-cod-fee-and-found)
calls it **`cod_fee`**, siding with the screen. Detail and the hold in
[technical balance C15](../../technical/balance/team_balance_design_clarify.md#critique).

---

## the-order-fee-posts-at-creation-and-reverses-on-cancel

> `balance_context.md` §What Warehouse Can Receivable 1 — *"`order_fee`, its charge when order
> created. and it can be canceled in order canceled."*

**The verdict.** The warehouse's order fee is raised **when the order is created**, not when it ships
or is delivered, and a **cancellation reverses it**.

This ratifies what shipped: `handling_fee` posts on `OrderPlacedEvent` and `ReverseOrder` posts the
opposite on `OrderCancelledEvent`. It also fixes the naming — the business word is **`order_fee`**,
the code's is `handling_fee`.

```mermaid
sequenceDiagram
    participant O as order
    participant B as balance

    O->>B: order created — order_fee raised
    Note over B: the selling team owes the warehouse
    opt the order is cancelled
        O->>B: order cancelled
        B->>B: the opposite entry — both stay on the books
    end
```

**A reversal is compensation, never a delete.** Both entries remain and net to zero, so the history
shows the fee was charged and withdrawn rather than never having happened.

⚠ **It reverses only the order fee.** A cancellation does **not** give the warehouse back money it
laid out at a courier's door — that is
[`cod_fee`](#the-warehouse-receivable-is-order-fee-cod-fee-and-found), a separate receivable with its
own life, and the goods did arrive.

---

## the-warehouse-payable-is-broken-and-lost

> `balance_context.md` §What Warehouse Can Payable — *"1. `broken_good`, when good broken. 2.
> `lost_good`, when good lost."*

**The verdict.** The warehouse owes the owning team in exactly two situations, and they are **named
separately**: goods **broken**, and goods **lost**. It holds stock it does not own, so damaging it is
a debt to the owner rather than a cost it absorbs alone.

```mermaid
flowchart LR
  W["warehouse holds goods it does not own"] --> B["broken_good"]
  W --> L["lost_good"]
  B --> D["the warehouse owes the OWNING team"]
  L --> D
  D --> V["amount = qty × the batch's FROZEN unit cost"]
```

⚠ **The doc names two, the code has one.** `LIABILITY_SOURCE_TYPE_STOCK_DAMAGE` covers both, so
*"how much did we lose to breakage versus to shrinkage"* is not a question this ledger can answer
today. Whether the split is meaningful is asked in
[context_clarify.md](./context_clarify.md#question).

---

## the-warehouse-receivable-is-order-fee-cod-fee-and-found

> `balance_context.md` §What Warehouse Can Receivable — *"1. `order_fee` … 2. `cod_fee`, its
> optionally set warehouse when accept restock/return. 3. `found`, a lost goods found back later."*

**The verdict.** A warehouse may raise exactly **three** receivables against a selling team. This
completes the list that previously held only `order_fee` and **resolves the contradiction** with
§Causes 2 and 5 — the list was incomplete, not restrictive.

| named | cause | when |
| --- | --- | --- |
| `order_fee` | 1 | order created — reversed on cancel |
| `cod_fee` | 2 | **optionally** set by the warehouse when it accepts a **restock or a return** |
| `found` | 5 | a lost good turns up later |

```mermaid
flowchart LR
  subgraph "the warehouse is owed"
    A["order_fee"]
    B["cod_fee"]
    C["found"]
  end
  subgraph "the warehouse owes"
    D["broken_good"]
    E["lost_good"]
  end
  C -.->|"undoes"| E
```

### Two things this narrows, and one it opens

**`cod_fee` is the COD fee — not "everything the warehouse laid out".** The shipped posting is
`RESTOCK_OUTLAY`, and it charges the **sum of every cost line** on the delivery, including
`RESTOCK_COST_KIND_OTHER` — a free amount with a note. This decision names one kind of money, so
`OTHER` has no stated business backing. Asked in [context_clarify.md](./context_clarify.md#question).

**The business name is `cod_fee`.** `LIABILITY_SOURCE_TYPE_COD_FEE` still exists in the proto and
nothing posts under it, because `RESTOCK_OUTLAY` superseded it. The doc has now come down on the side
of the older name — which is also the one the daily statement still reads.

⚠ **"restock/**return**" is half-implemented.** `PostRestockOutlay` is called from
`RestockRequestFulfill` only. `StockReturn` is a pick-undo: it carries no cost line, no COD field and
posts nothing to this ledger. So the return half of this decision does not exist yet.

### `found` is a receivable in its own right

Not merely the absence of a payable. The warehouse reimbursed a loss and the goods turned up, so the
owner owes the money back — which is why it sits on the receivable side of the doc rather than being
described as a correction. ⚠ In the ledger it is `STOCK_DAMAGE` with `reversal = true`, so the three
business names `broken_good`, `lost_good` and `found` map to **one** source type and a boolean.

---

## cod-fee-is-the-couriers-incidental-ask

> `balance_context.md` §Why `cod_fee` Exists — *"we already charge `shipping_fee` when restock/return
> goods created. But sometimes when its arrived in warehouse, shipping channel person who brought the
> goods ask accidental fee (`cod_fee`) to the warehouse for the cost like coffe tip or other."*

**The verdict.** `cod_fee` and `shipping_fee` are **two different moments and two different kinds of
money**, and both exist on purpose.

| | `shipping_fee` | `cod_fee` |
| --- | --- | --- |
| when | the restock / return is **created** | the goods **arrive** |
| what | the agreed freight | whatever the courier asks for at the door |
| known in advance | ✅ yes | ❌ no — it is **accidental** |
| who is out of pocket | the requesting team, already | the **warehouse**, right then |
| predictable size | ✅ | ❌ open-ended by nature — *"coffe tip or other"* |

```mermaid
sequenceDiagram
    participant T as selling team
    participant C as courier
    participant W as warehouse

    T->>C: shipping_fee — agreed and paid at creation
    C->>W: the goods arrive
    C-->>W: an accidental ask — a tip, a small cost
    W->>W: cod_fee — optional, typed at accept
    Note over W,T: the team reimburses the warehouse. A receivable
```

### What this settles, and what it opens

✅ **It answers why there are two fees rather than one.** They are not two names for freight. One is
priced before the journey, the other is demanded at the end of it.

✅ **The owner's own diagram calls it a REIMBURSEMENT** — *"Charge to selling as reimbursement"*. That
is a strong word here: a reimbursement is money moving back to whoever fronted it, **not** a component
of what the goods cost. It is the clearest argument yet for keeping the fee out of `UnitPrice`
([product Q6](../product/context_clarify.md#question)) — though that formula is `product_context.md`'s
to change.

✅ **`shipping_fee` is correctly NOT a balance movement.** The requesting team already paid it, so
nobody owes anybody — which is exactly how the code treats it (`restock_requests.shipping_cost` feeds
the unit price and posts no entry).

⚠ **It makes `cod_fee` an OPEN-ENDED discretionary amount by design.** *"or other"* is the point of
the line, not a gap in it — so *"close the list of chargeable kinds"* is answered: the list has one
entry and that entry is deliberately open. The consequence is that
`RESTOCK_COST_KIND_COD_SHIPPING` and `RESTOCK_COST_KIND_OTHER` are the **same** thing split in two.

⚠ **It puts the fee's size and its accounting treatment out of proportion.** A tip is small, and it
currently capitalises permanently into the goods' `UnitPrice` — see the contradiction in
[product_context clarify](../product/context_clarify.md#contradiction).

⚠ **The name now argues against itself.** *Cash On Delivery* means paying for the **goods** at the
door — which is how the shipped code reads it (*"paying the courier at the door for goods it does not
own"*). What this decision describes is an incidental. Asked in
[context_clarify.md](./context_clarify.md#question).

---

## the-threshold-warns-at-eighty-percent

> `balance_context.md` §About Thresholds 1 — *"there is warning on the balance screen and daily report
> if thresholds 80% reached."*

**The verdict.** The threshold is no longer binary. At **80% of the limit** a warning appears on the
**balance screen** and in the **daily report** — so the block is never the first news.

This closes the clarify's question *"is there a warn level before the wall"*. It matters more than it
looks: with [no-overdue-only-the-threshold](#no-overdue-only-the-threshold) there is no cycle and no
chase instrument, so before this the **block itself** was the notification — and the first human to
learn of a debt problem was a customer service person mid-order with a customer waiting.

```mermaid
flowchart LR
  D["debt as a share of the limit"] --> A{"under 80%"}
  A -->|"yes"| N["nothing"]
  A -->|"no"| W["WARN — balance screen and daily report"]
  W --> B{"debt < limit"}
  B -->|"yes"| T["trading continues"]
  B -->|"no"| X["the next order is refused"]
```

### The spec

| | |
| --- | --- |
| trigger | `debt >= 0.8 × limit` |
| where | the **balance screen** and the **daily report** — both already exist |
| what it does | **warns only.** It refuses nothing |
| no limit set | **no warning** — 80% of unlimited is not a number |
| cost | none new: `CheckCredit` already reads both figures |

⚠ **Neither surface can show it yet.** The daily report exists; the **terms screen does not** —
`liabilityTermsClient` has zero callers, so nothing in the app can display a limit, let alone a
percentage of one. The warning arrives with that screen or not at all.

---

## the-threshold-defaults-to-unlimited

> `balance_context.md` §About Thresholds 2 — *"thresholds default is unlimited."*

**The verdict.** A team with no threshold set has **unlimited** credit. Ratifies what shipped: no
`liability_terms` row, or a row with a `NULL` limit, allows anything.

⚠ **`0` is NOT unlimited — it is no credit at all**, and the two are opposites. That trap is why the
limit is a pointer end to end in the code and is never read through a zero-defaulting getter: the day
somebody means to freeze a team and types `0`, the naive reading would grant infinite credit instead.
Removing a limit means **deleting the row**, never zeroing the column.

| the limit is | means |
| --- | --- |
| no row | **unlimited** ← the default this decision names |
| a row with `NULL` | **unlimited** |
| a row with `0` | **no credit at all** — blocks the very first order |

---

## three-roles-edit-the-threshold

> `balance_context.md` §About Thresholds 2 — *"team owner, team admin, or root edited it."*

**The verdict.** The threshold is **one value**, edited by **`TEAM_OWNER`, `TEAM_ADMIN` or `ROOT`**.
There is no separate override object: root's change and the creditor's change are the same act on the
same field.

This narrows the shipped policy, which allows **six** roles — it adds `ADMIN`, `WAREHOUSE_OWNER` and
`WAREHOUSE_ADMIN`.

```mermaid
flowchart LR
  subgraph "may edit — this decision"
    A["TEAM_OWNER"]
    B["TEAM_ADMIN"]
    C["ROOT"]
  end
  subgraph "also allowed by the proto today"
    D["ADMIN"]
    E["WAREHOUSE_OWNER"]
    F["WAREHOUSE_ADMIN"]
  end
  A --> L["liability_terms.credit_limit"]
  B --> L
  C --> L
  D -.-> L
  E -.-> L
  F -.-> L
```

⚠ **The creditor is usually the WAREHOUSE, and warehouse roles are not on this list.**
`liability_terms.team_id` is the team that is **owed** — so a warehouse setting a limit on a selling
team is the ordinary case, and `ROLE_WAREHOUSE_OWNER` is a distinct role from `ROLE_TEAM_OWNER`. Read
literally, the party carrying the credit risk cannot set its own limit. Asked in
[context_clarify.md](./context_clarify.md#question).

⚠ **No override object follows from this**, so root's edit leaves no actor, no reason and no expiry —
it is indistinguishable from the creditor changing its own mind. Whether that is intended is the
narrow half of [Q1](./context_clarify.md#question) still open.

---

## terms-are-team-scoped-root-is-global

> The owner, in chat — *"team owner and team admin in team scoped, for root its globally."*

**The verdict.** The threshold write set has **two different reaches**. A team owner or team admin may
set the limit **on their own team's row only**. **Root** may set it on **any** row.

This ratifies the shipped mechanism exactly: `LiabilityTermsSetRequest.team_id` carries
`use_scope`, so a role-holder is authorized only against their own team, while ROOT/ADMIN in the root
team hold a global bypass (`access_interceptors/interceptor.go`). §Balance Policy 1's *"admin/root
team"* puts `ADMIN` on the same footing as `ROOT`.

```mermaid
flowchart LR
  A["TEAM_OWNER / TEAM_ADMIN"] -->|"scope — own team only"| R1["their own creditor row"]
  B["ROOT — and ADMIN, per §Balance Policy 1"] -->|"global bypass"| R2["ANY creditor row"]
```

### What this settles that no other line could

**It defines an OVERRIDE precisely, without inventing an object for it:**

> An override is **a write to a creditor's row by somebody who is not in that team.**

Nothing else can produce one — scope makes every other write self-directed. So the distinction
[three-roles-edit-the-threshold](#three-roles-edit-the-threshold) left invisible is **already
structural**; it is simply not stored.

| | |
| --- | --- |
| what identifies an override | the actor's team ≠ the row's `team_id` |
| what it costs to record | **one column** — `actor_id` on `liability_terms` |
| what it does NOT need | a separate override table, an `expires_at`, a second flow |

That is the whole of what [Q1](./context_clarify.md#question) still asks for, and it survives *"one
value, three roles, one act"* untouched.

⚠ **What this does not answer** is whether `WAREHOUSE_OWNER` / `WAREHOUSE_ADMIN` are inside the
scoped set. A warehouse **is** a team (`TEAM_TYPE_WAREHOUSE`) and is the creditor in three of the five
movements, but its people hold `ROLE_WAREHOUSE_*`, which is a different enum value from
`ROLE_TEAM_OWNER`. Still asked as [Q3](./context_clarify.md#question).

---

## warehouse-roles-count-as-their-own-team

> The owner, in chat — *"yes, but we separate to warehouse owner and team owner because its different
> access for warehouse and selling."*

> 🔄 *(2026-10-06)* **A warehouse's terms are its Owner's alone now** — the warehouse Admin was taken off
> `LiabilityTermsSet` and `LiabilityTermsDelete` by [the-warehouse-admin-equals-the-owner-except-money](../user/context_decision.md#the-warehouse-admin-equals-the-owner-except-money), which
> is later and narrower. A selling team's Owner and Admin both still set theirs.

**The verdict.** *"A team's own people"* means **the role family matching that team's TYPE**. A
warehouse's owner and admin set their warehouse's terms exactly as a selling team's owner and admin
set theirs — and the two families stay **separate roles**, because warehouse access and selling access
are not the same thing and must not be merged into one `OWNER`.

| the creditor team is | its own people are |
| --- | --- |
| `TEAM_TYPE_SELLING` | `ROLE_TEAM_OWNER`, `ROLE_TEAM_ADMIN` |
| `TEAM_TYPE_WAREHOUSE` | `ROLE_WAREHOUSE_OWNER`, `ROLE_WAREHOUSE_ADMIN` |
| any — globally | `ROLE_ROOT`, and `ROLE_ADMIN` per §Balance Policy 1 |

```mermaid
flowchart LR
  S["selling team"] --> SR["TEAM_OWNER / TEAM_ADMIN"]
  W["warehouse team"] --> WR["WAREHOUSE_OWNER / WAREHOUSE_ADMIN"]
  SR -->|"scoped to their own row"| L["liability_terms"]
  WR -->|"scoped to their own row"| L
  R["ROOT / ADMIN"] -->|"global"| L
```

### ✅ The shipped policy is already exactly this

`LiabilityTermsSetRequest` allows
`[ROOT, ADMIN, TEAM_OWNER, TEAM_ADMIN, WAREHOUSE_OWNER, WAREHOUSE_ADMIN]` — the same six. Combined
with [terms-are-team-scoped-root-is-global](#terms-are-team-scoped-root-is-global), the code needs no
change. **The clarify's Critique 15 is withdrawn**: it read the doc's shorter wording as a narrowing,
and it was shorthand.

⚠ **The `*_ADMIN` roles stay.** The clarify recommended dropping them, on the argument that stopping
another business trading is an owner's act. The owner has now named admins twice — recorded, not
re-argued.

### The rule generalises beyond this policy

Every scoped `request_policy` in the system faces the same question, and this is the answer for all of
them: **a scoped policy lists BOTH role families, and the team's type decides which one can ever
match.** A policy naming only `TEAM_*` silently excludes warehouses; one naming only `WAREHOUSE_*`
silently excludes selling teams. Neither failure raises an error — the request is simply denied to a
person who should have had it.

---

## a-limit-change-is-recorded

> The owner, in chat — asked *"is a limit change recorded?"*, answered **yes**.

**The verdict.** Changing a credit limit is an **audited act**. Who changed it, and — when the actor
is outside the creditor team — why.

This is what [terms-are-team-scoped-root-is-global](#terms-are-team-scoped-root-is-global) made cheap:
scope already distinguishes a creditor's own edit from an outsider's, so the record needs **no new
concept**, only the actor.

### The spec

| | |
| --- | --- |
| `actor_id` | on every write. Never null — a limit nobody set is not a thing that happened |
| `reason` | required **only when the actor is outside the creditor team** — a creditor setting its own terms owes nobody an explanation, somebody else changing them does |
| a **change log** | one row per change, not just the latest values on the terms row |
| ⚠ the logged limit | **NULLABLE**. `NULL` · `80.000.000` · `0` are three different acts, and a plain integer column flattens `NULL` to `0` — turning *"they removed the limit"* into *"they froze the team"* |
| what is logged | the pair, the actor, the old and new limit, the reason, the timestamp |

```mermaid
sequenceDiagram
    participant A as actor
    participant T as liability_terms
    participant L as the change log

    A->>T: set the limit
    alt the actor is outside the creditor team
        Note over A,T: a reason is required
    end
    T->>L: pair, actor, old limit, new limit, reason, when
    Note over L: NULL, 0 and a number stay three distinct values
```

### Why the LOG and not just columns

Two reasons, and both come from decisions already made here:

- **The limit is also the chase instrument.** [no-overdue-only-the-threshold](#no-overdue-only-the-threshold)
  leaves a creditor no way to demand payment except lowering the limit. Raising and lowering it is
  therefore an ongoing negotiation between two businesses, and only its **latest value** is not a
  record of that.
- **A raise silently erases the warning.**
  [the-threshold-warns-at-eighty-percent](#the-threshold-warns-at-eighty-percent) makes 80% the only
  signal this design has. A team at 85% whose limit doubles drops to 42% and the warning vanishes —
  with columns alone, nothing anywhere shows it was ever warning.

⚠ **`liability_entries` still has no actor at all.** This decision covers the *terms*, not the ledger.
*"Who posted this charge"* remains unanswerable and unbackfillable — the older gap in
[technical balance C9](../../technical/balance/team_balance_design_clarify.md#critique), and every day
of delay adds unattributable rows.

---

## the-block-stops-orders-only

> The owner, in chat — asked *"what does a block stop?"*, answered **"yes, order only."**

**The verdict.** Hitting the threshold refuses **order creation** and nothing else.

```mermaid
flowchart TB
  B["debt >= limit"] --> O["❌ a new ORDER is refused"]
  B --> R["✅ accepting a restock still works"]
  B --> S["✅ a stock return still works"]
  B --> P["✅ a PAYMENT still works"]
  B --> L["✅ the ledger still records everything"]
```

| act | blocked? | why |
| --- | --- | --- |
| create an order | ✅ **yes** | the only act that voluntarily takes on more debt |
| accept a restock carrying a `cod_fee` | ❌ no | the warehouse **already paid the courier**. Blocking strands goods at a door over money that is spent |
| a stock return | ❌ no | not a debt-taking act |
| record or confirm a **payment** | ❌ **never** | it is the one act that *reduces* the debt. Blocking it would deadlock a team that owes too much to pay |
| any ledger posting | ❌ never | the ledger records what happened. A book that declines to record reality stops matching the world |

### ✅ This ratifies the code exactly

`CheckCredit` has **one caller** — `credit_checker.go`, from order create. Nothing else in the system
consults the threshold, and per this decision nothing else should. It is also a **pre-check, never a
guard inside `PostEntry`**: the fees of an order that slipped through still post truthfully, and the
*next* order is the one stopped.

⚠ **Cross-borrowing is covered without being named.** An order draws on the fulfilling warehouse *and*
every team whose goods it sells, and each creditor is checked independently — so borrowing is blocked
as part of the order, not as a separate act.

---

## the-ledger-speaks-the-business-words

> The owner, in chat — *"for 1, yes migrate it"*, and `incidental_fee` chosen over keeping `cod_fee`.

**The verdict.** The ledger's source types become the **business's** words. Three business movements
that share one type today are **split into three**, and the two cost-line kinds that describe the same
money become **one**.

⚠ **`cod_fee` does NOT survive the migration.** *Cash on delivery* means paying for the **goods** at
the door — which is exactly how the current code reads it (*"paying the courier at the door for goods
it does not own"*). What
[cod-fee-is-the-couriers-incidental-ask](#cod-fee-is-the-couriers-incidental-ask) describes is an
unplanned ask on arrival, a different order of magnitude and a different risk. The word is
**`incidental_fee`**.

### The mapping

| today | becomes | note |
| --- | --- | --- |
| `LIABILITY_SOURCE_TYPE_HANDLING_FEE` | `LIABILITY_SOURCE_TYPE_ORDER_FEE` | the business word says *when*, the old one did not |
| `LIABILITY_SOURCE_TYPE_RESTOCK_OUTLAY` | `LIABILITY_SOURCE_TYPE_INCIDENTAL_FEE` | |
| `LIABILITY_SOURCE_TYPE_COD_FEE` | **removed**, number reserved | nothing has ever posted under it since it was superseded |
| `LIABILITY_SOURCE_TYPE_STOCK_DAMAGE` | `BROKEN_GOOD` · `LOST_GOOD` · `FOUND` | **three**, per §What Warehouse Can Payable and §Receivable 3 |
| `LIABILITY_SOURCE_TYPE_PRODUCT_FEE` | unchanged | selling-to-selling — outside the warehouse lists, so no business word was given |
| `LIABILITY_SOURCE_TYPE_PAYMENT` | unchanged | |
| `RESTOCK_COST_KIND_COD_SHIPPING` + `RESTOCK_COST_KIND_OTHER` | one `RESTOCK_COST_KIND_INCIDENTAL` | the openness is deliberate, so two kinds described one thing |

```mermaid
flowchart LR
  H["HANDLING_FEE"] --> O["ORDER_FEE"]
  R["RESTOCK_OUTLAY"] --> I["INCIDENTAL_FEE"]
  C["COD_FEE — unused"] --> X["removed, number reserved"]
  S["STOCK_DAMAGE"] --> B["BROKEN_GOOD"]
  S --> L["LOST_GOOD"]
  S --> F["FOUND"]
```

### ✅ The three-way split is already available at the call site

`StockAdjustReason` **already** carries `DAMAGED`, `LOST` and `FOUND` as distinct values —
`stock_adjust.go` reads the reason and then collapses all three into one `PostStockDamage` call. So
the split needs no new input and asks the warehouse crew for nothing new: the distinction is already
being captured and thrown away.

### ⚠ `reversal` STAYS, and `found` keeps it set

`Reversal` is not a label — `PostEntry` **flips the sign** on it (`creditorAmount = -p.Amount`). So:

| movement | source type | `reversal` |
| --- | --- | --- |
| goods broken | `broken_good` | `false` |
| goods lost | `lost_good` | `false` |
| goods **found** | `found` | **`true`** — it is a giving-back movement |
| order cancelled | `order_fee` | `true` |

The **type carries the cause, the flag carries the direction.** They are not redundant, and the
idempotency key `(team_id, counterparty_id, source_type, source_id, reversal)` keeps all five columns.

### ✅ It fixes a live bug for free

The daily statement reads `LiabilitySourceType.COD_FEE`, which nothing has posted since
`RESTOCK_OUTLAY` superseded it — so its column is permanently zero and the outlay appears in **no**
column. Repointing it at `INCIDENTAL_FEE` is part of the same change
([technical C15](../../technical/balance/team_balance_design_clarify.md#critique)).

### The migration, in order

| | |
| --- | --- |
| 1 | **proto** — rename the enum values, reserve the removed number, collapse the cost-line kinds |
| 2 | **`buf generate`** — Go and TypeScript together |
| 3 | **goose migration** in `liability_service` — rewrite `liability_entries.source_type` TEXT: `handling_fee`→`order_fee`, `restock_outlay`→`incidental_fee`, and `stock_damage`→`found` where `reversal` is true, `broken_good` otherwise ⚠ |
| 4 | **Go** — the mapper's constants and stored strings, `PostStockDamage` taking the reason, `stock_adjust.go` / `stock_opname.go` passing it |
| 5 | **frontend** — `causeKey`, both locales, and the daily statement's `COD_FEE` read |
| 6 | **docs** — `database-schema.md`, `liability_service/rpc.md`, and a grep of `docs/faq/` |

⚠ **Step 3 cannot recover `broken_good` vs `lost_good` for existing rows.** The ledger stored one type
for both, and the adjust reason lives in another service's table. Existing non-reversal rows can only
be back-filled by joining `liability_entries.source_id` to the inventory movement that produced it —
and if that join is not available, history lands on one of the two and says so. **The longer this
waits, the more rows carry the ambiguity.**

### ⛔ BLOCKED — `buf generate` cannot run in this environment

Step 2 is impossible here, so nothing after it can land:

| | |
| --- | --- |
| `buf registry whoami` | *"Not currently logged in for buf.build"* |
| every plugin in `buf.gen.yaml` | a **`remote:`** BSR plugin |
| `BUF_TOKEN` | unset, and there is no `~/.netrc` |
| ⚠ `clean: true` | so running it anyway **empties `backend/gen` and `frontend/src/gen` and produces nothing** — this has already happened once in a previous pass |
| local fallback | `protoc-gen-go` is **v1.36.11** against the pinned **v1.36.6**, `protoc-gen-connect-go` **1.20.0** against **v1.18.1**, and **`protoc-gen-es` is absent entirely** — so Go would drift against CI's generated-check and TypeScript could not be produced at all |

✅ **UNBLOCKED 2026-08-29 — and not by logging in.** `proto/buf.gen.yaml` now uses `local:` plugins,
pinned by the root go.mod's `tool` directives and by `frontend/package.json`, so `cd proto && buf
generate` needs no Buf account. **The six steps above run in order.** ⚠ The verdict of this decision is
unchanged — only the sentence about what stood in its way.

---

## balance-manages-reports-and-takes-payments

> `balance_context.md` §Responsbility — *"1. Manage Balance. 2. Serve Balance Daily Report.
> 3. Manage Payments Accross Team."*

**The verdict.** Balance has **three** jobs. The third is **payments between teams** — recording
one, and confirming it — and it is the only one of the three that lets a balance go back down.

⚠ **This renames [balance-manages-and-reports](#balance-manages-and-reports)**, whose verdict was
*"exactly two jobs"* (RULE 12).

✅ **It ratifies shipped code.** `liability_payments`, `LiabilityPaymentRecord`,
`LiabilityPaymentConfirm`, `LiabilityPaymentReverse`, `LiabilityPaymentList` and the
`awaiting_confirmation` count all exist. Payments were built and never *named* as a
responsibility — which is why two holes in them read as niceties until now.

```mermaid
sequenceDiagram
    participant D as the debtor — the payer
    participant L as balance
    participant C as the creditor

    D->>L: record a payment — I sent 2.000.000
    Note over L: NOTHING posts. A claim is not money
    L->>C: it appears as awaiting your confirmation
    C->>L: confirm — it arrived
    Note over L: NOW the settling entry posts, and the pair moves
```

### The spec

| | |
| --- | --- |
| what a payment IS | a **claim and an acknowledgement**, never a transfer. The money moves by bank outside this system |
| the two phases | **record** by the payer, **confirm** by the creditor. Only the confirm posts |
| who may confirm | the **creditor only** — they are the one who sees the money arrive |
| what moves the balance | the confirm, and nothing else. A recorded payment changes no figure |
| never blocked | the threshold must **never** refuse a payment. A team that cannot pay because it owes too much is a deadlock, and with no cycle nothing would ever break it |

### ⚠ Not a wallet

*Managing payments* is managing the claim and the acknowledgement. It is **not** holding money:
no cash, no bank account, no float, no balance to draw down. The pair figure is an **obligation**,
and the third responsibility does not turn it into an account with money in it.

### Two gaps this promotes from nicety to defect

Both were open before and both were arguable while payments were merely *built*. Naming them a
responsibility ends that argument.

| | |
| --- | --- |
| **no `rejected` state** | a creditor facing a payment that never arrived can only leave it at `recorded` forever, or **confirm it and reverse it** — two real ledger movements for money that never moved, and a pair history telling a story that did not happen. [technical Q5](../../technical/balance/team_balance_design_clarify.md#question) |
| **`PaymentReverse` has no screen** | the RPC ships and **nothing in the frontend calls it**, so a confirmation made in error cannot be undone by anyone. [technical C14](../../technical/balance/team_balance_design_clarify.md#critique) |

⚠ **And the chase problem is now sharper, not smaller.** With payments a stated job, the absence of
any way to *ask* for one stands out: a creditor's only lever is still lowering the limit, which
stops the debtor trading rather than requesting money ([Critique 11](./context_clarify.md#critique)).

---

## the-debtor-claims-the-creditor-decides

> `balance_context.md` §Payment Flow — *"1. How team create payment"* and *"2. Payment lifecycles"*,
> two diagrams added 2026-08-29.

**The verdict.** A payment is **started by the team that owes** and **settled by the team that is
owed**. The debtor creates a claim carrying proof of a bank transfer, the creditor checks it by hand,
and the creditor either **accepts** it — which posts — or **rejects** it — which posts nothing. Three
states, and the middle one is a claim rather than money.

This answers [technical Q5](../../technical/balance/team_balance_design_clarify.md#question),
*"may the creditor reject a claimed payment?"* — **yes**, and it is a first-class terminal state,
not a confirm-then-reverse.

```mermaid
stateDiagram-v2
    [*] --> pending: the DEBTOR creates, with proof
    pending --> accepted: the CREDITOR saw it arrive
    pending --> rejected: the CREDITOR did not
    accepted --> [*]
    rejected --> [*]
    note right of pending
        no ledger effect
        a claim is not money
    end note
    note right of accepted
        both mirrored entries post HERE
    end note
```

### The spec

| | |
| --- | --- |
| who creates | the **debtor** — the team whose pair figure is negative. Never the creditor, never a third party |
| what starts it | the debtor **seeing** the figure. There is no request, no notice, no due date — the flow's first step is *"Team A see -100.000"* |
| what it carries | an amount, and **proof of the bank transfer** — an image, a document or a screenshot |
| who decides | the **creditor only**, and **manually**. The system never verifies a transfer |
| accept | posts both mirrored entries. The pair moves, and only now |
| reject | terminal, posts **nothing**, and the row stays. A rejected claim is history, not a deletion |
| re-claiming | a rejected payment is not reopened — the debtor makes a **new** claim. Two rows for one transfer is the correct record of what happened |

### ✅ What it ratifies

| shipped | |
| --- | --- |
| `LiabilityPaymentRecordRequest.team_id` is the **payer** and the scope | you may only ever record your own payment |
| `LiabilityPaymentConfirmRequest.team_id` is the **creditor** and the scope | a payer who could confirm their own payment could write off any debt they liked |
| `RECORDED` has no ledger effect | *"pending"* in your words. Same state, and the code's comment already said why |
| a negative pair figure means **you owe** | the flow reads *"Team A see -100.000 in Team B"* and then A pays — the sign convention the ledger already uses |

### ⚠ What it does NOT settle

| | |
| --- | --- |
| **is proof required?** | the flow says the payer *brings* it. Whether the system **refuses** a payment without one is [Q10](./context_clarify.md#question). The shipped `MakePaymentDialog` collects an amount and a note and would let one through with neither |
| **where does proof LIVE?** | nowhere today, and the creditor could not read it if it did — `document_service` scopes a read to the owning team. [Critique 18](./context_clarify.md#critique) |
| **is `accept` really final?** | the diagram makes it terminal, and `LiabilityPaymentReverse` ships and can leave it. [Q11](./context_clarify.md#question) |
| **may a payment be an OFFSET?** | netting what a warehouse owes a team against what that team owes it is still open — [technical Q2](../../technical/balance/team_balance_design_clarify.md#question) |

### ⚠ It qualifies an entry above it

[balance-manages-reports-and-takes-payments](#balance-manages-reports-and-takes-payments) listed
*"`PaymentReverse` has no screen"* as a **defect**. A terminal `accept` inverts that: the same RPC
becomes a path the design does not ask for. This log is append-only, so the earlier entry stands as
written and this one is the correction — the reverse is now **[Q11](./context_clarify.md#question)**,
not a defect. Its sibling, the missing `rejected` state, is **confirmed** as a defect and is now
build work.

✅ Built 2026-11-07 — only the debtor records: `LiabilityPaymentRecord` refuses a payer whose side of the pair is not negative (the creditor, a square pair) as `FailedPrecondition`, reading the balance `FOR SHARE` in the claim's transaction; the pair detail offers Make Payment only while the team owes ([rpc.md](../../services/liability_service/rpc.md#only-the-debtor-records--and-only-while-it-owes)).

---

## an-incidental-line-must-say-what-it-was-for

> The owner, in chat — *"yes"*, answering [Q12](./context_clarify.md#question): must an incidental
> cost line carry a note?

**The verdict.** Every `restock_cost_lines` row **requires a note**. The rule stops being conditional
on the kind, because after
[the-ledger-speaks-the-business-words](#the-ledger-speaks-the-business-words) there is only one kind.

| before | after |
| --- | --- |
| `COD_SHIPPING` — note **optional**, the kind said what the money was | one `INCIDENTAL` kind — note **always required** |
| `OTHER` — note **required**, an untyped amount is unarguable | |

**Why it lands on required rather than optional.** The kind was carrying the meaning for half the
rows and has stopped. §Why `cod_fee` Exists describes this money as the courier's *accidental* ask —
*"coffe tip or other"* — which is exactly the charge a team cannot argue with unless somebody wrote
down what it was for. Optional-always would make every incidental charge a bare number on another
team's books.

⚠ **It costs a required field** at acceptance, typed by a warehouse person with a courier waiting.
That is the price, and it is why this was not settled without asking.

### The spec

| | |
| --- | --- |
| proto | `RESTOCK_COST_KIND_INCIDENTAL = 1`, `2` **reserved**. The note gets `min_len: 1` — it is no longer a pair rule, so it can finally be expressed in the contract instead of in the handler |
| migration | `restock_cost_lines.kind`: `cod_shipping` and `other` both become `incidental` |
| ⚠ existing rows | a `cod_shipping` line written before today may have an **empty** note, and no migration can invent one. Validation binds new writes only |
| handler | the pair rule in `restock_request_fulfill.go` goes — `protovalidate` covers it |

🔄 *(2026-11-27, owner)* *"note "what it was for" is optional too"* — the courier's charge note is no longer required: [the-couriers-charge-note-is-optional](#the-couriers-charge-note-is-optional).

---

## a-payment-must-carry-proof

> The owner, in chat — *"yes"*, answering [Q10](./context_clarify.md#question): is proof of transfer
> required, or a convention?

**The verdict.** A payment is **refused without at least one attached document**. §Payment Flow's
*"bring image/doc/screenshot Proof of bank transfer"* is a rule the system enforces, not a habit it
hopes for.

**Why.** The creditor's confirmation is a *manual* check — the whole two-phase design rests on a
human looking at something. A payment with nothing attached asks them to accept on the payer's word,
which is precisely what
[the-debtor-claims-the-creditor-decides](#the-debtor-claims-the-creditor-decides) declines to trust.

```mermaid
flowchart LR
  A["Team A — payer"] -->|"1. uploads"| D["document, owned by team A"]
  A -->|"2. shares with B"| S["share row — A owns D, so A may"]
  A -->|"3. creates, naming D"| P["payment"]
  B["Team B — creditor"] -->|"reads by id"| D
  P -.->|"refused with no document"| X["not a payment"]
```

### The spec

| | |
| --- | --- |
| the rule | `PaymentRecordRequest.document_ids` — `repeated string`, **min 1** |
| who uploads | the **payer**. The file belongs to the payer's team |
| how the creditor reads it | a **share grant**: `document_shares(document_id, team_id, granted_by)`, and `GetDownloadUrl` gains one clause — *owner **or** shared-with* |
| what authorizes the share | the payer owns the file, so the payer may share it. **No service asks another service for permission** |
| ⚠ two rules it needs | a shared document **cannot be hard-deleted**, and a share is **permanent** — the creditor acted on that evidence. A share must NOT put the file in the recipient's document **list**, only make a read by id succeed |
| the type | `DOCUMENT_RESOURCE_TYPE_PAYMENT_PROOF`, **private** — a transfer slip names an account number |

⚠ **The share-grant plumbing is the recommendation this answer was given against**, not a second
decision. It is recorded here so it is visible and correctable rather than buried in a clarify: an
earlier proposal had `liability_service` vouching and `document_service` signing, which needed an
internal non-team-scoped signing path — retracted, because one bug in the vouching service's
relation check would leak every private file in the system.

### ⚠ What it does NOT cover

A bank transfer is the only payment kind that **has** a slip. If `offset`
([technical Q2](../../technical/balance/team_balance_design_clarify.md#question)) is ever allowed, or
cash changes hands in the building, there is nothing to attach and this rule has to be relaxed for
that kind. Relaxing a validation later is a compatible change — which is why no `kind` enum was
added now for a feature that has not been approved.

---

## the-daily-report-is-deferred

> The owner, in chat — *"we defer daily report for now"*.

**The verdict.** The daily report is **parked, not cancelled**. No further work on it, and the
questions about it stop being blockers.

| | |
| --- | --- |
| ⛔ **deferred** | [Q8](./context_clarify.md#question) — whose job is the SELLING team's daily report |
| ⛔ **deferred** | the DAILY REPORT half of §About Thresholds 1's 80% warning ([technical Q9](../../technical/balance/team_balance_design_clarify.md#question)) |
| ✅ **still live** | the BALANCE SCREEN half of that warning. §About Thresholds names two homes and only one is parked |
| ✅ **unchanged** | the shipped warehouse statement. It works and stays as it is — deferring means no NEW work, not removing what runs |

⚠ **What stays broken, on purpose, and must not be forgotten.** §Responsbility 2 says *"Serve
Balance Daily Report"* and the shipped page **refuses every non-warehouse team at the door** —
`revenue_service` held the selling team's income and was removed with `0d4cbc4`. A selling team
reading the doc is promised a screen the system will not give them for as long as this is deferred.

### ⚠ 10 story tests fail, and deferring is what makes that a problem

They are all `DailyStatementPage.stories.tsx`, and they fail for the reason above — one of them,
*"A Selling Statement Says Its Income Is Only Expected"*, tests a mode that no longer exists.

Left alone they are now **permanently red**, which is worse than either fixing or removing them: a
suite with a known-failing file is a suite people stop reading. So the file is marked
`tags: ["!test"]` — it still RENDERS in Storybook, so the screen stays previewable and the work is
not lost, and it no longer runs as a test.

⚠ **The tag is the deferral made visible in the code**, and it must come off when the daily report
comes back. It is not a fix.

🔄 *(2026-12-15)* **The selling team's daily report is back** — as Laporan Keuangan's **Harian** tab, for both team types, and the warehouse's statement moves into it: [the-financial-report-has-a-harian-tab](../financial_report/context_decision.md#the-financial-report-has-a-harian-tab) (owner A, not yet built — #454 prototype, #455 read, #456 live). Q8 is answered by it: the daily report is Laporan Keuangan's, read from each owning service. The 80% warning's daily-report half stays deferred.

🔄 *(2026-12-15, later)* **Not as a table of days.** The owner moved Harian into the periods (*"harian is in group bulanan and tahunan, not tab"*): Laporan Keuangan on Harian is ONE day's Laba Rugi and Neraca beside the day before; the warehouse's statement does **not** move — its Laporan stays — [harian-is-a-period-beside-bulanan-and-tahunan](../financial_report/context_decision.md#harian-is-a-period-beside-bulanan-and-tahunan). A selling team's day-by-day table stays deferred.

## found-posts-without-a-handshake

> The owner, in chat — *"q2 no"*, answering [Q2](./context_clarify.md#question).

**The verdict.** Cause 5 — `found`, a lost good turning up again — posts **unilaterally**. No
acknowledgement, no accept step, no two-phase shape. The warehouse says *"we found it"* and the
owning team's balance moves back the same instant.

⚠ **This closes against the recommendation**, which asked for cause 6's handshake or at minimum a
notify-and-dispute. Recorded as decided; the argument it overrules is kept below because one half of
it is now load-bearing rather than merely unaddressed.

### ✅ It ratifies the shipped code exactly

`found` is not a screen anybody visits — it is a **`StockDamageKind` on a stock adjust**, posted
inside that adjust's transaction from
[stock_adjust.go:259](../../../backend/services/inventory_service/inventory_v1/stock_adjust.go#L259).
There was never a place for a handshake to go, and now there does not need to be one.

```mermaid
sequenceDiagram
participant W as Warehouse person
participant I as inventory_service
participant L as liability ledger
participant O as Owning team

W->>I: StockAdjust — 3 units found
I->>L: PostStockDamage(kind found) — same transaction
L-->>O: balance moves. No consent, no notice
Note over O: The owner learns of it by reading the pair detail
```

### ✅ What it settles for the frontend

**No fourth screen.** An acknowledgement would have needed an inbox of asserted charges with
accept/reject — the same shape as §Payment Flow. §Frontend Requirements stays at three requirements
on two pages, and the balance context's `implementation_analysis` is unblocked by this answer.

### ⚠ What it makes load-bearing — and this is the half that got heavier

Cause 4 is safe unilaterally because the warehouse is typing a debt **against itself**. Cause 5 is
that entry running **backwards**, in the warehouse's own favour. With the handshake refused, the
owning team's only remaining recourse is to **dispute** — which is
[Q5](./context_clarify.md#question), still open, and which no longer has a fallback behind it.

```mermaid
flowchart TB
  F["warehouse posts 'found'"] --> B["owner's balance rises. No consent"]
  B --> Q{"owner disagrees"}
  Q -->|"handshake — REFUSED"| X["nothing to refuse"]
  Q -->|"dispute — Q5, still open"| Y["undesigned"]
  Q -->|"today"| Z["nothing at all"]
```

⛔ **And it can push a team through its threshold.** Per
[the-block-stops-orders-only](#the-block-stops-orders-only) that refuses their next order — so one
warehouse's unilateral assertion can stop another team trading, with no step at which they were
asked. That is the cost of this decision stated plainly, not an objection to it.

### ⚠ It promotes a reporting gap into a control gap

The decision would be self-limiting if a find could only give back what the warehouse had previously
conceded. **It cannot be checked that it does.**
[technical Critique 10](../../technical/balance/team_balance_design_clarify.md#critique) established
that `reversal` is a **boolean** and the find posts under its **own** movement id, so nothing in the
ledger ties a find to the loss it repays — *"how much of loss #91 is still outstanding"* is
unanswerable today.

**→ `reverses_group_id` was a traceability nicety while a handshake existed. It is now the only thing
that could bound a find to its loss** — and it remains unbuilt.

### What this does NOT settle

| | |
| --- | --- |
| whether the owner is **notified** | refusing an acknowledgement is not the same as refusing a notice. Nothing notifies anybody today |
| [Q5](./context_clarify.md#question) — the dispute window | untouched, and now carrying the weight this decision set down |
| the **stock** side of a find | the goods return to the owner ([technical Q3](../../technical/balance/team_balance_design_clarify.md#question)), which is a separate question and still open |

**✅ RULE 11 re-examination: no contradictions.** The doc never promised cause 5 a handshake —
§What Warehouse Can Receivable lists `found` flatly, and §Payment Flow's two-phase shape is written
about payments alone. [Critique 2](./context_clarify.md#critique) was an argument *for* one, not a
record that the doc claimed one.

## the-cross-markup-belongs-to-the-product

> The owner, in chat — *"lets talk about markup cross product in balance, its not should be there, its
> product service responsbility"*, then *"remove from balance frontend"*.

**The verdict.** The cross-product markup is **`product_service`'s**, not balance's. It is a property
of a PRODUCT, not of a credit relationship, and it stops being presented on the balance screens.

⚠ **The scope of this pass is the FRONTEND**, because that is what was asked. The column, the proto
field and the posting still exist — see [§What is NOT done](#-what-is-not-done-and-it-is-the-load-bearing-half).

### ✅ The argument is stronger than it was made — the markup ALREADY lives in product_service

This was not a preference between two homes. **Both homes are built**, and they disagree:

| | where | who reads it |
| --- | --- | --- |
| `products.cross_markup_bps` | `product_service`, migration `00003`, with its own RPCs and tests | the product detail's **Price tab** — what a cross-selling team is SHOWN it will pay |
| `liability_terms.product_markup_bp` | `liability_service` | [`order_fees.go:144`](../../../backend/services/liability_service/liability_v1/order_fees.go) — what that team is actually CHARGED |

```mermaid
flowchart TB
  P["products.cross_markup_bps — per PRODUCT"] --> S["Price tab — what the team is SHOWN"]
  L["liability_terms.product_markup_bp — per PAIR"] --> C["order_fees.go — what the team is CHARGED"]
  S -.->|"can differ, silently"| C
```

⛔ **So the price a cross-selling team reads and the fee it is billed come from two different
numbers, and nothing keeps them equal.** That is the contradiction, and it is recorded in full in
[the clarify file](./context_clarify.md#two-markups-exist-and-the-screen-and-the-ledger-read-different-ones).

### Why the product is the right owner, in this system's own terms

| | |
| --- | --- |
| a rate that varies **per product** cannot be one number per counterparty | a team lending a 2% commodity and a 30% specialty item has one `liability_terms` row for both |
| the fee is a **cost transfer**, not credit | the goods left the owner's stock and do not come back — that is a fact about the goods, and it does not change because the borrower's credit limit does |
| balance's job is what teams **owe each other** | it should be told the amount, not asked to compute the rate |

### The spec — what was removed from the frontend

| | |
| --- | --- |
| `TermsEditDialog` | the Markup field, its state, and the bp↔percent helpers |
| `TermsPanel` | the Markup stat |
| locales | `terms.markup` / `terms.markupHelp`, both languages |
| the story | now asserts the markup is **NOT** on the panel, rather than asserting its value |

### ⛔ What is NOT done, and it is the load-bearing half

**The ledger still charges from `liability_terms.product_markup_bp`.** Removing the field from the
form does not move the number, and `LiabilityTermsSet` is an **upsert that writes that column on every
call** — so a form that stopped sending it would have zeroed the cross fee on every unrelated credit-limit
edit.

**→ The dialog therefore passes the stored value through unchanged.** It is a deliberate bridge,
commented as one at the call site, and covered by an e2e that asserts a fee edit leaves the markup
alone. ⚠ **It must be deleted in the same change that moves the charge**, or it becomes a mystery.

**→ What is still open is the backend move**, and it is not mine to pick:
[technical Q10](../../technical/balance/team_balance_design_clarify.md#question).

🔄 *(2026-11-16, re-audit)* **Built** — the backend move this section left open: `liability_terms.product_markup_bp` is dropped with the terms log's two markup columns (liability `db_migrations/00010_drop_terms_product_markup.sql`; the field reserved in `proto/warehouse/liability/v1/liability.proto`), liability reads no markup — the product fee posts the order lines' frozen totals, priced at the product's own `cross_markup_bps` (`liability_service/liability_v1/order_fees.go`) — and `TermsEditDialog.tsx`'s pass-through bridge is deleted ([the-ledger-charges-the-frozen-line-total](../../technical/balance/team_balance_design_decision.md#the-ledger-charges-the-frozen-line-total)); the *What is NOT done* text above is history.

## an-accepted-payment-is-final

> The owner, in chat *(2026-10-01)* — *"remove it, when accept it, its final and cannot change or
> reversed"*. Answers [Q11](./context_clarify.md#question), and financial_account's
> [Q14](../financial_account/context_clarify.md#question) with it.

**The verdict.** When the creditor accepts a payment, it is **final**. It cannot be changed, and it
cannot be reversed. §Payment Flow's lifecycle is now exactly what the code does.

⚠ **This went against the recommendation.** I recommended keeping the reverse, so that a mistaken
accept could be corrected with a record linked to the payment. The owner chose the stricter rule: the
check happens **before** accepting, never after.

```mermaid
stateDiagram-v2
  [*] --> pending: payer records, with proof
  pending --> accepted: creditor accepts, posts the settling entry
  pending --> rejected: creditor rejects, posts nothing
  accepted --> [*]: final
  rejected --> [*]: final
```

### The spec — what was removed

| | |
| --- | --- |
| proto | `rpc LiabilityPaymentReverse` and its request/response messages. `LIABILITY_PAYMENT_STATUS_REVERSED = 3` is **reserved**, number and name, so it can never come back with a different meaning |
| handler | `payment_reverse.go` and its six unit tests |
| race audit | `TestRace_LiabilityPaymentConfirmAgainstReverse`. The confirm-only race and the confirm-against-reject race stay |
| `paymentPosting` | loses its `reversal` parameter. A payment posts once, at accept, and nothing un-posts it |
| frontend | the `REVERSED` status label, in both locales. No screen had ever called the RPC |
| schema | **nothing.** `status` is `TEXT` with no CHECK. A stray `reversed` row reads as `UNSPECIFIED`, and none should exist because no screen ever produced one |

### What it means for each party

| | |
| --- | --- |
| the creditor | accepting says *"the money is in our account"*, so check the proof against the bank first. A mistaken accept stays: the debt is settled whether or not the money arrived |
| the payer | a rejected claim is also final. They record a **new** payment if they still mean to pay |
| financial accounts | [a-team-payment-posts-on-accept](../financial_account/context_decision.md#a-team-payment-posts-on-accept) posts the two `team_payment` rows, and **nothing ever removes them**. There is no reverse event to listen for, so FA Q14 is closed |

✅ **The tests that now hold the rule** are the ones that already existed:
`TestPaymentConfirm_CannotBeConfirmedTwice` and `TestPaymentReject_RefusesAConfirmedPayment`. Between
them, nothing can move a payment out of `accepted`.

🔄 2026-11-18 — a new arm BEFORE the accept: [a-pending-payment-is-cancelled-by-its-selling-team](#a-pending-payment-is-cancelled-by-its-selling-team) lets the paying selling team's owner or admin take a still-pending claim back — `pending → cancelled`, posting nothing. `accepted` stays final: a cancel of an accepted payment is refused (FailedPrecondition), and the row lock makes a cancel racing an accept lose cleanly.

---

## a-transfer-charge-is-a-transfer-fee

> Owner, in chat (2026-10-19): *"yes, i follow your recomendation"* — to [Q13](./context_clarify.md#question), *"does a
> transfer's courier charge get its own type in the balance ledger?"*. As recommended.

**The verdict.** The courier's charge at the receiving warehouse's door on a warehouse transfer is posted as its own source type,
**`TRANSFER_FEE`**, keyed by the transfer. It is never posted as `INCIDENTAL_FEE`, whose key is a restock: transfer 41 and
restock 41 would share a key, and the second would be dropped as a duplicate.

```mermaid
flowchart LR
  R["restock 41 - Rp 5.000"] -->|"INCIDENTAL_FEE, 41"| L["the ledger - Melati owes Gudang B"]
  T["transfer 41 - Rp 3.000 at B's door"] -->|"TRANSFER_FEE, 41"| L
```

**The spec.**

| | |
| --- | --- |
| the type | `TRANSFER_FEE`, business word `transfer_fee`, beside `INCIDENTAL_FEE` |
| `source_id` | the transfer's id |
| who owes whom | the selling team (`team_id`) owes the warehouse that paid the courier at its door (B, `to_warehouse_id`) |
| from | `WarehouseTransferAccepted`: `warehouse_additional_cost` and its note. 0 posts no row |
| the note | the same rule as an incidental fee ([an-incidental-line-must-say-what-it-was-for](#an-incidental-line-must-say-what-it-was-for)) |
| posted | once per transfer, by balance from the event ([balance-posts-the-transfers-on-site-debt-from-the-event](../inventory/warehouse_transfer_decision.md#balance-posts-the-transfers-on-site-debt-from-the-event)) |
| not built | liability has no subscription to `warehouse-transfer-accepted` and no case for it in `push_handler.go`, so today the charge is booked nowhere |
| your doc | §What Things That Affect The Team Balance, cause 2, says *"to receive restock"*. Widening it to a transfer is yours: [cause-2-names-the-restock-only](./context_clarify.md#cause-2-names-the-restock-only) |

✅ **Built 2026-11-04** (verified in code 2026-11-05) — `liability-warehouse-transfer-accepted` (`liability_service/push_handler.go`), `liability_v1/transfer_courier_charge.go` posts `transfer_fee` (`LIABILITY_SOURCE_TYPE_TRANSFER_FEE`), tests `transfer_courier_charge_test.go`, `…_race_test.go`.


## an-entry-stays-disputable-forever

> Owner, in chat (2026-10-31): *"yes, it can disputed forever"* — to [Q5](./context_clarify.md#question), *is an entry
> disputable forever?*, after I recommended withdrawing it: no dispute feature exists, and a false `found` is bounded by
> [a-surplus-claims-a-lost-unit-first](../inventory/opname_decision.md#a-surplus-claims-a-lost-unit-first). Against my
> first recommendation, a window on the entry.

**The verdict.** An entry never becomes final by time. There is **no dispute window** — no N days after which silence
counts as agreement, and no state that closes an entry against argument. An entry from any month can be contested as
much as one from today.

```mermaid
flowchart LR
  E["an entry on a team's balance"] --> D["contestable - today, next month, any month"]
  F["a found from the warehouse"] -->|"once stock problems are built"| C["must claim an open lost problem first"]
  C --> M["so a found reverses only a real loss"]
```

| | |
| --- | --- |
| a window | none — no entry is agreed by silence |
| a dispute feature | none is built or designed; contesting an entry happens between the teams |
| the false `found` | bounded by [a-surplus-claims-a-lost-unit-first](../inventory/opname_decision.md#a-surplus-claims-a-lost-unit-first): a found unit claims an open `lost` problem before any money comes back — ⛔ not built (`warehouse_stock_problems` does not exist) |
| ✅ built | nothing to build — no window exists today |

**What it costs — accepted.** Nothing in the system says an old figure is settled; a month already reported can still be
argued over.

🔄 *(2026-11-16, re-audit)* **Built** — the *false `found`* row's bound: `warehouse_stock_problems` exists (inventory `db_migrations/00035_opname_sessions.sql`), a lost unit writes its row (`inventory_service/inventory_mutations/post_problem.go` `PostShelfProblem`, and a count's shortage in `post_count.go`), and a surplus claims the oldest open `lost` problem before any new batch is minted — `LoadCountBook` reads `OpenLosses`, `SettleCount`'s FOUND step writes the claim lines (`inventory_mutations/post_count.go`; a found report through `post_found.go`) — [a-surplus-claims-a-lost-unit-first](../inventory/opname_decision.md#a-surplus-claims-a-lost-unit-first); the *⛔ not built* cell above is history.

## a-payment-always-moves-money

> Owner, in chat (2026-10-31): *"cash you mean is bank transfer ?"*, then *"yes"* to *"a payment always moves money from
> one account to another, with proof attached — never goods, and no netting of its own"*. It answers
> [Q3](./context_clarify.md#question) (repaying in goods) and
> [team balance Q2](../../technical/balance/team_balance_design_clarify.md#question) (an `offset` method), both as one
> question.

**The verdict.** A payment between two teams is **money moving** from one of the payer's financial accounts to one of
the receiver's — a bank transfer, an e-wallet transfer, or cash handed over from a cash box — always with proof attached
([a-payment-must-carry-proof](#a-payment-must-carry-proof)). It is never goods, and there is no netting method: the pair
balance already nets ([the-grain-is-the-team-pair](#the-grain-is-the-team-pair)).

| | |
| --- | --- |
| a bank account | a bank transfer — its screenshot |
| an e-wallet | a wallet transfer — its receipt |
| a cash box | cash handed over — a photo of the signed handover note |
| goods instead of money | **no** — goods moving is a restock; if the teams agree it settles money, a payment is recorded beside it, each a record of its own kind |
| netting | **not a payment** — what W owes A and what A owes W post into one pair balance, so it already reads as the net, and one payment settles it |

```mermaid
flowchart LR
  E1["W owes A - 300k, lost goods"] --> B["the pair balance - A owes W 700k"]
  E2["A owes W - 1M, fees"] --> B
  B --> P["one payment of 700k - money from an account, with proof"]
  G["goods sent instead"] -.->|"a restock, not a payment"| R["restock"]
```

**What it closes:** [a-payment-must-carry-proof](#a-payment-must-carry-proof) named `offset` as still open — it is not a
method. My own recommendation to allow `offset` was made before reading the pair grain, and was wrong.

✅ **Built** — nothing to change: a payment already names `from_account_id` and `to_account_id`, any of the three
account types, and refuses without proof.

## a-return-may-carry-the-couriers-ask

> Owner, in chat (2026-10-31): *"return have to. but its courrier rarely ask"* — to [Q4](./context_clarify.md#question),
> *is the return half of `cod_fee` in scope now?* Against my *later*.

**The verdict.** The return half is in scope. When a warehouse person **accepts a return**
([order_return.md](../order/order_return.md), *"Warehouse Person Accepting Return"*), they may enter what the courier
asked at the door — **optional**, because the courier rarely asks. If they enter one, the selling team owes the
warehouse that amount, exactly as a restock's courier charge does
([cod-fee-is-the-couriers-incidental-ask](#cod-fee-is-the-couriers-incidental-ask)).

```mermaid
flowchart LR
  R["a returned parcel arrives"] --> A["the warehouse person accepts the return"]
  A --> Q{"did the courier ask anything?"}
  Q -->|"usually not"| N["nothing posted"]
  Q -->|"yes - amount and note"| E["the return-accepted event carries it"]
  E --> L["liability - the selling team owes the warehouse"]
```

| | |
| --- | --- |
| where it is entered | the return accept, by the warehouse person — an amount and a short note, both optional, empty by default |
| ⚠ my spec — the shape | the restock's: `warehouse_additional_cost` and its note on the accept, carried by the accepted event, posted by liability from the event ([restock_courier_charge.go](../../../backend/services/liability_service/liability_v1/restock_courier_charge.go)) |
| the entry | `INCIDENTAL_FEE`, the selling team owing the warehouse, keyed by the order |
| empty | posts nothing — the common case |
| `inventory/return.md` | still unplanned: this is the money at the door, not the stock side of a return |

✅ **Built 2026-11-02**, with the accept ([the-return-accept-is-built-before-its-stock-half](../order/context_decision.md#the-return-accept-is-built-before-its-stock-half)).
The crew's **Accept Return** dialog takes the amount and the note (required above 0 —
[an-incidental-line-must-say-what-it-was-for](#an-incidental-line-must-say-what-it-was-for)); `OrderReturnAccepted` carries
both, and liability posts the selling team's debt to the warehouse once per order, nothing for 0. ⚠ my build detail: the
entry is **`return_incidental_fee`**, keyed by the order — not `INCIDENTAL_FEE` as the table says. `INCIDENTAL_FEE`'s
source is a restock, and the ledger's key is (team, counterparty, source type, source id, reversal): an order and a restock
with the same number would collide, the second charge swallowed as a redelivery and labelled *restock #…*. The history
reads *"Courier at a return · order #N"*, and the daily statement's courier column sums both.

## a-creditor-may-request-payment

> Owner, in chat (2026-10-31): *"yes"* — to [Q6](./context_clarify.md#question), *how does a creditor ask a debtor to
> pay?*, on the payment request recommended. As recommended.

**The verdict.** A creditor may send a **payment request**: a notice to the debtor that it is owed, which **posts
nothing and blocks nothing**. Payment still starts with the debtor, through the payment flow as it is
([the-debtor-claims-the-creditor-decides](#the-debtor-claims-the-creditor-decides)). Lowering the limit stays the last
resort, never the way to ask.

```
Gudang Bekasi is owed Rp 700.000 by Toko A
  Bekasi presses Request Payment on the pair detail
  → Toko A sees on its balance: "Gudang Bekasi asks you to pay Rp 700.000"
  → Toko A pays through the payment flow, or does not — nothing moves by itself
```

```mermaid
flowchart LR
  C["the creditor - Request Payment"] --> N["a notice on the debtor's balance"]
  N --> D["the debtor pays - the payment flow, as it is"]
  C -.->|"last resort, unchanged"| L["lower the limit"]
```

| | |
| --- | --- |
| who sends it | the creditor team's owner and admin, from the pair detail |
| what it says | who asks, the amount owed at that moment, when |
| what it moves | nothing — no entry, no block, no due date |
| what the debtor sees | the request on its balance and on the pair detail, until it pays or the request is replaced |
| built | ✅ 2026-11-02 — see below |

✅ **Built 2026-11-02.** `LiabilityPaymentRequestSend` (liability migration `00012`, one request per pair, replaced by a
second) for the creditor's owner and admin; the request rides `LiabilityPosition.payment_request` on both sides of the
pair, and the debtor recording a payment to that creditor clears it. The pair detail carries **Request Payment** (a
confirm, then *"You asked Toko A to pay …"*) and, for the debtor, a warning — *"Gudang Bekasi asks you to pay Rp
700.000"*; the liability list badges the row. ⚠ my build detail: a request is cleared by RECORDING a payment, not by
its acceptance — the debtor has answered, and a rejected payment does not bring the request back.

## no-outsider-is-owed-in-the-system

> Owner, in chat (2026-11-02): *"thats not happen"* — to [Q7](./context_clarify.md#question), *are external payables —
> suppliers, couriers — in scope?*, asked as *does a courier ever bill monthly instead of being paid at the door?*

**The verdict.** No outsider is ever owed in the system, so there are no external payables to design. A supplier is paid
when the restock is raised ([a-restock-must-name-the-account-that-paid](../financial_account/context_decision.md#a-restock-must-name-the-account-that-paid)),
and a courier is paid at the door — never billed monthly.

| outsider | paid | recorded |
| --- | --- | --- |
| a supplier | when the restock is raised, from a named account | the restock and the account |
| a courier, on a restock or a return | at the door, from the warehouse's cash box | owed back by the selling team ([cod-fee-is-the-couriers-incidental-ask](#cod-fee-is-the-couriers-incidental-ask), [a-return-may-carry-the-couriers-ask](#a-return-may-carry-the-couriers-ask)) |
| a courier billed monthly | — | does not happen |

```mermaid
flowchart LR
  S["a supplier"] -->|"paid at the restock"| A["an account"]
  C["a courier"] -->|"paid at the door"| B["the warehouse's cash box"]
  M["a monthly courier invoice"] -.->|"does not happen"| X["nothing to design"]
```

**When it comes back:** a contract courier that invoices — then the invoice is the warehouse's expense on the day it is
paid, from the account that paid it.

## an-operating-cost-never-moves-a-team-balance

> Owner, in chat (2026-11-02): *"i follow your recomendation"* — confirming the overtaken list, which named [Q1](./context_clarify.md#question), *does an
> operating cost ever move a team balance?* Your own ruling of 2026-07-21, until now written only in a migration's comment.

**The verdict.** An operating cost — payroll, electricity, ads — **never** moves a team balance. It is an expense of the
team that paid it, and it is **never recharged onward**: a warehouse's payroll is the warehouse's cost, not the selling
teams' it fulfils for. A balance moves only for what crosses between two teams.

```
warehouse payroll Rp 8.000.000   → an expense, on the warehouse's team        ✅
                                 → a balance with the selling teams           never
```

| | |
| --- | --- |
| an operating cost | one `expense_records` row, on one team |
| a team balance | moved only by what crosses between two teams — fees, goods, payments |
| the source | `expense_service` migration `00001`: *"never recharged onward"* (owner, 2026-07-21) |
| also closes | [cost Q2](../../technical/cost/design_clarify.md#question), *does a cost also move the team balance?* |
| ✅ built | nothing changes |

## an-orders-warehouse-fee-is-read-on-the-order

> Owner, in chat (2026-11-02): *"i follow your recomendation"* — confirming the overtaken list, which named [Q9](./context_clarify.md#question), *should one
> order's warehouse fee be readable beside its settlement?*

**The verdict.** Yes, and it already is. The order keeps its own warehouse fee
([warehouse-prices-balance-records](../teams/warehouse/context_decision.md#warehouse-prices-balance-records)), so the
order's page shows it beside the order's settlement. No `order_id` filter on the liability entry list, and no copy of
the fee in settlement's ledger.

```mermaid
flowchart LR
  W["WarehouseFeeCalculate"] --> O["the order keeps the fee"]
  O --> P["the order's page, the fee beside its settlement"]
  O --> B["balance records the amount"]
```

| | |
| --- | --- |
| the fee | on the order — `selling_service` migration `00019` |
| where it is read | the order's page |
| `LiabilityEntryListFilter.order_id` | not added |
| ✅ built | nothing to build |

---

## the-liability-day-is-the-jakarta-day

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: the liability daily report groups by UTC day (`liability_v1/liability_daily.go`, pinned by its tests) — move it to Jakarta days?

**The verdict.** Yes. The liability daily view groups by the **Jakarta day** with Jakarta-midnight bounds, like every other day in the system ([the-system-runs-on-jakarta-time](../../technical/architecture/context_decision.md#the-system-runs-on-jakarta-time)): an amount owed at 06:00 WIB lands on that WIB day, not the UTC day before. Its tests move with it. ⚠ Not built.

✅ Built 2026-11-05 — `liability_v1/liability_daily.go` groups by `(created_at AT TIME ZONE 'Asia/Jakarta')::date` and reads the period's dates as Jakarta midnights; tests `TestLiabilityDaily_AnAmountOwedBefore0700WIBLandsOnItsJakartaDay`, `TestLiabilityDaily_TheLastDayOfThePeriodCountsInFull` (now in WIB); perf `TestPerf_LiabilityDaily` — plan unchanged, not heavy ([rpc.md](../../services/liability_service/rpc.md#bucketing--the-jakarta-day)).

---

## the-warehouse-statement-says-ongkir-cod

> Owner (Heri), in chat (2026-11-12): *"A"*, as recommended — to: the warehouse's daily statement's old *COD* column and notice were renamed *Biaya kurir* / *Courier charges* (Team Balance's ledger word, [the-ledger-speaks-the-business-words](#the-ledger-speaks-the-business-words)); the restock screens call the same money *Ongkir COD* from the warehouse's side ([the-warehouse-sees-the-cod-it-paid](../../technical/frontend/restock_decision.md#the-warehouse-sees-the-cod-it-paid)). A: *Ongkir COD*, the warehouse's own word; B: keep *Biaya kurir*.

**The verdict.** On the warehouse's daily statement the courier's money is **Ongkir COD** (id) / **Courier COD** (en) — the words its restock screens already use. *Handling fees* stays renamed *Biaya pesanan* / *Order fees*. Team Balance's ledger keeps its own *Biaya kurir …* rows. The page stays deferred ([the-daily-report-is-deferred](#the-daily-report-is-deferred)).

---

## a-pending-payment-is-cancelled-by-its-selling-team

> Owner's acceptance checklist, [docs/acceptances/balance/payment.md](../../acceptances/balance/payment.md) (hfrada b63a43bb, 2026-11-17 — on `backup/inventory` the owner's): *`selling:owner · selling:admin` wants to take back a wrong payment (pending · wrong amount) / cancel payment / payment cancelled · warehouse no longer sees it to confirm · liability balance unchanged · operational account balance unchanged · selling team can make a new payment*; under the checklist's rule *"Only a role that CAN do it. A refused role gets no row"* ([guide.md](../../acceptances/guide.md)). Confirmed by the owner (2026-11-18, *"is decided right ?"*) when the agent asked it again.

**The verdict.** A payment still **pending** (recorded, not yet accepted or rejected) can be **cancelled by the paying selling team's owner or admin** — no other role, and not a warehouse payer. A cancelled payment moves no money (none moved while pending), leaves the creditor's confirm list, stays in the history marked cancelled, and the team may pay again. It is a new arm *before* the accept, so [an-accepted-payment-is-final](#an-accepted-payment-is-final) is untouched. ⛔ Not built — backlog #81.

✅ Built 2026-11-18 — `LiabilityPaymentCancel` with `LIABILITY_PAYMENT_STATUS_CANCELLED = 5` (3 stays reserved; no migration — `status` has no CHECK): policy Root, Administrator, Selling Owner, Selling Admin; the payer's own payment only (another team reads NotFound), only while `recorded` (accepted, rejected or cancelled → FailedPrecondition), the payer's type asked of team_service so Root inside a warehouse is refused too; the row `FOR UPDATE`, raced against confirm and reject. It posts nothing and publishes nothing, keeps the proof, drops out of the creditor's awaiting list, badge and filter, stays in both histories; paying again is a new Record. The pair detail's My payments offers **Batalkan** on a pending row to the selling Owner and Admin through a confirmation, and a cancelled row reads **Dibatalkan** in the rejected badge's tone ([rpc.md](../../services/liability_service/rpc.md#the-payer-takes-a-pending-claim-back--liabilitypaymentcancel-built-2026-11-18)).

---

## the-couriers-charge-note-is-optional

> Owner (Heri), in `default`'s desktop chat (2026-11-27): *"and note "what it was for" is optional too"* — in the same message as *"in delivery accept, sign for box is ambigue, change set arrived"* ([an-arrival-is-set-arrived](../../technical/frontend/context_decision.md#an-arrival-is-set-arrived)).

**The verdict.** The note on the **courier's charge at the door** — *What it was for* / *Untuk apa* — is **optional**. A charge above 0 with no note is saved, at the arrival and at the accept alike.

| | |
| --- | --- |
| reverses | [an-incidental-line-must-say-what-it-was-for](#an-incidental-line-must-say-what-it-was-for) (*"yes"* to Q12: every cost line requires a note) and the return's *the note required above 0* ([return_decision](../inventory/return_decision.md)) |
| ⚠ my spec — where | everywhere the field is asked, since it is one rule: a restock's Set Arrived and accept, a reshipping's arrival, a warehouse transfer's accept, a return's accept — the screens stop holding the save back, the services stop refusing (`errInboundChargeNote`, `errTransferChargeNoteNeeded`, the restock's and the return's checks) |
| unchanged | a note given is kept and shown as today; the charge itself |

⛔ Not built — backlog #146.

✅ Built 2026-11-27 (#146) — what the courier's charge was for is optional at a restock's Set Arrived and accept, a reshipping's Set Arrived and count-in, a transfer's accept and a return's accept: the services stop refusing (`errRestockCostNoteMissing`, `errInboundChargeNote`, `errTransferChargeNoteNeeded`, `errReturnChargeNoteMissing` removed) and inventory migration 00065 drops the transfer's row CHECK `warehouse_transfers_charge_has_note`; the screens stop holding the save (the shared courier form marks *Untuk apa* *(opsional)*, no error under it). An amount with no note is kept and owed as it is: the trail and timeline words name the amount alone (*courier's charge Rp 8.000*, *Courier charge Rp 15.000*), a note given reads as before, and Team Balance's postings never read the note. Pinned per site by Go tests (`…AChargeWithNoNote…`, inverted from the refusal tests) and the stories `TheNoteIsOptional`, `ACourierChargeNeedsNoNote`, `TheCourierAskNeedsNoNote`, `AChargeNeedsNoNote`, `AChargeWithNoNote`.
