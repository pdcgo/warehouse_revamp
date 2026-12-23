import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { userEvent } from "../../../lib/userEventStory";
import { ACCEPT_META, loaded, routedAt } from "./kit";

const At601 = routedAt(601n);
const At605 = routedAt(605n);

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Accept/States",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// 601 leaves this warehouse — it is not this warehouse's to count in, and the page says so.
export const NotComingHere: Story = {
  name: "Not coming here",
  render: () => <At601 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("accept-error", {}, { timeout: 4000 })).toHaveTextContent(
      "That transfer is not coming to this warehouse.",
    );
    await expect(canvas.queryByTestId("accept-submit")).toBeNull();
  },
};

// 605 is already counted in: no form whose Accept the server would refuse — its status, why, and the way to the transfer.
export const AlreadyAccepted: Story = {
  name: "Already accepted",
  render: () => <At605 />,
  beforeEach: () => {
    asTeam(14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("accept-not-acceptable")).toHaveTextContent("Transfer #605 cannot be counted in");
    await expect(canvas.queryByTestId("accept-lines")).toBeNull();
    await expect(canvas.queryByTestId("accept-submit")).toBeNull();

    await userEvent.click(canvas.getByTestId("accept-open-transfer"));
    await canvas.findByTestId("at-transfer-detail");
  },
};
