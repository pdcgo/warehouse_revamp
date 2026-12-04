# Decisions — `analytic/context.md`

What the owner decided about [context.md](./context.md), with the reasoning that produced it.
**Append-only** — a decision is added here before it is acted on, and it is never edited away.
The open set lives in [context_clarify.md](./context_clarify.md).

---

## reports-belong-to-the-consumer

**Decided 2026-09-01, in the doc itself.** `## General.` gained:

> *"This is principle design, so question about what report that we have, or further case is depend on
> implementation. our focus is designed streaming processing that can be used other service or
> analytical service"*

**What it decides:** `analytic/context.md` specifies a **reusable streaming capability**, not a set of
reports. *Which* numbers exist, and for whom, is settled by each **consuming service** in its own doc —
not here.

### the reasoning

It answers what was this file's #1 open question for two rounds (*"which numbers, for whom?"*) by
**relocating it rather than answering it**, and the relocation is sound: a capability that had to name
its reports before it could be designed would have to be redesigned for the second consumer. Settlement
proved the shape the same day — [settlement/context.md](../settlement/context.md) `# Settlement Reports.`
names four shapes and seven measures **in settlement's own doc**, and points here only for the principle.

```mermaid
flowchart TD
  cap["analytic/context.md<br/>THE CAPABILITY — fold, dedup, rebuild, delivery"]
  s["settlement/context.md<br/>4 shapes · 7 measures"] -->|"follows the principle"| cap
  o["a later consumer<br/>its own shapes"] -.->|"follows the principle"| cap
  cap --> note["what the capability owes every consumer:<br/>a fold contract, a rebuild path, a grain rule"]
```

### what it settles, and what it does NOT

