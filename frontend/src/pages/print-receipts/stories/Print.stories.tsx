import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { orders } from "../../../../.storybook/fixtures";
import { asAdminTeam, orderLabelScenario, statusChangeScenario } from "../../../../.storybook/sessionScenario";
import { asTeam } from "../../../../.storybook/pageStory";
import { nextFrame } from "../../../components/chrome/rowMenuStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { PRINTED_KEY } from "../printedStore";
import { AtNothingPrintable, AtReprint, PRINT_META, confirmDialog, drawn, page, printOnly } from "./kit";

// THE PRINT PAGE — Print, at the foot of the settings: the browser's print of the ticked labels, one paper a page at its
// true size (the-labels-print-through-the-browser); OrderLabels records the print first. What happened is a TOAST — no
// alert over the page (the-print-is-answered-in-toasts). With Konfirmasi setelah dicetak on and a To confirm order among
// what prints, KONFIRMASI PESANAN asks BEFORE anything prints — Batal, Hanya Cetak, Ubah Status — and Ubah Status moves
// them to Packing with the print, the one step it moves (the-confirm-is-asked-before-printing; acceptance
// inventory/order.md:133–142). What the stories share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Print Labels/Print",
  ...PRINT_META,
} satisfies Meta<typeof PRINT_META.component>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The papers the last Print sent to the browser's dialog, by their test ids. */
const sent = () =>
  [...document.querySelectorAll<HTMLElement>("[data-testid^='print-receipts-print-paper-'][data-paper]")].map((el) =>
    el.dataset.testid!.replace("print-receipts-print-paper-", ""),
  );

// ASKED, THEN PRINTED AND CONFIRMED — Print first ASKS, and nothing has printed or moved yet (owner: *"Pindahkan ke
// Dikonfirmasi muncul sebelum melakukan print, jangan bebarengan, print baru dijalankan saat dikonfirmasi"*): Konfirmasi
// Pesanan, its sentence with the two statuses as their badges, the two To confirm among what prints (110, 101) as a LIST —
// each its resi and Order ID, copyable, and its courier, never their #id — and Batal, Hanya Cetak, Ubah Status. 103 is in Packing already — a reprint, never asked about.
// UBAH STATUS: ONE OrderLabels for the three ticked labels, recording the print, and those three go to the browser's print,
// each on its own 100 × 150 mm paper, and are remembered on the device. A toast says so and names 102, left out for want
// of a label (acceptance: *message names order without label*); ONE OrderStatusChange moves 110 and 101, and a toast says so.
export const PrintThenConfirm: Story = {
  name: "Asked, then printed and confirmed",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await userEvent.click(canvas.getByTestId("print-receipts-print"));

    // Asked first — nothing printed, nothing recorded, nothing moved.
    const dialog = await confirmDialog();
    await expect(window.print).not.toHaveBeenCalled();
    await expect(orderLabelScenario.printed).toBeUndefined();
    await expect(statusChangeScenario.calls).toHaveLength(0);
    const asked = screen.getByRole("alertdialog");
    await expect(asked).toHaveTextContent("Confirm Orders");
    const message = within(dialog).getByTestId("print-receipts-confirm-message");
    await expect(message).toHaveTextContent("2 orders at To confirm will be changed to Packing together with the print.");
    // The statuses it names are their badges (owner: *"status <> di text atas pakai badge"*).
    await expect(message.querySelector("[data-status-badge='from']")).toHaveTextContent("To confirm");
    await expect(message.querySelector("[data-status-badge='to']")).toHaveTextContent("Packing");
    await expect(within(dialog).getByTestId("print-receipts-confirm-only").querySelector("[data-status-badge='from']")).toHaveTextContent(
      "To confirm",
    );
    // The orders a LIST — the resi and the Order ID, each copyable, and the courier (owner: *"buat pill awbnya jadi list saja,
    // ada awb dan order id bisa copyable, dan kurir"*).
    const list = within(dialog).getByTestId("print-receipts-confirm-orders");
    await expect(list).toHaveTextContent(/AWBs*Order IDs*Courier/);
    for (const id of [110n, 101n]) {
      const fixture = orders.find((o) => o.id === id)!;
      const row = within(dialog).getByTestId(`print-receipts-confirm-order-${id}`);
      await expect(within(row).getByTestId(`print-receipts-confirm-awb-${id}`)).toHaveTextContent(fixture.receiptCode);
      await expect(within(row).getByRole("button", { name: new RegExp(fixture.receiptCode) })).toBeInTheDocument();
      await expect(within(row).getByTestId(`print-receipts-confirm-ref-${id}`)).toHaveTextContent(fixture.orderExternalRefId!);
    }
    await expect(within(dialog).getByTestId("print-receipts-confirm-courier-110")).toHaveTextContent("J&T");
    await expect(list).not.toHaveTextContent("#");
    // Never squat with few orders (owner: *"sedikit lebih tinggi kalau itemnya dikit"*): two orders, at least 10rem.
    await expect(list.getBoundingClientRect().height).toBeGreaterThanOrEqual(160);
    // Room above and below it (owner: *"kasih gap atas bawah"*).
    await expect(parseFloat(getComputedStyle(list).marginTop)).toBeGreaterThanOrEqual(8);
    await expect(parseFloat(getComputedStyle(list).marginBottom)).toBeGreaterThanOrEqual(8);
    // Batal, Hanya Cetak, Ubah Status — in that order (owner: *"actionnya -> batal, hanya cetak, ubah status"*).
    const actions = ["confirm-dismiss", "print-receipts-print-only", "confirm-action"].map((id) => within(asked).getByTestId(id));
    await expect(actions.map((b) => b.textContent)).toEqual(["Cancel", "Print Only", "Change Status"]);
    for (let i = 1; i < actions.length; i++) {
      await expect(actions[i]!.getBoundingClientRect().left).toBeGreaterThan(actions[i - 1]!.getBoundingClientRect().left);
    }

    await userEvent.click(screen.getByTestId("confirm-action"));
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
    await expect(orderLabelScenario.printed).toEqual({ teamId: 11n, orderIds: [110n, 103n, 101n] });
    await expect(sent()).toEqual(["110-1", "103-1", "101-1"]);
    for (const id of ["110-1", "103-1", "101-1"]) {
      await expect(document.querySelector(`[data-testid="print-receipts-print-paper-${id}"]`)).toHaveAttribute("data-paper", "100x150");
    }
    // Remembered on the device.
    await expect(Object.keys(JSON.parse(window.localStorage.getItem(PRINTED_KEY)!)["11"]).sort()).toEqual(["101", "103", "110"]);

    // The toast — no alert over the page.
    await toastSays("3 labels sent to the printer");
    await toastSays("Not printed: #102 no label");
    await expect(canvas.queryByTestId("print-receipts-result")).toBeNull();

    // Moved with the print — the two it asked about, in one call.
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual({ teamId: 11n, orderIds: [110n, 101n], to: OrderStatus.PROCESSED });
    await toastSays("2 orders moved to Packing");

    // Again — nothing is waiting to be confirmed any more: no question, the labels print at once. The first question has
    // left by then (zag's presence, in a frame after the answer — its frame first while it is up, then the clock): read
    // before the second print, else a question still leaving reads as a new one (#441, held close).
    if (dialog.isConnected) await nextFrame();
    await waitFor(() => expect(screen.queryByTestId("print-receipts-confirm-dialog")).toBeNull());
    await userEvent.click(canvas.getByTestId("print-receipts-print"));
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(2));
    await expect(screen.queryByTestId("print-receipts-confirm-dialog")).toBeNull();
    await expect(statusChangeScenario.calls).toHaveLength(1);
  },
};

