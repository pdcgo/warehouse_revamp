import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { holdUploads } from "../../../.storybook/uploadScenario";
import { layerHasTheFocus } from "../../components/chrome/layerStory";
import { toaster } from "../../components/feedback/Toaster";
import { toastSays } from "../../components/feedback/toastStory";
import { userEvent } from "../../lib/userEventStory";
import { storedRestockForStory, storyRestock } from "./storyRestock";
import { WarehouseRestockActions } from "./WarehouseRestockActions";

// WHAT THE WAREHOUSE MAY DO, by status: ongoing → Sign for Box, Accept; arrived → Accept; lost → Sign for Box (a late
// box — a-late-lost-box-is-signed-for-as-arrived); accepted → its labels and receipt.
const meta = {
  title: "Features/Restock/WarehouseRestockActions",
  component: WarehouseRestockActions,
  parameters: { signedIn: true },
  args: { teamId: 11n, variant: "buttons", request: storyRestock(501n) },
  // The toaster is module-level, so the last story's toasts are still up — and a story reading its own would find two.
  beforeEach: () => {
    toaster.remove();
  },
} satisfies Meta<typeof WarehouseRestockActions>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ongoing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("restock-action-sign-501")).toBeInTheDocument();
    await expect(canvas.getByTestId("restock-action-accept-501")).toBeInTheDocument();
  },
};

export const Arrived: Story = {
  args: { request: storyRestock(502n) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("restock-action-accept-502")).toBeInTheDocument();
    await expect(canvas.queryByTestId("restock-action-sign-502")).toBeNull();
  },
};

export const LostCanBeSignedFor: Story = {
  args: { request: storyRestock(504n) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("restock-action-sign-504")).toBeInTheDocument();
    await expect(canvas.queryByTestId("restock-action-accept-504")).toBeNull();
  },
};

// SET ARRIVED ONLY MARKS (tiba-marks-and-terima-is-final; an-arrival-is-set-arrived — the dialog and its button say Set
// Arrived): the dialog says stock waits for Terima, and its toast never says "received". THE COURIER'S CHARGE CAN BE NOTED
// IN IT (the-cod-can-be-noted-when-the-box-arrives) — the amount alone, its note optional
// (the-couriers-charge-note-is-optional), as at Terima — and KEPT (the-courier-charge-is-noted-at-tiba-and-final-at-terima):
// it sends it, the restock holds it, and no mark or toast says to enter it again at Terima. (Was
// SignForBoxNotesTheCourierCharge, which held the sign for a note.)
export const SetArrivedNotesTheChargeWithNoNote: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-sign-501"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    // The dialog's focus trap takes the focus to its first control a frame after it opens: a charge typed before then
    // keeps only its first digits ("1" for 15000 on a loaded PC) — typed once the dialog has the focus (#422, #442).
    await layerHasTheFocus(confirm);

    // The act's name (an-arrival-is-set-arrived): the row's button, the dialog's title and its confirm.
    await expect(canvas.getByTestId("restock-action-sign-501")).toHaveTextContent("Set Arrived");
    await expect(screen.getByRole("alertdialog")).toHaveTextContent("Set Arrived — Restock #501");
    await expect(confirm).toHaveTextContent("Set Arrived");
    await expect(screen.getByTestId("sign-becomes-status")).toHaveTextContent("Arrived");
    await expect(within(screen.getByTestId("sign-courier")).queryByTestId(/^not-implemented-/)).toBeNull();
    // ASKED FIRST (the-charge-is-asked-for-before-it-is-filled) — unticked, nothing to fill, and the sign goes ahead.
    await expect(screen.queryByTestId("sign-courier-charge")).toBeNull();
    await expect(confirm).toBeEnabled();

    // Ticked, the amount is required — the dialog waits for it; the note and the slip's photo are optional.
    await userEvent.click(screen.getByTestId("sign-courier-asked-yes"));
    await waitFor(() => expect(screen.getByTestId("sign-courier-photo")).toBeVisible(), { timeout: 5000 });
    await expect(confirm).toBeDisabled();

    await userEvent.type(screen.getByTestId("sign-courier-charge"), "15000", { delay: 20 });
    await waitFor(() => expect(confirm).toBeEnabled());
    await expect(screen.queryByTestId("sign-courier-note-error")).toBeNull();
    await userEvent.click(confirm);

    await toastSays("Restock marked as arrived");
    await expect(screen.queryByText(/enter it again at Accept/)).toBeNull();

    // KEPT on the restock — what both its pages show and Terima opens with; no slip was picked, so none.
    const stored = await storedRestockForStory(501n);
    await expect(stored.warehouseAdditionalCost).toBe(15000);
    await expect(stored.warehouseAdditionalCostNote).toBe("");
    await expect(stored.warehouseAdditionalCostFile).toBe("");
  },
};

