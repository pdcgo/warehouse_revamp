import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { transferWire } from "../../../../.storybook/warehouseTransferStub";
import { WarehouseTransferStatus } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { userEvent } from "../../../lib/userEventStory";
import { FORM_META, NEW_ID, pickBeras, route } from "./kit";

// THE WHOLE STEP — route, products, counts, and the transfer exists, created, with the system's value; the form lands on
// its page.

const meta = {
  title: "Pages/Selling/Inventories/Transfers/Form/Create",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// The happy path: route, one product, a count — and the transfer exists, created, with the system's value.
export const OpensATransfer: Story = {
  name: "Opens a transfer",
  play: async ({ canvasElement }) => {
    const canvas = await route(canvasElement);
    await pickBeras();

    await expect(await canvas.findByTestId("transfer-form-line-74")).toBeInTheDocument();
    // A holds 25 of it.
    await waitFor(() => expect(canvas.getByTestId("transfer-form-available-74")).toHaveTextContent("25"));

    const count = canvas.getByTestId("transfer-form-count-74");
    await userEvent.clear(count);
    await userEvent.type(count, "8", { delay: 40 });

    await waitFor(() => expect(canvas.getByTestId("transfer-form-submit")).toBeEnabled());
    await userEvent.click(canvas.getByTestId("transfer-form-submit"));

    await canvas.findByTestId("at-transfer-detail");
    const made = transferWire(NEW_ID);
    await expect(made.status).toBe(WarehouseTransferStatus.CREATED);
    await expect(made.items[0]?.count).toBe(8n);
    await expect(made.total).toBeGreaterThan(0n);
  },
};
