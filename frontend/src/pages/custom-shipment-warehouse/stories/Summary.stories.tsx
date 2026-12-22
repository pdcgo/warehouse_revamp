import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor } from "storybook/test";

import { LIST_META, loaded, rowIds } from "./kit";

// WHAT IS STILL TO PROCESS — a card per status that is not final, and their sum first
// (a-list-counts-the-statuses-still-open). The figures are each status's row count, a call per card, and say so
// (pending.ts: `stats`).

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/List/Summary",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three asked for, two picked: five to process. Handed-over and cancelled parcels are in no card. */
export const TheOpenStatusesAreCounted: Story = {
  name: "The open statuses are counted",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("custom-shipment-stat-to-pick-value")).toHaveTextContent("3"));
    await expect(canvas.getByTestId("custom-shipment-stat-to-hand-over-value")).toHaveTextContent("2");
    await expect(canvas.getByTestId("custom-shipment-stat-to-process-value")).toHaveTextContent("5");
    await expect(canvas.getByTestId("custom-shipment-stat-to-process")).toHaveTextContent("Parcels to process");
  },
};

/** A filter narrows the table, never the cards: they say what is owed, whatever is being looked at. */
export const AFilterLeavesTheCards: Story = {
  name: "A filter leaves the cards",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-stat-to-process-value")).toHaveTextContent("5"));

    await userEvent.click(canvas.getByTestId("custom-shipment-tab-picked"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["808", "802"]));
    await expect(canvas.getByTestId("custom-shipment-stat-to-pick-value")).toHaveTextContent("3");
    await expect(canvas.getByTestId("custom-shipment-stat-to-process-value")).toHaveTextContent("5");
  },
};

/** The cards are marked as read the long way, and the strip over the page lists it. */
export const TheCardsAreMarked: Story = {
  name: "Marked as interim",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("not-implemented-stats")).toBeVisible();
    await userEvent.click(canvas.getByTestId("not-implemented-toggle"));
    await waitFor(() => expect(canvas.getByTestId("pending-row-stats")).toHaveTextContent("Statistics"));
    await expect(canvas.getByTestId("pending-row-teamFilter")).toHaveTextContent("Team filter");
  },
};
