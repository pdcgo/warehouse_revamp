import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import i18n from "../../../i18n/config";
import { formatRupiah, formatSignedRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import { OrderLedgerPanel } from "../components/OrderLedgerPanel";
import {
  cancelledWithDeductions,
  ORDER_C_BUYER_PAID,
  shortNoBreakdown,
  withDeductions,
  withDeductionsAwaiting,
} from "../fixtures";
import {
  createDeductionSum,
  liveCreateDeductions,
  netReceived,
  type OrderSettlement,
  type SettlementEntry,
} from "../model";

// THE ORDER'S CREATE DEDUCTIONS ON ITS LEDGER (#498 — an-order-carries-its-marketplace-deductions, the-create-deductions-
// are-sourced-order-create-deduction, harga-jual-is-the-subtotal-when-the-order-has-its-deductions). One *Potongan* row
// per marketplace deduction: Sumber *Potongan*, Detail = its own badge then the marketplace's words, its change
// UNCOLOURED (the estimate — no money moved), no *Balikkan* (settlement refuses the source from every caller). The Harga
// jual card's quiet line says what the buyer paid; the margin breakdown's footer reconciles through Σ Potongan.
//
// The worked example, Order C (fixtures.ts `withDeductions`): the buyer paid 105.000, Shopee's subtotal 100.000, its
// deductions Voucher & Subsidi +2.000 · Biaya Platform −8.000 · Biaya Layanan −6.000 → total 88.000, posted flipped;
// total beli 60.000; the payout 88.000. Every play re-adds the figures from the rows — made-up data that adds up.
//
// Indonesian (`globals.locale`), as the owner reads it: every word is read through `i18n.t`, never a literal.

const norm = (s: string) => s.replace(/\s/g, " ");
const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, options) as string;
const colourOf = (el: Element) => getComputedStyle(el).color;

const TOTAL_BELI = 60_000;
const DESKTOP = { locale: "id" };
const PHONE = { locale: "id", viewport: { value: "mobile2" } };

type Canvas = ReturnType<typeof within>;

const meta = {
  title: "Pages/Selling/Settlement/Ledger Panel/Deduction Rows",
  component: OrderLedgerPanel,
  args: {
    settlement: withDeductions,
    totalBeli: TOTAL_BELI,
    canPost: true,
    role: "team_owner",
    buyerPaid: ORDER_C_BUYER_PAID,
  },
} satisfies Meta<typeof OrderLedgerPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── What every play checks ──────────────────────────────────────────────────────────────────────────────────────────

/** Each row's saldo is the running sum of the changes above it, and the last one is the account's position. */
async function saldoRunsDownTheRows(canvas: Canvas, s: OrderSettlement) {
  let running = 0;
  for (const e of s.entries) {
    running += e.change;
    await expect(canvas.getByTestId(`ledger-balance-${e.id}`)).toHaveTextContent(norm(formatSignedRupiah(running)));
  }
  await expect(running).toBe(s.lastBalance);
}

/** A Potongan row on the desktop table: Sumber, badge then the marketplace's words, uncoloured, no Balikkan. */
async function potonganRowReads(canvas: Canvas, e: SettlementEntry, estimate: SettlementEntry) {
  await expect(canvas.getByTestId(`ledger-type-${e.id}`)).toHaveTextContent(t("orderSettlement.type.deduction"));

  const detail = canvas.getByTestId(`ledger-detail-${e.id}`);
  await expect(within(detail).getByTestId("source-badge-order_create_deduction")).toBeInTheDocument();
  await expect(within(detail).queryByTestId("source-badge-importer")).toBeNull();
  if (e.reversesId === undefined) {
    // The badge FIRST, then the marketplace's words.
    await expect(norm(detail.textContent ?? "")).toBe(norm(`${t("orderSettlement.source.order_create_deduction")}${e.note}`));
  }

  const change = canvas.getByTestId(`ledger-change-${e.id}`);
  await expect(change).toHaveTextContent(norm(formatSignedRupiah(e.change)));
  await expect(colourOf(change)).toBe(colourOf(canvas.getByTestId(`ledger-change-${estimate.id}`)));

  await expect(canvas.queryByTestId(`ledger-reverse-${e.id}`)).toBeNull();
}

