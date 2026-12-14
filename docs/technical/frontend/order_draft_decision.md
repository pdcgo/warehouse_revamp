# Decisions — the order drafts

The owner's decisions about **order drafts** — the drafts list (`/order-drafts`), once the order list's Drafts tab, and the draft opened in the order form (`/orders/new?draft=`), once a page of its own. **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). These were recorded in
[technical/order/design_decision.md](../order/design_decision.md) first and moved here on 2026-10-02;
each old heading there now points here.

| decision | what it settles |
| --- | --- |
| [the-draft-list-is-the-drafts-tab](#the-draft-list-is-the-drafts-tab) | `/order-drafts` wears the seller list's shell and row grammar, with only the columns a draft can fill — ⚠ its heading and its tab strip are replaced by [the-drafts-are-a-list-of-their-own](#the-drafts-are-a-list-of-their-own) · its dropped filter bar's search and shop came back 2026-12-11 by [the-drafts-list-searches-and-filters-by-shop](#the-drafts-list-searches-and-filters-by-shop) |
| [the-drafts-are-a-list-of-their-own](#the-drafts-are-a-list-of-their-own) | the drafts leave the order lists' tab strips and are a list of their own — its own title, Pesanan ▸ Daftar · Draf in the menu, its own stories; the row keeps the order list's grammar — 🔄 in the menu **Barang Keluar ▸ Pesanan · Draf Pesanan** since [the-selling-menu-has-barang-masuk-and-barang-keluar](context_decision.md#the-selling-menu-has-barang-masuk-and-barang-keluar) |
| [the-draft-summary-is-three-cards](#the-draft-summary-is-three-cards) | total and oldest are real; ready counts this page only, says so, and carries a ⚠ |
| [the-draft-cards-are-the-order-list-cards](#the-draft-cards-are-the-order-list-cards) | one `SummaryCard` and one grid for both tabs, so a card is the same shape and size on each |
| [the-draft-keeps-its-own-page](#the-draft-keeps-its-own-page) | `/order-drafts/:id` stays the separate draft page — opening the draft in the order form was tried and reverted — **reversed**, ⚠ replaced by [the-draft-opens-in-the-order-form](#the-draft-opens-in-the-order-form) |
| [the-draft-page-wears-the-order-form](#the-draft-page-wears-the-order-form) | the draft page uses the create form's cards and rail; save in any state, Promote as strict as Create — ⚠ replaced by [the-draft-opens-in-the-order-form](#the-draft-opens-in-the-order-form) |
| [a-draft-row-maps-to-a-product-a-bundle-or-a-split](#a-draft-row-maps-to-a-product-a-bundle-or-a-split) | each scraped row maps to one product, one bundle, or several products — a split suggests a bundle — ⚠ replaced by [the-draft-opens-in-the-order-form](#the-draft-opens-in-the-order-form) |
| [the-draft-sell-price-starts-from-the-rows](#the-draft-sell-price-starts-from-the-rows) | the sell price starts as Σ the rows' platform prices and can be typed over, down to 0 |
| [the-listing-is-information-the-mapping-sets-the-count](#the-listing-is-information-the-mapping-sets-the-count) | a row's scraped quantity and price are shown, not edited; the count is set on the mapping, and a different one is flagged — ⚠ replaced by [the-draft-opens-in-the-order-form](#the-draft-opens-in-the-order-form) |
| [the-draft-preview-became-the-draft-page](#the-draft-preview-became-the-draft-page) | `/order-drafts/:id` IS the draft page in the order form's clothes now — the built page is gone — ⚠ replaced by [the-draft-opens-in-the-order-form](#the-draft-opens-in-the-order-form) |
| [the-draft-price-is-platform-total](#the-draft-price-is-platform-total) | the draft's price is the pushed `platform_total`; a typed-over price goes onto the order at create, never back to the draft |
| [a-draft-stores-no-mapping](#a-draft-stores-no-mapping) | a draft's rows are a reference; the create form maps each to a product, a bundle or a split, in one sitting, straight into `order_items` |
| [the-draft-row-names-the-person-and-the-app](#the-draft-row-names-the-person-and-the-app) | the *Dibuat* cell's second line is `oleh <name> via <app>`, one line, truncated with the whole on hover |
| [the-draft-opens-in-the-order-form](#the-draft-opens-in-the-order-form) | ⛔ the hint row (text) reversed 2026-12-11 by [the-draft-hint-is-a-table](#the-draft-hint-is-a-table) · a draft opens IN the order form — `/orders/new?draft=ID`, seeded from the draft; its scraped lines a text list above the products; Create places the order and deletes the draft — 🔄 at `/outbound/orders/new?draft=ID` since [an-order-and-a-warehouses-product-follow-their-group-too](context_decision.md#an-order-and-a-warehouses-product-follow-their-group-too) — 🔄 2026-12-11 `/orders/new?draft=ID` again, [the-routes-are-back-under-inventories](context_decision.md#the-routes-are-back-under-inventories) |
| [the-drafts-list-counts-no-mapping](#the-drafts-list-counts-no-mapping) | the drafts list drops the unmapped count and gap; Ready means the other gaps are filled | owner, as recommended | — |
| [the-draft-hint-is-a-table](#the-draft-hint-is-a-table) | the draft's *Produk yang Harus Dikirim* card is a table of three columns — Produk · Jml · Harga — no subtotal or total (owner A, his columns, 2026-12-11); reverses the hint-as-text row of the-draft-opens-in-the-order-form |
| [the-drafts-list-searches-and-filters-by-shop](#the-drafts-list-searches-and-filters-by-shop) | `/order-drafts` gets the order list's search box and shop picker; the search also matches the lines' product titles (owner B against A, 2026-12-11) |

## the-draft-list-is-the-drafts-tab

> Owner, in chat (2026-09-30): *"sekarang draft sesuaikan dengan all, tapi jelas tidak selengkap di sana"* —
> the analysis was approved before building.

`/order-drafts` keeps its own route but reads as the **Drafts tab of the seller's order list**: the same heading,
the same stage strip with Drafts active, the same row grammar. It had been the old six-status strip, so clicking
Drafts swapped the whole strip under the reader.

```mermaid
flowchart LR
  L["/orders — StageTabs"] -->|"Drafts tab"| D["/order-drafts — StageTabs, Drafts active"]
  D -->|"any stage tab, ?status="| L
  D -->|"row click"| E["/order-drafts/:id"]
```

| order list column | on a draft | from |
| --- | --- | --- |
| ID Order + stage under it | reference (copyable) + **what is left** under it: `Ready` or the first gap, `+n` for the rest, all on the title | `external_id`, `draftGaps` |
| Resi | — | no field |
| Toko, badge under | Toko | `shop_id` |
| Dipesan + oleh | **Dibuat** + oleh, with a real author | `created_at_unix`, `author_user_id` |
| Tgl MP + deadline | **Diubah** | `updated_at_unix` |
| Beli · Total MP · Margin | — | a draft has no cost or MP figure, and the list returns no lines |
| *(draft only)* | Baris: `2`, or `1 of 3 unmapped` | `item_count`, `unmapped_item_count` |
| Aksi | kebab: Open · Delete (confirms) | Promote stays on the detail, which checks readiness |

- **Kept, draft only:** the checkbox and bulk delete — pruning is half this screen's job.
- **Dropped:** summary tiles, filter bar, Export and Import, the overdue tint. None has data on a draft. 🔄 *(2026-12-11)* **The filter bar's search and shop filter are back** — [the-drafts-list-searches-and-filters-by-shop](#the-drafts-list-searches-and-filters-by-shop): a draft does carry a shop, a ref, a buyer and a resi to find it by.
- **No ⚠ on the row.** Every cell is a real field. The one mark on the page is the strip's `statusSet`.
- **The whole row opens the draft**; the checkbox, the copy button and the kebab stop the click.
- **A warehouse keeps the old strip here too**, matching its own unredesigned list.
- `listQuery` + `RefreshOverlay`, which the page had neither of.
- Moved to shared homes now that two pages use them: `CopyText` → `components/chrome/` (with a story), and
  `OrderRowCells`, `StageTabs`, `deadlineMock`, `rowMock` → `features/orders/`. `StageTabs` takes its ⚠ from the
  calling screen.

⚠ **Dropped from the row: the pushing app's name** (`source`), which sat under the reference. The readiness took
that line. See [design_clarify.md](../order/design_clarify.md#question).

⚠ Found while analysing: the build lets a person draft and promotes on the server, against two business
decisions — recorded in
[the-build-lets-a-person-draft-and-promotes-on-the-server](../../business/order/context_clarify.md#the-build-lets-a-person-draft-and-promotes-on-the-server).

🔄 *(2026-12-08)* **The draft now stores the resi** — `order_drafts.receipt_code` (selling 00061, backlog #300; [the draft carries the resi after all](san_warehouse_extension_decision.md#its-parts-talk-through-connectrpc-service-worker)). This table's *Resi — no field* row is out of date: the list still shows nothing in that column until backlog #304 wires it.

✅ **Built 2026-12-08 (backlog #304).** The drafts list has its Resi column after the reference, where the order list has it — the draft's own `receipt_code`, so the table above's *Resi — no field* row now reads *Resi — `receipt_code`*. ⚠ *my spec:* the cell IS the order list's `ReceiptCell` — the resi copyable, the courier's ↗ beside it when the draft's courier has a tracking page, "—" when the draft has none; the copy and the ↗ stop the row's click, so neither opens the draft. It costs the page one courier-catalogue read when it has rows (`referenceQuery`, shared with every courier picker). Pinned by *Pages/Order/OrderDraftsPage › The resi column*; per-row test id `draft-receipt-<id>`.

## the-draft-summary-is-three-cards

> Owner, in chat (2026-09-30): asked which statistics the existing data can carry, then *"3 teratas saja"*.

Three cards under the drafts page's tab strip, drawn like the order list's summary and, like it, controlling
nothing.

| card | value | source | real? |
| --- | --- | --- | --- |
| Draft | `2` | `page_info.total_items` | ✅ |
| Tertua | `2 hari` + the date | one row of `OrderDraftList` sorted `id` ASC — ids are issued in order | ✅ |
| Siap (halaman ini) | `1 dari 2` | `draftGaps` over the drafts on screen | ⚠ `readyCount` — the right rule, the wrong scope |

```mermaid
flowchart LR
  L["OrderDraftList, page"] --> T["Draft — total_items"]
  L --> R["Siap — this page only ⚠"]
  O["OrderDraftList, id ASC, limit 1"] --> A["Tertua — age of the first draft"]
  X["OrderDraftStat — does not exist"] -.->|"would replace"| R
```

- **Not built, and why:** unmapped totals, missing shop/warehouse/customer counts and per-app counts — each needs a
  server aggregate, and a page-only count on a screen whose whole point is the backlog would read as the backlog.
- The stub transport now honours the list's sort, and the fixtures' draft ids follow their creation dates, so
  the oldest card is correct in Storybook as it is on the server.

## the-draft-cards-are-the-order-list-cards

> Owner, in chat (2026-09-30): *"gunakan referensi statistik dari list secara bentuk dan ukuran, biar kelihatan
> seragam"*.

The card and the strip are now ONE component, `features/orders/SummaryCard.tsx` (`SummaryCard` + `SUMMARY_GRID`),
drawn by both the order list's summary and the drafts page's. At 1440px a card is 145px wide on both.

| | before | after |
| --- | --- | --- |
| draft card | own copy: muted label, `lg` figure, cards stretched to fill the row | the list's card: bold `fg.label` label, `md` figure, quiet line |
| grid | draft `minChildWidth 10rem`, list `8.5rem`, both `auto-fit` | one grid, `auto-fill` of `8.5rem` |
| "this page" on Siap | in the label | on the card's own line, under `1 of 2` |

```mermaid
flowchart LR
  C["SummaryCard + SUMMARY_GRID"] --> O["order list summary — 9 cards"]
  C --> D["drafts summary — 3 cards"]
```

⚠ **`auto-fill`, not `auto-fit`, and it touches the order list too.** auto-fit collapses empty tracks and
stretches the cards, which is why three draft cards filled the width. With auto-fill the order list's nine
cards are unchanged at 1440px, but on a screen wide enough for more than nine tracks they no longer stretch
to the edge.

## the-draft-keeps-its-own-page

> Owner, in chat (2026-09-30): *"kembalikan, tetap /:id"* — asked which part, answered **the old draft page**.

The draft was opened IN the order create form for one round (draft mode: seeded form, a picker per scraped row,
Save as Draft updating the draft, Create consuming it). The owner reverted it: `/order-drafts/:id` is the separate
draft page again — mapping table, Save, Promote — and the order create form is as it was.

```mermaid
flowchart LR
  L["/order-drafts"] -->|"row"| D["/order-drafts/:id — the draft page, Save + Promote"]
  N["/orders/new?draft=ID"] --> F["the order form, with the scraped text read-only beside it"]
```

- Kept from that round: the order form's phone grid is `minmax(0, 1fr)`, so a wide lines table scrolls in its
  own box instead of pushing the page past the screen.
- The business contradiction (a person drafts, Promote finalizes on the server) stands, with a note that the
  form route was tried —
  [the-build-lets-a-person-draft-and-promotes-on-the-server](../../business/order/context_clarify.md#the-build-lets-a-person-draft-and-promotes-on-the-server).

## the-draft-page-wears-the-order-form

> Owner, in chat (2026-09-30): *"yang aku maksudkan sesuaikan itu secara ui dan form"* — then, while brainstorming:
> *"draft boleh saja tidak lengkap … tapi pasti error atau dibatasi sebelum promote to order"*, *"seperti biasa warning
> saja"*, *"aman, tidak masalah tidak disimpan"*, and the two-price columns.

The draft keeps its own page ([the-draft-keeps-its-own-page](#the-draft-keeps-its-own-page)), drawn with the order
create form's parts. Preview: `Pages/Order/OrderDraftNextPage` (`pages/order-draft-next/`), not routed yet.

```mermaid
flowchart TB
  H["header — Draft ref · source · Delete"] --> W["warehouse band"]
  W --> L["left: receipt card · order information · items (scraped rows) · return mapping · customer · extras"]
  W --> R["rail: credit · profit (real) · totals & invoice · note + Save / Promote + what is missing"]
```

| | rule |
| --- | --- |
| layout | the create form's cards, in its order, and its sticky money rail |
| what a draft does not store | on screen with a ⚠ as usual — receipt, references, tracking number, note, dates, username (`draftKeeps`); the owner accepted they are not kept |
| Save | any state; only the changed fields are sent (each one becomes touched) |
| Promote | refused until the order could be placed — shop, warehouse, customer, every row mapped, stock, saved — then the create form's own checks: an error stops it, a warning can be overruled |
| 🔄 *(2026-10-29)* | Promote is `OrderCreate` with the draft's id and sends what is on screen ([a-draft-becomes-an-order-through-order-create](../../business/order/context_decision.md#a-draft-becomes-an-order-through-order-create)): *saved* is no longer required, a bundle or split row no longer refuses it, the sell price is the one on screen, and the marketplace ref is required. Receipt, tracking number and note reach the order |
| prices | per row: HPP (from the warehouse, as on create) **and** the marketplace price (the draft's own, editable); the sell price is their sum and the profit estimate reads it — real, not typed |

- The create form's cards moved to `features/orders/form/` (with its `pending`, `checks`, `bundles` and samples), so both
  screens draw the same parts. Its invoice and credit rows are `form/money.ts`, used by both.

🔄 *(2026-12-08)* **The resi is no longer among what a draft does not store** — the draft keeps `receipt_code` (backlog #300, [the draft carries the resi after all](san_warehouse_extension_decision.md#its-parts-talk-through-connectrpc-service-worker)), and the form opened from the draft starts its Resi field with it (editable; a resi typed before the draft loaded wins, ⚠ #300's spec). The other fields in that row stay unkept.

## a-draft-row-maps-to-a-product-a-bundle-or-a-split

> Owner, in chat (2026-09-30): *"items draft sebenarnya bisa antara produk atau bundle dan tiap bundle juga bisa
> dimapping"* — then: split allowed but suggest a bundle, bundle quantity like create, the package's price stays on
> the package row, and mappings are not remembered.

```mermaid
flowchart LR
  S["scraped row — Paket Hemat × 2, MP 80.000"] --> M{"map as"}
  M -->|"Produk"| P["one product × 2"]
  M -->|"Bundle"| B["template slots — cap = rule × 2"]
  M -->|"Pecah"| X["products per unit × 2"] -.->|"suggested"| NB["Make It a Bundle ⚠"]
```

| | rule |
| --- | --- |
| three ways | a product; a bundle (its slots filled, each capped at rule × the row's quantity); a split into several products at a quantity per listing unit |
| split | allowed, because a bundle is optional; the row offers **Make It a Bundle** (⚠ `makeBundle` — templates are samples) |
| price | the marketplace price stays on the package row; HPP is the sum of what fills it |
| memory | a mapping is NOT remembered for the next draft |
| storing | only a product mapping is stored — a draft line holds one `product_id`. A bundle or split row is shown and counted, saved unmapped, and blocks Promote (⚠ `rowBundle`, `rowSplit`) until the contract can hold it ([design_clarify.md](../order/design_clarify.md#question)) |

## the-draft-sell-price-starts-from-the-rows

> Owner, in chat (2026-09-30): *"sell price masih mungkin untuk diganti, bisa juga kita masuk di kontrak awal atau 0"*.

The draft page's sell price is a field again, as on the create form — not a read-only sum.

```mermaid
stateDiagram-v2
  [*] --> Follows: seeded as the sum of the rows' marketplace prices, or empty
  Follows --> Typed: somebody types
  Typed --> Typed: an empty box is 0, it does not snap back
  Typed --> Follows: Use the Rows' Prices
```

- It follows the rows while untouched; typing takes it over, down to 0; **Use the Rows' Prices** hands it back.
- ⚠ `sellPrice` — a draft has no sell price, so a typed one is not kept. It could arrive with the draft from the
  start ([design_clarify.md](../order/design_clarify.md#question)).
- Refines [the-draft-page-wears-the-order-form](#the-draft-page-wears-the-order-form), whose price row said the sell
  price is the rows' sum.
- The split row's product picker keeps a product row's width instead of stretching across the row.

## the-listing-is-information-the-mapping-sets-the-count

> Owner, in chat (2026-09-30): *"harga cuma info, jumlah pun cuma info, tapi bisa jadi indicator warning jika
> jumlahnya tidak sesuai, di split, qty per satuannya luruskan dengan pilih produk"*.

```mermaid
flowchart LR
  L["Listing: 2 × Rp 55.000 — information"] --> M["mapping: product × count, or count bundles"]
  M -->|"count = 2"| OK["no flag"]
  M -->|"count ≠ 2"| W["Sending 1, the listing says 2 — a warning, never a refusal"]
```

| | rule |
| --- | --- |
| the listing's quantity and price | shown under the scraped text, like the text itself; not editable |
| the count | set beside the product picker, or as the number of bundles; starts at the listing's quantity |
| a different count | flagged on the row, never refused — the buyer may have changed it, or the scrape misread it |
| split | parts are per listing unit × the listing's quantity, so a split has no count to differ; each part's picker and quantity sit on one line under column names given once |
| price | only the sell price is corrected, at the order level ([the-draft-sell-price-starts-from-the-rows](#the-draft-sell-price-starts-from-the-rows)) |

- ⚠ `listingQty` — a draft line holds one quantity, so a different count replaces the listing's on save, and the
  warning is gone the next time the draft opens. Refines
  [the-draft-page-wears-the-order-form](#the-draft-page-wears-the-order-form), whose price row had the marketplace
  price editable per row.

## the-draft-preview-became-the-draft-page

> Owner, in chat (2026-09-30): *"oke, sudah bagus"*, then *"pasang sekarang"*.

The preview replaced the built draft page at `/order-drafts/:id`; the route and its export name did not change.

```mermaid
flowchart LR
  P["pages/order-draft-next — the preview"] -->|"moved into"| D["pages/order-draft-detail — /order-drafts/:id"]
  O["the built page: mapping table, typed price, OrderTotals"] -->|"deleted"| X["gone"]
```

- `pages/order-draft-detail/` now holds the page, `rows.ts`, `pending.ts` and `components/DraftRowsCard.tsx`; its story is
  `Pages/Order/OrderDraftDetailPage` with the preview's stories.
- `features/orders/OrderTotals.tsx` is deleted — the built page was its only user.
- The e2e's draft-detail test needed no change: `draft-detail-page`, `draft-line-scraped-N`, `draft-line-unmapped-N`,
  `draft-promote`, `draft-gaps`, `draft-customer-name` and `draft-save` all carried over.

---

## the-draft-price-is-platform-total

> Owner, in chat (2026-10-22): **"yes"** to *"close Q15?"* — [technical order Q15](../order/design_clarify.md#question),
> *"should a draft carry a sell price from the start?"*, which I read as answered by order context §Table That Must Have
> (`order_drafts.platform_total`) and §Order Draft Behavior point 3 (finalizing is done in the frontend). As recommended.

**The verdict.** A draft's price is its **`platform_total`** — the buyer-paid total the app pushes with it. The create
form is seeded from it and the CS may type over it; whatever the form holds is saved as the **order's** `platform_total`
at create. Nothing is saved back to the draft, which is deleted.

```mermaid
flowchart LR
  A["the app's push"] -->|"platform_total"| D["the draft"]
  D -->|"seeds"| F["the create form - the CS may type over it"]
  F -->|"at create"| O["orders.platform_total - required"]
  F --> X["the draft is deleted"]
```

**The spec.**

| | |
| --- | --- |
| the seed | `order_drafts.platform_total`. When the app sends none, the rows' platform prices summed, as [the-draft-sell-price-starts-from-the-rows](#the-draft-sell-price-starts-from-the-rows) has it |
| a typed price | kept — on the order, not the draft |
| the mark | `sellPrice` on the draft page goes |

---

## a-draft-stores-no-mapping

> Owner, in chat (2026-10-22): **"yes"** to *"close Q14?"* — [technical order Q14](../order/design_clarify.md#question),
> *"what does a draft line map to?"*, which I read as answered by order context §Table That Must Have
> (`order_draft_platform_items` carries no product) and §Order Draft Behavior points 3–5. As recommended.

**The verdict.** A draft stores **no mapping**. Its rows (`order_draft_platform_items`) are a reference. The CS maps each
row in the **create form** — to a product, a bundle, or a split, as
[a-draft-row-maps-to-a-product-a-bundle-or-a-split](#a-draft-row-maps-to-a-product-a-bundle-or-a-split) describes — and
the result goes straight into `order_items` when the order is created. The draft is then deleted.

```mermaid
flowchart LR
  R["order_draft_platform_items - title, price, qty, total"] -->|"seed, reference only"| F["the create form - map each row"]
  F -->|"product, bundle or split"| O["order_items"]
  F --> X["the draft is deleted"]
```

**The spec.**

| | |
| --- | --- |
| the draft | keeps no `product_id` and no bundle or split on its rows |
| one sitting | a mapping half done and abandoned is lost — accepted with this decision |
| the draft page | its mapping Save goes, and with it the marks `rowBundle`, `rowSplit`, `listingQty` |
| ⚠ supersedes | the *storing* row of [a-draft-row-maps-to-a-product-a-bundle-or-a-split](#a-draft-row-maps-to-a-product-a-bundle-or-a-split) — the three ways to map stand, storing them does not |
| a bundle on the order | how a bundle lands on `order_items` is the bundle design's ([product_bundle.md](../../business/product/product_bundle.md)), not this |
| the build | still saves and promotes on the server — [the-build-lets-a-person-draft-and-promotes-on-the-server](../../business/order/context_clarify.md#the-build-lets-a-person-draft-and-promotes-on-the-server) |
| 🔄 *(2026-10-29)* | the promote half is done: Promote is `OrderCreate` with the draft's id, built from the page, so the mapping on screen goes straight into `order_items` ([a-draft-becomes-an-order-through-order-create](../../business/order/context_decision.md#a-draft-becomes-an-order-through-order-create)). The draft page's Save still stores a row's product mapping |

✅ Built 2026-11-06 — selling `00047` drops `order_draft_items.product_id`; proto `OrderDraftItem.product_id` (4), `OrderDraftLineEdit.product_id` (2) and `OrderDraft.unmapped_item_count` (18) reserved; the order form seeds no line from a draft (the person maps every scraped line there); `ProductHasHistory` no longer reads draft lines. Tests: the draft tests map in the form (`promoteMapped`, `mappedItems`); stories map draft 202 in the form.

---

## the-draft-row-names-the-person-and-the-app

> Owner, in chat (2026-10-29): *"or oleh and via ?"*, then *"yes, follow your recomendation"* — to
> [design_clarify.md](../order/design_clarify.md#question) question 13, *"where does a draft's pushing app go on the
> row?"*. My first answer was `via <app>` replacing `oleh <name>`. The owner's counter was to show both, and the
> recommendation became both on **one** line.

**The verdict.** The draft list's *Dibuat* cell keeps two lines: the date, then **`oleh <name> via <app>`**. `<name>` is
the draft's `author_user_id`, the login the app pushed with, and `<app>` is the draft's `source`. Both answer one question,
who made this draft, so they share a line, and the cell stays within
[one-context-per-column-and-never-three-lines](context_decision.md#one-context-per-column-and-never-three-lines).

```
Dibuat
29 Okt 13:05
oleh Ani via ScraperX
```

```mermaid
flowchart LR
  d["a draft"] --> a["author_user_id - Ani"]
  d --> s["source - ScraperX"]
  a --> l["line 2 - oleh Ani via ScraperX"]
  s --> l
  l -.->|"too long"| h["truncated, the whole line on hover"]
```

**The spec.**

| | |
| --- | --- |
| both known | `oleh Ani via ScraperX` (en: `by Ani via ScraperX`) |
| no author name | `via ScraperX` |
| `source` = `manual` | `oleh Ani` only. A form-made draft is the build's, not an app's ([the-build-lets-a-person-draft-and-promotes-on-the-server](../../business/order/context_clarify.md#the-build-lets-a-person-draft-and-promotes-on-the-server)), so it names no app |
| too long | one line, clamped, the whole line in its hover title |
| how the app logs in | not answered: per person, `oleh` says who ran the scrape; one token per team, it repeats on every row. The line holds either way |
| the order list | unchanged: an order has no `source`, so its *Dibuat* cell stays `oleh <name>` |
| ✅ built *(2026-10-29)* | `CreatedCell`'s `via` in [OrderRowCells.tsx](../../../frontend/src/features/orders/OrderRowCells.tsx), passed by [pages/order-drafts](../../../frontend/src/pages/order-drafts/index.tsx). Pinned by story `TheRowIsRealFieldsOnly`; draft 201's fixture source is now `ScraperX` |

---

## the-draft-opens-in-the-order-form

> ⛔ **SUPERSEDED for the *the hint* row — the scraped lines as text** *(2026-12-11)* **by [the-draft-hint-is-a-table](#the-draft-hint-is-a-table)**: the lines are a table of three columns, Produk · Jml · Harga. Every other point stands.

> Owner, in chat (2026-10-15): *"aku ingin order draft detail page itu dilebur dengan order create, lalu untuk petunjuk produk
> yang harus dikirim kasih di atas produk berupa list teks saja"* — then *"kasih card dan warna yang beda sendiri, sarankan
> warnanya, tapi warna yang agak pudar saja"*, and of the violet proposed: *"jangan ungu, coba sarankan warna lain"*.

It is what the business already says (docs/business/order/context.md, *Order Draft Behavior* 3–5): the frontend finalizes a
draft by seeding the create form, the platform's items are shown as a reference, and creating the order deletes the draft.
The separate draft page — with its row mapping, Save and Promote — is gone.

```mermaid
flowchart LR
  L["/order-drafts — a row"] --> F["/orders/new?draft=ID — the order form, seeded"]
  O["/order-drafts/ID, an old link"] -->|"redirect"| F
  F -->|"Buat Pesanan"| C["OrderCreate, then OrderDraftDelete"]
  C --> D["/orders/ID"]
  F -->|"Hapus Draf, confirmed"| X["OrderDraftDelete, back to /order-drafts"]
  F -->|"leave, untouched"| L
```

```
Buat Pesanan  [Draf SP-2409-8841]                                   [🗑 Hapus Draf]
…
┌ 📋 Produk yang Harus Dikirim ───────────────────────────── a faded sand card ┐
│ Dari shopee-ext — pilih produknya di bawah                                    │
│  • 2 × Kopi Arabika Gayo 250gr Biji Sangrai · Rp 55.000                       │
│  • Teh Melati Wangi 100 gram · Rp 25.000                                      │
│  • Mug Keramik Motif Batik (bonus) · Rp 20.000                                │
└───────────────────────────────────────────────────────────────────────────────┘
┌ Produk ───────────────────────────────────────────── the products, picked here ┐
```

| | |
| --- | --- |
| the route | `/orders/new?draft=ID`. The drafts list's rows open it; `/order-drafts/:id` redirects to it |
| seeded, once | the shop; the marketplace's order id (a draft an app pushed — a form-saved draft's reference is ours, not copied); the warehouse, over the team's default; the buyer's name and phone; the address; the courier; the sell price from Σ scraped price × quantity ([the-draft-sell-price-starts-from-the-rows](#the-draft-sell-price-starts-from-the-rows), as a starting value); a line already mapped, as the product it names. After that the form is the person's |
| the hint | the scraped lines as **text** above the products — *2 × title · Rp price*; an unread title, quantity or price is said so. Nothing in it is copied into the order: a marketplace title names no product of ours, and the products are picked below while it is read |
| its card | a card of its own, in a **faded sand** (`draftHint.bg` / `.border` / `.fg` in theme.ts — #fbf7ef, #eadfc8, a #8a6d3b title; muted equivalents in dark) — a slip of paper from the marketplace. A warm neutral no role in the app speaks, browner than the warning amber, so it reads as the outside's words — not a warning, not a status, not our catalogue. A faded violet was proposed first and turned down. The list stays in the body ink. Titled *Produk yang Harus Dikirim* with where it came from; a draft saved on the form says so in words rather than as the raw source `manual` |
| Buat Pesanan | `OrderCreate` with everything the form holds — the receipt, the references, the note, the dates, which a draft could not store and Promote would have dropped — then `OrderDraftDelete`. A delete that fails leaves the order placed and says the draft is still on the list |
| Hapus Draf | in the header (an icon on a phone, [a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon)), confirmed, back to the drafts list |
| no Save as Draft | on a draft — it is finished here, or left on the list as it is |
| leaving | an untouched draft asks nothing — the draft is still on the list; a changed one asks the usual "discard?" |
| gone | the draft page, its row mapping (a product, a bundle, a split), Promote, and the ⚠ for what a draft could not store |
| still open | `OrderCreate` takes no `order_draft_id` yet, so the delete is a second call rather than the same transaction — [the-build-lets-a-person-draft-and-promotes-on-the-server](../../business/order/context_clarify.md#the-build-lets-a-person-draft-and-promotes-on-the-server) |

## the-drafts-are-a-list-of-their-own

> Owner, in chat (2026-10-15): *"nah sekarang draft perlu dipisahkan dari list pesanan, dia jadi list sendiri"* — and *"jadi
> storynya ada sendiri juga"* — then *"storynya bagian dari order, tidak masalah"*.

The drafts were the order list's last tab ([the-draft-list-is-the-drafts-tab](#the-draft-list-is-the-drafts-tab)): the list's
heading, its stage strip with Drafts lit, and a Drafts tab on both order lists that left for `/order-drafts`. Now they are a
list of their own.

```mermaid
flowchart LR
  subgraph "before"
    O1["/orders — stage tabs … Drafts"] -->|"Drafts tab"| D1["/order-drafts — the Orders heading, the strip, Drafts lit"]
  end
  subgraph "now"
    M["menu: Pesanan ▸ Daftar · Draf"] --> O2["/orders — stage tabs only"]
    M --> D2["/order-drafts — Draf Pesanan, its own list"]
  end
```

```
Draf Pesanan  [Toko Melati]                                     [🗑 Hapus Terpilih (2)]
Pesanan yang belum selesai — dikirim aplikasi lain, atau disimpan dari form pesanan. Buka untuk melengkapinya …
┌ Total ┐ ┌ Tertua ┐ ┌ Siap ⚠1 ┐
☐ │ Referensi · yang tersisa │ Toko │ Dibuat │ Diperbarui │ Baris │ ⋯
```

| | |
| --- | --- |
| the order lists | no Drafts tab — the seller's stage strip and the warehouse's status strip are their statuses only, and neither reads a draft count any more |
| its page | its own title, *Draf Pesanan*, with the team and the subtitle under it; no stage strip, no New Order — a draft is finished in the order form it opens ([the-draft-opens-in-the-order-form](#the-draft-opens-in-the-order-form)). Delete Selected is its one header action |
| kept | the row (the order list's grammar, real fields only), the summary cards ([the-draft-summary-is-three-cards](#the-draft-summary-is-three-cards)), selection and bulk delete |
| the menu | **Pesanan ▸ Daftar · Draf** for a selling team — one group, so the sidebar does not grow ([the-sidebar-stays-short](context_decision.md#the-sidebar-stays-short)); standing on the drafts lights *Draf* |
| a phone | the bar keeps its one Orders tab, which lights on the drafts too (it claims `/order-drafts`); the drafts are in More's menu |
| the stories | their own file, kept in the Order group — `Pages/Order/OrderDraftsPage` (owner: *"storynya bagian dari order, tidak masalah"*) |
| a mark | the strip's ⚠ (`statusSet`) left with the strip; the summary's ⚠ is now the page's first |

---

## the-drafts-list-counts-no-mapping

> In chat *(owner, 2026-11-06)* — *"A"*, as recommended, to: with [a-draft-stores-no-mapping](#a-draft-stores-no-mapping) a draft holds no product mapping, but the drafts list still shows *"1 of 3 unmapped"* under *Baris* and *Unmapped lines* as a gap — so every draft with lines would count as unmapped forever. Drop them?

**The verdict.** The drafts list **drops** the unmapped count and the *Unmapped lines* gap. *Baris* shows the line count only. **Ready** means every other gap is filled — shop, warehouse, customer, address, courier — and the lines are mapped in the order form at Create, as the decision says. Supersedes the *unmapped* parts of this file's list spec. ⚠ Not built.

✅ Built 2026-11-06 — *Baris* is the line count only (`draft-lines-<id>`), the `N of M unmapped` badge and the *Unmapped lines* gap are gone; `draftGaps` adds *Address* (no street line) and *Courier* (no channel) after the customer and keeps every other gap (lines, order date, sell price, a manual draft's ref), and the server's `readyDrafts` matches it rule for rule (address row `customer_name` + `address_line`, `shipment_channel_id`). Tests `TestOrderDraftList_ReadyCountIsTheWholeSets` (7 drafts), `draftReadiness.test.ts`; stories *TheListCountsNoMapping*, *NoAddressOrNoCourierIsNotReady*; e2e `order_drafts.spec.ts` gaps title.

---

## the-draft-hint-is-a-table

> Owner (Heri), in revamp_dev's desktop chat (2026-12-11): *"section 'Products to Send' in when draft to be create to order page, make it to table"* — then **"A, just product, count, and price"** to *"Which table: **A** (recommended): Produk · Jml · Harga · Subtotal, with a Total row at the bottom — the app's own table style inside the same sand card; a value the app couldn't read says so in its cell; no SKU column (nearly always blank); on a phone it scrolls sideways like the app's other tables; built straight into the live page with stories and a picture to look at. **B**: A, plus an SKU column that appears only when at least one line has an SKU. **C**: not a table — use the extension panel's card for the same lines (`ProductListExternal`), one row per line with title and price, separated by rules."* So A, with his three columns: no Subtotal and no Total row.

**It reverses** the *the hint* row of [the-draft-opens-in-the-order-form](#the-draft-opens-in-the-order-form) — *"the scraped lines as **text** above the products"* (his *"berupa list teks saja"*, 2026-10-15). Every other point there stands: the route, the seeding, the faded-sand card, Buat Pesanan, Hapus Draf.

**The verdict.** The card *Produk yang Harus Dikirim* on `/orders/new?draft=ID` shows the draft's lines as a **table of three columns**:

| point | rule |
| --- | --- |
| the columns | owner: **Produk** · **Jml** · **Harga** — the marketplace's title, the quantity, the price; nothing else (no subtotal, no total, no SKU) |
| Produk | ⚠ my spec: the title verbatim, wrapping onto more lines — never cut |
| Harga | ⚠ my spec: the unit price as the marketplace shows it (what the text showed), in rupiah |
| a value not read | as today: the cell says so (*tidak terbaca*) — a missing title, quantity or price is a fact about the line |
| the card | unchanged — the faded sand (`draftHint.*`), its title, *Dari … — pilih produknya di bawah*; nothing in it is copied into the order |
| the look | ⚠ my spec: the app's own table style inside the card; on a phone the table scrolls sideways like the app's other tables |

*(Not asked — the build's defaults: every ⚠ row above. The owner may change any of them.)*

⛔ **Not built — backlog #375** (card t_102f31cf). `DraftProductHints.tsx`'s header comment (it quotes *list teks saja*) changes with the build.

✅ **Built 2026-12-11** *(backlog #375, e2e pending)* — the card's lines are a table in [DraftProductHints.tsx](../../../frontend/src/pages/order-create/components/DraftProductHints.tsx): **Produk** (the title whole, wrapping — `overflow-wrap: anywhere`, a 10rem floor so a narrow phone scrolls rather than crushing it) · **Jml** · **Harga** (`formatRupiah` of the unit price), the app's `size="sm"` table in `Table.ScrollArea`, its rows transparent on the sand. An unread title keeps today's words *(aplikasi tidak membaca nama)*; an unread quantity or price says *tidak terbaca* in its cell (`orderForm.draftHints.unread`; the list's `quantity` key is gone). The header comment is rewritten. Test ids `draft-product-hints-table`, rows `draft-product-hint-<i>` (as before), cells `draft-hint-name-<i>` / `draft-hint-qty-<i>` / `draft-hint-price-<i>`. Stories *Pages/Selling/Outbound/Orders/Form/DraftHints* (a pushed draft, a form-saved draft, an unread title / quantity / price, a long title, the phone, Bahasa) and Header's *From a draft*; a mutant per cell rule.

---

## the-drafts-list-searches-and-filters-by-shop

> Owner (Heri), in revamp_dev's desktop chat (2026-12-11): *"lets refine order draft page list, first we need filter search, shop filter"* — then **"B"** to *"What the search matches: **A** (recommended): the same as the order list's search — one box matching the marketplace's order number, the buyer's name, phone and Shopee username, and the resi; it ignores letter case and finds a partial match; the box and the shop picker are the order list's own, in the same place, kept in the address like there. **B**: A, plus the product titles on the draft's lines, to find drafts by what the buyer bought — a draft could then match for a reason its row doesn't show, and the search gets slower as drafts pile up. **C**: the marketplace's order number only."* — against my recommendation A. The shop filter was not a fork: the team's shops, all by default.

**The verdict.** `/order-drafts` gets a **search box** and a **shop filter** — today it has neither (`OrderDraftListFilter` holds only `source`).

**It reverses** the *filter bar* in the **Dropped** line of [the-draft-list-is-the-drafts-tab](#the-draft-list-is-the-drafts-tab) (2026-09-30, the analysis he approved: *"None has data on a draft"*) for these two filters — a draft does carry a shop, a ref, a buyer and a resi. No question about filtering the drafts had been asked before this one.

| point | rule |
| --- | --- |
| what the search matches | owner: the marketplace's order number, the buyer's name, phone and Shopee username, the resi — **and the product titles on the draft's lines**. ⚠ my spec: case-insensitive, a partial match, trimmed, up to 100 characters; a draft matching on several lines is listed once |
| a match on a line | ⚠ my spec: the row shows nothing extra — it matched on what the buyer bought, which the row does not list (said in the question, picked knowing it) |
| the shop filter | the team's shops; all of them by default |
| the look | ⚠ my spec: the order list's own search box and shop picker (`pages/orders/SellerOrders.tsx`), in the same place on the toolbar — reused, never copied |
| the address | ⚠ my spec: both kept in the address with the order list's parameter names; typing waits as it does there; a change goes back to page 1 |
| nothing found | ⚠ my spec: the list's no-match state with its clear action |
| the summary cards | ⚠ my spec: they behave as the order list's cards do under its search and shop filter |
| speed | ⚠ my spec: measured at a realistic volume (tens of thousands of drafts) with the index the search needs, as the order list's search has |

*(Not asked — the build's defaults: every ⚠ row above. The owner may change any of them.)*

⛔ **Not built — backlog #376** (card t_a0d8cfc9): the proto filter fields, OrderDraftList's search and shop filter with its index, and the page's toolbar.

✅ Built 2026-12-11 (#376) — `OrderDraftListFilter.search` (≤ 100) and `shop_id`. **The server** (`selling_v1/order_draft_search.go`, `order_draft_list.go`): the term trimmed, every column `ILIKE '%term%'` with the order search's own escaper — `external_id`, `buyer_username`, `receipt_code`, the address row's `customer_name` / `customer_phone`, the lines' `external_name` (an id set or a per-draft EXISTS, never a join: a draft with two matching lines is one row and one in the total); the shop as `shop_id = ?`, another team's shop listing nothing under the team + author scope; both narrow the ready count, the total and the page alike. A term of 3+ letters or digits is matched ids first through selling **00064**'s GIN trigram indexes (`order_drafts` ref/username/resi, `order_draft_addresses` name/phone, `order_draft_items` title); a shorter one is tested per draft in scope (`EXISTS … OFFSET 0`). Measured at 50 000 drafts × 3 lines (`audits/services/selling_service/performances/OrderDraftList.md`): a ref, phone, username, resi or name 0.6–0.9 s → 4–11 ms; a rare title word 655 → 9 ms; a title word on half the drafts 698 → 115 ms; a 2-character term 63 → 42 ms; no writer near 2× (push 3–4 ms either way). Tests `order_draft_list_search_test.go` (each field in another case and mid-word, two matching lines once, no match, no colleague's or other team's draft, `%`/`_` literal, a 2-character term, the shop, another team's shop, the ready count following both), mutants killed per column, per shape, the join, the shop, the trim, the escaper. **The page** (`pages/order-drafts/index.tsx`): the order list's FilterBar between the title and the summary cards — FilterSearch, then ShopSelect `asFilter` (closed shops too, badged) — in the address as `q` / `shop`, debounced with `useDebounced`, every change and Clear back to page 1; `useOrderDrafts` and `useOldestOrderDraft` carry both, so the three cards follow them; nothing found while filtering shows SearchX, *Tidak ada draf yang cocok dengan filter ini.* and a Clear Filters button (`order-drafts-clear-filters`); with no filter the old empty hint stays. The build's defaults: a warehouse (never a draft) gets no bar and ignores a `q`/`shop` in its address; the search box's own placeholder names what it matches; the row's shop names come from the picker's open + closed reads (one ShopList more per load than before — the decided picker's closed-shops read). Stories `stories/Filters.stories.tsx` (15). Test ids `order-drafts-filters`, `order-drafts-search`, `order-drafts-shop-filter`, `order-drafts-clear-filters`.

🔄 *(2026-12-12)* **The cards come first, the filter bar after them.** Owner, in revamp_dev's desktop chat: *"change filter group after stat, its simple do direct"*. The summary cards now sit straight under the title and the search box + shop picker below them, right above the rows — it replaces this entry's *"Above the summary"* placement (the builder's, from the order list). The cards still follow the filters. ✅ Built in that chat the same day — backlog #412 (card t_0168b5ac): `pages/order-drafts/index.tsx` only, no test id changed; its stories pass (Filters, RowMenu, the page — 47 with the panel's LabelFile).
