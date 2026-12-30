import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { orderExportScenario, statusChangeScenario } from "../../../../.storybook/sessionScenario";
import { layerHears } from "../../../components/chrome/layerStory";
import { openMenuFrom } from "../../../components/chrome/rowMenuStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { OrderExportView, OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, NEW_HERE, WAREHOUSE, headerAction, resiOf, rowOf, tick } from "./kit";
import { cancelMove, confirmMove, moveConfirmDialog, moveTableIn } from "./moveConfirmStory";

// THE WAREHOUSE'S ORDER LIST — the bulk card: on screen from the start, an instruction until a tick, each action there
// only when it takes a ticked order and counted when it does not take them all, Export taking the ticked rows.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Bulk Bar",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE CARD INSTRUCTS UNTIL A TICK (the-bulk-bar-instructs-until-a-tick). Nothing ticked: the card above the table says
 * what to do — a tick, or a press of Shift and a pull (a-press-of-shift-ticks-a-range) — and has no buttons at all. A tick
 * brings the count of the list's total, Change Status (the one solid) and Print Labels, no ⋯ — and the card keeps its
 * height. Export is the page header's throughout.
 */
export const TheCardInstructsUntilATick: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const order = NEW_HERE[0]!;
    await rowOf(canvasElement, order.id);

    const card = canvas.getByTestId("pick-queue-bulk-bar");
    await expect(canvas.getByTestId("pick-queue-bulk-title")).toHaveTextContent("Select orders for bulk actions");
    const hint = canvas.getByTestId("pick-queue-bulk-hint");
    await expect(hint).toHaveTextContent(
      /^Tick the orders to process together, or press Shift on a row, pull to another row, then click\.$/,
    );
    await expect(hint.querySelector("kbd")).toHaveTextContent("Shift");
    // No count while nothing is ticked (the-empty-bulk-bar-counts-nothing).
    await expect(card).not.toHaveTextContent("0 selected");
    // No disabled buttons — no buttons at all.
    await expect(within(card).queryAllByRole("button")).toHaveLength(0);
    const table = canvas.queryByTestId("pick-queue-table");
    if (table) await expect(card.getBoundingClientRect().bottom).toBeLessThanOrEqual(table.getBoundingClientRect().top);
    const heightBefore = Math.round(card.getBoundingClientRect().height);

    // Export is the header's, not the card's (export-is-a-header-action) — behind its ⋯, the desktop header having four
    // (a-desktop-header-shows-three-actions) — and never waits for a tick.
    await expect(canvas.queryByTestId("pick-queue-bulk-export")).toBeNull();
    await expect(canvas.getByTestId("warehouse-orders-header")).toContainElement(canvas.getByTestId("warehouse-orders-actions"));
    let exportLine = await exportInTheMenu(canvasElement);
    await expect(exportLine).not.toHaveAttribute("data-disabled");
    await expect(exportLine).toHaveTextContent("Export All");
    await closeTheMenu();

    await userEvent.click(within(canvas.getByTestId(`pick-queue-select-${order.id}`)).getByRole("checkbox", { hidden: true }));
    await waitFor(() => expect(canvas.getByTestId("pick-queue-bulk-count")).toHaveTextContent(/^1 selected$/));
    await expect(canvas.getByTestId("pick-queue-bulk-of")).toHaveTextContent(`of ${NEW_HERE.length} orders`);
    await expect(canvas.queryByTestId("pick-queue-bulk-hint")).toBeNull();
    // Every action here takes the one ticked order, so none carries a number.
    await expect(canvas.getByTestId("pick-queue-bulk-move")).toHaveTextContent(/^Change Status$/);
    await expect(canvas.getByTestId("pick-queue-bulk-move")).toBeEnabled();
    await expect(canvas.getByTestId("pick-queue-bulk-print")).toHaveTextContent(/^Print Labels$/);
    // No Clear Selection on a desktop: the boxes let their rows go.
    await expect(canvas.queryByTestId("pick-queue-bulk-clear")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-bulk-more")).toBeNull();
    // The list under the card does not move when the first row is ticked.
    await expect(Math.round(card.getBoundingClientRect().height)).toBe(heightBefore);

    // A tick does not narrow it — Export takes every row the filters hold (export-takes-every-row-the-filter-holds).
    exportLine = await exportInTheMenu(canvasElement);
    await expect(exportLine).toHaveTextContent(/^Export All$/);
    await closeTheMenu();

    await userEvent.click(within(canvas.getByTestId(`pick-queue-select-${order.id}`)).getByRole("checkbox", { hidden: true }));
    await waitFor(() => expect(canvas.getByTestId("pick-queue-bulk-hint")).toBeInTheDocument());
  },
};

