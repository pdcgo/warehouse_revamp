// SHOP ENTRIES' STUB (the-shop-entries-page-is-accepted) — `SettlementService.ShopSettlementEntryList` and the reverse
// it offers (`SettlementWriteService.SettlementPost` of a shop row's opposite, a-shop-entry-reverses-inline), over a
// writeable book of Toko Melati's shop-addressed rows, with the server's rules: the team's rows only, the filters before
// the page, the whole set's totals, newest learned first; a reversal must be the exact opposite of a row of the same
// shop, and a row is reversed ONCE (a second key is refused, the same key answers the first).
//
// The book is in JAKARTA DAYS AGO, never fixed dates, so the default window (the last month) always holds the same rows.
// ⚠ Row 7101 — a 200.000 withdrawal at Melati Official two days ago — IS the report book's own withdrawal
// (fixtures.ts settlementBook), so the report's Withdrawn for that shop and this list's Withdrawn agree.
//
// In the last month: 8 entries — received +192.765,5 (a fraction, shown to its 3 places), withdrawn 1.700.000.
//
// THE SHOP BALANCE (shop-entries-show-the-shop-balance), with the orders' money between the rows (ORDER_MONEY): Melati
// Official (21) 2.508.000 after 7107, 1.008.000 after 7108, 1.158.000 / 1.343.000 / 1.407.000 after 7101 / 7102 / 7103 (an
// order's 350.000 came in between 7108 and 7101); shop 25 325.000 / 323.765,5 after 7104 / 7105; shop 22 −5.000 after
// 7109, 157.000 after 7106. Today: 21 1.407.000, 25 323.765,5, 22 157.000 — every shop 1.887.765,5.

import { Code, ConnectError } from "@connectrpc/connect";

import { addDays, jakartaToday } from "../src/lib/jakartaDay";
import type { ShopEntry, ShopEntryImport } from "../src/features/settlement/shopEntries";
import { Marketplace } from "../src/gen/warehouse/marketplace/v1/marketplace_pb";
import {
  SettlementType,
  ShopEntryStatementReason,
  SourceType,
  type SettlementPostRequest,
  type ShopSettlementEntryListRequest,
} from "../src/gen/warehouse/settlement/v1/settlement_pb";
import { settlementRefusal } from "./refusalStub";

/** `days` ago as a JAKARTA `yyyy-mm-dd` — the calendar the list's window resolves on. */
export const wibDayKey = (days: number): string => addDays(jakartaToday(), -days);

const NAMES: Record<string, string> = { "61": "Dewi Lestari", "62": "Budi Santoso", "64": "Rina Wijaya" };

// The statements the imported rows came from — Melati Official's Shopee and Melati TikTok's.
const shopee = (over: Partial<ShopEntryImport>): ShopEntryImport => ({
  fileId: 905n,
  platform: Marketplace.SHOPEE,
  periodFrom: wibDayKey(3),
  periodTo: wibDayKey(2),
  sheet: "Rincian Transaksi",
  description: "",
  orderRef: "",
  reason: "shop_line",
  foundOrderIds: [],
  uploadedBy: 62n,
  uploadedByName: NAMES["62"]!,
  uploadedByIsOverride: false,
  ...over,
});
const tiktok = (over: Partial<ShopEntryImport>): ShopEntryImport => ({
  fileId: 907n,
  platform: Marketplace.TIKTOK,
  periodFrom: wibDayKey(8),
  periodTo: wibDayKey(7),
  sheet: "Order details",
  description: "",
  orderRef: "",
  reason: "shop_line",
  foundOrderIds: [],
  uploadedBy: 61n,
  uploadedByName: NAMES["61"]!,
  uploadedByIsOverride: false,
  ...over,
});

const entry = (over: Partial<ShopEntry> & Pick<ShopEntry, "id" | "shopId" | "settlementType" | "change">): ShopEntry => {
  const actorId = over.actorId ?? 62n;

  return {
    teamId: 12n,
    sourceType: SourceType.IMPORTER,
    occurredOn: over.postedOn ?? wibDayKey(1),
    postedOn: wibDayKey(1),
    // An imported row's note IS its statement description, as the importer posts it (shop-entries-search-the-reference
    // searches it there).
    note: over.import?.description ?? "",
    actorId,
    actorName: NAMES[actorId.toString()] ?? "",
    isOverride: false,
    reversesId: 0n,
    reversedById: 0n,
    ...over,
  };
};

