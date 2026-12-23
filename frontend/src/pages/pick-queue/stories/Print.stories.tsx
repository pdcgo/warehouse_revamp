import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";
import { labelPhoto } from "../../../../.storybook/labelFiles";
import { orderLabelScenario, orderPrintScenario, statusChangeScenario } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, NEW_HERE, openMenuOf, rowOf, tick, WAREHOUSE } from "./kit";

// THE WAREHOUSE'S ORDER LIST — the two ways into the print page — the bar's Cetak Resi and a row's Print Label.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Print",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The ticked rows' ids in the order the screen lists them — the order the labels are printed in. */
function listedOrder(canvasElement: HTMLElement, ids: bigint[]): bigint[] {
  const wanted = new Set(ids.map(String));
  const listed = [...canvasElement.querySelectorAll("[data-testid^='pick-queue-select-']")]
    .map((el) => el.getAttribute("data-testid")!.replace("pick-queue-select-", ""))
    .filter((id) => wanted.has(id));

  return [...new Set(listed)].map((id) => BigInt(id));
}

/** The orders the print page shows, in its order — each label under its AWB marker. */
function printedRows(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll("[data-testid^='print-receipts-row-']")].map(
    (el) => el.getAttribute("data-testid")!.replace(/^print-receipts-row-/, ""),
  );
}

/**
 * CETAK RESI OPENS THE PRINT PAGE (the-print-page-and-the-courier-count-prototype-is-accepted): the ticked rows land on
 * the print page in the list's order, read there in ONE OrderPrintByIds for all of them; the click prints nothing and
 * moves nothing — the page's Print does. Back returns to the list. The page itself: Pages/Warehouse Order/Print Labels.
 */
export const CetakResiOpensThePrintPage: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [a, b, c] = [NEW_HERE[0]!, NEW_HERE[1]!, NEW_HERE[2]!];
    const open = spyOn(window, "open").mockReturnValue(null);

    for (const order of [a, b, c]) await tick(canvasElement, order.id);
    await waitFor(() => expect(canvas.getByTestId("pick-queue-bulk-count")).toHaveTextContent("3 selected"));
    const sent = listedOrder(canvasElement, [a.id, b.id, c.id]);

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-print"));

    await waitFor(() => expect(canvas.getByTestId("print-receipts-heading")).toHaveTextContent("Print Labels"), {
      timeout: 4000,
    });
    await waitFor(() => expect(printedRows(canvasElement)).toEqual(sent.map(String)));
    await expect(orderPrintScenario.calls.at(-1)).toEqual({ teamId: WAREHOUSE.id, orderIds: sent });
    await expect(orderPrintScenario.calls.every((call) => call.orderIds.length === 3)).toBe(true);
    // Nothing is recorded as printed by opening the page — it only reads each label to draw it.
    await expect(orderLabelScenario.printed).toBeUndefined();
    await expect(open).not.toHaveBeenCalled();
    await expect(statusChangeScenario.calls).toHaveLength(0);

    await userEvent.click(canvas.getByTestId("print-receipts-back"));
    await expect(await canvas.findByTestId("pick-queue-bulk-bar", {}, { timeout: 4000 })).toBeInTheDocument();
    open.mockRestore();
  },
};

/**
 * A ROW'S PRINT LABEL OPENS THE PRINT PAGE WITH THAT ONE ORDER (a-rows-print-label-opens-the-print-page) — the same page and
 * rules as Cetak Resi: Konfirmasi setelah dicetak is on, nothing is printed by the click, and the page's Print sends the
 * one order to OrderLabels and then moves it, Perlu konfirmasi, to Dikonfirmasi.
 */
export const PrintLabelOpensThePrintPageWithItsOrder: Story = {
  beforeEach: () => {
    orderLabelScenario.labelled = [NEW_HERE[0]!.id];
    // Its file — a synthetic label as a PHOTO (labelFiles/ `labelPhoto`), so the print page draws it in milliseconds: this
    // story is about the page's rules, not the PDF drawing, and a PDF's cold pdf.js took up to 18.8 s on a busy PC (#386).
    orderLabelScenario.files[`doc-${NEW_HERE[0]!.id}`] = labelPhoto(NEW_HERE[0]!.receiptCode);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const order = NEW_HERE[0]!;
    const open = spyOn(window, "open").mockReturnValue(null);
    const print = spyOn(window, "print").mockImplementation(() => {});

    await rowOf(canvasElement, order.id);
    await openMenuOf(canvasElement, order.id);
    const item = await screen.findByTestId(`pick-queue-print-${order.id}`);
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);

    await waitFor(() => expect(canvas.getByTestId("print-receipts-heading")).toHaveTextContent("Print Labels"), {
      timeout: 4000,
    });
    await waitFor(() => expect(printedRows(canvasElement)).toEqual([String(order.id)]));
    await waitFor(() =>
      expect(canvas.getByTestId(`print-receipts-label-${order.id}`)).toHaveAccessibleName("Label"),
    );
    await expect(
      within(canvas.getByTestId("print-receipts-status-change")).getByRole("checkbox", { hidden: true }),
    ).toBeChecked();
    await expect(orderLabelScenario.printed).toBeUndefined();
    await expect(open).not.toHaveBeenCalled();

    await waitFor(() => expect(canvas.getByTestId(`print-receipts-paper-${order.id}-1`)).toBeInTheDocument(), { timeout: 8000 });
    await userEvent.click(canvas.getByTestId("print-receipts-print"));
    // Asked BEFORE the print (the-confirm-is-asked-before-printing) — nothing printed or moved yet; Ubah Status does both.
    const dialog = await screen.findByTestId("print-receipts-confirm-dialog", {}, { timeout: 4000 });
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(print).not.toHaveBeenCalled();
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await userEvent.click(screen.getByTestId("confirm-action"));
    await waitFor(() => expect(orderLabelScenario.printed).toEqual({ teamId: WAREHOUSE.id, orderIds: [order.id] }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual({
      teamId: WAREHOUSE.id,
      orderIds: [order.id],
      to: OrderStatus.PROCESSED,
    });
    print.mockRestore();
    open.mockRestore();
  },
};
