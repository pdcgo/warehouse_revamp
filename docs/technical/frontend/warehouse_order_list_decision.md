# Decisions — the warehouse order list

The owner's decisions about the **warehouse's order list** — the other end of `/orders`, a preview hidden in Storybook (`Pages/Warehouse/PickQueueNextPage`) until it is routed. **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). These were recorded in
[technical/order/design_decision.md](../order/design_decision.md) first and moved here on 2026-10-02;
each old heading there now points here.

| decision | what it settles |
| --- | --- |
| [the-two-ends-are-two-screens](#the-two-ends-are-two-screens) | the warehouse keeps its old list — almost nothing on the seller's row is a fact a picker acts on — 🔄 the old list retired since, its screen is `/warehouse-orders` ([the-old-warehouse-list-is-retired](#the-old-warehouse-list-is-retired)) |
| [the-warehouse-row-is-the-old-systems-columns](#the-warehouse-row-is-the-old-systems-columns) | the warehouse list's row: created by, marketplace shop, AWB, qty, status, date, MP date — the deadline replaces the MP date's "ago" when there is one |
| [the-warehouse-tabs-are-the-processed-steps](#the-warehouse-tabs-are-the-processed-steps) | the warehouse's tabs are Perlu konfirmasi, the four steps of Diproses and Semua — not the order's statuses; a row's badge says its tab's word — 🔄 a switched-off *Selesai dikemas* tab since ([the-packed-step-is-shown-ahead-of-its-status](#the-packed-step-is-shown-ahead-of-its-status)) |
| [the-confirmed-step-reads-dikonfirmasi](#the-confirmed-step-reads-dikonfirmasi) | the CONFIRMED step is named "Dikonfirmasi", not "Perlu konfirmasi" |
| [the-warehouse-filters-by-team-marketplace-and-courier](#the-warehouse-filters-by-team-marketplace-and-courier) | search, date, seller team, marketplace, courier — and the shipment state only where parcels have been handed over |
| [a-warehouse-step-moves-by-the-old-systems-table](#a-warehouse-step-moves-by-the-old-systems-table) | the old system's transition table: skips forward allowed, back only to Dikonfirmasi and with a reason |
| [scanning-is-the-crews-hands](#scanning-is-the-crews-hands) | three scans — handover, find a parcel, validate the items — plus selection, bulk actions, labels and export |
| [the-bulk-actions-are-always-on-screen](#the-bulk-actions-are-always-on-screen) | the action bar shows from the start; tick-only actions are off until a tick, and Export takes the filtered list when nothing is ticked |
| [the-warehouse-row-fills-from-shop-and-user-by-ids](#the-warehouse-row-fills-from-shop-and-user-by-ids) | the row's shop and marketplace come from a new unscoped `ShopByIds`, its creator from `UserByIDs`, and `item_quantity` from the list |
| [the-filter-gains-seller-marketplace-and-courier](#the-filter-gains-seller-marketplace-and-courier) | `OrderListFilter` gains seller team, marketplace and courier; the shipment-state switch is dropped for the status tabs |
| [one-status-change-for-every-plain-move](#one-status-change-for-every-plain-move) | one `OrderStatusChange(order_ids, to, note)` for every plain move, many orders at once; cancel and return accept keep their own RPCs |
| [a-warehouse-prints-the-labels-of-orders-it-ships](#a-warehouse-prints-the-labels-of-orders-it-ships) | `OrderLabels(team_id, order_ids)` merges the labels of orders this warehouse ships into one PDF; access follows the order, nothing is shared |
| [a-batch-move-saves-in-one-transaction](#a-batch-move-saves-in-one-transaction) | a batch status move saves in one transaction of four statements; refusals stay per order, a database failure moves nothing |
| [one-export-is-the-list-as-a-file](#one-export-is-the-list-as-a-file) | one `OrderExport(team_id, filter)` for both lists: the list's rows, the reader's columns, .xlsx, streamed with progress |
| [a-download-keeps-its-files-name](#a-download-keeps-its-files-name) | every private document downloads under its own name — the link carries it, the storage answers inline with it |
| [the-warehouse-order-list-is-accepted](#the-warehouse-order-list-is-accepted) | the new warehouse order list (PickQueueNextPage) is the design, with the scan gaps closed per the decisions | owner, as recommended | — |
| [scan-label-opens-the-pick-page](#scan-label-opens-the-pick-page) | a Scan Label button in the list header opens the scanned order's pick page | owner, as recommended | — — 🔄 it opens the one pick page with that order, at `/warehouse-orders/:id` ([the-pick-page-takes-any-number-of-orders](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders)) |
| [the-warehouse-list-has-a-returns-tab](#the-warehouse-list-has-a-returns-tab) | the new warehouse list carries a Returns tab after Handed Over | owner, as recommended | — |
| [scan-label-stays-an-icon-on-a-phone](#scan-label-stays-an-icon-on-a-phone) | on a phone, Scan Label stays a one-tap icon; the other header actions fold behind ⋯ | owner, as recommended | — |
| [the-bulk-pick-list-prototype-is-accepted](#the-bulk-pick-list-prototype-is-accepted) | the bulk pick list from the Dikonfirmasi bar is accepted as drawn: Per Produk first, Per Pesanan, no status move, no print — 🔄 folded into the one pick page, which marks its orders picked by their boxes ([the-pick-page-takes-any-number-of-orders](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders), [checked-orders-are-marked-picked](warehouse_order_pick_decision.md#checked-orders-are-marked-picked)) |
| [the-print-page-and-the-courier-count-prototype-is-accepted](#the-print-page-and-the-courier-count-prototype-is-accepted) | the print page (Cetak Resi → chosen orders, confirm after printing ON each time) and the handover's count per courier are accepted as drawn |
| [the-unboxing-warning-is-one-sentence-on-each-label](#the-unboxing-warning-is-one-sentence-on-each-label) | the unboxing switch prints one fixed sentence — *Wajib video unboxing saat membuka paket* (🔄 A) on every label page; the switch is remembered on the device |
| [a-rows-print-label-opens-the-print-page](#a-rows-print-label-opens-the-print-page) | a list row's Print Label opens the print page with that one order (printing confirms it); the order page's label card only views the file |
| [the-reprint-label-prototype-is-accepted](#the-reprint-label-prototype-is-accepted) | the Cetak ulang label design is accepted, with the filter and on Daftar Ambil |
| [the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted) | Pindai Label becomes Ambil Pesanan — a pick station dialog: scan a label, the order inside with racks, scan items; every line exact → Diambil by itself, next label at once; Paksa Diambil, Lewati, the session's count and list |
| [a-row-status-popup-offers-picked-two-ways](#a-row-status-popup-offers-picked-two-ways) | a writer clicks a row's Status badge → a status popup with the order's allowed moves; for a confirmed order Picked two ways: Ambil dengan scan (the station with this order) and Paksa Diambil (no scan); the ⋯ menu stays |
| [the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas) | the picked status reads Dikemas (en Packed) on every screen — the crew packs right after the scan; the status inside, its moves and the server unchanged; the pick station's words follow (Paksa Dikemas) |
| [the-pick-station-prototype-is-accepted](#the-pick-station-prototype-is-accepted) | the #182 Storybook prototype is accepted — Kemas Pesanan, one table, Set Dikemas in the footer, the forced mark stored on the move, the session count per tab, the smaller points as recommended; live after #183 |
| [the-warehouse-order-pages-share-one-folder](#the-warehouse-order-pages-share-one-folder) | every warehouse order screen but the returns' is one Storybook folder, `Pages/Warehouse Order` — List, Detail, Print Labels, Bulk Pick, Pick — 🔄 Bulk Pick is gone from it: List, Detail, Print Labels, Pick ([the-pick-page-takes-any-number-of-orders](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders)) |
| [the-old-warehouse-list-is-retired](#the-old-warehouse-list-is-retired) | the old warehouse list at `/orders` is deleted; a warehouse team on `/orders` lands on `/warehouse-orders` |
| [the-list-stories-are-in-folders-by-part](#the-list-stories-are-in-folders-by-part) | the warehouse list's stories are split by the part of the screen — each dialog its own folder |
| [the-packed-step-is-shown-ahead-of-its-status](#the-packed-step-is-shown-ahead-of-its-status) | a **Selesai dikemas** tab stands between Sudah diambil and Sudah diserahkan, switched off with a ⚠ — no status holds it yet, and the business status diagram has none |
| [the-steps-read-dikemas-then-selesai-dikemas](#the-steps-read-dikemas-then-selesai-dikemas) | `processed` reads **Dikemas** (the step after confirming), `packed` reads **Selesai dikemas**; the switched-off Selesai dikemas tab goes — words only |

## the-two-ends-are-two-screens

> Owner, in chat (2026-09-29): *"warehouse order list page kembalikan, aku belum mau menyentuh itu,
> konteksnya beda soalnya"*.

`/orders` is read from both ends (#151) and was one screen with a few columns swapped. It is now two,
chosen by team type in `pages/orders/index.tsx`.

```mermaid
flowchart LR
  R["/orders"] --> P{"team type"}
  P -->|WAREHOUSE| W["WarehouseOrders — the old list, untouched"]
  P -->|SELLING, ROOT, ADMIN| S["SellerOrders — rebuilt around the money"]
```

**And the context really is different**, which is why this is a split and not a flag:

| the seller's row | the warehouse's job |
| --- | --- |
| ID Order · Tgl MP · Total MP · Beli · Margin | what to pick, from which shelf, by when |
| what a shop is owed and what it earned | what a crew is holding |

⚠ **A WAREHOUSE SHOWING ANOTHER TEAM'S MARGIN IS SHOWING IT SOMEBODY ELSE'S BUSINESS.** The list already
spans sellers — a building sees orders from every team that ships through it — so the money columns are
not merely unhelpful there, they are a disclosure.

⚠ **IT IS A JS BRANCH, NOT CSS.** Same rule as the app shell (`layouts/Layout.tsx`): rendering both and
hiding one would mount two tables, two sets of queries and two of every `data-testid` the e2e reach for.

⚠ **THE TEAM TYPE, NOT A ROLE.** Who you are inside a team does not change which list this is — a
warehouse admin and a warehouse picker both read the building's queue. Root and admin fall through to
the seller's screen, which is where the Tim column lives.

⚠ **THE WAREHOUSE'S SCREEN IS NOT DESIGNED YET, only preserved.** It still carries the old stat row and
the old three columns; nothing on this page has been asked of it.

## the-warehouse-row-is-the-old-systems-columns

> Owner, in chat (2026-10-01): *"di sistem gudang lama header ada created by dengan user + team, toko mp + nama +
> orderid, awb isinya kurir + resi, buyer mungkin tidak perlu sekarang, qty, status, tanggal + ago, tanggal mp + ago"* —
> then *"dibuat tetap saja"*, shop, AWB and the rest as proposed, and the deadline *"jika ada"*.

The warehouse's order list (`/warehouse-orders`, the pick queue) carries the old system's row. Preview:
`Pages/Warehouse/PickQueueNextPage` (`pages/pick-queue-next/`), not routed yet. No money on the warehouse side.

```mermaid
flowchart LR
  R["one row"] --> A["Dibuat oleh: person / team"]
  R --> B["Toko MP: marketplace + shop / MP order id"]
  R --> C["AWB: courier / resi"]
  R --> D["Qty · Status"]
  R --> E["Tanggal: date / ago"]
  R --> F["Tanggal MP: date / deadline when there is one, else ago"]
```

| column | line 1 / line 2 | real? |
| --- | --- | --- |
| Dibuat oleh | person / team (the owner's order) | team real · person ⚠ `creator` |
| Toko MP | `[marketplace]` shop / MP order id, copyable | order id real · shop ⚠ `shop` — `ShopList` is scoped to the seller |
| AWB | courier / resi, copyable | courier real · resi ⚠ `receiptCode` |
| Qty | units | ⚠ `quantity` — a list carries no items |
| Status | the step badge | real |
| Tanggal | date / "2 days ago" | real |
| Tanggal MP | date / the **deadline** when the order has one (until shipped), else "ago" | ⚠ `mpDate`, `deadline` |

- The deadline reads as on the seller's list: quiet beyond 24 hours, amber under 24, solid amber under 6, solid red
  when late — and a late order tints its whole row.
- Buyer is left out for now. Ordering is left as it is for now.
- The tabs stay the pick queue's steps and gain counts; search and a date range filter; on a phone each order is a
  block, every invented fact keeping its ⚠ there.

## the-warehouse-tabs-are-the-processed-steps

> Owner, in chat (2026-10-01): *"di gudang tidak pakai status order itu, tapi pakai steps di status processed"* —
> then: a **Perlu konfirmasi** tab in front for orders waiting on the warehouse, and a **Semua** tab at the end.

The warehouse does not read the order's statuses (Menunggu, Diproses, Dikirim, …) — those are the seller's and the
buyer's. Inside the building an order is one of the steps of `processed`
([the-warehouse-steps-are-not-order-statuses](../../business/order/context_decision.md#the-warehouse-steps-are-not-order-statuses)).

```mermaid
flowchart LR
  A["Perlu konfirmasi — PLACED, default"] --> B["Dikonfirmasi — CONFIRMED"]
  B --> C["Diambil — PICKING"]
  C --> D["Dikemas — PACKED"]
  D --> E["Sudah diserahkan — no status yet ⚠, disabled"]
  S["Semua — no narrowing, to look an old order up"]
```

| | rule |
| --- | --- |
| the tabs | Perlu konfirmasi · Dikonfirmasi · Diambil · Dikemas · Sudah diserahkan · Semua |
| the four middle names | `PROCESSED_STEPS` — the same names as the seller's step filter under Diproses, so both ends say the same word for a step |
| Perlu konfirmasi | PLACED: the job the warehouse must accept first, so the screen opens on it |
| Sudah diserahkan | the warehouse's last step has no status in the contract — the tab is disabled and carries the ⚠, rather than narrowing nothing |
| Semua | not a status — every order, including shipped and cancelled, for looking one up |
| counts | each tab with a status carries its count; Semua counts every status |
| a row's status | the badge says the tab's word — "Perlu konfirmasi", not "Dibuat" — and an order the warehouse is done with keeps its order status's name (Dikirim, Batal). The colour stays the status's (`OrderStatusBadge` gained a `label`) |

- Replaces the pick queue's own tab names, and the last line of
  [the-warehouse-row-is-the-old-systems-columns](#the-warehouse-row-is-the-old-systems-columns), which said the
  tabs stay the pick queue's steps.
- Tried and reverted in the same pass: the seller's whole stage strip with the step filter under it. The owner's
  correction is that the warehouse does not use the order's statuses at all.

🔄 *(2026-10-21)* **The steps ARE statuses now** (00015): Perlu konfirmasi = pending, Dikonfirmasi = processed, Sudah
diambil = picked, Sudah diserahkan = shipping — every tab narrows and is counted. *Sedang diambil* and *Dikemas* went with
the statuses that held them ([one-status-change-for-every-plain-move](#one-status-change-for-every-plain-move)).

## the-confirmed-step-reads-dikonfirmasi

> Owner, in chat (2026-10-01): picked *"Ganti jadi 'Dikonfirmasi'"*.

The step for `CONFIRMED` was labelled **"Perlu konfirmasi"** ("To confirm") in the seller's step filter. A
CONFIRMED order has already been accepted by the warehouse; the order that needs confirming is PLACED. It reads
**"Dikonfirmasi"** (EN **"Confirmed"**) now — on the seller's step filter and on the warehouse's tab alike, since
both read `orders.step.confirm`.

```mermaid
flowchart LR
  P["PLACED — Menunggu (seller) · Perlu konfirmasi (warehouse)"] -->|"the warehouse accepts"| C["CONFIRMED — Dikonfirmasi"]
```

🔄 *(2026-12-02)* The `processed` step reads **Dikemas** now — owner *"Dikemas is step after confirming order"*: [the-steps-read-dikemas-then-selesai-dikemas](#the-steps-read-dikemas-then-selesai-dikemas).

## the-warehouse-filters-by-team-marketplace-and-courier

> Owner, in chat (2026-10-01): *"filter yang ada adalah cari, filter type, status (bukan status order), status
> pengiriman (dalam perjalanan atau belum jalan), tanggal, team, marketplace dan jasa kirim"* — then *"oke"* to the
> recommendation below.

```mermaid
flowchart LR
  F["filter strip"] --> S["cari — real"]
  F --> D["tanggal dibuat — real"]
  F --> T["team (seller) ⚠"]
  F --> M["marketplace ⚠"]
  F --> C["jasa kirim ⚠"]
  F -->|"only on Semua / Sudah diserahkan"| P["status pengiriman: semua · belum jalan · dalam perjalanan ⚠"]
```

| filter | rule |
| --- | --- |
| cari | one box, looks everywhere — so no "filter type" choosing which field it searches. ⚠ It does not reach the MP order id or the resi yet ([design_clarify.md](../order/design_clarify.md#question)) |
| status | not built: the warehouse's steps are already the tabs ([the-warehouse-tabs-are-the-processed-steps](#the-warehouse-tabs-are-the-processed-steps)) |
| tanggal | the date the order was written down — the marketplace date has no field |
| team · marketplace · jasa kirim | search selects (team, courier) and the marketplace list, each with a ⚠: `OrderListFilter` has none of the three, so they narrow nothing yet (`dropped`). 🔄 *(2026-10-19)* **Decided:** all three join the filter ([the-filter-gains-seller-marketplace-and-courier](#the-filter-gains-seller-marketplace-and-courier)), not built |
| status pengiriman | a three-way switch shown only on the tabs a handed-over parcel can be listed under; leaving those tabs clears it. ⚠ It belongs to a shipment record that does not exist. 🔄 *(2026-10-19)* **Dropped:** the order status is that state now, and the status tabs filter it ([the-filter-gains-seller-marketplace-and-courier](#the-filter-gains-seller-marketplace-and-courier)) |

- On a phone everything but the search sits in the Filter sheet, as on the seller's list.
- **Assumed, not asked back:** "filter type" meant choosing the searched field, and "status (bukan status order)"
  meant the warehouse step. If either meant something else, it is a new filter, not a change to these.

✅ **Built 2026-10-21** (verified in code 2026-11-05) — `OrderListFilter.seller_team_id` / `marketplace` / `shipping_code` (`proto/warehouse/selling/v1/order.proto` 8–10), applied in `scopedOrders`; recorded under [the-filter-gains-seller-marketplace-and-courier](#the-filter-gains-seller-marketplace-and-courier).

## a-warehouse-step-moves-by-the-old-systems-table

> Owner, in chat (2026-10-01): the old system's table — *waiting: picking, picked, packing_completed · picking:
> picked, waiting, packing_completed · picked: packing_completed, waiting · packing_completed: completed, waiting ·
> completed: —* — then *"kalau belum ada bisa ditambahkan"* (the picked step) and *"warning cukup, tetapi pakai alasan
> terdengar masuk akal"* (moving back).

```mermaid
stateDiagram-v2
  [*] --> PerluKonfirmasi
  PerluKonfirmasi --> Dikonfirmasi
  Dikonfirmasi --> SedangDiambil
  Dikonfirmasi --> SudahDiambil
  Dikonfirmasi --> Dikemas
  SedangDiambil --> SudahDiambil
  SedangDiambil --> Dikemas
  SudahDiambil --> Dikemas
  Dikemas --> SudahDiserahkan
  SedangDiambil --> Dikonfirmasi: back with a reason
  SudahDiambil --> Dikonfirmasi: back with a reason
  Dikemas --> Dikonfirmasi: back with a reason
  SudahDiserahkan --> [*]
```

| old system | warehouse step | status in the build |
| --- | --- | --- |
| waiting | Dikonfirmasi | CONFIRMED |
| picking | Sedang diambil | PICKING |
| picked | **Sudah diambil** (new — [picked-is-a-warehouse-step](../../business/order/context_decision.md#picked-is-a-warehouse-step)) | none ⚠ |
| packing_completed | Dikemas | PACKED |
| completed | Sudah diserahkan | none — the build records it as SHIPPED |

- A skip forward is allowed (picked and packed in one go). Going back is only ever to Dikonfirmasi, behind a warning
  with a **required reason**; stock does not move, because the goods were counted out when the order was placed.
- The row menu and the bulk "Change Step" offer only allowed moves; the bulk one offers what EVERY selected order allows.
- ⚠ `stepMove`: the RPCs move one step forward each (confirm, pick, pack, ship). A skip, a move back or a move into
  Sudah diambil does nothing yet but say so. The table belongs on the server.
- The label "Diambil" became **"Sedang diambil"** and the new step is **"Sudah diambil"** — on the seller's step filter
  too, since both screens read `PROCESSED_STEPS`.

🔄 *(2026-10-21)* **Superseded in part by the owner's status diagram**
([the-status-move-is-the-only-journey](../../business/order/context_decision.md#the-status-move-is-the-only-journey)): the
moves are pending → processed → picked → shipping, a move back goes to **pending** (not Dikonfirmasi) with a note, and the
skips went with the folded steps. The menu reads [steps.ts](../../../frontend/src/pages/pick-queue/steps.ts); the
server's table is `orderMoves`.

## scanning-is-the-crews-hands

> Owner, in chat (2026-10-01): the old page's features — change step, a validation scan while picking, a handover
> scan (only `packing_completed` → `completed`, with a mass option), finding a parcel by scan with no API, printing
> labels in bulk, export — then: a handheld **scanner**; the handover needs no proof; and the find-parcel purpose:
> *"paket yang sudah dikemas biasanya langsung masuk karung … buka dialog ini untuk order yang dicari, lalu scan paket
> di tumpukan sampai ada yang berbunyi cocok"*.

```mermaid
flowchart TB
  L["warehouse order list"] --> H["header: Scan Handover · Export ⚠"]
  L --> B["bulk bar while rows are selected: Change Step · Print Labels ⚠ · Hand Over · Export ⚠"]
  L --> R["row menu: allowed moves · Scan to Validate · Find Parcel · Print Label · Open Pick List"]
  H --> HD["handover dialog"]
  R --> VD["validation dialog"]
  R --> FD["find-parcel dialog"]
```

| scan | rules |
| --- | --- |
| **handover** | only a Dikemas parcel; another step is an error with the wrong sound; the same label twice is not added twice, only the fulfilled sound; *Ambil massal* off hands each good scan over at once, on collects them and one button — off while nothing is ready — hands them over; the end state is Sudah diserahkan; no manifest. ⚠ `resiLookup` (looks in the orders the screen loaded), `bulkHandover` (one call per parcel) |
| **find parcel** | opened for ONE order; every scan is compared with that order's resi, MP order id and id, on screen, with no API; a match is the fulfilled sound and a green answer, anything else the wrong sound |
| **validation** | for an order being picked: each item scan counts its line up to the ordered quantity; an unknown item or one too many is an error with the wrong sound; the step moves on only when every line is exact. ⚠ `barcode` — products have no barcode, so the SKU is matched |

- The scanner types the code and presses Enter; the field keeps focus and empties itself for the next one.
- Two sounds made by the browser — a short high "fulfilled" and a low "wrong" — failing silent where audio is unavailable.
- Labels: one prints through the receipt's signed URL; several at once need a merge (⚠ `printMerge`). 🔄 *(2026-10-19)* Both go through `OrderLabels` ([a-warehouse-prints-the-labels-of-orders-it-ships](#a-warehouse-prints-the-labels-of-orders-it-ships)): the signed-URL read is refused today, because the label is the seller's. Export ⚠ `exportFile`. 🔄 *(2026-10-19)* Export is [one-export-is-the-list-as-a-file](#one-export-is-the-list-as-a-file).
- Built in the preview `Pages/Warehouse/PickQueueNextPage`.

🔄 *(2026-10-16)* **Amended by [a-label-scan-reads-the-ref-or-the-receipt](../../business/inventory/order_decision.md#a-label-scan-reads-the-ref-or-the-receipt)**:
a scan of the label finds the order by `order_external_ref_id` **or** `receipt`. The handover's `resiLookup` looks by the
resi alone and must take the ref too. Find-parcel already compares with both. When a code matches several orders, all are shown and people decide:
[two-orders-on-one-label-are-shown-not-chosen](../../business/inventory/order_decision.md#two-orders-on-one-label-are-shown-not-chosen).

✅ **Built 2026-11-09 — `printMerge`.** The bulk bar's *Print Labels* merges the ticked rows' labels into one PDF through `OrderLabels` ([a-warehouse-prints-the-labels-of-orders-it-ships](#a-warehouse-prints-the-labels-of-orders-it-ships)); the mark is removed from `pages/pick-queue-next/pending.ts`.

## the-bulk-actions-are-always-on-screen

> Owner, in chat (2026-10-01): *"aksi yang perlu centang apa tidak bisa muncul dari awal saja?"*

The warehouse list's action bar is on screen from the start, not only once a row is ticked.

```mermaid
flowchart LR
  N["nothing ticked"] --> H["Tick orders for bulk actions — Change Step, Print Labels, Hand Over off · Export All on"]
  T["one or more ticked"] --> A["n selected — every action on · Export n · Clear Selection"]
```

- An action that needs a selection is disabled, and the bar says why beside it rather than leaving a grey button
  to be guessed at.
- **Export never waits**: the selection when there is one, else every order the filters show. It moved off the
  header into the bar, so there is one Export, not two.
- Replaces the line in [scanning-is-the-crews-hands](#scanning-is-the-crews-hands) that had the bar appear only
  while rows are selected.

---

## the-warehouse-row-fills-from-shop-and-user-by-ids

> Owner, in chat (2026-10-19): *"we can have rpc that allow get basic info on shop data that can access all team, like
> GetShopByIds"*, then **"yes"** to recording it — on [technical order Q16](../order/design_clarify.md#question), *"how does
> a warehouse's order list show the seller's shop, marketplace and unit count?"*. The owner's proposal, replacing both of
> mine (copy onto the order, or join in the list query).

**The verdict.** The warehouse row ([the-warehouse-row-is-the-old-systems-columns](#the-warehouse-row-is-the-old-systems-columns))
is filled by two bulk lookups per page. **`ShopByIds`** gives the shop's name and marketplace, and **`UserByIDs`** gives
who created the order. The unit count is the one thing the list itself adds: `item_quantity`, the sum of the order's lines.
Nothing is copied onto the order, and it works wherever shops live.

```mermaid
sequenceDiagram
  participant W as warehouse screen
  participant O as OrderList
  participant S as ShopByIds
  participant U as UserByIDs
  W->>O: Gudang A, page 1
  O-->>W: 20 orders - shop_id, created_by_user_id, item_quantity
  W->>S: shop ids 57, 61
  S-->>W: 57 Toko Melati, Shopee - 61 Toko B, TikTok
  W->>U: user ids 12, 15
  U-->>W: 12 ani - 15 budi
```

**The spec.**

| | |
| --- | --- |
| `ShopByIds` | new, on the shop RPCs. `allow_only_authenticated: true`, unscoped, the same as `TeamByIds` and `UserByIDs`: a cross-team bulk lookup |
| what it returns | basic fields only: id, name, marketplace, owning team. Never members, grants or settings. The guideline ByIds shape ([guidelines/](../../../guidelines/)) |
| the creator | `created_by_user_id` is already on `Order` → `UserByIDs` |
| `item_quantity` | new on the list row: the sum of the order's line quantities, computed by the list query. Orders and their lines live together |
| per page | one `OrderList`, one `ShopByIds`, one `UserByIDs`, never a call per row |
| a renamed shop | old orders show its current name |
| ✅ built *(2026-10-21)* | `ShopByIds` on ShopService — unscoped, basic fields, a deleted shop still named ([shop_by_ids.go](../../../backend/services/selling_service/selling_v1/shop_by_ids.go)); `Order.item_quantity`, a correlated sum per row (0.002 ms a row on `order_items_order_idx`). The warehouse list names each row's shop with one `ShopByIds` per page and counts its units from the row; its `shop` and `quantity` marks are gone |

---

## the-filter-gains-seller-marketplace-and-courier

> Owner, in chat (2026-10-19): *"yes, i follow your recomendation"* — on [technical order Q17](../order/design_clarify.md#question),
> *"what can a warehouse filter its order list by?"*. As recommended.

**The verdict.** `OrderListFilter` gains the three filters the warehouse strip offers
([the-warehouse-filters-by-team-marketplace-and-courier](#the-warehouse-filters-by-team-marketplace-and-courier)): **seller
team, marketplace, courier**. The separate shipment-state switch is dropped, because the order status is that state now
(`shipping`, `shipped`, `problem`, `return`, `lost`) and the status tabs already filter it. The search reaches the tracking
number once the order stores one.

```mermaid
flowchart LR
  F["warehouse filter strip"] --> T["seller_team_id - orders.team_id"]
  F --> M["marketplace - the order's shop is on it"]
  F --> C["shipping_code - orders.shipping_code"]
  F --> S["search - customer, phone, MP ref, id, and the tracking number"]
  F -.->|"dropped"| P["shipment state - the status tabs are it"]
```

**The spec.**

| | |
| --- | --- |
| `seller_team_id` | new: the order's `team_id`. Named apart from the request's `team_id`, which is the warehouse's scope |
| `marketplace` | new: orders whose shop is on that marketplace, a subquery on shops in the same database. A shop's marketplace never changes ([a-shops-marketplace-and-team-are-fixed](../../business/shop/context_decision.md#a-shops-marketplace-and-team-are-fixed)) |
| `shipping_code` | new: the courier, already a column on the order |
| the shipment state | dropped. The order status carries it, and the status tabs filter it |
| the search | today: customer name, phone, MP order ref, order id. Plus the tracking number once `orders.receipt` is built ([a-label-scan-reads-the-ref-or-the-receipt](../../business/inventory/order_decision.md#a-label-scan-reads-the-ref-or-the-receipt)) |
| the stat | the same filter feeds `OrderStat` through `scopedOrders`, so the counts match the rows |
| ✅ built *(2026-10-21)* | `seller_team_id`, `marketplace`, `shipping_code` on `OrderListFilter` **and** `OrderStatFilter`, applied in `scopedOrders`. The warehouse list's three filters and the seller list's marketplace filter now narrow the rows; their marks are gone. The tracking-number search waits on `orders.receipt` |
| ✅ the tracking number, built *(2026-10-22)* | `orders.receipt` (selling `00018`), `Order.receipt_code` on the wire, written at create. The search matches it beside the name, phone, ref and id; the row's AWB cell, Find Parcel and the handover scan read it, and the `receiptCode` mark is gone from this list. ⚠ The handover scan still matches only the 200 orders it loaded (`resiLookup`), and the search's ILIKE reads every order in scope — [OrderList.md](../../../audits/services/selling_service/performances/OrderList.md) |

---

## one-status-change-for-every-plain-move

> Owner, in chat (2026-10-19): *"yes, i follow your recomendation"* — on [technical order Q18](../order/design_clarify.md#question),
> *"one RPC for every move, or one per move?"*. As recommended.

**The verdict.** Every move in the status diagram that only changes the status goes through **one RPC,
`OrderStatusChange(order_ids, to, note)`**, for the warehouse, customer service and the selling team alike. The server holds
the table of who may make which move ([the-status-move-is-the-only-journey](../../business/order/context_decision.md#the-status-move-is-the-only-journey)).
It takes many orders, so a handover scan of 30 parcels is one call. The two moves that do more keep their own RPCs:
**cancel** and **return accept**.

```mermaid
flowchart LR
  P["plain moves - confirm, pick, hand over, back to pending, shipped, completed, problem, lost, forced return"] --> SC["OrderStatusChange - many ids, a result each"]
  C["pending to cancel - refund the fee, stock back"] --> OC["OrderCancel"]
  A["return to return_completed - warehouse, relabel, stock back"] --> RA["return accept"]
```

**The spec.**

| | |
| --- | --- |
| the RPC | `OrderStatusChange(team_id, order_ids, to, note)`. `team_id` is the caller's scope: the warehouse, or the selling team for its customer service |
| the table | from → to → who, on the server, taken from the status diagram. A move the caller's side may not make is refused |
| many orders | a result per order, moved or refused with the reason. One refusal never blocks the rest: 30 scanned, 28 moved, 2 *"not picked yet"* |
| a note | required for a move back (`processed → pending`, `picked → pending`). Written with the move to `order_timeline_logs` |
| its own RPCs | `OrderCancel` (refunds the warehouse fee, returns the stock) and the return accept (records the warehouse, relabels borrowed units, returns the stock) |
| folded in | `OrderPick` and `OrderShip` become `OrderStatusChange` calls |
| the handover | the bulk handover is this RPC with `to: shipping` |
| the save | 🔄 *(2026-10-21)* one transaction for the whole batch — [a-batch-move-saves-in-one-transaction](#a-batch-move-saves-in-one-transaction) |
| ✅ built *(2026-10-21)* | [order_status_change.go](../../../backend/services/selling_service/selling_v1/order_status_change.go), its table `orderMoves` in order_transition.go; `OrderConfirm`, `OrderPick`, `OrderPack` and `OrderShip` are removed. Pinned by `order_status_change_test.go`. The warehouse list, the pick page, the handover scan and the order menus call it, and a hand-back's note reaches the history |

---

## a-warehouse-prints-the-labels-of-orders-it-ships

> Owner, in chat (2026-10-19): *"yes, i follow your recomendation"* — on [technical order Q18](../order/design_clarify.md#question),
> *"how does the warehouse get the labels it prints, one or fifty at once?"*. As recommended.

**The verdict.** Reading a label follows the order: **a warehouse reads the labels of the orders it ships.** One RPC in
the order service, **`OrderLabels(team_id, order_ids)`**, checks that each order ships from the caller's warehouse, merges
their labels into **one PDF** and returns one download link. One label is the same call with one id. No label is
shared document by document.

```mermaid
sequenceDiagram
  participant W as Gudang A - 50 ticked
  participant O as order service
  participant D as document store
  W->>O: OrderLabels - Gudang A, 50 order ids
  O->>O: each order ships from Gudang A? - 50 yes
  O->>D: read the 48 label files - as the order service
  D-->>O: 48 PDFs
  O-->>W: one PDF, 48 pages, a link - 2 refused, no label uploaded
```

**The spec.**

| | |
| --- | --- |
| the RPC | `OrderLabels(team_id, order_ids)`, in the order service. `team_id` is the warehouse, the scope |
| the check | each order's `warehouse_id` is the caller's team. The order service checks this itself |
| reading the files | the order service reads them under its own service identity, after its check. The warehouse's team never meets the document's owner check |
| the answer | one merged PDF behind an expiring link, plus a result per order: included, or refused with the reason (*no label uploaded*, *the file can't be read*) |
| page order | the order of the ids sent, which is the list's order |
| a broken file | refused for that order, and the rest still merge. A hostile PDF must not crash the service |
| no sharing | no `document_shares` rows for labels, and nothing to re-share when customer service replaces one |
| ⛔ today | the warehouse screen reads a label with `GetDownloadUrl` under its own team, and the label belongs to the seller, so it comes back *not found*. Print Label fails on every order |

✅ **Built 2026-11-09 — several labels, one PDF.** `OrderLabels` takes 1 to 50 ids (the list's largest page): one id still links that order's own file; several are read under the order service's identity, merged in the order sent — a PDF label adds its pages, a label photo one page — and stored as a private `order_labels` document of the warehouse (document `00011`) behind one expiring link, with a result per order: included, or *not shipped here*, *no label uploaded*, *the file can't be read* (`UNREADABLE`, new). A broken or hostile file is refused for its order alone (pure-Go pdfcpu, each file read on its own, a library panic recovered per file). [order_labels.go](../../../backend/services/selling_service/selling_v1/order_labels.go), [san_pdf_merge](../../../backend/pkgs/san_pdf_merge/merge.go); flow in [rpc.md](../../services/selling_service/rpc.md#the-labels-a-warehouse-prints--orderlabels). The preview's bulk bar *Print Labels* sends the ticked rows and toasts each order left out; its `printMerge` mark is gone. ⚠ The preview itself is still unrouted, so no live screen prints several yet.

---

## one-export-is-the-list-as-a-file

> Owner, in chat (2026-10-19): *"yes, i follow your recomendation"* — on [technical order Q18](../order/design_clarify.md#question),
> *"what does Export produce, and is it one export for both lists?"*. As recommended.

**The verdict.** One **`OrderExport(team_id, filter)`** serves both the seller's list and the warehouse's. It takes the list's
own filter, so the file holds exactly the rows the list holds, every page of them. The columns are the reader's own row, and the
file is **.xlsx**. It runs as a server stream that reports progress and ends with a download link.

```mermaid
sequenceDiagram
  participant W as Gudang A - Shopee, J and T, shipping
  participant O as OrderExport
  W->>O: Gudang A, the list's filter
  O-->>W: 1.200 of 3.400 rows
  O-->>W: 3.400 of 3.400 rows
  O-->>W: orders-2026-10-19.xlsx - a link
```

**The spec.**

| | |
| --- | --- |
| the RPC | `OrderExport(team_id, filter)`, a server stream ([code-implementation-guideline.md](../../../guidelines/code-implementation-guideline.md)): progress messages, then the link |
| the rows | the list's `OrderListFilter` through `scopedOrders`, the same set as the list and `OrderStat`, all pages |
| the columns | the reader's side, as on screen: a warehouse gets its row ([the-warehouse-row-is-the-old-systems-columns](#the-warehouse-row-is-the-old-systems-columns)), and a selling team gets its own |
| the file | .xlsx. Phone numbers and ids are written as text, so `0812…` keeps its 0 and a long marketplace id never becomes `5.78E+17` |
| one for both | the seller's Export and the warehouse's Export call the same RPC |
| the link | expiring, like any other document link |
| ✅ built *(2026-10-21)* | `OrderExport` ([order_export.go](../../../backend/services/selling_service/selling_v1/order_export.go)), a server stream of 200-row steps; the file is a private `order_export` document (document `00008`) stored as the caller. Both lists' Export buttons run it, with their progress on the button. Two things the spec did not say, built so: **only real data** — the tracking number, the marketplace date and the deadline are invented on screen behind a ⚠, which a spreadsheet cannot carry, so they join the file when their fields exist; and **`order_ids`**, so the warehouse bar exports the ticked rows ([the-bulk-actions-are-always-on-screen](#the-bulk-actions-are-always-on-screen)). Flow: [rpc.md](../../services/selling_service/rpc.md#the-list-as-a-file--orderexport) |
| ✅ two columns joined the file *(2026-10-22)* | **Tracking number** in both views and **Warehouse fee** in the seller's, as their fields landed. A fee never priced is an empty cell, never 0 |
| ✅ and two more *(2026-10-22)* | **Marketplace date** and **Ship-by** at the end of both views, in WIB, empty when the order has none. With them nothing on either list is left out of the file for being invented |

---

## a-batch-move-saves-in-one-transaction

> Owner, in chat (2026-10-21): *"okay, i follow you recomendation"* — to *"when a crew moves many orders at once, should
> each order save on its own, or all together?"*, raised by the performance audit
> ([OrderStatusChange.md](../../../audits/services/selling_service/performances/OrderStatusChange.md)). As recommended. A new
> question: [one-status-change-for-every-plain-move](#one-status-change-for-every-plain-move) settled what the person sees, not
> how the server saves it.

**The verdict.** `OrderStatusChange` saves the whole batch in **one transaction of four statements**, whatever its size. Each
order still gets its own result, and a refusal still touches only its own order, because it is decided from the locked row
before anything is written. Only a failure of the database itself fails the batch, and then nothing moves.

```mermaid
sequenceDiagram
    participant C as crew - 200 parcels scanned
    participant S as OrderStatusChange
    participant DB as orders, order_events
    C->>S: order_ids, to shipping
    S->>DB: lock every order of the batch, in id order
    S->>S: per order - an edge, the caller's end, a note if back
    S->>DB: one UPDATE of the orders that may move
    S->>DB: one INSERT of their history rows
    S-->>C: a result per order - 198 moved, 2 not picked yet
```

**The spec.**

| | |
| --- | --- |
| the statements | lock (`SELECT … WHERE id IN … ORDER BY id FOR UPDATE`) · one `UPDATE` · one multi-row history `INSERT` — four with the transaction, for 1 order or 200 |
| a refusal | per order, as before: decided in Go from the locked row, so 28 move and 2 are told why |
| a database failure | the batch rolls back. Every order answers *"could not be saved — try again"*, and the crew rescans |
| two crews, the same parcels | locked in **id order**, never scan order, so two batches queue instead of deadlocking. The second reads what the first wrote and is told *"already shipping"* |
| an id sent twice | refused by the proto; a direct caller's second copy reads *"already …"* |
| measured | 200 orders: 248 ms and 800 queries before, **11 ms and 4 queries** after. 20 orders: 22 ms → 2.4 ms |
| ✅ built *(2026-10-21)* | `moveOrders` in [order_status_change.go](../../../backend/services/selling_service/selling_v1/order_status_change.go) and `setOrdersStatus` in order_transition.go — every status write, cancel's included, goes through it. The race tests pass 80/80 at `-count=20` ([lock-order](../../../audits/services/selling_service/concurrency/lock-order.md)) |

---

## a-download-keeps-its-files-name

> Owner, in chat (2026-10-21): *"go ahead"* — to *"every document download arrives named after its storage key
> (`77b07e61….xlsx`), because the link is on another site and document_service never sends a name. Should
> document_service send each file's own name with its download link, for every file type?"*. As recommended. Found while
> building [one-export-is-the-list-as-a-file](#one-export-is-the-list-as-a-file); it applies to **every** document.

**The verdict.** A private document's download link carries the document's own name, and the storage answers with
`Content-Disposition: inline; filename=…`. An export downloads as `orders-2026-10-21-150207.xlsx`, a receipt as the name it
was uploaded with.

```mermaid
sequenceDiagram
    participant B as the browser
    participant D as document_service
    participant S as the storage
    B->>D: GetDownloadUrl - the document id
    D-->>B: the signed link, carrying the document's filename
    B->>S: GET the link
    S-->>B: the bytes, Content-Disposition inline with the filename
```

**The spec.**

| | |
| --- | --- |
| where | `Signer.SignedGetURL(key, filename)`; `GetDownloadUrl` passes the document's stored `filename` |
| inline, not attachment | a receipt PDF or an image still previews where a page shows it; a file the browser cannot show (an .xlsx) downloads under the name |
| why the page cannot do it | the link is on another origin, and a browser ignores an anchor's `download` name there — only the storage's header names the file |
| a non-ASCII name | encoded as `filename*` (RFC 2231), so an Indonesian or accented name survives |
| public files | unchanged — avatars and product images are shown, never downloaded, at their stable URL |
| a cloud store | the day one replaces the local backend, its signer passes the same name as the provider's response-disposition parameter |
| ✅ built *(2026-10-21)* | [docstore](../../../backend/services/document_service/docstore/local.go) and [get_download_url.go](../../../backend/services/document_service/document_v1/get_download_url.go); pinned by `TestUploadFlow_PrivateDocument` and the orders e2e's Export, which now expects `orders-….xlsx` |

---

## the-warehouse-order-list-is-accepted

> In chat *(owner, 2026-11-09)* — *"A"*, as recommended, replying to the Storybook screenshots `warehouse_list_review/01b…11` (the list with the old system's columns and the tabs, a row's menu, the item scan wrong and exact, the handover scan, the bulk bar's merged labels with the left-out toast, the phone list and scan), asked with the gaps the decisions already settle.

**The verdict.** `Pages/Warehouse/PickQueueNextPage` is the design of the warehouse's order list — [the-warehouse-row-is-the-old-systems-columns](#the-warehouse-row-is-the-old-systems-columns), [the-warehouse-tabs-are-the-processed-steps](#the-warehouse-tabs-are-the-processed-steps), the filters, the bulk bar ([the-bulk-actions-are-always-on-screen](#the-bulk-actions-are-always-on-screen)), [a-warehouse-prints-the-labels-of-orders-it-ships](#a-warehouse-prints-the-labels-of-orders-it-ships), [one-export-is-the-list-as-a-file](#one-export-is-the-list-as-a-file), the phone layout — **with these gaps closed before it is routed**, each by a decision already made:

| gap in the preview | closed by |
| --- | --- |
| *Picked* reachable from the row menu and Change Step with no scan | [the-item-scans-live-on-the-page](../../business/inventory/order_decision.md#the-item-scans-live-on-the-page) — *Set Picked* only after every line is scanned exact |
| the item scan in a dialog on the list | [the-pick-page-opens-first-by-the-label](../../business/inventory/order_decision.md#the-pick-page-opens-first-by-the-label) — scanning the label opens the order's one page (racks for the walk, then the item scans, then *Set Picked*) |
| write actions shown to a monitoring team | the live page's rule (`canWrite`) |
| the handover matches only loaded orders and keeps one per code | `resiLookup` on the server, and [two-orders-on-one-label-are-shown-not-chosen](../../business/inventory/order_decision.md#two-orders-on-one-label-are-shown-not-chosen) — every match shown, none chosen, cancelled ones skipped |

**Still to ask:** where the crew scans a label to open its page; whether the list carries the live page's *Returns* tab beside *Receive a Return* (the pick queue's action, [the-return-receiving-screens-are-accepted](../../business/order/context_decision.md#the-return-receiving-screens-are-accepted)). Product barcodes stay parked (design_clarify Q18). ⚠ Not routed.

✅ **Built 2026-11-09 — the list is live.** `/warehouse-orders` is this list (`pages/pick-queue`, Storybook `Pages/Warehouse/PickQueuePage`); the old pick queue is retired, its *Receive a Return* kept. The gaps: *Set Picked* only on the pick page once every line is scanned exact — no row menu, Change Step or plain *Mark Picked* offers it (`pages/pick-queue/steps.ts`, `pages/pick-order/components/ItemScan.tsx`); the item scan moved off the list onto that page, under the racks; a monitoring team gets no write (`canWrite`: no move, Change Step, Hand Over, Scan Handover or Receive a Return — Scan Label, Print Labels and Export read, so they stay); the handover asks the server per scan, every live match shown and none handed over when several, `cancel` skipped (`features/picking/labelLookup.ts`, the `resiLookup` mark gone). The barcode stays parked: the item scan matches the product code, its ⚠ on the pick page. e2e `the_warehouse_list.spec.ts`; Print Labels clicked from the bar in `the_labels_print_together.spec.ts`.

---

## scan-label-opens-the-pick-page

> In chat *(owner, 2026-11-09)* — *"A"*, as recommended, to: where does the crew scan a label to open its pick page? ([the-pick-page-opens-first-by-the-label](../../business/inventory/order_decision.md#the-pick-page-opens-first-by-the-label) says the scan opens the page, not where.)

**The verdict.** **Scan Label** sits in the warehouse list's header beside *Scan Handover* — an icon on a phone ([a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon)). It opens a scan field; the code is looked up on the server among **this warehouse's** orders (resi, marketplace ref, order id — `resiLookup`):

| the scan finds | then |
| --- | --- |
| one live order | its pick page opens — racks for the walk, then the item scans, then *Set Picked* |
| several | they are listed and **none is opened** ([two-orders-on-one-label-are-shown-not-chosen](../../business/inventory/order_decision.md#two-orders-on-one-label-are-shown-not-chosen)); the crew picks one |
| none, or only cancelled ones | the wrong sound and a message; nothing opens |

The list's search box stays a search, not a scan field. ⚠ Not built.

✅ **Built 2026-11-09.** *Scan Label* in the header (`pages/pick-queue/components/ScanLabelDialog.tsx`); on a phone it joins Scan Handover and Receive a Return in the ⋯ (three actions fold, [a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon)) and is a monitor's one icon. The lookup is OrderList's own `q` as this warehouse, keeping the rows whose tracking number, ref or id EQUALS the code in any case (an all-digit id pushed off the 100-row page is asked by `OrderDetail`): one live order → its pick page; several → listed with shop, status, date and units under the warning, none opened, each with its own *Open*; none or only cancelled → the wrong sound and a sentence.

🔄 *(2026-11-30)* **Amended by [the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted)** — owner *"A"*: *Pindai Label* becomes *Ambil Pesanan*, a pick station that picks order after order in a dialog; the pick page opens from its *Buka*. A monitoring team keeps *Pindai Label*.

✅ Built 2026-12-01 (backlog #182): a writer's header opens the pick station (*Kemas Pesanan*) — [the-pick-station-prototype-is-accepted](#the-pick-station-prototype-is-accepted); *Scan Label* is a monitoring team's door, unchanged (`ScanLabelDialog`).

---

## the-warehouse-list-has-a-returns-tab

> In chat *(owner, 2026-11-09)* — *"A"*, as recommended, to: does the new warehouse list carry the live page's *Returns* tab? ([the-warehouse-tabs-are-the-processed-steps](#the-warehouse-tabs-are-the-processed-steps) predates returns; *Receive a Return* is the list's action, [the-return-receiving-screens-are-accepted](../../business/order/context_decision.md#the-return-receiving-screens-are-accepted).)

**The verdict.** The tabs are *To Confirm · Confirmed · Picked · Handed Over · **Returns** · All*. **Returns** lists the returns addressed to this warehouse — the orders in `return` (on their way back) and `return_completed` (accepted), as the live page's tab reads them — counted like the other tabs and kept in the URL. **Receive a Return** stays in the header. Amends [the-warehouse-tabs-are-the-processed-steps](#the-warehouse-tabs-are-the-processed-steps). ⚠ Not built.

✅ **Built 2026-11-09.** *Retur* after *Sudah diserahkan* (`pages/pick-queue/tabs.ts`), read through the new `OrderListFilter.statuses` (field 15 — `return` + `return_completed`; OrderExport takes it too, so the tab's file is its rows), counted as the two statuses together and kept in the URL (`?step=return`). *Receive a Return* is in the header for the warehouse's writers.

---

## scan-label-stays-an-icon-on-a-phone

> In chat *(owner, 2026-11-09)* — *"A"*, as recommended, to: a crew member's phone header has three actions (Scan Label, Scan Handover, Receive a Return), and [a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon) folds more than two behind ⋯ — should Scan Label be an exception?

**The verdict.** An exception to the fold, for this list only: on a phone **Scan Label is always its own icon** beside ⋯, and the rest of the header's actions (Scan Handover, Receive a Return) fold behind ⋯. It is the crew's action on almost every order, so it stays one tap. A monitor, who has only Scan Label, sees just its icon. Amends [scan-label-opens-the-pick-page](#scan-label-opens-the-pick-page)'s *"an icon on a phone"*. ⚠ Not built.

✅ Built 2026-11-09 — `CompactAction.pinned` in `components/chrome/CompactActions.tsx` (past two, a pinned action keeps its icon and only the others fold; story `APinnedActionStaysAnIcon`); the warehouse list's Scan Label is pinned (`pages/pick-queue/index.tsx`, story `Phone`).

🔄 *(2026-11-30)* The pinned icon is **Ambil Pesanan** once [the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted) is built (a monitor's stays *Pindai Label*).

✅ Built 2026-12-01 (backlog #182): the pinned icon is *Kemas Pesanan* for a writer (`warehouse-orders-pick-station`, story `Phone`), *Pindai Label* for a monitor.

---

## the-bulk-pick-list-prototype-is-accepted

> Owner (Heri), in chat (2026-11-18): *"A"*, as recommended — to the design accept of backlog #80, the bulk pick list (Storybook prototype `Pages/Warehouse/BulkPick`, screenshots `01_proposed_entry_bar_desktop` … `06_proposed_entry_bar_phone`, today's Dikonfirmasi tab last as BEFORE): A accept as drawn — it opens on *Per Produk*, so the crew walks past each rack once, and has no print button (the printed paper is the shipping label, `docs/business/inventory/order_clarify.md`); B accept with changes. From his checklist, [inventory/order.md](../../acceptances/inventory/order.md):166–168 (*bulk pick order — each product shown with total quantity and its racks · order stays processed · each order shown with its products and racks*).

**The verdict.** The prototype is the design to build:

| part | as accepted |
| --- | --- |
| the door | **Daftar Ambil** on the Dikonfirmasi tab's bulk bar, always on screen, disabled until a tick ([the-bulk-actions-are-always-on-screen](#the-bulk-actions-are-always-on-screen)); orders not Dikonfirmasi are skipped with a toast, as Hand Over does |
| the page | two line tabs, **Per Produk** first: each product's total and each rack's quantity, in walk order (by first rack), unplaced / unrecorded units said in words; **Per Pesanan**: each order's products with the racks its own take used, *Buka* opens its pick page |
| status | none moves — the orders stay Dikonfirmasi; each parcel is still scanned on its pick page |
| print | none |
| phone | one block per product / per order |

**The backend step:** `StockPickLocations` takes many transaction ids (one query, scoped to the caller's warehouse) and names each location's transaction; the orders' lines read for many orders at once; the route `/warehouse-orders/bulk-pick`; the prototype gate removed and its stories folded into the page's own.

**What it does NOT settle:** nothing open. ⛔ Not built — backlog #80.

✅ **Built 2026-11-18.** Backend: `InventoryService.StockPickLocations` takes `transaction_ids` (4; 1–50, unique — exactly one of it or `transaction_id`, message CEL) in the SAME one statement scoped to the caller's warehouse, and each location names its take (`StockPickLocation.transaction_id`, 6); the single pick page's call is unchanged. The orders' lines: no warehouse read gave lines for a set of ids, so `OrderService.OrderPickLines` (selling, `order_pick_lines.go`) answers 1–50 ids that ship FROM the warehouse, in the asked order, with take, shop, ref, courier, resi and lines — no money. Cap 50 = the list's largest page. Perf: 1 statement, 50 takes ≈1.3 ms over 500 000 placement log rows; OrderPickLines 2 statements, 50 ids ≈1.7 ms over 50 000 orders — no index added. Tests `stock_pick_locations_test.go` (+3), `order_pick_lines_test.go` (5), `TestPerf_StockPickLocationsManyTakes`, `TestPerf_OrderPickLines`, mutation-checked. Frontend: route `/warehouse-orders/bulk-pick` (`pages/bulk-pick`, `useBulkPick` in `features/picking/queries.ts`), the Dikonfirmasi bar's *Daftar Ambil* live (`pages/pick-queue`), the gate `bulkPickPrototype.tsx` deleted, its stories folded into `Pages/Warehouse/BulkPick` with stubs answering the real RPCs (`.storybook/bulkPickStub.ts`, new `Reads` stories). [inventory rpc.md](../../services/inventory_service/rpc.md#many-takes-at-once--the-bulk-pick-list-built-2026-11-18), [selling rpc.md](../../services/selling_service/rpc.md#the-bulk-pick-lists-orders--orderpicklines).

---

## the-print-page-and-the-courier-count-prototype-is-accepted

> Owner (Heri), in chat (2026-11-18): *"A"*, as recommended — to the design accept of backlog #79 + #83, the print page and the handover's count per courier (Storybook `Pages/Warehouse/PrintReceipts` and `Pages/Warehouse/PickQueuePage/PrototypePrintAndHandover`; screenshots `01_print_page_desktop` … `06_handover_counts_phone`, today's two screens last as BEFORE): A accept as drawn — *Konfirmasi setelah dicetak* ON every time the page opens, not remembered; B accept with changes. From his flow ([docs/business/inventory/order.md](../../business/inventory/order.md):113–124, *print, then Order set Processed*) and his checklist ([inventory/order.md](../../acceptances/inventory/order.md):133–142, 207).

**The verdict.** The prototype is the design to build:

| part | as accepted |
| --- | --- |
| the door | **Cetak Resi** on the list's bulk bar opens the print page with the ticked orders, in the list's order |
| the page | each chosen order listed; one with no label is named **before** printing; ✕ takes an order off; Back returns where it was opened |
| **Konfirmasi setelah dicetak** | ON each time the page opens (not remembered); after the one merged PDF is made, the *Perlu konfirmasi* orders in it move to *Dikonfirmasi* in one status change; a reprint keeps its step; an order left out (no label) keeps its step; printing again moves nothing |
| a monitor | prints (a read) but moves nothing — the switch off and locked ([the-admin-team-monitors-read-only](../../business/user/context_decision.md#the-admin-team-monitors-read-only)) |
| the unboxing switch | drawn as a placeholder that prints nothing — its wording and place are asked next |
| **Per kurir** (#83) | in *Serah ke Kurir*: parcels counted per courier over the scans that are ready or handed over, most first, with the total; wrong-step / not-found scans not counted; on screen only — nothing printed or stored |
| phone | one header row, settings above, each order a block |

**The backend step:** one read for the chosen orders (the page reads them one by one in the prototype — ⚠ interim, as the restock labels did before [the-labels-mark-their-one-by-one-read](restock_decision.md#the-labels-mark-their-one-by-one-read)); the route; the status change after the PDF through the existing status change; the gates removed and the stories folded into the pages' own.

**What it does NOT settle:** the unboxing warning's text and place; whether a single order's *Print Label* (the row's ⋯ menu) opens this page too — until answered the row menu prints at once as today. ⛔ Not built — backlog #79, #83.

✅ **Built 2026-11-18 — the print page and Per kurir are live.** `/warehouse-orders/print` is the page (`pages/print-receipts`, Storybook `Pages/Warehouse/PrintReceipts`); the list bar's *Cetak Resi* opens it with the ticked orders in the list's order, and a row's ⋯ *Print Label* with its one order ([a-rows-print-label-opens-the-print-page](#a-rows-print-label-opens-the-print-page)). The chosen orders are read in ONE call — the new selling read `OrderPrintByIds` (1–50 ids, OrderLabels' ships-from check, each order's step, shop, ref, courier, resi and `has_label`, no money; one primary-key statement, 0.5–0.9 ms for 50 among 50 000 orders) — so the prototype's one `OrderDetail` per order and its `interim` mark are gone; with the unboxing switch built ([the-unboxing-warning-is-one-sentence-on-each-label](#the-unboxing-warning-is-one-sentence-on-each-label)) `pages/print-receipts/pending.ts` is deleted. *Konfirmasi setelah dicetak* is ON at every open: after `OrderLabels` makes the PDF, the *Perlu konfirmasi* orders in it move to *Dikonfirmasi* in ONE `OrderStatusChange`; a reprint, an order left out and a second print move nothing; a monitor's switch is off and locked. *Per kurir* draws in *Serah ke Kurir* (`CourierCounts`). Both gates (`print-receipts/prototype.tsx`, `pick-queue/components/handoverCountsPrototype.tsx`) are deleted and `PrototypePrintAndHandover` is folded into `Pages/Warehouse/PickQueuePage` (`CetakResiOpensThePrintPage`, `PrintLabelOpensThePrintPageWithItsOrder`, `HandoverCounts…`). Tests `order_print_by_ids_test.go` and its perf probe; flow in [rpc.md](../../services/selling_service/rpc.md#the-print-pages-orders--orderprintbyids).

---

## the-unboxing-warning-is-one-sentence-on-each-label

> Owner (Heri), in chat (2026-11-18): *"A"*, as recommended — to: what should the unboxing-video warning say, and where does it print? (his checklist, [inventory/order.md](../../acceptances/inventory/order.md):133–137 — *print receipts (unboxing warning on / off) … unboxing video warning printed*). A: one fixed sentence, printed on each label page when the switch is on — the wording his (the agent's *"Wajib video unboxing saat membuka paket"* was only an example; asked *"is … from toni?"*, it is in no doc), the switch remembered on the device as [the-label-settings-are-remembered](restock_decision.md#the-label-settings-are-remembered); B: each selling team's own text from its settings; C: a separate warning sheet after each label.

**The verdict.** The print page's **unboxing switch** prints **one fixed sentence on every label page** of the PDF when it is on; off, the labels print as they are. The switch is **remembered on the device**. Follows [the-print-page-and-the-courier-count-prototype-is-accepted](#the-print-page-and-the-courier-count-prototype-is-accepted).

*(Not decided yet: the sentence itself — the owner's wording, asked next. Not asked — the build's default: the server stamps it in the page's margin, in Indonesian whatever the screen's language.)* ⛔ Not built — backlog #79.

🔄 *(2026-11-18)* **Settled in chat — the sentence.** Owner: *"A"* — to: what exactly should it say? A: *"Wajib video unboxing saat membuka paket"* (the agent's example); B: his own words. So every label page prints **Wajib video unboxing saat membuka paket** when the switch is on.

✅ **Built 2026-11-18.** `OrderLabels` gains `unboxing_warning` (field 3): on, the one constant `unboxingWarning` in `order_labels.go` — *Wajib video unboxing saat membuka paket*, in Indonesian whatever the screen's language — is stamped along the bottom margin of EVERY page of the PDF, a photo's page too, by `san_pdf_merge.StampEveryPage` (pdfcpu, the merge's own library: centred 4 pt above the edge, 75 % of the page's width), and one order asked with it is merged and stored too, since its own file has no such line; off, the labels print as they are. A stamp that cannot be drawn fails the print. The print page's switch is remembered on the device (`print-receipts.unboxing.v1`, only *on* stored, as [the-label-settings-are-remembered](restock_decision.md#the-label-settings-are-remembered)) and sent with Print; the result says every label page carries it. No pending mark is left. +38 ms on a 50-label merge. Tests `TestOrderLabels_TheUnboxingWarningIsOnEveryPage` / `TestOrderLabels_NoUnboxingWarningStampsNone`, `TestMerge_TheStampIsOnEveryPage` / `TestMerge_NoStampStampsNone`; stories `The unboxing warning prints`, `The unboxing switch is remembered` ([rpc.md](../../services/selling_service/rpc.md#the-labels-a-warehouse-prints--orderlabels)).

---

## a-rows-print-label-opens-the-print-page

> Owner (Heri), in chat (2026-11-18): *"A"*, as recommended — to: the *Print Label* in a single order's ⋯ menu (today it opens that order's label file at once, no status move; the accepted print page opens only from the bulk bar — [the-print-page-and-the-courier-count-prototype-is-accepted](#the-print-page-and-the-courier-count-prototype-is-accepted)). A: the row's *Print Label* opens the print page with that one order, so printing one *Perlu konfirmasi* order also confirms it, as in his flow (print, then processed); the order page's label card keeps opening the file just to look, with no move; B: only the bulk bar opens the page, the row menu prints at once and a single order needs *Ubah Langkah*; C: every place that opens a label (the row menu and the order page) goes through the page.

**The verdict.** The list row's ⋯ **Print Label** opens the **print page with that one order** — the same page, switches and rules as the bulk bar's *Cetak Resi* (confirm after printing ON; a reprint keeps its step). The **order page's label card** stays a viewer: it opens the file and moves nothing. ⛔ Not built — backlog #79.

✅ **Built 2026-11-18.** The list row's ⋯ *Print Label* (`pick-queue-print-<id>`, still off for an order with no label attached) opens `/warehouse-orders/print?ids=<that id>` with the way back to the list, where Print runs the bar's rules; the order page's label card (`ReceiptCard`, `useOrderLabels().openLabel`) is unchanged — it opens the file and moves nothing. Story `PrintLabelOpensThePrintPageWithItsOrder` (Pages/Warehouse/PickQueuePage).

---

## the-reprint-label-prototype-is-accepted

> Owner (Heri), in chat (2026-11-20): *"A"*, as recommended — the second and last question of the #98 prototype's accept (pictures `D:/hermes/profiles/revamp_dev/accepts/accept98/` 01–14, README there): *"Should the warehouse list get a Perlu cetak ulang filter? **A** add the filter, so the crew can tick every marked order and print them all with one Cetak Resi — the design is approved as drawn, and the badge also goes on the Daftar Ambil (bulk pick) list; **B** no filter, badge only — the rest approved as drawn; **C** change something first."* The message listed what *as drawn* means (below). The first question: [a-parcel-marked-for-reprint-is-not-handed-over](../../business/inventory/order_decision.md#a-parcel-marked-for-reprint-is-not-handed-over).

**The verdict.** The *Cetak ulang label* design ([a-changed-label-asks-the-warehouse-to-reprint](../../business/inventory/order_decision.md#a-changed-label-asks-the-warehouse-to-reprint)) is accepted as drawn, with:
- the warehouse list (`/warehouse-orders`, `pages/pick-queue`): the badge beside the status (desktop row; a line of its own in the phone block), and a **Perlu cetak ulang** filter (server-side, in the URL; the tab counts follow it);
- the **Daftar Ambil** (bulk pick, `/warehouse-orders/bulk-pick`) order blocks carry the badge too;
- the pick page: a line under the title — the badge, why, and **Cetak Resi** opening the print page with that one order;
- the print page (#79): the badge under the order's label and *N perlu cetak ulang* on the list line; its Print clears the badge everywhere;
- the seller's Edit Resi: one line when the label was already printed (*saving asks the warehouse to print again*).

*(As drawn — listed to the owner in the accept message:)*

| | |
| --- | --- |
| when it shows | pending, processed, picked (where Edit Resi is offered); nothing from shipping on |
| what counts as a print | only the print page's Print, for each order the PDF included; viewing the label on the order page does not count |
| the seller | one line in Edit Resi; nothing on the seller's list or order page; no notification |
| a label file removed | the badge stays until a new file is attached (the print page names it *No label*) |
| a change after the reprint | marks it again; a change before any print shows nothing |
| a reprint | writes no timeline row; keeps the order's step |

Wording: README's table (en / id) — *Cetak ulang label* is the decision's own words; the rest is the prototype's.

⚠ Not built — go-live is backlog #98.

✅ **Built 2026-11-20 (backlog #98) — live, the prototype deleted.** The pieces are [ReprintLabel.tsx](../../../frontend/src/features/orders/ReprintLabel.tsx), each drawing the server's `reprint_label` only:

| where | how | testid |
| --- | --- | --- |
| warehouse list, desktop row | the badge beside the status, one line (`StatusWithReprint`) | `order-reprint-label-<id>` |
| warehouse list, phone block | a line of its own under the first (`ReprintLabelBlockLine`) | `order-reprint-label-<id>` |
| *Perlu cetak ulang* | a checkbox in its own FilterField; `?reprint=1`; sent as `OrderListFilter.reprint_label` / `OrderStatFilter.reprint_label`, so the tab counts follow | `warehouse-orders-reprint-filter`, `-field` |
| Daftar Ambil (Per pesanan) | the badge in the order's head (desktop), its own line (phone); `OrderPick.reprint_label` | `bulk-pick-reprint-label-<id>` |
| pick page | the line under the title: badge, why, *Cetak Resi* → the print page with this order | `pick-reprint-label-line`, `pick-reprint-label`, `pick-reprint-label-print` |
| print page | the badge under the label, *N to reprint* on the list line; Print sends `record_print: true` and re-reads every order query | `print-receipts-reprint-<id>` |
| handover scan | *Cetak ulang label dulu*, the wrong sound, no move asked | `handover-entry-<resi>` `data-state="reprint"`, `handover-reprint-<resi>` |
| seller's Edit Resi | one line when `label_printed_at_unix` > 0 | `edit-receipt-reprint-hint` |

Stories (the prototype's, folded live): `Pages/Warehouse/PickQueuePage/ReprintLabel`, `Pages/Order/PickOrderPage/ReprintLabel`, `Pages/Warehouse/PrintReceipts/ReprintLabel`, `Features/Orders/EditReceiptDialog/ReprintLabel`, and new `Pages/Warehouse/BulkPick/ReprintLabel` (Daftar Ambil); the stub keeps the two stamps and the rule in `.storybook/reprintLabelScenario.ts`.

---

## the-pick-station-design-is-accepted

> Owner (Heri), in `revamp_dev`'s Telegram chat (2026-11-30), on picking many orders fast: *"in order page have one button open picker dialog, it search order and scan pick, so repetitive set pick on there, give your design to me first"*. Shown the design as MOCKS drawn over today's `Pages/Warehouse/PickQueuePage` stories (`D:/hermes/profiles/revamp_dev/accepts/q_pick_station/`, 01–02 BEFORE, 02–07 MOCK, `mock.js`) and asked: A (recommended) yes as drawn — the order turns Diambil by itself when every item matches, *Ambil Pesanan* replaces *Pindai Label*; B yes, but the crew presses *Set Diambil* themselves; C yes, but keep *Pindai Label* and add *Ambil Pesanan* beside it. Answer: *"A"*, **as recommended**.

**The verdict.** The warehouse list's **Pindai Label** becomes **Ambil Pesanan**: one button opens a **pick station** — a dialog (full screen on a phone) where the crew picks order after order without leaving it.

```mermaid
flowchart LR
  B["Ambil Pesanan"] --> L["scan a label - or type a resi / order no. + Enter"]
  L --> O["the order inside: tags, note, lines with racks, scanned x of n"]
  O --> S["scan each item - wrong or one too many refused with the sound"]
  S -->|"every line exact"| D["Diambil by itself - green line, counted"]
  D --> L
  O -->|"Paksa Diambil - one confirm"| D
  O -->|"Lewati"| L
```

| | |
| --- | --- |
| the button | **Ambil Pesanan** in the list's header in place of *Pindai Label*; on a phone the pinned icon ([scan-label-stays-an-icon-on-a-phone](#scan-label-stays-an-icon-on-a-phone)) |
| opens on | a focused label field — *Pindai label pesanan*: a resi, marketplace ref or order id, looked up as today ([scan-label-opens-the-pick-page](#scan-label-opens-the-pick-page)); typed + Enter works too |
| the header | *Ambil Pesanan* and **✓ N diambil sesi ini** (this session's count) |
| an order found | shown INSIDE the station: the ref, shop, customer, courier, its status, tags and notes; each line — product, code, quantity, its racks, **Dipindai x / n** (green ✓ when exact) — then the focused *Pindai barang* field |
| item scans | as the pick page ([the-item-scans-live-on-the-page](../../business/inventory/order_decision.md#the-item-scans-live-on-the-page)): counted in the station only; an unknown good or one too many refused with the wrong sound |
| every line exact | the order turns **Sudah diambil BY ITSELF** (one `OrderStatusChange` to picked) — a green line *✓ <ref> diambil — semua barang cocok*, the count +1, the label field focused for the next order |
| Set Diambil | a button too (off until every line is exact) — the same move by hand |
| Paksa Diambil | the forced move ([a-warehouse-may-force-an-order-to-picked-without-scanning](../../business/inventory/order_decision.md#a-warehouse-may-force-an-order-to-picked-without-scanning)): one confirm, the history marks *dipaksa, tanpa scan* with who |
| Lewati | clears the order unchanged; the label field is ready again |
| Baru saja diambil | the session's picked orders, newest first — ref, shop · courier, time, *dipaksa, tanpa scan* when forced, and **Buka** (its pick page) |

⚠ My readings (the build follows them unless the owner says otherwise): a label matching **several** live orders lists them and opens none, as today ([two-orders-on-one-label-are-shown-not-chosen](../../business/inventory/order_decision.md#two-orders-on-one-label-are-shown-not-chosen)) — the crew picks one; an order that is **not Dikonfirmasi** is shown with its status and *Buka*, with nothing to scan; a **missing good** goes back through the pick page (*Buka*), where the way back to pending lives; **a team that only monitors** keeps today's *Pindai Label* (it opens the pick page to read); the session's count and list live in that browser only; the pick page keeps its own *Set Picked* by hand.

It amends [scan-label-opens-the-pick-page](#scan-label-opens-the-pick-page) (the scan now picks in the station; the pick page opens from *Buka*) and [the-item-scans-live-on-the-page](../../business/inventory/order_decision.md#the-item-scans-live-on-the-page) (in the station, every line exact moves the order by itself).

⛔ Not built — backlog #182: the Storybook prototype and its accept first ([design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)), then live.

🔄 *(2026-11-30)* A list row ALSO gets a status popup with Picked two ways — [a-row-status-popup-offers-picked-two-ways](#a-row-status-popup-offers-picked-two-ways); its *Ambil dengan scan* opens this station with the order already in it.

🔄 *(2026-11-30)* **Words** — the status reads **Dikemas** ([the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas)): *Diambil* here becomes *Dikemas* (*Paksa Dikemas*, *Set Dikemas*, *Kemas dengan scan*, *N dikemas sesi ini*).

🔄 *(2026-11-30)* **Prototype built** (backlog #182, Storybook only — [design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)): `Pages/Warehouse/PickQueuePage/PickStationPrototype` on stubs — *Ambil Pesanan* in *Pindai Label*'s place for a writer (the pinned icon on a phone; a monitor keeps *Pindai Label*), the station with the real label lookup, the order inside (ref, shop, customer, courier, status, tags, notes, each line's racks), the pick page's own item scan, every line exact → one `OrderStatusChange` to picked by itself, *Paksa Dikemas* with its one confirm, *Lewati*, *Baru saja dikemas* with *Buka*, several / not Dikonfirmasi / none, full screen on a phone — its own words already say *Dikemas* ([the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas)). No proto, migration or live change: the header rides `usePickStationDoor` in `pages/pick-queue/pickStationPrototype.tsx` (*Scan Label* unchanged in the app). It waits on the owner's design accept; the ⛔ line above stands.

🔄 *(2026-12-01)* **Prototype accept, point 1 — one table** — the Storybook prototype (`D:/hermes/profiles/revamp_dev/accepts/182/`, 04) listed each line twice (the racks table, then the reused item scan's list) with the hand button inside the scan card; asked A (recommended) one table *Produk · Jml · Rak · Dipindai* as the mock, *Set Dikemas* in the footer beside *Paksa Dikemas* and *Lewati*, the pick page unchanged; B keep two lists; C one table on the pick page too. Owner: *"A"*. The live build gives the item scan an optional racks slot so the station draws ONE table; the pick page stays as it is.

🔄 *(2026-12-01)* **Prototype accept, point 2 — the forced mark is stored** — the prototype showed *dipaksa, tanpa scan* only in the session list (07); asked A (recommended) a real mark on that status move — the history reads *Dikemas · dipaksa, tanpa scan · oleh <who>*, forced moves can be counted and filtered later; B a note line only, never countable; C the mark plus a *Dipaksa* tag on the list until handover. Owner: *"A"*. Live: `OrderStatusChange` takes a `forced` flag, allowed only for a warehouse writer's `processed → packed` (refused elsewhere), stored on that move's timeline row (a selling migration); the history line and every door that forces (the station, the row popup, *Ubah Langkah*) send it.

🔄 *(2026-12-01)* **Prototype accept, point 3 — the button is Kemas Pesanan** — after the status became *Dikemas* ([the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas)), asked A (recommended) **Kemas Pesanan**, matching the window's result and the row popup's *Kemas dengan scan*; B keep *Ambil Pesanan*; C *Pindai Kemas*. Owner: *"A"*. The header button, the phone's pinned icon and the station's title read *Kemas Pesanan* (en *Pack Orders*); *Ambil Pesanan* above is replaced.

🔄 *(2026-12-01)* **The prototype is accepted** — [the-pick-station-prototype-is-accepted](#the-pick-station-prototype-is-accepted).

✅ Built 2026-12-01 (backlog #182) as accepted — [the-pick-station-prototype-is-accepted](#the-pick-station-prototype-is-accepted)'s ✅ line: *Kemas Pesanan* in *Pindai Label*'s place for a writer, every line exact moves the order to Dikemas by itself, *Paksa Dikemas* sends `forced` and the history keeps *dipaksa, tanpa scan* with who.

---

## a-row-status-popup-offers-picked-two-ways

> Owner (Heri), in `revamp_dev`'s Telegram chat (2026-11-30), asked whether a list row still needs a status popup now that the pick station exists ([the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted)) — A (recommended) no new popup, the row's ⋯ gains *Paksa Diambil*; B add the Status badge popup as well; C move every status change from ⋯ into the badge popup: *"Still needed, two way, set picked without scan good and normal"* — B, with Picked offered two ways.

**The verdict.** Each row of the warehouse list gets a **status popup**, opened from its **Status** badge, as the owner first asked (*"Warehouse order page need change status online with popup"*). For a confirmed order it offers **Picked two ways**:

| | |
| --- | --- |
| opened by | a click on the row's Status badge (desktop row and phone block); a writer only — a monitoring team's badge stays a plain badge |
| lists | the moves this order may make today ([a-warehouse-step-moves-by-the-old-systems-table](#a-warehouse-step-moves-by-the-old-systems-table), the server's table) — a move back asks its note in the popup, as the step-back dialog does |
| Picked, normal | **Ambil dengan scan** — the pick station opens with THIS order already in it, the item field focused (⚠ my reading of *"normal"*: the station, not the pick page) |
| Picked, without scanning | **Paksa Diambil** — one confirm, the history marks *dipaksa, tanpa scan* with who ([a-warehouse-may-force-an-order-to-picked-without-scanning](../../business/inventory/order_decision.md#a-warehouse-may-force-an-order-to-picked-without-scanning)) |
| the row after a move | updates in place, the list stays where it was |
| the ⋯ menu | stays as today (find the parcel, print, open, its moves) — ⚠ my reading: B adds the popup, it takes nothing away |

⛔ Not built — backlog #182, in the same Storybook prototype as the station and its accept.

🔄 *(2026-11-30)* **Words** — the status reads **Dikemas** ([the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas)): *Diambil* here becomes *Dikemas* (*Paksa Dikemas*, *Set Dikemas*, *Kemas dengan scan*, *N dikemas sesi ini*).

🔄 *(2026-11-30)* **Prototype built** (backlog #182, with the pick station, Storybook only — [design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)): `Pages/Warehouse/PickQueuePage/StatusPopupPrototype` — a writer's Status badge (desktop row and phone block) opens the popup: the ⋯ menu's moves (`STEP_MOVES`), a move back asking its note inside, and for a Dikonfirmasi order *Kemas dengan scan* (the station with that order in it) and *Paksa Dikemas* (the station's confirm); a monitor's badge stays plain, the ⋯ menu is unchanged. The badge rides `RowStatusPopup`, which is the plain badge in the app. It waits on the owner's design accept; the ⛔ line above stands.

🔄 *(2026-12-01)* **The prototype is accepted** — [the-pick-station-prototype-is-accepted](#the-pick-station-prototype-is-accepted).

✅ Built 2026-12-01 (backlog #182, live): a writer's Status badge on the desktop row and the phone block (`pick-queue-status-<id>`) opens the popup (`pages/pick-queue/components/RowStatusPopup.tsx`) — the order's moves from `STEP_MOVES`, a move back with its required note inside, and for a Dikonfirmasi order *Kemas dengan scan* (the station with that order inside) and *Paksa Dikemas* (one confirm, the move sent `forced`); after a move the list re-reads, as the ⋯ menu's moves. A monitor's badge and an order with no move left stay the plain badge; the ⋯ menu is unchanged.

---

## the-picked-step-reads-dikemas

> Owner (Heri), in `revamp_dev`'s Telegram chat (2026-11-30): *"Is we have packed ?"* — told packing has no status ([picked-and-shipping-are-order-statuses](../../business/order/context_decision.md#picked-and-shipping-are-order-statuses)) — then *"Is packed more suitable than picked ?"*. Asked: A (recommended when the one who scans packs right away) rename *Sudah diambil* to **Dikemas** everywhere, the status unchanged inside; B keep *Sudah diambil*; C two steps, *Diambil* then *Dikemas*. Answer: *"Because after scan, it's packed directly"* — **A**.

**The verdict.** The `picked` status is **named Dikemas** (en **Packed**) on every screen: after the item scan the crew packs the parcel at once, so an order in that status is a packed parcel waiting for the courier. Only the words change.

| | |
| --- | --- |
| the status inside | unchanged — `ORDER_STATUS_PICKED`, `processed → picked`, `picked → shipping`; no proto, migration or server change |
| renamed | every place the status is shown: the warehouse list's tab and badges, *Ubah Langkah*, the row menu and popup, the pick page, the seller's step filter and order badges (they read the same step labels), counts and exports' status text, the order's history line |
| the pick station | its words follow: *✓ <ref> dikemas — semua barang cocok*, **N dikemas sesi ini**, *Set Dikemas*, **Paksa Dikemas** (*dipaksa, tanpa scan* unchanged), and the row popup's *Kemas dengan scan* — ⚠ my reading: the button keeps the accepted name *Ambil Pesanan* (asked with the prototype) |
| packing | is no longer a step after the status — it happens with it, at the table |
| tests | the e2e tester updates the texts its specs read; acceptance rows speak of the status by its new name from now on |

It amends [picked-is-a-warehouse-step](../../business/order/context_decision.md#picked-is-a-warehouse-step) (*"Picked … not yet packed"*: in this warehouse the scan and the packing are one moment) and the words of [the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted) and [a-row-status-popup-offers-picked-two-ways](#a-row-status-popup-offers-picked-two-ways).

⛔ Not built — backlog #183 (words only).

🔄 *(2026-11-30)* **The status inside is renamed too** — owner *"B"*, *"We don't go production, so it's safe"*: [the-picked-status-is-renamed-packed-inside-too](../../business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too). The *status inside — unchanged* row above no longer holds; the words stand.

✅ Built 2026-12-01 (backlog #183, with [the-picked-status-is-renamed-packed-inside-too](../../business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too)). The status reads **Dikemas** / **Packed** on the warehouse list's tab and badges, *Ubah Langkah*, the row menu, the order page's stepper and history line (*Dikemas*), the seller's step filter, badges and date pill, and the Order status moves count; the pick page's button is **Tandai Dikemas** / **Mark Packed** (its help line and toast *Ditandai dikemas* / *Marked packed* follow); a not-yet-packed order reads **Belum dikemas** / **Not packed yet** (the handover's wrong step, the bar's skip toast). The pick station prototype's own words already said Dikemas; it now moves to `packed`. The custom shipment's pick page shares the item scan and keeps its own *Tandai Sudah Diambil* (its `picked` is not the order's).

🔄 *(2026-12-02)* The `packed` status reads **Selesai dikemas** now, and *Dikemas* names the step before it (`processed`) — owner *"selesai dikemas is packed"*: [the-steps-read-dikemas-then-selesai-dikemas](#the-steps-read-dikemas-then-selesai-dikemas).

---

## the-pick-station-prototype-is-accepted

> Owner (Heri), in `revamp_dev`'s Telegram chat (2026-12-01), shown the Storybook prototype of #182 (`D:/hermes/profiles/revamp_dev/accepts/182/`, 21 pictures, `frontend/src/pages/pick-queue/pickStationPrototype.tsx`) and asked its points one at a time: one table (*"A"*), the forced mark stored (*"A"*), the button *Kemas Pesanan* (*"A"*), then the whole prototype with the smaller points as recommended — A (recommended) accept, live after #183; B accept but change a point; C more pictures first. Answer: *"A"*.

**The verdict.** The pick station and the row's status popup are accepted as the prototype draws them ([the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted), [a-row-status-popup-offers-picked-two-ways](#a-row-status-popup-offers-picked-two-ways)), words per [the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas), with:

| | |
| --- | --- |
| the button | **Kemas Pesanan** (en *Pack Orders*) — the header, the phone's pinned icon, the station's title |
| the order inside | ONE table *Produk · Jml · Rak · Dipindai* (the item scan takes the racks); *Set Dikemas* in the footer beside *Paksa Dikemas* and *Lewati*; the pick page unchanged |
| the forced mark | stored: a `forced` flag on `OrderStatusChange`, only a warehouse writer's `processed → packed`, kept on that move's timeline row; the history reads *dikemas · dipaksa, tanpa scan · oleh <who>*; the station, the row popup and *Ubah Langkah* send it |
| *N dikemas sesi ini* | counts until the browser tab closes (kept through a reload) |
| an order open in the station | the label field locked; *Lewati* frees it |
| a label on several live orders | each listed with *Buka*, none opened |
| an order not Dikonfirmasi | its status and *Buka*, nothing to scan |
| a missing good | the pick page, through *Buka* |
| an order with no move left | its Status badge stays plain — no popup |
| after a popup move | the row re-reads like the ⋯ menu's moves: it leaves its step tab, *Semua* shows its new badge |
| a monitoring team | keeps *Pindai Label* (read only); its badge stays plain |
| the forced confirm | the shared confirm dialog's colour |

Live build: the prototype seam becomes the live list (no provider), `RackLine` moves to `features/picking` (two pages use it), the server takes the forced flag + its migration, the e2e tester gets the prototype's test ids.

⛔ Not built live — backlog #182, after #183 (the status rename) is built.

✅ Built 2026-12-01 (backlog #182, live). The prototype's seam is gone: `/warehouse-orders` draws the station and the popup itself (`pages/pick-queue/components/PickStation.tsx`, `RowStatusPopup.tsx`, `ForceConfirm.tsx`). **Kemas Pesanan** / *Pack Orders* is a writer's header door and the phone's pinned icon (`warehouse-orders-pick-station`), the station's title too; a monitor keeps *Pindai Label*. ONE table *Produk · Jml · Rak · Dipindai* — the item scan's new `racks` slot (`features/picking/ItemScan.tsx`, the pick page and the custom shipment's pick page unchanged), `RackLine` moved to `features/picking`; *Tandai Dikemas* in the footer beside *Paksa Dikemas* and *Lewati* (`pick-station-set`). The forced mark is stored: `OrderStatusChange.forced`, selling `00058` (`order_timeline_logs.forced`), sent by the station, the row popup and *Ubah Langkah* (`pick-queue-bulk-force`), read back on the order's history. *N dikemas sesi ini* and *Baru saja dikemas* are the browser tab's sessionStorage (`pages/pick-queue/pickSession.ts`, kept through a reload). Stories `Pages/Warehouse/PickQueuePage/PickStation`, `…/StatusPopup`, `…/BulkForce` keep the prototype's test ids.

---

## the-warehouse-order-pages-share-one-folder

> Owner, in chat (2026-11-30) — asked which warehouse order pages were missing, the agent recommended gathering the
> scattered stories into one folder; *"yaps, selain return …"*, then, seeing only the new order page moved:
> *"cuma detail aja? halaman lainnya mana? aku mau semua order warehouse atau warehouse order, lalu di dalamnya ada
> detail dan halaman-halaman lain"*.

**Why.** The warehouse's order screens sat in three Storybook folders under four names — the list in
`Pages/Warehouse/PickQueuePage`, the pick page in `Pages/Order/PickOrderPage` beside the SELLER's screens, the print and
bulk pick pages in `Pages/Warehouse` with the returns' — so the folder did not say which screens make up the warehouse's
order work, and the pick page read as a seller's screen.

```mermaid
flowchart TB
  F["Pages / Warehouse Order"] --> L["List — /warehouse-orders"]
  F --> D["Detail — /warehouse-orders/:id/detail"]
  F --> P["Print Labels — /warehouse-orders/print"]
  F --> B["Bulk Pick — /warehouse-orders/bulk-pick"]
  F --> K["Pick — /warehouse-orders/:id"]
  W["Pages / Warehouse"] --> R1["OrderReturnAccept"]
  W --> R2["ReturnsPage"]
```

| | |
| --- | --- |
| the folder | `Pages/Warehouse Order` — the owner's words |
| inside it | **List** (`pages/pick-queue`), **Detail** (`pages/warehouse-order-detail`), **Print Labels** (`pages/print-receipts`), **Bulk Pick** (`pages/bulk-pick`), **Pick** (`pages/pick-order`) — each page's own sub-folders under it (*List/Tags*, *Detail/Header*, …) |
| the order | the crew's: the list, one order's page, then print, pick for many, pick one — `storySort` in `.storybook/preview.tsx`; the folder leads *Pages* |
| not in it | the returns' screens (*"selain return"*) — `Pages/Warehouse/OrderReturnAccept`, `Pages/Warehouse/ReturnsPage`. The OLD warehouse list (`Pages/Order/WarehouseOrderListPage`) is retired, not moved ([the-old-warehouse-list-is-retired](#the-old-warehouse-list-is-retired)) |
| the List's stories | in folders by the part of the screen, like Detail's ([the-list-stories-are-in-folders-by-part](#the-list-stories-are-in-folders-by-part)) |
| unchanged | the code's folders and routes; only the stories' `title`s moved. Older entries in this file and in the development state name the old titles as they were then |

---

## the-old-warehouse-list-is-retired

> Owner, in chat (2026-11-30): *"ya, pensiunkan yang lama"* — to the agent's recommendation: send a warehouse team on
> `/orders` to `/warehouse-orders`, and delete the old list and its stories.

**Why.** [the-two-ends-are-two-screens](#the-two-ends-are-two-screens) kept the warehouse's old list at `/orders` until
its own was designed. Its own went live on 2026-11-09 ([the-warehouse-order-list-is-accepted](#the-warehouse-order-list-is-accepted));
the warehouse's menu leads there, and the old one was reachable only by typing `/orders` — a second list nobody
maintained, opening the old tabbed detail.

```mermaid
flowchart LR
  O["/orders"] --> T{"team type"}
  T -->|"WAREHOUSE"| W["/warehouse-orders — replace, no history entry"]
  T -->|"SELLING, ROOT, ADMIN"| S["SellerOrders — unchanged"]
```

| | |
| --- | --- |
| `/orders` for a warehouse | a `<Navigate replace>` to `/warehouse-orders` (`pages/orders/index.tsx`) — a component, not a loader redirect, because which list is the team's type, read from the team context |
| deleted | `pages/orders/WarehouseOrders.tsx`, its story `Pages/Order/WarehouseOrderListPage`, and `components/OrderStatRow.tsx` (it had no other reader) |
| pinned | `AWarehouseOnOrdersLandsOnItsList` (`Pages/Order/SellerOrderListPage`) |
| NOT retired | the old tabbed warehouse detail at `/orders/:orderId` (`pages/order-detail/WarehouseOrderDetail.tsx`) — acceptance e2e specs read its timeline; it goes when the owner retires it, with those specs ([the-warehouse-order-has-its-own-page](warehouse_order_detail_decision.md#the-warehouse-order-has-its-own-page)) |
| e2e | none reads the old list as a warehouse — every `/orders` visit in `frontend/e2e` runs as a seller or Root |

---

## the-list-stories-are-in-folders-by-part

> Owner, in chat (2026-11-30): *"lalu pecah story list"* — to the agent's note that the list's 40-odd stories, its dialogs
> among them, sat in one file.

**The verdict.** `Pages/Warehouse Order/List` follows
[stories-are-grouped-by-the-part-of-the-screen](context_decision.md#stories-are-grouped-by-the-part-of-the-screen):
`index.stories.tsx` holds Default and Mobile; `stories/<Part>.stories.tsx` one part each, every dialog its own;
`stories/kit.tsx` what they share. The parts and their stories are listed in `index.stories.tsx`'s head.

---

## the-packed-step-is-shown-ahead-of-its-status

> Owner, in chat (2026-12-01) — recalling the old steps *"menunggu diproses ke diambil ke siap dikemas ke selesai dikemas
> ke diserahkan ke kurir"*, then: *"perlu 1 status untuk dikemas, kasih saja sebagai warning — selesai dikemas"*.

**Why.** Since 2026-10-21 the warehouse's steps are statuses, and *Dikemas* went with the status that held it
([the-warehouse-tabs-are-the-processed-steps](#the-warehouse-tabs-are-the-processed-steps)'s 🔄): a parcel picked and a
parcel boxed and labelled, waiting for the courier, are both *Sudah diambil*. The crew needs the second one told apart.
No status holds it, so the screen shows the step AHEAD of it, said with a ⚠ — as *Sudah diserahkan* was shown, switched
off, before `shipping` existed.

```mermaid
flowchart LR
  A["Perlu konfirmasi"] --> B["Dikonfirmasi"] --> C["Sudah diambil"]
  C -.->|"⚠ no status"| P["Selesai dikemas — off"]
  P -.-> D["Sudah diserahkan"]
  C -->|"today: the handover scan"| D
```

| | |
| --- | --- |
| where | the warehouse list's tab row, between **Sudah diambil** and **Sudah diserahkan** — *Selesai dikemas* / *Packed* |
| how | switched off (`disabled`), no count, the ⚠ **1** beside its name; a click moves nothing and it is no value of the `step` URL state |
| the strip | the list's one pending row (`pages/pick-queue/pending.ts`, kind `missing`): a packed parcel is still counted under Sudah diambil, and nothing moves an order into this step |
| ⚠ against a business decision | `conflict: true` ([a-conflict-with-a-business-decision-is-said-in-its-mark](context_decision.md#a-conflict-with-a-business-decision-is-said-in-its-mark)): the business status diagram ([order/context.md](../../business/order/context.md), [the-status-move-is-the-only-journey](../../business/order/context_decision.md#the-status-move-is-the-only-journey)) has eleven statuses and no packed one — packing happens ([inventory/order.md](../../business/inventory/order.md)'s *Packing Process*), but the order goes from `picked` straight to `shipping`. The tab says so in its mark; the status itself waits on the business record |
| unchanged | every real tab, its count and the URL; the handover scan still takes Sudah diambil parcels; no row, badge, menu item or page action names the step yet |
| pinned | `Pages/Warehouse Order/List/Tabs` *Packed ahead of its status*; *Only the packed step is marked* (Rows); the Retur story's tab order |

**What it does NOT settle:** whether the step gets its move on screen too — a *Tandai Selesai Dikemas* on the pick page
and the row menu, the handover scan taking only packed parcels — each would be one more ⚠ until the status exists.

🔄 *(2026-12-02)* **Ended:** *Selesai dikemas* is the real `packed` status, the tab after Dikemas; the switched-off tab and its ⚠ go — owner *"selesai dikemas is packed"*: [the-steps-read-dikemas-then-selesai-dikemas](#the-steps-read-dikemas-then-selesai-dikemas).

---

## the-steps-read-dikemas-then-selesai-dikemas

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-02), asked after the merge of hfrada's push put his switched-off
> *Selesai dikemas* tab beside our real *Dikemas* (A: Dikemas is that step, drop the off tab · B: Selesai dikemas is a later
> step, a new status): *"Dikemas is step after confirming order"* — *"and selesai dikemas is packed"*.

**The verdict.** The warehouse's steps read, in order:

| status | step (id) | step (en) | was |
| --- | --- | --- | --- |
| `pending` | Perlu konfirmasi | To Confirm | unchanged |
| `processed` | **Dikemas** | **Packing** ⚠ | Dikonfirmasi / Confirmed |
| `packed` | **Selesai dikemas** | **Packed** | Dikemas / Packed |
| `shipping` | Sudah diserahkan | Handed over | unchanged |

- Confirming an order puts it in **Dikemas** — the crew picks and packs it; the pick page's move puts it in **Selesai
  dikemas**, a packed parcel waiting for the courier.
- The switched-off *Selesai dikemas* tab ([the-packed-step-is-shown-ahead-of-its-status](#the-packed-step-is-shown-ahead-of-its-status))
  goes with its ⚠ and its pending entry: its step is the real `packed` status now, the tab after Dikemas.
- No status, proto, migration or server change — words only.
- ⚠ my readings: the en word for `processed` is *Packing*; the step words follow everywhere the STEP is named (the
  warehouse list's tabs and row badges, *Ubah Langkah*, the row menu and popup, the pick page and pick station, the
  warehouse order page, the seller's step filter, counts and exports' step text, the order's history line); a move button
  names the step it moves to (*Tandai N Pesanan Selesai Dikemas*, *Set Selesai Dikemas*, *Paksa Selesai Dikemas*); the
  seller's own order-status names (*Diproses* for `processed`) stay unless they read the step words.

It amends [the-confirmed-step-reads-dikonfirmasi](#the-confirmed-step-reads-dikonfirmasi) and
[the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas), and ends
[the-packed-step-is-shown-ahead-of-its-status](#the-packed-step-is-shown-ahead-of-its-status)'s switched-off tab.

⛔ Not built — backlog #239 (words only).

✅ Built 2026-12-02 (backlog #239, words only). `processed` reads **Dikemas** / **Packing** and `packed` **Selesai dikemas** / **Packed** on the warehouse list's tabs and row badges, *Ubah Langkah* and the row menu and popup (*Pindah ke Dikemas*, *Paksa Selesai Dikemas*), the pick page (*Tandai N Pesanan Selesai Dikemas*, its help line and toast), the pick station (*Tandai Selesai Dikemas*, *Paksa Selesai Dikemas*, *<ref> selesai dikemas*, *N selesai dikemas sesi ini*, *Baru saja selesai dikemas*), the handover's *Belum selesai dikemas*, the bulk pick list, Cetak Resi's move (*pindah ke Dikemas*), the seller's step filter, badges, stepper and date pill (`orders.stage.packed`), the history line (*Selesai dikemas*) and the Order status moves count (*Dikemas* / *Selesai dikemas*). The switched-off tab (`pick-tab-packedDone`), its ⚠, `pages/pick-queue/pending.ts` and the `warehouseOrders.tab.packed` / `warehouseOrders.pending.packed` keys are gone — the list carries no ⚠. Kept: the seller's own *Diproses* (`orders.stage.processed`) and the acts *Konfirmasi*, *Pesanan dikonfirmasi*, *Kemas Pesanan*, *Kemas dengan scan*. Pinned: `Pages/Warehouse Order/List/Tabs` *Dikemas, then Selesai dikemas*, *No mark is left* (Rows), the Retur story's tab order.
