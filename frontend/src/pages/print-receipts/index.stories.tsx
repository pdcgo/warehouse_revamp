import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { orderLabelScenario, statusChangeScenario } from "../../../.storybook/sessionScenario";
import { FOUR, PRINT_META, drawn, groupOf, listed, page } from "./stories/kit";

// PRINT RECEIPTS — CETAK RESI, `/outbound/warehouse-orders/print` — a PREVIEW OF EVERY LABEL as it will print
// (the-print-page-previews-each-label): the summary across the top, and under it three columns where there is room —
// the AWB list, the labels centred, the settings with Print at their foot (the-print-page-is-nav-preview-settings).
// Default and Mobile sit FIRST; the rules are grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Preview       each label drawn, cut under its ink; two pages, two papers; an invalid label said in place; the zoom
//   Settings      the paper, 100 × 150 by default; the SKU list; the warning and its colours; remembered on the device
//   Nav           the AWB list, numbered, one print state a row — a click takes the preview there; the ring
//   Ticks         every valid label ticked as the page opens; an invalid one cannot be; Pilih semua; the printed ones
//   Print         the browser's print of the ticked labels; toasts; the move asked in a dialog; Ctrl+P
//   States        back; nothing chosen; a selling team
//   ReprintLabel  Cetak ulang label marked, and cleared by a print
//
// The orders, Gudang Pusat (11)'s: 110 (J&T, To confirm), 103 (Packing — a reprint), 102 (To confirm, NO label),
// 101 (To confirm). Their labels are synthetic files (.storybook/labelFiles), drawn by the page as the real ones are.

