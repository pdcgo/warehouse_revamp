import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { ConnectError } from "@connectrpc/connect";
import {
  categoryClient,
  inventoryClient,
  orderClient,
  productClient,
  stockRestockClient,
  teamReturnConfigurationClient,
} from "../../api/clients";
import { key, listQuery, referenceQuery } from "../../api/queryClient";
import { CommonSortType } from "../../gen/warehouse/common/v1/list_pb";
import {
  type MovementKind,
  WarehouseProductSearchDataType,
  type WarehouseProductSearchItem,
  type WarehouseProductSearchResponse,
} from "../../gen/warehouse/inventory/v1/inventory_pb";
import { ProductCategoryDeletedSchema, ProductListDataType, ProductLockFilter, ProductRowSort, ProductStatus } from "../../gen/warehouse/product/v1/product_pb";
import type { SortState } from "../../components/chrome/SortableHeader";
import { teamsByIdsQuery } from "../teams/queries";
import {
  activityFromByIds,
  batchesFromList,
  derivedFromMaps,
  derivedProductIds,
  discoverMovementData,
  discoverMovementsFromList,
  discoverStockFromResponse,
  divisionsFromList,
  imagesFromByIds,
  layersFromList,
  movementsFromList,
  ownerBatchData,
  ownerLayerData,
  ownerMovementData,
  ownerStockFromByIds,
  productByIdsRowData,
  productImagesData,
  productListRowData,
  productDailyFromList,
  productDailyMovesData,
  productSupplierGoodsData,
  productSuppliersFromList,
  productsFromByIds,
  productsFromList,
} from "./adapt";
import type { DerivedProducts, DiscoverStockRow, OwnerStockRow, ProductActivityRow } from "./adapt";
import { type Division, protoDivision } from "./division";
import { withCorrections } from "../inventory/priceChange";

// The product screens' reads (#176). Hooks live beside their screens, per api/queryClient.ts.

interface ProductListArgs {
  teamId: bigint | undefined;
  q: string;
  page: number;
  pageSize: number;
  /** Which half of the catalogue — the ACTIVE tab or the ARCHIVED one. Defaults to ACTIVE. */
  status?: ProductStatus;
  /**
   * The warehouse LENS (0n = all). It restates the stock figures (OwnerStockByIds reads it), and it is the building the
   * stock's AGE is read in when an age is picked (`stockWarehouseId`, the-dates-read-as-ages) — never a row filter on
   * its own. Two lenses are two different answers that must never share a cache entry.
   */
  warehouseId?: bigint;
  /** `null` = the list's own order, newest first; otherwise by name, A to Z or back (the server sorts). */
  sort?: SortState<ProductSortKey> | null;
  /**
   * THE LOCK — one of its three ways, or the minimums closing a product now (one-lock-three-ways,
   * lock-and-stock-age-filter-ahead-of-the-contract). Narrowed on the server, before its count and page.
   */
  lock?: ProductLockPick;
  /** THE STOCK'S AGE — at least this many whole days on a shelf (the-dates-read-as-ages). Narrowed on the server. */
  minStockAgeDays?: number;
  /**
   * THE TAG FILTER — products carrying ANY of these product tags (the-team-code-and-product-tags-prototype-is-accepted).
   * Narrowed on the server inside the list's one count and page (`tag_ids`); empty = any tag or none.
   */
  tagIds?: bigint[];
}

/** The list's Kunci picks: the three ways of the lock, and "a minimum in force right now". */
export type ProductLockPick = "open" | "min" | "always" | "lockedNow";

const LOCK_FILTER: Record<ProductLockPick, ProductLockFilter> = {
  open: ProductLockFilter.MODE_OPEN,
  min: ProductLockFilter.MODE_MINIMUM,
  always: ProductLockFilter.MODE_ALWAYS,
  lockedNow: ProductLockFilter.LOCKED_NOW,
};

/** The column the product list sorts from its heading — the one the contract orders the catalogue by that the row shows first. */
export type ProductSortKey = "name";

const SORT_COLUMN: Record<ProductSortKey, ProductRowSort> = { name: ProductRowSort.NAME };

// The team's catalogue, with the stock and the sales behind each row.
//
// A WAREHOUSE never asks this: it owns no products, and its Products is what it holds — useWarehouseStock
// (a-warehouses-products-is-what-it-holds).
export function useProducts({
  teamId,
  q,
  page,
  pageSize,
  status = ProductStatus.ACTIVE,
  warehouseId = 0n,
  sort = null,
  lock,
  minStockAgeDays = 0,
  tagIds = [],
}: ProductListArgs) {
  return useQuery({
    // `status` is in the key because the two tabs are two different answers: caching the archived
    // page under the active one would show a dead SKU where the live catalogue belongs.
    queryKey: key.products(teamId, {
      q,
      page,
      pageSize,
      status,
      warehouseId: warehouseId.toString(),
      sort: sort ? `${sort.by}:${sort.dir}` : "",
      lock: lock ?? "",
      age: minStockAgeDays,
      tag: tagIds.map(String).join(","),
    }),
    ...listQuery,
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await productClient.productList({
        teamId: teamId!,
        filter: {
          q,
          status,
          lock: lock ? LOCK_FILTER[lock] : ProductLockFilter.UNSPECIFIED,
          stockAgeMinDays: minStockAgeDays,
          tagIds,
        },
        // The lens is the building the age is read in; the lock never reads it (a minimum reads every warehouse).
        stockWarehouseId: warehouseId,
        sort: sort
          ? {
              sortType: sort.dir === "asc" ? CommonSortType.ASC : CommonSortType.DESC,
              s: { case: "product", value: SORT_COLUMN[sort.by] },
            }
          : undefined,
        dataRequest: productListRowData(),
        page: { page, limit: pageSize },
      });

      const products = productsFromList(res.items, res.ids);
      const totalItems = Number(res.pageInfo?.totalItems ?? 0n);

      // The catalogue row carries no stock and no sales — those live in inventory_service and
      // selling_service, and each answers for the whole PAGE at once rather than per row. Two
      // batched by-ids calls, not forty: a per-row fetch is an N+1 that only shows itself once a
      // real catalogue is loaded.
      //
      // They run alongside each other because neither needs the other's answer, and they are
      // deliberately NOT their own useQuery: a row half-filled with stock and no dates (or the
      // reverse) is a flicker on every page change, and one entry means the three arrive together.
      if (res.ids.length === 0) {
        return { products, totalItems, stock: emptyStock, activity: emptyActivity };
      }

      const [stock, activity] = await Promise.all([
        inventoryClient.ownerStockByIds({
          teamId: teamId!,
          // 0n = every warehouse holding this team's goods; a chosen one restates every figure.
          filter: { productIds: res.ids, warehouseId },
        }),
        orderClient.orderProductActivityByIds({
          teamId: teamId!,
          filter: { productIds: res.ids },
        }),
      ]);

      return {
        products,
        totalItems,
        stock: ownerStockFromByIds(stock),
        activity: activityFromByIds(activity),
      };
    },
  });
}

