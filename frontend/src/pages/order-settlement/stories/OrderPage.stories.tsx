import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { orderDetailExtras } from "../../../../.storybook/fixtures";
import { ORDER_DETAIL_META } from "../../order-detail/stories/kit";

// order_settlement 2 — THE ORDER PAGE'S MARGIN WITH A COST NOT RECORDED, as selling:owner (the order's selling team;
// the cards draw the same for every role that reads the ledger). The ledger is the order page's Settlement section, so
// the story is the real page (order-detail's kit, imported — never edited) over the stub: order 101, whose items carry
// their costs, and whose settlement account the stub answers.

const meta = {
  title: "Pages/Selling/Settlement/Order Page/Acceptance",
  ...ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The order's Settlement section, once the ledger has loaded. */
async function settlementSection(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const section = await canvas.findByTestId("section-settlement", {}, { timeout: 5000 });
  await waitFor(() => expect(within(section).getByTestId("settlement-summary")).toBeVisible(), { timeout: 5000 });
  return within(section);
}

/** The control: every product's cost recorded — both margins are on the Settlement section. */
export const OrderSettlement2EveryCostKnownShowsTheMargins: Story = {
  name: "2 · every cost known shows the margins",
  play: async ({ canvasElement }) => {
    const section = await settlementSection(canvasElement);
    await expect(section.getByTestId("estimated-margin")).toBeVisible();
    await expect(section.getByTestId("margin")).toBeVisible();
  },
};

/**
 * order_settlement 2 — `selling:owner` wants to see what an order earned (order on Shop 1 with its sale · product with no
 * recorded cost), opens the order's settlement → no margin shown.
 */
export const OrderSettlement2NoRecordedCostNoMargin: Story = {
  name: "2 · no recorded cost, no margin",
  beforeEach: () => {
    const line = orderDetailExtras["101"]!.items![0]!;
    const before = { ...line };
    Object.assign(line, { unitCost: 0 });
    return () => {
      Object.assign(line, before);
    };
  },
  play: async ({ canvasElement }) => {
    const section = await settlementSection(canvasElement);
    await expect(within(canvasElement).getByTestId("order-cost-missing")).toBeVisible();
    await expect(section.queryByTestId("estimated-margin")).toBeNull();
    await expect(section.queryByTestId("margin")).toBeNull();
  },
};
