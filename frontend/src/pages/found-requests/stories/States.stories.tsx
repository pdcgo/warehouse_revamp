import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { foundRequestsNoneWaiting } from "../../../../.storybook/foundRequestStub";
import { drawn } from "../../../lib/drawnStory";
import { FOUND_META } from "./kit";

// THE LIST WITH NOTHING ON IT.

const meta = {
  title: "Pages/Warehouse/Inventories/Found Stock/States",
  ...FOUND_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// Nothing waiting: the empty hint says what lands here.
export const NothingWaiting: Story = {
  name: "Nothing waiting",
  beforeEach: foundRequestsNoneWaiting,
  play: async ({ canvasElement }) => {
    await expect(await drawn(canvasElement, "found-requests-empty")).toHaveTextContent("Nothing is waiting");
  },
};
