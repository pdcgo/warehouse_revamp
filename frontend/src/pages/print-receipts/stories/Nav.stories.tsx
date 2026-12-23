import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { orderPrintScenario } from "../../../../.storybook/sessionScenario";
import { userEvent } from "../../../lib/userEventStory";
import { AtFourAndAnother, ELSEWHERE, FOUR, PRINT_META, drawn, groupOf, page } from "./kit";

// THE PRINT PAGE — the AWB list: every order on the print by its resi, numbered as its label is, with ONE print state —
// *Belum dicetak*, *Sudah dicetak*, *Tidak valid* — and its label in a line; the ACTIVE RING on the row whose label is in
// view, and on that label; a click taking the preview there (an-awb-row-is-its-resi-status-and-label). What the
// stories share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Print Labels/Nav",
  ...PRINT_META,
} satisfies Meta<typeof PRINT_META.component>;

export default meta;
type Story = StoryObj<typeof meta>;

const ring = (el: HTMLElement) => getComputedStyle(el).outlineWidth;

// EACH ORDER BY ITS AWB, NUMBERED AS ITS LABEL — the rows in the print's order, the resi whole on its own line; the first
// label is in view as the page opens, so its row and its label carry the ring. A click on 103 takes the preview to
// 103's label, blinking where it lands (a-nav-jump-blinks-where-it-lands), and the ring moves with it — on its row, its
// label and its number; the last one, which the page cannot scroll to the top, still lights.
export const EachOrderByItsAwb: Story = {
  name: "Each order by its AWB",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    const rows = [...canvasElement.querySelectorAll<HTMLElement>("[data-testid^='print-receipts-nav-']")]
      .map((el) => el.dataset.testid!)
      .filter((id) => /^print-receipts-nav-\d+$/.test(id));
    await expect(rows).toEqual(FOUR.map((id) => `print-receipts-nav-${id}`));
    await expect(canvas.getByTestId("print-receipts-nav-103")).toHaveTextContent("SPX0893556827");
    await expect(canvas.getByTestId("print-receipts-number-103")).toHaveTextContent("2.");

    await expect(canvas.getByTestId("print-receipts-nav-110")).toHaveAttribute("data-active", "true");
    await expect(ring(canvas.getByTestId("print-receipts-nav-110"))).toBe("2px");
    await expect(canvas.getByTestId("print-receipts-row-110")).toHaveAttribute("data-active", "true");
    await expect(ring(canvas.getByTestId("print-receipts-row-110"))).toBe("2px");
    await expect(ring(canvas.getByTestId("print-receipts-nav-103"))).toBe("0px");

    await userEvent.click(canvas.getByTestId("print-receipts-nav-jump-103"));
    const card = canvas.getByTestId("print-receipts-row-103");
    await waitFor(() => expect(card).toHaveAttribute("data-flash"), { timeout: 2000 });
    await waitFor(() => expect(card.getBoundingClientRect().top).toBeLessThan(40));
    await expect(canvas.getByTestId("print-receipts-nav-103")).toHaveAttribute("data-active", "true");
    await expect(card).toHaveAttribute("data-active", "true");
    await expect(canvas.getByTestId("print-receipts-number-103")).toHaveAttribute("data-active", "true");
    await expect(canvas.getByTestId("print-receipts-nav-110")).not.toHaveAttribute("data-active");

    await userEvent.click(canvas.getByTestId("print-receipts-nav-jump-101"));
    await waitFor(() => expect(canvas.getByTestId("print-receipts-row-101")).toHaveAttribute("data-flash"), { timeout: 2000 });
    await expect(canvas.getByTestId("print-receipts-nav-101")).toHaveAttribute("data-active", "true");
  },
};

// A ROW IS ITS STATUS AND ITS LABEL (owner: *"id ganti jadi status"*) — no id: the status the list's step column shows,
// the label in a line, red when it is invalid; a green check only once printed.
export const AStatusAndALabelARow: Story = {
  name: "Status and label a row",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await drawn(canvasElement);

    await expect(canvas.getByTestId("print-receipts-step-110")).toHaveTextContent("To confirm");
    await expect(canvas.getByTestId("print-receipts-step-103")).toHaveTextContent("Packing");
    for (const id of [110n, 103n, 101n]) {
      await expect(groupOf(canvasElement, id)).toBe("notPrinted");
      await expect(canvas.getByTestId(`print-receipts-label-${id}`)).toHaveAccessibleName("Label");
      await expect(canvas.queryByTestId(`print-receipts-printed-${id}`)).toBeNull();
    }
    await expect(groupOf(canvasElement, 102n)).toBe("invalid");
    await expect(getComputedStyle(canvas.getByTestId("print-receipts-label-102")).color).not.toBe(
      getComputedStyle(canvas.getByTestId("print-receipts-label-110")).color,
    );
  },
};

// EVERY CHOSEN ORDER IN ONE READ — OrderPrintByIds with the page's ids in its order, never one read per order. An order
// this warehouse does not ship is absent from the answer: invalid, and its row and its place say why.
export const ReadInOneCall: Story = {
  name: "Read in one call",
  render: () => <AtFourAndAnother />,
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);

    await expect(orderPrintScenario.calls.length).toBeGreaterThan(0);
    for (const call of orderPrintScenario.calls) {
      await expect(call).toEqual({ teamId: 11n, orderIds: [...FOUR, ELSEWHERE.id] });
    }
    await waitFor(() =>
      expect(canvas.getByTestId(`print-receipts-read-error-${ELSEWHERE.id}`)).toHaveTextContent("Not an order of this warehouse."),
    );
    await expect(groupOf(canvasElement, ELSEWHERE.id)).toBe("invalid");
    await expect(canvas.getByTestId(`print-receipts-label-${ELSEWHERE.id}`)).toHaveAccessibleName("Not shipped from here");
  },
};
