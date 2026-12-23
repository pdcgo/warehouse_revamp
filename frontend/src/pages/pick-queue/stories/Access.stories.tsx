import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { asTeam } from "../../../../.storybook/pageStory";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, NEW_HERE, PROCESSED_HERE, SELLER, WAREHOUSE, openMenuOf, rowOf, tick } from "./kit";

// THE WAREHOUSE'S ORDER LIST — who may do what: a selling team is turned away, a monitoring team reads and never moves.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Access",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const ASellingTeamIsTurnedAway: Story = {
  beforeEach: asTeam(SELLER.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("pick-queue-not-warehouse")).toBeInTheDocument());
  },
};

// ── Who may write (the-admin-team-monitors-read-only) ──────────────────────────────────────────────────────────────

/**
 * A MONITOR SEES NO WRITES. The admin team reading Gudang Pusat finds the rows, Scan Label (it only reads), Pick Orders
 * (for a Dikemas order), Print Labels and Export — and no Scan Handover, no Change Status, no Hand Over to Courier, and
 * no move in a row's menu. (Receive a Return is on no one's order list — it is Retur's.)
 */
export const AMonitorSeesNoWrites: Story = {
  beforeEach: () => {
    asAdminTeam()();
    asTeam(WAREHOUSE.id)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await expect(canvas.getByTestId("warehouse-orders-scan-label")).toBeInTheDocument();
    await expect(canvas.queryByTestId("warehouse-orders-actions")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-orders-handover")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-receive")).toBeNull();

    // A tick brings the card's actions (the-bulk-bar-instructs-until-a-tick) — only the two that read, and only those that
    // take a ticked order (a-bulk-action-counts-the-orders-it-takes): a Perlu konfirmasi order gets Cetak Resi alone, no
    // Ambil Pesanan (it is not Dikemas), and never Ubah Status — the handover among its lines — nor a handover button.
    await tick(canvasElement, NEW_HERE[0]!.id);
    await expect(canvas.getByTestId("pick-queue-bulk-print")).toBeInTheDocument();
    await expect(canvas.queryByTestId("pick-queue-bulk-pick-list")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-bulk-move")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-bulk-handover")).toBeNull();
    await expect(canvas.getByTestId("pick-queue-bulk-export")).toBeEnabled();

    // A to-confirm row: its button, if any, is Cetak Resi — a read — and its menu has no Move to Confirmed, only what reads.
    const order = NEW_HERE[0]!;
    const step = canvas.queryByTestId(`pick-queue-step-${order.id}`);
    if (step) await expect(step.querySelector("svg.lucide-printer")).not.toBeNull();
    await openMenuOf(canvasElement, order.id);
    await waitFor(() => expect(screen.getByTestId(`pick-queue-print-${order.id}`)).toBeVisible());
    await expect(screen.queryByTestId(`pick-queue-move-${order.id}-confirm`)).toBeNull();
    await expect(screen.queryAllByTestId(new RegExp(`^pick-queue-move-${order.id}-`))).toHaveLength(0);
    await userEvent.keyboard("{Escape}");

    // A Dikemas order brings the monitor Ambil Pesanan — it reads — and still no Ubah Status.
    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await tick(canvasElement, PROCESSED_HERE.id);
    await expect(canvas.getByTestId("pick-queue-bulk-pick-list")).toBeInTheDocument();
    await expect(canvas.queryByTestId("pick-queue-bulk-move")).toBeNull();
  },
};
