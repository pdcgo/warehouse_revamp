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
 * A MONITOR SEES NO WRITES. The admin team reading Gudang Pusat finds the rows, Scan Label (it only reads), Print Labels
 * and Export — and no Scan Handover, no Change Status, no move in a row's menu; a Pengambilan row's menu lets it open the pick
 * to read. (Receive a Return is on no one's order list — it is Retur's.)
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

    // A tick brings the card's one action that reads, Cetak Resi — never Ubah Status, the pick and the handover among its
    // boxes.
    await tick(canvasElement, NEW_HERE[0]!.id);
    await expect(canvas.getByTestId("pick-queue-bulk-print")).toBeInTheDocument();
    await expect(canvas.queryByTestId("pick-queue-bulk-move")).toBeNull();
    await expect(canvas.getByTestId("pick-queue-bulk-export")).toBeEnabled();

    // A to-confirm row's menu holds only what reads.
    const order = NEW_HERE[0]!;
    await openMenuOf(canvasElement, order.id);
    await waitFor(() => expect(screen.getByTestId(`pick-queue-print-${order.id}`)).toBeVisible());
    await expect(screen.queryByTestId(`pick-queue-move-${order.id}-confirm`)).toBeNull();
    await expect(screen.queryAllByTestId(new RegExp(`^pick-queue-move-${order.id}-`))).toHaveLength(0);
    await userEvent.keyboard("{Escape}");

    // A Pengambilan order's menu gives the monitor its pick — it reads — and the card still no Ubah Status.
    await waitFor(() => expect(screen.queryByTestId(`pick-queue-row-menu-${order.id}`)).toBeNull());
    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await tick(canvasElement, PROCESSED_HERE.id);
    await expect(canvas.queryByTestId("pick-queue-bulk-move")).toBeNull();
    await openMenuOf(canvasElement, PROCESSED_HERE.id);
    await waitFor(() => expect(screen.getByTestId(`pick-queue-open-${PROCESSED_HERE.id}`)).toBeVisible());
    await expect(screen.queryByTestId(`pick-queue-force-${PROCESSED_HERE.id}`)).toBeNull();
  },
};
