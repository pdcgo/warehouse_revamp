# Decisions — the liability list

The owner's decisions about the **liability list** (`/liability`) — what teams owe each other. **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). These were recorded in
[technical/balance/team_balance_design_decision.md](../balance/team_balance_design_decision.md) first and moved here on 2026-10-02; each old heading there now points here.

| decision | what it settles |
| --- | --- |
| [the-summary-is-tiles-on-the-list](#the-summary-is-tiles-on-the-list) | *Summarize All Balance* is the **tiles on `/liability`** — and the totals must come from the SERVER, not the loaded page |
| [the-default-terms-row-is-a-dialog-on-the-list](#the-default-terms-row-is-a-dialog-on-the-list) | `counterparty_id = 0` is edited in a **dialog opened from the list**. ⚠ against recommendation. Fixes a live regression |
| [liability-is-its-own-menu-of-three](#liability-is-its-own-menu-of-three) | Kewajiban is its own group above Akun Keuangan: Pembayaran (every team, My Payment / Other Team Payment) · Piutang & Hutang (the team list) · Batas & Ketentuan (limits and their log, out of the team page). Owner B, against recommendation; design first |
| [each-payment-tab-splits-by-status](#each-payment-tab-splits-by-status) | under My Payment and Other Team Payment, a second row of tabs: All · Accepted · Rejected · Cancelled — a mock first (owner, his own instruction, 2026-12-15) |
| [a-payment-opens-in-a-popup](#a-payment-opens-in-a-popup) | a payment's detail is a popup from its row, on both payment pages — on the owner's explicit ask (2026-12-15) |
| [the-liability-popups-pick-a-team-with-team-select](#the-liability-popups-pick-a-team-with-team-select) | A team in a liability popup (Atur Ketentuan, Buat Pembayaran) is picked with the shared **TeamSelect**, which gains an "only these teams" option; the one-off selects go |

## the-summary-is-tiles-on-the-list

> The owner, in chat — *"q7, tile on the list"*, answering [Q7](../balance/team_balance_design_clarify.md#question).

**The verdict.** *"Summarize All Balance"* is the **tiles on top of `/liability`**, not a screen of its
own. ✅ Closes as this file recommended.

§Frontend Requirements names **three requirements**, served by **two pages** — items 1 and 2 are one
screen read top to bottom.

```mermaid
flowchart TB
  subgraph L["/liability — one page, two requirements"]
    T["the four tiles — requirement 1"]
    R["the pair rows — requirement 2"]
  end
  T --> R
  R -->|"click a row"| D["/liability/:counterpartyId — requirement 3"]
```

### ⛔ It does not fix the tiles — it makes fixing them mandatory

[Critique 16](../balance/team_balance_design_clarify.md#critique) survives this answer intact, and the answer
raises its cost: a separate screen could have run its own whole-set query, while a tile sitting on a
**paginated** list is now permanently exposed to the list's page window.

Today three of the four reduce `rows` — one page of **20**, further narrowed client-side by the
search box. A creditor with 21 counterparties reads a headline total that omits the 21st, and turning
to page 2 changes the "total".

| tile | today | after |
| --- | --- | --- |
| Awaiting confirmation | ✅ **already whole-set** — `LiabilityPositionListResponse.awaiting_confirmation` | unchanged. It is the precedent for the other three |
| Total payable | ⛔ `rows.reduce(…)` over the loaded page | from the response |
| Total receivable | ⛔ `rows.reduce(…)` over the loaded page | from the response |
| Oldest unsettled | ⛔ `rows.sort(…)[0]` over the loaded page | from the response — **and it needs the counterparty id too**, because the tile renders that team's name beneath the day count |

### The spec

Three fields on `LiabilityPositionListResponse`, beside `awaiting_confirmation` — the whole-set
number that already ships, so both the shape and the precedent are the service's own:

| field | |
| --- | --- |
| `int64 total_receivable` | Σ of positive balances across **every** counterparty, not the page |
| `int64 total_payable` | Σ of negative balances, as a positive magnitude — the screen never renders a sign ([direction.ts](../../../frontend/src/features/liability/direction.ts)) |
| `uint64 oldest_unsettled_counterparty_id` | whose `oldest_unsettled_at_unix` is the smallest non-zero one, so the tile can name the team. The timestamp itself is read from that row |

⚠ **A `LiabilitySummary` RPC is refused** — a second round trip for numbers the list query already
touches every row of.

⚠ **The client-side search must stop narrowing the tiles.** It filters `positions` in the browser, so
leaving it in place makes the tiles disagree with the filter in a new way — the summary is *all*
balance by requirement, and a search box is not a scope.

### What it does NOT settle

The **80% warning** is a per-row badge, not a tile ([Q9](../balance/team_balance_design_clarify.md#question) is
still open on where the debtor's half lives). A tile that said *"3 teams near their limit"* would be a
fifth summary number nobody asked for.

✅ Built 2026-11-07 — the four tiles are the order list's `SummaryStrip` of `SummaryCard`s ([a-list-summary-is-the-order-lists-card-strip](context_decision.md#a-list-summary-is-the-order-lists-card-strip)), still read from the server's whole-set summary; the list pages with `GrowingPager`.

---

## the-default-terms-row-is-a-dialog-on-the-list

> The owner, in chat — *"q6, dedicated popup in list"*, answering [Q6](../balance/team_balance_design_clarify.md#question).

**The verdict.** The DEFAULT row — `counterparty_id = 0`, the terms applying to every team without
their own — is edited in a **dedicated dialog opened from `/liability`**.

⚠ **This closes against the recommendation**, which put the default on the creditor's own team
settings. The owner's answer keeps it one click from the rows it governs; the recommendation kept it
next to the other things a team configures about itself. Both were defensible and the placement is
now settled.

```mermaid
flowchart TB
  L["/liability — the pair list"]
  L -->|"toolbar action — Default Terms"| DLG["dialog: terms for any team without their own"]
  L -->|"click a row"| P["/liability/:counterpartyId"]
  P --> S["Terms section — this pair's override"]
  S -.->|"shows 'using the default' until overridden"| DLG
  X["/liability/0"]:::refused
  classDef refused stroke-dasharray: 4 4
```

### ✅ It needs no proto change, and no new route

Verified against the shipped contract — both halves already exist and are already reachable:

| | |
| --- | --- |
| read | `LiabilityTermsList` returns every terms row for the creditor, **default first** — [terms_list.go:21](../../../backend/services/liability_service/liability_v1/terms_list.go) orders by `counterparty_id ASC` precisely so it leads. The dialog takes the row where `counterparty_id == 0` |
| write | `LiabilityTermsSet` with `counterparty_id = 0` — the field carries no `gt = 0` constraint, and its comment already says *"0 sets the DEFAULT row"* |
| hooks | `useLiabilityTerms` / `useSetTerms` in [features/liability/queries.ts](../../../frontend/src/features/liability/queries.ts) — both exist, neither is called by a page today |

### The spec

| | |
| --- | --- |
| trigger | one toolbar action on `/liability`, beside the search — **not** a row, because the default is not a counterparty |
| body | `TermsEditDialog` with no `editing` counterparty and no `options` picker — the counterparty is fixed at 0 |
| wording | the dialog says *"terms for any team without their own"*. It must never read as *"terms for team 0"* |
| ⚠ file move | `TermsEditDialog` currently lives in [pages/liability-detail/components/](../../../frontend/src/features/liability/TermsEditDialog.tsx). A second page importing it makes it a domain component — it moves to **`features/liability/`**, per CLAUDE.md's placement rule. `CreditMeter` moves with it: the dialog imports `limitStateOf` from it |
| the pair section | shows the inherited value with a **"using the default"** marker until somebody overrides it — an exception to a rule should look like one |

### ⛔ A synthetic `/liability/0` route stays refused

It puts a page in the pair namespace for something that is not a pair, and every list row, breadcrumb
and back-link would special-case it. The dialog is what makes that route unnecessary.

### ⚠ It qualifies the decision above it, and the qualification is worth naming

[terms-live-on-the-pair-detail](../balance/team_balance_design_decision.md#terms-live-on-the-pair-detail) reasoned *"terms are read where the
pair is read"*. That rule has exactly one exception and this is it: the default has no pair, so it is
read where the **set of pairs** is read. Not a contradiction — that decision opened this question
itself — but the rule is now *"a pair's terms live on the pair, the default lives on the list"*, and
restating the shorter version elsewhere would be wrong.

### What it fixes

⛔ A **live regression**: the default row has been settable nowhere in the running app since the terms
list screen was deleted. §Balance Policy's threshold for every unconfigured team has required direct
database access.

🔄 2026-12-14 — the default row moves with the limits: it leads **Batas & Ketentuan**'s list (a dialog still opened from a list) instead of a toolbar action on `/liability`, now *Piutang & Hutang* — [liability-is-its-own-menu-of-three](#liability-is-its-own-menu-of-three).

🔄 *(2026-12-14)* The default row left the list with its *Default Terms* button: it is the FIRST row of Kewajiban ▸ **Batas & Ketentuan**, and its ⋯ *Ubah Ketentuan* opens the same pinned dialog (no picker, counterparty 0) — [liability-is-its-own-menu-of-three](#liability-is-its-own-menu-of-three), built #448.

---

## liability-is-its-own-menu-of-three

> Owner, in chat (2026-12-14), opening *"lets discuss about liability"*: *"1. Liability is Parent Menu in Finance group,
> it before accounts menu 2. Liability have 3 child menu - Payments - Receivable & Payable 3. payment have tab My
> Payment, and Other Team Payment"*. Asked which the third child is — **A** (recommended) the third is today's team list
> (*Saldo Tim*) and *Piutang & Hutang* a new list of every entry across all teams; **B** *Piutang & Hutang* IS today's
> team list, renamed, and the third is **Limits & Terms** — every team's debt limit and its change log, moved out of the
> team page; **C** only two children — he answered **"B"**, against my recommendation. Then: *"on that, send me propose
> design first"*.

**The verdict.** **Kewajiban** becomes its own group in *Keuangan*, **above Akun Keuangan**, with three children:
**Pembayaran** (a new page — payments with every team, tabs *My Payment* / *Other Team Payment*), **Piutang & Hutang**
(today's `/liability` team list, renamed) and **Batas & Ketentuan** (every team's limit and its change log, moved out of
the team page). A proposed design comes to him first; nothing goes live before his accept.

```
a selling team's manager                          a warehouse's manager
Keuangan                                          Keuangan
  Kewajiban ▸     Pembayaran (1)                    Kewajiban ▸     Pembayaran
                  Piutang & Hutang                                  Piutang & Hutang
                  Batas & Ketentuan                                 Batas & Ketentuan
  Akun Keuangan ▸ Daftar Akun                       Akun Keuangan ▸ Daftar Akun
                  Laporan Akun                                      Laporan Akun
                  Biaya                                             Biaya
  Penyelesaian ▸  Daftar · Laporan · Impor          Laporan
```

| | |
| --- | --- |
| the group | (owner) its own group, first in *Keuangan*, above Akun Keuangan. Akun Keuangan keeps Daftar Akun · Laporan Akun · Biaya |
| who | unchanged — both team types' managers (owner, admin), as [the-accounts-hold-what-moves-them](context_decision.md#the-accounts-hold-what-moves-them) gated it; a member sees no Kewajiban; the root team has none |
| Pembayaran | (owner) tabs *My Payment* (this team paid) and *Other Team Payment* (paid to this team). ⚠ my spec: every team at once — `LiabilityPaymentList` with `counterparty_id = 0` and `side` PAID / RECEIVED, already served; a Team column; the period filter; Accept / Reject on a pending *Other Team Payment* row and Cancel on our own pending row from the row menu, the same dialogs the team page uses; *Other Team Payment* opens first while something waits |
| the count | ⚠ my spec: the *N awaiting your confirmation* count moves from Kewajiban to Pembayaran, and rides the group while it is shut (the-accounts-hold-what-moves-them's rule) |
| Piutang & Hutang | (owner, B) today's team list — tiles, rows, search, a row opens the team page — under the new name. ⚠ my spec: its *Default Terms* action leaves for Batas & Ketentuan |
| Batas & Ketentuan | (owner, B) every team's limit and its change log. ⚠ my spec: the limits this team set — the default row first (*any team without their own*, [the-default-terms-row-is-a-dialog-on-the-list](#the-default-terms-row-is-a-dialog-on-the-list)), then each team's own row; edit and remove from the row menu, opening the centred `TermsEditDialog`; a button sets a limit for a team without one; a second tab, *Riwayat perubahan*, every team's limit changes (`LiabilityTermsHistoryList` with no counterparty — already served). The limits other teams set on THIS team stay where [the-debtor-sees-the-limits-set-on-it](../balance/team_balance_design_decision.md#the-debtor-sees-the-limits-set-on-it) shows them |
| the team page | (owner, B) loses its *Limit changes* and *Terms* tabs. ⚠ my spec: keeps All · Piutang · Hutang · Pembayaran saya · Pembayaran tim (that team's slice of the new pages) and its limit meter, so credit_limit.md's *limit shown on the team* still holds |
| the addresses | ⚠ my spec ([a-route-follows-its-menu-group](context_decision.md#a-route-follows-its-menu-group)): Piutang & Hutang stays `/liability` (every link to a team page keeps working), Pembayaran `/liability/payments`, Batas & Ketentuan `/liability/limits`; the team page stays `/liability/:counterpartyId` |
| the words | ⚠ my spec: en *Liability ▸ Payments · Receivable & Payable · Limits & Terms*, tabs *My Payment* / *Other Team Payment*; id *Kewajiban ▸ Pembayaran · Piutang & Hutang · Batas & Ketentuan*, tabs *Pembayaran Saya* / *Pembayaran Tim Lain* |
| the phone | ⚠ my spec: the More sheet carries the same group, as it carries Penyelesaian |
| acceptance | the balance thens (`docs/acceptances/balance/*.md`) are API calls — the move breaks none |

**Things to know.** B reverses [terms-live-on-the-pair-detail](../balance/team_balance_design_decision.md#terms-live-on-the-pair-detail)
(*"is section of pair detail"*): limits get a screen of their own again — a 🔄 line there. Both new pages read RPCs that
already list every team, so no backend change is expected; the prototype's README names any gap it finds.

⛔ Not built — backlog #448 (card t_aa0f60d5): PROTOTYPE first, shown to the owner before anything goes live.

🔄 *(2026-12-14)* **The prototype is accepted — owner *"A"*, as recommended**, to *"accept Kewajiban ▸ Pembayaran · Piutang & Hutang · Batas & Ketentuan as drawn? A (recommended) accept as drawn, AND the team page's two payment tabs take the new page's rows (Terima as the one step + ⋯ for Tolak / Batalkan, one table for both pages) · B accept as drawn, the team page's payment tabs keep today's inline Terima / Tolak / Batalkan buttons · C change something first"*, replying to the Storybook pictures `accepts/448/01…23` (BEFORE `90`). **Build live exactly as drawn**: the menu (01, 22, 23), Pembayaran (01–07), Piutang & Hutang (08–10), Batas & Ketentuan (11–18), the team page with five tabs and its limit meter (19–21). The prototype README's 19 *as drawn* rows (`frontend/src/pages/liability-list/stories/prototype/README.md` in the card worktree, copied to `accepts/448/README.md`) are the spec for every ⚠ row above. **Added by the A:** the team page's *Pembayaran saya* / *Pembayaran tim* tabs are drawn by the Pembayaran page's rows — one table for both: a waiting payment's **Terima** on the row (from 1440), its ⋯ *Terima* · *Tolak*; our own pending payment's ⋯ *Batalkan* — today's inline Terima / Tolak / Batalkan buttons go. No server change.

✅ Built 2026-12-14 — **live, as drawn** (#448, card t_aa0f60d5): Kewajiban is its own group, first in Keuangan above Akun Keuangan, for both team types' managers — **Pembayaran** `/liability/payments` (its waiting count rides it, and the group while shut), **Piutang & Hutang** `/liability` (the list renamed, no *Default Terms*), **Batas & Ketentuan** `/liability/limits` (`layouts/nav.ts` `liabilityFor`, `router.tsx`). Pembayaran (`pages/liability-payments/`) reads `LiabilityPaymentList` with `counterparty_id` 0 and side PAID / RECEIVED per tab (`features/liability/queries.ts` `useEveryTeamPayments`), opens on *Pembayaran Tim Lain* while something waits, the period in the address; Batas & Ketentuan (`pages/liability-limits/`) reads `LiabilityTermsList` (the default row first — ⚠ my spec: drawn as *Tanpa batas* when the team never set one, its dialog then creates it), `LiabilityPositionList` for *Terpakai* and `LiabilityTermsHistoryList` with no counterparty for *Riwayat perubahan*; edit/remove in the row's ⋯ into the centred TermsEditDialog. **One payment table for both pages** (owner A): `features/liability/PaymentRows.tsx` — Terima as the row's step from 1440 and on a phone, the ⋯ holding Terima · Tolak, and Batalkan on our own pending payment; the dialogs moved to `features/liability/` with it. The team page has five tabs and keeps its limit meter (`LimitYouSet`). No server change. Stories: *Pages/Every Team/Liability/Payments*, *…/Limits*, and the list / team page / sidebar stories updated.

🔄 *(2026-12-15)* Three things drawn in #448 change with the #452 accept ([each-payment-tab-splits-by-status](#each-payment-tab-splits-by-status), [a-payment-opens-in-a-popup](#a-payment-opens-in-a-popup)): Pembayaran **gets a record button** — *Buat Pembayaran* on *Pembayaran Saya* (it had none; recording stayed on the team page); a row click **opens the payment's popup** instead of the team page (the team name stays a link there); the two tabs are drawn **enclosed** over the new status row.

🔄 *(2026-12-15, later)* The team page gets its limit log back as **Perubahan batas** (Batas & Ketentuan keeps its every-team *Riwayat perubahan*) and lists no payments — [the-team-page-links-its-payments-to-pembayaran](../balance/team_balance_design_decision.md#the-team-page-links-its-payments-to-pembayaran).

✅ *(2026-12-15)* The three changes in the 🔄 line above are built live (#452): Buat Pembayaran on *Pembayaran Saya*, a row opening its popup, the enclosed tabs over the status row.

---

## each-payment-tab-splits-by-status

> Owner (Heri), in revamp_dev's desktop chat (2026-12-15): *"lets discuss about payment page"* — shown the page (two tabs, one period filter) and offered A (a full list: cards, a filter bar, Excel), B (Bayar from here) or C (point by point), he answered: **"create mock first, in my payment and other team payment, we have tab all, accepted, rejected, and cancel"** — his own instruction.

It refines [liability-is-its-own-menu-of-three](#liability-is-its-own-menu-of-three) — the page's two tabs, *My Payment* and *Other Team Payment*, stay.

**The verdict.** Under **each** of the two tabs, a second row of tabs by status: **Semua · Diterima · Ditolak · Dibatalkan**. A **mock** (Storybook) first, for his look; then live.

| point | rule |
| --- | --- |
| the tabs | owner: All · Accepted · Rejected · Cancelled, under both *Pembayaran Saya* and *Pembayaran Tim Lain* |
| All | ⚠ my spec: the default — every status, the waiting ones (*Menunggu*, recorded and not yet decided) included; his four tabs give waiting payments no tab of their own |
| the rest of the page | ⚠ my spec: unchanged — the table, Terima and ⋯, the period filter, the outer tab's waiting count, the row opening the team page |
| a status tab | ⚠ my spec: no count of its own; kept in the address; a change goes back to page 1; an empty one says so in its own words |
| how it filters | ⚠ my spec: on the server — a status filter on the payment list, so each tab is the server's own page |
| a phone | ⚠ my spec: the status tabs scroll sideways under the two tabs |

*(Not asked — the build's defaults: every ⚠ row above. The owner may change any of them at the mock's look.)*

⛔ **Not built — backlog #452** (card t_8094483c): the mock first, then the server's status filter and the page.

🔄 *(2026-12-15)* **And My Payment records a payment, in a modal.** Owner, right after: *"and in my payment, add feature add payment with show up with modal"* — his own instruction, in the same mock (backlog #452). It ends the page's *recording a payment stays on the team page* (a build default of [liability-is-its-own-menu-of-three](#liability-is-its-own-menu-of-three)); the team page keeps its own Bayar. ⚠ *my spec:* an **Add Payment** (*Tambah Pembayaran*) button on the *Pembayaran Saya* tab only; it opens a centred modal whose first field picks the **team** — only teams this team owes, each with what it owes (the server refuses any other) — then the team page's own payment form (amount, note, transfer slips), one component reused, never copied; saved, the payment appears at the top of *Pembayaran Saya* as waiting, and the other team's count rises; a team owed nothing reads *Tidak ada utang ke tim mana pun* with the button disabled; on a phone the modal is a bottom sheet.

🔄 *(2026-12-15)* **The button says Buat Pembayaran, not Tambah Pembayaran.** At the mock's look (`accepts/452/`, picture 01), the owner: *"in 1. not add payment but create payment"*. So the header button, the modal's title and its send button read **Buat Pembayaran** — the team page's own word for the same act. ⚠ *my spec:* in English **Create Payment**, his word, on both pages (the team page's *Make Payment* / *Make a Payment* change with it), so one act has one name.

🔄 *(2026-12-15)* **The mock is accepted — owner *"A"*, as recommended**, to *"Accept the mock as drawn? A (recommended): accept as drawn, all of it (status tabs, Buat Pembayaran in a modal, the payment popup on both pages, with the history as its 'recorded by whom' and the acts' full names at its foot) — the live build adds to the server: the status filter, the paying account's name, and who rejected or cancelled a payment and when (a liability_service migration). B: change something first. C: more pictures"*, replying to `accepts/452/01–18` (BEFORE `90`). **Build live exactly as drawn**, the README's *as drawn* rows (`accepts/452/README.md`) the spec for every ⚠ row above: *Semua · Diterima · Ditolak · Dibatalkan* under both tabs (Semua default, waiting ones included, no count, `?status=` kept across the two tabs, a change → page 1, each empty tab its own line); the two outer tabs **enclosed** over the underlined status row (the transfer list's precedent); **Buat Pembayaran** in the header left of the period, on *Pembayaran Saya* only, managers only (phone: a header ＋) — a modal whose first field is **Tim** (only the teams this one owes, *Utang Rp …* beside each, from the server), then the team page's own form, one component on both pages; recorded → a toast and the payment on top of *Semua* as *Menunggu*; owing nobody → the button off and *Tidak ada utang ke tim mana pun*; a phone draws it as a bottom sheet (the team page's too). Server: `LiabilityPaymentListFilter.status` and a positions filter for the pairs this team owes.

🔄 *(2026-12-15, later)* Pembayaran gains a **team filter** (the shared `TeamSelect`, `?team=`, kept across the tabs), set by the team page's two waiting-payment cards and by Buat Pembayaran's landing — [the-team-page-links-its-payments-to-pembayaran](../balance/team_balance_design_decision.md#the-team-page-links-its-payments-to-pembayaran).

🔄 *(2026-12-15, later)* **A fifth status tab, Menunggu** — owner *"A"*, as recommended, to *"Where do the waiting links land? The status tabs you chose are Semua · Diterima · Ditolak · Dibatalkan, with no tab for waiting payments. A (recommended): add a Menunggu tab — Semua · Menunggu · Diterima · Ditolak · Dibatalkan; both cards and Buat Pembayaran land on Menunggu plus the team · B: they land on Semua plus the team · C: a hidden waiting-only filter only the links set, shown as a removable chip"*. The status tabs are **Semua · Menunggu · Diterima · Ditolak · Dibatalkan** (Menunggu = recorded, not yet accepted, rejected or cancelled — `LIABILITY_PAYMENT_STATUS_RECORDED`), under both tabs; Semua stays the default and still includes the waiting ones; `?status=` as the others. ⚠ my spec: the outer tab's waiting count stays where it is. Built in #458 (on #452's four) — [the-team-page-links-its-payments-to-pembayaran](../balance/team_balance_design_decision.md#the-team-page-links-its-payments-to-pembayaran).

✅ *(2026-12-15)* **Built live, as drawn** (#452, card t_8094483c): Kewajiban ▸ Pembayaran draws *Semua · Diterima · Ditolak · Dibatalkan* under both enclosed tabs, kept in `?status=` (a change → page 1, each empty tab its own line), each tab the server's own page — `LiabilityPaymentListFilter.status` (UNSPECIFIED = every status; `paymentScope` in `payment_list.go`, so `page_info` counts the tab), sent by `useEveryTeamPayments`. **Buat Pembayaran** records for real: its *Tim* lists the server's owed teams — `LiabilityPositionListFilter.owed_only` (the pairs this team owes, by LiabilityPaymentRecord's own rule, before the page; `useOwedTeams`) — then the one form, `features/liability/MakePaymentDialog.tsx`, the team page's too and a bottom sheet on a phone on both pages. ⚠ my spec: while the owed teams load the button is off with no line, and a failed read leaves it off with no message. A pure index, `liability_payments_payer_status_idx` (liability 00017), serves *Pembayaran Saya*'s status tabs — Ditolak 25.2 → 2.1 ms on 200k payments, the writers within noise ([a-pure-index-is-added-without-asking](../architecture/context_decision.md#a-pure-index-is-added-without-asking)).

✅ Built 2026-12-15 (#458) — **Semua · Menunggu · Diterima · Ditolak · Dibatalkan** under both tabs (`features/liability/paymentStatusTabs.ts`; Menunggu asks the server for `RECORDED`, `?status=waiting`); the team filter (`?team=`) and the outer tab (`?tab=`) in the address, so the team page's links open the page where they point — [the-team-page-links-its-payments-to-pembayaran](../balance/team_balance_design_decision.md#the-team-page-links-its-payments-to-pembayaran).

---

## a-payment-opens-in-a-popup

> Owner (Heri), in revamp_dev's desktop chat (2026-12-15): *"are we have payment detail page proposed ?"* — told none was ever proposed (a payment's row opens the team page; who decided it, when, the rejection reason, the paying account and the ledger entry show nowhere) and offered A (a page `/liability/payments/:id`, its own mock after #452), B (the page in #452's mock) or C (not now), he answered: **"data in payment detail not to complex, use popup"** — his own instruction.

CLAUDE.md: *"A detail view is a PAGE, not a dialog … Only use a dialog for a detail view on an explicit ask."* This is that explicit ask.

**The verdict.** A payment's detail is a **popup**, opened from its row — on Kewajiban ▸ Pembayaran and on the team page's two payment items alike (one row component, `PaymentRows`). Drawn in #452's mock.

| point | rule |
| --- | --- |
| the form | owner: a popup, not a page — the data is small |
| what opens it | ⚠ my spec: a click on the payment's row (it opened the team page before); the row's **team name** stays a link to the team page; Terima and ⋯ on the row stop the click, as today |
| what it shows | ⚠ my spec: the amount and its status badge on top; who paid whom; the account it was paid from; recorded by whom and when; the note; the transfer slips, shown small, each opening full size; then a short timeline — recorded, then accepted / rejected / cancelled, each with who and when, and a rejection's reason |
| its acts | ⚠ my spec: the row's own acts at the popup's foot, by the same rules — *Terima* · *Tolak* on a payment waiting for this team, *Batalkan* on this team's own waiting payment; none on a decided one |
| a phone | ⚠ my spec: a bottom sheet |
| the data | ⚠ my spec: what the list's rows carry; a fact they lack (the decider, the reason) is added to the server's payment read, never guessed |

*(Not asked — the build's defaults: every ⚠ row above. The owner may change any of them at the mock's look.)*

⛔ **Not built — backlog #452** (card t_8094483c), drawn in its mock before the live build.

🔄 *(2026-12-15)* **The popup is accepted — owner *"A"*, as recommended**, in the same answer (*"Accept the mock as drawn? A (recommended): accept as drawn, all of it (status tabs, Buat Pembayaran in a modal, the payment popup on both pages, with the history as its 'recorded by whom' and the acts' full names at its foot) — the live build adds to the server: the status filter, the paying account's name, and who rejected or cancelled a payment and when (a liability_service migration). B: change something first. C: more pictures"*), replying to `accepts/452/19–27`. **Build live exactly as drawn**: a row click opens it on the Pembayaran page AND the team page's payment rows (one `PaymentDetailDialog`, mounted by `PaymentRows`); on Pembayaran the team NAME is a link to the team page; Terima, ⋯ and Bukti keep their own clicks. Top: the amount, its badge, *payer → creditor*. Facts: *Dibayar dari* (account name · number), *Catatan*, the slips at 64 px each opening full size (a PDF a tile). **Riwayat** is the *recorded by whom and when* — *Dicatat* with who and when, then the decision with who and when, or *Menunggu X menerimanya*; a refusal's reason in red. Foot: the row's acts by the same rules under their full names (*Tolak Pembayaran* · *Terima Pembayaran*, *Batalkan Pembayaran*), a decided payment *Tutup* only; an act closes the popup and opens that act's dialog. A phone: a bottom sheet, its acts as two halves. **Server:** the payment read gains the paying account's name, and who rejected or cancelled a payment and when — today only an acceptance is stamped (`payment_reject.go`, `payment_cancel.go` leave `confirmed_by` / `confirmed_at` empty), so a liability_service migration adds the decider's stamp for every decision (dev/e2e data only — nothing is deployed).

🔄 *(2026-12-15, later)* The team page stops listing payments ([the-team-page-links-its-payments-to-pembayaran](../balance/team_balance_design_decision.md#the-team-page-links-its-payments-to-pembayaran)), so after #458 the popup opens from **Pembayaran** only.

✅ *(2026-12-15)* **Built live, as drawn** (#452): every payment row on Pembayaran and on the team page opens `PaymentDetailDialog` (mounted by `PaymentRows`; on Pembayaran the team name is the link to the team page). Its facts are the server's: `LiabilityPayment.decided_by` / `decided_at_unix` / `decided_is_override`, stamped by accept, reject AND cancel in the same UPDATE as the status (liability migration 00016 — `confirmed_*` stays the acceptance's alone; confirmed rows backfilled, a payment refused or taken back before it shows its outcome with no name), and `from_account_name` / `from_account_number`, which `LiabilityPaymentList` reads from financial_account_service in-process, one `FinancialAccountByIds` per payer team (`AccountChecker.PaymentAccountLabels`, `cmd/app_development/liability_deps.go`). ⚠ my spec: the creditor now reads the payer's account name and number through this read (the accepted README's row 18); *Dibayar dari* shows the name alone when there is no number, *Tidak dicatat* for account 0, a muted — when the account has no name. ⚠ A received page of 50 rows from 50 payers costs 103 statements / 40.5 ms (`audits/services/liability_service/performances/LiabilityPaymentList.md`); its fix is the owner's to pick.

---

## the-liability-popups-pick-a-team-with-team-select

> Owner (Heri), in revamp_dev's desktop chat (2026-12-15): *"in set term popup, is team select use reusable
> component ?"* — told no (Atur Ketentuan draws a plain `NativeSelect` of names; #452's Buat Pembayaran its own
> `OwedTeamSelect`), because the shared `TeamSelect` reads every team and can only leave teams out, he answered **"A"**
> (as recommended) to *"A: give TeamSelect an 'only these teams' option and use it in both popups — Buat Pembayaran
> showing Utang Rp … beside each team through its per-team note; #452 does both · B: only Buat Pembayaran · C: leave
> both"*.

**The verdict.** A team picked in a liability popup is picked with the shared **`TeamSelect`**
(`components/teams/TeamSelect.tsx`) — searchable by name or code, each team with its type badge — never a one-off select.
`TeamSelect` gains an **"only these teams"** option for a list the page already knows.

| point | rule |
| --- | --- |
| the new option | ⚠ my spec: `onlyTeamIds?: bigint[]` — offers exactly those teams (in that order), their names and types read for those ids only, never the whole team list; an empty list offers nothing and says so; it composes with `excludeTeamIds` and `optionNote` |
| Atur Ketentuan | (owner) `TermsEditDialog`'s picker becomes `TeamSelect` with `onlyTeamIds` = the teams this one trades with that have no limit of their own; unchanged where no team is picked — Ubah on a team (fixed) and the default row (fixed at 0) |
| Buat Pembayaran | (owner) the *Tim* field becomes `TeamSelect` with `onlyTeamIds` = the teams this one owes (the server's owed-teams filter) and `optionNote` = *Utang Rp …*; `OwedTeamSelect` goes |
| inside a popup | ⚠ my spec: `portalled={false}`, as FinancialAccountSelect inside a dialog — a portalled list sits outside the dialog and cannot be clicked |
| the badge | ⚠ my spec: shown — the list mixes warehouses and selling teams |
| who builds it | #452, which is building the Buat Pembayaran dialog now, does both popups |

⛔ Not built — folded into backlog #452 (card t_8094483c).

✅ *(2026-12-15)* **Built** (#452): `TeamSelect` gains `onlyTeamIds` — exactly those teams, in the caller's order, named and typed by id (`useTeamsByIds`, never the team list); an empty list asks nothing and says *Tidak ada tim yang bisa dipilih*; it composes with `excludeTeamIds`, `teamTypes`, `leadingTeams` and `optionNote`, and a `testId` prop keeps each field's own id. Buat Pembayaran's *Tim* is TeamSelect over the owed teams, *Utang Rp …* beside each, inline in the modal; `OwedTeamSelect` is gone. Atur Ketentuan's picker is TeamSelect over the teams without their own limit, inline; its fixed modes are unchanged. ⚠ my spec: that picker starts empty (*Pilih tim*, Simpan off until a team is picked — the native select started on the first team) and no longer offers the default row, which is set from its own row on Batas & Ketentuan ([the-default-terms-row-is-a-dialog-on-the-list](#the-default-terms-row-is-a-dialog-on-the-list)). An option's test id is TeamSelect's own, `team-select-option-<code>`.
