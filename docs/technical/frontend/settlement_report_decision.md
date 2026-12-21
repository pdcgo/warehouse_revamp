# Decisions — the settlement report

The owner's decisions about the **settlement report** (`/settlement/report`). **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). These were recorded in
[settlement/context_decision.md](../../business/settlement/context_decision.md) first and moved here on 2026-10-02; each old heading there now points here.

| decision | what it settles |
| --- | --- |
| [the-report-headline-is-position-to-date](#the-report-headline-is-position-to-date) | the report's running figure is **Position to date**, and **Withdrawn** stands beside Received — *hidden cost* no longer names it |
| [the-shop-entries-page-is-accepted](#the-shop-entries-page-is-accepted) | Shop Entries — a shop's own settlement rows — is its own page in the Penyelesaian menu, opened from the report too | owner, as recommended | — |
| [a-shop-entry-reverses-inline](#a-shop-entry-reverses-inline) | a shop entry carries Reverse, behind a confirm, for the order ledger's reverse set | owner, as recommended | — |
| [shop-entries-search-the-reference](#shop-entries-search-the-reference) | Entri Toko has a search box over its Reference column — note, statement description and the line's order ref; rows, cards and pager follow it |
| [shop-entries-show-the-shop-balance](#shop-entries-show-the-shop-balance) | Entri Toko shows the shop balance — a Saldo column (each row's `shop_balance`) and a Saldo card (Σ `shop_settlements.last_balance` over the shops in the filter, every shop when none is picked) |
| [a-shop-entry-is-added-by-hand](#a-shop-entry-is-added-by-hand) | Entri Toko has Tambah Entri — the order page's form with a shop instead of an order and the 11 shop kinds; a Manual shop row the same people who Reverse may post |

## the-report-headline-is-position-to-date

> Chat *(owner, 2026-09-29)* — *"Rename + Withdrawn column"*, asked after
> [withdrawal-counts-in-the-position](../../business/settlement/context_decision.md#withdrawal-counts-in-the-position): the report's *Hidden cost to date* would
> read as roughly every sale from the first imported withdrawal.

**The verdict.** The report's running figure is labelled **Position to date** — what buyers paid, less everything the
platform moved, withdrawals included — and **Withdrawn** stands as its own figure beside *Received*. The window's
**Gap** still shows the platform's take. It is my recommendation.

```mermaid
flowchart LR
  M["SettlementMetric — one column per type"] --> S["Sales"]
  M --> R["Received — every movement but the sale and withdrawals"]
  M --> W["Withdrawn — the window's withdrawals"]
  S --> G["Gap — sales minus received, the take"]
  R --> G
  M --> P["Position to date — minus close_balance"]
```

### The spec

| figure | is |
| --- | --- |
| Sales | `−(initial_total + initial_total_cancel)` — unchanged |
| Received | every other type but `withdrawal` — `fund`, the fees, the adjustments, the reimbursements, `marketplace_program`, `other`, `system_adjustment` |
| Withdrawn 🆕 | `−withdrawal` — positive: money that went to the bank in the window |
| Gap · take rate | `sales − received` — unchanged |
| Position to date 🔄 | `−close_balance`, relabelled — was *Hidden cost to date*. Its hint: *what buyers paid, less everything the platform moved — withdrawals included* |

⚠ **It amends the label half of [hidden-cost-is-left-in-the-balance](../../business/settlement/context_decision.md#hidden-cost-is-left-in-the-balance)** — the
unitemised take is still in the balance, but the balance is no longer only that, so the screen stops calling it so.
[the-measure-is-sales-received-and-gap](../../business/settlement/context_decision.md#the-measure-is-sales-received-and-gap) stands: its three figures are
unchanged, and Withdrawn joins them.

---

## the-shop-entries-page-is-accepted

> In chat *(owner, 2026-11-07)* — *"A"*, as recommended, replying to the Storybook screenshots `settlement_direct/01…08` (`pages/settlement-shop-entries`, `features/settlement/shopEntriesPrototype.tsx`), asked with: where does it live — its own page in the menu and from the report, only from the report, or changes first?

**The verdict.** The prototype is the design for the rows addressed to a shop and no order ([an-entry-names-an-order-or-a-shop](../../business/settlement/context_decision.md#an-entry-names-an-order-or-a-shop)) — closing *"a wrong shop row — no screen — no RPC lists a shop's own rows yet"* of [an-upload-is-never-reverted](../../business/settlement/settlement_importer_decision.md#an-upload-is-never-reverted):

| | |
| --- | --- |
| where | its own route `/settlement/shop-entries`, **Entri Toko**, the fourth child of the *Penyelesaian* group ([the-sidebar-stays-short](context_decision.md#the-sidebar-stays-short)); and a **By shop** row of the report opens it on that shop with the report's dates |
| totals | Entries · Received · Withdrawn — withdrawals beside Received, not in it ([the-report-headline-is-position-to-date](#the-report-headline-is-position-to-date)) |
| filters | shop (closed shops badged), kind (the 11 shop-addressed kinds — never the sale or its cancel), and the **learned** day (`posted_on`, Jakarta days) so the list adds up to the report; in the URL |
| a row | the learned day (the other day under it when they differ) · the shop + marketplace · the kind in business words with *Import* / *Manual* · the reference (*no order found*, *2 live orders: #…*) · the statement it came from, linked to its import, and who uploaded it — or *Posted by hand* and who · the signed amount |
| a phone | a block per row, filters in a sheet |
| who | the settlement read set ([the-write-set-is-cs-and-up](../../business/settlement/context_decision.md#the-write-set-is-cs-and-up)); the menu line follows the list's and report's |

What a person may **do** on a row is asked next. ⚠ Not built.

✅ Built 2026-11-07 — `SettlementService.ShopSettlementEntryList` (settlement 00011 partial index), the statement asked of the importer in-process (`StatementLinesBySettlementLogIds`, importer 00005), names by the user read; `/settlement/shop-entries`, **Entri Toko** after Impor for the list's and report's audience (`nav.ts`), and the report's By shop rows open it with the report's window. The prototype gate is gone; e2e `the_shop_entries.spec.ts`. See [development_state/settlement/context.md](../../development_state/settlement/context.md#2026-11-07--shop-entries-built-backlog-23-and-the-reports-jakarta-window-36).

🔄 *(2026-12-07)* **A search over the Reference column** — [shop-entries-search-the-reference](#shop-entries-search-the-reference).

🔄 *(2026-12-07)* **A Saldo column and card** — [shop-entries-show-the-shop-balance](#shop-entries-show-the-shop-balance).

---

## a-shop-entry-reverses-inline

> In chat *(owner, 2026-11-07)* — *"A"*, as recommended, to: what may a person do with a row of [the-shop-entries-page-is-accepted](#the-shop-entries-page-is-accepted) — Reverse, read only, or Reverse plus *Move to Order*?

**The verdict.** Each row carries **Reverse**, behind a `ConfirmDialog` naming the row and its amount, for the **same people who reverse on the order page** ([the-ledger-shows-no-note-and-reverses-inline](order_settlement_decision.md#the-ledger-shows-no-note-and-reverses-inline), [the-write-set-is-cs-and-up](../../business/settlement/context_decision.md#the-write-set-is-cs-and-up)). A reverse writes the opposite row on the same shop ([a-correction-is-a-new-row](../../business/settlement/context_decision.md#a-correction-is-a-new-row)) — nothing is edited or deleted; a row already reversed shows so and offers no second Reverse. **Not now:** *Move to Order* for a no-order or two-orders line — later, its own step. ⚠ Not built.

✅ Built 2026-11-07 — Reverse on every row for the write set (not the admin team's monitor), behind a `ConfirmDialog` naming the kind, shop, day and amount; it posts SettlementPost of the opposite row keyed `reverse-<id>` — the order ledger's own write. SettlementPost now refuses a reversal that is not the reversed row's type and opposite amount, and a second reversal of a row (read under the account's lock — `TestRace_SettlementPost_AShopEntryIsReversedOnce`); a reversed row reads **Reversed**, dimmed, with no second Reverse.

🔄 *(2026-12-08)* **A shop entry can also be added by hand** — [a-shop-entry-is-added-by-hand](#a-shop-entry-is-added-by-hand).

---

## shop-entries-search-the-reference

> In chat *(owner, 2026-12-07)*, right after picking B on
> [a-shopee-row-books-the-kind-its-type-names](../../business/settlement/settlement_importer_decision.md#a-shopee-row-books-the-kind-its-type-names):
> *"add search that can search reference"*.

**The verdict.** Entri Toko gets a **search box** over its **Reference** column — what that column shows is what it
finds: a hand row's note, an imported or synced row's Shopee / TikTok description, and the order ref a statement line
carried (*Ref 2512… · no order found*, *… several orders*). It narrows the rows, the cards and the pager like the
shop and kind filters do.

### The spec

| | |
| --- | --- |
| what it matches | ⚠ my spec: the row's `note` (an imported row's note IS its statement description) and its statement line's order ref — case-insensitive, part of the text, trimmed; empty = no search |
| the cards | ⚠ my spec: Entries · Received · Withdrawn total only the searched rows, as the kind filter's do (acceptance *shop_entry* 7) |
| where it sits | ⚠ my spec: the filter row, first, as the order settlement list's search box (`OrderSettlementListFilter.q`, *Search order #, ref…*) — the same control, typed and debounced like it |
| the URL | ⚠ my spec: kept in the URL like the other filters (acceptance *shop_entry* 6 — kept after reload), and it starts the pager over |
| the read | ⚠ my spec: `ShopSettlementEntryListFilter.q`, answered by settlement — the order ref lives on the importer's line, so the builder picks the cheaper of asking the importer for the matching lines or carrying the ref on the posted row, and reports the measured cost |

✅ Built 2026-12-07 (#286) — `ShopSettlementEntryListFilter.q` (proto 5): the row's `note` or the order ref of the line that posted it to the shop (`no_order` / `several_orders`), case-insensitive, part of the text, trimmed; the ref is asked of the importer in-process (`SettlementLogIdsByOrderRef`, over its new partial index `uploaded_file_lines_shop_ref_idx`, importer 00007 — 640–700 → 52–71 ms at a year of lines, its writers within noise), so no `SettlementPost` caller changed. The count, Received, Withdrawn and the page follow it; on Entri Toko the order settlement list's `FilterSearch` first in the filter row (`shop-entries-search`), debounced, kept in the URL as `q`, counted in the filter bar and its Clear Filters, and the pager starts over. Figures: [audits/…/ShopSettlementEntryList.md](../../../audits/services/settlement_service/performances/ShopSettlementEntryList.md).

🔄 *(2026-12-10)* **Clear Filters asks one read on Entri Toko only — owner B** (against the recommendation A, every list). Owner (Heri), `revamp_dev`'s desktop chat: *"B"* — to *"#350: clearing filters sends a wasted read … with a search AND another filter set, Clear Filters clears the other filters at once, but the search box clears 0.25 s later, so the page asks the server twice … **A** (recommended): fix it everywhere … **B**: fix only Entri Toko, where it was found. **C**: leave it."* **The verdict:** on `settlement-shop-entries`, Clear Filters with a search and another filter set moves the read once — the cleared read, never the old search with the other filters cleared first; typing stays debounced as today. ⚠ my spec: the fix stays on this page (an empty search settles at once here); the ~20 other list screens with the same search box and a clear-all are left as they are — not checked, not changed, not to be raised again unless the owner asks.

✅ **Built 2026-12-10** (#350) — on Entri Toko (`pages/settlement-shop-entries`) the search the read asks is the page's own `useSearchRead`, no longer `lib/useDebounced`: a typed word still waits 250 ms for its pause, but an emptied box settles at once and resets what settled. Clear Filters with a search and a kind set now asks ONE read (`{q:'', kinds:[]}`), where it asked `{q:'dupe', kinds:[]}` first; a word typed straight after the clear is one read of the whole word, never the cleared word again. `lib/useDebounced` and every other screen are untouched. Stories `stories/Search.stories.tsx` *Clear Filters asks one read* · *Typing after a clear is still debounced* (three mutants killed: the plain debounce, no reset, no debounce).

🔄 *(2026-12-21, #501)* **Entri Toko's search settles in its box now — the page's own `useSearchRead` is gone** ([the-list-searches-settle-in-their-box-warehouse-first](../../development_lifecycle_decision.md#the-list-searches-settle-in-their-box-warehouse-first), owner A): the search is the shared `SettledSearch`, as on every list. The owner's B above still holds, now by the box itself: Clear Filters sets the empty word with the shop, kind and window in ONE change — the box shows it at once and hands nothing back — so the read moves once, to the cleared list (*Clear Filters asks one read* and *Typing after a clear is still debounced* pass unchanged; the box's settled-vs-typed guard dropped, or the page's word not shown, turns *Clear Filters asks one read* red). ⚠ my spec: an emptied box — its × or Backspace — settles after the same 250 ms pause as a typed word, as on every list, where `useSearchRead` asked the empty word at once; it is still one read.

---

## shop-entries-show-the-shop-balance

> In chat *(owner, 2026-12-07)*, asked why Entri Toko has no balance — A (a *Position to date* card, recommended),
> **B** (a *Saldo* column of each row's running balance plus a card), C (track the marketplace wallet): *"B, and when no
> shop filtering, we can run sum on it right ?"* — then defined what that balance is:
> [the-log-keeps-an-order-balance-and-a-shop-balance](../../business/settlement/context_decision.md#the-log-keeps-an-order-balance-and-a-shop-balance).
> **Against my recommendation** (A).

**The verdict.** Entri Toko shows the **shop balance** — the flow of money in the shop:

| | |
| --- | --- |
| the column | **Saldo** — each row's `shop_balance`, the shop's money after that row. ⚠ my spec: right of Amount; it moves between two shop entries when an order's money came in between them, which is the point |
| the card | **Saldo** beside Entries · Received · Withdrawn — Σ `shop_settlements.last_balance` over the shops in the filter; **every shop the person can read when no shop is picked** (the owner's sum). ⚠ my spec: today's balance — the kind, window and search filters narrow the rows, never this card, and its caption says so |
| all shops | each row's Saldo is its OWN shop's — rows of several shops never add up in the column |

✅ **Built 2026-12-07** (#289) — `ShopSettlementEntryListResponse.total_shop_balance` (6; settlement `shopBalanceTotal`, Σ `shop_settlements.last_balance` over the picked shop or the scope's shops, never the kind / window / search) and each row's `entry.shop_balance`; Entri Toko (`pages/settlement-shop-entries`) draws the **Saldo** column right of Amount (`shop-entry-balance-<id>`; on a phone the block's last line) and the **Saldo** card last in the strip (`shop-entries-balance-card` / `shop-entries-balance`; spans the last row on a phone), its line *Today, every shop* / *Today, this shop — not narrowed by kind, period or search*. Tests `TestShopSettlementEntryList_EachRowCarriesItsShopBalance` / `…TheBalanceIsTheShopsAccountsSummed` / `…TheFiltersNeverNarrowTheBalance`; stories `stories/Balance.stories.tsx`.

---

## a-shop-entry-is-added-by-hand

> In chat *(owner, 2026-12-08)*: *"can shop entries adjusted in our system ?"* — answered: Reverse only
> ([a-shop-entry-reverses-inline](#a-shop-entry-reverses-inline)); no screen adds one, though SettlementPost takes a
> shop-addressed MANUAL row. Offered **A** (a *Tambah Entri* on Entri Toko — the order page's form with a shop instead
> of an order and the 11 shop kinds), B (reverse only): *"A"*, as recommended.

**The verdict.** Entri Toko gets **Tambah Entri** — a person posts a shop entry by hand.

| | |
| --- | --- |
| where | ⚠ my spec: a **Tambah Entri** button in the page header ([the-add-action-stays-tambah-entri](order_settlement_decision.md#the-add-action-stays-tambah-entri)), for the same people who Reverse ([the-write-set-is-cs-and-up](../../business/settlement/context_decision.md#the-write-set-is-cs-and-up)) — never the admin team's monitor |
| the form | ⚠ my spec: the order page's `AddEntryDialog` — direction (money in / taken), amount, the day it belongs to, note — with a **shop** picker (the team's open shops; the filter's shop picked when there is one) in place of the order, and the kinds the **11 shop kinds** (`SHOP_ENTRY_KINDS` — never the sale or its cancel) |
| the write | `SettlementPost` with no order, source **Manual**, keyed as the order page keys a person's row; the person is its actor |
| after | the list, the cards and the Saldo read again; the row shows *Manual* · *Posted by hand* and who, and can be reversed like any other |
| a withdrawal by hand | ⚠ my spec: allowed — it is one of the 11; it reaches the financial account as an imported withdrawal does (the builder checks and reports) |

✅ **Built 2026-12-08** (#297) — Entri Toko's header carries **Tambah Entri** (`shop-entries-add`; an icon on a phone) for the people who Reverse — the write set, never the admin team's monitor. It opens the order page's own form, `AddEntryDialog`, moved to `features/settlement/` now that two pages use it: given a `shop` target it draws a shop picker first (`entry-shop` — `ShopSelect` over the team's open shops, the filter's shop picked when it is an open one) and the 11 `SHOP_ENTRY_KINDS` as its type list, and waits for its post — a refusal stays in the dialog in the server's words (`entry-refusal`); without it the form is the order page's, unchanged. The write is `usePostShopEntry` (`features/settlement/shopEntries.ts`): `SettlementPost` with order 0, source Manual, keyed `manual-<when>` as the order page keys a person's row; on success the list, the cards and the Saldo read again (Reverse's invalidation) and a toast names the shop. A hand withdrawal reaches the financial account as an imported one does: the withdrawal listener filters on the type alone, never the source. Stories `pages/settlement-shop-entries/stories/AddEntry.stories.tsx`.
