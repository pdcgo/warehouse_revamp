import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { statusChangeScenario } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../index";
import { AtAll, WAREHOUSE, rowOf, setUp, tick, tr } from "./pickStationKit";
import { menuDialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { moveTableIn } from "./moveConfirmStory";

// PAKSA SELESAI DIKEMAS IN UBAH STATUS (backlog #182, a-warehouse-may-force-an-order-to-picked-without-scanning). For the
// ticked orders whose goods are not taken yet — Perlu konfirmasi and Pengambilan — the bar's Change Status offers *Force
// Packed*: one confirm listing them, each with its box, then ONE batch move sent `forced` — each order moved or refused with
// its reason. The plain move to Selesai dikemas is never offered for them, nor in a row's ⋯ (./ChangeStep.stories.tsx).
//
//   | story                          | what it pins                                                                  |
//   | ------------------------------ | ----------------------------------------------------------------------------- |
//   | ForcesTheTickedOrders          | one confirm (the table), then one OrderStatusChange to packed sent `forced`   |
//   | AMixForcesTheTickedOnes        | a Perlu konfirmasi beside a Pengambilan: both listed, the ones still ticked go |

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

/** FORCE PACKED for two ticked Pengambilan orders: one confirm, then one batch sent forced. */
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
    // The two it forces, listed (a-move-confirms-first-and-a-bulk-one-lists-its-orders) and their new status — no sentence.
    const table = moveTableIn(dialog, "pick-queue-force");
    await table.says(2, 2);
    await expect([...table.orders()].sort()).toEqual([CONFIRMED_A, CONFIRMED_B]);
    await expect(table.at("to")).toHaveTextContent(/Packed$/);
    await expect(statusChangeScenario.calls).toHaveLength(0);

    await userEvent.click(confirm);
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    const [call] = statusChangeScenario.calls;
    await expect(call).toEqual(expect.objectContaining({ teamId: WAREHOUSE, to: OrderStatus.PACKED, forced: true }));
    await expect([...call!.orderIds].sort()).toEqual([CONFIRMED_A, CONFIRMED_B]);

    // The list re-reads: both rows read Selesai dikemas, and the ticks are cleared.
    for (const id of [CONFIRMED_A, CONFIRMED_B]) {
      await waitFor(() => expect(canvas.getByTestId(`pick-queue-status-${id}`)).toHaveAttribute("data-status", String(OrderStatus.PACKED)), {
        timeout: 5000,
      });
    }
    await waitFor(() => expect(canvas.getByTestId("pick-queue-bulk-hint")).toBeInTheDocument());
  },
};

/**
 * A MIX — a Perlu konfirmasi ticked beside a Pengambilan — FORCES THE ONES STILL TICKED: both may be forced
 * (picked-stands-between-confirmed-and-packed), counted by status and listed; the one unticked there stays where it is.
 */
export const AMixForcesTheTickedOnes: Story = {
  name: "A mix forces the ones still ticked",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, PENDING);
    await tick(canvasElement, PENDING);
    await tick(canvasElement, CONFIRMED_A);

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-move"));
    const force = await screen.findByTestId("pick-queue-bulk-force");
    await waitFor(() => expect(force).toBeVisible());
    await expect(screen.getByTestId("pick-queue-bulk-force-count")).toHaveTextContent(/^2$/);
    await userEvent.click(force);

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    const table = moveTableIn(confirm.closest<HTMLElement>('[role="alertdialog"]')!, "pick-queue-force");
    for (const status of [OrderStatus.PENDING, OrderStatus.PROCESSED]) {
      await expect(table.at(`from-${status}`)).toHaveTextContent(/^1$/);
    }
    await userEvent.click(table.boxOf(`take-${PENDING}`));
    await table.says(1, 2);
    await userEvent.click(confirm);
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual(
      expect.objectContaining({ teamId: WAREHOUSE, orderIds: [CONFIRMED_A], to: OrderStatus.PACKED, forced: true }),
    );
  },
};

/** FORCE'S CONFIRM GIVES THE FOCUS BACK TO *CHANGE STATUS* — every time (#246): the button takes it as its popup closes. */
export const ForceGivesTheFocusBack: Story = {
  name: "Force's confirm gives the focus back to Change Status",
  play: async ({ canvasElement }) => {
    await tick(canvasElement, CONFIRMED_A);
    await menuDialogGivesTheFocusBack(within(canvasElement).getByTestId("pick-queue-bulk-move"), "pick-queue-bulk-force");
  },
};
