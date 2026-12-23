import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { withReturnWarehouse } from "../../../../.storybook/returnConfigurationStub";
import { asAdminTeam, returnAcceptScenario, withOrderStatus, withOrdersInReturn } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { At101, At106, WAREHOUSE_ORDER_DETAIL_META, loaded } from "./kit";

// THE WAREHOUSE'S ORDER PAGE — what can be done from it. Two READS while the parcel is in the building — its pick list
// and its label — and the pick page's three for a parcel that came back or turned up, writers only. The page itself moves
// no step: confirming, picking and handing over stay on the list and the pick page. The page's stories are grouped by the
// part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Detail/Actions",
  ...WAREHOUSE_ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// OPEN PICK LIST → the one pick page with this order (the-pick-page-takes-any-number-of-orders), the way back here.
export const OpenPickListOpensThePickPage: Story = {
  name: "Pick Order",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-order-open-pick"));
    await canvas.findByTestId("at-pick-page");
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?ids=101");
  },
};

// PRINT LABEL → the print page with this one order (a-rows-print-label-opens-the-print-page): the same page, switches and
// rules as the list's — opening it prints and moves nothing.
export const PrintLabelOpensThePrintPage: Story = {
  name: "Print Label",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-order-print"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("?ids=101"));
  },
};

// ONCE THE PARCEL HAS LEFT, NOTHING OF THE BUILDING'S IS LEFT TO DO — no pick list, no label, no step: 106 is handed over.
export const AHandedOverOrderOffersNoPickOrPrint: Story = {
  name: "Handed over: no pick, no print",
  render: () => <At106 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("warehouse-order-open-pick")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-order-print")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-order-accept-return")).toBeNull();
  },
};

// A RETURN'S ONE STEP IS THE ACCEPT (the-return-accept-page-is-accepted) — 101 read in `return`: Accept Return opens its
// page, and opening it accepts nothing.
export const AReturnOpensTheAcceptPage: Story = {
  name: "Return: Accept Return",
  beforeEach: () => {
    asTeam(11n)();
    withOrdersInReturn(101n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("warehouse-order-open-pick")).toBeNull();
    await userEvent.click(canvas.getByTestId("warehouse-order-accept-return"));
    await canvas.findByTestId("at-return-accept");
    await expect(returnAcceptScenario.calls).toBe(0);
  },
};

// …ONLY AT THE RETURN WAREHOUSE (only-the-return-warehouse-accepts-a-return): Gudang Pusat shipped 101, but Toko Melati's
// returns go to Gudang Cabang — no Accept Return here, as Retur's row offers no Terima (`acceptsReturnHere`). The same
// page at the return's own address: Pages/Warehouse/Inbound/Returns/Detail/Accept.
export const AReturnBoundElsewhereHasNoAccept: Story = {
  name: "Return bound elsewhere: no Accept Return",
  beforeEach: () => {
    asTeam(11n)();
    withOrdersInReturn(101n)();
    withReturnWarehouse(12n, 14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await canvas.findByTestId("warehouse-order-return-panel");
    await expect(canvas.queryByTestId("warehouse-order-accept-return")).toBeNull();
  },
};

// FORCE RETURN (a-return-is-received-by-search-then-forced) — a shipped order whose parcel is back in hand: confirmed in the
// owner's words, the order re-reads in `return`, and Accept Return takes its place.
export const ForceReturnThenAccept: Story = {
  name: "Shipped: Force Return",
  beforeEach: () => {
    asTeam(11n)();
    withOrderStatus(106n, OrderStatus.SHIPPED)();
  },
  render: () => <At106 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-order-force-return"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    await waitFor(() => expect(canvas.getByTestId("warehouse-order-accept-return")).toBeInTheDocument(), { timeout: 4000 });
    await expect(canvas.queryByTestId("warehouse-order-force-return")).toBeNull();
  },
};

// A LOST ORDER'S PARCEL TURNED UP HERE (a-found-lost-parcel-is-a-found-stock-in) — Report Found opens prefilled with the
// order's lines; the order stays lost.
export const ALostParcelIsReportedFound: Story = {
  name: "Lost: Report Found",
  beforeEach: () => {
    asTeam(11n)();
    withOrderStatus(106n, OrderStatus.LOST)();
  },
  render: () => <At106 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-order-report-found"));
    const box = await screen.findByTestId("report-found-order-dialog");
    await waitFor(() => expect(box).toBeVisible());
    await expect(box).toHaveTextContent("Report Found from Order #106");
  },
};

// THE ADMIN TEAM MONITORS, READ-ONLY (monitoring-keeps-what-only-reads) — the pick list and the label are reads and stay;
// the notes box is a write and goes.
export const AMonitorKeepsTheReads: Story = {
  name: "Monitor: reads only",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(11n)();
  },
  render: () => <At101 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("warehouse-order-open-pick")).toBeVisible();
    await expect(canvas.getByTestId("warehouse-order-print")).toBeVisible();
    await expect(within(canvas.getByTestId("warehouse-order-notes-panel")).queryByTestId("notes-composer")).toBeNull();
  },
};

// …and a monitor offered a return has nothing to press: the accept is a write.
export const AMonitorAcceptsNoReturn: Story = {
  name: "Monitor: no accept",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(11n)();
    withOrdersInReturn(101n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("warehouse-order-accept-return")).toBeNull();
  },
};
