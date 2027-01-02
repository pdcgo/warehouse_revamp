# Decisions — the warehouse's stock transfers

The owner's decisions about **the warehouse's transfer screens** — `/inventories/transfer` (Keluar · Masuk · Pindai Paket), its detail and
its pick list `/inventories/transfer/pick`, its accept page `/inventories/transfer/:id/accept` and its labels
`/inventories/transfer/labels` (`pages/warehouse-transfer-warehouse`, `-warehouse-detail`, `-pick`, `-accept`, `-labels`).
**Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). What a transfer is, who may do what and its
statuses are the business record, [inventory/warehouse_transfer.md](../../business/inventory/warehouse_transfer.md) and its
[decisions](../../business/inventory/warehouse_transfer_decision.md).

| decision | what it settles |
| --- | --- |
| [the-transfers-are-picked-on-the-orders-page](#the-transfers-are-picked-on-the-orders-page) | a transfer has the orders' pick list, only its data differs; a transfer just opened has ONE act, *Ambil*, which opens it — no dialog — and it is marked *Selesai Diproses* there |
| [several-transfers-are-picked-in-one-walk](#several-transfers-are-picked-in-one-walk) | boxes on Keluar and the bulk card open one pick list for up to 50; read and marked one call each until an RPC takes several |
| [boxes-are-shipped-by-scanning-their-labels](#boxes-are-shipped-by-scanning-their-labels) | 🔄 replaced the same day by the next one — *Pindai untuk Dikirim* is gone |
| [scanned-boxes-sort-themselves-by-status](#scanned-boxes-sort-themselves-by-status) | a third tab, *Pindai Paket*: scan any box, the list groups itself by direction and status, and each status has its act for what is ticked in it |
| [a-bulk-act-answers-box-by-box](#a-bulk-act-answers-box-by-box) | bulk Kirim, Tandai Tiba and Terima show a card per box; each waits, is worked on, then is done or refused with its reason |
| [the-phones-scan-tab-shows-one-status-at-a-time](#the-phones-scan-tab-shows-one-status-at-a-time) | on a phone no *Semua*: the first status, its cards on the page, its acts at the foot of the screen; last, *Tanpa aksi* |
| [a-held-card-is-selected](#a-held-card-is-selected) | on a phone holding a card selects it, on Keluar and Masuk; its own acts are on the transfer's page · 🔄 2026-12-21: a tap picks and a hold opens — [a-phones-selectable-card-is-tapped-to-pick-and-held-to-open](context_decision.md#a-phones-selectable-card-is-tapped-to-pick-and-held-to-open) |
| [an-incoming-transfer-prints-its-labels](#an-incoming-transfer-prints-its-labels) | *Cetak* on a transfer at the door or counted in, one or up to 50, on the restocks' label page |
| [the-dots-never-repeat-the-rows-button](#the-dots-never-repeat-the-rows-button) | on a desktop the ⋯ holds only what the row's button does not do, and is gone when that is nothing |
| [terima-transfer-is-the-restocks-accept-page](#terima-transfer-is-the-restocks-accept-page) | Terima counts a transfer in on the restock's own accept page: one body for both, what a transfer has none of left out |
| [the-transfers-note-is-its-own-section](#the-transfers-note-is-its-own-section) | the team's note leaves Kiriman for a section of its own; on a phone it is an alert over the products |
| [the-selling-transfer-list-reads-as-the-restock-list](#the-selling-transfer-list-reads-as-the-restock-list) | the selling team's transfer list takes the restock list's shape — 🔄 2026-12-24: its columns are [the-transfer-lists-columns](#the-transfer-lists-columns) — 🔄 2027-01-02: a status tab's statistics copy as bare numbers, [a-status-tabs-figures-copy-as-bare-numbers](context_decision.md#a-status-tabs-figures-copy-as-bare-numbers) |
| [the-transfer-lists-columns](#the-transfer-lists-columns) | both transfer lists: the route (or the owner and the other warehouse), then the parcel, then the goods, each its own column; a warehouse its name over its code, no icon |

---

## the-transfers-are-picked-on-the-orders-page

> Owner, 2026-12-18 — as understood: a transfer needs a pick list like the orders', the difference being only which
> transaction it reads. Then, on the build: the act that marked a transfer processed from the list is not needed — the pick
> list is the act, and its name is just *Ambil*.

```
←  Daftar Ambil
Proses ambil                        16 / 24 item [Sebagian]      ┌ ⓘ Detail Sesi                   ┐
[Total 24] [Sudah diambil 16] [Sisa 8] [Tanpa rak 0]             │ Transfer 2 · Produk 3 · Rak 3    │
Produk                              (Produk | Per Transfer)      ┌ Transfer                         ┐
┌ [img] Beras Pandan Wangi 5kg          10 / 10 [Diambil] ┐      │ ☑ Transfer #601   16 / 16 Diambil │
│ (▦ A-01-1 Aisle A bawah ④) (▦ A-01-2 … ⑥)               │      │   Ke Gudang Cabang · Toko Melati  │
                                                                 │ [ Tandai 1 Transfer Selesai Diproses ]
```

| | |
| --- | --- |
| the page | ONE body for both, `PickListView` (`features/picking/`), which each page gives its data and its words. Its rules are the orders' ([the-pick-page-takes-any-number-of-orders](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders), [a-product-is-fulfilled-by-scan-or-by-hand](warehouse_order_pick_decision.md#a-product-is-fulfilled-by-scan-or-by-hand)) |
| what differs | a transfer carries its own racks, chosen when it was created; the grouped view is *Per Transfer*; a transfer's line says where it goes and whose goods |
| the act | a transfer just opened has one act everywhere — the row, its page, the bulk card, a phone's sheet: **Ambil**. No dialog before it |
| marking | a transfer is ticked once every product of it is counted, and the button under the list marks the ticked ones *Selesai Diproses*. A line under it says the selling team can then no longer cancel |
| the word | status `process` reads **Selesai Diproses** (EN *Processed*): it goes there straight from *Dibuat*, picked and packed |
| ⚠ not decided here | whether a step belongs between *Dibuat* and *Selesai Diproses*. That is the business's, and the screen is built for the statuses there are. Should one come, *Ambil* moves to it and *Selesai Diproses* stays what follows it |
| pinned by | *Pages/Warehouse/Inventories/Transfers/Pick List*; *…/List/Rows*: `Pick from the row`; *…/Detail*: `Pick` |

```mermaid
flowchart LR
  C["Dibuat"] -->|"Ambil"| P["Daftar Ambil: counted by scan or by hand"]
  P -->|"ticked, then marked"| D["Selesai Diproses"]
  D -->|"Kirim, for one or for several"| S["Dikirim"]
```

**Kirim asks only for the label** (owner, 2026-12-18): the courier, the number and its photo. The products are not opened
from it any more — they are a click away on the row and on the transfer's page.

## several-transfers-are-picked-in-one-walk

> Owner, 2026-12-18 — as understood: with a pick list comes picking several at once, so Keluar has boxes and a bulk act.
> While no call reads or marks several transfers, the one-transfer calls serve; a call for several is needed later.

| | |
| --- | --- |
| where | Keluar. A transfer is ticked while it is *Dibuat*; every other box is off. 🔄 2026-12-18: Masuk has boxes too, for its labels ([an-incoming-transfer-prints-its-labels](#an-incoming-transfer-prints-its-labels)) — what arrives is still counted one transfer at a time |
| the card | the shared `BulkBar` ([a-lists-ticked-rows-act-from-the-bulk-card](context_decision.md#a-lists-ticked-rows-act-from-the-bulk-card)): *Ambil* opens one pick list for them all, 50 at most |
| on a phone | 🔄 2026-12-18: a held card is selected, then a tap on another puts it in or lets it go ([a-held-card-is-selected](#a-held-card-is-selected)) — it was an item in the held card's sheet |
| a monitor | no box, no card, no scan — as no button |
| ⚠ the long way | each transfer is read and marked by its own call, and each answers for itself: a refused one is named with its reason and the others go on. Marked on both screens ([an-interim-read-is-marked](context_decision.md#an-interim-read-is-marked)) |
| pinned by | *…/List/Bulk*; *…/List/Phone*: `Held, a card is selected`; *…/Pick List*: `One refused, the other marked` |

## boxes-are-shipped-by-scanning-their-labels

> 🔄 **Replaced the same day** by [scanned-boxes-sort-themselves-by-status](#scanned-boxes-sort-themselves-by-status): the
> scan is for every act, not for shipping alone, and *Pindai untuk Dikirim* is gone. What stays true is under the diagram's
> ⚠ — a transfer has no number until it ships — so several are shipped by giving each its number in one dialog. Kept as the
> record of the first build.

> Owner, 2026-12-18 — as understood: transfers want the order list's scan to hand over, for shipping.

⚠ **Not the same scan.** An order's label is printed before it is handed over, so a scan finds its order. A transfer has no
number until it ships — the label is made as the box leaves — so there is nothing to find. Here the waiting boxes are
listed and each scan **fills** the one that is up:

```
[ Ketik nomor resi …                                ]
Kurir  [ Pilih kurir                              ⌄ ]        one for all, optional as in Kirim
│ #609 · Gudang Cabang               JNE0123456789 × │
┃ #602 · Gudang Cabang           [Scan resi paket ini] ┃      up next; a tap puts another one up
│ #601 · Gudang Cabang                 Belum ada resi │
                                   [ Kirim 1 Transfer ]
```

| | |
| --- | --- |
| the order | the first with no number is up; filled, the next. A waiting transfer's own number (*602*, *#602*) scanned or typed puts that one up |
| the same label twice | taken once — a gun that fires twice never fills the next box |
| how many | ✅ at most 50 waiting transfers (`ShipScanDialog.tsx` `WAITING_MAX`), like the pick list's 50 — a 51st joins once one ships. Owner A, 2026-12-19 (revamp_dev Telegram, #478's ⚠ 2) |
| shipping | one button, one call per transfer (⚠ marked). A refused one keeps its number and says why on its own row; one that left stays listed as *Dikirim* |
| who | the sender's crew, from Keluar's header |
| pinned by | nothing any more — the dialog and its stories are deleted |

## scanned-boxes-sort-themselves-by-status

> Owner, 2026-12-18 — as understood: beside Keluar and Masuk, a tab that starts from the boxes in hand. Scan a label and the
> transfer it belongs to joins a list that groups itself, by direction and then by status, and every status has its own bulk
> act. The separate scan for shipping is then not needed. Masuk's print belongs there too.

```
[↑ Keluar │ ↓ Masuk │ ▣ Pindai Paket]
[Total 6] [Keluar 5] [Masuk 1]
(((▣))) Tambah dengan scan resi                          [⌨ Input Manual] [✕ Kosongkan Daftar]
(Semua ⑥) (↑ Keluar - Dibuat ②) (↑ Keluar - Selesai Diproses ①) (↓ Masuk - Dikirim ①)
↑ Keluar ⑤
┌ ☑ [Dibuat] 2 transfer                                                         [Ambil ② ↗] ┐
│ ☑ [⌂]  #601 - Pengiriman dari Gudang Pusat                          (2 produk) (16 pcs) │
│        Belum ada resi                                                                    │
│        (Toko Melati) (Ke Gudang Cabang)                                                  │
┌ [Dikirim] 1 transfer                                      Tidak ada aksi untuk status ini. ┐
```

| | |
| --- | --- |
| a scan | heard with nothing focused. It finds the transfer by its whole tracking number, else by the transfer's own (*602*, *#602*) for a box with no label yet — among this warehouse's, whichever way it runs. One that adds is heard and seen in the list; only one that does not is said, in a toast |
| Input Manual | a dialog with one large field, a number a line. A line not found stays in the field, with why |
| nothing scanned | the pulse alone, big, and Input Manual under it |
| a status | a card of its own, always open, in the order of the list's tabs. A scanned transfer is ticked; a status with nothing to do says so and has no box |
| the chips | *Keluar/Masuk - Status* with its count, only for a status that has an act; the rest show under *Semua*. A scan of another status brings *Semua* back, so what was just scanned is always on screen |
| a transfer | the courier's logo, *#id - courier*, the resi to copy, then the team and the other warehouse as grey pills; with no courier yet, the warehouse it leaves. At the end its products in grey and its pieces in blue |
| a row under the pointer | lights up, though it opens nothing: a click ticks it. It is the list's own exception to [a-row-that-opens-its-record-lights-up](context_decision.md#a-row-that-opens-its-record-lights-up) |
| the acts | Ambil, Cetak Label and a single Terima are pages: a **new tab**, so the scanned list stays, and it is read again when the person comes back. Kirim, Tandai Tiba and several Terima are a dialog ([a-bulk-act-answers-box-by-box](#a-bulk-act-answers-box-by-box)) |
| kept | while the page is open, across its tabs; at most 50. *Kosongkan Daftar* asks first |
| a monitor | has no such tab: it only acts |
| ⚠ the long way | a call per line typed, per transfer read and per act (marked, [an-interim-read-is-marked](context_decision.md#an-interim-read-is-marked)) |
| pinned by | *…/List/Scan* |

```mermaid
flowchart LR
  S["a label is scanned, or typed"] --> F{"whose transfer?"}
  F -->|"none of this warehouse's"| T["a toast says so"]
  F -->|"leaving here"| K["Keluar, under its status"]
  F -->|"coming here"| M["Masuk, under its status"]
  K --> A["the status's act, for what is ticked"]
  M --> A
  A --> N["each one moves to its next status by itself"]
```

🔄 *(2026-12-21)* **Acceptance given 38 reworded to the scan tab — owner A**, as recommended. Owner (Heri), `revamp_dev`'s desktop chat: *"A"* — to: *"`warehouse_transfer.md` given 38 (*send several*) still describes the replaced *Pindai untuk Dikirim* dialog — words only, the app does not change. Then 1 unchanged; then 2 *same label scanned twice taken once* → **same label scanned twice refused on the second transfer**; then 3 *transfer's own number scanned puts it up next* → **transfer's own number scanned adds it, ticked, under Outgoing - Processed**; the section's opening sentence links today's decisions. A (recommended) as drafted · B change the words"*. Draft and proof: `D:/hermes/profiles/revamp_dev/accepts/499/README.md`; written by backlog #499 (given 37 unchanged; statuses kept, each new then proven by its story).

✅ *(2026-12-21, backlog #499)* **Given 38 written as above.** `warehouse_transfer.md` *send several*: then 2 and then 3 reworded and the opening sentence links this decision and [a-bulk-act-answers-box-by-box](#a-bulk-act-answers-box-by-box); then 1, given 37 and every status unchanged. Proofs in *…/List/Scan* (`Scan.stories.tsx`): *Ship together* pins then 1 (the first field ready, the gun's Enter goes to the next) and then 2 (*The same number as #601*, Kirim off); *Scanned by their own numbers, to ship* pins then 3 (`601`, `#602`, `609` each added ticked under *Keluar - Selesai Diproses*, `#602` again said and added once, Kirim's circle 3). The act buttons' count circle carries a test id, nothing on screen changes: `transfer-scan-act-<direction>-<status>-count` on a status's next act, `transfer-scan-<act>-<direction>-<status>-count` on its other one, `transfer-manual-add-count` on *Input Manual*'s Add.

## a-bulk-act-answers-box-by-box

> Owner, 2026-12-18 — as understood: the dialog of a bulk act shows its boxes as cards, each with where it stands, and bulk
> Kirim is the same dialog as bulk Tandai Tiba, not a scanner's screen.

```
Kirim 3 Transfer
│ #601 (Menunggu)                       2 produk (16 pcs) │
│ Ke Gudang Cabang          [ Contoh: JNE0123456789     ] │
│ #602 (Gagal)                          1 produk (12 pcs) │
│ Ke Gudang Cabang          [ JNE0002                   ] │
│ sudah dikirim orang lain                                │
Kurir  [ Pilih kurir                                   ⌄ ]
                                   [ Nanti Saja ] [ Kirim ]
```

| | |
| --- | --- |
| a box | its number, where it stands, its products and pieces; the other warehouse and the resi to copy — in Kirim, the field its number is typed or scanned into |
| the steps | Menunggu → Memproses → Berhasil or Gagal, one after another. One refused holds up no other: the dialog stays with the reason on its card, and the same button tries only what is left |
| Kirim | the first field has the focus and Enter goes to the next, so a gun fills them in a row. One number on two boxes is refused. The number and the one courier for all are optional, as on one transfer |
| Terima | not one confirmation: every line is counted and put on a rack. The dialog lists the boxes, each opening its own form in a new tab |
| a phone | a sheet from the bottom; the sheet scrolls, never a list inside it |
| pinned by | *…/List/Scan*: `Ship together`, `One refused, then tried again`, `Set arrived`, `Accept, each in its tab` |

## the-phones-scan-tab-shows-one-status-at-a-time

> Owner, 2026-12-18 — as understood: on a phone the tab is one status at a time, its acts always under the thumb, and nothing
> drawn as a card around other cards.

```
(((▣))) Tambah dengan scan resi
[⌨ Input Manual] [✕ Kosongkan Daftar]
(↑ Keluar - Dibuat ②) (↓ Masuk - Dikirim ①)        as many rows as they need
(↓ Masuk - Tiba ①) (Tanpa aksi ②)
☑ Pilih semua                     [Dibuat] 2 transfer
┌ ☑ [⌂] #601 - Pengiriman dari Gudang Pusat          ┐
┌ ☑ [⌂] #609 - Pengiriman dari Gudang Pusat          ┐
─────────────────────────────────────────────────────
[                     Ambil ② ↗                      ]
```

| | |
| --- | --- |
| the chips | no *Semua*; the first status is picked to begin with. Last comes *Tanpa aksi*, for every status with nothing to do |
| a status with an act | no *Keluar* or *Masuk* over it — the chip says so. Its line — *Pilih semua*, the status, how many — lies on the page, then a card per transfer |
| *Tanpa aksi* | each status under its own name, *Keluar - Dikirim*, then its cards, then the next |
| the acts | a bar at the foot of the screen, over the tab bar wherever the list is scrolled to; two acts share it, the next step on the right. The room under its buttons is the workspace bubble's |
| what was just scanned | its own status's chip is picked; several of several statuses, the first |
| Input Manual | a sheet from the bottom. Its field waits for a tap: a keyboard opened with the sheet would cover its buttons |
| pinned by | *…/List/Scan on a phone* |

## a-held-card-is-selected

> Owner, 2026-12-18 — as understood: on a phone holding a card on Keluar or Masuk selects it, instead of opening its acts.

The restock card's rule ([the-phones-restock-card-is-held-to-select](restock_decision.md#the-phones-restock-card-is-held-to-select)),
on transfers.

| | |
| --- | --- |
| held | selected for the card over the list — pale rose, a rose edge — or let go again. One that cannot be says why in a toast |
| a tap | opens the transfer; once one is selected, a tap puts another in or lets it go |
| its own acts | on the transfer's page. The sheet a held card opened is gone |
| ⚠ still different from a restock's card | there a tap always opens the restock. Asked, not answered |
| pinned by | *…/List/Phone*: `Held, a card is selected`, `One that cannot be selected says why`, `Let go, a tap opens again`; *…/List/Print*: `Held, on a phone` |

🔄 *(2026-12-21)* **A tap picks the card and a hold opens the transfer** — the two swapped, as on the restock's card, so the *⚠ still different* row no longer holds ([a-phones-selectable-card-is-tapped-to-pick-and-held-to-open](context_decision.md#a-phones-selectable-card-is-tapped-to-pick-and-held-to-open)). Its stories are *Tapped, a card is selected*, *A hold opens the transfer*, *Let go by a second tap, a hold opens* and *…/List/Print*: *Tapped, on a phone*.

## an-incoming-transfer-prints-its-labels

> Owner, 2026-12-18 — as understood: what comes in by transfer has labels to print as a restock does, one or several at once.

| | |
| --- | --- |
| when | from *Tiba* — a label per line, no placement — and from *Diterima*, a label per placement ([labels-print-from-arrived](restock_decision.md#labels-print-from-arrived)) |
| where | Masuk's boxes and bulk card, a row's ⋯, the transfer's page, Pindai Paket |
| the page | the restocks' own, `LabelsView` (`features/labels/`), which each gives its data and its words: `/inventories/transfer/labels?ids=604,605`, at most 50 |
| a monitor | prints too: it changes nothing |
| ⚠ the long way | a call per transfer, where the restocks' labels are one (marked) |
| pinned by | *…/List/Print*; *Pages/Warehouse/Inventories/Transfers/Labels*; *…/Detail*: `Print`. What both label pages do alike: *Pages/Warehouse/Inventories/Restock/Labels* |

## the-dots-never-repeat-the-rows-button

> Owner, 2026-12-18 — as understood: on a desktop the act on the row's button is not offered again inside its ⋯. A shipped
> transfer on Masuk had *Tandai Tiba* in both.

| Masuk, Keluar | the button | the ⋯ |
| --- | --- | --- |
| Dibuat | Ambil | — |
| Selesai Diproses | Kirim | — |
| Dikirim | Tandai Tiba | Terima |
| Tiba | Terima | Cetak |
| Diterima | — | Cetak |
| Hilang | — | Tandai Tiba |

| | |
| --- | --- |
| on a phone | a card has no button and no ⋯: its acts are on the transfer's page ([a-held-card-is-selected](#a-held-card-is-selected)) |
| not yet | the warehouse's restock list and its order list still repeat their button in the ⋯. They are to be made the same, later (owner, 2026-12-18) |
| pinned by | *…/List/Rows*: `Incoming`, `Outgoing — one act, its button, no ⋯`; *…/List/Phone* |

## terima-transfer-is-the-restocks-accept-page

> Owner, 2026-12-18 — as understood: the transfer's accept page is to be like the restock's.

```
←  Terima Transfer  [Dikirim]                   Diterima [0 dari 8 pcs]  [Terima Transfer]
[Produk 2] [Diterima —] [Baik —] [Rusak —] [Kurang —]
┌ [img] Beras Pandan Wangi 5kg ┬ Yang tiba ──────┬ Taruh ke penempatan ┐   ┌ Ongkir COD      + Tambah ┐
│ Dikirim [3 pcs]              │ Diterima        │ Pilih penempatan    │   ├ Transfer #608            ┤
│ Baik · Rusak · Kurang        │ Rusak · Kurang  │ [ − 0 + ]  🗑       │   │ Tim · Dari gudang · Oleh │
└──────────────────────────────┴─────────────────┴─────────────────────┘   ├ Paket · Catatan          ┘
```

| | |
| --- | --- |
| the page | ONE body for both, `ReceiveBoxView` (`features/receiving/`), which each page gives its record, its words and its request. Its rules are Terima's of the restock ([restock_decision.md](restock_decision.md)); a change to one is a change to both |
| what a transfer has none of | **the expiry** — each unit keeps the one of the batch it left; **a problem's worth** — the warehouse is given no price for another team's goods; **an opening charge** — Tandai Tiba notes none on a transfer. One table says so, `features/receiving/source.ts` |
| its words | *Dikirim* where a restock says *Dipesan*. More than was sent is refused too, but the hint is to count the box again: nobody edits a transfer's line at the door |
| the info | the transfer — whose goods, which warehouse sent them, who opened it — then the parcel, then its note when it has one |
| where it returns | where it was opened: the list with its filters, or the transfer's page ([a-form-returns-where-it-was-opened](context_decision.md#a-form-returns-where-it-was-opened)) |
| nothing to accept | a transfer not coming here says so; one not shipped yet, or already counted in, shows its status, why, and *Buka Transfer* — never a form the server would refuse after a full count |
| ⚠ the photos | the broken units' and the courier's slip are picked and shown, and **not kept**: accepting a transfer has no field for them. Marked on the page (`pending.ts`); nothing waits for them |
| pinned by | *Pages/Warehouse/Inventories/Transfers/Accept* and its folders. What both pages do alike: *Pages/Warehouse/Inventories/Restock/Accept* |

```mermaid
flowchart TB
  R["pages/restock-accept"] -->|"its record, its words, its request"| V["ReceiveBoxView — count, broken, missing, put-away, charge, Terima"]
  T["pages/warehouse-transfer-accept"] -->|"its record, its words, its request"| V
  V --> S["source.ts — what differs, in one table"]
```

## the-transfers-note-is-its-own-section

> Owner, 2026-12-19 — as understood: the note on the transfer's page is split off too; on a phone, being one note nobody
> adds to, it needs no tab and sits on the products tab.

| | |
| --- | --- |
| a desktop | *Catatan*, in the nav and as a card; a transfer with no note says so. Kiriman no longer carries it |
| a phone | three tabs — Produk, Kiriman, Riwayat — and the note a grey alert between the summary and the lines ([a-single-note-is-a-grey-alert-over-the-lines](context_decision.md#a-single-note-is-a-grey-alert-over-the-lines)) |
| the acts on a phone | at the foot, on Produk only, with no tab bar ([a-phone-pages-main-act-is-the-big-button-at-the-foot](context_decision.md#a-phone-pages-main-act-is-the-big-button-at-the-foot)) |
| not here | the selling team's transfer page: its note stays where it was |
| pinned by | *Pages/Warehouse/Inventories/Transfers/Detail/Note*, `Mobile`, `Actions` |

---

# The selling team's transfer screens

Its list `/inventories/transfers`, a transfer's page and the new transfer (`pages/warehouse-transfer-selling`,
`-selling-detail`, `warehouse-transfer-form`) — rebuilt on 2026-12-22 in the shape of the selling team's restock screens
([restock_decision.md](restock_decision.md)), each rule of those applied where a transfer has the same part.

| decision | what it settles |
| --- | --- |
| [the-selling-transfer-list-reads-as-the-restock-list](#the-selling-transfer-list-reads-as-the-restock-list) | the list in the selling restock list's shape: the route one icon and two names, acts naming their transfer, a phone's card held for its acts |
| [the-transfer-statistics-count-this-page](#the-transfer-statistics-count-this-page) | the Statistik button opens the restock's two strips, counted from the rows on the page until a read for them exists — marked |
| [the-selling-transfer-page-reads-as-the-restock-page](#the-selling-transfer-page-reads-as-the-restock-page) | a transfer's page in the restock page's shape: *Ongkir* for *Biaya*, its account without a card, on a phone its own line joined to Ongkir |
| [the-transfer-form-has-no-ongkir-in-its-summary](#the-transfer-form-has-no-ongkir-in-its-summary) | the new transfer in the restock form's shape; its summary has no shipping and says the value is filled when it is made, a grey alert |
| [a-transfer-picks-from-the-sending-warehouse](#a-transfer-picks-from-the-sending-warehouse) | the product picker lists the team's stock at the sending warehouse — a table *Produk · Ongoing · Siap*, no team badge; nothing there says *Kamu belum punya stok di gudang ini* |

## the-selling-transfer-list-reads-as-the-restock-list

> Owner, 2026-12-22 — as understood: the transfer list takes the restock list's shape. Ubah Biaya, Batalkan and Tandai
> Hilang carry the identity and the status move; the route is one icon on a ground, then the origin and the destination as
> plain text, not badges. On a phone the route is a line of its own; the person on the left and the total on the right; the
> shipping a badge with its icon and amount when there is one; the acts drawers.

```
 desktop row                                             phone card
 #603  [Dikirim]   [⇄] Gudang Pusat → Gudang Cabang       #603 [Dikirim] [kurang 1]        2 Des 14:47
       kurang 1    JNE · JNE7788990011  2 produk · 5 pcs  Gudang Pusat → Gudang Cabang
       Ongkir Rp 18.000          2 Des 14:47 · Ani        Ani Rahayu              [🚚 Rp 18.000] 2 · 5 pcs
```

| | |
| --- | --- |
| the acts | [an-act-names-its-record-and-its-status-move](context_decision.md#an-act-names-its-record-and-its-status-move); a phone's in drawers ([a-phones-dialog-is-a-drawer](context_decision.md#a-phones-dialog-is-a-drawer)) |
| a phone's card | the restock's ([a-phone-restock-card-opens-its-acts-when-held](restock_decision.md#a-phone-restock-card-opens-its-acts-when-held)): a tap opens it, a hold opens its acts as a sheet, no ⋯; a line over the list says so |
| the problems | *kurang N*, *rusak N* by the status, once counted |
| the form's fields | an example in each ([every-form-field-shows-an-example](context_decision.md#every-form-field-shows-an-example)) — the act dialogs had none |
| pinned by | *Pages/Selling/Inventories/Transfers/List*: `Default`, `Mobile`, `/Rows`, `/Phone`; *Features/WarehouseTransfer/SellingTransferActions* |

🔄 **2026-12-24** — on a desktop the route has no icon, each end its name over its code, and the parcel, the goods, the value
and the freight are columns of their own: [the-transfer-lists-columns](#the-transfer-lists-columns). The phone's card stands.

## the-transfer-statistics-count-this-page

> Owner, 2026-12-22 — as understood: statistics as the restock list's, shut until asked; with no read for them yet, a
> warning, and the figures counted from the list — then: not from everything, only from the page shown.

| | |
| --- | --- |
| the strips | the restock list's two (`RestockSummary`): the open piles on *Semua*, one tab's figures on a status tab — transfers, SKUs, pieces, goods and shipping |
| the count | the rows on the page alone (`sellingStat.ts`), and the caption says so — *Dihitung dari transfer di halaman ini* |
| the mark | `interim` in the page's `pending.ts` ([an-interim-read-is-marked](context_decision.md#an-interim-read-is-marked)) — until a read gives the figures for the whole filter |
| pinned by | *…/Transfers/List/Statistics* |

## the-selling-transfer-page-reads-as-the-restock-page

> Owner, 2026-12-22 — as understood: a transfer's page in the restock page's shape. *Biaya* is not needed — it becomes
> *Ongkir*; the paying account an identity without a card; on a phone *Dibayar dari* a line of its own under Ongkir with
> no rule between them; the broken and missing cards carry their icons.

```
 desktop, the info column            phone, the Pengiriman tab
 ┌ Ongkir ────────────────┐          Ongkir            Rp 18.000
 │ Rp 18.000              │          Dibayar dari  [🏦] BCA Operasional   ← no rule above it
 │ [🏦] BCA Operasional   │                            [BCA] •••7890
 │      [BCA] •••7890     │          ─────────────────────────────────
 └────────────────────────┘          Kurir … Resi …
```

| | |
| --- | --- |
| the money | the lines' prices and totals, the goods' value a summary card, what broken and missing units lost under it once counted |
| the problems | [a-problem-card-leads-with-its-icon](context_decision.md#a-problem-card-leads-with-its-icon) |
| ⚠ open | the products' rack chips: the warehouse's page keeps the indigo *pick* racks until the transfer is shipped, the selling page shows its racks green throughout — asked of the owner whether the selling page should do the same |
| pinned by | *Pages/Selling/Inventories/Transfers/Detail*: `Default`, `Mobile`, `/Products`, `/Delivery`, `/Actions`, `/States` |

✅ *(2026-12-23, #543)* **Ongkir COD is back on this page.** The 12-22 rework drew the courier's charge at B's door for B alone, and no decision asked it gone: the team owes it to B ([the-on-site-charge-is-paid-by-b-at-accept](../../business/inventory/warehouse_transfer_decision.md#the-on-site-charge-is-paid-by-b-at-accept), [balance-posts-the-transfers-on-site-debt-from-the-event](../../business/inventory/warehouse_transfer_decision.md#balance-posts-the-transfers-on-site-debt-from-the-event)), and the restock page this one copies keeps its Ongkir COD for the selling team. Drawn as the restock's ([the-ongkir-cod-sits-over-the-delivery](restock_decision.md#the-ongkir-cod-sits-over-the-delivery)): on a desktop a section *Ongkir COD* between Ongkir and Pengiriman, in the nav too, once accepted — the figure, B's note, then *Dibayar oleh {B} saat paket diserahkan. Timmu berutang ke gudang — tidak termasuk total.* (the restock's words); none reads *Tidak ada*. ⚠ my spec: on a phone no tab — Pengiriman's fact after Ongkir and Dibayar dari, the charge and its note alone ([the-phones-payment-is-its-own-tab](restock_decision.md#the-phones-payment-is-its-own-tab) drops the who-owes-whom line there); before accept no section, since Tandai Tiba notes no charge on a transfer. Pinned by *…/Transfers/Detail/Delivery*: `Accepted · Ongkir COD`, `Accepted · no Ongkir COD`, `Phone — Ongkir COD after Ongkir`; B's words by *Pages/Warehouse/Inventories/Transfers/Detail/States* `Accepted, the receiver's`.

## the-transfer-form-has-no-ongkir-in-its-summary

> Owner, 2026-12-22 — as understood: the new transfer takes the restock form's shape; its fields show examples; the
> summary needs no shipping — the value is counted when the transfer is made, said in a grey alert with an info icon.

```
┌ Ringkasan ─────────────────────────┐
│ 2 produk · 5 pcs                   │
│ ┌ ⓘ Nilainya dihitung dari batch ┐ │   grey ground, its icon muted
│ │   gudang pengirim saat transfer │ │
│ │   dibuat.                       │ │
│ └─────────────────────────────────┘ │
│ Catatan …                           │
│ ✓ Siap            [ Buat Transfer ] │
└─────────────────────────────────────┘
```

| | |
| --- | --- |
| the shape | the route leads the products as the restock's supplier does; the lines on grey, edge to edge; the summary, the note and Buat sticky beside the cards, at a phone's foot |
| the value | [the-system-fills-a-transfers-prices](../../business/inventory/warehouse_transfer_decision.md#the-system-fills-a-transfers-prices) — so the form shows no price |
| pinned by | *Pages/Selling/Inventories/Transfers/New*: `Default`, `Mobile`, `/Cost`, `/Create`, `/Lines` |

## a-transfer-picks-from-the-sending-warehouse

> Owner, 2026-12-22 — as understood: the transfer's product picker needs no team badge and is a table headed *Produk* and
> *Siap*, with *Ongoing* when there is some, as the restock's; the products and their stock are the warehouse's they leave
> from; with none there it says *Kamu belum punya stok di gudang ini*.

| | |
| --- | --- |
| the list | `OwnStockedProductPicker` — the team's own products on the sending warehouse's shelves, its *Siap* and *Ongoing* that warehouse's (`OwnerStockByIds` for it) |
| the badge | none ([own-pickers-carry-no-team-badge](context_decision.md#own-pickers-carry-no-team-badge)) |
| empty | *Kamu belum punya stok di gudang ini* — the team's stock is what is missing, not the warehouse's |
| pinned by | *Components/Products/OwnStockedProductPicker*: `A table of this warehouse's figures`, `No stock of mine here` |

## the-transfer-lists-columns

> Owner, 2026-12-24 — as understood: the transfer lists in the restock list's order — the parcel after the route, the
> warehouses without an icon and with their code; more room between the two warehouses on a desktop.

```
 selling    #    Asal → Tujuan                    Pengiriman    Produk          Nilai  Ongkir  Status  Dibuat  Diterima  Aksi
            603  Gudang Pusat   →   Gudang Cabang [JNE]         2 produk · 5
                 [WH-01]            [WH-02]       JNE7788… ⧉    SKU-… +1

 warehouse  ☐ #  Pemilik      Ke gudang / Dari gudang  Pengiriman  Produk  Status  Dibuat     Dikirim / Tiba  Aksi
                 Toko Melati  Gudang Cabang                                       24 Des 09:12
                 [SL-01]      [WH-02]                                             oleh Ani
```

| | |
| --- | --- |
| a warehouse, the owner | [a-lists-team-is-its-name-over-its-code](context_decision.md#a-lists-team-is-its-name-over-its-code) |
| the warehouse's other end | *Ke gudang* on Keluar, *Dari gudang* on Masuk — its own end is this warehouse and is not said |
| its last date | *Dikirim* on Keluar, *Tiba* on Masuk |
| the family | [the-restock-lists-columns](restock_decision.md#the-restock-lists-columns) |
| a phone | unchanged |
| pinned by | *Pages/Selling/Inventories/Transfers/List/Rows*, *Pages/Warehouse/Inventories/Transfers/List/Rows* |
