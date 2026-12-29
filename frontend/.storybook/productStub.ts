// product_service as Storybook's stub — ProductService of warehouse.product.v1 — and the OWNER-SIDE figures the
// product screens read beside it: inventory's stock, cost layers, batches and movements, and selling's activity.
//
// The catalogue plays the server's rules (backend/services/product_service/product_v1):
//   a team lists its own       ProductList is scoped to the request's team; ACTIVE unless ARCHIVED is asked for.
//   the code is composed       create takes the team's PART and stores `<team_code>-<part>` (team 15, SL-03, types
//                              ANG-001 → SL-03-ANG-001); one code per row over EVERY row, archived ones included —
//                              a taken one is AlreadyExists (the-field-is-product-code-composed-on-write).
//   a correction needs no use  an edit may correct the part only of a product with no history; any other is
//                              FailedPrecondition. Sending the part it already has is no correction.
//   a live category only       a create, or an edit MOVING the product, naming a deleted category is FailedPrecondition
//                              with ProductServiceError.categoryDeleted (#318); the category it already has is no move.
//   archive keeps the code     ProductArchive marks the row; ProductDetail still answers it (the page says
//                              "archived" and offers Unarchive), ProductByIds resolves it; Unarchive cannot collide.
//
// Seeded for the product stories, and ONLY for team 15 (Toko Anggrek, 44 products — no other story acts as it):
//   - two ARCHIVED products, here and not in fixtures.ts so no picker ever sees them — 790 the older pack of 700, under
//     a code of its own, and 791, the edition nobody ever stocked (the one product with no history);
//   - 700, the product the screens open, as a WHOLE record — two pictures, a description, a 12.5% markup, 4 held back;
//   - the figures below, invented but CONSISTENT: a product's ready stock is the sum of its batches' ready, its
//     cost range their unit costs, its layers one per batch still holding stock, its movements their receipts and
//     picks. Every sixth product has nothing on a shelf, SL-03-ANG-006, -012, -018 … came in ONE delivery (one price, not
//     a range), every fourth has a restock on its way.
//
// WRITEABLE: preview.tsx calls `resetProductStub()` in its `beforeEach`.

import { Code, ConnectError } from "@connectrpc/connect";

import { CommonSortType } from "../src/gen/warehouse/common/v1/list_pb";
import { BatchOrigin, MovementKind, StockChangeType } from "../src/gen/warehouse/inventory/v1/inventory_pb";
import { ProductByIdsDataType, ProductDivision, ProductLockFilter, ProductRowSort, ProductStatus } from "../src/gen/warehouse/product/v1/product_pb";
import { Role } from "../src/gen/warehouse/role_base/v1/role_pb";
import { SAMPLE_LOST_WAREHOUSE, SAMPLE_PRODUCTS, SAMPLE_SELLER } from "../src/features/analytic/sample";
import { divisionsOf } from "../src/features/products/division";
import { addDays, jakartaDayOfUnix } from "../src/lib/jakartaDay";
import { productBatches, products as productFixtures, teams as teamFixtures, warehouseStock } from "./fixtures";
import { isEmptied, priceLogsOf, priceNow } from "./batchPriceScenario";
import { asCreatedWhenMarked } from "./createdBatchScenario";
import { filedProductsFrom, isLiveCategory, subtreeOf } from "./categoryStub";
import { productRefusal } from "./refusalStub";
import {
  discoverHistoryCalls,
  discoverStockCalls,
  productDiscoverCalls,
  productImagesCalls,
  productDailyCalls,
  productListCalls,
  productSupplierCalls,
  productUpdateCalls,
  resetProductListCalls,
} from "./productListScenario";
import { carriesAnyTag, productTagScenario, resetProductTagScenario, tagsOnWire } from "./productTagScenario";
import { isFormerCode, resetProductCodeScenario } from "./productCodeScenario";
import { productEditChanges, recordProductEdit } from "./teamCodeStub";
import { sessionScenario } from "./sessionScenario";

type Image = { url: string; thumbnailUrl: string };
type ProductRow = (typeof productFixtures)[number] & { images: Image[] };

const FIGURED_TEAM = 15n;
const WAREHOUSE_ROLES: Role[] = [Role.WAREHOUSE_OWNER, Role.WAREHOUSE_ADMIN, Role.WAREHOUSE_STAFF];

/** An Analytic sample product as a by-ids row — undefined for any other id. */
function analyticSampleProduct(id: bigint): ProductRow | undefined {
  const sample = SAMPLE_PRODUCTS.find((p) => p.id === id.toString());
  if (!sample) return undefined;

  return {
    ...productFixtures[0]!,
    id,
    teamId: BigInt(SAMPLE_SELLER),
    productCode: `MEL-SMP-${sample.id}`,
    name: sample.name,
    archived: false,
    crossMarkupBps: 0,
    reservedStock: 0,
    images: [],
  };
}

const ARCHIVED: ProductRow[] = [
  {
    id: 790n, teamId: FIGURED_TEAM, productCode: "SL-03-ANG-001-L", name: "Minyak Goreng Sawit 2L — Kemasan Lama",
    description: "", categoryId: 54n, defaultImageUrl: "", defaultImageThumbnailUrl: "",
    archived: true, crossMarkupBps: 0, crossLocked: false, reservedStock: 0, images: [],
  },
  {
    id: 791n, teamId: FIGURED_TEAM, productCode: "SL-03-ANG-LAMA", name: "Kopi Sachet Isi 10 — Edisi Lama",
    description: "", categoryId: 54n, defaultImageUrl: "", defaultImageThumbnailUrl: "",
    archived: true, crossMarkupBps: 0, crossLocked: false, reservedStock: 0, images: [],
  },
];

