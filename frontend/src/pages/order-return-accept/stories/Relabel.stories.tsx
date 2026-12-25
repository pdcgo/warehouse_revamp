import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { returnAcceptScenario } from "../../../../.storybook/sessionScenario";
import { clearSettings } from "../../../features/labels/settings";
import { userEvent } from "../../../lib/userEventStory";
import {
  ACCEPT_META,
  broken,
  confirmAccept,
  dismissConfirm,
  KAOS,
  KAOS_LINE,
  lineOf,
  openConfirm,
  ORDER,
  placeAll,
  PUTIH,
  PUTIH_LINE,
} from "./kit";

// ACCEPT RETURN — a borrowed line (a-returned-borrowed-unit-is-relabelled-at-the-accept): the own code to print on the
// line, and the labels printed once accepted, one per good unit.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Accept/Relabel",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A BORROWED LINE SHOWS THE CODE TO PRINT (a-returned-borrowed-unit-is-relabelled-at-the-accept): the Kaos is Toko
 * Kenanga's product, coming back as Melati's own MLT-KAOS-01 — printed while the units are in hand, one label per GOOD
 * unit (a broken one is thrown away, a missing one is not here). The racks it was taken from are the lender's, so none is
 * offered (a-returned-line-offers-its-old-racks).
 */
export const ABorrowedLineShowsTheCodeToPrint: Story = {
  name: "Code to print",
  beforeEach: kaosIsBorrowed,
  play: async ({ canvasElement }) => {
    const kaos = await lineOf(canvasElement, KAOS);
    const relabel = kaos.getByTestId(`accept-relabel-${KAOS}`);
    await expect(relabel).toHaveTextContent("Relabel");
    await expect(relabel).toHaveTextContent("MLT-KAOS-01");
    await expect(relabel).toHaveTextContent("Kaos Polos Hitam — M (Melati)");
    await expect(kaos.getByTestId(`accept-relabel-${KAOS}-count`)).toHaveTextContent("Print 2 labels and stick each over KPH-M");
    await expect(kaos.queryByTestId(`accept-origins-${KAOS}`)).toBeNull();
    // An own line has none.
    await expect((await lineOf(canvasElement, PUTIH)).queryByTestId(`accept-relabel-${PUTIH}`)).toBeNull();
    // The summary on top counts the labels — one per good unit of a borrowed line.
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("return-accept-stat-labels-value")).toHaveTextContent("2 pcs");

    await broken(canvasElement, KAOS, "1");
    await waitFor(() =>
      expect(kaos.getByTestId(`accept-relabel-${KAOS}-count`)).toHaveTextContent("Print 1 label and stick it over KPH-M"),
    );

    // The confirm counts the labels too — one per good unit of a borrowed line.
    await placeAll(canvasElement);
    const confirm = await openConfirm(canvasElement);
    await expect(confirm.getByTestId("return-accept-confirm-labels")).toHaveTextContent("1 pcs");
    await dismissConfirm();
  },
};

/** The Kaos borrowed from Toko Kenanga, coming back as Melati's own MLT-KAOS-01 — the label the accept answers. */
function kaosIsBorrowed() {
  returnAcceptScenario.labels = [
    {
      orderItemId: KAOS_LINE,
      borrowedProductId: KAOS,
      borrowedProductCode: "KPH-M",
      ownProductId: 74n,
      ownProductCode: "MLT-KAOS-01",
      ownProductName: "Kaos Polos Hitam — M (Melati)",
      quantity: 2,
    },
  ];
}

/** The print step's setup: the borrowed Kaos, the device's label paper at its defaults, and the browser's print spied. */
function printStepSetup() {
  kaosIsBorrowed();
  clearSettings();
  const print = spyOn(window, "print").mockImplementation(() => undefined);

  return () => {
    print.mockRestore();
    clearSettings();
  };
}

/** Every line on a rack (one Kaos broken, so 1 of its 2 comes back good), then Accept. */
async function acceptWithOneKaosBroken(canvasElement: HTMLElement) {
  await broken(canvasElement, KAOS, "1");
  await placeAll(canvasElement);
  await confirmAccept(canvasElement);
}

