import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { layerHasTheFocus } from "../../../components/chrome/layerStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { clearSettings } from "../../../features/labels/settings";
import { storedRestockForStory } from "../../../features/restock/storyRestock";
import { RestockRequestStatus } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { RestockLabelsPage } from "../../restock-labels/index";
import { printedLabels } from "../../restock-labels/stories/kit";
import { RestockWarehouseDetailPage } from "../index";
import { At504, WAREHOUSE_DETAIL_META, actionsIn, loaded, trailRows } from "./kit";

// RESTOCK WAREHOUSE DETAIL — Set Arrived (an-arrival-is-set-arrived) — its dialog, and the move to arrived, from ongoing
// and from lost, and the labels a box signed for can print then.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/Detail/SignForBox",
  ...WAREHOUSE_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function expectStatus(canvas: ReturnType<typeof within>, status: RestockRequestStatus) {
  await waitFor(() =>
    expect(within(canvas.getByTestId("restock-detail-status")).getByTestId(`restock-status-${status}`)).toBeVisible(),
  );
}

// Signing for the box confirms, moves 501 to arrived, and lands in the trail — after which only Accept is left.
export const SignForBoxMovesItToArrived: Story = {
  name: "Moves it to arrived",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(trailRows(canvasElement)).toHaveLength(1));

    await userEvent.click(canvas.getByTestId("restock-action-sign-501"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(confirm).toHaveTextContent("Set Arrived");
    await userEvent.click(confirm);

    await expectStatus(canvas, RestockRequestStatus.ARRIVED);
    await waitFor(() => expect(actionsIn(canvasElement)).toEqual(["restock-action-accept-501", "restock-action-labels-501"]));
    await waitFor(() => expect(trailRows(canvasElement)).toHaveLength(2));
    // The trail reads newest first (a-timeline-reads-newest-first): the arrival is its top row.
    await expect(trailRows(canvasElement)[0]).toHaveTextContent("Set arrived");
    await expect(trailRows(canvasElement)[0]).not.toHaveTextContent(/signed for/i);
    await expect(canvas.getByTestId("restock-detail-arrived-at")).not.toHaveTextContent("—");
  },
};

/**
 * Ada, then the amount and its note, in the open sign dialog — once it has the focus: its focus trap takes the focus to
 * its first control a frame after it opens, and a charge typed before then keeps only its first digits ("Rp 1" for
 * 12500 on a loaded PC, #422, #442).
 */
async function noteTheCharge(amount: string, note: string) {
  await layerHasTheFocus(await screen.findByTestId("sign-courier"));
  await userEvent.click(screen.getByTestId("sign-courier-asked-yes"));
  await userEvent.type(await screen.findByTestId("sign-courier-charge"), amount, { delay: 20 });
  await userEvent.type(screen.getByTestId("sign-courier-note"), note, { delay: 20 });
}

// THE CHARGE NOTED AT THE DOOR IS KEPT AND SHOWN (the-courier-charge-is-noted-at-tiba-and-final-at-terima) — before the
// sign, Kiriman's Ongkir COD reads "—"; signed with a charge, it reads the charge and its note, said as NOTED — final at
// Terima, owed back from then. The dialog carries no mark, and no toast says to enter it again.
export const TheChargeNotedAtTheDoorIsShown: Story = {
  name: "Courier charge, kept and shown",
  // The toaster is module-level: a story reading its own toasts clears the last story's first.
  beforeEach: () => {
    toaster.remove();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("restock-detail-courier-charge")).toBeNull();

    await userEvent.click(canvas.getByTestId("restock-action-sign-501"));
    const charge = await screen.findByTestId("sign-courier");
    await waitFor(() => expect(charge).toBeVisible());
    await expect(within(charge).queryByTestId(/^not-implemented-/)).toBeNull();
    await noteTheCharge("15000", "Biaya COD");
    const confirm = screen.getByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);

    await expectStatus(canvas, RestockRequestStatus.ARRIVED);
    await toastSays("Restock marked as arrived");
    await expect(screen.queryByText(/enter it again at Accept/)).toBeNull();

    const delivery = canvas.getByTestId("restock-detail-info");
    await waitFor(() => expect(within(delivery).getByTestId("restock-detail-courier-charge")).toHaveTextContent("Rp 15.000"));
    await expect(within(delivery).getByTestId("restock-detail-courier-charge-note")).toHaveTextContent("Biaya COD");
    // The short line under it (the-warehouse-detail-says-its-cod-short).
    await expect(within(delivery).getByTestId("restock-detail-courier-charge-owed")).toHaveTextContent(
      /^To be billed to the selling team$/,
    );
  },
};

