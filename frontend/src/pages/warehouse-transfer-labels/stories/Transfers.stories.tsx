import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { LABELS_META, labelsAt, sheet } from "./kit";

const At605 = labelsAt("605");

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Labels/Transfers",
  ...LABELS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** One more is added from those that have labels — never one still on its way — and taken off again. */
export const AddATransfer: Story = {
  name: "Add a transfer",
  render: () => <At605 />,
  play: async ({ canvasElement }) => {
    const canvas = await sheet(canvasElement);

    await expect(canvas.getByTestId("labels-heading")).toHaveTextContent("Labels · Transfer #605");
    const field = canvas.getByRole("combobox", { name: "Add a transfer" });
    await userEvent.click(field);
    const option = await screen.findByTestId("labels-add-transfer-option-604", {}, { timeout: 4000 });
    await expect(screen.queryByTestId("labels-add-transfer-option-603")).toBeNull();
    await expect(screen.getByTestId("labels-add-transfer-option-605")).toHaveAttribute("data-disabled");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    await canvas.findByTestId("labels-group-604", {}, { timeout: 4000 });
    await userEvent.click(canvas.getByTestId("labels-transfer-604-remove"));
    await waitFor(() => expect(canvas.queryByTestId("labels-group-604")).toBeNull());
  },
};
