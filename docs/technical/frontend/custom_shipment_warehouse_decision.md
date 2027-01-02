# Decisions — the warehouse's custom shipments

The owner's decisions about **the warehouse's custom shipment screens** — the list `/inventories/custom-shipments`
(`pages/custom-shipment-warehouse`), its pick list (`pages/custom-shipment-pick`), a parcel's page
(`pages/custom-shipment-warehouse-detail`) and an incoming parcel's accept page (`pages/custom-shipment-accept`).
**Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). What a custom shipment is, who pays its
courier and its statuses are the business record,
[custom_shipments/context_decision.md](../../business/custom_shipments/context_decision.md).

| decision | what it settles |
| --- | --- |
| [the-warehouses-parcels-follow-the-restock-screens](#the-warehouses-parcels-follow-the-restock-screens) | four screens, each in the shape of the warehouse's restock / transfer screen of the same job |
| [the-open-parcels-are-counted-and-marked](#the-open-parcels-are-counted-and-marked) | three cards — to process, waiting to be picked, waiting to be handed over — counted a call each, and marked — 🔄 2026-12-26: they read *Paket untuk diproses*, *Diminta* ("Paket menunggu untuk diambil") and *Diambil* ("Paket menunggu untuk diserahkan"); on a phone the first stands tall ([an-odd-strip-stands-its-lead-tall](context_decision.md#an-odd-strip-stands-its-lead-tall)) |
| [the-parcel-list-filters-by-team-kind-and-tag](#the-parcel-list-filters-by-team-kind-and-tag) | the restock list's strip; the team filter narrows nothing yet, and says so |
| [kind-status-and-freight-are-their-own-columns](#kind-status-and-freight-are-their-own-columns) | the column order; each of the three its own cell — 🔄 2026-12-24: the order is [the-warehouses-parcel-columns](#the-warehouses-parcel-columns) |
| [freight-is-the-amount-over-who-pays](#freight-is-the-amount-over-who-pays) | the amount, *Rp -* when there is none, over a grey badge naming the payer |
| [a-reship-reads-retur-supplier](#a-reship-reads-retur-supplier) | the reship kind's word |
| [a-parcels-step-is-ambil-then-serahkan](#a-parcels-step-is-ambil-then-serahkan) | the row's one step, in the main tone |
| [several-parcels-are-picked-in-one-walk](#several-parcels-are-picked-in-one-walk) | Ambil opens the orders' pick list for one parcel or the ticked ones |
| [serahkan-names-the-parcel-and-who-pays](#serahkan-names-the-parcel-and-who-pays) | the handover dialog: the identity card, a who-pays alert before the form, the cost optional ⚠ |
| [the-parcels-phone-card](#the-parcels-phone-card) | the phone's card: no products, no recipient; the shipment's identity, team and maker, date and payer — 🔄 2026-12-24: the recipient shows while the search found the parcel by it |
| [an-incoming-parcel-is-counted-in-on-its-own-page](#an-incoming-parcel-is-counted-in-on-its-own-page) | Terima of an incoming parcel is the restock's accept body on a page; three parts are not kept yet |
| [the-warehouses-table-has-no-recipient](#the-warehouses-table-has-no-recipient) | the warehouse's table drops *Penerima*, and fits 1440 beside the open sidebar — 🔄 2026-12-24 REVERSED: *Penerima* is back, before the goods — [the-warehouses-parcel-columns](#the-warehouses-parcel-columns) |
| [the-handover-cost-is-optional-on-screen](#the-handover-cost-is-optional-on-screen) | the cost reads optional; an empty one is sent as 0 |
| [the-warehouses-parcel-page-is-in-sections](#the-warehouses-parcel-page-is-in-sections) | the parcel's page is the restock's and the transfer's: Barang, Paket, Info, Tag, Catatan, Riwayat, each its own section; four tabs on a phone |
| [goods-missing-is-a-dated-line-and-a-count-on-the-row](#goods-missing-is-a-dated-line-and-a-count-on-the-row) | the warehouse's notice is one line with its date, the count a badge on the product; the dialog asks for numbers only |
| [the-warehouses-parcel-columns](#the-warehouses-parcel-columns) | the table's order: who asked, the courier, the recipient, the goods, then the freight and the badges; the recipient is back — 🔄 2027-01-02: on a phone the statuses are pills on many rows, [a-phones-statuses-are-pills-on-many-rows](context_decision.md#a-phones-statuses-are-pills-on-many-rows) |

---

## the-warehouses-parcels-follow-the-restock-screens

> Owner, 2026-12-19 — as understood: start the warehouse's custom shipment screens — list, pick, detail, accept — in the
> model of its restock screens, stories in the directory model.

```mermaid
flowchart LR
  L["the list"] -->|"Ambil, one or the ticked"| P["the pick list"]
  L -->|"a row"| D["the parcel's page"]
  D -->|"Ambil"| P
  P -->|"marked picked"| L
  L -->|"Serahkan"| H["the handover dialog"]
  D -->|"Serahkan"| H
  I["an incoming parcel, at the door"] -->|"Terima"| A["the accept page"]
```

| screen | route | its model |
| --- | --- | --- |
| list | `/inventories/custom-shipments` | the warehouse's restock list |
| pick list | `/inventories/custom-shipments/pick?ids=` | the orders' pick list (`PickListView`), as the transfers' |
| parcel's page | `/inventories/custom-shipments/:id` | the warehouse's transfer page — title row, badges under it, lines, trail |
| accept page | `/inventories/custom-shipments/in/:id/accept` | the restock's accept body (`ReceiveBoxView`) |

| | |
| --- | --- |
| the selling team's screens | untouched — `pages/custom-shipments` is theirs alone now |
| the page's test id | `custom-shipment-warehouse-page`, so it is never taken for the selling team's page |
| stories | `index.stories.tsx` (Default, Mobile) + `stories/<Part>.stories.tsx` + `stories/kit.tsx` on each of the four |

## the-open-parcels-are-counted-and-marked

> Owner, 2026-12-19 — as understood: the statuses not final yet get a summary, plus one total of parcels to process; and
> since nothing reads them in one call, the figures are unimplemented.

```
 [Paket untuk diproses 5 ⚠2]  [Menunggu diambil 3]  [Menunggu diserahkan 2]
```

| | |
| --- | --- |
| the cards | to process = the two below, summed · waiting to be picked (Diminta) · waiting to be handed over (Diambil) |
| read | one list call per status asking for one row, its total taken — marked `interim` (`stats`) until a read gives them at once |
| the rule | [a-list-counts-the-statuses-still-open](context_decision.md#a-list-counts-the-statuses-still-open) |
| pinned by | *…/Custom Shipments/List/Summary* |

## the-parcel-list-filters-by-team-kind-and-tag

> Owner, 2026-12-19 — as understood: the filters are about the same as the warehouse's restock list; a team filter is
> needed here; it is unimplemented.

```
 [⌕ Cari …                 ] [👥 Dari semua tim ⌄ ⚠1] [◇ Semua jenis ⌄] [🏷 Tag ⌄] [↺ Reset]
```

| | |
| --- | --- |
| search | fills the room the strip leaves; Reset a button from the start ([a-list-search-fills-the-strip-and-reset-ends-it](context_decision.md#a-list-search-fills-the-strip-and-reset-ends-it)) |
| team | `TeamSelect`, kept in the address (`from`). The list read takes no team, so the pick narrows nothing — marked `dropped` (`teamFilter`) |
| kind | `ChoiceFilter`, its choices the kind badges ([a-kind-filter-is-drawn-as-its-badge](context_decision.md#a-kind-filter-is-drawn-as-its-badge)). Its picked text once ran under the chevron; the trigger now starts at the left and the text takes the room between icon and chevron |
| tag | `CustomShipmentTagFilter` |
| icons | each of the three ([a-strip-filter-carries-its-icon](context_decision.md#a-strip-filter-carries-its-icon)) |
| pinned by | *…/Custom Shipments/List/Filters* |

## kind-status-and-freight-are-their-own-columns

> Owner, 2026-12-19 — as understood, over three passes: status is a field of its own beside the courier; the kind too,
> before the status; freight too.

```
 ☐ │ #   │ Dari │ Penerima │ Produk │ Kurir │ Jenis │ Status │ Ongkir │ Tag │ Dibuat │ Aksi
```

| column | holds | rule |
| --- | --- | --- |
| # | the number, no heading | [the-id-column-has-no-heading](context_decision.md#the-id-column-has-no-heading) |
| Dari | team, *oleh* its maker; opens their cards | [a-from-cell-opens-the-team-and-the-person](context_decision.md#a-from-cell-opens-the-team-and-the-person) |
| Produk | count and first SKU; opens the dialog, headed by the parcel's identity | [a-list-product-cell-is-the-restock-lists](context_decision.md#a-list-product-cell-is-the-restock-lists), [a-product-dialog-names-its-record](context_decision.md#a-product-dialog-names-its-record) |
| Jenis · Status | one badge each | one context per column |
| Ongkir | | [freight-is-the-amount-over-who-pays](#freight-is-the-amount-over-who-pays) |
| Tag | narrow chips (the first and *+N*); opens Ubah Tag | [a-tag-cell-offers-a-plus-and-opens-its-editor](context_decision.md#a-tag-cell-offers-a-plus-and-opens-its-editor) |
| Aksi | the step, then ⋯ | [a-parcels-step-is-ambil-then-serahkan](#a-parcels-step-is-ambil-then-serahkan) |

Pinned by *…/Custom Shipments/List/Columns*.

🔄 **2026-12-24** — each still its own cell; the order they stand in, and *Dari*, are
[the-warehouses-parcel-columns](#the-warehouses-parcel-columns).

## freight-is-the-amount-over-who-pays

> Owner, 2026-12-19 — as understood, the last of three wordings: the payer badge below, the freight's amount above it;
> with no freight, *Rp -*.

```
 Rp 12.000            Rp -
 [Dibayar gudang]     [Dibayar tim]
```

| | |
| --- | --- |
| line one | the freight the warehouse reads for the parcel; none (not typed yet, or zero) reads *Rp -* |
| line two | a grey badge, *Dibayar gudang* or *Dibayar tim* — who pays, fixed when the parcel was made |
| 🔄 2026-12-23 | a third way, *Tanpa ongkir*, stands alone with no amount over it ([a-parcel-is-sent-without-freight-by-default](custom_shipment_selling_decision.md#a-parcel-is-sent-without-freight-by-default)) |
| 🔄 replaced the same day | a badge under the status; then an amount outside the badge with two "no freight" badges by status. Neither is kept |
| on a phone | the payer badge alone, at the card's foot ([the-parcels-phone-card](#the-parcels-phone-card)) |
| pinned by | *…/Custom Shipments/List*: `Default`; *…/List/Columns* |

## a-reship-reads-retur-supplier

> Owner, 2026-12-19 — as understood: the *Kirim Balik ke Supplier* kind is called *Retur Supplier*.

| | |
| --- | --- |
| the word | `customShipment.kind.reship` — *Retur Supplier* / *Supplier Return*, on every screen that draws the kind, the selling team's too |
| ⚠ left | the restock accept page's return hint still says *Kirim balik ke supplier* in a sentence — not asked about |

## a-parcels-step-is-ambil-then-serahkan

> Owner, 2026-12-19 — as understood: the main action is in the main tone; *Serah Kurir* reads *Serahkan*.

```mermaid
stateDiagram-v2
  [*] --> Diminta
  Diminta --> Diambil: Ambil, on the pick list
  Diambil --> Diserahkan: Serahkan, the dialog
  Diserahkan --> [*]
```

| | |
| --- | --- |
| the button | `RowStepButton prominent` — solid, the main tone; *Ambil* while Diminta, *Serahkan* while Diambil, none after |
| the ⋯ | after it: what the button does not do (Ubah Tag, the rest) |
| pinned by | *…/Custom Shipments/List/Steps* |

## several-parcels-are-picked-in-one-walk

> Owner, 2026-12-19 — as understood: the pick screen is the orders' pick list, for one parcel or several.

| | |
| --- | --- |
| from | a row's *Ambil*, the parcel page's *Ambil*, or the bulk card over ticked Diminta rows — all open `/pick?ids=…` |
| the page | `PickListView`: the lines summed per product, each parcel a row to scan or tick, one button marking the ticked ones picked |
| read and write | a call per parcel until a read takes several — as [several-transfers-are-picked-in-one-walk](warehouse_transfer_decision.md#several-transfers-are-picked-in-one-walk) |
| goods missing | reported from the pick list's row, as before |
| pinned by | *…/Custom Shipments/Pick/Parcels*, `States`, `Former codes`; *…/List/Bulk* |

## serahkan-names-the-parcel-and-who-pays

> Owner, 2026-12-19 — as understood: the dialog shows the parcel's identity in place of the courier field, its title
> without "to the courier"; an alert before the form, as Tandai Tiba's, says who pays; and since freight may be 0, the
> cost is optional.

```
 ┌ Serahkan #808 ───────────────────────── × ┐
 │ ┌ [▣] #808 [Sampel]          [Diambil] ┐ │
 │ └     [JNE] Belum ada resi             ┘ │
 │ ┌ ⓘ Ongkir belum dibayar ──────────────┐ │   team pays → "Ongkir sudah dibayar oleh tim",
 │ │ Ongkir yang dibayar gudang akan      │ │   and no cost field
 │ │ ditagihkan ke tim.                   │ │
 │ └──────────────────────────────────────┘ │
 │ Resi (opsional)        [              ]  │
 │ Ongkir (opsional) ⚠1   [Rp            ]  │
 │                      [Batal] [Serahkan]  │
 └──────────────────────────────────────────┘
```

| | |
| --- | --- |
| identity | `CustomShipmentIdentityCard` — number, kind, status, courier and resi; no courier field |
| the alert | grey, before the form. Team pays: the freight is paid by the team, type the resi. Warehouse pays: not paid yet, what the warehouse pays is charged to the team |
| the cost | shown only when the warehouse pays; optional — left empty it is sent as 0 |
| pinned by | *…/Custom Shipments/Detail/Handover* |

**Conflict with a business decision** (recorded here, not in `docs/business`):
[the-courier-is-paid-by-the-team-or-by-the-warehouse](../../business/custom_shipments/context_decision.md#the-courier-is-paid-by-the-team-or-by-the-warehouse)
has the warehouse type the real cost at handover — 0 allowed, an empty field refused. The field is optional now; the mark
on it says so (`handoverCost`, `conflict: true`).

🔄 2026-12-24 — as understood: Serahkan was the one act of the parcel still in the old frame. It says what it does to the
status, *Status berubah [Diambil] → [Diserahkan]*, under the alert
([an-act-names-its-record-and-its-status-move](context_decision.md#an-act-names-its-record-and-its-status-move)), and on a phone
it is a drawer ([a-phones-dialog-is-a-drawer](context_decision.md#a-phones-dialog-is-a-drawer)). Pinned by *Handover*:
`The dialog`, `Phone · in a drawer`.

## the-parcels-phone-card

> Owner, 2026-12-19 — as understood, over two passes: no products and no recipient; an identity like the restock's, using
> the shipment; team and maker left and right above; date and payer badge at the foot; the tags above the date only while
> a tag filter is on; without a resi say so, and show products and pieces as badges, no money.

```
 ┌──────────────────────────────────────────┐
 │ #801 [Diminta] [Sampel]                ⋯ │
 │ 👥 Toko Melati            👤 Eko Prasetyo │
 │ [JNE] JNE                [1 produk][3 pcs]│
 │       Belum ada resi                     │
 │ [Sampel VIP] [+2]      ← only with a tag filter on
 │ 19 Des 09:12             [Dibayar gudang]│
 └──────────────────────────────────────────┘
```

| | |
| --- | --- |
| no resi | *Belum ada resi* while the parcel can still get one; *Tanpa resi* once it is handed over or cancelled |
| counts | grey badges, products and pieces — as the restock's card; no money on the card |
| a tap | opens the parcel; the ⋯ a bottom sheet |
| pinned by | *…/Custom Shipments/List/Phone* |

🔄 *(2026-12-21)* **A tap picks the card and a hold opens the parcel** ([a-phones-selectable-card-is-tapped-to-pick-and-held-to-open](context_decision.md#a-phones-selectable-card-is-tapped-to-pick-and-held-to-open)).

🔄 **2026-12-24** — while the search found the parcel by its recipient, the card says the recipient, marked
([a-search-marks-what-it-found](context_decision.md#a-search-marks-what-it-found)); at any other time it does not.

## an-incoming-parcel-is-counted-in-on-its-own-page

> Owner, 2026-12-19 — as understood: start the warehouse's accept screen for a custom shipment.

| | |
| --- | --- |
| what | Terima on an incoming parcel at the door opens a page, not the dialog it had: the restock's accept body — count each line, good / broken / short, put the good ones away |
| the dialog | removed (`ReceiveDialog`); the inbound list and the restock list's incoming tab both open the page |
| not kept yet | the racks picked, the notes, the photos — typed and thrown away by today's write, each marked `dropped` (`racks`, `notes`, `photos`) |
| not at the door | the page says the parcel cannot be counted in yet, and offers nothing |
| ⚠ mine | the page still borrows the restock's and transfer's words for its headings |
| pinned by | *…/Custom Shipments/Accept*; *Pages/Selling/Inventories/Custom Shipments/Detail/Reshipping*; the warehouse restock list's *Reshipping* stories |

## the-warehouses-table-has-no-recipient

> Owner, 2026-12-19 — as understood: in the warehouse's context the recipient column may go.

```
 ☐ │ #   │ Dari │ Produk │ Kurir │ Jenis │ Status │ Ongkir │ Tag │ Dibuat │ Aksi
```

| | |
| --- | --- |
| why | with twelve columns the table needed about 1169px in a 1141px box at 1440 beside the open sidebar, and scrolled sideways in it; the recipient (82px) is what the warehouse reads least on the list |
| before it | the tag chips drawn narrow (the first and *+N*) and *Dari* capped at 11rem — 70px, not enough |
| where the recipient is | the parcel's page, and the selling team's own list, unchanged |
| this replaces | the column order in [kind-status-and-freight-are-their-own-columns](#kind-status-and-freight-are-their-own-columns), which still shows *Penerima* |
| pinned by | *…/Custom Shipments/List/Columns*: `Their order`; *Pages/Selling/Inventories/Custom Shipments/List/Tags*: the 1440 story — the table within its box |

🔄 **2026-12-24 — reversed**: the recipient is a column again, and the table slides in its own box at 1440 beside the open
sidebar, as the selling team's does ([the-warehouses-parcel-columns](#the-warehouses-parcel-columns)).

## the-handover-cost-is-optional-on-screen

> Owner, 2026-12-19 — as understood, answering the conflict below: an empty cost is allowed only at the data's
> validation; on the screen the field is shown as optional.

| | |
| --- | --- |
| the screen | *Ongkir (opsional)*; left empty, 0 is sent |
| the mark | stays on the field (`handoverCost`, `conflict: true`) while the business record still words the cost as typed at handover — that record is not this file's to change |
| see | [serahkan-names-the-parcel-and-who-pays](#serahkan-names-the-parcel-and-who-pays) |

## the-warehouses-parcel-page-is-in-sections

> Owner, 2026-12-19 — as understood: make the parcel's page like the transfer's and the restock's, with the tags, the
> note, the parcel and the info each a section of its own; on a phone Info and Paket are one.

```
 DESKTOP                                                        PHONE
 Barang    ‹ Paket #801 [Diminta] [Sampel]   [Ambil] [Barang…]  ‹ Paket #801 [Diminta] [Sampel]
 Paket     ┌ Barang ───────────────────┐ ┌ Paket ──────────┐    (Barang) (Paket) (Tag) (Riwayat)
 Info      │ [Produk][Jumlah][Rak]     │ │ penerima, kurir │    [Produk] [Jumlah] [Rak]
 Tag       │ Produk · Jumlah · Ambil   │ └─────────────────┘    ┌ 🗒 Catatan dari tim ┐
 Catatan   └───────────────────────────┘ ┌ Info ───────────┐    ┌ a block per product ┐
 Riwayat   ┌ Catatan ──────────────────┐ └─────────────────┘
           ┌ Riwayat ──────────────────┐ ┌ Tag ────────────┐    [⊠] [        Ambil        ]
```

| | |
| --- | --- |
| Barang | three cards — products, units, racks to walk to — then a row per product, a pill per rack with what to take from it. A reship has no racks: its lines say what is broken |
| Paket | who receives it and where, the courier, the resi, the freight over who pays |
| Info | whose parcel it is, its kind, when it was asked for |
| Tag, Catatan, Riwayat | a section each; a parcel with no note says so |
| on a phone | four tabs: Info is in Paket, and the note is a grey alert on Barang ([a-single-note-is-a-grey-alert-over-the-lines](context_decision.md#a-single-note-is-a-grey-alert-over-the-lines)) |
| the acts on a phone | at the foot, on Barang only ([a-phone-pages-main-act-is-the-big-button-at-the-foot](context_decision.md#a-phone-pages-main-act-is-the-big-button-at-the-foot)); no tab bar ([a-phone-detail-page-has-no-tab-bar](context_decision.md#a-phone-detail-page-has-no-tab-bar)) |
| the Tag tab | the restock's: the chips in a card, *Tambah Tag* at the foot opening the restock's own drawer ([a-phone-adds-a-tag-in-a-sheet](restock_decision.md#a-phone-adds-a-tag-in-a-sheet)) |
| the history | [every-history-is-drawn-as-the-restocks](context_decision.md#every-history-is-drawn-as-the-restocks); the first step reads *Dibuat*, as a transfer's. The selling team's page shares it |
| code | `components/ParcelLines`, `components/ParcelFacts` |
| pinned by | *…/Custom Shipments/Detail/Sections*, `Lines`; *Pages/Selling/Inventories/Custom Shipments/Detail/Tags*: the warehouse's story |

## goods-missing-is-a-dated-line-and-a-count-on-the-row

> Owner, 2026-12-19 — as understood: the warning says only that goods were not found and the date it was recorded, with
> no "already checked" and no "waiting for a decision"; how many is a badge under the product's quantity. The dialog
> tells the team's choice in its alert, asks for the numbers, draws products as the transfer's dialog does, and its
> button reads *Catat*; on a phone it is a drawer whose alert is one short sentence.

```
 ┌ ⊠ Barang tidak ketemu, dicatat pada 19 Desember 2026 15:34 ┐     Jumlah
                                                                        3
                                                               [3 tidak ketemu]
 the dialog
 ⚠ Beritahu ke tim bahwa barang yang diminta tidak ditemukan, mereka akan memutuskan …
 Masukkan jumlah yang tidak ketemu.
 [img] Beras Pandan Wangi 5kg
 (▦ A-01-1 ③)                         [ − | 0 | + ]
 Catatan untuk tim  [            ]
 0 unit …                             [Batal] [Catat]
```

| | |
| --- | --- |
| the warehouse's notice | its title and the date, one line. The note and who wrote it are in Riwayat |
| the team's notice | unchanged: what is missing, the note, and what the team may do · 🔄 2026-12-23: the same one line as the warehouse's ([the-goods-not-found-are-identity-cards-in-the-trail](custom_shipment_selling_decision.md#the-goods-not-found-are-identity-cards-in-the-trail)) |
| the count | a warning badge under the product's quantity, while the note is open |
| the dialog | a product once, with its picture; a row per rack, its pill and a quantity. No "on another rack" line, no label over the quantity |
| on a phone | a drawer; the alert stops at *…tidak ditemukan* |
| the history's row | no line telling the team what to do next: it went stale once the parcel was picked or cancelled |
| pinned by | *…/Custom Shipments/Detail/GoodsMissing*; *Pages/Selling/Inventories/Custom Shipments/Detail/GoodsMissing* |

```mermaid
flowchart LR
  D["Barang Tidak Ketemu — numbers, a note"] -->|"Catat"| N["the notice: its title and date"]
  D --> B["a badge on each product's row"]
  D --> H["a step in Riwayat: lines, racks, the note"]
  N --> T["the team cancels, or waits"]
```

## the-warehouses-parcel-columns

> Owner, 2026-12-24 — as understood: the custom shipment lists in the restock list's order, the recipient before the goods;
> on the warehouse's list the recipient shows again.

```
 ☐ │ #   │ Dari        │ Kurir     │ Penerima    │ Produk         │ Ongkir           │ Jenis │ Status │ Tag │ Dibuat       │ Aksi
   │ 801 │ Toko Melati │ [JNE]     │ Rina Kusuma │ 3 produk · 5   │ Rp 12.000        │       │        │     │ 24 Des 09:12 │
   │     │ [SL-01]     │ JNE01… ⧉  │ 0812-7777-… │ SKU-… +2       │ [Dibayar gudang] │       │        │     │ oleh Eko     │
```

| | |
| --- | --- |
| Dari | [a-lists-team-is-its-name-over-its-code](context_decision.md#a-lists-team-is-its-name-over-its-code) |
| Penerima | the name over the phone; a supplier return says its supplier |
| the width | wider than 1440 beside the open sidebar: the table slides in its own box, never the page |
| this replaces | [the-warehouses-table-has-no-recipient](#the-warehouses-table-has-no-recipient) and the order in [kind-status-and-freight-are-their-own-columns](#kind-status-and-freight-are-their-own-columns) |
| the family | [the-restock-lists-columns](restock_decision.md#the-restock-lists-columns) |
| pinned by | *…/Custom Shipments/List/Columns* |
