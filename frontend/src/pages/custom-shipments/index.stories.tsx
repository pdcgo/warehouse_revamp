import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { PHONE } from "../../features/customShipment/storyKit";
import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import { LIST_META, lastListRequest, loaded, rowIds } from "./stories/kit";

// KIRIM PAKET — the selling team's list of its custom shipments (docs/business/custom_shipments/context_decision.md,
// the-custom-shipments-prototype-is-accepted), live: CustomShipmentList through the stub transport
// (.storybook/customShipmentStub.ts), paged and filtered by the server.
//
// Toko Melati (12) sees its seven: 801 requested · 802 picked · 803 a reship requested · 804 handed over · 805 a reship
// handed over · 806 cancelled · 808 picked — never Toko Kenanga's 807.

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/List",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE TEAM'S OWN PARCELS, newest first — the kind on each, who it goes to, from which warehouse, the step it is at, what
// is in it, how it travels and who pays, and the sample's value (the team sees what its samples are worth). The list is
// the server's page: asked as the team, page 1 of 20.
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(rowIds(canvasElement)).toEqual(["808", "806", "805", "804", "803", "802", "801"]);
    await expect(canvas.queryByTestId("custom-shipment-row-807")).toBeNull();
    await expect(lastListRequest()).toMatchObject({ teamId: 12n, page: { page: 1, limit: 20 } });

    const sample = within(canvas.getByTestId("custom-shipment-row-801"));
    await expect(sample.getByTestId("custom-shipment-kind-sample")).toBeVisible();
    await expect(sample.getByTestId("custom-shipment-status-requested")).toBeVisible();
    await expect(sample.getByTestId("custom-shipment-recipient-801")).toHaveTextContent("Rina Kusuma");
    await waitFor(() => expect(sample.getByTestId("custom-shipment-other-801")).toHaveTextContent("Gudang Pusat"));
    await expect(sample.getByTestId("custom-shipment-pay-801")).toHaveTextContent("Not yet entered");
    await expect(sample.getByTestId("custom-shipment-pay-801")).toHaveTextContent("Paid by the warehouse");
    await expect(sample.getByTestId("custom-shipment-value-801")).toHaveTextContent("195.000");

    // A reship's value is none of the stock's — it took nothing from a rack.
    const reship = within(canvas.getByTestId("custom-shipment-row-803"));
    await expect(reship.getByTestId("custom-shipment-kind-reship")).toBeVisible();
    await expect(reship.getByTestId("custom-shipment-value-803")).toHaveTextContent("—");

    // The team's own ongkir, and the one the warehouse paid at the handover.
    await expect(canvas.getByTestId("custom-shipment-pay-802")).toHaveTextContent(/18\.000.*Paid by the team/);
    await expect(canvas.getByTestId("custom-shipment-pay-804")).toHaveTextContent(/12\.000.*Paid by the warehouse/);
    await expect(canvas.getByTestId("custom-shipment-pager")).toBeVisible();
  },
};

// A PHONE READS EACH PARCEL AS A CARD (every-page-has-a-mobile-story): the page names itself with Paket Baru as its ＋, the
// statuses are pills, the card draws no ⋯ — a hold opens its acts, and a line over the cards says so — and nothing runs
// past the screen's edge.
export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(window.innerWidth).toBe(390);
    await expect(canvas.getByTestId("custom-shipments-table")).toHaveAttribute("data-layout", "phone");
    await expect(canvasElement.querySelector("table")).toBeNull();
    await expect(canvas.getByRole("heading", { name: "Custom Shipments" })).toBeVisible();
    await expect(canvas.getByTestId("open-create-custom-shipment")).toHaveAccessibleName("New Parcel");
    await expect(canvas.queryByTestId("custom-shipment-actions-802")).toBeNull();
    await expect(canvas.getByTestId("custom-shipments-hold-hint")).toHaveTextContent("hold it for actions");
    await fitsTheScreen(canvasElement);
  },
};
