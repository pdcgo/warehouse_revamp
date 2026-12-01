# Decisions — the warehouse's order page

The owner's decisions about **one order as the warehouse reads it** — `/warehouse-orders/:orderId/detail`,
`pages/warehouse-order-detail`. **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). The list it is opened from is
[warehouse_order_list_decision.md](warehouse_order_list_decision.md); the warehouse's flow is the business record
[inventory/order.md](../../business/inventory/order.md).

| decision | what it settles |
| --- | --- |
| [the-warehouse-order-has-its-own-page](#the-warehouse-order-has-its-own-page) | the warehouse gets an order page of its own to READ an order — lines and racks, notes, timeline, shipping, tags, info; no money; the pick page stays the crew's work page |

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
| the acts | **Buka Daftar Ambil** and **Cetak Resi** (this order, when it has a label) while the parcel is in the building — both reads, so a monitor keeps them; **Terima Retur**, **Paksa Retur**, **Laporkan Temuan** as the pick page offers them, writers only. A phone: icons (`CompactActions`) |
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

# Contradiction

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
