import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, waitFor, within } from "storybook/test";

import { CustomShipmentIdentityCard } from "./CustomShipmentIdentityCard";
import type { CustomShipment } from "./customShipments";

// WHICH PARCEL A DIALOG IS ABOUT — the restock's identity card, for a custom shipment: the handover dialog's head and the
// product dialog's (a-product-dialog-names-its-record).
//
//   | story        | the rule it pins                                                     |
//   | ------------ | -------------------------------------------------------------------- |
//   | Default      | its number and kind, its courier, its status — and that it has no resi |
//   | WithItsResi  | a resi is shown to copy, in place of the words                        |

const parcel = (over: Partial<CustomShipment>): CustomShipment => ({
  id: 808n,
  teamId: 12n,
  warehouseId: 11n,
  kind: "SAMPLE",
  status: "PICKED",
  restockId: 0n,
  supplierId: 0n,
  recipient: { name: "Bu Rina Kusuma", phone: "0812-7777-1010", address: "" },
  shipmentChannelId: 91n,
  payer: "WAREHOUSE",
  financeAccountId: 0n,
  resi: "",
  note: "",
  items: [],
  transactionId: 0n,
  logs: [],
  tags: [],
  createdByUserId: 0n,
  createdAtUnix: 0n,
  ...over,
});

const meta = {
  title: "Features/CustomShipment/CustomShipmentIdentityCard",
  component: CustomShipmentIdentityCard,
  args: { shipment: parcel({}), testId: "identity" },
  render: (args) => (
    <Box maxW="md">
      <CustomShipmentIdentityCard {...args} />
    </Box>
  ),
} satisfies Meta<typeof CustomShipmentIdentityCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByTestId("identity");

    await expect(card).toHaveTextContent("#808");
    await expect(within(card).getByTestId("custom-shipment-kind-sample")).toBeVisible();
    await expect(within(card).getByTestId("custom-shipment-status-picked")).toBeVisible();
    await waitFor(() => expect(card).toHaveTextContent("JNE"));
    await expect(card).toHaveTextContent("No tracking number yet");
  },
};

export const WithItsResi: Story = {
  name: "With its resi",
  args: { shipment: parcel({ status: "HANDED_OVER", kind: "RESTOCK_RESHIP", resi: "JNE0098125555" }) },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByTestId("identity");

    await expect(within(card).getByTestId("identity-resi")).toHaveTextContent("JNE0098125555");
    await expect(card).not.toHaveTextContent("No tracking number yet");
    await expect(within(card).getByTestId("custom-shipment-kind-reship")).toBeVisible();
  },
};
