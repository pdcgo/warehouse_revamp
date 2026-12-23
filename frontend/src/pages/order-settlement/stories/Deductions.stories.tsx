import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { formatRupiah, formatSignedRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import { OrderLedgerPanel } from "../components/OrderLedgerPanel";
import { withDeductions } from "../fixtures";
import { netReceived } from "../model";

// WHAT REACHED US LEAVES THE CREATE DEDUCTIONS OUT (an-order-carries-its-marketplace-deductions — #497's rework), on the
// order page's ledger panel. Order C (fixtures.ts `withDeductions`): Harga jual Rp 100.000 — the subtotal — its
// deductions −Rp 12.000 (Voucher & Subsidi +2.000, Biaya Platform −8.000, Biaya Layanan −6.000), and the payout Rp
// 88.000. The deductions are the ESTIMATE, never money: Diterima reads the payout, Rp 88.000 — never `lastBalance +
// initialTotal`, which reads Rp 100.000 — and Margin riil = Diterima − Total beli (the-ledger-margins-need-the-hosts-
// total-beli) follows it. How the Potongan rows themselves are drawn (#498) is DeductionRows.stories.tsx.

const norm = (s: string) => s.replace(/\s/g, " ");

const TOTAL_BELI = 60_000;

const meta = {
  title: "Pages/Selling/Settlement/Ledger Panel/Deductions",
  component: OrderLedgerPanel,
  args: { settlement: withDeductions, totalBeli: TOTAL_BELI, canPost: true, role: "team_owner" },
} satisfies Meta<typeof OrderLedgerPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Order C on the panel: Harga jual Rp 100.000, Diterima Rp 88.000 from ONE entry (the payout — a deduction moved no
 * money), Penyesuaian Rp 0, and Margin riil Rp 28.000 = 88.000 − 60.000 (28.00% of the selling price).
 */
export const OrderCReceivesItsPayout: Story = {
  name: "Order C · Diterima is the payout",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The fixture's own arithmetic first: the sum the panel reads, and the one it must not.
    await expect(netReceived(withDeductions)).toBe(88_000);
    await expect(withDeductions.lastBalance + withDeductions.initialTotal).toBe(100_000);

    await expect(canvas.getByTestId("sold-value")).toHaveTextContent(norm(formatRupiah(100_000)));
    await expect(canvas.getByTestId("received-value")).toHaveTextContent(norm(formatRupiah(88_000)));
    await expect(canvas.getByTestId("received")).toHaveTextContent("88.00% of the selling price");
    await expect(canvas.getByTestId("received-note")).toHaveTextContent("from 1 entry");
    await expect(canvas.getByTestId("loss-value")).toHaveTextContent(norm(formatSignedRupiah(0)));
    await expect(canvas.getByTestId("loss-note")).toHaveTextContent("from 1 entry");
    await expect(canvas.getByTestId("margin-value")).toHaveTextContent(norm(formatRupiah(88_000 - TOTAL_BELI)));
    await expect(canvas.getByTestId("margin")).toHaveTextContent("28.00% of the selling price");
    await expect(canvas.getByTestId("estimated-margin-value")).toHaveTextContent(norm(formatRupiah(100_000 - TOTAL_BELI)));
  },
};

/**
 * Order C's margin breakdown: the lines above Diterima are the money after the sale — the payout alone, no Potongan
 * line (the deductions are the estimate) — and they add up to Diterima Rp 88.000; Margin riil Rp 28.000. The footer
 * (#498): against the estimated margin Rp 40.000 the difference is −Rp 12.000 = Potongan rincian order −Rp 12.000 +
 * Penyesuaian Rp 0; *Potongan saat cair* is left out — it would repeat the itemised sum.
 */
export const OrderCBreakdownAddsUpToThePayout: Story = {
  name: "Order C · the breakdown adds up to the payout",
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("margin-breakdown-open"));
    const dialog = await screen.findByTestId("margin-breakdown-dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    const body = within(dialog);

    await expect(body.getByTestId("breakdown-fund")).toHaveTextContent(norm(formatSignedRupiah(88_000)));
    await expect(body.queryByTestId("breakdown-deduction")).toBeNull();
    await expect(body.queryByTestId("breakdown-other")).toBeNull();
    await expect(
      body.getAllByTestId(/^breakdown-(?!received|margin|difference|deducted|create-deductions|adjustment)/),
    ).toHaveLength(1);
    await expect(body.getByTestId("breakdown-received")).toHaveTextContent(norm(formatRupiah(88_000)));
    await expect(body.getByTestId("breakdown-margin")).toHaveTextContent(norm(formatRupiah(28_000)));
    await expect(body.getByTestId("breakdown-difference")).toHaveTextContent(norm(formatSignedRupiah(-12_000)));
    await expect(body.getByTestId("breakdown-create-deductions")).toHaveTextContent(norm(formatSignedRupiah(-12_000)));
    await expect(body.getByTestId("breakdown-adjustment")).toHaveTextContent(norm(formatSignedRupiah(0)));
    await expect(body.queryByTestId("breakdown-deducted")).toBeNull();
  },
};
