# Decisions — the supplier screens

The owner's decisions about **`/inventories/suppliers`** (the team's own suppliers) and the screens beside it — Discover,
a supplier's page, the report. **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md); the supplier *business* decisions stay
in [supplier/context_decision.md](../../business/supplier/context_decision.md), where the two lists were decided
([manage-and-discover-are-two-pages](../../business/supplier/context_decision.md#manage-and-discover-are-two-pages),
[discover-searches-every-teams-suppliers](../../business/supplier/context_decision.md#discover-searches-every-teams-suppliers)).

| decision | what it decided |
| --- | --- |
| [the-suppliers-list-follows-the-screen-rules](#the-suppliers-list-follows-the-screen-rules) | the team's supplier list applies the screen rules: Discover's columns minus the team, the shared FilterBar with the store type, the name sorting from its heading, the growing pager; a block per supplier on a phone |
| [a-store-count-sits-in-its-badge](#a-store-count-sits-in-its-badge) | a supplier's store count sits inside its marketplace badge — *Shopee ×3* — on both supplier lists |
| [a-supplier-action-is-labelled](#a-supplier-action-is-labelled) | *Tambah Pemasok* carries its ＋; a row's Ubah and Hapus are labelled buttons — at a phone block's foot |
| [the-add-supplier-form-shows-examples](#the-add-supplier-form-shows-examples) | the add dialog is *Tambah Pemasok*, its button *Tambah*, every field showing an example |
| [a-supplier-row-lights-up](#a-supplier-row-lights-up) | a supplier row lights up under the pointer, every cell of it; a phone block while pressed |
| [the-supplier-is-described-under-its-name](#the-supplier-is-described-under-its-name) | a supplier's page says who it is in a line under its name — contact (copyable) and address with their icons, its note muted — and carries Ubah and Hapus beside the name |
| [a-store-reads-its-name-then-its-type](#a-store-reads-its-name-then-its-type) | in the Saluran tab a store is one cell in two lines — its name bold, its type badge under it |
| [a-channel-action-is-labelled](#a-channel-action-is-labelled) | a store's Ubah and Hapus are labelled buttons, as a supplier row's — at a phone block's foot |
| [toko-in-an-action-toko-pemasok-in-a-table](#toko-in-an-action-toko-pemasok-in-a-table) | a supplier's channel is called *Toko pemasok* in a table or a description and *Toko* in an action — *Saluran* is gone |
| [a-supplier-product-row-says-whose-where-and-when](#a-supplier-product-row-says-whose-where-and-when) | the Produk tab: the product with its picture and SKU, its team, the store it was bought at, the last restock with the first under it — newest first |
| [the-products-tab-filters-by-team-and-store](#the-products-tab-filters-by-team-and-store) | the Produk tab filters by one selling team (the Statistik tab's picker), then by one of the supplier's stores (a search select); one team picked, the Tim column goes |
| [the-statistics-tab-is-two-views](#the-statistics-tab-is-two-views) | the Statistik tab is two views — *Dari Waktu ke Waktu* and *Per Produk*, a tab row over the table, one open at a time; the team and the window carry across, the grain is Over Time's only |
| [the-figures-headline-is-the-card-strip](#the-figures-headline-is-the-card-strip) | a supplier's figures headline is the shared `SummaryStrip` of `SummaryCard`s, not a box of its own — the Statistik tab and the Supplier Report |
| [the-loss-rates-sit-in-their-cards](#the-loss-rates-sit-in-their-cards) | the lost and broken rates sit beside their figures in the Hilang and Rusak cards, in the figure's tone — no Tingkat rusak card |
| [the-grain-sits-right-of-the-window](#the-grain-sits-right-of-the-window) | on the Statistik tab, *Harian · Bulanan · Tahunan* sits right of the date range |
| [a-figures-row-lights-up](#a-figures-row-lights-up) | a row of the Statistik tab's tables lights up under the pointer, every cell |
| [the-total-leads-the-figures](#the-total-leads-the-figures) | a Total card leads the figures — every unit received and its value; a rate reads *1 unit · 0,7% dari total* |
| [the-view-is-picked-over-the-filters](#the-view-is-picked-over-the-filters) | the Statistik tab's *Dari Waktu ke Waktu · Per Produk* row sits first, over the filters |
| [the-loss-rates-are-their-own-columns](#the-loss-rates-are-their-own-columns) | in the figures tables, *Tingkat hilang* follows *Hilang* and *Tingkat rusak* follows *Rusak*, each a column of its own in the figure's tone |
| [a-supplier-tab-row-lights-up](#a-supplier-tab-row-lights-up) | a row of the Toko and Produk tabs lights up under the pointer, every cell |
| [the-add-store-form-shows-examples](#the-add-store-form-shows-examples) | the add-store dialog shows an example in every field, as the add-supplier dialog does |
| [a-phone-figures-block-reads-the-columns](#a-phone-figures-block-reads-the-columns) | on a phone a figures block reads the desktop's columns — *Hilang 1 · 2,3%  Rusak 2 · 4,7%* in their tones; no rate beside the title |
| [a-quiet-period-is-one-line-on-a-phone](#a-quiet-period-is-one-line-on-a-phone) | on a phone a period with nothing restocked is one thin dashed line, *2026-10-10 · tidak ada restok* |
| [a-phone-card-shows-no-note](#a-phone-card-shows-no-note) | on a phone the figures cards drop their note line — label, figure and units only |
| [the-first-restock-has-its-own-line](#the-first-restock-has-its-own-line) | on a phone a product block puts *pertama …* on its own line under *Terakhir dibeli …* |
| [a-figures-product-shows-its-picture](#a-figures-product-shows-its-picture) | Statistik's Per Produk draws a product with its picture, name and SKU — the Produk tab's item |
| [a-phone-supplier-is-its-name-and-stores](#a-phone-supplier-is-its-name-and-stores) | on a phone the supplier list's block is the name and its stores — no contact, no address; no store reads *Belum ada toko pemasok* |
| [discover-filters-team-before-store](#discover-filters-team-before-store) | Discover's filters: the search, then *Tim*, then the store type |
| [discover-is-cards-or-a-table](#discover-is-cards-or-a-table) | Discover shows its suppliers as cards (the default) or as a table, by a switch; a phone always shows cards |
| [a-discover-card-reads-who-whose-where](#a-discover-card-reads-who-whose-where) | a Discover card is the owner's reference card — name and address, a rule, the team and the stores, the contact with ↗ bottom right; four a row on a 2K screen |
| [a-store-type-filter-is-chips](#a-store-type-filter-is-chips) | Discover's store type is a row of chips under the filters — *Semua* then every type, one chosen, in the main tone |
| [discover-table-shows-the-description](#discover-table-shows-the-description) | Discover's table view carries the supplier's description, a column of its own after Kontak |
| [the-discover-detail-reads-as-the-supplier-page](#the-discover-detail-reads-as-the-supplier-page) | the Discover detail reads as the supplier's own page — the name, the team that keeps it, then the same identity line; no actions |
| [discover-detail-puts-the-team-left-and-the-contact-right](#discover-detail-puts-the-team-left-and-the-contact-right) | under the Discover detail's name: the team on the left, the identity line right beside it; stacked on a phone |
| [a-period-reads-as-its-grain](#a-period-reads-as-its-grain) | in the supplier figures, a month reads as its name and year (*Oktober 2026*), a year as the year alone |
| [the-first-view-is-per-periode](#the-first-view-is-per-periode) | the Statistik tab's first view is named *Per Periode* (en *By Period*) — a pair with *Per Produk* |
| [the-supplier-report-follows-the-screen-rules](#the-supplier-report-follows-the-screen-rules) | the Supplier Report applies the every-screen rules: the growing pager, every row lighting up, the order as a segmented choice, a Mobile story |
| [the-report-order-shows-its-arrow](#the-report-order-shows-its-arrow) | the report's order reads as an order — *Urutkan* before it, each segment the sort-down arrow; not moved into the headings |
| [the-report-export-is-marked](#the-report-export-is-marked) | the Supplier Report carries an *Ekspor* action on its title's row, marked not built (`dropped`) |
| [the-supplier-list-shows-sales-and-ready-stock](#the-supplier-list-shows-sales-and-ready-stock) | the supplier list carries *Terjual 30 hari* and *Siap* per supplier — sample figures, each marked, until the store-product link sums them |
| [the-contact-sits-right-of-the-supplier](#the-contact-sits-right-of-the-supplier) | in the supplier list, *Kontak* is the column right of *Pemasok* |
| [sales-are-all-time-with-their-last-dates](#sales-are-all-time-with-their-last-dates) | *Terjual* counts every unit ever sold with the last order under it, and *Siap* carries the last restock under it |
| [supplier-figures-filter-by-range-pills](#supplier-figures-filter-by-range-pills) | *Terjual* and *Siap* filter by range pills in one Filter panel — not built yet, and where the bands come from is open |
| [the-figure-filters-are-two-panels](#the-figure-filters-are-two-panels) | *Terjual* and *Siap* each have their own trigger and a narrow panel; the trigger reads the picked band |
| [discover-shows-the-same-figures-and-filters](#discover-shows-the-same-figures-and-filters) | Discover carries the supplier list's *Terjual* and *Siap* — on each card and as the table's last columns — and the same range filters |
| [a-card-reads-its-figures-as-icons](#a-card-reads-its-figures-as-icons) | on a Discover card the figures are one row under the contact — an icon and the units, no dates |
| [a-card-figure-is-a-pale-badge](#a-card-figure-is-a-pale-badge) | each card figure is a pale badge the store badges' size — *Terjual* indigo, *Siap* green |
| [a-card-figure-is-toned-down](#a-card-figure-is-toned-down) | the card badges' tint is halved and the units are in the text colour; the icon keeps the tone |
| [the-warehouse-filters-before-the-team](#the-warehouse-filters-before-the-team) | a *Gudang* filter on Discover left of the team, and on the supplier list as its first picker — not built yet |
| [the-detail-tabs-show-sold-and-ready](#the-detail-tabs-show-sold-and-ready) | the supplier's page shows *Terjual* and *Siap* per store (Toko tab) and per product (Produk tab) — sample figures |
| [a-supplier-page-is-scoped-by-its-warehouses](#a-supplier-page-is-scoped-by-its-warehouses) | *Gudang terkait* — the warehouses its restocks went to, as chips over the tabs that also scope every tab |
| [the-warehouse-number-is-explained](#the-warehouse-number-is-explained) | a muted hint on the *Gudang terkait* line says the chip's number is its restocks from this supplier |
| [a-warehouse-chip-is-its-name-and-the-summary-follows-it](#a-warehouse-chip-is-its-name-and-the-summary-follows-it) | a warehouse chip is its name only; under the chips, before the tabs, the chosen warehouse's (or all) sold, ready, restocks, last restock and last order |
| [the-summary-is-sold-and-ready-with-their-counts](#the-summary-is-sold-and-ready-with-their-counts) | the warehouse summary is two cards — Terjual with its orders and the last, Siap with its restocks and the last |
| [sales-sit-beside-restocked](#sales-sit-beside-restocked) | *Penjualan* sits right after *Direstok* — card, column and phone line — on the Statistik tab and the Supplier Report, in Direstok's format |
| [each-supplier-tab-exports-its-own-table](#each-supplier-tab-exports-its-own-table) | each tab of the supplier's page has its own *Ekspor* at the right of its filter strip; on a phone, in the Filter sheet — not built yet |
| [the-report-export-folds-on-a-phone](#the-report-export-folds-on-a-phone) | on a phone the Supplier Report's header is one row — the title and ⋯, with *Ekspor* inside |
| [the-warehouse-filter-shows-its-name-alone](#the-warehouse-filter-shows-its-name-alone) | a picked warehouse in the supplier screens' warehouse filter reads as its name, without the [Gudang] badge |
| [penjualan-is-the-selling-value-on-the-order-day](#penjualan-is-the-selling-value-on-the-order-day) | Penjualan is the selling value of the supplier's goods, on the day the order was placed | owner, as recommended | — |
| [the-range-pills-are-a-fixed-set](#the-range-pills-are-a-fixed-set) | the Terjual and Siap filter pills are a fixed set of bands | owner, as recommended | — |
| [the-warehouse-filter-narrows-only-the-rows](#the-warehouse-filter-narrows-only-the-rows) | on the supplier list and Discover, a picked warehouse narrows the rows only — Terjual, Siap and their bands stay the supplier's whole | owner, as recommended | — |
| [the-supplier-reports-carry-the-warehouse](#the-supplier-reports-carry-the-warehouse) | the supplier daily reports carry the warehouse, so Statistik narrows under a warehouse chip like every tab | owner, as recommended | — |

## the-suppliers-list-follows-the-screen-rules

> Owner, in chat (2026-10-09), after reading the supplier context: *"sekarang ke suppliers, coba terapkan keputusan"*.

```
Pemasok  [Toko Melati]                                          [Pemasok Baru]
Pemasok yang dikelola tim ini — vendor tempat tim membeli stoknya.
[Cari pemasok, alamat, atau saluran]  [Semua jenis saluran ⌄]        Hapus filter
Pemasok ⇅                    · Saluran                       · Kontak        Aksi
PT Sumber Makmur               [Shopee] [Tokopedia] [Other]    0812-1111-2222  ✎ 🗑
Jl. Soekarno-Hatta 112, Bandung
                                           Per halaman [20 ⌄]  ‹ [1] ›

on a phone
PT Banyak Toko                                       ✎ 🗑
[Shopee] ×3 [Tokopedia] ×2 [Lazada] …
0811-5555-6666 · Jl. Gatot Subroto 20, Jakarta
```

| rule | applied |
| --- | --- |
| the columns | **Discover's, minus the team** — *Pemasok* (the name bold, the address under it: one context, two lines, as Discover's), *Saluran*, *Kontak*, and Edit and Delete for a selling team. It was Nama · Kontak · Alamat |
| a supplier's stores | `ChannelTypes` — one badge per channel type, *Shopee ×3*, a deleted store not counted ([a-store-delete-is-soft-too](../../business/supplier/context_decision.md#a-store-delete-is-soft-too)). Moved from Discover to `features/suppliers/` — two lists read a supplier's stores the same way now. The list asks `SupplierList` for its CHANNELS slice |
| [a-phone-filters-from-a-sheet](context_decision.md#a-phone-filters-from-a-sheet) · [clear-filters-is-red-and-bold](context_decision.md#clear-filters-is-red-and-bold) | the shared `FilterBar`: the search (debounced, as Discover's) and **the store type** — the contract's `channel_type`, a live store of that type; Clear, red and bold, puts both back; the type in the sheet on a phone |
| [a-table-sorts-from-its-headings](context_decision.md#a-table-sorts-from-its-headings) | **Pemasok** sorts — the one heading the contract orders by (`SupplierRowSort.NAME`), A to Z first, then flips. The list's own order, before any click, is newest first. On a phone the sort is a select in the Filter sheet, with *Terbaru dulu* |
| the pager | `GrowingPager`, 10 / 20 / 50 a page — as the accounts list, the report and an account's statement |
| [a-phone-reads-each-line-as-a-block](context_decision.md#a-phone-reads-each-line-as-a-block) | a supplier is a block: the name, its stores (the line skipped when it has none), the contact and the address; Edit and Delete beside the name |
| the header | the title and the team's badge, the page's purpose under them; the title block takes a basis (`1 1 16rem`) so *Pemasok Baru* wraps under it rather than squeezing it |
| empty | *Tidak ada pemasok ditemukan.* with no filter; *Tidak ada pemasok yang cocok.* when a search or a type narrowed it |
| unchanged | Edit and Delete inline (two actions stay on the row), Delete confirms and keeps the supplier for its figures ([a-deleted-supplier-is-kept-for-its-figures](../../business/supplier/context_decision.md#a-deleted-supplier-is-kept-for-its-figures)); a warehouse team reads why it has none ([only-a-selling-team-has-suppliers](../../business/supplier/context_decision.md#only-a-selling-team-has-suppliers)); a row opens the supplier's page |
| the stub | `SupplierList` in Storybook now sorts by name as the server does — the name, then the id to break a tie |

## a-store-count-sits-in-its-badge

> Owner, in chat (2026-10-09): *"untuk saluran, x2 x3, masuk badge?"* — then *"ya begitu"* to the drawing.

```
before                          now
[Shopee] ×3  [Tokopedia] ×2     [Shopee ×3]  [Tokopedia ×2]  [Lazada]
```

| | |
| --- | --- |
| the count | **inside** the marketplace badge, after the name, a step quieter (70% opacity) — one chip per type, evenly spaced |
| one store | no count — *Lazada*, not *Lazada ×1* |
| where | `MarketplaceBadge`'s new `count` prop (the shared badge extended, not forked); `ChannelTypes` passes it — so the team's list and Discover change together |
| was | the count beside the badge in small muted text — a gap after every *×3* made the row of chips uneven |

## a-supplier-action-is-labelled

> Owner, in chat (2026-10-09): *"pemasok baru jadi tambah pemasok ada iconnya, actionnya kasih label"*.

```
desktop                                                    phone
Pemasok [Toko Melati]                  [＋ Tambah Pemasok]   PT Sumber Makmur
…  PT Sumber Makmur … 0812-…   [✎ Ubah] [🗑 Hapus]          [Shopee] [Tokopedia] [Other]
                                                           0812-1111-2222 · Jl. Soekarno-Hatta 112
                                                                         [✎ Ubah] [🗑 Hapus]
```

| | |
| --- | --- |
| the add button | **Tambah Pemasok** (en *Add Supplier*), its ＋ before it — the accounts list's add button, `xs` and brand. It was *Pemasok Baru*, no icon. The dialog it opens keeps its title, *Pemasok Baru* |
| a row's actions | **labelled** buttons, `xs` outline with their icon — *Ubah*, and *Hapus* in the error tone — as the accounts list's row buttons are. They were bare icons |
| on a phone | the two buttons sit at the block's **foot**, right-aligned: beside the name they squeezed the supplier into a narrow column, its badges wrapping and its address cut |
| unchanged | Hapus still confirms, and the supplier is kept for its figures |

## the-add-supplier-form-shows-examples

> Owner, in chat (2026-10-09): *"kasih placeholder untuk tambah pemasok, titlenya juga tolong diganti"* — and *"buat juga
> jadi tambah"*.

```
┌ Tambah Pemasok ─────────────────────────── × ┐
│ Nama *     [Contoh: PT Sumber Makmur       ] │
│ Kontak     [Contoh: 0812-3456-7890         ] │
│            Nomor telepon atau WhatsApp.      │
│ Alamat     [Contoh: Jl. Soekarno-Hatta 112, Bandung ] │
│ Deskripsi  [Contoh: grosir kain dan benang, minimal order 1 rol ] │
│                              [Batal] [Tambah] │
└──────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the title | **Tambah Pemasok** (en *Add Supplier*) — the button that opens it says the same. It was *Pemasok Baru*. Editing keeps *Ubah Pemasok* |
| the submit | **Tambah** (en *Add*) — it was *Buat*. Editing keeps *Simpan* |
| the placeholders | an example in every field, *Contoh: …* — a name, a phone number, an address, what the supplier sells; sentence case, as every placeholder. Shown only while the field is empty, so editing a filled record shows none |

## a-supplier-row-lights-up

> Owner, in chat (2026-10-09), on the supplier list: *"hoverable"*.

| | |
| --- | --- |
| a desktop row | lights up under the pointer, **every cell** in `bg.muted` — the account statement's rule ([a-statement-row-lights-up](financial_accounts_decision.md#a-statement-row-lights-up)). It was a `bg.subtle` on the row, barely visible |
| a phone block | the same tone under a pointer and **while a thumb presses it** — the block is a control, it opens the supplier |
| a story | drives it with `data-hover`, which Chakra's `_hover` honours — a synthetic pointer sets no CSS `:hover` |

## the-supplier-is-described-under-its-name

> Owner, in chat (2026-10-10), on the supplier's page: *"aku tidak mau detailnya seperti kontak, alamat seperti
> statistik, ada ide?"* — chose a panel beside the tabs, sticky (*"aku pilih B dan dia sticky ya"*), then on seeing it
> built: *"terlalu sedikit ternyata, kalau gitu ganti A"*.

```
← Kembali ke Pemasok
PT Sumber Makmur                                        [✎ Ubah] [🗑 Hapus]   ← ⋯ on a phone
☎ 0812-1111-2222 ⧉    📍 Jl. Soekarno-Hatta 112, Bandung
Grosir kain dan benang, minimal order 1 rol.                ← the supplier's note, muted
⚠ 1 bagian layar ini belum diimplementasi
Saluran | Produk ⚠1 | Statistik
```

| | |
| --- | --- |
| who it is | a line **under the name**: the contact with its phone icon, **copyable** (`CopyText`), and the address with its pin — then the description as a muted line. Its identity, not a figure: no card, no uppercase label over a value |
| an empty field | left out — a supplier with nothing but a name shows its name |
| was | a bordered card of three uppercase-labelled fields — *KONTAK · ALAMAT · DESKRIPSI* — read like the figures' cards |
| tried and dropped | a *Tentang Pemasok* panel beside the tabs, sticky — three short lines were too little to hold a column, and it narrowed the six-column figures table |
| the actions | **Ubah** and **Hapus** beside the name, labelled ([a-supplier-action-is-labelled](#a-supplier-action-is-labelled)) — the page had none, only the list did. Only for the team that keeps the supplier. Hapus confirms and goes back to the list. On a phone both fold into ⋯ and the header stays one row ([the-phone-header-is-one-row](context_decision.md#the-phone-header-is-one-row)) |
| moved | `SupplierFormDialog` to `features/suppliers/` — the list and the page both open it now |


## a-store-reads-its-name-then-its-type

> Owner, in chat (2026-10-10), on the supplier page's Saluran tab: *"saluran type di bawahnya nama toko atau sebaliknya
> sih"* — either order; the name on top was picked by the rule below.

```
before                                   now
[Shopee] Sumber Makmur Official          Sumber Makmur Official
                                         [Shopee]
```

| | |
| --- | --- |
| the cell | **the store's name**, bold, then **its type badge** under it — one context, two lines |
| why this order | a row's status sits UNDER its reference, so the badges line up down the page ([one-context-per-column-and-never-three-lines](context_decision.md#one-context-per-column-and-never-three-lines)); a badge first pushed every name to a different start |
| where | `ChannelBrowser`, so the manage page and the Discover page change together; on a phone the block reads the same — the name, the badge, then the link and the note |

## a-channel-action-is-labelled

> Owner, in chat (2026-10-10): *"di channel, aksi ada namanya"*.

```
desktop                                                      phone
Sumber Makmur Official   https://shopee…   —   [✎ Ubah] [🗑 Hapus]   Sumber Makmur Official
[Shopee]                                                       [Shopee]
                                                               https://shopee.co.id/sumbermakmur
                                                                              [✎ Ubah] [🗑 Hapus]
```

| | |
| --- | --- |
| a store's actions | **labelled** buttons, `xs` outline with their icon — *Ubah*, and *Hapus* in the error tone — the supplier row's pair ([a-supplier-action-is-labelled](#a-supplier-action-is-labelled)). They were bare ghost icons |
| on a phone | at the block's **foot**, right-aligned — beside the name they squeezed it into a narrow column |
| unchanged | only the team that keeps the supplier sees them; Hapus confirms; the Discover page stays read-only |

## toko-in-an-action-toko-pemasok-in-a-table

> Owner, in chat (2026-10-10), asked for other names than *Saluran*, then *"kalau toko saja?"* — then: *"untuk di tabel
> atau keterangan kita pakai Toko pemasok, tapi kalau untuk aksi dsb kita pakai toko, misal tambah saluran jadi tambah
> toko"*.

```mermaid
flowchart LR
  W["a supplier's channel"] --> T{"where is the word?"}
  T -->|"a table column, a description, an empty message, a helper line"| P["Toko pemasok"]
  T -->|"a button, a tab, a dialog title, a toast, a field label, a placeholder"| K["Toko"]
```

| where | the word | id | en |
| --- | --- | --- | --- |
| a table column | **Toko pemasok** | *Toko pemasok* — the supplier list, Discover, the Toko tab, the Produk tab | *Supplier store(s)* |
| a description | **Toko pemasok** | the Discover lead, the sample-rows reason, *Belum ada toko pemasok.*, *Tidak ada toko pemasok yang cocok.*, the name field's help | *supplier store* |
| an action and the rest | **Toko** | *Tambah Toko*, *Ubah Toko*, *Hapus Toko*, the tab *Toko*, *Toko "…" dihapus*, *Jenis toko*, *Pilih jenis toko*, *Semua jenis toko*, *Cari pemasok, alamat, atau toko* | *Store* |

| | |
| --- | --- |
| why two | *Toko* alone already means a team's OWN shop — where orders come in — in about ten places (the menu, orders, settlement, accounts). A table or a description is read without the action's context, so it says whose; a button sits inside the supplier's page and does not need to |
| a toast, a placeholder | counted with the actions — each answers or prompts something the person does |
| the code | unchanged — the contract, the keys and the components keep *channel*; only the copy moved |
| earlier entries | drawn with *Saluran* — [a-store-reads-its-name-then-its-type](#a-store-reads-its-name-then-its-type) and the ones before it. Read *Saluran* there as this entry's words |

## a-supplier-product-row-says-whose-where-and-when

> Owner, in chat (2026-10-10), on the Produk tab: asked what data it will carry, then *"tambahkan tim, pertama terakhir
> beli juga, foto kecil juga, tata letak sesuai saranmu"*.

```
Produk                         Tim                  Toko pemasok              Terakhir dibeli
[▦] Kain Katun Jepang 1 rol    [TM] Toko Melati     sumbermakmur.co.id        8 Okt 2026
    KTN-JP-01                       Selling         [Other]                   pertama 8 Sep 2026

on a phone
[▦] Kain Katun Jepang 1 rol
    KTN-JP-01 [Toko Melati]
sumbermakmur.co.id [Other]
Terakhir dibeli 8 Okt 2026 · pertama 8 Sep 2026
```

| column | what it shows | from |
| --- | --- | --- |
| Produk | `ProductListItem` — the small picture (the placeholder when there is none), the name, the SKU under it: the app's one way to draw a product. SKU is no longer its own column | product_service, by the link's `product_id` |
| Tim | `TeamItem` — whose product it is, the team that restocked it; two teams buying one item are two rows ([every-accepted-line-links-its-own-product](../../business/supplier/context_decision.md#every-accepted-line-links-its-own-product)) | the product's `team_id` |
| Toko pemasok | its name, its type under it — the Toko tab's cell ([a-store-reads-its-name-then-its-type](#a-store-reads-its-name-then-its-type)), not bold: here the product is the row's subject | supplier_channels |
| Terakhir dibeli | the last restock, and **pertama …** — the first — muted under it; one fact read twice, so one cell. Bought once, one date | the link's `last_restocked_at` and `created_at` ([a-link-remembers-its-last-restock](../../business/supplier/context_decision.md#a-link-remembers-its-last-restock)) |

| | |
| --- | --- |
| the order | newest restock first — a product a store stopped selling sinks to the bottom |
| on a phone | a block: the product with its team as a badge beside the SKU, the store with its badge, then *Terakhir dibeli … · pertama …* |
| still sample | every row — product, team, picture and dates are invented from the supplier's real stores until the link is built; the tab keeps its `sample` mark. The pictures are flat swatches drawn for the sample |
| no API change | the read behind it does not exist yet; this is the screen it will fill |

✅ Built 2026-11-14 — real rows (`SupplierProductList` over the links): the product named by product_service with its picture and SKU, the restocking team, the store with its type (— for none), the last restock with the first under it. `sampleProducts.ts` deleted, the `sample` mark gone. [rpc.md § The Produk tab](../../services/supplier_service/rpc.md#the-produk-tab--supplierproductlist)

## the-products-tab-filters-by-team-and-store

> Owner, in chat (2026-10-10), asked which filters the tabs have — I recommended waiting for the Produk tab's read —
> then: *"oke di produk tambah toko pemasok"*, and *"tim juga"* — and on seeing them: *"tim dulu, lalu toko"*,
> *"select toko, badgenya di bawah"*.

```
desktop
[Cari produk, SKU, atau toko]   [Semua tim ⌄]   [Semua toko ⌄]        Hapus filter
                                                 sumbermakmur.co.id
                                                 [Other]
                                                 Sumber Makmur Store
                                                 [Tokopedia]

on a phone — the search, and the two in the Filter sheet
[Cari produk, SKU, atau toko]  [⚟ Filter]
```

| filter | what | the control |
| --- | --- | --- |
| the search | the product, its SKU, or the store's name — as before | `FilterSearch` |
| **Tim** | one selling team — whose product it is | `RestockTeamFilter`, the Statistik tab's picker — every selling team ([the-team-filter-picks-any-selling-team](../../business/supplier/context_decision.md#the-team-filter-picks-any-selling-team)) |
| **Toko pemasok** | one of **this supplier's** stores — only what was bought there stays | `SupplierStoreSelect` (new, `features/suppliers/`) — a search select, since a supplier's stores have no ceiling; the stores are the page's own read, filtered in the field by name or type; each option its name with its badge **under** it, as in the tables ([a-store-reads-its-name-then-its-type](#a-store-reads-its-name-then-its-type)); clearing emits 0n |

| | |
| --- | --- |
| the order | **Tim, then Toko pemasok** — the order of the table's columns |
| one team picked | the **Tim** column goes, and the team badge on a phone block — it would say one name on every row. The Statistik tab's product table already does this |
| Clear, the pager | Clear puts all three back; any change starts the pager over ([every-list-pages-with-the-growing-pager](context_decision.md#every-list-pages-with-the-growing-pager)) |
| placeholders | *Semua tim*, *Semua toko* — a placeholder is on the action side of [toko-in-an-action-toko-pemasok-in-a-table](#toko-in-an-action-toko-pemasok-in-a-table) |
| still sample | the filters run over the sample rows in the browser; the real read will take a store and a team. The sample's two teams are Storybook's selling teams (*Toko Melati*, *Toko Kenanga*), so the team filter finds them there — in the dev app the real teams have other ids, so picking one finds none until the read exists |

✅ Built 2026-11-14 — on the server: `product_team_id` and `store_id`, plus `no_store` — the store filter's first option, "No store", for the rows bought with none (`product.store=none` in the URL).

## the-statistics-tab-is-two-views

> Owner, in chat (2026-10-10): *"statistic designnya diubah, dari waktu dan per produk bedakan halamannya"*. Then
> *"bentuknya diubah seperti keputusan sebelumnya"* — which I read as the switch, and moved it to a tab row; the owner
> meant the summary box (*"kotaknya yang diubah"*, [the-figures-headline-is-the-card-strip](#the-figures-headline-is-the-card-strip)).

```
before — two tables stacked                 now — two views, one open
Statistik                                   Statistik
[tim] [Harian|Bulanan|Tahunan] [30 hari]    [tim] [Harian|Bulanan|Tahunan] [30 hari]
headline                                    headline
Dari Waktu ke Waktu                         Dari Waktu ke Waktu | Per Produk    ← a tab row
  table · pager                             ━━━━━━━━━━━━━━━━━━━
Per Produk                                  the view's table · its pager
  table · pager
                                            Per Produk: [tim] [30 hari] — no grain
```

| | |
| --- | --- |
| the switch | a **tab row right over the table**, the line tabs in the main tone — a view of one question, not a value on a form ([the-accounts-type-is-a-tab-row](financial_accounts_decision.md#the-accounts-type-is-a-tab-row), [a-selected-tab-is-in-the-main-tone](context_decision.md#a-selected-tab-is-in-the-main-tone)). Under the filters and the headline, so it never sits against the page's own tab row. *Dari Waktu ke Waktu* opens first |
| first drawn | pill tabs with icons at the top of the tab, over the filters — moved to the tab row on a misreading; the tab row follows the recorded rule, so it stays unless the owner wants the pills back |
| one at a time | only the open view is mounted — its table and its pager; *Per Produk* is read only once it is opened |
| what carries across | **the team and the window** — switching view asks the same question by period or by item. Each view keeps its own page |
| the grain | **Dari Waktu ke Waktu only** — by product the window is one figure per item, so *Harian · Bulanan · Tahunan* would change nothing |
| the headline | on **both** views — the whole window, above the view's table |
| nothing restocked | said once, in place of the open view's table |
| was | both tables stacked under one headline, each with its own heading and pager — the product table sat a scroll below the first one's pager |

## the-figures-headline-is-the-card-strip

> Owner, in chat (2026-10-10), on the Statistik tab: *"bentuknya diubah seperti keputusan sebelumnya"*, then
> *"kotaknya yang diubah"* — the summary box.

```
before — one bordered box, four figures in it        now — the order list's strip of cards
┌─────────────────────────────────────────────┐      ┌ Direstok ────┐ ┌ Hilang di… ─┐ ┌ Rusak di… ──┐ ┌ Tingkat rusak ┐
│ Direstok     Hilang…    Rusak…     Tingkat… │      │ Rp 4.400.000 │ │ Rp 50.000   │ │ Rp 195.000  │ │ 4,4%          │
│ Rp 4.400.000 Rp 50.000  Rp 195.000 4,4%     │      │ 130 unit     │ │ 1 unit      │ │ 6 unit      │ │ rusak ÷ semua…│
└─────────────────────────────────────────────┘      │ unit baik…   │ │ unit yang…  │ │ unit yang…  │ └───────────────┘
```

| | |
| --- | --- |
| the rule | [a-list-summary-is-the-order-lists-card-strip](context_decision.md#a-list-summary-is-the-order-lists-card-strip) — *never a screen's own stat box* — and [a-summary-card-is-grey-with-a-thin-border](context_decision.md#a-summary-card-is-grey-with-a-thin-border). `FiguresSummary` was a stat box of its own |
| a card | the label · the value · **the units** on the quiet line · **how the figure is made** under it, quieter (`note`). Tingkat rusak has no units, only its note |
| tones | lost in `warning.fg`, broken in `error.fg` once there is any — as before |
| width | the strip's own: 1/4 a card on a desktop, 1/5 on a 2K screen, two a row on a phone ([a-summary-card-is-at-most-a-fifth](context_decision.md#a-summary-card-is-at-most-a-fifth)) |
| no lead card | none of the four is `emphasis` — which one leads, if any, is not decided |
| where | `FiguresSummary` (`features/suppliers/FigureParts.tsx`) — so **the Supplier Report's headline changes with it** |
| the cost | a card clamps each line to one, so a long note is cut with … on a narrow card |

## the-loss-rates-sit-in-their-cards

> Owner, in chat (2026-10-10), on the Statistik tab: *"untuk tingkat kerusakan dan hilang kasih saja di card hilang dan
> rusak dengan persentasenya sesuai warna nomornya"* — then *"persentase kasih di sebelah unit, bold"*.

```
┌ Direstok ────┐ ┌ Hilang di pengiriman ┐ ┌ Rusak di pengiriman ┐
│ Rp 4.400.000 │ │ Rp 50.000            │ │ Rp 195.000          │   ← amber, red
│ 130 unit     │ │ 1 unit 0,7%          │ │ 6 unit 4,4%         │   ← the rate bold, in the figure's tone
│ unit baik…   │ │ unit yang kurang…    │ │ unit yang tiba…     │
```

| | |
| --- | --- |
| the rates | **lost ÷ every unit received** in the Hilang card, **broken ÷ every unit received** in the Rusak card — beside the units, bold, in the figure's tone (amber, red) once there is any |
| the Tingkat rusak card | gone — its figure is the Rusak card's percentage now. Supersedes that card in [the-figures-headline-is-the-card-strip](#the-figures-headline-is-the-card-strip) |
| the lost rate | on a desktop too — it was computed for a phone block alone |
| nothing received | no rate, not *0%* |
| where | `FiguresSummary` — so the Supplier Report's headline changes with it |
| unchanged | the tables keep their *Tingkat rusak* column |

## the-grain-sits-right-of-the-window

> Owner, in chat (2026-10-10): *"harian bulanan di kanan tanggal"*.

```
[Semua tim ⌄]  [30 hari terakhir ⌄]  [Harian|Bulanan|Tahunan]
```

The grain follows the window it cuts. Over Time only, as [the-statistics-tab-is-two-views](#the-statistics-tab-is-two-views).

## a-figures-row-lights-up

> Owner, in chat (2026-10-10), on the Statistik tab: *"kasih hoverable"*.

| | |
| --- | --- |
| a row | of either table — Dari Waktu ke Waktu, Per Produk — lights up under the pointer, **every cell** in `bg.muted`, as [a-supplier-row-lights-up](#a-supplier-row-lights-up) |
| a phone block | does not — it opens nothing, so it is not a control |

## the-total-leads-the-figures

> Owner, in chat (2026-10-10), on the cards: *"totalnya tidak ada?"* — then, to a Total card leading the strip: *"iya,
> kasih total, disebelah unit ada . persetase ada keterangan dari total"*.

```
┌ Total ───────┐ ┌ Direstok ────┐ ┌ Hilang di pengiriman ┐ ┌ Rusak di pengiriman ┐
│ Rp 4.645.000 │ │ Rp 4.400.000 │ │ Rp 50.000            │ │ Rp 195.000          │
│ 137 unit     │ │ 130 unit     │ │ 1 unit · 0,7% dari total │ 6 unit · 4,4% dari total
│ semua unit…  │ │ unit baik…   │ │ unit yang kurang…    │ │ unit yang tiba…     │
  ↑ pale blue, the lead
```

| | |
| --- | --- |
| the Total card | **first**, the strip's one lead (`emphasis`, pale blue — [a-summary-card-is-grey-with-a-thin-border](context_decision.md#a-summary-card-is-grey-with-a-thin-border)) · the value of every unit received · **restocked + lost + broken** units on its line · *semua unit yang diterima dari pemasok* |
| why | the percentages are shares of it — without it on screen, *4,4%* had no whole to be read against |
| a rate's line | **units · rate *dari total*** — a dot after the units, the rate bold in the figure's tone ([the-loss-rates-sit-in-their-cards](#the-loss-rates-sit-in-their-cards)), *dari total* plain |
| no API change | the sum of the three figures the reads already return |
| a phone | four cards, two a row — Rusak no longer alone on its row |
| where | `FiguresSummary` — the Supplier Report's headline too |

## the-view-is-picked-over-the-filters

> Owner, in chat (2026-10-10): *"tipe dari waktu ke waktu dan per produk di atas filter"*.

```
Toko | Produk | Statistik
Dari Waktu ke Waktu | Per Produk                         ← first
[Semua tim ⌄] [30 hari terakhir ⌄] [Harian|Bulanan|Tahunan]
Total · Direstok · Hilang · Rusak
the view's table · its pager
```

| | |
| --- | --- |
| the switch | **first in the tab, over the filters** — the view decides which filters there are (Per Produk has no grain), so it is picked before them. Still the line tabs in the main tone |
| supersedes | the switch's place in [the-statistics-tab-is-two-views](#the-statistics-tab-is-two-views) — under the headline, right over the table |

## the-loss-rates-are-their-own-columns

> Owner, in chat (2026-10-10), on the figures tables: *"persentase hilang rusak taruh di columnnya sendiri, bukan kolom
> baru"* — then, before it was seen: *"persentase jadi column beda aja kalau gitu"*.

```
Periode     Direstok      Hilang di pengiriman  Tingkat hilang  Rusak di pengiriman  Tingkat rusak
2026-10-08        40                     1           2,3%                     2           4,7%
           Rp 2.000.000            Rp 50.000                          Rp 100.000
```

| | |
| --- | --- |
| the columns | **Tingkat hilang** right after *Hilang di pengiriman*, **Tingkat rusak** right after *Rusak di pengiriman* — each rate beside the figure it is a share of |
| a rate | the share of the row's units received · amber for lost, red for broken, once there is any · a muted *0%* when none went that way · a dash when nothing arrived |
| the lost rate | a column now — it was a phone block's alone |
| tried first | the rate inside the figure's own cell (*2 · 4,7%*) — reversed by the owner before it was seen |
| where | `FigureHeaders` · `FigureCells` — the Statistik tab's two tables **and the Supplier Report's ranking**; its broken rate keeps its muted grey under 50 units ([rate-ranking-needs-50-units](../../business/supplier/context_decision.md#rate-ranking-needs-50-units)) |
| supersedes | *the tables keep their Tingkat rusak column* in [the-loss-rates-sit-in-their-cards](#the-loss-rates-sit-in-their-cards) |
| a phone | unchanged — the block keeps its broken rate beside the title and the lost rate on its line |

## a-supplier-tab-row-lights-up

> Owner, in chat (2026-10-10): *"toko dan produk hoverable"*.

| | |
| --- | --- |
| a row | of the **Toko** and **Produk** tabs' tables lights up under the pointer, every cell in `bg.muted` — the Statistik tab's [a-figures-row-lights-up](#a-figures-row-lights-up), so every table on the supplier's page now does |
| a phone block | does not — neither opens anything; a store block's buttons are its own controls |
| where | `ChannelBrowser`, `ProductBrowser` — the Discover detail too |

## the-add-store-form-shows-examples

> Owner, in chat (2026-10-10): *"tambah toko kasih placeholder"*.

```
┌ Tambah Toko ───────────────────────────────── × ┐
│ Jenis toko *  [Pilih jenis toko                ⌄] │
│ Nama *        [Contoh: Sumber Makmur Official   ] │
│               Nama toko pemasok di marketplace atau situsnya.
│ Tautan        [Contoh: https://shopee.co.id/sumbermakmur ] │
│ Deskripsi     [Contoh: gratis ongkir di atas 5 rol ] │
│                                  [Batal] [Tambah] │
```

| | |
| --- | --- |
| the placeholders | *Contoh: …* in the name, the link and the description — the add-supplier form's pattern ([the-add-supplier-form-shows-examples](#the-add-supplier-form-shows-examples)). The type keeps *Pilih jenis toko* |
| the link | was a bare *https://* — now a whole example address |
| edit | shows none — a filled field hides its placeholder |

## a-phone-figures-block-reads-the-columns

> Owner, in chat (2026-10-10), reviewing the supplier page on a phone — to *"Statistik: blok per periode masih format
> lama"*: *"diperbaiki"*.

```
before                              now
2026-10-08          4,7% rusak      2026-10-08
Direstok 40 · Rp 2.000.000          Direstok 40 · Rp 2.000.000
Hilang 1 (2,3%) · rusak 2           Hilang 1 · 2,3%    Rusak 2 · 4,7%     ← amber, red
```

| | |
| --- | --- |
| the lines | the title (and its sub-line), **Direstok n · Rp …**, then **Hilang n · rate** and **Rusak n · rate** side by side — the desktop's columns ([the-loss-rates-are-their-own-columns](#the-loss-rates-are-their-own-columns)) read as a line |
| tones | a count and its rate in amber (lost) or red (broken) once there is any; *0* and its *0%* muted; no rate when nothing arrived |
| beside the title | nothing — the broken rate there repeated the line under it |
| a block that opens something | (the Supplier Report's) lights up under a pointer and while pressed, as [a-table-row-lights-up](context_decision.md#a-table-row-lights-up) |
| where | `FigureBlock` — the Statistik tab's two views **and the Supplier Report's phone list**; its muted rate under 50 units stays, on *Rusak* |

## a-quiet-period-is-one-line-on-a-phone

> Owner, in chat (2026-10-10), to *"hari tanpa restok tetap jadi blok penuh"*: *"oke"*.

```
┆ 2026-10-10 · tidak ada restok ┆        ← dashed, muted, one line
┌ 2026-10-08 ───────────────────┐
│ Direstok 40 · Rp 2.000.000    │
│ Hilang 1 · 2,3%  Rusak 2 · 4,7% │
└───────────────────────────────┘
```

| | |
| --- | --- |
| a quiet period | nothing received — one line, *{period} · tidak ada restok*, dashed and muted |
| why it stays | a missing period reads as one that did not load — the series keeps every period |
| was | a full block of zeroes per quiet day — thirty blocks for thirty days |
| a desktop | unchanged — its quiet rows are already one line of muted zeroes |

## a-phone-card-shows-no-note

> Owner, in chat (2026-10-10), to *"keterangan terpotong"*: *"iya"*.

| | |
| --- | --- |
| on a phone | the figures cards show their label, figure and units — **no note** (*semua unit yang diterima …*) |
| why | two cards share a row on a phone and every note was cut to *"unit yang…"* |
| a desktop | keeps its notes |
| where | `FiguresSummary` — the Statistik tab and the Supplier Report |

## the-first-restock-has-its-own-line

> Owner, in chat (2026-10-10), to *"baris tanggal terbelah aneh"*: *"oke"*.

```
before                                        now
Terakhir dibeli 29 Sep 2026 · pertama 13 Agu  Terakhir dibeli 29 Sep 2026
2026                                          pertama 13 Agu 2026
```

On a phone the first restock sits on its own line under the last, as on a desktop — after a dot it wrapped mid-date.

## a-figures-product-shows-its-picture

> Owner, in chat (2026-10-10): *"statistik per produk ada gambar"*.

```
desktop                                                          phone
Produk                          Tim          Direstok  …         [▦] Beras Pandan Wangi 5kg
[▦] Beras Pandan Wangi 5kg      Toko Melati        70            SKU-BERAS-5K [Toko Melati]
    SKU-BERAS-5K                             Rp 3.500.000         Direstok 70 · Rp 3.500.000
[📦] Gula Pasir 1kg             Toko Kenanga       60            Hilang 1 · 1,4%   Rusak 3 · 4,1%
    SKU-GULA-1K
```

| | |
| --- | --- |
| the product | `ProductListItem` — the picture (the thumbnail, else the full image; the placeholder when there is none), the name, the SKU under it — as the Produk tab draws it ([a-supplier-product-row-says-whose-where-and-when](#a-supplier-product-row-says-whose-where-and-when)) |
| on a phone | the same item heads the block, the team as a badge beside the SKU (gone when one team is picked) |
| the data | already in the read — `ProductByIds` returns each product's `default_image_thumbnail_url`; no API change |
| Storybook | product 74 (Beras) now has a drawn picture in the shared fixtures, so a picture path is exercised; the others keep the placeholder |

## a-phone-supplier-is-its-name-and-stores

> Owner, in chat (2026-10-10): *"suppliers mobil tidak perlu kontak dan alamat, tidak ada toko tertaut tulis teks"*.

```
before                                  now
PT Sumber Makmur                        PT Sumber Makmur
[Shopee] [Tokopedia] [Other]            [Shopee] [Tokopedia] [Other]
0812-1111-2222 · Jl. Soekarno-Hatta…                    [✎ Ubah] [🗑 Hapus]
                [✎ Ubah] [🗑 Hapus]
Toko Grosir Sinar                       Toko Grosir Sinar
—                                       Belum ada toko pemasok
```

| | |
| --- | --- |
| the block | the supplier's **name**, then **its stores** (`ChannelTypes`), then Ubah and Hapus at its foot |
| gone | the contact and the address line — the block is for finding the supplier; its page carries both ([the-supplier-is-described-under-its-name](#the-supplier-is-described-under-its-name)) |
| no store | a muted line in words, ***Belum ada toko pemasok*** (en *No supplier stores yet*) — it was a dash, or no line at all |
| a desktop | unchanged — the address under the name, the contact in its column, a store-less row's *Toko pemasok* cell still a dash |

## discover-filters-team-before-store

> Owner, in chat (2026-10-10), on Discover: *"tim sebelum toko untuk filter"*.

```
[Cari pemasok, alamat, atau toko]  [Semua tim ⌄]  [Semua jenis toko ⌄]
```

*Whose* comes before *where it sells* — as on the supplier page's Produk tab ([the-products-tab-filters-by-team-and-store](#the-products-tab-filters-by-team-and-store)).

## discover-is-cards-or-a-table

> Owner, in chat (2026-10-10): *"untuk discover kita bagi 2 mode, yaitu card dan table dan bisa swicth default card"*.

```
Temukan Pemasok
[Cari …] [Semua tim ⌄] [Semua jenis toko ⌄]                    (▦ Kartu | ⊞ Tabel)
┌ PT Sumber Makmur ─────────┐ ┌ CV Cahaya Abadi ───┐ ┌ UD Makmur Jaya ────┐
│ Jl. Soekarno-Hatta 112, … │ │ Jl. Raya Darmo 45… │ │ Jl. Pasar Baru 3…  │
│ [TM] Toko Melati  Selling │ │ [TM] Toko Melati   │ │ [TK] Toko Kenanga  │
│ [Shopee] [Tokopedia] …    │ │ [Other]            │ │ [Shopee] [TikTok]  │
│ ☎ 0812-1111-2222          │ │ ☎ 0812-2222-3333   │ │ ☎ 0813-4444-5555   │
└───────────────────────────┘ └────────────────────┘ └────────────────────┘
```

| | |
| --- | --- |
| the switch | **Kartu · Tabel**, a segmented choice with an icon each ([a-segmented-choice-is-in-the-main-tone](context_decision.md#a-segmented-choice-is-in-the-main-tone)), at the right of the filter row — **Kartu** first |
| a card | the name, the address under it, the team that keeps it (`TeamItem`), its stores (`ChannelTypes`, or *Belum ada toko pemasok*), the contact with its icon · the whole card opens the Discover detail and lights up under a pointer and while pressed |
| the grid | one card a row on a phone, two from `md`, three from `lg` |
| the table | the rows it had — Pemasok (address under) · Tim · Toko pemasok · Kontak |
| what carries across | the filters and the page — the same rows, read two ways |
| a phone | always cards — they are its blocks — so no switch |
| remembered | no — every visit opens on cards |
| with it | the screen rules it had missed: `GrowingPager` ([every-list-pages-with-the-growing-pager](context_decision.md#every-list-pages-with-the-growing-pager)), every cell of a table row lighting up ([a-table-row-lights-up](context_decision.md#a-table-row-lights-up)), a Mobile story right after Default ([every-page-has-a-mobile-story](context_decision.md#every-page-has-a-mobile-story)) |

## a-discover-card-reads-who-whose-where

> Owner, in chat (2026-10-10), sending a reference card (a title, a description, a rule, an owner with a sub-line, tags,
> then *Contact available* and ↗): *"card 4, sama kasih panah itu di bawah kanan"* — then *"cardnya ada 4 di 2k"*.

```
┌──────────────────────────────────┐
│ PT Sumber Makmur                 │   ← Card.Title
│ Jl. Soekarno-Hatta 112, Bandung  │   ← Card.Description — where it is
│ ──────────────────────────────── │
│ [TM] Toko Melati                 │   ← whose it is (TeamItem)
│      Selling                     │
│ [Shopee] [Tokopedia] [Other]     │   ← where it sells — or "Belum ada toko pemasok"
│ 0812-1111-2222                ↗  │   ← Card.Footer: the contact, the arrow bottom right
└──────────────────────────────────┘
```

| the reference | the supplier card |
| --- | --- |
| title | the supplier's **name** |
| description | its **address** (two lines at most) — the supplier's own description stays on its page |
| the rule | a `Separator` |
| the owner, with its sub-line | **the team that keeps it** — `TeamItem`, the app's one way to draw a team (its type a badge, not plain text) |
| tags | **its stores** — `ChannelTypes`, one badge per type with its count |
| *Contact available* | **the contact itself**, small and muted — or *Belum ada kontak* |
| ↗ bottom right | `ArrowUpRight`, muted — the whole card opens the Discover detail |

| | |
| --- | --- |
| the grid | one a row on a phone, two from `md`, three from `lg`, **four from `2xl`** (1536px — a 2K screen) |
| supersedes | the card's content and the grid in [discover-is-cards-or-a-table](#discover-is-cards-or-a-table) |

## a-store-type-filter-is-chips

> Owner, in chat (2026-10-10), on Discover, sending a row of rounded chips (*All · Engineering · Design · Product*):
> *"filter jenis tokonya seperti ini"*.

```
[Cari pemasok, alamat, atau toko]  [Semua tim ⌄]   Hapus Filter          (▦ Kartu | ⊞ Tabel)
(Semua) (Shopee) (Tokopedia) (Lazada) (TikTok) (Blibli) (Bukalapak) (Other)
           ↑ the chosen chip — pale rose, a rose border and label

on a phone
[Cari …]  [⚟ Filter]
(Semua) (Shopee) (Tokopedia) (Lazada) …  → scrolls sideways
```

| | |
| --- | --- |
| the control | `FilterChips` (new, `components/chrome/`) — **Semua** first, then every store type; **one** chosen at a time, in the main tone ([a-chosen-option-is-in-the-main-tone](context_decision.md#a-chosen-option-is-in-the-main-tone)); buttons with `aria-pressed` |
| where | its **own row, right under the filters** — the team filter stays first ([discover-filters-team-before-store](#discover-filters-team-before-store)) |
| on a phone | outside the Filter sheet, one row that **scrolls sideways** — the narrowing reached for most stays one tap away |
| the Filter count | leaves the type out — its chips are on screen; **Hapus Filter** still resets it |
| not RadioPills | that is a field's answer on a form, with a radio mark and two to four options; this is a list's quick narrowing |
| was | a `MarketplaceSelect` dropdown in the filter row |

## discover-table-shows-the-description

> Owner, in chat (2026-10-12), asked whether Discover shows a supplier's description — then: *"deskripsi di tabel"*.

```
Pemasok                    Tim            Toko pemasok          Kontak         Deskripsi
PT Tekstil Nusantara       [TA] Toko …    [Lazada] [Blibli] …   021-555-0101   Kain tekstil grosir untuk konveksi.
Kawasan Industri Pulo…
Linen House                [TA] Toko …    [Shopee] [TikTok]     0812-9090-1010 —
```

| | |
| --- | --- |
| the column | **Deskripsi**, last, after Kontak — what the supplier sells, in its own words |
| the cell | two lines at most, muted; a dash when the supplier has none |
| why its own column | it is not the name's context — the name's second line is where it is ([one-context-per-column-and-never-three-lines](context_decision.md#one-context-per-column-and-never-three-lines)) |
| the cards | unchanged — the address under the name ([a-discover-card-reads-who-whose-where](#a-discover-card-reads-who-whose-where)) |

## the-discover-detail-reads-as-the-supplier-page

> Owner, in chat (2026-10-12), after asking why the supplier's own page does not name Toko Anggrek: *"aha, kalau gitu
> discover detailnya sesuaikan dengan detail biasa"* — and *"masih ada teamnya ya untuk di discover"*.

```
before                                         now
PT Tekstil Nusantara                           PT Tekstil Nusantara
[TA] Toko Anggrek                              [TA] Toko Anggrek  Selling        ← kept — Discover's own line
┌ KONTAK       ALAMAT        DESKRIPSI    ┐    ☎ 021-555-0101 ⧉   📍 Kawasan Industri Pulogadung, Jakarta
│ 021-555-0101 Kawasan …     Kain tekstil … │    Kain tekstil grosir untuk konveksi.               ← muted
└──────────────────────────────────────────┘    Toko | Produk | Statistik
```

| | |
| --- | --- |
| the header | the name · **the team that keeps it** (`TeamItem`, Discover only — a cross-team page's first question) · the supplier page's identity line ([the-supplier-is-described-under-its-name](#the-supplier-is-described-under-its-name)) |
| gone | the card of three uppercase-labelled fields — the shape the owner rejected on the supplier's own page |
| actions | none — another team's supplier is read-only |
| an empty supplier | its name and its team; no identity line |
| shared | `SupplierMeta` moved to `features/suppliers/` — two pages draw it now; each passes its own test-id prefix |
| with it | a Mobile story right after Default ([every-page-has-a-mobile-story](context_decision.md#every-page-has-a-mobile-story)) |
| the supplier's own page | unchanged — no team: it is always the viewer's team's supplier |

## discover-detail-puts-the-team-left-and-the-contact-right

> Owner, in chat (2026-10-12): *"untuk discover … team di kiri, tengah ke kanan detail kontak dll"* — then, on seeing it
> start at the middle: *"space terlalu jauh ternyata"*.

```
PT Tekstil Nusantara
[TA] Toko Anggrek    ☎ 021-555-0101 ⧉   📍 Kawasan Industri Pulogadung, Jakarta
     Selling         Kain tekstil grosir untuk konveksi.
 ↑ whose             ↑ who it is — right after the team, top-aligned

on a phone — stacked
[TA] Toko Anggrek
☎ 021-555-0101 ⧉
📍 Kawasan Industri Pulogadung, Jakarta
Kain tekstil grosir untuk konveksi.
```

| | |
| --- | --- |
| a desktop | the team on the left; the identity line **right beside it**, a moderate gap (`8`), top-aligned |
| tried first | two halves — the identity line from the middle of the page; beside a short team name the hole between them was too wide |
| a phone | stacked — the team, then the identity line |
| refines | the header order in [the-discover-detail-reads-as-the-supplier-page](#the-discover-detail-reads-as-the-supplier-page) |

## a-period-reads-as-its-grain

> Owner, in chat (2026-10-12): *"statistik kan ada tahunan bulanan harian, untuk bulanan tahun dan nama bulan, untuk
> tahun cuma tahun saja"*.

```
Harian                Bulanan                 Tahunan
2026-10-07            Oktober 2026            2026
2026-10-06            September 2026          2025
```

| grain | the period reads | was |
| --- | --- | --- |
| day | `2026-10-07` — unchanged | `2026-10-07` |
| month | **the month's name and its year**, in the app's language — *Oktober 2026* (en *October 2026*) | `2026-10-01` — the bucket's first day |
| year | **the year alone** — *2026* | `2026-01-01` |

| | |
| --- | --- |
| where | the Statistik tab's Over Time — the desktop table and the phone blocks, quiet periods included |
| the helper | `formatPeriod(at, grain)` in `lib/datetime.ts` — the app's language ([a-date-speaks-the-apps-language](context_decision.md#a-date-speaks-the-apps-language)) |
| not yet | the account report and the settlement report each keep their own label — `2026-10` for a month |

## the-first-view-is-per-periode

> Owner, in chat (2026-10-12): *"dari waktu ke waktu itu per periode"*.

```
before                                   now
Dari Waktu ke Waktu | Per Produk         Per Periode | Per Produk
```

| | |
| --- | --- |
| the name | **Per Periode** (en *By Period*) — the two views read as a pair: by period, by product |
| was | *Dari Waktu ke Waktu* (en *Over Time*) — the i18n key moved with it, `supplierStats.overTime` → `supplierStats.byPeriod` |
| earlier entries | [the-statistics-tab-is-two-views](#the-statistics-tab-is-two-views) and those after it say *Dari Waktu ke Waktu* — read it as *Per Periode* |

## the-supplier-report-follows-the-screen-rules

> Owner, in chat (2026-10-12), after the report's filters, data and orders were listed: *"terapkan yang umum dulu"* —
> the every-screen rules first; moving the order into the headings stays open.

```
Peringkat                                      (▣ Nilai Restok | ⊠ Tingkat Rusak)   ← a segmented choice
#  Pemasok              Dikelola oleh   Direstok  Hilang  Tingkat hilang  Rusak  Tingkat rusak
1  PT Sumber Makmur     [TM] Toko …     130 …     1 …     0,7%            6 …    4,4%          ← lights up, every cell
                                                                                  ‹ [1] ›     ← the growing pager
```

| rule | applied |
| --- | --- |
| [every-list-pages-with-the-growing-pager](context_decision.md#every-list-pages-with-the-growing-pager) | `GrowingPager`, 20 a page as before, no size picker (it had none); centred on a phone |
| [a-table-row-lights-up](context_decision.md#a-table-row-lights-up) | every cell in `bg.muted` — a deleted supplier's row too, read across though it opens nothing; a phone block lights up while pressed when it opens a supplier |
| [a-segmented-choice-is-in-the-main-tone](context_decision.md#a-segmented-choice-is-in-the-main-tone) | *Urutkan menurut* — **Nilai Restok · Tingkat Rusak** — is a `SegmentGroup` with an icon each, the chosen segment pale rose; it was an attached pair of solid and outline buttons |
| [every-page-has-a-mobile-story](context_decision.md#every-page-has-a-mobile-story) | the phone story is **Mobile**, right after Default — it was *Phone*, fourth |
| still open | the order from the headings ([a-table-sorts-from-its-headings](context_decision.md#a-table-sorts-from-its-headings)) — the contract sorts one way only, so a heading could choose the order but not flip it |

## the-report-order-shows-its-arrow

> Owner, in chat (2026-10-12): *"sortnya kasih panah biar kelihatan itu sort?"* — offered the arrows in the segmented
> choice (A) or in the table's headings (B, one direction only); asked how B works without an ascending order, then:
> *"janagan deh, a aja"* — and, on seeing it: *"urutkan saja"*.

```
before                                         now
Peringkat         (▣ Nilai Restok | ⊠ Tingkat Rusak)   Peringkat   Urutkan (⇣ Nilai Restok | ⇣ Tingkat Rusak)
                   ↑ a money and a box icon — read as a filter       ↑ said in words   ↑ the sort-down arrow, each
```

| | |
| --- | --- |
| the label | **Urutkan** (en *Sort*), visible, before the choice — first drawn as *Urutkan menurut* |
| the icons | the sort-down arrow (`ArrowDownWideNarrow`) on both segments — the contract ranks **one way only**, largest first, so there is no other arrow to show |
| not chosen | the arrows in the headings ([a-table-sorts-from-its-headings](context_decision.md#a-table-sorts-from-its-headings)) — a heading that cannot flip reads as broken; the order stays one control above the table |
| closes | the open point in [the-supplier-report-follows-the-screen-rules](#the-supplier-report-follows-the-screen-rules) |

## the-report-export-is-marked

> Owner, in chat (2026-10-12), on the Supplier Report: *"ada export di sini, kasih unimplemented jadinya"*.

```
Laporan Pemasok                                                        [⤓ Ekspor ⚠1]
Pemasok mana yang paling banyak direstok, …
⚠ 1 bagian layar ini belum diimplementasi        (folded)
```

| | |
| --- | --- |
| the action | **Ekspor** on the title's row — a grey outline with its download icon ([an-action-button-carries-its-icon](context_decision.md#an-action-button-carries-its-icon)), as the account report's |
| not built | marked `dropped` in `pages/supplier-report/pending.ts` — nothing builds a file; whether it carries the ranking with its figures, this page or the whole ranking, is open |
| the header | the title and its subtitle one block, the action beside it; the subtitle wraps under on a phone |

✅ Built 2026-11-07 — the open content was settled by [a-report-export-is-the-whole-view-as-a-file](context_decision.md#a-report-export-is-the-whole-view-as-a-file): Ekspor writes the whole ranking as narrowed (`SupplierReportExport`); the ⚠1 mark and `pages/supplier-report/pending.ts` are gone. On a phone it stays the header's icon ([the-report-export-folds-on-a-phone](#the-report-export-folds-on-a-phone)).

## the-supplier-list-shows-sales-and-ready-stock

> Owner, in chat (2026-10-13): *"sekarang ke suppliers, di situ ada harusnya penjualan dan stock ready"* — told the per-
> supplier sums do not exist yet, only per-product figures: *"tampilkan saja dulu, tulis unimpelemted karena memang belum
> ada, jadi ada data penjualan dan stock ready di tabel suppliers"*.

```
⚠ 2 bagian layar ini belum diimplementasi                                   [Lihat 2 bagiannya]
Pemasok ⇅            Toko pemasok                Terjual 30 hari ⚠1   Siap ⚠2   Kontak          Aksi
PT Banyak Toko       [Shopee ×3] [Tokopedia ×2] …               167      155   0811-5555-6666  [✎ Ubah] [🗑 Hapus]
Toko Grosir Sinar    —                                            —        —   —               …

on a phone
PT Banyak Toko
[Shopee ×3] [Tokopedia ×2] …
Terjual 30 hari 167 · Siap 155  ⚠1 ⚠2
```

| | |
| --- | --- |
| the columns | **Terjual 30 hari** — units sold in the last 30 days, over the supplier's products — and **Siap** — units ready on a shelf, the same way (*Siap* is the ready stock's word everywhere in the app); right-aligned, after *Toko pemasok* |
| not real | both **`sample`** in `pages/suppliers/pending.ts`, each heading with its ⚠ number and the strip at the top — a supplier's figures are its products' (`OrderProductActivityByIds` sells, `OwnerStockByIds` holds, both per product), and nothing yet says which products are a supplier's: the store-product link is not built, and nothing sums per supplier |
| no store | a dash — a supplier with no store has no product to count |
| a phone | one line under the stores, *Terjual 30 hari 167 · Siap 155*, with both marks; none for a store-less supplier |
| a warehouse team | no strip — it has no supplier list to mark |
| the figures | invented per supplier id (`pages/suppliers/sampleFigures.ts`), the same every render — deleted the day the sum exists |

✅ Built 2026-11-07 — Siap is real: `InventoryService.SupplierGoods` sums every team's batches from the supplier (`features/suppliers/goods.ts`); its `sample` mark is gone. A dash now means none of its goods ever arrived.

## the-contact-sits-right-of-the-supplier

> Owner, in chat (2026-10-13), on the supplier list: *"kontak di kanan pemasok"*.

```
before                                                           now
Pemasok · Toko pemasok · Terjual 30 hari · Siap · Kontak · Aksi   Pemasok · Kontak · Toko pemasok · Terjual 30 hari · Siap · Aksi
```

| | |
| --- | --- |
| the order | **Pemasok · Kontak** · Toko pemasok · Terjual 30 hari · Siap · Aksi — who to call is read with the name, before its stores and figures |
| the cell | the number on one line (`nowrap`), a dash when there is none |
| was | the contact second to last, after the figures — [the-suppliers-list-follows-the-screen-rules](#the-suppliers-list-follows-the-screen-rules) placed it after the stores |
| a phone | unchanged — the block carries no contact ([a-phone-supplier-is-its-name-and-stores](#a-phone-supplier-is-its-name-and-stores)) |

## sales-are-all-time-with-their-last-dates

> Owner, in chat (2026-10-13), asking why the sales were 30 days and not all of them: *"tidak pakai api itu, semuanya
> saja, dan kasih last order di bawah terjual, last restok di bawah ready"*.

```
Pemasok ⇅          Kontak           Toko pemasok              Terjual ⚠1        Siap ⚠2         Aksi
PT Banyak Toko     0811-5555-6666   [Shopee ×3] [Tokopedia ×2]      4.135             155        [✎ Ubah] [🗑 Hapus]
                                                              pesanan 3 Okt 2026  restok 30 Sep 2026
Toko Grosir Sinar  —                —                                 —                 —

on a phone
PT Banyak Toko
[Shopee ×3] [Tokopedia ×2] …
Terjual 4.135 · pesanan 3 Okt 2026  ⚠1
Siap 155 · restok 30 Sep 2026       ⚠2
```

| | |
| --- | --- |
| the figure | **Terjual** — every unit sold, ALL time, over the supplier's products; no window, so not tied to the per-product 30-day read |
| under it | the **last order**'s date, `pesanan <date>` — a small muted line, so a supplier whose goods stopped selling shows it |
| Siap | unchanged, with the **last restock**'s date under it, `restok <date>` |
| a phone | two lines, each figure with its date and its own mark |
| still | both `sample`, both marked — the figures and both dates are invented per supplier id until the store-product link sums them |
| supersedes | the *Terjual 30 hari* column of [the-supplier-list-shows-sales-and-ready-stock](#the-supplier-list-shows-sales-and-ready-stock) — the rest of it stands |

✅ Built 2026-11-07 — Terjual (all time, a cancelled order counted back) with the last order, and Siap with the last restock, are real on the supplier list (`InventoryService.SupplierGoods`); both `sample` marks removed.

## supplier-figures-filter-by-range-pills

> Owner, in chat (2026-10-13): *"karena kita ada sold dan ready, di sini kita akan ada filter untuk keduanya, tentu masih
> unimplemented, filter di supplier kita pakai panel dan isinya pill range, nilai range belum ditentukan dari mana tapi
> mungkin akan ada 2 skema bisa pakai total jadi rangenya buat sendiri atau pakai ranges yang sudah jadi tentunya"*.

```
[⌕ Cari pemasok, alamat, atau toko] [Semua jenis toko ⌄] [⚙ Filter 1]  Hapus Filter
                                                        ┌──────────────────────────────────────────────────────────┐
                                                        │ Terjual ⚠3                                                │
                                                        │ (Semua) (< 500) (500–1.000) (1.000–2.500) (2.500–5.000) (≥ 5.000) │
                                                        │ Siap ⚠4                                                   │
                                                        │ (Semua) (< 50) (50–100) (100–250) (250–500) (≥ 500)       │
                                                        └──────────────────────────────────────────────────────────┘
on a phone — the Filter sheet: Semua jenis toko · Terjual (pills) · Siap (pills) · Urutkan
```

| | |
| --- | --- |
| the trigger | one **Filter** button after the store type, counting the figure filters on — the accounts list's panel ([operational-and-archived-share-one-filter-panel](financial_accounts_decision.md#superseded-operational-and-archived-share-one-filter-panel)) |
| the panel | a popover holding **Terjual** and **Siap**, each a row of range pills (`FilterChips`), *Semua* first; a pick applies at once and the panel stays open for the other row; each row is one line |
| on a phone | the two rows stand in the Filter sheet as they are — no panel inside a panel |
| not built | both **`dropped`** (⚠3, ⚠4): a pick is held and thrown away, since the list cannot narrow by a sum that does not exist. It counts toward *Hapus Filter*, which takes both back |
| a warehouse team | no trigger — it has no figures |
| **open: the bands' source** | two schemes — **drawn from the totals** (the bands made from the figures themselves) or **a ready-made set**. Today a fixed placeholder set per figure (`pages/suppliers/figureRanges.ts`). **→ Recommend:** a ready-made set, one per figure — a pill then means the same thing every day and on every team, so *"Terjual ≥ 1.000"* can be said between the pair at the shelf; bands drawn from the totals move as sales grow, and need the totals before the panel can draw |

✅ Built 2026-11-07 — the bands' source closed by the-range-pills-are-a-fixed-set; a pick narrows the list on the server and is no longer `dropped`.

🔄 *(2026-11-16, re-audit)* **Built** — Terjual and Siap narrow the list on the server: `SupplierListFilter.sold` / `.ready` (`proto/warehouse/supplier/v1/supplier.proto`), `narrowByBand` in `supplier_service/supplier_v1/supplier_list.go`, the bands per [the-range-pills-are-a-fixed-set](#the-range-pills-are-a-fixed-set), the panel `features/suppliers/SupplierRangeFilter.tsx` on `pages/suppliers` and `pages/supplier-discover`; no supplier page keeps a `pending.ts`. The index row's *not built yet* is history.

## the-figure-filters-are-two-panels

> Owner, in chat (2026-10-13), on the figures panel: *"pisahkan aja panelnya, terlalu lebar juga panelnya"*.

```
[⌕ Cari pemasok…] [Semua jenis toko ⌄] [Terjual: 500–1.000 ⌄] ⚠3  [Siap ⌄] ⚠4   Hapus Filter
                                                                  ┌──────────────────────────┐
                                                                  │ (Semua) (< 50) (50–100)   │
                                                                  │ (100–250) (250–500) (≥ 500)│
                                                                  └──────────────────────────┘
```

| | |
| --- | --- |
| the triggers | **two**, *Terjual* and *Siap*, after the store type — each opens its own panel; no shared *Filter* button and no count |
| a trigger | names its figure; once a band is picked it reads it, *Terjual: 500–1.000*, pale rose with a rose border, as a chosen pill ([a-chosen-option-is-in-the-main-tone](context_decision.md#a-chosen-option-is-in-the-main-tone)) |
| the mark | beside the trigger, ⚠3 and ⚠4 — seen without opening the panel |
| the panel | narrow (at most 320px): the pills wrap, three to a line, *Semua* first. A pick closes it — one choice, as a select's |
| on a phone | unchanged — each figure a label over its pills in the Filter sheet |
| supersedes | the trigger and the panel of [supplier-figures-filter-by-range-pills](#supplier-figures-filter-by-range-pills); its pills, the `dropped` marks and the open question of the bands stand |

✅ Built 2026-11-07 — the two triggers narrow the list on the server (the-range-pills-are-a-fixed-set); their ⚠3 / ⚠4 marks removed.

## discover-shows-the-same-figures-and-filters

> Owner, in chat (2026-10-13): *"data dan filter yang sama ada di discovers"*.

```
Temukan Pemasok
⚠ 4 bagian layar ini belum diimplementasi                                [Lihat 4 bagiannya]
[⌕ Cari …] [Semua tim ⌄] [Terjual ⌄] ⚠3  [Siap ⌄] ⚠4                     (▦ Kartu | ☰ Tabel)
(Semua) (Shopee) (Tokopedia) …

card                                          table
PT Sumber Makmur                              Pemasok · Tim · Toko pemasok · Kontak · Deskripsi · Terjual ⚠1 · Siap ⚠2
Jl. Soekarno-Hatta 112, Bandung               …                                       2.579        803
────────────                                                              pesanan 7 Okt 2026  restok 18 Sep 2026
[TM] Toko Melati
[Shopee] [Tokopedia] [Other]
Terjual 2.579 · pesanan 7 Okt 2026  ⚠1
Siap 803 · restok 18 Sep 2026       ⚠2
0812-1111-2222                          ↗
```

| | |
| --- | --- |
| the figures | the supplier list's: *Terjual* (all time) with the last order, *Siap* with the last restock ([sales-are-all-time-with-their-last-dates](#sales-are-all-time-with-their-last-dates)) |
| a card | two lines under the stores, each with its mark, as the supplier list's phone block — none for a store-less supplier |
| the table | the two columns **last**, at the right edge, as on the supplier list; a dash for a store-less supplier. The team (at least 10rem) and the contact (one line) keep their width, so the stores' badges give way |
| the filters | *Terjual* and *Siap* after the team, a panel each ([the-figure-filters-are-two-panels](#the-figure-filters-are-two-panels)); on a phone, in the Filter sheet under the team. They count toward *Hapus Filter* |
| the marks | the same four, the same numbers — one shared list (`features/suppliers/figuresPending.ts`) — and the strip under the title |
| shared | the figures (`SupplierFigures`), the filters (`SupplierRangeFilter`), the bands and the sample figures moved to `features/suppliers/` — two pages use them, each with its story under *Features/Suppliers* |
| extends | the card of [a-discover-card-reads-who-whose-where](#a-discover-card-reads-who-whose-where) gains the figures between its stores and its contact |

✅ Built 2026-11-07 — Discover's figures are real (one `SupplierGoods` read per page, every team's goods); the range pills and the warehouse filter stay `dropped` (renumbered 1–3).

## a-card-reads-its-figures-as-icons

> Owner, in chat (2026-10-13), on Discover's card: *"di card tidak ada ordered dan restocked date, terjual dan ready icon
> saja jadi 1 baris"* — *"di bawah kontak"*.

```
[Shopee] [Tokopedia] [Other]
0812-1111-2222
🛒 2.579 ⚠1   ✓ 803 ⚠2                    ↗
```

| | |
| --- | --- |
| the row | one line, **under the contact**, the arrow at its right end — the card's last line |
| the figures | an icon and the units: a cart for *Terjual*, a checked package for *Siap* — not the plain package, which is a product without a picture. No dates on a card |
| the words | for a screen reader and on hover only |
| a store-less supplier | a dash for each, unmarked — every card has the row |
| supersedes | the card's two lines of [discover-shows-the-same-figures-and-filters](#discover-shows-the-same-figures-and-filters); the table and the supplier list's phone block keep their dates |

✅ Built 2026-11-07 — the card's two badges carry the real units, unmarked.

## a-card-figure-is-a-pale-badge

> Owner, in chat (2026-10-13), on the icon row: *"terlalu besar, sama kasih sedikit highlight biar kelihatan, tapi desainnya
> gimana?"* — on the proposal of small pale badges: *"oke"*; then *"secara ukuran teks sama kaya badge toko?"*.

```
0812-1111-2222
[🛒 2.579] ⚠1  [✓ 803] ⚠2                  ↗
 indigo         green
```

| | |
| --- | --- |
| each figure | a pale badge — the icon and the units, bold — with its ⚠ mark beside it |
| the size | the store badges' exactly: the theme's default badge, 12px text, 20px tall — no size of its own (it was `xs`, 10px, and read smaller than the badges above it) |
| the tones | *Siap* `success`, the tone the app already gives ready stock (the product item's badge); *Terjual* `primary`, a tone with no status meaning |
| a store-less supplier | grey badges with a dash, unmarked |

## a-card-figure-is-toned-down

> Owner, in chat (2026-10-13), on the pale badges: *"sedikit kurangi warnanya"*.

| | |
| --- | --- |
| the tint | half the tone's pale background (`colorPalette.subtle/50`) |
| the units | in the text colour, not the tone's |
| the icon | keeps the tone — it is what tells the two apart |

## the-warehouse-filters-before-the-team

> Owner, in chat (2026-10-13): *"di sini ada filter gudang dan di suppliers juga sama, di kiri filter tim"*.

```
Discover        [⌕ Cari …] [Semua gudang ⌄] ⚠5 [Semua tim ⌄] [Terjual ⌄] ⚠3 [Siap ⌄] ⚠4      (▦ Kartu | ☰ Tabel)
Pemasok         [⌕ Cari …] [Semua gudang ⌄] ⚠5 [Semua jenis toko ⌄] [Terjual ⌄] ⚠3 [Siap ⌄] ⚠4
on a phone      the Filter sheet: Semua gudang · (Semua tim) · … — the warehouse first
```

| | |
| --- | --- |
| the filter | **Gudang** — the suppliers whose restocks are received at that warehouse. The warehouse search select (`TeamSelect` over warehouse teams), *Semua gudang* when none is picked — the orders list's warehouse filter |
| where | on Discover **left of the team**; on the supplier list, which has no team picker, in the same place — the first picker after the search |
| not built | **`dropped`**, ⚠5 beside it inside its slot: nothing records where a supplier's goods are received, so a pick is held and thrown away. It counts toward *Hapus Filter* |
| the numbering | appended as the fifth part, so ⚠1–⚠4 keep their meaning; the shared list was renamed `features/suppliers/listPending.ts` (it was `figuresPending.ts`), since it now holds more than the figures |
| a warehouse team | no warehouse filter on the supplier list — it has no list ([only-a-selling-team-has-suppliers](../../business/supplier/context_decision.md#only-a-selling-team-has-suppliers)) |
| shared | `SupplierWarehouseFilter` in `features/suppliers/`, with its story under *Features/Suppliers* |

✅ Built 2026-11-14 — the Gudang filter narrows the supplier list and Discover › Suppliers on the server, before the count and the page: `SupplierList` takes `warehouse_id` and keeps the suppliers whose page lists that warehouse among Gudang terkait (a batch of theirs there holding units, minted by a restock, or sold from — every team's goods, the batch's own line supplier), asked of inventory in-process. Both pages send the URL's pick; the ⚠ mark and its pending entry are gone (`listPending.ts` deleted). A warehouse role may name only its own building.

🔄 *(2026-11-16, re-audit)* **Built** — `SupplierListFilter.warehouse_id` (`proto/warehouse/supplier/v1/supplier.proto`, `supplier_service/supplier_v1/supplier_list.go`), sent by `SupplierWarehouseFilter` on `pages/suppliers/index.tsx` and `pages/supplier-discover/index.tsx`; `features/suppliers/listPending.ts` is gone. The index row's *not built yet* is history.

## the-detail-tabs-show-sold-and-ready

> Owner, in chat (2026-10-13), on the supplier's page: *"sekarang untuk detailnya, di channel dan produk ada ready dan sold
> tadi"*.

```
⚠ 3 bagian layar ini belum diimplementasi
Toko · Produk ⚠1 · Statistik

Toko         Toko pemasok          Tautan      Deskripsi   Terjual ⚠2          Siap ⚠3             Aksi
             Sumber Makmur Store   tokopedia…  —              1.074                 43             [✎ Ubah] [🗑 Hapus]
             [Tokopedia]                                  pesanan 4 Okt 2026  restok 13 Sep 2026

Produk       Produk         Tim          Toko pemasok   Terakhir dibeli      Terjual ⚠2          Siap ⚠3
             [▦] Kain Katun Toko Melati  sumbermakmur…  8 Okt 2026              601                 46
                 KTN-JP-01               [Other]        pertama 8 Sep 2026  pesanan 6 Okt 2026
```

| | |
| --- | --- |
| the figures | the supplier list's *Terjual* (all time, the last order under it) and *Siap* — per **store** on the Toko tab, per **product** on the Produk tab |
| where | the last two columns — before *Aksi* on the Toko tab, the table's end on the Produk tab; on a phone, a line each in the store's and the product's block |
| a product's Siap | **no restock date** under it — *Terakhir dibeli*, just left of it, is that date |
| both pages | the manage detail and the Discover detail alike — both mount the same tabs |
| the marks | `sample`, numbered in **each page's own** pending list: *Produk* ⚠1, *Terjual* ⚠2, *Siap* ⚠3. The figure pieces now take the page's marks rather than the supplier list's, since a badge's number is its position in its page's list |
| not built | invented per store and per product (`sampleStoreFigures`, `sampleProductFigures`) — nothing records which products were bought at which store. They are not summed from each other, so a store's figure is not its products' total |

✅ Built 2026-11-07 — per STORE only: the Toko tab's Terjual and Siap are real (`SupplierGoods` by store), unmarked. The Produk tab's product figures stay `sample` with its invented rows.

✅ Built 2026-11-14 — per PRODUCT too: the Produk tab's Terjual (with the orders and the last order) and Siap are real, per store × product (inventory `SupplierStoreProductGoods`, one read per page), unmarked; `sampleSupplierFigures.ts` deleted.

## a-supplier-page-is-scoped-by-its-warehouses

> Owner, in chat (2026-10-13): *"di detail ini harusnya ada daftar gudang terkait yang sudah digunakan untuk restok, jadi
> ada listnya, dan aku ingin itu juga bisa jadi filter, tapi aku bingung desainnya"* — on the proposal of one row of chips
> over the tabs, scoping every tab: *"oke gitu saja"*.

```
PT Sumber Makmur                                            [✎ Ubah] [🗑 Hapus]
📞 0812-1111-2222   📍 Jl. Soekarno-Hatta 112, Bandung
⚠ 5 bagian layar ini belum diimplementasi
Gudang terkait ⚠4 ⚠5
(Semua) (Gudang Cabang · 11) (Gudang Bandung · 6)
          ↑ restocks from this supplier received there — a hover says so, with the last one's date
Toko · Produk ⚠1 · Statistik
```

| | |
| --- | --- |
| the list | **Gudang terkait** — every warehouse this supplier's restocks were received at, the most restocked first, each chip *name · restocks*; a hover: *12 restok dari pemasok ini, terakhir 3 Okt 2026* |
| the filter | the same chips: *Semua* first and chosen, one at a time. The chosen warehouse is the **page's scope** — every tab (Toko, Produk, Statistik) narrows to it |
| where | under the supplier's header and the not-implemented strip, **over the tabs** — a tab cannot narrow the tabs beside it, so it is not a tab of its own |
| why chips | a supplier's warehouses are few, so all of them at once beats a picker — Discover's store type, the same way ([a-store-type-filter-is-chips](#a-store-type-filter-is-chips)) |
| many | more than eight fold behind **+N Lagi**, which unfolds the rest; on a phone the row scrolls sideways instead |
| never restocked | *Belum pernah direstok ke gudang mana pun.* — in words, as a store-less supplier's stores are |
| both pages | the manage detail and the Discover detail |
| not built | the warehouses and their counts **`sample`** (⚠4), the pick **`dropped`** (⚠5) — nothing records where a supplier's goods are received, and no tab narrows by a warehouse yet |
| the meaning | the list pages' *Gudang* filter's ([the-warehouse-filters-before-the-team](#the-warehouse-filters-before-the-team)): where the restocks were received |
| shared | `SupplierWarehouseChips` in `features/suppliers/` with its story; `FilterChips` gained a hover title per chip and a `trailing` slot (the *+N Lagi*) |

✅ Built 2026-11-07 — the warehouses are real (`SupplierGoods` by warehouse, named by `TeamByIds`, the most restocked first); the pick still only switches the summary (`dropped`).

✅ Built 2026-11-14 — a chip narrows the Toko and Produk tabs on the server, on both pages: only the stores, and the products at a store (or with none), whose goods were received at that warehouse — the chips' own test — each with that warehouse's Terjual and Siap, before the count and the page; their Export follows. The pick lives in the URL (`?warehouse=`); Semua clears it. Statistik does not narrow yet — the one ⚠ left, reworded to say so.

✅ Built 2026-11-14 — Statistik narrows too ([the-supplier-reports-carry-the-warehouse](#the-supplier-reports-carry-the-warehouse)): under a chip, that warehouse's restocks and sales; Semua the sum over every warehouse. No ⚠ is left on either page.

## the-warehouse-number-is-explained

> Owner, in chat (2026-10-13), told the number on a warehouse chip is its restocks from this supplier: *"kasih keterangan
> kalau begitu"*.

```
desktop   Gudang terkait ⚠4 ⚠5  angka = jumlah restok dari pemasok ini
          (Semua) (Gudang Cabang · 11) (Gudang Bandung · 6)

a phone   Gudang terkait ⚠4 ⚠5
          angka = jumlah restok dari pemasok ini      ← wraps under the label, flush left
          (Semua) (Gudang Cabang · 11) …
```

| | |
| --- | --- |
| the hint | *angka = jumlah restok dari pemasok ini* — 12px muted, on the label's line, so it is read before the chips |
| a narrow screen | it wraps under the label, flush left |
| the hover | stays, and still adds the last restock's date |
| never restocked | no hint — no numbers to explain |
| why | the hover alone hid the meaning from a phone and from anyone not hovering |

## a-warehouse-chip-is-its-name-and-the-summary-follows-it

> Owner, in chat (2026-10-13): *"gini aja, chip gudang cuma gudang"* — *"lalu di bawahnya kasih detail gudang ini atau
> semua, dijual berapa stock ready berapa, jumlah restok, terakhir restock dan pesan sebelum tab"*.

```
Gudang terkait ⚠4 ⚠5
(Semua) (Gudang Cabang) (Gudang Bandung)
┌ Terjual ┐ ┌ Siap ┐ ┌ Jumlah restok ┐ ┌ Restok terakhir ┐ ┌ Pesanan terakhir ┐
│ 1.507   │ │ 11   │ │ 11            │ │ 5 Okt 2026      │ │ 7 Okt 2026       │
│ unit    │ │ unit │ │ kali          │ │                 │ │                  │
Toko · Produk ⚠1 · Statistik
```

| | |
| --- | --- |
| a chip | the warehouse's **name only** — no number, no hover, no hint |
| the summary | under the chips, **before the tabs**: what this supplier's goods did in the chosen warehouse — *Terjual* (units, all time), *Siap* (units), *Jumlah restok* (times), *Restok terakhir*, *Pesanan terakhir* |
| Semua | every warehouse together — the units and the restocks summed, the latest of each date |
| the cards | the app's `SummaryStrip` — the Statistik tab's cards ([the-figures-headline-is-the-card-strip](#the-figures-headline-is-the-card-strip)); on a phone two to a row |
| never restocked | the words, and no summary |
| the marks | ⚠4 now covers the warehouses **and** their summary (sample); ⚠5 the pick, which so far only switches the summary — no tab narrows by a warehouse yet |
| shared | `SupplierWarehouseChips` became `RelatedWarehouses` (chips and summary, one component, its story under *Features/Suppliers*) |
| supersedes | the chip's *name · restocks* and its hover in [a-supplier-page-is-scoped-by-its-warehouses](#a-supplier-page-is-scoped-by-its-warehouses), and [the-warehouse-number-is-explained](#the-warehouse-number-is-explained) entirely — there is no number on a chip to explain. The chips as the page's scope, over the tabs, stand |

## the-summary-is-sold-and-ready-with-their-counts

> Owner, in chat (2026-10-13), on the five cards under the warehouse chips: *"terjual bawahnya dari ... transaksi .
> terakhir order ... ready bawahnya restok last restock"*.

```
desktop   ┌ Terjual                                 ┐ ┌ Siap                            ┐
          │ 1.507 unit                              │ │ 11 unit                         │
          │ dari 77 transaksi · terakhir 7 Okt 2026 │ │ 11 restok · terakhir 5 Okt 2026 │

a phone   ┌ Terjual           ┐ ┌ Siap               ┐
          │ 1.963 unit        │ │ 69 unit            │
          │ dari 113 transaksi│ │ 17 restok          │
          │ terakhir 7 Okt 2026│ │ terakhir 5 Okt 2026│
```

| | |
| --- | --- |
| the cards | **two** — *Terjual* and *Siap*; the units in the figure (*1.507 unit*) |
| under Terjual | **dari N transaksi · terakhir \<date\>** — the orders the units went out on, and the last of them |
| under Siap | **N restok · terakhir \<date\>** — the restocks from this supplier received there, and the last of them |
| on a phone | the count and the date a line each — two cards share a row, and one line would be cut before the date |
| Semua | the units, orders and restocks summed; the latest of each date |
| supersedes | the five cards of [a-warehouse-chip-is-its-name-and-the-summary-follows-it](#a-warehouse-chip-is-its-name-and-the-summary-follows-it) — *Jumlah restok*, *Restok terakhir* and *Pesanan terakhir* folded into these two lines. The chips and the strip's place stand |

✅ Built 2026-11-07 — the two cards are real: units sold from N orders · the last, units ready from N restocks · the last; Semua sums them. A warehouse that never sold shows the count alone.

## sales-sit-beside-restocked

> Owner, in chat (2026-10-14): *"di sebelah restocked ada penjualan, jumlah transaksi bawahnya unit, hal yang sama ada di
> report"* — then *"atau sama saja formatnya unit bawahnya harga"*.

```
the cards    ┌ Total ───────┐ ┌ Direstok ────┐ ┌ Penjualan ⚠ ─┐ ┌ Hilang di… ──┐ ┌ Rusak di… ───┐
             │ Rp 4.645.000 │ │ Rp 4.400.000 │ │ Rp 4.576.000 │ │ Rp 50.000    │ │ Rp 195.000   │
             │ 137 unit     │ │ 130 unit     │ │ 104 unit     │ │ 1 unit · 0,7%│ │ 6 unit · 4,4%│

the table    Periode · Direstok · Penjualan ⚠ · Hilang di pengiriman · Tingkat hilang · Rusak di pengiriman · Tingkat rusak
                         130          104
                   Rp 4.400.000   Rp 4.576.000

a phone      Direstok 40 · Rp 2.000.000
             Penjualan 32 · Rp 2.080.000 ⚠
             Hilang 1 · 2,3%    Rusak 2 · 4,7%
```

| | |
| --- | --- |
| where | **right after Direstok**, everywhere Direstok is — a card in the strip, a column in the table, a line in a phone's block — on the **Statistik tab** (both supplier pages, Per Periode and Per Produk) and on the **Supplier Report** |
| the format | **Direstok's**, as the owner settled it: in a cell the units over the rupiah, on a card the rupiah over the units; a quiet row is one muted 0 |
| the card's note | *unit yang terjual ke pembeli* |
| not built | **`sample`** on every page, marked in its own list — the supplier pages ⚠6, the report ⚠2. The supplier figures count what came IN from a supplier; nothing yet counts what went out to a buyer |
| the sample | four in five of the row's units restocked, at 30% over their cost (`sampleSales.ts`) — **one fixed ratio**, so a card's total is its rows' sum, as Direstok's is. A ratio varying by row made the report's card read 242 units over rows adding up to 372 |
| not taken | the first wording — the transactions over the units — was replaced by *"sama saja formatnya"* before it was built |

✅ Built 2026-11-07 — Penjualan is real on the Statistik tab (both supplier pages, Per Periode and Per Produk) and on the Supplier Report, right after Direstok in the same format (`metrics/suppliers`' `sales_count` / `sales_value`); the sample and every page's `sales` mark removed.

## each-supplier-tab-exports-its-own-table

> Owner, in chat (2026-10-14): *"di detail ada export untuk table di bawah, di taruh mana?"* — on the proposal of one
> Export per tab, at the right end of its filter strip: *"oke"*.

```
Toko       [Cari …] [Semua jenis toko ⌄]                    [⬇ Ekspor ⚠7]  [+ Tambah Toko]
Produk     [Cari …] [Semua tim ⌄] [Semua toko ⌄]                          [⬇ Ekspor ⚠7]
Statistik  [Semua tim ⌄] [30 hari ⌄] [Harian|Bulanan|Tahunan]             [⬇ Ekspor ⚠7]

a phone    [Cari nama…] [⚙ Filter] [+ Tambah Toko]
           Filter sheet:  Semua jenis toko ⌄
                          [        ⬇ Ekspor ⚠7        ]
```

| | |
| --- | --- |
| where | **each tab's own filter strip**, its right end — not the page header, which sits over three tabs and could not say which table it takes |
| what it takes | the tab's table **as narrowed** — the search, the filters, the period and grain, and the Gudang terkait chip; on Statistik, the view on screen (Per Periode or Per Produk) |
| the button | the Supplier Report's: a grey outline, the download icon, *Ekspor*, the mark inside. On the Toko tab it sits **left of Tambah Toko**, so the primary action stays rightmost |
| on a phone | **inside the Filter sheet**, full width and labelled. The proposal was the icon alone in the row — built, it squeezed the search beside Filter and Tambah Toko to *"Cari nar…"*, so it moved |
| both pages | the manage detail and the Discover detail (read-only: the Export is the Toko strip's only action) |
| not built | **`dropped`**, ⚠7 in each page's list — nothing builds a file; the button holds the action's place |
| shared | `SupplierTabExport` in `features/suppliers/` with its story; each tab places it — the strip's actions on a desktop, a child of the FilterBar (so, the sheet) on a phone |

✅ Built 2026-11-07 — the Toko and Statistik tabs export (SupplierChannelExport, SupplierFigureExport — the tab's own filter, every page, its columns in Indonesian, .xlsx streamed with progress then downloaded, as the order list's export); both pages, the phone's in the Filter sheet. The Produk tab's Export keeps its mark: its rows are still invented, and a file cannot carry the ⚠.

✅ Built 2026-11-14 — the Produk tab exports too (`SupplierProductExport` — the list's own filter, every page; sheet *Produk*: Produk · SKU · Tim · Toko pemasok · Jenis toko · Terakhir dibeli · Pertama dibeli · Terjual · Pesanan terakhir · Siap; Tim goes with a team picked); its `export` mark gone on both details, `SupplierTabExport` lost its `mark`.

✅ Built 2026-11-14 — the Toko and Produk files take the Gudang terkait chip too: under a chip, the file holds the tab's rows under it, with that warehouse's figures. Statistik's file does not narrow yet, as its tab does not.

✅ Built 2026-11-14 — Statistik's file takes the chip as its tab does (`SupplierFigureExport` with a warehouse filter).

🔄 *(2026-11-16, re-audit)* **Built** — all three tabs export: `SupplierChannelExport` (Toko) and `SupplierProductExport` (Produk) in `proto/warehouse/supplier/v1/supplier_channel.proto`, `SupplierFigureExport` (Statistik) in `supplier_analytic.proto`, served by `supplier_service/supplier_v1/supplier_channel_export.go`, `supplier_product_export.go`, `supplier_figure_export.go`, and placed by `SupplierTabExport` in `features/suppliers/ChannelBrowser.tsx`, `ProductBrowser.tsx`, `SupplierStatistics.tsx`. The index row's *not built yet* is history.

## the-report-export-folds-on-a-phone

> Owner, in chat (2026-10-14): *"export di report mobile kurang bagus"*.

```
before (a phone)                          now
Laporan Pemasok                           Laporan Pemasok                     ⋯
Pemasok mana yang paling banyak …         Pemasok mana yang paling banyak …
[⬇ Ekspor ⚠1]   ← alone, under the text                     ⋯ opens:  [⬇ Ekspor ⚠1]
```

| | |
| --- | --- |
| on a phone | the header is **one row** — the title and **⋯**; *Ekspor* is the menu's item, its download icon and its ⚠1 with it. The subtitle under the row |
| why | wrapped under the subtitle, the button stood alone — an action belonging to nothing |
| the rule | [the-phone-header-is-one-row](context_decision.md#the-phone-header-is-one-row) — actions fold into ⋯, even a single one; the report had not applied it |
| a desktop | unchanged — the grey *Ekspor* on the title's row ([the-report-export-is-marked](#the-report-export-is-marked)) |

## the-warehouse-filter-shows-its-name-alone

> Owner, in chat (2026-10-15): *"select gudang tidak perlu badge di select activenya"*.

```
before                                   now
[Gudang Pusat [Gudang]   × ⌄]            [Gudang Pusat            × ⌄]
```

| | |
| --- | --- |
| what | the warehouse filter's picked face is the warehouse's **name alone** — no type badge |
| why | every option in it is a warehouse; the badge only repeats what the field is for |
| how | `TeamSelect`'s `showType={false}` — the badge stays on by default, so a picker over every type keeps `name [Type]` |
| where | `SupplierWarehouseFilter` — the supplier list and Discover. The options keep their `TeamItem` rows |
| still open | Discover's team filter offers selling teams only and still shows [Penjual] on its pick — the same argument; asked, not changed |

---

## penjualan-is-the-selling-value-on-the-order-day

> In chat *(owner, 2026-11-07)* — *"A"*, as recommended, to: [sales-sit-beside-restocked](#sales-sit-beside-restocked) placed *Penjualan* (rupiah, units under it) but not which rupiah or which day.

**The verdict.** *Penjualan* is the **selling value**: each order line's value for the supplier's goods (its share of what the order sold them for), counted on the **Jakarta day the order was placed**; a cancel takes it back **on its own day**, the shape of the order metrics and the warehouse fee ([a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-back-on-its-day](../../business/analytic/rpc_provide_decision.md#a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-back-on-its-day)). The units under it are the units sold. Not the cost of the units sold — that could never exceed *Direstok*, and the preview's 104 units at Rp 4.576.000 sit above their restock price. Scope as the other figures ([every-selling-team-sees-every-teams-figures](#every-selling-team-sees-every-teams-figures)). ⚠ Not built.

✅ Built 2026-11-07 — supplier_service's sales fold of OrderPlaced / OrderCancelled: the units the order's take drew from batches carrying the supplier (asked of inventory in-process), at each line's share of the order's platform total, on the order's Jakarta day; a cancel takes them back on its own day. Every team's goods, a team filter narrows to whose.

🔄 *(2026-12-21)* Narrowed by [harga-jual-is-the-subtotal-when-the-order-has-its-deductions](../../business/settlement/context_decision.md#harga-jual-is-the-subtotal-when-the-order-has-its-deductions): *Penjualan* is each line's share of the order's Harga jual — its `sub_total` when Order Placed carries the marketplace breakdown, else `platform_total` (⚠ my spec, built by #495: `supplier_v1/sales_fold.go` `orderSaleOf`).

---

## the-range-pills-are-a-fixed-set

> In chat *(owner, 2026-11-07)* — *"A"*, as recommended (after *"It's about filter ?"* — yes, only the list's Terjual / Siap filter), to the open point *the bands' source* of [supplier-figures-filter-by-range-pills](#supplier-figures-filter-by-range-pills): drawn from the totals, or a ready-made set?

**The verdict.** A **fixed set per figure**, so a pill means the same every day and can live in the URL ([a-lists-filters-live-in-the-url](context_decision.md#a-lists-filters-live-in-the-url)):

| figure | pills |
| --- | --- |
| Terjual (units sold, all time) | Semua · < 500 · 500–1.000 · 1.000–2.500 · 2.500–5.000 · ≥ 5.000 |
| Siap (units ready) | Semua · < 50 · 50–100 · 100–250 · 250–500 · ≥ 500 |

A band is lower-inclusive, upper-exclusive. The filter narrows on the server, before paging. Closes the open point; the placeholder set in `pages/suppliers/figureRanges.ts` becomes the real one. ⚠ Not built.

✅ Built 2026-11-07 — `SupplierList` takes `sold` / `ready` bands (lower-inclusive, upper-exclusive) and narrows on the server before the page, asking inventory for the suppliers in the band; the supplier list and Discover send the URL's pick; the `dropped` marks removed.

---

## the-warehouse-filter-narrows-only-the-rows

> Owner (Heri), in chat (2026-11-14): *"A"*, as recommended — to: on the supplier list and Discover › Suppliers, a picked warehouse ([the-warehouse-filters-before-the-team](#the-warehouse-filters-before-the-team)) keeps the suppliers whose restocks are received there; should the Terjual / Siap figures and their bands follow that warehouse too? A: only the rows narrow, the figures and bands stay the supplier's total over every warehouse; B: figures and bands follow the warehouse (a Terjual band already takes 0.6–0.9 s at 1M order lines); C: figures follow, bands stay whole.

**The verdict.**

| | |
| --- | --- |
| Gudang picked | the list keeps the suppliers with restocks **received at that warehouse** — the same set the detail page's warehouse chips show |
| the figures | **Terjual** and **Siap** on each row stay the supplier's **whole**, over every warehouse |
| the bands | the Terjual / Siap pills ([the-range-pills-are-a-fixed-set](#the-range-pills-are-a-fixed-set)) test the whole figures too |
| per warehouse | read on the supplier's page, under its warehouse chips |

⚠ Not built.

✅ Built 2026-11-14 — only the rows narrow: Terjual and Siap on each row are still read per supplier over every warehouse, and the range pills test those whole figures — with a warehouse picked, its suppliers are cut by the bands on the server, so total, sort and paging count only what is left.

---

## the-supplier-reports-carry-the-warehouse

> Owner (Heri), in chat (2026-11-14): *"A"*, as recommended — to: [a-supplier-page-is-scoped-by-its-warehouses](#a-supplier-page-is-scoped-by-its-warehouses) says every tab narrows under a warehouse chip, but both supplier daily reports behind **Statistik** are keyed (day, supplier, product, team) with no warehouse. A: add the warehouse to both report keys and refold, so Statistik narrows like every tab (an existing-table change — the full run is due after); B: Statistik stays all-warehouse with a muted line saying so; C: read narrowed figures from inventory's warehouse-keyed daily reports (they value at the landed batch price, not the line price, and carry no Penjualan).

**The verdict.** Both supplier daily reports gain the **warehouse** in their key — the warehouse a restock line was received at, the warehouse an order line was taken from — and are **refolded from history** (a repeatable `san` backfill). Under a warehouse chip, **Statistik** reads that warehouse's rows; with no chip, the sum over every warehouse — the same figures as today. Values stay at the line price, Penjualan included. Nothing else on the page changes. ⚠ Not built — the full run is due once it lands.

✅ Built 2026-11-14 — supplier_service `00006` adds `warehouse_id` to both daily reports and the sale parts, last in each key (added at 0, never truncated — the claims are pruned after 45 days, so SQL cannot rebuild them); the restock fold files a line under its receiving warehouse (`RestockAccepted.warehouse_id`, a correction its own), the sales fold under the warehouse inventory's take drew in (else `OrderPlaced.warehouse_id`), a cancel under its parts'. `san supplier backfill-warehouses [--dry-run]` re-folds the history and prints every supplier's totals BEFORE == AFTER (dev: equal for both suppliers, 7 rows under no warehouse → 0). `metrics/suppliers` takes `FILTER_TYPE_WAREHOUSE`; both detail pages pass the chip to Statistik and its Export — the last ⚠ is gone. Full run still due. [rpc.md § The warehouse](../../services/supplier_service/rpc.md#the-warehouse--both-reports-under-a-chip)
