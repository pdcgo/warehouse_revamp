import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { customShipmentScenario } from "../../../../.storybook/customShipmentScenario";
import { toastSays } from "../../../components/feedback/toastStory";
import { clearToasts } from "../../../features/customShipment/storyKit";
import { userEvent } from "../../../lib/userEventStory";
import { DETAIL_META, opened, parcelAt, steps, writes } from "./kit";

// BATALKAN — the team's own act, only while the parcel is requested (a-custom-shipment-is-cancelled-only-while-requested).
// After the warehouse's note: GoodsMissing.stories.tsx.

const At801 = parcelAt("801");

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Detail/Cancel",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// BATALKAN, WHILE NOBODY HAS TOUCHED THE GOODS — a requested parcel: confirmed, it is cancelled, its units go back on the
// racks they came from, and the trail ends there. The dialog names the parcel and the status it moves
// (an-act-names-its-record-and-its-status-move).
export const CancelWhileRequested: Story = {
  name: "Cancel while requested",
  render: () => <At801 />,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-action-cancel-801"));
    await waitFor(() => expect(screen.getByTestId("custom-shipment-cancel-identity")).toBeVisible(), { timeout: 5000 });
    await expect(screen.getByTestId("custom-shipment-cancel-warning")).toHaveTextContent("Its units go back on the racks they were taken from.");
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Cancelled"));
    await expect(writes()).toEqual([expect.objectContaining({ rpc: "CustomShipmentCancel", teamId: 12n, id: 801n })]);
    await expect(steps(canvasElement)).toEqual(["status", "created"]);
    await expect(canvas.queryByTestId("custom-shipment-action-cancel-801")).toBeNull();
  },
};

// A REFUSED CANCEL SAYS WHY — the warehouse picked it meanwhile: the server's sentence in the toast, and the page re-reads
// the parcel as it now is.
export const ARefusedCancelSaysWhy: Story = {
  name: "A refused cancel says why",
  render: () => <At801 />,
  play: async ({ canvasElement }) => {
    clearToasts();
    const canvas = await opened(canvasElement);

    customShipmentScenario.refuseNext = { rpc: "CustomShipmentCancel", message: "only a requested parcel can be cancelled" };
    await userEvent.click(canvas.getByTestId("custom-shipment-action-cancel-801"));
    await userEvent.click(await screen.findByTestId("confirm-action"));

    await toastSays("Not allowed in this status");
    await toastSays("only a requested parcel can be cancelled");
    await expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Requested");
  },
};
