import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../../pick-queue/index";
import { WarehouseOrderPickPage } from "../../warehouse-order-pick/index";
import { WarehouseOrderDetailPage } from "../index";
import { WAREHOUSE_ORDER_DETAIL_META } from "./kit";

// THE WAREHOUSE'S ORDER PAGE — the ways in (the-warehouse-order-has-its-own-page): a row's #id on the list
// (a-click-on-a-row-ticks-it-and-its-id-opens-it), and an order on the pick page. Each way back returns where it was
// opened. The list, the pick page and this page are mounted for real.

const routes = () => [
  { path: "/warehouse-orders", element: <PickQueuePage /> },
  { path: "/warehouse-orders/pick", element: <WarehouseOrderPickPage /> },
  { path: "/warehouse-orders/:orderId/detail", element: <WarehouseOrderDetailPage /> },
];

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
const AtTheList = routedPage(routes(), "/warehouse-orders?step=toConfirm");
const AtThePickPage = routedPage(routes(), "/warehouse-orders/pick?ids=103");

const meta = {
  title: "Pages/Warehouse/Orders/Detail/Entry",
  ...WAREHOUSE_ORDER_DETAIL_META,
  beforeEach: asTeam(11n),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// FROM THE LIST — a row's #id opens the order's page; its back returns to the list on the tab it was on.
export const FromARow: Story = {
  name: "From a row's #id",
  render: () => <AtTheList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await drawn(canvasElement, "pick-queue-open-detail-101"));

    await waitFor(() => expect(canvas.getByTestId("warehouse-order-page")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("warehouse-order-title")).toHaveTextContent("101");

    await userEvent.click(canvas.getByTestId("warehouse-order-back"));
    await waitFor(() => expect(canvas.getByTestId("pick-tab-toConfirm")).toBeInTheDocument(), { timeout: 4000 });
  },
};

// FROM THE PICK PAGE — an order's number under *Pesanan* opens its page; its *Pick Order* opens the pick over it.
export const FromThePickPage: Story = {
  name: "From the pick page",
  render: () => <AtThePickPage />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("pick-order-open-103", {}, { timeout: 4000 }));
    await waitFor(() => expect(canvas.getByTestId("warehouse-order-page")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("warehouse-order-title")).toHaveTextContent("103");

    await userEvent.click(canvas.getByTestId("warehouse-order-open-pick"));
    await drawn(await screen.findByTestId("order-pick-dialog", {}, { timeout: 5000 }), "pick-list-table");
    await expect(canvas.getByTestId("warehouse-order-page")).toBeInTheDocument();
  },
};
