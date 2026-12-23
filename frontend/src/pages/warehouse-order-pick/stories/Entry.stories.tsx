import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, routedPage } from "../../../../.storybook/pageStory";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../../pick-queue/index";
import { WarehouseOrderPickPage } from "../index";
import { PICK_META } from "./kit";

// THE PICK PAGE — the ways in, and Back (the-pick-page-takes-any-number-of-orders): the list's Ambil Pesanan with the
// ticked Dikonfirmasi orders, a row's Ambil Pesanan with its one order, and Scan Label at the order's own address.
// The list and the pick page are mounted for real.

const routes = () => [
  { path: "/warehouse-orders", element: <><PickQueuePage /><LocationProbe hidden /></> },
  { path: "/warehouse-orders/pick", element: <WarehouseOrderPickPage /> },
  { path: "/warehouse-orders/:orderId", element: <WarehouseOrderPickPage /> },
];

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
const AtConfirmedTab = routedPage(routes(), "/warehouse-orders?step=confirm");

const meta = {
  title: "Pages/Warehouse/Orders/Pick/Entry",
  ...PICK_META,
  beforeEach: asTeam(11n),
  render: () => <AtConfirmedTab />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The row of an order on the list — a table row on a desktop canvas, a block on a phone. */
async function rowOf(canvasElement: HTMLElement, id: bigint) {
  const canvas = within(canvasElement);
  return waitFor(() => canvas.queryByTestId(`pick-queue-row-${id}`) ?? canvas.getByTestId(`pick-queue-block-${id}`), {
    timeout: 4000,
  });
}

async function tick(canvasElement: HTMLElement, id: bigint) {
  await rowOf(canvasElement, id);
  await userEvent.click(within(within(canvasElement).getByTestId(`pick-queue-select-${id}`)).getByRole("checkbox", { hidden: true }));
}

// AMBIL PESANAN — the ticked Dikonfirmasi orders land on the one pick page, in the list's order; Back is the list on the
// tab it was on.
export const FromTheBar: Story = {
  name: "From the bar",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await tick(canvasElement, 103n);
    await tick(canvasElement, 104n);
    await userEvent.click(canvas.getByTestId("pick-queue-bulk-pick-list"));

    await waitFor(() => expect(canvas.getByTestId("pick-order-page")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("pick-details-orders")).toHaveTextContent("2");
    await expect(canvas.getByTestId("pick-order-row-103")).toBeInTheDocument();
    await expect(canvas.getByTestId("pick-order-row-104")).toBeInTheDocument();

    await userEvent.click(canvas.getByTestId("pick-order-back"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("step=confirm"));
  },
};

// A ROW'S BUKA DAFTAR AMBIL — the pick page with that one order.
export const FromARowsMenu: Story = {
  name: "From a row's menu",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await rowOf(canvasElement, 103n);
    await userEvent.click(canvas.getByTestId("pick-queue-actions-103"));
    const item = await screen.findByTestId("pick-queue-open-103");
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);

    await waitFor(() => expect(canvas.getByTestId("pick-order-page")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("pick-details-orders")).toHaveTextContent("1");
    await expect(canvas.getByTestId("pick-order-row-103")).toBeInTheDocument();
  },
};
