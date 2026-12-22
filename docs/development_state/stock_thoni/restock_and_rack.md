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

## Rack move — built (2026-12-15)

Rules: [rack_flow.md](../../business/stock_thoni/rack_flow.md#pindah-rak). Flow: [rpc.md](../../services/stock_service/rpc.md).
Screen accepted in Storybook. No e2e until the owner says so.

| piece | where |
| --- | --- |
| contract | `proto/warehouse/stock/v1/move.proto` — `RackStockList` (a rack's contents, or the racks holding a SKU — one is required), `RackMove` |
| tables | `00004_create_slot_moves.sql` — `stock_slot_moves`, `stock_slot_move_items` |
| handlers | `stock_v1/rack_move.go` (one SQL statement per kind moves every SKU), `rack_stock_list.go` |
| dialog | `frontend/src/features/stock/MoveRackDialog.tsx`, opened from a rack's row (`/stock/racks`, any member) and from Produk (Thoni)'s row menu |
| rack picker | `PlacementRackSelect` became `features/stock/StockRackSelect.tsx` (two pages use it) |
| audits | concurrency safe — [lock-order.md](../../../audits/services/stock_service/concurrency/lock-order.md). Performance not heavy (101k slots, 1.000 racks): `RackStockList` 1 query 2 ms, `RackMove` 5 queries 3 ms for 1 SKU and 34 ms for 200 |

- **A restock's detail shows where its units were PUT**, not where they are now (`placedLines`): moved units are added back to the
  slot they left, and slots a move made are skipped. The order take will lower `count` too — it must be added back there as well.
- **Transfer between WAREHOUSES is not this** — its own flow, not designed yet; the owner discusses it next.
- A product restocked in stock_service can only be ARCHIVED, never deleted: `product_history.go` now asks `stock_v1.ProductHasHistory`
  too. Before, its units stayed on a rack whose contents no screen could name.

## Stock adjustment — built (2026-12-18)

Broken, lost, found, by the warehouse's admin. Rules: [adjustment_flow.md](../../business/stock_thoni/adjustment_flow.md). Flow:
[rpc.md](../../services/stock_service/rpc.md#broken-lost-found--stockadjust). Uncommitted at the time of writing, together with the rack move.

| piece | where |
| --- | --- |
| contract | `proto/warehouse/stock/v1/adjustment.proto` — `AdjustmentService.StockAdjust` |
| tables | `00005_create_adjustments.sql` — `stock_adjustments`, `stock_adjustment_items`, `adjustment_id` on the broken and lost slots |
| handler | `stock_v1/stock_adjust.go`; `restock_detail.go` adds adjusted and found units back, so a restock's page stays as it was put |
| screens | `features/stock/AdjustStockDialog.tsx`, opened from Rak (Thoni) and Produk (Thoni) |
| checked | unit, race and perf tests (200 SKUs: 6 queries, about 70 ms), stories. No e2e: the owner asked to wait |

Open: [harga-dari-catatan-hilang](../../business/stock_thoni/adjustment_flow_clarify.md#harga-dari-catatan-hilang). Next: opname.

## Rack detail — built (2026-12-18)

Decision: [detail-rak-punya-halaman-sendiri](../../business/stock_thoni/context_decision.md#detail-rak-punya-halaman-sendiri). Reads:
[rpc.md](../../services/stock_service/rpc.md#reading). Uncommitted at the time of writing.

| piece | where |
| --- | --- |
| contract | `rack.proto` — `RackDetail`, `RackArrivalList`, `RackHistoryList`; `move.proto` — `RackStockList` got `q` and `oldest_at` |
| tables | none new; `00006_index_rack_history.sql` adds three indexes |
| handlers | `stock_v1/rack_detail.go`, `rack_arrival_list.go`, `rack_history_list.go`, one test each |
| screen | `pages/stock-rack-detail`, route `/stock/racks/:rackId`, opened by a row of `/stock/racks` |
| checked | unit and story tests. Not heavy on a rack with 5.825 events: history 2 queries, 30 ms; the other two 3–5 ms. No e2e: the owner asked to wait |

When orders take stock: `rackPlacedSQL` and `placedLines` must add the taken units back, the take and its release become history
events, and the release needs its own time (`ORDER_SLOT_MAP` only flips `type`; `ORDER_TAKES` has no `released_at`).

## The rack's photo (2026-12-18)

`RackFormDialog` uploads it on the save, then sends its address as `image_url`. On `RackUpdate` an unset
`image_url` keeps the photo and an empty one removes it, so a rename from an old list does not undo somebody else's photo. It is a PUBLIC document of
the warehouse, type `PRODUCT_IMAGE`: no new type, so no change to document_service. `lib/shrinkPhoto.ts` makes it at most
1600px first, because the list and the page draw the same file. Cancel during the upload saves nothing. A replaced or removed
photo's file stays in storage, as a product's does. Stories: *Pages/Stock/Racks/Photo*.

## A photo is cropped on its preview (2026-12-18)

Owner: *"untuk semuanya kecuali `Foto resi` berikan fitur crop image"* — the courier note (Tandai Tiba), the broken goods (placement,
adjustment) and the rack. `PhotoPick` takes `crop` (a bigger preview with a Crop button) and `pdf` (the courier note may be one; it is
named, not cropped); without them it is what the restock pages of `inventory_service` had before. The dialog is
`components/inputs/ImageCropDialog`, on Ark UI's image cropper (already installed under Chakra). The frame's place comes from the
cropper, the cut is made from the file (a kept photo is read inside the dialog) by `lib/shrinkPhoto` — the cropper's own `getCroppedImage` draws at screen size. A crop counts as
a new pick, so it uploads again and the uncropped original is not kept. Ratio chips under the picture (2026-12-18, owner: *"berikan pilihan
aspectratio"*): Bebas (the default), Asli, 1:1, 4:3, 3:4, 16:9, 9:16 — picking a ratio restarts the frame and the zoom.

## Pending marks on screen

| page | mark | kind | why |
| --- | --- | --- | --- |
| placement | `photo` | dropped | the upload exists, this page does not call it yet |

## Not done

- **Events ("kirim kabar")** — `publish_*` columns exist and stay false; no publish, no retry job (`shortcut:` comments in the handlers). Until it lands, a restock does not reduce its paying account's balance.
- Product `locked` / `reserved` not checked at create — the flow names them but sets no rule.
- Performance and concurrency audits of the RESTOCK RPCs (RestockPlace and RestockCreate are the ones that matter; RestockList's line filters
  are an `EXISTS` with no index on `stock_transaction_items` sku/supplier/store yet).
- The supplier filter offers the team's own suppliers only (`shortcut:` in the page).
- Return, order take, opname — later slices. Orders still take from inventory_service (`StockPicker` in `cmd/app_development/stock_picker.go`); the owner parked the switch on 2026-11-18.
- Produk (Thoni): table or masonry cards (`?view=card`, pictures read by `coversOf(…, full)` in BOTH views — one query key, so switching view refetches nothing (reading them only for cards made the switch flicker); `SkuImage` keeps each url's settled state for the page's life); the dev DB's product picture files 404, so live cards show the placeholder. No detail page; a row opens nothing. `SkuList` plucks every SKU id of the warehouse (`shortcut:` — `warehouse_id` has no index of its own).
- Leftover i18n keys from the prototype under `stock.placement.*` / `stock.restockCreate.*` (the merge helper cannot delete).
- Selling detail's Products table clips its last header ("Placement") at 1440px.
- Pre-existing, not from this pass: `financial-account-detail` › *Mobile Statement Row Opens Its Detail* fails; product
  thumbnails in the dev DB 404 (files missing from local storage).
