import type { OrderSettlement, SettlementEntry } from "./model";

// The data the prototype is reviewed against.
//
// ⚠ `worked` IS THE OWNER'S OWN EXAMPLE, transcribed row for row from `context.md` §Settlement
// Behaviors. It is first on purpose: the first thing to check about the screen is whether the table
// in the requirement doc, rendered, still says what it said in the doc.
//
// The others exist because every one of them is a case the design makes a CLAIM about, and a claim
// with no picture beside it is a claim nobody reviewed.

/** Chain a list of changes into running balances, so a fixture cannot drift from its own arithmetic. */
function chain(
  rows: Array<Omit<SettlementEntry, "balance" | "id"> & { id?: string }>,
): SettlementEntry[] {
  let running = 0;
  return rows.map((row, i) => {
    running += row.change;
    return { ...row, id: row.id ?? `e${i + 1}`, balance: running };
  });
}

// ── The owner's worked example ──────────────────────────────────────────────────────────────────

const workedEntries = chain([
  {
    uniqueId: "sys:order:1",
    settlementType: "initial_total",
    change: -120_000,
    sourceType: "order",
    actorName: "Ani",
    occurredOn: "2026-01-01",
    postedOn: "2026-01-01",
    note: "On Order Created",
  },
  {
    uniqueId: "shopee:2026-01-02:payout:1",
    settlementType: "fund",
    change: 100_000,
    sourceType: "importer",
    actorName: "Ani",
    occurredOn: "2026-01-02",
    postedOn: "2026-01-02",
    note: "On Order Completed",
  },
  {
    uniqueId: "shopee:2026-01-04:ads:1",
    settlementType: "external_ads_fee",
    change: -10_000,
    sourceType: "importer",
    actorName: "Ani",
    occurredOn: "2026-01-04",
    postedOn: "2026-01-04",
    note: "Ads Fee External Platform",
  },
  {
    uniqueId: "shopee:2026-01-04:adj:1",
    settlementType: "marketplace_adjustment",
    change: 20_000,
    sourceType: "importer",
    actorName: "Ani",
    occurredOn: "2026-01-04",
    postedOn: "2026-01-04",
    note: "reimbursement",
  },
]);

/**
 * §Settlement Behaviors, exactly. Ends at −10.000, and the owner's reading of that is the design's:
 * *"yes actually our order lossing that"*.
 *
 * The breakdown the panel shows: estimate 120.000, funded 100.000, so **20.000 was kept and never
 * itemised**; named rows gave 10.000 back; the order lost 10.000.
 */
export const worked: OrderSettlement = {
  orderId: 1n,
  orderRef: "250101ABCDE",
  shopId: 21n,
  shopName: "Melati Official",
  teamName: "Selling A",
  initialTotal: 120_000,
  deductionTotal: 0,
  lastBalance: -10_000,
  goodsCost: 70_000,
  entries: workedEntries,
};

// ── The cases the design makes a claim about ────────────────────────────────────────────────────

/**
 * NOTHING HAS ARRIVED YET — the account holds only its estimate.
 *
 * This is what every order looks like the moment it is placed, and it is the state
 * `settlement-ignores-our-order-status` allows to persist indefinitely: nothing is waiting on a
 * status of ours, so an order can sit here for a week without anything being wrong.
 */
export const awaiting: OrderSettlement = {
  orderId: 2n,
  orderRef: "250103FGHIJ",
  shopId: 21n,
  shopName: "Melati Official",
  teamName: "Selling A",
  initialTotal: 85_000,
  deductionTotal: 0,
  lastBalance: -85_000,
  goodsCost: 52_000,
  entries: chain([
    {
      uniqueId: "sys:order:2",
      settlementType: "initial_total",
      change: -85_000,
      sourceType: "order",
      actorName: "Ani",
      occurredOn: "2026-01-03",
      postedOn: "2026-01-03",
    },
  ]),
};

/**
 * A LATE FEE — posted six days after the day it belongs to.
 *
 * `§3` — *"its also still happen other fee in next day"*. The row is the argument for
 * `two-dates-occurred-and-posted`: with one date column this charge would either land in a closed
 * month or silently move to the wrong one, and the screen could not show that it arrived late.
 */
