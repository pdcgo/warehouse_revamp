import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { userEvent } from "../../../lib/userEventStory";
import { PICK_META, loaded, pickAt } from "./kit";

const AtNone = pickAt("");
const AtUnknown = pickAt("?ids=999");
const AtProcessed = pickAt("?ids=602");

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Pick List/States",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoneSelected: Story = {
  name: "None selected",
  render: () => <AtNone />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("pick-order-empty", {}, { timeout: 4000 })).toHaveTextContent("No transfer selected");
    await userEvent.click(canvas.getByTestId("pick-order-empty-back"));
    await canvas.findByTestId("at-transfers");
  },
};

/** One this warehouse does not send is not read here — said as such, never as an error. */
export const NotThisWarehouses: Story = {
  name: "Not this warehouse's",
  render: () => <AtUnknown />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("pick-order-empty", {}, { timeout: 4000 })).toHaveTextContent("No transfer to pick");
  },
};

export const AllProcessed: Story = {
  name: "Only processed ones",
  render: () => <AtProcessed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-nothing")).toHaveTextContent("none is waiting to be picked");
    await expect(canvas.getByTestId("pick-order-left-out-602")).toBeInTheDocument();
  },
};

/** A selling team has no racks to walk: the page names who it is for. */
export const ASellingTeam: Story = {
  name: "A selling team",
  beforeEach: () => asTeam(12n)(),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByTestId("pick-transfer-not-warehouse")).toHaveTextContent("for the sending warehouse");
  },
};
