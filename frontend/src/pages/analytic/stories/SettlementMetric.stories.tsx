import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { dayKey, settlementBook } from "../../../../.storybook/fixtures";
import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { AnalyticPage } from "../index";

// docs/acceptances/analytic/settlement_metric.md — its `frontend` given. One order of Toko Melati (12) settled today on
// Toko Satria (13, a shop with no other settlement): payout Rp 900.000, ads fee Rp 50.000 taken — a row added to the
// settlement book the stub folds (settlementAnalyticStub.ts), as the server folds the ledger. Settlement per type by
// day, narrowed to that shop, reads each type in its own column.

const TYPES = "metrics/settlement/types";
const SHOP = 13n;
const TODAY = dayKey(0);

const TypesByDay = routedPage(
  [{ path: "/analytic", element: <AnalyticPage /> }],
  `/analytic?g=daily&m=${TYPES}&shop=${SHOP}&r=${TODAY}..${TODAY}`,
);

const meta = {
  title: "Pages/Every Team/Analytic/Acceptance/Settlement metric",
  component: TypesByDay,
  parameters: { dataRouter: true, signedIn: true },
  beforeEach: [asTeam(12n)],
} satisfies Meta<typeof TypesByDay>;

export default meta;
type Story = StoryObj<typeof meta>;

/** "−Rp 50.000" → −50000 — money as id-ID writes it, the minus a "−". */
const rp = (text: string | null) => {
  const t = text ?? "";
  const n = Number(t.replace(/[^\d]/g, ""));
  return /[−-]/.test(t) ? -n : n;
};

/**
 * settlement_metric 3 — `selling:owner` wants to see statistics (group: daily · add type: settlement per type · one
 * order: payout Rp 900.000, ads fee Rp 50.000), add analytic metric → payout and ads fee shown in their own columns.
 */
export const PayoutAndAdsFeeInTheirOwnColumns: Story = {
  name: "3 · Payout and ads fee in their own columns",
  beforeEach: () => {
    const row = {
      teamId: 12n, ago: 0, shopId: SHOP, userId: 61n, initialTotal: -1_000_000, initialTotalCancel: 0,
      fund: 900_000, externalAdsFee: -50_000, marketplaceAdjustment: 0, withdrawal: 0,
    };
    settlementBook.push(row);

    return () => {
      settlementBook.splice(settlementBook.indexOf(row), 1);
    };
  },
  render: () => <TypesByDay />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId(`analytic-row-${TODAY}`)).toBeVisible(), { timeout: 6000 });

    await expect(canvas.getByTestId("analytic-sort-fund")).toHaveTextContent("Payout");
    await expect(canvas.getByTestId("analytic-sort-external_ads_fee")).toHaveTextContent("Ads fee");
    await waitFor(() => expect(rp(canvas.getByTestId(`analytic-cell-${TODAY}-fund`).textContent)).toBe(900_000));
    await expect(rp(canvas.getByTestId(`analytic-cell-${TODAY}-external_ads_fee`).textContent)).toBe(-50_000);
  },
};
