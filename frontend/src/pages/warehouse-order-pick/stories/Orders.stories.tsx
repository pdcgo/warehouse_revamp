import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { statusChangeScenario, withOrderStatus } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { toaster } from "../../../components/feedback/Toaster";
import { countIs } from "../../../features/picking/pickCountStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { userEvent } from "../../../lib/userEventStory";
import { At103, PICK_META, WITH_101_CONFIRMED, loaded, scan } from "./kit";

// THE PICK PAGE — the orders: Order ID, resi, and fulfilled or not; a box once fulfilled; the list's two buttons mark the
// ticked ones Pengemasan, or Selesai dikemas in one go (checked-orders-are-marked-picked,
// picked-stands-between-confirmed-and-packed). The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Pick/Orders",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ORDER ID, RESI, FULFILLED OR NOT — nothing else, in the order the orders were chosen: the number the marketplace gives
// it, its resi under it, and Menunggu · Sebagian · Diambil at the right (a-pick-card-shows-asked-and-scanned).
export const TheOrders: Story = {
  name: "The orders",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const rows = [...canvas.getByTestId("pick-orders").querySelectorAll<HTMLElement>('[data-testid^="pick-order-row-"]')].map(
      (el) => el.dataset.testid,
    );
    await expect(rows).toEqual(["pick-order-row-101", "pick-order-row-103", "pick-order-row-104"]);
    await expect(canvas.getByTestId("pick-order-open-101")).toHaveTextContent(/^SP-2409-8841$/);
    await expect(canvas.getByTestId("pick-order-awb-101")).toHaveTextContent(/^AWB \S+/);
    await expect(canvas.getByTestId("pick-order-state-101")).toHaveTextContent("Waiting");
    await expect(canvas.getByTestId("pick-order-row-101")).not.toHaveTextContent("Melati");
  },
};

// AN ORDER IS FULFILLED BY ITS OWN PRODUCTS — scans go to the first order still short, in the list's order: Kaos Polos
// Putih and Topi Rajut are 101's alone, Kaos Polos Hitam's first two its too, the next 103's.
export const ScansGoToTheFirstOrderShort: Story = {
  name: "Scans fill the first order",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await scan("KPH-M");
    await waitFor(() => expect(canvas.getByTestId("pick-order-state-101")).toHaveTextContent("Partial"));
    for (const code of ["KPH-M", "KPP-L", "TOP-01"]) await scan(code);
    await waitFor(() => expect(canvas.getByTestId("pick-order-row-101")).toHaveAttribute("data-fulfilled", "true"));
    await expect(canvas.getByTestId("pick-order-state-101")).toHaveTextContent("Picked");
    await expect(canvas.getByTestId("pick-order-state-103")).toHaveTextContent("Waiting");

    // By resi, the same count: 101's four, none of 103's yet.
    await userEvent.click(canvas.getByTestId("pick-view-awb"));
    await waitFor(() => expect(canvas.getByTestId("pick-awb-count-101")).toHaveTextContent(/^4 \/ 4 items$/));
    await countIs(canvas.getByTestId("pick-awb-line-count-103-301"), 0, 1);

    await scan("KPH-M");
    await waitFor(() => expect(canvas.getByTestId("pick-order-row-103")).toHaveAttribute("data-fulfilled", "true"));
    await countIs(canvas.getByTestId("pick-awb-line-count-103-301"), 1, 1);
  },
};

// A BOX ONCE FULFILLED, AND THE LIST'S BUTTON UNDER IT — 101's box is off until 101 is
// fulfilled; ticked, the button says how many and moves that order alone in one OrderStatusChange; 103 and 104 stay.
export const ATickedOrderIsMarkedPicked: Story = {
  name: "Tick and mark",
  beforeEach: () => {
    toaster.remove();
    asTeam(11n)();
    WITH_101_CONFIRMED();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const box = canvas.getByTestId("pick-order-check-101");
    const button = canvas.getByTestId("pick-order-set-packed");

    await expect(box).toHaveAttribute("data-disabled");
    await expect(button).toBeDisabled();
    // Under the list, not in its head.
    await expect(button.getBoundingClientRect().top).toBeGreaterThan(
      canvas.getByTestId("pick-order-row-104").getBoundingClientRect().bottom - 1,
    );

    for (const code of ["KPH-M", "KPH-M", "KPP-L", "TOP-01"]) await scan(code);
    await waitFor(() => expect(box).not.toHaveAttribute("data-disabled"));
    await expect(canvas.getByTestId("pick-order-check-103")).toHaveAttribute("data-disabled");

    await userEvent.click(box);
    await waitFor(() => expect(button).toHaveTextContent(/^Packed1$/));
    await userEvent.click(button);

    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual({ teamId: 11n, orderIds: [101n], to: OrderStatus.PACKED });
    await toastSays("1 order marked packed");
  },
};

