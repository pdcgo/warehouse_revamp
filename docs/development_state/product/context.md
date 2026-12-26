# Development state — product

Decisions: [context_decision.md](../../business/product/context_decision.md). Bundles and discovery have their own
reports ([bundle.md](bundle.md), [discover.md](discover.md)).

## 2026-12-26 — a product's picture is cut square before it is uploaded

| | |
| --- | --- |
| [a-product-picture-is-cut-square](../../technical/frontend/products_decision.md#a-product-picture-is-cut-square) | **built**, frontend only — `pages/product-edit/components/ProductImagesInput.tsx` opens every picked file first; `SquareCropDialog.tsx` asks about each one that is not 1:1, `squarePhoto.ts` holds the arithmetic and the cut |
| ⚠ not checked | cutting a cover SAVED before fetches it from the picture store: the real store's CORS answer to a GET from the app's address is untested — without it the screen says to upload the photo again |
| tests | stories *…/My Product/Form/Crop* (10), *…/Form/Gallery*; no e2e of its own. The e2e that upload a product picture send square ones, which go straight in |
| testids | new `product-crop` and its `-photo`, `-frame`, `-corner-nw` … `-se`, `-position`, `-skip`, `-take`; `crop-product-image`, `product-image-recropping`; the gallery is no longer remounted at an upload |

## 2026-11-21 — the Kategori page's product count is real (backlog #115, Statistics P5)

| | |
| --- | --- |
| [the-product-count-is-a-marked-sample](../../technical/frontend/categories_decision.md#the-product-count-is-a-marked-sample) | **built** (uncommitted) — `ProductService.ProductCategoryCounts` ([rpc.md](../../services/product_service/rpc.md#the-kategori-pages-product-count--productcategorycounts-built-2026-11-21)): Root / Administrator, unscoped, `NO_SIDE_EFFECTS`; every team's live (⚠ unarchived — the scoping's reading) products per `category_id`, category 0 and archived left out, id order, not paged (tree exception) |
| ⚠ HELD — own vs whole branch (owner's Q3) | built as **A**: a branch reads its whole subtree, summed in the page over `CategoryList`'s tree (`pages/categories/productCounts.ts` `categoryProducts`); the choice lives in ONE function, `productCountShown(products, option)`. B (own only, none reads —) and C (*8 · 120 total*, a 10rem column) are mock stories only through `pages/categories/branchCountMock.tsx` (a Storybook-only context; live it answers "A") — delete it and the unused branches once the owner answers. Pictures: `D:/hermes/profiles/revamp_dev/accepts/q115/` |
| open point | a product on a soft-deleted category is counted under that id but lands on no row (the page lists live nodes), while Discover's `SubtreeIDs` still walks deleted nodes — a branch may read fewer than Discover keeps |
| the screen | `pages/categories/index.tsx` — `useCategoryProductCounts` (queries.ts, key `categories {view: productCounts}`), a Skeleton per cell until it lands, `categories-products-error` if it fails (cells then read —). Deleted: `pending.ts`, `sampleProductCounts.ts`, the heading's ⚠, the `NotImplementedSummary`, i18n `catalog.categories.pending.*`; new key `catalog.categories.productTotal` (C) |
| tests | Go `product_category_counts_test.go` (3), `access_interceptors/product_category_counts_test.go` (every role through the interceptor), perf `product_category_counts_perf_test.go` (100k 27.9 ms, 300k 51.9 ms; committed 300k 46–57 ms index-only; no index added); 7 Go mutations killed. Stories `pages/categories/stories/ProductCount.stories.tsx` (4), `Tree` *Product count*, `Mobile`; 5 story mutations killed; unit `productCounts.test.ts`. Stubs: `productStub.ts` `productCategoryCounts` + `fileProductsForStory`, `categoryStub.ts` `categoriesForStory` |
| testids | new `category-products-loading-<id>`, `categories-products-error`; kept `category-products-<id>`, `category-children-<id>`, `categories-heading`; gone from this page `not-implemented-productCount`, `not-implemented-summary` |

## 2026-11-21 — the Keluar Masuk Harian tab is real, on both product pages (backlog #114, Statistics P4b)

| | |
| --- | --- |
| [the-warehouse-zone-is-tabs](../../technical/frontend/products_decision.md#the-warehouse-zone-is-tabs), [the-discover-detail-has-the-warehouse-zone](../../technical/frontend/products_decision.md#the-discover-detail-has-the-warehouse-zone), [stock-history-is-everyones](../../technical/frontend/products_decision.md#stock-history-is-everyones) | **built** (uncommitted) — `InventoryService.ProductDailyMoves` ([rpc.md](../../services/inventory_service/rpc.md#keluar-masuk-harian--productdailymoves-built-2026-11-21)): the last fourteen Jakarta days, today first — date, Masuk, Keluar, Sisa, each change type's net — from the daily fold `inventory_stock_daily_changes` (never the ledger); Sisa is today's batches read back day by day. The owner's units for any selling team (`DiscoverStockHistory`'s policy, `NO_SIDE_EFFECTS`); units only — no value field on the wire. New enum `StockChangeType` |
| ⚠ HELD — Masuk / Keluar (owner's Q2) | built as **A**: every change type's day net by its sign, so Sisa kemarin + Masuk − Keluar = Sisa; the mapping is ONE Go func, `dailySide` (`inventory_v1/product_daily_moves.go`), B is the one line `var dailyCounted = []string{"restock", "order"}`. B (sales and purchases only — the day stops adding up) and C (A with the kinds named under each figure) are mock stories only: `pages/product-detail/stories/DailyQ2.stories.tsx`; pictures `accepts/q114/` |
| [the-warehouse-picker-splits-the-page](../../technical/frontend/products_decision.md#the-warehouse-picker-splits-the-page) | the tab reads the picker's warehouse, asked of the server (`productDailyCalls` pins the request); 0 = every warehouse |
| the screen | ONE `features/products/DailySection` on both pages (`useProductDailyMoves`; a Spinner, then the table under a `RefreshOverlay`); the presentational `DailyTable` is exported. `dailySample.ts` deleted; the `daily` pending entries of both pages and their i18n (`products.detail.pending.daily`, `discoverDetail.pending.daily`) gone; the Discover detail's `tabMark` gone |
| tests | Go `product_daily_moves_test.go` (7: each day at the warehouse with Σ Masuk − Σ Keluar = the day's Sisa change, the lens, Sisa = the shelves and the Jakarta day across midnight, a cancel on a later day, another team same units and no value, unknown/quiet product, policy); 9 Go mutations killed. Perf `product_daily_moves_perf_test.go` (1.47 M fold rows: hot product 4.7 / 5.0 ms, ordinary 2 ms; no index added). Stories `pages/product-detail/stories/Daily.stories.tsx` (3), `DailyQ2.stories.tsx` (A, B mock, C mock), discover `Warehouse.stories.tsx` +2 (`AnotherTeamsDaysAreReal`, `AnotherTeamsDaysFollowThePicker`), `Sections` `EveryGapIsMarked` pins the tab unmarked; 4 story mutations killed |
| testids | new `pd-daily-in-<i>`, `pd-daily-out-<i>`, `pd-daily-balance-<i>`, rows carry `data-day` (YYYY-MM-DD); kept `pd-daily-table`, `pd-daily-row-<i>`, `pd-tab-daily`, `dd-tab-daily`; gone `not-implemented-daily` (both tabs), `pending-row-daily` |

## 2026-11-21 — the Pemasok tab is real, on both product pages (backlog #112, Statistics P4a)

| | |
| --- | --- |
| [the-supplier-tab-names-the-store](../../technical/frontend/products_decision.md#the-supplier-tab-names-the-store), [the-suppliers-are-a-tab-of-their-own](../../technical/frontend/products_decision.md#the-suppliers-are-a-tab-of-their-own), [the-discover-detail-has-the-warehouse-zone](../../technical/frontend/products_decision.md#the-discover-detail-has-the-warehouse-zone) | **built** (uncommitted) — `InventoryService.ProductSupplierGoods` ([inventory rpc.md](../../services/inventory_service/rpc.md#who-supplies-a-product--productsuppliergoods-built-2026-11-21)): per supplier and store, from the owner's batches a RESTOCK minted (transfer-ins and returns are not deliveries; a cancelled restock never minted one) — Kiriman, Unit (accepted good units, corrections counted in), Kiriman terakhir, and Modal terakhir (⚠ the newest delivery's batch unit cost as it stands) sent to the OWNING team only. Paged (20), the tab hides its pager while it fits |
| the screen | `features/products/SuppliersSection` takes the page's `warehouseId` on both pages (it passed none before), names via `useSuppliersByIds` / `useSupplierChannelsByIds` / `useTeamsByIds`; no store reads —; a deleted supplier or store is badged and a deleted supplier opens nothing. `supplierSample.ts` deleted; the `suppliers` pending entries and their i18n gone (`products.detail.pending.suppliers`, `discoverDetail.pending.suppliers`); new keys `products.detail.suppliers.unknownSupplier` / `unknownStore` / `noStore` |
| [the-warehouse-picker-splits-the-page](../../technical/frontend/products_decision.md#the-warehouse-picker-splits-the-page) | the tab reads the picker's warehouse (`productSupplierCalls` pins the request) |
| index | `00062` `batches_owner_product_all_idx ON batches (team_id, product_id)` — a pure index; also closes OwnerStockHistory.md Finding 2 |
| tests | Go `product_supplier_goods_test.go` (9: owner and cost, another team no cost on the JSON + binary wire, the lens, a transfer, a cancelled restock, corrections incl. a correction-minted batch, pages, unknown product, policy + read mark; 8 mutations killed); perf `product_supplier_goods_perf_test.go`. Stories `pages/product-detail/stories/Suppliers.stories.tsx` (4), discover `Warehouse.stories.tsx` (+3); stub `productStub.ts` `productSupplierGoods` + `productSuppliersForStory`, calls in `productListScenario.ts` |
| testids | `pd-supplier-deliveries-<i>`, `pd-supplier-units-<i>`, `pd-supplier-last-<i>`, `pd-suppliers-pager`, `supplier-store-none-<supplierId>`, `supplier-name-<supplierId>` (a deleted/unknown supplier), rows carry `data-supplier-id` / `data-store-id`; kept `pd-supplier-row-<i>`, `pd-supplier-cost-<i>`, `pd-suppliers-table`, `pd-suppliers-empty`, `supplier-open-<id>`, `supplier-store-<id>`, `supplier-store-link-<id>` |

## 2026-11-15 — the product page reads each batch's expiry; its side cards stack when narrow

| | |
| --- | --- |
| [the-expiry-report-is-the-batch-list](../../business/inventory/context_decision.md#the-expiry-report-is-the-batch-list) | **built** (uncommitted) — the owning team's Batch section (`pages/product-detail/components/BatchSection`) shows *Kedaluwarsa* after *Tiba* — `ExpiryCell` on `OwnerBatchList`'s `expires_on_unix` (already served — confirmed by `TestRestockRequestAccept_TheExpiryGoesOnTheLinesBatch`): *20 hari lagi* amber within 30 days, red once past, — for none; on a phone on the arrival line. The Storybook switch is deleted |
| [the-product-pages-side-cards-stack-when-narrow](../../technical/frontend/products_decision.md#the-product-pages-side-cards-stack-when-narrow) | **built** (uncommitted) — `pages/product-detail/index.tsx` measures the area beside the nav with `useSideBySide(BATCH_SECTION_FLOOR_PX)` (`components/chrome/sideBySide.ts`, moved from `features/restock/`; floor 701 = the Batch table's narrowest in English 651 + the card's 50; Indonesian 607) instead of the viewport's `xl`; below it the stacked layout (Cross and the derived figures under Batch). 1440 + the sidebar: stacked, no horizontal scroll; 1440 alone, 1920 + sidebar: beside. The Batch table sits in a scroll box (`pd-batch-scroll`) that never scrolls at a desktop width |
| tests | stories `pages/product-detail/stories/Expiry.stories.tsx` (4: 1440 + sidebar below with each expiry, 1920 + sidebar beside, the sidebar closing, phone); e2e `the_expiry_is_read_off_the_box.spec.ts` (the owning team's page reads *20 hari lagi* and —; 1440 with the app's sidebar: side cards below, no horizontal scroll) |

## 2026-11-15 — goods in transit on the product screens

| | |
| --- | --- |
| [in-transit-is-its-own-figure-beside-siap-and-dikirim](../../technical/frontend/products_decision.md#in-transit-is-its-own-figure-beside-siap-and-dikirim) | **built** — the figure is live from `OwnerStockByIds` / `OwnerStockStat`'s `in_transit_qty` + `in_transit_value` ([rpc.md](../../services/inventory_service/rpc.md#in-transit)): the list's *Dalam transfer* column after Dikirim (`ProductsTable` `InTransitCell`, value on hover), the phone block's fact beside Dikirim (value inline), the stat tile after Dikirim (`ProductStats`, testid `products-in-transit-stock`), the product page's highlight *+N pcs dalam transfer* and the Per Gudang Overview row `pd-overview-row-inTransit` (*menuju <gudang>* under a lens). Under a lens: the RECEIVING warehouse's |
| [the-in-transit-column-shows-while-any-is-in-transit](../../technical/frontend/products_decision.md#the-in-transit-column-shows-while-any-is-in-transit) | **built** — `ProductsTable inTransitColumn` = the strip's units for the same team + lens `> 0` (`pages/products/index.tsx`); at zero the list is today's eight columns. Tile, phone fact and product page always show (0 pcs). The archive has no strip and keeps today's columns (build default). The Storybook switch `features/products/inTransitPrototype.tsx` is deleted |
| stub | `.storybook/productStub.ts` `IN_TRANSIT_SAMPLE` (team 15: 700 3 pcs Pusat → Cabang, 702 8 pcs Cabang → Pusat) and `transfersInTransitForStory(...lines)` — none = nothing in transit; reset per story |
| tests | stories `pages/products/stories/InTransit.stories.tsx` (7: the column, no column, tile, phone, phone at 0, the receiver's lens, the sender's lens without a column), `pages/product-detail/stories/InTransit.stories.tsx` (3), `Header.stories.tsx` *Card strip* now six tiles; e2e `the_goods_in_transit.spec.ts` (own team, two warehouses: no transfer → no column, 0 pcs; shipped → column, tile, 390 px fact, product page; receiver's lens yes, sender's no; accepted → 0, column gone) |

## 2026-11-14 — the product list's Kunci and Umur stok filters

| | |
| --- | --- |
| [lock-and-stock-age-filter-ahead-of-the-contract](../../technical/frontend/products_decision.md#lock-and-stock-age-filter-ahead-of-the-contract) | **built** — `ProductListFilter.lock` (enum `ProductLockFilter`: MODE_OPEN / MODE_MINIMUM / MODE_ALWAYS / LOCKED_NOW), `stock_age_min_days`, `ProductListRequest.stock_warehouse_id` (the lens the age reads). `ProductList` narrows before its count and page; `ProductDiscover` refuses both (InvalidArgument). Flow, semantics and perf: [rpc.md](../../services/product_service/rpc.md#the-lists-kunci-and-umur-stok--narrowed-through-inventory-built-2026-11-14) |
| the seam | `product_v1.StockNarrower` (4th `NewService` dep) ← `cmd/app_development/product_stock_narrower.go` ← inventory plain functions `ClosedByMinimum` (candidates of any teams — reusable by Discover's lock filter) and `ProductIDsAgedSince` |
| [a-minimum-closes-only-under-it](../../technical/frontend/products_decision.md#a-minimum-closes-only-under-it) | LOCKED_NOW applies the same `<` on the server, over every warehouse; at exactly the minimum a product is not listed |
| [the-dates-read-as-ages](../../technical/frontend/products_decision.md#the-dates-read-as-ages) | the age filter reads the column's own oldest READY batch, in the lens; nothing on a shelf never matches |
| the screen | `pages/products` sends both picks; its ⚠ marks, `pending.ts` and `NotImplementedSummary` are gone (i18n `products.pending.*` removed); stub `productStub.ts` narrows the same way, requests recorded in `.storybook/productListScenario.ts` |
| tests | Go: `inventory_v1/closed_by_minimum_test.go`, `aged_product_ids_test.go`, `product_v1/product_list_test.go` (+6), `product_discover_test.go` (+1), `cmd/app_development/product_stock_narrower_test.go` (every pick, q/status/lens combinations, at-minimum, empty shelf, two teams); perf `product_list_filters_perf_test.go`; stories `pages/products/stories/Filters.stories.tsx` (5 new); e2e `the_product_list_filters.spec.ts` (each lock way; the age on its edge — no RPC back-dates a batch) |
| still open | Discover's filters (Gudang, Stok siap, Harga cross, Kunci, Kategori) — scoping phases B4/B5/F2 |

## 2026-11-02 — archive, delete, and the product code

| | |
| --- | --- |
| [a-used-product-is-archived-never-deleted](../../business/product/context_decision.md#a-used-product-is-archived-never-deleted) | `ProductArchive` / `ProductUnarchive` / `ProductDelete` (product `00007`, `archived`). Delete asks first whether anything used the product (`ProductHistory` — inventory's ledgers and selling's orders, through `cmd/app_development/product_history.go`) and whether a bundle holds it; a used product is archived instead. The list's Archived tab and the detail's actions; the writes stay the selling team's (`product_writes_selling_only_test`) |
| [the-field-is-product-code-composed-on-write](../../business/product/context_decision.md#the-field-is-product-code-composed-on-write) | product `00008`, selling `00032`, inventory `00033`: `sku` → `product_code`, composed `<team_code>-<part>` on write (`product_code.go`, the team code asked of team_service — `product_team_codes.go`); `san product recompose-codes` rewrites them after a team code changes ([san.md](../../tools/san.md)). About 110 TypeScript files renamed |
| [the-code-is-composed-from-the-team-code](../../business/product/context_decision.md#the-code-is-composed-from-the-team-code) | the same build |

```sh
go test ./backend/services/product_service/... ./backend/cmd/app_development/...
```
