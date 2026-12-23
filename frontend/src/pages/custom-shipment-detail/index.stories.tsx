import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { customShipmentScenario, customShipmentWrites } from "../../../.storybook/customShipmentScenario";
import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { PHONE, SELLING_META, clearToasts, pickAccount, sellingAt, typeInto } from "../../features/customShipment/storyKit";
import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import { buttonDialogGivesTheFocusBack } from "../../components/chrome/rowMenuStory";
import { layerHears } from "../../components/chrome/layerStory";
import { toastSays } from "../../components/feedback/toastStory";
import { userEvent } from "../../lib/userEventStory";

// ONE PARCEL AS ITS OWNER READS IT, Toko Melati (12), live through the stub transport (CustomShipmentDetail as the
// owning team): the parcel, the goods with the sample's value, the team's acts in the header (CustomShipmentCostSet,
// CustomShipmentCancel) and the TRAIL — Diminta → Diambil → Diserahkan, or Dibatalkan.
//
//   804  sample, handed over, Dibayar gudang Rp 12.000 + resi — the whole trail
//   801  sample, requested, Dibayar gudang — Ubah Ongkir, Batalkan
//   802  sample, picked, Dibayar tim (BCA Operasional, Rp 18.000) — Ubah Ongkir, no Batalkan
//   805  reship, handed over, Dibayar tim — a cost edit in the trail
//   806  sample, cancelled

const At804 = sellingAt("/inventories/custom-shipments/804");
const At801 = sellingAt("/inventories/custom-shipments/801");
const At802 = sellingAt("/inventories/custom-shipments/802");
const At805 = sellingAt("/inventories/custom-shipments/805");
const At806 = sellingAt("/inventories/custom-shipments/806");
const At807 = sellingAt("/inventories/custom-shipments/807");

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Detail",
  component: At804,
  ...SELLING_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const BCA_GAJI = 1302n;

async function opened(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("custom-shipment-detail-page", {}, { timeout: 4000 });
  return canvas;
}

// The trail reads newest first (a-timeline-reads-newest-first), so each list below is latest → oldest.
const steps = (canvasElement: HTMLElement) =>
  Array.from(within(canvasElement).getByTestId("custom-shipment-timeline").querySelectorAll("[data-kind]")).map((row) =>
    row.getAttribute("data-kind"),
  );

const writes = () => customShipmentWrites().map((c) => ({ rpc: c.rpc, ...c.req }));

// A PARCEL THAT IS DONE: handed over by Gudang Pusat, the courier paid by the warehouse and owed back through Team Balance,
// its resi; the goods with what they were worth; the trail requested → picked → handed over, nothing left to wait for, and
// nothing left to do. The browser tab names the parcel by its number, never the recipient
// (the-browser-tab-names-the-page-and-its-record).
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(canvas.getByTestId("custom-shipment-title")).toHaveTextContent("Parcel #804");
    await tabTitleIs("#804 · PDC Warehouse");
    await expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Handed over");
    await expect(canvas.getByTestId("custom-shipment-detail-ongkir")).toHaveTextContent("Rp 12.000");
    await expect(canvas.getByTestId("custom-shipment-detail-payer")).toHaveTextContent("Paid by the warehouse — repaid through Team Balance");
    // The resi is a pill under the title, copied on a click (a-detail-shows-its-references-as-pills).
    await expect(canvas.getByTestId("custom-shipment-resi")).toHaveTextContent("JNE0098123456");
    await expect(canvas.getByTestId("custom-shipment-value-74")).toHaveTextContent("65.000");
    await expect(steps(canvasElement)).toEqual(["status", "status", "created"]);
    await expect(canvas.queryByTestId("custom-shipment-timeline-awaiting")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-action-cancel-804")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-action-edit-cost-804")).toBeNull();
  },
};

// ON A PHONE THE SECTIONS ARE TABS — Barang first; Ongkir leads Paket and has no tab of its own, nor has the note.
export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(window.innerWidth).toBe(390);
    await expect(canvas.getByTestId("custom-shipment-detail-products")).toBeVisible();
    await expect(canvas.queryByTestId("custom-shipment-detail-tab-shipping")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-detail-tab-note")).toBeNull();
    await fitsTheScreen(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-detail-tab-delivery"));
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-ongkir")).toHaveTextContent("Rp 12.000"));
    await fitsTheScreen(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-detail-tab-timeline"));
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-timeline")).toBeVisible());
    await fitsTheScreen(canvasElement);
  },
};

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

// A CHANGED PAYER CANNOT BE SAVED YET (costPending.ts) — 801 is the warehouse's to pay: on *Paid by the team* the account and
// the cost appear, a line says why, and Simpan waits.
export const AChangedPayerWaits: Story = {
  name: "Ubah Ongkir · a changed payer waits",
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
