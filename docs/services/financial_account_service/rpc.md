# financial_account_service — RPC flows

The money a team actually **holds** — its bank accounts, ShopeePay wallet and cash box, each with a balance
that moves only with a log row ([context_decision.md](../../business/financial_account/context_decision.md)).

> ⚠ **Not [settlement_service](../settlement_service/rpc.md)**, which is what the marketplace pays us, nor
> **[liability_service](../liability_service/rpc.md)**, which is what teams owe each other. A withdrawal is
> where settlement's money arrives HERE: settlement records it leaving the marketplace wallet, this service
> records it landing in the shop's account.

| service | RPC | what it is |
| --- | --- | --- |
| `FinancialAccountService` | `FinancialAccountList` · `FinancialAccountByIds` | the team's accounts — **no balance** · `archived_only` lists the archived alone, for the archive view |
| | `FinancialAccountOverview` | the balances — per account, and a total per type · `archived` counts the archived per type instead, for the archive's tabs |
| | `FinancialAccountLogList` | one account's statement, newest first |
| | `FinancialAccountCreate` | an account, and its `opening_balance` row in the same transaction · type **Lainnya** is type and provider `unknown`, as a pair, number optional ([lainnya-is-opened-by-the-server](../../business/financial_account/context_decision.md#lainnya-is-opened-by-the-server)) |
| | `FinancialAccountUpdate` · `Archive` · `Restore` | name, holder, description · out of the pickers only at zero · back |
| | `FinancialAccountIdentify` | an `unknown` account filled in, or moved into a registered one |
| | `FinancialAccountTransfer` · `Capital` · `Reconcile` | the hand rows — two legs · the owner's money · the bank's figure in, the difference posted |
| | `FinancialAccountShopSet` | which account a shop withdraws into · `FinancialAccountOperationalSet` (the operational mark) is DELETED — any active account pays ([any-active-account-pays](../../business/financial_account/context_decision.md#any-active-account-pays)); #248 reserved its name and messages, the account's `operational` field and the list's `operational_only`, and dropped `operational_accounts` (`00007`) |
| `FinancialAccountAnalyticService` | `MetricSearch` · `MetricData` | the Finance metrics `metrics/financial_accounts` and `metrics/financial_accounts/types` — the analytic pattern, read from one row per account per day, a balance as one running sum ([below](#the-finance-metrics--metricsearch--metricdata)). The three old reads `AnalyticTimeSearch` / `AnalyticGroupSearch` / `AnalyticGroupMetric` were removed 2026-11-05 ([the-pattern-replaces-the-shipped-analytics](../../business/analytic/rpc_provide_decision.md#the-pattern-replaces-the-shipped-analytics)) |
| | `FinancialAccountReportExport` | the account report's view as a file — Periode (every period at the grain) or Rincian (one sheet per breakdown) ([below](#the-report-as-a-file--financialaccountreportexport)) |
| | `FinancialAccountShippingTotal` | the shipping posted ONLY on the team's accounts over a window — the `expense` rows with `expense_id = 0` the two shipping listeners write (a transfer's, a *Kami bayar* parcel's), a Biaya-recorded expense never — as one positive cost, each row on its own Jakarta day; the financial report's Ongkos kirim (a) (#450). One aggregate through the team's accounts, ≈ 6 ms at a busy team's year |
| *(push route)* | `/event/financial-account-withdrawal/push` | settlement's `withdrawal` rows into the shop's account |
| *(push route)* | `/event/financial-account-team-payment/push` | liability's accepted team payments — out of the payer's account, into the creditor's |
| *(push routes)* | `/event/financial-account-restock-{created,updated,cancelled}/push` | inventory's restock payments — out at create, the difference or the move on an edit, the refund on a cancel |
| *(push routes)* | `/event/financial-account-warehouse-transfer-{created,updated,cancelled}/push` | a warehouse transfer's shipping cost as `expense` — out at create, the difference or the move on an edit, the refund on a cancel |
| *(publishes)* | `FinancialAccountCapitalRecorded` | after `FinancialAccountCapital` commits — a selling team's Setor / Tarik Modal shows on Biaya ([below](#financialaccountcapital--the-second-door-to-biaya)) |

Every member of the team **sees**; admin and up **moves** the money
([seeing-is-team-wide-moving-is-admin-and-up](../../business/financial_account/context_decision.md#seeing-is-team-wide-moving-is-admin-and-up)) —
except `Transfer` and `Capital`, which a warehouse leaves to its Owner
([the-warehouse-admin-equals-the-owner-except-money](../../business/user/context_decision.md#the-warehouse-admin-equals-the-owner-except-money)).
Other services never call a write — they publish, and this service listens
([a-row-comes-by-hand-or-from-the-broker](../../business/financial_account/context_decision.md#a-row-comes-by-hand-or-from-the-broker)).

```mermaid
flowchart LR
  P["a manager, on the account screens"] -->|"Create, Transfer, Capital, Reconcile"| POST["post — the one write path"]
  S["settlement_service"] -->|"SettlementLogPosted"| T["topic settlement-log-posted"]
  T -->|"push, financial-account-withdrawal"| WL["the withdrawal listener"]
  WL --> POST
  LS["liability_service"] -->|"LiabilityPaymentAccepted"| LT["topic liability-payment-accepted"]
  LT -->|"push, financial-account-team-payment"| TL["the team-payment listener"]
  TL --> POST
  IS["inventory_service"] -->|"RestockCreated, Updated, Cancelled"| RT["topics restock-created, -updated, -cancelled"]
  RT -->|"push, financial-account-restock-*"| RL["the restock-payment listener"]
  RL --> POST
  IS -->|"WarehouseTransferCreated, Updated, Cancelled"| WT["topics warehouse-transfer-created, -updated, -cancelled"]
  WT -->|"push, financial-account-warehouse-transfer-*"| SL["the transfer-shipping listener"]
  SL --> POST
  LS -.->|"FinancialAccountByIds, the caller's token"| BI["is the account the team's own, active, named"]
  POST --> L[("financial_account_logs + the balance")]
  POST --> D[("financial_account_daily_reports")]
  D --> A["MetricSearch, MetricData - the Finance metrics"]
  SS["FinancialAccountShopSet"] -.->|"ShopAccessCheck, the caller's token"| SH["selling_service"]
```

---

## The Finance metrics — MetricSearch / MetricData

Built 2026-11-05 ([financial-accounts-serve-their-changes-and-their-types](../../business/analytic/rpc_provide_decision.md#financial-accounts-serve-their-changes-and-their-types),
[the-balance-series-is-a-running-sum](../../business/analytic/rpc_provide_decision.md#the-balance-series-is-a-running-sum),
[finance-filters-by-account](../../business/analytic/rpc_provide_decision.md#finance-filters-by-account),
[every-team-reads-its-own-finance](../../business/analytic/rpc_provide_decision.md#every-team-reads-its-own-finance)) —
[financial_account_analytic.proto](../../../proto/warehouse/financial_account/v1/financial_account_analytic.proto),
`financial_account_v1/metric_{query,shared}.go` — the request checks, the sort, the page and the answer are generated since #466 (`financial_accountv1metric`, [san_analytic](../../technical/packages/san_analytic/context_decision.md#the-metrics-move-pilot-first-one-service-per-slice)); finance writes the queries. Read by the Analytic composer (Finance) and the Financial Account Report.

| | |
| --- | --- |
| metrics | **Account changes** `metrics/financial_accounts`: `opening_balance` (POSITION), the nine change types in proto order (`account_opening` is the type OPENING_BALANCE), `change`, `closing_balance` (POSITION) · **Change types** `metrics/financial_accounts/types`: `amount` |
| groups | SUMMARY, DAILY–YEARLY, ACCOUNT (id), PROVIDER (enum number) — and CHANGE_TYPE (enum number) for Change types only |
| filters | the date range (≤ 366 days, required) and ACCOUNT — one or several account ids; another team's id matches nothing |
| scope | always `team_id = request.team_id`, the root team's included: every team reads its own, never another's; the warehouse roles are on both policies |
| sign | money out negative — the nine types add up to `change`, and `opening_balance + change = closing_balance` for every key |
| keys | ACCOUNT: every account with a daily row up to the window's end (a quiet one included, with its balance) · PROVIDER: those accounts' providers now · CHANGE_TYPE: every type that moved · time: every period of the window |
| as of | the read's own time — the daily rows are written in the log row's transaction, so nothing lags |

```mermaid
sequenceDiagram
  participant ui as Analytic or the Report
  participant fa as FinancialAccountAnalyticService
  participant db as financial_account_daily_reports
  ui->>fa: MetricSearch or MetricData - team, group, date range, accounts
  alt a time group
    fa->>db: one statement - each account's last row before the first day summed once, the window's rows summed per day then per period
    db-->>fa: the running sum - each period opens on the balance so far, closes on it plus its change
  else an id group or SUMMARY
    fa->>db: one statement - per account its last row before the window and the window's sums
    db-->>fa: folded by provider, by type or into the headline, closing = opening + change
  end
  fa-->>ui: keys ranked by the field, key DESC on a tie - or each key's figures
```

A period cut by the range has its edges at the range boundary: the running sum starts on the window's first day. A
time page needs the whole window's sum (a page's balance depends on every period before it), so MetricData reads the
whole window — at most 366 daily rows per account — and answers the asked keys. Perf: 2–15 ms on 50 accounts × a year
(was 156 ms – 3.3 s, [AnalyticTimeSearch.md](../../../audits/services/financial_account_service/performances/AnalyticTimeSearch.md)).

## The report as a file — FinancialAccountReportExport

Built 2026-11-07 ([a-report-export-is-the-whole-view-as-a-file](../../technical/frontend/context_decision.md#a-report-export-is-the-whole-view-as-a-file);
the owner's *"sama action export"* on the report's Ekspor) — `financial_account_v1/financial_account_report_export.go`,
on the supplier tabs' plumbing (`backend/pkgs/san_export`, a private `table_export` document). The view on screen,
whole, read exactly as the report reads it: `team_id`, the window, the account when one is picked.

```mermaid
sequenceDiagram
  autonumber
  participant C as the report's Export
  participant F as FinancialAccountAnalyticService
  participant S as selling - ShopByIds as the caller
  participant D as document_service
  C->>F: FinancialAccountReportExport - team_id, view, the window and account, the grain and order
  alt Periode
    F->>F: series - MetricData's period statement, the balance before the window, the window's days, the running sum
    loop 200 periods a step, the screen's order
      F-->>C: rows written - done of N
    end
  else Rincian
    F->>F: byAccount - per account its balance before and the window's sums, one statement
    F->>S: the shops the accounts are named by
    F->>F: Per Akun, Per Penyedia, Per Jenis - each with its rows
  end
  F->>D: RequestUpload TABLE_EXPORT, PUT, ConfirmUpload, GetDownloadUrl - as the caller
  F-->>C: the file is ready - the expiring link and the filename
```

| | |
| --- | --- |
| Periode | sheet *Periode*: every period of the window at the grain on screen (DAILY, MONTHLY, YEARLY — `2026-10-07`, `2026-10`, `2026`, as the table reads them), the quiet ones included (each carries its balance), newest first or as the Periode heading flipped it (`sort_type`). Columns: Periode · Penarikan · Modal · Restok · Biaya · Iklan · Pembayaran tim · Transfer · Penyesuaian · Saldo awal (the type) · Perubahan bersih · Saldo akhir — the table's. The rows are `series()`, the read MetricData fills a page from |
| Rincian | three sheets, every row of each, in the screen's order (the largest movement either way first, the key breaking a tie): *Per Akun* — Akun (named as the report names it: an unknown account by its shops, a written `shop #<id>` by the shop's name — [the-unknown-account-reads-lainnya](../../technical/frontend/financial_accounts_decision.md#the-unknown-account-reads-lainnya)) · Penyedia · Status (*Diarsipkan*) · Saldo awal · Perubahan bersih · Saldo akhir, then a Total; *Per Penyedia* — the same by provider, then a Total; *Per Jenis* — the bridge: Saldo awal, each type that moved in (*Masuk*) by size, each that moved out (*Keluar*), Saldo akhir. All from `byAccount`, the read the ranking and the headline answer from |
| an account picked | every sheet is that account's — the Periode balances its own, Rincian its one row, its provider, its types |
| the figures | the exact doubles ([the-backend-never-rounds-money](../../business/order/context_decision.md#the-backend-never-rounds-money)) — a 0 is a figure, written 0; money out negative; Jakarta days |
| refused | no view, Periode with no grain or a week, no window, over a year — InvalidArgument, each its own `FinancialAccountServiceError` case (`export_view_unknown`, `export_period_group`, `metric_filter_required`, `range_too_long` — the last carrying the days asked and the 366 a metric reads); no store — Unimplemented |
| the scope | `team_id`, always: another team's accounts are never in the file. The policy is MetricData's readers (selling and warehouse roles, Root, the Administrator); not `NO_SIDE_EFFECTS` — it stores a file, so a monitor and an agent are refused; the screen hides Export from a monitored team |
| the store | `ExportStore` (`export_store.go`, the service's 3rd `NewService` dep), adapted at the composition root (`cmd/app_development/financial_account_exports.go`): the file through document_service as the caller, the shops through `ShopByIds` (BASIC) over the forwarding shop client. File `laporan-akun-periode-…` / `laporan-akun-rincian-…` |
| measured (`-tags perfaudit`, 50 accounts × 365 days) | Periode a year by day 19.8 ms / 2 queries (one statement since #466 — MetricData's period read; within noise: 22.6 → 24.0 ms on one seed), by month 11 ms, a month 5.5 ms, one account's year 14 ms; Rincian a year 14.8 ms / 3, a month 7.2 ms — not heavy (the Go share is the file's encoding) |

Tests: `financial_account_report_export_test.go` — Periode is every day of the window, each row the report's own
`MetricData` paged 20 at a time, ASC the same rows reversed; a month and a year read as the table; Rincian's three
sheets, each account row the report's ranking fill, the Total the headline; another team gets nothing (a selling team,
a warehouse); an account picked narrows every sheet; money exact to its fraction; an unknown account named by its shop,
an archived one marked; refusals and the policy.

---

## post — the one write path

Every row, by hand or from the listener, goes through `post` (`ledger.go`) on an account its caller has
**locked `FOR UPDATE`**. That lock is the whole concurrency story: `balance_after` is read under it, and the
day's report row and the later-day shift are per account, so the same lock serialises them.

```mermaid
sequenceDiagram
    participant H as a handler or the listener
    participant DB as one transaction
    H->>DB: SELECT the account FOR UPDATE — a transfer locks both, in id order
    H->>DB: INSERT the log row — balance_after = balance + change, exact
    H->>DB: UPDATE the account's balance
    H->>DB: UPSERT the day's report row — opening from the last row before it
    H->>DB: SHIFT every later day's open and close by the change
    DB-->>H: commit — the report is never behind the balance
```

It never refuses — below zero included
([below-zero-is-warned-never-refused](../../business/financial_account/context_decision.md#below-zero-is-warned-never-refused)).
Whether a row may be posted at all (archived, unknown) is the caller's check, made under the lock.

**The columns are `double precision`** since `00003` (2026-11-06, `NUMERIC(20,2)` before —
[numeric-money-moves-to-double-too](../../business/order/context_decision.md#numeric-money-moves-to-double-too)): the balance, the log's `change` / `balance_after`
and the twelve daily-report figures. The wire was already `double`. `post` is the freeze point and stores the change
EXACT ([the-backend-never-rounds-money](../../business/order/context_decision.md#the-backend-never-rounds-money), 2026-11-06 — `rupiah()` rounded to whole rupiah before and is gone), so a balance equals the sum
of its logs within the tolerance. The listeners hand `post` the event's double as it arrives and skip a zero with
`san_money.IsZero`; Reconcile posts the exact difference (none when it is zero to 4 places); Archive and Identify test
"holds nothing" with `IsZero`. A log note, and a refusal's English sentence, write a figure with `san_money.Text` (up to 3
decimals); the typed refusal (`account_holds_money`) carries the exact balance, and the screen writes it as it writes money.

---

## FinancialAccountIdentify — move in

```mermaid
sequenceDiagram
    participant M as an admin
    participant S as financial_account_service
    M->>S: Identify — unknown account U, move into R
    S->>S: lock U and R, in id order
    S->>S: transfer U's whole balance to R — two legs, one group
    S->>S: re-point U's shops to R
    S->>S: archive U, now at zero
    S-->>M: R, with U's shops
```

Fill-in instead updates U's type, provider, number, holder and name in place — its rows stay. A number
already recorded is refused (`account_recorded_move_in`), and the sentence points at move-in.

---

## The withdrawal listener

```mermaid
sequenceDiagram
    participant B as Pub/Sub
    participant L as the listener
    participant DB as one transaction
    B->>L: SettlementLogPosted — every other settlement type is acked and ignored
    L->>DB: CLAIM the event id — a redelivery stops here
    L->>DB: read the shop's link
    alt the shop names an account
        L->>DB: lock that account
        L->>DB: re-read the link — moved while this waited? fail, and the redelivery follows the shop
    else no link yet
        L->>DB: create an unknown account and link it — unique shop_id
    end
    L->>DB: post — the sign turned, on the day the money moved, with the settlement row's person and its source
    L-->>B: 200 acks · any error NACKs and Pub/Sub redelivers
```

| case | what happens |
| --- | --- |
| the same event twice, even at once | posted once — the claim is the write |
| a new shop's first withdrawals at once | one creates the unknown account; the others hit the unique `shop_id`, roll back with their claim, and are redelivered into it |
| a move-in commits while a withdrawal waits on the old account | the re-check under the lock sees the new link and fails; the redelivery posts into the real account |
| an archived account the shop still names | posts — refusing would dead-letter money that moved |

The row keeps how the settlement row came — `source_type` in settlement's own words in `settlement_source` (`manual`
typed on Entri Toko, `importer` an uploaded file, `extension` the Chrome extension's sync), read off the enum's name so
a later app needs no change here — and `FinancialAccountLogList` returns it as `settlement_source`: the statement's
*Manual* / *Otomatis · Ekstensi Chrome* / *Otomatis · Impor file*
([a-statement-row-says-how-it-came-where-from-and-who](../../business/financial_account/context_decision.md#a-statement-row-says-how-it-came-where-from-and-who)).
An event with no source, and every other row, keep it empty.

The description names the shop by id (`Withdrawal from shop #21`) — a listener hears an event, not a person,
so it has no caller to ask the shop's service with. The screens put the shop's name in.

---

## The team-payment listener

[a-team-payment-posts-on-accept](../../business/financial_account/context_decision.md#a-team-payment-posts-on-accept) —
liability publishes `LiabilityPaymentAccepted` once a creditor accepts, and this posts the transfer into BOTH
teams' books: one `team_payment` row out of the payer's account, one into the creditor's, sharing a group. Route
`/event/financial-account-team-payment/push`, subscription `financial-account-team-payment` on
`liability-payment-accepted`. How liability checks the two accounts before it publishes:
[liability's rpc.md](../liability_service/rpc.md#where-the-money-left-and-where-it-landed--the-accounts).

```mermaid
sequenceDiagram
    participant B as Pub/Sub
    participant L as the listener
    participant DB as one transaction
    B->>L: LiabilityPaymentAccepted — from, to, amount, the accept time
    L->>DB: CLAIM the event id — a redelivery stops here
    L->>DB: lock from and to FOR UPDATE, in id order, ONE statement — each must be the team the event names
    L->>DB: post team_payment minus amount on from — skipped when from is 0
    L->>DB: post team_payment plus amount on to — one group, the day the creditor accepted
    L-->>B: 200 acks, and any error NACKs and Pub/Sub redelivers
```

| case | what happens |
| --- | --- |
| the same event twice, even at once | posted once — the claim is the write |
| payments both ways between the same two accounts at once | no deadlock — two teams' accounts, locked in id order like a transfer's ([lock order](../../../audits/services/financial_account_service/concurrency/lock-order.md)) |
| `from_account_id = 0` — a payment recorded before *Paid from* existed | only the creditor's leg posts; a reconcile on the payer's side finds the transfer |
| an account missing, or not the team the event names | an error, never filed elsewhere — liability asked before recording and accepting, so this is a bug for the dead-letter queue |
| an archived account | posts — refusing would dead-letter money that moved |
| no `to_account_id`, or no amount | an error — liability's contract makes both impossible, and the listener does not trust that |

The descriptions name the other team by id (`Team payment #12 to team #7`) — as for a withdrawal, a listener
has no caller to ask the team's service with.

---

## The restock-payment listener

[a-created-restock-tells-the-financial-account](../../business/inventory/restock_decision.md#a-created-restock-tells-the-financial-account),
[a-restock-names-its-paying-account](../../business/inventory/restock_decision.md#a-restock-names-its-paying-account),
[an-edit-sends-the-difference](../../business/inventory/restock_decision.md#an-edit-sends-the-difference),
[an-edit-may-move-the-payment-to-another-account](../../business/inventory/restock_decision.md#an-edit-may-move-the-payment-to-another-account)
— inventory publishes a restock's money after each commit, and this posts it as `restock` rows, the type's one way in
([restock-is-never-typed-by-hand](../../business/financial_account/context_decision.md#restock-is-never-typed-by-hand)).
[restock_payment_listener.go](../../../backend/services/financial_account_service/financial_account_v1/restock_payment_listener.go),
three subscriptions to one handler: `financial-account-restock-created|updated|cancelled`. Built 2026-11-04.
🔄 *(2026-11-20, backlog #101)* a fourth, `financial-account-restock-refunded` — a restock REFUND resolution
([a-restock-problem-is-settled-by-resolution-rows](../../business/inventory/restock_decision.md#a-restock-problem-is-settled-by-resolution-rows),
🔄 A: the refund names its account) comes back INTO the account it names on the cancel's path (`postRestockRefunded`).

```mermaid
sequenceDiagram
    participant B as Pub/Sub
    participant L as the listener
    participant DB as one transaction
    B->>L: RestockCreated, RestockUpdated or RestockCancelled
    L->>L: work out the legs — nothing to post means claim only
    L->>DB: CLAIM the event id — a redelivery stops here
    L->>DB: lock the one or two accounts FOR UPDATE, in id order, ONE statement — each the restock team's
    L->>DB: post restock rows — two legs of a move share a group and name each other
    L-->>B: 200 acks, and any error NACKs and Pub/Sub redelivers
```

| event | posts |
| --- | --- |
| `RestockCreated` | `−amount` on `finance_account_id` (goods plus shipping), dated `created_at_unix` · *"Restock #N"* |
| `RestockUpdated`, same account | `−(new − old)` — a lower total comes back in · *"Restock #N edited"* · nothing when the amount did not change |
| `RestockUpdated`, another account | `+old_amount` back on the old account, `−new_amount` on the new — one group |
| `RestockCancelled`, money returned | `+amount` on the account that paid · *"Restock #N cancelled — money returned"* |
| `RestockCancelled`, not returned | nothing |
| `RestockRefunded` (backlog #101) | `+amount` on the account the REFUND row names, dated `refunded_at_unix` · *"Restock #N refund"* · one row per refund (`restock-refunded:<resolution id>`), a redelivery posts once; 0 claims only; no account → an error (dead letter) |

| case | what happens |
| --- | --- |
| the same event twice, even at once | posted once — the claim is the write |
| out of order (an edit or cancel before the create) | the same end balance — every event carries its own delta, so the rows commute |
| an amount of 0, an edit that changed nothing paid | nothing posts; the event is still claimed |
| an account missing, or not the restock team's | an error, never filed elsewhere — a dead letter, and the claim rolls back with it |
| no account on a create with an amount | an error — inventory requires one; the listener does not trust that |
| ⚠ my spec — old account 0 (a restock raised before *Paid from*) | an edit posts only the difference into the new account — the old payment predates the ledger; a refunded cancel with no account posts nothing (acked, logged) |
| an archived account | posts — refusing would dead-letter money that moved |
| a move X → Y beside a hand transfer Y → X | no deadlock — both lock the pair in id order ([lock order](../../../audits/services/financial_account_service/concurrency/lock-order.md)) |

## FinancialAccountCapital — the second door to Biaya

[capital-joins-the-types](../../business/financial_account/context_decision.md#capital-joins-the-types),
[prive-and-deposit-on-pengeluaran-are-the-accounts-capital](../../business/financial_account/context_decision.md#prive-and-deposit-on-pengeluaran-are-the-accounts-capital)
— one act, one record, two doors. Setor / Tarik Modal on the account page posts its ONE by-hand `capital` row at once,
exactly as before (the roles, the refusals, the balance, *manual · who* in the history), and AFTER the commit tells the
broker: `FinancialAccountCapitalRecorded` (event 700, topic `financial-account-capital-recorded`,
[capital_recorded.go](../../../backend/services/financial_account_service/financial_account_v1/capital_recorded.go)).
This service knows no team types, so every team's act is told; expense_service records a SELLING team's as Biaya's
Setoran modal / Prive and drops a warehouse team's ([expense_service's capital listener](../expense_service/rpc.md#the-capital-listener--the-account-pages-setor--tarik-modal-on-biaya)).
Nothing comes back: the Biaya row posts no second capital row. Built 2026-11-20 (#99 P2).

```mermaid
sequenceDiagram
    participant P as the owner, on the account page
    participant FA as FinancialAccountCapital
    participant DB as one transaction
    participant B as Pub/Sub
    participant E as expense_service
    P->>FA: Setor Modal 1.000.000 on BCA Operasional
    FA->>DB: lock the account, post ONE capital row (by hand, expense_id 0)
    DB-->>FA: committed — the balance moved
    FA-->>P: the row, at once
    FA->>B: FinancialAccountCapitalRecorded (log id, team, account, signed change, day, note, who)
    B->>E: push, expense-financial-account-capital-recorded
    E->>E: a selling team's becomes one Setoran modal on Biaya — a warehouse team's is dropped
```

| case | what happens |
| --- | --- |
| the message | built from the posted row (`capitalRecordedEvent`): `log_id`, team, account, the signed `change`, the Jakarta day, the note read back out of *Capital in — note* (`capitalNote`), who and the override mark, its time. `event_id` = `financial-account-capital:<log_id>` |
| a refused act (archived, unknown account, no direction) | nothing posts, nothing is told |
| a failed publish | logged, never returned — the money moved; Biaya is short the act until `san expense import-capital` runs (it brings in every by-hand capital row not yet there) |
| the old rows | `HandCapitalEvents(db, afterID, limit)` — every by-hand capital row (`change_type = capital AND expense_id = 0`, never one the expense listener posted), oldest first, as the same message; read by `san expense import-capital` ([docs/tools/san.md](../../tools/san.md#expense-import-capital)) |
| `NewService` | gains its 4th dep, the `event_source.EventSender` (nil = `EmptySender`) |
| performance | one publish after the commit; the transaction is unchanged |

---

## The expense-payment listener

[an-expense-must-name-the-account-that-paid](../../business/financial_account/context_decision.md#an-expense-must-name-the-account-that-paid),
[a-correction-follows-the-expenses-account](../../business/financial_account/context_decision.md#a-correction-follows-the-expenses-account),
[ads-expense-joins-the-types](../../business/financial_account/context_decision.md#ads-expense-joins-the-types)
— expense_service publishes each expense and each correction after its commit, and this posts it on the account the
expense names, as `ads_expense` for ADS and `expense` for every other kind — the two types' one way in
([one-way-in-per-type](../../business/financial_account/context_decision.md#one-way-in-per-type)).
[expense_payment_listener.go](../../../backend/services/financial_account_service/financial_account_v1/expense_payment_listener.go),
two subscriptions to one handler: `financial-account-expense-created|adjusted`. Built 2026-11-04.

```mermaid
sequenceDiagram
    participant B as Pub/Sub
    participant L as the listener
    participant DB as one transaction
    B->>L: ExpenseCreated or ExpenseAdjusted
    L->>L: account 0, a STOCK_LOSS or an amount of 0 means claim only
    L->>DB: CLAIM the event id — a redelivery stops here
    L->>DB: lock the account FOR UPDATE — the expense team's
    L->>DB: post one row by the expense's TYPE, on the expense's day, naming the expense (expense_id)
    L-->>B: 200 acks, and any error NACKs and Pub/Sub redelivers
```

| event | posts |
| --- | --- |
| `ExpenseCreated` | `−amount` on `finance_account_id` · *"Expense E-N"* |
| `ExpenseAdjusted` | `−amount` (the correction is signed) on the ORIGINAL expense's account — down gives money back, up takes more, Batalkan gives the whole net back · *"Expense E-N adjusted"* |

| case | what happens |
| --- | --- |
| the day | the expense's own day (`occurred_on`, read in Jakarta) — an adjustment carries the corrected expense's day, so a cancel nets that day to 0 |
| the same event twice, even at once | posted once — the claim is the write |
| out of order (a correction before its expense) | the same end balance — every event carries its own delta |
| account 0 (an expense made before *Paid from*, and its corrections), a `STOCK_LOSS`, an amount of 0 | nothing posts; the event is still claimed |
| an account missing, or not the expense team's | an error, never filed elsewhere — a dead letter, and the claim rolls back with it |
| an archived account | posts — an expense recorded while it was active may be corrected after |
| the override | `actor_is_override` is stamped on the row, beside the actor |
| the daily report | `foldDay` writes the `expense` / `ads_expense` / `capital` / `money_in` column in the same transaction, so the overview, the report and the analytics pick it up with no other change |
| the type (#99 P1, 2026-11-20) | `expenseChangeOf(kind, type)`: the Iklan group → `ads_expense`; Prive → `capital` −amount, Setoran modal → `capital` +amount ([prive-and-deposit-on-pengeluaran-are-the-accounts-capital](../../business/financial_account/context_decision.md#prive-and-deposit-on-pengeluaran-are-the-accounts-capital)); Piutang luar diterima, Uang masuk lain → `money_in` +amount INTO the account ([money-in-on-biaya-is-its-own-change-type](../../business/financial_account/context_decision.md#money-in-on-biaya-is-its-own-change-type)); every other type, and a row from before the types (`type` 0, by its kind) → `expense` / `ads_expense` as before. A correction posts the same change type, signed the other way for a money-in or Setoran modal row |
| `expense_id` | every row this listener posts carries the expense's id (`financial_account_logs.expense_id`, 00004) — the account history's *dari Biaya #N* on a capital row; 0 on every other row |

A warehouse transfer's shipping is ALSO `expense`, from inventory's events — see the next section.

---

## The transfer-shipping listener

[a-transfers-shipping-posts-as-an-expense](../../business/financial_account/context_decision.md#a-transfers-shipping-posts-as-an-expense),
[the-shipping-expense-reaches-the-account-by-event](../../business/inventory/warehouse_transfer_decision.md#the-shipping-expense-reaches-the-account-by-event),
[a-transfer-names-its-paying-account](../../business/inventory/warehouse_transfer_decision.md#a-transfer-names-its-paying-account)
— inventory publishes a warehouse transfer's `shipment_cost` after each commit, and this posts it on the selling team's
account the transfer names, as **`expense`** rows. It is `expense`'s second way in, beside expense_service's events, and
it makes no expense record: the Expenses screen never lists it, so the account's *Expense* figure may exceed that
screen's total by the transfers' shipping — each row names its transfer.
[transfer_shipping_listener.go](../../../backend/services/financial_account_service/financial_account_v1/transfer_shipping_listener.go),
three subscriptions to one handler: `financial-account-warehouse-transfer-created|updated|cancelled`. It posts through
the restock listener's `postPaymentLegs` — the claim, the accounts locked in id order, one group for a move — with only
the type and the words changed. Built 2026-11-04.

```mermaid
sequenceDiagram
    participant B as Pub/Sub
    participant L as the listener
    participant DB as one transaction
    B->>L: WarehouseTransferCreated, Updated or Cancelled
    L->>L: work out the legs — nothing to post means claim only
    L->>DB: CLAIM the event id — a redelivery stops here
    L->>DB: lock the one or two accounts FOR UPDATE, in id order, ONE statement — each the selling team's
    L->>DB: post expense rows — two legs of a move share a group and name each other
    L-->>B: 200 acks, and any error NACKs and Pub/Sub redelivers
```

| event | posts |
| --- | --- |
| `WarehouseTransferCreated` | `−amount` on `finance_account_id`, dated `created_at_unix` · *"Warehouse transfer #N shipping"* · nothing for 0 |
| `WarehouseTransferUpdated`, same account (event id keyed by the cost revision) | `−(new − old)` — a lower cost comes back in · *"… shipping edited"* |
| `WarehouseTransferUpdated`, old account 0 | the cost was 0 until this edit (inventory empties the account with the cost): `−new` on the new account |
| `WarehouseTransferUpdated`, another account | `+old_amount` back on the old account, `−new_amount` on the new — one group · *"… moved to / from another account"*. A cost cleared to 0 is the old account's refund alone |
| `WarehouseTransferCancelled` | `+amount` on the account that paid · *"Warehouse transfer #N shipping cancelled — money returned"* — nothing for 0 |

| case | what happens |
| --- | --- |
| the same event twice, even at once | posted once — the claim is the write |
| out of order (an edit or a cancel before the create) | the same end balance — every event carries its own delta |
| a cost of 0, an edit that moved nothing | nothing posts; the event is still claimed |
| an account missing, or not the selling team's | an error, never filed elsewhere — a dead letter, and the claim rolls back with it |
| no account on a cost above 0 (create or edit) | an error — inventory requires one; the listener does not trust that |
| ⚠ a cancel has no *money returned* flag | unlike a restock's — a transfer is cancelled only while `created`, and the decision says its event *"returns whatever was posted"*, so a cancel with an amount always refunds |
| ⚠ a cancel with an amount and no account | nothing posts (acked, logged) — as the restock's: nothing was posted to give back |
| an archived account | posts — refusing would dead-letter money that moved |
| shipping and its moves beside hand transfers on the same accounts | no deadlock — both lock in id order ([lock order](../../../audits/services/financial_account_service/concurrency/lock-order.md)) |
| the daily report | `foldDay` writes the `expense` column, so the overview, the report and the analytics count it as an expense with no other change |
| *Warehouse Transfer Accepted* | not this listener's — balance's courier charge; the event_type filters keep it out |

## The custom-shipment courier listener

[the-courier-is-paid-by-the-team-or-by-the-warehouse](../../business/custom_shipments/context_decision.md#the-courier-is-paid-by-the-team-or-by-the-warehouse)
— *Kami bayar*: the selling team pays a custom shipment's courier from one of its own accounts, *as a warehouse
transfer's shipping* ([a-transfers-shipping-posts-as-an-expense](../../business/financial_account/context_decision.md#a-transfers-shipping-posts-as-an-expense)).
Inventory publishes the parcel's cost after each commit, and this posts it on the team's account as **`expense`** rows,
the transfer-shipping listener's twin: no expense record, so the Expenses screen never lists it; each row names its parcel.
[custom_shipment_shipping_listener.go](../../../backend/services/financial_account_service/financial_account_v1/custom_shipment_shipping_listener.go),
three subscriptions to one handler: `financial-account-custom-shipment-created|cost-updated|cancelled`, through the same
`postPaymentLegs`. A *Gudang bayar* parcel is never this listener's: the warehouse pays and is owed it back through Team
Balance (liability's `custom_shipment_fee`, from the handover). Built 2026-11-19 (backlog #88 P4).

```mermaid
sequenceDiagram
    participant B as Pub/Sub
    participant L as the listener
    participant DB as one transaction
    B->>L: CustomShipmentCreated, CostUpdated or Cancelled
    L->>L: a warehouse payer or nothing to post means claim only
    L->>DB: CLAIM the event id — a redelivery stops here
    L->>DB: lock the one or two accounts FOR UPDATE, in id order, ONE statement — each the selling team's
    L->>DB: post expense rows — two legs of a move share a group and name each other
    L-->>B: 200 acks, and any error NACKs and Pub/Sub redelivers
```

| event | posts |
| --- | --- |
| `CustomShipmentCreated`, team payer | `−amount` on `finance_account_id`, dated `created_at_unix` · *"Custom shipment #N shipping"* · nothing for 0 (the cost is optional at create) |
| `CustomShipmentCostUpdated`, same account (event id keyed by the cost revision) | `−(new − old)` — a lower cost comes back in · *"… shipping edited"* |
| `CustomShipmentCostUpdated`, old account 0 | the cost was 0 until this edit: `−new` on the new account |
| `CustomShipmentCostUpdated`, another account | `+old_amount` back on the old account, `−new_amount` on the new — one group · *"… moved to / from another account"*. A cost cleared to 0 is the old account's refund alone |
| `CustomShipmentCancelled`, team payer | `+amount` on the account that paid · *"Custom shipment #N shipping cancelled — money returned"* — nothing for 0 |
| a WAREHOUSE payer's Created or Cancelled | nothing, claimed — even if the event carried an account and a cost (logged): a *Gudang bayar* courier never leaves the team's account |

| case | what happens |
| --- | --- |
| the same event twice, even at once | posted once — the claim is the write (`TestCustomShipmentShipping_ARedeliveryPostsOnce`, `TestRace_CustomShipmentShipping_OneEventFourDeliveries`) |
| out of order | the same end balance — every event carries its own delta |
| an account missing, or not the selling team's (the warehouse's own included) | an error, never filed elsewhere — a dead letter, and the claim rolls back with it |
| no account on a cost above 0 (create or edit) | an error — inventory requires one; the listener does not trust that |
| a cancel with an amount and no account | nothing posts (acked, logged), as the transfer's |
| an archived account | posts — refusing would dead-letter money that moved |
| custom shipment 603 beside warehouse transfer 603 | two rows — the event ids are each source's own |
| beside transfer shipping and hand transfers on the same accounts | no deadlock — both lock in id order ([lock order](../../../audits/services/financial_account_service/concurrency/lock-order.md)) |
| the daily report | the `expense` column, as the transfer's — no new change type, no migration |
| *Custom Shipment Handed Over* | not this listener's — balance's courier charge; the event_type filters keep it out |
| performance | no new query: `postPaymentLegs` as the transfer's (perf `transfer_shipping_listener_perf_test.go`, 7 statements ≈2.3 ms) |

---

## FinancialAccountShopSet

`shop_id` arrives in the request, so the shop's service is asked first — `ShopAccessCheck` under the caller's
token, BEFORE the transaction, so no lock is held across the call. Another team's shop or a deleted one is
NotFound, and nothing is linked. Then the account is locked and the link upserted on `shop_id` — pointing a
shop here moves it off the account it named.

## The override stamp on the reads — the "by Root team" badge (built 2026-11-11)

[an-override-shows-a-platform-badge](../../business/user/context_decision.md#an-override-shows-a-platform-badge), accepted as
[the-override-badge-is-accepted-as-by-root-team](../../business/user/context_decision.md#the-override-badge-is-accepted-as-by-root-team):
every read a screen names a person from now carries the record's own `is_override` (stamped at the write by
`san_auth.IsOverride`, [an-override-is-stamped-in-every-service](../../business/user/context_decision.md#an-override-is-stamped-in-every-service)),
and the screen draws the shared `ActorName` / `RootTeamBadge` beside the person. Never sent by a caller; a row from
before the column reads false.

| read | field | read from | performance |
| --- | --- | --- | --- |
| `FinancialAccountLogList` (and the writes answering a log) | `FinancialAccountLog.is_override` (13) | `financial_account_logs.is_override`, same row | nil |
