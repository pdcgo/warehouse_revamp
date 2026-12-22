import type { GetOrderIncomeComponents, GetOrderIncomeLine } from "./incomeBreakdown";

// MADE-UP INCOME BREAKDOWNS shaped like Seller Centre's `get_order_income_components` answer as the #494 probe recorded
// it (shopee-gives-an-orders-income-breakdown-from-its-order-page-call): the owner's ten top lines plus the total, in
// Shopee's order, every amount an integer in 1/100 000 rupiah. No real order, buyer or amount — this repo is public.
// For the unit tests and the side panel's stories only.

/** Rupiah → Shopee's units (1/100 000 rupiah). */
export const units = (rupiah: number) => rupiah * 100_000;

/** One top line, as the page reader hands it back. */
export const incomeLine = (field_name: string, display_name: string, rupiah: number): GetOrderIncomeLine => ({
  field_name,
  display_name,
  amount: units(rupiah),
  hide_amount: false,
});

/**
 * A shipped order whose fees Shopee has filled — the shape of all 31 shipped or completed orders the probe read:
 * Subtotal Pesanan 100.000, Voucher & Subsidi −2.000, Biaya Platform −8.000, Biaya Gratis Ongkir XTRA −4.000, Biaya
 * Layanan −1.500, Pajak −500, three lines at 0, and *Estimasi Total Penghasilan* 84.000 — so the lines add up.
 */
export const FILLED_INCOME: GetOrderIncomeComponents = {
  code: 0,
  error_codes: [0],
  breakdown: [
    incomeLine("MERCHANDISE_SUBTOTAL", "Subtotal Pesanan", 100_000),
    incomeLine("SHIPPING_SUBTOTAL", "Estimasi Subtotal Ongkos Kirim", 0),
    incomeLine("REBATE_AND_VOUCHER", "Voucher & Subsidi", -2_000),
    incomeLine("PLATFORM_FEES", "Biaya Platform", -8_000),
    incomeLine("FSS_FEES", "Biaya Gratis Ongkir XTRA", -4_000),
    incomeLine("SERVICE_FEES", "Biaya Layanan", -1_500),
    incomeLine("OTHER_FEES", "Biaya Lainnya", 0),
    incomeLine("TAX_SUBTOTAL", "Pajak", -500),
    incomeLine("VALUE_ADDED_SERVICES_SUBTOTAL", "Subtotal Biaya Layanan Tambahan", 0),
    incomeLine("ESCROW_AMOUNT", "Estimasi Total Penghasilan", 84_000),
  ],
};

/**
 * An order before it ships whose fees Shopee has NOT filled yet — what the guard is for (owner A, 2026-12-22): every fee
 * at 0, so the subtotal alone equals the total and the lines DO add up, but Biaya Platform is not below zero.
 */
export const EMPTY_FEES_INCOME: GetOrderIncomeComponents = {
  code: 0,
  error_codes: [0],
  breakdown: [
    incomeLine("MERCHANDISE_SUBTOTAL", "Subtotal Pesanan", 100_000),
    incomeLine("SHIPPING_SUBTOTAL", "Estimasi Subtotal Ongkos Kirim", 0),
    incomeLine("PLATFORM_FEES", "Biaya Platform", 0),
    incomeLine("OTHER_FEES", "Biaya Lainnya", 0),
    incomeLine("TAX_SUBTOTAL", "Pajak", 0),
    incomeLine("VALUE_ADDED_SERVICES_SUBTOTAL", "Subtotal Biaya Layanan Tambahan", 0),
    incomeLine("ESCROW_AMOUNT", "Estimasi Total Penghasilan", 100_000),
  ],
};

/** The filled order with a total that the lines do NOT add up to (83.000 where they make 84.000). */
export const NOT_SUMMING_INCOME: GetOrderIncomeComponents = {
  ...FILLED_INCOME,
  breakdown: (FILLED_INCOME.breakdown ?? []).map((line) =>
    line.field_name === "ESCROW_AMOUNT" ? { ...line, amount: units(83_000) } : line,
  ),
};
