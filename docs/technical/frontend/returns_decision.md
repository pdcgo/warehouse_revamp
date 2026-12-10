# Decisions — Retur

The owner's decisions about the **Retur** screen — the warehouse's list of returns (`/inbound/returns`, `pages/returns`),
under Barang Masuk. **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). What a return is, who accepts it and
the list as accepted are the business record: [return_decision.md](../../business/inventory/return_decision.md)
(the-retur-menu-is-the-warehouses-return-list, the-return-accept-page-is-accepted). That every return is handled here,
and not on the warehouse order list, is
[returns-are-handled-by-retur-not-the-order-list](warehouse_order_list_decision.md#returns-are-handled-by-retur-not-the-order-list).

| decision | what it settles |
| --- | --- |
| [retur-header-actions-are-full-size](#retur-header-actions-are-full-size) | Retur's header action — *Terima Retur* — is a full-size button through `HeaderActions`, not a small `xs` one; an icon on a phone as before |
| [retur-filters-are-the-order-lists](#retur-filters-are-the-order-lists) | Retur's filter strip is laid out as the warehouse order list's: the search fills the strip, the date and the team stay, marketplace and courier fold behind one Filter button (chips, Terapkan, named under the strip), Reset there from the start |
| [retur-dates-follow-the-tabs](#retur-dates-follow-the-tabs) | the date filter reads one of two dates, named as the tabs: **Menunggu** (the day the order first entered `return` — it was *Diminta*), the default, or **Diterima** (the day it was accepted) — ⚠ Diterima not read yet, its window left out; the row's and the block's *Diminta* read *Menunggu* too |
| [another-warehouses-return-is-a-badge](#another-warehouses-return-is-a-badge) | a return this warehouse cannot accept says where it goes as a **badge** — *Kembali ke Gudang Cabang* / *Belum ada gudang retur*, warning tone, a warehouse icon — under the state on a row, beside it on a phone; it was small orange text — 🔄 2026-12-10: no *Kembali ke*, a truck and the name alone, why in a popover ([another-warehouses-return-explains-in-a-popover](#another-warehouses-return-explains-in-a-popover)) |
| [another-warehouses-return-explains-in-a-popover](#another-warehouses-return-explains-in-a-popover) | the badge is a truck and the return warehouse's name alone — no *Kembali ke*; a click opens a popover: *Dikirim ke …*, that only that warehouse accepts it, and why it is on this list; with none set, an alert, *Belum ada gudang retur*, and whose |

## retur-header-actions-are-full-size

> Owner, in chat (2026-12-05): *"button action di atas, retur tidak small"*.

```
before                                         now
Retur  [Gudang Pusat]          [↩ Terima Retur]     Retur  [Gudang Pusat]          [ ↩ Terima Retur ]
                               (xs)                                                (the theme's size, as every header)
```

| | |
| --- | --- |
| desktop | *Terima Retur* is a `HeaderActions` button — the theme's control size (`sm`), solid brand, its icon before the label — the size every other page header built on `HeaderActions` has |
| phone | unchanged — `HeaderActions` hands a phone to `CompactActions`: the icon, `return-list-actions` as the ⋯ when it folds |
| who | a writer only, as before (`mayWrite`); a monitor's header has no action |
| test ids | `return-list-receive`, `return-list-actions` — kept |
| where | `pages/returns/index.tsx` |

**What it narrows.** Nothing written: the button had been drawn `xs` when Retur was built, with no decision behind the
size. CLAUDE.md already says an explicit size on a control is an override that should be rare; `HeaderActions` is the
header's one list ([a-desktop-header-shows-three-actions](context_decision.md#a-desktop-header-shows-three-actions)).

```mermaid
flowchart LR
  H["Retur's header"] --> HA["HeaderActions"]
  HA -->|"desktop"| B["a full-size button — Terima Retur"]
  HA -->|"phone"| C["CompactActions — its icon"]
  B --> D["ReceiveReturnDialog"]
  C --> D
```

## retur-filters-are-the-order-lists

> Owner, in chat (2026-12-05): *"marketplace dan jasa kirim kaya order, masuk filter panel, tombol resetnya ada, dan
> searchnya panjang"*.

```
before
[⌕ Cari …        ] [📅 Diminta ⌄] [Semua tim ⌄] [Semua marketplace ⌄] [Semua jasa kirim ⌄]   (Hapus — only once narrowed)

now
[⌕ Cari no. pesanan, ref, resi atau pelanggan                ] [📅 Diminta ⌄] [Semua tim ⌄] [⚙ Filter 2] [↺ Reset]
  Marketplace: (Shopee ×)   Jasa kirim: (JNE ×)
```

| | |
| --- | --- |
| search | `FilterSearch fill` — all the room the strip leaves, as the order list's ([the-search-fills-the-strip](warehouse_order_list_decision.md#the-search-fills-the-strip)) |
| in the strip | the search, the *Diminta* date, the seller team — unchanged |
| the Filter panel | marketplace and courier, every option a chip with its logo; a draft until **Terapkan**, **Reset** in its foot empties the draft ([the-warehouse-filters-fold-behind-one-button](warehouse_order_list_decision.md#the-warehouse-filters-fold-behind-one-button)); the button counts what is applied |
| under the strip | the panel's applied filters, each a chip with its × ([active-filters-are-a-line-of-chips-under-the-strip](context_decision.md#active-filters-are-a-line-of-chips-under-the-strip)) |
| Reset | in the strip after Filter, there from the start, off while nothing narrows; clears every filter, the search too |
| phone | unchanged — the search and a Filter button opening the sheet of pickers ([a-phone-filters-from-a-sheet](context_decision.md#a-phone-filters-from-a-sheet)), Reset at the sheet's foot |
| URL | unchanged — `q`, `range`, `team`, `marketplace`, `courier` |
| test ids | groups keep `return-list-marketplace-filter` / `return-list-courier-filter`; chips `return-list-marketplace-chip-<n>`, `return-list-courier-chip-<id>`; the bar's `return-list-filters-open` / `-apply` / `-reset` / `-clear` / `-applied-*` |
| story | *Filters › Desktop — marketplace and courier are in the Filter panel* |

**What it narrows.** Nothing decided: Retur's strip had every filter as a picker in a row, as drawn when it was built
(the-retur-list-prototype-is-accepted names the filters, not their layout). The labels reuse the order list's
(`warehouseOrders.filter.group.*`), so the two lists name them alike.

```mermaid
flowchart LR
  S["the strip"] --> Q["search — fills"]
  S --> D["Diminta date"]
  S --> T["seller team"]
  S --> F["Filter — the panel"]
  S --> R["Reset — from the start"]
  F --> M["marketplace chips"]
  F --> C["courier chips"]
  M -->|"Terapkan"| L["named under the strip, each with its ×"]
  C -->|"Terapkan"| L
```

## retur-dates-follow-the-tabs

> Owner, in chat (2026-12-10), on why the date filter read *Diminta*: *"Kalau begitu kita tambah tipe lain. Diminta itu
> lebih cocok diproses dan ada tipe diterima"*, then *"atau sesuai tab saja, menjadi menunggu"*.

```
Tanggal
( ● Menunggu )  ( ○ Diterima ⚠1 )        trigger:  📅 Menunggu · 30 hari terakhir
                                                    📅 Diterima · 30 hari terakhir
tabs:  Menunggu diterima · Sudah diterima · Semua
```

| | |
| --- | --- |
| the two dates | **Menunggu** — the day the order first entered `return` (`ORDER_DATE_FIELD_ENTERED_RETURN`), the default; **Diterima** — the day it was accepted |
| the names | the tabs' words: *Menunggu diterima* → *Menunggu*, *Sudah diterima* → *Diterima*; *Diproses* was said first and dropped for the tab's word |
| where the name shows | the picker's Date row (radio pills), the trigger (*Menunggu · …*), the table's column and the phone block (*Menunggu sejak …*) — one date, one name |
| URL | `date=waiting` (the default, not written) or `date=accepted`, beside `range`; Reset sets it back to Menunggu |
| ⚠ Diterima | not read yet — the list cannot be read by the day a return was accepted. Picked, the window is **left out** (kind `dropped`, `pages/returns/pending.ts` `acceptedDate`), never read against Menunggu under a trigger that says Diterima; its pill carries the ⚠, the screen's strip lists it |
| EN | *Waiting* / *Waiting since …* and *Accepted* |
| story | *Filters › The date is Waiting or Accepted* |

**What it narrows.** The business record names the filter *"search, **Diminta** date, …"*
([the-retur-list-prototype-is-accepted](../../business/inventory/return_decision.md#the-retur-list-prototype-is-accepted))
— that row was the agent's drawing, accepted as a whole; the owner's later word holds, and the row is the owner's to
re-word. The window's date (the first entry into `return`) is unchanged — only its name and the second type are new.

```mermaid
flowchart LR
  P["the date picker"] --> W["Menunggu — default"]
  P --> A["Diterima ⚠"]
  W -->|"reads"| E["the first entry into return"]
  A -->|"not read yet"| X["the window is left out"]
  T["the tabs — Menunggu diterima · Sudah diterima"] -.->|"name"| W
  T -.->|"name"| A
```

## another-warehouses-return-is-a-badge

> Owner, in chat (2026-12-10): *"gudang yang beda jadikan badge biar kelihatan"* — after asking why a return of another
> warehouse shows on this one's list at all.

```
before                          now
[Menunggu diterima]             [Menunggu diterima]
Kembali ke Gudang Cabang        [🏭 Kembali ke Gudang Cabang]
(xs orange text)                (a warning badge)
```

| | |
| --- | --- |
| what | `GoesToBadge` (`pages/returns/components/ReturnRow.tsx`) — a Chakra `Badge`, `colorPalette="warning"`, lucide `Warehouse` icon, the text truncated |
| says | *Kembali ke {gudang}* — the seller's return warehouse — or *Belum ada gudang retur*; unchanged words |
| desktop row | under the state badge in the state cell — the cell stays two lines (one-context-per-column-and-never-three-lines) |
| phone block | beside the state badge, on the block's first line |
| when | as before — a return whose return warehouse is not this one; such a row has no *Terima* |
| test id | `return-list-goes-to-<id>` — kept |
| story | *Rows › Only a return addressed here has Terima*, *No return warehouse says so* |

**What it narrows.** Nothing decided — the line was drawn as text when Retur was built. Why such a row is on this list
at all (*shipped from here or returning here*) is unchanged and was only answered in chat; the owner did not ask to
remove it.

```mermaid
flowchart LR
  R["a return on this list"] --> Q{"its return warehouse is this one?"}
  Q -->|"yes"| T["Terima"]
  Q -->|"another"| B["badge — Kembali ke the other warehouse"]
  Q -->|"none set"| N["badge — Belum ada gudang retur"]
```

## another-warehouses-return-explains-in-a-popover

> Owner, in chat (2026-12-10): *"Kembali kenya tidak perlu, kasih aja icon dikirim ke gudang ini, lalu detailnnya pakai
> modal atau popover untuk kasih tahu"*.

```
[Menunggu diterima]
[🚚 Gudang Cabang] ──click──▶ ┌──────────────────────────────────────────────┐
                              │ 🚚 Dikirim ke Gudang Cabang                    │
                              │ Gudang Cabang adalah gudang retur Toko Kenanga,│
                              │ jadi paket ini dikirim ke sana dan hanya       │
                              │ Gudang Cabang yang bisa menerimanya. Pesanan   │
                              │ ini tampil di sini karena dikirim dari gudang  │
                              │ ini.                                           │
                              └──────────────────────────────────────────────┘
[⚠ Belum ada gudang retur] ──click──▶ "Toko Kenanga belum mengatur gudang retur, jadi belum ada gudang yang bisa
                                       menerima retur ini."
```

| | |
| --- | --- |
| the badge | a truck (the app's *Dikirim* icon) and the return warehouse's name alone — no *Kembali ke*; none set: `CircleAlert` and *Belum ada gudang retur*; warning tone as before |
| popover, not modal | the owner left it open (*"modal atau popover"*) — a popover: one or two sentences, read beside the row; a dialog would cover the list for a sentence |
| the popover | the title *Dikirim ke {gudang}* (or *Belum ada gudang retur*), then why: whose return warehouse it is, that only it accepts the return, and that the order is listed here because it shipped from here |
| opening | a click (a phone has no hover); the badge is the trigger, its accessible name the title |
| the row | does not open — the badge and the portalled popover stop their clicks |
| i18n | `returnList.goesTo` now *Dikirim ke {{warehouse}}* (the title and the name); new `goesToWhy`, `noReturnWarehouseWhy` |
| story | *Rows › The badge explains in a popover*, *No return warehouse says so* |

**What it narrows.** [another-warehouses-return-is-a-badge](#another-warehouses-return-is-a-badge) — its *says* row
(*Kembali ke {gudang}*) — carries a 🔄. The words *"Pesanan ini tampil di sini karena dikirim dari gudang ini"* state the
list's scope (*shipped from here or returning here*), unchanged.

```mermaid
flowchart LR
  B["badge — truck and the warehouse's name"] -->|"click"| P["popover — Dikirim ke, who accepts, why it is here"]
  N["badge — alert, Belum ada gudang retur"] -->|"click"| Q["popover — the seller has none set"]
  P -.->|"stops the click"| R["the row stays shut"]
  Q -.->|"stops the click"| R
```
