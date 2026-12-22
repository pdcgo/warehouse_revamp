import { describe, expect, it } from "vitest";

import { incomeOf, incomeReadOf } from "./incomeBreakdown";
import type { GetOrderIncomeComponents, GetOrderIncomeLine } from "./incomeBreakdown";
import { EMPTY_FEES_INCOME, FILLED_INCOME, NOT_SUMMING_INCOME, incomeLine, units } from "./incomeFixtures";

// THE GUARD over Seller Centre's income breakdown (an-order-carries-its-marketplace-deductions, owner A 2026-12-22):
// a breakdown only when its lines add up AND its Biaya Platform is below zero — else none, never a partial one.
// Made-up figures shaped like the #494 probe (shopee/incomeFixtures.ts) — this repo is public.

/** FILLED_INCOME with its lines changed by `edit`. */
const filledWith = (edit: (lines: GetOrderIncomeLine[]) => GetOrderIncomeLine[]): GetOrderIncomeComponents => ({
  ...FILLED_INCOME,
  breakdown: edit([...(FILLED_INCOME.breakdown ?? [])]),
});

describe("the income guard — the owner's three cases", () => {
  it("a filled order whose lines add up → its breakdown: the subtotal, each non-zero line in Shopee's order, the total", () => {
    expect(incomeOf(FILLED_INCOME)).toEqual({
      subTotal: 100_000,
      deductions: [
        { name: "Voucher & Subsidi", code: "REBATE_AND_VOUCHER", amount: -2_000 },
        { name: "Biaya Platform", code: "PLATFORM_FEES", amount: -8_000 },
        { name: "Biaya Gratis Ongkir XTRA", code: "FSS_FEES", amount: -4_000 },
        { name: "Biaya Layanan", code: "SERVICE_FEES", amount: -1_500 },
        { name: "Pajak", code: "TAX_SUBTOTAL", amount: -500 },
      ],
      total: 84_000,
    });
  });

  it("fees Shopee has not filled yet (Biaya Platform 0) → none, though the lines add up", () => {
    expect(incomeReadOf(EMPTY_FEES_INCOME)).toEqual({ kind: "none", why: "Biaya Platform is not below zero" });
  });

  it("lines that do not add up to the total → none", () => {
    expect(incomeReadOf(NOT_SUMMING_INCOME)).toEqual({ kind: "none", why: "the lines do not add up to the total" });
  });
});