const meta = {
  title: "Pages/Warehouse/Outbound/Orders/Print Labels",
  ...PRINT_META,
} satisfies Meta<typeof PRINT_META.component>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE SUMMARY, THEN THREE COLUMNS — the AWB list on the left, each order numbered and ticked with its one print state;
 * every label in the middle, centred, on a 100 × 150 mm paper, its tick in the corner; the settings on the right with
 * Print at their foot. 102 has no label: invalid, unticked, said in its paper's place. Opening the page prints, records
 * and moves nothing.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    // The title alone — the summary counts the orders (owner: *"jangan lupa hilangkan n order di header"*).
    await expect(canvas.getByTestId("print-receipts-heading")).toHaveTextContent(/^Print Labels$/);
    await expect(listed(canvasElement)).toEqual(FOUR.map(String));
    // No count line over the preview — the summary and the AWB list count (owner: *"4 order 2 dll, itu tidak perlu"*).
    await expect(canvas.queryByTestId("print-receipts-list-line")).toBeNull();

    // The summary across the top, over the three columns.
    const summary = canvas.getByTestId("print-receipts-summary").getBoundingClientRect();
    await expect(canvas.getByTestId("print-receipts-columns")).toHaveAttribute("data-layout", "three");
    const nav = canvas.getByTestId("print-receipts-nav").getBoundingClientRect();
    const preview = canvas.getByTestId("print-receipts-preview").getBoundingClientRect();
    const settings = canvas.getByTestId("print-receipts-settings").getBoundingClientRect();
    await expect(summary.bottom).toBeLessThanOrEqual(nav.top);
    await expect(nav.right).toBeLessThanOrEqual(preview.left);
    await expect(settings.left).toBeGreaterThanOrEqual(preview.right);
    // Total, the AWB list's three groups and Cetak ulang — no *Akan dicetak* (owner: *"akan dicetak di atas tidak perlu"*).
    await expect(canvas.queryByTestId("print-receipts-summary-to-print")).toBeNull();
    for (const [id, n] of [["total", "4"], ["not-printed", "3"], ["printed", "0"], ["reprint", "0"], ["invalid", "1"]] as const) {
      await expect(canvas.getByTestId(`print-receipts-summary-${id}`)).toHaveTextContent(n);
    }

    // Print is at the foot of the settings, saying how many it sends — not in the title's row.
    const print = canvas.getByTestId("print-receipts-print");
    await expect(canvas.getByTestId("print-receipts-settings")).toContainElement(print);
    await expect(print).toHaveTextContent("Print 3 Labels");
    await expect(canvas.getByTestId("print-receipts-header")).not.toContainElement(print);
    // The move's line flush with the switch, not set in (owner: *"yang perubahan status di gambar tidak perlu gap atau tab"*).
    await expect(
      Math.abs(
        canvas.getByTestId("print-receipts-the-one-move").getBoundingClientRect().left -
          canvas.getByTestId("print-receipts-status-change").getBoundingClientRect().left,
      ),
    ).toBeLessThan(1);
    // A line over it (owner: *"tombol cetak ada line di atasnya"*).
    await expect(canvas.getByTestId("print-receipts-print-rule").getBoundingClientRect().bottom).toBeLessThanOrEqual(
      print.getBoundingClientRect().top,
    );

    // Each label a picture of its file, centred under its numbered marker, its tick in the card's top-left corner.
    const paper = canvas.getByTestId("print-receipts-paper-110-1");
    await expect(paper).toHaveAttribute("data-paper", "100x150");
    await expect(paper.querySelector("img")?.getAttribute("src")).toMatch(/^data:image\/png/);
    const card = canvas.getByTestId("print-receipts-row-110").getBoundingClientRect();
    const box = paper.getBoundingClientRect();
    await expect(Math.abs(box.left - card.left - (card.right - box.right))).toBeLessThan(4);
    const corner = canvas.getByTestId("print-receipts-paper-check-110").getBoundingClientRect();
    await expect(corner.left - card.left).toBeLessThan(24);
    await expect(corner.top - card.top).toBeLessThan(24);
    await expect(canvas.getByTestId("print-receipts-awb-110")).toHaveTextContent("AJ0954283990");
    // The resi a pill over its label (owner: *"awb di previewnya buat lebih kelihatan, jadikan pill mungkin?"*).
    const pill = canvas.getByTestId("print-receipts-awb-pill-110");
    await expect(pill).toHaveTextContent("AJ0954283990");
    await expect(parseFloat(getComputedStyle(pill).borderTopLeftRadius)).toBeGreaterThanOrEqual(pill.offsetHeight / 2);
    // The status, not the order's id (owner: *"id ganti jadi status, di preview ada status"*).
    await expect(canvas.getByTestId("print-receipts-paper-step-110")).toHaveTextContent("To confirm");
    await expect(canvas.getByTestId("print-receipts-awb-110")).not.toHaveTextContent("#110");

    // The AWB list: the groups' ticks, Pilih semua, a line; each row its number over its tick, the resi, the status and
    // the label — no id.
    const tick = (id: string) => within(canvas.getByTestId(id)).getByRole("checkbox", { hidden: true });
    await expect(canvas.getByTestId("print-receipts-check-notPrinted")).toHaveTextContent("Not printed (3)");
    await expect(tick("print-receipts-check-notPrinted")).toBeChecked();
    await expect(canvas.getByTestId("print-receipts-check-printed")).toHaveTextContent("Printed (0)");
    await expect(tick("print-receipts-check-printed")).toBeDisabled();
    await expect(canvas.getByTestId("print-receipts-check-invalid")).toHaveTextContent("Invalid (1)");
    await expect(tick("print-receipts-check-invalid")).not.toBeChecked();
    await expect(canvas.getByTestId("print-receipts-check-all")).toHaveAttribute("data-state", "indeterminate");
    await expect(canvas.getByTestId("print-receipts-nav-rule").getBoundingClientRect().top).toBeGreaterThanOrEqual(
      canvas.getByTestId("print-receipts-check-all").getBoundingClientRect().bottom,
    );
    for (const [n, id] of FOUR.entries()) {
      await expect(canvas.getByTestId(`print-receipts-nav-number-${id}`)).toHaveTextContent(`${n + 1}.`);
    }
    // The number before the resi, muted, a dot and no ground (owner: *"angkanya taruh sebelum resi awb, warnanya muted
    // cuma angka saja pakai dot tanpa bg"*).
    const number = canvas.getByTestId("print-receipts-nav-number-110");
    const resi = canvas.getByTestId("print-receipts-nav-jump-110").getBoundingClientRect();
    await expect(number.getBoundingClientRect().left).toBeGreaterThanOrEqual(resi.left);
    await expect(getComputedStyle(number).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    await expect(canvas.getByTestId("print-receipts-number-110")).toHaveTextContent("1.");
    await expect(canvas.getByTestId("print-receipts-step-110")).toHaveTextContent("To confirm");
    // The label an icon on the row, its words its name; the words written out on the preview, with the Order ID.
    await expect(canvas.getByTestId("print-receipts-label-110")).toHaveAccessibleName("Label");
    await expect(canvas.getByTestId("print-receipts-label-110")).toHaveTextContent("");
    await expect(canvas.getByTestId("print-receipts-paper-label-110")).toHaveTextContent("Label");
    await expect(canvas.getByTestId("print-receipts-order-id-110")).toHaveTextContent("Order IDSP-2410-1002");
    await expect(canvas.getByTestId("print-receipts-nav-110")).not.toHaveTextContent("#110");
    await expect(groupOf(canvasElement, 110n)).toBe("notPrinted");
    await expect(groupOf(canvasElement, 102n)).toBe("invalid");
    await expect(canvas.getByTestId("print-receipts-label-102")).toHaveAttribute("data-label", "noLabel");
    await expect(canvas.getByTestId("print-receipts-paper-label-102")).toHaveTextContent("No label");
    await expect(tick("print-receipts-check-102")).not.toBeChecked();
    // What Print sends, as a badge (owner: *"n dari n dicentang ganti jadi badge n akan dicetak"*).
    await expect(canvas.getByTestId("print-receipts-nav-count")).toHaveTextContent("3 to print");

    // Nothing is printed, recorded or moved by opening the page; each label was read as the viewer reads it, alone.
    await expect(window.print).not.toHaveBeenCalled();
    await expect(orderLabelScenario.printed).toBeUndefined();
    await expect(orderLabelScenario.last?.orderIds).toHaveLength(1);
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * A PHONE (every-page-has-a-mobile-story) — the title's row alone; the summary, then one column: the settings with
 * Print, the AWB list, the labels, each paper fitted to the screen; nothing past its edge.
 */
export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await expect(canvas.getByTestId("print-receipts-columns")).toHaveAttribute("data-layout", "one");
    const order = ["print-receipts-summary", "print-receipts-settings", "print-receipts-nav", "print-receipts-preview"].map(
      (id) => canvas.getByTestId(id).getBoundingClientRect(),
    );
    for (let i = 1; i < order.length; i++) await expect(order[i]!.top).toBeGreaterThan(order[i - 1]!.bottom - 1);
    await expect(canvas.getByTestId("print-receipts-settings")).toContainElement(canvas.getByTestId("print-receipts-print"));

    const paper = canvas.getByTestId("print-receipts-paper-110-1").getBoundingClientRect();
    await expect(paper.right).toBeLessThanOrEqual(window.innerWidth);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