// Shared empties, so a page with no rows still hands the table the same shape (and does not mint a
// new Map on every render for React to treat as a change).
const emptyStock: ReadonlyMap<string, OwnerStockRow> = new Map();
const emptyActivity: ReadonlyMap<string, ProductActivityRow> = new Map();
const emptyDiscoverStock: ReadonlyMap<string, DiscoverStockRow> = new Map();

// The catalogue's headline numbers, for the stat row that sits ABOVE the tabs.
//
// Its own query, deliberately: the stats are not the tab's. They describe the whole catalogue, so
// they must not move when you switch to Archived or type in the search box — which is exactly what
// would happen if the visible table's page were their source.
//
// It asks for one row of the GENERAL slice: all it wants is `page_info.total_items`, and the cheapest
// honest way to get a count from a list RPC is the smallest page of the narrowest slice.
//
// Three services answer it — the catalogue counts itself, inventory totals the stock behind it, and
// selling says when it last sold — so the three go out together and land as one entry. The warehouse
// lens narrows the STOCK half only: how many products you have, and when you last sold one, are not
// facts about a building.
export function useProductStats(args: { teamId: bigint | undefined; warehouseId?: bigint }) {
  const { teamId, warehouseId = 0n } = args;

  return useQuery({
    queryKey: key.products(teamId, { stats: true, warehouseId: warehouseId.toString() }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const [count, stock, activity] = await Promise.all([
        // One row of the narrowest slice: all this wants is `page_info.total_items`, and that is the
        // cheapest honest way to get a count out of a list RPC.
        productClient.productList({
          teamId: teamId!,
          filter: { status: ProductStatus.ACTIVE },
          dataRequest: [ProductListDataType.GENERAL],
          page: { page: 1, limit: 1 },
        }),
        inventoryClient.ownerStockStat({ teamId: teamId!, filter: { warehouseId } }),
        orderClient.orderActivityStat({ teamId: teamId! }),
      ]);

      const preview = stock.preview;

      return {
        activeProducts: Number(count.pageInfo?.totalItems ?? 0n),
        ready: preview ? { qty: preview.readyQty, value: preview.readyValue } : undefined,
        ongoing: preview ? { qty: preview.ongoingQty, value: preview.ongoingValueEst } : undefined,
        // On warehouse transfers not yet accepted (in-transit-is-its-own-figure-beside-siap-and-dikirim) — the tile, and
        // what the list's column follows (the-in-transit-column-shows-while-any-is-in-transit).
        inTransit: preview ? { qty: preview.inTransitQty, value: preview.inTransitValue } : undefined,
        lastRestockUnix: preview?.lastRestockUnix,
        lastOrderUnix: activity.preview?.lastOrderUnix,
      };
    },
  });
}

// The DISCOVER list — products across every team, not just the caller's (#106).
//
// Its own key rather than a flag on useProducts: it answers a different question against a different
// RPC, and sharing an entry would let one team's catalogue render under the cross-team heading.
//
// EVERY CARD'S FIGURES (a-discover-card-shows-its-stock, discover-shows-the-cross-price,
// a-discover-card-says-locked-as-the-title-does): DiscoverStockByIds for every id on the page, whoever owns it — ready,
// on its way, the every-warehouse total the lock badge reads, and the cross price range. ONE call per page.
//
// THE CALLER'S OWN PRODUCTS CARRY THEIR COST too (owner: *"khusus untuk team yang login … boleh menampilkan harga asli
// dan harga cross"*): OwnerStockByIds for the ids on this page that the caller owns — only those ids, because the read is
// owner-scoped and another team's product would answer "none of yours" rather than its cost; the cross read never sends
// a cost. Both inside this entry, side by side, so a card never shows its figures a beat after its name.
//
// THE FILTERS ARE THE SERVER'S (discover-filters-in-a-side-panel): Gudang, Stok siap, Harga cross and Kategori narrow
// ProductDiscover before its count and page, and the Gudang is ALSO the warehouse every card reads
// (discovers-warehouse-keeps-ready-stock-there) — so the cards and the filter that kept them never disagree.
export type DiscoverSort = "newest" | "name" | "sku";

/** Discover's Kunci (discover-filters-by-lock): what another team may take now, or what it cannot. */
export type DiscoverLock = "open" | "locked";

const DISCOVER_LOCK: Record<DiscoverLock, ProductLockFilter> = {
  open: ProductLockFilter.ORDERABLE,
  locked: ProductLockFilter.CLOSED,
};

// "sku" is the sort's KEY — its i18n label and the select's value — and keeps that name; it sorts by the product code.
const DISCOVER_SORT: Record<Exclude<DiscoverSort, "newest">, ProductRowSort> = {
  name: ProductRowSort.NAME,
  sku: ProductRowSort.PRODUCT_CODE,
};

