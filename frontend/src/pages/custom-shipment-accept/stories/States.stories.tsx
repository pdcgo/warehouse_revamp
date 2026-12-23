import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { countedInForStory } from "../../../../.storybook/restockResolutionScenario";
import { resolutionCalls } from "../../../features/restockResolution/storyKit";
import { userEvent } from "../../../lib/userEventStory";
import { ACCEPT_META, acceptAt, loaded } from "./kit";

const Accept901 = acceptAt(901);

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Accept/States",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Still on its way — a box nobody signed for is counted in all the same, as a restock's. */
export const NotSignedFor: Story = {
  name: "Not signed for, counted all the same",
  render: () => <Accept901 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("accept-not-acceptable")).toBeNull();
    await expect(canvas.getByText("Beras Pandan Wangi 5kg")).toBeVisible();
  },
};

/** Already counted in — the page says so and offers the parcel's own page. */
export const AlreadyCountedIn: Story = {
  name: "Already counted in",
  beforeEach: (context) => {
    ACCEPT_META.beforeEach(context);
    countedInForStory();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("accept-not-acceptable")).toBeVisible();
    await userEvent.click(canvas.getByTestId("accept-open-parcel"));
    await canvas.findByTestId("inbound-detail-page", {}, { timeout: 5000 });
    await expect(resolutionCalls()).toEqual([]);
  },
};