// OR ONLY PICKED — the goods go to the packing table, and the packing is done there: the other button marks the ticked order
// Pengemasan.
export const ATickedOrderIsMarkedForPacking: Story = {
  name: "Tick and mark — picked, to be packed later",
  beforeEach: () => toaster.remove(),
  render: () => <At103 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await scan("KPH-M");
    await waitFor(() => expect(canvas.getByTestId("pick-order-check-103")).not.toHaveAttribute("data-disabled"));
    await userEvent.click(canvas.getByTestId("pick-order-check-103"));
    await waitFor(() => expect(canvas.getByTestId("pick-order-set-picked")).toHaveTextContent(/^Picked1$/));
    await userEvent.click(canvas.getByTestId("pick-order-set-picked"));

    await waitFor(() => expect(statusChangeScenario.calls).toEqual([{ teamId: 11n, orderIds: [103n], to: OrderStatus.PICKED }]));
    await toastSays("1 order picked, on to Packing");
  },
};

// ONE ALREADY PENGEMASAN IS ONLY PACKED — no button to mark it picked again.
export const APickedOrderIsOnlyPacked: Story = {
  name: "Picked already — only packed",
  beforeEach: withOrderStatus(103n, OrderStatus.PICKED),
  render: () => <At103 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(await canvas.findByTestId("pick-order-set-packed")).toBeInTheDocument();
    await expect(canvas.queryByTestId("pick-order-set-picked")).toBeNull();
  },
};

// SOMEBODY ELSE PICKED IT FIRST — two crew at one order: marking it says the status this pick read it at, so the second is
// refused, with where the order is now, instead of taking its goods off the racks twice. Ticked and marked again, it goes
// through.
export const SomebodyPickedItFirst: Story = {
  name: "Somebody else picked it first",
  beforeEach: () => toaster.remove(),
  render: () => <At103 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await scan("KPH-M");
    await waitFor(() => expect(canvas.getByTestId("pick-order-check-103")).not.toHaveAttribute("data-disabled"));
    await userEvent.click(canvas.getByTestId("pick-order-check-103"));
    withOrderStatus(103n, OrderStatus.PICKED)();
    await userEvent.click(canvas.getByTestId("pick-order-set-packed"));
    await toastSays(/now Packing — it changed since you opened it/);

    // The refused order let go of its tick; it is still in the walk.
    await waitFor(() => expect(canvas.getByTestId("pick-order-set-packed")).toBeDisabled());
    await userEvent.click(canvas.getByTestId("pick-order-check-103"));
    await waitFor(() => expect(canvas.getByTestId("pick-order-set-packed")).toBeEnabled());
    await userEvent.click(canvas.getByTestId("pick-order-set-packed"));
    await toastSays("1 order marked packed");
  },
};

// TICK EVERY FULFILLED ORDER AT ONCE — the head of the list ticks them all; one button moves them together.
export const TickEveryFulfilledOrder: Story = {
  name: "Tick all fulfilled",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const pid of ["301", "302", "303"]) await userEvent.click(canvas.getByTestId(`pick-line-fill-${pid}`));
    await userEvent.click(await canvas.findByTestId("pick-order-check-all"));
    await waitFor(() => expect(canvas.getByTestId("pick-order-set-packed")).toHaveTextContent(/^Packed3$/));

    await userEvent.click(canvas.getByTestId("pick-order-set-packed"));
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]!.orderIds).toEqual([101n, 103n, 104n]);
  },
};

// AN ORDER'S NUMBER OPENS ITS PAGE — with the way back to this pick.
export const TheNumberOpensTheOrder: Story = {
  name: "Number opens the order",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("pick-order-open-103"));
    const page = await canvas.findByTestId("at-order-page");
    await expect(page).toHaveAttribute("data-path", "/warehouse-orders/103/detail");
    await expect(page).toHaveAttribute("data-from", "/warehouse-orders/pick?ids=101,103,104");
  },
};