// On Semua: 101 Perlu konfirmasi, 103 and 104 Pengambilan, 105 Selesai dikemas, 106 Sudah diserahkan.
const MIXED = [101n, 103n, 104n, 105n, 106n];

async function tickMixed(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await rowOf(canvasElement, NEW_HERE[0]!.id);
  await userEvent.click(canvas.getByTestId("pick-tab-all"));
  for (const id of MIXED) await tick(canvasElement, id);
  await waitFor(() => expect(canvas.getByTestId("pick-queue-bulk-count")).toHaveTextContent(`${MIXED.length} selected`));
}

/**
 * EVERY ACTION COUNTS WHAT IT TAKES (a-bulk-action-counts-the-orders-it-takes). Five ticked on Semua: Change Status and
 * Print Labels take 4 — a handed-over order neither moves nor prints. Change Status opens the row's boxes over those four
 * (ubah-status-is-boxes-with-their-counts) — the handed-over one is neither counted nor named: each status they are at with
 * how many, then each box with how many it takes — the pick's two the one Perlu konfirmasi and the two Pengambilan, Move
 * forward to Handed over the one Selesai dikemas, with the courier's truck — and a move runs on the ones that allow it.
 */
export const EveryActionCountsWhatItTakes: Story = {
  name: "Every action counts what it takes",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await tickMixed(canvasElement);

    await expect(canvas.getByTestId("pick-queue-bulk-move-count")).toHaveTextContent(/^4$/);
    await expect(canvas.getByTestId("pick-queue-bulk-print-count")).toHaveTextContent(/^4$/);
    // The pick and the handover are no buttons of their own — they are boxes of Change Status.
    await expect(within(canvas.getByTestId("pick-queue-bulk-bar")).getAllByRole("button")).toHaveLength(2);

    const popup = await openChangeStatus(canvasElement);
    await expect(popup.getByText("Status of 4 orders")).toBeVisible();
    for (const [status, n] of [
      [OrderStatus.PENDING, 1],
      [OrderStatus.PROCESSED, 2],
      [OrderStatus.PACKED, 1],
    ] as const) {
      await expect(popup.getByTestId(`pick-queue-bulk-from-${status}`)).toHaveTextContent(String(n));
    }
    await expect(popup.queryByTestId(`pick-queue-bulk-from-${OrderStatus.SHIPPING}`)).toBeNull();
    const boxes = [...popup.getAllByRole("button")].map((box) => box.dataset.testid!.replace("pick-queue-bulk-", ""));
    await expect(boxes).toEqual(["move-confirm", "pick", "force", "move-handover", "move-toConfirm"]);
    const takes = Object.fromEntries(boxes.map((box) => [box, popup.getByTestId(`pick-queue-bulk-${box}-count`).textContent]));
    await expect(takes).toEqual({ "move-confirm": "1", pick: "3", force: "3", "move-handover": "1", "move-toConfirm": "3" });
    // Two to a row: the fifth box's neighbour is an empty, dashed one.
    const top = (part: string) => popup.getByTestId(`pick-queue-bulk-${part}`).getBoundingClientRect().top;
    await expect(Math.abs(top("empty") - top("move-toConfirm"))).toBeLessThan(1);
    await expect(popup.getByTestId("pick-queue-bulk-move-handover")).toHaveTextContent("Move forward to Handed over");
    await expect(popup.getByTestId("pick-queue-bulk-move-handover").querySelector("svg.lucide-truck")).not.toBeNull();
    await expect(popup.getByTestId("pick-queue-bulk-move-confirm").querySelector("svg.lucide-arrow-right")).not.toBeNull();

    // Forward to Pengambilan runs on the one Perlu konfirmasi order only — once its confirm says so: that order's card (one
    // is not a list), its status move, and the four ticked orders it leaves out.
    await userEvent.click(popup.getByTestId("pick-queue-bulk-move-confirm"));
    const dialog = await moveConfirmDialog();
    await expect(within(dialog).getByTestId("pick-queue-move-confirm-order")).toHaveTextContent(resiOf(NEW_HERE[0]!));
    await expect(within(dialog).getByTestId("pick-queue-move-confirm-status")).toHaveTextContent(/To confirm.*Picking/);
    await expect(within(dialog).queryByTestId("pick-queue-move-confirm-orders")).toBeNull();
    await expect(within(dialog).getByTestId("pick-queue-move-confirm-skipped")).toHaveTextContent(
      /^4 other ticked orders are left out — they are not at To confirm\.$/,
    );
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await confirmMove();
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual({ teamId: WAREHOUSE.id, orderIds: [101n], to: OrderStatus.PROCESSED });
  },
};

