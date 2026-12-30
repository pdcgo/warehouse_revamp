import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../.storybook/holdRpc";
import { withOrderStatus } from "../../../../.storybook/sessionScenario";
import { testsAt } from "../../../../.storybook/testViewport";
import { orderClient } from "../../../api/clients";
import { fillIn } from "../../../components/inputs/fillInStory";
import { userEvent } from "../../../lib/userEventStory";
import { HERE, LIST_META, NEW_HERE, PROCESSED_HERE, rowOf } from "./kit";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";

// THE WAREHOUSE'S ORDER LIST — the cards over the filters: what is still owed, all of it and per step
// (a-list-counts-the-statuses-still-open, the-warehouse-list-is-laid-out-as-the-restock-list).
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Summary",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// 105 is read Pengemasan, so every step has an order to count.
const countHere = (status: OrderStatus) => HERE.filter((order) => (order.id === 105n ? OrderStatus.PICKED : order.status) === status).length;
const OWED = {
  "to-confirm": countHere(OrderStatus.PENDING),
  "to-pick": countHere(OrderStatus.PROCESSED),
  "to-pack": countHere(OrderStatus.PICKED),
  "to-hand-over": countHere(OrderStatus.PACKED),
};

const cardsRead = (canvasElement: HTMLElement) =>
  waitFor(async () => {
    const canvas = within(canvasElement);
    for (const [card, count] of Object.entries({ open: Object.values(OWED).reduce((sum, n) => sum + n, 0), ...OWED })) {
      // The figure alone — the Pengemasan card carries a numbered mark beside its label.
      await expect(canvas.getByTestId(`warehouse-orders-stat-${card}-value`)).toHaveTextContent(new RegExp(`^${count}(?!\\d)`));
    }
  });

/**
 * THE CARDS COUNT WHAT WAITS — to confirm, to pick, to pack, to hand over, and the four together. They follow the Team filter alone:
 * the search and the tab narrow the rows and leave them, and ask the server nothing more. No tab carries a count.
 */
export const TheCardsCountWhatWaits: Story = {
  name: "What waits, whatever is being looked at",
  globals: testsAt("desktop1440"),
  beforeEach: () => {
    withOrderStatus(105n, OrderStatus.PICKED)();
    const spy = spyOn(orderClient, "orderStat");
    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await cardsRead(canvasElement);
    await expect(canvas.getByTestId("warehouse-orders-summary-caption")).toHaveTextContent("The team filter changes these figures.");
    await expect(canvasElement.querySelectorAll('[data-testid^="pick-tab-count-"]')).toHaveLength(0);
    const asked = callsOf(orderClient.orderStat).length;

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await rowOf(canvasElement, PROCESSED_HERE.id);
    await fillIn(canvas.getByTestId("warehouse-orders-search"), PROCESSED_HERE.orderExternalRefId!);
    await waitFor(() => expect(canvasElement.querySelectorAll("tr[data-row-id]")).toHaveLength(1));
    await cardsRead(canvasElement);
    await expect(callsOf(orderClient.orderStat)).toHaveLength(asked);
  },
};

/** ON A PHONE the cards fit the screen, none past its edge. */
export const OnAPhone: Story = {
  name: "Phone — the cards fit the screen",
  globals: { viewport: { value: "mobile2" } },
  beforeEach: withOrderStatus(105n, OrderStatus.PICKED),
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await cardsRead(canvasElement);
    for (const card of canvasElement.querySelectorAll('[data-testid^="warehouse-orders-stat-"]')) {
      await expect(card.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    }
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