/**
 * THE ACCEPT PRINTS THE BORROWED LABELS (a-returned-borrowed-unit-is-relabelled-at-the-accept; acceptance *accept return →
 * can print barcode of mapped own product*). Accepted, the answer names each borrowed line's own product and its GOOD
 * units — so the page stays, the units still in hand: one MLT-KAOS-01 label per good unit (2 ordered, 1 broken → 1),
 * Print sends them to the browser's print on the device's label paper, and Done goes back. A whole-own return still goes
 * straight back (AWholeParcelGoesOnTheShelf).
 */
export const TheAcceptPrintsTheBorrowedLabels: Story = {
  name: "Prints the labels",
  beforeEach: printStepSetup,
  play: async ({ canvasElement }) => {
    await acceptWithOneKaosBroken(canvasElement);

    const canvas = within(canvasElement);
    const step = await canvas.findByTestId("return-accept-relabels", {}, { timeout: 4000 });
    // Accepted — and still here: nothing went back while there are labels to print.
    await expect(returnAcceptScenario.accepted).toContain(ORDER.id);
    await expect(canvas.queryByTestId("at-return-page")).toBeNull();
    await expect(canvas.getByTestId("return-accept-relabels-accepted")).toHaveTextContent("Return #101 is accepted");

    // The mapped own product, one label per good unit, over the lender's code.
    await expect(within(step).getByTestId(`return-accept-relabels-code-${KAOS_LINE}`)).toHaveTextContent("MLT-KAOS-01");
    await expect(within(step).getByTestId(`return-accept-relabels-count-${KAOS_LINE}`)).toHaveTextContent(
      "Print 1 label and stick it over KPH-M",
    );
    await expect(canvas.getByTestId("return-accept-relabels-total")).toHaveTextContent("1 label to print");
    await expect(canvas.getByTestId("return-accept-relabels-total")).toHaveTextContent("35 × 15 mm");
    // An own line prints nothing.
    await expect(canvas.queryByTestId(`return-accept-relabels-line-${PUTIH_LINE}`)).toBeNull();

    // WHAT PRINTS — the own code in the QR and on the SKU line, once per good unit; nothing of the lender's.
    const root = screen.getByTestId("return-accept-relabels-root");
    await expect(root.querySelectorAll(".print-label")).toHaveLength(1);
    await expect(within(root).getAllByTestId("label-sku").map((el) => el.textContent)).toEqual(["MLT-KAOS-01"]);
    await expect(root).not.toHaveTextContent("KPH-M");

    await userEvent.click(canvas.getByTestId("return-accept-relabel-print"));
    await expect(window.print).toHaveBeenCalledTimes(1);

    // Done — back where the page was opened from.
    await userEvent.click(canvas.getByTestId("return-accept-relabels-done"));
    await waitFor(() => expect(canvas.getByTestId("at-return-page")).toBeInTheDocument());
  },
};

/** …ON A PHONE — Print the big button at the foot, Done beside it; two whole Kaos print two labels. */
export const TheAcceptPrintsTheBorrowedLabelsOnAPhone: Story = {
  name: "Phone · Prints the labels",
  globals: { viewport: { value: "mobile2" } },
  beforeEach: printStepSetup,
  play: async ({ canvasElement }) => {
    await placeAll(canvasElement);
    await confirmAccept(canvasElement);

    const canvas = within(canvasElement);
    await canvas.findByTestId("return-accept-relabels", {}, { timeout: 4000 });
    await expect(canvas.getByTestId("return-accept-relabels-total")).toHaveTextContent("2 labels to print");
    await expect(screen.getByTestId("return-accept-relabels-root").querySelectorAll(".print-label")).toHaveLength(2);

    const print = canvas.getByTestId("return-accept-relabel-print");
    await expect(print).toHaveAccessibleName("Print Labels");
    await expect(within(canvas.getByTestId("return-accept-relabels-foot")).getByTestId("return-accept-relabel-print")).toBe(print);
    await userEvent.click(print);
    await expect(window.print).toHaveBeenCalledTimes(1);
  },
};
