import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../.storybook/holdRpc";
import { asAdminTeam, statusChangeScenario } from "../../../../.storybook/sessionScenario";
import { orderClient } from "../../../api/clients";
import { toaster } from "../../../components/feedback/Toaster";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { PickQueuePage } from "../index";
import { AtAll, WAREHOUSE, rowOf, setUp, tr } from "./pickStationKit";
import { confirmMove } from "./moveConfirmStory";

// A ROW'S STATUS POPUP (backlog #182 — a-row-status-popup-offers-picked-two-ways, the-pick-station-prototype-is-accepted).
// A writer's Status badge, on a desktop row and on a phone block, opens a popup of the moves the order may make today —
// the ⋯ menu's table (STEP_MOVES); a move back asks its note inside the popup — and for a Dikonfirmasi order Dikemas
// (`packed`) two ways: *Kemas dengan scan* (the station with THIS order already in it) and *Paksa Dikemas* (one confirm,
// then the move sent `forced`). The ⋯ menu stays as it is. On Semua, so every step is on one page; the stub keeps each
// move (pickStationKit's setUp), so the row reads its new step after the list re-reads, as live.
//
//   | story                          | what it pins                                                                  |
//   | ------------------------------ | ----------------------------------------------------------------------------- |
//   | OnAConfirmedOrder              | Kemas dengan scan · Paksa Dikemas · back to Perlu konfirmasi — no plain Dikemas |
//   | OnAPendingOrder                | only Pindah ke Dikonfirmasi                                                    |
//   | AForwardMoveUpdatesItsRow      | one OrderStatusChange; the list re-reads, the row's badge reads the new step  |
//   | AMoveBackAsksItsNote           | the warning and a required reason inside the popup                             |
//   | AMoveBackSendsItsNote          | the reason travels with the move                                               |
//   | PickWithScanOpensTheStation    | the station opens with this order on its table, the field focused              |
//   | ForcePackedFromThePopup        | one confirm (order and who), then the move sent `forced`                       |
//   | NoMoveLeftIsAPlainBadge        | a handed-over order has no move here — its badge opens nothing                 |
//   | AMonitorsBadgeIsPlain          | a monitoring team's badge opens nothing                                        |
//   | OnAPhone                       | a block's badge opens it; the popup fits the screen                            |

const meta = {
  title: "Pages/Warehouse Order/List/StatusPopup",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: setUp,
  render: () => <AtAll />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;

const CONFIRMED = 103n; // SP-2409-8852, Dikonfirmasi
const CONFIRMED_REF = "SP-2409-8852";
const PENDING = 102n; // TK-88120347, Perlu konfirmasi
const PACKED = 105n; // TK-88120388, Dikemas
const HANDED_OVER = 106n; // Sudah diserahkan — the warehouse is done with it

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

/** A DIKEMAS ORDER: Selesai dikemas two ways — Kemas dengan scan, Paksa Selesai Dikemas — and the way back; no plain move. */
export const OnAConfirmedOrder: Story = {
  name: "On a confirmed order",
  play: async ({ canvasElement }) => {
    const popup = await openPopup(canvasElement, CONFIRMED);

    await expect(offered(popup)).toEqual([
      `pick-queue-status-scan-${CONFIRMED}`,
      `pick-queue-status-force-${CONFIRMED}`,
      `pick-queue-status-move-${CONFIRMED}-toConfirm`,
    ]);
    await expect(popup).toHaveTextContent(tr("warehouseOrders.pickStation.statusPopup.scan"));
    await expect(popup).toHaveTextContent(tr("warehouseOrders.pickStation.force"));
    // Opening it moved nothing and left the list where it was.
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await expect(within(canvasElement).queryByTestId("at-pick-order")).toBeNull();
  },
};

/** A PERLU KONFIRMASI ORDER: its one move, to Dikemas. */
export const OnAPendingOrder: Story = {
  name: "On a pending order",
  play: async ({ canvasElement }) => {
    const popup = await openPopup(canvasElement, PENDING);

    await expect(offered(popup)).toEqual([`pick-queue-status-move-${PENDING}-confirm`]);
    await expect(popup).toHaveTextContent(tr("warehouseOrders.pickStation.statusPopup.moveTo", { step: tr("orders.step.confirm") }));
  },
};

/** A FORWARD MOVE runs at once — one OrderStatusChange — the list re-reads and the row's badge reads the new step. */
export const AForwardMoveUpdatesItsRow: Story = {
  name: "A forward move updates its row",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const popup = await openPopup(canvasElement, PENDING);
    await userEvent.click(within(popup).getByTestId(`pick-queue-status-move-${PENDING}-confirm`));
    // The popup closes and the move asks first (a-move-confirms-first-and-a-bulk-one-lists-its-orders).
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await confirmMove();

    await waitFor(() => expect(statusChangeScenario.calls).toEqual([{ teamId: WAREHOUSE, orderIds: [PENDING], to: OrderStatus.PROCESSED }]));
    await waitFor(() => expect(canvas.getByTestId(`pick-queue-status-${PENDING}`)).toHaveAttribute("data-status", String(OrderStatus.PROCESSED)), {
      timeout: 5000,
    });
    await waitFor(() => expect(screen.queryByTestId(`pick-queue-status-popup-${PENDING}`)).toBeNull());
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?step=all");
    await expect(canvas.queryByTestId("at-pick-order")).toBeNull();
  },
};