// A LATE LOST BOX TAKES THE CHARGE THE SAME WAY (a-late-lost-box-is-signed-for-as-arrived,
// the-courier-charge-is-noted-at-tiba-and-final-at-terima) — 504, given up, signed for with the courier's charge: kept on
// the restock and shown in Kiriman, as for a box on its way.
export const ALateLostBoxTakesTheCharge: Story = {
  name: "A late lost box · its charge",
  render: () => <At504 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-sign-504"));
    await noteTheCharge("12500", "Biaya COD");
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);

    await expectStatus(canvas, RestockRequestStatus.ARRIVED);
    const delivery = canvas.getByTestId("restock-detail-info");
    await waitFor(() => expect(within(delivery).getByTestId("restock-detail-courier-charge")).toHaveTextContent("Rp 12.500"));
    await expect((await storedRestockForStory(504n)).warehouseAdditionalCostNote).toBe("Biaya COD");
  },
};

// a-late-lost-box-is-signed-for-as-arrived — the lost parcel turned up: signed for, lost → arrived, then accepted as usual.
export const ALateLostBoxIsSignedForAsArrived: Story = {
  name: "A late lost box",
  render: () => <At504 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-sign-504"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    await expectStatus(canvas, RestockRequestStatus.ARRIVED);
    await waitFor(() => expect(actionsIn(canvasElement)).toEqual(["restock-action-accept-504", "restock-action-labels-504"]));
    const move = await canvas.findByTestId("restock-timeline-3-move");
    await expect(within(move).getByTestId(`restock-status-${RestockRequestStatus.LOST}`)).toBeVisible();
    await expect(within(move).getByTestId(`restock-status-${RestockRequestStatus.ARRIVED}`)).toBeVisible();
  },
};

// THE LABELS A SIGNED-FOR BOX PRINTS — the restock's page with the real Cetak Label behind its Print (the kit's routes
// put a marker there), so a story signs for a box and reads what its labels are. An arrived box's labels are built in the
// browser from the restock's own lines (labelSets.ts); RestockRequestLabels serves an accepted restock only. Built once,
// at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
function withTheLabels(id: bigint) {
  return routedPage(
    [
      { path: "/inventories/restock/:requestId", element: <RestockWarehouseDetailPage /> },
      marker("/inventories/restock/:requestId/accept", "at-restock-accept"),
      // The labels' one address (the-labels-have-one-address) — static, so it ranks above :requestId.
      { path: "/inventories/restock/labels", element: <RestockLabelsPage /> },
      marker("/inventories/restock", "at-restock-list"),
    ],
    `/inventories/restock/${id}`,
  );
}

const At501WithTheLabels = withTheLabels(501n);
const At504WithTheLabels = withTheLabels(504n);

/**
 * As the given's role, the warehouse's owner — the screen is the same for every warehouse member: any of them signs
 * (any-warehouse-member-counts-what-arrived) and Print is offered whatever the role may write (WarehouseRestockActions)
 * — with the label settings at their defaults (the-label-settings-are-remembered).
 */
function asTheOwnerWithDefaultLabels() {
  clearSettings();
  asRole(Role.WAREHOUSE_OWNER)();

  return () => clearSettings();
}

/** Print on the restock's page, then the labels' page once its sheet is drawn. */
async function printTheLabels(canvas: ReturnType<typeof within>, id: number) {
  await waitFor(() => expect(canvas.getByTestId(`restock-action-labels-${id}`)).toBeVisible());
  await userEvent.click(canvas.getByTestId(`restock-action-labels-${id}`));
  await canvas.findByTestId("labels-sheet", {}, { timeout: 4000 });
  await expect(canvas.getByTestId("labels-heading")).toHaveTextContent(`Labels · Restock #${id}`);
  // Signed for, not counted (labels-print-from-arrived): the page says so, and no label carries a placement.
  await expect(canvas.getByTestId("labels-arrived-note")).toHaveTextContent("only Arrived");
  await expect(canvas.queryAllByTestId("label-placement")).toHaveLength(0);
}

