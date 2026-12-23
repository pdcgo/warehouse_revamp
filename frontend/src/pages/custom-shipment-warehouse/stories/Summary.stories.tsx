import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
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

    // The tab in one click with no pause between its steps (the kit's userEvent, lib/userEventStory.ts): user-event's
    // own four timers took this story past the 15 s on a full run (12-22, #537), each waiting behind the other files.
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
    // The strip's list is folded on arrival, its rows MOUNTED but hidden (Chakra's Collapsible keeps them in the
    // page), so a text read passes with the list shut: only their visibility says the toggle opened it (#539).
    const toggle = canvas.getByTestId("not-implemented-toggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.getByTestId("pending-row-stats")).not.toBeVisible();
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute("aria-expanded", "true"));
    await waitFor(() => expect(canvas.getByTestId("pending-row-stats")).toBeVisible());
    await expect(canvas.getByTestId("pending-row-stats")).toHaveTextContent("Statistics");
    await waitFor(() => expect(canvas.getByTestId("pending-row-teamFilter")).toBeVisible());
    await expect(canvas.getByTestId("pending-row-teamFilter")).toHaveTextContent("Team filter");
  },
};
