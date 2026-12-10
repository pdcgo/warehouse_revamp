import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { asTeam, markerWithSearch, routedPage } from "../../../../.storybook/pageStory";
import { REPRINT, reprintLabelScenario, withReprintedOrders } from "../../../../.storybook/reprintLabelScenario";
import { PHONE_VIEWPORTS, fitsTheScreen } from "../../../features/warehouseTransfer/storyPhone";
import { PrintReceiptsPage } from "../index";
import { toaster } from "../../../components/feedback/Toaster";
import { clearSettings, confirmDialog, drawn, on110AsJnt, printedHere, withLabelFiles } from "./kit";

// CETAK ULANG LABEL on the PRINT PAGE (a-changed-label-asks-the-warehouse-to-reprint, accepted as drawn in
// the-reprint-label-prototype-is-accepted; the page is #79's) — live: the server's `OrderPrint.reprint_label`. The orders
// a reprint is made on come here — from the list's Cetak Resi, a row's ⋯ Print Label, or the pick page's line — so the
// page says which of them it is printing AGAIN: the badge's icon on its AWB row, its resi highlighted yellow, and the
// summary's Cetak ulang, its number yellow. Print
// RECORDS the print (OrderLabels `record_print`) for every order the PDF includes, so the badge clears everywhere;
// nothing else about the page changes (a reprint keeps its step).
//
// The orders, Gudang Pusat (11)'s: 110 (To confirm, printed, never changed), 103 (Dikemas — printed, then its resi
// and label replaced), 105 (Selesai dikemas — printed, then its label replaced), 101 (To confirm — its resi replaced, never
// printed: nothing).
//
//   | story               | what it pins                                                                        |
//   | ------------------- | ----------------------------------------------------------------------------------- |
//   | Default               | 103 and 105: an icon and a yellow resi on their rows, no badge; Cetak ulang 2      |
//   | PrintClearsTheMarks   | one Print — recorded for all four, the marks gone, the two To confirm moved, asked |
//   | AChangedLabelIsTicked | printed here an hour ago, its label changed since: ticked as the page opens        |
//   | TheReprintTick        | *Cetak ulang (2)* over Tidak valid ticks and unticks the two at once                |
//   | Phone                 | the mark on each nav row, the page fits 390 px                                     |

const IDS = [REPRINT.printedUnchanged, REPRINT.confirmed, REPRINT.packed, REPRINT.neverPrinted];

const Routed = routedPage(
  [
    { path: "/outbound/warehouse-orders/print", element: <PrintReceiptsPage /> },
    markerWithSearch("/outbound/warehouse-orders", "at-warehouse-orders"),
  ],
  `/outbound/warehouse-orders/print?ids=${IDS.join(",")}`,
);

const PHONE = { viewport: { value: "phone390" } };

const meta = {
  title: "Pages/Warehouse/Outbound/Orders/Print Labels/ReprintLabel",
  component: PrintReceiptsPage,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    asTeam(11n)();
    clearSettings();
    toaster.remove();
    const restoreEdits = withReprintedOrders();
    const restoreCourier = on110AsJnt();
    withLabelFiles();
    const print = spyOn(window, "print").mockImplementation(() => {});

    return () => {
      print.mockRestore();
      restoreCourier();
      restoreEdits();
      clearSettings();
    };
  },
  render: () => <Routed />,
} satisfies Meta<typeof PrintReceiptsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function page(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("print-receipts-orders", {}, { timeout: 4000 });
  for (const id of IDS) {
    await waitFor(() => expect(canvas.getByTestId(`print-receipts-label-${id}`)).toBeInTheDocument());
  }
  return canvas;
}

const marked = (canvasElement: HTMLElement) =>
  Array.from(canvasElement.querySelectorAll("[data-testid^='print-receipts-reprint-']"))
    .map((el) => el.getAttribute("data-testid")!.replace("print-receipts-reprint-", ""))
    .sort();

// THE ORDERS PRINTED AGAIN ARE SAID SO — on their nav rows, as an ICON, no badge under the row, and their resi
// highlighted yellow (owner: *"yang cetak ulang resi tidak perlu badge di bawah, kasih icon saja dan kasih highlight kuning
// di awbnya"*); the summary counts them in yellow (*"di summary atas setelah atau sebelum tidak valid kasih cetak ulang yang
// angkanya kuning"*).
export const Default: Story = {
  name: "The reprints are marked",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);

    await waitFor(() => expect(marked(canvasElement)).toEqual([REPRINT.confirmed, REPRINT.packed].map(String).sort()));
    await expect(canvas.getByTestId(`print-receipts-label-${REPRINT.confirmed}`)).toHaveAccessibleName("Label");

    const resi = (id: bigint) => canvas.getByTestId(`print-receipts-nav-awb-${id}`);
    for (const id of [REPRINT.confirmed, REPRINT.packed]) {
      const icon = canvas.getByTestId(`print-receipts-reprint-${id}`);
      // An icon — its words are its name, not text on the row.
      await expect(icon).toHaveAccessibleName("Reprint label");
      await expect(icon).toHaveTextContent("");
      await expect(icon.querySelector("svg")).not.toBeNull();
      // On the status's line, not a line of its own under the row.
      const step = canvas.getByTestId(`print-receipts-step-${id}`).getBoundingClientRect();
      const box = icon.getBoundingClientRect();
      await expect(Math.abs(box.top + box.height / 2 - (step.top + step.height / 2))).toBeLessThan(4);
      await expect(resi(id)).toHaveAttribute("data-reprint", "true");
      await expect(getComputedStyle(resi(id)).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    }
    // The ones that do not print again: no icon, no highlight.
    for (const id of [REPRINT.printedUnchanged, REPRINT.neverPrinted]) {
      await expect(resi(id)).not.toHaveAttribute("data-reprint");
      await expect(getComputedStyle(resi(id)).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    }
    await expect(canvasElement).not.toHaveTextContent("Reprint label");

    // Cetak ulang in the summary, before Tidak valid, its number yellow.
    await expect(canvas.getByTestId("print-receipts-summary-reprint")).toHaveTextContent("2");
    await expect(canvas.getByTestId("print-receipts-summary-reprint-card")).toHaveTextContent("Reprint");
    const cards = ["printed", "reprint", "invalid"].map((g) => canvas.getByTestId(`print-receipts-summary-${g}-card`).getBoundingClientRect());
    await expect(cards[1]!.left).toBeGreaterThan(cards[0]!.left);
    await expect(cards[2]!.left).toBeGreaterThan(cards[1]!.left);
    await expect(getComputedStyle(canvas.getByTestId("print-receipts-summary-reprint")).color).not.toBe(
      getComputedStyle(canvas.getByTestId("print-receipts-summary-total")).color,
    );
  },
};

