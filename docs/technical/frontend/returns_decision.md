# Decisions — Retur

The owner's decisions about the **Retur** screens — the warehouse's list of returns (`/inventories/returns`,
`pages/returns`), a return's own page (`pages/return-detail`) and Terima Retur (`pages/order-return-accept`). **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). What a return is, who accepts it and
the list as accepted are the business record: [return_decision.md](../../business/inventory/return_decision.md)
(the-retur-menu-is-the-warehouses-return-list, the-return-accept-page-is-accepted). That every return is handled here,
and not on the warehouse order list, is
[returns-are-handled-by-retur-not-the-order-list](warehouse_order_list_decision.md#returns-are-handled-by-retur-not-the-order-list).

| decision | what it settles |
| --- | --- |
| [retur-header-actions-are-full-size](#retur-header-actions-are-full-size) | Retur's header action — *Terima Retur* — is a full-size button through `HeaderActions`, not a small `xs` one; an icon on a phone as before |
| [retur-filters-are-the-order-lists](#retur-filters-are-the-order-lists) | Retur's filter strip is laid out as the warehouse order list's: the search fills the strip, the date and the team stay, marketplace and courier fold behind one Filter button (chips, Terapkan, named under the strip), Reset there from the start — 🔄 2026-12-24: the strip ends team · date · Filter, and the search's example is an order id |
| [retur-dates-follow-the-tabs](#retur-dates-follow-the-tabs) | the date filter reads one of two dates, named as the tabs: **Menunggu** (the day the order first entered `return` — it was *Diminta*), the default, or **Diterima** (the day it was accepted) — ⚠ Diterima not read yet, its window left out; the row's and the block's *Diminta* read *Menunggu* too |
| [another-warehouses-return-is-a-badge](#another-warehouses-return-is-a-badge) | a return this warehouse cannot accept says where it goes as a **badge** — *Kembali ke Gudang Cabang* / *Belum ada gudang retur*, warning tone, a warehouse icon — under the state on a row, beside it on a phone; it was small orange text — 🔄 2026-12-10: no *Kembali ke*, a truck and the name alone, why in a popover ([another-warehouses-return-explains-in-a-popover](#another-warehouses-return-explains-in-a-popover)) |
| [another-warehouses-return-explains-in-a-popover](#another-warehouses-return-explains-in-a-popover) | the badge is a truck and the return warehouse's name alone — no *Kembali ke*; a click opens a popover: *Dikirim ke …*, that only that warehouse accepts it, and why it is on this list; with none set, an alert, *Belum ada gudang retur*, and whose |
| [the-return-accept-is-accept-deliverys](#the-return-accept-is-accept-deliverys) | Terima Retur (`/inbound/returns/:orderId/accept` — 🔄 2026-12-11 `/inventories/returns/:orderId/accept`, [the-routes-are-back-under-inventories](context_decision.md#the-routes-are-back-under-inventories)) is drawn as Terima Restok: Back its icon, the header's *0 dari 4 pcs sudah di rak* + ready line that jumps to a line, the lines left and a 20rem info column right from `xl` (whose it is, the parcel, the courier's ask), *Dipesan [2 pcs]* with sound · dibuang · kurang under it, the confirm says the count; the page's own summary card and intro line are gone — against the business record's *summary* row, [the-business-record-still-draws-the-first-accept](#the-business-record-still-draws-the-first-accept) — 🔄 2026-12-10: the summary is back on top, in the app's summary cards ([the-return-accept-keeps-its-summary-on-top](#the-return-accept-keeps-its-summary-on-top)) — 🔄 2026-12-24: [terima-retur-is-terimas-own-body](#terima-retur-is-terimas-own-body) |
| [the-return-accept-keeps-its-summary-on-top](#the-return-accept-keeps-its-summary-on-top) | Terima Retur's summary is back at the top — under the header, over the lines and the info — as the app's summary cards (`SummaryStrip`, as a restock page's `BoxStats`): *Masuk rak* (the lead, with its racks), *Dibuang*, *Kurang*, *Label dicetak* with a borrowed line; no sentence under them — whose the loss is stays in the confirm · 🔄 the cards are now Terima Restok's five ([the-return-summary-is-the-restocks-five-cards](#the-return-summary-is-the-restocks-five-cards)) — 🔄 2026-12-24: [terima-retur-is-terimas-own-body](#terima-retur-is-terimas-own-body) |
| [the-return-summary-is-the-restocks-five-cards](#the-return-summary-is-the-restocks-five-cards) | Terima Retur's summary is Terima Restok's five cards — the same component (`BoxStatCards`), words and colouring: *Produk* (the lead), *Datang*, *Baik* with its racks, *Rusak* · *dibuang*, *Kurang* — then *Label dicetak* with a borrowed line · 🔄 2026-12-16: Baik, Rusak and Kurang's figures in their tone when above 0 ([a-box-cards-figure-is-coloured-when-there-is-one](restock_decision.md#a-box-cards-figure-is-coloured-when-there-is-one)) — 🔄 2026-12-24: [terima-retur-is-terimas-own-body](#terima-retur-is-terimas-own-body) |
| [a-retur-row-opens-the-order-terima-is-its-button](#a-retur-row-opens-the-order-terima-is-its-button) | every Retur row opens the order's page — a waiting one too — where its Retur section reads it ([the-warehouse-order-page-has-a-retur-section](warehouse_order_detail_decision.md#the-warehouse-order-page-has-a-retur-section)); the accept page opens only from a button: the row's *Terima*, the order page's *Terima Retur*, the header's *Terima Retur* · 🔄 the row opens the return's own address now ([a-return-has-its-own-address](#a-return-has-its-own-address)) |
| [a-return-has-its-own-address](#a-return-has-its-own-address) | a return is read at its own address, `/inbound/returns/:id` — the warehouse order page mounted as the return's: *Retur #101*, Retur leading the sections, Back to Retur's list, the menu on Retur; what every Retur row opens. An order that is not a return, asked there, lands on its order page — 🔄 2026-12-11 `/inventories/returns/:id`, [the-routes-are-back-under-inventories](context_decision.md#the-routes-are-back-under-inventories) — 🔄 2026-12-24: the address holds a page of its own now, not the order's — [a-return-page-folds-what-the-door-does-not-read](#a-return-page-folds-what-the-door-does-not-read) |
| [the-retur-lists-columns](#the-retur-lists-columns) | Retur's table in the restock list's order — the seller, the parcel, the order id, the customer, the goods as the restock's; no shop, no *Jumlah*; two cards over it — 🔄 2026-12-31: a late row and its age are red, and a line under the cards says what narrows them, [the-cards-count-the-returns-not-the-tabs](#the-cards-count-the-returns-not-the-tabs) |
| [a-return-page-folds-what-the-door-does-not-read](#a-return-page-folds-what-the-door-does-not-read) | a return's own page: the restock's table of goods; Kiriman and Info show what the door looks at and fold the rest — nothing folded on a phone |
| [terima-retur-is-terimas-own-body](#terima-retur-is-terimas-own-body) | Terima Retur is the accept page the restocks, transfers and parcels share, with a return's own cards, labels and confirm lines |
| [a-returned-line-offers-its-old-racks](#a-returned-line-offers-its-old-racks) | a returned line's put-away offers the racks its units were taken from, before any other |
| [the-cards-count-the-returns-not-the-tabs](#the-cards-count-the-returns-not-the-tabs) | Retur's tabs carry no count; the two cards do, and a line under them says they follow the team filter alone; a return past a week is red — the row's ground, its age a badge, a phone card's edge |
| [a-phones-return-card-is-held-for-terima](#a-phones-return-card-is-held-for-terima) | on a phone a return's card draws no button: a tap opens the return, a hold opens Terima Retur — and where there is none, a toast says why |
| [terima-retur-answers-with-one-card](#terima-retur-answers-with-one-card) | *Terima Retur* opens listening with no field — Input Manual is a button; what a scan finds is one card: the parcel as its label names it, then the one thing to do with it, or why there is none |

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

🔄 **2026-12-24** — the strip reads search · team · date · Filter: the date after the team, the panel last. The search's
example is an order id.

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

## the-return-accept-is-accept-deliverys

> Owner, in chat (2026-12-10): *"nanti saja givennya, buat mirip dengan restock accept"* — the acceptance's given for the
> return accept is put off; the page is made like Terima Restok's.

```
←  Terima Retur #101 [Retur]              [0 dari 4 pcs] sudah di rak        [📦 Terima Retur]
                                           ⓘ Belum diisi: rak · Kaos Polos Hitam — M  +2 lainnya
┌─ lines ──────────────────────────────────────────────────────────┐  ┌─ info (20rem) ───────────┐
│ ▣ Kaos Polos Hitam — M   │ Yang kembali       │ Taruh ke rak      │  │ Retur     #101           │
│ Dipesan [2 pcs]          │ Kurang [0] Rusak [0]│ [Pilih rak ▾] [2] │  │ Order ID  SP-2409-… ⧉    │
│ ─────────────            │ (Catatan once >0)   │ + Pisah ke Rak…   │  │ Tim       ◯ Toko Melati  │
│ Layak — masuk rak     2  │                     │                   │  │ Toko      [Shopee] …     │
│ Dibuang (rusak)       0  │                     │                   │  ├──────────────────────────┤
│ Kurang                0  │                     │                   │  │ Paket: Kurir · Nomor resi│
│ (a borrowed line: the code to print)          │                   │  │ · Menunggu sejak         │
└──────────────────────────────────────────────────────────────────┘  ├──────────────────────────┤
                                                                       │ Biaya kurir di pintu     │
 Terima → confirm:  Layak [2 pcs]  Dibuang [1 pcs]  Kurang [1 pcs]     │ Jumlah · Untuk apa       │
                    Masuk rak A-01-1 × 1 · Label dicetak [1 pcs]       └──────────────────────────┘
                    Biaya kurir dibayar gudang Rp 15.000
                    ⓘ 2 unit ditanggung Toko Melati, bukan gudang ini — …
```

| | as Terima Restok's | here |
| --- | --- | --- |
| Back | its icon alone on every width ([the-accept-page-puts-the-box-left-and-the-info-right](restock_decision.md#the-accept-page-puts-the-box-left-and-the-info-right)), its words its name and hover | `return-accept-back`, an `IconButton` |
| the header's count | [the-pcs-alone-is-highlighted](restock_decision.md#the-pcs-alone-is-highlighted), [the-box-count-says-its-state-in-colour](restock_decision.md#the-box-count-says-its-state-in-colour) | *{placed} dari {sound} pcs* + *sudah di rak* — what a return's crew does is put the sound units away. Tone: still placing → info; done and every unit sound → success; done with something broken or missing → warning; broken + missing above a line → error |
| what it waits for | `ReadyLine` ([a-save-button-says-what-it-waits-for](context_decision.md#a-save-button-says-what-it-waits-for)); [the-ready-line-jumps-to-what-it-names](restock_decision.md#the-ready-line-jumps-to-what-it-names) | each unfinished line, first blocker first: *hitungan yang pas · {name}* (above the line), else *rak · {name}*; a link scrolls to the line clear of the sticky header and it blinks. The courier's ask never holds Terima ([the-couriers-charge-note-is-optional](../../business/balance/context_decision.md#the-couriers-charge-note-is-optional)), so it is never named |
| layout | [the-accept-page-puts-the-box-left-and-the-info-right](restock_decision.md#the-accept-page-puts-the-box-left-and-the-info-right) | lines left, a 20rem info column right from `xl`; narrower, one column — the lines, then the info (two cards side by side from `lg`, capped `5xl`) |
| a line | three parts by the COLUMN's width, not the window's | the same widths — `lineLayout` moved to `features/inventory/countedLineLayout.ts`, shared |
| under *Dipesan* | [the-pcs-alone-is-highlighted](restock_decision.md#the-pcs-alone-is-highlighted); Baik · Rusak · Kurang under it | *Dipesan [N pcs]*; *Layak — masuk rak* (success) · *Dibuang (rusak)* (error) · *Kurang* (warning) under it — moved out of *Yang kembali*, which keeps the two typed numbers and the note |
| info | who · the parcel · the courier's charge | **whose**: *Retur #id*, Order ID (copies), Tim, Toko; **the parcel**: Kurir, Nomor resi (copies), *Menunggu sejak* — the first timeline row into `return`, Retur's Menunggu date ([retur-dates-follow-the-tabs](#retur-dates-follow-the-tabs)); then **the courier's ask** in its own card |
| the courier's ask | asked first, then filled, a slip photo ([the-cod-paid-is-said-in-its-own-section](restock_decision.md#the-cod-paid-is-said-in-its-own-section)) | **not copied** — still the two fields, open, as the return accept always had them ([a-return-may-carry-the-couriers-ask](../../business/balance/context_decision.md#a-return-may-carry-the-couriers-ask)): a return's request has no slip photo, and the tester's specs type straight into `return-accept-charge` |
| the confirm | [the-confirm-says-the-count](restock_decision.md#the-confirm-says-the-count) | Layak · Dibuang · Kurang in pcs, in their tones (grey at 0); *Masuk rak* by rack; *Label dicetak* with a borrowed line; the courier's charge or *Tidak ada biaya kurir*; the borne-by sentence; then *Unit layak masuk ke rak yang Anda pilih. Ini tidak dapat dibatalkan.* |
| gone | — | the page's own summary card (`ReturnSummary` → `ReturnConfirmSummary`, in the confirm) and the intro line — 🔄 the summary is back on top: [the-return-accept-keeps-its-summary-on-top](#the-return-accept-keeps-its-summary-on-top) |
| arrives | `ListSkeleton` while loading, `animationStyle="enter"` | the same; *Buka Pesanan* carries ↗ |
| shared | — | `PcsMark` moved to `components/badges/` (a story beside it); `countedLineLayout` to `features/inventory/` |
| test ids | — | every one the tester's specs use is kept; `return-accept-ready` / `return-accept-progress` are now the ready line's box (`return-accept-ready-line-*` inside). New: `return-accept-count-pcs`, `return-accept-ordered-<item>-pcs`, `return-accept-outcome-<item>`, `return-accept-info*`, `return-accept-confirm-*`, `return-accept-loading`. Gone: `return-accept-summary-*` — 🔄 back, as summary cards ([the-return-accept-keeps-its-summary-on-top](#the-return-accept-keeps-its-summary-on-top)) |
| stories | — | *Pages/Warehouse/OrderReturnAccept* — Default (the pcs, the ready line, the info) and Mobile, then a folder per part of the screen ([stories-are-grouped-by-the-part-of-the-screen](context_decision.md#stories-are-grouped-by-the-part-of-the-screen); owner: *"storynya directory"*): Accept, Count, PutAway, Relabel, Charge, Refused, FromRetur. The confirm's figures: *Accept › Whole parcel accepted*, *Count › Short and broken*, *Relabel › Code to print*, *Charge › No note needed*; the jump: *Accept › Jumps to the line*. *Components/Badges/PcsMark* |

**What it narrows.** The return accept as first drawn ([the-return-accept-page-is-accepted](../../business/inventory/return_decision.md#the-return-accept-page-is-accepted)):
its page summary, its progress words and its *Ordered N* — the business record's, so listed under
[the-business-record-still-draws-the-first-accept](#the-business-record-still-draws-the-first-accept), not edited. The tester's two specs that read
`return-accept-ordered-<item>` as exactly *Ordered 4* / *Ordered 2* now read *Ordered 4 pcs* — reported, not edited.

```mermaid
flowchart LR
  R["Terima Restok"] -->|"the same shape"| A["Terima Retur"]
  A --> H["header — icon Back, pcs in its tone, ready line"]
  A --> L["lines left — Dipesan pcs, what it comes to under it"]
  A --> I["info right from xl — whose, the parcel, the courier's ask"]
  A --> C["confirm — says the count, the racks, the labels, who bears the loss"]
  H -->|"a link"| L
  R -.->|"not copied"| X["the asked-first charge and its slip photo"]
```

🔄 **2026-12-24** — no longer *drawn as* Terima Restok: it is that page's own body
([terima-retur-is-terimas-own-body](#terima-retur-is-terimas-own-body)). What this table lists as the return's own (its copy
of the header count, the lines, the confirm) is gone with the page's own components.

## the-return-accept-keeps-its-summary-on-top

> Owner, in chat (2026-12-10), after [the-return-accept-is-accept-deliverys](#the-return-accept-is-accept-deliverys):
> *"aku ingin symmary di atas"*; to the old card of big numbers restored there, *"terlalu besar"*; then *"pakai summary
> card saja"*; and of the sentence under the cards (*ⓘ Semua unit layak dan kembali ke rak.*), *"ini tidak perlu"*.

```
←  Terima Retur #101 [Retur]                       [0 dari 4 pcs] sudah di rak   [📦 Terima Retur]
───────────────────────────────────────────────────────────────────────────────────────────────
┌ Masuk rak ──────────┐ ┌ Dibuang ──────────────┐ ┌ Kurang ───────────┐ ┌ Label dicetak ─────────┐
│ 3 pcs               │ │ 1 pcs                 │ │ 0 pcs             │ │ 1 pcs                  │
│ A-01-1 × 2 · B-02-1 │ │ Rusak — tidak masuk   │ │ Tidak ada di paket│ │ Unit pinjaman, diganti │
└─────────────────────┘ └───────────────────────┘ └───────────────────┘ └────────────────────────┘
   (the lead, pale blue)                                                  (only with a borrowed line)
[ lines …                                                     ]  [ info … ]
```

| | |
| --- | --- |
| where | full width under the header (and under a phone's progress), over the lines and the info column |
| shape | the app's summary cards — `SummaryStrip` + `SummaryCard` (`features/orders/SummaryCard.tsx`), as a restock page's `BoxStats`; never a card of big `Stat` numbers (*"terlalu besar"*) |
| the cards | **Masuk rak** — the lead (`emphasis`, the whole row on a phone): the sound pcs, its line the racks (*A-01-1 × 2 · B-02-1 × 1*) or *dari N dipesan* before any; **Dibuang** — broken pcs, *Rusak — tidak masuk rak*; **Kurang** — missing pcs, *Tidak ada di paket*; **Label dicetak** — only with a borrowed line, *Unit pinjaman, diganti label* |
| figures | in pcs (*{n} pcs*), as the header's count and the lines say them; no tone — a summary card is not a status, as `BoxStats`'s Rusak and Kurang |
| under the cards | nothing (*"ini tidak perlu"*) — whose the loss is (*N unit ditanggung Toko Melati …*) stays in the confirm (`ReturnConfirmSummary`) |
| live | it moves as the crew types; not a control |
| test ids | `return-accept-summary` (the strip), `-shelf` / `-thrown` / `-missing` / `-labels` (a card; its figure `-value`), `-racks` (the lead's line) |
| i18n | `picking.returnAccept.summaryShelf`, `summaryShelfOf`, `summaryThrown(Hint)`, `summaryMissing(Hint)`, `summaryLabels(Hint)` — the keys the first summary had |
| stories | *OrderReturnAccept › Default* (the figures, over the lines, no sentence), *Count › Short and broken* (it moves), *Relabel › Code to print* (the labels card) |

🔄 *(2026-12-10)* **The cards are Terima Restok's five now** —
[the-return-summary-is-the-restocks-five-cards](#the-return-summary-is-the-restocks-five-cards). *Masuk rak* became *Baik*
(no longer the lead — *Produk* is), *Dibuang* became *Rusak* with *dibuang* under it, *Produk* and *Datang* were added; the
*the cards*, *figures*, *test ids* and *i18n* rows above are what it replaced.

**What it narrows.** [the-return-accept-is-accept-deliverys](#the-return-accept-is-accept-deliverys) — its *gone* row and
its test ids' *Gone: return-accept-summary-\** carry a 🔄. The business record's *summary* row is met again but for its
sentence ([the-business-record-still-draws-the-first-accept](#the-business-record-still-draws-the-first-accept)).

```mermaid
flowchart TB
  H["the header — pcs in its tone, the ready line, Terima"] --> S["the summary cards — Masuk rak, Dibuang, Kurang, Label dicetak"]
  S --> G["the lines and the info"]
  G -->|"Terima"| C["the confirm — the count again, and whose the loss is"]
```

## the-return-summary-is-the-restocks-five-cards

> Owner, in chat (2026-12-10), asking *"di restock ada 5 tapi retur cuma 3 kenapa?"*, then to the recommendation (the
> restock's five, a return's racks and *dibuang* in the cards' lines, labels a sixth): *"samakan seperti restock"* — and
> *"sama pewarnaan pcs nya"*.

```
←  Terima Retur #101 [Retur]                              [2 dari 2 pcs] sudah di rak   [📦 Terima Retur]
┌ Produk ─────────┐ ┌ Datang ─────────┐ ┌ Baik ──────────────────┐ ┌ Rusak ──┐ ┌ Kurang ─┐ ┌ Label dicetak ─────────┐
│ 3               │ │ 3 pcs           │ │ 2 pcs                  │ │ 1 pcs   │ │ 1 pcs   │ │ 2 pcs                  │
│ 4 pcs dipesan   │ │ dari 4 dipesan  │ │ A-01-1 × 1 · B-02-1 × 1│ │ dibuang │ │         │ │ Unit pinjaman, diganti │
└─────────────────┘ └─────────────────┘ └────────────────────────┘ └─────────┘ └─────────┘ └────────────────────────┘
  the lead                                                                                  only with a borrowed line
```

| | |
| --- | --- |
| why they differed | not a decision: Terima Retur's cards were its old summary sentence split up (rak · dibuang · kurang · label), Terima Restok's are the restock page's own five ([terima-leads-with-the-box-stats](restock_decision.md#terima-leads-with-the-box-stats)) |
| the component | **`BoxStatCards`**, moved to `features/inventory/BoxStatCards.tsx` — the restock pages, Terima Restok and Terima Retur read one component; `BoxStats` (`features/restock/`) is it over a saved restock |
| the five | **Produk** — the lines, *N pcs dipesan*; **Datang** — sound + broken, *dari N dipesan*; **Baik** — the sound units, its line the racks they go onto (*A-01-1 × 1 · B-02-1 × 1*), *masuk stok* until one is picked; **Rusak** — *dibuang* under it once there is one, a return's broken units being always thrown away; **Kurang** |
| the sixth | **Label dicetak** — only with a borrowed line, after the five, in the same words (`BoxStatCard`) |
| colouring | Terima Restok's: **Produk** is the lead card (pale, its figure in the lead tone), every pcs figure plain. It was *Masuk rak* as the lead, its pcs in the lead tone. The header's pcs mark and a line's marks were already Terima Restok's tones |
| counted | from the start — a return is every unit back and sound until the crew says otherwise — so the cards never read *belum dihitung* |
| words | the cards' plural: *1 pc* in English (*1 pcs* in Indonesian) |
| test ids | `return-accept-stats`, `return-accept-stat-products` / `-received` / `-good` / `-broken` / `-missing` / `-labels` (`-value` on each figure), `return-accept-summary-racks` (Baik's line). Gone: `return-accept-summary`, `-summary-shelf` / `-thrown` / `-missing` / `-labels` |
| i18n | the restock cards' own keys; `picking.returnAccept.statThrown` (*dibuang*) is new, `summaryLabels(Hint)` stay; `summaryShelf(Of)`, `summaryThrown(Hint)`, `summaryMissing(Hint)` are gone |
| stories | *OrderReturnAccept › Default* (the five from the start, Produk the lead, Baik plain, no labels card), *Count › Short and broken* (Datang 3, Baik 2 by rack, Rusak 1 · thrown away, Kurang 1), *Relabel › Code to print* (the labels card) |

🔄 **2026-12-16** — *every pcs figure plain* no longer holds: Baik's figure is green, Rusak's red, Kurang's amber when above 0, a 0 plain — the restock's colouring, which a return keeps by *"sama pewarnaan pcs nya"* ([a-box-cards-figure-is-coloured-when-there-is-one](restock_decision.md#a-box-cards-figure-is-coloured-when-there-is-one)). The cards stay grey; Produk still leads.

**What it narrows.** [the-return-accept-keeps-its-summary-on-top](#the-return-accept-keeps-its-summary-on-top) — its
cards, figures, test ids and i18n rows (🔄 there). Its place, its liveness and *nothing under the cards* stand.

```mermaid
flowchart TD
  C["BoxStatCards — features/inventory"] --> R1["the restock pages — BoxStats, a saved restock"]
  C --> R2["Terima Restok — the box being counted"]
  C --> R3["Terima Retur — the parcel being counted back in"]
  R3 --> L["Baik's line — the racks, Rusak's line — dibuang"]
  R3 --> X["a sixth card — Label dicetak, with a borrowed line"]
```

## a-retur-row-opens-the-order-terima-is-its-button

> Owner, in chat (2026-12-10), asking *"detail return tidak ada?"*, then to a Retur section on the order's page:
> *"buat, klik di tabel buka detail, terima cuma dari button"*.

```
Retur  ── a row ────────────────────────────────────────────── [Terima]
          click anywhere on it            → /outbound/warehouse-orders/:id/detail   (Retur section there)
          click Terima                    → /inbound/returns/:id/accept
          (a return going elsewhere has no Terima — its badge explains, the row still opens the order)
```

| | |
| --- | --- |
| a row | **always the order's page**, waiting or accepted, the list's address riding along for Back — it was the accept page for a waiting row a writer could act on |
| the accept page | **only from a button**: the row's *Terima* (desktop cell, phone block), the order page's header *Terima Retur*, Retur's header *Terima Retur* (Receive a Return, by search) |
| a monitor | unchanged — the order's page, no *Terima* |
| stories | *Rows › A waiting row opens the order*, *Terima opens the accept page*, *Semua a waiting row opens its order*, *Semua opens every row's order*; *Mobile Terima opens the accept page* |

🔄 *(2026-12-10)* **The row opens the return's own address** — owner *"buat routenya sendiri di /inbound/returns/:id"*
([a-return-has-its-own-address](#a-return-has-its-own-address)): `/inbound/returns/:id`, not
`/outbound/warehouse-orders/:id/detail`. The *a row* row above is what it replaced; the button rule stands.

**What it narrows.** The row behaviour Retur was built with (`openRow` in `pages/returns/index.tsx`), and the business
record's *a row opens the accept page* — see
[the-business-record-says-a-row-opens-the-accept-page](#the-business-record-says-a-row-opens-the-accept-page).

```mermaid
flowchart LR
  R["a Retur row"] -->|"click"| O["the order's page — Retur section"]
  T["the row's Terima"] -->|"click"| A["Terima Retur — the accept page"]
  O -->|"header Terima Retur"| A
```

## a-return-has-its-own-address

> Owner, in chat (2026-12-10), after Retur's rows were made to open the order's page with its Retur section:
> *"buat routenya sendiri di /inbound/returns/:id"*.

```
/inbound/returns                      Retur's list                    ← the menu: Barang Masuk › Retur
/inbound/returns/101                  ←  Retur #101 ⧉ [Retur]                              [📦 Terima Retur]
                                      ┌ ▸ Retur  ┐  ┌ Retur ── five cards · Menunggu sejak ┐  ┌ Info    ┐
                                      │   Barang │  ┌ Barang ────────────────────────────┐  ┌ Catatan ┐
                                      │   Info … │  ┌ Pengiriman ┐ ┌ Timeline ┐            ┌ Tag     ┐
/inbound/returns/101/accept           Terima Retur — only from a button
/inbound/returns/103  (not a return)  → /outbound/warehouse-orders/103/detail
```

| | |
| --- | --- |
| the address | **`/inbound/returns/:orderId`** — under Retur, so the menu stays on Retur (longest prefix) and the list, the return and its accept are one family of addresses |
| the page | the warehouse order page (`pages/warehouse-order-detail`) mounted **`as="return"`** — the same order read and sections, not a copy: a second page drawing the same order would drift from the first |
| as a return | titled ***Retur #101*** (copies the number, as the order page); **Retur leads** the sections and the nav, then Barang, Info, Catatan, Tag, Pengiriman, Timeline; **Back** defaults to Retur's list (or where it was opened) |
| not a return | an order that is neither `return` nor `return_completed`, asked there, is sent (replace) to `/outbound/warehouse-orders/:id/detail` |
| what opens it | every Retur row, desktop and phone, waiting and accepted, a monitor's too ([a-retur-row-opens-the-order-terima-is-its-button](#a-retur-row-opens-the-order-terima-is-its-button), 🔄) |
| the order's own page | keeps its Retur section under Barang ([the-warehouse-order-page-has-a-retur-section](warehouse_order_detail_decision.md#the-warehouse-order-page-has-a-retur-section)) |
| stories | its own folder, *Pages/Warehouse/ReturnDetail* (`warehouse-order-detail/stories/return-detail/`) — *Default* (waiting) and *Mobile*; *States › Accepted*; *Address › Back goes to Retur*, *Not a return is its order*; Retur's *Rows* land on `/inbound/returns/:id` (`at-return`) |

**What it narrows.** [a-retur-row-opens-the-order-terima-is-its-button](#a-retur-row-opens-the-order-terima-is-its-button)'s
*a row* (🔄 there); the business record's *an accepted return opens the order's page* — see
[the-business-record-says-a-row-opens-the-accept-page](#the-business-record-says-a-row-opens-the-accept-page).

```mermaid
flowchart LR
  L["/inbound/returns — Retur"] -->|"a row"| R["/inbound/returns/:id — Retur #id"]
  L -->|"Terima"| A["/inbound/returns/:id/accept"]
  R -->|"Terima Retur"| A
  R -->|"not a return"| O["/outbound/warehouse-orders/:id/detail"]
```

🔄 **2026-12-24** — `/inventories/returns/:id` is `pages/return-detail`, a page of its own in the shape of the warehouse's
restock, transfer and parcel pages; the order's page no longer takes `as="return"`. The address, Back to Retur's list, and
an order that is no return being sent to its order page all stand. What is on it:
[a-return-page-folds-what-the-door-does-not-read](#a-return-page-folds-what-the-door-does-not-read).

## the-retur-lists-columns

> Owner, 2026-12-24 — as understood: the date filter goes last before the panel; the shop is not needed; the search's
> example is an order id; *Jumlah* goes and the goods are said as the restock list says them; the status is *Menunggu* or
> *Diterima*; a return bound for another warehouse says so under its order id.

```
 [Retur menunggu 7]  [Lewat 7 hari 2]
 [⌕ mis. SP-2409-…                ] [Semua tim ⌄] [Menunggu · semua tanggal ⌄] [≡ Filter]

 #    Penjual      Pengiriman   Order ID           Pelanggan    Produk          Status      Menunggu       Aksi
 101  Toko Melati  [JNE]        SP-2409-… ⧉        Rina Kusuma  2 produk · 4    [Menunggu]  2 Des 14:47    [Terima]
      [SL-01]      JNE0123… ⧉   (🚚 Gudang Cabang) 0812-…       SKU-… +1                    22 hari lalu
```

| | |
| --- | --- |
| two cards | *Retur menunggu* leads; *Lewat 7 hari*, red once there is one — the returns the warehouse is late with. Its age on the row is red too |
| Produk | how many products and pieces over the first SKU, the rest in the dialog — [a-list-product-cell-is-the-restock-lists](context_decision.md#a-list-product-cell-is-the-restock-lists). A return another warehouse shipped is read one call each, marked `interim` (`lines`) |
| Diterima | a column on Diterima and Semua only; Aksi leaves on Diterima and for a monitor |
| short or broken | an accepted return should say *kurang N* / *rusak N* under its status, as a restock does. What the accept recorded has no read, so it is marked `missing` (`count`) |
| the family | [the-restock-lists-columns](restock_decision.md#the-restock-lists-columns) |
| pinned by | *Pages/Warehouse/Inventories/Returns/List/Rows*: `Columns`, `Past a week is late`, `The products open their dialog` |

```mermaid
stateDiagram-v2
  [*] --> Menunggu: the order goes to return
  Menunggu --> Diterima: Terima Retur, in the return warehouse
  Menunggu --> Hilang: it never arrives, and it leaves this list
```

## a-return-page-folds-what-the-door-does-not-read

> Owner, 2026-12-24 — as understood, over three passes: the goods as the restock page's table, what is broken or short said
> under its line; the courier and the resi at the top, under the waiting time; the team in Info; dates first in Info; the
> rest folded, with no lines between the facts; on a phone nothing is folded.

```
 Produk    ←  Retur #101  [Menunggu]                                       [✓ Terima Retur]
 Kiriman      (🧾 SP-2409-… ⧉) (▥ JNE0123… ⧉)
 Info      ┌ Produk ─────────────────────────────┐ ┌ Kiriman ──────────────────┐
 Tag       │ [Produk][Datang][Baik][Rusak][Kurang]│ │ Menunggu sejak · Kurir     │
 Catatan   │ Produk · Dipesan · Datang · Baik …   │ │ Label pengiriman           │
 Riwayat   │   ▌ Rusak 1 — the crew's note        │ │ ⌄ Lihat Selengkapnya       │  the customer, the address
           └──────────────────────────────────────┘ └────────────────────────────┘
           ┌ Catatan ─────────────────────────────┐ ┌ Info ── the dates          ┐
           ┌ Riwayat ─────────────────────────────┐ │ ⌄ Lihat Selengkapnya       │  team, shop, who, the buyer
                                                    ┌ Tag ───────────────────────┐
```

| | |
| --- | --- |
| Produk | the restock page's cards and table; a line with a problem has its note under it. Until the accept's count can be read, the figures are a dash, never a 0 (`count`, `missing`) |
| the order id and the resi | pills under the title |
| Riwayat | which side moved it — *Penjual* or *Gudang* — after the person ([a-timeline-step-is-headed-by-its-date-and-person](context_decision.md#a-timeline-step-is-headed-by-its-date-and-person)) |
| a phone | five tabs, Info inside Kiriman; Terima Retur the button at Produk's foot, Tambah Tag at Tag's |
| the order's page | keeps its own Retur section ([the-warehouse-order-page-has-a-retur-section](warehouse_order_detail_decision.md#the-warehouse-order-page-has-a-retur-section)) |
| test ids | the order page's (`warehouse-order-…`), which the e2e specs read at this address |
| pinned by | *Pages/Warehouse/Inventories/Returns/Detail* |

## terima-retur-is-terimas-own-body

> Owner, 2026-12-24 — as understood: start Terima Retur, as the other accept pages.

```mermaid
flowchart LR
  B["ReceiveBoxView — the lines, the racks, the notes, the charge, the confirm"]
  R["Terima Restok"] --> B
  T["Terima Transfer"] --> B
  P["Terima Paket"] --> B
  X["Terima Retur"] --> B
  X --> O["its own: who may be here, its cards, the label to stick, the print step"]
```

| | |
| --- | --- |
| the body | `features/receiving/ReceiveBoxView`, `source="return"`. A rule learned on one accept page reaches the return's |
| opens whole | every unit back and good, so a whole parcel asks only for its racks; what is broken or short is typed |
| a problem's note | one note a line, optional; no photo — a return's request carries none |
| the courier's charge | added only if one was asked, in the shared form without a slip ([a-return-may-carry-the-couriers-ask](../../business/balance/context_decision.md#a-return-may-carry-the-couriers-ask)) |
| a borrowed line | says the code to stick and how many, on its card; the labels print once accepted |
| the confirm | the order's identity card, *Status berubah*, the count, the racks, the labels, whose the loss is ([an-act-names-its-record-and-its-status-move](context_decision.md#an-act-names-its-record-and-its-status-move)) |
| no expiry, no price | a return keeps the batch's own |
| pinned by | *Pages/Warehouse/Inventories/Returns/Accept*; *Features/Receiving/InfoFormDialog*, `RelabelInfo` |

## a-returned-line-offers-its-old-racks

> Owner, 2026-12-24 — as understood: the rack a product was taken from belongs in the accept, not on the return's page.

```
 Penempatan
 ↶ Diambil dari      (▦ A-01-2) (▦ B-02-1)      ← a tap puts the line there
   Pernah ditaruh di (▦ C-01-1)
```

| | |
| --- | --- |
| which racks | the ones the order's own picking took this product from, read by this warehouse |
| before the others | a rack on both lists is said once, under *Diambil dari* |
| another warehouse shipped it | nothing to offer: those racks are not here |
| pinned by | *…/Returns/Accept/PutAway*: `Taken-from racks first` |

## the-cards-count-the-returns-not-the-tabs

> Owner, 2026-12-31 — as understood: redraw Retur's list as the warehouse's other lists.

```
 [Retur menunggu 7]  [Lewat 7 hari 2]
 ⓘ Filter tim mempengaruhi statistik.
 [⌕ …                    ] [Semua tim ⌄] [Menunggu · semua tanggal ⌄] [≡ Filter]
 Menunggu │ Diterima │ Semua                                    ← no count on a tab; pills on a phone

 #108  …  Menunggu  3 Sep 10:12                                 ← the row's ground pale red
                    [⏱ 4 bulan yang lalu]
```

| | |
| --- | --- |
| the cards | every return waiting, and those past a week, whatever the search, the date and the panel hold — what the warehouse owes does not shrink with a filter. Only the team narrows them |
| late | past seven days of waiting: the row pale red, a step darker under the pointer; its age a red badge with a clock; a phone card's edge red |
| the family | [a-list-counts-the-statuses-still-open](context_decision.md#a-list-counts-the-statuses-still-open), the warehouse order list's caption and its overdue row |
| pinned by | *Pages/Warehouse/Inventories/Returns/List/Filters*: `The cards follow the team alone` · *Rows*: `Past a week is late` |

## a-phones-return-card-is-held-for-terima

> Owner, 2026-12-31 — as understood: a held card with no act must say so, not answer with nothing.

```mermaid
flowchart TD
  C["a return's card"] -->|"tap"| P["the return's page — Terima Retur at its foot"]
  C -->|"hold"| Q{"may this warehouse accept it?"}
  Q -->|"yes"| S["a sheet — Terima Retur"]
  Q -->|"accepted already, another warehouse's, no return warehouse"| T["a toast — Tidak ada aksi untuk retur #N, and why"]
```

| | |
| --- | --- |
| the card | the warehouse order list's: whose it is and who bought it, the order id and where it goes, the courier and the resi with how much is in it |
| the hint over the cards | only while a card on the page has Terima; a monitor has no hold and no toast |
| ⚠ this list only | [a-phone-card-with-acts-is-held-for-them](context_decision.md#a-phone-card-with-acts-is-held-for-them) still says *no act, no hold* for the other lists |
| pinned by | *…/Returns/List*: `Mobile` |

## terima-retur-answers-with-one-card

> Owner, 2026-12-31 — as understood: Input Manual is opened by a button first; the found parcel needed a better design.

```
 Terima Retur                                                          ✕
 ▣ Hasil untuk SPX0945608681                        [⌨ Input Manual]
 ┌──────────────────────────────────────────────────────────┐
 │ [JNE]  SPX0945608681 ⧉                          [Retur]  │
 │        JNE · #109                                        │
 │ Order ID      Toko               Pelanggan     Isi       │
 │ LZ-4471955 ⧉  [L] Melati Grosir  Bu Indah      4 pcs     │
 ├──────────────────────────────────────────────────────────┤
 │ (✓) Hitung barangnya, lalu taruh di rak.  [Terima Retur] │
 └──────────────────────────────────────────────────────────┘
```

| the parcel | the card's foot |
| --- | --- |
| in return, to this warehouse | *Hitung barangnya, lalu taruh di rak.* · **Terima Retur** |
| shipping, shipped, completed, in a problem | *Belum berstatus Retur — paksa dulu, lalu terima.* · **Paksa Retur** |
| in return, to another warehouse or to none | where it goes, or whose team has set none · no button |
| anything else | why it cannot be received · no button |

| | |
| --- | --- |
| Input Manual | under the scan icon at first, beside the results after; Enter or the magnifier searches and folds the field back to its button, so the scanner is heard again |
| nothing found | the app's empty hint, with the code that was searched |
| replaces | the field that was there from the start, in [receive-a-return-says-what-a-scan-finds](warehouse_order_list_decision.md#receive-a-return-says-what-a-scan-finds); what a scan can find, said before the first one, stands |
| built | `features/orders/ReceiveReturnDialog` |
| pinned by | *…/Returns/List/Receive Return* |

# Contradiction

## the-business-record-still-draws-the-first-accept

[the-return-accept-is-accept-deliverys](#the-return-accept-is-accept-deliverys) draws the return accept as Terima Restok's.
The business record of the page as first accepted still describes the earlier shape — not ours to edit (the owner's tree):

| site | it said | now |
| --- | --- | --- |
| business — [the-return-accept-page-is-accepted](../../business/inventory/return_decision.md#the-return-accept-page-is-accepted), *the summary* | a summary on the page: on the shelf by rack · thrown away · missing · labels to print, and *N units are borne by …* | the figures on the page again, as summary cards ([the-return-accept-keeps-its-summary-on-top](#the-return-accept-keeps-its-summary-on-top)); the sentence only in the confirm (*"ini tidak perlu"*) |
| same, *Accept* | progress *"2 of 4 sound pcs on a rack · 2 lines to finish"* | *2 dari 4 pcs sudah di rak* + the ready line naming the first line to finish (*+1 lainnya*) |
| same, *a line* | *Ordered N* | *Dipesan [N pcs]* |
| e2e — `return_warehouse_wants_to_accept.spec.ts:220`, `return_warehouse_wants_to_list_returns.spec.ts:316` | `return-accept-ordered-<item>` has the text *Ordered 4* / *Ordered 2* | *Ordered 4 pcs* — `toContainText`, or the `-pcs` mark, would read it |

**→ Recommend:** the owner's later word holds — every figure the summary row names is on the page again; only the
borne-by sentence moved, to the confirm. The business rows read as a layout, so the owner may want to re-word them in
their own tree; the two e2e lines are the tester's to update.

```mermaid
flowchart LR
  D["2026-12-10: the-return-accept-is-accept-deliverys"] -.->|"reported"| B1["business: the-return-accept-page-is-accepted — the summary"]
  D -.->|"reported"| B2["same — the progress words"]
  D -.->|"reported"| B3["same — Ordered N"]
  D -.->|"reported"| E["the tester's two e2e lines"]
```

## the-business-record-says-a-row-opens-the-accept-page

[a-retur-row-opens-the-order-terima-is-its-button](#a-retur-row-opens-the-order-terima-is-its-button) makes every Retur
row open the order. The business record still says otherwise — not ours to edit (the owner's tree):

| site | it says | now |
| --- | --- | --- |
| business — [the-retur-menu-is-the-warehouses-return-list](../../business/inventory/return_decision.md#the-retur-menu-is-the-warehouses-return-list), *the verdict* | *"a row opens the accept page already accepted"* | a row opens the return's own page, `/inbound/returns/:id`; *Terima*, a button, opens the accept page |
| business — [the-retur-list-prototype-is-accepted](../../business/inventory/return_decision.md#the-retur-list-prototype-is-accepted), *the verdict* | *"an accepted return opens the order's page"*; `pages/return-detail` removed | it opens `/inbound/returns/:id` — the order's page mounted as the return's ([a-return-has-its-own-address](#a-return-has-its-own-address)); still no return page of its own drawn apart from the order |
| e2e — `return_warehouse_wants_to_list_returns.spec.ts:364` | a click on B's row (a return going elsewhere) lands on `…/accept-return` and reads *This return goes to …* | the row opens `/inbound/returns/:id`; that refusal is reached only by the address |
| e2e — same spec, `:343`, `:398`, `:487` | an accepted row (`:343`, a phone block `:487`) and a monitor's row (`:398`) land on `/outbound/warehouse-orders/:id/detail` | they land on `/inbound/returns/:id` — the same page (`warehouse-order-page`), another address |

**→ Recommend:** the owner's later word holds (*"klik di tabel buka detail, terima cuma dari button"*); the business
row may want re-wording in the owner's own tree, and the e2e line is the tester's to update.

```mermaid
flowchart LR
  D["2026-12-10: a-retur-row-opens-the-order-terima-is-its-button"] -.->|"reported"| B["business: the-retur-menu-is-the-warehouses-return-list"]
  D -.->|"reported"| E["the tester's e2e line 364"]
```
