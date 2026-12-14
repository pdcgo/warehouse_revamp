import { Code, ConnectError } from "@connectrpc/connect";
import type { MessageInitShape } from "@bufbuild/protobuf";

import { SettlementStatus } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import type {
  ExtractSettlementDetailResponseSchema,
  ExtractSettlementListResponseSchema,
  TiktokSettlementSchema,
} from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import { jakartaDayEndUnix, jakartaDayStartUnix } from "../../lib/jakartaDay";
import { textOf } from "../shopee/getOneOrder";
import { isDay, periodDays } from "../shopee/settlement";
import type { DayRange } from "../shopee/settlement";
import { tiktokMillisToSeconds } from "./orders";
import { tradeTypeLabelOf } from "./settlementLabels";
import type { TiktokStatementFeeLine, TiktokStatementListAsk, TiktokStatementRecord } from "./settlementReader";

// SELLER CENTER'S TRANSAKSI PAGE → WHAT `TiktokSettlementService` ANSWERS (the-panel-also-reads-tiktok-shop, its 🔄
// *Step 5's probe*). The reader (settlementReader.ts) hands back each row's fields raw; this file checks and maps them,
// and turns a request into what the reader asks. Pure, so it is unit-tested here and never runs inside the page.
//
// ⚠ my spec — the mapping, row by row, in Seller Center's order (the newest settlement first):
//   id ← `statement_detail_id` — text of digits, exact (a number — 19 digits do not survive a JS number —, blank,
//     missing: the row is left out) · reference ← `reference_id` (text, trimmed) · order ← `trade_order_id` (text of
//     digits; "", "0" → unset) · trade type ← `trade_type` (a whole number, else 0) · label ← the page's badge for it
//     (settlementLabels.ts) · adjustment ← `other_fee.type` (a whole number) and `other_fee.starling.starling_text`
//     (trimmed; blank → unset) · status ← `settlement_status` 2 SETTLED, 1 TO_SETTLE, else unspecified ·
//   amount ← `settlement_amount.amount`, earning ← `earning_amount.amount`, fees ← `fees.amount` — whole rupiah as text,
//     SIGNED (a negative stays negative); a text that is not a number → unset, never a 0 ·
//   placed ← `placed_time`; settled ← `settlement_time` (a SETTLED row only); estimated ← `estimate_settle_time` (a
//     TO_SETTLE row only) — milliseconds as text → unix seconds; 0 / blank → unset ·
//   reason ← `to_settle_reason` (a TO_SETTLE row only; a whole number above 0).
// The next page ← the offset after this page's rows, only while Seller Center has more — `search_next_has_more`, or
//   the rows read so far fewer than its `total_record` — and only when this page held a row (a page of none never
//   loops). The total ← `total_record` (a whole number, 0 or more).

/** The most rows one list call asks — the panel's 20 a page (HARD RULE 9). */
export const TIKTOK_SETTLEMENT_PAGE_SIZE = 20;

/** The most ids one detail call takes. */
export const TIKTOK_SETTLEMENT_DETAIL_MAX = 20;

/** One page as ExtractSettlementList answers it. */
export type TiktokSettlementPage = MessageInitShape<typeof ExtractSettlementListResponseSchema>;
type Settlement = MessageInitShape<typeof TiktokSettlementSchema>;

/** Seller Center's `settlement_status` → ours: 2 Selesai, 1 Untuk Dibayar; else unspecified. */
export function settlementStatusOf(value: unknown): SettlementStatus {
  switch (value) {
    case 2:
      return SettlementStatus.SETTLED;
    case 1:
      return SettlementStatus.TO_SETTLE;
    default:
      return SettlementStatus.UNSPECIFIED;
  }
}

/** Rupiah from TikTok's `{amount: "<text>"}` — whole (or decimal) rupiah as text, SIGNED; a finite number is taken too.
 *  Anything else (a blank, letters, a formatted *Rp1.000*) → `undefined`, never a 0. */
export function signedRupiah(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }

  const text = textOf(value);

  return text !== undefined && /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : undefined;
}

