import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { bulkPickScenario } from "../../../../.storybook/bulkPickScenario";
import { typeNumber } from "../../../components/inputs/numberInputStory";
import { userEvent } from "../../../lib/userEventStory";
import { LEGACY_UNBOXING_KEY, RESI_SETTINGS_KEY } from "../settings";
import { AtTwoPages, FOUR, PRINT_META, drawn, page, shown } from "./kit";

// THE PRINT PAGE — the settings: the paper (100 × 150 mm by default), the SKU list under the label, the unboxing warning
// at the paper's foot and its colours; remembered on this device, Kembalikan Default putting them back
// (the-print-page-previews-each-label). What the stories share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Print Labels/Settings",
  ...PRINT_META,
} satisfies Meta<typeof PRINT_META.component>;

export default meta;
type Story = StoryObj<typeof meta>;

const stored = () => JSON.parse(window.localStorage.getItem(RESI_SETTINGS_KEY) ?? "null") as Record<string, unknown> | null;
const toggle = (canvas: ReturnType<typeof within>, id: string) =>
  within(canvas.getByTestId(id)).getByRole("checkbox", { hidden: true });

// THE PAPER, 100 × 150 mm BY DEFAULT (owner: *"defaultnya adalah 100mm x 150mm"*, a-resi-prints-on-100-by-150-by-default)
// — and every paper, on the screen and in the print, follows what is typed; remembered on the device; Kembalikan Default
// puts it back and forgets it.
export const ThePaperFollowsItsSize: Story = {
  name: "Paper size",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);
    const pageRule = () => [...document.querySelectorAll("style")].map((s) => s.textContent ?? "").join("\n");

    await expect(canvas.getByTestId("print-receipts-paper-110-1")).toHaveAttribute("data-paper", "100x150");
    await expect(pageRule()).toContain("@page { size: 100mm 150mm; margin: 0; }");

    const width = canvas.getByTestId("print-receipts-paper-width");
    // A key at a time, the box settled after each: zag's NumberInput writes each change back a frame later, and on a
    // loaded PC the 5 landed at the box's start — "57" (#418).
    await typeNumber(width, "75");
    await waitFor(() => expect(canvas.getByTestId("print-receipts-paper-110-1")).toHaveAttribute("data-paper", "75x150"));
    await expect(Math.round(shown(canvas.getByTestId("print-receipts-paper-110-1")).width)).toBe(283);
    await expect(pageRule()).toContain("@page { size: 75mm 150mm; margin: 0; }");
    await expect(stored()).toEqual({ paperWidth: 75 });

    await userEvent.click(canvas.getByTestId("print-receipts-reset"));
    await waitFor(() => expect(canvas.getByTestId("print-receipts-paper-110-1")).toHaveAttribute("data-paper", "100x150"));
    // The box takes the reset value a frame after the paper does (zag writes it back in a frame, #418).
    await waitFor(() => expect(width).toHaveValue("100"));
    await expect(stored()).toBeNull();
  },
};

// THE SKU LIST UNDER THE LABEL (owner: *"ada pengaturan seperti print sku"*, the-sku-list-prints-under-the-label) — on,
// each order's lines print under its label: the SKU in bold, the name, how many. The marketplaces print an EMPTY SKU
// column; this is the code the racks and the scans know. The lines are read once for every order (OrderPickLines).
export const TheSkuListPrintsUnderTheLabel: Story = {
  name: "SKU list",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);
    const asked = bulkPickScenario.pickLines.length;
    await expect(canvas.queryByTestId("print-receipts-paper-101-1-sku")).toBeNull();
    await expect(canvas.getByTestId("print-receipts-sku-hint")).toHaveTextContent("The label prints without the order's lines.");

    await userEvent.click(within(canvas.getByTestId("print-receipts-sku")).getByText("Print SKU"));
    const list = await canvas.findByTestId("print-receipts-paper-101-1-sku");
    const rows = within(list).getAllByTestId("print-receipts-paper-101-1-sku-row");
    await expect(rows.map((row) => row.textContent)).toEqual([
      "KPH-MKaos Polos Hitam — M×2",
      "KPP-LKaos Polos Putih — L×1",
      "TOP-01Topi Rajut×1",
    ]);
    // Under the label, not over it.
    const label = shown(canvas.getByTestId("print-receipts-paper-101-1-label"));
    await expect(list.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      canvas.getByTestId("print-receipts-paper-101-1-label").getBoundingClientRect().top + label.height - 1,
    );
    await expect(canvas.getByTestId("print-receipts-sku-hint")).toHaveTextContent("Each line's SKU, name and quantity print under the label.");
    await expect(bulkPickScenario.pickLines.slice(asked)).toEqual([{ teamId: 11n, orderIds: FOUR }]);
    await expect(stored()).toEqual({ sku: true });
  },
};