/**
 * THE ORDERS' MONEY IN EACH SHOP (shop-entries-show-the-shop-balance) — the order payouts the list never shows, but the
 * shop balance counts (the-log-keeps-an-order-balance-and-a-shop-balance): so a row's Saldo moves between two entries
 * when an order's money came in between them. Days ago, as the book is.
 */
const ORDER_MONEY: Array<{ teamId: bigint; shopId: bigint; daysAgo: number; change: number }> = [
  { teamId: 12n, shopId: 21n, daysAgo: 20, change: 2_500_000 },
  { teamId: 12n, shopId: 21n, daysAgo: 5, change: 350_000 },
  { teamId: 12n, shopId: 25n, daysAgo: 10, change: 400_000 },
  { teamId: 12n, shopId: 22n, daysAgo: 30, change: 150_000 },
];

/** The book every story starts from. */
export function shopEntriesBook(): ShopEntry[] {
  return [
    entry({
      id: 7101n, shopId: 21n, settlementType: SettlementType.WITHDRAWAL, change: -200_000, postedOn: wibDayKey(2),
      import: shopee({ sheet: "Penarikan Dana", description: "Penarikan dana ke rekening BCA" }),
    }),
    entry({
      id: 7102n, shopId: 21n, settlementType: SettlementType.FUND, change: 185_000, postedOn: wibDayKey(2), occurredOn: wibDayKey(6),
      import: shopee({ orderRef: "241101ABCD", reason: "no_order", description: "Penghasilan dari pesanan 241101ABCD" }),
    }),
    entry({
      id: 7103n, shopId: 21n, settlementType: SettlementType.FUND, change: 64_000, postedOn: wibDayKey(2), occurredOn: wibDayKey(5),
      import: shopee({ orderRef: "241102DUPE", reason: "several_orders", foundOrderIds: [5001n, 5002n] }),
    }),
    entry({
      id: 7104n, shopId: 25n, settlementType: SettlementType.EXTERNAL_ADS_FEE, change: -75_000, postedOn: wibDayKey(7), actorId: 61n,
      import: tiktok({ sheet: "Ads", description: "TikTok Ads — top up saldo iklan" }),
    }),
    entry({
      id: 7105n, shopId: 25n, settlementType: SettlementType.OTHER, change: -1_234.5, postedOn: wibDayKey(7), actorId: 61n,
      import: tiktok({ description: "Biaya layanan transaksi" }),
    }),
    entry({
      id: 7106n, shopId: 22n, settlementType: SettlementType.SYSTEM_ADJUSTMENT, change: 12_000, postedOn: wibDayKey(9),
      sourceType: SourceType.MANUAL, actorId: 64n, note: "Perbaikan laporan — ongkir 3 pesanan tercatat dua kali",
    }),
    entry({
      id: 7107n, shopId: 21n, settlementType: SettlementType.LOGISTIC_REIMBURSEMENT, change: 8_000, postedOn: wibDayKey(12), occurredOn: wibDayKey(14),
      import: shopee({ fileId: 906n, periodFrom: wibDayKey(14), periodTo: wibDayKey(12), orderRef: "241020WXYZ", reason: "no_order" }),
    }),
    entry({
      id: 7108n, shopId: 21n, settlementType: SettlementType.WITHDRAWAL, change: -1_500_000, postedOn: wibDayKey(12),
      import: shopee({ fileId: 906n, periodFrom: wibDayKey(14), periodTo: wibDayKey(12), sheet: "Penarikan Dana", description: "Penarikan dana ke rekening BCA" }),
    }),
    // Outside the last month — read only with a longer window.
    entry({
      id: 7109n, shopId: 22n, settlementType: SettlementType.MARKETPLACE_ADJUSTMENT, change: -5_000, postedOn: wibDayKey(45),
      sourceType: SourceType.MANUAL, actorId: 64n, note: "Denda keterlambatan kirim",
    }),
  ];
}

