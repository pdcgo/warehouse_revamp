import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { orderStatScenario } from "../../../../.storybook/sessionScenario";
import { layerHears } from "../../../components/chrome/layerStory";
import { isABottomDrawer } from "../../../components/chrome/phoneFootStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { ORDERS_META, OWN, ownIds, rowIds } from "./kit";

// THE STATISTICS — shut until asked, then following the filter strip: a card per status, each opening its seven figures
// (a-statistics-card-opens-its-figures).
const meta = {
  title: "Pages/Selling/Orders/List/Statistics",
  ...ORDERS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const IN_WAREHOUSE = [OrderStatus.PENDING, OrderStatus.PROCESSED, OrderStatus.PICKED, OrderStatus.PACKED, OrderStatus.SHIPPING];
const inWarehouse = OWN.filter((o) => IN_WAREHOUSE.includes(o.status));
const pending = OWN.filter((o) => o.status === OrderStatus.PENDING);
const sold = (rows: typeof OWN) => rows.reduce((sum, o) => sum + (o.platformTotal ?? 0), 0);

/** The statistics opened, and read. */
async function opened(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await userEvent.click(await canvas.findByTestId("order-summary-toggle", {}, { timeout: 4000 }));
  await waitFor(() => expect(canvas.queryByTestId("order-summary")).not.toBeNull(), { timeout: 4000 });

  return canvas;
}

// THE STATISTICS ARE SHUT, AND UNREAD, UNTIL ASKED (the-statistics-are-shut-and-read-when-opened). Entering the page asks
// for the list and not for the census; opening the strip asks, and it then follows the filters; shut, nothing is drawn.
// And the tabs carry no counts (the-status-tabs-carry-no-counts) — how many sit in each status is the strip's to say.
export const TheStatisticsAreShutAndUnreadUntilOpened: Story = {
  name: "Shut, then read",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId(`order-row-${OWN[0]!.id}`)).toBeInTheDocument(), { timeout: 4000 });
    await expect(canvas.queryByTestId("order-summary")).toBeNull();
    await expect(canvas.queryByTestId(/^orders-tab-count-/)).toBeNull();
    await expect(orderStatScenario.calls).toBe(0);

    const toggle = canvas.getByTestId("order-summary-toggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);

    await waitFor(() => expect(canvas.getByTestId("order-summary")).toBeInTheDocument());
    await expect(orderStatScenario.calls).toBe(1);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    await userEvent.click(toggle);
    await waitFor(() => expect(canvas.queryByTestId("order-summary")).toBeNull());
  },
};

// ⚠ THE FILTER BAR NARROWS THE WHOLE SCREEN — THE STATISTICS INCLUDED. Cards computed without the filters would sit above a
// table describing a smaller set: "Warehouse Process 8" over one visible row, with nothing explaining the gap.
export const TheSummaryFollowsTheFilterBar: Story = {
  name: "Follows the filters",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-summary-row-warehouse-value")).toHaveTextContent(`${inWarehouse.length}`));

    // One buyer searched for, so one order left for the warehouse.
    await fillIn(canvas.getByTestId("orders-search"), pending[0]!.customerName);
    await waitFor(() => expect(canvas.getByTestId("order-summary-row-warehouse-value")).toHaveTextContent(/^1\D*$/), { timeout: 3000 });
  },
};

// A CARD OPENS ITS FIGURES, AND NOTHING ELSE. Proses Gudang is one card — its dialog reads the five steps together, then one
// by one from the pills on top — and every figure copies as the bare number.
export const ACardOpensItsFigures: Story = {
  name: "A card opens its figures",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await userEvent.click(await canvas.findByTestId("order-summary-row-warehouse"));
    const dialog = await screen.findByTestId("order-summary-dialog");
    await layerHears(dialog);
    const figures = within(dialog);

    const pills = figures.getAllByTestId(/^order-summary-pick-/).map((pill) => pill.textContent);
    await expect(pills).toEqual(["All", "To confirm", "Picking", "Packing", "Packed", "Handed over"]);
    await expect(figures.getByTestId("order-summary-dialog-tx")).toHaveTextContent(`${inWarehouse.length}`);
    await expect(figures.getByTestId("order-summary-dialog-value-copy")).toHaveAccessibleName(`Copy: ${sold(inWarehouse)}`);

    await userEvent.click(figures.getByTestId("order-summary-pick-pending"));
    await expect(figures.getByTestId("order-summary-dialog-tx")).toHaveTextContent(`${pending.length}`);
    await expect(figures.getByTestId("order-summary-dialog-value-copy")).toHaveAccessibleName(`Copy: ${sold(pending)}`);

    // The card narrowed nothing: every order is still on the list, under the All tab.
    await expect(canvas.getByTestId("orders-tab-all")).toHaveAttribute("aria-selected", "true");
    await expect(rowIds(canvasElement)).toEqual(ownIds());
  },
};

// A STATUS PICKED, ITS SEVEN FIGURES ARE THE CARDS — nothing to open, each copied as the bare number
// (a-status-tabs-figures-copy-as-bare-numbers).
export const AStatussFiguresAreTheCards: Story = {
  name: "A status · its figures, copied bare",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await userEvent.click(canvas.getByTestId("orders-tab-warehouse"));
    const cards = within(await canvas.findByTestId("order-summary-measures"));
    await expect(cards.getByTestId("order-summary-measure-tx-copy")).toHaveAccessibleName(`Copy: ${inWarehouse.length}`);
    await expect(cards.getByTestId("order-summary-measure-value-copy")).toHaveAccessibleName(`Copy: ${sold(inWarehouse)}`);
    await expect(canvas.queryByTestId("order-summary-piles")).toBeNull();

    await userEvent.click(await canvas.findByTestId("orders-tab-pending"));
    await waitFor(() =>
      expect(canvas.getByTestId("order-summary-measure-value-copy")).toHaveAccessibleName(`Copy: ${sold(pending)}`),
    );
  },
};

// THE STATISTIK BUTTON ENDS THE TAB ROW (owner: *"samakan"*, a-statistics-button-ends-the-tab-row) — level with the tabs,
// at the row's right end, while the thirteen tabs scroll in the width left to them. No row of its own.
export const TheStatisticsButtonEndsTheTabRow: Story = {
  name: "The button ends the tab row",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = await canvas.findByTestId("order-summary-toggle", {}, { timeout: 4000 });
    const row = canvas.getByRole("tablist").getBoundingClientRect();
    const button = toggle.getBoundingClientRect();

    await expect(button.top).toBeGreaterThanOrEqual(row.top - 1);
    await expect(button.bottom).toBeLessThanOrEqual(row.bottom + 1);
    await expect(button.left).toBeGreaterThanOrEqual(row.right);
  },
};

// …on a phone it is an icon beside Filter, and a card's figures come up from the bottom.
export const OnAPhoneTheStatisticsButtonSitsBesideFilter: Story = {
  name: "Phone · the button beside Filter",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = await canvas.findByTestId("order-summary-toggle", {}, { timeout: 4000 });

    await expect(canvas.getByTestId("orders-filters")).toContainElement(toggle);
    await expect(toggle).toHaveAccessibleName("Statistics");
    await userEvent.click(toggle);
    await waitFor(() => expect(canvas.getByTestId("order-summary")).toBeInTheDocument());

    await userEvent.click(await canvas.findByTestId("order-summary-total"));
    const drawer = await screen.findByTestId("order-summary-dialog");
    await layerHears(drawer);
    await isABottomDrawer(drawer);
  },
};