/**
 * HANDING OVER TAKES THE PACKED ONLY — a box of Change Status, *Move forward to Handed over*
 * (hand-over-is-a-line-of-ubah-status): its number said so, and its confirm says what it leaves out BEFORE it runs (the
 * acceptance's *processed orders skipped with warning*; the handover is packed → shipping,
 * one-status-change-for-every-plain-move).
 */
export const HandOverSkipsWhatIsNotPacked: Story = {
  play: async ({ canvasElement }) => {
    await tickMixed(canvasElement);
    await userEvent.click((await openChangeStatus(canvasElement)).getByTestId("pick-queue-bulk-move-handover"));

    const dialog = await moveConfirmDialog();
    await expect(within(dialog).getByRole("heading")).toHaveTextContent("Move forward to Handed over");
    await expect(within(dialog).getByTestId("confirm-action")).toHaveTextContent("Move forward to Handed over");
    await expect(within(dialog).getByTestId("pick-queue-move-confirm-skipped")).toHaveTextContent(
      `${MIXED.length - 1} other ticked orders are left out — they are not at Packed.`,
    );
    await confirmMove();
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual({ teamId: WAREHOUSE.id, orderIds: [105n], to: OrderStatus.SHIPPING });
  },
};

/**
 * A BULK MOVE LISTS ITS ORDERS AND WAITS (a-move-confirms-first-and-a-bulk-one-lists-its-orders). Two Perlu konfirmasi
 * ticked, moved forward: how many are at each status and the one they get, then both orders, each with its box ticked, its
 * courier, its resi and Order ID copyable, its status — nothing above but the pills, nothing under the table; Batal moves
 * nothing.
 */
export const ABulkMoveListsItsOrdersAndWaits: Story = {
  name: "A bulk move lists its orders and waits",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [a, b] = [NEW_HERE[0]!, NEW_HERE[1]!];
    await tick(canvasElement, a.id);
    await tick(canvasElement, b.id);

    const popup = await openChangeStatus(canvasElement);
    await expect(popup.getAllByRole("button")).toHaveLength(3);
    await userEvent.click(popup.getByTestId("pick-queue-bulk-move-confirm"));

    const dialog = await moveConfirmDialog();
    await expect(within(dialog).getByRole("heading")).toHaveTextContent("Move forward to Picking");
    await expect(within(dialog).queryByTestId("pick-queue-move-confirm-skipped")).toBeNull();
    const table = moveTableIn(dialog, "pick-queue-move-confirm");
    await expect(table.at(`from-${OrderStatus.PENDING}`)).toHaveTextContent(/^2$/);
    await table.says(2, 2);
    await expect(table.at("to")).toHaveTextContent(/^Status changes to\s*Picking$/);
    await expect([...table.orders()].sort()).toEqual([a.id, b.id].sort());
    for (const order of [a, b]) await expect(table.boxOf(`take-${order.id}`)).toBeChecked();
    await expect(table.at(`awb-${a.id}`)).toHaveTextContent(resiOf(a));
    await expect(table.at(`ref-${a.id}`)).toHaveTextContent(a.orderExternalRefId ?? "");
    await expect(within(table.at(`order-${a.id}`)).getByTestId(`order-status-${OrderStatus.PENDING}`)).toHaveTextContent("To confirm");
    // The resi and the Order ID name an order here, not our #id.
    await expect(table.at("orders")).not.toHaveTextContent(`#${a.id}`);
    await expect(within(dialog).getByTestId("confirm-action")).toHaveTextContent("Move forward to Picking");

    // Batal moves nothing, and the ticks stay.
    await cancelMove();
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await expect(canvas.getByTestId("pick-queue-bulk-count")).toHaveTextContent("2 selected");
  },
};

/**
 * ONLY THE ORDERS STILL TICKED MOVE — a box unticked in the dialog, by itself or by a click on its row, leaves its order
 * where it is, and the pills count the list as it was. The header's box takes them all or none; with none, the confirm is
 * off. The move runs on the rest.
 */
