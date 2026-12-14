import { Code, ConnectError } from "@connectrpc/connect";
import type { MessageInitShape } from "@bufbuild/protobuf";

import { SettlementFlow } from "../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import type { ExtractSettlementListResponseSchema, ShopeeSettlementSchema } from "../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import { addDays, firstOfMonthBack, jakartaDayEndUnix, jakartaDayStartUnix, jakartaToday } from "../../lib/jakartaDay";
import { quantity, rupiah, textOf, unixSeconds } from "./getOneOrder";
import { filledTitleOf, walletTitleByKey, walletTitleOf } from "./walletLabels";

// SELLER CENTRE'S WALLET → WHAT `ExtractSettlementList` ANSWERS. The wallet reader (settlementReader.ts) asks Seller
// Centre's own `get_wallet_transactions` — the read its wallet page, *Saldo Saya*, makes for its table — and hands back
// the part of each transaction this file reads, raw; this file turns them into the page's transactions
// (penyelesaian-lists-shopees-income, docs/technical/frontend/san_warehouse_extension_decision.md — its 🔄 *The source is
// the WALLET page*). Pure, so it is unit-tested here and never runs inside the page.
//
// ⚠ my spec — the mapping, transaction by transaction, in Shopee's order (newest first):
//   id ← `transaction_id` (a string, or a number written out) — a transaction without one is left out ·
//   type ← `transaction_type` (a whole number, else 0) · label ← what Shopee's wallet page titles it (the 🔄 *Shopee's
//   own title and reason are read too*): Shopee's own title — `shopee_title`, the words the reader found for its
//   `txn_title` in the page's catalogue, placeholders filled (walletLabels.ts `filledTitleOf`) —, else the title
//   walletLabels.ts gives that `txn_title` when it is one of its keys, else the one it gives the type — the order
//   number filled in where its title names one ("Penghasilan dari Pesanan #<order_sn>" for 101) —, else "" (the panel
//   names it by its type); never the note · title key ← `txn_title` · reason ← `reason` · status ← `status` (a whole
//   number, else unset — the sync posts a withdrawal only at 3, completed) · flow ← `money_flow` 2 in, 3
//   out, else unspecified · amount ← |`amount`| — PLAIN rupiah, as Shopee gives it (not the order list's 1/100 000 unit),
//   the sign dropped: the flow says which way; not a number → unset · created ← `create_time` (unix seconds; 0 → 0) ·
//   order number ← `order_sn` · order id ← `order_id` (exact digits; 0 → unset) · buyer ← `user_name` · product ←
//   `product_name` · items ← `item_length` (a whole number above 0) · description ← `comment` as Shopee wrote it (a
//   machine note, JSON on some types — the panel reads it with walletLabels.ts `walletNoteOf`, never raw). A blank
//   text → unset; a `*` is text (the shop's own wallet — nothing of the buyer's masked). Balances and the null-able
//   extras: not read.
// The direction asked (`flow`): Seller Centre's read takes none, so a page's transactions of the other way are left out
//   HERE, after it answered — a page may then hold fewer than 20 (none, even) with more to come.
// The next page ← `data.next_cursor`, only while `data.pagination.has_more` is true — blank → none.
// The days asked ← `settlementQueryOf` below: the request's, else this month (the page's *Dalam bulan ini*), in WIB.

/** One `get_wallet_transactions` transaction, as far as the mapping reads it — every value `unknown`, because it comes
 *  from a page: each is checked here before it is used. */
export interface WalletTransaction {
  transaction_id?: unknown;
  /** 101 = the income of an order. */
  transaction_type?: unknown;
  /** 2 = money in, 3 = money out. */
  money_flow?: unknown;
  /** PLAIN rupiah (whole), not the order list's 1/100 000 unit. */
  amount?: unknown;
  /** Unix seconds. */
  create_time?: unknown;
  comment?: unknown;
  order_id?: unknown;
  order_sn?: unknown;
  user_name?: unknown;
  product_name?: unknown;
  item_length?: unknown;
  /** Shopee's own title, as a KEY of the wallet page's catalogue. */
  txn_title?: unknown;
  /** Why Shopee adjusted the balance. */
  reason?: unknown;
  /** Shopee's status — 3 = completed (*Transaksi Selesai*); 1 initial, 2 processing, 4 failed, 100 partly completed. */
  status?: unknown;
  /** NOT Shopee's: the words the wallet reader found for `txn_title` in the catalogue files the tab has loaded, raw
   *  (their `{…}` placeholders unfilled) — absent when it did not look, or found none. */
  shopee_title?: unknown;
}