/** An id as Seller Center writes it: text of digits, trimmed — else none. */
function digitsOf(value: unknown): string | undefined {
  const text = textOf(value);

  return text !== undefined && /^[0-9]+$/.test(text) ? text : undefined;
}

/** A whole number that fits an int32, else `undefined`. */
function int32Of(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && Math.abs(value) <= 0x7fffffff ? value : undefined;
}

/** Unix seconds (a bigint) from TikTok's milliseconds; none → `undefined`. */
function secondsOf(value: unknown): bigint | undefined {
  const seconds = tiktokMillisToSeconds(value);

  return seconds === undefined ? undefined : BigInt(seconds);
}

/** One row as the answer's settlement — `undefined` when it carries no id. */
export function tiktokSettlementOf(record: TiktokStatementRecord | null | undefined): Settlement | undefined {
  const transactionId = digitsOf(record?.statement_detail_id);

  if (record === null || record === undefined || transactionId === undefined) {
    return undefined;
  }

  const status = settlementStatusOf(record.settlement_status);
  const tradeType = int32Of(record.trade_type) ?? 0;
  const orderId = digitsOf(record.trade_order_id);
  const reason = int32Of(record.to_settle_reason);

  return {
    transactionId,
    referenceId: textOf(record.reference_id),
    orderId: orderId === undefined || /^0+$/.test(orderId) ? undefined : orderId,
    tradeType,
    otherFeeType: int32Of(record.other_fee?.type),
    label: tradeTypeLabelOf(tradeType),
    otherFeeText: textOf(record.other_fee?.starling?.starling_text),
    status,
    amount: signedRupiah(record.settlement_amount?.amount),
    earning: signedRupiah(record.earning_amount?.amount),
    fees: signedRupiah(record.fees?.amount),
    placedAt: secondsOf(record.placed_time),
    settledAt: status === SettlementStatus.SETTLED ? secondsOf(record.settlement_time) : undefined,
    estimatedSettleAt: status === SettlementStatus.TO_SETTLE ? secondsOf(record.estimate_settle_time) : undefined,
    toSettleReason: status === SettlementStatus.TO_SETTLE && reason !== undefined && reason > 0 ? reason : undefined,
  };
}

/** Seller Center's `total_record` as a count — a whole number 0 or more, else `undefined`. */
function totalOf(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 0xffffffff ? value : undefined;
}

/**
 * One page as ExtractSettlementList answers it: the rows in Seller Center's order (one without an id left out), the
 * total, and the next page's cursor — the offset after this page (`from` + the rows Seller Center gave), only while it
 * has more (`hasMore` true, or that offset below the total) and this page held a row.
 */
export function tiktokSettlementPageOf(
  from: number,
  records: readonly (TiktokStatementRecord | null)[],
  total: unknown,
  hasMore: unknown,
): TiktokSettlementPage {
  const settlements = records.map((r) => tiktokSettlementOf(r)).filter((s): s is Settlement => s !== undefined);
  const count = totalOf(total);
  const next = from + records.length;
  const more = records.length > 0 && (hasMore === true || (count !== undefined && next < count));

  return { settlements, total: count, nextCursor: more ? String(next) : undefined };
}

// ── The request → what the reader asks ─────────────────────────────────────────────────────────────────────────────

/** What one ExtractSettlementList call reads: the tab, the days and the reader's ask (the page and the period). */
export interface TiktokSettlementQuery {
  status: SettlementStatus.SETTLED | SettlementStatus.TO_SETTLE;
  days: DayRange;
  ask: TiktokStatementListAsk;
}

/**
 * The request → what to read. The tab: SETTLED unless TO_SETTLE is asked. The days — a day that is not a real
 * `YYYY-MM-DD`, or a first day after the last → invalid_argument; one unset → this month's end (its 1st, today), as
 * Shopee's tab — in WIB, as MILLISECOND bounds (00:00:00.000 of the first day, 23:59:59.999 of the last) on the
 * settlement's time (SETTLED) or the order's (TO_SETTLE). The cursor — blank or unset: the first page (offset 0);
 * anything but digits → invalid_argument.
 */
