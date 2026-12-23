import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, within } from "storybook/test";

import { toastSays } from "../../components/feedback/toastStory";
import { userEvent } from "../../lib/userEventStory";
import { TransferLabelPhoto } from "./TransferLabelPhoto";
import { storyTransfer } from "./storyTransfer";

// THE LABEL PHOTO's button alone (every-side-of-a-transfer-opens-its-label-photo). Opening it as a side of the transfer
// is the detail pages' story (Transfers/Detail/Delivery, *Label photo*); here only the refusal, which no page can show —
// a team that is no side of the transfer cannot open its page at all.

const meta = {
  title: "Features/WarehouseTransfer/TransferLabelPhoto",
  component: TransferLabelPhoto,
  parameters: { signedIn: true },
  args: { transfer: storyTransfer(603n), teamId: 12n },
} satisfies Meta<typeof TransferLabelPhoto>;

export default meta;
type Story = StoryObj<typeof meta>;

// A team that is no side of the transfer is refused by the server (NotFound, InventoryServiceError's transfer_not_found)
// — said in a toast in the person's words, never the server's sentence, and no tab opened.
export const AFourthTeamIsRefused: Story = {
  args: { teamId: 99n },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = spyOn(window, "open").mockReturnValue(null);

    await userEvent.click(canvas.getByTestId("transfer-detail-label-photo-open"));

    await toastSays("This transfer was not found.");
    await expect(screen.queryByText(/warehouse transfer not found/i)).toBeNull();
    await expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  },
};
