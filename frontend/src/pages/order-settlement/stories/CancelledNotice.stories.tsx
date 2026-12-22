import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import i18n from "../../../i18n/config";
import { OrderLedgerPanel } from "../components/OrderLedgerPanel";
import { cancelledNoBreakdown, cancelledWithDeductions, noEstimate, ORDER_C_BUYER_PAID } from "../fixtures";
import { hasLiveCancel, type OrderSettlement } from "../model";

// A CANCELLED ORDER'S PANEL SAYS IT WAS CANCELLED (#513 — owner A, 2026-12-22, under
// the-order-deductions-screens-prototype-is-accepted). The cancel takes the sale back (a-cancel-is-an-opposite-row), so
// `initialTotal` reads 0 — exactly as for an order whose marketplace price was never recorded. Until #513 the panel
// said so for both: *Harga jual marketplace tidak tercatat untuk pesanan ini*, wrong for a cancel, whose price WAS
// recorded and reversed. Now a live *Estimasi dibatalkan* row (read from the ledger the panel already holds) draws its
// own notice, `cancelled-estimate-notice`: *Pesanan dibatalkan — estimasi harga jual sudah dibalik*, and one line
// saying the rows below show the estimate and its reversal. An order with no marketplace price at all (a phone order)
// keeps today's notice, `no-estimate-notice`, word for word.
//
// Indonesian (`globals.locale`), as the owner reads it: every word is read through `i18n.t`.

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const t = (key: string) => i18n.t(key) as string;

const DESKTOP = { locale: "id" };
const PHONE = { locale: "id", viewport: { value: "mobile2" } };

type Canvas = ReturnType<typeof within>;

const meta = {
  title: "Pages/Selling/Settlement/Ledger Panel/Cancelled Notice",
  component: OrderLedgerPanel,
  args: {
    settlement: cancelledWithDeductions,
    totalBeli: 60_000,
    canPost: true,
    role: "team_owner",
    buyerPaid: ORDER_C_BUYER_PAID,
  },
} satisfies Meta<typeof OrderLedgerPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The notice reads its title, then its one-line body — nothing else — and stands ABOVE the rows. */
async function noticeReads(canvas: Canvas, testId: string, titleKey: string, bodyKey: string) {
  const notice = canvas.getByTestId(testId);
  await expect(norm(notice.textContent ?? "")).toBe(norm(`${t(titleKey)}${t(bodyKey)}`));
  const [title, body] = Array.from(notice.children);
  await expect(title).toHaveTextContent(t(titleKey));
  await expect(body).toHaveTextContent(t(bodyKey));

  const rows = canvas.queryByTestId("ledger-table") ?? canvas.getByTestId("ledger-blocks");
  await expect(notice.compareDocumentPosition(rows) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  return notice;
}

/** A cancelled order: the cancel notice, never the "not recorded" one, no cards, and both estimate rows still drawn. */
async function saysItWasCancelled(canvas: Canvas, s: OrderSettlement) {
  await expect(s.initialTotal).toBe(0);
  await expect(hasLiveCancel(s)).toBe(true);
  const notice = await noticeReads(
    canvas,
    "cancelled-estimate-notice",
    "orderSettlement.cancelledEstimateTitle",
    "orderSettlement.cancelledEstimateBody",
  );
  await expect(canvas.queryByTestId("no-estimate-notice")).toBeNull();
  await expect(canvas.queryByTestId("settlement-summary")).toBeNull();
  await expect(canvas.queryByTestId("sold-buyer-paid")).toBeNull();

  // What the body points at: the Estimasi and its *Estimasi dibatalkan*, both on the ledger below.
  const estimate = s.entries.find((e) => e.settlementType === "initial_total")!;
  const cancel = s.entries.find((e) => e.settlementType === "initial_total_cancel")!;
  await expect(cancel.change).toBe(-estimate.change);
  await expect(canvas.getByTestId(`entry-${estimate.id}`)).toHaveTextContent(t("orderSettlement.type.initial_total"));
  await expect(canvas.getByTestId(`entry-${cancel.id}`)).toHaveTextContent(t("orderSettlement.type.initial_total_cancel"));
  return notice;
}

/** Nothing cut or pushed sideways: the notice keeps inside the panel and wraps its words rather than overflowing. */
async function fitsTheWidth(canvasElement: HTMLElement, notice: HTMLElement) {
  await expect(notice.scrollWidth).toBeLessThanOrEqual(notice.clientWidth);
  for (const line of Array.from(notice.children)) {
    await expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth);
  }
  await expect(notice.getBoundingClientRect().right).toBeLessThanOrEqual(canvasElement.getBoundingClientRect().right);
}

