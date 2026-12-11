import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { PickQueuePage } from "../../pick-queue/index";
import { WarehouseOrderPickPage } from "../../warehouse-order-pick/index";
import { WarehouseOrderDetailPage } from "../index";
import { WAREHOUSE_ORDER_DETAIL_META } from "./kit";

// THE WAREHOUSE'S ORDER PAGE — the ways in (the-warehouse-order-has-its-own-page): a row of the list (owner: *"dari order
// klik langsung buka detail saja"*, the-pick-page-takes-any-number-of-orders), and an order on the pick page. Each way back
// returns where it was opened. The list, the pick page and this page are mounted for real.

const routes = () => [
  { path: "/outbound/warehouse-orders", element: <PickQueuePage /> },
  { path: "/outbound/warehouse-orders/pick", element: <WarehouseOrderPickPage /> },
  { path: "/outbound/warehouse-orders/:orderId/detail", element: <WarehouseOrderDetailPage /> },
];

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
const AtTheList = routedPage(routes(), "/outbound/warehouse-orders?step=toConfirm");
const AtThePickPage = routedPage(routes(), "/outbound/warehouse-orders/pick?ids=103");

const meta = {
  title: "Pages/Warehouse/Outbound/Orders/Detail/Entry",
  ...WAREHOUSE_ORDER_DETAIL_META,
  beforeEach: asTeam(11n),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// FROM THE LIST — a row opens the order's page; its back returns to the list on the tab it was on.
export const FromARow: Story = {
  name: "From a row",
  render: () => <AtTheList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const row = await waitFor(
      () => canvas.queryByTestId("pick-queue-row-101") ?? canvas.getByTestId("pick-queue-block-101"),
      { timeout: 4000 },
    );
    await userEvent.click(within(row).getAllByText(/Toko Melati|Eko/)[0]!);

    await waitFor(() => expect(canvas.getByTestId("warehouse-order-page")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("warehouse-order-title")).toHaveTextContent("101");

    await userEvent.click(canvas.getByTestId("warehouse-order-back"));
    await waitFor(() => expect(canvas.getByTestId("pick-tab-toConfirm")).toBeInTheDocument(), { timeout: 4000 });
  },
};

// FROM THE PICK PAGE — an order's number under *Pesanan* opens its page; its *Pick Order* goes back the other way.
export const FromThePickPage: Story = {
  name: "From the pick page",
  render: () => <AtThePickPage />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("pick-order-open-103", {}, { timeout: 4000 }));
    await waitFor(() => expect(canvas.getByTestId("warehouse-order-page")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("warehouse-order-title")).toHaveTextContent("103");

    await userEvent.click(canvas.getByTestId("warehouse-order-open-pick"));
    await waitFor(() => expect(canvas.getByTestId("pick-list-table")).toBeVisible(), { timeout: 4000 });
  },
};
