import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { orderLabelScenario } from "../../../../.storybook/sessionScenario";
import { toastSays } from "../../../components/feedback/toastStory";
import { userEvent } from "../../../lib/userEventStory";
import { PRINT_META, drawn, groupOf, page, printedHere, printOnly } from "./kit";

// THE PRINT PAGE — the ticks: what prints is what is ticked (a-tick-chooses-what-prints); the AWB list's groups tick
// theirs at once — *Belum dicetak*, ticked as the page opens, *Sudah dicetak*, *Tidak valid* — and *Pilih semua* every one
// (the-awb-list-ticks-by-group); one printed on this device in the last day opens unticked
// (a-printed-label-is-remembered-for-a-day). What the stories share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Print Labels/Ticks",
  ...PRINT_META,
} satisfies Meta<typeof PRINT_META.component>;

export default meta;
type Story = StoryObj<typeof meta>;

const box = (canvas: ReturnType<typeof within>, testId: string) =>
  within(canvas.getByTestId(testId)).getByRole("checkbox", { hidden: true });
const tick = (canvas: ReturnType<typeof within>, id: bigint) => box(canvas, `print-receipts-check-${id}`);

// AN UNTICKED LABEL DOES NOT PRINT — 103 unticked on its row: its label stays on the preview, dimmed, its corner tick off
// too; Print says two; Print sends 110 and 101 alone.
export const AnUntickedLabelDoesNotPrint: Story = {
  name: "Unticked, not printed",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await userEvent.click(canvas.getByTestId("print-receipts-check-103"));
    await waitFor(() => expect(tick(canvas, 103n)).not.toBeChecked());
    await expect(canvas.getByTestId("print-receipts-row-103")).toHaveAttribute("data-checked", "false");
    await expect(box(canvas, "print-receipts-paper-check-103")).not.toBeChecked();
    await expect(canvas.getByTestId("print-receipts-print")).toHaveTextContent("Print 2 Labels");
    await expect(canvas.getByTestId("print-receipts-nav-count")).toHaveTextContent("2 to print");
    // Its group is some ticked, some not.
    await expect(canvas.getByTestId("print-receipts-check-notPrinted")).toHaveAttribute("data-state", "indeterminate");

    await printOnly(canvas);
    await waitFor(() => expect(orderLabelScenario.printed?.orderIds).toEqual([110n, 101n]));
    await toastSays("2 labels sent to the printer");
  },
};

// THE CORNER'S TICK IS THE ROW'S — ticking a label off on the preview unticks its row too.
export const TheCornersTickIsTheRows: Story = {
  name: "One tick, two places",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await userEvent.click(canvas.getByTestId("print-receipts-paper-check-101"));
    await waitFor(() => expect(tick(canvas, 101n)).not.toBeChecked());
    await expect(canvas.getByTestId("print-receipts-row-101")).toHaveAttribute("data-checked", "false");
  },
};

// THE GROUPS' TICKS (owner: *"di atas pilih semua ada checkbox belum dicetak, default dicentang, di bawahnya checkbox sudah
// dicetak, bawahnya lagi checkbox tidak valid, baru pilih semua, di bawah pilih semua ada line"*) — in that order, each
// with its count; *Belum dicetak* ticked as the page opens; unticked, its three go and Print is off; ticked again, back.
// *Sudah dicetak* has nothing to tick yet and is off.
export const TheGroupsTicks: Story = {
  name: "Group ticks",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    // Cetak ulang over Tidak valid (owner: *"di atas checkbox tidak valid ada checkbox cetak ulang"*) — none here, so off.
    await expect(canvas.getByTestId("print-receipts-check-reprint")).toHaveTextContent("Reprint (0)");
    await expect(box(canvas, "print-receipts-check-reprint")).toBeDisabled();
    const order = ["notPrinted", "printed", "reprint", "invalid", "all"].map((g) =>
      canvas.getByTestId(`print-receipts-check-${g}`).getBoundingClientRect(),
    );
    for (let i = 1; i < order.length; i++) await expect(order[i]!.top).toBeGreaterThan(order[i - 1]!.top);
    await expect(box(canvas, "print-receipts-check-notPrinted")).toBeChecked();
    await expect(box(canvas, "print-receipts-check-printed")).toBeDisabled();

    await userEvent.click(canvas.getByTestId("print-receipts-check-notPrinted"));
    for (const id of [110n, 103n, 101n]) await waitFor(() => expect(tick(canvas, id)).not.toBeChecked());
    await expect(canvas.getByTestId("print-receipts-print")).toBeDisabled();

    await userEvent.click(canvas.getByTestId("print-receipts-check-notPrinted"));
    for (const id of [110n, 103n, 101n]) await waitFor(() => expect(tick(canvas, id)).toBeChecked());
    await expect(canvas.getByTestId("print-receipts-print")).toHaveTextContent("Print 3 Labels");
  },
};

