import type { ProductDivision, ProductLockFilter } from "../src/gen/warehouse/product/v1/product_pb";

// THE PRODUCT LIST'S REQUESTS, as the stub received them. The lock and the stock's age are the SERVER's filters
// (lock-and-stock-age-filter-ahead-of-the-contract), applied before its count and page — so a story asserts the screen
// SENT them, not only that the rows narrowed. Its own module, beside productScenario, so a story imports it without
// pulling the whole stub transport into the app's type check (and productStub can import it without a cycle). Reset per
// story by productStub's resetProductStub, from preview.tsx.
export interface ProductListCall {
  teamId: bigint;
  q: string;
  lock: ProductLockFilter;
  stockAgeMinDays: number;
  stockWarehouseId: bigint;
  /** The page size asked — the headline's count asks for 1 row, the table for a page. */
  limit: number;
}

export const productListCalls: ProductListCall[] = [];

// DISCOVER'S REQUESTS — the grid's ProductDiscover (its Kunci is the server's filter, discover-filters-by-lock) and the
// cards' DiscoverStockByIds (one call per page, every id on it). Reset with the list's.
export interface ProductDiscoverCall {
  /** The search word as sent (`filter.q`) — "" for none: a story counts the reads one typed word asked (#483). */
  q: string;
  lock: ProductLockFilter;
  includeLocked: boolean;
  limit: number;
  /** Gudang, Kategori, Stok siap and Harga cross as sent — 0n / undefined when not picked. */
  warehouseId: bigint;
  categoryId: bigint;
  ready?: { min: bigint; max?: bigint };
  crossPrice?: { min: number; max?: number };
  /** The division chip as sent (ProductDiscoverRequest.division) — UNSPECIFIED is Semua. */
  division: ProductDivision;
}

export interface DiscoverStockCall {
  productIds: bigint[];
  warehouseId: bigint;
}

export const productDiscoverCalls: ProductDiscoverCall[] = [];
export const discoverStockCalls: DiscoverStockCall[] = [];

// PRODUCTUPDATE'S REQUESTS, whole, as the stub received them — what a story reads back to pin that an in-place edit (the
// product page's Riset switch, a-research-team-marks-its-research-products) sent its one field and left every other
// optional field ABSENT (`undefined` — an unset proto3 `optional` never arrives as a default). Reset with the list's.
export const productUpdateCalls: Record<string, unknown>[] = [];

// THE DISCOVER DETAIL'S OTHER TWO READS of another team's product — its stock history (DiscoverStockHistory, the lens and
// page asked; stock-history-is-everyones) and its gallery (ProductByIds' IMAGES slice, the-discover-detail-shows-no-
// markup). Reset with the list's.
export interface DiscoverHistoryCall {
  teamId: bigint;
  productId: bigint;
  warehouseId: bigint;
  page: number;
}

export const discoverHistoryCalls: DiscoverHistoryCall[] = [];
export const productImagesCalls: { teamId: bigint; ids: bigint[] }[] = [];

// PEMASOK'S READ — ProductSupplierGoods, on both product pages (the-supplier-tab-names-the-store): which team asked, about
// which product, in which warehouse lens and page. Reset with the list's.
export interface ProductSupplierCall {
  teamId: bigint;
  productId: bigint;
  warehouseId: bigint;
  page: number;
}

export const productSupplierCalls: ProductSupplierCall[] = [];

// KELUAR MASUK HARIAN'S READ — ProductDailyMoves, on both product pages (the-warehouse-zone-is-tabs): which team asked,
// about which product, in which warehouse lens. Reset with the list's.
export interface ProductDailyCall {
  teamId: bigint;
  productId: bigint;
  warehouseId: bigint;
}

export const productDailyCalls: ProductDailyCall[] = [];

export function resetProductListCalls() {
  productListCalls.length = 0;
  productDiscoverCalls.length = 0;
  productUpdateCalls.length = 0;
  discoverStockCalls.length = 0;
  discoverHistoryCalls.length = 0;
  productImagesCalls.length = 0;
  productSupplierCalls.length = 0;
  productDailyCalls.length = 0;
}
