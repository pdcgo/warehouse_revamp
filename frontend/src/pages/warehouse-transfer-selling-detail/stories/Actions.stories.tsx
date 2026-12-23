import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { transferWire } from "../../../../.storybook/warehouseTransferStub";
import { buttonDialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { WarehouseTransferStatus } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { userEvent } from "../../../lib/userEventStory";
import { At602, At603, DETAIL_META, opened } from "./kit";

// WHAT THE TEAM MAY DO AT EACH STATUS — in the header on a desktop, at the screen's foot on a phone
// (SellingTransferActions holds the matrix); the warehouses' acts never appear here. Each act's dialog names the
// transfer and the status it moves to.

const meta = {
  title: "Pages/Selling/Inventories/Transfers/Detail/Actions",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * warehouse_transfer.md 15 — `selling:owner` wants to call a transfer off, status process (Warehouse 1 is picking it) →
 * cancel not offered; Edit Cost still is (cancel-before-processed-lost-only-in-transit).
 */
export const ProcessOffersNoCancel: Story = {
  name: "Process — no cancel",
  render: () => <At602 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("transfer-detail-title")).toHaveTextContent("602");
    await waitFor(() => expect(canvas.getByTestId("transfer-action-edit-cost-602")).toBeInTheDocument());
    await expect(canvas.queryByTestId("transfer-action-cancel-602")).toBeNull();
  },
};

// Marking a shipped box lost reaches the server — its dialog shows the transfer and Dikirim → Hilang first.
export const MarkLost: Story = {
  name: "Mark lost",
  render: () => <At603 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("transfer-action-mark-lost-603"));
    await expect(await screen.findByTestId("transfer-lost-identity")).toHaveTextContent("JNE7788990011");
    await expect(screen.getByTestId("transfer-lost-status-to")).toHaveTextContent(/lost/i);
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(transferWire(603n).status).toBe(WarehouseTransferStatus.LOST));
    await waitFor(() => expect(canvas.getByTestId("transfer-detail-status")).toHaveTextContent(/lost/i));
  },
};

// ON A PHONE THE ACTS ARE AT THE SCREEN'S FOOT — Edit Cost the big button, Cancel its icon beside it.
export const PhoneActsAtTheFoot: Story = {
  name: "Phone — acts at the foot",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);
    const foot = within(await page.findByTestId("transfer-detail-foot"));

    await expect(foot.getByTestId("transfer-action-edit-cost-601")).toHaveTextContent(/edit cost/i);
    await expect(foot.getByTestId("transfer-action-cancel-601")).toHaveAttribute("aria-label", expect.stringMatching(/cancel/i));
  },
};

/** ON A PHONE THE FOOT'S CANCEL GIVES THE FOCUS BACK when its drawer closes — every time (#246). */
export const PhoneCancelGivesTheFocusBack: Story = {
  name: "Phone — Cancel gives the focus back",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);
    await buttonDialogGivesTheFocusBack(await page.findByTestId("transfer-action-cancel-601"));
  },
};
