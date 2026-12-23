import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../../.storybook/pageStory";
import { userEvent } from "../../../lib/userEventStory";
import { At602, At609, DETAIL_META, opened } from "./kit";

// THE PAGE AS EACH TRANSFER AND EACH TEAM OPENS IT — what a created transfer shows, the tab's title, the team's note, the
// trail's order, and a transfer that is not this team's.

const meta = {
  title: "Pages/Selling/Inventories/Transfers/Detail/States",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// Created: no courier yet, no cost yet — the team may cancel, or type the cost. The browser tab names the transfer by
// its number (the-browser-tab-names-the-page-and-its-record).
export const Created: Story = {
  name: "Created",
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);

    await expect(page.getByTestId("transfer-detail-title")).toHaveTextContent("601");
    await tabTitleIs("#601 · PDC Warehouse");
    await expect(page.getByTestId("transfer-action-cancel-601")).toBeInTheDocument();
    await expect(page.getByTestId("transfer-detail-shipping-none")).toHaveTextContent(/not yet/i);
    await expect(page.queryByTestId("transfer-detail-account")).toBeNull();
    await expect(page.getByTestId("transfer-detail-courier")).toHaveTextContent(/not shipped/i);
    await expect(page.getByTestId("transfer-detail-note-text")).toHaveTextContent("Stok untuk wilayah timur");
  },
};

// No note: the section stays, saying so.
export const NoNote: Story = {
  name: "No note",
  render: () => <At602 />,
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);

    await expect(within(page.getByTestId("transfer-detail-note")).getByText("No note.")).toBeInTheDocument();
  },
};

// THE TRAIL READS NEWEST FIRST, and its toggle turns it over.
export const TrailNewestFirst: Story = {
  name: "Trail · newest first",
  render: () => <At602 />,
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);
    const sort = page.getByTestId("transfer-detail-timeline-sort");

    await expect(sort).toHaveAttribute("data-order", "newest");
    await userEvent.click(sort);
    await expect(sort).toHaveAttribute("data-order", "oldest");
  },
};

// Another team's transfer reads as not found — never "forbidden".
export const AnotherTeamsReadsNotFound: Story = {
  name: "Another team's",
  render: () => <At609 />,
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByTestId("transfer-detail-error")).toBeInTheDocument();
  },
};