/** A book of `count` withdrawals, one a day — for the growing pager. */
export function longShopEntriesBook(count: number): ShopEntry[] {
  return Array.from({ length: count }, (_, i) =>
    entry({
      id: BigInt(8000 + i), shopId: 21n, settlementType: SettlementType.WITHDRAWAL, change: -(10_000 + i * 1_000),
      postedOn: wibDayKey(i % 28), import: shopee({ sheet: "Penarikan Dana", description: `Penarikan dana #${i + 1}` }),
    }),
  );
}

let book: ShopEntry[] = shopEntriesBook();
let nextId = 9000n;
// The reversals' keys → their rows: the same key again answers the first (`created: false`), as the server's key does.
const keys = new Map<string, bigint>();

/** The list requests the stub received, newest last — a story asserts the filters it sent. */
export const shopEntriesCalls: ShopSettlementEntryListRequest[] = [];
/** The posts the stub received — reversals and hand posts (Tambah Entri) — newest last. */
export const shopEntryPosts: SettlementPostRequest[] = [];
/**
 * A REFUSAL the next hand post meets, in the server's words (a story's `beforeEach`) — e.g. the shop's NotFound when it
 * is no longer the team's (settlement-and-expense-ask-the-shop-first). `null` = posts land; preview's reset puts it back.
 */
export const shopEntryPostRefusal: { next: ConnectError | null } = { next: null };

/** A story's own book (Empty, the pager) — set in its `beforeEach`; preview's reset puts the default back. */
export function withShopEntriesBook(rows: ShopEntry[]) {
  book = rows.map((r) => ({ ...r }));
}

export function resetShopEntries() {
  book = shopEntriesBook();
  nextId = 9000n;
  keys.clear();
  shopEntriesCalls.splice(0);
  shopEntryPosts.splice(0);
  shopEntryPostRefusal.next = null;
}

const REASON = {
  shop_line: ShopEntryStatementReason.SHOP_LINE,
  no_order: ShopEntryStatementReason.NO_ORDER,
  several_orders: ShopEntryStatementReason.SEVERAL_ORDERS,
} as const;

function toWire(e: ShopEntry, shopBalance: number) {
  return {
    entry: {
      id: e.id,
      uniqueId: `stub-${e.id}`,
      orderId: 0n,
      shopId: e.shopId,
      teamId: e.teamId,
      actorId: e.actorId,
      sourceType: e.sourceType,
      settlementType: e.settlementType,
      change: e.change,
      // A shop entry has no order balance (unset); its shop's balance after it, as the server keeps it.
      shopBalance,
      occurredOn: e.occurredOn,
      postedOn: e.postedOn,
      reversesId: e.reversesId,
      note: e.note,
      actorName: e.actorName,
      isOverride: e.isOverride,
    },
    reversedById: e.reversedById,
    statement: e.import
      ? {
          uploadedFileId: e.import.fileId,
          platform: e.import.platform,
          periodFrom: e.import.periodFrom,
          periodTo: e.import.periodTo,
          sheet: e.import.sheet,
          description: e.import.description,
          orderRef: e.import.orderRef,
          reason: REASON[e.import.reason],
          foundOrderIds: e.import.foundOrderIds,
          uploadedByUserId: e.import.uploadedBy,
          uploadedByName: e.import.uploadedByName,
          uploadedByIsOverride: e.import.uploadedByIsOverride,
        }
      : undefined,
  };
}

/**
 * THE SEARCH, as the server answers it (shop-entries-search-the-reference): the note, or the order ref of a line that
 * posted its row to the shop because the ref found no order or several — the only lines whose ref the screen shows.
 * Case-insensitive, part of the text; `q` arrives trimmed-or-not and possibly absent (a plain object from a story).
 */
function matchesSearch(e: ShopEntry, q: string): boolean {
  if (e.note.toLowerCase().includes(q)) return true;
  const line = e.import;

  return line !== undefined && line.reason !== "shop_line" && line.orderRef.toLowerCase().includes(q);
}

