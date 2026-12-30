# Decisions — the warehouse's order page

The owner's decisions about **one order as the warehouse reads it** — `/warehouse-orders/:orderId/detail`,
`pages/warehouse-order-detail`. **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). The list it is opened from is
[warehouse_order_list_decision.md](warehouse_order_list_decision.md); the warehouse's flow is the business record
[inventory/order.md](../../business/inventory/order.md).

| decision | what it settles |
| --- | --- |
| [the-warehouse-order-has-its-own-page](#the-warehouse-order-has-its-own-page) | the warehouse gets an order page of its own to READ an order — lines and racks, notes, timeline, shipping, tags, info; no money; the pick page stays the crew's work page — 🔄 2026-12-30: it moves the order too now — [the-order-pages-acts-are-the-lists](#the-order-pages-acts-are-the-lists); its sections are the parcel pages' — [the-order-page-has-the-parcel-pages-shape](#the-order-page-has-the-parcel-pages-shape) |
| [shipping-sits-above-the-timeline](#shipping-sits-above-the-timeline) | Pengiriman comes before Timeline — in the nav, down the main column and in the one column; the rest keeps its place — 🔄 2026-12-30: *Kiriman* is second, at the top of the side column — [the-order-page-has-the-parcel-pages-shape](#the-order-page-has-the-parcel-pages-shape) |
| [info-carries-the-subject-above-tag](#info-carries-the-subject-above-tag) | no subject card over the page: the shop, its Order ID and the seller are Info's first facts, and Info sits right under Barang, above Tag — 🔄 2026-12-30: the Order ID and the resi are pills under the title; Info keeps the team and who typed it in, and is after Kiriman — [the-order-page-has-the-parcel-pages-shape](#the-order-page-has-the-parcel-pages-shape) |
| [notes-sit-above-tags](#notes-sit-above-tags) | Catatan comes before Tag on this page — in the nav, the side column and the one column — 🔄 2026-12-30: still so in the nav; where there is room Catatan is in the main column and Tag beside it — [the-order-page-has-the-parcel-pages-shape](#the-order-page-has-the-parcel-pages-shape) |
| [info-folds-under-created-by](#info-folds-under-created-by) | Info shows the Order ID, the team and who typed it in; the shop and the record fold under them, shut on arrival — 🔄 2026-12-30: the fold stays, without the Order ID; a phone folds nothing — [the-order-page-has-the-parcel-pages-shape](#the-order-page-has-the-parcel-pages-shape) |
| [the-label-file-is-a-link](#the-label-file-is-a-link) | the label file's name is the link that opens it — no Open button; the shared row, so every order page that shows the file |
| [notes-are-lined-rows-dated-on-the-right](#notes-are-lined-rows-dated-on-the-right) | a line over every note, none under the last, none down the left; the day alone, at the header's right — 🔄 2026-12-30: on the warehouse's pages a note is a grey card headed by its date and its writer — [the-trail-and-the-notes-are-one-drawing](#the-trail-and-the-notes-are-one-drawing) |
| [the-side-is-a-badge](#the-side-is-a-badge) | Gudang / Penjual — a note's side and a timeline row's — is a badge in its team type's colour — 🔄 2026-12-30: still a badge; it stands under a note's words now — [the-trail-and-the-notes-are-one-drawing](#the-trail-and-the-notes-are-one-drawing) |
| [the-sticky-bar-says-the-step-and-the-deadline](#the-sticky-bar-says-the-step-and-the-deadline) | the bar that sticks carries the order's step and its deadline under the number, not the shop |
| [ambil-pesanan-opens-the-pick-page](#ambil-pesanan-opens-the-pick-page) | the act that opens the pick page with one order reads **Ambil Pesanan** (EN *Pick Order*), not *Buka Daftar Ambil* — on this page's header and the list row's ⋯ menu alike — 🔄 2026-12-29: it opens the pick as a dialog over this page — [ambil-pesanan-is-a-dialog-and-its-page-stays](warehouse_order_pick_decision.md#ambil-pesanan-is-a-dialog-and-its-page-stays) — 🔄 2026-12-30: it reads *Daftar Ambil* — [pick-is-one-act](warehouse_order_list_decision.md#pick-is-one-act) |
| [the-warehouse-order-page-has-a-retur-section](#the-warehouse-order-page-has-a-retur-section) | a return's order page has a **Retur** section under Barang (and in the nav) — the five cards of Terima Retur and a restock's page (`BoxStatCards`), then *Menunggu sejak* or *Diterima* · *Diterima oleh*; an accepted return's figures read "—" *belum terbaca*, marked ⚠ (`missing`) |
| [a-handed-over-order-offers-cari-paket](#a-handed-over-order-offers-cari-paket) | at *Sudah diserahkan* the page's header has *Cari Paket*, a phone's way to it — 🔄 2026-12-30: on a phone it is at the foot of Produk — [a-phones-order-page-is-tabs-with-its-acts-at-the-foot](#a-phones-order-page-is-tabs-with-its-acts-at-the-foot) |
| [the-order-page-has-the-parcel-pages-shape](#the-order-page-has-the-parcel-pages-shape) | the page is laid out as the return's and the restock's: Produk · (Retur) · Kiriman · Info · Catatan · Tag · Riwayat, the two references as pills under the title |
| [the-order-pages-acts-are-the-lists](#the-order-pages-acts-are-the-lists) | the page moves the order: the acts of its status, through the list's own dialogs, the normal next one leading |
| [a-phones-order-page-is-tabs-with-its-acts-at-the-foot](#a-phones-order-page-is-tabs-with-its-acts-at-the-foot) | on a phone the sections are tabs, Info part of Kiriman, and the acts are at the foot of Produk |
| [the-trail-and-the-notes-are-one-drawing](#the-trail-and-the-notes-are-one-drawing) | Riwayat, Catatan and the order's facts are one component each, shared with the return's page and Terima Retur |

## the-warehouse-order-has-its-own-page

> Owner, in chat (2026-11-30), asked which warehouse order pages were still missing: *"yaps, selain return, sama detail
> ordernya, kamu buatkan sekarang — selanjutnya nanti buat storynya"*, then *"selain return, dan buat halaman detail
> ordernya, itu maksudku"*.

**Why there was none.** The warehouse's list (`/warehouse-orders`) opens the **pick page** — racks, the item scan, *Set
Picked*: a page to WORK an order, which shows its notes but not what happened to it. The old tabbed detail at
`/orders/:orderId` (Info · Timeline · Settlement) is still routed for a warehouse team, but nothing on the warehouse's
screens links to it since the old list was retired.

```mermaid
flowchart LR
  L["/warehouse-orders — the list"] -->|"a row"| P["/warehouse-orders/:id — the pick page (work)"]
  L -->|"row ⋯ Detail Pesanan"| D["/warehouse-orders/:id/detail — the order page (read)"]
  P -->|"Detail Pesanan"| D
  D -->|"Buka Daftar Ambil"| P
  D -->|"Cetak Resi"| R["/warehouse-orders/print — this one order"]
  O["/orders/:id — the old tabbed detail"] -.-|"no link from the warehouse's screens"| L
```

**The verdict, as built** — one page of sections, the batch page's shape
([a-batch-page-is-one-page-of-sections](batches_decision.md#a-batch-page-is-one-page-of-sections)):

```
┌ Barang   ┐  ←  Pesanan #1234 ⧉  [Dikonfirmasi] [5j lagi]            [Buka Daftar Ambil] [Cetak Resi]
│ Catatan  │     ┌──────────────────────────────────────────────────────────────────────────────┐
│ Timeline │     │ [Shopee] Melati Official · Order ID SP-2409… ⧉        │ Penjual [TM] Toko Melati │
│ Pengirim.│     └──────────────────────────────────────────────────────────────────────────────┘
│ Tag      │     ┌ Barang ── produk · jumlah · rak (kode, nama) ┐    ┌ Catatan (+ tambah) ┐
└ Info     ┘     ┌ Timeline ── siapa, kapan, dari sisi mana ──────┐    ┌ Tag                ┐
                 ┌ Pengiriman ── kurir · resi · file resi · batas ┐    ┌ Info               ┐
                 │   kirim · penerima · telepon · alamat          │
```

| | |
| --- | --- |
| the route | `/warehouse-orders/:orderId/detail` — every warehouse role (a read); back goes where it was opened (the list with its filters, or the pick page) |
| reached from | the list row's ⋯ **Detail Pesanan** (`pick-queue-detail-<id>`), and the pick page's header (`pick-order-detail`; its icon on a phone). A row's click still opens the pick page |
| the heading | back, *Pesanan #id* (copies), the status in the **warehouse's words** (`WarehouseStatusBadge`), the ship-by badge while it is in the building; under it the subject card — the shop with its marketplace and **Order ID** (copies), the selling team beside it as **Penjual** ([a-detail-leads-with-its-subject-card](context_decision.md#a-detail-leads-with-its-subject-card)); the reprint line when the label must be printed again |
| the acts | **Buka Daftar Ambil** and **Cetak Resi** (this order, when it has a label) while the parcel is in the building — both reads, so a monitor keeps them; **Terima Retur**, **Paksa Retur**, **Laporkan Temuan** as the pick page offers them, writers only. A phone: icons (`CompactActions`) — 🔄 since 2026-12-02 the first reads **Ambil Pesanan** ([ambil-pesanan-opens-the-pick-page](#ambil-pesanan-opens-the-pick-page)) |
| Barang | each line's product, its quantity, and **every rack its take drew it from** with that rack's quantity — the rack's code bold, its name under ([a-rack-is-its-code-with-its-name-under](context_decision.md#a-rack-is-its-code-with-its-name-under)); *Rak tidak tercatat* when none. A phone: one block per line |
| Catatan | the order's notes, newest first, and the box to add one — the warehouse writes as itself |
| Timeline | every status row, newest first: what happened, when, from which side, who, and the reason when the move had one — the seller's rail and row names |
| Pengiriman | courier, resi (copies), the label file (opens it), ship-by, recipient, phone (copies), address — label over value |
| Tag | the order's tags, as on the pick page |
| Info | last ([info-is-the-last-section](context_decision.md#info-is-the-last-section)): created by, written down, ordered on the marketplace, buyer username |
| no money | no price, no total, no settlement — another team's harga beli and margin are none of the building's business ([the-two-ends-are-two-screens](warehouse_order_list_decision.md#the-two-ends-are-two-screens)) |
| moved | five pieces two pages read now: `NotesSection`, `Rail`, `ReceiptCard` → `features/orders/`; `WarehouseStatusBadge` → `features/picking/`; `InfoFact` → `components/chrome/`; the timeline's row names (`timelineTitleKey`, `timelineSlug`) → `features/orders/timelineLogs.ts` |

**What it does NOT settle** (the agent's defaults, for the owner to look at): the sections' order; whether a row's click
should open this page instead of the pick page; whether the page also moves the order (*Kembalikan ke Perlu
konfirmasi* with a reason, as the list's row menu does); and what becomes of the old `/orders/:orderId` detail — tests
still read its timeline.

🔄 *(2026-11-30)* **The stories** — owner: *"storynya"*. `Pages/Warehouse Order/Detail`, in folders by the part of
the screen ([stories-are-grouped-by-the-part-of-the-screen](context_decision.md#stories-are-grouped-by-the-part-of-the-screen)):
`index.stories.tsx` holds Default and Mobile; `stories/` holds Actions, Entry (the row's ⋯ and the pick page's header,
the three pages mounted for real), Header, Items, Sections, Story (Catatan and Timeline); `stories/kit.tsx` what they
share. 31 stories.

🔄 *(2026-12-01)* **Tag moved before Catatan** — the section order is *Barang · Tag · Catatan · Timeline · Pengiriman ·
Info*, and the side column *Tag · Catatan · Info*. Found while reworking the pick page into a page of sections — a layout
withdrawn the same day by [the-pick-page-takes-any-number-of-orders](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders):
see the Contradiction below.

🔄 *(2026-12-01)* **A list row opens this page** — the row menu's *Detail Pesanan* and the pick page's header button are
gone; *Buka Daftar Ambil* opens the one pick page with this order, and an order under the pick page's *Pesanan* opens this
page ([the-pick-page-takes-any-number-of-orders](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders)).
Accept Return's way back, and its *open the order*, land here too.

🔄 *(2026-12-01)* **Barang shows each product's picture** — one ProductByIds for the order's products, a click opens it big ([a-product-line-shows-its-picture](context_decision.md#a-product-line-shows-its-picture)).

🔄 *(2026-12-01)* **Pengiriman moved above Timeline** — the section order is *Barang · Tag · Catatan · Pengiriman ·
Timeline · Info*, the main column *Barang · Pengiriman · Timeline*
([shipping-sits-above-the-timeline](#shipping-sits-above-the-timeline)). The drawing above, and the order the Tag note
gives, are the old one.

🔄 *(2026-12-01)* **Barang ends bare** — no line under its last row (owner: *"barang paling bawah tidak perlu border
bottom"*); every line is listed, no pager under them ([a-table-with-no-pager-ends-bare](context_decision.md#a-table-with-no-pager-ends-bare)).

🔄 *(2026-12-01)* **No subject card; Info carries it, above Tag** — the shop, the Order ID and the seller are Info's
first facts, and Info comes right after Barang
([info-carries-the-subject-above-tag](#info-carries-the-subject-above-tag)).

🔄 *(2026-12-01)* **Catatan above Tag, Info folds, racks are pills** — the order is *Barang · Info · Catatan · Tag ·
Pengiriman · Timeline* ([notes-sit-above-tags](#notes-sit-above-tags)); Info folds under *Dibuat oleh*
([info-folds-under-created-by](#info-folds-under-created-by)); Barang's racks are pills with the rack icon, as on the pick
page ([a-rack-is-a-pill-with-the-rack-icon](context_decision.md#a-rack-is-a-pill-with-the-rack-icon)).

🔄 *(2026-12-01)* **Barang's two warning pills read *Diproses* and *Tidak ada*** — not *Belum Dirakkan* and *Rak tidak
tercatat* (owner: *"Belum Dirakkan = Diproses, Rak tidak tercatat = Tidak ada"*); on a phone a rack pill is its code
alone ([a-rack-is-a-pill-with-the-rack-icon](context_decision.md#a-rack-is-a-pill-with-the-rack-icon)).

🔄 *(2026-12-11, #361)* **Terima Retur only for the return warehouse** — the *the acts* row's *writers only* reads *writers of the order's return warehouse* now, the same test Retur's row asks ([only-the-return-warehouse-accepts-a-return](../../business/order/context_decision.md#only-the-return-warehouse-accepts-a-return), `acceptsReturnHere`): the warehouse that shipped a return bound elsewhere reads it with no Terima Retur.

🔄 *(2026-12-30)* The page is no longer for reading alone: it moves the order as the list does — [the-order-pages-acts-are-the-lists](#the-order-pages-acts-are-the-lists). Its sections: [the-order-page-has-the-parcel-pages-shape](#the-order-page-has-the-parcel-pages-shape).

## shipping-sits-above-the-timeline

> Owner, in chat (2026-12-01): *"sekarang ke detail order, pengiriman di atas timeline"*.

**The verdict.** *Pengiriman* — where the parcel is going — comes before *Timeline* — what has happened to it: in the
nav, down the main column where there is room, and down the one column on a narrow screen. The rest keeps its place.

```
┌ Barang     ┐  ←  Pesanan #1234 ⧉  [Dikonfirmasi] [5j lagi]            [Buka Daftar Ambil] [Cetak Resi]
│ Tag        │     ┌ Barang ── produk · jumlah · rak ───────────────┐    ┌ Tag     ┐
│ Catatan    │     ┌ Pengiriman ── kurir · resi · penerima ─────────┐    ┌ Catatan ┐
│ Pengiriman │     ┌ Timeline ── siapa, kapan, dari sisi mana ──────┐    ┌ Info    ┐
│ Timeline   │
└ Info       ┘
```

| | |
| --- | --- |
| the nav | Barang · Tag · Catatan · **Pengiriman · Timeline** · Info |
| a wide screen | the main column Barang · Pengiriman · Timeline; beside it Tag · Catatan · Info, as before |
| a narrow one | the nav's order, in one column |
| built | `sections.ts` — the one list the nav and the page read — and the page's two branches; the stories *One page of sections* and *Side column* read the order |

**What it replaces.** Timeline before Pengiriman — the order the page was built in, which
[the-warehouse-order-has-its-own-page](#the-warehouse-order-has-its-own-page) left to the owner (*What it does NOT
settle*: the sections' order).

🔄 *(2026-12-01)* Info moved the same day — the nav is now *Barang · Info · Tag · Catatan · Pengiriman · Timeline*, the
side column *Info · Tag · Catatan* ([info-carries-the-subject-above-tag](#info-carries-the-subject-above-tag)).

🔄 *(2026-12-30)* *Pengiriman* reads *Kiriman* and *Timeline* reads *Riwayat*; Kiriman leads the side column — [the-order-page-has-the-parcel-pages-shape](#the-order-page-has-the-parcel-pages-shape).

## info-carries-the-subject-above-tag

> Owner, in chat (2026-12-01): *"order id dan info di atas taruh saja di info order, info order di atas tag"*. Then, asked
> *"apa bedanya seller dan created by?"* and told *Penjual* is the selling team and *Dibuat oleh* the person who typed the
> order in: *"ganti aja jadi tim, apa tim punya gambar?"*. Then: *"created by juga punya gambar, gambar keduanya buat lebih
> kecil dan circle"*.

**The verdict.** The card over the page that said whose parcel it is — the shop with its marketplace and the
marketplace's **Order ID**, the selling team beside it — is gone. Those three are **Info's first facts**, before its
record, and **Info sits right under Barang, above Tag**: second in the nav and the one column, the top of the side
column where there is room.

```
before                                                   now
←  Order #101  [Dikonfirmasi]                            ←  Order #101  [Dikonfirmasi]
┌ [Shopee] Melati Official · Order ID … ┃ [TM] Penjual ┐  ┌ Barang ─────────────────┐  ┌ Info ──────────────┐
┌ Barang ───────────┐  ┌ Tag     ┐                       │                          │  │ Toko  [Shopee] Melati│
│                   │  ┌ Catatan ┐                       ┌ Pengiriman ─────────────┐  │ Order ID  SP-2409… ⧉ │
┌ Pengiriman ───────┐  ┌ Info    ┐  ← record only        ┌ Timeline ───────────────┐  │ Tim  (TM) Toko Melati│
                                                                                     │ Dibuat oleh (EP) Eko…│
                                                                                     ┌ Tag ┐  ┌ Catatan ┐
```

| | |
| --- | --- |
| Info, top to bottom | **Toko** — the marketplace badge and the shop's name · **Order ID** — copies · **Tim** — the selling team, not *Penjual*: its picture when its manager set one in Pengaturan, a click opening it big ([a-small-picture-opens-its-preview](context_decision.md#a-small-picture-opens-its-preview)), else its initials, which open nothing; its name; no type badge · then the record: **Dibuat oleh** — the person who typed it in, with their picture (initials when none) — Dicatat, Dipesan di marketplace, Username pembeli |
| the two pictures | the team's and the person's, **small and round** — the shared `TeamItem` and `UserItem` at `xs` (24px), the team's drawn as a circle by `TeamItem`'s new `shape="full"` (every other team keeps its rounded square) |
| the nav, one column | Barang · **Info** · Tag · Catatan · Pengiriman · Timeline |
| a wide screen | the main column Barang · Pengiriman · Timeline; beside it **Info** · Tag · Catatan |
| the heading | the title row (the number copies), the status, the ship-by badge, the acts — and the reprint line under it when the label must be printed again |
| the sticky bar | unchanged: the number in small, the shop's name under it — 🔄 the step and the deadline instead since the same day ([the-sticky-bar-says-the-step-and-the-deadline](#the-sticky-bar-says-the-step-and-the-deadline)) |
| test ids | `warehouse-order-shop`, `warehouse-order-ref` (new), `warehouse-order-seller` — now inside `warehouse-order-info`; `warehouse-order-subject` is gone |
| built | `useOrderParties.ts` (the shop and the seller, one batched read each); `components/WarehouseOrderSubject.tsx` deleted; the stories *Shop and seller in Info*, *Team picture*, *Team initials*, *Team and typist pictures*, *Info*, `Components/Entity/TeamItem` *Circle* and *Rounded by default*, *One page of sections*, *Side column*, *Mobile* |

**What it replaces** — on this page only: [a-detail-leads-with-its-subject-card](context_decision.md#a-detail-leads-with-its-subject-card)
and [info-is-the-last-section](context_decision.md#info-is-the-last-section). See the Contradiction below.

🔄 *(2026-12-01)* The shop moved under *Dibuat oleh* and folds with the record; Catatan now sits between Info and Tag —
[info-folds-under-created-by](#info-folds-under-created-by), [notes-sit-above-tags](#notes-sit-above-tags).

🔄 *(2026-12-30)* The Order ID left Info for a pill under the title, beside the resi's — [the-order-page-has-the-parcel-pages-shape](#the-order-page-has-the-parcel-pages-shape). There is still no subject card.

## notes-sit-above-tags

> Owner, in chat (2026-12-01): *"catatan di atas tags"*.

**The verdict.** On the warehouse's order page *Catatan* comes before *Tag* — in the nav, down the side column under
Info where there is room, and in the one column on a narrow screen.

```
┌ Barang     ┐     ┌ Barang ─────────────────────┐   ┌ Info ────┐
│ Info       │     ┌ Pengiriman ─────────────────┐   ┌ Catatan ─┐
│ Catatan    │     ┌ Timeline ───────────────────┐   ┌ Tag ─────┐
│ Tag        │
│ Pengiriman │
└ Timeline   ┘
```

| | |
| --- | --- |
| the nav, one column | Barang · Info · **Catatan · Tag** · Pengiriman · Timeline |
| a wide screen | beside the main column: Info · **Catatan · Tag** |
| built | `sections.ts` and the page's two branches; the stories *One page of sections* and *Side column* read the order |

**What it replaces.** Tag before Catatan — this page's own fix of
[the-order-page-drew-catatan-before-tag](#the-order-page-drew-catatan-before-tag), made to follow
[the-order-tags-prototype-is-accepted](order_list_decision.md#the-order-tags-prototype-is-accepted). See the Contradiction
below.

🔄 *(2026-12-30)* Kept in the nav, in one column and on a phone. Where there is room Catatan is in the main column, under Produk, and Tag in the side one — [the-order-page-has-the-parcel-pages-shape](#the-order-page-has-the-parcel-pages-shape).

## info-folds-under-created-by

> Owner, in chat (2026-12-01): *"shop di bawah created by, lalu info bisa collapse, yang dicollapse yang di bawah created
> by"*.

**The verdict.** Info shows **Order ID · Tim · Dibuat oleh** always; under them, **folded**, the shop — now under *Dibuat
oleh* — and the record: *Dicatat*, *Dipesan di marketplace*, *Username pembeli*. **Shut on arrival**; *Lihat
Selengkapnya* opens it, *Sembunyikan* folds it again.

```
shut                              open
┌ Info ──────────────────┐        ┌ Info ──────────────────┐
│ Order ID  SP-2409… ⧉   │        │ Order ID  SP-2409… ⧉   │
│ Tim  (TM) Toko Melati  │        │ Tim  (TM) Toko Melati  │
│ Dibuat oleh (EP) Eko … │        │ Dibuat oleh (EP) Eko … │
│ ⌄ Lihat Selengkapnya   │        ├────────────────────────┤
└────────────────────────┘        │ Toko  [Shopee] Melati  │
                                  │ Dicatat · Dipesan …    │
                                  │ Username pembeli       │
                                  │ ⌃ Sembunyikan          │
                                  └────────────────────────┘
```

| | |
| --- | --- |
| always shown | Order ID (copies) · Tim (its picture, small and round) · Dibuat oleh (their picture, small and round) |
| folded | Toko (the marketplace badge and the shop's name) · Dicatat · Dipesan di marketplace · Username pembeli — a line above them |
| the fold | Chakra's `Collapsible`; shut on arrival, the page's own state (not the address); the toggle *Lihat Selengkapnya* / *Sembunyikan*, under the facts, with its chevron |
| test ids | `warehouse-order-info-head`, `warehouse-order-info-more`, `warehouse-order-info-toggle`; `warehouse-order-shop` is in the fold |
| built | the story *Info folds*; *Shop and seller in Info* opens it to read the shop |

**What it replaces.** The shop as Info's first fact and the record always open —
[info-carries-the-subject-above-tag](#info-carries-the-subject-above-tag), the same day.

🔄 *(2026-12-30)* What always shows is the team and *Dibuat oleh*; the fold is unchanged. A phone shows it all — [a-phones-order-page-is-tabs-with-its-acts-at-the-foot](#a-phones-order-page-is-tabs-with-its-acts-at-the-foot).

## the-label-file-is-a-link

> Owner, in chat (2026-12-01), on Pengiriman's *File resi*: *"resi tidak perlu open, buat jadi link saja"*.

**The verdict.** The label file is its **name, as a link** — the main tone, bold, with the open-in-a-new-tab icon after it
— and no *Buka* button beside it. A click mints the short-lived signed URL and opens the file, as the button did; while it
is minted, a small spinner beside it.

```
before                                                now
File resi                                             File resi
📄 resi-101.pdf                     [↗ Buka]          📄 resi-101.pdf ↗        ← the name is the link
```

| | |
| --- | --- |
| how | `ReceiptFile` (`features/orders/ReceiptCard.tsx`) — Chakra's `Link` over a `<button>`: there is no href until the click mints one, and a button is what a keyboard and a screen reader reach |
| where | the shared row — this page's Pengiriman, the seller's order page's Info, and the old tabbed warehouse detail all show the file through it, so all three changed |
| test ids | `order-receipt-open` is the link now (the tester's specs click it as before); `order-detail-receipt` the row |
| built | the story *Pengiriman* reads the name as the link and finds no *Open* button; the seller page's Shipping stories still open it by the same id |

## notes-are-lined-rows-dated-on-the-right

> Owner, in chat (2026-12-01), on Catatan: *"catatan tidak perlu border left, pakai saja border per note, paling atas ada
> border atas, paling bawah tanpa border bawah"*, then *"tanggalnya tidak perlu waktu"* and *"tgl right"*.

**The verdict.** A note is a row under **a line of its own** — a line over every note, the first included, **none under
the last**, and no rule down its left. Its header is the writer and the side on the left, **the day alone** — no time — on
the right.

```
before                                         now
│ Budi Santoso                                 ────────────────────────────────────────
│ Gudang · 30 Nov 2026, 18.12                  Budi Santoso [Gudang]          30 Nov 2026
│ Topi Rajut tinggal 1 di Rak A …              Topi Rajut tinggal 1 di Rak A …
                                               ────────────────────────────────────────
│ Ani Rahayu                                   Ani Rahayu [Penjual]           30 Nov 2026
│ Penjual · 30 Nov 2026, 16.42                 Titip bubble wrap tambahan …
```

| | |
| --- | --- |
| the line | `borderTopWidth` on every note, no bottom border — the composer above the list, the card's edge under it |
| the day | `formatUnixDate` — the note's day; the timeline keeps its time |
| where | `NotesSection` (`features/orders/`), shared — this page's Catatan and the seller's order page's alike |
| test ids | `order-note-meta` holds the side's badge (the tester's specs read the side there, as before); `order-note-date` the day |
| built | the story *Note lines, badge, day* |

🔄 *(2026-12-30)* The warehouse's order page and its return's page draw a note as the restock's — [the-trail-and-the-notes-are-one-drawing](#the-trail-and-the-notes-are-one-drawing). The seller's page keeps these rows.

## the-side-is-a-badge

> Owner, in chat (2026-12-01): *"gudang dan penjual badge"*, then *"di timeline gudang dan penjual juga"*.

**The verdict.** Which end wrote a note or moved the order — *Gudang* or *Penjual* — is a **badge in that team type's
colour**, in Catatan and on the Timeline: `time · [Gudang] Budi Santoso` on a row.

| | |
| --- | --- |
| how | `OrderSideBadge` (`features/orders/`, story `Features/Orders/OrderSideBadge`) — the side's words (`orders.timeline.from.*`) through `TeamTypeBadge`'s new `label`, so the colour mapping stays in one place; nothing for a row with no side |
| where | both order pages' Catatan (the shared NotesSection) and both order pages' Timeline rows. The old tabbed warehouse detail (`/orders/:id`) keeps its words |
| test ids | `order-side-warehouse` / `order-side-selling` |
| built | *Timeline newest first* reads the badges; `Components/Badges/TeamTypeBadge` *With its own words* |

🔄 *(2026-12-30)* On the warehouse's pages the badge is under a note's words — [the-trail-and-the-notes-are-one-drawing](#the-trail-and-the-notes-are-one-drawing).

## the-sticky-bar-says-the-step-and-the-deadline

> Owner, in chat (2026-12-01): *"di heading sticky, di bawah pesanan ganti status dan deadline jika ada"*.

**The verdict.** Once the title has scrolled away, the bar that sticks reads the number in small and, **under it, the
order's step and its deadline** — the deadline only while there is one (the parcel is still in the building). Not the
shop: Info carries whose order it is.

```
←  Pesanan #101                                                         [📋] [🖨]
   [Perlu konfirmasi] [⏱ 1j lagi]
```

| | |
| --- | --- |
| how | `OrderTitleRow`'s `subtitle` takes badges as well as words (the pick page keeps its progress line there); the step is `WarehouseStatusBadge`, the deadline `DeadlineCell`, as in the title row |
| test ids | `warehouse-order-sticky-status` around them, `warehouse-order-sticky-step` and `warehouse-order-sticky-deadline` — the bar is always on the page, only hidden, so its copies carry ids of their own (`OrderStatusBadge` takes a `testId`) |
| built | the story *Title sticks* |

**What it replaces.** The shop's name under the number — [info-carries-the-subject-above-tag](#info-carries-the-subject-above-tag)'s *the sticky bar* row, 🔄 there.

## ambil-pesanan-opens-the-pick-page

> Owner, in chat (2026-12-02): *"Buka Daftar Ambil -> Ambil Pesanan"*.

**The verdict.** The act that opens the pick page with **this one order** says what the crew is about to do — **Ambil
Pesanan** (EN *Pick Order*) — not *Buka Daftar Ambil*. What it does is unchanged.

```
the order's page                                                     the list row's ⋯
←  Pesanan #101  [Perlu konfirmasi] [⏱ 1j lagi]   [Ambil Pesanan] [Cetak Resi]      ⇄ Pindah ke …
                                                                                    🖨 Cetak Resi
                                                                                    📋 Ambil Pesanan
```

| | |
| --- | --- |
| the words | `warehouseOrders.row.open` — *Ambil Pesanan* / *Pick Order*; one key, so the order page's header (an icon with that name on a phone) and the list row's ⋯ menu say it alike |
| unchanged | the list's bulk **Daftar Ambil** (the ticked orders) and the pick page's title, *Daftar Ambil* — a list of several; the act, its icon (`ClipboardList`) and its test ids (`warehouse-order-open-pick`, `pick-queue-open-<id>`) |
| built | the stories *Default* and *Mobile* of this page read the new words; *Actions* names its story *Pick Order* |

The older drawings — in [the-warehouse-order-has-its-own-page](#the-warehouse-order-has-its-own-page), in
[shipping-sits-above-the-timeline](#shipping-sits-above-the-timeline), and the pick page's ways in
([the-pick-page-takes-any-number-of-orders](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders)) —
show the old words. So does the list's row menu in English, *Open Pick List*
([scanning-is-the-crews-hands](warehouse_order_list_decision.md#scanning-is-the-crews-hands)).

🔄 *(2026-12-29)* It opens the pick as a dialog over this page — [ambil-pesanan-is-a-dialog-and-its-page-stays](warehouse_order_pick_decision.md#ambil-pesanan-is-a-dialog-and-its-page-stays).

🔄 *(2026-12-30)* It reads *Daftar Ambil*, en *Pick List*, as everywhere — [pick-is-one-act](warehouse_order_list_decision.md#pick-is-one-act).

## the-warehouse-order-page-has-a-retur-section

> Owner, in chat (2026-12-10), asking *"detail return tidak ada?"* — a return has no page of its own
> ([the-retur-list-prototype-is-accepted](../../business/inventory/return_decision.md#the-retur-list-prototype-is-accepted)
> removed the invented one) — then, to a Retur section on the order's page: *"buat"*.

```
┌ Barang  ┐   ┌ Barang ───────────────────────────────────────────────┐   ┌ Info ┐
│ Retur   │   ┌ Retur ⚠1 ─────────────────────────────────────────────┐   ┌ Catatan ┐
│ Info    │   │ [Produk 3 · 4 pcs dipesan] [Datang —] [Baik —] [Rusak —] [Kurang —] │
│ Catatan │   │ waiting:  Menunggu sejak 2 Des 2026          (belum dihitung)        │
│ Tag     │   │ accepted: Diterima 4 Des 2026 09.12 · Diterima oleh Budi Santoso    │
│ …       │   │           (belum terbaca ⚠ — the count is not read back yet)        │
└         ┘   └───────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| when | the order is `return` (waiting) or `return_completed` (accepted); any other order has no Retur section and no nav item |
| where | **under Barang** — what came back right under what went out; in the main column beside Info from `xl`, and in the nav after Barang |
| the cards | `BoxStatCards` (`features/inventory/`), prefix `warehouse-order-return` — *Produk* the lines and the pieces ordered; *Datang*, *Baik*, *Rusak*, *Kurang* "—" |
| waiting | the four read *belum dihitung*; under them **Menunggu sejak** — the first timeline row into `return` (`features/orders/returnDates.ts` `waitingSince`, shared with Terima Retur's info) |
| accepted | the four read *belum terbaca*; under them **Diterima** (the last row into `return_completed`, date and time) and **Diterima oleh** (its actor) — `acceptedLog` |
| ⚠ pending | `returnCount`, kind **missing** (`pages/warehouse-order-detail/pending.ts`): what Terima Retur recorded — good, broken, missing per line, the racks, the labels, the courier's charge — is stored but no read gives it back. The mark sits by the section's title, the strip under the page's title — on an accepted return only |
| Terima | not in the section — the header's *Terima Retur* button, as before ([a-retur-row-opens-the-order-terima-is-its-button](returns_decision.md#a-retur-row-opens-the-order-terima-is-its-button)) |
| test ids | `warehouse-order-return-panel`, `warehouse-order-return` (`data-state` waiting / accepted), `warehouse-order-return-stats`, `-stat-*`, `warehouse-order-return-waiting`, `-accepted-at`, `-accepted-by` |
| stories | *Pages/Warehouse Order/Detail/Return* — *A waiting return*, *An accepted return*, *Not a return has no Retur* |

**What it narrows.** [the-warehouse-order-has-its-own-page](#the-warehouse-order-has-its-own-page)'s sections — Retur is
added after Barang on a return. A return still has no page of its own.

🔄 *(2026-12-10)* **The return has its own address** — owner *"buat routenya sendiri di /inbound/returns/:id"*
([a-return-has-its-own-address](returns_decision.md#a-return-has-its-own-address)): this page, mounted `as="return"` at
`/inbound/returns/:orderId`, is titled *Retur #101* with **Retur leading** the sections and Back to Retur's list; Retur's
rows open it. At the order's own address Retur stays under Barang. Its stories are a folder of their own,
*Pages/Warehouse/ReturnDetail* (Default, Mobile; States; Address); *Detail/Return* keeps the section on the order's page.

```mermaid
flowchart TD
  L["Retur — a row"] --> P["the order's page"]
  P --> S{"the order's status"}
  S -->|"return"| W["Retur — five cards belum dihitung, Menunggu sejak"]
  S -->|"return_completed"| A["Retur — five cards belum terbaca ⚠, Diterima, Diterima oleh"]
  S -->|"any other"| N["no Retur section"]
```

🔄 **2026-12-24** — the page is the order's alone again: the return's own address holds a page of its own
([a-return-page-folds-what-the-door-does-not-read](returns_decision.md#a-return-page-folds-what-the-door-does-not-read)), so
`as="return"` is gone. This section stays here, for a return opened from the orders.

## a-handed-over-order-offers-cari-paket

> Owner, 2026-12-29 — as understood: a phone's list has no ⋯, so the order's own page offers *Cari Paket* too.

```
←  Pesanan #110  [Sudah diserahkan]                                   [Cari Paket]      on a phone its icon
```

| | |
| --- | --- |
| when | *Sudah diserahkan* only: before that the parcel is still on the packing table |
| who | anyone who reads the page; it changes nothing |
| what it opens | the list's own dialog ([find-parcel-listens-to-the-scanner-alone](warehouse_order_list_decision.md#find-parcel-listens-to-the-scanner-alone)) |
| test id | `warehouse-order-find` |

```mermaid
flowchart LR
  D["a desktop row's ⋯"] --> F["Cari Paket"]
  H["a phone's card, tapped on Sudah diserahkan, held on Semua"] --> P["the order's page"]
  P -->|"its header"| F
```

🔄 *(2026-12-30)* On a phone it is the button at the foot of Produk, outlined, since it is not the order's next step — [a-phones-order-page-is-tabs-with-its-acts-at-the-foot](#a-phones-order-page-is-tabs-with-its-acts-at-the-foot).

## the-order-page-has-the-parcel-pages-shape

> Owner, 2026-12-30 — as understood: the order's page is reworked to look and work as the warehouse's other parcel pages do,
> after the return's and the restock's.

```
┌ Produk     ┐  ←  Pesanan #1234 ⧉ [Pengambilan] [⏱ 1j lagi]             [🖨 Cetak Resi] [▤ Daftar Ambil] [⋯]
│ Kiriman    │     (🧾 SP-2409-8841 ⧉) (▥ AJ0876206209 ⧉)
│ Info       │  ┌ Produk ─────────────────────────────────┐  ┌ Kiriman ──────────────────────┐
│ Catatan    │  │ [Produk 3] [Jumlah 4 pcs] [Rak diambil 2]│  │ batas kirim · kurir · file     │
│ Tag        │  │ produk │ jumlah │ rak                    │  │ resi · penerima · alamat       │
└ Riwayat    ┘  ┌ Catatan ────────────────────────────────┐  ┌ Info ─────────────────────────┐
                ┌ Riwayat ────────────────────────────────┐  │ tim · dibuat oleh  ⌄ selengkap │
                                                             ┌ Tag ───────────────────────────┐
```

| | |
| --- | --- |
| the nav, one column | Produk · Retur (a return only) · Kiriman · Info · Catatan · Tag · Riwayat |
| where there is room | the main column Produk · Retur · Catatan · Riwayat, beside it Kiriman · Info · Tag |
| the two references | the marketplace's Order ID and the resi, pills under the title that copy (`ReferencePills`); not in Info and not in Kiriman |
| Produk | three figures over the lines: products, pieces, racks walked to. A return shows its own cards in Retur instead |
| Kiriman | the deadline while the parcel is in the building, the courier, the label file, the recipient, the address; nothing folded, because it is what the crew writes on the parcel |
| Info | the team and who typed it in; folded: the shop, when it was recorded, when it was ordered, the buyer's username |
| no money | as before: no price, no total, no settlement |
| built | `sections.ts`, `OrderFacts.tsx`, `PickLines.tsx`; *Pages/Warehouse Order/Detail* |

**What it replaces.** The order of the sections in [shipping-sits-above-the-timeline](#shipping-sits-above-the-timeline) and
[info-carries-the-subject-above-tag](#info-carries-the-subject-above-tag), and Order ID as Info's first fact in
[info-folds-under-created-by](#info-folds-under-created-by).

```mermaid
flowchart LR
  O["the order's page"] --> S["one shape"]
  R["the return's page"] --> S
  K["the restock's page"] --> S
  S --> M["main column — what is in it, what was written, what happened"]
  S --> D["side column — where it goes, whose it is, its tags"]
```

## the-order-pages-acts-are-the-lists

> Owner, 2026-12-30 — as understood: with the page reworked, what can be done to the order from the list can be done from
> its own page as well.

| status | beside the title, the normal next one solid | in the ⋯ |
| --- | --- | --- |
| Perlu konfirmasi | Cetak Resi · **Maju ke Pengambilan** | Daftar Ambil · Paksa Selesai Dikemas |
| Pengambilan | Cetak Resi · **Daftar Ambil** | Validasi · Paksa Selesai Dikemas · Mundur ke Perlu konfirmasi |
| Pengemasan | Cetak Resi · **Maju ke Selesai dikemas** | Validasi · Daftar Ambil · Mundur ke Perlu konfirmasi |
| Selesai dikemas | Cetak Resi · **Maju ke Sudah diserahkan** · Mundur ke Perlu konfirmasi | — |
| Sudah diserahkan | Cari Paket | — |

| | |
| --- | --- |
| how many | three at most beside the title, the ⋯ counted; with fewer acts none is folded ([a-desktop-header-shows-three-actions](context_decision.md#a-desktop-header-shows-three-actions)) |
| no label file | no *Cetak Resi* |
| the dialogs | the list's own, for this one order: the pick, Validasi, the forced move's confirm, a move's confirm, the reason of one going back |
| a monitor | what only reads: Cetak Resi, Daftar Ambil, Cari Paket |
| a return, a lost parcel | as before: *Terima Retur*, the forced return, *Laporkan Temuan* — on a phone a drawer headed by the order's card |
| the acts themselves | one table for the list and this page ([pick-is-one-act](warehouse_order_list_decision.md#pick-is-one-act)) |
| built | `components/OrderMoves.tsx`; the dialogs moved to `features/picking/` |

**What it replaces.** The page as one to read only, and Validasi missing from it
([validasi-scans-one-orders-products](warehouse_order_list_decision.md#validasi-scans-one-orders-products)). A resi scanned on
this page still opens nothing.

```mermaid
flowchart LR
  T["steps.ts — the acts per status"] --> L["the list — ⋯, Status popup, bulk"]
  T --> P["the order's page — title, ⋯, a phone's foot"]
  L --> D["the same dialogs"]
  P --> D
```

## a-phones-order-page-is-tabs-with-its-acts-at-the-foot

> Owner, 2026-12-30 — as understood: on a phone the page follows the other detail pages: tabs, no cards around the sections,
> and the acts at the foot of the screen.

```
←  Pesanan #1234 ⧉   [Pengambilan] [⏱ 1j lagi]
(🧾 SP-2409-8841 ⧉) (▥ AJ0876206209 ⧉)
( Produk ) ( Kiriman ) ( Catatan ) ( Tag ) ( Riwayat )
[Produk 3] [Jumlah 4 pcs] [Rak diambil 2]
┌─────────────────────────────────────────┐
│ [img] Kaos Polos Hitam — M              │
│ (Jumlah ②) (R-A1 ②)                     │
└─────────────────────────────────────────┘
[ ⋯ ] [        ▤ Daftar Ambil             ]
```

| | |
| --- | --- |
| the tabs | Produk · Retur (a return only) · Kiriman · Catatan · Tag · Riwayat |
| Kiriman | holds Info too, nothing folded |
| the foot | on Produk only: the normal next act as the big button, the rest in the ⋯'s drawer. A move forward names the status alone there, with no *Maju ke* |
| not the next step | the big button is outlined, as *Cari Paket* is once the parcel is handed over |
| Catatan | its own button at the foot, *Tambah Catatan*, opens a drawer |
| a rack | its code alone in the pill; a desktop's says its name too |

The rules it follows: [a-phone-pages-main-act-is-the-big-button-at-the-foot](context_decision.md#a-phone-pages-main-act-is-the-big-button-at-the-foot),
[a-phone-detail-page-has-no-tab-bar](context_decision.md#a-phone-detail-page-has-no-tab-bar),
[a-phone-detail-pages-sections-are-not-cards](context_decision.md#a-phone-detail-pages-sections-are-not-cards),
[a-phones-dialog-is-a-drawer](context_decision.md#a-phones-dialog-is-a-drawer).

```mermaid
flowchart LR
  P["Produk"] -->|"its foot"| A["the next act, the rest in the ⋯"]
  N["Catatan"] -->|"its foot"| T["Tambah Catatan"]
  K["Kiriman, Tag, Riwayat"] --> X["nothing at the foot"]
```

## the-trail-and-the-notes-are-one-drawing

> Owner, 2026-12-30 — as understood: the history, the notes and the facts of an order look the same on its own page and on
> its return's.

```
Riwayat                                        [↓ Terbaru]     Catatan                           [↓ Terbaru]
● 30 Des 2026 11:11 · Budi Santoso [Gudang]                    ● 30 Des 2026 09:40 · Ani Rahayu
│ Dikonfirmasi  [Perlu konfirmasi] → [Pengambilan]             │ ┌ Titip bubble wrap tambahan … ┐
○ Menunggu diambil                              (muted)        │ └ [Penjual] ───────────────────┘
```

| | |
| --- | --- |
| a step | its date and who did it ([a-timeline-step-is-headed-by-its-date-and-person](context_decision.md#a-timeline-step-is-headed-by-its-date-and-person)), then what was done with the move in badges, then why |
| what is awaited | the last step, muted, while the building has work left on it: the confirm, the pick, the packing, the handover, or a return on its way |
| a note | the same head, its words in a grey card, the side's badge under them |
| the order | newest first; a toggle turns each over |
| who reads what | the order's page, the return's page and Terima Retur take the same components; Terima Retur reads the notes and adds none |
| built | `features/orders/OrderTrail.tsx`, `OrderNotes.tsx`, `orderFacts.tsx`; `ReturnNotes.tsx` is gone |

**What it replaces.** On the warehouse's pages, the note rows of
[notes-are-lined-rows-dated-on-the-right](#notes-are-lined-rows-dated-on-the-right). The seller's order page keeps its own.

```mermaid
flowchart LR
  T["OrderTrail, OrderNotes, orderFacts"] --> O["the order's page"]
  T --> R["the return's page"]
  T --> A["Terima Retur"]
```

# Contradiction

## the-order-page-read-only-and-in-another-order

**The example.** [the-warehouse-order-has-its-own-page](#the-warehouse-order-has-its-own-page) calls it a page to READ an
order, and four later sections draw its sections in an order each — Info second, Catatan and Tag beside Barang, Pengiriman
under it. The rework of 2026-12-30 moves the order from this page and gives it the parcel pages' shape. **One cause, five
sites**, each with a 🔄 now.

**→ Recommend:** the later word holds — [the-order-page-has-the-parcel-pages-shape](#the-order-page-has-the-parcel-pages-shape)
is the one drawing to read for the order of the sections, and a section that moves later changes that table alone.

```mermaid
flowchart LR
  N["the-order-page-has-the-parcel-pages-shape"] -.->|"🔄"| A["shipping-sits-above-the-timeline"]
  N -.->|"🔄"| B["info-carries-the-subject-above-tag"]
  N -.->|"🔄"| C["info-folds-under-created-by"]
  N -.->|"🔄"| E["notes-sit-above-tags"]
  M["the-order-pages-acts-are-the-lists"] -.->|"🔄"| F["the-warehouse-order-has-its-own-page"]
```

## the-order-page-puts-catatan-before-tag-again

**The example.** [the-order-tags-prototype-is-accepted](order_list_decision.md#the-order-tags-prototype-is-accepted)
(owner, 2026-11-20, accepted as drawn) puts the Tag box *"before Catatan"* on the order pages, and this page was moved to
follow it the same morning ([the-order-page-drew-catatan-before-tag](#the-order-page-drew-catatan-before-tag)). The owner,
on this page (2026-12-01): *"catatan di atas tags"*. The later, explicit instruction holds here — Catatan, then Tag.

**→ Recommend:** the tags decision's row carries a 🔄 naming this page (done), so the order is not "fixed" back from it.
The seller's order page keeps Tag first until the owner says otherwise.

```mermaid
flowchart LR
  T["the-order-tags-prototype-is-accepted — Tag before Catatan"] --> S["the seller's order page — Tag, Catatan"]
  T -.->|"followed the same morning"| W1["warehouse order page — Tag, Catatan"]
  W1 -.->|"owner 2026-12-01 — catatan di atas tags"| W2["warehouse order page — Catatan, Tag"]
```

## the-order-page-leaves-two-every-screen-rules

**The example.** Two rules for every detail page —
[a-detail-leads-with-its-subject-card](context_decision.md#a-detail-leads-with-its-subject-card) (owner, 2026-11-28):
*"what the page is ABOUT, one card the width of the page's content, under the title row"*; and
[info-is-the-last-section](context_decision.md#info-is-the-last-section): *"the record's own facts are the lowest
priority — the last section on a narrow screen and last in the nav"*. On this page, the owner (2026-12-01): *"order id
dan info di atas taruh saja di info order, info order di atas tag"* — no card, its facts in Info, and Info second.
**One cause, two sites.** The later, explicit instruction holds here: what made Info last was that it held only the
record; holding WHOSE order it is, it is no longer the lowest priority.

**→ Recommend:** keep both rules for every other detail page, and note this page on each as its exception (done), so
nobody puts the card back from the rule. Whether every ORDER page should do the same — the seller's own included — is the
owner's to say; until then only this one does.

```mermaid
flowchart LR
  I["owner 2026-12-01 — order id dan info ke info order, info di atas tag"] --> P["the warehouse's order page — no subject card, Info second"]
  R1["a-detail-leads-with-its-subject-card"] -.->|"exception, this page"| P
  R2["info-is-the-last-section"] -.->|"exception, this page"| P
  R1 --> O["every other detail page — unchanged"]
  R2 --> O
```

## the-order-page-drew-catatan-before-tag

**The example.** [the-order-tags-prototype-is-accepted](order_list_decision.md#the-order-tags-prototype-is-accepted)
(owner, accepted as drawn): *"a **Tag** box … on the warehouse's order detail (Info tab, before Catatan) **and on the pick
page** (before Catatan)"*. This page's verdict above drew *Catatan* first and *Tag* after it, in the nav, the narrow
column and the side column. The accepted decision was right; this page was wrong — nothing pinned the order, so no story
failed.

**→ Recommend:** fixed — Tag right before Catatan on this page; its `Sections` stories now pin the order
(`OnePageOfSections` checks the nav, `TheSideColumn` that Catatan stands right under Tag). Before drawing a new order
screen, grep the order decisions for where each shared box sits. (The pick page carries neither box since
[the-pick-page-takes-any-number-of-orders](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders).)

```mermaid
flowchart LR
  T["the-order-tags-prototype-is-accepted — Tag before Catatan"] --> S["seller's order page — kept"]
  T -.-> P["pick page — no Tag box since 2026-12-01"]
  T --> D["warehouse's order page — drew Catatan first, fixed 2026-12-01"]
```
