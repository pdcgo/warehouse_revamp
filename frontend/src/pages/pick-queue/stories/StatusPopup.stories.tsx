import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../.storybook/holdRpc";
import { asAdminTeam, statusChangeScenario, withOrderStatus } from "../../../../.storybook/sessionScenario";
import { orderClient } from "../../../api/clients";
import { layerHears } from "../../../components/chrome/layerStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../index";
import { AtAll, WAREHOUSE, resiOf, rowOf, setUp, tr } from "./pickStationKit";
import { confirmMove, moveConfirmDialog } from "./moveConfirmStory";

// UBAH STATUS ON A ROW (a-row-status-popup-offers-picked-two-ways, ubah-status-is-boxes-with-their-counts). A writer's
// Status cell opens a popup of the acts the order has today — the ⋯ menu's own (steps.ts `actsOf`) — as boxes two to a
// row, each the status it lands in over the act: *Move forward to …*, *Move back to …*, and for an order whose goods are not
// taken yet the pick's two — *Pick List* (Pengemasan, or Selesai dikemas from its foot: pick-is-one-act), its pick over the
// list, and *Force Packed* (one confirm, then the move sent `forced`) — and *Validate* (./Validate.stories.tsx). Every move
// asks first in its own dialog. On Semua, so every step is on one page; the stub keeps each move (pickStationKit's setUp), so the row
// reads its new step after the list re-reads, as live.
//
//   | story                          | what it pins                                                                  |
//   | ------------------------------ | ----------------------------------------------------------------------------- |
//   | OnAPickingOrder                | Pick List · Validate · Force Packed · back                                     |
//   | OnAPendingOrder                | forward to Picking, or past the confirm by the pick's two; a dashed fourth box |
//   | OnAPackingOrder                | the goods taken: Packed is a plain move, or by Validate or the pick            |
//   | TheWholeCellOpensIt            | a click beside the badge opens it, a second one closes it, the row unticked    |
//   | AForwardMoveUpdatesItsRow      | one OrderStatusChange; the list re-reads, the row's badge reads the new step   |
//   | AMoveBackAsksItsNote           | the page's step-back dialog: the order's card, the warning, a required reason  |
//   | AMoveBackSendsItsNote          | the reason travels with the move                                               |
//   | SomebodyMovedItFirst           | the move is refused, saying where the order is now                              |
//   | PickListOpensThePick           | this order's pick, over the list, its foot offering Packing and Packed         |
//   | PickListOnAPackingOrder        | the same pick, its foot offering Packed alone                                  |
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

const PICKING = 103n; // SP-2409-8852, Pengambilan
const PICKING_REF = "SP-2409-8852";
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

/** A PENGAMBILAN ORDER: Pengemasan by its pick list, Selesai dikemas by Validate or forced, and the way back — two rows. */
export const OnAPickingOrder: Story = {
  name: "On a Picking order — four boxes",
  play: async ({ canvasElement }) => {
    const popup = await openPopup(canvasElement, PICKING);

    await expect(popup).toHaveTextContent(`${popupText("title")} #${PICKING}`);
    await expect(offered(popup)).toEqual([
      `pick-queue-status-pick-${PICKING}`,
      `pick-queue-status-validate-${PICKING}`,
      `pick-queue-status-force-${PICKING}`,
      `pick-queue-status-move-${PICKING}-toConfirm`,
    ]);
    const box = (part: string) => within(popup).getByTestId(`pick-queue-status-${part}`);
    await expect(box(`pick-${PICKING}`)).toHaveTextContent(popupText("pick"));
    await expect(box(`validate-${PICKING}`)).toHaveTextContent(popupText("validate"));
    await expect(box(`force-${PICKING}`)).toHaveTextContent(tr("warehouseOrders.pickStation.force"));
    await expect(box(`move-${PICKING}-toConfirm`)).toHaveTextContent(popupText("backTo", { step: tr("warehouseOrders.tab.toConfirm") }));
    // Each box is headed by the status it lands in — one Pengemasan, two Selesai dikemas.
    await expect(within(box(`pick-${PICKING}`)).getByTestId(`order-status-${OrderStatus.PICKED}`)).toBeInTheDocument();
    await expect(within(popup).getAllByTestId(`order-status-${OrderStatus.PACKED}`)).toHaveLength(2);
    // Two to a row, both rows full: no empty box.
    const force = box(`force-${PICKING}`).getBoundingClientRect();
    const back = box(`move-${PICKING}-toConfirm`).getBoundingClientRect();
    await expect(Math.abs(back.top - force.top)).toBeLessThan(1);
    await expect(within(popup).queryByTestId(`pick-queue-status-empty-${PICKING}`)).toBeNull();
    // Opening it moved nothing and left the list where it was.
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await expect(within(canvasElement).queryByTestId("at-order-page")).toBeNull();
  },
};

