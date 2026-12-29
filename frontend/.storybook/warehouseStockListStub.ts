// THE WAREHOUSE'S PRODUCT LIST as Storybook's stub — InventoryService.WarehouseStockList
// (backend/services/inventory_service/inventory_v1/warehouse_stock_list.go, a-warehouses-product-list-is-its-links).
//
// It plays the server's rules, and the one the RPC exists for is ENFORCED: the list is every product of THIS warehouse
// — any team's, emptied ones included — never the warehouse team's own catalogue. The server reads the warehouse's links
// (`warehouse_products`: a restock, a transfer into it or a return links a product, received or not); this stub keeps
// no links, so it lists what the SAME batch registers the warehouse picker searches name (`heldHere`,
// warehouseProductSearchStub.ts) — every product with a batch here is linked (inventory 00077), so on these fixtures the
// two sets are one. So Kopi Arabika (71), which Gudang Pusat never had a batch of, is never listed however it is searched.
//
//   who        Root, the Administrator, the warehouse Owner, Admin and Staff, and the admin team's monitor (a read) — a
//              selling role is refused as the policy refuses it.
//   the term   none lists everything held; otherwise at least 2 characters after trimming, in the name or the code,
//              case-insensitive.
//   the owner  `owner_team_id` (#446) keeps the products that selling team owns; 0 (or absent) = every team's — inside
//              the one count, page and totals, as the tags are.
//   the set    archived ones too, flagged — the screen labels them.
//   on hand    the batches' stock here, summed (opnameOnHandHere) — 0 for a product held and emptied, or held only on
//              the found register. (The server sums the racks; in a consistent ledger the two agree.)
//   the order  by name, then code, then id; paged.
//   the tags   each row carries its product's tags (products-have-their-own-tag-list, 🔄 who sees: every warehouse
//              holding the stock); `tag_ids` keeps a product carrying ANY of them, inside the one count and page
//              (productTagScenario.ts, which records what was asked).
//   the (N)    asked with REPRINT_WAITING, `reprint_waiting` is how many products wait for this warehouse's reprint of
//              changed codes (productReprintStub.ts), whatever the term, the owner or the tags; else 0 (backlog #151).
//
// THE SELLING SHAPE (#446, the-warehouse-product-pages-take-the-selling-shape) — what phase B added to the read:
//
//   the picture  on the PRODUCT slice: the product's own (Beras — fixtures.ts) or, for a few the fixtures leave bare, a
//                made-up pack shot drawn here (PACK_SHOTS); the rest carry none, so the placeholder is drawn too.
//   FIGURES      asked, each row's `stock_value` (its units here × its cost — every batch carries a price, so Rp 0 only at
//                0 units) and `last_counted_unix` (FIGURES below: fresh, overdue, never = 0).
//   TOTALS       asked, `totals` over the WHOLE narrowed list (the term, the tags and the owner — never the page):
//                products, at 0, units, value.
//
//   Gudang Pusat (11)                          owner          on hand  value        last counted
//   Beras Pandan Wangi 5kg        SKU-BERAS-5K    Toko Melati      8    Rp 496.000   3 days ago      picture (own)
//   Gula Pasir 1kg                SKU-GULA-1K     Toko Kenanga    12    Rp 156.000   20 days ago — amber   pack shot
//   Minyak … 2L — Karton          SL-03-ANG-002   Toko Anggrek     0    Rp 0         45 days ago — amber   pack shot
//   Minyak … 2L — Kemasan Lama    SL-03-ANG-001-L Toko Anggrek     0    Rp 0         60 days ago — amber, ARCHIVED
//   Minyak … 2L — Satuan          SL-03-ANG-001   Toko Anggrek     6    Rp 186.000   10 days ago     pack shot
//   Tepung … 1kg — Karton         SL-03-ANG-004   Toko Anggrek     0    Rp 0         never
//   Tepung … 1kg — Satuan         SL-03-ANG-003   Toko Anggrek     4    Rp 60.000    never
//   totals: 7 products, 3 at 0, 30 pcs, Rp 898.000
//
// STATELESS but for two switches and what was asked: `warehouseStockNothingHeld()` (a `beforeEach`) answers every
// warehouse as one that has held nothing; `warehouseStockHeldForStory(...)` holds more of the catalogue in a warehouse
// (a list longer than a page); `warehouseStockScenario.requests` is every request, as sent. preview.tsx resets them.

import { Code, ConnectError } from "@connectrpc/connect";
import { inventoryRefusal } from "./refusalStub";