export function useDiscoverProducts(args: {
  teamId: bigint | undefined;
  q: string;
  page: number;
  pageSize: number;
  /** Only this team's products — 0n is every team. */
  ownerTeamId?: bigint;
  /** Leave the caller's own products out — only what other teams hold. */
  excludeOwnTeam?: boolean;
  /** "newest" is the server's own order, newest first; name and SKU read A to Z. */
  sort?: DiscoverSort;
  /** Terbuka or Terkunci — undefined for both. */
  lock?: DiscoverLock;
  /**
   * GUDANG — only products with ready units there now, and the warehouse the cards' figures read; 0n, every warehouse
   * (discovers-warehouse-keeps-ready-stock-there).
   */
  warehouseId?: bigint;
  /** KATEGORI — the picked category and everything below it; 0n, every category (a-picked-branch-keeps-its-whole-subtree). */
  categoryId?: bigint;
  /** STOK SIAP — ready units (the Gudang's, else every warehouse's), both ends included; no max = no upper edge. */
  ready?: { min: number; max?: number };
  /** HARGA CROSS — the cross price range overlaps this one, both ends included (a-cross-band-keeps-a-range-that-touches-it). */
  cross?: { min: number; max?: number };
  /**
   * THE DIVISION — the chip over the grid (a-research-team-marks-its-research-products): Prioritas, Riset or Umum, as
   * the server narrows it; "all" (Semua) narrows nothing.
   */
  division?: Division | "all";
}) {
  const {
    teamId,
    q,
    page,
    pageSize,
    ownerTeamId = 0n,
    excludeOwnTeam = false,
    sort = "newest",
    lock,
    warehouseId = 0n,
    categoryId = 0n,
    ready,
    cross,
    division = "all",
  } = args;

  return useQuery({
    queryKey: key.products(teamId, {
      discover: true,
      q,
      page,
      pageSize,
      ownerTeamId: ownerTeamId.toString(),
      excludeOwnTeam,
      sort,
      lock: lock ?? "",
      warehouseId: warehouseId.toString(),
      categoryId: categoryId.toString(),
      ready: ready ? `${ready.min}-${ready.max ?? ""}` : "",
      cross: cross ? `${cross.min}-${cross.max ?? ""}` : "",
      division,
    }),
    // A new team, page or sort refines the same browse — the cards stay up behind the overlay (HARD RULE 10).
    ...listQuery,
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await productClient.productDiscover({
        teamId: teamId!,
        filter: { q, lock: lock ? DISCOVER_LOCK[lock] : ProductLockFilter.UNSPECIFIED },
        sort:
          sort === "newest"
            ? undefined
            : { sortType: CommonSortType.ASC, s: { case: "product", value: DISCOVER_SORT[sort] } },
        ownerTeamId,
        excludeOwnTeam,
        // The Discover PAGE sees a locked product too, with its lock (a-locked-product-shows-on-discover). Only here:
        // every picker leaves it out, since it cannot be ordered.
        includeLocked: true,
        warehouseId,
        categoryId,
        // Whole pieces: a stock band is a count of units.
        ready: ready ? { min: BigInt(Math.trunc(ready.min)), max: ready.max === undefined ? undefined : BigInt(Math.trunc(ready.max)) } : undefined,
        crossPrice: cross ? { min: cross.min, max: cross.max } : undefined,
        division: protoDivision(division),
        dataRequest: productListRowData(),
        page: { page, limit: pageSize },
      });

      const products = productsFromList(res.items, res.ids);
      // Each card's badges — the server's answer per row (ProductRowItem.divisions), never derived here.
      const divisions = divisionsFromList(res.items);
      const totalItems = Number(res.pageInfo?.totalItems ?? 0n);
      const own = products.filter((p) => p.teamId === teamId).map((p) => p.id);

      if (products.length === 0) {
        return { products, divisions, totalItems, ownStock: emptyStock, stock: emptyDiscoverStock };
      }

      const [ownStock, stock] = await Promise.all([
        own.length === 0
          ? undefined
          : inventoryClient.ownerStockByIds({
              teamId: teamId!,
              // The cost in the cards' warehouse — 0n, across every one holding the caller's goods.
              filter: { productIds: own, warehouseId },
            }),
        inventoryClient.discoverStockByIds({ teamId: teamId!, productIds: products.map((p) => p.id), warehouseId }),
      ]);

      return {
        products,
        divisions,
        totalItems,
        ownStock: ownStock ? ownerStockFromByIds(ownStock) : emptyStock,
        stock: discoverStockFromResponse(stock),
      };
    },
  });
}

// ONE product from ANOTHER team's catalogue — the discover detail (/products/discover/:id).
//
// ProductByIds, not ProductDetail: ProductDetail answers only the owning team (another team's product
// reads as NotFound), while ProductByIds resolves an id whoever owns it — the same reason discovery
// itself does not filter by team. What that gives up is the gallery: a by-ids row carries the cover,
// not the image list.
//
// The category tree rides along for the reason useProductDetail fetches it: the page names the
// category, and rendering the product before the tree lands would show a blank where a name belongs.
//
// `product` is null when the id resolves to nothing — ProductByIds omits it rather than failing.
export function useDiscoverProduct(args: { teamId: bigint | undefined; productId: bigint }) {
  const { teamId, productId } = args;

  return useQuery({
    queryKey: key.products(teamId, { discover: true, productId: productId.toString() }),
    enabled: teamId !== undefined && productId > 0n,
    queryFn: async () => {
      const [res, cats] = await Promise.all([
        productClient.productByIds({
          teamId: teamId!,
          filter: { ids: [productId] },
          dataRequest: productByIdsRowData(),
        }),
        categoryClient.categoryList({}),
      ]);

      return {
        product: productsFromByIds(res).find((p) => p.id === productId) ?? null,
        categories: cats.categories,
      };
    },
  });
}

// ANOTHER TEAM'S PRODUCT'S PICTURES — the discover detail's gallery (the-discover-detail-shows-no-markup: "the pictures
// are the product page's gallery"): ProductByIds' IMAGES slice, every picture in order, the cover first. Its own read
// beside the record's, so a refusal (the slice is Discover's: a warehouse role is refused) or a failure costs the page
// its gallery alone — the page keeps the cover the record carries.
export function useDiscoverGallery(args: { teamId: bigint | undefined; productId: bigint }) {
  const { teamId, productId } = args;

  return useQuery({
    queryKey: key.products(teamId, { discover: true, gallery: productId.toString() }),
    enabled: teamId !== undefined && productId > 0n,
    queryFn: async () => {
      const res = await productClient.productByIds({
        teamId: teamId!,
        filter: { ids: [productId] },
        dataRequest: productImagesData(),
      });

      return imagesFromByIds(res, productId);
    },
  });
}

// One product, with the category tree it is filed against.
//
// Both together: the detail screen names the product's category, and rendering the product before
// the tree lands would show a blank where a name belongs. The tree is global reference data, so this
// costs nothing beyond the first fetch.
export function useProductDetail(args: { teamId: bigint | undefined; productId: bigint }) {
  const { teamId, productId } = args;

  return useQuery({
    queryKey: key.products(teamId, { productId: productId.toString() }),
    enabled: teamId !== undefined && productId > 0n,
    queryFn: async () => {
      const [detail, cats] = await Promise.all([
        productClient.productDetail({ teamId: teamId!, productId }),
        categoryClient.categoryList({}),
      ]);

      return {
        product: detail.product ?? null,
        categories: cats.categories,
      };
    },
  });
}