export const OnlyTheTickedOnesMove: Story = {
  name: "Only the orders still ticked move",
  play: async ({ canvasElement }) => {
    const [a, b, c] = NEW_HERE as [(typeof NEW_HERE)[0], (typeof NEW_HERE)[0], (typeof NEW_HERE)[0]];
    for (const order of [a, b, c]) await tick(canvasElement, order.id);
    await userEvent.click((await openChangeStatus(canvasElement)).getByTestId("pick-queue-bulk-move-confirm"));

    const dialog = await moveConfirmDialog();
    const table = moveTableIn(dialog, "pick-queue-move-confirm");
    await table.says(3, 3);

    // A click on the row, off its box and its copy buttons.
    await userEvent.click(within(table.at(`order-${b.id}`)).getByTestId(`order-status-${OrderStatus.PENDING}`));
    await table.says(2, 3);
    await expect(table.boxOf(`take-${b.id}`)).not.toBeChecked();
    await expect(table.boxOf("take-all")).toBePartiallyChecked();
    await expect(table.at(`from-${OrderStatus.PENDING}`)).toHaveTextContent(/^3$/);

    // The header's box: all of them again, then none.
    await userEvent.click(table.boxOf("take-all"));
    await table.says(3, 3);
    await userEvent.click(table.boxOf("take-all"));
    await table.says(0, 3);
    await expect(within(dialog).getByTestId("confirm-action")).toBeDisabled();

    await userEvent.click(table.boxOf(`take-${a.id}`));
    await userEvent.click(table.boxOf(`take-${c.id}`));
    await table.says(2, 3);
    await userEvent.click(within(dialog).getByTestId("confirm-action"));
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect([...statusChangeScenario.calls[0]!.orderIds].sort()).toEqual([a.id, c.id].sort());
    await expect(statusChangeScenario.calls[0]!.to).toBe(OrderStatus.PROCESSED);
  },
};

/**
 * SENT BACK FROM THE BAR — the warning first, then the orders with their boxes, the reason last. It waits for a reason and
 * for one order ticked, and sends the ticked ones back with it.
 */
export const ABulkMoveBackListsItsOrders: Story = {
  name: "A bulk move back lists its orders",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await tick(canvasElement, 103n);
    await tick(canvasElement, 104n);

    await userEvent.click((await openChangeStatus(canvasElement)).getByTestId("pick-queue-bulk-move-toConfirm"));

    const dialog = await screen.findByTestId("step-back-dialog");
    await layerHears(dialog);
    const table = moveTableIn(dialog, "step-back");
    await table.says(2, 2);
    await expect([...table.orders()].sort()).toEqual([103n, 104n]);
    await expect(table.at("to")).toHaveTextContent(/To confirm$/);
    const top = (el: Element) => el.getBoundingClientRect().top;
    const reason = within(dialog).getByTestId("step-back-reason");
    await expect(top(within(dialog).getByText(/^The order goes back to the queue/))).toBeLessThan(top(table.at("orders")));
    await expect(top(table.at("orders"))).toBeLessThan(top(reason));

    const send = within(dialog).getByTestId("step-back-confirm");
    await expect(send).toBeDisabled();
    await fillIn(reason, "Not on the shelf");
    await expect(send).toBeEnabled();
    await userEvent.click(table.boxOf("take-103"));
    await userEvent.click(table.boxOf("take-104"));
    await expect(send).toBeDisabled();
    await userEvent.click(table.boxOf("take-104"));
    await table.says(1, 2);
    await expect(statusChangeScenario.calls).toHaveLength(0);

    await userEvent.click(send);
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual(expect.objectContaining({ orderIds: [104n], to: OrderStatus.PENDING }));
  },
};

/**
 * DAFTAR AMBIL opens one pick over the list, holding the ticked orders still to pick — Perlu konfirmasi and Pengambilan
 * alike (pick-is-one-act) — and none of the others.
 */
