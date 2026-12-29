import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../.storybook/holdRpc";
import { asAdminTeam, statusChangeScenario } from "../../../../.storybook/sessionScenario";
import { orderClient } from "../../../api/clients";
import { layerHears } from "../../../components/chrome/layerStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../index";
import { AtAll, WAREHOUSE, resiOf, rowOf, setUp, tr } from "./pickStationKit";
import { confirmMove, moveConfirmDialog } from "./moveConfirmStory";

// UBAH STATUS ON A ROW (a-row-status-popup-offers-picked-two-ways, ubah-status-is-boxes-with-their-counts). A writer's
// Status cell opens a popup of the moves the order may make today — the ⋯ menu's own (STEP_MOVES) — as boxes two to a
// row, each the status it lands in over the act: *Move forward to …*, *Move back to …*, and for a Dikemas order Selesai
// dikemas two ways, *Pick & Pack* (its pick, over the list) and *Force Packed* (one confirm, then the move sent
// `forced`). Every move asks first in its own dialog. On Semua, so every step is on one page; the stub keeps each move
// (pickStationKit's setUp), so the row reads its new step after the list re-reads, as live.
//
//   | story                          | what it pins                                                                  |
//   | ------------------------------ | ----------------------------------------------------------------------------- |
//   | OnAPackingOrder                | Pick & Pack · Force Packed · back to To confirm, and a dashed box for the fourth |
//   | OnAPendingOrder                | one box, forward to Packing, beside a dashed one                               |
//   | TheWholeCellOpensIt            | a click beside the badge opens it, a second one closes it, the row unticked    |
//   | AForwardMoveUpdatesItsRow      | one OrderStatusChange; the list re-reads, the row's badge reads the new step   |
//   | AMoveBackAsksItsNote           | the page's step-back dialog: the order's card, the warning, a required reason  |
//   | AMoveBackSendsItsNote          | the reason travels with the move                                               |
//   | PickAndPackOpensThePick        | this order's pick, over the list                                               |
//   | ForcePackedFromThePopup        | one confirm (order and who), then the move sent `forced`                       |
//   | NoMoveLeftIsAPlainBadge        | a handed-over order has no move here — its badge opens nothing                 |
//   | AMonitorsBadgeIsPlain          | a monitoring team's badge opens nothing                                        |
//   | OnAPhone                       | a card's badge opens nothing — its status is changed from the bar at the foot  |