// ONE PRINT — asked first, as two To confirm print with it (the-confirm-is-asked-before-printing); Ubah Status sends the
// new labels to the printer and the marks are gone; the reprints keep their step, the two To confirm move.
export const PrintClearsTheMarks: Story = {
  name: "Print clears the marks",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await waitFor(() => expect(marked(canvasElement)).toHaveLength(2));
    await drawn(canvasElement, IDS);

    await userEvent.click(canvas.getByTestId("print-receipts-print"));
    await confirmDialog();
    await userEvent.click(screen.getByTestId("confirm-action"));
    await expect(await screen.findByText("4 labels sent to the printer")).toBeInTheDocument();
    await waitFor(() => expect(marked(canvasElement)).toEqual([]));
    await expect(canvas.getByTestId("print-receipts-summary-reprint")).toHaveTextContent("0");
    await expect(canvas.getByTestId(`print-receipts-printed-${REPRINT.packed}`)).toBeInTheDocument();
    await expect(await screen.findByText("2 orders moved to Packing")).toBeInTheDocument();
    // ONE record, for every order that printed — the reprints and the first prints alike.
    await expect(reprintLabelScenario.recorded.map((ids) => ids.map(String).sort())).toEqual([IDS.map(String).sort()]);
  },
};

// A CHANGED LABEL IS TICKED, PRINTED OR NOT — this device printed 110 and 103 an hour ago; 110's label is as it was, so it
// opens unticked (a-printed-label-is-remembered-for-a-day), but 103's changed since (Cetak ulang label), so it opens
// ticked: a label that changed must print again.
export const AChangedLabelIsTicked: Story = {
  name: "A changed label is ticked",
  beforeEach: () => {
    printedHere({ [String(REPRINT.printedUnchanged)]: 1, [String(REPRINT.confirmed)]: 1 });
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    const tick = (id: bigint) => within(canvas.getByTestId(`print-receipts-check-${id}`)).getByRole("checkbox", { hidden: true });

    await waitFor(() => expect(marked(canvasElement)).toHaveLength(2));
    await expect(canvas.getByTestId(`print-receipts-printed-${REPRINT.printedUnchanged}`)).toBeInTheDocument();
    await expect(tick(REPRINT.printedUnchanged)).not.toBeChecked();
    // Its label changed since: not printed yet, so no green check.
    await expect(canvas.queryByTestId(`print-receipts-printed-${REPRINT.confirmed}`)).toBeNull();
    await expect(tick(REPRINT.confirmed)).toBeChecked();
  },
};

// THE CETAK ULANG TICK (owner: *"di atas checkbox tidak valid ada checkbox cetak ulang"*) — over Tidak valid, counting the
// two whose label changed after its print; ticked as the page opens (they are not printed yet); unticked, both go and
// nothing else does; ticked, both come back.
export const TheReprintTick: Story = {
  name: "The Cetak ulang tick",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    const tick = (id: bigint) => within(canvas.getByTestId(`print-receipts-check-${id}`)).getByRole("checkbox", { hidden: true });
    const reprint = canvas.getByTestId("print-receipts-check-reprint");
    const box = within(reprint).getByRole("checkbox", { hidden: true });

    await waitFor(() => expect(reprint).toHaveTextContent("Reprint (2)"));
    await expect(reprint.getBoundingClientRect().top).toBeLessThan(canvas.getByTestId("print-receipts-check-invalid").getBoundingClientRect().top);
    await expect(reprint.getBoundingClientRect().top).toBeGreaterThan(canvas.getByTestId("print-receipts-check-printed").getBoundingClientRect().top);
    await expect(box).toBeChecked();

    await userEvent.click(reprint);
    for (const id of [REPRINT.confirmed, REPRINT.packed]) await waitFor(() => expect(tick(id)).not.toBeChecked());
    await expect(tick(REPRINT.neverPrinted)).toBeChecked();

    await userEvent.click(reprint);
    for (const id of [REPRINT.confirmed, REPRINT.packed]) await waitFor(() => expect(tick(id)).toBeChecked());
  },
};

// ON A PHONE the mark sits on each order's nav row, and the page fits the screen.
export const Phone: Story = {
  name: "Phone 390",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await expect(window.innerWidth).toBe(390);

    const block = canvas.getByTestId(`print-receipts-nav-${REPRINT.confirmed}`);
    await waitFor(() => expect(within(block).getByTestId(`print-receipts-reprint-${REPRINT.confirmed}`)).toBeVisible());
    await fitsTheScreen(canvasElement);
  },
};
