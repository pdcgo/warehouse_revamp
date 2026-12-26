import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { customShipmentScenario, customShipmentWrites } from "../../../../.storybook/customShipmentScenario";
import { layerHasTheFocus } from "../../../components/chrome/layerStory";
import { isABottomDrawer } from "../../../components/chrome/phoneFootStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { PHONE, clearToasts, moneySent, typeInto } from "../../../features/customShipment/storyKit";
import { userEvent } from "../../../lib/userEventStory";
import { DETAIL_META, opened, parcelAt, writes } from "./kit";

// SERAHKAN — the warehouse hands a picked parcel to its courier (CustomShipmentHandover). The dialog names the parcel by
// its identity card, says who pays the courier before the form, and takes the resi; when the warehouse pays it may type
// what it paid (the-courier-is-paid-by-the-team-or-by-the-warehouse).

const At808 = parcelAt("808");
const At802 = parcelAt("802");

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Detail/Handover",
  ...DETAIL_META,
  component: At808,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function openDialog(canvasElement: HTMLElement) {
  const canvas = await opened(canvasElement);
  await userEvent.click(canvas.getByTestId("custom-shipment-handover-open"));
  const dialog = within(await screen.findByTestId("custom-shipment-handover"));

  return { canvas, dialog };
}

// THE DIALOG — titled without the courier, the parcel's identity card in place of a courier field, then the alert: the
// freight is not paid yet, and what the warehouse pays is billed to the team; then what the act does to the status
// (an-act-names-its-record-and-its-status-move). Nothing is sent until Serahkan.
export const TheDialog: Story = {
  name: "The dialog",
  play: async ({ canvasElement }) => {
    const { dialog } = await openDialog(canvasElement);

    await expect(screen.getByRole("alertdialog", { name: "Hand Over #808" })).toBeVisible();
    await expect(dialog.getByTestId("custom-shipment-handover-identity")).toHaveTextContent("#808");
    await expect(dialog.queryByTestId("custom-shipment-handover-courier")).toBeNull();
    await waitFor(() =>
      expect(dialog.getByTestId("custom-shipment-handover-pay")).toHaveTextContent(
        "The freight is not paid yetAny freight the warehouse pays is billed to Toko Melati later.",
      ),
    );
    // The alert comes before the form.
    const pay = dialog.getByTestId("custom-shipment-handover-pay");
    const cost = dialog.getByTestId("custom-shipment-handover-cost");
    await expect(pay.compareDocumentPosition(cost) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Picked → handed over.
    await expect(dialog.getByTestId("custom-shipment-handover-status-from")).toHaveTextContent("Picked");
    await expect(dialog.getByTestId("custom-shipment-handover-status-to")).toHaveTextContent("Handed over");
    await expect(customShipmentWrites()).toEqual([]);
  },
};

// ON A PHONE IT IS A DRAWER FROM THE BOTTOM, as every other act's (a-phones-dialog-is-a-drawer).
export const PhoneHandover: Story = {
  name: "Phone · in a drawer",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const { dialog } = await openDialog(canvasElement);

    await isABottomDrawer(screen.getByRole("alertdialog", { name: "Hand Over #808" }));
    await expect(dialog.getByTestId("custom-shipment-handover-status")).toBeVisible();
    await expect(dialog.getByTestId("custom-shipment-handover-cost")).toBeVisible();
  },
};

