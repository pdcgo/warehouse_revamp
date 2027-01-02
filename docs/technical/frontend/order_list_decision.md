# Decisions — the order list

The owner's decisions about the selling team's **order list** (`/orders`) — its row, its tabs and its summary. **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). These were recorded in
[technical/order/design_decision.md](../order/design_decision.md) first and moved here on 2026-10-02;
each old heading there now points here.

| decision | what it settles |
| --- | --- |
| [status-colours-are-carried-over-verbatim](#status-colours-are-carried-over-verbatim) | every status keeps the hue it had, collisions included — 🔄 2026-12-30: The adjacent pale blues of the building are gone: packed is indigo and the new picked orange — [each-warehouse-step-has-its-own-hue](#each-warehouse-step-has-its-own-hue) |
| [the-row-shows-total-beli-and-total-mp](#the-row-shows-total-beli-and-total-mp) | two totals: what it cost us, and what the platform paid — it REPLACES an-order-total-is-goods-plus-fulfilment — 🔄 2027-01-02: the margin left *Total MP* for a column of its own, [the-margin-has-its-own-column](#the-margin-has-its-own-column) |
| [the-margin-is-mp-minus-total-beli](#the-margin-is-mp-minus-total-beli) | margin and its percentage are both measured against the MARKETPLACE price |
| [every-date-gets-its-own-column](#every-date-gets-its-own-column) | three dates, three columns — it REPLACES two-dates-and-two-totals-with-ours-leading |
| [a-filtered-status-shows-its-own-date](#a-filtered-status-shows-its-own-date) | the third date appears only under the tab it answers |
| [harga-beli-team-and-gudang-are-on-the-row](#harga-beli-team-and-gudang-are-on-the-row) | all three earn a place, none of them a column of its own |
| [the-action-menu-is-a-table-keyed-by-status](#the-action-menu-is-a-table-keyed-by-status) | what you can do to an order, per state, in one place |
| [a-deadline-is-loud-or-it-is-nothing](#a-deadline-is-loud-or-it-is-nothing) | four urgency bands, and an overdue order tints its whole row |
| [the-preview-became-the-order-list](#the-preview-became-the-order-list) | a seller's `/orders` IS this screen now — the preview page is gone |
| [the-summary-follows-the-tab](#the-summary-follows-the-tab) | All Status shows the piles; a status tab shows its own figures as cards; the measure line is gone. The cards fill the row again — 🔄 2027-01-02: a card leads with its transactions and opens its figures, [a-statistics-card-opens-its-figures](#a-statistics-card-opens-its-figures) |
| [root-reads-every-teams-orders](#root-reads-every-teams-orders) | a request scoped to the root team reads every team's orders: the list, its counts and order detail |
| [finish-order-on-a-return-waits-for-the-withdrawal](#finish-order-on-a-return-waits-for-the-withdrawal) | a `return` order's menu drops *Selesaikan Order* until settlement can show the withdrawal |
| [one-tab-per-status](#one-tab-per-status) | one tab per decided status plus All, in the status diagram's order; `return_completed` has its own — 🔄 2027-01-02: the warehouse's five are ONE tab with its own sub tabs, [the-warehouses-steps-are-one-tab](#the-warehouses-steps-are-one-tab); on a phone the statuses are pills, not a row that scrolls |
| [shipping-is-cyan-and-picked-is-sky](#shipping-is-cyan-and-picked-is-sky) | picked joins processed in sky; shipping, the handover, gets its own cyan — 🔄 2026-12-30: Shipping is teal, packed (the *picked* of this section) indigo, and the new picked orange — [each-warehouse-step-has-its-own-hue](#each-warehouse-step-has-its-own-hue) |
| [each-warehouse-step-has-its-own-hue](#each-warehouse-step-has-its-own-hue) | the building's four steps are told apart by colour: processed sky, picked orange, packed indigo, shipping teal |
| [pink-follows-retur-diterima-to-return-completed](#pink-follows-retur-diterima-to-return-completed) | return completed is pink, *Retur Diterima*'s colour; return is red |
| [the-order-import-moves-statuses-only](#the-order-import-moves-statuses-only) | the order list's Import moves statuses only; payouts and withdrawals come from Settlement Imports — 🔄 2027-01-02: the list has no Import now, [the-order-list-has-no-import](#the-order-list-has-no-import) |
| [the-seller-edits-the-resi-until-handover](#the-seller-edits-the-resi-until-handover) | Edit Resi is the seller's, on pending, processed and picked; it changes the number, the label file, or both; frozen from shipping |
| [the-seller-list-filters-by-warehouse](#the-seller-list-filters-by-warehouse) | one warehouse narrows the seller list and its tab counts; the warehouse's own list leaves it at any — 🔄 2027-01-02: on the strip, before the shop, [the-order-strip-is-search-warehouse-shop-and-person](#the-order-strip-is-search-warehouse-shop-and-person) |
| [the-date-filter-switches-created-or-platform](#the-date-filter-switches-created-or-platform) | the date filter reads created or the platform date, created by default; the tab counts follow it |
| [the-urgency-bands-are-6-and-24-hours](#the-urgency-bands-are-6-and-24-hours) | urgent within 6 hours, today within 24 — fixed, the same for every channel |
| [the-order-list-filters-by-seven-dates](#the-order-list-filters-by-seven-dates) | the date filter can mean Dibuat, Tanggal order, or the first entry into Diproses, Sudah diambil, Sudah diserahkan, Selesai or Retur; all seven reach the server *(since 2026-10-30)* |
| [the-status-tabs-carry-no-counts](#the-status-tabs-carry-no-counts) | the order list's status tabs carry no counts — how many sit in each status is the statistics' to say |
| [the-statistics-are-shut-and-read-when-opened](#the-statistics-are-shut-and-read-when-opened) | the statistics open shut on every visit, are read only once opened and then follow the filters; open or shut is page state, never kept. Its button's own row under the tabs is REPLACED by [a-statistics-button-ends-the-tab-row](context_decision.md#a-statistics-button-ends-the-tab-row) |
| [the-import-is-platform-then-shop-and-file-then-log](#the-import-is-platform-then-shop-and-file-then-log) | the Import dialog is three steps: the marketplace, then the shop and the file together, then the import's log — 🔄 2027-01-02: not on the list any more, [the-order-list-has-no-import](#the-order-list-has-no-import) |
| [an-orders-shop-is-fixed-from-the-list-row](#an-orders-shop-is-fixed-from-the-list-row) | the Pesanan row's Toko cell opens Ubah Toko in a popover (pick, confirm naming both), the row updated in place; same rules as the order page, whose dialog stays; none on the root team's list — 🔄 2027-01-02: from the row's ⋯, in the order page's own dialog, [ubah-toko-is-one-dialog](#ubah-toko-is-one-dialog) |
| [superseded-an-overdue-row-also-carries-a-red-left-line](#superseded-an-overdue-row-also-carries-a-red-left-line) | ⛔ WITHDRAWN 2026-12-02 (bands on Analytic only; the tint is enough) — ~~an overdue row keeps its red tint and gains a strong red line on its left edge, so it is never read as a rose band~~ |
| [the-order-tags-prototype-is-accepted](#the-order-tags-prototype-is-accepted) | order tags are accepted as drawn: chips + an any-of Tag filter on both order lists, a Tag box on both order pages and the pick page, admins' Kelola tag pesanan — 🔄 the pick page has no Tag box since 2026-12-01 ([the-pick-page-drops-the-tag-box-the-tags-decision-put-there](warehouse_order_pick_decision.md#the-pick-page-drops-the-tag-box-the-tags-decision-put-there)); 🔄 the warehouse's order page draws Catatan before Tag since 2026-12-01 ([notes-sit-above-tags](warehouse_order_detail_decision.md#notes-sit-above-tags)) |
| [jadikan-dikirim-and-selesaikan-order-confirm-first](#jadikan-dikirim-and-selesaikan-order-confirm-first) | Jadikan Dikirim and Selesaikan Order ask first — one centred confirm in the main tone naming the order and from → to as badges, on the Pesanan row, its ⋯ and the order page — 🔄 2027-01-02: the row has no step button; both are in its ⋯ and still ask first, [an-order-rows-acts-are-all-behind-its-dots](#an-order-rows-acts-are-all-behind-its-dots) |
| [the-warehouses-steps-are-one-tab](#the-warehouses-steps-are-one-tab) | the five statuses the warehouse works through are one tab, **Proses Gudang**, with a row of sub tabs under it; each carries the name the warehouse's own list gives it |
| [a-statistics-card-opens-its-figures](#a-statistics-card-opens-its-figures) | a statistics card leads with its transactions; a click opens its seven figures as lines, each copied as a bare number, with pills for the statuses inside it |
| [the-margin-has-its-own-column](#the-margin-has-its-own-column) | *Margin kotor* stands after *Total beli* and *Total MP*, its percentage a badge under it |
| [an-order-row-opens-the-products-ordered](#an-order-row-opens-the-products-ordered) | a **Unit** column after the parcel: *5 pcs*, which opens what was ordered |
| [an-order-rows-acts-are-all-behind-its-dots](#an-order-rows-acts-are-all-behind-its-dots) | no *Kirim* or *Selesai* on the row: *Aksi* is the ⋯ alone |
| [the-order-strip-is-search-warehouse-shop-and-person](#the-order-strip-is-search-warehouse-shop-and-person) | search · Gudang · Toko · Dibuat oleh · dates on the strip; marketplace, tags and the settlement account behind Filter |
| [an-order-without-settlement-reads-tanpa-settlement](#an-order-without-settlement-reads-tanpa-settlement) | the badge is two words, under the status |
| [the-order-list-has-no-import](#the-order-list-has-no-import) | *Impor* leaves the order list; its dialog stays in the code until settlement's part in the statuses is settled |
| [ubah-toko-is-one-dialog](#ubah-toko-is-one-dialog) | the list and the order page open the same *Ubah Toko*: a window on a desktop, a drawer from the bottom on a phone |
| [a-phone-reads-an-order-as-a-card](#a-phone-reads-an-order-as-a-card) | a tap opens the order, a hold its acts; the statuses are pills on as many rows as they need |

## status-colours-are-carried-over-verbatim

> Owner, in chat (2026-09-24): the old system's thirteen statuses with their colours, then — on each
> of the three collisions raised — *keep it*.

**The verdict.** The eight statuses take the old system's hues, folded the same way the statuses
were. Nothing was re-picked.

| status | hue | from |
| --- | --- | --- |
| `pending` | **amber** | `created` — Menunggu Diproses |
| `processed` | **sky** | `process` — Diproses Gudang, the umbrella |
| `shipped` | **blue** | `courrier_shipped` — Dikirim |
| `completed` | **green** | `completed` — Selesai |
| `problem` | **purple** | `problem` — Bermasalah |
| `lost` | **purple** | `return_problem` — Lost |
| `return` | **pink** | `return_completed` — Retur Diterima. 🔄 *(2026-10-21)* pink moved with its meaning to `return_completed`, and `return` is red — [pink-follows-retur-diterima-to-return-completed](#pink-follows-retur-diterima-to-return-completed) |
| `cancel` | **rose** | `cancel` — Batal |

**Why verbatim.** People have been reading these colours for years. A fresh palette would spend that
recognition to buy consistency nobody asked for.

### The three collisions, raised and accepted

Recorded so they are not "fixed" later by somebody who sees them as mistakes:

| | accepted because |
| --- | --- |
| `problem` and `lost` are **the same purple** | both say *something is not right*; the label carries which. ⚠ Two badges side by side in a table are not distinguishable by colour alone |
| `cancel` is **rose — the app's own accent**, worn by every primary button | the tone is shared, the step is not: a badge sits at `rose.100`, a button at `rose.600`. ⚠ A Cancelled badge beside a primary button reads as one family |
| `processed` (sky) and `shipped` (blue) are **adjacent pale blues** | they ARE adjacent — in the warehouse, then on the road. The same reasoning `OrderStatusBadge` already uses for picking and packed sharing orange |

### What had to change in the theme to write this honestly

`amber`, `sky`, `indigo` and `rose` were reachable only through `warning`, `info`, `primary` and
`brand`. CLAUDE.md says a status is written as a **hue** (an order's lifecycle step is its own example
of categorical colour) and never as a **role** — but the only spelling available was the role, so
colouring a status amber meant writing `warning`, and the day the warning tone moved a status nobody
thought was a warning would have moved with it.

The four ramps are now registered under their own names in
[theme.ts](../../../frontend/src/theme.ts) as well. Same ramps, no new colours —
`colorPalette="amber"` is a statement about the hue and `colorPalette="warning"` one about the role,
and they can no longer be confused.

```mermaid
flowchart LR
  R["one ramp — Tailwind amber"] --> A["colorPalette amber — a HUE, categorical"]
  R --> W["colorPalette warning — a ROLE, says 'careful'"]
  A --> S["order status"]
  W --> T["alerts, fields, toasts"]
```

🔄 *(2026-12-30)* The adjacent pale blues of the building are gone: packed is indigo and the new picked orange — [each-warehouse-step-has-its-own-hue](#each-warehouse-step-has-its-own-hue).

---

## the-row-shows-total-beli-and-total-mp

> Owner, in chat (2026-09-28): *"sistem lama total itu ada 2, total dari beli yang dimaksud adalah
> subtotal produk + biaya dan total dari mp"*.

⚠ **This REPLACES `an-order-total-is-goods-plus-fulfilment`.** That one read the earlier instruction
as *selling subtotal + fee* — a third figure that is neither of the owner's two totals, and the one a
margin cannot be taken from. There are **two** totals and they are opposite sides of the trade:

| | | in the contract |
| --- | --- | --- |
| **total beli** | `subtotal produk` (what the goods COST) `+ biaya` (the warehouse's fee) | `cogs` + a fee nothing carries |
| **total MP** | what the buyer paid the platform | `marketplace_total` |

```mermaid
flowchart LR
  C["cogs — what the goods cost"] --> B["TOTAL BELI"]
  F["biaya gudang"] --> B
  M["marketplace_total<br/>TOTAL MP"]
  M --> G["margin"]
  B --> G
```

⚠ **`Order.total` is on neither side.** It is `subtotal + shipping_cost` — our own quote plus postage
— and the row never reads it. See [the contradiction](../order/design_clarify.md#contradiction) for the four
sites that decision touched.

⚠ **The `biaya` half is a SAMPLE.** Nothing carries a warehouse fee per order: it is a liability row
keyed by `source_id = order id`, and `LiabilityLogListFilter` takes a counterparty and nothing else
(balance Q9). The cost half is real `cogs`; the fee is invented and the column carries a mark.

⚠ **A `cogs` of 0 makes the whole cell refuse.** It is UNKNOWN, not free (`order.proto`), so total
beli is an em-dash rather than a fee-only figure that would read as a suspiciously cheap order.

✅ *Built 2026-10-22:* the `biaya` half is the order's own frozen `warehouse_fee` (selling `00019`, step 3 of
[the-flat-rate-is-dropped-last](../../business/teams/warehouse/context_decision.md#the-flat-rate-is-dropped-last)) — the
sample and its `totalFee` mark are gone. An order placed before fees were frozen has none, and the cell refuses for it
exactly as for an unknown cost. The liability-filter route above was not needed: the owner's `orders` table carries the fee.

## the-margin-is-mp-minus-total-beli

> Owner, same message: *"persentase adalah dari margin ke harga mp, margin adalah harga mp - total
> beli"*.

```
margin     = harga MP − total beli
persentase = margin ÷ harga MP
```

**Three things follow, and each is a trap if it is missed:**

| | |
| --- | --- |
| the revenue is the PLATFORM's figure, not ours | dividing by our `subtotal` would flatter every discounted order |
| the fee is INSIDE the cost | leaving it out overstates every order by the whole warehouse bill |
| the percentage is of the REVENUE | `margin ÷ beli` is a mark-up — a different number that reads the same |

⚠ **It needs TWO facts, so it has TWO ways to be unknown** — and that broke the summary strip the
first time it was rendered. An order missing either one is unmeasurable, and the two absences are
unrelated: fixture 107 has no cost, 108 has no marketplace figure.

```mermaid
flowchart TD
  A{"cogs recorded?"} -->|no| U["unmeasurable"]
  A -->|yes| B{"marketplace_total recorded?"}
  B -->|no| U
  B -->|yes| M["margin = MP − beli"]
  U --> D["em-dash, and counted in the strip's note"]
```

**What it changed, beyond the cell:**

| | |
| --- | --- |
| the strip's unknown marker | `cost_unknown` → **`margin_unknown`**: counting only the cost left the strip claiming **Rp 780.384** where the rows beneath summed to **Rp 599.980** |
| the census columns the strip needs | Σ `subtotal` → **Σ `marketplace_total`**, plus **Σ fees** |
| *nilai belanja* on the strip | now total beli (cost + fees), so the strip and the Beli column mean the same thing by the same word |

⚠ **It contradicts the proto's own margin** — `margin = total − cogs − shipping_cost`, which measures
our quote against our cost and never looks at what the platform paid. One formula lives in
`features/orders/margin.ts` and both the strip and the row read it, so they cannot disagree.

⚠ **The strip still lands ~11% above the sum of its rows, and that is now a documented limit rather
than a bug to tune.** The census gives the sample Σ `total` and a count, so an excluded order can only
be charged the pile's average size — and the excluded one here (#108) is the largest of the nine. Only
the server knows the size of what it left out, which is the argument for making these columns real.

✅ *Built 2026-10-22:* the columns are real. `OrderStatusCount` carries `mp_value` (Σ `marketplace_total`), `cogs` and
`fees` (Σ `warehouse_fee`) over the MEASURABLE orders only — a cost, a marketplace figure AND a frozen fee — and
`margin_unknown`, how many it left out. The ~11% gap is gone with `summaryMock.ts`, and so is the `summaryCost` mark.
⚠ A third way to be unmeasurable joined the two above: a fee never priced.

🔄 *(2026-12-21)* Narrowed by [harga-jual-is-the-subtotal-when-the-order-has-its-deductions](../../business/settlement/context_decision.md#harga-jual-is-the-subtotal-when-the-order-has-its-deductions): *harga MP* is the order's Harga jual — its `sub_total` when it carries its marketplace breakdown, else `platform_total`. Server side built by #495 (OrderStat's `mp_value` and measurable test); the row's cell follows in #498.

## every-date-gets-its-own-column

> Owner, in chat (2026-09-28): *"tanggal bedakan saja columnnya"*.

⚠ **This REPLACES `two-dates-and-two-totals-with-ours-leading`.** The dates and the totals were stacked
two-to-a-cell with ours leading; three dates in one cell was the three-line row the owner rejected, and
each date answers a different question anyway.

| column | what it answers | real? |
| --- | --- | --- |
| **Dibuat** | when WE wrote the row — `created_at_unix`, and `oleh <nama>` under it | the date yes, the author no |
| **Tgl MP** | when the buyer ordered on the storefront | no field at all |
| **Tgl `<status>`** | when it entered the status being filtered | `OrderEvent` has the shape, the list never sends it |

**`oleh` stays paired with the created date** because it is the same event: who wrote it down, and when.
That is one fact read twice, which is exactly what the pairing rule allows.

✅ *Built 2026-10-22:* all three are real — **Tgl MP** is `platform_created_at_unix`
([platform-created-at-is-required-at-finalize](../../business/order/context_decision.md#platform-created-at-is-required-at-finalize)),
with the ship-by deadline under it; **Tgl `<status>`** is `status_at_unix`. The `mpDate` mark is gone.

⚠ **THE TWO ABSENCES ARE DIFFERENT, and the row must not conflate them:**

```mermaid
flowchart TD
  R{"order_external_ref_id"}
  R -->|"empty"| P["a PHONE order — no MP date, no MP total"]
  R -->|"set"| M{"marketplace_total"}
  M -->|"0"| N["a marketplace order nobody costed — MP date, NO MP total"]
  M -->|"greater than 0"| B["both"]
```

An empty reference means the order never came from a storefront; a `marketplace_total` of 0 means only
that nobody wrote down what the storefront took (`order.proto` — *0 = not recorded, not "sold for
nothing"*). Keying the DATE off the amount would hide a real order date on the strength of a missing
figure; fixture 108 is that case, kept deliberately.

## a-filtered-status-shows-its-own-date

> Owner: *"jika filter status aktif, akan ada tanggal sesuai perubannya kapan, misal saja dikirim
> selain 2 tanggal di atas ada juga tanggal dikirim"*.

A third line appears in the Dipesan cell **only while a status tab is selected**, reading
`<status> <date>`. "When did this ship" is a question you only ask while looking at shipped orders,
so carrying it on every tab would be a mostly-blank column.

⚠ **The shape exists and the list cannot read it.** `OrderEvent` is already `kind` + `at_unix`,
which is exactly this — but events are populated by `OrderDetail` only. The fix is not a new field,
it is the list carrying the one event the active filter asks about.

✅ *Built 2026-10-22:* `Order.status_at_unix` — when the order entered its CURRENT status, the newest
`order_timeline_logs` row moving it there, selected per page row (a correlated `MAX` on
`order_timeline_logs_order_idx`) and read off the timeline on a detail. Under a status tab every row is in that status,
so it answers the column; the `stageDate` mark is gone. 0 — shown as nothing — for an order whose move predates 00017,
which carried no history over.

## harga-beli-team-and-gudang-are-on-the-row

> Owner, in chat (2026-09-27): *"harga beli, team dan gudang? … 3nya diputuskan untuk ada"*.

All three are on the row, and none of them took a column of its own:

| fact | where it landed |
| --- | --- |
| harga beli | headline of the **Beli · Margin** cell — it IS total beli (cost + fees); the margin and the percent are its second line |
| team | the **first cell's headline** for any reader who is not a SELLING team — a warehouse, root or admin. Only a selling team owns shops, so only there does a shop name tell two rows apart |
| gudang | **its own column**, withheld when it is the reader's own building |

⚠ **A crew does not need its own name twenty times.** A warehouse's rows all ship from itself, so the
whole Gudang COLUMN is absent for that reader — the same rule that puts Tim in the Toko position
there.

⚠ **The row's owner and the shop FILTER are two questions, and they had one answer.** The filter is
offered to anyone but a warehouse (a deliberate earlier call); the COLUMN now follows "is this a
selling team", so root and admin get Team instead of a Shop column that would be blank on every row.

⚠ **"root bisa liat team" is NOT BUILDABLE TODAY.** `scopedOrders` is
`(team_id = ? OR warehouse_id = ?)` with no root bypass, so a reader in the root team matches neither
and sees an empty list — the column would be correct and the table empty. That is a server change,
not a column; it is open in the clarify file.

🔄 *(2026-10-19)* **Decided:** [root-reads-every-teams-orders](#root-reads-every-teams-orders). ✅ Built 2026-10-21.

## the-action-menu-is-a-table-keyed-by-status

> Owner, in chat (2026-09-28) — the per-status action list, given in the OLD status names.

The menu is a rendering of one table, so "what can I do to a returned order" is read rather than
traced through branches. Mapped onto the decided eight:

| stage | actions | built? |
| --- | --- | --- |
| pending | Batalkan Order · Edit Resi | cancel is real |
| processed | Edit Resi — **and at the handover step** — Jadikan Dikirim · Retur Barang · Selesaikan Order | ship is real, warehouse only |
| shipped | Retur Barang · Selesaikan Order | neither |
| completed | Edit Withdrawal | no |
| problem | Selesaikan Sengketa | no |
| return | Jadikan Lost · ~~Selesaikan Order (only when `wd_total` is above zero)~~ 🔄 *(2026-10-21)* dropped: [finish-order-on-a-return-waits-for-the-withdrawal](#finish-order-on-a-return-waits-for-the-withdrawal) | neither, and no `wd_total` |
| lost · cancel | — | the owner listed none, and both are ends |

**Two of the owner's rows fold into one stage**, and this is the only judgement call:

```mermaid
flowchart LR
  A["old — shipped, handed over"] --> B["new — processed, LAST STEP"]
  C["old — courrier_shipped, moving"] --> D["new — shipped"]
  B -.-> E["Jadikan Dikirim · Retur · Selesaikan"]
  D -.-> F["Retur · Selesaikan"]
```

⚠ **The step it needs has no enum value**, so the gate falls back to `PACKED` — the last
representable step before handover. A packed order that has not yet been handed to the courier is
offered "Jadikan Dikirim" one step early until the enum lands. Same cause as the four dead tabs, so
it carries the same mark rather than a new one.

⚠ **Six of the nine items do nothing yet**, and each says so twice: the ⚠ on the item, and a toast
naming the reason when it is pressed. A menu item that silently does nothing reads as a broken app
rather than an unfinished one.

## a-deadline-is-loud-or-it-is-nothing

> Owner, in chat (2026-09-28): *"sama jika order punya deadline aku ingin dia mencolok"*.

A ship-by deadline is not a date to look up — it is the app telling somebody to act, so it is the one
thing on this table allowed to shout.

| band | when | how it reads |
| --- | --- | --- |
| **overdue** | past | SOLID error badge, **and the whole row is tinted** |
| **urgent** | within 6 hours | SOLID warning badge |
| **today** | within 24 hours | quiet warning badge |
| **later** | beyond that | plain text, in the gray of any other date |

```mermaid
flowchart LR
  D["deadline"] --> O{"passed?"}
  O -->|yes| R["solid error + row tint"]
  O -->|no| S{"within 6h?"}
  S -->|yes| W["solid warning"]
  S -->|no| T{"within 24h?"}
  T -->|yes| Q["quiet warning"]
  T -->|no| P["plain gray"]
```

- **The row tint is the only whole-row colour on this table**, which is what keeps it meaning one
  specific thing. A badge in one column is visible; a tinted row is unmissable while scanning.
- **The colour is a ROLE, never a hue** — `error` / `warning`, so a palette change reaches it. This is
  also the one cell where those roles are earned: every other cell states a fact, this one raises an
  alarm.
- **It reads in hours under a day and days above it.** "4 hari lagi" is what somebody plans around;
  "97 jam lagi" is a number they would have to divide first.
- **A shipped, completed or cancelled order shows nothing.** The clock stops when the parcel leaves,
  and a column that stayed red on orders already out of the building is a column people learn to
  ignore.

⚠ **NOTHING CARRIES A DEADLINE.** Not `Order`, not `ShipmentChannel` (no lead time), and not
`OrderEvent`, which records what HAPPENED rather than what is due. The real thing this stands in for is
the marketplace's own ship-by clock, which is per storefront — so the field it needs is a deadline ON
the order, written when the order is imported.

⚠ **The two boundaries are a GUESS and should be the owner's** — 6 hours as "not for the next shift",
24 as "today's problem". They are named in one place (`deadlineMock`) so there is a single line to
change.

🔄 *(2026-12-02)* *The row tint is the only whole-row colour on this table* no longer holds — every table is banded rose ([a-statistic-table-is-banded-and-its-headings-bold](context_decision.md#a-statistic-table-is-banded-and-its-headings-bold)). The overdue row stays unmissable by a strong red line on its left edge as well as its tint: [an-overdue-row-also-carries-a-red-left-line](#superseded-an-overdue-row-also-carries-a-red-left-line).

🔄 *(2026-12-02, later)* *The row tint is the only whole-row colour on this table* holds again: the bands are on the Analytic page only ([a-statistic-table-is-banded-and-its-headings-bold](context_decision.md#a-statistic-table-is-banded-and-its-headings-bold), 🔄 + ✅ Built #225), and the red left line was withdrawn before it was built ([superseded-an-overdue-row-also-carries-a-red-left-line](#superseded-an-overdue-row-also-carries-a-red-left-line), owner *"A"*). An overdue row is its red tint, as built.

## the-preview-became-the-order-list

> Owner, in chat (2026-09-29): *"sudah bisa diterapkan ke order list aslinya"*.

The screen was built as `pages/orders-next/`, reachable only from Storybook, so it could be argued over
without touching the running app. It is now **`pages/orders/SellerOrders.tsx`**, on the `/orders` route
for a selling team, and the preview directory is deleted.

⚠ **A WAREHOUSE STILL GETS THE OLD LIST** — see [the-two-ends-are-two-screens](warehouse_order_list_decision.md#the-two-ends-are-two-screens).

| | |
| --- | --- |
| moved | the page as `SellerOrders.tsx` · `components/*` · `pending.ts` · `stages.ts` · `rowActions.ts` · the three mocks |
| kept | the old page as `WarehouseOrders.tsx`, with its `OrderStatRow` — untouched |
| new | `index.tsx`, a picker: team type chooses which |

⚠ **THE OLD SCREEN'S TESTS CAME ACROSS, NOT ITS CODE.** Twenty-five `play()` rules already described
what an order list must do — a warehouse sees another team's order, a tab narrows the table but never
the counts, an empty search says *nothing matched* rather than *no orders*, the drafts tab leaves. Those
are facts about the screen, not about its markup, so they were re-pointed at the new one rather than
rewritten. Eight failed on the move and each failure named a real change:

| failed because | now |
| --- | --- |
| `orders-stat-*` | the strip is `order-summary-row-<stage>` |
| `orders-tab-count-placed` · `orders-tab-packed` · `orders-tab-cancelled` | the owner's eight: `pending` · `processed` · `cancel` |
| `orders-clear-filters` | the shared FilterBar's own `orders-filters-clear` |
| clicking the customer's name to open a row | Penerima is off the row — it clicks the date cell |

⚠ **AND ONE FAILURE WAS NOT A RENAME.** *"The status tab narrows to one stage of the crew's work"*
asserted that choosing Diproses hides the pending orders. It does not, and cannot: the owner folded four
steps into one status while `OrderListFilter.status` takes exactly one enum value. That became
`DiprosesCountsButOnlyAStepCanNarrow` — **the `statusSet` mark written as an assertion**, so the day a
single `PROCESSED` value lands it fails and the step filter's reason for existing is re-read.

⚠ It was written on the warehouse's stories and MOVED to the seller's when the warehouse list reverted.
Worth saying plainly: restoring a file quietly takes its tests with it, and this one was the only thing
holding that gap down.

⚠ **THE PENDING MARKS CAME WITH IT.** Fourteen entries in `pages/orders/pending.ts`, on a screen people
now actually use — which is the point: the marks exist so a live screen can say what it cannot do yet
rather than quietly lying about it.

## the-summary-follows-the-tab

> Owner, in chat (2026-09-30): *"statistik untuk setiap status cuma ada di all status … ukuran statnya sebelumnya
> 9 bisa penuh 1 layar besar, sekarang kok jadi lebih kecil, kalau sudah masuk ke filter status kecuali draft,
> tampilkan statistiknya dengan nilai tx item dsb, jadi yang bawahnya bisa dihilangkan"*.

```mermaid
flowchart LR
  T{"tab"} -->|"All Status"| P["Total + one card per status"]
  T -->|"Pending … Cancelled"| M["7 cards — value, Tx, items, UPT, ATV, purchase value, gross margin"]
  T -->|"Drafts"| D["the drafts page's own 3 cards"]
  P --> N["cost-unknown note, when some orders lack a cost"]
  M --> N
```

| | before | after |
| --- | --- | --- |
| All Status | 9 pile cards + a measure line for the total | 9 pile cards |
| a status tab | the same 9 pile cards + a measure line for that status | that status's 7 figures as cards |
| measure line | under the cards, always | **gone** — on a status tab its measures are the cards |
| grid | `auto-fill` (one round) — cards shrank on a large screen | `auto-fit` again — the cards fill the row |

- **It replaces** the rule the code carried as *"nothing appears or disappears when the tab changes"*. What made
  that rule matter — two different layouts — does not recur: both states draw the same `SummaryCard`.
- ⚠ **Reverses half of [the-draft-cards-are-the-order-list-cards](order_draft_decision.md#the-draft-cards-are-the-order-list-cards).**
  With `auto-fit` the drafts page's three cards fill the row, so a draft card is no longer the width of an order
  card. The shape is shared; the width follows how many cards share the row, on every tab alike.
- The cost-unknown note stays, under whichever strip is showing.

✅ *Built 2026-10-22:* every card's figure is the server's — `OrderStatusCount.item_count` (Σ line quantity over the
pile) gives the items and UPT, and the margin's inputs come from the same census. The `summaryItems` and
`summaryCost` marks are gone. ⚠ `item_count` is a correlated sum per order in scope and audits 🔴 at 50 000 orders
(190 ms) — [OrderStat.md](../../../audits/services/selling_service/performances/OrderStat.md); its fix is an open
question because it reopens [the-warehouse-row-fills-from-shop-and-user-by-ids](warehouse_order_list_decision.md#the-warehouse-row-fills-from-shop-and-user-by-ids).

---

## root-reads-every-teams-orders

> Owner, in chat (2026-10-19): *"yes, follow your recomendation"* — to
> [technical order Q6](../order/design_clarify.md#question), *"does a root or admin reader see every team's orders in the
> order list?"*. As recommended.

**The verdict.** A request scoped to the **root team** reads **every team's** orders, in the list, its counts and order
detail. Only ROOT and ADMIN hold that scope, so this is no new permission: it's the rule the settlement reports already use
([isRootScope](../../../backend/services/settlement_service/settlement_v1/analytic_shared.go)). Every other team is unchanged.

```mermaid
flowchart LR
  Q{"the request's team"} -->|"team 1 - root"| A["every team's orders, with the Team column"]
  Q -->|"any other team"| B["team_id or warehouse_id = that team - unchanged"]
```

**The spec.**

| | |
| --- | --- |
| the rule | `team_id` = the root team means no team filter |
| where | `scopedOrders`, so the list and `OrderStat` stay one set of orders, and order detail's lookup |
| who | ROOT and ADMIN in the root team, the only ones the interceptor lets hold that scope |
| any other team | `(team_id = ? OR warehouse_id = ?)`, as today |
| the screen | the Team column ([harga-beli-team-and-gudang-are-on-the-row](#harga-beli-team-and-gudang-are-on-the-row)) gets its rows |
| ✅ built *(2026-10-21)* | `readsEveryTeam` in [order_list.go](../../../backend/services/selling_service/selling_v1/order_list.go), used by `scopedOrders` (list, stat, creator picker) and [order_detail.go](../../../backend/services/selling_service/selling_v1/order_detail.go). Pinned by `TestOrderList_TheRootTeamReadsEveryTeam` |

---

## finish-order-on-a-return-waits-for-the-withdrawal

> Owner, in chat (2026-10-21): *"okay, i follow your recomendation"* — to *"does the order list keep Selesaikan Order on an
> order in `return`?"*, the last row of
> [the-order-menu-and-the-status-move-disagree-after-the-handover](../../business/order/context_clarify.md#the-order-menu-and-the-status-move-disagree-after-the-handover).
> As recommended.

**The verdict.** A `return` order's menu **drops *Selesaikan Order***. It needed the withdrawal figure (`wd_total`), which
settlement doesn't have yet, and the status diagram has no `return → completed`. When settlement can show an order's
withdrawal, the edge and the item come back together.

```mermaid
flowchart LR
  R["an order in return"] --> L["Jadikan Lost - return to lost"]
  R --> A["the warehouse's accept - return to return_completed"]
  R -.->|"later, with the withdrawal figure"| C["Selesaikan Order - return to completed"]
```

**The spec.**

| | |
| --- | --- |
| the `return` row of the menu | *Jadikan Lost* only |
| *Selesaikan Order* on `return` | removed |
| when it comes back | once settlement shows an order's withdrawal, with `return → completed` added to the status diagram in the same change |
| the other rows | unchanged ([the-action-menu-is-a-table-keyed-by-status](#the-action-menu-is-a-table-keyed-by-status)) |
| ✅ built *(2026-10-21)* | the `return` row of [rowActions.ts](../../../frontend/src/features/orders/rowActions.ts) is *Jadikan Lost* only |

---

## one-tab-per-status

> Owner, in chat (2026-10-21): *"yes, i follow your recomendation"* — to *"which tabs does the order list show, and does
> `return_completed` get its own?"*, the last point of
> [the-warehouse-steps-rule-met-the-return-status](../../business/order/context_clarify.md#the-warehouse-steps-rule-met-the-return-status).
> As recommended.

**The verdict.** The order list shows **one tab per status, plus *All***, in the status diagram's order
([the-status-move-is-the-only-journey](../../business/order/context_decision.md#the-status-move-is-the-only-journey)).
`return_completed` has its own tab beside `return`. Statuses are never grouped, because each is a different queue with a
different person acting on it.

```mermaid
flowchart LR
  A["All"] --> P["pending"] --> PR["processed"] --> PK["picked"] --> SH["shipping"] --> SD["shipped"] --> C["completed"]
  C --> PB["problem"] --> L["lost"] --> R["return"] --> RC["return_completed"] --> X["cancel"]
```

**The spec.**

| | |
| --- | --- |
| the tabs | All · pending · processed · picked · shipping · shipped · completed · problem · lost · return · return_completed · cancel |
| *All* | shows every pile at once ([the-summary-follows-the-tab](#the-summary-follows-the-tab)) |
| a phone | the tab row scrolls sideways |
| the warehouse's own list | keeps its own tabs ([the-warehouse-tabs-are-the-processed-steps](warehouse_order_list_decision.md#the-warehouse-tabs-are-the-processed-steps)) |
| ✅ built *(2026-10-21)* | the proto `OrderStatus` carries the eleven (00015 migrated every order), [statusTabs.ts](../../../frontend/src/features/orders/statusTabs.ts) and `StageTabs` draw one tab each in one row that scrolls sideways, and the step filter under Diproses is gone |

---

## shipping-is-cyan-and-picked-is-sky

> Owner, in chat (2026-10-21): *"i follow your recomendation"* — to *"what colour are picked, shipping and return completed?"*,
> the three statuses [status-colours-are-carried-over-verbatim](#status-colours-are-carried-over-verbatim) never coloured. As
> recommended, which changed my own build: it had put shipping in sky too.

**The verdict.** **Picked** is **sky**, with processed: both are the order inside the building. **Shipping** is **cyan**, its own
hue: the goods have been handed to the courier and left. Return completed is settled by
[pink-follows-retur-diterima-to-return-completed](#pink-follows-retur-diterima-to-return-completed).

```mermaid
flowchart LR
  P["pending - amber"] --> PR["processed - sky"] --> PK["picked - sky"] --> SH["shipping - cyan"] --> SD["shipped - blue"] --> C["completed - green"]
```

**The spec.**

| | |
| --- | --- |
| picked | `sky`, the same as processed. The label tells the two apart |
| shipping | `cyan`. In the *All* list, *has it left us?* is what the crew scans for, so it must not look like an order still on the shelf |
| the order of hues | sky → cyan → blue runs in journey order: in the building, handed over, on the road |
| where | the one map `ORDER_STATUSES` in [OrderStatusBadge.tsx](../../../frontend/src/components/badges/OrderStatusBadge.tsx). The tabs, the stepper and the timeline all read it |
| ✅ built *(2026-10-21)* | shipping moved from sky to cyan. Storybook: *Components/Badges/OrderStatusBadge → All Statuses* |

🔄 *(2026-12-30)* Shipping is teal, packed (the *picked* of this section) indigo, and the new picked orange — [each-warehouse-step-has-its-own-hue](#each-warehouse-step-has-its-own-hue).

---

## each-warehouse-step-has-its-own-hue

> Owner, 2026-12-30 — as understood: most of the status colours looked the same, so they are to be told apart.

```mermaid
flowchart LR
  P["pending - amber"] --> A["processed - sky"] --> K["picked - orange"] --> S["packed - indigo"] --> H["shipping - teal"] --> D["shipped - blue"] --> C["completed - green"]
```

| status | hue | was |
| --- | --- | --- |
| `processed` | sky | sky |
| `picked`, new | orange | — |
| `packed` | indigo | sky, as `processed` |
| `shipping` | teal | cyan, beside sky |

| | |
| --- | --- |
| why these | in the warehouse's list all four stand in one column, and the badge's colour is what the crew reads first. No two steps in a row are near each other |
| unchanged | pending amber, shipped blue, completed green, and the ways off: problem and lost purple, return red, return completed pink, cancel rose |
| the hues' own pair | orange is beside pending's amber on the wheel; processed stands between them |
| where | the one map `ORDER_STATUSES` in [OrderStatusBadge.tsx](../../../frontend/src/components/badges/OrderStatusBadge.tsx), read by the tabs, the cards, the pills, the stepper and the timeline |
| built | Storybook: *Components/Badges/OrderStatusBadge → All Statuses*, which also checks the seven differ |

**What it replaces.** The hues of picked and shipping in
[shipping-is-cyan-and-picked-is-sky](#shipping-is-cyan-and-picked-is-sky). The status itself is
[picked-stands-between-confirmed-and-packed](warehouse_order_list_decision.md#picked-stands-between-confirmed-and-packed).

---

## pink-follows-retur-diterima-to-return-completed

> Owner, in chat (2026-10-21): *"yes a"* — to *"pink is your colour for Retur Diterima. Should it stay on return, or move to
> return completed, which is what Retur Diterima now means?"*, option A. As recommended. Raised because the build had already
> made this move **without asking**, and my first question reported return as the owner's red when the record says pink.

**The verdict.** **Return completed** is **pink**, *Retur Diterima*'s colour, carried over verbatim to the status that now means
it ([the-accept-is-the-status-return-completed](../../business/order/context_decision.md#the-accept-is-the-status-return-completed)).
**Return** (claimed, the parcel on its way back, nothing settled) is **red**.

```mermaid
flowchart LR
  OLD["Retur Diterima - pink"] -->|"2026-09-24, eight statuses"| R1["return"]
  OLD -->|"2026-10-21, after return_completed split off"| RC["return_completed - pink"]
  R2["return - claimed, coming back"] --> RED["red"]
```

**The spec.**

| | |
| --- | --- |
| return completed | `pink`. Its timeline row is pink too, as an ending |
| return | `red` |
| the near pair | return's red sits next to cancel's rose: the same kind of accepted near-neighbours as processed's sky and shipped's blue. The label carries which |
| what it amends | the `return` row of [status-colours-are-carried-over-verbatim](#status-colours-are-carried-over-verbatim). The rule there still holds: pink went where its meaning went |
| ✅ built *(2026-10-21)* | already so in [OrderStatusBadge.tsx](../../../frontend/src/components/badges/OrderStatusBadge.tsx); its comment no longer calls it a proposal |

---

## the-order-import-moves-statuses-only

> Owner, in chat (2026-10-21): *"okay, i follow your recomendation"* — to *"the order list's Import promises to move each order
> to the marketplace's status AND to record the payout against the order. The payout is what Settlement Imports already does.
> Keep the payout promise?"*. As recommended: drop it.

**The verdict.** The order list's **Import** reads the marketplace's **order export** and moves statuses — nothing else. Money
always comes from the marketplace's **statement**, through **Settlement Imports**: each order's payout and fees onto its
settlement, each wallet → bank withdrawal onto the shop
([withdrawal-is-a-settlement-type](../../business/settlement/context_decision.md#withdrawal-is-a-settlement-type)). One file,
one job, and no payout can be posted from two screens.

```mermaid
flowchart LR
  OE["the marketplace's order export"] --> OI["Orders - Import"] --> S["each order's status"]
  ST["the marketplace's statement"] --> SI["Settlement Imports"] --> P["payouts and fees - per order"]
  SI --> W["withdrawals - per shop"]
```

**The spec.**

| | |
| --- | --- |
| the dialog | keeps *"each order it names is moved to the status the marketplace reports"*. The payout line is gone, and in its place: *payouts and withdrawals are not read from this file — import the statement on Settlement Imports* |
| why not both | the importer refuses a repeated row only by the row's key from the statement. A payout read from a different file would carry a different key and be posted twice |
| the `withdrawal` pending entry | **stays** — it no longer explains the dialog, but it still explains a completed order's **Edit Withdrawal**: settlement records withdrawals per shop, so an order still has no withdrawal figure ([finish-order-on-a-return-waits-for-the-withdrawal](#finish-order-on-a-return-waits-for-the-withdrawal) waits on the same figure). The strip stays at 12 |
| 🔄 *(2026-10-26)* | the `withdrawal` entry and *Edit Withdrawal* go — [no-withdrawal-is-typed-on-an-order](order_detail_decision.md#no-withdrawal-is-typed-on-an-order) |
| the status half | still not built, and which marketplace status maps to which of ours is not decided |
| 🔄 *(2026-10-29)* | the mapping is decided: only customer service's moves after handover, the rest listed with its reason — [the-import-moves-only-after-handover](../order/design_decision.md#the-import-moves-only-after-handover). Still not built |
| 🔄 ✅ *(2026-10-30)* | the status half is built for Shopee and TikTok — [the-order-import-is-one-rpc-per-platform](../order/design_decision.md#the-order-import-is-one-rpc-per-platform) |
| ✅ built *(2026-10-21)* | the dialog line in [ImportOrdersDialog.tsx](../../../frontend/src/pages/orders/components/ImportOrdersDialog.tsx). The stale reasons found with it — the list's Export and Withdrawal, the order detail's Withdrawal — now say what is true |

---

## the-seller-edits-the-resi-until-handover

> Owner, in chat (2026-10-22): *"choose first option, but we can edit receipt text or receipt file only"* — to
> [technical order Q5](../order/design_clarify.md#question), *"who may change an order's tracking number after it is
> placed?"*, against my option *"seller, until handover — the number and the label file replaced together"*. Taken, with
> one change: the two are edited **independently**.

**The verdict.** *Edit Resi* is the **selling team's** action, offered while the parcel is still in the building —
`pending`, `processed`, `picked`. It changes the tracking number (`receipt_code`), the label file (`receipt`), or both, and
nothing else on the order. From `shipping` on it is gone: the courier has scanned that number, so a different one is a
different parcel, not an edit.

```mermaid
flowchart LR
  P["pending"] --> E["Edit Resi - the number, the file, or both"]
  R["processed"] --> E
  K["picked"] --> E
  E --> T["a timeline row - the old and the new"]
  S["shipping and after"] -.->|"no Edit Resi"| X["frozen - the courier's record"]
```

**The spec.**

| | |
| --- | --- |
| who | the order's selling team. The warehouse does not edit it — the marketplace issues the number on the seller's label |
| when | `pending`, `processed`, `picked`. The server refuses from `shipping` on, and on `cancel` |
| what | `receipt_code`, `receipt`, or both — each optional, each on its own. No other field rides on this edit |
| the record | each edit writes an `order_timeline_logs` row with the status unchanged and a note naming the old and the new value |
| the menu | [the-action-menu-is-a-table-keyed-by-status](#the-action-menu-is-a-table-keyed-by-status)'s Edit Resi rows, plus `picked`, which that table predates |
| ⚠ not decided here | a number changed without its file (or the reverse) can leave the two disagreeing, and a label scan matches on the number ([a-label-scan-reads-the-ref-or-the-receipt](../../business/inventory/order_decision.md#a-label-scan-reads-the-ref-or-the-receipt)). Whether the edit warns when they differ is open |
| not built | `receipt_code` is written at create only (selling `00018`, uncommitted) |
| ✅ built *(2026-10-29)* | `OrderReceiptUpdate` ([order_receipt_update.go](../../../backend/services/selling_service/selling_v1/order_receipt_update.go)): `team_id` is the selling team (the warehouse reads NotFound), `optional receipt_code` and `receipt` each changed on its own, at least one required. The order is read `FOR UPDATE`, so an edit racing the handover either lands first or is refused — proved by `TestInterleave_OrderReceiptUpdate_WaitsForTheHandover`. A request naming only what is already there writes nothing. The dialog is [EditReceiptDialog.tsx](../../../frontend/src/features/orders/EditReceiptDialog.tsx), opened from the list's kebab and the detail's buttons through `useOrderActions`, and it sends only what changed |
| ⚠ my reading, not asked | **the record is a NOTE row** (no status, from `selling`), reading `Resi: JNE-OLD → JNE-NEW · Label: old.pdf → new.pdf`, `—` for an empty side. *"The status unchanged"* was not taken as a row INTO the current status: that would reset the list's status date (`Order.status_at_unix`) on every edit. The note text is the server's, in neither language's sentence form, because a note row is shown as written |
| 🔄 *(2026-10-29)* | [rowActions.ts](../../../frontend/src/features/orders/rowActions.ts) offered Edit Resi to **either** end; it is now the selling team's only, as **who** above says. No warning is shown when the number and the file disagree, which stays open as written above |

🔄 *(2026-11-20)* An edit made after the warehouse printed the label now also tells the warehouse: a *Cetak ulang label* badge on its row and pick page until the next print — [a-changed-label-asks-the-warehouse-to-reprint](../../business/inventory/order_decision.md#a-changed-label-asks-the-warehouse-to-reprint).

✅ **Built 2026-11-20 (backlog #98).** A change stamps `orders.receipt_changed_at` (selling `00054`) — a request that changes nothing stamps nothing — and the dialog says so in one line (`edit-receipt-reprint-hint`) when the label was already printed (`Order.label_printed_at_unix`); a marked parcel is refused at the handover ([a-parcel-marked-for-reprint-is-not-handed-over](../../business/inventory/order_decision.md#a-parcel-marked-for-reprint-is-not-handed-over)).

🔄 *(2026-12-09)* Edit Resi also opens from San Warehouse Extension's side panel — *Unggah Resi* / *Ganti Resi* on the order card of an order before handover (owner A): [the-panel-uploads-the-label-file](san_warehouse_extension_decision.md#the-panel-uploads-the-label-file), #337.

---

## the-seller-list-filters-by-warehouse

> Owner, in chat (2026-10-22): *"Keep as built"* — to *"the seller's order list gets a Warehouse filter (one warehouse,
> and the tab counts follow it). Keep it as built?"*. As recommended. It was built before it was asked; this records it.

**The verdict.** A selling team can narrow its order list to the orders leaving **one warehouse** — *"what is waiting at
Gudang Pusat"*. The tab counts follow the same filter, so the tabs total what the table shows.

```mermaid
flowchart LR
  F["seller list - Warehouse filter"] --> L["OrderListFilter.warehouse_id"]
  F --> S["OrderStatFilter.warehouse_id"]
  L --> R["the rows"]
  S --> C["the tab counts - the same population"]
```

**The spec.**

| | |
| --- | --- |
| the field | `warehouse_id` on `OrderListFilter` and `OrderStatFilter` — the order's own `warehouse_id`. `0` = any |
| the warehouse's own list | leaves it at `0`: its scope already narrows the list to the orders it ships, and naming another warehouse matches nothing |
| the mark | `warehouseFilter` on [pages/orders/pending.ts](../../../frontend/src/pages/orders/pending.ts) goes when the screen reads it |

---

## the-date-filter-switches-created-or-platform

> Owner, in chat (2026-10-22): *"Switch, default created"* — to *"which date does the order list's date filter use, now
> that every order has both?"*. As recommended. Follows
> [platform-created-at-is-required-at-finalize](../../business/order/context_decision.md#platform-created-at-is-required-at-finalize).

**The verdict.** The order list's date filter has a switch: **created** (when we wrote the row) or **platform date**
(when the buyer ordered on the storefront). It starts on **created**. *"What came in today"* and *"the buyers' Saturday
orders"* are both answerable, and they are different questions.

```mermaid
flowchart LR
  S{"date filter - which date"} -->|"created - the default"| C["orders.created_at"]
  S -->|"platform date"| P["orders.platform_created_at"]
  C --> R["the rows and the tab counts"]
  P --> R
```

**The spec.**

| | |
| --- | --- |
| the switch | beside the date range: *Dibuat* · *Tgl MP*. Default *Dibuat* |
| the counts | `OrderStatFilter` takes the same choice, so the tabs total what the table shows |
| the contract | the filter's from/to range plus which date it reads — the created range that exists today, generalised |
| every order has both | `platform_created_at` is required at finalize, so filtering on it hides no order |
| ✅ built *(2026-10-22)* | `OrderDateField date_field` on `OrderListFilter` (12) and `OrderStatFilter` (11): `UNSPECIFIED`/`CREATED` read `created_at`, `PLATFORM_CREATED` reads `platform_created_at`, applied in `scopedOrders` so the rows and the tab counts read the same date. The seller list's DateRangePicker carries the *Dibuat · Tgl MP* segment, *Dibuat* by default; Clear puts it back. ⚠ An order placed before `00020` has no platform date and never matches a Tgl MP window |

---

## the-urgency-bands-are-6-and-24-hours

> Owner, in chat (2026-10-22): *"Fixed 6h and 24h"* — to [technical order Q9](../order/design_clarify.md#question),
> *"where do the deadline's urgency boundaries come from?"*, against my earlier *from the channel*. As re-recommended.

**The verdict.** The two boundaries of [a-deadline-is-loud-or-it-is-nothing](#a-deadline-is-loud-or-it-is-nothing) are
**fixed**: urgent within **6 hours** (before the next shift), today within **24 hours**. Urgency is how long the warehouse
has left, not which courier carries it — an instant order due in 3 hours is urgent, and reads so.

```mermaid
flowchart LR
  D["platform_shipment_deadline"] --> O{"time left"}
  O -->|"passed"| R["overdue - solid error, the row tinted"]
  O -->|"under 6h"| W["urgent - solid warning"]
  O -->|"under 24h"| Q["today - quiet warning"]
  O -->|"more"| P["plain gray"]
```

**The spec.**

| | |
| --- | --- |
| the constants | 6 h and 24 h, named once in the frontend — no setting, no per-channel field |
| the deadline | `platform_shipment_deadline` ([the-shipment-deadline-is-the-platforms-and-optional](../../business/order/context_decision.md#the-shipment-deadline-is-the-platforms-and-optional)); empty = no band |
| ⚠ supersedes | the guess note under [a-deadline-is-loud-or-it-is-nothing](#a-deadline-is-loud-or-it-is-nothing) — the values are now the owner's |
| ✅ built *(2026-10-22)* | `URGENT_WITHIN_HOURS = 6` and `TODAY_WITHIN_HOURS = 24` in [features/orders/deadline.ts](../../../frontend/src/features/orders/deadline.ts), which replaced `deadlineMock.ts`; the badge reads the order's own `platform_shipment_deadline_unix` through `orderDeadline`. The `deadline` marks are gone from the order list, the warehouse list and the order detail |

---

## the-order-list-filters-by-seven-dates

> Owner, in chat (2026-10-23): *"di order list, filter tanggal bisa saja by tipe tanggal dari timeline"*, then, of the dates
> an order has: *"created_at, order date seperti di form bisa dan per status"* — and *"oke, begitu saja"* to a short status
> list, dated by the first entry into each, picked inside the range panel
> ([a-date-type-is-picked-inside-the-range-panel](context_decision.md#a-date-type-is-picked-inside-the-range-panel)).

```mermaid
flowchart LR
  P["the range panel - Tanggal row"] --> C["Dibuat"]
  P --> M["Tanggal order ⚠"]
  P --> S["Diproses · Sudah diambil · Sudah diserahkan · Selesai · Retur ⚠"]
  C --> W["the window is sent - created_at"]
  M --> N["no window is sent - the list is not narrowed"]
  S --> N
  S --> K["the extra date column dates that status"]
```

| | |
| --- | --- |
| the types | **Dibuat** (`created_at`), **Tanggal order** (the date the form asks for), and the first entry into **Diproses, Sudah diambil, Sudah diserahkan, Selesai, Retur** — the statuses a person asks *when* about. Menunggu, Dikirim, Bermasalah, Hilang, Retur diterima and Batal are left out: seven pills already wrap twice |
| a status's date | the FIRST time the order entered it — an order bounced back into Diproses keeps the day it was first processed |
| what reaches the server | **Dibuat only.** `OrderListFilter` dates `created_at` and nothing else, so any other type sends **no window** — the list is honestly unnarrowed rather than narrowed by the wrong date while the trigger names the right one |
| the ⚠ | one pending entry, `dateType` (dropped), on all six pills: the order date needs a field (`mpDate`), the status dates need the filter to read the timeline (`stageDate`) |
| the date column | a status type gets the *Tgl {status}* column (sampled, `stageDate`), as a status tab already did; with Dibuat or Tanggal order — both columns already — it follows the tab |
| the URL | `?date=<type>`, default `created` ([a-lists-filters-live-in-the-url](context_decision.md#a-lists-filters-live-in-the-url)); Hapus Filter puts it back to Dibuat. A type with no window is not counted as a filter — it narrows nothing |
| ✅ built *(2026-10-23)* | [SellerOrders.tsx](../../../frontend/src/pages/orders/SellerOrders.tsx), the story `AStatusDateIsOfferedButNarrowsNothingYet` |
| 🔄 ⚠ stale *(found 2026-10-30)* | *"what reaches the server: Dibuat only"* was already wrong when written: Tanggal order had reached it since the day before ([the-date-filter-switches-created-or-platform](#the-date-filter-switches-created-or-platform)), and the code sent both. A row written against the code of an earlier day, not today's |
| 🔄 ✅ built *(2026-10-30)* | **all seven reach the server.** `OrderDateField` gained `ENTERED_PROCESSED`, `_PICKED`, `_SHIPPING`, `_COMPLETED`, `_RETURN`. `scopedOrders` narrows by the first `order_timeline_logs` row into the status, so the list, its statistics and the export read the same set. Each row carries `date_entered_at_unix`, the date the column shows, whether or not the order is still in that status. The `dateType` pending entry and its ⚠ are gone; the story is now `AStatusDateNarrowsByItsFirstEntry`. ⚠ The window reads every team's timeline until an index on `(status, created_at)` exists — proposed, not added ([OrderList audit, finding 5](../../../audits/services/selling_service/performances/OrderList.md#5-a-status-date-window-seq-scans-the-timeline-)) |
| 🔄 ✅ built *(2026-12-31, #579 — built, e2e pending: the tester tests it next)* | **the ⚠ above is settled: the index exists.** Selling `00067` adds `order_timeline_logs_status_created_idx (status, created_at)` (the owner's A to *the timeline index (open since October)?*, its write cost measured first). A week of each of the seven status dates, 60 000 orders / 160 000 timeline rows: OrderList 53–209 → 6–16 ms, OrderStat 24–46 → 0.5–5.5 ms; the 100-order batch move pays +1.6 µs a timeline row (~1 %). Nothing on the screen changes — the same orders, sooner ([Measured with the index](../../../audits/services/selling_service/performances/OrderList.md#measured-with-the-index-2026-12-31)) |

## the-status-tabs-carry-no-counts

> Owner, in chat (2026-10-23), on the order list: *"tabs gaada angkanya"*.

```
before   Semua Status 9 · Menunggu 2 · Diproses 3 · …      a census read on every visit, for twelve badges
after    Semua Status · Menunggu · Diproses · …            the tab picks a status, and only that
```

| | |
| --- | --- |
| the tabs | the label alone — no count badge on any of the twelve |
| how many per status | the statistics' piles, once opened ([the-statistics-are-shut-and-read-when-opened](#the-statistics-are-shut-and-read-when-opened)) |
| why | the counts were the one reason the census was read on every visit and every filter change; without them the page costs the list alone |
| the warehouse's list | keeps its counted tabs ([warehouse_order_list_decision.md](warehouse_order_list_decision.md)) — said of the seller's list only |
| ✅ built *(2026-10-23)* | `StageTabs` takes no `count`; the e2e read the counts off the opened strip |

## the-statistics-are-shut-and-read-when-opened

> Owner, in chat (2026-10-23), on the order list: *"statistic collapsed default, tidak panggil api dari awal, saat masuk ke
> page dan baru panggil api dan reaktif saat dibuka, tidak simpan statenya, state cuma di halaman"*.

```mermaid
stateDiagram-v2
  [*] --> Shut: entering the page - no census read
  Shut --> Open: Statistik
  Open --> Open: a filter or the tab changes - read again
  Open --> Shut: Statistik
  Shut --> [*]: leaving - nothing kept
```

| | |
| --- | --- |
| the control | a **Statistik** button with its chart icon and a chevron, under the status tabs; the strip opens below it |
| entering the page | shut, and **OrderStat is not asked** — only the list is read |
| opened | the census is read (a skeleton of cards until it lands) and then follows the filter bar and the tab, as the list does |
| shut again | the strip unmounts and the read stops |
| where open/shut lives | **page state only** — not the URL, not storage; every visit opens shut, a refresh included |
| the ⚠ marks | the strip's two (`summaryCost`, `summaryItems`) show only while it is open; the folded summary at the top still lists them |
| ✅ built *(2026-10-23)* | [SellerOrders.tsx](../../../frontend/src/pages/orders/SellerOrders.tsx) (`useOrderStat` gained `enabled`), the story `TheStatisticsAreShutAndUnreadUntilOpened` counts the census calls |

## the-import-is-platform-then-shop-and-file-then-log

> Owner, in chat (2026-10-30): *"step 1 choose platform, step 2. ShopSelect and file, step 3. log result"* — to *"should
> the dialog's first step be the shop rather than the marketplace?"*, asked because the import matches a row on shop + ref
> ([the-import-moves-only-after-handover](../order/design_decision.md#the-import-moves-only-after-handover)) and the
> dialog never asked for a shop. Not as recommended: the marketplace stays first, and the shop joins the file.

**The verdict.** Three steps. The **marketplace** says which sheet this is, the **shop and the file** together say whose
orders it names, and the **log** says what the import did with each row.

```mermaid
stateDiagram-v2
  [*] --> Marketplace
  Marketplace --> ShopAndFile: a marketplace picked
  ShopAndFile --> Marketplace: Another Marketplace - the shop and the file are dropped
  ShopAndFile --> Log: Import - a shop of that marketplace and a file
  Log --> [*]: Close
```

| | |
| --- | --- |
| step 1 | the marketplace grid, every marketplace offered, as before |
| step 2 | `ShopSelect` narrowed to the picked marketplace, above the file's drop zone. **Import** waits for both |
| step 3 | the log: a bar while the rows are read, the three counts (moved, already there, not applied), the first not-applied rows with their reasons, and every line behind *Show Log* — the settlement import's progress view, said for orders |
| going back | *Another Marketplace* drops the shop with the file: a shop of the old marketplace is not a shop of the new one |
| ⚠ until the import is built | *my reading, not asked:* **Import** opens step 3 on one error line — nothing was read — and never on a sample result, because a log that says *moved 41* after a click reads as done. The designed log is reviewed in the story `Pages/Orders/OrderImportLog` |
| ✅ built *(2026-10-30)* | [ImportOrdersDialog.tsx](../../../frontend/src/pages/orders/components/ImportOrdersDialog.tsx), [OrderImportLog.tsx](../../../frontend/src/pages/orders/components/OrderImportLog.tsx), and a story for each |
| 🔄 *(2026-10-30, the same day)* | the ⚠ row above is spent: Import now runs the real stream ([the-order-import-is-one-rpc-per-platform](../order/design_decision.md#the-order-import-is-one-rpc-per-platform)). Shopee and TikTok are read; a marketplace with no reader says *not yet* at step 2, in place of the shop and the file. Closing the dialog mid-import stops the log, not the import |

---

## the-order-tags-prototype-is-accepted

> Owner (Heri), in chat (2026-11-20): *"A"*, as recommended — to the design accept of backlog #100, order tags (Storybook `Pages/Order/SellerOrderListPage/Tags`, `Pages/Warehouse/PickQueuePage/Tags`, `Pages/Order/OrderDetailPage/Tags`, `Pages/Order/PickOrderPage/Tags`; screenshots `01_proposed_seller_list_chips_desktop` … `18_proposed_seller_detail_phone`, today's two lists last as BEFORE): A approve as drawn; B approve with changes. The rules: [orders-have-their-own-tag-list](../../business/order/context_decision.md#orders-have-their-own-tag-list) with its 🔄 lines; the design it follows: [the-restock-tags-prototype-is-accepted](restock_decision.md#the-restock-tags-prototype-is-accepted).

**The verdict.** The prototype is the design to build:

| part | as accepted |
| --- | --- |
| seller's order list | a **Tag** column after Toko / Tim, before the dates (two chips + `+N`, two lines at most, system first); the **Tag filter** after *Semua toko* — several tags, **any of** them, in the address (`?tag=1,2`), cleared by Hapus Filter; on a phone in the Filter sheet |
| warehouse's order list | a **Tag** column right after Status; the Tag filter beside the courier filter; a line of chips per phone block |
| order pages | a **Tag** box on the seller's order detail (own nav item, before Catatan), on the warehouse's order detail (Info tab, before Catatan) **and on the pick page** (before Catatan — the page the warehouse list and Scan Label open) |
| tagging | add from the orders' own list, *Buat tag*, one name = one tag (no twin), × on a tag — every role but a monitor, both sides, every status; restock tags never offered |
| admins (Root / Administrator) | *Buat tag sistem*, take a system tag off, **Kelola tag pesanan** — rename (a taken name refused) and delete (the confirm says how many orders it comes off); no app-owned order tags, so nothing is locked |
| what the filter narrows | in the build, inside the order list's one server-side scope: the rows, the warehouse's tab counts, the seller's Statistik and Ekspor alike (as `restockListScope`); the export gains a Tag column |
| width | fits today's lists at 1440 px with the sidebar open; the seller list with a status-date column goes 10–20 px over and scrolls in its box, as accepted for restocks |

**What it does NOT settle:** nothing open. Not drawn and not built: tags on the order form, drafts and the import. ⛔ Not built — backlog #100.

✅ Built 2026-11-20 — live on both order lists, both order details and the pick page (backlog #100). The Storybook gate (`features/orders/tags/orderTagsPrototype.tsx`, `.storybook/orderTagStory.tsx`) is deleted; `features/orders/tags/tagQueries.ts` reads the orders' own list (`OrderTagList`, one large first page — a picker feed) and writes through the real RPCs (selling rpc.md *Order tags*); a reader may tag an order when its team is one of the order's two sides. `OrderTagFilter` takes several tags, any of them (`?tag=1,2`), sent as `OrderListFilter.tag_ids` / `OrderStatFilter.tag_ids` by the list, the tab counts, Statistik and Ekspor alike — one predicate on the server (`scopedOrders`); the file gains a *Tags* column after Status in both views. The Tag column, the filter and the Tag box are drawn always. Stories, on the stub's real RPCs (`.storybook/orderTagScenario.ts`): `SellerOrderListPage/Tags` (7, incl. *the statistics and Ekspor follow it*), `PickQueuePage/Tags` (4, incl. *the tab counts and Ekspor follow it*), `OrderDetailPage/Tags` (15), `PickOrderPage/Tags` (3); the `Live · …` BEFORE stories went with the gate.

🔄 *(2026-12-02)* **The seller's list: one chip, not two.** On the selling team's order list (Pesanan) the Tag column is now the first chip + `+N` in a fixed narrow column (was two chips + `+N`, two lines) — the width goes to the row's step button and ⋯ so the Toko, *oleh …* and margin cells are not cut at 1440 (owner *"A"*, [a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click) 🔄 2026-12-02). The warehouse's order list, the order page's Tag box and phones unchanged. ✅ built by #223.

🔄 *(2026-12-02)* **The warehouse's list too: one chip.** The warehouse's order list (Order Gudang) follows the seller's: its desktop Tag column is the first chip + `+N` in a narrow column (was two chips + `+N`), so its name cells are not cut at 1440 (owner *"A"*, [a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click) 🔄 2026-12-02 *Order Gudang too*). The phone block, the pick station and the order page's Tag box unchanged. ✅ built by #231.

---

## an-orders-shop-is-fixed-from-the-list-row

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-01): *"A"*, as recommended — asked *"in selling order, can we have inline edit for edit shop ?"*, told that *Ubah Toko* lives only on the seller's order page (a button beside the shop opening a dialog) and the Pesanan list has none, and offered, with a mock per option and today's dialog last (`D:/hermes/profiles/revamp_dev/accepts/q_inline_shop/`): A in the Pesanan list row — a ✎ beside the shop opens a small popover (pick the shop, *Lanjut*, a confirm naming both shops), the row updated in place, the order page keeping its button and dialog, as the row tag edit picked for custom shipments ([custom-shipment-tags-are-edited-in-the-row-too](../../business/custom_shipments/context_decision.md#custom-shipment-tags-are-edited-in-the-row-too)); B the order page only, the popover replacing the dialog; C both, the dialog gone. The question also said: the rules of [an-orders-shop-is-fixed-and-counted-on-the-day](../../business/order/context_decision.md#an-orders-shop-is-fixed-and-counted-on-the-day) hold in every option, and the root team's list — a Tim column, not Toko — gets no row edit (Root fixes from the order page).

**The verdict.** On the selling team's **Pesanan** list (`/orders`, `pages/orders/SellerOrders.tsx`), the row's **Toko** cell (a phone block's shop line) carries a ✎ that opens *Ubah Toko* in a small popover anchored on it: the shop now, the new shop picked (the order's marketplace, the shops the person may write, closed ones after the open), *Lanjut*, then a confirm naming both shops and *Ubah Toko*. The fix is the same write as on the order page (`OrderShopUpdate`): its note on the timeline, the reports counting it on the day. The row reads the new shop in place. The order page's button and dialog are unchanged.

| | |
| --- | --- |
| who sees the ✎ | as on the order page: the order's selling team while it may write (never a monitor), every selling role, the order from handover on — shipping, shipped, problem, completed, return, return completed, lost. Before handover and on a cancelled order there is no ✎ (absent, never greyed) |
| ⚠ *my spec* — the root team's list | shows the Tim column, not Toko: no ✎ there; Root and the Administrator fix from the order page ([root-manages-every-teams-orders-from-the-root-team](../../business/order/context_decision.md#root-manages-every-teams-orders-from-the-root-team) unchanged) — said in the question |
| ⚠ *my spec* — the click | the ✎ and the popover never open the order (the row's click does) |
| ⚠ *my spec* — the steps | two, as the dialog: pick → *Lanjut* → the confirm sentence → *Ubah Toko*; *Kembali* goes back to the pick, *Batal* / × / Esc close and drop the pick; one popover open at a time |
| ⚠ *my spec* — no other shop to pick | the popover opens and its picker shows the empty state, *Lanjut* off — as the dialog does |
| ⚠ *my spec* — after the fix | a toast *Toko diubah*, the popover closes, the list re-reads: the row shows the new shop; on a list filtered by the old shop the row leaves at the re-read, as any filter |
| ⚠ *my spec* — a refusal | the server's message inside the popover, back on the pick step, the popover stays open |
| ⚠ *my spec* — the phone | the block's shop line gets the same ✎; a bottom sheet or a popover fitting 390 px — the same choice #202 makes for the row tag edit |
| one editor | the dialog's pick-and-confirm body is shared by the dialog and the popover — one picker, one write path, the dialog's test ids kept |

⛔ Not built — backlog #204.

🔄 *(2026-12-01, ⚠ my spec under the owner's row-action rule)* The Toko cell's ✎ goes: *Ubah Toko* is an item of the Pesanan row's right-click menu — a shop fix is a correction, not a crucial step — opening the same pick-and-confirm popover — [a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click). ⛔ Not built — the #204 build draws the ✎.

✅ **Built 2026-12-01 — backlog #204, the ✎** (the 🔄 above — *Ubah Toko* moving into the row's right-click menu — is not built here; this popover is the editor it keeps). The selling team's Pesanan list (`pages/orders/SellerOrders.tsx`) draws a ✎ in the row's Toko cell wherever `mayFixOrderShop` passes (`features/orders/shopFix.ts`: `SHOP_FIXABLE`, the one copy of the statuses, which the order page's *Ubah Toko* button asks too) — absent before handover, on a cancelled order, for a monitor, and on the root team's Tim cell. It opens `features/orders/ChangeShopEditor.tsx` — the dialog's pick-and-confirm lifted into one editor that the dialog (test ids and stories unchanged) and the row both draw, one write path (`useUpdateOrderShop`, whose invalidation re-reads the list) — in a popover on a desktop (`pages/orders/components/OrderRowShopFix.tsx`, RowStatusPopup's shape: the ✎ and the popover stop the row's click) and in a bottom sheet on a phone, as #202's row tag edit; its reads start only when it opens (speed audit: 0 FIX). The popover is titled *Ubah Toko* · *Pesanan <ref>*, with a one-line hint under the picker in place of the dialog's intro. *(Not asked — the build's reading:)* the ✎ sits on the shop's **badge line**, after the marketplace badge, not after the name as the question's mock drew it (OwnerCell `shopAction` → ShopItem `badgeAction`, unset for every other caller): after the name it added its 24 px to the column's widest line, and beside the open sidebar at 1440 the table then cut the by-lines and margin figures of other rows (10 cells, none before); on the badge line the Toko column grows 104 → 107 px there (128 → 131 at 1440 without the sidebar; the table's min-content 1061 → 1085) and nothing is cut. Stories: `pages/orders/SellerOrderListShopFix.stories.tsx` (13, gate and click-stop mutation-checked), ShopItem's *A badge action sits on the badge line*; the stub's OrderList now reads a story's fixed shop (`visibleOrders` → `shopOf`).

🔄 *(2026-12-01)* **The ✎ in every status.** The owner's *"C"* on [an-orders-shop-is-fixed-and-counted-on-the-day](../../business/order/context_decision.md#an-orders-shop-is-fixed-and-counted-on-the-day): the shop is fixed in every status, cancelled included — so the row's ✎ (and the row menu's *Ubah Toko* that replaces it, #208) and the order page's button are offered on every order of the selling team while the person may write; still never for a monitor, nor on the warehouse's list. The *who sees the ✎* row's status list above is replaced. ⛔ Not built — backlog #211.

✅ **Built 2026-12-01 — every status** (backlog #211): `mayFixOrderShop` (`features/orders/shopFix.ts`) asks no status — `SHOP_FIXABLE` is gone — so the Pesanan row's *Ubah Toko* (the row's ⋯ menu item since #208) and the order page's button are offered on every order of the selling team while the person may write: pending, packed and cancelled rows included; still never for a monitor, nor on the root team's Tim column; Storybook's stub refuses no status either. Stories: the order page's `ShopFix` — a pending and a cancelled order fix (*Seller fixes a pending order's shop*, *… a cancelled order's shop*; *No fix before handover* gone) and *Monitor, no fix* on a pending order; the list's `SellerOrderListShopFix` — *Every row offers Ubah Toko in the menu* (a pending, a packed and the cancelled row's menus too) and *Writes: a cancelled row fixes from the row*. The gate mutation-checked both ways (a re-added status check red in both files; the writer check red on the monitor).

✅ **Built 2026-12-11 — the phone's Ubah Toko sheet holds the focus** (backlog #385, ⚠ *my spec* under the app's dialog rule: a sheet that opens takes the focus, and closing it gives the focus back to what opened it). On a phone, the ⋯ sheet's *Ubah Toko* opened the shop-fix bottom sheet with its focus on the shop picker's field; the picker draws that field afresh once its shops land (`ShopSelect`'s `key`, *loading* → *ready*, on every opening), so the focused field was thrown away and the focus fell to the page (`<body>`) — or onto the row's ⋯ behind the open sheet, where the ⋯ sheet's closing trap hands it a beat later and the sheet's own trap could not pull it back onto a field that no longer existed. The sheet (`pages/orders/components/OrderRowShopFix.tsx`, `ShopFixSheet`) now starts its focus on its × (`initialFocusEl`), as the ⋯ sheet does and as the desktop popover of the same editor does (its first control) — ⚠ *my spec*: not on the picker, whose field could also raise a phone's keyboard over the sheet. Closing it (Esc, ×, *Batal*, the backdrop) gives the focus back to the row's ⋯ (the ⋯ sheet hands it there on the pick, #245, and the sheet's trap records it). Story `Pages/Selling/Outbound/Orders/List/ShopFix` *Phone — Ubah Toko's sheet holds the focus and gives it back to the ⋯* (3 rounds closed with Esc, 3 with ×; red before the fix, green after); the file's shared `openFix` now waits until the popover or sheet hears (`layerHears` — #382's intent, held back until this fix). Test ids unchanged.

✅ **Built 2026-12-12 — the order page's Ubah Toko dialog holds the focus on its first opening, at the pickers' root** (backlog #388, ⚠ *my spec* under the app's dialog rule: a dialog that opens holds the focus). #385 found that the order page's *Ubah Toko* dialog (`features/orders/ChangeShopDialog.tsx`, this editor's other door) lost the focus the same way on its first opening: its trap starts on the shop picker's field, and `ShopSelect` REMOUNTED its Combobox once the shops landed (`key` *loading* → *ready*), throwing the focused field away — the focus fell to the page (`<body>`). The remount was there for one reason (#131, `17e0f261`): Zag derives a field's text from its value only when the machine starts and when the value changes, so a value set before the list landed read blank. Zag has a call for that — `syncSelectedItems()`, which reads the selection again from the collection and writes its label into the field — so the fix is at the root, in BOTH pickers that carried the remount on this card's row: `ShopSelect` and `TeamSelect` no longer remount; a new `components/pickers/ComboboxTextOnFill.tsx`, rendered inside each Combobox, calls it once per fill (the list landing; ShopSelect's `keepClosed` shop entering the list). Every dialog or sheet whose focus starts on either picker now keeps it, with no `initialFocusEl` of its own; a prefilled field still reads its name. ⚠ *my spec* — a field with no value is not synced, so a search typed while the list loads is kept (the remount dropped it), and a list opened during the load stays open (the remount closed it). Stories: `Pages/Selling/Outbound/Orders/Detail/ShopFix` *Ubah Toko's dialog keeps the focus once its shops land* (the shop read held until the field has the focus) and *… holds the focus every time it opens* (3 rounds at the page's own speed), `Components/Pickers/ShopSelect` and `Components/Teams/TeamSelect` *A dialog starting on it keeps the focus once the shops / teams land* — all four red before (focus on BODY), green after. Test ids unchanged.

✅ **Built 2026-12-12 — the other eight search pickers keep their field when their list lands** (backlog #394, ⚠ *my spec* under the app's dialog rule: a dialog that opens holds the focus — #388's root fix carried to every shared picker that had the same `key`). `PersonFilterSelect`, `SupplierSelect`, `features/suppliers/SupplierStoreSelect`, `features/financialAccount/AccountsFilter`, the account report's `AccountFilter`, `ShippingSelect`, `ShipmentChannelSelect` and `BatchSelect` (when prefilled) REMOUNTED their Combobox once their list landed (`key` *loading* / *seeding* → *ready*, #131), so a field a dialog had put the focus on was thrown away and the focus fell to the page (`<body>`). None remounts now: each renders `ComboboxTextOnFill` keyed as its old `key` was (`SupplierSelect` per team, `ready-<team>`), so a prefilled field still reads its name. ⚠ *my spec*, as #388 — a field with no value is not synced, so a search typed while the list loads is kept and a list opened during the load stays open; `AccountsFilter` (several accounts, `clear`) holds no picked text in its field, so its sync only refreshes the selected items. No dialog or sheet of the app starts its focus on one of the eight today (a warehouse transfer's Kirim — `ConfirmDialog` — and the phone's Filter sheet start on their ×; Koreksi's batch picker comes after its reason radios), so the fix is ahead of use: each picker's own story proves it inside a dialog. Stories: *A dialog starting on it keeps the focus once the … land* in `Components/Pickers/PersonFilterSelect`, `SupplierSelect`, `ShippingSelect`, `ShipmentChannelSelect`, `BatchSelect` (prefilled), `Features/Suppliers/SupplierStoreSelect`, `Features/FinancialAccount/AccountsFilter` and the new `Pages/Every Team/Accounts/Report/AccountFilter` — the list held back (`holdRpc`, or handed over late for the three pickers the page gives their list) until the field has the focus; all eight red before (focus on BODY), green after (shared helper `components/pickers/pickerDialogStory.tsx`). Test ids unchanged.

✅ **Built 2026-12-12 — the four tag filters keep their field as they mount** (backlog #398, ⚠ *my spec* under the app's dialog rule, as #388 and #394). `features/orders/tags/OrderTagFilter`, `features/products/tags/ProductTagFilter`, `features/restock/RestockTagFilter` and `features/customShipment/tags/CustomShipmentTagFilter` REMOUNTED their Combobox right after EVERY mount (`key` *seeding* → *ready*, flipped in their first effect). None remounts now: each renders `ComboboxTextOnFill` at the old moment (`filled={seeded ? "ready" : null}`); a restored pick's chip is drawn from the list itself (`Picks`), unchanged. Measured first — #394's hand-off read the gap from the code only: a dialog never lost its focus to it. The remount lands before a dialog's trap puts its first focus (a frame later), and the trap puts it on the field anyway — probed before the fix with a dialog open on mount, one opened by a click, the tags cached or landing late: the focus stayed every time. What the remount did throw away is a focus given in the mount's own effects pass, the earliest a caller can give it (an `autoFocus`, a sheet starting on it): it fell to the page (`<body>`). No dialog or sheet of the app starts on a tag filter (the phone's Filter sheet starts on its ×), so the fix is ahead of use. Stories, in four new files (`Features/Orders/OrderTagFilter`, `Features/Products/ProductTagFilter`, `Features/Restock/RestockTagFilter`, `Features/CustomShipment/CustomShipmentTagFilter`): *A dialog starting on it keeps the focus once the tags land* — green before and after, a guard; *A focus given as it mounts stays on the field* — red before (focus on BODY), green after; the `key` put back turns it red in each file (new shared helpers `FocusAsItMounts` and `keepsTheFocusGivenAsItMounts` in `components/pickers/pickerDialogStory.tsx`). Test ids unchanged.

✅ **Checked 2026-12-12 — one popover at a time holds when the next row's ⋯ is clicked within one frame** (backlog #419, the ⚠ *my spec* *one popover open at a time* above; no app code changed). The story *One popover open at a time* went red 9 of 9 under the batched late-frame probe: the second row's ⋯ menu shut as it opened, its *Ubah Toko* gone. The probe was the cause, not the app: it ran a late frame's callbacks inside one callback, without the microtasks a browser runs after each, so Ubah Toko's popover — closed through React in those microtasks — was still in zag's layer stack when the menu joined it, and zag shut the menu above it as the popover left. In a browser the popover leaves first: a trace with the press and the click inside one frame shows the popover drawn closed before the menu's frame callbacks run. A new story pins it — *One popover open at a time — the ⋯ clicked within one frame* (`pages/orders/SellerOrderListShopFix.stories.tsx`) presses and releases 108's ⋯ before the next frame and reads its menu still open, its *Ubah Toko* opening 108's popover alone.

---

## superseded-an-overdue-row-also-carries-a-red-left-line

> ⛔ **WITHDRAWN** *(2026-12-02, before it was built or committed)*: owner *"A"* — to *"drop the line: those lists have no bands now, so the red tint already stands out on its own; B: keep it anyway, as extra emphasis"*. The bands left the operational lists ([a-statistic-table-is-banded-and-its-headings-bold](context_decision.md#a-statistic-table-is-banded-and-its-headings-bold), 🔄 Analytic page only), so an overdue row is marked by its red tint alone, as before ([a-deadline-is-loud-or-it-is-nothing](#a-deadline-is-loud-or-it-is-nothing)). Its builder was stopped before any edit; nothing to revert.

> Owner, in chat (2026-12-02): *"A"* — to *"on Pesanan and Order Gudang an overdue order's red row tint and the rose
> band look nearly the same; A: the overdue row keeps its tint and gains a strong red line on its left edge, the rose
> bands stay on every table; B: grey bands on these two lists; C: leave it"*. As recommended. Evidence:
> `accepts/213/08_after_pick_queue_overdue_vs_band_1440_light.png`.

```
┃░ #1042  Ani      Lewat 3 jam  ░░░░░   ← overdue: the red tint AND a strong red line on the left edge
   #1043  Budi     4 jam lagi         
 ░ #1044  Citra    2 hari lagi  ░░░░░   ← a rose band: no line — just every second row
```

**The verdict.** An overdue order keeps its whole-row tint ([a-deadline-is-loud-or-it-is-nothing](#a-deadline-is-loud-or-it-is-nothing))
and **also** carries a strong red line down its left edge, so it can never be read as one of the rose bands
([a-statistic-table-is-banded-and-its-headings-bold](context_decision.md#a-statistic-table-is-banded-and-its-headings-bold)).
The bands stay rose on every table, these two lists included.

| | |
| --- | --- |
| where | the overdue row on **Pesanan** (`pages/orders/SellerOrders.tsx`) and **Order Gudang** (`pages/pick-queue/index.tsx`) — every row that gets the overdue tint today |
| the line | ⚠ my reading: 3px in `error.solid` on the row's first cell, drawn as an inset shadow (`inset 3px 0 0`) so no column moves; the role, never a hue — a palette change reaches it |
| the tint | unchanged — `error.subtle`, painted over the band |
| ⚠ my reading — the phone | an overdue block keeps its red border and tint and gets the same 3px left line, so desktop and phone say it the same way |
| ⚠ my reading — the rest | urgent / today / later are badges only, as before — no line, no tint |
| why not grey bands | one look for every table (*"banded all"*); the line marks the alarm instead of taking colour away from the bands |

⛔ Not built — backlog #224, after #215 (it edits the same two list files) writes DONE.

⏸ *(2026-12-02)* **Paused before any edit.** The owner took the bands off the operational lists ([a-statistic-table-is-banded-and-its-headings-bold](context_decision.md#a-statistic-table-is-banded-and-its-headings-bold), 🔄 bands on the Analytic page only) — Pesanan and Order Gudang have no band again, so the overdue tint is once more the only whole-row colour there and the line's reason is gone. Its builder was stopped while still gated (no file edited; its drafted stories in `scratch/s224/drafts`). ❓ Asked 2026-12-02: drop the line, or keep it anyway.

---

## jadikan-dikirim-and-selesaikan-order-confirm-first

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-04): *"change status dikirim and complete in order need popup confirmation, add to acceptance test"* — his own instruction.

**The verdict.** On the selling team's side of an order, **Jadikan Dikirim** (`shipping → shipped`) and **Selesaikan Order** (`shipped → completed`) ask before they run — one centred confirm, the same shape as the warehouse list's moves ([a-move-confirms-first-and-a-bulk-one-lists-its-orders](warehouse_order_list_decision.md#a-move-confirms-first-and-a-bulk-one-lists-its-orders)).

```
╭──────────────────────────────────────────────────────────────────╮
│ Jadikan Dikirim                                                ✕ │
│ Order SP-2409-8841 yang statusnya [Sudah diserahkan] akan diubah │
│ menjadi [Dikirim].                                               │
│                                     [Batal] [Jadikan Dikirim]    │
╰──────────────────────────────────────────────────────────────────╯
```

| | |
| --- | --- |
| what asks | Jadikan Dikirim and Selesaikan Order wherever they are pressed — the Pesanan row's step button, its ⋯ menu and the phone's sheet, the order page's action bar. One runner draws all three (`features/orders/useOrderActions.tsx`), so one rule covers them |
| ⚠ my spec — the confirm | the shared `ConfirmDialog`, main tone (a move is not destructive — the yes is the brand colour, not red): its title and its yes are the act's own words, *Jadikan Dikirim* / *Selesaikan Order*; the sentence names the order (its Order ID, else `#id`) and the statuses as the seller's own badges, from → to |
| ⚠ my spec — what does NOT ask | *Tandai Bermasalah* and *Selesaikan Sengketa* — not named, so they stay one click (the owner may add them). The destructive acts (*Batalkan Order*, *Retur Barang*, *Jadikan Lost*) keep their own red confirm, unchanged |
| after yes | as before: one `OrderStatusChange`; moved → the toast *Pesanan dipindah ke …*, refused → the server's reason in a toast. *Batal*, ✕ or Esc sends nothing |
| test ids | `order-move-confirm` (the body), `order-move-confirm-message`, the badges `order-move-confirm-from` / `-to`; the buttons are `ConfirmDialog`'s `confirm-action` / `confirm-dismiss` |
| acceptance | [inventory/order.md](../../acceptances/inventory/order.md#process-delivery) — given 97 (`frontend`, *mark shipped order*) and given 99 (`e2e`, *complete order*) each gain the then *needs confirm in frontend*, ⬜ untested. ⚠ my reading: the complete then rides the `e2e` given — a `frontend` given of its own would be id 100 and renumber 100–137, which 27 Go test names (`TestInventoryOrderAcceptance_<id>_…`) carry |
| keeps | every then of givens 96–100: on yes the move lands as before (96, 99), the row's button still acts and never opens the order |

**What it narrows** (HARD RULE 11 — recorded, not only fixed): a row's step button *acts* ([a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click)) — on Pesanan it still acts, after a yes. CLAUDE.md's *"Destructive actions always confirm"* is unchanged.

✅ **Built 2026-12-04 — backlog #260** (uncommitted): `features/orders/rowActions.ts` marks Jadikan Dikirim and Selesaikan Order `confirms`; `features/orders/useOrderActions.tsx` asks them in the main tone with the sentence `orders.moveConfirm.one` and the seller's badges (`withStatusBadges` in `OrderConfirmList.tsx` now takes a badge); the row and the order page pass the Order ID (`orderRef`). Stories: *OrderRowActions* (*Sudah diserahkan: the Kirim button…* now asks first; new *Dikirim: Selesai asks first, Batal moves nothing*), the order page's *Root team* moves and the list's *Root team: a row's move goes as its team* click the yes.

🔄 *(2026-12-04, owner: *"yes"* — to *"Should Tandai Bermasalah and Selesaikan Sengketa ask for confirmation too?"*)* **Tandai Bermasalah and Selesaikan Sengketa ask first too** — the same main-tone confirm, its sentence *Order … yang statusnya [Dikirim] akan diubah menjadi [Bermasalah]* / *[Bermasalah] → [Selesai]*. So on the selling side every plain move asks before it runs; the row above *⚠ my spec — what does NOT ask* now holds only the destructive acts, which keep their red confirm. Acceptance: given 124 (`e2e`, *mark problem order*) and given 126 (`e2e`, *resolve dispute order*) each gain *needs confirm in frontend*, ⬜ untested. ✅ **Built 2026-12-04 — backlog #262** (uncommitted): `confirms` on Tandai Bermasalah and Selesaikan Sengketa in `features/orders/rowActions.ts`; the *OrderRowActions* stories *Dikirim: the Selesai button…* and *Bermasalah: no button…* now press yes.

---

## the-warehouses-steps-are-one-tab

> Owner, 2027-01-02 — as understood: the statuses that are the warehouse's become one tab, *Proses Gudang*, with its own sub
> tabs under it — all of them but the cancelled one, named as the warehouse names them.

```
Semua · Proses Gudang · Dikirim · Selesai · Bermasalah · Hilang · Retur · Retur diterima · Dibatalkan     [Statistik ⌄]
        ─────────────
(Semua) (Perlu konfirmasi) (Pengambilan) (Pengemasan) (Selesai dikemas) (Sudah diserahkan)
```

| | |
| --- | --- |
| its *Semua* | the five at once — the list, its pager and *Ekspor* read the same five |
| the sub tabs | drawn only while *Proses Gudang*, or a step of it, is picked; a step is still a status of its own in the address (`?status=picked`) |
| the names | the warehouse list's ([the-warehouse-tabs-are-the-processed-steps](warehouse_order_list_decision.md#the-warehouse-tabs-are-the-processed-steps)), on every seller's screen that names a status: *Menunggu* → **Perlu konfirmasi**, *Diproses* → **Pengambilan**, *Batal* → **Dibatalkan** |
| why | the seller acts on none of the five. They are one question, *has it left yet?*, and five tabs of it pushed the seller's own (Dikirim, Bermasalah, Retur) off the row |
| Dibatalkan | stays the seller's tab: a cancelled order is not work the warehouse is doing |
| what it changes | [one-tab-per-status](#one-tab-per-status), which had refused to group any status — because each is a different queue with a different person acting on it. The warehouse's list still has a tab each |
| pinned by | *Pages/Selling/Orders/List/Tabs* |

## a-statistics-card-opens-its-figures

> Owner, 2027-01-02 — as understood: on *Semua* a card opens a window with its figures; on one status the cards are that
> status's figures. A table of lines, the same for the total and for a status; the statuses of a card that holds several are
> pills over it; every value copies without its formatting; a card leads with its transactions, then the items and the value
> behind their icons.

```
┌ Total ────────┐ ┌ Proses Gudang ┐ ┌ Dikirim ──────┐        Statistik [Proses Gudang]                 ×
│ 30 tx         │ │ 12 tx         │ │ 3 tx          │ …      (Semua) (Perlu konfirmasi) (Pengambilan) …
│ ▣ 44 🧾 Rp 6jt │ │ ▣ 17 🧾 Rp 2jt │ │ ▣ 4 🧾 Rp 1jt  │   →    🛒 Tx                 jumlah pesanan       12 ⧉
└───────────────┘ └───────────────┘ └───────────────┘        ▣ Item               pcs terjual          17 ⧉
                                                             …
                                                             ↗ Margin kotor       31,2% dari …  Rp 640.000 ⧉
```

| | |
| --- | --- |
| the card | transactions in large, *tx* beside them; the pieces and the value under it, each behind its icon; the value short, *Rp 1,6jt* |
| the lines | Tx · Item · UPT · Nilai transaksi · ATV · Nilai belanja · Margin kotor — what each is, on a quiet line of its own under its name |
| the pills | *Total* holds every card, *Proses Gudang* its five steps; a card of one status has none |
| a copied value | [a-status-tabs-figures-copy-as-bare-numbers](context_decision.md#a-status-tabs-figures-copy-as-bare-numbers) |
| *Proses Gudang*'s badge | light blue (`sky`) |
| a status tab | its seven figures as cards, in the same order, each copied; nothing to open |
| a phone | the window is a drawer from the bottom |
| what it changes | the cards of [the-summary-follows-the-tab](#the-summary-follows-the-tab), which said only how many and how much. They still filter nothing: the tabs do |
| pinned by | *Pages/Selling/Orders/List/Statistics*, *Features/Orders/OrderSummary* |

## the-margin-has-its-own-column

> Owner, 2027-01-02 — as understood: *Beli* reads *Total beli*; the margin is a field of its own, *Margin kotor*, its
> percentage a badge under the value.

```
 Total beli      Total MP       Margin kotor
 Rp 191.440      Rp 303.500       Rp 112.060
                 Dibayar pembeli     [36,9%]
                 Rp 310.000
```

| | |
| --- | --- |
| the sum | unchanged — [the-margin-is-mp-minus-total-beli](#the-margin-is-mp-minus-total-beli): what the platform pays less the goods and the warehouse's fee. It is gross: the platform's cut and the courier's are not in it |
| the badge | green, red when the order lost money; a dash where no cost is recorded |
| a phone | on the card: *Margin kotor Rp 112.060* and its badge beside the shop, *Total beli* under it |
| pinned by | *Pages/Selling/Orders/List/Rows* |

## an-order-row-opens-the-products-ordered

> Owner, 2027-01-02 — as understood: after the parcel, the units, and the units open which products were ordered.

```
 Pengiriman     Unit          Produk Pesanan #110                                ×
 [JNE]          5 pcs     →   (2 produk) (5 unit)
 AJ0954… ⧉      ┄┄┄┄┄         [▣] Sambal Terasi 200g   SBL-200 ⧉            3
                              [▣] Kopi Arabika 250g    KOP-250 ⧉            2
```

| | |
| --- | --- |
| no money in it | a line's money is what it cost us; beside an order's products it would read as what they sold for |
| the window | the one every list opens its products in ([a-product-dialog-is-titled-by-its-record](context_decision.md#a-product-dialog-is-titled-by-its-record)) |
| when it is read | as it opens: the list's rows carry a count, not the products. A skeleton until they land; a read that fails says so there |
| a click on it | opens the window, never the order |
| pinned by | *Pages/Selling/Orders/List/Rows*, *Components/Products/ProductLinesDialog* |

## an-order-rows-acts-are-all-behind-its-dots

> Owner, 2027-01-02 — as understood: the *Kirim* button goes.

| | |
| --- | --- |
| *Aksi* | the ⋯ alone, on every status; *Jadikan Dikirim* and *Selesaikan Order* stay its first item where they apply, and still ask first ([jadikan-dikirim-and-selesaikan-order-confirm-first](#jadikan-dikirim-and-selesaikan-order-confirm-first)) |
| what it narrows | a row's crucial step sits at its right ([a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click)) — still so on the lists whose rows are worked through, the warehouse's. A seller reads this list; the two moves are made now and then |
| the order's page | keeps its buttons |
| pinned by | *Pages/Selling/Orders/List/RowActions* |

## the-order-strip-is-search-warehouse-shop-and-person

> Owner, 2027-01-02 — as understood: the warehouse filter comes out to the left of the shop, who made the order to its right;
> the shop's list looks like the warehouse's with the marketplace's picture, the people's too, a suspended one marked with a
> warning icon alone.

```
[⌕ Cari …        ] [🏬 Gudang ⌄] [🏪 Toko ⌄] [👤 Dibuat oleh ⌄] [📅 Dibuat ⌄] [⚙ Filter 1] [↺ Reset]
Filter aktif  (Marketplace: 🟧 Shopee ×)

 a shop                     a person
 [🟧] Melati Official       (RH) Citra Dewi      ⚠
      [MEL-SHP]                  [@citra]
```

```mermaid
flowchart LR
  S["the strip"] --> K["search · warehouse · shop · who made it · dates"]
  S --> P["Filter — marketplace, tags, settlement account: a draft until Terapkan"]
  P --> L["named under the strip, each with its ×"]
```

| | |
| --- | --- |
| the panel | [retur-filters-are-the-order-lists](returns_decision.md#retur-filters-are-the-order-lists)'s shape: pills, Reset and Terapkan at its foot |
| Reset | at the strip's end, off while nothing narrows |
| the options | [a-picker-option-leads-with-its-kind](context_decision.md#a-picker-option-leads-with-its-kind), which now covers shops and people |
| no marketplace pills in the shop's list | asked and refused: the panel's Marketplace already narrows it, and typing *shopee* in the field finds its shops |
| a phone | the search and Filter; the sheet holds every one of them, the settlement checkbox in a field's box like the rest, and what is set is named under the search |
| pinned by | *Pages/Selling/Orders/List/Filters*, *Components/Pickers/ShopSelect*, *Components/Pickers/PersonFilterSelect* |

## an-order-without-settlement-reads-tanpa-settlement

> Owner, 2027-01-02 — as understood: *Belum ada akun settlement* is too long.

The badge reads **Tanpa settlement** (en *No settlement*), under the row's status. What sets it is unchanged: no settlement
account was ever opened for the order. In the Filter panel it is *Akun settlement: Semua · Belum terbuka*.

## the-order-list-has-no-import

> Owner, 2027-01-02 — as understood: the import goes from the order list, since there is a settlement page now; whether orders
> are ever moved by a file again depends on what settlement turns out to do to the statuses.

| | |
| --- | --- |
| gone | *Impor* in the header, its dialog and log from `/orders` |
| kept in the code | `ImportOrdersDialog`, `OrderImportLog`, `useOrderImport` and their stories — ❓ open: if settlement comes to move the statuses they are deleted; if it does not, the button may come back |
| *Ekspor* | stays |
| the importer | the server's RPC is untouched ([the-order-import-moves-statuses-only](#the-order-import-moves-statuses-only)) |

## ubah-toko-is-one-dialog

> Owner, 2027-01-02 — as understood: on a desktop *Ubah Toko* is a window.

```
Ubah Toko                                            ×
┌──────────────────────────────────────────────────┐
│ [🛒] AJ0954283990 ⧉                      [Dikirim] │
│      [JNE]                                       │
├──────────────────────────────────────────────────┤
│ Toko sekarang                                    │
│ 🟧 Melati Official                               │
└──────────────────────────────────────────────────┘
Toko baru *
[ Pilih toko                                     ⌄ ]
Hanya toko Shopee tim ini yang boleh Anda kelola.
                                   [Batal] [Lanjut]
```

| | |
| --- | --- |
| one dialog | the list's ⋯ and the order page's button open the same one; the popover that stood at the row is gone |
| its card | [an-act-names-its-record-and-its-status-move](context_decision.md#an-act-names-its-record-and-its-status-move), the shop it is in now under a line |
| a phone | a drawer from the bottom |
| the focus | on the window itself (on a phone, its ×) until a control is picked: the order is still being read, and the first control there is *Batal* |
| unchanged | who may, which shops are offered, the confirm naming both shops, the note it writes |
| pinned by | *Pages/Selling/Orders/List/ShopFix*, *Pages/Selling/Orders/Detail/ShopFix* |

## a-phone-reads-an-order-as-a-card

> Owner, 2027-01-02 — as understood: the phone's list as the restock list's; the statuses break onto more lines instead of
> scrolling to the right, the warehouse's steps in the same pills.

```
(≡ Semua) (🏭 Proses Gudang) (🚚 Dikirim)         every status in sight
(✓ Selesai) (⚠ Bermasalah) …
──────────────────────────────────────
(≡ Semua) (📋 Perlu konfirmasi) …               only under Proses Gudang

ⓘ Ketuk untuk membuka, tahan untuk aksi
╭──────────────────────────────────────────────╮
│ #110 [Pengambilan]            [⏱ Telat 10 jam] │
│ SP-2410-1002 ⧉                     Rp 303.500 │
│ 🟧 Kenanga Official  Margin kotor Rp 112.060 [36,9%] │
│ ☺ Ani Rahayu             Total beli Rp 191.440 │
│ [JNE] JNE                               3 pcs │
│       AJ0954283990 ⧉ ↗                        │
│ [Tanpa settlement]  (VIP)                     │
│ Dibuat 27 Des 14:55        MP 27 Des 13:35    │
╰──────────────────────────────────────────────╯
```

| | |
| --- | --- |
| the pills | [a-phones-statuses-are-pills-on-many-rows](context_decision.md#a-phones-statuses-are-pills-on-many-rows); a line parts the steps from the statuses |
| the card | [a-phone-card-with-acts-is-held-for-them](context_decision.md#a-phone-card-with-acts-is-held-for-them) |
| a step's icon | the warehouse list's own; *Sudah diserahkan* keeps the handshake, the lorry being *Dikirim*'s |
| pinned by | *Pages/Selling/Orders/List*: `Mobile`, *…/Tabs*, *…/Statistics* |
