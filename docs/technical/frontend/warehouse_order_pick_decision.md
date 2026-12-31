# Decisions — the warehouse's pick page

The owner's decisions about **the pick page** — `/warehouse-orders/pick?ids=…` (and one order at `/warehouse-orders/:id`),
`pages/warehouse-order-pick`: the products to walk to, the count, marking orders picked. **Append-only** (RULE 12): a
reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). The flow it serves is the business record
[inventory/order.md](../../business/inventory/order.md) (*Order Picked Verification Page*) and its decisions
[the-pick-page-opens-first-by-the-label](../../business/inventory/order_decision.md#the-pick-page-opens-first-by-the-label),
[the-item-scans-live-on-the-page](../../business/inventory/order_decision.md#the-item-scans-live-on-the-page). The list that
opens it is [warehouse_order_list_decision.md](warehouse_order_list_decision.md); the order's own page is
[warehouse_order_detail_decision.md](warehouse_order_detail_decision.md).

| decision | what it settles |
| --- | --- |
| [the-pick-page-takes-any-number-of-orders](#the-pick-page-takes-any-number-of-orders) | ONE pick page for one order or many — the progress, the summary, the product cards, and beside them the details and the orders; nothing of the order's page. A list row opens the order's page — 🔄 2026-12-29: the list opens it as a dialog, the page stays at its address, and a click on a row ticks it — [ambil-pesanan-is-a-dialog-and-its-page-stays](#ambil-pesanan-is-a-dialog-and-its-page-stays), [a-click-on-a-row-ticks-it-and-its-id-opens-it](warehouse_order_list_decision.md#a-click-on-a-row-ticks-it-and-its-id-opens-it) — 🔄 2026-12-30: It takes orders at Perlu konfirmasi, Pengambilan and Pengemasan; one packed already is left out — [picked-stands-between-confirmed-and-packed](warehouse_order_list_decision.md#picked-stands-between-confirmed-and-packed) |
| [a-product-is-fulfilled-by-scan-or-by-hand](#a-product-is-fulfilled-by-scan-or-by-hand) | the count is per order × product: a scanner heard without a field, or a card's − + Penuhi; every count stands over its state — Menunggu, Sebagian, Diambil — and a rack is a pill; a card per product, or one per order under its AWB with its products as rows — 🔄 2026-12-29: a card shows two figures, Diminta and Dipindai, under its state, and AWB reads Resi in Indonesian — [a-pick-card-shows-asked-and-scanned](#a-pick-card-shows-asked-and-scanned) |
| [checked-orders-are-marked-picked](#checked-orders-are-marked-picked) | an order's box is tickable once every product of it is fulfilled; the button under the order list marks the ticked ones Sudah diambil in one call — 🔄 2026-12-30: Two buttons under the list, *Sudah Diambil* and *Selesai Dikemas*, the act the pick was opened for first; an order somebody else moved meanwhile is refused and said — [picked-stands-between-confirmed-and-packed](warehouse_order_list_decision.md#picked-stands-between-confirmed-and-packed) — 🔄 2026-12-30: *Sudah Diambil* always leads, *Selesai Dikemas* stands alone when every order is Pengemasan already — [pick-is-one-act](warehouse_order_list_decision.md#pick-is-one-act) |
| [the-scan-matches-the-sku](#the-scan-matches-the-sku) | a scan is matched against the SKU — what a sticker's QR carries — so the scan carries no ⚠ *Barcode* mark, here or on the custom shipment's pick |
| [the-scan-hint-pulses-under-the-products-line](#the-scan-hint-pulses-under-the-products-line) | the scan's hint leaves the progress for a box of its own under the products' line, its icon on a round ground whose ring pulses — 🔄 2026-12-03: the component is `features/picking/ScanHint` now, shared with the list's two scans ([both-scans-listen-with-a-pulse-under-the-manual-field](warehouse_order_list_decision.md#both-scans-listen-with-a-pulse-under-the-manual-field)) |
| [ambil-pesanan-is-a-dialog-and-its-page-stays](#ambil-pesanan-is-a-dialog-and-its-page-stays) | the pick opens over the list or the order's page, nearly the whole screen; the page keeps its addresses — 🔄 2026-12-30: Opened by *Ambil*, *Ambil & Kemas* and *Pindai untuk Ambil* — [picked-stands-between-confirmed-and-packed](warehouse_order_list_decision.md#picked-stands-between-confirmed-and-packed) — 🔄 2026-12-30: the act that opens it is *Daftar Ambil* everywhere — [pick-is-one-act](warehouse_order_list_decision.md#pick-is-one-act) |
| [a-pick-card-shows-asked-and-scanned](#a-pick-card-shows-asked-and-scanned) | *Diminta* and *Dipindai* as two boxes under the state; by order, a gray head with the resi, the order ID and *n / total item*; on a phone a block per product |

## the-pick-page-takes-any-number-of-orders

> Owner, in chat (2026-12-01): *"picknya tidak perlu dibagi bulk atau pick biasa, dari order klik langsung buka detail saja,
> di pick tidak perlu order detail, tags, notes, shipping, cuma butuh produk sebagai utamanya, progress, summary total yang
> harus diambil, dan list transaksi yang akan diambil"* — then, asked where Scan Label goes: *"Halaman ambil"*, as
> recommended. Then, on the first build: *"badge di header tidak perlu, summary isinya cuma total, picked hijau, remaining,
> unplaced warna merah atau kuning atau orange, progress taruh atasnya summary tanpa card dan tanpa action, progress kiri
> proses ambil yang kanan adalah n/total items … di kanan ada card kecil untuk detail lain, misal jumlah order, jumlah
> produk dan jumlah rak, di bawahnya baru list ordernya"*. Then, correcting that build: *"progress di atas roundednya
> kurang, qty per card terlalu mencolok dan designnya kurang bagus, produk yang sesuai pun terlalu mencolok, tulisan
> terpenuhi membuat cardnya jadi besar, produk kasih sub judul, count di kanan kasih keterangan, tandai sudah di ambil
> kasih di bawah saja, jelek di atas, untuk produk per awb buat card awbnya, dan yang sekarang terlalu panjang ke bawah"*.
> Then, on that: *"untuk count pesanan, produk, rak kasih judul, Semua produk sudah terpenuhi tidak perlu, jadikan saja badge
> di sebelah n/n item, sama kaya card ada waiting sama partial"*, the hint *"Scan qrcode pada produk untuk mengisi otomatis
> atau silahkan penuhi secara manual di bawah"*, the products' line *"Daftar produk yang harus diambil pada sesi kali ini"*,
> and *"di story headernya menutupi tapi di page aslinya aman"*.

**What it replaces.** Two pages: the **bulk pick list** (`/warehouse-orders/bulk-pick`, Per Produk / Per Pesanan, no status
move — [the-bulk-pick-list-prototype-is-accepted](warehouse_order_list_decision.md#the-bulk-pick-list-prototype-is-accepted))
and **one order's pick page** (`/warehouse-orders/:id` — the order's facts, notes, tags, shipping, its next step, the racks,
the item scan). The one order's page had been reworked earlier the same day into a page of sections with all of those; this
decision withdrew that layout before it was committed.

```mermaid
flowchart LR
  L["/warehouse-orders — the list"] -->|"a row"| D["/warehouse-orders/:id/detail — the order's page"]
  L -->|"Daftar Ambil, ticked Dikonfirmasi"| P["/warehouse-orders/pick?ids=… — the pick page"]
  L -->|"a row's Buka Daftar Ambil"| P
  S["Scan Label"] -->|"one order"| P1["/warehouse-orders/:id — the same page, one order"]
  D -->|"Buka Daftar Ambil"| P
  P -->|"an order's number"| D
  B["/warehouse-orders/bulk-pick"] -.->|"redirect"| P
```

```
←  Daftar Ambil
Proses ambil                          2 / 6 item [Sebagian]        ┌ ⓘ Detail Sesi                        ┐
(▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░░)                                       │ Pesanan 3 · Produk 3 · Rak 3          │
▣ Scan QR code pada produk untuk mengisi otomatis, atau …           ┌ Pesanan                               ┐
[Total 6] [Sudah diambil 2] [Sisa 4] [Tanpa rak 2]                   │ ☐ Centang semua yang terpenuhi        │
Produk                                     (Produk | Per AWB)        │ ☑ #101  AWB AJ08…              4 / 4  │
Daftar produk yang harus diambil pada sesi kali ini                  │                           [Diambil]   │
┌ [img] Kaos Polos Hitam — M · KPH-M                     1 / 4 ┐     │ ☐ #103  AWB SPX…               0 / 1  │
│       untuk 3 pesanan                             [Sebagian] │     │                          [Menunggu]   │
│ (▦ A-01-1 Aisle A bawah ×1) (▦ A-01-2 ×1) (▦ B-02-1 ×2)       │     │ [ Tandai 1 Pesanan Sudah Diambil    ] │
│                                    [−] [+] [✓✓ Penuhi]       │     └───────────────────────────────────────┘
```

| | |
| --- | --- |
| the addresses | `/warehouse-orders/pick?ids=…` (1–50) from the list's **Daftar Ambil** (the ticked Dikonfirmasi orders), a row's **Buka Daftar Ambil** (🔄 since 2026-12-02 **Ambil Pesanan**, [ambil-pesanan-opens-the-pick-page](warehouse_order_detail_decision.md#ambil-pesanan-opens-the-pick-page)) and the order's page; `/warehouse-orders/:id` — the same page for one order, what **Scan Label** opens ([scan-label-opens-the-pick-page](warehouse_order_list_decision.md#scan-label-opens-the-pick-page)); `/warehouse-orders/bulk-pick?…` redirects to `/pick` |
| a list row | opens the **order's page** (`/warehouse-orders/:id/detail`), with the way back; the row menu's *Detail Pesanan* went with it |
| the heading | back (where it was opened, else the list) and *Daftar Ambil* — no badge; the title sticks with the progress under it, and the bar shows only once it has stuck at the top. A bar taller than the title row stood past the title before anything scrolled, so with Storybook's pending marks off it showed at the top of the page, over the title and the progress — `useStickyTitle`, every sticky title's ([the-title-row-is-the-sticky-bar](products_decision.md#the-title-row-is-the-sticky-bar)) |
| the progress | above the summary, **no card and no button**: *Proses ambil* on the left, *n / total item* on the right **with its state beside it** — Menunggu · Sebagian · Diambil, as a card's, and no sentence once all of it is taken; a bar under them, **fully rounded** (green once complete); under the bar the hint — *Scan QR code pada produk untuk mengisi otomatis, atau silakan penuhi secara manual di bawah* — and the scan's refusals 🔄 the hint moved under the products' line, in a box of its own — [the-scan-hint-pulses-under-the-products-line](#the-scan-hint-pulses-under-the-products-line) |
| the summary | **Total** · **Sudah diambil** (green) · **Sisa** · **Tanpa rak** (the warning tone — the unplaced pile and items no take recorded a rack for), each with what it counts |
| the products | the main part — [a-product-is-fulfilled-by-scan-or-by-hand](#a-product-is-fulfilled-by-scan-or-by-hand) |
| the products' title | *Produk*, and under it what the list is — *Daftar produk yang harus diambil pada sesi kali ini*, or by AWB *Barang tiap pesanan, dikelompokkan per AWB* — with the view's switch at its end |
| beside them | from `xl`, a column that sticks: a **small card titled *Detail Sesi*** — Pesanan, Produk, Rak — headed as the orders under it are, and **under it the orders** ([checked-orders-are-marked-picked](#checked-orders-are-marked-picked)). Narrower, one column: the cards, then the details, then the orders |
| the pictures | every product card shows its picture, read in one ProductByIds ([a-product-line-shows-its-picture](context_decision.md#a-product-line-shows-its-picture)); a click opens it big |
| nothing else | no notes, tags, shipping, order facts, *Cetak ulang label*, or order actions (confirm, hand over, accept a return, report found, force a return) — the order's page and the list hold them |
| a monitor | reads the walk; no progress, no − + Penuhi, no box, no button, and a scan counts nothing |
| empty | no ids → *Belum ada pesanan dipilih*; none of this building's → *Tidak ada pesanan untuk diambil*; none Dikonfirmasi → the orders listed, *Tidak ada yang perlu diambil* |
| built on | `useBulkPick` (OrderPickLines + StockPickLocations for every take + ProductCodesByIds), `groupByProduct` / `groupByOrder` (`features/picking/bulkPick.ts`, the order's status added), `usePickCounts`, `useScannerEvents`, `RackStack` (shared with the order's page) |
| kept test ids | `pick-list-table`, `pick-line-<product>`, `pick-shelf-<product>-<rack>`, `pick-line-noshelf-<product>`, `pick-scan-line-<product>`, `pick-scan-problem`, `pick-scan-complete` (now the progress's state, once all of it is taken), `pick-order-set-picked`, `pick-order-back`, `pick-order-error`, `pick-order-row-<id>`, `order-status-<n>` (an order left out) |

🔄 *(2026-12-29)* The list opens it as a dialog, the page stays at its address, and a click on a row ticks it — [ambil-pesanan-is-a-dialog-and-its-page-stays](#ambil-pesanan-is-a-dialog-and-its-page-stays), [a-click-on-a-row-ticks-it-and-its-id-opens-it](warehouse_order_list_decision.md#a-click-on-a-row-ticks-it-and-its-id-opens-it).

🔄 *(2026-12-30)* It takes orders at Perlu konfirmasi, Pengambilan and Pengemasan; one packed already is left out — [picked-stands-between-confirmed-and-packed](warehouse_order_list_decision.md#picked-stands-between-confirmed-and-packed).

## a-product-is-fulfilled-by-scan-or-by-hand

> Owner, in chat (2026-12-01): *"untuk scan tidak perlu input, dia check lewat event scan otomatis, untuk productsnya bagi
> jadi card dengan qty yang warnanya mencolok agar tahu berapa yang diambil, progress tiap card produk ada 2 cara untuk
> memenuhinya, dengan scan atau manual, tandai card yang sudah memenuhi, produk card juga bisa 2 mode, mode produk saja atau
> mode group by resi atau awb"*. Then, on that build: *"qty per card terlalu mencolok dan designnya kurang bagus, produk yang
> sesuai pun terlalu mencolok, tulisan terpenuhi membuat cardnya jadi besar … untuk produk per awb buat card awbnya, dan yang
> sekarang terlalu panjang ke bawah"*. Then, with a picture of a count over its state — *2 / 2 Picked*, *1 / 3 Partial*,
> *0 / 3 Waiting*: *"buat seperti ini saja qty di produknya, tidak perlu progress per card, untuk rack buat pill per rack
> dengan icon rack di depannya"*.

**The verdict.** The count is kept per **order × product**, on the page only
([the-item-scans-live-on-the-page](../../business/inventory/order_decision.md#the-item-scans-live-on-the-page) — nothing
saved, a reload starts again). Both views and the order list read it.

```mermaid
flowchart LR
  SC["a scanner — a burst of keys and Enter, no field"] --> C["count per order × product"]
  H["a card's − + and Penuhi"] --> C
  C --> PC["a product card — its product over the orders"]
  C --> AC["an AWB card — one order, its products as rows"]
  C --> OL["an order — fulfilled when every product of it is"]
  C --> PR["the progress and the summary"]
```

| | |
| --- | --- |
| a scan | heard from the whole window (`useScannerEvents`): keys under 100 ms apart are one code, Enter hands it over — nothing to click or focus first; keys typed into a field are that field's; a slower key starts the code again, so a person's stray typing does not build into a scan. The code (now or former, backlog #152) gives one more to the **first order, in the list's order, still short** of that product; a code of nothing here, or one past every need, is refused with the wrong sound and a sentence |
| by hand | a card's **+** (one more, to the first order short), **−** (one less, from the last that has one) and **Penuhi** (all of it); on an AWB card's row, that order's own. Buttons, not a typed box: a scanner's keys would land in a focused box |
| a card | the picture, name and code (copies), *untuk N pesanan*; at its right **the count over its state** — *1 / 4* bold over *Sebagian* — and **no bar**; **a pill per rack**, the racks menu's icon before the code, the name and ×quantity, wrapping — the unplaced pile and units with no recorded rack are pills in the warning tone; − + Penuhi at the foot, on the right |
| the states | **Menunggu** (nothing taken, gray) · **Sebagian** (some, the warning tone) · **Diambil** (all, green) — one badge, the same on a product card, an AWB card and its rows, an order of the list and the progress |
| fulfilled | quietly: *Diambil* in green and the card's border with it — no green ground and no extra line, so a card keeps its height; + and Penuhi switch off |
| two views | **Produk** — one card per product over every Dikonfirmasi order, in walk order; **Per AWB** — **one card per order**, headed by its AWB (`AWB <resi>`, *Tanpa AWB* when none), its number and its count with its state beside it, its products as **rows** in it (product, its own rack pills, the count over its state, the buttons — wrapping where narrow), so an order of three products is three lines, not three cards. A segmented choice, kept in the address (`view=awb`) |

🔄 *(2026-12-29)* A card shows two figures, Diminta and Dipindai, under its state, and AWB reads Resi in Indonesian — [a-pick-card-shows-asked-and-scanned](#a-pick-card-shows-asked-and-scanned).

## checked-orders-are-marked-picked

> Owner, in chat (2026-12-01): *"data penting order cuma id, awb, dan produk yang sudah dipilih memenuhi permintaan atau
> belum, tandai sudah diambil gunakan checkbox di tiap list ordernya dan actionnya list order tersebut"* — after the first
> build moved every order at once with one button (the owner's *"Semua sekaligus"* to the question before it). Then: *"count
> di kanan kasih keterangan, tandai sudah di ambil kasih di bawah saja, jelek di atas"*.

**The verdict.** The orders, beside the cards: **id** (opens the order's page), **AWB**, and **fulfilled or not** — the
count over its state, as a product card's: *4 / 4 Diambil*, *1 / 2 Sebagian*, *0 / 1 Menunggu*. ⚠ The orders saying it as
the cards do is the agent's alignment (2026-12-01), not asked for: the owner's picture was for the products' count. Each
order's **box** is tickable once every product of it is fulfilled; the
list's head ticks every fulfilled order at once; the **button under the list**, the whole width — *Tandai N Pesanan Sudah
Diambil* — moves the ticked ones to `picked` in **one** `OrderStatusChange`, each with its own status and timeline row.
An order not Dikonfirmasi is listed with its step and *Tidak ikut diambil*, and has no box. A move the server refuses
(another person already picked it) is said in a toast with its reason.

```mermaid
sequenceDiagram
  participant S as crew
  participant P as pick page
  participant O as orders
  S->>P: scan or count by hand
  Note over P: 101 fulfilled — its box turns on
  S->>P: tick 101
  S->>P: Tandai 1 Pesanan Sudah Diambil
  P->>O: OrderStatusChange 101 to picked
  O-->>P: moved, or refused with its reason
```

**What it replaces.** The first build's *set-picked-moves-every-order-at-once* (one button beside the progress, every
Dikonfirmasi order at once, once every product was exact) — withdrawn the same day, before it was committed, by this
instruction. And [the-bulk-pick-list-prototype-is-accepted](warehouse_order_list_decision.md#the-bulk-pick-list-prototype-is-accepted)
drew the many-order list with *no status move*: orders now move from it, each only once its own products are counted — which
is what the business record's verification page asks of one order.

🔄 *(2026-12-02, merge of hfrada's push — #238)* With [the-picked-status-is-renamed-packed-inside-too](../../business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too) the ticked orders move to `packed` (*Selesai dikemas*, [the-steps-read-dikemas-then-selesai-dikemas](warehouse_order_list_decision.md#the-steps-read-dikemas-then-selesai-dikemas)), and the button reads *Tandai N Pesanan Selesai Dikemas* / *Mark N Orders Packed* (`pick-order-set-packed`). The section keeps its name so its links hold.

🔄 *(2026-12-30)* Two buttons under the list, *Sudah Diambil* and *Selesai Dikemas*, the act the pick was opened for first; an order somebody else moved meanwhile is refused and said — [picked-stands-between-confirmed-and-packed](warehouse_order_list_decision.md#picked-stands-between-confirmed-and-packed).

🔄 *(2026-12-30)* The pick no longer knows which act opened it: *Sudah Diambil* is first and solid, *Selesai Dikemas* under it, and it alone when every order there is Pengemasan already — [pick-is-one-act](warehouse_order_list_decision.md#pick-is-one-act).

## the-scan-matches-the-sku

> Owner, in chat (2026-12-01), on the ⚠ beside the scan's hint: *"Produk belum punya barcode, jadi scan barang mencocokkan
> kode produk setiap barang. · rumus belum final, artinya apa itu?"* — and, told the QR on a sticker printed from a restock
> is the SKU alone: *"yang dicocokan adalah skunya"*.

**The verdict.** A scanned code is matched against the product's **SKU** (or a former one, backlog #152) — what the QR on a
sticker printed from an accepted restock carries
([the-label-qr-is-the-product-code](restock_decision.md#the-label-qr-is-the-product-code)). That is the rule, not a stand-in
for one, so the ⚠ *Barcode* mark (kind *derived*, tagged *rumus belum final*) is gone — from the pick page's hint and its
summary strip, and from the custom shipment's item scan, which shared it. A maker's barcode on the packaging is not known:
scanning one is refused like any code not on the pick. Barcodes per product are closed (🔄 2026-12-09 below).

```mermaid
flowchart LR
  R["accept a restock — Cetak Label"] --> Q["a sticker — its QR is the SKU"]
  Q --> S["the scanner reads it"]
  S --> M{"the SKU, or a former one, on this pick?"}
  M -->|"yes"| C["one more for the first order still short"]
  M -->|"no — a maker's barcode, another product"| X["refused — the wrong sound and a sentence"]
```

**What it replaces.** The `barcode` part of `features/picking/pending.ts` (deleted with it): *"Produk belum punya barcode,
jadi scan barang mencocokkan kode produk setiap barang"* — a mark that called the settled rule unsettled, under a tag that
read as a formula where nothing is counted.

🔄 *(2026-12-09)* **Product barcodes are closed — owner A**, as recommended. Owner (Heri), `revamp_dev`'s desktop chat: *"A"* — to *"1 of 7: product barcode (parked 19 Oct, kept parked 9 Nov) … **A** (recommended): close it — the SKU sticker stays the only thing scanned, and you can reopen this if the crew ever needs to scan packaging. **B**: build it — a product holds several maker barcodes and every scan matches the SKU or any of its barcodes. **C**: keep it parked."* **The verdict:** no barcode per product; every scan (pick, pack, custom shipment) matches the SKU or a former one, as above. The backlog's parked *Product barcode* item is closed; it comes back only when the owner reopens it.

## the-scan-hint-pulses-under-the-products-line

> Owner, in chat (2026-12-01): *"tulisan scan qr taruh di bawah produk submodul dengan backgrod, lalu iconnya ada bg dengan
> bg animasi pulse"*.

**The verdict.** The scan's hint — *Scan QR code pada produk untuk mengisi otomatis, atau silakan penuhi secara manual di
bawah* — leaves the progress and sits **under the products' line**, over the first card, in **a box of its own**; its icon
stands on **a round ground whose ring pulses** — swelling out and fading, over and over — so the page reads as waiting for
a scan. In both views; not for a monitor, who cannot scan. The progress keeps its bar and the scan's refusals.

```
Produk                                                         (Produk | Per AWB)
Daftar produk yang harus diambil pada sesi kali ini
┌────────────────────────────────────────────────────────────────────────────────┐
│ ((▣)) Scan QR code pada produk untuk mengisi otomatis, atau silakan penuhi      │   the info tone's pale ground
│       secara manual di bawah.                                                   │
└────────────────────────────────────────────────────────────────────────────────┘
┌ [img] Kaos Polos Hitam — M · KPH-M                                       0 / 4 ┐
```

| | |
| --- | --- |
| where | under *Daftar produk yang harus diambil pada sesi kali ini* — or the AWB view's line — over the cards |
| the box | `colorPalette="info"`: the `subtle` ground, the `muted` border, the text in `fg` |
| the icon | `ScanLine` in the tone's `contrast` on a 32px `solid` circle; behind it a ring of the same, `animationStyle="pulse-ring"` (theme.ts) — 1.6s, looping |
| motion | the one loop besides a spinner and a skeleton — for a state that lasts, never for a change; stopped where the device asks for less ([motion-is-small-quick-and-shared](context_decision.md#motion-is-small-quick-and-shared)) |
| built | `components/PickScanHint.tsx`; the story *Scan hint* |

**What it replaces.** The hint as a muted line under the progress bar —
[the-pick-page-takes-any-number-of-orders](#the-pick-page-takes-any-number-of-orders)'s *the progress* row, 🔄 there.

## ambil-pesanan-is-a-dialog-and-its-page-stays

> Owner, 2026-12-29 — as understood: the pick opens over the list instead of leaving it; the page is not removed, a way to
> it may be wanted later.

```mermaid
flowchart LR
  A["Ambil & Kemas — a row's ⋯, its status popup, the bulk Ubah Status"] --> D["Daftar Ambil, a dialog over the screen"]
  B["Pindai untuk Kemas — Ambil Pesanan n"] --> D
  C["Pindai Resi — a monitor's scan"] --> D
  O["the order's page — Ambil Pesanan"] --> D
  L["an address — /warehouse-orders/pick?ids=…, /warehouse-orders/:id"] --> P["the same body as a page"]
```

| | |
| --- | --- |
| the size | nearly the whole screen, a phone's whole; only its body scrolls |
| closing | ✕ or Esc. A click outside does nothing, because the count lives in the dialog |
| the view | *Per Produk* or *Per Resi & ID* is the dialog's own; the page still keeps it in its address |
| an order's number | closes the dialog and opens the order's page |
| the page | both addresses work as before; no button of the list leads there |
| built | `features/picking/OrderPick.tsx` (the body of both), `OrderPickDialog.tsx` |

**What it narrows.** The ways in of [the-pick-page-takes-any-number-of-orders](#the-pick-page-takes-any-number-of-orders).

🔄 *(2026-12-30)* Opened by *Ambil*, *Ambil & Kemas* and *Pindai untuk Ambil* — [picked-stands-between-confirmed-and-packed](warehouse_order_list_decision.md#picked-stands-between-confirmed-and-packed).

🔄 *(2026-12-30)* *Ambil* and *Ambil & Kemas* are one act, *Daftar Ambil*, on the list, its status popup, the bulk *Ubah Status* and the order's page alike — [pick-is-one-act](warehouse_order_list_decision.md#pick-is-one-act).

## a-pick-card-shows-asked-and-scanned

> Owner, 2026-12-29 — as understood: a product says how many are asked and how many are scanned as two figures of its own;
> by order, the head names the resi and the order ID and how much of the order is counted; on a phone each product is a
> block.

```
Per Produk                                            Per Resi & ID
┌ [img] Kaos Polos Hitam — M        [Sebagian] ┐      ┌░▥ AJ0876206209 ⧉   🧾 2512ABC ⧉ ░░ 3 / 4 item [Sebagian] ┐
│ untuk 3 pesanan     [Diminta 4][Dipindai 1]  │      │ [img] Kaos …  (▦ A-01-1 ①)  [Diminta 2][Dipindai 1] …    │
│ (▦ A-01-1 ①) (▦ B-02-1 ②)   [−][+][✓✓ Penuhi]│      │───────────────────────────────────────────────────────────│
└──────────────────────────────────────────────┘      │ [img] Topi …  (▦ C-03-1 ①)  [Diminta 2][Dipindai 2] …    │
                                                      └───────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the two figures | a gray box each: *Diminta* amber, *Dipindai* green, under the state's badge |
| a rack's pill | its quantity is a circle in it |
| by order | the head on gray, the resi first and bold, both copied by a click; a line between the products, edge to edge |
| the summary | Total, Sudah diambil, Sisa, Tanpa rak: coloured, each with its icon, no note under them |
| a phone | a block per product, the figures across it, bigger buttons. The head is the resi and the order ID alone, on one line when both fit |
| the words | *Per Resi & ID*; no *AWB* in Indonesian |
| a scan past the need | sounds as already full, not as an error ([each-scan-answers-with-its-own-sound](warehouse_order_list_decision.md#each-scan-answers-with-its-own-sound)) |
| shared | the stock transfer's pick draws the same cards |
| built | `PickProductCard.tsx`, `PickGroupCard.tsx`, `pickParts.tsx` (`PickQty`, `PickPhoneBlock`) |

**What it replaces.** The count over its state, *1 / 4* and *Sebagian*, on the cards of
[a-product-is-fulfilled-by-scan-or-by-hand](#a-product-is-fulfilled-by-scan-or-by-hand); how it is counted is unchanged.

```mermaid
flowchart LR
  C["the count per order × product"] --> P["a product's two figures and its state"]
  C --> H["an order's head — n / total item and its state"]
  C --> S["the four summary cards"]
```

# Contradiction

🔄 *(2026-12-31, owner A in revamp_dev's Telegram chat)* **A scan past the need keeps the already-full sound; the acceptance follows it.** #574's tester found inventory/order.md given 69 (2026-11-14: more items than ordered scanned → *scan refused with wrong sound*) against this row's *a scan past the need sounds as already full, not as an error*. Asked A (recommended) keep this decision, the then reads *scan refused with the already-full sound* · B the wrong sound back, built — he answered A. Given 69's then now reads so (the count still stays at the ordered quantity); the tester drops its test.fail mark.

## the-pick-page-drops-the-tag-box-the-tags-decision-put-there

**The example.** [the-order-tags-prototype-is-accepted](order_list_decision.md#the-order-tags-prototype-is-accepted) (owner,
2026-11-20, accepted as drawn): *"a **Tag** box … **and on the pick page** (before Catatan — the page the warehouse list
and Scan Label open)"*. [the-pick-page-takes-any-number-of-orders](#the-pick-page-takes-any-number-of-orders) (owner,
2026-12-01): *"di pick tidak perlu order detail, tags, notes, shipping"*. The later, explicit instruction holds: the pick
page has no Tag box and no notes; both are on the order's page, which every order's number opens, and the list's rows still
carry the tags as chips.

**→ Recommend:** the tags decision's index row carries a 🔄 pointing here, so the box is not put back from the old record.
The tester's `the_order_tags.spec.ts` reads the pick page's Tag box (`pick-order-tags`) — reported, not edited.

```mermaid
flowchart LR
  T["the-order-tags-prototype-is-accepted — a Tag box on the pick page"] -.->|"superseded 2026-12-01"| P["pick page — no Tag box"]
  T --> D["order's page — Tag before Catatan"]
  T --> L["warehouse list — tag chips and the Tag filter"]
```