// THE CATALOGUE RECORDS BEHIND A SET OF IDS, as a map — one call for a whole screenful.
//
// What needs it: a screen that stores a SNAPSHOT of a product and wants the picture too. A restock
// line keeps `sku`/`name` as they were ordered and no image at all, so the cover has to be looked up
// by id — and looked up ONCE for every line on the page, never per row (#138's ProductByIds).
//
// ⚠ THE SNAPSHOT STILL WINS for sku and name. This read is how a page gets the IMAGE; taking the
// name from here as well would silently re-title a two-month-old restock with whatever the product is
// called today, which is the opposite of why the snapshot is stored.
//
// A missing id is simply absent from the map — ProductByIds omits what it cannot answer for, and a
// product from another team's catalogue is exactly that. The caller renders its placeholder.
export function useProductsByIds(args: { teamId: bigint | undefined; productIds: bigint[] }) {
  return useQuery({
    ...productsByIdsQuery(args.teamId, args.productIds),
    enabled: args.teamId !== undefined && args.productIds.some((id) => id > 0n),
  });
}

/**
 * The same read as an options object — the Analytic export names its file's rows through
 * `queryClient.fetchQuery(productsByIdsQuery(teamId, ids))`, sharing this cache entry. ⚠ Not without a team or an id.
 */
export function productsByIdsQuery(teamId: bigint | undefined, ids: bigint[]) {
  const productIds = [...new Set(ids.filter((id) => id > 0n))].sort();

  return {
    queryKey: key.products(teamId, { byIds: productIds.map(String).join(",") }),
    queryFn: async () => {
      const res = await productClient.productByIds({
        teamId: teamId!,
        filter: { ids: productIds },
        dataRequest: productByIdsRowData(),
      });

      return new Map(productsFromByIds(res).map((p) => [p.id.toString(), p]));
    },
  };
}

// The stock and selling facts for ONE product — the detail page's half of what the list gets per
// page. The same two by-ids reads, asked for a single id.
//
// A SEPARATE entry from useProductDetail, not folded into it: the catalogue record is one service's
// answer and cannot fail with the other two, while these two cross a service boundary each. Joined,
// an inventory hiccup would blank the product's name and category as well — the exact failure #176
// fixed on the warehouse product page by splitting one query into two.
//
// Both are absent-means-unknown, never zero: OwnerStockByIds omits a product it has nothing to say
// about, and "no stock row" is not the same claim as "none on a shelf" (#74).
export function useProductActivity(args: {
  teamId: bigint | undefined;
  productId: bigint;
  /** The warehouse LENS — 0n is everywhere. It restates the stock half; sales are not per-building. */
  warehouseId?: bigint;
}) {
  const { teamId, productId, warehouseId = 0n } = args;

  return useQuery({
    // The lens is in the key because a warehouse's figures are a different answer, not a filtered
    // view of the same one — serving one under the other is how a building's stock reads as a total.
    queryKey: key.products(teamId, {
      activity: productId.toString(),
      warehouseId: warehouseId.toString(),
    }),
    enabled: teamId !== undefined && productId > 0n,
    queryFn: async () => {
      const [stock, activity] = await Promise.all([
        inventoryClient.ownerStockByIds({
          teamId: teamId!,
          // 0n = every warehouse holding this team's goods; a chosen one restates every figure.
          filter: { productIds: [productId], warehouseId },
        }),
        // Deliberately NOT lensed. When this product last sold is a fact about the catalogue, not
        // about a building — narrowing it by warehouse would answer a question nobody asked.
        orderClient.orderProductActivityByIds({
          teamId: teamId!,
          filter: { productIds: [productId] },
        }),
      ]);

      const id = productId.toString();

      return {
        stock: ownerStockFromByIds(stock).get(id),
        activity: activityFromByIds(activity).get(id),
      };
    },
  });
}

// WHAT THE TEAM'S OWN PRODUCT COST IN EACH WAREHOUSE — the discover detail's price per warehouse (owner: *"harga tiap
// gudang bisa berbeda, dan bisa range juga per gudang"*, each-warehouse-says-ready-and-its-price). OwnerStockByIds in each
// warehouse's lens, asked once per warehouse as useAvailabilityByWarehouse asks StockAvailability: the fan-out is bounded
// by the warehouse list, and the answers arrive together, so the table never shows half its prices.
//
// The owner's figures — no other team may read them — so the caller asks only for its OWN product (`productId` 0n for
// anybody else's disables it). A warehouse the read says nothing about stays undefined: unknown, never a zero cost.
export function useOwnerStockByWarehouse(args: { teamId: bigint | undefined; productId: bigint; warehouseIds: bigint[] }) {
  const { teamId, productId } = args;
  const warehouses = Array.from(new Set(args.warehouseIds.map((id) => id.toString()))).sort();

  return useQuery({
    queryKey: key.products(teamId, { ownerStockOf: productId.toString(), warehouses }),
    enabled: teamId !== undefined && productId > 0n && warehouses.length > 0,
    queryFn: async () => {
      const answers = await Promise.all(
        warehouses.map((w) =>
          inventoryClient.ownerStockByIds({ teamId: teamId!, filter: { productIds: [productId], warehouseId: BigInt(w) } }),
        ),
      );

      return new Map<string, OwnerStockRow | undefined>(
        warehouses.map((w, i) => [w, ownerStockFromByIds(answers[i]!).get(productId.toString())]),
      );
    },
  });
}

// ANOTHER TEAM'S FIGURES ON THE DISCOVER DETAIL (/products/discover/:id) — the card's own read, DiscoverStockByIds,
// asked once for every warehouse ("0") and once per warehouse: on its way and the cross price range for Info, Harga per
// Gudang and the Overview's lens. The same read and the same rule as the card that opened the page, so a card and its
// detail never disagree (a-discover-card-shows-its-stock, discover-shows-the-cross-price); the cost is never in it.
export function useDiscoverStockByWarehouse(args: { teamId: bigint | undefined; productId: bigint; warehouseIds: bigint[] }) {
  const { teamId, productId } = args;
  const warehouses = ["0", ...Array.from(new Set(args.warehouseIds.map((id) => id.toString()))).sort()];

  return useQuery({
    queryKey: key.inventory(teamId, { discoverStockOf: productId.toString(), warehouses }),
    enabled: teamId !== undefined && productId > 0n,
    queryFn: async () => {
      const answers = await Promise.all(
        warehouses.map((w) =>
          inventoryClient.discoverStockByIds({ teamId: teamId!, productIds: [productId], warehouseId: BigInt(w) }),
        ),
      );

      return new Map<string, DiscoverStockRow | undefined>(
        warehouses.map((w, i) => [w, discoverStockFromResponse(answers[i]!).get(productId.toString())]),
      );
    },
  });
}

