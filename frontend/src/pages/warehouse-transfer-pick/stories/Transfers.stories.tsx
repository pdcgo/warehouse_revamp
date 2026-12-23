import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { expect, spyOn, waitFor } from "storybook/test";

import { transferWire } from "../../../../.storybook/warehouseTransferStub";
import { warehouseTransferClient } from "../../../api/clients";
import { toastSays } from "../../../components/feedback/toastStory";
import { WarehouseTransferStatus } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { userEvent } from "../../../lib/userEventStory";
import { PICK_META, loaded } from "./kit";

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Pick List/Transfers",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** A TRANSFER IS MARKED ONCE FULFILLED — 601 alone is filled, ticked and marked; the page says its team can cancel no more. */
export const MarkedProcessed: Story = {
  name: "Marked processed",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-order-set-note")).toHaveTextContent("can no longer cancel it");
    await userEvent.click(canvas.getByTestId("pick-line-fill-74"));
    await userEvent.click(canvas.getByTestId("pick-line-fill-71"));
    await waitFor(() => expect(canvas.getByTestId("pick-order-row-601")).toHaveAttribute("data-fulfilled", "true"));
    await expect(canvas.getByTestId("pick-order-set-packed")).toBeDisabled();
    await userEvent.click(canvas.getByTestId("pick-order-check-601"));
    await expect(canvas.getByTestId("pick-order-set-packed")).toHaveTextContent(/^Processed1$/);
    await userEvent.click(canvas.getByTestId("pick-order-set-packed"));

    await toastSays("1 transfer processed");
    await waitFor(() => expect(transferWire(601n).status).toBe(WarehouseTransferStatus.PROCESS));
    await expect(transferWire(609n).status).toBe(WarehouseTransferStatus.CREATED);
    // It stays on the list, out of the walk.
    await waitFor(() => expect(canvas.getByTestId("pick-order-left-out-601")).toBeInTheDocument(), { timeout: 4000 });
  },
};

/** EACH IS ITS OWN CALL, so one refused does not stop the others: 601 is marked, 609 is named with its reason. */
export const OneRefused: Story = {
  name: "One refused, the other marked",
  beforeEach: () => {
    const real = warehouseTransferClient.warehouseTransferProcess;
    const spy = spyOn(warehouseTransferClient, "warehouseTransferProcess").mockImplementation(async (req, options) => {
      if (req.transferId === 609n) throw new ConnectError("the team cancelled it", Code.FailedPrecondition);
      return real(req, options);
    });
    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const pid of ["74", "71", "73"]) await userEvent.click(canvas.getByTestId(`pick-line-fill-${pid}`));
    await userEvent.click(await canvas.findByTestId("pick-order-check-all"));
    await expect(canvas.getByTestId("pick-order-set-packed")).toHaveTextContent(/^Processed2$/);
    await userEvent.click(canvas.getByTestId("pick-order-set-packed"));

    await toastSays(/#609: .*the team cancelled it/);
    await waitFor(() => expect(transferWire(601n).status).toBe(WarehouseTransferStatus.PROCESS));
    await expect(transferWire(609n).status).toBe(WarehouseTransferStatus.CREATED);
  },
};

/** Its number opens the transfer. */
export const ItsNumberOpensIt: Story = {
  name: "Its number opens it",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("pick-order-open-601"));
    await canvas.findByTestId("at-transfer-detail");
  },
};