// TIDAK VALID TICKS THE INVALID ONES — 102 opens unticked; its group's tick ticks it. It has no label, so Print still sends
// three, and the toast names it.
export const TheInvalidGroup: Story = {
  name: "Invalid group",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await expect(groupOf(canvasElement, 102n)).toBe("invalid");
    await expect(tick(canvas, 102n)).not.toBeChecked();
    await userEvent.click(canvas.getByTestId("print-receipts-check-invalid"));
    await waitFor(() => expect(tick(canvas, 102n)).toBeChecked());
    await expect(canvas.getByTestId("print-receipts-print")).toHaveTextContent("Print 3 Labels");

    await printOnly(canvas);
    await waitFor(() => expect(orderLabelScenario.printed?.orderIds).toEqual([110n, 103n, 101n]));
    await toastSays("Not printed: #102 no label");
  },
};

// PILIH SEMUA — some ticked as the page opens (a dash); ticked, every label is, the invalid one too; again, none, and Print
// is off.
export const SelectAll: Story = {
  name: "Select all",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await expect(canvas.getByTestId("print-receipts-check-all")).toHaveAttribute("data-state", "indeterminate");
    await userEvent.click(canvas.getByTestId("print-receipts-check-all"));
    for (const id of [110n, 103n, 102n, 101n]) await waitFor(() => expect(tick(canvas, id)).toBeChecked());
    // 102 is ticked too, but has nothing to print — the badge counts what Print sends.
    await expect(canvas.getByTestId("print-receipts-nav-count")).toHaveTextContent("3 to print");

    await userEvent.click(canvas.getByTestId("print-receipts-check-all"));
    for (const id of [110n, 103n, 102n, 101n]) await waitFor(() => expect(tick(canvas, id)).not.toBeChecked());
    await expect(canvas.getByTestId("print-receipts-print")).toBeDisabled();
    await expect(canvas.getByTestId("print-receipts-nav-count")).toHaveTextContent("0 to print");
  },
};

// PRINTED HERE IN THE LAST DAY, UNTICKED AS THE PAGE OPENS — 103 an hour ago: a green check on its row and on its label
// (owner: *"sudah dicetak di list awb jadikan centang bg hijau saja"*), unticked, counted under *Sudah dicetak*; 101's print
// was 25 hours ago, so it is forgotten — not printed, ticked. How long a print is kept is said under the list, and
// *Sudah dicetak* ticks the printed ones at once.
export const PrintedHereUntickedAtEntry: Story = {
  name: "Printed in the last day",
  beforeEach: () => {
    printedHere({ "103": 1, "101": 25 });
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await expect(groupOf(canvasElement, 103n)).toBe("printed");
    const check = canvas.getByTestId("print-receipts-printed-103");
    await expect(check).toHaveAccessibleName(/^Printed · /);
    await expect(getComputedStyle(check).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    await expect(canvas.getByTestId("print-receipts-paper-printed-103")).toBeInTheDocument();
    await expect(tick(canvas, 103n)).not.toBeChecked();
    await expect(groupOf(canvasElement, 101n)).toBe("notPrinted");
    await expect(tick(canvas, 101n)).toBeChecked();
    await expect(canvas.getByTestId("print-receipts-check-printed")).toHaveTextContent("Printed (1)");
    await expect(canvas.getByTestId("print-receipts-summary-printed")).toHaveTextContent("1");
    await expect(canvas.getByTestId("print-receipts-summary-not-printed")).toHaveTextContent("2");
    await expect(canvas.getByTestId("print-receipts-printed-kept")).toHaveTextContent(
      "Printed marks are kept 24 hours on this device.",
    );

    await userEvent.click(canvas.getByTestId("print-receipts-check-printed"));
    await waitFor(() => expect(tick(canvas, 103n)).toBeChecked());
    await expect(box(canvas, "print-receipts-check-printed")).toBeChecked();
  },
};

// A PRINT IS REMEMBERED, AND THE TICKS STAY — after Print, 110, 103 and 101 move to *Sudah dicetak* with their green checks,
// and every tick is as it was: a print never unticks the page under the person's eyes; the next visit opens them unticked.
export const APrintIsRemembered: Story = {
  name: "A print is remembered",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);
    await expect(canvas.queryByTestId("print-receipts-printed-kept")).toBeNull();

    await printOnly(canvas);
    await waitFor(() => expect(groupOf(canvasElement, 110n)).toBe("printed"));
    for (const id of [110n, 103n, 101n]) {
      await expect(groupOf(canvasElement, id)).toBe("printed");
      await expect(canvas.getByTestId(`print-receipts-printed-${id}`)).toBeInTheDocument();
      await expect(tick(canvas, id)).toBeChecked();
    }
    await expect(canvas.getByTestId("print-receipts-summary-printed")).toHaveTextContent("3");
    await expect(canvas.getByTestId("print-receipts-printed-kept")).toBeInTheDocument();
  },
};
