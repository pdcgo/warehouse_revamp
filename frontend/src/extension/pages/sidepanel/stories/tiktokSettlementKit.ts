import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../../../lib/userEventStory";
import type { TiktokStatementListAsk, TiktokStatementPageAnswer, TiktokStatementRecord } from "../../../tiktok/settlementReader";
import { HOST, scene, statementRecord } from "./tiktokKit";

// THE TIKTOK SETTLEMENT STORIES' SHARED PARTS (the-panel-also-reads-tiktok-shop, step 5 — #311) — not a `.stories` file,
// so Storybook's glob skips it. The fakes are ./tiktokKit.tsx's (the Transaksi reader answering `scene.statement`); here
// are the rows both story files read, the story's own Jakarta-calendar arithmetic for what each read must ASK, and the
// helpers that find a row's parts. MADE-UP rows only — this repo is public.

/** A TikTok Seller Center page that is neither the order list nor an order — Pesanan asks to open one there. */
export const PAGE_URL = `${HOST}/finance/transactions?tab=settled_tab&shop_region=ID`;

export type Lng = "en" | "id";

const JAKARTA_MS = 7 * 3_600_000;

/** Today on the Jakarta calendar. */
function jakartaToday() {
  const now = new Date(Date.now() + JAKARTA_MS);

  return { y: now.getUTCFullYear(), m: now.getUTCMonth(), d: now.getUTCDate(), weekday: now.getUTCDay() };
}

/** 00:00:00.000 WIB of a Jakarta day (y, m, d) in ms — `d` may run past a month (Date.UTC carries it). */
const dayStartMs = (y: number, m: number, d: number) => Date.UTC(y, m, d) - JAKARTA_MS;

/** A period's millisecond bounds, counted HERE: from 00:00 WIB of its first day (Bulan Ini the 1st, Minggu Ini this
 *  week's Monday, 30 Hari 29 days back) to the last millisecond of today (WIB). */
export function boundsOf(period: "month" | "week" | "days30"): { lowerMs: number; upperMs: number } {
  const { y, m, d, weekday } = jakartaToday();
  const first = period === "month" ? 1 : period === "week" ? d - ((weekday + 6) % 7) : d - 29;

  return { lowerMs: dayStartMs(y, m, first), upperMs: dayStartMs(y, m, d + 1) - 1 };
}

/** The list pages the reader was asked, in order. */
export const listAsks = (): TiktokStatementListAsk[] => scene.statementRuns.flatMap((ask) => ("list" in ask ? [ask.list] : []));

/** A made-up row's id, and its parts on screen. */
export const rowId = (n: number) => statementRecord(n).statement_detail_id as string;
export const row = (canvas: ReturnType<typeof within>, n: number, suffix = "") => canvas.getByTestId(`swx-tiktok-settlement-row-${rowId(n)}${suffix}`);
export const rowIds = (canvas: ReturnType<typeof within>) =>
  [...canvas.getByTestId("swx-tiktok-settlement-rows").children].map((el) => el.getAttribute("data-testid")?.replace("swx-tiktok-settlement-row-", ""));

/** Unix seconds of a made-up row's milliseconds text. */
export const secondsOf = (ms: unknown) => BigInt(Math.trunc(Number(ms) / 1000));

/** A page the Transaksi reader answers. */
export const listed = (records: TiktokStatementRecord[], total = records.length, hasMore = false): TiktokStatementPageAnswer => ({
  signedIn: true,
  given: true,
  records,
  total,
  hasMore,
});

/** Selesai's made-up rows: two orders and an adjustment (TikTok's ads fee, with its own words). */
export const SETTLED = [
  statementRecord(1),
  statementRecord(2, { settlement_amount: { amount: "120500" }, earning_amount: { amount: "140000" }, fees: { amount: "-19500" } }),
  statementRecord(3, {
    reference_id: "ADJ000000000003",
    trade_order_id: "0",
    trade_type: 2,
    settlement_amount: { amount: "-25000" },
    earning_amount: { amount: "0" },
    fees: { amount: "-25000" },
    other_fee: { type: 14, starling: { starling_text: "Biaya iklan TikTok" } },
  }),
];

/** Untuk Dibayar's made-up rows: one waiting to arrive, one received and waiting for payment. */
export const TO_SETTLE = [
  statementRecord(11, { settlement_status: 1, settlement_time: undefined, to_settle_reason: 1, estimate_settle_time: String(Date.UTC(2026, 11, 12, 3, 0)) }),
  statementRecord(12, { settlement_status: 1, settlement_time: undefined, to_settle_reason: 3, settlement_amount: { amount: "64000" } }),
];

/** The tab answers by what it is asked: Selesai's rows (3 in all), or Untuk Dibayar's (2). */
export function answerByTab(): void {
  scene.statement = (run) => ("list" in run.ask && run.ask.list.settlementStatus === 1 ? listed(TO_SETTLE, 2) : listed(SETTLED, 3));
}

/** The panel up, then Penyelesaian picked: the TikTok list on screen. */
export async function openPenyelesaian(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-tab-settlement")).toBeVisible(), { timeout: 5000 });
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
  await waitFor(() => expect(canvas.getByTestId("swx-tiktok-settlement")).toBeVisible(), { timeout: 5000 });

  return canvas;
}
