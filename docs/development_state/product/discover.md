# Development state — product discover

> 🔀 **2026-12-10 — the division is real: Discover's chips and badges, the detail's badges** (backlog #343, built live
> after the owner's accept of the prototype, owner A 2026-12-10 — Umum carries its teal badge; [a-research-team-marks-its-research-products](../../technical/frontend/products_decision.md#a-research-team-marks-its-research-products)):
> the chips are (Semua) (Prioritas) (Riset) (Umum), every one ProductDiscoverRequest.division; the default (no `division`
> in the URL) is Prioritas while any team is priority (`usePriorityTeamIds`, read beside the grid's), else Semua. A card's
> badges are its row's `divisions`; the detail derives them with `features/products/division.ts` `divisionsOf` from the
> owner's TeamByIds and the row's new `research` (ProductRowItem.research = 15). Both `pending.ts` files are DELETED, with
> `sampleDivision`. Stories `Pages/Products/DiscoverProducts/Division`, `…/Cards` (`ACardCarriesBothBadges`,
> `AMarkOutsideAResearchTeamReadsNoRiset`), `Pages/Products/DiscoverProductDetail/Badges`.
>
> 🔀 **2026-11-27 — the detail's Produk Turunan is real** (backlog #140;
> [produk-turunan-is-the-return-map](../../business/product/context_decision.md#produk-turunan-is-the-return-map)):
> `TeamReturnConfigurationService.ProductDerivedList` (selling) reads the return maps both ways across teams — *Turunan
> dari* the maps landing on this product, *Turunannya* every team's map from it — named with ProductByIds, TeamByIds and
> DiscoverStockByIds, the same `DerivedSection` as the product's own page ([context.md](context.md)); selling 00056 indexes
> both columns. `derivedSample.ts` is gone. `pending.ts` left: `division`.

> 🔀 **2026-11-21 — the detail's Keluar Masuk Harian tab is real** (backlog #114;
> [the-discover-detail-has-the-warehouse-zone](../../technical/frontend/products_decision.md#the-discover-detail-has-the-warehouse-zone),
> [stock-history-is-everyones](../../technical/frontend/products_decision.md#stock-history-is-everyones)): `InventoryService.ProductDailyMoves`, the same shared
> tab as the product's own page ([context.md](context.md)) — the owner's last fourteen days from the daily fold, in the
> card's warehouse lens, units only. ⚠ Which movements are Masuk and which Keluar is HELD (owner's Q2; built as A).
> `pending.ts` left: `division`, `derived`. Stories `AnotherTeamsDaysAreReal`, `AnotherTeamsDaysFollowThePicker`.

> 🔀 **2026-11-21 — the detail's Pemasok tab is real** (backlog #112;
> [the-supplier-tab-names-the-store](../../technical/frontend/products_decision.md#the-supplier-tab-names-the-store),
> [the-discover-detail-has-the-warehouse-zone](../../technical/frontend/products_decision.md#the-discover-detail-has-the-warehouse-zone)):
> `InventoryService.ProductSupplierGoods`, the same shared tab as the product's own page ([context.md](context.md)), in
> the card's warehouse lens, never a cost here (the server sends the last cost to the owning team only, and the page
> draws none even then). `pending.ts` left: `division`, `derived`, `daily`. Stories `AnotherTeamsSuppliersShowNoCost`,
> `TheSuppliersFollowThePicker`, `YourOwnProductsSuppliersShowNoCostHere`.

> 🔀 **2026-11-16 — the detail's gallery and another team's Riwayat Stok are real** (backlog #69; decisions
> [the-discover-detail-shows-no-markup](../../technical/frontend/products_decision.md#the-discover-detail-shows-no-markup),
> [stock-history-is-everyones](../../technical/frontend/products_decision.md#stock-history-is-everyones)).
>
> | | |
> | --- | --- |
> | gallery | `ProductByIdsDataType.IMAGES` — each asked product's pictures, ordered, nothing else; refused to a warehouse role (Discover's rule) by a handler narrowing. The page reads it alone (`useDiscoverGallery`) and keeps the record's cover while it loads or if it fails. *Hanya sampul* (`discoverDetail.coverOnly`) and the `gallery` mark are gone; thumbnails `discover-detail-thumb-<i>` |
> | history | `InventoryService.DiscoverStockHistory` — the owner's batch ledger for any selling team (Discover's policy, `NO_SIDE_EFFECTS`), `DiscoverMovement` = id, product, warehouse, kind, delta, balance, time; never price/value/batch/reason/ref/person; price corrections left out. `DiscoverHistorySection` (`features/products/HistorySection.tsx`, shared `LedgerView` with the owner's `HistorySection`), section testid `dd-history`. `historySample.ts`, `SampleHistorySection` and the `history` mark are gone; the own product keeps `OwnerStockHistory` |
> | pending.ts | left: `division`, `derived`, `suppliers`, `daily` |
> | tests | Go: `product_by_ids_images_test.go` (3), `discover_stock_history_test.go` (6); perf `product_by_ids_images_perf_test.go`, `discover_stock_history_perf_test.go` ([inventory rpc.md](../../services/inventory_service/rpc.md#another-teams-stock-history--discoverstockhistory-built-2026-11-16), [product rpc.md](../../services/product_service/rpc.md#the-discover-details-gallery--productbyids-images-slice-built-2026-11-16)). Stories: Info `AnotherTeamsWholeGallery`, `ARefusedGalleryKeepsTheCover`; Warehouse `AnotherTeamsHistoryIsShown` (now real), `AnotherTeamsHistoryFollowsThePicker`, `YourOwnHistoryIsTheOwnersLedger`. Stub: `productByIds` honours `dataRequest` (IMAGES), `discoverStockHistory` (productStub), calls in `productListScenario` |

> 🔀 **2026-11-14, later — Discover phase 2: Gudang, Stok siap, Harga cross and Kategori are real; the detail's figures too**
> (scoping B5 + F2; decisions
> [discovers-warehouse-keeps-ready-stock-there](../../technical/frontend/products_decision.md#discovers-warehouse-keeps-ready-stock-there),
> [discover-ranges-are-picked](../../technical/frontend/products_decision.md#discover-ranges-are-picked),
> [a-cross-band-keeps-a-range-that-touches-it](../../technical/frontend/products_decision.md#a-cross-band-keeps-a-range-that-touches-it),
> [a-picked-branch-keeps-its-whole-subtree](../../technical/frontend/categories_decision.md#a-picked-branch-keeps-its-whole-subtree)).
>
> | | |
> | --- | --- |
> | Gudang | `ProductDiscoverRequest.warehouse_id` (11) keeps the products with READY units (`stock_count > 0`) in that warehouse now — any team's, matched on owner AND id; the page passes the same warehouse to `DiscoverStockByIds`, so every card reads that warehouse. The lock badge still reads every warehouse |
> | Stok siap | `ready` (12, `DiscoverReadyRange`): ready units — the Gudang's, else every warehouse summed — in [min, max], both ends included, no max = open (the top band, and a typed max held at the ceiling, are sent open — the build's default). A range from 0 with no Gudang and no cross band asks the OPPOSITE set (ready above max) and drops it, so never-stocked products stay (Kosong, 0–10) |
> | Harga cross | `cross_price` (13, `DiscoverPriceRange`): kept when cross_min ≤ max AND cross_max ≥ min, both ends included, where cross = cost + cost × bps ÷ 10 000 over the batches holding units in the Gudang (or every warehouse) — DiscoverStockByIds' own figure. Inventory hands back each product's cost spread pre-cut by the band (in-process only); product_service applies its own markup in its page statement. Nothing ready = no cross price = never kept by any band |
> | Kategori | `category_id` (14): the picked node and everything below it, read once per request from category_service's tree (`category_v1.SubtreeIDs`, recursive CTE) through the new `CategoryTree` seam (5th `product_v1.NewService` dep) and bound on `products.category_id`; any node may be picked. It narrows Kunci's candidates too |
> | seams | `StockNarrower.ShelvedProducts` / `ProductsReadyAbove` → `inventory_v1.ShelvedProducts` / `ProductsReadyAbove` (plain functions, `cmd/app_development/product_stock_narrower.go`); `CategoryTree.SubtreeIDs` → `cmd/app_development/product_categories.go`. ONE ask of the shelves per request, one count + page statement ([product rpc.md](../../services/product_service/rpc.md#discovers-gudang-stok-siap-harga-cross-and-kategori--narrowed-through-the-seams-built-2026-11-14)) |
> | the detail | another team's **cross price** (Info, Harga per Gudang, the Overview's lens) and **on its way** (Info, Overview) come from `DiscoverStockByIds` — once for every warehouse, once per warehouse (`useDiscoverStockByWarehouse`) — the card's own read, so a card and its detail never disagree; the team's own product keeps its owner figures. `discoverSample.ts` lost `sampleStock`, `sampleOngoingAt`, `sampleCostRange`, `sampleWarehouseCross`; `discoverPriceOf` became `ownPriceOf` |
> | pending.ts | Discover: `warehouse`, `category`, `stock`, `crossRange` GONE — left `division` (dropped) and `divisionBadge` (sample). Detail: `ongoing`, `crossPrice` GONE |
> | tests | Go: `product_discover_test.go` (+9, seams faked: pair match, complement, exact markup test and cut, subtree, readers), `inventory_v1/discover_shelf_narrowing_test.go` (3), `category_v1/subtree_test.go` (1), `cmd/app_development/product_discover_filters_test.go` (7 over real batches: band ends, open top, Kosong keeps the never-stocked, a straddling range, the warehouse changes figures and filters, subtree, two teams, no cost in any answer); perf `discover_filters_perf_test.go`. Stories: Filters (+5, `EveryGapIsMarked` now the division only); detail Info (+1), Price (+1). Unit: `ranges.test.ts`. e2e: `the_discover_cards.spec.ts` (+5) |

> 🔀 **2026-11-14 — Discover phase 1: real card figures, the card's lock, Kunci** (scoping B4 + Kunci; decisions
> [a-discover-card-shows-its-stock](../../technical/frontend/products_decision.md#a-discover-card-shows-its-stock),
> [discover-shows-the-cross-price](../../technical/frontend/products_decision.md#discover-shows-the-cross-price),
> [a-discover-card-says-locked-as-the-title-does](../../technical/frontend/products_decision.md#a-discover-card-says-locked-as-the-title-does),
> [discover-filters-by-lock](../../technical/frontend/products_decision.md#discover-filters-by-lock),
> [a-minimum-closes-only-under-it](../../technical/frontend/products_decision.md#a-minimum-closes-only-under-it)).
>
> | | |
> | --- | --- |
> | cards | every card's ready / on its way / cross price are REAL — `InventoryService.DiscoverStockByIds`, ONE call per page inside `useDiscoverProducts` (beside OwnerStockByIds, which still gives the team's own cost). The cross price is the server's (cost × markup per ready batch, MIN–MAX); the cost is never sent ([inventory rpc.md](../../services/inventory_service/rpc.md#discovers-card-figures--discoverstockbyids-built-2026-11-14)) |
> | lock badge | `DiscoverBadges totalReady` = the read's `total_ready_qty` (every warehouse): **Dikunci** / **Terkunci · Min N pcs** (total `<` minimum) / **Min N pcs** — the title badge's |
> | Kunci | `ProductListFilter.lock` `CLOSED` (Terkunci) / `ORDERABLE` (Terbuka), narrowed before ProductDiscover's count and page through the `StockNarrower` seam (`ClosedByMinimum`, every team's candidates in one ask) ([product rpc.md](../../services/product_service/rpc.md#discovers-kunci--narrowed-through-inventory-built-2026-11-14)) |
> | pending.ts | `cardStock`, `crossPrice`, `lockFilter` GONE; left: `warehouse`, `division`, `category`, `stock`, `crossRange` (dropped), `divisionBadge` (sample) |
> | Gudang | the read takes `warehouse_id` and the hook a `warehouseId`, but the page sends 0 until the Gudang filter is built (phase 2, `discovers-warehouse-keeps-ready-stock-there`) — ✅ built in phase 2 (above) |
> | ⚠ the detail | `/products/discover/:id` still shows another team's cross price and on-its-way as samples (its `crossPrice`, `ongoing` marks) — a card and its detail can now differ for another team's product until the detail reads DiscoverStockByIds too — ✅ real in phase 2 (above) |
> | tests | Go: `discover_stock_by_ids_test.go` (4), `product_discover_test.go` (Kunci ×5), `product_list_test.go` (refuses Discover's values), `cmd/app_development/product_discover_lock_test.go` (real wiring: exactly at the minimum, two teams); perf `discover_cards_perf_test.go`. Stories: Cards `AnotherTeamsFiguresAreReal`, `TheThreeLockBadges`; Filters `KunciNarrowsTheGrid` (+ `EveryGapIsMarked`, `TheLockFilterIsOpenOrLocked` updated). e2e `the_discover_cards.spec.ts` (own teams) |

> 🔀 **2026-10-31, last** — [the-order-and-restock-start-on-the-page](../../technical/frontend/products_decision.md#the-order-and-restock-start-on-the-page):
> Buat Pesanan / Restok open `features/products/StartFormDialog` (warehouse with ready stock, quantity) before the form;
> the link carries `&qty=`, and both forms seed the line at it.

> 🔀 **2026-10-31, later** — [a-product-page-opens-the-order-and-restock-forms](../../technical/frontend/products_decision.md#a-product-page-opens-the-order-and-restock-forms):
> product page Buat Pesanan + Restok, discover detail Buat Pesanan (disabled with reason when locked / minimum in force /
> archived). They open `/orders/new` and `/inventories/restock/new` with `?product=` (+ `&warehouse=`) — both forms read
> it via `features/products/presetProduct.ts` and return via `cameFrom`. Story helper: `markerWithSearch` (pageStory).
> [the-product-history-names-the-transaction](../../technical/frontend/products_decision.md#the-product-history-names-the-transaction):
> `MovementTable wording="transaction"` + `transactionLabel` on both product pages' Riwayat Stok. Discover's Riwayat Stok
> has no Batch column ([the-discover-history-names-no-batch](../../technical/frontend/products_decision.md#the-discover-history-names-no-batch)).

> 🔀 **2026-10-31** — [the-overview-says-the-cross-range](../../technical/frontend/products_decision.md#the-overview-says-the-cross-range):
> the detail's Per Gudang Overview is Siap · Dikirim · Harga cross (lens); Umur stok, the `age` mark and
> `sampleStockAgeDays` are gone.

> 🔀 **2026-10-30, after that** — [the-lock-is-the-title-badge](../../technical/frontend/products_decision.md#the-lock-is-the-title-badge):
> the detail has NO Penjualan Tim Lain card; `DiscoverBadges` takes `totalReady` and a minimum in force reads
> *Terkunci · Min N pcs*. [stock-history-is-everyones](../../technical/frontend/products_decision.md#stock-history-is-everyones):
> another team's Riwayat Stok shows `SampleHistorySection` rows (`historySample.ts`, ending at the real shelf), ⚠ `history`
> now `sample`. Sections: Info · Produk Turunan · Harga per Gudang · Per Gudang.

> 🔀 **2026-10-30, latest — the detail gets the product page's Per Gudang card**
> ([the-discover-detail-has-the-warehouse-zone](../../technical/frontend/products_decision.md#the-discover-detail-has-the-warehouse-zone),
> [the-supplier-tab-names-the-store](../../technical/frontend/products_decision.md#the-supplier-tab-names-the-store)).
> Sections: Info · Penjualan Tim Lain · Produk Turunan · **Harga per Gudang** (the per-warehouse table, its own section,
> never lensed) · **Per Gudang** (picker + tabs Overview · Pemasok · Keluar Masuk Harian · Riwayat Stok, no Harga Modal).
> Pemasok is ONE shared tab on both product pages (`features/products/SuppliersSection` + `supplierSample.ts` — real
> suppliers/stores/links, invented link to the product and figures): Toko pemasok = name (opens `uri` in a new tab) with
> the marketplace badge under it; Modal terakhir only on the owner's page. Moved to `features/products/`: `WarehouseLens`,
> `DailySection` + `dailySample.ts`, `HistorySection`. Deleted: `product-detail/sampleMock.ts`,
> `product-discover-detail/sampleSuppliers.ts`, `SuppliersList`. Marks: division, gallery, ongoing, crossPrice, derived,
> age, suppliers, daily (sample), history (missing — another team's ledger).

> 🔀 **2026-10-30, last — Per Gudang says ready and price** ([each-warehouse-says-ready-and-its-price](../../technical/frontend/products_decision.md#each-warehouse-says-ready-and-its-price)):
> columns Gudang · **Siap** · **Harga cross** (own product: + cost under it, real via `useOwnerStockByWarehouse`; another
> team's: ⚠ `sampleWarehouseCross`). *Bisa Anda ambil* and the `canTake` mark are GONE. Stub: `stockAvailability` answers
> team 15's catalogue from its batches (`shelfSample`).

> 🔀 **2026-10-30, later — the owner's review of the detail** ([the-discover-detail-shows-no-markup](../../technical/frontend/products_decision.md#the-discover-detail-shows-no-markup)):
> no markup percentage (Penjualan Tim Lain = the lock alone); the owner row is **Tim** + the name; the pictures are the
> shared `ProductGallery` (cover only, ⚠ `gallery`); **Produk Turunan** (`DerivedSection` + `derivedSample.ts`, moved to
> `features/products/`) beside Penjualan Tim Lain, ⚠ `derived`. The detail row below is read with these changes.

> 🔀 **2026-10-30 — the DETAIL takes the product page's shape** ([the-discover-detail-is-the-product-page](../../technical/frontend/products_decision.md#the-discover-detail-is-the-product-page)):
> title row + sticky bar, nav beside Info · Penjualan Tim Lain · Per Gudang · Pemasok ⚠; the card's badges and cross
> price on it. Frontend only. The product page's title row, sticky logic, `FigureRows` and `StockHighlight` moved to
> `features/products/` (+ `lib/useStickyTitle.ts`) and the product page reads them; the discover page's `division.ts`,
> `sampleMock.ts` (→ `discoverSample.ts`, + `discoverPriceOf`) and `DiscoverBadges` moved there too. The rows below
> marked *(2026-10-06)* describe the detail BEFORE this pass where they disagree.

> 🔀 **2026-10-30 — a locked product shows on Discover** ([a-locked-product-shows-on-discover](../../technical/frontend/products_decision.md#a-locked-product-shows-on-discover),
> on merging `frada`): `ProductDiscover.include_locked`, asked by the page alone; the `locked` mark is gone, `lockFilter`
> stays.

**Pass (2026-10-26):** the LIST was reworked — filters in a side panel, the division chips, the cross price on every
card. Frontend only; no RPC, proto or migration changed. Decisions:
[discover-filters-in-a-side-panel](../../technical/frontend/products_decision.md#discover-filters-in-a-side-panel),
[discover-opens-on-priority](../../technical/frontend/products_decision.md#discover-opens-on-priority),
[discover-shows-the-cross-price](../../technical/frontend/products_decision.md#discover-shows-the-cross-price).

| | |
| --- | --- |
| layout | `lg`+: shared `FilterPanel` (new, `components/chrome`) beside a width-filling grid; below `lg`: `FilterBar sheetBelow="lg"` (new prop) with the same `DiscoverFilterGroups` |
| real | search (debounced), `owner_team_id`, `exclude_own_team`, sort (newest / name / SKU) — `useDiscoverProducts` now spreads `listQuery` and batches `OwnerStockByIds` for the caller's OWN ids |
| pending (`pages/product-discover/pending.ts`) | `warehouse`, `division`, `category`, `stock`, `crossRange`, `lockFilter` — dropped; `crossPrice`, `cardStock`, `divisionBadge` — sample (`sampleMock.ts`); `locked` — missing |
| ⚠ contradiction | the owner's division is per product with three values; the proto's priority partition is a TEAM flag with two — the chips are NOT wired to `owner_team_ids` on purpose |
| shared helpers | `withMarkup` (lib/markup.ts), `formatRupiahRange` (lib/money.ts) replaced copies in ProductsTable, the product page and PriceSection; `readyStatus` (features/products/stockAge.ts) is the product page's and Discover's one stock rule |
| later the same pass | the card's stock, price, division and lock badges; stock and price as picked bands with **Atur sendiri**; the **Kunci** filter; the panel never past the window's foot and above the grid; a minimum closes AT the minimum (≤, `lockedByMinimumNow`; reversed 2026-10-31 to `<` by `a-minimum-closes-only-under-it`) — every decision from `a-discover-price-is-red-and-unlabelled` to `the-card-states-are-pinned-on-the-page` in products_decision.md |
| stories | `Pages/Products/DiscoverProducts` (the Default story carries a locked product — `patchProduct`; this stub's ProductDiscover does not leave locked products out), `Components/Chrome/FilterPanel`, `FilterChips/WithoutAll`·`WithIcons` |

## Next — backend (owner, 2026-10-30: *"iy"* to recording it)

What the screen is built ahead of, in the order a seller would feel it. Each is a server change, so none was made here.

| # | what | why it is the server's |
| --- | --- | --- |
| 1 | **ProductDiscover answers locked products** (owner's ask), with `cross_locked` and `reserved_stock` on the row so the card says **Dikunci** / **Min N pcs** | `product_discover.go` filters `cross_locked = false`. ⚠ The order form's product picker reads the SAME RPC and must keep leaving them out — so a request flag, e.g. `include_locked`, default false; Discover sets it, the picker does not |
| 2 | **Stock on a card, and the Stok / Gudang / Kunci filters** | ready and on-its-way stock per product is inventory_service's, and OwnerStockByIds answers only the caller's own goods; a PAGED list narrowed by stock needs ONE read joining product and stock (HARD RULE 3: an RPC, not a shared model) |
| 3 | **Another team's cross price**, and the Harga cross filter | another team's unit cost is not readable across teams — and who may see it is open in [product clarify](../../business/product/context_clarify.md) (*Awaiting*); the card shows the cross price only, never the cost |
| 4 | **Kategori filter** | ProductDiscover takes no category filter (product context_decision: a subquery, not a join, or the page count breaks) |
| 5 | **Prioritas · Riset · Umum** stored per product | not in the business context yet; replaces or sits beside the team-level `priority_product` — the business context decides |
| 7 | ~~**A product's stock history for any team**~~ ✅ built 2026-11-16 (`DiscoverStockHistory`) | every team may read it ([stock-history-is-everyones](../../technical/frontend/products_decision.md#stock-history-is-everyones)), but `OwnerStockHistory` filters by the caller's team — another team's product reads nothing, so the tab shows samples |
| 8 | ~~**Who supplies a product**~~ ✅ built 2026-11-21 (`ProductSupplierGoods`) | the Pemasok tab, both pages — the owner's restock batches grouped per supplier and store |
| 9 | ~~**A product's days in and out**~~ ✅ built 2026-11-21 (`ProductDailyMoves`) | the Keluar Masuk Harian tab, both pages — the owner's daily fold, Sisa read back from today's stock; ⚠ Masuk/Keluar HELD (owner's Q2) |
| 6 | **The reserve check on an order at exactly the minimum** | the screens close a product AT its minimum (≤); the business context opens it there (`<`) — [product clarify Q13](../../business/product/context_clarify.md#question). Whatever enforces the reserve on an order follows the answer |

**Pass (2026-10-06):** the discover page got its Storybook, and a separate **discover product detail**
(`/products/discover/:productId`): another team's product, read by a selling team deciding whether to sell
it. Frontend only — no RPC, proto or migration changed. Nothing here is in a `_clarify.md` or a
`_decision.md` yet; the two undecided figures point at questions already open in
[product/context_clarify.md](../../business/product/context_clarify.md).

## What exists

| | |
| --- | --- |
| list | `pages/product-discover` — a grid of `ProductCard`; **each card is now a link** to the discover detail (`discover-open-<sku>`) |
| detail | `pages/product-discover-detail` — the product page's shape: `ProductTitleRow` (name, the card's `DiscoverBadges`, Arsip, SKU; **Buka di Produk Saya** on an own product) + `ProductStickyStrip`; `SectionNav` beside `Section`s from `sections.ts` — **Info** (cover, `StockHighlight` = every shelf summed, `FigureRows`: owner · category · cross price · cost on an own product, description; a locked/archived warning in the highlight's place), **Penjualan Tim Lain** (markup, read-only `ProductLockControl`), **Per Gudang** (`WarehouseStock`: on shelf, you can take; blocks on a phone; *not offered* when locked/archived), **Pemasok** (`SuppliersList`, blocks on a phone) |
| reads | `useDiscoverProduct` (`ProductByIds` + `CategoryList`) · `useTeamsByIds` (`TeamByIds`, referenceQuery) · `useAvailabilityByWarehouse` (`StockAvailability`, **one call per warehouse**) · `useProductActivity` on the caller's OWN product only (real cost and on-its-way) |
| shared | `features/products/`: `ProductTitleRow`, `FigureRows`, `StockHighlight`, `DiscoverBadges`, `division.ts`, `discoverSample.ts`; `lib/useStickyTitle.ts`. `RecordField` (`Field`, `Stat`) was DELETED with its story — the discover detail was its last reader |
| stories | `Pages/Products/DiscoverProducts` · `Pages/Products/DiscoverProductDetail` (19 — `TheOwnersPageShape`, `TheCrossPriceIsTheCards`, `TheCardsBadgesAreOnTheTitle`, `TheReadyFigureIsTheShelvesSummed`, … and `Mobile`) |
| e2e | `e2e/product/product_selling_wants_to_manage.spec.ts` "Discover" test clicks through to the detail and finds its Per Gudang section (`dd-section-warehouse`) |
| stub | `stockAvailability` now answers per warehouse — only `WAREHOUSE_ID` (11) holds the fixture stock |

## Why ProductByIds, not ProductDetail

`ProductDetail` filters `team_id = caller` (`product_detail.go:37`), so any other team's product is
NotFound. `ProductByIds` resolves an id whoever owns it — at the cost of the **gallery** (a by-ids row
carries only the cover).

## Pending on the screen (`pages/product-discover-detail/pending.ts`)

| id | kind | blocked on |
| --- | --- | --- |
| ~~`division`~~ | ✅ real 2026-12-10 | derived from the owner's marks (TeamByIds) and ProductRowItem.research by `divisionsOf` (#343) — `pending.ts` DELETED |
| ~~`gallery`~~ | ✅ real 2026-11-16 | ProductByIds' IMAGES slice — mark gone |
| ~~`ongoing`~~ | ✅ real 2026-11-14 | DiscoverStockByIds (every warehouse and each), the card's read — mark gone |
| ~~`crossPrice`~~ | ✅ real 2026-11-14 | DiscoverStockByIds' cross range, per warehouse too; the cost never sent — mark gone |
| ~~`derived`~~ | ✅ real 2026-11-27 | ProductDerivedList — the return maps both ways across teams (#140) — mark gone |
| ~~`suppliers`~~ | ✅ real 2026-11-21 | ProductSupplierGoods — the owner's restock batches per supplier and store, in the lens; no cost here — mark gone |
| ~~`daily`~~ | ✅ real 2026-11-21 | ProductDailyMoves — the owner's last fourteen days from the daily fold, in the lens; units only — mark gone |

## Not built / worth a decision

- **No action on the detail** for another team's product — nothing like *Use in an Order*; the only action is *Buka di
  Produk Saya* on the caller's own. What a borrower does next is not specified.
- ⚠ **Stub limit**: `stockAvailability` holds stock for products 71–74 only, so a story's own product with real costs
  (team 15's catalogue) would read *0 pcs siap* beside real figures — the `YourOwnProduct` story uses Beras (74), whose
  cost was never recorded, so its prices read "—".
- **The per-warehouse fan-out** is N `StockAvailability` calls (N = warehouses). Fine at a handful; a
  product-across-warehouses read would make it one.
- The **reserve applies to the owner's own product** on this page too — consistent with the owner detail's
  "never offered for sale", not settled for cross lines.
- ⚠ **`sampleSuppliers.ts` imports `features/suppliers/discover.ts`** — the supplier discover sample, written by
  the supplier pass. ✅ That search is a real read since 2026-10-07 (`EVERY_TEAM`), but the product side still needs
  its own read (product → channels), which waits on a store per restock line — the suppliers stay sample.
