import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asPlatformOnly, receiptUpdateScenario, statusChangeScenario } from "../../../../.storybook/sessionScenario";
import { openRowSheet, pickRowMenuItem } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { OrdersPage } from "../index";

// THE SELLER'S ORDER LIST, FROM THE ROOT TEAM (root-manages-every-teams-orders-from-the-root-team). Root and the
// Administrator read every team's orders here, and each row's ⋯ menu (#208) offers that order's SELLING
// actions — sent as the row's own selling team, never as the root team (whose id finds no order: the server's write lookup is scoped to the
// order's two ends). Each write is an override, badged *by Root team* on the order's timeline.
//
// The scene: Root, a member of the root team only; Toko Melati's 106 (shipping) and Toko Kenanga's 110 (pending).

const routes = [{ path: "/orders", element: <OrdersPage /> }, marker("/orders/:orderId", "at-order-detail")];

const AtShipping = routedPage(routes, "/orders?status=shipping");
const AtPending = routedPage(routes, "/orders?status=pending");

const meta = {
  title: "Pages/Selling/Orders/List/RootTeam",
  component: OrdersPage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen" },
  beforeEach: () => {
    toaster.remove();
    asPlatformOnly(Role.ROOT, [])();
    asTeam(1n)();
  },
  render: () => <AtShipping />,
} satisfies Meta<typeof OrdersPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A row's move goes out as the ROW's selling team — Melati's 106 as team 12, from the root team (1): its ⋯, *Jadikan Dikirim*. */
export const RootTeamMovesARowAsItsTeam: Story = {
  name: "Root team: a row's move goes as its team",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const menu = await openRowSheet(await canvas.findByTestId("order-actions-106", {}, { timeout: 4000 }), "order-menu-106");
    await pickRowMenuItem(menu, "order-ship-106");
    // It asks first (jadikan-dikirim-and-selesaikan-order-confirm-first); the move goes on the yes.
    await screen.findByTestId("order-move-confirm", {}, { timeout: 3000 });
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual({ teamId: 12n, orderIds: [106n], to: OrderStatus.SHIPPED });
    // The stub moves an order only for one of its two ends — the root team's own id would have been refused.
    await toastSays("Order moved to Shipped");
  },
};

/** Another team's row on the same list: Kenanga's 110 is edited as team 13 — each row as its own team. */
export const RootTeamEditsAnotherTeamsRow: Story = {
  name: "Root team: Edit resi on another team's row",
  render: () => <AtPending />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const menu = await openRowSheet(await canvas.findByTestId("order-actions-110", {}, { timeout: 4000 }), "order-menu-110");
    await pickRowMenuItem(menu, "order-editReceipt-110");

    // The dialog reads the order as Kenanga too, and saves as Kenanga: the stub refuses any other team.
    const dialog = await screen.findByTestId("edit-receipt-dialog");
    const code = await within(dialog).findByTestId("edit-receipt-code");
    await userEvent.clear(code);
    await userEvent.type(code, "JNE-ROOT-110", { delay: 40 });
    await userEvent.click(within(dialog).getByTestId("edit-receipt-save"));

    await waitFor(() => expect(screen.queryByTestId("edit-receipt-dialog")).not.toBeInTheDocument());
    await expect(receiptUpdateScenario.last).toEqual({ orderId: 110n, receiptCode: "JNE-ROOT-110", documentId: undefined });
  },
};