// ── Desktop ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * ORDER C, CANCELLED (fixtures `cancelledWithDeductions`, Order D): Estimasi −100.000, its three Potongan rows,
 * *Estimasi dibatalkan* +100.000, each Potongan's opposite row. The panel: *Pesanan dibatalkan — estimasi harga jual
 * sudah dibalik* · *Baris di bawah menunjukkan estimasi harga jual dan pembalikannya.* — no cards, no *Dibayar pembeli*.
 */
export const OrderCCancelled: Story = {
  name: "Order C · cancelled — says it was cancelled",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    await saysItWasCancelled(within(canvasElement), cancelledWithDeductions);
  },
};

/** ORDER B, CANCELLED (no breakdown): Estimasi −102.000 · *Estimasi dibatalkan* +102.000 — the same notice. */
export const OrderBCancelled: Story = {
  name: "Order B · cancelled, no breakdown — says it was cancelled",
  globals: DESKTOP,
  args: { settlement: cancelledNoBreakdown, buyerPaid: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await saysItWasCancelled(canvas, cancelledNoBreakdown);
    await expect(canvas.getAllByTestId(/^entry-/)).toHaveLength(2);
  },
};

/**
 * THE PHONE ORDER — no marketplace price ever recorded (`noEstimate`: no Estimasi, no cancel, one payout). Today's
 * notice, word for word: *Harga jual marketplace tidak tercatat untuk pesanan ini* and its body; no cancel notice.
 */
export const PhoneOrderUnchanged: Story = {
  name: "Phone order · no marketplace price — today's notice",
  globals: DESKTOP,
  args: { settlement: noEstimate, buyerPaid: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(noEstimate.initialTotal).toBe(0);
    await expect(hasLiveCancel(noEstimate)).toBe(false);
    await noticeReads(canvas, "no-estimate-notice", "orderSettlement.noEstimateTitle", "orderSettlement.noEstimateBody");
    // Word for word — the owner kept this notice as it is (#513).
    await expect(t("orderSettlement.noEstimateTitle")).toBe("Harga jual marketplace tidak tercatat untuk pesanan ini");
    await expect(canvas.queryByTestId("cancelled-estimate-notice")).toBeNull();
    await expect(canvas.queryByTestId("settlement-summary")).toBeNull();
  },
};

// ── On a phone ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** ORDER C, CANCELLED, ON A PHONE — the same notice above the blocks, its words wrapping inside the panel. */
export const OrderCCancelledOnAPhone: Story = {
  name: "Phone · Order C cancelled — says it was cancelled",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("ledger-blocks")).toBeInTheDocument();
    await expect(canvas.queryByTestId("ledger-table")).toBeNull();
    const notice = await saysItWasCancelled(canvas, cancelledWithDeductions);
    await fitsTheWidth(canvasElement, notice);
  },
};

/** THE PHONE ORDER ON A PHONE — today's notice, unchanged, fitting the width. */
export const PhoneOrderOnAPhone: Story = {
  name: "Phone · phone order — today's notice",
  globals: PHONE,
  args: { settlement: noEstimate, buyerPaid: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const notice = await noticeReads(
      canvas,
      "no-estimate-notice",
      "orderSettlement.noEstimateTitle",
      "orderSettlement.noEstimateBody",
    );
    await expect(canvas.queryByTestId("cancelled-estimate-notice")).toBeNull();
    await fitsTheWidth(canvasElement, notice);
  },
};
