import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { orderExportScenario, statusChangeScenario } from "../../../../.storybook/sessionScenario";
import { openMenuFrom } from "../../../components/chrome/rowMenuStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { OrderExportView, OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, NEW_HERE, WAREHOUSE, headerAction, rowOf, tick } from "./kit";
import { cancelMove, confirmMove, moveConfirmDialog } from "./moveConfirmStory";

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
 * THE CARD INSTRUCTS UNTIL A TICK (owner, drawn: *"Tidak perlu menampilkan empat tombol disabled. Cukup berikan
 * instruksi."*, the-bulk-bar-instructs-until-a-tick). Nothing ticked: the card above the table says what to do, and has
 * no buttons at all. A tick of a Perlu konfirmasi order brings the count of the list's total, Change Status (the one
 * solid), Print Labels and Clear Selection — no Pick Orders, which takes none of it
 * (a-bulk-action-counts-the-orders-it-takes), and no ⋯ — and the card keeps its height. Export is the page header's
 * throughout (the whole filtered list, then the ticks).
 */
export const TheCardInstructsUntilATick: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const order = NEW_HERE[0]!;
    await rowOf(canvasElement, order.id);

    const card = canvas.getByTestId("pick-queue-bulk-bar");
    await expect(canvas.getByTestId("pick-queue-bulk-title")).toHaveTextContent("Select orders for bulk actions");
    await expect(canvas.getByTestId("pick-queue-bulk-hint")).toHaveTextContent(/^Tick the orders to process together\.$/);
    // No count while nothing is ticked (owner: *"0 dipilih tidak perlu"*, the-empty-bulk-bar-counts-nothing).
    await expect(card).not.toHaveTextContent("0 selected");
    // No disabled buttons — no buttons at all.
    await expect(within(card).queryAllByRole("button")).toHaveLength(0);
    const table = canvas.queryByTestId("pick-queue-table");
    if (table) await expect(card.getBoundingClientRect().bottom).toBeLessThanOrEqual(table.getBoundingClientRect().top);
    const heightBefore = Math.round(card.getBoundingClientRect().height);

    // Export is the header's, not the card's (owner: *"export masuk action di atas"*) — behind its ⋯, the desktop header
    // having four (a-desktop-header-shows-three-actions) — and never waits for a tick.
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
    // Pick Orders takes no Perlu konfirmasi order, so it is not there — and there is no ⋯.
    await expect(canvas.queryByTestId("pick-queue-bulk-pick-list")).toBeNull();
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

// On Semua: 101 Perlu konfirmasi, 103 and 104 Dikemas, 105 Selesai dikemas, 106 Sudah diserahkan.
const MIXED = [101n, 103n, 104n, 105n, 106n];

async function tickMixed(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await rowOf(canvasElement, NEW_HERE[0]!.id);
  await userEvent.click(canvas.getByTestId("pick-tab-all"));
  for (const id of MIXED) await tick(canvasElement, id);
  await waitFor(() => expect(canvas.getByTestId("pick-queue-bulk-count")).toHaveTextContent(`${MIXED.length} selected`));
}

/**
 * EVERY ACTION COUNTS WHAT IT TAKES (owner: *"keluarkan juga action yang relevan dengan statusnya, di button yang tidak
 * bisa mengubah semua line kasih jumlahnya"*, a-bulk-action-counts-the-orders-it-takes). Five ticked on Semua: Change
 * Status takes 4 (a handed-over order has no move), Pick Orders 2 (the Dikemas), Print Labels all five — no number.
 * Each line of Change Status counts its own — Force Packed too, the Dikemas ones, and Move to Handed over, the Selesai
 * dikemas one, with the courier's truck and no button of its own (hand-over-is-a-line-of-ubah-status) — and a move runs
 * on the ones that allow it.
 */