/**
 * A PERLU KONFIRMASI ORDER: its confirm, or past it by the pick's two — the server confirms it on the way
 * (picked-stands-between-confirmed-and-packed). No Validate: that is for a confirmed one. Three boxes, and an empty dashed
 * one filling the second row.
 */
export const OnAPendingOrder: Story = {
  name: "On a To confirm order — the confirm, or past it",
  play: async ({ canvasElement }) => {
    const popup = await openPopup(canvasElement, PENDING);

    await expect(offered(popup)).toEqual([
      `pick-queue-status-move-${PENDING}-confirm`,
      `pick-queue-status-pick-${PENDING}`,
      `pick-queue-status-force-${PENDING}`,
    ]);
    await expect(popup).toHaveTextContent(popupText("forwardTo", { step: tr("orders.step.confirm") }));
    const force = within(popup).getByTestId(`pick-queue-status-force-${PENDING}`).getBoundingClientRect();
    const empty = within(popup).getByTestId(`pick-queue-status-empty-${PENDING}`).getBoundingClientRect();
    await expect(Math.abs(force.top - empty.top)).toBeLessThan(1);
    await expect(Math.abs(force.width - empty.width)).toBeLessThan(1);
  },
};

/**
 * A PENGEMASAN ORDER — its goods are off the racks and were scanned there, so Selesai dikemas is a plain move, offered
 * first; or by Validate, or by its pick list again, which lands it in Selesai dikemas too; or back.
 */
export const OnAPackingOrder: Story = {
  name: "On a Packing order — packed is a plain move",
  beforeEach: withOrderStatus(PACKED, OrderStatus.PICKED),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const popup = await openPopup(canvasElement, PACKED);
    await expect(offered(popup)).toEqual([
      `pick-queue-status-move-${PACKED}-packed`,
      `pick-queue-status-validate-${PACKED}`,
      `pick-queue-status-pick-${PACKED}`,
      `pick-queue-status-move-${PACKED}-toConfirm`,
    ]);
    const pick = within(popup).getByTestId(`pick-queue-status-pick-${PACKED}`);
    await expect(within(pick).getByTestId(`order-status-${OrderStatus.PACKED}`)).toBeInTheDocument();

    await userEvent.click(within(popup).getByTestId(`pick-queue-status-move-${PACKED}-packed`));
    await confirmMove();
    await waitFor(() => expect(statusChangeScenario.calls).toEqual([{ teamId: WAREHOUSE, orderIds: [PACKED], to: OrderStatus.PACKED }]));
    await waitFor(() => expect(canvas.getByTestId(`pick-queue-status-${PACKED}`)).toHaveAttribute("data-status", String(OrderStatus.PACKED)), {
      timeout: 5000,
    });
  },
};

/**
 * SOMEBODY ELSE MOVED IT FIRST — the move says the status the list read the order at, so one that has changed since is
 * refused, and the toast says where it is now, in the app's words.
 */
