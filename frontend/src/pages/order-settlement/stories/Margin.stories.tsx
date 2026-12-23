import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { formatRupiah, formatSignedRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import { OrderLedgerPanel } from "../components/OrderLedgerPanel";
import type { OrderSettlement, SettlementEntry } from "../model";

// THE MARGIN BREAKDOWN'S `frontend` ACCEPTANCE GIVENS — docs/acceptances/settlement/order_settlement.md 3 and 4, and
// settlement_importer.md 2 (the deduction once an imported payout is on the ledger), each story named after its id, as
// selling:owner (the breakdown draws the same for every role that reads the order). Each ledger is the given's own,
// on an order of `Shop 1`; the total cost is the host page's, handed in as `totalBeli`.

/** One order's ledger from its rows, the running balance chained, the sale read off the sale rows. */
function ledger(
  orderRef: string,
  rows: Array<Pick<SettlementEntry, "settlementType" | "change" | "sourceType">>,
): OrderSettlement {
  let running = 0;
  const entries: SettlementEntry[] = rows.map((row, i) => {
    running += row.change;
    return {
      id: `${orderRef}-${i + 1}`,
      uniqueId: `${orderRef}:${i + 1}`,
      actorName: "User 1",
      occurredOn: "2026-11-02",
      postedOn: "2026-11-02",
      ...row,
      balance: running,
    };
  });
  const sale = -rows.filter((r) => r.settlementType === "initial_total").reduce((sum, r) => sum + r.change, 0);
  return {
    orderId: 501n,
    orderRef,
    shopId: 21n,
    shopName: "Shop 1",
    teamName: "Selling 1",
    initialTotal: sale,
    deductionTotal: 0,
    lastBalance: running,
    goodsCost: 30_000,
    entries,
  };
}

const SALE = { settlementType: "initial_total", change: -100_000, sourceType: "order" } as const;
const norm = (s: string) => s.replace(/\s/g, " ");

const meta = {
  title: "Pages/Selling/Settlement/Ledger Panel/Acceptance",
  component: OrderLedgerPanel,
  args: { totalBeli: 30_000, canPost: true, role: "team_owner" },
} satisfies Meta<typeof OrderLedgerPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens "Rincian ›" and answers the breakdown dialog. */
async function openBreakdown(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByTestId("margin-breakdown-open"));
  const dialog = await screen.findByTestId("margin-breakdown-dialog");
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
}

/**
 * order_settlement 3 — `selling:owner` wants to see how the margin adds up (sale Rp 100.000 · total cost Rp 30.000 ·
 * payouts Rp 50.000 and Rp 35.000 · ads fees Rp 3.000 and Rp 2.000 · marketplace adjustment +Rp 4.000), opens the margin
 * breakdown → each type summed as a line · true margin shown with its share of the sale · deduction shown.
 */
export const OrderSettlement3TheBreakdownAddsUp: Story = {
  name: "3 · the breakdown adds up",
  args: {
    settlement: ledger("2611ACC03", [
      SALE,
      { settlementType: "fund", change: 50_000, sourceType: "importer" },
      { settlementType: "fund", change: 35_000, sourceType: "importer" },
      { settlementType: "external_ads_fee", change: -3_000, sourceType: "importer" },
      { settlementType: "external_ads_fee", change: -2_000, sourceType: "importer" },
      { settlementType: "marketplace_adjustment", change: 4_000, sourceType: "importer" },
    ]),
  },
  play: async ({ canvasElement }) => {
    const body = await openBreakdown(canvasElement);

    // Each type summed as a line, its row count beside it.
    await expect(body.getByTestId("breakdown-fund")).toHaveTextContent(norm(formatSignedRupiah(85_000)));
    await expect(body.getByTestId("breakdown-fund")).toHaveTextContent("(2)");
    await expect(body.getByTestId("breakdown-external_ads_fee")).toHaveTextContent(norm(formatSignedRupiah(-5_000)));
    await expect(body.getByTestId("breakdown-external_ads_fee")).toHaveTextContent("(2)");
    await expect(body.getByTestId("breakdown-marketplace_adjustment")).toHaveTextContent(norm(formatSignedRupiah(4_000)));
    await expect(body.getByTestId("breakdown-received")).toHaveTextContent(norm(formatRupiah(84_000)));

    // The true margin — received less the total cost — with its share of the sale.
    await expect(body.getByTestId("breakdown-margin")).toHaveTextContent(norm(formatRupiah(54_000)));
    await expect(body.getByTestId("breakdown-margin")).toHaveTextContent("54.00% of the selling price");

    // The deduction kept before the payout: the sale less what was paid out.
    await expect(body.getByTestId("breakdown-deducted")).toHaveTextContent(norm(formatRupiah(15_000)));
  },
};