const meta = {
  title: "Pages/Warehouse/Orders/List/StatusPopup",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: setUp,
  render: () => <AtAll />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;

const PACKING = 103n; // SP-2409-8852, Dikemas
const PACKING_REF = "SP-2409-8852";
const PENDING = 102n; // TK-88120347, Perlu konfirmasi
const PACKED = 105n; // TK-88120388, Selesai dikemas
const HANDED_OVER = 106n; // Sudah diserahkan — the warehouse is done with it

const popupText = (part: string, opts?: Record<string, unknown>) => tr(`warehouseOrders.pickStation.statusPopup.${part}`, opts);

/** Opens a row's status popup from its badge; the popup. */
async function openPopup(canvasElement: HTMLElement, id: bigint) {
  await rowOf(canvasElement, id);
  await userEvent.click(within(canvasElement).getByTestId(`pick-queue-status-${id}`));

  const popup = await screen.findByTestId(`pick-queue-status-popup-${id}`);
  await waitFor(() => expect(popup).toBeVisible());

  return popup;
}

/** The moves the popup offers, by test id. */
const offered = (popup: HTMLElement) =>
  Array.from(popup.querySelectorAll("button[data-testid]")).map((b) => b.getAttribute("data-testid"));

/** The page's step-back dialog, once it takes the keyboard. */
async function stepBackDialog() {
  const dialog = await screen.findByTestId("step-back-dialog", {}, { timeout: 4000 });
  await layerHears(dialog);

  return within(dialog);
}

/** A DIKEMAS ORDER: Selesai dikemas two ways, the way back, and an empty dashed box filling the second row. */
export const OnAPackingOrder: Story = {
  name: "On a Packing order — three boxes and an empty one",
  play: async ({ canvasElement }) => {
    const popup = await openPopup(canvasElement, PACKING);

    await expect(popup).toHaveTextContent(`${popupText("title")} #${PACKING}`);
    await expect(offered(popup)).toEqual([
      `pick-queue-status-pick-${PACKING}`,
      `pick-queue-status-force-${PACKING}`,
      `pick-queue-status-move-${PACKING}-toConfirm`,
    ]);
    const box = (part: string) => within(popup).getByTestId(`pick-queue-status-${part}`);
    await expect(box(`pick-${PACKING}`)).toHaveTextContent(popupText("pick"));
    await expect(box(`force-${PACKING}`)).toHaveTextContent(tr("warehouseOrders.pickStation.force"));
    await expect(box(`move-${PACKING}-toConfirm`)).toHaveTextContent(popupText("backTo", { step: tr("warehouseOrders.tab.toConfirm") }));
    // Each box is headed by the status it lands in — two of them Selesai dikemas.
    await expect(within(popup).getAllByTestId(`order-status-${OrderStatus.PACKED}`)).toHaveLength(2);
    // Two to a row: the third box's neighbour is the empty one.
    const back = box(`move-${PACKING}-toConfirm`).getBoundingClientRect();
    const empty = box(`empty-${PACKING}`).getBoundingClientRect();
    await expect(Math.abs(back.top - empty.top)).toBeLessThan(1);
    await expect(Math.abs(back.width - empty.width)).toBeLessThan(1);
    // Opening it moved nothing and left the list where it was.
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await expect(within(canvasElement).queryByTestId("at-order-page")).toBeNull();
  },
};

/** A PERLU KONFIRMASI ORDER: its one move, to Dikemas, beside an empty dashed box. */
export const OnAPendingOrder: Story = {
  name: "On a To confirm order — one box and an empty one",
  play: async ({ canvasElement }) => {
    const popup = await openPopup(canvasElement, PENDING);

    await expect(offered(popup)).toEqual([`pick-queue-status-move-${PENDING}-confirm`]);
    await expect(popup).toHaveTextContent(popupText("forwardTo", { step: tr("orders.step.confirm") }));
    await expect(within(popup).getByTestId(`pick-queue-status-empty-${PENDING}`)).toBeInTheDocument();
  },
};

/**
 * THE WHOLE CELL OPENS IT — a click in the Status cell, beside the badge, opens the popup, and one more closes it; the row
 * is not ticked by either, as it is by a click anywhere else on it.
 */
export const TheWholeCellOpensIt: Story = {
  name: "The whole cell opens it, and closes it",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, PACKING);
    const cell = canvas.getByTestId(`pick-queue-status-cell-${PACKING}`);
    const { left, top } = cell.getBoundingClientRect();
    // What stands in the cell's corner, clear of the badge — the trigger, stretched over the cell.
    const corner = document.elementFromPoint(left + 3, top + 3)!;
    await expect(cell).toContainElement(corner as HTMLElement);

    await userEvent.click(corner);
    const popup = await screen.findByTestId(`pick-queue-status-popup-${PACKING}`);
    await waitFor(() => expect(popup).toBeVisible());
    await userEvent.click(corner);
    await waitFor(() => expect(screen.queryByTestId(`pick-queue-status-popup-${PACKING}`)).toBeNull());

    await expect(within(canvas.getByTestId(`pick-queue-select-${PACKING}`)).getByRole("checkbox", { hidden: true })).not.toBeChecked();
  },
};

