# Decisions — `inventory/batch.md`

What the owner settled about [batch.md](./batch.md), recorded before it is acted on. **Append-only** — a decision that is
later reversed is renamed and its references grepped (RULE 12), never quietly edited away.

| decision | says | from |
| --- | --- | --- |
| [a-batch-shows-the-racks-it-was-put-on](#a-batch-shows-the-racks-it-was-put-on) | a batch's racks are the racks its units were put away on when it was minted — history, labelled as put-away; where a product sits now is the product's own racks | chat, 2026-10-17 — as recommended |
| [the-selling-owner-creates-a-batch](#the-selling-owner-creates-a-batch) | the selling team's **Owner** creates a batch: a restock that names no paying account and moves no money; the warehouse receives it at *Terima*, one batch per line at the typed price — *create batch*, never *opening stock*, any number of times — the selling Owner and up (Root, the Administrator), never its Admin or CS; any number of times — opening stock first, then the fallback when the way in is unclear | chat, 2026-12-28 — A as recommended, with his three changes |

---

## a-batch-shows-the-racks-it-was-put-on

> Owner, in chat *(2026-10-17)*: *"Racks it was put on"*, as recommended — asked what the batch detail's *where is this
> batch* tab and the batch receipt's rack column show, now that a rack counts units per product and never per batch
> ([expiry-is-a-report](./context_decision.md#expiry-is-a-report)).

**The verdict.** A rack does not know which batch a unit came from, so "where does batch 31 sit now" has no answer. A
batch shows instead **where its units were put away when it was minted** — the racks its restock's or transfer's
accept put them on. It is history, and the screen says so. Where the product sits today is the product's own racks.

```mermaid
flowchart LR
  M["batch 31 minted - transfer accept at B"] --> P["put away - Rak B1 4, Rak B2 2"]
  P --> T["batch detail - Put away at accept"]
  R["product_placements - per product"] --> N["product page - where it sits now"]
```

**The spec.**

| | |
| --- | --- |
| a batch's racks | the rack rows of the transaction that minted it, for its product: `product_placement_logs` where `transaction_id` = `batches.transaction_id`, `product_id` = its product, `stock_change > 0` |
| the label | *put away at accept* — never *on hand* |
| a batch minted with no rack row | none listed |
| where it sits now | the product's racks (`product_placements`), on the product's page |
| one batch per product per mint | a restock lists a product once ([a-product-appears-once-per-restock](./restock_decision.md#a-product-appears-once-per-restock)) and a transfer mints one batch per source layer — several layers of one product share the in-leg's rack rows, so each lists the product's put-away |

---

## the-selling-owner-creates-a-batch

> Owner, in chat *(2026-12-28, revamp_dev desktop chat)*: *"A. but i like term create batch, not opening stock, and maybe
> it can create twice, and just selling owner can do it"*. Asked *how should a batch be added by hand?* — A, opening stock
> (*Stok Awal*) as a restock without payment (recommended) · B, a *Tambah Batch* button on the warehouse's batch list, the
> warehouse typing the price · C, keep it as it is. **A, as recommended**, with three changes of his own: the name, more
> than once, and the Owner only.

**The verdict.** The selling team's Owner can **create a batch**: a restock that names no paying account and moves no
money. The warehouse receives it at *Terima* as it receives any restock — it counts the units, puts every one on a rack and
types the expiry — and each line becomes a batch at the unit price the Owner typed. It is called *create batch*, never
*opening stock*: it is not a one-time start, and it can be used again.

```mermaid
flowchart LR
  O["selling Owner - create batch: product, warehouse, units, unit price"] --> R["a restock with no paying account - no money moves"]
  R --> T["warehouse - Terima: count, racks, expiry"]
  T --> B["one batch per line at the typed price"]
  X["Admin, CS, the warehouse"] -.->|"refused"| O
```

**The spec.**

| | |
| --- | --- |
| the name | *create batch* — the screen's words are settled at the design accept (*Buat Batch* is my example); never *opening stock* / *Stok Awal* |
| who | the selling team's **Owner** — not its Admin, not its CS, not the warehouse. ⚠ My reading of *"just selling owner"*: the Owner role, not the selling team as a whole — the owner may correct it |
| Root and the Administrator | ⚠ my reading: they may too, as on every Owner act they reach for a team (Koreksi Harga's who-may) — the owner may correct it |
| how often | ⚠ My reading of *"maybe it can create twice"*: no limit — any time, any number of times, also for a product the team already holds in that warehouse |
| underneath | a restock: its lines, its *Terima*, one batch per line ([one-batch-per-line](./restock_decision.md#one-batch-per-line)), every unit on a rack ([there-is-no-unplaced-pile](./restock_decision.md#there-is-no-unplaced-pile)), the expiry typed at the accept ([the-warehouse-types-the-expiry-at-the-accept](./context_decision.md#the-warehouse-types-the-expiry-at-the-accept)) |
| money | names no paying account; the financial account posts nothing at create, and nothing comes back at a cancel |
| the price | the unit price the Owner types on each line — the batch's `price_unit`; changed later only by Koreksi Harga ([the-owning-team-revalues-with-a-reason](./context_decision.md#the-owning-team-revalues-with-a-reason)) |
| what is given up | a created batch's cost rests on the Owner's word alone — no payment and no invoice behind it; that is why only the Owner may create one |

**What it amends.**

- [a-restock-names-its-paying-account](./restock_decision.md#a-restock-names-its-paying-account) and
  [a-restock-must-name-the-account-that-paid](../financial_account/context_decision.md#a-restock-must-name-the-account-that-paid):
  the account is required at create — except on a created batch, which names none.
- [a-unit-never-stocked-here-comes-in-by-restock](./opname_decision.md#a-unit-never-stocked-here-comes-in-by-restock): it
  stands — a created batch IS a restock — and that way in now has a form that pays nothing.

**What it does NOT settle** (asked one at a time):

1. The path between create and *Terima* — a tracking number, the courier and its charge, *Tandai Tiba* — or straight to
   *Terima*.
2. Whether Analytic counts it as a restock (the Restock metric's created and accepted figures, a supplier's totals, Ongoing
   Stock) or as its own kind, and the `change_type` its batch logs carry.
3. The selling Neraca: *Persediaan* rises by the batch's worth with no money out of an account, so *Selisih* grows by it
   unless something on the other side records it.
4. A supplier on its lines — optional as on a restock, or none.
5. The screens: where the action sits, its form, and how both restock lists show a created batch — mocks first, then a
   Storybook prototype and its accept before the go-live.
6. The words of the found refusal, *"bring it in by restock"*
   ([a-found-never-stocked-here-is-refused-at-the-report](./opname_decision.md#a-found-never-stocked-here-is-refused-at-the-report)).

⛔ **Not built.** Today every restock names an active paying account at create (`RestockRequestCreate`), and *Restock
Created* posts its amount from that account.

🔄 *(2026-12-28)* **Confirmed in chat — who may create a batch: the selling Owner and up.** Owner: *"i mean selling owner and up"* — the selling team's Owner, Root and the Administrator (`ROLE_SELLING_OWNER`, `ROLE_ROOT`, `ROLE_ADMINISTRATOR`); never the selling Admin or CS, nor the warehouse. The admin team's two roles hold no selling policy (`role.proto`), so they are not *up* here. So the two ⚠ readings above on *who* and on *Root and the Administrator* **are his rule**; *how often* stays a ⚠ reading.

🔄 *(2026-12-28)* **Confirmed in chat — what it is for: opening stock first, and a fallback.** Owner: *"primarily it use for opening stock. i say create twice because this is for fallback when no idea decide restock or return or adjust"*. Its main use is the stock a team already holds in a warehouse when it starts on the app; after that it stays open as the fallback for units nobody can place as a restock, a return or an adjustment (*Sesuaikan Stok*'s *Ditemukan*). So the ⚠ reading on *how often* above — no limit — **is his rule**, for that reason.

It opens a seventh point for *What it does NOT settle*: 7. a created batch of a product the team has an **open loss** of in that warehouse — a found claims the loss back and gives the warehouse's debt back ([a-surplus-claims-the-oldest-loss-first](./opname_decision.md#a-surplus-claims-the-oldest-loss-first)); a created batch, as drawn, mints beside it and the loss stays written off and owed.

🔄 *(2026-12-28)* **Point 1 answered — A, as recommended: straight to *Terima*.** Asked how a created batch reaches *Terima* — A straight (recommended) · B the full restock path, a tracking number and *Tandai Tiba* with the courier's charge · C the Owner picks on the form. A created batch carries no tracking number, no courier and no courier's charge, and has no *Tandai Tiba*: it waits on the warehouse's restock list ready to receive. The warehouse's *Terima* is unchanged — it counts *Diterima* and puts every good unit on a rack (*Taruh ke penempatan*, the *Pernah ditaruh di sini* chips); for opening stock the racks are where the goods already stand. Asked in chat first, and answered: *"it need warehouse intervention right ?"* — yes, the selling team never sees the warehouse's racks.

🔄 *(2026-12-28)* **Point 2 answered — A, as recommended: its own kind.** Asked whether Analytic counts a created batch as a restock — A its own kind (recommended) · B a restock everywhere · C its own kind and its own Analytic figure. Its transaction and its batch logs name their own kind, *create batch*, never `restock`: Analytic's Restock figures (units and value received, `change_type 'restock'`; the owner's restocked stock, `tx_type 'restock'`) leave it out; Ready stock and the stock value count it as any batch. It needs the new kind in the transaction's and both logs' `CHECK` lists and in `inventory_stock_daily_changes` (as `00043` added the two corrections). No Analytic figure of its own.

🔄 *(2026-12-28)* **Point 3 answered — A, as recommended: it counts into Modal.** Asked what balances a created batch on the selling Neraca — A Modal (recommended) · B leave it in *Selisih* · C *Pendapatan lain-lain* in Laba Rugi. A created batch's value at *Terima* is read into Modal as an account's opening balance is — goods the owner brought into the business: Modal = setoran modal − prive + the accounts' opening balances + the created batches' value ([a-neraca-that-does-not-balance-shows-its-selisih](../financial_report/context_decision.md#a-neraca-that-does-not-balance-shows-its-selisih)'s Modal row, amended). *Selisih* stays the check for real gaps; Laba Rugi does not hear of it.

🔄 *(2026-12-28)* **Point 4 answered — A, as recommended: a supplier is optional, as on a restock.** Asked whether a created batch's line may name a supplier — A optional (recommended) · B none · C required. A line may name a supplier, and a store of it, or neither ([a-line-may-name-a-supplier-without-a-channel](./restock_decision.md#a-line-may-name-a-supplier-without-a-channel)); the batch keeps it ([a-batch-keeps-its-supplier](./context_decision.md#a-batch-keeps-its-supplier)), so its units sold count to that supplier's *Terjual* ([a-supplier-keeps-running-sold-totals](../supplier/context_decision.md#a-supplier-keeps-running-sold-totals)) — and, being its own kind (point 2), never to what was bought from them.

🔄 *(2026-12-28)* **Point 6 answered — A, as recommended: the refusal names both ways in.** Asked what the refusal of a product its team never stocked here says — A both ways (recommended) · B restock only · C create batch only. Both strings — *Ditemukan*'s `foundNeverStockedHere` and the count's `neverStockedHere` — name the restock **and** the team's Owner creating a batch, e.g. *"… — masukkan lewat restok, atau Owner timnya membuat batch."* The final words are settled with the screens (point 5). Amends *the words* row of [a-found-never-stocked-here-is-refused-at-the-report](./opname_decision.md#a-found-never-stocked-here-is-refused-at-the-report). The warehouse still creates nothing itself: staff pass the words on to the selling team.

🔄 *(2026-12-28)* **Point 7 answered — A, as recommended: a created batch claims an open loss first, as a found does.** Asked what a created batch does beside an open loss of its product here — A claim first (recommended) · B refused while a loss is open · C minted beside it. At *Terima*, the created units first claim the team's open `lost` rows of that product in that warehouse, oldest first, back into each row's batch at its `price_unit`, the team paying the warehouse back ([a-surplus-claims-the-oldest-loss-first](./opname_decision.md#a-surplus-claims-the-oldest-loss-first)); only the units left over mint the created batch at the typed price. The Owner's form says so before it is sent (e.g. *"3 unit hilang di gudang ini masih terbuka — diklaim dulu."*). Opening stock never meets it — nothing is lost before a team starts; the fallback can. Point 5, the screens, is asked last, with pictures.

🔄 *(2026-12-28)* **Point 5, part 1 of 3 answered — A, as recommended: *Buat Batch* sits on *Produk ▸ Batch*, at the right of the title.** Asked with mocks (`D:/hermes/profiles/revamp_dev/accepts/q_create_batch/` 01–04) — A the selling batch list's head, a brand button, the icon alone on a phone (recommended) · B the selling *Restok* list, outline between *Ekspor* and *Restok Baru* · C both. The button is the restock list's *Restok Baru* look (brand, 36 px, the Plus icon — [an-action-button-carries-its-icon](../../technical/frontend/context_decision.md#an-action-button-carries-its-icon)), shown to the Owner and up only; the words are settled with the form. The selling *Restok* list gets no button. Parts 2 (the form) and 3 (how the lists show a created batch before and after *Terima*) are next.

🔄 *(2026-12-28)* **Point 5, part 2 of 3 answered — A, as recommended: the form is a page, the restock form trimmed.** Asked with mocks (`accepts/q_create_batch/` 05–08) — A a page: the restock form with no payment and no parcel (recommended) · B a one-product dialog on *Produk ▸ Batch* · C A's page with each line typed as its total. Kept: *Supplier* (for every product, or per line — point 4), *Produk* — several products in one form, each line *Jumlah* and **Harga satuan** (the unit price is typed; not a total, as a restock line is — [a-line-is-typed-as-its-total](./restock_decision.md#a-line-is-typed-as-its-total) does not apply), *Gudang*, *Catatan*, the summary of goods only. Gone: the whole *Pembayaran dan Paket* card — the paying account, Order ID, courier, tracking number, its photo, shipping. The open-loss notice (point 7) sits under the line it concerns. Part 3 (how the lists show a created batch before and after *Terima*) is next.

🔄 *(2026-12-28)* **Point 5, part 3 of 3 answered — A, as recommended: a created batch is a restock row with a *Buat Batch* badge.** Asked with mocks (`accepts/q_create_batch/` 09–14) — A a restock row with the badge on both restock lists, and *Buat Batch #N* as the batch's source after *Terima* (recommended) · B kept off the selling *Restok* list, a *Menunggu diterima gudang* card on *Produk ▸ Batch* instead · C a plain restock row, no badge.

| | |
| --- | --- |
| before *Terima* | a row of the warehouse's *Restok* list and of the selling *Restok* list; its *Pengiriman* cell is the badge over *tanpa pengiriman* (no courier, no resi, no Order ID); a phone block the same, where the courier's tile was |
| its status | created **at *Tiba***, by the Owner who created it, at that moment — the warehouse's act on it is *Terima* at once (point 1) |
| after *Terima* | the batch's *Asal* reads *Buat Batch #N* over the badge, on *Produk ▸ Batch* and on the warehouse's batch list; it opens its record as *Restok #N* does |
| the badge | *Buat Batch*, **teal**, lucide `PackagePlus` — a third categorical kind beside Restok (blue, `Truck`) and Retur (purple, `Undo2`) of [the-batch-source-is-a-badge](../../technical/frontend/batches_decision.md#the-batch-source-is-a-badge) |
| unchanged | the restock lists' filters, tabs, labels and counts take it as a restock row |
| ⚠ my reading — cancel | the Owner and up may cancel it until *Terima*, from its ⋯ — though at *Tiba*, where a restock no longer cancels ([a-restock-is-cancelled-only-while-ongoing](./restock_decision.md#a-restock-is-cancelled-only-while-ongoing)): no money moved, so nothing is refunded. Said in chat; the owner may correct it |
| ⚠ my reading — edit | its lines stay editable by the Owner and up until *Terima*, as [the-lines-stay-editable-until-accepted](./restock_decision.md#the-lines-stay-editable-until-accepted) |

**Every point of *What it does NOT settle* is answered** (1–7). What is left before the build is the design accept on a Storybook prototype ([design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)).

⛔ **Not built — backlog #559 (the Storybook prototype), #560 (the server), #561 (the live screens)**, filed paused 2026-12-28; the prototype and the server are released on the owner's go, the live screens after the prototype's accept and the server's green.

✅ **Built 2026-12-29 — backlog #560, the server** (the screens are #561). `RestockRequestCreate` with `kind: RESTOCK_KIND_CREATE_BATCH` is the selling Owner's, Root's or the Administrator's — the selling Admin, CS and every warehouse role are refused (`create_batch_owner_only`); it names no account and no parcel (each refused when sent), its lines carry the typed unit price (`price_unit`; total = price × count), and it is created at *Tiba* by its creator, with no money event and no Analytic Restock fact. Its lines are edited and it is cancelled by the Owner and up until *Terima*, nothing refunded; *Tandai Tiba*, *Hilang* and the resolutions refuse it (`restock_is_created_batch`), *Tandai Selesai* as on a restock. Migration `00076`: `restocks.kind`, a CHECK keeping a created batch's money and parcel columns empty, and `create_batch` / `create_batch_correction` in the transaction's and the logs' CHECK lists. *Terima* is the restock accept with no courier (a charge is refused, `created_batch_no_courier`): each line's good units first claim the team's open `lost` rows of the product in that warehouse, oldest first, back into their batches at their price with the warehouse's debt given back (the count's own claim code, shared), and only the rest mints the line's batch at the typed price — one `create_batch` transaction, no *Restock Accepted*, nothing on Analytic's Restock. The batch reads *Buat Batch #N* (`BATCH_ORIGIN_CREATE_BATCH`), the history its own kind; Ready stock, the stock value and the supplier's sold totals count it, the owner's restocked and the supplier's bought leave it out; the lists, their tabs, counts and export take it as a restock row carrying `kind`. The selling Neraca's Modal adds every created batch's minted value at its *Terima* (`CreatedBatchValueAsOf`) — Selisih 0 before and after *Terima*, with a claim and after a correction. ⚠ *My spec* — the build's readings, the owner may correct each: (1) the selling restock list's statistics count a created batch's restocks and pieces but not its money (it paid nothing); (2) Analytic's Ongoing Stock and the selling stock screens' on-the-way figures leave it out until *Terima*; (3) its Koreksi Jumlah Terima writes `create_batch_correction` and is refused (`created_batch_correction_claims`, naming *Sesuaikan Stok*) on a line that claimed a loss, or raising while a loss of the product is open there; (4) such a correction moves Modal with Persediaan — the value at *Terima* is the corrected count's; (5) the warehouse's supplier pickers include a created batch's supplier, and the product's *last delivery* may name it; (6) a resolution-as-return reship refuses it too.