export const PickListTakesTheOnesToPick: Story = {
  name: "Pick List takes the ones still to pick",
  play: async ({ canvasElement }) => {
    await tickMixed(canvasElement);
    await userEvent.click((await openChangeStatus(canvasElement)).getByTestId("pick-queue-bulk-pick"));

    const pick = await screen.findByTestId("order-pick-dialog", {}, { timeout: 5000 });
    await drawn(pick, "pick-order-row-103");
    const rows = within(pick).getAllByTestId(/^pick-order-row-/).map((row) => row.dataset.testid!.replace("pick-order-row-", ""));
    await expect(rows.sort()).toEqual(["101", "103", "104"]);
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** NOTHING TO DO — a handed-over order ticked alone on Semua neither moves nor prints: the card says so, with no button. */
export const NothingToDoSaysSo: Story = {
  name: "Ticked orders with no action say so",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await userEvent.click(canvas.getByTestId("pick-tab-all"));
    await tick(canvasElement, 106n);

    await expect(await canvas.findByTestId("pick-queue-bulk-none")).toHaveTextContent("No action for the selected orders");
    await expect(within(canvas.getByTestId("pick-queue-bulk-bar")).queryAllByRole("button")).toHaveLength(0);
  },
};

/**
 * ON A PHONE the bar is at the foot from the first pick (a-phones-bulk-bar-is-at-the-foot), and Change Status is a drawer
 * from the bottom holding the same boxes.
 */
export const OnAPhoneADrawer: Story = {
  name: "Phone — Change Status is a drawer",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [a, b] = [NEW_HERE[0]!, NEW_HERE[1]!];
    const card = await rowOf(canvasElement, a.id);
    await expect(canvas.queryByTestId("pick-queue-bulk-bar")).toBeNull();

    await userEvent.click(card);
    await userEvent.click(await rowOf(canvasElement, b.id));
    const bar = await canvas.findByTestId("pick-queue-bulk-bar");
    await waitFor(() => expect(Math.abs(bar.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThan(2));

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-move"));
    const drawer = await screen.findByTestId("pick-queue-bulk-popup");
    await layerHears(drawer);
    await expect(drawer.getBoundingClientRect().width).toBeGreaterThanOrEqual(window.innerWidth - 1);
    await waitFor(() => expect(Math.abs(drawer.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThan(2));
    await expect(within(drawer).getByTestId("pick-queue-bulk-move-confirm-count")).toHaveTextContent(/^2$/);

    // Its confirm is a drawer too, a block per order; a tap on one unticks it.
    await userEvent.click(within(drawer).getByTestId("pick-queue-bulk-move-confirm"));
    const dialog = await moveConfirmDialog();
    await waitFor(() => expect(Math.abs(dialog.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThan(2));
    const table = moveTableIn(dialog, "pick-queue-move-confirm");
    await expect(within(dialog).queryByRole("table")).toBeNull();
    await table.says(2, 2);
    await expect(table.at("orders").scrollWidth).toBeLessThanOrEqual(table.at("orders").clientWidth);
    await userEvent.click(within(table.at(`order-${b.id}`)).getByTestId(`order-status-${OrderStatus.PENDING}`));
    await table.says(1, 2);
  },
};

/**
 * EXPORT TAKES EVERY ROW THE FILTER HOLDS, A TICK OR NOT (export-takes-every-row-the-filter-holds) — from the header's
 * actions (export-is-a-header-action), in the warehouse's columns: no order ids sent, the tab's whole list written.
 */
export const ExportTakesEveryRowTheFilterHolds: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const order = NEW_HERE[0]!;

    await rowOf(canvasElement, order.id);
    await userEvent.click(within(canvas.getByTestId(`pick-queue-select-${order.id}`)).getByRole("checkbox", { hidden: true }));
    await headerAction(canvasElement, "pick-queue-bulk-export");

    await toastSays("Export ready — the file is downloading");

    const asked = orderExportScenario.last!;
    await expect(asked.view).toBe(OrderExportView.WAREHOUSE);
    await expect(asked.orderIds).toEqual([]);
    await expect(asked.rows).toBe(NEW_HERE.length);
  },
};

/** Opens Change Status over the ticked orders; what is in its popup. */
async function openChangeStatus(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByTestId("pick-queue-bulk-move"));
  const popup = await screen.findByTestId("pick-queue-bulk-popup");
  await waitFor(() => expect(popup).toBeVisible());

  return within(popup);
}

/**
 * Opens the header's ⋯ and returns Export's line in it — once the menu holds the focus and hears Esc (`openMenuFrom`):
 * an Esc pressed before goes to the page and the menu stays open (#382).
 */
async function exportInTheMenu(canvasElement: HTMLElement) {
  const menu = await openMenuFrom(within(canvasElement).getByTestId("warehouse-orders-actions"));
  const line = within(menu).getByTestId("pick-queue-bulk-export");
  await waitFor(() => expect(line).toBeVisible());
  return line;
}

async function closeTheMenu() {
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByTestId("pick-queue-bulk-export")).toBeNull());
}
