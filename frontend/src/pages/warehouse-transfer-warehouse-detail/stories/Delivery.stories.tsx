import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { userEvent } from "../../../lib/userEventStory";
import { DETAIL_META, routedAt } from "./kit";

const At603 = routedAt(603n);

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Detail/Delivery",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE LABEL PHOTO A attached at ship (receipt_file): A opens it — the link is minted on click by
// WarehouseTransferLabelPhoto (every-side-of-a-transfer-opens-its-label-photo).
export const SenderOpensTheLabelPhoto: Story = {
  name: "Label photo, the sender",
  render: () => <At603 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = spyOn(window, "open").mockReturnValue(null);

    await userEvent.click(await canvas.findByTestId("transfer-detail-label-photo-open"));

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        "https://example.invalid/transfer-photo/doc-transfer-603-label",
        "_blank",
        "noopener,noreferrer",
      ),
    );
    open.mockRestore();
  },
};

// B opens the same photo, to match the parcel at its door — through the same check, never a share of A's document.
export const ReceiverOpensTheLabelPhoto: Story = {
  name: "Label photo, the receiver",
  render: () => <At603 />,
  beforeEach: () => {
    asTeam(14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = spyOn(window, "open").mockReturnValue(null);

    await userEvent.click(await canvas.findByTestId("transfer-detail-label-photo-open"));

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        "https://example.invalid/transfer-photo/doc-transfer-603-label",
        "_blank",
        "noopener,noreferrer",
      ),
    );
    open.mockRestore();
  },
};