/** The margin breakdown's footer with create deductions: Selisih = Σ Potongan + Penyesuaian = Margin riil − Estimasi. */
async function footerReconcilesThroughThePotongan(body: Canvas, s: OrderSettlement) {
  const potongan = createDeductionSum(s);
  const adjustment = s.lastBalance;
  const margin = netReceived(s) - TOTAL_BELI;
  const estimated = s.initialTotal - TOTAL_BELI;
  await expect(potongan + adjustment).toBe(margin - estimated);

  await expect(body.getByTestId("breakdown-received")).toHaveTextContent(norm(formatRupiah(netReceived(s))));
  await expect(body.getByTestId("breakdown-margin")).toHaveTextContent(norm(formatRupiah(margin)));

  const lines = [
    ["breakdown-create-deductions", "orderSettlement.breakdown.createDeductions", potongan],
    ["breakdown-adjustment", "orderSettlement.lost", adjustment],
    ["breakdown-difference", "orderSettlement.breakdown.differenceWithDeductions", margin - estimated],
  ] as const;
  for (const [testId, label, value] of lines) {
    const line = body.getByTestId(testId);
    await expect(line).toHaveTextContent(t(label));
    await expect(line).toHaveTextContent(norm(formatSignedRupiah(value)));
  }
  // Potongan saat cair would repeat the itemised sum plus the Penyesuaian — left out for such an order.
  await expect(body.queryByTestId("breakdown-deducted")).toBeNull();
}

async function openTheBreakdownDialog(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByTestId("margin-breakdown-open"));
  const dialog = await screen.findByTestId("margin-breakdown-dialog");
  await waitFor(() => expect(dialog).toBeVisible(), { timeout: 5000 });
  return within(dialog);
}

// ── Order C, paid ───────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * ORDER C, PAID — Estimasi −100.000 · Potongan *Voucher & Subsidi* −2.000 · *Biaya Platform* +8.000 · *Biaya Layanan*
 * +6.000 (saldo −88.000 = what is still to come = Shopee's total) · Dana cair +88.000 (0). Cards: Harga jual 100.000
 * *Dibayar pembeli Rp 105.000* · Diterima 88.000 (88,00 %, dari 1 entri) · Penyesuaian Rp 0 · Estimasi margin 40.000 ·
 * Margin riil 28.000.
 */
export const OrderCPaid: Story = {
  name: "Order C · paid — Potongan rows",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const s = withDeductions;
    const [estimate] = s.entries;
    const payout = s.entries.at(-1)!;
    const potongan = liveCreateDeductions(s);

    await expect(potongan).toHaveLength(3);
    await saldoRunsDownTheRows(canvas, s);
    for (const e of potongan) await potonganRowReads(canvas, e, estimate);

    // After the last Potongan the saldo is what is still to come — Shopee's total, the subtotal less its deductions.
    const stillToCome = -(s.initialTotal + createDeductionSum(s));
    await expect(stillToCome).toBe(-88_000);
    await expect(canvas.getByTestId(`ledger-balance-${potongan.at(-1)!.id}`)).toHaveTextContent(
      norm(formatSignedRupiah(stillToCome)),
    );
    // The payout is exactly that total, and it is the one coloured change.
    await expect(payout.change).toBe(-stillToCome);
    await expect(colourOf(canvas.getByTestId(`ledger-change-${payout.id}`))).not.toBe(
      colourOf(canvas.getByTestId(`ledger-change-${estimate.id}`)),
    );
    // Every other row keeps today's Balikkan.
    await expect(canvas.getByTestId(`ledger-reverse-${estimate.id}`)).toBeInTheDocument();
    await expect(canvas.getByTestId(`ledger-reverse-${payout.id}`)).toBeInTheDocument();

    // The cards, re-added from the rows.
    const received = s.lastBalance + s.initialTotal + createDeductionSum(s);
    await expect(received).toBe(payout.change);
    await expect(canvas.getByTestId("sold-value")).toHaveTextContent(norm(formatRupiah(s.initialTotal)));
    await expect(canvas.getByTestId("sold-buyer-paid")).toHaveTextContent(
      norm(t("orderSettlement.stat.buyerPaidLine", { amount: formatRupiah(ORDER_C_BUYER_PAID) })),
    );
    await expect(canvas.getByTestId("sold")).not.toHaveTextContent(t("orderSettlement.stat.soldDetailLine"));
    await expect(canvas.getByTestId("received-value")).toHaveTextContent(norm(formatRupiah(received)));
    await expect(canvas.getByTestId("received")).toHaveTextContent(
      t("orderSettlement.stat.ofSales", { pct: ((received * 100) / s.initialTotal).toFixed(2) }),
    );
    await expect(canvas.getByTestId("received-note")).toHaveTextContent(t("orderSettlement.stat.entryCount", { count: 1 }));
    await expect(canvas.getByTestId("loss-value")).toHaveTextContent(norm(formatSignedRupiah(s.lastBalance)));
    await expect(canvas.getByTestId("estimated-margin-value")).toHaveTextContent(
      norm(formatRupiah(s.initialTotal - TOTAL_BELI)),
    );
    await expect(canvas.getByTestId("margin-value")).toHaveTextContent(norm(formatRupiah(received - TOTAL_BELI)));
  },
};