// THE SLIP IS KEPT WITH THE CHARGE, as at Terima (the-courier-slip-has-an-optional-photo): picked, it goes up at once under
// this warehouse; the sign waits while it is on its way, then sends it with the charge, and the restock keeps it beside it.
export const SignForBoxKeepsTheSlip: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-sign-501"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    // The charge is typed once the dialog has the focus (its focus trap takes it a frame after it opens, #422, #442).
    await layerHasTheFocus(confirm);
    await userEvent.click(screen.getByTestId("sign-courier-asked-yes"));
    await userEvent.type(await screen.findByTestId("sign-courier-charge"), "15000", { delay: null });
    await userEvent.type(screen.getByTestId("sign-courier-note"), "COD handling fee", { delay: null });
    await waitFor(() => expect(confirm).toBeEnabled());

    // On its way: the photo shows, the sign waits.
    const release = holdUploads();
    await userEvent.upload(
      screen.getByTestId("sign-courier-photo-input"),
      new File([new Uint8Array([137, 80, 78, 71])], "nota.png", { type: "image/png" }),
    );
    await waitFor(() => expect(screen.getByTestId("sign-courier-photo-shown")).toHaveAttribute("data-state", "uploading"));
    await expect(confirm).toBeDisabled();

    // Landed: kept, and the sign is free.
    release();
    await waitFor(() => expect(screen.getByTestId("sign-courier-photo-shown")).toHaveAttribute("data-state", "kept"));
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);
    await toastSays("Restock marked as arrived");

    const stored = await storedRestockForStory(501n);
    await expect(stored.warehouseAdditionalCost).toBe(15000);
    await expect(stored.warehouseAdditionalCostFile).toMatch(/^stub-upload-/);
  },
};

// …and a sign with no charge says only that it is marked.
export const SignForBoxWithoutACharge: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-sign-501"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    await toastSays("Restock marked as arrived");
    await expect(screen.queryByText(/enter it again at Accept/)).toBeNull();
    await expect((await storedRestockForStory(501n)).warehouseAdditionalCost).toBe(0);
  },
};