export const lateFee: OrderSettlement = {
  orderId: 3n,
  orderRef: "241230KLMNO",
  shopId: 21n,
  shopName: "Melati Official",
  teamName: "Selling A",
  initialTotal: 240_000,
  deductionTotal: 0,
  lastBalance: -31_000,
  goodsCost: 150_000,
  entries: chain([
    {
      uniqueId: "sys:order:3",
      settlementType: "initial_total",
      change: -240_000,
      sourceType: "order",
      actorName: "Ani",
      occurredOn: "2025-12-30",
      postedOn: "2025-12-30",
    },
    {
      uniqueId: "shopee:2025-12-31:payout:3",
      settlementType: "fund",
      change: 215_000,
      sourceType: "importer",
      actorName: "Ani",
      occurredOn: "2025-12-31",
      postedOn: "2025-12-31",
    },
    {
      uniqueId: "shopee:2025-12-31:aff:3",
      settlementType: "affiliate_fee",
      change: -6_000,
      sourceType: "importer",
      actorName: "Ani",
      // Belongs to December. Learned in January — this is the gap the two dates exist to show.
      occurredOn: "2025-12-31",
      postedOn: "2026-01-06",
    },
  ]),
};

/**
 * A MANUAL ENTRY AND ITS REVERSAL — the whole append-only story in four rows.
 *
 * Someone typed 45.000 where they meant 4.500, and under
 * `a-correction-is-a-new-row` the fix is a fifth row, not an edit and not a delete. Both stay on
 * screen forever, which is the point: the ledger is evidence, and evidence you can tidy is not
 * evidence.
 */
export const correctedByHand: OrderSettlement = {
  orderId: 4n,
  orderRef: "250105PQRST",
  shopId: 22n,
  shopName: "Melati Store",
  teamName: "Selling A",
  initialTotal: 310_000,
  deductionTotal: 0,
  lastBalance: -21_500,
  goodsCost: 195_000,
  entries: chain([
    {
      uniqueId: "sys:order:4",
      settlementType: "initial_total",
      change: -310_000,
      sourceType: "order",
      actorName: "Ani",
      occurredOn: "2026-01-05",
      postedOn: "2026-01-05",
    },
    {
      uniqueId: "shopee:2026-01-07:payout:4",
      settlementType: "fund",
      change: 284_000,
      sourceType: "importer",
      actorName: "Ani",
      occurredOn: "2026-01-07",
      postedOn: "2026-01-07",
    },
    {
      id: "typo",
      uniqueId: "manual:budi:1736251200000",
      settlementType: "marketplace_adjustment",
      change: -45_000,
      sourceType: "manual",
      actorName: "Budi",
      occurredOn: "2026-01-08",
      postedOn: "2026-01-08",
      note: "voucher clawback",
    },
    {
      uniqueId: "manual:budi:1736254800000",
      settlementType: "marketplace_adjustment",
      change: 45_000,
      sourceType: "manual",
      actorName: "Budi",
      occurredOn: "2026-01-08",
      postedOn: "2026-01-08",
      reversesId: "typo",
      note: "reverse — wrong amount",
    },
    {
      uniqueId: "manual:budi:1736258400000",
      settlementType: "marketplace_adjustment",
      change: -4_500,
      sourceType: "manual",
      actorName: "Budi",
      occurredOn: "2026-01-08",
      postedOn: "2026-01-08",
      note: "voucher clawback",
    },
  ]),
};

/**
 * AN ORDER THAT CAME OUT AHEAD — a positive balance.
 *
 * Rare and real: a reimbursement larger than what was withheld. It is here because the screen must
 * not assume the number is always a loss — a red-only design would render this as a smaller loss,
 * which is a lie in the one direction nobody checks.
 */
export const ahead: OrderSettlement = {
  orderId: 5n,
  orderRef: "250104UVWXY",
  shopId: 22n,
  shopName: "Melati Store",
  teamName: "Selling A",
  initialTotal: 96_000,
  deductionTotal: 0,
  lastBalance: 4_000,
  goodsCost: 61_000,
  entries: chain([
    {
      uniqueId: "sys:order:5",
      settlementType: "initial_total",
      change: -96_000,
      sourceType: "order",
      actorName: "Ani",
      occurredOn: "2026-01-04",
      postedOn: "2026-01-04",
    },
    {
      uniqueId: "shopee:2026-01-06:payout:5",
      settlementType: "fund",
      change: 88_000,
      sourceType: "importer",
      actorName: "Ani",
      occurredOn: "2026-01-06",
      postedOn: "2026-01-06",
    },
    {
      uniqueId: "shopee:2026-01-09:adj:5",
      settlementType: "marketplace_adjustment",
      change: 12_000,
      sourceType: "importer",
      actorName: "Ani",
      occurredOn: "2026-01-09",
      postedOn: "2026-01-09",
      note: "lost parcel compensation",
    },
  ]),
};