| | |
| --- | --- |
| ✅ **settles** | this doc is not required to list reports · a consumer's reports are that consumer's business · [C1](./context_clarify.md#critique) is closed |
| ⛔ **does not settle** | the capability still owes every consumer a **fold contract**, a **rebuild path** and a **grain rule** — and those are unanswerable without at least one consumer actually built on it |
| ⚠ **and it re-opens a filing question** | by the owner's own words this is a *principle design* — machinery, not a business need. It sits in `docs/business/`, where HARD RULE 7 says the **business** requirement lives. Settlement's reports are the business requirement; this is how it gets built → `docs/technical/` ([C2](./context_clarify.md#critique)) |

⚠ **The same edit contradicts itself two paragraphs later.** `## Streaming Processing` now names **three
specific report tables** — team, shop, supplier — which is exactly the *"what report that we have"* the
sentence above disclaims. See
[the-doc-disclaims-reports-and-then-names-three](./context_clarify.md#contradiction).

---

## analytic-is-a-pattern-not-a-data-product

**Decided 2026-09-01, in the doc itself.** `## Responsbility` was replaced outright:

| was | is |
| --- | --- |
| *"Provide Analitical Data to: Warehouse Team · Selling Team · Admin Team"* | **"Provide Analytical Design Pattern"** |

**What it decides:** this doc has **no audience and no data product**. It supplies a *pattern* that other
services implement. It is the follow-through on
[reports-belong-to-the-consumer](#reports-belong-to-the-consumer) — that entry relocated the reports, this
one removes the readership too.

### the reasoning

The two are one position taken in two steps, and the second is the honest one: a doc that named three
audiences while disclaiming their reports was claiming a readership it did not serve. A pattern has
**implementers**, not readers.

```mermaid
flowchart LR
  subgraph before ["before — a data product"]
    b1["3 audiences"] --> b2["reports"] --> b3["pipeline"]
  end
  subgraph after ["after — a pattern"]
    a1["the pattern — fold, dedup, rebuild, delivery"]
    a2["settlement implements it"] --> a1
    a3["a later service implements it"] -.-> a1
  end
```

### what it settles, and what it now owes

| | |
| --- | --- |
| ✅ **settles** | no audience list is owed here · [C12](./context_clarify.md#critique) — *"Admin Team has no code path"* — is **moot in this doc** and re-routed to [settlement C5](../settlement/context_clarify.md#critique), where the same problem is live and answerable |
| ⛔ **now owes, and does not have** | a pattern's whole value is its **contract**: what an implementer must provide and what it gets back. `## Source Truth Log` and `## Report Table` were **deleted** rather than filled ([C17](./context_clarify.md#critique)) |
| ⚠ **and it settles the filing question** | *"design pattern"* is not a business need. By HARD RULE 7 this belongs in `docs/technical/analytic/`, with the business need staying where it already is — in each consumer's doc ([C2](./context_clarify.md#critique)) |

⚠ **The contradiction gets sharper, not smaller.** A doc whose stated responsibility is *a pattern* still
names three concrete business report tables — team, shop, supplier — in `## Streaming Processing`.
See [the-doc-disclaims-reports-and-then-names-three](./context_clarify.md#contradiction).

---

## the-pattern-comes-before-its-consumers

**Decided 2026-09-01, in chat.**

> *"we decide later what service follow this, for now make this principle robust first"*

**What it decides:** *which* service implements the pattern first is **deferred**. The pattern is
hardened on its own merits before a consumer is picked.

### the reasoning

It answers what was [Question 3](./context_clarify.md#question) — *"which consumer PROVES this
capability?"* — by refusing the premise, and the refusal has a real argument behind it: a pattern
designed **around** its first consumer becomes that consumer's pipeline with a general name on it. The
second implementer then finds it does not fit, and the pattern is rewritten rather than reused.

⚠ **The cost is stated plainly, because it is the thing to watch:** an unimplemented pattern is
**unfalsifiable**. Nothing forces a rule to be honest until code has to obey it. The mitigation is that
every rule must be **checkable against something that already exists** — which is why the contract below
is written against `settlement_logs`, `stock_movements` and `expense_records` rather than against an
imagined source.

```mermaid
flowchart LR
  a["harden the pattern<br/>— now —"] --> b["pick a consumer<br/>— later —"] --> c["prove it end to end"]
  a -.->|"the risk this order carries"| r["a rule nothing has had to obey yet"]
  r -.->|"the mitigation"| m["every rule checked against a table<br/>that already exists"]
```

### what this parks, and what it does NOT

| | |
| --- | --- |
| ⏸ **parked** | *which consumer goes first* · the settlement event and its publisher · when the analytic service gets built |
| ⛔ **NOT parked — it is now the whole job** | the contract itself: what a source must promise, what the fold must promise, what a report must promise ([C17](./context_clarify.md#critique) → [what-the-pattern-owes-an-implementer](./context_clarify.md#question)) |
| ⛔ **also NOT parked** | the three named report tables still contradict the doc's stated responsibility, and a **pattern** is exactly the wrong place for them ([C15](./context_clarify.md#critique)) |

---

## a-report-is-fed-by-events-only-for-now

> Owner, in chat (2026-10-19): *"for now, i prefer 1"* — to [Q2](./context_clarify.md#question), *"events plus a timer that
> catches up from the log, or events only?"*, option 1. **Against my recommendation** (two paths, one fold).

**The verdict.** For now, a report is updated **only by events**, as [context.md](./context.md) draws it: source log → broker →
streaming → report. There is no timer that reads the log to catch up. A lost event — the service saved the row and crashed
before publishing — leaves the report short until a person notices. *"For now"*: the catch-up path can be added later without
changing a source log.

```mermaid
flowchart LR
  L["source log - row 501, +96.000"] -->|"event"| B["broker"]
  B --> S["streaming"]
  S --> R["report"]
  L -.->|"a lost event - the report stays short until noticed"| X["no catch-up path, for now"]
```

**The spec.**

| | |
| --- | --- |
| the only path | the event — the broker is load-bearing for every report |
| a lost publish | the report is wrong until noticed; with [no-outbox-the-publish-is-trusted](../../technical/event_architecture/context_decision.md#no-outbox-the-publish-is-trusted), that is an accepted cost |
| the repair | whatever [settlement's drift question](../settlement/context_clarify.md#-system_adjustment-in-the-log-repairs-one-class-of-damage-and-cannot-repair-the-other) settles — it now covers every lost event |
| the nightly reconcile | not built — [mutation_and_ledger.md](../../technical/ledger/mutation_and_ledger.md) item 2 still promises it: [the-reconcile-pass-exists-in-one-doc-and-has-no-box-in-the-other](./context_clarify.md#the-reconcile-pass-exists-in-one-doc-and-has-no-box-in-the-other) |
| later | the catch-up path ([what-the-pattern-owes-an-implementer](./context_clarify.md#question)) needs no change to a source log, only a way to read one from row N |

---

## an-expense-is-never-edited

> Owner, in chat (2026-10-19): *"expense cannot be edited, but it can be adjusted in new expense or adjustment"* — to
> [Q6](./context_clarify.md#question), *"when a past month's expense is edited, does that month's report change, or does the fix
> show up in the month it was made?"*. Against my recommendation (edit in place, logged and published).

**The verdict.** Once an expense is saved it **never changes**. A mistake is corrected by a **new row**: another expense,
or an adjustment. Every correction is a row anyone can see, and a report fed by events receives it like any other cost.

```mermaid
flowchart LR
  E["28 Sep - expense 77, ads 5.000.000 - a typo"] --> X["never edited"]
  A["adjustment - minus 4.500.000, for expense 77"] --> R["the report - the correction is its own row"]
  E --> R
```

**The spec.**

| | |
| --- | --- |
| an expense row | never changes after it is saved. `ExpenseUpdate` is removed |
| a correction | a new row: another expense to add cost, or an adjustment to correct one. Proposed: the adjustment names the expense it corrects |
| the reports | each new row publishes its event, so the events-only reports ([a-report-is-fed-by-events-only-for-now](#a-report-is-fed-by-events-only-for-now)) need nothing special |
| ✅ built *(2026-11-02)* | `ExpenseUpdate` is gone — see [every-correction-is-a-signed-adjustment](#every-correction-is-a-signed-adjustment). Was: `ExpenseUpdate` overwrote `amount` and `occurred_at` in place and published nothing (`expense_update.go`, deleted) |
| still open, in [Q6](./context_clarify.md#question) | ~~the adjustment's date~~ ✅ [an-adjustment-counts-on-the-day-it-fixes](#an-adjustment-counts-on-the-day-it-fixes) · whether `ExpenseVoid` stays · how an adjustment that reduces is written, since amounts are always positive today |

---

## an-adjustment-counts-on-the-day-it-fixes

> ⛔ **SUPERSEDED for Analytic** *(2026-11-06, marked 2026-11-18)* by [an-expense-correction-counts-on-the-day-it-is-made](./rpc_provide_decision.md#an-expense-correction-counts-on-the-day-it-is-made) — in Analytic a correction counts on **the day it is made**; the Expenses page's month list keeps this rule. (The scoped mark was missed when the newer entry was recorded.)

> Owner, in chat (2026-10-19): *"yes, follow recomendation"* — to [Q6](./context_clarify.md#question), *"which day does an
> adjustment count on: the day it's made, or the day of the expense it fixes?"*. As recommended.

**The verdict.** An adjustment counts on **the day of the expense it fixes**, so the month that holds the mistake becomes
correct. It is never silent: the adjustment is its own row in that month, saying who made it and when.

```mermaid
flowchart LR
  E["expense 77 - 28 Sep - 5.000.000"] --> S["September - 500.000"]
  A["adjustment - counts on 28 Sep - minus 4.500.000 - made 3 Oct by ani"] --> S
  A -.->|"October untouched"| O["October"]
```

**The spec.**

| | |
| --- | --- |
| the day it counts on | the corrected expense's day, copied, never typed |
| when it was made | its own timestamp and its maker, shown on the row |
| the report | the event carries the expense's day, so the fold lands it in that day ([a-report-is-fed-by-events-only-for-now](#a-report-is-fed-by-events-only-for-now)) |
| the month's list | shows the expense and its adjustment together |

## every-correction-is-a-signed-adjustment

> Owner, in chat (2026-10-31): *"whats void, its seems weird"*, then *"for 1, 2, 3, 4 yes"* — answering
> [what-a-void-and-a-reducing-adjustment-write](./context_clarify.md#question). Against my first recommendation, which
> kept Void as its own button; on *"weird"* I recommended dropping it, and that was taken.

**The verdict.** There is **one** way to correct an expense: an **adjustment**. It carries a **signed** amount, never 0,
names the expense it fixes, and counts on that expense's day
([an-adjustment-counts-on-the-day-it-fixes](#an-adjustment-counts-on-the-day-it-fixes)). **Void is not a concept any
more** — nothing marks a row voided, because the row never changes
([an-expense-is-never-edited](#an-expense-is-never-edited)). **Batalkan** stays on the screen as a shortcut: it writes an
adjustment of minus the whole amount, so nobody types it. `ExpenseUpdate` is removed; the page's **Edit** becomes
**Adjust**.

```
expense 77           28 Sep   +5.000.000
adjustment for 77    28 Sep   −4.500.000   Adjust, made 3 Oct by ani
September                      500.000

expense 78           28 Sep   +1.200.000
adjustment for 78    28 Sep   −1.200.000   Batalkan, the whole amount pre-filled
September                            0     every row still visible
```

```mermaid
flowchart LR
  E["an expense - positive, never changed"] --> R["the report and the account"]
  A["Adjust - a signed amount, names the expense"] --> R
  B["Batalkan - an adjustment of minus the whole amount"] --> A
  U["ExpenseUpdate, voided_at"] -.->|"removed"| X["nothing"]
```

**The spec.**

| | |
| --- | --- |
| an expense | amount **> 0**, never changed after it is saved |
| an adjustment | a row of its own kind: amount **signed, ≠ 0**; names the expense it fixes; its day is that expense's day, copied |
| Batalkan | the screen's shortcut for an adjustment of **−(the expense's amount)** |
| Edit | becomes **Adjust** — the person types the correction, not the new total |
| removed | `ExpenseUpdate`; `voided_at` and Void as a state |
| the events | an adjustment publishes like any new row — the reports and the account receive it with its sign |
| ⚠ my spec — the floor | an expense and its adjustments never sum below 0 — a correction cannot turn a cost into income |
| ⚠ my spec — no chains | an adjustment names an EXPENSE, never another adjustment — a mistaken adjustment is fixed by a second one on the same expense |
| ⚠ my spec — rows voided today | dev data only, so the build turns each into its expense plus an adjustment of minus its amount |

**What it ripples** (HARD RULE 11) — sites that say *void* and become stale when this is built:

| site | says | becomes |
| --- | --- | --- |
| [an-expense-must-name-the-account-that-paid](../financial_account/context_decision.md#an-expense-must-name-the-account-that-paid) | *"a void publishes the reversal — the account gets its money back"* | a negative adjustment gives the money back; a positive one takes more — reported in the [financial_account clarify](../financial_account/context_clarify.md#an-expense-void-is-now-a-negative-adjustment) |
| [financial_account clarify](../financial_account/context_clarify.md) types table | `expense`, `ads_expense`: *"a void reverses it"* | the same, by an adjustment's sign |
| [expense_service/rpc.md](../../services/expense_service/rpc.md) §Voided rows | voided rows excluded and struck through | updated by the build, in the same commit |
| [database-schema.md](../../database-schema.md) `expense_records` | `voided_at` | updated by the build's migration, in the same commit |

✅ **Built 2026-11-02.**

| | |
| --- | --- |
| the contract | `ExpenseAdjust` replaces `ExpenseUpdate` and `ExpenseVoid`; a row carries `adjusts_expense_id` and, on an expense, `net_amount` ([expense.proto](../../../proto/warehouse/expense/v1/expense.proto)) |
| the table | migration `00002`: `adjusts_expense_id`, a CHECK per kind of row, `voided_at` dropped, every voided row turned into its expense plus an adjustment of minus its amount |
| the floor | [expense_adjust.go](../../../backend/services/expense_service/expense_v1/expense_adjust.go) locks the expense row, refuses an adjustment of an adjustment and a net below 0 |
| Batalkan | ⚠ my build detail: it writes minus the expense's **net**, not its original amount — on an expense already corrected down, minus the original would cross the floor and be refused |
| the screen | *Edit* is **Adjust** — a direction (Reduce / Add) and an amount, showing what it will count for; **Batalkan** confirms, then adjusts by minus the net; an adjustment is its own muted row with its sign; an expense shows *now Rp …* once corrected |
| tests | `expense_adjust_test.go` (the example above, Batalkan, adding, the floor, no chains, the refusals), the schema CHECK, the daily day at 0, and `e2e/financial_account/expense_selling_wants_to_see_a_months_spending.spec.ts` |
| ⛔ still not built | the events — `expense_service` publishes nothing yet, so no report or account hears an adjustment |

✅ **Built 2026-11-04** (verified in code 2026-11-05) — the events: expense_service publishes `ExpenseCreated` / `ExpenseAdjusted` (events 600/601, `expense_v1/expense_events.go`), and the paying account hears both (`financial_account_v1/expense_payment_listener.go`). ⚠ No analytic report folds an expense yet.
