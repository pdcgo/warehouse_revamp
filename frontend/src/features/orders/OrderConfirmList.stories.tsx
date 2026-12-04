import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderConfirmList, withStatusBadges } from "./OrderConfirmList";
import type { ConfirmableOrder } from "./OrderConfirmList";

// THE ORDERS A CONFIRM IS ABOUT — shared by the print page's Konfirmasi Pesanan and the warehouse list's move confirms
// (a-move-confirms-first-and-a-bulk-one-lists-its-orders):
//   | ARowPerOrder        | the AWB and the Order ID copyable, the courier's badge; an order with neither shows #id and — |
//   | TheColumnsLineUp    | every Order ID starts on one line, whatever its courier's badge (owner: *"tidak lurus order idnya"*) |
//   | AShortListStaysTall | one order still leaves the list a few rows high (owner: *"sedikit lebih tinggi kalau itemnya dikit"*) |
//   | StatusesAreBadges   | `[[from]]` and `[[to]]` in a sentence become the statuses' badges                              |
const meta = {
  title: "Features/Orders/OrderConfirmList",
  component: OrderConfirmList,
} satisfies Meta<typeof OrderConfirmList>;

export default meta;
type Story = StoryObj<typeof meta>;

const ORDERS: ConfirmableOrder[] = [
  { id: 101n, resi: "JP0962959299", orderRef: "SP-2409-8841", channelId: 91n },
  { id: 102n, resi: "AJ0954283990", orderRef: "TK-88120347", channelId: 93n },
  { id: 103n, resi: "", orderRef: "", channelId: 0n },
];

export const ARowPerOrder: Story = {
  args: { orders: ORDERS, testId: "story-confirm" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = canvas.getByTestId("story-confirm-orders");
    await expect(within(list).getAllByTestId(/^story-confirm-order-/)).toHaveLength(3);
    await expect(canvas.getByTestId("story-confirm-awb-101")).toHaveTextContent("JP0962959299");
    await expect(canvas.getByTestId("story-confirm-ref-101")).toHaveTextContent("SP-2409-8841");
    await waitFor(() => expect(within(canvas.getByTestId("story-confirm-courier-101")).getByText("JNE")).toBeVisible());
    // No resi: the order's own number; no Order ID: a dash; no courier: nothing.
    await expect(canvas.getByTestId("story-confirm-order-103")).toHaveTextContent("#103");
    await expect(canvas.queryByTestId("story-confirm-awb-103")).toBeNull();
    await expect(canvas.queryByTestId("story-confirm-ref-103")).toBeNull();
    await expect(canvas.getByTestId("story-confirm-courier-103")).toBeEmptyDOMElement();
  },
};

/** EVERY ORDER ID STARTS ON ONE LINE — and every courier's badge — however wide each row's badge is. */
export const TheColumnsLineUp: Story = {
  args: {
    orders: [
      { id: 201n, resi: "JT1234567890", orderRef: "PRINT3", channelId: 92n },
      { id: 202n, resi: "JP0962959299", orderRef: "PRINT2", channelId: 91n },
      { id: 203n, resi: "AJ0954283990", orderRef: "PICK02", channelId: 93n },
    ],
    testId: "story-confirm",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(within(canvas.getByTestId("story-confirm-courier-202")).getByText("JNE")).toBeVisible());
    const left = (id: string) => Math.round(canvas.getByTestId(id).getBoundingClientRect().left);
    const widths = ["201", "202", "203"].map((id) => canvas.getByTestId(`story-confirm-courier-${id}`).firstElementChild!.getBoundingClientRect().width);
    // The badges differ — the case that pushed a row's Order ID aside.
    await expect(new Set(widths.map(Math.round)).size).toBeGreaterThan(1);
    await expect(new Set(["201", "202", "203"].map((id) => left(`story-confirm-ref-${id}`))).size).toBe(1);
    await expect(new Set(["201", "202", "203"].map((id) => left(`story-confirm-courier-${id}`))).size).toBe(1);
  },
};

export const AShortListStaysTall: Story = {
  args: { orders: ORDERS.slice(0, 1), testId: "story-confirm" },
  play: async ({ canvasElement }) => {
    const list = within(canvasElement).getByTestId("story-confirm-orders");
    await expect(list.getBoundingClientRect().height).toBeGreaterThanOrEqual(150);
  },
};

export const StatusesAreBadges: Story = {
  args: { orders: [], testId: "story-confirm" },
  render: () => (
    <p data-testid="story-sentence">
      {withStatusBadges("2 orders at [[from]] will be changed to [[to]].", {
        from: OrderStatus.PENDING,
        to: OrderStatus.PROCESSED,
      })}
    </p>
  ),
  play: async ({ canvasElement }) => {
    const sentence = within(canvasElement).getByTestId("story-sentence");
    await expect(sentence.querySelector('[data-status-badge="from"]')).toHaveTextContent("To confirm");
    await expect(sentence.querySelector('[data-status-badge="to"]')).toHaveTextContent("Packing");
    await expect(sentence).not.toHaveTextContent("[[");
  },
};