// BATAL, NOTHING PRINTS — the question's Cancel is the print's: no label is sent, none recorded, none remembered, and
// every order keeps its step.
export const CancelledNothingPrints: Story = {
  name: "Cancelled, nothing prints",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await userEvent.click(canvas.getByTestId("print-receipts-print"));
    await confirmDialog();
    await userEvent.click(screen.getByTestId("confirm-dismiss"));

    await waitFor(() => expect(screen.queryByTestId("print-receipts-confirm-dialog")).toBeNull());
    await expect(window.print).not.toHaveBeenCalled();
    await expect(orderLabelScenario.printed).toBeUndefined();
    await expect(window.localStorage.getItem(PRINTED_KEY)).toBeNull();
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await expect(canvas.getByTestId("print-receipts-print")).toBeEnabled();
  },
};

// HANYA CETAK, NOTHING MOVES — the labels print as Ubah Status prints them, and every order keeps its step.
export const PrintOnlyNothingMoves: Story = {
  name: "Print only, nothing moves",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await printOnly(canvas);

    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
    await expect(orderLabelScenario.printed).toEqual({ teamId: 11n, orderIds: [110n, 103n, 101n] });
    await toastSays("3 labels sent to the printer");
    await waitFor(() => expect(screen.queryByTestId("print-receipts-confirm-dialog")).toBeNull());
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await expect(screen.queryByText(/moved to Packing/)).toBeNull();
  },
};

