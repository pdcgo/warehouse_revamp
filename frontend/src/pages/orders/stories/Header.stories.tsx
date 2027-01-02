import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asAdminTeam, orderExportScenario } from "../../../../.storybook/sessionScenario";
import { toastSays } from "../../../components/feedback/toastStory";
import { OrderExportView } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { ORDERS_META, OWN } from "./kit";

// THE HEADER — what the list is, and its acts: Export and New Order.
const meta = {
  title: "Pages/Selling/Orders/List/Header",
  ...ORDERS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// The header says what the list is — no team badge, the switcher names the team — and New Order opens the form.
export const TheHeaderOffersANewOrder: Story = {
  name: "New Order",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("orders-subtitle", {}, { timeout: 4000 })).toHaveTextContent(
      "Orders from this team's shops, sent by the warehouse to the buyer.",
    );
    // No Import: the marketplace's file is read on the settlement's own page (the-order-list-has-no-import).
    await expect(canvas.queryByTestId("orders-import")).toBeNull();

    await userEvent.click(canvas.getByTestId("open-create-order"));
    await waitFor(() => expect(screen.getByTestId("at-order-create")).toBeInTheDocument());
  },
};

// THE LIST AS A FILE (one-export-is-the-list-as-a-file): Export sends the list's own tab in the seller's columns, and
// says when the file is on its way.
export const ExportSendsTheListAsAFile: Story = {
  name: "Export",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId(`order-row-${OWN[0]!.id}`)).toBeInTheDocument());
    await userEvent.click(canvas.getByTestId("orders-export"));

    await toastSays("Export ready — the file is downloading");

    const asked = orderExportScenario.last!;
    await expect(asked.view).toBe(OrderExportView.SELLER);
    await expect(asked.orderIds).toHaveLength(0);
    await expect(asked.rows).toBe(OWN.length);
  },
};

// the-admin-team-monitors-read-only — the admin team READING Toko Melati's orders: every row, and neither
// header action — New Order (the form entry) and Export, which stores a file. The rows still open.
export const MonitoringOffersNoWrite: Story = {
  name: "Monitoring · no write",
  beforeEach: asAdminTeam(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId(`order-row-${OWN[0]!.id}`)).toBeInTheDocument(), { timeout: 4000 });
    await expect(canvas.queryByTestId("open-create-order")).toBeNull();
    await expect(canvas.queryByTestId("orders-export")).toBeNull();
    await expect(canvas.queryByTestId("orders-actions")).toBeNull();
  },
};