// docs/acceptances/inventory/restock.md given 62 — `warehouse:owner` wants to receive a restock (status: lost · no COD),
// mark arrived restock → can print barcode. 504 was given up and turned up after all (a-late-lost-box-is-signed-for-as-
// arrived): signed for, it offers Print beside Accept, and Print opens its labels — one per line, as many as ordered
// (Gula 40), no placement.
export const ALateLostBoxPrintsItsLabels: Story = {
  name: "A late lost box · its labels",
  render: () => <At504WithTheLabels />,
  beforeEach: asTheOwnerWithDefaultLabels,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-sign-504"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);
    await expectStatus(canvas, RestockRequestStatus.ARRIVED);

    await printTheLabels(canvas, 504);
    await expect(canvas.getByTestId("labels-to-print-total")).toHaveTextContent(/^40 labels of 1 kinds?$/);
    await expect(canvas.getByTestId("labels-item-0-where")).toHaveTextContent("Ordered 40 pcs");
    await expect(printedLabels()).toBe(40);
  },
};

// docs/acceptances/inventory/restock.md given 63 — `warehouse:owner` wants to receive a restock (status: ongoing · COD),
// mark arrived restock → can print barcode. 501 signed for with the courier's charge noted at the door
// (the-courier-charge-is-noted-at-tiba-and-final-at-terima): the charge changes nothing on the labels — Print opens one
// per line, as many as ordered (rice 10, coffee 24, tea 30), no placement.
export const ACodBoxPrintsItsLabels: Story = {
  name: "Courier charge · its labels",
  render: () => <At501WithTheLabels />,
  beforeEach: asTheOwnerWithDefaultLabels,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-sign-501"));
    await noteTheCharge("15000", "Biaya COD");
    const confirm = screen.getByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);
    await expectStatus(canvas, RestockRequestStatus.ARRIVED);
    await waitFor(() => expect(canvas.getByTestId("restock-detail-courier-charge")).toHaveTextContent("Rp 15.000"));

    await printTheLabels(canvas, 501);
    await expect(canvas.getByTestId("labels-to-print-total")).toHaveTextContent("64 labels of 3 kinds");
    await expect(canvas.getByTestId("labels-item-0-where")).toHaveTextContent("Ordered 10 pcs");
    await expect(canvas.getByTestId("labels-item-1-where")).toHaveTextContent("Ordered 24 pcs");
    await expect(canvas.getByTestId("labels-item-2-where")).toHaveTextContent("Ordered 30 pcs");
    await expect(printedLabels()).toBe(64);
  },
};

// TANDAI TIBA IS A BOTTOM SHEET ON A PHONE (the-tandai-tiba-dialog-is-a-sheet-on-a-phone) — 501 on a phone: the header's icon
// opens a sheet from the screen's foot, the COD choice and the restock's card in it, Batal and Tandai Tiba two equal halves
// of its width; signing moves it to arrived, as the dialog does.
export const OnAPhoneASheet: Story = {
  name: "Phone · a bottom sheet",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-sign-501"));
    const sheet = await screen.findByTestId("confirm-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await expect(within(sheet).getByTestId("sign-courier")).toBeVisible();
    // From the foot, across the screen.
    const box = sheet.getBoundingClientRect();
    await waitFor(() => expect(Math.abs(sheet.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThan(2));
    await expect(Math.round(box.width)).toBe(window.innerWidth);
    // The two buttons, halves.
    const dismiss = within(sheet).getByTestId("confirm-dismiss").getBoundingClientRect();
    const confirm = within(sheet).getByTestId("confirm-action");
    await expect(Math.abs(dismiss.width - confirm.getBoundingClientRect().width)).toBeLessThan(2);
    await expect(confirm).toHaveTextContent("Set Arrived");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    await userEvent.click(confirm);
    await waitFor(() => expect(screen.queryByTestId("confirm-sheet")).toBeNull());
    await expectStatus(canvas, RestockRequestStatus.ARRIVED);
  },
};
