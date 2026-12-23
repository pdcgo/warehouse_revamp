import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { userEvent } from "../../../lib/userEventStory";
import { AtNone, FromTheList, PRINT_META, page } from "./kit";

// THE PRINT PAGE — what the page is around its labels: the way back, nothing chosen, a team with no shelves. What the
// stories share is ./kit.tsx. Taking an order off is a tick now (Pages/Warehouse Order/Print Labels/Ticks).

const meta = {
  title: "Pages/Warehouse/Orders/Print Labels/States",
  ...PRINT_META,
} satisfies Meta<typeof PRINT_META.component>;

export default meta;
type Story = StoryObj<typeof meta>;

/** BACK GOES WHERE THE PAGE WAS OPENED — the list, on the tab and filters it was on (a-form-returns-where-it-was-opened). */
export const BackGoesWhereItWasOpened: Story = {
  name: "Back goes where it was opened",
  render: () => <FromTheList />,
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, [110n, 102n]);

    await userEvent.click(canvas.getByTestId("print-receipts-back"));
    await waitFor(() => expect(canvas.getByTestId("at-warehouse-orders")).toBeInTheDocument());
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?step=toConfirm&courier=91");
  },
};

/** NOTHING CHOSEN — an address with no order says so, and prints nothing. */
export const NothingChosen: Story = {
  name: "Nothing chosen",
  render: () => <AtNone />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("print-receipts-empty")).toHaveTextContent("No order on this print");
    await expect(canvas.queryByTestId("print-receipts-print")).toBeNull();
  },
};

/** A SELLING TEAM IS TURNED AWAY — it ships nothing, so it prints no warehouse's labels. */
export const ASellingTeamIsTurnedAway: Story = {
  name: "A selling team is turned away",
  beforeEach: asTeam(12n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("print-receipts-not-warehouse")).toBeInTheDocument();
    await expect(canvas.queryByTestId("print-receipts-print")).toBeNull();
  },
};
