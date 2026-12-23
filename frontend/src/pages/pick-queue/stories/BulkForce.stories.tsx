import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { statusChangeScenario } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../index";
import { AtAll, WAREHOUSE, rowOf, setUp, tick, tr } from "./pickStationKit";
import { menuDialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";

// PAKSA DIKEMAS IN UBAH LANGKAH (backlog #182 — a-warehouse-may-force-an-order-to-picked-without-scanning: "*Ubah
// Langkah* for many ticked orders at once"; the-pick-station-prototype-is-accepted: "the station, the row popup and
// *Ubah Langkah* send it"). When every ticked order is Dikonfirmasi, the bar's Change Step offers *Paksa Dikemas*: one
// confirm saying how many and who, then ONE batch move sent `forced` — each order moved or refused with its reason. The
// plain move to Dikemas is never offered there (it is the scan's), nor in the row's ⋯ menu (../index.stories.tsx).
//
//   | story                          | what it pins                                                                  |
//   | ------------------------------ | ----------------------------------------------------------------------------- |
//   | ForcesTheTickedOrders          | one confirm (count, who), then one OrderStatusChange to packed sent `forced`  |
//   | AMixForcesTheDikemasOnly       | a ticked Perlu konfirmasi beside a Dikemas: forced is the Dikemas one, counted |

const meta = {
  title: "Pages/Warehouse/Orders/List/BulkForce",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: setUp,
  render: () => <AtAll />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;

const CONFIRMED_A = 103n;
const CONFIRMED_B = 104n;
const PENDING = 102n;

/** UBAH LANGKAH → PAKSA DIKEMAS for two ticked Dikonfirmasi orders: one confirm, then one batch sent forced. */
export const ForcesTheTickedOrders: Story = {
  name: "Forces the ticked orders",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await tick(canvasElement, CONFIRMED_A);
    await tick(canvasElement, CONFIRMED_B);

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-move"));
    const force = await screen.findByTestId("pick-queue-bulk-force");
    await waitFor(() => expect(force).toBeVisible());
    await expect(force).toHaveTextContent(tr("warehouseOrders.pickStation.force"));
    await expect(screen.queryByTestId("pick-queue-bulk-move-packed")).toBeNull();
    await userEvent.click(force);

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    const dialog = confirm.closest('[role="alertdialog"]') as HTMLElement;
    await expect(dialog).toHaveTextContent(tr("warehouseOrders.pickStation.forceBodyMany", { count: 2, who: "ani" }));
    // The two it forces, listed (a-move-confirms-first-and-a-bulk-one-lists-its-orders).
    for (const id of [CONFIRMED_A, CONFIRMED_B]) {
      await expect(within(dialog).getByTestId(`pick-queue-force-order-${id}`)).toBeInTheDocument();
    }
    await expect(statusChangeScenario.calls).toHaveLength(0);

    await userEvent.click(confirm);
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    const [call] = statusChangeScenario.calls;
    await expect(call).toEqual(expect.objectContaining({ teamId: WAREHOUSE, to: OrderStatus.PACKED, forced: true }));
    await expect([...call!.orderIds].sort()).toEqual([CONFIRMED_A, CONFIRMED_B]);

    // The list re-reads: both rows read Dikemas, and the ticks are cleared.
    for (const id of [CONFIRMED_A, CONFIRMED_B]) {
      await waitFor(() => expect(canvas.getByTestId(`pick-queue-status-${id}`)).toHaveAttribute("data-status", String(OrderStatus.PACKED)), {
        timeout: 5000,
      });
    }
    await waitFor(() => expect(canvas.getByTestId("pick-queue-bulk-hint")).toBeInTheDocument());
  },
};

/**
 * A MIX — a Perlu konfirmasi ticked beside a Dikemas — FORCES THE DIKEMAS ONE ONLY (owner: *"di button yang tidak bisa
 * mengubah semua line kasih jumlahnya"*, a-bulk-action-counts-the-orders-it-takes): Paksa Selesai Dikemas is offered for
 * the one that allows it, with its number, and the batch carries that one alone.
 */
export const AMixForcesTheDikemasOnly: Story = {
  name: "A mix forces the Dikemas one only",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, PENDING);
    await tick(canvasElement, PENDING);
    await tick(canvasElement, CONFIRMED_A);

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-move"));
    const force = await screen.findByTestId("pick-queue-bulk-force");
    await waitFor(() => expect(force).toBeVisible());
    await expect(screen.getByTestId("pick-queue-bulk-force-count")).toHaveTextContent(/^1$/);
    await userEvent.click(force);

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual(
      expect.objectContaining({ teamId: WAREHOUSE, orderIds: [CONFIRMED_A], to: OrderStatus.PACKED, forced: true }),
    );
  },
};

/** CHANGE STEP › FORCE'S CONFIRM GIVES THE FOCUS BACK TO *CHANGE STEP* — every time (#246): its menu lets go as it closes. */
export const ForceGivesTheFocusBack: Story = {
  name: "Force's confirm gives the focus back to Change Step",
  play: async ({ canvasElement }) => {
    await tick(canvasElement, CONFIRMED_A);
    await menuDialogGivesTheFocusBack(within(canvasElement).getByTestId("pick-queue-bulk-move"), "pick-queue-bulk-force");
  },
};