/**
 * ORDER C's MARGIN BREAKDOWN — the lines above Diterima are the payout alone (the deductions are the estimate); the
 * footer: Harga jual 100.000 · Estimasi margin 40.000 · Potongan rincian order −12.000 · Penyesuaian Rp 0 · Selisih
 * −12.000 — so 40.000 → 28.000 reconciles. Ends with the dialog open.
 */
export const OrderCBreakdown: Story = {
  name: "Order C · the margin breakdown reconciles",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const body = await openTheBreakdownDialog(canvasElement);

    await expect(body.getByTestId("breakdown-fund")).toHaveTextContent(norm(formatSignedRupiah(88_000)));
    await expect(body.queryByTestId("breakdown-deduction")).toBeNull();
    await footerReconcilesThroughThePotongan(body, withDeductions);
  },
};

// ── Order C, before its payout ──────────────────────────────────────────────────────────────────────────────────────

/**
 * ORDER C AWAITING ITS PAYOUT — no Dana cair: the saldo ends −88.000 (what is still to come), Diterima Rp 0 from 0
 * entries, Penyesuaian −88.000, Margin riil −60.000. The Harga jual card still says what the buyer paid.
 */
export const OrderCAwaitingItsPayout: Story = {
  name: "Order C · awaiting its payout",
  globals: DESKTOP,
  args: { settlement: withDeductionsAwaiting },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const s = withDeductionsAwaiting;
    const [estimate] = s.entries;

    await expect(s.entries.some((e) => e.settlementType === "fund")).toBe(false);
    await saldoRunsDownTheRows(canvas, s);
    for (const e of liveCreateDeductions(s)) await potonganRowReads(canvas, e, estimate);
    await expect(s.lastBalance).toBe(-(s.initialTotal + createDeductionSum(s)));

    const received = s.lastBalance + s.initialTotal + createDeductionSum(s);
    await expect(received).toBe(0);
    await expect(canvas.getByTestId("received-value")).toHaveTextContent(norm(formatRupiah(received)));
    await expect(canvas.getByTestId("received-note")).toHaveTextContent(t("orderSettlement.stat.entryCount", { count: 0 }));
    await expect(canvas.getByTestId("loss-value")).toHaveTextContent(norm(formatSignedRupiah(s.lastBalance)));
    await expect(canvas.getByTestId("margin-value")).toHaveTextContent(norm(formatRupiah(received - TOTAL_BELI)));
    await expect(canvas.getByTestId("sold-buyer-paid")).toHaveTextContent(
      norm(t("orderSettlement.stat.buyerPaidLine", { amount: formatRupiah(ORDER_C_BUYER_PAID) })),
    );
  },
};

/** Before the payout the footer still reconciles: Selisih −100.000 = Potongan −12.000 + Penyesuaian −88.000. */
export const OrderCAwaitingBreakdown: Story = {
  name: "Order C · awaiting — the breakdown reconciles",
  globals: DESKTOP,
  args: { settlement: withDeductionsAwaiting },
  play: async ({ canvasElement }) => {
    const body = await openTheBreakdownDialog(canvasElement);

    await expect(body.queryByTestId("breakdown-fund")).toBeNull();
    await footerReconcilesThroughThePotongan(body, withDeductionsAwaiting);
  },
};

// ── Order D, cancelled ──────────────────────────────────────────────────────────────────────────────────────────────

