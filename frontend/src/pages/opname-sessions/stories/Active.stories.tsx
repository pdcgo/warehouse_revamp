import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { OPNAME_LIST_META, loaded } from "./kit";

// STOCK COUNTS — the count under way, over the history: a warehouse runs one at a time (one-active-count-per-warehouse).
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/List/Active",
  ...OPNAME_LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// WHAT IT COVERS, AND HOW FAR — its kind, its racks, its products. Open is the manager's watch page.
export const Opened: Story = {
  name: "Opened",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const card = within(canvas.getByTestId("opname-active-session"));

    await expect(card.getByText("All racks")).toBeVisible();
    await expect(card.getByTestId("opname-session-racks-15")).toHaveTextContent("3 racks");
    await userEvent.click(card.getByTestId("opname-active-open"));
    await canvas.findByTestId("at-session-detail");
  },
};

// COUNT goes straight to the racks.
export const Counted: Story = {
  name: "Counted",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("opname-active-count"));
    await canvas.findByTestId("at-session-count");
  },
};

// NEW COUNT WAITS FOR IT, and says which one it waits for when the pointer rests on it.
export const NewCountWaits: Story = {
  name: "New Count waits",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("opname-new-session")).toBeDisabled();
    await userEvent.hover(canvas.getByTestId("opname-new-session-off"));
    await waitFor(() => expect(screen.getByTestId("opname-new-session-why")).toBeVisible());
    await expect(screen.getByTestId("opname-new-session-why")).toHaveTextContent("once Count #15 is finalized or cancelled");
  },
};

// ON A PHONE its badges stand at the title's right and its two buttons share the card's foot; there is no pointer to rest,
// so a tap on New Count says what it waits for.
export const Phone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const card = canvas.getByTestId("opname-active-session");
    const progress = canvas.getByTestId("opname-active-progress").getBoundingClientRect();

    await expect(within(card).getByTestId("opname-active-open").getBoundingClientRect().top).toBeGreaterThan(progress.bottom);
    await expect(within(card).getByTestId("opname-session-racks-15").getBoundingClientRect().bottom).toBeLessThan(progress.top);
    await userEvent.click(canvas.getByTestId("opname-new-session-off"));
    await waitFor(() => expect(screen.getByTestId("opname-new-session-why")).toBeVisible());
    await expect(screen.queryByTestId("opname-new-session-dialog")).toBeNull();
  },
};