export const SomebodyMovedItFirst: Story = {
  name: "Somebody else moved it first — refused, with where it is",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const popup = await openPopup(canvasElement, PENDING);
    await userEvent.click(within(popup).getByTestId(`pick-queue-status-move-${PENDING}-confirm`));
    await moveConfirmDialog();

    withOrderStatus(PENDING, OrderStatus.PICKED)();
    await confirmMove();
    await toastSays(new RegExp(tr("orders.movedSince", { status: "Packing" })));
    await waitFor(
      () => expect(within(canvasElement).getByTestId(`pick-queue-status-${PENDING}`)).toHaveAttribute("data-status", String(OrderStatus.PICKED)),
      { timeout: 5000 },
    );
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
    await rowOf(canvasElement, PICKING);
    const cell = canvas.getByTestId(`pick-queue-status-cell-${PICKING}`);
    cell.scrollIntoView({ block: "center" });
    const { left, top } = cell.getBoundingClientRect();
    // What stands in the cell's corner, clear of the badge — the trigger, stretched over the cell.
    const corner = document.elementFromPoint(left + 3, top + 3)!;
    await expect(cell).toContainElement(corner as HTMLElement);

    await userEvent.click(corner);
    const popup = await screen.findByTestId(`pick-queue-status-popup-${PICKING}`);
    await waitFor(() => expect(popup).toBeVisible());
    await userEvent.click(corner);
    await waitFor(() => expect(screen.queryByTestId(`pick-queue-status-popup-${PICKING}`)).toBeNull());

    await expect(within(canvas.getByTestId(`pick-queue-select-${PICKING}`)).getByRole("checkbox", { hidden: true })).not.toBeChecked();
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

/** *Pick List* opens THIS order's pick over the list; the marks its foot offers. Nothing has moved. */
async function opensThePick(canvasElement: HTMLElement, id: bigint): Promise<string[]> {
  const popup = await openPopup(canvasElement, id);
  await userEvent.click(within(popup).getByTestId(`pick-queue-status-pick-${id}`));

  const pick = await screen.findByTestId("order-pick-dialog", {}, { timeout: 5000 });
  await drawn(pick, `pick-order-row-${id}`);
  await waitFor(() => expect(screen.queryByTestId(`pick-queue-status-popup-${id}`)).toBeNull());
  await expect(within(canvasElement).getByTestId("location-search")).toHaveTextContent("?step=all");
  await expect(statusChangeScenario.calls).toHaveLength(0);

  return within(pick)
    .getAllByTestId(/^pick-order-set-(picked|packed)$/)
    .map((button) => button.dataset.testid!);
}

/**
 * DAFTAR AMBIL opens the order's pick (ambil-pesanan-is-a-dialog-and-its-page-stays); how far it goes — Pengemasan, or
 * Selesai dikemas in one go — is chosen at its foot (pick-is-one-act).
 */
export const PickListOpensThePick: Story = {
  name: "Pick List opens the order's pick",
  play: async ({ canvasElement }) => {
    await expect(await opensThePick(canvasElement, PICKING)).toEqual(["pick-order-set-picked", "pick-order-set-packed"]);
  },
};

/** …AND ON A PENGEMASAN ORDER it is the same pick, with the one mark left: Selesai dikemas. */
export const PickListOnAPackingOrder: Story = {
  name: "Pick List on a Packing order — Packed alone",
  beforeEach: withOrderStatus(PACKED, OrderStatus.PICKED),
  play: async ({ canvasElement }) => {
    await expect(await opensThePick(canvasElement, PACKED)).toEqual(["pick-order-set-packed"]);
  },
};

/** PAKSA SELESAI DIKEMAS from the popup: one confirm (the order and who), then the move sent FORCED; the row reads `packed`. */
export const ForcePackedFromThePopup: Story = {
  name: "Force Packed from the popup",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const popup = await openPopup(canvasElement, PICKING);
    await userEvent.click(within(popup).getByTestId(`pick-queue-status-force-${PICKING}`));

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    const dialog = confirm.closest<HTMLElement>('[role="alertdialog"]')!;
    await layerHears(dialog);
    await expect(within(dialog).getByTestId("pick-queue-force-order")).toHaveTextContent(resiOf(PICKING));
    await expect(dialog).toHaveTextContent(tr("warehouseOrders.pickStation.forceBody", { ref: PICKING_REF, who: "ani" }));
    await expect(statusChangeScenario.calls).toHaveLength(0);

    await userEvent.click(confirm);
    await waitFor(() =>
      expect(statusChangeScenario.calls).toEqual([{ teamId: WAREHOUSE, orderIds: [PICKING], to: OrderStatus.PACKED, forced: true }]),
    );
    await waitFor(
      () => expect(within(canvasElement).getByTestId(`pick-queue-status-${PICKING}`)).toHaveAttribute("data-status", String(OrderStatus.PACKED)),
      { timeout: 5000 },
    );
    await toastSays(popupText("forcedToast", { ref: PICKING_REF }));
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
    await expect(within(canvasElement).getByTestId(`pick-queue-status-${PICKING}`)).toBeInTheDocument();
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
    await rowOf(canvasElement, PICKING);
    await expect(canvasElement.querySelectorAll('button[data-testid^="pick-queue-status-"]')).toHaveLength(0);
    await expect(canvasElement.querySelectorAll('[data-opens="status"]')).toHaveLength(0);
  },
};

/** ON A PHONE a card's badge opens nothing: a tap picks the card, and the bar at the foot changes its status. */
export const OnAPhone: Story = {
  name: "On a phone the badge is plain",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const block = await rowOf(canvasElement, PICKING);
    await expect(window.innerWidth).toBe(390);
    await expect(block).toHaveAttribute("data-testid", `pick-queue-block-${PICKING}`);
    await expect(canvasElement.querySelectorAll('[data-testid^="pick-queue-status-"]')).toHaveLength(0);

    await userEvent.click(within(block).getByTestId(`order-status-${OrderStatus.PROCESSED}`));
    await waitFor(() => expect(block).toHaveAttribute("data-picked", "true"));
    await expect(screen.queryByTestId(`pick-queue-status-popup-${PICKING}`)).toBeNull();
  },
};