/**
 * order_settlement 4 — `selling:owner` wants to see how the margin adds up (sale Rp 100.000 · total cost Rp 30.000 · ads
 * fee Rp 5.000 · no payout yet), opens the margin breakdown → no deduction shown.
 */
export const OrderSettlement4NoPayoutNoDeduction: Story = {
  name: "4 · no payout, no deduction",
  args: {
    settlement: ledger("2611ACC04", [SALE, { settlementType: "external_ads_fee", change: -5_000, sourceType: "manual" }]),
  },
  play: async ({ canvasElement }) => {
    const body = await openBreakdown(canvasElement);
    await expect(body.getByTestId("breakdown-external_ads_fee")).toHaveTextContent(norm(formatSignedRupiah(-5_000)));
    await expect(body.getByTestId("breakdown-margin")).toBeInTheDocument();
    await expect(body.queryByTestId("breakdown-deducted")).toBeNull();
  },
};

/**
 * settlement_importer 2 — `selling:owner` wants to record the platform's payouts (Shop 1 Shopee statement · refs on 2
 * orders of Shop 1, each sold Rp 100.000 · payouts Rp 85.000 and Rp 90.000), imports the settlement → deductions shown
 * after the payout arrives. Before: an order with its sale alone shows no deduction.
 */
export const SettlementImporter2NoDeductionBeforeThePayout: Story = {
  name: "importer 2 · no deduction before the payout",
  args: { settlement: ledger("2611ACCI2A", [SALE]) },
  play: async ({ canvasElement }) => {
    const body = await openBreakdown(canvasElement);
    await expect(body.getByTestId("breakdown-margin")).toBeInTheDocument();
    await expect(body.queryByTestId("breakdown-deducted")).toBeNull();
  },
};

/** settlement_importer 2 — after: the first order's imported Rp 85.000 payout leaves a deduction of Rp 15.000. */
export const SettlementImporter2TheDeductionOfThe85000Payout: Story = {
  name: "importer 2 · the 85.000 payout's deduction",
  args: { settlement: ledger("2611ACCI2A", [SALE, { settlementType: "fund", change: 85_000, sourceType: "importer" }]) },
  play: async ({ canvasElement }) => {
    const body = await openBreakdown(canvasElement);
    await expect(body.getByTestId("breakdown-deducted")).toHaveTextContent(norm(formatRupiah(15_000)));
  },
};

/** settlement_importer 2 — after: the second order's imported Rp 90.000 payout leaves a deduction of Rp 10.000. */
export const SettlementImporter2TheDeductionOfThe90000Payout: Story = {
  name: "importer 2 · the 90.000 payout's deduction",
  args: { settlement: ledger("2611ACCI2B", [SALE, { settlementType: "fund", change: 90_000, sourceType: "importer" }]) },
  play: async ({ canvasElement }) => {
    const body = await openBreakdown(canvasElement);
    await expect(body.getByTestId("breakdown-deducted")).toHaveTextContent(norm(formatRupiah(10_000)));
  },
};