/** CONFIRM AFTER PRINTING OFF (acceptance order.md:139–140) — the labels print, no dialog, every order keeps its step. */
export const ConfirmAfterPrintingOff: Story = {
  name: "Confirm after printing off",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await userEvent.click(within(canvas.getByTestId("print-receipts-status-change")).getByText("Confirm after printing"));
    await waitFor(() =>
      expect(canvas.getByTestId("print-receipts-status-change-hint")).toHaveTextContent(
        "The labels print and every order keeps its step.",
      ),
    );
    await expect(canvas.queryByTestId("print-receipts-the-one-move")).toBeNull();
    // (On, the move's line stands flush with the switch — Default checks it.)

    await userEvent.click(canvas.getByTestId("print-receipts-print"));
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
    await toastSays("3 labels sent to the printer");
    await expect(screen.queryByTestId("print-receipts-confirm-dialog")).toBeNull();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** A REPRINT (acceptance order.md:141–142) — one Packing order: its label prints, no dialog, its step does not move. */
export const AReprintKeepsItsStep: Story = {
  name: "A reprint keeps its step",
  render: () => <AtReprint />,
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, [103n]);
    await drawn(canvasElement, [103n]);

    await expect(canvas.getByTestId("print-receipts-summary-total")).toHaveTextContent("1");
    await expect(canvas.getByTestId("print-receipts-print")).toHaveTextContent("Print 1 Label");
    await userEvent.click(canvas.getByTestId("print-receipts-print"));

    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
    await expect(sent()).toEqual(["103-1"]);
    await toastSays("1 label sent to the printer");
    await expect(screen.queryByTestId("print-receipts-confirm-dialog")).toBeNull();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * NOTHING VALID, NOTHING TO PRINT — 110's file is not a PDF or a picture and 102 has no label: both invalid, neither can be
 * ticked, so Print is off; nothing is sent to OrderLabels, nothing recorded, the browser's print never opened.
 */
export const NothingValidNothingToPrint: Story = {
  name: "Nothing valid",
  render: () => <AtNothingPrintable />,
  beforeEach: () => {
    orderLabelScenario.files["doc-110"] = "data:application/octet-stream;base64,AAAAAAAAAAAA";
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, [110n, 102n]);
    await waitFor(() => expect(canvas.getByTestId("print-receipts-unreadable-110")).toBeInTheDocument(), { timeout: 8000 });

    await expect(canvas.getByTestId("print-receipts-print")).toBeDisabled();
    await expect(canvas.getByTestId("print-receipts-summary-invalid")).toHaveTextContent("2");
    await expect(window.print).not.toHaveBeenCalled();
    await expect(orderLabelScenario.printed).toBeUndefined();
    await expect(sent()).toEqual([]);
  },
};

/**
 * CTRL+P IS THIS PAGE'S PRINT (ctrl-p-prints-the-labels, as Cetak Label's) — the same act as Print, never the page as it
 * looks: asked first, as Print is.
 */
export const CtrlPPrints: Story = {
  name: "Ctrl+P prints",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);
    await expect(canvas.getByTestId("print-receipts-print")).toHaveAttribute("title", "Print (Ctrl+P)");

    await userEvent.keyboard("{Control>}p{/Control}");
    await confirmDialog();
    await expect(window.print).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId("print-receipts-print-only"));
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
    await expect(orderLabelScenario.printed).toEqual({ teamId: 11n, orderIds: [110n, 103n, 101n] });
  },
};

/** THE WARNING PRINTS AS IT WAS SHOWN — on, every paper sent to the printer carries the box at its foot, drawn by the page. */
export const TheWarningPrints: Story = {
  name: "The warning prints",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await userEvent.click(within(canvas.getByTestId("print-receipts-unboxing")).getByText("Unboxing warning"));
    await printOnly(canvas);
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));

    for (const id of ["110-1", "103-1", "101-1"]) {
      const paper = document.querySelector<HTMLElement>(`[data-testid="print-receipts-print-paper-${id}"]`)!;
      await expect(within(paper).getByTestId("resi-warning")).toHaveTextContent("WARNING !!!");
    }
    await expect(orderLabelScenario.unboxing).toBeFalsy();
  },
};

/**
 * A MONITORING TEAM PRINTS ONLY (the-admin-team-monitors-read-only) — printing is a read, so Print works; Confirm after
 * printing is off and locked, and says why; no dialog, nothing moves.
 */
export const AMonitorPrintsOnly: Story = {
  name: "A monitor prints only",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(11n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    const statusChange = within(canvas.getByTestId("print-receipts-status-change")).getByRole("checkbox", { hidden: true });
    await expect(statusChange).not.toBeChecked();
    await expect(statusChange).toBeDisabled();
    await expect(canvas.getByTestId("print-receipts-status-change-hint")).toHaveTextContent(
      "A monitoring team prints only — no order moves.",
    );

    await userEvent.click(canvas.getByTestId("print-receipts-print"));
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
    await expect(screen.queryByTestId("print-receipts-confirm-dialog")).toBeNull();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};
