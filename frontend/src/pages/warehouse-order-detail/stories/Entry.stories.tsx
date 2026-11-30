import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { PickOrderPage } from "../../pick-order/index";
import { PickQueuePage } from "../../pick-queue/index";
import { WarehouseOrderDetailPage } from "../index";
import { WAREHOUSE_ORDER_DETAIL_META } from "./kit";

// THE WAREHOUSE'S ORDER PAGE — the two ways in (the-warehouse-order-has-its-own-page): a list row's ⋯ *Order Detail*, and
// the pick page's header. A row's own click still opens the pick page — the crew's work. Each way back returns where it
// was opened. The list, the pick page and this page are mounted for real.

const routes = () => [
  { path: "/warehouse-orders", element: <PickQueuePage /> },
  { path: "/warehouse-orders/:orderId", element: <PickOrderPage /> },
  { path: "/warehouse-orders/:orderId/detail", element: <WarehouseOrderDetailPage /> },
];

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
const AtTheList = routedPage(routes(), "/warehouse-orders?step=toConfirm");
const AtThePickPage = routedPage(routes(), "/warehouse-orders/101");

const meta = {
  title: "Pages/Warehouse Order/Detail/Entry",
  ...WAREHOUSE_ORDER_DETAIL_META,
  beforeEach: asTeam(11n),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// FROM THE LIST — a row's ⋯ *Order Detail* opens the order's page; its back returns to the list on the tab it was on.
export const FromARowsMenu: Story = {
  name: "From a row's menu",
  render: () => <AtTheList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("pick-queue-actions-101")).toBeInTheDocument(), { timeout: 4000 });
    await userEvent.click(canvas.getByTestId("pick-queue-actions-101"));
    const item = await screen.findByTestId("pick-queue-detail-101");
    await waitFor(() => expect(item).toBeVisible());
    await expect(item).toHaveTextContent("Order Detail");
    await userEvent.click(item);

    await expect(await canvas.findByTestId("warehouse-order-page", {}, { timeout: 4000 })).toBeVisible();
    await expect(canvas.getByTestId("warehouse-order-title")).toHaveTextContent("101");

    await userEvent.click(canvas.getByTestId("warehouse-order-back"));
    await waitFor(() => expect(canvas.getByTestId("pick-queue-actions-101")).toBeInTheDocument(), { timeout: 4000 });
  },
};

// FROM THE PICK PAGE — *Order Detail* in its header, a read, so a monitor has it too; this page's *Open Pick List* goes
// back the other way.
export const FromThePickPage: Story = {
  name: "From the pick page",
  render: () => <AtThePickPage />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("pick-order-detail", {}, { timeout: 4000 }));
    await expect(await canvas.findByTestId("warehouse-order-page", {}, { timeout: 4000 })).toBeVisible();

    await userEvent.click(canvas.getByTestId("warehouse-order-open-pick"));
    await expect(await canvas.findByTestId("pick-list-table", {}, { timeout: 4000 })).toBeVisible();
  },
};
