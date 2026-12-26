import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { At12, FromTheList, OPNAME_DETAIL_META, loaded } from "./kit";

// STOCK COUNT DETAIL — the title row: back to where the page was opened, the same row in small once it scrolls away, who finalized.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Detail/Header",
  ...OPNAME_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// OPENED FROM THE LIST, BACK TO THE LIST (a-form-returns-where-it-was-opened) — with its tab.
export const BackToTheList: Story = {
  name: "Back to the list",
  render: () => <FromTheList />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("opname-detail-back"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("?status=active"));
  },
};

// THE TITLE STICKS ONCE IT HAS SCROLLED AWAY (the-title-row-is-the-sticky-bar) — hidden while the title is on screen, then
// the count's number in small, with back and the acts folded.
export const TheTitleSticks: Story = {
  name: "Title sticks",
  // Short enough that the title scrolls out of sight.
  parameters: {
    viewport: {
      options: { desktop1200short: { name: "Desktop 1200×480", styles: { width: "1200px", height: "480px" }, type: "desktop" } },
    },
  },
  globals: { viewport: { value: "desktop1200short" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const bar = canvas.getByTestId("opname-detail-name-bar");

    await expect(bar).not.toHaveAttribute("data-shown");
    canvas.getByTestId("opname-detail-pager").scrollIntoView();
    await waitFor(() => expect(bar).toHaveAttribute("data-shown"));
    await expect(bar).toHaveTextContent("Count #15");
    await expect(within(bar).getByTestId("opname-detail-sticky-back")).toBeVisible();
    await expect(within(bar).getByTestId("opname-detail-sticky-actions")).toBeVisible();
  },
};

// A FINALIZED COUNT SAYS WHO CLOSED IT, and has nothing left to do: no acts, no recount on a row.
export const Finalized: Story = {
  render: () => <At12 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "1202");

    await expect(canvas.getByTestId("opname-detail-finalized")).toHaveTextContent("Finalized by Dewi Lestari");
    await expect(canvas.queryByTestId("opname-detail-count")).toBeNull();
    await expect(canvas.queryByTestId("opname-detail-cancel")).toBeNull();
    await expect(canvas.queryByTestId("opname-detail-finalize-wait")).toBeNull();
    await expect(canvas.queryByTestId("opname-row-send-back-1202")).toBeNull();
  },
};
