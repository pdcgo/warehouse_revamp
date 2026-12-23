import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { BATCHES_META, loaded } from "./kit";

// BATCH LIST — the header: what a batch is, the ? beside the title.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/List/Header",
  ...BATCHES_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// WHAT A BATCH IS (a-batch-says-what-it-is) — a tooltip on "What is a batch?": it says it and draws an example. Its ? sits
// BESIDE THE TITLE, at the word it explains, its words kept as its name (the-batch-explainer-sits-by-the-title).
export const WhatIsABatch: Story = {
  name: "What is a batch",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const toggle = canvas.getByTestId("batch-explainer-toggle");
    const title = canvas.getByRole("heading", { name: "Batches" });
    await expect(toggle).toHaveAccessibleName("What is a batch?");
    await expect(toggle).toHaveTextContent("");
    // On the title's row, right of it — not a line of its own under the subtitle.
    await expect(toggle.getBoundingClientRect().left).toBeGreaterThan(title.getBoundingClientRect().right - 1);
    await expect(toggle.getBoundingClientRect().top).toBeLessThan(title.getBoundingClientRect().bottom);
    await expect(toggle.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      canvas.getByTestId("batches-subtitle").getBoundingClientRect().top + 1,
    );

    await expect(screen.queryByTestId("batch-explainer-panel")).toBeNull();
    await userEvent.hover(toggle);
    const panel = await screen.findByTestId("batch-explainer-panel");
    await waitFor(() => expect(panel).toBeVisible());
    await expect(panel).toHaveTextContent("one price");
    await expect(panel).toHaveTextContent("oldest batch first");
    await expect(within(panel).getByTestId("batch-explainer-example")).toHaveTextContent("Restock #503 accepted");
  },
};