/** One page of transactions as ExtractSettlementList answers it. */
export type SettlementPage = MessageInitShape<typeof ExtractSettlementListResponseSchema>;
type Settlement = MessageInitShape<typeof ShopeeSettlementSchema>;

/** Shopee's `money_flow` → the direction: 2 in, 3 out, anything else unspecified. */
export function flowOf(moneyFlow: unknown): SettlementFlow {
  switch (moneyFlow) {
    case 2:
      return SettlementFlow.IN;
    case 3:
      return SettlementFlow.OUT;
    default:
      return SettlementFlow.UNSPECIFIED;
  }
}

/** A transaction's amount in rupiah — plain, as Shopee gives it, without its sign; not a number Shopee could mean →
 *  `undefined`, never a 0. */
export function walletRupiah(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.abs(value) : undefined;
  }

  return rupiah(value);
}

/** An id as exact digits: a whole number above 0 written out, or a string of digits as it is; else `undefined`. */
function digitsOf(value: unknown): string | undefined {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 ? String(value) : undefined;
  }

  const text = textOf(value);

  return text !== undefined && /^\d+$/.test(text) && !/^0+$/.test(text) ? text : undefined;
}

/** The transaction's id: a string trimmed, or a whole number written out; else "". */
function transactionIdOf(value: unknown): string {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 ? String(value) : "";
  }

  return textOf(value) ?? "";
}

/** One transaction as the answer's settlement — `undefined` when it carries no id. */
export function settlementOf(t: WalletTransaction | null | undefined): Settlement | undefined {
  const transactionId = transactionIdOf(t?.transaction_id);

  if (transactionId === "") {
    return undefined;
  }

  const type = typeof t?.transaction_type === "number" && Number.isInteger(t.transaction_type) && Math.abs(t.transaction_type) <= 0x7fffffff ? t.transaction_type : 0;
  const items = quantity(t?.item_length);
  const orderSn = textOf(t?.order_sn);
  const orderId = digitsOf(t?.order_id);
  const titleKey = textOf(t?.txn_title);
  // Shopee's own title first (only for a key it carries), then walletLabels.ts by that key, then by the type.
  const shopeeTitle = titleKey === undefined ? undefined : filledTitleOf(t?.shopee_title, { orderSn, orderId });

  return {
    transactionId,
    transactionType: type,
    label: shopeeTitle ?? walletTitleByKey(titleKey, orderSn) ?? walletTitleOf(type, orderSn, t?.comment),
    flow: flowOf(t?.money_flow),
    amount: walletRupiah(t?.amount),
    createdAt: BigInt(unixSeconds(t?.create_time) ?? 0),
    orderSn,
    orderId,
    buyerUsername: textOf(t?.user_name),
    productName: textOf(t?.product_name),
    itemCount: items !== undefined && items > 0 ? items : undefined,
    description: textOf(t?.comment),
    titleKey,
    reason: textOf(t?.reason),
    shopeeTitle,
    status: wholeStatusOf(t?.status),
  };
}

/** Shopee's `status` as a whole number that fits an int32; anything else → unset (the sync then reads a withdrawal as
 *  not completed, and skips it). */
function wholeStatusOf(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && Math.abs(value) <= 0x7fffffff ? value : undefined;
}

/** Shopee's next-page cursor, only while it says there is more: a string trimmed, or a number written out; else none. */
function cursorOf(nextCursor: unknown, hasMore: unknown): string | undefined {
  if (hasMore !== true) {
    return undefined;
  }

  if (typeof nextCursor === "number") {
    return Number.isFinite(nextCursor) ? String(nextCursor) : undefined;
  }

  return textOf(nextCursor);
}

/** One page as ExtractSettlementList answers it: the transactions in Shopee's order (one without an id left out; with
 *  `flow` set, the other direction's left out too) and the next page's cursor while Shopee has more. */
export function settlementPageOf(
  flow: SettlementFlow,
  transactions: readonly (WalletTransaction | null)[],
  nextCursor: unknown,
  hasMore: unknown,
): SettlementPage {
  const settlements = transactions
    .map((t) => settlementOf(t))
    .filter((s): s is Settlement => s !== undefined && (flow === SettlementFlow.UNSPECIFIED || s.flow === flow));

  return { settlements, nextCursor: cursorOf(nextCursor, hasMore) };
}

// ── The days asked ──────────────────────────────────────────────────────────────────────────────────────────────────

