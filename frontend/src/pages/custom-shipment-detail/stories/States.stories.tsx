import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { DETAIL_META, opened, parcelAt, steps } from "./kit";

// THE PAGE'S OTHER LOOKS — a reship, a cancelled parcel, one that is not this team's. A requested and a picked one:
// Cancel.stories.tsx and EditCost.stories.tsx; one done: Default.

const At805 = parcelAt("805");
const At806 = parcelAt("806");
const At807 = parcelAt("807");

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Detail/States",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A RESHIP, DONE: from restock 510 to its supplier, the team paying the courier — the trail keeps the cost edit made while
// it was picked, its amounts the team's own; no value (it took nothing from a rack).
export const AReshipHandedOver: Story = {
  name: "A reship handed over",
  render: () => <At805 />,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(canvas.getByTestId("custom-shipment-restock")).toHaveTextContent("Restock #510");
    await expect(canvas.getByTestId("custom-shipment-detail-recipient")).toHaveTextContent("PT Banyak Toko");
    await expect(canvas.queryByTestId("custom-shipment-value-73")).toBeNull();
    await expect(steps(canvasElement)).toEqual(["status", "edit", "status", "created"]);
    await expect(canvas.getByTestId("custom-shipment-timeline")).toHaveTextContent("Rp 0 → Rp 22.000");
    await expect(canvas.getByTestId("custom-shipment-timeline")).toHaveTextContent("Paid by the team");
  },
};

export const Cancelled: Story = {
  render: () => <At806 />,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Cancelled");
    await expect(canvas.queryByTestId("custom-shipment-timeline-awaiting")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-action-cancel-806")).toBeNull();
  },
};

// ANOTHER TEAM'S PARCEL reads as not found — 807 is Toko Kenanga's (the server answers NotFound).
export const AnotherTeamsParcelIsNotFound: Story = {
  name: "Another team's parcel is not found",
  render: () => <At807 />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(within(canvasElement).getByTestId("custom-shipment-not-found")).toBeVisible(), { timeout: 4000 });
  },
};