/**
 * THE SHOP BALANCE, as the server keeps it (the-log-keeps-an-order-balance-and-a-shop-balance): each shop's running Σ
 * over its rows AND its orders' money (ORDER_MONEY), in the order they were learned — a day's orders' money before its
 * rows, the rows by id. `after` is each row's balance after it; `now` each shop's today (`team:shop`).
 */
function shopBalances(): { after: Map<bigint, number>; now: Map<string, number> } {
  const moves = [
    ...ORDER_MONEY.map((m) => ({ teamId: m.teamId, shopId: m.shopId, day: wibDayKey(m.daysAgo), rank: 0, id: 0n, change: m.change })),
    ...book.map((e) => ({ teamId: e.teamId, shopId: e.shopId, day: e.postedOn, rank: 1, id: e.id, change: e.change })),
  ].sort((a, b) => (a.day !== b.day ? (a.day < b.day ? -1 : 1) : a.rank !== b.rank ? a.rank - b.rank : Number(a.id - b.id)));

  const after = new Map<bigint, number>();
  const now = new Map<string, number>();
  for (const m of moves) {
    const shopKey = `${m.teamId}:${m.shopId}`;
    const balance = (now.get(shopKey) ?? 0) + m.change;
    now.set(shopKey, balance);
    if (m.rank === 1) after.set(m.id, balance);
  }

  return { after, now };
}

/** ShopSettlementEntryList — the server's filter (team, shop, kind, learned day, search), newest first, the whole set's
 *  totals, and the shops' balance today over the team's shops or the picked one — never narrowed by the kind, the window
 *  or the search (shop-entries-show-the-shop-balance). */
export function shopSettlementEntryList(req: ShopSettlementEntryListRequest) {
  shopEntriesCalls.push(req);
  const f = req.filter;
  const kinds = f?.settlementTypes ?? [];
  const from = f?.postedFrom ?? "";
  const to = f?.postedTo ?? "";
  const q = (f?.q ?? "").trim().toLowerCase();
  const matching = book
    .filter((e) => e.teamId === req.teamId)
    .filter((e) => !f?.shopId || e.shopId === f.shopId)
    .filter((e) => kinds.length === 0 || kinds.includes(e.settlementType))
    .filter((e) => (from === "" || e.postedOn >= from) && (to === "" || e.postedOn <= to))
    .filter((e) => q === "" || matchesSearch(e, q))
    .sort((a, b) => (a.postedOn === b.postedOn ? Number(b.id - a.id) : a.postedOn < b.postedOn ? 1 : -1));

  const page = req.page?.page ?? 1;
  const limit = req.page?.limit ?? 20;
  const start = (page - 1) * limit;
  const rows = matching.slice(start, start + limit);
  const withdrawals = matching.filter((e) => e.settlementType === SettlementType.WITHDRAWAL);
  const balances = shopBalances();
  const totalShopBalance = [...balances.now.entries()]
    .filter(([shopKey]) => shopKey.startsWith(`${req.teamId}:`))
    .filter(([shopKey]) => !f?.shopId || shopKey === `${req.teamId}:${f.shopId}`)
    .reduce((sum, [, balance]) => sum + balance, 0);

  return {
    items: [
      {
        d: {
          case: "entry" as const,
          value: { mapData: Object.fromEntries(rows.map((e) => [e.id.toString(), toWire(e, balances.after.get(e.id) ?? 0)])) },
        },
      },
    ],
    ids: rows.map((e) => e.id),
    pageInfo: { currentPage: page, totalPage: Math.ceil(matching.length / limit), totalItems: BigInt(matching.length) },
    totalReceived: matching.filter((e) => e.settlementType !== SettlementType.WITHDRAWAL).reduce((sum, e) => sum + e.change, 0),
    totalWithdrawn: -withdrawals.reduce((sum, e) => sum + e.change, 0),
    totalShopBalance,
  };
}

