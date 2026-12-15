# Decisions — `team_balance_design.md`

What the owner settled, recorded before it is acted on. **Append-only** — a decision that is later
reversed is renamed and its references grepped (RULE 12), never quietly edited away.

| decision | what it decided |
| --- | --- |
| [the-pair-detail-shows-both-logs](#the-pair-detail-shows-both-logs) | the pair detail page carries a summary AND **two separate logs** — the limit history and the balance history. They are never merged |
| [every-entry-names-who-posted-it](#every-entry-names-who-posted-it) | `actor_id` on every ledger entry — the **human**, not a system sentinel |
| [liability-stays](#liability-stays) | the context is **not** renamed off *liability*. The known cost is accepted, not refuted |
| [two-logs-two-names](#two-logs-two-names) | `liability_logs` for the balance one, `liability_terms_logs` for the limit one — neither owns the bare word *log* |
| [the-actor-was-dropped-at-every-boundary](#the-actor-was-dropped-at-every-boundary) | the human actor is already computed at the call site and thrown away — two parameters, not a sentinel |
| [terms-live-on-the-pair-detail](#terms-live-on-the-pair-detail) | Credit Terms is a **section** of the pair detail, not a screen. ⚠ opened the default-row question below |
| [the-summary-is-tiles-on-the-list](../frontend/liability_list_decision.md#the-summary-is-tiles-on-the-list) | *Summarize All Balance* is the **tiles on `/liability`** — and the totals must come from the SERVER, not the loaded page |
| [the-default-terms-row-is-a-dialog-on-the-list](../frontend/liability_list_decision.md#the-default-terms-row-is-a-dialog-on-the-list) | `counterparty_id = 0` is edited in a **dialog opened from the list**. ⚠ against recommendation. Fixes a live regression |
| [the-ledger-charges-the-frozen-line-total](#the-ledger-charges-the-frozen-line-total) | the markup is the product's, applied once at the take — the ledger posts the frozen line totals and reads no markup; `liability_terms.product_markup_bp` is dropped |
| [the-debtor-sees-the-limits-set-on-it](#the-debtor-sees-the-limits-set-on-it) | a team sees each limit set ON it, its debt and its 80% warning — on the order form and the pair detail; never anybody else's |
| [the-team-balance-screens-are-accepted](#the-team-balance-screens-are-accepted) | the Team Balance desktop screens pass design_accept; the balance log gains an All tab first | owner, as recommended | — |
| [the-team-balance-phone-layout-is-accepted](#the-team-balance-phone-layout-is-accepted) | Team Balance on a phone: blocks, filters in a sheet, the tabs scroll in one row | owner, as recommended | — |
| [the-team-balance-recorded-by-is-accepted](#the-team-balance-recorded-by-is-accepted) | the Team Balance ledger and payments gain a "Recorded by" column, the badge on a Root-written row | owner, as recommended | — |
| [the-team-page-tabs-are-a-left-nav](#the-team-page-tabs-are-a-left-nav) | the team page's five tabs become a left nav like the other detail pages; an item switches the table (owner, his own instruction, 2026-12-15) |
| [the-team-page-links-its-payments-to-pembayaran](#the-team-page-links-its-payments-to-pembayaran) | The team page lists no payments: nav Semua · Piutang · Hutang · Perubahan batas; two waiting-payment stat cards link to Pembayaran filtered by the team; Pembayaran gains a team filter (+ acceptance rows); after Buat Pembayaran → Pembayaran Saya |

---

## the-pair-detail-shows-both-logs

> `team_balance_design.md` §Detail Pair Team Balance — *"1. Its show general summarize · 2. Its show
> change limit history log · 3. its show change balance log"*

**The verdict.** *"The Change Log"* in §Frontend Requirements 3 was **two logs, not one**, and the
owner has now named them separately. The pair detail page carries three things: the pair's summary,
the **credit-limit history**, and the **balance history**.

This closes the clarify's Q6 — *"which log does item 3 mean, the entries or the limit history?"* — and
it closes it against that file's recommendation of picking one. The answer was both.

```mermaid
flowchart TB
  P["pair detail — warehouse 11 and selling 12"]
  P --> S["1. general summarize"]
  P --> L["2. change LIMIT history log"]
  P --> B["3. change BALANCE log"]

  S --> S1["the position, split into the two directions"]
  L --> L1["a RULE that changed — old limit to new, who, why"]
  B --> B1["money that MOVED — fees, reimbursements, payments"]

  L1 -.->|"different grain, never merged"| B1
```

### Why they must not merge

They answer different questions and only one of them is a ledger.

| | the limit log | the balance log |
| --- | --- | --- |
| what it records | a **rule** changing | **money** moving |
| grain | one row per limit change | one row per posted entry |
| immutable? | yes, but it describes configuration | yes, and it *is* the account |
| who writes it | a person, deliberately | an event — an order placed, a restock accepted |
| what it answers | *"why is this team blocked, and who allowed it"* | *"what do we owe each other, and from what"* |

Merging them into one stream would put a configuration change in a column headed *Amount*, and would
make the running balance meaningless on the rows that moved no money.

### Why BOTH belong on this page

The question a person actually arrives with is *"why is this team blocked?"* — and answering it needs
both halves at once: what they owe, **and** what they were allowed. Splitting them across two screens
makes the reader hold one number in their head while they go and find the other.

### The spec

| | |
| --- | --- |
| 1. general summarize | the pair's position, rendered as **two directions**, never a bare signed number |
| 2. limit history | `LiabilityTermsHistoryList`, filtered to this counterparty. ⚠ **Both limits nullable** — `absent`, `0` and a number are three different acts |
| 3. balance log | `LiabilityEntryList` for the pair, in its four cuts — receivable, payable, my payments, their payments |
| paging | **three independent page numbers.** One shared number would turn to page 2 of a log the reader is not looking at |
| the panel | `features/liability/ChangeLogPanel` — a DOMAIN component, because two pages now read it |

### What it does NOT settle

⚠ **Where a limit is WRITTEN.** Showing the history here says nothing about which screen sets the
limit, and the Credit Terms screen (`/liability/terms`) is still not named in §Frontend Requirements.
That is [Q7 in the clarify](./team_balance_design_clarify.md#question), and it still blocks
`design_accept` on a finished prototype.

---

## every-entry-names-who-posted-it

> The owner, in chat — *"yes"*, answering [Q4](./team_balance_design_clarify.md#question):
> should `liability_entries` carry an actor?

**The verdict.** Every ledger entry records **the person who caused it**. Not the service, not the
event — the human whose act produced the money movement.

⚠ **This closes the first half of Q4 and REVERSES my recommendation on the second.** I proposed a
reserved id meaning *"posted by the system"* for causes 1–5, on the reasoning that five of the six
post from events so *"the service, not a person"* was the honest answer. **The code says otherwise:**
the person is already at hand and is dropped at the boundary.

```mermaid
flowchart LR
  ctx["actorFrom(ctx) — restock_request_fulfill.go:191"] --> a["AcceptedBy"]
  ctx --> b["AcceptedByUserID"]
  ctx --> c["costLines[i].ActorID"]
  ctx --> d["the restock events"]
  ctx -.->|"NOT passed — the signature has no actor"| e["PostRestockOutlay"]
  e --> f["the ledger entry — anonymous"]
```

A column reading *"system"* for five of six causes would cost a migration and answer nothing:
[business Critique 8](../../business/balance/context_clarify.md#critique) — *a team disputing a
charge must see who recorded it* — would still be unanswerable, and the threshold makes that acute,
because a charge nobody can explain can now stop a team trading.

### The spec

| | |
| --- | --- |
| the column | `actor_id` on `liability_entries`, **NOT NULL** |
| what fills it | the **human** who acted — the person who accepted the restock, cancelled the order, recorded the damage |
| how it gets there | **two more parameters**, on `PostRestockOutlay` and `PostStockDamage`. The value already exists at both call sites |
| `0` | reserved for a genuinely unattended posting — a scheduled job. **Today nothing qualifies** |
| backfill | ⚠ **impossible.** Rows written before this cannot be attributed, and there is no source to recover it from. Every day of trading adds more |

### ⚠ One sentinel, two meanings — fix it in the same pass

`liability_payments.recorded_by` / `confirmed_by` are documented as *"0 when unknown"*. If entries
use `0` for *the system*, one value means two things inside one service. A payment is **always** a
person's act, so `0` there is not a state worth having:

| | today | should be |
| --- | --- | --- |
| `liability_entries.actor_id` | — | `0` = the system, and nothing writes it yet |
| `liability_payments.recorded_by` | `0` = unknown | never `0` |
| `liability_payments.confirmed_by` | `0` = unknown | never `0` while confirmed |

### It rides with a migration that is already approved

[the-ledger-speaks-the-business-words](../../business/balance/context_decision.md#the-ledger-speaks-the-business-words)
is decided and unrun, and touches this same table. Adding `actor_id` in that migration costs one
pass instead of two.

---

## liability-stays

> The owner, in chat — *"just keep liability as before i ask change name to balance log"*, after
> floating `balance_logs` and reading what a whole-context rename would cost.

**The verdict.** The service, the proto package, the tables and the frontend route **keep the
`liability` name**. The rename is **cancelled**, not deferred.

```mermaid
flowchart LR
  subgraph "kept"
    A["liability_service"]
    B["warehouse.liability.v1"]
    C["liability_entries · liability_balances"]
    D["liability_payments · liability_terms"]
    E["/liability · liabilityClient"]
  end
  P["proposed: balance_entries, balance_service, …"] -.->|"cancelled"| A
```

### ⚠ The known cost, ACCEPTED — do not re-raise it

The objection was real and it is being accepted, not refuted. Recording it here so the next reader
does not spend the argument again:

| | |
| --- | --- |
| the objection | every posting is a **mirrored pair**, so one side's liability is the other's **receivable**. The table name describes one leg, and half its rows are named after the wrong side |
| what settles it anyway | a whole-context rename is **141 files and 2350 occurrences**, and it forces awkward names on two tables — `balance_balances` is absurd, and `balance_terms` describes a credit limit as if it were a balance |
| what stays true | the code's own comments already say the direction lives in the two team columns, not in the table's name |

### What this does NOT decide

| | |
| --- | --- |
| **the UI label** | *"Change Log"* was never in question — that is what a person reads, and `team_balance_design.md` §Detail Pair Team Balance names it |
| **the source-type words** | [the-ledger-speaks-the-business-words](../../business/balance/context_decision.md#the-ledger-speaks-the-business-words) is untouched. The **values** still become `order_fee` · `incidental_fee` · `broken_good` · `lost_good` · `found` — that migration is about what the rows SAY, not what the table is CALLED |
| **the service split** | `architecture/context.md:7` names a `balance_service`, and [architecture Q10](../architecture/context_clarify.md#question) asks whether the gate half is called that or `liability_service`. ⚠ This is **evidence** for keeping `liability` there too, not an answer — a split creates a new service, which is a different act from renaming an existing one |

### ✅ What it simplifies

The next migration carries **two** approved changes, not three: the source-type vocabulary and
[every-entry-names-who-posted-it](#every-entry-names-who-posted-it). Both land on
`liability_entries`, which keeps its name.

---

## two-logs-two-names

> The owner, in chat — *"liability_logs + liability_terms_logs, yes"*.

**The verdict.** The ledger table is **`liability_logs`**, and the credit-limit history — which does
not exist yet — is **`liability_terms_logs`**. Both names say *what they log*; neither takes the bare
word, in a design where [the-pair-detail-shows-both-logs](#the-pair-detail-shows-both-logs) put two of
them on one screen and said they must never merge.

```mermaid
flowchart TB
  P["pair detail"] --> B["balance log — liability_logs"]
  P --> L["limit log — liability_terms_logs"]
  B -.->|"different grain, never merged"| L
  B --> B1["a row is ONE LEG. group_id pairs the two"]
  L --> L1["a row is one WHOLE change"]
```

⚠ **They are not the same shape**, which is why both names are qualified: a balance row is **half** a
movement, a limit row is a **whole** change.

### The spec

| renames | to |
| --- | --- |
| table `liability_entries` | **`liability_logs`** |
| model `LiabilityEntry` · `liability_entry.go` | `LiabilityLog` · `liability_log.go` |
| proto `LiabilityEntry` · `LiabilityEntryList*` | `LiabilityLog` · `LiabilityLogList*` |
| rpc `LiabilityEntryList` | `LiabilityLogList` |
| handler `entry_list.go` | `log_list.go` |
| frontend `useLiabilityEntries` | `useLiabilityLogs` |
| the unbuilt limit history | **`liability_terms_logs`** — named now because there is one moment to make the pair consistent, and it is before the table exists |

⚠ **The API renames with the table.** Leaving the RPC saying `Entry` over a table called
`liability_logs` is the half-rename that was argued against when the whole-context rename was on the
table. It is breaking, and there is no external consumer — one `buf generate` moves both sides.

| does NOT change | |
| --- | --- |
| the `liability` prefix | [liability-stays](#liability-stays) — this decision is about the suffix |
| `liability_balances` · `liability_payments` · `liability_terms` | untouched |
| the source-type **values** | a separate decision — [the-ledger-speaks-the-business-words](../../business/balance/context_decision.md#the-ledger-speaks-the-business-words) renames what the rows SAY |
| the *"Change Log"* UI label | never in question |

### ⚠ What was traded, recorded once

**"Entry" means one side of a double-entry posting** — which is exactly what a row is, and the
model's own comment says so (*"ONE LEG of one movement"*). **"Log" says "a record of something that
happened"**, and a leg is not a thing that happened; the movement is. That precision is given up
deliberately, in exchange for the schema speaking the words the design docs use.

⚠ **The objection that was WITHDRAWN, so it is not re-raised**: *log* was argued to invite treating a
row as standing alone and breaking *two legs are one posting*. It does not, because the invariant is
held by code rather than by a noun — `group_id` ships (*"Shared by both legs of one movement"*) and
`post_entry.go` is the single construction site, writing both legs in one transaction.

### It rides the pending migration

Third and last rider on the same pass, with
[the-ledger-speaks-the-business-words](../../business/balance/context_decision.md#the-ledger-speaks-the-business-words)
and [every-entry-names-who-posted-it](#every-entry-names-who-posted-it). All three touch this one
table and this one proto. **Nothing gates them now.**

---

## the-actor-was-dropped-at-every-boundary

> A correction to [every-entry-names-who-posted-it](#every-entry-names-who-posted-it), found while
> building it. This log is append-only, so the earlier entry stands as written and this one is the
> amendment.

**What that entry claimed.** *"The person is already at hand and is dropped at the boundary"* — true
of the restock path, which is the one I checked.

**What is actually true.** It is dropped at **every** boundary, and for the two highest-volume causes
there was no channel to carry it at all.

| cause | the actor was… |
| --- | --- |
| `order_fee` · `product_fee` | ⛔ **not available.** `OrderPlacedEvent` had no actor field. `order_place.go` computes one for its own records and the event dropped it |
| `incidental_fee` | ✅ computed in `restock_request_fulfill.go`, dropped by the poster signature |
| `broken_good` · `lost_good` · `found` | ✅ computed in `stock_adjust.go`, dropped by the poster signature |
| `payment` | ✅ on the request |

⚠ **So the fix was bigger than two parameters**: `OrderPlacedEvent` and `OrderCancelledEvent` each
gained an `actor_id`, and selling_service populates both from the `eventActor(ctx)` it was already
computing. Had this not been caught, the column would have read 0 for the two causes that produce
the most rows — which is precisely the shrug the decision said it must not become.

```mermaid
flowchart LR
  O["order_place.go — eventActor(ctx)"] -->|"own records"| R1["order_events"]
  O -.->|"WAS dropped — no field"| E["OrderPlacedEvent"]
  E --> C["liability push handler"] --> L["the ledger"]
  F2["restock_request_fulfill.go — actorFrom(ctx)"] -->|"own records"| R2["4 other columns"]
  F2 -.->|"WAS dropped — no parameter"| P["PostRestockOutlay"] --> L
```

### ⚠ The cancel carries its OWN actor

`OrderCancelledEvent.actor_id` is whoever cancelled, not whoever placed. A reversal is a second act
and often a second person, and the ledger records who caused **each** movement — not who caused the
one being undone.

---

## terms-live-on-the-pair-detail

> The owner, in chat — *"is section of pair detail"*, answering [Q6](./team_balance_design_clarify.md#question).

**The verdict.** Credit Terms is **a section of the pair detail page**, not a screen of its own.
`team_balance_design.md` §Frontend Requirements names three screens and it stays three.

⚠ **This closes against the recommendation**, which argued for a screen. The argument was not
rhetorical and its consequence survives the answer — see below.

```mermaid
flowchart TB
  P["/liability/:counterpartyId — the pair detail"]
  P --> S1["summary"]
  P --> S2["the four entry tabs — money that moved"]
  P --> S3["limit history — a rule that changed"]
  P --> S4["TERMS — where the limit, fee and markup are SET"]
  D["the DEFAULT row, counterparty_id = 0"] -.->|"has no pair, so no page"| P
```

### What moves

| | |
| --- | --- |
| `pages/liability-terms/` | folds into the pair detail. `CreditMeter` and `TermsEditDialog` become `pages/liability-detail/components/` |
| the route `/liability/terms` | goes |
| `ChangeLogPanel` | **stays in `features/liability/`** — it was promoted there when a second page imported it, and it is still read by the terms section and the limit tab |
| the list of every team's terms | goes with the page. Terms are read where the pair is read |

### ⛔ The default row now has no home — and that is a NEW question, not the old one

[terms-are-team-scoped-root-is-global](../../business/balance/context_decision.md#terms-are-team-scoped-root-is-global)
sets the threshold *"per pair, with a **default row** for every counterparty without one"*, stored as
`counterparty_id = 0`. It is the rule every other row is an exception to.

A pair detail page is reached at `/liability/:counterpartyId`, and **team 0 is not a team** — there
is no pair to open, so the section that edits terms can never be shown for it.

**→ Recommend:** the default belongs to the CREDITOR, not to a pair, so it belongs on the creditor's
own settings — one field group on the team page, labelled *"terms for any team without their own"*.
The pair detail's terms section then shows the inherited value with an *"using the default"* marker
until somebody overrides it, which is what an exception-to-a-rule should look like. Filed as
[Q6](./team_balance_design_clarify.md#question) rather than assumed.

🔄 2026-12-14 — **reversed by the owner** (*"B"*): limits and terms leave the team page for a screen of their own, **Batas & Ketentuan** under Kewajiban, with every team's limit change log — [liability-is-its-own-menu-of-three](../frontend/liability_list_decision.md#liability-is-its-own-menu-of-three). The team page keeps its limit meter.

✅ Built 2026-12-14 (#448) — the limits and their change log are on Kewajiban ▸ Batas & Ketentuan (`pages/liability-limits/`); the team page has no *Terms* or *Limit changes* tab, and keeps the limit's meter (`LimitYouSet`, linking to `/liability/limits` for those who may set limits).

## the-summary-is-tiles-on-the-list

➡ **Moved** to [frontend/liability_list_decision.md](../frontend/liability_list_decision.md#the-summary-is-tiles-on-the-list) — a screen decision (owner, 2026-10-02: screen decisions live in `docs/technical/frontend/`).

## the-default-terms-row-is-a-dialog-on-the-list

➡ **Moved** to [frontend/liability_list_decision.md](../frontend/liability_list_decision.md#the-default-terms-row-is-a-dialog-on-the-list) — a screen decision (owner, 2026-10-02: screen decisions live in `docs/technical/frontend/`).

---

## the-ledger-charges-the-frozen-line-total

> Owner, in chat (2026-10-19): *"yes, per products"* — to *"is the markup set per product, or per pair of teams?"*, with
> the fix stated beside it: liability posts the frozen line totals and reads no markup;
> `liability_terms.product_markup_bp` is dropped. Answers the clarify's Q10, *"which markup does the LEDGER charge from"*,
> in a simpler form than its recommendation (read the product's rate at the fee).

**The verdict.** The markup is the **product's** — `products.cross_markup_bps`, as
[the-cross-markup-belongs-to-the-product](../../business/balance/context_decision.md#the-cross-markup-belongs-to-the-product)
already said. Inventory's take applies it and freezes each line's `total`
([inventory-computes-the-markup](../../business/order/context_decision.md#inventory-computes-the-markup)). The ledger reads **no
markup**: the product fee it posts for each owning team is **Σ that team's frozen line `total`**
([the-product-fee-is-the-line-total](../../business/order/context_decision.md#the-product-fee-is-the-line-total)).
`liability_terms.product_markup_bp` is dropped.

```mermaid
flowchart LR
  P["products.cross_markup_bps - 20%"] --> T["inventory take - line total 72.000, frozen"]
  T --> E["OrderPlaced - each line carries its total"]
  E --> F["liability - product fee = sum of the owner's line totals = 72.000"]
  L["liability_terms.product_markup_bp"] -.->|"dropped"| X["read by nothing"]
```

**The spec.**

| | |
| --- | --- |
| the rate | per product, `products.cross_markup_bps` — the same for every borrower |
| applied | once, by inventory's take — frozen on `order_items` |
| the fee | Σ `total` of the owning team's lines, one fee per owning team per order — posted as frozen, never recomputed |
| `OrderPlacedLine` | gains the line's frozen `total` (`double`, [rupiah-is-floating-point](../../business/order/context_decision.md#rupiah-is-floating-point)) — today it carries only `unit_cost` |
| `order_fees.go` | stops reading `terms.ProductMarkupBP`; sums the event's line totals |
| dropped together | `liability_terms.product_markup_bp`, its proto field and the frontend's pass-through — in one change, or the fee breaks |
| old fees | none in production to reinterpret ([no-switch-over-the-ledgers-replace-todays-tables](../stock/design_decision.md#no-switch-over-the-ledgers-replace-todays-tables)) |
| ✅ built *(2026-10-23)* | the take's line `total` was returned and discarded, so it is now kept: `StockPicker.Pick` returns it per product and `placeOrder` freezes it on `order_items.total` (selling `00023`, `DOUBLE PRECISION`, NULL before it) · `OrderPlacedLine.total = 5` (`double`) · `order_fees.go` sums the owner's totals and rounds the sum once to whole rupiah · liability `00010` drops `product_markup_bp` and the terms log's `old_/new_product_markup_bp`, rebuilding `liability_terms_non_negative`; proto fields reserved · the terms dialog's pass-through and the bridge e2e removed |

## the-debtor-sees-the-limits-set-on-it

> Owner, in chat (2026-10-23): **"yes, choose a"** — to *"can the ordering team see the limits other teams set for it?
> A, the limit itself; B, nothing; C, only the state"*. As recommended. Answers [Q9](./team_balance_design_clarify.md#question),
> *"is the 80% warning the creditor's view only?"* — no: the debtor sees it too.

**The verdict.** A team sees, for each team it owes, **the limit that team set on it**, the debt it already carries, and
how close it stands. A limit that can stop your orders is not kept from you. A team still never sees a limit set on
anybody else.

```mermaid
flowchart LR
  C["Toko Anggrek sets its limit on Toko Melati - Rp 1.000.000"] --> L["liability_terms - the creditor's row"]
  L --> R["the new read - asked by Toko Melati, the debtor"]
  D["the committed debt - Rp 980.000"] --> R
  R --> F["the order form's Debt limits - real figures, close at 80%"]
  R --> P["the pair detail - the same badge, worded from the debtor's side"]
  X["a limit Toko Anggrek set on a third team"] -.->|"never"| R
```

**The spec.**

| | |
| --- | --- |
| who sees it | the debtor team — the one the limit is set ON |
| the limit read | the creditor's row for this debtor, else the creditor's default row (`counterparty_id = 0`), else none — unlimited ([the-threshold-defaults-to-unlimited](../../business/balance/context_decision.md#the-threshold-defaults-to-unlimited)) |
| the debt read | the committed balance on the pair — the same figure the create check compares ([the-debt-check-runs-before-the-take](../../business/order/context_decision.md#the-debt-check-runs-before-the-take)) |
| the state | `ok`, `near` at 80% and above ([the-threshold-warns-at-eighty-percent](../../business/balance/context_decision.md#the-threshold-warns-at-eighty-percent)), `at_limit` when the debt has reached it |
| on the order form | the Debt limits panel shows the real figures; its `creditLimit` mark goes |
| on the pair detail | the debtor's view carries the same badge, worded from its side — *"87% of the limit Toko Anggrek set"* |
| still the creditor's | setting and changing the limit ([terms-are-team-scoped-root-is-global](../../business/balance/context_decision.md#terms-are-team-scoped-root-is-global)) |
| ✅ built *(2026-10-23)* | `LiabilityCreditByIds` on `LiabilityService` — `team_id` (the debtor, `use_scope`) stays TOP-LEVEL beside `filter.ids` (1–50, distinct, `> 0`), because the interceptor refuses a nested scope field · it reads through `CheckCredit`'s own `creditLimits` and `debtsToward`, and AT_LIMIT is `refusesCredit`, the comparison the create blocks on — two queries for any number of creditors (1,3 ms at 10 000 terms rows, not heavy) · every creditor asked about is present, unlimited included; the asking team is dropped · NEAR is `debt × 5 ≥ limit × 4`, a limit of 0 is always AT_LIMIT · `GENERAL` asks team_service for the names, under the caller's token, only when requested · the order form's Debt limits read it (one call, every creditor), its `creditLimit` mark and `mockTerms` gone, a row still reading or failed never shown as unlimited · the pair detail's debtor view: `LimitSetOnYou`, `CreditMeter` with `setBy` |

**The contract — ✅ accepted** ([contract-accepted-with-the-screens](../../development_lifecycle_decision.md#contract-accepted-with-the-screens)).
A `ByIds` read, per the service guideline.

> Owner, in chat (2026-10-23): **"yes"** — `design_accept` for this read; the backend pass may start.

| | |
| --- | --- |
| the RPC | `LiabilityCreditByIds` on liability_service |
| the filter | `team_id` — the DEBTOR, and the scope (`use_scope`); `ids` — the creditor teams asked about, 1 to 50 |
| policy | the roles that place an order or read a balance: ROOT, ADMINISTRATOR, SELLING_OWNER, SELLING_ADMIN, SELLING_CS, WAREHOUSE_OWNER, WAREHOUSE_ADMIN |
| data types | `GENERAL` (the creditor's name) and `CREDIT` |
| a `CREDIT` item, per creditor | `credit_limit` — optional, unset is unlimited; `debt`; `state` — `OK`, `NEAR`, `AT_LIMIT` |
| not paged | bounded by the ids asked for, like every `ByIds` |

---

## the-team-balance-screens-are-accepted

> In chat *(owner, 2026-11-07)* — *"A"*, as recommended, replying to the screenshots `balance_review/01…11` (the pairs list with the 80 % / over / frozen badges, a pair's detail, the ledger in its business words, the debtor's side, Make Payment, Accept with *Received into*, the order form at the limit, the limit edit), asked with: the ledger's *Receivable* / *Payable* cuts split by sign, so a payment lands under *Payable* and *Balance after* skips rows — while §Detail Pair Team Balance asked for *"change balance log"*.

**The verdict.** The **desktop** Team Balance screens are accepted — the `design_accept` gate is passed. One change to [the-pair-detail-shows-both-logs](#the-pair-detail-shows-both-logs)'s *four cuts*: the balance log gains an **All** tab, **first and the default**, showing the pair's whole running ledger in order with *Balance after* on every row; *Receivable*, *Payable*, *My payments* and *Their payments* stay as they are. The **phone** layout is not part of this accept (it has none yet — backlog #32, a prototype first). ⚠ The All tab is not built.

✅ Built 2026-11-07 — the **All** tab, first and the default on the pair detail: every movement of the pair in the ledger's order with *Balance after* on every row; the four cuts unchanged ([development_state](../../development_state/balance/context.md)). The phone layout is a Storybook prototype only (#32), not built.

🔄 *(2026-11-16, re-audit)* **Built** — the phone layout the line above calls *not built* went live 2026-11-07 under [the-team-balance-phone-layout-is-accepted](#the-team-balance-phone-layout-is-accepted): `pages/liability-list/index.tsx` and `pages/liability-detail/index.tsx` read `useIsMobile()`, with their `Mobile*` stories, and `features/liability/phonePrototype.tsx` is deleted; the *not built* words above are history.

🔄 *(2026-12-14)* The pair page loses its *Limit changes* and *Terms* tabs to **Batas & Ketentuan**, and its two payment tabs take the Pembayaran page's rows (Terima on the row, the rest in ⋯ — the inline buttons go); the list is titled *Piutang & Hutang* — [liability-is-its-own-menu-of-three](../frontend/liability_list_decision.md#liability-is-its-own-menu-of-three) (prototype accepted, owner *"A"*).

✅ Built 2026-12-14 (#448) — the team page's *Pembayaran saya* / *Pembayaran tim* tabs draw Kewajiban ▸ Pembayaran's rows (`features/liability/PaymentRows.tsx`): Terima on a waiting row from 1440, its ⋯ Terima · Tolak, our own pending payment's ⋯ Batalkan; the inline buttons are gone. *Limit changes* and *Terms* left for Batas & Ketentuan.

🔄 *(2026-12-15)* The pair page's payment rows open the payment's **popup** ([a-payment-opens-in-a-popup](../frontend/liability_list_decision.md#a-payment-opens-in-a-popup)), and its *Make Payment* reads **Create Payment** in English (*Buat Pembayaran* in Indonesian, as before) — the same modal as the Pembayaran page's ([each-payment-tab-splits-by-status](../frontend/liability_list_decision.md#each-payment-tab-splits-by-status)); owner *"A"*.

🔄 *(2026-12-15, later)* The pair page's payment tabs go (payments are read on Pembayaran, filtered by the team) and its limit log returns as *Perubahan batas* — [the-team-page-links-its-payments-to-pembayaran](#the-team-page-links-its-payments-to-pembayaran).

✅ *(2026-12-15)* Built (#452): the pair page's payment rows open the popup, and its Buat Pembayaran reads *Create Payment* in English and is a bottom sheet on a phone.

---

## the-team-balance-phone-layout-is-accepted

> In chat *(owner, 2026-11-07)* — *"A"*, as recommended, replying to the Storybook screenshots `balance_phone/01…08` (`features/liability/phonePrototype.tsx`).

**The verdict.** The phone layout of `/liability` and `/liability/:id` is the design, after [a-phone-reads-each-line-as-a-block](../frontend/context_decision.md#a-phone-reads-each-line-as-a-block) and [a-phone-filters-from-a-sheet](../frontend/context_decision.md#a-phone-filters-from-a-sheet):

| | |
| --- | --- |
| the list | each counterparty a block with its badges; the search in the row, the other filters in a bottom sheet; Default Terms a header icon |
| the pair page | a one-row header; the position card full width; the date range in the sheet |
| the tabs | the seven **scroll in one row**, the picked one kept in view — like the order page's section chips ([the-phone-header-is-one-row](../frontend/context_decision.md#the-phone-header-is-one-row)), not a *View* dropdown |
| every log | ledger entries, payments and limit changes each a block |

Closes the phone half left open by [the-team-balance-screens-are-accepted](#the-team-balance-screens-are-accepted). ⚠ Not live (the Storybook switch).

✅ Built 2026-11-07 — the phone layout is live: `/liability` and `/liability/:id` read `useIsMobile()` (the Storybook-only switch `features/liability/phonePrototype.tsx` is deleted), and the `PhonePrototype*` stories are the pages' `Mobile*` stories now ([development_state](../../development_state/balance/context.md)).

✅ Built 2026-11-07 — the list's search / type / awaiting and the pair's date range / direction / side are applied on the server before paging (backlog #34), so every tab, the All ledger included, reads the whole history; Balance after stays the true running balance.

🔄 *(2026-12-14)* The pair page's tabs are **five** now (Semua · Piutang · Hutang · Pembayaran saya · Pembayaran tim), and the list's *Default Terms* header icon goes — the default row leads Batas & Ketentuan — [liability-is-its-own-menu-of-three](../frontend/liability_list_decision.md#liability-is-its-own-menu-of-three).

✅ Built 2026-12-14 (#448) — five tabs scrolling in one row; a payment block carries Terima and its ⋯ (a bottom sheet); the list's header has no *Default Terms* icon.

---

## the-team-balance-recorded-by-is-accepted

> Owner (Heri), in chat (2026-11-12): *"A"*, as recommended — to the Storybook prototype (`Pages/Prototypes/TeamBalanceRecordedBy`, screenshots of the ledger and payments tables, desktop and phone) of [an-override-shows-a-platform-badge](../../business/user/context_decision.md#an-override-shows-a-platform-badge)'s *a record that names nobody today gains the name and the badge*, for the two Team Balance tables that named nobody.

**The verdict.** Accepted as shown. The Team Balance **ledger** and **payments** tables gain a **Recorded by** column on desktop and a muted *Recorded by …* line on phones — the same shape as the Expenses list's ([the-override-badge-is-accepted-as-by-root-team](../../business/user/context_decision.md#the-override-badge-is-accepted-as-by-root-team)) — naming the person (`ActorName`), with **by Root team** beside a row Root or the System Administrator wrote from outside the team. The wording follows [every-entry-names-who-posted-it](#every-entry-names-who-posted-it).

| | |
| --- | --- |
| ledger | `LiabilityLog.actor_id` (stored, never filled) is served; `is_override` added |
| payments | `recorded_by` (served) is shown; `recorded_is_override` added |
| a person from the other team | named like any other — the ledger is shared by both teams |

⚠ Not built.

✅ Built 2026-11-12 — live: `LiabilityLogList` serves `actor_id` and the new `is_override` (12), `LiabilityPaymentList` `recorded_by` and the new `recorded_is_override` (15), both read off the row already loaded; the pair page's ledger and payments draw the **Recorded by** column on desktop and the *Recorded by …* line on phones with `ActorName` and the *by Root team* badge, the Storybook switch is deleted and its stories are the page's own ([development_state](../../development_state/balance/context.md)). e2e `the_team_balance_names_who_recorded.spec.ts`: root pays a debt from inside a seller and accepts it from inside the warehouse; the owner sees her own name on the courier's row and Root with the badge on the payment's.

---

## the-team-page-tabs-are-a-left-nav

> Owner (Heri), in revamp_dev's desktop chat (2026-12-15): *"and liability detail need refine"* — shown the team page and offered A (match it to the Pembayaran mock), B (point by point) or C (one page of sections), he answered: **"layouting vertical tab like other detail"** — his own instruction.

The other detail pages (order, product, batch, rack, shop, restock) put a **left navigation** beside their content ([the-order-detail-is-one-page-of-sections](../frontend/order_detail_decision.md#the-order-detail-is-one-page-of-sections) and its siblings, `SectionNav`).

**The verdict.** The team page's five tabs — *Semua · Piutang · Hutang · Pembayaran Saya · Pembayaran Tim* — become a **vertical nav on the left**, like the other detail pages.

| point | rule |
| --- | --- |
| the nav | owner: vertical, on the left, as the other detail pages have it |
| what an item does | ⚠ my spec: it SWITCHES the right side — one table at a time, each still its own server page — rather than scrolling one long page: three items are cuts of ONE ledger, so stacking them would list every entry twice |
| its look | ⚠ my spec: the other details' nav (`SectionNav`) reused, the chosen item lit; the item kept in the address as the tab is today; a waiting count stays on its item |
| the rest | ⚠ my spec: the nav is the page's left column from the top, as rack, batch and order detail place theirs — the header, the position cards and limit meter, then the date range and the chosen table all sit to its right; Bayar, Terima / Tolak / Batalkan unchanged; nothing dropped |
| a phone | ⚠ my spec: the other details' phone shape — the items as a chip strip under the header, as the tabs scroll today |
| the gate | owner, after: *"give me screenshot first"* — the builder blocks with its pictures before the snapshot; built on his look |

*(Not asked — the build's defaults: every ⚠ row above. The owner may change any of them.)*

⛔ **Not built — backlog #453** (card t_a23ebdea).

🔄 *(2026-12-15)* **Yes to the left column, and the two payment items are histories.** Shown today's team page beside rack detail's left nav (`accepts/453/`), with the nav as the page's left column from the top and the header to its right, the owner answered: *"yes, and my correction, tab my payment and team payment, dont name it like that, name it My payment history, and team payment history"*. So the items read **Semua · Piutang · Hutang · Riwayat pembayaran saya · Riwayat pembayaran tim** — en *My payment history* / *Team payment history* (`liabilityDetail.tabMine` / `tabTeam`, were *My payments* / *Team payments*, *Pembayaran saya* / *Pembayaran tim*). The Pembayaran page's own tabs (*My Payment* / *Other Team Payment*) are not part of this correction. Backlog #453.

🔄 *(2026-12-15)* **The Pembayaran page keeps its tab names.** Asked *"Should the Pembayaran page's own tabs (Pembayaran Saya / Pembayaran Tim Lain) get the same names? A: leave them — on that page every row is a payment and the status tabs sit under them, so 'history' adds little. B: rename them too: Riwayat Pembayaran Saya / Riwayat Pembayaran Tim Lain, in #452's mock."*, the owner answered **"A"**, as recommended. Only the team page's two items read *Riwayat …*.

🔄 *(2026-12-15)* **The look is accepted — owner *"A"*, as recommended**, to the round-2 pictures `accepts/453/01–07` (BEFORE `08–09`): *"A (recommended) looks right → I queue it for the tester · B change something"*. Built as drawn: the nav the page's left column from the top, the header, cards, limit meter and the chosen table to its right; the items *Semua · Piutang · Hutang · Riwayat pembayaran saya · Riwayat pembayaran tim*; the phone's chip strip unchanged. Accepted with its measured cost: at 1024 beside the open sidebar the table gets ~500px — *Penyebab* wraps and the running balance scrolls sideways in the table's box, as on the other detail pages that use the same nav.

✅ Built 2026-12-15 (#453) — the team page's five views are a left nav. `components/chrome/SectionNav.tsx` gains a `select` shape (its items SWITCH a view: a `tablist` of `tab`s with `aria-selected`, only the chosen one in the Tab order, the arrow keys moving between them, an item's `count` at its end); `pages/liability-detail/index.tsx` puts the nav in the other details' 13rem sticky column as the page's left column FROM THE TOP, and to its right the header, the payment-request notice, the position cards and the limit meter, the History row with the date range, then the ONE chosen view — each still its own server page, only it mounted. The items read *Semua · Piutang · Hutang · Riwayat pembayaran saya · Riwayat pembayaran tim* (en *All · Receivable · Payable · My payment history · Team payment history*; a label too long for the 13rem column — *Riwayat pembayaran tim* with its count — wraps onto a second line inside it). The e2e's `liability-detail-tab-<all|receivable|payable|mine|team>` ids stay on the items. A phone has the other details' chip strip under the header, sticky as the shop page's. Bayar, Terima / Tolak / Batalkan unchanged. ⚠ my spec, the build's defaults: each item's icon (ScrollText · ArrowDownLeft · ArrowUpRight · Send · Inbox); a pick made deep in a long table opens the new view at its top (the nav is sticky, so it can be clicked with the table's head scrolled away); the ledger scrolls in its own box, as the payments table already did — at 1024 beside the open sidebar the view is ~500px wide against the ledger's ~560px; and there (under 44rem of column) the position cards fit their figures to the room, three across, and the limit meter takes the row — the cards and the meter size themselves by the SCREEN, so beside the nav they cut *Rp 8.700.000* to “Rp…”. From ~1280 beside the open sidebar both draw as before.

🔄 *(2026-12-15, #453)* Two ⚠ rows above rest on facts the branch disproves (base 8f7ef121). *Kept in the address as the tab is today* — the tab never was in the address (`useState("all")`, `pages/liability-detail/index.tsx:111` before #453); built as today: the view is not written to the URL, the date range stays there ([a-lists-filters-live-in-the-url](../frontend/context_decision.md#a-lists-filters-live-in-the-url): a tab that switches to a different view is *not in the URL*). *A waiting count stays on its item* — the team page's tabs carried no count; built as the row's result: *Riwayat pembayaran tim* shows the pair's waiting payments from the position row's `awaiting_confirmation` (`proto/warehouse/liability/v1/liability.proto:336`), which the page already reads for the payment-request notice — no request of its own.

🔄 *(2026-12-15, later)* The owner changed his mind on the items: *Riwayat pembayaran saya* / *Riwayat pembayaran tim* go and **Perubahan batas** comes back — the nav is **Semua · Piutang · Hutang · Perubahan batas**, with two waiting-payment cards linking to Pembayaran — [the-team-page-links-its-payments-to-pembayaran](#the-team-page-links-its-payments-to-pembayaran). The left-column layout stands.

---

## the-team-page-links-its-payments-to-pembayaran

> Owner (Heri), in revamp_dev's desktop chat (2026-12-15), after accepting #453's left nav: *"i change my mind, in
> liability detail 1. remove my payment history and team payment history. 2. when after make payment, navigate to my
> payment. 3. add tab change log. 4. add add stat my pending payment and payment need accepted. and it link to payment
> and automatically filter by team. so payment must have team filter (add to acceptance test)"* — his own instruction.

**The verdict.** The team page (`/liability/:counterpartyId`) stops listing payments. Its nav is **Semua · Piutang ·
Hutang · Perubahan batas**; two **stat cards** — this team's payments still waiting, and the other team's payments
waiting for this team's accept — each **link to Pembayaran filtered by that team**. **Pembayaran gets a team filter**,
with an acceptance row. After **Buat Pembayaran** on the team page, the app goes to **Pembayaran ▸ Pembayaran Saya**.

```
← Toko Anggrek  [Buat Pembayaran]
┌ nav ─────────────┐  [ posisi … ] [ Pembayaran saya menunggu  2 · Rp 1.500.000 → ] [ Menunggu persetujuan Anda  1 · Rp 400.000 → ]
│ Semua            │  [ batas kredit … ]
│ Piutang          │  ─ the chosen view ─
│ Hutang           │
│ Perubahan batas  │
└──────────────────┘
```

| point | rule |
| --- | --- |
| 1 · the payment items | (owner) *Riwayat pembayaran saya* and *Riwayat pembayaran tim* leave the team page. ⚠ my spec: with them its payment rows and their Terima / Tolak / Batalkan — those acts live on Pembayaran and its popup ([a-payment-opens-in-a-popup](../frontend/liability_list_decision.md#a-payment-opens-in-a-popup)); the payment-request notice and **Buat Pembayaran** stay |
| 2 · after Buat Pembayaran | (owner) the app goes to **Pembayaran ▸ Pembayaran Saya**. ⚠ my spec: filtered by the team just paid, the new payment on top — which status view it lands on is the open question below |
| 3 · Perubahan batas | (owner) a change-log item back in the nav. ⚠ my reading: the **limit** change log of this pair — the *Perubahan batas* view #448 moved out (`ChangeLogPanel`), the limits either team set on the other; Batas & Ketentuan keeps its every-team *Riwayat perubahan* |
| 4 · the stat cards | (owner) *my pending payment* and *payment need accepted*. ⚠ my spec: **Pembayaran saya menunggu** (this team's payments to that team not yet accepted or rejected) and **Menunggu persetujuan Anda** (that team's payments to this team waiting for this team), each the count and the total Rp, beside the position cards; a card at 0 stays, quiet, and links all the same; the waiting count the nav carried moves onto the second card |
| 4 · the links | (owner) each opens Pembayaran filtered by this team — ⚠ my spec: the first on *Pembayaran Saya*, the second on *Pembayaran Tim Lain*; `?team=` in the address |
| 4 · the team filter | (owner) Pembayaran filters by team — ⚠ my spec: the shared `TeamSelect` ([the-liability-popups-pick-a-team-with-team-select](../frontend/liability_list_decision.md#the-liability-popups-pick-a-team-with-team-select)) offering the teams this one has payments with, in the filter row beside the period, kept across the two tabs and the status tabs, `?team=`; on the server it is `LiabilityPaymentListFilter.counterparty_id`, already served |
| 4 · acceptance | (owner) rows in `docs/acceptances/balance/payment.md`, ⚠ drafted: *given a team with payments to two teams, when list payments filtered by one team (`LiabilityPaymentList`, `counterparty_id`), then only that team's payments, on both sides*; and the stat cards' figures: *then the count and total of the waiting payments, each side* |
| the server | ⚠ my spec: the two cards' count and total from the server for the pair (one read), never summed from a loaded page |
| phone | ⚠ my spec: the cards two to a row under the header; the chip strip carries the four items |

⛔ Not built — backlog #458, after #452 (which builds Pembayaran's status tabs and the popup) is queued.

🔄 *(2026-12-15, later)* **The credit limit is a stat card.** The owner: *"in liabiliry detail, make credit limit as stat"* — his own instruction. The loose limit meter under the cards (`LimitYouSet`, *Batas kredit yang Anda tetapkan*) becomes a **card in the strip**, the same shape as Posisi bersih · Piutang · Hutang (`PairSummary`, [a-list-summary-is-the-order-lists-card-strip](../frontend/context_decision.md#a-list-summary-is-the-order-lists-card-strip)). ⚠ my spec: its figure the limit (*Rp 10.000.000*, *Tanpa batas*, or the red *Dibekukan*); its line *Rp 8.700.000 terpakai · 87%* with a thin bar, the *Mendekati batas* / *Melewati batas* badge at 80% / 100%, *Memakai ketentuan bawaan* when the default applies; the card links to Batas & Ketentuan for those who may set limits (today's *Ubah di Batas & Ketentuan →*). The debtor's twin (`LimitSetOnYou`, *Batas untuk Anda* — [the-debtor-sees-the-limits-set-on-it](#the-debtor-sees-the-limits-set-on-it)) becomes a card the same way, worded from its side, no link. Each shows when it shows today (a pair with no debt and no limit has none). ⚠ The strip then holds up to six cards (three figures, one or two limits, the two waiting-payment cards) beside the nav: the builder lays them out to fit 1440 and 1024 without cutting a figure and sends **pictures before the snapshot**, the owner's own gate from [the-team-page-tabs-are-a-left-nav](#the-team-page-tabs-are-a-left-nav). Built in #458.

🔄 *(2026-12-15, later)* **The links land on Menunggu** — owner *"A"*, as recommended, to *"Where do the waiting links land? The status tabs you chose are Semua · Diterima · Ditolak · Dibatalkan, with no tab for waiting payments. A (recommended): add a Menunggu tab — Semua · Menunggu · Diterima · Ditolak · Dibatalkan; both cards and Buat Pembayaran land on Menunggu plus the team · B: they land on Semua plus the team · C: a hidden waiting-only filter only the links set, shown as a removable chip"*. *Pembayaran saya menunggu* opens Pembayaran Saya · **Menunggu** · this team; *Menunggu persetujuan Anda* opens Pembayaran Tim Lain · Menunggu · this team; after Buat Pembayaran the app opens Pembayaran Saya · Menunggu · that team, the new payment on top. The Menunggu tab itself: [each-payment-tab-splits-by-status](../frontend/liability_list_decision.md#each-payment-tab-splits-by-status). Built in #458.

✅ Built 2026-12-15 (#458) — the team page lists no payment: its nav is **Semua · Piutang · Hutang · Perubahan batas** (`liability-detail-tab-<all|receivable|payable|limits>`), the last the pair's limit log (`ChangeLogPanel`, the page's one date range); the payment rows, their Terima / Tolak / Batalkan and the waiting count on the nav item are gone (those acts are Pembayaran's and its popup's). The limits are **cards** in the pair's strip after Posisi bersih · Piutang · Hutang (`components/LimitCard.tsx` — the limit, a thin bar, *Rp … terpakai · 87%*, the 80% / 100% badge, *Memakai ketentuan bawaan*, the creditor's *Ubah ›* to Batas & Ketentuan; the debtor's worded from its side). Two **waiting cards** — *Pembayaran saya menunggu* and *Menunggu persetujuan Anda*, each the count and the total from the server (`LiabilityPositionList`'s new opt-in `WAITING` slice, `pair_waiting.go`: one grouped query over the pair's `recorded` payments, both ways, read only when asked) — each with *Lihat ›* to `/liability/payments?tab=<mine|other>&status=waiting&team=<id>`; after Buat Pembayaran the app goes to the `mine` one. Pembayaran: the **Menunggu** tab, a **team filter** (TeamSelect over this team's pairs, read only when its list first opens; `?team=`; `counterparty_id` on the server; kept across the tabs) and the outer tab in the address (`?tab=`). ⚠ my spec, the build's defaults: the two waiting cards are a row of their own under the pair's strip (two to a row on every screen), not a fifth and sixth card in it — the pair's figures on one row, what waits on the next; beside the nav at 1024 a strip holding a limit card goes two across (no card alone beside an empty two thirds); the debtor's card says *Ditetapkan oleh <tim>* (the meter's *— hanya mereka yang bisa mengubahnya* cut, to fit a card; no *Ubah* says it); a card at 0 reads *Rp 0 · 0 pembayaran*, quiet; Buat Pembayaran on Pembayaran with a team filter set to another team moves the filter to the team just paid, so the new payment is never hidden.

🔄 *(2026-12-15, #458's build)* **Perubahan batas is this team's own limit changes on the pair.** Point 3 reads *the limits either team set on the other*, but the limit log serves only the asking team's own changes — `terms_history_list.go:46` (`Where("team_id = ?", …)`), the same read #448 moved out. Built to the point's own rule — #448's *Perubahan batas* view, `ChangeLogPanel` for this pair: the creditor reads the limits it set; the limit set ON this team shows as its card (*Batas untuk Anda*). Reading the other team's changes too is a widened server read — built only if the owner asks for it.

✅ *(2026-12-15)* **Accepted as built** — owner A in revamp_dev's Telegram chat on #458's picture gate (`accepts/458/` 01–11 + README): the team page's four views with *Perubahan batas* back, the credit limit as a stat card, the two waiting-payment cards (*Pembayaran saya menunggu* · *Menunggu persetujuan Anda*, count + Rp) linking to Pembayaran · Menunggu · that team, and Pembayaran's Menunggu tab and team filter. It goes to the tester.