export function tiktokSettlementQueryOf(
  req: { status?: SettlementStatus; startDate?: string; endDate?: string; cursor?: string },
  now: Date = new Date(),
): TiktokSettlementQuery {
  for (const [name, value] of [
    ["start_date", req.startDate],
    ["end_date", req.endDate],
  ] as const) {
    if (value !== undefined && !isDay(value)) {
      throw new ConnectError(`${name} must be a YYYY-MM-DD day, got ${JSON.stringify(value)}`, Code.InvalidArgument);
    }
  }

  const month = periodDays("month", now);
  const days = { startDate: req.startDate ?? month.startDate, endDate: req.endDate ?? month.endDate };

  if (days.startDate > days.endDate) {
    throw new ConnectError(`start_date ${days.startDate} is after end_date ${days.endDate}`, Code.InvalidArgument);
  }

  const cursor = textOf(req.cursor);

  if (cursor !== undefined && !/^[0-9]{1,9}$/.test(cursor)) {
    throw new ConnectError(`cursor must be a next_cursor this list answered, got ${JSON.stringify(req.cursor)}`, Code.InvalidArgument);
  }

  const status = req.status === SettlementStatus.TO_SETTLE ? SettlementStatus.TO_SETTLE : SettlementStatus.SETTLED;

  return {
    status,
    days,
    ask: {
      settlementStatus: status === SettlementStatus.TO_SETTLE ? 1 : 2,
      from: cursor === undefined ? 0 : Number(cursor),
      size: TIKTOK_SETTLEMENT_PAGE_SIZE,
      timeKey: status === SettlementStatus.TO_SETTLE ? "place_time" : "settlement_time",
      lowerMs: Number(jakartaDayStartUnix(days.startDate)) * 1000,
      upperMs: Number(jakartaDayEndUnix(days.endDate)) * 1000 + 999,
    },
  };
}

// ── The detail ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** The ids an ExtractSettlementDetail asks — 1 to 20, each digits (trimmed); else invalid_argument, before any tab. */
export function tiktokDetailIdsOf(ids: readonly string[]): string[] {
  if (ids.length === 0 || ids.length > TIKTOK_SETTLEMENT_DETAIL_MAX) {
    throw new ConnectError(`ids must hold 1 to ${TIKTOK_SETTLEMENT_DETAIL_MAX} statement_detail_ids, got ${ids.length}`, Code.InvalidArgument);
  }

  return ids.map((id) => {
    const digits = digitsOf(id);

    if (digits === undefined) {
      throw new ConnectError(`each id must be a statement_detail_id (digits), got ${JSON.stringify(id)}`, Code.InvalidArgument);
    }

    return digits;
  });
}

/** A detail's affiliate commission: the sum of its out lines whose `type` starts `affiliate` (`affiliate_commission`,
 *  `affiliate_shop_ads_commission`, …), each a signed rupiah; a line whose amount is not a number counts nothing; 0
 *  when none. */
export function affiliateCommissionOf(lines: readonly (TiktokStatementFeeLine | null)[]): number {
  return lines.reduce((sum, line) => {
    const type = typeof line?.type === "string" ? line.type : "";
    const amount = type.startsWith("affiliate") ? signedRupiah(line?.amount) : undefined;

    return amount === undefined ? sum : sum + amount;
  }, 0);
}

/** ExtractSettlementDetail's answer: one detail per id asked, in the ids' order — from the reader's details by id (an id
 *  the reader did not hand back has none: 0). */
export function tiktokSettlementDetailsOf(
  ids: readonly string[],
  details: readonly { id: string; lines: readonly (TiktokStatementFeeLine | null)[] }[],
): MessageInitShape<typeof ExtractSettlementDetailResponseSchema> {
  return {
    details: ids.map((id) => ({
      transactionId: id,
      affiliateCommission: affiliateCommissionOf(details.find((d) => d.id === id)?.lines ?? []),
    })),
  };
}