// PRODUK TURUNAN — the return map, read both ways and across teams (produk-turunan-is-the-return-map): Turunan dari, the
// other teams' products this one was mapped FROM, and Turunannya, every team's own product mapped from it — named.
//
// ONE queryFn, so every name is asked the moment the maps answer, with no render between (#134/#138): the maps
// (ProductDerivedList, the one new read), then SIDE BY SIDE the products' records (ProductByIds — name, SKU, cover, and
// each borrowed product's owner) and their ready stock (DiscoverStockByIds, every warehouse — the Discover card's own
// figure), and the teams' names (TeamByIds, through the shared team-name cache). A Turunan dari line names its borrowed
// product's OWNER, which only that product's record says — so when there is one, the names wait for the records;
// otherwise they go out beside them. Each is a read the Discover detail already makes.
//
// The page asks it from the id in its address, beside the product's own read — never from inside the section, which
// mounts only once the product has loaded. On the plain always-fresh default: ready stock is stock (HARD RULE 10), and a
// by-id read keyed on a new product is a different subject, never `listQuery`.
export function useProductDerived(args: { teamId: bigint | undefined; productId: bigint }) {
  const { teamId, productId } = args;
  const client = useQueryClient();

  return useQuery({
    queryKey: key.products(teamId, { derived: productId.toString() }),
    enabled: teamId !== undefined && productId > 0n,
    queryFn: async (): Promise<DerivedProducts> => {
      const maps = await teamReturnConfigurationClient.productDerivedList({ teamId: teamId!, filter: { productId } });
      const ids = derivedProductIds(maps);
      if (ids.length === 0) return derivedFromMaps(maps, new Map(), new Map(), {});

      // A Turunannya line's team is its map's own; a Turunan dari line's is its product's owner.
      const mapTeams = maps.derivedTo.map((m) => m.teamId);
      const namesNow = maps.derivedFrom.length === 0;
      const [records, stock, earlyNames] = await Promise.all([
        derivedRecords(teamId!, ids),
        derivedStock(teamId!, ids),
        namesNow ? derivedTeamNames(client, mapTeams) : null,
      ]);
      const teams = earlyNames ?? (await derivedTeamNames(client, [...mapTeams, ...[...records.values()].map((p) => p.teamId)]));

      return derivedFromMaps(maps, records, stock, teams);
    },
  });
}

// The by-ids reads take at most 200 ids; a product's maps name up to 400 products (200 a direction) — so a read is
// asked once per 200, side by side.
const BY_IDS_MAX = 200;

function inChunks<T>(xs: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += BY_IDS_MAX) out.push(xs.slice(i, i + BY_IDS_MAX));
  return out;
}

async function derivedRecords(teamId: bigint, ids: bigint[]) {
  const answers = await Promise.all(
    inChunks(ids).map((chunk) =>
      productClient.productByIds({ teamId, filter: { ids: chunk }, dataRequest: productByIdsRowData() }),
    ),
  );

  return new Map(answers.flatMap((res) => productsFromByIds(res)).map((p) => [p.id.toString(), p]));
}

async function derivedStock(teamId: bigint, ids: bigint[]) {
  const answers = await Promise.all(
    inChunks(ids).map((chunk) => inventoryClient.discoverStockByIds({ teamId, productIds: chunk, warehouseId: 0n })),
  );

  return new Map<string, DiscoverStockRow>(answers.flatMap((res) => [...discoverStockFromResponse(res)]));
}

// Best-effort, as every owner name is (ownerNames): a team name is a label, so a failed lookup leaves the line its
// `#id` rather than failing the section.
async function derivedTeamNames(client: QueryClient, teamIds: bigint[]): Promise<{ [id: string]: string }> {
  const unique = [...new Set(teamIds.filter((id) => id > 0n).map(String))].map((id) => BigInt(id));
  const parts = await Promise.all(inChunks(unique).map((chunk) => ownerNames(client, chunk)));

  return Object.assign({}, ...parts);
}

// ── The detail page's three ROW-level reads (#232) ──────────────────────────────────────────────
//
// Price, Batch and Stock history. Each is its OWN entry rather than one call per tab-switch: the three
// are read one at a time, they page independently, and a single query would make opening the Batch tab
// re-fetch the layers nobody is looking at.
//
// All three spread `listQuery` — they are paginated lists whose key changes REFINE the same question
// (page 2, the Jakarta lens), which is exactly what keepPreviousData is for. Pair each with a
// RefreshOverlay at the call site.
//
// The warehouse LENS is in every key. Two lenses are two different answers, not a filtered view of one
// — serving a building's figures under the total is how a partial number reads as a complete one.

export function useOwnerCostLayers(args: {
  teamId: bigint | undefined;
  productId: bigint;
  warehouseId: bigint;
  page: number;
  pageSize: number;
}) {
  const { teamId, productId, warehouseId, page, pageSize } = args;

  return useQuery({
    queryKey: key.products(teamId, {
      layers: productId.toString(),
      warehouseId: warehouseId.toString(),
      page,
      pageSize,
    }),
    ...listQuery,
    enabled: teamId !== undefined && productId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.ownerCostLayerList({
        teamId: teamId!,
        filter: { productId, warehouseId },
        dataRequest: ownerLayerData(),
        page: { page, limit: pageSize },
      });

      return {
        layers: layersFromList(res),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
        // Values the KNOWN-cost layers only — an unknown layer is worth "Unknown", not 0 (#74).
        totalValue: res.totalValue,
      };
    },
  });
}

export function useOwnerBatches(args: {
  teamId: bigint | undefined;
  productId: bigint;
  warehouseId: bigint;
  page: number;
  pageSize: number;
}) {
  const { teamId, productId, warehouseId, page, pageSize } = args;

  return useQuery({
    queryKey: key.products(teamId, {
      batches: productId.toString(),
      warehouseId: warehouseId.toString(),
      page,
      pageSize,
    }),
    ...listQuery,
    enabled: teamId !== undefined && productId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.ownerBatchList({
        teamId: teamId!,
        filter: { productId, warehouseId },
        dataRequest: ownerBatchData(),
        page: { page, limit: pageSize },
      });

      return {
        batches: batchesFromList(res),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
        readyValueTotal: res.readyValueTotal,
      };
    },
  });
}

/**
 * EVERY BATCH THE TEAM OWNS, across its products — the selling team's Batch list (the-selling-team-has-a-batch-list).
 * OwnerBatchList with no product: every delivery of the team's goods, newest first, in every warehouse or the one picked.
 */