export const EveryActionCountsWhatItTakes: Story = {
  name: "Every action counts what it takes",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await tickMixed(canvasElement);

    await expect(canvas.getByTestId("pick-queue-bulk-move-count")).toHaveTextContent(/^4$/);
    await expect(canvas.getByTestId("pick-queue-bulk-pick-list")).toHaveTextContent(/^Pick Orders\s*2$/);
    await expect(canvas.getByTestId("pick-queue-bulk-pick-list-count")).toHaveTextContent(/^2$/);
    // The handover is no button of its own — it is a line of Change Status.
    await expect(canvas.queryByTestId("pick-queue-bulk-handover")).toBeNull();
    await expect(canvas.getByTestId("pick-queue-bulk-print")).toHaveTextContent(/^Print Labels$/);
    await expect(canvas.queryByTestId("pick-queue-bulk-more")).toBeNull();

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-move"));
    const back = await screen.findByTestId("pick-queue-bulk-move-toConfirm");
    await waitFor(() => expect(back).toBeVisible());
    await expect(screen.getByTestId("pick-queue-bulk-move-confirm-count")).toHaveTextContent(/^1$/);
    await expect(screen.getByTestId("pick-queue-bulk-move-handover-count")).toHaveTextContent(/^1$/);
    await expect(screen.getByTestId("pick-queue-bulk-move-handover")).toHaveTextContent(/^Move to Handed over\s*1$/);
    await expect(screen.getByTestId("pick-queue-bulk-move-handover").querySelector("svg.lucide-truck")).not.toBeNull();
    await expect(screen.getByTestId("pick-queue-bulk-move-confirm").querySelector("svg.lucide-arrow-right")).not.toBeNull();
    await expect(screen.getByTestId("pick-queue-bulk-move-toConfirm-count")).toHaveTextContent(/^3$/);
    await expect(screen.getByTestId("pick-queue-bulk-force-count")).toHaveTextContent(/^2$/);
    // Never the plain Selesai dikemas — that is the scan's (the-item-scans-live-on-the-page).
    await expect(screen.queryByTestId("pick-queue-bulk-move-packed")).toBeNull();

    // Move to Dikemas runs on the one Perlu konfirmasi order only — once its confirm says so: the order by name (one is
    // not a list), and the four ticked orders it leaves out.
    await userEvent.click(screen.getByTestId("pick-queue-bulk-move-confirm"));
    const dialog = await moveConfirmDialog();
    await expect(within(dialog).getByTestId("pick-queue-move-confirm-message")).toHaveTextContent(
      /^Order SP-2409-8841 at To confirm will be changed to Packing\.$/,
    );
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
 * HANDING OVER TAKES THE PACKED ONLY — a line of Change Status, *Move to Handed over* (hand-over-is-a-line-of-ubah-status):
 * its number said so, and its confirm says what it leaves out BEFORE it runs (the acceptance's *processed orders skipped
 * with warning*; the handover is packed → shipping, one-status-change-for-every-plain-move).
 */
export const HandOverSkipsWhatIsNotPacked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await tickMixed(canvasElement);

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-move"));
    const line = await screen.findByTestId("pick-queue-bulk-move-handover");
    await waitFor(() => expect(line).toBeVisible());
    await userEvent.click(line);

    const dialog = await moveConfirmDialog();
    await expect(within(dialog).getByRole("heading")).toHaveTextContent("Move to Handed over");
    await expect(within(dialog).getByTestId("confirm-action")).toHaveTextContent("Move to Handed over");
    await expect(within(dialog).getByTestId("pick-queue-move-confirm-skipped")).toHaveTextContent(
      `${MIXED.length - 1} other ticked orders are left out — they are not at Packed.`,
    );
    await confirmMove();
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual({ teamId: WAREHOUSE.id, orderIds: [105n], to: OrderStatus.SHIPPING });
  },
};

/**
 * A BULK MOVE LISTS ITS ORDERS AND WAITS (owner: *"action yang call api butuh confirm dialog dulu, yang bulk kasih list
 * ordernya"*, a-move-confirms-first-and-a-bulk-one-lists-its-orders). Two Perlu konfirmasi ticked → Pindah ke Dikemas: the
 * confirm says how many, from and to as badges, and lists both — the AWB and the Order ID copyable, the courier; Batal
 * moves nothing. Sent back, the two Dikemas ones are listed above the reason.
 */
export const ABulkMoveListsItsOrdersAndWaits: Story = {
  name: "A bulk move lists its orders and waits",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [a, b] = [NEW_HERE[0]!, NEW_HERE[1]!];
    await tick(canvasElement, a.id);
    await tick(canvasElement, b.id);

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-move"));
    const line = await screen.findByTestId("pick-queue-bulk-move-confirm");
    await waitFor(() => expect(line).toBeVisible());
    await userEvent.click(line);

    const dialog = await moveConfirmDialog();
    await expect(within(dialog).getByRole("heading")).toHaveTextContent("Move to Packing");
    await expect(within(dialog).getByTestId("pick-queue-move-confirm-message")).toHaveTextContent(
      /^2 orders at To confirm will be changed to Packing\.$/,
    );
    await expect(dialog.querySelectorAll("[data-status-badge]")).toHaveLength(2);
    const list = within(dialog).getByTestId("pick-queue-move-confirm-orders");
    for (const order of [a, b]) {
      await expect(within(list).getByTestId(`pick-queue-move-confirm-order-${order.id}`)).toBeInTheDocument();
    }
    await expect(within(list).getByTestId(`pick-queue-move-confirm-ref-${a.id}`)).toHaveTextContent(a.orderExternalRefId ?? "");
    await expect(within(dialog).getByTestId("confirm-action")).toHaveTextContent("Move to Packing");

    // Batal moves nothing, and the ticks stay.
    await cancelMove();
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await expect(canvas.getByTestId("pick-queue-bulk-count")).toHaveTextContent("2 selected");
  },
};

/** SENT BACK FROM THE BAR, THE ORDERS ARE LISTED above the reason — the step-back dialog's own confirm. */
export const ABulkMoveBackListsItsOrders: Story = {
  name: "A bulk move back lists its orders",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await tick(canvasElement, 103n);
    await tick(canvasElement, 104n);

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-move"));
    const back = await screen.findByTestId("pick-queue-bulk-move-toConfirm");
    await waitFor(() => expect(back).toBeVisible());
    await userEvent.click(back);

    const dialog = await screen.findByTestId("step-back-dialog");
    const list = within(dialog).getByTestId("step-back-orders");
    await expect(within(list).getByTestId("step-back-order-103")).toBeInTheDocument();
    await expect(within(list).getByTestId("step-back-order-104")).toBeInTheDocument();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * EXPORT TAKES EVERY ROW THE FILTER HOLDS, A TICK OR NOT (owner: *"export itu semuanya sesuai filter"*,
 * export-takes-every-row-the-filter-holds) — from the header's actions (export-is-a-header-action), in the warehouse's
 * columns: no order ids sent, the tab's whole list written.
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
