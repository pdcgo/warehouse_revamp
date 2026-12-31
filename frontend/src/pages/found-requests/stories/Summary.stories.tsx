import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { foundRequestsNoneWaiting, withFoundFromLostOrder } from "../../../../.storybook/foundRequestStub";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { FOUND_META, confirmOpen, loaded } from "./kit";

// THE SUMMARY — what waits, and where it came from: the sum first, then its three parts.

const meta = {
  title: "Pages/Warehouse/Inventories/Found Stock/Summary",
  ...FOUND_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Waiting · from a report · from a count · from an order. */
const figures = async (canvasElement: HTMLElement, want: number[]) => {
  const canvas = within(canvasElement);
  await waitFor(() => {
    const shown = ["waiting", "report", "count", "order"].map((key) => {
      return Number(canvas.getByTestId(`found-stat-${key}`).querySelector("[data-part=figure]")?.textContent?.match(/\d+/)?.[0] ?? NaN);
    });
    expect(shown).toEqual(want);
  });
};

// #302 and #301 are plain reports, #303 is held by count #15, #304 is order #106's parcel — and an approval leaves one
// fewer at once.
export const BySource: Story = {
  name: "By where it came from",
  beforeEach: withFoundFromLostOrder,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "304");
    await figures(canvasElement, [4, 2, 1, 1]);

    await userEvent.click(canvas.getByTestId("found-request-approve-304"));
    const dialog = await confirmOpen();
    await userEvent.click(within(dialog).getByTestId("confirm-action"));
    await figures(canvasElement, [3, 2, 1, 0]);
  },
};

export const NothingWaiting: Story = {
  name: "Nothing waiting",
  beforeEach: foundRequestsNoneWaiting,
  play: async ({ canvasElement }) => {
    await drawn(canvasElement, "found-requests-empty");
    await figures(canvasElement, [0, 0, 0, 0]);
  },
};