export function useTeamBatches(args: { teamId: bigint | undefined; warehouseId: bigint; page: number; pageSize: number }) {
  const { teamId, warehouseId, page, pageSize } = args;

  return useQuery({
    queryKey: key.products(teamId, {
      batches: "all",
      warehouseId: warehouseId.toString(),
      page,
      pageSize,
    }),
    ...listQuery,
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await inventoryClient.ownerBatchList({
        teamId: teamId!,
        filter: { productId: 0n, warehouseId },
        dataRequest: ownerBatchData(),
        page: { page, limit: pageSize },
      });

      return {
        batches: batchesFromList(res),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
        readyValueTotal: res.readyValueTotal,
      };
    },
  });
}

/** A product's batches are few — its batch list in one page holds every one of them. */
const ONE_PRODUCTS_BATCHES = 200;

/**
 * ONE BATCH THE TEAM OWNS — a selling team's batch page (the-selling-team-has-a-batch-list). Read the long way round
 * (`interim`): its product's batches in one page, this one picked out — so the page needs its product, which the list's
 * link carries. `batch` is null when the product holds no batch by that number.
 */
export function useOwnerBatch(args: { teamId: bigint | undefined; productId: bigint; batchId: bigint }) {
  const { teamId, productId, batchId } = args;

  return useQuery({
    queryKey: key.products(teamId, { batch: batchId.toString(), of: productId.toString() }),
    enabled: teamId !== undefined && productId > 0n && batchId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.ownerBatchList({
        teamId: teamId!,
        filter: { productId, warehouseId: 0n },
        dataRequest: ownerBatchData(),
        page: { page: 1, limit: ONE_PRODUCTS_BATCHES },
      });

      return { batch: batchesFromList(res).find((b) => b.id === batchId) ?? null };
    },
  });
}

/** How many of the product's newest movements a batch's Riwayat reads, to keep the batch's own. */
export const BATCH_HISTORY_READ = 200;

/**
 * ONE BATCH'S RIWAYAT, for the team that owns it — the product's ledger in the batch's warehouse, narrowed by the kind and
 * the window on the server, the batch's rows kept here. Read the long way round (`interim`): the newest
 * BATCH_HISTORY_READ movements, so an older one of the batch's past them is not on the list.
 */
export function useOwnerBatchHistory(args: {
  teamId: bigint | undefined;
  productId: bigint;
  warehouseId: bigint;
  batchId: bigint;
  kind: MovementKind;
  fromUnix: bigint;
  toUnix: bigint;
}) {
  const { teamId, productId, warehouseId, batchId, kind, fromUnix, toUnix } = args;

  return useQuery({
    queryKey: key.products(teamId, {
      batchHistory: batchId.toString(),
      of: productId.toString(),
      warehouseId: warehouseId.toString(),
      kind,
      fromUnix: fromUnix.toString(),
      toUnix: toUnix.toString(),
    }),
    ...listQuery,
    enabled: teamId !== undefined && productId > 0n && warehouseId > 0n && batchId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.ownerStockHistory({
        teamId: teamId!,
        filter: { productId, warehouseId, kind, fromUnix, toUnix },
        dataRequest: ownerMovementData(),
        page: { page: 1, limit: BATCH_HISTORY_READ },
      });
      const own = movementsFromList(res).filter((m) => m.batchId === batchId);

      return { movements: await withCorrections(own) };
    },
  });
}

export function useOwnerStockHistory(args: {
  teamId: bigint | undefined;
  productId: bigint;
  warehouseId: bigint;
  page: number;
  pageSize: number;
}) {
  const { teamId, productId, warehouseId, page, pageSize } = args;

  return useQuery({
    queryKey: key.products(teamId, {
      history: productId.toString(),
      warehouseId: warehouseId.toString(),
      page,
      pageSize,
    }),
    ...listQuery,
    enabled: teamId !== undefined && productId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.ownerStockHistory({
        teamId: teamId!,
        filter: { productId, warehouseId },
        dataRequest: ownerMovementData(),
        page: { page, limit: pageSize },
      });

      return {
        // A price correction reads as one — from → to, the value change, why and who (the-correct-price-prototype-is-
        // accepted: the owning team's Stock history shows each correction of its batches).
        movements: await withCorrections(movementsFromList(res)),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
      };
    },
  });
}

// ANY TEAM'S STOCK HISTORY of a product — the discover detail's Riwayat Stok on another team's product
// (stock-history-is-everyones): DiscoverStockHistory, the owner's ledger read for anybody — the units, the building, the
// time and what was left, never the owner's price, value, batch, reason, reference or person. Paged as the owner's.
export function useDiscoverStockHistory(args: {
  teamId: bigint | undefined;
  productId: bigint;
  warehouseId: bigint;
  page: number;
  pageSize: number;
}) {
  const { teamId, productId, warehouseId, page, pageSize } = args;

  return useQuery({
    queryKey: key.products(teamId, {
      discoverHistory: productId.toString(),
      warehouseId: warehouseId.toString(),
      page,
      pageSize,
    }),
    ...listQuery,
    enabled: teamId !== undefined && productId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.discoverStockHistory({
        teamId: teamId!,
        filter: { productId, warehouseId },
        dataRequest: discoverMovementData(),
        page: { page, limit: pageSize },
      });

      return {
        movements: discoverMovementsFromList(res),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
      };
    },
  });
}

// PEMASOK — WHO SUPPLIES A PRODUCT, any team's (the-supplier-tab-names-the-store, another-team-sees-everything-of-a-
// supplier): ProductSupplierGoods, per supplier and store, in the page's warehouse lens (the-warehouse-picker-splits-the-
// page). The last cost comes back to the OWNING team only. Paged as the product page's other lists.
export function useProductSupplierGoods(args: {
  teamId: bigint | undefined;
  productId: bigint;
  warehouseId: bigint;
  page: number;
  pageSize: number;
}) {
  const { teamId, productId, warehouseId, page, pageSize } = args;

  return useQuery({
    queryKey: key.products(teamId, {
      supplierGoods: productId.toString(),
      warehouseId: warehouseId.toString(),
      page,
      pageSize,
    }),
    ...listQuery,
    enabled: teamId !== undefined && productId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.productSupplierGoods({
        teamId: teamId!,
        filter: { productId, warehouseId },
        dataRequest: productSupplierGoodsData(),
        page: { page, limit: pageSize },
      });

      return {
        rows: productSuppliersFromList(res),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
      };
    },
  });
}

