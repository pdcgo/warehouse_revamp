import { textOf } from "./getOneOrder";
import type { ShopeeOrderIncome, ShopeeOrderIncomeLine } from "./types";

// SELLER CENTRE'S INCOME BREAKDOWN → THE ORDER'S `income` (an-order-carries-its-marketplace-deductions). The page reader
// (pageReader.ts), once `get_one_order` has answered, also asks Seller Centre's own
// `POST /api/v4/accounting/pc/seller_income/income_detail/get_order_income_components` with
// `{ order_id: <the URL's digits as a JSON number>, components: [2] }` — the read behind the order page's payment
// section (shopee-gives-an-orders-income-breakdown-from-its-order-page-call) — and hands back its answer's code, its
// `error_codes` and the TOP lines of `data.seller_income_breakdown.breakdown[]`, raw; this file decides whether they make
// a breakdown the draft push may send. Pure, so it is unit-tested here and never runs inside the page.
//
// THE GUARD (owner A, 2026-12-22 — build now, before a pre-ship order has been seen): a breakdown is answered ONLY when
//   (1) its lines add up — Subtotal Pesanan + Σ every other top line = the total, on Shopee's own integers, exact;
//   (2) its Biaya Platform (PLATFORM_FEES) is below zero — true on every shipped or completed order read (31/31); an
//       order whose fees Shopee has not filled yet answers none.
// Anything else → NO breakdown, and the push goes without it, exactly as before: never a partial one, never a guess.
//
// ⚠ my spec — what else the guard holds to, each a way the answer could be read wrong or refused by the server whole:
//   Seller Centre answers code 0 and 0 for the component · exactly one MERCHANDISE_SUBTOTAL, above 0, and one
//   ESCROW_AMOUNT · every amount a whole number of Shopee's 1/100 000 rupiah · no line hides its amount
//   (`hide_amount`) · every line sent carries its words (≤ 200 characters) and a code of ≤ 64 · at most 50 lines sent
//   (OrderIncomeBreakdown's limits, warehouse/selling/v1/order.proto).
// The mapping (shopee-gives-an-orders-income-breakdown-from-its-order-page-call's stored shape): `subTotal` =
// MERCHANDISE_SUBTOTAL, `total` = ESCROW_AMOUNT, each other top line a deduction — its words (`display_name`, trimmed,
// *Estimasi* kept), its code (`field_name`) and its amount, sign kept — in Shopee's order; a line at 0 is left out;
// every figure ÷ 100 000 into rupiah. Sub-lines are never read: their group already counts them.

/** Shopee's income amounts are integers in 1/100 000 rupiah. */
export const SHOPEE_INCOME_UNIT = 100_000;

/** The line codes the guard reads. */
export const INCOME_CODE = {
  subTotal: "MERCHANDISE_SUBTOTAL",
  total: "ESCROW_AMOUNT",
  platformFees: "PLATFORM_FEES",
} as const;

/** OrderIncomeBreakdown's limits (warehouse/selling/v1/order.proto): past one, the server refuses the WHOLE push. */
const MAX_LINES = 50;
const MAX_NAME = 200;
const MAX_CODE = 64;

/**
 * What the page reader hands back from `get_order_income_components` — every value `unknown`, because it comes from a
 * page: each is checked here before it is used. The comments say what Shopee sends.
 */
export interface GetOrderIncomeComponents {
  /** Seller Centre's answer code — 0 = answered. */
  code?: unknown;
  /** One code per component asked (`[2]` → one), 0 = that component answered. */
  error_codes?: unknown;
  /** `data.seller_income_breakdown.breakdown[]`: the top lines, in Shopee's order (their `sub_breakdown` not handed). */
  breakdown?: GetOrderIncomeLine[];
}

/** One top line of the seller's income breakdown, as far as the mapping reads it. */
export interface GetOrderIncomeLine {
  /** Shopee's code for the line — `PLATFORM_FEES`. */
  field_name?: unknown;
  /** The page's words for it — *Biaya Platform*, *Estimasi Total Penghasilan*. */
  display_name?: unknown;
  /** An integer in 1/100 000 rupiah, signed: a fee is −. */
  amount?: unknown;
  /** Whether the page hides the amount — false on every line read so far. */
  hide_amount?: unknown;
}

