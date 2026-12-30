import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { withOrderStatus } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { AtElsewhere, AtNone, AtPendingOnly, AtWithPending, PICK_META, loaded, scan } from "./kit";

// THE PICK PAGE — the summary, the details beside it, and the pages with nothing to pick. The page's stories are grouped
// by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Pick/Summary",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// TOTAL, PICKED, REMAINING, UNPLACED — and nothing else (owner: *"summary isinya cuma total, picked hijau, remaining,
// unplaced warna merah atau kuning atau orange"*). Picked is green and follows the count; Unplaced — items with no rack to
// walk to, the unplaced pile and those no take recorded a rack for — is in the warning tone.
export const TheFourFigures: Story = {
  name: "Total, picked, remaining, unplaced",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const strip = canvas.getByTestId("pick-summary");

    const cards = [...strip.querySelectorAll<HTMLElement>('[data-testid$="-card"]')].map((el) => el.dataset.testid);
    await expect(cards).toEqual([
      "pick-summary-total-card",
      "pick-summary-picked-card",
      "pick-summary-remaining-card",
      "pick-summary-unplaced-card",
    ]);
    await expect(canvas.getByTestId("pick-summary-total")).toHaveTextContent("6");
    await expect(canvas.getByTestId("pick-summary-remaining")).toHaveTextContent("6");
    // Kaos Polos Putih on the unplaced pile, Topi Rajut with no recorded rack — in a colour, the total in none.
    const unplaced = canvas.getByTestId("pick-summary-unplaced");
    await expect(unplaced).toHaveTextContent("2");
    await expect(getComputedStyle(unplaced).color).not.toBe(getComputedStyle(canvas.getByTestId("pick-summary-total")).color);

    await scan("KPP-L");
    await expect(canvas.getByTestId("pick-summary-picked")).toHaveTextContent("1");
    await expect(canvas.getByTestId("pick-summary-remaining")).toHaveTextContent("5");
    await expect(getComputedStyle(canvas.getByTestId("pick-summary-picked")).color).not.toBe(
      getComputedStyle(canvas.getByTestId("pick-summary-remaining")).color,
    );
  },
};

// THE DETAILS, SMALL, BESIDE (owner: *"di kanan ada card kecil untuk detail lain, misal jumlah order, jumlah produk dan
// jumlah rak"*) — over the orders on the pick; the orders under it. Under a title of its own (owner: *"untuk count pesanan,
// produk, rak kasih judul"*).
export const TheDetailsBeside: Story = {
  name: "Details beside",
  globals: { viewport: { value: "desktop1600" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(within(canvas.getByTestId("pick-details")).getByRole("heading")).toHaveTextContent("Session Details");
    await expect(canvas.getByTestId("pick-details-orders")).toHaveTextContent("3");
    await expect(canvas.getByTestId("pick-details-products")).toHaveTextContent("3");
    await expect(canvas.getByTestId("pick-details-racks")).toHaveTextContent("3");
    const details = canvas.getByTestId("pick-details").getBoundingClientRect();
    const cards = canvas.getByTestId("pick-products").getBoundingClientRect();
    const orders = canvas.getByTestId("pick-orders-panel").getBoundingClientRect();
    await expect(details.left).toBeGreaterThan(cards.right - 1);
    await expect(orders.top).toBeGreaterThan(details.bottom - 1);
  },
};

// AN ORDER NOT CONFIRMED YET IS PICKED TOO — 102 still waits on the warehouse: its goods are on the walk and it has a box;
// marked, the server confirms it on the way (picked-stands-between-confirmed-and-packed).
export const AnOrderNotConfirmedIsPickedToo: Story = {
  name: "Not confirmed yet: picked too",
  render: () => <AtWithPending />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-details-orders")).toHaveTextContent("2");
    await expect(canvas.getByTestId("pick-order-check-102")).toBeInTheDocument();
    await expect(canvas.queryByTestId("pick-order-left-out-102")).toBeNull();
  },
};

// AN ORDER PAST THE PICK IS LISTED, AND LEFT OUT — 102, read Selesai dikemas: it is under the orders, saying so, with no
// box, and counts in no figure; 103 alone is picked.
export const AnOrderPackedAlreadyIsLeftOut: Story = {
  name: "Packed already: left out",
  beforeEach: withOrderStatus(102n, OrderStatus.PACKED),
  render: () => <AtWithPending />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-summary-total")).toHaveTextContent("1");
    await expect(canvas.getByTestId("pick-details-orders")).toHaveTextContent("1");
    await expect(canvas.getByTestId("pick-order-left-out-102")).toHaveTextContent("Not on this pick");
    await expect(canvas.queryByTestId("pick-order-check-102")).toBeNull();
    await expect(canvas.getByTestId("pick-order-check-103")).toBeInTheDocument();
  },
};

// NONE OF THEM STILL TO PICK — the orders are listed; the walk says there is nothing to pick, and there is no progress.
export const NothingToPick: Story = {
  name: "Nothing to pick",
  beforeEach: withOrderStatus(102n, OrderStatus.PACKED),
  render: () => <AtPendingOnly />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-nothing")).toHaveTextContent("Nothing to pick");
    await expect(canvas.queryByTestId("pick-progress")).toBeNull();
    await expect(canvas.getByTestId("pick-order-row-102")).toBeInTheDocument();
  },
};

// ANOTHER BUILDING'S ORDER is not answered — the page says there is no order to pick, with the way back to the list.
export const AnotherWarehousesOrder: Story = {
  name: "Another warehouse's order",
  render: () => <AtElsewhere />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const empty = await canvas.findByTestId("pick-order-empty", {}, { timeout: 4000 });
    await expect(empty).toHaveTextContent("No order to pick");
    await userEvent.click(canvas.getByTestId("pick-order-empty-back"));
    await canvas.findByTestId("at-warehouse-orders");
  },
};

// NO ORDERS ASKED — the page says how to choose some.
export const NoOrdersChosen: Story = {
  name: "No orders chosen",
  render: () => <AtNone />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("pick-order-empty", {}, { timeout: 4000 })).toHaveTextContent("No orders chosen");
  },
};