// KELUAR MASUK HARIAN — A PRODUCT'S LAST FOURTEEN DAYS, any team's (the-warehouse-zone-is-tabs, stock-history-is-
// everyones): ProductDailyMoves, per Jakarta day what came in, what went out and what was left, in the page's warehouse
// lens (the-warehouse-picker-splits-the-page). Always fourteen days, today first — no pager.
export function useProductDailyMoves(args: { teamId: bigint | undefined; productId: bigint; warehouseId: bigint }) {
  const { teamId, productId, warehouseId } = args;

  return useQuery({
    queryKey: key.products(teamId, { dailyMoves: productId.toString(), warehouseId: warehouseId.toString() }),
    ...listQuery,
    enabled: teamId !== undefined && productId > 0n,
    queryFn: async () => {
      const res = await inventoryClient.productDailyMoves({
        teamId: teamId!,
        filter: { productId, warehouseId },
        dataRequest: productDailyMovesData(),
      });

      return productDailyFromList(res);
    },
  });
}

// ── Writes (#177) ───────────────────────────────────────────────────────────────────────────────
//
// The catalogue's writes. Each declares its invalidation here rather than leaving the page that
// happens to call it to remember — see src/expenses/queries.ts for the reasoning.
//
// ⚠ A product write DOES cross into inventory, and not for the obvious reason. The stock screen's
// query loads the product list and the on-hand levels TOGETHER in one queryFn (see
// inventory/queries.ts `useWarehouseStock`), so a renamed or deleted product is stale data inside an
// `["inventory"]` entry that no `["products"]` invalidation would touch. The rows on that screen ARE
// products.
//
// It does NOT cross into orders: an order line SNAPSHOTS sku/name and freezes its money at order time precisely
// so later catalogue edits never rewrite history, which is the whole point of freezing them.
//
// Keyed (SAVE_PRODUCT) so the product form can keep its own read still while it runs (pages/product-edit, #122): the form
// leaves on success, and the screen it returns to reads afresh.
export const SAVE_PRODUCT = ["products", "write", "save"] as const;

// A CATEGORY DELETED SINCE THE FORM OPENED (a-category-holding-products-is-not-deleted, #318): a create, or an edit that
// moves the product, naming a category that was deleted meanwhile is refused with a ProductCategoryDeleted detail. The
// category tree is then re-read with the refusal, so every open picker drops the deleted node — the form says the
// refusal under its Kategori field (`categoryDeletedOf`), and the person picks another from a list that no longer has it.
export function useSaveProduct() {
  const invalidate = useInvalidateProducts();
  const client = useQueryClient();

  return useMutation({
    mutationKey: SAVE_PRODUCT,
    mutationFn: async (
      vars:
        | { productId: bigint; fields: Parameters<typeof productClient.productUpdate>[0] }
        | { productId?: undefined; fields: Parameters<typeof productClient.productCreate>[0] },
    ) =>
      vars.productId === undefined
        ? await productClient.productCreate(vars.fields)
        : await productClient.productUpdate({ ...vars.fields, productId: vars.productId }),
    onSuccess: () => invalidate(),
    onError: (err) => {
      if (categoryDeletedOf(err) !== null) {
        void client.invalidateQueries({ queryKey: key.categories() });
      }
    },
  });
}

/** The category a product write was refused for, deleted (or never there) — from its ProductCategoryDeleted detail; null
 * for any other error. */
export function categoryDeletedOf(err: unknown): bigint | null {
  const [gone] = ConnectError.from(err).findDetails(ProductCategoryDeletedSchema);

  return gone ? gone.categoryId : null;
}

// ARCHIVE (a-used-product-is-archived-never-deleted) — any time, even with stock on a shelf: the row keeps its id, its
// stock outlives it, and its past orders still name it. The Archived tab is where it goes.
export function useArchiveProduct() {
  const invalidate = useInvalidateProducts();

  return useMutation({
    mutationFn: (vars: Parameters<typeof productClient.productArchive>[0]) => productClient.productArchive(vars),
    onSuccess: () => invalidate(),
  });
}

// DELETE — for good, and ONLY a product with no history: never stocked, ordered or restocked. The server refuses any
// other with FailedPrecondition, and its reason is what the screen shows: archive it instead.
export function useDeleteProduct() {
  const invalidate = useInvalidateProducts();

  return useMutation({
    mutationFn: (vars: Parameters<typeof productClient.productDelete>[0]) => productClient.productDelete(vars),
    onSuccess: () => invalidate(),
  });
}

// LOCK / UNLOCK, edited straight from the list — one switch per row, no dialog.
//
// It is a plain ProductUpdate carrying only `cross_locked`, which works because every other field on
// that message is absent-means-untouched. A dedicated RPC would have bought nothing except a second
// place for the scope check to be got wrong.
// THE LOCK, as one write (`one-lock-three-ways`): whether another team may order the product — `crossLocked` — and the
// minimum total stock under which it may not — `reservedStock`. Both are ProductUpdate's optional fields, so the rest of
// the product is left alone; a `reservedStock` left out keeps the minimum the product already had.
export function useSetProductLock() {
  const invalidate = useInvalidateProducts();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; productId: bigint; crossLocked: boolean; reservedStock?: number }) =>
      productClient.productUpdate({
        teamId: vars.teamId,
        productId: vars.productId,
        crossLocked: vars.crossLocked,
        reservedStock: vars.reservedStock,
      }),
    onSuccess: () => invalidate(),
  });
}

// THE PRODUCT'S RISET SWITCH (a-research-team-marks-its-research-products), edited in place on the product page as the
// lock is — a ProductUpdate carrying ONLY `research`, every other optional field absent, so nothing else is touched. The
// server refuses a CHANGE (FailedPrecondition) unless the product's team is a research team now. On success the whole
// `products` family is re-read — the lock's own invalidation — which takes in Discover's reads (its grid and its chips'
// narrowing, its detail's row), so a card moves under Riset at once (HARD RULE 10).
export function useSetProductResearch() {
  const invalidate = useInvalidateProducts();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; productId: bigint; research: boolean }) =>
      productClient.productUpdate({ teamId: vars.teamId, productId: vars.productId, research: vars.research }),
    onSuccess: () => invalidate(),
  });
}

// UNARCHIVE — the way back out of the Archived tab. It cannot collide: an archived product KEEPS its code, which nothing
// else can take while it is away (the-field-is-product-code-composed-on-write), so it comes back under the same one.
export function useUnarchiveProduct() {
  const invalidate = useInvalidateProducts();

  return useMutation({
    mutationFn: (vars: Parameters<typeof productClient.productUnarchive>[0]) => productClient.productUnarchive(vars),
    onSuccess: () => invalidate(),
  });
}

