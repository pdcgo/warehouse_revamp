# Decisions — `financial_account/context.md`

What the owner settled, recorded before it is acted on. **Append-only** — a decision that is later reversed is
renamed and its references grepped (RULE 12), never quietly edited away. The open set is
[context_clarify.md](./context_clarify.md).

| decision | what it decided | from | still open |
| --- | --- | --- | --- |
| [the-accounts-are-one-ledger](#the-accounts-are-one-ledger) | `financial_accounts` is the ledger's state and `financial_account_logs` its log — the ledger template applies | owner | ✅ the log names its account: [every-log-row-names-its-account](#every-log-row-names-its-account) |
| [a-row-comes-by-hand-or-from-the-broker](#a-row-comes-by-hand-or-from-the-broker) | two ways in: a person types a row, or the service hears an event another service published | owner | [Q10](./context_clarify.md#question) — which type takes which way |
| [shopeepay-is-the-wallet-a-team-pays-with](#shopeepay-is-the-wallet-a-team-pays-with) | `shopeepay` is the e-wallet a team pays suppliers with — never the Shopee seller balance, which stays out of scope | owner | ✅ what moves it: a restock ([a-restock-must-name-the-account-that-paid](#a-restock-must-name-the-account-that-paid)), a top-up ([opening-transfer-and-team-payment-join-the-types](#opening-transfer-and-team-payment-join-the-types)) |
| [a-real-account-is-recorded-once](#a-real-account-is-recorded-once) | a provider and its number are unique across all teams — one real account, one row, one team · a cash box is exempt | owner | ✅ moot — the `team_infos` numbers were dropped, not copied: [the-team-record-holds-no-bank](#the-team-record-holds-no-bank) |
| [below-zero-is-warned-never-refused](#below-zero-is-warned-never-refused) | a row that takes an account below zero posts, whichever way it came in, and the account shows a warning until it is back | owner | — |
| [opening-transfer-and-team-payment-join-the-types](#opening-transfer-and-team-payment-join-the-types) | `opening_balance`, `transfer` and `team_payment` are types of their own — none of them is typed as an `adjustment` | owner | [Q10](./context_clarify.md#question) — which way each comes in |
| [capital-joins-the-types](#capital-joins-the-types) | `capital` is a type of its own — the business owner's money, put in or taken out, never read as revenue, an expense or an adjustment | owner | ✅ who types it: [seeing-is-team-wide-moving-is-admin-and-up](#seeing-is-team-wide-moving-is-admin-and-up) |
| [adjustment-is-for-reconciling-only](#adjustment-is-for-reconciling-only) | an `adjustment` is only ever the difference a reconcile finds — the manager types the figure the bank shows, never an amount | owner | ✅ who reconciles: [seeing-is-team-wide-moving-is-admin-and-up](#seeing-is-team-wide-moving-is-admin-and-up) |
| [the-log-says-balance-after](#the-log-says-balance-after) | a log row's running balance is `balance_after` — the balance once its change is applied | owner | — |
| [restock-is-never-typed-by-hand](#restock-is-never-typed-by-hand) | a `restock` row comes only from the broker — no hand screen and no RPC takes one from a person | owner | ✅ what inventory publishes: [a-restock-must-name-the-account-that-paid](#a-restock-must-name-the-account-that-paid) |
| [one-way-in-per-type](#one-way-in-per-type) | every type has exactly one way in — what another service records comes only from the broker, what no other service knows only by hand | owner | ✅ which account: a withdrawal ([a-shop-names-the-account-it-withdraws-into](#a-shop-names-the-account-it-withdraws-into)), an expense ([an-expense-must-name-the-account-that-paid](#an-expense-must-name-the-account-that-paid)) |
| [revenue-stays-in-settlement](#revenue-stays-in-settlement) | revenue is settlement's — a financial account records the marketplace's money only when it is withdrawn, as `withdrawal` (was `revenue_fund`) | owner | [Q1](./context_clarify.md#question) — where a withdrawal lands |
| [a-shop-names-the-account-it-withdraws-into](#a-shop-names-the-account-it-withdraws-into) | a withdrawal lands in the account its shop names in `shop_accounts` — set up once per shop, never chosen per withdrawal | owner | ✅ one account per shop: [a-shop-has-one-account](#a-shop-has-one-account) · ✅ a shop with no row: [a-shop-with-no-account-gets-an-unknown-one](#a-shop-with-no-account-gets-an-unknown-one) |
| [superseded-operational-accounts-pay-for-operations](#superseded-operational-accounts-pay-for-operations) | ⛔ reversed — see [any-active-account-pays](#any-active-account-pays) · a team marks which of its accounts pay for its operations — a restock first — in `operational_accounts` | owner | ✅ which one paid a given restock: [a-restock-must-name-the-account-that-paid](#a-restock-must-name-the-account-that-paid) |
| [a-shop-has-one-account](#a-shop-has-one-account) | a shop names one account — `shop_id` is unique in `shop_accounts` · an account may take many shops | owner | — |
| [the-team-record-holds-no-bank](#the-team-record-holds-no-bank) | `team_infos` holds no bank — its three bank columns are dropped, not copied, and a team's bank lives only as a financial account | owner | ✅ where a team is paid: [the-team-description-says-where-to-pay](#the-team-description-says-where-to-pay) |
| [every-log-row-names-its-account](#every-log-row-names-its-account) | every log row carries `account_id` — the state and the log share one scope, the account | owner | — |
| [provider-replaces-account-type](#provider-replaces-account-type) | the column naming who holds the money is `provider` (was `account_type`) · `type` stays beside it | owner | ✅ `type` is picked apart: [type-and-provider-are-picked-apart](#type-and-provider-are-picked-apart) |
| [an-account-has-a-name-and-a-holder](#an-account-has-a-name-and-a-holder) | every account has a `name` and a `holder_name` (*atas nama*) | owner | — |
| [the-log-keeps-the-day-the-money-moved](#the-log-keeps-the-day-the-money-moved) | every log row keeps `occurred_at`, when the money moved, beside `created_at` | owner | — |
| [an-account-opens-with-a-log-row](#an-account-opens-with-a-log-row) | an account created by hand opens with an `opening_balance` log row — its balance is never set without one | owner | — |
| [an-account-is-archived-only-at-zero](#an-account-is-archived-only-at-zero) | an account is archived only when its balance is zero — move the money out or reconcile first | owner | — |
| [type-and-provider-are-picked-apart](#type-and-provider-are-picked-apart) | `type` and `provider` are picked apart — nothing derives one from the other, and a pair that disagrees saves | owner, against my recommendation | — |
| [the-description-names-the-cause](#the-description-names-the-cause) | a log row's cause is its `description` — no `source_id`, no `reversal` | owner, against my recommendation | — |
| [a-team-payment-posts-on-accept](#a-team-payment-posts-on-accept) | a team payment posts only on the creditor's acceptance — the balance service's event carries the from and to account ids | owner | ✅ Q14 closed — [a-team-payment-is-never-reversed](#a-team-payment-is-never-reversed) |
| [a-team-payment-is-never-reversed](#a-team-payment-is-never-reversed) | an accepted team payment is final in the balance service, so its two `team_payment` rows are never posted back — there is no reversal to hear | owner | — |
| [the-team-description-says-where-to-pay](#the-team-description-says-where-to-pay) | a payer learns where to transfer from the creditor's own description — no `payee_accounts`, and the creditor picks *to* when accepting | owner, against my recommendation | — |
| [analytics-are-delivered-the-settlement-way](#analytics-are-delivered-the-settlement-way) | the analytics are served in settlement's shape — a timeframe search, and a group search plus metric · daily, monthly, yearly, by `provider`, by `change_type` | owner | ✅ the day, the grain, the write: [a-row-counts-on-the-day-the-money-moved](#a-row-counts-on-the-day-the-money-moved), [the-daily-row-is-one-account-one-day](#the-daily-row-is-one-account-one-day), [the-daily-row-is-written-with-the-log-row](#the-daily-row-is-written-with-the-log-row) · ✅ by account: [account-grouped-joins-the-metrics](#account-grouped-joins-the-metrics) |
| [a-row-counts-on-the-day-the-money-moved](#a-row-counts-on-the-day-the-money-moved) | in the analytics a row counts on its `occurred_at` day, in Jakarta time | owner | — |
| [the-daily-row-is-one-account-one-day](#the-daily-row-is-one-account-one-day) | the daily report is one row per account per day — a sum per `change_type`, the open and close balance | owner | — |
| [the-daily-row-is-written-with-the-log-row](#the-daily-row-is-written-with-the-log-row) | the day's row is written in the log row's own transaction, never later from the broker | owner | — |
| [account-grouped-joins-the-metrics](#account-grouped-joins-the-metrics) | the analytics group by account too — one line per account under its `provider` total | owner | — |
| [the-prototype-and-its-contract-are-accepted](#the-prototype-and-its-contract-are-accepted) | ✅ design_accept passed — the three screens, the picker and the 14 + 3 RPC contract are what the backend builds against | owner | — |
| [a-shop-with-no-account-gets-an-unknown-one](#a-shop-with-no-account-gets-an-unknown-one) | a withdrawal from a shop with no `shop_accounts` row creates an account typed `unknown`, connects it to the shop, and posts there — never held | owner, against my recommendation | ✅ how it becomes the real account: [an-unknown-account-is-filled-in-or-moved-in](#an-unknown-account-is-filled-in-or-moved-in) · ✅ one per shop holds: [a-shop-has-one-account](#a-shop-has-one-account) |
| [an-unknown-account-is-filled-in-or-moved-in](#an-unknown-account-is-filled-in-or-moved-in) | an `unknown` account is filled in when its real account is not registered, and moved into it by a transfer when it is | owner | — |
| [a-restock-must-name-the-account-that-paid](#a-restock-must-name-the-account-that-paid) | every restock names, at create, the operational account that paid — no *not paid yet* · an edit posts the difference, a cancel asks whether the money came back | owner, required against my recommendation | — |
| [an-expense-must-name-the-account-that-paid](#an-expense-must-name-the-account-that-paid) | every expense a person types names the account that paid it | owner, required against my recommendation | ✅ an ads charge taken from the seller balance: [settlement-ads-and-accounts-are-independent](#settlement-ads-and-accounts-are-independent) |
| [settlement-ads-and-accounts-are-independent](#settlement-ads-and-accounts-are-independent) | settlement's ads and a financial account never connect — an ad reaches an account only as an `ADS` expense naming the account that paid, and nothing syncs | owner | — |
| [ads-expense-joins-the-types](#ads-expense-joins-the-types) | ads paid from an account post as `ads_expense`, a type of their own beside `expense` | owner | ⚠ my reading: from the expense event when its kind is `ADS` |
| [seeing-is-team-wide-moving-is-admin-and-up](#seeing-is-team-wide-moving-is-admin-and-up) | for now, every member of a team sees its accounts, balances and rows · admin and up open, archive and move the money | owner | ⚠ my reading of *admin up* — the team's admin and owner, plus root and admin |
| [another-bank-is-provider-lainnya](#another-bank-is-provider-lainnya) | a bank outside the provider list is registered by hand with provider **Lainnya** (`unknown`), its type still bank / wallet / cash — an ordinary account | owner | ⚠ the contract and the server still refuse it — marked unimplemented on screen |
| [the-type-decides-the-provider](#the-type-decides-the-provider) | the type is picked first and decides the provider: bank → BCA · BNI · Jago, digital wallet → ShopeePay, cash → Kas by itself, **Lainnya** → provider Lainnya by itself, its number optional | owner | ⚠ type and provider Lainnya are refused by the server — demo only, marked unimplemented |
| [lainnya-is-opened-by-the-server](#lainnya-is-opened-by-the-server) | the server now opens type Lainnya — type and provider `unknown` as a pair, number optional — and lists the archived alone for the archive view | owner | ✅ built 2026-10-14 · ⚠ the pair rule is my spec |
| [a-correction-follows-the-expenses-account](#a-correction-follows-the-expenses-account) | an adjustment or cancel posts to the account the original expense named; the Adjust dialog shows it read-only | owner, as recommended | — |
| [an-expense-names-a-shop-only-for-ads](#an-expense-names-a-shop-only-for-ads) | only an ADS expense names a shop, and must; other kinds name none — reverses "optional on every kind" (2026-07-21) | owner | — |
| [the-paid-from-prototype-is-accepted](#the-paid-from-prototype-is-accepted) | the Storybook *Paid from* screens are the design; the backend step stores, checks, publishes and posts | owner | ✅ the phone list: [the-expenses-phone-layout-is-accepted](#the-expenses-phone-layout-is-accepted) |
| [the-expenses-phone-layout-is-accepted](#the-expenses-phone-layout-is-accepted) | 🔄 partly reversed — see [the-expenses-list-takes-the-list-shape](../../technical/frontend/financial_accounts_decision.md#the-expenses-list-takes-the-list-shape) · the phone Expenses page: one-row header with a + icon, compact totals, each expense a block with a ⋯ menu | owner | — |
| [an-expense-posts-on-its-own-day](#an-expense-posts-on-its-own-day) | an expense's account row and its corrections count on the expense's own date | owner, as recommended | — |
| [a-transfers-shipping-posts-as-an-expense](#a-transfers-shipping-posts-as-an-expense) | a warehouse transfer's shipping cost leaves the paying account as `expense` — amends one-way-in-per-type | owner, against my recommendation | ✅ not on the Expenses screen — posted straight from the transfer |
| [expense-types-sit-under-groups](#expense-types-sit-under-groups) | expense types sit under the four groups | owner, as recommended | — |
| [prive-and-deposit-on-pengeluaran-are-the-accounts-capital](#prive-and-deposit-on-pengeluaran-are-the-accounts-capital) | a prive or deposit on Pengeluaran is the account's capital row | owner, as recommended | — |
| [money-in-on-biaya-is-its-own-change-type](#money-in-on-biaya-is-its-own-change-type) | money in typed on Biaya is a money_in row on the account | owner, as recommended | — |
| [the-expense-types-prototype-is-accepted](#the-expense-types-prototype-is-accepted) | 🔄 partly reversed — see [the-expenses-list-takes-the-list-shape](../../technical/frontend/financial_accounts_decision.md#the-expenses-list-takes-the-list-shape) · the expense types design is accepted as drawn | owner, as recommended | — |
| [a-warehouse-records-its-expenses](#a-warehouse-records-its-expenses) | a warehouse team records its expenses on the same Biaya screen as a selling team — Gaji, Operasional and Lainnya; no Iklan, no capital types | owner | — |
| [five-types-for-a-warehouses-costs](#five-types-for-a-warehouses-costs) | five types join the one shared list — Sewa tempat, Bahan packing, Transport · bensin · parkir, Perbaikan · perawatan, Upah harian · lembur — and Listrik reads Listrik · air | owner, as recommended | — |
| [the-root-team-manages-its-own-and-every-teams-money](#the-root-team-manages-its-own-and-every-teams-money) | the root team holds its own accounts and expenses, and its Akun and Biaya screens pick any team to manage as an override — owner C, against my recommendation | owner, against my recommendation | — |
| [any-active-account-pays](#any-active-account-pays) | the operational mark is dropped — every form naming the account that paid offers every active account of the team (never archived, never `unknown`) | owner, as recommended | — |
| [bank-and-wallet-offer-other](#bank-and-wallet-offer-other) | each picked provider list ends with an other provider — bank: BCA · BNI · Jago · Bank lain, wallet: ShopeePay · Dompet lain; an ordinary account whose name says which · Kas and Lainnya unchanged | owner, his own instruction | — |
| [a-statement-row-says-how-it-came-where-from-and-who](#a-statement-row-says-how-it-came-where-from-and-who) | every statement row says how it came in bold (Manual / Otomatis), then for an automatic row where from (Ekstensi Chrome, Impor file, a later app by its own source) and who — a withdrawal typed on Entri Toko reads Manual | owner, as recommended | — |

## the-accounts-are-one-ledger

> `context.md` §Table That Must be Have *(owner, 2026-09-29)* — *"for the ledger, we have `financial_accounts` and
> `financial_account_logs`."*

**The verdict.** The two tables are one ledger, in the shape of
[mutation_and_ledger.md](../../technical/ledger/mutation_and_ledger.md): `financial_accounts` is its **state** — one
balance per account — and `financial_account_logs` is its **log**, the record of truth every change of a balance is
written to.

```mermaid
flowchart LR
  IN["a movement — by hand, or from the broker"] --> LOG["financial_account_logs — the log, the record of truth"]
  LOG -->|"the balance plus the change"| ST["financial_accounts — the state, one balance per account"]
```

### The spec

| | |
| --- | --- |
| the state | `financial_accounts.balance` |
| the log | `financial_account_logs` — the `change`, and the balance after it |
| the template's rule | *"cannot change the `State` without log recorded"* — every change of a balance is a log row, written in the same transaction |
| the scope | the template gives state and log **one** scope. The state's is the account; ⛔ the log's, as written, is the team — [Contradiction](./context_clarify.md#one-ledger-and-its-state-and-its-log-have-different-grains) |

### What it confirms

Three [critiques](./context_clarify.md#critique) argued from the template before this line named it, and now rest on
it: an account opens with a row (4), the log says `balance_after` (5), and the log carries its account — promoted to
the contradiction above.

## a-row-comes-by-hand-or-from-the-broker

> `context.md` §How we Update The Ledger *(owner, 2026-09-29)* — *"1. Manual. 2. Listen from Message Broker."*

**The verdict.** A row reaches the ledger one of two ways: **a person types it** on the account screens, or
`financial_account_service` **hears an event** another service published, and posts it. No other service writes the
ledger directly.

```mermaid
flowchart LR
  P["a person, on the account screens"] -->|"by hand"| FA["financial_account_service"]
  S["another service — the act happened there"] -->|"publishes"| B["message broker"]
  B -->|"heard, then posted"| FA
  FA --> L["financial_account_logs"]
```

### The spec

| | |
| --- | --- |
| by hand | a person on the account screens — which types: [Q10](./context_clarify.md#question) · who: [Q8](./context_clarify.md#question) |
| from the broker | a listener per topic, posting each row in its own transaction |
| published today | `SettlementLogPosted` only — it carries the whole settlement row, withdrawals included ([event.proto](../../../proto/warehouse/events/v1/event.proto)) |
| not published yet | a restock, an expense, a confirmed team payment — each needs an event of its own, carrying the account it names |
| a redelivery | normal — the broker delivers at least once, and a consumer dedups on the event's `event_id`, derived from the row that caused it |
| a lost publish | a missing row, found only by a reconcile — the publish is trusted ([no-outbox-the-publish-is-trusted](../../technical/event_architecture/context_decision.md#no-outbox-the-publish-is-trusted)) |
| a refusal | impossible on the broker path — an event the listener refuses dead-letters, and the money is recorded nowhere |
| withdrawn | my `FinancialAccountPost` — a write other services would call. The broker replaces it |

### What it does NOT settle

- **Which way each type comes in**, and whether one may come both ways — [Q10](./context_clarify.md#question).
- **Who types a row by hand** — [Q8](./context_clarify.md#question).
- **What each new event carries** — the account, and the change rather than a level — a technical item, per publisher.

## shopeepay-is-the-wallet-a-team-pays-with

> Chat *(owner, 2026-09-29)* — *"for q5, yes"*, to [Q5](./context_clarify.md#question) as recommended: is `shopeepay`
> the e-wallet a team pays suppliers with — not the Shopee seller balance?

**The verdict.** `shopeepay` *(lines 8, 42)* is the **e-wallet a team pays with** — the same thing a restock's
`payment_type` already calls `shopee_pay`. The Shopee **seller** balance is not an account here: it stays out of
scope, as settlement decided
([superseded-the-position-is-the-shortfall-not-the-wallet](../settlement/context_decision.md#superseded-the-position-is-the-shortfall-not-the-wallet)),
so no settlement `fund` or fee row ever posts to an account.

```mermaid
flowchart LR
  SB["the Shopee seller balance — out of scope, settlement's position"] -->|"a withdrawal"| BANK["a bank account — an account here"]
  BANK -->|"a top-up"| SPAY["ShopeePay — the team's e-wallet, an account here"]
  SPAY -->|"pays"| SUP["a supplier — a restock"]
```

### The spec

| | |
| --- | --- |
| the account | `type` `wallet` · `account_type` `shopeepay` |
| its number | the wallet's phone number |
| what moves it | a restock paid from it ([Q2](./context_clarify.md#question)) · a top-up from the bank ([Q4](./context_clarify.md#question)) — both still open |
| what never does | a settlement row — `fund`, a fee, an adjustment. That is the seller balance, and settlement's position already counts it |
| a withdrawal | the seller balance paying out — it lands in whichever account its shop names ([Q1](./context_clarify.md#question)) |

## a-real-account-is-recorded-once

> Chat *(owner, 2026-09-29)* — *"for q6, yes"*, to [Q6](./context_clarify.md#question) as recommended: is a real
> account recorded once, across all teams?

**The verdict.** One real account is **one row, in one team**. A provider and its number — `account_type` and
`account_number` — are unique across all teams; a cash box has no number and is exempt. If two teams really share one
bank account, it is one team's account, and what the other keeps in it is owed between them — a team-balance
question, not a second copy of the account.

```mermaid
flowchart TB
  A["team A registers BCA 1234567890"] --> R["one row — team A's"]
  B["team B registers BCA 1234567890"] -->|"refused — already registered"| R
  C1["team A's cash box — no number"] --> OK["as many as each team needs"]
  C2["team B's cash box — no number"] --> OK
```

### The spec

| | |
| --- | --- |
| unique | `(account_type, account_number)` where a number exists — across all teams, archived accounts included |
| cash | exempt — it has no number, and is told apart by its name ([critique 3](./context_clarify.md#critique)) |
| a second registration | refused. ⚠ my spec: the message says the account is already registered, and names no team |
| an archived account | keeps its number — restored, never registered again |
| a shared real account | one team's account. The other's money in it is owed between them — the team balance, not a second row |
| the contradiction it closes | *account_number is unique, and a cash box has none* — the rule now has its scope. ⚠ Line 22 still reads *"its unique"* — yours to carry into the doc |

### ⚠ The ripple

[Q9](./context_clarify.md#question) proposes copying each team's `team_infos` bank into an account. Those fields took
any number, so one bank can be typed in two teams today — and under this rule a copy takes it **once**. The rest must
be listed for a person to settle, never silently dropped.

## below-zero-is-warned-never-refused

> Chat *(owner, 2026-09-29)* — *"for q7 yes"*, to [Q7](./context_clarify.md#question) as recommended: may an account
> go below zero?

**The verdict.** Yes. A row that takes an account below zero **posts**, whichever way it came in, and the account
shows a **warning** while it stays below zero. Nothing refuses it: the money already left, and a refusal would only
stop the record of it — on the broker path, it would dead-letter and be recorded nowhere.

```mermaid
stateDiagram-v2
  [*] --> zero_or_more
  zero_or_more --> below_zero: a row takes it under zero — posted, never refused
  below_zero --> zero_or_more: the missing inflow arrives, or a reconcile
  below_zero: below zero — a warning on the account
```

### The spec

| | |
| --- | --- |
| a row that goes below zero | posts — by hand or from the broker |
| what below zero means | an inflow was never recorded: nobody spends from an empty wallet or box |
| the warning | on the account list and on the account's page, for as long as the balance is below zero |
| what clears it | the missing row arriving, or a reconcile |

✅ *(2026-12-18)* **Tarik Modal warns before Simpan too** — owner A in revamp_dev's Telegram chat on #477's mock (`accepts/477/` 01–05, BEFORE 07–08; its README's rows are the spec): on the account page a capital withdrawal that would take the account below zero shows a *"<account> setelahnya: −Rp …"* line under the amount and the transfer's orange warning *"<account> akan di bawah nol. Itu boleh, dan akan diberi peringatan."*; Simpan stays on. Setor and a withdrawal to exactly zero never warn. Closes [capital.md](../../acceptances/financial_account/capital.md) given 15's *warned before saving* then.

✅ **Built 2026-12-18 (#477)** — as accepted: `CapitalDialog` ([CapitalDialog.tsx](../../../frontend/src/features/financialAccount/CapitalDialog.tsx)) takes the account's balance from `AccountActions` (the transfer's own) and draws `capital-after` (*<account> setelahnya: …*) under the amount on both directions, and `capital-below-zero` — the transfer's words, `fg.warning`, under the amount and above the date — only when Tarik Modal would take the account under zero (`< 0`); Simpan stays on, a balance still loading draws neither. Pinned by *Pages/Every Team/Accounts/Detail/Capital* (4 plays: warned · warned and saved · exactly zero · Setor). Given 15's *warned before saving* then stays as it is until the tester's spec turns its `test.fail` into the check.

## opening-transfer-and-team-payment-join-the-types

> `context.md` §What is `change_type` *(owner, 2026-09-29)* — `opening_balance`, `transfer` and `team_payment` added
> to the list *(lines 71–73)*: three of the four [Q4](./context_clarify.md#question) recommended. The fourth,
> `capital`, is not in it — asked about in chat the same minute: *"what is `capital` used for"*.

**The verdict.** Three more ways money moves are types of their own, so none of them has to be typed as an
`adjustment`.

```mermaid
flowchart LR
  NEW["a new account"] -->|"opening_balance"| FIRST["its first row"]
  BCA["BCA"] -->|"transfer, out"| ACT["one act, two rows"]
  ACT -->|"transfer, in"| SP["ShopeePay"]
  PAYER["the payer team's account"] -->|"team_payment, out"| CONF{"the creditor confirms"}
  CONF -->|"team_payment, in"| CRED["the creditor team's account"]
```

### The spec

| type | what it is | ⚠ my spec, from Q4's recommendation — yours to correct |
| --- | --- | --- |
| `opening_balance` | an account's first row | posted when the account is created, with the money it already holds ([critique 4](./context_clarify.md#critique)) |
| `transfer` | money between two of the team's own accounts — a ShopeePay top-up, cash drawn from the bank | two rows in one act, out of one account and into the other · inside one team |
| `team_payment` | one team paying another what it owes | out of the payer's account and into the creditor's **when the creditor confirms** — the moment the team balance moves, so the two never disagree about what has been paid |

### What it does NOT settle

- **`capital`**, and whether `adjustment` is for reconciling only — [Q4](./context_clarify.md#question).
- **Which way each comes in** — [Q10](./context_clarify.md#question) recommends by hand for `opening_balance` and
  `transfer`, and from the broker for `team_payment`: liability records the payment, and publishes nothing yet.

🔄 *(2026-09-29, later the same day)* `capital` joined the list too — [capital-joins-the-types](#capital-joins-the-types).

## capital-joins-the-types

> `context.md` §What is `change_type` *(owner, 2026-09-29)* — `capital` added to the list *(line 74)*, after asking in
> chat *"what is `capital` used for"* and reading the answer. The fourth of the four types
> [Q4](./context_clarify.md#question) recommended.

**The verdict.** The business owner's own money, put into a team or taken out of it, is a type of its own:
`capital`. It is never read as revenue, an expense or an adjustment — it is what separates a team that **earned**
Rp 20.000.000 from one that was **given** it.

```mermaid
flowchart LR
  OWNER["the business owner"] -->|"capital in — setoran modal"| A["team A's account"]
  A -->|"capital out — prive"| OWNER
  A -->|"capital out — no debt paid"| MOVE["one act by the owner"]
  MOVE -->|"capital in"| B["team B's account"]
```

### The spec

| | example | why no other type fits |
| --- | --- | --- |
| in | a new team's first Rp 20.000.000 (*setoran modal*) · a team that ran short, topped up | not `revenue_fund` — nothing was sold, and the team's profit would include money it was given |
| out | profit taken out (*prive*) | not `expense` — nothing was bought, and the profit would shrink by money that was profit |
| between teams | Rp 10.000.000 moved from team A to team B, paying no debt | not `team_payment` — it would lower a debt that does not exist · not `transfer` — a transfer stays inside one team |

| | ⚠ my spec, from Q4's recommendation — yours to correct |
| --- | --- |
| the sign | one type, signed — in is positive, out is negative |
| between teams | two rows, one per team, sharing a `group_id` — out of one, into the other |
| the way in | by hand — no other service sees the owner's own money ([Q10](./context_clarify.md#question)) |
| who types it | [Q8](./context_clarify.md#question) |

🔄 *(2026-11-20)* Capital now has a second door: *Prive* and *Setoran modal* on Pengeluaran write this same capital row, and a capital row of a selling team's account shows on Pengeluaran — still never an expense in the profit ([prive-and-deposit-on-pengeluaran-are-the-accounts-capital](#prive-and-deposit-on-pengeluaran-are-the-accounts-capital)).

✅ **Built 2026-11-20 (P2)** — the second door: a selling team's Setor / Tarik Modal on the account page shows on Biaya as the same record ([prive-and-deposit-on-pengeluaran-are-the-accounts-capital](#prive-and-deposit-on-pengeluaran-are-the-accounts-capital)); still one capital row, by hand, and never an expense in the profit.

## adjustment-is-for-reconciling-only

> Chat *(owner, 2026-09-29)* — *"yes, adjsutment for reconcil only"*, to [Q4](./context_clarify.md#question) as
> recommended: is `adjustment` for reconciling only, calculated from the figure the bank app shows and never an amount
> someone chose?

**The verdict.** An `adjustment` *(line 68)* is **only** the difference a reconcile finds. The manager types what the
bank app shows — or what the cash box counts — and the difference between that and the account's balance posts as
the adjustment. Nobody types an adjustment's amount or its sign, and no other movement is ever recorded as one: each
has a type of its own ([opening-transfer-and-team-payment-join-the-types](#opening-transfer-and-team-payment-join-the-types),
[capital-joins-the-types](#capital-joins-the-types)).

```mermaid
sequenceDiagram
  participant M as manager
  participant S as financial_account_service
  M->>S: Reconcile BCA — the app shows 12.345.000
  S->>S: difference = 12.345.000 − balance
  alt the difference is not zero
    S->>S: post one adjustment, the difference
  end
  S-->>M: the balance now matches the bank
```

### The spec

| | |
| --- | --- |
| what an adjustment means | *money we did not record* — the one total worth reading every week |
| what the manager types | the figure the bank shows or the box counts, and the date of it — never the difference |
| a zero difference | posts nothing |
| ⚠ my spec — a note | required on a non-zero difference: it is the one row that can hide missing cash |
| ⚠ my spec — last checked | the account stamps `reconciled_at`, and shows how long ago it was checked |
| who reconciles | [Q8](./context_clarify.md#question) |
| the way in | by hand — only a person looking at the bank app knows the figure ([Q10](./context_clarify.md#question)) |

🔄 *(2026-11-20)* ⚠ My reading, not asked: the new expense type *adjustment · uncovered transaction* ([financial_account/expense.md](../../acceptances/financial_account/expense.md) given 6) is an expense type under a group ([expense-types-sit-under-groups](#expense-types-sit-under-groups)), posted as `expense`; the account's reconcile adjustment is unchanged. Its name is settled at the expense types' prototype, since Pengeluaran already calls its correction rows *adjustments*.

## the-log-says-balance-after

> `context.md` §Table that Named `financial_account_logs` *(owner, 2026-09-29)* — `last_balance` renamed
> `balance_after` *(line 59)*, as [critique 5](./context_clarify.md#critique) recommended.

**The verdict.** A log row's running balance is **`balance_after`** — the account's balance once this row's `change`
is applied — the ledger template's own word. *Last* could be read as before the change or after it; *after* cannot.

```mermaid
flowchart LR
  P["the previous row's balance_after — 500.000"] --> R["this row — change −120.000"]
  R --> A["this row's balance_after — 380.000"]
```

### The spec

| | |
| --- | --- |
| the rule | `balance_after` = the previous row's `balance_after` + this row's `change` |
| the first row | the `opening_balance` row — its `balance_after` is the money the account opened with |
| ⚠ still missing | the account the row belongs to — without it, *previous row* runs across every account of the team ([Contradiction](./context_clarify.md#one-ledger-and-its-state-and-its-log-have-different-grains)) |

✅ **Built** (verified in code 2026-11-05) — the row names its account: `financial_account_logs.account_id`, indexed `(account_id, id)` (`financial_account_service/db_migrations/00001_create_financial_accounts.sql`).


## restock-is-never-typed-by-hand

> Chat *(owner, 2026-09-29)* — *"restock cant create by hand"*, after reading [Q10](./context_clarify.md#question):
> which way does each type come in, and may one come both ways? It answers Q10 for `restock` — as its recommendation,
> option A, puts it.

**The verdict.** A `restock` row *(line 70)* comes **only from the broker** — inventory records the restock, and the
account hears it. No hand screen offers `restock`, and no RPC takes one from a person.

**Why.** Typed here as well, one payment is two rows, and nothing tells which is the copy:

```mermaid
sequenceDiagram
  participant I as inventory
  participant FA as financial_account_service
  participant P as a person
  I->>FA: a restock paid from ShopeePay — restock −1.200.000
  P->>FA: the same payment, typed by hand — restock −1.200.000
  Note over FA: −2.400.000 for one payment, and the typed row names no restock
  FA->>FA: the next reconcile absorbs the copy as an adjustment
```

### The spec

| | |
| --- | --- |
| the way in | the broker only — a restock event from inventory, naming the account that paid ([Q2](./context_clarify.md#question)) |
| the hand screens | offer no `restock` — the four hand acts are New account, Transfer, Capital, Reconcile |
| a refund | the same way — inventory publishes it when a cancel says the money came back ([Q2](./context_clarify.md#question)) |
| until inventory publishes | ⚠ nothing does today. Until the event exists, a restock's payment reaches the account only through a reconcile — as an `adjustment`, money not yet recorded ([adjustment-is-for-reconciling-only](#adjustment-is-for-reconciling-only)) |

✅ **Built 2026-11-04** (verified in code 2026-11-05) — inventory publishes, and `financial_account_v1/restock_payment_listener.go` posts the restock's payment from its account (`restock_payment_listener_test.go`, `restock_payment_race_test.go`).


## one-way-in-per-type

> Chat *(owner, 2026-09-29)* — *"yes"*, to [Q10](./context_clarify.md#question) as narrowed and recommended: are
> `expense`, `revenue_fund` and `team_payment` never typed by hand either — each already recorded by its own service,
> an expense by `expense_service`, `revenue_fund` by settlement's withdrawal row, a team payment by liability's confirm?
> With [restock-is-never-typed-by-hand](#restock-is-never-typed-by-hand), it answers Q10 whole.

**The verdict.** Every type has **exactly one way in**. A type another service already records comes **only from the
broker**; a type no other service knows is **only typed by hand**. No type comes both ways — so one payment can never
be two rows.

```mermaid
flowchart LR
  L["financial_account_logs"]
  subgraph "from the broker only — another service records the act"
    S["settlement — a withdrawal row"]
    I["inventory — a restock"]
    E["expense_service — an expense"]
    P["liability — a confirmed payment"]
  end
  subgraph "by hand only — no other service knows"
    M["a manager, on the account screens"]
  end
  S -->|"revenue_fund"| L
  I -->|"restock"| L
  E -->|"expense"| L
  P -->|"team_payment"| L
  M -->|"opening_balance, transfer, capital, a reconcile"| L
```

### The spec

| type | way in | recorded first by |
| --- | --- | --- |
| `revenue_fund` | broker only | settlement — a successful withdrawal row. ✅ `SettlementLogPosted` publishes it today |
| `restock` | broker only | inventory — [restock-is-never-typed-by-hand](#restock-is-never-typed-by-hand) · 🆕 its event |
| `expense` | broker only | `expense_service` · 🆕 its event |
| `team_payment` | broker only | liability — the creditor's confirm · 🆕 its event |
| `opening_balance` | by hand only | creating the account |
| `transfer` | by hand only | the account screens |
| `capital` | by hand only | the account screens |
| `adjustment` | by hand only | a reconcile — [adjustment-is-for-reconciling-only](#adjustment-is-for-reconciling-only) |

| | |
| --- | --- |
| how it holds | by structure: no RPC takes a `change_type` from a person, and each listener posts only its own type |
| until a publisher exists | its money reaches the account only through a reconcile — `revenue_fund`'s event exists; `restock`, `expense` and `team_payment` wait for theirs |

### What it narrows

- 🔄 [Q1](./context_clarify.md#question) — that `revenue_fund` is settlement's withdrawal row, heard from the broker,
  is settled here. Left: which account each shop's withdrawal lands in, and the rename.
- 🔄 [Q3](./context_clarify.md#question) — that an expense is typed in `expense_service`, never here, is settled here.
  Left: whether it names the account it was paid from, and which expenses name none.

🔄 *(2026-11-20)* For **capital**: two doors, still one row — the account screens' Setor / Tarik Modal and Pengeluaran's *Prive* / *Setoran modal* write the same capital row ([prive-and-deposit-on-pengeluaran-are-the-accounts-capital](#prive-and-deposit-on-pengeluaran-are-the-accounts-capital)).

✅ **Built 2026-11-20 (P2)** — capital keeps one row per act through both doors: Biaya's Prive / Setoran modal post it from the broker (P1); the account page's Setor / Tarik Modal posts it by hand and Biaya hears it (`FinancialAccountCapitalRecorded`) without posting again.

## seeing-is-team-wide-moving-is-admin-and-up

> Chat *(owner, 2026-09-29)* — *"for q8, for now all user in team can see that, and admin up can move the money"*, to
> [Q8](./context_clarify.md#question): who sees a balance, and who moves one? **Seeing is against my
> recommendation** (option A — only the managers see); **moving is as recommended**.

**The verdict.** For now, **every member of a team sees its accounts** — their balances and their rows. **Admin and
up move the money**: they open, archive and restore accounts, and type every hand row.

```mermaid
flowchart LR
  subgraph "every member of the team"
    CS["a CS · warehouse staff"]
    AU["admin and up"]
  end
  CS -->|"sees"| V["the accounts — balances and rows"]
  AU -->|"sees"| V
  AU -->|"opens, archives · transfer, capital, reconcile"| MV["the money moves"]
```

### The spec

| act | who |
| --- | --- |
| see the accounts, their balances and their rows | every member of the team · root and admin, every team's |
| open, archive, restore an account | admin and up |
| a transfer · capital · a reconcile | admin and up. 🔄 *(2026-10-06)* **In a warehouse, a transfer and capital are the Owner's alone** — [the-warehouse-admin-equals-the-owner-except-money](../user/context_decision.md#the-warehouse-admin-equals-the-owner-except-money), later and narrower; the warehouse Admin still reconciles |
| name an account on another service's form | that form's own roles — ⚠ my reading: a CS raising a restock names the account that paid. That records a payment, heard from the broker; it moves nothing by hand |
| see where another team is paid | [Q9](./context_clarify.md#question) |

| *admin and up* — ⚠ my reading of *"admin up"*, yours to correct | roles |
| --- | --- |
| a selling team | `ROLE_TEAM_ADMIN`, `ROLE_TEAM_OWNER` |
| a warehouse team | `ROLE_WAREHOUSE_ADMIN`, `ROLE_WAREHOUSE_OWNER` |
| the root team, over every team | `ROLE_ADMIN`, `ROLE_ROOT` |
| — | the same six roles that record and confirm team payments today. If *admin* meant the root team alone, only head office would move a team's money — say so, and this is renamed |

### What seeing team-wide costs — recorded, not re-argued

- Every CS and every warehouse staff member sees how much the team holds, and each `capital` move the owner makes.
- ✅ **"For now" stays cheap to change.** Balances still come from their own RPC — `FinancialAccountOverview` — so
  narrowing who sees them later is one line in the proto, that request's policy, not a rework.

### What else it answers

Who reconciles ([adjustment-is-for-reconciling-only](#adjustment-is-for-reconciling-only)) and who types `capital`
([capital-joins-the-types](#capital-joins-the-types)): admin and up.

## revenue-stays-in-settlement

> `context.md` §What is `change_type` *(owner, 2026-09-29)* — `revenue_fund` became `withdrawal` *(line 69)*, and in
> chat: *"revenue fund stay in settlement, we record in financial account when only withdrawal happen"*. The naming
> half of [Q1](./context_clarify.md#question) — **against my recommendation** of `marketplace_withdrawal`.

**The verdict.** Revenue is **settlement's**: the platform paying the wallet — `fund`, every fee — is recorded there
and nowhere here. A financial account records the marketplace's money **only when it is withdrawn** — the moment it
reaches the bank — as a `withdrawal`, the same word settlement uses for the same act.

```mermaid
flowchart LR
  F["settlement — fund and fees, the platform paying the wallet"] -->|"stays in settlement"| REV["the revenue"]
  W["settlement — withdrawal, the wallet paying our bank"] -->|"the one act both record"| A["a financial account — withdrawal, money arriving"]
```

### The spec

| | |
| --- | --- |
| the type | `withdrawal` — was `revenue_fund` |
| what it records | a successful withdrawal row from settlement, heard from the broker ([one-way-in-per-type](#one-way-in-per-type)) |
| what it never records | `fund`, a fee, an adjustment — settlement's revenue |
| the sign | settlement's row is negative, money leaving the wallet · here it is positive, money arriving |
| ⚠ my spec — the label | an account's page shows the row as *+ Withdrawal from <the shop>* — the sign and the shop carry the direction |
| where it lands | still open — [Q1](./context_clarify.md#question) |

### What the name costs — recorded, not re-argued

One word for one act in both services is the reason to keep it. The cost: on a bank account's page, *withdrawal*
alone means money **leaving** the bank, and this row is money **arriving** — which is what the label above is for.

### The older entries

[one-way-in-per-type](#one-way-in-per-type) and [capital-joins-the-types](#capital-joins-the-types) say
`revenue_fund` — read it as `withdrawal`.

## a-shop-names-the-account-it-withdraws-into

> `context.md` §Table that Named `shop_accounts` *(owner, 2026-09-30)* — *"It's used to decide what account used by
> shops when like `withdrawal` happen"* *(lines 15–24)*. [Q1](./context_clarify.md#question) as recommended — option
> A, each shop names its account.

**The verdict.** A withdrawal lands in the account **its shop names** in `shop_accounts` — set up once per shop, never
chosen per withdrawal. A statement names the shop, never the bank, so the shop is where the answer is kept.

```mermaid
flowchart LR
  W["settlement — a withdrawal row, naming its shop"] --> SA["shop_accounts — the shop's account"]
  SA --> A["that account — + withdrawal"]
```

### The spec

| | |
| --- | --- |
| the table | `shop_accounts` — `team_id`, `shop_id`, `account_id` |
| what it decides | which account a withdrawal from the shop lands in. ⚠ The doc says *like* `withdrawal` — my reading: withdrawals only, until another use is named |
| a shop's bank changes | edit the shop's row — later withdrawals follow, earlier rows stay where they posted |
| ⛔ one shop, two rows | the key `(shop_id, account_id)` allows it, and then the table cannot decide — [Contradiction](./context_clarify.md#a-table-that-must-decide-one-account-allows-several) |
| a shop with no row | [Q11](./context_clarify.md#question) |
| ⚠ my spec — the account | the shop's own team's, and active |

## superseded-operational-accounts-pay-for-operations

> ⛔ **SUPERSEDED** by [any-active-account-pays](#any-active-account-pays) — the mark is dropped, any active account pays (owner, 2026-12-04).

> `context.md` §Table that Named `operational_accounts` *(owner, 2026-09-30)* — *"It's used to decide what account
> used for operational like restock"* *(lines 26–34)*. The *which account* part of [Q2](./context_clarify.md#question).

**The verdict.** A team **marks which of its accounts pay for its operations** — a restock first — in
`operational_accounts`. Those are the accounts an operational payment may come from.

```mermaid
flowchart LR
  T["a team's accounts — BCA, ShopeePay, Kas Gudang"] -->|"marked operational"| O["operational_accounts"]
  O --> R["what a restock may be paid from"]
```

### The spec

| | |
| --- | --- |
| the table | `operational_accounts` — `team_id`, `account_id` unique |
| what it decides | which accounts pay for operations. ⚠ The doc says *like* restock — my reading: also the courier's ask at the door, and an expense ([Q3](./context_clarify.md#question)) |
| several per team | allowed by the key — a team paying restocks from ShopeePay and from BCA marks both. Which one paid a given restock: [Q2](./context_clarify.md#question) |
| ⚠ my spec — the account | the team's own, and active |

## a-shop-with-no-account-gets-an-unknown-one

> In chat *(owner, 2026-09-30)* — *"for q11 we create account that have type and account type unknown and connect to
> shop_accounts"* · `context.md` gains `unknown` in `type` *(line 57)* and `account_type` *(line 67)*.
> [Q11](./context_clarify.md#question) — **against my recommendation** of holding the withdrawal.

**The verdict.** A withdrawal from a shop with no `shop_accounts` row is **never held and never refused**. The service
creates an account whose `type` and `account_type` are both `unknown`, connects it to the shop in `shop_accounts`, and
posts the withdrawal into it — the money is recorded the moment it arrives, in an account that says *we do not know
which bank yet*.

```mermaid
flowchart LR
  W["settlement — a withdrawal from shop 7"] --> Q{"shop 7 in shop_accounts?"}
  Q -->|"yes"| A["its account — + withdrawal"]
  Q -->|"no"| C["create an account — type unknown, account_type unknown"]
  C --> SA["shop_accounts — shop 7 to it"]
  SA --> U["the unknown account — + withdrawal"]
  U -.->|"once the team knows the bank — Q12"| R["the real account"]
```

### The spec

| | |
| --- | --- |
| when | a withdrawal arrives from a shop with no `shop_accounts` row |
| what is created | a `financial_accounts` row — `type` `unknown`, `account_type` `unknown`, no number, `active` — and the shop's `shop_accounts` row pointing at it · then the withdrawal posts into it, in the same transaction |
| its number | none — so [a-real-account-is-recorded-once](#a-real-account-is-recorded-once) does not reach it, as for a cash box |
| ⚠ my spec — one per shop | made on the shop's first withdrawal and reused by every later one until it is identified. ⛔ Safe only when `shop_id` alone is unique — two withdrawals from one shop in the same second would each make one, and the composite key lets both in ([Contradiction](./context_clarify.md#a-table-that-must-decide-one-account-allows-several)) |
| ⚠ my spec — its name | *Unknown — <the shop>*, so the list says whose money it is |
| ⚠ my spec — its first row | the withdrawal itself — it opens at zero, and `opening_balance` stays by hand only ([one-way-in-per-type](#one-way-in-per-type)) |
| ⚠ my spec — what it can do | listed and counted in the team's total, warned *bank not named* · transfer out ✅ · never offered as operational, payee or *Paid from* · no reconcile — there is no statement to read |
| how it becomes the real account | open — [Q12](./context_clarify.md#question) |

### Why this beats what I recommended — recorded, not re-argued

I recommended holding the withdrawal until the shop named an account. This is better: no side table, the money counts
in the team's total from the day it arrived, and every withdrawal keeps its own row and date. The cost: the real bank
reconciles short by what the unknown account holds until it is identified — which is the right signal, and it points
at the missing name.

🔄 *(2026-12-04)* [any-active-account-pays](#any-active-account-pays) drops the operational mark; an `unknown` account stays out of every *Paid from* list.

## an-unknown-account-is-filled-in-or-moved-in

> In chat *(owner, 2026-09-30)* — *"for q12 follow recomend"*. [Q12](./context_clarify.md#question) as recommended.

**The verdict.** An `unknown` account ([a-shop-with-no-account-gets-an-unknown-one](#a-shop-with-no-account-gets-an-unknown-one))
becomes the real one through one action, *Which account is this?* — **filled in** when the real account is not
registered yet, **moved in** when it is.

```mermaid
flowchart LR
  U["Unknown — shop 7, Rp 4.200.000"] --> Q{"is the real bank registered?"}
  Q -->|"no"| F["fill it in — it becomes BCA 123, its rows stay"]
  Q -->|"yes, BCA 123"| M["transfer into BCA 123, re-point shop 7, archive the unknown"]
```

### The spec

| | |
| --- | --- |
| the action | `FinancialAccountIdentify` — admin and up ([seeing-is-team-wide-moving-is-admin-and-up](#seeing-is-team-wide-moving-is-admin-and-up)) · offered only on an `unknown` account |
| not registered yet — **fill in** | provider, number, holder and name set on the unknown account, `type` derived from the provider · its rows stay, each withdrawal on its own day |
| already registered — **move in** | one transaction: a `transfer` of the whole balance into the real account — two legs, one `group_id` — the shop's `shop_accounts` row re-pointed, the unknown account archived at zero |
| why not only one of them | fill in a registered number — [a-real-account-is-recorded-once](#a-real-account-is-recorded-once) refuses it · register new, then transfer — one row summing every withdrawal, dated the day it was fixed, beside a statement that lists each on its own day |
| later withdrawals | follow the shop's row — to the real account either way |
| the one exception | provider and number are fixed on every account — except `unknown`, filled in once |
| ⚠ my spec — the real account | the unknown one's own team's, active, not `unknown` |

## a-restock-must-name-the-account-that-paid

> In chat *(owner, 2026-09-30)* — *"for q2 follow recomend but its not optional"*, and asked which part was not
> optional: *"Both"* — the restock's account and the expense's. [Q2](./context_clarify.md#question) as recommended,
> with the account **required** — against the recommendation's *not paid yet*.

**The verdict.** Every restock names, when it is created, the operational account that paid for it — there is no
*not paid yet*. Inventory publishes the payment, and this service posts it.

```mermaid
flowchart LR
  CS["a CS raises a restock"] -->|"Paid from — required, an operational account"| R["inventory — the restock"]
  R -->|"a restock event — the account, the change"| B["message broker"]
  B --> A["that account — − restock"]
  R -.->|"an edit — the difference · a cancel, money back — a refund"| B
```

### The spec

| | |
| --- | --- |
| which account | **required** at create — one of the team's operational accounts ([operational-accounts-pay-for-operations](#superseded-operational-accounts-pay-for-operations)), pre-filled when there is only one · replaces `payment_type` on new restocks |
| how much | goods plus shipping, from the restock's own lines — no separate *amount paid* |
| when | at create — the money left when the restock was raised |
| an edit | posts the difference, never the whole again |
| a cancel | asks *did the money come back?* — yes posts a refund into the account that paid, no posts nothing |
| the courier's ask | the warehouse's cost line names the warehouse's own operational account — usually its cash box · ⚠ my reading: required too, as *not optional* covers the whole of Q2 |
| restocks already made | keep their `payment_type` — nothing posts back |
| the account | the restock team's own, active, operational |
| the event | new — inventory publishes nothing today · it carries the account and the change, never the restock's total |
| ⚠ my spec — no operational account | the form cannot be sent, and says *ask an admin to mark an operational account* — marking one is admin and up |
| ⚠ launch | every team starts with no account — its accounts and one operational mark are set up before the field ships, or no restock can be raised |

### What *required* costs — recorded, not re-argued

A restock bought on credit — the supplier paid days later — is recorded as paid the day it is raised: the account
drops before the bank does, and a reconcile in between finds the gap. The gain: no restock is ever left with its
payment unrecorded.

🔄 *(2026-12-04)* **Amended by [any-active-account-pays](#any-active-account-pays)**: the operational mark is dropped — read *one of the team's operational accounts* here as *one of the team's active accounts* (never archived, never `unknown`).

🔄 *(2026-12-28)* **Amended by [the-selling-owner-creates-a-batch](../inventory/batch_decision.md#the-selling-owner-creates-a-batch)**: a batch the selling team's Owner creates is a restock that names no account — nothing posts at its create or its cancel. ⛔ Not built.

✅ **Built 2026-12-29 — backlog #560** ([the-selling-owner-creates-a-batch](../inventory/batch_decision.md#the-selling-owner-creates-a-batch)): a created batch names no account — `RestockRequestCreate` asks none, and neither its create, its edit nor its cancel publishes a money event.

## an-expense-must-name-the-account-that-paid

> In chat *(owner, 2026-09-30)* — the same answer's *"Both"*: [Q3](./context_clarify.md#question) as recommended,
> with *Paid from* **required** — against the recommendation's *optionally*.

**The verdict.** Every expense a person types names the account it was paid from. Expense publishes it, this service
posts it, and a void reverses it.

```mermaid
flowchart LR
  M["a manager types an expense"] -->|"Paid from — required"| E["expense_service — the record"]
  E -->|"an expense event — the account, the amount"| B["message broker"]
  B --> A["that account — − expense"]
  E -.->|"a void — the reversal"| B
```

### The spec

| | |
| --- | --- |
| which account | **required** — one of the team's operational accounts, the list a restock picks from |
| the kinds a person types | `ADS`, `PAYROLL`, `OPERATIONAL`, `OTHER` — each names an account |
| `STOCK_LOSS` | ⚠ my reading: outside the rule — inventory posts it, no person types it, and it moves no cash: goods written off at their cost |
| an ads charge the platform took from the seller balance | open — [Q13](./context_clarify.md#question): no bank moved, and settlement already records it |
| a void | publishes the reversal — the account gets its money back |
| the event | new — expense publishes nothing today |
| ⚠ my spec — expenses already made | nothing posts back — each account's opening balance already holds the past |
| ⚠ my spec — no operational account | the form cannot be sent — as for a restock |

### What *required* costs — recorded, not re-argued

An expense cannot be recorded until someone knows which account paid it — a receipt with no account waits. The gain:
every expense typed is in a balance, so a reconcile finds only what was never typed.

🔄 *(2026-12-04)* **Amended by [any-active-account-pays](#any-active-account-pays)**: the operational mark is dropped — read *one of the team's operational accounts* here as *one of the team's active accounts* (never archived, never `unknown`).

## settlement-ads-and-accounts-are-independent

> In chat *(owner, 2026-09-30)* — *"for q13, ads in settlement and financial its independent, no connection, so no
> need sync it"*. [Q13](./context_clarify.md#question) — my *Marketplace balance* choice stays withdrawn.

**The verdict.** An ad the platform withheld and an ad we paid for live in two books that **never connect**:
settlement keeps its ads rows, a financial account keeps only the ads an `ADS` expense says an account paid — and
nothing syncs, matches or copies between them.

```mermaid
flowchart LR
  subgraph "settlement"
    W["ads taken from the seller balance"] --> S["its ads row"]
  end
  subgraph "financial account"
    T["an ADS expense — Paid from BCA"] --> A["BCA — ads_expense"]
  end
  S -.-|"no connection, no sync"| A
```

### The spec

| | |
| --- | --- |
| settlement's ads rows | never reach an account — the settlement listener posts only `withdrawal` rows ([revenue-stays-in-settlement](#revenue-stays-in-settlement)) |
| an ad in a financial account | only through an `ADS` expense, *Paid from* the account that paid it ([an-expense-must-name-the-account-that-paid](#an-expense-must-name-the-account-that-paid)) — posted as `ads_expense` ([ads-expense-joins-the-types](#ads-expense-joins-the-types)) |
| *Paid from* on `ADS` | required with no exception — no *Marketplace balance* choice |
| between the two | nothing — no sync, no matching, no cross-check |
| ⚠ my reading — an ad the platform withheld | is not typed as an `ADS` expense: typed, it would have to name an account that never paid it |
| ⚠ my spec — the form | on `ADS`, a hint: *taken from the seller balance? It is already in settlement* — text only, no link between the books |

## ads-expense-joins-the-types

> `context.md` §What is `change_type` *(owner, 2026-09-30)* — `ads_expense` added *(line 93)*, beside `expense`.

**The verdict.** Ads paid from an account are a type of their own, `ads_expense` — so an account's page and its
totals say how much went on ads apart from every other expense.

```mermaid
flowchart LR
  E["expense_service — an expense, Paid from BCA"] --> K{"its kind"}
  K -->|"ADS"| AD["BCA — ads_expense"]
  K -->|"PAYROLL, OPERATIONAL, OTHER"| EX["BCA — expense"]
```

### The spec

| | |
| --- | --- |
| the type | `ads_expense` — out · a void reverses it |
| ⚠ my reading — the way in | the broker only — the same expense event, when its kind is `ADS`: an ads expense is recorded in `expense_service`, and [one-way-in-per-type](#one-way-in-per-type) sends what another service records through the broker. Typed here as well, one ad would be in two places |
| `expense` | now means every other kind a person types — `PAYROLL`, `OPERATIONAL`, `OTHER` |
| settlement's ads | never — [settlement-ads-and-accounts-are-independent](#settlement-ads-and-accounts-are-independent) |

## a-shop-has-one-account

> `context.md` §Table that Named `shop_accounts` *(owner, 2026-09-30)* — line 19 now reads *"`shop_id`, its unique."*,
> was *"its composite unique with `account_id`"*. The
> [contradiction](./context_clarify.md#a-table-that-must-decide-one-account-allows-several) resolved as recommended.

**The verdict.** A shop names **one** account — `shop_id` is unique in `shop_accounts`. An account may still take
many shops' withdrawals, and `operational_accounts` still marks several per team, because a restock names which one
paid.

```mermaid
flowchart LR
  S1["shop 1"] --> BCA["BCA"]
  S2["shop 2"] --> BCA
  S3["shop 3"] --> J["Jago"]
  W["a withdrawal from shop 1"] -->|"one row, one answer"| BCA
```

### The spec

| | |
| --- | --- |
| the key | `shop_accounts (shop_id)` unique |
| a shop's bank changes | edit its row — later withdrawals follow, earlier ones stay where they posted ([a-shop-names-the-account-it-withdraws-into](#a-shop-names-the-account-it-withdraws-into)) |
| one account, many shops | allowed — one BCA may take every shop's withdrawals |
| two withdrawals from a new shop at once | the second one's `shop_accounts` insert is refused ([a-shop-with-no-account-gets-an-unknown-one](#a-shop-with-no-account-gets-an-unknown-one)) · ⚠ my spec: its transaction rolls back whole — no orphan `unknown` account — and the retry finds the first one's row and posts there |
| `operational_accounts` | unchanged — several per team ([operational-accounts-pay-for-operations](#superseded-operational-accounts-pay-for-operations)) |

## the-team-record-holds-no-bank

> In chat *(owner, 2026-09-30)* — *"remove bank info like bank_type, bank_owner_name, bank_account number in team
> info"*, then, asked whether to keep the stored numbers until this service could copy them: *"Drop now"*. Two parts
> of [Q9](./context_clarify.md#question) — whether a team's bank is an account, and what happens to the three fields.

**The verdict.** `team_infos` holds **no bank**. Its three bank columns are dropped — not copied — and the only place
a team's bank lives is a financial account.

```mermaid
flowchart LR
  subgraph "team_infos — after 00008"
    C["contact_number · return warehouse · default warehouse"]
  end
  subgraph "financial accounts"
    A["BCA 123 — the team's bank, typed once"]
  end
  X["bank_type · bank_owner_name · bank_account_number"] -->|"dropped, not copied"| G["gone"]
```

### The spec

| | |
| --- | --- |
| the columns | `bank_type`, `bank_owner_name`, `bank_account_number` dropped — `team_service` migration `00008_drop_team_bank` |
| the contract | `TeamInfo` and `TeamInfoUpdateRequest` reserve fields 3–5 and their names |
| the screens | the team detail's section and the row menu read *Contact* · the dialog edits the contact number only |
| a number stored before | gone — a team enters it again as a financial account · the copy Q9 proposed does not happen, so its collision ripple of [a-real-account-is-recorded-once](#a-real-account-is-recorded-once) is moot |
| ⚠ my reading — is it an account | yes, by elimination: a team's bank has no other home now |
| ⚠ until this service ships | no screen shows where a team is paid — a payer in balance's Payment Flow asks the creditor |
| still open | where a team is paid, who sees it, where it shows — [Q9](./context_clarify.md#question) |

## every-log-row-names-its-account

> `context.md` §Table that Named `financial_account_logs` *(owner, 2026-09-30)* — `account_id` added *(line 82)*.
> The [contradiction](./context_clarify.md#one-ledger-and-its-state-and-its-log-have-different-grains) resolved as
> recommended.

**The verdict.** Every log row names the **account** it moved — the ledger's state and its log now share one scope,
the account, as [the-accounts-are-one-ledger](#the-accounts-are-one-ledger) needs.

```mermaid
flowchart LR
  A1["BCA — balance 12.345.000"] --- L1["BCA's rows — balance_after runs for BCA alone"]
  A2["Kas Gudang — balance 800.000"] --- L2["Kas Gudang's rows — its own running balance"]
```

### The spec

| | |
| --- | --- |
| the column | `account_id` on every `financial_account_logs` row — the scope, a `financial_accounts.id` |
| `balance_after` | one account's running balance — that account's previous row plus this `change` ([the-log-says-balance-after](#the-log-says-balance-after)) |
| `team_id` | stays beside it — ⚠ my reading: a copy, so a team's rows read without a join |
| a transfer, a team payment | two rows, one per account — each leg names its own ([opening-transfer-and-team-payment-join-the-types](#opening-transfer-and-team-payment-join-the-types)) |
| ⚠ my spec — the read | an index on `(account_id, id)` — an account's page reads its rows newest first |
| still missing from the log | the row behind it — critique 1 · the day the money moved — critique 7 |

## provider-replaces-account-type

> `context.md` §Table that Named `financial_accounts` *(owner, 2026-09-30)* — `account_type` renamed `provider`
> *(lines 43, 61–69)*. The first half of [critique 2](./context_clarify.md#critique).

**The verdict.** The column that says **who holds the money** — BCA, BNI, Jago, ShopeePay, a cash box — is
`provider`. `type` stays beside it as the kind: wallet, bank account, cash.

```mermaid
flowchart LR
  P["provider — bca"] -->|"its kind"| T["type — bank_account"]
  P2["provider — shopeepay"] -->|"its kind"| T2["type — wallet"]
```

### The spec

| | |
| --- | --- |
| `provider` | `cash`, `bca`, `bni`, `jago`, `shopeepay`, `unknown` |
| `type` | stays — `wallet`, `bank_account`, `cash`, `unknown` |
| still open | whether `type` is picked or derived from `provider` — [critique 2](./context_clarify.md#critique) |
| ⚠ my spec — a new bank | an append to the list, never free text |
| the older entries | [a-real-account-is-recorded-once](#a-real-account-is-recorded-once), [shopeepay-is-the-wallet-a-team-pays-with](#shopeepay-is-the-wallet-a-team-pays-with) and [a-shop-with-no-account-gets-an-unknown-one](#a-shop-with-no-account-gets-an-unknown-one) say `account_type` — read it as `provider` |

## an-account-has-a-name-and-a-holder

> `context.md` §Table that Named `financial_accounts` *(owner, 2026-09-30)* — `name` and `holder_name` added
> *(lines 46–47)*. [Critique 3](./context_clarify.md#critique) as recommended.

**The verdict.** Every account carries a **`name`** — what the team calls it, *BCA Operasional*, *Kas Gudang* — and a
**`holder_name`**, the *atas nama* a payer checks before transferring.

```mermaid
flowchart LR
  P["Paid from"] --> A["BCA Operasional — 123…"]
  P --> B["BCA Gaji — 456…"]
  P --> C["Kas Gudang"]
```

### The spec

| | |
| --- | --- |
| `name` | what every list and picker shows — two BCA accounts told apart by name, not by ten digits |
| ⚠ my spec — `name` | required, unique in the team |
| `holder_name` | the *atas nama* · ⚠ my spec: empty for a cash box |
| an `unknown` account | named *Unknown — <the shop>* ([a-shop-with-no-account-gets-an-unknown-one](#a-shop-with-no-account-gets-an-unknown-one)) |
| ⚠ my spec — editing | both editable; the provider and number are not |

## the-log-keeps-the-day-the-money-moved

> `context.md` §Table that Named `financial_account_logs` *(owner, 2026-09-30)* — `occurred_at` added *(line 90)*.
> [Critique 7](./context_clarify.md#critique) as recommended.

**The verdict.** Every log row carries **`occurred_at`** — when the money moved — beside `created_at`, when the row was
written. The two differ whenever a movement is recorded late, and the bank statement lists the first.

```mermaid
flowchart LR
  T["a transfer made on 29 Sep"] --> R["typed on 30 Sep"]
  R --> O["occurred_at — 29 Sep, what the statement lists"]
  R --> C["created_at — 30 Sep, when it was typed"]
```

### The spec

| | |
| --- | --- |
| a row from the broker | its event's own time — when the withdrawal, restock, expense or payment happened |
| a row by hand | picked on the form, defaulting to today |
| ⚠ my spec — its type | `timestamptz`, as its `_at` name says; a hand row picks a day |
| ⚠ my spec — `balance_after` | still runs in entry order, so a late row never rewrites the rows after it |
| a reconcile | lines rows up with the statement by `occurred_at` |

## an-account-opens-with-a-log-row

> In chat *(owner, 2026-09-30)* — *"for crit4, yes but its recorded as log"* · `opening_balance` listed again at
> line 105. [Critique 4](./context_clarify.md#critique) as recommended.

**The verdict.** An account created by hand opens with its first **log row**, `opening_balance` — the money already in
it on the day it is registered. Its balance is never set without that row.

```mermaid
flowchart LR
  C["create BCA Operasional — Rp 50.000.000 already in it"] --> L["log — opening_balance +50.000.000, balance_after 50.000.000"]
  L --> S["financial_accounts — balance 50.000.000"]
```

### The spec

| | |
| --- | --- |
| when | `FinancialAccountCreate` — in the same transaction that inserts the account |
| the row | `change_type` `opening_balance` · `change` = the amount typed · `balance_after` = the same · `occurred_at` = the day it was counted |
| ⚠ my spec — at zero | still posts, a row of 0 — every account made by hand starts its log with who opened it and when |
| an `unknown` account | none — the broker makes it, and its first row is the withdrawal ([a-shop-with-no-account-gets-an-unknown-one](#a-shop-with-no-account-gets-an-unknown-one)) |
| ⚠ my spec — a filled-in `unknown` account | none — it already has rows ([an-unknown-account-is-filled-in-or-moved-in](#an-unknown-account-is-filled-in-or-moved-in)) |
| ⚠ my spec — a wrong opening figure | corrected by a reconcile, never by editing the row ([adjustment-is-for-reconciling-only](#adjustment-is-for-reconciling-only)) |

## an-account-is-archived-only-at-zero

> In chat *(owner, 2026-09-30)* — *"for critique 8, yes, allow archiving when balance zero"*.
> [Critique 8](./context_clarify.md#critique) as recommended.

**The verdict.** An account can be archived only when its balance is **zero**. The money is moved out — a transfer —
or found missing — a reconcile — first, so nothing a team holds drops out of its total.

```mermaid
stateDiagram-v2
  [*] --> active: create — opening_balance
  active --> archived: archive — balance is zero
  archived --> active: restore
```

### The spec

| | |
| --- | --- |
| archive | refused unless `balance` is 0 — the screen says *move the money out first* and offers Transfer and Reconcile |
| who | admin and up ([seeing-is-team-wide-moving-is-admin-and-up](#seeing-is-team-wide-moving-is-admin-and-up)) |
| ⚠ my spec — while archived | no row by hand · readable everywhere · restorable |
| ⚠ my spec — a row from the broker | still posts — refused, it would dead-letter · the pickers stop offering an archived account, and a row that lands anyway shows it as money to move out |
| an `unknown` account | its move-in archives it at zero ([an-unknown-account-is-filled-in-or-moved-in](#an-unknown-account-is-filled-in-or-moved-in)) |

## type-and-provider-are-picked-apart

> In chat *(owner, 2026-09-30)* — *"for 2, its okay for that"*, and asked which: *"Leave as is"*. The second half of
> [critique 2](./context_clarify.md#critique) — **against my recommendation** of deriving `type` from `provider`.

**The verdict.** `type` and `provider` are **two fields, picked apart**. Nothing derives one from the other, and
nothing refuses a pair that disagrees.

```mermaid
flowchart LR
  F["the account form"] --> P["provider — picked"]
  F --> T["type — picked"]
  P -.-|"no rule between them"| T
```

### The spec

| | |
| --- | --- |
| `provider` | picked from its list ([provider-replaces-account-type](#provider-replaces-account-type)) |
| `type` | picked from its list — never filled in from the provider |
| a pair that disagrees | allowed — `bank_account` with `shopeepay` saves |

### What it costs — recorded, not re-argued

The totals per kind — bank, wallet, cash — read `type`. An account whose type was mis-picked counts its money under
the wrong kind, and nothing points at it. The gain: a provider that is both, or neither, never waits for a table to
be changed.

## the-description-names-the-cause

> In chat *(owner, 2026-09-30)* — *"for 1, description is enough"*. [Critique 1](./context_clarify.md#critique) —
> **against my recommendation** of `source_id` and `reversal`.

**The verdict.** A log row says why the balance moved in its **`description`**, and nothing else. There is no
`source_id` pointing at the restock, expense, withdrawal or payment behind it, and no `reversal` flag.

```mermaid
flowchart LR
  E["a restock paid from BCA"] --> L["BCA's log row — restock −2.000.000"]
  L --> D["description — Restock R-1042, from Supplier A"]
```

### The spec

| | |
| --- | --- |
| the cause | `description` — text written by whoever posts the row |
| ⚠ my spec — a broker row | the listener writes it from the event — *Restock R-1042*, *Withdrawal from <the shop>*, *Expense E-88* — so every one reads alike |
| a correction | an ordinary row, its `description` saying what it undoes |
| a redelivered event | still posts once — the listener claims its `event_id` beside the write ([one-contract-for-both-handler-types](../../technical/event_architecture/context_decision.md#one-contract-for-both-handler-types)), which needs no column on the row |

### What it costs — recorded, not re-argued

*Why did BCA drop 2.000.000?* is answered by reading the text, never by opening the restock — a row cannot link to
its cause, and a report cannot join one. The gain: the log keeps the owner's field list, and nothing about it
depends on another service's ids.

## a-team-payment-posts-on-accept

> In chat *(owner, 2026-09-30)* — *"financial account only listen event accept payment from balance service, and
> balance service must send event to/from financial account id"*. Settles when a `team_payment` posts
> ([opening-transfer-and-team-payment-join-the-types](#opening-transfer-and-team-payment-join-the-types) had it as my
> spec) and what the event carries.

**The verdict.** A team payment reaches the financial accounts **only when the creditor accepts it**. The balance
service — `liability_service` in the build — publishes the acceptance carrying the **from** account, the payer's, and
the **to** account, the creditor's; the listener posts one `team_payment` row on each.

```mermaid
sequenceDiagram
  participant A as Team A — the payer
  participant L as balance service
  participant F as financial accounts
  participant B as Team B — the creditor
  A->>L: record — proof, from BCA A
  B->>L: accept — to BCA B
  L-->>F: payment accepted — from BCA A, to BCA B, amount
  F->>F: team_payment −amount on BCA A
  F->>F: team_payment +amount on BCA B
  Note over L,F: record and reject publish nothing to this service
```

### The spec

| | |
| --- | --- |
| heard | the acceptance only — a recorded or rejected payment moves no account |
| the event carries | `from_account_id` — the payer's · `to_account_id` — the creditor's · the amount · when it was accepted |
| the balance service holds | both ids on the payment — new in `liability_service` · ⚠ my reading: *from* picked by the payer when recording, *to* fixed by the creditor when accepting |
| the rows | two `team_payment` rows in one transaction — out of *from*, into *to* · ⚠ my spec: sharing a `group_id` |
| ⚠ my spec — `occurred_at` | when the creditor accepted |
| a redelivered event | posts once — its `event_id` claimed ([one-contract-for-both-handler-types](../../technical/event_architecture/context_decision.md#one-contract-for-both-handler-types)) |
| an accepted payment later reversed | not heard — open: [Q14](./context_clarify.md#question) |

## a-team-payment-is-never-reversed

> The owner, in chat *(2026-10-01)*, deciding for the balance service — *"remove it, when accept it, its final and
> cannot change or reversed"*. Recorded there as
> [an-accepted-payment-is-final](../balance/context_decision.md#an-accepted-payment-is-final). Closes
> [Q14](./context_clarify.md#question), against my recommendation to hear a reversal: there is no longer one to hear.

**The verdict.** The two `team_payment` rows posted on acceptance are **permanent**. The balance service has no
reverse, so this service listens for the acceptance and nothing else.

```mermaid
flowchart LR
  AC["balance — creditor accepts"] -->|"the only event"| P["team_payment out of A, into B"]
  P --> F["final — nothing posts it back"]
```

| | |
| --- | --- |
| heard | the acceptance only — unchanged from [a-team-payment-posts-on-accept](#a-team-payment-posts-on-accept) |
| a mistaken accept | stays in both accounts. If the money never landed, a **reconcile** finds the gap and it lands as an `adjustment` ([adjustment-is-for-reconciling-only](#adjustment-is-for-reconciling-only)) |
| a reversal event | none exists, and none should be built — it would contradict the balance decision |

## the-team-description-says-where-to-pay

> In chat *(owner, 2026-10-01)* — *"for 'How the payer learns which account to pay into' we just simple write in
> description"*. The last part of [Q9](./context_clarify.md#question) — **against my recommendation** of a
> `payee_accounts` row.

**The verdict.** A payer learns where to transfer from **text the creditor writes**, not from a marked account. There
is no `payee_accounts` table, no *Pay to* drawn from one, and nothing pre-fills the *to* account — the creditor picks
it when accepting ([a-team-payment-posts-on-accept](#a-team-payment-posts-on-accept)).

```mermaid
flowchart LR
  D["Team B's description — Transfer ke BCA 123 a.n. PT B"] --> A["Team A reads it, transfers"]
  A --> R["Team A records the payment — from BCA A"]
  R --> AC["Team B accepts — picks to: BCA 123"]
  AC --> F["team_payment — out of BCA A, into BCA 123"]
```

### The spec

| | |
| --- | --- |
| ⚠ my reading — which description | the creditor team's own `description` on its team record — the one field another team can read (`TeamDetail` is open to anyone signed in); a financial account's description is seen only inside its team |
| what it holds | free text — the bank, the number, *atas nama* — written and kept current by the creditor |
| *to* on acceptance | picked by the creditor from its own accounts, where the money actually arrived — never pre-filled |
| no table, no RPC | `payee_accounts`, `FinancialAccountPayeeSet` and `FinancialAccountPayee` are withdrawn from the proposal |

### What it costs — recorded, not re-argued

The bank number is written twice again — as text in the description and as a financial account — and the text can
go stale without anything noticing. A payer who transfers to an old number sends money to an account the creditor
may no longer watch, and with [an-accepted-payment-is-final](../balance/context_decision.md#an-accepted-payment-is-final)
that cannot be undone. What keeps the ledger right: the creditor picks *to* from where the money really arrived. The
gain: no table, no picker, no rule — and every team already has the field.

## analytics-are-delivered-the-settlement-way

> `context.md` §How Financial Account Service Rpc Deliver Analytical Data *(owner, 2026-10-01, lines 122–130)* — *"we
> adopt how settlement deliver analitical data"*, linking
> [settlement's §How Rpc Api Deliver Analytical Data](../settlement/analytic_context.md#how-rpc-api-deliver-analytical-data),
> and the metrics *Daily · Monthly · Yearly · `provider` Grouped · `change_type` Grouped*.

**The verdict.** The accounts' analytics are served in **settlement's shape**: one RPC for a timeframe series, and a
search-then-metric pair for grouped data. Five metrics exist — daily, monthly, yearly, by `provider`, by `change_type`.

```mermaid
sequenceDiagram
  participant fe as the report screen
  participant ts as AnalyticTimeSearch
  participant gs as AnalyticGroupSearch
  participant gm as AnalyticGroupMetric
  fe->>ts: DAILY, MONTHLY or YEARLY, a date range, a filter
  ts-->>fe: one row per day, month or year
  fe->>gs: group by provider or change_type, sort
  gs-->>fe: the sorted group keys
  fe->>gm: those keys
  gm-->>fe: the metric of each
```

### The spec

| | |
| --- | --- |
| a series over time | `AnalyticTimeSearch` — `DAILY`, `MONTHLY`, `YEARLY` — settlement's three |
| grouped | `AnalyticGroupSearch` returns the sorted keys, `AnalyticGroupMetric` the metric of each — by `provider`, by `change_type` |
| ⚠ my reading — the names | settlement's RPC names, inside the financial account service's own proto package |
| who reads it | every member of the team ([seeing-is-team-wide-moving-is-admin-and-up](#seeing-is-team-wide-moving-is-admin-and-up)) |
| still open | which day a row counts in ([Q15](./context_clarify.md#question)) · the daily row's grain and fields ([Q16](./context_clarify.md#question)) · how it is computed ([Q17](./context_clarify.md#question)) · a group by account ([critique 9](./context_clarify.md#critique)) |

## a-row-counts-on-the-day-the-money-moved

> In chat *(owner, 2026-10-01)* — *"for q15 follow recomend"*. [Q15](./context_clarify.md#question) as recommended.

**The verdict.** In the analytics, a log row counts on the day of its **`occurred_at`**, read in **Jakarta time** — the
day the money moved, the day the bank statement lists it.

```mermaid
flowchart LR
  T["a transfer made 30 Sep 23:10 WIB, typed 1 Oct"] --> O["occurred_at — 30 Sep"]
  O --> S["September's report — as the bank's September statement"]
```

### The spec

| | |
| --- | --- |
| the day | `occurred_at` converted to Jakarta time, then its date ([jakarta-is-the-clock](../../technical/packages/excel_readers/context_decision.md#jakarta-is-the-clock)) |
| never | `created_at` — when it was typed |
| a month, a year | the days inside it, by the same rule |

## the-daily-row-is-one-account-one-day

> In chat *(owner, 2026-10-01)* — *"for q16 follow recomend"*. [Q16](./context_clarify.md#question) as recommended.

**The verdict.** The analytics' smallest grain is **one row per account per day**. It carries one sum per
`change_type` and the day's opening and closing balance; every metric is a sum of these rows.

```mermaid
flowchart LR
  R["financial_account_daily_reports — BCA, 30 Sep"] --> M["monthly — its days"]
  R --> P["by provider — its accounts"]
  R --> C["by change_type — its own columns"]
```

### The spec

| | |
| --- | --- |
| the table | `financial_account_daily_reports` — `id`, `day`, `account_id`, `team_id`, `last_updated` |
| unique | `(day, account_id)` |
| its fields | one signed sum per `change_type` — `expense`, `ads_expense`, `adjustment`, `withdrawal`, `restock`, `opening_balance`, `transfer`, `team_payment`, `capital` — plus `open_balance` and `close_balance` |
| ⚠ my spec — indexes | `(team_id, day)` for a team's series · `(account_id, day)` for one account's |
| a team's total | the sum of its accounts' rows — a transfer between two of its own accounts nets to zero |
| `provider` | read from the account when grouping, never copied onto the row |
| no state table | `financial_accounts.balance` is the state already |

## the-daily-row-is-written-with-the-log-row

> In chat *(owner, 2026-10-01)* — *"for q17 follow recomend"*. [Q17](./context_clarify.md#question) as recommended.

**The verdict.** The day's row is written **in the same transaction as the log row** — not computed later from the
service's own event through the broker, as settlement's is.

```mermaid
sequenceDiagram
  participant W as a write — by hand or a listener
  participant DB as one transaction
  W->>DB: insert the log row, move the balance
  W->>DB: upsert its day's row — the change into its change_type column
  W->>DB: shift every later day's open and close balance by the change
  DB-->>W: commit — the report is never behind the balance
```

### The spec

| | |
| --- | --- |
| when | every log row — by hand, from a listener, a reconcile's adjustment, an opening balance |
| the day's row | upserted on `(day, account_id)` — settlement's step 2 |
| a late row | every later day of that account shifted by the change — settlement's step 3, never a recomputation |
| no event table, no lock, no replay | the report cannot fall behind, so there is nothing to replay |
| a repair | a reconcile's `adjustment` — it posts like any row ([adjustment-is-for-reconciling-only](#adjustment-is-for-reconciling-only)) |
| ⚠ my spec — the concurrency audit | two rows on one account at once both shift the same later days — the write takes the account's row lock first, as moving its balance already must |

## account-grouped-joins-the-metrics

> `context.md` §What Metric that existed *(owner, 2026-10-01)* — *"5. Account Grouped"* added *(line 131)*.
> [Critique 9](./context_clarify.md#critique) as recommended.

**The verdict.** The analytics group by **account** as well — a team's two BCA accounts each get their own line, under
the `provider` total that adds them.

```mermaid
flowchart LR
  GS["AnalyticGroupSearch — group by account, sorted"] -->|"account ids"| GM["AnalyticGroupMetric — each account's sums"]
  GM --> A1["BCA Operasional"]
  GM --> A2["BCA Gaji"]
  A1 --> P["provider bca — their total"]
  A2 --> P
```

### The spec

| | |
| --- | --- |
| the metrics | daily, monthly, yearly · grouped by `provider`, by `change_type`, by account |
| by account | the keys are account ids — the shape `AnalyticGroupSearch` was built for: many ids, sorted, then fetched |
| its rows | the daily rows of each account, summed over the range ([the-daily-row-is-one-account-one-day](#the-daily-row-is-one-account-one-day)) |
| ⚠ my spec — archived accounts | included, marked archived — their past still happened |

## the-prototype-and-its-contract-are-accepted

> Chat *(owner, 2026-10-01)* — *"i have review the frontend, make fully implemented"*, after the Storybook prototype —
> **Pages / FinancialAccount / Accounts**, **Account**, **Report** and **Components / Pickers / FinancialAccountSelect** —
> and its contract were put up for design_accept.

**The verdict.** The owner reviewed the prototype and **accepted it**: the `design_accept` gate
([design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)) is passed. The three screens, the picker and the contract they carry
([contract-accepted-with-the-screens](../../development_lifecycle_decision.md#contract-accepted-with-the-screens)) are what `backend_analysis` and the build work from — and *"fully
implemented"* is the build's bar. My proposals inside the prototype are accepted with it, as the clarify said they
would be.

```mermaid
flowchart LR
  P["the prototype — three screens, the picker"] --> G{"design_accept"}
  C["the contract — 14 + 3 RPCs"] --> G
  G -->|"accept, 2026-10-01"| B["backend_analysis"]
  B --> S["financial_account_service — the ledger, the daily rows, the withdrawal listener"]
  S --> T["routed, tested, audited, then the state report"]
```

### The spec — what was accepted

| | |
| --- | --- |
| the accounts page | `/financial-accounts` — the team's money by type and in all · one row per account: name and holder, provider, number, balance, *last checked*, *Operational*, its shops · banners for below zero and for unknown accounts · archived on request · **New Account** · a row menu per state, admin and up |
| an account's page | `/financial-accounts/:id` — balance, *last checked*, the shops that withdraw here and **Point a shop here**, the statement newest first with *by hand · who* or *automatic* |
| the report | `/financial-accounts/report` — open, net change, close and each type's movement · daily, monthly, yearly · ranked by account, provider or type · the team or one account |
| the picker | `FinancialAccountSelect` — active real accounts, no balance, operational only, a single option pre-picked, *ask an admin* when there is none |
| the menu | **Accounts**, for every member of every team |
| the contract | [financial_account.proto](../../../proto/warehouse/financial_account/v1/financial_account.proto) — `FinancialAccountService` (List, ByIds, Overview, LogList, Create, Update, Identify, Archive, Restore, Transfer, Capital, Reconcile, ShopSet, OperationalSet) · `FinancialAccountAnalyticService` (AnalyticTimeSearch, AnalyticGroupSearch, AnalyticGroupMetric) |
| my proposals in it | `group_id` and `counter_account_id` on a log row · `reconciled_at` · a note on a non-zero reconcile, none posted on a zero one · a picked day never in the future · an opening balance even at 0 · a name unique in the team · an unknown account only from the listener, transfer out only · the typed `AnalyticGroupKey` · the team's headline as the sum of its providers · Overview without sort or page · the shops on the account's page · money as `double` |
| the build | the service, its five tables and the daily report written in the log row's transaction · every RPC with a unit test · the **withdrawal listener** on `settlement-log-posted` — its event already exists |
| not in the build | *Paid from* on a restock and an expense, and the team payment's accept — each needs another service's new event first ([one-way-in-per-type](#one-way-in-per-type)): they are the next passes, in the build order |

## another-bank-is-provider-lainnya

> In chat *(owner, 2026-10-06)* — *"akun baru bisa buat akun unknown"*, meaning, when asked, a **provider *Lainnya*
> for a bank outside the list** (a Mandiri, a BRI) — then, told what the backend lacks: *"oke buat dengan warning
> saja"*. Against two of my specs: *a new bank is an append to the list, never free text*
> ([provider-replaces-account-type](#provider-replaces-account-type)) and *an unknown account only from the listener*
> ([the-prototype-and-its-contract-are-accepted](#the-prototype-and-its-contract-are-accepted)) — for the PROVIDER only.

```mermaid
flowchart LR
  N["New Account — a Mandiri account"] --> P["provider Lainnya (unknown)"]
  N --> T["type Rekening bank"]
  P --> A["an ordinary account — reconciled, operational, no warning"]
  T --> A
  U["a withdrawal from a shop with no account"] --> X["type unknown — the listener's, Tentukan Rekening"]
```

### The spec

| | |
| --- | --- |
| who picks it | a person, on New Account and on Tentukan Rekening's *isi data* — Lainnya last in the provider list |
| the type | still picked from bank / wallet / cash — so it is NOT an unknown account: `isUnknown` reads the type, and only the listener makes type `unknown` |
| the bank's name | lives in the account's name — *Mandiri Operasional* — the provider says only *Lainnya* |
| ⚠ one real account, once | the number is unique per provider ([a-real-account-is-recorded-once](#a-real-account-is-recorded-once)) — every bank outside the list shares *Lainnya*, so a Mandiri and a BRI account with the same number would collide. Rare; appending a bank to the list removes it for that bank |
| ⚠ not built | the contract's `FinancialAccountCreateRequest.provider` allows 1–5 and `checkIdentity` refuses `unknown` — the screens offer it with a pending mark and a warning, and saving one is refused. The backend is not changed (owner) |

🔄 *(2026-11-16, re-audit)* **Built, as reshaped** — a bank outside the list became **type** Lainnya ([the-type-decides-the-provider](#the-type-decides-the-provider)), and the server opens it ([lainnya-is-opened-by-the-server](#lainnya-is-opened-by-the-server)): `FinancialAccountCreate` passes `allowOther` to `checkIdentity` (`financial_account_service/financial_account_v1/financial_account_create.go`, `account_rules.go`), which takes type and provider `unknown` as a pair, number optional (`TestFinancialAccountCreate_TypeLainnyaOpensWithoutANumber`); a bank-type account with provider Lainnya stays refused as half a pair (`TestFinancialAccountCreate_RefusesHalfALainnyaPairOrTomorrow`); the *⚠ not built* row above is history.

🔄 *(2026-12-08, owner)* **Its shape is back, on a provider of its own** — a bank outside the list is a bank account again, an ordinary account whose name says the bank, now under provider `other_bank` (a wallet: `other_wallet`), never `unknown`: [bank-and-wallet-offer-other](#bank-and-wallet-offer-other). ⛔ Not built — backlog #306.

✅ *(2026-12-08)* **Built (#306)** — a bank or wallet outside the list now opens as *Bank lain* / *Dompet lain*: [bank-and-wallet-offer-other](#bank-and-wallet-offer-other) carries the built line.

## the-type-decides-the-provider

> In chat *(owner, 2026-10-06)* — *"gini aja, tambah jenis lainnya, penyedianya jelas lainnya, no rekening tidak wajib ·
> bank penyedia hanya yang bank, bca, bni, jago · dompet digital bisa pilih, tapi opsinya masih shopeepay · kas penyedia
> otomatis kas"* — after *Lainnya* had come to mean two things, a type (the listener's account) and a provider (a bank
> outside the list). No API changes (*"kita tidak akan mengubah api apapun"*).

```mermaid
flowchart LR
  T{"type"} -->|"Rekening bank"| B["BCA · BNI · Jago — picked"]
  T -->|"Dompet digital"| W["ShopeePay — picked, the only one for now"]
  T -->|"Kas"| K["Kas — set by itself, no number"]
  T -->|"Lainnya"| L["Lainnya — set by itself, number optional"]
```

### The spec

| | |
| --- | --- |
| the order | the TYPE first; the provider follows from it |
| bank account | provider picked from **BCA · BNI · Jago** · number required |
| digital wallet | provider picked from **ShopeePay** (the only one for now) · number required |
| cash | provider **Kas**, set by the type · no number |
| **Lainnya** | a type a person may now pick, for an account outside the three — provider **Lainnya**, set by the type · number optional |
| a Lainnya account a person opens | no shop's withdrawals land in it, so it carries no *Rekening belum ditentukan* warning — that warning stays on the listener's accounts, which hold a shop |
| what the server allows a Lainnya account | what it allows any `unknown` one: no reconcile, no operational mark, *Tentukan Rekening* to make it a real one |
| ⚠ not built | the contract allows types 1–3 and providers 1–5, and `checkIdentity` refuses `unknown` — creating a Lainnya account is refused. The Storybook demo accepts it; the screens carry the pending mark and a warning |

### What it replaces

- ⚠ [type-and-provider-are-picked-apart](#type-and-provider-are-picked-apart) — on the screens the two are no longer
  apart: the type narrows the provider, and two of them set it. The server still takes any pair.
- ⚠ [another-bank-is-provider-lainnya](#another-bank-is-provider-lainnya) — a bank outside the list is now **type**
  Lainnya, not a bank account with provider Lainnya. Its number-collision caveat moves with it: every Lainnya account
  shares provider *Lainnya*, so the same number at two banks outside the list would collide — a number is optional
  there, which lessens it.

🔄 *(2026-11-16, re-audit)* **Built** — [lainnya-is-opened-by-the-server](#lainnya-is-opened-by-the-server) lifted the no-API-change rule for Lainnya: New Account opens type and provider `unknown` as a pair, number optional, through `checkIdentity`'s `allowOther` (`financial_account_service/financial_account_v1/account_rules.go`, `financial_account_create.go`; `TestFinancialAccountCreate_TypeLainnyaOpensWithoutANumber`, `TestFinancialAccountCreate_ALainnyaIsAllowedWhatAnUnknownIs`), and no pending mark is left on the account screens (`features/financialAccount/`); the *⚠ not built* row above is history.

🔄 *(2026-12-08, owner)* **Each picked list ends with an other provider** — bank → BCA · BNI · Jago · *Bank lain*, digital wallet → ShopeePay · *Dompet lain* ([bank-and-wallet-offer-other](#bank-and-wallet-offer-other)). A bank or wallet outside the list is a bank or wallet account again, not type Lainnya; Kas and Lainnya keep their fixed provider. ⛔ Not built — backlog #306.

✅ *(2026-12-08)* **Built (#306)** — a bank or wallet outside the list now opens as *Bank lain* / *Dompet lain*: [bank-and-wallet-offer-other](#bank-and-wallet-offer-other) carries the built line.

## lainnya-is-opened-by-the-server

> In chat *(owner, 2026-10-14)* — asked of the accounts list's two marked parts, *"can we implemented now ?"*. Lifts
> *"kita tidak akan mengubah api apapun"* from [the-type-decides-the-provider](#the-type-decides-the-provider) for
> type Lainnya, and the same for the archive view (the screens' side:
> [the-archive-and-lainnya-are-served](../../technical/frontend/financial_accounts_decision.md#the-archive-and-lainnya-are-served)).

```mermaid
flowchart LR
  N["New Account — type Lainnya"] --> P{"type and provider both unknown?"}
  P -->|"yes"| O["opened — its opening row posted, number optional"]
  P -->|"half of the pair"| R["refused — InvalidArgument"]
  O --> U["allowed what any unknown account is"]
  I["Tentukan Rekening — fill in as Lainnya"] --> X["refused — it makes an account real"]
```

### The spec

| | |
| --- | --- |
| the pair | type `unknown` with provider `unknown`, or neither — the type sets the provider (⚠ my spec: half a pair is refused, where real types and providers still pair freely, [type-and-provider-are-picked-apart](#type-and-provider-are-picked-apart)) |
| the number | optional · when given, unique per provider across all teams ([a-real-account-is-recorded-once](#a-real-account-is-recorded-once)) — so every Lainnya number shares one provider, the collision [another-bank-is-provider-lainnya](#another-bank-is-provider-lainnya) noted |
| what it may do | what any `unknown` account may: money out of it, never into it; no reconcile; no operational mark; no shop link; Tentukan Rekening to make it real — all rules the listener's accounts already had |
| what it may not be | named on a team payment's *Paid from* / *Received into* — the payment check refuses `unknown` ([a-team-payment-posts-on-accept](#a-team-payment-posts-on-accept)) |
| the archive | the list's `archived_only` and the overview's `archived` — the archived alone, counted by the server |

**What it replaces** — the *⚠ not built* rows of [another-bank-is-provider-lainnya](#another-bank-is-provider-lainnya) and
[the-type-decides-the-provider](#the-type-decides-the-provider), and the *still open* cell of both in the table above.

✅ **Built 2026-10-15** (verified in code 2026-11-05) — `FINANCIAL_ACCOUNT_TYPE_UNKNOWN` / `FINANCIAL_ACCOUNT_PROVIDER_UNKNOWN` opened by a person through `checkIdentity`'s `allowOther` (`financial_account_v1/account_rules.go`, `financial_account_create_test.go`), and the list's `archived_only`.

---

## a-correction-follows-the-expenses-account

> In chat *(owner, 2026-11-04)* — *"A"*, as recommended, to: when an expense is corrected, which account does the correction use?

**The verdict.** An adjustment or a cancel of an expense posts to the account the ORIGINAL expense named in *Paid from*. A correction is a change to that payment, so it never names an account of its own.

| | |
| --- | --- |
| an adjustment up or down | the original's account, by the signed difference |
| a cancel | the original's account gets the net back |
| an expense made before *Paid from* existed | has no account, so its corrections post nothing — as [an-expense-must-name-the-account-that-paid](#an-expense-must-name-the-account-that-paid) leaves the past to the opening balances |
| the form | the Adjust dialog shows the account read-only, never a picker |

Also confirmed the same day: *"When create expense it need financial account"* — [an-expense-must-name-the-account-that-paid](#an-expense-must-name-the-account-that-paid) stands as decided.

---

## an-expense-names-a-shop-only-for-ads

> In chat *(owner, 2026-11-04)* — *"And shop is just use for ads expense now"*, then, asked whether an ads expense must name one: *"Need shop id"*.
> **It reverses** the earlier rule *"a shop is optional on every kind"* (owner, 2026-07-21), which was never given a decision entry — it lives only in the comment on `expense.proto` `ExpenseCreateRequest.shop_id`.

**The verdict.** Only an `ADS` expense names a shop, and it **must**. `PAYROLL`, `OPERATIONAL` and `OTHER` name no shop.

| | |
| --- | --- |
| `ADS` | shop **required** — the form cannot be sent without it; the server refuses `shop_id = 0` |
| `PAYROLL` · `OPERATIONAL` · `OTHER` | no shop — the form hides the field; the server refuses a shop |
| an expense made before this | keeps the shop it has and shows it; nothing is rewritten |
| an adjustment | copies the expense's shop, as built |
| the list's shop filter | stays — it now narrows the ads |
| what is given up | splitting wages or a subscription between two shops (the 2026-07-21 reason) |

⛔ **Not built.** The Storybook prototype of *Paid from* shows it (2026-11-04); the server still takes an optional shop on every kind. The backend step changes `ExpenseCreate`'s validation and the `expense.proto` comment.

✅ **Built 2026-11-04** (verified in code 2026-11-05) — `ExpenseCreate`'s `shopRule` (`expense_service/expense_v1/expense_create.go`): ADS needs a shop, every other kind names none (InvalidArgument).

🔄 *(2026-11-30, owner in revamp_dev's desktop chat: *"shop in selling expense should optional"*)* **The shop on a selling team's expense is optional.** *Iklan Marketplace* keeps its shop field, but the form can be sent without one and the server takes `shop_id = 0` on it; a shop it names must still be the team's own. ⚠ My reading: only the type that shows a shop today changes — every other type still names none (the other reading, every type may name a shop, is the 2026-07-21 rule this entry reversed; say so if that is what was meant). An ads expense with no shop reads *Tanpa toko* where expenses are shown or grouped by shop (the list, the Ads expense metric's by-shop view). ⛔ Not built — backlog #173.

✅ **Built 2026-11-30** (backlog #173) — `shopRule` (`expense_service/expense_v1/expense_create.go`) takes Iklan marketplace with `shop_id = 0`; a shop it names is still asked of the shop service (another team's or an unknown one is NotFound), and every other type still refuses a shop (`errAdsNeedsAShop` is gone; the `expense.proto` comments say *optional*). The record dialog keeps the shop field on Iklan marketplace, optional — *Toko (opsional)*, its placeholder, never in the missing list — and sends shop 0 when none is picked; the Biaya list reads *Tanpa toko* under an Iklan marketplace row naming none (`expense-shop-<id>`, `data-shop-id="0"`). Tests `expense_create_test.go`, `expense_types_test.go`, `expense_create_shop_test.go`; stories `RecordExpenseDialog` (*Ads Without A Shop Sends Shop 0*), `RecordTypes`, `ExpenseTypes` (*Ads · no shop*). ⚠ Not built: the Ads expense metric's by-shop *Tanpa toko* row — Analytic's key list refuses id 0 (`analytic_base` `IDList`, `gt: 0`), so an ads expense with no shop stays out of the by-shop rows and that view's headline alike (they still agree); put to the owner by revamp_dev.

🔄 *(2026-11-30, owner *"A"*, as recommended)* The Ads expense metric's by-shop view gets its *Tanpa toko* row too: the Analytic contract takes key 0 (`analytic_base` `IDList.ids` loses `gt: 0`), expense's search keeps the ads with no shop as a row of their own — counted in the headline — and the screen labels key 0 *Tanpa toko* ([the-headline-is-the-sum-of-its-rows](../analytic/rpc_provide_decision.md#the-headline-is-the-sum-of-its-rows)). ⛔ Not built — backlog #178.

✅ **Built 2026-11-30** (#178) — the Ads expense metric by shop draws the no-shop ads as one row keyed 0, *Tanpa toko* / *No shop* (`expense_v1/metric_search.go` `zeroIsARow`, `pages/analytic/format.ts` `keyLabel`), counted in the headline; details under [the-headline-is-the-sum-of-its-rows](../analytic/rpc_provide_decision.md#the-headline-is-the-sum-of-its-rows).

---

## the-paid-from-prototype-is-accepted

> In chat *(owner, 2026-11-04)* — *"I accept it"*, replying to the seven Storybook screenshots of *Paid from* (record with the picker open, no operational account, the list on desktop and phone, adjust with the account read-only, adjust of an old expense, the cancel confirm).

**The verdict.** The Storybook prototype is the design to build — [an-expense-must-name-the-account-that-paid](#an-expense-must-name-the-account-that-paid), [a-correction-follows-the-expenses-account](#a-correction-follows-the-expenses-account) and [an-expense-names-a-shop-only-for-ads](#an-expense-names-a-shop-only-for-ads) as drawn: *Paid from* required among the team's operational accounts (pre-picked when there is one); no operational account blocks the form with a link to Financial Accounts; the list names the account (*No account* on an old row) with the shop under the kind; Adjust shows the original's account read-only; Cancel names the account the money goes back to.

**The backend step.** `expense_service` stores the account and refuses one that is not the team's active operational account; enforces the ads-shop rule; publishes an event when an expense is recorded and when it is adjusted or cancelled; `financial_account_service` posts it — `ads_expense` for `ADS`, `expense` for the rest — and an old expense with no account posts nothing. Then the `pages/expenses/pending.ts` marks go.

**What it does NOT settle.** Whether the phone layout of the Expenses list (built earlier the same day) is accepted on its own — asked separately.

🔄 *(2026-11-04)* **Settled in chat** — yes: [the-expenses-phone-layout-is-accepted](#the-expenses-phone-layout-is-accepted).

⛔ Not built — the prototype only; the server ignores the account today.

✅ **Built 2026-11-04** (verified in code 2026-11-05) — `ExpenseCreateRequest.finance_account_id` required, checked against the team's active operational accounts (`cmd/app_development/expense_accounts.go`), and posted by `financial_account_v1/expense_payment_listener.go`.

---

## the-expenses-phone-layout-is-accepted

> In chat *(owner, 2026-11-04)* — *"Yes"*, asked whether *"I accept it"* also covers the Expenses phone layout shown earlier the same day (screenshots `phone-this-month`, `phone-row-actions-open`, `phone-empty-month`).

**The verdict.** On a phone the Expenses page is its own layout: a one-row header (title, shop, a **+** icon for *Record Expense*), a compact totals card (the month's total, then the kinds three to a row), the month and kind filters side by side, and each expense as a block — kind and badge, the amount on one line, *now Rp …* under a corrected amount, the short WIB date with the paying account, the note (two lines at most), and a ⋯ menu holding *Adjust* and *Cancel*. Correction rows are muted and carry no menu. The desktop table is unchanged.

✅ **Built 2026-11-04** — `pages/expenses/index.tsx` (the `useIsMobile` shell), stories `Phone`, `PhoneRowActions`, `PhoneEmptyMonth`, `TheListNamesThePayingAccountOnAPhone`.

🔄 *(2026-12-15)* **The compact totals card and the side-by-side month and kind go** — the phone takes the order list's strip and the filter sheet, over a date range: [the-expenses-list-takes-the-list-shape](../../technical/frontend/financial_accounts_decision.md#the-expenses-list-takes-the-list-shape) (owner A). The one-row header with its **+** and each expense as a block stay.

---

## an-expense-posts-on-its-own-day

> In chat *(owner, 2026-11-04)* — *"A"*, as recommended, to: on which day does an expense's account row count? (payroll typed on 5 Dec for November)

**The verdict.** An expense's row in the paying account counts on the **expense's own date** — the day the person says the cost belongs to — and every adjustment or cancel of it counts on that same date. Payroll typed on 5 Dec for November lands on 30 Nov in the account's daily report.

| | |
| --- | --- |
| the expense | its `occurred_at` day |
| an adjustment · a cancel | the expense's day, so a cancel nets that day to 0 |
| what is given up | the account's day can differ from the bank statement's (the 5th) — a reconcile reads the expense's date |
| what it amends | an exception for expenses to [the-log-keeps-the-day-the-money-moved](#the-log-keeps-the-day-the-money-moved)'s *"its event's own time"* |
| not chosen | the day it was typed; a separate *paid on* date on the form (reopen if reconciles show gaps) |

✅ **Built 2026-11-04** — as built by the *Paid from* backend step: `financial_account_v1/expense_payment_listener.go` posts on the event's expense day.

---

## a-transfers-shipping-posts-as-an-expense

> In chat *(owner, 2026-11-04)* — *"B"*, **against my recommendation** (*A — post it as `restock`*), to: which change type does a warehouse transfer's shipping cost post as in the paying account?

**The verdict.** A warehouse transfer's `shipment_cost` leaves the account that paid it as an **`expense`** row — *"Warehouse transfer #603 shipping"* — heard from inventory's warehouse-transfer events: created posts it, an update posts the difference (or moves it between accounts), a cancel with the money returned refunds it, as a restock's payment does.

| | |
| --- | --- |
| the type | `expense` |
| the source | the warehouse-transfer created · updated · cancelled events, keyed by the transfer and its cost revision |
| what it amends | [one-way-in-per-type](#one-way-in-per-type): `expense` now has two ways in — expense_service's events and the transfer's shipping |
| what is given up | the account's *Expense* figure no longer equals the Expenses screen's total: it also holds transfer trips |

**What it does NOT settle.** Whether a transfer's shipping should also appear on the Expenses screen (as its own expense record) so the two figures match again — asked next.

🔄 *(2026-11-04)* **Settled in chat** — *"A"*, as recommended: **no**. The account posts it straight from the transfer's events; the Expenses screen lists only what a person typed. The account's *Expense* figure may exceed the Expenses screen's total by the transfers' shipping, and each such row names its transfer.

⛔ Not built — nothing posts a transfer's shipping today; the backend is the restock listener's shape.

✅ **Built 2026-11-04.** `financial_account_v1/transfer_shipping_listener.go` (`TransferShippingHandler`) on the warehouse-transfer created · updated · cancelled subscriptions — `expense` rows *"Warehouse transfer #N shipping"*, the difference per cost revision, account moves, the refund on cancel; shares `postPaymentLegs` with the restock listener. Tests `transfer_shipping_listener_test.go`, race `transfer_shipping_race_test.go`, perf 7 statements ≈2.3 ms.

---

## expense-types-sit-under-groups

> Owner (Heri), in chat (2026-11-20): *"A"*, as recommended, after asking for the pictures (*"Where the image after"*; mock-ups drawn over today's screens: `D:/hermes/profiles/revamp_dev/accepts/q_expense_types/03–06`) — to: *"Your checklist adds about 16 new kinds of cost (electricity, internet, team meals, tools, equipment, content/endorsement, bank fee, basic salary, bonus, contributions, …). Today there are only 4 kinds: Iklan, Gaji, Operasional, Lainnya. **A** groups — today's 4 kinds become groups, each new type sits under one; the totals and the filter show each group with its types inside; expenses already recorded keep their group, so none gets a guessed type; **B** one flat list, totals per type; **C** flat when you record, grouped only in the totals and the filter."* It settles the ❓ Open of his acceptance checklist ([financial_account/expense.md](../../acceptances/financial_account/expense.md), 2026-11-18: *groups or one flat list*).

**The verdict.** An expense has a **type**, and every type sits under one **group**. Today's kinds are the groups — **Iklan**, **Gaji**, **Operasional**, **Lainnya** (Stok hilang/rusak stays the automatic one, never typed by hand — [restock-is-never-typed-by-hand](#restock-is-never-typed-by-hand)). The record dialog's picker lists the types under their group's heading; the month's totals show each group's total with its types' totals under it; the filter takes a group or one type. An expense recorded before the types keeps its group and no type — no guessed backfill.

*(Not asked — the mock's example, settled at the prototype:)* which type sits under which group — the mock put content/endorse under Iklan; basic salary, bonus, contributions under Gaji; electricity, internet, kitchen, tools, equipment, bank fee, the uncovered-transaction adjustment under Operasional; outside debt and other money in/out under Lainnya. Where *prive* and *setoran modal* sit is the next question.

⚠ Not built — a Storybook prototype first (backlog *Expense types*).

✅ **Built 2026-11-20 (P1)** — `expense.proto` `ExpenseType` (18 types, appended) + `ExpenseRecord.type` / `ExpenseCreateRequest.type` / `ExpenseListFilter.type` / `ExpenseTotals` (`by_type`, `spending`, `money_in`, `capital`, `by_kind_untyped`); the fixed table `expense_service/expense_v1/expense_types.go` (group, direction, capital, names-a-shop); kind written from the type; migration `expense_service` 00007 (`type` column, no backfill — old rows *Tanpa jenis*). Screen: the grouped picker, *Grup › Jenis* rows, the group-or-type filter (`?kind=` + `?type=`), the month card — `pages/expenses/components/ExpenseTypeParts.tsx`, `features/expense/expenseTypes.ts`. Tests `expense_v1/expense_types_test.go`; stories `pages/expenses/stories/ExpenseTypes`, `RecordTypes`.

🔄 *(2026-11-30, owner *"A"*)* Five more types and *Listrik · air*: [five-types-for-a-warehouses-costs](#five-types-for-a-warehouses-costs).

---

## prive-and-deposit-on-pengeluaran-are-the-accounts-capital

> Owner (Heri), in chat (2026-11-20): *"A"*, as recommended (mock-ups `D:/hermes/profiles/revamp_dev/accepts/q_expense_types/07–09`) — to: *"Your checklist lets the owner record prive (taking money out) and setoran modal (putting money in) on Pengeluaran. Today that is done only on the account page with Setor / Tarik Modal, and the account history marks it Modal. Should both be the same record? **A** one record that both pages show — a prive typed on Pengeluaran is the same Modal record as Tarik Modal on the account page, and a Tarik Modal done on the account page shows on Pengeluaran too; the account history still keeps your own money apart from earnings; **B** separate records — a prive on Pengeluaran is an ordinary expense and Tarik Modal stays apart, so the same money can be typed twice; **C** owner's money stays on the account page only, and Prive and Setoran modal are dropped from Pengeluaran."* His acceptance checklist: [financial_account/expense.md](../../acceptances/financial_account/expense.md) givens 18 (*prive · owner takes capital*) and 19 (*deposit · owner adds capital*).

**The verdict.** One act, one record, two doors. *Prive* and *Setoran modal* typed on Pengeluaran write the account's **capital** row ([capital-joins-the-types](#capital-joins-the-types)) — exactly what Tarik / Setor Modal on the account page writes — and a Setor / Tarik Modal made on a selling team's account shows on Pengeluaran too. The account history still says *capital*, so given money stays apart from earned money, and a capital row never counts as an expense in the profit. Warehouse teams keep the account action as today (Pengeluaran is the selling team's).

⚠ Not built — with the expense types' Storybook prototype first (backlog #99).

✅ **Built 2026-11-20 (P1 — the Biaya door)** — Prive / Setoran modal typed on Biaya post the account's `capital` row (out −, in +; corrections the same type, the other way) from `financial_account_v1/expense_payment_listener.go`, on any of the team's active accounts (`paying_accounts.go`); `FinancialAccountLog.expense_id` (migration `financial_account_service` 00004) gives the history's *dari Biaya #N* (`financial-account-detail/components/ViaExpenses.tsx`). Never in Biaya's spending or the metric's group fields. The second door (the account page's Setor / Tarik Modal calling ExpenseCreate, its *Dicatat di halaman akun* mark, the CapitalDialog line, the one-time import) is P2 — still the prototype (`CapitalFromExpenses.stories.tsx`).

✅ **Built 2026-11-20 (P2 — the account-page door)** — a SELLING team's Setor / Tarik Modal on the account page is the one record on Biaya: `FinancialAccountCapital` still posts its by-hand `capital` row at once (*manual · who*, roles unchanged), then publishes `FinancialAccountCapitalRecorded` (event 700, `financial_account_v1/capital_recorded.go`); expense_service's listener (`expense_v1/capital_from_account.go`, subscription `expense-financial-account-capital-recorded`) records a selling team's as Setoran modal (in) / Prive (out), origin `ACCOUNT_PAGE` (*Dicatat di halaman akun*), linked to the account row (`expense_records.account_log_id`, unique — once per row, idempotent on replay), and publishes nothing back, so one capital row per act; a warehouse team's is dropped (stays off Biaya). Adjust / Batalkan of such a row are Biaya's ordinary corrections. The Setor / Tarik Modal dialog's line on a selling team's account (`capital-on-expenses-hint`). Migration `expense_service` 00008. Tests `expense_v1/capital_from_account_test.go`, `financial_account_v1/capital_recorded_test.go`, `cmd/app_development/capital_doors_test.go`, race `capital_from_account_race_test.go`, `capital_recorded_race_test.go`; stories `financial-account-detail/stories/Actions` (*Setor Modal shows on Biaya*), `expenses/stories/ExpenseTypes` (*From the account page*). The prototype (`CapitalFromExpenses.stories.tsx`, `expenseTypesPrototype.tsx`) is deleted.

---

## money-in-on-biaya-is-its-own-change-type

> Owner (Heri), in chat (2026-11-20): *"A"*, as recommended — the first question of the #99 expense types prototype's accept (pictures `D:/hermes/profiles/revamp_dev/accepts/accept99/`, README there): *"Money coming in that is typed on Biaya, like Piutang luar diterima or Uang masuk lain. What should the account's history call that row? **A** a new kind, Uang masuk — the account's expense rows stay spending only; **B** an expense row with a plus sign — it reads like a refund."* His acceptance checklist: [financial_account/expense.md](../../acceptances/financial_account/expense.md) givens 21 (*other · money in*) and 22 (*outside receivable received*).

**The verdict.** Money in typed on Biaya posts a row of a **new change type**, *Uang masuk* (`money_in`), on the operational account it enters — never a plus-sign `expense`. The account's `expense` / `ads_expense` rows stay spending only, and the type list of [context.md](./context.md) §What is `change_type` gains `money_in` beside `capital`.

⚠ Not built (backlog #99).

✅ **Built 2026-11-20 (P1)** — `CHANGE_TYPE_MONEY_IN` / `money_in` (the `financial_account_logs_type_known` CHECK, the daily report's `money_in` column, `AccountChangeMetric.money_in`, the report CSV's *Uang masuk*; migration `financial_account_service` 00004); Piutang luar diterima and Uang masuk lain post it INTO the operational account; *Uang masuk* in the account history and the report columns. Tests `financial_account_v1/expense_types_listener_test.go`, race `expense_types_race_test.go`.

🔄 *(2026-12-04)* **Amended by [any-active-account-pays](#any-active-account-pays)**: the operational mark is dropped — read *one of the team's operational accounts* here as *one of the team's active accounts* (never archived, never `unknown`).

---

## the-expense-types-prototype-is-accepted

> Owner (Heri), in chat (2026-11-20): *"A"*, as recommended — the second and last question of the #99 prototype's accept (pictures `D:/hermes/profiles/revamp_dev/accepts/accept99/` 01–17, README there): *"Approve the expense types design as drawn? **A** approve as drawn; **B** approve, but move some types to another group; **C** change something first."* The message listed what *as drawn* means (the table below). The first question: [money-in-on-biaya-is-its-own-change-type](#money-in-on-biaya-is-its-own-change-type).

**The verdict.** The expense types design ([expense-types-sit-under-groups](#expense-types-sit-under-groups), [prive-and-deposit-on-pengeluaran-are-the-accounts-capital](#prive-and-deposit-on-pengeluaran-are-the-accounts-capital)) is accepted as drawn: Biaya's month card with **Biaya · Uang masuk · Modal · Total bulan ini** and the four groups with their types (folding on a phone); the record dialog's grouped picker with the direction badge and line, and the account label *Dibayar dari* / *Diambil dari* / *Masuk ke*; the filter by group or one type; the account history's **Modal** row marked *dari Biaya #N*, and the Setor / Tarik Modal dialog's line that it shows on Biaya. The adjustment type of [expense.md](../../acceptances/financial_account/expense.md) given 6 is named *Selisih · transaksi tak tercatat* (en *Discrepancy · unrecorded transaction*); *Penyesuaian* stays the correction rows' and the reconcile's word.

*(As drawn — listed to the owner in the accept message:)*

| | |
| --- | --- |
| the groups | **Iklan**: Iklan marketplace, Konten · endorse · **Gaji**: Gaji pokok, Bonus, Iuran (BPJS) · **Operasional**: Listrik, Internet, Dapur, Alat, Perlengkapan, Biaya bank, Selisih · **Lainnya**: Utang luar dibayar, Piutang luar diterima, Prive, Setoran modal, Uang keluar lain, Uang masuk lain |
| a shop | only *Iklan marketplace* names a shop; the whole Iklan group posts as `ads_expense` |
| Biaya (spending) | every money-out type except Prive — an outside debt paid counts as spending |
| Total bulan ini | moves as the checklist's givens 17–22: prive raises it, setoran and money in lower it |
| accounts | Prive and Setoran on any of the team's active accounts; every other type on an operational account; money in goes into an operational account |
| corrections | every typed row, Modal ones too, keeps Adjust and Batalkan (a signed row of the same type) |
| old rows | a selling team's old Setor / Tarik Modal are brought into Biaya once (exact type, linked so nothing posts twice); old expenses stay without a type (*Tanpa jenis*) |
| the filter | one group or one type, kept in the page link (`?kind=`, `?type=`) |
| phone | the groups fold; a tap opens one |

Wording: the README's table (en / id) — the prototype's.

⚠ Not built — go-live is backlog #99.

✅ **Built 2026-11-20 (P1)** — as drawn, on Biaya: the table's groups, shop rule, spending, month total (givens 17–22), accounts, corrections, old rows *Tanpa jenis*, filter, phone fold; `ExpensesMetric` gains `money_in`, `capital_out`, `capital_in` (the group fields and `total` stay spending only; `metric_fold.go`'s flow key, migration 00007). Not yet: the old capital rows' one-time import and the account page's second door (P2).

✅ **Built 2026-11-20 (P2)** — the rest of *as drawn*: old rows — a selling team's Setor / Tarik Modal made before the build are brought into Biaya once by `san expense import-capital` (also a `dev setup` step; `--dry-run`): exact type (in → Setoran modal, out → Prive), the account row's amount, day, note, who and account, linked to it so nothing posts twice (run twice → once; a warehouse team's rows untouched; `tools/san/expense_test.go`). The second door's marks: *Dicatat di halaman akun* on Biaya, *manual · who* kept on the account, the dialog's line on a selling team's account only.

🔄 *(2026-12-15)* **Biaya's month card becomes the list's card strip, over a date range** — [the-expenses-list-takes-the-list-shape](../../technical/frontend/financial_accounts_decision.md#the-expenses-list-takes-the-list-shape) (owner A). The figures (Biaya · Uang masuk · Modal · the total, each group) stay; the box, and its being one month, go.

---

## a-warehouse-records-its-expenses

> Owner (Heri), in revamp_dev's desktop chat (2026-11-30): *"and warehouse should have expense menu too"* — said with *"shop in selling expense should optional"* ([an-expense-names-a-shop-only-for-ads](#an-expense-names-a-shop-only-for-ads) 🔄). Until now the Expenses screen (*Biaya*) was a selling team's alone (`layouts/nav.ts` `accountsFor`): a warehouse's expenses were only the automatic ones — the stock it writes off and a transfer's shipping ([a-transfers-shipping-posts-as-an-expense](#a-transfers-shipping-posts-as-an-expense)) — which its daily Statement already subtracts.

**The verdict.** A **warehouse team records its expenses too**: *Biaya* is in its accounts menu, the same screen as a selling team's — record, adjust, cancel, the month's totals, the list and its filters, paid from one of the team's operational accounts.

| | |
| --- | --- |
| who | ⚠ my spec — the team's managers (owner, admin), as on a selling team (`isTeamManager`; the server's expense RPCs are scoped to managers already) |
| the types | ⚠ my spec — **Gaji**, **Operasional** and **Lainnya**; not **Iklan** (a warehouse sells nothing and has no shops), and not *Prive* / *Setoran modal* (a warehouse's Setor / Tarik Modal stays on its account page — [capital-joins-the-types](#capital-joins-the-types) brings only a selling team's onto Biaya) |
| the automatic rows | the stock it writes off and a transfer's shipping show in its list as they post today — nothing new is written for them |
| where else it shows | its daily Statement (income − expenses) and the Expenses metric, under *Warehouse* — both read every expense already |
| not changed | a selling team's Biaya |

⛔ Not built — backlog #174.

🔄 *(2026-11-30, owner *"A"*)* Its types gain the five of [five-types-for-a-warehouses-costs](#five-types-for-a-warehouses-costs) — rent, packing, transport, repairs (Operasional), day wages and overtime (Gaji) — shared with a selling team.

✅ **Built 2026-11-30** (backlog #174) — *Biaya* sits in a warehouse's accounts menu for its owner and admin, where a selling team has it (`layouts/nav.ts` `accountsFor`, after the account report); `ExpenseCreate`, `ExpenseList` and `ExpenseAdjust` admit `ROLE_WAREHOUSE_OWNER` / `ROLE_WAREHOUSE_ADMIN` (staff refused, as a selling CS); `ExpenseCreate` refuses an Iklan type, Prive and Setoran modal from a warehouse team — InvalidArgument naming why, asked first (`warehouseRule`, the team's side from `TeamSides`); the record dialog's picker offers Gaji, Operasional and Lainnya without the capital pair (`recordableTypes`), so no shop field; adjust, cancel, the month card, the list, its filter and the phone layout as a selling team's. Its stock-loss rows list as inventory posts them, with no Adjust / Cancel (⚠ my reading — a write-off is the stock's, never typed here); a transfer's shipping stays on the account only (it is no Biaya record). The Statement and the Expenses metric read the by-hand rows with no code change (ExpenseDaily sums every row of the team; the fold puts them under Warehouse). Tests `expense_create_warehouse_test.go` (the real access interceptor included), `expense_types_test.go`; `layouts/nav.test.ts`; stories `pages/expenses/stories/Warehouse.stories.tsx`. The 🔄's five types are not in it (backlog #175): added to the shared table under Gaji / Operasional, they reach a warehouse's picker through `recordableTypes` with no change there.

🔄 *(2026-12-04)* **Amended by [any-active-account-pays](#any-active-account-pays)**: the operational mark is dropped — read *one of the team's operational accounts* here as *one of the team's active accounts* (never archived, never `unknown`).

---

## five-types-for-a-warehouses-costs

> Owner (Heri), in revamp_dev's desktop chat (2026-11-30): *"any recomendation for expense type for warehouse ?"*, then **"A"**, as recommended, to: A add five types to the ONE shared list (a selling team may use them too) and relabel *Listrik* as *Listrik · air*; B the same five for warehouses only, hidden from a selling team — two lists to keep; C no new types, a warehouse makes do with *Perlengkapan* and *Uang keluar lain*.

**The verdict.** Five types join the one list of [expense-types-sit-under-groups](#expense-types-sit-under-groups), for every team — the costs a warehouse runs on that had no type:

| group | new type | covers |
| --- | --- | --- |
| Operasional | **Sewa tempat** | the building's rent |
| Operasional | **Bahan packing** | boxes, tape, bubble wrap, plastic, thermal labels |
| Operasional | **Transport · bensin · parkir** | runs to the courier or post office, fuel, parking |
| Operasional | **Perbaikan · perawatan** | repairs to racks, trolleys, printers and scanners, the building |
| Gaji | **Upah harian · lembur** | day labourers, overtime at peaks |

| | |
| --- | --- |
| *Listrik* | relabelled **Listrik · air** — the same type, so water has a home; no row changes |
| a warehouse's picker | Gaji, Operasional and Lainnya with the new types ([a-warehouse-records-its-expenses](#a-warehouse-records-its-expenses)) |
| a selling team's picker | the new types too |
| expenses already recorded | keep their type; nothing is re-typed |

⛔ Not built — backlog #175.

✅ **Built 2026-11-30** (backlog #175) — `expense.proto` `ExpenseType` gains, appended (none renumbered), `EXPENSE_TYPE_RENT` (19, *Sewa tempat*), `PACKING_MATERIAL` (20, *Bahan packing*), `TRANSPORT` (21, *Transport · bensin · parkir*), `REPAIRS` (22, *Perbaikan · perawatan*) under Operasional and `DAILY_WAGES` (23, *Upah harian · lembur*) under Gaji — money out, no shop, not capital, posted to the account as `expense` (`expense_v1/expense_types.go`'s table; no migration: `expense_records.type` and the report's `type` hold any number). They are in the one list: a selling team's picker and a warehouse's (`recordableTypes` lets them through; `warehouseRule` refuses only Iklan and the capital pair). The picker places them under their groups, the older types keeping their order: Gaji — Gaji pokok, **Upah harian · lembur**, Bonus, Iuran (BPJS); Operasional — **Sewa tempat**, Listrik · air, Internet, Dapur, Alat, Perlengkapan, **Bahan packing**, **Transport · bensin · parkir**, **Perbaikan · perawatan**, Biaya bank, Selisih (`features/expense/expenseTypes.ts`); en *Rent*, *Packing material*, *Transport · fuel · parking*, *Repairs · maintenance*, *Daily wages · overtime*. *Listrik* reads **Listrik · air** (en *Electricity · water*) — the label only. Everything that lists the types takes them from that one table: the month card's lines, the group-or-type filter, the rows' *Grup › Jenis*, Analytic's Expenses — five fields appended (`ExpensesMetric` 27–31: `rent`, `packing_material`, `transport`, `repairs`, `daily_wages`), shown under their groups in Biaya's order, so it offers 28 figures where [the-expense-metric-shows-each-type-not-the-three-summaries](../analytic/rpc_provide_decision.md#the-expense-metric-shows-each-type-not-the-three-summaries) counted 23. With it, a warehouse's Biaya no longer draws what it can never use: its month card has no Iklan group and no *Modal* at Rp 0, and its filter no Iklan group, Prive or Setoran modal — the same `recordableTypes` the record dialog reads (`ExpenseTypeParts.tsx`; either still draws if it carries a figure, so the groups add up to the total); a selling team's is unchanged. Tests `expense_v1/expense_types_warehouse_costs_test.go`, `expense_types_test.go`, `metric_types_test.go`, `expense_create_warehouse_test.go`, `financial_account_v1/expense_types_listener_test.go`; stories `pages/expenses/stories/Warehouse`, `RecordTypes`, `ExpenseTypes`, `pages/analytic/expense`.

---

## the-root-team-manages-its-own-and-every-teams-money

> Owner (Heri), in revamp_dev's desktop chat (2026-11-30): *"Account and Expense also can manage in root team"*, then, asked what it means — A the root team holds its own accounts and expenses, head office's money (recommended); B from inside the root team, Accounts and Biaya get a team picker to manage any selling or warehouse team's money without switching (what the switcher's *All teams* already reaches — [the-switcher-offers-every-team](../user/context_decision.md#the-switcher-offers-every-team)); C both — *"B"*, then *"oh C seems good"*: **C**, against my recommendation.

**The verdict.** The **root team** gets *Akun* (the accounts list and the account report) and *Biaya* in its menu, and they do two things:

| | |
| --- | --- |
| its own money | the root team holds accounts and records expenses as a team — head office's bank accounts and costs; the same screens as a warehouse's ([a-warehouse-records-its-expenses](#a-warehouse-records-its-expenses)) |
| every team's money | a **team picker** on those screens: *Root team* (its own, the default) or any selling or warehouse team, searched like the switcher's *All teams*; the screen then reads and writes that team's accounts and expenses exactly as inside it — what Root records there is an override, stamped and badged *by Root team* ([an-override-is-stamped-in-every-service](../user/context_decision.md#an-override-is-stamped-in-every-service)) |
| who | ⚠ my spec — Root and the Administrator ([seeing-is-team-wide-moving-is-admin-and-up](#seeing-is-team-wide-moving-is-admin-and-up): *the root team, over every team*); the admin team (`TEAM_TYPE_ADMIN`) is not named and is left as it is |
| the root team's expense types | ⚠ my spec — a warehouse's: Gaji, Operasional, Lainnya with [five-types-for-a-warehouses-costs](#five-types-for-a-warehouses-costs); no Iklan (head office has no shops), no *Prive* / *Setoran modal* (its capital stays on its account page) |
| a picked team's types and shops | that team's — a selling team's full list and its shops, a warehouse's list |
| not changed | switching into a team through *All teams* still works as today |

⛔ Not built — backlog #176 (the root team's own accounts and Biaya) and #177 (the team picker).

✅ **Built 2026-11-30 (#176 — its own money)** — the table's first row; the team picker (#177) is not in it. *Akun Keuangan* ▸ *Daftar Akun* · *Laporan Akun* · *Biaya* sits in the root team's Finance section for Root and the Administrator (`layouts/nav.ts` `rootTeamHoldsMoney`, `accountsFor`); no *Kewajiban* there — its RPCs admit Root, but no liability names the root team as a party, so its own list would always be empty; the admin team's menu and the root team's phone bar are unchanged. No proto change: every financial_account and expense request policy already names `ROLE_ROOT` and `ROLE_ADMINISTRATOR` (and the access interceptor admits the root team's two roles before any policy), and the account service asks no team type — the root team opens, lists, reads, reports, archives / restores, marks operational, transfers, records capital and reconciles its own accounts, and records, lists, adjusts and cancels its own expenses. Root in its OWN team holds its role there, so nothing it writes is an override (`is_override` false; the same person in a team it holds no role in still is — [an-override-is-stamped-in-every-service](../user/context_decision.md#an-override-is-stamped-in-every-service)). Its types are a warehouse's: #174's rule is now *Iklan and the capital pair are a selling team's alone* (`expense_create.go` `sellingTypesRule`) — a warehouse keeps its words, the root team is refused InvalidArgument *only a selling team records an ads expense — this team sells nothing and has no shops* / *only a selling team records Prive and Setoran modal on Biaya — this team's Setor / Tarik Modal stays on its account page*; `recordableTypes(teamType)` gives it a warehouse's picker, month card and filter. It has no shops (no withdrawals, no shop filter or links) and no Statement; its Setor / Tarik Modal stays on its account page (the capital door drops a team that does not sell). ⚠ Not decided: in Analytic's Expenses a root-team expense folds on neither side (seller 0, warehouse 0) — counted in the summary and time views, in no Seller or Warehouse row — [the-warehouse-is-its-own-group](../analytic/rpc_provide_decision.md#the-warehouse-is-its-own-group) names no group for it (asked as A/B/C). Tests `expense_v1/expense_create_root_team_test.go`, `financial_account_v1/root_team_accounts_test.go` (the real access interceptor); `layouts/nav.test.ts`; stories `pages/expenses/stories/RootTeam.stories.tsx`.

✅ **Built 2026-12-01 (#177 — every team's money)** — the table's second row, in #179's accepted look ([the-root-team-products-prototype-is-accepted](../product/context_decision.md#the-root-team-products-prototype-is-accepted)). On the root team, for Root and the System Administrator, *Daftar Akun*, an account's page, *Laporan Akun* and *Biaya* sit under ONE scope (`router.tsx`: #179's `features/team/RootTeamScope.tsx` as a layout route over the four, with `features/financialAccount/rootTeamMoney.ts` `ROOT_MONEY_SCOPE`): no pick is the root team's OWN money — the screens as #176 built them, under a bar whose picker reads *Tim Root* (no pick prompt) — and the picker (`TeamSelect`: *Tim Root* first, then every selling team and warehouse, searched like *All teams*; never an admin team) enters the picked team by id in a second team context, under the *Bukan anggota tim ini — bertindak sebagai Root.* strip: its accounts, book, report and Biaya read and written exactly as inside it (a selling team's full types, Iklan and its shops included; a warehouse's list). The pick rides the address (`?team=12`) and every link between the screens through `useScopedPath` — a row to its account's page, the page's and the report's way back, *Laporan*, the report's account links, Biaya's *no operational account* link; picking *Tim Root* again (or clearing the field) drops it. A pick made on Biaya stays on Biaya, on the report on the report, on an account's page goes to the list. What Root writes there is stamped `is_override` by the server and badged *oleh tim Root* where a row names its person (the account book, Biaya). ⚠ my build details: a `?team=` naming no team the picker offers draws the bar and a prompt to pick; Root who also holds a role in the picked team acts there as that member, without the strip (as Produk). No server change: a Go test through the real access interceptor lets every RPC the screens call in for Root and the Administrator with a selling team's and a warehouse's id as scope and the override mark, refuses another team's Owner, and the real financial_account and expense services stamp every account row and Biaya row Root writes there (the payment Biaya posts included) — `backend/cmd/app_development/root_team_money_test.go`. Stories: `Pages/FinancialAccount/Accounts/RootTeam`, `Pages/Expenses/ExpensesPage/RootTeamPick`, `Layouts/RootTeamMoney`, `Components/Teams/TeamSelect/SeveralTypes`.

---

## any-active-account-pays

> Owner (Heri), in revamp_dev's desktop chat (2026-12-04): *"what is used for, its no sense ? just mark operational or
> not"*, then *"because, now expense, restock and other can choose the account"*, and *"A"* — to: **A** drop the mark —
> any active account of the team pays a restock, a Biaya or a payment, as a transfer's shipping already does
> (recommended); **B** keep it only as a default — every active account offered, the marked ones first and pre-filled;
> **C** keep it as it is and only fix the warehouse's confirm wording. **As recommended.** It reverses
> [superseded-operational-accounts-pay-for-operations](#superseded-operational-accounts-pay-for-operations).

**The verdict.** The operational mark is **dropped**. Every form that names the account that paid — a restock, a Biaya,
a liability payment, a courier's cost — offers **every active account of the team**, and the server takes any of them.
Nothing marks an account operational any more.

```mermaid
flowchart LR
  T["the team's active accounts — BCA, ShopeePay, Kas Gudang"] --> P["Paid from — restock, Biaya, payment, shipping"]
  U["an unknown account, an archived one"] -.->|"never offered"| P
```

### The spec

| | |
| --- | --- |
| what a form offers | the team's **active** accounts — never an archived one, never an `unknown` one ([a-shop-with-no-account-gets-an-unknown-one](#a-shop-with-no-account-gets-an-unknown-one): *never offered as Paid from* stands) |
| what goes | the `operational_accounts` table, `FinancialAccountOperationalSet`, the account's `operational` field and the list's `operational_only` filter, the *Tandai / Hapus Tanda Operasional* menu items and their confirm, the accounts list's operational badge and its *Hanya operasional* filter, the server's *not operational* refusals (restock, Biaya, payment) |
| the restock form with no account | keeps the *no account yet — create one* half for the owner and admin, CS still told to ask them; the *none marked operational* half goes ([the-account-box-points-to-the-accounts-page](../inventory/restock_decision.md#the-account-box-points-to-the-accounts-page)) |
| not changed | a shop's withdrawal account (`shop_accounts`, *Arahkan*), the archived filter, who opens, archives and moves an account |
| data | not in production — the table is dropped with its rows; the migration's Down recreates it empty |
| what is given up | a way to keep an account (savings, a shop's withdrawal account) out of staff's *Paid from* list — each form's own account choice is the control now |

### What it amends

- [a-restock-must-name-the-account-that-paid](#a-restock-must-name-the-account-that-paid), [an-expense-must-name-the-account-that-paid](#an-expense-must-name-the-account-that-paid), [a-warehouse-records-its-expenses](#a-warehouse-records-its-expenses), [money-in-on-biaya-is-its-own-change-type](#money-in-on-biaya-is-its-own-change-type) — *operational* → *active*.
- [a-transfers-shipping-is-paid-from-any-active-account](../inventory/warehouse_transfer_decision.md#a-transfers-shipping-is-paid-from-any-active-account) — no longer the exception: one rule everywhere.
- The screens' [superseded-operational-asks-before-it-changes](../../technical/frontend/financial_accounts_decision.md#superseded-operational-asks-before-it-changes) and the operational half of [superseded-operational-and-archived-share-one-filter-panel](../../technical/frontend/financial_accounts_decision.md#superseded-operational-and-archived-share-one-filter-panel).
- Closes the backlog's parked row on the warehouse's mark / unmark confirm wording — there is no mark left to word.

### What it does NOT settle

Nothing open.

⛔ Not built — backlog #247 (P1: every check and screen stops asking; the RPC, the field and the table stay so the
tester's fixtures keep working) and #248 (P2: the RPC, the fields and the table removed, once the tester's specs stop
calling it). Code comments, proto comments and `gen/` change with the build.

🔄 *(2026-12-11, owner A)* **The acceptance rows follow it.** The rows #248 left stale are brought to this decision:
[account.md](../../acceptances/financial_account/account.md) givens 10–11 lose *operational* and keep the shop link,
12 and 32–35 read *⛔ replaced by any-active-account-pays* with what the app does now;
[expense.md](../../acceptances/financial_account/expense.md) given 11 and
[restock.md](../../acceptances/inventory/restock.md) givens 32–34 the same (35's given reads *no account*). Every then
whose words changed went back to ⬜ for the tester to re-mark. Then (owner A, same day) restock.md and expense.md
say *paying account* for the account that paid and list a given's account without *operational* — wording only,
every status kept.

✅ **Built 2026-12-04 (#247, P1)** — every check and screen stops asking; the RPC, the `operational` field, `operational_only` and `operational_accounts` stay for #248. Server: one rule per seam — inventory's `checkActive` (restock create, an ongoing update that changes the account, a transfer's shipping, a courier, a resolution's refund) and expense's `checkPayingAccount` (every type, Prive and Setoran modal included) take any ACTIVE account of the team and refuse an archived one, an `unknown` one (new `PayingAccount.Unknown`, read from the account's type by the composition root's `restock_accounts.go` / `expense_accounts.go` — the transfer path used to take one) and another team's, FailedPrecondition *"<name> is archived — it is not one of the team's active accounts"*, *"<name> has no bank named yet — it is …"*, *"account #N is …"*; `errAccountNotOperational` / `errNotOperational` and the *ask an admin to mark it operational* wording are gone; proto comments only (`restock_request`, `custom_shipment`, `expense`, `event`, `financial_account`). Screens: `FinancialAccountSelect` has no `operationalOnly` (every *Paid from* shares one read of the team's active accounts, `unknown` left out); the accounts list and the account page lose *Tandai / Hapus Tanda Operasional* and its confirm (`account-mark-operational-<id>`, `account-unmark-operational-<id>` removed), the Operasional badge (`account-operational-<id>` removed; the page's header badge had no id) and the Filter panel — it held *Hanya operasional* alone, the archived switch having left for its own view (`account-operational-only`, `account-options-trigger`, `account-options-panel`, `account-options-count` removed; the `?operational=` URL key dropped); `useOperationalSet` deleted. The restock form's account box keeps *Belum ada akun — buat satu.* (owner, admin, with the link) and *Minta owner atau admin Anda menyiapkan akun.* (CS) — `data-case="unmarked"` removed, the picker's empty line *Belum ada akun*; Biaya's hint *Tim ini belum punya rekening …* (`expense-no-operational` → `expense-no-account`), shown for every type, and switching type keeps the picked account. Tests: `cmd/app_development/restock_accounts_test.go`, `expense_accounts_test.go` (the real seam: an active, unmarked account raises a restock and records a Biaya; archived, `unknown` and another team's refused), `inventory_v1` `TestRestockRequestCreate_TakesAnyActiveAccount`, `TestRestockRequestUpdate_TakesAnyChangedActiveAccount`, the transfer and courier tests (+`unknown`), `expense_v1` `TestExpenseCreate_AnyActiveAccountPays`, `TestExpenseCreate_EveryTypeTakesAnyActiveAccount`, `TestExpenseAcceptance_11_AnActiveUnmarkedAccountPays`; stories `Pages/FinancialAccount/Accounts/Operational` (no mark), `…/Filters`, `…/Rows`, `…/RowMenu`, `Pages/FinancialAccount/Account/Actions` › *No operational mark*, `Components/Pickers/FinancialAccountSelect` › *Every active account*, `Pages/Inventory/Restock/RestockForm/Helpers` › *Account · …*, `pages/expenses` (RecordExpenseDialog, RecordTypes, Warehouse, RootTeamPick).

✅ **Built 2026-12-10 (#248, P2)** — the mark is gone from the code and the data: `FinancialAccountOperationalSet` deleted (handler, tests, Storybook stub; its NAME and its two messages kept as empty tombstones with every field number and name reserved — protobuf cannot reserve a method), the account's `operational` field (10) and the list filter's `operational_only` (3) reserved, the `OperationalAccount` model removed and `operational_accounts` dropped by financial_account `00007` (Down recreates it empty, so `00001`'s Down still finds it). An account's answer is re-read in one query fewer (its shops only); Archive no longer deletes a mark. Seeds: `san audit frontend`'s seed opens its two paying accounts without marking them (184 calls); the perf seeds and every Go test that marked an account first stopped marking (the acceptance tests' *Account n operational* is a no-op helper until the givens are reworded). The acceptance givens that still set or read the mark — financial_account/account.md 10–12 and 32–35, expense.md 11, inventory/restock.md 32–35, and the *operational* word in other givens — are the owner's / hfrada's to rewrite; nothing in `docs/acceptances/` was edited.

---

## bank-and-wallet-offer-other

> In chat *(owner, 2026-12-08)* — *"in every provider of the type, add other"*, right after he was told a digital wallet
> offers ShopeePay alone and any other wallet opens as type Lainnya. His own instruction.

**The verdict.** Every type whose provider a person picks ends its list with an **other** provider: a bank account
offers BCA · BNI · Jago · **Bank lain**, a digital wallet ShopeePay · **Dompet lain**. A Mandiri or a GoPay account is
then a bank or a wallet like any other — not type Lainnya.

```mermaid
flowchart LR
  T{"type"} -->|"Rekening bank"| B["BCA · BNI · Jago · Bank lain"]
  T -->|"Dompet digital"| W["ShopeePay · Dompet lain"]
  T -->|"Kas"| K["Kas — set by itself, unchanged"]
  T -->|"Lainnya"| L["Lainnya — set by itself, unchanged"]
  B --> A["an ordinary account — its name says which bank or wallet"]
  W --> A
```

### The spec

| | |
| --- | --- |
| the providers | two new values, one per type: `other_bank` — *Bank lain* / *Other bank* — and `other_wallet` — *Dompet lain* / *Other wallet*. ⚠ my spec: one per type, so the Account Report's provider groups keep banks and wallets apart and each label says which; never `unknown`, which stays the listener's and type Lainnya's |
| the pair | ⚠ my spec: `other_bank` only with type bank, `other_wallet` only with type wallet — the server refuses any other pair, as it refuses half of the `unknown` pair ([lainnya-is-opened-by-the-server](#lainnya-is-opened-by-the-server)) |
| cash | unchanged — its provider is Kas, set by the type, so there is no list to add to (⚠ my reading of *every provider of the type*) |
| type Lainnya | unchanged — still the type for an account outside bank / wallet / cash, provider Lainnya, number optional |
| which bank or wallet it is | the account's name — *Mandiri Operasional* — as [another-bank-is-provider-lainnya](#another-bank-is-provider-lainnya) had it. ⚠ my spec: the name field's placeholder suggests it once an other provider is picked |
| what the account may do | everything a bank or wallet account does — reconcile, *Paid from*, receive a transfer, take a shop's withdrawals, a team payment — with no warning and no *Tentukan Rekening* |
| the number | required, as for every bank and wallet · unique per provider ([a-real-account-is-recorded-once](#a-real-account-is-recorded-once)) — ⚠ so every bank outside the list shares `other_bank`: a Mandiri and a BRI account with the same number would collide. Rare; adding that bank to the list removes it |
| the order and the default | ⚠ my spec: the other provider is last in its list; a new wallet still opens with ShopeePay picked (today's flow), a bank with none picked |
| Tentukan Rekening | its fill-in offers the same lists, so an unknown account can become a *Bank lain* or *Dompet lain* account |
| the storage | ⚠ my spec: `FinancialAccountProvider` gains `OTHER_BANK` 7 and `OTHER_WALLET` 8; a new migration widens `financial_accounts_provider_known` with `other_bank`, `other_wallet` |
| every place a provider is named | the shared vocabulary, the Account Report's provider groups and its export, the analytic labels — each names both |
| existing type-Lainnya accounts | left as they are (not in production) |
| acceptance | no then lists the provider choices, so every given holds — `financial_account/account.md` 14–21 name BCA, 19 names type and provider other (Lainnya) |

⛔ **Not built** — backlog #306, ⏸ waits for the Kanban switch (it starts as a card there).

✅ **Built 2026-12-08 (#306)** — proto `FinancialAccountProvider` gains `OTHER_BANK` 7 and `OTHER_WALLET` 8 (FinancialAccountCreate takes providers 1–8, Tentukan Rekening's fill-in 1–5, 7, 8); `financial_account_service` migration `00005_other_bank_and_other_wallet` widens `financial_accounts_provider_known` with `other_bank`, `other_wallet`; `checkIdentity` (`financial_account_v1/account_rules.go`) refuses *Bank lain* off a bank account and *Dompet lain* off a digital wallet — InvalidArgument *"provider Bank lain goes only with a bank account, Dompet lain only with a digital wallet"*, on New Account and Tentukan Rekening alike, the other providers still taken in any pair; the report export names them *Bank lain* / *Dompet lain* (`providerLabels`), each its own *Per Penyedia* group. Screens: `PROVIDERS_BY_TYPE` (`features/financialAccount/vocab.ts`) ends the bank list with *Bank lain* (Other bank) and the wallet list with *Dompet lain* (Other wallet), on New Account and Tentukan Rekening; a new wallet still opens on ShopeePay (`providerFor`), a bank with none picked; once an other provider is picked the name's example reads *mis. Mandiri Operasional* / *mis. GoPay Operasional* (Tentukan Rekening: *mis. Mandiri TikTok* / *mis. GoPay TikTok*, `namePlaceholderKey`); its badge is gray; Edit shows it in the fixed line; the Analytic page's provider rows name both (`pages/analytic/format.ts`). Tests: `TestFinancialAccountCreate_AnOtherBankAndAnOtherWalletOpen`, `…_AnOtherBankStillNeedsAUniqueNumber`, `…_AnOtherProviderGoesWithItsOwnTypeOnly`, `…_AnOtherBankIsAnOrdinaryAccount`, `TestFinancialAccountIdentify_FillInAsAnOtherBank` / `…_FillInAsAnOtherWallet`, `TestFinancialAccountReportExport_OtherProvidersReadAsBankLainAndDompetLain`, `features/financialAccount/vocab.test.ts`, stories *Pages/FinancialAccount/Accounts/Create* › Type decides provider · Other bank · Other wallet and *Pages/FinancialAccount/Account/Unknown* › Fill in as other bank.

---

## a-statement-row-says-how-it-came-where-from-and-who

> Owner (Heri), in chat (2026-12-08, `revamp_dev` desktop chat): first *"withdrawal can be automatic and manual"* and *"and when automatic, it can read the identity right ?"* (both true — #297's Tambah Entri posts a withdrawal by hand; an imported or synced one stores its uploader, [every-entry-names-its-actor](../settlement/context_decision.md#every-entry-names-its-actor)); then *"A, and add bold on type automatic or manual, and in automatic can we change with by chrome extension ? so when we have other 3rd party app we can add other too later"* — to *"8 of 8: what should a withdrawal row on the account page say? **A** (recommended): it names its person either way: *otomatis · Ani Rahayu* (who imported or synced it) when it came from an import, and *manual · Ani Rahayu* when it was typed on Entri Toko, the same as a transfer row; result 2 becomes "the withdrawal row names the person who imported it". **B**: keep the page as it is — every withdrawal reads *otomatis* with no name, even one typed by hand. **C**: imported withdrawals stop storing the person."* (mock `D:/hermes/profiles/revamp_dev/accepts/q8_withdrawal_actor/` 01, 02; his additions drawn after the answer as 03). Raised by acceptance `financial_account/account.md` id 47's second then, *"the withdrawal row names no one"* (#171).

**The verdict.** On an account's statement (the table and the row's detail dialog) every row says **how it came** — the word in **bold** — then, for an automatic row, **where it came from**, then **who**:

| the row | reads (id · en) |
| --- | --- |
| typed by a person — opening, transfer, capital, adjustment, and a withdrawal posted by hand on Entri Toko (settlement source *Manual*) | **Manual** · Ani Rahayu · **By hand** · Ani Rahayu |
| a withdrawal synced from the Chrome extension (settlement source *Extension*, the Shopee wallet sync) | **Otomatis** · Ekstensi Chrome · Ani Rahayu · **Automatic** · Chrome extension · Ani Rahayu |
| a withdrawal from an uploaded statement file (settlement source *Importer*) | **Otomatis** · Impor file · Ani Rahayu · **Automatic** · File import · Ani Rahayu |
| a later third-party app | its own settlement source value and its own name in the same slot — the label list is keyed by source, so adding an app is one value + one name |

The person is the one settlement names for the row (the uploader / syncer / typer, override badge as today). It reverses the account page's *automatic — from where it happened* for every withdrawal (the type decided it) and id 47's *"names no one"*.

| point | ⚠ my spec |
| --- | --- |
| where the source comes from | financial_account keeps the settlement row's `source_type` (already on `SettlementLogPosted`) on the withdrawal's account row and returns it in `FinancialAccountLogList`; a withdrawal posted by hand reads *Manual* although its type is a listener's |
| rows with no source | an account row written before this (no source kept) or by another listener (Biaya, team payments) keeps **Otomatis** — dari tempat kejadiannya, the word bold; no backfill (dev data only, not in production) |
| an automatic row with no person | the source with no name (**Otomatis** · Ekstensi Chrome) |
| Biaya rows (`ViaExpenses`) | unchanged but for the bold word |
| the words | *Ekstensi Chrome* is the owner's *"by chrome extension"*; the settlement ledger's own badge keeps *Ekstensi* / *Impor* ([the-source-is-a-badge](../../technical/frontend/order_settlement_decision.md#the-source-is-a-badge)) |
| acceptance | id 47's second then contradicts this — reported to the tester to reword (*"the withdrawal row names the person who imported it"*); id 46's *"says automatic"* still holds |

⛔ Not built — the build card is filed on the board (tier 4).

✅ **Built 2026-12-08 (#316)** — proto `FinancialAccountLog.settlement_source = 15` (settlement's own `SourceType`, so a later app is one value there); `financial_account_service` migration `00006_withdrawal_settlement_source` adds `financial_account_logs.settlement_source TEXT NOT NULL DEFAULT ''` (no CHECK, no backfill); the withdrawal listener keeps `SettlementLogPosted.source_type` in settlement's own words — `manual`, `importer`, `extension`, read off the enum's name (`settlementSourceText` / `settlementSourceEnum`, `financial_account_v1/mapper.go`), a word the enum lost reads UNSPECIFIED — and `FinancialAccountLogList` returns it. Screens: `LogWay` (`pages/financial-account-detail/components/LogWay.tsx`, replacing `ViaExpenses`) draws the line under every row of `AccountLogTable` and the *Oleh* line of `AccountLogDetailDialog`: **Manual** · Ani Rahayu / **Otomatis** · Ekstensi Chrome · Ani Rahayu / **Otomatis** · Impor file · Ani Rahayu / **Otomatis** — dari tempat kejadiannya (en **By hand** / **Automatic** · Chrome extension / File import / — from where it happened), the bold word only; `cameByHand` + `SOURCE_KEY` in `features/financialAccount/vocab.ts` (MANUAL by hand whatever the type, any other source automatic, no source by type). ⚠ my spec, the build's defaults (not asked): a row with no person shows no name (**Otomatis** · Ekstensi Chrome, as the table says, and **Manual** alone); a source this screen has no name for (`ORDER`, never a withdrawal's) reads as no source; a Biaya capital row reads **Manual** · dari Biaya #N · who; a no-source automatic row shows no name even when a person is stored (the table's *keeps* wording). Test ids: `account-log-how-<id>` (`data-how` manual / automatic), `account-log-source-<id>`, `account-log-detail-how`, `account-log-detail-source`. Tests: `TestWithdrawal_KeepsHowItCame`, `TestWithdrawal_EverySettlementSourceComesBackAsItWent`, `TestFinancialAccountLogList_AWithdrawalSaysHowItCame`, `features/financialAccount/vocab.test.ts` (*where an automatic row came from*), stories *Pages/FinancialAccount/Account/How it came* (every kind, en + id, 1662, 1181, phone detail) and the updated *Row origin*, *Statement › Which way in*, *FromBiaya*.

✅ **Proved 2026-12-18 (#475, owner A on the untested-check count)** — [account.md](../../acceptances/financial_account/account.md#account-detail) id 47's second then, *the withdrawal row names the person who imported it*, is ✅: `TestAccountAcceptance_43_LogListTransferNamesItsMaker` (`financial_account_v1`, its name an older numbering) posts the withdrawal as an import — source Importer, the uploader its actor — and asserts `FinancialAccountLogList` names the uploader on it, as `selling:owner`, `selling:admin` and `selling:cs`; a mutant dropping the listener's actor turns it red. The rule below the roles stays pinned by `TestWithdrawal_KeepsHowItCame`.