/**
 * NO ESTIMATE AT ALL — `platform_total` was 0 because nobody recorded one.
 *
 * ⚠ THE OPEN QUESTION, ON SCREEN. `order.proto:224` says 0 means *not recorded*, not "worth
 * nothing" — an order taken over the phone has no marketplace figure. Rendered naively this order
 * reads as **pure profit**, because every rupiah that arrives is a gain against an estimate of zero.
 *
 * The screen refuses to compute rather than printing a number it cannot stand behind. It is the
 * cheapest possible argument for giving `platform_total = 0` a rule.
 */
export const noEstimate: OrderSettlement = {
  orderId: 6n,
  orderRef: "",
  shopId: 22n,
  shopName: "Melati Store",
  teamName: "Selling A",
  initialTotal: 0,
  deductionTotal: 0,
  lastBalance: 62_000,
  goodsCost: 40_000,
  entries: chain([
    {
      uniqueId: "shopee:2026-01-08:payout:6",
      settlementType: "fund",
      change: 62_000,
      sourceType: "importer",
      actorName: "Ani",
      occurredOn: "2026-01-08",
      postedOn: "2026-01-08",
    },
  ]),
};

/** Every fixture, in the order the list screen would show them — worst loss first. */
export const allOrders: OrderSettlement[] = [
  awaiting,
  lateFee,
  correctedByHand,
  worked,
  ahead,
  noEstimate,
];

// ── The marketplace's breakdown (an-order-carries-its-marketplace-deductions) ──────────────────────────────────────────

/** Order C's three non-zero lines, in Shopee's order, each with its sign as the LEDGER posts it — flipped. */
const CREATE_DEDUCTION_LINES = [
  { line: 1, note: "Voucher & Subsidi", change: -2_000 },
  { line: 2, note: "Biaya Platform", change: 8_000 },
  { line: 4, note: "Biaya Layanan", change: 6_000 },
];

/** The placement's Potongan rows for one order, each under `order_create_deduction`, id'd `ded-<order>-<line>`. */
function createDeductionRows(orderId: number) {
  return CREATE_DEDUCTION_LINES.map(({ line, note, change }) => ({
    id: `ded-${orderId}-${line}`,
    uniqueId: `order-create-deduction:${orderId}:${line}`,
    settlementType: "deduction" as const,
    change,
    sourceType: "order_create_deduction" as const,
    actorName: "Ani",
    occurredOn: "2026-12-21",
    postedOn: "2026-12-21",
    note,
  }));
}

/**
 * ORDER C — PLACED WITH THE MARKETPLACE'S BREAKDOWN, PAID ITS TOTAL. The buyer paid 105.000; Shopee's *Subtotal Pesanan*
 * 100.000 opens the account (harga-jual-is-the-subtotal-when-the-order-has-its-deductions), and the order's placement
 * posts each non-zero line as a *Potongan* row of its own, the sign flipped as the Estimasi's is
 * (the-create-deductions-are-sourced-order-create-deduction): Voucher & Subsidi +2.000, Biaya Platform −8.000, Biaya
 * Layanan −6.000 — −12.000 in all, so Shopee will pay 88.000. Then the payout of exactly 88.000 arrives.
 *
 * ⚠ WHAT REACHED US IS 88.000, not 100.000: the deductions are the estimate, never money — `netReceived` adds their sum
 * back (`deductionTotal` −12.000). The position ends at 0: every rupiah explained. Each Potongan row carries its own
 * source, `order_create_deduction` — its badge *Rincian order* (#498).
 */
export const withDeductions: OrderSettlement = {
  orderId: 9n,
  orderRef: "251221DEDUC",
  shopId: 22n,
  shopName: "Melati Store",
  teamName: "Selling A",
  initialTotal: 100_000,
  deductionTotal: -12_000,
  lastBalance: 0,
  goodsCost: 60_000,
  entries: chain([
    {
      uniqueId: "order-placed:9",
      settlementType: "initial_total",
      change: -100_000,
      sourceType: "order",
      actorName: "Ani",
      occurredOn: "2026-12-21",
      postedOn: "2026-12-21",
    },
    ...createDeductionRows(9),
    {
      uniqueId: "shopee:2026-12-28:payout:9",
      settlementType: "fund",
      change: 88_000,
      sourceType: "importer",
      actorName: "Ani",
      occurredOn: "2026-12-28",
      postedOn: "2026-12-28",
    },
  ]),
};

/**
 * What the buyer paid for Order C, and for Order D — the order's `platform_total`, 105.000. Settlement never stores it
 * once the order carries its breakdown (the account opens on the subtotal), so the host hands it to the panel.
 */
export const ORDER_C_BUYER_PAID = 105_000;

/**
 * ORDER C BEFORE ITS PAYOUT — the same placement, no Dana cair yet. The saldo ends at −88.000 = what is still to come,
 * Shopee's own `total`; Diterima is 0 (`netReceived` −88.000 + 100.000 − 12.000).
 */
