import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { countedInForStory } from "../../../../.storybook/restockResolutionScenario";
import { RESHIPPING_META, reshippingAt } from "./kit";

// THE PAGE'S OTHER LOOKS — counted in, and an id that is not an inbound parcel's.

const At902 = reshippingAt("902");
const AnOutboundId = reshippingAt("801");

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Detail/Reshipping/States",
  ...RESHIPPING_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** COUNTED IN — 902 came one short and one broken: each line's Penyesuaian says it. */
export const CountedIn: Story = {
  name: "Counted in, one broken and one short",
  render: () => <At902 />,
  beforeEach: (context) => {
    RESHIPPING_META.beforeEach(context);
    countedInForStory();
  },
};

/** NOT AN INBOUND PARCEL — an outbound parcel's id reads as not found here (its own page is the custom-shipment detail). */
export const AnOutboundIdIsNotFound: Story = {
  name: "An outbound parcel's id is not found",
  render: () => <AnOutboundId />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(within(canvasElement).getByTestId("inbound-not-found")).toBeVisible(), { timeout: 4000 });
  },
};
