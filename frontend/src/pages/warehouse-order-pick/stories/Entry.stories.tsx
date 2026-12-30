import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { layerHears } from "../../../components/chrome/layerStory";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../../pick-queue/index";
import { WarehouseOrderPickPage } from "../index";
import { PICK_META } from "./kit";

// THE PICK — the ways in and out (ambil-pesanan-is-a-dialog-and-its-page-stays): the list's *Ambil & Kemas*, for the ticked
// Pengambilan orders or for a row's one, opens it as a dialog over the list — the page's very body; the page itself keeps its
// address. The list and the pick are mounted for real.

const routes = () => [
  { path: "/warehouse-orders", element: <><PickQueuePage /><LocationProbe hidden /></> },
  { path: "/warehouse-orders/pick", element: <WarehouseOrderPickPage /> },
  marker("/warehouse-orders/:orderId/detail", "at-order-page"),
];

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
const AtConfirmedTab = routedPage(routes(), "/warehouse-orders?step=confirm");
const AtThePage = routedPage(routes(), {
  pathname: "/warehouse-orders/pick",
  search: "?ids=103,104",
  state: { from: "/warehouse-orders?step=confirm" },
});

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

/** The pick, open over the list. */
async function thePick() {
  const dialog = await screen.findByTestId("order-pick-dialog", {}, { timeout: 5000 });
  await drawn(dialog, "pick-details-orders");
  return within(dialog);
}

// AMBIL & KEMAS FOR THE TICKED ORDERS — in the list's order, one count over them all. The dialog is nearly the screen's
// height, its title the pick's, no title row or Back of the page's in it. A click outside leaves it — what was counted
// lives in it; Esc and its × close it, the list still on its tab.
export const FromTheBar: Story = {
  name: "From the bar",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await tick(canvasElement, 103n);
    await tick(canvasElement, 104n);
    await userEvent.click(canvas.getByTestId("pick-queue-bulk-move"));
    const box = await screen.findByTestId("pick-queue-bulk-pick");
    await layerHears(box);
    await userEvent.click(box);

    const pick = await thePick();
    await expect(pick.getByTestId("pick-details-orders")).toHaveTextContent("2");
    await expect(pick.getByTestId("pick-order-row-103")).toBeInTheDocument();
    await expect(pick.getByTestId("pick-order-row-104")).toBeInTheDocument();
    await expect(pick.queryByTestId("pick-order-back")).toBeNull();
    const dialog = screen.getByTestId("order-pick-dialog");
    await waitFor(() => expect(dialog.getBoundingClientRect().height).toBeGreaterThan(window.innerHeight * 0.95));

    const outside = dialog.parentElement!;
    await fireEvent.pointerDown(outside, { button: 0 });
    await fireEvent.click(outside);
    await new Promise((r) => setTimeout(r, 300));
    await expect(dialog).toBeVisible();

    await userEvent.click(screen.getByTestId("order-pick-dialog-close"));
    await waitFor(() => expect(screen.queryByTestId("order-pick-dialog")).toBeNull());
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("step=confirm");
    await expect(canvas.getByTestId("pick-queue-row-103")).toBeVisible();
  },
};

// A ROW'S AMBIL & KEMAS — the pick with that one order; Esc closes it. An order's number in it opens the order's page, the
// dialog gone.
export const FromARowsMenu: Story = {
  name: "From a row's menu",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await rowOf(canvasElement, 103n);
    await userEvent.click(canvas.getByTestId("pick-queue-actions-103"));
    const item = await screen.findByTestId("pick-queue-open-103");
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);

    const pick = await thePick();
    await expect(pick.getByTestId("pick-details-orders")).toHaveTextContent("1");

    await userEvent.click(pick.getByTestId("pick-order-open-103"));
    await canvas.findByTestId("at-order-page", {}, { timeout: 4000 });
    await waitFor(() => expect(screen.queryByTestId("order-pick-dialog")).toBeNull());
  },
};

// THE PAGE STAYS — at its own address, with its title and its Back, which is the list on the tab it was on.
export const AtItsOwnAddress: Story = {
  name: "At its own address",
  render: () => <AtThePage />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await drawn(canvasElement, "pick-order-title");
    await expect(canvas.getByTestId("pick-details-orders")).toHaveTextContent("2");
    await expect(screen.queryByTestId("order-pick-dialog")).toBeNull();

    await userEvent.click(canvas.getByTestId("pick-order-back"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("step=confirm"));
  },
};