/** The guard's verdict: the breakdown to send, or why there is none. */
export type IncomeRead = { kind: "breakdown"; income: ShopeeOrderIncome } | { kind: "none"; why: string };

const none = (why: string): IncomeRead => ({ kind: "none", why });

/** How many characters a text has, as protovalidate counts them (code points, not UTF-16 units). */
const lengthOf = (text: string) => [...text].length;

/** The guard over `get_order_income_components`' answer (see the file's head). */
export function incomeReadOf(raw: GetOrderIncomeComponents | undefined): IncomeRead {
  if (raw === undefined || raw === null) {
    return none("not read");
  }

  if (raw.code !== 0) {
    return none(`Seller Centre answered code ${String(raw.code)}`);
  }

  if (Array.isArray(raw.error_codes) && raw.error_codes.some((code) => code !== 0)) {
    return none("Seller Centre did not give the seller's income");
  }

  if (!Array.isArray(raw.breakdown) || raw.breakdown.length === 0) {
    return none("no lines");
  }

  interface Line {
    code: string;
    name: string | undefined;
    units: number;
  }

  const lines: Line[] = [];

  for (const line of raw.breakdown as (GetOrderIncomeLine | null | undefined)[]) {
    const units = line?.amount;

    if (typeof units !== "number" || !Number.isSafeInteger(units)) {
      return none("an amount that is not a whole number of Shopee's units");
    }

    if (line?.hide_amount === true) {
      return none("a line hides its amount");
    }

    lines.push({ code: textOf(line?.field_name) ?? "", name: textOf(line?.display_name), units });
  }

  const subTotals = lines.filter((line) => line.code === INCOME_CODE.subTotal);
  const totals = lines.filter((line) => line.code === INCOME_CODE.total);

  if (subTotals.length !== 1 || totals.length !== 1) {
    return none("not exactly one subtotal and one total");
  }

  const subTotal = subTotals[0].units;
  const total = totals[0].units;

  if (subTotal <= 0) {
    return none("a subtotal that is not above 0");
  }

  const others = lines.filter((line) => line.code !== INCOME_CODE.subTotal && line.code !== INCOME_CODE.total);

  // (1) The lines add up — on Shopee's own integers, summed exactly.
  const sum = others.reduce((acc, line) => acc + BigInt(line.units), BigInt(subTotal));

  if (sum !== BigInt(total)) {
    return none("the lines do not add up to the total");
  }

  // (2) The fees are filled — Biaya Platform below zero.
  const platformFees = others.filter((line) => line.code === INCOME_CODE.platformFees);

  if (platformFees.length !== 1 || platformFees[0].units >= 0) {
    return none("Biaya Platform is not below zero");
  }

  const deductions: ShopeeOrderIncomeLine[] = [];

  for (const line of others) {
    if (line.units === 0) {
      continue;
    }

    if (line.name === undefined || lengthOf(line.name) > MAX_NAME || lengthOf(line.code) > MAX_CODE) {
      return none("a line without its words, or with words or a code too long to keep");
    }

    deductions.push({ name: line.name, code: line.code, amount: line.units / SHOPEE_INCOME_UNIT });
  }

  if (deductions.length > MAX_LINES) {
    return none(`more than ${MAX_LINES} lines`);
  }

  return {
    kind: "breakdown",
    income: { subTotal: subTotal / SHOPEE_INCOME_UNIT, deductions, total: total / SHOPEE_INCOME_UNIT },
  };
}

/** The breakdown the order carries — `undefined` when the guard answers none. */
export function incomeOf(raw: GetOrderIncomeComponents | undefined): ShopeeOrderIncome | undefined {
  const read = incomeReadOf(raw);

  return read.kind === "breakdown" ? read.income : undefined;
}