export const withDeductionsAwaiting: OrderSettlement = {
  ...withDeductions,
  lastBalance: -88_000,
  entries: withDeductions.entries.filter((e) => e.settlementType !== "fund"),
};

/**
 * ORDER D — PLACED WITH ITS BREAKDOWN, THEN CANCELLED. The cancel posts *Estimasi dibatalkan* +100.000 (source `order`)
 * and then the opposite of each create deduction — the same type and source, `reversesId` naming it — so every account
 * figure is back at 0: `lastBalance` 0, `deductionTotal` 0, and `initialTotal` 0 (the cancel takes the sale back,
 * `−Σ change` over the two initial types), which the panel reads as *no estimate* — a cancelled order's look today.
 */
export const cancelledWithDeductions: OrderSettlement = {
  orderId: 10n,
  orderRef: "251221CANCL",
  shopId: 22n,
  shopName: "Melati Store",
  teamName: "Selling A",
  initialTotal: 0,
  deductionTotal: 0,
  lastBalance: 0,
  goodsCost: 60_000,
  entries: chain([
    {
      uniqueId: "order-placed:10",
      settlementType: "initial_total",
      change: -100_000,
      sourceType: "order",
      actorName: "Ani",
      occurredOn: "2026-12-21",
      postedOn: "2026-12-21",
    },
    ...createDeductionRows(10),
    {
      id: "d-cancel",
      uniqueId: "order-cancelled:10:2026-12-22",
      settlementType: "initial_total_cancel",
      change: 100_000,
      sourceType: "order",
      actorName: "Ani",
      occurredOn: "2026-12-22",
      postedOn: "2026-12-22",
    },
    ...CREATE_DEDUCTION_LINES.map(({ line, note, change }) => ({
      id: `d-undo-${line}`,
      uniqueId: `order-cancelled:10:2026-12-22:order-create-deduction:10:${line}`,
      settlementType: "deduction" as const,
      change: -change,
      sourceType: "order_create_deduction" as const,
      actorName: "Ani",
      occurredOn: "2026-12-22",
      postedOn: "2026-12-22",
      reversesId: `ded-10-${line}`,
      note,
    })),
  ]),
};

/**
 * ORDER B — NO BREAKDOWN, PAID SHORT: sold for 102.000 (what the buyer paid), 95.000 arrived. Beside Order C it is the
 * one that received MORE (95.000 > 88.000) — though C's `lastBalance + initialTotal` would read 100.000.
 */
export const shortNoBreakdown: OrderSettlement = {
  orderId: 8n,
  orderRef: "251221NOBRK",
  shopId: 21n,
  shopName: "Melati Official",
  teamName: "Selling A",
  initialTotal: 102_000,
  deductionTotal: 0,
  lastBalance: -7_000,
  goodsCost: 60_000,
  entries: chain([
    {
      uniqueId: "order-placed:8",
      settlementType: "initial_total",
      change: -102_000,
      sourceType: "order",
      actorName: "Ani",
      occurredOn: "2026-12-21",
      postedOn: "2026-12-21",
    },
    {
      uniqueId: "shopee:2026-12-28:payout:8",
      settlementType: "fund",
      change: 95_000,
      sourceType: "importer",
      actorName: "Ani",
      occurredOn: "2026-12-28",
      postedOn: "2026-12-28",
    },
  ]),
};

/**
 * ORDER B, CANCELLED (#513) — no breakdown: sold for 102.000, then cancelled before any payout. The cancel posts
 * *Estimasi dibatalkan* +102.000 (source `order`, a-cancel-is-an-opposite-row), so the sale is taken back —
 * `initialTotal` 0, `lastBalance` 0 — though it WAS recorded. The panel says the order was cancelled, never that its
 * marketplace price was not recorded.
 */
export const cancelledNoBreakdown: OrderSettlement = {
  orderId: 11n,
  orderRef: "251222BATAL",
  shopId: 21n,
  shopName: "Melati Official",
  teamName: "Selling A",
  initialTotal: 0,
  deductionTotal: 0,
  lastBalance: 0,
  goodsCost: 60_000,
  entries: chain([
    {
      uniqueId: "order-placed:11",
      settlementType: "initial_total",
      change: -102_000,
      sourceType: "order",
      actorName: "Ani",
      occurredOn: "2026-12-21",
      postedOn: "2026-12-21",
    },
    {
      uniqueId: "order-cancelled:11:2026-12-22",
      settlementType: "initial_total_cancel",
      change: 102_000,
      sourceType: "order",
      actorName: "Ani",
      occurredOn: "2026-12-22",
      postedOn: "2026-12-22",
    },
  ]),
};
