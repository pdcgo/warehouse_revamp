import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { orderLabelScenario } from "../../../../.storybook/sessionScenario";
import { userEvent } from "../../../lib/userEventStory";
import { AtTwoPages, PRINT_META, drawn, groupOf, page, shown, withResi } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// THE PRINT PAGE — the preview: each order's label drawn as it will print, two pages as two papers, an invalid label said
// in its paper's place, and the zoom (the-print-page-previews-each-label). What the stories share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Print Labels/Preview",
  ...PRINT_META,
} satisfies Meta<typeof PRINT_META.component>;

export default meta;
type Story = StoryObj<typeof meta>;

// EACH LABEL A PICTURE OF ITS FILE, CUT UNDER ITS INK — the seller's PDF drawn page by page, as wide as the paper; what is
// under its last inked row is blank paper and is not drawn, which is where the SKU list and the warning go. 101's file
// is A6 (105 × 148 mm): on the 100 × 150 paper it is drawn as wide as the paper, all the same.
export const EachLabelIsDrawn: Story = {
  name: "Each label drawn",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    for (const id of [110n, 103n, 101n]) {
      const paper = canvas.getByTestId(`print-receipts-paper-${id}-1`);
      await expect(paper.querySelector("img")?.getAttribute("src")).toMatch(/^data:image\/png/);
      const label = shown(canvas.getByTestId(`print-receipts-paper-${id}-1-label`));
      // As wide as the paper, and stopping where the label's ink does.
      await expect(Math.abs(label.width - shown(paper).width)).toBeLessThan(2);
      await expect(label.height).toBeLessThan(shown(paper).height * 0.85);
    }
  },
};

// TWO PAGES, TWO PAPERS — 105's label runs onto a second page (its packing list): each page prints on its own paper,
// side by side on the preview and counted under them; its row says how many (owner: *"Ada label -> label"*).
export const TwoPagesTwoPapers: Story = {
  name: "Two pages, two papers",
  render: () => <AtTwoPages />,
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement, [105n, 101n]);
    await drawn(canvasElement, [105n, 101n]);

    await expect(canvas.getByTestId("print-receipts-paper-105-2")).toBeInTheDocument();
    await expect(canvas.queryByTestId("print-receipts-paper-105-3")).toBeNull();
    await expect(canvas.getByTestId("print-receipts-row-105")).toHaveTextContent("Page 1 of 2");
    await expect(canvas.getByTestId("print-receipts-paper-label-105")).toHaveTextContent("Label · 2 pages");
    await expect(canvas.getByTestId("print-receipts-label-105")).toHaveAccessibleName("Label · 2 pages");
    await expect(canvas.queryByTestId("print-receipts-paper-101-2")).toBeNull();
  },
};

// NO LABEL, INVALID, SAID IN THE PAPER'S PLACE — 102 has none: where its paper would be, why, before anything is printed
// (owner: *"Belum ada label -> tanpa label"*); its row says *Tidak valid* and *Tanpa label*.
export const NoLabelSaidInPlace: Story = {
  name: "No label, said in place",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);

    await expect(canvas.getByTestId("print-receipts-missing-102")).toHaveTextContent("No label — ask the seller to attach it.");
    await expect(canvas.queryByTestId("print-receipts-paper-102-1")).toBeNull();
    await expect(groupOf(canvasElement, 102n)).toBe("invalid");
    await expect(canvas.getByTestId("print-receipts-label-102")).toHaveAccessibleName("No label");
    await expect(canvas.getByTestId("print-receipts-paper-label-102")).toHaveTextContent("No label");
  },
};

// NOT A PDF OR A PICTURE — 103's file is neither: invalid, said in its paper's place and on its row, and it opens
// unticked (a-label-is-invalid-by-three-simple-checks).
export const NotAPdfOrAPicture: Story = {
  name: "Not a PDF or picture",
  beforeEach: () => {
    orderLabelScenario.files["doc-103"] = "data:application/octet-stream;base64,AAAAAAAAAAAA";
  },
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);

    const place = await canvas.findByTestId("print-receipts-unreadable-103", {}, { timeout: 8000 });
    await expect(place).toHaveAttribute("data-reason", "notFile");
    await expect(place).toHaveTextContent("This file is not a PDF or a picture.");
    await expect(groupOf(canvasElement, 103n)).toBe("invalid");
    await expect(canvas.getByTestId("print-receipts-label-103")).toHaveAttribute("data-label", "notFile");
    await expect(canvas.getByTestId("print-receipts-paper-label-103")).toHaveTextContent("Not a PDF or picture");
    await expect(within(canvas.getByTestId("print-receipts-check-103")).getByRole("checkbox", { hidden: true })).not.toBeChecked();
  },
};

// AN AWB OUTSIDE THE PATTERN — 101's resi carries a space and a slash; only letters, digits, "-" and "|" are a resi
// (owner: *"atau awbnya tidak memenuhi regex"*): invalid, said in red over its label, unticked. Its file is drawn all the
// same — *Tidak valid* can tick it, and then it prints.
export const AnAwbOutsideThePattern: Story = {
  name: "AWB outside the pattern",
  beforeEach: () => withResi(101n, "AJ 0876/206"),
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement, [110n, 103n, 101n]);

    await expect(canvas.getByTestId("print-receipts-paper-label-101")).toHaveTextContent(
      "This AWB is not valid — letters, digits, - and | only.",
    );
    await expect(canvas.getByTestId("print-receipts-label-101")).toHaveAccessibleName("AWB not valid");
    await expect(groupOf(canvasElement, 101n)).toBe("invalid");
    await expect(within(canvas.getByTestId("print-receipts-check-101")).getByRole("checkbox", { hidden: true })).not.toBeChecked();
    await expect(canvas.queryByTestId("print-receipts-unreadable-101")).toBeNull();
  },
};

// THE ZOOM — fitted to the preview at first, which at 1440 is the paper's true size (100 mm ≈ 378 px) — pinned there, a
// story about a width (a-default-story-fills-the-canvas); + and − step through the levels; the last button fits again.
// Only the screen zooms: the printed paper is always its true size.
export const TheZoom: Story = {
  name: "Zoom",
  globals: testsAt("desktop1440"),
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);
    const width = () => shown(canvas.getByTestId("print-receipts-paper-110-1")).width;

    await expect(canvas.getByTestId("print-receipts-zoom-fit")).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByTestId("print-receipts-zoom-value")).toHaveTextContent("100%");
    await expect(Math.round(width())).toBe(378);

    await userEvent.click(canvas.getByTestId("print-receipts-zoom-in"));
    await expect(canvas.getByTestId("print-receipts-zoom-value")).toHaveTextContent("125%");
    await waitFor(() => expect(Math.round(width())).toBe(472));
    await expect(canvas.getByTestId("print-receipts-zoom-fit")).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(canvas.getByTestId("print-receipts-zoom-out"));
    await userEvent.click(canvas.getByTestId("print-receipts-zoom-out"));
    await expect(canvas.getByTestId("print-receipts-zoom-value")).toHaveTextContent("75%");
    await waitFor(() => expect(Math.round(width())).toBe(283));

    await userEvent.click(canvas.getByTestId("print-receipts-zoom-fit"));
    await expect(canvas.getByTestId("print-receipts-zoom-value")).toHaveTextContent("100%");
    // The paper itself is still 100 × 150 mm — the zoom is the screen's.
    await expect(canvas.getByTestId("print-receipts-paper-110-1")).toHaveAttribute("data-paper", "100x150");
  },
};
