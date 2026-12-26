# Decisions — the stock count screens

The owner's decisions about the **Stok Opname screens** — the list (`/inventories/opname`, `pages/opname-sessions`), a
count's page (`pages/opname-session-detail`), counting at the shelf (`pages/opname-count`) and Finalisasi
(`pages/opname-finalize`). **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). How a count works — blind, one recount,
a reason per difference, who may finalize — is the business record:
[opname_decision.md](../../business/inventory/opname_decision.md).

| decision | what it settles |
| --- | --- |
| [the-active-count-stands-over-the-history](#the-active-count-stands-over-the-history) | the count under way is a card of its own over the list — its number, its kind and what it covers as badges, its progress, Buka and Hitung |
| [new-count-is-off-and-says-why](#new-count-is-off-and-says-why) | while a count is active, *Opname Baru* is off and a tooltip names the count it waits for; no sentence on the page |
| [each-kind-of-count-has-its-colour](#each-kind-of-count-has-its-colour) | the kind (Semua rak, Satu tim, …) is a badge in a colour of its own; the racks and products are grey ones beside it |
| [a-counts-page-watches-and-sends-back](#a-counts-page-watches-and-sends-back) | a count's page is no card: four figures, one line on why Finalisasi waits, three filters on a strip, a table whose only button is *Hitung Ulang* |
| [racks-to-count-are-a-table](#racks-to-count-are-a-table) | picking a rack is a table — code over name, progress, state — and a tile each on a phone |
| [counting-is-drawn-as-accepting](#counting-is-drawn-as-accepting) | a counted product is drawn as Terima Restok draws a line: what it is, the count, the difference; the count opens at 0 |
| [one-alert-says-how-to-count](#one-alert-says-how-to-count) | one alert over a rack's products says what a careless count costs and what is counted |
| [finalize-is-one-table-a-row-per-kind](#finalize-is-one-table-a-row-per-kind) | Finalisasi is one table: the product and its figures once, a row for each kind its difference is made of; a grey notice over the summary |

## the-active-count-stands-over-the-history

> Owner, 2026-12-26 — as understood: the active count is titled *Opname #id* with its kind, racks and products as badges
> under it; its ground is neither blue nor white; its badges are not grey there; the percentage is plain ink; on a phone the
> badges stand at the title's right.

```
Stok Opname                                                             [+ Opname Baru]
Hitung stok di tiap rak, lalu samakan catatan sistem dengan yang benar-benar ada.
┌ Opname #15                                                   [👁 Buka] [🗒 Hitung] ┐
│ [Semua rak] [3 rak] [5 produk]                                                     │  the palest main tone
│ 3 / 6 baris ▓▓▓▓▓▓▓▓░░░░░░░░                                                  50%  │
└────────────────────────────────────────────────────────────────────────────────────┘
Semua · Aktif · Selesai · Dibatalkan
#12   [Satu produk] [2 rak] [1 produk]   2 / 2 baris ▓▓▓▓   [1 selisih]   [Selesai]   6 Des 13:50 · oleh Dewi
```

| | |
| --- | --- |
| the card | on `brand`'s palest ground, so it stands apart from the history under it; its two count badges take a step of the same tone — grey ones vanish on it |
| Buka | the count's page, for whoever reads the book; staff see Hitung alone |
| the list | every count, the active one included; a row opens its page (`ROW_OPENS`) for whoever may read it |
| a phone | a block per count; the badges beside the active card's title; its two buttons share the card's foot |
| code | `ActiveOpnameCard`, `OpnamePhoneBlock`, `features/opname/OpnameProgress` |
| pinned by | *Pages/Warehouse/Inventories/Stock Opname/List*: `Default`, `Mobile` · *…/Active*: `Opened`, `Counted`, `On a phone` · *…/History* |

## new-count-is-off-and-says-why

> Owner, 2026-12-26 — as understood: the sentence that a new count waits for the active one becomes a tooltip on the
> button, only while there is an active one.

```
                       ┌ Opname baru bisa dibuat setelah Opname #15 difinalisasi atau dibatalkan. ┐
[+ Opname Baru]  off ──┘                       on hover; on a phone a tap opens it
```

| | |
| --- | --- |
| why off, not hidden | one warehouse runs one count ([one-active-count-per-warehouse](../../business/inventory/opname_decision.md#one-active-count-per-warehouse)); a missing button would read as a missing right |
| the dialog | a drawer on a phone, its submit *Opname* there and *Mulai Opname* on a desktop |
| pinned by | *…/List/Active*: `New Count waits` · *…/List/NewCount* |

## each-kind-of-count-has-its-colour

> Owner, 2026-12-26 — as understood: the kind of count is a badge, each in a different colour; rack and product are badges
> too; in the table those two stay grey.

| | |
| --- | --- |
| the kind | `OpnamePlanBadge` — one hue per kind, none of them a status's (active blue, finished green) |
| racks, products | `OpnameScopeBadges` — grey; in the main tone on the active card alone |
| where | the list, a count's page, the counting page, Finalisasi — one component |
| pinned by | *Features/Opname/OpnameBadges* |

## a-counts-page-watches-and-sends-back

> Owner, 2026-12-26 — as understood: no card round it; the status filter is a select beside the rack's; *minta hitung
> ulang* is *Hitung Ulang*, a button on the row and not in a menu; why Finalisasi waits stands under the summary; *Oleh …*
> is short and small.

```
← Opname #15 [Aktif] [Semua rak]                     [Batalkan Opname] [Finalisasi] [Hitung]
  Oleh Dewi Lestari, 25 Des 2026, 13.58
[Baris dihitung 3 / 6 ▓▓▓░░░] [Selisih 2] [Rak 3] [Produk 5]
ⓘ Belum bisa finalisasi: masih ada 3 baris yang belum dihitung.
[⌕ Cari nama atau kode produk ] [▦ Semua rak ⌄] [☑ Semua status ⌄] [↺ Reset]
Rak · Produk · Tim · Sistem · Hitungan · Selisih · Alasan · Status · [↺ Hitung Ulang]
```

| | |
| --- | --- |
| the filled button | the count's next step: Hitung while rows are left, Finalisasi once none is |
| a row | opens its product; *Hitung Ulang* is given only on a counted row of an active count, to whoever may write |
| a phone | the acts at the foot, the next step the big one; a card per row; the dialogs drawers |
| story | a count whose rows are all in has a story of its own, *Ready to finalize* |
| code | `OpnameTitleRow` (one builder with the counting page and Finalisasi), `OpnameFigures`, `OpnameRows`, `OpnameRowBlock` |
| pinned by | *…/Stock Opname/Detail*: `Default`, `Mobile` · *…/Acts*: `Ready to finalize`, `Cancel` · *…/Filter* · *…/Rows* |

## racks-to-count-are-a-table

> Owner, 2026-12-26 — as understood: the racks to pick from are a table, the rack's name under its code, a short bar, a
> rack the system has nothing on quiet; the count's progress under the title, not in a phone's header.

```
← Hitung Opname #15
  [Semua rak]  3 / 6 baris ▓▓▓▓░░░░ 50%
[⌕ Cari kode rak                                     ]
Rak                    Dihitung                       Status
▦ A-01-1               1 / 3 produk ▓▓░░░░     33%    [Sedang dihitung]
  Aisle A bawah
▦ C-03-1               Kosong di sistem               [Kosong]
```

| | |
| --- | --- |
| inside a rack | the title is the rack's code and name, *Opname #15* beside it at the size it had |
| a phone | a tile per rack (`RackTile`) |
| code | `RackTable`, `RackTile`, `OpnameProgress` (`inline` under a title) |
| pinned by | *…/Stock Opname/Count*: `Default`, `Mobile` · *…/Racks* |

## counting-is-drawn-as-accepting

> Owner, 2026-12-26 — as understood: on a desktop the count at a rack looks like the stock accept; the count is 0 by
> default.

```
[img] Tepung Terigu 1kg   │ ☑ Hitungan                    │ ⚖ Selisih
      SL-03  [Anggrek]    │ Jumlah di rak  ↺ Hitung Ulang │ [Rusak] 1 pcs *   [ Contoh: karung sobek … ]
[Belum selesai]           │ [ −        2        + ]       │ [Hilang] 1 pcs *  [ Contoh: tidak ketemu … ]
Sistem              (4)   │ Rusak        Hilang           │ [     ✓ Tandai Dihitung     ]
Hitungan            (2)   │ [ − 1 + ]    [ − 1 + ]        │
Selisih            (−2)   │                               │
```

| | |
| --- | --- |
| the three parts | side by side as Terima Restok's line, the product on top where the column is narrower; on a phone sections of one card, their lines edge to edge |
| before it is sent | the three figures are a dash — the count is blind ([a-count-is-blind-then-revealed](../../business/inventory/opname_decision.md#a-count-is-blind-then-revealed)) |
| the count opens at 0 | an empty place is sent as it is; the first digit typed takes the 0's place (`QuantityInput` `typeOver`) |
| code | `CountRowWide`, `CountRowCard`, both on `useCountRow`; the outcome pills are Terima's own (`features/receiving/Outcome`) |
| pinned by | *…/Stock Opname/Count*: *CountRow*, *Rack* · *Components/Inputs/QuantityInput*: `Opens at a real 0` |

## one-alert-says-how-to-count

> Owner, 2026-12-26 — as understood: an alert at the top — what is short is taken as lost, a recount can be asked for once,
> count with care — and that only what can still be sold is counted.

```
⚠ Hitung dengan teliti
  Barang yang kurang dianggap hilang, dan setiap produk hanya bisa dihitung ulang sekali.
  Hitung yang masih layak jual saja. Yang rusak diturunkan dari rak, lalu dicatat setelah hitungan dikirim.
```

| | |
| --- | --- |
| when | on a rack, while a product there is still to count |
| what it says | rules already decided — [a-row-keeps-only-its-latest-count](../../business/inventory/opname_decision.md#a-row-keeps-only-its-latest-count), [a-count-is-of-sellable-units](../../business/inventory/opname_decision.md#a-count-is-of-sellable-units); it adds none |
| pinned by | *…/Stock Opname/Count/Rack*: `With products`, `Done` |

## finalize-is-one-table-a-row-per-kind

> Owner, 2026-12-26 — as understood: one table, each kind a row of its own; a line at the left of the kinds on the rows
> below the heading only; a grey notice with a yellow icon over the summary, its words given; no line under the title; the
> rows of the table answer the pointer.

```
← Finalisasi Opname #21 [Satu rak]                                               [⚑ Finalisasi]
░ ⓘ Di bawah ini ringkasan temuan dan selisih barang, batch yang dikurangi dipilih otomatis … ░
[Utang gudang Rp 154.000] [Klaim kembali] [Stok baru] [Pindah rak] [Produk]
Produk          Tim           Sistem Hitungan Selisih   Jenis             Batch  Unit     Harga    Jumlah
Minyak Goreng   Toko Anggrek      10       7      −3  │ [Hilang]          #31       2  Rp 30.000  Rp 60.000
                                                      │ [Hilang]          #34       1  Rp 32.000  Rp 32.000
Tepung Terigu   Toko Anggrek       4       6      +2  │ [Klaim kembali]   #29       1  Rp 14.000  Rp 14.000
                                                      │ [Stok baru]       baru      1  Rp 15.000  Rp 15.000
```

| | |
| --- | --- |
| a product | its name, team and three figures once, beside all its rows; the rows light up together and open the product's page (`ROWS_OPEN`) |
| a kind | Rusak · Hilang · Klaim kembali · Stok baru · Pindah rak — a badge, its batch, units, price and amount; a move has no batch and no money |
| the batch | under the kind where the table is narrower than 960px |
| the notice | only while there is something to check; where every product matches, *Finalisasi hanya membuka kunci rak* |
| the batches | the system's pick, the oldest first ([broken-takes-its-batch-before-lost](../../business/inventory/opname_decision.md#broken-takes-its-batch-before-lost)) — the notice says so |
| a phone | a block per product, a line per kind; the owed figure stands tall ([an-odd-strip-stands-its-lead-tall](context_decision.md#an-odd-strip-stands-its-lead-tall)) |
| code | `SettlementRows`, `SettlementBlock`, `settlementLines` |
| pinned by | *…/Stock Opname/Finalize*: `Default`, `Mobile` · *…/Preview* · *…/Finalize* · *…/Blocked* |

What it replaces: a card per product with its arithmetic in a sentence and its posts grouped by ledger transaction.