/** A FORWARD MOVE asks first, naming the order, then runs — one OrderStatusChange — and the row's badge reads the new step. */
export const AForwardMoveUpdatesItsRow: Story = {
  name: "A forward move updates its row",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const popup = await openPopup(canvasElement, PENDING);
    await userEvent.click(within(popup).getByTestId(`pick-queue-status-move-${PENDING}-confirm`));
    // The popup closes and the move asks first (a-move-confirms-first-and-a-bulk-one-lists-its-orders).
    await expect(statusChangeScenario.calls).toHaveLength(0);
    const dialog = await moveConfirmDialog();
    await expect(within(dialog).getByTestId("pick-queue-move-confirm-order")).toHaveTextContent(resiOf(PENDING));
    await confirmMove();

    await waitFor(() => expect(statusChangeScenario.calls).toEqual([{ teamId: WAREHOUSE, orderIds: [PENDING], to: OrderStatus.PROCESSED }]));
    await waitFor(() => expect(canvas.getByTestId(`pick-queue-status-${PENDING}`)).toHaveAttribute("data-status", String(OrderStatus.PROCESSED)), {
      timeout: 5000,
    });
    await waitFor(() => expect(screen.queryByTestId(`pick-queue-status-popup-${PENDING}`)).toBeNull());
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?step=all");
    await expect(canvas.queryByTestId("at-order-page")).toBeNull();
  },
};

/** A MOVE BACK OPENS THE PAGE'S STEP-BACK DIALOG — the order's card, the warning, a required reason; nothing moves until then. */
export const AMoveBackAsksItsNote: Story = {
  name: "A move back asks its note",
  play: async ({ canvasElement }) => {
    const popup = await openPopup(canvasElement, PACKED);
    await expect(offered(popup)).toEqual([`pick-queue-status-move-${PACKED}-handover`, `pick-queue-status-move-${PACKED}-toConfirm`]);
    // Two boxes fill their row: no empty one.
    await expect(within(popup).queryByTestId(`pick-queue-status-empty-${PACKED}`)).toBeNull();

    await userEvent.click(within(popup).getByTestId(`pick-queue-status-move-${PACKED}-toConfirm`));
    const dialog = await stepBackDialog();
    await expect(screen.queryByTestId(`pick-queue-status-popup-${PACKED}`)).toBeNull();
    await expect(dialog.getByTestId("step-back-order")).toHaveTextContent(resiOf(PACKED));
    await expect(dialog.getByText(tr("warehouseOrders.back.warning"))).toBeVisible();
    const send = dialog.getByTestId("step-back-confirm");
    await expect(send).toBeDisabled();

    await fillIn(dialog.getByTestId("step-back-reason"), "Barang rusak, ganti dulu");
    await expect(send).toBeEnabled();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** …and the reason travels with the move; the row reads Perlu konfirmasi. */
export const AMoveBackSendsItsNote: Story = {
  name: "A move back sends its note",
  beforeEach: () => {
    const spy = spyOn(orderClient, "orderStatusChange");
    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const popup = await openPopup(canvasElement, PACKED);
    await userEvent.click(within(popup).getByTestId(`pick-queue-status-move-${PACKED}-toConfirm`));
    const dialog = await stepBackDialog();
    await fillIn(dialog.getByTestId("step-back-reason"), "Barang rusak");
    await userEvent.click(dialog.getByTestId("step-back-confirm"));

    await waitFor(() => expect(callsOf(orderClient.orderStatusChange)).toHaveLength(1));
    await expect(callsOf(orderClient.orderStatusChange)[0]![0]).toEqual(
      expect.objectContaining({ teamId: WAREHOUSE, orderIds: [PACKED], to: OrderStatus.PENDING, note: "Barang rusak", forced: false }),
    );
    await waitFor(
      () => expect(within(canvasElement).getByTestId(`pick-queue-status-${PACKED}`)).toHaveAttribute("data-status", String(OrderStatus.PENDING)),
      { timeout: 5000 },
    );
  },
};

/** AMBIL & KEMAS opens THIS order's pick over the list (ambil-pesanan-is-a-dialog-and-its-page-stays); nothing has moved. */
export const PickAndPackOpensThePick: Story = {
  name: "Pick & Pack opens the order's pick",
  play: async ({ canvasElement }) => {
    const popup = await openPopup(canvasElement, PACKING);
    await userEvent.click(within(popup).getByTestId(`pick-queue-status-pick-${PACKING}`));

    const pick = await screen.findByTestId("order-pick-dialog", {}, { timeout: 5000 });
    await expect(await within(pick).findByTestId(`pick-order-row-${PACKING}`, {}, { timeout: 5000 })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId(`pick-queue-status-popup-${PACKING}`)).toBeNull());
    await expect(within(canvasElement).getByTestId("location-search")).toHaveTextContent("?step=all");
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** PAKSA SELESAI DIKEMAS from the popup: one confirm (the order and who), then the move sent FORCED; the row reads `packed`. */
export const ForcePackedFromThePopup: Story = {
  name: "Force Packed from the popup",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const popup = await openPopup(canvasElement, PACKING);
    await userEvent.click(within(popup).getByTestId(`pick-queue-status-force-${PACKING}`));

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    const dialog = confirm.closest<HTMLElement>('[role="alertdialog"]')!;
    await layerHears(dialog);
    await expect(within(dialog).getByTestId("pick-queue-force-order")).toHaveTextContent(resiOf(PACKING));
    await expect(dialog).toHaveTextContent(tr("warehouseOrders.pickStation.forceBody", { ref: PACKING_REF, who: "ani" }));
    await expect(statusChangeScenario.calls).toHaveLength(0);

    await userEvent.click(confirm);
    await waitFor(() =>
      expect(statusChangeScenario.calls).toEqual([{ teamId: WAREHOUSE, orderIds: [PACKING], to: OrderStatus.PACKED, forced: true }]),
    );
    await waitFor(
      () => expect(within(canvasElement).getByTestId(`pick-queue-status-${PACKING}`)).toHaveAttribute("data-status", String(OrderStatus.PACKED)),
      { timeout: 5000 },
    );
    await toastSays(popupText("forcedToast", { ref: PACKING_REF }));
    await expect(within(canvasElement).queryByTestId("at-order-page")).toBeNull();
  },
};

/** AN ORDER WITH NO MOVE LEFT HERE (handed over — the courier has it) keeps the plain badge: nothing to open. */
export const NoMoveLeftIsAPlainBadge: Story = {
  name: "No move left is a plain badge",
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, HANDED_OVER);
    await expect(within(canvasElement).queryByTestId(`pick-queue-status-${HANDED_OVER}`)).toBeNull();
    await expect(within(canvasElement).getByTestId(`pick-queue-status-cell-${HANDED_OVER}`)).not.toHaveAttribute("data-opens");
    await expect(within(canvasElement).getByTestId(`pick-queue-status-${PACKING}`)).toBeInTheDocument();
  },
};