describe("the income guard — what else it holds to", () => {
  it("answers none when Biaya Platform is missing, or above zero", () => {
    expect(incomeOf(filledWith((lines) => lines.filter((line) => line.field_name !== "PLATFORM_FEES").map((line) =>
      line.field_name === "ESCROW_AMOUNT" ? { ...line, amount: units(92_000) } : line,
    )))).toBeUndefined();

    // +8.000 where −8.000 was, the total moved so the lines still add up.
    expect(incomeOf(filledWith((lines) => lines.map((line) => {
      if (line.field_name === "PLATFORM_FEES") return { ...line, amount: units(8_000) };
      if (line.field_name === "ESCROW_AMOUNT") return { ...line, amount: units(100_000) };

      return line;
    })))).toBeUndefined();
  });

  it("keeps each line's own sign and words — a + voucher, the *Estimasi* words as read", () => {
    const income = incomeOf(filledWith((lines) => lines.map((line) => {
      if (line.field_name === "REBATE_AND_VOUCHER") return { ...line, amount: units(3_000) };
      if (line.field_name === "SHIPPING_SUBTOTAL") return { ...line, amount: units(-1_000) };
      if (line.field_name === "ESCROW_AMOUNT") return { ...line, amount: units(88_000) };

      return line;
    })));

    expect(income?.deductions.slice(0, 2)).toEqual([
      { name: "Estimasi Subtotal Ongkos Kirim", code: "SHIPPING_SUBTOTAL", amount: -1_000 },
      { name: "Voucher & Subsidi", code: "REBATE_AND_VOUCHER", amount: 3_000 },
    ]);
    expect(income?.total).toBe(88_000);
  });

  it("trims the words and the code, and divides by Shopee's 1/100 000 exactly — a figure below a rupiah too", () => {
    const income = incomeOf(filledWith((lines) => lines.map((line) => {
      if (line.field_name === "PLATFORM_FEES") return { ...line, display_name: "  Biaya Platform ", field_name: " PLATFORM_FEES ", amount: units(-8_000) - 50_000 };
      if (line.field_name === "ESCROW_AMOUNT") return { ...line, amount: units(84_000) - 50_000 };

      return line;
    })));

    expect(income?.deductions[1]).toEqual({ name: "Biaya Platform", code: "PLATFORM_FEES", amount: -8_000.5 });
    expect(income?.total).toBe(83_999.5);
  });

  it("answers none when Seller Centre refused — a code other than 0, or the component's own error code", () => {
    expect(incomeReadOf({ ...FILLED_INCOME, code: 1000 })).toMatchObject({ kind: "none" });
    expect(incomeReadOf({ ...FILLED_INCOME, code: undefined })).toMatchObject({ kind: "none" });
    expect(incomeReadOf({ ...FILLED_INCOME, error_codes: [10001] })).toMatchObject({ kind: "none" });
  });

  it("answers none when nothing was read, or no lines came", () => {
    expect(incomeReadOf(undefined)).toEqual({ kind: "none", why: "not read" });
    expect(incomeOf({ code: 0, error_codes: [0] })).toBeUndefined();
    expect(incomeOf({ code: 0, error_codes: [0], breakdown: [] })).toBeUndefined();
  });

  it("answers none for a cancelled order — every line 0 and no total line", () => {
    expect(
      incomeOf({
        code: 0,
        error_codes: [0],
        breakdown: [
          incomeLine("MERCHANDISE_SUBTOTAL", "Subtotal Pesanan", 0),
          incomeLine("SHIPPING_SUBTOTAL", "Estimasi Subtotal Ongkos Kirim", 0),
          incomeLine("PLATFORM_FEES", "Biaya Platform", 0),
          incomeLine("OTHER_FEES", "Biaya Lainnya", 0),
          incomeLine("TAX_SUBTOTAL", "Pajak", 0),
          incomeLine("VALUE_ADDED_SERVICES_SUBTOTAL", "Subtotal Biaya Layanan Tambahan", 0),
        ],
      }),
    ).toBeUndefined();
  });

  it("answers none when the subtotal or the total is not exactly one line, or the subtotal is not above 0", () => {
    expect(incomeOf(filledWith((lines) => [lines[0], ...lines]))).toBeUndefined();
    expect(incomeOf(filledWith((lines) => [...lines, lines[lines.length - 1]]))).toBeUndefined();
    expect(incomeOf(filledWith((lines) => lines.filter((line) => line.field_name !== "MERCHANDISE_SUBTOTAL")))).toBeUndefined();

    // A subtotal of 0 whose lines still add up and whose Biaya Platform is below zero — the server takes no subtotal ≤ 0.
    expect(
      incomeOf({
        code: 0,
        error_codes: [0],
        breakdown: [
          incomeLine("MERCHANDISE_SUBTOTAL", "Subtotal Pesanan", 0),
          incomeLine("PLATFORM_FEES", "Biaya Platform", -8_000),
          incomeLine("ESCROW_AMOUNT", "Estimasi Total Penghasilan", -8_000),
        ],
      }),
    ).toBeUndefined();
  });

  it("answers none for an amount that is not a whole number of Shopee's units, or that the page hides", () => {
    expect(incomeOf(filledWith((lines) => lines.map((line) => (line.field_name === "TAX_SUBTOTAL" ? { ...line, amount: "-50000000" } : line))))).toBeUndefined();
    expect(incomeOf(filledWith((lines) => lines.map((line) => (line.field_name === "TAX_SUBTOTAL" ? { ...line, amount: -50_000_000.5 } : line))))).toBeUndefined();
    expect(incomeOf(filledWith((lines) => lines.map((line) => (line.field_name === "TAX_SUBTOTAL" ? { ...line, hide_amount: true } : line))))).toBeUndefined();
  });

  it("answers none when a line it would send has no words, or words or a code past the server's limits", () => {
    expect(incomeOf(filledWith((lines) => lines.map((line) => (line.field_name === "SERVICE_FEES" ? { ...line, display_name: "  " } : line))))).toBeUndefined();
    expect(incomeOf(filledWith((lines) => lines.map((line) => (line.field_name === "SERVICE_FEES" ? { ...line, display_name: "x".repeat(201) } : line))))).toBeUndefined();
    expect(incomeOf(filledWith((lines) => lines.map((line) => (line.field_name === "SERVICE_FEES" ? { ...line, field_name: "X".repeat(65) } : line))))).toBeUndefined();

    // A line at 0 is never sent, so its words do not matter.
    expect(incomeOf(filledWith((lines) => lines.map((line) => (line.field_name === "OTHER_FEES" ? { ...line, display_name: "" } : line))))).toBeDefined();
  });

  it("sends a line Shopee gives no code — the code \"\"", () => {
    const income = incomeOf(filledWith((lines) => lines.map((line) => (line.field_name === "SERVICE_FEES" ? { ...line, field_name: "" } : line))));

    expect(income?.deductions[3]).toEqual({ name: "Biaya Layanan", code: "", amount: -1_500 });
  });

  it("answers none past 50 lines to send — the server's limit", () => {
    // The filled order sends 5 lines; 46 more of −10 each make 51, the total moved so they still add up.
    const many = Array.from({ length: 46 }, (_, i) => incomeLine(`EXTRA_${i}`, `Biaya ${i}`, -10));

    expect(
      incomeOf(filledWith((lines) => [
        ...lines.slice(0, -1),
        ...many,
        incomeLine("ESCROW_AMOUNT", "Estimasi Total Penghasilan", 84_000 - 460),
      ])),
    ).toBeUndefined();

    // 45 more: exactly 50 to send — allowed.
    expect(
      incomeOf(filledWith((lines) => [
        ...lines.slice(0, -1),
        ...many.slice(0, 45),
        incomeLine("ESCROW_AMOUNT", "Estimasi Total Penghasilan", 84_000 - 450),
      ]))?.deductions,
    ).toHaveLength(50);
  });
});