/** A MOVE BACK ASKS ITS NOTE inside the popup — the step-back warning and a required reason; nothing moves until then. */
export const AMoveBackAsksItsNote: Story = {
  name: "A move back asks its note",
  play: async ({ canvasElement }) => {
    const popup = await openPopup(canvasElement, PACKED);
    await expect(offered(popup)).toEqual([`pick-queue-status-move-${PACKED}-handover`, `pick-queue-status-move-${PACKED}-toConfirm`]);

    await userEvent.click(within(popup).getByTestId(`pick-queue-status-move-${PACKED}-toConfirm`));
    const form = await within(popup).findByTestId(`pick-queue-status-back-${PACKED}`);
    await expect(form).toHaveTextContent(tr("warehouseOrders.back.warning"));
    const send = within(popup).getByTestId(`pick-queue-status-back-confirm-${PACKED}`);
    await expect(send).toBeDisabled();

    await userEvent.type(within(popup).getByTestId(`pick-queue-status-reason-${PACKED}`), "Barang rusak, ganti dulu", { delay: 10 });
    await expect(send).toBeEnabled();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** …and the reason travels with the move, as the step-back dialog sends it; the row reads Perlu konfirmasi. */
export const AMoveBackSendsItsNote: Story = {
  name: "A move back sends its note",
  beforeEach: () => {
    const spy = spyOn(orderClient, "orderStatusChange");
    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const popup = await openPopup(canvasElement, PACKED);
    await userEvent.click(within(popup).getByTestId(`pick-queue-status-move-${PACKED}-toConfirm`));
    await userEvent.type(within(popup).getByTestId(`pick-queue-status-reason-${PACKED}`), "Barang rusak", { delay: 10 });
    await userEvent.click(within(popup).getByTestId(`pick-queue-status-back-confirm-${PACKED}`));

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

/** KEMAS DENGAN SCAN opens the pick station with THIS order already on the table — its products ready to scan. */
export const PickWithScanOpensTheStation: Story = {
  name: "Kemas dengan scan opens the station",
  play: async ({ canvasElement }) => {
    const popup = await openPopup(canvasElement, CONFIRMED);
    await userEvent.click(within(popup).getByTestId(`pick-queue-status-scan-${CONFIRMED}`));

    await waitFor(() => expect(screen.getByTestId(`pick-station-order-${CONFIRMED}`)).toHaveAttribute("data-order-id", CONFIRMED.toString()), {
      timeout: 5000,
    });
    await expect(screen.getByTestId(`pick-station-order-ref-${CONFIRMED}`)).toHaveTextContent(CONFIRMED_REF);
    await waitFor(() => expect(screen.getByTestId(`pick-station-line-${CONFIRMED}-301`)).toHaveTextContent("0 / 1"), { timeout: 5000 });
    const field = await screen.findByTestId("pick-station-label", {}, { timeout: 5000 });
    await waitFor(() => expect(field).toHaveFocus());
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** PAKSA SELESAI DIKEMAS from the popup: one confirm (the order and who), then the move sent FORCED; the row reads `packed`. */
export const ForcePackedFromThePopup: Story = {
  name: "Paksa Selesai Dikemas from the popup",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const popup = await openPopup(canvasElement, CONFIRMED);
    await userEvent.click(within(popup).getByTestId(`pick-queue-status-force-${CONFIRMED}`));

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    const dialog = confirm.closest('[role="alertdialog"]') as HTMLElement;
    await expect(dialog).toHaveTextContent(tr("warehouseOrders.pickStation.forceBody", { ref: CONFIRMED_REF, who: "ani" }));
    await expect(statusChangeScenario.calls).toHaveLength(0);

    await userEvent.click(confirm);
    await waitFor(() =>
      expect(statusChangeScenario.calls).toEqual([{ teamId: WAREHOUSE, orderIds: [CONFIRMED], to: OrderStatus.PACKED, forced: true }]),
    );
    await waitFor(
      () => expect(within(canvasElement).getByTestId(`pick-queue-status-${CONFIRMED}`)).toHaveAttribute("data-status", String(OrderStatus.PACKED)),
      { timeout: 5000 },
    );
    await waitFor(() => expect(screen.getByText(tr("warehouseOrders.pickStation.statusPopup.forcedToast", { ref: CONFIRMED_REF }))).toBeVisible(), {
      timeout: 5000,
    });
    await expect(within(canvasElement).queryByTestId("at-pick-order")).toBeNull();
  },
};

/** AN ORDER WITH NO MOVE LEFT HERE (handed over — the courier has it) keeps the plain badge: nothing to open. */
export const NoMoveLeftIsAPlainBadge: Story = {
  name: "No move left is a plain badge",
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, HANDED_OVER);
    await expect(within(canvasElement).queryByTestId(`pick-queue-status-${HANDED_OVER}`)).toBeNull();
    await expect(within(canvasElement).getByTestId(`pick-queue-status-${CONFIRMED}`)).toBeInTheDocument();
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
    await rowOf(canvasElement, CONFIRMED);
    await expect(canvasElement.querySelectorAll('[data-testid^="pick-queue-status-"]')).toHaveLength(0);
  },
};

/** ON A PHONE the block's badge opens it, and the popup stays inside the screen. */
export const OnAPhone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const popup = await openPopup(canvasElement, CONFIRMED);
    await expect(within(popup).getByTestId(`pick-queue-status-scan-${CONFIRMED}`)).toBeInTheDocument();

    if (window.innerWidth > 400) return;
    await expect(within(canvasElement).getByTestId(`pick-queue-block-${CONFIRMED}`)).toBeInTheDocument();
    const box = popup.getBoundingClientRect();
    await expect(box.left).toBeGreaterThanOrEqual(0);
    await expect(box.right).toBeLessThanOrEqual(window.innerWidth);
  },
};
