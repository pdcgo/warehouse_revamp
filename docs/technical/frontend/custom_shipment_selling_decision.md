# Decisions — the selling team's custom shipments

The owner's decisions about **the selling team's custom shipment screens** — the list `/inventories/custom-shipments`
(`pages/custom-shipments`), a parcel's page (`pages/custom-shipment-detail`), the form (`pages/custom-shipment-form`) and
a supplier's reshipping seen from the team's side (`pages/reshipping-detail`).
**Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md); the warehouse's side is
[custom_shipment_warehouse_decision.md](custom_shipment_warehouse_decision.md). What a custom shipment is, who pays its
courier and its statuses are the business record,
[custom_shipments/context_decision.md](../../business/custom_shipments/context_decision.md).

| decision | what it settles |
| --- | --- |
| [the-selling-parcels-follow-the-transfer-screens](#the-selling-parcels-follow-the-transfer-screens) | the list and the page take the shape of the team's transfers; the form its own three parts |
| [the-selling-list-keeps-twelve-columns](#the-selling-list-keeps-twelve-columns) | the table: the warehouse and the recipient are two columns, never a route; the money columns stay — 🔄 2026-12-24: the parcel comes second, after the warehouse, and the warehouse is its name over its code |
| [the-selling-parcels-phone-card-sets-the-ends-apart](#the-selling-parcels-phone-card-sets-the-ends-apart) | on a phone the warehouse is at the left and the recipient at the right, an icon each and no label |
| [the-parcels-page-puts-the-freight-in-a-section](#the-parcels-page-puts-the-freight-in-a-section) | the page's sections, *Ongkir* one of its own |
| [the-goods-not-found-are-identity-cards-in-the-trail](#the-goods-not-found-are-identity-cards-in-the-trail) | goods not found: one line on the page, in the history a card per product |
| [the-new-parcel-form-breaks-after-its-source](#the-new-parcel-form-breaks-after-its-source) | the form: the kind, then where it comes from, a break, then the goods |
| [the-reship-supplier-is-picked-beside-its-restock](#the-reship-supplier-is-picked-beside-its-restock) | a supplier return names its restock and its supplier side by side, and the restock's facts are read there |
| [a-parcel-is-sent-without-freight-by-default](#a-parcel-is-sent-without-freight-by-default) | three ways to pay the courier, *Tanpa ongkir* first · ⚠ not on the wire, and against the business record |
| [ubah-ongkir-asks-who-pays](#ubah-ongkir-asks-who-pays) | the payer may change until the handover, and the dialog says what each account gets back · ⚠ not saved yet |

---

## the-selling-parcels-follow-the-transfer-screens

> Owner, 2026-12-23 — as understood: start the selling team's custom shipment list, then its page, then its form.

```mermaid
flowchart LR
  L["Kirim Paket — the list"] -->|"a row"| D["a parcel's page"]
  L -->|"a reshipping row"| R["a supplier's reshipping"]
  L -->|"Paket Baru"| F["the form"]
  S["a restock's Catat Resolusi, Retur"] --> F
  F -->|"created"| D
```

| screen | its model |
| --- | --- |
| list | the selling team's transfer list — the strip, the statistics, a held phone card |
| page | the selling team's transfer page — sections on a desktop, tabs on a phone |
| form | the transfer form's cards ([the-new-parcel-form-breaks-after-its-source](#the-new-parcel-form-breaks-after-its-source)) |
| a reshipping | this page's shape for the team, the restock page's for the warehouse ([a-reshippings-page-is-its-readers-own](restock_decision.md#a-reshippings-page-is-its-readers-own)) |
| stories | `index.stories.tsx` (Default, Mobile) + `stories/<Part>.stories.tsx` on each |

## the-selling-list-keeps-twelve-columns

> Owner, 2026-12-23 — as understood: a custom shipment is not a route from here to there — the warehouse is a column, the
> recipient another; the Tag cell opens Ubah Tag as the warehouse's lists do.

```
 #    │ Gudang          │ Penerima    │ Produk          │  Nilai │           Ongkir │ Kurir   │ Jenis    │ Status    │ Tag     │ Dibuat      │ ⋯
 #801 │ (⌂ Gudang Pusat)│ Rina Kusuma │ 3 produk · 5 pcs│ 195.000│             Rp - │ [JNE]   │ [Sampel] │ [Diminta] │ [VIP] + │ 10 Nov 08:47│ ⋯
      │                 │ 0812-7777-… │ SKU… +2 lainnya │        │ [Dibayar gudang] │ JNE01…  │          │ [tidak ketemu]      │ oleh Eko    │
```

| | |
| --- | --- |
| one table | the parcels sent and a supplier's reshipping coming in; the second says its supplier where the recipient stands — *Dari PT …* — and its restock under it |
| Ongkir | the amount over who pays ([freight-is-the-amount-over-who-pays](custom_shipment_warehouse_decision.md#freight-is-the-amount-over-who-pays)); *Belum diisi* while somebody still has to enter it, *Tanpa ongkir* alone |
| goods not found | a warning badge under the status |
| the statistics | *Statistik* opens them: on Semua a card per status and one for what comes in, on a status its parcels, pieces, codes, samples' value and freight — counted from the page's rows, marked `interim` (`sellingStat`) |
| the width | twelve columns are wider than 1440 beside the open sidebar: the table slides in its own box, never the page |
| pinned by | *…/Custom Shipments/List*, `/Reshipping`, `/Statistics`, `/Tags`: `1440 beside the open sidebar — the table slides in its box` |

🔄 **2026-12-24** — the same twelve, in the restock list's order, the recipient before the goods; the warehouse is
[its name over its code](context_decision.md#a-lists-team-is-its-name-over-its-code), no pill:

```
 # │ Gudang │ Pengiriman │ Penerima │ Produk │ Nilai │ Ongkir │ Jenis │ Status │ Tag │ Dibuat │ Aksi
```

The family is [the-restock-lists-columns](restock_decision.md#the-restock-lists-columns).

## the-selling-parcels-phone-card-sets-the-ends-apart

> Owner, 2026-12-23 — as understood, over two passes: on a phone the warehouse and the recipient stand apart, each its icon
> with no label, the recipient at the right.

```
 ┌──────────────────────────────────────────┐
 │ #801 [Diminta]                10 Nov 08:47│
 │ ⌂ Gudang Pusat              ⚲ Rina Kusuma │
 │ [Sampel]                       Rp 195.000 │
 │ [JNE] JNE                      [3 produk] │
 │       JNE0123456 ⧉                [5 pcs] │
 │ 👤 Eko Prasetyo          [Dibayar gudang] │
 │ [Fragile]                                 │
 └──────────────────────────────────────────┘
```

| | |
| --- | --- |
| the act | a tap opens the parcel; HELD, its acts open in a sheet — the card has no ⋯ ([a-phone-restock-card-opens-its-acts-when-held](restock_decision.md#a-phone-restock-card-opens-its-acts-when-held)) |
| a parcel coming in | the supplier stands where the recipient does, behind its own icon |
| a long name | wraps, never cut |
| pinned by | *…/Custom Shipments/List/Reshipping*: `Phone — the reshipping blocks`; `/RowMenu`: `Phone — a held card opens its acts` |

## the-parcels-page-puts-the-freight-in-a-section

> Owner, 2026-12-23 — as understood: start the parcel's page for the selling team.

```
 DESKTOP                                                       PHONE
 Barang    ‹ Paket #801 [Diminta] [Sampel]   [Ubah Ongkir] […]  ‹ Paket #801 [Diminta]
 Ongkir    ┌ Barang ────────────────────┐ ┌ Ongkir ─────────┐   (Barang) (Paket) (Tag) (Riwayat)
 Paket     │ Produk · Jumlah · Nilai    │ │ Rp 18.000       │
 Tag       └────────────────────────────┘ │ Dibayar dari …  │
 Catatan   ┌ Catatan ───────────────────┐ ┌ Paket ──────────┐
 Riwayat   ┌ Riwayat ───────────────────┐ ┌ Tag ────────────┐   [        Ubah Ongkir        ]
```

| | |
| --- | --- |
| Ongkir | the amount; the team's account as its identity card, or *Dibayar gudang — diganti lewat Saldo Tim*; or *Tanpa ongkir* |
| shared with the warehouse | `ParcelTitleRow`, `ParcelFacts`, `ParcelLines` (`features/customShipment`), its money left out there |
| the acts on a phone | at the foot of Barang ([a-phone-pages-main-act-is-the-big-button-at-the-foot](context_decision.md#a-phone-pages-main-act-is-the-big-button-at-the-foot)); a cancel left alone there is outlined, never a full red bar |
| the act dialogs | the parcel's identity card first, and the status move where there is one ([an-act-names-its-record-and-its-status-move](context_decision.md#an-act-names-its-record-and-its-status-move)) |
| pinned by | *…/Custom Shipments/Detail*, `/Tags` |

## the-goods-not-found-are-identity-cards-in-the-trail

> Owner, 2026-12-23 — as understood, over three passes: the page's alert as plain as the warehouse's; in the history, what
> was not found is goods, so each is an identity card, as a refund's account is; its racks a size down; *Barang tidak
> ketemu* a warning badge.

```
 the page      ⊠ Barang tidak ketemu, dicatat pada 19 Desember 2026 15:34
 the history   ● 19 Des 15:34 · Budi
               [⚠ Barang tidak ketemu]
               catatan …
               ┌ [img] Beras Pandan Wangi 5kg                         3 ┐
               │       BRS-5KG  (▦ A-01-1 ②) (▦ B-02-1 ①)               │
               └────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the page | one line, its title and date — the warehouse's ([goods-missing-is-a-dated-line-and-a-count-on-the-row](custom_shipment_warehouse_decision.md#goods-missing-is-a-dated-line-and-a-count-on-the-row)) · 🔄 the team's longer notice is gone |
| the trail | a card per product: picture, name, code, how many, the racks it was looked for on. The rule is [a-timelines-transaction-is-an-identity-card-under-its-note](context_decision.md#a-timelines-transaction-is-an-identity-card-under-its-note)'s, on goods |
| a rack in a card | `RackPill` `small` — level with the badges beside it |
| pinned by | *…/Custom Shipments/Detail/GoodsMissing*, both sides |

## the-new-parcel-form-breaks-after-its-source

> Owner, 2026-12-23 — as understood: the kind and the warehouse or restock are the form's start, a break after them; the
> courier is on a row of its own over who pays it.

```
 ┌ Asal Barang  (✓ Sampel) (  Retur Supplier )                ┐
 │ Gudang *     [Gudang Pusat ⌄]                              │   a sample's warehouse, a return's restock and supplier
 ├────────────────────────────────────────────────────────────┤   ← the break
 │ Barang       …the lines…                      [Pilih Produk]│
 └────────────────────────────────────────────────────────────┘
 ┌ Penerima ────┐ ┌ Pengiriman  Kurir * / Pembayaran ongkir ───┐ ┌ Catatan ┐
```

| | |
| --- | --- |
| a sample's lines | what the shelf holds is said beside each; more than that settles back to it |
| what a sample costs | one plain line: the stock goes down as the parcel is made, its value counted at cost |
| on a phone | *Buat* and its ready line at the screen's foot |
| pinned by | *…/Custom Shipments/Form*, `/Sample` |

## the-reship-supplier-is-picked-beside-its-restock

> Owner, 2026-12-23 — as understood, over four passes: the supplier is a select beside the restock; the restock's status is
> beside its number and its resi under it, to copy, nothing else; a broken line has no note of its own, *sisa n* and *n
> rusak* are badges, and how many are in another parcel is not said.

```
 Restok *                          Supplier *
 [Restok #503            ⌄]        [PT Sumber Makmur      ⌄]
 Restok #503 [Diterima]
 JNE0123456789 ⧉

 [img] Beras Pandan Wangi 5kg                         [ − | 1 | + ]  🗑
       BRS-5KG  [2 rusak] [sisa 1]
```

| | |
| --- | --- |
| the supplier | those the restock's broken lines name; one is picked by itself, several are asked — a parcel goes to one supplier |
| pinned by | *…/Custom Shipments/Form/Reship*, `/Return` |

**Conflict with a business decision** (recorded here, not in `docs/business`):
[the-reship-line-counts-the-units-not-found](../../business/custom_shipments/context_decision.md#the-reship-line-counts-the-units-not-found)
has the line's sentence always add up: left, broken, on a parcel, not found. It is badges now — left, broken, and not found
where there are some — and what is on another parcel is not said, so a line with units there no longer adds up on screen.
The count it allows is unchanged.

## a-parcel-is-sent-without-freight-by-default

> Owner, 2026-12-23 — as understood: a freight is not always there, so there is a third choice, *Tanpa ongkir*, and it is
> the one a new parcel opens on; every table and page that says who pays says it too. Then: it is a parcel whose freight is
> 0, so no account should be asked — to be asked of the backend; if the account stays required, the choice leaves the form.

```mermaid
stateDiagram-v2
  [*] --> TanpaOngkir: a new parcel
  TanpaOngkir --> DibayarGudang
  DibayarGudang --> DibayarTim
  DibayarTim --> TanpaOngkir
  TanpaOngkir: Tanpa ongkir — nothing more to fill
  DibayarGudang: Dibayar gudang — the warehouse types the cost at the handover
  DibayarTim: Dibayar tim — an account, and the cost now or later
```

| | |
| --- | --- |
| the pills | `PayerField` — *Tanpa ongkir* · *Dibayar gudang* · *Dibayar tim*, what the pick means under them |
| ⚠ today | the contract knows two payers, so *Tanpa ongkir* is saved as the warehouse's to pay — marked on the pill (`noFreight`, `dropped`) |
| 📝 open | can a parcel be created with a freight of 0, paid by the team, without an account? If not, *Tanpa ongkir* goes |
| pinned by | *…/Custom Shipments/Form/Payment* |

**Conflict with a business decision** (recorded here, not in `docs/business`):
[the-courier-is-paid-by-the-team-or-by-the-warehouse](../../business/custom_shipments/context_decision.md#the-courier-is-paid-by-the-team-or-by-the-warehouse)
has two ways. The mark says so (`conflict: true`).

🔄 *(2027-01-01, owner A in revamp_dev's Telegram chat)* **The 📝 open above is answered: yes — the server learns *Tanpa ongkir* as a third payer** (charge 0, no account, nothing billed), recorded in [the-courier-is-paid-by-the-team-or-by-the-warehouse](../../business/custom_shipments/context_decision.md#the-courier-is-paid-by-the-team-or-by-the-warehouse). The ⚠ today row goes once it is built: the pill saves what it says, and the `noFreight` / `dropped` / `conflict` marks come off.

## ubah-ongkir-asks-who-pays

> Owner, 2026-12-23 — as understood: who pays may be changed if it can be — but the account must be weighed: money taken
> from it has to come back to it.

```
 ┌ Ubah Ongkir ─────────────────────────── × ┐
 │ ┌ [▣] #802 [Sampel]            [Diminta] ┐ │
 │ └     [JNE] JNE01…                       ┘ │
 │ Pembayaran ongkir ⚠   ( ) ( ) (✓ Dibayar tim)
 │ Rekening *   [BCA Operasional ⌄]           │
 │ Ongkir       [Rp 25.000]                   │
 │ ↙ Rp 18.000 kembali ke BCA Operasional     │   what each account gets back, and gives —
 │ ↗ Rp 20.000 keluar dari Mandiri Toko       │   the same account moves by the difference alone
 │                         [Batal] [Simpan]   │
 └────────────────────────────────────────────┘
```

| | |
| --- | --- |
| while the payer is unchanged | the account and the cost are saved, as before |
| a changed payer | shown with what it does to each account, and *Simpan* waits: nothing keeps it yet, and money that did not move is never reported as moved — marked `payerChange` (`dropped`, `conflict: true`) |
| until when | the handover |
| pinned by | *…/Custom Shipments/Detail*: `We pay edits the cost until handover`, `Ubah Ongkir · a changed payer waits` |

The conflict is the one above: the team picks who pays when it creates the parcel.

🔄 *(2027-01-01, owner A in revamp_dev's Telegram chat)* **Ubah Ongkir may change who pays, until the handover, and the money follows.** Asked A (recommended) the payer can change until the handover: leaving *Dibayar tim* returns the cost to the team's account, moving to *Dibayar tim* takes the cost from the account picked, *Dibayar gudang* and *Tanpa ongkir* have nothing to move before the handover (the warehouse types its cost only then); the dialog shows what each account gets back or gives · B the payer is fixed once the parcel is created, Ubah Ongkir edits only the account and the cost — he answered A (his 2026-12-23 words: *who pays may be changed if it can be — but the account must be weighed: money taken from it has to come back to it*). So *Simpan* no longer waits on a changed payer: the `payerChange` mark (`dropped`, `conflict`) comes off once it is built.