// The product PICKER's search (ProductSelect).
//
// `scope` chooses the RPC — the team's own catalogue, every team's (#106), or what a WAREHOUSE has held
// (a-warehouse-picks-only-what-it-has-held) — and is in the key because it decides which question was asked, and one
// answer must not be served under the other.
//
// A catalogue is too large to load whole, which is why this searches rather than listing. Through
// the cache a transient failure retries instead of turning into "no products found", and backing up
// a character returns to an answer already given.
export function useProductSearch(args: {
  teamId: bigint;
  q: string;
  scope: ProductSearchScope;
}) {
  const { teamId, q, scope } = args;
  const client = useQueryClient();

  return useQuery({
    queryKey: key.products(teamId, { search: q, scope }),
    ...referenceQuery,
    // Nothing typed is a browse of the first page (a-search-select-reopens-whole), and ONE character is a search
    // (a-product-picker-needs-no-two-letters) — in every scope, a warehouse's too: WarehouseProductSearch lists the first
    // page of what it has held when nothing is typed.
    enabled: teamId > 0n,
    queryFn: async (): Promise<SearchedProduct[]> => {
      // A warehouse picks only what has had a batch in it — inventory's read, named by product_service on the server. A
      // warehouse role may not call ProductDiscover, and a warehouse never browses every team's catalogue.
      // The products on this team's stock_thoni restocks (RestockProductSearch) — what a restock list's product filter
      // offers: a filter offers what is on its rows, and a warehouse may not browse every catalogue.
      if (scope === "restock") {
        const res = await stockRestockClient.restockProductSearch({ teamId, q, page: { page: 1, limit: 10 } });
        const [owners, covers] = await Promise.all([
          ownerNames(client, res.products.map((p) => p.teamId)),
          coversOf(teamId, res.products.map((p) => p.id)),
        ]);

        return res.products.map((p) => ({
          id: p.id,
          productCode: p.productCode,
          name: p.name,
          imageUrl: covers.get(p.id.toString()) ?? "",
          ownerName: owners[p.teamId.toString()] ?? "",
          archived: p.archived,
        }));
      }

      if (scope === "warehouse") {
        const res = await inventoryClient.warehouseProductSearch({
          warehouseId: teamId,
          filter: { q },
          dataRequest: [WarehouseProductSearchDataType.PRODUCT],
          page: { page: 1, limit: 10 },
        });
        const found = productsFromWarehouseSearch(res);
        const [owners, covers] = await Promise.all([
          ownerNames(client, found.map((p) => p.teamId)),
          coversOf(teamId, found.map((p) => p.id)),
        ]);

        return found.map((p) => ({
          id: p.id,
          productCode: p.productCode,
          name: p.name,
          imageUrl: covers.get(p.id.toString()) ?? "",
          ownerName: owners[p.teamId.toString()] ?? "",
          archived: p.archived,
        }));
      }

      const req = {
        teamId,
        filter: { q },
        dataRequest: productListRowData(),
        page: { page: 1, limit: 10 },
      };
      const res =
        scope === "all"
          ? await productClient.productDiscover(req)
          : await productClient.productList(req);

      return productsFromList(res.items, res.ids).map((p) => ({
        id: p.id,
        productCode: p.productCode,
        name: p.name,
        imageUrl: p.defaultImageThumbnailUrl || p.defaultImageUrl,
      }));
    },
  });
}

// THE COVERS OF A WAREHOUSE SEARCH'S PRODUCTS — the picker shows each option's picture (owner: *"select product ada
// gambarnya"*, a-product-option-shows-its-picture), and WarehouseProductSearch names a product without one. ONE ProductByIds
// for the page of options, as a warehouse resolves its shelf (the rack page); best-effort — a failed read leaves the
// options with the placeholder, never without their names.
// `full` prefers the whole picture over its thumbnail — a card shows it at its own height (Produk (Thoni)).
export async function coversOf(warehouseId: bigint, ids: bigint[], full = false): Promise<Map<string, string>> {
  const covers = new Map<string, string>();
  const wanted = [...new Set(ids.filter((id) => id > 0n))];
  if (wanted.length === 0) return covers;

  try {
    const res = await productClient.productByIds({
      teamId: warehouseId,
      filter: { ids: wanted },
      dataRequest: productByIdsRowData(),
    });
    for (const p of productsFromByIds(res)) {
      covers.set(p.id.toString(), full ? p.defaultImageUrl || p.defaultImageThumbnailUrl : p.defaultImageThumbnailUrl || p.defaultImageUrl);
    }
  } catch {
    // The placeholder stands in.
  }

  return covers;
}

/** Which catalogue a picker searches: the team's own, every team's, or what this warehouse has held. */
export type ProductSearchScope = "team" | "all" | "warehouse" | "restock";

/**
 * A product a picker search found. `ownerName` — the selling team that owns it — and `archived` only in the warehouse
 * scope: a warehouse is offered an archived product it holds, labelled (an-archived-product-held-here-can-be-picked).
 */
export interface SearchedProduct {
  id: bigint;
  productCode: string;
  name: string;
  /** Its cover — the thumbnail, else the full image; "" when it has none (the option shows the placeholder). */
  imageUrl?: string;
  ownerName?: string;
  archived?: boolean;
}

// The PRODUCT slice of a warehouse search, in the server's order (by name, then code).
function productsFromWarehouseSearch(res: WarehouseProductSearchResponse): WarehouseProductSearchItem[] {
  let map: { [id: string]: WarehouseProductSearchItem } = {};
  for (const item of res.items) {
    if (item.d.case === "product") map = item.d.value.mapData;
  }

  return res.ids.map((id) => map[id.toString()]).filter((p): p is WarehouseProductSearchItem => p !== undefined);
}

// Owner team id → name, best-effort: a name is a label, so a failed lookup leaves the option with its code alone rather
// than failing the search. Through teamsByIdsQuery, so it shares the team-name cache. The warehouse Stock screen names
// its rows' owners with it too (features/inventory/queries.ts, useWarehouseStock).
export async function ownerNames(client: QueryClient, teamIds: bigint[]): Promise<{ [id: string]: string }> {
  if (!teamIds.some((id) => id > 0n)) return {};

  try {
    const teams = await client.fetchQuery(teamsByIdsQuery(teamIds));
    const out: { [id: string]: string } = {};
    for (const [id, team] of Object.entries(teams)) out[id] = team.name;
    return out;
  } catch {
    return {};
  }
}

// Broad on purpose, for the same reason as expenses: a delete changes the page it was on and every
// page after it, and the counts with them.
//
// It also clears `["inventory"]`, for the reason given above the writes: the warehouse stock screen
// reads its products' names and codes INSIDE its inventory query, so the rows it renders would otherwise
// survive a rename or an archive that every other screen had already noticed.
export function useInvalidateProducts() {
  const client = useQueryClient();

  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["products"] }),
      client.invalidateQueries({ queryKey: ["inventory"] }),
    ]);
  };
}
