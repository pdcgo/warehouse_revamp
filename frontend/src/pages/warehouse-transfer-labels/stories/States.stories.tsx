import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { LABELS_META, labelsAt } from "./kit";

const At603 = labelsAt("603");

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Labels/States",
  ...LABELS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** One still on its way has no labels, said with the way to it. */
export const OnItsWayHasNoLabels: Story = {
  name: "On its way, no labels",
  render: () => <At603 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("labels-not-printable", {}, { timeout: 4000 })).toHaveTextContent("Transfer #603 has no labels yet");
    await userEvent.click(canvas.getByTestId("labels-open-transfer"));
    await canvas.findByTestId("at-transfer-detail");
  },
};