/**
 * ORDER D, CANCELLED — Estimasi, its three Potongan rows, *Estimasi dibatalkan* +100.000, then each deduction's opposite
 * row (same type and source, `reversesId` naming it): Detail reads *membalikkan …*, the reversed rows dimmed, the saldo
 * back at 0 and `deductionTotal` 0. The cancel takes the sale back too (`initialTotal` 0), so the panel says the order
 * was cancelled in place of its cards (#513 — `cancelled-estimate-notice`, never the *no estimate* one) and no
 * *Dibayar pembeli* is drawn.
 */
export const OrderDCancelled: Story = {
  name: "Order D · cancelled — every Potongan reversed",
  globals: DESKTOP,
  args: { settlement: cancelledWithDeductions },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const s = cancelledWithDeductions;
    const [estimate] = s.entries;
    const byId = new Map(s.entries.map((e) => [e.id, e]));
    const deductions = s.entries.filter((e) => e.settlementType === "deduction");
    const originals = deductions.filter((e) => e.reversesId === undefined);
    const reversals = deductions.filter((e) => e.reversesId !== undefined);

    await expect(originals).toHaveLength(3);
    await expect(reversals).toHaveLength(3);
    await saldoRunsDownTheRows(canvas, s);
    await expect(s.lastBalance).toBe(0);
    await expect(s.deductionTotal).toBe(0);
    await expect(createDeductionSum(s)).toBe(0);
    await expect(liveCreateDeductions(s)).toEqual([]);

    for (const e of deductions) await potonganRowReads(canvas, e, estimate);
    for (const e of originals) {
      await expect(getComputedStyle(canvas.getByTestId(`entry-${e.id}`)).opacity).toBe("0.5");
    }
    for (const e of reversals) {
      const undone = byId.get(e.reversesId!)!;
      await expect(e.change).toBe(-undone.change);
      await expect(canvas.getByTestId(`ledger-reversal-${e.id}`)).toHaveTextContent(
        norm(t("orderSettlement.reversalOf", { amount: formatSignedRupiah(undone.change), date: undone.occurredOn })),
      );
    }
    const cancel = s.entries.find((e) => e.settlementType === "initial_total_cancel")!;
    await expect(canvas.getByTestId(`ledger-type-${cancel.id}`)).toHaveTextContent(
      t("orderSettlement.type.initial_total_cancel"),
    );
    await expect(cancel.change).toBe(-estimate.change);

    // The cancel took the sale back, so the panel says the ORDER WAS CANCELLED (#513) — never "not recorded".
    await expect(canvas.getByTestId("cancelled-estimate-notice")).toHaveTextContent(
      t("orderSettlement.cancelledEstimateTitle"),
    );
    await expect(canvas.queryByTestId("no-estimate-notice")).toBeNull();
    await expect(canvas.queryByTestId("settlement-summary")).toBeNull();
    await expect(canvas.queryByTestId("sold-buyer-paid")).toBeNull();
  },
};

// ── Order B, without a breakdown ────────────────────────────────────────────────────────────────────────────────────

/**
 * ORDER B — NO BREAKDOWN: today's look. Harga jual = what the buyer paid, 102.000, *dari marketplace*; no Potongan row,
 * no *Rincian order* badge, and no *Dibayar pembeli* line even with `buyerPaid` handed in — the panel draws it only
 * while the account holds its create deductions. Diterima 95.000, Margin riil 35.000.
 */
export const OrderBWithoutBreakdown: Story = {
  name: "Order B · no breakdown — today's look",
  globals: DESKTOP,
  args: { settlement: shortNoBreakdown, buyerPaid: shortNoBreakdown.initialTotal },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const s = shortNoBreakdown;

    await saldoRunsDownTheRows(canvas, s);
    await expect(canvas.queryByTestId("source-badge-order_create_deduction")).toBeNull();
    for (const e of s.entries) {
      await expect(canvas.getByTestId(`ledger-type-${e.id}`)).not.toHaveTextContent(t("orderSettlement.type.deduction"));
    }

    await expect(canvas.getByTestId("sold-value")).toHaveTextContent(norm(formatRupiah(s.initialTotal)));
    await expect(canvas.getByTestId("sold")).toHaveTextContent(t("orderSettlement.stat.soldDetailLine"));
    await expect(canvas.queryByTestId("sold-buyer-paid")).toBeNull();
    const received = s.lastBalance + s.initialTotal;
    await expect(received).toBe(95_000);
    await expect(canvas.getByTestId("received-value")).toHaveTextContent(norm(formatRupiah(received)));
    await expect(canvas.getByTestId("margin-value")).toHaveTextContent(norm(formatRupiah(received - TOTAL_BELI)));
  },
};

