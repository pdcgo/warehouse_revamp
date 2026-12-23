import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { statusChangeScenario } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { userEvent } from "../../../lib/userEventStory";
import { PICK_META, WITH_101_CONFIRMED, loaded, scan } from "./kit";

// THE PICK PAGE — the orders: id, AWB, and fulfilled or not; a box once fulfilled; the list's button marks the ticked
// ones picked (checked-orders-are-marked-picked). The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Pick/Orders",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ID, AWB, FULFILLED OR NOT — nothing else (owner: *"data penting order cuma id, awb, dan produk yang sudah dipilih
// memenuhi permintaan atau belum"*), in the order the orders were chosen. The count stands over its state, as a product
// card's does — one way to say Menunggu · Sebagian · Diambil on the whole page.
export const TheOrders: Story = {
  name: "The orders",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const rows = [...canvas.getByTestId("pick-orders").querySelectorAll<HTMLElement>('[data-testid^="pick-order-row-"]')].map(
      (el) => el.dataset.testid,
    );
    await expect(rows).toEqual(["pick-order-row-101", "pick-order-row-103", "pick-order-row-104"]);
    await expect(canvas.getByTestId("pick-order-open-101")).toHaveTextContent("Order #101");
    await expect(canvas.getByTestId("pick-order-awb-101")).toHaveTextContent(/^AWB \S+/);
    await expect(canvas.getByTestId("pick-order-count-101")).toHaveTextContent(/^0 \/ 4$/);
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
    await expect(canvas.getByTestId("pick-order-count-101")).toHaveTextContent(/^4 \/ 4$/);
    await expect(canvas.getByTestId("pick-order-count-103")).toHaveTextContent(/^0 \/ 1$/);
    await expect(canvas.getByTestId("pick-order-state-103")).toHaveTextContent("Waiting");

    await scan("KPH-M");
    await waitFor(() => expect(canvas.getByTestId("pick-order-row-103")).toHaveAttribute("data-fulfilled", "true"));
  },
};

// A BOX ONCE FULFILLED, AND THE LIST'S BUTTON UNDER IT (owner: *"tandai sudah diambil gunakan checkbox di tiap list
// ordernya dan actionnya list order tersebut"*, then *"kasih di bawah saja, jelek di atas"*) — 101's box is off until 101 is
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