import { WarehouseStockListDataType } from "../src/gen/warehouse/inventory/v1/inventory_pb";
import type { WarehouseStockListRequest } from "../src/gen/warehouse/inventory/v1/inventory_pb";
import { Role } from "../src/gen/warehouse/role_base/v1/role_pb";
import { opnameOnHandHere } from "./opnameStub";
import { reprintWaitingOf } from "./productReprintStub";
import { allProducts } from "./productStub";
import { carriesAnyTag, productTagScenario, tagsOnWire } from "./productTagScenario";
import { isFormerCode } from "./productCodeScenario";
import { sessionScenario } from "./sessionScenario";
import { heldHere } from "./warehouseProductSearchStub";

const READERS = new Set<Role>([
  Role.ROOT,
  Role.ADMINISTRATOR,
  Role.WAREHOUSE_OWNER,
  Role.WAREHOUSE_ADMIN,
  Role.WAREHOUSE_STAFF,
  Role.ADMIN_OWNER,
  Role.ADMIN_ADMINISTRATOR,
]);

const DAY = 86_400;

/** A made-up pack shot — a coloured ground, a pack and a short label — as a data URL, so no file ships with a story. */
function pack(ground: string, ink: string, label: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" fill="${ground}"/>` +
    `<rect x="14" y="9" width="36" height="47" rx="6" fill="#ffffff" stroke="${ink}" stroke-width="2"/>` +
    `<rect x="14" y="40" width="36" height="8" fill="${ink}" opacity="0.18"/>` +
    `<text x="32" y="33" font-family="Arial, sans-serif" font-size="10" font-weight="700" text-anchor="middle" fill="${ink}">${label}</text>` +
    `</svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** Pictures for products the fixtures leave bare — Gula and two of Toko Anggrek's packs. Tepung and the old pack: none. */
const PACK_SHOTS: Record<string, string> = {
  "73": pack("#f5f5f4", "#57534e", "GULA"),
  "700": pack("#fef9c3", "#a16207", "SAWIT"),
  "701": pack("#fef3c7", "#b45309", "KARTON"),
};

/**
 * Each product's FIGURES rule here: its cost per unit (the value is its units here × it), and how many days ago it was
 * last counted (`null` = never). One table for every warehouse — what a story reads is the row's answer.
 */
const FIGURES: Record<string, { unitCost: number; countedDaysAgo: number | null }> = {
  "74": { unitCost: 62_000, countedDaysAgo: 3 },
  "73": { unitCost: 13_000, countedDaysAgo: 20 },
  "700": { unitCost: 31_000, countedDaysAgo: 10 },
  "701": { unitCost: 360_000, countedDaysAgo: 45 },
  "702": { unitCost: 15_000, countedDaysAgo: null },
  "703": { unitCost: 150_000, countedDaysAgo: null },
  "705": { unitCost: 30_000, countedDaysAgo: 60 },
};

/** A product held for a story only (`warehouseStockHeldForStory`): which warehouse, which product, its units there. */
interface HeldForStory {
  warehouseId: bigint;
  productId: bigint;
  onHand: bigint;
}

/**
 * `nothingHeld`: every warehouse answers as one nothing has ever been stocked in. `heldForStory`: more products held, for
 * a story. `requests`: every WarehouseStockList asked, as sent — a story reads the owner, the term and the data types.
 */
export const warehouseStockScenario = {
  nothingHeld: false,
  heldForStory: [] as HeldForStory[],
  requests: [] as WarehouseStockListRequest[],
};

export function resetWarehouseStockStub() {
  warehouseStockScenario.nothingHeld = false;
  warehouseStockScenario.heldForStory = [];
  warehouseStockScenario.requests = [];
}

/** A `beforeEach`: the warehouse has held nothing yet — the screen says nothing is stocked here. */
export function warehouseStockNothingHeld() {
  warehouseStockScenario.nothingHeld = true;
}

/**
 * A STORY'S SETUP: more of the catalogue held in a warehouse — each product with its units there, figured as a product
 * the FIGURES table does not name (Rp 1.000 a unit, never counted). The next story's reset takes them away.
 */
export function warehouseStockHeldForStory(warehouseId: bigint, ...held: { productId: bigint; onHand: bigint }[]) {
  for (const h of held) warehouseStockScenario.heldForStory.push({ warehouseId, ...h });
}

export function warehouseStockList(req: WarehouseStockListRequest) {
  warehouseStockScenario.requests.push(req);

  if (!READERS.has(sessionScenario.role)) {
    throw new ConnectError("insufficient role", Code.PermissionDenied);
  }

  const term = (req.filter?.q ?? "").trim().toLowerCase();
  if (term !== "" && [...term].length < 2) {
    throw inventoryRefusal("type at least 2 characters of a product's name or code, or clear the search", Code.InvalidArgument, { case: "stockSearchTooShort", value: {} });
  }

  const extra = warehouseStockScenario.heldForStory.filter((h) => h.warehouseId === req.warehouseId);
  const held = warehouseStockScenario.nothingHeld ? new Set<bigint>() : new Set([...heldHere(req.warehouseId), ...extra.map((h) => h.productId)]);
  const onHand = opnameOnHandHere(req.warehouseId);
  for (const h of extra) onHand.set(h.productId, h.onHand);
  const tagIds = [...(req.filter?.tagIds ?? [])];
  const ownerTeamId = req.filter?.ownerTeamId ?? 0n;
  productTagScenario.listTagIds.push(tagIds);

  const rows = allProducts()
    .filter((p) => held.has(p.id))
    // The term on the name or the code now, or a FORMER code typed whole (product_term_clause.go, backlog #152).
    .filter(
      (p) =>
        term === "" ||
        p.name.toLowerCase().includes(term) ||
        p.productCode.toLowerCase().includes(term) ||
        isFormerCode(term, p.id),
    )
    .filter((p) => carriesAnyTag(p.id, tagIds))
    // The owner (#446): one selling team's goods; 0 = every team's.
    .filter((p) => ownerTeamId === 0n || p.teamId === ownerTeamId)
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) || a.productCode.localeCompare(b.productCode) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );

  const limit = Number(req.page?.limit ?? 20) || 20;
  const page = Number(req.page?.page ?? 1) || 1;
  const window = rows.slice((page - 1) * limit, page * limit);
  const asked = (type: WarehouseStockListDataType) => req.dataRequest.includes(type);

  const nowUnix = Math.floor(Date.now() / 1000);
  const unitsOf = (id: bigint) => onHand.get(id) ?? 0n;
  const valueOf = (id: bigint) => Number(unitsOf(id)) * (FIGURES[id.toString()]?.unitCost ?? 1_000);
  const countedOf = (id: bigint) => {
    const days = FIGURES[id.toString()]?.countedDaysAgo ?? null;
    return days === null ? 0n : BigInt(nowUnix - days * DAY);
  };

  const productSlice = {
    d: {
      case: "product" as const,
      value: {
        mapData: Object.fromEntries(
          window.map((p) => [
            p.id.toString(),
            {
              id: p.id,
              teamId: p.teamId,
              productCode: p.productCode,
              name: p.name,
              archived: p.archived,
              tags: tagsOnWire(p.id),
              // The picture (#446 🔄) — the product's own, else this stub's pack shot, else none.
              defaultImageUrl: p.defaultImageUrl || PACK_SHOTS[p.id.toString()] || "",
              defaultImageThumbnailUrl: p.defaultImageThumbnailUrl || PACK_SHOTS[p.id.toString()] || "",
            },
          ]),
        ),
      },
    },
  };
  const stockSlice = {
    d: {
      case: "stock" as const,
      value: {
        mapData: Object.fromEntries(
          window.map((p) => [p.id.toString(), { productId: p.id, warehouseId: req.warehouseId, onHand: unitsOf(p.id) }]),
        ),
      },
    },
  };
  const figuresSlice = {
    d: {
      case: "figures" as const,
      value: {
        mapData: Object.fromEntries(
          window.map((p) => [p.id.toString(), { productId: p.id, stockValue: valueOf(p.id), lastCountedUnix: countedOf(p.id) }]),
        ),
      },
    },
  };

  return {
    items: asked(WarehouseStockListDataType.FIGURES) ? [productSlice, stockSlice, figuresSlice] : [productSlice, stockSlice],
    ids: window.map((p) => p.id),
    // `currentPage` and `totalPage` are plain numbers on the wire; only `totalItems` is an int64.
    pageInfo: { currentPage: page, totalPage: Math.max(1, Math.ceil(rows.length / limit)), totalItems: BigInt(rows.length) },
    reprintWaiting: asked(WarehouseStockListDataType.REPRINT_WAITING) ? reprintWaitingOf(req.warehouseId) : 0,
    // THE TOTALS over the whole narrowed list — never the page (a page of 1 still sums everything).
    totals: asked(WarehouseStockListDataType.TOTALS)
      ? {
          products: BigInt(rows.length),
          atZero: BigInt(rows.filter((p) => unitsOf(p.id) === 0n).length),
          units: rows.reduce((sum, p) => sum + unitsOf(p.id), 0n),
          value: rows.reduce((sum, p) => sum + valueOf(p.id), 0),
        }
      : undefined,
  };
}