// THE WARNING AT THE PAPER'S FOOT (owner: *"bisa menambahkan warning seperti di gambar, di bawah sendiri dari resi"*,
// the-warning-box-prints-at-the-labels-foot) — on, the box closes EVERY page — 105's second page too — black with white
// words; Balik warna turns it white with black words (owner: *"warnanya bisa dibalik"*). Both remembered.
export const TheWarningAtTheFoot: Story = {
  name: "Warning and its colours",
  render: () => <AtTwoPages />,
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, [105n, 101n]);
    await drawn(canvasElement, [105n, 101n]);
    await expect(canvas.queryByTestId("print-receipts-invert")).toBeNull();

    await userEvent.click(within(canvas.getByTestId("print-receipts-unboxing")).getByText("Unboxing warning"));
    for (const id of ["105-1", "105-2", "101-1"]) {
      const paper = canvas.getByTestId(`print-receipts-paper-${id}`);
      const box = await within(paper).findByTestId("resi-warning");
      await expect(box).toHaveTextContent("WARNING !!!");
      await expect(box).toHaveTextContent("TANPA VIDEO UNBOXING, KOMPLAIN KERUSAKAN / KEKURANGAN TIDAK DITERIMA");
      // Edge to edge on the paper's very foot — no margin, no rounded corner (owner: *"warning memenuhi kertas tanpa margin
      // atau padding dari kertas dan tidak rounded"*); the broken glass at its right.
      const edge = paper.getBoundingClientRect();
      const rect = box.getBoundingClientRect();
      await expect(Math.abs(edge.bottom - rect.bottom)).toBeLessThan(1);
      await expect(Math.abs(edge.left - rect.left)).toBeLessThan(1);
      await expect(Math.abs(edge.right - rect.right)).toBeLessThan(1);
      await expect(getComputedStyle(box).borderTopLeftRadius).toBe("0px");
      await expect(within(box).getByTestId("resi-warning-sign")).toBeInTheDocument();
      await expect(within(box).getByTestId("resi-warning-glass")).toBeInTheDocument();
      await expect(box).toHaveAttribute("data-inverted", "false");
      await expect(getComputedStyle(box).backgroundColor).toBe("rgb(0, 0, 0)");
    }

    await userEvent.click(within(canvas.getByTestId("print-receipts-invert")).getByText("Invert colours"));
    const box = within(canvas.getByTestId("print-receipts-paper-101-1")).getByTestId("resi-warning");
    await waitFor(() => expect(box).toHaveAttribute("data-inverted", "true"));
    await expect(getComputedStyle(box).backgroundColor).toBe("rgb(255, 255, 255)");
    await expect(getComputedStyle(box).color).toBe("rgb(0, 0, 0)");
    await expect(canvas.getByTestId("print-receipts-invert-hint")).toHaveTextContent("A white box with black words.");
    await expect(stored()).toEqual({ warning: true, invert: true });
  },
};

// A DEVICE THAT HAD THE OLD SWITCH ON keeps its warning — the page before this one remembered one switch, the unboxing
// sentence (the-unboxing-warning-is-one-sentence-on-each-label); a device that had it on opens with the warning on, and
// the old key is let go.
export const TheOldSwitchIsKept: Story = {
  name: "Old switch kept",
  beforeEach: () => {
    window.localStorage.setItem(LEGACY_UNBOXING_KEY, "on");
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await expect(toggle(canvas, "print-receipts-unboxing")).toBeChecked();
    await expect(within(canvas.getByTestId("print-receipts-paper-110-1")).getByTestId("resi-warning")).toBeInTheDocument();
    await waitFor(() => expect(window.localStorage.getItem(LEGACY_UNBOXING_KEY)).toBeNull());
    await expect(stored()).toEqual({ warning: true });
  },
};

// REMEMBERED ON THIS DEVICE, AND ONLY WHAT CHANGED — a device that turned the SKU list and the warning on opens with
// them on; Confirm after printing is not remembered: it is on whenever the page opens.
export const TheSettingsAreRemembered: Story = {
  name: "Remembered",
  beforeEach: () => {
    window.localStorage.setItem(RESI_SETTINGS_KEY, JSON.stringify({ sku: true, warning: true, paperHeight: 120 }));
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await expect(toggle(canvas, "print-receipts-sku")).toBeChecked();
    await expect(toggle(canvas, "print-receipts-unboxing")).toBeChecked();
    await expect(toggle(canvas, "print-receipts-invert")).not.toBeChecked();
    await expect(canvas.getByTestId("print-receipts-paper-height")).toHaveValue("120");
    await expect(canvas.getByTestId("print-receipts-paper-110-1")).toHaveAttribute("data-paper", "100x120");
    await expect(toggle(canvas, "print-receipts-status-change")).toBeChecked();
  },
};
