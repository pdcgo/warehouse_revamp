import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { layerHears } from "../../../components/chrome/layerStory";
import { buttonDialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { PHONE, pickAccount, typeInto } from "../../../features/customShipment/storyKit";
import { userEvent } from "../../../lib/userEventStory";
import { DETAIL_META, opened, parcelAt, steps, writes } from "./kit";

// UBAH ONGKIR — who pays the courier, from which account and how much, until the handover.

const At801 = parcelAt("801");
const At802 = parcelAt("802");

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Detail/EditCost",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const BCA_GAJI = 1302n;

// NO CANCEL ONCE PICKED — the goods are in the basket (no-cancel-after-the-warehouse-confirms' reason). *Dibayar tim*:
// Ubah Ongkir, until the handover — the account and the cost; the trail keeps the edit as its own row, with what moved.
export const WePayEditsTheCostUntilHandover: Story = {
  name: "We pay edits the cost until handover",
  render: () => <At802 />,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(canvas.queryByTestId("custom-shipment-action-cancel-802")).toBeNull();
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-account")).toHaveTextContent("BCA Operasional"));
    await expect(canvas.getByTestId("custom-shipment-detail-ongkir")).toHaveTextContent("Rp 18.000");

    await userEvent.click(canvas.getByTestId("custom-shipment-action-edit-cost-802"));
    const amount = await screen.findByTestId("custom-shipment-cost-amount");
    // The dialog's focus trap moves the focus in a frame after it opens — the cost typed before then read "Rp 2" (#425).
    await layerHears(amount);
    await typeInto(amount, "21000");
    await pickAccount("custom-shipment-cost-account", BCA_GAJI);
    // What it does to the accounts is said before Simpan: the old cost comes back, the new one leaves the account picked.
    await expect(screen.getByTestId("custom-shipment-cost-back")).toHaveTextContent(/18\.000.*BCA Operasional/);
    await expect(screen.getByTestId("custom-shipment-cost-out")).toHaveTextContent(/21\.000.*BCA Gaji/);
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-ongkir")).toHaveTextContent("Rp 21.000"));
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-account")).toHaveTextContent("BCA Gaji"));
    await expect(writes()).toEqual([
      expect.objectContaining({ rpc: "CustomShipmentCostSet", teamId: 12n, id: 802n, financeAccountId: BCA_GAJI, shippingCost: 21000 }),
    ]);
    await expect(steps(canvasElement)).toEqual(["edit", "status", "created"]);
    await expect(canvas.getByTestId("custom-shipment-timeline")).toHaveTextContent("Rp 18.000 → Rp 21.000");
  },
};

// A CHANGED PAYER CANNOT BE SAVED YET (costPending.ts) — 801 is the warehouse's to pay: on *Paid by the team* the account and
// the cost appear, a line says why, and Simpan waits.
export const AChangedPayerWaits: Story = {
  name: "A changed payer waits",
  render: () => <At801 />,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-action-edit-cost-801"));
    const payer = await screen.findByTestId("custom-shipment-cost-payer");
    await waitFor(() => expect(payer).toBeVisible());
    await expect(screen.queryByTestId("custom-shipment-cost-amount")).toBeNull();

    await userEvent.click(within(payer).getByText("Paid by the team"));
    await waitFor(() => expect(screen.getByTestId("custom-shipment-cost-amount")).toBeVisible());
    await expect(screen.getByTestId("custom-shipment-cost-payer-pending")).toBeVisible();
    await expect(screen.getByTestId("confirm-action")).toBeDisabled();
    await expect(writes()).toEqual([]);
  },
};

/** ON A PHONE UBAH ONGKIR IS THE BIG BUTTON AT THE FOOT, and its drawer gives the focus back to it — every time (#246). */
export const PhoneEditCostGivesTheFocusBack: Story = {
  name: "Phone — the foot's Ubah Ongkir gives the focus back to it",
  globals: PHONE,
  render: () => <At802 />,
  play: async ({ canvasElement }) => {
    const button = await within(canvasElement).findByTestId("custom-shipment-action-edit-cost-802", {}, { timeout: 5000 });
    await expect(within(canvasElement).getByTestId("custom-shipment-detail-foot")).toContainElement(button);
    await buttonDialogGivesTheFocusBack(button);
  },
};