/** A MONITORING TEAM's badge stays a badge — it opens nothing (it may move no order). */
export const AMonitorsBadgeIsPlain: Story = {
  name: "A monitor's badge is plain",
  beforeEach: () => {
    asAdminTeam()();
    setUp();
  },
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, PACKING);
    await expect(canvasElement.querySelectorAll('button[data-testid^="pick-queue-status-"]')).toHaveLength(0);
    await expect(canvasElement.querySelectorAll('[data-opens="status"]')).toHaveLength(0);
  },
};

/** ON A PHONE a card's badge opens nothing: a tap picks the card, and the bar at the foot changes its status. */
export const OnAPhone: Story = {
  name: "On a phone the badge is plain",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const block = await rowOf(canvasElement, PACKING);
    await expect(window.innerWidth).toBe(390);
    await expect(block).toHaveAttribute("data-testid", `pick-queue-block-${PACKING}`);
    await expect(canvasElement.querySelectorAll('[data-testid^="pick-queue-status-"]')).toHaveLength(0);

    await userEvent.click(within(block).getByTestId(`order-status-${OrderStatus.PROCESSED}`));
    await waitFor(() => expect(block).toHaveAttribute("data-picked", "true"));
    await expect(screen.queryByTestId(`pick-queue-status-popup-${PACKING}`)).toBeNull();
  },
};
