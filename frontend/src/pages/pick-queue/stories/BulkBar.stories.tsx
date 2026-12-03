import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { orderExportScenario, statusChangeScenario } from "../../../../.storybook/sessionScenario";
import { OrderExportView, OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { LIST_META, NEW_HERE, WAREHOUSE, headerAction, rowOf, tick } from "./kit";

// THE WAREHOUSE'S ORDER LIST — the bulk card: on screen from the start, an instruction until a tick, each action there
// only when it takes a ticked order and counted when it does not take them all, Export taking the ticked rows.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse Order/List/Bulk Bar",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE CARD INSTRUCTS UNTIL A TICK (owner, drawn: *"Tidak perlu menampilkan empat tombol disabled. Cukup berikan
 * instruksi."*, the-bulk-bar-instructs-until-a-tick). Nothing ticked: the card above the table says what to do, and has
 * no buttons at all. A tick of a Perlu konfirmasi order brings the count of the list's total, Change Status (the one
 * solid), Print Labels and Clear Selection — no Pick Orders and no Hand Over to Courier, which take none of it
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
    await expect(card).toHaveTextContent("0 selected");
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
    await expect(canvas.getByTestId("pick-queue-bulk-clear")).toHaveTextContent("Clear Selection");
    // Neither takes a Perlu konfirmasi order, so neither is there — and there is no ⋯.
    await expect(canvas.queryByTestId("pick-queue-bulk-pick-list")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-bulk-handover")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-bulk-more")).toBeNull();
    // The list under the card does not move when the first row is ticked.
    await expect(Math.round(card.getBoundingClientRect().height)).toBe(heightBefore);

    exportLine = await exportInTheMenu(canvasElement);
    await expect(exportLine).toHaveTextContent("Export 1");
    await closeTheMenu();

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-clear"));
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
 * Status takes 4 (a handed-over order has no move), Pick Orders 2 (the Dikemas), Hand Over to Courier 1 (the Selesai
 * dikemas), Print Labels all five — no number. Each line of Change Status counts its own — Force Packed too, the Dikemas
 * ones — and a move runs on the ones that allow it.
 */
export const EveryActionCountsWhatItTakes: Story = {
  name: "Every action counts what it takes",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await tickMixed(canvasElement);

    await expect(canvas.getByTestId("pick-queue-bulk-move-count")).toHaveTextContent(/^4$/);
    await expect(canvas.getByTestId("pick-queue-bulk-pick-list")).toHaveTextContent(/^Pick Orders\s*2$/);
    await expect(canvas.getByTestId("pick-queue-bulk-pick-list-count")).toHaveTextContent(/^2$/);
    await expect(canvas.getByTestId("pick-queue-bulk-handover")).toHaveTextContent(/^Hand Over to Courier\s*1$/);
    await expect(canvas.getByTestId("pick-queue-bulk-print")).toHaveTextContent(/^Print Labels$/);
    await expect(canvas.queryByTestId("pick-queue-bulk-more")).toBeNull();

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-move"));
    const back = await screen.findByTestId("pick-queue-bulk-move-toConfirm");
    await waitFor(() => expect(back).toBeVisible());
    await expect(screen.getByTestId("pick-queue-bulk-move-confirm-count")).toHaveTextContent(/^1$/);
    await expect(screen.getByTestId("pick-queue-bulk-move-handover-count")).toHaveTextContent(/^1$/);
    await expect(screen.getByTestId("pick-queue-bulk-move-toConfirm-count")).toHaveTextContent(/^3$/);
    await expect(screen.getByTestId("pick-queue-bulk-force-count")).toHaveTextContent(/^2$/);
    // Never the plain Selesai dikemas — that is the scan's (the-item-scans-live-on-the-page).
    await expect(screen.queryByTestId("pick-queue-bulk-move-packed")).toBeNull();

    // Move to Dikemas runs on the one Perlu konfirmasi order only.
    await userEvent.click(screen.getByTestId("pick-queue-bulk-move-confirm"));
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual({ teamId: WAREHOUSE.id, orderIds: [101n], to: OrderStatus.PROCESSED });
  },
};

/**
 * HAND OVER TAKES THE PACKED ONLY — its number said so, and the toast still says what was skipped (the acceptance's
 * *processed orders skipped with warning*; the handover is packed → shipping, one-status-change-for-every-plain-move).
 */
export const HandOverSkipsWhatIsNotPacked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await tickMixed(canvasElement);

    await userEvent.click(canvas.getByTestId("pick-queue-bulk-handover"));
    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual({ teamId: WAREHOUSE.id, orderIds: [105n], to: OrderStatus.SHIPPING });
    await expect((await screen.findAllByText(`${MIXED.length - 1} not packed yet — skipped`)).length).toBeGreaterThan(0);
  },
};

/**
 * EXPORT TAKES THE SELECTION WHEN THERE IS ONE (the-bulk-actions-are-always-on-screen) — from the header's actions now
 * (export-is-a-header-action), in the warehouse's columns, only the ticked order.
 */
export const ExportTakesTheTickedRows: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const order = NEW_HERE[0]!;

    await rowOf(canvasElement, order.id);
    await userEvent.click(within(canvas.getByTestId(`pick-queue-select-${order.id}`)).getByRole("checkbox", { hidden: true }));
    await headerAction(canvasElement, "pick-queue-bulk-export");

    await expect(await screen.findByText("Export ready — the file is downloading")).toBeInTheDocument();

    const asked = orderExportScenario.last!;
    await expect(asked.view).toBe(OrderExportView.WAREHOUSE);
    await expect(asked.orderIds).toEqual([order.id]);
  },
};

/** Opens the header's ⋯ and returns Export's line in it. */
async function exportInTheMenu(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByTestId("warehouse-orders-actions"));
  const line = await screen.findByTestId("pick-queue-bulk-export");
  await waitFor(() => expect(line).toBeVisible());
  return line;
}

async function closeTheMenu() {
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByTestId("pick-queue-bulk-export")).toBeNull());
}