/** A Jakarta day range, both ends included, `YYYY-MM-DD`. */
export interface DayRange {
  startDate: string;
  endDate: string;
}

/** A real calendar day written `YYYY-MM-DD` — 2026-02-30 is not one. */
export function isDay(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value;
}

/** The Monday of a day's week (Monday to Sunday). */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 Sunday … 6 Saturday

  return addDays(day, -((weekday + 6) % 7));
}

/** The tab's periods: *Bulan Ini* (the wallet page's own default, *Dalam bulan ini*), *Minggu Ini*, *30 hari*. */
export type SettlementPeriod = "month" | "week" | "days30";

/** A period's days on the Jakarta calendar, ending today: Bulan Ini = the 1st of this month to today; Minggu Ini = this
 *  week's Monday to today; 30 hari = today and the 29 days before it. */
export function periodDays(period: SettlementPeriod, now: Date = new Date()): DayRange {
  const today = jakartaToday(now);

  switch (period) {
    case "week":
      return { startDate: mondayOf(today), endDate: today };
    case "days30":
      return { startDate: addDays(today, -29), endDate: today };
    default:
      return { startDate: firstOfMonthBack(today, 0), endDate: today };
  }
}

/** What one ExtractSettlementList call reads: the time, the direction, the types and the page. */
export interface SettlementQuery {
  days: DayRange;
  /** 00:00 WIB of the first day and 23:59:59 WIB of the last, unix seconds — or the wallet page's own `begin_time` /
   *  `end_time` as the request gave them (the side panel following that page). */
  beginTime: number;
  endTime: number;
  flow: SettlementFlow;
  /** The wallet page's own `transaction_types`, as the request gave them; absent: every type of the page's "all types". */
  types?: readonly number[];
  cursor?: string;
}

/**
 * The request → what to read. Its days — a day that is not a real `YYYY-MM-DD`, or a first day after the last →
 * invalid_argument; one unset → this month's end (its 1st, today), as the wallet page opens — in WIB; a direction
 * Shopee does not have → both; a blank cursor → the first page. THE WALLET PAGE'S OWN FILTER, when given, is used
 * verbatim (penyelesaian-lists-shopees-income, its 🔄 *On the wallet page, Penyelesaian follows the page's filter*):
 * `begin_time` / `end_time` each win over its day (below 0, or a begin after the end → invalid_argument), and
 * `transaction_types` — none: every type.
 */
export function settlementQueryOf(
  req: {
    startDate?: string;
    endDate?: string;
    flow?: SettlementFlow;
    cursor?: string;
    transactionTypes?: readonly number[];
    beginTime?: bigint;
    endTime?: bigint;
  },
  now: Date = new Date(),
): SettlementQuery {
  for (const [name, value] of [
    ["start_date", req.startDate],
    ["end_date", req.endDate],
  ] as const) {
    if (value !== undefined && !isDay(value)) {
      throw new ConnectError(`${name} must be a YYYY-MM-DD day, got ${JSON.stringify(value)}`, Code.InvalidArgument);
    }
  }

  for (const [name, value] of [
    ["begin_time", req.beginTime],
    ["end_time", req.endTime],
  ] as const) {
    if (value !== undefined && value < 0n) {
      throw new ConnectError(`${name} must be unix seconds, 0 or more, got ${value}`, Code.InvalidArgument);
    }
  }

  const month = periodDays("month", now);
  const days = { startDate: req.startDate ?? month.startDate, endDate: req.endDate ?? month.endDate };

  if (days.startDate > days.endDate) {
    throw new ConnectError(`start_date ${days.startDate} is after end_date ${days.endDate}`, Code.InvalidArgument);
  }

  const beginTime = req.beginTime !== undefined ? Number(req.beginTime) : Number(jakartaDayStartUnix(days.startDate));
  const endTime = req.endTime !== undefined ? Number(req.endTime) : Number(jakartaDayEndUnix(days.endDate));

  if (beginTime > endTime) {
    throw new ConnectError(`begin_time ${beginTime} is after end_time ${endTime}`, Code.InvalidArgument);
  }

  const flow = req.flow === SettlementFlow.IN || req.flow === SettlementFlow.OUT ? req.flow : SettlementFlow.UNSPECIFIED;
  const types = req.transactionTypes !== undefined && req.transactionTypes.length > 0 ? [...req.transactionTypes] : undefined;

  return {
    days,
    beginTime,
    endTime,
    flow,
    ...(types !== undefined ? { types } : {}),
    cursor: textOf(req.cursor),
  };
}