// Flat drawings standing in for two photos of 700 — the front of the bottle and its label — so the detail page's
// gallery and the form's thumbnails have something to show. Inline, so no story waits on a network image.
const drawing = (body: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 64 64">${body}</svg>`,
  )}`;
const MINYAK_FRONT = drawing(
  `<rect width="64" height="64" fill="#fef9c3"/>` +
    `<rect x="27" y="6" width="10" height="7" rx="2" fill="#dc2626"/>` +
    `<path d="M24 13h16l4 10v33a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4V23z" fill="#facc15" stroke="#ca8a04" stroke-width="1.5"/>` +
    `<rect x="22" y="30" width="20" height="14" rx="2" fill="#16a34a"/>`,
);
const MINYAK_LABEL = drawing(
  `<rect width="64" height="64" fill="#f0fdf4"/>` +
    `<rect x="12" y="12" width="40" height="40" rx="4" fill="#ffffff" stroke="#16a34a" stroke-width="1.5"/>` +
    `<rect x="18" y="20" width="28" height="3" rx="1" fill="#16a34a"/>` +
    `<rect x="18" y="28" width="22" height="2" rx="1" fill="#a3a3a3"/>` +
    `<rect x="18" y="34" width="25" height="2" rx="1" fill="#a3a3a3"/>` +
    `<rect x="18" y="40" width="16" height="2" rx="1" fill="#a3a3a3"/>`,
);

// 700 is the product the screens open, so it carries a whole record: a gallery, a description, a markup for another
// team and a hold-back. Its lock stays OFF — the list's lock story turns it on.
const MINYAK: Partial<ProductRow> = {
  description: "Minyak goreng kelapa sawit, botol 2 liter. Disimpan di rak kering, jauh dari sinar matahari.",
  crossMarkupBps: 1250,
  reservedStock: 4,
  images: [
    { url: MINYAK_FRONT, thumbnailUrl: MINYAK_FRONT },
    { url: MINYAK_LABEL, thumbnailUrl: MINYAK_LABEL },
  ],
};

let rows: ProductRow[] = [];

// CategoryDelete asks this stub how many LIVE products are filed on a category (a-category-holding-products-is-not-deleted)
// — directly on it, archived ones left out, as product_v1.LiveProductsFiled counts. Read at call time, so every story's
// own products count.
filedProductsFrom((categoryId) => rows.filter((p) => !p.archived && p.categoryId === categoryId).length);

// Whether the Analytic sample's products are CATALOGUE rows for this story (`listAnalyticSampleProducts`) — off by
// default, so no other picker story meets them.
let analyticSamplesListed = false;

// The products with NO HISTORY — never stocked, ordered or restocked: 791, and whatever a story creates. Only these may
// be deleted, or have their code's part corrected, as the server's history reader decides (product_history.go).
let neverUsed = new Set<bigint>();

// Team 15's open transfers for THIS story (`transfersInTransitForStory`) — null = the sample, IN_TRANSIT_SAMPLE below.
let inTransitLines: InTransitLine[] | null = null;

// Each owner batch's expiry for ONE story (`ownerBatchExpiriesForStory`) — days from today by batch id, null = none.
// null as a whole = the sample's (a year after it arrived).
let batchExpiryDays: Record<string, number | null> | null = null;

/** For ONE story (its `beforeEach`): OwnerBatchList's batches expire this many days from today (null = no expiry). */
export function ownerBatchExpiriesForStory(days: Record<string, number | null>) {
  batchExpiryDays = { ...days };
}

// The samples handed out of team 15's products for THIS story (`ownerSampleForStory`) — none by default.
type OwnerSample = { productId: bigint; quantity: bigint; recipient: string; note: string };
let ownerSamples: OwnerSample[] = [];

/**
 * For ONE story (its `beforeEach`): `quantity` of `productId` handed out as a SAMPLE to `recipient`, the staff's `note`
 * beside it (a-sample-keeps-its-recipient) — the newest row of OwnerStockHistory, drawn from the newest batch in the lens
 * that holds that many, its `recipient` set as the server sets it on a sample row only.
 */
export function ownerSampleForStory(productId: bigint, quantity: bigint, recipient: string, note = "") {
  ownerSamples.push({ productId, quantity, recipient, note });
}

// PEMASOK'S rows for ONE story (`productSuppliersForStory`) — added after a product's own; null = the sample's alone.
// Declared above the module's resetProductStub() call, which writes it (a `let` below it would not exist yet).
type SupplierGoodsRow = {
  supplierId: bigint;
  storeId: bigint;
  warehouseId: bigint;
  deliveries: bigint;
  units: bigint;
  lastDeliveryUnix: bigint;
  lastUnitCost: number;
};
let extraSupplierRows: { productId: bigint; rows: SupplierGoodsRow[] } | null = null;

/**
 * For ONE story (its `beforeEach`): more Pemasok rows of `productId` — each already one (supplier, store) pair IN its
 * warehouse — drawn after the product's own, as the server pages them. For a long list (the pager) or a deleted supplier.
 */
export function productSuppliersForStory(productId: bigint, rows: SupplierGoodsRow[]) {
  extraSupplierRows = { productId, rows: rows.map((r) => ({ ...r })) };
}

// KELUAR MASUK HARIAN for ONE story (`productDailyMovesForStory`): the fold rows of `productId` that REPLACE the ones its
// stock history gives — each `daysAgo` the stub's today, in its warehouse, one change type's net units. Today's stock
// stays the product's own (its shelves), so Sisa still reads back from it. `dailyMapping` is the Masuk/Keluar split the
// stub answers with — "A", the server's (every movement by its direction), unless a MOCK story of the owner's Q2 asks for
// "B" (sales and purchases only). Declared above the module's resetProductStub() call, which writes them.
export type DailyFoldRow = { daysAgo: number; warehouseId: bigint; changeType: StockChangeType; units: bigint };
let dailyRows: { productId: bigint; rows: DailyFoldRow[] } | null = null;
let dailyMapping: "A" | "B" = "A";

/** For ONE story (its `beforeEach`): the fold rows of `productId` (they replace what its stock history gives). */
export function productDailyMovesForStory(productId: bigint, rows: DailyFoldRow[]) {
  dailyRows = { productId, rows: rows.map((r) => ({ ...r })) };
}

/** For ONE MOCK story of the owner's Q2: answer Masuk/Keluar as option B — restocks in, orders out, nothing else. */
export function dailyMappingForStory(option: "A" | "B") {
  dailyMapping = option;
}

function ownerBatchExpiry(batchId: bigint, acceptedAt: bigint): bigint {
  const days = batchExpiryDays?.[batchId.toString()];
  if (days === undefined) return acceptedAt + 365n * DAY;
  if (days === null) return 0n;
  return BigInt(Math.floor(Date.now() / 1000)) + BigInt(days) * DAY;
}

export function resetProductStub() {
  resetProductListCalls();
  // The products' tags and what each list was filtered by (productTagScenario.ts) — the catalogue's, so reset with it.
  resetProductTagScenario();
  // The former codes a story set for the pick scan (productCodeScenario.ts, backlog #152) — read with the catalogue.
  resetProductCodeScenario();
  extraSupplierRows = null;
  dailyRows = null;
  dailyMapping = "A";
  batchExpiryDays = null;
  ownerSamples = [];
  rows = [...productFixtures.map((p) => ({ ...p, images: [] as Image[] })), ...ARCHIVED.map((p) => ({ ...p }))];
  neverUsed = new Set([791n]);
  analyticSamplesListed = false;
  inTransitLines = null;

  const minyak = rows.find((r) => r.id === 700n)!;
  Object.assign(minyak, MINYAK, { images: [...MINYAK.images!] });
  withCover(minyak);
}

resetProductStub();

/**
 * Change one product for ONE story, from its `beforeEach`. The stub holds COPIES of the fixtures, so flipping a flag
 * on a fixture object no longer reaches it — and the next story's reset puts this back, with no cleanup to forget.
 */
export function patchProduct(productId: bigint, patch: Partial<ProductRow>) {
  Object.assign(rows.find((r) => r.id === productId)!, patch);
}

/**
 * A STORY'S SETUP: `count` more products filed under ONE category, spread over three teams (the Kategori page's count is
 * every team's), `archived` ones too when asked — the count leaves those out (ProductCategoryCounts). Ids from 9000, so
 * no fixture is touched; the next story's reset takes them away.
 */
export function fileProductsForStory(categoryId: bigint, count: number, opts: { archived?: boolean } = {}) {
  let id = rows.reduce((max, r) => (r.id > max ? r.id : max), 8999n);
  for (let i = 0; i < count; i++) {
    id += 1n;
    const teamId = [11n, 12n, 13n][i % 3]!;
    rows.push({
      ...productFixtures[0]!,
      id,
      teamId,
      productCode: `CAT${categoryId}-${id}`,
      name: `Produk ${id}`,
      categoryId,
      archived: opts.archived ?? false,
      images: [],
    });
  }
}

/**
 * A STORY'S SETUP: products of teams the fixtures do not hold — another selling team's own product a return map points
 * at (Produk Turunan), named by ProductByIds like any other. The next story's reset takes them away.
 */
export function productsForStory(...added: { id: bigint; teamId: bigint; productCode: string; name: string; imageUrl?: string }[]) {
  for (const p of added) {
    rows.push({
      ...productFixtures[0]!,
      id: p.id,
      teamId: p.teamId,
      productCode: p.productCode,
      name: p.name,
      defaultImageUrl: p.imageUrl ?? "",
      defaultImageThumbnailUrl: p.imageUrl ?? "",
      archived: false,
      crossMarkupBps: 0,
      crossLocked: false,
      reservedStock: 0,
      images: [],
    });
  }
}

/**
 * A `beforeEach` (via productScenario's `withAnalyticSampleProducts`): the Analytic sample's products (201–206, Toko
 * Melati's — the ones Lost stock's stub loses) become Toko Melati's catalogue rows, and each counts as HELD in the
 * warehouse the sample lost it in (`analyticSamplesHeldHere`), so the composer's product filter can find them by the
 * real searches — ProductList for the seller, WarehouseProductSearch for the warehouse. The next story's reset takes
 * them away.
 */
export function listAnalyticSampleProducts() {
  if (analyticSamplesListed) return;

  analyticSamplesListed = true;
  for (const sample of SAMPLE_PRODUCTS) rows.push(analyticSampleProduct(BigInt(sample.id))!);
}

/** The Analytic sample's products held in this warehouse — none unless a story listed them. */
export function analyticSamplesHeldHere(warehouseId: bigint): bigint[] {
  if (!analyticSamplesListed) return [];

  return SAMPLE_PRODUCTS.filter((p) => SAMPLE_LOST_WAREHOUSE[p.id] === warehouseId.toString()).map((p) => BigInt(p.id));
}

/** The live catalogue — what every other stub (and every picker) reads. */
export const liveProducts = () => rows.filter((r) => !r.archived);

/** Every row, archived included — what productScenario's `productsNow()` hands the bundle stub and the order form. */
export const allProducts = () => rows;

type PageReq = { page?: bigint; limit?: bigint } | undefined;

function paged<R>(slice: string, all: R[], idOf: (r: R) => bigint, page: PageReq) {
  const limit = Number(page?.limit ?? 20n) || 20;
  const current = Number(page?.page ?? 1n) || 1;
  const window = all.slice((current - 1) * limit, current * limit);
  const mapData: Record<string, R> = {};
  for (const row of window) mapData[idOf(row).toString()] = row;

  return {
    items: [{ d: { case: slice, value: { mapData } } }],
    ids: window.map(idOf),
    // `currentPage` and `totalPage` are plain numbers on the wire; only `totalItems` is an int64.
    pageInfo: { currentPage: current, totalPage: Math.max(1, Math.ceil(all.length / limit)), totalItems: BigInt(all.length) },
  };
}

const matches = (q: string | undefined, ...fields: string[]) => {
  const term = (q ?? "").trim().toLowerCase();
  return term === "" || fields.some((f) => f.toLowerCase().includes(term));
};

function find(teamId: bigint, productId: bigint): ProductRow {
  const row = rows.find((r) => r.id === productId && r.teamId === teamId);
  if (!row) throw productRefusal("product not found", Code.NotFound, { case: "productNotFound", value: {} });
  return row;
}

// A PRODUCT'S DIVISION(S) as ProductDiscover answers them (a-research-team-marks-its-research-products) — the screen's own
// rule (division.ts `divisionsOf`, a copy of the server's team_marks.go), never a second copy here: Prioritas while its
// team is a priority team, Riset while its team is a research team AND it is marked, else Umum. The teams' marks are read
// as they stand NOW (teamMarkStub writes the fixture teams), so a mark set in a story moves the cards on the next read.
function divisionsOfRow(p: ProductRow): ProductDivision[] {
  const team = teamFixtures.find((t) => t.id === p.teamId);

  return divisionsOf({
    teamPriority: team?.priorityProduct ?? false,
    teamResearch: team?.research ?? false,
    productResearch: p.research ?? false,
  });
}

// Whether a team is a research team now — the only team whose products' Riset switch may CHANGE (product_update.go).
function isResearchTeam(teamId: bigint): boolean {
  return teamFixtures.find((t) => t.id === teamId)?.research === true;
}

/** A product's division(s) as ProductDiscover answers them NOW — what a story picks a card by (what it shows). */
export function discoverDivisionsOf(productId: bigint): ProductDivision[] {
  const row = rows.find((r) => r.id === productId);

  return row ? divisionsOfRow(row) : [];
}

// The stored code: the team's code, a dash, the team's part — composed by the server, never typed whole.
function composeCode(teamId: bigint, part: string): string {
  const teamCode = teamFixtures.find((t) => t.id === teamId)?.teamCode ?? "";
  if (teamCode === "") throw new ConnectError("the team has no team code to compose a product code with", Code.FailedPrecondition);
  return `${teamCode}-${part.trim()}`;
}

// One code per row, over EVERY row — an archived product keeps its code.
function requireFreeCode(productCode: string, self?: bigint) {
  if (rows.some((r) => r.productCode === productCode && r.id !== self)) {
    throw productRefusal(
      "a product with this product code already exists — an archived one keeps its code, so check the archive too",
      Code.AlreadyExists,
      { case: "productCodeTaken", value: {} },
    );
  }
}

// A product is filed only on a LIVE category (a-category-holding-products-is-not-deleted, #318): a create, or an edit that
// moves the product, naming a deleted one is refused with ProductServiceError.categoryDeleted, as product_service refuses it.
function requireLiveCategory(categoryId: bigint) {
  if (categoryId !== 0n && !isLiveCategory(categoryId)) {
    throw productRefusal(`this category was deleted — pick another (category ${categoryId})`, Code.FailedPrecondition, {
      case: "categoryDeleted",
      value: { categoryId },
    });
  }
}

// A declaration, not a const: the seed above calls it at module load, before this line runs.
function withCover(row: ProductRow) {
  row.defaultImageUrl = row.images[0]?.url ?? "";
  row.defaultImageThumbnailUrl = row.images[0]?.thumbnailUrl ?? row.images[0]?.url ?? "";
}

export const productService = {
  // THE KATEGORI PAGE'S PRODUK COUNT as the server counts it (product_category_counts.go): every team's products filed
  // DIRECTLY on each category, archived ones and category 0 left out, one row per category holding any, in id order. A
  // branch's figure is the page's to make (productCounts.ts). Root / the Administrator on the server; a stub plays no
  // policy.
  productCategoryCounts: () => {
    const counts = new Map<bigint, bigint>();
    for (const p of rows) {
      if (p.archived || p.categoryId === 0n) continue;
      counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0n) + 1n);
    }

    return {
      counts: [...counts]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([categoryId, products]) => ({ categoryId, products })),
    };
  },

  // PAGED, because a caller genuinely walks it: OwnStockedProductPicker collects a team's whole catalogue 200 ids at a
  // time and stops on a short page. In the fixtures' own order (the server sorts newest first unless asked), so the
  // pickers' stories keep their first rows; a sort by name or SKU is honoured.
  //
  // THE LOCK AND THE STOCK'S AGE are narrowed here as the server does (stock_narrower.go, over inventory's batches through
  // the composition root): a way of the lock reads the two fields; LOCKED_NOW is a minimum with the ready stock of EVERY
  // warehouse under it (a-minimum-closes-only-under-it — at exactly it, open; nothing on a shelf is under any); an age
  // keeps a product whose oldest READY batch in the lens (`stockWarehouseId`, 0 = every one) arrived at least N whole days
  // before now — the clock the Umur stok column reads, so the filter and the column agree. Each request is recorded
  // (productListScenario.ts).
  //
  // THE TAGS (product_tag.proto, products-have-their-own-tag-list): each row carries its product's tags — the owning
  // team's list — and `tag_ids` keeps a product carrying ANY of them, inside the one count and page
  // (productTagScenario.ts records what was asked).
  productList: (req: {
    teamId: bigint;
    filter?: { q?: string; status?: ProductStatus; lock?: ProductLockFilter; stockAgeMinDays?: number; tagIds?: bigint[] };
    stockWarehouseId?: bigint;
    sort?: { sortType?: CommonSortType; s?: { case?: string; value?: unknown } };
    page?: PageReq;
  }) => {
    const archived = req.filter?.status === ProductStatus.ARCHIVED;
    const lock = req.filter?.lock ?? ProductLockFilter.UNSPECIFIED;
    const days = req.filter?.stockAgeMinDays ?? 0;
    const lens = req.stockWarehouseId ?? 0n;
    productListCalls.push({
      teamId: req.teamId,
      q: req.filter?.q ?? "",
      lock,
      stockAgeMinDays: days,
      stockWarehouseId: lens,
      limit: Number(req.page?.limit ?? 0),
    });
    const tagIds = [...(req.filter?.tagIds ?? [])];
    productTagScenario.listTagIds.push(tagIds);
    const by = req.sort?.s?.case === "product" ? (req.sort.s.value as ProductRowSort) : ProductRowSort.UNSPECIFIED;
    const dir = req.sort?.sortType === CommonSortType.ASC ? 1 : -1;
    const list = rows
      // The term on the name or the code now, or a FORMER code typed whole (product_term_clause.go, backlog #152).
      .filter(
        (p) =>
          p.teamId === req.teamId &&
          p.archived === archived &&
          (matches(req.filter?.q, p.name, p.productCode) || isFormerCode(req.filter?.q, p.id)),
      )
      .filter((p) => inLockWay(p, lock) && agedAtLeast(p.id, days, lens))
      .filter((p) => carriesAnyTag(p.id, tagIds))
      .sort((a, b) =>
        by === ProductRowSort.NAME
          ? a.name.localeCompare(b.name) * dir
          : by === ProductRowSort.PRODUCT_CODE
            ? a.productCode.localeCompare(b.productCode) * dir
            : 0,
      )
      .map((p) => ({ ...p, tags: tagsOnWire(p.id) }));
    return paged("product", list, (p) => p.id, req.page);
  },

  // Discovery looks ACROSS teams — `team_id` is an authorization scope here and must NOT narrow the rows. Its two
  // real narrowings apply (the in-dialog team filter, "other teams only"), and an EMPTY id list is no narrowing.
  // A sort by name or SKU is honoured, as productList's is; without one, the fixtures' own order.
  //
  // KUNCI as the server narrows it (discover-filters-by-lock, stock_narrower.go): CLOSED = locked by its owner, or a
  // minimum the ready stock of EVERY warehouse is UNDER (the same figures DiscoverStockByIds answers the cards with);
  // ORDERABLE = every other. The list's own lock values are refused here, as the server refuses them. Each request is
  // recorded (productListScenario.ts).
  //
  // GUDANG, STOK SIAP, HARGA CROSS AND KATEGORI as the server narrows them (discover_narrowing.go), over the very figures
  // DiscoverStockByIds answers the cards with (`discoverStockSample`), so a card never contradicts the filter that kept
  // it: a warehouse keeps what holds ready units there; the ready range and the cross range read that warehouse (or
  // every one), both ends included, no max = open; a product with nothing ready has no cross price; a category keeps
  // its whole subtree (categoryStub `subtreeOf`).
  productDiscover: (req: {
    teamId: bigint;
    ownerTeamId: bigint;
    excludeOwnTeam: boolean;
    includeLocked: boolean;
    ownerTeamIds: bigint[];
    excludeOwnerTeamIds: bigint[];
    filter?: { q?: string; lock?: ProductLockFilter; stockAgeMinDays?: number };
    sort?: { sortType?: CommonSortType; s?: { case?: string; value?: unknown } };
    page?: PageReq;
    warehouseId?: bigint;
    categoryId?: bigint;
    ready?: { min: bigint; max?: bigint };
    crossPrice?: { min: number; max?: number };
    division?: ProductDivision;
  }) => {
    const by = req.sort?.s?.case === "product" ? (req.sort.s.value as ProductRowSort) : ProductRowSort.UNSPECIFIED;
    const dir = req.sort?.sortType === CommonSortType.ASC ? 1 : -1;
    const lock = req.filter?.lock ?? ProductLockFilter.UNSPECIFIED;
    const warehouseId = req.warehouseId ?? 0n;
    const categoryId = req.categoryId ?? 0n;
    const division = req.division ?? ProductDivision.UNSPECIFIED;
    productDiscoverCalls.push({
      q: req.filter?.q ?? "",
      lock,
      includeLocked: req.includeLocked,
      limit: Number(req.page?.limit ?? 0),
      warehouseId,
      categoryId,
      ready: req.ready ? { min: req.ready.min, max: req.ready.max } : undefined,
      crossPrice: req.crossPrice ? { min: req.crossPrice.min, max: req.crossPrice.max } : undefined,
      division,
    });
    const inCategory = categoryId === 0n ? undefined : subtreeOf(categoryId);
    if (
      (lock !== ProductLockFilter.UNSPECIFIED && lock !== ProductLockFilter.CLOSED && lock !== ProductLockFilter.ORDERABLE) ||
      (req.filter?.stockAgeMinDays ?? 0) > 0
    ) {
      throw productRefusal(
        "the lock's ways, the lock-now and the stock-age filters narrow a team's own product list only",
        Code.InvalidArgument,
        { case: "listOnlyFilter", value: {} },
      );
    }

    return paged(
      "product",
      liveProducts()
        .filter(
          (p) =>
            // One its owner locked only when asked — the Discover page asks, a picker never does (product_discover.go,
            // a-locked-product-shows-on-discover). An archived one is already gone: this reads the live catalogue.
            (req.includeLocked || !p.crossLocked) &&
            (req.ownerTeamId === 0n || p.teamId === req.ownerTeamId) &&
            (!req.excludeOwnTeam || p.teamId !== req.teamId) &&
            (req.ownerTeamIds.length === 0 || req.ownerTeamIds.includes(p.teamId)) &&
            (req.excludeOwnerTeamIds.length === 0 || !req.excludeOwnerTeamIds.includes(p.teamId)) &&
            matches(req.filter?.q, p.name, p.productCode) &&
            inDiscoverLock(p, lock) &&
            (inCategory === undefined || inCategory.includes(p.categoryId)) &&
            onDiscoverShelf(p, warehouseId, req.ready, req.crossPrice),
        )
        // Each row with its division(s), and narrowed to the chip's (team_marks.go `narrowByDivision`): Prioritas, Riset or
        // Umum keeps the rows whose divisions name it — Umum only one that is neither; Semua (UNSPECIFIED) keeps all.
        .map((p) => ({ ...p, divisions: divisionsOfRow(p) }))
        .filter((p) => division === ProductDivision.UNSPECIFIED || p.divisions.includes(division))
        .sort((a, b) =>
          by === ProductRowSort.NAME
            ? a.name.localeCompare(b.name) * dir
            : by === ProductRowSort.PRODUCT_CODE
              ? a.productCode.localeCompare(b.productCode) * dir
              : 0,
        ),
      (p) => p.id,
      req.page,
    );
  },

  // Any team's, archived or not — an unknown id is simply ABSENT. The Analytic sample's products (201–206, Toko
  // Melati's, the ones Lost stock's stub loses) are answered too, by-ids only, so a served product row is named by this
  // lookup as on the server — never a catalogue row, so no list or picker sees them, unless a story lists them
  // (`listAnalyticSampleProducts`, for the Analytic product filter).
  //
  // The IMAGES slice (the discover detail's gallery, the-discover-detail-shows-no-markup) answers each product's pictures
  // in order, an empty list for one with none — and, as on the server, is refused to a WAREHOUSE role: it is Discover's,
  // and Discover serves no warehouse. Every other slice reads as before; a request with no data_request is the row.
  productByIds: (req: { teamId?: bigint; filter?: { ids?: bigint[] }; dataRequest?: ProductByIdsDataType[] }) => {
    const types = req.dataRequest?.length ? req.dataRequest : [ProductByIdsDataType.PRODUCT];
    const withImages = types.includes(ProductByIdsDataType.IMAGES);
    if (withImages) {
      productImagesCalls.push({ teamId: req.teamId ?? 0n, ids: [...(req.filter?.ids ?? [])] });
      if (WAREHOUSE_ROLES.includes(sessionScenario.role)) {
        throw new ConnectError("a product's gallery is read on Discover, which serves selling teams only", Code.PermissionDenied);
      }
    }
    const items: Record<string, unknown> = {};
    for (const id of req.filter?.ids ?? []) {
      const row = rows.find((r) => r.id === id) ?? analyticSampleProduct(id);
      if (!row) continue;
      const slices: unknown[] = [];
      if (types.some((t) => t !== ProductByIdsDataType.IMAGES)) {
        slices.push({ d: { case: "product", value: { mapData: { [id.toString()]: row } } } });
      }
      if (withImages) {
        slices.push({ d: { case: "images", value: { mapData: { [id.toString()]: { items: row.images.map((im) => ({ ...im })) } } } } });
      }
      items[id.toString()] = { items: slices };
    }
    return { items };
  },

  // The owning team's read of one product — with its tags (`Product.tags`), as only ProductDetail carries them.
  productDetail: (req: { teamId: bigint; productId: bigint }) => ({
    product: { ...find(req.teamId, req.productId), tags: tagsOnWire(req.productId) },
  }),

  productCreate: (req: {
    teamId: bigint;
    productCodePart: string;
    name: string;
    description: string;
    categoryId: bigint;
    // A plain list on create — only the update wraps it, to tell "leave alone" from "replace".
    images?: Image[];
    crossMarkupBps: number;
    crossLocked: boolean;
    reservedStock: number;
  }) => {
    const productCode = composeCode(req.teamId, req.productCodePart);
    requireFreeCode(productCode);
    requireLiveCategory(req.categoryId);
    const id = rows.reduce((max, r) => (r.id > max ? r.id : max), 0n) + 1n;
    neverUsed.add(id);
    const row: ProductRow = {
      id, teamId: req.teamId, productCode, name: req.name, description: req.description, categoryId: req.categoryId,
      defaultImageUrl: "", defaultImageThumbnailUrl: "", archived: false, crossMarkupBps: req.crossMarkupBps,
      crossLocked: req.crossLocked, reservedStock: req.reservedStock, images: (req.images ?? []).map((im) => ({ ...im })),
    };
    withCover(row);
    rows.push(row);
    return { product: row };
  },

  // Absent = leave alone; `images` is a wrapper, so present = replace with exactly these.
  productUpdate: (req: {
    teamId: bigint;
    productId: bigint;
    productCodePart?: string;
    name?: string;
    description?: string;
    categoryId?: bigint;
    images?: { items?: Image[] };
    crossMarkupBps?: number;
    crossLocked?: boolean;
    reservedStock?: number;
    research?: boolean;
  }) => {
    productUpdateCalls.push({ ...req });
    const row = find(req.teamId, req.productId);
    // THE RISET SWITCH (a-research-team-marks-its-research-products): a CHANGE is refused unless the product's team is a
    // research team now — the mark it has already asks nothing, as product_update.go. Refused before anything lands.
    if (req.research !== undefined && req.research !== (row.research ?? false) && !isResearchTeam(row.teamId)) {
      throw productRefusal(
        "this team is not a research team — only a research team's products can be marked Riset",
        Code.FailedPrecondition,
        { case: "notAResearchTeam", value: { teamId: row.teamId } },
      );
    }
    // A correction of the code: only while the product has no history, and refused before anything else lands.
    const productCode = req.productCodePart !== undefined ? composeCode(req.teamId, req.productCodePart) : row.productCode;
    // What the edit changes, read before it lands — the history line an override edit writes (#179, teamCodeStub.ts).
    const changes = productEditChanges(row, req, productCode);
    // A MOVE to a deleted category is refused before anything lands; the category it already has is not a move.
    if (req.categoryId !== undefined && req.categoryId !== row.categoryId) requireLiveCategory(req.categoryId);
    if (productCode !== row.productCode) {
      if (!neverUsed.has(row.id)) {
        throw productRefusal(
          "this product has a history — a stock movement, an order line or a restock line — so its code is fixed",
          Code.FailedPrecondition,
          { case: "productCodeFixed", value: { productId: row.id } },
        );
      }
      requireFreeCode(productCode, row.id);
      row.productCode = productCode;
    }
    if (req.name !== undefined) row.name = req.name;
    if (req.description !== undefined) row.description = req.description;
    if (req.categoryId !== undefined) row.categoryId = req.categoryId;
    if (req.crossMarkupBps !== undefined) row.crossMarkupBps = req.crossMarkupBps;
    if (req.crossLocked !== undefined) row.crossLocked = req.crossLocked;
    if (req.reservedStock !== undefined) row.reservedStock = req.reservedStock;
    if (req.research !== undefined) row.research = req.research;
    if (req.images) {
      row.images = [...(req.images.items ?? [])];
      withCover(row);
    }
    recordProductEdit(req.teamId, req.productId, changes);
    return { product: row };
  },

  productArchive: (req: { teamId: bigint; productId: bigint }) => {
    find(req.teamId, req.productId).archived = true;
    return {};
  },

  // DELETE (a-used-product-is-archived-never-deleted): a product WITH HISTORY is refused, as the server refuses it. In the
  // samples every product has one but SL-03-ANG-LAMA, the edition nobody ever stocked — and whatever a story created.
  productDelete: (req: { teamId: bigint; productId: bigint }) => {
    const row = find(req.teamId, req.productId);
    if (!neverUsed.has(row.id)) {
      throw productRefusal(
        "this product has a history — a stock movement, an order line or a restock line — so it cannot be deleted: archive it instead",
        Code.FailedPrecondition,
        { case: "productHasHistory", value: { productId: row.id } },
      );
    }
    rows = rows.filter((r) => r !== row);
    return {};
  },

  // Same id, same code: an archived product kept its code, so the way back cannot collide.
  productUnarchive: (req: { teamId: bigint; productId: bigint }) => {
    const row = find(req.teamId, req.productId);
    row.archived = false;
    return { product: row };
  },
};

// ── The owner-side figures, for team 15's catalogue ──────────────────────────────────────────────────────────────

const DAY = 86_400n;
// A fixed day, so every render — and every story — draws the same dates.
const NOW = BigInt(Date.UTC(2026, 9, 8) / 1000);
const GUDANG_PUSAT = 11n;
const GUDANG_CABANG = 14n;

interface SampleBatch {
  id: bigint;
  warehouseId: bigint;
  arrived: bigint;
  ready: bigint;
  unitCost: number;
  acceptedAt: bigint;
}

const figured = (productId: bigint) => {
  const row = liveProducts().find((r) => r.id === productId);
  return row && row.teamId === FIGURED_TEAM ? row : undefined;
};

/**
 * A product's batches as the reads answer them — as minted, unless a Koreksi Harga story corrected one's price or emptied
 * it (batchPriceScenario.ts). Every other story reads the minted set.
 */
function batchesOf(productId: bigint): SampleBatch[] {
  return mintedBatchesOf(productId).map((b) => ({
    ...b,
    unitCost: priceNow(b.id, b.unitCost),
    ready: isEmptied(b.id) ? 0n : b.ready,
  }));
}

/** One batch's facts for BatchRevalue's stub (batchPriceStub.ts) — `undefined` for one not sampled here. */
export function sampleBatchForPrice(batchId: bigint) {
  const productId = batchId / 10n;
  const minted = mintedBatchesOf(productId).find((b) => b.id === batchId);
  const b = batchesOf(productId).find((x) => x.id === batchId);
  if (!minted || !b) return undefined;
  return {
    teamId: FIGURED_TEAM,
    warehouseId: b.warehouseId,
    productId,
    units: b.ready,
    price: b.unitCost,
    value: Number(b.ready) * b.unitCost,
    minted: minted.unitCost,
  };
}

/** A product's batches as minted — none for every sixth; one or two in Gudang Pusat and one in Gudang Cabang otherwise. */
function mintedBatchesOf(productId: bigint): SampleBatch[] {
  if (!figured(productId)) return [];
  const n = Number(productId % 997n);
  if (n % 6 === 0) return [];
  const cost = 8_000 + ((n * 911) % 40_000);
  const first: SampleBatch = { id: productId * 10n + 1n, warehouseId: GUDANG_PUSAT, arrived: 60n, ready: BigInt(10 + ((n * 7) % 40)), unitCost: cost, acceptedAt: NOW - BigInt(20 + (n % 30)) * DAY };
  // ONE DELIVERY, so ONE PRICE — ids 705, 711, 717 … (SL-03-ANG-006, -012, -018 …), so the list shows a single cost beside
  // the ranges rather than a range on every row.
  if (n % 6 === 3) return [first];
  const out: SampleBatch[] = [
    first,
    { id: productId * 10n + 2n, warehouseId: GUDANG_CABANG, arrived: 40n, ready: BigInt(5 + ((n * 11) % 30)), unitCost: cost + 1_500, acceptedAt: NOW - BigInt(5 + (n % 10)) * DAY },
  ];
  if (n % 2 === 0) {
    out.push({ id: productId * 10n + 3n, warehouseId: GUDANG_PUSAT, arrived: 24n, ready: 24n, unitCost: cost + 800, acceptedAt: NOW - BigInt(1 + (n % 4)) * DAY });
  }
  return out;
}

const inLens = (warehouseId: bigint | undefined) => (b: SampleBatch) => !warehouseId || b.warehouseId === warehouseId;

/**
 * What one warehouse's shelves hold of a team-15 product — its batches there, added up — so StockAvailability agrees with
 * the owner's own figures (the discover detail reads both). `undefined` for a product not figured, which keeps the
 * fixtures' shelf rule.
 */
export function shelfSample(productId: bigint, warehouseId: bigint): bigint | undefined {
  if (!figured(productId)) return undefined;
  return batchesOf(productId)
    .filter(inLens(warehouseId))
    .reduce((s, b) => s + b.ready, 0n);
}

/**
 * GOODS IN TRANSIT — team 15's open warehouse transfers, as OwnerStockByIds / OwnerStockStat read them
 * (in-transit-is-its-own-figure-beside-siap-and-dikirim): a line counts under its RECEIVING warehouse in a lens, its value
 * what the out-leg took. Already off the sender's shelf, so no batch below holds them.
 *
 *   700  SL-03-ANG-001  3 pcs  Gudang Pusat → Gudang Cabang  @ Rp 45.700 (batch 7001's price)   → Rp 137.100
 *   702  SL-03-ANG-003  8 pcs  Gudang Cabang → Gudang Pusat  @ Rp 9.500 — nothing on a shelf anywhere, only in transit
 *   every other product: 0
 *
 * A story changes them from its `beforeEach` with `transfersInTransitForStory(...)` (none = nothing in transit, the list
 * then has no Dalam transfer column — the-in-transit-column-shows-while-any-is-in-transit); the reset puts these back.
 */
export interface InTransitLine {
  productId: bigint;
  /** The RECEIVING warehouse — the lens it counts under. */
  to: bigint;
  qty: bigint;
  value: number;
}

export const IN_TRANSIT_SAMPLE: readonly InTransitLine[] = [
  { productId: 700n, to: GUDANG_CABANG, qty: 3n, value: 3 * 45_700 },
  { productId: 702n, to: GUDANG_PUSAT, qty: 8n, value: 8 * 9_500 },
];

/** For ONE story (its `beforeEach`): team 15's open transfers are these lines — none at all with no argument. */
export function transfersInTransitForStory(...lines: InTransitLine[]) {
  inTransitLines = [...lines];
}

function inTransitSample(productId: bigint, warehouseId: bigint | undefined) {
  const lines = (inTransitLines ?? IN_TRANSIT_SAMPLE).filter((l) => l.productId === productId && (!warehouseId || l.to === warehouseId));
  return {
    inTransitQty: lines.reduce((s, l) => s + l.qty, 0n),
    inTransitValue: lines.reduce((s, l) => s + l.value, 0),
  };
}

/** The OwnerStockItem a product's batches add up to, in a warehouse lens — `undefined` for a product not figured. */
export function ownerStockSample(productId: bigint, teamId: bigint, warehouseId: bigint | undefined) {
  if (teamId !== FIGURED_TEAM || !figured(productId)) return undefined;
  const n = Number(productId % 997n);
  const held = batchesOf(productId).filter(inLens(warehouseId)).filter((b) => b.ready > 0n);
  const costs = held.map((b) => b.unitCost);
  const ongoingQty = n % 4 === 0 ? BigInt(12 + (n % 20)) : 0n;
  return {
    readyQty: held.reduce((s, b) => s + b.ready, 0n),
    readyValue: held.reduce((s, b) => s + Number(b.ready) * b.unitCost, 0),
    ongoingQty,
    ongoingValueEst: Number(ongoingQty) * (costs[0] ?? 10_000),
    costMin: costs.length ? costs.reduce((a, b) => (b < a ? b : a)) : 0,
    costMax: costs.length ? costs.reduce((a, b) => (b > a ? b : a)) : 0,
    costKnown: costs.length > 0,
    oldestBatchUnix: held.length ? held.reduce((a, b) => (b.acceptedAt < a ? b.acceptedAt : a), held[0]!.acceptedAt) : 0n,
    lastRestockUnix: batchesOf(productId).reduce((a, b) => (b.acceptedAt > a ? b.acceptedAt : a), 0n),
    ...inTransitSample(productId, warehouseId),
  };
}

// ── Discover's card figures (DiscoverStockByIds) ──────────────────────────────────────────────────────────────────────

/**
 * What DiscoverStockByIds answers for one product, whoever asks — its OWNER's batches, as the server reads them: team 15's
 * catalogue from its sample batches (both warehouses), the fixture products from the fixture shelf (`warehouseStock`,
 * `productBatches` — Gudang Pusat only). On its way: team 15's every fourth, and Teh's 6 — bound for Gudang Pusat. The
 * cross price is the cost spread of the batches holding units in the lens with the product's markup on top; the cost
 * itself is never returned. `warehouseId` 0n = every warehouse; the total is every warehouse's whatever it says.
 */
export function discoverStockSample(productId: bigint, warehouseId: bigint) {
  const row = rows.find((r) => r.id === productId);
  const bps = row?.crossMarkupBps ?? 0;
  const lensed = (w: bigint) => warehouseId === 0n || w === warehouseId;

  let held: { warehouseId: bigint; ready: bigint; unitCost: number }[] = [];
  let ongoing = 0n;

  if (figured(productId)) {
    held = batchesOf(productId).filter((b) => b.ready > 0n);
    const n = Number(productId % 997n);
    ongoing = n % 4 === 0 ? BigInt(12 + (n % 20)) : 0n;
  } else if (row) {
    const key = productId.toString();
    held = (productBatches[key] ?? [])
      .filter((b) => b.quantity > 0n)
      .map((b) => ({ warehouseId: GUDANG_PUSAT, ready: b.quantity, unitCost: b.unitCost }));
    // The fixture shelf's own figure wins where the two disagree.
    if (held.length === 0 && (warehouseStock[key] ?? 0n) > 0n) {
      held = [{ warehouseId: GUDANG_PUSAT, ready: warehouseStock[key]!, unitCost: 0 }];
    }
    ongoing = key === "72" ? 6n : 0n;
  }

  const inLensHeld = held.filter((b) => lensed(b.warehouseId));
  // A fixture shelf's 0 is UNKNOWN, never free (fixtures.ts `productCosts`), so it prices nothing — the own product's
  // cost beside it reads a dash too.
  const costs = inLensHeld.map((b) => b.unitCost).filter((c) => figured(productId) || c > 0);
  const priced = (c: number) => c + (c * bps) / 10_000;

  return {
    productId,
    readyQty: inLensHeld.reduce((s, b) => s + b.ready, 0n),
    ongoingQty: lensed(GUDANG_PUSAT) ? ongoing : 0n,
    totalReadyQty: held.reduce((s, b) => s + b.ready, 0n),
    crossKnown: costs.length > 0,
    crossMin: costs.length ? priced(Math.min(...costs)) : 0,
    crossMax: costs.length ? priced(Math.max(...costs)) : 0,
  };
}

/** DiscoverStockByIds — one row per id asked, in the order asked, zeros included. Each call is recorded. */
export function discoverStockByIds(req: { teamId: bigint; productIds: bigint[]; warehouseId: bigint }) {
  discoverStockCalls.push({ productIds: [...req.productIds], warehouseId: req.warehouseId });
  return { items: req.productIds.map((id) => discoverStockSample(id, req.warehouseId)) };
}

/**
 * Whether a product passes Discover's Gudang, Stok siap and Harga cross — over the figures DiscoverStockByIds answers in
 * that warehouse (or every one). Never stocked reads 0 ready, so a range from 0 keeps it — but no warehouse and no cross
 * band does: it holds nothing there and has no price.
 */
function onDiscoverShelf(
  p: ProductRow,
  warehouseId: bigint,
  ready?: { min: bigint; max?: bigint },
  cross?: { min: number; max?: number },
): boolean {
  if (warehouseId === 0n && !ready && !cross) return true;
  const s = discoverStockSample(p.id, warehouseId);
  if (warehouseId !== 0n && s.readyQty === 0n) return false;
  if (ready && (s.readyQty < ready.min || (ready.max !== undefined && s.readyQty > ready.max))) return false;
  if (cross && (!s.crossKnown || s.crossMax < cross.min || (cross.max !== undefined && s.crossMin > cross.max))) return false;
  return true;
}

/** Whether a product is in Discover's Kunci pick — CLOSED: locked, or a minimum the every-warehouse total is under. */
function inDiscoverLock(p: ProductRow, lock: ProductLockFilter): boolean {
  if (lock !== ProductLockFilter.CLOSED && lock !== ProductLockFilter.ORDERABLE) return true;
  const closed =
    p.crossLocked || (p.reservedStock > 0 && discoverStockSample(p.id, 0n).totalReadyQty < BigInt(p.reservedStock));
  return lock === ProductLockFilter.CLOSED ? closed : !closed;
}

/** Whether a product's lock is the asked way — or, LOCKED_NOW, a minimum its ready stock in every warehouse is under. */
function inLockWay(p: ProductRow, lock: ProductLockFilter): boolean {
  const minimum = !p.crossLocked && p.reservedStock > 0;
  switch (lock) {
    case ProductLockFilter.MODE_OPEN:
      return !p.crossLocked && p.reservedStock === 0;
    case ProductLockFilter.MODE_MINIMUM:
      return minimum;
    case ProductLockFilter.MODE_ALWAYS:
      return p.crossLocked;
    case ProductLockFilter.LOCKED_NOW:
      return minimum && batchesOf(p.id).reduce((s, b) => s + b.ready, 0n) < BigInt(p.reservedStock);
    default:
      return true;
  }
}

/** Whether a product's oldest READY batch in the lens arrived at least `days` whole days ago — none on a shelf, no age. */
function agedAtLeast(productId: bigint, days: number, lens: bigint): boolean {
  if (days <= 0) return true;
  const cutoff = BigInt(Math.floor(Date.now() / 1000)) - BigInt(days) * DAY;
  return batchesOf(productId).some((b) => inLens(lens)(b) && b.ready > 0n && b.acceptedAt <= cutoff);
}

/** OwnerStockStat — the whole figured catalogue added up, in a lens; nothing for any other team. */
export function ownerStockStat(req: { teamId: bigint; filter?: { warehouseId?: bigint } }) {
  if (req.teamId !== FIGURED_TEAM) return { preview: undefined };
  const all = liveProducts()
    .filter((p) => p.teamId === FIGURED_TEAM)
    .map((p) => ownerStockSample(p.id, FIGURED_TEAM, req.filter?.warehouseId)!);
  return {
    preview: {
      readyQty: all.reduce((s, x) => s + x.readyQty, 0n),
      readyValue: all.reduce((s, x) => s + x.readyValue, 0),
      ongoingQty: all.reduce((s, x) => s + x.ongoingQty, 0n),
      ongoingValueEst: all.reduce((s, x) => s + x.ongoingValueEst, 0),
      inTransitQty: all.reduce((s, x) => s + x.inTransitQty, 0n),
      inTransitValue: all.reduce((s, x) => s + x.inTransitValue, 0),
      lastRestockUnix: all.reduce((a, x) => (x.lastRestockUnix > a ? x.lastRestockUnix : a), 0n),
    },
  };
}

/** When a product last sold and how many in 30 days — every seventh has never sold. */
function activityOf(productId: bigint) {
  if (!figured(productId)) return undefined;
  const n = Number(productId % 997n);
  if (n % 7 === 0) return { lastOrderUnix: 0n, soldQty30d: 0n };
  return { lastOrderUnix: NOW - BigInt(n % 9) * DAY - BigInt((n * 37) % 80_000), soldQty30d: BigInt(3 + ((n * 13) % 80)) };
}

export function orderProductActivityByIds(req: { teamId: bigint; filter?: { productIds?: bigint[] } }) {
  const items: Record<string, unknown> = {};
  if (req.teamId !== FIGURED_TEAM) return { items };
  for (const id of req.filter?.productIds ?? []) {
    const row = activityOf(id);
    if (row) items[id.toString()] = { items: [{ d: { case: "activity", value: { mapData: { [id.toString()]: row } } } }] };
  }
  return { items };
}

export function orderActivityStat(req: { teamId: bigint }) {
  if (req.teamId !== FIGURED_TEAM) return { preview: undefined };
  const all = liveProducts()
    .filter((p) => p.teamId === FIGURED_TEAM)
    .map((p) => activityOf(p.id)!);
  return {
    preview: {
      lastOrderUnix: all.reduce((a, x) => (x.lastOrderUnix > a ? x.lastOrderUnix : a), 0n),
      orders30d: all.reduce((s, x) => s + x.soldQty30d, 0n) / 3n,
    },
  };
}

/** OwnerCostLayerList — one layer per batch still holding stock, in the lens. */
export function ownerCostLayerList(req: { teamId: bigint; filter?: { productId?: bigint; warehouseId?: bigint }; page?: PageReq }) {
  const held = req.teamId === FIGURED_TEAM ? batchesOf(req.filter?.productId ?? 0n).filter(inLens(req.filter?.warehouseId)).filter((b) => b.ready > 0n) : [];
  const layers = held.map((b) => ({ id: b.id, unitCost: b.unitCost, costKnown: true, onHand: b.ready, amount: Number(b.ready) * b.unitCost }));
  return { ...paged("layer", layers, (l) => l.id, req.page), totalValue: layers.reduce((s, l) => s + l.amount, 0) };
}

/**
 * OwnerBatchList — the product's deliveries, newest first, in the lens. NO PRODUCT (0) is every product of the team's — the
 * selling team's Batch list (the-selling-team-has-a-batch-list) — every figured product's batches, newest first.
 */
export function ownerBatchList(req: { teamId: bigint; filter?: { productId?: bigint; warehouseId?: bigint }; page?: PageReq }) {
  const productId = req.filter?.productId ?? 0n;
  const products = req.teamId !== FIGURED_TEAM
    ? []
    : productId === 0n
      ? liveProducts().filter((p) => p.teamId === FIGURED_TEAM)
      : [figured(productId)].filter((p): p is ProductRow => p !== undefined);
  const list = products
    .flatMap((product) => batchesOf(product.id).map((b) => ({ product, b })))
    .filter(({ b }) => inLens(req.filter?.warehouseId)(b))
    // Newest first; one day's deliveries by the batch's own number, newest first, as the server orders them.
    .sort((x, y) => (x.b.acceptedAt === y.b.acceptedAt ? (x.b.id > y.b.id ? -1 : 1) : x.b.acceptedAt > y.b.acceptedAt ? -1 : 1))
    // A batch a story marked as created (batchStub's batchAsCreatedForStory) reads as the server sends one.
    .map(({ product, b }) => asCreatedWhenMarked({
      id: b.id,
      deliveryId: b.id,
      receiptNo: `RST-${b.id}`,
      productId: product.id,
      productCode: product.productCode,
      name: product.name,
      supplierId: 0n,
      unitCost: b.unitCost,
      costKnown: true,
      arrived: b.arrived,
      broken: 0n,
      used: b.arrived - b.ready,
      ready: b.ready,
      lost: 0n,
      lineCost: Number(b.arrived) * b.unitCost,
      readyValue: Number(b.ready) * b.unitCost,
      expiresOnUnix: ownerBatchExpiry(b.id, b.acceptedAt),
      createdAtUnix: b.acceptedAt - 3n * DAY,
      acceptedAtUnix: b.acceptedAt,
      createdBy: 61n,
      acceptedBy: 64n,
      origin: BatchOrigin.RESTOCK,
      warehouseId: b.warehouseId,
    }));
  return { ...paged("batch", list, (b) => b.id, req.page), readyValueTotal: list.reduce((s, b) => s + b.readyValue, 0) };
}

/** OwnerStockHistory — each batch's receipt and what was picked from it since, newest first, a running balance. */
export function ownerStockHistory(req: {
  teamId: bigint;
  filter?: { productId?: bigint; warehouseId?: bigint; kind?: MovementKind; fromUnix?: bigint; toUnix?: bigint };
  page?: PageReq;
}) {
  const product = figured(req.filter?.productId ?? 0n);
  if (req.teamId !== FIGURED_TEAM || !product) return paged("movement", [], (m: { id: bigint }) => m.id, req.page);

  const events = batchesOf(product.id)
    .filter(inLens(req.filter?.warehouseId))
    .flatMap((b) => {
      const out: {
        batch: SampleBatch;
        kind: MovementKind;
        delta: bigint;
        at: bigint;
        ref: string;
        logId?: bigint;
        reason?: string;
        actor?: bigint;
        correction?: ReturnType<typeof priceLogsOf>[number];
        recipient?: string;
      }[] = [{ batch: b, kind: MovementKind.RECEIVE, delta: b.arrived, at: b.acceptedAt, ref: `RST-${b.id}` }];
      if (b.arrived > b.ready) {
        out.push({ batch: b, kind: MovementKind.PICK, delta: -(b.arrived - b.ready), at: b.acceptedAt + 2n * DAY, ref: `ORD-${b.id}` });
      }
      // Each Koreksi Harga is a row that moved no unit (a batch_logs row, change_count 0), read as REVALUATION with its
      // price before and after and the value change (ledger_history.go). None unless a story corrected the batch.
      for (const l of priceLogsOf(b.id)) {
        out.push({ batch: b, kind: MovementKind.REVALUATION, delta: 0n, at: l.atUnix, ref: "", logId: l.id, reason: l.reason, actor: l.actorUserId, correction: l });
      }
      return out;
    })
    .sort((a, b) => (a.at < b.at ? -1 : 1));

  // A story's samples (`ownerSampleForStory`): after everything else, off the newest batch in the lens holding enough.
  for (const sample of ownerSamples.filter((x) => x.productId === product.id)) {
    const from = batchesOf(product.id)
      .filter(inLens(req.filter?.warehouseId))
      .filter((b) => b.ready >= sample.quantity)
      .sort((a, b) => (a.acceptedAt > b.acceptedAt ? -1 : 1))[0];
    if (!from) continue;
    const last = events.length > 0 ? events[events.length - 1]!.at : NOW;
    events.push({
      batch: from,
      kind: MovementKind.SAMPLE,
      delta: -sample.quantity,
      at: last + 3600n,
      ref: "",
      reason: sample.note,
      actor: 64n,
      recipient: sample.recipient,
    });
  }

  // Every row carries its batch's price and the value it moved, as the server's do — each batch from its minted price.
  const priceOf = new Map<string, number>();
  const mintedPrice = (b: SampleBatch) => mintedBatchesOf(product.id).find((m) => m.id === b.id)?.unitCost ?? b.unitCost;

  let balance = 0n;
  const movements = events
    .map((e, i) => {
      balance += e.delta;
      const before = priceOf.get(e.batch.id.toString()) ?? mintedPrice(e.batch);
      const after = e.correction ? e.correction.to : before;
      priceOf.set(e.batch.id.toString(), after);
      return {
        id: e.logId ?? product.id * 100n + BigInt(i + 1),
        movementId: e.logId ?? product.id * 100n + BigInt(i + 1),
        productId: product.id,
        warehouseId: e.batch.warehouseId,
        batchId: e.batch.id,
        kind: e.kind,
        delta: e.delta,
        balance,
        reason: e.reason ?? "",
        ref: e.ref,
        actorUserId: e.actor ?? 61n,
        createdAtUnix: e.at,
        isOverride: e.correction?.isOverride ?? false,
        priceUnitBefore: before,
        priceUnitAfter: after,
        valueChange: e.correction ? e.correction.valueDelta : Number(e.delta) * after,
        // Who received a sample — set on a sample row only, as the server's (a-sample-keeps-its-recipient).
        recipient: e.recipient ?? "",
      };
    })
    // The kind and the window narrow the rows as the server's do — each row's balance still the running one.
    .filter((m) => !req.filter?.kind || m.kind === req.filter.kind)
    .filter((m) => !req.filter?.fromUnix || m.createdAtUnix >= req.filter.fromUnix)
    .filter((m) => !req.filter?.toUnix || m.createdAtUnix <= req.filter.toUnix)
    .reverse();
  return paged("movement", movements, (m) => m.id, req.page);
}

/**
 * DiscoverStockHistory — ANY team's read of a product's stock history (stock-history-is-everyones): the owner's ledger,
 * its units only — no price, value, batch, reason, reference or person, and no price correction (it moved no unit), as
 * the server answers. Team 15's catalogue reads its owner's rows (OwnerStockHistory's, whoever asks); a fixture product
 * tells Gudang Pusat's story — one delivery in, four orders out — ENDING AT ITS REAL SHELF (`warehouseStock`), so the
 * ledger never contradicts Harga per Gudang above it. Every call is recorded (`discoverHistoryCalls`).
 */
export function discoverStockHistory(req: { teamId: bigint; filter?: { productId?: bigint; warehouseId?: bigint }; page?: PageReq }) {
  const productId = req.filter?.productId ?? 0n;
  const warehouseId = req.filter?.warehouseId ?? 0n;
  discoverHistoryCalls.push({ teamId: req.teamId, productId, warehouseId, page: Number(req.page?.page ?? 1n) || 1 });

  return paged("movement", discoverRowsOf(productId, warehouseId), (m) => m.id, req.page);
}

type DiscoverRow = { id: bigint; productId: bigint; warehouseId: bigint; kind: MovementKind; delta: bigint; balance: bigint; createdAtUnix: bigint };

/** A product's stock history in the lens as ANY team reads it, newest first — DiscoverStockHistory's rows, unrecorded. */
function discoverRowsOf(productId: bigint, warehouseId: bigint): DiscoverRow[] {
  type Row = DiscoverRow;
  let all: Row[] = [];

  if (figured(productId)) {
    const owner = ownerStockHistory({ teamId: FIGURED_TEAM, filter: { productId, warehouseId }, page: { page: 1n, limit: 1000n } });
    const map = (owner.items[0]?.d.value.mapData ?? {}) as Record<string, Row & { kind: MovementKind }>;
    all = owner.ids
      .map((id) => map[id.toString()]!)
      .filter((m) => m.kind !== MovementKind.REVALUATION)
      .map((m) => ({ id: m.id, productId: m.productId, warehouseId: m.warehouseId, kind: m.kind, delta: m.delta, balance: m.balance, createdAtUnix: m.createdAtUnix }));
  } else if (rows.some((r) => r.id === productId)) {
    const shelf = warehouseStock[productId.toString()] ?? 0n;
    if (shelf > 0n && (warehouseId === 0n || warehouseId === GUDANG_PUSAT)) {
      const n = Number(productId % 97n);
      const picks = [1, 2, 3, 4].map((i) => BigInt(1 + ((n + i * 3) % 4)));
      const received = shelf + picks.reduce((a, b) => a + b, 0n);
      const base = productId * 100n;
      let balance = received;
      const story: Row[] = [
        { id: base + 1n, productId, warehouseId: GUDANG_PUSAT, kind: MovementKind.RECEIVE, delta: received, balance, createdAtUnix: NOW - BigInt(20 + (n % 9)) * DAY },
      ];
      [12n, 8n, 4n, 1n].forEach((days, i) => {
        balance -= picks[i]!;
        story.push({ id: base + 2n + BigInt(i), productId, warehouseId: GUDANG_PUSAT, kind: MovementKind.PICK, delta: -picks[i]!, balance, createdAtUnix: NOW - days * DAY });
      });
      all = story.reverse();
    }
  }

  return all;
}

/**
 * ProductSupplierGoods — PEMASOK, any team's read of who supplies a product (the-supplier-tab-names-the-store), as the
 * server answers it: per supplier and the store it was bought at, from the owner's RESTOCK batches in the lens
 * (the-warehouse-picker-splits-the-page) — the deliveries, their good units, the newest accept and its batch's unit cost
 * as the batch holds it now, which goes to the OWNING team alone (another team's answer has no cost at all). Newest
 * delivery first, paged. Every call is recorded (`productSupplierCalls`).
 *
 *   team 15's products   each batch bought from a fixture supplier by its place in the product (SUPPLIER_OF_BATCH): the
 *                        first and third (Gudang Pusat) from PT Sumber Makmur's Shopee store, the second (Gudang Cabang)
 *                        from Linen House with NO store — so 700 reads Sumber Makmur 2 deliveries, 84 pcs, then Linen
 *                        House —, 1, 40 pcs; Gudang Cabang alone, Linen House only
 *   a fixture product    with a shelf: the ONE delivery of its stock history's story into Gudang Pusat (`discoverStockHistory`),
 *                        from UD Makmur Jaya's Shopee store
 */
const SUPPLIER_OF_BATCH: Record<string, { supplierId: bigint; storeId: bigint }> = {
  "1": { supplierId: 31n, storeId: 311n },
  "2": { supplierId: 37n, storeId: 0n },
  "3": { supplierId: 31n, storeId: 311n },
};

export function productSupplierGoods(req: { teamId: bigint; filter?: { productId?: bigint; warehouseId?: bigint }; page?: PageReq }) {
  const productId = req.filter?.productId ?? 0n;
  const warehouseId = req.filter?.warehouseId ?? 0n;
  productSupplierCalls.push({ teamId: req.teamId, productId, warehouseId, page: Number(req.page?.page ?? 1n) || 1 });

  const product = rows.find((r) => r.id === productId);
  const lots: SupplierGoodsRow[] = [];

  if (figured(productId)) {
    for (const b of batchesOf(productId)) {
      const from = SUPPLIER_OF_BATCH[(b.id % 10n).toString()];
      if (!from) continue;
      lots.push({ ...from, warehouseId: b.warehouseId, deliveries: 1n, units: b.arrived, lastDeliveryUnix: b.acceptedAt, lastUnitCost: b.unitCost });
    }
  } else if (product) {
    const shelf = warehouseStock[productId.toString()] ?? 0n;
    if (shelf > 0n) {
      const n = Number(productId % 97n);
      const picks = [1, 2, 3, 4].map((i) => BigInt(1 + ((n + i * 3) % 4)));
      lots.push({
        supplierId: 34n,
        storeId: 341n,
        warehouseId: GUDANG_PUSAT,
        deliveries: 1n,
        units: shelf + picks.reduce((a, b) => a + b, 0n),
        lastDeliveryUnix: NOW - BigInt(20 + (n % 9)) * DAY,
        lastUnitCost: 10_000 + n * 100,
      });
    }
  }

  if (extraSupplierRows?.productId === productId) lots.push(...extraSupplierRows.rows);

  // One row per (supplier, store) over the lots in the lens: deliveries and units added, the newest's date and cost.
  const byPair = new Map<string, SupplierGoodsRow>();
  for (const lot of lots.filter((l) => warehouseId === 0n || l.warehouseId === warehouseId)) {
    const key = `${lot.supplierId}/${lot.storeId}`;
    const seen = byPair.get(key);
    if (!seen) {
      byPair.set(key, { ...lot });
      continue;
    }
    seen.deliveries += lot.deliveries;
    seen.units += lot.units;
    if (lot.lastDeliveryUnix > seen.lastDeliveryUnix) {
      seen.lastDeliveryUnix = lot.lastDeliveryUnix;
      seen.lastUnitCost = lot.lastUnitCost;
    }
  }

  const owner = product !== undefined && product.teamId === req.teamId;
  const ordered = [...byPair.values()].sort((a, b) =>
    a.lastDeliveryUnix !== b.lastDeliveryUnix
      ? a.lastDeliveryUnix > b.lastDeliveryUnix
        ? -1
        : 1
      : a.supplierId !== b.supplierId
        ? a.supplierId < b.supplierId
          ? -1
          : 1
        : a.storeId < b.storeId
          ? -1
          : a.storeId > b.storeId
            ? 1
            : 0,
  );
  const goods = ordered.map((r, i) => ({
    id: BigInt(i + 1),
    supplierId: r.supplierId,
    storeId: r.storeId,
    deliveries: r.deliveries,
    units: r.units,
    lastDeliveryUnix: r.lastDeliveryUnix,
    // THE OWNER'S COST, to the owner alone — absent, not zero, for anybody else.
    lastUnitCost: owner ? r.lastUnitCost : undefined,
  }));

  return paged("goods", goods, (g) => g.id, req.page);
}

/**
 * ProductDailyMoves — KELUAR MASUK HARIAN, any team's read of a product's last fourteen days (the-warehouse-zone-is-tabs),
 * as the server answers it: per Jakarta day of the stub's clock (8 Oct 2026 is today), each change type's net units, Masuk
 * and Keluar (option A — every movement by its direction — unless a Q2 mock story asks for B), and Sisa walked back from
 * the product's stock now in the lens. The fold rows are the product's stock history in the lens (the same rows Riwayat
 * Stok shows: a receipt is a restock, a pick an order, …), or a story's (`productDailyMovesForStory`). Units only, the
 * same for every team. Every call is recorded (`productDailyCalls`).
 */
export function productDailyMoves(req: { teamId: bigint; filter?: { productId?: bigint; warehouseId?: bigint } }) {
  const productId = req.filter?.productId ?? 0n;
  const warehouseId = req.filter?.warehouseId ?? 0n;
  productDailyCalls.push({ teamId: req.teamId, productId, warehouseId });

  const history = discoverRowsOf(productId, warehouseId);
  const onHand = history.reduce((a, m) => a + m.delta, 0n);
  const today = jakartaDayOfUnix(NOW);

  const CHANGE_OF: Partial<Record<MovementKind, StockChangeType>> = {
    [MovementKind.RECEIVE]: StockChangeType.RESTOCK,
    [MovementKind.PICK]: StockChangeType.ORDER,
    [MovementKind.RETURN]: StockChangeType.ORDER,
    [MovementKind.SAMPLE]: StockChangeType.SAMPLE,
    [MovementKind.TRANSFER_IN]: StockChangeType.TRANSFER_IN,
    [MovementKind.TRANSFER_OUT]: StockChangeType.TRANSFER_OUT,
    [MovementKind.ADJUST]: StockChangeType.ADJUSTMENT,
  };
  const folded: { day: string; changeType: StockChangeType; units: bigint }[] =
    dailyRows?.productId === productId
      ? dailyRows.rows
          .filter((r) => warehouseId === 0n || r.warehouseId === warehouseId)
          .map((r) => ({ day: addDays(today, -r.daysAgo), changeType: r.changeType, units: r.units }))
      : history.flatMap((m) => {
          const changeType = CHANGE_OF[m.kind];
          return changeType === undefined || m.delta === 0n ? [] : [{ day: jakartaDayOfUnix(m.createdAtUnix), changeType, units: m.delta }];
        });

  // Each (day, change type)'s net, and each day's.
  const byDay = new Map<string, Map<StockChangeType, bigint>>();
  const net = new Map<string, bigint>();
  for (const f of folded) {
    const kinds = byDay.get(f.day) ?? new Map<StockChangeType, bigint>();
    kinds.set(f.changeType, (kinds.get(f.changeType) ?? 0n) + f.units);
    byDay.set(f.day, kinds);
    net.set(f.day, (net.get(f.day) ?? 0n) + f.units);
  }

  // THE MASUK / KELUAR SPLIT — the server's dailySide (⚠ HELD, the owner's Q2): A counts every change type by the sign of
  // its day net; B only restocks (in) and orders (out).
  const counted = (c: StockChangeType) => dailyMapping === "A" || c === StockChangeType.RESTOCK || c === StockChangeType.ORDER;

  let sisa = onHand;
  for (const [day, units] of net) if (day > today) sisa -= units;

  const days = Array.from({ length: 14 }, (_, i) => {
    const day = addDays(today, -i);
    const kinds = [...(byDay.get(day) ?? new Map<StockChangeType, bigint>())]
      .filter(([, units]) => units !== 0n)
      .sort(([a], [b]) => a - b)
      .map(([changeType, units]) => ({ changeType, units }));
    let inUnits = 0n;
    let outUnits = 0n;
    for (const k of kinds) {
      if (!counted(k.changeType)) continue;
      if (k.units > 0n) inUnits += k.units;
      else outUnits -= k.units;
    }
    const move = { id: BigInt(i + 1), day, inUnits, outUnits, onHand: sisa, kinds };
    sisa -= net.get(day) ?? 0n;
    return move;
  });

  const mapData: Record<string, (typeof days)[number]> = {};
  for (const d of days) mapData[d.id.toString()] = d;

  return { items: [{ d: { case: "day" as const, value: { mapData } } }], ids: days.map((d) => d.id) };
}
