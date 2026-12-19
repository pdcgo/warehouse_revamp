# Decisions — the warehouse's stock transfers

The owner's decisions about **the warehouse's transfer screens** — `/inventories/transfer` (Keluar · Masuk), its detail and
its pick list `/inventories/transfer/pick` (`pages/warehouse-transfer-warehouse`, `-warehouse-detail`, `-pick`).
**Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). What a transfer is, who may do what and its
statuses are the business record, [inventory/warehouse_transfer.md](../../business/inventory/warehouse_transfer.md) and its
[decisions](../../business/inventory/warehouse_transfer_decision.md).

| decision | what it settles |
| --- | --- |
| [the-transfers-are-picked-on-the-orders-page](#the-transfers-are-picked-on-the-orders-page) | a transfer has the orders' pick list, only its data differs; a transfer just opened has ONE act, *Ambil*, which opens it — no dialog — and it is marked *Selesai Diproses* there |
| [several-transfers-are-picked-in-one-walk](#several-transfers-are-picked-in-one-walk) | boxes on Keluar and the bulk card open one pick list for up to 50; read and marked one call each until an RPC takes several |
| [boxes-are-shipped-by-scanning-their-labels](#boxes-are-shipped-by-scanning-their-labels) | *Pindai untuk Dikirim* on Keluar: each scanned label fills the number of the box that is up, one button ships them all |
| [the-dots-never-repeat-the-rows-button](#the-dots-never-repeat-the-rows-button) | on a desktop the ⋯ holds only what the row's button does not do, and is gone when that is nothing |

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
  D -->|"Kirim, or Pindai untuk Dikirim"| S["Dikirim"]
```

**Kirim asks only for the label** (owner, 2026-12-18): the courier, the number and its photo. The products are not opened
from it any more — they are a click away on the row and on the transfer's page.

## several-transfers-are-picked-in-one-walk

> Owner, 2026-12-18 — as understood: with a pick list comes picking several at once, so Keluar has boxes and a bulk act.
> While no call reads or marks several transfers, the one-transfer calls serve; a call for several is needed later.

| | |
| --- | --- |
| where | Keluar only. A transfer is ticked while it is *Dibuat*; every other box is off. Masuk has none: what arrives is counted one transfer at a time |
| the card | the shared `BulkBar` ([a-lists-ticked-rows-act-from-the-bulk-card](context_decision.md#a-lists-ticked-rows-act-from-the-bulk-card)): *Ambil* opens one pick list for them all, 50 at most |
| on a phone | *Pilih Beberapa* in a held card's sheet, then a tap on another card puts it in or lets it go |
| a monitor | no box, no card, no scan — as no button |
| ⚠ the long way | each transfer is read and marked by its own call, and each answers for itself: a refused one is named with its reason and the others go on. Marked on both screens ([an-interim-read-is-marked](context_decision.md#an-interim-read-is-marked)) |
| pinned by | *…/List/Bulk*; *…/List/Phone*: `Several picked, from the blocks`; *…/Pick List*: `One refused, the other marked` |

## boxes-are-shipped-by-scanning-their-labels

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
| pinned by | *…/List/Scan to ship* |

## the-dots-never-repeat-the-rows-button

> Owner, 2026-12-18 — as understood: on a desktop the act on the row's button is not offered again inside its ⋯. A shipped
> transfer on Masuk had *Tandai Tiba* in both.

| Masuk, Keluar | the button | the ⋯ |
| --- | --- | --- |
| Dibuat | Ambil | — |
| Selesai Diproses | Kirim | — |
| Dikirim | Tandai Tiba | Terima |
| Tiba | Terima | — |
| Hilang | — | Tandai Tiba |

| | |
| --- | --- |
| on a phone | a held card's sheet still lists every act: a card has no button |
| not yet | the warehouse's restock list and its order list still repeat their button in the ⋯ — offered to the owner, unanswered |
| pinned by | *…/List/Rows*: `Incoming`, `Outgoing — one act, its button, no ⋯`; *…/List/Phone* |