// THE COD IS ASKED FIRST, AT THE TOP (owner, 2026-12-15: *"radionya taruh paling atas, pilihan Tanpa Ongkir COD dan Ada
// Ongkir COD, default tanpa"*, the-tandai-tiba-dialog-asks-the-cod-first). TANPA says what happens — the resi, copyable,
// becomes the Tiba badge — and that the selling team can still put a mistake right; ADA is the form alone, after who
// pays it.
export const TheCodIsAskedFirst: Story = {
  name: "Tandai Tiba — the COD asked first",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-sign-501"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await layerHasTheFocus(confirm);
    const dialog = within(screen.getByRole("alertdialog"));

    // The choice leads the dialog's body — nothing above it but the title (the-tandai-tiba-cod-choice-is-two-cards: two cards).
    const body = screen.getByTestId("sign-courier");
    const pills = dialog.getByTestId("sign-courier-asked");
    await expect(body.firstElementChild).toBe(pills);
    await expect(dialog.getByTestId("sign-courier-asked-none")).toHaveTextContent("No COD Charge");
    await expect(dialog.getByTestId("sign-courier-asked-yes")).toHaveTextContent("With COD Charge");
    await expect(dialog.getByTestId("sign-courier-asked-none").querySelector("input")).toBeChecked();

    // Tanpa: THE RESTOCK, TO BE CHECKED (the-tandai-tiba-dialog-shows-the-restock) — the team, the courier, the resi
    // (copyable), how many products and pieces; under the card, the status it will take.
    await waitFor(() => expect(dialog.getByTestId("sign-restock-team")).toHaveTextContent("Toko Melati"));
    // The courier and the resi, each its own row (*"bedakan kurir dan resinya"*).
    const courier = dialog.getByTestId("sign-restock-courier");
    const receipt = dialog.getByTestId("sign-restock-receipt");
    await waitFor(() => expect(courier).toHaveTextContent(/^JNE$/));
    await expect(within(receipt).getByTestId("sign-restock-receipt-value")).toHaveTextContent("JNE0123456789");
    await expect(receipt.getBoundingClientRect().top).toBeGreaterThanOrEqual(courier.getBoundingClientRect().bottom);
    await expect(dialog.getByTestId("sign-restock-products")).toHaveTextContent("3 products · 64 pcs");
    // DRAWN AS THE OWNER'S PICTURE (the-tandai-tiba-restock-info-is-drawn-as-the-picture): the card a grey ground with no
    // border, each value at the right in bold; under it the status after confirming, then the warning to check the stock.
    const card = dialog.getByTestId("sign-restock");
    await expect(getComputedStyle(card).borderTopWidth).toBe("0px");
    await expect(getComputedStyle(card).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    for (const fact of ["sign-restock-team", "sign-restock-products"]) {
      const value = dialog.getByTestId(fact);
      await expect(getComputedStyle(value).fontWeight).toBe("700");
      await expect(Math.round(value.getBoundingClientRect().right)).toBe(Math.round(card.getBoundingClientRect().right - 16));
    }
    await expect(within(dialog.getByTestId("sign-restock-team")).queryByRole("img")).toBeNull();
    const becomes = dialog.getByTestId("sign-becomes");
    await expect(card).not.toContainElement(becomes);
    await expect(becomes.getBoundingClientRect().top).toBeGreaterThanOrEqual(card.getBoundingClientRect().bottom);
    await expect(becomes).toHaveTextContent(/^Status after confirming\s*Arrived\s*The shipment will be marked as arrived\.$/);
    await expect(within(dialog.getByTestId("sign-becomes-status")).getByText("Arrived")).toBeVisible();
    const check = dialog.getByTestId("sign-check-first");
    await expect(check.getBoundingClientRect().top).toBeGreaterThanOrEqual(becomes.getBoundingClientRect().bottom);
    await expect(check).toHaveTextContent(
      /^Check the stock first\s*Make sure the stock count is right\. A mistake can still be corrected by the selling team after the status changes\.$/,
    );
    await expect(check.querySelector("svg")).not.toBeNull();
    await expect(dialog.queryByTestId("sign-courier-billed")).toBeNull();
    await expect(dialog.queryByTestId("sign-courier-charge")).toBeNull();

    // BOTH THE SAME HEIGHT (*"kalau bisa tingginya tanpa sama ada ongkir sama"*) — the dialog does not move at the pill.
    const box = () => screen.getByRole("alertdialog").getBoundingClientRect();
    const tanpa = box();

    // Ada: who pays it, BEFORE the form, and the form alone — the Tanpa words are gone.
    await userEvent.click(dialog.getByTestId("sign-courier-asked-yes"));
    const billed = await dialog.findByTestId("sign-courier-billed");
    await expect(billed).toHaveTextContent("The COD charge will be billed to the selling team.");
    const charge = dialog.getByTestId("sign-courier-charge");
    await expect(billed.compareDocumentPosition(charge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(dialog.queryByTestId("sign-becomes")).toBeNull();
    await expect(dialog.queryByTestId("sign-check-first")).toBeNull();
    await expect(dialog.getByTestId("sign-courier-note")).toBeVisible();
    await expect(box().height).toBe(tanpa.height);
    await expect(box().top).toBe(tanpa.top);

    // …and back: the same again, the card on screen.
    await userEvent.click(dialog.getByTestId("sign-courier-asked-none"));
    await waitFor(() => expect(dialog.getByTestId("sign-restock")).toBeVisible());
    await expect(box().height).toBe(tanpa.height);
  },
};

// THE COD CHOICE IS TWO CARDS (owner, 2026-12-16: *"untuk ongkir cod formnya buat seperti gambar 2"*, *"metode ongkir cuma di
// tandai tiba dan tidak perlu label metode ongkir"*, the-tandai-tiba-cod-choice-is-two-cards) — side by side, each its icon
// over its label, the picked one tinted with a ✓ at its top-right; no label over them. Ada's form after the mock
// (the-cod-form-is-drawn-after-the-mock): one field a row, full width, the figure at the left, the slip a box across it.
export const TheCodChoiceIsTwoCards: Story = {
  name: "Tandai Tiba — the COD choice, two cards",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-sign-501"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    const dialog = within(screen.getByRole("alertdialog"));

    const none = dialog.getByTestId("sign-courier-asked-none");
    const yes = dialog.getByTestId("sign-courier-asked-yes");
    // Side by side, the same height — and nothing over them but the title.
    await expect(screen.getByTestId("sign-courier").firstElementChild).toBe(dialog.getByTestId("sign-courier-asked"));
    await expect(none.getBoundingClientRect().top).toBe(yes.getBoundingClientRect().top);
    await expect(none.getBoundingClientRect().right).toBeLessThanOrEqual(yes.getBoundingClientRect().left);
    await expect(none.getBoundingClientRect().height).toBe(yes.getBoundingClientRect().height);
    // Each its icon over its label.
    for (const [card, label] of [
      [none, "No COD Charge"],
      [yes, "With COD Charge"],
    ] as const) {
      const icon = card.querySelector("svg")!;
      await expect(icon).not.toBeNull();
      await expect(icon.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        within(card).getByText(label).getBoundingClientRect().top,
      );
    }

    // Tanpa picked: tinted, its ✓ — Ada neither.
    await expect(dialog.getByTestId("sign-courier-asked-none-check")).toBeVisible();
    await expect(dialog.queryByTestId("sign-courier-asked-yes-check")).toBeNull();
    await expect(getComputedStyle(none).backgroundColor).not.toBe(getComputedStyle(yes).backgroundColor);

    // Ada: the ✓ moves.
    await userEvent.click(yes);
    await waitFor(() => expect(dialog.getByTestId("sign-courier-asked-yes-check")).toBeVisible());
    await expect(dialog.queryByTestId("sign-courier-asked-none-check")).toBeNull();

    // THE FORM AFTER THE MOCK — one field a row, each as wide as the form.
    const charge = dialog.getByTestId("sign-courier-charge");
    const note = dialog.getByTestId("sign-courier-note");
    const slip = dialog.getByTestId("sign-courier-photo");
    // The figure is NOT at the right (owner: *"jumlah di form tidak rata kanan"*).
    await expect(["start", "left"]).toContain(getComputedStyle(charge).textAlign);
    await expect(charge.getBoundingClientRect().bottom).toBeLessThanOrEqual(note.getBoundingClientRect().top);
    await expect(note.getBoundingClientRect().bottom).toBeLessThanOrEqual(slip.getBoundingClientRect().top);
    const formWidth = dialog.getByTestId("sign-courier-asked").getBoundingClientRect().width;
    for (const el of [charge, note, slip]) await expect(Math.round(el.getBoundingClientRect().width)).toBe(Math.round(formWidth));
    // The slip, a drop box across the form (an-upload-the-owner-names-is-a-drop-box).
    await expect(slip).toHaveTextContent(/^Upload slipUpload the photo of the courier's slip$/);
    await expect(slip.querySelector("svg")).not.toBeNull();
  },
};

// NO RESI — the Resi row says so; the shipment will still be marked Tiba.
export const NoResiSaysThisShipment: Story = {
  name: "Tandai Tiba — no resi, this shipment",
  args: { request: { ...storyRestock(501n), receipt: "" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-sign-501"));
    const becomes = await screen.findByTestId("sign-becomes");
    await expect(becomes).toHaveTextContent(/The shipment will be marked as arrived\.$/);
    await expect(screen.queryByTestId("sign-restock-receipt-value")).toBeNull();
    await expect(screen.getByTestId("sign-restock-receipt")).toHaveTextContent(/^No tracking number$/);
  },
};

// A LOST BOX THAT TURNED UP (a-late-lost-box-is-signed-for-as-arrived) — Tanpa says so first, then the same lines.
export const ALostBoxSaysSo: Story = {
  name: "Tandai Tiba — a lost box says so",
  args: { request: storyRestock(504n) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-sign-504"));
    const none = await screen.findByTestId("sign-courier-none");
    await expect(none).toHaveTextContent("This restock was marked lost, and the box has turned up after all.");
    await expect(within(none).getByTestId("sign-becomes-status")).toHaveTextContent("Arrived");
  },
};
