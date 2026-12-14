# Decisions — the liability list

The owner's decisions about the **liability list** (`/liability`) — what teams owe each other. **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). These were recorded in
[technical/balance/team_balance_design_decision.md](../balance/team_balance_design_decision.md) first and moved here on 2026-10-02; each old heading there now points here.

| decision | what it settles |
| --- | --- |
| [the-summary-is-tiles-on-the-list](#the-summary-is-tiles-on-the-list) | *Summarize All Balance* is the **tiles on `/liability`** — and the totals must come from the SERVER, not the loaded page |
| [the-default-terms-row-is-a-dialog-on-the-list](#the-default-terms-row-is-a-dialog-on-the-list) | `counterparty_id = 0` is edited in a **dialog opened from the list**. ⚠ against recommendation. Fixes a live regression |
| [liability-is-its-own-menu-of-three](#liability-is-its-own-menu-of-three) | Kewajiban is its own group above Akun Keuangan: Pembayaran (every team, My Payment / Other Team Payment) · Piutang & Hutang (the team list) · Batas & Ketentuan (limits and their log, out of the team page). Owner B, against recommendation; design first |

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