/**
 * SettlementPost on a SHOP (order 0) — a row's reversal (a-shop-entry-reverses-inline) or a row posted by hand from
 * Tambah Entri (a-shop-entry-is-added-by-hand). An order row is not this stub's: it answers Unimplemented, as the
 * transport did before.
 */
export function shopEntrySettlementPost(req: SettlementPostRequest) {
  if (req.orderId !== 0n) {
    throw new ConnectError("the stub posts only a shop entry", Code.Unimplemented);
  }
  shopEntryPosts.push(req);

  const same = book.find((e) => e.id === keys.get(req.uniqueId));
  if (same) return { entry: toWire(same, shopBalances().after.get(same.id) ?? 0).entry, created: false };
  if (!req.reversesId) return handPost(req);

  const target = book.find((e) => e.id === req.reversesId && e.shopId === req.shopId && e.teamId === req.teamId);
  if (!target) {
    throw settlementRefusal("reverses_id names no entry on this order", Code.InvalidArgument, {
      case: "reversesUnknown",
      value: {},
    });
  }
  if (target.settlementType !== req.settlementType || Math.abs(target.change + req.change) > 0.00005) {
    throw settlementRefusal("a reversal must carry the reversed entry's type and the opposite amount", Code.InvalidArgument, {
      case: "reversalNotOpposite",
      value: {},
    });
  }
  if (target.reversedById !== 0n) {
    throw settlementRefusal("this entry is already reversed", Code.FailedPrecondition, { case: "alreadyReversed", value: {} });
  }

  const id = nextId++;
  const reversal: ShopEntry = {
    ...target,
    id,
    sourceType: SourceType.MANUAL,
    change: req.change,
    occurredOn: req.occurredOn,
    postedOn: wibDayKey(0),
    note: req.note,
    actorId: 64n,
    actorName: NAMES["64"]!,
    isOverride: false,
    reversesId: target.id,
    reversedById: 0n,
    import: undefined,
  };
  target.reversedById = id;
  book.push(reversal);
  keys.set(req.uniqueId, id);

  return { entry: toWire(reversal, shopBalances().after.get(id) ?? 0).entry, created: true };
}

/**
 * A ROW POSTED BY HAND (a-shop-entry-is-added-by-hand), as the server writes it: Manual, on the shop, learned today, the
 * poster its actor (Rina Wijaya, as a reversal's) — or the story's refusal. The sale and its cancel need an order.
 */
function handPost(req: SettlementPostRequest) {
  const refusal = shopEntryPostRefusal.next;
  if (refusal) throw refusal;
  if (req.settlementType === SettlementType.INITIAL_TOTAL || req.settlementType === SettlementType.INITIAL_TOTAL_CANCEL) {
    throw settlementRefusal("an estimate names an order", Code.InvalidArgument, { case: "initialNeedsOrder", value: {} });
  }

  const id = nextId++;
  const row: ShopEntry = {
    id,
    teamId: req.teamId,
    shopId: req.shopId,
    settlementType: req.settlementType,
    sourceType: SourceType.MANUAL,
    change: req.change,
    occurredOn: req.occurredOn,
    postedOn: wibDayKey(0),
    note: req.note ?? "",
    actorId: 64n,
    actorName: NAMES["64"]!,
    isOverride: false,
    reversesId: 0n,
    reversedById: 0n,
  };
  book.push(row);
  keys.set(req.uniqueId, id);

  return { entry: toWire(row, shopBalances().after.get(id) ?? 0).entry, created: true };
}

/** Marks a row reversed already — for the story that shows the Reversed state on load. */
export function reverseShopEntryForStory(id: bigint) {
  const target = book.find((e) => e.id === id);
  if (!target) throw new Error(`no shop entry ${id}`);
  shopEntrySettlementPost({
    teamId: target.teamId,
    orderId: 0n,
    shopId: target.shopId,
    uniqueId: `reverse-${id}`,
    settlementType: target.settlementType,
    sourceType: SourceType.MANUAL,
    change: -target.change,
    occurredOn: target.occurredOn,
    reversesId: id,
    note: `reverses #${id}`,
  } as SettlementPostRequest);
}
