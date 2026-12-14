# Development state — stock_thoni / restock + rack

**Pass:** implementation of [restock_flow.md](../../business/stock_thoni/restock_flow.md) and
[rack_flow.md](../../business/stock_thoni/rack_flow.md), 2026-11-12, on branch `thoni` (after merging `backup/inventory`, b1d57d99).
**Lifecycle position:** built end to end — backend, screens, routes, menu. Uncommitted at the time of writing. The owner has
not said "terima" on the screens yet.

> ⚠ stock_thoni is Thoni's design. The screens take the LOOK of the existing restock/rack pages
> ([tampilan-ikut-layar-yang-ada](../../business/stock_thoni/context_decision.md#tampilan-ikut-layar-yang-ada)); logic, statuses and
> RPCs are stock_thoni's only. The existing `pages/restock-*`, `pages/racks`, `pages/rack-detail`, `features/restock/*` and
> `inventory_service` are untouched, so `backup/inventory` merges do not conflict.

## Decided this pass

[kode-di-stock-service-baru](../../business/stock_thoni/context_decision.md#kode-di-stock-service-baru) ·
[layar-dulu-di-storybook](../../business/stock_thoni/context_decision.md#layar-dulu-di-storybook) ·
[mulai-dari-restock-dan-rak](../../business/stock_thoni/context_decision.md#mulai-dari-restock-dan-rak) ·
[tampilan-ikut-layar-yang-ada](../../business/stock_thoni/context_decision.md#tampilan-ikut-layar-yang-ada) ·
[semua-rekening-aktif-tim-boleh-membayar](../../business/stock_thoni/context_decision.md#semua-rekening-aktif-tim-boleh-membayar) ·
[baris-menyebut-toko-dan-restock-menyimpan-foto-resi](../../business/stock_thoni/context_decision.md#baris-menyebut-toko-dan-restock-menyimpan-foto-resi) ·
[cari-restock-memfilter-dan-mengurutkan](../../business/stock_thoni/context_decision.md#cari-restock-memfilter-dan-mengurutkan) ·
[cari-resi-memakai-indeks-trigram](../../business/stock_thoni/context_decision.md#cari-resi-memakai-indeks-trigram) ·
[foto-nota-kurir-dikirim-dan-dibagikan](../../business/stock_thoni/context_decision.md#foto-nota-kurir-dikirim-dan-dibagikan) ·
[tanggal-restock-bisa-dipilih-jenisnya](../../business/stock_thoni/context_decision.md#tanggal-restock-bisa-dipilih-jenisnya) ·
[daftar-gudang-memfilter-seperti-selling](../../business/stock_thoni/context_decision.md#daftar-gudang-memfilter-seperti-selling) ·
[produk-gudang-dibaca-dari-statement](../../business/stock_thoni/context_decision.md#produk-gudang-dibaca-dari-statement) ·
chat: the menu items sit in the **Inventories** group as "Restock (Thoni)" and "Racks (Thoni)".

## What exists

```mermaid
flowchart LR
  P["proto/warehouse/stock/v1"] --> B["backend/services/stock_service"]
  P --> Q["features/stock/queries.ts"]
  Q --> S1["stock-restock-selling / -warehouse"]
  Q --> S2["stock-restock-selling-detail / -warehouse-detail"]
  Q --> S3["stock-restock-create"]
  Q --> S4["stock-restock-placement"]
  Q --> S5["stock-racks"]
  Q --> S6["stock-products"]
  B -- ":8080" --> Q
  ST[".storybook/stockStub.ts"] -. "Storybook only" .-> Q
```

| piece | where | note |
| --- | --- | --- |
| contract | `proto/warehouse/stock/v1/` | `Restock` row carries `arrived_at/approved_at/cancelled_at`, distinct `sku_ids/supplier_ids` (no store ids); `RestockListFilter` carries the 11 filters of restock_flow.md "Cari restock" + `sort_type` |
| backend | `backend/services/stock_service/` | 12 RPCs (`RestockCreatorList` feeds the "dibuat oleh" filter, `RestockProductSearch` the product filter, `SkuList` Produk (Thoni)), one file + one unit test each; migrations `00001_create_stock_tables.sql`, `00002_add_store_and_receipt_photo.sql`, `00003_receipt_search_trigram.sql` (GIN trigram for the receipt / order-number search); adapters in `cmd/app_development/stock_deps.go` (product owner, warehouse check, paying account, supplier stores) |
| receipt photo | `stock_transactions.receipt_image_url` | holds a PRIVATE document_service id (not a URL), shared with the destination warehouse before create; a link is minted on click |
| tables | `stock_*` | prefixed (one shared Postgres); slots carry `tx_item_id` (not in model.md — a restock may hold the same SKU+supplier twice) |
| docs | `docs/database-schema.md` §stock_service, `docs/services/stock_service/rpc.md` | |
| routes | `router.tsx` | `/stock/restock` (chooser by team type), `/stock/restock/new`, `/stock/restock/:txId` (chooser), `/stock/restock/:txId/placement`, `/stock/racks`, `/stock/products` |
| menu | `layouts/nav.ts` `inventoriesFor` | "Restock (Thoni)" under Restock; "Racks (Thoni)" under Racks (warehouse only); "Products (Thoni)" right under Products (warehouse only) |
| list filters | `pages/stock-restock-selling`, `pages/stock-restock-warehouse` | the warehouse list has the selling list's filters less destination, paying account and supplier, plus from team; FilterBar `fold` keeps courier then product in front while the row has room; every filter + the sort live in the URL; sort from the Created heading (desktop) or the Filter sheet (phone); the store filter appears once a supplier is picked; the rarer six sit under Filter Lainnya; the date panel picks created / arrived / received / cancelled (both lists) |
| stories | `Pages/Stock/*`, `Features/Stock/RestockStatusBadge` | 125 story tests pass over both lists + `src/layouts`; 8 pin the filters |

Verified on the live dev API: kunci resi (409 on a reused receipt, any case), Place refused before arrived, Place refused when
Σ ≠ count, a full create → arrive → place reaching approved, statements and rack figures matching by hand.

Dev data made for the preview (local DB): supplier 1 "Konveksi Sumber Jaya" with store 1 "Sumber Jaya Official" (Shopee), restock #4 naming it, and cash account 1 "Kas Dev Selling" for Dev
Selling (team 3); racks A-01, A-02, B-01 in Dev Warehouse (team 2); restocks #1 arrived (left for placement on screen), #2
approved, #3 ongoing.

## Pending marks on screen

| page | mark | kind | why |
| --- | --- | --- | --- |
| racks | `image` | dropped | no upload contract |
| placement | `photo` | dropped | no upload contract |
| stock-products | `adjust`, `move` | dropped | shown disabled — no adjustment or move in stock_service yet |

## Not done

- **Events ("kirim kabar")** — `publish_*` columns exist and stay false; no publish, no retry job (`shortcut:` comments in the handlers). Until it lands, a restock does not reduce its paying account's balance.
- Product `locked` / `reserved` not checked at create — the flow names them but sets no rule.
- Performance and concurrency audits (RestockPlace and RestockCreate are the ones that matter; RestockList's line filters
  are an `EXISTS` with no index on `stock_transaction_items` sku/supplier/store yet).
- The supplier filter offers the team's own suppliers only (`shortcut:` in the page).
- Return, order take, adjustment — later slices. Orders still take from inventory_service (`StockPicker` in `cmd/app_development/stock_picker.go`); the owner parked the switch on 2026-11-18.
- Produk (Thoni): table or masonry cards (`?view=card`, pictures read by `coversOf(…, full)` in BOTH views — one query key, so switching view refetches nothing (reading them only for cards made the switch flicker); `SkuImage` keeps each url's settled state for the page's life); the dev DB's product picture files 404, so live cards show the placeholder. No detail page; a row opens nothing. `SkuList` plucks every SKU id of the warehouse (`shortcut:` — `warehouse_id` has no index of its own).
- Leftover i18n keys from the prototype under `stock.placement.*` / `stock.restockCreate.*` (the merge helper cannot delete).
- Selling detail's Products table clips its last header ("Placement") at 1440px.
- Pre-existing, not from this pass: `financial-account-detail` › *Mobile Statement Row Opens Its Detail* fails; product
  thumbnails in the dev DB 404 (files missing from local storage).