// GUDANG BAYAR — THE REAL COST, TYPED AT THE HANDOVER, billed to the team through Team Balance; the resi beside it. The
// parcel is then done, and the trail says what the warehouse paid.
export const HandoverTypesTheCost: Story = {
  name: "The cost typed",
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await openDialog(canvasElement);

    const cost = dialog.getByTestId("custom-shipment-handover-cost");
    // Typed into once the confirm has the focus: its focus trap takes it a frame after it opens, and the keys typed before
    // then land on its × — 1 sent for 12000 (#422, #442, #443).
    await layerHasTheFocus(cost);
    await typeInto(cost, "12000");
    await typeInto(dialog.getByTestId("custom-shipment-handover-resi"), "JNE0098125555");
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Handed over"));
    await expect(writes()).toEqual([
      expect.objectContaining({ rpc: "CustomShipmentHandover", teamId: 11n, id: 808n, shippingCost: 12000, resi: "JNE0098125555" }),
    ]);
    await expect(canvas.getByTestId("custom-shipment-detail-ongkir")).toHaveTextContent("Rp 12.000 — billed to Toko Melati");
    await expect(canvas.getByTestId("custom-shipment-detail-resi")).toHaveTextContent("JNE0098125555");
    await expect(canvas.getByTestId("custom-shipment-timeline")).toHaveTextContent(
      "Paid by the warehouse Rp 12.000 — owed back through Team Balance",
    );
    await expect(canvas.queryByTestId("custom-shipment-timeline-awaiting")).toBeNull();
  },
};

// THE COST IS OPTIONAL — the field says so, Serahkan is on from the start, and a cost left empty is sent as 0. The field
// carries a mark: the written business rule refuses an empty field (handoverPending.ts).
export const TheCostIsOptional: Story = {
  name: "The cost is optional",
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await openDialog(canvasElement);

    await expect(dialog.getByText("(optional)")).toBeVisible();
    // Against the written business rule (an empty field refused), so the field says so.
    await expect(dialog.getByTestId("not-implemented-handoverCost")).toBeVisible();
    await expect(screen.getByTestId("confirm-action")).toBeEnabled();
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Handed over"));
    await expect(writes()).toEqual([expect.objectContaining({ rpc: "CustomShipmentHandover", teamId: 11n, id: 808n, shippingCost: 0, resi: "" })]);
  },
};

// KAMI BAYAR — the team pays the courier itself: the alert says the freight is paid and asks for the resi, the dialog
// takes NO cost; the team's amount is never shown here, nor sent (the-warehouse-sees-the-ongkir-it-paid).
export const HandoverWhenTheTeamPays: Story = {
  name: "The team pays",
  render: () => <At802 />,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-ongkir")).toHaveTextContent("Paid by the team — not the warehouse's"));
    await expect(canvas.getByTestId("custom-shipment-parcel-card")).not.toHaveTextContent("18.000");
    await expect(canvas.queryByTestId("custom-shipment-detail-account")).toBeNull();
    await expect(moneySent("CustomShipmentDetail", 11n, 802n)).toEqual({
      total: undefined,
      itemTotals: [undefined, undefined],
      financeAccountId: 0n,
      shippingCost: undefined,
    });

    await userEvent.click(canvas.getByTestId("custom-shipment-handover-open"));
    await waitFor(() =>
      expect(screen.getByTestId("custom-shipment-handover-pay")).toHaveTextContent(
        "The team has paid the freightEnter the tracking number for the handover.",
      ),
    );
    await expect(screen.queryByTestId("custom-shipment-handover-cost")).toBeNull();
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Handed over"));
    await expect(writes()).toEqual([expect.objectContaining({ rpc: "CustomShipmentHandover", teamId: 11n, id: 802n, resi: "" })]);
    // No cost at all — the field is unset, never a 0 on the team's behalf.
    await expect(customShipmentWrites()[0]?.req.shippingCost).toBeUndefined();
  },
};

// A REFUSED HANDOVER SAYS WHY — the server's sentence in the toast; the parcel stays picked.
export const ARefusedHandoverSaysWhy: Story = {
  name: "Refused, it says why",
  render: () => <At802 />,
  play: async ({ canvasElement }) => {
    clearToasts();
    const canvas = await opened(canvasElement);

    customShipmentScenario.refuseNext = { rpc: "CustomShipmentHandover", message: "only a picked parcel is handed over" };
    await userEvent.click(canvas.getByTestId("custom-shipment-handover-open"));
    await userEvent.click(await screen.findByTestId("confirm-action"));

    await toastSays("only a picked parcel is handed over");
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Picked"));
  },
};