/** Order B's breakdown keeps today's footer: Selisih = penyesuaian −7.000, Potongan saat cair 7.000 — no Potongan line. */
export const OrderBBreakdown: Story = {
  name: "Order B · the breakdown keeps today's footer",
  globals: DESKTOP,
  args: { settlement: shortNoBreakdown },
  play: async ({ canvasElement }) => {
    const body = await openTheBreakdownDialog(canvasElement);
    const s = shortNoBreakdown;
    const payout = s.entries.at(-1)!.change;

    await expect(body.queryByTestId("breakdown-create-deductions")).toBeNull();
    await expect(body.queryByTestId("breakdown-adjustment")).toBeNull();
    await expect(body.getByTestId("breakdown-difference")).toHaveTextContent(t("orderSettlement.breakdown.difference"));
    await expect(body.getByTestId("breakdown-difference")).toHaveTextContent(norm(formatSignedRupiah(s.lastBalance)));
    await expect(body.getByTestId("breakdown-deducted")).toHaveTextContent(norm(formatRupiah(s.initialTotal - payout)));
  },
};

// ── On a phone ──────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * ORDER C ON A PHONE — each Potongan a block (the-ledger-is-blocks-on-a-phone): *Potongan* and its uncoloured change on
 * line 1, the date, the *Rincian order* badge and the saldo on line 2, the marketplace's words on line 3, no Balikkan.
 * The Harga jual card keeps its *Dibayar pembeli* line, whole — in the card's wrapping `extra`, never the one-row `line`.
 */
export const OrderCOnAPhone: Story = {
  name: "Phone · Order C — Potongan blocks",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const s = withDeductions;
    const [estimate] = s.entries;

    await expect(canvas.getByTestId("ledger-blocks")).toBeInTheDocument();
    await expect(canvas.queryByTestId("ledger-table")).toBeNull();
    let running = 0;
    for (const e of s.entries) {
      running += e.change;
      await expect(canvas.getByTestId(`ledger-balance-${e.id}`)).toHaveTextContent(
        norm(`${t("orderSettlement.balanceShort")} ${formatSignedRupiah(running)}`),
      );
    }
    for (const e of liveCreateDeductions(s)) {
      const block = within(canvas.getByTestId(`entry-${e.id}`));
      await expect(block.getByText(t("orderSettlement.type.deduction"))).toBeInTheDocument();
      await expect(block.getByTestId("source-badge-order_create_deduction")).toBeInTheDocument();
      await expect(block.getByText(e.note!)).toBeInTheDocument();
      await expect(colourOf(block.getByTestId(`ledger-change-${e.id}`))).toBe(
        colourOf(canvas.getByTestId(`ledger-change-${estimate.id}`)),
      );
      await expect(block.queryByTestId(`ledger-reverse-${e.id}`)).toBeNull();
    }
    await expect(canvas.getByTestId(`ledger-reverse-${estimate.id}`)).toBeInTheDocument();
    const buyerPaidLine = canvas.getByTestId("sold-buyer-paid");
    await expect(buyerPaidLine).toHaveTextContent(
      norm(t("orderSettlement.stat.buyerPaidLine", { amount: formatRupiah(ORDER_C_BUYER_PAID) })),
    );
    // WHOLE on a half-width card — it wraps rather than cutting the amount (*Dibayar pembeli Rp…*): no box around it is
    // shorter than the line itself (a one-row clamp hid its second row).
    await expect(buyerPaidLine.parentElement!.getBoundingClientRect().height).toBeGreaterThanOrEqual(
      buyerPaidLine.getBoundingClientRect().height,
    );
    await expect(buyerPaidLine.getBoundingClientRect().right).toBeLessThanOrEqual(
      canvas.getByTestId("sold").getBoundingClientRect().right,
    );
  },
};

/** ORDER C's MARGIN SHEET ON A PHONE — the bottom sheet, the same footer reconciling. Ends with the sheet open. */
export const OrderCMarginSheetOnAPhone: Story = {
  name: "Phone · Order C — margin sheet",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("margin-breakdown-open"));
    const sheet = await screen.findByTestId("margin-breakdown-sheet");
    await waitFor(() => expect(sheet).toBeVisible(), { timeout: 5000 });

    await footerReconcilesThroughThePotongan(within(sheet), withDeductions);
  },
};
